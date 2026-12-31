#!/usr/bin/env bash
# Crée specular/.checkout : une copie jetable de l'app, à la version analysée,
# dont le classement pointe vers 127.0.0.1. Les scripts de repro/ et de harness/
# l'utilisent par défaut, donc le vrai code et le vrai serveur ne sont pas touchés.
#   $1   version à copier (défaut : celle que Specular a analysée)
# Lancer `npm ci` à la racine du dépôt avant.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$HERE")"
SRC="$HERE/.checkout"
REV="${1:-e2d8cde97d72c4a336ef45d3c6dce811078fbf1e}"

[ -d "$ROOT/node_modules" ] || { echo "lancer npm ci dans $ROOT avant" >&2; exit 1; }
[ ! -e "$SRC" ] || { echo "$SRC existe déjà ; le supprimer pour repartir de zéro" >&2; exit 1; }

git clone --quiet --no-checkout "$ROOT" "$SRC"
cd "$SRC"
git checkout --quiet --detach "$REV"
git remote remove origin
sed -i.bak "s#^export const LEADERBOARD_URL = .*#export const LEADERBOARD_URL = 'http://127.0.0.1:18090';#" src/leaderboard/config.ts
rm src/leaderboard/config.ts.bak
grep -q "LEADERBOARD_URL = 'http://127.0.0.1:18090'" src/leaderboard/config.ts
git -c user.name=specular -c user.email=specular@localhost commit --quiet -am "Point the leaderboard at localhost"
# Liens physiques quand le système de fichiers le permet, copie sinon.
cp -al "$ROOT/node_modules" node_modules 2>/dev/null || { rm -rf node_modules; cp -R "$ROOT/node_modules" node_modules; }
echo "prêt : $SRC ($(git rev-parse --short HEAD))"
