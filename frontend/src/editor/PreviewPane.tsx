import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api } from '../api'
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
    <div className="space-y-2">
      <div className="flex items-center text-xs font-semibold tracking-wide text-gray-400 uppercase">
        Точное превью (как в PDF)
        {preview.isFetching && <span className="ml-auto font-normal normal-case">обновление…</span>}
      </div>
      <div className="checker flex min-h-32 items-center justify-center rounded-lg p-3">
        {url && <img src={url} alt="Превью ценника" className={`max-w-full shadow ${preview.isError ? 'opacity-40' : ''}`} />}
      </div>
      {preview.isError && <p className="rounded bg-red-50 px-2 py-1 text-xs text-red-700">{preview.error.message}</p>}
    </div>
  )
}
