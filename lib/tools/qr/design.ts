import type { DotType, CornerSquareType, CornerDotType, ErrorCorrectionLevel } from 'qr-code-styling'

export type QrDesign = {
  foreground: string; background: string; secondary: string
  gradient: 'none' | 'linear' | 'radial'
  dots: DotType; eyes: CornerSquareType; pupils: CornerDotType
  level: ErrorCorrectionLevel
  transparent: boolean
  frame: 'none' | 'bottom' | 'top' | 'border'
  caption: string
  logo: string; backgroundImage: string
}
export const DEFAULT_QR_DESIGN: QrDesign = { foreground: '#24201d', background: '#ffffff', secondary: '#7b3547', gradient: 'none', dots: 'square', eyes: 'square', pupils: 'square', level: 'Q', transparent: false, frame: 'none', caption: 'SCAN ME', logo: '', backgroundImage: '' }
export const QR_PALETTES = [
  ['Ink', '#24201d', '#ffffff'], ['Bordeaux', '#8e273c', '#fff8f0'], ['Forest', '#154e37', '#f0faf0'], ['Ocean', '#164f87', '#f1f7ff'], ['Midnight', '#253056', '#f3f0ff'], ['Espresso', '#57361e', '#fff6e6'], ['Plum', '#642f68', '#fff1fc'], ['Terracotta', '#853b27', '#fff5ef'], ['Teal', '#14585b', '#effcfa'], ['Olive', '#414a20', '#f8faee'], ['Rose', '#842b52', '#fff3f6'], ['Slate', '#374151', '#f9fafb'],
] as const

function luminance(hex: string) {
  const channels = hex.replace('#', '').match(/../g)!.map(value => {
    const s = parseInt(value, 16) / 255
    return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4
  })
  return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722
}
export function contrastRatio(foreground: string, background: string) {
  const a = luminance(foreground), b = luminance(background)
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05)
}
export function designContrast(design: QrDesign) {
  const bg = design.transparent ? '#ffffff' : design.background
  return Math.min(contrastRatio(design.foreground, bg), ...(design.gradient === 'none' ? [] : [contrastRatio(design.secondary, bg)]))
}
export const escapeSvgText = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]!))
