import { AlertCircle, Eye, EyeOff, FileDown, LayoutTemplate, Lock, MousePointer2, User } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../auth'
import { Logo } from '../components/Layout'
import { Button } from '../components/ui'

const FEATURES = [
  { icon: LayoutTemplate, title: 'Шаблоны без кода', text: 'Любой размер в мм или см, свои поля, цены и QR' },
  { icon: MousePointer2, title: 'Визуальный редактор', text: 'Перетаскивайте элементы и сразу видите результат' },
  { icon: FileDown, title: 'PDF на A4', text: 'Сотни ценников раскладываются по листам с линиями реза' },
]

// Demo accounts are a local convenience only: they are not advertised on a deployed site.
const DEMO = ['localhost', '127.0.0.1'].includes(window.location.hostname)

/** Decorative tag on the brand panel: a small HTML mock of a printed price tag. */
function SampleTag() {
  return (
    <div className="relative mx-auto w-72 rotate-[-4deg] rounded-2xl bg-white p-4 text-slate-900 shadow-[0_30px_60px_-20px_rgb(0_0_0/0.45)]">
      <div className="absolute -top-2 left-1/2 size-4 -translate-x-1/2 rounded-full border-4 border-brand-700 bg-brand-800" />
      <p className="text-center text-[11px] font-semibold text-slate-500">Samsung Galaxy S25 FE 5G, 128 GB</p>
      <div className="mt-2 rounded-lg bg-[#882FCE] px-3 py-2 text-center text-white">
        <span className="text-2xl font-bold">69 166 x 6</span>
        <span className="ml-1 align-top text-[10px] leading-none font-semibold">ай мес</span>
      </div>
      <div className="mt-3 flex items-end justify-between">
        <div>
          <p className="text-[10px] text-slate-400">Без тарифа</p>
          <p className="text-xl font-bold">414 990 ₸</p>
          <div className="mt-1 flex gap-1">
            <span className="rounded-full border border-red-300 px-2 text-[9px] text-red-500">Trade-In</span>
            <span className="rounded-full border border-red-300 px-2 text-[9px] text-red-500">0 - 0 - 6</span>
          </div>
        </div>
        <div className="grid size-14 grid-cols-5 grid-rows-5 gap-[2px] rounded bg-white p-0.5">
          {Array.from({ length: 25 }, (_, i) => (
            <span key={i} className={[0, 1, 3, 5, 6, 8, 12, 14, 16, 18, 19, 20, 21, 23, 24].includes(i) ? 'bg-[#5C3887]' : ''} />
          ))}
        </div>
      </div>
    </div>
  )
}

export default function Login() {
  const { user, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const target = (location.state as { from?: string } | null)?.from ?? '/templates'
  if (user) return <Navigate to={target} replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await login(username, password)
      navigate(target, { replace: true })
    } catch {
      setError('Неверный логин или пароль')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-brand-700 via-brand-800 to-[#2a1247] p-12 text-white lg:flex lg:flex-col">
        <div className="pointer-events-none absolute -top-32 -right-32 size-[28rem] rounded-full bg-fuchsia-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 -left-20 size-[26rem] rounded-full bg-brand-400/20 blur-3xl" />
        <Logo inverted />
        <div className="relative my-auto py-10">
          <SampleTag />
          <h1 className="mt-14 max-w-md text-[34px] leading-[1.15] font-bold tracking-tight">Ценники для всех товаров — из одного шаблона</h1>
          <ul className="mt-8 space-y-4">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-3.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15">
                  <Icon className="size-4" />
                </span>
                <span>
                  <span className="block text-sm font-semibold">{title}</span>
                  <span className="block text-sm text-white/65">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <main className="flex items-center justify-center bg-white px-6 py-12">
        <div className="w-full max-w-sm animate-slide-up">
          <div className="mb-10 lg:hidden">
            <Logo />
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Вход в систему</h2>
          <p className="mt-1.5 text-sm text-slate-500">Войдите, чтобы создавать шаблоны и печатать ценники.</p>

          <form onSubmit={submit} className="mt-8 space-y-4">
            <div>
              <label className="label" htmlFor="username">Логин</label>
              <div className="relative">
                <User className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                <input id="username" className="input h-11 pl-9" autoComplete="username" autoFocus placeholder="Ваш логин" value={username} onChange={(e) => setUsername(e.target.value)} />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="password">Пароль</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                <input id="password" className="input h-11 px-9" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Ваш пароль" value={password} onChange={(e) => setPassword(e.target.value)} />
                <button type="button" className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer p-1 text-slate-400 hover:text-slate-700" aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'} onClick={() => setShowPassword(!showPassword)}>
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>
            {error && (
              <div className="flex animate-fade-in items-center gap-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-700 ring-1 ring-red-100">
                <AlertCircle className="size-4 shrink-0" />
                {error}
              </div>
            )}
            <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy} disabled={!username || !password}>
              Войти
            </Button>
          </form>

          {DEMO && (
            <div className="mt-8">
              <p className="mb-2 text-xs font-medium text-slate-400">Демо-доступ — нажмите, чтобы подставить</p>
              <div className="grid grid-cols-2 gap-2">
                {[
                  ['admin', 'Редактор'],
                  ['viewer', 'Просмотр'],
                ].map(([login, role]) => (
                  <button
                    key={login}
                    type="button"
                    onClick={() => {
                      setUsername(login)
                      setPassword(login)
                    }}
                    className="cursor-pointer rounded-xl border border-slate-200 px-3 py-2.5 text-left transition hover:border-brand-300 hover:bg-brand-50/50"
                  >
                    <span className="block text-sm font-semibold text-slate-800">{login} / {login}</span>
                    <span className="block text-xs text-slate-500">{role}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
