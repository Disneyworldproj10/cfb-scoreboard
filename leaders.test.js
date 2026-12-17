const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Leaders = require("./leaders.js");

function load(name) {
  return JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "leaders", name), "utf8"));
}

test("NFL live scoreboard leaders are the three game categories with string headshots", () => {
  const ev = load("nfl-live.json");
  assert.equal(Leaders.isLiveOrFinal(ev), true);
  const rows = Leaders.fromScoreboard(ev);
  assert.deepEqual(rows.map((r) => r.category), ["passingYards", "rushingYards", "receivingYards"]);
  assert.equal(rows.length, 3);
  rows.forEach((r) => {
    assert.equal(r.scope, "game");
    assert.ok(r.name);
    assert.ok(r.position);
    assert.match(r.stat, /YDS|REC|CAR|TD|INT/);
    assert.equal(typeof r.headshot, "string");
    assert.match(r.headshot, /^https:\/\/a\.espncdn\.com\/i\/headshots\/nfl\/players\/full\/\d+\.png$/);
    assert.ok(r.teamAbbr);
    assert.ok(r.logo);
  });
  assert.equal(rows[0].label, "PASS");
  assert.equal(rows[1].label, "RUSH");
  assert.equal(rows[2].label, "REC");
});

test("NFL final scoreboard leaders match the live shape", () => {
  const ev = load("nfl-final.json");
  assert.equal(ev.competitions[0].status.type.state, "post");
  const rows = Leaders.fromScoreboard(ev);
  assert.deepEqual(rows.map((r) => r.category), ["passingYards", "rushingYards", "receivingYards"]);
  assert.ok(rows.every((r) => r.headshot.startsWith("https://")));
  const html = Leaders.renderLeadersHtml(rows, "spot");
  assert.match(html, /class="spot-leaders is-game"/);
  assert.match(html, /class="leader-shot-img"/);
  assert.match(html, /referrerpolicy="no-referrer"/);
  assert.match(html, /class="leader-accent"/);
  assert.match(html, /data-fallback-src="/);
  rows.forEach((r) => {
    const title = Leaders.leaderTitle(r.position, r.name);
    assert.match(html, new RegExp(title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  });
  assert.match(html, /data-cat="passingYards"[\s\S]*data-cat="rushingYards"[\s\S]*data-cat="receivingYards"/);
});

test("leader cards put the position in front of the name", () => {
  assert.equal(Leaders.leaderTitle("QB", "D. Dampier"), "QB D. DAMPIER");
  assert.equal(Leaders.leaderTitle("qb", "d. prescott"), "QB D. PRESCOTT");
  assert.equal(Leaders.leaderTitle("", "C. Lamb"), "C. LAMB");
  assert.equal(Leaders.LEADER_CARD_MS, 5000);
  assert.ok(Leaders.LEADER_REVEAL_MS >= 2000 && Leaders.LEADER_REVEAL_MS < Leaders.LEADER_CARD_MS);
});

test("pregame college football hides season leaders even though ESPN sends them", () => {
  const ev = load("cfb-pregame.json");
  assert.equal(ev.competitions[0].status.type.state, "pre");
  const compLeaders = ev.competitions[0].leaders;
  assert.ok(Array.isArray(compLeaders) && compLeaders.length >= 3);
  assert.equal(Leaders.isLiveOrFinal(ev), false);
  assert.deepEqual(Leaders.fromScoreboard(ev), []);
  assert.deepEqual(Leaders.displayLeaders(ev, [{ name: "S. Season", category: "passingYards", stat: "3000 YDS" }]), []);
  const html = Leaders.renderLeadersHtml(Leaders.fromScoreboard(ev), "spot");
  assert.equal(html, "");
});

test("live CFB ignores competitor leaders when the game has no competition leaders", () => {
  const ev = load("cfb-competitor-only.json");
  assert.equal(ev.competitions[0].status.type.state, "in");
  assert.ok(ev.competitions[0].competitors[0].leaders.length);
  assert.deepEqual(Leaders.fromScoreboard(ev), []);
});

test("NBA final uses per-team points, rebounds, and assists and skips rating", () => {
  const ev = load("nba-final.json");
  assert.equal(ev.competitions[0].leaders, null);
  const rows = Leaders.fromScoreboard(ev);
  assert.ok(rows.length >= 4);
  assert.ok(rows.length <= 6);
  const cats = new Set(rows.map((r) => r.category));
  assert.ok(cats.has("points") && cats.has("rebounds") && cats.has("assists"));
  assert.equal(cats.has("rating"), false);
  rows.forEach((r) => {
    assert.equal(r.scope, "team");
    assert.match(r.stat, /^\d+(\.\d+)?$/);
    assert.match(r.headshot, /^https:\/\//);
    assert.ok(r.teamAbbr);
    assert.ok(r.position);
  });
  const away = ev.competitions[0].competitors.find((c) => c.homeAway === "away").team.abbreviation;
  assert.equal(rows[0].teamAbbr, away);
  assert.deepEqual(rows.filter((r) => r.teamAbbr === away).map((r) => r.category), ["points", "rebounds", "assists"]);
  const html = Leaders.renderLeadersHtml(rows, "spot");
  assert.match(html, /is-teams/);
  assert.doesNotMatch(html, /rating/i);
  assert.match(html, /leader-cat">PTS</);
  assert.match(html, /leader-cat">REB</);
  assert.match(html, /leader-cat">AST</);
});

test("college basketball live games use the same per-team shape as the NBA", () => {
  const ev = load("cbb-live.json");
  assert.equal(ev.competitions[0].status.type.state, "in");
  const rows = Leaders.fromScoreboard(ev);
  assert.ok(rows.length >= 3);
  assert.ok(rows.every((r) => ["points", "rebounds", "assists"].includes(r.category)));
  assert.equal(rows.some((r) => r.category === "rating"), false);
  const rawNames = [];
  ev.competitions[0].competitors.forEach((c) => {
    (c.leaders || []).forEach((cat) => rawNames.push(cat.name));
  });
  assert.ok(rawNames.includes("rating"));
});

test("missing and odd headshots fall back to the team logo without breaking", () => {
  const ev = load("missing-headshot.json");
  const rows = Leaders.fromScoreboard(ev);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].headshot, "");
  assert.equal(rows[1].headshot, "");
  assert.match(rows[2].headshot, /\/1\.png$/);
  rows.forEach((r) => assert.ok(r.logo, "team logo present for fallback"));

  const cleared = Leaders.renderLeadersHtml([rows[0]], "spot");
  assert.match(cleared, /class="leader-shot is-logo-only"/);
  assert.match(cleared, /class="leader-shot-img is-logo"/);
  assert.match(cleared, new RegExp("src=\"" + rows[0].logo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\""));
  assert.doesNotMatch(cleared, /data-fallback-src/);

  const broken = Leaders.renderLeadersHtml([rows[2]], "card");
  assert.match(broken, /class="card-leaders is-game"/);
  assert.match(broken, /data-headshot-path="\/i\/headshots\/nfl\/players\/full\/1\.png"/);
  assert.match(broken, /src="https:\/\/a\.espncdn\.com\/combiner\/i\?img=%2Fi%2Fheadshots%2Fnfl%2Fplayers%2Ffull%2F1\.png&amp;w=\d+&amp;h=\d+"/);
  assert.match(broken, new RegExp("data-fallback-src=\"" + rows[2].logo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\""));

  const neither = Leaders.renderLeadersHtml([{
    scope: "game", category: "passingYards", label: "PASS", name: "A. Nobody",
    position: "QB", stat: "1 YDS", headshot: "", logo: "", teamAbbr: "ZZ"
  }], "spot");
  assert.match(neither, /show-initials/);
  assert.match(neither, /leader-initials[^>]*>AN</);
  assert.doesNotMatch(neither, /<img/);
});

test("summary leaders read headshot objects and stay in away-then-home order", () => {
  const fx = load("nfl-summary.json");
  const ev = fx.event;
  assert.equal(ev.competitions[0].status.type.state, "post");
  const rawHs = fx.summary.leaders[0].leaders[0].leaders[0].athlete.headshot;
  assert.equal(typeof rawHs, "object");
  assert.ok(rawHs.href);
  const rows = Leaders.fromSummary(fx.summary, ev);
  assert.ok(rows.length >= 6);
  assert.ok(rows.every((r) => r.scope === "team"));
  assert.deepEqual([...new Set(rows.map((r) => r.category))].sort(), ["passingYards", "receivingYards", "rushingYards"]);
  rows.forEach((r) => {
    assert.match(r.headshot, /^https:\/\/a\.espncdn\.com\/i\/headshots\/nfl\/players\/full\/.+\.png$/);
    assert.equal(typeof r.headshot, "string");
  });
  const away = ev.competitions[0].competitors.find((c) => c.homeAway === "away").team.abbreviation;
  const home = ev.competitions[0].competitors.find((c) => c.homeAway === "home").team.abbreviation;
  assert.notEqual(fx.summary.leaders[0].team.abbreviation, away);
  assert.equal(rows[0].teamAbbr, away);
  const awayRows = rows.filter((r) => r.teamAbbr === away);
  const homeRows = rows.filter((r) => r.teamAbbr === home);
  assert.deepEqual(awayRows.map((r) => r.category), ["passingYards", "rushingYards", "receivingYards"]);
  assert.deepEqual(homeRows.map((r) => r.category), ["passingYards", "rushingYards", "receivingYards"]);
  assert.ok(rows.findIndex((r) => r.teamAbbr === away) < rows.findIndex((r) => r.teamAbbr === home));

  const pre = JSON.parse(JSON.stringify(ev));
  pre.competitions[0].status.type.state = "pre";
  pre.competitions[0].status.type.completed = false;
  assert.deepEqual(Leaders.fromSummary(fx.summary, pre), []);
  assert.ok(Leaders.fromScoreboard(ev).length > 0);
  assert.equal(Leaders.displayLeaders(ev, rows).length, Leaders.fromScoreboard(ev).length);
  assert.ok(Leaders.displayLeaders(ev, rows).every((r) => r.scope === "game"));
});

test("malformed and oddly shaped leader payloads do not throw", () => {
  assert.deepEqual(Leaders.fromScoreboard(null), []);
  assert.deepEqual(Leaders.fromScoreboard(undefined), []);
  assert.deepEqual(Leaders.fromScoreboard({}), []);
  assert.deepEqual(Leaders.fromScoreboard(load("malformed.json")), []);
  assert.deepEqual(Leaders.fromSummary(null, null), []);
  assert.deepEqual(Leaders.fromSummary({ leaders: "nope" }, null), []);
  assert.deepEqual(Leaders.fromSummary({ leaders: [{ team: null, leaders: null }, null, 4] }, {
    _sport: "nfl",
    competitions: [{ status: { type: { state: "post", completed: true } }, competitors: [] }]
  }), []);

  const odd = {
    _sport: "nba",
    competitions: [{
      status: { type: { state: "in" } },
      competitors: [{
        homeAway: "away",
        team: { id: "2", abbreviation: "BOS", logo: "https://example.com/bos.png", color: "007A33" },
        leaders: [
          { name: "rating", leaders: [{ displayValue: "99 PTS", athlete: { shortName: "Skip Me", headshot: "https://example.com/no.png" } }] },
          { name: "points", leaders: [null, { athlete: {} }, {
            displayValue: 31,
            athlete: {
              shortName: "J. Tatum",
              position: { abbreviation: "F" },
              headshot: { href: " https://example.com/tatum.png ", alt: "Jayson Tatum" }
            }
          }] },
          { name: "rebounds", leaders: [{ value: 12, athlete: { displayName: "A. Horford", position: "C", headshot: ["", { url: "https://example.com/al.png" }] } }] },
          { name: "assists", leaders: [{ displayValue: "   ", value: 8, athlete: { fullName: "Jrue Holiday", headshot: 12 } }] },
          { name: "steals", leaders: [{ displayValue: "4", athlete: { shortName: "Nope" } }] }
        ]
      }]
    }]
  };
  const rows = Leaders.fromScoreboard(odd);
  assert.deepEqual(rows.map((r) => r.category), ["points", "rebounds", "assists"]);
  assert.equal(rows[0].stat, "31");
  assert.equal(rows[0].headshot, "https://example.com/tatum.png");
  assert.equal(rows[1].headshot, "https://example.com/al.png");
  assert.equal(rows[1].stat, "12");
  assert.equal(rows[2].stat, "8");
  assert.equal(rows[2].headshot, "");
  assert.equal(rows[2].name, "Jrue Holiday");
  const html = Leaders.renderLeadersHtml(rows, "spot");
  assert.match(html, /J\. TATUM/);
  assert.doesNotMatch(html, /Skip Me|Nope|steals|rating/i);
});

test("rendered leader text is escaped", () => {
  const html = Leaders.renderLeadersHtml([{
    scope: "game",
    category: "passingYards",
    label: "PASS",
    name: "<img src=x onerror=alert(1)>",
    position: "QB\"><",
    stat: "1 < 2 & 3",
    headshot: "https://example.com/a.png",
    logo: "https://example.com/logo.png",
    teamAbbr: "KC",
    accent: "red;background:url(https://evil)",
    color: "not-a-color"
  }], "spot");
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html, /1 &lt; 2 &amp; 3/);
  assert.doesNotMatch(html, /style="[^"]*evil/);
  assert.match(html, /style="--leader-accent:#ffb000;--leader-wash:#ffb000"/);
  assert.match(html, /referrerpolicy="no-referrer"/);
  assert.match(html, /data-fallback-src="https:\/\/example.com\/logo.png"/);
});

test("headshot combiner requests the full file at display size times pixel density", () => {
  const thumb = "https://a.espncdn.com/i/headshots/nfl/players/thumbnail/99.png?w=80&h=80";
  assert.equal(Leaders.canonicalHeadshotPath(thumb), "/i/headshots/nfl/players/full/99.png");
  const url = Leaders.combinerHeadshot(thumb, 150, 180, 3);
  assert.match(url, /^https:\/\/a\.espncdn\.com\/combiner\/i\?img=%2Fi%2Fheadshots%2Fnfl%2Fplayers%2Ffull%2F99\.png&w=\d+&h=\d+$/);
  const w = Number(url.match(/w=(\d+)/)[1]);
  const h = Number(url.match(/h=(\d+)/)[1]);
  assert.ok(w >= 150 * 3 - 32 && w <= 150 * 3 + 32);
  assert.ok(h >= 180 * 3 - 32 && h <= 180 * 3 + 32);
});

test("summary fetch is throttled so a poll does not refetch every game", () => {
  const now = 1_000_000;
  assert.equal(Leaders.shouldFetchSummary(null, now, "final"), true);
  assert.equal(Leaders.shouldFetchSummary({ pending: true, at: now }, now, "live"), false);
  const cached = { pending: false, at: now, leaders: [], error: false };
  assert.equal(Leaders.shouldFetchSummary(cached, now + 10000, "final"), false);
  assert.equal(Leaders.shouldFetchSummary(cached, now + 10000, "live"), false);
  assert.equal(Leaders.shouldFetchSummary(cached, now + Leaders.SUMMARY_TTL_LIVE_MS + 1, "live"), true);
  assert.equal(Leaders.shouldFetchSummary(cached, now + Leaders.SUMMARY_TTL_LIVE_MS + 1, "final"), false);
  const failed = { pending: false, at: now, leaders: [], error: true };
  assert.equal(Leaders.shouldFetchSummary(failed, now + 5000, "live"), false);
  assert.equal(Leaders.shouldFetchSummary(failed, now + Leaders.SUMMARY_TTL_ERROR_MS + 1, "final"), true);
  assert.equal(Leaders.summaryDelay(0, now, Leaders.SUMMARY_GAP_MS), 0);
  assert.equal(Leaders.summaryDelay(now, now + 100, Leaders.SUMMARY_GAP_MS), 300);
  assert.equal(Leaders.summaryDelay(now, now + 500, Leaders.SUMMARY_GAP_MS), 0);
  assert.equal(Leaders.sportUsesSummary("cfb"), true);
  assert.equal(Leaders.sportUsesSummary("nfl"), true);
  assert.equal(Leaders.sportUsesSummary("cbb"), true);
  assert.equal(Leaders.sportUsesSummary("nba"), true);
  assert.equal(Leaders.sportUsesSummary("mlb"), false);
  assert.equal(Leaders.SUMMARY_GAP_MS >= 250, true);
});
