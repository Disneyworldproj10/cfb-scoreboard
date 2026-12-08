const test = require("node:test");
const assert = require("node:assert/strict");
const Leaders = require("./leaders.js");

async function getJson(url) {
  const res = await fetch(url, { headers: { "User-Agent": "cfb-scoreboard-leaders-test" } });
  if (!res.ok) throw new Error(url + " -> " + res.status);
  return res.json();
}

function stamp(events, sport) {
  return (events || []).map((ev) => Object.assign({}, ev, { _sport: sport }));
}

test("live ESPN scoreboards match the leader rules", { timeout: 40000 }, async () => {
  const [nfl, cfb, nba, cbb] = await Promise.all([
    getJson("https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?limit=40"),
    getJson("https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard?limit=40"),
    getJson("https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?limit=20"),
    getJson("https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?limit=30&groups=50")
  ]);

  const nflEvents = stamp(nfl.events, "nfl");
  const started = nflEvents.filter(Leaders.isLiveOrFinal);
  assert.ok(started.length > 0, "expected a live or final NFL game");
  const withBoard = started.filter((ev) => Leaders.fromScoreboard(ev).length > 0);
  assert.ok(withBoard.length > 0, "expected NFL scoreboard leaders");
  for (const ev of withBoard) {
    const rows = Leaders.fromScoreboard(ev);
    assert.deepEqual(rows.map((r) => r.category), ["passingYards", "rushingYards", "receivingYards"]);
    rows.forEach((r) => {
      assert.equal(r.scope, "game");
      assert.equal(typeof r.headshot, "string");
      assert.match(r.headshot, /^https:\/\//);
      assert.ok(r.name);
      assert.match(r.stat, /\d/);
    });
    const compLeaders = (ev.competitions[0].leaders || []).map((c) => c.name);
    assert.ok(compLeaders.includes("passingYards"));
  }

  const pre = stamp(cfb.events, "cfb").filter((ev) => !Leaders.isLiveOrFinal(ev));
  assert.ok(pre.length > 0, "expected a pregame CFB game");
  const withSeason = pre.filter((ev) => {
    const comp = ev.competitions[0] || {};
    return Array.isArray(comp.leaders) && comp.leaders.some((c) => c && Array.isArray(c.leaders) && c.leaders.length);
  });
  assert.ok(withSeason.length > 0, "pregame CFB should still include season leaders in the payload");
  for (const ev of pre) {
    assert.deepEqual(Leaders.fromScoreboard(ev), []);
    assert.deepEqual(Leaders.displayLeaders(ev, [{ name: "Season", category: "passingYards", stat: "1" }]), []);
  }

  const nbaEvents = stamp(nba.events, "nba").filter(Leaders.isLiveOrFinal);
  assert.ok(nbaEvents.length > 0, "expected an NBA game");
  for (const ev of nbaEvents) {
    assert.ok(!ev.competitions[0].leaders, "NBA scoreboard should not use competitions[].leaders");
    const rows = Leaders.fromScoreboard(ev);
    assert.ok(rows.length >= 3);
    rows.forEach((r) => {
      assert.ok(["points", "rebounds", "assists"].includes(r.category));
      assert.equal(r.scope, "team");
      assert.match(String(r.stat), /^\d+(\.\d+)?$/);
      assert.equal(typeof r.headshot, "string");
    });
    const raw = [];
    (ev.competitions[0].competitors || []).forEach((c) => (c.leaders || []).forEach((cat) => raw.push(cat.name)));
    if (raw.includes("rating")) assert.equal(rows.some((r) => r.category === "rating"), false);
  }

  const cbbEvents = stamp(cbb.events, "cbb").filter(Leaders.isLiveOrFinal);
  assert.ok(cbbEvents.length > 0, "expected a college basketball game");
  const cbbRows = Leaders.fromScoreboard(cbbEvents[0]);
  assert.ok(cbbRows.length >= 3);
  assert.ok(cbbRows.every((r) => ["points", "rebounds", "assists"].includes(r.category)));

  const sample = withBoard[0];
  const summary = await getJson("https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=" + sample.id);
  assert.ok(Array.isArray(summary.leaders) && summary.leaders.length >= 1);
  const block = summary.leaders[0];
  const first = (((block.leaders || [])[0] || {}).leaders || [])[0] || {};
  const hs = (first.athlete || {}).headshot;
  assert.equal(typeof hs, "object");
  assert.match(hs.href || "", /^https:\/\//);
  const parsed = Leaders.fromSummary(summary, sample);
  assert.ok(parsed.length >= 3);
  parsed.forEach((r) => {
    assert.equal(r.scope, "team");
    assert.match(r.headshot, /^https:\/\//);
    assert.ok(["passingYards", "rushingYards", "receivingYards"].includes(r.category));
  });
  const shown = Leaders.displayLeaders(sample, parsed);
  assert.ok(shown.every((r) => r.scope === "game"));
});

test("a college headshot URL can 404, which the page treats as a missing photo", { timeout: 20000 }, async () => {
  const res = await fetch("https://a.espncdn.com/i/headshots/college-football/players/full/1.png", { method: "HEAD" });
  assert.equal(res.status, 404);
});
