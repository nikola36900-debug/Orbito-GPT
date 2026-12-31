import type { Metadata, Viewport } from "next";
import { Urbanist, JetBrains_Mono } from "next/font/google";
import { PwaRegistrar } from "@/components/PwaRegistrar";
import "./globals.css";

const urbanist = Urbanist({
  variable: "--font-urbanist",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700", "800"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Orbito GPT",
  description:
    "Orbito GPT — multimodal glassmorphism AI with Whisper voice-to-text, Qwen Vision, PDF & file analysis, and Orpheus TTS.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/orbito-logo.svg",
    apple: "/orbito-logo.svg",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Orbito GPT",
  },
};

export const viewport: Viewport = {
  themeColor: "#040406",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      data-theme="amber"
      className={`${urbanist.variable} ${jetbrainsMono.variable} dark h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#040406] text-zinc-100 font-sans selection:bg-sky-400/30 selection:text-white">
        <PwaRegistrar />
        {children}
      </body>
    </html>
  );
}
