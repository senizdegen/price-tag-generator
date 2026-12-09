import { LayoutGrid, LogOut, Printer, Tag } from 'lucide-react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../auth'
import { IconButton, cx } from './ui'

const NAV = [
  { to: '/templates', label: 'Шаблоны', icon: LayoutGrid },
  { to: '/print', label: 'Печать', icon: Printer },
]

export function Logo({ inverted }: { inverted?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <span
        className={cx(
          'flex size-8 items-center justify-center rounded-[10px]',
          inverted ? 'bg-white/15 text-white ring-1 ring-white/25' : 'bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-[0_2px_6px_rgb(99_39_163/0.35)]',
        )}
      >
        <Tag className="size-4" strokeWidth={2.5} />
      </span>
      <span className="leading-tight">
        <span className={cx('block text-[15px] font-bold tracking-tight', inverted ? 'text-white' : 'text-slate-900')}>Ценники</span>
        <span className={cx('block text-[11px] font-medium', inverted ? 'text-white/70' : 'text-slate-400')}>конструктор шаблонов</span>
      </span>
    </span>
  )
}

export default function Layout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const wide = useLocation().pathname.endsWith('/edit')

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
        <div className={cx('mx-auto flex h-16 items-center gap-8 px-6', wide ? 'max-w-[1720px]' : 'max-w-7xl')}>
          <NavLink to="/templates">
            <Logo />
          </NavLink>
          <nav className="flex gap-1">
            {NAV.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  cx(
                    'flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-semibold transition',
                    isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900',
                  )
                }
              >
                <Icon className="size-4" />
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex size-8 items-center justify-center rounded-full bg-gradient-to-br from-brand-100 to-brand-200 text-sm font-bold text-brand-700 uppercase">
                {user?.username.slice(0, 1)}
              </span>
              <span className="hidden leading-tight sm:block">
                <span className="block text-sm font-semibold text-slate-800">{user?.username}</span>
                <span className="block text-[11px] text-slate-400">{user?.role === 'editor' ? 'Редактор' : 'Только просмотр'}</span>
              </span>
            </div>
            <div className="h-6 w-px bg-slate-200" />
            <IconButton
              icon={LogOut}
              label="Выйти"
              onClick={async () => {
                await logout()
                navigate('/login', { replace: true })
              }}
            />
          </div>
        </div>
      </header>
      <main className={cx('mx-auto px-6 py-8', wide ? 'max-w-[1720px] py-5' : 'max-w-7xl')}>
        <Outlet />
      </main>
    </div>
  )
}
