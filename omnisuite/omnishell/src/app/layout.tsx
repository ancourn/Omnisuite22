import "./globals.css"
import type { Metadata } from "next"
import { Inter } from "next/font/google"
import { ThemeProvider } from "next-themes"

import { Layout } from "@/components/layout"
import ConsentBanner from "@/components/ConsentBanner"

const inter = Inter({ subsets: ["latin"] })

export const metadata: Metadata = {
  title: "OmniSuite",
  description: "Comprehensive insights and analytics platform",
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={inter.className}>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <Layout>{children}</Layout>
          <ConsentBanner />
        </ThemeProvider>
      </body>
    </html>
  )
}