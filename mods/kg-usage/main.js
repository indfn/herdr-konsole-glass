// kg-usage: the Claude accounts cswap manages, one bar each for the 7-day limit (and the 5-hour one
// when cswap reports it), with a tick where the even pace would be and the time to the reset.
// The active account is marked. It reads `cswap list --json` every two minutes; a click reads now.
import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, theme, window } from "herdr";

const level = (pct, t) => pct >= 90 ? "#ed1515" : pct >= 75 ? t.blocked : t.done;

export default class Usage extends View {
  init(_props, cx) {
    this.accounts = null;
    this.error = null;
    this.load(cx);
    cx.timer.every(120000, (cx) => { if (window()?.visible) this.load(cx); });
  }

  load(cx) {
    cx.spawn(async (cx) => {
      try {
        const r = await exec("cswap", ["list", "--json"], { timeout: 60000 });
        if (r.code !== 0) throw new Error(r.stderr.trim().split("\n").pop() || `cswap exited ${r.code}`);
        this.accounts = JSON.parse(r.stdout).accounts ?? [];
        this.error = null;
      } catch (e) { this.error = String(e.message ?? e); }
      cx.notify();
    });
  }

  render(cx) {
    const t = theme();
    const bar = (w) => {
      const pct = Math.max(0, Math.min(100, w.pct ?? 0));
      return div().relative().w_full().h(4).rounded(2).bg(t.raised)
        .child(div().absolute().left(0).top(0).h(4).rounded(2).w(`${pct}%`).bg(level(pct, t)))
        .when(w.expectedPct != null, el => el.child(div().absolute().top(-2).h(8).w(1.5).bg(t.muted).left(`${Math.min(100, w.expectedPct)}%`)));
    };
    const row = (a) => {
      const u = a.usage ?? {};
      const windows = [u.fiveHour && ["5h", u.fiveHour], u.sevenDay && ["7d", u.sevenDay]].filter(Boolean);
      const name = a.alias || a.email?.split("@")[0] || `#${a.number}`;
      const main = u.sevenDay ?? u.fiveHour;
      return v_flex().gap(3)
        .child(h_flex().gap(6).items_center().text_size(11.5)
          .child(div().size(6).rounded(3).bg(a.active ? t.accent : "#00000000").border(1).border_color(a.active ? t.accent : t.dim))
          .child(div().flex_1().truncate().text_color(a.active ? t.foreground : t.muted).child(`${a.number} ${name}`))
          .child(div().text_size(10.5).text_color(t.dim).child(
            a.usageStatus !== "ok" || !main ? (a.usageStatus ?? "no data") : `${Math.round(main.pct)}% · ${main.countdown ?? ""}`)))
        .children(windows.map(([label, w]) => windows.length > 1
          ? h_flex().gap(6).items_center().child(div().w(16).text_size(9.5).text_color(t.dim).child(label)).child(div().flex_1().child(bar(w)))
          : bar(w)));
    };
    return v_flex().id("root").size_full().px(14).py(8).gap(7).text_color(t.foreground)
      .on_click((_e, cx) => this.load(cx))
      .child(h_flex().items_center().text_size(10.5).text_color(t.dim)
        .child(div().flex_1().child("CLAUDE USAGE"))
        .child(this.accounts ? `${this.accounts.length} accounts` : ""))
      .when(!!this.error && !this.accounts, el => el.child(div().text_size(11).text_color(t.muted).child(this.error)))
      .when(!this.accounts && !this.error, el => el.child(div().text_size(11).text_color(t.dim).child("reading cswap…")))
      .when(!!this.accounts, el => el.child(v_flex().id("list").flex_1().min_h(0).gap(7).overflow_y_scrollbar().children(this.accounts.map(row))));
  }
}
