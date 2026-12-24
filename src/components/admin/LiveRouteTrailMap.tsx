'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import 'leaflet/dist/leaflet.css';
import type * as LeafletNS from 'leaflet';
import { FastForward, Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react';

export interface RoutePingPoint {
  id: string;
  lat: number;
  lng: number;
  speed: number;
  accuracy: number;
  battery_pct: number;
  recorded_at: string;
}

export interface RouteStopMarker {
  id: string;
  lat: number;
  lng: number;
  label: string;
  durationMins: number;
  arrivedAt: string;
  isCurrent: boolean;
}

interface LiveRouteTrailMapProps {
  deviceName: string;
  pointsDesc: RoutePingPoint[];
  stops: RouteStopMarker[];
}

function distMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function calcBearingDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const dLng = toRad(lng2 - lng1);
  const y = Math.sin(dLng) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

function inferInstantMode(speedKmh: number): string {
  if (speedKmh < 1.5) return 'Stationary / Parked';
  if (speedKmh < 6.5) return 'Walking';
  if (speedKmh < 14) return 'E-Rickshaw / Cycle';
  if (speedKmh <= 38) return 'Auto / City Bus';
  return 'Cab / Bike / Highway';
}

export function LiveRouteTrailMap({ deviceName, pointsDesc, stops }: LiveRouteTrailMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletNS.Map | null>(null);
  const LRef = useRef<typeof LeafletNS | null>(null);
  const trailLayerRef = useRef<LeafletNS.LayerGroup | null>(null);
  const markerRef = useRef<LeafletNS.Marker | null>(null);

  const ascPoints = useMemo(() => {
    const sorted = [...pointsDesc].sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));
    // Compute cumulative distance & segment speed cleanly
    let cumMeters = 0;
    return sorted.map((p, idx) => {
      let bearing = 0;
      let segKmh = p.speed > 0 && p.speed < 60 ? Number((p.speed * 3.6).toFixed(1)) : 0;
      if (idx > 0) {
        const prev = sorted[idx - 1];
        const d = distMeters(prev.lat, prev.lng, p.lat, p.lng);
        if (d >= 10 && d <= 200_000) {
          cumMeters += d;
          bearing = calcBearingDeg(prev.lat, prev.lng, p.lat, p.lng);
          if (segKmh === 0 && d > 25) {
            const dtHrs = Math.max(
              (Date.parse(p.recorded_at) - Date.parse(prev.recorded_at)) / 3600_000,
              0.005
            );
            segKmh = Number(Math.min(110, d / 1000 / dtHrs).toFixed(1));
          }
        }
      }
      return {
        ...p,
        cumKm: Number((cumMeters / 1000).toFixed(2)),
        bearing,
        speedKmh: segKmh
      };
    });
  }, [pointsDesc]);

  const [cursorIdx, setCursorIdx] = useState<number>(0);
  const [followLive, setFollowLive] = useState<boolean>(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<1 | 2 | 4>(1);
  const [showStops, setShowStops] = useState(true);
  const [mapReady, setMapReady] = useState(false);

  const latestPointId = ascPoints[ascPoints.length - 1]?.id || '';
  const latestPointRecordedAt = ascPoints[ascPoints.length - 1]?.recorded_at || '';

  // Snap to latest live point whenever a new coordinate arrives (works even at 800/1500 cap!)
  useEffect(() => {
    if (!isPlaying && followLive && ascPoints.length > 0) {
      setCursorIdx(ascPoints.length - 1);
    }
  }, [latestPointId, latestPointRecordedAt, ascPoints.length, isPlaying, followLive]);

  // Animated vehicle replay loop
  useEffect(() => {
    if (!isPlaying || ascPoints.length < 2) return;
    const intervalMs = playbackSpeed === 4 ? 280 : playbackSpeed === 2 ? 550 : 950;
    const t = setInterval(() => {
      setCursorIdx((prev) => {
        if (prev >= ascPoints.length - 1) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => clearInterval(t);
  }, [isPlaying, playbackSpeed, ascPoints.length]);

  // Initialize Leaflet map once on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!containerRef.current || mapRef.current) return;
      const L = await import('leaflet');
      if (cancelled || !containerRef.current) return;
      LRef.current = L;

      const initPt = ascPoints[ascPoints.length - 1] || { lat: 28.514, lng: 77.224 };
      const map = L.map(containerRef.current, {
        center: [initPt.lat, initPt.lng],
        zoom: 15,
        zoomControl: false,
        attributionControl: false
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19
      }).addTo(map);

      trailLayerRef.current = L.layerGroup().addTo(map);
      mapRef.current = map;
      setMapReady(true);
    })();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      trailLayerRef.current = null;
      markerRef.current = null;
      setMapReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const safeIdx = Math.min(cursorIdx, Math.max(0, ascPoints.length - 1));
  const currentPt = ascPoints[safeIdx] || null;
  const originPt = ascPoints[0] || null;

  // Draw glowing green road polyline + Stop 'P' markers + Moving Vehicle Icon with floating green callout bubble
  useEffect(() => {
    const L = LRef.current;
    const map = mapRef.current;
    const layer = trailLayerRef.current;
    if (!mapReady || !L || !map || !layer || ascPoints.length === 0 || !currentPt) return;

    layer.clearLayers();

    // 1. Full day faint path (for reference during replay)
    const fullCoords = ascPoints.map((p) => [p.lat, p.lng] as [number, number]);
    if (fullCoords.length >= 2) {
      L.polyline(fullCoords, {
        color: '#94A3B8',
        weight: 4,
        opacity: 0.45,
        dashArray: '6 8'
      }).addTo(layer);
    }

    // 2. Active traversed glowing green route trail up to cursorIdx
    const activeCoords = ascPoints.slice(0, safeIdx + 1).map((p) => [p.lat, p.lng] as [number, number]);
    if (activeCoords.length >= 2) {
      // Soft outer green glow
      L.polyline(activeCoords, {
        color: '#10B981',
        weight: 10,
        opacity: 0.28,
        lineCap: 'round',
        lineJoin: 'round'
      }).addTo(layer);
      // Crisp bright inner green road trail
      L.polyline(activeCoords, {
        color: '#16A34A',
        weight: 4.5,
        opacity: 0.96,
        lineCap: 'round',
        lineJoin: 'round'
      }).addTo(layer);
    }

    // 3. Start Origin pin
    if (originPt) {
      const startIcon = L.divIcon({
        className: 'securecomm-start-pin',
        html: `<div style="width:14px;height:14px;border-radius:9999px;background:#EF4444;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.45);"></div>`,
        iconSize: [14, 14],
        iconAnchor: [7, 7]
      });
      L.marker([originPt.lat, originPt.lng], { icon: startIcon }).addTo(layer);
    }

    // 4. Stop 'P' markers (orange-white circular P badges just like reference screenshot)
    if (showStops) {
      stops.forEach((st, idx) => {
        const num = stops.length - idx;
        const pIcon = L.divIcon({
          className: 'securecomm-stop-p',
          html: `<div style="display:flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:9999px;background:#fff;border:2.5px solid #EA580C;color:#EA580C;font-weight:900;font-size:11px;box-shadow:0 2px 8px rgba(0,0,0,0.3);">P</div>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12]
        });
        const arriveT = new Date(st.arrivedAt).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit'
        });
        const m = L.marker([st.lat, st.lng], { icon: pIcon }).addTo(layer);
        m.bindPopup(
          `<div style="font-family:sans-serif;font-size:12px;"><strong>Stop #${num}: ${st.label}</strong><br/>Arrived: ${arriveT}<br/>Stay: ${st.durationMins} mins</div>`
        );
      });
    }

    // 5. Rotating Green Vehicle / Auto-Bus / Person Marker + Floating Green Callout Bubble!
    const airFromOriginKm = originPt
      ? Number((distMeters(originPt.lat, originPt.lng, currentPt.lat, currentPt.lng) / 1000).toFixed(2))
      : 0;
    const modeText = inferInstantMode(currentPt.speedKmh);
    const timeText = new Date(currentPt.recorded_at).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit'
    });
    const isMoving = currentPt.speedKmh >= 1.5;

    const vehicleHtml = `
      <div style="position:relative;display:flex;flex-direction:column;align-items:center;pointer-events:none;">
        <div style="position:relative;margin-bottom:6px;background:#16A34A;color:#fff;border-radius:10px;padding:6px 10px;box-shadow:0 6px 18px rgba(0,0,0,0.35);white-space:nowrap;border:1.5px solid rgba(255,255,255,0.85);">
          <div style="font-size:9px;font-weight:700;opacity:0.92;letter-spacing:0.3px;">
            ${deviceName} • ${modeText}
          </div>
          <div style="font-size:12px;font-weight:900;line-height:1.25;">
            ${currentPt.cumKm > 0 ? `${currentPt.cumKm} km route` : `${airFromOriginKm} km`} • ${currentPt.speedKmh} km/h
          </div>
          <div style="font-size:9px;font-weight:700;color:#D1FAE5;">
            ${timeText}${isMoving ? ' • MOVING LIVE' : ' • STATIONARY'}
          </div>
          <div style="position:absolute;left:50%;bottom:-6px;transform:translateX(-50%);width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:6px solid #16A34A;"></div>
        </div>
        <div style="transform:rotate(${Math.round(currentPt.bearing)}deg);transition:transform 0.35s ease;display:flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:9999px;background:rgba(22,163,74,0.22);">
          <svg width="24" height="30" viewBox="0 0 24 30" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="4" y="2" width="16" height="26" rx="7" fill="#16A34A" stroke="#FFFFFF" stroke-width="2"/>
            <path d="M7 9.5C7 7.5 17 7.5 17 9.5L16 14H8L7 9.5Z" fill="#052E16"/>
            <rect x="7" y="19" width="10" height="4" rx="1.5" fill="#BBF7D0"/>
          </svg>
        </div>
      </div>
    `;

    const vehicleIcon = L.divIcon({
      className: 'securecomm-vehicle-pin',
      html: vehicleHtml,
      iconSize: [180, 96],
      iconAnchor: [90, 79]
    });

    markerRef.current = L.marker([currentPt.lat, currentPt.lng], {
      icon: vehicleIcon,
      zIndexOffset: 1000
    }).addTo(layer);

    map.panTo([currentPt.lat, currentPt.lng], { animate: true, duration: 0.45 });
  }, [mapReady, ascPoints, safeIdx, currentPt, originPt, stops, showStops, deviceName]);

  const handleFitFullRoute = () => {
    const L = LRef.current;
    const map = mapRef.current;
    if (!L || !map || ascPoints.length === 0) return;
    if (ascPoints.length === 1) {
      map.setView([ascPoints[0].lat, ascPoints[0].lng], 17, { animate: true });
      return;
    }
    const bounds = L.latLngBounds(ascPoints.map((p) => [p.lat, p.lng] as [number, number]));
    map.fitBounds(bounds, { padding: [55, 55], maxZoom: 17, animate: true });
  };

  const handleRecenterVehicle = () => {
    const map = mapRef.current;
    setIsPlaying(false);
    setFollowLive(true);
    if (ascPoints.length > 0) {
      setCursorIdx(ascPoints.length - 1);
    }
    if (!map || !currentPt) return;
    map.setView([currentPt.lat, currentPt.lng], 16, { animate: true });
  };

  return (
    <div className="space-y-2.5">
      <div className="relative overflow-hidden rounded-2xl border border-stone-200 bg-stone-100 shadow-sm">
        <div ref={containerRef} className="h-80 w-full sm:h-[420px]" />

        {/* Bottom-Left Orange Circular Fleet Action Controls (matching screenshot UX) */}
        <div className="pointer-events-auto absolute bottom-3 left-3 z-[400] flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowStops((s) => !s);
              handleFitFullRoute();
            }}
            title="Show/Fit all Stop 'P' markers & full route"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-sm font-black text-orange-600 shadow-lg ring-2 ring-orange-500 transition hover:bg-orange-50 cursor-pointer"
          >
            P
          </button>

          <button
            type="button"
            onClick={handleRecenterVehicle}
            title="Re-center on live vehicle position"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-orange-500 text-white shadow-lg transition hover:bg-orange-600 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          {ascPoints.length >= 2 && (
            <>
              <button
                type="button"
                onClick={() => {
                  if (!isPlaying && safeIdx >= ascPoints.length - 1) {
                    setCursorIdx(0);
                  }
                  setFollowLive(false);
                  setIsPlaying((p) => !p);
                }}
                title={isPlaying ? 'Pause Route Replay' : 'Play Moving Route Replay'}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-orange-500 text-white shadow-lg transition hover:bg-orange-600 cursor-pointer"
              >
                {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={() =>
                  setPlaybackSpeed((s) => (s === 1 ? 2 : s === 2 ? 4 : 1))
                }
                title="Change replay speed"
                className="inline-flex h-9 items-center gap-1 rounded-full bg-stone-950/85 px-2.5 text-[11px] font-black text-amber-300 shadow-lg backdrop-blur cursor-pointer"
              >
                <FastForward className="h-3 w-3" />
                {playbackSpeed}x
              </button>
            </>
          )}
        </div>

        {/* Top-Right Compact Live Speed Pill */}
        {currentPt && (
          <div className="pointer-events-none absolute top-2.5 right-2.5 z-[400] flex flex-col items-end gap-1">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1 text-[11px] font-black text-white shadow-lg">
              <span className="h-2 w-2 rounded-full bg-white animate-ping" />
              {currentPt.speedKmh} km/h • {inferInstantMode(currentPt.speedKmh)}
            </span>
          </div>
        )}
      </div>

      {/* Interactive Timeline Scrubber Bar */}
      {ascPoints.length >= 2 && currentPt && (
        <div className="flex flex-col gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2.5 text-[11px]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setFollowLive(false);
                  setCursorIdx((i) => Math.max(0, i - 1));
                }}
                className="rounded-lg bg-white p-1.5 text-stone-700 ring-1 ring-stone-200 hover:bg-stone-100 cursor-pointer"
                title="Previous GPS point"
              >
                <SkipBack className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setCursorIdx((i) => {
                    const next = Math.min(ascPoints.length - 1, i + 1);
                    if (next >= ascPoints.length - 1) setFollowLive(true);
                    return next;
                  });
                }}
                className="rounded-lg bg-white p-1.5 text-stone-700 ring-1 ring-stone-200 hover:bg-stone-100 cursor-pointer"
                title="Next GPS point"
              >
                <SkipForward className="h-3.5 w-3.5" />
              </button>
              <span className="font-bold text-stone-800">
                Point {safeIdx + 1} / {ascPoints.length} •{' '}
                {new Date(currentPt.recorded_at).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit'
                })}
              </span>
            </div>

            <span className="font-mono font-black text-emerald-700">
              {currentPt.cumKm} km covered
            </span>
          </div>

          <input
            type="range"
            min={0}
            max={ascPoints.length - 1}
            value={safeIdx}
            onChange={(e) => {
              const idx = Number(e.target.value);
              setIsPlaying(false);
              setFollowLive(idx >= ascPoints.length - 1);
              setCursorIdx(idx);
            }}
            className="w-full accent-emerald-600 cursor-pointer"
          />
        </div>
      )}
    </div>
  );
}
