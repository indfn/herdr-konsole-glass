// kg-hero: the Konsole Glass sidebar banner, running the "Mesh drift" shader (21st.dev Shader Builder).
// Herdr mods can't run WebGL, so this rebuilds the shader from native parts made by
// shader/mesh_drift.py (a line-for-line numpy port of the GLSL):
// - the base colour, then one soft field per colour whose alpha is the shader's blend for a lone
//   field (w / (0.15 + w), w = exp(-6 d²)), so overlaps mix much as its weighted average does;
// - each field's centre moves on native loops whose periods are the shader's sine periods
//   (fields.json), so the drift runs without this script and never visibly repeats;
// - the shader's film grain, which doesn't change over time, as a still overlay.
// The shader's cursor effect is left out on purpose.
// Below: how many agents work and wait, on every machine; a click opens Inbox.
import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { terminals, theme, run, layoutOptions } from "herdr";

// fields.json, inlined: periods in ms of each field's x (sin) and y (cos) motion.
const F = { base: "#0c232c", reach: 0.95, scale: 1.2, radius: 0.569,
  x: [62333, 46584, 37187, 30946], y: [77000, 49772, 36770, 29154] };
const FLIP = [false, true, false, true]; // start half the fields at the other end so they don't move in step
// With Animations off (the layout's switch in Settings › Look), the fields hold one frame of the
// drift: where the loops put them 190.25 s in, the most spread-out moment (0 = x0/y0, 1 = x1/y1).
// A moving field redraws the whole window 30 times a second, so still is the default.
const STILL = [[0.005, 0.001], [0.981, 0.179], [0.05, 0.831], [0.897, 0.999]];

export default class Hero extends View {
  init() { this.size = { width: 230, height: 96 }; }

  render() {
    const t = theme();
    const { width: w, height: h } = this.size;
    const unit = Math.min(w, h) / F.scale;          // px per shader unit
    const d = 2 * F.reach * unit, r = F.radius * unit;
    const moving = layoutOptions().animations === true;
    const fields = [0, 1, 2, 3].map(i => {
      const [x0, x1] = [w / 2 - r - d / 2, w / 2 + r - d / 2], [y0, y1] = [h / 2 - r - d / 2, h / 2 + r - d / 2];
      const field = image(`mods/kg-hero/field-${i}.png`).absolute().w(d).h(d);
      if (!moving) return field.left(x0 + (x1 - x0) * STILL[i][0]).top(y0 + (y1 - y0) * STILL[i][1]);
      return field
        .loop("left", FLIP[i] ? { from: x1, to: x0, period: F.x[i] } : { from: x0, to: x1, period: F.x[i] })
        .loop("top", FLIP[i] ? { from: y0, to: y1, period: F.y[i] } : { from: y1, to: y0, period: F.y[i] });
    });
    const all = terminals();
    const working = all.filter(x => x.status === "working").length;
    const waiting = all.filter(x => x.status === "blocked").length;
    const pill = (n, word, color) => h_flex().gap(5).items_center().px(8).h(20).rounded(10).bg("#03151cb3")
      .child(div().size(6).rounded(3).bg(color)).child(`${n} ${word}`);
    return div().id("root").size_full().p(8).pt(2)
      .on_size_change((size, cx) => { this.size = { width: size.width - 16, height: size.height - 10 }; cx.notify(); })
      .child(div().id("hero").relative().size_full().rounded(12).overflow_hidden().bg(F.base).border(1).border_color("#5ad2f42e")
        .on_click(() => { run("layout.select", { stack: "panel-body", child: "inbox" }); run("layout.show", { id: "panel" }); })
        .children(fields)
        .child(image("mods/kg-hero/grain.png").absolute().left(0).top(0).w(640).h(320))
        .child(v_flex().absolute().left(0).top(0).w(w).h(h).p(10).justify_end().text_size(11.5).text_color("#eaf9ff")
          .child(h_flex().gap(6)
            .child(pill(working, "working", t.working))
            .child(pill(waiting, waiting === 1 ? "needs you" : "need you", waiting ? t.blocked : "#7f8c8d")))));
  }
}

// A render error shows here with its message and a Copy button (Herdr's own "could not be rendered" has none).
import { div as __kgDiv } from "gpui-kit";
import { theme as __kgTheme } from "herdr";
{
  const render = Hero.prototype.render;
  Hero.prototype.render = function (...args) {
    try { return render.apply(this, args); } catch (e) { return __kgErr("kg-hero", e); }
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
