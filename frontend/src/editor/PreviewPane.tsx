import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { AlertCircle, ScanEye } from 'lucide-react'
import { api } from '../api'
import { Badge, Spinner, cx } from '../components/ui'
import { useBlobUrl } from '../hooks/useBlobUrl'
import { useDebounced } from '../hooks/useDebounced'
import type { TemplateDefinition } from '../types'

/** Exact preview: the unsaved draft rendered by the same PDF engine that prints it. */
export default function PreviewPane({ definition, productId }: { definition: TemplateDefinition; productId?: string }) {
  const draft = useDebounced(definition, 400)
  const preview = useQuery({
    queryKey: ['draft-preview', draft, productId],
    queryFn: () => api.tagPreview({ template: draft, product_id: productId!, dpi: 200 }),
    enabled: !!productId,
    placeholderData: keepPreviousData,
  })
  const url = useBlobUrl(preview.data)

  return (
    <div>
      <header className="flex items-center gap-2 px-4 py-3">
        <ScanEye className="size-4 text-slate-400" />
        <h3 className="text-sm font-semibold text-slate-900">Точное превью</h3>
        <Badge tone="green">как в PDF</Badge>
        {preview.isFetching && <Spinner className="ml-auto size-4" />}
      </header>
      <div className="checker mx-4 mb-4 flex min-h-36 items-center justify-center rounded-xl p-4">
        {url ? (
          <img src={url} alt="Превью ценника" className={cx('max-w-full shadow-[0_8px_24px_-8px_rgb(16_24_40/0.3)] transition-opacity', (preview.isError || preview.isFetching) && 'opacity-50')} />
        ) : (
          <Spinner />
        )}
      </div>
      {preview.isError && (
        <p className="mx-4 mb-4 flex gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 ring-1 ring-red-100">
          <AlertCircle className="mt-px size-3.5 shrink-0" />
          {preview.error.message}
        </p>
      )}
    </div>
  )
}
