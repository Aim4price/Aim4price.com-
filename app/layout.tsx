import { DesktopWorkspaceProvider } from '../components/DesktopWorkspace';
import { getDesktopScope, desktopWorkspace } from '../lib/desktop-workspace';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { APP_REQUEST_CONTEXT_SCRIPT } from '../lib/app-request-context';
import AdminWorkTrackerBar from '../components/AdminWorkTrackerBar';
import AppFooter from '../components/AppFooter';
import AppPatternBackground from '../components/AppPatternBackground';
import SiteWorkspaceZoom from '../components/SiteWorkspaceZoom';
import { BACKGROUND_PREFERENCE_SCRIPT } from '../lib/background-preference';
import { APP_THEME_SCRIPT } from '../lib/app-theme';
import AppThemeSync from '../components/AppThemeSync';
import KeyboardNavigation from '../components/KeyboardNavigation';
import StepActionStyles from '../components/StepActionStyles';
import HoverLabels from '../components/HoverLabels';
import ScrollbarInteractionGuard from '../components/ScrollbarInteractionGuard';
import { getSiteOrigin } from '../lib/email';
import { WEB_APP_INSTALL_SCRIPT } from '../lib/web-app-install';
import './globals.css';
import './modal-close.css';
import './hover-labels.css';
import '../public/app-theme.css';
import './asset-register-view-tuning.css';

const brandTitle = 'atASSET | Asset Intelligence, Management & Pricing';
const brandDescription =
  'Asset intelligence, management and pricing for South African assets. Value, record, manage and share machinery, vehicles, equipment and property in one connected system.';

const brandShareImage = { url: new URL('/icon.png?v=4', getSiteOrigin()).href, width: 512, height: 512, alt: 'atASSET' };

export const metadata: Metadata = {
  title: {
    default: brandTitle,
    template: '%s | atASSET',
  },
  description: brandDescription,
  applicationName: 'atASSET',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'atASSET', statusBarStyle: 'default' },
  openGraph: {
    type: 'website',
    siteName: 'atASSET',
    title: brandTitle,
    description: brandDescription,
    images: [brandShareImage],
  },
  twitter: {
    card: 'summary',
    title: brandTitle,
    description: brandDescription,
    images: [brandShareImage],
  },
  icons: {
    icon: [
      { url: '/favicon.ico?v=4', sizes: 'any' },
      { url: '/favicon-16x16.png?v=4', type: 'image/png', sizes: '16x16' },
      { url: '/favicon-32x32.png?v=4', type: 'image/png', sizes: '32x32' },
      { url: '/icon.png?v=4', type: 'image/png', sizes: '512x512' },
    ],
    shortcut: ['/favicon.ico?v=4'],
    apple: [{ url: '/apple-touch-icon.png?v=4', sizes: '180x180', type: 'image/png' }],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  userScalable: true,
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const desktop = await getDesktopScope().catch(() => null);
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: WEB_APP_INSTALL_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: BACKGROUND_PREFERENCE_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: APP_THEME_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: APP_REQUEST_CONTEXT_SCRIPT }} />
        <link
          rel="preload"
          href="/fonts/montserrat-latin.woff"
          as="font"
          type="font/woff"
          crossOrigin="anonymous"
        />
      </head>
      <body>
        <ScrollbarInteractionGuard />
        <AppThemeSync />
        <StepActionStyles />
        <KeyboardNavigation />
        <HoverLabels />
        <div className="appRoot">
          <SiteWorkspaceZoom footer={<AppFooter />} operational={<AdminWorkTrackerBar />}>
            <DesktopWorkspaceProvider workspace={desktop ? desktopWorkspace(desktop) : null}><AppPatternBackground>{children}</AppPatternBackground></DesktopWorkspaceProvider>
          </SiteWorkspaceZoom>
        </div>
      </body>
    </html>
  );
}

