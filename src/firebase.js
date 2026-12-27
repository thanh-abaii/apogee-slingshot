import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  onAuthStateChanged,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

export function getStandaloneUrl() {
  const url = new URL(window.location.href);
  if (url.hostname === '127.0.0.1') {
    url.hostname = 'localhost';
  }
  return url.toString();
}

export function enforceLocalhostOrigin() {
  if (typeof window === 'undefined') return false;
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return true;
  }
  return false;
}

enforceLocalhostOrigin();

const app = initializeApp(firebaseConfig);
export const db =
  firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
    ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
    : getFirestore(app);
export const auth = getAuth(app);

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
};

export function handleFirestoreError(error, operationType, path) {
  const u = auth.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u ? u.uid : null,
      emailVerified: u ? u.emailVerified : null,
      isAnonymous: u ? u.isAnonymous : null,
      tenantId: u ? u.tenantId : null,
      providerInfo: u && Array.isArray(u.providerData)
        ? u.providerData.map((p) => ({ providerId: p.providerId }))
        : [],
    },
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isEmbeddedPreview() {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export async function signInWithGoogle() {
  if (enforceLocalhostOrigin()) {
    return { user: null, redirecting: true };
  }

  const standaloneUrl = getStandaloneUrl();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  if (isEmbeddedPreview()) {
    return {
      user: null,
      needsExternalBrowser: true,
      standaloneUrl,
      message: 'Google Sign-In works best in its own browser tab outside embedded previews.',
    };
  }

  try {
    const result = await signInWithPopup(auth, provider);
    return { user: result.user, needsExternalBrowser: false };
  } catch (err) {
    const code = err && err.code ? String(err.code) : '';
    const popupFallbackCodes = new Set([
      'auth/popup-blocked',
      'auth/popup-closed-by-user',
      'auth/cancelled-popup-request',
      'auth/unauthorized-domain',
    ]);
    if (popupFallbackCodes.has(code)) {
      const msgMap = {
        'auth/popup-blocked': 'Your browser blocked the Google Sign-In popup. Open the game in a new tab or allow popups to sign in.',
        'auth/popup-closed-by-user': 'Sign-in was canceled before finishing. Try again anytime to save your best score.',
        'auth/cancelled-popup-request': 'Another sign-in window is already open. Please finish signing in there.',
        'auth/unauthorized-domain': 'This address is still propagating for Google Sign-In. Wait a minute and reload, or open in a browser tab.',
      };
      return {
        user: null,
        needsExternalBrowser: true,
        standaloneUrl,
        code,
        message: msgMap[code] || 'Could not open the sign-in window.',
      };
    }
    return {
      user: null,
      needsExternalBrowser: false,
      code,
      message: err instanceof Error ? err.message : 'Unable to sign in with Google right now.',
    };
  }
}

export async function signOutUser() {
  await firebaseSignOut(auth);
}

export { onAuthStateChanged };
