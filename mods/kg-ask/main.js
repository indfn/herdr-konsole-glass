// kg-ask: the Questions panel. Questions Claude sessions ask (AskUserQuestion), from every Herdr machine,
// as cards: sender, machine, countdown, option buttons (several for multi-select), own text, or "In the
// session" (the session's own dialog). The sessions' hook (indfn/dotfiles `claude-ask hook`) queues each
// question in ~/.claude/asks on its machine and waits; a question nobody answers in time gets its
// recommended option from the hook itself, so nothing here can leave a session stuck.
// kg-tabs reads the queues (`claude-ask ls --json`, here and on each ready machine) and shares the list as
// "kg-ask.list"; it shows the Questions button and opens this panel when a new question arrives.
// Answers go back with `claude-ask answer ID JSON` on the question's machine.
import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { exec, theme, shared } from "herdr";

const keyOf = (a) => `${a.machine ?? ""}|${a.id}`;
const left = (s) => (s <= 0 ? "0:00" : s < 3600 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : `${Math.floor(s / 3600)}h ${Math.floor(s % 3600 / 60)}m`);

export default class Ask extends View {
  init(_props, cx) {
    this.picks = {};   // card key -> { question text -> [labels] }
    this.inputs = {};  // card key|question -> InputState (made in sync(), never in render)
    this.sent = {};    // card key -> "sending" | "sent": hidden until the queue drops it
    this.note = null;
    this.sync();
    // Countdowns, and the list kg-tabs shares. With no cards nothing ticks: every redraw is a
    // whole-window redraw, so an empty panel doesn't ask for one a second.
    cx.timer.every(1000, (cx) => {
      this.sync();
      const any = this.list().length > 0;
      if (any || this.ticked) cx.notify();
      this.ticked = any;
    });
  }

  list() { return (shared("kg-ask.list") ?? []).filter(a => this.sent[keyOf(a)] !== "sent"); }

  // Per-question state for the cards now listed, dropped for cards that are gone.
  sync() {
    const all = shared("kg-ask.list") ?? [], ids = new Set(), keys = new Set(all.map(keyOf));
    for (const a of all) for (const q of a.questions) {
      const id = `${keyOf(a)}|${q.question}`; ids.add(id);
      if (!this.inputs[id]) this.inputs[id] = InputState.new({ placeholder: "Or type your own answer" });
    }
    for (const id of Object.keys(this.inputs)) if (!ids.has(id)) delete this.inputs[id];
    for (const k of Object.keys(this.picks)) if (!keys.has(k)) delete this.picks[k];
    for (const k of Object.keys(this.sent)) if (!keys.has(k)) delete this.sent[k];
  }

  secondsLeft(a) { return a.deadline + (a.skew ?? 0) - Date.now() / 1000; }

  send(a, obj, cx) {
    const k = keyOf(a);
    this.sent[k] = "sending";
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const r = await exec("claude-ask", ["answer", a.id, JSON.stringify(obj)], a.machine ? { on: a.machine, timeout: 15000 } : { timeout: 15000 });
        if (r.code === 0) { this.sent[k] = "sent"; this.note = null; }
        else { delete this.sent[k]; this.note = r.stderr.trim().split("\n").pop() || `claude-ask exited ${r.code}`; }
      } catch (e) { delete this.sent[k]; this.note = String(e.message ?? e); }
      cx.notify();
    });
  }

  // Every question of a card answered: by its own text, or its picks.
  submit(a, cx) {
    const k = keyOf(a), p = this.picks[k] ?? {}, answers = {};
    for (const q of a.questions) {
      const own = this.inputs[`${k}|${q.question}`]?.value().trim();
      const labels = p[q.question] ?? [];
      if (own) answers[q.question] = own;
      else if (labels.length) answers[q.question] = labels.join(", ");
      else { this.note = `Pick an answer for: ${q.header || q.question}`; cx.notify(); return; }
    }
    this.send(a, { answers }, cx);
  }

  toggle(a, q, label, cx) {
    const k = keyOf(a);
    if (!this.picks[k]) this.picks[k] = {};
    const cur = this.picks[k][q.question] ?? [];
    this.picks[k][q.question] = q.multiSelect ? (cur.includes(label) ? cur.filter(x => x !== label) : [...cur, label]) : [label];
    // One single-choice question: a click is the answer.
    if (a.questions.length === 1 && !q.multiSelect) { this.submit(a, cx); return; }
    cx.notify();
  }

  render() {
    const t = theme();
    const asks = this.list();
    // Inbox's chips: raised, the accent when picked or for the main action.
    const chip = (id, label, on, action, strong) => div().id(id).h(24).px(9).rounded(7).flex().items_center().text_size(11.5)
      .border(1).border_color(on ? t.accent : t.border)
      .bg(strong || on ? t.accent : t.raised).text_color(strong || on ? "#1b1f27" : t.foreground)
      .hover(s => s.bg(strong || on ? t.accent : t.hover))
      .on_click((_e, cx) => { cx.stop_propagation(); action(cx); }).child(label);

    const card = (a) => {
      const k = keyOf(a), s = this.secondsLeft(a), p = this.picks[k] ?? {}, soon = s < 120;
      const oneClick = a.questions.length === 1 && !a.questions[0].multiSelect;
      return v_flex().id(`ask-${k}`).gap(8).p(10).rounded(12).border(1)
        .border_color(soon ? t.blocked : t.border).bg("#1b1f2759")
        .child(h_flex().gap(8).items_center()
          .child(div().flex_1().truncate().text_size(13).text_color(t.foreground).child(a.name || "Claude session"))
          .child(div().text_size(11).text_color(t.dim).child(a.machine ?? "this computer"))
          .child(div().text_size(11.5).text_color(soon ? t.blocked : t.muted).child(this.sent[k] ? "sending…" : left(s))))
        .when(!!a.cwd, el => el.child(div().truncate().text_size(10.5).text_color(t.dim).child(a.cwd)))
        .children(a.questions.map((q, i) => {
          const input = this.inputs[`${k}|${q.question}`];
          return v_flex().id(`q-${k}-${i}`).gap(6)
            .child(div().text_size(12.5).text_color(t.foreground).child(q.multiSelect ? `${q.question}  (one or more)` : q.question))
            .child(h_flex().gap(5).flex_wrap().children(q.options.map((o, j) =>
              chip(`o-${k}-${i}-${j}`, o.label, (p[q.question] ?? []).includes(o.label), (cx) => this.toggle(a, q, o.label, cx))
                .when(!!o.description, el => el.tooltip(o.description)))))
            .when(!!input, el => el.child(Input.new(input).h(30).px(10).rounded(9).border_1().border_color(t.border)
              .bg("#1b1f27b3").text_size(12).text_color(t.foreground)));
        }))
        .child(h_flex().gap(5).items_center()
          .child(div().flex_1().truncate().text_size(10.5).text_color(t.dim)
            .child(`At 0:00: ${a.questions.map(q => q.recommended).join(", ")}`))
          .child(chip(`n-${k}`, "In the session", false, (cx) => this.send(a, { native: true }, cx)))
          .child(chip(`s-${k}`, oneClick ? "Send text" : "Send", false, (cx) => this.submit(a, cx), true)));
    };

    return v_flex().id("root").size_full().p(12).gap(8).text_color(t.foreground)
      .child(h_flex().items_center().gap(8).child(div().text_size(14).child("Questions")).child(div().flex_1())
        .child(div().text_size(11).text_color(t.dim).child(asks.length ? `${asks.length} waiting` : "")))
      .when(!!this.note, el => el.child(div().text_size(11.5).text_color(t.blocked).child(this.note)))
      .child(v_flex().id("scroll").flex_1().min_h(0).gap(8).overflow_y_scrollbar().mode("scrolling")
        .when(!asks.length, el => el.child(div().pt(18).text_size(12.5).text_color(t.muted)
          .child("No questions. When a Claude session asks one, it shows here; unanswered, the session takes its recommended option.")))
        .children(asks.map(card)));
  }
}

// A render error shows here with its message and a Copy button (Herdr's own "could not be rendered" has none).
import { div as __kgDiv } from "gpui-kit";
import { theme as __kgTheme } from "herdr";
{
  const render = Ask.prototype.render;
  Ask.prototype.render = function (...args) {
    try { return render.apply(this, args); } catch (e) { return __kgErr("kg-ask", e); }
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
