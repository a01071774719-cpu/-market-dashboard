'use strict';
// 아침 시황: 전날 미국·한국 시장과 주요 지표를 한 번에 정리한다. 시세는 야후 일봉(fetchChart 로 받음)만 쓴다.
// 숫자는 "마지막 봉 종가 대 그 전 봉 종가" 등락률. 장중이면 live=true 로 표시한다.
const ITEMS = [
  // group: us(미국 마감) / bigtech / fut(선물, 지금) / kr(한국) / ind(지표)
  { key: 'spx', sym: '^GSPC', name: 'S&P 500', group: 'us', dig: 2 },
  { key: 'ndx', sym: '^IXIC', name: '나스닥', group: 'us', dig: 2 },
  { key: 'dji', sym: '^DJI', name: '다우', group: 'us', dig: 2 },
  { key: 'sox', sym: '^SOX', name: '반도체지수(필라델피아)', group: 'us', dig: 2 },
  { key: 'nvda', sym: 'NVDA', name: '엔비디아', group: 'bigtech', dig: 2, unit: '$' },
  { key: 'aapl', sym: 'AAPL', name: '애플', group: 'bigtech', dig: 2, unit: '$' },
  { key: 'msft', sym: 'MSFT', name: '마이크로소프트', group: 'bigtech', dig: 2, unit: '$' },
  { key: 'amzn', sym: 'AMZN', name: '아마존', group: 'bigtech', dig: 2, unit: '$' },
  { key: 'googl', sym: 'GOOGL', name: '구글', group: 'bigtech', dig: 2, unit: '$' },
  { key: 'meta', sym: 'META', name: '메타', group: 'bigtech', dig: 2, unit: '$' },
  { key: 'tsla', sym: 'TSLA', name: '테슬라', group: 'bigtech', dig: 2, unit: '$' },
  { key: 'ant', sym: 'ANT', name: '앤트로픽', group: 'bigtech', dig: 2, unit: '$' },
  { key: 'es', sym: 'ES=F', name: 'S&P 500 선물', group: 'fut', dig: 2, h24: true },
  { key: 'nq', sym: 'NQ=F', name: '나스닥 100 선물', group: 'fut', dig: 2, h24: true },
  { key: 'kospi', sym: '^KS11', name: '코스피', group: 'kr', dig: 2 },
  { key: 'kosdaq', sym: '^KQ11', name: '코스닥', group: 'kr', dig: 2 },
  { key: 'sec', sym: '005930.KS', name: '삼성전자', group: 'kr', dig: 0, unit: '원' },
  { key: 'hynix', sym: '000660.KS', name: 'SK하이닉스', group: 'kr', dig: 0, unit: '원' },
  { key: 'nik', sym: '^N225', name: '닛케이 225', group: 'strip', dig: 2 },
  { key: 'hsi', sym: '^HSI', name: '항셍', group: 'strip', dig: 2 },
  { key: 'vix', sym: '^VIX', name: 'VIX (공포지수)', group: 'ind', dig: 2 },
  { key: 'us10y', sym: '^TNX', name: '미국 10년물 금리', group: 'ind', dig: 3, unit: '%', bp: true },
  { key: 'dxy', sym: 'DX-Y.NYB', name: '달러인덱스', group: 'ind', dig: 2, h24: true },
  { key: 'usdkrw', sym: 'KRW=X', name: '달러/원', group: 'ind', dig: 2, unit: '원', h24: true },
  { key: 'wti', sym: 'CL=F', name: 'WTI 원유', group: 'ind', dig: 2, unit: '$', h24: true },
  { key: 'gold', sym: 'GC=F', name: '금', group: 'ind', dig: 2, unit: '$', h24: true },
  { key: 'silver', sym: 'SI=F', name: '은', group: 'ind', dig: 2, unit: '$', h24: true },
  { key: 'btc', sym: 'BTC-USD', name: '비트코인', group: 'ind', dig: 0, unit: '$', h24: true, dayOpen: true },
  { key: 'eth', sym: 'ETH-USD', name: '이더리움', group: 'ind', dig: 0, unit: '$', h24: true, dayOpen: true },
];

function dateIn(tz, epochSec) {
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(epochSec * 1000)).map((x) => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day}`;
  } catch (_) { return new Date(epochSec * 1000).toISOString().slice(0, 10); }
}

function quoteFrom(it, chart, nowSec) {
  const tz = chart.exchangeTz;
  const byDate = new Map();
  if (chart.days) for (const [d, c] of chart.days) byDate.set(d, c); // 예비 통로는 날짜별 종가를 바로 준다
  else for (const b of chart.series || []) if (Number.isFinite(b.close)) byDate.set(dateIn(tz, b.time), b.close);
  // 야후가 오늘(또는 어제) 일봉을 빈칸(null)으로 줄 때가 있다(코스피·코스닥·항셍·닛케이 등). 그래도 야후가 준 현재가(regularMarketPrice)의 시각 날짜가 마지막 봉보다 늦으면 그 값을 그날 종가로 쓴다.
  if (!process.env.MORNING_TEST_NOFILL && !it.h24 && !chart.days && Number.isFinite(chart.price) && chart.price > 0 && chart.marketTime) {
    const dm = dateIn(tz, chart.marketTime);
    const last = [...byDate.keys()].sort().pop();
    if (last && dm > last) byDate.set(dm, chart.price);
  }
  const days = [...byDate.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  if (days.length < 2) return { ...meta(it), error: '자료 부족' };
  const [d1, c1] = days[days.length - 1];
  let [, c0] = days[days.length - 2];
  // 코인은 '오늘(한국 9시, UTC 0시) 시가' 기준. 야후가 어제 봉을 빈칸으로 줄 때 이틀 전 종가와 비교하는 일을 막는다.
  let base = '', baseToday = false;
  if (it.dayOpen && chart.series && chart.series.length) {
    const lb = chart.series[chart.series.length - 1];
    if (dateIn(tz, lb.time) === d1 && lb.open > 0) { c0 = lb.open; base = 'open'; baseToday = d1 === dateIn(tz, nowSec); }
  }
  if (chart.prevOverride > 0 && !it.dayOpen) c0 = chart.prevOverride; // 서버가 알아낸 공식 전일 종가(바로 직전 평일 봉이 빈칸일 때)
  const live = !it.h24 && chart.tradingStart && chart.tradingEnd && nowSec >= chart.tradingStart && nowSec < chart.tradingEnd;
  // 24시간 항목(금·은·유가·환율·선물 등)도 주말·휴일엔 멈춰 있다: 마지막 거래가 3시간보다 오래됐으면 '닫힘'
  const mt = chart.marketTime;
  const closed = !!(it.h24 && mt && nowSec - mt > 3 * 3600);
  const lastTrade = closed ? dateIn('Asia/Seoul', mt) : '';
  const chg = c1 - c0;
  return { ...meta(it), closed, lastTrade, mt: mt || 0, price: c1, prev: c0, chg, pct: c0 ? (chg / c0) * 100 : 0, bp: it.bp ? chg * 100 : null, date: d1, live: !!live, src: chart.src || 'yahoo', base, baseToday };
}
function meta(it) { return { key: it.key, name: it.name, group: it.group, dig: it.dig, unit: it.unit || '', h24: !!it.h24 }; }

const tg = (x) => (x.src === 'backup' || x.src === 'naver' || x.src === 'stale' ? `[${x.src === 'stale' ? '이전 값' : x.src === 'naver' ? '네이버' : '예비'} ${md(x.date)} 기준]` : '');
const sg = (v, d = 1) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d) + '%';
const md = (d) => (d ? `${+d.slice(5, 7)}/${+d.slice(8, 10)}` : '');
const num = (v, d) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

function headline(q, signals) {
  const by = Object.fromEntries(q.filter((x) => !x.error).map((x) => [x.key, x]));
  const lines = [];
  const us = ['ndx', 'spx', 'dji'].filter((k) => by[k]);
  if (us.length) {
    const d = by[us[0]].date;
    const live = us.some((k) => by[k].live);
    let t = `미국 (${md(d)}${live ? ' 장중' : ' 마감'}): ` + us.map((k) => `${by[k].name} ${sg(by[k].pct)}${tg(by[k])}`).join(', ');
    if (by.sox) t += `. 반도체지수 ${sg(by.sox.pct)}${tg(by.sox)}`;
    if (by.nvda) t += `, 엔비디아 ${sg(by.nvda.pct)}${tg(by.nvda)}`;
    lines.push(t + '.');
  }
  const kr = ['kospi', 'kosdaq'].filter((k) => by[k]);
  if (kr.length) {
    let t = `한국 (${md(by[kr[0]].date)}${by[kr[0]].live ? ' 장중' : ' 마감'}): ` + kr.map((k) => `${by[k].name} ${sg(by[k].pct)} (${num(by[k].price, 2)})${tg(by[k])}`).join(', ');
    if (by.sec && by.hynix) t += `. 삼성전자 ${sg(by.sec.pct)}${tg(by.sec)}, SK하이닉스 ${sg(by.hynix.pct)}${tg(by.hynix)}`;
    lines.push(t + '.');
  }
  const ind = [];
  if (by.us10y) ind.push(`미국 10년물 ${num(by.us10y.price, 2)}% (${by.us10y.bp > 0 ? '+' : by.us10y.bp < 0 ? '−' : ''}${Math.abs(by.us10y.bp).toFixed(1)}bp)`);
  if (by.usdkrw) ind.push(`달러/원 ${num(by.usdkrw.price, 1)}원 (${sg(by.usdkrw.pct, 2)})`);
  if (by.vix) ind.push(`VIX ${num(by.vix.price, 1)}`);
  if (by.wti) ind.push(`WTI $${num(by.wti.price, 1)} (${sg(by.wti.pct)})`);
  if (by.gold) ind.push(`금 $${num(by.gold.price, 0)} (${sg(by.gold.pct)})`);
  if (by.btc) ind.push(`비트코인 $${num(by.btc.price, 0)} (${sg(by.btc.pct)})`);
  if (ind.length) lines.push('지표: ' + ind.join(' · ') + '.');
  if (by.es && by.nq && !by.es.closed) lines.push(`미국 선물(지금): S&P 500 ${sg(by.es.pct)}, 나스닥 100 ${sg(by.nq.pct)}.`);
  // 가장 크게 움직인 것(환율·금리 제외한 가격 자산)
  const movers = q.filter((x) => !x.error && x.src !== 'backup' && x.src !== 'stale' && !['us10y', 'vix', 'es', 'nq', 'usdkrw', 'dxy'].includes(x.key)).sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
  if (movers[0] && Math.abs(movers[0].pct) >= 2) lines.push(`가장 크게 움직인 것: ${movers[0].name} ${sg(movers[0].pct)}.`);
  if (signals && signals.length) {
    const st = { normal: '상승장', caution: '하락장(노랑)', bear: '하락장(빨강)' };
    lines.push('신호등: ' + signals.filter((s) => !s.error).map((s) => `${s.name} ${st[s.stage] || s.stage}`).join(' · ') + '.');
  }
  return lines;
}

const LAST_GOOD = new Map(); // 심볼 → 마지막으로 받은 값(둘 다 실패하면 이걸 "이전 값"으로 보여 준다)
async function buildMorning(fetchChart, getSignals, fetchBackup, fetchIntraday, fetchNaver, fetchNaverLive, fetchChartTab) {
  const nowSec = Math.floor(Date.now() / 1000);
  const out = [];
  let i = 0;
  const worker = async () => {
    while (i < ITEMS.length) {
      const it = ITEMS[i++];
      const k = ITEMS.indexOf(it);
      let q = null, err = '';
      for (const [f, tag] of [[fetchChart, 'yahoo'], [fetchBackup, 'backup']]) {
        if (!f) continue;
        try {
          const c = await f(it.sym);
          if (tag === 'backup') c.src = 'backup';
          const x = quoteFrom(it, c, nowSec);
          if (!x.error) { q = x; break; }
          err = x.error;
        } catch (e) { err = String((e && e.message) || e); }
      }
      if (q) LAST_GOOD.set(it.sym, q);
      else if (LAST_GOOD.has(it.sym)) q = { ...LAST_GOOD.get(it.sym), src: 'stale' };
      else q = { ...meta(it), error: err || '못 받음' };
      out[k] = q;
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  // 플랜 B: 같은 시장(한국 / 미국) 항목끼리 기준일이 서로 다르면, 뒤처진 항목만 예비 통로로 다시 받아 같은 날짜 값으로 맞춘다. 그래도 못 맞추면 lag 표시를 남긴다(점검이 알린다).
  if (fetchBackup) {
    const mk = (x) => (x.group === 'kr' ? 'kr' : x.group === 'us' || x.group === 'bigtech' ? 'us' : null);
    const maxD = {};
    for (const x of out) { const m = mk(x); if (m && !x.error && x.date && (!maxD[m] || x.date > maxD[m])) maxD[m] = x.date; }
    for (let k = 0; k < out.length; k++) {
      const x = out[k], m = mk(x);
      if (!m || x.error || !x.date || x.date >= maxD[m]) continue;
      const it = ITEMS[k];
      // 플랜 B-1: 야후 5분봉의 그날 마지막 값(장이 끝난 뒤라면 종가와 같다). 플랜 B-2: 예비 통로(이 값은 장중 값일 수 있어 '예비'로 표시).
      for (const [f, tag] of [[fetchIntraday, 'yahoo']]) {
        if (!f) continue;
        try {
          const c = await f(it.sym); c.src = tag;
          const y = quoteFrom(it, c, nowSec);
          if (!y.error && y.date >= maxD[m]) { out[k] = y; LAST_GOOD.set(it.sym, y); break; }
        } catch (_) {}
      }
      // (순서: 야후 5분봉 → 네이버(한국만, 장 마감 값만) → 이지 인베스팅)
      if (out[k] === x && fetchNaver && m === 'kr') {
        try {
          const n = await fetchNaver(it.sym); // { date, close } 또는 null
          const nd = n && (n.date || maxD[m]);
          if (n && nd >= maxD[m] && nd > x.date && n.close > 0 && Math.abs(n.close / x.price - 1) < 0.2) {
            const chg = n.close - x.price;
            out[k] = Object.assign({}, x, { price: n.close, prev: x.price, chg, pct: x.price ? (chg / x.price) * 100 : 0, date: nd, src: 'naver', live: false });
            LAST_GOOD.set(it.sym, out[k]);
          }
        } catch (_) {}
      }
      if (out[k] === x && fetchBackup) {
        try {
          const c = await fetchBackup(it.sym); c.src = 'backup';
          const y = quoteFrom(it, c, nowSec);
          if (!y.error && y.date >= maxD[m]) { out[k] = y; LAST_GOOD.set(it.sym, y); }
        } catch (_) {}
      }
      if (out[k] !== x) continue;
      out[k] = Object.assign({}, x, { lag: maxD[m] });
    }
  }
  // 한국 장중: 야후는 15~20분 늦다. 네이버의 장중 현재가가 오늘 기준 ±3% 안이면 그 값으로 바꾼다(전일 종가 prev는 그대로).
  if (fetchNaverLive) {
    for (let k = 0; k < out.length; k++) {
      const x = out[k];
      if (!x || x.error || x.group !== 'kr' || !x.live || !(x.prev > 0)) continue;
      try {
        const n = await fetchNaverLive(ITEMS[k].sym);
        if (n && n.price > 0 && Math.abs(n.price / x.price - 1) < 0.03) { const chg = n.price - x.prev; out[k] = Object.assign({}, x, { price: n.price, chg, pct: (chg / x.prev) * 100, rt: 'naver' }); }
      } catch (_) {}
    }
  }
  // 차트 탭과 겹치는 항목(금·S&P·나스닥·코스피·앤트로픽)은 차트 탭의 자료로 맞춘다. 3% 넘게 다르면 이상한 값이니 쓰지 않는다.
  if (fetchChartTab) {
    for (let k = 0; k < out.length; k++) {
      const x = out[k];
      if (!x || x.error) continue;
      try {
        const n = await fetchChartTab(ITEMS[k].key);
        if (n && n.price > 0 && n.prev > 0 && x.price > 0 && Math.abs(n.price / x.price - 1) < 0.03) {
          const chg = n.price - n.prev;
          out[k] = Object.assign({}, x, { price: n.price, prev: n.prev, chg, pct: (chg / n.prev) * 100, date: n.date, live: n.live, rt: 'chart' });
        }
      } catch (_) {}
    }
  }
  let signals = null;
  try { signals = getSignals ? await getSignals() : null; } catch (_) {}
  return { items: out, lines: headline(out, signals), signals: (signals || []).filter((x) => !x.error).map((x) => ({ key: x.key, name: x.name, stage: x.stage, maN: x.maN, gapPct: x.gapPct, date: x.date })), builtAt: Date.now() };
}
module.exports = { buildMorning, ITEMS };
