import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Download, ImageOff, LayoutTemplate, Pencil, Plus, Printer, Search, Trash2, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api } from '../api'
import { useAuth } from '../auth'
import { useFeedback } from '../components/feedback'
import { Badge, Button, EmptyState, IconButton, Skeleton, Spinner, buttonClass } from '../components/ui'
import { BLANK_TEMPLATE } from '../editor/defaults'
import { useBlobUrl } from '../hooks/useBlobUrl'
import type { TemplateOut } from '../types'

const plural = (n: number, one: string, few: string, many: string) => {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few
  return many
}

function relativeTime(iso: string): string {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (minutes < 1) return 'только что'
  if (minutes < 60) return `${minutes} мин назад`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} ч назад`
  return new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
}

function uniqueName(base: string, taken: Set<string>): string {
  if (!taken.has(base)) return base
  let n = 2
  while (taken.has(`${base} ${n}`)) n++
  return `${base} ${n}`
}

function Thumbnail({ template, productId }: { template: TemplateOut; productId?: string }) {
  const preview = useQuery({
    queryKey: ['tag-preview', template.id, template.updated_at, productId],
    queryFn: () => api.tagPreview({ template_id: template.id, product_id: productId!, dpi: 110 }),
    enabled: !!productId,
    staleTime: Infinity,
  })
  const url = useBlobUrl(preview.data)
  return (
    <div className="checker relative flex h-52 items-center justify-center overflow-hidden rounded-t-2xl border-b border-slate-100 p-5">
      {url ? (
        <img src={url} alt="" className="max-h-full max-w-full rounded-[3px] bg-white shadow-[0_8px_24px_-8px_rgb(16_24_40/0.25)] transition duration-300 group-hover:scale-[1.03]" />
      ) : preview.isError ? (
        <span className="flex flex-col items-center gap-1 text-xs text-slate-400">
          <ImageOff className="size-5" />
          Не удалось построить превью
        </span>
      ) : (
        <Spinner />
      )}
    </div>
  )
}

function TemplateCard({ template, productId, editor, onDuplicate, onDelete }: {
  template: TemplateOut
  productId?: string
  editor: boolean
  onDuplicate: () => void
  onDelete: () => void
}) {
  const { size, unit, elements } = template.definition
  const unitLabel = unit === 'mm' ? 'мм' : 'см'
  return (
    <article className="group card flex flex-col overflow-hidden transition duration-200 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-lift">
      <Link to={`/templates/${template.id}/edit`} className="block">
        <Thumbnail template={template} productId={productId} />
      </Link>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="min-w-0">
          <Link to={`/templates/${template.id}/edit`} className="block truncate font-semibold text-slate-900 hover:text-brand-700" title={template.name}>
            {template.name}
          </Link>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <Badge tone="brand">
              {size.width} × {size.height} {unitLabel}
            </Badge>
            <Badge>
              {elements.length} {plural(elements.length, 'элемент', 'элемента', 'элементов')}
            </Badge>
            <span className="ml-auto text-xs text-slate-400">{relativeTime(template.updated_at)}</span>
          </div>
        </div>
        <div className="mt-auto flex items-center gap-1 border-t border-slate-100 pt-3">
          <Link to={`/templates/${template.id}/edit`} className={buttonClass('secondary', 'sm')}>
            <Pencil className="size-3.5" />
            {editor ? 'Изменить' : 'Открыть'}
          </Link>
          <Link to={`/print?template=${template.id}`} className={buttonClass('ghost', 'sm')}>
            <Printer className="size-3.5" />
            Печать
          </Link>
          <div className="ml-auto flex">
            {editor && <IconButton icon={Copy} label="Дублировать" onClick={onDuplicate} />}
            <a href={api.exportUrl(template.id)} title="Скачать JSON" aria-label="Скачать JSON" className="inline-flex size-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900">
              <Download className="size-4" />
            </a>
            {editor && <IconButton icon={Trash2} label="Удалить" tone="danger" onClick={onDelete} />}
          </div>
        </div>
      </div>
    </article>
  )
}

export default function Templates() {
  const { user } = useAuth()
  const editor = user?.role === 'editor'
  const client = useQueryClient()
  const navigate = useNavigate()
  const { toast, confirm } = useFeedback()
  const fileInput = useRef<HTMLInputElement>(null)
  const [search, setSearch] = useState('')
  const [previewProduct, setPreviewProduct] = useState<string>()

  const templates = useQuery({ queryKey: ['templates'], queryFn: api.templates })
  const products = useQuery({ queryKey: ['products'], queryFn: api.products })
  const productId = previewProduct ?? products.data?.[0]?.id
  const taken = new Set(templates.data?.map((t) => t.name))

  const refresh = () => client.invalidateQueries({ queryKey: ['templates'] })
  const onError = (e: Error) => toast('error', 'Не получилось', e.message)

  const create = useMutation({
    mutationFn: () => api.createTemplate(uniqueName('Новый шаблон', taken), BLANK_TEMPLATE),
    onSuccess: (t) => {
      refresh()
      navigate(`/templates/${t.id}/edit`)
    },
    onError,
  })
  const duplicate = useMutation({
    mutationFn: (t: TemplateOut) => api.createTemplate(uniqueName(`${t.name} (копия)`, taken), t.definition),
    onSuccess: (t) => {
      refresh()
      toast('success', 'Копия создана', t.name)
    },
    onError,
  })
  const importFile = useMutation({
    mutationFn: api.importTemplate,
    onSuccess: (t) => {
      refresh()
      toast('success', 'Шаблон импортирован', t.name)
    },
    onError: (e: Error) => toast('error', 'Импорт не удался', e.message),
  })
  const remove = useMutation({
    mutationFn: (t: TemplateOut) => api.deleteTemplate(t.id),
    onSuccess: (_, t) => {
      refresh()
      toast('success', 'Шаблон удалён', t.name)
    },
    onError,
  })

  const query = search.trim().toLowerCase()
  const visible = templates.data?.filter((t) => t.name.toLowerCase().includes(query)) ?? []
  const count = templates.data?.length ?? 0

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-4">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Шаблоны</h1>
          <p className="mt-1 text-sm text-slate-500">
            {templates.isPending ? 'Загрузка…' : `${count} ${plural(count, 'шаблон', 'шаблона', 'шаблонов')} · превью строится тем же движком, что и PDF`}
          </p>
        </div>
        {editor && (
          <>
            <input
              ref={fileInput}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) importFile.mutate(file)
                e.target.value = ''
              }}
            />
            <Button icon={Upload} loading={importFile.isPending} onClick={() => fileInput.current?.click()}>
              Импорт JSON
            </Button>
            <Button variant="primary" icon={Plus} loading={create.isPending} onClick={() => create.mutate()}>
              Новый шаблон
            </Button>
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input className="input pl-9" placeholder="Поиск шаблона" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <label className="ml-auto flex items-center gap-2 text-sm text-slate-500">
          Превью на товаре
          <select className="input w-72" value={productId ?? ''} onChange={(e) => setPreviewProduct(e.target.value)}>
            {products.data?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {templates.isPending ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="card overflow-hidden">
              <Skeleton className="h-52 rounded-none" />
              <div className="space-y-2 p-4">
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-4 w-1/3" />
              </div>
            </div>
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="card">
          {count === 0 ? (
            <EmptyState
              icon={LayoutTemplate}
              title="Шаблонов пока нет"
              action={editor && <Button variant="primary" icon={Plus} onClick={() => create.mutate()}>Создать первый шаблон</Button>}
            >
              Создайте шаблон в редакторе или импортируйте готовый JSON-файл.
            </EmptyState>
          ) : (
            <EmptyState icon={Search} title="Ничего не найдено">
              Нет шаблонов с «{search}» в названии.
            </EmptyState>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((t) => (
            <TemplateCard
              key={t.id}
              template={t}
              productId={productId}
              editor={editor}
              onDuplicate={() => duplicate.mutate(t)}
              onDelete={async () => {
                const ok = await confirm({
                  title: `Удалить «${t.name}»?`,
                  description: 'Шаблон исчезнет у всех пользователей. Это действие нельзя отменить.',
                  confirmLabel: 'Удалить',
                  danger: true,
                })
                if (ok) remove.mutate(t)
              }}
            />
          ))}
        </div>
      )}
    </div>
  )
}
