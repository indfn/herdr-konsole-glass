// kg-ask: questions Claude sessions ask (AskUserQuestion), from every Herdr machine, as a queue of cards.
// The sessions' hook (dotfiles `claude-ask hook`) puts each question in ~/.claude/asks on its machine and
// waits; this reads them with `claude-ask ls --json` (here, and `on:` each ready machine, every 4 s while the
// window is visible) and answers with `claude-ask answer ID JSON`. A question nobody answers in time gets its
// recommended option, picked by the hook itself, so closing this changes nothing for the sessions.
// Two faces: props.badge (a small "?" in the tab strip: count and the nearest countdown; click opens the
// dialog; a new question opens it by itself), and the dialog (one card per question: sender, machine,
// countdown, option buttons, several for multi-select, own text, or "Answer in the session").
import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { exec, machines, theme, window, props, openOverlay, closeOverlay, checking, shared, setShared } from "herdr";

const DIALOG = { mod: "kg-ask", kind: "dialog", width: 540, height: 620 };
const left = (s) => (s <= 0 ? "now" : s < 3600 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : `${Math.floor(s / 3600)}h ${Math.floor(s % 3600 / 60)}m`);
const keyOf = (a) => `${a.machine ?? ""}|${a.id}`;
const alpha = (color, aa) => color.slice(0, 7) + aa;
// The open dialog says so every second (shared "kg-ask.alive"); the badge opens one only when none is.
const dialogOpen = () => Date.now() - (shared("kg-ask.alive") ?? 0) < 3000;

export default class Ask extends View {
  init(_props, cx) {
    this.badge = !!props()?.badge;
    this.asks = [];        // open questions, every machine, oldest first; each has .machine (null = here) and .skew
    this.picks = {};       // key -> { question text -> [labels] }
    this.inputs = {};      // key|question -> InputState for own text
    this.busy = {};        // key -> true while answering
    this.note = null;
    this.known = new Set(); // questions the badge has already popped up for
    if (checking()) return;
    this.load(cx);
    cx.timer.every(4000, (cx) => { if (window()?.visible) this.load(cx); });
    cx.timer.every(1000, (cx) => { if (!this.badge) setShared("kg-ask.alive", Date.now()); if (this.asks.length) cx.notify(); }); // countdowns
    if (!this.badge) setShared("kg-ask.alive", Date.now());
  }

  load(cx) {
    if (this.loading) return;
    this.loading = true;
    cx.spawn(async (cx) => {
      const hosts = [null, ...machines().filter(m => m.name && m.layout === "ready").map(m => m.name)];
      const all = [];
      await Promise.all(hosts.map(async (m) => {
        try {
          const r = await exec("claude-ask", ["ls", "--json"], m ? { on: m, timeout: 15000 } : { timeout: 15000 });
          if (r.code !== 0) return;
          const d = JSON.parse(r.stdout);
          const skew = Date.now() / 1000 - d.now; // that machine's clock against ours
          for (const a of d.questions) all.push({ ...a, machine: m, skew });
        } catch { /* no claude-ask there, or offline: nothing to show from it */ }
      }));
      this.loading = false;
      all.sort((a, b) => a.created - b.created);
      this.asks = all;
      for (const k of Object.keys(this.picks)) if (!all.some(a => keyOf(a) === k)) delete this.picks[k];
      if (this.badge) {
        const fresh = all.filter(a => !this.known.has(keyOf(a)));
        for (const a of fresh) this.known.add(keyOf(a));
        if (fresh.length && !dialogOpen()) openOverlay(DIALOG);
      } else if (!all.length && props()?.overlay) {
        setShared("kg-ask.alive", 0);
        closeOverlay(props().overlay);
      }
      cx.notify();
    });
  }

  secondsLeft(a) { return a.deadline + a.skew - Date.now() / 1000; }

  send(a, obj, cx) {
    const k = keyOf(a);
    this.busy[k] = true;
    cx.spawn(async (cx) => {
      try {
        const r = await exec("claude-ask", ["answer", a.id, JSON.stringify(obj)], a.machine ? { on: a.machine, timeout: 15000 } : { timeout: 15000 });
        this.note = r.code === 0 ? null : (r.stderr.trim().split("\n").pop() || `claude-ask exited ${r.code}`);
      } catch (e) { this.note = String(e.message ?? e); }
      delete this.busy[k];
      this.asks = this.asks.filter(x => keyOf(x) !== k);
      this.load(cx);
    });
  }

  // Every question of a card answered: by its picks, or its own text.
  submit(a, cx) {
    const k = keyOf(a), p = this.picks[k] ?? {}, answers = {};
    for (const q of a.questions) {
      const own = this.inputs[`${k}|${q.question}`]?.value().trim();
      const labels = p[q.question] ?? [];
      if (own) answers[q.question] = own;
      else if (labels.length) answers[q.question] = labels.join(", ");
      else { this.note = `Pick an answer for: ${q.header || q.question}`; return cx.notify(); }
    }
    this.send(a, { answers }, cx);
  }

  toggle(a, q, label, cx) {
    const k = keyOf(a), p = (this.picks[k] ??= {}), cur = p[q.question] ?? [];
    p[q.question] = q.multiSelect ? (cur.includes(label) ? cur.filter(x => x !== label) : [...cur, label]) : [label];
    // One single-choice question: a click is the answer.
    if (a.questions.length === 1 && !q.multiSelect) return this.submit(a, cx);
    cx.notify();
  }

  inputFor(k, q) {
    const id = `${k}|${q.question}`;
    return (this.inputs[id] ??= InputState.new({ placeholder: "Or type your own answer" }));
  }

  renderBadge(t) {
    const n = this.asks.length;
    const soonest = n ? Math.min(...this.asks.map(a => this.secondsLeft(a))) : 0;
    return h_flex().id("kg-ask-badge").size_full().items_center().justify_center().cursor_pointer()
      .tooltip(n ? `${n} question${n > 1 ? "s" : ""} from Claude sessions; the first answers itself in ${left(soonest)}` : "No questions from Claude sessions")
      .on_click(() => { if (!dialogOpen()) openOverlay(DIALOG); })
      .child(h_flex().gap(4).h(24).px(8).rounded(7).items_center().text_size(11.5)
        .bg(n ? alpha(t.blocked, "33") : "transparent").text_color(n ? t.foreground : t.dim).hover(s => s.bg(t.hover))
        .child(div().font_medium().child("?"))
        .when(n > 0, el => el.child(div().child(`${n} · ${left(soonest)}`))));
  }

  render() {
    const t = theme();
    if (this.badge) return this.renderBadge(t);
    const chip = (id, label, on, action, strong) => div().id(id).min_h(26).px(10).py(4).rounded(8).flex().items_center()
      .text_size(12).border(1).border_color(on ? t.accent : t.border)
      .bg(strong ? t.accent : on ? alpha(t.accent, "26") : t.raised).text_color(strong ? "#1b1f27" : t.foreground)
      .hover(s => s.bg(strong ? t.accent : t.hover))
      .on_click((_e, cx) => { cx.stop_propagation(); action(cx); }).child(label);

    const card = (a) => {
      const k = keyOf(a), s = this.secondsLeft(a), p = this.picks[k] ?? {};
      const oneClick = a.questions.length === 1 && !a.questions[0].multiSelect;
      return v_flex().id(`ask-${k}`).gap(10).p(12).rounded(12).border(1).border_color(s < 120 ? t.blocked : t.border).bg("#1b1f2759")
        .child(h_flex().gap(8).items_center()
          .child(div().flex_1().truncate().text_size(13).font_medium().child(a.name || "a Claude session"))
          .child(div().text_size(11).text_color(t.dim).child(a.machine ?? "this computer"))
          .child(div().text_size(11.5).text_color(s < 120 ? t.blocked : t.muted).child(this.busy[k] ? "sending…" : left(s))))
        .when(!!a.cwd, el => el.child(div().truncate().text_size(10.5).text_color(t.dim).child(a.cwd)))
        .children(a.questions.map((q, i) => v_flex().id(`q-${k}-${i}`).gap(6)
          .child(div().text_size(12.5).text_color(t.foreground).child(q.question + (q.multiSelect ? "  (one or more)" : "")))
          .child(h_flex().gap(5).flex_wrap().children(q.options.map((o, j) =>
            chip(`o-${k}-${i}-${j}`, o.label, (p[q.question] ?? []).includes(o.label), (cx) => this.toggle(a, q, o.label, cx))
              .when(!!o.description, el => el.tooltip(o.description)))))
          .child(Input.new(this.inputFor(k, q)).h(30).px(9).rounded(8).border_1().border_color(t.border)
            .bg("#1b1f27b3").text_size(12).text_color(t.foreground))))
        .child(h_flex().gap(6).items_center()
          .child(div().flex_1().text_size(10.5).text_color(t.dim)
            .child(`Unanswered at 0:00 → ${a.questions.map(q => q.recommended).join(", ")}`))
          .child(chip(`n-${k}`, "Answer in the session", false, (cx) => this.send(a, { native: true }, cx)))
          .child(chip(`s-${k}`, oneClick ? "Send text" : "Send", false, (cx) => this.submit(a, cx), true)));
    };

    return v_flex().id("kg-ask").size_full().p(14).gap(10).text_color(t.foreground)
      .child(h_flex().items_center().gap(8)
        .child(div().text_size(14).child("Questions"))
        .child(div().flex_1())
        .child(div().text_size(11).text_color(t.dim).child(this.asks.length ? `${this.asks.length} waiting, oldest first` : ""))
        .child(chip("close", "Close", false, () => { setShared("kg-ask.alive", 0); closeOverlay(props().overlay); })))
      .when(!!this.note, el => el.child(div().text_size(11.5).text_color(t.blocked).child(this.note)))
      .child(v_flex().id("list").flex_1().min_h(0).gap(10).overflow_y_scrollbar()
        .when(!this.asks.length, el => el.child(div().pt(18).text_size(12.5).text_color(t.muted).child("No questions waiting.")))
        .children(this.asks.map(card)));
  }
}
