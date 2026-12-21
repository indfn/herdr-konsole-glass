// kg-todo: your org's project-board items assigned to you, grouped by repo. The filter bar takes
// GitHub's query style: `status:"In progress" repo:web-app -label:bug board:"To Do"
// priority:P1 size:M is:closed type:pr sort:updated-asc group:status` plus free text; the chips
// above it edit that query. A row opens the issue; ↗ hands it to the conductor (if one runs).
// Data: one `gh api graphql` search (assignee:@me in the org), every 2 min while visible.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { exec, hc, terminals, theme, window, checking } from "herdr";


// Opens a link in the default browser on Linux, macOS or Windows (explorer, not `cmd /c start`,
// which would cut the URL at its first `&`).
function openUrl(url) {
  const os = window()?.platform;
  if (os === "windows") exec("explorer", [url]);
  else exec(os === "macos" ? "open" : "xdg-open", [url]);
}
const Q = `query($q:String!){ search(type:ISSUE, query:$q, first:100){ issueCount nodes{
 ... on Issue { __typename number title url state updatedAt createdAt repository{name} labels(first:8){nodes{name}} ...IssueBoard }
 ... on PullRequest { __typename number title url state updatedAt createdAt repository{name} labels(first:8){nodes{name}} ...PrBoard } } } }
fragment IssueBoard on Issue { projectItems(first:5){nodes{ project{number title}
 status:fieldValueByName(name:"Status"){... on ProjectV2ItemFieldSingleSelectValue{name color}}
 priority:fieldValueByName(name:"Priority"){... on ProjectV2ItemFieldSingleSelectValue{name}}
 size:fieldValueByName(name:"Size"){... on ProjectV2ItemFieldSingleSelectValue{name}}
 lane:fieldValueByName(name:"Lane"){... on ProjectV2ItemFieldSingleSelectValue{name}} }} }
fragment PrBoard on PullRequest { projectItems(first:5){nodes{ project{number title}
 status:fieldValueByName(name:"Status"){... on ProjectV2ItemFieldSingleSelectValue{name color}}
 priority:fieldValueByName(name:"Priority"){... on ProjectV2ItemFieldSingleSelectValue{name}}
 size:fieldValueByName(name:"Size"){... on ProjectV2ItemFieldSingleSelectValue{name}}
 lane:fieldValueByName(name:"Lane"){... on ProjectV2ItemFieldSingleSelectValue{name}} }} }`;
const DEFAULT = "sort:updated group:repo";
const STATUSES = ["Pending", "In progress", "In Staging", "Done"];
const SORTS = ["updated", "created", "status", "priority", "number", "title"];
const GROUPS = ["repo", "status", "board", "none"];
// GitHub's single-select colors, in the Konsole palette.
const HUE = { GRAY: "#7f8c8d", BLUE: "#3daee9", GREEN: "#1cdc9a", YELLOW: "#fdbc4b", ORANGE: "#f67400", RED: "#ed1515", PINK: "#e86aa6", PURPLE: "#9b59b6" };
const ago = (iso) => {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  return s < 3600 ? `${Math.max(1, Math.floor(s / 60))}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
};

// `key:value`, `key:"two words"`, `-key:value`, and bare words.
function parse(text) {
  const out = { terms: [], text: [] };
  for (const m of text.matchAll(/(-?)([a-z]+):(?:"([^"]*)"|(\S+))|"([^"]*)"|(\S+)/gi)) {
    if (m[2]) out.terms.push({ neg: m[1] === "-", key: m[2].toLowerCase(), value: (m[3] ?? m[4]).toLowerCase() });
    else out.text.push((m[5] ?? m[6]).toLowerCase());
  }
  return out;
}
const one = (p, key, dflt) => p.terms.filter(x => x.key === key && !x.neg).at(-1)?.value ?? dflt;
// Replace (or drop, with value null) every `key:` term in the query text.
function setTerm(text, key, value) {
  const rest = text.replace(new RegExp(`(^|\\s)-?${key}:(?:"[^"]*"|\\S+)`, "gi"), "").trim();
  if (value === null) return rest;
  return `${rest} ${key}:${/\s/.test(value) ? `"${value}"` : value}`.trim();
}

function fields(item) {
  const boards = item.projectItems.nodes.filter(Boolean);
  const main = boards.find(b => b.status) ?? boards[0];
  return { boards: boards.map(b => b.project.title), status: main?.status?.name ?? null, statusColor: main?.status?.color ?? "GRAY",
    priority: main?.priority?.name ?? null, size: main?.size?.name ?? null, lane: main?.lane?.name ?? null };
}
function matches(item, p) {
  const f = item.f, has = (list, v) => list.some(x => (x ?? "").toLowerCase().includes(v));
  for (const term of p.terms) {
    const v = term.value;
    const hit = {
      status: () => (f.status ?? "").toLowerCase() === v, repo: () => item.repository.name.toLowerCase().includes(v),
      label: () => has(item.labels.nodes.map(l => l.name), v), board: () => has(f.boards, v),
      priority: () => (f.priority ?? "").toLowerCase() === v, size: () => (f.size ?? "").toLowerCase() === v,
      lane: () => (f.lane ?? "").toLowerCase() === v, no: () => !f[v] && !(v === "board" && f.boards.length),
    }[term.key];
    if (hit && hit() === term.neg) return false;
  }
  const title = `${item.title} #${item.number}`.toLowerCase();
  return p.text.every(w => title.includes(w));
}

export default class Todo extends View {
  init(_props, cx) {
    this.org = localStorage.getItem("org");
    this.query = InputState.new({ placeholder: "Filter: status:\"In progress\" repo:app -label:bug sort:updated", value: localStorage.getItem("query") ?? DEFAULT });
    this.query.on("change", (_e, cx) => { localStorage.setItem("query", this.query.value()); this.maybeFetch(cx); cx.notify(); });
    this.items = [];
    this.folded = JSON.parse(localStorage.getItem("folded") ?? "{}");
    this.loading = false;
    if (checking()) return;
    cx.timer.every(120000, (cx) => { if (window()?.visible) this.fetch(cx); });
    cx.spawn(async (cx) => {
      if (!this.org) {
        const r = await exec("gh", ["api", "user/orgs", "--jq", ".[0].login"]);
        this.org = r.stdout.trim() || null;
        if (this.org) localStorage.setItem("org", this.org);
      }
      this.fetch(cx);
    });
  }

  // State and type change what GitHub returns; everything else filters what we have.
  remote() {
    const p = parse(this.query.value());
    return { state: one(p, "is", "open"), type: one(p, "type", "issue") };
  }
  maybeFetch(cx) {
    const r = this.remote();
    if (r.state !== this.fetched?.state || r.type !== this.fetched?.type) this.fetch(cx);
  }

  fetch(cx) {
    if (this.loading || !this.org) return;
    this.loading = true;
    const want = this.remote();
    cx.spawn(async (cx) => {
      const q = `org:${this.org} assignee:@me` + (want.state === "all" ? "" : ` is:${want.state}`) + (want.type === "all" ? "" : ` is:${want.type}`);
      const r = await exec("gh", ["api", "graphql", "-F", `q=${q}`, "-f", `query=${Q}`], { timeout: 30000 }).catch(e => ({ code: 1, stderr: String(e) }));
      this.loading = false;
      if (r.code !== 0) { this.error = (r.stderr || "gh failed").split("\n")[0]; cx.notify(); return; }
      this.error = null;
      this.fetched = want;
      const data = JSON.parse(r.stdout).data.search;
      this.total = data.issueCount;
      this.items = data.nodes.filter(Boolean).map(i => ({ ...i, f: fields(i) }));
      cx.notify();
    });
  }

  setQuery(text, cx) { this.query.set_value(text); localStorage.setItem("query", text); this.maybeFetch(cx); cx.notify(); }

  render(cx) {
    const t = theme();
    const text = this.query.value();
    const p = parse(text);
    const [sortKey, sortDir] = one(p, "sort", "updated").split("-");
    const group = one(p, "group", "repo");
    const status = one(p, "status", null);
    const conductor = terminals().find(x => x.name === "conductor") ?? terminals().find(x => x.program?.agent && /\/conductor\/?$/.test(x.cwd ?? ""));

    const rank = (i) => ({
      updated: -Date.parse(i.updatedAt), created: -Date.parse(i.createdAt), number: -i.number, title: i.title.toLowerCase(),
      status: STATUSES.indexOf(i.f.status ?? "") < 0 ? 99 : STATUSES.indexOf(i.f.status), priority: i.f.priority ?? "~",
    }[sortKey] ?? -Date.parse(i.updatedAt));
    const list = this.items.filter(i => matches(i, p)).sort((a, b) => {
      const x = rank(a), y = rank(b), c = x < y ? -1 : x > y ? 1 : 0;
      return sortDir === "asc" ? -c : c;
    });
    const keyOf = (i) => group === "repo" ? i.repository.name : group === "status" ? (i.f.status ?? "No status")
      : group === "board" ? (i.f.boards[0] ?? "No board") : "All";
    const groups = [];
    for (const i of list) { const k = keyOf(i); (groups.find(g => g.key === k) ?? groups[groups.push({ key: k, items: [] }) - 1]).items.push(i); }
    if (group === "status") groups.sort((a, b) => STATUSES.indexOf(a.key) - STATUSES.indexOf(b.key));

    const chip = (id, label, on, action) => div().id(id).h(22).px(8).rounded(6).flex().items_center().text_size(11)
      .bg(on ? t.selected : t.raised).text_color(on ? t.foreground : t.muted).hover(s => s.bg(t.hover))
      .on_click((_e, cx) => action(cx)).child(label);
    const pill = (text, color) => h_flex().h(18).px(6).gap(4).rounded(9).items_center().text_size(10.5).text_color(t.muted).bg("#1b1f27b3")
      .child(div().size(6).rounded(3).bg(color)).child(text);
    const tag = (text) => div().h(18).px(6).rounded(5).flex().items_center().text_size(10.5).text_color(t.dim).border(1).border_color(t.border).child(text);

    const row = (i) => h_flex().id(`todo-${i.repository.name}-${i.number}`).gap(8).px(8).py(6).rounded(8).items_start().hover(s => s.bg(t.hover))
      .on_click(() => openUrl(i.url))
      .child(div().pt(4).child(div().size(8).rounded(4).bg(HUE[i.f.statusColor] ?? HUE.GRAY)))
      .child(v_flex().flex_1().min_w(0).gap(3)
        .child(div().text_size(12.6).text_color(i.state === "OPEN" ? t.foreground : t.muted).child(i.title))
        .child(h_flex().gap(5).flex_wrap().items_center().text_size(10.8).text_color(t.dim)
          .child(`${group === "repo" ? "" : i.repository.name}#${i.number} · ${ago(i.updatedAt)}`)
          .when(Boolean(i.f.status) && group !== "status", el => el.child(pill(i.f.status, HUE[i.f.statusColor] ?? HUE.GRAY)))
          .when(Boolean(i.f.priority), el => el.child(tag(i.f.priority)))
          .when(Boolean(i.f.size), el => el.child(tag(i.f.size)))
          .when(i.__typename === "PullRequest", el => el.child(tag("PR")))
          .children(i.labels.nodes.slice(0, 3).map(l => tag(l.name)))))
      .when(Boolean(conductor), el => el.child(div().id(`hand-${i.repository.name}-${i.number}`).p(3).rounded(5).text_color(t.dim)
        .hover(s => s.bg(t.hover).text_color(t.accent))
        .on_click((_e, cx) => { cx.stop_propagation(); hc(["send", conductor.address, `Pick up ${this.org}/${i.repository.name}#${i.number} (${i.title}) next.`]); })
        .child(svg("mods/kg-prs/external.svg").size(13))));

    return v_flex().id("root").size_full().p(12).gap(8).text_color(t.foreground)
      .child(h_flex().items_center().gap(8).child(div().text_size(14).child("Todo")).child(div().flex_1())
        .child(div().text_size(11).text_color(t.dim).child(this.loading ? "refreshing…" : `${list.length} of ${this.items.length} · assigned to you`))
        .child(div().id("refresh").p(4).rounded(6).text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => this.fetch(cx))
          .child(this.loading ? svg("mods/workspace-chrome/spinner.svg").size(13).spin(900) : svg("mods/kg-prs/refresh.svg").size(13))))
      .child(Input.new(this.query).h(32).px(10).rounded(9).border_1().border_color(t.border).bg("#1b1f27b3").text_size(12).text_color(t.foreground))
      .child(h_flex().gap(4).flex_wrap()
        .child(chip("st-all", "All", !status, (cx) => this.setQuery(setTerm(text, "status", null), cx)))
        .children(STATUSES.slice(0, 3).map(s => chip(`st-${s}`, s, status === s.toLowerCase(), (cx) => this.setQuery(setTerm(text, "status", s), cx))))
        .child(div().w(6))
        .child(chip("sort", `↕ ${sortKey}${sortDir === "asc" ? " ↑" : ""}`, false, (cx) => {
          const next = sortDir === "asc" ? `${SORTS[(SORTS.indexOf(sortKey) + 1) % SORTS.length]}` : `${sortKey}-asc`;
          this.setQuery(setTerm(text, "sort", next), cx);
        }))
        .child(chip("group", `▤ ${group}`, false, (cx) => this.setQuery(setTerm(text, "group", GROUPS[(GROUPS.indexOf(group) + 1) % GROUPS.length]), cx)))
        .child(chip("reset", "Reset", false, (cx) => this.setQuery(DEFAULT, cx))))
      .when(Boolean(this.error), el => el.child(div().p(8).rounded(8).bg("#ed151522").text_size(11.5).text_color("#ffb4a8").child(this.error)))
      .child(v_flex().id("list").flex_1().min_h(0).gap(2).overflow_y_scrollbar().mode("scrolling")
        .when(!list.length && !this.loading, el => el.child(div().pt(16).text_size(12.5).text_color(t.muted).child(this.items.length ? "Nothing matches this filter." : "Nothing assigned to you.")))
        .children(groups.flatMap(g => {
          const folded = this.folded[g.key];
          const head = h_flex().id(`grp-${g.key}`).h(26).px(4).gap(6).items_center().text_size(11).text_color(t.dim).rounded(6).hover(s => s.bg(t.hover))
            .on_click((_e, cx) => { this.folded[g.key] = !folded; localStorage.setItem("folded", JSON.stringify(this.folded)); cx.notify(); })
            .child(svg(`mods/workspace-chrome/chevron-${folded ? "right" : "down"}.svg`).size(12))
            .child(div().text_color(t.muted).child(g.key)).child(div().child(String(g.items.length)));
          return group === "none" ? g.items.map(row) : [head, ...(folded ? [] : g.items.map(row))];
        })));
  }
}

// A render error shows here with its message and a Copy button (Herdr's own "could not be rendered" has none).
import { div as __kgDiv } from "gpui-kit";
import { theme as __kgTheme } from "herdr";
{
  const render = Todo.prototype.render;
  Todo.prototype.render = function (...args) {
    try { return render.apply(this, args); } catch (e) { return __kgErr("kg-todo", e); }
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
