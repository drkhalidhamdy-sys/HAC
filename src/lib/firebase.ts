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
  'https://www.googleapis.com/auth/drive',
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

export interface DriveSessionState {
  accessToken: string | null;
  email: string | null;
  displayName: string | null;
  isSeparateAccount: boolean;
}

// Strict in-memory cache for dedicated Google Drive account (never stored in localStorage/sessionStorage)
let driveAuthInstance: Auth | null = null;
let cachedDriveAccessToken: string | null = null;
let cachedDriveEmail: string | null = null;
let cachedDriveDisplayName: string | null = null;
let driveDisconnectedManually = false;
const driveSessionListeners = new Set<(session: DriveSessionState) => void>();

function getDriveAuth(): Auth {
  if (driveAuthInstance) return driveAuthInstance;
  const secondaryAppName = 'google-drive-backup-auth';
  const existing = getApps().find((a) => a.name === secondaryAppName);
  const secondaryApp = existing || initializeApp(firebaseConfig, secondaryAppName);
  if (typeof window === 'undefined') {
    driveAuthInstance = getAuth(secondaryApp);
    return driveAuthInstance;
  }
  try {
    driveAuthInstance = initializeAuth(secondaryApp, {
      persistence: inMemoryPersistence,
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    driveAuthInstance = getAuth(secondaryApp);
  }
  return driveAuthInstance;
}

export function getDriveSession(): DriveSessionState {
  if (cachedDriveAccessToken) {
    const primaryEmail = (auth.currentUser?.email || '').trim().toLowerCase();
    const driveEmail = (cachedDriveEmail || '').trim().toLowerCase();
    return {
      accessToken: cachedDriveAccessToken,
      email: cachedDriveEmail,
      displayName: cachedDriveDisplayName,
      isSeparateAccount: Boolean(driveEmail && primaryEmail && driveEmail !== primaryEmail),
    };
  }
  if (!driveDisconnectedManually && cachedWorkspaceAccessToken) {
    return {
      accessToken: cachedWorkspaceAccessToken,
      email: auth.currentUser?.email || null,
      displayName: auth.currentUser?.displayName || null,
      isSeparateAccount: false,
    };
  }
  return {
    accessToken: null,
    email: null,
    displayName: null,
    isSeparateAccount: false,
  };
}

function notifyDriveSessionListeners() {
  const snapshot = getDriveSession();
  for (const listener of driveSessionListeners) {
    try {
      listener(snapshot);
    } catch {
      // ignore listener errors
    }
  }
}

export function onDriveSessionChange(
  listener: (session: DriveSessionState) => void
): () => void {
  driveSessionListeners.add(listener);
  return () => {
    driveSessionListeners.delete(listener);
  };
}

export function clearDriveSession() {
  cachedDriveAccessToken = null;
  cachedDriveEmail = null;
  cachedDriveDisplayName = null;
  driveDisconnectedManually = true;
  if (driveAuthInstance) {
    driveAuthInstance.signOut().catch(() => {});
  }
  notifyDriveSessionListeners();
}

export function setWorkspaceAccessToken(token: string | null) {
  if (cachedWorkspaceAccessToken === token) return;
  cachedWorkspaceAccessToken = token;
  if (token) {
    driveDisconnectedManually = false;
  }
  notifyWorkspaceTokenListeners();
  notifyDriveSessionListeners();
}

export function getWorkspaceAccessToken(): string | null {
  return cachedWorkspaceAccessToken;
}

export function clearWorkspaceAccessToken() {
  if (cachedWorkspaceAccessToken === null) return;
  cachedWorkspaceAccessToken = null;
  notifyWorkspaceTokenListeners();
  notifyDriveSessionListeners();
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
      if (cachedWorkspaceAccessToken !== null) {
        cachedWorkspaceAccessToken = null;
        notifyWorkspaceTokenListeners();
      }
      if (cachedDriveAccessToken !== null) {
        cachedDriveAccessToken = null;
        cachedDriveEmail = null;
        cachedDriveDisplayName = null;
        if (driveAuthInstance) {
          driveAuthInstance.signOut().catch(() => {});
        }
        notifyDriveSessionListeners();
      }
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
      throw new Error('تعذر الحصول على رمز الوصول من Google Workspace');
    }
    cachedWorkspaceAccessToken = credential.accessToken;
    driveDisconnectedManually = false;
    notifyWorkspaceTokenListeners();
    notifyDriveSessionListeners();
    return { user: result.user, accessToken: credential.accessToken };
  } finally {
    isConnectingWorkspace = false;
  }
}

/**
 * Connects ANY chosen Google account for Google Drive backups using an isolated
 * in-memory Firebase Auth instance so the primary Medical ERP session never changes.
 */
export async function connectGoogleDrive(options?: {
  loginHint?: string;
}): Promise<{
  user: User;
  accessToken: string;
}> {
  const provider = new GoogleAuthProvider();
  for (const scope of GOOGLE_WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }
  const customParams: Record<string, string> = {
    prompt: 'consent select_account',
  };
  if (options?.loginHint?.trim()) {
    customParams.login_hint = options.loginHint.trim();
  }
  provider.setCustomParameters(customParams);

  const secondaryAuth = getDriveAuth();
  const result = await signInWithPopup(secondaryAuth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('تعذر الحصول على صلاحية الوصول إلى Google Drive');
  }

  cachedDriveAccessToken = credential.accessToken;
  cachedDriveEmail = result.user.email || null;
  cachedDriveDisplayName = result.user.displayName || null;
  driveDisconnectedManually = false;
  notifyDriveSessionListeners();

  return { user: result.user, accessToken: credential.accessToken };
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

function getAuthUserKey(user: AnyAuthUser): string {
  if (!user) return 'NONE';
  const isLocal = 'isLocal' in user && Boolean(user.isLocal);
  return `${isLocal ? 'local' : 'fb'}:${user.uid}`;
}

export function setLocalSessionUser(user: LocalClientAuthUser | null) {
  const unchanged =
    (currentLocalUser === null && user === null) ||
    (currentLocalUser !== null &&
      user !== null &&
      currentLocalUser.uid === user.uid &&
      currentLocalUser.email === user.email &&
      currentLocalUser.displayName === user.displayName &&
      currentLocalUser.isLocal === user.isLocal);

  if (unchanged) return;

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
  let hasNotified = false;
  let lastNotifiedKey = '';

  const emitIfChanged = (nextUser: AnyAuthUser) => {
    const nextKey = getAuthUserKey(nextUser);
    if (hasNotified && nextKey === lastNotifiedKey) {
      return;
    }
    hasNotified = true;
    lastNotifiedKey = nextKey;
    callback(nextUser);
  };

  const handleLocalChange: AuthListener = () => {
    emitIfChanged(latestFirebaseUser || currentLocalUser);
  };

  localListeners.add(handleLocalChange);

  const unsubFirebase = onAuthStateChanged(auth, (fbUser) => {
    latestFirebaseUser = fbUser;
    if (!fbUser) {
      if (cachedWorkspaceAccessToken !== null) {
        cachedWorkspaceAccessToken = null;
        notifyWorkspaceTokenListeners();
      }
      if (!currentLocalUser && cachedDriveAccessToken !== null) {
        cachedDriveAccessToken = null;
        cachedDriveEmail = null;
        cachedDriveDisplayName = null;
        if (driveAuthInstance) {
          driveAuthInstance.signOut().catch(() => {});
        }
        notifyDriveSessionListeners();
      }
    }
    emitIfChanged(latestFirebaseUser || currentLocalUser);
  });

  // Immediately deliver active local session if already established
  if (currentLocalUser && !latestFirebaseUser) {
    emitIfChanged(currentLocalUser);
  }

  return () => {
    localListeners.delete(handleLocalChange);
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
