'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Compass,
  Loader2,
  LogIn,
  LogOut,
  MapPin,
  Navigation,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { getAuthHeaders, onAnyAuthStateChanged } from '@/lib/firebase';
import {
  evaluateLocationAgainstZones,
  type GeoAttendanceConfig,
} from '@/lib/geofence-attendance';
import GeofenceMapView from '@/components/hr/GeofenceMapView';

interface TodayAttendanceState {
  checkInAt: string | null;
  checkOutAt: string | null;
  workedMinutes: number;
  lateMinutes: number;
  overtimeMinutes: number;
  status: string;
  source: string | null;
  deviceName: string | null;
}

interface GeoAttendanceCheckInCardProps {
  compact?: boolean;
  onPunchSuccess?: () => void;
}

function formatTimeShort(iso: string | null): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
}

function formatMinutesHm(min: number): string {
  if (!min || min <= 0) return '—';
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m} د`;
  return m > 0 ? `${h} س ${m} د` : `${h} س`;
}

export default function GeoAttendanceCheckInCard({
  compact = false,
  onPunchSuccess,
}: GeoAttendanceCheckInCardProps) {
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<GeoAttendanceConfig | null>(null);
  const [mapsApiKey, setMapsApiKey] = useState('');
  const [todayAttendance, setTodayAttendance] =
    useState<TodayAttendanceState | null>(null);
  const [canManage, setCanManage] = useState(false);

  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [userLocation, setUserLocation] = useState<{
    lat: number;
    lng: number;
    accuracy: number | null;
    capturedAt: string;
  } | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [showMap, setShowMap] = useState(!compact);

  const loadGeoState = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/hr/geofence', { headers });
      const data = await res.json();
      if (!res.ok) return;
      setConfig(data.config || null);
      setMapsApiKey(typeof data.mapsApiKey === 'string' ? data.mapsApiKey : '');
      setTodayAttendance(data.todayAttendance || null);
      setCanManage(Boolean(data.canManage));
    } catch (err) {
      console.error('Failed to load geo attendance state:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const unsub = onAnyAuthStateChanged((user) => {
      if (user && active) {
        loadGeoState();
      } else if (active) {
        setLoading(false);
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [loadGeoState]);

  const evaluation = useMemo(() => {
    if (!config || !userLocation) return null;
    return evaluateLocationAgainstZones(
      userLocation.lat,
      userLocation.lng,
      userLocation.accuracy,
      config
    );
  }, [config, userLocation]);

  const requestCurrentLocation = useCallback(
    (): Promise<{ lat: number; lng: number; accuracy: number | null }> => {
      return new Promise((resolve, reject) => {
        if (typeof window === 'undefined' || !navigator.geolocation) {
          reject(
            new Error(
              'المتصفح لا يدعم خدمة تحديد الموقع الجغرافي (GPS) — يرجى استخدام متصفح حديث'
            )
          );
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const coords = {
              lat: Number(pos.coords.latitude.toFixed(7)),
              lng: Number(pos.coords.longitude.toFixed(7)),
              accuracy: Number.isFinite(pos.coords.accuracy)
                ? Math.round(pos.coords.accuracy)
                : null,
            };
            resolve(coords);
          },
          (err) => {
            if (err.code === err.PERMISSION_DENIED) {
              reject(
                new Error(
                  'تم رفض إذن الوصول للموقع الجغرافي — يرجى السماح للموقع من إعدادات المتصفح ثم المحاولة مجدداً'
                )
              );
            } else if (err.code === err.POSITION_UNAVAILABLE) {
              reject(
                new Error(
                  'تعذر التقاط إشارة GPS حالياً — تأكد من تفعيل خدمة الموقع (Location) على الجهاز'
                )
              );
            } else {
              reject(
                new Error(
                  'انتهت مهلة تحديد الموقع — يرجى المحاولة مرة أخرى في مكان بإشارة GPS أوضح'
                )
              );
            }
          },
          {
            enableHighAccuracy: config?.requireHighAccuracy !== false,
            timeout: 15000,
            maximumAge: 0,
          }
        );
      });
    },
    [config?.requireHighAccuracy]
  );

  const handleLocateOnly = async () => {
    setLocating(true);
    setLocationError(null);
    setFeedback(null);
    try {
      const coords = await requestCurrentLocation();
      setUserLocation({
        ...coords,
        capturedAt: new Date().toISOString(),
      });
      setShowMap(true);
    } catch (err) {
      setLocationError(
        err instanceof Error ? err.message : 'تعذر تحديد موقعك الحالي'
      );
    } finally {
      setLocating(false);
    }
  };

  const handlePunch = async (punchType: 'CHECK_IN' | 'CHECK_OUT') => {
    setSubmitting(true);
    setLocationError(null);
    setFeedback(null);
    try {
      const coords = await requestCurrentLocation();
      setUserLocation({
        ...coords,
        capturedAt: new Date().toISOString(),
      });

      const headers = await getAuthHeaders();
      const res = await fetch('/api/hr/geofence/punch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          lat: coords.lat,
          lng: coords.lng,
          accuracy: coords.accuracy,
          punchType,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر تسجيل الحركة بالموقع الجغرافي',
        });
        return;
      }

      if (data?.attendance) {
        setTodayAttendance(data.attendance);
      } else {
        await loadGeoState();
      }

      setFeedback({
        type: 'success',
        text:
          data?.message ||
          (punchType === 'CHECK_IN'
            ? 'تم تسجيل الحضور بالموقع الجغرافي بنجاح'
            : 'تم تسجيل الانصراف بالموقع الجغرافي بنجاح'),
      });
      if (onPunchSuccess) onPunchSuccess();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'حدث خطأ أثناء تسجيل الحضور بالموقع';
      setFeedback({ type: 'error', text: msg });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-5 animate-pulse space-y-3">
        <div className="h-4 w-48 bg-slate-200 rounded" />
        <div className="h-10 w-full bg-slate-100 rounded-xl" />
      </div>
    );
  }

  // Hide compact widget on workspace if disabled by HR and user isn't an HR manager
  if (compact && config && !config.enabled && !canManage) {
    return null;
  }

  const activeZones = (config?.zones || []).filter((z) => z.isActive);
  const isReady = Boolean(config?.enabled && activeZones.length > 0);
  const hasCheckedIn = Boolean(todayAttendance?.checkInAt);
  const hasCheckedOut = Boolean(todayAttendance?.checkOutAt);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
      <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center shrink-0">
            <MapPin className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-black text-slate-900">
              تسجيل الحضور والانصراف بالموقع الجغرافي (GPS)
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              يتم التحقق من وجودك داخل النطاق الجغرافي المعتمد للمركز الطبي فقط عند الضغط على الزر
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {activeZones.length > 0 && (
            <button
              type="button"
              onClick={() => setShowMap((v) => !v)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer transition"
            >
              {showMap ? 'إخفاء الخريطة' : 'عرض الخريطة'}
            </button>
          )}
          <button
            type="button"
            onClick={loadGeoState}
            title="تحديث حالة اليوم"
            className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="p-5 space-y-4">
        {/* Today's live attendance summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
            <div className="text-[11px] text-slate-500 font-semibold">وقت الحضور</div>
            <div className="text-base font-black text-emerald-700 font-mono tabular-nums mt-0.5">
              {formatTimeShort(todayAttendance?.checkInAt || null)}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
            <div className="text-[11px] text-slate-500 font-semibold">وقت الانصراف</div>
            <div className="text-base font-black text-sky-700 font-mono tabular-nums mt-0.5">
              {formatTimeShort(todayAttendance?.checkOutAt || null)}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
            <div className="text-[11px] text-slate-500 font-semibold">ساعات العمل</div>
            <div className="text-base font-black text-slate-800 font-mono tabular-nums mt-0.5">
              {formatMinutesHm(todayAttendance?.workedMinutes || 0)}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
            <div className="text-[11px] text-slate-500 font-semibold">الحالة</div>
            <div className="text-xs font-extrabold mt-1 flex items-center gap-1">
              {hasCheckedOut ? (
                <span className="text-sky-700">تم تسجيل الانصراف</span>
              ) : hasCheckedIn ? (
                <span className="text-emerald-700">
                  {todayAttendance?.lateMinutes && todayAttendance.lateMinutes > 0
                    ? `حاضر (تأخير ${todayAttendance.lateMinutes} د)`
                    : 'حاضر حالياً'}
                </span>
              ) : (
                <span className="text-slate-500">لم يتم تسجيل الحضور بعد</span>
              )}
            </div>
          </div>
        </div>

        {/* Status notice if not yet configured */}
        {!config?.enabled ? (
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs font-semibold text-amber-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
            <span>
              تسجيل الحضور بالموقع الجغرافي متوقف حالياً من إعدادات الموارد البشرية.
            </span>
          </div>
        ) : activeZones.length === 0 ? (
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs font-semibold text-amber-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
            <span>
              لم يتم تحديد إحداثيات المركز الطبي بعد. يرجى من إدارة الموارد البشرية تحديد موقع المركز ونطاق الحضور المسموح من صفحة الحضور والانصراف.
            </span>
          </div>
        ) : null}

        {/* Live GPS evaluation banner */}
        {evaluation && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs font-bold flex flex-wrap items-center justify-between gap-2 ${
              evaluation.withinZone
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : evaluation.allowed
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {evaluation.withinZone ? (
                <ShieldCheck className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{evaluation.reason}</span>
            </div>
            {userLocation?.accuracy != null && (
              <span className="font-mono text-[11px] opacity-80">
                دقة GPS: ±{userLocation.accuracy} م
              </span>
            )}
          </div>
        )}

        {locationError && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-bold text-rose-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{locationError}</span>
          </div>
        )}

        {feedback && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs font-bold flex items-center gap-2 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={!isReady || submitting}
            onClick={() => handlePunch('CHECK_IN')}
            className="flex-1 min-w-[170px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold shadow-xs transition cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <LogIn className="w-4 h-4" />
            )}
            <span>تسجيل الحضور بالموقع</span>
          </button>

          <button
            type="button"
            disabled={!isReady || submitting || !hasCheckedIn}
            onClick={() => handlePunch('CHECK_OUT')}
            className="flex-1 min-w-[170px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-50 text-white text-xs sm:text-sm font-bold shadow-xs transition cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <LogOut className="w-4 h-4" />
            )}
            <span>تسجيل الانصراف بالموقع</span>
          </button>

          <button
            type="button"
            disabled={locating || submitting}
            onClick={handleLocateOnly}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition cursor-pointer disabled:opacity-50"
          >
            {locating ? (
              <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
            ) : (
              <Navigation className="w-4 h-4 text-teal-600" />
            )}
            <span>فحص موقعي الآن</span>
          </button>
        </div>

        {/* Optional live map preview */}
        {showMap && activeZones.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <GeofenceMapView
              apiKey={mapsApiKey}
              zones={activeZones}
              userLocation={userLocation}
              withinZone={evaluation ? evaluation.withinZone : null}
              heightClass={compact ? 'h-[250px]' : 'h-[300px]'}
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 px-1">
              <span className="flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5 text-teal-600" />
                الدائرة الملوّنة تمثل النطاق الجغرافي المسموح لتسجيل الحضور
              </span>
              {activeZones[0] && (
                <span className="font-mono">
                  النطاق: {activeZones[0].radiusMeters} متر
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
