import type { Product, TemplateDefinition, TemplateElement, Unit } from '../types'

export const MM_PER_UNIT: Record<Unit, number> = { mm: 1, cm: 10 }
export const MM_PER_PT = 25.4 / 72

/** Template units → screen pixels at `zoom` px per mm. */
export const toPx = (value: number, unit: Unit, zoom: number) => value * MM_PER_UNIT[unit] * zoom

/** Screen pixels → template units, rounded to 0.1 mm. */
export function fromPx(px: number, unit: Unit, zoom: number): number {
  const mm = Math.round((px / zoom) * 10) / 10
  return Math.round((mm / MM_PER_UNIT[unit]) * 1000) / 1000
}

export const ptToPx = (pt: number, zoom: number) => pt * MM_PER_PT * zoom

const GEOMETRY_KEYS = ['x', 'y', 'width', 'height', 'x2', 'y2', 'size', 'radius'] as const

/** Re-express a template in another unit without changing its physical size. */
export function convertUnit(def: TemplateDefinition, unit: Unit): TemplateDefinition {
  const k = MM_PER_UNIT[def.unit] / MM_PER_UNIT[unit]
  const round = (v: number) => Math.round(v * k * 1000) / 1000
  return {
    ...def,
    unit,
    size: { width: round(def.size.width), height: round(def.size.height) },
    elements: def.elements.map((element) => {
      const next: Record<string, unknown> = { ...element }
      for (const key of GEOMETRY_KEYS) {
        if (typeof next[key] === 'number') next[key] = round(next[key] as number)
      }
      return next as unknown as TemplateElement
    }),
  }
}

const NBSP = ' '
const groupDigits = (v: unknown) =>
  Math.trunc(Number(v))
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, NBSP)

/** Client-side approximation of backend placeholders (the PNG preview is the source of truth). */
export function fillPlaceholders(text: string, product: Product | undefined): string {
  if (!product) return text
  return text.replace(/\{\{|\}\}|\{([^{}]*)\}/g, (token, expr: string | undefined) => {
    if (token === '{{') return '{'
    if (token === '}}') return '}'
    const [path, formatter] = (expr ?? '').split('|').map((s) => s.trim())
    let value: unknown = product
    for (const part of path.split('.')) {
      value = value && typeof value === 'object' ? (value as Record<string, unknown>)[part] : undefined
    }
    if (value === undefined) return token
    if (formatter === 'int') return groupDigits(value)
    if (formatter === 'money') return `${groupDigits(value)}${NBSP}${product.currency === 'KZT' ? '₸' : product.currency}`
    if (formatter === 'upper') return String(value).toUpperCase()
    return String(value)
  })
}

/** Product fields offered as one-click chips in the text editor. */
export const PLACEHOLDER_HELP: { token: string; label: string }[] = [
  { token: '{name}', label: 'Название' },
  { token: '{price_without_tariff|money}', label: 'Цена' },
  { token: '{price_with_tariff|money}', label: 'Цена с тарифом' },
  { token: '{installment.monthly_payment|int}', label: 'Платёж в месяц' },
  { token: '{installment.months}', label: 'Месяцев' },
  { token: '{tariff.minutes_to_other_networks}', label: 'Минуты' },
  { token: '{tariff.internet_gb}', label: 'Интернет, ГБ' },
  { token: '{qr_data}', label: 'Ссылка QR' },
  { token: '{id}', label: 'Артикул' },
]
