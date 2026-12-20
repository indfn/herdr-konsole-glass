// kg-menu: Konsole Glass's small pop-up menus, opened at the pointer by other kg mods.
// - props.menu "close": asked before a tab's or a pane's × closes it. Keep running hides it without
//   ending anything (a tab is settled: out of the lists, back when shown or when an agent in it
//   needs you; a pane is parked: a sub-agent goes back under its parent in Agents). End ends the
//   one program it names (terminal.kill), whose pane then closes; never pane.close, which ends
//   the pane's own terminal even while the pane shows another one.
// - props.menu "hidden": the tab bar's hidden button; lists a space's hidden (settled) tabs, and
//   picking one shows it again.
// - props.menu "agent": right-click on an agent or sub-agent. Open here splits the focused pane and
//   shows the agent there (moved out of its own pane first, if it has one in another tab).
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, run, theme, closeOverlay, panes, focused, spaces, terminals } from "herdr";
// A colour with this alpha; a theme colour that already has one (#rrggbbaa) keeps only #rrggbb.
const alpha = (color, aa) => color.slice(0, 7) + aa;


export default class Menu extends View {
  // The overlay id is read once, up front: after an action closes a pane, props() can no longer be
  // relied on, and closing "whatever overlay" then landed on the view Herdr fell back to. So each
  // menu acts once, closes itself first (as Herdr's own menus do), then runs its command.
  init() { this.note = null; this.id = props()?.overlay ?? null; this.done = false; this.closed = false; }

  // Not named close(): Herdr calls a mod's close() itself when its overlay goes away.
  dismiss() { if (this.closed) return; this.closed = true; if (this.id) closeOverlay(this.id); }

  // Split the focused pane and put the terminal there.
  openHere(address, place, cx) {
    const f = focused();
    const own = panes().find(p => p.terminal === address);
    if (own && own.tab === f?.tab) { this.dismiss(); return run("pane.focus", { pane: own.pane }); }
    if (!own) { this.dismiss(); return run("terminal.keep", { terminal: address, place }); }
    // It has a pane in another tab: take that away first (the change goes through its core),
    // then give it one here once it's gone.
    run("terminal.park", { terminal: address });
    this.note = "Moving…";
    const started = Date.now();
    const wait = (cx) => {
      if (!panes().some(p => p.terminal === address)) { this.dismiss(); return run("terminal.keep", { terminal: address, place }); }
      if (Date.now() - started > 5000) { this.note = "It didn't leave its old pane; try again."; return cx.notify(); }
      cx.timer.after(100, wait);
    };
    cx.timer.after(100, wait);
    cx.notify();
  }

  render(cx) {
    const t = theme();
    const p = props() ?? {};
    const item = (id, icon, label, hint, action, danger) => h_flex().id(id).gap(10).items_start().px(10).py(7).rounded(7)
      .hover(s => s.bg(danger ? alpha(t.blocked, "26") : t.hover))
      .on_click((_e, cx) => { cx.stop_propagation(); if (this.done) return; this.done = true; action(cx); })
      .child(svg(`mods/workspace-chrome/${icon}.svg`).size(14).mt(1).flex_none().text_color(danger ? t.blocked : t.muted))
      .child(v_flex().gap(1).min_w(0)
        .child(div().text_size(12.5).text_color(danger ? t.blocked : t.foreground).child(label))
        .when(Boolean(hint), el => el.child(div().text_size(11).text_color(t.dim).child(hint))));
    const head = (text) => div().px(10).pt(4).pb(4).text_size(11).text_color(t.dim).truncate().child(text);
    let items = [];
    if (p.menu === "close" && p.kind === "tab") {
      items = [head(p.title ? `Close “${p.title}”` : "Close tab"),
        item("keep", "archive", "Hide, keep running", "Out of the tab bar; back when shown or when an agent needs you",
          () => {
            // Showing a tab unsettles it, so move off it first.
            this.dismiss();
            const tabs = spaces().find(s => s.tabs.some(x => x.id === p.id))?.tabs ?? [];
            if (tabs.find(x => x.id === p.id)?.active) run("tab.next");
            run("tab.settle", { id: p.id });
          }),
        item("end", "x", "Close and end its programs", (() => {
          const ids = new Set(panes().filter(q => q.tab === p.id && q.terminal).map(q => q.terminal));
          const kids = terminals().filter(x => ids.has(x.parent) && x.state !== "finished" && !ids.has(x.address));
          return `Ends ${ids.size} program${ids.size === 1 ? "" : "s"}${kids.length ? ` and ${kids.length} sub-agent${kids.length === 1 ? "" : "s"}` : ""}`;
        })(), () => { this.dismiss(); run("tab.close", { id: p.id, confirmed: true }); }, true)];
    } else if (p.menu === "close" && p.kind === "pane") {
      // Say exactly what ends: the pane's own program, and its sub-agents that have no pane.
      const all = terminals();
      const own = all.find(x => x.address === p.terminal);
      const ownName = own?.name || own?.labels?.name || own?.program?.name || p.title || p.terminal;
      const withPane = new Set(panes().map(q => q.terminal));
      const kids = all.filter(x => x.parent === p.terminal && x.state !== "finished" && !withPane.has(x.address));
      items = [head(p.title ? `Close “${p.title}”` : "Close pane"),
        // Only a sub-agent can be hidden from a pane: it goes back under its parent. A top-level
        // program would vanish from Herdr, so it is hidden with its tab instead.
        p.parent
          ? item("keep", "archive", "Hide, keep running", "It goes back under its parent in Agents",
            () => { this.dismiss(); run("terminal.park", { terminal: p.terminal }); })
          : div().px(10).py(4).text_size(11).text_color(t.dim).child("To keep it running out of view, hide its tab (× on the tab)."),
        item("end", "x", `Close and end ${ownName}`, kids.length ? `Also ends its ${kids.length} sub-agent${kids.length === 1 ? "" : "s"}: ${kids.map(k => k.name || k.address).join(", ")}` : null,
          () => { this.dismiss(); run("terminal.kill", { terminal: p.terminal }); }, true)];
    } else if (p.menu === "hidden") {
      const tabs = (spaces().find(s => s.id === p.space)?.tabs ?? []).filter(x => x.settled);
      items = [head("Hidden tabs, still running"),
        ...tabs.map(x => {
          const lead = panes().find(q => q.tab === x.id && q.program?.agent) ?? panes().find(q => q.tab === x.id);
          const name = x.named ? x.name : lead?.program?.name ?? `Tab ${x.index ?? ""}`.trim();
          const st = x.status && x.status !== "idle" ? x.status : null;
          return item(`h-${x.id}`, "terminal", name, st === "blocked" ? "Needs you" : st,
            () => { this.dismiss(); run("tab.unsettle", { id: x.id }); run("tab.select", { id: x.id }); });
        }),
        ...(tabs.length > 1 ? [item("all", "layers", "Show them all", null,
          () => { this.dismiss(); for (const x of tabs) run("tab.unsettle", { id: x.id }); })] : [])];
    } else if (p.menu === "agent") {
      items = [head(p.title ?? p.terminal),
        item("right", "panel-right", "Open here, on the right", "Splits the focused pane", (cx) => this.openHere(p.terminal, "right", cx)),
        item("down", "panel-bottom", "Open here, below", "Splits the focused pane", (cx) => this.openHere(p.terminal, "down", cx)),
        item("show", "terminal", "Go to it", null, () => { this.dismiss(); run("agent.focus", { terminal: p.terminal }); }),
        item("kill", "x", "End it", (() => { const n = terminals().filter(x => x.parent === p.terminal && x.state !== "finished").length;
          return n ? `Also ends its ${n} sub-agent${n === 1 ? "" : "s"} without a pane` : "Ends its program"; })(), () => { this.dismiss(); run("terminal.kill", { terminal: p.terminal }); }, true)];
    }
    return v_flex().size_full().p(4).gap(1).text_color(t.foreground)
      .children(items)
      .when(Boolean(this.note), el => el.child(div().px(10).py(4).text_size(11).text_color(t.muted).child(this.note)));
  }
}

// A render error shows here with its message and a Copy button (Herdr's own "could not be rendered" has none).
import { div as __kgDiv } from "gpui-kit";
import { theme as __kgTheme } from "herdr";
{
  const render = Menu.prototype.render;
  Menu.prototype.render = function (...args) {
    try { return render.apply(this, args); } catch (e) { return __kgErr("kg-menu", e); }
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
