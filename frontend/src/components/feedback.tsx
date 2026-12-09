import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react'
import { createContext, use, useCallback, useRef, useState, type ReactNode } from 'react'
import { Button, Modal, cx } from './ui'

type Tone = 'success' | 'error' | 'info'
interface Toast {
  id: number
  tone: Tone
  title: string
  description?: string
}
interface ConfirmOptions {
  title: string
  description?: ReactNode
  confirmLabel?: string
  danger?: boolean
}
interface Feedback {
  toast: (tone: Tone, title: string, description?: string) => void
  confirm: (options: ConfirmOptions) => Promise<boolean>
}

const FeedbackContext = createContext<Feedback | null>(null)

const ICONS = { success: CheckCircle2, error: XCircle, info: Info }
const ICON_TONES = { success: 'text-emerald-500', error: 'text-red-500', info: 'text-brand-500' }

/** Toasts (bottom-right) and a promise-based confirmation dialog for the whole app. */
export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const [dialog, setDialog] = useState<ConfirmOptions | null>(null)
  const resolver = useRef<((ok: boolean) => void) | null>(null)
  const nextId = useRef(1)

  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), [])
  const toast = useCallback(
    (tone: Tone, title: string, description?: string) => {
      const id = nextId.current++
      setToasts((list) => [...list.slice(-3), { id, tone, title, description }])
      setTimeout(() => dismiss(id), tone === 'error' ? 6000 : 3500)
    },
    [dismiss],
  )
  const confirm = useCallback((options: ConfirmOptions) => {
    setDialog(options)
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve
    })
  }, [])
  const close = (ok: boolean) => {
    resolver.current?.(ok)
    resolver.current = null
    setDialog(null)
  }

  return (
    <FeedbackContext value={{ toast, confirm }}>
      {children}

      <div className="pointer-events-none fixed right-4 bottom-4 z-[60] flex w-[22rem] flex-col gap-2">
        {toasts.map((t) => {
          const Icon = ICONS[t.tone]
          return (
            <div key={t.id} role="status" className="pointer-events-auto flex animate-slide-up items-start gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-lift">
              <Icon className={cx('mt-0.5 size-5 shrink-0', ICON_TONES[t.tone])} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900">{t.title}</p>
                {t.description && <p className="mt-0.5 text-[13px] break-words text-slate-500">{t.description}</p>}
              </div>
              <button className="cursor-pointer text-slate-400 hover:text-slate-700" aria-label="Закрыть" onClick={() => dismiss(t.id)}>
                <X className="size-4" />
              </button>
            </div>
          )
        })}
      </div>

      <Modal open={!!dialog} onClose={() => close(false)}>
        {dialog && (
          <div className="flex gap-4">
            <div className={cx('flex size-10 shrink-0 items-center justify-center rounded-full', dialog.danger ? 'bg-red-50 text-red-600' : 'bg-brand-50 text-brand-600')}>
              <AlertTriangle className="size-5" />
            </div>
            <div className="flex-1">
              <h2 className="text-base font-semibold text-slate-900">{dialog.title}</h2>
              {dialog.description && <div className="mt-1.5 text-sm text-slate-500">{dialog.description}</div>}
              <div className="mt-6 flex justify-end gap-2">
                <Button onClick={() => close(false)}>Отмена</Button>
                <Button autoFocus variant={dialog.danger ? 'danger' : 'primary'} onClick={() => close(true)}>
                  {dialog.confirmLabel ?? 'Подтвердить'}
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </FeedbackContext>
  )
}

export function useFeedback(): Feedback {
  const value = use(FeedbackContext)
  if (!value) throw new Error('useFeedback outside FeedbackProvider')
  return value
}
