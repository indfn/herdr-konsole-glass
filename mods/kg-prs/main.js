// kg-prs: open pull requests with their CI at a glance. Scopes: the focused space's repo, yours
// (involves you), or the whole org. Each row: CI state (running spins, queued waits, passed, failed),
// review state, draft, ready-to-merge, size and age; click to see every check, open to go to GitHub.
// Mine and Org group PRs by repo in foldable sections, each headed by its worst CI state.
// Data: one `gh api graphql` search per refresh (every 60 s while the window is visible).
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, spaces, focused, theme, window, checking } from "herdr";


// Opens a link in the default browser on Linux, macOS or Windows (explorer, not `cmd /c start`,
// which would cut the URL at its first `&`).
function openUrl(url) {
  const os = window()?.platform;
  if (os === "windows") exec("explorer", [url]);
  else exec(os === "macos" ? "open" : "xdg-open", [url]);
}
const Q = `query($q:String!){ search(type:ISSUE, query:$q, first:60){ issueCount nodes{ ... on PullRequest {
 number title url isDraft updatedAt headRefName mergeable reviewDecision additions deletions
 author{login} repository{name owner{login}} labels(first:8){nodes{name}}
 commits(last:1){nodes{commit{statusCheckRollup{state contexts(first:80){nodes{ __typename
  ... on CheckRun{name status conclusion detailsUrl} ... on StatusContext{context state targetUrl}}}}}}} } } } }`;
const I = (n) => `mods/kg-prs/${n}.svg`;
const ago = (iso) => {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  return s < 3600 ? `${Math.max(1, Math.floor(s / 60))}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
};
// One state per check: running, queued, passed, failed, skipped.
function checkState(c) {
  if (c.__typename === "StatusContext") return { PENDING: "running", EXPECTED: "queued", SUCCESS: "passed" }[c.state] ?? "failed";
  if (c.status !== "COMPLETED") return c.status === "IN_PROGRESS" ? "running" : "queued";
  return { SUCCESS: "passed", NEUTRAL: "passed", SKIPPED: "skipped" }[c.conclusion] ?? "failed";
}
function ci(pr) {
  const nodes = pr.commits.nodes[0]?.commit.statusCheckRollup?.contexts.nodes ?? [];
  const checks = nodes.map(c => ({ name: c.name ?? c.context, url: c.detailsUrl ?? c.targetUrl, state: checkState(c) }));
  const n = (s) => checks.filter(c => c.state === s).length;
  const counts = { passed: n("passed"), failed: n("failed"), running: n("running"), queued: n("queued"), skipped: n("skipped") };
  const state = !checks.length ? "none" : counts.failed ? "failed" : counts.running ? "running" : counts.queued ? "queued" : "passed";
  return { checks, counts, state };
}

export default class Prs extends View {
  init(_props, cx) {
    this.scope = localStorage.getItem("scope") ?? "repo";
    this.org = localStorage.getItem("org");
    this.repos = {};       // space id -> "owner/name" or ""
    this.items = [];
    this.open = null;
    this.folded = JSON.parse(localStorage.getItem("folded") ?? "{}");
    this.error = null;
    this.loading = false;
    if (checking()) return;
    cx.timer.every(60000, (cx) => { if (window()?.visible) this.refresh(cx); });
    cx.spawn(async (cx) => {
      if (!this.org) {
        const r = await exec("gh", ["api", "user/orgs", "--jq", ".[0].login"]);
        this.org = r.stdout.trim() || null;
        if (this.org) localStorage.setItem("org", this.org);
      }
      this.refresh(cx);
    });
  }

  space() { return spaces().find(s => s.active); }

  async repoOf(space) {
    if (!space) return "";
    if (space.id in this.repos) return this.repos[space.id];
    const cwd = focused()?.cwd || space.folder || undefined;
    const r = await exec("git", ["remote", "get-url", "origin"], { cwd, on: space.machine }).catch(() => ({ code: 1 }));
    const m = r.code === 0 && /github\.com[:/]([^/]+)\/([^/\s]+?)(\.git)?\s*$/.exec(r.stdout);
    return (this.repos[space.id] = m ? `${m[1]}/${m[2]}` : "");
  }

  refresh(cx) {
    if (this.loading || checking()) return;
    this.loading = true;
    cx.notify();
    cx.spawn(async (cx) => {
      const repo = await this.repoOf(this.space());
      const scope = this.scope === "repo" && !repo ? "mine" : this.scope;
      const q = { repo: `repo:${repo}`, mine: `${this.org ? `org:${this.org} ` : ""}involves:@me`, org: `org:${this.org}` }[scope] + " is:pr is:open sort:updated-desc";
      const r = await exec("gh", ["api", "graphql", "-F", `q=${q}`, "-f", `query=${Q}`], { timeout: 30000 }).catch(e => ({ code: 1, stderr: String(e) }));
      this.loading = false;
      if (r.code !== 0) { this.error = (r.stderr || "gh failed").split("\n")[0]; cx.notify(); return; }
      this.error = null;
      this.shownScope = scope; this.shownRepo = repo;
      this.items = JSON.parse(r.stdout).data.search.nodes.filter(Boolean).map(pr => ({ ...pr, ci: ci(pr) }));
      cx.notify();
    });
  }

  render(cx) {
    const t = theme();
    const space = this.space();
    // refresh() notifies, which isn't allowed while rendering: run it just after.
    if (space?.id !== this.lastSpace) { this.lastSpace = space?.id; if (this.scope === "repo") cx.timer.after(0, (cx) => this.refresh(cx)); }
    const color = { passed: t.done, failed: "#ed1515", running: t.working, queued: "#fdbc4b", skipped: t.dim, none: t.dim };
    const ciIcon = (state, size = 14) => state === "running"
      ? svg("mods/workspace-chrome/spinner.svg").size(size).text_color(color.running).spin(900)
      : svg(I({ passed: "check", failed: "x", queued: "clock", skipped: "skip", none: "dot" }[state])).size(size).text_color(color[state]);
    const badge = (text, fg, bg) => div().h(18).px(6).rounded(5).flex().items_center().text_size(10.5).text_color(fg).bg(bg).child(text);
    const tab = (id, label) => div().id(`scope-${id}`).h(24).px(10).rounded(7).flex().items_center().text_size(11.5)
      .bg((this.shownScope ?? this.scope) === id ? t.selected : t.raised).text_color((this.shownScope ?? this.scope) === id ? t.foreground : t.muted).hover(s => s.bg(t.hover))
      .on_click((_e, cx) => { this.scope = id; localStorage.setItem("scope", id); this.items = []; this.refresh(cx); }).child(label);
    const review = (pr) => pr.reviewDecision === "APPROVED" ? badge("approved", "#1b1f27", t.done)
      : pr.reviewDecision === "CHANGES_REQUESTED" ? badge("changes", "#1b1f27", "#f67400")
      : pr.reviewDecision === "REVIEW_REQUIRED" ? badge("review", t.muted, t.raised) : null;
    const summary = (c) => h_flex().gap(6).text_size(10.5).text_color(t.dim)
      .when(c.counts.passed > 0, el => el.child(div().text_color(t.done).child(`✓${c.counts.passed}`)))
      .when(c.counts.failed > 0, el => el.child(div().text_color(color.failed).child(`✗${c.counts.failed}`)))
      .when(c.counts.running > 0, el => el.child(div().text_color(t.working).child(`●${c.counts.running}`)))
      .when(c.counts.queued > 0, el => el.child(div().text_color(color.queued).child(`◷${c.counts.queued}`)));

    const row = (pr) => {
      const key = `${pr.repository.name}#${pr.number}`, open = this.open === key;
      const labels = pr.labels.nodes.map(l => l.name);
      return v_flex().id(`pr-${key}`).gap(6).p(9).rounded(10).border(1).border_color(open ? t.accent : "#ffffff10")
        .bg(open ? "#3daee912" : "#1b1f2759").hover(s => s.bg(t.hover))
        .on_click((_e, cx) => { this.open = open ? null : key; cx.notify(); })
        .child(h_flex().gap(8).items_start()
          .child(div().pt(1).child(ciIcon(pr.ci.state)))
          .child(v_flex().flex_1().min_w(0).gap(3)
            .child(div().text_size(12.8).text_color(pr.isDraft ? t.muted : t.foreground).child(pr.title))
            .child(h_flex().gap(6).items_center().text_size(10.8).text_color(t.dim)
              .child(`#${pr.number}`)
              .child(`· ${pr.author?.login ?? "?"} · ${ago(pr.updatedAt)}`)
              .child(div().text_color(t.done).child(`+${pr.additions}`)).child(div().text_color("#ed1515").child(`−${pr.deletions}`))))
          .child(div().id(`go-${key}`).p(3).rounded(5).text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground))
            .on_click((_e, cx) => { cx.stop_propagation(); openUrl(pr.url); }).child(svg(I("external")).size(13))))
        .child(h_flex().gap(5).flex_wrap().items_center().pl(22)
          .child(summary(pr.ci))
          .when(pr.isDraft, el => el.child(badge("draft", t.muted, t.raised)))
          .when(Boolean(review(pr)), el => el.child(review(pr)))
          .when(pr.mergeable === "CONFLICTING", el => el.child(badge("conflict", "#1b1f27", "#ed1515")))
          .when(labels.includes("ready-to-merge"), el => el.child(badge("ready to merge", "#1b1f27", t.accent))))
        .when(open, el => el.child(v_flex().gap(2).pl(22).pt(4)
          .when(!pr.ci.checks.length, el => el.child(div().text_size(11).text_color(t.dim).child("No checks on the last commit.")))
          .children([...pr.ci.checks].sort((a, b) => ["failed", "running", "queued", "passed", "skipped"].indexOf(a.state) - ["failed", "running", "queued", "passed", "skipped"].indexOf(b.state))
            .map((c, i) => h_flex().id(`chk-${key}-${i}`).h(22).gap(7).px(4).items_center().rounded(5).hover(s => s.bg(t.hover))
              .on_click((_e, cx) => { cx.stop_propagation(); if (c.url) openUrl(c.url); })
              .child(ciIcon(c.state, 12)).child(div().flex_1().truncate().text_size(11.2).text_color(t.muted).child(c.name))))));
    };

    const title = this.shownScope === "repo" ? this.shownRepo : this.shownScope === "org" ? `${this.org} (all)`
      : this.scope === "repo" ? "no GitHub repo here · yours" : "involving you";
    return v_flex().id("root").size_full().p(12).gap(8).text_color(t.foreground)
      .child(h_flex().items_center().gap(8).child(div().text_size(14).child("Pull requests")).child(div().flex_1())
        .child(div().text_size(11).text_color(t.dim).child(this.loading ? "refreshing…" : `${this.items.length} open`))
        .child(div().id("refresh").p(4).rounded(6).text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => this.refresh(cx))
          .child(this.loading ? svg("mods/workspace-chrome/spinner.svg").size(13).spin(900) : svg(I("refresh")).size(13))))
      .child(h_flex().gap(5).child(tab("repo", "This repo")).child(tab("mine", "Mine")).child(tab("org", "Org"))
        .child(div().flex_1()).child(div().text_size(11).text_color(t.dim).truncate().child(title ?? "")))
      .when(Boolean(this.error), el => el.child(div().p(8).rounded(8).bg("#ed151522").text_size(11.5).text_color("#ffb4a8").child(this.error)))
      .child(v_flex().id("list").flex_1().min_h(0).gap(6).overflow_y_scrollbar().mode("scrolling")
        .when(!this.items.length && !this.loading && !this.error, el => el.child(div().pt(16).text_size(12.5).text_color(t.muted).child("No open pull requests here.")))
        .children(this.shownScope === "repo" ? this.items.map(row) : this.groups().flatMap(g => {
          const folded = this.folded[g.repo];
          const worst = ["failed", "running", "queued", "passed"].find(s => g.items.some(pr => pr.ci.state === s)) ?? "none";
          const head = h_flex().id(`grp-${g.repo}`).h(28).px(6).gap(7).items_center().rounded(7).text_size(11.5).text_color(t.muted)
            .hover(s => s.bg(t.hover))
            .on_click((_e, cx) => { this.folded[g.repo] = !folded; localStorage.setItem("folded", JSON.stringify(this.folded)); cx.notify(); })
            .child(svg(`mods/workspace-chrome/chevron-${folded ? "right" : "down"}.svg`).size(12))
            .child(div().flex_1().truncate().child(g.repo))
            .child(ciIcon(worst, 12))
            .child(div().text_size(11).text_color(t.dim).child(String(g.items.length)));
          return [head, ...(folded ? [] : g.items.map(row))];
        })));
  }

  // Repos in order of their most recently updated PR (items arrive sorted by update).
  groups() {
    const out = [];
    for (const pr of this.items) {
      const repo = pr.repository.name;
      (out.find(g => g.repo === repo) ?? out[out.push({ repo, items: [] }) - 1]).items.push(pr);
    }
    return out;
  }
}

// A render error shows here with its message and a Copy button (Herdr's own "could not be rendered" has none).
import { div as __kgDiv } from "gpui-kit";
import { theme as __kgTheme } from "herdr";
{
  const render = Prs.prototype.render;
  Prs.prototype.render = function (...args) {
    try { return render.apply(this, args); } catch (e) { return __kgErr("kg-prs", e); }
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
