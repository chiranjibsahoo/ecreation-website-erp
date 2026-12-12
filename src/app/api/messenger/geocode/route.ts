import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { ADMIN_SESSION_COOKIE, verifyAdminSessionToken } from '@/lib/auth/adminSession';

interface GeoResult {
  placeName: string;
  fullAddress: string;
  nearbyPlaces?: string[];
}

// In-memory geocode cache keyed by ~11m rounded lat,lng (saves bandwidth & respects Nominatim limits)
const geoCache = new Map<string, GeoResult>();

async function fetchNearbyLandmarks(lat: number, lng: number): Promise<string[]> {
  try {
    const query = `[out:json][timeout:4];(node(around:200,${lat.toFixed(6)},${lng.toFixed(6)})["name"]["amenity"];node(around:200,${lat.toFixed(6)},${lng.toFixed(6)})["name"]["shop"];node(around:200,${lat.toFixed(6)},${lng.toFixed(6)})["name"]["building"];way(around:200,${lat.toFixed(6)},${lng.toFixed(6)})["name"]["building"];);out tags 12;`;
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
    if (!res.ok) return [];
    const data = (await res.json()) as { elements?: { tags?: { name?: string } }[] };
    const names = new Set<string>();
    for (const el of data.elements || []) {
      const n = el.tags?.name?.trim();
      if (n && n.length > 1) names.add(n);
      if (names.size >= 6) break;
    }
    return Array.from(names);
  } catch {
    return [];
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

    const nearbyPlaces = wantNearby ? await fetchNearbyLandmarks(lat, lng) : undefined;
    const result: GeoResult = { placeName, fullAddress, ...(nearbyPlaces ? { nearbyPlaces } : {}) };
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
