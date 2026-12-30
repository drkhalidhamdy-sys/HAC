'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  Loader2,
  MapPin,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import {
  DEFAULT_GEO_ATTENDANCE_CONFIG,
  clampMaxAccuracyMeters,
  clampRadiusMeters,
  type GeoAttendanceConfig,
  type GeoAttendanceZone,
} from '@/lib/geofence-attendance';
import GeofenceMapView from '@/components/hr/GeofenceMapView';
import GeoAttendanceCheckInCard from '@/components/hr/GeoAttendanceCheckInCard';

interface RecentGeoPunchRow {
  id: string;
  employeeId: string | null;
  employeeName: string;
  department: string;
  deviceName: string;
  punchedAt: string;
  punchDate: string;
  punchType: string;
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  distanceMeters: number | null;
  zoneName: string | null;
  withinZone: boolean;
}

interface GeoAttendancePanelProps {
  onPunchRecorded?: () => void;
}

function formatDateTimeShort(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('ar-EG', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function GeoAttendancePanel({
  onPunchRecorded,
}: GeoAttendancePanelProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [capturingGps, setCapturingGps] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [mapsApiKey, setMapsApiKey] = useState('');
  const [config, setConfig] = useState<GeoAttendanceConfig>(
    DEFAULT_GEO_ATTENDANCE_CONFIG
  );
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [recentGeoPunches, setRecentGeoPunches] = useState<RecentGeoPunchRow[]>(
    []
  );
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/hr/geofence', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحميل إعدادات الموقع');
      const loadedConfig: GeoAttendanceConfig =
        data.config || DEFAULT_GEO_ATTENDANCE_CONFIG;
      setConfig(loadedConfig);
      setCanManage(Boolean(data.canManage));
      setMapsApiKey(typeof data.mapsApiKey === 'string' ? data.mapsApiKey : '');
      setRecentGeoPunches(
        Array.isArray(data.recentGeoPunches) ? data.recentGeoPunches : []
      );
      setSelectedZoneId((prev) => {
        if (prev && loadedConfig.zones.some((z) => z.id === prev)) return prev;
        return loadedConfig.zones[0]?.id || null;
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر تحميل إعدادات الموقع',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectedZone =
    config.zones.find((z) => z.id === selectedZoneId) ||
    config.zones[0] ||
    null;

  const updateZone = (
    zoneId: string,
    patch: Partial<GeoAttendanceZone>
  ) => {
    setConfig((prev) => ({
      ...prev,
      zones: prev.zones.map((z) => (z.id === zoneId ? { ...z, ...patch } : z)),
    }));
  };

  const handleAddZone = (lat = 30.0444, lng = 31.2357, defaultName?: string) => {
    const newId = `zone-${Date.now()}`;
    const zoneNumber = config.zones.length + 1;
    const newZone: GeoAttendanceZone = {
      id: newId,
      name:
        defaultName ||
        (zoneNumber === 1 ? 'المقر الرئيسي للمركز' : `فرع العمل ${zoneNumber}`),
      lat: Number(lat.toFixed(7)),
      lng: Number(lng.toFixed(7)),
      radiusMeters: 150,
      isActive: true,
    };
    setConfig((prev) => ({
      ...prev,
      enabled: true,
      zones: [...prev.zones, newZone],
    }));
    setSelectedZoneId(newId);
  };

  const handleRemoveZone = (zoneId: string) => {
    setConfig((prev) => {
      const nextZones = prev.zones.filter((z) => z.id !== zoneId);
      if (selectedZoneId === zoneId) {
        setSelectedZoneId(nextZones[0]?.id || null);
      }
      return { ...prev, zones: nextZones };
    });
  };

  const handleCaptureCurrentLocation = () => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      setFeedback({
        type: 'error',
        text: 'المتصفح لا يدعم التقاط الموقع الجغرافي (GPS)',
      });
      return;
    }
    setCapturingGps(true);
    setFeedback(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(7));
        const lng = Number(pos.coords.longitude.toFixed(7));
        if (selectedZone) {
          updateZone(selectedZone.id, { lat, lng });
        } else {
          handleAddZone(lat, lng, 'المقر الرئيسي للمركز');
        }
        setCapturingGps(false);
        setFeedback({
          type: 'success',
          text: `تم التقاط إحداثيات موقعك الحالي بنجاح (${lat}, ${lng}) — اضغط "حفظ الإعدادات" لتفعيلها`,
        });
      },
      (err) => {
        setCapturingGps(false);
        setFeedback({
          type: 'error',
          text:
            err.code === err.PERMISSION_DENIED
              ? 'تم رفض إذن الموقع الجغرافي — يرجى السماح بالوصول للموقع من إعدادات المتصفح'
              : 'تعذر التقاط موقعك الحالي عبر GPS — يمكنك النقر مباشرة على الخريطة لتحديد موقع المركز',
        });
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const handleMapClick = (lat: number, lng: number) => {
    if (!canManage) return;
    if (selectedZone) {
      updateZone(selectedZone.id, { lat, lng });
    } else {
      handleAddZone(lat, lng, 'المقر الرئيسي للمركز');
    }
  };

  const handleSaveConfig = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/hr/geofence', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(config),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر حفظ إعدادات الموقع الجغرافي');
      if (data.config) {
        setConfig(data.config);
      }
      setFeedback({
        type: 'success',
        text: data.message || 'تم حفظ إعدادات النطاق الجغرافي بنجاح',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر حفظ الإعدادات',
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs font-bold text-slate-400">
        جاري تحميل إعدادات التسجيل بالموقع الجغرافي...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Live Employee Self Check-In Card */}
      <GeoAttendanceCheckInCard
        onPunchSuccess={() => {
          loadData();
          if (onPunchRecorded) onPunchRecorded();
        }}
      />

      {/* Admin Geofence Configuration */}
      {canManage && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-teal-600" />
                إعدادات النطاق الجغرافي للمركز الطبي (Geofencing)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                انقر على الخريطة أو التقط موقعك الحالي لتحديد مقر المركز ونصف قطر الحضور المسموح به للموظفين
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={capturingGps}
                onClick={handleCaptureCurrentLocation}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-bold transition cursor-pointer disabled:opacity-50"
              >
                {capturingGps ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Crosshair className="w-3.5 h-3.5" />
                )}
                <span>التقاط موقعي الحالي كمقر للمركز</span>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={handleSaveConfig}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs transition cursor-pointer"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>حفظ الإعدادات</span>
              </button>
            </div>
          </div>

          <div className="p-5 space-y-5">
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

            {/* Global Toggle & Rules */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <label className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.enabled}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, enabled: e.target.checked }))
                  }
                  className="mt-0.5 w-4 h-4 accent-teal-600"
                />
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    تفعيل الحضور بالموقع الجغرافي
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    إتاحة زر تسجيل الحضور والانصراف بـ GPS للموظفين من مساحتي
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.requireHighAccuracy}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      requireHighAccuracy: e.target.checked,
                    }))
                  }
                  className="mt-0.5 w-4 h-4 accent-teal-600"
                />
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    اشتراط دقة GPS عالية
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    رفض الإحداثيات غير الدقيقة (الحد الأقصى ±{config.maxAccuracyMeters} متر)
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.allowOutsideWithWarning}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      allowOutsideWithWarning: e.target.checked,
                    }))
                  }
                  className="mt-0.5 w-4 h-4 accent-teal-600"
                />
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    السماح خارج النطاق مع تنبيه
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    عند التعطيل يُرفض التسجيل تلقائياً خارج الدائرة المحددة
                  </div>
                </div>
              </label>
            </div>

            {/* Interactive Google Maps Picker + Zone Editor */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Map Column */}
              <div className="lg:col-span-7 space-y-2">
                <GeofenceMapView
                  apiKey={mapsApiKey}
                  zones={config.zones}
                  selectedZoneId={selectedZone?.id || null}
                  editable={true}
                  heightClass="h-[360px] sm:h-[400px]"
                  onMapClick={handleMapClick}
                  onSelectZone={setSelectedZoneId}
                  onZoneCenterChange={(zoneId, lat, lng) =>
                    updateZone(zoneId, { lat, lng })
                  }
                  onZoneRadiusChange={(zoneId, radiusMeters) =>
                    updateZone(zoneId, { radiusMeters })
                  }
                />
                <p className="text-[11px] text-slate-500 px-1">
                  يمكنك النقر في أي مكان على الخريطة أو سحب الدبوس لتغيير موقع المركز، وسحب حدود الدائرة لتعديل نصف القطر المسموح.
                </p>
              </div>

              {/* Zones & Parameters Column */}
              <div className="lg:col-span-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-800">
                    مواقع العمل المعتمدة ({config.zones.length})
                  </span>
                  <button
                    type="button"
                    disabled={config.zones.length >= 10}
                    onClick={() =>
                      handleAddZone(
                        selectedZone?.lat ?? 30.0444,
                        selectedZone?.lng ?? 31.2357
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-[11px] font-bold cursor-pointer disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5 text-teal-600" />
                    إضافة فرع / موقع
                  </button>
                </div>

                {config.zones.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center space-y-2.5">
                    <MapPin className="w-7 h-7 text-teal-600 mx-auto" />
                    <div className="text-xs font-bold text-slate-800">
                      لم تتم إضافة موقع للمركز بعد
                    </div>
                    <p className="text-[11px] text-slate-500">
                      اضغط على &quot;التقاط موقعي الحالي كمقر للمركز&quot; أو انقر مباشرة على موقع المركز في الخريطة.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {config.zones.map((zone) => {
                        const isSelected = selectedZone?.id === zone.id;
                        return (
                          <div
                            key={zone.id}
                            onClick={() => setSelectedZoneId(zone.id)}
                            className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-xs cursor-pointer transition ${
                              isSelected
                                ? 'border-sky-500 bg-sky-50/60'
                                : 'border-slate-200 bg-white hover:bg-slate-50'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 truncate">
                                {zone.name}
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono">
                                {zone.radiusMeters} متر · {zone.lat.toFixed(4)},{' '}
                                {zone.lng.toFixed(4)}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemoveZone(zone.id);
                              }}
                              title="حذف الموقع"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    {selectedZone && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            اسم الموقع / الفرع
                          </label>
                          <input
                            type="text"
                            value={selectedZone.name}
                            onChange={(e) =>
                              updateZone(selectedZone.id, {
                                name: e.target.value,
                              })
                            }
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-900 outline-none focus:border-teal-600"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              خط العرض (Latitude)
                            </label>
                            <input
                              type="number"
                              step="0.000001"
                              dir="ltr"
                              value={selectedZone.lat}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                if (Number.isFinite(val)) {
                                  updateZone(selectedZone.id, { lat: val });
                                }
                              }}
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-900 outline-none focus:border-teal-600"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              خط الطول (Longitude)
                            </label>
                            <input
                              type="number"
                              step="0.000001"
                              dir="ltr"
                              value={selectedZone.lng}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                if (Number.isFinite(val)) {
                                  updateZone(selectedZone.id, { lng: val });
                                }
                              }}
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-900 outline-none focus:border-teal-600"
                            />
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 mb-1">
                            <span>نصف قطر النطاق المسموح (متر)</span>
                            <span className="font-mono text-teal-700">
                              {selectedZone.radiusMeters} متر
                            </span>
                          </div>
                          <input
                            type="range"
                            min={20}
                            max={1000}
                            step={10}
                            value={Math.min(1000, selectedZone.radiusMeters)}
                            onChange={(e) =>
                              updateZone(selectedZone.id, {
                                radiusMeters: clampRadiusMeters(e.target.value),
                              })
                            }
                            className="w-full accent-teal-600"
                          />
                          <div className="flex items-center gap-2 mt-1.5">
                            <input
                              type="number"
                              min={20}
                              max={5000}
                              dir="ltr"
                              value={selectedZone.radiusMeters}
                              onChange={(e) =>
                                updateZone(selectedZone.id, {
                                  radiusMeters: clampRadiusMeters(
                                    e.target.value,
                                    selectedZone.radiusMeters
                                  ),
                                })
                              }
                              className="w-28 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono outline-none focus:border-teal-600"
                            />
                            <span className="text-[11px] text-slate-500">
                              (من 20 حتى 5000 متر)
                            </span>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            أقصى هامش خطأ مسموح لدقة GPS (متر)
                          </label>
                          <input
                            type="number"
                            min={30}
                            max={2000}
                            dir="ltr"
                            value={config.maxAccuracyMeters}
                            onChange={(e) =>
                              setConfig((prev) => ({
                                ...prev,
                                maxAccuracyMeters: clampMaxAccuracyMeters(
                                  e.target.value,
                                  prev.maxAccuracyMeters
                                ),
                              }))
                            }
                            className="w-28 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono outline-none focus:border-teal-600"
                          />
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Recent GPS Attendance Logs */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-sm font-black text-slate-900">
            أحدث حركات الحضور والانصراف بالموقع الجغرافي
          </h3>
          <span className="text-xs font-mono text-slate-500">
            {recentGeoPunches.length} حركة
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="p-3 font-bold">الموظف</th>
                <th className="p-3 font-bold">الحركة</th>
                <th className="p-3 font-bold">الوقت</th>
                <th className="p-3 font-bold">الموقع / النطاق</th>
                <th className="p-3 font-bold">المسافة</th>
                <th className="p-3 font-bold">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentGeoPunches.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-400">
                    لم تُسجَّل حركات حضور بالموقع الجغرافي بعد.
                  </td>
                </tr>
              ) : (
                recentGeoPunches.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="p-3">
                      <div className="font-bold text-slate-900">
                        {row.employeeName}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {row.department}
                      </div>
                    </td>
                    <td className="p-3 font-bold">
                      {row.punchType === 'CHECK_OUT' ? (
                        <span className="text-sky-700">انصراف</span>
                      ) : (
                        <span className="text-emerald-700">حضور</span>
                      )}
                    </td>
                    <td className="p-3 font-mono text-slate-700">
                      {formatDateTimeShort(row.punchedAt)}
                    </td>
                    <td className="p-3 text-slate-700">
                      <div>{row.zoneName || row.deviceName}</div>
                      {row.lat != null && row.lng != null && (
                        <div className="text-[10px] font-mono text-slate-400" dir="ltr">
                          {row.lat.toFixed(5)}, {row.lng.toFixed(5)}
                          {row.accuracy != null ? ` (±${row.accuracy}m)` : ''}
                        </div>
                      )}
                    </td>
                    <td className="p-3 font-mono font-bold text-slate-800">
                      {row.distanceMeters != null ? `${row.distanceMeters} متر` : '—'}
                    </td>
                    <td className="p-3">
                      {row.withinZone ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          داخل النطاق
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-700 font-bold">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          خارج النطاق
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
