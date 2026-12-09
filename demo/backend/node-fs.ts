// Dateisystem gibt es im Browser nicht: nur das Nötigste simulieren.
import { dbSize } from "./state";

const enoent = (p: string) => Object.assign(new Error(`ENOENT: ${p}`), { code: "ENOENT" });
export function existsSync(_p: string) {
  return true; // REWE-Brücke + Zertifikat „vorhanden“ (Demo-Brücke)
}
export function mkdirSync() {}
export function statSync(p: string) {
  if (p.endsWith(".db")) return { size: dbSize(), mtime: new Date(), isFile: () => true };
  throw enoent(p);
}
export function readdirSync(p: string): string[] {
  throw enoent(p);
}
export function readFileSync(p: string): string {
  throw enoent(p);
}
export function writeFileSync() {}
export function unlinkSync() {}
export function rmSync() {}
export function copyFileSync() {}
export function renameSync() {}
const fs = { existsSync, mkdirSync, statSync, readdirSync, readFileSync, writeFileSync, unlinkSync, rmSync, copyFileSync, renameSync };
export default fs;
