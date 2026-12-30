'use client';

import { useEffect, useRef } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  Circle,
  useMap,
  type MapMouseEvent,
} from '@vis.gl/react-google-maps';
import type { GeoAttendanceZone } from '@/lib/geofence-attendance';
import { MapPin } from 'lucide-react';

interface GeofenceMapViewProps {
  apiKey: string;
  zones: GeoAttendanceZone[];
  selectedZoneId?: string | null;
  userLocation?: { lat: number; lng: number; accuracy?: number | null } | null;
  withinZone?: boolean | null;
  editable?: boolean;
  heightClass?: string;
  onMapClick?: (lat: number, lng: number) => void;
  onZoneCenterChange?: (zoneId: string, lat: number, lng: number) => void;
  onZoneRadiusChange?: (zoneId: string, radiusMeters: number) => void;
  onSelectZone?: (zoneId: string) => void;
}

const DEFAULT_FALLBACK_CENTER = { lat: 30.0444, lng: 31.2357 }; // Cairo default view when no zone is set yet

function MapCameraSync({
  targetLat,
  targetLng,
  targetZoom,
}: {
  targetLat: number;
  targetLng: number;
  targetZoom: number;
}) {
  const map = useMap();
  const lastKeyRef = useRef<string>('');

  useEffect(() => {
    if (!map) return;
    const key = `${targetLat.toFixed(5)},${targetLng.toFixed(5)},${targetZoom}`;
    if (lastKeyRef.current === key) return;
    lastKeyRef.current = key;
    map.panTo({ lat: targetLat, lng: targetLng });
    if (typeof map.getZoom === 'function') {
      const currentZoom = map.getZoom() ?? 15;
      if (Math.abs(currentZoom - targetZoom) >= 2) {
        map.setZoom(targetZoom);
      }
    }
  }, [map, targetLat, targetLng, targetZoom]);

  return null;
}

export default function GeofenceMapView({
  apiKey,
  zones,
  selectedZoneId = null,
  userLocation = null,
  withinZone = null,
  editable = false,
  heightClass = 'h-[340px] sm:h-[380px]',
  onMapClick,
  onZoneCenterChange,
  onZoneRadiusChange,
  onSelectZone,
}: GeofenceMapViewProps) {
  const resolvedKey =
    apiKey?.trim() ||
    (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '').trim();

  const selectedZone =
    zones.find((z) => z.id === selectedZoneId) ||
    zones.find((z) => z.isActive) ||
    zones[0] ||
    null;

  const targetLat =
    selectedZone?.lat ?? userLocation?.lat ?? DEFAULT_FALLBACK_CENTER.lat;
  const targetLng =
    selectedZone?.lng ?? userLocation?.lng ?? DEFAULT_FALLBACK_CENTER.lng;
  const targetZoom = selectedZone
    ? selectedZone.radiusMeters > 600
      ? 14
      : selectedZone.radiusMeters > 200
        ? 16
        : 17
    : userLocation
      ? 16
      : 12;

  const handleMapClick = (event: MapMouseEvent) => {
    if (!editable || !onMapClick) return;
    const latLng = event.detail.latLng;
    if (!latLng) return;
    onMapClick(Number(latLng.lat.toFixed(7)), Number(latLng.lng.toFixed(7)));
  };

  if (!resolvedKey) {
    return (
      <div
        className={`${heightClass} w-full rounded-2xl border border-slate-200 bg-slate-50 flex flex-col items-center justify-center p-6 text-center gap-2`}
      >
        <div className="w-11 h-11 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center">
          <MapPin className="w-5 h-5" />
        </div>
        <div className="text-sm font-bold text-slate-800">
          معاينة الخريطة غير متاحة مؤقتاً
        </div>
        <p className="text-xs text-slate-500 max-w-sm">
          يمكنك المتابعة باستخدام إحداثيات GPS المباشرة وتحديد موقعك الحالي، وسيتم التحقق من المسافة تلقائياً على الخادم.
        </p>
      </div>
    );
  }

  return (
    <div
      className={`${heightClass} w-full rounded-2xl overflow-hidden border border-slate-200 relative bg-slate-100`}
    >
      <APIProvider
        apiKey={resolvedKey}
        language="ar"
        region="EG"
        libraries={['marker']}
      >
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={{ lat: targetLat, lng: targetLng }}
          defaultZoom={targetZoom}
          gestureHandling="greedy"
          streetViewControl={false}
          mapTypeControl={true}
          fullscreenControl={true}
          onClick={handleMapClick}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          style={{ width: '100%', height: '100%' }}
        >
          <MapCameraSync
            targetLat={targetLat}
            targetLng={targetLng}
            targetZoom={targetZoom}
          />

          {zones.map((zone) => {
            const isSelected = selectedZone?.id === zone.id;
            const strokeColor = !zone.isActive
              ? '#94a3b8'
              : withinZone === true
                ? '#059669'
                : withinZone === false
                  ? '#e11d48'
                  : isSelected
                    ? '#0284c7'
                    : '#0d9488';
            const fillColor = !zone.isActive
              ? '#cbd5e1'
              : withinZone === true
                ? '#10b981'
                : withinZone === false
                  ? '#f43f5e'
                  : isSelected
                    ? '#0ea5e9'
                    : '#14b8a6';

            return (
              <div key={zone.id}>
                <Circle
                  center={{ lat: zone.lat, lng: zone.lng }}
                  radius={zone.radiusMeters}
                  strokeColor={strokeColor}
                  strokeOpacity={0.9}
                  strokeWeight={isSelected ? 2.5 : 1.5}
                  fillColor={fillColor}
                  fillOpacity={0.18}
                  clickable={editable}
                  editable={editable && isSelected}
                  draggable={false}
                  onClick={() => {
                    if (onSelectZone) onSelectZone(zone.id);
                  }}
                  onRadiusChanged={(newRadius) => {
                    if (editable && isSelected && onZoneRadiusChange) {
                      const clamped = Math.max(
                        20,
                        Math.min(5000, Math.round(newRadius))
                      );
                      onZoneRadiusChange(zone.id, clamped);
                    }
                  }}
                />

                <AdvancedMarker
                  position={{ lat: zone.lat, lng: zone.lng }}
                  title={zone.name}
                  draggable={editable && isSelected}
                  onClick={() => {
                    if (onSelectZone) onSelectZone(zone.id);
                  }}
                  onDragEnd={(ev) => {
                    if (!editable || !onZoneCenterChange || !ev.latLng) return;
                    onZoneCenterChange(
                      zone.id,
                      Number(ev.latLng.lat().toFixed(7)),
                      Number(ev.latLng.lng().toFixed(7))
                    );
                  }}
                >
                  <Pin
                    background={isSelected ? '#0284c7' : '#0f766e'}
                    borderColor="#ffffff"
                    glyphColor="#ffffff"
                    scale={isSelected ? 1.15 : 1}
                  />
                </AdvancedMarker>
              </div>
            );
          })}

          {userLocation && (
            <AdvancedMarker
              position={{ lat: userLocation.lat, lng: userLocation.lng }}
              title="موقعك الحالي"
            >
              <div className="relative flex items-center justify-center">
                <span className="absolute w-7 h-7 rounded-full bg-sky-500/35 animate-ping" />
                <span className="relative w-4 h-4 rounded-full bg-sky-600 border-2 border-white shadow-md" />
              </div>
            </AdvancedMarker>
          )}
        </GoogleMap>
      </APIProvider>
    </div>
  );
}
