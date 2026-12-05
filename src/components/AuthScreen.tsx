import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { firebaseProjectId } from '../lib/firebase.ts';
import { ProductImage } from './ProductImage.tsx';

export function AuthScreen() {
  const {
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    syncing,
    authError,
    clearAuthError,
  } = useAuth();

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [pharmacyName, setPharmacyName] = useState('Central Dispensary');
  const [role, setRole] = useState('Pharmacist');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const activeError = localError || authError;
  const isEmailDisabledError = activeError === 'EMAIL_PASSWORD_DISABLED';

  const switchMode = (nextMode: 'signin' | 'signup') => {
    setMode(nextMode);
    setLocalError(null);
    setSuccessMessage(null);
    clearAuthError();
  };

  const handleGoogleSignIn = async () => {
    setLocalError(null);
    setSuccessMessage(null);
    clearAuthError();
    setSubmitting(true);
    try {
      if (mode === 'signup') {
        await signInWithGoogle({ requireExplicitSignIn: true });
        setMode('signin');
        setSuccessMessage('Google account registered and synced. Please click Continue with Google Account to sign in.');
      } else {
        await signInWithGoogle();
      }
    } catch {
      // Error surfaced through authError in context
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSuccessMessage(null);
    clearAuthError();

    if (!email.trim() || !password) {
      setLocalError('Please provide both your email address and password.');
      return;
    }

    if (mode === 'signup') {
      if (!displayName.trim()) {
        setLocalError('Please enter your full name for the pharmacist audit log.');
        return;
      }
      if (password.length < 6) {
        setLocalError('Password must be at least 6 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Passwords do not match. Please verify both fields.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'signin') {
        await signInWithEmail(email, password);
      } else {
        const result = await signUpWithEmail({
          email,
          password,
          displayName,
          pharmacyName,
          role,
          licenseNumber,
        });
        setEmail(result.email);
        setPassword('');
        setConfirmPassword('');
        setMode('signin');
        setSuccessMessage('Account created and synced. Please sign in with your email and password.');
      }
    } catch {
      // Context handles authError
    } finally {
      setSubmitting(false);
    }
  };

  const busy = submitting || syncing;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="border-b border-slate-200 bg-white px-6 lg:px-10 py-4 flex items-center justify-between gap-8">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          RxVault
        </span>
        <span className="text-xs text-slate-500 hidden sm:inline whitespace-nowrap">
          Clinical Pharmacy Inventory · Packaging Verification · Stock Ledger
        </span>
      </header>

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-6 lg:px-10 py-10 lg:py-14 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
        <section className="lg:col-span-6 flex flex-col justify-between bg-white border border-slate-200 rounded-xl p-8">
          <div>
            <p className="text-xs font-medium text-teal-700 mb-3">
              Dispensary Control &amp; Label Verification
            </p>
            <h1 className="font-display text-3xl lg:text-4xl font-semibold tracking-tight text-slate-900 [text-wrap:balance] mb-4">
              Verified medication inventory with clear packaging inspection.
            </h1>
            <p className="text-sm lg:text-base text-slate-600 leading-relaxed max-w-xl mb-8">
              Manage lot numbers, cold-chain stock levels, and high-resolution prescription label
              photos in one synchronized workspace. Accounts sync atomically at sign-in so stock
              adjustments and audit logs stay consistent across every terminal.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
              <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
                <ProductImage
                  src="/src/assets/images/med_amoxicillin_pack_1796442076251.jpg"
                  alt="Amoxicillin 500mg prescription carton and blister pack"
                  title="Amoxicillin 500mg"
                  subtitle="NDC 0093-3109-05"
                  className="aspect-[4/3] w-full"
                />
                <div className="p-3 bg-white border-t border-slate-200">
                  <p className="text-xs font-semibold text-slate-900 truncate">
                    Amoxicillin 500mg Capsules
                  </p>
                  <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                    NDC 0093-3109-05 · Lot AMX-L23049
                  </p>
                </div>
              </div>

              <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
                <ProductImage
                  src="/src/assets/images/med_insulin_glargine_1796442077195.jpg"
                  alt="Insulin Glargine 100U/mL pre-filled pen and cold-chain carton"
                  title="Insulin Glargine"
                  subtitle="NDC 0024-5861-05"
                  className="aspect-[4/3] w-full"
                />
                <div className="p-3 bg-white border-t border-slate-200">
                  <p className="text-xs font-semibold text-slate-900 truncate">
                    Insulin Glargine 100U/mL
                  </p>
                  <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                    Cold Chain 2-8°C · NDC 0024-5861-05
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-5 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-slate-600">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
              <span>Atomic account sync with zero registration lag</span>
            </div>
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
              <span>Zoomable label &amp; packaging photo storage</span>
            </div>
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
              <span>Real-time stock movement audit ledger</span>
            </div>
          </div>
        </section>

        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-8 flex flex-col justify-center">
          <div className="max-w-md w-full mx-auto">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="font-display text-2xl font-semibold text-slate-900">
                  {mode === 'signin' ? 'Pharmacist Sign In' : 'Create Pharmacy Account'}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {mode === 'signin'
                    ? 'Access live formulary inventory and label verification'
                    : 'Register and immediately sync your pharmacist credentials'}
                </p>
              </div>
              <ShieldCheck className="w-6 h-6 text-teal-700 shrink-0" />
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg mb-6">
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className={`py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  mode === 'signin'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className={`py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  mode === 'signup'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Create Account
              </button>
            </div>

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={busy}
              className="w-full flex items-center justify-center gap-3 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 transition-colors disabled:opacity-60 cursor-pointer"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>
                {mode === 'signin'
                  ? 'Continue with Google Account'
                  : 'Instant Sign Up with Google'}
              </span>
            </button>

            <div className="relative my-6">
              <div className="absolute inset-0 flex items-center" aria-hidden="true">
                <div className="w-full border-t border-slate-200" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="bg-white px-3 text-slate-500">or use pharmacy email</span>
              </div>
            </div>

            {successMessage && (
              <div
                role="status"
                className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs text-emerald-800 flex items-start gap-2.5"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>{successMessage}</span>
              </div>
            )}

            {activeError && (
              <div
                role="alert"
                className="mb-5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-800 flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                {isEmailDisabledError ? (
                  <div className="space-y-1.5">
                    <p className="font-semibold">
                      Email/Password sign-in is not yet enabled in this Firebase project.
                    </p>
                    <p>
                      You can sign in immediately using <strong>Continue with Google</strong>{' '}
                      above, or enable the Email/Password provider in Firebase Authentication:
                    </p>
                    <a
                      href={`https://console.firebase.google.com/project/${firebaseProjectId}/authentication/providers`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-teal-800 underline hover:text-teal-900"
                    >
                      <span>Open Firebase Sign-In Providers</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                ) : (
                  <span>{activeError}</span>
                )}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'signup' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label
                        htmlFor="auth-name"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Full Name
                      </label>
                      <input
                        id="auth-name"
                        type="text"
                        required
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Dr. Elena Vance"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="auth-role"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Clinical Role
                      </label>
                      <select
                        id="auth-role"
                        value={role}
                        onChange={(e) => setRole(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                      >
                        <option value="Pharmacist">Pharmacist</option>
                        <option value="Lead Pharmacist">Lead Pharmacist</option>
                        <option value="Pharmacy Technician">Pharmacy Technician</option>
                        <option value="Inventory Auditor">Inventory Auditor</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label
                        htmlFor="auth-pharmacy"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Dispensary / Branch
                      </label>
                      <input
                        id="auth-pharmacy"
                        type="text"
                        value={pharmacyName}
                        onChange={(e) => setPharmacyName(e.target.value)}
                        placeholder="Central Dispensary"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="auth-license"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        License # (Optional)
                      </label>
                      <input
                        id="auth-license"
                        type="text"
                        value={licenseNumber}
                        onChange={(e) => setLicenseNumber(e.target.value)}
                        placeholder="RPH-44902"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                      />
                    </div>
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Work Email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="pharmacist@rxvault.org"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {mode === 'signup' && (
                <div>
                  <label
                    htmlFor="auth-confirm-password"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Confirm Password
                  </label>
                  <input
                    id="auth-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full flex items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 transition-colors disabled:opacity-60 cursor-pointer"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {busy
                    ? syncing
                      ? 'Syncing account...'
                      : 'Authenticating...'
                    : mode === 'signin'
                      ? 'Sign In to Dispensary'
                      : 'Create Account & Sync'}
                </span>
              </button>
            </form>
          </div>
        </section>
      </main>
    </div>
  );
}
