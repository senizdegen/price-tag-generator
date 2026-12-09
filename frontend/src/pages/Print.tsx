import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { api } from '../api'
import { useBlobUrl } from '../hooks/useBlobUrl'
import { useDebounced } from '../hooks/useDebounced'
import type { PageSettings, PrintRequest } from '../types'

const formatPrice = (value: number) => value.toLocaleString('ru-RU')

export default function Print() {
  const [params, setParams] = useSearchParams()
  const templates = useQuery({ queryKey: ['templates'], queryFn: api.templates })
  const products = useQuery({ queryKey: ['products'], queryFn: api.products })

  const templateId = params.get('template') ?? templates.data?.[0]?.id ?? ''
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

  const preview = useQuery({
    queryKey: ['page-preview', debounced, pageNumber],
    queryFn: () => api.pagePreview({ ...debounced!, page_number: pageNumber }),
    enabled: !!debounced,
    placeholderData: keepPreviousData,
  })
  const previewUrl = useBlobUrl(preview.data?.blob)
  const pages = preview.data?.pages ?? 1

  useEffect(() => {
    if (pageNumber > pages) setPageNumber(pages)
  }, [pages, pageNumber])

  const download = useMutation({
    mutationFn: async () => {
      const { blob } = await api.renderPdf(request!)
      const url = URL.createObjectURL(blob)
      const a = Object.assign(document.createElement('a'), { href: url, download: 'price-tags.pdf' })
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    },
  })

  const error = (preview.error ?? download.error)?.message

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="space-y-5">
        <h1 className="text-xl font-semibold">Печать ценников</h1>

        <div>
          <label className="label">Шаблон</label>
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
                {t.name}
              </option>
            ))}
          </select>
        </div>

        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center gap-3 border-b border-gray-100 p-2">
            <input
              className="input-sm min-w-48 flex-1"
              placeholder="Поиск по названию или артикулу"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <label className="flex items-center gap-2 text-sm text-gray-600">
              <input type="checkbox" checked={onlySelected} onChange={(e) => setOnlySelected(e.target.checked)} />
              Только выбранные ({selectedCount})
            </label>
            <button
              className="btn px-2 py-1 text-xs"
              disabled={selectedCount === 0}
              onClick={() => setCopies(Object.fromEntries((products.data ?? []).map((p) => [p.id, 0])))}
            >
              Сбросить
            </button>
          </div>
          <div className="max-h-[28rem] overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-gray-50 text-left text-xs text-gray-500">
              <tr>
                <th className="px-3 py-2">Товар</th>
                <th className="px-3 py-2 text-right">Цена</th>
                <th className="w-28 px-3 py-2">Копий</th>
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 && (
                <tr>
                  <td colSpan={3} className="px-3 py-6 text-center text-gray-400">
                    {onlySelected && !query ? 'Ничего не выбрано' : 'Ничего не найдено'}
                  </td>
                </tr>
              )}
              {visible.map((p) => (
                <tr key={p.id} className="border-t border-gray-100">
                  <td className="px-3 py-2">{p.name}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap text-gray-600">
                    {formatPrice(p.price_without_tariff)} ₸
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="number"
                      min={0}
                      max={1000}
                      className="input-sm"
                      placeholder="0"
                      value={copies[p.id] || ''}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) =>
                        setCopies({ ...copies, [p.id]: Math.max(0, Math.min(1000, Number(e.target.value))) })
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>

        <div className="grid grid-cols-3 items-end gap-3">
          <div>
            <label className="label">Поля листа, мм</label>
            <input
              type="number"
              min={0}
              max={50}
              className="input-sm"
              value={page.margin}
              onChange={(e) => setPage({ ...page, margin: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className="label">Отступ между, мм</label>
            <input
              type="number"
              min={0}
              max={50}
              className="input-sm"
              value={page.gap}
              onChange={(e) => setPage({ ...page, gap: Number(e.target.value) })}
            />
          </div>
          <label className="flex items-center gap-2 pb-1 text-sm">
            <input
              type="checkbox"
              checked={page.cut_lines}
              onChange={(e) => setPage({ ...page, cut_lines: e.target.checked })}
            />
            Линии реза
          </label>
        </div>

        <div className="flex items-center gap-3">
          <button
            className="btn-primary"
            disabled={!request || download.isPending}
            onClick={() => download.mutate()}
          >
            {download.isPending ? 'Готовим PDF…' : 'Скачать PDF'}
          </button>
          <span className="text-sm text-gray-500">
            {total} ценников · {pages} лист(ов) A4
          </span>
        </div>
        {error && <div className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-2 text-sm">
          <span className="mr-auto font-medium text-gray-700">Предпросмотр листа</span>
          <button className="btn" disabled={pageNumber <= 1} onClick={() => setPageNumber(pageNumber - 1)}>
            ←
          </button>
          <span>
            {pageNumber} / {pages}
          </span>
          <button className="btn" disabled={pageNumber >= pages} onClick={() => setPageNumber(pageNumber + 1)}>
            →
          </button>
        </div>
        <div className="card relative flex min-h-96 items-center justify-center bg-gray-100 p-4">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt="Предпросмотр листа"
              className={`w-full max-w-xl bg-white shadow-lg transition-opacity ${preview.isFetching ? 'opacity-60' : ''}`}
            />
          ) : (
            <span className="text-sm text-gray-400">Выберите товары для печати</span>
          )}
        </div>
      </section>
    </div>
  )
}
