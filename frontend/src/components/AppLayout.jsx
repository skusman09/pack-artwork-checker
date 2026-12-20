import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { LogOut, Menu, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getShortUserName } from '../lib/format';
import { getAllowedNavItems } from '../lib/permissions';
import { RolePill } from './StatusPill';
import { ThemeToggle } from './ui/ThemeToggle';

export function AppLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems = useMemo(() => getAllowedNavItems(user?.role), [user?.role]);
  const displayName = useMemo(() => getShortUserName(user?.full_name), [user?.full_name]);

  // Close mobile menu on navigation.
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  // Close mobile menu on Escape.
  useEffect(() => {
    if (!mobileMenuOpen) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          {/* Left: Brand + Inline Primary Nav */}
          <div className="flex min-w-0 items-center gap-6">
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

          {/* Right: Role Pill, Theme Toggle, User Identity, Sign Out (desktop) */}
          <div className="hidden shrink-0 items-center gap-3 md:flex">
            {user && (
              <>
                <span
                  className="whitespace-nowrap text-xs font-medium text-ink-secondary"
                  title={`${user.full_name} (${user.email})`}
                >
                  {displayName}
                </span>
                <RolePill role={user.role} showDot />
                <span className="h-4 w-px bg-line" aria-hidden="true" />
              </>
            )}
            <ThemeToggle />
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:border-line-strong hover:bg-surface-muted hover:text-ink"
              title="Sign out or switch reviewer role"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>

          {/* Mobile controls */}
          <div className="flex shrink-0 items-center gap-2 md:hidden">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" />
              ) : (
                <Menu className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile slide-down menu */}
        {mobileMenuOpen && (
          <div className="border-t border-line bg-surface px-4 py-3 shadow-popover md:hidden animate-fade-in">
            <nav className="space-y-1" aria-label="Mobile primary">
              {navItems.map((item) => (
                <NavLink
                  key={item.key}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `block rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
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
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-ink">{displayName}</div>
                    <div className="truncate text-[11px] text-ink-muted">{user.email}</div>
                  </div>
                  <RolePill role={user.role} showDot className="shrink-0" />
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    logout();
                  }}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-ink-secondary transition-colors hover:border-line-strong hover:bg-surface-muted hover:text-ink"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            )}
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <Outlet />
      </main>
    </div>
  );
}
