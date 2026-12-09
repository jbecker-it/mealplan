// Demo-Ersatz für rewe/rewerse_bridge.py: antwortet aus dem Produkt-Cache
// (rewe_product) und den bekannten Märkten der Datenbank — ohne Netz.
import { rawDb } from "./sqlite-shim";
import type { SqlValue } from "sql.js";

const DEMO_MARKET = {
  wwIdent: "demo",
  name: "REWE Demo-Markt",
  city: "Musterstadt",
  plz: "12345",
  street: "Beispielstraße 1",
  hasPickup: true,
  hasDelivery: true,
};

const DEPARTMENTS = [
  "Obst & Gemüse",
  "Käse, Eier & Molkerei",
  "Fleisch, Wurst & Fisch",
  "Backwaren, Cerealien & Aufstriche",
  "Kochen & Backen",
  "Öle, Soßen & Gewürze",
  "Fertiggerichte & Konserven",
  "Tiefkühlkost",
  "Süßes & Salziges",
  "Getränke",
];

function rows(sql: string, params: SqlValue[] = []): Record<string, SqlValue>[] {
  const st = rawDb().prepare(sql);
  try {
    st.bind(params);
    const out: Record<string, SqlValue>[] = [];
    while (st.step()) out.push(st.getAsObject());
    return out;
  } finally {
    st.free();
  }
}

const parse = (s: SqlValue) => {
  if (typeof s !== "string" || !s) return null;
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
};

function slim(r: Record<string, SqlValue>) {
  return {
    productId: String(r.product_id),
    title: r.title,
    brand: r.brand ?? null,
    articleId: r.article_id ?? null,
    imageURL: r.image_url ?? null,
    grammage: r.grammage ?? null,
    priceCents: r.price_cents ?? null,
    discount: parse(r.discount_json),
    loyaltyBonus: null,
    isVegan: !!r.is_vegan,
    isVegetarian: !!r.is_vegan,
    isOrganic: !!r.is_organic,
    description: r.description ?? null,
    nutritionFacts: parse(r.nutrition_json),
    categories: [] as string[],
  };
}

function words(q: string) {
  return q
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}-]/gu, ""))
    .filter((w) => w.length > 1 && !/\d/.test(w));
}

/** Produkt-Cache durchsuchen: alle Wörter müssen passen, sonst eines. */
function search(q: string, n: number, vegan = false) {
  const ws = words(q);
  if (!ws.length) return [];
  const veganSql = vegan ? " AND is_vegan = 1" : "";
  const run = (joiner: string) =>
    rows(
      `SELECT * FROM rewe_product WHERE (${ws
        .map(() => "(lower(title) LIKE ? OR lower(COALESCE(brand,'')) LIKE ?)")
        .join(joiner)})${veganSql} ORDER BY length(title) LIMIT ?`,
      [...ws.flatMap((w) => [`%${w}%`, `%${w}%`]), n]
    );
  let res = run(" AND ");
  if (!res.length && ws.length > 1) res = run(" OR ");
  return res.map(slim);
}

function categoryFor(q: string): string | null {
  const r = rows(
    `SELECT i.category FROM ingredient i
     LEFT JOIN rewe_product p ON p.product_id = i.rewe_product_id
     WHERE lower(i.name) = lower(?) OR lower(p.title) = lower(?) LIMIT 1`,
    [q, q]
  );
  return (r[0]?.category as string) ?? null;
}

function markets(q: string) {
  const known = rows("SELECT * FROM rewe_market ORDER BY name").map((m) => ({
    wwIdent: String(m.ww_ident),
    name: String(m.name),
    city: (m.city as string) ?? null,
    plz: (m.plz as string) ?? null,
    street: (m.street as string) ?? null,
    hasPickup: true,
    hasDelivery: true,
  }));
  const ql = q.toLowerCase();
  const hit = known.filter((m) =>
    [m.name, m.city, m.plz, m.street].some((v) => v && v.toLowerCase().includes(ql))
  );
  const list = hit.length ? hit : known;
  return list.length ? list : [DEMO_MARKET];
}

export function demoBridge(cmd: string, a: Record<string, unknown>): unknown {
  switch (cmd) {
    case "status":
      return { ok: true, cert: true, demo: true };
    case "markets":
      return markets(String(a.query ?? a.q ?? ""));
    case "search": {
      const products = search(String(a.query ?? a.q ?? ""), Number(a.n) || 20, !!a.vegan);
      return {
        searchTerm: a.query,
        pagination: { page: 1, totalPages: 1, objectsPerPage: products.length, totalResultCount: products.length },
        products,
      };
    }
    case "product": {
      const r = rows("SELECT * FROM rewe_product WHERE product_id = ?", [String(a.id)])[0];
      if (!r) throw new Error("Produkt im Demo-Cache nicht vorhanden");
      return slim(r);
    }
    case "discounts": {
      const offers = rows("SELECT * FROM rewe_product WHERE discount_json IS NOT NULL AND discount_json != 'null'").map(
        (r) => ({
          title: r.title,
          subtitle: r.grammage ?? null,
          brand: r.brand ?? null,
          priceCents: r.price_cents ?? null,
          priceRaw: null,
          articleNumber: r.article_id ?? null,
          imageURL: r.image_url ?? null,
          loyaltyBonusCents: null,
          category: "Angebote",
        })
      );
      return { market: a.market, count: offers.length, offers };
    }
    case "refresh": {
      const list = (a.products as Array<{ id: string; title: string }>) ?? [];
      const results = list.map((p) => {
        const r = rows("SELECT * FROM rewe_product WHERE product_id = ?", [String(p.id)])[0];
        return r
          ? { id: p.id, ok: true, product: slim(r), source: "detail", status: "available" }
          : { id: p.id, ok: false, status: "unavailable" };
      });
      return {
        total: results.length,
        updated: results.filter((r) => r.ok).length,
        failed: results.filter((r) => !r.ok).length,
        results,
      };
    }
    case "shop_overview": {
      const cats = rows("SELECT DISTINCT category FROM ingredient WHERE category IS NOT NULL").map((r) =>
        String(r.category)
      );
      const all = [...DEPARTMENTS, ...cats.filter((c) => !DEPARTMENTS.includes(c))];
      return {
        service: "PICKUP",
        categories: all.map((name, i) => ({ id: `d${i}`, name, slug: null, tags: [], children: [] })),
      };
    }
    case "categorize": {
      const qs = (a.queries as string[]) ?? [];
      return {
        results: qs.map((q) => {
          const cat = categoryFor(q);
          const prods = search(q, Number(a.n) || 5).map((p) => ({
            title: p.title,
            categories: cat ? [cat] : [],
          }));
          return { query: q, ok: true, products: prods.length ? prods : cat ? [{ title: q, categories: [cat] }] : [] };
        }),
      };
    }
    case "availability": {
      const items = (a.items as Array<{ key: string; id?: string; title?: string; query?: string }>) ?? [];
      return {
        market: a.market,
        results: items.map((it) => {
          if (it.id) {
            const r = rows("SELECT * FROM rewe_product WHERE product_id = ?", [String(it.id)])[0];
            return r
              ? { key: it.key, status: "available", product: slim(r) }
              : { key: it.key, status: "unavailable", product: null };
          }
          const hits = search(it.query ?? "", 1);
          return { key: it.key, status: hits.length ? "found" : "none", product: null };
        }),
      };
    }
    default:
      throw new Error(`Unbekannter Befehl: ${cmd}`);
  }
}
