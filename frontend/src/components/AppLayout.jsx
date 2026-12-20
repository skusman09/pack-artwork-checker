import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  ClipboardCheck,
  FileSearch,
  LogOut,
  Menu,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  ROUTE_KEYS,
  ROUTE_PERMISSIONS,
  canExportConsolidatedCsv,
  canUploadArtwork,
  canViewAudit,
  getAllowedNavItems,
  getRoleMeta,
} from '../lib/permissions';
import { RolePill } from './StatusPill';
import { ThemeToggle } from './ui/ThemeToggle';

const NAV_ICONS = {
  [ROUTE_KEYS.QUEUE]: ClipboardCheck,
  [ROUTE_KEYS.AUDIT]: ShieldCheck,
};

function resolveCurrentSection(pathname) {
  if (pathname.startsWith('/artworks/')) {
    const rawCode = pathname.slice('/artworks/'.length).split('/')[0];
    let decodedCode = rawCode;
    try {
      decodedCode = decodeURIComponent(rawCode);
    } catch {
      decodedCode = rawCode;
    }
    return {
      icon: FileSearch,
      title: ROUTE_PERMISSIONS[ROUTE_KEYS.ARTWORK_DETAIL].label,
      subtitle: decodedCode || null,
    };
  }
  if (pathname.startsWith('/audit')) {
    return {
      icon: ShieldCheck,
      title: ROUTE_PERMISSIONS[ROUTE_KEYS.AUDIT].label,
      subtitle: null,
    };
  }
  return {
    icon: ClipboardCheck,
    title: ROUTE_PERMISSIONS[ROUTE_KEYS.QUEUE].label,
    subtitle: null,
  };
}

function getUserInitials(name) {
  if (!name) return '?';
  const cleaned = name.split('—')[0].trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function SidebarContent({ user, navItems, onNavigate, onLogout, onClose }) {
  const roleMeta = getRoleMeta(user?.role);
  const canUpload = canUploadArtwork(user?.role);
  const canAudit = canViewAudit(user?.role);
  const canBulkCsv = canExportConsolidatedCsv(user?.role);

  const capabilities = useMemo(() => {
    const items = [];
    if (canUpload) items.push('Upload revisions');
    if (roleMeta?.stepIndex) items.push(`Approve Step ${roleMeta.stepIndex}`);
    if (canBulkCsv) items.push('Export CSV');
    if (canAudit) items.push('Audit ledger');
    return items;
  }, [canUpload, canBulkCsv, canAudit, roleMeta]);

  return (
    <div className="flex h-full flex-col bg-surface">
      {/* Brand header */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-line px-4">
        <Link
          to="/"
          onClick={onNavigate}
          className="flex items-center gap-2.5 rounded-md focus-visible:outline-offset-4"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-accent-fg">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-semibold tracking-tight text-ink">PackGuard</div>
            <div className="text-[11px] text-ink-muted">Artwork Compliance</div>
          </div>
        </Link>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink md:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-4">
        <div className="mb-2 px-2.5 text-[11px] font-medium uppercase tracking-wider text-ink-muted">
          Workspace
        </div>
        <nav className="space-y-1" aria-label="Primary">
          {navItems.map((item) => {
            const Icon = NAV_ICONS[item.key] || ClipboardCheck;
            return (
              <NavLink
                key={item.key}
                to={item.to}
                end={item.end}
                onClick={onNavigate}
                className={({ isActive }) =>
                  `group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-surface-muted text-ink'
                      : 'text-ink-secondary hover:bg-surface-muted/60 hover:text-ink'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={`h-4 w-4 shrink-0 transition-colors ${
                        isActive ? 'text-ink' : 'text-ink-muted group-hover:text-ink-secondary'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        {/* Active role scope summary */}
        {user && capabilities.length > 0 && (
          <div className="mt-6 rounded-lg border border-line bg-surface-muted/45 p-3">
            <div className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
              Role Scope
            </div>
            <ul className="mt-2 space-y-1.5 text-xs text-ink-secondary">
              {capabilities.map((cap) => (
                <li key={cap} className="flex items-center gap-2">
                  <span
                    className="h-1 w-1 shrink-0 rounded-full bg-ink-muted"
                    aria-hidden="true"
                  />
                  <span>{cap}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* User profile & mobile footer actions */}
      {user && (
        <div className="shrink-0 border-t border-line p-3 space-y-3">
          <div className="flex items-center gap-2.5 px-1">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-surface-muted text-xs font-semibold text-ink">
              {getUserInitials(user.full_name)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold text-ink">
                {user.full_name}
              </div>
              <div className="truncate text-[11px] text-ink-muted">{user.email}</div>
            </div>
          </div>

          <div className="flex items-center gap-2 md:hidden">
            <ThemeToggle showLabel className="flex-1" />
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:border-line-strong hover:bg-surface-muted hover:text-ink"
              title="Sign out or switch reviewer role"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function AppLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems = useMemo(() => getAllowedNavItems(user?.role), [user?.role]);
  const section = useMemo(
    () => resolveCurrentSection(location.pathname),
    [location.pathname],
  );
  const SectionIcon = section.icon;

  // Close mobile drawer when navigating.
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  // Close mobile drawer on Escape and prevent background scroll while open.
  useEffect(() => {
    if (!mobileMenuOpen) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileMenuOpen]);

  return (
    <div className="min-h-screen bg-canvas text-ink flex">
      {/* Desktop persistent sidebar */}
      <aside className="hidden md:flex md:w-60 md:shrink-0 md:flex-col md:border-r md:border-line md:sticky md:top-0 md:h-screen">
        <SidebarContent
          user={user}
          navItems={navItems}
          onNavigate={() => {}}
          onLogout={logout}
        />
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Workspace navigation"
        >
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-[1px] animate-fade-in"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex w-72 max-w-[82vw] flex-col border-r border-line bg-surface shadow-popover animate-drawer-in">
            <SidebarContent
              user={user}
              navItems={navItems}
              onNavigate={() => setMobileMenuOpen(false)}
              onLogout={() => {
                setMobileMenuOpen(false);
                logout();
              }}
              onClose={() => setMobileMenuOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Main workspace column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-surface/90 px-4 backdrop-blur sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink md:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>

            <div className="flex min-w-0 items-center gap-2">
              <SectionIcon className="hidden h-4 w-4 shrink-0 text-ink-muted sm:block" />
              <span className="truncate text-sm font-semibold text-ink">
                {section.title}
              </span>
              {section.subtitle && (
                <>
                  <span className="text-line-strong">/</span>
                  <span className="truncate font-mono text-xs font-medium text-ink-secondary">
                    {section.subtitle}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {user && (
              <RolePill role={user.role} showDot className="hidden sm:inline-flex" />
            )}
            <ThemeToggle />
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:border-line-strong hover:bg-surface-muted hover:text-ink"
              title="Sign out or switch reviewer role"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
