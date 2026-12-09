import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { api } from '../api'
import { useAuth } from '../auth'
import Canvas from '../editor/Canvas'
import { ELEMENT_LABELS, newElement } from '../editor/defaults'
import LayersPanel from '../editor/LayersPanel'
import PreviewPane from '../editor/PreviewPane'
import { ElementProperties, TemplateProperties } from '../editor/PropertiesPanel'
import { convertUnit, MM_PER_UNIT } from '../editor/units'
import type { ElementType, TemplateDefinition, TemplateElement } from '../types'

const ADDABLE: ElementType[] = ['text', 'rect', 'ellipse', 'line', 'qr', 'image']

export default function Editor() {
  const { id = '' } = useParams()
  const { user } = useAuth()
  const editable = user?.role === 'editor'
  const client = useQueryClient()

  const template = useQuery({ queryKey: ['template', id], queryFn: () => api.template(id) })
  const products = useQuery({ queryKey: ['products'], queryFn: api.products })

  const [name, setName] = useState('')
  const [draft, setDraft] = useState<TemplateDefinition | null>(null)
  const [dirty, setDirty] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [productId, setProductId] = useState<string>()
  const [zoom, setZoom] = useState<number | null>(null)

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
    mutationFn: () => api.updateTemplate(id, name, draft!),
    onSuccess: (saved) => {
      client.setQueryData(['template', id], saved)
      client.invalidateQueries({ queryKey: ['templates'] })
      setDirty(false)
    },
  })

  const update = (next: TemplateDefinition) => {
    setDraft(next)
    setDirty(true)
  }
  const patchElement = (elementId: string, patch: Partial<TemplateElement>) =>
    draft &&
    update({
      ...draft,
      elements: draft.elements.map((e) => (e.id === elementId ? ({ ...e, ...patch } as TemplateElement) : e)),
    })
  const removeElement = (elementId: string) => {
    if (!draft) return
    update({ ...draft, elements: draft.elements.filter((e) => e.id !== elementId) })
    setSelectedId(null)
  }

  // Delete removes the selection, arrows nudge it (0.5 mm, Shift = 5 mm).
  useEffect(() => {
    if (!editable) return
    function onKey(ev: KeyboardEvent) {
      const target = ev.target as HTMLElement
      if (!draft || !selectedId || target.closest('input, textarea, select')) return
      if (ev.key === 'Delete' || ev.key === 'Backspace') {
        removeElement(selectedId)
        return
      }
      const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
      const dir = arrows[ev.key]
      const element = draft.elements.find((e) => e.id === selectedId)
      if (!dir || !element) return
      ev.preventDefault()
      const step = (ev.shiftKey ? 5 : 0.5) / MM_PER_UNIT[draft.unit]
      const dx = dir[0] * step
      const dy = dir[1] * step
      const r = (v: number) => Math.round(v * 1000) / 1000
      const patch: Partial<TemplateElement> =
        element.type === 'line'
          ? { x: r(element.x + dx), y: r(element.y + dy), x2: r(element.x2 + dx), y2: r(element.y2 + dy) }
          : { x: r(element.x + dx), y: r(element.y + dy) }
      patchElement(selectedId, patch)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return
    const handler = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])

  if (template.isError) return <p className="text-red-600">{template.error.message}</p>
  if (!draft) return <p className="text-gray-500">Загрузка…</p>

  const widthMm = draft.size.width * MM_PER_UNIT[draft.unit]
  const fitZoom = Math.max(1, Math.min(10, 640 / widthMm))
  const effectiveZoom = zoom ?? fitZoom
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
  const duplicate = (elementId: string) => {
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
  const add = (type: ElementType) => {
    const element = newElement(type, draft.elements, draft.unit)
    update({ ...draft, elements: [...draft.elements, element] })
    setSelectedId(element.id)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link to="/templates" className="text-sm text-gray-500 hover:text-gray-900">
          ← Шаблоны
        </Link>
        <h1 className="text-xl font-semibold">{name}</h1>
        {dirty && <span className="text-xs text-amber-600">есть несохранённые изменения</span>}
        <div className="ml-auto flex items-center gap-2">
          <select className="input-sm w-64" value={productId} onChange={(e) => setProductId(e.target.value)}>
            {products.data?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <Link className="btn" to={`/print?template=${id}`}>
            Печать
          </Link>
          {editable && (
            <>
              <button
                className="btn"
                disabled={!dirty}
                onClick={() => {
                  setDirty(false)
                  setSelectedId(null)
                }}
              >
                Отменить
              </button>
              <button className="btn-primary" disabled={!dirty || save.isPending} onClick={() => save.mutate()}>
                {save.isPending ? 'Сохранение…' : 'Сохранить'}
              </button>
            </>
          )}
        </div>
      </div>
      {save.error && <div className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{save.error.message}</div>}
      {!editable && (
        <div className="rounded-md bg-gray-100 px-3 py-2 text-sm text-gray-600">Режим просмотра: редактировать могут только редакторы.</div>
      )}

      <div className="grid gap-4 xl:grid-cols-[220px_minmax(0,1fr)_320px]">
        <aside className="card space-y-4 p-3">
          {editable && (
            <div>
              <div className="mb-2 text-xs font-semibold tracking-wide text-gray-400 uppercase">Добавить</div>
              <div className="grid grid-cols-2 gap-1">
                {ADDABLE.map((type) => (
                  <button key={type} className="btn px-2 text-xs" onClick={() => add(type)}>
                    {ELEMENT_LABELS[type]}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div>
            <div className="mb-2 text-xs font-semibold tracking-wide text-gray-400 uppercase">Слои</div>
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

        <section className="card flex min-w-0 flex-col">
          <div className="flex items-center gap-2 border-b border-gray-100 px-3 py-2 text-sm text-gray-500">
            <span>
              {draft.size.width} × {draft.size.height} {draft.unit}
            </span>
            <span className="ml-auto">Масштаб</span>
            <button className="btn px-2 py-0.5" onClick={() => setZoom(Math.max(1, effectiveZoom / 1.25))}>
              −
            </button>
            <span className="w-14 text-center">{Math.round(effectiveZoom * 10) / 10} px/мм</span>
            <button className="btn px-2 py-0.5" onClick={() => setZoom(Math.min(20, effectiveZoom * 1.25))}>
              +
            </button>
            <button className="btn px-2 py-0.5" onClick={() => setZoom(null)}>
              По ширине
            </button>
          </div>
          <div className="checker flex flex-1 items-start justify-center overflow-auto p-6">
            <Canvas
              definition={draft}
              product={product}
              zoom={effectiveZoom}
              selectedId={selectedId}
              editable={editable}
              onSelect={setSelectedId}
              onChange={patchElement}
            />
          </div>
          <p className="border-t border-gray-100 px-3 py-2 text-xs text-gray-400">
            Перетаскивайте элементы мышью, тяните за уголки для изменения размера, двойной клик по тексту — редактировать. Стрелки — сдвиг на 0.5 мм (Shift — 5 мм), Delete — удалить.
          </p>
        </section>

        <aside className="space-y-4">
          <div className="card p-3">
            {selected ? (
              <ElementProperties
                key={selected.id}
                element={selected}
                unit={draft.unit}
                editable={editable}
                onChange={(patch) => patchElement(selected.id, patch)}
              />
            ) : (
              <TemplateProperties
                name={name}
                definition={draft}
                editable={editable}
                onName={(value) => {
                  setName(value)
                  setDirty(true)
                }}
                onChange={(patch) => update({ ...draft, ...patch })}
                onUnit={(unit) => update(convertUnit(draft, unit))}
              />
            )}
          </div>
          <div className="card p-3">
            <PreviewPane definition={draft} productId={productId} />
          </div>
        </aside>
      </div>
    </div>
  )
}
