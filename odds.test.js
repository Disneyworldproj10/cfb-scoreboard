const test = require("node:test");
const assert = require("node:assert/strict");
const Odds = require("./odds.js");

function event(sport, state, odds, teams) {
  return {
    id: "1",
    _sport: sport,
    competitions: [{
      status: { type: { state: state, completed: state === "post" } },
      competitors: [
        { homeAway: "away", id: "away", team: { id: "25", abbreviation: (teams && teams.away) || "UGA" } },
        { homeAway: "home", id: "home", team: { id: "24", abbreviation: (teams && teams.home) || "ALA" } }
      ],
      odds: odds
    }]
  };
}

const boardOdds = {
  provider: { id: "100", name: "DraftKings" },
  details: "UGA -3.5",
  overUnder: 51.5,
  spread: 3.5,
  awayTeamOdds: { favorite: true, team: { id: "25", abbreviation: "UGA" } },
  homeTeamOdds: { favorite: false, team: { id: "24", abbreviation: "ALA" } },
  moneyline: {
    home: { close: { odds: "+145" }, open: { odds: "+130" } },
    away: { close: { odds: "-165" }, open: { odds: "-150" } }
  },
  pointSpread: {
    away: { close: { line: "-3.5" }, open: { line: "-3" } },
    home: { close: { line: "+3.5" }, open: { line: "+3" } }
  },
  total: {
    over: { close: { line: "o51.5" } },
    under: { close: { line: "u51.5" } }
  }
};

test("scoreboard odds become a spread, total, and both moneylines", () => {
  const ev = event("cfb", "pre", [boardOdds]);
  const odds = Odds.fromScoreboard(ev);
  assert.equal(odds.spread, "UGA -3.5");
  assert.equal(odds.total, "O/U 51.5");
  assert.equal(odds.provider, "DraftKings");
  assert.deepEqual(odds.moneylines.map((m) => m.text), ["UGA -165", "ALA +145"]);
  const html = Odds.renderOddsHtml(odds, "spot");
  assert.match(html, /class="spot-odds"/);
  assert.match(html, /class="odds-spread"/);
  assert.match(html, /UGA -3\.5/);
  assert.match(html, /O\/U 51\.5/);
  assert.match(html, /UGA -165/);
  assert.match(html, /ALA \+145/);
  assert.match(html, /aria-label="UGA -3\.5, O\/U 51\.5, UGA -165, ALA \+145, DraftKings"/);
  assert.doesNotMatch(html, /draftkings\.com|href=/);
  assert.match(Odds.renderOddsHtml(odds, "card"), /class="card-odds"/);
});

test("college basketball, NFL, and NBA scoreboards use the same odds shape", () => {
  const cbb = Odds.fromScoreboard(event("cbb", "pre", [{
    provider: { name: "DraftKings" },
    details: "MUR -8.5",
    overUnder: 153.5,
    spread: -8.5,
    moneyline: { home: { close: { odds: "-426" } }, away: { close: { odds: "+334" } } }
  }], { away: "ILST", home: "MUR" }));
  assert.equal(cbb.spread, "MUR -8.5");
  assert.equal(cbb.total, "O/U 153.5");
  assert.deepEqual(cbb.moneylines.map((m) => m.text), ["ILST +334", "MUR -426"]);

  const nfl = Odds.fromScoreboard(event("nfl", "pre", [{
    provider: { name: "DraftKings" },
    details: "SF -10",
    overUnder: 50.5,
    moneyline: { away: { close: { odds: "-620" } }, home: { close: { odds: "+456" } } }
  }], { away: "SF", home: "LAC" }));
  assert.equal(nfl.spread, "SF -10");
  assert.equal(nfl.total, "O/U 50.5");
  assert.deepEqual(nfl.moneylines.map((m) => m.text), ["SF -620", "LAC +456"]);

  const nba = Odds.fromScoreboard(event("nba", "in", [{
    provider: { name: "DraftKings" },
    details: "PHI -8.5",
    overUnder: 224,
    moneyline: { home: { close: { odds: "-336" } }, away: { close: { odds: "+270" } } }
  }], { away: "DAL", home: "PHI" }));
  assert.equal(nba.spread, "PHI -8.5");
  assert.equal(nba.total, "O/U 224");
  assert.equal(Odds.isPregameOrLive(event("nba", "in", [])), true);
});

test("final games and racing hide odds even when ESPN sends them", () => {
  assert.equal(Odds.fromScoreboard(event("cfb", "post", [boardOdds])), null);
  assert.equal(Odds.fromScoreboard(event("nfl", "post", [boardOdds])), null);
  assert.equal(Odds.displayOdds(event("nba", "post", [boardOdds]), { spread: "BOS -4", total: "O/U 220", moneylines: [] }), null);
  const race = event("nascar", "pre", [boardOdds]);
  assert.equal(Odds.sportUsesOdds("nascar"), false);
  assert.equal(Odds.sportUsesOdds("f1"), false);
  assert.equal(Odds.fromScoreboard(race), null);
  assert.equal(Odds.wantsSummary(race), false);
  assert.equal(Odds.renderOddsHtml(null, "spot"), "");
});

test("a moneyline of OFF is omitted while the spread and total stay", () => {
  const odds = Odds.fromScoreboard(event("cbb", "pre", [{
    provider: { name: "DraftKings" },
    details: "NEB -34.5",
    overUnder: 143.5,
    moneyline: { away: { close: { odds: "OFF" } }, home: { close: { odds: "OFF" } } }
  }], { away: "NEB", home: "MGM" }));
  assert.equal(odds.spread, "NEB -34.5");
  assert.equal(odds.total, "O/U 143.5");
  assert.deepEqual(odds.moneylines, []);
  assert.doesNotMatch(Odds.renderOddsHtml(odds, "card"), /OFF/);
});

test("missing close moneylines fall back to the open price", () => {
  const odds = Odds.fromScoreboard(event("nfl", "pre", [{
    details: "KC -3",
    overUnder: 47,
    moneyline: {
      away: { open: { odds: "-155" } },
      home: { close: { odds: "" }, open: { odds: "+135" } }
    }
  }], { away: "KC", home: "BUF" }));
  assert.deepEqual(odds.moneylines.map((m) => m.text), ["KC -155", "BUF +135"]);
});

test("spread and total fall back to pointSpread and total when details are missing", () => {
  const odds = Odds.fromScoreboard(event("cfb", "pre", [{
    spread: 3.5,
    awayTeamOdds: { favorite: true },
    homeTeamOdds: { favorite: false },
    pointSpread: { away: { close: { line: "-3.5" } }, home: { close: { line: "+3.5" } } },
    total: { over: { close: { line: "o48" } } }
  }]));
  assert.equal(odds.spread, "UGA -3.5");
  assert.equal(odds.total, "O/U 48");
});

test("favorite flag and spread build a line when details and pointSpread are absent", () => {
  const odds = Odds.fromScoreboard(event("nba", "pre", [{
    spread: -6,
    awayTeamOdds: { favorite: false },
    homeTeamOdds: { favorite: true }
  }], { away: "NYK", home: "BOS" }));
  assert.equal(odds.spread, "BOS -6");
});

test("NFL pickcenter fallback supplies the line when the scoreboard odds array is empty", () => {
  const ev = event("nfl", "pre", [], { away: "SF", home: "LAC" });
  assert.equal(Odds.fromScoreboard(ev), null);
  assert.equal(Odds.wantsSummary(ev), true);
  assert.equal(Odds.needsSummary(ev, null, 1000), true);
  const summary = {
    pickcenter: [{
      provider: { name: "DraftKings" },
      details: "SF -10",
      overUnder: 50.5,
      spread: 10,
      awayTeamOdds: { favorite: true, moneyLine: -620, teamId: "25" },
      homeTeamOdds: { favorite: false, moneyLine: 456, teamId: "24" }
    }]
  };
  const odds = Odds.fromPickcenter(summary, ev);
  assert.equal(odds.spread, "SF -10");
  assert.equal(odds.total, "O/U 50.5");
  assert.deepEqual(odds.moneylines.map((m) => m.text), ["SF -620", "LAC +456"]);
  assert.equal(Odds.displayOdds(ev, odds).spread, "SF -10");
  const withBoard = event("nfl", "pre", [boardOdds], { away: "SF", home: "LAC" });
  assert.equal(Odds.displayOdds(withBoard, odds).spread, "UGA -3.5");
  assert.equal(Odds.wantsSummary(withBoard), false);
  assert.equal(Odds.fromPickcenter(summary, event("nfl", "post", [])), null);
  assert.equal(Odds.fromPickcenter({}, ev), null);
});

test("summary odds are cached per game and are not refetched while fresh", () => {
  const ev = event("nfl", "pre", []);
  const now = 1_000_000;
  assert.equal(Odds.needsSummary(ev, { pending: true, oddsChecked: false }, now), false);
  assert.equal(Odds.needsSummary(ev, { pending: false, oddsChecked: false, at: now }, now), true);
  assert.equal(Odds.needsSummary(ev, { oddsChecked: true, oddsAt: now, oddsError: false }, now), false);
  assert.equal(Odds.needsSummary(ev, { oddsChecked: true, oddsAt: now - Odds.SUMMARY_TTL_PRE_MS - 1 }, now), true);
  const live = event("nba", "in", []);
  assert.equal(Odds.needsSummary(live, { oddsChecked: true, oddsAt: now - 10_000 }, now), false);
  assert.equal(Odds.needsSummary(live, { oddsChecked: true, oddsAt: now - Odds.SUMMARY_TTL_LIVE_MS - 1 }, now), true);
  assert.equal(Odds.needsSummary(ev, { oddsChecked: true, oddsAt: now - 1000, oddsError: true }, now), false);
  assert.equal(Odds.needsSummary(ev, { oddsChecked: true, oddsAt: now - Odds.SUMMARY_TTL_ERROR_MS - 1, oddsError: true }, now), true);
  assert.equal(Odds.needsSummary(event("cfb", "post", []), null, now), false);
  assert.equal(Odds.SUMMARY_GAP_MS, 400);
});

test("malformed odds and HTML in the line do not throw or inject markup", () => {
  assert.equal(Odds.fromScoreboard(null), null);
  assert.equal(Odds.fromScoreboard({ _sport: "cfb", competitions: [{ status: { type: { state: "pre" } }, odds: ["nope"] }] }), null);
  assert.equal(Odds.fromScoreboard({ _sport: "cbb" }), null);
  assert.equal(Odds.fromPickcenter(null, event("nfl", "pre", [])), null);
  const dirty = Odds.fromScoreboard(event("cfb", "pre", [{ details: "<img src=x>", overUnder: 40 }]));
  const html = Odds.renderOddsHtml(dirty, "spot");
  assert.match(html, /&lt;img src=x&gt;/);
  assert.doesNotMatch(html, /<img/);
});
