import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { readJson, badJson } from "@/lib/body";
import { getActiveTemplate } from "@/lib/db";
import {
  bridge,
  ReweError,
  reweAvailable,
  activeMarket,
  upsertProduct,
  setAvailability,
  productKey,
  queryKey,
  type AvailabilityStatus,
  type ReweProduct,
} from "@/lib/rewe";
import { listIngredients } from "@/lib/shoppingList";

// POST {template?} → alle Zutaten der Einkaufsliste im aktiven Markt prüfen.
// Zugeordnete Produkte (bzw. einmalige Alternativen): im Markt gelistet?
// Zutaten ohne Zuordnung: findet die Suche im Markt überhaupt etwas?
// Ergebnis landet in rewe_availability; die Liste zeigt es beim Laden an.
export async function POST(req: NextRequest) {
  const denied = await requireAuth();
  if (denied) return denied;
  const raw = await readJson(req);
  if (raw === null) return badJson();
  const tplParam = raw.template;
  const template = tplParam === "A" || tplParam === "B" ? tplParam : getActiveTemplate();

  const market = activeMarket();
  if (!market)
    return NextResponse.json(
      { error: "Kein REWE-Markt gewählt — bitte oben einen Markt auswählen." },
      { status: 400 }
    );
  if (!reweAvailable().available)
    return NextResponse.json({ error: "REWE-Brücke nicht verfügbar" }, { status: 503 });

  const ings = listIngredients(template);
  if (ings.length === 0)
    return NextResponse.json({ error: "Die Einkaufsliste ist leer" }, { status: 400 });

  // Gleiche Produkte/Suchbegriffe nur einmal prüfen
  const items = new Map<string, { key: string; id?: string; title?: string; query?: string }>();
  for (const i of ings) {
    if (i.productId) {
      const key = productKey(i.productId);
      items.set(key, { key, id: i.productId, title: i.productTitle ?? i.name });
    } else {
      const key = queryKey(i.name);
      items.set(key, { key, query: i.name });
    }
  }

  try {
    const res = bridge("availability", { market: market.wwIdent, items: [...items.values()] }, 240000) as {
      results: Array<{ key: string; status: AvailabilityStatus; product: ReweProduct | null }>;
    };
    const counts: Record<AvailabilityStatus, number> = {
      available: 0,
      unavailable: 0,
      found: 0,
      none: 0,
      error: 0,
    };
    for (const r of res.results) {
      if (!r.key || !(r.status in counts)) continue;
      counts[r.status]++;
      // Auch „error“ speichern: ein alter Befund soll nicht als aktuell gelten
      setAvailability(market.wwIdent, r.key, r.status);
      if (r.product && r.product.productId) upsertProduct(r.product);
    }
    return NextResponse.json({ market, checked: res.results.length, counts });
  } catch (e) {
    if (e instanceof ReweError)
      return NextResponse.json({ error: e.message }, { status: 502 });
    throw e;
  }
}
