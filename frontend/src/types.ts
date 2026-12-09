// Mirrors backend/app/rendering/dsl.py and app/schemas.py.

export type Unit = 'mm' | 'cm'

interface BaseElement {
  id: string
  x: number
  y: number
}

export interface TextElement extends BaseElement {
  type: 'text'
  width: number
  height: number
  text: string
  font_size: number
  bold: boolean
  color: string
  align: 'left' | 'center' | 'right'
  valign: 'top' | 'middle' | 'bottom'
  max_lines: number | null
  line_height: number
}

export interface RectElement extends BaseElement {
  type: 'rect'
  width: number
  height: number
  fill: string | null
  stroke: string | null
  stroke_width: number
  radius: number
  dash: number[] | null
}

export interface EllipseElement extends BaseElement {
  type: 'ellipse'
  width: number
  height: number
  fill: string | null
  stroke: string | null
  stroke_width: number
}

export interface LineElement extends BaseElement {
  type: 'line'
  x2: number
  y2: number
  stroke: string
  stroke_width: number
  dash: number[] | null
}

export interface QrElement extends BaseElement {
  type: 'qr'
  size: number
  data: string
  color: string
  background: string | null
}

export interface ImageElement extends BaseElement {
  type: 'image'
  width: number
  height: number
  asset_id: string
}

export type TemplateElement =
  | TextElement
  | RectElement
  | EllipseElement
  | LineElement
  | QrElement
  | ImageElement

export type ElementType = TemplateElement['type']

export interface TemplateDefinition {
  unit: Unit
  size: { width: number; height: number }
  background: string | null
  elements: TemplateElement[]
}

export interface TemplateOut {
  id: string
  name: string
  definition: TemplateDefinition
  updated_at: string
}

export interface Product {
  id: string
  name: string
  currency: string
  price_without_tariff: number
  price_with_tariff: number
  installment: { monthly_payment: number; months: number }
  tariff: { minutes_to_other_networks: number; internet_gb: number }
  qr_data: string
}

export interface User {
  username: string
  role: 'editor' | 'viewer'
}

export interface AssetOut {
  id: string
  name: string
  content_type: string
}

export interface PageSettings {
  margin: number
  gap: number
  cut_lines: boolean
}

export interface PrintItem {
  product_id: string
  copies: number
}

export interface PrintRequest {
  template_id: string
  items: PrintItem[]
  page: PageSettings
}
