# Konsole Glass for Herdr

A [Herdr](https://herdr.dev) layout built on [Herdr Glass](https://github.com/noah4520/herdr-glass):
KDE Konsole's colours on glass panels over a "Mesh drift" shader background, plus panels for running
coding agents and following your GitHub work.

![Konsole Glass: sidebar with spaces, agents and Claude usage; two terminal panes on glass over the Moss Haze background](screenshots/konsole-glass.png)

| Appearance: glass level and background | Glass: colours, opacity, outlines and spacing |
| --- | --- |
| ![The Appearance dialog listing the backgrounds](screenshots/appearance.png) | ![The Glass dialog with pane colours and sliders](screenshots/glass-dialog.png) |

## What's in it

- **Konsole colours.** The `konsole-clear` theme is Konsole's "Clear" scheme: Nord `#2e3440`
  background with Breeze's brighter ANSI colours, in FiraCode Nerd Font.
- **Mesh drift background.** A frame of the Mesh drift shader (made with the 21st.dev Shader
  Builder), and a sidebar banner where its colour fields drift live. Herdr mods can't run WebGL and
  images don't animate, so `shader/mesh_drift.py` ports the GLSL to numpy and renders the frames;
  the banner moves the fields on Herdr's native animations, at the shader's own periods. Also
  in the Appearance dialog: Fluted Glass (a frame of that 21st.dev shader, `shader/fluted_glass.py`)
  and Moss Haze (a 21st.dev shader export).
- **Animations switch.** Every redraw in Herdr redraws the whole window, and the drifting banner
  redraws it 30 times a second (which also keeps working rings smooth). The layout's
  **Animations** switch (Settings › Look; the Glass dialog's Window tab links to it) is on by
  default; off, the banner holds one frame of the drift and the rings step 10 times a second,
  for about a third of the GPU use. Measured on an Intel UHD 620 with busy terminals (Herdr plus
  the desktop compositor): about 12% on, 4.5% off. The glass itself costs next to nothing (a flat
  look measured the same). Window blur is off: every background covers the window, so the blur
  never showed, and it cost the desktop compositor about 11%. The sidebars' scrollbars show only while they scroll. Window blur is off too:
  every background covers the whole window, so the blur behind it never showed.
- **Inbox** (click the sidebar banner). Every agent waiting on you, on every machine Herdr knows,
  sub-agents included: what its screen asks, how long it has waited, and buttons to answer
  (1/2/3, Enter, Esc) or type a reply. Finished and working agents below.
- **Questions** (tab bar, with a count and the nearest countdown). Questions Claude sessions ask with
  AskUserQuestion, from every machine, as cards in the side panel: click an option (several for
  multi-select), type your own answer, or send it back to the session's own dialog. Unanswered,
  the session takes its recommended option when the countdown ends. A new question opens the
  panel by itself. Needs `claude-ask` and its hook on the machine that asks (indfn/dotfiles).
- **PRs.** Open pull requests for the focused space's repo, yours, or your whole org, grouped by repo.
  Each shows its CI (running, queued, passed, failed, with counts), review state, draft, conflicts
  and `ready-to-merge`. Click one to list its checks.
- **Todo.** Your org's project-board items assigned to you, grouped by repo, with a GitHub-style
  filter bar: `status:"In progress" repo:web-app -label:bug board:"To Do" priority:P1 size:M
  is:closed type:pr sort:updated-asc group:status`, plus chips that edit it. If a terminal named
  `conductor` runs, ↗ asks it to pick the issue up.
- **Glass.** A dialog (tab bar button, or "Glass" in the palette) that restyles the layout live:
  for the terminal panes and for the cards around them, the background colour and opacity, the
  outline's colour, opacity and thickness (and the focused pane's), corners and shadow; for the
  window, its padding, the gaps, the terminal's padding, the accent colour and the usage block.
  The tick on each usage bar is the even pace: past it, the account runs out before its reset.
- **Claude usage** (sidebar, under Agents). If you use [claude-swap](https://pypi.org/project/claude-swap/)
  (`cswap`) for several Claude accounts, a bar per account for its usage limit, with a tick at the
  even pace and the time to reset. Tags show which account each machine (this one and every Herdr
  machine) is on; click an account, then a machine, to switch that machine to it. It reads usage
  every 1, 2, 5, 10 or 30 minutes (click the interval to change it). Drag the line above it to resize.

- **Close or keep running.** The × on a tab or a pane asks: hide it and keep its programs running
  (a tab leaves the bar for the "hidden" button in the status bar, which lists them to bring back; a
  sub-agent goes back under its parent), or end the program it names, and only that (plus its
  sub-agents without a pane, which it lists). × on a pane that is only showing a sub-agent for now
  goes back to the pane's own program and ends nothing.
- **Right-click an agent** (or sub-agent) in Agents to open it beside the focused pane, on the
  right or below, go to it, or end it.

## Install

Open Herdr once, install FiraCode Nerd Font, Geist (the UI font), git, and the GitHub CLI (`gh auth login`; the PRs and
Todo panels use it, with the `read:org` and `project` scopes for boards). Then, from this repo:

- Linux, macOS: `./scripts/install.sh` (or `--link` to symlink, so `git pull` updates it)
- Windows: `powershell -ExecutionPolicy Bypass -File scripts\install.ps1`

Both install Herdr Glass first if it isn't there, then switch to Konsole Glass. Ctrl+Shift+L
switches layouts. Herdr doesn't notice edits made through symlinks: restart Herdr to reload.

They also apply `settings/settings.json`, the rest of the look: zoom 0.9, FiraCode at weight 550
without ligatures, line height 0.8, cell width 0.95, the Geist UI font (and sounds on, telemetry
off). It's merged over your Herdr settings, and your old file is kept as `settings.json.bak-<time>`.
Skip it with `--no-settings` (Windows: `-NoSettings`).

### Without cswap

The Claude usage block needs [claude-swap](https://pypi.org/project/claude-swap/) (`cswap`). Without
it, the block hides itself the first time it looks. To hide or show it yourself: Glass (the sliders
button in the tab bar) → Window → Claude usage → Hidden or Shown.

## Rendering the shaders

    python3 shader/mesh_drift.py "backgrounds/Mesh Drift.png" 2560 1600 8   # the background
    python3 shader/mesh_drift.py assets mods/kg-hero                      # the banner's fields and grain
    python3 shader/fluted_glass.py "backgrounds/Fluted Glass.png" 2560 1600 8   # blur 0.006 of the shorter side; a 5th argument changes it

Needs numpy and Pillow.

## Licence

MIT, see LICENSE. `mods/kg-tabs`, `mods/kg-agents`, `mods/kg-pane` and `mods/kg-status` are derived from Herdr Glass (MIT) and
Herdr's `tabs`, `agents`, `pane` and `workspace-status` mods (Apache-2.0); icons follow Lucide (ISC). See NOTICE and `licenses/`.
