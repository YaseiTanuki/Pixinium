import type { Gradient } from 'qr-code-styling'
import { escapeSvgText, type QrDesign } from './design'
import { limitPayload } from './payloads'

export type QrArtwork = { svg: string; canvas: HTMLCanvasElement; verified: boolean; width: number; height: number }
export type QrExportFormat = 'png' | 'svg' | 'pdf'

export async function loadLocalImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    const timer = setTimeout(() => { image.src = ''; reject(new Error('This image could not be loaded. Try a smaller PNG or JPEG.')) }, 10000)
    image.onload = () => { clearTimeout(timer); resolve(image) }
    image.onerror = () => { clearTimeout(timer); reject(new Error('This image could not be loaded. Try a PNG or JPEG.')) }
    image.src = source
  })
}

/** Re-encode uploaded raster images locally; no SVG scripts, remote URLs or EXIF are carried into exports. */
export async function readQrImage(file: File, maxSize = 512) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('Choose a PNG, JPEG or WebP image.')
  if (file.size > 5 * 1024 * 1024) throw new Error('Choose an image smaller than 5 MB.')
  const url = URL.createObjectURL(file)
  try {
    const image = await loadLocalImage(url)
    if (image.naturalWidth > 8192 || image.naturalHeight > 8192) throw new Error('Image dimensions must be 8192 pixels or smaller.')
    const scale = Math.min(1, maxSize / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Image processing is unavailable in this browser.')
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png')
  } finally { URL.revokeObjectURL(url) }
}

export async function renderQr(data: string, design: QrDesign, width = 512): Promise<QrArtwork> {
  limitPayload(data)
  const { default: QRCodeStyling } = await import('qr-code-styling')
  const band = design.frame === 'bottom' || design.frame === 'top' ? Math.round(width * .14) : 0
  const padding = design.frame === 'none' ? 0 : Math.round(width * .04)
  const qrSize = width - padding * 2
  const height = width + band
  const y = padding + (design.frame === 'top' ? band : 0)
  const gradient: Gradient | undefined = design.gradient === 'none' ? undefined : {
    type: design.gradient, rotation: Math.PI / 4,
    colorStops: [{ offset: 0, color: design.foreground }, { offset: 1, color: design.secondary }],
  }
  // qr-code-styling 1.9 embeds qrcode-generator's single-byte string encoder.
  // Supply UTF-8 bytes explicitly so Vietnamese, emoji and other scripts survive scans.
  const utf8Data = Array.from(new TextEncoder().encode(data), byte => String.fromCharCode(byte)).join('')
  const qr = new QRCodeStyling({ width: qrSize, height: qrSize, type: 'svg', data: utf8Data,
    // Four quiet modules even for the smallest (version 1) symbol.
    margin: Math.ceil(qrSize * .14),
    qrOptions: { mode: 'Byte', errorCorrectionLevel: design.logo ? 'H' : design.level },
    dotsOptions: { color: design.foreground, type: design.dots, gradient },
    cornersSquareOptions: { color: design.foreground, type: design.eyes },
    cornersDotOptions: { color: design.foreground, type: design.pupils },
    backgroundOptions: { color: design.transparent || design.backgroundImage ? 'transparent' : design.background },
    image: design.logo || undefined,
    imageOptions: { saveAsBlob: true, hideBackgroundDots: true, imageSize: .24, margin: Math.max(3, Math.round(width * .008)), crossOrigin: 'anonymous' },
  })
  const blob = await qr.getRawData('svg')
  if (!(blob instanceof Blob)) throw new Error('QR generation failed. Shorten your content or try a simpler design.')
  const inner = (await blob.text()).replace(/^<\?xml[^>]*>\s*/, '').replace('<svg ', `<svg x="${padding}" y="${y}" `)
  const framed = design.frame !== 'none'
  const background = framed ? `<rect width="${width}" height="${height}" rx="${padding}" fill="${design.foreground}"/><rect x="${padding}" y="${y}" width="${qrSize}" height="${qrSize}" rx="${padding / 2}" fill="${design.transparent ? 'white' : design.background}"/>` : design.transparent ? '' : `<rect width="${width}" height="${height}" fill="${design.background}"/>`
  const artwork = design.backgroundImage ? `<image href="${design.backgroundImage}" x="${padding}" y="${y}" width="${qrSize}" height="${qrSize}" preserveAspectRatio="xMidYMid slice" opacity="0.16"/>` : ''
  const caption = band ? `<text x="${width / 2}" y="${design.frame === 'top' ? band * .62 : width + band * .36}" text-anchor="middle" dominant-baseline="middle" fill="white" font-family="Arial,sans-serif" font-weight="700" font-size="${Math.round(width * .043)}">${escapeSvgText(design.caption.slice(0, 32) || 'SCAN ME')}</text>` : ''
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${background}${artwork}${inner}${caption}</svg>`
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const image = await loadLocalImage(url)
    const canvas = document.createElement('canvas')
    canvas.width = width; canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('QR generation is unavailable in this browser.')
    context.drawImage(image, 0, 0)
    // Transparent codes are tested against white, as shown in the preview.
    const sample = document.createElement('canvas')
    const scale = Math.min(1, 1024 / width)
    sample.width = Math.round(width * scale); sample.height = Math.round(height * scale)
    const sampleContext = sample.getContext('2d', { willReadFrequently: true })!
    sampleContext.fillStyle = '#ffffff'; sampleContext.fillRect(0, 0, sample.width, sample.height)
    sampleContext.drawImage(canvas, 0, 0, sample.width, sample.height)
    const pixels = sampleContext.getImageData(0, 0, sample.width, sample.height)
    const { default: jsQR } = await import('jsqr')
    const result = jsQR(pixels.data, pixels.width, pixels.height, { inversionAttempts: 'attemptBoth' })
    return { svg, canvas, verified: result?.data === data, width, height }
  } finally { URL.revokeObjectURL(url) }
}

export async function qrExportBlob(artwork: QrArtwork, format: QrExportFormat): Promise<Blob> {
  if (!artwork.verified) throw new Error('This design did not pass the scan check. Try square dots, darker colors or a smaller logo.')
  if (format === 'svg') return new Blob([artwork.svg], { type: 'image/svg+xml' })
  if (format === 'pdf') {
    const { jsPDF } = await import('jspdf')
    const pdf = new jsPDF({ orientation: artwork.width > artwork.height ? 'landscape' : 'portrait', unit: 'pt', format: [artwork.width, artwork.height], compress: true })
    // Preserve the same white surface used for transparent-code verification.
    pdf.addImage(artwork.canvas.toDataURL('image/png'), 'PNG', 0, 0, artwork.width, artwork.height)
    return pdf.output('blob')
  }
  return new Promise((resolve, reject) => artwork.canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG export failed. Try SVG instead.')), 'image/png'))
}

export function downloadQrBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob), link = document.createElement('a')
  link.href = url; link.download = name; document.body.appendChild(link); link.click(); link.remove()
  // Keep the URL alive long enough for browsers to begin saving.
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
