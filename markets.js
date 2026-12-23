/* Followed stocks and crypto for the LED scoreboard.
   Stocks: Finnhub /quote (c, d, dp, h, l, o, pc). The API key is supplied by
   the caller and is never stored in this module.
   Crypto: Coinbase Exchange public stats (no key). Up to 10 stocks and 5 coins. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.MarketWatch = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var STOCK_LIMIT = 10;
  var CRYPTO_LIMIT = 5;
  var MARKETS_SLIDE_ID = "markets:watch";
  var FINNHUB_ORIGIN = "https://finnhub.io/api/v1";
  var COINBASE_STATS = "https://api.exchange.coinbase.com/products/";
  var STOCK_REFRESH_MS = 30000;
  var CRYPTO_REFRESH_MS = 20000;

  var POPULAR_STOCKS = [
    { symbol: "AAPL", name: "Apple" },
    { symbol: "MSFT", name: "Microsoft" },
    { symbol: "GOOGL", name: "Alphabet" },
    { symbol: "AMZN", name: "Amazon" },
    { symbol: "NVDA", name: "NVIDIA" },
    { symbol: "META", name: "Meta" },
    { symbol: "TSLA", name: "Tesla" },
    { symbol: "BRK.B", name: "Berkshire Hathaway" },
    { symbol: "JPM", name: "JPMorgan" },
    { symbol: "V", name: "Visa" },
    { symbol: "UNH", name: "UnitedHealth" },
    { symbol: "XOM", name: "Exxon Mobil" },
    { symbol: "JNJ", name: "Johnson & Johnson" },
    { symbol: "WMT", name: "Walmart" },
    { symbol: "PG", name: "Procter & Gamble" },
    { symbol: "MA", name: "Mastercard" },
    { symbol: "HD", name: "Home Depot" },
    { symbol: "AVGO", name: "Broadcom" },
    { symbol: "COST", name: "Costco" },
    { symbol: "NFLX", name: "Netflix" },
    { symbol: "AMD", name: "AMD" },
    { symbol: "DIS", name: "Disney" },
    { symbol: "BA", name: "Boeing" },
    { symbol: "NKE", name: "Nike" },
    { symbol: "SPY", name: "SPDR S&P 500" },
    { symbol: "QQQ", name: "Invesco QQQ" }
  ];

  var CRYPTO_CATALOG = [
    { id: "BTC", name: "Bitcoin", product: "BTC-USD" },
    { id: "ETH", name: "Ethereum", product: "ETH-USD" },
    { id: "SOL", name: "Solana", product: "SOL-USD" },
    { id: "XRP", name: "XRP", product: "XRP-USD" },
    { id: "DOGE", name: "Dogecoin", product: "DOGE-USD" },
    { id: "ADA", name: "Cardano", product: "ADA-USD" },
    { id: "AVAX", name: "Avalanche", product: "AVAX-USD" },
    { id: "LINK", name: "Chainlink", product: "LINK-USD" },
    { id: "DOT", name: "Polkadot", product: "DOT-USD" },
    { id: "LTC", name: "Litecoin", product: "LTC-USD" }
  ];

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function num(v) {
    var n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  function normalizeStockSymbol(raw) {
    var s = String(raw == null ? "" : raw).trim().toUpperCase();
    s = s.replace(/\s+/g, "");
    if (!/^[A-Z][A-Z0-9.]{0,9}$/.test(s)) return "";
    if (s.indexOf("..") >= 0 || s.charAt(s.length - 1) === ".") return "";
    return s;
  }

  function cryptoById(id) {
    var key = String(id || "").trim().toUpperCase();
    for (var i = 0; i < CRYPTO_CATALOG.length; i++) {
      if (CRYPTO_CATALOG[i].id === key) return CRYPTO_CATALOG[i];
    }
    return null;
  }

  function uniqueList(list, limit, normalize) {
    var out = [];
    var seen = {};
    (Array.isArray(list) ? list : []).forEach(function (item) {
      var id = normalize(item);
      if (!id || seen[id] || out.length >= limit) return;
      seen[id] = true;
      out.push(id);
    });
    return out;
  }

  function normalizePrefs(raw) {
    var src = raw && typeof raw === "object" ? raw : {};
    return {
      enabled: src.enabled !== false,
      stocks: uniqueList(src.stocks, STOCK_LIMIT, normalizeStockSymbol),
      crypto: uniqueList(src.crypto, CRYPTO_LIMIT, function (id) {
        var coin = cryptoById(id);
        return coin ? coin.id : "";
      }),
      finnhubKey: String(src.finnhubKey == null ? "" : src.finnhubKey).trim()
    };
  }

  function hasFollows(prefs) {
    var p = normalizePrefs(prefs);
    return p.enabled && (p.stocks.length > 0 || p.crypto.length > 0);
  }

  function addStock(prefs, symbol) {
    var p = normalizePrefs(prefs);
    var sym = normalizeStockSymbol(symbol);
    if (!sym) return { prefs: p, ok: false, reason: "invalid" };
    if (p.stocks.indexOf(sym) >= 0) return { prefs: p, ok: false, reason: "duplicate" };
    if (p.stocks.length >= STOCK_LIMIT) return { prefs: p, ok: false, reason: "limit" };
    p.stocks = p.stocks.concat([sym]);
    return { prefs: p, ok: true, reason: "" };
  }

  function removeStock(prefs, symbol) {
    var p = normalizePrefs(prefs);
    var sym = normalizeStockSymbol(symbol);
    p.stocks = p.stocks.filter(function (s) { return s !== sym; });
    return p;
  }

  function addCrypto(prefs, id) {
    var p = normalizePrefs(prefs);
    var coin = cryptoById(id);
    if (!coin) return { prefs: p, ok: false, reason: "invalid" };
    if (p.crypto.indexOf(coin.id) >= 0) return { prefs: p, ok: false, reason: "duplicate" };
    if (p.crypto.length >= CRYPTO_LIMIT) return { prefs: p, ok: false, reason: "limit" };
    p.crypto = p.crypto.concat([coin.id]);
    return { prefs: p, ok: true, reason: "" };
  }

  function removeCrypto(prefs, id) {
    var p = normalizePrefs(prefs);
    var coin = cryptoById(id);
    var key = coin ? coin.id : String(id || "").toUpperCase();
    p.crypto = p.crypto.filter(function (s) { return s !== key; });
    return p;
  }

  function directionOf(change) {
    var n = num(change);
    if (n == null || n === 0) return "flat";
    return n > 0 ? "up" : "down";
  }

  function formatPrice(value, kind) {
    var n = num(value);
    if (n == null) return "—";
    var abs = Math.abs(n);
    var digits = 2;
    if (kind === "crypto") {
      if (abs > 0 && abs < 0.01) digits = 6;
      else if (abs < 1) digits = 4;
    } else if (abs > 0 && abs < 1) {
      digits = 4;
    }
    var sign = n < 0 ? "-" : "";
    var parts = abs.toFixed(digits).split(".");
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return sign + "$" + parts.join(".");
  }

  function formatChange(value, kind) {
    var n = num(value);
    if (n == null) return "—";
    var abs = Math.abs(n);
    var digits = 2;
    if (kind === "crypto") {
      if (abs > 0 && abs < 0.01) digits = 4;
      else if (abs < 1) digits = 4;
    }
    var body = abs.toFixed(digits);
    if (n > 0) return "+" + body;
    if (n < 0) return "-" + body;
    return body;
  }

  function formatPct(value) {
    var n = num(value);
    if (n == null) return "—";
    var body = Math.abs(n).toFixed(2) + "%";
    if (n > 0) return "+" + body;
    if (n < 0) return "-" + body;
    return body;
  }

  function emptyQuote(symbol, kind, name) {
    return {
      symbol: symbol,
      name: name || symbol,
      kind: kind || "stock",
      price: null,
      change: null,
      pct: null,
      high: null,
      low: null,
      open: null,
      prevClose: null,
      error: "",
      pending: true
    };
  }

  function parseFinnhubQuote(symbol, data) {
    var quote = emptyQuote(normalizeStockSymbol(symbol) || String(symbol || "").toUpperCase(), "stock");
    quote.pending = false;
    if (!data || typeof data !== "object") {
      quote.error = "No quote";
      return quote;
    }
    var price = num(data.c);
    var prev = num(data.pc);
    var change = num(data.d);
    var pct = num(data.dp);
    if (price == null || (price === 0 && (prev == null || prev === 0) && num(data.t) === 0)) {
      quote.error = "Unknown symbol";
      return quote;
    }
    if (change == null && price != null && prev != null) change = price - prev;
    if (pct == null && change != null && prev) pct = (change / prev) * 100;
    quote.price = price;
    quote.change = change;
    quote.pct = pct;
    quote.high = num(data.h);
    quote.low = num(data.l);
    quote.open = num(data.o);
    quote.prevClose = prev;
    return quote;
  }

  function parseCoinbaseStats(id, data) {
    var coin = cryptoById(id);
    var quote = emptyQuote(coin ? coin.id : String(id || "").toUpperCase(), "crypto", coin ? coin.name : id);
    quote.pending = false;
    if (!coin) {
      quote.error = "Unknown coin";
      return quote;
    }
    if (!data || typeof data !== "object") {
      quote.error = "No quote";
      return quote;
    }
    var last = num(data.last);
    var open = num(data.open);
    if (last == null) {
      quote.error = "No quote";
      return quote;
    }
    var change = open != null ? last - open : null;
    var pct = change != null && open ? (change / open) * 100 : null;
    quote.price = last;
    quote.change = change;
    quote.pct = pct;
    quote.high = num(data.high);
    quote.low = num(data.low);
    quote.open = open;
    quote.prevClose = open;
    return quote;
  }

  function finnhubQuoteUrl(symbol, token) {
    return FINNHUB_ORIGIN + "/quote?symbol=" + encodeURIComponent(normalizeStockSymbol(symbol) || symbol) +
      "&token=" + encodeURIComponent(String(token || ""));
  }

  function finnhubSearchUrl(query, token) {
    return FINNHUB_ORIGIN + "/search?q=" + encodeURIComponent(String(query || "").trim()) +
      "&exchange=US&token=" + encodeURIComponent(String(token || ""));
  }

  function coinbaseStatsUrl(id) {
    var coin = cryptoById(id);
    if (!coin) return "";
    return COINBASE_STATS + encodeURIComponent(coin.product) + "/stats";
  }

  function parseSearchResults(data) {
    var rows = data && Array.isArray(data.result) ? data.result : [];
    var out = [];
    var seen = {};
    rows.forEach(function (row) {
      if (!row || typeof row !== "object") return;
      var type = String(row.type || "");
      if (type && !/stock|etp|etf|adr|reit|fund/i.test(type) && type !== "Common Stock") return;
      var symbol = normalizeStockSymbol(row.displaySymbol || row.symbol);
      if (!symbol || seen[symbol]) return;
      seen[symbol] = true;
      out.push({
        symbol: symbol,
        name: String(row.description || symbol)
      });
    });
    return out.slice(0, 8);
  }

  function localStockMatches(query) {
    var q = String(query || "").trim().toUpperCase();
    if (!q) return POPULAR_STOCKS.slice(0, 8);
    return POPULAR_STOCKS.filter(function (row) {
      return row.symbol.indexOf(q) >= 0 || row.name.toUpperCase().indexOf(q) >= 0;
    }).slice(0, 8);
  }

  function quoteMap(list) {
    var map = {};
    (list || []).forEach(function (q) {
      if (q && q.symbol) map[q.kind + ":" + q.symbol] = q;
    });
    return map;
  }

  function rowsFromPrefs(prefs, quotes) {
    var p = normalizePrefs(prefs);
    var map = quoteMap(quotes);
    var rows = [];
    p.stocks.forEach(function (sym) {
      rows.push(map["stock:" + sym] || emptyQuote(sym, "stock"));
    });
    p.crypto.forEach(function (id) {
      var coin = cryptoById(id);
      rows.push(map["crypto:" + id] || emptyQuote(id, "crypto", coin ? coin.name : id));
    });
    return rows;
  }

  function rowHtml(quote) {
    var dir = quote.error ? "flat" : directionOf(quote.change);
    var price = quote.pending ? "…" : (quote.error ? "—" : formatPrice(quote.price, quote.kind));
    var change = quote.pending || quote.error ? "" : formatChange(quote.change, quote.kind);
    var pct = quote.pending || quote.error ? (quote.error || "") : formatPct(quote.pct);
    var label = quote.kind === "crypto"
      ? (quote.name || quote.symbol)
      : ((quote.name && quote.name !== quote.symbol) ? quote.name : "");
    return '<div class="mk-row is-' + dir + '" data-symbol="' + escapeHtml(quote.symbol) + '" data-kind="' + escapeHtml(quote.kind) + '">' +
      '<span class="mk-sym">' + escapeHtml(quote.symbol) + "</span>" +
      '<span class="mk-name">' + escapeHtml(label) + "</span>" +
      '<span class="mk-price">' + escapeHtml(price) + "</span>" +
      '<span class="mk-chg">' + escapeHtml(change) + "</span>" +
      '<span class="mk-pct">' + escapeHtml(pct) + "</span>" +
      "</div>";
  }

  function boardSummary(rows) {
    return rows.map(function (q) {
      if (q.error) return q.symbol + " " + q.error;
      if (q.pending) return q.symbol + " loading";
      return q.symbol + " " + formatPrice(q.price, q.kind) + " " + formatChange(q.change, q.kind) + " " + formatPct(q.pct);
    }).join(", ");
  }

  function statusLine(prefs, status) {
    var p = normalizePrefs(prefs);
    if (status && status.error) return status.error;
    if (p.stocks.length && !p.finnhubKey) return "Add a Finnhub key in Settings for stock prices.";
    if (status && status.loading) return "Updating prices…";
    return "";
  }

  function renderSlide(prefs, quotes, status) {
    var rows = rowsFromPrefs(prefs, quotes);
    var note = statusLine(prefs, status);
    var html = '<article class="markets-screen" data-id="' + MARKETS_SLIDE_ID + '" data-kind="markets" data-rows="' + rows.length + '">' +
      '<header class="mk-head"><span class="mk-tag">MKT</span><span class="mk-title">STOCKS &amp; CRYPTO</span>' +
      '<span class="mk-count">' + rows.length + "</span></header>" +
      '<div class="mk-labels"><span>SYM</span><span>NAME</span><span>PRICE</span><span>CHG</span><span>%</span></div>' +
      '<div class="mk-body">' + rows.map(rowHtml).join("") + "</div>";
    if (note) html += '<p class="mk-note">' + escapeHtml(note) + "</p>";
    html += '<span class="vh">' + escapeHtml(boardSummary(rows)) + "</span></article>";
    return html;
  }

  function renderGrid(prefs, quotes, status) {
    var rows = rowsFromPrefs(prefs, quotes);
    if (!rows.length) return "";
    var note = statusLine(prefs, status);
    var html = '<section class="markets-grid" aria-label="Followed stocks and crypto">' +
      '<h2 class="status-head"><span class="dot"></span>Markets (' + rows.length + ")</h2>" +
      '<div class="mk-grid-card">' +
      '<div class="mk-labels"><span>SYM</span><span>NAME</span><span>PRICE</span><span>CHG</span><span>%</span></div>' +
      rows.map(rowHtml).join("");
    if (note) html += '<p class="mk-note">' + escapeHtml(note) + "</p>";
    html += "</div></section>";
    return html;
  }

  function tickerRuns(prefs, quotes) {
    var rows = rowsFromPrefs(prefs, quotes);
    var runs = [];
    rows.forEach(function (q) {
      var color = "#ffb000";
      if (!q.pending && !q.error) {
        var dir = directionOf(q.change);
        color = dir === "up" ? "#00ff44" : dir === "down" ? "#ff2a2a" : "#ffb000";
      }
      var text = "  " + q.symbol + " ";
      if (q.pending) text += "…";
      else if (q.error) text += q.error.toUpperCase();
      else text += formatPrice(q.price, q.kind) + " " + formatChange(q.change, q.kind) + " " + formatPct(q.pct);
      runs.push({ t: text + "   •  ", c: color });
    });
    return runs;
  }

  function settingsCountText(prefs) {
    var p = normalizePrefs(prefs);
    return p.stocks.length + " of " + STOCK_LIMIT + " stocks · " + p.crypto.length + " of " + CRYPTO_LIMIT + " crypto";
  }

  return {
    STOCK_LIMIT: STOCK_LIMIT,
    CRYPTO_LIMIT: CRYPTO_LIMIT,
    MARKETS_SLIDE_ID: MARKETS_SLIDE_ID,
    STOCK_REFRESH_MS: STOCK_REFRESH_MS,
    CRYPTO_REFRESH_MS: CRYPTO_REFRESH_MS,
    POPULAR_STOCKS: POPULAR_STOCKS,
    CRYPTO_CATALOG: CRYPTO_CATALOG,
    normalizeStockSymbol: normalizeStockSymbol,
    normalizePrefs: normalizePrefs,
    hasFollows: hasFollows,
    addStock: addStock,
    removeStock: removeStock,
    addCrypto: addCrypto,
    removeCrypto: removeCrypto,
    cryptoById: cryptoById,
    directionOf: directionOf,
    formatPrice: formatPrice,
    formatChange: formatChange,
    formatPct: formatPct,
    parseFinnhubQuote: parseFinnhubQuote,
    parseCoinbaseStats: parseCoinbaseStats,
    finnhubQuoteUrl: finnhubQuoteUrl,
    finnhubSearchUrl: finnhubSearchUrl,
    coinbaseStatsUrl: coinbaseStatsUrl,
    parseSearchResults: parseSearchResults,
    localStockMatches: localStockMatches,
    rowsFromPrefs: rowsFromPrefs,
    renderSlide: renderSlide,
    renderGrid: renderGrid,
    tickerRuns: tickerRuns,
    settingsCountText: settingsCountText,
    emptyQuote: emptyQuote
  };
});
