// Aktualisierungen: über Git prüfen und per update.sh installieren.
//
// Die Installation läuft als eigenständiger Hintergrundprozess (eigene
// Session), weil sie den Server stoppt, neu baut und wieder startet —
// also genau den Prozess beendet, der sie angestoßen hat. Fortschritt
// schreibt update.sh nach data/update-status.json, die Ausgabe nach
// logs/update.log.
import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { db, DB_PATH } from "./db";

const APP_DIR = process.cwd();
const SCRIPT = path.join(APP_DIR, "update.sh");
const STATUS_FILE = path.join(APP_DIR, "data", "update-status.json");
const LOG_FILE = path.join(APP_DIR, "logs", "update.log");

export interface Commit {
  hash: string;
  short: string;
  subject: string;
  date: string;
}

export interface UpdateStatus {
  state: "running" | "done" | "failed";
  step: string;
  message: string;
  from: string;
  to: string;
  pid: number | null;
  startedAt: string;
  finishedAt: string | null;
}

function git(args: string[], timeout = 15000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      "git",
      args,
      {
        cwd: APP_DIR,
        timeout,
        maxBuffer: 1024 * 1024,
        // Nie interaktiv nach Zugangsdaten fragen (würde hängen)
        env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
      },
      (err, stdout, stderr) => {
        if (err) reject(new Error((stderr || err.message).trim()));
        else resolve(stdout.trim());
      }
    );
  });
}

const SEP = "\x1f";
const LOG_FMT = `--format=%H${SEP}%h${SEP}%s${SEP}%cI`;

function parseLog(out: string): Commit[] {
  return out
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      const [hash, short, subject, date] = l.split(SEP);
      return { hash, short, subject, date };
    });
}

async function upstreamRef(): Promise<string> {
  try {
    return await git(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}"]);
  } catch {
    return "origin/main";
  }
}

/** Lokale Versionsinfos (ohne Netzwerk). */
export async function localInfo() {
  const buildCommit = process.env.MP_BUILD_COMMIT || "";
  const buildTime = process.env.MP_BUILD_TIME || "";
  try {
    const [head] = parseLog(await git(["log", "-1", LOG_FMT]));
    const branch = await git(["rev-parse", "--abbrev-ref", "HEAD"]);
    const upstream = await upstreamRef();
    // Lokal geänderte Dateien (package-lock.json ändert npm selbst — egal)
    const dirty = (await git(["diff", "--name-only", "HEAD"]))
      .split("\n")
      .filter((f) => f && f !== "package-lock.json");
    return { git: true as const, head, branch, upstream, dirty, buildCommit, buildTime };
  } catch (e) {
    return {
      git: false as const,
      error: e instanceof Error ? e.message : String(e),
      buildCommit,
      buildTime,
    };
  }
}

/** Holt den Upstream (git fetch) und vergleicht mit dem lokalen Stand. */
export async function checkForUpdates() {
  const info = await localInfo();
  if (!info.git) return { ...info, checked: false as const };
  const remote = info.upstream.split("/")[0];
  const branch = info.upstream.slice(remote.length + 1);
  try {
    await git(["fetch", "--quiet", remote, branch], 60000);
  } catch (e) {
    return {
      ...info,
      checked: false as const,
      error: `Abruf fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}`,
    };
  }
  const commits = parseLog(
    await git(["log", "--max-count=50", LOG_FMT, `HEAD..${info.upstream}`])
  );
  const behind = Number(await git(["rev-list", "--count", `HEAD..${info.upstream}`]));
  const ahead = Number(await git(["rev-list", "--count", `${info.upstream}..HEAD`]));
  const [latest] = parseLog(await git(["log", "-1", LOG_FMT, info.upstream]));
  return {
    ...info,
    checked: true as const,
    checkedAt: new Date().toISOString(),
    behind,
    ahead,
    commits,
    latest,
  };
}

function pidAlive(pid: number | null | undefined): boolean {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    // EPERM = Prozess existiert, gehört nur jemand anderem
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

export function readStatus(): UpdateStatus | null {
  let s: UpdateStatus;
  try {
    s = JSON.parse(fs.readFileSync(STATUS_FILE, "utf8"));
  } catch {
    return null;
  }
  if (s.state === "running") {
    // Kurz nach dem Start hat update.sh die Datei evtl. noch nicht mit
    // seiner PID überschrieben — Schonfrist, danach gilt: PID muss leben.
    const young = Date.now() - Date.parse(s.startedAt) < 30000;
    if (!young && !pidAlive(s.pid)) {
      s = {
        ...s,
        state: "failed",
        message: "Update wurde unerwartet abgebrochen — Details: logs/update.log",
        finishedAt: s.finishedAt ?? null,
      };
    }
  }
  return s;
}

export function logTail(lines = 30): string {
  try {
    const txt = fs.readFileSync(LOG_FILE, "utf8");
    return txt.split("\n").slice(-lines - 1).join("\n").trim();
  } catch {
    return "";
  }
}

/** Gründe, warum aus der Web-App nicht installiert werden kann (oder null). */
export function installBlocker(): string | null {
  if (process.env.NODE_ENV !== "production")
    return "Entwicklungsmodus (npm run dev) — Updates hier bitte per git pull.";
  if (!fs.existsSync(SCRIPT)) return "update.sh fehlt im App-Verzeichnis.";
  return null;
}

/** Startet update.sh losgelöst vom Server-Prozess. */
export async function startUpdate(): Promise<{ ok: true; backup: string } | { ok: false; error: string }> {
  const blocker = installBlocker();
  if (blocker) return { ok: false, error: blocker };
  const cur = readStatus();
  if (cur?.state === "running") return { ok: false, error: "Ein Update läuft bereits." };

  // Sicherheitskopie der Datenbank (konsistent auch bei laufendem Betrieb)
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const backupDir = path.join(path.dirname(DB_PATH), "backups");
  fs.mkdirSync(backupDir, { recursive: true });
  const backup = path.join(backupDir, `pre-update-${stamp}.db`);
  await db.backup(backup);

  fs.mkdirSync(path.dirname(STATUS_FILE), { recursive: true });
  fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
  const status: UpdateStatus = {
    state: "running",
    step: "queued",
    message: "Update wird gestartet …",
    from: process.env.MP_BUILD_COMMIT || "",
    to: "",
    pid: null,
    startedAt: new Date().toISOString(),
    finishedAt: null,
  };
  fs.writeFileSync(STATUS_FILE, JSON.stringify(status) + "\n");

  const out = fs.openSync(LOG_FILE, "a");
  fs.writeSync(out, `\n===== Update gestartet ${status.startedAt} (Backup: ${backup}) =====\n`);
  try {
    const child = spawn("bash", [SCRIPT], {
      cwd: APP_DIR,
      detached: true, // eigene Session: überlebt das Stoppen des Servers
      stdio: ["ignore", out, out],
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    });
    child.on("error", () => {});
    child.unref();
  } catch (e) {
    const msg = `Update-Prozess konnte nicht gestartet werden: ${e instanceof Error ? e.message : String(e)}`;
    fs.writeFileSync(
      STATUS_FILE,
      JSON.stringify({ ...status, state: "failed", message: msg, finishedAt: new Date().toISOString() }) + "\n"
    );
    return { ok: false, error: msg };
  } finally {
    fs.closeSync(out);
  }
  return { ok: true, backup };
}
