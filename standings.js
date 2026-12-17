/* Division and conference standings, plus the AP Top 25, from ESPN site APIs.
   NFL and NBA use standings?level=3, which returns every division
   (AFC/NFC East North South West, and Atlantic Central Southeast Northwest Pacific Southwest).
   College football and men's basketball use the conference standings tree.
   Layout math picks one column, or two for a large conference or the Top 25,
   so every row fits in the spotlight above the ticker. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.TeamStandings = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var URLS = {
    nfl: "https://site.api.espn.com/apis/v2/sports/football/nfl/standings?level=3",
    nba: "https://site.api.espn.com/apis/v2/sports/basketball/nba/standings?level=3",
    cfb: "https://site.api.espn.com/apis/v2/sports/football/college-football/standings",
    cbb: "https://site.api.espn.com/apis/v2/sports/basketball/mens-college-basketball/standings",
    cfbRankings: "https://site.api.espn.com/apis/site/v2/sports/football/college-football/rankings",
    cbbRankings: "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/rankings"
  };

  /* Power conferences when the user has not picked any. Ids are ESPN group ids. */
  var MAJOR_CONFERENCES = {
    cfb: ["1", "4", "5", "8"],
    cbb: ["2", "4", "7", "8", "23"]
  };

  var NFL_DIVISIONS = ["AFC East", "AFC North", "AFC South", "AFC West", "NFC East", "NFC North", "NFC South", "NFC West"];
  var NBA_DIVISIONS = ["Atlantic", "Central", "Southeast", "Northwest", "Pacific", "Southwest"];

  var STAT_CHARS = {
    record: 7,
    conf: 6,
    pct: 5,
    gb: 4,
    gbstr: 9,
    l10str: 9,
    trend: 4
  };
  var REQUIRED = {
    nfl: ["record", "pct", "gbstr"],
    nba: ["record", "pct", "gb", "l10str"],
    ncaa: ["record", "conf", "pct", "gbstr"],
    rankings: ["record", "trend"]
  };
  /* Dropped only when a 2-column phone page cannot fit the full set. */
  var DROP_FIRST = {
    nfl: [],
    nba: [],
    ncaa: ["gbstr", "pct"],
    rankings: []
  };
  var STAT_LABEL = {
    record: "W-L",
    conf: "CONF",
    pct: "PCT",
    gb: "GB",
    gbstr: "GB/STRK",
    l10str: "L10/STRK",
    trend: "TRND"
  };

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function statValue(stats, type) {
    if (!stats) return "";
    for (var i = 0; i < stats.length; i++) {
      if (stats[i] && stats[i].type === type && stats[i].displayValue != null) return String(stats[i].displayValue);
    }
    return "";
  }

  function parseRecord(rec) {
    var parts = String(rec || "").trim().split("-");
    if (parts.length < 2) return { wins: 0, losses: 0, ties: 0 };
    return {
      wins: Number(parts[0]) || 0,
      losses: Number(parts[1]) || 0,
      ties: Number(parts[2]) || 0
    };
  }

  function pctNumber(raw, record) {
    if (raw != null && String(raw).trim() !== "") {
      var s = String(raw).trim();
      if (s.charAt(0) === ".") s = "0" + s;
      var v = Number(s);
      if (Number.isFinite(v)) return v > 1.0001 ? v / 100 : v;
    }
    var parsed = parseRecord(record);
    var games = parsed.wins + parsed.losses + parsed.ties;
    if (games > 0) return parsed.wins / games;
    return null;
  }

  function formatPct(raw, record) {
    var n = pctNumber(raw, record);
    if (n == null || !Number.isFinite(n)) return "";
    var out = n.toFixed(3);
    if (out.indexOf("0.") === 0) out = out.slice(1);
    return out;
  }

  function gbNumber(raw) {
    var s = String(raw == null ? "" : raw).trim();
    if (!s || s === "-" || s === "–" || s === "—") return 0;
    var n = Number(s);
    return Number.isFinite(n) ? n : 999;
  }

  function displayGb(raw) {
    var s = String(raw == null ? "" : raw).trim();
    if (!s || s === "-" || s === "–" || s === "—") return "–";
    return s;
  }

  function logoUrls(team) {
    var logos = (team && team.logos) || [];
    var dark = "";
    var def = "";
    for (var i = 0; i < logos.length; i++) {
      var href = logos[i] && (logos[i].href || logos[i].url) || "";
      if (!href) continue;
      var rel = (Array.isArray(logos[i].rel) ? logos[i].rel.join(" ") : String(logos[i].rel || "")) + " " + href;
      if (!dark && /dark/i.test(rel)) dark = href;
      if (!def) def = href;
    }
    return { src: dark || def || "", fallback: dark && def && def !== dark ? def : "" };
  }

  function recordFrom(stats) {
    var overall = statValue(stats, "total");
    if (overall && /\d/.test(overall)) return overall;
    var w = statValue(stats, "wins");
    var l = statValue(stats, "losses");
    var t = statValue(stats, "ties");
    if (w === "" && l === "") return "";
    var rec = (w || "0") + "-" + (l || "0");
    if (t && Number(t) > 0) rec += "-" + t;
    return rec;
  }

  function teamFromEntry(entry, order) {
    var team = (entry && entry.team) || {};
    var stats = (entry && entry.stats) || [];
    var record = recordFrom(stats);
    var parsed = parseRecord(record);
    var conf = statValue(stats, "vsconf");
    var logos = logoUrls(team);
    var abbr = String(team.abbreviation || "").toUpperCase();
    var name = team.shortDisplayName || team.displayName || team.name || abbr;
    var pctRaw = statValue(stats, "winpercent");
    return {
      order: order,
      abbrev: abbr,
      name: name,
      logo: logos.src,
      logoFallback: logos.fallback,
      record: record,
      wins: parsed.wins,
      losses: parsed.losses,
      ties: parsed.ties,
      pct: formatPct(pctRaw, record),
      pctNum: pctNumber(pctRaw, record) || 0,
      gb: statValue(stats, "gamesbehind"),
      streak: statValue(stats, "streak") || "–",
      l10: statValue(stats, "lasttengames") || "",
      conf: conf,
      confGb: statValue(stats, "vsconf_gamesbehind"),
      confPct: pctNumber(statValue(stats, "vsconf_leaguewinpercent"), conf) || 0,
      confWins: parseRecord(conf).wins,
      seed: Number(statValue(stats, "playoffseed")) || 99
    };
  }

  function conferenceRecordsMatter(teams) {
    return teams.some(function (t) {
      var rec = String(t.conf || "");
      if (!rec || rec === "0-0" || rec === "0-0-0") return false;
      return /\d/.test(rec);
    });
  }

  function sortTeams(teams, sport) {
    var useConf = (sport === "cfb" || sport === "cbb") && conferenceRecordsMatter(teams);
    return teams.slice().sort(function (a, b) {
      if (useConf) {
        var cg = gbNumber(a.confGb) - gbNumber(b.confGb);
        if (cg) return cg;
        var cp = (b.confPct || 0) - (a.confPct || 0);
        if (Math.abs(cp) > 0.0001) return cp;
        var cw = (b.confWins || 0) - (a.confWins || 0);
        if (cw) return cw;
      }
      var g = gbNumber(a.gb) - gbNumber(b.gb);
      if (g) return g;
      var p = (b.pctNum || 0) - (a.pctNum || 0);
      if (Math.abs(p) > 0.0001) return p;
      var w = (b.wins || 0) - (a.wins || 0);
      if (w) return w;
      var l = (a.losses || 0) - (b.losses || 0);
      if (l) return l;
      var seed = (a.seed || 99) - (b.seed || 99);
      if (seed) return seed;
      return (a.order || 0) - (b.order || 0);
    });
  }

  function collectBoards(data, sport) {
    var boards = [];
    function walk(node, parent) {
      if (!node || typeof node !== "object") return;
      var kids = Array.isArray(node.children) ? node.children : [];
      var entries = node.standings && Array.isArray(node.standings.entries) ? node.standings.entries : [];
      if (entries.length) {
        var teams = [];
        for (var i = 0; i < entries.length; i++) {
          var row = teamFromEntry(entries[i], i);
          if (row && (row.abbrev || row.name)) teams.push(row);
        }
        teams = sortTeams(teams, sport);
        for (var r = 0; r < teams.length; r++) teams[r].rank = r + 1;
        boards.push({
          id: String(node.id != null ? node.id : (node.abbreviation || boards.length)),
          name: node.name || node.abbreviation || "Standings",
          parentId: parent && parent.id != null ? String(parent.id) : "",
          parentName: parent ? (parent.abbreviation || parent.shortName || parent.name || "") : "",
          sport: sport,
          kind: (sport === "cfb" || sport === "cbb") ? "ncaa" : sport,
          teams: teams
        });
      }
      for (var k = 0; k < kids.length; k++) walk(kids[k], node);
    }
    var roots = data && Array.isArray(data.children) ? data.children : [];
    for (var i = 0; i < roots.length; i++) walk(roots[i], data);
    return boards;
  }

  function filterConferences(boards, conferenceIds, sport) {
    var ids = conferenceIds && conferenceIds.length ? conferenceIds : (MAJOR_CONFERENCES[sport] || []);
    var set = {};
    for (var i = 0; i < ids.length; i++) set[String(ids[i])] = true;
    return (boards || []).filter(function (b) {
      if (!b || b.kind === "rankings") return false;
      return !!set[String(b.id)] || !!set[String(b.parentId)];
    });
  }

  function boardsFromStandings(data, sport, opts) {
    var all = collectBoards(data, sport);
    if (sport === "nfl" || sport === "nba") return all;
    if (opts && opts.all) return all;
    var ids = opts && Object.prototype.hasOwnProperty.call(opts, "conferenceIds") ? opts.conferenceIds : null;
    return filterConferences(all, ids, sport);
  }

  function boardFromRankings(data, sport) {
    var list = (data && data.rankings) || [];
    var ap = null;
    for (var i = 0; i < list.length; i++) {
      var row = list[i];
      if (!row) continue;
      var label = (row.name || "") + " " + (row.shortName || "");
      if (row.type === "ap" || /AP Top 25/i.test(label) || /AP Poll/i.test(label)) {
        ap = row;
        break;
      }
    }
    if (!ap || !Array.isArray(ap.ranks) || !ap.ranks.length) return null;
    var teams = ap.ranks.map(function (rank, index) {
      var team = rank.team || {};
      var logos = logoUrls(team);
      var abbr = String(team.abbreviation || "").toUpperCase();
      var trend = rank.trend == null || String(rank.trend).trim() === "" ? "–" : String(rank.trend);
      return {
        rank: Number(rank.current) || (index + 1),
        abbrev: abbr,
        name: team.shortDisplayName || team.displayName || team.name || abbr,
        logo: logos.src,
        logoFallback: logos.fallback,
        record: rank.recordSummary || "",
        trend: trend,
        previous: rank.previous
      };
    });
    teams.sort(function (a, b) { return a.rank - b.rank; });
    return {
      id: "ap",
      name: "AP Top 25",
      parentId: "",
      parentName: "",
      sport: sport,
      kind: "rankings",
      teams: teams
    };
  }

  function boardTitle(board) {
    if (!board) return "STANDINGS";
    if (board.kind === "rankings") return "AP TOP 25";
    var name = String(board.name || "STANDINGS").toUpperCase();
    if (board.sport === "nba") {
      var parent = String(board.parentName || "").toUpperCase();
      if (parent && name.indexOf(parent) === -1) return parent + " · " + name;
    }
    return name;
  }

  function sportTag(sport) {
    if (sport === "cfb") return "CFB";
    if (sport === "cbb") return "CBB";
    if (sport === "nba") return "NBA";
    if (sport === "nfl") return "NFL";
    return String(sport || "").toUpperCase();
  }

  function charWidth(font) {
    return font * 0.56;
  }

  function pickStats(kind, colW, font, logo) {
    var required = (REQUIRED[kind] || REQUIRED.nfl).slice();
    var droppable = DROP_FIRST[kind] || [];
    var cw = charWidth(font);
    var rankW = Math.max(16, Math.ceil(cw * 2.4));
    var nameMin = Math.max(22, Math.ceil(cw * 3.2));
    function measure(list) {
      var widths = {};
      var sum = rankW + logo + nameMin;
      list.forEach(function (key) {
        var chars = STAT_CHARS[key] || 4;
        if (key === "record" && kind !== "nfl") chars = 6;
        var px = Math.ceil(chars * cw) + 2;
        widths[key] = px;
        sum += px;
      });
      sum += 4 * (list.length + 2);
      return { widths: widths, sum: sum };
    }
    var list = required.slice();
    var pack = measure(list);
    var d = 0;
    while (pack.sum > colW - 2 && d < droppable.length) {
      var drop = droppable[d++];
      list = list.filter(function (key) { return key !== drop; });
      pack = measure(list);
    }
    var must = required.filter(function (key) { return droppable.indexOf(key) < 0; });
    var requiredOk = must.every(function (key) { return list.indexOf(key) >= 0; });
    var grid = [rankW + "px", logo + "px", "minmax(0,1fr)"].concat(list.map(function (key) {
      return pack.widths[key] + "px";
    })).join(" ");
    return {
      list: list,
      widths: pack.widths,
      grid: grid,
      rankW: rankW,
      sum: pack.sum,
      nameMin: nameMin,
      missing: pack.sum > colW - 2,
      requiredOk: requiredOk
    };
  }

  function layoutBoard(spec) {
    var teams = Math.max(1, spec.teamCount | 0);
    var kind = spec.kind || "nfl";
    var width = Math.max(1, Number(spec.width) || 1);
    var height = Math.max(1, Number(spec.height) || 1);
    var padX = width < 520 ? 4 : 12;
    var padY = height < 430 ? 0 : 2;
    var gap = width < 700 ? 6 : 14;
    var innerW = Math.max(40, width - padX * 2);
    var innerH = Math.max(40, height - padY * 2);

    function rowCount(cols) { return Math.ceil(teams / cols); }
    function headerFor() {
      if (height < 430) return 30;
      if (height < 760) return 44;
      return 54;
    }
    var columns = (teams >= 16 || kind === "rankings") ? 2 : 1;
    var headerH = headerFor();
    function rowH(cols, head) {
      return (innerH - head) / rowCount(cols);
    }
    if (columns === 1 && teams >= 8 && rowH(1, headerH) < 28) columns = 2;
    var minRow = 15;
    while (rowH(columns, headerH) < minRow && headerH > 22) headerH -= 2;
    if (columns === 1 && teams > 6 && rowH(1, headerH) < minRow) {
      columns = 2;
      headerH = headerFor();
      while (rowH(columns, headerH) < minRow && headerH > 22) headerH -= 2;
    }
    var rh = rowH(columns, headerH);
    var colW = (innerW - gap * (columns - 1)) / columns;
    var font = Math.max(10, Math.min(22, Math.floor(rh * 0.58)));
    var logo = Math.max(12, Math.min(40, Math.floor(rh * 0.72)));
    var stats = pickStats(kind, colW, font, logo);
    var guard = 0;
    while (stats.missing && font > 10 && guard < 16) {
      font -= 1;
      logo = Math.max(11, Math.min(font + 2, Math.floor(rh * 0.72)));
      stats = pickStats(kind, colW, font, logo);
      guard++;
    }
    if (logo > rh - 1) logo = Math.max(10, Math.floor(rh - 1));
    var titlePx = Math.max(13, Math.min(32, Math.floor(headerH * 0.46)));
    var labelPx = Math.max(9, Math.min(14, Math.floor(headerH * 0.28)));
    if (titlePx + labelPx + 2 > headerH) {
      labelPx = Math.max(8, Math.floor((headerH - 2) * 0.34));
      titlePx = Math.max(12, headerH - labelPx - 2);
    }
    var nameRoom = colW - (stats.sum - stats.nameMin);
    var fits = rh + 0.01 >= minRow - 1 && font >= 10 && logo >= 10 && stats.requiredOk && !stats.missing;
    return {
      columns: columns,
      rows: rowCount(columns),
      rowH: rh,
      headerH: headerH,
      font: font,
      logo: logo,
      padX: padX,
      padY: padY,
      gap: gap,
      colW: colW,
      stats: stats.list,
      statW: stats.widths,
      grid: stats.grid,
      rankW: stats.rankW,
      titlePx: titlePx,
      labelPx: labelPx,
      showFullName: nameRoom >= 150,
      fits: fits,
      kind: kind,
      innerH: innerH
    };
  }

  function streakClass(value) {
    var s = String(value || "");
    if (/^W/i.test(s)) return "is-win";
    if (/^L/i.test(s)) return "is-loss";
    if (/^\+/.test(s)) return "is-win";
    if (/^-\d/.test(s)) return "is-loss";
    return "";
  }

  function statCell(key, team) {
    if (key === "record") return escapeHtml(team.record || "–");
    if (key === "conf") return escapeHtml(team.conf || "–");
    if (key === "pct") return escapeHtml(team.pct || "–");
    if (key === "gb") return escapeHtml(displayGb(team.gb));
    if (key === "trend") {
      var trend = team.trend || "–";
      return '<span class="' + streakClass(trend) + '">' + escapeHtml(trend) + "</span>";
    }
    if (key === "gbstr") {
      return escapeHtml(displayGb(team.gb)) + ' <span class="' + streakClass(team.streak) + '">' + escapeHtml(team.streak || "–") + "</span>";
    }
    if (key === "l10str") {
      var l10 = team.l10 || "–";
      return escapeHtml(l10) + ' <span class="' + streakClass(team.streak) + '">' + escapeHtml(team.streak || "–") + "</span>";
    }
    return "";
  }

  function labelsHtml(layout, recordLabel) {
    var html = '<span>RK</span><span></span><span>TEAM</span>';
    layout.stats.forEach(function (key) {
      var label = key === "record" ? recordLabel : (STAT_LABEL[key] || key);
      html += "<span>" + escapeHtml(label) + "</span>";
    });
    return '<div class="st-labels">' + html + "</div>";
  }

  function rowHtml(team, layout) {
    var full = "";
    if (team.name && team.name.toUpperCase() !== String(team.abbrev || "").toUpperCase()) {
      full = '<span class="st-full"> ' + escapeHtml(team.name) + "</span>";
    }
    var logo = team.logo
      ? '<img class="led-logo-img" src="' + escapeHtml(team.logo) + '"' +
        (team.logoFallback ? ' data-fallback-src="' + escapeHtml(team.logoFallback) + '"' : "") +
        ' alt="" decoding="async" referrerpolicy="no-referrer">'
      : "";
    var html = '<div class="st-row">' +
      '<span class="st-rank">' + escapeHtml(team.rank) + "</span>" +
      '<span class="st-logo"><span class="led-logo-box' + (logo ? "" : " logo-missing") + '">' + logo + "</span></span>" +
      '<span class="st-name" title="' + escapeHtml(team.name || team.abbrev) + '">' + escapeHtml(team.abbrev || team.name || "") + full + "</span>";
    layout.stats.forEach(function (key) {
      html += '<span class="st-stat" data-stat="' + key + '">' + statCell(key, team) + "</span>";
    });
    return html + "</div>";
  }

  function renderBoard(board, layout) {
    var teams = (board && board.teams) || [];
    var hasTie = teams.some(function (t) { return (t.ties || 0) > 0 || String(t.record || "").split("-").length > 2 && Number(String(t.record).split("-")[2]) > 0; });
    var recordLabel = hasTie ? "W-L-T" : "W-L";
    var title = boardTitle(board);
    var tag = sportTag(board && board.sport);
    var style = [
      "--st-font:" + layout.font + "px",
      "--st-logo:" + layout.logo + "px",
      "--st-header:" + layout.headerH + "px",
      "--st-pad-x:" + layout.padX + "px",
      "--st-pad-y:" + layout.padY + "px",
      "--st-title:" + layout.titlePx + "px",
      "--st-label:" + layout.labelPx + "px",
      "--st-gap:" + layout.gap + "px",
      "--st-cols:" + layout.columns,
      "--st-rows:" + layout.rows,
      "--st-grid:" + layout.grid
    ].join(";");
    var labels = "";
    for (var c = 0; c < layout.columns; c++) labels += labelsHtml(layout, recordLabel);
    var rows = teams.map(function (team) { return rowHtml(team, layout); }).join("");
    var summary = tag + " " + title + ". " + teams.map(function (t) {
      return t.rank + " " + (t.abbrev || t.name) + " " + (t.record || "");
    }).join(", ");
    var id = "standings:" + (board.sport || "") + ":" + (board.id || "");
    return '<article class="standings-screen' + (layout.showFullName ? " is-full-names" : "") + '" data-id="' + escapeHtml(id) +
      '" data-kind="standings" data-sport="' + escapeHtml(board.sport || "") + '" data-columns="' + layout.columns +
      '" data-teams="' + teams.length + '" style="' + style + '">' +
      '<header class="st-head"><div class="st-titlebar"><span class="st-tag">' + escapeHtml(tag) + '</span><span class="st-title">' + escapeHtml(title) + "</span></div>" +
      '<div class="st-label-grid">' + labels + "</div></header>" +
      '<div class="st-body">' + rows + "</div>" +
      '<span class="vh">' + escapeHtml(summary) + "</span></article>";
  }

  return {
    URLS: URLS,
    MAJOR_CONFERENCES: MAJOR_CONFERENCES,
    NFL_DIVISIONS: NFL_DIVISIONS,
    NBA_DIVISIONS: NBA_DIVISIONS,
    boardsFromStandings: boardsFromStandings,
    filterConferences: filterConferences,
    boardFromRankings: boardFromRankings,
    layoutBoard: layoutBoard,
    renderBoard: renderBoard,
    boardTitle: boardTitle,
    formatPct: formatPct,
    sortTeams: sortTeams
  };
});
