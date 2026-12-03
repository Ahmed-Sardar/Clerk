import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  CopyCheck,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  ScrollText,
  Settings,
  ShieldCheck,
  UploadCloud,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { RoleBadge } from './StatusBadge.jsx';
import AppearanceDrawer from './AppearanceDrawer.jsx';
import SidebarColourPicker from './SidebarColourPicker.jsx';
import { useAppearance } from '../context/AppearanceContext.jsx';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/upload', label: 'Upload invoice', icon: UploadCloud },
  { to: '/invoices/processing', label: 'Processing', icon: Activity },
  { to: '/invoices/history', label: 'Invoice history', icon: FileText },
  { to: '/duplicates', label: 'Duplicate detection', icon: CopyCheck },
  { to: '/audit-logs', label: 'Audit logs', icon: ScrollText, adminOnly: true },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const initials = (name = '') =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || 'U';

const SidebarContent = ({ onNavigate }) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const { logout } = useAuth();

  const handleLogout = async () => {
    await logout();
    toast.success('Signed out.');
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <Link to="/" onClick={onNavigate} aria-label="InvoiceGuard AI home" className="flex items-center gap-2 px-5 py-5">
        <div className="rounded-lg bg-white/10 p-2">
          <ShieldCheck className="h-5 w-5 text-white" />
        </div>
        <div>
          <p className="text-sm font-semibold tracking-wide text-white">InvoiceGuard AI</p>
          <p className="text-[11px] text-navy-200">SmartDocs invoice control</p>
        </div>
      </Link>

      <nav className="flex-1 space-y-1 px-3 py-2" aria-label="Main navigation">
        {NAV_ITEMS.filter((item) => !item.adminOnly || user?.role === 'admin').map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${
                isActive
                  ? 'bg-white text-navy-900 font-semibold shadow-sm'
                  : 'text-navy-100 hover:bg-white/10 hover:text-white'
              }`
            }
          >
            <item.icon className="h-4 w-4 shrink-0" />
            {item.label}
          </NavLink>
        ))}
      </nav>

      <SidebarColourPicker />
      <div className="border-t border-white/10 px-4 py-4">
        <div className="mb-3 flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-sm font-semibold text-white">
            {initials(user?.name)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-white">{user?.name}</p>
            <p className="truncate text-[11px] text-navy-200">{user?.email}</p>
          </div>
        </div>
        <div className="sidebar-role-badge mb-3">
          <RoleBadge role={user?.role} />
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-navy-100 transition hover:bg-white/10 hover:text-white"
        >
          <LogOut className="h-4 w-4" /> Sign out
        </button>
      </div>
    </div>
  );
};

const Layout = () => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const { user } = useAuth();
  const { vars } = useAppearance();

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const title =
    NAV_ITEMS.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)
    )?.label ||
    (location.pathname.startsWith('/invoices/') ? 'Invoice review' : 'InvoiceGuard');

  return (
    <div className="min-h-screen bg-base-200" style={vars}>
      <aside className="user-colour-sidebar fixed inset-y-0 left-0 z-30 hidden w-64 bg-navy-900 lg:block">
        <SidebarContent />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            className="absolute inset-0 bg-slate-900/50"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="user-colour-sidebar absolute inset-y-0 left-0 w-64 bg-navy-900 shadow-xl">
            <button
              type="button"
              className="absolute right-3 top-3 rounded p-1 text-navy-100 hover:bg-white/10"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation"
            >
              <X className="h-5 w-5" />
            </button>
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-base-300 bg-white/95 px-4 backdrop-blur sm:px-6">
          <button
            type="button"
            className="btn btn-ghost btn-sm lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="flex-1">
            <h1 className="text-base font-semibold text-slate-900 sm:text-lg">{title}</h1>
            <p className="hidden text-xs text-slate-500 sm:block">
              AI extraction · deterministic verification · duplicate control
            </p>
          </div>
          <Link to="/upload" className="btn btn-primary btn-sm">
            <UploadCloud className="h-4 w-4" /> Upload
          </Link>
          <Link
            to="/settings"
            className="hidden items-center gap-2 rounded-lg border border-base-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-base-200 sm:flex"
          >
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-navy-900 text-xs font-semibold text-white">
              {initials(user?.name)}
            </div>
            <span className="max-w-[9rem] truncate">{user?.name}</span>
          </Link>
        </header>

        <main className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6">
          <Outlet />
        </main>
      </div>
      <AppearanceDrawer />
    </div>
  );
};

export default Layout;
