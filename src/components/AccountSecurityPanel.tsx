import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

function formatSessionTime(raw?: string | null): string {
  if (!raw) return 'Unavailable';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(d);
}

export function AccountSecurityPanel() {
  const {
    firebaseUser,
    profile,
    syncing,
    updateAccountProfile,
    switchGoogleAccount,
    changeAccountEmail,
    changeAccountPassword,
    sendVerificationEmail,
  } = useAuth();

  // Profile form state
  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [role, setRole] = useState(profile?.role ?? 'Pharmacist');
  const [pharmacyName, setPharmacyName] = useState(profile?.pharmacyName ?? 'Central Dispensary');
  const [licenseNumber, setLicenseNumber] = useState(profile?.licenseNumber ?? '');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  // Email / Gmail change state
  const [newEmail, setNewEmail] = useState('');
  const [emailCurrentPassword, setEmailCurrentPassword] = useState('');
  const [emailSaving, setEmailSaving] = useState(false);
  const [emailMsg, setEmailMsg] = useState<string | null>(null);
  const [emailErr, setEmailErr] = useState<string | null>(null);

  // Password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<string | null>(null);
  const [passwordErr, setPasswordErr] = useState<string | null>(null);

  // Google account switch & verification state
  const [sessionMsg, setSessionMsg] = useState<string | null>(null);
  const [sessionErr, setSessionErr] = useState<string | null>(null);
  const [switchingGoogle, setSwitchingGoogle] = useState(false);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName);
      setRole(profile.role);
      setPharmacyName(profile.pharmacyName);
      setLicenseNumber(profile.licenseNumber);
    }
  }, [profile]);

  const providers = firebaseUser?.providerData.map((p) => p.providerId) ?? [];
  const hasPasswordProvider = providers.includes('password') || Boolean(profile?.hasPassword);
  const hasGoogleProvider = providers.includes('google.com');

  const providerLabel = [
    hasGoogleProvider ? 'Google Account (Gmail)' : null,
    hasPasswordProvider ? 'Email & Password' : null,
  ]
    .filter(Boolean)
    .join(' · ') || 'Database Session';

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileErr(null);
    setProfileMsg(null);
    setProfileSaving(true);
    try {
      await updateAccountProfile({
        displayName,
        role: profile?.isAdmin ? 'Admin' : role,
        pharmacyName,
        licenseNumber,
      });
      setProfileMsg('Profile details synchronized with database.');
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleSwitchGoogle = async () => {
    setSessionErr(null);
    setSessionMsg(null);
    setSwitchingGoogle(true);
    try {
      const updated = await switchGoogleAccount();
      setSessionMsg(`Switched active session to ${updated.email}.`);
    } catch (err) {
      setSessionErr(err instanceof Error ? err.message : 'Failed to switch Google account.');
    } finally {
      setSwitchingGoogle(false);
    }
  };

  const handleSendVerification = async () => {
    setSessionErr(null);
    setSessionMsg(null);
    try {
      const msg = await sendVerificationEmail();
      setSessionMsg(msg);
    } catch (err) {
      setSessionErr(err instanceof Error ? err.message : 'Unable to send verification email.');
    }
  };

  const handleEmailUpdate = async (e: FormEvent) => {
    e.preventDefault();
    setEmailErr(null);
    setEmailMsg(null);
    setEmailSaving(true);
    try {
      const msg = await changeAccountEmail(newEmail, emailCurrentPassword || undefined);
      setEmailMsg(msg);
      setNewEmail('');
      setEmailCurrentPassword('');
    } catch (err) {
      setEmailErr(err instanceof Error ? err.message : 'Failed to update email address.');
    } finally {
      setEmailSaving(false);
    }
  };

  const handlePasswordUpdate = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordErr(null);
    setPasswordMsg(null);

    if (newPassword.length < 6) {
      setPasswordErr('New password must be at least 6 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordErr('New password and confirmation do not match.');
      return;
    }

    setPasswordSaving(true);
    try {
      const msg = await changeAccountPassword(newPassword, currentPassword || undefined);
      setPasswordMsg(msg);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPasswordErr(err instanceof Error ? err.message : 'Failed to update password.');
    } finally {
      setPasswordSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* 1. Active Session & Identity Information */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Active Session &amp; Account Information
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Live authentication metadata, connected Gmail identity, and role permissions
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {firebaseUser && !firebaseUser.emailVerified && (
              <button
                type="button"
                onClick={handleSendVerification}
                className="px-3 py-2 rounded-lg border border-amber-300 bg-amber-50 text-xs font-medium text-amber-800 hover:bg-amber-100 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Verify Email Address
              </button>
            )}
            <button
              type="button"
              onClick={handleSwitchGoogle}
              disabled={switchingGoogle || syncing}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {switchingGoogle ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-700" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5 text-teal-700" />
              )}
              <span>Switch Gmail / Google Account</span>
            </button>
          </div>
        </div>

        {sessionErr && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            {sessionErr}
          </div>
        )}
        {sessionMsg && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{sessionMsg}</span>
          </div>
        )}

        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-4 pt-2 border-t border-slate-200 text-xs">
          <div>
            <dt className="text-slate-500">Connected Email / Gmail</dt>
            <dd className="font-medium text-slate-900 mt-0.5 break-all">
              {firebaseUser?.email ?? profile?.email}
            </dd>
            <dd className="text-[11px] mt-0.5">
              {firebaseUser ? (
                firebaseUser.emailVerified ? (
                  <span className="text-emerald-700 font-medium">Verified Identity</span>
                ) : (
                  <span className="text-amber-700 font-medium">Pending Email Verification</span>
                )
              ) : (
                <span className="text-emerald-700 font-medium">Database Password Session</span>
              )}
            </dd>
          </div>

          <div>
            <dt className="text-slate-500">Auth Provider</dt>
            <dd className="font-medium text-slate-900 mt-0.5">{providerLabel}</dd>
            <dd className="font-mono text-[11px] text-slate-500 mt-0.5 truncate">
              UID: {profile?.uid ?? firebaseUser?.uid}
            </dd>
          </div>

          <div>
            <dt className="text-slate-500">Role &amp; Seller Privileges</dt>
            <dd className="font-medium text-slate-900 mt-0.5">
              {profile?.isAdmin ? 'Administrator' : profile?.role}
              <span className="text-slate-400 mx-1.5">·</span>
              <span
                className={
                  profile?.accountStatus === 'active' ? 'text-emerald-700' : 'text-rose-700'
                }
              >
                {profile?.accountStatus === 'active' ? 'Active' : 'Suspended'}
              </span>
            </dd>
            <dd className="text-[11px] text-slate-500 mt-0.5">
              Seller Listing: <span className="capitalize">{profile?.sellerStatus}</span> · Quota{' '}
              <span className="font-mono">{profile?.maxSkuQuota}</span> SKUs
            </dd>
          </div>

          <div>
            <dt className="text-slate-500">Last Sign-In Time</dt>
            <dd className="font-mono text-slate-800 mt-0.5">
              {formatSessionTime(firebaseUser?.metadata.lastSignInTime ?? profile?.lastActiveAt)}
            </dd>
          </div>

          <div>
            <dt className="text-slate-500">Account Created</dt>
            <dd className="font-mono text-slate-800 mt-0.5">
              {formatSessionTime(firebaseUser?.metadata.creationTime ?? profile?.createdAt)}
            </dd>
          </div>

          <div>
            <dt className="text-slate-500">Last Database Sync</dt>
            <dd className="font-mono text-slate-800 mt-0.5">
              {formatSessionTime(profile?.lastActiveAt ?? profile?.updatedAt)}
            </dd>
          </div>
        </dl>
      </section>

      {/* 2. Pharmacist / Seller Profile Details */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Dispensary &amp; Seller Profile
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Synchronized across your authentication session and audit ledger
            </p>
          </div>
          <ShieldCheck className="w-5 h-5 text-teal-700 shrink-0" />
        </div>

        {profileErr && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            {profileErr}
          </div>
        )}
        {profileMsg && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{profileMsg}</span>
          </div>
        )}

        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Display Name</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Account Role
              </label>
              {profile?.isAdmin ? (
                <input
                  type="text"
                  disabled
                  value="Admin (Managed by Admin Panel)"
                  className="w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-sm text-slate-600"
                />
              ) : (
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                >
                  <option value="Pharmacist">Pharmacist</option>
                  <option value="Lead Pharmacist">Lead Pharmacist</option>
                  <option value="Pharmacy Technician">Pharmacy Technician</option>
                  <option value="Inventory Auditor">Inventory Auditor</option>
                  <option value="Seller">Seller</option>
                </select>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Dispensary / Seller Storefront
              </label>
              <input
                type="text"
                required
                value={pharmacyName}
                onChange={(e) => setPharmacyName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Pharmacist / Seller License #
              </label>
              <input
                type="text"
                value={licenseNumber}
                onChange={(e) => setLicenseNumber(e.target.value)}
                placeholder="RPH-44902"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={profileSaving}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-700 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
            >
              {profileSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Save Profile Changes</span>
            </button>
          </div>
        </form>
      </section>

      {/* 3. Email (Gmail) & Password Security */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Mail className="w-4 h-4 text-teal-700 shrink-0" />
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Change Email / Gmail Address
              </h3>
              <p className="text-[11px] text-slate-500">
                Sends a confirmation link to your new email before switching
              </p>
            </div>
          </div>

          {emailErr && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {emailErr}
            </div>
          )}
          {emailMsg && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              {emailMsg}
            </div>
          )}

          <form onSubmit={handleEmailUpdate} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                New Email / Gmail Address
              </label>
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="new.pharmacist@gmail.com"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>

            {hasPasswordProvider && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Current Password (for verification)
                </label>
                <input
                  type="password"
                  value={emailCurrentPassword}
                  onChange={(e) => setEmailCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={emailSaving}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
            >
              {emailSaving && <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-700" />}
              <span>Send Email Change Verification</span>
            </button>
          </form>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <KeyRound className="w-4 h-4 text-teal-700 shrink-0" />
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  {hasPasswordProvider ? 'Change Account Password' : 'Set Account Password'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {hasPasswordProvider
                    ? 'Update your sign-in password securely'
                    : 'Add password access alongside your Google session'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowPasswords((v) => !v)}
              aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}
              className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              {showPasswords ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {passwordErr && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {passwordErr}
            </div>
          )}
          {passwordMsg && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              {passwordMsg}
            </div>
          )}

          <form onSubmit={handlePasswordUpdate} className="space-y-3.5">
            {hasPasswordProvider && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Current Password
                </label>
                <input
                  type={showPasswords ? 'text' : 'password'}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">New Password</label>
              <input
                type={showPasswords ? 'text' : 'password'}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Confirm New Password
              </label>
              <input
                type={showPasswords ? 'text' : 'password'}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={passwordSaving}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-teal-700 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
            >
              {passwordSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{hasPasswordProvider ? 'Update Password' : 'Save New Password'}</span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
