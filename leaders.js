/* Stat leaders from ESPN site scoreboard / summary payloads.
   Pregame leaders are season totals, so only live and final games produce rows.
   Football (CFB, NFL) uses competitions[].leaders (one game leader per category).
   Basketball (CBB, NBA) uses competitors[].leaders and skips rating.
   The summary endpoint is a fallback: leaders[] of {team, leaders}, headshot {href, alt}. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.StatLeaders = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var FOOTBALL_CATS = ["passingYards", "rushingYards", "receivingYards"];
  var BASKET_CATS = ["points", "rebounds", "assists"];
  var CAT_LABEL = {
    passingYards: "PASS",
    rushingYards: "RUSH",
    receivingYards: "REC",
    points: "PTS",
    rebounds: "REB",
    assists: "AST"
  };
  var SUMMARY_GAP_MS = 400;
  var SUMMARY_TTL_LIVE_MS = 90000;
  var SUMMARY_TTL_FINAL_MS = 6 * 60 * 60 * 1000;
  var SUMMARY_TTL_ERROR_MS = 30000;
  var LEADER_CARD_MS = 5000;
  var LEADER_REVEAL_MS = 2800;

  function sportOf(event) {
    return (event && event._sport) ? String(event._sport) : "";
  }

  function competitionOf(event) {
    var comps = event && event.competitions;
    if (!Array.isArray(comps) || !comps.length || !comps[0] || typeof comps[0] !== "object") return {};
    return comps[0];
  }

  function isLiveOrFinal(event) {
    try {
      var comp = competitionOf(event);
      var status = comp.status || (event && event.status) || {};
      var type = status.type || {};
      var state = type.state || "";
      if (state === "pre" || state === "") return false;
      if (state === "in" || state === "post") return true;
      if (type.completed === true && state !== "pre") return true;
      return false;
    } catch (e) {
      return false;
    }
  }

  function sportUsesSummary(sport) {
    return sport === "cfb" || sport === "nfl" || sport === "cbb" || sport === "nba";
  }

  function shouldFetchSummary(entry, now, bucket) {
    if (!entry) return true;
    if (entry.pending) return false;
    var at = Number(entry.at) || 0;
    if (!at) return true;
    var age = Number(now) - at;
    if (entry.error) return age > SUMMARY_TTL_ERROR_MS;
    var ttl = bucket === "live" ? SUMMARY_TTL_LIVE_MS : SUMMARY_TTL_FINAL_MS;
    return age > ttl;
  }

  function summaryDelay(lastDone, now, gapMs) {
    var gap = Number(gapMs);
    if (!Number.isFinite(gap)) gap = SUMMARY_GAP_MS;
    if (!lastDone) return 0;
    return Math.max(0, gap - (Number(now) - Number(lastDone)));
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeHex(v) {
    var s = String(v || "").trim();
    var m6 = s.match(/^#?([0-9a-fA-F]{6})$/);
    if (m6) return "#" + m6[1].toLowerCase();
    var m3 = s.match(/^#?([0-9a-fA-F]{3})$/);
    if (m3) {
      return "#" + m3[1].split("").map(function (c) { return c + c; }).join("").toLowerCase();
    }
    return "";
  }

  function headshotUrl(athlete) {
    if (!athlete || typeof athlete !== "object") return "";
    return headshotValue(athlete.headshot);
  }

  // ESPN scoreboard headshots are /i/headshots/.../players/full/. Thumbnails and
  // ?w= query strings are rewritten to that full file, then sized with combiner.
  function canonicalHeadshotPath(url) {
    var s = String(url || "").trim();
    var m = s.match(/\/i\/headshots\/[a-z0-9-]+\/players\/[^/?#]+\/\d+\.(?:png|jpg|jpeg)/i);
    if (!m) return "";
    return m[0].replace(/\/players\/(?!full\/)[^/]+\//i, "/players/full/");
  }

  function combinerHeadshot(url, cssW, cssH, dpr) {
    var path = canonicalHeadshotPath(url);
    if (!path) return String(url || "").trim();
    var scale = Number(dpr);
    if (!isFinite(scale) || scale < 1) scale = 1;
    if (scale > 3) scale = 3;
    var w = Math.ceil((Number(cssW) > 0 ? Number(cssW) : 240) * scale);
    var h = Math.ceil((Number(cssH) > 0 ? Number(cssH) : 320) * scale);
    w = Math.max(160, Math.min(1400, Math.round(w / 32) * 32));
    h = Math.max(160, Math.min(1600, Math.round(h / 32) * 32));
    // The combiner rejects very wide or very tall boxes.
    if (w / h < 0.75) w = Math.max(160, Math.round((h * 0.75) / 32) * 32);
    if (w / h > 2.5) h = Math.max(160, Math.round((w / 2.5) / 32) * 32);
    return "https://a.espncdn.com/combiner/i?img=" + encodeURIComponent(path) + "&w=" + w + "&h=" + h;
  }

  function headshotValue(hs) {
    if (typeof hs === "string") return hs.trim();
    if (Array.isArray(hs)) {
      for (var i = 0; i < hs.length; i++) {
        var u = headshotValue(hs[i]);
        if (u) return u;
      }
      return "";
    }
    if (hs && typeof hs === "object") {
      var href = hs.href || hs.url || hs.src || "";
      return typeof href === "string" ? href.trim() : "";
    }
    return "";
  }

  function athleteName(athlete) {
    if (!athlete || typeof athlete !== "object") return "";
    var n = athlete.shortName || athlete.displayName || athlete.fullName || "";
    return String(n).trim();
  }

  function positionAbbr(athlete) {
    if (!athlete || typeof athlete !== "object") return "";
    var p = athlete.position;
    if (!p) return "";
    if (typeof p === "string") return p.trim();
    return String(p.abbreviation || p.abbrev || "").trim();
  }

  function rawStat(item) {
    if (!item || typeof item !== "object") return "";
    var dv = item.displayValue;
    if (typeof dv === "string" && dv.trim()) return dv.trim();
    if (typeof dv === "number" && Number.isFinite(dv)) return String(dv);
    var v = item.value;
    if (typeof v === "number" && Number.isFinite(v)) return String(v);
    return "";
  }

  function pickLeader(cat) {
    var list = cat && Array.isArray(cat.leaders) ? cat.leaders : [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item || typeof item !== "object") continue;
      var name = athleteName(item.athlete);
      if (!name) continue;
      return { item: item, name: name, stat: rawStat(item) };
    }
    return null;
  }

  function catsHave(list, allowed) {
    if (!Array.isArray(list)) return false;
    for (var i = 0; i < list.length; i++) {
      var cat = list[i];
      if (!cat || typeof cat !== "object") continue;
      if (allowed.indexOf(cat.name) >= 0 && pickLeader(cat)) return true;
    }
    return false;
  }

  function idOf(obj) {
    if (!obj || typeof obj !== "object" || obj.id == null || obj.id === "") return "";
    return String(obj.id);
  }

  function asTeam(team, sport) {
    if (!team || typeof team !== "object") return null;
    var id = idOf(team);
    var logos = [];
    if (Array.isArray(team.logos)) {
      for (var i = 0; i < team.logos.length && logos.length < 4; i++) {
        var l = team.logos[i];
        if (!l || typeof l !== "object") continue;
        var href = typeof l.href === "string" ? l.href : (typeof l.url === "string" ? l.url : "");
        if (!href) continue;
        logos.push({ href: href, rel: l.rel });
      }
    }
    var logo = typeof team.logo === "string" ? team.logo : "";
    var logoDark = typeof team.logoDark === "string" ? team.logoDark : "";
    if (!id && !logo && !logos.length && !team.abbreviation) return null;
    return {
      id: id,
      abbreviation: String(team.abbreviation || team.abbrev || "").toUpperCase(),
      displayName: team.displayName || team.shortDisplayName || team.name || "",
      logo: logo,
      logoDark: logoDark,
      color: typeof team.color === "string" ? team.color : "",
      alternateColor: typeof team.alternateColor === "string" ? team.alternateColor : "",
      logos: logos.length ? logos : undefined,
      _sport: sport || team._sport || ""
    };
  }

  function preferTeam(primary, fallback) {
    if (!primary) return fallback || null;
    if (!fallback) return primary;
    function pick(a, b) { return a || b || ""; }
    var logos = primary.logos || fallback.logos;
    return {
      id: pick(primary.id, fallback.id),
      abbreviation: pick(primary.abbreviation, fallback.abbreviation),
      displayName: pick(primary.displayName, fallback.displayName),
      logo: pick(primary.logo, fallback.logo),
      logoDark: pick(primary.logoDark, fallback.logoDark),
      color: pick(primary.color, fallback.color),
      alternateColor: pick(primary.alternateColor, fallback.alternateColor),
      logos: logos,
      _sport: pick(primary._sport, fallback._sport)
    };
  }

  function teamMapFromCompetitors(competitors, sport) {
    var map = new Map();
    if (!Array.isArray(competitors)) return map;
    competitors.forEach(function (c) {
      var t = asTeam(c && c.team, sport);
      if (t && t.id && !map.has(t.id)) map.set(t.id, t);
    });
    return map;
  }

  function orderedCompetitors(competitors) {
    if (!Array.isArray(competitors)) return [];
    return competitors.filter(function (c) { return c && typeof c === "object"; }).slice().sort(function (a, b) {
      if (a.homeAway === "away") return -1;
      if (b.homeAway === "away") return 1;
      return (Number(a.order) || 0) - (Number(b.order) || 0);
    });
  }

  function leaderTeamId(item) {
    if (!item || typeof item !== "object") return "";
    var athlete = item.athlete || {};
    return idOf(item.team) || idOf(athlete.team);
  }

  function rowFrom(picked, catName, scope, team) {
    var athlete = (picked.item && picked.item.athlete) || {};
    return {
      scope: scope,
      category: catName,
      label: CAT_LABEL[catName] || String(catName || "").toUpperCase(),
      name: picked.name,
      position: positionAbbr(athlete),
      stat: picked.stat,
      headshot: headshotUrl(athlete),
      teamId: team && team.id ? team.id : leaderTeamId(picked.item),
      teamAbbr: team && team.abbreviation ? team.abbreviation : "",
      teamName: team && team.displayName ? team.displayName : "",
      logo: team && (team.logo || team.logoDark) ? (team.logo || team.logoDark) : "",
      color: team && team.color ? team.color : "",
      team: team || null
    };
  }

  function parseCats(list, allowed, scope, team, teams) {
    if (!Array.isArray(list)) return [];
    var byName = new Map();
    for (var i = 0; i < list.length; i++) {
      var cat = list[i];
      if (!cat || typeof cat !== "object") continue;
      var name = cat.name;
      if (allowed.indexOf(name) < 0 || byName.has(name)) continue;
      if (name === "rating") continue;
      var picked = pickLeader(cat);
      if (!picked) continue;
      var tid = leaderTeamId(picked.item);
      var resolved = team || (tid && teams ? teams.get(tid) : null) || null;
      if (!resolved && tid && teams) resolved = teams.get(tid) || null;
      if (team && tid && teams && teams.get(tid)) resolved = preferTeam(teams.get(tid), team);
      else if (team) resolved = preferTeam(team, resolved);
      byName.set(name, rowFrom(picked, name, scope, resolved));
    }
    var out = [];
    for (var c = 0; c < allowed.length; c++) {
      if (byName.has(allowed[c])) out.push(byName.get(allowed[c]));
    }
    return out;
  }

  function fromScoreboard(event) {
    try {
      if (!event || typeof event !== "object") return [];
      if (!isLiveOrFinal(event)) return [];
      var sport = sportOf(event);
      var comp = competitionOf(event);
      var competitors = orderedCompetitors(comp.competitors);
      var teams = teamMapFromCompetitors(competitors, sport);
      var isFootball = sport === "cfb" || sport === "nfl";
      var isBasket = sport === "cbb" || sport === "nba" || sport === "wnba";
      if (isFootball) return parseCats(comp.leaders, FOOTBALL_CATS, "game", null, teams);
      if (isBasket) return basketRows(competitors, teams);
      if (catsHave(comp.leaders, FOOTBALL_CATS)) return parseCats(comp.leaders, FOOTBALL_CATS, "game", null, teams);
      if (competitors.some(function (c) { return catsHave(c.leaders, BASKET_CATS); })) return basketRows(competitors, teams);
      return [];
    } catch (e) {
      return [];
    }
  }

  function basketRows(competitors, teams) {
    var out = [];
    competitors.forEach(function (c) {
      var t = asTeam(c.team, "");
      if (t && t.id && teams.has(t.id)) t = teams.get(t.id);
      var rows = parseCats(c.leaders, BASKET_CATS, "team", t, teams);
      for (var i = 0; i < rows.length; i++) out.push(rows[i]);
    });
    return out;
  }

  function fromSummary(summary, event) {
    try {
      if (!summary || typeof summary !== "object" || !Array.isArray(summary.leaders)) return [];
      if (event && !isLiveOrFinal(event)) return [];
      var sport = sportOf(event);
      var comp = competitionOf(event);
      var competitors = orderedCompetitors(comp.competitors);
      var teams = teamMapFromCompetitors(competitors, sport);
      var blocks = summary.leaders.filter(function (b) { return b && typeof b === "object"; });
      var allNames = [];
      blocks.forEach(function (b) {
        var cats = Array.isArray(b.leaders) ? b.leaders : [];
        cats.forEach(function (cat) { if (cat && cat.name) allNames.push(cat.name); });
      });
      var useFootball = FOOTBALL_CATS.some(function (n) { return allNames.indexOf(n) >= 0; });
      var useBasket = !useFootball && BASKET_CATS.some(function (n) { return allNames.indexOf(n) >= 0; });
      if (!useFootball && !useBasket) return [];
      var allowed = useFootball ? FOOTBALL_CATS : BASKET_CATS;
      var order = [];
      competitors.forEach(function (c) {
        var id = idOf(c.team);
        if (id && order.indexOf(id) < 0) order.push(id);
      });
      var ranked = blocks.slice().sort(function (a, b) {
        var ia = order.indexOf(idOf(a.team));
        var ib = order.indexOf(idOf(b.team));
        if (ia < 0) ia = 999;
        if (ib < 0) ib = 999;
        return ia - ib;
      });
      var out = [];
      ranked.forEach(function (block) {
        var fromSummaryTeam = asTeam(block.team, sport);
        var known = fromSummaryTeam && fromSummaryTeam.id ? teams.get(fromSummaryTeam.id) : null;
        var team = preferTeam(known, fromSummaryTeam) || fromSummaryTeam;
        var rows = parseCats(block.leaders, allowed, "team", team, teams);
        for (var i = 0; i < rows.length; i++) out.push(rows[i]);
      });
      return out;
    } catch (e) {
      return [];
    }
  }

  function displayLeaders(event, summaryLeaders) {
    try {
      if (!isLiveOrFinal(event)) return [];
      var board = fromScoreboard(event);
      if (board.length) return board;
      return Array.isArray(summaryLeaders) ? summaryLeaders.filter(function (row) {
        return row && row.name && row.category && row.category !== "rating";
      }) : [];
    } catch (e) {
      return [];
    }
  }

  function signature(leaders) {
    if (!Array.isArray(leaders) || !leaders.length) return "";
    return leaders.map(function (l) {
      return [l.scope, l.category, l.teamId, l.name, l.position, l.stat, l.headshot, l.logo, l.teamAbbr, l.accent || ""].join("~");
    }).join("|");
  }

  function leaderTitle(position, name) {
    var pos = String(position || "").trim().toUpperCase();
    var nm = String(name || "").trim().toUpperCase();
    if (pos && nm) return pos + " " + nm;
    return nm || pos;
  }

  function initials(name, position) {
    var parts = String(name || "").replace(/\./g, " ").split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    var pos = String(position || "?").replace(/[^A-Za-z0-9]/g, "");
    return (pos || "?").slice(0, 2).toUpperCase();
  }

  function leaderHtml(l) {
    var wash = safeHex(l.color) || safeHex(l.accent) || "#ffb000";
    var accent = safeHex(l.accent) || wash;
    var style = "--leader-accent:" + accent + ";--leader-wash:" + wash;
    var headshot = typeof l.headshot === "string" ? l.headshot.trim() : "";
    var logo = typeof l.logo === "string" ? l.logo.trim() : "";
    var init = initials(l.name, l.position);
    var shotClass = "leader-shot";
    var img = "";
    if (headshot) {
      var path = canonicalHeadshotPath(headshot);
      var src = path ? combinerHeadshot(headshot, 320, 416, 2) : headshot;
      img = "<img class=\"leader-shot-img\" alt=\"\" draggable=\"false\" decoding=\"async\" referrerpolicy=\"no-referrer\" src=\"" + escapeHtml(src) + "\"" +
        (path ? " data-headshot-path=\"" + escapeHtml(path) + "\"" : "") +
        (logo ? " data-fallback-src=\"" + escapeHtml(logo) + "\"" : "") + ">";
    } else if (logo) {
      shotClass += " is-logo-only";
      img = "<img class=\"leader-shot-img is-logo\" alt=\"\" draggable=\"false\" decoding=\"async\" referrerpolicy=\"no-referrer\" src=\"" + escapeHtml(logo) + "\">";
    } else {
      shotClass += " show-initials";
    }
    var title = leaderTitle(l.position, l.name);
    var team = l.teamAbbr ? "<span class=\"leader-team-abbr\">" + escapeHtml(String(l.teamAbbr).toUpperCase()) + "</span>" : "";
    var stat = l.stat ? "<div class=\"leader-stat\">" + escapeHtml(l.stat) + "</div>" : "";
    var labelBits = [l.label, title, l.teamAbbr, l.stat].filter(Boolean).join(", ");
    var extra = l._teamStart ? " is-team-start" : "";
    return "<article class=\"leader" + extra + "\" data-cat=\"" + escapeHtml(l.category || "") + "\" style=\"" + style + "\" title=\"" + escapeHtml(labelBits) + "\">" +
      "<div class=\"" + shotClass + "\">" + img +
      "<span class=\"leader-initials\" aria-hidden=\"true\">" + escapeHtml(init) + "</span></div>" +
      "<div class=\"leader-accent\" aria-hidden=\"true\"></div>" +
      "<div class=\"leader-copy\">" +
        "<div class=\"leader-kicker\"><span class=\"leader-cat\">" + escapeHtml(l.label || "") + "</span>" + team + "</div>" +
        "<div class=\"leader-name\">" + escapeHtml(title) + "</div>" +
        stat +
      "</div></article>";
  }

  function renderLeadersHtml(leaders, variant) {
    if (!Array.isArray(leaders) || !leaders.length) return "";
    var rows = leaders.filter(function (l) { return l && l.name && l.category && l.category !== "rating"; });
    if (!rows.length) return "";
    var teamScoped = rows.every(function (l) { return l.scope === "team"; });
    if (teamScoped && rows.length) {
      var seenTeam = Object.create(null);
      var firstId = rows[0].teamId || rows[0].teamAbbr || "";
      rows.forEach(function (l) {
        var id = l.teamId || l.teamAbbr || "";
        if (!seenTeam[id]) {
          seenTeam[id] = true;
          l._teamStart = id !== firstId;
        }
      });
    }
    var kind = teamScoped ? "is-teams" : "is-game";
    var rootClass = (variant === "card" ? "card-leaders" : "spot-leaders") + " " + kind;
    var sig = signature(rows);
    var body = "<div class=\"leader-stage\">" + rows.map(leaderHtml).join("") + "</div>";
    return "<section class=\"" + rootClass + "\" data-sig=\"" + escapeHtml(sig) + "\" data-index=\"0\" aria-label=\"Stat leaders\">" + body + "</section>";
  }

  return {
    FOOTBALL_CATS: FOOTBALL_CATS,
    BASKET_CATS: BASKET_CATS,
    CAT_LABEL: CAT_LABEL,
    SUMMARY_GAP_MS: SUMMARY_GAP_MS,
    SUMMARY_TTL_LIVE_MS: SUMMARY_TTL_LIVE_MS,
    SUMMARY_TTL_FINAL_MS: SUMMARY_TTL_FINAL_MS,
    SUMMARY_TTL_ERROR_MS: SUMMARY_TTL_ERROR_MS,
    LEADER_CARD_MS: LEADER_CARD_MS,
    LEADER_REVEAL_MS: LEADER_REVEAL_MS,
    leaderTitle: leaderTitle,
    isLiveOrFinal: isLiveOrFinal,
    sportUsesSummary: sportUsesSummary,
    shouldFetchSummary: shouldFetchSummary,
    summaryDelay: summaryDelay,
    headshotUrl: headshotUrl,
    canonicalHeadshotPath: canonicalHeadshotPath,
    combinerHeadshot: combinerHeadshot,
    fromScoreboard: fromScoreboard,
    fromSummary: fromSummary,
    displayLeaders: displayLeaders,
    signature: signature,
    renderLeadersHtml: renderLeadersHtml,
    escapeHtml: escapeHtml
  };
});
