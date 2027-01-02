'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  auth,
  clearWorkspaceAccessToken,
  googleAuthProvider,
  setLocalSessionUser,
  setWorkspaceAccessToken,
} from '@/lib/firebase';
import type { UserPermissions } from '@/lib/permissions';
import { filterAndRankByName } from '@/lib/name-search';
import {
  validateArabicTripleName,
  validateNewUserRegistrationPayload,
} from '@/lib/registration-validation';
import { PWAInstallButton } from '@/components/PWAInstallButton';
import {
  ShieldCheck,
  LogIn,
  Loader2,
  Ban,
  LogOut,
  Clock,
  RefreshCw,
  UserCheck,
  UserPlus,
  Search,
  Send,
  AlertCircle,
  CheckCircle2,
  Building2,
  KeyRound,
  Server,
} from 'lucide-react';

export interface AppDbUser {
  id: string;
  uid: string | null;
  username?: string | null;
  email: string | null;
  fullName: string;
  systemSignature?: string | null;
  role: string;
  department: string | null;
  jobTitle: string | null;
  isActive: boolean;
  avatarUrl?: string | null;
  permissions: UserPermissions | null;
}

interface OnboardingEmployeeOption {
  id: string;
  fullName: string;
  department: string | null;
  jobTitle: string | null;
  matchScore: number;
}

type OnboardingPayload =
  | {
      mode: 'APPROVAL_REQUIRED';
      status: 'PENDING' | 'REJECTED';
      email: string;
      displayName: string;
      requestedAt: string;
    }
  | {
      mode: 'COMPLETE_REGISTRATION';
      email: string;
      displayName: string;
      employees: OnboardingEmployeeOption[];
      pendingStatus: 'PENDING' | 'REJECTED' | null;
    }
  | {
      mode: 'SELF_LINK_EMPLOYEE';
      email: string;
      displayName: string;
      employees: OnboardingEmployeeOption[];
      pendingStatus: 'PENDING' | 'REJECTED' | null;
    };

interface AuthContextValue {
  user: User | null;
  dbUser: AppDbUser | null;
  idToken: string | null;
  loading: boolean;
  isLocalSession: boolean;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  refreshDbUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  dbUser: null,
  idToken: null,
  loading: true,
  isLocalSession: false,
  signInWithGoogle: async () => {},
  signOutUser: async () => {},
  refreshDbUser: async () => {},
});

export function useAuth() {
  return useContext(AuthContext);
}

function buildSyntheticLocalUser(u: AppDbUser): User {
  return {
    uid: u.uid || `local:${u.id}`,
    email: u.email || (u.username ? `${u.username}@clinic.local` : null),
    displayName: u.fullName,
    photoURL: u.avatarUrl || null,
  } as unknown as User;
}

export default function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [dbUser, setDbUser] = useState<AppDbUser | null>(null);
  const [isLocalSession, setIsLocalSession] = useState(false);
  const [onboarding, setOnboarding] = useState<OnboardingPayload | null>(null);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');

  // Local LAN Login, Registration & Bootstrap State
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [bootstrapRequired, setBootstrapRequired] = useState(false);
  const [loginMethod, setLoginMethod] = useState<'GOOGLE_ONLY' | 'LOCAL_ONLY' | 'BOTH'>('BOTH');
  const [localOnlyMode, setLocalOnlyMode] = useState(false);
  const [appBranding, setAppBranding] = useState<{
    centerName: string;
    appLogoUrl: string;
  }>({
    centerName: 'المركز الطبي المتكامل ERP',
    appLogoUrl: '',
  });
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [bootstrapFullName, setBootstrapFullName] = useState('');
  const [bootstrapUsername, setBootstrapUsername] = useState('admin');
  const [bootstrapEmail, setBootstrapEmail] = useState('');
  const [bootstrapPassword, setBootstrapPassword] = useState('');
  const [bootstrapConfirm, setBootstrapConfirm] = useState('');
  const [regFullName, setRegFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');
  const [localBusy, setLocalBusy] = useState(false);

  // Onboarding UI state
  const [employeeSearch, setEmployeeSearch] = useState('');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
  const [onboardingBusy, setOnboardingBusy] = useState(false);
  const [onboardingMessage, setOnboardingMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const lastSyncAtRef = useRef<number>(0);
  const syncInFlightRef = useRef<boolean>(false);
  const onboardingModeRef = useRef<OnboardingPayload['mode'] | undefined>(undefined);
  onboardingModeRef.current = onboarding?.mode;

  const applyLocalUser = useCallback((u: AppDbUser) => {
    const nextJson = JSON.stringify(u);
    setDbUser((prev) => (prev && JSON.stringify(prev) === nextJson ? prev : u));
    setIsLocalSession(true);
    setOnboarding((prev) => (prev === null ? prev : null));
    setAuthError((prev) => (prev === '' ? prev : ''));
    setBootstrapRequired(false);

    const synthetic = buildSyntheticLocalUser(u);
    setUser((prev) => {
      if (
        prev &&
        prev.uid === synthetic.uid &&
        prev.email === synthetic.email &&
        prev.displayName === synthetic.displayName &&
        prev.photoURL === synthetic.photoURL
      ) {
        return prev;
      }
      return synthetic;
    });

    setLocalSessionUser({
      uid: u.uid || `local:${u.id}`,
      email: u.email,
      displayName: u.fullName,
      isLocal: true,
    });
  }, []);

  const checkLocalSession = useCallback(async (force = true): Promise<boolean> => {
    const now = Date.now();
    if (!force && (syncInFlightRef.current || now - lastSyncAtRef.current < 10_000)) {
      return true;
    }
    syncInFlightRef.current = true;
    try {
      const res = await fetch('/api/auth/local', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      setBootstrapRequired(Boolean(data?.bootstrapRequired));
      const fetchedMethod =
        data?.loginMethod === 'GOOGLE_ONLY' ||
        data?.loginMethod === 'LOCAL_ONLY' ||
        data?.loginMethod === 'BOTH'
          ? data.loginMethod
          : data?.localOnlyMode
            ? 'LOCAL_ONLY'
            : 'BOTH';
      setLoginMethod(fetchedMethod);
      setLocalOnlyMode(fetchedMethod === 'LOCAL_ONLY');
      if (data?.branding && typeof data.branding === 'object') {
        setAppBranding({
          centerName:
            typeof data.branding.centerName === 'string' &&
            data.branding.centerName.trim()
              ? data.branding.centerName.trim()
              : 'المركز الطبي المتكامل ERP',
          appLogoUrl:
            typeof data.branding.appLogoUrl === 'string'
              ? data.branding.appLogoUrl.trim()
              : '',
        });
      }
      if (res.ok && data?.authenticated && data?.user) {
        applyLocalUser(data.user as AppDbUser);
        lastSyncAtRef.current = Date.now();
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      syncInFlightRef.current = false;
    }
  }, [applyLocalUser]);

  const syncWithServer = useCallback(async (firebaseUser: User, force = false) => {
    const now = Date.now();
    const minIntervalMs =
      onboardingModeRef.current === 'APPROVAL_REQUIRED' ? 10_000 : 10_000;
    if (!force && (syncInFlightRef.current || now - lastSyncAtRef.current < minIntervalMs)) {
      return;
    }
    syncInFlightRef.current = true;
    try {
      const token = await firebaseUser.getIdToken();
      setIdToken((prev) => (prev === token ? prev : token));
      const res = await fetch('/api/auth/sync', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: 'no-store',
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        if (errJson?.loginMethodBlocked) {
          setLoginMethod('LOCAL_ONLY');
          setLocalOnlyMode(true);
          await signOut(auth).catch(() => {});
          clearWorkspaceAccessToken();
          setIdToken(null);
          setUser(null);
          setDbUser(null);
          setOnboarding(null);
        }
        setAuthError(errJson.error || 'تعذر مزامنة بيانات الحساب مع قاعدة البيانات');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (
        data?.loginMethod === 'GOOGLE_ONLY' ||
        data?.loginMethod === 'LOCAL_ONLY' ||
        data?.loginMethod === 'BOTH'
      ) {
        setLoginMethod(data.loginMethod);
        setLocalOnlyMode(data.loginMethod === 'LOCAL_ONLY');
      }
      if (data?.user) {
        const nextUserJson = JSON.stringify(data.user);
        setDbUser((prev) =>
          prev && JSON.stringify(prev) === nextUserJson ? prev : data.user
        );
        setIsLocalSession(false);
        setLocalSessionUser(null);
        setOnboarding((prev) => (prev === null ? prev : null));
        setAuthError((prev) => (prev === '' ? prev : ''));
        lastSyncAtRef.current = Date.now();
      } else if (data?.onboarding) {
        setDbUser((prev) => (prev === null ? prev : null));
        setIsLocalSession(false);
        setLocalSessionUser(null);
        const nextOnboardingJson = JSON.stringify(data.onboarding);
        setOnboarding((prev) =>
          prev && JSON.stringify(prev) === nextOnboardingJson
            ? prev
            : data.onboarding
        );
        setAuthError((prev) => (prev === '' ? prev : ''));
        lastSyncAtRef.current = Date.now();
        if (data.onboarding.mode === 'COMPLETE_REGISTRATION') {
          if (data.onboarding.email) {
            setRegEmail((prev) => prev || data.onboarding.email);
          }
          if (
            data.onboarding.displayName &&
            validateArabicTripleName(data.onboarding.displayName).valid
          ) {
            setRegFullName((prev) => prev || data.onboarding.displayName);
          }
        }
        if (
          data.onboarding.mode === 'SELF_LINK_EMPLOYEE' &&
          Array.isArray(data.onboarding.employees) &&
          data.onboarding.employees.length > 0 &&
          data.onboarding.employees[0].matchScore >= 50
        ) {
          setSelectedEmployeeId((prev) => prev || data.onboarding.employees[0].id);
        }
      }
    } finally {
      syncInFlightRef.current = false;
    }
  }, []);

  const refreshDbUser = useCallback(async () => {
    if (auth.currentUser) {
      try {
        await syncWithServer(auth.currentUser, true);
      } catch (err) {
        console.error('Auth refresh error:', err);
      }
      return;
    }
    if (isLocalSession) {
      await checkLocalSession(true);
    }
  }, [syncWithServer, isLocalSession, checkLocalSession]);

  useEffect(() => {
    let active = true;

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!active) return;

      if (firebaseUser) {
        setUser((prev) => (prev?.uid === firebaseUser.uid ? prev : firebaseUser));
        try {
          await syncWithServer(firebaseUser, true);
        } catch (err) {
          console.error('Auth sync error:', err);
          setAuthError('حدث خطأ أثناء الاتصال بالخادم للتحقق من الجلسة');
        }
        if (active) setLoading(false);
      } else {
        // No Firebase session — check for an active Local LAN HttpOnly session cookie
        const hasLocal = await checkLocalSession(true);
        if (!active) return;
        if (!hasLocal) {
          setIdToken(null);
          setUser(null);
          setDbUser(null);
          setIsLocalSession(false);
          setLocalSessionUser(null);
          setOnboarding(null);
          setSelectedEmployeeId('');
          setEmployeeSearch('');
          setOnboardingMessage(null);
          lastSyncAtRef.current = 0;
        }
        setLoading(false);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [syncWithServer, checkLocalSession]);

  // Live permission, approval-status & account-status refresh when returning to tab or periodically
  useEffect(() => {
    if (!user) return;

    const triggerBackgroundSync = () => {
      if (document.visibilityState === 'hidden') return;
      if (auth.currentUser) {
        syncWithServer(auth.currentUser, false).catch(() => {
          // silent background retry
        });
      } else if (isLocalSession) {
        checkLocalSession(false).catch(() => {
          // silent background retry
        });
      }
    };

    const pollMs = onboarding?.mode === 'APPROVAL_REQUIRED' ? 15_000 : 60_000;
    window.addEventListener('focus', triggerBackgroundSync);
    document.addEventListener('visibilitychange', triggerBackgroundSync);
    const intervalId = window.setInterval(triggerBackgroundSync, pollMs);

    return () => {
      window.removeEventListener('focus', triggerBackgroundSync);
      document.removeEventListener('visibilitychange', triggerBackgroundSync);
      window.clearInterval(intervalId);
    };
  }, [user, isLocalSession, onboarding?.mode, syncWithServer, checkLocalSession]);

  const handleLocalLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loginMethod === 'GOOGLE_ONLY') {
      setAuthError('تسجيل الدخول بالحساب المحلي معطّل حالياً من إعدادات النظام. يرجى تسجيل الدخول عبر Google.');
      return;
    }
    setAuthError('');
    setLocalBusy(true);
    try {
      const res = await fetch('/api/auth/local', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'login',
          identifier: loginIdentifier.trim(),
          password: loginPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data?.loginMethodBlocked && data?.loginMethod === 'GOOGLE_ONLY') {
          setLoginMethod('GOOGLE_ONLY');
          setLocalOnlyMode(false);
        }
        setAuthError(data.error || 'تعذر تسجيل الدخول المحلي');
        return;
      }
      if (data?.user) {
        setLoginPassword('');
        applyLocalUser(data.user as AppDbUser);
      }
    } catch {
      setAuthError('تعذر الاتصال بالسيرفر المحلي. تأكد من تشغيل الخادم.');
    } finally {
      setLocalBusy(false);
    }
  };

  const handleLocalBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (bootstrapPassword !== bootstrapConfirm) {
      setAuthError('كلمتا المرور غير متطابقتين');
      return;
    }
    setLocalBusy(true);
    try {
      const res = await fetch('/api/auth/local', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bootstrap',
          fullName: bootstrapFullName.trim(),
          username: bootstrapUsername.trim(),
          email: bootstrapEmail.trim(),
          password: bootstrapPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAuthError(data.error || 'تعذر إنشاء حساب مدير النظام');
        return;
      }
      if (data?.user) {
        setBootstrapPassword('');
        setBootstrapConfirm('');
        applyLocalUser(data.user as AppDbUser);
      }
    } catch {
      setAuthError('تعذر الاتصال بالسيرفر المحلي لإنشاء حساب المدير');
    } finally {
      setLocalBusy(false);
    }
  };

  const handleLocalRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loginMethod === 'GOOGLE_ONLY') {
      setAuthError('التسجيل بالحساب المحلي معطّل حالياً من إعدادات النظام. يرجى تسجيل الدخول عبر Google.');
      return;
    }
    setAuthError('');

    const validation = validateNewUserRegistrationPayload({
      fullName: regFullName,
      email: regEmail,
      username: regUsername,
      password: regPassword,
    });
    if (!validation.ok) {
      setAuthError(validation.error);
      return;
    }
    if (regPassword !== regConfirm) {
      setAuthError('كلمتا المرور غير متطابقتين');
      return;
    }

    setLocalBusy(true);
    try {
      const res = await fetch('/api/auth/local', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'register',
          fullName: validation.data.fullName,
          email: validation.data.email,
          username: validation.data.username,
          password: validation.data.password,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data?.loginMethodBlocked && data?.loginMethod === 'GOOGLE_ONLY') {
          setLoginMethod('GOOGLE_ONLY');
          setLocalOnlyMode(false);
        }
        setAuthError(data.error || 'تعذر إنشاء الحساب الجديد');
        return;
      }
      if (data?.user) {
        setRegFullName('');
        setRegEmail('');
        setRegUsername('');
        setRegPassword('');
        setRegConfirm('');
        setAuthMode('login');
        applyLocalUser(data.user as AppDbUser);
      }
    } catch {
      setAuthError('تعذر الاتصال بالخادم لإنشاء الحساب');
    } finally {
      setLocalBusy(false);
    }
  };

  const handleCompleteGoogleRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser) return;
    setOnboardingMessage(null);

    const validation = validateNewUserRegistrationPayload({
      fullName: regFullName,
      email: regEmail,
      username: regUsername,
      password: regPassword,
    });
    if (!validation.ok) {
      setOnboardingMessage({ type: 'error', text: validation.error });
      return;
    }
    if (regPassword !== regConfirm) {
      setOnboardingMessage({ type: 'error', text: 'كلمتا المرور غير متطابقتين' });
      return;
    }

    setOnboardingBusy(true);
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch('/api/auth/onboarding', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'complete-registration',
          fullName: validation.data.fullName,
          email: validation.data.email,
          username: validation.data.username,
          password: validation.data.password,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setOnboardingMessage({
          type: 'error',
          text: data.error || 'تعذر استكمال تسجيل الحساب الجديد',
        });
        return;
      }
      if (data?.user) {
        setRegFullName('');
        setRegEmail('');
        setRegUsername('');
        setRegPassword('');
        setRegConfirm('');
        setDbUser(data.user as AppDbUser);
        setOnboarding(null);
        setOnboardingMessage(null);
      }
    } catch {
      setOnboardingMessage({
        type: 'error',
        text: 'حدث خطأ أثناء الاتصال بالخادم، يرجى المحاولة مرة أخرى',
      });
    } finally {
      setOnboardingBusy(false);
    }
  };

  const signInWithGoogle = useCallback(async () => {
    if (loginMethod === 'LOCAL_ONLY') {
      setAuthError('تسجيل الدخول عبر Google معطّل حالياً من إعدادات النظام. يرجى استخدام الحساب المحلي.');
      return;
    }
    setAuthError('');
    try {
      const result = await signInWithPopup(auth, googleAuthProvider);
      const cred = GoogleAuthProvider.credentialFromResult(result);
      if (cred?.accessToken) {
        setWorkspaceAccessToken(cred.accessToken);
      }
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/popup-blocked') {
        setAuthError('المتصفح منع نافذة تسجيل الدخول المنبثقة. يرجى السماح بالنوافذ المنبثقة ثم المحاولة مجدداً.');
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError(
          loginMethod === 'GOOGLE_ONLY'
            ? 'هذا النطاق أو عنوان الشبكة الداخلية غير مصرح له في Google Auth.'
            : 'هذا النطاق أو عنوان الشبكة الداخلية غير مصرح له في Google Auth — يمكنك استخدام الدخول المحلي أعلاه مباشرة.'
        );
      } else if (code === 'auth/popup-closed-by-user') {
        setAuthError('تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.');
      } else {
        setAuthError(
          err?.message ||
            (loginMethod === 'GOOGLE_ONLY'
              ? 'تعذر تسجيل الدخول عبر Google.'
              : 'تعذر تسجيل الدخول عبر Google — يمكنك استخدام الدخول المحلي.')
        );
      }
    }
  }, [loginMethod]);

  const signOutUser = useCallback(async () => {
    try {
      await fetch('/api/auth/local', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout' }),
      });
    } catch {
      // continue cleanup
    }
    if (auth.currentUser) {
      await signOut(auth).catch(() => {});
    }
    clearWorkspaceAccessToken();
    setLocalSessionUser(null);
    setIsLocalSession(false);
    setIdToken(null);
    setUser(null);
    setDbUser(null);
    setOnboarding(null);
    setSelectedEmployeeId('');
    setEmployeeSearch('');
    setOnboardingMessage(null);
    setRegFullName('');
    setRegEmail('');
    setRegUsername('');
    setRegPassword('');
    setRegConfirm('');
    lastSyncAtRef.current = 0;
    // Refresh login method policy so login screen immediately reflects latest admin settings
    await checkLocalSession(true);
  }, [checkLocalSession]);

  const handleSelfLinkEmployee = async () => {
    if (!auth.currentUser || !selectedEmployeeId) return;
    setOnboardingBusy(true);
    setOnboardingMessage(null);
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch('/api/auth/onboarding', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'self-link',
          employeeId: selectedEmployeeId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setOnboardingMessage({
          type: 'error',
          text: data.error || 'تعذر ربط الحساب بالموظف المختار',
        });
        await syncWithServer(auth.currentUser, true);
        return;
      }
      if (data?.user) {
        setDbUser(data.user);
        setOnboarding(null);
        setOnboardingMessage(null);
      }
    } catch {
      setOnboardingMessage({
        type: 'error',
        text: 'حدث خطأ أثناء الاتصال بالخادم، يرجى المحاولة مرة أخرى',
      });
    } finally {
      setOnboardingBusy(false);
    }
  };

  const handleRequestAdminApproval = async () => {
    if (!auth.currentUser) return;
    setOnboardingBusy(true);
    setOnboardingMessage(null);
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch('/api/auth/onboarding', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'request-approval' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setOnboardingMessage({
          type: 'error',
          text: data.error || 'تعذر إرسال طلب الإذن إلى مدير النظام',
        });
        return;
      }
      if (data?.onboarding) {
        setOnboarding(data.onboarding);
        setOnboardingMessage({
          type: 'success',
          text: 'تم إرسال طلب الإذن بالدخول إلى مدير النظام بنجاح.',
        });
      }
    } catch {
      setOnboardingMessage({
        type: 'error',
        text: 'تعذر الاتصال بالخادم لإرسال الطلب',
      });
    } finally {
      setOnboardingBusy(false);
    }
  };

  const filteredOnboardingEmployees = useMemo(() => {
    if (!onboarding || onboarding.mode !== 'SELF_LINK_EMPLOYEE') return [];
    if (!employeeSearch.trim()) return onboarding.employees;
    return filterAndRankByName(
      onboarding.employees,
      employeeSearch,
      (emp) => [emp.fullName],
      (emp) => [emp.department, emp.jobTitle]
    );
  }, [onboarding, employeeSearch]);

  const authContextValue = useMemo<AuthContextValue>(
    () => ({
      user,
      dbUser,
      idToken,
      loading,
      isLocalSession,
      signInWithGoogle,
      signOutUser,
      refreshDbUser,
    }),
    [user, dbUser, idToken, loading, isLocalSession, signInWithGoogle, signOutUser, refreshDbUser]
  );

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50" dir="rtl">
        <div className="flex flex-col items-center gap-3 text-slate-600">
          <Loader2 className="w-8 h-8 animate-spin text-teal-600" />
          <p className="text-sm font-bold">جاري التحقق من جلسة العمل...</p>
        </div>
      </div>
    );
  }

  if (!user && !dbUser) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4" dir="rtl">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-7 space-y-5">
          <div className="text-center space-y-2">
            {appBranding.appLogoUrl ? (
              <div className="w-16 h-16 rounded-2xl bg-white border border-slate-200 shadow-xs p-1.5 flex items-center justify-center mx-auto overflow-hidden">
                <img
                  src={appBranding.appLogoUrl}
                  alt={appBranding.centerName}
                  className="w-full h-full object-contain rounded-xl"
                />
              </div>
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center mx-auto">
                {bootstrapRequired ? <Server className="w-7 h-7" /> : <ShieldCheck className="w-8 h-8" />}
              </div>
            )}
            <h1 className="text-xl font-black text-slate-800">
              {appBranding.centerName}
            </h1>
            <p className="text-xs text-slate-500">
              {bootstrapRequired
                ? 'إعداد السيرفر المحلي لأول مرة — أنشئ حساب مدير النظام العام'
                : loginMethod === 'GOOGLE_ONLY'
                  ? 'سجّل الدخول باستخدام حساب Google الخاص بك'
                  : loginMethod === 'LOCAL_ONLY'
                    ? 'سجّل الدخول بحسابك المحلي على النظام'
                    : 'سجّل الدخول بحسابك المحلي على الشبكة الداخلية أو عبر Google'}
            </p>
          </div>

          {authError && (
            <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{authError}</span>
            </div>
          )}

          {bootstrapRequired ? (
            <form onSubmit={handleLocalBootstrap} className="space-y-3.5 text-right">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  اسم مدير النظام بالكامل *
                </label>
                <input
                  type="text"
                  required
                  value={bootstrapFullName}
                  onChange={(e) => setBootstrapFullName(e.target.value)}
                  placeholder="مثال: د. خالد حمدي"
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  اسم المستخدم للدخول (بالإنجليزية) *
                </label>
                <input
                  type="text"
                  required
                  dir="ltr"
                  value={bootstrapUsername}
                  onChange={(e) => setBootstrapUsername(e.target.value)}
                  placeholder="admin"
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-left font-mono focus:outline-none focus:border-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  البريد الإلكتروني (اختياري)
                </label>
                <input
                  type="email"
                  dir="ltr"
                  value={bootstrapEmail}
                  onChange={(e) => setBootstrapEmail(e.target.value)}
                  placeholder="admin@clinic.local"
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-left font-mono focus:outline-none focus:border-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  كلمة المرور (8 أحرف على الأقل) *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={bootstrapPassword}
                  onChange={(e) => setBootstrapPassword(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  تأكيد كلمة المرور *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={bootstrapConfirm}
                  onChange={(e) => setBootstrapConfirm(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-teal-600"
                />
              </div>
              <button
                type="submit"
                disabled={localBusy}
                className="w-full bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white font-bold text-sm py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                {localBusy ? 'جاري إنشاء الحساب...' : 'إنشاء حساب المدير وبدء التشغيل'}
              </button>
            </form>
          ) : loginMethod === 'GOOGLE_ONLY' ? (
            <div className="space-y-3">
              <button
                type="button"
                onClick={signInWithGoogle}
                className="w-full bg-teal-600 hover:bg-teal-700 text-white font-bold text-sm py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                تسجيل الدخول باستخدام Google
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setAuthError('');
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                    authMode === 'login'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  تسجيل الدخول
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('register');
                    setAuthError('');
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                    authMode === 'register'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  مستخدم جديد
                </button>
              </div>

              {authMode === 'login' ? (
                <>
                  {/* Local LAN Server Login Form (Works 100% offline on internal IP) */}
                  <form onSubmit={handleLocalLogin} className="space-y-3.5 text-right">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        اسم المستخدم أو البريد الإلكتروني
                      </label>
                      <input
                        type="text"
                        required
                        dir="ltr"
                        autoComplete="username"
                        value={loginIdentifier}
                        onChange={(e) => setLoginIdentifier(e.target.value)}
                        placeholder="admin أو user@clinic.local"
                        className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-left font-mono focus:outline-none focus:border-teal-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        كلمة المرور
                      </label>
                      <input
                        type="password"
                        required
                        autoComplete="current-password"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-teal-600"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={localBusy}
                      className="w-full bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-bold text-sm py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition cursor-pointer"
                    >
                      <KeyRound className="w-4 h-4" />
                      {localBusy ? 'جاري التحقق...' : 'دخول بالحساب المحلي'}
                    </button>
                  </form>

                  {!localOnlyMode && loginMethod === 'BOTH' && (
                    <>
                      <div className="relative flex items-center py-1">
                        <div className="flex-grow border-t border-slate-200" />
                        <span className="shrink mx-3 text-[11px] font-bold text-slate-400">
                          أو الدخول السحابي
                        </span>
                        <div className="flex-grow border-t border-slate-200" />
                      </div>

                      <button
                        type="button"
                        onClick={signInWithGoogle}
                        className="w-full bg-teal-600 hover:bg-teal-700 text-white font-bold text-sm py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition cursor-pointer"
                      >
                        <LogIn className="w-4 h-4" />
                        تسجيل الدخول باستخدام Google
                      </button>
                    </>
                  )}
                </>
              ) : (
                <form onSubmit={handleLocalRegister} className="space-y-3 text-right">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      اسم الموظف ثلاثياً باللغة العربية *
                    </label>
                    <input
                      type="text"
                      required
                      value={regFullName}
                      onChange={(e) => setRegFullName(e.target.value)}
                      placeholder="مثال: أحمد محمد علي"
                      className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-teal-600"
                    />
                    {regFullName.trim().length > 0 && (() => {
                      const check = validateArabicTripleName(regFullName);
                      return (
                        <p
                          className={`mt-1 text-[11px] font-medium ${
                            check.valid ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {check.valid
                            ? 'الاسم الثلاثي باللغة العربية صحيح'
                            : check.error}
                        </p>
                      );
                    })()}
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      البريد الإلكتروني (إجباري) *
                    </label>
                    <input
                      type="email"
                      required
                      dir="ltr"
                      autoComplete="email"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-left font-mono focus:outline-none focus:border-teal-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      اسم المستخدم للدخول (بالإنجليزية) *
                    </label>
                    <input
                      type="text"
                      required
                      dir="ltr"
                      autoComplete="username"
                      value={regUsername}
                      onChange={(e) => setRegUsername(e.target.value.replace(/\s+/g, ''))}
                      placeholder="ahmed.ali"
                      className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-left font-mono focus:outline-none focus:border-teal-600"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        كلمة المرور (8 أحرف+) *
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-teal-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        تأكيد كلمة المرور *
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={regConfirm}
                        onChange={(e) => setRegConfirm(e.target.value)}
                        placeholder="••••••••"
                        className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-teal-600"
                      />
                    </div>
                  </div>
                  <div className="bg-sky-50/80 border border-sky-200/80 rounded-xl p-2.5 text-[11px] text-sky-900 leading-relaxed">
                    عند إنشاء الحساب ستتوفر لك صلاحية قائمة <strong>«مساحتي»</strong> فقط، ويقوم مدير النظام لاحقاً بتحديد باقي الصلاحيات.
                  </div>
                  <button
                    type="submit"
                    disabled={localBusy}
                    className="w-full bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white font-bold text-sm py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    {localBusy ? 'جاري إنشاء الحساب...' : 'إنشاء الحساب والدخول إلى مساحتي'}
                  </button>
                </form>
              )}
            </>
          )}

          <div className="pt-2 border-t border-slate-100">
            <PWAInstallButton variant="login" />
          </div>
        </div>
      </div>
    );
  }

  // Onboarding Mode 1: Admin Approval Required
  if (!dbUser && onboarding && onboarding.mode === 'APPROVAL_REQUIRED') {
    const isRejected = onboarding.status === 'REJECTED';
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4" dir="rtl">
        <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 shadow-sm p-7 space-y-5 text-center">
          <div
            className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto ${
              isRejected
                ? 'bg-rose-50 text-rose-600'
                : 'bg-amber-50 text-amber-600'
            }`}
          >
            {isRejected ? <Ban className="w-7 h-7" /> : <Clock className="w-7 h-7" />}
          </div>

          <div className="space-y-1.5">
            <h1 className="text-lg font-black text-slate-900">
              {isRejected
                ? 'تم رفض طلب الدخول'
                : 'طلب الإذن بالدخول قيد مراجعة مدير النظام'}
            </h1>
            <p className="text-xs text-slate-500 leading-relaxed">
              {isRejected
                ? 'لم تتم الموافقة على دخول هذا الحساب حالياً. يمكنك التواصل مع إدارة النظام أو إعادة إرسال طلب الإذن.'
                : 'تم إرسال طلب الإذن بدخولك إلى مدير النظام ليقوم بمراجعته وربط حسابك ببياناتك الوظيفية. سيتم فتح النظام تلقائياً فور الموافقة.'}
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3.5 text-right space-y-1">
            <div className="text-xs font-black text-slate-800">{onboarding.displayName}</div>
            <div className="text-[11px] text-slate-500 font-mono truncate">{onboarding.email}</div>
          </div>

          {onboardingMessage && (
            <div
              className={`text-xs font-bold rounded-xl p-3 flex items-center gap-2 text-right border ${
                onboardingMessage.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              {onboardingMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{onboardingMessage.text}</span>
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            {isRejected ? (
              <button
                type="button"
                disabled={onboardingBusy}
                onClick={handleRequestAdminApproval}
                className="w-full bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-60 text-white font-bold text-xs py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <Send className="w-4 h-4" />
                {onboardingBusy ? 'جاري إرسال الطلب...' : 'إعادة إرسال طلب الإذن'}
              </button>
            ) : (
              <button
                type="button"
                disabled={onboardingBusy}
                onClick={async () => {
                  setOnboardingBusy(true);
                  await refreshDbUser();
                  setOnboardingBusy(false);
                }}
                className="w-full bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-60 text-white font-bold text-xs py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${onboardingBusy ? 'animate-spin' : ''}`} />
                تحديث حالة الطلب الآن
              </button>
            )}

            <button
              type="button"
              onClick={signOutUser}
              className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              تسجيل الخروج
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Onboarding Mode 1B: Complete Mandatory Profile Registration (New Google Users)
  if (!dbUser && onboarding && onboarding.mode === 'COMPLETE_REGISTRATION') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4" dir="rtl">
        <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-7 space-y-5">
          <div className="text-center space-y-1.5">
            <div className="w-14 h-14 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center mx-auto">
              <UserPlus className="w-7 h-7" />
            </div>
            <h1 className="text-lg font-black text-slate-900">
              استكمال بيانات المستخدم الجديد
            </h1>
            <p className="text-xs text-slate-500 leading-relaxed">
              يرجى إدخال بياناتك الإجبارية لتفعيل حسابك بصلاحية قائمة «مساحتي» فقط لحين قيام مدير النظام بتحديد باقي الصلاحيات.
            </p>
          </div>

          {onboardingMessage && (
            <div
              className={`text-xs font-bold rounded-xl p-3 flex items-center gap-2 border ${
                onboardingMessage.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              {onboardingMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{onboardingMessage.text}</span>
            </div>
          )}

          <form onSubmit={handleCompleteGoogleRegistration} className="space-y-3 text-right">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                اسم الموظف ثلاثياً باللغة العربية *
              </label>
              <input
                type="text"
                required
                value={regFullName}
                onChange={(e) => setRegFullName(e.target.value)}
                placeholder="مثال: أحمد محمد علي"
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-teal-600"
              />
              {regFullName.trim().length > 0 && (() => {
                const check = validateArabicTripleName(regFullName);
                return (
                  <p
                    className={`mt-1 text-[11px] font-medium ${
                      check.valid ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {check.valid ? 'الاسم الثلاثي باللغة العربية صحيح' : check.error}
                  </p>
                );
              })()}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                البريد الإلكتروني (إجباري) *
              </label>
              <input
                type="email"
                required
                dir="ltr"
                autoComplete="email"
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-left font-mono focus:outline-none focus:border-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                اسم المستخدم للدخول (بالإنجليزية) *
              </label>
              <input
                type="text"
                required
                dir="ltr"
                autoComplete="username"
                value={regUsername}
                onChange={(e) => setRegUsername(e.target.value.replace(/\s+/g, ''))}
                placeholder="ahmed.ali"
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-left font-mono focus:outline-none focus:border-teal-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  كلمة المرور (8 أحرف+) *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  تأكيد كلمة المرور *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={regConfirm}
                  onChange={(e) => setRegConfirm(e.target.value)}
                  placeholder="••••••••"
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-teal-600"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={onboardingBusy}
              className="w-full bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white font-black text-xs py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition shadow-sm cursor-pointer"
            >
              <UserCheck className="w-4 h-4" />
              {onboardingBusy ? 'جاري حفظ البيانات...' : 'تأكيد البيانات والدخول إلى مساحتي'}
            </button>
          </form>

          <div className="pt-2 border-t border-slate-100 flex items-center justify-end">
            <button
              type="button"
              onClick={signOutUser}
              className="text-xs font-bold text-slate-500 hover:text-rose-600 flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              تسجيل الخروج
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Onboarding Mode 2: Self-Link to Existing Employee
  if (!dbUser && onboarding && onboarding.mode === 'SELF_LINK_EMPLOYEE') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4" dir="rtl">
        <div className="max-w-lg w-full bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-7 space-y-5">
          <div className="text-center space-y-1.5">
            <div className="w-14 h-14 rounded-2xl bg-sky-50 text-[#0284c7] flex items-center justify-center mx-auto">
              <UserCheck className="w-7 h-7" />
            </div>
            <h1 className="text-lg font-black text-slate-900">
              تأكيد هويتك وربط حسابك باسم الموظف
            </h1>
            <p className="text-xs text-slate-500 leading-relaxed">
              اختر اسمك من قائمة موظفي المركز للتأكد من وجودك وربط حساب Google الخاص بك ببياناتك وصلاحياتك.
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200/80 rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-black text-slate-800 truncate">
                {onboarding.displayName}
              </div>
              <div className="text-[11px] text-slate-500 font-mono truncate">
                {onboarding.email}
              </div>
            </div>
            <span className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-600 shrink-0">
              حساب Google جديد
            </span>
          </div>

          {onboardingMessage && (
            <div
              className={`text-xs font-bold rounded-xl p-3 flex items-center gap-2 border ${
                onboardingMessage.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              {onboardingMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{onboardingMessage.text}</span>
            </div>
          )}

          {onboarding.employees.length > 0 ? (
            <div className="space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={employeeSearch}
                  onChange={(e) => setEmployeeSearch(e.target.value)}
                  placeholder="ابحث باسمك أو القسم أو المسمى الوظيفي..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-3 py-2.5 text-xs text-slate-800 focus:outline-none focus:bg-white focus:border-[#0284c7] transition"
                />
              </div>

              <div className="max-h-64 overflow-y-auto border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {filteredOnboardingEmployees.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    لا يوجد موظف مطابق للبحث.
                  </div>
                ) : (
                  filteredOnboardingEmployees.map((emp) => {
                    const isSelected = selectedEmployeeId === emp.id;
                    return (
                      <button
                        key={emp.id}
                        type="button"
                        onClick={() => setSelectedEmployeeId(emp.id)}
                        className={`w-full p-3.5 text-right flex items-center justify-between gap-3 transition cursor-pointer ${
                          isSelected
                            ? 'bg-sky-50/90 border-r-4 border-r-[#0284c7]'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-black text-slate-900">
                              {emp.fullName}
                            </span>
                            {emp.matchScore >= 50 && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                                تطابق مقترح
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                            {emp.department && (
                              <span className="inline-flex items-center gap-1">
                                <Building2 className="w-3 h-3" />
                                {emp.department}
                              </span>
                            )}
                            {emp.jobTitle && <span>• {emp.jobTitle}</span>}
                          </div>
                        </div>
                        <div
                          className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'border-[#0284c7] bg-[#0284c7]'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {isSelected && <div className="w-2 h-2 rounded-full bg-white" />}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              <button
                type="button"
                disabled={!selectedEmployeeId || onboardingBusy}
                onClick={handleSelfLinkEmployee}
                className="w-full bg-[#0284c7] hover:bg-[#0369a1] disabled:bg-slate-200 disabled:text-slate-400 text-white font-black text-xs py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition shadow-sm cursor-pointer"
              >
                <UserCheck className="w-4 h-4" />
                {onboardingBusy
                  ? 'جاري ربط الحساب...'
                  : 'تأكيد وربط حسابي بالموظف المختار'}
              </button>
            </div>
          ) : (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-center space-y-1.5">
              <p className="text-xs font-bold text-amber-900">
                لا توجد أسماء موظفين غير مرتبطة متاحة حالياً في النظام
              </p>
              <p className="text-[11px] text-amber-700 leading-relaxed">
                يرجى التواصل مع إدارة الموارد البشرية لإضافتك كموظف أولاً، أو إرسال طلب إذن لمدير النظام.
              </p>
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={onboardingBusy}
              onClick={handleRequestAdminApproval}
              className="text-xs font-bold text-[#0284c7] hover:underline flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              اسمي غير موجود؟ أرسل طلب إذن لمدير النظام
            </button>

            <button
              type="button"
              onClick={signOutUser}
              className="text-xs font-bold text-slate-500 hover:text-rose-600 flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              تسجيل الخروج
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (dbUser && dbUser.isActive === false) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4" dir="rtl">
        <div className="max-w-md w-full bg-white rounded-2xl border border-rose-200 shadow-sm p-8 space-y-5 text-center">
          <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <Ban className="w-8 h-8" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-black text-slate-900">الحساب معطّل حالياً</h1>
            <p className="text-xs text-slate-500 leading-relaxed">
              تم إيقاف صلاحية دخول هذا الحساب ({user?.email || dbUser.email}) من قبل إدارة النظام. يرجى التواصل مع مدير النظام لإعادة التفعيل.
            </p>
          </div>
          <button
            onClick={signOutUser}
            className="w-full bg-slate-900 hover:bg-black text-white font-bold text-xs py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            تسجيل الخروج
          </button>
        </div>
      </div>
    );
  }

  return (
    <AuthContext.Provider value={authContextValue}>
      {children}
    </AuthContext.Provider>
  );
}
