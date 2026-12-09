// Die REWE-Python-Brücke wird im Browser durch die Demo-Brücke ersetzt,
// die aus dem Produkt-Cache der Datenbank antwortet.
import { demoBridge } from "./demo-bridge";

export function spawnSync(_cmd: string, args: string[]) {
  const sub = args[1];
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(args[2] || "{}");
  } catch {
    // leer
  }
  try {
    const res = demoBridge(sub, parsed);
    return { status: 0, stdout: JSON.stringify(res), stderr: "", error: undefined };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { status: 4, stdout: "", stderr: JSON.stringify({ error: msg }), error: undefined };
  }
}
export function execSync(): never {
  throw new Error("In der Demo nicht verfügbar");
}
export function spawn(): never {
  throw new Error("In der Demo nicht verfügbar");
}
export default { spawnSync, execSync, spawn };
