import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'Ecreation SecureComm — Private Encrypted Messenger',
  description: 'Authorized private end-to-end encrypted messaging, file sharing, and WebRTC calling.',
  manifest: '/messenger-manifest.webmanifest',
  icons: {
    icon: '/icons/messenger-192.png',
    apple: '/icons/messenger-apple-touch.png'
  },
  robots: {
    index: false,
    follow: false,
    nocache: true
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'SecureComm'
  }
};

export const viewport: Viewport = {
  themeColor: '#075E54',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false
};

export default function MessengerLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-[#0B141A]">{children}</div>;
}
