import { NavLink, Outlet, useNavigate } from 'react-router'
import { useAuth } from '../auth'

const link = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-3 py-1.5 text-sm font-medium ${
    isActive ? 'bg-violet-100 text-violet-800' : 'text-gray-600 hover:bg-gray-100'
  }`

export default function Layout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center gap-6 px-4 py-3">
          <span className="font-semibold text-violet-700">Конструктор ценников</span>
          <nav className="flex gap-1">
            <NavLink to="/templates" className={link}>
              Шаблоны
            </NavLink>
            <NavLink to="/print" className={link}>
              Печать
            </NavLink>
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="text-gray-600">
              {user?.username}{' '}
              <span className="rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-500">
                {user?.role === 'editor' ? 'редактор' : 'просмотр'}
              </span>
            </span>
            <button
              className="text-gray-500 hover:text-gray-900"
              onClick={async () => {
                await logout()
                navigate('/login')
              }}
            >
              Выйти
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  )
}
