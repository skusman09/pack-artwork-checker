import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { ChevronDown, Download, LogOut, Moon, Sun } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { usePwaInstall } from '../hooks/usePwaInstall';
import { getShortUserName } from '../lib/format';
import {
  ROUTE_KEYS,
  getAllowedNavItems,
  getDefaultHomePath,
  getRoleDotClass,
  getRoleLabel,
} from '../lib/permissions';
import { RolePill } from './StatusPill';
import { BrandMark } from './ui/BrandMark';
import { ThemeToggle } from './ui/ThemeToggle';

const MOBILE_NAV_LABELS = Object.freeze({
  [ROUTE_KEYS.QUEUE]: 'Queue',
  [ROUTE_KEYS.AUDIT]: 'Audit',
});

function getUserInitials(fullName) {
  const cleaned = getShortUserName(fullName);
  if (!cleaned) return '?';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AppLayout() {
  const { user, logout } = useAuth();
  const { isDark, setTheme } = useTheme();
  const { canInstall, promptInstall } = usePwaInstall();
  const location = useLocation();
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef(null);
  const accountTriggerRef = useRef(null);

  const navItems = useMemo(() => getAllowedNavItems(user?.role), [user?.role]);
  const hasMultipleNav = navItems.length > 1;
  const homePath = getDefaultHomePath();
  const displayName = useMemo(() => getShortUserName(user?.full_name), [user?.full_name]);
  const initials = useMemo(() => getUserInitials(user?.full_name), [user?.full_name]);

  // Close account popover on navigation.
  useEffect(() => {
    setAccountOpen(false);
  }, [location.pathname]);

  // Close account popover on click-outside.
  useEffect(() => {
    if (!accountOpen) return undefined;

    const handleClickOutside = (event) => {
      if (accountRef.current && !accountRef.current.contains(event.target)) {
        setAccountOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [accountOpen]);

  // Close account popover on Escape.
  useEffect(() => {
    if (!accountOpen) return undefined;

    const handleKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      setAccountOpen(false);
      accountTriggerRef.current?.focus();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [accountOpen]);

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-canvas text-ink">
      <header className="sticky top-0 z-40 border-b border-line bg-surface/95 backdrop-blur">
        <div
          className={`mx-auto h-14 max-w-7xl items-center px-4 sm:px-6 lg:px-8 ${
            hasMultipleNav
              ? 'grid grid-cols-[1fr_auto_1fr] gap-2 md:flex md:justify-between md:gap-4'
              : 'flex justify-between gap-2 md:gap-4'
          }`}
        >
          {/* Left: Brand | Hairline Divider | Inline Primary Nav (desktop) */}
          <div
            className={`flex min-w-0 items-center gap-4 ${
              hasMultipleNav ? 'justify-self-start' : ''
            }`}
          >
            <Link
              to={homePath}
              aria-label={hasMultipleNav ? 'PackGuard' : undefined}
              className="flex shrink-0 items-center gap-2.5 rounded-md focus-visible:outline-offset-4"
            >
              <BrandMark size={32} />
              <span
                className={`text-sm font-semibold tracking-tight text-ink ${
                  hasMultipleNav ? 'hidden md:inline' : ''
                }`}
              >
                PackGuard
              </span>
            </Link>

            <span className="hidden h-5 w-px shrink-0 bg-line md:block" aria-hidden="true" />

            <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
              {navItems.map((item) => (
                <NavLink
                  key={item.key}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors ${
                      isActive
                        ? 'bg-surface-muted text-ink'
                        : 'text-ink-secondary hover:bg-surface-muted/60 hover:text-ink'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
          </div>

          {/* Center: Compact segmented nav toggle (mobile only, multi-route roles) */}
          {hasMultipleNav && (
            <nav
              aria-label="Mobile primary"
              className="inline-flex items-center justify-self-center rounded-lg border border-line bg-surface-muted p-0.5 md:hidden"
            >
              {navItems.map((item) => (
                <NavLink
                  key={item.key}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `inline-flex min-h-[30px] min-w-[60px] items-center justify-center rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                      isActive
                        ? 'bg-surface text-ink shadow-card dark:bg-surface-elevated dark:ring-1 dark:ring-white/10'
                        : 'text-ink-secondary hover:text-ink'
                    }`
                  }
                >
                  {MOBILE_NAV_LABELS[item.key] || item.label}
                </NavLink>
              ))}
            </nav>
          )}

          {/* Right: Desktop Theme Toggle + Unified Account Menu */}
          <div
            className={`flex shrink-0 items-center gap-2 md:gap-2.5 ${
              hasMultipleNav ? 'justify-self-end' : ''
            }`}
          >
            <ThemeToggle className="hidden md:inline-flex" />

            {user && (
              <div ref={accountRef} className="relative">
                <button
                  ref={accountTriggerRef}
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={accountOpen}
                  aria-label="Account menu"
                  onClick={() => setAccountOpen((prev) => !prev)}
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-full text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ink/20 md:w-auto md:gap-2 md:rounded-lg md:px-2 md:text-sm md:font-medium ${
                    accountOpen
                      ? 'bg-ink/15 text-ink max-md:ring-2 max-md:ring-ink/20 md:bg-surface-muted'
                      : 'bg-ink/10 text-ink hover:bg-ink/15 md:bg-transparent md:hover:bg-surface-muted/70'
                  }`}
                >
                  <span className="md:flex md:h-6 md:w-6 md:shrink-0 md:items-center md:justify-center md:rounded-full md:bg-ink/10 md:text-[11px] md:font-semibold md:text-ink">
                    {initials}
                  </span>
                  <span
                    className={`hidden md:inline-block md:h-1.5 md:w-1.5 md:shrink-0 md:rounded-full ${getRoleDotClass(user.role)}`}
                    aria-hidden="true"
                  />
                  <span className="hidden whitespace-nowrap text-sm font-medium text-ink md:inline">
                    {getRoleLabel(user.role)}
                  </span>
                  <ChevronDown
                    className={`hidden h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform md:block ${
                      accountOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {accountOpen && (
                  <div
                    role="menu"
                    aria-label="Account options"
                    className="absolute right-0 z-50 mt-2 w-60 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-line-strong bg-surface-elevated p-1.5 shadow-2xl ring-1 ring-black/10 dark:ring-white/15 animate-fade-in"
                  >
                    <div className="px-3 py-2">
                      <div className="truncate text-sm font-semibold text-ink">
                        {displayName}
                      </div>
                      <div
                        className="mt-0.5 truncate text-xs text-ink-muted"
                        title={user.email}
                      >
                        {user.email}
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <RolePill role={user.role} showDot />
                        <div
                          role="group"
                          aria-label="Color theme"
                          className="inline-flex h-7 shrink-0 items-center rounded-lg border border-line bg-surface-muted p-0.5 md:hidden"
                        >
                          <button
                            type="button"
                            aria-label="Light theme"
                            aria-pressed={!isDark}
                            onClick={() => setTheme('light')}
                            className={`inline-flex h-full w-7 items-center justify-center rounded-md transition-colors ${
                              !isDark
                                ? 'bg-surface text-ink shadow-card dark:bg-surface-elevated dark:ring-1 dark:ring-white/10'
                                : 'text-ink-secondary hover:text-ink'
                            }`}
                          >
                            <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label="Dark theme"
                            aria-pressed={isDark}
                            onClick={() => setTheme('dark')}
                            className={`inline-flex h-full w-7 items-center justify-center rounded-md transition-colors ${
                              isDark
                                ? 'bg-surface text-ink shadow-card dark:bg-surface-elevated dark:ring-1 dark:ring-white/10'
                                : 'text-ink-secondary hover:text-ink'
                            }`}
                          >
                            <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="my-1 h-px bg-line" role="separator" />

                    {canInstall && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={async () => {
                          setAccountOpen(false);
                          await promptInstall();
                        }}
                        className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-ink transition-colors hover:bg-surface-muted md:min-h-0"
                      >
                        <Download className="h-3.5 w-3.5 shrink-0 text-ink-secondary" />
                        <span>Install App</span>
                      </button>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountOpen(false);
                        logout();
                      }}
                      className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 hover:text-rose-700 md:min-h-0 dark:text-rose-400 dark:hover:bg-rose-950/45 dark:hover:text-rose-300"
                    >
                      <LogOut className="h-3.5 w-3.5 shrink-0" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <Outlet />
      </main>
    </div>
  );
}
