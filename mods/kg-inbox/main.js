// kg-inbox: who needs you, on every machine (sub-agents without a pane included). Each waiting
// agent is a card with the bottom of its screen (hc read), how long it has waited, and buttons that
// answer a dialog (1/2/3, Enter, Esc) or type a reply. Finished agents and working ones follow.
import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { terminals, hc, theme, run, window, layoutOptions } from "herdr";

// A working agent's ring. Animations on (the layout's switch, Settings › Look): the ring spins
// smoothly, which redraws the whole window 10 times a second while any agent works. Off: Fira Code's
// own spinner glyphs (U+EE06–EE0B) step 4 times a second on Herdr's shared clock, so every ring
// steps in the same redraw.
const TICKS = ["\uEE06", "\uEE07", "\uEE08", "\uEE09", "\uEE0A", "\uEE0B"];
const ring = (color) => layoutOptions().animations === true
  ? svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(color).spin(900)
  : div().size(12).flex_none().flex().items_center().justify_center()
    .font_family("FiraCode Nerd Font").text_size(12).text_color(color).frames(TICKS, 250);

const ago = (ms) => {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h ${Math.floor(s % 3600 / 60)}m`;
};
const nameOf = (x) => x.name || x.labels?.name || x.program?.name || x.address;
const whereOf = (x) => (x.address.includes("/") ? x.address.split("/")[0] : "laptop");
// Keep the part of the screen that asks something: drop trailing blank lines and box-drawing rules.
const tail = (text) => text.split("\n").map(l => l.replace(/\s+$/, "")).filter(l => l && !/^[\s─━│┃╭╮╰╯┌┐└┘]+$/.test(l)).slice(-12).join("\n");

export default class Inbox extends View {
  init(_props, cx) {
    this.seen = {};      // address -> when we first saw it waiting
    this.screens = {};   // address -> screen tail
    this.reply = InputState.new({ placeholder: "Reply to the selected agent, Enter sends" });
    this.reply.on("submit", (_e, cx) => this.send(cx));
    this.selected = null;
    cx.timer.every(4000, (cx) => { if (window()?.visible) this.read(cx); });
  }

  read(cx, only) {
    const list = only ? [only] : terminals().filter(x => x.status === "blocked").map(x => x.address);
    if (!list.length) return;
    cx.spawn(async (cx) => {
      for (const a of list) {
        const r = await hc(["read", a, "--lines", "40"]);
        if (r.code === 0) this.screens[a] = tail(r.stdout);
      }
      cx.notify();
    });
  }

  keys(a, ...k) { hc(["keys", a, ...k]); }

  send(cx) {
    const text = this.reply.value().trim();
    if (!text || !this.selected) return;
    // A blocked agent shows a dialog; --force types into it, which is what pressing Send means.
    cx.spawn(async (cx) => { await hc(["send", "--force", this.selected, text]); this.reply.set_value(""); this.read(cx, this.selected); });
  }

  render(cx) {
    const t = theme();
    const all = terminals();
    const blocked = all.filter(x => x.status === "blocked");
    const done = all.filter(x => x.status === "done");
    const working = all.filter(x => x.status === "working");
    for (const x of blocked) if (!this.seen[x.address]) { this.seen[x.address] = Date.now(); this.read(cx, x.address); }
    for (const a of Object.keys(this.seen)) if (!blocked.some(x => x.address === a)) delete this.seen[a];
    blocked.sort((a, b) => this.seen[a.address] - this.seen[b.address]);
    if (!blocked.some(x => x.address === this.selected)) this.selected = blocked[0]?.address ?? null;

    const chip = (id, label, action, strong) => div().id(id).h(24).px(9).rounded(7).flex().items_center().text_size(11.5)
      .bg(strong ? t.accent : t.raised).text_color(strong ? "#1b1f27" : t.foreground).hover(s => s.bg(strong ? t.accent : t.hover))
      .on_click((_e, cx) => { cx.stop_propagation(); action(cx); }).child(label);
    const icon = (x) => x.program?.icon ? (x.program.tint ? svg(x.program.icon).size(14).text_color(t.muted) : image(x.program.icon).size(14)) : div().size(14);
    const head = (title, n, color) => h_flex().gap(8).items_center().pt(6).text_size(11).text_color(t.dim)
      .child(div().size(6).rounded(3).bg(color)).child(`${title.toUpperCase()}  ${n}`);

    const card = (x) => {
      const sel = x.address === this.selected;
      return v_flex().id(`card-${x.address}`).gap(8).p(10).rounded(12).border(1)
        .border_color(sel ? t.blocked : t.border).bg(sel ? "#f6740014" : "#1b1f2759")
        .on_click(() => { this.selected = x.address; })
        .child(h_flex().gap(8).items_center()
          .child(icon(x))
          .child(div().flex_1().truncate().text_size(13).text_color(t.foreground).child(nameOf(x)))
          .child(div().text_size(11).text_color(t.dim).child(`${whereOf(x)} · ${ago(this.seen[x.address])}`)))
        .child(div().rounded(8).bg("#1b1f27b3").p(8).text_size(11.2).font_family("FiraCode Nerd Font").text_color(t.muted)
          .child(this.screens[x.address] ?? "reading…"))
        .child(h_flex().gap(5).flex_wrap()
          .child(chip(`open-${x.address}`, "Open", () => run("agent.focus", { terminal: x.address }), true))
          .child(chip(`k1-${x.address}`, "1", () => this.keys(x.address, "1")))
          .child(chip(`k2-${x.address}`, "2", () => this.keys(x.address, "2")))
          .child(chip(`k3-${x.address}`, "3", () => this.keys(x.address, "3")))
          .child(chip(`ke-${x.address}`, "Enter", () => this.keys(x.address, "enter")))
          .child(chip(`kx-${x.address}`, "Esc", () => this.keys(x.address, "esc")))
          .child(chip(`kr-${x.address}`, "↻", (cx) => this.read(cx, x.address))));
    };
    const row = (x, right) => h_flex().id(`row-${x.address}`).h(30).px(8).gap(8).items_center().rounded(8).hover(s => s.bg(t.hover))
      .on_click(() => run("agent.focus", { terminal: x.address }))
      .child(icon(x)).child(div().flex_1().truncate().text_size(12.5).child(nameOf(x)))
      .child(div().text_size(11).text_color(t.dim).child(whereOf(x))).child(right);

    const empty = div().pt(18).text_size(12.5).text_color(t.muted).child("Nobody needs you right now.");

    return v_flex().id("root").size_full().p(12).gap(8).text_color(t.foreground)
      .child(h_flex().items_center().gap(8).child(div().text_size(14).child("Inbox")).child(div().flex_1())
        .child(div().text_size(11).text_color(t.dim).child(`${blocked.length} waiting · ${working.length} working`)))
      .child(v_flex().id("scroll").flex_1().min_h(0).gap(8).overflow_y_scrollbar().mode("scrolling")
        .when(!blocked.length, el => el.child(empty))
        .when(blocked.length > 0, el => el.child(head("Needs you", blocked.length, t.blocked)).children(blocked.map(card)))
        .when(done.length > 0, el => el.child(head("Finished", done.length, t.done))
          .children(done.map(x => row(x, svg("mods/workspace-chrome/check.svg").size(12).text_color(t.done)))))
        .when(working.length > 0, el => el.child(head("Working", working.length, t.working))
          .children(working.map(x => row(x, ring(t.working))))))
      .when(blocked.length > 0, el => el.child(Input.new(this.reply).h(34).px(10).rounded(9).border_1().border_color(t.border)
        .bg("#1b1f27b3").text_size(12.5).text_color(t.foreground)));
  }
}

// A render error shows here with its message and a Copy button (Herdr's own "could not be rendered" has none).
import { div as __kgDiv } from "gpui-kit";
import { theme as __kgTheme } from "herdr";
{
  const render = Inbox.prototype.render;
  Inbox.prototype.render = function (...args) {
    try { return render.apply(this, args); } catch (e) { return __kgErr("kg-inbox", e); }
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
