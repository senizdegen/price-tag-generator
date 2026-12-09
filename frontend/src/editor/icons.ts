import { Circle, Image as ImageIcon, Minus, QrCode, Square, Type, type LucideIcon } from 'lucide-react'
import type { ElementType } from '../types'

export const ELEMENT_ICONS: Record<ElementType, LucideIcon> = {
  text: Type,
  rect: Square,
  ellipse: Circle,
  line: Minus,
  qr: QrCode,
  image: ImageIcon,
}
