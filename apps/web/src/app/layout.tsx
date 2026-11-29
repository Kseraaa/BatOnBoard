import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Mono, Mitr, Noto_Sans_Thai } from 'next/font/google';
import type { ReactNode } from 'react';
import { I18nProvider } from '@/messages';
import { th } from '@/messages/th';
import './globals.css';

const font = Noto_Sans_Thai({
  subsets: ['thai', 'latin'],
  weight: ['400', '600', '700'],
  variable: '--font-sans-th',
  display: 'swap',
});

// ตัวอักษรละตินของรหัสห้องและหน้าจอเกม ตัวไทยไปใช้ Noto Sans Thai
const mono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '600'],
  variable: '--font-plex-mono',
  display: 'swap',
});

// ตัวมนของธีม Clay × Glass (ใช้ใน clay.css เท่านั้น หน้าจอเกมไม่ใช้)
const mitr = Mitr({
  subsets: ['thai', 'latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mitr',
  display: 'swap',
});

export const metadata: Metadata = {
  title: th.appName,
  description: th.tagline,
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#d9f1e6' },
    { media: '(prefers-color-scheme: dark)', color: '#15242a' },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="th" className={`${font.variable} ${mono.variable} ${mitr.variable}`}>
      <body className="min-h-dvh font-sans antialiased">
        <I18nProvider>{children}</I18nProvider>
      </body>
    </html>
  );
}
