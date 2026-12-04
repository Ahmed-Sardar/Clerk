import { useId, useRef, useState } from 'react';
import { LogOut } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

const SignOutButton = ({ className, children = 'Sign out' }) => {
  const dialog = useRef(null);
  const headingId = useId();
  const descriptionId = useId();
  const [signingOut, setSigningOut] = useState(false);
  const { logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const confirmSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await logout();
      toast.success('Signed out.');
      navigate('/login', { replace: true });
    } catch (error) {
      toast.error(error.message || 'Unable to sign out. Please try again.');
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <>
      <button type="button" className={className} onClick={() => dialog.current?.showModal()}>{children}</button>
      <dialog
        ref={dialog}
        aria-labelledby={headingId}
        aria-describedby={descriptionId}
        className="m-auto w-[calc(100%_-_2rem)] max-w-sm rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-xl backdrop:bg-slate-900/50"
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key !== 'Tab') return;
          const buttons = event.currentTarget.querySelectorAll('button:not(:disabled)');
          const first = buttons[0];
          const last = buttons[buttons.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault(); last?.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault(); first?.focus();
          }
        }}
        onCancel={(event) => { if (signingOut) event.preventDefault(); }}
      >
        <h2 id={headingId} className="text-lg font-semibold">Sign out?</h2>
        <p id={descriptionId} className="mt-2 text-sm leading-6 text-slate-600">Do you want to sign out of your account?</p>
        <div className="mt-6 flex justify-end gap-3">
          <button type="button" autoFocus className="btn btn-outline btn-sm" disabled={signingOut} onClick={() => dialog.current?.close()}>Cancel</button>
          <button type="button" className="btn btn-primary btn-sm" disabled={signingOut} onClick={confirmSignOut}>
            <LogOut size={15} aria-hidden="true" />{signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </dialog>
    </>
  );
};

export default SignOutButton;
