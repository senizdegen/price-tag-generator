import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api } from '../api'
import { useAuth } from '../auth'
import { BLANK_TEMPLATE } from '../editor/defaults'
import { useBlobUrl } from '../hooks/useBlobUrl'
import type { TemplateOut } from '../types'

function Thumbnail({ template, productId }: { template: TemplateOut; productId?: string }) {
  const preview = useQuery({
    queryKey: ['tag-preview', template.id, template.updated_at, productId],
    queryFn: () => api.tagPreview({ template_id: template.id, product_id: productId!, dpi: 96 }),
    enabled: !!productId,
  })
  const url = useBlobUrl(preview.data)
  return (
    <div className="flex h-48 items-center justify-center rounded-t-xl bg-gray-100 p-3">
      {url ? (
        <img src={url} alt="" className="max-h-full max-w-full shadow" />
      ) : (
        <span className="text-xs text-gray-400">{preview.isError ? 'Ошибка превью' : '…'}</span>
      )}
    </div>
  )
}

export default function Templates() {
  const { user } = useAuth()
  const editor = user?.role === 'editor'
  const client = useQueryClient()
  const navigate = useNavigate()
  const fileInput = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)

  const templates = useQuery({ queryKey: ['templates'], queryFn: api.templates })
  const products = useQuery({ queryKey: ['products'], queryFn: api.products })
  const firstProduct = products.data?.[0]?.id

  const refresh = () => client.invalidateQueries({ queryKey: ['templates'] })
  const onError = (e: Error) => setError(e.message)

  const create = useMutation({
    mutationFn: () => {
      const names = new Set(templates.data?.map((t) => t.name))
      let n = 1
      while (names.has(`Новый шаблон ${n}`)) n++
      return api.createTemplate(`Новый шаблон ${n}`, BLANK_TEMPLATE)
    },
    onSuccess: (t) => {
      refresh()
      navigate(`/templates/${t.id}/edit`)
    },
    onError,
  })
  const importFile = useMutation({ mutationFn: api.importTemplate, onSuccess: refresh, onError })
  const remove = useMutation({ mutationFn: api.deleteTemplate, onSuccess: refresh, onError })

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <h1 className="mr-auto text-xl font-semibold">Шаблоны ценников</h1>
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
            <button className="btn" onClick={() => fileInput.current?.click()}>
              Импорт JSON
            </button>
            <button className="btn-primary" onClick={() => create.mutate()} disabled={create.isPending}>
              + Новый шаблон
            </button>
          </>
        )}
      </div>

      {error && (
        <div className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700" onClick={() => setError(null)}>
          {error}
        </div>
      )}

      {templates.isPending && <p className="text-gray-500">Загрузка…</p>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {templates.data?.map((t) => (
          <div key={t.id} className="card flex flex-col">
            <Thumbnail template={t} productId={firstProduct} />
            <div className="flex flex-1 flex-col gap-1 p-4">
              <h2 className="font-medium">{t.name}</h2>
              <p className="text-xs text-gray-500">
                {t.definition.size.width} × {t.definition.size.height} {t.definition.unit} ·{' '}
                {t.definition.elements.length} элем.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link className="btn" to={`/templates/${t.id}/edit`}>
                  {editor ? 'Редактировать' : 'Открыть'}
                </Link>
                <Link className="btn" to={`/print?template=${t.id}`}>
                  Печать
                </Link>
                <a className="btn" href={api.exportUrl(t.id)}>
                  Экспорт
                </a>
                {editor && (
                  <button
                    className="btn-danger ml-auto"
                    onClick={() => confirm(`Удалить «${t.name}»?`) && remove.mutate(t.id)}
                  >
                    Удалить
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
