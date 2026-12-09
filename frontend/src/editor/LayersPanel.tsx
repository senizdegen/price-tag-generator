import { ChevronDown, ChevronUp, Copy, Layers, Trash2 } from 'lucide-react'
import { IconButton, cx } from '../components/ui'
import type { TemplateElement } from '../types'
import { ELEMENT_LABELS } from './defaults'
import { ELEMENT_ICONS } from './icons'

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
  if (e.type === 'text') return e.text.replace(/\n/g, ' ').trim()
  if (e.type === 'image') return e.asset_id
  if (e.type === 'qr') return e.data
  return e.id
}

/** Top of the list = drawn last (on top), like layers in design tools. */
export default function LayersPanel({ elements, selectedId, editable, onSelect, onMove, onDuplicate, onDelete }: Props) {
  const ordered = [...elements].reverse()
  if (ordered.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 px-4 py-8 text-center text-xs text-slate-400">
        <Layers className="size-5" />
        Добавьте первый элемент
      </div>
    )
  }
  return (
    <ul className="space-y-0.5 px-2 pb-2">
      {ordered.map((e, index) => {
        const active = e.id === selectedId
        const Icon = ELEMENT_ICONS[e.type]
        return (
          <li
            key={e.id}
            onClick={() => onSelect(e.id)}
            className={cx(
              'group flex h-9 cursor-pointer items-center gap-2 rounded-lg pr-1 pl-2 text-[13px] transition',
              active ? 'bg-brand-50 text-brand-900 ring-1 ring-brand-200' : 'text-slate-700 hover:bg-slate-100',
            )}
          >
            <Icon className={cx('size-3.5 shrink-0', active ? 'text-brand-600' : 'text-slate-400')} />
            <span className="min-w-0 flex-1 truncate" title={describe(e) || e.id}>
              {describe(e) || <span className="text-slate-400">{ELEMENT_LABELS[e.type]}</span>}
            </span>
            {editable && (
              <span className={cx('flex shrink-0 items-center', active ? 'flex' : 'hidden group-hover:flex')}>
                <IconButton className="size-6" icon={ChevronUp} label="Выше" disabled={index === 0} onClick={(ev) => (ev.stopPropagation(), onMove(e.id, 1))} />
                <IconButton className="size-6" icon={ChevronDown} label="Ниже" disabled={index === ordered.length - 1} onClick={(ev) => (ev.stopPropagation(), onMove(e.id, -1))} />
                <IconButton className="size-6" icon={Copy} label="Дублировать" onClick={(ev) => (ev.stopPropagation(), onDuplicate(e.id))} />
                <IconButton className="size-6" icon={Trash2} label="Удалить" tone="danger" onClick={(ev) => (ev.stopPropagation(), onDelete(e.id))} />
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}
