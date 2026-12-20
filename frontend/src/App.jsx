import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './components/ui/ToastProvider';
import { AppLayout } from './components/AppLayout';
import { RoleRoute } from './components/RoleRoute';
import { ROUTE_KEYS, ROUTE_PERMISSIONS } from './lib/permissions';
import { LoginPage } from './pages/LoginPage';
import { QueuePage } from './pages/QueuePage';
import { ArtworkDetailPage } from './pages/ArtworkDetailPage';
import { AuditTrailPage } from './pages/AuditTrailPage';

function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas text-sm text-ink-secondary">
        Verifying session…
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route
                element={
                  <RequireAuth>
                    <AppLayout />
                  </RequireAuth>
                }
              >
                <Route
                  path={ROUTE_PERMISSIONS[ROUTE_KEYS.QUEUE].path}
                  element={
                    <RoleRoute routeKey={ROUTE_KEYS.QUEUE}>
                      <QueuePage />
                    </RoleRoute>
                  }
                />
                <Route
                  path={ROUTE_PERMISSIONS[ROUTE_KEYS.ARTWORK_DETAIL].path}
                  element={
                    <RoleRoute routeKey={ROUTE_KEYS.ARTWORK_DETAIL}>
                      <ArtworkDetailPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path={ROUTE_PERMISSIONS[ROUTE_KEYS.AUDIT].path}
                  element={
                    <RoleRoute routeKey={ROUTE_KEYS.AUDIT}>
                      <AuditTrailPage />
                    </RoleRoute>
                  }
                />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
