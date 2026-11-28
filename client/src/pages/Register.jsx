import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { AlertCircle, UserPlus } from 'lucide-react';
import AuthLayout from '../components/AuthLayout.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { Spinner } from '../components/States.jsx';

const Register = () => {
  const { register: registerUser } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [details, setDetails] = useState([]);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    defaultValues: { name: '', email: '', password: '', confirmPassword: '' },
  });

  const onSubmit = async ({ name, email, password }) => {
    setError('');
    setDetails([]);
    try {
      const user = await registerUser({ name, email, password });
      toast.success(
        user.role === 'admin'
          ? 'Account created. You are the first user, so you have administrator access.'
          : 'Account created. Welcome to InvoiceGuard.'
      );
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err.message);
      setDetails(err.details || []);
    }
  };

  return (
    <AuthLayout
      title="Create your account"
      subtitle="New accounts are created with the Clerk role. An administrator can promote you later."
      footer={
        <>
          Already registered?{' '}
          <Link to="/login" className="font-semibold text-navy-800 hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {error && (
          <div className="alert alert-error py-2 text-sm" role="alert">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <div>
              <p>{error}</p>
              {details.length > 0 && (
                <ul className="mt-1 list-inside list-disc text-xs">
                  {details.map((detail) => (
                    <li key={`${detail.field}-${detail.message}`}>
                      {detail.field}: {detail.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        <div>
          <label htmlFor="name" className="field-label">
            Full name
          </label>
          <input
            id="name"
            className="field-input"
            placeholder="Ayesha Khan"
            autoComplete="name"
            {...register('name', {
              required: 'Name is required',
              minLength: { value: 2, message: 'Name must be at least 2 characters' },
            })}
          />
          {errors.name && <p className="mt-1 text-xs text-error">{errors.name.message}</p>}
        </div>

        <div>
          <label htmlFor="email" className="field-label">
            Work email
          </label>
          <input
            id="email"
            type="email"
            className="field-input"
            placeholder="you@company.com"
            autoComplete="email"
            {...register('email', {
              required: 'Email is required',
              pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Enter a valid email address' },
            })}
          />
          {errors.email && <p className="mt-1 text-xs text-error">{errors.email.message}</p>}
        </div>

        <div>
          <label htmlFor="password" className="field-label">
            Password
          </label>
          <input
            id="password"
            type="password"
            className="field-input"
            autoComplete="new-password"
            placeholder="At least 8 characters, letters and numbers"
            {...register('password', {
              required: 'Password is required',
              minLength: { value: 8, message: 'Password must be at least 8 characters' },
              validate: {
                hasLetter: (value) => /[A-Za-z]/.test(value) || 'Include at least one letter',
                hasNumber: (value) => /[0-9]/.test(value) || 'Include at least one number',
              },
            })}
          />
          {errors.password && <p className="mt-1 text-xs text-error">{errors.password.message}</p>}
        </div>

        <div>
          <label htmlFor="confirmPassword" className="field-label">
            Confirm password
          </label>
          <input
            id="confirmPassword"
            type="password"
            className="field-input"
            autoComplete="new-password"
            {...register('confirmPassword', {
              required: 'Confirm your password',
              validate: (value) => value === watch('password') || 'Passwords do not match',
            })}
          />
          {errors.confirmPassword && (
            <p className="mt-1 text-xs text-error">{errors.confirmPassword.message}</p>
          )}
        </div>

        <button type="submit" className="btn btn-primary w-full" disabled={isSubmitting}>
          {isSubmitting ? <Spinner className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
          {isSubmitting ? 'Creating account…' : 'Create account'}
        </button>
      </form>
    </AuthLayout>
  );
};

export default Register;
