import { ImageResponse } from 'next/og';

export const alt = 'Ecreation IT Solution | Custom ERP, Website Design & AI Automation';
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px 72px',
          background: 'linear-gradient(135deg, #0c0a09 0%, #064e3b 55%, #1c1917 100%)',
          color: '#ffffff',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '10px 22px',
              borderRadius: '999px',
              border: '2px solid #f59e0b',
              background: 'rgba(245, 158, 11, 0.14)',
              color: '#fcd34d',
              fontSize: 22,
              fontWeight: 800,
              letterSpacing: '0.06em',
            }}
          >
            ECREATION IT SOLUTION · WWW.ECREATE.IN
          </div>
          <div
            style={{
              display: 'flex',
              padding: '10px 22px',
              borderRadius: '999px',
              background: '#10b981',
              color: '#052e16',
              fontSize: 20,
              fontWeight: 800,
            }}
          >
            FLAT 25% OFF LAUNCH OFFER
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '980px' }}>
          <div style={{ fontSize: 60, fontWeight: 900, lineHeight: 1.12, color: '#ffffff' }}>
            World-Class Websites, Custom ERP &amp; AI Automation
          </div>
          <div style={{ fontSize: 28, lineHeight: 1.4, color: '#d6d3d1', fontWeight: 500 }}>
            Office Automation Software · Next.js Web Engineering · RWA &amp; School Portals · Google #1 SEO Growth
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '2px solid rgba(245, 158, 11, 0.35)',
            paddingTop: '28px',
            fontSize: 22,
            color: '#e7e5e4',
            fontWeight: 700,
          }}
        >
          <div>Noida, Delhi-NCR · Serving India &amp; Global Enterprises</div>
          <div style={{ color: '#fbbf24' }}>contact@ecreate.in</div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
