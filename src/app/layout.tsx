import type { Metadata, Viewport } from "next";
import { Urbanist, JetBrains_Mono } from "next/font/google";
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
    "Orbito GPT — a fluid glassmorphism AI chat powered by Groq's OpenAI-compatible API.",
  icons: {
    icon: "/orbito-logo.svg",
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
      className={`${urbanist.variable} ${jetbrainsMono.variable} dark h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#040406] text-zinc-100 font-sans selection:bg-sky-400/30 selection:text-white">
        {children}
      </body>
    </html>
  );
}
