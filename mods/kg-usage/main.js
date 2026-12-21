// kg-usage: the Claude accounts cswap manages, one bar each for the 7-day limit (and the 5-hour one
// when cswap reports it), with a tick where the even pace would be and the time to the reset.
// Each account names the machines signed in as it: this computer, and every Herdr machine that is
// online and has cswap. Click an account, then a machine, to switch that machine to it
// (`cswap switch <email>` there; by email, so it works even if a machine numbers its accounts
// differently). Usage comes from `cswap list --json` here, on a timer you pick (cswap asks
// Anthropic each time); the machines' accounts come from the quicker `cswap status`.
// Styled after Herdr Glass's Agents list, which sits above it in the same column.
// Without cswap installed it hides its own block (Glass → Window → Claude usage brings it back).
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, machines, theme, window, run } from "herdr";
// A colour with this alpha; a theme colour that already has one (#rrggbbaa) keeps only #rrggbb.
const alpha = (color, aa) => color.slice(0, 7) + aa;

const EVERY = [1, 2, 5, 10, 30]; // minutes
// Konsole's blue, yellow and red, softened so the bars sit in the glass rather than on it.
const level = (pct, t) => (pct >= 90 ? "#e06c75" : pct >= 75 ? "#fdbc4b" : t.accent) + "a6";
const ago = (ms) => { const s = Math.round((Date.now() - ms) / 1000); return s < 60 ? "just now" : `${Math.floor(s / 60)}m ago`; };
const emailIn = (text) => /([^\s()<>]+@[^\s()<>]+)/.exec(text)?.[1] ?? null;

// Time left until an ISO time, like cswap's countdown ("1d 4h", "3h 12m", "8m").
function until(iso) {
  const ms = Date.parse(iso) - Date.now();
  if (!(ms > 0)) return iso ? "resetting" : null;
  const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60;
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}

export default class Usage extends View {
  init(_props, cx) {
    this.accounts = null;
    this.error = null;
    this.active = {};   // machine name ("" here) -> account email, for machines that answered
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

  // This computer, then the Herdr machines whose cswap answered.
  hosts() {
    const others = machines().filter(m => m.name && m.layout === "ready" && this.active[m.name] !== undefined).map(m => m.name);
    return [null, ...others.sort()];
  }

  load(cx) {
    this.at = Date.now();
    cx.spawn(async (cx) => {
      let r;
      try { r = await exec("cswap", ["list", "--json"], { timeout: 60000 }); }
      catch (e) {
        // exec rejects when the program can't start: no cswap here. The block hides itself; Glass →
        // Window → Claude usage shows it again once cswap is installed.
        this.error = "cswap isn't installed (claude-swap). Hide this in Glass → Window.";
        if (!this.accounts) run("layout.hide", { id: "usage" });
        return cx.notify();
      }
      try {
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

  // Which account each other machine is on. A machine that is offline or has no cswap drops out.
  async statuses(cx) {
    const names = machines().filter(m => m.name && m.layout === "ready").map(m => m.name);
    for (const m of Object.keys(this.active)) if (m && !names.includes(m)) delete this.active[m];
    await Promise.all(names.map(async (m) => {
      try {
        const r = await exec("cswap", ["status"], { on: m, timeout: 20000 });
        if (r.code === 0) this.active[m] = emailIn(r.stdout); else delete this.active[m];
      } catch { delete this.active[m]; }
    }));
    cx.notify();
  }

  switchTo(a, m, cx) {
    this.busy = `${a.email}@${m ?? ""}`;
    cx.spawn(async (cx) => {
      try {
        const r = await exec("cswap", ["switch", a.email], m ? { on: m, timeout: 30000 } : { timeout: 30000 });
        this.note = r.code === 0 ? null : (r.stderr.trim().split("\n").pop() || `cswap exited ${r.code}`);
      } catch (e) { this.note = String(e.message ?? e); }
      this.busy = null;
      if (m) await this.statuses(cx); else this.load(cx);
      cx.notify();
    });
  }

  render() {
    const t = theme();
    const hosts = this.hosts();
    const icon = (m, color) => svg(`mods/workspace-chrome/${m ? "server" : "monitor"}.svg`).size(11).flex_none().text_color(color);
    const bar = (w) => {
      const pct = Math.max(0, Math.min(100, w.pct ?? 0));
      return div().relative().w_full().h(3).rounded(2).bg("#ffffff12")
        .child(div().absolute().left(0).top(0).h(3).rounded(2).w(`${pct}%`).bg(level(pct, t)))
        .when(w.expectedPct != null, el => el.child(div().absolute().top(-2).h(7).w(1).bg("#ffffff59")
          .left(`${Math.min(100, w.expectedPct)}%`)));
    };
    const row = (a) => {
      // A maxed-out account's usage can't be read (Anthropic refuses it until the reset); cswap keeps
      // the last reading, so show that, counting down from its reset time.
      const stale = !a.usage && a.lastGoodUsage;
      const u = a.usage ?? a.lastGoodUsage ?? {};
      const windows = [u.fiveHour && ["5h", u.fiveHour], u.sevenDay && ["7d", u.sevenDay]].filter(Boolean);
      const name = a.alias || a.email?.split("@")[0] || `#${a.number}`;
      const main = u.sevenDay ?? u.fiveHour;
      const on = hosts.filter(m => this.active[m ?? ""] === a.email);
      const open = this.open === a.email;
      const pace = main?.expectedPct != null ? ` · pace ${Math.round(main.expectedPct)}%` : "";
      return v_flex().id(`acct-${a.number}`).gap(5).px(8).py(6).rounded(8).cursor_pointer()
        .when(open, el => el.bg(t.hover)).hover(s => s.bg(t.hover))
        .tooltip(main ? `${a.email}\n${Math.round(main.pct)}% used${pace}, resets ${main.clock ?? main.countdown ?? ""}${stale ? "\nLast reading; can't be read again until the reset" : ""}` : a.email)
        .on_click((_e, cx) => { this.open = open ? null : a.email; this.note = null; cx.notify(); })
        .child(h_flex().gap(6).items_center()
          .child(div().min_w(0).truncate().text_size(12.5).text_color(on.length ? t.foreground : t.muted).child(name))
          .children(on.map(m => h_flex().gap(3).items_center().flex_none().child(icon(m, t.accent))
            .when(Boolean(m), el => el.child(div().text_size(10).text_color(t.dim).child(m)))))
          .child(div().flex_1())
          .child(div().flex_none().text_size(11).text_color(t.dim).child(
            !main ? (a.usageStatus ?? "no data") : `${Math.round(main.pct)}% · ${(stale ? until(main.resetsAt) : null) ?? main.countdown ?? ""}`)))
        .children(windows.map(([w, x]) => windows.length > 1
          ? h_flex().gap(6).items_center().child(div().w(14).text_size(9.5).text_color(t.dim).child(w)).child(div().flex_1().child(bar(x)))
          : bar(x)))
        .when(open, el => el.child(h_flex().pt(2).gap(4).flex_wrap().items_center()
          .child(div().mr(2).text_size(10.5).text_color(t.dim).child("Use on"))
          .children(hosts.map(m => {
            const here = this.active[m ?? ""] === a.email;
            const busy = this.busy === `${a.email}@${m ?? ""}`;
            return h_flex().id(`sw-${a.number}-${m ?? "here"}`).gap(4).items_center().h(20).px(7).rounded(6)
              .border(1).border_color(here ? alpha(t.accent, "59") : t.border).text_size(10.5)
              .text_color(here ? t.accent : t.muted)
              .when(!here, el => el.hover(s => s.bg(t.hover).text_color(t.foreground)))
              .on_click((_e, cx) => { cx.stop_propagation(); if (!here && !this.busy) this.switchTo(a, m, cx); cx.notify(); })
              .child(busy ? svg("mods/workspace-chrome/spinner.svg").size(10).spin(900) : icon(m, here ? t.accent : t.dim))
              .child(m ?? "This computer");
          }))));
    };
    return v_flex().size_full().min_h(0).border_t(1).border_color(t.border).text_color(t.foreground)
      .child(h_flex().px(16).h(41).pt(14).pb(5).flex_none().items_center().gap(8)
        .child(div().flex_1().text_size(11.5).font_medium().text_color(t.dim).child("Claude usage"))
        .child(div().id("every").text_size(10.5).text_color(t.dim).hover(s => s.text_color(t.foreground))
          .tooltip("Read usage every… (click to change)")
          .on_click((_e, cx) => { this.every = EVERY[(EVERY.indexOf(this.every) + 1) % EVERY.length]; localStorage.setItem("every", String(this.every)); cx.notify(); })
          .child(this.at ? `${ago(this.at)} · ${this.every}m` : ""))
        .child(div().id("refresh").text_color(t.dim).hover(s => s.text_color(t.foreground)).tooltip("Read now")
          .on_click((_e, cx) => this.load(cx))
          .child(svg("mods/kg-prs/refresh.svg").size(12))))
      .when(!!this.note, el => el.child(div().px(16).pb(4).text_size(11).text_color(t.blocked).child(this.note)))
      .when(!!this.error && !this.accounts, el => el.child(div().px(16).text_size(12).text_color(t.dim).child(this.error)))
      .when(!this.accounts && !this.error, el => el.child(div().px(16).text_size(12).text_color(t.dim).child("Reading cswap…")))
      .when(!!this.accounts, el => el.child(v_flex().id("list").flex_1().min_h(0).px(8).pb(6).gap(1).overflow_y_scrollbar().mode("scrolling")
        .children(this.accounts.map(row))));
  }
}

// A render error shows here with its message and a Copy button (Herdr's own "could not be rendered" has none).
import { div as __kgDiv } from "gpui-kit";
import { theme as __kgTheme } from "herdr";
{
  const render = Usage.prototype.render;
  Usage.prototype.render = function (...args) {
    try { return render.apply(this, args); } catch (e) { return __kgErr("kg-usage", e); }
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
