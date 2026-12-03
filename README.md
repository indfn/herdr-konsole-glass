# Konsole Glass for Herdr

A [Herdr](https://herdr.dev) layout built on [Herdr Glass](https://github.com/noah4520/herdr-glass):
KDE Konsole's colours on glass panels over a "Mesh drift" shader background, plus panels for running
coding agents and following your GitHub work.

## What's in it

- **Konsole colours.** The `konsole-clear` theme is Konsole's "Clear" scheme: Nord `#2e3440`
  background with Breeze's brighter ANSI colours, in FiraCode Nerd Font.
- **Mesh drift background.** A frame of the Mesh drift shader (made with the 21st.dev Shader
  Builder), and a sidebar banner where its colour fields drift live. Herdr mods can't run WebGL and
  images don't animate, so `shader/mesh_drift.py` ports the GLSL to numpy and renders the frames;
  the banner moves the fields on Herdr's native animations, at the shader's own periods.
- **Inbox** (tab bar, with a count). Every agent waiting on you, on every machine Herdr knows,
  sub-agents included: what its screen asks, how long it has waited, and buttons to answer
  (1/2/3, Enter, Esc) or type a reply. Finished and working agents below.
- **PRs.** Open pull requests for the focused space's repo, yours, or your whole org, grouped by repo.
  Each shows its CI (running, queued, passed, failed, with counts), review state, draft, conflicts
  and `ready-to-merge`. Click one to list its checks.
- **Todo.** Your org's project-board items assigned to you, grouped by repo, with a GitHub-style
  filter bar: `status:"In progress" repo:web-app -label:bug board:"To Do" priority:P1 size:M
  is:closed type:pr sort:updated-asc group:status`, plus chips that edit it. If a terminal named
  `conductor` runs, ↗ asks it to pick the issue up.
- **Glass.** A slider dialog (tab bar button, or "Glass" in the palette) for how see-through the
  terminal panes and the cards around them are.

## Install

Open Herdr once, install FiraCode Nerd Font, git, and the GitHub CLI (`gh auth login`; the PRs and
Todo panels use it, with the `read:org` and `project` scopes for boards). Then, from this repo:

- Linux, macOS: `./scripts/install.sh` (or `--link` to symlink, so `git pull` updates it)
- Windows: `powershell -ExecutionPolicy Bypass -File scripts\install.ps1`

Both install Herdr Glass first if it isn't there, then switch to Konsole Glass. Ctrl+Shift+L
switches layouts. Herdr doesn't notice edits made through symlinks: switch layouts to reload.

## Rendering the shader

    python3 shader/mesh_drift.py "backgrounds/Mesh Drift.png" 2560 1600 8   # the background
    python3 shader/mesh_drift.py assets mods/kg-hero                      # the banner's fields and grain

Needs numpy and Pillow.

## Licence

MIT, see LICENSE. `mods/kg-tabs` is derived from Herdr Glass (MIT) and Herdr's `tabs` mod
(Apache-2.0); icons follow Lucide (ISC). See NOTICE and `licenses/`.
