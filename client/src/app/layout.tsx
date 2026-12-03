import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'High Stakes UNO' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-emerald-950 text-white antialiased">{children}</body>
    </html>
  );
}
