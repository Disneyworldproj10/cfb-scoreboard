const test = require("node:test");
const assert = require("node:assert/strict");
const Standings = require("./standings.js");

function logo() {
  return [{ href: "https://a.espncdn.com/i/teamlogos/nfl/500-dark/buf.png", rel: ["full", "dark"] },
    { href: "https://a.espncdn.com/i/teamlogos/nfl/500/buf.png", rel: ["full", "default"] }];
}

function entry(abbr, opts) {
  opts = opts || {};
  var ties = opts.ties || 0;
  var record = opts.record || (ties ? opts.wins + "-" + opts.losses + "-" + ties : opts.wins + "-" + opts.losses);
  var stats = [
    { type: "wins", displayValue: String(opts.wins) },
    { type: "losses", displayValue: String(opts.losses) },
    { type: "ties", displayValue: String(ties) },
    { type: "winpercent", displayValue: opts.pct },
    { type: "gamesbehind", displayValue: opts.gb },
    { type: "streak", displayValue: opts.streak || "W1" },
    { type: "total", displayValue: record },
    { type: "playoffseed", displayValue: String(opts.seed || 1) }
  ];
  if (opts.l10) stats.push({ type: "lasttengames", displayValue: opts.l10 });
  if (opts.conf) stats.push({ type: "vsconf", displayValue: opts.conf });
  if (opts.confGb != null) stats.push({ type: "vsconf_gamesbehind", displayValue: opts.confGb });
  if (opts.confPct) stats.push({ type: "vsconf_leaguewinpercent", displayValue: opts.confPct });
  return {
    team: { abbreviation: abbr, shortDisplayName: opts.name || abbr, displayName: opts.name || abbr, logos: logo() },
    stats: stats
  };
}

test("NFL level=3 URL is the division standings endpoint", () => {
  assert.equal(Standings.URLS.nfl, "https://site.api.espn.com/apis/v2/sports/football/nfl/standings?level=3");
  assert.equal(Standings.URLS.nba, "https://site.api.espn.com/apis/v2/sports/basketball/nba/standings?level=3");
  assert.equal(Standings.NFL_DIVISIONS.length, 8);
  assert.equal(Standings.NBA_DIVISIONS.length, 6);
});

test("NFL division rows sort best-first and keep W-L-T, PCT, GB, and streak", () => {
  const data = {
    children: [{
      id: "8", abbreviation: "AFC", name: "American Football Conference",
      children: [{
        id: "4", name: "AFC East", abbreviation: "EAST",
        standings: {
          entries: [
            entry("MIA", { wins: 1, losses: 12, pct: ".077", gb: "10", streak: "L7", seed: 16 }),
            entry("BUF", { wins: 11, losses: 2, pct: ".846", gb: "-", streak: "W3", seed: 1, name: "Bills" }),
            entry("NYG", { wins: 7, losses: 5, ties: 1, pct: ".577", gb: "-", streak: "L2", seed: 3, record: "7-5-1" }),
            entry("NE", { wins: 7, losses: 6, pct: ".538", gb: "4", streak: "W1", seed: 8 })
          ]
        }
      }]
    }]
  };
  const boards = Standings.boardsFromStandings(data, "nfl");
  assert.equal(boards.length, 1);
  assert.equal(boards[0].name, "AFC East");
  assert.deepEqual(boards[0].teams.map((t) => t.abbrev), ["BUF", "NYG", "NE", "MIA"]);
  assert.deepEqual(boards[0].teams.map((t) => t.rank), [1, 2, 3, 4]);
  assert.equal(boards[0].teams[0].record, "11-2");
  assert.equal(boards[0].teams[0].pct, ".846");
  assert.equal(boards[0].teams[0].logo.indexOf("500-dark") > 0, true);
  assert.equal(boards[0].teams[1].record, "7-5-1");
  assert.equal(boards[0].teams[1].ties, 1);
  const layout = Standings.layoutBoard({ teamCount: 4, kind: "nfl", width: 1800, height: 900 });
  const html = Standings.renderBoard(boards[0], layout);
  assert.match(html, /data-columns="1"/);
  assert.match(html, /AFC EAST/);
  assert.match(html, /W-L-T/);
  assert.match(html, /GB\/STRK/);
  assert.match(html, />BUF</);
  assert.match(html, /11-2/);
  assert.match(html, /\.846/);
  assert.match(html, /7-5-1/);
  assert.match(html, /class="is-win"/);
  assert.match(html, /class="is-loss"/);
});

test("NBA division keeps L10 and sorts by games behind", () => {
  const data = {
    children: [{
      id: "5", abbreviation: "East", name: "Eastern Conference",
      children: [{
        id: "1", name: "Atlantic", abbreviation: "AT",
        standings: {
          entries: [
            entry("BKN", { wins: 9, losses: 17, pct: ".346", gb: "9.5", streak: "L1", l10: "6-4", seed: 12 }),
            entry("BOS", { wins: 19, losses: 8, pct: ".704", gb: "-", streak: "W4", l10: "8-2", seed: 1, name: "Celtics" }),
            entry("PHI", { wins: 18, losses: 9, pct: ".667", gb: "1", streak: "W2", l10: "7-3", seed: 2 })
          ]
        }
      }]
    }]
  };
  const boards = Standings.boardsFromStandings(data, "nba");
  assert.deepEqual(boards[0].teams.map((t) => t.abbrev), ["BOS", "PHI", "BKN"]);
  assert.equal(boards[0].teams[0].l10, "8-2");
  assert.equal(Standings.boardTitle(boards[0]), "EAST · ATLANTIC");
  const layout = Standings.layoutBoard({ teamCount: 5, kind: "nba", width: 360, height: 700 });
  assert.equal(layout.columns, 1);
  assert.equal(layout.fits, true);
  assert.ok(layout.stats.indexOf("l10str") >= 0);
  assert.ok(layout.stats.indexOf("gb") >= 0);
  assert.ok(layout.stats.indexOf("pct") >= 0);
  const html = Standings.renderBoard(boards[0], layout);
  assert.match(html, /L10\/STRK/);
  assert.match(html, /8-2/);
  assert.match(html, /EAST · ATLANTIC/);
});

test("college conference standings follow conference record and selected conferences", () => {
  const data = {
    children: [
      {
        id: "1", abbreviation: "acc", name: "Atlantic Coast Conference",
        standings: {
          entries: [
            entry("WAKE", { wins: 12, losses: 1, record: "12-1", pct: "", gb: "-", conf: "8-1", confGb: "1", confPct: "0.889", streak: "W10" }),
            entry("MIA", { wins: 11, losses: 2, record: "11-2", pct: "", gb: "1", conf: "9-0", confGb: "-", confPct: "1.000", streak: "W2" })
          ]
        }
      },
      {
        id: "37", abbreviation: "belt", name: "Sun Belt Conference",
        children: [{
          id: "167", name: "Sun Belt - East", abbreviation: "belte",
          standings: { entries: [entry("JMU", { wins: 9, losses: 3, record: "9-3", gb: "-", conf: "6-2", confGb: "-", confPct: "0.750" })] }
        }]
      },
      {
        id: "99", abbreviation: "tiny", name: "Tiny Conference",
        standings: { entries: [entry("ABC", { wins: 1, losses: 1, record: "1-1", gb: "-", conf: "1-0", confGb: "-", confPct: "1" })] }
      }
    ]
  };
  const acc = Standings.boardsFromStandings(data, "cfb", { conferenceIds: ["1"] });
  assert.equal(acc.length, 1);
  assert.deepEqual(acc[0].teams.map((t) => t.abbrev), ["MIA", "WAKE"]);
  assert.equal(acc[0].teams[0].conf, "9-0");
  assert.equal(acc[0].teams[0].record, "11-2");
  assert.match(acc[0].teams[0].pct, /^(1\.000|\.846)$/);

  const majors = Standings.boardsFromStandings(data, "cfb");
  assert.deepEqual(majors.map((b) => b.id), ["1"]);

  const belt = Standings.filterConferences(Standings.boardsFromStandings(data, "cfb", { all: true }), ["37"], "cfb");
  assert.equal(belt.length, 1);
  assert.equal(belt[0].name, "Sun Belt - East");

  const layout = Standings.layoutBoard({ teamCount: 17, kind: "ncaa", width: 1800, height: 900 });
  assert.equal(layout.columns, 2);
  assert.equal(layout.fits, true);
  assert.ok(layout.stats.indexOf("conf") >= 0);
  assert.ok(layout.stats.indexOf("record") >= 0);
  const html = Standings.renderBoard(acc[0], layout);
  assert.match(html, /data-columns="2"/);
  assert.match(html, /CONF/);
  assert.match(html, />MIA</);
});

test("AP Top 25 keeps rank, record, and trend", () => {
  const board = Standings.boardFromRankings({
    rankings: [
      { name: "Playoff Committee Rankings", type: "cfp", ranks: [{ current: 1, team: { abbreviation: "X" } }] },
      {
        name: "AP Top 25", type: "ap", shortName: "AP Poll",
        ranks: [
          { current: 2, previous: 2, trend: "-", recordSummary: "13-0", team: { abbreviation: "UTAH", displayName: "Utah Utes", logos: logo() } },
          { current: 1, previous: 1, trend: "+3", recordSummary: "12-1", team: { abbreviation: "UGA", displayName: "Georgia Bulldogs", logos: logo() } }
        ]
      }
    ]
  }, "cfb");
  assert.equal(board.kind, "rankings");
  assert.deepEqual(board.teams.map((t) => t.rank), [1, 2]);
  assert.equal(board.teams[0].abbrev, "UGA");
  assert.equal(board.teams[0].record, "12-1");
  assert.equal(board.teams[0].trend, "+3");
  const layout = Standings.layoutBoard({ teamCount: 25, kind: "rankings", width: 1800, height: 900 });
  assert.equal(layout.columns, 2);
  assert.equal(layout.rows, 13);
  assert.equal(layout.fits, true);
  const html = Standings.renderBoard(board, layout);
  assert.match(html, /AP TOP 25/);
  assert.match(html, /data-teams="2"/);
  assert.match(html, /\+3/);
  assert.match(html, /12-1/);
});

test("large boards and the Top 25 use two columns and still fit the target screens", () => {
  const cases = [
    { teamCount: 4, kind: "nfl", width: 1800, height: 960, columns: 1 },
    { teamCount: 4, kind: "nfl", width: 360, height: 720, columns: 1 },
    { teamCount: 4, kind: "nfl", width: 820, height: 300, columns: 1 },
    { teamCount: 5, kind: "nba", width: 1360, height: 780, columns: 1 },
    { teamCount: 5, kind: "nba", width: 360, height: 720, columns: 1 },
    { teamCount: 5, kind: "nba", width: 820, height: 300, columns: 1 },
    { teamCount: 18, kind: "ncaa", width: 1800, height: 960, columns: 2 },
    { teamCount: 18, kind: "ncaa", width: 1360, height: 780, columns: 2 },
    { teamCount: 18, kind: "ncaa", width: 360, height: 720, columns: 2 },
    { teamCount: 18, kind: "ncaa", width: 820, height: 300, columns: 2 },
    { teamCount: 16, kind: "ncaa", width: 360, height: 720, columns: 2 },
    { teamCount: 25, kind: "rankings", width: 1800, height: 960, columns: 2 },
    { teamCount: 25, kind: "rankings", width: 1360, height: 780, columns: 2 },
    { teamCount: 25, kind: "rankings", width: 360, height: 720, columns: 2 },
    { teamCount: 25, kind: "rankings", width: 820, height: 300, columns: 2 }
  ];
  cases.forEach((spec) => {
    const layout = Standings.layoutBoard(spec);
    assert.equal(layout.columns, spec.columns, JSON.stringify(spec));
    assert.equal(layout.fits, true, JSON.stringify({ spec: spec, layout: { font: layout.font, rowH: layout.rowH, stats: layout.stats, headerH: layout.headerH } }));
    assert.ok(layout.headerH + layout.rows * layout.rowH <= layout.innerH + 0.2);
    assert.ok(layout.font <= layout.rowH);
    assert.ok(layout.logo <= layout.rowH);
    if (spec.kind === "nfl") assert.deepEqual(layout.stats, ["record", "pct", "gbstr"]);
    if (spec.kind === "nba") assert.deepEqual(layout.stats, ["record", "pct", "gb", "l10str"]);
    if (spec.kind === "rankings") assert.deepEqual(layout.stats, ["record", "trend"]);
    if (spec.kind === "ncaa" && spec.width >= 800) {
      assert.ok(layout.stats.indexOf("record") >= 0);
      assert.ok(layout.stats.indexOf("conf") >= 0);
      assert.ok(layout.stats.indexOf("pct") >= 0);
    }
  });
});

test("formatPct keeps ESPN's three-digit winning percentage", () => {
  assert.equal(Standings.formatPct(".077", "1-12"), ".077");
  assert.equal(Standings.formatPct(".846", "11-2"), ".846");
  assert.equal(Standings.formatPct("1.000", "13-0"), "1.000");
  assert.equal(Standings.formatPct("", "8-1"), ".889");
});
