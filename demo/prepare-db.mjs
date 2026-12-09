// Demo-DB erzeugen: node demo/prepare-db.mjs [export.db] <ziel.db> <ids-datei>
// Ohne Export (oder Datei fehlt) → Seed-Daten der App.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const [src, dest, idsFile] = process.argv.slice(2);
const { prepare } = await import(pathToFileURL(path.join(here, ".build", "prepare.mjs")).href);

const bytes = src && fs.existsSync(src) ? new Uint8Array(fs.readFileSync(src)) : null;
console.log(bytes ? `Demo-DB aus Export: ${src}` : "Kein DB-Export gefunden → Seed-Daten der App");
const res = await prepare(bytes);
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest, res.bytes);
// Kochmodus-Seiten: vorhandene IDs + Puffer für in der Demo neu angelegte Rezepte
const max = Math.max(0, ...res.ids);
const ids = new Set([...res.ids, ...Array.from({ length: 100 }, (_, i) => max + 1 + i)]);
fs.writeFileSync(idsFile, [...ids].join(","));
console.log(JSON.stringify(res.stats, null, 2));
