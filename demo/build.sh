#!/usr/bin/env bash
# Statische Demo (GitHub Pages) bauen → out/
#   bash demo/build.sh                       # Daten: s. u.
#   MP_BASE_PATH=/mealplan (Default: Repo-Name als Unterpfad bei GitHub Pages)
# Datenquelle (erste vorhandene):
#   1. demo/data/demo.db.enc   verschlüsselt (demo/encrypt-db.mjs) → Passwortabfrage
#   2. $DEMO_DB                unverschlüsselter Export (nur lokal zum Testen!)
#   3. Seed-Daten der App
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$(pwd)
export MP_BASE_PATH=${MP_BASE_PATH-/mealplan}

[ -d node_modules ] || npm ci --ignore-scripts
[ -d demo/node_modules ] || (cd demo && npm ci)

rm -rf demo/.build
mkdir -p demo/.build/assets
node demo/build-backend.mjs demo/.build/assets

if [ -z "${DEMO_DB:-}" ] && [ -f demo/data/demo.db.enc ]; then
  echo "Demo-Daten: demo/data/demo.db.enc (verschlüsselt, Passwortabfrage)"
  cp demo/data/demo.db.enc demo/.build/assets/demo.db.enc
  cp demo/data/recipe-ids.txt demo/.build/recipe-ids.txt
  export MP_DEMO_ENCRYPTED=1
else
  node demo/prepare-db.mjs "${DEMO_DB:-}" demo/.build/assets/demo.db demo/.build/recipe-ids.txt
  export MP_DEMO_ENCRYPTED=0
fi

export MP_DEMO=1
# Kochmodus-Seiten: vorhandene IDs + Puffer für in der Demo neu angelegte Rezepte
export MP_DEMO_RECIPE_IDS=$(node -e '
  const ids = require("fs").readFileSync(process.argv[1], "utf8").trim().split(",").filter(Boolean).map(Number);
  const max = Math.max(0, ...ids);
  console.log([...new Set([...ids, ...Array.from({ length: 100 }, (_, i) => max + 1 + i)])].join(","));
' demo/.build/recipe-ids.txt)
export MP_DEMO_VERSION=$(cat demo/.build/assets/* | sha256sum | cut -c1-12)
rm -rf out .next
npx next build --turbopack

mkdir -p out/demo
cp demo/.build/assets/* out/demo/
touch out/.nojekyll
echo "Fertig: $ROOT/out (Basis-Pfad: ${MP_BASE_PATH:-/})"
