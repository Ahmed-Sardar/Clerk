import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { AlertCircle, KeyRound, Save, ShieldCheck, Sparkles, UserCog, Users } from 'lucide-react';
import api from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { RoleBadge } from '../components/StatusBadge.jsx';
import { Spinner } from '../components/States.jsx';
import { formatDateTime } from '../lib/format.js';
import { useAppearance } from '../context/AppearanceContext.jsx';

const Settings = () => {
  const { user, setUser, isAdmin, logout } = useAuth();
  const { setOpen } = useAppearance();
  const toast = useToast();
  const [profileError, setProfileError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [users, setUsers] = useState([]);
  const [usersError, setUsersError] = useState('');
  const [aiStatus, setAiStatus] = useState(null);
  const [updatingUser, setUpdatingUser] = useState('');

  const profileForm = useForm({
    defaultValues: { name: user?.name || '', email: user?.email || '' },
  });

  const passwordForm = useForm({
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  useEffect(() => {
    api
      .get('/ai/status')
      .then((res) => setAiStatus(res.data.data))
      .catch(() => setAiStatus(null));
  }, []);

  const loadUsers = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const res = await api.get('/auth/users');
      setUsers(res.data.data);
      setUsersError('');
    } catch (err) {
      setUsersError(err.message);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const saveProfile = async (values) => {
    setProfileError('');
    try {
      const res = await api.patch('/auth/profile', values);
      setUser(res.data.data.user);
      profileForm.reset({ name: res.data.data.user.name, email: res.data.data.user.email });
      toast.success('Profile updated.');
    } catch (err) {
      setProfileError(err.message);
    }
  };

  const savePassword = async (values) => {
    setPasswordError('');
    try {
      await api.post('/auth/change-password', {
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      passwordForm.reset();
      toast.success('Password updated. Your session was refreshed.');
    } catch (err) {
      setPasswordError(err.message);
    }
  };

  const updateMember = async (member, patch) => {
    setUpdatingUser(member.id);
    try {
      const res = await api.patch(`/auth/users/${member.id}`, patch);
      setUsers((current) =>
        current.map((entry) => (entry.id === member.id ? res.data.data.user : entry))
      );
      toast.success(`${res.data.data.user.name} updated.`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setUpdatingUser('');
    }
  };

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <div className="space-y-4">
        <div className="app-card p-5">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900"><Sparkles className="h-4 w-4 text-[var(--appearance-accent)]" /> Appearance</h2>
          <p className="mt-1 text-sm text-slate-600">Customize density, colours, navigation, sidebar, shape and surface tint.</p>
          <button type="button" className="btn btn-primary btn-sm mt-3" onClick={() => setOpen(true)}>Open appearance settings</button>
        </div>
        <div className="app-card p-5">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <UserCog className="h-4 w-4 text-navy-700" /> Profile
          </h2>
          <form onSubmit={profileForm.handleSubmit(saveProfile)} className="mt-3 space-y-3">
            {profileError && (
              <div className="alert alert-error py-2 text-sm">
                <AlertCircle className="h-4 w-4" /> {profileError}
              </div>
            )}
            <div>
              <label className="field-label" htmlFor="profile-name">
                Full name
              </label>
              <input
                id="profile-name"
                className="field-input"
                {...profileForm.register('name', {
                  required: 'Name is required',
                  minLength: { value: 2, message: 'Name must be at least 2 characters' },
                })}
              />
              {profileForm.formState.errors.name && (
                <p className="mt-1 text-xs text-error">{profileForm.formState.errors.name.message}</p>
              )}
            </div>
            <div>
              <label className="field-label" htmlFor="profile-email">
                Email
              </label>
              <input
                id="profile-email"
                type="email"
                className="field-input"
                {...profileForm.register('email', {
                  required: 'Email is required',
                  pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Enter a valid email' },
                })}
              />
              {profileForm.formState.errors.email && (
                <p className="mt-1 text-xs text-error">{profileForm.formState.errors.email.message}</p>
              )}
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <RoleBadge role={user?.role} />
                <span>Last sign-in {formatDateTime(user?.lastLoginAt)}</span>
              </div>
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={profileForm.formState.isSubmitting || !profileForm.formState.isDirty}
              >
                {profileForm.formState.isSubmitting ? (
                  <Spinner className="h-4 w-4" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Save profile
              </button>
            </div>
          </form>
        </div>

        <div className="app-card p-5">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <KeyRound className="h-4 w-4 text-navy-700" /> Password
          </h2>
          <form onSubmit={passwordForm.handleSubmit(savePassword)} className="mt-3 space-y-3">
            {passwordError && (
              <div className="alert alert-error py-2 text-sm">
                <AlertCircle className="h-4 w-4" /> {passwordError}
              </div>
            )}
            <div>
              <label className="field-label" htmlFor="current-password">
                Current password
              </label>
              <input
                id="current-password"
                type="password"
                className="field-input"
                autoComplete="current-password"
                {...passwordForm.register('currentPassword', { required: 'Current password is required' })}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="new-password">
                New password
              </label>
              <input
                id="new-password"
                type="password"
                className="field-input"
                autoComplete="new-password"
                {...passwordForm.register('newPassword', {
                  required: 'New password is required',
                  minLength: { value: 8, message: 'At least 8 characters' },
                  validate: {
                    letter: (value) => /[A-Za-z]/.test(value) || 'Include a letter',
                    number: (value) => /[0-9]/.test(value) || 'Include a number',
                  },
                })}
              />
              {passwordForm.formState.errors.newPassword && (
                <p className="mt-1 text-xs text-error">
                  {passwordForm.formState.errors.newPassword.message}
                </p>
              )}
            </div>
            <div>
              <label className="field-label" htmlFor="confirm-new-password">
                Confirm new password
              </label>
              <input
                id="confirm-new-password"
                type="password"
                className="field-input"
                autoComplete="new-password"
                {...passwordForm.register('confirmPassword', {
                  required: 'Confirm the new password',
                  validate: (value) =>
                    value === passwordForm.watch('newPassword') || 'Passwords do not match',
                })}
              />
              {passwordForm.formState.errors.confirmPassword && (
                <p className="mt-1 text-xs text-error">
                  {passwordForm.formState.errors.confirmPassword.message}
                </p>
              )}
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={passwordForm.formState.isSubmitting}
              >
                {passwordForm.formState.isSubmitting ? (
                  <Spinner className="h-4 w-4" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                Change password
              </button>
            </div>
          </form>
        </div>

        <div className="app-card p-5">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <Sparkles className="h-4 w-4 text-navy-700" /> Extraction provider
          </h2>
          {aiStatus ? (
            <div className="mt-2 space-y-1 text-sm text-slate-600">
              <p>
                Active mode: <strong className="text-slate-900">{aiStatus.mode}</strong>
                {aiStatus.mode === 'heuristic' && ' (deterministic fallback, no external AI call)'}
              </p>
              <p>
                Gemini key configured: <strong>{aiStatus.geminiConfigured ? 'yes' : 'no'}</strong>
              </p>
              <p>
                Model: <strong>{aiStatus.model}</strong>
              </p>
              <p className="text-xs text-slate-500">
                Set <code>GEMINI_API_KEY</code> in <code>server/.env</code> to use Gemini. Keys are
                never exposed to the browser.
              </p>
            </div>
          ) : (
            <p className="mt-2 text-sm text-slate-500">Provider status unavailable.</p>
          )}
        </div>

        <div className="app-card p-5">
          <h2 className="text-base font-semibold text-slate-900">Session</h2>
          <p className="mt-1 text-sm text-slate-600">
            You are signed in as {user?.email} with the {user?.role} role. Sessions use an httpOnly
            cookie that survives page refreshes.
          </p>
          <button type="button" className="btn btn-outline btn-sm mt-3" onClick={() => logout()}>
            Sign out
          </button>
        </div>
      </div>

      <div className="space-y-4">
        {isAdmin ? (
          <div className="app-card">
            <div className="flex items-center justify-between border-b border-base-300 px-4 py-3">
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <Users className="h-4 w-4 text-navy-700" /> Team members
              </h2>
              <span className="badge badge-ghost badge-sm">{users.length} users</span>
            </div>
            {usersError && (
              <div className="m-3 alert alert-error py-2 text-sm">
                <AlertCircle className="h-4 w-4" /> {usersError}
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="table table-sm">
                <thead>
                  <tr className="border-b border-base-300">
                    <th className="table-cell-head">User</th>
                    <th className="table-cell-head">Role</th>
                    <th className="table-cell-head">Active</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((member) => (
                    <tr key={member.id}>
                      <td className="px-4 py-2">
                        <p className="text-sm font-medium text-slate-900">{member.name}</p>
                        <p className="text-xs text-slate-500">{member.email}</p>
                      </td>
                      <td className="px-4 py-2">
                        <select
                          className="select select-bordered select-xs"
                          value={member.role}
                          disabled={member.id === user?.id || updatingUser === member.id}
                          onChange={(event) => updateMember(member, { role: event.target.value })}
                          aria-label={`Role for ${member.name}`}
                        >
                          <option value="clerk">Clerk</option>
                          <option value="admin">Admin</option>
                        </select>
                      </td>
                      <td className="px-4 py-2">
                        <input
                          type="checkbox"
                          className="toggle toggle-sm"
                          checked={member.isActive}
                          disabled={member.id === user?.id || updatingUser === member.id}
                          onChange={(event) =>
                            updateMember(member, { isActive: event.target.checked })
                          }
                          aria-label={`Active status for ${member.name}`}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t border-base-300 px-4 py-2 text-xs text-slate-500">
              Clerks can upload, review, approve and reject invoices. Administrators additionally
              manage users and read the global audit log. You cannot change your own role here.
            </p>
          </div>
        ) : (
          <div className="app-card p-5">
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-navy-700" /> Your access
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              You have the <strong>Clerk</strong> role: you can upload invoices, run extraction,
              correct extracted data, approve or reject, and review duplicates. User management and
              the global audit log are restricted to administrators.
            </p>
          </div>
        )}

        <div className="app-card p-5 text-sm text-slate-600">
          <h2 className="text-base font-semibold text-slate-900">Security notes</h2>
          <ul className="mt-2 space-y-1.5">
            <li>· Passwords are hashed with bcrypt (cost 12) and never returned by the API.</li>
            <li>· JWTs are stored in httpOnly cookies; no token is written to localStorage.</li>
            <li>· Uploaded files are stored outside the web root under unguessable names.</li>
            <li>· Documents are streamed only to authenticated users through the API.</li>
            <li>· Gemini and Mongo credentials stay in server-side environment variables.</li>
          </ul>
        </div>
      </div>
    </div>
  );
};

export default Settings;
