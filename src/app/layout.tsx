import type { Metadata, Viewport } from "next";
import { Prompt } from "next/font/google";
import { Toaster } from "sonner";
import { PwaRegister } from "@/components/pwa-register";
import "./globals.css";

const prompt = Prompt({
  subsets: ["thai", "latin"],
  weight: ["300", "400", "500", "600", "700", "800"],
  variable: "--font-prompt",
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: "#042130",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: "Zervy Vet | ระบบบริหารจัดการคลินิกรักษาสัตว์",
  description: "ระบบเวชระเบียน ห้องตรวจ OPD/IPD คลังยา และการเงินสำหรับคลินิกรักษาสัตว์ โดย Zervy",
  manifest: "/manifest.webmanifest",
  applicationName: "Zervy Vet",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Zervy Vet",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th" className={prompt.variable}>
      <body className="min-h-screen antialiased">
        {children}
        <PwaRegister />
        <Toaster position="top-right" richColors />
      </body>
    </html>
  );
}
