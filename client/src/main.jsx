import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { useAuth } from './context/AuthContext.jsx';
import { AppearanceProvider } from './context/AppearanceContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import './index.css';

const AppProviders = () => {
  const { user } = useAuth();
  return <AppearanceProvider user={user}><App /></AppearanceProvider>;
};

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <AppProviders />
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  </React.StrictMode>
);
