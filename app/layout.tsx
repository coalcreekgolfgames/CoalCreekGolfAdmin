import './globals.css'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Golf Tournament Admin',
  description: 'Tournament owner portal',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
