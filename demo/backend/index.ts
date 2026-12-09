// Demo-Backend im Browser: führt die echten API-Routen (src/app/api/**)
// gegen eine SQLite-Datenbank in WebAssembly (sql.js) aus.
// Änderungen bleiben im Browser (IndexedDB) — „Demo zurücksetzen“ verwirft sie.
import initSqlJs from "sql.js/dist/sql-wasm-browser.js";
import type { Database as SqlJsDb } from "sql.js";
import { setRawDb } from "./sqlite-shim";
import { setDbSize } from "./state";
import { ROUTES } from "./routes.gen";
import { NextRequest } from "./next-server";

type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response> | Response;
type RouteMod = Record<string, unknown>;

const BASE: string = (globalThis as { __MP_BASE__?: string }).__MP_BASE__ ?? "";
const IDB_NAME = "mealplan-demo";
const IDB_KEY = "db";
// Version der ausgelieferten Demo-DB: ändert sie sich, wird der Browser-Stand verworfen.
const SEED_VERSION = (globalThis as { __MP_DEMO_VERSION__?: string }).__MP_DEMO_VERSION__ ?? "0";

function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(IDB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbGet<T>(key: string): Promise<T | undefined> {
  try {
    const d = await idb();
    return await new Promise((res) => {
      const q = d.transaction("kv").objectStore("kv").get(key);
      q.onsuccess = () => res(q.result as T);
      q.onerror = () => res(undefined);
    });
  } catch {
    return undefined;
  }
}
async function idbSet(key: string, val: unknown): Promise<void> {
  try {
    const d = await idb();
    await new Promise<void>((res) => {
      const tx = d.transaction("kv", "readwrite");
      if (val === undefined) tx.objectStore("kv").delete(key);
      else tx.objectStore("kv").put(val, key);
      tx.oncomplete = () => res();
      tx.onerror = () => res();
    });
  } catch {
    // Speichern optional
  }
}

const ENCRYPTED = (globalThis as { __MP_DEMO_ENC__?: string }).__MP_DEMO_ENC__ === "1";

let sqlDb: SqlJsDb | null = null;
let SQL: Awaited<ReturnType<typeof initSqlJs>> | null = null;
let encBytes: Uint8Array | null = null;
let resolveReady: () => void = () => {};
const ready = new Promise<void>((r) => (resolveReady = r));

async function fetchBytes(name: string): Promise<Uint8Array | null> {
  const r = await fetch(`${BASE}/demo/${name}?v=${SEED_VERSION}`);
  const ct = r.headers.get("content-type") || "";
  return r.ok && !ct.includes("text/html") ? new Uint8Array(await r.arrayBuffer()) : null;
}

function open(bytes: Uint8Array | null) {
  sqlDb = bytes ? new SQL!.Database(bytes) : new SQL!.Database();
  sqlDb.exec("PRAGMA foreign_keys = ON");
  setRawDb(sqlDb);
  setDbSize(bytes?.byteLength ?? 0);
  resolveReady();
}

// "ready": Daten geladen · "locked": verschlüsselt, wartet auf unlock(passwort)
const boot: Promise<"ready" | "locked"> = (async () => {
  SQL = await initSqlJs({ locateFile: (f: string) => `${BASE}/demo/${f}` });
  const saved = await idbGet<{ v: string; bytes: Uint8Array }>(IDB_KEY);
  if (saved && saved.v === SEED_VERSION) {
    open(saved.bytes);
    return "ready";
  }
  if (ENCRYPTED) {
    encBytes = await fetchBytes("demo.db.enc");
    if (!encBytes) throw new Error("Demo-Daten fehlen");
    return "locked";
  }
  open(await fetchBytes("demo.db"));
  return "ready";
})();

export async function status(): Promise<"ready" | "locked"> {
  const s = await boot;
  return sqlDb ? "ready" : s;
}

/** Format: "MPENC1" | salt(16) | iv(12) | AES-256-GCM(gzip(db)) — s. demo/encrypt-db.mjs */
async function decrypt(buf: Uint8Array, password: string): Promise<Uint8Array> {
  if (new TextDecoder().decode(buf.slice(0, 6)) !== "MPENC1") throw new Error("Unbekanntes Format");
  const salt = buf.slice(6, 22);
  const iv = buf.slice(22, 34);
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, [
    "deriveKey",
  ]);
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: 600_000 },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"]
  );
  const packed = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, buf.slice(34));
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Passwort prüfen und Daten entschlüsseln. false = falsches Passwort. */
export async function unlock(password: string): Promise<boolean> {
  if ((await boot) === "ready" || sqlDb) return true;
  let bytes: Uint8Array;
  try {
    bytes = await decrypt(encBytes!, password);
  } catch {
    return false;
  }
  open(bytes);
  // Auf diesem Gerät merken (bis „Zurücksetzen“)
  await idbSet(IDB_KEY, { v: SEED_VERSION, bytes });
  return true;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (!sqlDb) return;
    const bytes = sqlDb.export();
    sqlDb.exec("PRAGMA foreign_keys = ON");
    setDbSize(bytes.byteLength);
    void idbSet(IDB_KEY, { v: SEED_VERSION, bytes });
  }, 400);
}

const compiled = ROUTES.map((r) => {
  const names: string[] = [];
  const re = new RegExp(
    "^" +
      r.path.replace(/\[([^\]]+)\]/g, (_m, n: string) => {
        names.push(n);
        return "([^/]+)";
      }) +
      "/?$"
  );
  return { ...r, re, names };
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const NOT_IN_DEMO = "In der Demo nicht verfügbar";

export async function handle(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  await ready;
  const req = new NextRequest(input, init);
  const path = req.nextUrl.pathname.replace(BASE, "");
  const method = req.method.toUpperCase();

  if (path.startsWith("/api/update")) return json({ git: false, error: NOT_IN_DEMO, canInstall: false, blocker: NOT_IN_DEMO, status: null, log: "", buildCommit: "", buildTime: "" });
  if (path.startsWith("/api/restore") || path.startsWith("/api/backup")) return json({ ok: false, error: NOT_IN_DEMO }, 400);

  for (const r of compiled) {
    const m = r.re.exec(path);
    if (!m) continue;
    const mod = r.mod as RouteMod;
    const h = mod[method] as Handler | undefined;
    if (!h) return json({ error: "Method not allowed" }, 405);
    const params: Record<string, string> = {};
    r.names.forEach((n, i) => (params[n] = decodeURIComponent(m[i + 1])));
    try {
      const res = await h(req, { params: Promise.resolve(params) });
      if (method !== "GET") scheduleSave();
      return res;
    } catch (e) {
      console.error("[demo]", method, path, e);
      return json({ error: e instanceof Error ? e.message : String(e) }, 500);
    }
  }
  return json({ error: `Unbekannte Route ${path}` }, 404);
}

export async function resetDemo(): Promise<void> {
  await idbSet(IDB_KEY, undefined);
}
