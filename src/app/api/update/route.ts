import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { readJson, badJson } from "@/lib/body";
import {
  checkForUpdates,
  installBlocker,
  localInfo,
  logTail,
  readStatus,
  startUpdate,
} from "@/lib/update";

export const dynamic = "force-dynamic";

// GET            → laufende Version + Status eines (letzten) Updates
// GET ?check=1   → zusätzlich Upstream abrufen (git fetch) und neue
//                  Änderungen auflisten
export async function GET(req: NextRequest) {
  const denied = await requireAuth();
  if (denied) return denied;

  const check = req.nextUrl.searchParams.get("check") === "1";
  const info = check ? await checkForUpdates() : await localInfo();
  const status = readStatus();
  return Response.json({
    ok: true,
    ...info,
    canInstall: installBlocker() === null,
    blocker: installBlocker(),
    status,
    log: status && status.state !== "done" ? logTail(40) : "",
  });
}

// POST { confirm: true } → Update installieren (Hintergrundprozess,
// Server startet dabei neu). Vorher automatisches DB-Backup.
export async function POST(req: NextRequest) {
  const denied = await requireAuth();
  if (denied) return denied;

  const body = await readJson(req);
  if (!body) return badJson();
  if (body.confirm !== true)
    return Response.json({ ok: false, error: "Bestätigung fehlt (confirm: true)." }, { status: 400 });

  const res = await startUpdate();
  if (!res.ok) return Response.json(res, { status: 409 });
  return Response.json(res);
}
