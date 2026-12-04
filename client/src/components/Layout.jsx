import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity, ChevronDown, CopyCheck, FileText, LayoutDashboard, LogOut,
  Menu, Palette, ScrollText, Search, Settings, ShieldCheck, UploadCloud, X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { RoleBadge } from './StatusBadge.jsx';
import AppearanceDrawer from './AppearanceDrawer.jsx';
import SidebarColourPicker from './SidebarColourPicker.jsx';
import { useAppearance } from '../context/AppearanceContext.jsx';
import '../styles/workspace.css';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/upload', label: 'Upload invoice', icon: UploadCloud },
  { to: '/invoices/processing', label: 'Processing', icon: Activity },
  { to: '/invoices/history', label: 'Invoice history', icon: FileText },
  { to: '/duplicates', label: 'Duplicate detection', icon: CopyCheck },
  { to: '/audit-logs', label: 'Audit logs', icon: ScrollText, adminOnly: true },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const initials = (name = '') => name.split(' ').filter(Boolean).slice(0, 2)
  .map((part) => part[0]?.toUpperCase()).join('') || 'U';

const SidebarContent = ({ onNavigate }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const handleLogout = async () => {
    await logout();
    toast.success('Signed out.');
    navigate('/login', { replace: true });
  };

  return (
    <div className="workspace-sidebar-content">
      <Link to="/" onClick={onNavigate} aria-label="InvoiceGuard AI home" className="workspace-brand">
        <span className="workspace-brand-mark"><ShieldCheck size={22} strokeWidth={1.8} /></span>
        <span><span className="workspace-brand-name">InvoiceGuard <span>AI</span></span>
          <span className="workspace-brand-caption">Invoice intelligence</span></span>
      </Link>
      <Link to="/invoices/history" onClick={onNavigate} className="workspace-sidebar-search">
        <Search size={15} aria-hidden="true" /><span>Find an invoice...</span>
      </Link>
      <p className="workspace-nav-label">Workspace</p>
      <nav className="workspace-navigation" aria-label="Main navigation">
        {NAV_ITEMS.filter((item) => !item.adminOnly || user?.role === 'admin').map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end} onClick={onNavigate}
            className={({ isActive }) => `workspace-nav-link ${isActive ? 'is-active' : ''}`}>
            <item.icon size={18} strokeWidth={1.7} aria-hidden="true" />{item.label}
          </NavLink>
        ))}
      </nav>
      <div className="workspace-sidebar-bottom">
        <SidebarColourPicker />
        <div className="workspace-sidebar-account">
          <div className="mb-3 flex items-center gap-3">
            <span className="workspace-avatar">{initials(user?.name)}</span>
            <div className="min-w-0 flex-1">
              <Link to="/settings" onClick={onNavigate} className="block truncate text-sm font-semibold">{user?.name}</Link>
              <p className="workspace-account-email">{user?.email}</p>
            </div>
          </div>
          <div className="mb-3"><RoleBadge role={user?.role} /></div>
          <button type="button" onClick={handleLogout} className="workspace-signout">
            <LogOut size={16} strokeWidth={1.7} /> Sign out
          </button>
        </div>
      </div>
    </div>
  );
};

const Layout = () => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const mobilePanel = useRef(null);
  const profileMenu = useRef(null);
  const location = useLocation();
  const { user } = useAuth();
  const { vars, setOpen: setAppearanceOpen } = useAppearance();

  useEffect(() => {
    setMobileOpen(false);
    setProfileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen && !profileOpen) return undefined;
    const returnFocus = document.activeElement;
    const panel = mobileOpen ? mobilePanel.current : profileMenu.current;
    const focusable = () => [...(panel?.querySelectorAll('a[href], button:not([disabled]), [tabindex="0"]') || [])];
    focusable()[0]?.focus();
    const onKeyDown = (event) => {
      if (event.key === 'Escape') { setMobileOpen(false); setProfileOpen(false); }
      if (event.key === 'Tab') {
        const elements = focusable();
        const first = elements[0];
        const last = elements[elements.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    const previousOverflow = document.body.style.overflow;
    if (mobileOpen) document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
      if (returnFocus instanceof HTMLElement && returnFocus.isConnected) returnFocus.focus();
    };
  }, [mobileOpen, profileOpen]);

  const title = NAV_ITEMS.find((item) => item.end
    ? location.pathname === item.to : location.pathname.startsWith(item.to))?.label
    || (location.pathname.startsWith('/invoices/') ? 'Invoice review' : 'InvoiceGuard');

  return (
    <div className="invoice-workspace" style={vars}>
      <div className="workspace-frame">
        <aside className="workspace-sidebar workspace-desktop-sidebar" aria-label="Workspace sidebar">
          <SidebarContent />
        </aside>
        {mobileOpen && (
          <div className="workspace-mobile-overlay" role="dialog" aria-modal="true" aria-label="Workspace navigation">
            <button type="button" aria-label="Close navigation" className="workspace-mobile-backdrop" onClick={() => setMobileOpen(false)} />
            <aside ref={mobilePanel} className="workspace-sidebar workspace-mobile-sidebar">
              <button type="button" className="workspace-mobile-close workspace-icon-button" onClick={() => setMobileOpen(false)} aria-label="Close navigation">
                <X size={19} />
              </button>
              <SidebarContent onNavigate={() => setMobileOpen(false)} />
            </aside>
          </div>
        )}
        <div className="workspace-content">
          <header className="workspace-header">
            <button type="button" className="workspace-icon-button workspace-menu-button" onClick={() => setMobileOpen(true)} aria-label="Open navigation" aria-expanded={mobileOpen}>
              <Menu size={20} />
            </button>
            <div className="workspace-greeting">
              <p>Hi, {user?.name?.split(' ')[0] || 'there'} <span aria-hidden="true">✦</span></p>
              <span>Welcome back to InvoiceGuard AI</span>
            </div>
            <Link to="/invoices/history" className="workspace-icon-button workspace-header-search" aria-label="Search invoices">
              <Search size={19} strokeWidth={1.6} />
            </Link>
            <Link to="/upload" className="btn btn-primary btn-sm workspace-upload-button">
              <UploadCloud size={16} /><span>Upload invoice</span>
            </Link>
            <div className="workspace-profile">
              <button type="button" className="workspace-profile-trigger" aria-label="Open profile menu" aria-expanded={profileOpen} aria-controls="workspace-profile-menu" onClick={() => setProfileOpen((open) => !open)}>
                <span className="workspace-avatar">{initials(user?.name)}</span><ChevronDown size={14} />
              </button>
              {profileOpen && <>
                <button type="button" className="workspace-profile-dismiss" aria-label="Close profile menu" onClick={() => setProfileOpen(false)} />
                <div ref={profileMenu} id="workspace-profile-menu" className="workspace-profile-menu">
                  <p className="font-semibold">{user?.name}</p>
                  <p className="workspace-account-email">{user?.email}</p>
                  <Link to="/settings"><Settings size={16} /> Profile & settings</Link>
                  <button type="button" onClick={() => { setProfileOpen(false); setAppearanceOpen(true); }}><Palette size={16} /> Customize appearance</button>
                </div>
              </>}
            </div>
          </header>
          <main className="workspace-main" id="workspace-main">
            <div className="workspace-page-heading"><p>Workspace <span>/</span> {title}</p><h1>{title}</h1></div>
            <Outlet />
          </main>
        </div>
      </div>
      <AppearanceDrawer />
    </div>
  );
};

export default Layout;
