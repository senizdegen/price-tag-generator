import type { TemplateElement } from '../types'
import { ELEMENT_LABELS } from './defaults'

interface Props {
  elements: TemplateElement[]
  selectedId: string | null
  editable: boolean
  onSelect: (id: string) => void
  onMove: (id: string, delta: 1 | -1) => void
  onDuplicate: (id: string) => void
  onDelete: (id: string) => void
}

function describe(e: TemplateElement): string {
  if (e.type === 'text') return e.text.replace(/\n/g, ' ')
  if (e.type === 'image') return e.asset_id || '—'
  if (e.type === 'qr') return e.data
  return ''
}

/** Top of the list = drawn last (on top), like layers in design tools. */
export default function LayersPanel({ elements, selectedId, editable, onSelect, onMove, onDuplicate, onDelete }: Props) {
  const ordered = [...elements].reverse()
  return (
    <ul className="max-h-[420px] space-y-0.5 overflow-auto text-sm">
      {ordered.map((e) => {
        const active = e.id === selectedId
        return (
          <li
            key={e.id}
            onClick={() => onSelect(e.id)}
            className={`group flex cursor-pointer items-center gap-2 rounded px-2 py-1 ${
              active ? 'bg-violet-100 text-violet-900' : 'hover:bg-gray-100'
            }`}
          >
            <span className="w-20 shrink-0 text-xs text-gray-500">{ELEMENT_LABELS[e.type]}</span>
            <span className="truncate">{describe(e) || e.id}</span>
            {editable && active && (
              <span className="ml-auto flex shrink-0 gap-1 text-xs">
                <button title="Выше" onClick={(ev) => (ev.stopPropagation(), onMove(e.id, 1))}>▲</button>
                <button title="Ниже" onClick={(ev) => (ev.stopPropagation(), onMove(e.id, -1))}>▼</button>
                <button title="Дублировать" onClick={(ev) => (ev.stopPropagation(), onDuplicate(e.id))}>⧉</button>
                <button title="Удалить" className="text-red-600" onClick={(ev) => (ev.stopPropagation(), onDelete(e.id))}>✕</button>
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}
