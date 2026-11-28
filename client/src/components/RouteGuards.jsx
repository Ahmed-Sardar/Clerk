import { Link, Navigate, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { PageLoader } from './States.jsx';

export const ProtectedRoute = ({ children, role }) => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <PageLoader label="Restoring your session…" />;
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  if (role && user.role !== role) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
        <div className="rounded-full bg-error/10 p-4 text-error">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <h2 className="text-lg font-semibold text-slate-900">Access denied</h2>
        <p className="max-w-md text-sm text-slate-600">
          This area requires the <span className="font-semibold">{role}</span> role. You are signed
          in as a {user.role}. Ask an administrator if you need access.
        </p>
        <Link to="/dashboard" className="btn btn-primary btn-sm">
          Back to dashboard
        </Link>
      </div>
    );
  }
  return children;
};

export const PublicOnlyRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return <PageLoader label="Checking session…" />;
  if (user) return <Navigate to="/dashboard" replace />;
  return children;
};
