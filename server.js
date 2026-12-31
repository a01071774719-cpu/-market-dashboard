'use strict';

/**
 * 시장 동향 대시보드 - 백엔드 프록시 서버
 *
 * 브라우저에서 Yahoo Finance 를 직접 부르면 CORS 에 막히므로,
 * 이 서버가 서버 사이드에서 Yahoo chart API 를 호출해 프론트로 넘겨준다.
 * (공개 CORS 프록시는 쓰지 않고 직접 구현)
 */

const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 5173;

// Yahoo 는 User-Agent 가 없으면 종종 거부하므로 브라우저처럼 위장한다.
const YH_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
    '(KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
  Accept: 'application/json,text/plain,*/*',
  'Accept-Language': 'en-US,en;q=0.9',
};

// 한 호스트가 실패하면 다른 호스트로 재시도한다.
const HOSTS = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];

async function fetchYahooChart(symbol, range, interval) {
  let lastErr;
  for (const host of HOSTS) {
    // range 가 {period1,period2}(초) 객체면 기간을 직접 지정한다(range=max 는 일봉이 아니라 월봉으로 줄여 주기 때문).
    const rangeQs =
      range && typeof range === 'object'
        ? `period1=${range.period1}&period2=${range.period2}`
        : `range=${encodeURIComponent(range)}`;
    const url =
      `https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}` +
      `?${rangeQs}&interval=${encodeURIComponent(interval)}` +
      `&includePrePost=true`;
    try {
      const res = await fetch(url, { headers: YH_HEADERS });
      if (!res.ok) {
        lastErr = new Error(`Yahoo HTTP ${res.status}`);
        continue;
      }
      const json = await res.json();
      if (json && json.chart && json.chart.error) {
        lastErr = new Error(json.chart.error.description || 'Yahoo error');
        continue;
      }
      if (!json || !json.chart || !json.chart.result || !json.chart.result[0]) {
        lastErr = new Error('빈 응답');
        continue;
      }
      return json;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('fetch 실패');
}

function parseChart(json) {
  const r = json.chart.result[0];
  const meta = r.meta || {};
  const ts = r.timestamp || [];
  const quote =
    (r.indicators && r.indicators.quote && r.indicators.quote[0]) || {};
  const opens = quote.open || [];
  const highs = quote.high || [];
  const lows = quote.low || [];
  const closes = quote.close || [];

  // 캔들스틱용 OHLC. 하나라도 null/비유한값이면 그 지점은 건너뛴다.
  const series = [];
  for (let i = 0; i < ts.length; i++) {
    const o = opens[i];
    const h = highs[i];
    const l = lows[i];
    const c = closes[i];
    if (
      o == null || h == null || l == null || c == null ||
      !isFinite(o) || !isFinite(h) || !isFinite(l) || !isFinite(c)
    ) {
      continue;
    }
    series.push({ time: ts[i], open: o, high: h, low: l, close: c });
  }

  return {
    symbol: meta.symbol,
    currency: meta.currency,
    price: meta.regularMarketPrice,
    previousClose:
      meta.chartPreviousClose != null
        ? meta.chartPreviousClose
        : meta.previousClose,
    marketTime: meta.regularMarketTime, // epoch 초 - 데이터 신선도 판단용
    exchangeTz: meta.exchangeTimezoneName,
    dayHigh: meta.regularMarketDayHigh,
    dayLow: meta.regularMarketDayLow,
    tradingStart: meta.currentTradingPeriod && meta.currentTradingPeriod.regular ? meta.currentTradingPeriod.regular.start : null,
    tradingEnd: meta.currentTradingPeriod && meta.currentTradingPeriod.regular ? meta.currentTradingPeriod.regular.end : null,
    series,
    fetchedAt: Math.floor(Date.now() / 1000),
  };
}

// 야후에는 2년물 만기수익률을 정확히 주는 상시 티커가 없다(^TNX/^TYX/^FVX 는 각 10/30/5년물 전용).
// 2YY=F(CBOT 2년물 수익률 선물)는 거래량이 거의 없어 며칠씩 stale 한 값이 나오는 문제가 확인되어,
// 미국 재무부 공식 일일 수익률 곡선(전일 종가 기준, 정확도 보장)을 2년물 카드와 수익률 곡선 그래프의
// 공통 소스로 사용한다.
const TREASURY_MATURITIES = [
  { key: '1m', label: '1개월', csvHeader: '1 Mo' },
  { key: '1.5m', label: '1.5개월', csvHeader: '1.5 Month' },
  { key: '2m', label: '2개월', csvHeader: '2 Mo' },
  { key: '3m', label: '3개월', csvHeader: '3 Mo' },
  { key: '4m', label: '4개월', csvHeader: '4 Mo' },
  { key: '6m', label: '6개월', csvHeader: '6 Mo' },
  { key: '1y', label: '1년', csvHeader: '1 Yr' },
  { key: '2y', label: '2년', csvHeader: '2 Yr' },
  { key: '3y', label: '3년', csvHeader: '3 Yr' },
  { key: '5y', label: '5년', csvHeader: '5 Yr' },
  { key: '7y', label: '7년', csvHeader: '7 Yr' },
  { key: '10y', label: '10년', csvHeader: '10 Yr' },
  { key: '20y', label: '20년', csvHeader: '20 Yr' },
  { key: '30y', label: '30년', csvHeader: '30 Yr' },
];

function parseTreasuryCsv(csv) {
  const lines = csv.trim().split('\n');
  const header = lines[0].split(',').map((h) => h.replace(/"/g, '').trim());
  const colIndex = TREASURY_MATURITIES.map((m) => header.indexOf(m.csvHeader));

  const rows = [];
  for (const line of lines.slice(1)) {
    const cells = line.split(',').map((c) => c.replace(/"/g, '').trim());
    const dateParts = (cells[0] || '').split('/');
    if (dateParts.length !== 3) continue;
    const [mm, dd, yyyy] = dateParts;
    const date = Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd));

    const values = {};
    TREASURY_MATURITIES.forEach((m, i) => {
      const idx = colIndex[i];
      const raw = idx >= 0 ? cells[idx] : '';
      values[m.key] = raw ? parseFloat(raw) : null;
    });
    rows.push({ date, dateStr: cells[0], values });
  }
  return rows; // CSV 순서 그대로: 최신 날짜가 맨 앞
}

async function fetchTreasuryYearCsv(year) {
  const url =
    `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${year}/all` +
    `?type=daily_treasury_yield_curve&field_tdr_date_value=${year}&page&_format=csv`;
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!res.ok) throw new Error(`Treasury HTTP ${res.status} (${year})`);
  return parseTreasuryCsv(await res.text());
}

// 하루 1회만 갱신되면 충분하므로 24시간 캐싱한다.
const YIELD_CURVE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
let yieldCurveCache = null; // { at, rows }

async function getYieldCurveRows() {
  if (yieldCurveCache && Date.now() - yieldCurveCache.at < YIELD_CURVE_CACHE_TTL_MS) {
    return yieldCurveCache.rows;
  }
  const nowYear = new Date().getFullYear();
  const [curYearRows, prevYearRows] = await Promise.all([
    fetchTreasuryYearCsv(nowYear).catch(() => []), // 새해 첫 영업일 전에는 올해 파일이 404 — 작년 것만으로 보여 준다
    fetchTreasuryYearCsv(nowYear - 1).catch(() => []),
  ]);
  const rows = [...curYearRows, ...prevYearRows].sort((a, b) => b.date - a.date);
  if (rows.length === 0) throw new Error('재무부 데이터가 비어 있음');
  yieldCurveCache = { at: Date.now(), rows };
  return rows;
}

// rows 는 최신순(내림차순) 정렬되어 있다고 가정 — target 이하인 첫 행을 반환.
function findRowOnOrBefore(rows, targetDate) {
  for (const r of rows) {
    if (r.date <= targetDate) return r;
  }
  return rows[rows.length - 1] || null;
}

async function getUsTreasury2Y() {
  const rows = await getYieldCurveRows();
  const latest = rows[0];
  const prev = rows[1] || latest;
  return {
    price: latest.values['2y'],
    previousClose: prev.values['2y'],
    marketTime: Math.floor(latest.date / 1000),
  };
}

// GET /api/chart?symbol=^TNX&range=1d&interval=5m
app.get('/api/chart', async (req, res) => {
  const symbol = req.query.symbol;
  const range = req.query.range || '1d';
  const interval = req.query.interval || '5m';
  if (!symbol) return res.status(400).json({ error: 'symbol 파라미터 필요' });

  try {
    if (symbol === 'US2Y=TREASURY') {
      const t = await getUsTreasury2Y();
      res.set('Cache-Control', 'no-store');
      return res.json({
        symbol,
        currency: 'USD',
        price: t.price,
        previousClose: t.previousClose,
        marketTime: t.marketTime,
        exchangeTz: 'America/New_York',
        dayHigh: t.price,
        dayLow: t.price,
        series: [
          {
            time: t.marketTime,
            open: t.previousClose,
            high: Math.max(t.price, t.previousClose),
            low: Math.min(t.price, t.previousClose),
            close: t.price,
          },
        ],
        source: 'us-treasury',
        fetchedAt: Math.floor(Date.now() / 1000),
      });
    }

    const json = await fetchYahooChart(symbol, range, interval);
    res.set('Cache-Control', 'no-store');
    res.json(parseChart(json));
  } catch (e) {
    res.status(502).json({ error: String((e && e.message) || e), symbol });
  }
});

// GET /api/treasury-yield-curve — 미국 재무부 공식 일일 수익률 곡선(오늘/1개월 전/1년 전 비교)
app.get('/api/treasury-yield-curve', async (_req, res) => {
  try {
    const rows = await getYieldCurveRows();
    const latest = rows[0];
    const oneMonthAgo = findRowOnOrBefore(rows, latest.date - 30 * 24 * 3600 * 1000);
    const oneYearAgo = findRowOnOrBefore(rows, latest.date - 365 * 24 * 3600 * 1000);

    const toCurve = (row) =>
      row && TREASURY_MATURITIES.map((m) => ({ key: m.key, label: m.label, value: row.values[m.key] }));

    const spread10y2y =
      latest.values['10y'] != null && latest.values['2y'] != null
        ? Math.round((latest.values['10y'] - latest.values['2y']) * 100) / 100
        : null;

    res.set('Cache-Control', 'no-store');
    res.json({
      maturities: TREASURY_MATURITIES.map((m) => ({ key: m.key, label: m.label })),
      latest: { date: latest.dateStr, curve: toCurve(latest) },
      oneMonthAgo: oneMonthAgo ? { date: oneMonthAgo.dateStr, curve: toCurve(oneMonthAgo) } : null,
      oneYearAgo: oneYearAgo ? { date: oneYearAgo.dateStr, curve: toCurve(oneYearAgo) } : null,
      spread10y2y,
      source: 'us-treasury',
      fetchedAt: Math.floor(Date.now() / 1000),
    });
  } catch (e) {
    res.status(502).json({ error: String((e && e.message) || e) });
  }
});


// GET /api/t10y2y — 미국 장단기 금리차(10년−2년, FRED T10Y2Y 와 같은 값). 최근 약 2년.
//  · 과거는 저장소 파일(data/t10y2y-base.json: 드라이브 T10Y2Y.csv, FRED 자료)
//  · 그 이후 날짜는 이미 쓰는 재무부 일일 수익률(10년−2년)로 이어 붙인다. FRED 도 재무부 값으로 같은 계산을 한다.
//  · 겹치는 날짜는 두 값을 비교해 차이(overlapMaxDiff)를 알려 준다.
let t10y2yBase = null;
app.get('/api/t10y2y', async (_req, res) => {
  try {
    if (!t10y2yBase) t10y2yBase = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 't10y2y-base.json'), 'utf8'));
    const base = t10y2yBase;
    const baseMap = new Map(base.map((r) => [r[0], r[1]]));
    let tail = [], tailError = null, overlapMaxDiff = null, overlapN = 0;
    try {
      const rows = await getYieldCurveRows();
      for (const r of rows) {
        const a = r.values['10y'], b = r.values['2y'];
        if (a == null || b == null) continue;
        const d = new Date(r.date).toISOString().slice(0, 10);
        const v = Math.round((a - b) * 100) / 100;
        if (baseMap.has(d)) {
          overlapN++;
          overlapMaxDiff = Math.max(overlapMaxDiff || 0, Math.abs(baseMap.get(d) - v));
        } else if (d > base[base.length - 1][0]) tail.push([d, v]);
      }
      tail.sort((x, y) => (x[0] < y[0] ? -1 : 1));
    } catch (e) {
      tailError = String((e && e.message) || e);
    }
    const all = base.concat(tail);
    const lastD = all[all.length - 1][0];
    const cut = new Date(Date.parse(lastD + 'T00:00:00Z') - 2 * 365 * 86400e3).toISOString().slice(0, 10);
    res.set('Cache-Control', 'no-store');
    res.json({
      rows: all.filter((r) => r[0] >= cut), lastDate: lastD, last: all[all.length - 1][1],
      tailCount: tail.length, tailError, overlapN, overlapMaxDiff,
      source: 'FRED T10Y2Y(드라이브 자료) + 재무부 일일 수익률',
    });
  } catch (e) {
    res.status(502).json({ error: String((e && e.message) || e) });
  }
});

// GET /api/credit — 신용 탭: 하이일드 스프레드(FRED BAMLH0A0HYM2), CCC 등급 스프레드(BAMLH0A3HYC = CCC 금리 − 국채 금리), MOVE 지수(야후 ^MOVE).
//  · 각각 따로 받아서 하나가 실패해도 나머지는 보여 준다. 30분 캐시, 실패하면 직전 값을 그대로 쓰고 error 로 알린다.
const CREDIT_SERIES = [
  { key: 'hy', name: '하이일드 스프레드', unit: '%p', fred: 'BAMLH0A0HYM2' },
  { key: 'ccc', name: 'CCC 등급 스프레드', unit: '%p', fred: 'BAMLH0A3HYC' },
  { key: 'move', name: 'MOVE 지수', unit: '', yahoo: '^MOVE' },
];
const creditCache = {};
async function creditLive(sr) {
  let rows = [];
  if (sr.fred) {
    let lastErr;
    for (let t = 0; t < 2; t++) { // FRED 는 가끔 한 번 끊기므로 한 번 더 시도
      try {
        const res = await fetch(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${sr.fred}`, { headers: { 'User-Agent': 'market-dashboard/1.0' }, signal: AbortSignal.timeout(12000) });
        if (!res.ok) throw new Error('FRED HTTP ' + res.status);
        const txt = await res.text();
        for (const line of txt.trim().split('\n').slice(1)) {
          const [d, v] = line.split(',');
          const n = parseFloat(v);
          if (/^\d{4}-\d\d-\d\d$/.test(d) && isFinite(n)) rows.push([d, n]);
        }
        lastErr = null; break;
      } catch (e) { lastErr = e; rows = []; }
    }
    if (lastErr) throw lastErr;
  } else {
    const j = await fetchYahooChart(sr.yahoo, '1y', '1d');
    const r = j.chart.result[0];
    const ts = r.timestamp || [], cl = r.indicators.quote[0].close || [];
    for (let i = 0; i < ts.length; i++) {
      if (cl[i] == null) continue;
      rows.push([new Date(ts[i] * 1000).toISOString().slice(0, 10), Math.round(cl[i] * 100) / 100]);
    }
  }
  if (rows.length < 20) throw new Error('데이터가 너무 적음');
  return rows;
}
// 저장해 둔 과거(data/credit-base.json) + 받아 온 최신 값을 날짜로 합친다(겹치면 새로 받은 값 우선).
// 그래서 FRED·야후가 통째로 막혀도 차트는 비지 않는다.
let creditBase = null;
function creditMerge(key, live) {
  if (!creditBase) { try { creditBase = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'credit-base.json'), 'utf8')); } catch (_) { creditBase = {}; } }
  const m = new Map((creditBase[key] || []).map((r) => [r[0], r[1]]));
  for (const r of live || []) m.set(r[0], r[1]);
  const all = [...m.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1));
  if (!all.length) return [];
  const cut = new Date(Date.parse(all[all.length - 1][0] + 'T00:00:00Z') - 3 * 365 * 86400e3).toISOString().slice(0, 10);
  return all.filter((r) => r[0] >= cut);
}
app.get('/api/credit', async (_req, res) => {
  const now = Date.now();
  const out = {};
  await Promise.all(CREDIT_SERIES.map(async (sr) => {
    const c = creditCache[sr.key];
    if (c && now - c.at < 30 * 60e3) { out[sr.key] = { name: sr.name, unit: sr.unit, rows: c.rows }; return; }
    try {
      const rows = creditMerge(sr.key, await creditLive(sr));
      creditCache[sr.key] = { rows, at: now };
      out[sr.key] = { name: sr.name, unit: sr.unit, rows };
    } catch (e) {
      const rows = (c && c.rows) || creditMerge(sr.key, []);
      out[sr.key] = { name: sr.name, unit: sr.unit, rows, error: String((e && e.message) || e), stale: rows.length > 0 };
    }
  }));
  res.set('Cache-Control', 'no-store');
  res.json(out);
});

// GET /api/macro — 경제지표판: 아침 시황에서 매일 보는 FRED 9개를 한 화면에. 30분 캐시, 실패하면 저장해 둔 값(data/macro-base.json)·직전 값으로 계속 보여 준다.
const MACRO_SERIES = [
  { key: 'hy', fred: 'BAMLH0A0HYM2', name: '신용 스프레드 (하이일드)', group: '신용·대출', unit: '%p', dec: 2, scale: 1, freq: '매일',
    note: '위험한 회사채(하이일드)가 국채보다 더 얹어 주는 금리. 클수록 회사채 시장이 불안. 보통 3~4, 5 넘으면 경계, 8~10 이상은 위기급.' },
  { key: 'sloos', fred: 'DRTSCILM', name: '은행 대출 태도 (기업 대출)', group: '신용·대출', unit: '%', dec: 1, scale: 1, freq: '분기',
    note: '대기업·중견기업 대출 기준을 "강화"했다는 은행이 "완화"했다는 은행보다 몇 %p 많은지. 0보다 클수록 은행이 대출을 조이는 중. 20~30 넘으면 경기 침체 앞두고 자주 나옴.' },
  { key: 'delinq', fred: 'DRALACBS', name: '대출 연체율 (전체 대출)', group: '신용·대출', unit: '%', dec: 2, scale: 1, freq: '분기',
    note: '미국 은행 전체 대출 중 연체된 비율. 오르면 빚 갚기 힘든 사람·기업이 늘고 있다는 뜻.' },
  { key: 't10y2y', fred: 'T10Y2Y', name: '장단기 금리차 (10년−2년)', group: '금리', unit: '%p', dec: 2, scale: 1, freq: '매일',
    note: '미국 10년물 금리 − 2년물 금리. 0 아래로 내려가면(역전) 경기 침체 신호로 자주 봄. 역전이 풀리며 다시 오를 때 침체가 오는 경우도 많음.' },
  { key: 'dgs10', fred: 'DGS10', name: '미국 10년물 금리', group: '금리', unit: '%', dec: 2, scale: 1, freq: '매일',
    note: '미국 정부가 10년 빌릴 때 내는 금리. 전 세계 금리의 기준. 빠르게 오르면 주식·채권·부동산 모두 부담.' },
  { key: 'mortgage', fred: 'MORTGAGE30US', name: '모기지 금리 (30년 고정)', group: '금리', unit: '%', dec: 2, scale: 1, freq: '주 1회(목)',
    note: '미국에서 집 살 때 빌리는 30년 대출 금리. 높을수록 집 거래와 부동산이 얼어붙음.' },
  { key: 'sofr', fred: 'SOFR', name: 'SOFR (하루짜리 담보 금리)', group: '금리', unit: '%', dec: 2, scale: 1, freq: '매일',
    note: '미국 금융회사끼리 국채를 맡기고 하루 빌리는 금리. 기준금리 위로 튀면 시중에 달러가 모자란다는 신호.' },
  { key: 'reserves', fred: 'WRESBAL', name: '은행 지급준비금 (지준 잔액)', group: '유동성', unit: '조 달러', dec: 3, scale: 1e6, freq: '주 1회(수)',
    note: '은행들이 연준에 맡겨 둔 돈. 줄어들수록 시중 달러가 빡빡해짐. 3조 달러 아래로 내려가면 자금 시장이 불안해지는 경우가 있었음.' },
  { key: 'tga', fred: 'WDTGAL', name: 'TGA 잔고 (재무부 통장)', group: '유동성', unit: '조 달러', dec: 3, scale: 1e6, freq: '주 1회(수)',
    note: '미국 재무부가 연준에 둔 현금. 이 돈이 늘면 시중 돈이 재무부로 빨려 들어가 유동성이 줄고, 줄면 시중에 풀림.' },
  { key: 'repo', fred: 'RPONTTLD', name: '레포 (연준 임시 대출)', group: '유동성', unit: '십억 달러', dec: 3, scale: 1, freq: '매일',
    note: '연준이 금융회사에 국채를 담보로 하루 빌려준 돈. 평소엔 거의 0. 갑자기 커지면 시중에 돈이 모자라 연준이 급히 푼 것.' },
];
const macroCache = {};
let macroBase = null;
async function macroLive(sr, since) {
  let lastErr;
  for (let t = 0; t < 2; t++) {
    try {
      const res = await fetch(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${sr.fred}&cosd=${since || new Date(Date.now() - 6 * 365 * 86400e3).toISOString().slice(0, 10)}`, { headers: { 'User-Agent': 'market-dashboard/1.0' }, signal: AbortSignal.timeout(12000) });
      if (!res.ok) throw new Error('FRED HTTP ' + res.status);
      const rows = [];
      for (const line of (await res.text()).trim().split('\n').slice(1)) {
        const [d, v] = line.split(',');
        const n = parseFloat(v);
        if (/^\d{4}-\d\d-\d\d$/.test(d) && isFinite(n)) rows.push([d, Math.round((n / sr.scale) * 1e4) / 1e4]);
      }
      if (rows.length < 3) throw new Error('데이터가 너무 적음');
      return rows;
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}
function macroMerge(key, live) {
  if (!macroBase) { try { macroBase = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'macro-base.json'), 'utf8')); } catch (_) { macroBase = {}; } }
  const m = new Map((macroBase[key] || []).map((r) => [r[0], r[1]]));
  for (const r of live || []) m.set(r[0], r[1]);
  return [...m.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1));
}
// 미국 10년물 금리는 FRED(DGS10)가 하루쯤 늦게 올려서, 그 뒤 날짜는 재무부 공식 일일 수익률(FRED 가 쓰는 원본)로 이어 붙인다.
let macroTreasuryCache = null;
async function macroTreasury10y(lastDate) {
  if (!macroTreasuryCache || Date.now() - macroTreasuryCache.at > 20 * 60e3) {
    const y = new Date().getUTCFullYear(); // 연초엔 작년 12월 말 값이 작년 파일에 있으므로 두 해를 다 읽는다
    const rows = (await Promise.all([fetchTreasuryYearCsv(y).catch(() => []), fetchTreasuryYearCsv(y - 1).catch(() => [])])).flat();
    if (!rows.length) throw new Error('재무부 자료 없음');
    macroTreasuryCache = { at: Date.now(), rows };
  }
  return macroTreasuryCache.rows
    .filter((r) => r.values['10y'] != null)
    .map((r) => [new Date(r.date).toISOString().slice(0, 10), r.values['10y']])
    .filter((r) => r[0] > lastDate)
    .sort((x, y) => (x[0] < y[0] ? -1 : 1));
}
// SOFR: 뉴욕 연준 공식 값(FRED 는 이걸 옮겨 적음). TGA: 재무부 일일 재무제표의 일별 잔고(FRED 는 수요일 값만 주 1회). 둘 다 실패하면 FRED 값 그대로.
async function macroNyFedSofr(lastDate) {
  const r = await fetch('https://markets.newyorkfed.org/api/rates/secured/sofr/last/5.json', { headers: { 'User-Agent': 'market-dashboard/1.0' }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error('NY Fed HTTP ' + r.status);
  return ((await r.json()).refRates || []).filter((x) => x.type === 'SOFR' && /^\d{4}-\d\d-\d\d$/.test(x.effectiveDate) && isFinite(x.percentRate) && x.effectiveDate > lastDate)
    .map((x) => [x.effectiveDate, Math.round(x.percentRate * 1e4) / 1e4]).sort((p, q) => (p[0] < q[0] ? -1 : 1));
}
async function macroDailyTga(lastDate) {
  const u = 'https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/dts/operating_cash_balance?fields=record_date,account_type,open_today_bal&filter=' + encodeURIComponent('account_type:eq:Treasury General Account (TGA) Closing Balance') + '&sort=-record_date&page[size]=3';
  const r = await fetch(u, { headers: { 'User-Agent': 'market-dashboard/1.0' }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error('Fiscal Data HTTP ' + r.status);
  const row = ((await r.json()).data || []).map((x) => [x.record_date, Math.round((parseFloat(x.open_today_bal) / 1e6) * 1e4) / 1e4]).filter((x) => /^\d{4}-\d\d-\d\d$/.test(x[0]) && isFinite(x[1]) && x[0] > lastDate).sort((p, q) => (p[0] < q[0] ? -1 : 1));
  return row.slice(-1); // 가장 최근 하루만 붙인다(주간 선 뒤에 최신 한 점)
}
async function macroAddTreasury(key, rows) {
  if (!rows.length) return rows;
  const last = rows[rows.length - 1];
  // 엉킴 방지: 새로 붙일 값이 FRED 마지막 값과 너무 다르면(단위 오류 등) 붙이지 않고 FRED 값 그대로 둔다.
  const limit = { dgs10: 0.6, sofr: 0.5 }; // %p 차이 한도
  try {
    let add = [];
    if (key === 'dgs10') add = await macroTreasury10y(last[0]);
    else if (key === 'sofr') add = await macroNyFedSofr(last[0]);
    else if (key === 'tga') add = await macroDailyTga(last[0]);
    add = add.filter((r) => isFinite(r[1]) && r[0] > last[0]);
    let prev = last[1];
    for (const r of add) {
      const bad = key === 'tga' ? (prev > 0 && Math.abs(r[1] / prev - 1) > 0.6) : Math.abs(r[1] - prev) > limit[key];
      if (bad) return rows;
      prev = r[1];
    }
    return rows.concat(add);
  } catch (_) { /* 실패하면 FRED 값 그대로 */ }
  return rows;
}
const macroFullCache = {};
app.get('/api/macro', async (req, res) => {
  const now = Date.now();
  if (req.query.full) {
    // 한 지표만 2000년부터 전체 기간을 받아 간다("전체" 버튼을 눌렀을 때만).
    const sr = MACRO_SERIES.find((x) => x.key === String(req.query.full));
    if (!sr) return res.status(404).json({ error: 'unknown key' });
    const c = macroFullCache[sr.key];
    res.set('Cache-Control', 'no-store');
    if (c && now - c.at < 30 * 60e3) return res.json({ key: sr.key, rows: c.rows });
    try {
      const rows = await macroAddTreasury(sr.key, macroMerge(sr.key, await macroLive(sr, '2000-01-01')));
      macroFullCache[sr.key] = { rows, at: now };
      return res.json({ key: sr.key, rows });
    } catch (e) { return res.status(502).json({ error: String((e && e.message) || e) }); }
  }
  if (req.query.fresh) { for (const k of Object.keys(macroCache)) delete macroCache[k]; macroTreasuryCache = null; } // 점검용: 캐시를 버리고 새로 받는다
  const items = await Promise.all(MACRO_SERIES.map(async (sr) => {
    const meta = { key: sr.key, code: sr.fred, name: sr.name, group: sr.group, unit: sr.unit, dec: sr.dec, freq: sr.freq, note: sr.note };
    const c = macroCache[sr.key];
    if (c && now - c.at < 30 * 60e3) return { ...meta, rows: c.rows };
    try {
      const rows = await macroAddTreasury(sr.key, macroMerge(sr.key, await macroLive(sr)));
      macroCache[sr.key] = { rows, at: now };
      return { ...meta, rows };
    } catch (e) {
      const rows = (c && c.rows) || macroMerge(sr.key, []);
      return { ...meta, rows, error: String((e && e.message) || e), stale: rows.length > 0 };
    }
  }));
  res.set('Cache-Control', 'no-store');
  res.json({ items, today: new Date().toISOString().slice(0, 10) });
});

// GET /api/fred?id=코드 — 경제지표 탭의 "더 찾아보기": FRED 의 아무 지표(코드)나 2000년부터 받아 온다. 30분 캐시. 읽기 전용.
const fredAnyCache = new Map();
app.get('/api/fred', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const id = String(req.query.id || '').trim().toUpperCase();
  if (!/^[A-Z0-9_]{2,40}$/.test(id)) return res.status(400).json({ error: '코드는 영어 대문자·숫자만 (예: CPIAUCSL)' });
  const c = fredAnyCache.get(id);
  if (c && Date.now() - c.at < 30 * 60e3) return res.json(c.out);
  try {
    const r = await fetch(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=2000-01-01`, { headers: { 'User-Agent': 'market-dashboard/1.0' }, signal: AbortSignal.timeout(15000) });
    if (r.status === 400 || r.status === 404) return res.status(404).json({ error: '그런 코드가 FRED 에 없어요' });
    if (!r.ok) throw new Error('FRED HTTP ' + r.status);
    const rows = [];
    for (const line of (await r.text()).trim().split('\n').slice(1)) {
      const [d, v] = line.split(',');
      const n = parseFloat(v);
      if (/^\d{4}-\d\d-\d\d$/.test(d) && isFinite(n)) rows.push([d, n]);
    }
    if (rows.length < 3) return res.status(404).json({ error: '받을 값이 거의 없는 코드예요' });
    const gaps = [];
    for (let i = 1; i < rows.length; i++) gaps.push((Date.parse(rows[i][0]) - Date.parse(rows[i - 1][0])) / 864e5);
    gaps.sort((a, b) => a - b);
    const g = gaps[gaps.length >> 1];
    const freq = g <= 4 ? '매일' : g <= 10 ? '주 1회' : g <= 40 ? '월 1회' : '분기';
    const out = { id, rows, freq };
    if (fredAnyCache.size > 60) fredAnyCache.delete(fredAnyCache.keys().next().value);
    fredAnyCache.set(id, { at: Date.now(), out });
    res.json(out);
  } catch (e) { res.status(502).json({ error: String((e && e.message) || e) }); }
});

// GET /api/stock-live-any?ticker= — 검색·관심종목 차트용: 오늘(진행 중) 봉을 화면에만 덮어 그리게 한다. 저장 안 함. 종목별 60초 저장.
const liveAnyCache = new Map();
app.get('/api/stock-live-any', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const t = String(req.query.ticker || '').trim().toUpperCase();
  if (!/^[A-Z0-9.^=\-]{1,16}$/.test(t)) return res.status(400).json({ error: 'bad ticker' });
  try {
    let c = liveAnyCache.get(t);
    if (!c || Date.now() - c.at > 60 * 1000) {
      const j = await fetchYahooChart(t, '5d', '1d');
      const r = j.chart.result[0], q = r.indicators.quote[0], meta = r.meta || {};
      const tz = meta.exchangeTimezoneName || 'Asia/Seoul';
      const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
      let last = null;
      for (let i = 0; i < r.timestamp.length; i++) {
        const o = q.open[i], h = q.high[i], l = q.low[i], cl = q.close[i];
        if ([o, h, l, cl].every((x) => x != null && isFinite(x) && x > 0)) last = { date: fmt.format(new Date(r.timestamp[i] * 1000)), open: o, high: h, low: l, price: cl };
      }
      const now = Math.floor(Date.now() / 1000), reg = meta.currentTradingPeriod && meta.currentTradingPeriod.regular;
      const open = !!(reg && now >= reg.start && now < reg.end);
      c = { at: Date.now(), out: last ? { state: open ? 'open' : 'closed', ...last, marketTime: meta.regularMarketTime || now, delaySec: /\.(KS|KQ)$/.test(t) ? 1200 : 60 } : { state: 'closed' } };
      if (liveAnyCache.size > 60) liveAnyCache.delete(liveAnyCache.keys().next().value);
      liveAnyCache.set(t, c);
    }
    res.json(c.out);
  } catch (e) { res.status(502).json({ error: String((e && e.message) || e) }); }
});

app.get('/api/health', (_req, res) => res.json({ ok: true }));

// 자동 점검(읽기 전용)이 들어올 수 있도록 허용
app.get('/robots.txt', (_req, res) => res.type('text/plain').send('User-agent: *\nAllow: /\n'));

// ---- 공통 JSON fetch 헬퍼 --------------------------------------------------
async function fetchJson(url, opts = {}) {
  const timeoutMs = opts.timeoutMs || 8000;
  const headers = { ...YH_HEADERS, ...(opts.headers || {}) };
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: ctrl.signal });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      err.retryAfter = +res.headers.get('retry-after') || 0;
      try { err.body = (await res.text()).replace(/\s+/g, ' ').slice(0, 200); } catch (_) {}
      throw err;
    }
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

// 야후 KRW=X(달러/원) 현재가를 가져온다. (김치/금치 공용)
async function getUsdKrwQuote() {
  const fx = parseChart(await fetchYahooChart('KRW=X', '1d', '5m'));
  return { price: fx.price, marketTime: fx.marketTime };
}
async function getUsdKrw() {
  return (await getUsdKrwQuote()).price;
}

// ---- 지수: 인베스팅닷컴 우선 시도 → 실패 시 야후 폴백 ----------------------
// 인베스팅닷컴은 공식 API 가 없고 Cloudflare 봇 차단(403)이 있어, 실제로는
// 대부분 야후로 폴백된다. 그래도 스펙대로 "우선 시도"는 수행한다.
const INVESTING_IDS = {
  '^GSPC': 166, // S&P 500
  '^NDX': 20, // Nasdaq 100
  '^KS11': 37426, // KOSPI
  'ES=F': 1175153, // S&P500 선물
  'NQ=F': 8874, // Nasdaq100 선물
};
async function tryInvesting(symbol) {
  const id = INVESTING_IDS[symbol];
  if (!id) return null;
  try {
    const j = await fetchJson(
      `https://api.investing.com/api/financialdata/${id}/historical/chart/?interval=PT1M&pointscount=2`,
      {
        timeoutMs: 4000,
        headers: {
          Referer: 'https://www.investing.com/',
          Origin: 'https://www.investing.com',
          'domain-id': 'www',
        },
      }
    );
    // data.data = [[ts, open, high, low, close, ...], ...]
    const rows = j && j.data;
    if (Array.isArray(rows) && rows.length) {
      const last = rows[rows.length - 1];
      const price = Number(last[4] != null ? last[4] : last[1]);
      if (isFinite(price)) return { price, ts: Math.floor(last[0] / 1000) };
    }
    return null;
  } catch {
    return null; // 차단/오류 시 폴백
  }
}

// 네이버 증권 '국내 금'(한국거래소 금시장 99.99, 원/g).
//  · 예전 goldDailyQuote 페이지는 삭제(HTTP 410)되어 api.stock.naver.com 으로 옮겼다.
//  · 날짜별 종가: /marketindex/metals/M04020000/prices  (확인된 값)
//  · 상세(현재가): /marketindex/metals/M04020000  → 오늘 날짜의 값이면 '실시간', 아니면 종가를 쓴다.
const KR_GOLD_BASE = 'https://api.stock.naver.com/marketindex/metals/M04020000';
const numKr = (v) => parseFloat(String(v == null ? '' : v).replace(/,/g, ''));
async function getNaverDomesticGoldPerGram() {
  const hdr = { headers: { ...YH_HEADERS, Referer: 'https://m.stock.naver.com/' } };
  const [prices, detail] = await Promise.all([
    fetchJson(`${KR_GOLD_BASE}/prices?page=1&pageSize=5`, hdr),
    fetchJson(KR_GOLD_BASE, hdr).catch(() => null),
  ]);
  if (!Array.isArray(prices) || !prices.length) throw new Error('네이버 국내 금 종가 형식 오류');
  const close = numKr(prices[0].closePrice);
  if (!isFinite(close) || close <= 0) throw new Error('네이버 국내 금 종가 파싱 실패');
  const closeDate = String(prices[0].localTradedAt || '').slice(0, 10);
  // 상세의 현재가: 값이 그럴듯하고(종가와 15% 이내) 거래 시각이 오늘(한국)일 때만 실시간으로 쓴다.
  let live = null;
  if (detail && typeof detail === 'object') {
    const d = detail.result && typeof detail.result === 'object' ? detail.result : detail;
    const v = numKr(d.closePrice != null ? d.closePrice : d.currentPrice);
    const at = String(d.localTradedAt || '');
    const todayKst = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    if (isFinite(v) && v > 0 && Math.abs(v / close - 1) < 0.15 && at.slice(0, 10) === todayKst) {
      live = { perGram: v, tradedAt: at };
    }
  }
  if (live) return { perGram: live.perGram, tradedAt: live.tradedAt, kind: 'live', closePerGram: close, closeDate };
  return { perGram: close, tradedAt: closeDate, kind: 'close', closePerGram: close, closeDate };
}

// 네이버 금융 원/달러 환율 (USD/KRW, 매매기준율). 국내 금 시세와 동일 소스·시점.
async function getNaverUsdKrw() {
  const url =
    'https://m.stock.naver.com/front-api/marketIndex/prices' +
    '?category=exchange&reutersCode=FX_USDKRW&page=1&pageSize=10';
  const j = await fetchJson(url, {
    headers: { Referer: 'https://m.stock.naver.com/' },
  });
  if (!j || !j.isSuccess || !Array.isArray(j.result) || !j.result.length) {
    throw new Error('네이버 환율 형식 오류');
  }
  const latest = j.result[0];
  const rate = parseFloat(String(latest.closePrice).replace(/,/g, ''));
  if (!isFinite(rate)) throw new Error('네이버 환율 파싱 실패');
  return { rate, tradedAt: latest.localTradedAt };
}

// GET /api/index?symbol=^GSPC&range=1d&interval=5m
// 시세(현재가)는 인베스팅 우선, 캔들 차트는 야후. source 로 실제 출처를 알린다.
app.get('/api/index', async (req, res) => {
  const symbol = req.query.symbol;
  const range = req.query.range || '1d';
  const interval = req.query.interval || '5m';
  if (!symbol) return res.status(400).json({ error: 'symbol 파라미터 필요' });
  try {
    const [yahoo, inv] = await Promise.all([
      fetchYahooChart(symbol, range, interval).then(parseChart),
      tryInvesting(symbol),
    ]);
    res.set('Cache-Control', 'no-store');
    if (inv && inv.price) {
      res.json({ ...yahoo, price: inv.price, marketTime: inv.ts, source: 'investing', investingTried: true });
    } else {
      res.json({ ...yahoo, source: 'yahoo', investingTried: true });
    }
  } catch (e) {
    res.status(502).json({ error: String((e && e.message) || e), symbol });
  }
});

// ---- 김치프리미엄: 업비트(KRW) vs 바이낸스(USD) BTC 가격차 ------------------
// 프리미엄(%) = ((업비트원화 / 환율) / 바이낸스달러 - 1) * 100
let kimchiLast = null; // 마지막으로 성공한 응답 { at, body }
// 프리미엄 추이: 서버가 1분마다 값을 모아 둔다(최대 24시간, 서버를 다시 켜면 비워짐)
const PREM_HIST = { kimchi: [], goldkimchi: [] };
function pushPremHist(key, premium) {
  if (!(typeof premium === 'number' && isFinite(premium))) return;
  const a = PREM_HIST[key], t = Math.floor(Date.now() / 1000);
  if (a.length && t - a[a.length - 1].time < 55) return;
  a.push({ time: t, value: Number(premium.toFixed(4)) });
  if (a.length > 1440) a.shift();
}
async function binanceBtcPrice() {
  try {
    return { data: await binanceGet('/api/v3/ticker/24hr?symbol=BTCUSDT&type=MINI'), source: 'binance' };
  } catch (e) {
    try {
      const m = (await fetchYahooChart('BTC-USD', '1d', '1d')).chart.result[0].meta;
      if (!(typeof m.regularMarketPrice === 'number' && m.regularMarketPrice > 0)) throw new Error('야후 현재가 없음');
      return { data: { lastPrice: String(m.regularMarketPrice), closeTime: (m.regularMarketTime || 0) * 1000 }, source: 'yahoo' };
    } catch (e2) {
      throw e;
    }
  }
}
app.get('/api/kimchi', async (_req, res) => {
  try {
    // 바이낸스는 미국 서버에서 막히면(451) 대체 주소로 자동 재시도하는 공용 함수(binanceGet)를 쓴다.
    // 24hr(MINI) 응답에 closeTime(기준 시각)이 들어 있어 시각 비교에 쓴다.
    const [upbitArr, binanceRes, fxq] = await Promise.all([
      fetchJson('https://api.upbit.com/v1/ticker?markets=KRW-BTC'),
      binanceBtcPrice(),
      getUsdKrwQuote(),
    ]);
    const binance = binanceRes.data;
    const krw = fxq.price;
    const upbitKrw = Array.isArray(upbitArr) ? upbitArr[0].trade_price : null;
    const binanceUsd = binance ? parseFloat(binance.lastPrice) : null;
    // 세 가격의 기준 시각(초): 업비트 체결 시각 / 바이낸스 시세 시각 / 야후 환율 마지막 체결 시각
    const upbitTime = Array.isArray(upbitArr) && upbitArr[0].timestamp ? Math.floor(upbitArr[0].timestamp / 1000) : null;
    const binanceTime = binance && binance.closeTime ? Math.floor(binance.closeTime / 1000) : null;
    const krwTime = fxq.marketTime || null;
    if (!upbitKrw || !binanceUsd || !krw) throw new Error('원시값 누락');

    const upbitUsdEquiv = upbitKrw / krw; // 업비트가격을 달러로 환산
    const binanceKrwEquiv = binanceUsd * krw; // 바이낸스가격을 원화로 환산
    const premium = (upbitUsdEquiv / binanceUsd - 1) * 100;

    res.set('Cache-Control', 'no-store');
    const body = {
      available: true,
      premium, // %
      upbitKrw, // 업비트 원화가격
      binanceUsd, // 바이낸스 달러가격
      binanceKrwEquiv, // 바이낸스 환산가격(원)
      upbitUsdEquiv, // 업비트 환산가격(달러)
      krw, // 적용 환율
      upbitTime, binanceTime, krwTime, // 세 가격의 기준 시각(초)
      binanceSource: binanceRes.source, // 'binance' | 'yahoo'(바이낸스가 막혀 야후 BTC-USD 로 대신)
      fetchedAt: Math.floor(Date.now() / 1000),
    };
    pushPremHist('kimchi', premium);
    body.history = PREM_HIST.kimchi;
    kimchiLast = { at: Date.now(), body };
    res.json(body);
  } catch (e) {
    res.set('Cache-Control', 'no-store');
    // 새로 못 받으면 마지막 성공값을 '몇 분 전 값'으로 표시해 준다. (없으면 오류)
    if (kimchiLast) {
      return res.json({ ...kimchiLast.body, delayed: true, staleMinutes: Math.round((Date.now() - kimchiLast.at) / 60000), error: String((e && e.message) || e) });
    }
    res.status(502).json({ available: false, error: String((e && e.message) || e) });
  }
});

// ---- 금치프리미엄: 국제 금(GC=F) vs 국내 금(네이버=신한은행 고시) -----------
// 금치프리미엄(%) = (국내금_g당원화 / 국제금_g당원화환산 - 1) * 100
const TROY_OZ_G = 31.1034768;
app.get('/api/goldkimchi', async (_req, res) => {
  try {
    const gcParsed = parseChart(await fetchYahooChart('GC=F', '1d', '5m'));
    const gc = gcParsed.price;
    if (!gc) throw new Error('국제금 원시값 누락');

    // 환율: 국내 금(네이버)과 시점을 맞추기 위해 네이버 원/달러 환율을 우선 사용.
    //       실패 시에만 야후 KRW=X 로 폴백한다.
    let yahooKrw = null;
    let yahooKrwTime = null;
    try {
      const yfx = parseChart(await fetchYahooChart('KRW=X', '1d', '5m'));
      yahooKrw = yfx.price;
      yahooKrwTime = yfx.marketTime;
    } catch { /* 무시 */ }

    let krw = null;
    let krwSource = null;
    let krwTradedAt = null;
    try {
      const nf = await getNaverUsdKrw();
      krw = nf.rate;
      krwSource = '네이버(매매기준율)';
      krwTradedAt = nf.tradedAt;
    } catch {
      krw = yahooKrw;
      krwSource = '야후 KRW=X';
      krwTradedAt = null;
    }
    if (!krw) throw new Error('환율 소스 모두 실패');

    // 진단: 야후 KRW=X 와 실제 사용 환율이 크게 다르면 로그로 남긴다.
    if (yahooKrw != null) {
      const ageStr =
        yahooKrwTime != null
          ? `${Math.floor(Date.now() / 1000) - yahooKrwTime}s 전`
          : '시각미상';
      const flag = Math.abs(yahooKrw - krw) > 10 ? '  <== 불일치!' : '';
      console.log(
        `[goldkimchi] 야후 KRW=X=${yahooKrw} (${ageStr}) | 사용 환율=${krw} (${krwSource})${flag}`
      );
    }

    const intlPerGram = (gc / TROY_OZ_G) * krw; // 국제 금 g당 원화 환산

    // 국내 금: 네이버 국내 금 시세 (실패해도 국제 참고값은 내려준다)
    let domesticPerGram = null;
    let domesticTradedAt = null;
    let domesticKind = null; // 'live'(오늘 거래값) | 'close'(종가)
    let domesticError = null;
    try {
      const dom = await getNaverDomesticGoldPerGram();
      domesticPerGram = dom.perGram;
      domesticTradedAt = dom.tradedAt;
      domesticKind = dom.kind;
    } catch (e) {
      domesticError = String((e && e.message) || e);
    }

    const premium =
      domesticPerGram != null ? (domesticPerGram / intlPerGram - 1) * 100 : null;

    pushPremHist('goldkimchi', premium);
    res.set('Cache-Control', 'no-store');
    res.json({
      history: PREM_HIST.goldkimchi,
      available: domesticPerGram != null,
      premium,
      domesticPerGram, // 국내 금 g당 원화 (네이버/신한 고시)
      domesticTradedAt, // 국내 금 시세 기준일
      domesticKind,
      intlPerGram, // 국제 금 g당 원화 환산
      gcUsd: gc, // 국제 금 USD/oz
      gcTime: gcParsed.marketTime, // 국제 금 시세 시점
      krw, // 실제 적용 환율
      krwSource, // 환율 출처
      krwTradedAt, // 환율 기준일/시점
      yahooKrw, // 참고: 야후 KRW=X 값
      domesticError, // 국내 소스 실패 시 사유
      source: '네이버 증권 국내 금(한국거래소 금시장)',
      fetchedAt: Math.floor(Date.now() / 1000),
    });
  } catch (e) {
    res.status(502).json({ available: false, error: String((e && e.message) || e) });
  }
});

// ---- 원/달러 환율: 야후 KRW=X 우선 + 네이버 매매기준율 안전장치 -------------
// 과거 야후 KRW=X 가 순간적으로 실제 환율과 크게 어긋난 값을 준 사례가 있어,
// 네이버 매매기준율(금치프리미엄에서 이미 쓰는 소스)과 비교해 2% 이상 벗어나면
// 그 시점만 네이버 값으로 대체한다. 캔들 차트(series)는 항상 야후 데이터를 쓴다.
const FX_KRW_SANITY_THRESHOLD = 0.02; // 2%

app.get('/api/fx-krw', async (req, res) => {
  const range = req.query.range || '1d';
  const interval = req.query.interval || '5m';
  try {
    const yahoo = parseChart(await fetchYahooChart('KRW=X', range, interval));

    let naverRate = null;
    let naverTradedAt = null;
    let naverError = null;
    try {
      const nf = await getNaverUsdKrw();
      naverRate = nf.rate;
      naverTradedAt = nf.tradedAt;
    } catch (e) {
      naverError = String((e && e.message) || e);
    }

    let price = yahoo.price;
    let source = 'yahoo';
    let overridden = false;
    if (naverRate != null && yahoo.price != null) {
      const diffPct = Math.abs(yahoo.price - naverRate) / naverRate;
      if (diffPct > FX_KRW_SANITY_THRESHOLD) {
        console.error(
          `[fx-krw] 야후 KRW=X(${yahoo.price})가 네이버 환율(${naverRate})과 ` +
            `${(diffPct * 100).toFixed(1)}% 괴리 → 네이버 값으로 대체`
        );
        price = naverRate;
        source = 'naver';
        overridden = true;
      }
    }

    res.set('Cache-Control', 'no-store');
    res.json({
      ...yahoo,
      price,
      source, // 'yahoo' | 'naver'
      overridden, // 안전장치 발동 여부
      yahooPrice: yahoo.price, // 참고: 원래 야후 값
      naverRate,
      naverTradedAt,
      naverError,
    });
  } catch (e) {
    res.status(502).json({ error: String((e && e.message) || e) });
  }
});

// ---- CNN Fear & Greed Index (비공식 엔드포인트) ----------------------------
// production.dataviz.cnn.io 는 봇 차단(HTTP 418)이 있는데, Referer/Origin 을
// CNN 자체 페이지처럼 넣어주면 통과한다. (User-Agent 는 YH_HEADERS 재사용)
function fearGreedStartDate() {
  const d = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000); // 1년 전
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

// 하위 지표 하나에서 (CNN 점수, 등급, 실제 원시값)만 뽑아낸다.
function pickIndicator(obj) {
  if (!obj) return null;
  const data = Array.isArray(obj.data) ? obj.data : [];
  const last = data.length ? data[data.length - 1] : null;
  return {
    score: obj.score,
    rating: obj.rating,
    timestamp: obj.timestamp,
    lastValue: last ? last.y : null, // 해당 지표의 실제(원시) 수치
    history: data.map((p) => ({ time: Math.floor(p.x / 1000), value: p.y })), // 1년치 추이(클릭 시 차트용)
  };
}

app.get('/api/feargreed', async (_req, res) => {
  const url =
    `https://production.dataviz.cnn.io/index/fearandgreed/graphdata/${fearGreedStartDate()}`;
  try {
    const j = await fetchJson(url, {
      timeoutMs: 10000,
      headers: {
        Accept: 'application/json, text/plain, */*',
        Referer: 'https://edition.cnn.com/markets/fear-and-greed',
        Origin: 'https://edition.cnn.com',
      },
    });

    const fg = j.fear_and_greed;
    if (!fg || typeof fg.score !== 'number') throw new Error('fear_and_greed 필드 없음');

    const historical = Array.isArray(j.fear_and_greed_historical?.data)
      ? j.fear_and_greed_historical.data.map((p) => ({
          time: Math.floor(p.x / 1000),
          value: p.y,
        }))
      : [];

    res.set('Cache-Control', 'no-store');
    res.json({
      available: true,
      main: {
        score: fg.score,
        rating: fg.rating,
        timestamp: fg.timestamp,
        previousClose: fg.previous_close,
        previous1Week: fg.previous_1_week,
        previous1Month: fg.previous_1_month,
        previous1Year: fg.previous_1_year,
      },
      historical,
      subIndicators: {
        momentum: pickIndicator(j.market_momentum_sp500),
        priceStrength: pickIndicator(j.stock_price_strength),
        priceBreadth: pickIndicator(j.stock_price_breadth),
        putCall: pickIndicator(j.put_call_options),
        vix: pickIndicator(j.market_volatility_vix),
        vix50: pickIndicator(j.market_volatility_vix_50),
        junkBond: pickIndicator(j.junk_bond_demand),
        safeHaven: pickIndicator(j.safe_haven_demand),
      },
      fetchedAt: Math.floor(Date.now() / 1000),
    });
  } catch (e) {
    console.error('[feargreed] CNN 데이터 조회 실패:', e && e.message ? e.message : e);
    res.status(502).json({ available: false, error: String((e && e.message) || e) });
  }
});

// ---- 뉴스 탭: RSS 피드 (야후 파이낸스 + 구글 뉴스, API 키 불필요) ------------
// RSS 는 구조가 단순해서 별도 XML 파서 라이브러리 없이 정규식으로 파싱한다.

async function fetchText(url, opts = {}) {
  const timeoutMs = opts.timeoutMs || 8000;
  const headers = { ...YH_HEADERS, ...(opts.headers || {}) };
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(t);
  }
}

// HTML/XML 흔한 엔티티만 간단히 디코딩 (전체 엔티티 테이블은 필요 없음)
function decodeEntities(s) {
  if (!s) return s;
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .trim();
}

function extractTag(block, tag) {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
  return m ? decodeEntities(m[1]) : null;
}

// RSS 2.0 <item> 목록을 {title, link, pubDate, source} 배열로 파싱한다.
function parseRss(xml, defaultSource) {
  const blocks = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  const items = [];
  for (const block of blocks) {
    let title = extractTag(block, 'title');
    const link = extractTag(block, 'link');
    const pubDate = extractTag(block, 'pubDate');
    if (!title || !link) continue;

    const srcMatch = block.match(/<source url="([^"]*)"[^>]*>([^<]*)<\/source>/i);
    let source = srcMatch ? decodeEntities(srcMatch[2]) : defaultSource;
    const sourceUrl = srcMatch ? srcMatch[1] : null;

    // 구글 뉴스는 제목 끝에 " - 출처명" 이 중복으로 붙어 있어 잘라낸다.
    if (source && title.endsWith(` - ${source}`)) {
      title = title.slice(0, -(` - ${source}`.length)).trim();
    }

    const ts = pubDate ? Date.parse(pubDate) : NaN;
    items.push({
      title,
      link: link.trim(),
      source: source || defaultSource,
      sourceUrl,
      timestamp: isNaN(ts) ? null : Math.floor(ts / 1000),
    });
  }
  return items;
}

async function fetchYahooNews(symbol) {
  try {
    const xml = await fetchText(
      `https://finance.yahoo.com/rss/headline?s=${encodeURIComponent(symbol)}`,
      { timeoutMs: 8000 }
    );
    return parseRss(xml, 'Yahoo Finance');
  } catch {
    return [];
  }
}

async function fetchGoogleNews(query) {
  try {
    const url =
      `https://news.google.com/rss/search?q=${encodeURIComponent(query)}` +
      `&hl=ko&gl=KR&ceid=KR:ko`;
    const xml = await fetchText(url, { timeoutMs: 8000 });
    return parseRss(xml, '구글 뉴스');
  } catch {
    return [];
  }
}

// 섹션별 뉴스 소스 매핑
const NEWS_SOURCES = {
  bonds: {
    yahoo: ['^TNX', 'ZN=F', '^TYX', '30Y=F'],
    google: ['미국 국채 금리', '연준 금리', '30년물 국채'],
  },
  fx: {
    yahoo: ['KRW=X', 'DX-Y.NYB'],
    google: ['달러 원 환율', '달러인덱스'],
  },
  indices: {
    yahoo: ['^GSPC', '^NDX', '^KS11'],
    google: ['코스피', '나스닥 지수'],
  },
  commodities: {
    yahoo: ['GC=F', 'SI=F', 'CL=F', 'BTC-USD', 'ETH-USD'],
    google: ['국제 금값', '국제 유가', 'WTI 원유', '비트코인 시세'],
  },
  premium: {
    yahoo: [],
    google: ['김치프리미엄', '국내 금시세 -vietnam.vn'],
  },
};

// 검색어와 무관하게 계속 섞여 들어오는 저관련성 소스를 통째로 제외한다.
// (예: 베트남 금시세를 여러 언어로 자동 번역해 퍼뜨리는 콘텐츠 파밍 사이트.
//  "Vietnam.vn", "Laodong.vn" 등 소스명은 제각각이라도 도메인은 전부 .vn 이라
//  소스명이 아니라 도메인 TLD 기준으로 걸러야 이름이 바뀌어도 계속 걸러진다.)
const NEWS_TLD_BLOCKLIST = ['.vn'];
function isBlockedSource(item) {
  if (!item.sourceUrl) return false;
  try {
    const host = new URL(item.sourceUrl).hostname.toLowerCase();
    return NEWS_TLD_BLOCKLIST.some((tld) => host.endsWith(tld));
  } catch {
    return false;
  }
}

// ---- 뉴스 중요도 스코어링 --------------------------------------------------
// "개수를 정해두고 자르기"가 아니라, 아래 3가지로 점수를 매겨 임계값을 넘는
// 뉴스만 (개수 제한 없이) 보여준다.
//   1) 최신성 - 최근일수록 높은 점수 (12시간 반감기)
//   2) 출처 신뢰도 - 로이터/블룸버그/연합뉴스 등 주요 언론사 가점
//   3) 교차 출처 중복 - 여러 매체가 같은 이슈를 다루면 "정말 중요한 이슈"로
//      보고 가장 큰 가중치를 준다.

const SOURCE_CREDIBILITY_TIERS = [
  {
    score: 8,
    patterns: [
      /reuters/i, /bloomberg/i, /wall street journal|\bwsj\b/i, /cnbc/i,
      /financial times|\bft\.com/i, /barron/i, /associated press|\bap\b/i,
      /연합뉴스(?!tv)/i, /^yna\.co\.kr/i, /연합인포맥스/i,
      /한국경제/i, /매일경제/i, /서울경제/i, /조선일보/i, /한겨레/i, /중앙일보/i,
      /\bkbs\b/i, /\bmbc\b/i, /\bsbs\b/i, /\bytn\b/i, /파이낸셜뉴스/i,
    ],
  },
  {
    score: 4,
    patterns: [
      /yahoo finance/i, /marketwatch/i, /investing\.com/i, /머니투데이/i,
      /아시아경제/i, /뉴시스/i, /뉴스1/i, /헤럴드경제/i, /이데일리/i,
      /글로벌이코노믹/i, /디지털타임스/i, /전자신문/i, /이투데이/i,
    ],
  },
];
function sourceCredibility(source) {
  const s = source || '';
  for (const tier of SOURCE_CREDIBILITY_TIERS) {
    if (tier.patterns.some((re) => re.test(s))) return tier.score;
  }
  return 0;
}

// 제목을 단어 집합으로 쪼갠다 (조사 몇 개만 대충 제거, 완벽한 형태소 분석 아님)
const TITLE_STOPWORDS = new Set([
  '이', '가', '은', '는', '을', '를', '의', '에', '에서', '으로', '로', '와',
  '과', '도', '만', '까지', '부터', '등', '그', '및',
]);
function tokenizeTitle(title) {
  const cleaned = title.replace(/[\[\]()「」『』''""·,.!?…\-–—:;]/g, ' ');
  const tokens = new Set();
  for (const w of cleaned.split(/\s+/)) {
    const t = w.trim();
    if (t.length >= 2 && !TITLE_STOPWORDS.has(t)) tokens.add(t.toLowerCase());
  }
  return tokens;
}
function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

// 제목 유사도로 "같은 이슈"를 묶는다 (야후+구글 합친 원시 목록 전체 대상)
const CLUSTER_SIMILARITY_THRESHOLD = 0.45;
function clusterNews(items) {
  const clusters = [];
  for (const it of items) {
    const tokens = tokenizeTitle(it.title);
    let best = null;
    let bestSim = 0;
    for (const c of clusters) {
      const sim = jaccard(tokens, c.tokens);
      if (sim > bestSim) {
        bestSim = sim;
        best = c;
      }
    }
    if (best && bestSim >= CLUSTER_SIMILARITY_THRESHOLD) {
      best.members.push(it);
      const curCred = sourceCredibility(best.repItem.source);
      const newCred = sourceCredibility(it.source);
      if (newCred > curCred || (newCred === curCred && (it.timestamp || 0) > (best.repItem.timestamp || 0))) {
        best.repItem = it; // 더 신뢰도 높은(동률이면 더 최신) 소스를 대표로
      }
    } else {
      clusters.push({ repItem: it, tokens, members: [it] });
    }
  }
  return clusters;
}

function recencyScore(timestamp) {
  if (!timestamp) return 0;
  const ageHours = Math.max(0, Date.now() / 1000 / 3600 - timestamp / 3600);
  return 10 * Math.pow(0.5, ageHours / 12); // 12시간마다 절반으로 감쇠
}

// 교차 출처 중복(같은 이슈를 여러 매체가 다룸)에 가장 큰 가중치를 둔다.
const DUPLICATE_SOURCE_WEIGHT = 6;
const NEWS_SCORE_THRESHOLD = 14; // 이 값 미만은 "사소한 단신"으로 간주해 제외

function scoreCluster(cluster) {
  const distinctSources = new Set(cluster.members.map((m) => (m.source || '').toLowerCase()));
  const bestTimestamp = Math.max(...cluster.members.map((m) => m.timestamp || 0));
  const bestCredibility = Math.max(...cluster.members.map((m) => sourceCredibility(m.source)));
  const duplicateBonus = (distinctSources.size - 1) * DUPLICATE_SOURCE_WEIGHT;
  return {
    score: recencyScore(bestTimestamp) + bestCredibility + duplicateBonus,
    sourceCount: distinctSources.size,
  };
}

const NEWS_CACHE = new Map(); // category -> { at, data }
const NEWS_CACHE_TTL_MS = 4 * 60 * 1000; // 4분 (프론트 5분 폴링보다 살짝 짧게)

app.get('/api/news', async (req, res) => {
  const category = req.query.category;
  const src = NEWS_SOURCES[category];
  if (!src) {
    return res.status(400).json({ error: `알 수 없는 category: ${category}` });
  }

  const cached = NEWS_CACHE.get(category);
  if (cached && Date.now() - cached.at < NEWS_CACHE_TTL_MS) {
    res.set('Cache-Control', 'no-store');
    return res.json(cached.data);
  }

  try {
    const [yahooResults, googleResults] = await Promise.all([
      Promise.all(src.yahoo.map((sym) => fetchYahooNews(sym))),
      Promise.all(src.google.map((q) => fetchGoogleNews(q))),
    ]);
    const merged = [...yahooResults.flat(), ...googleResults.flat()].filter(
      (it) => !isBlockedSource(it)
    );

    const clusters = clusterNews(merged);
    const scored = clusters.map((c) => {
      const { score, sourceCount } = scoreCluster(c);
      return {
        title: c.repItem.title,
        link: c.repItem.link,
        source: c.repItem.source,
        timestamp: c.repItem.timestamp,
        sourceCount,
        score: Math.round(score * 10) / 10,
      };
    });
    // 1단계: 중요도 점수로 "볼 만한 뉴스"만 필터링 (임계값 미만은 제외)
    // 2단계: 필터링된 뉴스를 발행 시각 기준 내림차순(최신 → 과거)으로 정렬
    const items = scored
      .filter((s) => s.score >= NEWS_SCORE_THRESHOLD)
      .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

    const payload = {
      category,
      items,
      totalCandidates: scored.length,
      fetchedAt: Math.floor(Date.now() / 1000),
    };
    NEWS_CACHE.set(category, { at: Date.now(), data: payload });
    res.set('Cache-Control', 'no-store');
    res.json(payload);
  } catch (e) {
    console.error(`[news] ${category} 조회 실패:`, e && e.message ? e.message : e);
    res.status(502).json({ error: String((e && e.message) || e) });
  }
});

// ==========================================================================
// 코인 탭 API  (바이낸스 시세/일봉 + CoinGecko 시가총액 순위)
// - 브라우저가 외부 사이트를 직접 부르지 않고, 이 서버가 대신 받아 짧게 캐시한다.
// - 받기에 실패하면 오래된 값을 조용히 주지 않고 delayed:true 를 붙여 준다.
// - 바이낸스 일부 주소는 미국 서버에서 막힐 수 있어(HTTP 451) 대체 주소로 자동 재시도한다.
//   (환경변수 BINANCE_API_BASES 로 주소 목록을 바꿀 수 있다. 쉼표로 구분)
// - CoinGecko 키가 있으면 환경변수 COINGECKO_API_KEY 에 넣는다. (없어도 동작)
// ==========================================================================
const BINANCE_BASES = (
  process.env.BINANCE_API_BASES || 'https://api.binance.com,https://data-api.binance.vision'
)
  .split(',')
  .map((s) => s.trim().replace(/\/$/, ''))
  .filter(Boolean);
const COINGECKO_BASE = (process.env.COINGECKO_BASE || 'https://api.coingecko.com/api/v3').replace(/\/$/, '');

const COIN_TTL = {
  price: 8 * 1000, // 시세: 5~10초
  daily: 60 * 1000, // 일봉: 1분
  ranking: 8 * 60 * 1000, // 시가총액 순위: 8분 (CoinGecko 무료 한도 429 방지)
};

// 마감된 일봉은 하루에 한 번만 바뀐다. 마지막 UTC 0시(한국 09시) 이후에 받은 값이면 계속 쓴다.
// (함수형 ttl: coinCached 가 호출할 때마다 계산)
function dailyCloseTtl() {
  const lastMidnight = Math.floor(Date.now() / 86400000) * 86400000;
  return Math.max(0, Date.now() - lastMidnight - 60 * 1000);
}

// 실패 로그: 같은 주소·상태는 1분에 한 번만 남겨 로그가 넘치지 않게 한다.
const coinLogSeen = new Map();
function coinLogFail(label, e) {
  const key = `${label}|${e.status || e.message}`;
  const t = Date.now();
  if (t - (coinLogSeen.get(key) || 0) < 60 * 1000) return;
  coinLogSeen.set(key, t);
  console.error(
    `[coin] 외부 호출 실패 ${label} → ${e.status ? 'HTTP ' + e.status : e.message}` +
      (e.status === 451 ? ' (지역 차단)' : e.status === 429 ? ' (요청 과다)' : e.status === 418 ? ' (IP 일시 차단: 요청 과다 후 밴)' : '') +
      (e.retryAfter ? ` retry-after=${e.retryAfter}s` : '') +
      (e.body ? ` body=${e.body}` : '')
  );
}

async function coinGetJson(url, headers) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 9000);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'market-dashboard/1.0', Accept: 'application/json', ...(headers || {}) },
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      const ra = parseInt(res.headers.get('retry-after') || '', 10);
      if (ra > 0) err.retryAfter = ra;
      throw err;
    }
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

// 바이낸스: 주소 목록을 차례로 시도하고, 성공한 주소를 기억해 다음에도 먼저 쓴다.
// 451(지역 차단)·418/429(요청 과다)가 난 주소는 잠시 쉬게 해서 같은 실패를 되풀이하거나 밴을 키우지 않는다.
let binanceBaseIdx = 0;
const binanceCooldown = new Map(); // base -> { until, status }
function cooldownMs(e) {
  if (e.status === 451) return 30 * 60 * 1000;
  if (e.status === 403) return 10 * 60 * 1000; // 접속 거부도 곧바로 되풀이하지 않는다(그 사이는 야후 대체)
  if (!e.status) return 30 * 1000; // 시간 초과·연결 실패
  if (e.status === 418 || e.status === 429) return Math.max((e.retryAfter || 0) * 1000, e.status === 418 ? 30 * 60 * 1000 : 60 * 1000);
  return 0;
}
async function binanceGet(pathAndQuery) {
  const errs = [];
  for (let i = 0; i < BINANCE_BASES.length; i++) {
    const idx = (binanceBaseIdx + i) % BINANCE_BASES.length;
    const base = BINANCE_BASES[idx];
    const cd = binanceCooldown.get(base);
    if (cd && cd.until > Date.now()) {
      errs.push(`${base.replace('https://', '')}: HTTP ${cd.status} (쉬는 중 ${Math.ceil((cd.until - Date.now()) / 1000)}초)`);
      continue;
    }
    try {
      const data = await coinGetJson(base + pathAndQuery);
      binanceBaseIdx = idx;
      binanceCooldown.delete(base);
      return data;
    } catch (e) {
      coinLogFail(base.replace('https://', '') + pathAndQuery.split('?')[0], e);
      const ms = cooldownMs(e);
      if (ms) binanceCooldown.set(base, { until: Date.now() + ms, status: e.status });
      errs.push(`${base.replace('https://', '')}: ${e.message}`);
    }
  }
  throw new Error(errs.join(' / ') || '바이낸스 주소 없음');
}

// 캐시: ttl 안이면 그대로, 지났으면 새로 받는다. 새로 받기 실패 시 이전 값에 delayed:true 를 붙인다.
const coinCache = new Map(); // key -> { at, data }
const coinInflight = new Map(); // key -> Promise
async function coinCached(key, ttlMs, loader) {
  const hit = coinCache.get(key);
  const ttl = typeof ttlMs === 'function' ? ttlMs() : ttlMs;
  if (hit && Date.now() - hit.at < ttl) return { data: hit.data, at: hit.at, delayed: false };
  if (coinInflight.has(key)) return coinInflight.get(key);
  const p = (async () => {
    try {
      const data = await loader();
      const at = Date.now();
      coinCache.set(key, { at, data });
      return { data, at, delayed: false };
    } catch (e) {
      if (hit) {
        // 마지막으로 성공한 값을 그대로 쓰되, 몇 분 전 값인지 함께 알려 준다. (값을 새로 만들지 않는다)
        return { data: hit.data, at: hit.at, delayed: true, error: String((e && e.message) || e) };
      }
      throw e;
    } finally {
      coinInflight.delete(key);
    }
  })();
  coinInflight.set(key, p);
  return p;
}

const COIN_SYMBOL_RE = /^[A-Z0-9]{2,15}USDT$/;
const COIN_INTERVALS = { '1d': 4000, '1w': 1000, '1M': 600 }; // 가져올 최대 봉 수

// 일/주/월봉을 1000개씩 이어서 받는다. 행: [시작(초), 시, 고, 저, 종, 거래량, 마감시각(ms)]
async function loadBinanceKlines(symbol, interval, total) {
  let out = [];
  let endTime = null;
  while (out.length < total) {
    const lim = Math.min(1000, total - out.length);
    const q = `/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${lim}` + (endTime ? `&endTime=${endTime}` : '');
    const rows = await binanceGet(q);
    if (!Array.isArray(rows) || !rows.length) break;
    out = rows.concat(out);
    endTime = rows[0][0] - 1;
    if (rows.length < lim) break;
  }
  return out.map((r) => [Math.floor(r[0] / 1000), +r[1], +r[2], +r[3], +r[4], +r[5], r[6]]);
}

// ---- 바이낸스가 막혔을 때의 야후 대체 -------------------------------------
// 바이낸스를 먼저 시도하고, 실패하면 야후(<코인>-USD)로 같은 모양의 행을 만들어 준다. 값을 만들어 내지는 않는다.
//  · 야후가 빈 날(null)은 건너뛴다. 비트코인 일봉은 비트코인 차트 자료(btcGet)로 빈 날을 메운다.
//  · 야후 거래량은 바이낸스와 단위가 달라(달러 기준 합산) 쓰지 않는다 → 거래량 0.
//  · 응답에는 source:'yahoo' 를 붙여 화면이 "야후 값"이라고 알리게 한다.
const YF_COIN_IV = { '1d': '1d', '1w': '1wk', '1M': '1mo' };
const yfCoinSymbol = (pair) => pair.replace(/USDT$/, '') + '-USD';
function tagSource(rows, source, extra) {
  Object.defineProperty(rows, 'source', { value: source, enumerable: false });
  if (extra) for (const [k, v] of Object.entries(extra)) Object.defineProperty(rows, k, { value: v, enumerable: false });
  return rows;
}
function yfCoinRows(json, interval) {
  const r = json.chart.result[0];
  const q = (r.indicators && r.indicators.quote && r.indicators.quote[0]) || {};
  const out = [];
  (r.timestamp || []).forEach((t, i) => {
    const o = q.open[i], h = q.high[i], l = q.low[i], c = q.close[i];
    if (![o, h, l, c].every((v) => typeof v === 'number' && isFinite(v))) return;
    let start = t;
    if (interval === '1d') start = Math.floor(t / 86400) * 86400;
    let closeMs;
    if (interval === '1d') closeMs = start * 1000 + 86400000 - 1;
    else if (interval === '1w') {
      const d = new Date(t * 1000);
      start = Math.floor(t / 86400) * 86400 - ((d.getUTCDay() + 6) % 7) * 86400; // 그 주 월요일 0시(UTC)
      closeMs = start * 1000 + 7 * 86400000 - 1;
    } else {
      const d = new Date(t * 1000);
      start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 1000;
      closeMs = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - 1;
    }
    out.push([start, o, h, l, c, 0, closeMs]);
  });
  // 같은 봉이 두 번 나오면(야후가 진행 중 봉을 두 줄로 줄 때) 마지막 것만 남긴다
  const dedup = [];
  for (const row of out) {
    if (dedup.length && dedup[dedup.length - 1][0] === row[0]) dedup[dedup.length - 1] = row;
    else dedup.push(row);
  }
  return dedup;
}
async function fillBtcDailyHoles(rows) {
  let holes = 0;
  try {
    await btcGet();
    const btc = JSON.parse(btcCache.json);
    const have = new Set(rows.map((r) => new Date(r[0] * 1000).toISOString().slice(0, 10)));
    const add = [];
    const first = new Date(rows[0][0] * 1000).toISOString().slice(0, 10);
    const lastClosed = utcDay(Date.now()); // 오늘(진행 중)은 제외
    for (const b of btc) {
      if (b[0] < first || b[0] >= lastClosed || have.has(b[0])) continue;
      const st = Date.parse(b[0] + 'T00:00:00Z') / 1000;
      add.push([st, b[1], b[2], b[3], b[4], 0, st * 1000 + 86400000 - 1]);
    }
    if (add.length) rows = rows.concat(add).sort((a, b) => a[0] - b[0]);
  } catch (_) { /* 비트코인 차트 자료를 못 쓰면 빈 날은 그대로 둔다 */ }
  for (let i = 1; i < rows.length; i++) if (rows[i][0] - rows[i - 1][0] > 86400) holes += Math.round((rows[i][0] - rows[i - 1][0]) / 86400) - 1;
  return { rows, holes };
}
async function loadYahooKlines(symbol, interval, total) {
  const iv = YF_COIN_IV[interval];
  const nowSec = Math.floor(Date.now() / 1000);
  const range = interval === '1d' ? { period1: nowSec - (total + 5) * 86400, period2: nowSec + 86400 } : 'max';
  let rows = yfCoinRows(await fetchYahooChart(yfCoinSymbol(symbol), range, iv), interval);
  if (!rows.length) throw new Error('야후에 자료 없음');
  let holes = 0;
  if (interval === '1d' && symbol === 'BTCUSDT') ({ rows, holes } = await fillBtcDailyHoles(rows));
  else if (interval === '1d') for (let i = 1; i < rows.length; i++) if (rows[i][0] - rows[i - 1][0] > 86400) holes += Math.round((rows[i][0] - rows[i - 1][0]) / 86400) - 1;
  if (rows.length > total) rows = rows.slice(-total);
  return tagSource(rows, 'yahoo', { holes });
}
async function loadKlines(symbol, interval, total) {
  try {
    return tagSource(await loadBinanceKlines(symbol, interval, total), 'binance');
  } catch (e) {
    try {
      const rows = await loadYahooKlines(symbol, interval, total);
      coinLogFail(`야후 대체 ${symbol} ${interval}`, new Error('바이낸스 실패 → 야후 값 사용 중: ' + String(e.message || e).slice(0, 120)));
      return rows;
    } catch (e2) {
      throw new Error(`바이낸스 실패(${String(e.message || e).slice(0, 160)}) + 야후 실패(${String((e2 && e2.message) || e2).slice(0, 80)})`);
    }
  }
}
async function loadLastBars(symbol, interval) {
  try {
    const rows = await binanceGet(`/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=2`);
    return tagSource(rows.map((x) => [Math.floor(x[0] / 1000), +x[1], +x[2], +x[3], +x[4], +x[5], x[6]]), 'binance');
  } catch (e) {
    try {
      const range = interval === '1d' ? '5d' : interval === '1w' ? '3mo' : '1y';
      const rows = yfCoinRows(await fetchYahooChart(yfCoinSymbol(symbol), range, YF_COIN_IV[interval]), interval).slice(-2);
      if (!rows.length) throw new Error('야후에 자료 없음');
      return tagSource(rows, 'yahoo');
    } catch (e2) {
      throw new Error(`바이낸스 실패(${String(e.message || e).slice(0, 160)}) + 야후 실패(${String((e2 && e2.message) || e2).slice(0, 80)})`);
    }
  }
}

function getCoinKlines(symbol, interval) {
  return coinCached(`k:${symbol}:${interval}`, COIN_TTL.daily, () => loadKlines(symbol, interval, COIN_INTERVALS[interval]));
}

// 응답에 붙이는 '몇 분 전 값' 정보 (delayed 일 때만 의미 있음)
function staleInfo(r) {
  return r && r.delayed ? { staleMinutes: Math.max(0, Math.round((Date.now() - r.at) / 60000)) } : {};
}

function coinErr(res, e) {
  res.set('Cache-Control', 'no-store');
  res.status(502).json({ available: false, delayed: true, error: String((e && e.message) || e) });
}

// 차트용 캔들 (일/주/월)
app.get('/api/coin/klines', async (req, res) => {
  const symbol = String(req.query.symbol || 'BTCUSDT').toUpperCase();
  const interval = String(req.query.interval || '1d');
  if (!COIN_SYMBOL_RE.test(symbol) || !COIN_INTERVALS[interval]) {
    return res.status(400).json({ available: false, error: '잘못된 요청' });
  }
  try {
    const r = await getCoinKlines(symbol, interval);
    res.set('Cache-Control', 'no-store');
    // 일봉이면 120일선 값도 서버에서 계산해 함께 준다. (차트가 따로 계산하지 않도록)
    const sma120 = interval === '1d' ? calcSma120Series(closedDailyRows(r.data, Date.now())) : undefined;
    res.json({ available: true, symbol, interval, rows: r.data, sma120, source: r.data.source || 'binance', holes: r.data.holes || 0, fetchedAt: r.at, delayed: r.delayed, ...staleInfo(r), error: r.error });
  } catch (e) {
    coinErr(res, e);
  }
});

// 마지막 봉(실시간 갱신용): 최근 2개 봉만, 8초 캐시
app.get('/api/coin/last', async (req, res) => {
  const symbol = String(req.query.symbol || 'BTCUSDT').toUpperCase();
  const interval = String(req.query.interval || '1d');
  if (!COIN_SYMBOL_RE.test(symbol) || !COIN_INTERVALS[interval]) {
    return res.status(400).json({ available: false, error: '잘못된 요청' });
  }
  try {
    const r = await coinCached(`last:${symbol}:${interval}`, COIN_TTL.price, () => loadLastBars(symbol, interval));
    res.set('Cache-Control', 'no-store');
    res.json({ available: true, symbol, interval, rows: r.data, source: r.data.source || 'binance', fetchedAt: r.at, delayed: r.delayed, ...staleInfo(r), error: r.error });
  } catch (e) {
    coinErr(res, e);
  }
});

// ==========================================================================
// 전략 신호 계산 (BTC 120일선) — 이 한 곳에서만 계산한다.
//  · 신호 카드, 차트의 120일선 선/태그, 신호 이력이 모두 여기서 나온 값을 쓴다.
//  · 마감된 일봉만 사용한다. (일봉은 UTC 0시 = 한국시간 09시에 마감, 진행 중인 오늘 캔들은 제외)
// ==========================================================================
const SMA_DAYS = 120;
const kstParts = (closeMs) => new Date(closeMs + 9 * 3600 * 1000).toISOString(); // closeMs: 마감 직후(다음 날 00:00 UTC)

// 마감된 일봉만 남긴다. 행: [시작(초), 시, 고, 저, 종, 거래량, 마감시각(ms)]
function closedDailyRows(rows, now) {
  return rows.filter((r) => r[6] < now);
}

// 120일 단순이동평균 계산: [[시작(초), 값], ...] (120번째 봉부터)
function calcSma120Series(closed) {
  const out = [];
  let sum = 0;
  for (let i = 0; i < closed.length; i++) {
    sum += closed[i][4];
    if (i >= SMA_DAYS) sum -= closed[i - SMA_DAYS][4];
    if (i >= SMA_DAYS - 1) out.push([closed[i][0], sum / SMA_DAYS]);
  }
  return out;
}

function computeStrategySignal(rows, now) {
  const closed = closedDailyRows(rows, now);
  const n = closed.length;
  if (n < SMA_DAYS) throw new Error('일봉이 120개 미만');
  // 최근 구간에 빠진 날이 있으면 120일선이 어긋나므로 계산하지 않는다(야후 대체 자료에서 생길 수 있음)
  for (let i = Math.max(1, n - SMA_DAYS - 1); i < n; i++) {
    if (closed[i][0] - closed[i - 1][0] !== 86400) throw new Error(`일봉에 빠진 날이 있어 신호를 계산하지 않음(${new Date(closed[i - 1][0] * 1000).toISOString().slice(0, 10)} 다음)`);
  }
  const smaSeries = calcSma120Series(closed); // smaSeries[k] 는 closed[k + 119] 의 120일선
  const off = SMA_DAYS - 1;
  const aboveAt = (i) => closed[i][4] > smaSeries[i - off][1];
  const last = n - 1;
  const close = closed[last][4];
  const smaNow = smaSeries[last - off][1];
  const above = aboveAt(last);
  let streak = 0;
  for (let i = last; i >= off; i--) {
    if (aboveAt(i) === above) streak++;
    else break;
  }
  const dateInfo = (i) => {
    const kst = kstParts(closed[i][6] + 1);
    return { candleDateUtc: new Date(closed[i][0] * 1000).toISOString().slice(0, 10), closeDateKst: kst.slice(0, 10) };
  };
  // 신호 이력: 120일선을 아래→위로 넘은 날(매수) / 위→아래로 내려간 날(매도), 최근 것부터 10개
  const history = [];
  for (let i = last; i > off && history.length < 10; i--) {
    const now_ = aboveAt(i);
    if (now_ !== aboveAt(i - 1)) {
      history.push({ type: now_ ? 'buy' : 'sell', ...dateInfo(i), close: closed[i][4], sma120: smaSeries[i - off][1] });
    }
  }
  const kst = kstParts(closed[last][6] + 1);
  return {
    ...dateInfo(last),
    closeTimeKst: kst.slice(11, 16), // 항상 09:00
    close,
    sma120: smaNow,
    gapPct: (close / smaNow - 1) * 100,
    above,
    signal: above ? 'hold' : 'cash',
    streakDays: streak,
    streakCapped: streak >= n - off, // 받아온 기간 끝까지 같은 상태였다면 true
    history,
  };
}

// 전략 신호 API (코인 탭 신호 카드가 사용). /api/coin/signal 은 예전 주소라 같은 결과를 준다.
async function strategySignalHandler(_req, res) {
  try {
    // 마감 일봉 기준이라 하루(한국 09시 마감 직후까지) 캐시해도 안전하다.
    const r = await coinCached('sig:BTCUSDT:1d', dailyCloseTtl, () => loadKlines('BTCUSDT', '1d', COIN_INTERVALS['1d']));
    const sig = computeStrategySignal(r.data, Date.now());
    res.set('Cache-Control', 'no-store');
    res.json({ available: true, ...sig, source: r.data.source || 'binance', fetchedAt: r.at, delayed: r.delayed, ...staleInfo(r), error: r.error });
  } catch (e) {
    coinErr(res, e);
  }
}
app.get('/api/strategy/btc-sma120', strategySignalHandler);
app.get('/api/coin/signal', strategySignalHandler);

// 금 연동 코인(24시간 거래되는 금): 바이낸스에 실제로 있는 쌍만 돌려준다. (전체 시세 캐시를 같이 씀)
const GOLD_TOKEN_PAIRS = ['XAUTUSDT']; // 거래량이 더 많은 쪽 하나만(2026-12-23 사용자 선택)
app.get('/api/coin/gold-tokens', async (_req, res) => {
  try {
    let tk = null;
    try {
      tk = await coinCached('b:tickers', COIN_TTL.price, loadBinanceTickers);
    } catch (e) {
      // 바이낸스 시세가 없으면 야후(PAXG-USD, XAUT-USD) 현재가로 대신한다. 24시간 등락은 기준이 달라 비워 둔다.
      const got = await coinCached('y:gold-tokens', COIN_TTL.price, async () => {
        const out = [];
        for (const p of GOLD_TOKEN_PAIRS) {
          try {
            const m = (await fetchYahooChart(yfCoinSymbol(p), '1d', '1d')).chart.result[0].meta;
            if (typeof m.regularMarketPrice === 'number' && m.regularMarketPrice > 0) out.push({ symbol: p.replace('USDT', ''), pair: p, price: m.regularMarketPrice, ch24: null });
          } catch (_) { /* 이 코인은 건너뜀 */ }
        }
        if (!out.length) throw e;
        return out;
      });
      res.set('Cache-Control', 'no-store');
      return res.json({ available: true, tokens: got.data, source: 'yahoo', fetchedAt: got.at, delayed: got.delayed, ...staleInfo(got), error: got.error });
    }
    const tokens = GOLD_TOKEN_PAIRS.filter((p) => tk.data[p] && tk.data[p].last > 0).map((p) => ({
      symbol: p.replace('USDT', ''),
      pair: p,
      price: tk.data[p].last,
      ch24: tk.data[p].open > 0 ? (tk.data[p].last / tk.data[p].open - 1) * 100 : null,
    }));
    res.set('Cache-Control', 'no-store');
    res.json({ available: true, tokens, source: 'binance', fetchedAt: tk.at, delayed: tk.delayed, ...staleInfo(tk), error: tk.error });
  } catch (e) {
    coinErr(res, e);
  }
});

// 랭킹 표: CoinGecko(시총 순위·7일) + 바이낸스(실시간 가격·24시간 / 확정 일봉)
let cgCooldownUntil = 0;
async function loadCoinMarkets() {
  if (cgCooldownUntil > Date.now()) throw new Error(`HTTP 429 (CoinGecko 쉬는 중 ${Math.ceil((cgCooldownUntil - Date.now()) / 1000)}초)`);
  const headers = process.env.COINGECKO_API_KEY ? { 'x-cg-demo-api-key': process.env.COINGECKO_API_KEY } : {};
  const url =
    `${COINGECKO_BASE}/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&page=1` +
    '&sparkline=false&price_change_percentage=24h,7d';
  let arr;
  try {
    arr = await coinGetJson(url, headers);
  } catch (e) {
    coinLogFail('coingecko /coins/markets', e);
    if (e.status === 429) cgCooldownUntil = Date.now() + Math.max((e.retryAfter || 0) * 1000, 2 * 60 * 1000);
    throw e;
  }
  if (!Array.isArray(arr) || !arr.length) throw new Error('CoinGecko 빈 응답');
  return arr.map((c) => ({
    rank: c.market_cap_rank,
    id: c.id,
    symbol: String(c.symbol || '').toUpperCase(),
    name: c.name,
    price: c.current_price,
    ch24: c.price_change_percentage_24h_in_currency ?? c.price_change_percentage_24h ?? null,
    ch7d: c.price_change_percentage_7d_in_currency ?? null,
  }));
}

// 바이낸스 전체 시세(가벼운 MINI 형식) → { 'BTCUSDT': {last, open} }
async function loadBinanceTickers() {
  const arr = await binanceGet('/api/v3/ticker/24hr?type=MINI');
  const m = {};
  for (const t of arr) {
    if (typeof t.symbol === 'string' && t.symbol.endsWith('USDT')) {
      m[t.symbol] = { last: +t.lastPrice, open: +t.openPrice, qv: +t.quoteVolume || 0 };
    }
  }
  return m;
}

// 동시에 너무 많이 부르지 않도록 n개씩 나눠서 실행
// CoinGecko 를 못 받을 때의 대체 순위: 바이낸스 USDT 쌍을 24시간 거래대금 순으로 (스테이블코인·레버리지 토큰 제외)
const STABLE_BASES = new Set(['USDC', 'FDUSD', 'TUSD', 'USDP', 'DAI', 'USDE', 'EUR', 'EURI', 'AEUR', 'BUSD', 'USD1', 'XUSD', 'PYUSD', 'USDS', 'BFUSD', 'RLUSD', 'U', 'USDG', 'USDD', 'FRAX', 'LUSD', 'GUSD', 'AUSD', 'USDT0']);
async function buildVolumeRanking(tickers, limit, now) {
  const list = Object.entries(tickers)
    .map(([pair, t]) => ({ pair, base: pair.slice(0, -4), t }))
    .filter((x) => x.base && !STABLE_BASES.has(x.base) && !/(UP|DOWN|BULL|BEAR)$/.test(x.base) && x.t.qv > 0)
    .sort((a, b) => b.t.qv - a.t.qv)
    .slice(0, limit);
  const d = await coinPool(list, 8, (x) => getClosedDaily(x.pair, now));
  return list.map((x, i) => {
    const closed = d[i] ? d[i].closed : [];
    const p7 = closed.length >= 8 ? closed[closed.length - 8][1] : null;
    return {
      rank: i + 1, id: x.base.toLowerCase(), symbol: x.base, name: x.base,
      price: x.t.last,
      ch24: x.t.open > 0 ? (x.t.last / x.t.open - 1) * 100 : null,
      ch7d: p7 ? (x.t.last / p7 - 1) * 100 : null,
    };
  });
}

// 코인게코·바이낸스가 모두 막힐 때의 대체 순위: 대표 코인(대략 시가총액 순, 고정 목록)을 야후 일봉으로 채운다.
const YF_RANK_COINS = ['BTC', 'ETH', 'XRP', 'BNB', 'SOL', 'DOGE', 'TRX', 'ADA', 'LINK', 'AVAX', 'XLM', 'BCH', 'LTC', 'DOT', 'HBAR', 'SUI', 'SHIB', 'TON', 'UNI', 'AAVE'];
async function buildYahooRanking() {
  const out = await coinPool(YF_RANK_COINS, 6, async (sym) => {
    const rows = yfCoinRows(await fetchYahooChart(sym + '-USD', '1mo', '1d'), '1d');
    if (rows.length < 8) return null;
    const last = rows[rows.length - 1]; // [시작초, 시, 고, 저, 종, ...]
    const p7 = rows[rows.length - 8][4];
    return { symbol: sym, price: last[4], ch24: last[1] > 0 ? (last[4] / last[1] - 1) * 100 : null, ch7d: p7 > 0 ? (last[4] / p7 - 1) * 100 : null };
  });
  const list = out.filter(Boolean).map((c, i) => ({ rank: i + 1, id: c.symbol.toLowerCase(), symbol: c.symbol, name: c.symbol, price: c.price, ch24: c.ch24, ch7d: c.ch7d }));
  if (!list.length) throw new Error('야후 순위 실패');
  return list;
}

async function coinPool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]).catch(() => null);
      }
    })
  );
  return out;
}

// 마감된 최근 일봉으로 확정 값 계산: 종가, 전일 대비, 7일 전 대비
async function getClosedDaily(symbol, now) {
  const r = await coinCached(`d9:${symbol}`, COIN_TTL.daily, async () => {
    try {
      const rows = await binanceGet(`/api/v3/klines?symbol=${symbol}&interval=1d&limit=10`);
      return rows.map((x) => [Math.floor(x[0] / 1000), +x[4], x[6]]);
    } catch (e) {
      // 바이낸스가 막히면 야후 일봉으로 대신(야후에 없는 코인이면 이 줄은 비게 된다)
      const rows = yfCoinRows(await fetchYahooChart(yfCoinSymbol(symbol), '1mo', '1d'), '1d').slice(-10);
      if (!rows.length) throw e;
      return rows.map((x) => [x[0], x[4], x[6]]);
    }
  });
  return { closed: r.data.filter((x) => x[2] < now), delayed: r.delayed };
}

async function getConfirmedDaily(symbol, now) {
  const r = await getClosedDaily(symbol, now);
  const closed = r.closed;
  if (closed.length < 8) return null;
  const c = closed[closed.length - 1];
  const p1 = closed[closed.length - 2][1];
  const p7 = closed[closed.length - 8][1];
  return { price: c[1], ch24: (c[1] / p1 - 1) * 100, ch7d: (c[1] / p7 - 1) * 100, closeMs: c[2] + 1, delayed: r.delayed };
}

app.get('/api/coin/ranking', async (req, res) => {
  const limit = [10, 20, 50, 100].includes(+req.query.limit) ? +req.query.limit : 10;
  const mode = req.query.mode === 'final' ? 'final' : 'live';
  try {
    let cgError = null;
    const [mk0, tk] = await Promise.all([
      coinCached('cg:markets', COIN_TTL.ranking, loadCoinMarkets).catch((e) => {
        cgError = String((e && e.message) || e);
        return null;
      }),
      coinCached('b:tickers', COIN_TTL.price, loadBinanceTickers).catch(() => null),
    ]);
    const tickers = tk ? tk.data : {};
    const now = Date.now();
    let mk = mk0;
    let rankSource = 'coingecko';
    if (!mk) {
      // CoinGecko 실패 → 바이낸스 거래대금 순으로 대체 (화면에 대체 순위라고 표시됨)
      if (!tk) {
        // 코인게코·바이낸스가 둘 다 막히면(렌더 서버에서 바이낸스는 막힘) 야후로 대표 코인 순위를 대신 보여 준다.
        let yf;
        try {
          yf = await coinCached('fb:rank:yahoo', 5 * 60 * 1000, buildYahooRanking);
        } catch (_) {
          throw new Error(`CoinGecko 실패(${cgError}) + 바이낸스 시세도 실패`);
        }
        mk = { data: yf.data, at: yf.at, delayed: yf.delayed, error: cgError };
        rankSource = 'yahoo-fixed';
      } else {
        const fb = await coinCached(`fb:rank:${limit}`, COIN_TTL.price, () => buildVolumeRanking(tickers, limit, now));
        mk = { data: fb.data, at: fb.at, delayed: fb.delayed, error: cgError };
        rankSource = 'binance-volume';
      }
    }
    const priceSource = tk ? 'binance' : 'coingecko'; // 바이낸스 시세를 못 받으면 코인게코 가격을 쓴다(화면에 표시)
    let delayed = mk.delayed || (tk ? tk.delayed : false);
    const base = mk.data.slice(0, limit);
    let rows;

    if (mode === 'live') {
      rows = base.map((c) => {
        const pair = c.symbol + 'USDT';
        const t = tickers[pair];
        // 같은 심볼의 다른 코인과 헷갈리는 경우를 막기 위해 CoinGecko 가격과 15% 넘게 다르면 쓰지 않는다.
        const ok = t && t.last > 0 && c.price > 0 && Math.abs(t.last / c.price - 1) < 0.15;
        return {
          rank: c.rank, symbol: c.symbol, name: c.name,
          pair: ok || !tk ? pair : null, // 바이낸스 시세가 없을 땐 차트(야후 대체)를 열 수 있게 둔다
          price: ok ? t.last : c.price,
          ch24: ok && t.open > 0 ? (t.last / t.open - 1) * 100 : c.ch24,
          ch7d: c.ch7d,
        };
      });
    } else {
      const list = await coinPool(base, 8, async (c) => {
        const pair = c.symbol + 'USDT';
        const t = tickers[pair];
        if (tk && (!t || !(c.price > 0) || Math.abs(t.last / c.price - 1) >= 0.15)) return null;
        return getConfirmedDaily(pair, now);
      });
      rows = base.map((c, i) => {
        const d = list[i];
        if (d) {
          if (d.delayed) delayed = true;
        }
        return {
          rank: c.rank, symbol: c.symbol, name: c.name,
          pair: d ? c.symbol + 'USDT' : null,
          price: d ? d.price : null,
          ch24: d ? d.ch24 : null,
          ch7d: d ? d.ch7d : null,
        };
      });
    }
    // 가장 최근에 마감된 일봉의 마감 시각 = 오늘 UTC 0시 = 한국시간 오늘 09:00
    const closeMs = Math.floor(now / 86400000) * 86400000;
    const confirmedKst = new Date(closeMs + 9 * 3600 * 1000).toISOString();
    res.set('Cache-Control', 'no-store');
    res.json({
      available: true, mode, limit, rows, delayed, rankSource, priceSource, cgError, ...staleInfo(mk),
      asOf: now,
      confirmedDateKst: confirmedKst.slice(0, 10),
      error: mk.error,
    });
  } catch (e) {
    coinErr(res, e);
  }
});

// ---------------------------------------------------------------------------
// S&P 500 과거 차트 (1927~): 과거 자료는 저장소의 정적 파일(data/sp500-base.json),
// 그 이후 며칠치만 접속 때 야후 ^GSPC 일봉에서 이어받아 합친다(메모리 캐시).
// 서버 재시작으로 캐시가 사라져도 다음 접속 때 다시 이어받으므로 파일 저장이 필요 없다.
// 행 형식: [날짜,시가,고가,저가,종가,5일선,20일선,60일선,120일선,240일선] (이평선은 종가 단순이동평균)
// ---------------------------------------------------------------------------
const fs = require('fs');
const zlib = require('zlib');

const SP500_BASE_FILE = path.join(__dirname, 'data', 'sp500-base.json');
const SP500_MA = [5, 20, 60, 120, 240];
const SP500_TTL_MS = 30 * 60 * 1000; // 이어받기 결과를 30분 동안 재사용
let sp500Base = null; // 저장소 정적 파일(읽기 전용)
let sp500Cache = null; // { at, tail, json(str), gz(Buffer), lastDate, tailError }
let sp500Pending = null;

function sp500LoadBase() {
  if (!sp500Base) sp500Base = JSON.parse(fs.readFileSync(SP500_BASE_FILE, 'utf8'));
  return sp500Base;
}

// 이평선 5개를 전체 종가로 다시 계산한다(종가를 센트 정수로 바꿔 합계 오차가 쌓이지 않게 함).
// 저장소 정적 파일의 과거 줄(keep 개)은 이미 확인된 값을 그대로 두고, 그 뒤 새 줄만 새로 계산한다.
// (과거 줄을 통째로 다시 계산하면 계산 방식 차이로 소수 둘째 자리가 ±0.01 바뀌는 곳이 940줄쯤 생긴다)
function sp500WithMa(rows, keep) {
  const cents = rows.map((r) => Math.round(r[4] * 100));
  const out = new Array(rows.length);
  const sums = SP500_MA.map(() => 0);
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i].slice(0, 5);
    SP500_MA.forEach((n, k) => {
      sums[k] += cents[i];
      if (i >= n) sums[k] -= cents[i - n];
      row.push(i >= n - 1 ? Math.round(sums[k] / n) / 100 : null);
    });
    out[i] = i < keep ? rows[i] : row;
  }
  return out;
}

const r2 = (v) => Math.round(v * 100) / 100;
const etDateFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });

// 야후 일봉 → 행 배열. 미국 장 마감 뒤(한국시간 다음날 06:30 = 해당일 21:30 UTC)가 아니면 그 날 봉은 버린다
// (장중 값이 든 마지막 줄을 넣지 않고 전날까지만 저장).
// 드라이브에 매일 자동으로 갱신되는 OHLC CSV(링크 공유)로 야후가 비운 확정 봉을 채운다. 야후에 그 날이 있으면 야후가 우선.
const DRIVE_OHLC_IDS = { sp500: '1VMwRLSvXiN_ekpiKRix3lVlUwat-7dtz', kospi: '1zUs8SHp-KE0wSk3u6kqSOCoXS5pT4cDx', ixic: '1Y8eemrvop_wP3NzJRqLEtUl-ylKX7Dmu' };
async function driveOhlcFill(tail, key, baseLast, nowMs, confirmAt, filled) {
  const id = DRIVE_OHLC_IDS[key];
  if (!id) return { tail, error: null };
  try {
    const res = await fetch(`https://drive.google.com/uc?export=download&id=${id}`, { redirect: 'follow', signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error('드라이브 HTTP ' + res.status);
    const have = new Set(tail.map((r) => r[0]));
    const add = [];
    for (const line of (await res.text()).split(/\r?\n/)) {
      const [d, o, h, l, c] = line.trim().split(',');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d <= baseLast || have.has(d)) continue;
      const v = [o, h, l, c].map(Number);
      if (!v.every((x) => Number.isFinite(x) && x > 0) || v[2] > Math.min(v[0], v[3]) || v[1] < Math.max(v[0], v[3])) continue;
      if (nowMs < Date.parse(d + confirmAt)) continue; // 아직 확정 전
      add.push([d, r2(v[0]), r2(v[1]), r2(v[2]), r2(v[3])]);
      filled.push(d + ':drive');
    }
    return { tail: add.length ? tail.concat(add).sort((a, b) => (a[0] < b[0] ? -1 : 1)) : tail, error: null };
  } catch (e) {
    return { tail, error: String((e && e.message) || e) };
  }
}
// 야후 일봉이 비어도 같은 날 5분 봉은 대개 살아 있다: 그걸로 일봉을 재구성(종가는 정확, 시·고·저는 0.02% 안쪽 오차)
async function intradayRebuild(symbol, tail, empty, tz, filled) {
  const have = new Set(tail.map((r) => r[0]));
  const need = (empty || []).filter((d) => !have.has(d));
  if (!need.length) return tail;
  try {
    const r = (await fetchYahooChart(symbol, '1mo', '5m')).chart.result[0];
    const q = r.indicators.quote[0];
    const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
    const days = {};
    (r.timestamp || []).forEach((t, i) => {
      const o = q.open[i], h = q.high[i], l = q.low[i], c = q.close[i];
      if (![o, h, l, c].every((v) => typeof v === 'number' && isFinite(v))) return;
      (days[fmt.format(new Date(t * 1000))] ||= []).push([o, h, l, c]);
    });
    const add = [];
    for (const d of need) {
      const b = days[d];
      if (!b || b.length < 20) continue; // 봉이 너무 적으면 믿지 않음
      const row = [d, r2(b[0][0]), r2(Math.max(...b.map((x) => x[1]))), r2(Math.min(...b.map((x) => x[2]))), r2(b[b.length - 1][3])];
      if (row[3] > Math.min(row[1], row[4]) || row[2] < Math.max(row[1], row[4])) continue;
      add.push(row);
      filled.push(d + ':5m');
    }
    return add.length ? tail.concat(add).sort((a, b) => (a[0] < b[0] ? -1 : 1)) : tail;
  } catch (e) {
    console.error('intradayRebuild 실패', e && e.message);
    return tail;
  }
}
// 금 장중 임시 값: 금 코인(PAXG, 현물과 하루 등락률 오차 평균 0.23%)의 움직임을 마지막 확정 현물 종가에 맞춰(비율 보정) 오늘 봉을 만든다.
// 금 선물(GC=F)은 장 열림·날짜 판단에만 쓴다. 금 코인이 안 되면 선물 움직임을 같은 방식으로 보정해 쓴다.
function nyCloseMs(date) { // 해당 날짜 뉴욕 17:00 의 UTC 시각(ms) — 서머타임 자동 반영
  for (const h of [21, 22]) {
    const t = Date.parse(date + 'T' + h + ':00:00Z');
    if (new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', hour12: false }).format(new Date(t)).replace(/\D/g, '') === '17') return t;
  }
  return Date.parse(date + 'T22:00:00Z');
}
async function goldLiveAdjust(body, lastRow, nowMs) {
  const spot = lastRow && lastRow[4];
  if (!spot) return body;
  const refMs = nyCloseMs(lastRow[0]);
  const startMs = nyCloseMs(new Date(Date.parse(body.date + 'T12:00:00Z') - 86400000).toISOString().slice(0, 10)); // 오늘 봉이 시작하는 시각(전날 뉴욕 17:00)
  try {
    const r = (await fetchYahooChart('PAXG-USD', '10d', '5m')).chart.result[0];
    const q = r.indicators.quote[0];
    const bars = [];
    (r.timestamp || []).forEach((t, i) => {
      const o = q.open[i], h = q.high[i], l = q.low[i], c = q.close[i];
      if ([o, h, l, c].every((v) => typeof v === 'number' && isFinite(v))) bars.push({ t: t * 1000, o, h, l, c });
    });
    const at = (ms) => { let b = null; for (const x of bars) { if (x.t <= ms) b = x; else break; } return b; };
    const refBar = at(refMs);
    if (!refBar || refMs - refBar.t > 3 * 3600 * 1000) throw new Error('금 코인 기준 시각 값 없음');
    const k = spot / refBar.c;
    const win = bars.filter((x) => x.t >= startMs);
    if (win.length < 3) throw new Error('금 코인 오늘 봉 부족');
    const last = win[win.length - 1];
    if (nowMs - last.t > 30 * 60 * 1000) throw new Error('금 코인 시세 멈춤');
    return Object.assign(body, {
      open: r2(win[0].o * k), high: r2(Math.max(...win.map((x) => x.h)) * k), low: r2(Math.min(...win.map((x) => x.l)) * k), price: r2(last.c * k),
      marketTime: Math.floor(last.t / 1000), source: 'paxg', delaySec: Math.max(0, Math.round((nowMs - last.t) / 1000)),
      refPrice: r2(last.c * k),
    });
  } catch (e) {
    console.error('[gold-live] 금 코인 실패, 선물 보정으로 대체:', String((e && e.message) || e));
    // 선물: 어제(직전 확정 선물 종가) 대비 움직임을 현물 종가에 적용
    if (body.shifted) throw new Error('금 코인 실패, 새 거래일 봉은 선물로 못 만듦');
    const fp = body.prevFutClose;
    if (!fp) return body;
    const k = spot / fp;
    return Object.assign(body, { open: r2(body.open * k), high: r2(body.high * k), low: r2(body.low * k), price: r2(body.price * k), source: 'futures', refPrice: r2(body.price * k) });
  }
}
// 점검 결과: 야후가 빈 칸으로 준 날 중 끝내 못 채운 날
function missingAfterFill(empty, tail, patchBase) {
  const have = new Set(tail.map((r) => r[0]));
  return (empty || []).filter((d) => { const w = new Date(d + 'T00:00:00Z').getUTCDay(); return !have.has(d) && w !== 0 && w !== 6; }); // 토·일은 휴장이라 빈 칸이 정상
}
function setHealthHeaders(res, KEY, c) {
  if (c.missing && c.missing.length) res.set(`X-${KEY}-Missing`, c.missing.join(','));
  if (c.filled && c.filled.length) res.set(`X-${KEY}-Filled`, c.filled.join(','));
}

// 야후가 빈 칸으로 주는 날을 위한 수동 보충: data/<키>-patch.json ([날짜,시,고,저,종] 목록, 드라이브 CSV 값). 야후에 그 날이 있으면 야후 값이 우선이다.
function applyBarPatch(tail, key, baseLast) {
  try {
    const f = path.join(__dirname, 'data', key + '-patch.json');
    if (!fs.existsSync(f)) return tail;
    const have = new Set(tail.map((r) => r[0]));
    const add = JSON.parse(fs.readFileSync(f, 'utf8')).filter((r) => Array.isArray(r) && r[0] > baseLast && !have.has(r[0]) && r.slice(1, 5).every((v) => typeof v === 'number' && isFinite(v)));
    return add.length ? tail.concat(add).sort((a, b) => (a[0] < b[0] ? -1 : 1)) : tail;
  } catch (e) {
    console.error(`[${key}] 보충 파일 읽기 실패:`, String((e && e.message) || e));
    return tail;
  }
}

function sp500ParseYahoo(json, afterDate, nowMs, opt) {
  const fmt = (opt && opt.fmt) || etDateFmt;
  const confirmAt = (opt && opt.confirmAt) || 'T21:30:00Z';
  const r = json.chart.result[0];
  const q = (r.indicators && r.indicators.quote && r.indicators.quote[0]) || {};
  const rows = [];
  const empty = []; // 야후에 칸은 있는데 값이 비어 있거나(걸러낸) 날짜 — 점검용
  for (let i = 0; i < (r.timestamp || []).length; i++) {
    const o = q.open[i], h = q.high[i], l = q.low[i], c = q.close[i];
    const date = fmt.format(new Date(r.timestamp[i] * 1000));
    if (![o, h, l, c].every((v) => typeof v === 'number' && isFinite(v))) {
      if (date > afterDate && nowMs >= Date.parse(date + confirmAt)) empty.push(date);
      continue;
    }
    if (date <= afterDate) continue;
    if (nowMs < Date.parse(date + confirmAt)) continue; // 아직 확정 전
    // 선물(금)은 정규장 끝(endAt) 뒤 곧바로 새 거래일이 시작되는데, 야후가 그 첫 시간 값을 방금 끝난 날의 마지막 칸에 섞어 내보낸 적이 있다(2026-12-23).
    // 마지막 칸인데 시세 시각이 그 날의 장 끝(endAt)을 넘었다면 하루치가 아니므로 붙이지 않는다. (야후가 칸을 나누면 다음 갱신 때 붙는다)
    if (opt && opt.endAt && i === r.timestamp.length - 1 && r.meta && typeof r.meta.regularMarketTime === 'number' && r.meta.regularMarketTime * 1000 > Date.parse(date + opt.endAt)) { empty.push(date); continue; }
    rows.push([date, r2(o), r2(h), r2(l), r2(c)]);
  }
  rows.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const out = rows.filter((row, i) => i === 0 || row[0] !== rows[i - 1][0]);
  out.empty = [...new Set(empty)];
  return out;
}

async function sp500Refresh() {
  const base = sp500LoadBase();
  const baseLast = base[base.length - 1][0];
  const nowMs = Date.now();
  const gapDays = Math.ceil((nowMs - Date.parse(baseLast + 'T00:00:00Z')) / 86400000);
  const range = gapDays <= 80 ? '3mo' : gapDays <= 350 ? '1y' : gapDays <= 1800 ? '5y' : 'max';
  let tail = [];
  let tailError = null;
  let empty = [];
  const filled = [];
  try {
    tail = sp500ParseYahoo(await fetchYahooChart('^GSPC', range, '1d'), baseLast, nowMs);
    empty = tail.empty || [];
  } catch (e) {
    tailError = String((e && e.message) || e);
    console.error('[sp500] 야후 이어받기 실패:', tailError);
    if (sp500Cache) tail = sp500Cache.tail; // 이전에 받은 값이 있으면 유지
  }
  const dr = await driveOhlcFill(tail, 'sp500', baseLast, nowMs, 'T21:30:00Z', filled);
  dr.tail = await intradayRebuild('^GSPC', dr.tail, empty, 'America/New_York', filled);
  tail = applyBarPatch(dr.tail, 'sp500', baseLast);
  const missing = missingAfterFill(empty, tail);
  const rows = sp500WithMa(base.concat(tail), base.length);
  const json = '[\n' + rows.map((x) => JSON.stringify(x)).join(',\n') + '\n]\n';
  sp500Cache = {
    at: tailError ? nowMs - SP500_TTL_MS + 2 * 60 * 1000 : nowMs, // 실패하면 2분 뒤 다시 시도
    tail,
    json,
    gz: zlib.gzipSync(json),
    lastDate: rows[rows.length - 1][0],
    tailError,
    missing,
    filled,
  };
  return sp500Cache;
}

const LIVE_SRC = {}; // 차트 탭별 실시간 현재가를 돌려주는 함수(아침 시황이 같은 값을 쓰려고)
const SIGNAL_SRC = {}; // /api/signal 이 읽을 지수별 저장 자료 (키 → 자료를 돌려주는 함수)
async function sp500Get() {
  if (sp500Cache && Date.now() - sp500Cache.at < SP500_TTL_MS) return sp500Cache;
  if (!sp500Pending) sp500Pending = sp500Refresh().finally(() => { sp500Pending = null; });
  return sp500Pending;
}

SIGNAL_SRC.sp500 = sp500Get;
// 차트 페이지(public/sp500/index.html)가 상대 경로 'data.json'으로 읽는 주소. 정적 파일보다 먼저 등록한다.
app.get('/sp500/data.json', async (req, res) => {
  try {
    const c = await sp500Get();
    res.set('Content-Type', 'application/json; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=300');
    res.set('X-SP500-Last-Date', c.lastDate);
    if (c.tailError) res.set('X-SP500-Tail-Error', encodeURIComponent(c.tailError));
    setHealthHeaders(res, 'SP500', c);
    res.set('Vary', 'Accept-Encoding');
    if (/\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
      res.set('Content-Encoding', 'gzip');
      return res.send(c.gz);
    }
    res.send(c.json);
  } catch (e) {
    res.status(502).json({ error: String((e && e.message) || e) });
  }
});

// ---------------------------------------------------------------------------
// /api/spx-live : S&P 500 오늘(진행 중) 봉. 저장 자료(data.json)에는 절대 넣지 않고 화면에서만 덮어 그린다.
//   장중:   { state:'open',   date, open, high, low, price, delaySec, marketTime, fetchedAt }
//   닫힘:   { state:'closed', date(마지막 봉 날짜), ... }  (주말·휴장·장 마감 후 → 화면은 확정 봉 그대로)
//   실패:   HTTP 502 { error, upstreamStatus, reason }       (값을 만들어 내지 않는다)
// 야후 지수 시세는 약 15분 지연일 수 있다. 1~2분 캐시.
// ---------------------------------------------------------------------------
const SPX_LIVE_TTL_MS = 90 * 1000;
const SPX_LIVE_ERR_TTL_MS = 30 * 1000;
const SPX_STALE_MS = 60 * 60 * 1000; // 장중인데 시세 시각이 1시간 넘게 멈춰 있으면 "실패"로 본다
let spxLiveCache = null; // { at, ttl, status, body }
let spxLivePending = null;

function spxLiveParse(json, nowMs, opt) {
  const fmt = (opt && opt.fmt) || etDateFmt;
  const r = json.chart.result[0];
  const m = r.meta || {};
  let q = (r.indicators && r.indicators.quote && r.indicators.quote[0]) || {};
  const ts = r.timestamp || [];
  let i = ts.length - 1;
  while (i >= 0 && ![q.open[i], q.high[i], q.low[i]].every((v) => typeof v === 'number' && isFinite(v))) i--;
  if (i < 0) throw Object.assign(new Error('오늘 봉 없음'), { reason: 'no-bar' });
  const date = fmt.format(new Date(ts[i] * 1000));
  // 새 거래일이 막 시작한 봉은 야후가 시·고·저를 0 으로 줄 때가 있다(금 선물 2026-12-31) → 종가로 대신 채운다
  const pos = (v) => (typeof v === 'number' && v > 0 ? v : q.close[i]);
  q = { open: q.open.map((v, k) => (k === i ? pos(v) : v)), high: q.high.map((v, k) => (k === i ? pos(v) : v)), low: q.low.map((v, k) => (k === i ? pos(v) : v)), close: q.close };
  const price = typeof m.regularMarketPrice === 'number' ? m.regularMarketPrice : q.close[i];
  if (typeof price !== 'number' || !isFinite(price)) throw Object.assign(new Error('현재가 없음'), { reason: 'no-price' });
  const reg = (m.currentTradingPeriod && m.currentTradingPeriod.regular) || null;
  const marketTime = (m.regularMarketTime || ts[i]) * 1000;
  const today = fmt.format(new Date(nowMs));
  const inSession = !!reg && nowMs >= reg.start * 1000 && (opt && opt.endAt ? nowMs < Date.parse(date + opt.endAt) : nowMs < reg.end * 1000 + ((opt && opt.endExtraMs) || 0)) && date === today;
  const body = {
    date,
    open: r2(q.open[i]),
    high: r2(Math.max(q.high[i], typeof m.regularMarketDayHigh === 'number' ? m.regularMarketDayHigh : -Infinity, price)),
    low: r2(Math.min(q.low[i], typeof m.regularMarketDayLow === 'number' ? m.regularMarketDayLow : Infinity, price)),
    price: r2(price),
    marketTime: Math.floor(marketTime / 1000),
    fetchedAt: Math.floor(nowMs / 1000),
  };
  if (!inSession) return Object.assign(body, { state: 'closed' });
  if (nowMs - marketTime > SPX_STALE_MS) throw Object.assign(new Error('시세 시각이 멈춰 있음'), { reason: 'stale' });
  return Object.assign(body, { state: 'open', delaySec: Math.max(0, Math.round((nowMs - marketTime) / 1000)) });
}

async function spxLiveRefresh() {
  const nowMs = Date.now();
  try {
    const body = spxLiveParse(await fetchYahooChart('^GSPC', '5d', '1d'), nowMs);
    // 확정 봉이 새로 생길 시각(그날 21:30 UTC = 한국시간 06:30)이 지났는데 저장 자료 캐시가 아직 옛것이면 바로 갱신하게 한다.
    if (sp500Cache && body.date > sp500Cache.lastDate && nowMs >= Date.parse(body.date + 'T21:30:00Z')) sp500Cache.at = 0;
    spxLiveCache = { at: nowMs, ttl: SPX_LIVE_TTL_MS, status: 200, body };
  } catch (e) {
    const msg = String((e && e.message) || e);
    const m = /Yahoo HTTP (\d+)/.exec(msg);
    const upstreamStatus = m ? Number(m[1]) : null;
    console.error('[spx-live] 실패:', msg);
    spxLiveCache = {
      at: nowMs,
      ttl: SPX_LIVE_ERR_TTL_MS,
      status: 502,
      body: { error: msg, upstreamStatus, reason: (e && e.reason) || (upstreamStatus ? 'http' : 'network'), fetchedAt: Math.floor(nowMs / 1000) },
    };
  }
  return spxLiveCache;
}

LIVE_SRC.sp500 = async () => {
  let c = spxLiveCache;
  if (!c || Date.now() - c.at >= c.ttl) {
    if (!spxLivePending) spxLivePending = spxLiveRefresh().finally(() => { spxLivePending = null; });
    c = await spxLivePending;
  }
  return c;
};
app.get('/api/spx-live', async (_req, res) => {
  let c = spxLiveCache;
  if (!c || Date.now() - c.at >= c.ttl) {
    if (!spxLivePending) spxLivePending = spxLiveRefresh().finally(() => { spxLivePending = null; });
    c = await spxLivePending;
  }
  res.set('Cache-Control', 'no-store');
  res.status(c.status).json(c.body);
});

// ---------------------------------------------------------------------------
// 비트코인 차트: 과거 자료는 저장소 정적 파일(data/btc-base.json, 야후 BTC-USD 일봉 2014-09-17~),
// 그 이후는 접속 때 야후에서 이어받아 합친다(메모리 캐시). 일봉은 UTC 기준(한국시간 오전 9시 마감).
// 확정 봉만 넣는다: 해당 UTC일이 끝난 뒤 한국시간 9시 10분(= 다음날 00:10 UTC)이 지나야 붙는다.
// 야후에서 못 받으면 드라이브 BTC_ohlc.csv(링크 공유가 켜져 있을 때만 서버가 읽을 수 있음)로 대신 이어 붙인다.
// 행 형식은 S&P 와 같다: [날짜,시가,고가,저가,종가,5일선,20일선,60일선,120일선,240일선]
// ---------------------------------------------------------------------------
const BTC_BASE_FILE = path.join(__dirname, 'data', 'btc-base.json');
const BTC_CSV_URL = process.env.BTC_CSV_URL || 'https://drive.google.com/uc?export=download&id=1DpBB3_mxpjHa7o4zu6vSSnEmFEWldKzq';
const BTC_TTL_MS = 30 * 60 * 1000;
const BTC_CONFIRM_DELAY_MS = 86400000 + 10 * 60 * 1000; // UTC일 시작 + 24시간 10분
let btcBase = null;
let btcCache = null; // { at, tail, json, gz, lastDate, tailError, csvError, source }
let btcPending = null;

function btcLoadBase() {
  if (!btcBase) btcBase = JSON.parse(fs.readFileSync(BTC_BASE_FILE, 'utf8'));
  return btcBase;
}
const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);

// 야후 BTC-USD 일봉 → 확정 행만. 값이 비어 있는 날(야후가 가끔 비워 둠)은 건너뛰고 만들어 넣지 않는다.
function btcParseYahoo(json, afterDate, nowMs) {
  const r = json.chart.result[0];
  const q = (r.indicators && r.indicators.quote && r.indicators.quote[0]) || {};
  const rows = [];
  for (let i = 0; i < (r.timestamp || []).length; i++) {
    const o = q.open[i], h = q.high[i], l = q.low[i], c = q.close[i];
    if (![o, h, l, c].every((v) => typeof v === 'number' && isFinite(v) && v > 0)) continue;
    const date = utcDay(r.timestamp[i] * 1000);
    if (date <= afterDate) continue;
    if (nowMs < Date.parse(date + 'T00:00:00Z') + BTC_CONFIRM_DELAY_MS) continue; // 아직 확정 전
    rows.push([date, r2(o), r2(h), r2(l), r2(c)]);
  }
  rows.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return rows.filter((row, i) => i === 0 || row[0] !== rows[i - 1][0]);
}

// 드라이브 CSV(Date,Open,High,Low,Close) → 확정 행만. 한국시간 9시 10분 전의 마지막 줄(장중 값)은 넣지 않는다.
function btcParseCsv(text, afterDate, nowMs) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
  if (!lines.length || !/^date,open,high,low,close/i.test(lines[0])) throw new Error('CSV 형식이 아님(링크 공유가 꺼져 있으면 로그인 화면이 옴)');
  const rows = [];
  for (const ln of lines.slice(1)) {
    const [date, o, h, l, c] = ln.split(',');
    const v = [o, h, l, c].map(Number);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !v.every((x) => isFinite(x) && x > 0)) continue;
    if (date <= afterDate) continue;
    if (nowMs < Date.parse(date + 'T00:00:00Z') + BTC_CONFIRM_DELAY_MS) continue;
    rows.push([date, r2(v[0]), r2(v[1]), r2(v[2]), r2(v[3])]);
  }
  rows.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return rows.filter((row, i) => i === 0 || row[0] !== rows[i - 1][0]);
}

// 코인베이스 BTC-USD 일봉(UTC) → 확정 행. 야후가 비운 날을 채우는 용도. 응답: [시각(초), 저가, 고가, 시가, 종가, 거래량]
const BTC_COINBASE_URL = process.env.BTC_COINBASE_URL || 'https://api.exchange.coinbase.com/products/BTC-USD/candles';
async function btcCoinbaseRows(fromDate, toDate, nowMs, url = BTC_COINBASE_URL) {
  const start = new Date(Date.parse(fromDate + 'T00:00:00Z')).toISOString();
  const end = new Date(Date.parse(toDate + 'T00:00:00Z') + 86400000).toISOString();
  const res = await fetch(`${url}?granularity=86400&start=${start}&end=${end}`, {
    headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error('Coinbase HTTP ' + res.status);
  const arr = await res.json();
  if (!Array.isArray(arr)) throw new Error('Coinbase 응답 형식 이상');
  const rows = [];
  for (const c of arr) {
    const [t, l, h, o, cl] = c;
    if (![t, l, h, o, cl].every((v) => typeof v === 'number' && isFinite(v)) || [l, h, o, cl].some((v) => v <= 0)) continue;
    const date = utcDay(t * 1000);
    if (nowMs < Date.parse(date + 'T00:00:00Z') + BTC_CONFIRM_DELAY_MS) continue; // 확정 전
    rows.push([date, r2(o), r2(h), r2(l), r2(cl)]);
  }
  rows.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return rows;
}

async function btcRefresh() {
  const base = btcLoadBase();
  const baseLast = base[base.length - 1][0];
  const nowMs = Date.now();
  let tail = [];
  let tailError = null;
  let csvError = null;
  let coinbaseError = null;
  let source = 'yahoo';
  try {
    const p1 = Math.floor(Date.parse(baseLast + 'T00:00:00Z') / 1000) - 2 * 86400;
    tail = btcParseYahoo(await fetchYahooChart('BTC-USD', { period1: p1, period2: Math.floor(nowMs / 1000) + 86400 }, '1d'), baseLast, nowMs);
  } catch (e) {
    tailError = String((e && e.message) || e);
    console.error('[btc] 야후 이어받기 실패:', tailError);
  }
  // 빠진 확정 봉(야후가 실패했거나 어느 날 칸을 비워 둔 경우)을 채운다. 순서: 야후 → 코인베이스 → 드라이브 CSV.
  // 야후는 매번 처음부터 다시 받으므로, 야후가 나중에 그 날을 채우면 자동으로 야후 값으로 바뀐다.
  const expectedLast = utcDay(nowMs - BTC_CONFIRM_DELAY_MS); // 지금 확정돼 있어야 하는 마지막 UTC일
  const missingDates = () => {
    const have = new Set(tail.map((r) => r[0]));
    const out = [];
    for (let t = Date.parse(baseLast + 'T00:00:00Z') + 86400000; utcDay(t) <= expectedLast; t += 86400000) if (!have.has(utcDay(t))) out.push(utcDay(t));
    return out;
  };
  const filled = []; // "날짜:출처" — 응답 헤더 X-BTC-Filled 로 알려 준다
  let missing = missingDates();
  if (missing.length) {
    try {
      const got = await btcCoinbaseRows(missing[0], missing[missing.length - 1], nowMs);
      for (const r of got) if (missing.includes(r[0])) { tail.push(r); filled.push(r[0] + ':coinbase'); }
    } catch (e) {
      coinbaseError = String((e && e.message) || e);
      console.error('[btc] 코인베이스 대체 이어받기 실패:', coinbaseError);
    }
    missing = (tail.sort((a, b) => (a[0] < b[0] ? -1 : 1)), missingDates());
  }
  if (missing.length) {
    try {
      const res = await fetch(BTC_CSV_URL, { redirect: 'follow', signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error('CSV HTTP ' + res.status);
      const have = new Set(tail.map((r) => r[0]));
      for (const r of btcParseCsv(await res.text(), baseLast, nowMs)) if (!have.has(r[0])) { tail.push(r); filled.push(r[0] + ':csv'); }
      tail.sort((a, b) => (a[0] < b[0] ? -1 : 1));
    } catch (e) {
      csvError = String((e && e.message) || e);
      console.error('[btc] CSV 대체 이어받기 실패:', csvError);
    }
  }
  if (filled.length) source = tailError ? 'fallback' : 'yahoo+fallback';
  if (tailError && !tail.length && btcCache) tail = btcCache.tail; // 둘 다 못 받았으면 이전에 받은 값을 유지
  missing = missingDates(); // 모든 보충을 마친 뒤에도 비어 있는 날
  const rows = sp500WithMa(base.concat(tail), 0);
  const json = '[\n' + rows.map((x) => JSON.stringify(x)).join(',\n') + '\n]\n';
  const failed = !!tailError && source === 'yahoo';
  btcCache = {
    at: failed ? nowMs - BTC_TTL_MS + 2 * 60 * 1000 : nowMs, // 실패하면 2분 뒤 다시 시도
    tail,
    json,
    gz: zlib.gzipSync(json),
    lastDate: rows[rows.length - 1][0],
    tailError,
    csvError,
    coinbaseError,
    filled,
    source,
    missing,
  };
  return btcCache;
}

async function btcGet() {
  const now = Date.now();
  if (btcCache) {
    const fresh = now - btcCache.at < BTC_TTL_MS;
    // 어제(UTC) 봉이 확정될 시각(00:10 UTC)이 지났는데 아직 안 붙었으면, 2분 간격으로 다시 시도한다.
    const expected = utcDay(now - BTC_CONFIRM_DELAY_MS);
    const behind = btcCache.lastDate < expected && now - btcCache.at > 2 * 60 * 1000;
    if (fresh && !behind) return btcCache;
  }
  if (!btcPending) btcPending = btcRefresh().finally(() => { btcPending = null; });
  return btcPending;
}

app.get('/btc/data.json', async (req, res) => {
  try {
    const c = await btcGet();
    res.set('Content-Type', 'application/json; charset=utf-8');
    res.set('Cache-Control', 'no-store');
    res.set('X-BTC-Last-Date', c.lastDate);
    res.set('X-BTC-Source', c.source);
    if (c.tailError) res.set('X-BTC-Tail-Error', encodeURIComponent(c.tailError));
    if (c.csvError) res.set('X-BTC-Csv-Error', encodeURIComponent(c.csvError));
    if (c.coinbaseError) res.set('X-BTC-Coinbase-Error', encodeURIComponent(c.coinbaseError));
    if (c.missing && c.missing.length) res.set('X-BTC-Missing', c.missing.join(','));
    if (c.filled && c.filled.length) res.set('X-BTC-Filled', c.filled.join(','));
    if (/\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
      res.set('Content-Encoding', 'gzip');
      res.set('Vary', 'Accept-Encoding');
      return res.send(c.gz);
    }
    res.send(c.json);
  } catch (e) {
    res.status(500).json({ error: String((e && e.message) || e) });
  }
});

// 오늘(진행 중, UTC) 봉 — 화면에서만 덮어 그리고 저장하지 않는다. 야후 시세는 약 15분 지연일 수 있다. 1~2분 캐시.
const BTC_LIVE_TTL_MS = 90 * 1000;
const BTC_LIVE_ERR_TTL_MS = 30 * 1000;
const BTC_STALE_MS = 30 * 60 * 1000; // 시세 시각이 30분 넘게 멈춰 있으면 "실패"로 본다(비트코인은 쉬지 않는다)
let btcLiveCache = null;
let btcLivePending = null;

// 오늘(UTC) 봉을 야후 5분봉에서 직접 만든다.
//  · 야후의 '일봉' 오늘 칸은 UTC 자정 직후 몇 분 동안 어제 값이 섞여 나온 적이 있어서(2026-12-23 09시경) 쓰지 않는다.
//  · 시가=오늘 첫 5분봉의 시가, 고가/저가=오늘 5분봉들의 최고/최저, 현재가=야후 현재가. 첫 5분봉이 자정 직후가 아니면 실패로 본다.
function btcLiveParse(json, nowMs) {
  const r = json.chart.result[0];
  const m = r.meta || {};
  const q = (r.indicators && r.indicators.quote && r.indicators.quote[0]) || {};
  const ts = r.timestamp || [];
  const today = utcDay(nowMs);
  const dayStartMs = Date.parse(today + 'T00:00:00Z');
  const ok = (v) => typeof v === 'number' && isFinite(v);
  let open = null, high = -Infinity, low = Infinity, firstTs = null, lastClose = null;
  for (let i = 0; i < ts.length; i++) {
    if (ts[i] * 1000 < dayStartMs) continue; // 어제 칸은 버린다
    if (![q.open[i], q.high[i], q.low[i], q.close[i]].every(ok)) continue;
    if (open === null) { open = q.open[i]; firstTs = ts[i] * 1000; }
    high = Math.max(high, q.high[i]);
    low = Math.min(low, q.low[i]);
    lastClose = q.close[i];
  }
  if (open === null) throw Object.assign(new Error('오늘 5분봉 없음'), { reason: 'no-bar' });
  if (firstTs - dayStartMs > 30 * 60 * 1000) throw Object.assign(new Error('오늘 첫 봉이 자정 직후가 아님(시가를 알 수 없음)'), { reason: 'stale' });
  const price = ok(m.regularMarketPrice) ? m.regularMarketPrice : lastClose;
  const marketTime = (m.regularMarketTime ? m.regularMarketTime * 1000 : null) || Math.max(...ts.map((t) => t * 1000));
  if (nowMs - marketTime > BTC_STALE_MS) throw Object.assign(new Error('시세 시각이 멈춰 있음'), { reason: 'stale' });
  return {
    state: 'open',
    date: today,
    open: r2(open),
    high: r2(Math.max(high, price)),
    low: r2(Math.min(low, price)),
    price: r2(price),
    marketTime: Math.floor(marketTime / 1000),
    fetchedAt: Math.floor(nowMs / 1000),
    delaySec: Math.max(0, Math.round((nowMs - marketTime) / 1000)),
  };
}

async function btcLiveRefresh() {
  const nowMs = Date.now();
  try {
    const body = btcLiveParse(await fetchYahooChart('BTC-USD', '1d', '5m'), nowMs);
    btcLiveCache = { at: nowMs, ttl: BTC_LIVE_TTL_MS, status: 200, body };
  } catch (e) {
    const msg = String((e && e.message) || e);
    const m = /Yahoo HTTP (\d+)/.exec(msg);
    const upstreamStatus = m ? Number(m[1]) : null;
    console.error('[btc-live] 실패:', msg);
    btcLiveCache = {
      at: nowMs,
      ttl: BTC_LIVE_ERR_TTL_MS,
      status: 502,
      body: { error: msg, upstreamStatus, reason: (e && e.reason) || (upstreamStatus ? 'http' : 'network'), fetchedAt: Math.floor(nowMs / 1000) },
    };
  }
  return btcLiveCache;
}

app.get('/api/btc-live', async (_req, res) => {
  let c = btcLiveCache;
  if (!c || Date.now() - c.at >= c.ttl) {
    if (!btcLivePending) btcLivePending = btcLiveRefresh().finally(() => { btcLivePending = null; });
    c = await btcLivePending;
  }
  res.set('Cache-Control', 'no-store');
  res.status(c.status).json(c.body);
});

// ---------------------------------------------------------------------------
// 이더리움·달러/원 차트: 비트코인 차트와 같은 방식(UTC 일봉, 확정 봉만 저장, 오늘 봉은 화면에서만).
// 과거 자료 data/<key>-base.json, 그 뒤는 야후에서 이어받는다(메모리 캐시). 확정은 UTC일이 끝나고 24시간 10분 뒤(= 한국시간 9시 10분).
//   usdjpy: FRED DEXJPUS 종가(1971~1996-11, 선) + 야후 JPY=X 일봉(1996-12~, 옛 구간은 일요일 칸을 금요일로 옮기고 이상값 1건 제외)
//   eth: 이지 인베스팅 일봉 2017-11-09~ + 야후 ETH-USD / usdkrw: 드라이브 USDKRW_daily.csv(1990~, 주말 칸 뺌) + 야후 KRW=X
// ---------------------------------------------------------------------------
// 야후 원본 응답의 값에 배수를 곱한다(엔/원 1엔당 → 100엔당). 소수 둘째 자리 반올림 전에 곱해야 정밀도가 유지된다.
function scaleYahooJson(json, k) {
  if (!k || k === 1) return json;
  const r = json.chart.result[0];
  const q = (r.indicators && r.indicators.quote && r.indicators.quote[0]) || {};
  for (const f of ['open', 'high', 'low', 'close']) if (Array.isArray(q[f])) q[f] = q[f].map((v) => (typeof v === 'number' ? v * k : v));
  if (r.meta && typeof r.meta.regularMarketPrice === 'number') r.meta.regularMarketPrice *= k;
  return json;
}
function utcDailyChart({ key, symbol, baseFile, weekdaysOnly = false, binanceSymbol = null, coinbaseUrl = null, scale = 1 }) {
  const file = path.join(__dirname, 'data', baseFile), KEY = key.toUpperCase();
  let base = null, cache = null, pending = null;
  async function refresh() {
    if (!base) base = JSON.parse(fs.readFileSync(file, 'utf8'));
    const baseLast = base[base.length - 1][0], nowMs = Date.now();
    let tail = [], tailError = null;
    try {
      const p1 = Math.floor(Date.parse(baseLast + 'T00:00:00Z') / 1000) - 2 * 86400;
      tail = btcParseYahoo(scaleYahooJson(await fetchYahooChart(symbol, { period1: p1, period2: Math.floor(nowMs / 1000) + 86400 }, '1d'), scale), baseLast, nowMs);
      if (weekdaysOnly) tail = tail.filter((r) => { const w = new Date(r[0] + 'T00:00:00Z').getUTCDay(); return w !== 0 && w !== 6; });
    } catch (e) { tailError = String((e && e.message) || e); console.error(`[${key}] 야후 이어받기 실패:`, tailError); }
    // 야후가 빈 날(null)로 주는 날은 바이낸스 확정 일봉으로 메운다(2026-12-25 ETH 12-24 구멍 수정)
    if (binanceSymbol && !tailError) {
      try {
        const have = new Set(tail.map((r) => r[0]));
        const rowsB = await binanceGet(`/api/v3/klines?symbol=${binanceSymbol}&interval=1d&limit=10`);
        const add = [];
        for (const k of rowsB) {
          const date = utcDay(k[0]);
          if (date <= baseLast || have.has(date)) continue;
          if (nowMs < Date.parse(date + 'T00:00:00Z') + BTC_CONFIRM_DELAY_MS) continue;
          const o = +k[1], h = +k[2], l = +k[3], c = +k[4];
          if (![o, h, l, c].every((v) => isFinite(v) && v > 0)) continue;
          add.push([date, r2(o), r2(h), r2(l), r2(c)]);
        }
        if (add.length) { tail = tail.concat(add).sort((a, b) => (a[0] < b[0] ? -1 : 1)); console.log(`[${key}] 야후 빈 날 ${add.map((r) => r[0]).join(',')} 을 바이낸스로 메움`); }
      } catch (e) { console.error(`[${key}] 바이낸스 빈 날 메우기 실패:`, String((e && e.message) || e)); }
    }
    // 바이낸스가 막혔을 때(렌더 서버) 코인베이스로 한 번 더 메운다(2026-12-28 ETH 12-27 구멍 수정)
    if (coinbaseUrl && !tailError) {
      try {
        const have = new Set(tail.map((r) => r[0]));
        const expectedLast = utcDay(nowMs - BTC_CONFIRM_DELAY_MS);
        const miss = [];
        for (let t = Date.parse(baseLast + 'T00:00:00Z') + 86400000; utcDay(t) <= expectedLast; t += 86400000) if (!have.has(utcDay(t))) miss.push(utcDay(t));
        if (miss.length) {
          const got = (await btcCoinbaseRows(miss[0], miss[miss.length - 1], nowMs, coinbaseUrl)).filter((r) => miss.includes(r[0]));
          if (got.length) { tail = tail.concat(got).sort((a, b) => (a[0] < b[0] ? -1 : 1)); console.log(`[${key}] 빈 날 ${got.map((r) => r[0]).join(',')} 을 코인베이스로 메움`); }
        }
      } catch (e) { console.error(`[${key}] 코인베이스 빈 날 메우기 실패:`, String((e && e.message) || e)); }
    }
    if (tailError && !tail.length && cache) tail = cache.tail;
    // 야후가 종가를 고가보다 높게(또는 저가보다 낮게) 주는 날이 있어(달러/원 2026-12-29) 고가·저가가 시가·종가를 덮도록 맞춘다
    tail = tail.map((r) => (r[3] <= Math.min(r[1], r[4]) && r[2] >= Math.max(r[1], r[4]) ? r : [r[0], r[1], Math.max(r[1], r[2], r[3], r[4]), Math.min(r[1], r[2], r[3], r[4]), r[4]].concat(r.slice(5))));
    const rows = sp500WithMa(base.concat(tail), 0);
    const json = '[\n' + rows.map((x) => JSON.stringify(x)).join(',\n') + '\n]\n';
    cache = { at: tailError ? nowMs - BTC_TTL_MS + 2 * 60 * 1000 : nowMs, tail, json, gz: zlib.gzipSync(json), lastDate: rows[rows.length - 1][0], tailError };
    return cache;
  }
  async function get() {
    const now = Date.now();
    if (cache && now - cache.at < BTC_TTL_MS && !(cache.lastDate < utcDay(now - BTC_CONFIRM_DELAY_MS) && now - cache.at > 2 * 60 * 1000 && !weekdaysOnly)) return cache;
    if (!pending) pending = refresh().finally(() => { pending = null; });
    return pending;
  }
  app.get(`/${key}/data.json`, async (req, res) => {
    try {
      const c = await get();
      res.set('Content-Type', 'application/json; charset=utf-8');
      res.set('Cache-Control', 'no-store');
      res.set(`X-${KEY}-Last-Date`, c.lastDate);
      if (c.tailError) res.set(`X-${KEY}-Tail-Error`, encodeURIComponent(c.tailError));
      if (/\bgzip\b/.test(req.headers['accept-encoding'] || '')) { res.set('Content-Encoding', 'gzip'); res.set('Vary', 'Accept-Encoding'); return res.send(c.gz); }
      res.send(c.json);
    } catch (e) { res.status(500).json({ error: String((e && e.message) || e) }); }
  });
  let liveCache = null, livePending = null;
  async function liveRefresh() {
    const nowMs = Date.now();
    try {
      liveCache = { at: nowMs, ttl: BTC_LIVE_TTL_MS, status: 200, body: btcLiveParse(scaleYahooJson(await fetchYahooChart(symbol, '1d', '5m'), scale), nowMs) };
    } catch (e) {
      const msg = String((e && e.message) || e), m = /Yahoo HTTP (\d+)/.exec(msg), us = m ? Number(m[1]) : null;
      if (weekdaysOnly && e && e.reason === 'no-bar') { liveCache = { at: nowMs, ttl: BTC_LIVE_TTL_MS, status: 200, body: { state: 'closed' } }; return liveCache; } // 주말·휴장
      console.error(`[${key}-live] 실패:`, msg);
      liveCache = { at: nowMs, ttl: BTC_LIVE_ERR_TTL_MS, status: 502, body: { error: msg, upstreamStatus: us, reason: (e && e.reason) || (us ? 'http' : 'network'), fetchedAt: Math.floor(nowMs / 1000) } };
    }
    return liveCache;
  }
  app.get(`/api/${key}-live`, async (_req, res) => {
    let c = liveCache;
    if (!c || Date.now() - c.at >= c.ttl) { if (!livePending) livePending = liveRefresh().finally(() => { livePending = null; }); c = await livePending; }
    res.set('Cache-Control', 'no-store');
    res.status(c.status).json(c.body);
  });
}
utcDailyChart({ key: 'eth', symbol: 'ETH-USD', baseFile: 'eth-base.json', binanceSymbol: 'ETHUSDT', coinbaseUrl: 'https://api.exchange.coinbase.com/products/ETH-USD/candles' });
utcDailyChart({ key: 'usdkrw', symbol: 'KRW=X', baseFile: 'usdkrw-base.json', weekdaysOnly: true });
utcDailyChart({ key: 'usdjpy', symbol: 'JPY=X', baseFile: 'usdjpy-base.json', weekdaysOnly: true }); // 엔/달러: FRED DEXJPUS 종가(1971~1996-11) + 야후 JPY=X 일봉(1996-12~)
utcDailyChart({ key: 'jpykrw', symbol: 'JPYKRW=X', baseFile: 'jpykrw-base.json', weekdaysOnly: true, scale: 100 }); // 엔/원(100엔당 원): 드라이브 JPYKRW_daily.csv ×100(1990~, 1997-10 이전은 종가만) + 야후 JPYKRW=X ×100

// ---------------------------------------------------------------------------
// 아침 시황 보고서(PDF) 보기: 구글 드라이브 폴더 2곳(초안·정리본)의 최근 2일치를 서버가 드라이브에서 바로 받아 보여 준다.
//   - 서버 전용 계정의 열쇠는 Render 환경변수 GOOGLE_SA_KEY(열쇠 파일 내용 전체)에만 둔다. 코드·저장소에는 넣지 않는다.
//   - 파일은 메모리에만 잠깐 두고 디스크·GitHub에는 저장하지 않는다. 열쇠가 없으면 {configured:false} 만 돌려준다.
// ---------------------------------------------------------------------------
const MR_FOLDERS = [{ id: '1BEZPsZGahfA2TVTFWslSbUpUZqgjiBdQ' }]; // '아침시황 (대시보드용)' 전용 폴더 하나만 읽는다(이야기꾼 등 다른 폴더는 읽지 않음). 초안/정리본은 파일 이름으로 가른다.
const MR_KEEP_DAYS = 2;
let mrToken = null, mrList = null;
const mrFiles = new Map(); // id -> { at, buf }
function mrKey() { try { const k = JSON.parse(process.env.GOOGLE_SA_KEY || ''); return k && k.client_email && k.private_key ? k : null; } catch (_) { return null; } }
async function mrAccessToken(key) {
  if (mrToken && Date.now() < mrToken.exp - 60e3) return mrToken.tok;
  const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'RS256', typ: 'JWT' });
  const claim = b64({ iss: key.client_email, scope: 'https://www.googleapis.com/auth/drive.readonly', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const sig = require('crypto').createSign('RSA-SHA256').update(head + '.' + claim).sign(key.private_key).toString('base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + head + '.' + claim + '.' + sig, signal: AbortSignal.timeout(15000) });
  const j = await r.json();
  if (!r.ok || !j.access_token) throw new Error('구글 인증 실패 ' + r.status);
  mrToken = { tok: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return mrToken.tok;
}
async function mrLoadList() {
  if (mrList && Date.now() - mrList.at < 10 * 60e3) return mrList.items;
  const key = mrKey();
  const tok = await mrAccessToken(key);
  const items = [];
  for (const f of MR_FOLDERS) {
    const q = encodeURIComponent(`'${f.id}' in parents and trashed=false and mimeType='application/pdf'`);
    const r = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=createdTime%20desc&pageSize=100&fields=files(id,name,createdTime,size)&supportsAllDrives=true&includeItemsFromAllDrives=true`, { headers: { Authorization: 'Bearer ' + tok }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error('드라이브 목록 실패 ' + r.status);
    for (const x of (await r.json()).files || []) {
      // 아침 시황 파일만(이야기꾼 등 다른 PDF 제외). 초안/정리본은 폴더가 아니라 파일 이름으로 가른다(초안 폴더에 정리본이 섞여 있음).
      if (!/^아침시황/.test(x.name)) continue;
      const kind = /초안/.test(x.name) ? 'draft' : /정리/.test(x.name) ? 'final' : null;
      const m = /(\d{4})(\d{2})(\d{2})/.exec(x.name);
      if (m && kind) items.push({ id: x.id, kind, label: kind === 'draft' ? '초안' : '정리본', date: `${m[1]}-${m[2]}-${m[3]}`, name: x.name, size: Number(x.size) || 0, created: x.createdTime || '' });
    }
  }
  items.sort((a, b) => (a.created < b.created ? 1 : -1)); // 같은 날·같은 종류가 여러 개면 가장 늦게 올라온 것 하나만
  const seen = new Set();
  for (let i = 0; i < items.length; i++) { const k = items[i].kind + items[i].date; if (seen.has(k)) { items.splice(i, 1); i--; } else seen.add(k); }
  const dates = [...new Set(items.map((i) => i.date))].sort().reverse().slice(0, MR_KEEP_DAYS);
  const keep = items.filter((i) => dates.includes(i.date)).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.kind < b.kind ? -1 : 1));
  mrList = { at: Date.now(), items: keep };
  return keep;
}
// 비밀번호(Render 환경변수 DASHBOARD_PIN)를 맞게 넣은 기기에만 쿠키를 주고, 그 쿠키가 있어야 목록·PDF 를 내준다. 사이트의 다른 화면은 그대로 공개.
const mrCrypto = require('crypto');
const mrPin = () => String(process.env.DASHBOARD_PIN || '');
const mrToken_ = () => mrCrypto.createHmac('sha256', mrPin()).update('morning-reports-v1').digest('hex');
const mrSame = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && mrCrypto.timingSafeEqual(x, y); };
function mrAuthed(req) {
  if (!mrPin()) return false;
  const m = /(?:^|;\s*)mr=([0-9a-f]{64})(?:;|$)/.exec(req.headers.cookie || '');
  return !!m && mrSame(m[1], mrToken_());
}
const mrFails = new Map(); // ip -> { n, at } : 10분에 5번 틀리면 잠깐 막는다
app.post('/api/morning-reports/login', express.json({ limit: '1kb' }), (req, res) => {
  res.set('Cache-Control', 'no-store');
  const ip = String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
  const f = mrFails.get(ip);
  if (f && Date.now() - f.at < 10 * 60e3 && f.n >= 5) return res.status(429).json({ ok: false, error: 'too-many' });
  const pin = String((req.body && req.body.pin) || '');
  if (mrPin() && pin && mrSame(pin, mrPin())) {
    mrFails.delete(ip);
    res.set('Set-Cookie', 'mr=' + mrToken_() + '; Max-Age=' + 60 * 60 * 24 * 90 + '; Path=/; HttpOnly; Secure; SameSite=Lax');
    return res.json({ ok: true });
  }
  mrFails.set(ip, { n: (f && Date.now() - f.at < 10 * 60e3 ? f.n : 0) + 1, at: Date.now() });
  res.status(401).json({ ok: false });
});
app.get('/api/morning-reports', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!mrKey()) return res.json({ configured: false, items: [] });
  if (!mrAuthed(req)) return res.status(401).json({ configured: true, locked: true, items: [] });
  try { res.json({ configured: true, items: (await mrLoadList()).map(({ id, kind, label, date, size }) => ({ id, kind, label, date, size })) }); }
  catch (e) { res.status(502).json({ configured: true, error: String((e && e.message) || e), items: [] }); }
});
app.get('/api/morning-reports/file', async (req, res) => {
  try {
    if (!mrKey()) return res.status(404).end();
    if (!mrAuthed(req)) return res.status(401).end();
    if (req.query.dl || req.get('sec-fetch-dest') === 'document') return res.status(403).type('text').send('보고서는 화면에서만 볼 수 있어요.'); // 내려받기·새 창 직접 열기는 막는다(화면 안 iframe으로만)
    const id = String(req.query.id || '');
    const it = (await mrLoadList()).find((x) => x.id === id); // 목록에 있는 최근 2일치 파일만 내준다
    if (!it) return res.status(404).end();
    let hit = mrFiles.get(id);
    if (!hit) {
      const tok = await mrAccessToken(mrKey());
      const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, { headers: { Authorization: 'Bearer ' + tok }, signal: AbortSignal.timeout(60000) });
      if (!r.ok) return res.status(502).end();
      hit = { at: Date.now(), buf: Buffer.from(await r.arrayBuffer()) };
      mrFiles.set(id, hit);
      while (mrFiles.size > 8) mrFiles.delete(mrFiles.keys().next().value);
    }
    res.set('Content-Type', 'application/pdf');
    const asciiName = 'morning-' + it.kind + '-' + it.date.replace(/-/g, '') + '.pdf';
    res.set('Content-Disposition', 'inline' + '; filename="' + asciiName + '"; filename*=UTF-8\'\'' + encodeURIComponent(it.name.replace(/\.pdf$/i, '') + '.pdf')); // 한글 이름은 인코딩해서(헤더에 한글을 직접 넣지 않는다)
    res.set('Cache-Control', 'private, max-age=600');
    res.send(hit.buf);
  } catch (e) { res.status(502).end(); }
});

// ---------------------------------------------------------------------------
// 아침 시황 카드뉴스: 드라이브 '아침 시황 카드뉴스' 폴더(아침시황 대시보드용 폴더 안)의 가장 최근 날짜 하위폴더(예: 20261228) 그림만 보여 준다.
//   - 같은 서버 계정(읽기 전용)·같은 비밀번호 쿠키를 쓴다. 그림은 메모리에만 잠깐 두고 저장하지 않는다. 최신 날짜 폴더 하나만 내준다.
// ---------------------------------------------------------------------------
const MC_FOLDER = '1E0zNj14TV3grbm6A9A8czfoT-GPdJzK0';
let mcList = null;
const mcFiles = new Map(); // id -> { buf, type }
async function mcLoadList() {
  if (mcList && Date.now() - mcList.at < 5 * 60e3) return mcList;
  const tok = await mrAccessToken(mrKey());
  const get = async (q, fields) => {
    const r = await fetch(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&pageSize=100&fields=files(${fields})&supportsAllDrives=true&includeItemsFromAllDrives=true`, { headers: { Authorization: 'Bearer ' + tok }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error('드라이브 목록 실패 ' + r.status);
    return (await r.json()).files || [];
  };
  const dirs = (await get(`'${MC_FOLDER}' in parents and trashed=false and mimeType='application/vnd.google-apps.folder'`, 'id,name')).filter((d) => /^\d{8}$/.test(d.name)).sort((a, b) => (a.name < b.name ? 1 : -1));
  let out = { at: Date.now(), date: '', items: [] };
  if (dirs.length) {
    const d = dirs[0];
    const imgs = (await get(`'${d.id}' in parents and trashed=false and mimeType contains 'image/'`, 'id,name,mimeType,size')).sort((a, b) => (a.name < b.name ? -1 : 1));
    out = { at: Date.now(), date: `${d.name.slice(0, 4)}-${d.name.slice(4, 6)}-${d.name.slice(6)}`, items: imgs.map((x) => ({ id: x.id, name: x.name.replace(/\.[a-z]+$/i, ''), type: x.mimeType })) };
  }
  mcList = out;
  return out;
}
// ---------------------------------------------------------------------------
// 보고서 탭 자동 목록: 드라이브 '조사 보고서' 폴더의 HTML 파일을 읽어 보고서 탭에 붙인다(비밀번호 없는 공개 탭이므로 HTML만 내준다).
//   파일 이름이 '카드뉴스_이름.html' 이면 같은 '이름' 의 보고서에 카드뉴스로 짝을 짓는다. 이미 대시보드에 올라간 것은 건너뛴다.
// ---------------------------------------------------------------------------
const RD_FOLDER = '1CFAIpF_y4KhyPV1Pju1uyfV7sIvnLxlO';
const RD_SKIP = new Set(['동적자산배분_백테스트_보고서_20261226.html', '데드골든크로스_예측_보고서_20261225.html', '20년 강남 아파트 실거래 보고서.html']);
let rdList = null;
const rdFiles = new Map();
async function rdLoad() {
  if (rdList && Date.now() - rdList.at < 3 * 60e3) return rdList.items;
  const tok = await mrAccessToken(mrKey());
  const q = encodeURIComponent(`'${RD_FOLDER}' in parents and trashed=false and mimeType='text/html'`);
  const r = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=createdTime%20desc&pageSize=100&fields=files(id,name,createdTime,size)&supportsAllDrives=true&includeItemsFromAllDrives=true`, { headers: { Authorization: 'Bearer ' + tok }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('드라이브 목록 실패 ' + r.status);
  const map = new Map();
  for (const x of (await r.json()).files || []) {
    if (RD_SKIP.has(x.name) || !/\.html?$/i.test(x.name) || Number(x.size) > 8e6) continue;
    // '카드뉴스_이름' 도, '이름_카드뉴스' 도(뒤에 날짜가 붙어도) 카드뉴스로 본다.
    let base = x.name.replace(/\.html?$/i, '');
    const isCard = /^카드뉴스[_ ]|[_ ]카드뉴스([_ ]?\d{8})?$/.test(base);
    base = base.replace(/^카드뉴스[_ ]/, '').replace(/[_ ]카드뉴스(?=([_ ]?\d{8})?$)/, '');
    const dm = /(\d{4})(\d{2})(\d{2})/.exec(base);
    const date = dm ? `${dm[1]}-${dm[2]}-${dm[3]}` : new Date(new Date(x.createdTime).getTime() + 9 * 3600e3).toISOString().slice(0, 10);
    const key = base.replace(/[_\s]*\d{8}$/, '').replace(/[_\s]+/g, ' ').trim();
    const e = map.get(key) || { title: key, date };
    if (isCard) e.card = x.id; else e.src = x.id;
    if (date > e.date) e.date = date;
    map.set(key, e);
  }
  const items = [...map.values()].filter((e) => e.src || e.card);
  rdList = { at: Date.now(), items };
  return items;
}
app.get('/api/reports-drive', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!mrKey()) return res.json({ items: [] });
  try {
    const f = (id) => (id ? '/api/reports-drive/file?id=' + id : undefined);
    res.json({ items: (await rdLoad()).map((e) => ({ date: e.date, title: e.title, src: f(e.src), card: f(e.card) })) });
  } catch (e) { res.json({ items: [], error: String((e && e.message) || e) }); }
});
app.get('/api/reports-drive/file', async (req, res) => {
  try {
    if (!mrKey()) return res.status(404).end();
    const id = String(req.query.id || '');
    if (!(await rdLoad()).some((e) => e.src === id || e.card === id)) return res.status(404).end(); // 목록에 있는 HTML만
    let hit = rdFiles.get(id);
    if (!hit || Date.now() - hit.at > 3 * 60e3) {
      const tok = await mrAccessToken(mrKey());
      const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, { headers: { Authorization: 'Bearer ' + tok }, signal: AbortSignal.timeout(30000) });
      if (!r.ok) return res.status(502).end();
      hit = { at: Date.now(), buf: Buffer.from(await r.arrayBuffer()) };
      rdFiles.set(id, hit);
      while (rdFiles.size > 20) rdFiles.delete(rdFiles.keys().next().value);
    }
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('Content-Security-Policy', 'sandbox allow-scripts allow-popups');
    res.set('Cache-Control', 'private, max-age=120');
    res.send(hit.buf);
  } catch (e) { res.status(502).end(); }
});
// ---------------------------------------------------------------------------
// 시황 탭의 'X 코멘트': 드라이브 '조사 보고서 > X 팔로우 코멘트' 폴더의 HTML(날짜별 파일)을 읽어 보여 준다. 최신 날짜가 먼저 열리고 지난 날짜도 고를 수 있다.
// ---------------------------------------------------------------------------
const XC_FOLDER = '1KMZAmpE7gdSNX8LEeK7tmB0TUzTIxcO3';
let xcList = null;
const xcFiles = new Map();
async function xcLoad() {
  if (xcList && Date.now() - xcList.at < 3 * 60e3) return xcList.items;
  const tok = await mrAccessToken(mrKey());
  const q = encodeURIComponent(`'${XC_FOLDER}' in parents and trashed=false and mimeType='text/html'`);
  const r = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime%20desc&pageSize=100&fields=files(id,name,createdTime,modifiedTime,size)&supportsAllDrives=true&includeItemsFromAllDrives=true`, { headers: { Authorization: 'Bearer ' + tok }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('드라이브 목록 실패 ' + r.status);
  const byDate = new Map();
  for (const x of (await r.json()).files || []) {
    if (!/\.html?$/i.test(x.name) || Number(x.size) > 3e6) continue;
    const dm = /(\d{4})-?(\d{2})-?(\d{2})/.exec(x.name);
    const date = dm ? `${dm[1]}-${dm[2]}-${dm[3]}` : new Date(new Date(x.createdTime).getTime() + 9 * 3600e3).toISOString().slice(0, 10);
    if (!byDate.has(date)) byDate.set(date, { date, id: x.id }); // 같은 날짜가 여러 개면 가장 나중에 고친 것 하나
  }
  const items = [...byDate.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
  xcList = { at: Date.now(), items };
  return items;
}
app.get('/api/xcomments', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!mrKey()) return res.json({ items: [] });
  try { res.json({ items: (await xcLoad()).map((e) => ({ date: e.date, src: '/api/xcomments/file?id=' + e.id })) }); }
  catch (e) { res.json({ items: [], error: String((e && e.message) || e) }); }
});
app.get('/api/xcomments/file', async (req, res) => {
  try {
    if (!mrKey()) return res.status(404).end();
    const id = String(req.query.id || '');
    if (!(await xcLoad()).some((e) => e.id === id)) return res.status(404).end(); // 목록에 있는 HTML만
    let hit = xcFiles.get(id);
    if (!hit || Date.now() - hit.at > 3 * 60e3) {
      const tok = await mrAccessToken(mrKey());
      const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, { headers: { Authorization: 'Bearer ' + tok }, signal: AbortSignal.timeout(30000) });
      if (!r.ok) return res.status(502).end();
      hit = { at: Date.now(), buf: Buffer.from(await r.arrayBuffer()) };
      xcFiles.set(id, hit);
      while (xcFiles.size > 20) xcFiles.delete(xcFiles.keys().next().value);
    }
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('Content-Security-Policy', "sandbox allow-popups allow-popups-to-escape-sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:");
    res.set('Cache-Control', 'private, max-age=120');
    res.send(hit.buf);
  } catch (e) { res.status(502).end(); }
});
app.get('/api/morning-cards', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!mrKey()) return res.json({ configured: false, items: [] });
  if (!mrAuthed(req)) return res.status(401).json({ configured: true, locked: true, items: [] });
  try { const l = await mcLoadList(); res.json({ configured: true, date: l.date, items: l.items.map(({ id, name }) => ({ id, name })) }); }
  catch (e) { res.status(502).json({ configured: true, error: String((e && e.message) || e), items: [] }); }
});
app.get('/api/morning-cards/file', async (req, res) => {
  try {
    if (!mrKey()) return res.status(404).end();
    if (!mrAuthed(req)) return res.status(401).end();
    if (req.query.dl || req.get('sec-fetch-dest') === 'document') return res.status(403).type('text').send('카드뉴스는 화면에서만 볼 수 있어요.');
    const id = String(req.query.id || '');
    const it = (await mcLoadList()).items.find((x) => x.id === id); // 최신 날짜 폴더의 그림만
    if (!it) return res.status(404).end();
    let hit = mcFiles.get(id);
    if (!hit) {
      const tok = await mrAccessToken(mrKey());
      const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, { headers: { Authorization: 'Bearer ' + tok }, signal: AbortSignal.timeout(60000) });
      if (!r.ok) return res.status(502).end();
      hit = { buf: Buffer.from(await r.arrayBuffer()) };
      mcFiles.set(id, hit);
      while (mcFiles.size > 14) mcFiles.delete(mcFiles.keys().next().value);
    }
    res.set('Content-Type', /^image\/(png|jpeg)$/.test(it.type) ? it.type : 'image/png');
    res.set('Cache-Control', 'private, max-age=600');
    res.send(hit.buf);
  } catch (e) { res.status(502).end(); }
});

// ---------------------------------------------------------------------------
// 개별주 검색: 자주 보는 종목은 버튼으로 따로 두고, 나머지는 검색할 때만 이지 인베스팅에서 일봉을 받아 보여 준다.
//   /api/stock-search?q=  : 한글·영어 이름·코드. 한글은 data/kr-names.json(이름표)에서, 영어는 이지 인베스팅 검색에서 찾는다.
//   /stock/data.json?ticker= : 그 종목 일봉(확정 봉만) + 이평선. 서버 메모리에만 잠깐 두고(최대 40종목·30분) 오래되면 버린다. 파일로 저장하지 않는다.
// ---------------------------------------------------------------------------
let KR_NAMES = [];
try { KR_NAMES = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'kr-names.json'), 'utf8')); } catch (_) {}
const normQ = (t) => String(t || '').toLowerCase().replace(/[\s.\-_&()]/g, '');
const stockSearchCache = new Map(); // q -> { at, results }
app.get('/api/stock-search', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const q = String(req.query.q || '').trim().slice(0, 30);
  if (q.length < 1) return res.json({ results: [] });
  const nq = normQ(q), out = [], seen = new Set();
  const push = (ticker, name, exchange) => { if (!seen.has(ticker) && out.length < 12) { seen.add(ticker); out.push({ ticker, name, exchange }); } };
  const exact = KR_NAMES.filter((r) => normQ(r[0]) === nq || r[1] === q);
  const part = KR_NAMES.filter((r) => normQ(r[0]).includes(nq) || r[1].startsWith(q));
  for (const r of exact.concat(part)) push(r[1] + '.' + r[2], r[0], r[2] === 'KS' ? '코스피' : '코스닥');
  if (/^\d{6}$/.test(q) && !seen.size) push(q, q, '한국(코드)');
  if (/[A-Za-z0-9]/.test(q) && out.length < 8) {
    try {
      let c = stockSearchCache.get(nq);
      if (!c || Date.now() - c.at > 10 * 60e3) {
        const r = await fetch('https://easyinvesting.app/api/stock/search?q=' + encodeURIComponent(q), { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(10000) });
        if (!r.ok) throw new Error('search http ' + r.status);
        c = { at: Date.now(), results: ((await r.json()).results || []).filter((x) => x.type === 'Equity' || x.type === 'ETF') };
        stockSearchCache.set(nq, c); if (stockSearchCache.size > 200) stockSearchCache.delete(stockSearchCache.keys().next().value);
      }
      for (const x of c.results) push(x.ticker, x.name, x.exchange);
    } catch (e) { if (!out.length) return res.status(502).json({ error: String((e && e.message) || e), results: [] }); }
  }
  res.json({ results: out });
});
const stockCache = new Map(); // ticker -> { at, json }
const stockEtFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function stockDayOpen(ticker, date) { // 그 종목의 오늘 봉이 아직 장중일 수 있으면 true(그 봉은 확정이 아니라서 뺀다)
  const kr = /\.(KS|KQ)$/.test(ticker);
  const f = kr ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : stockEtFmt;
  const p = Object.fromEntries(f.formatToParts(new Date()).map((x) => [x.type, x.value]));
  const today = `${p.year}-${p.month}-${p.day}`, hm = Number(p.hour) * 60 + Number(p.minute);
  return date >= today && hm < (kr ? 16 * 60 : 16 * 60 + 30);
}
async function stockCandles(ticker) {
  const one = async (t) => { try { return await yahooStockCandles(t); } catch (e) { return dynCandles(t); } }; // 야후 먼저, 안 되면 이지 인베스팅
  if (/^\d{6}$/.test(ticker)) { // 한국 코드만 온 경우: 코스피(.KS)·코스닥(.KQ) 둘 다 받아 더 최근까지 있는 쪽을 쓴다
    const got = await Promise.all(['.KS', '.KQ'].map((x) => one(ticker + x).then((c) => ({ x, c })).catch(() => null)));
    const best = got.filter(Boolean).filter((g) => g.c.length > 100).sort((a, b) => (a.c[a.c.length - 1].date < b.c[b.c.length - 1].date ? 1 : a.c[a.c.length - 1].date > b.c[b.c.length - 1].date ? -1 : b.c.length - a.c.length))[0];
    if (!best) throw new Error('종목을 찾지 못했어요');
    return { ticker: ticker + best.x, c: best.c };
  }
  return { ticker, c: await one(ticker) };
}
app.get('/stock/data.json', async (req, res) => {
  const t = String(req.query.ticker || '').trim().toUpperCase();
  if (!/^[A-Z0-9.\-^=]{1,15}$/.test(t)) return res.status(400).json({ error: 'bad ticker' });
  try {
    let hit = stockCache.get(t);
    if (!hit || Date.now() - hit.at > 30 * 60e3) {
      const { ticker, c } = await stockCandles(t);
      let rows = c.filter((r) => [r.open, r.high, r.low, r.close].every((v) => typeof v === 'number' && isFinite(v) && v > 0)).map((r) => [r.date, r2(r.open), r2(r.high), r2(r.low), r2(r.close)]);
      if (rows.length && stockDayOpen(ticker, rows[rows.length - 1][0])) rows = rows.slice(0, -1);
      if (rows.length < 5) throw new Error('자료가 너무 짧아요');
      const w = sp500WithMa(rows, 0);
      hit = { at: Date.now(), json: '[\n' + w.map((x) => JSON.stringify(x)).join(',\n') + '\n]\n' };
      stockCache.delete(t); stockCache.set(t, hit);
      while (stockCache.size > 40) stockCache.delete(stockCache.keys().next().value); // 가장 오래된 것부터 버린다
    }
    res.set('Content-Type', 'application/json; charset=utf-8');
    res.set('Cache-Control', 'no-store');
    res.send(hit.json);
  } catch (e) { res.status(502).json({ error: String((e && e.message) || e) }); }
});

// ---------------------------------------------------------------------------
// 지수 차트 공통(S&P 500 과 같은 규칙, 야후 종목·시간대만 다름): 나스닥 종합(^IXIC), 코스피(^KS11).
//   과거 자료: data/<key>-base.json ([날짜,시가,고가,저가,종가], 이평선은 서버가 계산) + 접속 때 야후에서 이어받기(메모리 캐시)
//   확정 봉: 미국 장 마감 뒤 한국시간 06:30 이후에만 붙고, 장중 값이 든 마지막 줄은 저장하지 않는다.
//   /api/<key>-live : 오늘 진행 중 봉(화면에서만 덮어 그림). 야후 파싱·확정 규칙은 S&P 와 같은 함수를 쓴다.
//   야후가 막히면 값을 만들어 내지 않고 확정 봉까지만 보낸다(응답 헤더 X-<KEY>-Tail-Error, /api/<key>-live 는 502).
// ---------------------------------------------------------------------------
// 코스피 장중 값: 네이버 증권(지연 없음, 시가·고가·저가·현재가 한 번에). 장이 열려 있고 오늘 값일 때만 쓰고, 아니면 null 을 돌려 야후로 넘어간다.
const KOSPI_NAVER_URL = 'https://polling.finance.naver.com/api/realtime/domestic/index/KOSPI';
const kstDateFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' });
async function kospiNaverLive(nowMs) {
  const res = await fetch(KOSPI_NAVER_URL, { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error('네이버 HTTP ' + res.status);
  const j = await res.json();
  const d = j && Array.isArray(j.datas) ? j.datas[0] : null;
  if (!d) throw new Error('네이버 응답 형식 이상');
  if (d.marketStatus !== 'OPEN') return null; // 장 마감/장전: 기존(야후) 판단에 맡긴다
  const num = (raw, txt) => { const v = raw != null ? Number(raw) : Number(String(txt || '').replace(/,/g, '')); return Number.isFinite(v) ? v : NaN; };
  const open = num(d.openPriceRaw, d.openPrice), high = num(d.highPriceRaw, d.highPrice), low = num(d.lowPriceRaw, d.lowPrice), price = num(d.closePriceRaw, d.closePrice);
  if (![open, high, low, price].every((v) => v > 0) || low > price || price > high || low > open || open > high) throw new Error('네이버 값이 이상함');
  const tradedMs = Date.parse(d.localTradedAt);
  if (!Number.isFinite(tradedMs)) throw new Error('네이버 시각 형식 이상');
  const date = kstDateFmt.format(new Date(tradedMs));
  if (date !== kstDateFmt.format(new Date(nowMs))) throw new Error('네이버 값이 오늘 것이 아님: ' + date);
  if (nowMs - tradedMs > 10 * 60 * 1000) throw new Error('네이버 시세 시각이 멈춰 있음');
  return { date, open: r2(open), high: r2(high), low: r2(low), price: r2(price), marketTime: Math.floor(tradedMs / 1000), fetchedAt: Math.floor(nowMs / 1000), state: 'open', delaySec: Math.max(0, Math.round((nowMs - tradedMs) / 1000)), source: 'naver' };
}

function usIndexChart({ key, symbol, baseFile, tz = 'America/New_York', confirmAt = 'T21:30:00Z', endExtraMs = 0, endAt = null }) {
  const opt = { fmt: tz === 'America/New_York' ? etDateFmt : new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }), confirmAt, endExtraMs, endAt };
  const KEY = key.toUpperCase();
  const file = path.join(__dirname, 'data', baseFile);
  let base = null;
  let cache = null;
  let pending = null;
  const loadBase = () => base || (base = JSON.parse(fs.readFileSync(file, 'utf8')));

  async function refresh() {
    const b = loadBase();
    const baseLast = b[b.length - 1][0];
    const nowMs = Date.now();
    const gapDays = Math.ceil((nowMs - Date.parse(baseLast + 'T00:00:00Z')) / 86400000);
    const range = gapDays <= 80 ? '3mo' : gapDays <= 350 ? '1y' : gapDays <= 1800 ? '5y' : 'max';
    let tail = [];
    let tailError = null;
    let empty = [];
    const filled = [];
    try {
      tail = sp500ParseYahoo(await fetchYahooChart(symbol, range, '1d'), baseLast, nowMs, opt);
      empty = tail.empty || [];
    } catch (e) {
      tailError = String((e && e.message) || e);
      console.error(`[${key}] 야후 이어받기 실패:`, tailError);
      if (cache) tail = cache.tail;
    }
    const dr = await driveOhlcFill(tail, key, baseLast, nowMs, confirmAt, filled);
    if (key !== 'gold') dr.tail = await intradayRebuild(symbol, dr.tail, empty, tz, filled); // 금(선물)은 5분봉이 현물과 달라 제외
    tail = applyBarPatch(dr.tail, key, baseLast);
    // 야후가 시가·고가·저가를 0(또는 빈값)으로 준 봉은 차트가 찌그러지니 메운다: 시가=전날 종가, 고가·저가=시가·종가 중 큰/작은 값 (2027-01-01 금 12/31 봉 원인)
    tail = tail.map((r, i) => {
      const bad = (v) => !(typeof v === 'number' && v > 0);
      if (!(r[4] > 0) || !(bad(r[1]) || bad(r[2]) || bad(r[3]))) return r;
      const prevC = i > 0 ? tail[i - 1][4] : b[b.length - 1][4];
      const o = bad(r[1]) ? (prevC > 0 ? prevC : r[4]) : r[1];
      const h = bad(r[2]) ? Math.max(o, r[4]) : r[2];
      const l = bad(r[3]) ? Math.min(o, r[4]) : r[3];
      console.warn(`[${key}] ${r[0]} 봉의 시가·고가·저가가 0이라 종가 기준으로 메움`);
      return [r[0], o, Math.max(h, o, r[4]), Math.min(l, o, r[4]), r[4]].concat(r.slice(5));
    });
    if (key === 'kospi' && tail.length) { // 야후 코스피 일봉 종가가 공식 종가와 몇 포인트 다른 날이 있어(12/28: 5136.52 ↔ 공식 5139.09) 마지막 봉만 네이버 공식 종가로 맞춘다
      try {
        let nv = naverParse(await naverRaw('^KS11'));
        if (!nv) { // 장중에는 네이버가 '어제 종가'를 따로 주지 않으니 야후의 공식 전일 종가(chartPreviousClose)를 쓴다
          const pc = (await fetchYahooChart('^KS11', '1d', '5m')).chart.result[0].meta.chartPreviousClose;
          if (pc > 0) nv = { date: null, close: pc };
        }
        const last = tail[tail.length - 1];
        const today = kstDateFmt.format(new Date(nowMs));
        if (nv && last[0] < today && (nv.date ? nv.date === last[0] : true) && Math.abs(nv.close / last[4] - 1) < 0.005) {
          tail = tail.slice(0, -1).concat([[last[0], last[1], Math.max(last[2], nv.close), Math.min(last[3], nv.close), nv.close].concat(last.slice(5))]);
        }
      } catch (e) { console.error('[kospi] 네이버 종가 맞춤 실패:', String((e && e.message) || e)); }
    }
    const missing = missingAfterFill(empty, tail);
    const rows = sp500WithMa(b.concat(tail), 0);
    const json = '[\n' + rows.map((x) => JSON.stringify(x)).join(',\n') + '\n]\n';
    cache = {
      at: tailError ? nowMs - SP500_TTL_MS + 2 * 60 * 1000 : nowMs,
      tail,
      json,
      gz: zlib.gzipSync(json),
      lastDate: rows[rows.length - 1][0],
      tailError,
      missing,
      filled,
      lastRow: rows[rows.length - 1],
    };
    return cache;
  }
  async function get() {
    if (cache && Date.now() - cache.at < SP500_TTL_MS) return cache;
    if (!pending) pending = refresh().finally(() => { pending = null; });
    return pending;
  }
  SIGNAL_SRC[key] = get;
  app.get(`/${key}/data.json`, async (req, res) => {
    try {
      const c = await get();
      res.set('Content-Type', 'application/json; charset=utf-8');
      res.set('Cache-Control', 'public, max-age=300');
      res.set(`X-${KEY}-Last-Date`, c.lastDate);
      if (c.tailError) res.set(`X-${KEY}-Tail-Error`, encodeURIComponent(c.tailError));
      setHealthHeaders(res, KEY, c);
      res.set('Vary', 'Accept-Encoding');
      if (/\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
        res.set('Content-Encoding', 'gzip');
        return res.send(c.gz);
      }
      res.send(c.json);
    } catch (e) {
      res.status(502).json({ error: String((e && e.message) || e) });
    }
  });

  let liveCache = null;
  let livePending = null;
  async function liveRefresh() {
    const nowMs = Date.now();
    try {
      let body = null;
      if (key === 'kospi') {
        try { body = await kospiNaverLive(nowMs); } catch (e) { console.error('[kospi-live] 네이버 실패, 야후로 넘어감:', String((e && e.message) || e)); }
      }
      if (!body) {
        const yj = await fetchYahooChart(symbol, '7d', '1d'); // 야후가 금·은 선물(GC=F, SI=F)에는 5d·1d 로 부르면 빈 응답을 줘서 7d 로 부른다(2026-12-31 금 오늘 봉 없음 원인)
        body = spxLiveParse(yj, nowMs, opt);
        if (key === 'gold' && body.state === 'closed') {
          // 뉴욕 18:00 이후엔 다음 거래일 봉이 이미 시작된 것(야후는 날짜를 전날로 적어 닫힘으로 보임). 금~토 저녁은 진짜 휴장.
          const etD = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(nowMs));
          const wd = new Date(etD + 'T12:00:00Z').getUTCDay();
          if (nowMs >= nyCloseMs(etD) + 3600000 && wd >= 0 && wd <= 4) {
            body.date = new Date(Date.parse(etD + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10);
            body.state = 'open';
            body.shifted = true;
          }
        }
        if (key === 'gold' && cache && cache.lastRow) {
          const rq = yj.chart.result[0], cl = rq.indicators.quote[0].close, f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
          for (let i = cl.length - 1; i >= 0; i--) { if (typeof cl[i] === 'number' && f.format(new Date(rq.timestamp[i] * 1000)) < body.date) { body.prevFutClose = cl[i]; break; } }
          if (body.state === 'open' || body.state === 'closed') body = await goldLiveAdjust(body, cache.lastRow, nowMs);
          delete body.prevFutClose; delete body.shifted;
        }
      }
      if (cache && body.date > cache.lastDate && nowMs >= Date.parse(body.date + confirmAt)) cache.at = 0;
      liveCache = { at: nowMs, ttl: body.source === 'naver' ? 20 * 1000 : SPX_LIVE_TTL_MS, status: 200, body };
    } catch (e) {
      const msg = String((e && e.message) || e);
      const m = /Yahoo HTTP (\d+)/.exec(msg);
      const upstreamStatus = m ? Number(m[1]) : null;
      console.error(`[${key}-live] 실패:`, msg);
      liveCache = {
        at: nowMs,
        ttl: SPX_LIVE_ERR_TTL_MS,
        status: 502,
        body: { error: msg, upstreamStatus, reason: (e && e.reason) || (upstreamStatus ? 'http' : 'network'), fetchedAt: Math.floor(nowMs / 1000) },
      };
    }
    return liveCache;
  }
  LIVE_SRC[key] = async () => { // 아침 시황이 차트 탭과 같은 현재가를 쓰도록 내어 준다
    let c = liveCache;
    if (!c || Date.now() - c.at >= c.ttl) {
      if (!livePending) livePending = liveRefresh().finally(() => { livePending = null; });
      c = await livePending;
    }
    return c;
  };
  app.get(`/api/${key}-live`, async (_req, res) => {
    let c = liveCache;
    if (!c || Date.now() - c.at >= c.ttl) {
      if (!livePending) livePending = liveRefresh().finally(() => { livePending = null; });
      c = await livePending;
    }
    res.set('Cache-Control', 'no-store');
    res.status(c.status).json(c.body);
  });
}
usIndexChart({ key: 'ixic', symbol: '^IXIC', baseFile: 'ixic-base.json' }); // 나스닥 종합
usIndexChart({ key: 'ant', symbol: 'ANT', baseFile: 'ant-base.json' }); // 앤트로픽(Nasdaq: ANT, 2026-11-19 상장) — 개별주 탭
// 코스피: 날짜는 한국시간, 확정 봉은 장 마감(15:30) 30분 뒤인 한국시간 16:00(= 해당일 07:00 UTC) 이후에만 붙인다.
usIndexChart({ key: 'kospi', symbol: '^KS11', baseFile: 'kospi-base.json', tz: 'Asia/Seoul', confirmAt: 'T07:00:00Z', endExtraMs: 30 * 60 * 1000 });
// 금: 과거는 인베스팅 현물(XAU/USD, 2026-12-24까지, 매주 선물 구간을 현물로 교체), 새 봉은 야후 금 선물(GC=F). 선물은 뉴욕 17:00 에 마감하는데 야후는 정규장을 하루 종일로 적으므로
//   장중 구간은 그날 22:00 UTC 까지, 확정 봉은 그날 23:00 UTC(= 한국시간 다음날 08:00) 이후에만 붙인다. 날짜는 뉴욕 기준.
usIndexChart({ key: 'gold', symbol: 'GC=F', baseFile: 'gold-base.json', confirmAt: 'T23:00:00Z', endAt: 'T22:00:00Z' });
// (야후는 코스피 정규장 끝을 15:00 으로 적지만 실제 마감은 15:30 이라, 그 30분 동안도 장중으로 본다)

// BTC·ETH 현재가: 원화는 업비트, 달러는 바이낸스(막히면 야후). 값 하나가 실패해도 나머지는 보여 준다.
app.get('/api/coin/prices', async (_req, res) => {
  try {
    const r = await coinCached('prices:btc-eth', 8000, async () => {
      const [up, b, e] = await Promise.allSettled([
        fetchJson('https://api.upbit.com/v1/ticker?markets=KRW-BTC,KRW-ETH', { timeoutMs: 8000 }),
        loadLastBars('BTCUSDT', '1d'),
        loadLastBars('ETHUSDT', '1d'),
      ]);
      const out = { BTC: {}, ETH: {} };
      if (up.status === 'fulfilled' && Array.isArray(up.value)) {
        for (const t of up.value) {
          const k = t.market === 'KRW-BTC' ? 'BTC' : t.market === 'KRW-ETH' ? 'ETH' : null;
          if (k) Object.assign(out[k], { krw: t.trade_price, krwChangePct: typeof t.signed_change_rate === 'number' ? t.signed_change_rate * 100 : null });
        }
      }
      const put = (k, x) => {
        if (x.status !== 'fulfilled' || !x.value.length) return;
        const row = x.value[x.value.length - 1];
        Object.assign(out[k], { usd: row[4], usdSource: x.value.source || 'binance' });
      };
      put('BTC', b); put('ETH', e);
      if (!out.BTC.krw && !out.BTC.usd && !out.ETH.krw && !out.ETH.usd) throw new Error('가격을 하나도 못 받음');
      return out;
    });
    res.set('Cache-Control', 'no-store');
    res.json({ available: true, ...r.data, fetchedAt: r.at, delayed: r.delayed, error: r.error });
  } catch (e) {
    coinErr(res, e);
  }
});

// 개발 중 app.js/스타일이 자주 바뀌므로 브라우저가 옛 버전을 캐시해
// "탭이 안 눌리는 것처럼" 보이는 문제를 막기 위해 정적 파일은 캐시하지 않는다.
app.use(
  express.static(path.join(__dirname, 'public'), {
    etag: false,
    lastModified: false,
    setHeaders: (res) => {
      res.setHeader('Cache-Control', 'no-store, must-revalidate');
    },
  })
);

// 프리미엄 추이를 채우기 위해 1분마다 서버가 스스로 한 번씩 값을 받아 둔다
setInterval(() => {
  for (const u of ['/api/kimchi', '/api/goldkimchi']) {
    fetch('http://127.0.0.1:' + PORT + u).then((r) => r.arrayBuffer()).catch(() => {});
  }
}, 60000).unref();

app.listen(PORT, () => {
  console.log('──────────────────────────────────────────');
  console.log('  시장 동향 대시보드 실행 중');
  console.log(`  → http://localhost:${PORT}`);
  console.log('──────────────────────────────────────────');
});

// ---------------------------------------------------------------------------
// /api/signal : 시장 신호등. 지수별로 60일선이 240일선 아래(데드크로스 상태)인지 위(정배열)인지,
// 그 상태가 언제부터인지, 종가가 240일선보다 몇 % 위·아래인지. 저장된 확정 일봉(data.json 과 같은 자료)만 쓴다.
const SIGNAL_ITEMS = [['kospi', '코스피'], ['sp500', 'S&P 500'], ['ixic', '나스닥']];
// 단계(정상·조심·약세장)와 백테스트에 쓰는 이동평균선: 코스피는 120일선(행의 8번 칸), 나머지는 240일선(9번 칸). 60/240 크로스 표시는 그대로 240일선.
const MA_COL = { kospi: 8 };
const maColOf = (key) => MA_COL[key] || 9;
const maDaysOf = (key) => (maColOf(key) === 8 ? 120 : 240);
function signalFromRows(rows, col = 9) {
  const last = rows[rows.length - 1];
  const c = last[4], m60 = last[7], m240 = last[9], mS = last[col];
  if (m60 == null || m240 == null || mS == null) return null;
  const dead = m60 < m240;
  let since = null; // 지금 상태가 시작된 첫 날 (60일선·240일선이 둘 다 있는 날만 비교)
  let n = 0;
  for (let i = rows.length - 1; i >= 0; i--) {
    const a = rows[i][7], b = rows[i][9];
    if (a == null || b == null) break;
    if ((a < b) !== dead) break;
    since = rows[i][0]; n++;
  }
  // 240일선 단계: 종가가 240일선 아래로 뚫린 날의 종가 대비, 뚫린 뒤 최대 몇 % 빠졌는지로 나눈다.
  // 정상(선 위=상승장) / caution(뚫림, 뚫린 뒤 5% 안: 거짓 신호일 수 있음) / bear(뚫린 뒤 5% 이상). 둘 다 하락장
  let stage = 'normal', breakDate = null, breakDepthPct = 0, breakDays = 0;
  if (c < mS) {
    let i0 = rows.length - 1;
    while (i0 > 0 && rows[i0 - 1][col] != null && rows[i0 - 1][4] < rows[i0 - 1][col]) i0--;
    const p0 = rows[i0][4];
    let low = p0;
    for (let i = i0; i < rows.length; i++) if (rows[i][4] < low) low = rows[i][4];
    breakDate = rows[i0][0];
    breakDays = rows.length - i0;
    breakDepthPct = Math.round((1 - low / p0) * 1000) / 10;
    stage = breakDepthPct >= 5 ? 'bear' : 'caution'; // 둘 다 화면에선 '하락장'. 5% 안이면 거짓 신호일 수 있어 색만 다르게
  }
  return {
    stage, breakDate, breakDays, breakDepthPct,
    date: last[0], close: c, ma60: m60, ma240: m240,
    state: dead ? 'dead' : 'golden',
    since, days: n, // days: 그 상태로 지낸 거래일 수
    maN: col === 8 ? 120 : 240, gapPct: Math.round((c / mS - 1) * 1000) / 10,
    ma60Gap240Pct: Math.round((m60 / m240 - 1) * 1000) / 10,
  };
}
async function signalItems() {
  return Promise.all(SIGNAL_ITEMS.map(async ([key, name]) => {
    try {
      const c = await SIGNAL_SRC[key]();
      const sig = signalFromRows(JSON.parse(c.json), maColOf(key));
      return sig ? { key, name, ...sig } : { key, name, error: '이동평균 계산 불가' };
    } catch (e) {
      return { key, name, error: String((e && e.message) || e) };
    }
  }));
}
app.get('/api/signal', async (_req, res) => {
  const items = await signalItems();
  res.set('Cache-Control', 'public, max-age=300');
  res.json({ items });
});

// ---------------------------------------------------------------------------
// /api/morning : 아침 시황 탭. 전날 미국·한국 시장 + 주요 지표 정리.
// 한국시간 매일 07:10 이후 처음 만들어진 것을 "7:10 초안"으로 그날 하루 보관하고, ?fresh=1 이면 지금 값으로 새로 만든다.
const { buildMorning } = require('./morning');
// 야후 일봉에서 "바로 직전 평일 봉"이 빈칸(null)이고 맨 마지막 봉(지금 진행 중)만 값이 있으면, 전일 대비의 기준(전일 종가)을 야후가 range=1d 응답에 주는 공식 전일 종가(chartPreviousClose)로 쓴다.
// 안 그러면 이틀 전 종가와 비교돼 부호가 틀린다(12/29 코스피 −1.13%, 금 −0.85% 사고). 주말 빈칸(예: 달러인덱스 일요일 봉)은 해당 없음.
const morningFetch = async (sym) => {
  const j = await fetchYahooChart(sym, '10d', '1d');
  const c = parseChart(j);
  try {
    const r = j.chart.result[0], q = r.indicators.quote[0], n = r.timestamp.length, tz = (r.meta && r.meta.exchangeTimezoneName) || 'UTC';
    const ok = (v) => v != null && isFinite(v) && v > 0;
    if (n >= 3 && !ok(q.close[n - 2]) && ok(q.close[n - 1])) {
      const wd = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short' }).format(new Date(r.timestamp[n - 2] * 1000));
      if (wd !== 'Sat' && wd !== 'Sun') {
        const m1 = (await fetchYahooChart(sym, '1d', '5m')).chart.result[0].meta;
        const pc = m1 && m1.chartPreviousClose;
        if (pc > 0 && Math.abs(pc / q.close[n - 1] - 1) < 0.2) c.prevOverride = pc;
      }
    }
  } catch (_) {}
  return c;
};
// 장중 실시간: 네이버(장중 OPEN)의 현재가. 야후 한국 시세는 15~20분 늦어서 맞춘다.
const morningNaverLive = async (sym) => {
  const j = await naverRaw(sym);
  if (!j || String(j.marketStatus || '').toUpperCase() !== 'OPEN') return null;
  const price = Number(String(j.closePrice || '').replace(/,/g, ''));
  return price > 0 ? { price, at: j.localTradedAt || '' } : null;
};
// 예비 통로: 이지 인베스팅(야후 심볼 그대로 받음). 하루쯤 늦은 값이 있을 수 있다.
async function morningBackup(sym) {
  const r = await fetch('https://easyinvesting.app/api/stock/chart?ticker=' + encodeURIComponent(sym), { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error('예비 통로 HTTP ' + r.status);
  const j = await r.json();
  const c = (j && j.candles) || [];
  if (c.length < 2) throw new Error('예비 통로 자료 없음');
  return { days: c.slice(-10).filter((x) => x.close > 0).map((x) => [x.date, x.close]) };
}
// 플랜 B-1: 야후 5분봉으로 날짜별 마지막 값을 만든다(일봉이 빈칸인 날을 메움). 거래소 시간대 기준 날짜.
async function morningIntraday(sym) {
  const r = (await fetchYahooChart(sym, '5d', '5m')).chart.result[0];
  const tz = (r.meta && r.meta.exchangeTimezoneName) || 'UTC', q = r.indicators.quote[0];
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
  const by = new Map();
  for (let i = 0; i < r.timestamp.length; i++) { const c = q.close[i]; if (c != null && isFinite(c) && c > 0) by.set(fmt.format(new Date(r.timestamp[i] * 1000)), c); }
  return { days: [...by.entries()] };
}
// 플랜 B-2: 네이버(한국 지수·삼성·하이닉스). 장이 끝난 값(marketStatus CLOSE)만 쓴다. 형식이 예상과 다르면 null.
const NAVER_KR = { '^KS11': ['index', 'KOSPI'], '^KQ11': ['index', 'KOSDAQ'], '005930.KS': ['stock', '005930'], '000660.KS': ['stock', '000660'] };
async function naverRaw(sym) {
  const t = NAVER_KR[sym]; if (!t) return null;
  const r = await fetch(`https://m.stock.naver.com/api/${t[0]}/${t[1]}/basic`, { headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://m.stock.naver.com/' }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error('네이버 HTTP ' + r.status);
  return r.json();
}
function naverParse(j) { // 장 마감(CLOSE)이면 거래일 날짜를 쓰고, 개장 전(PREOPEN)이면 마지막 종가라 날짜는 비워 둔다(호출하는 쪽이 같은 시장 다른 항목의 날짜로 채움). 장중(OPEN)은 쓰지 않는다.
  const st = String((j && j.marketStatus) || '').toUpperCase();
  if (st !== 'CLOSE' && st !== 'PREOPEN') return null;
  const close = Number(String(j.closePrice || '').replace(/,/g, '')), d = String(j.localTradedAt || '').slice(0, 10);
  if (!(close > 0)) return null;
  return { date: st === 'CLOSE' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null, close };
}
const morningNaver = async (sym) => naverParse(await naverRaw(sym));
// 아침 시황 값을 차트 탭과 같은 자료로 맞춘다(차트 탭은 확정 봉 + 실시간 현재가를 이미 잘 맞추고 있다). 금은 차트 탭이 현물 기준이라 현물 값으로 나온다.
const CHART_TAB = { spx: 'sp500', ndx: 'ixic', gold: 'gold' }; // 코스피는 네이버 값을, 앤트로픽은 야후 값을 그대로 쓴다(차트 탭 값과 달라 어느 쪽이 맞는지 아직 확인 못 함)
async function morningChartTab(key) {
  const tab = CHART_TAB[key];
  if (!tab || !SIGNAL_SRC[tab] || !LIVE_SRC[tab]) return null;
  const rows = JSON.parse((await SIGNAL_SRC[tab]()).json).filter((r) => Number.isFinite(r[4]));
  const lr = rows[rows.length - 1], pr = rows[rows.length - 2];
  if (!lr || !pr) return null;
  let b = null;
  try { const c = await LIVE_SRC[tab](); b = c && c.status === 200 ? c.body : null; } catch (_) {}
  if (b && b.price > 0 && b.date > lr[0]) return { price: b.price, prev: lr[4], date: b.date, live: b.state === 'open' };
  return { price: lr[4], prev: pr[4], date: lr[0], live: false };
}
app.get('/api/naver-check', async (_req, res) => { // 점검용(읽기 전용): 네이버가 예상한 모양으로 오는지 확인
  const out = {};
  for (const s of Object.keys(NAVER_KR)) { try { const j = await naverRaw(s); out[s] = { parsed: naverParse(j), status: j && j.marketStatus, close: j && j.closePrice, at: j && j.localTradedAt }; } catch (e) { out[s] = { error: String((e && e.message) || e) }; } }
  res.set('Cache-Control', 'no-store'); res.json(out);
});
let morningLive = null, morningDraft = null, morningBusy = null;
async function morningBuild() {
  if (morningBusy) return morningBusy;
  morningBusy = buildMorning(morningFetch, signalItems, morningBackup, morningIntraday, morningNaver, morningNaverLive, morningChartTab).finally(() => { morningBusy = null; });
  return morningBusy;
}
function morningTick() {
  const kn = krNow();
  if (kn.min < 7 * 60 + 10) return;
  if (morningDraft && morningDraft.kstDate === kn.date) return;
  morningBuild().then((d) => { if (d.items.some((x) => !x.error)) morningDraft = { kstDate: kn.date, at: d.builtAt, data: d }; }).catch(() => {});
}
setInterval(morningTick, 60 * 1000);
setTimeout(morningTick, 15 * 1000);
app.get('/api/morning', async (req, res) => {
  try {
    const kn = krNow();
    let draft = morningDraft && morningDraft.kstDate === kn.date ? morningDraft : null;
    res.set('Cache-Control', 'no-store');
    if (req.query.draft === '1') { // 오늘 07:10 이후 처음 만든 화면(초안)
      if (draft) return res.json({ mode: 'draft', ...draft.data, draftAt: draft.at });
      return res.json({ mode: 'nodraft' });
    }
    const age = morningLive ? Date.now() - morningLive.builtAt : Infinity;
    if (age > (req.query.fresh === '1' ? 8 * 1000 : 45 * 1000)) morningLive = await morningBuild(); // 기본은 지금 값(45초 안에 또 부르면 같은 값)
    if (!draft && kn.min >= 7 * 60 + 10 && morningLive.items.some((x) => !x.error)) draft = morningDraft = { kstDate: kn.date, at: morningLive.builtAt, data: morningLive };
    res.json({ mode: 'live', ...morningLive, draftAt: draft ? draft.at : null });
  } catch (e) { res.status(502).json({ error: String((e && e.message) || e) }); }
});

// /api/bt240 : 240일선 백테스트(규칙은 한 가지로 고정). 지수별로 계산해 지수 탭에 그대로 보여 준다.
// 규칙: 종가가 240일선 이상이면 보유, 아래면 현금. 신호가 난 날 종가로 사고판다. 한 번 바꿀 때마다 편도 수수료 0.05% + 슬리피지 0.05%,
// 현금일 때는 연 3% 이자(거래일 252일로 나눠 매일 붙임). 비교 대상은 같은 기간 그냥 보유(수수료 없음).
let SP_DIV_YIELD = null;
try { SP_DIV_YIELD = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'data', 'sp500-div-yield.json'), 'utf8')); } catch (_) {}
let KOSPI_DIV_YIELD = null; // KRX 월별 코스피 배당수익률(월 → 소수). 1996년 이전 자료는 없어 연 1%로 둔 어림(1980-12~1995-12)
try { KOSPI_DIV_YIELD = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'data', 'kospi-div-yield.json'), 'utf8')); } catch (_) {}
function bt240(rows, fromDate, yld, col = 9) {
  // 시작일은 240일선이 생기는 날로 고정(120일선·240일선 비교가 같은 기간이 되게)
  const r = rows.filter((x) => Number.isFinite(x[4]) && x[9] != null && x[col] != null && (!fromDate || x[0] >= fromDate));
  if (r.length < 300) return null;
  const COST = 0.001, CASH_D = Math.pow(1.03, 1 / 252) - 1;
  let eq = 1, bh = 1, peak = 1, bpeak = 1, mdd = 0, bmdd = 0, trades = 0, hold = false, heldDays = 0, lastSwitch = null;
  let deq = 1, dbh = 1, dpeak = 1, dbpeak = 1, dmdd = 0, dbmdd = 0, dhold = false; // 배당 포함(어림): 월별 배당수익률/252 를 보유 중인 날 붙임
  for (let i = 0; i < r.length; i++) {
    if (i > 0) {
      eq *= hold ? r[i][4] / r[i - 1][4] : 1 + CASH_D;
      bh *= r[i][4] / r[i - 1][4];
      if (hold) heldDays++;
      if (yld) {
        const g = r[i][4] / r[i - 1][4] - 1 + ((typeof yld === 'number' ? yld : yld[r[i][0].slice(0, 7)]) || 0) / 252;
        deq *= dhold ? 1 + g : 1 + CASH_D; dbh *= 1 + g;
      }
    }
    const want = r[i][4] >= r[i][col];
    if (want !== hold) { eq *= 1 - COST; trades++; hold = want; lastSwitch = r[i][0]; }
    if (eq > peak) peak = eq; if (eq / peak - 1 < mdd) mdd = eq / peak - 1;
    if (bh > bpeak) bpeak = bh; if (bh / bpeak - 1 < bmdd) bmdd = bh / bpeak - 1;
    if (yld) {
      if (want !== dhold) { deq *= 1 - COST; dhold = want; }
      if (deq > dpeak) dpeak = deq; if (deq / dpeak - 1 < dmdd) dmdd = deq / dpeak - 1;
      if (dbh > dbpeak) dbpeak = dbh; if (dbh / dbpeak - 1 < dbmdd) dbmdd = dbh / dbpeak - 1;
    }
  }
  const yrs = (new Date(r[r.length - 1][0]) - new Date(r[0][0])) / (365.25 * 864e5);
  const pct = (v) => Math.round(v * 1000) / 10;
  return {
    from: r[0][0], to: r[r.length - 1][0], years: Math.round(yrs * 10) / 10,
    strat: { cagr: pct(Math.pow(eq, 1 / yrs) - 1), mdd: pct(mdd), mult: Math.round(eq * 10) / 10 },
    hold: { cagr: pct(Math.pow(bh, 1 / yrs) - 1), mdd: pct(bmdd), mult: Math.round(bh * 10) / 10 },
    div: yld ? {
      approx: typeof yld === 'number',
      strat: { cagr: pct(Math.pow(deq, 1 / yrs) - 1), mdd: pct(dmdd), mult: Math.round(deq * 10) / 10 },
      hold: { cagr: pct(Math.pow(dbh, 1 / yrs) - 1), mdd: pct(dbmdd), mult: Math.round(dbh * 10) / 10 },
    } : null,
    maN: col === 8 ? 120 : 240,
    trades, inMarketPct: Math.round((heldDays / (r.length - 1)) * 100),
    now: hold ? 'hold' : 'cash', lastSwitch,
  };
}
app.get('/api/bt240', async (_req, res) => {
  const items = await Promise.all(SIGNAL_ITEMS.map(async ([key, name]) => {
    try {
      const rows = JSON.parse((await SIGNAL_SRC[key]()).json);
      const yld = key === 'sp500' ? SP_DIV_YIELD : key === 'ixic' ? 0.01 : key === 'kospi' ? KOSPI_DIV_YIELD : null; // S&P 500: 실러 월별 배당수익률 / 나스닥: 연 1% 일정(어림) / 코스피: KRX 월별 배당수익률(1996년~)
      const col = maColOf(key);
      const out = { key, name, maN: maDaysOf(key), all: bt240(rows, '1972-01-17', yld, col), since2000: bt240(rows, '2000-01-01', yld, col) };
      if (col !== 9) { // 참고용: 같은 지수를 240일선으로 했을 때
        if (out.all) out.all.alt = bt240(rows, '1972-01-17', yld, 9);
        if (out.since2000) out.since2000.alt = bt240(rows, '2000-01-01', yld, 9);
      }
      return out;
    } catch (e) { return { key, name, error: String((e && e.message) || e) }; }
  }));
  res.set('Cache-Control', 'public, max-age=300');
  res.json({ rule: '종가가 이동평균선(코스피 120일선, S&P 500·나스닥 240일선) 위면 보유, 아래면 현금 · 신호일 종가 체결 · 매매마다 0.1%(수수료 0.05+슬리피지 0.05) · 현금 이자 연 3%', items });
});


// ---------------------------------------------------------------------------
// /hynix/data.json , /samsung/data.json : 개별주 일봉 + 5·20·60·120·240일선 + 그 종목의 "고른 이평선"(key). 이지 인베스팅 일봉을 받아 오고, 못 받으면 저장 자료(data/<종목>-base.json)를 쓴다.
// 하이닉스는 2003-04-14 이전이 주가 조정이 안 된 값이라 뺀다. 오늘(한국 날짜) 봉은 장중일 수 있어 뺀다(확정 봉만).
const STOCK_CFG = {
  hynix: { ticker: '000660.KS', from: '2003-04-14', key: 100 },
  samsung: { ticker: '005930.KS', from: '1995-05-02', key: 200 },
};
async function yahooLiveCandles(t) { // 최근 며칠 일봉(오늘 진행 중 봉 포함). 화면에서 오늘 봉을 덮어 그릴 때만 쓴다.
  const j = await fetchYahooChart(t, '5d', '1d');
  const r = j.chart.result[0], q = r.indicators.quote[0], tz = (r.meta && r.meta.exchangeTimezoneName) || 'Asia/Seoul';
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
  const out = [];
  for (let i = 0; i < r.timestamp.length; i++) { const o = q.open[i], h = q.high[i], l = q.low[i], c = q.close[i]; if ([o, h, l, c].every((x) => x != null && isFinite(x))) out.push({ date: fmt.format(new Date(r.timestamp[i] * 1000)), open: o, high: h, low: l, close: c }); }
  if (!out.length) throw new Error('야후 자료 없음');
  return out;
}
function krNow() { // 한국 날짜·요일·시각(분)
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { date: p.year + '-' + p.month + '-' + p.day, wd: p.weekday, min: (+p.hour % 24) * 60 + +p.minute };
}
function stockBuild(cfg, candles) {
  const kn = krNow();
  const closed = kn.min >= 16 * 60; // 한국 16:00 이후면 오늘 봉도 마감된 값
  const todayKR = closed ? '9999-12-31' : kn.date;
  const rows = candles.filter((c) => c.date >= cfg.from && c.date < todayKR && c.close > 0 && c.open > 0 && c.high > 0 && c.low > 0)
    .map((c) => [c.date, c.open, c.high, c.low, c.close]);
  for (const [k, n] of [5, 20, 60, 120, 240, cfg.key].entries()) {
    let s = 0;
    for (let i = 0; i < rows.length; i++) {
      s += rows[i][4]; if (i >= n) s -= rows[i - n][4];
      rows[i][5 + k] = i >= n - 1 ? Math.round(s / n * 100) / 100 : null;
    }
  }
  return rows;
}
for (const [name, cfg] of Object.entries(STOCK_CFG)) {
  let base = null, cache = null, pending = null;
  try { base = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'data', name + '-base.json'), 'utf8')); } catch (_) {}
  const get = async () => {
    const kn0 = krNow(), behind = cache && !['Sat', 'Sun'].includes(kn0.wd) && kn0.min >= 16 * 60 && cache.rows[cache.rows.length - 1][0] < kn0.date; // 평일 장 마감 후인데 오늘 봉이 없으면 5분마다 자동 재시도(휴장일이면 헛수고지만 해롭지 않음)
    if (cache && Date.now() - cache.at < (behind ? 5 : 30) * 60 * 1000 && cache.kd === krNow().date && cache.cl === (krNow().min >= 16 * 60)) return cache; // 한국 날짜가 바뀌거나 16시가 지나면 다시 만든다(오늘 봉 포함 여부가 달라지므로)
    if (!pending) pending = (async () => {
      try {
        let cands, src;
        try { // 1순위: 야후. 야후가 주는 날 이전의 옛날 부분은 저장해 둔 자료를 쓰고, 이어지는 날 값으로 크기를 맞춘다(계단이 안 생기게).
          const yc = await yahooStockCandles(cfg.ticker);
          cands = yc; src = 'yahoo';
          if (base && base.length) {
            const firstY = yc[0].date, yMap = new Map(yc.map((c) => [c.date, c.close]));
            const bOld = base.filter((r) => r[0] < firstY);
            const join = base.find((r) => r[0] >= firstY && yMap.has(r[0]));
            if (bOld.length && join) {
              const ratio = yMap.get(join[0]) / join[4];
              cands = bOld.map((r) => ({ date: r[0], open: r[1] * ratio, high: r[2] * ratio, low: r[3] * ratio, close: r[4] * ratio })).concat(yc);
              src = 'yahoo+saved';
            }
          }
        } catch (e2) { // 2순위: 이지 인베스팅
          console.error('[' + name + '] 야후 실패, 이지 인베스팅 사용:', String((e2 && e2.message) || e2));
          cands = await dynCandles(cfg.ticker); src = 'easyinvesting';
        }
        try { // 야후가 오늘 확정 봉을 아직 못 줄 때(야후 지연) 네이버 마감 값으로 빠진 마지막 날을 채운다. 장 마감(CLOSE)·시가/고가/저가/종가가 다 있을 때만.
          const nj = await naverRaw(cfg.ticker), last = cands[cands.length - 1].date;
          const nd = String((nj && nj.localTradedAt) || '').slice(0, 10), num = (v) => Number(String(v == null ? '' : v).replace(/,/g, ''));
          const o = num(nj && nj.openPrice), h = num(nj && nj.highPrice), l = num(nj && nj.lowPrice), c = num(nj && nj.closePrice);
          if (nj && String(nj.marketStatus).toUpperCase() === 'CLOSE' && /^\d{4}-\d{2}-\d{2}$/.test(nd) && nd > last && nd <= krNow().date && [o, h, l, c].every((x) => x > 0 && isFinite(x)) && h >= Math.max(o, c) && l <= Math.min(o, c)) cands = cands.concat([{ date: nd, open: o, high: h, low: l, close: c }]);
        } catch (e3) { console.error('[' + name + '] 네이버 보충 실패(무시):', String((e3 && e3.message) || e3)); }
        const rows = stockBuild(cfg, cands);
        if (rows.length < 3000) throw new Error('too short');
        cache = { at: Date.now(), rows, source: src, kd: krNow().date, cl: krNow().min >= 16 * 60, yLast: cands[cands.length - 1].date };
      } catch (e) {
        console.error('[' + name + '] 야후·이지 인베스팅 모두 실패, 저장 자료 사용:', String((e && e.message) || e));
        if (!base) throw e;
        cache = { at: Date.now() - 25 * 60 * 1000, rows: base, source: 'saved' }; // 5분 뒤 다시 시도
      }
      return cache;
    })().finally(() => { pending = null; });
    return pending;
  };
  let liveC = null;
  app.get('/api/stock-live/' + name, async (_req, res) => { // 오늘(진행 중) 봉: 화면에만 덮어 그리고 저장하지 않는다
    try {
      if (!liveC || Date.now() - liveC.at > 60 * 1000) liveC = { at: Date.now(), candles: await yahooLiveCandles(cfg.ticker) };
      const kn = krNow(), last = liveC.candles[liveC.candles.length - 1];
      const openNow = !['Sat', 'Sun'].includes(kn.wd) && kn.min >= 9 * 60 && kn.min < 16 * 60;
      res.set('Cache-Control', 'no-store');
      if (!openNow || !last || last.date !== kn.date || !(last.close > 0)) return res.json({ state: 'closed' });
      res.json({ state: 'open', date: last.date, open: last.open, high: last.high, low: last.low, price: last.close, marketTime: Math.floor(Date.now() / 1000), delaySec: 60 });
    } catch (e) { res.status(502).json({ error: String((e && e.message) || e) }); }
  });
  app.get('/' + name + '/data.json', async (_req, res) => {
    try {
      const c = await get();
      res.set('Cache-Control', 'public, max-age=300');
      res.set('X-STOCK-Source', c.source);
      if (c.yLast) res.set('X-STOCK-Yahoo-Last', c.yLast);
      res.json(c.rows);
    } catch (e) { res.status(500).json({ error: String((e && e.message) || e) }); }
  });
}

// ---------------------------------------------------------------------------
// /api/dyn : 동적 자산배분(변형 듀얼 모멘텀 · BAA 공격형). 이지 인베스팅 백테스트(1970~)를 받아 오고, 못 받으면 저장해 둔 자료(data/dyn-base.json)를 쓴다.
// 이번 달 보유 = 이지 인베스팅 currentPos(지난 월말 기준). 다음 달 미리보기(preview)는 저장 자료의 직접 계산값이며 월말에 갱신한다.
let DYN_BASE = null;
try { DYN_BASE = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'data', 'dyn-base.json'), 'utf8')); } catch (_) {}
// 직접 계산: 이지 인베스팅 ETF 일봉(배당 포함 종가)에서 월말 값을 뽑아 두 전략의 신호를 계산한다.
const DYN_TICKERS = ['SPY', 'QQQ', 'EFA', 'VEA', 'IEMG', 'BND', 'BNDX', 'SHY', 'IEF', 'TLT', 'TIP', 'LQD', 'HYG', 'EMB', 'PDBC', 'BIL'];
// ---- 개별주 일봉: 야후 먼저 ------------------------------------------------------------------------------------
// 한국 종목(.KS/.KQ)은 배당 조정 없는 값, 미국 종목은 이지 인베스팅처럼 배당을 반영한 값(야후 adjclose 비율로 시가·고가·저가·종가를 같이 조정).
async function yahooStockCandles(t) {
  const j = await fetchYahooChart(t, { period1: 0, period2: Math.floor(Date.now() / 1000) + 86400 }, '1d');
  const r = j && j.chart && j.chart.result && j.chart.result[0];
  if (!r || !r.timestamp) throw new Error(t + ' 야후 자료 없음');
  const q = (r.indicators.quote && r.indicators.quote[0]) || {};
  const adj = (r.indicators.adjclose && r.indicators.adjclose[0] && r.indicators.adjclose[0].adjclose) || null;
  const kr = /\.(KS|KQ)$/.test(t), tz = (r.meta && r.meta.exchangeTimezoneName) || 'UTC';
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
  const out = [];
  for (let i = 0; i < r.timestamp.length; i++) {
    const o = q.open && q.open[i], h = q.high && q.high[i], l = q.low && q.low[i], c = q.close && q.close[i];
    if (![o, h, l, c].every((x) => x != null && isFinite(x)) || c <= 0) continue;
    const f = !kr && adj && adj[i] != null && isFinite(adj[i]) ? adj[i] / c : 1;
    out.push({ date: fmt.format(new Date(r.timestamp[i] * 1000)), open: o * f, high: h * f, low: l * f, close: c * f, volume: (q.volume && q.volume[i]) || 0 });
  }
  if (out.length < 5) throw new Error(t + ' 야후 자료 부족');
  return out;
}
async function dynCandles(t) {
  const r = await fetch('https://easyinvesting.app/api/stock/chart?ticker=' + t, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(t + ' http ' + r.status);
  const j = await r.json();
  if (!j || !Array.isArray(j.candles) || !j.candles.length) throw new Error(t + ' shape');
  return j.candles;
}
function dynMonthEnds(candlesBy, upto) { // upto: 'YYYY-MM' 이하 달만. 오늘(미국 날짜) 봉은 장중일 수 있어 뺀다.
  const todayET = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const me = {}; let lastDate = '';
  for (const t of DYN_TICKERS) {
    me[t] = {};
    for (const c of candlesBy[t]) {
      if (c.date >= todayET) continue;
      const m = c.date.slice(0, 7);
      if (upto && m > upto) continue;
      if (c.close > 0) me[t][m] = c.close;
      if (c.date > lastDate) lastDate = c.date;
    }
  }
  const months = [...new Set(DYN_TICKERS.flatMap((t) => Object.keys(me[t])))].sort();
  return { me, months, lastDate };
}
function dynCalc(candlesBy, upto) {
  const { me, months, lastDate } = dynMonthEnds(candlesBy, upto);
  const n = months.length, cur = months[n - 1];
  const ret = (t, k) => { const a = me[t][months[n - 1 - k]], b = me[t][cur]; return a && b ? b / a - 1 : null; };
  const m13612w = (t) => { const r = [1, 3, 6, 12].map((k) => ret(t, k)); return r.includes(null) ? null : (12 * r[0] + 4 * r[1] + 2 * r[2] + r[3]) / 19; };
  const ratio = (t) => { const v = months.slice(-13).map((m) => me[t][m]); return v.length < 13 || v.includes(undefined) ? null : v[12] / (v.reduce((a, b) => a + b, 0) / 13); };
  const pct = (v) => (v * 100).toFixed(1) + '%';
  const rd = (w) => { const o = {}; for (const k of Object.keys(w)) o[k] = Math.round(w[k] * 10) / 10; return o; };
  const out = { asof: lastDate, month: cur };
  // 변형 듀얼 모멘텀
  const r12 = { SPY: ret('SPY', 12), EFA: ret('EFA', 12) };
  let mw, mnote;
  if (r12.SPY == null || r12.EFA == null) throw new Error('mdm data');
  if (r12.SPY > 0) {
    const pick = r12.SPY >= r12.EFA ? 'SPY' : 'EFA'; mw = { [pick]: 100 };
    mnote = `최근 1년 수익 SPY ${pct(r12.SPY)} · EFA ${pct(r12.EFA)}`;
  } else {
    const bonds = ['SHY', 'IEF', 'TLT', 'TIP', 'LQD', 'HYG', 'BNDX', 'EMB'];
    const b = Object.fromEntries(bonds.map((t) => [t, ret(t, 6)]));
    if (Object.values(b).includes(null)) throw new Error('mdm bond data');
    const top = bonds.slice().sort((x, y) => b[y] - b[x]).slice(0, 3); mw = {};
    for (const t of top) { const k = b[t] <= 0 ? 'BIL' : t; mw[k] = (mw[k] || 0) + 100 / 3; }
    mnote = `SPY 1년 수익 ${pct(r12.SPY)}(0 이하) → 채권 쪽, 6개월 수익 상위 ${top.join('·')}`;
  }
  out.modified_dm = { weights: rd(mw), note: mnote };
  // BAA 공격형
  const can = Object.fromEntries(['SPY', 'IEMG', 'VEA', 'BND'].map((t) => [t, m13612w(t)]));
  if (Object.values(can).includes(null)) throw new Error('baa data');
  let bw, bnote;
  if (Object.values(can).every((v) => v > 0)) {
    const off = Object.fromEntries(['QQQ', 'IEMG', 'VEA', 'BND'].map((t) => [t, ratio(t)]));
    const pick = Object.keys(off).sort((x, y) => off[y] - off[x])[0]; bw = { [pick]: 100 };
    bnote = '카나리아 4개(SPY·IEMG·VEA·BND) 모두 통과 → 공격, 평균선 대비 가장 높은 ' + pick;
  } else {
    const dt = ['TIP', 'PDBC', 'BIL', 'IEF', 'TLT', 'LQD', 'BND'];
    const de = Object.fromEntries(dt.map((t) => [t, ratio(t)]));
    if (Object.values(de).includes(null)) throw new Error('baa def data');
    const top = dt.slice().sort((x, y) => de[y] - de[x]).slice(0, 3); bw = {};
    for (const t of top) { const k = de[t] < de.BIL ? 'BIL' : t; bw[k] = (bw[k] || 0) + 100 / 3; }
    const bad = Object.keys(can).filter((t) => can[t] <= 0);
    bnote = `카나리아 ${bad.join('·')}가 0 이하 → 방어, 상위 ${top.join('·')}(현금보다 못한 칸은 현금)`;
  }
  out.baa_aggressive = { weights: rd(bw), note: bnote };
  return out;
}
const dynSame = (a, b) => { const ks = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]); for (const k of ks) if (Math.abs((a[k] || 0) - (b[k] || 0)) > 0.2) return false; return true; };
async function dynMine(out) { // 미리보기와 지난 월말 검증을 out.strategies 에 채운다
  const candlesBy = {};
  await Promise.all(DYN_TICKERS.map(async (t) => { candlesBy[t] = await dynCandles(t); }));
  const now = dynCalc(candlesBy, null);
  for (const k of Object.keys(out.strategies)) {
    const st = out.strategies[k];
    st.preview = { weights: now[k].weights, asof: now.asof, note: now[k].note };
    const basis = ((st.currentPos || {}).basis_date || '').slice(0, 7);
    if (basis) {
      try {
        const old = dynCalc(candlesBy, basis);
        st.check = { month: basis, mine: old[k].weights, match: dynSame(old[k].weights, st.currentPos.weights) };
      } catch (_) {}
    }
  }
}
let dynCache = null; // { at, data }
async function dynLive(key) {
  const r = await fetch('https://easyinvesting.app/api/dynamic/backtest', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0' },
    body: JSON.stringify({ strategy: key }), signal: AbortSignal.timeout(12000),
  });
  if (!r.ok) throw new Error('http ' + r.status);
  const d = await r.json();
  if (!d || !d.metrics || !d.chart || !d.currentPos) throw new Error('shape');
  return {
    metrics: d.metrics, dataSource: d.dataSource && d.dataSource.label,
    chart: { dates: d.chart.dates, portfolio: d.chart.portfolio, spy: d.chart.spy, crisis: d.chart.crisis_bands || [] },
    annualTable: d.annualTable, livePositions: d.livePositions, currentPos: d.currentPos,
  };
}
app.get('/api/dyn', async (_req, res) => {
  if (!DYN_BASE) return res.status(500).json({ error: 'no data' });
  if (!dynCache || Date.now() - dynCache.at > 3600e3) {
    const out = JSON.parse(JSON.stringify(DYN_BASE));
    out.live = false;
    try {
      let ok = 0;
      for (const k of Object.keys(out.strategies)) {
        try { Object.assign(out.strategies[k], await dynLive(k)); ok++; } catch (_) {}
      }
      out.live = ok === Object.keys(out.strategies).length;
    } catch (_) {}
    try { await dynMine(out); out.mine = true; } catch (e) { out.mine = false; out.mineErr = String((e && e.message) || e); }
    dynCache = { at: out.live ? Date.now() : Date.now() - 3000e3, data: out }; // 못 받았으면 10분 뒤 다시 시도
  }
  res.set('Cache-Control', 'public, max-age=300');
  res.json(dynCache.data);
});

// /api/static-assets : 정적 자산배분 백테스트용 월 총수익 지수(배당·이자 포함). 이지 인베스팅 백테스트 주소에서 자산마다 월수익률을 받아 하루 한 번 새로 갱신하고,
// 못 받으면 저장해 둔 자료(data/static-monthly.json)를 쓴다. 코스피(KRX 배당수익률로 어림)·비트코인은 우리 자료 그대로.
let STATIC_FILE = null;
try { STATIC_FILE = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'static-monthly.json'), 'utf8')); } catch (_) {}
let staticCache = null; // { at, data }
let staticBusy = false;
async function staticOne(src, cur) {
  const r = await fetch('https://easyinvesting.app/api/allocation/proxy/run', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0' },
    body: JSON.stringify({ assets: [{ key: src, weight: 100 }], startYear: 1926, rebalance: 'annual', currency: cur, fillGroup: false, cost: 0 }),
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error(src + ' http ' + r.status);
  const d = await r.json();
  if (!d || !d.chart || !d.chart.dates || d.chart.dates.length !== d.chart.portfolio.length) throw new Error(src + ' shape');
  const m = {}; d.chart.dates.forEach((dt, i) => { m[dt.slice(0, 7)] = Math.round(d.chart.portfolio[i] * 1e6) / 1e4; });
  return m;
}
async function staticRefresh() {
  if (staticBusy || !STATIC_FILE) return;
  staticBusy = true;
  try {
    const out = JSON.parse(JSON.stringify(STATIC_FILE));
    let ok = 0, bad = 0;
    for (const a of out.assets) {
      if (a.cand) { // 이더리움: 저장된 월 자료(코인베이스 종가) 뒤에, 이지 인베스팅 일봉의 끝난 달을 이어 붙인다(이어지는 달 값으로 크기를 맞춤)
        try {
          const cs = await dynCandles(a.cand), last = {}; const nowM = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7);
          for (const c of cs) { const k = c.date.slice(0, 7); if (k < nowM) last[k] = c.close; }
          if (last[a.end] == null) throw new Error('no join');
          const ratio = a.m[a.end] / last[a.end], m = { ...a.m };
          for (const k of Object.keys(last).sort()) if (k > a.end) m[k] = Math.round(last[k] * ratio * 1e4) / 1e4;
          a.m = m; a.end = Object.keys(m).sort().pop(); ok++;
        } catch (_) { bad++; }
        continue;
      }
      if (!a.src) continue;
      try {
        const m = await staticOne(a.src, a.cur);
        const ks = Object.keys(m).sort();
        if (ks.length < 100 && a.start < '1990') throw new Error('short');
        a.m = m; a.start = ks[0]; a.end = ks[ks.length - 1]; ok++;
      } catch (_) { bad++; }
    }
    out.live = bad === 0; out.fetched = new Date().toISOString();
    staticCache = { at: Date.now(), data: out };
  } finally { staticBusy = false; }
}
app.get('/api/static-assets', (_req, res) => {
  if (!STATIC_FILE) return res.status(500).json({ error: 'no data' });
  if (!staticCache || Date.now() - staticCache.at > 24 * 3600e3) staticRefresh().catch(() => {}); // 하루 한 번 뒤에서 갱신
  res.set('Cache-Control', 'public, max-age=600');
  res.json(staticCache ? staticCache.data : { ...STATIC_FILE, live: false });
});
setTimeout(() => staticRefresh().catch(() => {}), 20000); // 서버가 켜진 직후에도 한 번 받아 둔다

// ---------------------------------------------------------------------------
// /api/crisis : 역대 큰 하락(닷컴버블·금융위기·코로나·2022 금리인상)에서 지수별로 얼마나 빠졌고(전고점→저점 종가), 저점에서 전고점을 되찾기까지 얼마나 걸렸는지.
// 과거 확정 일봉(data/*-base.json)으로만 계산하므로 한 번 계산하면 서버가 꺼질 때까지 그대로 둔다.
const CRISES = [
  { id: 'dotcom', name: '닷컴버블', peak: ['1999-12-01', '2000-12-31'] },
  { id: 'gfc', name: '금융위기', peak: ['2007-06-01', '2008-03-31'] },
  { id: 'covid', name: '코로나', peak: ['2020-01-15', '2020-03-01'] },
  { id: 'rates22', name: '2022 금리인상', peak: ['2021-10-01', '2022-03-01'] },
];
// S&P 500 만 1927년 자료가 있어서 옛날 사건까지 따로 보여 준다. tag '중공황' 은 사용자가 정한 표시.
const SP_LONG = [
  { name: '1969~70', tag: '중공황', peak: ['1968-06-01', '1969-06-30'] },
  { name: '1973~74', tag: '중공황', peak: ['1972-06-01', '1973-06-30'] },
  { name: '1987 블랙먼데이', tag: null, peak: ['1987-06-01', '1987-09-30'] },
  { name: '2000 닷컴버블', tag: '중공황', peak: ['1999-12-01', '2000-12-31'] },
  { name: '2008 금융위기', tag: '중공황', peak: ['2007-06-01', '2008-03-31'] },
  { name: '2020 코로나', tag: null, peak: ['2020-01-15', '2020-03-01'] },
  { name: '2022 금리인상', tag: null, peak: ['2021-10-01', '2022-03-01'] },
];
let crisisCache = null;
function computeCrisis() {
  const out = { crises: CRISES.map((c) => ({ id: c.id, name: c.name })), indices: [] };
  for (const [key, name, file] of [['sp500', 'S&P 500', 'sp500-base.json'], ['kospi', '코스피', 'kospi-base.json'], ['ixic', '나스닥', 'ixic-base.json']]) {
    const rows = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', file), 'utf8')).map((r) => [r[0], r[4]]);
    const items = [];
    for (const c of CRISES) {
      const win = rows.filter((r) => r[0] >= c.peak[0] && r[0] <= c.peak[1]);
      if (!win.length) { items.push({ id: c.id, error: '자료 없음' }); continue; }
      const pk = win.reduce((a, b) => (b[1] > a[1] ? b : a));
      const pi = rows.findIndex((r) => r[0] === pk[0]);
      let rec = null;
      for (let i = pi + 1; i < rows.length; i++) if (rows[i][1] >= pk[1]) { rec = rows[i]; break; }
      const end = rec ? rows.findIndex((r) => r[0] === rec[0]) : rows.length - 1;
      let low = rows[pi];
      for (let i = pi; i <= end; i++) if (rows[i][1] < low[1]) low = rows[i];
      const mDiff = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000 / 30.44);
      items.push({
        id: c.id, peakDate: pk[0], peak: pk[1], lowDate: low[0], low: low[1],
        dropPct: Math.round((low[1] / pk[1] - 1) * 1000) / 10,
        monthsToLow: mDiff(pk[0], low[0]),
        recoverDate: rec ? rec[0] : null,
        monthsToRecover: rec ? mDiff(low[0], rec[0]) : null,
      });
    }
    out.indices.push({ key, name, items });
  }
  // S&P 500 긴 목록
  const sp = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'sp500-base.json'), 'utf8')).map((r) => [r[0], r[4]]);
  const mDiff2 = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000 / 30.44);
  out.sp500Long = SP_LONG.map((c) => {
    const win = sp.filter((r) => r[0] >= c.peak[0] && r[0] <= c.peak[1]);
    const pk = win.reduce((a, b) => (b[1] > a[1] ? b : a));
    const pi = sp.findIndex((r) => r[0] === pk[0]);
    let rec = null;
    for (let i = pi + 1; i < sp.length; i++) if (sp[i][1] >= pk[1]) { rec = sp[i]; break; }
    const end = rec ? sp.findIndex((r) => r[0] === rec[0]) : sp.length - 1;
    let low = sp[pi];
    for (let i = pi; i <= end; i++) if (sp[i][1] < low[1]) low = sp[i];
    return {
      name: c.name, tag: c.tag, peakDate: pk[0], lowDate: low[0],
      dropPct: Math.round((low[1] / pk[1] - 1) * 1000) / 10,
      monthsToLow: mDiff2(pk[0], low[0]),
      recoverDate: rec ? rec[0] : null,
      monthsToRecover: rec ? mDiff2(low[0], rec[0]) : null,
    };
  });
  return out;
}
app.get('/api/crisis', (_req, res) => {
  try {
    if (!crisisCache) crisisCache = computeCrisis();
    res.set('Cache-Control', 'no-store');
    res.json(crisisCache);
  } catch (e) {
    res.status(500).json({ error: String((e && e.message) || e) });
  }
});

// ---------------------------------------------------------------------------
// /api/corr : 상관관계표용 월말 종가. 코스피·S&P 500·나스닥·금·비트코인은 각 차트가 쓰는 일봉 자료(이미 매일 이어받음)에서 월말 종가만 뽑고,
// 채권은 ETF 자료가 짧아서 금리로 계산한 "추정" 지수를 쓴다(미국 10년: FRED DGS10, 한국 10년: FRED IRLTLT01KRM156N).
//   월 수익률 ≈ 전달 금리/12 − 듀레이션 × 금리 변화 + 0.5 × 볼록성 × 금리 변화² (듀레이션 8, 볼록성 80)
// 상관계수 계산은 화면(public/corr)에서 한다.
const BOND_BASE_FILE = path.join(__dirname, 'data', 'bond-base.json');
let bondBase = null;
let bondCache = null; // { at, us:Map, kr:Map, error }
async function fredMonthly(id, from, monthEnd) {
  const res = await fetch(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=${from}`, { headers: { 'User-Agent': 'market-dashboard/1.0' }, signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(id + ' HTTP ' + res.status);
  const m = new Map();
  for (const line of (await res.text()).split(/\r?\n/).slice(1)) {
    const [d, v] = line.split(',');
    const x = Number(v);
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && v !== '' && Number.isFinite(x)) m.set(d.slice(0, 7), x); // 같은 달 마지막 값이 남음
  }
  return m;
}
async function bondYields() {
  if (bondCache && Date.now() - bondCache.at < 6 * 3600e3) return bondCache;
  if (!bondBase) bondBase = JSON.parse(fs.readFileSync(BOND_BASE_FILE, 'utf8'));
  const us = new Map(bondBase.us), kr = new Map(bondBase.kr);
  let error = null;
  const from = new Date(Date.now() - 800 * 86400e3).toISOString().slice(0, 10);
  try { for (const [k, v] of await fredMonthly('DGS10', from)) us.set(k, v); } catch (e) { error = String((e && e.message) || e); }
  try { for (const [k, v] of await fredMonthly('IRLTLT01KRM156N', from)) kr.set(k, v); } catch (e) { error = (error ? error + ' / ' : '') + String((e && e.message) || e); }
  bondCache = { at: error ? Date.now() - 5 * 3600e3 : Date.now(), us, kr, error }; // 실패하면 1시간 뒤 다시 시도
  return bondCache;
}
function bondIndex(ym) {
  const keys = [...ym.keys()].sort();
  const out = [];
  let idx = 100;
  for (let i = 0; i < keys.length; i++) {
    if (i > 0) {
      const y0 = ym.get(keys[i - 1]), y1 = ym.get(keys[i]), dy = (y1 - y0) / 100;
      idx *= 1 + y0 / 1200 - 8 * dy + 0.5 * 80 * dy * dy;
    }
    out.push([keys[i], Math.round(idx * 1000) / 1000]);
  }
  return out;
}
function monthEnds(rows) {
  const m = new Map();
  for (const r of rows) if (Number.isFinite(r[4])) m.set(r[0].slice(0, 7), [r[0], r[4]]);
  return [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => [k, v[1], v[0]]);
}
// ---- 섹터 ETF 강도: 미국 11개 업종 ETF의 기간별 등락(야후 일봉) ----
const SECTOR_LIST = [
  ['XLK', '기술'], ['XLC', '통신'], ['XLY', '경기소비재'], ['XLP', '필수소비재'], ['XLV', '헬스케어'], ['XLF', '금융'],
  ['XLI', '산업재'], ['XLE', '에너지'], ['XLB', '소재'], ['XLU', '유틸리티'], ['XLRE', '부동산'],
];
let sectorCache = null;
app.get('/api/sector', async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  if (sectorCache && Date.now() - sectorCache.at < 10 * 60 * 1000) return res.json(sectorCache.data);
  const errors = [];
  const rows = [];
  for (const [sym, name] of [['SPY', 'S&P 500'], ...SECTOR_LIST]) {
    try {
      const pc = parseChart(await fetchYahooChart(sym, '2y', '1d'));
      const cl = pc.series.map((x) => [new Date(x.time * 1000).toISOString().slice(0, 10), x.open, x.high, x.low, x.close]);
      if (cl.length < 130) throw new Error('자료 부족');
      const last = cl[cl.length - 1];
      const back = (n) => (last[4] / cl[cl.length - 1 - n][4] - 1) * 100;
      const ytdBase = cl.filter((x) => String(x[0]).slice(0, 4) < String(last[0]).slice(0, 4)).pop();
      rows.push({ sym, name, date: last[0], w1: back(5), m1: back(21), m3: back(63), m6: back(126), ytd: ytdBase ? (last[4] / ytdBase[4] - 1) * 100 : null });
    } catch (e) { errors.push(sym + ': ' + String((e && e.message) || e)); }
  }
  const data = { rows, errors };
  if (rows.length > 6) sectorCache = { at: Date.now(), data };
  res.json(data);
});
app.get('/api/corr', async (_req, res) => {
  const errors = [];
  const rowsOf = {};
  for (const [key, fn] of [['kospi', () => SIGNAL_SRC.kospi()], ['sp500', () => SIGNAL_SRC.sp500()], ['ixic', () => SIGNAL_SRC.ixic()], ['gold', () => SIGNAL_SRC.gold()], ['btc', async () => { await btcGet(); return btcCache; }]]) {
    try { rowsOf[key] = monthEnds(JSON.parse((await fn()).json)); } catch (e) { errors.push(key + ': ' + String((e && e.message) || e)); }
  }
  let usb = [], krb = [], bondError = null;
  try {
    const b = await bondYields();
    usb = bondIndex(b.us); krb = bondIndex(b.kr); bondError = b.error;
  } catch (e) { bondError = String((e && e.message) || e); }
  const ASSETS = [
    ['kospi', '코스피', '주식·한국', false], ['sp500', 'S&P 500', '주식·미국', false], ['ixic', '나스닥', '주식·미국', false],
    ['usbond', '미국 채권(10년·추정)', '채권·미국', true], ['krbond', '한국 채권(10년·추정)', '채권·한국', true],
    ['gold', '금', '실물', false], ['btc', '비트코인', '코인', false],
  ];
  const assets = ASSETS.map(([key, name, group, est]) => {
    const rows = key === 'usbond' ? usb : key === 'krbond' ? krb : rowsOf[key] || [];
    return { key, name, group, est, rows: rows.map((r) => [r[0], r[1]]), last: rows.length && rows[rows.length - 1][2] ? rows[rows.length - 1][2] : null };
  });
  res.set('Cache-Control', 'no-store');
  res.json({ assets, errors, bondError, today: new Date().toISOString().slice(0, 10) });
});

// ---------------------------------------------------------------------------
// /api/maexp : 이평선 예측. 지수별로 ① 지금 5·20·60·120·240일선 ② "앞으로 종가가 P로 계속 유지되면" 60일선이 240일선 아래로(데드크로스) / 위로(골든크로스)
// 몇 거래일 뒤에 바뀌는지 ③ 가격 수준별 표 ④ 과거 데드크로스 뒤 고점→저점 기록. 모두 일봉 종가에서 매번 계산한다(저장해 둔 해설 없음).
const MAEXP_ITEMS = [['kospi', '코스피', '1980-01-01'], ['sp500', 'S&P 500', '1960-01-01'], ['ixic', '나스닥 종합', '1971-01-01']];
const MAEXP_K = 150; // 앞으로 몇 거래일까지 따질지
function maexpSim(c, price) {
  const n = c.length;
  let s60 = 0, s240 = 0;
  for (let i = n - 60; i < n; i++) s60 += c[i];
  for (let i = n - 240; i < n; i++) s240 += c[i];
  const above = s60 / 60 > s240 / 240; // 지금 60일선이 위
  const ext = c.concat(new Array(MAEXP_K).fill(price));
  for (let k = 1; k <= MAEXP_K; k++) {
    const i = n + k - 1;
    s60 += ext[i] - ext[i - 60];
    s240 += ext[i] - ext[i - 240];
    const a = s60 / 60 > s240 / 240;
    if (a !== above) return k;
  }
  return null;
}
function maexpAddBizDays(dateStr, k) {
  const d = new Date(dateStr + 'T12:00:00Z');
  let left = k;
  while (left > 0) { d.setUTCDate(d.getUTCDate() + 1); const w = d.getUTCDay(); if (w !== 0 && w !== 6) left--; }
  return d.toISOString().slice(0, 10);
}
const medOf = (a) => { const z = a.slice().sort((x, y) => x - y); return z.length ? (z.length % 2 ? z[(z.length - 1) / 2] : (z[z.length / 2 - 1] + z[z.length / 2]) / 2) : null; };
function maexpHistory(rows, from) {
  const c = rows.map((r) => r[4]);
  const n = c.length;
  const pre = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) pre[i + 1] = pre[i] + c[i];
  const ma = (i, w) => (i >= w - 1 ? (pre[i + 1] - pre[i + 1 - w]) / w : null);
  const ev = [];
  for (let i = 240; i < n; i++) {
    if (rows[i][0] < from) continue;
    const a0 = ma(i - 1, 60), b0 = ma(i - 1, 240), a1 = ma(i, 60), b1 = ma(i, 240);
    if (!(a0 >= b0 && a1 < b1)) continue;
    let j = i + 1;
    while (j < n && !(ma(j, 60) > ma(j, 240))) j++;
    let pk = Math.max(0, i - 251), pi = pk;
    for (let t = pk; t <= i; t++) if (c[t] >= c[pi]) pi = t;
    const end = Math.min(j, n); // 골든크로스 전날까지(아직 안 났으면 끝까지)
    let lo = pi;
    for (let t = pi; t < end; t++) if (c[t] < c[lo]) lo = t;
    ev.push({ cross: rows[i][0], peak: rows[pi][0], low: rows[lo][0], drop: c[lo] / c[pi] - 1, already: c[i] / c[pi] - 1, after: c[lo] / c[i] - 1, golden: j < n ? rows[j][0] : null });
  }
  return ev;
}
let maexpCache = null;
app.get('/api/maexp', async (_req, res) => {
  if (maexpCache && Date.now() - maexpCache.at < 10 * 60e3) { res.set('Cache-Control', 'no-store'); return res.json(maexpCache.body); }
  const items = [];
  for (const [key, name, from] of MAEXP_ITEMS) {
    try {
      const rows = JSON.parse((await SIGNAL_SRC[key]()).json).filter((r) => Number.isFinite(r[4]));
      const c = rows.map((r) => r[4]);
      const n = c.length, last = rows[n - 1], close = last[4];
      const sma = (w) => { let s = 0; for (let i = n - w; i < n; i++) s += c[i]; return s / w; };
      const m = { 5: sma(5), 20: sma(20), 60: sma(60), 120: sma(120), 240: sma(240) };
      const above = m[60] > m[240];
      const flat = maexpSim(c, close);
      const levelPcts = above ? [-0.15, -0.1, -0.05, 0, 0.03, 0.05, 0.1] : [0, 0.05, 0.1, 0.15, 0.2, 0.3, 0.4];
      const levels = levelPcts.map((p) => {
        const price = close * (1 + p);
        const k = maexpSim(c, price);
        return { pct: p, price, days: k, date: k ? maexpAddBizDays(last[0], k) : null };
      });
      // 오늘 하루 변화(종가 그대로일 때): (오늘 들어온 값 − 빠지는 값) ÷ N. 빠지는 값 = 오늘을 1번째로 셌을 때 N+1번째 종가
      const outgoing = (w) => c[n - 1 - w];
      // 지금 상태가 언제부터인지(60일선과 240일선 순서가 마지막으로 바뀐 날)
      let stateSince = null;
      {
        const pre = new Float64Array(n + 1);
        for (let i = 0; i < n; i++) pre[i + 1] = pre[i] + c[i];
        for (let i = n - 1; i >= 240; i--) {
          const ab = (pre[i + 1] - pre[i - 59]) / 60 > (pre[i + 1] - pre[i - 239]) / 240;
          if (ab !== above) { stateSince = rows[i + 1][0]; break; }
        }
      }
      const ev = maexpHistory(rows, from);
      const thr = [0.1, 0.15, 0.2, 0.3, 0.4].map((t) => ({ t, n: ev.filter((e) => e.drop <= -t).length }));
      const sorted = ev.map((e) => e.drop).sort((a, b) => a - b);
      const median = sorted.length ? (sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2) : null;
      items.push({
        series: rows.slice(-520).map((r) => [r[0], r[4]]),
        key, name, date: last[0], close, ma: m, above, stateSince, gapPct: m[60] / m[240] - 1,
        out60: outgoing(60), out240: outgoing(240),
        flat: { days: flat, date: flat ? maexpAddBizDays(last[0], flat) : null }, levels,
        history: { since: from.slice(0, 4), count: ev.length, thr, median, medAlready: medOf(ev.map((e) => e.already)), medAfter: medOf(ev.map((e) => e.after)), recent: ev.slice(-6).reverse() },
      });
    } catch (e) {
      items.push({ key, name, error: String((e && e.message) || e) });
    }
  }
  const body = { items, today: new Date().toISOString().slice(0, 10), k: MAEXP_K };
  if (items.every((i) => !i.error)) maexpCache = { at: Date.now(), body };
  res.set('Cache-Control', 'no-store');
  res.json(body);
});
