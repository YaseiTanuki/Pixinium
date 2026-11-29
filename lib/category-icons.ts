import { Gamepad2, Image, LayoutGrid, Music2, Type, Wrench, QrCode } from 'lucide-react'

const icons = { image: Image, music: Music2, gamepad: Gamepad2, type: Type, grid: LayoutGrid, wrench: Wrench, 'qr-code': QrCode }

export function categoryIcon(key: string) {
  return icons[key as keyof typeof icons] ?? LayoutGrid
}
