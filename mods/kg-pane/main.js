// kg-pane: Herdr Glass's pane header (herdr-glass-pane); its × asks whether to end the terminal or
// only hide it (kg-menu).
// glass: a clone of Herdr's `pane` mod 0.1.18 (Apache-2.0, see NOTICE), changed for Herdr Glass:
// the header's content sits 16px from the pane's rounded edge instead of 10px.
// A pane's header, for layouts that frame their panes:
//   { "tab": "active", "pane": { "header": { "content": { "mod": "kg-pane" } } } }
// Shows the program's icon (the app's program table), the agent's name or
// the terminal's title, the folder, and the agent's status; buttons split, zoom and close
// this pane. Props from the app: { pane, terminal }. Click: focus the pane.

import { View, div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { panes, props, run, theme, home, layout, openOverlay, terminals, focused, layoutOptions } from "herdr";

// A working agent's ring. Animations on (the layout's switch, Settings › Look): the ring spins
// smoothly, which redraws the whole window 10 times a second while any agent works. Off: Fira Code's
// own spinner glyphs (U+EE06–EE0B) step 4 times a second on Herdr's shared clock, so every ring
// steps in the same redraw.
const TICKS = ["\uEE06", "\uEE07", "\uEE08", "\uEE09", "\uEE0A", "\uEE0B"];
const ring = (color) => layoutOptions().animations === true
  ? svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(color).spin(900)
  : div().size(12).flex_none().flex().items_center().justify_center()
    .font_family("FiraCode Nerd Font").text_size(12).text_color(color).frames(TICKS, 250);
// A colour with this alpha; a theme colour that already has one (#rrggbbaa) keeps only #rrggbb.
const alpha = (color, aa) => color.slice(0, 7) + aa;


// Match the first visible tab frame, including the active child of a stack.
function paneFrame(node) {
  if (!node || node.hidden) return null;
  if (node.content?.tab && node.content.pane) return node.content.pane;
  let children = node.children ?? [];
  if (node.type === "stack") {
    const visible = children.filter(child => !child.hidden);
    children = [visible.find(child => child.id === node.active) ?? visible[0]];
  }
  for (const child of children) {
    const frame = paneFrame(child);
    if (frame) return frame;
  }
  return null;
}

function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

function folder(cwd) {
  if (!cwd) return "";
  const h = home();
  return cwd === h ? "~" : cwd.startsWith(h + "/") ? "~" + cwd.slice(h.length) : cwd;
}

export default class Pane extends View {
  init() { this.hovered = false; }

  me() {
    return panes().find((p) => p.pane === props()?.pane);
  }

  button(t, id, icon, command, args) {
    return div()
      .id(id)
      .p(3)
      .rounded(4)
      .text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        run(command, args);
      })
      .child(svg(`mods/kg-pane/${icon}.svg`).size(14));
  }

  // A terminal pane asks whether to end it or only hide it (kg-menu); a mod pane just closes.
  // A pane showing another terminal for now (terminal.show, e.g. a sub-agent in its parent's pane)
  // still belongs to its own terminal, and only the focused pane says what it shows: focus it first,
  // then either go back (ending nothing) or ask what to do with its own terminal (kg-menu).
  // Not named close(): Herdr calls a mod's close() itself when its pane goes away.
  askClose(p, name, cx) {
   
    if (!p?.pane) return; // never a bare pane.close: with no pane it closes whatever is focused
    if (!p.terminal) return run("pane.close", { pane: p.pane });
    run("pane.focus", { pane: p.pane });
    cx.timer.after(60, () => {
      const f = focused();
      if (f?.pane === p.pane && f.shown && f.shown !== p.terminal) return run("terminal.show", { pane: p.pane });
      const own = terminals().find(x => x.address === p.terminal);
      openOverlay({ mod: "kg-menu", kind: "popup", at: "pointer", width: 300,
        props: { menu: "close", kind: "pane", pane: p.pane, terminal: p.terminal, parent: own?.parent ?? null, title: name } });
    });
  }

  render(cx) {
    const t = theme();
    const p = this.me();
    if (!p) return div();
    const name = p.name || ((p.program?.agent || p.program?.shell) && p.program.name) || p.title || p.program?.name || "shell";
    const pic = icon(p.program, 14, t.dim);
    const st = p.status;
    const pane = p.pane;
    const bottom = paneFrame(layout())?.header?.position === "bottom";
    return h_flex()
      .id(`pane-head-${pane}`)
      .size_full()
      // glass: 16px in, like the sidebar's labels and the terminal's text below it.
      .px(16)
      .gap(8)
      .items_center()
      .bg(t.background)
      .when(bottom, el => el.border_t(1))
      .when(!bottom, el => el.border_b(1))
      .border_color(t.border)
      .text_size(12)
      .on_hover((hovered, cx) => { this.hovered = hovered; cx.notify(); })
      .on_click(() => run("pane.focus", { pane }))
      .when(Boolean(pic), (el) => el.child(pic))
      .child(div().flex_none().truncate().max_w(260).font_medium().text_color(t.foreground).child(name))
      .child(div().flex_1().truncate().text_color(t.dim).child(folder(p.cwd)))
      .when(st === "working", el => el.child(ring(t.working)))
      .when(st === "blocked", el => el.child(div().flex_none().px(6).h(18).flex().items_center().rounded(5).bg(alpha(t.blocked, "26")).text_size(10.5).font_semibold().text_color(t.blocked).child("Needs you")))
      .when(st === "done", el => el.child(div().size(7).flex_none().rounded(4).bg(t.done)))
      .when(this.hovered, el => el
        .child(this.button(t, `ph-r-${pane}`, "split-right", "pane.split", { direction: "right", pane }))
        .child(this.button(t, `ph-d-${pane}`, "split-down", "pane.split", { direction: "down", pane }))
        .child(this.button(t, `ph-z-${pane}`, p.zoomed ? "unzoom" : "zoom", "pane.zoom", { pane }))
        .child(div().id(`ph-x-${pane}`).p(3).rounded(4).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => { cx.stop_propagation(); this.askClose(p, name, cx); })
          .child(svg("mods/kg-pane/close.svg").size(14))));
  }
}

// A render error shows here with its message and a Copy button (Herdr's own "could not be rendered" has none).
import { div as __kgDiv } from "gpui-kit";
import { theme as __kgTheme } from "herdr";
{
  const render = Pane.prototype.render;
  Pane.prototype.render = function (...args) {
    try { return render.apply(this, args); } catch (e) { return __kgErr("kg-pane", e); }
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
