import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { ToastProvider, KeyboardShortcuts, DebugConsole, MaintenanceCheck } from "@/components/common";
import { AuthProvider } from "@/lib/context/AuthContext";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#1d9bf0",
};

export const metadata: Metadata = {
  title: {
    default: "Sikotter - ソーシャルネットワーク",
    template: "%s | Sikotter",
  },
  description: "Sikotterは、友達や世界中の人々とつながるソーシャルネットワークです。今起きていることを共有しましょう。",
  keywords: ["SNS", "ソーシャルネットワーク", "Sikotter", "投稿", "フォロー"],
  authors: [{ name: "Sikotter Team" }],
  creator: "Sikotter",
  publisher: "Sikotter",
  manifest: "/manifest.json",
  metadataBase: new URL(process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000"),
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  openGraph: {
    type: "website",
    locale: "ja_JP",
    url: "https://sikotter.com",
    siteName: "Sikotter",
    title: "Sikotter - ソーシャルネットワーク",
    description: "友達や世界中の人々とつながるソーシャルネットワーク",
    images: [
      {
        url: "/logo.png",
        width: 512,
        height: 512,
        alt: "Sikotter Logo",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Sikotter - ソーシャルネットワーク",
    description: "友達や世界中の人々とつながるソーシャルネットワーク",
    images: ["/logo.png"],
    creator: "@sikotter",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Sikotter",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: "/icon.png",
    apple: "/apple-icon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var theme = localStorage.getItem('background') || 'light';
                  document.documentElement.setAttribute('data-theme', theme);
                  if (theme !== 'light') {
                    document.documentElement.classList.add('dark');
                  }
                } catch (e) {}
              })();
            `,
          }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator) {
                window.addEventListener('load', function() {
                  navigator.serviceWorker.register('/sw.js').then(function(registration) {
                    console.log('SW registered:', registration.scope);
                  }).catch(function(error) {
                    console.log('SW registration failed:', error);
                  });
                });
              }
            `,
          }}
        />
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-background text-foreground`}
      >
        <AuthProvider>
          <ToastProvider>
            <MaintenanceCheck>
              <KeyboardShortcuts />
              {children}
              <DebugConsole />
            </MaintenanceCheck>
          </ToastProvider>
        </AuthProvider>
              <script src="https://hikakinmaniacoin.hikamer.f5.si/ad.js" data-user-id="cmo8lk1kj0000aggyuhzgv5vk" async></script>
      </body>
    </html>
  );
}
