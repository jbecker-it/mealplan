// Bündelt die echten API-Routen + Shims zu einem Browser-Modul (ESM).
// Aufruf: node demo/build-backend.mjs <ausgabe-ordner>
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const outDir = path.resolve(process.argv[2] || path.join(root, "out", "demo"));
const shims = path.join(here, "backend");
const SKIP = new Set(["/api/update", "/api/backup", "/api/restore"]);

// Routen einsammeln → routes.gen.ts
const apiDir = path.join(root, "src", "app", "api");
const routes = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name === "route.ts") {
      const rel = "/api/" + path.relative(apiDir, dir).split(path.sep).join("/");
      if (!SKIP.has(rel)) routes.push({ path: rel.replace(/\/$/, ""), file: p });
    }
  }
})(apiDir);
// Feste Pfade vor dynamischen ([id]) prüfen
routes.sort((a, b) => Number(a.path.includes("[")) - Number(b.path.includes("[")) || b.path.length - a.path.length);
const gen =
  routes.map((r, i) => `import * as r${i} from ${JSON.stringify(r.file.replace(/\.ts$/, ""))};`).join("\n") +
  `\nexport const ROUTES: Array<{ path: string; mod: unknown }> = [\n` +
  routes.map((r, i) => `  { path: ${JSON.stringify(r.path)}, mod: r${i} },`).join("\n") +
  `\n];\n`;
fs.writeFileSync(path.join(shims, "routes.gen.ts"), gen);

const alias = {
  "better-sqlite3": path.join(shims, "sqlite-shim.ts"),
  "next/server": path.join(shims, "next-server.ts"),
  "next/headers": path.join(shims, "next-headers.ts"),
  "node:fs": path.join(shims, "node-fs.ts"),
  "node:path": path.join(shims, "node-path.ts"),
  "node:child_process": path.join(shims, "child-process.ts"),
};
const authShim = path.join(shims, "auth-shim.ts");
const authPlugin = {
  name: "demo-auth",
  setup(b) {
    // @/lib/auth → Demo-Auth ohne Passwort
    b.onResolve({ filter: /^@\/lib\/auth$/ }, () => ({ path: authShim }));
  },
};

// Node-Helfer für demo/prepare-db.mjs (gleiche Shims, echtes sql.js für Node)
await build({
  entryPoints: [path.join(shims, "prepare.ts")],
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node20",
  outfile: path.join(here, ".build", "prepare.mjs"),
  alias,
  tsconfig: path.join(root, "tsconfig.json"),
  external: ["sql.js"],
  plugins: [authPlugin],
  logLevel: "warning",
});

await build({
  entryPoints: [path.join(shims, "index.ts")],
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2020",
  minify: true,
  sourcemap: false,
  outfile: path.join(outDir, "backend.js"),
  alias,
  tsconfig: path.join(root, "tsconfig.json"),
  banner: { js: "globalThis.process ??= { env: {}, cwd: () => '/demo', platform: 'browser' };" },
  define: { "process.env.MEALPLAN_DB": '"/demo/data/mealplan.db"' },
  plugins: [authPlugin],
  logLevel: "info",
});
fs.copyFileSync(
  path.join(here, "node_modules", "sql.js", "dist", "sql-wasm-browser.wasm"),
  path.join(outDir, "sql-wasm-browser.wasm")
);
console.log(`Demo-Backend: ${routes.length} Routen → ${outDir}`);
