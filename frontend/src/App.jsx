import { lazy, Suspense, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { BrandMark } from './components/ui/BrandMark';
import { ToastProvider } from './components/ui/ToastProvider';
import { AppLayout } from './components/AppLayout';
import { RoleRoute } from './components/RoleRoute';
import { ROUTE_KEYS, ROUTE_PERMISSIONS } from './lib/permissions';
import { LandingPage } from './pages/LandingPage';
import {
  loadLoginPage,
  loadQueuePage,
  loadArtworkDetailPage,
  loadAuditTrailPage,
} from './lib/routeModules';

const LoginPage = lazy(loadLoginPage);
const QueuePage = lazy(loadQueuePage);
const ArtworkDetailPage = lazy(loadArtworkDetailPage);
const AuditTrailPage = lazy(loadAuditTrailPage);

const COLD_START_HINT_DELAY_MS = 4000;

function SessionBootSplash() {
  const [showColdStartHint, setShowColdStartHint] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(
      () => setShowColdStartHint(true),
      COLD_START_HINT_DELAY_MS,
    );
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 text-ink"
    >
      <span className="sr-only">Loading workspace</span>
      <div className="relative flex h-16 w-16 items-center justify-center">
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-full border-2 border-line border-t-ink/60 animate-spin"
        />
        <BrandMark size={32} />
      </div>
      <p
        aria-hidden={!showColdStartHint}
        className={`mt-4 h-5 text-xs font-medium text-ink-muted transition-opacity duration-500 ${
          showColdStartHint ? 'opacity-100' : 'opacity-0'
        }`}
      >
        Waking up workspace…
      </p>
    </div>
  );
}

function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <SessionBootSplash />;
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
            <Suspense fallback={<SessionBootSplash />}>
              <Routes>
                <Route path="/" element={<LandingPage />} />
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
            </Suspense>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
