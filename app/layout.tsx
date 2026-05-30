import './globals.css'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: {
    default: 'Coal Creek Admin',
    template: '%s | Coal Creek Admin',
  },
  description: 'Tournament, round, player, and scoring management for Coal Creek Yardage Book.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="cc-admin-body">{children}</body>
    </html>
  )
}
