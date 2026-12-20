import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

const ToastContext = createContext(null);

const DEFAULT_DURATION_MS = 4200;
const MAX_VISIBLE_TOASTS = 4;

const TONE_STYLES = {
  success: {
    icon: CheckCircle2,
    container:
      'border-emerald-200 bg-surface text-ink dark:border-emerald-800/80 dark:bg-surface-elevated',
    iconClass: 'text-emerald-600 dark:text-emerald-400',
    accentBar: 'bg-emerald-600 dark:bg-emerald-400',
  },
  error: {
    icon: AlertCircle,
    container:
      'border-rose-200 bg-surface text-ink dark:border-rose-800/80 dark:bg-surface-elevated',
    iconClass: 'text-rose-600 dark:text-rose-400',
    accentBar: 'bg-rose-600 dark:bg-rose-400',
  },
  warning: {
    icon: AlertTriangle,
    container:
      'border-amber-200 bg-surface text-ink dark:border-amber-800/80 dark:bg-surface-elevated',
    iconClass: 'text-amber-600 dark:text-amber-400',
    accentBar: 'bg-amber-600 dark:bg-amber-400',
  },
  info: {
    icon: Info,
    container: 'border-line bg-surface text-ink dark:border-line-strong dark:bg-surface-elevated',
    iconClass: 'text-ink-secondary',
    accentBar: 'bg-ink',
  },
};

function ToastItem({ item, onDismiss }) {
  const tone = TONE_STYLES[item.tone] || TONE_STYLES.info;
  const Icon = tone.icon;

  return (
    <div
      role={item.tone === 'error' ? 'alert' : 'status'}
      className={`pointer-events-auto relative flex w-full max-w-sm items-start gap-3 overflow-hidden rounded-xl border p-3.5 shadow-popover animate-toast-in ${tone.container}`}
    >
      <span className={`absolute inset-y-0 left-0 w-1 ${tone.accentBar}`} aria-hidden="true" />
      <Icon className={`mt-0.5 ml-1 h-4 w-4 shrink-0 ${tone.iconClass}`} />
      <div className="min-w-0 flex-1">
        {item.title && <div className="text-xs font-semibold text-ink">{item.title}</div>}
        <p className={`text-xs leading-relaxed text-ink-secondary ${item.title ? 'mt-0.5' : ''}`}>
          {item.message}
        </p>
      </div>
      <button
        type="button"
        onClick={() => onDismiss(item.id)}
        className="rounded-md p-1 text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
        aria-label="Dismiss notification"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());
  const nextIdRef = useRef(1);

  const dismiss = useCallback((id) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const push = useCallback(
    (message, options = {}) => {
      const id = nextIdRef.current++;
      const tone = options.tone || 'info';
      const title = options.title || '';
      const duration =
        typeof options.duration === 'number' ? options.duration : DEFAULT_DURATION_MS;

      setToasts((prev) => {
        const next = [...prev, { id, message, title, tone }];
        if (next.length > MAX_VISIBLE_TOASTS) {
          const evicted = next.shift();
          const evictedTimer = timersRef.current.get(evicted.id);
          if (evictedTimer) {
            window.clearTimeout(evictedTimer);
            timersRef.current.delete(evicted.id);
          }
        }
        return next;
      });

      if (duration > 0) {
        const timer = window.setTimeout(() => {
          timersRef.current.delete(id);
          setToasts((prev) => prev.filter((item) => item.id !== id));
        }, duration);
        timersRef.current.set(id, timer);
      }

      return id;
    },
    [],
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const toast = useMemo(
    () => ({
      show: push,
      success: (message, options = {}) => push(message, { ...options, tone: 'success' }),
      error: (message, options = {}) => push(message, { ...options, tone: 'error', duration: 6000 }),
      warning: (message, options = {}) => push(message, { ...options, tone: 'warning' }),
      info: (message, options = {}) => push(message, { ...options, tone: 'info' }),
      dismiss,
    }),
    [push, dismiss],
  );

  const value = useMemo(() => ({ toast, dismiss }), [toast, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2 sm:bottom-5 sm:right-5"
      >
        {toasts.map((item) => (
          <ToastItem key={item.id} item={item} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used inside ToastProvider');
  }
  return ctx.toast;
}
