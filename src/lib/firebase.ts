import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  initializeAuth,
  inMemoryPersistence,
  onAuthStateChanged,
  signInWithPopup,
  type Auth,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

function createAuth(): Auth {
  if (typeof window === 'undefined') {
    return getAuth(app);
  }
  try {
    return initializeAuth(app, {
      persistence: [
        browserLocalPersistence,
        browserSessionPersistence,
        inMemoryPersistence,
      ],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(app);
  }
}

export const auth = createAuth();

export const GOOGLE_WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/tasks',
] as const;

export const googleAuthProvider = new GoogleAuthProvider();
for (const scope of GOOGLE_WORKSPACE_SCOPES) {
  googleAuthProvider.addScope(scope);
}

// Strict in-memory cache for Google Workspace OAuth access token (never stored in localStorage/sessionStorage)
let cachedWorkspaceAccessToken: string | null = null;
let isConnectingWorkspace = false;
const workspaceTokenListeners = new Set<(token: string | null) => void>();

function notifyWorkspaceTokenListeners() {
  for (const listener of workspaceTokenListeners) {
    try {
      listener(cachedWorkspaceAccessToken);
    } catch {
      // ignore listener errors
    }
  }
}

export function setWorkspaceAccessToken(token: string | null) {
  cachedWorkspaceAccessToken = token;
  notifyWorkspaceTokenListeners();
}

export function getWorkspaceAccessToken(): string | null {
  return cachedWorkspaceAccessToken;
}

export function clearWorkspaceAccessToken() {
  cachedWorkspaceAccessToken = null;
  notifyWorkspaceTokenListeners();
}

export function onWorkspaceTokenChange(
  listener: (token: string | null) => void
): () => void {
  workspaceTokenListeners.add(listener);
  return () => {
    workspaceTokenListeners.delete(listener);
  };
}

export function initGoogleWorkspaceAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
): () => void {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedWorkspaceAccessToken) {
        onAuthSuccess?.(user, cachedWorkspaceAccessToken);
      } else if (!isConnectingWorkspace) {
        cachedWorkspaceAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedWorkspaceAccessToken = null;
      notifyWorkspaceTokenListeners();
      onAuthFailure?.();
    }
  });
}

export async function connectGoogleTasks(): Promise<{
  user: User;
  accessToken: string;
}> {
  const provider = new GoogleAuthProvider();
  for (const scope of GOOGLE_WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({ prompt: 'consent select_account' });

  isConnectingWorkspace = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('تعذر الحصول على رمز الوصول من Google Tasks');
    }
    cachedWorkspaceAccessToken = credential.accessToken;
    notifyWorkspaceTokenListeners();
    return { user: result.user, accessToken: credential.accessToken };
  } finally {
    isConnectingWorkspace = false;
  }
}

export interface LocalClientAuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  isLocal: true;
}

type AnyAuthUser = User | LocalClientAuthUser | null;
type AuthListener = (user: AnyAuthUser) => void;

let currentLocalUser: LocalClientAuthUser | null = null;
const localListeners = new Set<AuthListener>();

export function setLocalSessionUser(user: LocalClientAuthUser | null) {
  currentLocalUser = user;
  for (const listener of localListeners) {
    try {
      listener(auth.currentUser || currentLocalUser);
    } catch {
      // ignore subscriber errors
    }
  }
}

export function getLocalSessionUser(): LocalClientAuthUser | null {
  return currentLocalUser;
}

/**
 * Unified auth state listener that works for BOTH Firebase Auth (cloud)
 * and Local Signed HttpOnly Cookie sessions (on-premise LAN servers).
 */
export function onAnyAuthStateChanged(callback: AuthListener): () => void {
  let latestFirebaseUser: User | null = auth.currentUser;

  const notify = () => {
    callback(latestFirebaseUser || currentLocalUser);
  };

  localListeners.add(callback);

  const unsubFirebase = onAuthStateChanged(auth, (fbUser) => {
    latestFirebaseUser = fbUser;
    if (!fbUser) {
      cachedWorkspaceAccessToken = null;
      notifyWorkspaceTokenListeners();
    }
    notify();
  });

  // Immediately deliver active local session if already established
  if (currentLocalUser && !latestFirebaseUser) {
    callback(currentLocalUser);
  }

  return () => {
    localListeners.delete(callback);
    unsubFirebase();
  };
}

export async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (user) {
    const token = await user.getIdToken();
    return { Authorization: `Bearer ${token}` };
  }
  // For local LAN sessions, the cryptographic proof is the HttpOnly signed cookie
  // automatically sent by the browser; this marker header keeps existing client guards happy.
  if (currentLocalUser) {
    return { Authorization: 'LocalSession' };
  }
  return {};
}
