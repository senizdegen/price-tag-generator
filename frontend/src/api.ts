import type {
  AssetOut,
  PrintRequest,
  Product,
  TemplateDefinition,
  TemplateOut,
  User,
} from './types'

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

interface ValidationIssue {
  loc?: (string | number)[]
  msg: string
}

async function errorMessage(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { detail?: string | ValidationIssue[] }
    if (typeof body.detail === 'string') return body.detail
    if (Array.isArray(body.detail)) {
      return body.detail.map((d) => `${(d.loc ?? []).slice(1).join('.')}: ${d.msg}`).join('; ')
    }
  } catch {
    // not JSON
  }
  return res.statusText || `HTTP ${res.status}`
}

/** Fired when any API call answers 401: the session cookie expired or was revoked. */
export const SESSION_EXPIRED = 'session-expired'

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json')
  const res = await fetch(`/api${path}`, { credentials: 'include', ...init, headers })
  if (res.status === 401 && !path.startsWith('/auth/')) window.dispatchEvent(new Event(SESSION_EXPIRED))
  if (!res.ok) throw new ApiError(res.status, await errorMessage(res))
  return res
}

async function json<T>(path: string, init?: RequestInit): Promise<T> {
  return (await request(path, init)).json() as Promise<T>
}

const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) })

function upload(file: File): RequestInit {
  const form = new FormData()
  form.append('file', file)
  return { method: 'POST', body: form }
}

async function blobWithPages(res: Response): Promise<{ blob: Blob; pages: number }> {
  return { blob: await res.blob(), pages: Number(res.headers.get('X-Page-Count') ?? 1) }
}

export const api = {
  me: () => json<User>('/auth/me'),
  login: (username: string, password: string) => json<User>('/auth/login', post({ username, password })),
  logout: () => request('/auth/logout', { method: 'POST' }),

  products: () => json<Product[]>('/products'),

  templates: () => json<TemplateOut[]>('/templates'),
  template: (id: string) => json<TemplateOut>(`/templates/${id}`),
  createTemplate: (name: string, definition: TemplateDefinition) =>
    json<TemplateOut>('/templates', post({ name, definition })),
  updateTemplate: (id: string, name: string, definition: TemplateDefinition) =>
    json<TemplateOut>(`/templates/${id}`, { method: 'PUT', body: JSON.stringify({ name, definition }) }),
  deleteTemplate: (id: string) => request(`/templates/${id}`, { method: 'DELETE' }),
  importTemplate: (file: File) => json<TemplateOut>('/templates/import', upload(file)),
  exportUrl: (id: string) => `/api/templates/${id}/export`,

  assets: () => json<AssetOut[]>('/assets'),
  uploadAsset: (file: File) => json<AssetOut>('/assets', upload(file)),
  assetUrl: (id: string) => `/api/assets/${id}`,

  renderPdf: async (req: PrintRequest) => blobWithPages(await request('/render/pdf', post(req))),
  pagePreview: async (req: PrintRequest & { page_number: number }) =>
    blobWithPages(await request('/render/page-preview', post(req))),
  tagPreview: async (req: {
    template_id?: string
    template?: TemplateDefinition
    product_id: string
    dpi?: number
  }) => (await request('/render/preview', post(req))).blob(),
}
