import { Link, NavLink, Outlet } from 'react-router-dom';
import { ClipboardCheck, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { RolePill } from './StatusPill';

export function AppLayout() {
  const { user, logout } = useAuth();

  const navLinkClass = ({ isActive }) =>
    `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
      isActive
        ? 'bg-slate-100 text-slate-900'
        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
    }`;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-6">
            <Link to="/" className="flex items-center gap-2.5 shrink-0">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white shadow-sm">
                <ShieldCheck className="h-4.5 w-4.5" />
              </div>
              <div className="leading-tight">
                <div className="text-sm font-bold tracking-tight text-slate-900">PackGuard</div>
                <div className="hidden text-[10px] font-medium text-slate-500 sm:block">
                  Artwork Compliance
                </div>
              </div>
            </Link>

            <nav className="flex items-center gap-1" aria-label="Primary">
              <NavLink to="/" end className={navLinkClass}>
                <ClipboardCheck className="h-4 w-4" />
                Review Queue
              </NavLink>
              <NavLink to="/audit" className={navLinkClass}>
                <ShieldCheck className="h-4 w-4" />
                Audit Trail
              </NavLink>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            {user && (
              <div className="flex items-center gap-2.5">
                <div className="hidden text-right sm:block">
                  <div className="text-xs font-semibold text-slate-900 leading-tight">
                    {user.full_name}
                  </div>
                  <div className="text-[11px] text-slate-500 leading-tight">{user.email}</div>
                </div>
                <RolePill role={user.role} />
              </div>
            )}
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 hover:text-slate-900"
              title="Sign out or switch reviewer role"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <Outlet />
      </main>
    </div>
  );
}
