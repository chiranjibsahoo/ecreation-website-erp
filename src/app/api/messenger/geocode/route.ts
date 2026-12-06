import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { ADMIN_SESSION_COOKIE, verifyAdminSessionToken } from '@/lib/auth/adminSession';

interface GeoResult {
  placeName: string;
  fullAddress: string;
}

// In-memory geocode cache keyed by ~11m rounded lat,lng (saves bandwidth & respects Nominatim limits)
const geoCache = new Map<string, GeoResult>();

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

  const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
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

    const result: GeoResult = { placeName, fullAddress };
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
