import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { ADMIN_SESSION_COOKIE, verifyAdminSessionToken } from '@/lib/auth/adminSession';

interface GeoResult {
  placeName: string;
  placeCategory?: string;
  fullAddress: string;
  nearbyPlaces?: string[];
}

// In-memory geocode cache keyed by ~11m rounded lat,lng (saves bandwidth & respects Nominatim limits)
const geoCache = new Map<string, GeoResult>();

function formatCategoryTag(tags?: Record<string, string>): string {
  if (!tags) return '';
  const raw = tags.amenity || tags.office || tags.shop || tags.education || tags.building || '';
  if (!raw || raw === 'yes') return '';
  return raw
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

async function fetchNearbyLandmarks(
  lat: number,
  lng: number
): Promise<{ closestName?: string; closestCategory?: string; nearbyPlaces: string[] }> {
  try {
    const query = `[out:json][timeout:4];(node(around:220,${lat.toFixed(6)},${lng.toFixed(6)})["name"];way(around:220,${lat.toFixed(6)},${lng.toFixed(6)})["name"]["building"];);out center tags 18;`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal,
      cache: 'no-store'
    });
    clearTimeout(timer);
    if (!res.ok) return { nearbyPlaces: [] };
    const data = (await res.json()) as {
      elements?: {
        lat?: number;
        lon?: number;
        center?: { lat?: number; lon?: number };
        tags?: Record<string, string>;
      }[];
    };

    const scored: { name: string; category: string; dist: number }[] = [];
    for (const el of data.elements || []) {
      const n = el.tags?.name?.trim();
      if (!n || n.length < 2) continue;
      const eLat = el.lat ?? el.center?.lat;
      const eLng = el.lon ?? el.center?.lon;
      const dLat = eLat !== undefined ? (eLat - lat) * 111320 : 999;
      const dLng = eLng !== undefined ? (eLng - lng) * 111320 * Math.cos((lat * Math.PI) / 180) : 999;
      const dist = Math.hypot(dLat, dLng);
      scored.push({ name: n, category: formatCategoryTag(el.tags), dist });
    }
    scored.sort((a, b) => a.dist - b.dist);

    const names: string[] = [];
    const seen = new Set<string>();
    for (const item of scored) {
      if (!seen.has(item.name)) {
        seen.add(item.name);
        names.push(item.name);
      }
      if (names.length >= 6) break;
    }

    const closest = scored[0] && scored[0].dist <= 85 ? scored[0] : undefined;
    return {
      closestName: closest?.name,
      closestCategory: closest?.category || undefined,
      nearbyPlaces: names
    };
  } catch {
    return { nearbyPlaces: [] };
  }
}

export async function GET(req: NextRequest) {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (!verifyAdminSessionToken(token).valid) {
    return NextResponse.json({ error: 'Admin authentication required.' }, { status: 401 });
  }

  const lat = Number(req.nextUrl.searchParams.get('lat'));
  const lng = Number(req.nextUrl.searchParams.get('lng'));
  if (Number.isNaN(lat) || Number.isNaN(lng)) {
    return NextResponse.json({ error: 'Invalid coordinates' }, { status: 400 });
  }

  const wantNearby = req.nextUrl.searchParams.get('nearby') === '1';
  const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}${wantNearby ? ':n' : ''}`;
  const cached = geoCache.get(cacheKey);
  if (cached) {
    return NextResponse.json(cached);
  }

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      lat.toFixed(6)
    )}&lon=${encodeURIComponent(lng.toFixed(6))}&zoom=18&addressdetails=1`;

    const res = await fetch(url, {
      headers: {
        'User-Agent': 'EcreationSecureCommERP/1.3 (contact@ecreation.in)',
        'Accept-Language': 'en'
      },
      cache: 'no-store'
    });

    if (!res.ok) {
      return NextResponse.json({
        placeName: `Location (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        fullAddress: `${lat.toFixed(5)}, ${lng.toFixed(5)}`
      });
    }

    const data = (await res.json()) as {
      name?: string;
      display_name?: string;
      address?: Record<string, string>;
    };

    const addr = data.address || {};
    const primaryParts = [
      data.name,
      addr.road || addr.neighbourhood || addr.suburb,
      addr.city || addr.town || addr.village || addr.state_district
    ].filter(Boolean);

    const placeName =
      primaryParts.slice(0, 2).join(', ') ||
      (data.display_name ? data.display_name.split(',').slice(0, 2).join(', ') : `${lat.toFixed(4)}, ${lng.toFixed(4)}`);
    const fullAddress = data.display_name || `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

    const nearbyInfo = wantNearby ? await fetchNearbyLandmarks(lat, lng) : undefined;
    const finalPlaceName =
      nearbyInfo?.closestName && !placeName.toLowerCase().includes(nearbyInfo.closestName.toLowerCase())
        ? nearbyInfo.closestName
        : placeName;
    const result: GeoResult = {
      placeName: finalPlaceName,
      ...(nearbyInfo?.closestCategory ? { placeCategory: nearbyInfo.closestCategory } : {}),
      fullAddress,
      ...(nearbyInfo ? { nearbyPlaces: nearbyInfo.nearbyPlaces } : {})
    };
    if (geoCache.size > 400) geoCache.clear();
    geoCache.set(cacheKey, result);

    return NextResponse.json(result);
  } catch {
    return NextResponse.json({
      placeName: `Location (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
      fullAddress: `${lat.toFixed(5)}, ${lng.toFixed(5)}`
    });
  }
}
