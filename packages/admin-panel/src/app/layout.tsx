import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'CommerceCMS',
  description: 'Headless CMS + Media CDN + Hosted Search',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen bg-gray-50 text-gray-900">
        {children}
      </body>
    </html>
  );
}
