import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, CheckCircle2, Eye, Maximize, Package, Printer, Redo2, Save, Undo2, ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { api } from '../api'
import { useAuth } from '../auth'
import { useFeedback } from '../components/feedback'
import { Badge, Button, IconButton, Spinner, buttonClass } from '../components/ui'
import Canvas from '../editor/Canvas'
import { newElement } from '../editor/defaults'
import { ELEMENT_ICONS } from '../editor/icons'
import LayersPanel from '../editor/LayersPanel'
import PreviewPane from '../editor/PreviewPane'
import { ElementProperties, TemplateProperties } from '../editor/PropertiesPanel'
import { MM_PER_UNIT, convertUnit } from '../editor/units'
import type { ElementType, TemplateDefinition, TemplateElement } from '../types'

const ADDABLE: ElementType[] = ['text', 'rect', 'ellipse', 'line', 'qr', 'image']
const HISTORY_LIMIT = 100
const PALETTE_LABELS: Record<ElementType, string> = { text: 'Текст', rect: 'Плашка', ellipse: 'Круг', line: 'Линия', qr: 'QR-код', image: 'Картинка' }

function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }))
    observer.observe(el)
    return () => observer.disconnect()
  })
  return [ref, size] as const
}

/** Undo/redo for the draft. Rapid edits of the same field (typing, nudging) merge into one step. */
function useHistory() {
  const past = useRef<TemplateDefinition[]>([])
  const future = useRef<TemplateDefinition[]>([])
  const last = useRef({ key: '', at: 0 })
  return {
    record(current: TemplateDefinition, key: string) {
      const now = Date.now()
      if (!(key && key === last.current.key && now - last.current.at < 800)) {
        past.current.push(current)
        if (past.current.length > HISTORY_LIMIT) past.current.shift()
      }
      future.current = []
      last.current = { key, at: now }
    },
    undo(current: TemplateDefinition) {
      const prev = past.current.pop()
      if (prev) future.current.push(current)
      last.current = { key: '', at: 0 }
      return prev
    },
    redo(current: TemplateDefinition) {
      const next = future.current.pop()
      if (next) past.current.push(current)
      last.current = { key: '', at: 0 }
      return next
    },
    clear() {
      past.current = []
      future.current = []
    },
    canUndo: () => past.current.length > 0,
    canRedo: () => future.current.length > 0,
  }
}

const isMac = navigator.platform.toLowerCase().includes('mac')
const MOD = isMac ? '⌘' : 'Ctrl'

export default function Editor() {
  const { id = '' } = useParams()
  const { user } = useAuth()
  const editable = user?.role === 'editor'
  const client = useQueryClient()
  const navigate = useNavigate()
  const { toast, confirm } = useFeedback()

  const template = useQuery({ queryKey: ['template', id], queryFn: () => api.template(id) })
  const products = useQuery({ queryKey: ['products'], queryFn: api.products })

  const [name, setName] = useState('')
  const [draft, setDraft] = useState<TemplateDefinition | null>(null)
  const [dirty, setDirty] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [productId, setProductId] = useState<string>()
  const [zoom, setZoom] = useState<number | null>(null)
  const history = useHistory()
  const [viewport, viewportSize] = useElementSize<HTMLDivElement>()

  useEffect(() => {
    if (template.data && !dirty) {
      setName(template.data.name)
      setDraft(template.data.definition)
    }
  }, [template.data, dirty])
  useEffect(() => {
    if (!productId && products.data?.length) setProductId(products.data[0].id)
  }, [products.data, productId])

  const save = useMutation({
    mutationFn: () => api.updateTemplate(id, name.trim(), draft!),
    onSuccess: (saved) => {
      client.setQueryData(['template', id], saved)
      client.invalidateQueries({ queryKey: ['templates'] })
      setDirty(false)
      toast('success', 'Шаблон сохранён', saved.name)
    },
    onError: (e: Error) => toast('error', 'Не удалось сохранить', e.message),
  })

  const update = (next: TemplateDefinition, key = '') => {
    if (draft) history.record(draft, key)
    setDraft(next)
    setDirty(true)
  }
  const patchElement = (elementId: string, patch: Partial<TemplateElement>) =>
    draft &&
    update(
      { ...draft, elements: draft.elements.map((e) => (e.id === elementId ? ({ ...e, ...patch } as TemplateElement) : e)) },
      `${elementId}:${Object.keys(patch).sort().join(',')}`,
    )
  const removeElement = (elementId: string) => {
    if (!draft) return
    update({ ...draft, elements: draft.elements.filter((e) => e.id !== elementId) })
    setSelectedId(null)
  }
  const duplicate = (elementId: string) => {
    if (!draft) return
    const source = draft.elements.find((e) => e.id === elementId)
    if (!source) return
    const copy = newElement(source.type, draft.elements, draft.unit)
    const shift = 2 / MM_PER_UNIT[draft.unit]
    const clone = { ...source, id: copy.id, x: source.x + shift, y: source.y + shift } as TemplateElement
    if (clone.type === 'line' && source.type === 'line') {
      clone.x2 = source.x2 + shift
      clone.y2 = source.y2 + shift
    }
    update({ ...draft, elements: [...draft.elements, clone] })
    setSelectedId(clone.id)
  }
  const undo = () => {
    if (!draft) return
    const prev = history.undo(draft)
    if (prev) {
      setDraft(prev)
      setDirty(true)
    }
  }
  const redo = () => {
    if (!draft) return
    const next = history.redo(draft)
    if (next) {
      setDraft(next)
      setDirty(true)
    }
  }
  const discard = () => {
    history.clear()
    setDirty(false)
    setSelectedId(null)
  }

  // Shortcuts: Ctrl+S save, Ctrl+Z / Ctrl+Shift+Z undo/redo, Ctrl+D duplicate,
  // Delete removes, arrows nudge (0.5 mm, Shift = 5 mm), Esc deselects.
  useEffect(() => {
    if (!editable) return
    function onKey(ev: KeyboardEvent) {
      const mod = ev.ctrlKey || ev.metaKey
      const key = ev.key.toLowerCase()
      if (mod && key === 's') {
        ev.preventDefault()
        if (dirty && !save.isPending) save.mutate()
        return
      }
      const target = ev.target as HTMLElement
      if (!draft || target.closest('input, textarea, select')) return
      if (mod && key === 'z') {
        ev.preventDefault()
        if (ev.shiftKey) redo()
        else undo()
        return
      }
      if (mod && key === 'y') {
        ev.preventDefault()
        redo()
        return
      }
      if (ev.key === 'Escape') return setSelectedId(null)
      if (!selectedId) return
      if (mod && key === 'd') {
        ev.preventDefault()
        return duplicate(selectedId)
      }
      if (ev.key === 'Delete' || ev.key === 'Backspace') return removeElement(selectedId)
      const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
      const dir = arrows[ev.key]
      const element = draft.elements.find((e) => e.id === selectedId)
      if (!dir || !element) return
      ev.preventDefault()
      const step = (ev.shiftKey ? 5 : 0.5) / MM_PER_UNIT[draft.unit]
      const r = (v: number) => Math.round(v * 1000) / 1000
      const [dx, dy] = [dir[0] * step, dir[1] * step]
      patchElement(
        selectedId,
        element.type === 'line'
          ? { x: r(element.x + dx), y: r(element.y + dy), x2: r(element.x2 + dx), y2: r(element.y2 + dy) }
          : { x: r(element.x + dx), y: r(element.y + dy) },
      )
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Warn before leaving the page with unsaved changes.
  useEffect(() => {
    if (!dirty) return
    const handler = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])

  const leave = async (to: string) => {
    if (dirty) {
      const ok = await confirm({
        title: 'Уйти без сохранения?',
        description: 'Несохранённые изменения шаблона будут потеряны.',
        confirmLabel: 'Уйти',
        danger: true,
      })
      if (!ok) return
    }
    navigate(to)
  }

  if (template.isError) return <p className="text-red-600">{template.error.message}</p>
  if (!draft) {
    return (
      <div className="flex h-96 items-center justify-center">
        <Spinner />
      </div>
    )
  }

  const widthMm = draft.size.width * MM_PER_UNIT[draft.unit]
  const heightMm = draft.size.height * MM_PER_UNIT[draft.unit]
  const fitZoom = viewportSize.width
    ? Math.max(1, Math.min(20, (viewportSize.width - 96) / widthMm, (viewportSize.height - 96) / heightMm))
    : 6
  const effectiveZoom = zoom ?? fitZoom
  const zoomBy = (factor: number) => setZoom(Math.max(1, Math.min(30, effectiveZoom * factor)))
  const selected = draft.elements.find((e) => e.id === selectedId)
  const product = products.data?.find((p) => p.id === productId)

  const moveLayer = (elementId: string, delta: 1 | -1) => {
    const list = [...draft.elements]
    const i = list.findIndex((e) => e.id === elementId)
    const j = i + delta
    if (j < 0 || j >= list.length) return
    ;[list[i], list[j]] = [list[j], list[i]]
    update({ ...draft, elements: list })
  }
  const add = (type: ElementType) => {
    const element = newElement(type, draft.elements, draft.unit)
    update({ ...draft, elements: [...draft.elements, element] })
    setSelectedId(element.id)
  }

  return (
    <div className="flex flex-col gap-4 xl:h-[calc(100vh-6.5rem)] xl:min-h-[600px]">
      {/* Top bar */}
      <div className="card flex items-center gap-3 px-3 py-2">
        <IconButton icon={ArrowLeft} label="К шаблонам" onClick={() => leave('/templates')} />
        <div className="h-6 w-px bg-slate-200" />
        <input
          className="h-9 min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 text-lg font-bold tracking-tight text-slate-900 transition outline-none hover:border-slate-200 focus:border-brand-400 focus:ring-4 focus:ring-brand-100 disabled:hover:border-transparent"
          value={name}
          disabled={!editable}
          maxLength={200}
          aria-label="Название шаблона"
          onChange={(e) => {
            setName(e.target.value)
            setDirty(true)
          }}
        />
        {!editable ? (
          <Badge>
            <Eye className="size-3" />
            Только просмотр
          </Badge>
        ) : save.isPending ? (
          <Badge tone="brand">
            <Spinner className="size-3" />
            Сохранение…
          </Badge>
        ) : dirty ? (
          <Badge tone="amber">
            <span className="size-1.5 rounded-full bg-amber-500" />
            Есть изменения
          </Badge>
        ) : (
          <Badge tone="green">
            <CheckCircle2 className="size-3" />
            Сохранено
          </Badge>
        )}

        <div className="ml-auto flex items-center gap-2">
          {editable && (
            <div className="flex">
              <IconButton icon={Undo2} label={`Отменить (${MOD}+Z)`} disabled={!history.canUndo()} onClick={undo} />
              <IconButton icon={Redo2} label={`Повторить (${MOD}+Shift+Z)`} disabled={!history.canRedo()} onClick={redo} />
            </div>
          )}
          <div className="relative">
            <Package className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400" />
            <select className="input h-9 w-60 pl-8 text-[13px]" title="Данные какого товара подставлять" value={productId} onChange={(e) => setProductId(e.target.value)}>
              {products.data?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <button className={buttonClass('secondary', 'md')} onClick={() => leave(`/print?template=${id}`)}>
            <Printer className="size-4" />
            Печать
          </button>
          {editable && (
            <>
              <Button variant="ghost" disabled={!dirty || save.isPending} onClick={discard}>
                Сбросить
              </Button>
              <Button variant="primary" icon={Save} loading={save.isPending} disabled={!dirty || !name.trim()} onClick={() => save.mutate()} title={`${MOD}+S`}>
                Сохранить
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="grid min-h-0 flex-1 gap-4 xl:grid-cols-[248px_minmax(0,1fr)_340px]">
        {/* Left: palette + layers */}
        <aside className="card flex min-h-0 flex-col overflow-hidden">
          {editable && (
            <div className="border-b border-slate-100 p-3">
              <h3 className="section-title mb-2 px-1">Добавить</h3>
              <div className="grid grid-cols-3 gap-1.5">
                {ADDABLE.map((type) => {
                  const Icon = ELEMENT_ICONS[type]
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => add(type)}
                      className="group flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-slate-200 bg-white px-1 py-2.5 text-[11px] font-medium text-slate-600 transition hover:-translate-y-px hover:border-brand-300 hover:bg-brand-50/60 hover:text-brand-700"
                    >
                      <Icon className="size-4.5 text-slate-500 transition group-hover:text-brand-600" />
                      {PALETTE_LABELS[type]}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
          <div className="flex items-center px-4 pt-3 pb-2">
            <h3 className="section-title">Слои</h3>
            <span className="ml-auto text-xs text-slate-400">{draft.elements.length}</span>
          </div>
          <div className="scroll-thin min-h-0 flex-1 overflow-auto">
            <LayersPanel
              elements={draft.elements}
              selectedId={selectedId}
              editable={editable}
              onSelect={setSelectedId}
              onMove={moveLayer}
              onDuplicate={duplicate}
              onDelete={removeElement}
            />
          </div>
        </aside>

        {/* Centre: canvas */}
        <section className="card flex min-h-[460px] min-w-0 flex-col overflow-hidden xl:min-h-0">
          <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2">
            <Badge tone="brand">
              {draft.size.width} × {draft.size.height} {draft.unit === 'mm' ? 'мм' : 'см'}
            </Badge>
            <span className="text-xs text-slate-400">{draft.elements.length} элементов</span>
            <div className="ml-auto flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5">
              <IconButton className="size-7" icon={ZoomOut} label="Уменьшить" onClick={() => zoomBy(1 / 1.25)} />
              <button className="h-7 min-w-14 cursor-pointer rounded-md px-1 text-xs font-semibold text-slate-600 tabular-nums hover:bg-white" title="Подогнать по размеру" onClick={() => setZoom(null)}>
                {Math.round((effectiveZoom / 3.78) * 100)}%
              </button>
              <IconButton className="size-7" icon={ZoomIn} label="Увеличить" onClick={() => zoomBy(1.25)} />
              <IconButton className="size-7" icon={Maximize} label="Вписать" active={zoom === null} onClick={() => setZoom(null)} />
            </div>
          </div>
          <div ref={viewport} className="checker scroll-thin relative min-h-0 flex-1 overflow-auto">
            <div className="flex min-h-full min-w-max items-center justify-center p-12">
              <Canvas
                definition={draft}
                product={product}
                zoom={effectiveZoom}
                selectedId={selectedId}
                editable={editable}
                onSelect={setSelectedId}
                onChange={patchElement}
                onZoom={zoomBy}
              />
            </div>
          </div>
          {editable && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 px-4 py-2 text-[11px] text-slate-400">
              <span>Двойной клик по тексту — правка</span>
              <span><kbd className="kbd">↑↓←→</kbd> сдвиг 0,5 мм, с <kbd className="kbd">Shift</kbd> — 5 мм</span>
              <span><kbd className="kbd">{MOD}</kbd> + <kbd className="kbd">D</kbd> дубль</span>
              <span><kbd className="kbd">Del</kbd> удалить</span>
              <span><kbd className="kbd">{MOD}</kbd> + колесо — масштаб</span>
            </div>
          )}
        </section>

        {/* Right: properties + exact preview */}
        <aside className="scroll-thin flex min-h-0 flex-col gap-4 overflow-auto">
          <div className="card shrink-0">
            {selected ? (
              <ElementProperties
                key={selected.id}
                element={selected}
                unit={draft.unit}
                editable={editable}
                onChange={(patch) => patchElement(selected.id, patch)}
                onDuplicate={() => duplicate(selected.id)}
                onDelete={() => removeElement(selected.id)}
              />
            ) : (
              <TemplateProperties
                definition={draft}
                editable={editable}
                onChange={(patch) => update({ ...draft, ...patch }, `template:${Object.keys(patch).join(',')}`)}
                onUnit={(unit) => update(convertUnit(draft, unit))}
              />
            )}
          </div>
          <div className="card shrink-0">
            <PreviewPane definition={draft} productId={productId} />
          </div>
        </aside>
      </div>
    </div>
  )
}
