const test = require("node:test");
const assert = require("node:assert/strict");
const Markets = require("./markets.js");

test("stock symbols normalize and reject junk", () => {
  assert.equal(Markets.normalizeStockSymbol(" aapl "), "AAPL");
  assert.equal(Markets.normalizeStockSymbol("brk.b"), "BRK.B");
  assert.equal(Markets.normalizeStockSymbol("BINANCE:BTCUSDT"), "");
  assert.equal(Markets.normalizeStockSymbol(""), "");
  assert.equal(Markets.normalizeStockSymbol("TOOLONGNAME"), "");
});

test("users can follow at most 10 stocks and the limit is reported", () => {
  let prefs = Markets.normalizePrefs({});
  const symbols = ["AAPL", "MSFT", "GOOGL", "AMZN", "NVDA", "META", "TSLA", "JPM", "V", "DIS", "NKE"];
  symbols.slice(0, 10).forEach((sym) => {
    const result = Markets.addStock(prefs, sym);
    assert.equal(result.ok, true);
    prefs = result.prefs;
  });
  assert.equal(prefs.stocks.length, 10);
  const blocked = Markets.addStock(prefs, "NKE");
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "limit");
  assert.equal(blocked.prefs.stocks.length, 10);
  assert.equal(Markets.addStock(prefs, "AAPL").reason, "duplicate");
  prefs = Markets.removeStock(prefs, "DIS");
  assert.equal(prefs.stocks.length, 9);
  assert.equal(Markets.addStock(prefs, "NKE").ok, true);
});

test("crypto follows are capped at 5 coins from the catalog", () => {
  let prefs = Markets.normalizePrefs({});
  ["BTC", "ETH", "SOL", "XRP", "DOGE", "ADA"].forEach((id, i) => {
    const result = Markets.addCrypto(prefs, id);
    if (i < 5) {
      assert.equal(result.ok, true);
      prefs = result.prefs;
    } else {
      assert.equal(result.ok, false);
      assert.equal(result.reason, "limit");
    }
  });
  assert.deepEqual(prefs.crypto, ["BTC", "ETH", "SOL", "XRP", "DOGE"]);
  assert.equal(Markets.addCrypto(prefs, "NOTACOIN").reason, "invalid");
  prefs = Markets.removeCrypto(prefs, "ETH");
  assert.equal(Markets.addCrypto(prefs, "ADA").ok, true);
  assert.equal(Markets.CRYPTO_LIMIT, 5);
  assert.equal(Markets.STOCK_LIMIT, 10);
});

test("saved prefs drop extras, unknown coins, and keep the key only as a string", () => {
  const prefs = Markets.normalizePrefs({
    stocks: ["aapl", "AAPL", "msft", "nope!", "nvda", "amd", "tsla", "meta", "amzn", "googl", "dis", "nke"],
    crypto: ["btc", "ETH", "doge", "shib", "sol", "xrp", "ada"],
    finnhubKey: "  abc  ",
    enabled: true
  });
  assert.equal(prefs.stocks.length, 10);
  assert.deepEqual(prefs.stocks.slice(0, 3), ["AAPL", "MSFT", "NVDA"]);
  assert.deepEqual(prefs.crypto, ["BTC", "ETH", "DOGE", "SOL", "XRP"]);
  assert.equal(prefs.finnhubKey, "abc");
  assert.equal(Markets.hasFollows(prefs), true);
  assert.equal(Markets.hasFollows({ enabled: false, stocks: ["AAPL"] }), false);
});

test("Finnhub quote fields become price, change, and percent", () => {
  const quote = Markets.parseFinnhubQuote("AAPL", {
    c: 342.43, d: 0.89, dp: 0.2606, h: 343.1079, l: 340.38, o: 342.47, pc: 341.54, t: 1798059600
  });
  assert.equal(quote.symbol, "AAPL");
  assert.equal(quote.price, 342.43);
  assert.equal(quote.change, 0.89);
  assert.equal(quote.pct, 0.2606);
  assert.equal(quote.prevClose, 341.54);
  assert.equal(Markets.directionOf(quote.change), "up");
  assert.equal(Markets.formatPrice(quote.price, "stock"), "$342.43");
  assert.equal(Markets.formatChange(quote.change, "stock"), "+0.89");
  assert.equal(Markets.formatPct(quote.pct), "+0.26%");
});

test("a down quote is red-ready and unknown symbols error", () => {
  const down = Markets.parseFinnhubQuote("TSLA", { c: 100, d: -2.5, dp: -2.44, pc: 102.5, t: 1 });
  assert.equal(Markets.directionOf(down.change), "down");
  assert.equal(Markets.formatChange(down.change), "-2.50");
  assert.equal(Markets.formatPct(down.pct), "-2.44%");
  const missing = Markets.parseFinnhubQuote("ZZZZ", { c: 0, d: null, dp: null, h: 0, l: 0, o: 0, pc: 0, t: 0 });
  assert.equal(missing.error, "Unknown symbol");
});

test("Coinbase stats become a crypto quote with 24h change", () => {
  const quote = Markets.parseCoinbaseStats("BTC", {
    open: "47981.45", high: "49500", low: "46073.1", last: "46875.65", volume: "15319"
  });
  assert.equal(quote.symbol, "BTC");
  assert.equal(quote.kind, "crypto");
  assert.equal(quote.price, 46875.65);
  assert.ok(quote.change < 0);
  assert.ok(quote.pct < 0);
  assert.equal(Markets.formatPrice(quote.price, "crypto"), "$46,875.65");
  assert.equal(Markets.coinbaseStatsUrl("BTC"), "https://api.exchange.coinbase.com/products/BTC-USD/stats");
});

test("slide and grid HTML show symbol, price, change, percent, and up/down classes", () => {
  const prefs = Markets.normalizePrefs({ stocks: ["AAPL", "TSLA"], crypto: ["BTC"], finnhubKey: "secret-key" });
  const quotes = [
    Markets.parseFinnhubQuote("AAPL", { c: 342.43, d: 0.89, dp: 0.26, pc: 341.54, t: 1 }),
    Markets.parseFinnhubQuote("TSLA", { c: 100, d: -2.5, dp: -2.44, pc: 102.5, t: 1 }),
    Markets.parseCoinbaseStats("BTC", { open: "100", last: "110", high: "120", low: "90" })
  ];
  const slide = Markets.renderSlide(prefs, quotes, {});
  assert.match(slide, /class="markets-screen"/);
  assert.match(slide, /AAPL/);
  assert.match(slide, /\$342\.43/);
  assert.match(slide, /\+0\.89/);
  assert.match(slide, /\+0\.26%/);
  assert.match(slide, /mk-row is-up/);
  assert.match(slide, /mk-row is-down/);
  assert.match(slide, /BTC/);
  assert.doesNotMatch(slide, /secret-key/);
  const grid = Markets.renderGrid(prefs, quotes, {});
  assert.match(grid, /class="markets-grid"/);
  assert.match(grid, /TSLA/);
  const runs = Markets.tickerRuns(prefs, quotes);
  assert.equal(runs.length, 3);
  assert.match(runs[0].t, /AAPL/);
  assert.equal(runs[0].c, "#00ff44");
  assert.equal(runs[1].c, "#ff2a2a");
});

test("Finnhub URLs put the token in the query string and never in HTML", () => {
  const url = Markets.finnhubQuoteUrl("AAPL", "abc123");
  assert.equal(url, "https://finnhub.io/api/v1/quote?symbol=AAPL&token=abc123");
  assert.match(Markets.finnhubSearchUrl("apple", "abc123"), /\/search\?q=apple&exchange=US&token=abc123/);
  const html = Markets.renderSlide({ stocks: ["AAPL"], finnhubKey: "abc123" }, [], {});
  assert.doesNotMatch(html, /abc123/);
  assert.match(html, /Add a Finnhub key|AAPL/);
});

test("search results keep US listings and local matches cover popular names", () => {
  const rows = Markets.parseSearchResults({
    result: [
      { description: "Apple Inc.", displaySymbol: "AAPL", symbol: "AAPL", type: "Common Stock" },
      { description: "Apple Inc.", displaySymbol: "AAPL", symbol: "AAPL", type: "Common Stock" },
      { description: "Bitcoin", displaySymbol: "BINANCE:BTCUSDT", symbol: "BINANCE:BTCUSDT", type: "Crypto" }
    ]
  });
  assert.deepEqual(rows.map((r) => r.symbol), ["AAPL"]);
  assert.ok(Markets.localStockMatches("app").some((r) => r.symbol === "AAPL"));
  assert.equal(Markets.settingsCountText({ stocks: ["AAPL"], crypto: ["BTC"] }), "1 of 10 stocks · 1 of 5 crypto");
});
