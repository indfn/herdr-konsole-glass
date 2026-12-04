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
import { panes, props, run, theme, home, layout, openOverlay, terminals, focused } from "herdr";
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
      .when(st === "working", el => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)))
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
