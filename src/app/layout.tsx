import type { Metadata, Viewport } from 'next';
import { Inter, Space_Grotesk } from 'next/font/google';
import './globals.css';
import { PlannerProvider } from '@/hooks/use-planner-store';
import { UpdateBanner } from '@/components/UpdateBanner';
import { Polyfills } from './polyfills';
import { LanguageProvider } from '@/components/LanguageProvider';
import { ChartCopyContextMenu } from '@/components/ChartCopyContextMenu';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-space-grotesk',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Data Pro',
  description: 'Sistema de planificación semanal profesional con monitoreo de turnos e IA.',
  icons: {
    icon: { url: '/icox-v1.png', sizes: '512x512', type: 'image/png' },
    apple: { url: '/icox-v1.png', sizes: '512x512', type: 'image/png' },
  },
  other: {
    'mobile-web-app-capable': 'yes',
  },
};

export const viewport: Viewport = {
  themeColor: '#2563eb',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className={`${inter.variable} ${spaceGrotesk.variable}`}>
      <body className="font-body antialiased">
        <LanguageProvider>
          <ChartCopyContextMenu />
          <PlannerProvider>
            {children}
          </PlannerProvider>
          <UpdateBanner />
        </LanguageProvider>
        <Polyfills />
        <div id="notifications-portal" />
      </body>
    </html>
  );
}
