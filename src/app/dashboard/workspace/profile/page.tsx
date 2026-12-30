'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  Briefcase,
  Building2,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Save,
  Shield,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { getAuthHeaders, onAnyAuthStateChanged } from '@/lib/firebase';
import { useAuth } from '@/components/AuthProvider';
import { getRoleMeta } from '@/lib/permissions';

interface OwnProfileData {
  id: string;
  fullName: string;
  username: string;
  email: string;
  phone: string;
  role: string;
  department: string;
  jobTitle: string;
  avatarUrl: string | null;
  hasLocalPassword: boolean;
  canEditUsername: boolean;
}

async function resizeImageToAvatarDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة'));
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => reject(new Error('الملف المختار ليس صورة صالحة'));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('تعذر معالجة الصورة'));
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export default function PersonalProfilePage() {
  const { dbUser, refreshDbUser } = useAuth();
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<OwnProfileData | null>(null);

  // Form states
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

  // Password form states
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);

  // Busy & feedback states
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/workspace/profile', { headers });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر تحميل بيانات الملف الشخصي',
        });
        return;
      }
      const p = data.profile as OwnProfileData;
      setProfile(p);
      setFullName(p.fullName || '');
      setUsername(p.username || '');
      setAvatarUrl(p.avatarUrl || null);
    } catch {
      setFeedback({
        type: 'error',
        text: 'حدث خطأ أثناء الاتصال بالخادم',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const unsub = onAnyAuthStateChanged((user) => {
      if (user && active) {
        loadProfile();
      } else if (active) {
        setLoading(false);
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [loadProfile]);

  const handleAvatarFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setFeedback({
        type: 'error',
        text: 'يرجى اختيار ملف صورة صالح (PNG أو JPG أو WEBP)',
      });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setFeedback({
        type: 'error',
        text: 'حجم الصورة كبير جداً (الحد الأقصى 10 ميجابايت)',
      });
      return;
    }

    setSavingAvatar(true);
    setFeedback(null);
    try {
      const dataUrl = await resizeImageToAvatarDataUrl(file);
      const headers = await getAuthHeaders();
      const res = await fetch('/api/workspace/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ action: 'profile', avatarUrl: dataUrl }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر حفظ الصورة الشخصية',
        });
        return;
      }
      if (data.profile) {
        setProfile(data.profile);
        setAvatarUrl(data.profile.avatarUrl || dataUrl);
      } else {
        setAvatarUrl(dataUrl);
      }
      await refreshDbUser();
      setFeedback({
        type: 'success',
        text: 'تم تحديث الصورة الشخصية بنجاح',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'حدث خطأ أثناء رفع الصورة الشخصية',
      });
    } finally {
      setSavingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setSavingAvatar(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/workspace/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ action: 'profile', avatarUrl: null }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر إزالة الصورة الشخصية',
        });
        return;
      }
      if (data.profile) setProfile(data.profile);
      setAvatarUrl(null);
      await refreshDbUser();
      setFeedback({
        type: 'success',
        text: 'تمت إزالة الصورة الشخصية',
      });
    } catch {
      setFeedback({
        type: 'error',
        text: 'حدث خطأ أثناء إزالة الصورة الشخصية',
      });
    } finally {
      setSavingAvatar(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = fullName.trim();
    if (trimmedName.length < 2) {
      setFeedback({
        type: 'error',
        text: 'يرجى إدخال اسم الظهور في النظام (حرفين على الأقل)',
      });
      return;
    }

    setSavingProfile(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const payload: Record<string, unknown> = {
        action: 'profile',
        fullName: trimmedName,
      };
      if (profile?.canEditUsername) {
        payload.username = username.trim().toLowerCase();
      }

      const res = await fetch('/api/workspace/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر حفظ بيانات الملف الشخصي',
        });
        return;
      }
      if (data.profile) {
        setProfile(data.profile);
        setFullName(data.profile.fullName || '');
        setUsername(data.profile.username || '');
      }
      await refreshDbUser();
      setFeedback({
        type: 'success',
        text: data?.message || 'تم تحديث بيانات الملف الشخصي بنجاح',
      });
    } catch {
      setFeedback({
        type: 'error',
        text: 'حدث خطأ أثناء حفظ البيانات',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (profile?.hasLocalPassword && !currentPassword) {
      setFeedback({
        type: 'error',
        text: 'يرجى إدخال كلمة المرور الحالية أولاً',
      });
      return;
    }
    if (newPassword.length < 8) {
      setFeedback({
        type: 'error',
        text: 'كلمة المرور الجديدة يجب أن لا تقل عن 8 أحرف',
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({
        type: 'error',
        text: 'كلمة المرور الجديدة وتأكيدها غير متطابقتين',
      });
      return;
    }

    setSavingPassword(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/workspace/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          action: 'password',
          currentPassword,
          newPassword,
          confirmPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر تغيير كلمة المرور',
        });
        return;
      }
      if (data.profile) {
        setProfile(data.profile);
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setFeedback({
        type: 'success',
        text: data?.message || 'تم تغيير كلمة المرور بنجاح',
      });
    } catch {
      setFeedback({
        type: 'error',
        text: 'حدث خطأ أثناء تحديث كلمة المرور',
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const roleLabel = profile
    ? getRoleMeta(profile.role).label
    : dbUser
      ? getRoleMeta(dbUser.role).label
      : 'موظف';

  return (
    <div className="p-5 sm:p-6 md:p-8 max-w-4xl mx-auto space-y-6" dir="rtl">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2.5">
            <UserIcon className="w-6 h-6 text-[#0284c7] shrink-0" />
            <span>الملف الشخصي</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            تعديل الصورة الشخصية واسم الظهور في النظام وكلمة المرور الخاصة بحسابك
          </p>
        </div>

        <Link
          href="/dashboard/workspace"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition"
        >
          <ArrowRight className="w-4 h-4" />
          <span>العودة إلى مساحتي</span>
        </Link>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border text-xs font-bold ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs font-bold text-slate-400">
          جاري تحميل بيانات الملف الشخصي...
        </div>
      ) : (
        <>
          {/* Profile Photo & Identity Card */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col sm:flex-row items-center sm:items-start gap-5">
            <div className="relative shrink-0">
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleAvatarFileChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={savingAvatar}
                onClick={() => avatarInputRef.current?.click()}
                title={avatarUrl ? 'تغيير الصورة الشخصية' : 'إضافة صورة شخصية'}
                className="group relative w-24 h-24 rounded-full overflow-hidden border-2 border-teal-200 bg-teal-50 flex items-center justify-center shadow-xs hover:border-teal-500 transition cursor-pointer disabled:opacity-60"
              >
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={fullName || 'الصورة الشخصية'}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-3xl font-black text-teal-700">
                    {(fullName || profile?.email || 'م').trim().charAt(0)}
                  </span>
                )}
                <div className="absolute inset-0 bg-slate-900/45 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                  {savingAvatar ? (
                    <Loader2 className="w-5 h-5 text-white animate-spin" />
                  ) : (
                    <Camera className="w-5 h-5 text-white" />
                  )}
                </div>
              </button>

              <button
                type="button"
                disabled={savingAvatar}
                onClick={() => avatarInputRef.current?.click()}
                title="تغيير الصورة الشخصية"
                className="absolute -bottom-0.5 -left-0.5 w-8 h-8 rounded-full bg-teal-600 hover:bg-teal-700 text-white border-2 border-white flex items-center justify-center shadow-sm transition cursor-pointer disabled:opacity-60"
              >
                {savingAvatar ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Camera className="w-4 h-4" />
                )}
              </button>
            </div>

            <div className="flex-1 min-w-0 text-center sm:text-right space-y-2">
              <div>
                <h2 className="text-xl font-black text-slate-900 truncate">
                  {profile?.fullName || fullName || 'المستخدم'}
                </h2>
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 text-xs text-slate-500 mt-1">
                  <span className="inline-flex items-center gap-1 font-bold text-teal-700">
                    <Shield className="w-3.5 h-3.5" />
                    {roleLabel}
                  </span>
                  {profile?.department && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="w-3.5 h-3.5 text-slate-400" />
                        {profile.department}
                      </span>
                    </>
                  )}
                  {profile?.jobTitle && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Briefcase className="w-3.5 h-3.5 text-slate-400" />
                        {profile.jobTitle}
                      </span>
                    </>
                  )}
                </div>
                {profile?.email && (
                  <div className="inline-flex items-center gap-1.5 text-xs text-slate-500 font-mono mt-1">
                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                    <span>{profile.email}</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                <button
                  type="button"
                  disabled={savingAvatar}
                  onClick={() => avatarInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition cursor-pointer disabled:opacity-50"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{avatarUrl ? 'تغيير الصورة الشخصية' : 'رفع صورة شخصية'}</span>
                </button>
                {avatarUrl && (
                  <button
                    type="button"
                    disabled={savingAvatar}
                    onClick={handleRemoveAvatar}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>إزالة الصورة</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Grid: Account Info + Change Password */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            {/* Display Name & Username Card */}
            <form
              onSubmit={handleSaveProfile}
              className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs"
            >
              <div className="px-5 py-4 border-b border-slate-100">
                <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <UserIcon className="w-4 h-4 text-[#0284c7]" />
                  <span>بيانات الحساب واسم الظهور</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  الاسم الذي يظهر في القائمة الجانبية والمهام والسجلات
                </p>
              </div>

              <div className="p-5 space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    اسم الظهور في النظام
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="اكتب اسمك الكامل كما يظهر في النظام"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-900 outline-none focus:border-[#0284c7]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      اسم المستخدم لتسجيل الدخول (Username)
                    </label>
                    {!profile?.canEditUsername && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500">
                        <Lock className="w-3 h-3" />
                        للقراءة فقط
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type="text"
                      dir="ltr"
                      value={username}
                      readOnly={!profile?.canEditUsername}
                      disabled={!profile?.canEditUsername}
                      onChange={(e) => {
                        if (profile?.canEditUsername) {
                          setUsername(e.target.value);
                        }
                      }}
                      placeholder="لم يتم تعيين اسم مستخدم بعد"
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-mono outline-none ${
                        profile?.canEditUsername
                          ? 'border-slate-200 bg-white text-slate-900 focus:border-[#0284c7]'
                          : 'border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed'
                      }`}
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1.5 flex items-center gap-1.5">
                    <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>
                      {profile?.canEditUsername
                        ? 'بصفتك مدير النظام العام يمكنك تعديل اسم المستخدم الخاص بك أو للموظفين من شاشة المستخدمين والصلاحيات.'
                        : 'لا يُسمح بتغيير اسم المستخدم إلا من قِبل مدير النظام فقط.'}
                    </span>
                  </p>
                </div>

                <div className="pt-1">
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-50 text-white text-xs sm:text-sm font-bold shadow-xs transition cursor-pointer"
                  >
                    {savingProfile ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4" />
                    )}
                    <span>حفظ التعديلات</span>
                  </button>
                </div>
              </div>
            </form>

            {/* Change Password Card */}
            <form
              onSubmit={handleChangePassword}
              className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs"
            >
              <div className="px-5 py-4 border-b border-slate-100">
                <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-teal-600" />
                  <span>
                    {profile?.hasLocalPassword
                      ? 'تغيير كلمة المرور'
                      : 'تعيين كلمة مرور للحساب'}
                  </span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {profile?.hasLocalPassword
                    ? 'أدخل كلمة المرور الحالية ثم اختر كلمة مرور جديدة قوية (8 أحرف على الأقل)'
                    : 'يمكنك تعيين كلمة مرور محلية لتسجيل الدخول باسم المستخدم بجانب حساب Google'}
                </p>
              </div>

              <div className="p-5 space-y-4">
                {profile?.hasLocalPassword && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      كلمة المرور الحالية
                    </label>
                    <div className="relative">
                      <input
                        type={showCurrentPw ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        placeholder="أدخل كلمة المرور الحالية"
                        className="w-full pr-3.5 pl-10 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 outline-none focus:border-teal-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCurrentPw((v) => !v)}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                        aria-label="إظهار أو إخفاء كلمة المرور"
                      >
                        {showCurrentPw ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    كلمة المرور الجديدة
                  </label>
                  <div className="relative">
                    <input
                      type={showNewPw ? 'text' : 'password'}
                      required
                      minLength={8}
                      maxLength={128}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="8 أحرف على الأقل"
                      className="w-full pr-3.5 pl-10 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 outline-none focus:border-teal-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPw((v) => !v)}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      aria-label="إظهار أو إخفاء كلمة المرور"
                    >
                      {showNewPw ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    تأكيد كلمة المرور الجديدة
                  </label>
                  <div className="relative">
                    <input
                      type={showConfirmPw ? 'text' : 'password'}
                      required
                      minLength={8}
                      maxLength={128}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="أعد كتابة كلمة المرور الجديدة"
                      className="w-full pr-3.5 pl-10 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 outline-none focus:border-teal-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPw((v) => !v)}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      aria-label="إظهار أو إخفاء كلمة المرور"
                    >
                      {showConfirmPw ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  {confirmPassword && newPassword !== confirmPassword && (
                    <p className="text-[11px] text-rose-600 font-semibold mt-1">
                      كلمتا المرور غير متطابقتين
                    </p>
                  )}
                </div>

                <div className="pt-1">
                  <button
                    type="submit"
                    disabled={savingPassword}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold shadow-xs transition cursor-pointer"
                  >
                    {savingPassword ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <KeyRound className="w-4 h-4" />
                    )}
                    <span>
                      {profile?.hasLocalPassword
                        ? 'تحديث كلمة المرور'
                        : 'حفظ كلمة المرور'}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </>
      )}
    </div>
  );
}
