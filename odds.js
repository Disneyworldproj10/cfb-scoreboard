/* Game odds from ESPN's free scoreboard odds, with a summary pickcenter fallback.
   Team sports only (CFB, CBB, NFL, NBA). Pregame and live. Hidden once a game is final.
   Scoreboard: competitions[].odds[0] (details, overUnder, moneyline, pointSpread, total).
   Summary: pickcenter[0] (details, overUnder, homeTeamOdds.moneyLine, awayTeamOdds.moneyLine). */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.GameOdds = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var ODDS_SPORTS = { cfb: true, cbb: true, nfl: true, nba: true };
  var SUMMARY_TTL_PRE_MS = 5 * 60 * 1000;
  var SUMMARY_TTL_LIVE_MS = 90 * 1000;
  var SUMMARY_TTL_ERROR_MS = 45000;
  var SUMMARY_GAP_MS = 400;

  function sportOf(event) {
    return event && event._sport ? String(event._sport) : "";
  }

  function competitionOf(event) {
    var comps = event && event.competitions;
    if (!Array.isArray(comps) || !comps.length || !comps[0] || typeof comps[0] !== "object") return {};
    return comps[0];
  }

  function statusType(event) {
    var comp = competitionOf(event);
    var status = comp.status || (event && event.status) || {};
    return status.type || {};
  }

  function stateOf(event) {
    return String(statusType(event).state || "");
  }

  function sportUsesOdds(sport) {
    return !!ODDS_SPORTS[String(sport || "")];
  }

  function isPregameOrLive(event) {
    var state = stateOf(event);
    return state === "pre" || state === "in";
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function competitorsOf(event) {
    var list = competitionOf(event).competitors;
    if (!Array.isArray(list)) return [];
    return list.filter(function (c) { return c && typeof c === "object"; }).slice().sort(function (a, b) {
      if (a.homeAway === "away") return -1;
      if (b.homeAway === "away") return 1;
      return (Number(a.order) || 0) - (Number(b.order) || 0);
    });
  }

  function abbrOf(team) {
    if (!team || typeof team !== "object") return "";
    return String(team.abbreviation || team.abbrev || "").trim().toUpperCase();
  }

  function sideAbbrs(event, raw) {
    var out = { away: "", home: "" };
    var ids = {};
    competitorsOf(event).forEach(function (c) {
      var side = c.homeAway === "home" || c.homeAway === "away" ? c.homeAway : "";
      var ab = abbrOf(c.team);
      if (side && ab && !out[side]) out[side] = ab;
      var cid = c.id != null ? String(c.id) : "";
      var tid = c.team && c.team.id != null ? String(c.team.id) : "";
      if (ab && cid) ids[cid] = ab;
      if (ab && tid) ids[tid] = ab;
    });
    ["away", "home"].forEach(function (side) {
      if (out[side]) return;
      var teamOdds = raw && raw[side + "TeamOdds"];
      var fromTeam = abbrOf(teamOdds && teamOdds.team);
      if (fromTeam) { out[side] = fromTeam; return; }
      var tid = teamOdds && (teamOdds.teamId || (teamOdds.team && teamOdds.team.id));
      if (tid != null && ids[String(tid)]) out[side] = ids[String(tid)];
    });
    return out;
  }

  function cleanOddsToken(v) {
    if (v == null || v === "") return "";
    if (typeof v === "number" && Number.isFinite(v)) {
      if (v === 0) return "EVEN";
      var rounded = Math.abs(v - Math.round(v)) < 0.001 ? Math.round(v) : v;
      var text = String(Math.abs(rounded));
      return rounded > 0 ? "+" + text : "-" + text;
    }
    var s = String(v).trim();
    if (!s) return "";
    if (/^(off|n\/a|na|--|-)$/i.test(s)) return "";
    if (/^even$/i.test(s)) return "EVEN";
    if (/^pk$/i.test(s)) return "PK";
    if (/^[+-]\d+(\.\d+)?$/.test(s)) return s;
    if (/^\d+(\.\d+)?$/.test(s)) return "+" + s;
    return s;
  }

  function oddsFromNode(node) {
    if (!node || typeof node !== "object") return "";
    var close = node.close;
    var open = node.open;
    var closed = close && (close.odds != null && String(close.odds).trim() ? close.odds : close.line);
    if (closed != null && String(closed).trim()) return cleanOddsToken(closed);
    var opened = open && (open.odds != null && String(open.odds).trim() ? open.odds : open.line);
    if (opened != null && String(opened).trim()) return cleanOddsToken(opened);
    return "";
  }

  function lineFromNode(node) {
    if (!node || typeof node !== "object") return "";
    var close = node.close && node.close.line;
    var open = node.open && node.open.line;
    if (close != null && String(close).trim()) return String(close).trim();
    if (open != null && String(open).trim()) return String(open).trim();
    return "";
  }

  function formatTotalNumber(n) {
    if (typeof n === "string" && n.trim()) n = Number(n);
    if (typeof n !== "number" || !Number.isFinite(n)) return "";
    var rounded = Math.round(n * 10) / 10;
    if (Math.abs(rounded - Math.round(rounded)) < 0.001) return String(Math.round(rounded));
    return String(rounded);
  }

  function totalText(raw) {
    if (!raw || typeof raw !== "object") return "";
    var ou = raw.overUnder;
    if (typeof ou === "string" && /^off$/i.test(ou.trim())) ou = null;
    if (typeof ou === "number" || (typeof ou === "string" && ou.trim())) {
      var num = formatTotalNumber(ou);
      if (num) return "O/U " + num;
      var text = String(ou).trim();
      if (/^o\/u\b/i.test(text)) return text.replace(/^o\/u/i, "O/U");
      return text;
    }
    var total = raw.total;
    if (typeof total === "number" || (typeof total === "string" && String(total).trim() && !isNaN(Number(total)))) {
      var asNum = formatTotalNumber(total);
      if (asNum) return "O/U " + asNum;
    }
    if (total && typeof total === "object") {
      var over = total.over || total.overClose || null;
      var line = lineFromNode(over);
      if (!line && total.close && total.close.line) line = String(total.close.line).trim();
      if (line) {
        var stripped = line.replace(/^[ou]/i, "").trim();
        if (stripped) return "O/U " + stripped;
      }
    }
    return "";
  }

  function spreadText(raw, abbrs) {
    if (!raw || typeof raw !== "object") return "";
    var details = typeof raw.details === "string" ? raw.details.replace(/\s+/g, " ").trim() : "";
    if (details && !/^off$/i.test(details)) return details;
    var ps = raw.pointSpread;
    if (ps && typeof ps === "object") {
      var away = lineFromNode(ps.away);
      var home = lineFromNode(ps.home);
      var line = "";
      var abbr = "";
      if (away.charAt(0) === "-") { line = away; abbr = abbrs.away; }
      else if (home.charAt(0) === "-") { line = home; abbr = abbrs.home; }
      else if (away) { line = away; abbr = abbrs.away; }
      else if (home) { line = home; abbr = abbrs.home; }
      if (line) return abbr ? (abbr + " " + line) : line;
    }
    var fav = "";
    if (raw.awayTeamOdds && raw.awayTeamOdds.favorite) fav = abbrs.away;
    else if (raw.homeTeamOdds && raw.homeTeamOdds.favorite) fav = abbrs.home;
    if (raw.spread === 0 || raw.spread === "0") return fav ? fav + " PK" : "PK";
    var n = Number(raw.spread);
    if (fav && Number.isFinite(n) && n !== 0) {
      var abs = formatTotalNumber(Math.abs(n));
      if (abs) return fav + " -" + abs;
    }
    return "";
  }

  function moneylineText(raw, abbrs) {
    var ml = raw && raw.moneyline;
    var away = ml ? oddsFromNode(ml.away) : "";
    var home = ml ? oddsFromNode(ml.home) : "";
    if (!away && raw && raw.awayTeamOdds && raw.awayTeamOdds.moneyLine != null) away = cleanOddsToken(raw.awayTeamOdds.moneyLine);
    if (!home && raw && raw.homeTeamOdds && raw.homeTeamOdds.moneyLine != null) home = cleanOddsToken(raw.homeTeamOdds.moneyLine);
    var rows = [];
    if (away) rows.push({ side: "away", abbr: abbrs.away || "", odds: away, text: (abbrs.away ? abbrs.away + " " : "") + away });
    if (home) rows.push({ side: "home", abbr: abbrs.home || "", odds: home, text: (abbrs.home ? abbrs.home + " " : "") + home });
    return rows;
  }

  function providerName(raw) {
    var p = raw && raw.provider;
    if (!p || typeof p !== "object") return "";
    return String(p.name || p.displayName || "").trim();
  }

  function parseRaw(raw, event) {
    if (!raw || typeof raw !== "object") return null;
    var abbrs = sideAbbrs(event, raw);
    var spread = spreadText(raw, abbrs);
    var total = totalText(raw);
    var moneylines = moneylineText(raw, abbrs);
    if (!spread && !total && !moneylines.length) return null;
    return {
      spread: spread,
      total: total,
      moneylines: moneylines,
      provider: providerName(raw)
    };
  }

  function fromScoreboard(event) {
    try {
      if (!event || !sportUsesOdds(sportOf(event)) || !isPregameOrLive(event)) return null;
      var odds = competitionOf(event).odds;
      if (!Array.isArray(odds) || !odds.length) return null;
      return parseRaw(odds[0], event);
    } catch (e) {
      return null;
    }
  }

  function fromPickcenter(summary, event) {
    try {
      if (!event || !sportUsesOdds(sportOf(event)) || !isPregameOrLive(event)) return null;
      if (!summary || typeof summary !== "object" || !Array.isArray(summary.pickcenter) || !summary.pickcenter.length) return null;
      return parseRaw(summary.pickcenter[0], event);
    } catch (e) {
      return null;
    }
  }

  function displayOdds(event, cached) {
    try {
      var board = fromScoreboard(event);
      if (board) return board;
      if (!event || !sportUsesOdds(sportOf(event)) || !isPregameOrLive(event)) return null;
      if (!cached || typeof cached !== "object") return null;
      if (!cached.spread && !cached.total && !(Array.isArray(cached.moneylines) && cached.moneylines.length)) return null;
      return cached;
    } catch (e) {
      return null;
    }
  }

  function wantsSummary(event) {
    try {
      if (!event || !sportUsesOdds(sportOf(event)) || !isPregameOrLive(event)) return false;
      return !fromScoreboard(event);
    } catch (e) {
      return false;
    }
  }

  function needsSummary(event, entry, now) {
    try {
      if (!wantsSummary(event)) return false;
      if (!entry) return true;
      if (entry.pending) return false;
      if (!entry.oddsChecked) return true;
      var at = Number(entry.oddsAt) || 0;
      if (!at) return true;
      var age = Number(now) - at;
      if (entry.oddsError) return age > SUMMARY_TTL_ERROR_MS;
      var ttl = stateOf(event) === "in" ? SUMMARY_TTL_LIVE_MS : SUMMARY_TTL_PRE_MS;
      return age > ttl;
    } catch (e) {
      return false;
    }
  }

  function signature(odds) {
    if (!odds) return "";
    var mls = (Array.isArray(odds.moneylines) ? odds.moneylines : []).map(function (m) {
      return m && m.text ? m.text : "";
    }).join("/");
    return [odds.spread || "", odds.total || "", mls, odds.provider || ""].join("|");
  }

  function labelOf(odds) {
    var parts = [];
    if (odds.spread) parts.push(odds.spread);
    if (odds.total) parts.push(odds.total);
    (odds.moneylines || []).forEach(function (m) { if (m && m.text) parts.push(m.text); });
    if (odds.provider) parts.push(odds.provider);
    return parts.join(", ");
  }

  function renderOddsHtml(odds, variant) {
    if (!odds) return "";
    var spread = odds.spread || "";
    var total = odds.total || "";
    var mls = Array.isArray(odds.moneylines) ? odds.moneylines.filter(function (m) { return m && m.text; }) : [];
    if (!spread && !total && !mls.length) return "";
    var cls = variant === "card" ? "card-odds" : "spot-odds";
    var bits = [];
    if (spread) bits.push("<span class=\"odds-spread\" aria-hidden=\"true\">" + escapeHtml(spread) + "</span>");
    if (total) bits.push("<span class=\"odds-total\" aria-hidden=\"true\">" + escapeHtml(total) + "</span>");
    mls.forEach(function (m) {
      bits.push("<span class=\"odds-ml\" data-side=\"" + escapeHtml(m.side || "") + "\" aria-hidden=\"true\">" + escapeHtml(m.text) + "</span>");
    });
    var label = labelOf(odds);
    return "<section class=\"" + cls + "\" data-sig=\"" + escapeHtml(signature(odds)) + "\" aria-label=\"" + escapeHtml(label) + "\" title=\"" + escapeHtml(label) + "\">" +
      bits.join("") + "</section>";
  }

  return {
    SUMMARY_TTL_PRE_MS: SUMMARY_TTL_PRE_MS,
    SUMMARY_TTL_LIVE_MS: SUMMARY_TTL_LIVE_MS,
    SUMMARY_TTL_ERROR_MS: SUMMARY_TTL_ERROR_MS,
    SUMMARY_GAP_MS: SUMMARY_GAP_MS,
    sportUsesOdds: sportUsesOdds,
    isPregameOrLive: isPregameOrLive,
    fromScoreboard: fromScoreboard,
    fromPickcenter: fromPickcenter,
    displayOdds: displayOdds,
    wantsSummary: wantsSummary,
    needsSummary: needsSummary,
    signature: signature,
    renderOddsHtml: renderOddsHtml,
    escapeHtml: escapeHtml
  };
});
