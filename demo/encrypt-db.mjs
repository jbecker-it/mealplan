// DB-Export für die Demo vorbereiten und mit Passwort verschlüsseln.
//   DEMO_PASSWORD='…' node demo/encrypt-db.mjs ~/Downloads/mealplan-backup.db
// Ergebnis (darf ins öffentliche Repo):
//   demo/data/demo.db.enc     verschlüsselte, bereinigte DB (ohne Passwort-Hash/Sessions)
//   demo/data/recipe-ids.txt  Rezept-IDs (für die Kochmodus-Seiten)
// Format: "MPENC1" | salt(16) | iv(12) | AES-256-GCM(gzip(db)),
// Schlüssel per PBKDF2-SHA256 (600 000 Runden) aus dem Passwort.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import readline from "node:readline";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = process.argv[2];
if (!src || !fs.existsSync(src)) {
  console.error("Aufruf: DEMO_PASSWORD='…' node demo/encrypt-db.mjs <export.db>");
  process.exit(1);
}

async function askPassword() {
  if (process.env.DEMO_PASSWORD) return process.env.DEMO_PASSWORD;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  rl._writeToOutput = () => {}; // Eingabe nicht anzeigen
  process.stdout.write("Demo-Passwort: ");
  const pw = await new Promise((res) => rl.question("", res));
  rl.close();
  process.stdout.write("\n");
  return pw;
}

const password = await askPassword();
if (password.length < 8) {
  console.error("Passwort zu kurz (mind. 8 Zeichen).");
  process.exit(1);
}

// Shims/Prepare-Bundle bauen (falls noch nicht vorhanden)
const prepareMjs = path.join(here, ".build", "prepare.mjs");
if (!fs.existsSync(prepareMjs))
  execFileSync(process.execPath, [path.join(here, "build-backend.mjs"), path.join(here, ".build", "assets")], { stdio: "inherit" });
const { prepare } = await import(pathToFileURL(prepareMjs).href);

const res = await prepare(new Uint8Array(fs.readFileSync(src)));
const packed = zlib.gzipSync(res.bytes, { level: 9 });

const { subtle, getRandomValues } = globalThis.crypto;
const salt = getRandomValues.call(globalThis.crypto, new Uint8Array(16));
const iv = getRandomValues.call(globalThis.crypto, new Uint8Array(12));
const base = await subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
const key = await subtle.deriveKey(
  { name: "PBKDF2", hash: "SHA-256", salt, iterations: 600_000 },
  base,
  { name: "AES-GCM", length: 256 },
  false,
  ["encrypt"]
);
const ct = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv }, key, packed));

const out = Buffer.concat([Buffer.from("MPENC1"), salt, iv, ct]);
const dataDir = path.join(here, "data");
fs.mkdirSync(dataDir, { recursive: true });
fs.writeFileSync(path.join(dataDir, "demo.db.enc"), out);
fs.writeFileSync(path.join(dataDir, "recipe-ids.txt"), res.ids.join(",") + "\n");
console.log(
  `Verschlüsselt: demo/data/demo.db.enc (${(out.length / 1024).toFixed(0)} KB) · ` +
    `${res.stats.recipes} Rezepte, ${res.stats.reweProducts} REWE-Produkte, ${res.stats.planMeals} Plan-Einträge`
);
console.log(`Entfernt: Passwort-Hash, Sessions · verbleibende Settings: ${res.stats.settingsKeys.join(", ")}`);
