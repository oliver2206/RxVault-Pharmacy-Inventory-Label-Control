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
      return 'An account with this email already exists. Please sign in instead.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password. If this email was registered with Google, click "Continue with Google" below or use "Forgot?" to set a password.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before completing authentication.';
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
      const response = await fetch('/api/auth/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          displayName: metadata?.displayName ?? user.displayName ?? undefined,
          pharmacyName: metadata?.pharmacyName,
          role: metadata?.role,
          licenseNumber: metadata?.licenseNumber,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to sync user profile with database.');
      }
      return data.user as UserProfile;
    },
    []
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setFirebaseUser(null);
        setProfile(null);
        setLoading(false);
        return;
      }

      if (explicitAuthFlowRef.current) {
        return;
      }

      setSyncing(true);
      try {
        const syncedProfile = await syncUserToDatabase(user);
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

  const getToken = useCallback(
    async (forceRefresh = false) => {
      const current = auth.currentUser;
      if (!current) {
        throw new Error('No authenticated user session.');
      }
      return current.getIdToken(forceRefresh);
    },
    []
  );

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
          setFirebaseUser(null);
          setProfile(null);
          throw syncErr;
        }
        if (options?.requireExplicitSignIn) {
          await firebaseSignOut(auth);
          setFirebaseUser(null);
          setProfile(null);
        } else {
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
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        let syncedProfile: UserProfile;
        try {
          syncedProfile = await syncUserToDatabase(cred.user);
        } catch (syncErr) {
          await firebaseSignOut(auth).catch(() => {});
          setFirebaseUser(null);
          setProfile(null);
          throw syncErr;
        }
        setFirebaseUser(cred.user);
        setProfile(syncedProfile);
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

  const signUpWithEmail = useCallback(
    async (params: SignUpParams): Promise<{ email: string }> => {
      setAuthError(null);
      explicitAuthFlowRef.current = true;
      setSyncing(true);
      try {
        const cleanEmail = params.email.trim();
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, params.password);
        try {
          if (params.displayName.trim()) {
            await updateProfile(cred.user, { displayName: params.displayName.trim() });
          }
          // Force-refresh ID token after updateProfile so PostgreSQL syncs complete profile immediately
          await syncUserToDatabase(
            cred.user,
            {
              displayName: params.displayName.trim(),
              pharmacyName: params.pharmacyName.trim(),
              role: params.role.trim(),
              licenseNumber: params.licenseNumber?.trim() ?? '',
            },
            true
          );
        } catch (syncErr) {
          // Roll back newly created Firebase Auth user if database synchronization failed
          await cred.user.delete().catch(async () => {
            await firebaseSignOut(auth).catch(() => {});
          });
          setFirebaseUser(null);
          setProfile(null);
          throw syncErr;
        }
        // Sign out after account creation so user lands on Login before logging in
        await firebaseSignOut(auth);
        setFirebaseUser(null);
        setProfile(null);
        return { email: cleanEmail };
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

  const updateAccountProfile = useCallback(
    async (updates: {
      displayName: string;
      pharmacyName: string;
      role: string;
      licenseNumber: string;
    }) => {
      const current = auth.currentUser;
      if (!current) {
        throw new Error('You must be signed in to update your profile.');
      }
      setSyncing(true);
      try {
        if (updates.displayName.trim() && current.displayName !== updates.displayName.trim()) {
          await updateProfile(current, { displayName: updates.displayName.trim() });
        }
        const synced = await syncUserToDatabase(current, updates, true);
        setProfile(synced);
        return synced;
      } finally {
        setSyncing(false);
      }
    },
    [syncUserToDatabase]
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
        throw new Error('No authenticated user session.');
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
      const current = auth.currentUser;
      if (!current) {
        throw new Error('No authenticated user session.');
      }
      if (newPassword.length < 6) {
        throw new Error('New password must be at least 6 characters long.');
      }
      setSyncing(true);
      try {
        const hasPasswordProvider = current.providerData.some((p) => p.providerId === 'password');
        const applyPassword = async () => {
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
          await applyPassword();
        } catch (err: unknown) {
          const code =
            typeof err === 'object' && err !== null && 'code' in err
              ? String((err as { code?: unknown }).code)
              : '';
          if (code === 'auth/requires-recent-login') {
            await reauthenticateActiveUser(current, currentPassword);
            await applyPassword();
          } else {
            throw err;
          }
        }
        return 'Account password updated successfully.';
      } catch (err) {
        throw new Error(formatFirebaseAuthError(err));
      } finally {
        setSyncing(false);
      }
    },
    [reauthenticateActiveUser]
  );

  const sendVerificationEmail = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) {
      throw new Error('No authenticated user session.');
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
        if (code === 'auth/operation-not-allowed') {
          return {
            uid: null,
            firebaseCreated: false,
            note: 'Email/Password sign-in is disabled in Firebase Console, so this account was pre-provisioned for Google Sign-In.',
          };
        }
        throw new Error(formatFirebaseAuthError(err));
      }
    },
    []
  );

  const refreshProfile = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) return;
    const synced = await syncUserToDatabase(current, undefined, true);
    setFirebaseUser(current);
    setProfile(synced);
  }, [syncUserToDatabase]);

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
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
