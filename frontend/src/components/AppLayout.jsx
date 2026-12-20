import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { ChevronDown, LogOut, Menu, ShieldCheck, X } from 'lucide-react';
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef(null);
  const accountTriggerRef = useRef(null);

  const navItems = useMemo(() => getAllowedNavItems(user?.role), [user?.role]);
  const displayName = useMemo(() => getShortUserName(user?.full_name), [user?.full_name]);
  const initials = useMemo(() => getUserInitials(user?.full_name), [user?.full_name]);

  // Close menus on navigation.
  useEffect(() => {
    setMobileMenuOpen(false);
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

  // Close open menus on Escape.
  useEffect(() => {
    if (!mobileMenuOpen && !accountOpen) return undefined;

    const handleKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      if (accountOpen) {
        setAccountOpen(false);
        accountTriggerRef.current?.focus();
      }
      if (mobileMenuOpen) {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen, accountOpen]);

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-canvas text-ink">
      <header className="sticky top-0 z-40 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          {/* Left: Brand | Hairline Divider | Inline Primary Nav */}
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

          {/* Right: Theme Toggle + Account Menu (desktop) */}
          <div className="hidden shrink-0 items-center gap-2.5 md:flex">
            <ThemeToggle />

            {user && (
              <div ref={accountRef} className="relative">
                <button
                  ref={accountTriggerRef}
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={accountOpen}
                  aria-label="Account menu"
                  onClick={() => setAccountOpen((prev) => !prev)}
                  className={`inline-flex h-9 items-center gap-2 rounded-lg px-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ink/20 ${
                    accountOpen
                      ? 'bg-surface-muted text-ink'
                      : 'bg-transparent text-ink hover:bg-surface-muted/70'
                  }`}
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink/10 text-[11px] font-semibold text-ink">
                    {initials}
                  </span>
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-medium text-ink">
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${getRoleDotClass(user.role)}`}
                      aria-hidden="true"
                    />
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
                    className="absolute right-0 z-40 mt-2 w-60 overflow-hidden rounded-xl border border-line bg-surface-elevated p-1.5 shadow-popover animate-fade-in"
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
                    </div>

                    <div className="my-1 h-px bg-line" role="separator" />

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountOpen(false);
                        logout();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:hover:bg-rose-950/45 dark:hover:text-rose-300"
                    >
                      <LogOut className="h-3.5 w-3.5 shrink-0" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Mobile controls */}
          <div className="flex shrink-0 items-center gap-2 md:hidden">
            <ThemeToggle className="h-10 w-10" />
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" />
              ) : (
                <Menu className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile overlay dropdown menu (never shifts page content) */}
        {mobileMenuOpen && (
          <div className="absolute inset-x-0 top-full z-40 border-b border-line bg-surface px-4 py-3 shadow-2xl md:hidden animate-fade-in">
            <nav className="space-y-1" aria-label="Mobile primary">
              {navItems.map((item) => (
                <NavLink
                  key={item.key}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex min-h-[44px] items-center rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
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

            {user && (
              <div className="mt-3 flex flex-col gap-3 border-t border-line pt-3">
                <div className="flex items-start justify-between gap-3 px-1">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink/10 text-xs font-semibold text-ink">
                      {initials}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-ink">
                        {displayName}
                      </div>
                      <div className="truncate text-[11px] text-ink-muted">{user.email}</div>
                    </div>
                  </div>
                  <RolePill role={user.role} showDot className="shrink-0" />
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    logout();
                  }}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-surface px-3 py-2 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 hover:text-rose-700 dark:border-rose-900/70 dark:text-rose-400 dark:hover:bg-rose-950/45 dark:hover:text-rose-300"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            )}
          </div>
        )}
      </header>

      {/* Click-to-dismiss backdrop behind mobile navigation overlay */}
      {mobileMenuOpen && (
        <div
          aria-hidden="true"
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 top-14 z-30 bg-black/40 backdrop-blur-[1px] md:hidden animate-fade-in"
        />
      )}

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <Outlet />
      </main>
    </div>
  );
}
