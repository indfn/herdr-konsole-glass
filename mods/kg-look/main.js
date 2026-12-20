// kg-look: Konsole Glass's look, adjusted live. Three tabs:
// - Panes: the terminal panes' colour and opacity, outline and focused outline (colour, opacity,
//   thickness), corners and the gap between split panes;
// - Cards: the same for the sidebar, tab bar, side panel and status bar, plus their shadow;
// - Window: the outer padding, the gap between cards, the terminal's padding, the accent colour,
//   whether the sidebar shows Claude usage (kg-usage), and Low GPU: no background picture, blur,
//   transparency, shadows or animated banner (kg-hero), so Herdr costs next to no GPU. The full look is
//   kept in shared("kg-look.full") and comes back when Low GPU is turned off.
// Every change applies through layout.set, which also saves the layout file (through a symlink, if it
// is one). Opened from the tab bar's sliders button or the palette ("Glass: …").
import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, SliderState, Slider, SliderTrack, SliderIndicator, SliderThumb } from "gpui-base";
import { layout, run, theme, closeOverlay, props, shared, setShared } from "herdr";

// The full look Low GPU keeps: { layout: the layout's name, tree }.
const KEPT = "kg-look.full";

const DEFAULTS = {
  pane: { bg: "#2e3440", bgA: 65, line: "#ffffff", lineA: 8, lineW: 1, focus: "#88c0d0", focusA: 40, focusW: 1, radius: 16, gap: 10 },
  card: { bg: "#2e3440", bgA: 65, line: "#88c0d0", lineA: 15, lineW: 1, radius: 16, shadow: "lg" },
  win: { padding: 10, gap: 10, padV: 14, padH: 16, accent: "#3daee9", usage: true },
};
const CARDS = ["sidebar", "tabs", "panel", "status"];
const TABS = { pane: "Panes", card: "Cards", win: "Window" };
// [key, label, min, max, unit]
const SLIDERS = {
  pane: [["bgA", "Background opacity", 0, 100, "%"], ["lineA", "Outline opacity", 0, 100, "%"], ["lineW", "Outline thickness", 0, 4, "px"],
    ["focusA", "Focused outline opacity", 0, 100, "%"], ["focusW", "Focused outline thickness", 0, 4, "px"],
    ["radius", "Corner radius", 0, 28, "px"], ["gap", "Gap between split panes", 0, 30, "px"]],
  card: [["bgA", "Background opacity", 0, 100, "%"], ["lineA", "Outline opacity", 0, 100, "%"], ["lineW", "Outline thickness", 0, 4, "px"],
    ["radius", "Corner radius", 0, 28, "px"]],
  win: [["padding", "Window padding", 0, 40, "px"], ["gap", "Gap between cards", 0, 30, "px"],
    ["padV", "Terminal padding, top and bottom", 0, 40, "px"], ["padH", "Terminal padding, left and right", 0, 40, "px"]],
};
const COLORS = { pane: [["bg", "Background"], ["line", "Outline"], ["focus", "Focused outline"]],
  card: [["bg", "Background"], ["line", "Outline"]], win: [["accent", "Accent"]] };
const SWATCHES = ["#2e3440", "#3b4252", "#232831", "#15171d", "#000000", "#3daee9", "#88c0d0", "#1abc9c", "#9b59b6", "#f67400", "#fdbc4b", "#ffffff"];

const hex = (pct) => Math.round(pct / 100 * 255).toString(16).padStart(2, "0");
const rgb = (color, fallback) => /^#[0-9a-f]{6}/i.test(color ?? "") ? color.slice(0, 7).toLowerCase() : fallback;
const pct = (color, fallback) => typeof color === "string" && color.length >= 7 ? Math.round(parseInt(color.slice(7, 9) || "ff", 16) / 255 * 100) : fallback;
const parseHex = (text) => { const m = /^#?([0-9a-f]{6})$/i.exec(text.trim()); return m ? `#${m[1].toLowerCase()}` : null; };

const LOW_BG = "#1d2128";
// An 8-digit colour as the solid colour it shows over LOW_BG (a translucent white hover stays a faint grey).
const opaque = (c) => {
  if (typeof c !== "string" || !/^#[0-9a-f]{8}$/i.test(c)) return c;
  const a = parseInt(c.slice(7, 9), 16) / 255;
  const ch = (s, i) => parseInt(s.slice(i, i + 2), 16);
  return "#" + [1, 3, 5].map(i => Math.round(ch(LOW_BG, i) + (ch(c, i) - ch(LOW_BG, i)) * a).toString(16).padStart(2, "0")).join("");
};
// The Low GPU look of a layout tree, in place: solid colours, no picture, blur, shadows or banner.
function flatten(tree) {
  Object.assign(tree, { background: LOW_BG, window_blur: false, terminal_opacity: 1 });
  tree.colors = Object.fromEntries(Object.entries(tree.colors ?? {}).map(([k, c]) =>
    [k, ["background", "canvas", "chrome"].includes(k) ? LOW_BG : opaque(c)]));
  const walk = (n) => {
    if (typeof n.background === "string") n.background = opaque(n.background);
    delete n.shadow;
    if (n.id === "hero") n.hidden = true;
    const pane = n.content?.pane;
    if (pane && typeof pane.background === "string") pane.background = opaque(pane.background);
    (n.children ?? []).forEach(walk);
  };
  walk(tree);
  return tree;
}

function find(node, test) {
  if (!node) return null;
  if (test(node)) return node;
  for (const c of node.children ?? []) { const f = find(c, test); if (f) return f; }
  return null;
}

// What the layout shows now, in the dialog's terms.
function read(root) {
  const D = DEFAULTS;
  const p = find(root, n => n.content?.tab === "active")?.content?.pane ?? {};
  const c = find(root, n => n.id === "sidebar") ?? {};
  return {
    pane: { bg: rgb(p.background, D.pane.bg), bgA: pct(p.background, D.pane.bgA),
      line: rgb(p.border?.color, D.pane.line), lineA: pct(p.border?.color, D.pane.lineA), lineW: p.border?.width ?? D.pane.lineW,
      focus: rgb(p.focus?.color, D.pane.focus), focusA: pct(p.focus?.color, D.pane.focusA), focusW: p.focus?.width ?? D.pane.focusW,
      radius: p.radius ?? D.pane.radius, gap: p.gap ?? D.pane.gap },
    card: { bg: rgb(c.background, D.card.bg), bgA: pct(c.background, D.card.bgA),
      line: rgb(c.border?.color, D.card.line), lineA: pct(c.border?.color, D.card.lineA), lineW: c.border?.width ?? D.card.lineW,
      radius: c.radius ?? D.card.radius, shadow: c.shadow ?? "none" },
    win: { padding: root?.padding ?? D.win.padding, gap: root?.gap ?? D.win.gap,
      padV: root?.terminal_padding?.[0] ?? D.win.padV, padH: root?.terminal_padding?.[1] ?? D.win.padH,
      accent: rgb(root?.colors?.accent, D.win.accent), usage: !find(root, n => n.id === "usage")?.hidden },
  };
}

export default class Look extends View {
  init() {
    this.cfg = read(this.kept()?.tree ?? layout());
    this.tab = "pane";
    this.last = 0;
    this.sliders = {};
    this.inputs = {};
    for (const [g, list] of Object.entries(SLIDERS)) for (const [k, , min, max] of list) {
      const s = SliderState.new({ min, max, value: this.cfg[g][k] });
      s.on("change", (_v, cx) => { this.cfg[g][k] = Math.round(s.value()); if (Date.now() - this.last > 90) this.apply(); cx.notify(); });
      s.on("release", (_v, cx) => { this.cfg[g][k] = Math.round(s.value()); this.apply(); cx.notify(); });
      this.sliders[`${g}.${k}`] = s;
    }
    for (const [g, list] of Object.entries(COLORS)) for (const [k] of list) {
      const input = InputState.new({ value: this.cfg[g][k], placeholder: "#rrggbb" });
      input.on("change", (_e, cx) => {
        const c = parseHex(input.value());
        if (c && c !== this.cfg[g][k]) { this.cfg[g][k] = c; this.apply(); cx.notify(); }
      });
      this.inputs[`${g}.${k}`] = input;
    }
  }

  // Put this.cfg into the live layout (or into base: the full look Low GPU kept).
  apply(base, lowOn) {
    this.last = Date.now();
    const low = lowOn ?? this.low();
    const live = base ?? (low ? this.kept()?.tree : null) ?? layout();
    if (!live) return;
    const tree = JSON.parse(JSON.stringify(live));
    const { pane: P, card: C, win: W } = this.cfg;
    const walk = (n) => {
      const pane = n.content?.tab === "active" ? n.content.pane : null;
      if (pane) Object.assign(pane, { background: P.bg + hex(P.bgA), radius: P.radius, gap: P.gap,
        border: { width: P.lineW, color: P.line + hex(P.lineA) }, focus: { width: P.focusW, color: P.focus + hex(P.focusA) } });
      if (CARDS.includes(n.id)) {
        Object.assign(n, { background: C.bg + hex(C.bgA), border: { width: C.lineW, color: C.line + hex(C.lineA) },
          radius: n.id === "status" ? Math.max(0, C.radius - 4) : C.radius });
        if (n.id !== "status") { if (C.shadow === "none") delete n.shadow; else n.shadow = C.shadow; }
      }
      if (n.gap !== undefined && n !== tree) n.gap = W.gap;
      if (n.id === "usage") { if (W.usage) delete n.hidden; else n.hidden = true; }
      (n.children ?? []).forEach(walk);
    };
    walk(tree);
    Object.assign(tree, { padding: W.padding, gap: W.gap, terminal_padding: [W.padV, W.padH] });
    tree.colors = { ...tree.colors, accent: W.accent, working: W.accent, selected: W.accent + "33" };
    // Low GPU: the full look stays kept (with this change in it); the layout gets its flat version.
    if (low) { setShared(KEPT, { layout: shared("layout"), tree }); run("layout.set", { layout: flatten(JSON.parse(JSON.stringify(tree))) }); }
    else run("layout.set", { layout: tree });
  }

  // The kept full look, only while it belongs to the layout shown (another layout, or none kept: null).
  kept() { const k = shared(KEPT); return k && k.tree && k.layout === shared("layout") ? k : null; }
  low() { return !!this.kept(); }

  setLow(on) {
    if (on === this.low()) return;
    if (on) { const live = layout(); if (!live) return; this.apply(JSON.parse(JSON.stringify(live)), true); }
    else { const full = this.kept()?.tree; setShared(KEPT, null); if (full) this.apply(full, false); }
  }

  setColor(g, k, c) {
    this.cfg[g][k] = c;
    this.inputs[`${g}.${k}`].set_value(c);
    this.apply();
  }

  reset(g) {
    this.cfg[g] = { ...DEFAULTS[g] };
    for (const [k] of SLIDERS[g]) this.sliders[`${g}.${k}`].set_value(this.cfg[g][k]);
    for (const [k] of COLORS[g]) this.inputs[`${g}.${k}`].set_value(this.cfg[g][k]);
    this.apply();
  }

  render() {
    const t = theme();
    const g = this.tab;
    const chip = (id, label, on, action) => div().id(id).h(26).px(11).rounded(7).flex().items_center().text_size(12)
      .bg(on ? t.selected : t.raised).text_color(on ? t.foreground : t.muted).border(1).border_color(on ? t.accent : "#00000000")
      .hover(s => s.bg(on ? t.selected : t.hover)).on_click((_e, cx) => { action(); cx.notify(); }).child(label);
    const slider = ([k, label, , , unit]) => {
      const s = this.sliders[`${g}.${k}`];
      return v_flex().gap(4)
        .child(h_flex().items_center().child(div().flex_1().text_size(12.5).child(label))
          .child(div().text_size(12).text_color(t.muted).child(`${this.cfg[g][k]}${unit}`)))
        .child(Slider.new(s).child(SliderTrack.new(s).flex().items_center().h(20).w_full().child(
          SliderIndicator.new(s).relative().w_full().h(6).rounded(3).bg(t.raised)
            .range_style((fill) => fill.rounded(3).bg(t.accent))
            .child(SliderThumb.new(s).size(16).rounded(8).bg("#eaf9ff").border(2).border_color(t.accent).ml(-8)))));
    };
    const color = ([k, label]) => v_flex().gap(6)
      .child(h_flex().items_center().gap(8)
        .child(div().flex_1().text_size(12.5).child(label))
        .child(div().size(20).rounded(6).border(1).border_color(t.border).bg(this.cfg[g][k]))
        .child(Input.new(this.inputs[`${g}.${k}`]).w(92).h(26).px(8).rounded(7).border_1().border_color(t.border)
          .bg("#1b1f27b3").text_size(12).font_family("FiraCode Nerd Font")))
      .child(h_flex().gap(5).flex_wrap().children(SWATCHES.map(c =>
        div().id(`sw-${g}-${k}-${c}`).size(20).rounded(6).bg(c).border(this.cfg[g][k] === c ? 2 : 1)
          .border_color(this.cfg[g][k] === c ? t.accent : "#ffffff26").hover(s => s.border_color(t.accent))
          .on_click((_e, cx) => { this.setColor(g, k, c); cx.notify(); }))));
    const section = (title) => div().pt(4).text_size(10.5).text_color(t.dim).child(title.toUpperCase());

    return v_flex().size_full().p(18).gap(12).text_color(t.foreground)
      .child(h_flex().items_center().gap(6)
        .child(div().flex_1().text_size(15).child("Glass"))
        .children(Object.entries(TABS).map(([id, label]) => chip(`tab-${id}`, label, g === id, () => { this.tab = id; }))))
      .child(v_flex().id(`body-${g}`).flex_1().min_h(0).gap(12).pr(6).overflow_y_scrollbar()
        .child(section("Colours"))
        .children(COLORS[g].map(color))
        .child(section(g === "win" ? "Spacing" : "Opacity, outline and corners"))
        .children(SLIDERS[g].map(slider))
        .when(g === "card", el => el.child(section("Shadow")).child(h_flex().gap(6).children(
          ["none", "sm", "md", "lg"].map(v => chip(`sh-${v}`, v === "none" ? "None" : v.toUpperCase(), this.cfg.card.shadow === v,
            () => { this.cfg.card.shadow = v; this.apply(); })))))
        .when(g === "win", el => el.child(section("Sidebar")).child(h_flex().gap(6).items_center()
          .child(div().flex_1().text_size(12.5).child("Claude usage (cswap)"))
          .child(chip("usage-on", "Shown", this.cfg.win.usage, () => { this.cfg.win.usage = true; this.apply(); }))
          .child(chip("usage-off", "Hidden", !this.cfg.win.usage, () => { this.cfg.win.usage = false; this.apply(); })))
          .child(section("GPU")).child(h_flex().gap(6).items_center()
          .child(div().flex_1().text_size(12.5).child("Low GPU: no picture, blur, transparency, shadows or banner"))
          .child(chip("low-on", "On", this.low(), () => this.setLow(true)))
          .child(chip("low-off", "Off", !this.low(), () => this.setLow(false))))))
      .child(h_flex().gap(8).items_center()
        .child(div().flex_1().text_size(11).text_color(t.dim).child("Changes apply and save as you go."))
        .child(chip("reset", `Reset ${TABS[g].toLowerCase()}`, false, () => this.reset(g)))
        .child(chip("done", "Done", false, () => closeOverlay(props().overlay))));
  }
}

// A render error shows here with its message and a Copy button (Herdr's own "could not be rendered" has none).
import { div as __kgDiv } from "gpui-kit";
import { theme as __kgTheme } from "herdr";
{
  const render = Look.prototype.render;
  Look.prototype.render = function (...args) {
    try { return render.apply(this, args); } catch (e) { return __kgErr("kg-look", e); }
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
