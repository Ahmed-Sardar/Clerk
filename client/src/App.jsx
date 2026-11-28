import { lazy, Suspense } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import { ProtectedRoute, PublicOnlyRoute } from './components/RouteGuards.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import UploadInvoice from './pages/UploadInvoice.jsx';
import InvoiceProcessing from './pages/InvoiceProcessing.jsx';
import InvoiceReview from './pages/InvoiceReview.jsx';
import InvoiceHistory from './pages/InvoiceHistory.jsx';
import DuplicateDetection from './pages/DuplicateDetection.jsx';
import AuditLogs from './pages/AuditLogs.jsx';
import Settings from './pages/Settings.jsx';

// The landing page pulls in Framer Motion; keep it out of the dashboard bundle.
const LandingPage = lazy(() => import('./pages/LandingPage.jsx'));

const LandingFallback = () => (
  <div
    style={{
      minHeight: '100vh',
      display: 'grid',
      placeItems: 'center',
      background: '#05060f',
      color: '#eef0ff',
      fontFamily: 'ui-sans-serif, system-ui, sans-serif',
      fontSize: 14,
      letterSpacing: '0.02em',
    }}
  >
    <span style={{ opacity: 0.7 }}>InvoiceGuard AI</span>
  </div>
);

const NotFound = () => (
  <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-base-200 px-4 text-center">
    <p className="text-5xl font-semibold text-navy-900">404</p>
    <p className="text-slate-600">That page does not exist.</p>
    <Link to="/" className="btn btn-primary btn-sm">
      Back to home
    </Link>
  </div>
);

const App = () => (
  <Routes>
    <Route
      path="/"
      element={
        <Suspense fallback={<LandingFallback />}>
          <LandingPage />
        </Suspense>
      }
    />

    <Route
      path="/login"
      element={
        <PublicOnlyRoute>
          <Login />
        </PublicOnlyRoute>
      }
    />
    <Route
      path="/register"
      element={
        <PublicOnlyRoute>
          <Register />
        </PublicOnlyRoute>
      }
    />

    <Route
      element={
        <ProtectedRoute>
          <Layout />
        </ProtectedRoute>
      }
    >
      <Route path="/dashboard" element={<Dashboard />} />
      <Route path="/upload" element={<UploadInvoice />} />
      <Route path="/invoices/processing" element={<InvoiceProcessing />} />
      <Route path="/invoices/history" element={<InvoiceHistory />} />
      <Route path="/invoices/:id/review" element={<InvoiceReview />} />
      <Route path="/duplicates" element={<DuplicateDetection />} />
      <Route
        path="/audit-logs"
        element={
          <ProtectedRoute role="admin">
            <AuditLogs />
          </ProtectedRoute>
        }
      />
      <Route path="/settings" element={<Settings />} />
    </Route>

    <Route path="*" element={<NotFound />} />
  </Routes>
);

export default App;
