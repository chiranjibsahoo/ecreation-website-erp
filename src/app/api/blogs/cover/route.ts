import { NextRequest, NextResponse } from 'next/server';

interface Palette {
  name: string;
  c1: string;
  c2: string;
  c3: string;
  accent: string;
  accentSoft: string;
  pillBg: string;
  pillText: string;
}

const PALETTES: Palette[] = [
  {
    name: 'emerald-gold',
    c1: '#064E3B',
    c2: '#0F766E',
    c3: '#059669',
    accent: '#FBBF24',
    accentSoft: '#34D399',
    pillBg: 'rgba(251, 191, 36, 0.22)',
    pillText: '#FDE68A'
  },
  {
    name: 'ocean-sapphire',
    c1: '#1E3A8A',
    c2: '#1D4ED8',
    c3: '#0284C7',
    accent: '#38BDF8',
    accentSoft: '#93C5FD',
    pillBg: 'rgba(56, 189, 248, 0.22)',
    pillText: '#E0F2FE'
  },
  {
    name: 'terracotta-amber',
    c1: '#7C2D12',
    c2: '#C2410C',
    c3: '#D97706',
    accent: '#FDE047',
    accentSoft: '#FDBA74',
    pillBg: 'rgba(253, 224, 71, 0.22)',
    pillText: '#FEF08A'
  },
  {
    name: 'crimson-rose',
    c1: '#831843',
    c2: '#BE185D',
    c3: '#E11D48',
    accent: '#F9A8D4',
    accentSoft: '#FDA4AF',
    pillBg: 'rgba(249, 168, 212, 0.22)',
    pillText: '#FCE7F3'
  },
  {
    name: 'electric-indigo',
    c1: '#312E81',
    c2: '#4F46E5',
    c3: '#7C3AED',
    accent: '#C4B5FD',
    accentSoft: '#818CF8',
    pillBg: 'rgba(196, 181, 253, 0.22)',
    pillText: '#EDE9FE'
  },
  {
    name: 'deep-teal',
    c1: '#134E4A',
    c2: '#0D9488',
    c3: '#0891B2',
    accent: '#5EEAD4',
    accentSoft: '#67E8F9',
    pillBg: 'rgba(94, 234, 212, 0.22)',
    pillText: '#CCFBF1'
  },
  {
    name: 'plum-orchid',
    c1: '#581C87',
    c2: '#7E22CE',
    c3: '#A21CAF',
    accent: '#F0ABFC',
    accentSoft: '#D8B4FE',
    pillBg: 'rgba(240, 171, 252, 0.22)',
    pillText: '#FAE8FF'
  },
  {
    name: 'copper-slate',
    c1: '#1C1917',
    c2: '#44403C',
    c3: '#B45309',
    accent: '#F59E0B',
    accentSoft: '#FCD34D',
    pillBg: 'rgba(245, 158, 11, 0.24)',
    pillText: '#FEF3C7'
  }
];

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapHeadline(title: string, maxChars = 28): string[] {
  const words = title.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if ((current + ' ' + w).trim().length > maxChars && current) {
      lines.push(current);
      current = w;
      if (lines.length === 3) break;
    } else {
      current = (current + ' ' + w).trim();
    }
  }
  if (current && lines.length < 3) lines.push(current);
  return lines;
}

export async function GET(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get('slug') || 'ecreation-blog';
  const title = req.nextUrl.searchParams.get('title') || 'Enterprise Engineering Insights';
  const category = req.nextUrl.searchParams.get('category') || 'Technology';

  const h = hashString(`${slug}:${category}`);
  const palette = PALETTES[h % PALETTES.length];
  const patternStyle = (h >> 3) % 4;

  const lines = wrapHeadline(title, 28);
  const safeCat = escapeXml(category.toUpperCase().slice(0, 32));

  // 4 distinct 100% original geometric artwork motifs (zero copyright!)
  let motifSvg = '';
  if (patternStyle === 0) {
    // Isometric Architecture Cubes & Nodes
    motifSvg = `
      <g opacity="0.22" stroke="${palette.accent}" stroke-width="1.5" fill="none">
        <polygon points="940,120 1050,185 1050,315 940,380 830,315 830,185"/>
        <polyline points="830,185 940,250 1050,185"/>
        <line x1="940" y1="250" x2="940" y2="380"/>
        <polygon points="1060,330 1140,375 1140,470 1060,515 980,470 980,375"/>
        <circle cx="940" cy="250" r="9" fill="${palette.accent}"/>
        <circle cx="830" cy="185" r="5" fill="#FFFFFF"/>
        <circle cx="1050" cy="315" r="5" fill="#FFFFFF"/>
      </g>`;
  } else if (patternStyle === 1) {
    // Neural Data Waves & Floating Analytics Bars
    motifSvg = `
      <g opacity="0.28">
        <path d="M 680 480 Q 820 340 960 410 T 1220 260" stroke="${palette.accent}" stroke-width="3" fill="none"/>
        <path d="M 680 530 Q 840 410 990 470 T 1220 340" stroke="#FFFFFF" stroke-width="1.8" fill="none" opacity="0.6"/>
        <rect x="820" y="210" width="28" height="110" rx="8" fill="${palette.accentSoft}" opacity="0.55"/>
        <rect x="865" y="165" width="28" height="155" rx="8" fill="${palette.accent}" opacity="0.75"/>
        <rect x="910" y="245" width="28" height="75" rx="8" fill="#FFFFFF" opacity="0.45"/>
        <rect x="955" y="130" width="28" height="190" rx="8" fill="${palette.accentSoft}" opacity="0.8"/>
        <rect x="1000" y="190" width="28" height="130" rx="8" fill="${palette.accent}" opacity="0.65"/>
      </g>`;
  } else if (patternStyle === 2) {
    // Orbital Prism Rings & Glow
    motifSvg = `
      <g opacity="0.26" fill="none">
        <circle cx="980" cy="320" r="210" stroke="${palette.accent}" stroke-width="2" stroke-dasharray="10 10"/>
        <circle cx="980" cy="320" r="145" stroke="#FFFFFF" stroke-width="1.8"/>
        <circle cx="980" cy="320" r="82" fill="${palette.accent}" opacity="0.35"/>
        <circle cx="835" cy="240" r="12" fill="${palette.accentSoft}"/>
        <circle cx="1115" cy="410" r="16" fill="#FFFFFF"/>
        <circle cx="920" cy="125" r="8" fill="${palette.accent}"/>
      </g>`;
  } else {
    // Floating Glass UI Architecture Cards
    motifSvg = `
      <g opacity="0.28">
        <rect x="790" y="120" width="320" height="190" rx="22" fill="#FFFFFF" opacity="0.22" stroke="#FFFFFF" stroke-width="1.5"/>
        <rect x="820" y="152" width="110" height="14" rx="7" fill="${palette.accent}"/>
        <rect x="820" y="182" width="240" height="10" rx="5" fill="#FFFFFF" opacity="0.7"/>
        <rect x="820" y="204" width="190" height="10" rx="5" fill="#FFFFFF" opacity="0.5"/>
        <rect x="820" y="240" width="84" height="38" rx="10" fill="${palette.accentSoft}"/>
        <rect x="920" y="240" width="84" height="38" rx="10" fill="#FFFFFF" opacity="0.4"/>
        <rect x="860" y="345" width="260" height="140" rx="20" fill="${palette.accent}" opacity="0.25" stroke="${palette.accent}" stroke-width="1.5"/>
      </g>`;
  }

  const headlineTspans = lines
    .map(
      (line, idx) =>
        `<text x="76" y="${265 + idx * 62}" fill="#FFFFFF" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="46" font-weight="800" letter-spacing="-0.8">${escapeXml(
          line
        )}</text>`
    )
    .join('\n');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 675" width="1200" height="675">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${palette.c1}"/>
      <stop offset="52%" stop-color="${palette.c2}"/>
      <stop offset="100%" stop-color="${palette.c3}"/>
    </linearGradient>
    <radialGradient id="orb1" cx="82%" cy="22%" r="48%">
      <stop offset="0%" stop-color="${palette.accent}" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="${palette.accent}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="orb2" cx="15%" cy="88%" r="45%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
  </defs>

  <rect width="1200" height="675" fill="url(#bg)"/>
  <rect width="1200" height="675" fill="url(#orb1)"/>
  <rect width="1200" height="675" fill="url(#orb2)"/>

  <!-- Subtle editorial grid -->
  <g stroke="#FFFFFF" stroke-opacity="0.06" stroke-width="1">
    <line x1="0" y1="135" x2="1200" y2="135"/>
    <line x1="0" y1="270" x2="1200" y2="270"/>
    <line x1="0" y1="405" x2="1200" y2="405"/>
    <line x1="0" y1="540" x2="1200" y2="540"/>
    <line x1="240" y1="0" x2="240" y2="675"/>
    <line x1="480" y1="0" x2="480" y2="675"/>
    <line x1="720" y1="0" x2="720" y2="675"/>
    <line x1="960" y1="0" x2="960" y2="675"/>
  </g>

  ${motifSvg}

  <!-- Category Pill -->
  <rect x="76" y="138" width="${Math.max(150, safeCat.length * 10 + 48)}" height="40" rx="20" fill="${palette.pillBg}" stroke="${palette.accent}" stroke-opacity="0.55" stroke-width="1.2"/>
  <text x="100" y="164" fill="${palette.pillText}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="16" font-weight="700" letter-spacing="1.4">${safeCat}</text>

  <!-- Original Editorial Headline -->
  ${headlineTspans}

  <!-- Bottom Original Brand Watermark -->
  <rect x="76" y="546" width="54" height="5" rx="2.5" fill="${palette.accent}"/>
  <text x="76" y="586" fill="#FFFFFF" fill-opacity="0.92" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="20" font-weight="700">Ecreation IT Solution</text>
  <text x="76" y="612" fill="#FFFFFF" fill-opacity="0.65" font-family="ui-monospace, monospace" font-size="14">ORIGINAL ENGINEERING EDITORIAL • NO-COPYRIGHT ARTWORK</text>
</svg>`;

  return new NextResponse(svg, {
    status: 200,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=86400, s-maxage=86400'
    }
  });
}
