#!/bin/sh
# Install Konsole Glass into a Herdr home (Linux, macOS). It needs Herdr Glass
# (github.com/noah4520/herdr-glass), installed first at the commit this was built on.
#   ./scripts/install.sh          copy the files (refuses to overwrite)
#   ./scripts/install.sh --link   symlink them instead, so a git pull updates them
# HERDR_APP_HOME picks another Herdr home (default ~/.config/herdr-app).
set -eu
HOME_DIR="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
REPO="$(cd "$(dirname "$0")/.." && pwd)"
GLASS_REV=ec845db
[ -d "$HOME_DIR" ] || { echo "No Herdr home at $HOME_DIR. Open the Herdr app once first." >&2; exit 1; }
if [ ! -e "$HOME_DIR/layouts/herdr-glass.json" ]; then
  tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
  git clone -q https://github.com/noah4520/herdr-glass "$tmp/glass" && git -C "$tmp/glass" checkout -q "$GLASS_REV"
  sh "$tmp/glass/scripts/install.sh"
fi
cd "$REPO"
for f in layouts/konsole-glass.json layouts/konsole-glass.svg themes/konsole-clear.json "backgrounds/Mesh Drift.png" mods/kg-*; do
  [ -e "$HOME_DIR/$f" ] && { echo "$HOME_DIR/$f exists; remove it to reinstall." >&2; exit 1; }
  mkdir -p "$HOME_DIR/$(dirname "$f")"
  if [ "${1:-}" = --link ]; then ln -s "$REPO/$f" "$HOME_DIR/$f"; else cp -R "$f" "$HOME_DIR/$f"; fi
done
if command -v herdr-app >/dev/null; then
  for m in mods/kg-*; do herdr-app check "$HOME_DIR/$m" 2>&1 | tail -1; done
  herdr-app do layout.switch '{"name":"konsole-glass"}' >/dev/null && echo "Switched to Konsole Glass."
fi
