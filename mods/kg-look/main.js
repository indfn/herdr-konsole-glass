// kg-look: how see-through Konsole Glass's panels are. Two sliders: the terminal panes (Konsole's
// Nord #2e3440) and the sidebar, tab bar, side panel and status bar (#232831). A drag applies live
// through layout.set, which also saves the layout file (through a symlink, if it is one).
// Opened from the tab bar's sliders button or the palette ("Glass: panel transparency").
import { View, div } from "gpui-kit";
import { v_flex, h_flex, SliderState, Slider, SliderTrack, SliderIndicator, SliderThumb } from "gpui-base";
import { layout, run, theme, closeOverlay, props } from "herdr";

const PANE = "#2e3440", CARD = "#232831";
const DEFAULTS = { pane: 88, card: 65 };
const hex = (pct) => Math.round(pct / 100 * 255).toString(16).padStart(2, "0");
const pct = (color) => Math.round(parseInt(color.slice(7, 9) || "ff", 16) / 255 * 100);

function find(node, test) {
  if (!node) return null;
  if (test(node)) return node;
  for (const c of node?.children ?? []) { const f = find(c, test); if (f) return f; }
  return null;
}

export default class Look extends View {
  init() {
    const root = layout();
    const pane = find(root, n => n.content?.tab === "active")?.content.pane.background ?? PANE + hex(DEFAULTS.pane);
    const card = find(root, n => typeof n.background === "string" && n.background.startsWith(CARD))?.background ?? CARD + hex(DEFAULTS.card);
    this.pane = SliderState.new({ min: 20, max: 100, value: pct(pane) });
    this.card = SliderState.new({ min: 10, max: 100, value: pct(card) });
    this.last = 0;
    for (const s of [this.pane, this.card]) {
      s.on("change", (_v, cx) => { if (Date.now() - this.last > 90) this.apply(); cx.notify(); });
      s.on("release", (_v, cx) => { this.apply(); cx.notify(); });
    }
  }

  apply() {
    this.last = Date.now();
    const live = layout();
    if (!live) return;
    const tree = JSON.parse(JSON.stringify(live));
    const p = PANE + hex(this.pane.value()), c = CARD + hex(this.card.value());
    const walk = (n) => {
      if (n.content?.tab === "active" && n.content.pane) n.content.pane.background = p;
      if (typeof n.background === "string" && n.background.startsWith(CARD)) n.background = c;
      (n.children ?? []).forEach(walk);
    };
    walk(tree);
    run("layout.set", { layout: tree });
  }

  render() {
    const t = theme();
    const slider = (label, s, hint) => v_flex().gap(6)
      .child(h_flex().items_center().child(div().flex_1().text_size(13).child(label))
        .child(div().text_size(12).text_color(t.muted).child(`${s.value()}%`)))
      .child(Slider.new(s).child(SliderTrack.new(s).flex().items_center().h(22).w_full().child(
        SliderIndicator.new(s).relative().w_full().h(6).rounded(3).bg(t.raised)
          .range_style((fill) => fill.rounded(3).bg(t.accent))
          .child(SliderThumb.new(s).size(16).rounded(8).bg("#eaf9ff").border(2).border_color(t.accent).ml(-8)))))
      .child(div().text_size(11).text_color(t.dim).child(hint));
    const button = (id, label, action) => div().id(id).h(28).px(12).rounded(8).flex().items_center().text_size(12)
      .bg(t.raised).hover(s => s.bg(t.hover)).on_click((_e, cx) => action(cx)).child(label);
    return v_flex().size_full().p(18).gap(16).text_color(t.foreground)
      .child(div().text_size(15).child("Panel transparency"))
      .child(slider("Terminal panes", this.pane, "Lower lets more of the background through. Konsole uses 60%."))
      .child(slider("Sidebar, tab bar and panels", this.card, "The glass cards around the terminals."))
      .child(h_flex().gap(8).child(div().flex_1())
        .child(button("reset", "Reset", (cx) => { this.pane.set_value(DEFAULTS.pane); this.card.set_value(DEFAULTS.card); this.apply(); cx.notify(); }))
        .child(button("done", "Done", () => closeOverlay(props().overlay))));
  }
}
