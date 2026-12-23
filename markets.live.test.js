const test = require("node:test");
const assert = require("node:assert/strict");
const Markets = require("./markets.js");

async function getJson(url) {
  const res = await fetch(url, { headers: { "User-Agent": "cfb-scoreboard-markets-test" } });
  if (!res.ok) throw new Error(url.replace(/token=[^&]+/, "token=REDACTED") + " -> " + res.status);
  return res.json();
}

test("live Coinbase BTC stats parse into a crypto quote", { timeout: 20000 }, async () => {
  const data = await getJson(Markets.coinbaseStatsUrl("BTC"));
  const quote = Markets.parseCoinbaseStats("BTC", data);
  assert.equal(quote.error, "");
  assert.ok(quote.price > 0);
  assert.ok(Number.isFinite(quote.change));
  assert.ok(Number.isFinite(quote.pct));
});

test("live Finnhub AAPL quote uses c, d, dp, and pc when a key is provided", { timeout: 20000 }, async (t) => {
  const token = String(process.env.FINNHUB_TOKEN || "").trim();
  if (!token) {
    t.skip("FINNHUB_TOKEN is not set");
    return;
  }
  const data = await getJson(Markets.finnhubQuoteUrl("AAPL", token));
  assert.equal(typeof data.c, "number");
  assert.equal(typeof data.pc, "number");
  const quote = Markets.parseFinnhubQuote("AAPL", data);
  assert.equal(quote.error, "");
  assert.ok(quote.price > 0);
  const search = await getJson(Markets.finnhubSearchUrl("apple", token));
  const rows = Markets.parseSearchResults(search);
  assert.ok(rows.some((row) => row.symbol === "AAPL"));
});
