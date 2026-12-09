import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import { cookies } from "next/headers";
import { isAuthed, isSetup } from "@/lib/auth";
import AuthRedirect from "./AuthRedirect";
import DemoBoot from "./DemoBoot";
import Nav from "./Nav";
import "./globals.css";

const geist = Geist({ subsets: ["latin"] });
// Unterpfad nur im statischen Demo-Build (GitHub Pages), sonst leer
const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export const metadata: Metadata = {
  title: "Mealplan",
  description: "Vegane Meal-Prep-Planung",
  applicationName: "Mealplan",
  appleWebApp: { capable: true, title: "Mealplan", statusBarStyle: "black-translucent" },
  icons: {
    icon: [{ url: `${BASE}/icon-192.png`, sizes: "192x192", type: "image/png" }],
    apple: [{ url: `${BASE}/apple-touch-icon.png`, sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0e1512",
};

async function serverAuthed(): Promise<boolean> {
  const store = await cookies();
  return isSetup() && isAuthed(store.get("mp")?.value);
}

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // Statischer Demo-Build (GitHub Pages): kein Server, kein Login
  const authed = process.env.MP_DEMO === "1" ? true : await serverAuthed();

  return (
    <html lang="de">
      <body className={`${geist.className} min-h-screen bg-background text-foreground`}>
        <DemoBoot />
        {authed && <Nav />}
        <AuthRedirect />
        <main className={`mx-auto max-w-6xl px-4 py-4 lg:py-6 ${authed ? "pb-tabbar lg:pb-6" : ""}`}>{children}</main>
      </body>
    </html>
  );
}
