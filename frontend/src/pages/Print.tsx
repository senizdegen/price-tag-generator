import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { AlertCircle, ChevronLeft, ChevronRight, FileDown, PackageSearch, Pencil, Printer, RotateCcw, Search } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api } from '../api'
import { useFeedback } from '../components/feedback'
import { Button, EmptyState, Spinner, Stepper, Switch, buttonClass, cx } from '../components/ui'
import { MM_PER_UNIT } from '../editor/units'
import { useBlobUrl } from '../hooks/useBlobUrl'
import { useDebounced } from '../hooks/useDebounced'
import type { PageSettings, PrintRequest, TemplateOut } from '../types'

const formatPrice = (value: number) => value.toLocaleString('ru-RU')
const A4 = { width: 210, height: 297 }

/** Same grid maths as backend/app/rendering/layout.py, for the live "per sheet" hint. */
function sheetGrid(template: TemplateOut | undefined, page: PageSettings) {
  if (!template) return null
  const k = MM_PER_UNIT[template.definition.unit]
  const w = template.definition.size.width * k
  const h = template.definition.size.height * k
  const cols = Math.floor((A4.width - 2 * page.margin + page.gap) / (w + page.gap) + 1e-9)
  const rows = Math.floor((A4.height - 2 * page.margin + page.gap) / (h + page.gap) + 1e-9)
  return { cols: Math.max(0, cols), rows: Math.max(0, rows) }
}

function Step({ n, title, aside, children }: { n: number; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="card">
      <header className="flex items-center gap-3 px-5 pt-4 pb-3">
        <span className="flex size-6 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">{n}</span>
        <h2 className="font-semibold text-slate-900">{title}</h2>
        <div className="ml-auto">{aside}</div>
      </header>
      <div className="px-5 pb-5">{children}</div>
    </section>
  )
}

function MmInput({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <span className="relative block">
        <input type="number" min={0} max={50} step={0.5} className="input pr-10" value={value} onChange={(e) => onChange(Math.max(0, Math.min(50, Number(e.target.value))))} />
        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-slate-400">мм</span>
      </span>
    </label>
  )
}

function Stat({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div>
      <div className="text-xl font-bold text-slate-900 tabular-nums">{value}</div>
      <div className="text-xs text-slate-500">{label}</div>
    </div>
  )
}

export default function Print() {
  const [params, setParams] = useSearchParams()
  const { toast } = useFeedback()
  const templates = useQuery({ queryKey: ['templates'], queryFn: api.templates })
  const products = useQuery({ queryKey: ['products'], queryFn: api.products })

  const templateId = params.get('template') ?? templates.data?.[0]?.id ?? ''
  const template = templates.data?.find((t) => t.id === templateId)
  const [copies, setCopies] = useState<Record<string, number>>({})
  const [page, setPage] = useState<PageSettings>({ margin: 5, gap: 0, cut_lines: true })
  const [pageNumber, setPageNumber] = useState(1)
  const [search, setSearch] = useState('')
  const [onlySelected, setOnlySelected] = useState(false)

  // Start with one copy of every product so the preview is useful right away.
  useEffect(() => {
    if (products.data && Object.keys(copies).length === 0) {
      setCopies(Object.fromEntries(products.data.map((p) => [p.id, 1])))
    }
  }, [products.data, copies])

  const setAll = (n: number) => setCopies(Object.fromEntries((products.data ?? []).map((p) => [p.id, n])))
  const selectedCount = Object.values(copies).filter((n) => n > 0).length
  const query = search.trim().toLowerCase()
  const visible = (products.data ?? []).filter(
    (p) =>
      (!onlySelected || (copies[p.id] ?? 0) > 0) &&
      (!query || p.name.toLowerCase().includes(query) || p.id.toLowerCase().includes(query)),
  )

  const request = useMemo<PrintRequest | null>(() => {
    const items = Object.entries(copies)
      .filter(([, n]) => n > 0)
      .map(([product_id, n]) => ({ product_id, copies: n }))
    return templateId && items.length ? { template_id: templateId, items, page } : null
  }, [templateId, copies, page])
  const debounced = useDebounced(request, 350)
  const total = request?.items.reduce((sum, i) => sum + i.copies, 0) ?? 0
  const grid = sheetGrid(template, page)
  const perSheet = grid ? grid.cols * grid.rows : 0
  const sheets = perSheet ? Math.max(1, Math.ceil(total / perSheet)) : 0

  const preview = useQuery({
    queryKey: ['page-preview', debounced, pageNumber],
    queryFn: () => api.pagePreview({ ...debounced!, page_number: pageNumber }),
    enabled: !!debounced && perSheet > 0,
    placeholderData: keepPreviousData,
  })
  const previewUrl = useBlobUrl(request && perSheet > 0 ? preview.data?.blob : null)
  const pages = preview.data?.pages ?? sheets

  useEffect(() => {
    if (pages && pageNumber > pages) setPageNumber(pages)
  }, [pages, pageNumber])

  const download = useMutation({
    mutationFn: async () => {
      const { blob, pages } = await api.renderPdf(request!)
      const url = URL.createObjectURL(blob)
      const name = `ценники-${(template?.name ?? 'шаблон').replace(/[\\/:*?"<>|]+/g, '')}.pdf`
      Object.assign(document.createElement('a'), { href: url, download: name }).click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      return pages
    },
    onSuccess: (pages) => toast('success', 'PDF готов', `${total} ценников на ${pages} лист(ах) A4`),
    onError: (e: Error) => toast('error', 'Не удалось собрать PDF', e.message),
  })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Печать ценников</h1>
        <p className="mt-1 text-sm text-slate-500">Выберите шаблон и товары — лист A4 обновляется сразу.</p>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <Step
            n={1}
            title="Шаблон"
            aside={
              template && (
                <Link to={`/templates/${template.id}/edit`} className={buttonClass('ghost', 'sm')}>
                  <Pencil className="size-3.5" />
                  Изменить
                </Link>
              )
            }
          >
            <select
              className="input"
              value={templateId}
              onChange={(e) => {
                setParams({ template: e.target.value })
                setPageNumber(1)
              }}
            >
              {templates.data?.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} — {t.definition.size.width} × {t.definition.size.height} {t.definition.unit === 'mm' ? 'мм' : 'см'}
                </option>
              ))}
            </select>
          </Step>

          <Step
            n={2}
            title="Товары и количество"
            aside={
              <div className="flex gap-1">
                <Button size="sm" variant="ghost" onClick={() => setAll(1)}>
                  Все по 1
                </Button>
                <Button size="sm" variant="ghost" icon={RotateCcw} disabled={selectedCount === 0} onClick={() => setAll(0)}>
                  Сбросить
                </Button>
              </div>
            }
          >
            <div className="mb-3 flex items-center gap-3">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                <input className="input pl-9" placeholder="Поиск по названию или артикулу" value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
              <Switch checked={onlySelected} onChange={setOnlySelected} label={<span className="whitespace-nowrap">Выбранные · {selectedCount}</span>} />
            </div>
            <div className="scroll-thin -mx-5 max-h-[26rem] overflow-auto border-y border-slate-100">
              {visible.length === 0 ? (
                <EmptyState icon={PackageSearch} title={onlySelected && !query ? 'Ничего не выбрано' : 'Ничего не найдено'}>
                  {onlySelected && !query ? 'Укажите количество хотя бы у одного товара.' : 'Попробуйте другой запрос.'}
                </EmptyState>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {visible.map((p) => {
                    const n = copies[p.id] ?? 0
                    return (
                      <li key={p.id} className={cx('flex items-center gap-4 px-5 py-3 transition', n > 0 ? 'bg-brand-50/40' : 'hover:bg-slate-50')}>
                        <span className={cx('size-1.5 shrink-0 rounded-full', n > 0 ? 'bg-brand-500' : 'bg-slate-200')} />
                        <div className="min-w-0 flex-1">
                          <p className={cx('truncate text-sm font-medium', n > 0 ? 'text-slate-900' : 'text-slate-600')} title={p.name}>
                            {p.name}
                          </p>
                          <p className="text-xs text-slate-400">
                            {formatPrice(p.price_without_tariff)} ₸ · {p.id}
                          </p>
                        </div>
                        <Stepper value={n} onChange={(v) => setCopies({ ...copies, [p.id]: v })} />
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </Step>

          <Step n={3} title="Лист A4">
            <div className="grid grid-cols-2 gap-4">
              <MmInput label="Поля листа" value={page.margin} onChange={(margin) => setPage({ ...page, margin })} />
              <MmInput label="Отступ между ценниками" value={page.gap} onChange={(gap) => setPage({ ...page, gap })} />
            </div>
            <div className="mt-4 flex items-center justify-between gap-4">
              <Switch checked={page.cut_lines} onChange={(cut_lines) => setPage({ ...page, cut_lines })} label="Пунктирные линии реза" />
              {grid && (
                <span className={cx('text-sm', perSheet ? 'text-slate-500' : 'font-medium text-red-600')}>
                  {perSheet ? `${grid.cols} × ${grid.rows} = ${perSheet} на листе` : 'Ценник не помещается на A4'}
                </span>
              )}
            </div>
          </Step>
        </div>

        <aside className="card sticky top-24 overflow-hidden">
          <header className="flex items-center gap-2 border-b border-slate-100 px-5 py-3">
            <Printer className="size-4 text-slate-400" />
            <h2 className="mr-auto font-semibold text-slate-900">Предпросмотр листа</h2>
            {preview.isFetching && <Spinner className="size-4" />}
            <div className="flex items-center gap-1">
              <button className={buttonClass('ghost', 'sm', 'w-8 px-0 disabled:opacity-40')} disabled={pageNumber <= 1} onClick={() => setPageNumber(pageNumber - 1)} aria-label="Предыдущий лист">
                <ChevronLeft className="size-4" />
              </button>
              <span className="min-w-14 text-center text-sm text-slate-600 tabular-nums">
                {pages ? pageNumber : 0} / {pages}
              </span>
              <button className={buttonClass('ghost', 'sm', 'w-8 px-0 disabled:opacity-40')} disabled={pageNumber >= pages} onClick={() => setPageNumber(pageNumber + 1)} aria-label="Следующий лист">
                <ChevronRight className="size-4" />
              </button>
            </div>
          </header>
          <div className="flex items-center gap-6 border-b border-slate-100 bg-slate-50/60 px-5 py-3.5">
            <Stat value={total} label="ценников" />
            <Stat value={perSheet || '—'} label="на листе" />
            <Stat value={total ? pages : 0} label="листов A4" />
            <Button className="ml-auto" variant="primary" size="lg" icon={FileDown} loading={download.isPending} disabled={!request || perSheet === 0} onClick={() => download.mutate()}>
              {download.isPending ? 'Собираем PDF…' : 'Скачать PDF'}
            </Button>
          </div>

          <div className="checker flex min-h-[20rem] items-center justify-center p-5">
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Предпросмотр листа"
                className={cx('aspect-[210/297] max-h-[calc(100vh-22rem)] w-auto max-w-full bg-white shadow-[0_20px_40px_-16px_rgb(16_24_40/0.35)] transition-opacity', preview.isFetching && 'opacity-60')}
              />
            ) : !request ? (
              <EmptyState icon={PackageSearch} title="Нечего печатать">
                Укажите количество копий у товаров слева.
              </EmptyState>
            ) : perSheet === 0 ? (
              <EmptyState icon={AlertCircle} title="Ценник больше листа A4">
                Уменьшите поля листа или размер шаблона.
              </EmptyState>
            ) : (
              <Spinner />
            )}
          </div>
          {preview.isError && (
            <p className="flex items-center gap-2 border-t border-red-100 bg-red-50 px-5 py-2.5 text-sm text-red-700">
              <AlertCircle className="size-4 shrink-0" />
              {preview.error.message}
            </p>
          )}

        </aside>
      </div>
    </div>
  )
}
