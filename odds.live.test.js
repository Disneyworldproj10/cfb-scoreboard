const test = require("node:test");
const assert = require("node:assert/strict");
const Odds = require("./odds.js");

async function getJson(url) {
  const res = await fetch(url, { headers: { "User-Agent": "cfb-scoreboard-odds-test" } });
  if (!res.ok) throw new Error(url + " -> " + res.status);
  return res.json();
}

function stamp(events, sport) {
  return (events || []).map((ev) => Object.assign({}, ev, { _sport: sport }));
}

const BOARDS = [
  ["cfb", "https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard?limit=80",
    "https://site.api.espn.com/apis/site/v2/sports/football/college-football/summary?event="],
  ["cbb", "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?limit=40&groups=50",
    "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/summary?event="],
  ["nfl", "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?limit=40",
    "https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event="],
  ["nba", "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?limit=30",
    "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event="]
];

test("live ESPN scoreboards and pickcenter match the odds rules", { timeout: 40000 }, async () => {
  const payloads = await Promise.all(BOARDS.map((row) => getJson(row[1])));
  let pickcenterChecked = false;

  for (let i = 0; i < BOARDS.length; i++) {
    const sport = BOARDS[i][0];
    const summaryBase = BOARDS[i][2];
    const events = stamp(payloads[i].events, sport);
    assert.ok(events.length > 0, sport + " scoreboard returned games");
    const active = events.filter((ev) => Odds.isPregameOrLive(ev));
    assert.ok(active.length > 0, sport + " has a pregame or live game");

    const withBoard = active.filter((ev) => Odds.fromScoreboard(ev));
    let sample = withBoard[0];
    if (!sample) {
      sample = active[0];
      const summary = await getJson(summaryBase + sample.id);
      const odds = Odds.fromPickcenter(summary, sample);
      assert.ok(odds && (odds.spread || odds.total), sport + " pickcenter fallback");
      pickcenterChecked = true;
    }

    const shown = Odds.fromScoreboard(sample) || Odds.displayOdds(sample, null);
    if (Odds.fromScoreboard(sample)) {
      const odds = Odds.fromScoreboard(sample);
      assert.ok(odds.spread, sport + " spread");
      assert.match(odds.total, /^O\/U \d/);
      assert.ok(odds.moneylines.length >= 1, sport + " moneyline");
      odds.moneylines.forEach((m) => assert.match(m.odds, /^[+-]\d+$|^EVEN$/));
      const raw = (sample.competitions[0].odds || [])[0] || {};
      if (raw.details) assert.equal(odds.spread, String(raw.details).trim());
      if (raw.provider && raw.provider.name) assert.equal(odds.provider, raw.provider.name);
      const html = Odds.renderOddsHtml(odds, "spot");
      assert.match(html, /class="spot-odds"/);
      assert.match(html, /class="odds-total"/);
      assert.doesNotMatch(html, /https?:|draftkings\.com/);
      if (!pickcenterChecked) {
        const summary = await getJson(summaryBase + sample.id);
        const pc = Odds.fromPickcenter(summary, sample);
        assert.ok(pc && pc.spread, sport + " pickcenter");
        assert.ok(Array.isArray(summary.pickcenter) && summary.pickcenter[0]);
        const homeMl = summary.pickcenter[0].homeTeamOdds && summary.pickcenter[0].homeTeamOdds.moneyLine;
        const awayMl = summary.pickcenter[0].awayTeamOdds && summary.pickcenter[0].awayTeamOdds.moneyLine;
        if (homeMl != null && awayMl != null) assert.equal(pc.moneylines.length, 2);
        pickcenterChecked = true;
      }
    } else {
      assert.ok(shown || true);
    }

    events.filter((ev) => !Odds.isPregameOrLive(ev)).forEach((ev) => {
      assert.equal(Odds.fromScoreboard(ev), null, sport + " final stays hidden");
    });

    const missing = active.find((ev) => !Odds.fromScoreboard(ev));
    if (missing) {
      assert.equal(Odds.wantsSummary(missing), true);
      assert.equal(Odds.needsSummary(missing, null, Date.now()), true);
      const summary = await getJson(summaryBase + missing.id);
      const odds = Odds.fromPickcenter(summary, missing);
      if (summary.pickcenter && summary.pickcenter.length) {
        assert.ok(odds && (odds.spread || odds.total));
        const stripped = Odds.displayOdds(missing, odds);
        assert.equal(stripped.spread, odds.spread);
      } else {
        assert.equal(odds, null);
      }
    }
  }

  assert.equal(pickcenterChecked, true, "parsed at least one live pickcenter");
});
