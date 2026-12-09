import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { AuthProvider, RequireAuth } from './auth'
import Layout from './components/Layout'
import './index.css'
import Login from './pages/Login'
import Print from './pages/Print'
import Templates from './pages/Templates'

// Konva is heavy: load the editor only when it is opened.
const Editor = lazy(() => import('./pages/Editor'))

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route
              element={
                <RequireAuth>
                  <Layout />
                </RequireAuth>
              }
            >
              <Route path="/" element={<Navigate to="/templates" replace />} />
              <Route path="/templates" element={<Templates />} />
              <Route
                path="/templates/:id/edit"
                element={
                  <Suspense fallback={<p className="text-gray-500">Загрузка редактора…</p>}>
                    <Editor />
                  </Suspense>
                }
              />
              <Route path="/print" element={<Print />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
