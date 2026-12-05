import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { firebaseProjectId } from '../lib/firebase.ts';

type AuthMode = 'signin' | 'signup' | 'changepass';

export function AuthScreen() {
  const {
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    changePasswordWithCurrent,
    resetPassword,
    syncing,
    authError,
    clearAuthError,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [pharmacyName, setPharmacyName] = useState('Central Dispensary');
  const [role, setRole] = useState('Seller');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);

  const activeError = localError || authError;
  const isEmailDisabledError = activeError === 'EMAIL_PASSWORD_DISABLED';
  const isUnauthorizedDomainError = activeError === 'UNAUTHORIZED_DOMAIN';
  const currentHost =
    typeof window !== 'undefined' ? window.location.hostname : 'this domain';

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setLocalError(null);
    setSuccessMessage(null);
    clearAuthError();
    if (nextMode !== 'changepass') {
      setCurrentPassword('');
    }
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
        setSuccessMessage(
          'Google account registered and saved in database. Please click Continue with Google to sign in.'
        );
      } else {
        await signInWithGoogle();
      }
    } catch {
      // Error surfaced through authError in context
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    setLocalError(null);
    setSuccessMessage(null);
    clearAuthError();
    setSendingReset(true);
    try {
      const msg = await resetPassword(email);
      setSuccessMessage(msg);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to send password reset email.');
    } finally {
      setSendingReset(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSuccessMessage(null);
    clearAuthError();

    if (!email.trim()) {
      setLocalError('Please enter your email address.');
      return;
    }

    if (mode === 'changepass') {
      if (!currentPassword) {
        setLocalError('Please enter your current password.');
        return;
      }
      if (password.length < 6) {
        setLocalError('New password must be at least 6 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('New password and confirmation do not match.');
        return;
      }

      setSubmitting(true);
      try {
        const msg = await changePasswordWithCurrent({
          email,
          currentPassword,
          newPassword: password,
        });
        setCurrentPassword('');
        setPassword('');
        setConfirmPassword('');
        setMode('signin');
        setSuccessMessage(msg);
      } catch (err) {
        setLocalError(err instanceof Error ? err.message : 'Unable to change password.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!password) {
      setLocalError('Please enter your password.');
      return;
    }

    if (mode === 'signup') {
      if (!displayName.trim()) {
        setLocalError('Please enter your full name for the pharmacy account.');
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
        setSuccessMessage(
          'Account created and recorded in database. Please sign in with your email and password.'
        );
      }
    } catch {
      // Context handles authError
    } finally {
      setSubmitting(false);
    }
  };

  const busy = submitting || syncing;

  return (
    <div className="min-h-screen bg-[#E2ECFE] text-slate-900 flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-[1040px] bg-white rounded-3xl shadow-xl shadow-blue-950/10 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left Form Column */}
        <section className="lg:col-span-6 p-7 sm:p-10 lg:p-12 flex flex-col justify-center bg-white">
          <div className="max-w-md w-full mx-auto">
            <div className="flex items-center justify-between gap-3 mb-6">
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                {mode === 'signin'
                  ? 'Login'
                  : mode === 'signup'
                    ? 'Sign Up'
                    : 'Change Password'}
              </h1>

              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'signin'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Login
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'signup'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Sign Up
                </button>
              </div>
            </div>

            <div className="mb-6">
              <p className="text-sm font-semibold text-slate-800">
                Welcome to RxVault Pharmacy Platform
              </p>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                {mode === 'signin'
                  ? 'Sign in to access Admin Inventory & Label Verification or Seller Counter POS.'
                  : mode === 'signup'
                    ? 'Create your staff or seller account to save your profile in the database, then log in.'
                    : 'Verify your current password to update your login password in the database.'}
              </p>
            </div>

            {successMessage && (
              <div
                role="status"
                className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 flex items-start gap-2.5"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>{successMessage}</span>
              </div>
            )}

            {activeError && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                {isUnauthorizedDomainError ? (
                  <div className="space-y-1.5">
                    <p className="font-semibold">
                      Google Sign-In needs this domain authorized in Firebase ({currentHost}).
                    </p>
                    <p>
                      You can sign up and log in with <strong>Email &amp; Password</strong> right
                      here immediately, or add <span className="font-mono">{currentHost}</span> in
                      Firebase Authentication Settings:
                    </p>
                    <a
                      href={`https://console.firebase.google.com/project/${firebaseProjectId}/authentication/settings`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-blue-700 underline hover:text-blue-800"
                    >
                      <span>Open Firebase Authorized Domains</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                ) : isEmailDisabledError ? (
                  <div className="space-y-1.5">
                    <p className="font-semibold">
                      Email/Password sign-in is not yet enabled in this Firebase project.
                    </p>
                    <p>
                      Use <strong>Continue with Google</strong> below, or enable Email/Password in
                      Firebase Authentication:
                    </p>
                    <a
                      href={`https://console.firebase.google.com/project/${firebaseProjectId}/authentication/providers`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-blue-700 underline hover:text-blue-800"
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

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === 'signup' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="auth-name"
                        type="text"
                        required
                        aria-label="Full Name"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Full name"
                        className="w-full rounded-xl border border-slate-200 pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                      />
                    </div>
                    <select
                      id="auth-role"
                      aria-label="Account Role"
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                    >
                      <option value="Seller">Seller</option>
                      <option value="Pharmacist">Pharmacist</option>
                      <option value="Lead Pharmacist">Lead Pharmacist</option>
                      <option value="Pharmacy Technician">Pharmacy Technician</option>
                      <option value="Inventory Auditor">Inventory Auditor</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      id="auth-pharmacy"
                      type="text"
                      aria-label="Storefront or Branch"
                      value={pharmacyName}
                      onChange={(e) => setPharmacyName(e.target.value)}
                      placeholder="Branch / Storefront"
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                    />
                    <input
                      id="auth-license"
                      type="text"
                      aria-label="License Number"
                      value={licenseNumber}
                      onChange={(e) => setLicenseNumber(e.target.value)}
                      placeholder="License # (optional)"
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                    />
                  </div>
                </>
              )}

              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  aria-label="Email address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email address"
                  className="w-full rounded-xl border border-slate-200 pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                />
              </div>

              {mode === 'changepass' && (
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-current-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    aria-label="Current Password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Current password"
                    className="w-full rounded-xl border border-slate-200 pl-10 pr-10 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              )}

              <div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                    aria-label={mode === 'changepass' ? 'New Password' : 'Password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === 'changepass'
                        ? 'New password (min 6 chars)'
                        : mode === 'signup'
                          ? 'Password (min 6 chars)'
                          : 'Password'
                    }
                    className="w-full rounded-xl border border-slate-200 pl-10 pr-10 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {mode === 'signin' && (
                  <div className="flex items-center justify-between mt-1.5">
                    <button
                      type="button"
                      onClick={() => switchMode('changepass')}
                      className="text-xs font-medium text-slate-600 hover:text-blue-600 cursor-pointer"
                    >
                      Change password
                    </button>
                    <button
                      type="button"
                      onClick={handleForgotPassword}
                      disabled={sendingReset}
                      className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer disabled:opacity-50"
                    >
                      {sendingReset ? 'Sending reset...' : 'Forgot?'}
                    </button>
                  </div>
                )}
              </div>

              {(mode === 'signup' || mode === 'changepass') && (
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    aria-label="Confirm Password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder={
                      mode === 'changepass' ? 'Confirm new password' : 'Confirm password'
                    }
                    className="w-full rounded-xl border border-slate-200 pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 transition-colors disabled:opacity-60 cursor-pointer"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {busy
                    ? syncing
                      ? 'Syncing database...'
                      : 'Authenticating...'
                    : mode === 'signin'
                      ? 'Login'
                      : mode === 'signup'
                        ? 'Create Account'
                        : 'Update Password'}
                </span>
              </button>
            </form>

            {mode === 'changepass' ? (
              <div className="mt-4 flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  disabled={sendingReset}
                  className="font-medium text-blue-600 hover:text-blue-700 cursor-pointer disabled:opacity-50"
                >
                  {sendingReset ? 'Sending reset link...' : 'Forgot / Google password reset email'}
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
                >
                  Back to Login
                </button>
              </div>
            ) : (
              <>
                <div className="relative my-5">
                  <div className="absolute inset-0 flex items-center" aria-hidden="true">
                    <div className="w-full border-t border-slate-200" />
                  </div>
                  <div className="relative flex justify-center text-xs">
                    <span className="bg-white px-3 text-slate-400">or</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={busy}
                  className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 transition-colors disabled:opacity-60 cursor-pointer"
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
                    {mode === 'signin' ? 'Continue with Google' : 'Sign Up with Google'}
                  </span>
                </button>

                <p className="text-xs text-slate-500 mt-6">
                  {mode === 'signin' ? (
                    <>
                      Need a staff account?{' '}
                      <button
                        type="button"
                        onClick={() => switchMode('signup')}
                        className="font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                      >
                        Sign Up
                      </button>
                    </>
                  ) : (
                    <>
                      Already have an account?{' '}
                      <button
                        type="button"
                        onClick={() => switchMode('signin')}
                        className="font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                      >
                        Login
                      </button>
                    </>
                  )}
                </p>
              </>
            )}
          </div>
        </section>

        {/* Right Illustrated Pharmacy Counter Column with Curved S-Wave */}
        <section
          aria-hidden="true"
          className="lg:col-span-6 relative bg-[#EBF2FF] hidden lg:flex items-center justify-center overflow-hidden min-h-[540px]"
        >
          <svg
            viewBox="0 0 540 560"
            className="w-full h-full object-cover"
            preserveAspectRatio="xMidYMid slice"
          >
            <defs>
              <linearGradient id="counterGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#3B82F6" />
                <stop offset="100%" stopColor="#1D4ED8" />
              </linearGradient>
              <linearGradient id="shelfTint" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#F5F8FF" />
                <stop offset="100%" stopColor="#DCE8FE" />
              </linearGradient>
            </defs>

            {/* Right panel backdrop */}
            <rect x="0" y="0" width="540" height="560" fill="url(#shelfTint)" />

            {/* Curved left white S-wave + subtle periwinkle accent ribbon */}
            <path
              d="M0,0 L76,0 C40,145 -10,275 110,415 C165,480 225,525 275,560 L0,560 Z"
              fill="#B4CEFD"
            />
            <path
              d="M0,0 L56,0 C20,145 -22,275 95,415 C150,480 205,525 250,560 L0,560 Z"
              fill="#FFFFFF"
            />

            {/* Pharmacy Shelves */}
            <g stroke="#CBD9F8" strokeWidth="2" fill="none">
              <line x1="110" y1="88" x2="500" y2="88" />
              <line x1="110" y1="168" x2="500" y2="168" />
              <line x1="110" y1="248" x2="500" y2="248" />
            </g>

            {/* Shelf Medication Bottles & Cartons */}
            <g>
              <rect x="135" y="48" width="22" height="38" rx="4" fill="#FFFFFF" stroke="#B6CCFA" />
              <rect x="141" y="56" width="10" height="14" rx="2" fill="#DBEAFE" />
              <rect x="172" y="54" width="32" height="32" rx="4" fill="#FFFFFF" stroke="#B6CCFA" />
              <rect x="224" y="42" width="26" height="44" rx="5" fill="#DCE8FE" />
              <rect x="268" y="50" width="38" height="36" rx="4" fill="#FFFFFF" stroke="#B6CCFA" />
              <rect x="330" y="38" width="24" height="48" rx="4" fill="#93C5FD" opacity="0.55" />
              <rect x="374" y="46" width="34" height="40" rx="5" fill="#FFFFFF" stroke="#B6CCFA" />
              <rect x="424" y="52" width="28" height="34" rx="4" fill="#DBEAFE" />

              {/* Middle shelf */}
              <rect x="142" y="128" width="28" height="38" rx="4" fill="#FFFFFF" stroke="#B6CCFA" />
              <rect x="184" y="134" width="22" height="32" rx="4" fill="#93C5FD" opacity="0.55" />
              <rect x="242" y="120" width="38" height="46" rx="5" fill="#60A5FA" opacity="0.5" />
              <rect x="304" y="130" width="44" height="36" rx="5" fill="#FFFFFF" stroke="#B6CCFA" />
              <rect x="415" y="122" width="26" height="44" rx="4" fill="#DBEAFE" />
              <rect x="452" y="132" width="28" height="34" rx="4" fill="#FFFFFF" stroke="#B6CCFA" />

              {/* Lower shelf */}
              <rect x="130" y="210" width="28" height="36" rx="4" fill="#93C5FD" opacity="0.45" />
              <rect x="226" y="206" width="22" height="40" rx="4" fill="#60A5FA" opacity="0.65" />
              <rect x="404" y="208" width="42" height="38" rx="5" fill="#FFFFFF" stroke="#B6CCFA" />
              <rect x="458" y="214" width="22" height="32" rx="4" fill="#93C5FD" opacity="0.55" />
            </g>

            {/* Pharmacist behind counter */}
            <g>
              <path
                d="M322,126 C322,86 382,82 396,118 C416,125 424,155 415,184 C405,212 375,218 355,215 C325,215 304,195 308,162 C310,142 315,134 322,126 Z"
                fill="#0F172A"
              />
              <ellipse cx="358" cy="146" rx="18" ry="20" fill="#FCD5B5" />
              <g stroke="#1E293B" strokeWidth="1.6" fill="none">
                <circle cx="351" cy="144" r="5.5" />
                <circle cx="366" cy="144" r="5.5" />
                <line x1="356.5" y1="144" x2="360.5" y2="144" />
              </g>
              <path
                d="M353,154 Q358,158 363,154"
                stroke="#B45309"
                strokeWidth="1.5"
                fill="none"
                strokeLinecap="round"
              />
              <path
                d="M312,216 C318,186 340,178 358,178 C378,178 398,188 404,218 L414,312 L302,312 Z"
                fill="#2563EB"
              />
              <path d="M342,178 L374,178 L370,256 L346,256 Z" fill="#FFFFFF" />
              <path
                d="M322,226 L296,262 L322,272"
                stroke="#FCD5B5"
                strokeWidth="12"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </g>

            {/* Pharmacy Desk Counter */}
            <rect x="242" y="302" width="232" height="16" rx="6" fill="#FFFFFF" />
            <path
              d="M250,318 L466,318 L466,482 C466,502 450,518 430,518 L286,518 C266,518 250,502 250,482 Z"
              fill="url(#counterGrad)"
            />
            <g fill="#FFFFFF">
              <rect x="352" y="388" width="12" height="36" rx="3" />
              <rect x="340" y="400" width="36" height="12" rx="3" />
            </g>

            {/* Customer / Staff Member in Striped Blue Shirt */}
            <g>
              <path d="M180,360 L188,488 L226,488 L228,360 Z" fill="#D1D5DB" />
              <path d="M222,360 L234,504 L264,504 L256,360 Z" fill="#E5E7EB" />
              <path
                d="M156,238 C162,212 184,198 206,198 C228,198 248,214 252,240 L258,364 L166,364 Z"
                fill="#2563EB"
              />
              <g stroke="#60A5FA" strokeWidth="3.5" opacity="0.65">
                <line x1="162" y1="242" x2="250" y2="242" />
                <line x1="164" y1="262" x2="252" y2="262" />
                <line x1="165" y1="282" x2="254" y2="282" />
                <line x1="166" y1="302" x2="255" y2="302" />
                <line x1="166" y1="322" x2="256" y2="322" />
              </g>
              <ellipse cx="204" cy="170" rx="16" ry="20" fill="#FCD5B5" />
              <path
                d="M186,166 C186,144 218,136 226,154 C216,158 202,158 192,168 Z"
                fill="#0F172A"
              />
              <circle cx="212" cy="168" r="2" fill="#0F172A" />
              <path
                d="M236,244 L274,264"
                stroke="#FCD5B5"
                strokeWidth="12"
                strokeLinecap="round"
              />
              <rect
                x="258"
                y="222"
                width="36"
                height="48"
                rx="4"
                transform="rotate(-12 276 246)"
                fill="#0F172A"
              />
              <rect
                x="269"
                y="219"
                width="14"
                height="6"
                rx="2"
                transform="rotate(-12 276 246)"
                fill="#94A3B8"
              />
            </g>
          </svg>
        </section>
      </div>
    </div>
  );
}
