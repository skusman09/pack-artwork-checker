import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { ChevronDown, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getShortUserName } from '../lib/format';
import {
  getAllowedNavItems,
  getRoleDotClass,
  getRoleLabel,
} from '../lib/permissions';
import { RolePill } from './StatusPill';
import { ThemeToggle } from './ui/ThemeToggle';

function getUserInitials(fullName) {
  const cleaned = getShortUserName(fullName);
  if (!cleaned) return '?';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AppLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef(null);
  const accountTriggerRef = useRef(null);

  const navItems = useMemo(() => getAllowedNavItems(user?.role), [user?.role]);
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
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          {/* Left: Brand | Hairline Divider | Inline Primary Nav (desktop) */}
          <div className="flex min-w-0 items-center gap-4">
            <Link
              to="/"
              className="flex shrink-0 items-center gap-2.5 rounded-md focus-visible:outline-offset-4"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-accent-fg">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <span className="text-sm font-semibold tracking-tight text-ink">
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

          {/* Right: Unified Theme Toggle + Account Menu (mobile & desktop) */}
          <div className="flex shrink-0 items-center gap-2 md:gap-2.5">
            <ThemeToggle className="h-10 w-10 md:h-9 md:w-9" />

            {user && (
              <div ref={accountRef} className="relative">
                <button
                  ref={accountTriggerRef}
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={accountOpen}
                  aria-label="Account menu"
                  onClick={() => setAccountOpen((prev) => !prev)}
                  className={`inline-flex h-10 items-center gap-1.5 rounded-lg px-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ink/20 md:h-9 md:gap-2 ${
                    accountOpen
                      ? 'bg-surface-muted text-ink'
                      : 'bg-transparent text-ink hover:bg-surface-muted/70'
                  }`}
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink/10 text-[11px] font-semibold text-ink md:h-6 md:w-6">
                    {initials}
                  </span>
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full md:h-1.5 md:w-1.5 ${getRoleDotClass(user.role)}`}
                    aria-hidden="true"
                  />
                  <span className="hidden whitespace-nowrap text-sm font-medium text-ink md:inline">
                    {getRoleLabel(user.role)}
                  </span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform ${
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
                      <div className="mt-2 md:hidden">
                        <RolePill role={user.role} showDot />
                      </div>
                    </div>

                    <div className="my-1 h-px bg-line" role="separator" />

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

        {/* Always-visible mobile nav tabs (only when user has multiple routes) */}
        {navItems.length > 1 && (
          <nav
            aria-label="Mobile primary"
            className="flex items-stretch border-t border-line bg-surface px-4 sm:px-6 md:hidden"
          >
            {navItems.map((item) => (
              <NavLink
                key={item.key}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex min-h-[42px] flex-1 items-center justify-center border-b-2 px-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                    isActive
                      ? 'border-ink text-ink'
                      : 'border-transparent text-ink-secondary hover:text-ink'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        )}
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <Outlet />
      </main>
    </div>
  );
}
