import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  Ban,
  Bold,
  Copy,
  Lightbulb,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import { api } from '../api'
import { IconButton, Segmented, Spinner, Switch, cx } from '../components/ui'
import type { TemplateDefinition, TemplateElement, TextElement, Unit } from '../types'
import { ELEMENT_LABELS } from './defaults'
import { ELEMENT_ICONS } from './icons'
import { PLACEHOLDER_HELP } from './units'

type Patch = Partial<TemplateElement>

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2.5 border-t border-slate-100 px-4 py-4 first:border-t-0">
      <h3 className="section-title">{title}</h3>
      {children}
    </section>
  )
}

function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={cx('block', wide && 'col-span-2')}>
      <span className="label">{label}</span>
      {children}
    </label>
  )
}

/** Compact numeric field with an inline prefix (X, Y, W…) and unit suffix, like in design tools. */
function NumField({ prefix, suffix, value, onChange, step = 0.1, min, disabled, placeholder }: {
  prefix?: string
  suffix?: string
  value: number | null
  onChange: (v: number | null) => void
  step?: number
  min?: number
  disabled?: boolean
  placeholder?: string
}) {
  return (
    <span className="relative block">
      {prefix && <span className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">{prefix}</span>}
      <input
        type="number"
        className={cx('input-sm tabular-nums', prefix && 'pl-6', suffix && 'pr-8')}
        step={step}
        min={min}
        value={value ?? ''}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
      />
      {suffix && <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[11px] text-slate-400">{suffix}</span>}
    </span>
  )
}

function ColorField({ value, onChange, nullable, disabled }: {
  value: string | null
  onChange: (v: string | null) => void
  nullable?: boolean
  disabled?: boolean
}) {
  return (
    <div className="flex items-center gap-1.5">
      <label
        className={cx(
          'relative size-8 shrink-0 cursor-pointer overflow-hidden rounded-md border border-slate-200 shadow-inner',
          value === null && 'checker',
          disabled && 'cursor-not-allowed',
        )}
        style={value ? { background: value } : undefined}
      >
        <input
          type="color"
          className="absolute inset-0 cursor-pointer opacity-0"
          value={value ?? '#ffffff'}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
        />
      </label>
      <input
        className="input-sm font-mono text-xs uppercase"
        // Uncontrolled so partial input like "#8B4" can be typed; remounts when the colour changes elsewhere.
        key={value ?? 'none'}
        defaultValue={value ?? ''}
        placeholder="нет"
        disabled={disabled || value === null}
        onChange={(e) => /^#[0-9a-fA-F]{6}$/.test(e.target.value) && onChange(e.target.value.toUpperCase())}
      />
      {nullable && (
        <IconButton
          icon={value === null ? Plus : Ban}
          label={value === null ? 'Добавить цвет' : 'Без цвета'}
          disabled={disabled}
          onClick={() => onChange(value === null ? '#000000' : null)}
        />
      )}
    </div>
  )
}

function PlaceholderChips({ onInsert, disabled }: { onInsert: (token: string) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap gap-1">
      {PLACEHOLDER_HELP.map(({ token, label }) => (
        <button
          key={token}
          type="button"
          disabled={disabled}
          title={token}
          onClick={() => onInsert(token)}
          className="cursor-pointer rounded-md bg-brand-50 px-1.5 py-0.5 text-[11px] font-medium text-brand-700 ring-1 ring-brand-100 transition hover:bg-brand-100 disabled:cursor-not-allowed disabled:opacity-50"
        >
          + {label}
        </button>
      ))}
    </div>
  )
}

function TextContent({ element: e, disabled, onChange }: { element: TextElement; disabled: boolean; onChange: (p: Patch) => void }) {
  const area = useRef<HTMLTextAreaElement>(null)
  // Insert at the caret, not just at the end.
  const insert = (token: string) => {
    const el = area.current
    const start = el?.selectionStart ?? e.text.length
    const end = el?.selectionEnd ?? e.text.length
    onChange({ text: e.text.slice(0, start) + token + e.text.slice(end) })
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(start + token.length, start + token.length)
    })
  }
  return (
    <>
      <textarea ref={area} className="input-sm font-mono text-xs" rows={3} value={e.text} disabled={disabled} onChange={(ev) => onChange({ text: ev.target.value })} />
      <PlaceholderChips onInsert={insert} disabled={disabled} />
    </>
  )
}

function AssetPicker({ value, onChange, disabled }: { value: string; onChange: (id: string) => void; disabled?: boolean }) {
  const client = useQueryClient()
  const assets = useQuery({ queryKey: ['assets'], queryFn: api.assets })
  const upload = useMutation({
    mutationFn: api.uploadAsset,
    onSuccess: (asset) => {
      client.invalidateQueries({ queryKey: ['assets'] })
      onChange(asset.id)
    },
  })
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-4 gap-1.5">
        {assets.data?.map((a) => (
          <button
            key={a.id}
            type="button"
            title={a.name}
            disabled={disabled}
            onClick={() => onChange(a.id)}
            className={cx(
              'checker flex aspect-square cursor-pointer items-center justify-center rounded-lg p-1.5 ring-1 transition',
              a.id === value ? 'ring-2 ring-brand-500' : 'ring-slate-200 hover:ring-slate-300',
            )}
          >
            <img src={api.assetUrl(a.id)} alt={a.name} className="max-h-full max-w-full" />
          </button>
        ))}
        {!disabled && (
          <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg border border-dashed border-slate-300 text-[10px] text-slate-500 transition hover:border-brand-400 hover:text-brand-600">
            {upload.isPending ? <Spinner className="size-4" /> : <Upload className="size-4" />}
            PNG/JPG
            <input
              type="file"
              accept="image/png,image/jpeg"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) upload.mutate(file)
                e.target.value = ''
              }}
            />
          </label>
        )}
      </div>
      {upload.error && <p className="text-xs text-red-600">{upload.error.message}</p>}
    </div>
  )
}

export function ElementProperties({ element: e, unit, editable, onChange, onDuplicate, onDelete }: {
  element: TemplateElement
  unit: Unit
  editable: boolean
  onChange: (patch: Patch) => void
  onDuplicate: () => void
  onDelete: () => void
}) {
  const ro = !editable
  const Icon = ELEMENT_ICONS[e.type]
  const u = unit === 'mm' ? 'мм' : 'см'
  const num = (key: string, prefix: string, suffix = u, step = 0.1, min?: number) => (
    <NumField
      prefix={prefix}
      suffix={suffix}
      value={(e as unknown as Record<string, number>)[key]}
      step={step}
      min={min}
      disabled={ro}
      onChange={(v) => v !== null && onChange({ [key]: v } as Patch)}
    />
  )

  return (
    <div>
      <header className="flex items-center gap-2.5 border-b border-slate-100 px-4 py-3">
        <span className="flex size-8 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
          <Icon className="size-4" />
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="text-sm font-semibold text-slate-900">{ELEMENT_LABELS[e.type]}</p>
          <p className="truncate font-mono text-[11px] text-slate-400">{e.id}</p>
        </div>
        {editable && (
          <>
            <IconButton icon={Copy} label="Дублировать (Ctrl+D)" onClick={onDuplicate} />
            <IconButton icon={Trash2} label="Удалить (Delete)" tone="danger" onClick={onDelete} />
          </>
        )}
      </header>

      <Section title="Положение и размер">
        <div className="grid grid-cols-2 gap-2">
          {num('x', 'X')}
          {num('y', 'Y')}
          {e.type === 'line' && (
            <>
              {num('x2', 'X2')}
              {num('y2', 'Y2')}
            </>
          )}
          {e.type === 'qr' && num('size', 'Р', u, 0.1, 0.1)}
          {'width' in e && (
            <>
              {num('width', 'Ш', u, 0.1, 0.1)}
              {num('height', 'В', u, 0.1, 0.1)}
            </>
          )}
        </div>
      </Section>

      {e.type === 'text' && (
        <>
          <Section title="Текст">
            <TextContent element={e} disabled={ro} onChange={onChange} />
          </Section>
          <Section title="Оформление текста">
            <div className="grid grid-cols-2 gap-2">
              <Field label="Размер шрифта">{num('font_size', '', 'pt', 0.5, 1)}</Field>
              <Field label="Межстрочный">{num('line_height', '', '×', 0.05, 0.5)}</Field>
              <Field label="По горизонтали">
                <Segmented
                  value={e.align}
                  disabled={ro}
                  onChange={(align) => onChange({ align })}
                  options={[
                    { value: 'left', label: 'Слева', icon: AlignLeft },
                    { value: 'center', label: 'По центру', icon: AlignCenter },
                    { value: 'right', label: 'Справа', icon: AlignRight },
                  ]}
                />
              </Field>
              <Field label="По вертикали">
                <Segmented
                  value={e.valign}
                  disabled={ro}
                  onChange={(valign) => onChange({ valign })}
                  options={[
                    { value: 'top', label: 'Сверху', icon: AlignVerticalJustifyStart },
                    { value: 'middle', label: 'По центру', icon: AlignVerticalJustifyCenter },
                    { value: 'bottom', label: 'Снизу', icon: AlignVerticalJustifyEnd },
                  ]}
                />
              </Field>
              <Field label="Цвет" wide>
                <ColorField value={e.color} disabled={ro} onChange={(color) => color && onChange({ color })} />
              </Field>
              <Field label="Макс. строк">
                <NumField value={e.max_lines} step={1} min={1} placeholder="авто" disabled={ro} onChange={(v) => onChange({ max_lines: v === null ? null : Math.max(1, Math.round(v)) })} />
              </Field>
              <Field label="Начертание">
                <button
                  type="button"
                  disabled={ro}
                  onClick={() => onChange({ bold: !e.bold })}
                  className={cx(
                    'flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border text-xs font-semibold transition disabled:cursor-not-allowed',
                    e.bold ? 'border-brand-300 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-500 hover:bg-slate-50',
                  )}
                >
                  <Bold className="size-3.5" />
                  Жирный
                </button>
              </Field>
            </div>
          </Section>
        </>
      )}

      {(e.type === 'rect' || e.type === 'ellipse') && (
        <Section title="Заливка и обводка">
          <Field label="Заливка">
            <ColorField nullable value={e.fill} disabled={ro} onChange={(fill) => onChange({ fill })} />
          </Field>
          <Field label="Обводка">
            <ColorField
              nullable
              value={e.stroke}
              disabled={ro}
              onChange={(stroke) => onChange({ stroke, stroke_width: stroke && !e.stroke_width ? 0.7 : e.stroke_width })}
            />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Толщина обводки">{num('stroke_width', '', 'pt', 0.1, 0)}</Field>
            {e.type === 'rect' && <Field label="Скругление">{num('radius', '', u, 0.1, 0)}</Field>}
          </div>
          {e.type === 'rect' && <Switch checked={!!e.dash} disabled={ro} onChange={(on) => onChange({ dash: on ? [3, 2] : null })} label="Пунктир" />}
        </Section>
      )}

      {e.type === 'line' && (
        <Section title="Линия">
          <Field label="Цвет">
            <ColorField value={e.stroke} disabled={ro} onChange={(stroke) => stroke && onChange({ stroke })} />
          </Field>
          <Field label="Толщина">{num('stroke_width', '', 'pt', 0.1, 0.1)}</Field>
          <Switch checked={!!e.dash} disabled={ro} onChange={(on) => onChange({ dash: on ? [3, 2] : null })} label="Пунктир" />
        </Section>
      )}

      {e.type === 'qr' && (
        <Section title="QR-код">
          <Field label="Данные (обычно ссылка на товар)">
            <input className="input-sm font-mono text-xs" value={e.data} disabled={ro} onChange={(ev) => onChange({ data: ev.target.value })} />
          </Field>
          {e.data !== '{qr_data}' && (
            <button type="button" disabled={ro} className="cursor-pointer text-xs font-medium text-brand-600 hover:underline" onClick={() => onChange({ data: '{qr_data}' })}>
              Использовать ссылку из карточки товара
            </button>
          )}
          <Field label="Цвет модулей">
            <ColorField value={e.color} disabled={ro} onChange={(color) => color && onChange({ color })} />
          </Field>
          <Field label="Фон">
            <ColorField nullable value={e.background} disabled={ro} onChange={(background) => onChange({ background })} />
          </Field>
        </Section>
      )}

      {e.type === 'image' && (
        <Section title="Картинка">
          <AssetPicker value={e.asset_id} disabled={ro} onChange={(asset_id) => onChange({ asset_id })} />
        </Section>
      )}
    </div>
  )
}

export function TemplateProperties({ definition, editable, onChange, onUnit }: {
  definition: TemplateDefinition
  editable: boolean
  onChange: (patch: Partial<TemplateDefinition>) => void
  onUnit: (unit: Unit) => void
}) {
  const ro = !editable
  const u = definition.unit === 'mm' ? 'мм' : 'см'
  return (
    <div>
      <header className="border-b border-slate-100 px-4 py-3">
        <p className="text-sm font-semibold text-slate-900">Ценник</p>
        <p className="text-xs text-slate-400">Общие параметры шаблона</p>
      </header>
      <Section title="Размер">
        <Segmented
          value={definition.unit}
          disabled={ro}
          onChange={onUnit}
          options={[
            { value: 'mm', label: 'Миллиметры' },
            { value: 'cm', label: 'Сантиметры' },
          ]}
        />
        <div className="grid grid-cols-2 gap-2">
          <NumField prefix="Ш" suffix={u} value={definition.size.width} min={0.1} disabled={ro} onChange={(width) => width && onChange({ size: { ...definition.size, width } })} />
          <NumField prefix="В" suffix={u} value={definition.size.height} min={0.1} disabled={ro} onChange={(height) => height && onChange({ size: { ...definition.size, height } })} />
        </div>
      </Section>
      <Section title="Фон">
        <ColorField nullable value={definition.background} disabled={ro} onChange={(background) => onChange({ background })} />
      </Section>
      <div className="m-4 flex gap-2.5 rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-500">
        <Lightbulb className="mt-0.5 size-4 shrink-0 text-amber-500" />
        <p>
          Выберите элемент на холсте или в списке слоёв. Двойной клик по тексту — правка прямо на ценнике, поля товара вроде <code className="text-brand-700">{'{name}'}</code> подставляются при печати.
        </p>
      </div>
    </div>
  )
}
