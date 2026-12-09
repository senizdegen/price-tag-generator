import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, use, useEffect, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { api, ApiError, SESSION_EXPIRED } from './api'
import type { User } from './types'

interface AuthState {
  user: User | null
  loading: boolean
  login: (username: string, password: string) => Promise<User>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient()
  const me = useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        return await api.me()
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null
        throw e
      }
    },
    staleTime: Infinity,
  })
  const loginMutation = useMutation({
    mutationFn: ({ username, password }: { username: string; password: string }) =>
      api.login(username, password),
    onSuccess: (user) => client.setQueryData(['me'], user),
  })

  // Forget the user and every cached query except `me` itself; RequireAuth then redirects to /login.
  const signOut = () => {
    client.setQueryData(['me'], null)
    client.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' })
  }
  useEffect(() => {
    window.addEventListener(SESSION_EXPIRED, signOut)
    return () => window.removeEventListener(SESSION_EXPIRED, signOut)
  })

  const state: AuthState = {
    user: me.data ?? null,
    loading: me.isPending,
    login: (username, password) => loginMutation.mutateAsync({ username, password }),
    logout: async () => {
      await api.logout()
      signOut()
    },
  }
  return <AuthContext value={state}>{children}</AuthContext>
}

export function useAuth(): AuthState {
  const state = use(AuthContext)
  if (!state) throw new Error('useAuth outside AuthProvider')
  return state
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading)
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="size-6 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" />
      </div>
    )
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return children
}
