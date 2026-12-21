#!/bin/sh
# Install Konsole Glass into a Herdr home (Linux, macOS). It needs Herdr Glass
# (github.com/noah4520/herdr-glass), installed first at the commit this was built on.
#   ./scripts/install.sh               copy the files (refuses to overwrite)
#   ./scripts/install.sh --link        symlink them instead, so a git pull updates them
#   ./scripts/install.sh --no-settings leave Herdr's settings.json alone
# By default settings/settings.json (fonts, zoom, line height) is merged over yours; your old
# file is kept beside it as settings.json.bak-<time>.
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
LINK=0; SETTINGS=1
for a in "$@"; do case "$a" in --link) LINK=1 ;; --no-settings) SETTINGS=0 ;; *) echo "unknown option $a" >&2; exit 1 ;; esac; done
cd "$REPO"
put() { if [ "$LINK" = 1 ]; then ln -sf "$REPO/$1" "$HOME_DIR/$1"; else cp -R "$1" "$HOME_DIR/$1"; fi; }
# Everything install.ps1 installs on Windows.
for f in layouts/* themes/* backgrounds/* mods/kg-*; do
  [ -e "$HOME_DIR/$f" ] && { echo "$HOME_DIR/$f exists; remove it to reinstall." >&2; exit 1; }
  mkdir -p "$HOME_DIR/$(dirname "$f")"; put "$f"
done
for m in herdr-glass-bg herdr-glass-spaces; do rm -f "$HOME_DIR/mods/$m/main.js"; put mods/$m/main.js; done  # replace Herdr Glass's versions
if [ "$SETTINGS" = 1 ]; then
  s="$HOME_DIR/settings.json"
  if [ ! -e "$s" ]; then cp settings/settings.json "$s"
  elif command -v python3 >/dev/null; then
    cp "$s" "$s.bak-$(date +%Y%m%d-%H%M%S)"
    python3 -c 'import json,sys; a=json.load(open(sys.argv[1])); a.update(json.load(open(sys.argv[2]))); json.dump(a,open(sys.argv[1],"w"),indent=2)' "$s" settings/settings.json
  else echo "Merge settings/settings.json into $s by hand (no python3 here)." >&2; fi
  echo "Settings applied (fonts: FiraCode Nerd Font, Geist)."
fi
if command -v herdr-app >/dev/null; then
  for m in mods/kg-*; do herdr-app check "$HOME_DIR/$m" 2>&1 | tail -1; done
  herdr-app do layout.switch '{"name":"konsole-glass"}' >/dev/null && echo "Switched to Konsole Glass."
fi
