import type { ElementType, TemplateDefinition, TemplateElement, Unit } from '../types'

export const BLANK_TEMPLATE: TemplateDefinition = {
  unit: 'mm',
  size: { width: 60, height: 40 },
  background: '#FFFFFF',
  elements: [
    {
      id: 'title',
      type: 'text',
      x: 3,
      y: 3,
      width: 54,
      height: 8,
      text: '{name}',
      font_size: 9,
      bold: true,
      color: '#000000',
      align: 'center',
      valign: 'top',
      max_lines: 2,
      line_height: 1.2,
    },
    {
      id: 'price',
      type: 'text',
      x: 3,
      y: 14,
      width: 30,
      height: 10,
      text: '{price_without_tariff|money}',
      font_size: 16,
      bold: true,
      color: '#000000',
      align: 'left',
      valign: 'middle',
      max_lines: 1,
      line_height: 1.2,
    },
    { id: 'qr', type: 'qr', x: 38, y: 14, size: 20, data: '{qr_data}', color: '#000000', background: null },
  ],
}

function uniqueId(type: ElementType, existing: TemplateElement[]): string {
  const taken = new Set(existing.map((e) => e.id))
  let n = 1
  while (taken.has(`${type}-${n}`)) n++
  return `${type}-${n}`
}

/** A new element of `type` placed near the top-left; sizes are given in mm and converted. */
export function newElement(type: ElementType, existing: TemplateElement[], unit: Unit): TemplateElement {
  const k = unit === 'cm' ? 0.1 : 1
  const id = uniqueId(type, existing)
  const at = { id, x: 2 * k, y: 2 * k }
  switch (type) {
    case 'text':
      return {
        ...at,
        type,
        width: 30 * k,
        height: 6 * k,
        text: 'Текст {name}',
        font_size: 8,
        bold: false,
        color: '#000000',
        align: 'left',
        valign: 'top',
        max_lines: null,
        line_height: 1.2,
      }
    case 'rect':
      return { ...at, type, width: 20 * k, height: 10 * k, fill: '#882FCE', stroke: null, stroke_width: 0, radius: 1 * k, dash: null }
    case 'ellipse':
      return { ...at, type, width: 8 * k, height: 8 * k, fill: '#BBDB4C', stroke: null, stroke_width: 0 }
    case 'line':
      return { ...at, type, x2: 22 * k, y2: 2 * k, stroke: '#000000', stroke_width: 0.5, dash: null }
    case 'qr':
      return { ...at, type, size: 15 * k, data: '{qr_data}', color: '#000000', background: '#FFFFFF' }
    case 'image':
      return { ...at, type, width: 8 * k, height: 8 * k, asset_id: '' }
  }
}

export const ELEMENT_LABELS: Record<ElementType, string> = {
  text: 'Текст',
  rect: 'Прямоугольник',
  ellipse: 'Круг / эллипс',
  line: 'Линия',
  qr: 'QR-код',
  image: 'Картинка',
}
