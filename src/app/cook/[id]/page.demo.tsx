// Nur im statischen Demo-Build (MP_DEMO=1, pageExtensions „demo.tsx“):
// Kochmodus-Seiten für die Rezept-IDs vorab erzeugen. Portionen (?p=) liest
// CookClient dort selbst aus der URL. Im normalen Betrieb ist diese Datei
// keine Seite — dort gilt page.tsx (pro Aufruf gerendert).
import CookClient from "./CookClient";

export const metadata = { title: "Kochmodus · Mealplan" };

export async function generateStaticParams() {
  return (process.env.MP_DEMO_RECIPE_IDS || "")
    .split(",")
    .filter(Boolean)
    .map((id) => ({ id }));
}

export default async function CookPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CookClient id={Number(id)} initialPortions={null} />;
}
