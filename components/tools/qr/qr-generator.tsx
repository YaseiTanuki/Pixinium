'use client'

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { Check, Download, ImagePlus, LoaderCircle, QrCode, RotateCcw, Share2, ShieldCheck, X } from 'lucide-react'
import { QR_PAYLOADS, buildQrPayload, batchPayloads, type QrPayloadKind, type QrField } from '@/lib/tools/qr/payloads'
import { DEFAULT_QR_DESIGN, QR_PALETTES, designContrast, type QrDesign } from '@/lib/tools/qr/design'
import { downloadQrBlob, qrExportBlob, readQrImage, renderQr, type QrArtwork, type QrExportFormat } from '@/lib/tools/qr/render'
import styles from './qr-generator.module.css'
import { recordToolDownload } from '@/lib/catalog-metrics'
import { ItemPolicyLinks } from '@/components/item-detail/shared/item-policy-links'

type Preview = { key: string; artwork: QrArtwork; image: string }
const templates: Array<{ name: string; changes: Partial<QrDesign> }> = [
  { name: 'Classic', changes: { ...DEFAULT_QR_DESIGN } },
  { name: 'Business', changes: { foreground: '#164f87', background: '#ffffff', dots: 'classy', eyes: 'extra-rounded', frame: 'bottom', caption: 'LET’S CONNECT' } },
  { name: 'Social', changes: { foreground: '#642f68', secondary: '#842b52', background: '#fff1fc', gradient: 'linear', dots: 'rounded', eyes: 'dot', pupils: 'dot', frame: 'bottom', caption: 'FOLLOW ME' } },
  { name: 'Restaurant', changes: { foreground: '#154e37', background: '#f0faf0', dots: 'dots', eyes: 'extra-rounded', frame: 'top', caption: 'VIEW OUR MENU' } },
  { name: 'Wedding', changes: { foreground: '#842b52', background: '#fff3f6', dots: 'classy-rounded', eyes: 'dot', pupils: 'dot', frame: 'bottom', caption: 'WITH LOVE' } },
  { name: 'Event', changes: { foreground: '#253056', background: '#f3f0ff', dots: 'extra-rounded', eyes: 'extra-rounded', frame: 'border' } },
]
const dots = ['square', 'dots', 'rounded', 'classy', 'classy-rounded', 'extra-rounded'] as const
const eyes = ['square', 'dot', 'extra-rounded'] as const
const titleCase = (s: string) => s.replace(/-/g, ' ').replace(/^./, s => s.toUpperCase())

function ContentField({ field, value, onChange }: { field: QrField; value: string; onChange: (value: string) => void }) {
  const id = `qr-content-${field.key}`
  return <label className={styles.field} htmlFor={id}><span>{field.label}{field.required && <span aria-hidden="true"> *</span>}</span>
    {field.options ? <select id={id} value={value || field.options[0]} onChange={e => onChange(e.target.value)}>{field.options.map(option => <option key={option}>{option}</option>)}</select>
      : field.type === 'textarea' ? <textarea id={id} value={value} rows={field.key === 'lines' ? 7 : 4} maxLength={field.key === 'lines' ? 50000 : 1600} placeholder={field.placeholder} onChange={e => onChange(e.target.value)} spellCheck={false} />
      : <input id={id} type={field.type || 'text'} step={field.type === 'number' ? 'any' : undefined} value={value} maxLength={1600} placeholder={field.placeholder} autoComplete="off" onChange={e => onChange(e.target.value)} />}
  </label>
}

export function QrGenerator({ itemId }: { itemId: string }) {
  const [kind, setKind] = useState<QrPayloadKind>('url')
  const [inputs, setInputs] = useState<Partial<Record<QrPayloadKind, Record<string, string>>>>({})
  const [design, setDesign] = useState<QrDesign>({ ...DEFAULT_QR_DESIGN })
  const [size, setSize] = useState(1024)
  const [format, setFormat] = useState<QrExportFormat>('png')
  const [preview, setPreview] = useState<Preview | null>(null)
  const [renderError, setRenderError] = useState<{ key: string; message: string } | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [reading, setReading] = useState(false)
  const [progress, setProgress] = useState('')
  const cancelled = useRef(false)
  const values = inputs[kind] || {}
  const content = useMemo(() => {
    try { return { payload: buildQrPayload(kind, inputs[kind] || {}), error: '' } }
    catch (error) { return { payload: '', error: error instanceof Error ? error.message : 'Check your content.' } }
  }, [kind, inputs])
  const key = JSON.stringify([content.payload, design])
  const current = preview?.key === key ? preview : null
  const failed = renderError?.key === key ? renderError.message : ''
  const contrast = designContrast(design)
  const disabled = busy || reading
  const ready = Boolean(current?.artwork.verified) && !disabled

  useEffect(() => {
    let active = true
    if (!content.payload) return
    const timer = setTimeout(() => {
      renderQr(content.payload, design).then(artwork => {
        if (active) { setPreview({ key, artwork, image: artwork.canvas.toDataURL('image/png') }); setRenderError(null) }
      }).catch(e => { if (active) setRenderError({ key, message: e instanceof Error && e.message.includes('image') ? e.message : 'This content or design could not be rendered. Shorten the content or reset the design.' }) })
    }, 250)
    return () => { active = false; clearTimeout(timer) }
  }, [content.payload, design, key])

  useEffect(() => { cancelled.current = false; return () => { cancelled.current = true } }, [])

  function changeDesign(changes: Partial<QrDesign>) {
    setDesign(current => ({ ...current, ...changes })); setError(''); setNotice('')
  }
  function changeValue(name: string, value: string) {
    setInputs(all => ({ ...all, [kind]: { ...all[kind], [name]: value } })); setError(''); setNotice('')
  }
  async function uploadImage(event: ChangeEvent<HTMLInputElement>, target: 'logo' | 'backgroundImage') {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setReading(true); setError('')
    try { changeDesign({ [target]: await readQrImage(file, target === 'logo' ? 512 : 1024), ...(target === 'logo' ? { level: 'H' as const } : {}) }) }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not read this image.') }
    finally { setReading(false) }
  }
  async function exportQr(share = false) {
    if (!ready) return
    setBusy(true); setError(''); setNotice(''); cancelled.current = false
    try {
      if (kind === 'bulk' && !share) {
        const lines = batchPayloads(values.lines || '')
        const files: Record<string, Uint8Array> = {}
        for (let i = 0; i < lines.length; i++) {
          if (cancelled.current) { setNotice('Batch cancelled. No ZIP was downloaded.'); return }
          setProgress(`Creating ${i + 1} of ${lines.length}…`)
          const artwork = await renderQr(lines[i], design, size)
          if (!artwork.verified) throw new Error(`Code ${i + 1} did not pass the scan check. Try a simpler design or shorter content.`)
          const blob = await qrExportBlob(artwork, format)
          files[`qr-${String(i + 1).padStart(3, '0')}.${format}`] = new Uint8Array(await blob.arrayBuffer())
          await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
        }
        if (cancelled.current) { setNotice('Batch cancelled. No ZIP was downloaded.'); return }
        const { zipSync } = await import('fflate')
        const zipped = zipSync(files, { level: 1 })
        downloadQrBlob(new Blob([new Uint8Array(zipped)], { type: 'application/zip' }), 'pixinium-qr-codes.zip')
        void recordToolDownload(itemId)
        setNotice(`${lines.length} scan-checked QR codes downloaded.`)
      } else {
        const artwork = await renderQr(content.payload, design, size)
        const blob = await qrExportBlob(artwork, share ? 'png' : format)
        if (cancelled.current) return
        const name = `pixinium-qr-code.${share ? 'png' : format}`
        const file = new File([blob], name, { type: blob.type })
        if (share && navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file], title: 'QR code' }); setNotice('QR code shared.')
        } else {
          downloadQrBlob(blob, name); setNotice(share ? 'Sharing is unavailable in this browser. Your QR image was downloaded instead.' : 'Your scan-checked QR code is ready.')
          void recordToolDownload(itemId)
        }
      }
    } catch (e) {
      if (e instanceof Error && e.name !== 'AbortError') setError(e.message)
    } finally { setBusy(false); setProgress('') }
  }

  return <section className={styles.tool} aria-label="QR code generator">
    <div className={styles.topline}><span><ShieldCheck size={15} aria-hidden="true" /> Private by design</span><p>Your content and images stay in this browser.</p></div>
    <div className={styles.layout}>
      <div className={styles.editor}>
        <fieldset className={styles.panel} disabled={disabled}>
          <legend className={styles.legend}><span>01</span> What’s in your QR?</legend>
          <div className={styles.types} aria-label="QR content type">{(Object.keys(QR_PAYLOADS) as QrPayloadKind[]).map(type => <button key={type} type="button" aria-pressed={kind === type} onClick={() => { setKind(type); setError(''); setNotice('') }}>{QR_PAYLOADS[type].label}</button>)}</div>
          <div className={styles.fields}>{QR_PAYLOADS[kind].fields.map(field => <ContentField key={`${kind}-${field.key}`} field={field} value={values[field.key] || ''} onChange={value => changeValue(field.key, value)} />)}</div>
          {content.error && <p className={styles.hint}>{content.error}</p>}
          {kind === 'bulk' && <p className={styles.hint}>Up to 50 codes per ZIP. The preview shows the first line; each exported code is checked separately.</p>}
          {kind === 'event' && <p className={styles.hint}>Times use your device’s timezone and are encoded in UTC.</p>}
          {kind === 'menu' && <p className={styles.hint}>Link to a menu you already host. This tool does not upload or host PDFs.</p>}
        </fieldset>

        <fieldset className={styles.panel} disabled={disabled}>
          <legend className={styles.legend}><span>02</span> Make it yours</legend>
          <div className={styles.sectionHeader}><h3>Start with a style</h3><button type="button" className={styles.textButton} onClick={() => changeDesign({ ...DEFAULT_QR_DESIGN })}><RotateCcw size={13} aria-hidden="true" /> Reset design</button></div>
          <div className={styles.templates}>{templates.map(template => <button type="button" key={template.name} onClick={() => changeDesign({ ...DEFAULT_QR_DESIGN, ...template.changes, logo: design.logo, backgroundImage: design.backgroundImage })}>
            <QrCode size={25} color={template.changes.foreground || DEFAULT_QR_DESIGN.foreground} aria-hidden="true" /><span>{template.name}</span>
          </button>)}</div>

          <details className={styles.section} open><summary>Colors & gradients</summary>
            <div className={styles.palettes}>{QR_PALETTES.map(([name, foreground, background]) => <button type="button" key={name} title={name} aria-label={`${name} palette`} style={{ background, color: foreground, borderColor: foreground }} onClick={() => changeDesign({ foreground, background, gradient: 'none' })}>Aa</button>)}</div>
            <div className={styles.row}>
              <label className={styles.field}>Foreground<input type="color" value={design.foreground} onChange={e => changeDesign({ foreground: e.target.value })} /></label>
              <label className={styles.field}>Background<input type="color" value={design.background} onChange={e => changeDesign({ background: e.target.value })} /></label>
              <label className={styles.field}>Gradient<select value={design.gradient} onChange={e => changeDesign({ gradient: e.target.value as QrDesign['gradient'] })}><option value="none">Solid</option><option value="linear">Linear</option><option value="radial">Radial</option></select></label>
            </div>
            {design.gradient !== 'none' && <label className={styles.field}>Second color<input type="color" value={design.secondary} onChange={e => changeDesign({ secondary: e.target.value })} /></label>}
            <label className={styles.checkbox}><input type="checkbox" checked={design.transparent} onChange={e => changeDesign({ transparent: e.target.checked })} /> Transparent QR background</label>
            <p className={contrast >= 4.5 ? styles.hint : styles.warning}>{contrast.toFixed(1)}:1 contrast{contrast < 4.5 ? ' — use darker dots and a lighter background for easier scanning.' : ' — good color contrast.'}{design.transparent && ' Tested on white only.'}</p>
          </details>

          <details className={styles.section}><summary>Dots & finder eyes</summary>
            <div className={styles.row}>
              <label className={styles.field}>Dot pattern<select value={design.dots} onChange={e => changeDesign({ dots: e.target.value as QrDesign['dots'] })}>{dots.map(dot => <option key={dot} value={dot}>{titleCase(dot)}</option>)}</select></label>
              <label className={styles.field}>Outer eyes<select value={design.eyes} onChange={e => changeDesign({ eyes: e.target.value as QrDesign['eyes'] })}>{eyes.map(eye => <option key={eye} value={eye}>{titleCase(eye)}</option>)}</select></label>
              <label className={styles.field}>Inner eyes<select value={design.pupils} onChange={e => changeDesign({ pupils: e.target.value as QrDesign['pupils'] })}><option value="square">Square</option><option value="dot">Dot</option></select></label>
            </div>
          </details>

          <details className={styles.section}><summary>Logo & background image</summary>
            <p className={styles.hint}>PNG, JPEG or WebP, up to 5 MB. Images are resized locally. Keep the design simple enough to scan.</p>
            <div className={styles.uploads}>{(['logo', 'backgroundImage'] as const).map(target => <div key={target}>
              <label className={styles.upload}><ImagePlus size={19} aria-hidden="true" />{target === 'logo' ? 'Add center logo' : 'Add background image'}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={event => void uploadImage(event, target)} /></label>
              {design[target] && <div className={styles.uploaded}><img src={design[target]} alt={target === 'logo' ? 'Uploaded logo' : 'Uploaded background'} /><button type="button" className={styles.textButton} onClick={() => changeDesign({ [target]: '' })}><X size={13} aria-hidden="true" /> Remove {target === 'logo' ? 'logo' : 'background'}</button></div>}
            </div>)}</div>
            {design.logo && <p className={styles.hint}>High error correction is enabled for the logo.</p>}
          </details>

          <details className={styles.section}><summary>Frame & caption</summary>
            <div className={styles.row}><label className={styles.field}>Frame<select value={design.frame} onChange={e => changeDesign({ frame: e.target.value as QrDesign['frame'] })}><option value="none">No frame</option><option value="border">Border</option><option value="bottom">Caption below</option><option value="top">Caption above</option></select></label>
              {(design.frame === 'top' || design.frame === 'bottom') && <label className={styles.field}>Caption<input value={design.caption} maxLength={32} onChange={e => changeDesign({ caption: e.target.value })} /></label>}</div>
            {(design.frame === 'top' || design.frame === 'bottom') && <div className={styles.captionPresets}>{['SCAN ME', 'VIEW MENU', 'FOLLOW ME', 'PAY HERE', 'JOIN US', 'RSVP', 'VISIT WEBSITE', 'WITH LOVE'].map(caption => <button type="button" key={caption} onClick={() => changeDesign({ caption })}>{caption}</button>)}</div>}
          </details>

          <details className={styles.section}><summary>Error correction</summary><label className={styles.field}>Recovery level<select value={design.logo ? 'H' : design.level} disabled={Boolean(design.logo)} onChange={e => changeDesign({ level: e.target.value as QrDesign['level'] })}><option value="L">Low · more content</option><option value="M">Medium</option><option value="Q">Quartile · recommended</option><option value="H">High · logos and print</option></select></label></details>
        </fieldset>
      </div>

      <div className={styles.previewColumn}>
      <aside className={styles.previewPanel} aria-label="QR preview and downloads">
        <div className={styles.previewHeader}><span>YOUR QR CODE</span><span>STATIC · FREE</span></div>
        <div className={styles.preview} aria-busy={Boolean(content.payload && !current && !failed)}>
          {current ? <img src={current.image} alt="Your generated QR code" width={current.artwork.width} height={current.artwork.height} />
            : content.payload && !failed ? <div className={styles.placeholder}><LoaderCircle className={styles.spinner} size={32} aria-hidden="true" /><p>Creating your QR…</p></div>
              : <div className={styles.placeholder}><QrCode size={76} strokeWidth={1} aria-hidden="true" /><p>{failed || 'A little square. A lot to share.'}</p><span>{failed ? 'Try resetting the design.' : 'Add your content to see it here.'}</span></div>}
        </div>
        <div className={styles.scanStatus} role="status">{current ? current.artwork.verified ? <><Check size={16} aria-hidden="true" /> Scan check passed{kind === 'bulk' ? ' · first code' : ''}</> : <span className={styles.warning}>Scan check failed. Try square dots, darker colors or remove the artwork.</span> : <span>{content.payload ? failed ? 'Preview unavailable' : 'Checking your code…' : 'Ready when you are.'}</span>}</div>
        <fieldset className={styles.exportControls} disabled={disabled}>
          <div className={styles.row}><label className={styles.field}>Export width<select value={size} onChange={e => setSize(Number(e.target.value))}>{[512, 1024, 2048].map(n => <option key={n} value={n}>{n} px</option>)}</select></label><label className={styles.field}>Format<select value={format} onChange={e => setFormat(e.target.value as QrExportFormat)}><option value="png">PNG image</option><option value="svg">SVG vector</option><option value="pdf">PDF document</option></select></label></div>
          <button type="button" className={styles.download} disabled={!ready} onClick={() => void exportQr()}>{busy ? <LoaderCircle className={styles.spinner} size={17} aria-hidden="true" /> : <Download size={17} aria-hidden="true" />}{busy ? progress || 'Preparing your file…' : kind === 'bulk' ? 'Download batch ZIP' : `Download ${format.toUpperCase()}`}</button>
          {kind !== 'bulk' && <button type="button" className={styles.share} disabled={!ready} onClick={() => void exportQr(true)}><Share2 size={15} aria-hidden="true" /> Share QR image</button>}
        </fieldset>
        {busy && kind === 'bulk' && <button type="button" className={styles.textButton} onClick={() => { cancelled.current = true }}>Cancel batch</button>}
        <div aria-live="polite">{error && <p className={styles.error} role="alert">{error}</p>}{notice && <p className={styles.hint}>{notice}</p>}</div>
        <p className={styles.footnote}>No signup. No watermark. Scan with your phone before printing. Transparent codes are checked on white; test the actual surface you’ll use.</p>
      </aside>
      <ItemPolicyLinks />
      </div>
    </div>
    <details className={styles.help}><summary>How to use your QR code</summary><ol><li>Choose a content type and enter the information you want to share.</li><li>Pick a style, add a logo or frame, and wait for the scan check.</li><li>Download PNG for screens, SVG for scalable artwork, or PDF for print.</li><li>Try the exported file with your phone at the final printed size.</li></ol><p>Static QR codes store the content itself. Changing a destination later means creating a new code. A linked page still needs to remain online. This tool does not create tracked redirects, host files or process payments.</p></details>
  </section>
}
