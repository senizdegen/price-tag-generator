import type Konva from 'konva'
import QRCode from 'qrcode'
import { useEffect, useRef, useState } from 'react'
import { Ellipse, Group, Image as KImage, Layer, Line, Rect, Stage, Text, Transformer } from 'react-konva'
import { api } from '../api'
import type { Product, TemplateDefinition, TemplateElement } from '../types'
import { fillPlaceholders, fromPx, ptToPx, toPx } from './units'

interface Props {
  definition: TemplateDefinition
  product: Product | undefined
  zoom: number
  selectedId: string | null
  editable: boolean
  onSelect: (id: string | null) => void
  onChange: (id: string, patch: Partial<TemplateElement>) => void
  onZoom?: (factor: number) => void
}

/** Konva lays text out when a node is created, with whatever font is loaded at that moment.
 *  Wait for Noto Sans (both weights) so line breaks on the canvas match the PDF. */
function useFontsReady(): boolean {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let alive = true
    Promise.all([document.fonts.load('16px "Noto Sans"'), document.fonts.load('bold 16px "Noto Sans"')])
      .catch(() => undefined)
      .then(() => alive && setReady(true))
    return () => {
      alive = false
    }
  }, [])
  return ready
}

function useHtmlImage(src: string | null): HTMLImageElement | undefined {
  const [image, setImage] = useState<HTMLImageElement>()
  useEffect(() => {
    if (!src) return
    const img = new window.Image()
    img.onload = () => setImage(img)
    img.src = src
  }, [src])
  return src ? image : undefined
}

function AssetImage({ assetId, width, height }: { assetId: string; width: number; height: number }) {
  const image = useHtmlImage(assetId ? api.assetUrl(assetId) : null)
  if (!image) return <Rect width={width} height={height} fill="#f1f5f9" dash={[4, 3]} stroke="#94a3b8" strokeWidth={1} />
  const ratio = Math.min(width / image.width, height / image.height)
  const w = image.width * ratio
  const h = image.height * ratio
  return <KImage image={image} x={(width - w) / 2} y={(height - h) / 2} width={w} height={h} />
}

/** A real QR code for the current product's data (the PDF draws the same content as vectors). */
function QrCode({ data, size, color, background }: { data: string; size: number; color: string; background: string | null }) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    QRCode.toDataURL(data || ' ', {
      margin: 0,
      width: 512,
      errorCorrectionLevel: 'M',
      color: { dark: color, light: background ?? '#00000000' },
    })
      .then((url) => alive && setSrc(url))
      .catch(() => alive && setSrc(null))
    return () => {
      alive = false
    }
  }, [data, color, background])
  const image = useHtmlImage(src)
  if (!image) return <Rect width={size} height={size} fill={background ?? '#ffffff'} stroke="#cbd5e1" dash={[4, 3]} strokeWidth={1} />
  return <KImage image={image} width={size} height={size} />
}

function Shape({ element: e, product, zoom, unit }: { element: TemplateElement; product?: Product; zoom: number; unit: TemplateDefinition['unit'] }) {
  const px = (v: number) => toPx(v, unit, zoom)
  switch (e.type) {
    case 'text':
      return (
        <Text
          width={px(e.width)}
          height={px(e.height)}
          text={fillPlaceholders(e.text, product)}
          fontFamily="Noto Sans"
          fontSize={ptToPx(e.font_size, zoom)}
          fontStyle={e.bold ? 'bold' : 'normal'}
          fill={e.color}
          align={e.align}
          verticalAlign={e.valign}
          lineHeight={e.line_height}
          wrap="word"
          ellipsis
        />
      )
    case 'rect':
      return (
        <Rect
          width={px(e.width)}
          height={px(e.height)}
          cornerRadius={px(e.radius)}
          fill={e.fill ?? undefined}
          stroke={e.stroke && e.stroke_width > 0 ? e.stroke : undefined}
          strokeWidth={ptToPx(e.stroke_width, zoom)}
          dash={e.dash?.map((d) => ptToPx(d, zoom))}
        />
      )
    case 'ellipse':
      return (
        <Ellipse
          x={px(e.width) / 2}
          y={px(e.height) / 2}
          radiusX={px(e.width) / 2}
          radiusY={px(e.height) / 2}
          fill={e.fill ?? undefined}
          stroke={e.stroke && e.stroke_width > 0 ? e.stroke : undefined}
          strokeWidth={ptToPx(e.stroke_width, zoom)}
        />
      )
    case 'line':
      return (
        <Line
          points={[0, 0, px(e.x2 - e.x), px(e.y2 - e.y)]}
          stroke={e.stroke}
          strokeWidth={Math.max(1, ptToPx(e.stroke_width, zoom))}
          dash={e.dash?.map((d) => ptToPx(d, zoom))}
          hitStrokeWidth={10}
        />
      )
    case 'qr':
      return <QrCode data={fillPlaceholders(e.data, product)} size={px(e.size)} color={e.color} background={e.background} />
    case 'image':
      return <AssetImage assetId={e.asset_id} width={px(e.width)} height={px(e.height)} />
  }
}

export default function Canvas({ definition, product, zoom, selectedId, editable, onSelect, onChange, onZoom }: Props) {
  const { unit } = definition
  const width = toPx(definition.size.width, unit, zoom)
  const height = toPx(definition.size.height, unit, zoom)
  const fontsReady = useFontsReady()
  const transformer = useRef<Konva.Transformer>(null)
  const selected = definition.elements.find((e) => e.id === selectedId)
  // Double-click on a text element edits its raw template text ({name}, …) right on the canvas.
  const [editingId, setEditingId] = useState<string | null>(null)
  const editing = definition.elements.find((e) => e.id === editingId)

  // Ctrl/⌘ + wheel zooms the canvas. React wheel listeners are passive, so attach a native one.
  const frame = useRef<HTMLDivElement>(null)
  const zoomRef = useRef(onZoom)
  zoomRef.current = onZoom
  useEffect(() => {
    const el = frame.current
    if (!el) return
    const onWheel = (ev: WheelEvent) => {
      if (!zoomRef.current || !(ev.ctrlKey || ev.metaKey)) return
      ev.preventDefault()
      zoomRef.current(ev.deltaY < 0 ? 1.1 : 1 / 1.1)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [fontsReady])

  useEffect(() => {
    const tr = transformer.current
    if (!tr) return
    const node = selectedId && editable && !editingId ? tr.getStage()?.findOne(`#el-${selectedId}`) : undefined
    tr.nodes(node ? [node] : [])
    tr.getLayer()?.batchDraw()
  }, [selectedId, editable, definition, editingId, fontsReady])

  function handleDragEnd(e: TemplateElement, node: Konva.Node) {
    const x = fromPx(node.x(), unit, zoom)
    const y = fromPx(node.y(), unit, zoom)
    if (e.type === 'line') {
      onChange(e.id, { x, y, x2: e.x2 + (x - e.x), y2: e.y2 + (y - e.y) })
    } else {
      onChange(e.id, { x, y })
    }
  }

  function handleTransformEnd(e: TemplateElement, node: Konva.Node) {
    const sx = node.scaleX()
    const sy = node.scaleY()
    node.scale({ x: 1, y: 1 })
    const x = fromPx(node.x(), unit, zoom)
    const y = fromPx(node.y(), unit, zoom)
    const round = (v: number) => Math.round(v * 1000) / 1000
    if (e.type === 'qr') onChange(e.id, { x, y, size: round(e.size * Math.max(sx, sy)) })
    else if (e.type === 'line') onChange(e.id, { x, y, x2: round(x + (e.x2 - e.x) * sx), y2: round(y + (e.y2 - e.y) * sy) })
    else onChange(e.id, { x, y, width: round(Math.max(0.1, e.width * sx)), height: round(Math.max(0.1, e.height * sy)) })
  }

  const setCursor = (ev: Konva.KonvaEventObject<MouseEvent>, cursor: string) => {
    const container = ev.target.getStage()?.container()
    if (container) container.style.cursor = cursor
  }

  if (!fontsReady) {
    return <div className="animate-pulse rounded-sm bg-white/70" style={{ width, height }} />
  }

  return (
    <div ref={frame} className="relative rounded-[2px] shadow-[0_0_0_1px_rgb(15_23_42/0.06),0_24px_48px_-20px_rgb(15_23_42/0.35)]">
      <Stage width={width} height={height} onMouseDown={(ev) => ev.target === ev.target.getStage() && onSelect(null)}>
        <Layer clipX={0} clipY={0} clipWidth={width} clipHeight={height}>
          <Rect width={width} height={height} fill={definition.background ?? '#ffffff'} onMouseDown={() => onSelect(null)} />
          {definition.elements.map((e) => (
            <Group
              key={e.id}
              id={`el-${e.id}`}
              x={toPx(e.x, unit, zoom)}
              y={toPx(e.y, unit, zoom)}
              draggable={editable}
              opacity={e.id === editingId ? 0 : 1}
              onMouseDown={() => onSelect(e.id)}
              onTap={() => onSelect(e.id)}
              onDblClick={() => editable && e.type === 'text' && setEditingId(e.id)}
              onDblTap={() => editable && e.type === 'text' && setEditingId(e.id)}
              onMouseEnter={(ev) => editable && setCursor(ev, 'move')}
              onMouseLeave={(ev) => setCursor(ev, 'default')}
              onDragStart={() => onSelect(e.id)}
              onDragEnd={(ev) => handleDragEnd(e, ev.target)}
              onTransformEnd={(ev) => handleTransformEnd(e, ev.target)}
            >
              <Shape element={e} product={product} zoom={zoom} unit={unit} />
            </Group>
          ))}
        </Layer>
        <Layer>
          <Transformer
            ref={transformer}
            rotateEnabled={false}
            keepRatio={selected?.type === 'qr'}
            enabledAnchors={selected?.type === 'qr' ? ['top-left', 'top-right', 'bottom-left', 'bottom-right'] : undefined}
            ignoreStroke
            flipEnabled={false}
            borderStroke="#7631c4"
            borderStrokeWidth={1.5}
            anchorStroke="#7631c4"
            anchorFill="#ffffff"
            anchorSize={8}
            anchorCornerRadius={2}
          />
        </Layer>
      </Stage>
      {editing?.type === 'text' && (
        <textarea
          autoFocus
          className="absolute resize-none rounded-[2px] bg-white p-0 shadow-[0_0_0_2px_#7631c4] outline-none"
          style={{
            left: toPx(editing.x, unit, zoom),
            top: toPx(editing.y, unit, zoom),
            width: toPx(editing.width, unit, zoom),
            minHeight: toPx(editing.height, unit, zoom),
            fontFamily: 'Noto Sans',
            fontSize: ptToPx(editing.font_size, zoom),
            fontWeight: editing.bold ? 700 : 400,
            lineHeight: editing.line_height,
            textAlign: editing.align,
            color: editing.color,
          }}
          value={editing.text}
          onChange={(ev) => onChange(editing.id, { text: ev.target.value })}
          onBlur={() => setEditingId(null)}
          onKeyDown={(ev) => {
            if (ev.key === 'Escape' || (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey))) setEditingId(null)
          }}
        />
      )}
    </div>
  )
}
