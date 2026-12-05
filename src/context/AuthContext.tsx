import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  linkWithCredential,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updatePassword,
  updateProfile,
  verifyBeforeUpdateEmail,
  type User,
} from 'firebase/auth';
import {
  auth,
  getAdminProvisionerAuth,
  googleAuthProvider,
} from '../lib/firebase.ts';
import type { UserProfile } from '../types/pharmacy.ts';

interface SignUpParams {
  email: string;
  password: string;
  displayName: string;
  pharmacyName: string;
  role: string;
  licenseNumber?: string;
}

interface ChangePasswordPublicParams {
  email: string;
  currentPassword: string;
  newPassword: string;
}

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  loading: boolean;
  syncing: boolean;
  authError: string | null;
  clearAuthError: () => void;
  getToken: (forceRefresh?: boolean) => Promise<string>;
  signInWithGoogle: (options?: { requireExplicitSignIn?: boolean }) => Promise<void>;
  switchGoogleAccount: () => Promise<UserProfile>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (params: SignUpParams) => Promise<{ email: string }>;
  updateAccountProfile: (updates: {
    displayName: string;
    pharmacyName: string;
    role: string;
    licenseNumber: string;
  }) => Promise<UserProfile>;
  changeAccountEmail: (newEmail: string, currentPassword?: string) => Promise<string>;
  changeAccountPassword: (newPassword: string, currentPassword?: string) => Promise<string>;
  changePasswordWithCurrent: (params: ChangePasswordPublicParams) => Promise<string>;
  sendVerificationEmail: () => Promise<string>;
  resetPassword: (email: string) => Promise<string>;
  provisionSellerFirebaseAccount: (params: {
    email: string;
    password?: string;
    displayName: string;
  }) => Promise<{ uid: string | null; firebaseCreated: boolean; note?: string }>;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function formatFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please log in instead.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password. If this email was registered with Google, use "Continue with Google" or set a password inside Account & Sync.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before completing authentication.';
    case 'auth/unauthorized-domain':
      return 'UNAUTHORIZED_DOMAIN';
    case 'auth/operation-not-allowed':
      return 'EMAIL_PASSWORD_DISABLED';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Prevents duplicate onAuthStateChanged sync races during explicit Sign-Up / Sign-In
  const explicitAuthFlowRef = useRef(false);
  // Holds server-issued HMAC Bearer token in memory only (never localStorage)
  const serverTokenRef = useRef<string | null>(null);

  const syncUserWithToken = useCallback(
    async (
      token: string,
      metadata?: {
        displayName?: string;
        pharmacyName?: string;
        role?: string;
        licenseNumber?: string;
      }
    ): Promise<UserProfile> => {
      const response = await fetch('/api/auth/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          displayName: metadata?.displayName,
          pharmacyName: metadata?.pharmacyName,
          role: metadata?.role,
          licenseNumber: metadata?.licenseNumber,
        }),
      });

      if (!response.headers.get('content-type')?.includes('application/json')) {
        throw new Error(
          'Authentication service is unavailable. Ensure this website is deployed with its API server.'
        );
      }

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to sync user profile with database.');
      }
      return data.user as UserProfile;
    },
    []
  );

  const syncUserToDatabase = useCallback(
    async (
      user: User,
      metadata?: {
        displayName?: string;
        pharmacyName?: string;
        role?: string;
        licenseNumber?: string;
      },
      forceRefreshToken = false
    ): Promise<UserProfile> => {
      const token = await user.getIdToken(forceRefreshToken);
      return syncUserWithToken(token, {
        displayName: metadata?.displayName ?? user.displayName ?? undefined,
        pharmacyName: metadata?.pharmacyName,
        role: metadata?.role,
        licenseNumber: metadata?.licenseNumber,
      });
    },
    [syncUserWithToken]
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setFirebaseUser(null);
        if (!serverTokenRef.current) {
          setProfile(null);
        }
        setLoading(false);
        return;
      }

      if (explicitAuthFlowRef.current) {
        return;
      }

      setSyncing(true);
      try {
        const syncedProfile = await syncUserToDatabase(user);
        serverTokenRef.current = null;
        setFirebaseUser(user);
        setProfile(syncedProfile);
        setAuthError(null);
      } catch (err) {
        console.error('Session synchronization error:', err);
        setAuthError(err instanceof Error ? err.message : 'Unable to synchronize user session.');
      } finally {
        setSyncing(false);
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [syncUserToDatabase]);

  const getToken = useCallback(async (forceRefresh = false) => {
    if (serverTokenRef.current) {
      return serverTokenRef.current;
    }
    const current = auth.currentUser;
    if (!current) {
      throw new Error('No authenticated user session.');
    }
    return current.getIdToken(forceRefresh);
  }, []);

  const signInWithGoogle = useCallback(
    async (options?: { requireExplicitSignIn?: boolean }) => {
      setAuthError(null);
      explicitAuthFlowRef.current = true;
      setSyncing(true);
      try {
        const cred = await signInWithPopup(auth, googleAuthProvider);
        let syncedProfile: UserProfile;
        try {
          syncedProfile = await syncUserToDatabase(cred.user, {
            displayName: cred.user.displayName ?? undefined,
          });
        } catch (syncErr) {
          await firebaseSignOut(auth).catch(() => {});
          serverTokenRef.current = null;
          setFirebaseUser(null);
          setProfile(null);
          throw syncErr;
        }
        if (options?.requireExplicitSignIn) {
          await firebaseSignOut(auth);
          serverTokenRef.current = null;
          setFirebaseUser(null);
          setProfile(null);
        } else {
          serverTokenRef.current = null;
          setFirebaseUser(cred.user);
          setProfile(syncedProfile);
        }
      } catch (err) {
        const message = formatFirebaseAuthError(err);
        setAuthError(message);
        throw new Error(message);
      } finally {
        explicitAuthFlowRef.current = false;
        setSyncing(false);
        setLoading(false);
      }
    },
    [syncUserToDatabase]
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      setAuthError(null);
      explicitAuthFlowRef.current = true;
      setSyncing(true);
      try {
        const cleanEmail = email.trim();
        // 1. Verify against PostgreSQL database password hash first (works across all domains)
        const loginRes = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanEmail, password }),
        });
        if (!loginRes.headers.get('content-type')?.includes('application/json')) {
          throw new Error(
            'Authentication service is unavailable. Ensure this website is deployed with its API server.'
          );
        }
        const loginData = await loginRes.json().catch(() => ({}));

        if (loginRes.ok && loginData.token && loginData.user) {
          serverTokenRef.current = loginData.token as string;
          setProfile(loginData.user as UserProfile);
          setFirebaseUser(null);

          // Best-effort sync of Firebase client session in background without failing server login
          signInWithEmailAndPassword(auth, cleanEmail, password)
            .then((cred) => {
              setFirebaseUser(cred.user);
            })
            .catch(() => {});
          return;
        }

        // 2. If server returned INVALID_PASSWORD or 403 suspended, surface immediately
        if (loginRes.status === 403 || loginData.code === 'INVALID_PASSWORD') {
          throw new Error(
            loginData.error || 'Incorrect email or password. Please verify your credentials.'
          );
        }

        // 3. Fallback to Firebase Email/Password auth for legacy Firebase-only accounts
        try {
          const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
          let syncedProfile: UserProfile;
          try {
            syncedProfile = await syncUserToDatabase(cred.user);
            // Also persist password hash in PostgreSQL so future server logins are instant
            const fbToken = await cred.user.getIdToken();
            await fetch('/api/auth/change-password', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${fbToken}`,
              },
              body: JSON.stringify({ newPassword: password }),
            }).catch(() => {});
          } catch (syncErr) {
            await firebaseSignOut(auth).catch(() => {});
            serverTokenRef.current = null;
            setFirebaseUser(null);
            setProfile(null);
            throw syncErr;
          }
          serverTokenRef.current = null;
          setFirebaseUser(cred.user);
          setProfile(syncedProfile);
        } catch (fbErr) {
          if (loginData.code === 'TRY_FIREBASE' && typeof loginData.error === 'string') {
            const fbMsg = formatFirebaseAuthError(fbErr);
            throw new Error(
              fbMsg === 'EMAIL_PASSWORD_DISABLED' || fbMsg === 'UNAUTHORIZED_DOMAIN'
                ? loginData.error
                : fbMsg
            );
          }
          throw fbErr;
        }
      } catch (err) {
        const message = formatFirebaseAuthError(err);
        setAuthError(message);
        throw new Error(message);
      } finally {
        explicitAuthFlowRef.current = false;
        setSyncing(false);
        setLoading(false);
      }
    },
    [syncUserToDatabase]
  );

  const signUpWithEmail = useCallback(async (params: SignUpParams): Promise<{ email: string }> => {
    setAuthError(null);
    explicitAuthFlowRef.current = true;
    setSyncing(true);
    let createdFirebaseUser: User | null = null;

    try {
      const cleanEmail = params.email.trim();
      let firebaseIdToken: string | null = null;

      // Best-effort create in Firebase Auth so UIDs align when Firebase Email/Password is active
      try {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, params.password);
        createdFirebaseUser = cred.user;
        if (params.displayName.trim()) {
          await updateProfile(cred.user, { displayName: params.displayName.trim() });
        }
        firebaseIdToken = await cred.user.getIdToken(true);
      } catch (fbErr: unknown) {
        const code =
          typeof fbErr === 'object' && fbErr !== null && 'code' in fbErr
            ? String((fbErr as { code?: unknown }).code)
            : '';
        if (
          code !== 'auth/operation-not-allowed' &&
          code !== 'auth/unauthorized-domain'
        ) {
          throw fbErr;
        }
      }

      // Always record the new user + hashed password directly into PostgreSQL database
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (firebaseIdToken) {
        headers.Authorization = `Bearer ${firebaseIdToken}`;
      }

      const registerRes = await fetch('/api/auth/register', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          email: cleanEmail,
          password: params.password,
          displayName: params.displayName.trim(),
          pharmacyName: params.pharmacyName.trim(),
          role: params.role.trim(),
          licenseNumber: params.licenseNumber?.trim() ?? '',
        }),
      });

      const registerData = await registerRes.json().catch(() => ({}));
      if (!registerRes.ok) {
        if (createdFirebaseUser) {
          await createdFirebaseUser.delete().catch(() => {});
        }
        throw new Error(registerData.error || 'Failed to record account in database.');
      }

      // Sign out after account creation so user lands on Login screen before logging in
      await firebaseSignOut(auth).catch(() => {});
      serverTokenRef.current = null;
      setFirebaseUser(null);
      setProfile(null);
      return { email: cleanEmail };
    } catch (err) {
      await firebaseSignOut(auth).catch(() => {});
      serverTokenRef.current = null;
      setFirebaseUser(null);
      setProfile(null);
      const message = formatFirebaseAuthError(err);
      setAuthError(message);
      throw new Error(message);
    } finally {
      explicitAuthFlowRef.current = false;
      setSyncing(false);
      setLoading(false);
    }
  }, []);

  const updateAccountProfile = useCallback(
    async (updates: {
      displayName: string;
      pharmacyName: string;
      role: string;
      licenseNumber: string;
    }) => {
      const token = await getToken(true);
      setSyncing(true);
      try {
        const current = auth.currentUser;
        if (current && updates.displayName.trim() && current.displayName !== updates.displayName.trim()) {
          await updateProfile(current, { displayName: updates.displayName.trim() }).catch(() => {});
        }
        const synced = await syncUserWithToken(token, updates);
        setProfile(synced);
        return synced;
      } finally {
        setSyncing(false);
      }
    },
    [getToken, syncUserWithToken]
  );

  const switchGoogleAccount = useCallback(async () => {
    setAuthError(null);
    explicitAuthFlowRef.current = true;
    setSyncing(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const syncedProfile = await syncUserToDatabase(
        cred.user,
        {
          displayName: cred.user.displayName ?? undefined,
        },
        true
      );
      serverTokenRef.current = null;
      setFirebaseUser(cred.user);
      setProfile(syncedProfile);
      return syncedProfile;
    } catch (err) {
      const message = formatFirebaseAuthError(err);
      throw new Error(message);
    } finally {
      explicitAuthFlowRef.current = false;
      setSyncing(false);
    }
  }, [syncUserToDatabase]);

  const reauthenticateActiveUser = useCallback(
    async (user: User, currentPassword?: string) => {
      const hasPasswordProvider = user.providerData.some((p) => p.providerId === 'password');
      const hasGoogleProvider = user.providerData.some((p) => p.providerId === 'google.com');

      if (hasPasswordProvider && currentPassword && user.email) {
        const credential = EmailAuthProvider.credential(user.email, currentPassword);
        await reauthenticateWithCredential(user, credential);
        return;
      }

      if (hasGoogleProvider) {
        await reauthenticateWithPopup(user, googleAuthProvider);
        return;
      }

      if (hasPasswordProvider && !currentPassword) {
        throw new Error('Please enter your current password to verify this security change.');
      }
    },
    []
  );

  const changeAccountEmail = useCallback(
    async (newEmail: string, currentPassword?: string) => {
      const current = auth.currentUser;
      if (!current) {
        throw new Error('Sign in with Google or Firebase email session to change email address.');
      }
      const trimmed = newEmail.trim();
      if (!trimmed || !trimmed.includes('@')) {
        throw new Error('Please enter a valid Gmail or email address.');
      }
      setSyncing(true);
      try {
        try {
          await verifyBeforeUpdateEmail(current, trimmed);
        } catch (err: unknown) {
          const code =
            typeof err === 'object' && err !== null && 'code' in err
              ? String((err as { code?: unknown }).code)
              : '';
          if (code === 'auth/requires-recent-login') {
            await reauthenticateActiveUser(current, currentPassword);
            await verifyBeforeUpdateEmail(current, trimmed);
          } else {
            throw err;
          }
        }
        return `Verification link sent to ${trimmed}. Confirm it in your inbox, then sign in with the updated email.`;
      } catch (err) {
        throw new Error(formatFirebaseAuthError(err));
      } finally {
        setSyncing(false);
      }
    },
    [reauthenticateActiveUser]
  );

  const changeAccountPassword = useCallback(
    async (newPassword: string, currentPassword?: string) => {
      if (newPassword.length < 6) {
        throw new Error('New password must be at least 6 characters long.');
      }
      setSyncing(true);
      try {
        const token = await getToken();
        const serverRes = await fetch('/api/auth/change-password', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            currentPassword,
            newPassword,
          }),
        });
        const serverData = await serverRes.json().catch(() => ({}));
        if (!serverRes.ok) {
          throw new Error(serverData.error || 'Failed to update password.');
        }

        if (serverData.user) {
          setProfile(serverData.user as UserProfile);
        }

        const current = auth.currentUser;
        if (current) {
          const hasPasswordProvider = current.providerData.some((p) => p.providerId === 'password');
          const applyFirebasePassword = async () => {
            if (!hasPasswordProvider && current.email) {
              try {
                const credential = EmailAuthProvider.credential(current.email, newPassword);
                await linkWithCredential(current, credential);
                return;
              } catch (linkErr: unknown) {
                const linkCode =
                  typeof linkErr === 'object' && linkErr !== null && 'code' in linkErr
                    ? String((linkErr as { code?: unknown }).code)
                    : '';
                if (linkCode !== 'auth/provider-already-linked') {
                  throw linkErr;
                }
              }
            }
            await updatePassword(current, newPassword);
          };

          try {
            await applyFirebasePassword();
          } catch (err: unknown) {
            const code =
              typeof err === 'object' && err !== null && 'code' in err
                ? String((err as { code?: unknown }).code)
                : '';
            if (code === 'auth/requires-recent-login') {
              await reauthenticateActiveUser(current, currentPassword);
              await applyFirebasePassword();
            } else if (
              code !== 'auth/operation-not-allowed' &&
              code !== 'auth/unauthorized-domain'
            ) {
              // Server DB password is updated even if Firebase linking hits a secondary error
              console.warn('Secondary Firebase password sync note:', code);
            }
          }
        }

        return 'Account password updated successfully.';
      } catch (err) {
        throw new Error(formatFirebaseAuthError(err));
      } finally {
        setSyncing(false);
      }
    },
    [getToken, reauthenticateActiveUser]
  );

  const changePasswordWithCurrent = useCallback(
    async (params: ChangePasswordPublicParams): Promise<string> => {
      const cleanEmail = params.email.trim();
      if (!cleanEmail || !cleanEmail.includes('@')) {
        throw new Error('Please enter a valid email address.');
      }
      if (!params.currentPassword) {
        throw new Error('Please enter your current password.');
      }
      if (params.newPassword.length < 6) {
        throw new Error('New password must be at least 6 characters long.');
      }

      setSyncing(true);
      explicitAuthFlowRef.current = true;
      try {
        const res = await fetch('/api/auth/change-password-public', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: cleanEmail,
            currentPassword: params.currentPassword,
            newPassword: params.newPassword,
          }),
        });
        const data = await res.json().catch(() => ({}));

        if (res.ok) {
          // Best-effort sync Firebase password if Firebase Email/Password user exists
          try {
            const cred = await signInWithEmailAndPassword(auth, cleanEmail, params.currentPassword);
            await updatePassword(cred.user, params.newPassword);
            await firebaseSignOut(auth);
          } catch {
            // Database password already updated
          }
          return 'Password changed and saved. Please log in with your new password.';
        }

        // Fallback if legacy Firebase-only user had no local DB passwordHash yet
        if (data.code === 'NO_LOCAL_PASSWORD' || res.status === 404) {
          try {
            const cred = await signInWithEmailAndPassword(auth, cleanEmail, params.currentPassword);
            await updatePassword(cred.user, params.newPassword);
            const fbToken = await cred.user.getIdToken();
            await fetch('/api/auth/change-password', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${fbToken}`,
              },
              body: JSON.stringify({ newPassword: params.newPassword }),
            });
            await firebaseSignOut(auth);
            return 'Password changed and saved. Please log in with your new password.';
          } catch {
            throw new Error(data.error || 'Unable to verify current password.');
          }
        }

        throw new Error(data.error || 'Failed to change password.');
      } catch (err) {
        throw new Error(formatFirebaseAuthError(err));
      } finally {
        explicitAuthFlowRef.current = false;
        setSyncing(false);
      }
    },
    []
  );

  const sendVerificationEmail = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) {
      throw new Error('No authenticated Firebase session.');
    }
    await sendEmailVerification(current);
    return `Verification email sent to ${current.email}.`;
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    const clean = email.trim();
    if (!clean || !clean.includes('@')) {
      throw new Error('Enter your email address above first so we can send a reset link.');
    }
    try {
      await sendPasswordResetEmail(auth, clean);
      return `Password reset link sent to ${clean}. Check your inbox to reset your password.`;
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err));
    }
  }, []);

  const provisionSellerFirebaseAccount = useCallback(
    async (params: { email: string; password?: string; displayName: string }) => {
      if (!params.password || params.password.length < 6) {
        return {
          uid: null,
          firebaseCreated: false,
          note: 'Account pre-provisioned for Google Sign-In with assigned seller permissions.',
        };
      }
      const secondaryAuth = getAdminProvisionerAuth();
      try {
        const cred = await createUserWithEmailAndPassword(
          secondaryAuth,
          params.email.trim(),
          params.password
        );
        if (params.displayName.trim()) {
          await updateProfile(cred.user, { displayName: params.displayName.trim() });
        }
        const uid = cred.user.uid;
        await firebaseSignOut(secondaryAuth);
        return {
          uid,
          firebaseCreated: true,
        };
      } catch (err: unknown) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        if (
          code === 'auth/operation-not-allowed' ||
          code === 'auth/unauthorized-domain'
        ) {
          return {
            uid: null,
            firebaseCreated: false,
            note: 'Account saved in database and ready for email & password login.',
          };
        }
        throw new Error(formatFirebaseAuthError(err));
      }
    },
    []
  );

  const refreshProfile = useCallback(async () => {
    const token = await getToken(true);
    const res = await fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const data = await res.json();
      if (data.user) {
        setProfile(data.user as UserProfile);
      }
    }
  }, [getToken]);

  const signOut = useCallback(async () => {
    serverTokenRef.current = null;
    await firebaseSignOut(auth).catch(() => {});
    setFirebaseUser(null);
    setProfile(null);
    setAuthError(null);
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        loading,
        syncing,
        authError,
        clearAuthError,
        getToken,
        signInWithGoogle,
        switchGoogleAccount,
        signInWithEmail,
        signUpWithEmail,
        updateAccountProfile,
        changeAccountEmail,
        changeAccountPassword,
        changePasswordWithCurrent,
        sendVerificationEmail,
        resetPassword,
        provisionSellerFirebaseAccount,
        refreshProfile,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return ctx;
}
