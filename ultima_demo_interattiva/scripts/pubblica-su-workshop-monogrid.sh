#!/bin/bash
# Copia la demo (solo i file salvati in Git) nel repository GitHub workshop_monogrid,
# dentro la cartella ultima_demo_interattiva, poi fa commit e push.
# Uso: scripts/pubblica-su-workshop-monogrid.sh "messaggio del commit"
set -euo pipefail

MSG="${1:-Aggiorno ultima_demo_interattiva}"
REPO="ludovicamarcon/workshop_monogrid"
CARTELLA="ultima_demo_interattiva"
SRC="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# Prima il lavoro deve essere salvato (commit) nella demo
if [ -n "$(git -C "$SRC" status --porcelain)" ]; then
  echo "Ci sono modifiche non salvate in $SRC: fai prima un commit." >&2
  exit 1
fi

gh repo clone "$REPO" "$TMP/wm" -- -q
mkdir -p "$TMP/wm/$CARTELLA"
git -C "$SRC" ls-files | rsync -a --delete --files-from=- "$SRC/" "$TMP/wm/$CARTELLA/"

cd "$TMP/wm"
# Il sito principale non deve pubblicare la demo come file statici
grep -qx "$CARTELLA" .assetsignore 2>/dev/null || echo "$CARTELLA" >> .assetsignore

git add -A
if git diff --cached --quiet; then
  echo "Niente di nuovo da pubblicare: workshop_monogrid è già aggiornato."
  exit 0
fi
git commit -q -m "$MSG

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
git push -q origin main
echo "Pubblicato su https://github.com/$REPO/tree/main/$CARTELLA"
