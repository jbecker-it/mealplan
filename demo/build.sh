#!/usr/bin/env bash
# Statische Demo (GitHub Pages) bauen → out/
#   bash demo/build.sh                       # Seed-Daten bzw. demo/data/mealplan.db
#   DEMO_DB=~/mealplan.db bash demo/build.sh # eigener DB-Export
#   MP_BASE_PATH=/mealplan (Default: Repo-Name als Unterpfad bei GitHub Pages)
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$(pwd)
DB_IN=${DEMO_DB:-demo/data/mealplan.db}
export MP_BASE_PATH=${MP_BASE_PATH-/mealplan}

[ -d node_modules ] || npm ci --ignore-scripts
[ -d demo/node_modules ] || (cd demo && npm ci)

mkdir -p demo/.build
node demo/build-backend.mjs demo/.build/assets
node demo/prepare-db.mjs "$DB_IN" demo/.build/assets/demo.db demo/.build/recipe-ids.txt

export MP_DEMO=1
export MP_DEMO_RECIPE_IDS=$(cat demo/.build/recipe-ids.txt)
export MP_DEMO_VERSION=$(cat demo/.build/assets/demo.db demo/.build/assets/backend.js | sha256sum | cut -c1-12)
rm -rf out .next
npx next build --turbopack

mkdir -p out/demo
cp demo/.build/assets/* out/demo/
touch out/.nojekyll
echo "Fertig: $ROOT/out (Basis-Pfad: ${MP_BASE_PATH:-/})"
