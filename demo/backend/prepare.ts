// Node: Demo-Datenbank vorbereiten. Lädt einen DB-Export (oder startet leer
// → Seed-Daten), führt Schema + Migrationen der echten App aus (lib/db.ts)
// und entfernt Login-Daten (Passwort-Hash, Sessions).
import initSqlJs from "sql.js";
import { setRawDb, rawDb } from "./sqlite-shim";
import { db } from "@/lib/db";
import { POST as generate } from "../../src/app/api/plan/generate/route";
import { NextRequest } from "./next-server";

export async function prepare(bytes: Uint8Array | null) {
  const SQL = await initSqlJs();
  const d = bytes ? new SQL.Database(bytes) : new SQL.Database();
  setRawDb(d);
  db.prepare("SELECT 1").get(); // öffnet die DB: Schema, Migrationen, Seed

  const r = rawDb();
  // Ohne Plan: Template A und B einmal generieren, damit die Demo gefüllt startet
  const planned = Number(r.exec("SELECT COUNT(*) FROM plan_meal")[0].values[0][0]);
  if (!planned) {
    for (const template of ["B", "A"]) {
      const res = await generate(
        // Shim statt echtem NextRequest (die Route nutzt nur json())
        new NextRequest("http://demo.local/api/plan/generate", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ template }),
        }) as unknown as Parameters<typeof generate>[0]
      );
      if (!res.ok) console.warn(`Plan ${template}:`, await res.text());
    }
    r.exec("DELETE FROM plan_snapshot"); // nur die eben erzeugten Verlaufs-Einträge
  }
  r.exec(`
    DELETE FROM session;
    DELETE FROM settings WHERE key = 'auth' OR key LIKE 'update%';
    DELETE FROM check_state; -- Einkaufsliste startet in der Demo frisch (nichts abgehakt)
  `);
  r.exec("VACUUM");
  const q = (sql: string) => r.exec(sql)[0]?.values ?? [];
  const ids = q("SELECT id FROM recipe ORDER BY id").map((v) => Number(v[0]));
  const stats = {
    recipes: ids.length,
    ingredients: Number(q("SELECT COUNT(*) FROM ingredient")[0][0]),
    reweProducts: Number(q("SELECT COUNT(*) FROM rewe_product")[0][0]),
    mappedIngredients: Number(q("SELECT COUNT(*) FROM ingredient WHERE rewe_product_id IS NOT NULL")[0][0]),
    planMeals: Number(q("SELECT COUNT(*) FROM plan_meal")[0][0]),
    profiles: q("SELECT name FROM profile ORDER BY id").map((v) => String(v[0])),
    markets: q("SELECT name || ' ' || COALESCE(city,'') FROM rewe_market").map((v) => String(v[0])),
    settingsKeys: q("SELECT key FROM settings ORDER BY key").map((v) => String(v[0])),
  };
  return { bytes: r.export(), ids, stats };
}
