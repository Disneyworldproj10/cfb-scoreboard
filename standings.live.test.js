const test = require("node:test");
const assert = require("node:assert/strict");
const Standings = require("./standings.js");

async function getJson(url) {
  const res = await fetch(url, { headers: { "User-Agent": "cfb-scoreboard-standings-test" } });
  if (!res.ok) throw new Error(url + " -> " + res.status);
  return res.json();
}

test("live ESPN NFL level=3 standings are all eight divisions", { timeout: 30000 }, async () => {
  const data = await getJson(Standings.URLS.nfl);
  const boards = Standings.boardsFromStandings(data, "nfl");
  assert.deepEqual(boards.map((b) => b.name), Standings.NFL_DIVISIONS);
  assert.equal(boards.length, 8);
  boards.forEach((board) => {
    assert.equal(board.teams.length, 4, board.name);
    board.teams.forEach((team) => {
      assert.ok(team.abbrev, board.name);
      assert.match(team.logo, /^https:\/\//, team.abbrev);
      assert.match(team.record, /^\d+-\d+(-\d+)?$/, team.abbrev + " " + team.record);
      assert.match(team.pct, /^\d?\.\d{3}$/, team.abbrev + " " + team.pct);
      assert.ok(team.streak, team.abbrev);
    });
    assert.ok(board.teams[0].pctNum >= board.teams[3].pctNum, board.name);
    const layout = Standings.layoutBoard({ teamCount: board.teams.length, kind: "nfl", width: 1920, height: 900 });
    assert.equal(layout.columns, 1);
    assert.equal(layout.fits, true);
    const html = Standings.renderBoard(board, layout);
    assert.match(html, new RegExp(board.teams[0].abbrev));
    assert.match(html, /GB\/STRK/);
  });
});

test("live ESPN NBA level=3 standings are all six divisions", { timeout: 30000 }, async () => {
  const data = await getJson(Standings.URLS.nba);
  const boards = Standings.boardsFromStandings(data, "nba");
  assert.deepEqual(boards.map((b) => b.name), Standings.NBA_DIVISIONS);
  assert.equal(boards.length, 6);
  boards.forEach((board) => {
    assert.equal(board.teams.length, 5, board.name);
    board.teams.forEach((team) => {
      assert.ok(team.abbrev, board.name);
      assert.match(team.logo, /^https:\/\//);
      assert.match(team.record, /^\d+-\d+$/, team.record);
      assert.match(team.pct, /^\d?\.\d{3}$/);
      assert.match(team.l10, /\d+-\d+/, team.abbrev + " l10 " + team.l10);
    });
    assert.ok(board.teams[0].pctNum >= board.teams[4].pctNum, board.name);
    const layout = Standings.layoutBoard({ teamCount: 5, kind: "nba", width: 390, height: 700 });
    assert.equal(layout.columns, 1);
    assert.ok(layout.stats.indexOf("l10str") >= 0);
    assert.equal(layout.fits, true);
  });
});

test("live NCAA conference standings and AP Top 25", { timeout: 30000 }, async () => {
  const [cfb, cbb, cfbRanks, cbbRanks] = await Promise.all([
    getJson(Standings.URLS.cfb),
    getJson(Standings.URLS.cbb),
    getJson(Standings.URLS.cfbRankings),
    getJson(Standings.URLS.cbbRankings)
  ]);
  const cfbMajors = Standings.boardsFromStandings(cfb, "cfb");
  assert.deepEqual(cfbMajors.map((b) => b.id).sort(), Standings.MAJOR_CONFERENCES.cfb.slice().sort());
  cfbMajors.forEach((board) => {
    assert.ok(board.teams.length >= 10, board.name + " " + board.teams.length);
    assert.match(board.teams[0].record, /^\d+-\d+/);
    const wide = Standings.layoutBoard({ teamCount: board.teams.length, kind: "ncaa", width: 1920, height: 960 });
    const phone = Standings.layoutBoard({ teamCount: board.teams.length, kind: "ncaa", width: 390, height: 760 });
    if (board.teams.length >= 16) {
      assert.equal(wide.columns, 2, board.name);
      assert.equal(phone.columns, 2, board.name);
    }
    assert.equal(wide.fits, true, board.name);
    assert.equal(phone.fits, true, board.name);
  });
  const cbbMajors = Standings.boardsFromStandings(cbb, "cbb");
  assert.deepEqual(cbbMajors.map((b) => b.id).sort(), Standings.MAJOR_CONFERENCES.cbb.slice().sort());

  const cfbAp = Standings.boardFromRankings(cfbRanks, "cfb");
  const cbbAp = Standings.boardFromRankings(cbbRanks, "cbb");
  assert.equal(cfbAp.teams.length, 25);
  assert.equal(cbbAp.teams.length, 25);
  assert.equal(cfbAp.teams[0].rank, 1);
  assert.match(cfbAp.teams[0].record, /^\d+-\d+/);
  assert.match(cfbAp.teams[0].logo, /^https:\/\//);
  const top = Standings.layoutBoard({ teamCount: 25, kind: "rankings", width: 844, height: 320 });
  assert.equal(top.columns, 2);
  assert.equal(top.fits, true);
});
