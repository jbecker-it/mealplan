import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { readJson, badJson } from "@/lib/body";
import { setLocked } from "@/lib/plan";

// Mahlzeit fixieren / Fixierung lösen: „Neu generieren“ behält das Rezept
// eines fixierten Slots, nur die Portion darf sich ändern. Gilt für alle
// 7 Tage des Templates.
// Gemeinsame Slots (Mittag/Abend): wie beim Austauschen betrifft die
// Fixierung alle Profile — sie essen ja dasselbe Rezept.
// Body: { template: "A"|"B", profileId, slot, locked: boolean }
export async function POST(req: NextRequest) {
  const denied = await requireAuth();
  if (denied) return denied;
  const body = await readJson(req);
  if (body === null) return badJson();
  const { template, profileId, slot, locked } = body as {
    template?: string;
    profileId?: number;
    slot?: string;
    locked?: boolean;
  };
  if (!profileId || !slot || !["B", "M", "A", "S"].includes(slot) || typeof locked !== "boolean")
    return NextResponse.json({ error: "Feld fehlt (profileId, slot, locked)" }, { status: 400 });
  const tpl = template === "A" || template === "B" ? template : "A";

  let changed = 0;
  db.transaction(() => {
    changed = setLocked(tpl, Number(profileId), slot, locked);
    if (changed && (slot === "M" || slot === "A")) {
      const others = db.prepare("SELECT id FROM profile WHERE id != ?").all(Number(profileId)) as Array<{ id: number }>;
      for (const o of others) setLocked(tpl, o.id, slot, locked);
    }
  })();
  if (!changed)
    return NextResponse.json({ error: "Keine Mahlzeit in diesem Slot" }, { status: 404 });
  return NextResponse.json({ ok: true, template: tpl, profileId, slot, locked });
}
