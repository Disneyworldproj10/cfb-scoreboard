const test = require("node:test");
const assert = require("node:assert/strict");
const WinProb = require("./winprob.js");

test("scoreboard lastPlay probability is home and away fractions", () => {
  const prob = { tiePercentage: 0, homeWinPercentage: 0.059, awayWinPercentage: 0.941 };
  const row = WinProb.fromProbability(prob);
  assert.ok(Math.abs(row.home - 5.9) < 0.01);
  assert.ok(Math.abs(row.away - 94.1) < 0.01);
  assert.equal(WinProb.roundPct(row.home), 6);
  assert.equal(WinProb.roundPct(row.away), 94);
});

test("summary uses the last winprobability point and derives the away share", () => {
  const summary = {
    winprobability: [
      { homeWinPercentage: 0.5, tiePercentage: 0, playId: "1" },
      { homeWinPercentage: 0.8844, tiePercentage: 0, playId: "401874404448" }
    ]
  };
  const row = WinProb.fromSummary(summary);
  assert.ok(Math.abs(row.home - 88.44) < 0.01);
  assert.ok(Math.abs(row.away - 11.56) < 0.02);
  assert.equal(WinProb.fromSummary({ winprobability: [] }), null);
  assert.equal(WinProb.fromSummary({}), null);
});

test("fromEvent reads the scoreboard situation and ignores a missing probability", () => {
  const event = {
    competitions: [{
      situation: { lastPlay: { probability: { homeWinPercentage: 72, awayWinPercentage: 28, tiePercentage: 0 } } }
    }]
  };
  const row = WinProb.fromEvent(event);
  assert.equal(row.home, 72);
  assert.equal(row.away, 28);
  assert.equal(WinProb.fromEvent({ competitions: [{ situation: { lastPlay: { text: "Pass" } } }] }), null);
});

test("trend arrow appears only after a one-point move", () => {
  assert.equal(WinProb.trendDir(null, 72), 0);
  assert.equal(WinProb.trendDir(72.2, 72.4), 0);
  assert.equal(WinProb.trendDir(70, 72), 1);
  assert.equal(WinProb.trendDir(72, 70), -1);
});

test("only the four team sports use win probability", () => {
  ["cfb", "cbb", "nfl", "nba"].forEach((id) => assert.equal(WinProb.applies(id), true));
  ["nascar", "f1", "mlb", ""].forEach((id) => assert.equal(WinProb.applies(id), false));
});
