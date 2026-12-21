// kg-tabs: Herdr Glass's tab bar with Questions, PRs and Todo panel buttons (Konsole Glass).
// Questions (kg-ask): this bar reads the Claude question queues (`claude-ask ls --json`, here and on each
// ready machine, every 4 s while the window is visible), shares them as "kg-ask.list", shows the count and
// the nearest countdown, and opens the Questions panel when a new one arrives.
// glass: a clone of Herdr's `tabs` mod 0.1.18 (Apache-2.0, see NOTICE), changed for Herdr Glass:
// no bottom border, since the bar sits in a glass card with its own border, and the
// sidebar's spacing: tab pills 8px from the card's edge with an 8px radius, 26px high like
// the panel buttons. Blocks after it in its row (a mod's own panel button) get the edge.
import { View, div, svg, image } from "gpui-kit";
import { h_flex, ScrollHandle } from "gpui-base";
import { spaces, panes, run, openOverlay, theme, window, shared, setShared, layout, settings, exec, machines, checking, layoutOptions } from "herdr";

// A working agent's ring. Animations on (the layout's switch, Settings › Look): the ring spins
// smoothly, which redraws the whole window 10 times a second while any agent works. Off: Fira Code's
// own spinner glyphs (U+EE06–EE0B) step 4 times a second on Herdr's shared clock, so every ring
// steps in the same redraw.
const TICKS = ["\uEE06", "\uEE07", "\uEE08", "\uEE09", "\uEE0A", "\uEE0B"];
const ring = (color) => layoutOptions().animations === true
  ? svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(color).spin(900)
  : div().size(12).flex_none().flex().items_center().justify_center()
    .font_family("FiraCode Nerd Font").text_size(12).text_color(color).frames(TICKS, 250);


// Konsole Glass panels, always offered; Files and Changes follow the welcome's choice.
const OURS = ["asks", "prs", "todo"];

// glass: true when this mod's block has blocks after it in its row, such as a mod's own
// panel button; then they carry the bar's right edge and this one ends with the 3px gap.
function followed(node) {
  const kids = node?.children ?? [];
  const at = kids.findIndex(k => k.content?.mod === "kg-tabs");
  if (at >= 0) return node.type === "row" && at < kids.length - 1;
  return kids.some(followed);
}

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// Same as the agents mod: drops a status glyph, keeps a leading bracket or quote.
const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();

// A tab Herdr named (unnamed, or after its program) follows its agent's live
// title, as the agents list does; a name the person gave stays.
function label(tab, lead) {
  const prog = lead?.program?.name;
  const base = tab.named ? tab.name : prog ?? "Terminal";
  if (!lead?.program?.agent) return base;
  const live = clean(lead.title);
  // clean() would strip a path's leading ~ or /: test the title with only its status glyph gone.
  const path = /^[~/]|^[A-Za-z]:\\/.test((lead.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== lead.terminal && live !== prog && !path && !live.includes("@") && live.toLowerCase() !== lead.program.key;
  return (tab.name === prog || !tab.named) && telling ? live : base;
}

const left = (s) => (s <= 0 ? "0:00" : s < 3600 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : `${Math.floor(s / 3600)}h`);

export default class Tabs extends View {
  init(_props, cx) {
    this.asksSeen = new Set(); // questions the panel has already opened for
    if (!checking()) {
      this.readAsks(cx);
      cx.timer.every(4000, (cx) => { if (window()?.visible) this.readAsks(cx); });
      cx.timer.every(1000, (cx) => { if ((shared("kg-ask.list") ?? []).length) cx.notify(); }); // the countdown
    }
    this.pressed = null;
    this.scroll = ScrollHandle.new();
    try { this.panels = JSON.parse(localStorage.getItem("panels") ?? "{}"); } catch { this.panels = {}; }
    if (!this.panels || typeof this.panels !== "object" || Array.isArray(this.panels)) this.panels = {};
    this.swipe = { acc: 0, steps: 0, at: 0, last: 0 };
  }

  // One tab per wheel notch. A touchpad or smooth-scrolling mouse sends many
  // small events per gesture: a short swipe or one smoothed notch (about
  // 25 px) switches one tab, a longer swipe keeps going a tab per 60 px, at
  // most one every 100 ms so each shows.
  wheel(e) {
    if (e.delta_lines) {
      if (e.delta_lines.y) run(e.delta_lines.y > 0 ? "tab.prev" : "tab.next");
      return;
    }
    const s = this.swipe, now = Date.now();
    // Phases often arrive only as moves (a macOS touchpad included): a pause
    // or a turn starts a new gesture.
    if (e.touch_phase === "started" || now - s.at > 250 || e.delta.y * s.acc < 0) Object.assign(s, { acc: 0, steps: 0 });
    s.at = now;
    s.acc += e.delta.y;
    const need = s.steps ? 60 : 20;
    if (Math.abs(s.acc) < need || now - s.last < 100) return;
    s.acc -= Math.sign(s.acc) * need;
    s.steps++;
    s.last = now;
    run(e.delta.y > 0 ? "tab.prev" : "tab.next");
  }

  // Every machine's open Claude questions, oldest first; a machine without claude-ask adds none.
  readAsks(cx) {
    if (this.readingAsks) return;
    this.readingAsks = true;
    cx.spawn(async (cx) => {
      const hosts = [null, ...machines().filter(m => m.name && m.layout === "ready").map(m => m.name)];
      const all = [];
      await Promise.all(hosts.map(async (m) => {
        try {
          const r = await exec("claude-ask", ["ls", "--json"], m ? { on: m, timeout: 15000 } : { timeout: 15000 });
          if (r.code !== 0) return;
          const d = JSON.parse(r.stdout), skew = Date.now() / 1000 - d.now; // that machine's clock against ours
          for (const a of d.questions) all.push({ ...a, machine: m, skew });
        } catch { /* no claude-ask there, or offline */ }
      }));
      this.readingAsks = false;
      all.sort((a, b) => a.created - b.created);
      setShared("kg-ask.list", all);
      const fresh = all.filter(a => !this.asksSeen.has(`${a.machine ?? ""}|${a.id}`));
      for (const a of fresh) this.asksSeen.add(`${a.machine ?? ""}|${a.id}`);
      if (fresh.length) { run("layout.select", { stack: "panel-body", child: "asks" }); run("layout.show", { id: "panel" }); }
      cx.notify();
    });
  }

  // The side panel is remembered per space: switching shows that space's choice
  // (closed if it never had one), and opening or closing it records it.
  syncPanel(space, panel, body, enabled) {
    if (!space || !panel) return;
    const now = panel.hidden ? null : body?.active ?? null;
    if (space.id !== this.space) {
      const first = this.space === undefined;
      this.space = space.id; this.pending = null;
      if (!(first && !(space.id in this.panels))) {
        const stored = this.panels[space.id] ?? null, want = enabled.includes(stored) ? stored : null;
        if (want !== now) {
          this.pending = { want, until: Date.now() + 1000 };
          if (want) { run("layout.select", { stack: "panel-body", child: want }); run("layout.show", { id: "panel" }); }
          else run("layout.hide", { id: "panel" });
          return;
        }
      }
    }
    // Until the restore lands (or something else won), the old state isn't a choice.
    if (this.pending) {
      if (this.pending.want !== now && Date.now() < this.pending.until) return;
      this.pending = null;
    }
    if (this.panels[space.id] === now) return;
    this.panels[space.id] = now;
    localStorage.setItem("panels", JSON.stringify(this.panels));
  }

  render() {
    const t = theme();
    const space = spaces().find(p => p.active);
    // Settled tabs (kg-menu's "Hide, keep running") leave the bar; the status bar's hidden button lists them.
    const shown = (space?.tabs ?? []).filter(c => !c.settled || c.active);
    const active = shown.findIndex(tab => tab.active);
    const selected = shown[active]?.id;
    if (selected !== this.selected || active !== this.selectedIndex) {
      this.selected = selected;
      this.selectedIndex = active;
      if (active >= 0) this.scroll.scroll_to_item(active);
    }
    const stop = (_e, cx) => cx.stop_propagation();
    const button = (id, label, action) => div().id(id).size(26).flex_none().flex().items_center().justify_center().rounded(8).text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", stop).on_click(action).child(label);
    const item = (c, i) => {
      const lead = panes().find(p => p.tab === c.id && p.program?.agent) ?? panes().find(p => p.tab === c.id);
      const program = lead?.program;
      const name = label(c, lead);
      return h_flex().id(`tab-${c.id}`).h(26).px(8).gap(7).rounded(8).items_center().flex_none().text_size(12.8)
        // A rename or status dot on this or an earlier tab can push the active one out.
        .when(i <= active, el => el.on_size_change((_size, cx) => { this.scroll.scroll_to_item(active); cx.notify(); }))
        .border(1).border_color(c.active ? t.border : t.chrome).bg(c.active ? t.raised : t.chrome).text_color(c.active ? t.foreground : t.muted)
        .hover(s => s.bg(t.hover))
        .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.pressed = i; if (e.click_count === 2) run("tab.rename", { id: c.id }); })
        .on_mouse_up("left", () => {
          const from = this.pressed; this.pressed = null;
          if (from !== null && from !== i) run("tab.move", { id: shown[from].id, index: space.tabs.findIndex(x => x.id === c.id) + 1 });
          else run("tab.select", { id: c.id });
        })
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: c.id, space: space.id } } }); })
        .when(Boolean(program?.icon), el => el.child(program.tint ? svg(program.icon).size(14).text_color(t.muted) : image(program.icon).size(14)))
        .child(div().max_w(170).truncate().child(c.zoomed ? `${name} Z` : name))
        .when(c.status === "working", el => el.child(ring(t.working)))
        .when(c.status === "blocked" || c.status === "done", el => el.child(div().size(6).rounded(3).bg(t[c.status])))
        .when(c.active, el => el.child(div().id(`close-${c.id}`).text_color(t.dim).on_mouse_down("left", stop).on_click((_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "kg-menu", kind: "popup", at: "pointer", width: 300, props: { menu: "close", kind: "tab", id: c.id, title: name } }); }).child(svg("mods/pane/close.svg").size(12))));
    };
    const root = layout(), sidebar = find(root, "sidebar"), w = window();
    // Old saved rails and a dragged-narrow sidebar can be smaller than the window buttons.
    const lightsPadding = w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen && root?.traffic_lights
      ? Math.max(8, (root.traffic_lights[0] + 64) / settings().zoom - (sidebar?.hidden ? 0 : sidebar?.size?.px ?? 0))
      : 8;
    const panel = find(root, "panel"), body = find(root, "panel-body");
    const enabled = [...OURS, ...(shared("workspace.panels") ?? ["files", "changes"])];
    const asks = shared("kg-ask.list") ?? [];
    const soonest = asks.length ? Math.min(...asks.map(a => a.deadline + (a.skew ?? 0) - Date.now() / 1000)) : 0;
    this.syncPanel(space, panel, body, enabled);
    const panelButton = (id, label, icon, badge = 0) => {
      const on = panel && !panel.hidden && body?.active === id;
      return h_flex().id(`panel-${id}`).h(26).px(8).gap(5).flex_none().items_center().rounded(8)
        .text_size(12).bg(on ? t.selected : t.chrome).text_color(on ? t.foreground : t.muted)
        .hover(s => s.bg(t.hover)).on_mouse_down("left", stop)
        .on_click(() => {
          if (on) run("layout.hide", { id: "panel" });
          else { run("layout.select", { stack: "panel-body", child: id }); run("layout.show", { id: "panel" }); }
        }).child(svg(icon).size(14)).child(label)
        .when(badge > 0, el => el.child(div().h(16).min_w(16).px(4).rounded(8).bg(t.blocked).text_color("#1b1f27").text_size(10.5).flex().items_center().justify_center().child(String(badge))));
    };
    return h_flex().size_full().min_w(0).pr(followed(root) ? 3 : 8).pl(lightsPadding).gap(3).items_center().bg(t.chrome)
      .on_mouse_up("left", () => { this.pressed = null; })
      .on_scroll_wheel(e => this.wheel(e))
      .child(h_flex().id("tab-scroll").flex_1().min_w(0).h_full().items_center().gap(3).overflow_x_scrollbar().track_scroll(this.scroll)
        .on_size_change((_size, cx) => { if (active >= 0) { this.scroll.scroll_to_item(active); cx.notify(); } })
        .children(shown.map(item)))
      .child(button("tab-new", "+", () => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 })))
      .child(panelButton("asks", asks.length ? `Questions ${left(soonest)}` : "Questions", "mods/kg-tabs/ask.svg", asks.length))
      .when(enabled.includes("files"), el => el.child(panelButton("files", "Files", "mods/files/file.svg")))
      .when(enabled.includes("changes"), el => el.child(panelButton("changes", "Changes", "mods/changes/changes.svg")))
      .child(panelButton("prs", "PRs", "mods/kg-tabs/pr.svg"))
      .child(panelButton("todo", "Todo", "mods/kg-tabs/todo.svg"))
      .child(button("glass", svg("mods/kg-look/sliders.svg").size(14), () => run("mod.open", { name: "kg-look" })))
      .when(w?.buttons, el => el.child(button("minimize", w.platform === "windows" ? svg("mods/kg-tabs/win-min.svg").size(16) : "−", () => run("window.minimize")))
        .child(button("maximize", w.platform === "windows" ? svg(`mods/kg-tabs/${w.maximized ? "win-restore" : "win-max"}.svg`).size(16) : "□", () => run("window.maximize")))
        .child(button("close-window", w.platform === "windows" ? svg("mods/kg-tabs/win-close.svg").size(16) : svg("mods/pane/close.svg").size(13), () => run("window.close"))));
  }
}

// A render error shows here with its message and a Copy button (Herdr's own "could not be rendered" has none).
import { div as __kgDiv } from "gpui-kit";
import { theme as __kgTheme } from "herdr";
{
  const render = Tabs.prototype.render;
  Tabs.prototype.render = function (...args) {
    try { return render.apply(this, args); } catch (e) { return __kgErr("kg-tabs", e); }
  };
}
function __kgErr(mod, e) {
  const text = `${mod}: ${e && e.stack ? e.stack : String(e)}`;
  const t = __kgTheme();
  return __kgDiv().size_full().p(10).flex().flex_col().gap(6).text_size(11.5).text_color(t.foreground)
    .child(__kgDiv().flex().items_center().gap(8)
      .child(__kgDiv().flex_1().text_color(t.blocked).child(`${mod} could not be rendered`))
      .child(__kgDiv().id(`${mod}-copy-error`).h(22).px(9).rounded(6).flex().items_center().bg(t.raised).hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => cx.write_to_clipboard(text)).child("Copy error")))
    .child(__kgDiv().flex_1().min_h(0).overflow_hidden().text_color(t.muted).font_family("FiraCode Nerd Font").text_size(10.5).child(text));
}
