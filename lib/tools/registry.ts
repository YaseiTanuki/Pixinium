/** Tool identities belong to code. Catalog data supplies titles, URLs and descriptions. */
export const TOOL_DEFINITIONS = {
  'qr-code-generator': { name: 'QR Code Generator', icon: 'qr-code', cover: { url: '/illustrations/qr-code-generator.svg', altText: 'A QR code card floating over warm geometric shapes', width: 1200, height: 800, focalX: 50, focalY: 50 } },
} as const

export type ToolKey = keyof typeof TOOL_DEFINITIONS

export function isToolKey(value: string): value is ToolKey {
  return Object.hasOwn(TOOL_DEFINITIONS, value)
}
