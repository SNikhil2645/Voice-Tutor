import type { Metadata } from 'next';
import { Inter, Newsreader } from 'next/font/google';
import type { ReactNode } from 'react';
import { TutorProvider } from '@/context/TutorContext';
import '../styles/globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const newsreader = Newsreader({
  subsets: ['latin'],
  variable: '--font-newsreader',
  style: ['normal', 'italic'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Atelier Tutor — Conversational AI Voice & Text',
  description:
    'A calm, ChatGPT Live–style AI tutor for seamless text and voice conversations with real-time transcripts, barge-in interruption, and floating always-on-top voice mode.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${newsreader.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-screen bg-obsidian font-sans text-alabaster antialiased">
        <TutorProvider>{children}</TutorProvider>
      </body>
    </html>
  );
}
