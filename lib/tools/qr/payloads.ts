export type QrField = { key: string; label: string; type?: 'textarea' | 'email' | 'tel' | 'datetime-local' | 'number' | 'password'; placeholder?: string; required?: boolean; options?: readonly string[] }
type PayloadDefinition = { label: string; fields: readonly QrField[]; encode: (values: Record<string, string>) => string }
export const MAX_QR_BYTES = 1500
export const MAX_BATCH_CODES = 50
const field = (key: string, label: string, options: Omit<QrField, 'key' | 'label'> = {}): QrField => ({ key, label, ...options })
const need = (v: Record<string, string>, key: string, label: string) => {
  const value = (v[key] ?? '').trim()
  if (!value) throw new Error(`Enter ${label}.`)
  return value
}
// QR payloads are data. Escape protocol delimiters before composing records.
export const escapeWifi = (value: string) => value.replace(/[\\;,:\"]/g, '\\$&')
export const escapeRecord = (value: string) => value.replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/[,;]/g, '\\$&')
const record = (name: string, value?: string) => value?.trim() ? `${name}:${escapeRecord(value.trim())}` : ''
function webUrl(value: string) {
  const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`)
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || !url.hostname.includes('.')) throw new Error('Enter a public HTTP or HTTPS link, such as https://example.com.')
  return url.href
}
function phone(value: string) {
  const number = value.replace(/[\s().-]/g, '')
  if (!/^\+?[0-9]{5,15}$/.test(number)) throw new Error('Enter a valid phone number, including the country code.')
  return number
}
function utc(value: string) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) throw new Error('Choose a valid event date and time.')
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
}
const linkFields = [field('url', 'Website link', { placeholder: 'https://example.com', required: true })]
const encodeLink = (v: Record<string, string>) => webUrl(need(v, 'url', 'a website link'))
const upiFields = [field('payee', 'UPI ID', { placeholder: 'name@bank', required: true }), field('name', 'Recipient name'), field('amount', 'Amount (INR)', { type: 'number' }), field('note', 'Payment note')]
function upi(v: Record<string, string>) {
  const payee = need(v, 'payee', 'a UPI ID')
  if (!/^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/.test(payee)) throw new Error('Enter a valid UPI ID, such as name@bank.')
  const params = new URLSearchParams({ pa: payee, cu: 'INR' })
  if (v.name?.trim()) params.set('pn', v.name.trim())
  if (v.note?.trim()) params.set('tn', v.note.trim())
  if (v.amount?.trim()) {
    if (!/^\d+(\.\d{1,2})?$/.test(v.amount) || Number(v.amount) <= 0 || Number(v.amount) > 1e9) throw new Error('Enter a positive amount with up to two decimal places.')
    params.set('am', Number(v.amount).toFixed(2))
  }
  return `upi://pay?${params}`
}

/** Add a QR content type here; the form and payload preview follow this registry. */
export const QR_PAYLOADS = {
  url: { label: 'Website', fields: linkFields, encode: encodeLink },
  text: { label: 'Text', fields: [field('text', 'Your text', { type: 'textarea', required: true })], encode: v => need(v, 'text', 'some text') },
  wifi: { label: 'Wi-Fi', fields: [field('ssid', 'Network name', { required: true }), field('security', 'Security', { options: ['WPA', 'WEP', 'nopass'] }), field('password', 'Password', { type: 'password' }), field('hidden', 'Hidden network', { options: ['No', 'Yes'] })], encode: v => {
    const security = v.security || 'WPA'
    if (!['WPA', 'WEP', 'nopass'].includes(security)) throw new Error('Choose a valid Wi-Fi security type.')
    const ssid = need(v, 'ssid', 'a network name')
    const password = security === 'nopass' ? '' : need(v, 'password', 'the network password')
    return `WIFI:T:${security};S:${escapeWifi(ssid)};P:${escapeWifi(password)};H:${v.hidden === 'Yes'};;`
  } },
  contact: { label: 'Contact card', fields: [field('first', 'First name', { required: true }), field('last', 'Last name'), field('company', 'Company'), field('job', 'Job title'), field('phone', 'Phone', { type: 'tel' }), field('email', 'Email', { type: 'email' }), field('url', 'Website'), field('address', 'Address')], encode: v => {
    const first = need(v, 'first', 'a first name')
    return ['BEGIN:VCARD', 'VERSION:3.0', `N:${escapeRecord(v.last || '')};${escapeRecord(first)};;;`, `FN:${escapeRecord([first, v.last].filter(Boolean).join(' '))}`, record('ORG', v.company), record('TITLE', v.job), v.phone?.trim() ? `TEL:${phone(v.phone)}` : '', record('EMAIL', v.email), v.url?.trim() ? `URL:${webUrl(v.url.trim())}` : '', v.address?.trim() ? `ADR:;;${escapeRecord(v.address.trim())};;;;` : '', 'END:VCARD'].filter(Boolean).join('\r\n')
  } },
  email: { label: 'Email', fields: [field('email', 'Email address', { type: 'email', required: true }), field('subject', 'Subject'), field('message', 'Message', { type: 'textarea' })], encode: v => {
    const email = need(v, 'email', 'an email address')
    if (!/^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(email)) throw new Error('Enter a valid email address.')
    const params = new URLSearchParams()
    if (v.subject) params.set('subject', v.subject)
    if (v.message) params.set('body', v.message)
    return `mailto:${email}${params.size ? `?${params.toString().replace(/\+/g, '%20')}` : ''}`
  } },
  phone: { label: 'Phone', fields: [field('phone', 'Phone number', { type: 'tel', placeholder: '+66812345678', required: true })], encode: v => `tel:${phone(need(v, 'phone', 'a phone number'))}` },
  sms: { label: 'SMS', fields: [field('phone', 'Phone number', { type: 'tel', required: true }), field('message', 'Message', { type: 'textarea' })], encode: v => `sms:${phone(need(v, 'phone', 'a phone number'))}${v.message ? `?body=${encodeURIComponent(v.message)}` : ''}` },
  whatsapp: { label: 'WhatsApp', fields: [field('phone', 'Phone with country code', { type: 'tel', required: true }), field('message', 'Message', { type: 'textarea' })], encode: v => `https://wa.me/${phone(need(v, 'phone', 'a phone number')).replace(/^\+/, '')}${v.message ? `?text=${encodeURIComponent(v.message)}` : ''}` },
  menu: { label: 'Restaurant menu', fields: [field('url', 'Menu link', { placeholder: 'https://example.com/menu.pdf', required: true })], encode: encodeLink },
  social: { label: 'Social profile', fields: [field('url', 'Profile or playlist link', { placeholder: 'https://instagram.com/yourname', required: true })], encode: encodeLink },
  location: { label: 'Map location', fields: [field('latitude', 'Latitude', { type: 'number', required: true }), field('longitude', 'Longitude', { type: 'number', required: true })], encode: v => {
    const lat = Number(need(v, 'latitude', 'a latitude')), lng = Number(need(v, 'longitude', 'a longitude'))
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new Error('Latitude must be -90 to 90 and longitude -180 to 180.')
    return `geo:${lat},${lng}`
  } },
  event: { label: 'Event', fields: [field('title', 'Event name', { required: true }), field('start', 'Starts (your local time)', { type: 'datetime-local', required: true }), field('end', 'Ends (your local time)', { type: 'datetime-local', required: true }), field('location', 'Location'), field('description', 'Description', { type: 'textarea' }), field('url', 'RSVP link (optional)')], encode: v => {
    const title = need(v, 'title', 'an event name'), start = utc(need(v, 'start', 'a start time')), end = utc(need(v, 'end', 'an end time'))
    if (end <= start) throw new Error('The event must end after it starts.')
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pixinium//QR Tools//EN', 'BEGIN:VEVENT', `UID:${start}-${encodeURIComponent(title)}@pixinium.com`, `DTSTAMP:${start}`, `DTSTART:${start}`, `DTEND:${end}`, record('SUMMARY', title), record('LOCATION', v.location), record('DESCRIPTION', v.description), v.url?.trim() ? `URL:${webUrl(v.url.trim())}` : '', 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n')
  } },
  upi: { label: 'UPI payment', fields: upiFields, encode: upi },
  gift: { label: 'Wedding / gift (UPI)', fields: upiFields, encode: upi },
  bulk: { label: 'Bulk / ZIP', fields: [field('lines', 'One link or text per line', { type: 'textarea', placeholder: 'https://example.com\nHello world', required: true })], encode: v => batchPayloads(v.lines || '')[0] },
} satisfies Record<string, PayloadDefinition>

export type QrPayloadKind = keyof typeof QR_PAYLOADS
export function limitPayload(value: string) {
  if (new TextEncoder().encode(value).byteLength > MAX_QR_BYTES) throw new Error(`This content is too long. Keep it below ${MAX_QR_BYTES.toLocaleString()} UTF-8 bytes.`)
  return value
}
export function batchPayloads(value: string) {
  const lines = value.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
  if (!lines.length) throw new Error('Add at least one link or line of text.')
  if (lines.length > MAX_BATCH_CODES) throw new Error(`Create up to ${MAX_BATCH_CODES} codes per batch.`)
  return lines.map(limitPayload)
}
export function buildQrPayload(kind: QrPayloadKind, values: Record<string, string>) {
  return limitPayload(QR_PAYLOADS[kind].encode(values))
}
