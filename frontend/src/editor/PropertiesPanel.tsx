import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { api } from '../api'
import type { TemplateDefinition, TemplateElement, Unit } from '../types'
import { ELEMENT_LABELS } from './defaults'
import { PLACEHOLDER_HELP } from './units'

type Patch = Partial<TemplateElement>

function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? 'col-span-2' : ''}>
      <label className="label">{label}</label>
      {children}
    </div>
  )
}

function NumberInput({ value, onChange, step = 0.1, min, disabled }: {
  value: number | null
  onChange: (v: number) => void
  step?: number
  min?: number
  disabled?: boolean
}) {
  return (
    <input
      type="number"
      className="input-sm"
      step={step}
      min={min}
      value={value ?? ''}
      disabled={disabled}
      onChange={(e) => e.target.value !== '' && onChange(Number(e.target.value))}
    />
  )
}

function ColorInput({ value, onChange, nullable, disabled }: {
  value: string | null
  onChange: (v: string | null) => void
  nullable?: boolean
  disabled?: boolean
}) {
  return (
    <div className="flex items-center gap-2">
      <input
        type="color"
        className="h-7 w-10 cursor-pointer rounded border border-gray-300 disabled:cursor-default"
        value={value ?? '#ffffff'}
        disabled={disabled || value === null}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
      />
      {nullable && (
        <label className="flex items-center gap-1 text-xs text-gray-500">
          <input
            type="checkbox"
            checked={value === null}
            disabled={disabled}
            onChange={(e) => onChange(e.target.checked ? null : '#000000')}
          />
          нет
        </label>
      )}
    </div>
  )
}

function Select<T extends string>({ value, options, onChange, disabled }: {
  value: T
  options: Record<T, string>
  onChange: (v: T) => void
  disabled?: boolean
}) {
  return (
    <select className="input-sm" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as T)}>
      {(Object.keys(options) as T[]).map((k) => (
        <option key={k} value={k}>
          {options[k]}
        </option>
      ))}
    </select>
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
      <select className="input-sm" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        <option value="">— выберите —</option>
        {assets.data?.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
      {!disabled && (
        <label className="btn w-full cursor-pointer">
          {upload.isPending ? 'Загрузка…' : 'Загрузить PNG/JPEG'}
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
      {upload.error && <p className="text-xs text-red-600">{upload.error.message}</p>}
    </div>
  )
}

export function ElementProperties({ element: e, unit, editable, onChange }: {
  element: TemplateElement
  unit: Unit
  editable: boolean
  onChange: (patch: Patch) => void
}) {
  const ro = !editable
  const num = (key: string, label: string, step = 0.1, min?: number) => (
    <Field label={label}>
      <NumberInput
        value={(e as unknown as Record<string, number>)[key]}
        step={step}
        min={min}
        disabled={ro}
        onChange={(v) => onChange({ [key]: v } as Patch)}
      />
    </Field>
  )

  return (
    <div className="space-y-3">
      <div className="text-xs font-semibold tracking-wide text-gray-400 uppercase">
        {ELEMENT_LABELS[e.type]} · {e.id}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {num('x', `X, ${unit}`)}
        {num('y', `Y, ${unit}`)}
        {e.type === 'line' && (
          <>
            {num('x2', `X2, ${unit}`)}
            {num('y2', `Y2, ${unit}`)}
          </>
        )}
        {e.type === 'qr' && num('size', `Размер, ${unit}`, 0.1, 0.1)}
        {'width' in e && (
          <>
            {num('width', `Ширина, ${unit}`, 0.1, 0.1)}
            {num('height', `Высота, ${unit}`, 0.1, 0.1)}
          </>
        )}

        {e.type === 'text' && (
          <>
            <Field label="Текст" wide>
              <textarea
                className="input-sm font-mono"
                rows={3}
                value={e.text}
                disabled={ro}
                onChange={(ev) => onChange({ text: ev.target.value })}
              />
              <details className="mt-1 text-xs text-gray-500">
                <summary className="cursor-pointer">Поля товара</summary>
                <ul className="mt-1 space-y-0.5 font-mono">
                  {PLACEHOLDER_HELP.map((p) => (
                    <li key={p}>
                      <button
                        type="button"
                        disabled={ro}
                        className="hover:text-violet-700"
                        onClick={() => onChange({ text: e.text + p })}
                      >
                        {p}
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            </Field>
            {num('font_size', 'Шрифт, pt', 0.5, 1)}
            {num('line_height', 'Межстрочный', 0.05, 0.5)}
            <Field label="Выравнивание">
              <Select value={e.align} disabled={ro} options={{ left: 'Слева', center: 'По центру', right: 'Справа' }} onChange={(align) => onChange({ align })} />
            </Field>
            <Field label="По вертикали">
              <Select value={e.valign} disabled={ro} options={{ top: 'Сверху', middle: 'По центру', bottom: 'Снизу' }} onChange={(valign) => onChange({ valign })} />
            </Field>
            <Field label="Макс. строк">
              <input
                type="number"
                className="input-sm"
                min={1}
                placeholder="авто"
                value={e.max_lines ?? ''}
                disabled={ro}
                onChange={(ev) => onChange({ max_lines: ev.target.value ? Number(ev.target.value) : null })}
              />
            </Field>
            <Field label="Цвет">
              <ColorInput value={e.color} disabled={ro} onChange={(color) => color && onChange({ color })} />
            </Field>
            <label className="col-span-2 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={e.bold} disabled={ro} onChange={(ev) => onChange({ bold: ev.target.checked })} />
              Жирный
            </label>
          </>
        )}

        {(e.type === 'rect' || e.type === 'ellipse') && (
          <>
            <Field label="Заливка">
              <ColorInput nullable value={e.fill} disabled={ro} onChange={(fill) => onChange({ fill })} />
            </Field>
            <Field label="Обводка">
              <ColorInput nullable value={e.stroke} disabled={ro} onChange={(stroke) => onChange({ stroke, stroke_width: stroke && !e.stroke_width ? 0.7 : e.stroke_width })} />
            </Field>
            {num('stroke_width', 'Толщина обводки, pt', 0.1, 0)}
            {e.type === 'rect' && num('radius', `Скругление, ${unit}`, 0.1, 0)}
          </>
        )}

        {e.type === 'rect' || e.type === 'line' ? (
          <label className="col-span-2 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={!!e.dash}
              disabled={ro}
              onChange={(ev) => onChange({ dash: ev.target.checked ? [3, 2] : null })}
            />
            Пунктир
          </label>
        ) : null}

        {e.type === 'line' && (
          <>
            <Field label="Цвет">
              <ColorInput value={e.stroke} disabled={ro} onChange={(stroke) => stroke && onChange({ stroke })} />
            </Field>
            {num('stroke_width', 'Толщина, pt', 0.1, 0.1)}
          </>
        )}

        {e.type === 'qr' && (
          <>
            <Field label="Данные (ссылка)" wide>
              <input className="input-sm font-mono" value={e.data} disabled={ro} onChange={(ev) => onChange({ data: ev.target.value })} />
            </Field>
            <Field label="Цвет">
              <ColorInput value={e.color} disabled={ro} onChange={(color) => color && onChange({ color })} />
            </Field>
            <Field label="Фон">
              <ColorInput nullable value={e.background} disabled={ro} onChange={(background) => onChange({ background })} />
            </Field>
          </>
        )}

        {e.type === 'image' && (
          <Field label="Картинка" wide>
            <AssetPicker value={e.asset_id} disabled={ro} onChange={(asset_id) => onChange({ asset_id })} />
          </Field>
        )}
      </div>
    </div>
  )
}

export function TemplateProperties({ name, definition, editable, onName, onChange, onUnit }: {
  name: string
  definition: TemplateDefinition
  editable: boolean
  onName: (name: string) => void
  onChange: (patch: Partial<TemplateDefinition>) => void
  onUnit: (unit: Unit) => void
}) {
  const ro = !editable
  return (
    <div className="space-y-3">
      <div className="text-xs font-semibold tracking-wide text-gray-400 uppercase">Шаблон</div>
      <Field label="Название">
        <input className="input-sm" value={name} disabled={ro} onChange={(e) => onName(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Единицы">
          <Select value={definition.unit} disabled={ro} options={{ mm: 'миллиметры', cm: 'сантиметры' }} onChange={onUnit} />
        </Field>
        <Field label="Фон">
          <ColorInput nullable value={definition.background} disabled={ro} onChange={(background) => onChange({ background })} />
        </Field>
        <Field label={`Ширина, ${definition.unit}`}>
          <NumberInput value={definition.size.width} min={0.1} disabled={ro} onChange={(width) => onChange({ size: { ...definition.size, width } })} />
        </Field>
        <Field label={`Высота, ${definition.unit}`}>
          <NumberInput value={definition.size.height} min={0.1} disabled={ro} onChange={(height) => onChange({ size: { ...definition.size, height } })} />
        </Field>
      </div>
      <p className="text-xs text-gray-500">Выберите элемент на холсте или в списке слоёв, чтобы изменить его.</p>
    </div>
  )
}
