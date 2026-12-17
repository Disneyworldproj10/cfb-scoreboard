/* Live win probability from ESPN.
   Scoreboard: competitions[].situation.lastPlay.probability
     { homeWinPercentage, awayWinPercentage, tiePercentage }
   Summary fallback: winprobability[] last point { homeWinPercentage, playId }.
   Values are fractions (0.72) or already percents (72). */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.WinProb = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var TEAM_SPORTS = { cfb: 1, cbb: 1, nfl: 1, nba: 1 };

  function applies(sport) {
    return !!TEAM_SPORTS[String(sport || "")];
  }

  function asPercent(value) {
    var n = Number(value);
    if (!isFinite(n)) return null;
    var pct = Math.abs(n) <= 1 ? n * 100 : n;
    if (pct < 0) pct = 0;
    if (pct > 100) pct = 100;
    return pct;
  }

  function fromProbability(prob) {
    if (!prob || typeof prob !== "object") return null;
    var home = asPercent(prob.homeWinPercentage);
    if (home == null) return null;
    var tie = asPercent(prob.tiePercentage);
    if (tie == null) tie = 0;
    var away = asPercent(prob.awayWinPercentage);
    if (away == null) away = Math.max(0, Math.min(100, 100 - home - tie));
    return { home: home, away: away, tie: tie };
  }

  function fromSummary(data) {
    var list = data && data.winprobability;
    if (!Array.isArray(list) || !list.length) return null;
    return fromProbability(list[list.length - 1]);
  }

  function fromEvent(event) {
    try {
      var comp = event && event.competitions && event.competitions[0];
      var last = comp && comp.situation && comp.situation.lastPlay;
      return fromProbability(last && last.probability);
    } catch (e) {
      return null;
    }
  }

  function roundPct(n) {
    if (n == null || n === "") return null;
    var x = Number(n);
    if (!isFinite(x)) return null;
    return Math.round(x);
  }

  function trendDir(prev, next) {
    var a = roundPct(prev);
    var b = roundPct(next);
    if (a == null || b == null) return 0;
    var d = b - a;
    if (Math.abs(d) < 1) return 0;
    return d > 0 ? 1 : -1;
  }

  return {
    applies: applies,
    asPercent: asPercent,
    fromProbability: fromProbability,
    fromSummary: fromSummary,
    fromEvent: fromEvent,
    roundPct: roundPct,
    trendDir: trendDir
  };
});
