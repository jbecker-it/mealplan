// better-sqlite3-kompatibler Adapter auf sql.js (SQLite als WebAssembly).
// Die echten Server-Module (lib/db.ts, API-Routen) laufen damit im Browser.
import type { Database as SqlJsDb, SqlValue } from "sql.js";

let raw: SqlJsDb | null = null;
export function setRawDb(d: SqlJsDb) {
  raw = d;
}
export function rawDb(): SqlJsDb {
  if (!raw) throw new Error("Demo-Datenbank nicht initialisiert");
  return raw;
}

function norm(args: unknown[]): SqlValue[] {
  const flat = args.length === 1 && Array.isArray(args[0]) ? (args[0] as unknown[]) : args;
  return flat.map((v) => {
    if (v === undefined || v === null) return null;
    if (typeof v === "boolean") return v ? 1 : 0;
    if (typeof v === "bigint") return Number(v);
    return v as SqlValue;
  });
}

let txDepth = 0;

class Statement {
  constructor(private sql: string) {}
  all(...args: unknown[]): Record<string, SqlValue>[] {
    const st = rawDb().prepare(this.sql);
    try {
      st.bind(norm(args));
      const out: Record<string, SqlValue>[] = [];
      while (st.step()) out.push(st.getAsObject());
      return out;
    } finally {
      st.free();
    }
  }
  get(...args: unknown[]): Record<string, SqlValue> | undefined {
    const st = rawDb().prepare(this.sql);
    try {
      st.bind(norm(args));
      return st.step() ? st.getAsObject() : undefined;
    } finally {
      st.free();
    }
  }
  run(...args: unknown[]): { changes: number; lastInsertRowid: number } {
    const d = rawDb();
    const st = d.prepare(this.sql);
    try {
      st.bind(norm(args));
      while (st.step()) {
        /* RETURNING o. Ä. verwerfen */
      }
    } finally {
      st.free();
    }
    const changes = d.getRowsModified();
    const r = d.exec("SELECT last_insert_rowid()");
    const lastInsertRowid = Number(r[0]?.values[0]?.[0] ?? 0);
    return { changes, lastInsertRowid };
  }
}

export default class Database {
  constructor(_path?: string) {}
  prepare(sql: string) {
    return new Statement(sql);
  }
  exec(sql: string) {
    rawDb().exec(sql);
    return this;
  }
  pragma(s: string, opts?: { simple?: boolean }) {
    if (/integrity_check/i.test(s)) return opts?.simple ? "ok" : [{ integrity_check: "ok" }];
    if (/journal_mode/i.test(s)) return opts?.simple ? "memory" : [{ journal_mode: "memory" }];
    const r = rawDb().exec(`PRAGMA ${s}`);
    const rows = (r[0]?.values ?? []).map((v) => Object.fromEntries(r[0].columns.map((c, i) => [c, v[i]])));
    return opts?.simple ? (r[0]?.values[0]?.[0] ?? null) : rows;
  }
  transaction<A extends unknown[], R>(fn: (...a: A) => R) {
    return (...a: A): R => {
      const name = `sp${txDepth++}`;
      const d = rawDb();
      d.exec(`SAVEPOINT ${name}`);
      try {
        const res = fn(...a);
        d.exec(`RELEASE ${name}`);
        return res;
      } catch (e) {
        d.exec(`ROLLBACK TO ${name}; RELEASE ${name}`);
        throw e;
      } finally {
        txDepth--;
      }
    };
  }
  async backup(_path: string) {
    return { totalPages: 0, remainingPages: 0 };
  }
  close() {}
  get open() {
    return true;
  }
}
