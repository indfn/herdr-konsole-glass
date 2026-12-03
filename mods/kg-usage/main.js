// kg-usage: the Claude accounts cswap manages, one bar each for the 7-day limit (and the 5-hour one
// when cswap reports it), with a tick where the even pace would be and the time to the reset.
// Tags show which account each machine (this one and every Herdr machine) is signed in as.
// Click an account, then a machine, to switch that machine to it (`cswap switch <email>` there; by
// email, so it works even if a machine numbers its accounts differently).
// Usage comes from `cswap list --json` here, on a timer you pick (cswap asks Anthropic each time);
// the machines' active accounts come from the quicker `cswap status`. Drag the block's top edge to
// resize it.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, machines, theme, window } from "herdr";

const EVERY = [1, 2, 5, 10, 30]; // minutes
const level = (pct, t) => pct >= 90 ? "#ed1515" : pct >= 75 ? t.blocked : t.done;
const label = (m) => m ?? "this computer";
const ago = (ms) => { const s = Math.round((Date.now() - ms) / 1000); return s < 60 ? "just now" : `${Math.floor(s / 60)}m ago`; };

export default class Usage extends View {
  init(_props, cx) {
    this.accounts = null;
    this.error = null;
    this.active = {};   // machine name ("" here) -> account email
    this.open = null;   // the account whose machine choices show
    this.busy = null;   // "email@machine" being switched
    this.note = null;
    this.at = 0;
    this.every = Number(localStorage.getItem("every") ?? 2);
    this.load(cx);
    cx.timer.every(30000, (cx) => {
      if (window()?.visible && Date.now() - this.at >= this.every * 60000 - 1000) this.load(cx);
      cx.notify(); // keeps "Nm ago" current
    });
  }

  hosts() { return machines().filter(m => m.name === null || m.layout === "ready").map(m => m.name); }

  load(cx) {
    this.at = Date.now();
    cx.spawn(async (cx) => {
      try {
        const r = await exec("cswap", ["list", "--json"], { timeout: 60000 });
        if (r.code !== 0) throw new Error(r.stderr.trim().split("\n").pop() || `cswap exited ${r.code}`);
        const d = JSON.parse(r.stdout);
        this.accounts = d.accounts ?? [];
        this.active[""] = this.accounts.find(a => a.number === d.activeAccountNumber)?.email;
        this.error = null;
      } catch (e) { this.error = String(e.message ?? e); }
      cx.notify();
      await this.statuses(cx);
    });
  }

  // Which account each other machine is on. `cswap status` prints "Account-N <email>".
  async statuses(cx) {
    await Promise.all(this.hosts().filter(Boolean).map(async (m) => {
      try {
        const r = await exec("cswap", ["status"], { on: m, timeout: 20000 });
        this.active[m] = /([^\s()<>]+@[^\s()<>]+)/.exec(r.stdout)?.[1] ?? null;
      } catch { this.active[m] = null; }
    }));
    cx.notify();
  }

  switchTo(a, m, cx) {
    this.busy = `${a.email}@${m ?? ""}`;
    cx.spawn(async (cx) => {
      try {
        const r = await exec("cswap", ["switch", a.email], m ? { on: m, timeout: 30000 } : { timeout: 30000 });
        this.note = r.code === 0 ? `${label(m)} is now ${a.alias || a.email}` : (r.stderr.trim().split("\n").pop() || `cswap exited ${r.code}`);
      } catch (e) { this.note = String(e.message ?? e); }
      this.busy = null;
      this.open = null;
      if (m) await this.statuses(cx); else this.load(cx);
      cx.notify();
    });
  }

  render(cx) {
    const t = theme();
    const hosts = this.hosts();
    const bar = (w) => {
      const pct = Math.max(0, Math.min(100, w.pct ?? 0));
      return div().relative().w_full().h(4).rounded(2).bg(t.raised)
        .child(div().absolute().left(0).top(0).h(4).rounded(2).w(`${pct}%`).bg(level(pct, t)))
        .when(w.expectedPct != null, el => el.child(div().absolute().top(-2).h(8).w(1.5).bg(t.muted).left(`${Math.min(100, w.expectedPct)}%`)));
    };
    const tag = (text, color) => div().px(5).h(14).rounded(4).flex().items_center().text_size(9.5).bg(color + "33").text_color(color).child(text);
    const chip = (id, text, on, action) => div().id(id).h(20).px(7).rounded(6).flex().items_center().text_size(10.5)
      .bg(on ? t.selected : t.raised).text_color(on ? t.foreground : t.muted).hover(s => s.bg(t.hover))
      .on_click((_e, cx) => { cx.stop_propagation(); action(cx); cx.notify(); }).child(text);
    const row = (a) => {
      const u = a.usage ?? {};
      const windows = [u.fiveHour && ["5h", u.fiveHour], u.sevenDay && ["7d", u.sevenDay]].filter(Boolean);
      const name = a.alias || a.email?.split("@")[0] || `#${a.number}`;
      const main = u.sevenDay ?? u.fiveHour;
      const on = hosts.filter(m => this.active[m ?? ""] === a.email);
      const here = on.includes(null);
      return v_flex().id(`acct-${a.number}`).gap(3).px(6).py(4).rounded(8).hover(s => s.bg(t.hover))
        .when(this.open === a.email, el => el.bg(t.hover))
        .on_click((_e, cx) => { this.open = this.open === a.email ? null : a.email; this.note = null; cx.notify(); })
        .child(h_flex().gap(6).items_center().text_size(11.5)
          .child(div().size(6).rounded(3).bg(here ? t.accent : "#00000000").border(1).border_color(here ? t.accent : t.dim))
          .child(div().flex_1().truncate().text_color(here ? t.foreground : t.muted).child(`${a.number} ${name}`))
          .children(on.filter(Boolean).map(m => tag(m, t.accent)))
          .child(div().text_size(10.5).text_color(t.dim).child(
            a.usageStatus !== "ok" || !main ? (a.usageStatus ?? "no data") : `${Math.round(main.pct)}% · ${main.countdown ?? ""}`)))
        .children(windows.map(([w, x]) => windows.length > 1
          ? h_flex().gap(6).items_center().child(div().w(16).text_size(9.5).text_color(t.dim).child(w)).child(div().flex_1().child(bar(x)))
          : bar(x)))
        .when(this.open === a.email, el => el.child(h_flex().pt(3).gap(4).flex_wrap().items_center()
          .child(div().text_size(10).text_color(t.dim).child("Switch"))
          .children(hosts.map(m => {
            const key = `${a.email}@${m ?? ""}`;
            const already = this.active[m ?? ""] === a.email;
            return chip(`sw-${a.number}-${m ?? "here"}`, this.busy === key ? "switching…" : already ? `${label(m)} ✓` : label(m), already,
              (cx) => { if (!already && !this.busy) this.switchTo(a, m, cx); });
          }))));
    };
    return v_flex().id("root").size_full().px(8).py(8).gap(4).text_color(t.foreground)
      .child(h_flex().px(6).items_center().gap(6).text_size(10.5).text_color(t.dim)
        .child(div().flex_1().child("CLAUDE USAGE"))
        .child(div().id("every").cursor_pointer().hover(s => s.text_color(t.foreground))
          .on_click((_e, cx) => { this.every = EVERY[(EVERY.indexOf(this.every) + 1) % EVERY.length]; localStorage.setItem("every", String(this.every)); cx.notify(); })
          .child(this.at ? `${ago(this.at)} · every ${this.every}m` : ""))
        .child(div().id("refresh").cursor_pointer().on_click((_e, cx) => this.load(cx))
          .child(svg("mods/kg-prs/refresh.svg").size(11).text_color(t.dim))))
      .when(!!this.note, el => el.child(div().px(6).text_size(10.5).text_color(t.muted).child(this.note)))
      .when(!!this.error && !this.accounts, el => el.child(div().px(6).text_size(11).text_color(t.muted).child(this.error)))
      .when(!this.accounts && !this.error, el => el.child(div().px(6).text_size(11).text_color(t.dim).child("reading cswap…")))
      .when(!!this.accounts, el => el.child(v_flex().id("list").flex_1().min_h(0).gap(1).overflow_y_scrollbar().children(this.accounts.map(row))));
  }
}
