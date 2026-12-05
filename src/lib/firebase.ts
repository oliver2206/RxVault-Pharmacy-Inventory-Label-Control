import { initializeApp, getApps } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().find((a) => a.name === '[DEFAULT]') ?? initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });
export const firebaseProjectId = firebaseConfig.projectId;

export function getAdminProvisionerAuth() {
  const secondaryName = 'seller-provisioner';
  const secondaryApp =
    getApps().find((a) => a.name === secondaryName) ??
    initializeApp(firebaseConfig, secondaryName);
  return getAuth(secondaryApp);
}
