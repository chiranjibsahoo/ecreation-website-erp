import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import Script from 'next/script';
import './globals.css';
import { PublicSiteShell } from '@/components/layout/PublicSiteShell';
import { SchemaMarkup } from '@/components/seo/SchemaMarkup';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-sans',
});

export const viewport: Viewport = {
  themeColor: '#d97706',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
};

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://www.ecreate.in'),
  title: {
    default: 'Ecreation IT Solution | Website Design, Custom ERP, AI & Digital Marketing',
    template: '%s | Ecreation IT Solution'
  },
  description:
    'Ecreation IT Solution builds world-class corporate websites, custom Office Automation & ERP software, AI chatbots, mobile apps, and Google #1 SEO & social media growth.',
  keywords: [
    'Ecreation IT Solution',
    'Website Design and Development',
    'Office Automation Software',
    'Enterprise ERP Solutions',
    'SEO and Digital Marketing',
    'Social Media Management',
    'AI Workflow Automation',
    'Mobile App Engineering'
  ],
  authors: [{ name: 'Ecreation IT Solution', url: 'https://www.ecreate.in' }],
  creator: 'Ecreation IT Solution',
  publisher: 'Ecreation IT Solution',
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  openGraph: {
    type: 'website',
    locale: 'en_IN',
    url: 'https://www.ecreate.in',
    title: 'Ecreation IT Solution | Website Design, Custom ERP & Digital Growth',
    description:
      'Engineering luxury websites, custom ERP & office automation software, and high-ROI digital marketing.',
    siteName: 'Ecreation IT Solution',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Ecreation IT Solution | Website Design, Custom ERP & Digital Growth',
    description: 'Engineering luxury websites, custom ERP & office automation software, and high-ROI digital marketing.',
    creator: '@ecreation_it',
  },
  icons: {
    icon: '/favicon.svg',
    shortcut: '/favicon.svg',
    apple: '/icons/icon-192.png',
  },
  manifest: '/manifest.webmanifest',
  alternates: {
    canonical: '/',
    types: {
      'application/rss+xml': '/feed.xml'
    }
  },
  appleWebApp: {
    capable: true,
    title: 'Ecreation ERP',
    statusBarStyle: 'black-translucent',
  },
  verification: {
    google: 'HY1ekKwDo2nWF7SfuRUnZKIrya-3O3M4dDBFo7vT5dA',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={inter.variable} data-gold-gradient="true" suppressHydrationWarning>
      <head>
        <SchemaMarkup type="Organization" />
        <SchemaMarkup type="WebSite" />
      </head>
      <body className="font-sans antialiased bg-background text-foreground flex flex-col min-h-screen selection:bg-amber-500 selection:text-stone-950">
        <noscript>
          <iframe
            src="https://www.googletagmanager.com/ns.html?id=GTM-MTDQK9SM"
            height="0"
            width="0"
            style={{ display: 'none', visibility: 'hidden' }}
            title="Google Tag Manager"
          />
        </noscript>
        <Script id="gtm-datalayer-init" strategy="afterInteractive">
          {`window.dataLayer = window.dataLayer || [];
window.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
function gtag(){window.dataLayer.push(arguments);}
window.gtag = window.gtag || gtag;
gtag('js', new Date());
gtag('config', 'GTM-MTDQK9SM');`}
        </Script>
        <Script
          id="gtm-loader"
          src="https://www.googletagmanager.com/gtm.js?id=GTM-MTDQK9SM"
          strategy="afterInteractive"
        />
        <PublicSiteShell>{children}</PublicSiteShell>
      </body>
    </html>
  );
}
