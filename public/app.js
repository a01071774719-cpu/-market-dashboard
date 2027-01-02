'use strict';

/* ==========================================================================
 * 시장 동향 대시보드 - 프론트엔드 (섹션 구조)
 * 백엔드 프록시(/api/chart, /api/index, /api/kimchi, /api/goldkimchi)를 통해
 * Yahoo/업비트/바이낸스/네이버 데이터를 받아 렌더링한다.
 * ======================================================================== */

// ---- 섹션 / 항목 정의 ------------------------------------------------------
// type: 'quote'(캔들, /api/chart) | 'index'(캔들+출처, /api/index) | 'premium'
const SECTIONS = [
  {
    id: 'morning',
    title: '시황 (전날 미국·한국 시장 + 지표)',
    tabLabel: '시황',
    custom: 'morning', // 전날 미국·한국 시장과 지표 정리 화면(/morning/)을 안에 넣는다
    items: [],
  },
  {
    id: 'rates',
    group: 'live', groupLabel: '실시간', subLabel: '금리',
    title: '국채 금리',
    tabLabel: '금리',
    newsCategory: 'bonds', // 카드 아래 "관련 뉴스" 섹션에 쓸 /api/news category
    bondYieldCurve: true, // 2년물 카드 옆에 수익률 곡선 그래프를 붙인다
    items: [
      { key: 'us30y', name: '미국 30년물 국채 금리', type: 'quote',
        symbol: '^TYX', unit: '%', label: '30년물 국채 수익률 (^TYX)', digits: 3,
        externalUrl: 'https://kr.tradingview.com/symbols/TVC-US30Y/' },
      { key: 'us10y', name: '미국 10년물 국채 금리', type: 'quote',
        symbol: '^TNX', unit: '%', label: '10년물 국채 수익률 (^TNX)', digits: 3,
        externalUrl: 'https://kr.tradingview.com/symbols/TVC-US10Y/' },
      { key: 'us2y', name: '미국 2년물 국채 금리', type: 'quote',
        symbol: 'US2Y=TREASURY', unit: '%', label: '2년물 금리 (미국 재무부 공식 일일 수익률)', digits: 2,
        externalUrl: 'https://kr.tradingview.com/symbols/TVC-US02Y/' },
    ],
  },
  {
    id: 'credit',
    group: 'mood', groupLabel: '시장 심리', subLabel: '신용',
    title: '신용 (하이일드 · CCC · MOVE)',
    tabLabel: '신용',
    custom: 'credit', // 신용 지표 3종 차트 페이지(/credit/)를 안에 넣는다
    items: [],
  },
  {
    id: 'macro',
    group: 'mood', groupLabel: '시장 심리', subLabel: '경제지표',
    title: '경제지표 (FRED 9개)',
    tabLabel: '경제지표',
    custom: 'macro', // 아침 시황 FRED 9개 지표판(/macro/)을 안에 넣는다
    items: [],
  },
  {
    id: 'reports',
    title: '보고서 (날짜별로 쌓아 두는 보고서)',
    tabLabel: '보고서',
    custom: 'reports', // /reports/index.json 목록에서 골라 보는 화면
    items: [],
  },
  {
    id: 'season',
    group: 'tools', groupLabel: '분석 도구', subLabel: '계절성',
    title: '계절성 달력',
    tabLabel: '계절성',
    custom: 'season', // 달마다·달 안 날짜마다 과거에 보통 올랐나 내렸나 보여주는 페이지(/season/)를 안에 넣는다
    items: [],
  },
  {
    id: 'sector',
    group: 'tools', groupLabel: '분석 도구', subLabel: '섹터 강도',
    title: '섹터 강도 (미국 업종 ETF)',
    tabLabel: '섹터 강도',
    custom: 'sector', // 미국 업종별 ETF 11개가 기간별로 얼마나 올랐나 순서대로 보여주는 페이지(/sector/)를 안에 넣는다
    items: [],
  },
  {
    id: 'similar',
    title: '닮은 과거 찾기',
    tabLabel: '닮은 과거',
    hold: true, // 보류: 탭 줄에서만 숨김(페이지·코드는 그대로). 다시 보이려면 이 줄 삭제
    custom: 'similar', // 최근 가격 모양과 가장 닮은 과거 구간을 찾아 그 뒤에 어떻게 됐는지 보여주는 페이지(/similar/)를 안에 넣는다
    items: [],
  },
  {
    id: 'retire',
    title: '은퇴 계산기',
    tabLabel: '은퇴 계산기',
    custom: 'retire', // 모은 돈·저축·수익률로 은퇴 자금을 계산하는 페이지(/retire/)를 안에 넣는다
    items: [],
  },
  {
    id: 'fx',
    group: 'live', groupLabel: '실시간', subLabel: '환율',
    title: '환율',
    tabLabel: '환율',
    newsCategory: 'fx',
    items: [
      { key: 'dxy', name: '달러인덱스', type: 'quote',
        symbol: 'DX-Y.NYB', unit: '', label: '달러인덱스 (DX-Y.NYB)', digits: 2,
        externalUrl: 'https://kr.tradingview.com/symbols/TVC-DXY/' },
      { key: 'usdkrw', name: '원/달러 환율', type: 'fx-krw',
        symbol: 'KRW=X', unit: '₩', label: 'USD/KRW (KRW=X)', digits: 2,
        externalUrl: 'https://kr.tradingview.com/symbols/FX_IDC-USDKRW/' },
      { key: 'usdjpy', name: '엔/달러 환율', type: 'quote',
        symbol: 'JPY=X', unit: '¥', label: 'USD/JPY (JPY=X)', digits: 2,
        externalUrl: 'https://kr.tradingview.com/symbols/FX-USDJPY/' },
      { key: 'krwjpy', name: '원/엔 환율', type: 'quote', scale: 100,
        symbol: 'JPYKRW=X', unit: '₩', label: '100엔당 원화 (JPYKRW=X×100)', digits: 2,
        externalUrl: 'https://kr.tradingview.com/symbols/FX_IDC-JPYKRW/' },
    ],
  },
  {
    id: 'indices',
    group: 'live', groupLabel: '실시간', subLabel: '지수',
    title: '지수',
    tabLabel: '지수',
    newsCategory: 'indices',
    toggle: true, // 지수/선물 토글은 이 섹션에만 적용
    items: [
      { key: 'us500', name: 'US 500', type: 'index', unit: '', digits: 2,
        spot: { symbol: '^GSPC', label: 'S&P 500 (^GSPC)' },
        fut: { symbol: 'ES=F', label: 'S&P 500 선물 (ES=F)' },
        externalUrl: 'https://kr.tradingview.com/symbols/TVC-SPX/' },
      { key: 'ustech100', name: 'US Tech 100', type: 'index', unit: '', digits: 2,
        spot: { symbol: '^NDX', label: '나스닥 100 (^NDX)' },
        fut: { symbol: 'NQ=F', label: '나스닥 100 선물 (NQ=F)' },
        externalUrl: 'https://kr.tradingview.com/symbols/TVC-NDX/' },
      { key: 'kospi', name: '코스피', type: 'index', unit: '', digits: 2,
        spot: { symbol: '^KS11', label: '코스피 (^KS11)' },
        fut: { symbol: '^KS11', label: '코스피 (^KS11)' },
        externalUrl: 'https://kr.tradingview.com/symbols/KRX-KOSPI/' },
    ],
  },
  {
    id: 'commodities',
    group: 'live', groupLabel: '실시간', subLabel: '원자재',
    title: '원자재',
    tabLabel: '원자재',
    newsCategory: 'commodities',
    items: [
      { key: 'gold', name: '금', type: 'quote',
        symbol: 'GC=F', unit: '$', label: '금 선물 (GC=F, USD/oz)', digits: 2,
        externalUrl: 'https://kr.tradingview.com/symbols/TVC-GOLD/' },
      { key: 'silver', name: '은', type: 'quote',
        symbol: 'SI=F', unit: '$', label: '은 선물 (SI=F, USD/oz)', digits: 3,
        externalUrl: 'https://kr.tradingview.com/symbols/TVC-SILVER/' },
      { key: 'wti', name: '원유 (WTI)', type: 'quote',
        symbol: 'CL=F', unit: '$', label: 'WTI 원유 선물 (CL=F, USD/배럴)', digits: 2,
        externalUrl: 'https://kr.tradingview.com/symbols/TVC-USOIL/' },
      { key: 'btc', name: '비트코인', type: 'quote',
        symbol: 'BTC-USD', unit: '$', label: '비트코인 (BTC-USD)', digits: 2,
        externalUrl: 'https://kr.tradingview.com/symbols/BITSTAMP-BTCUSD/' },
      { key: 'eth', name: '이더리움', type: 'quote',
        symbol: 'ETH-USD', unit: '$', label: '이더리움 (ETH-USD)', digits: 2,
        externalUrl: 'https://kr.tradingview.com/symbols/BITSTAMP-ETHUSD/' },
    ],
  },
  {
    id: 'coin',
    title: '코인',
    tabLabel: '코인',
    group: 'live', groupLabel: '실시간', subLabel: '코인',
    custom: 'coin', // 오늘 코인 한 줄 + BTC 차트 + 랭킹 표 전용 레이아웃
    items: [],
  },
  {
    id: 'staticalloc',
    title: '정적 자산배분 백테스트',
    tabLabel: '정적 배분',
    group: 'alloc', groupLabel: '자산배분', subLabel: '정적',
    custom: 'staticalloc', // 자산·비중을 정해 과거 성적(연복리·낙폭)을 돌려 보고 구성을 저장한다 (/api/static-assets)
    items: [],
  },
  {
    id: 'dynalloc',
    title: '동적 자산배분',
    tabLabel: '동적 배분',
    group: 'alloc', groupLabel: '자산배분', subLabel: '동적',
    custom: 'dynalloc', // 변형 듀얼 모멘텀 · BAA 공격형: 이번 달 보유 / 수익률·낙폭 / 백테스트 (/api/dyn)
    items: [],
  },
  {
    id: 'rbal',
    title: '리밸런싱 · 백테스트 구성 (원화)',
    tabLabel: '리밸런싱 원화',
    group: 'alloc', groupLabel: '자산배분', subLabel: '리밸런싱',
    custom: 'rbal', // 정적 탭에서 저장한 구성 → 원화 ETF 몇 주 / 현물은 금액으로 계산
    items: [],
  },
  {
    id: 'rbalus',
    title: '리밸런싱 · 백테스트 구성 (달러)',
    tabLabel: '리밸런싱 달러',
    group: 'alloc', groupLabel: '자산배분', subLabel: '리밸런싱', subHidden: true, // 하위 탭 줄에는 '리밸런싱' 하나만 보이고, 안에서 원화/달러로 나뉜다
    custom: 'rbalus',
    items: [],
  },
  {
    id: 'lazy',
    title: '게으른 전략',
    tabLabel: '게으른 전략',
    group: 'alloc', groupLabel: '자산배분', subLabel: '게으른 코인 전략',
    custom: 'lazy', // 오늘 할 일 / 목표 구성 / 120일선 거리 / 신호 이력 / 작은 차트
    items: [],
  },
  {
    id: 'corr',
    group: 'alloc', groupLabel: '자산배분', subLabel: '상관관계',
    title: '상관관계표',
    tabLabel: '상관관계',
    custom: 'corr', // 자산끼리 얼마나 같이 움직이는지 표(/corr/)를 안에 넣는다
    items: [],
  },
  {
    id: 'charts',
    group: 'chartsg', groupLabel: '차트', subLabel: '지수',
    title: '차트',
    tabLabel: '차트',
    custom: 'charts', // 하위 탭(S&P 500 …)을 가진 차트 모음. 하위 탭 목록은 CHART_SUBS
    items: [],
  },
  {
    id: 'stocks',
    group: 'chartsg', groupLabel: '차트', subLabel: '개별주',
    title: '개별주',
    tabLabel: '개별주',
    custom: 'stocks', // 개별 종목 차트·이평선 매매법 모음(공사중). 지금은 SK하이닉스만
    items: [],
  },
  {
    id: 'premium',
    group: 'tools', groupLabel: '분석 도구', subLabel: '프리미엄',
    title: '프리미엄',
    tabLabel: '프리미엄',
    newsCategory: 'premium',
    items: [
      { key: 'kimchi', name: '김치프리미엄', type: 'premium', kind: 'kimchi',
        endpoint: '/api/kimchi',
        link: 'https://upbit.com/exchange?code=CRIX.UPBIT.KRW-BTC' },
      { key: 'goldkimchi', name: '금치프리미엄', type: 'premium', kind: 'goldkimchi',
        endpoint: '/api/goldkimchi',
        link: 'https://finance.naver.com/marketindex/goldDetail.naver' },
    ],
  },
  {
    id: 'feargreed',
    group: 'mood', groupLabel: '시장 심리', subLabel: '공포탐욕',
    title: '공포탐욕지수',
    tabLabel: '공포탐욕지수',
    custom: 'feargreed', // 일반 카드 그리드가 아닌 전용 레이아웃
    items: [],
  },
  {
    id: 'easyinvesting',
    title: '이지인베스팅',
    tabLabel: '이지인베스팅',
    custom: 'linkout', // 데이터 카드 없이 외부 앱으로 연결하는 탭
    externalUrl: 'https://easyinvesting.app',
    items: [],
  },
  {
    id: 'alloc',
    title: '내 리밸런싱 · ISA·연금저축 (원화)',
    tabLabel: '내 리밸런싱 원화',
    group: 'myrb', groupLabel: '내 리밸런싱', subLabel: '원화',
    custom: 'alloc', // 총 자산만 넣으면 ETF별 주수를 계산하는 전용 레이아웃 (11~4월 / 5~10월)
    items: [],
  },
  {
    id: 'allocus',
    title: '내 리밸런싱 · 달러 직접투자 (미국 ETF)',
    tabLabel: '내 리밸런싱 달러',
    group: 'myrb', groupLabel: '내 리밸런싱', subLabel: '달러',
    custom: 'allocus', // 같은 계산기, 미국 상장 ETF를 달러로 직접 사는 구성
    items: [],
  },
];

// 뉴스: 독립 탭이 아니라 각 섹션(section.newsCategory) 카드 아래에 붙는다.
// /api/news 는 이제 개수를 자르지 않고 중요도 임계값을 넘는 것만 돌려주므로
// 프론트에서도 받은 만큼 전부 그린다(추가 slice 없음).
const NEWS_CATEGORY_KEYS = SECTIONS.filter((s) => s.newsCategory).map((s) => s.newsCategory);
const NEWS_REFRESH_MS = 5 * 60 * 1000; // 5분 (시세보다 느긋하게)

const ALL_ITEMS = SECTIONS.flatMap((s) => s.items);

const REFRESH_MS = 20000; // 20초 폴링
const LIVE_THRESHOLD_S = 90; // 데이터가 90초 이내면 "실시간"으로 간주

// mode: 'auto'(지연 시 선물 자동전환) | 'spot'(지수 고정) | 'fut'(선물 고정)
const state = { mode: 'auto', tab: 'morning', view: 'cards' }; // 기본 탭: 시황, 기본 모드: 자동, 기본 뷰: 시세
const cards = {}; // key -> { item, el, chart, series, refs, trend? }
// 원자재 탭의 금(GC=F) 카드가 마지막으로 받은 값. "게으른 전략" 탭의 금 항목이 이 값을 그대로 쓴다.
// (null = 아직 못 받음, {error} = 받기 실패)
const goldShared = { v: null };

// ---- 유틸 ------------------------------------------------------------------
function fmtNumber(v, digits) {
  if (v == null || !isFinite(v)) return '—';
  return v.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}
function agoText(seconds) {
  if (seconds < 60) return `${seconds}초 전`;
  const m = Math.floor(seconds / 60);
  if (m < 60) return `${m}분 전`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}시간 전`;
  return `${Math.floor(h / 24)}일 전`;
}
function nowSec() {
  return Math.floor(Date.now() / 1000);
}
function unitPrefix(unit) {
  return unit === '$' ? '$' : '';
}
function unitSuffix(unit) {
  if (unit === '%') return '%';
  if (unit === '₩') return '원';
  if (unit === '¥') return '엔';
  return '';
}
// spot/fut 두 심볼이 있고 서로 다른 카드만 자동전환 대상. (코스피처럼 spot==fut 이거나
// 원자재처럼 심볼이 하나뿐이면 고정 카드로 취급)
function isPaired(item) {
  return !!(item.spot && item.fut && item.fut.symbol !== item.spot.symbol);
}
// leg('spot'|'fut') 에 해당하는 심볼/라벨. 고정 카드는 leg 무시.
function legConf(item, leg) {
  if (item.spot) {
    const c = (leg === 'fut' ? item.fut : item.spot) || item.spot;
    return { symbol: c.symbol, label: c.label, unit: item.unit, digits: item.digits, scale: item.scale || 1 };
  }
  return { symbol: item.symbol, label: item.label, unit: item.unit, digits: item.digits, scale: item.scale || 1 };
}

// ---- 차트 헬퍼 -------------------------------------------------------------
function makeChart(container) {
  return LightweightCharts.createChart(container, {
    autoSize: true,
    layout: {
      background: { type: 'solid', color: 'transparent' },
      textColor: '#8ba396',
      fontSize: 10,
    },
    grid: {
      vertLines: { color: 'rgba(34,48,41,0.4)' },
      horzLines: { color: 'rgba(34,48,41,0.4)' },
    },
    rightPriceScale: { borderColor: '#223029' },
    timeScale: { borderColor: '#223029', timeVisible: true, secondsVisible: false },
    crosshair: { mode: 0 },
    handleScroll: false,
    handleScale: false,
  });
}
function collectRefs(el) {
  const refs = {};
  el.querySelectorAll('[data-ref]').forEach((n) => {
    refs[n.getAttribute('data-ref')] = n;
  });
  return refs;
}
function renderFigures(rows) {
  return rows
    .map(
      ([k, v]) =>
        `<div class="fig"><span class="fk">${k}</span><span class="fv">${v}</span></div>`
    )
    .join('');
}

// ---- 섹션/카드 생성 --------------------------------------------------------
// 상단 탭 네비게이션 (한 번에 한 섹션만 표시)
function buildTabBar() {
  const bar = document.getElementById('tabbar');
  bar.innerHTML = '';
  const seen = new Set();
  // 탭 줄에 보이는 순서(섹션 목록 순서와 별개). 목록에 없는 탭(이지인베스팅)은 '개별주' 뒤에 원래 순서대로, 예측 코너는 맨 뒤.
  const TAB_ORDER = ['morning', 'live', 'mood', 'tools', 'alloc', 'retire', 'myrb', 'chartsg', 'reports'];
  const tabRank = (s) => { const k = s.group || s.id; const i = TAB_ORDER.indexOf(k); return i < 0 ? 100 : i; };
  const ordered = SECTIONS.map((s, i) => [s, i]).sort((x, y) => tabRank(x[0]) - tabRank(y[0]) || x[1] - y[1]).map((x) => x[0]);
  for (const section of ordered) {
    if (section.hold) continue;
    // 같은 그룹(코인·게으른 전략 / 배분 원화·달러)은 맨 앞 섹션 하나만 탭 줄에 올린다.
    if (section.group) {
      if (seen.has(section.group)) continue;
      seen.add(section.group);
    }
    const btn = document.createElement('button');
    btn.dataset.tab = section.id;
    btn.textContent = section.group ? section.groupLabel : section.tabLabel || section.title;
    btn.className = tabGroupOf(section.id) === tabGroupOf(state.tab) ? 'active' : '';
    bar.appendChild(btn);
  }
}
// 탭이 속한 묶음 이름(없으면 자기 id)
function tabGroupOf(id) {
  const s = SECTIONS.find((x) => x.id === id);
  return s && s.group ? s.group : id;
}
// 묶음 안 섹션 맨 위에 하위 탭 줄을 붙인다.
function buildGroupSubbars() {
  for (const section of SECTIONS) {
    if (!section.group) continue;
    const sec = document.querySelector(`.market-section[data-section="${section.id}"]`);
    if (!sec) continue;
    const bar = document.createElement('div');
    bar.className = 'charts-subbar group-subbar';
    for (const m of SECTIONS.filter((x) => x.group === section.group && !x.subHidden)) {
      const b = document.createElement('button');
      b.dataset.sub = m.id;
      b.textContent = m.subLabel || m.tabLabel;
      b.className = m.id === subOf(section.id) ? 'active' : '';
      b.addEventListener('click', () => showTab(m.id));
      bar.appendChild(b);
    }
    sec.insertBefore(bar, sec.firstChild);
    if (section.id === 'rbal' || section.id === 'rbalus') { // 리밸런싱 안의 원화/달러 선택
      const cur = document.createElement('div');
      cur.className = 'bt-tabs rebal-pick';
      for (const [id, label] of [['rbal', '원화 (한국 ETF)'], ['rbalus', '달러 (미국 ETF)']]) {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = label; b.className = id === section.id ? 'active' : '';
        b.addEventListener('click', () => showTab(id));
        cur.appendChild(b);
      }
      bar.after(cur);
    }
  }
}
function subOf(id) { return id === 'rbalus' ? 'rbal' : id; } // 달러 리밸런싱도 '리밸런싱' 하위 탭 소속

// 활성 탭의 섹션만 보이게 한다. (폴링은 전체 카드가 계속 갱신됨)
// 아침 시황 화면(iframe) 맨 위 카드를 누르면 해당 상세 탭으로 이동한다. 같은 사이트가 보낸 메시지만 받는다.
window.addEventListener('message', (e) => {
  if (e.origin !== location.origin || !e.data || typeof e.data.go !== 'string') return;
  if (['indices', 'commodities', 'rates', 'fx', 'coin'].includes(e.data.go)) showTab(e.data.go);
});
function showTab(tabId) {
  state.tab = tabId;
  (state.lastSub = state.lastSub || {})[tabGroupOf(tabId)] = tabId;
  document.querySelectorAll('#tabbar button').forEach((b) =>
    b.classList.toggle('active', tabGroupOf(b.dataset.tab) === tabGroupOf(tabId))
  );
  document.querySelectorAll('.group-subbar button').forEach((b) =>
    b.classList.toggle('active', b.dataset.sub === subOf(tabId))
  );
  document.querySelectorAll('.market-section').forEach((sec) => {
    sec.hidden = sec.dataset.section !== tabId;
  });
  syncViewControls();
  // 숨겨졌다 보이는 순간 차트가 0px 로 잡혀 있을 수 있으니 다시 맞춘다.
  if (tabId === 'feargreed' && fg.chart) {
    try {
      fg.chart.timeScale().fitContent();
    } catch (_) {}
  }
  if (tabId === 'coin') coinOnShow();
  if (tabId === 'lazy') lazyOnShow();
  if (tabId === 'alloc') ALLOC_KR.onShow();
  if (tabId === 'allocus') ALLOC_US.onShow();
  if (tabId === 'dynalloc') dynOnShow();
  if (tabId === 'staticalloc') staticOnShow();
  if (tabId === 'rbal') RB_KR.onShow();
  if (tabId === 'rbalus') RB_US.onShow();
  if (tabId === 'charts') chartsOnShow();
  if (tabId === 'stocks') stocksOnShow();
  const shown = SECTIONS.find((s) => s.id === tabId);
  if (shown) {
    for (const item of shown.items) {
      const card = cards[item.key];
      if (card && card.chart) {
        try {
          card.chart.timeScale().fitContent();
        } catch (_) {}
      }
    }
  }
}

// 현재 탭에 뉴스가 있는지에 따라 "시세/뉴스" 토글의 노출을 맞춘다.
function syncViewControls() {
  const activeSection = SECTIONS.find((s) => s.id === state.tab);
  const hasNews = !!(activeSection && activeSection.newsCategory);
  const viewToggle = document.getElementById('viewToggle');
  if (viewToggle) viewToggle.hidden = true; // 뉴스 보기는 없앰(시세만 표시)
  applyViewMode();
}

// state.view('cards'|'news')에 따라 각 섹션의 카드 그리드(+채권 탭의 수익률 곡선 행) / 관련 뉴스 블록을 전환한다.
function applyViewMode() {
  document.querySelectorAll('.market-section').forEach((sec) => {
    const cardContainers = sec.querySelectorAll(':scope > .grid, :scope > .bond-yield-row');
    const newsBlock = sec.querySelector(':scope > .news-block');
    if (!cardContainers.length && !newsBlock) return; // 공포탐욕지수/이지인베스팅 같은 전용 레이아웃은 대상 아님
    const showNews = state.view === 'news';
    cardContainers.forEach((c) => { c.hidden = showNews; });
    if (newsBlock) newsBlock.hidden = !showNews;
  });
}


// ---- 첫 화면 '오늘 할 일' 카드: 이미 있는 판정(날짜 규칙·시장 신호등·코인 전략)을 모아서 보여 주기만 한다. 새 계산 없음. ----
function buildTodoCard() {
  const el = document.createElement('section');
  el.className = 'td-card';
  el.innerHTML = '<button type="button" class="td-head" aria-expanded="false"><span class="td-title">오늘 할 일</span><span class="td-pill" hidden></span></button><div class="td-sub"></div><div class="td-body" hidden></div>';
  const head = el.querySelector('.td-head'), pill = el.querySelector('.td-pill'), sub = el.querySelector('.td-sub'), body = el.querySelector('.td-body');
  let open = false;
  const setOpen = (v) => { open = v; body.hidden = !v; sub.hidden = v || !sub.textContent; head.setAttribute('aria-expanded', String(v)); };
  head.addEventListener('click', () => setOpen(!open));

  // 오늘 날짜(한국시간). 시험할 때만 주소에 ?todo_today=2026-12-20 처럼 날짜를 바꿀 수 있다.
  const q = new URLSearchParams(location.search).get('todo_today');
  const k = q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? new Date(q + 'T00:00:00Z') : new Date(Date.now() + 9 * 3600e3);
  const today = Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()), Y = k.getUTCFullYear();
  const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m: 1~12, 그 달의 마지막 날
  const evs = [];
  for (const y of [Y, Y + 1]) {
    evs.push({ kind: 'static', icon: '📅', date: Date.UTC(y, 0, 2), when: '1월 2일', short: '1월 2일 정적 배분', text: '정적 자산배분 리밸런싱 하는 날' });
    evs.push({ kind: 'season', icon: '🌤', date: Date.UTC(y, 3, lastDay(y, 4)), when: '4월 말', short: '4월 말 계절성', text: '계절성 갈아타는 날 (11~4월 구성 → 5~10월 구성)' });
    evs.push({ kind: 'season', icon: '🌤', date: Date.UTC(y, 9, lastDay(y, 10)), when: '10월 말', short: '10월 말 계절성', text: '계절성 갈아타는 날 (5~10월 구성 → 11~4월 구성)' });
  }
  const dd = (e) => Math.round((e.date - today) / 86400e3);
  const upcoming = evs.filter((e) => dd(e) >= 0).sort((a, b) => a.date - b.date);
  const hot = upcoming.filter((e) => dd(e) <= 5);
  const nextOf = (kind) => upcoming.find((e) => e.kind === kind && dd(e) > 5);
  const md = (e) => { const d = new Date(e.date); return (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일'; };

  const rows = []; // { icon, html, urgent: 'todo'|'red'|null }
  let count = 0, danger = false;
  // (1) 리밸런싱 날짜
  const nextStatic = nextOf('static'), nextSeason = nextOf('season');
  for (const e of hot) {
    count++;
    const n = dd(e);
    const when = (e.kind === 'static' ? '1월 2일' : md(e)) + (n === 0 ? ' (오늘)' : ' (' + n + '일 뒤)');
    rows.push({ icon: e.icon, cls: 'warn', html: '<b>' + when + '</b><span>' + e.text + '</span><div class="td-btns"><button type="button" class="td-go" data-go="rbal">리밸런싱 탭 열기</button><button type="button" class="td-go gray" data-go="staticalloc">정적 배분 탭 열기</button></div>' });
  }
  const nextBits = [];
  if (!hot.some((e) => e.kind === 'static') && nextStatic) nextBits.push(nextStatic.short.replace(' 정적 배분', '') + ' 정적 배분');
  if (!hot.some((e) => e.kind === 'season') && nextSeason) nextBits.push(nextSeason.when + ' 계절성');
  if (nextBits.length) rows.push({ icon: '📅', cls: '', html: '<span class="td-small">다음: ' + nextBits.join(' · ') + '</span>' });
  el._nextText = nextBits.join(' · ');

  const slot = { sig: null, coin: null };
  const render = () => {
    const list = rows.slice();
    if (slot.sig) list.push(...slot.sig.rows);
    if (slot.coin) list.push(slot.coin.row);
    const n = count + (slot.sig ? slot.sig.count : 0) + (slot.coin ? slot.coin.count : 0);
    const red = danger || (slot.sig && slot.sig.danger) || (slot.coin && slot.coin.danger);
    pill.hidden = false;
    pill.className = 'td-pill ' + (n ? (red ? 'red' : 'yel') : 'grn');
    pill.textContent = n ? n + '건' : '없음 ✓';
    body.innerHTML = list.map((r) => '<div class="td-row' + (r.cls ? ' ' + r.cls : '') + '"><span class="td-ic">' + r.icon + '</span><div class="td-tx">' + r.html + '</div></div>').join('');
    body.querySelectorAll('.td-go').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.go)));
    sub.textContent = n ? '' : '다음: ' + (el._nextText || '');
    if (!el._init) { el._init = true; setOpen(n > 0); } else { sub.hidden = open || !sub.textContent; if (n > 0 && !open) setOpen(true); }
  };
  render();

  // (2) 시장 신호등
  fetch('/api/signal').then((r) => r.json()).then((j) => {
    const by = Object.fromEntries((j.items || []).map((it) => [it.key, it]));
    const defs = [['kospi', '코스피', '120일선'], ['sp500', 'S&P 500', '240일선'], ['ixic', '나스닥', '240일선']];
    let saved = null, store = {};
    try { saved = JSON.parse(localStorage.getItem('todo-signal-v1') || 'null'); } catch (_) {}
    const lines = [], flashes = [];
    let c = 0, dg = false;
    for (const [key, name, ma] of defs) {
      const it = by[key];
      if (!it || it.error) { lines.push('<div class="td-sig"><i class="dot off"></i><span class="td-small">' + name + ': 못 불러왔어요</span></div>'); continue; }
      const bear = it.stage === 'caution' || it.stage === 'bear';
      store[key] = bear ? 'bear' : 'normal';
      const g = it.gapPct;
      lines.push('<div class="td-sig"><b>' + name + '</b><span class="td-bd ' + (it.stage === 'normal' ? 'up' : it.stage === 'caution' ? 'cu' : 'dn') + '">' + (bear ? '약세장' : '상승장') + '</span>' + (typeof g === 'number' ? '<span class="td-small">' + (it.maN || ma.replace('일선', '')) + '일선보다 ' + Math.abs(g).toFixed(1) + '% ' + (g >= 0 ? '위' : '아래') + '</span>' : '') + '</div>');
      if (saved && saved[key] && saved[key] !== store[key]) {
        c++;
        if (store[key] === 'bear') { dg = true; flashes.push('<div class="td-flash red"><b>' + name + ' 하락장 신호</b><span>' + ma + ' 아래로 내려갔어요</span></div>'); }
        else flashes.push('<div class="td-flash grn"><b>' + name + ' 정상으로 돌아왔어요</b><span>' + ma + ' 위로 올라왔어요</span></div>');
      }
    }
    try { if (Object.keys(store).length) localStorage.setItem('todo-signal-v1', JSON.stringify({ ...(saved || {}), ...store })); } catch (_) {}
    slot.sig = { count: c, danger: dg, rows: [{ icon: '🚦', cls: '', html: '<div class="td-small">시장 신호등</div>' + lines.join('') + flashes.join('') + '<div class="td-note">평균선(코스피 120일, 나스닥·S&amp;P 500 240일) 위면 상승장, 아래면 약세장이에요. 약세장 중 빨강은 5% 넘게 아래, 노랑은 5% 안쪽이에요.</div>' }] };
    render();
  }).catch(() => {});

  // (3) 코인 전략 (코인 탭과 같은 판정)
  fetch('/api/coin/signal').then((r) => r.json()).then((j) => {
    if (!j || !j.available) throw new Error('x');
    const changed = coinChangedToday(j);
    let row, c = 0, dg = false;
    if (changed && j.above) { c = 1; row = { icon: '🪙', cls: 'solid grn', html: '<b>오늘 사세요</b><span>현금 → BTC·ETH</span>' }; }
    else if (changed) { c = 1; dg = true; row = { icon: '🪙', cls: 'solid red', html: '<b>오늘 파세요</b><span>BTC·ETH → 현금</span>' }; }
    else if (j.above) row = { icon: '🪙', cls: '', html: '<span class="tgrn"><b>코인: 코인 보유 유지</b></span><span class="td-small">120일선 위 ' + j.streakDays + '일째' + (j.streakCapped ? ' 이상' : '') + '</span>' };
    else row = { icon: '🪙', cls: '', html: '<span class="tred"><b>코인: 현금 보유 유지</b></span><span class="td-small">120일선 아래 ' + j.streakDays + '일째' + (j.streakCapped ? ' 이상' : '') + ' · 지금은 살 때가 아니에요</span>' };
    slot.coin = { count: c, danger: dg, row };
    render();
  }).catch(() => { slot.coin = { count: 0, danger: false, row: { icon: '🪙', cls: '', html: '<span class="td-small">코인 상태를 못 불러왔어요</span>' } }; render(); });
  return el;
}

// 시장 신호등: 이동평균선 기준 상승장/하락장(하락장은 5% 안·밖 색 구분) + 60/240 크로스. /api/signal 은 저장된 확정 일봉으로 계산한다.
const SIGNAL_STAGE = {
  normal: { label: '상승장', cls: 'normal', say: '240일선 위예요' },
  caution: { label: '하락장', cls: 'caution', say: '240일선 아래예요. 아직 −5% 안이라 거짓 신호일 수 있어요 (3일·일주일 안에는 도로 올라온 적이 많아요)' },
  bear: { label: '하락장', cls: 'bear', say: '240일선 아래예요. −5%를 넘어서 진짜 하락일 가능성이 더 높아요' },
};
const SIGNAL_WHY = `
<h4>어떻게 판단하나요</h4>
<p><b>코스피는 120일선, 나머지(S&amp;P 500·나스닥)는 240일선</b>으로 봅니다(이유는 아래 "코스피는 왜 120일선인가요").</p>
<p>지수 종가가 <b>선 위면 상승장, 아래면 하락장</b>이에요. 백테스트 카드와 똑같은 기준이에요.</p>
<ul>
<li><b class="st normal">상승장</b> 선 위</li>
<li><b class="st caution">하락장 (노란색)</b> 선 아래, 뚫린 뒤 아직 −5% 안. 거짓 신호일 수 있어요</li>
<li><b class="st bear">하락장 (빨간색)</b> 선 아래, 뚫린 뒤 −5% 넘게 빠짐. 진짜 하락일 가능성이 더 높아요</li>
</ul>
<h4>왜 선 위는 상승장, 아래는 하락장인가요</h4>
<p>"선 위면 보유, 아래면 현금"으로 과거를 돌려 봤어요(S&amp;P 500·나스닥 1972년~, 코스피 1980년 말~, 가격만, 수수료·슬리피지 0.1%, 현금 이자 연 3%). 백테스트 카드와 같은 숫자예요.</p>
<ul>
<li><b>코스피(120일선):</b> 연 11.4%·최대낙폭 -46% (그냥 보유 연 8.8%·-75%)</li>
<li><b>S&amp;P 500(240일선):</b> 연 7.6%·-27% (그냥 보유 연 8.1%·-57%)</li>
<li><b>나스닥(240일선):</b> 연 11.1%·-46% (그냥 보유 연 10.3%·-78%)</li>
</ul>
<p>수익은 비슷하거나 조금 낮은 대신 <b>큰 하락(최대낙폭)이 거의 절반</b>으로 줄었어요. 그래서 선 아래를 하락장으로 봅니다.</p>
<h4>왜 뚫린 뒤 −5%를 선으로 잡았나요</h4>
<p>1990년 이후 선을 뚫은 경우(코스피 120일선 175번, S&amp;P 500 107번, 나스닥 99번)를 봤어요.</p>
<ul>
<li><b>거짓 신호가 많아요.</b> 뚫린 뒤 3거래일 안에 도로 올라온 경우가 45~54%, 20거래일 안이 75~85%예요. 최대 낙폭이 5%도 안 된 경우가 73~87%예요.</li>
<li><b>−5%를 넘으면 진짜 쪽이 더 많아져요.</b> 5%까지 빠진 경우 중 10%도 못 가고 돌아온 건 36~42%뿐이고, 나머지는 10% 넘게 더 빠졌어요.</li>
<li><b>시간으로만 보면 거짓이 더 많아요.</b> 뚫린 지 3거래일째에도 아래면 진짜(결국 10% 넘게 빠짐)였던 비율이 17~35%, 일주일(5거래일)째 24~39%, 2주째 36~49%예요. <b>한 달(20거래일) 넘게 아래면</b> 56~65%로 −5% 기준(58~64%)과 비슷해져요. 그래서 깊이(−5%)를 기준으로 하고, 며칠째인지는 같이 보여 줘요.</li>
<li><b>−10%를 넘으면 더 깊어져요.</b> 10%까지 빠진 경우 중 20% 넘게 이어진 비율이 코스피 46%, S&amp;P 500 44%, 나스닥 36%예요.</li>
</ul>
<p>S&amp;P 500·나스닥은 10% 넘게 빠진 횟수가 9번, 14번뿐이라 퍼센트는 대략적인 경향이에요.</p>
<h4>이 규칙을 따랐다면</h4>
<p>최대낙폭이 S&amp;P 500 -57%→-27%, 코스피 -75%→-46%(120일선), 나스닥 -78%→-46%로 줄었어요. 연수익은 S&amp;P 500만 조금 낮았고(7.6% 대 8.1%) 코스피·나스닥은 오히려 높았어요.</p>
<h4>코스피는 왜 120일선인가요</h4>
<p>코스피는 급락한 뒤 V자로 빨리 되오르는 일이 많아서(2008·2020·2026년), 느린 240일선은 다시 사는 때를 놓쳤어요. 같은 규칙(위면 보유, 아래면 현금, 수수료 0.1%·이자 연 3%, 가격만)으로 비교했어요.</p>
<ul>
<li><b>연수익:</b> 1980년 말부터 120일선 11.4% 대 240일선 10.1%, 2000년 이후 8.1% 대 5.1%.</li>
<li><b>60~180일선 어디를 써도</b> 240일선보다 수익이 좋았어요. 120일 하나만 우연히 튄 게 아니에요.</li>
<li><b>대가:</b> 사고파는 횟수가 늘고(1980년 말~ 474번 대 340번) 최대낙폭이 -46% 대 -39%로 더 깊어요.</li>
</ul>
<h4>알아 둘 점</h4>
<ul>
<li>과거 계산이고 미래를 보장하지 않아요. 가격지수 기준(배당 뺀 숫자)이고 수수료·슬리피지는 사고팔 때마다 0.1%로 단순하게 넣었어요.</li>
<li><b>2000년 이후만 보면</b> 전략이 그냥 보유보다 수익이 낮거나 비슷했어요(S&amp;P 500 연 5.3% 대 6.2%, 나스닥 6.8% 대 6.9%, 코스피 8.1% 대 6.1%). 그래서 "아래면 무조건 판다"보다 <b>"큰 하락을 피하는 안전장치"</b>로 보는 게 맞아요.</li>
<li>큰 폭락 횟수는 지수당 2~5번뿐이라 확률은 대략적인 경향이에요.</li>
</ul>`;
function buildSignalStrip(sec) {
  const box = document.createElement('div');
  box.className = 'signal-strip';
  box.innerHTML =
    '<div class="signal-head"><div class="signal-headline">불러오는 중…</div></div>' +
    '<div class="signal-rows"></div>' +
    '<button type="button" class="signal-why-btn" aria-expanded="false">이 판단은? ⓘ</button>' +
    `<div class="signal-why" hidden>${SIGNAL_WHY}</div>`;
  sec.appendChild(box);
  const head = box.querySelector('.signal-headline');
  const rows = box.querySelector('.signal-rows');
  const btn = box.querySelector('.signal-why-btn');
  const why = box.querySelector('.signal-why');
  btn.addEventListener('click', () => {
    const open = why.hidden;
    why.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    btn.textContent = open ? '닫기 ✕' : '이 판단은? ⓘ';
  });
  const fmtD = (d) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || ''); return m ? `${m[1] === String(new Date().getFullYear()) ? '' : m[1] + '년 '}${+m[2]}/${+m[3]}` : d; };
  const sgn = (v) => (v > 0 ? '+' : '') + v.toFixed(1) + '%';
  fetch('/api/signal').then((r) => r.json()).then((j) => {
    const items = j.items || [];
    const by = Object.fromEntries(items.map((it) => [it.key, it]));
    const chip = (label, it) => {
      if (!it || it.error) return `<span class="signal-chip">${label} <b>—</b></span>`;
      const st = SIGNAL_STAGE[it.stage];
      return `<span class="signal-chip ${st.cls} go-chart" data-go="${it.key}">${label} <b>${st.label}</b></span>`;
    };
    const panels = {};
    const toggleChart = (key, forceOpen) => {
      const pn = panels[key];
      if (!pn) return;
      const open = forceOpen ? true : pn.box.hidden;
      pn.box.hidden = !open;
      pn.row.classList.toggle('open', open);
      pn.hint.textContent = open ? '차트 닫기' : '차트 열기';
      if (open && !pn.fr.getAttribute('src')) pn.fr.setAttribute('src', pn.src);
      if (open) pn.row.scrollIntoView({ block: 'start', behavior: 'smooth' });
    };
    const goChart = (key) => toggleChart(key, true);
    head.innerHTML = `${chip('한국', by.kospi)}${chip('미국', by.sp500)}`;
    head.querySelectorAll('.go-chart').forEach((el) => el.addEventListener('click', () => goChart(el.dataset.go)));
    rows.innerHTML = '';
    for (const it of items) {
      const row = document.createElement('div');
      if (it.error) {
        row.className = 'signal-row';
        row.innerHTML = `<span class="signal-name">${it.name}</span><span class="signal-detail">값을 못 불러왔어요</span>`;
      } else {
        const st = SIGNAL_STAGE[it.stage];
        row.className = 'signal-row ' + st.cls;
        const cross = it.state === 'dead' ? `60/240 데드크로스 상태(${fmtD(it.since)}부터)` : '60/240 정배열';
        const brk = it.stage === 'normal' ? '' : it.breakDepthPct < 0.1 ? ` · ${fmtD(it.breakDate)}에 뚫림` : ` · ${fmtD(it.breakDate)}에 뚫린 뒤 최대 <b class="down">-${it.breakDepthPct.toFixed(1)}%</b> (${it.breakDays}거래일째)`;
        row.innerHTML =
          `<span class="signal-name">${it.name}</span>` +
          `<span class="signal-badge">${st.label}</span>` +
          `<span class="signal-detail">종가는 ${it.maN || 240}일선보다 <b class="${it.gapPct >= 0 ? 'up' : 'down'}">${sgn(it.gapPct)}</b>${brk}<br>${(it.stage === 'bear' && it.breakDepthPct >= 10 ? '240일선 아래예요. −10% 넘게 빠졌어요. 과거에 절반 가까이는 20% 넘게 더 빠졌어요' : st.say).replace('240일선', (it.maN || 240) + '일선')} · ${cross}</span>`;
      }
      if (!it.error && CHART_SUBS.some((c) => c.id === it.key)) {
        row.classList.add('go-chart');
        row.insertAdjacentHTML('beforeend', '<span class="go-hint">차트 열기</span>');
        row.addEventListener('click', () => toggleChart(it.key));
      }
      rows.appendChild(row);
      const cs = CHART_SUBS.find((c) => c.id === it.key);
      if (!it.error && cs) {
        const box = document.createElement('div');
        box.className = 'signal-chart';
        box.hidden = true;
        const fr = document.createElement('iframe');
        fr.className = 'charts-frame';
        fr.title = cs.title;
        fr.setAttribute('allow', 'fullscreen');
        box.appendChild(fr);
        rows.appendChild(box);
        panels[it.key] = { row, box, fr, src: cs.src, hint: row.querySelector('.go-hint') };
      }
    }
  }).catch(() => { head.textContent = '신호등을 못 불러왔어요'; });
}

// 240일선 백테스트 카드: 서버 /api/bt240 숫자를 그대로 보여 준다(규칙 한 가지로 고정, 계산은 서버에서만).
function buildBt240Card(sec) {
  const box = document.createElement('div');
  box.className = 'bt-card';
  box.innerHTML =
    '<button type="button" class="bt-hero bt-toggle" aria-expanded="false"><div class="bt-title">📊 이동평균선 백테스트 <span class="bt-arrow">펼치기 ▾</span></div><div class="bt-sub">코스피 120일선 · 미국 240일선 — 위에 서면 사고, 아래면 판다</div><div class="bt-take"></div></button>' +
    '<div class="bt-open" hidden>' +
    '<div class="bt-tabs"><button type="button" data-p="all" class="active">1972년부터</button><button type="button" data-p="since2000">2000년 이후</button></div>' +
    '<div class="bt-tabs bt-basis"><button type="button" data-b="price" class="active">가격만 (배당 빼고)</button><button type="button" data-b="div">배당 포함</button></div>' +
    '<div class="bt-why">※ 1972년부터 같은 기간으로 맞췄어요 (나스닥이 1972년에 생겼기 때문). 코스피는 자료가 1980년 말부터 있어서 그때부터예요. <b>코스피만 120일선</b>으로 했어요(240일선보다 수익이 좋았고, 낙폭은 더 깊어요. 비교 숫자는 코스피 칸 아래에 있어요).</div>' +
    '<div class="bt-remark"><b>💡 왜 기간마다 수익이 다를까?</b><br>· <b>1972년부터</b>: 1973~74년·2000년·2008년 폭락이 들어 있지만, 1980~90년대 큰 상승(특히 1995~2000년 급등)이 같이 들어 있어서 수익이 높아요.<br>· <b>2000년 이후</b>: 시작이 닷컴버블 꼭대기라서 2000~2012년 13년이 거의 제자리였어요(존버 연수익 S&amp;P −0.2%, 나스닥 −2.4%). 그래서 평균이 크게 떨어져요.<br>· 2013년 이후 대세 상승장은 두 기간 모두에 들어 있어서 둘의 차이를 만들지는 않아요.</div>' +
    '<div class="bt-body"><div class="signal-loading">불러오는 중…</div></div>' +
    '<div class="bt-rule"></div></div>';
  sec.appendChild(box);
  const tg = box.querySelector('.bt-toggle');
  const op = box.querySelector('.bt-open');
  tg.addEventListener('click', () => {
    const show = op.hidden;
    op.hidden = !show;
    tg.setAttribute('aria-expanded', String(show));
    tg.querySelector('.bt-arrow').textContent = show ? '접기 ▴' : '펼치기 ▾';
  });
  const body = box.querySelector('.bt-body');
  let data = null, per = 'all', basis = 'price';
  const f = (v) => (v > 0 ? '+' : '') + v.toFixed(1) + '%';
  const cls = (v) => (v >= 0 ? 'up' : 'down');
  const bar = (label, v, mx, c) => `<div class="bt-bar"><span class="bt-bl">${label}</span><span class="bt-track"><i class="${c}" style="width:${Math.max(3, Math.round((Math.abs(v) / mx) * 100))}%"></i></span><b>${v.toFixed(1)}%</b></div>`;
  const draw = () => {
    if (!data) return;
    const pick = (it) => (basis === 'div' ? (it[per] && it[per].div ? { ...it[per], strat: it[per].div.strat, hold: it[per].div.hold, approx: it[per].div.approx } : null) : it[per]);
    const ok = data.items.filter((it) => !it.error && pick(it));
    if (ok.length) {
      const cut = ok.map((it) => Math.abs(pick(it).hold.mdd) - Math.abs(pick(it).strat.mdd));
      const avg = cut.reduce((a, v) => a + v, 0) / cut.length;
      box.querySelector('.bt-take').innerHTML = `큰 하락(MDD)이 평균 <b>${avg.toFixed(0)}%p</b> 줄었어요`;
    }
    body.innerHTML = data.items.map((it) => {
      const d = pick(it);
      if (it.error || !it[per]) return `<div class="bt-item"><b>${it.name}</b> 계산 불가</div>`;
      if (!d) return `<div class="bt-item"><div class="bt-head"><span class="bt-name">${it.name}</span></div><div class="bt-div">배당 포함 숫자는 아직 없어요 (배당 자료 준비 중). 위 "가격만"을 누르면 가격 기준 숫자가 나와요.</div></div>`;
      const holdNow = d.now === 'hold';
      const mx = Math.max(Math.abs(d.strat.mdd), Math.abs(d.hold.mdd));
      const al = it[per] && it[per].alt && basis === 'price' ? it[per].alt : null;
      const alt = al ? `<div class="bt-div">참고: 같은 코스피를 <b>240일선</b>으로 하면 연 <b class="${cls(al.strat.cagr)}">${f(al.strat.cagr)}</b> · 낙폭 <b class="down">${al.strat.mdd.toFixed(1)}%</b> · ${al.trades}번 (120일선은 ${d.trades}번)</div>` : '';
      const dv = false ? `<div class="bt-div"><b>배당 포함(어림)</b> 전략 <b class="${cls(d.div.strat.cagr)}">${f(d.div.strat.cagr)}</b> · 낙폭 <b class="down">${d.div.strat.mdd.toFixed(1)}%</b> &nbsp;/&nbsp; 보유 <b class="${cls(d.div.hold.cagr)}">${f(d.div.hold.cagr)}</b> · 낙폭 <b class="down">${d.div.hold.mdd.toFixed(1)}%</b></div>` : '';
      return `<div class="bt-item">` +
        `<div class="bt-head"><span class="bt-name">${it.name}</span><span class="bt-pill ${holdNow ? 'on' : 'off'}">${holdNow ? '지금 보유' : '지금 현금'}</span><span class="bt-per">${d.from.slice(0, 4)}~${d.to.slice(0, 4)} · ${d.years}년 · ${d.maN || 240}일선 · ${basis === 'div' ? (d.approx ? '배당 포함(어림)' : '배당 포함') : '가격만'}</span></div>` +
        `<div class="bt-grid">` +
        `<div class="bt-stat strat"><div class="bt-tag">${d.maN || 240}일선 전략</div><div class="bt-row"><span>연 수익</span><b class="${cls(d.strat.cagr)}">${f(d.strat.cagr)}</b></div><div class="bt-row"><span>최대 낙폭</span><b class="down">${d.strat.mdd.toFixed(1)}%</b></div></div>` +
        `<div class="bt-stat hold"><div class="bt-tag">존버 (그냥 보유)</div><div class="bt-row"><span>연 수익</span><b class="${cls(d.hold.cagr)}">${f(d.hold.cagr)}</b></div><div class="bt-row"><span>최대 낙폭</span><b class="down">${d.hold.mdd.toFixed(1)}%</b></div></div>` +
        `</div>` +
        `<div class="bt-bars">${bar('전략', d.strat.mdd, mx, 'g')}${bar('보유', d.hold.mdd, mx, 'r')}</div>` +
        dv + alt +
        `<div class="bt-note">사고판 ${d.trades}번 · 시장에 있던 날 ${d.inMarketPct}% · 총 ${d.strat.mult}배 (보유 ${d.hold.mult}배)</div></div>`;
    }).join('');
  };
  box.querySelectorAll('.bt-tabs button').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.p) per = b.dataset.p; else basis = b.dataset.b;
    b.parentNode.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
    draw();
  }));
  fetch('/api/bt240').then((r) => r.json()).then((j) => {
    data = j;
    box.querySelector('.bt-rule').textContent = '규칙: ' + j.rule + '. 비교 대상은 같은 기간 그냥 보유(수수료 없음). "가격만"은 배당이 빠진 숫자예요. "배당 포함"은 S&P 500은 실러 월별 자료로 어림 계산했고, 나스닥은 배당을 연 1%로 일정하게 둔 어림이고, 코스피는 KRX 월별 배당수익률로 어림 계산했어요(1996년 이전은 자료가 없어 배당을 연 1%로 둔 어림이에요). 과거 숫자라 앞날을 보장하지 않아요.';
    draw();
  }).catch(() => { body.textContent = '백테스트를 못 불러왔어요'; });
}

// 역대 큰 하락 표: 닷컴버블·금융위기·코로나·2022 금리인상 때 지수별로 얼마나 빠졌고(전고점→저점 종가) 저점에서 전고점을 되찾기까지 몇 개월 걸렸는지. /api/crisis
function buildCrisisCard(sec) {
  const box = document.createElement('div');
  box.className = 'crisis-card';
  box.innerHTML =
    '<button type="button" class="crisis-btn" aria-expanded="false">역대 큰 하락, 얼마나 빠지고 언제 회복했나 ▾</button>' +
    '<div class="crisis-body" hidden><div class="signal-loading">불러오는 중…</div></div>';
  sec.appendChild(box);
  const btn = box.querySelector('.crisis-btn');
  const body = box.querySelector('.crisis-body');
  let loaded = false;
  const fmtM = (m) => (m == null ? '아직' : m >= 24 ? `${(m / 12).toFixed(1).replace(/\.0$/, '')}년` : `${m}개월`);
  const load = () => {
    loaded = true;
    fetch('/api/crisis').then((r) => r.json()).then((j) => {
      const idx = (j.indices || []).filter((i) => i.key !== 'sp500');
      let h = '<div class="crisis-sub">S&amp;P 500 · 큰 하락과 회복 (1969년~)</div><table class="crisis-table crisis-long"><thead><tr><th>시기</th><th>하락</th><th>저점까지</th><th>회복까지</th></tr></thead><tbody>';
      for (const e of j.sp500Long || []) {
        h += `<tr><th>${e.name}${e.tag ? `<em class="crisis-tag">${e.tag}</em>` : ''}</th><td><b class="down">${e.dropPct.toFixed(0)}%</b></td><td>${fmtM(e.monthsToLow)}</td><td>${fmtM(e.monthsToRecover)}</td></tr>`;
      }
      h += '</tbody></table><div class="crisis-sub">한국·나스닥 · 최근 4번</div><table class="crisis-table"><thead><tr><th></th>' + idx.map((i) => `<th>${i.name}</th>`).join('') + '</tr></thead><tbody>';
      for (const c of j.crises || []) {
        h += `<tr><th>${c.name}</th>`;
        for (const i of idx) {
          const it = (i.items || []).find((x) => x.id === c.id);
          h += !it || it.error ? '<td>—</td>' :
            `<td><b class="down">${it.dropPct.toFixed(0)}%</b><small>저점 ${fmtM(it.monthsToLow)}<br>회복 ${fmtM(it.monthsToRecover)}</small></td>`;
        }
        h += '</tr>';
      }
      h += '</tbody></table><p class="crisis-note">하락은 전고점 종가에서 저점 종가까지 빠진 %예요. <b>저점</b>은 전고점에서 저점까지 걸린 기간, <b>회복</b>은 저점에서 전고점을 다시 넘기까지 걸린 기간이에요. 가격지수 기준이라 배당은 빠져 있어요. 과거 자료이고 미래를 보장하지 않아요.</p>';
      body.innerHTML = h;
    }).catch(() => { body.innerHTML = '<div class="signal-loading">표를 못 불러왔어요</div>'; });
  };
  btn.addEventListener('click', () => {
    const open = body.hidden;
    body.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    btn.textContent = open ? '역대 큰 하락 표 닫기 ▴' : '역대 큰 하락, 얼마나 빠지고 언제 회복했나 ▾';
    if (open && !loaded) load();
  });
}

function buildSections() {
  const root = document.getElementById('sections');
  root.innerHTML = '';

  for (const section of SECTIONS) {
    const sec = document.createElement('section');
    sec.className = 'market-section';
    sec.dataset.section = section.id;
    sec.hidden = section.id !== state.tab; // 활성 탭만 표시

    const head = document.createElement('div');
    head.className = 'section-head';
    head.innerHTML = `<h2>${section.title}</h2>`;
    // 지수 섹션에만 지수/선물 토글을 붙인다.
    if (section.toggle) {
      const toggle = document.createElement('div');
      toggle.className = 'toggle';
      toggle.id = 'modeToggle';
      toggle.setAttribute('role', 'group');
      toggle.setAttribute('aria-label', '지수/선물 자동전환 모드');
      toggle.innerHTML =
        '<button data-mode="auto" class="active">자동</button>' +
        '<button data-mode="spot">지수 고정</button>' +
        '<button data-mode="fut">선물 고정</button>';
      head.appendChild(toggle);
    }
    sec.appendChild(head);
    root.appendChild(sec);
    if (section.id === 'indices') { buildSignalStrip(sec); buildBt240Card(sec); buildCrisisCard(sec); } // 시장 신호등(240일선) + 역대 큰 하락 표

    if (section.custom === 'feargreed') {
      buildFearGreedPanel(sec);
      continue;
    }
    if (section.custom === 'lazy') {
      buildLazyPanel(sec);
      continue;
    }
    if (section.custom === 'coin') {
      buildCoinPanel(sec);
      continue;
    }
    if (section.custom === 'alloc') {
      ALLOC_KR.buildPanel(sec);
      continue;
    }
    if (section.custom === 'allocus') {
      ALLOC_US.buildPanel(sec);
      continue;
    }
    if (section.custom === 'rbal' || section.custom === 'rbalus') {
      (section.custom === 'rbal' ? RB_KR : RB_US).build(sec);
      continue;
    }
    if (section.custom === 'staticalloc') {
      buildStaticPanel(sec);
      continue;
    }
    if (section.custom === 'dynalloc') {
      buildDynPanel(sec);
      continue;
    }
    if (section.custom === 'charts') {
      buildChartsPanel(sec);
      continue;
    }
    if (section.custom === 'stocks') {
      buildStocksPanel(sec);
      continue;
    }
    if (section.custom === 'credit') {
      const fr = document.createElement('iframe');
      fr.className = 'charts-frame';
      fr.title = '신용 지표';
      fr.src = '/credit/';
      sec.appendChild(fr);
      continue;
    }
    if (section.custom === 'macro') {
      const fr = document.createElement('iframe');
      fr.className = 'charts-frame';
      fr.title = '경제지표';
      fr.src = '/macro/';
      sec.appendChild(fr);
      continue;
    }
    if (section.custom === 'morning') {
      // 위쪽에 '오늘 시황 / 보고서(초안·정리본)' 하위 탭. 보고서는 구글 드라이브의 최근 2일치 PDF 를 서버가 받아 보여 준다.
      const todoCard = buildTodoCard();
      sec.appendChild(todoCard);
      const bar = document.createElement('div');
      bar.className = 'charts-subbar';
      bar.innerHTML = '<button type="button" class="active" data-m="today">오늘 시황</button><button type="button" data-m="draft">초안</button><button type="button" data-m="final">정리본</button><button type="button" data-m="cards">카드뉴스</button><button type="button" data-m="xc">X 코멘트</button>';
      sec.appendChild(bar);
      const fr = document.createElement('iframe');
      fr.className = 'charts-frame';
      fr.title = '시황';
      fr.src = '/morning/';
      sec.appendChild(fr);
      const box = document.createElement('div');
      box.className = 'mr-box';
      box.hidden = true;
      box.innerHTML = '<div class="mr-days"></div><div class="mr-note"></div><div class="mr-frame mr-pages" hidden></div>';
      sec.appendChild(box);
      const cbox = document.createElement('div');
      cbox.className = 'mr-box mc-box';
      cbox.hidden = true;
      sec.appendChild(cbox);
      const xbox = document.createElement('div');
      xbox.className = 'mr-box xc-box';
      xbox.hidden = true;
      xbox.innerHTML = '<div class="mr-days"></div><div class="mr-note">불러오는 중…</div><iframe class="charts-frame" title="X 코멘트" hidden></iframe>';
      sec.appendChild(xbox);
      let xcDone = false;
      const xcShow = () => {
        if (xcDone) return;
        const dd = xbox.querySelector('.mr-days'), nt = xbox.querySelector('.mr-note'), xf = xbox.querySelector('iframe');
        fetch('/api/xcomments', { cache: 'no-store' }).then((r) => r.json()).then((j) => {
          const it = j.items || [];
          if (j.error) { nt.textContent = 'X 코멘트를 못 불러왔어요. 잠시 뒤 다시 눌러 보세요.'; return; }
          xcDone = true;
          if (!it.length) { nt.textContent = '아직 올라온 X 코멘트가 없어요.'; return; }
          const byD = {}; it.forEach((x, i) => { byD[x.date] = i; });
          let calMon = it[0].date.slice(0, 7);
          const calEl = document.createElement('div'); calEl.className = 'xc-cal'; calEl.hidden = true;
          let curI = 0;
          const open = (i) => {
            curI = i;
            dd.querySelectorAll('.mr-day').forEach((b) => b.classList.toggle('on', Number(b.dataset.i) === i));
            nt.textContent = it[i].date + (i === 0 ? ' (최신)' : '');
            xf.hidden = false; xf.src = it[i].src;
            calEl.querySelectorAll('.xc-d').forEach((b) => b.classList.toggle('on', Number(b.dataset.i) === i));
          };
          const drawCal = () => {
            const [y, m] = calMon.split('-').map(Number);
            const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(), last = new Date(Date.UTC(y, m, 0)).getUTCDate();
            let h = `<div class="xc-head"><button type="button" class="xc-nav" data-d="-1">◀</button><b>${y}년 ${m}월</b><button type="button" class="xc-nav" data-d="1">▶</button></div><div class="xc-grid">` + '일월화수목금토'.split('').map((w) => `<span class="xc-w">${w}</span>`).join('');
            for (let k = 0; k < first; k++) h += '<span></span>';
            for (let d = 1; d <= last; d++) {
              const key = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
              h += key in byD ? `<button type="button" class="xc-d" data-i="${byD[key]}">${d}</button>` : `<span class="xc-n">${d}</span>`;
            }
            calEl.innerHTML = h + '</div>';
            calEl.querySelectorAll('.xc-nav').forEach((b) => b.addEventListener('click', () => { const t = new Date(Date.UTC(y, m - 1 + Number(b.dataset.d), 1)); calMon = t.toISOString().slice(0, 7); drawCal(); }));
            calEl.querySelectorAll('.xc-d').forEach((b) => b.addEventListener('click', () => open(Number(b.dataset.i))));
            calEl.querySelectorAll('.xc-d').forEach((b) => b.classList.toggle('on', Number(b.dataset.i) === curI));
          };
          // 최근 7개 날짜만 버튼으로 두고, 그보다 지난 날짜는 달력 버튼으로 고른다
          dd.innerHTML = it.slice(0, 7).map((x, i) => `<button type="button" class="mr-day" data-i="${i}">${Number(x.date.slice(5, 7))}월 ${Number(x.date.slice(8, 10))}일</button>`).join('') + (it.length > 7 ? '<button type="button" class="mr-day xc-calbtn">📅 달력</button>' : '');
          dd.querySelectorAll('.mr-day[data-i]').forEach((b) => b.addEventListener('click', () => open(Number(b.dataset.i))));
          const cb = dd.querySelector('.xc-calbtn');
          if (cb) { dd.after(calEl); cb.addEventListener('click', () => { calEl.hidden = !calEl.hidden; if (!calEl.hidden) drawCal(); }); }
          open(0); // 열면 가장 최신 날짜가 먼저 보인다
        }).catch(() => { nt.textContent = 'X 코멘트를 못 불러왔어요. 잠시 뒤 다시 눌러 보세요.'; });
      };
      let mcDone = false;
      const mcShow = async () => {
        cbox.innerHTML = '<div class="mr-note">불러오는 중…</div>';
        let j;
        try { const r = await fetch('/api/morning-cards', { credentials: 'same-origin' }); j = await r.json(); } catch (_) { cbox.innerHTML = '<div class="mr-note">연결이 안 됐어요. 다시 눌러 보세요.</div>'; return; }
        if (j.locked) {
          cbox.innerHTML = '<div class="mr-note"><div class="mr-lock">🔒 질문: <b>엄마 생일은?</b><br><input type="password" class="mr-pin" inputmode="text" autocomplete="current-password" placeholder="답(비밀번호)"><button type="button" class="mr-go">확인</button><div class="mr-err"></div></div></div>';
          const go = async () => {
            const pin = cbox.querySelector('.mr-pin').value, err = cbox.querySelector('.mr-err');
            if (!pin) return;
            err.textContent = '확인 중…';
            try {
              const r = await fetch('/api/morning-reports/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin }) });
              if (r.ok) { mcShow(); return; }
              err.textContent = r.status === 429 ? '너무 많이 틀렸어요. 10분 뒤에 다시 해 보세요.' : '비밀번호가 달라요.';
            } catch (_) { err.textContent = '연결이 안 됐어요. 다시 해 보세요.'; }
          };
          cbox.querySelector('.mr-go').addEventListener('click', go);
          cbox.querySelector('.mr-pin').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
          return;
        }
        if (!j.configured) { cbox.innerHTML = '<div class="mr-note">연결이 아직 안 됐어요. (서버에 구글 열쇠가 필요해요)</div>'; return; }
        if (j.error) { cbox.innerHTML = '<div class="mr-note">카드뉴스를 못 불러왔어요. 잠시 뒤 다시 해 보세요.</div>'; return; }
        if (!j.items.length) { cbox.innerHTML = '<div class="mr-note">올라온 카드뉴스가 아직 없어요.</div>'; return; }
        cbox.innerHTML = '<div class="mr-note">' + Number(j.date.slice(5, 7)) + '월 ' + Number(j.date.slice(8, 10)) + '일 카드뉴스 (최신 하루치만 보여 줘요)</div><div class="mc-list">' + j.items.map((x) => '<img class="mc-img" loading="lazy" alt="' + x.name.replace(/[<>"&]/g, '') + '" src="/api/morning-cards/file?id=' + encodeURIComponent(x.id) + '">').join('') + '</div>';
        cbox.oncontextmenu = (e) => e.preventDefault(); cbox.ondragstart = (e) => e.preventDefault();
        mcDone = true;
      };
      let mrData = null, mrKind = 'draft', mrDay = null;
      // PDF를 그림(canvas)으로 그려 보여 준다: 폰에서도 모든 쪽이 보이고, 저장·인쇄 버튼이 없다.
      let mrLib = null, mrTok = 0;
      const mrRender = async (el, url) => {
        if (el.dataset.url === url) return;
        el.dataset.url = url; const tok = ++mrTok;
        el.innerHTML = '<div class="mr-load">보고서 불러오는 중…</div>';
        el.oncontextmenu = (e) => e.preventDefault(); el.ondragstart = (e) => e.preventDefault();
        try {
          if (!mrLib) { mrLib = await import('/vendor/pdfjs/pdf.min.mjs'); mrLib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs'; }
          const r = await fetch(url, { credentials: 'same-origin' });
          if (!r.ok) throw new Error('http ' + r.status);
          const doc = await mrLib.getDocument({ data: new Uint8Array(await r.arrayBuffer()) }).promise;
          if (tok !== mrTok) return;
          el.innerHTML = '';
          const dpr = Math.min(window.devicePixelRatio || 1, 2), w = el.clientWidth || 360;
          for (let i = 1; i <= doc.numPages; i++) {
            const pg = await doc.getPage(i);
            if (tok !== mrTok) return;
            const base = pg.getViewport({ scale: 1 }), sc = (w / base.width) * dpr, vp = pg.getViewport({ scale: sc });
            const cv = document.createElement('canvas'); cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
            el.appendChild(cv);
            await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
          }
        } catch (e) { if (tok === mrTok) { el.dataset.url = ''; el.innerHTML = '<div class="mr-load">보고서를 못 그렸어요. 다른 날짜를 눌렀다가 다시 눌러 보세요.</div>'; } }
      };
      const mrShow = () => {
        const days = box.querySelector('.mr-days'), note = box.querySelector('.mr-note'), pf = box.querySelector('.mr-frame');
        if (!mrData) { note.textContent = '불러오는 중…'; return; }
        if (mrData.locked) {
          pf.hidden = true; days.innerHTML = '';
          note.innerHTML = '<div class="mr-lock">🔒 질문: <b>엄마 생일은?</b><br><input type="password" class="mr-pin" inputmode="text" autocomplete="current-password" placeholder="답(비밀번호)"><button type="button" class="mr-go">확인</button><div class="mr-err"></div></div>';
          const go = async () => {
            const pin = note.querySelector('.mr-pin').value, err = note.querySelector('.mr-err');
            if (!pin) return;
            err.textContent = '확인 중…';
            try {
              const r = await fetch('/api/morning-reports/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin }) });
              if (r.ok) { mrData = null; mrShow(); const j = await (await fetch('/api/morning-reports')).json(); mrData = j; mrShow(); return; }
              err.textContent = r.status === 429 ? '너무 많이 틀렸어요. 10분 뒤에 다시 해 보세요.' : '비밀번호가 달라요.';
            } catch (_) { err.textContent = '연결이 안 됐어요. 다시 해 보세요.'; }
          };
          note.querySelector('.mr-go').addEventListener('click', go);
          note.querySelector('.mr-pin').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
          return;
        }
        if (!mrData.configured) { note.textContent = '보고서 연결이 아직 안 됐어요. (서버에 구글 열쇠가 필요해요)'; pf.hidden = true; days.innerHTML = ''; return; }
        if (mrData.error) { note.textContent = '보고서를 못 불러왔어요. 잠시 뒤 다시 해 보세요.'; pf.hidden = true; days.innerHTML = ''; return; }
        const mine = mrData.items.filter((x) => x.kind === mrKind);
        const ds = [...new Set(mrData.items.map((x) => x.date))].sort().reverse();
        if (!ds.length) { note.textContent = '최근 2일 안에 올라온 보고서가 없어요.'; pf.hidden = true; days.innerHTML = ''; return; }
        if (!mrDay || !ds.includes(mrDay)) mrDay = ds[0];
        days.innerHTML = ds.map((d) => `<button type="button" class="mr-day${d === mrDay ? ' on' : ''}" data-d="${d}">${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일 아침시황</button>`).join('');
        days.querySelectorAll('.mr-day').forEach((b) => b.addEventListener('click', () => { mrDay = b.dataset.d; mrShow(); }));
        const it = mine.find((x) => x.date === mrDay);
        if (!it) {
          const other = mrKind === 'final' ? 'draft' : 'final', otherName = other === 'draft' ? '초안' : '정리본', myName = mrKind === 'draft' ? '초안' : '정리본';
          pf.hidden = true; pf.dataset.url = ''; mrTok++;
          const has = mrData.items.some((x) => x.kind === other && x.date === mrDay);
          note.innerHTML = '이 날은 ' + myName + '이 아직 없어요.' + (has ? ' <button type="button" class="mr-go mr-other">' + otherName + ' 보기</button>' : '');
          const ob = note.querySelector('.mr-other');
          if (ob) ob.addEventListener('click', () => bar.querySelector('button[data-m="' + other + '"]').click());
          return;
        }
        const url = '/api/morning-reports/file?id=' + encodeURIComponent(it.id);
        note.textContent = '최근 2일치만 보여 줘요';
        mrRender(pf, url);
        pf.hidden = false;
      };
      bar.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
        bar.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
        const m = b.dataset.m;
        fr.hidden = m !== 'today';
        todoCard.hidden = m !== 'today';
        box.hidden = m === 'today' || m === 'cards' || m === 'xc';
        cbox.hidden = m !== 'cards';
        xbox.hidden = m !== 'xc';
        if (m === 'xc') { xcShow(); return; }
        if (m === 'cards') { if (!mcDone) mcShow(); return; }
        if (m === 'today') return;
        mrKind = m; mrShow();
        if (!mrData) fetch('/api/morning-reports').then((r) => r.json()).then((j) => { mrData = j; mrShow(); }).catch(() => { mrData = { configured: true, error: 'x', items: [] }; mrShow(); });
      }));
      continue;
    }
    if (section.custom === 'reports') {
      const box = document.createElement('div');
      box.className = 'rep-box';
      box.innerHTML = '<div class="rep-list">불러오는 중…</div><div class="rep-tg" hidden><button type="button" data-v="card">카드뉴스</button><button type="button" data-v="orig">원본 보고서</button></div><iframe class="charts-frame rep-frame" title="보고서" hidden></iframe>';
      sec.appendChild(box);
      // 정적 목록(/reports/index.json) + 드라이브 '조사 보고서' 폴더 자동 목록을 합친다. 드라이브가 안 되면 정적 목록만 보인다.
      Promise.all([
        fetch('/reports/index.json', { cache: 'no-store' }).then((r) => r.json()),
        fetch('/api/reports-drive', { cache: 'no-store' }).then((r) => r.json()).then((j) => j.items || []).catch(() => []),
      ]).then(([stat, drv]) => {
        const list = stat.concat(drv);
        // 이름에 '카드뉴스'가 들어간 드라이브 파일은 따로 두지 않고, 이름이 가장 비슷한 원본 보고서에 붙인다(원본/카드뉴스 전환 버튼).
        const norm = (t) => t.replace(/카드뉴스|보고서|\d{8}/g, '').replace(/[^0-9A-Za-z가-힣]/g, '').toLowerCase();
        for (let i = list.length - 1; i >= 0; i--) {
          const c = list[i];
          if (c.src || !c.card) continue;
          const k = norm(c.title);
          if (k.length < 4) continue;
          let best = null;
          for (const o of list) { if (o === c || !o.src || o.card) continue; const nt = norm(o.title); if (nt.includes(k) && (!best || nt.length < norm(best.title).length)) best = o; }
          if (best) { best.card = c.card; list.splice(i, 1); }
        }
        const L = box.querySelector('.rep-list'), fr = box.querySelector('.rep-frame'), tg = box.querySelector('.rep-tg');
        list.sort((x, y) => (x.date < y.date ? 1 : -1));
        L.innerHTML = list.length ? list.map((x, i) => `<button type="button" class="rep-item" data-i="${i}">${x.card ? '<span class="rep-badge">카드뉴스</span>' : ''}<small>${x.date}</small><b>${x.title.replace(/</g, '&lt;')}</b></button>`).join('') : '아직 보고서가 없어요.';
        // 탭을 열면 제목 목록만 보이고, 제목을 눌러야 그 보고서가 열린다(열린 제목을 다시 누르면 닫힘). 카드뉴스가 있으면 카드뉴스 먼저, 버튼으로 원본 전환.
        let cur = -1;
        const show = (v) => {
          const x = list[cur];
          fr.src = v === 'card' ? x.card : (x.src || x.card);
          tg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
        };
        const open = (i) => {
          if (i === cur) { cur = -1; fr.hidden = true; tg.hidden = true; fr.removeAttribute('src'); } else {
            cur = i; fr.hidden = false;
            const x = list[i];
            tg.hidden = !(x.card && x.src);
            show(x.card ? 'card' : 'orig');
          }
          L.querySelectorAll('.rep-item').forEach((b) => b.classList.toggle('on', Number(b.dataset.i) === cur));
          if (cur >= 0) (tg.hidden ? fr : tg).scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        };
        tg.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { if (cur >= 0) show(b.dataset.v); }));
        L.querySelectorAll('.rep-item').forEach((b) => b.addEventListener('click', () => open(Number(b.dataset.i))));
      }).catch(() => { box.querySelector('.rep-list').textContent = '보고서 목록을 못 불러왔어요.'; });
      continue;
    }
    if (section.custom === 'corr') {
      const fr = document.createElement('iframe');
      fr.className = 'charts-frame';
      fr.title = '상관관계표';
      fr.src = '/corr/';
      sec.appendChild(fr);
      continue;
    }
    if (section.custom === 'season') {
      const fr = document.createElement('iframe');
      fr.className = 'charts-frame';
      fr.title = '계절성 달력';
      fr.src = '/season/';
      sec.appendChild(fr);
      continue;
    }
    if (section.custom === 'sector') {
      const fr = document.createElement('iframe');
      fr.className = 'charts-frame';
      fr.title = '섹터 강도';
      fr.src = '/sector/';
      sec.appendChild(fr);
      continue;
    }
    if (section.custom === 'similar') {
      const fr = document.createElement('iframe');
      fr.className = 'charts-frame';
      fr.title = '닮은 과거 찾기';
      fr.src = '/similar/';
      sec.appendChild(fr);
      continue;
    }
    if (section.custom === 'retire') {
      const fr = document.createElement('iframe');
      fr.className = 'charts-frame';
      fr.title = '은퇴 계산기';
      fr.src = '/retire/';
      sec.appendChild(fr);
      continue;
    }
    if (section.custom === 'linkout') {
      buildLinkoutPanel(sec, section);
      continue;
    }

    const grid = document.createElement('div');
    grid.className = 'grid';
    sec.appendChild(grid);

    // 채권 탭: 2년물 카드는 메인 그리드가 아니라 수익률 곡선 그래프와 나란히 놓는다.
    const sideKey = section.bondYieldCurve ? 'us2y' : null;
    for (const item of section.items) {
      if (item.key === sideKey) continue;
      if (item.type === 'premium') buildPremiumCard(grid, item);
      else buildCandleCard(grid, item);
    }
    if (sideKey) {
      const row = document.createElement('div');
      row.className = 'bond-yield-row';
      sec.appendChild(row);
      const sideItem = section.items.find((it) => it.key === sideKey);
      if (sideItem) buildCandleCard(row, sideItem);
      buildYieldCurvePanel(row);
    }

    // 카드들 아래에 이 섹션 주제의 "관련 뉴스" 블록을 붙인다.
    if (false && section.newsCategory) { // 뉴스 블록은 만들지 않음
      buildSectionNewsBlock(sec, section.newsCategory);
    }
  }
}

// 국채/환율/지수/원자재 카드. 미니 차트 대신 가격·등락을 크게 보여주고
// 클릭하면 트레이딩뷰(또는 지정된 externalUrl)로 새 탭 연결.
function buildCandleCard(grid, item) {
  const el = document.createElement('section');
  el.className = 'card card-nochart';
  el.innerHTML = `
    <div class="card-head">
      <div>
        <div class="card-name">${item.name}</div>
        <div class="card-sub" data-ref="sub"></div>
      </div>
      <div class="badges">
        <span class="auto-badge" data-ref="autobadge" hidden></span>
        <span class="source-badge" data-ref="source" hidden></span>
      </div>
    </div>
    <div class="price-row-lg">
      <div class="price price-lg" data-ref="price">—</div>
      <div class="change change-lg" data-ref="change"></div>
    </div>
    <div class="card-status-row">
      <span class="freshness" data-ref="fresh"><span class="dot"></span><span data-ref="freshtext">연결 중…</span></span>
      <span class="updated-text" data-ref="updated"></span>
    </div>
    <div class="card-hint">${item.externalUrl ? '클릭하면 트레이딩뷰에서 자세히 보기 ↗' : '클릭하면 Yahoo Finance에서 자세히 보기 ↗'}</div>
  `;
  grid.appendChild(el);
  const refs = collectRefs(el);

  // 클릭 → item.externalUrl(트레이딩뷰 등)이 있으면 그 페이지로, 없으면 현재 표시 중인 심볼의 Yahoo Finance 페이지로
  el.addEventListener('click', () => {
    if (item.externalUrl) {
      window.open(item.externalUrl, '_blank', 'noopener');
      return;
    }
    const sym = cards[item.key].displaySymbol;
    window.open(`https://finance.yahoo.com/quote/${encodeURIComponent(sym)}`, '_blank', 'noopener');
  });

  cards[item.key] = {
    item, el, refs,
    displaySymbol: legConf(item, 'spot').symbol, // 클릭 링크용 (갱신 시 갱신됨)
  };
}

// 프리미엄 카드 (큰 % + 핵심 수치 + 인메모리 추이 라인)
function buildPremiumCard(grid, item) {
  const el = document.createElement('section');
  el.className = 'card premium';
  const hint =
    item.kind === 'kimchi'
      ? '클릭하면 업비트 BTC 시세 보기 ↗'
      : '클릭하면 네이버 금 시세 보기 ↗';
  el.innerHTML = `
    <div class="card-head">
      <div>
        <div class="card-name">${item.name}</div>
        <div class="card-sub" data-ref="sub"></div>
      </div>
      <span class="freshness" data-ref="fresh"><span class="dot"></span><span data-ref="freshtext">연결 중…</span></span>
    </div>
    <div class="price-row">
      <div class="price" data-ref="price">—</div>
    </div>
    <div class="premium-figures" data-ref="figures"></div>
    <div class="chart" data-ref="chart"></div>
    <div class="card-hint">${hint}</div>
    <div class="card-foot">
      <span data-ref="range"></span>
      <span data-ref="updated"></span>
    </div>
  `;
  grid.appendChild(el);
  const refs = collectRefs(el);

  el.addEventListener('click', (e) => {
    if (e.target.closest('.chart')) return;
    window.open(item.link, '_blank', 'noopener');
  });

  const chart = makeChart(refs.chart);
  const series = chart.addLineSeries({
    color: '#2ebd85',
    lineWidth: 2,
    priceLineVisible: false,
    lastValueVisible: false,
  });

  cards[item.key] = { item, el, chart, series, refs, trend: [] };
}

// ---- 공포탐욕지수(CNN Fear & Greed) 전용 패널 -------------------------------
const FEARGREED_REFRESH_MS = 60000; // 1분 간격 (다른 카드보다 느긋하게)
const fg = { refs: {}, chart: null, series: null }; // 패널 상태(참조) 보관

// 점수(0~100) → 색상 / 한국어 등급. 5구간 색상표는 게이지·배지 공통 사용.
function fgColor(score) {
  if (score == null) return '#8ba396';
  if (score < 25) return '#8b1a1a'; // 진한 빨강 - 극단적 공포
  if (score < 45) return '#f6465c'; // 빨강 - 공포
  if (score < 55) return '#f0b429'; // 노랑/회색 - 중립
  if (score < 75) return '#2ebd85'; // 초록 - 탐욕
  return '#1f8f5f'; // 진한 초록 - 극단적 탐욕
}
function fgLabel(score) {
  if (score == null) return '—';
  if (score < 25) return '극단적 공포';
  if (score < 45) return '공포';
  if (score < 55) return '중립';
  if (score < 75) return '탐욕';
  return '극단적 탐욕';
}
const FG_RATING_KO = {
  'extreme fear': '극단적 공포',
  fear: '공포',
  neutral: '중립',
  greed: '탐욕',
  'extreme greed': '극단적 탐욕',
};
function fgRatingKo(r) {
  return FG_RATING_KO[String(r || '').toLowerCase()] || r || '—';
}

// 반원형 게이지의 점수 → 각도(도, 0=오른쪽·180=왼쪽 기준 표준 수학각) 변환
function fgTheta(score) {
  const s = Math.max(0, Math.min(100, score == null ? 50 : score));
  return 180 * (1 - s / 100);
}
function fgPoint(cx, cy, r, thetaDeg) {
  const rad = (thetaDeg * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy - r * Math.sin(rad) };
}
function fgArcPath(cx, cy, r, thetaStart, thetaEnd) {
  const p1 = fgPoint(cx, cy, r, thetaStart);
  const p2 = fgPoint(cx, cy, r, thetaEnd);
  return `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${r} ${r} 0 0 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
}

function buildFearGreedPanel(sec) {
  const GCX = 150, GCY = 150, GR = 110; // 게이지 중심/반지름
  const bands = [
    [0, 25, '#8b1a1a'],
    [25, 45, '#f6465c'],
    [45, 55, '#f0b429'],
    [55, 75, '#2ebd85'],
    [75, 100, '#1f8f5f'],
  ];
  const arcPaths = bands
    .map(
      ([a, b, color]) =>
        `<path d="${fgArcPath(GCX, GCY, GR, fgTheta(a), fgTheta(b))}" stroke="${color}" stroke-width="26" fill="none" stroke-linecap="butt" />`
    )
    .join('');

  const wrap = document.createElement('div');
  wrap.className = 'fg-panel';
  wrap.innerHTML = `
    <div class="fg-error" data-ref="fgError" hidden>⚠️ 일시적으로 데이터를 가져올 수 없음 (CNN 비공식 데이터 소스)</div>

    <div class="fg-featured-grid">
      <div class="card fg-gauge-card" data-ref="fgGaugeCard">
        <div class="fg-gauge-wrap">
          <svg viewBox="0 0 300 165" class="fg-gauge-svg">
            ${arcPaths}
            <line data-ref="fgNeedle" x1="${GCX}" y1="${GCY}" x2="${GCX}" y2="${GCY - 90}"
              stroke="#e6efe9" stroke-width="4" stroke-linecap="round" />
            <circle cx="${GCX}" cy="${GCY}" r="7" fill="#e6efe9" />
          </svg>
          <div class="fg-gauge-score" data-ref="fgScore">--</div>
          <div class="fg-gauge-rating" data-ref="fgRating">불러오는 중…</div>
        </div>
        <div class="card-foot">
          <span data-ref="fgUpdated"></span>
          <span class="fg-source">출처: CNN Business (비공식 데이터, 참고용)</span>
        </div>
        <div class="card-hint">클릭하면 1년 차트 보기 ▾</div>
      </div>

      <div class="card fg-featured" data-ref="fgVixCard">
        <div class="card-name">시장 변동성 (VIX)</div>
        <div class="fg-featured-value" data-ref="fgVixValue">--</div>
        <div class="fg-featured-badge" data-ref="fgVixBadge">--</div>
        <div class="fg-featured-sub" data-ref="fgVixSub"></div>
        <div class="card-hint">클릭하면 1년 차트 보기 ▾</div>
      </div>
      <div class="card fg-featured" data-ref="fgPutCallCard">
        <div class="card-name">풋/콜 옵션 비율</div>
        <div class="fg-featured-value" data-ref="fgPutCallValue">--</div>
        <div class="fg-featured-badge" data-ref="fgPutCallBadge">--</div>
        <div class="fg-featured-sub" data-ref="fgPutCallSub"></div>
        <div class="card-hint">클릭하면 1년 차트 보기 ▾</div>
      </div>
      <div class="card fg-featured" data-ref="fgHiLoCard">
        <div class="card-name">NYSE 신고가 − 신저가</div>
        <div class="fg-featured-value" data-ref="fgHiLoValue">--</div>
        <div class="fg-featured-badge" data-ref="fgHiLoBadge">--</div>
        <div class="fg-featured-sub" data-ref="fgHiLoSub"></div>
        <div class="card-hint">클릭하면 1년 차트 보기 ▾</div>
      </div>
    </div>

    <div class="card fg-chart-card fg-detail" data-ref="fgDetail" hidden>
      <div class="card-name" data-ref="fgDetailName"></div>
      <div class="chart fg-history-chart" data-ref="fgDetailChart"></div>
      <div class="card-foot"><span data-ref="fgDetailNote"></span><a data-ref="fgDetailLink" target="_blank" rel="noopener" class="fg-source"></a></div>
    </div>

    <div class="fg-small-grid" data-ref="fgSmallGrid"></div>
  `;
  sec.appendChild(wrap);

  fg.refs = collectRefs(wrap);

  // 메인 게이지 카드는 클릭 연결 없음(정보 표시 전용).
  // VIX → 야후 파이낸스 ^VIX 페이지, 풋/콜 → 매크로마이크로 풋/콜 비율 차트 페이지로 연결.
  // VIX · 풋/콜 · 신고가−신저가 카드를 누르면 아래에 1년 추이 차트를 보여 준다(같은 카드를 다시 누르면 닫힘).
  fg.detailChart = makeChart(fg.refs.fgDetailChart);
  fg.detailChart.timeScale().applyOptions({ timeVisible: false });
  fg.detailSeries = [];
  const DETAILS = {
    fear: { card: 'fgGaugeCard', name: '공포탐욕지수 — 지난 1년', dec: 0, note: 'CNN 데이터 · 일별', link: ['https://edition.cnn.com/markets/fear-and-greed', 'CNN 페이지에서 보기 ↗'] },
    vix: { card: 'fgVixCard', name: '시장 변동성 VIX — 지난 1년 (주황선: 50일 평균)', dec: 2, note: 'CNN 데이터 · 일별', link: ['https://edition.cnn.com/markets/fear-and-greed', 'CNN 페이지에서 보기 ↗'] },
    putcall: { card: 'fgPutCallCard', name: '풋/콜 옵션 비율(5일 평균) — 지난 1년', dec: 3, note: 'CNN 데이터 · 일별', link: ['https://edition.cnn.com/markets/fear-and-greed', 'CNN 페이지에서 보기 ↗'] },
    hilo: { card: 'fgHiLoCard', name: 'NYSE 52주 신고가 − 신저가 순증 비율(%) — 지난 1년', dec: 2, note: 'CNN 데이터 · 일별', link: ['https://edition.cnn.com/markets/fear-and-greed', 'CNN 페이지에서 보기 ↗'] },
  };
  fg.openDetail = null;
  const showDetail = (key) => {
    const mark = () => Object.entries(DETAILS).forEach(([k, d]) => fg.refs[d.card].classList.toggle('fg-sel', fg.openDetail === k));
    if (fg.openDetail === key) { fg.openDetail = null; fg.refs.fgDetail.hidden = true; mark(); return; }
    const d = DETAILS[key], si = (fg.data && fg.data.subIndicators) || {};
    const main = key === 'fear' ? { history: (fg.data && fg.data.historical) || [] } : key === 'vix' ? si.vix : key === 'putcall' ? si.putCall : si.priceStrength;
    if (!main || !main.history || !main.history.length) { fg.refs.fgDetailName.textContent = d.name; fg.refs.fgDetailNote.textContent = '차트 자료를 아직 못 받았어요. 잠시 뒤 다시 눌러 보세요.'; fg.refs.fgDetail.hidden = false; fg.openDetail = key; return; }
    fg.openDetail = key;
    fg.detailSeries.forEach((s) => fg.detailChart.removeSeries(s)); fg.detailSeries = [];
    const dedupe = (arr) => { const m = new Map(); arr.forEach((p) => m.set(p.time, p)); return [...m.values()].sort((x, y) => x.time - y.time); };
    const fmt = { type: 'custom', minMove: 1 / Math.pow(10, d.dec), formatter: (v) => v.toFixed(d.dec) };
    const s1 = fg.detailChart.addLineSeries({ color: '#2ebd85', lineWidth: 2, priceLineVisible: false, lastValueVisible: true, priceFormat: fmt });
    s1.setData(dedupe(main.history)); fg.detailSeries.push(s1);
    if (key === 'vix' && si.vix50 && si.vix50.history) {
      const s2 = fg.detailChart.addLineSeries({ color: '#f59e0b', lineWidth: 2, priceLineVisible: false, lastValueVisible: false, priceFormat: fmt });
      s2.setData(dedupe(si.vix50.history)); fg.detailSeries.push(s2);
    }
    fg.refs.fgDetailName.textContent = d.name;
    fg.refs.fgDetailNote.textContent = d.note;
    fg.refs.fgDetailLink.textContent = d.link ? d.link[1] : ''; if (d.link) fg.refs.fgDetailLink.href = d.link[0]; else fg.refs.fgDetailLink.removeAttribute('href');
    fg.refs.fgDetail.hidden = false; mark();
    fg.detailChart.timeScale().fitContent();
  };
  fg.showDetail = showDetail;
  Object.entries(DETAILS).forEach(([k, d]) => { fg.refs[d.card].style.cursor = 'pointer'; fg.refs[d.card].addEventListener('click', () => showDetail(k)); });

  fg.chart = fg.detailChart; // 탭이 다시 보일 때 맞추기용
  // 창 크기가 바뀌면 그래프가 한쪽으로 쏠려 찌그러지니, 크기가 바뀔 때마다 전체가 보이게 다시 맞춘다.
  try { let rt = null; new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => { try { if (!fg.refs.fgDetail.hidden) fg.detailChart.timeScale().fitContent(); } catch (_) {} }, 120); }).observe(fg.refs.fgDetailChart); } catch (_) {}


  // 작은 하위 지표 5개 카드 틀을 미리 만들어 둔다.
  const smallDefs = [
    { key: 'momentum', name: '시장 모멘텀' },
    { key: 'priceStrength', name: '주식 가격 강도' },
    { key: 'priceBreadth', name: '주식 가격 폭' },
    { key: 'junkBond', name: '정크본드 수요' },
    { key: 'safeHaven', name: '안전자산 수요' },
  ];
  fg.refs.fgSmallGrid.innerHTML = smallDefs
    .map(
      (d) => `
      <div class="card fg-small" data-ref="fgSmall_${d.key}">
        <div class="card-name">${d.name}</div>
        <div class="fg-small-score" data-ref="fgSmallScore_${d.key}">--</div>
        <div class="fg-small-badge" data-ref="fgSmallBadge_${d.key}">--</div>
      </div>`
    )
    .join('');
  Object.assign(fg.refs, collectRefs(fg.refs.fgSmallGrid));
}

// 공포탐욕지수 + VIX 실시간 시세를 함께 갱신
async function updateFearGreed() {
  if (!fg.refs.fgScore) return; // 아직 패널이 안 만들어졌으면 skip

  try {
    const [fgRes, vixRes] = await Promise.all([
      fetch('/api/feargreed'),
      fetch('/api/chart?symbol=' + encodeURIComponent('^VIX') + '&range=1d&interval=5m'),
    ]);
    const fgData = await fgRes.json();
    fg.data = fgData;
    if (!fgRes.ok || fgData.available === false) {
      throw new Error(fgData.error || `HTTP ${fgRes.status}`);
    }

    fg.refs.fgError.hidden = true;

    // --- 메인 게이지 ---
    const score = fgData.main.score;
    fg.refs.fgScore.textContent = fmtNumber(score, 0);
    fg.refs.fgScore.style.color = fgColor(score);
    fg.refs.fgRating.textContent = fgLabel(score);
    fg.refs.fgRating.style.color = fgColor(score);
    const needleP = fgPoint(150, 150, 90, fgTheta(score));
    fg.refs.fgNeedle.setAttribute('x2', needleP.x.toFixed(2));
    fg.refs.fgNeedle.setAttribute('y2', needleP.y.toFixed(2));
    fg.refs.fgUpdated.textContent = `갱신 ${new Date().toLocaleTimeString('ko-KR')}`;

    // --- 과거 1년 추이 차트 ---
    // 처음 열 때는 공포탐욕 1년 차트를 보여 주고, 이미 열려 있으면 새 값으로 다시 그린다.
    if (fg.showDetail) { const k = fg.openDetail || 'fear'; fg.openDetail = null; fg.showDetail(k); }

    // --- 하위 지표: VIX 강조 카드 (CNN 등급 + 야후 실시간 실제 수치) ---
    const vix = fgData.subIndicators.vix;
    fg.refs.fgVixBadge.textContent = fgRatingKo(vix?.rating);
    fg.refs.fgVixBadge.style.background = fgColor(vix?.score) + '26';
    fg.refs.fgVixBadge.style.color = fgColor(vix?.score);
    try {
      const vixData = await vixRes.json();
      if (vixRes.ok && vixData.price != null) {
        fg.refs.fgVixValue.textContent = fmtNumber(vixData.price, 2);
        const age = vixData.marketTime ? nowSec() - vixData.marketTime : null;
        const freshWord = age == null ? '' : age <= LIVE_THRESHOLD_S ? '실시간' : '지연';
        fg.refs.fgVixSub.textContent =
          age != null ? `야후 ^VIX ${freshWord} · ${agoText(age)}` : '야후 ^VIX';
      } else {
        fg.refs.fgVixValue.textContent = vix?.lastValue != null ? fmtNumber(vix.lastValue, 2) : '—';
        fg.refs.fgVixSub.textContent = 'CNN 데이터 값 (야후 조회 실패)';
      }
    } catch {
      fg.refs.fgVixValue.textContent = vix?.lastValue != null ? fmtNumber(vix.lastValue, 2) : '—';
      fg.refs.fgVixSub.textContent = 'CNN 데이터 값 (야후 조회 실패)';
    }

    // --- 하위 지표: 풋/콜 옵션 비율 강조 카드 ---
    const putCall = fgData.subIndicators.putCall;
    fg.refs.fgPutCallValue.textContent = putCall?.lastValue != null ? fmtNumber(putCall.lastValue, 3) : '—';
    fg.refs.fgPutCallBadge.textContent = fgRatingKo(putCall?.rating);
    fg.refs.fgPutCallBadge.style.background = fgColor(putCall?.score) + '26';
    fg.refs.fgPutCallBadge.style.color = fgColor(putCall?.score);
    fg.refs.fgPutCallSub.textContent = `CNN 점수 ${fmtNumber(putCall?.score, 1)}`;

    // --- NYSE 52주 신고가 − 신저가 (CNN '주식 가격 강도' 지표의 실제 값, % 단위) ---
    const hl = fgData.subIndicators.priceStrength;
    fg.refs.fgHiLoValue.textContent = hl?.lastValue != null ? (hl.lastValue > 0 ? '+' : hl.lastValue < 0 ? '−' : '') + Math.abs(hl.lastValue).toFixed(2) + '%' : '—';
    fg.refs.fgHiLoBadge.textContent = fgRatingKo(hl?.rating);
    fg.refs.fgHiLoBadge.style.background = fgColor(hl?.score) + '26';
    fg.refs.fgHiLoBadge.style.color = fgColor(hl?.score);
    fg.refs.fgHiLoSub.textContent = `NYSE 52주 신고가−신저가 순증 비율 · CNN 점수 ${fmtNumber(hl?.score, 1)}`;

    // --- 나머지 5개 작은 하위 지표 카드 ---
    for (const key of ['momentum', 'priceStrength', 'priceBreadth', 'junkBond', 'safeHaven']) {
      const ind = fgData.subIndicators[key];
      const scoreEl = fg.refs['fgSmallScore_' + key];
      const badgeEl = fg.refs['fgSmallBadge_' + key];
      if (!scoreEl || !badgeEl) continue;
      scoreEl.textContent = fmtNumber(ind?.score, 1);
      scoreEl.style.color = fgColor(ind?.score);
      badgeEl.textContent = fgRatingKo(ind?.rating);
      badgeEl.style.background = fgColor(ind?.score) + '26';
      badgeEl.style.color = fgColor(ind?.score);
    }
  } catch (err) {
    console.error('[공포탐욕지수] 갱신 실패:', err);
    fg.refs.fgError.hidden = false;
    fg.refs.fgUpdated.textContent = String(err.message || err).slice(0, 40);
  }
}

// ---- 외부 앱 연결 전용 탭 (예: 이지인베스팅) --------------------------------
// 서드파티 SPA 는 iframe 안에서 정상 동작을 보장할 수 없어(프레임 차단 스크립트,
// 상대경로 깨짐 등) 데이터를 끌어오지 않고 새 탭으로 여는 링크 카드만 둔다.
function buildLinkoutPanel(sec, section) {
  const wrap = document.createElement('div');
  wrap.className = 'linkout-panel';
  wrap.innerHTML = `
    <div class="card linkout-card">
      <div class="linkout-icon">↗</div>
      <div class="linkout-title">${section.title}</div>
      <div class="linkout-desc">외부 웹앱으로 이동합니다 (새 탭에서 열림)</div>
      <button type="button" class="linkout-btn" data-ref="linkoutBtn">${section.title} 열기 ↗</button>
      <div class="linkout-url" data-ref="linkoutUrl"></div>
    </div>
  `;
  sec.appendChild(wrap);

  const refs = collectRefs(wrap);
  refs.linkoutUrl.textContent = section.externalUrl;
  const open = () => window.open(section.externalUrl, '_blank', 'noopener');
  refs.linkoutBtn.addEventListener('click', open);
  wrap.querySelector('.linkout-card').addEventListener('click', (e) => {
    if (e.target.closest('.linkout-btn')) return; // 버튼 클릭은 위에서 이미 처리(중복 방지)
    open();
  });
}

// ---- 채권 탭: 미국 국채 수익률 곡선 (2년물 카드 옆) -------------------------
// refs: 카드 안에 작게 들어간 뷰. modalRefs: 클릭 시 뜨는 확대 모달.
const yieldCurve = { refs: {}, modalRefs: {}, modalOverlay: null };

function buildYieldCurvePanel(container) {
  const panel = document.createElement('section');
  panel.className = 'yield-curve-panel';
  panel.innerHTML = `
    <div class="card-head">
      <div>
        <div class="card-name">미국 장단기 금리차 (10년 − 2년)</div>
        <div class="card-sub" data-ref="ycDate">불러오는 중…</div>
      </div>
    </div>
    <div class="yield-curve-chart-wrap" data-ref="ycChartWrap">
      <svg class="yield-curve-svg" viewBox="0 0 640 260" preserveAspectRatio="xMidYMid meet" data-ref="ycSvg"></svg>
      <div class="yc-tooltip" data-ref="ycTooltip" hidden></div>
    </div>
    <div class="yield-curve-spread" data-ref="ycSpread"></div>
    <div class="yield-curve-source">출처: FRED T10Y2Y (미국 재무부 일일 수익률 기준) · 최근 2년</div>
  `;
  container.appendChild(panel);
  yieldCurve.refs = collectRefs(panel);
  updateYieldCurve();
}

function buildYieldCurveModal() {
  const overlay = document.createElement('div');
  overlay.className = 'yc-modal-overlay';
  overlay.hidden = true;
  overlay.innerHTML = `
    <div class="yc-modal">
      <button type="button" class="yc-modal-close" data-ref="ycModalClose" aria-label="닫기">✕</button>
      <div class="card-name">미국 국채 수익률 곡선</div>
      <div class="card-sub" data-ref="ycModalDate"></div>
      <div class="yield-curve-chart-wrap yc-modal-chart-wrap" data-ref="ycModalChartWrap">
        <svg class="yield-curve-svg yc-modal-svg" viewBox="0 0 640 260" preserveAspectRatio="none" data-ref="ycModalSvg"></svg>
        <div class="yc-tooltip yc-modal-tooltip" data-ref="ycModalTooltip" hidden></div>
      </div>
      <div class="yield-curve-spread yc-modal-spread" data-ref="ycModalSpread"></div>
      <div class="yield-curve-source">출처: 미국 재무부(Treasury.gov) 공식 일일 수익률 곡선</div>
    </div>
  `;
  document.body.appendChild(overlay);
  yieldCurve.modalRefs = collectRefs(overlay);
  yieldCurve.modalOverlay = overlay;

  // 모달 바깥(오버레이 자체) 클릭 시 닫기 — 안쪽 .yc-modal 클릭은 버블링으로 여기까지 안 옴.
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeYieldCurveModal();
  });
  yieldCurve.modalRefs.ycModalClose.addEventListener('click', closeYieldCurveModal);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !overlay.hidden) closeYieldCurveModal();
  });
  attachYieldCurveTooltip(
    yieldCurve.modalRefs.ycModalSvg,
    yieldCurve.modalRefs.ycModalTooltip,
    yieldCurve.modalRefs.ycModalChartWrap
  );
}

function openYieldCurveModal() {
  if (!yieldCurve.modalOverlay) return;
  yieldCurve.modalOverlay.hidden = false;
}
function closeYieldCurveModal() {
  if (yieldCurve.modalOverlay) yieldCurve.modalOverlay.hidden = true;
}

// 그래프 위 점/선에 마우스를 올리거나(호버) 탭했을 때(모바일) 값을 보여주는 커스텀 툴팁.
// 네이티브 SVG <title> 은 모바일 탭에서 안정적으로 뜨지 않아 별도 div 로 직접 구현한다.
function attachYieldCurveTooltip(svgEl, tooltipEl, wrapEl) {
  const show = (target, evt) => {
    const tip = target.getAttribute('data-tip');
    if (!tip) return;
    tooltipEl.textContent = tip;
    tooltipEl.hidden = false;
    const wrapRect = wrapEl.getBoundingClientRect();
    const x = evt.clientX - wrapRect.left;
    const y = evt.clientY - wrapRect.top;
    tooltipEl.style.left = `${Math.min(Math.max(x + 12, 4), Math.max(wrapRect.width - 150, 4))}px`;
    tooltipEl.style.top = `${Math.max(y - 30, 4)}px`;
  };
  const hide = () => { tooltipEl.hidden = true; };

  svgEl.addEventListener('pointermove', (e) => {
    const target = e.target.closest('.yc-point, .yc-line');
    if (target) show(target, e); else hide();
  });
  svgEl.addEventListener('pointerleave', hide);
  svgEl.addEventListener('click', (e) => {
    const target = e.target.closest('.yc-point, .yc-line');
    if (target) show(target, e);
  });
}

// points: [{ key, label, value }, ...] (오늘자 만기별 수익률 하나만 그린다)
function buildYieldCurveSvg(maturities, points) {
  const width = 640;
  const height = 260;
  const padL = 38;
  const padR = 10;
  const padT = 12;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const values = points.map((p) => p.value).filter((v) => v != null);
  if (values.length === 0) return '';
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const minV = Math.floor((rawMin - 0.25) * 2) / 2;
  const maxV = Math.ceil((rawMax + 0.25) * 2) / 2;

  const xFor = (i) => padL + (i / (maturities.length - 1)) * plotW;
  const yFor = (v) => padT + plotH - ((v - minV) / (maxV - minV)) * plotH;

  let svg = '';

  const tickCount = 4;
  for (let i = 0; i <= tickCount; i++) {
    const v = minV + ((maxV - minV) * i) / tickCount;
    const y = yFor(v);
    svg += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${width - padR}" y2="${y.toFixed(1)}" class="yc-gridline" />`;
    svg += `<text x="${padL - 6}" y="${(y + 3).toFixed(1)}" class="yc-axis-label" text-anchor="end">${v.toFixed(1)}%</text>`;
  }

  maturities.forEach((m, i) => {
    const x = xFor(i);
    svg += `<text x="${x.toFixed(1)}" y="${height - padB + 16}" class="yc-axis-label" text-anchor="middle">${m.label}</text>`;
  });

  const linePts = [];
  points.forEach((p, i) => {
    if (p.value == null) return;
    linePts.push(`${xFor(i).toFixed(1)},${yFor(p.value).toFixed(1)}`);
  });
  if (linePts.length >= 2) {
    svg += `<polyline points="${linePts.join(' ')}" class="yc-line yc-line-latest" fill="none" />`;
  }
  points.forEach((p, i) => {
    if (p.value == null) return;
    const x = xFor(i);
    const y = yFor(p.value);
    const tip = `${p.label}: ${p.value.toFixed(2)}%`;
    svg += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5" class="yc-point yc-point-latest" data-tip="${escapeXml(tip)}"><title>${escapeXml(tip)}</title></circle>`;
  });

  return svg;
}

function escapeXml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

async function updateYieldCurve() {
  const refs = yieldCurve.refs;
  if (!refs.ycSvg) return;
  try {
    const res = await fetch('/api/t10y2y');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    const rows = data.rows;
    if (!rows || rows.length < 2) throw new Error('데이터 없음');
    const W = 640, H = 260, L = 40, R = 8, T = 10, B = 24;
    const vals = rows.map((r) => r[1]);
    let lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
    const pad = (hi - lo) * 0.08 || 0.1; lo -= pad; hi += pad;
    const x = (i) => L + ((W - L - R) * i) / (rows.length - 1);
    const y = (v) => T + ((H - T - B) * (hi - v)) / (hi - lo);
    const pts = rows.map((r, i) => `${x(i).toFixed(1)},${y(r[1]).toFixed(1)}`).join(' ');
    // 눈금: 0.5%p 간격
    let grid = '';
    for (let v = Math.ceil(lo * 2) / 2; v <= hi; v += 0.5) {
      const yy = y(v).toFixed(1);
      grid += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="${Math.abs(v) < 1e-9 ? '#888' : '#8884'}" stroke-width="${Math.abs(v) < 1e-9 ? 1.2 : 0.6}" ${Math.abs(v) < 1e-9 ? 'stroke-dasharray="4 3"' : ''}/>` +
        `<text x="${L - 4}" y="${(+yy + 3).toFixed(1)}" font-size="10" text-anchor="end" fill="currentColor" opacity="0.7">${v.toFixed(1)}</text>`;
    }
    // 날짜 눈금: 6개월 간격(달이 바뀌는 첫 거래일 중 1·7월)
    let xl = '';
    rows.forEach((r, i) => {
      const m = r[0].slice(5, 7), prev = i ? rows[i - 1][0].slice(5, 7) : '';
      if ((m === '01' || m === '07') && m !== prev) xl += `<text x="${x(i).toFixed(1)}" y="${H - 6}" font-size="10" text-anchor="middle" fill="currentColor" opacity="0.7">${r[0].slice(0, 7)}</text>`;
    });
    // 0 아래(역전) 구간을 붉게 칠한다
    const y0 = y(0).toFixed(1);
    const area = `M${x(0).toFixed(1)},${y0} ` + rows.map((r, i) => `L${x(i).toFixed(1)},${y(Math.min(r[1], 0)).toFixed(1)}`).join(' ') + ` L${x(rows.length - 1).toFixed(1)},${y0} Z`;
    refs.ycSvg.innerHTML = grid + `<path d="${area}" fill="#f6465c" opacity="0.18"/>` +
      `<polyline points="${pts}" fill="none" stroke="#3b82f6" stroke-width="1.6" stroke-linejoin="round"/>` + xl +
      `<line data-ref="ycCross" x1="0" x2="0" y1="${T}" y2="${H - B}" stroke="#888" stroke-width="0.8" visibility="hidden"/>`;
    const last = rows[rows.length - 1];
    refs.ycDate.textContent = `기준일 ${last[0]}${data.tailError ? ' · 최근 일부 갱신 못 함' : ''}`;
    const inverted = last[1] < 0;
    refs.ycSpread.innerHTML =
      `10년물−2년물: <strong class="${inverted ? 'yc-spread-inverted' : ''}">${last[1] >= 0 ? '+' : ''}${last[1].toFixed(2)}%p</strong>` +
      (inverted ? ' (장단기 금리 역전)' : '');
    // 터치/마우스로 날짜별 값 보기
    const wrap = refs.ycChartWrap, tip = refs.ycTooltip, cross = refs.ycSvg.querySelector('[data-ref="ycCross"]');
    const show = (ev) => {
      const rect = refs.ycSvg.getBoundingClientRect();
      const px = ((ev.clientX - rect.left) / rect.width) * W;
      const i = Math.max(0, Math.min(rows.length - 1, Math.round(((px - L) / (W - L - R)) * (rows.length - 1))));
      cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
      tip.hidden = false;
      tip.textContent = `${rows[i][0]}  ${rows[i][1] >= 0 ? '+' : ''}${rows[i][1].toFixed(2)}%p`;
      tip.style.left = Math.min(Math.max(ev.clientX - wrap.getBoundingClientRect().left, 60), wrap.clientWidth - 60) + 'px';
      tip.style.top = '4px';
    };
    if (!wrap._t10) {
      wrap._t10 = true;
      wrap.addEventListener('pointermove', (ev) => wrap._show && wrap._show(ev));
      wrap.addEventListener('pointerdown', (ev) => wrap._show && wrap._show(ev));
      wrap.addEventListener('pointerleave', () => { tip.hidden = true; const c = refs.ycSvg.querySelector('[data-ref="ycCross"]'); if (c) c.setAttribute('visibility', 'hidden'); });
    }
    wrap._show = show;
  } catch (e) {
    refs.ycDate.textContent = `조회 실패: ${String((e && e.message) || e).slice(0, 60)}`;
  }
}

// ---- 각 탭 하단 "관련 뉴스" 블록 --------------------------------------------
const news = { refs: {} };

function buildSectionNewsBlock(sec, categoryKey) {
  const block = document.createElement('div');
  block.className = 'news-block';
  block.innerHTML = `
    <h3 class="news-block-title">관련 뉴스</h3>
    <ul class="news-list" data-ref="newsList_${categoryKey}">
      <li class="news-empty">불러오는 중…</li>
    </ul>
  `;
  sec.appendChild(block);
  Object.assign(news.refs, collectRefs(block));
}

// 뉴스 목록에 안내 문구 한 줄만 표시(로딩/빈 목록/오류 공용)
function setNewsListMessage(listEl, msg) {
  listEl.innerHTML = '';
  const li = document.createElement('li');
  li.className = 'news-empty';
  li.textContent = msg;
  listEl.appendChild(li);
}

// 뉴스 1건을 <li><a> 로 만든다. 외부(RSS) 콘텐츠라 innerHTML 대신
// textContent 로 채워 넣어 XSS 위험 없이 안전하게 렌더링한다.
function buildNewsItemEl(item) {
  const li = document.createElement('li');
  li.className = 'news-item';

  const a = document.createElement('a');
  a.className = 'news-link';
  a.href = item.link;
  a.target = '_blank';
  a.rel = 'noopener';

  const titleEl = document.createElement('div');
  titleEl.className = 'news-title';
  titleEl.textContent = item.title;

  const metaEl = document.createElement('div');
  metaEl.className = 'news-meta';
  const age = item.timestamp != null ? agoText(nowSec() - item.timestamp) : '';
  metaEl.textContent = [item.source, age].filter(Boolean).join(' · ');

  a.appendChild(titleEl);
  a.appendChild(metaEl);
  li.appendChild(a);
  return li;
}

async function updateNews() {
  await Promise.all(
    NEWS_CATEGORY_KEYS.map(async (categoryKey) => {
      const listEl = news.refs['newsList_' + categoryKey];
      if (!listEl) return; // 해당 탭을 아직 한 번도 안 열었으면 블록이 없을 수 있음
      try {
        const res = await fetch(`/api/news?category=${categoryKey}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        // 서버가 이미 중요도 임계값으로 걸러서 정렬해 주므로 그대로 전부 그린다.
        const items = Array.isArray(data.items) ? data.items : [];
        if (!items.length) {
          setNewsListMessage(listEl, '지금은 특별히 중요한 뉴스가 없습니다');
          return;
        }
        listEl.innerHTML = '';
        items.forEach((it) => listEl.appendChild(buildNewsItemEl(it)));
      } catch (err) {
        console.error(`[뉴스] ${categoryKey} 갱신 실패:`, err);
        setNewsListMessage(listEl, '일시적으로 뉴스를 가져올 수 없음');
      }
    })
  );
}

// 한 leg('spot'|'fut')의 데이터를 가져온다.
// 카드에 더 이상 캔들 차트가 없어 과거 시세열은 쓰지 않으므로, 현재가 조회에
// 충분한 가장 가벼운 기간/간격(1일치, 5분봉)으로 고정한다.
async function fetchLeg(item, leg) {
  const conf = legConf(item, leg);
  const base =
    item.type === 'index' ? '/api/index' : item.type === 'fx-krw' ? '/api/fx-krw' : '/api/chart';
  const url = `${base}?symbol=${encodeURIComponent(conf.symbol)}&range=1d&interval=5m`;
  const res = await fetch(url);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return { data, conf };
}

// ---- 캔들 카드 갱신 (지연 자동 감지 → 선물 자동전환 포함) -------------------
async function updateCandle(key) {
  const card = cards[key];
  const item = card.item;

  try {
    let data, conf, leg, autoSwitched = false;

    if (!isPaired(item)) {
      // 고정 카드(원자재·2년물·코스피): 항상 단일 심볼
      ({ data, conf } = await fetchLeg(item, 'spot'));
      leg = 'spot';
    } else if (state.mode === 'spot') {
      ({ data, conf } = await fetchLeg(item, 'spot')); // 지수 고정
      leg = 'spot';
    } else if (state.mode === 'fut') {
      ({ data, conf } = await fetchLeg(item, 'fut')); // 선물 고정
      leg = 'fut';
    } else {
      // 자동: 먼저 spot 을 보고, 지연이면 fut 으로 다시 가져와 표시
      const spot = await fetchLeg(item, 'spot');
      const spotAge = spot.data.marketTime ? nowSec() - spot.data.marketTime : null;
      const spotDelayed = spotAge == null || spotAge > LIVE_THRESHOLD_S;
      if (spotDelayed) {
        const fut = await fetchLeg(item, 'fut');
        ({ data, conf } = fut);
        leg = 'fut';
        autoSwitched = true;
      } else {
        ({ data, conf } = spot);
        leg = 'spot';
      }
    }

    card.displaySymbol = conf.symbol;

    // --- 자동전환 배지 ---
    if (autoSwitched) {
      card.refs.autobadge.hidden = false;
      card.refs.autobadge.textContent = '🔁 선물 자동전환';
    } else {
      card.refs.autobadge.hidden = true;
    }

    // --- 출처 배지 (index / fx-krw 전용) ---
    if (item.type === 'index') {
      const src = data.source === 'investing' ? '인베스팅' : '야후';
      card.refs.source.hidden = false;
      card.refs.source.textContent = src;
      card.refs.source.className = `source-badge ${data.source === 'investing' ? 'inv' : 'yh'}`;
    } else if (item.type === 'fx-krw') {
      // 평소엔 야후, 야후 값이 네이버 환율과 2% 이상 어긋날 때만 "네이버 대체"로 표시
      const src = data.source === 'naver' ? '네이버 대체' : '야후';
      card.refs.source.hidden = false;
      card.refs.source.textContent = src;
      card.refs.source.className = `source-badge ${data.source === 'naver' ? 'inv' : 'yh'}`;
    }

    // --- 가격 / 등락 ---
    // scale: 원단위가 너무 작은 심볼(예: 원/엔 JPYKRW=X)을 한국 관행대로
    // "100엔당 원화" 처럼 배율을 곱해 표시하기 위함 (기본값 1, 등락률(%)엔 영향 없음)
    const scale = conf.scale || 1;
    const price = data.price != null ? data.price * scale : data.price;
    const prev = data.previousClose != null ? data.previousClose * scale : data.previousClose;
    const diff = price != null && prev != null ? price - prev : null;
    const pct = diff != null && prev ? (diff / prev) * 100 : null;
    const unit = conf.unit;

    card.refs.price.textContent =
      unitPrefix(unit) + fmtNumber(price, conf.digits) + unitSuffix(unit);
    card.refs.sub.textContent = conf.label;

    const dir = diff == null ? 'flat' : diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat';
    const arrow = dir === 'up' ? '▲' : dir === 'down' ? '▼' : '—';
    card.refs.change.className = `change ${dir}`;
    if (diff == null) {
      card.refs.change.textContent = '';
    } else {
      const sign = diff > 0 ? '+' : '';
      const diffSuffix = unit === '%' ? '%p' : unitSuffix(unit);
      card.refs.change.innerHTML =
        `<span class="arrow">${arrow}</span>` +
        `${sign}${fmtNumber(diff, conf.digits)}${diffSuffix} ` +
        `(${sign}${fmtNumber(pct, 2)}%)`;
    }

    if (key === 'gold') {
      goldShared.v = {
        symbol: conf.symbol, price, prev, diff, pct, digits: conf.digits,
        marketTime: data.marketTime, tradingStart: data.tradingStart, tradingEnd: data.tradingEnd, at: Date.now(),
      };
      lazyRenderGold();
    }

    // --- 신선도 ---
    setFresh(card, data.marketTime ? nowSec() - data.marketTime : null);
    card.refs.updated.textContent = (data.marketTime ? `시세 ${new Date(data.marketTime * 1000).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false })} · ` : '') + `갱신 ${new Date().toLocaleTimeString('ko-KR')}`;
  } catch (err) {
    if (key === 'gold') { goldShared.v = { error: String(err.message || err) }; lazyRenderGold(); }
    card.refs.fresh.className = 'freshness error';
    card.refs.freshtext.textContent = '오류';
    card.refs.updated.textContent = String(err.message || err).slice(0, 40);
  }
}

function setFresh(card, age) {
  const fresh = card.refs.fresh;
  const txt = card.refs.freshtext;
  if (age == null) {
    fresh.className = 'freshness delayed';
    txt.textContent = '시각 정보 없음';
  } else if (age <= LIVE_THRESHOLD_S) {
    fresh.className = 'freshness live';
    txt.textContent = `실시간 · ${agoText(age)}`;
  } else {
    fresh.className = 'freshness delayed';
    txt.textContent = `지연 · ${agoText(age)}`;
  }
}

// ---- 프리미엄 카드 갱신 ----------------------------------------------------
async function updatePremium(key) {
  const card = cards[key];
  const item = card.item;
  try {
    const res = await fetch(item.endpoint);
    const d = await res.json();

    // 국내 소스 실패(금치) 또는 오류 → 미연동 표시
    if (!res.ok || d.available === false) {
      if (item.kind === 'goldkimchi' && d && d.intlPerGram) {
        card.refs.price.className = 'price flat';
        card.refs.price.textContent = '연동 실패';
        card.refs.sub.textContent = '국내 금 시세(네이버) 연동 실패';
        card.refs.figures.innerHTML = renderFigures([
          ['국내 금', '— (실패)'],
          ['국제 금 환산(참고)', fmtNumber(d.intlPerGram, 0) + '원/g'],
          ['적용 환율', fmtNumber(d.krw, 2) + '원'],
        ]);
        card.refs.fresh.className = 'freshness error';
        card.refs.freshtext.textContent = '국내 연동 실패';
        card.refs.updated.textContent = String(d.domesticError || '').slice(0, 40);
        card.refs.range.textContent = '국제 참고값만';
        return;
      }
      throw new Error((d && d.error) || `HTTP ${res.status}`);
    }

    const prem = d.premium;
    const dir = prem > 0 ? 'up' : prem < 0 ? 'down' : 'flat';
    const sign = prem > 0 ? '+' : '';
    card.refs.price.className = `price ${dir}`;
    card.refs.price.textContent = `${sign}${fmtNumber(prem, 2)}%`;

    if (item.kind === 'kimchi') {
      card.refs.sub.textContent =
        prem >= 0 ? '국내(업비트)가 더 비쌈' : '국내(업비트)가 더 쌈 (역프)';
      card.refs.figures.innerHTML = renderFigures([
        ['업비트 BTC', fmtNumber(d.upbitKrw, 0) + '원'],
        ['바이낸스 환산', fmtNumber(d.binanceKrwEquiv, 0) + '원'],
        ['적용 환율', fmtNumber(d.krw, 2) + '원'],
      ]);
    } else {
      card.refs.sub.textContent =
        prem >= 0 ? '국내 금이 더 비쌈 (네이버 국내 금·KRX)' : '국내 금이 더 쌈 (네이버 국내 금·KRX)';
      const domDate = String(d.domesticTradedAt || '').slice(0, 10) || '—';
      const krwDate = d.krwTradedAt ? String(d.krwTradedAt).slice(0, 10) : '실시간';
      card.refs.figures.innerHTML = renderFigures([
        ['국내 금', `${fmtNumber(d.domesticPerGram, 0)}원/g · ${d.domesticKind === 'live' ? '실시간' : domDate + ' 종가'}`],
        ['국제 금 환산', `${fmtNumber(d.intlPerGram, 0)}원/g`],
        ['적용 환율', `${fmtNumber(d.krw, 2)}원 · ${d.krwSource || ''}`],
        ['국제금 시세', `$${fmtNumber(d.gcUsd, 2)}/oz · 환율기준 ${krwDate}`],
      ]);
    }

    // 추이 라인: 처음 한 번은 서버가 모아 둔 기록으로 채운다
    if (!card.trendSeeded && Array.isArray(d.history) && d.history.length) {
      card.trend = d.history.slice();
      card.trendSeeded = true;
    }
    const t = nowSec();
    const last = card.trend[card.trend.length - 1];
    if (!last || last.time < t) {
      card.trend.push({ time: t, value: Number(prem.toFixed(4)) });
      if (card.trend.length > 720) card.trend.shift();
      card.series.setData(card.trend);
      card.series.applyOptions({ color: dir === 'down' ? '#f6465c' : '#2ebd85' });
      card.chart.timeScale().fitContent();
    }

    card.refs.fresh.className = 'freshness live';
    card.refs.freshtext.textContent = '실시간 · 방금';
    card.refs.updated.textContent = `갱신 ${new Date().toLocaleTimeString('ko-KR')}`;
    card.refs.range.textContent =
      item.kind === 'goldkimchi' && d.domesticTradedAt
        ? `국내 기준일 ${String(d.domesticTradedAt).slice(0, 10)}`
        : '실시간 계산 · 추이 누적';
  } catch (err) {
    card.refs.fresh.className = 'freshness error';
    card.refs.freshtext.textContent = '오류';
    card.refs.updated.textContent = String(err.message || err).slice(0, 40);
  }
}

// ---- 전체 갱신 -------------------------------------------------------------
let polling = false;
async function refreshAll(force) {
  if (polling && !force) return;
  polling = true;
  const status = document.getElementById('pollStatus');
  status.textContent = '갱신 중…';
  await Promise.all(
    ALL_ITEMS.map((it) =>
      it.type === 'premium' ? updatePremium(it.key) : updateCandle(it.key)
    )
  );
  status.textContent = `마지막 갱신 ${new Date().toLocaleTimeString('ko-KR')}`;
  polling = false;
}

// ---- 시계 -----------------------------------------------------------------
function tickClock() {
  document.getElementById('clock').textContent = new Date().toLocaleTimeString('ko-KR');
}

// ---- 이벤트 바인딩 ---------------------------------------------------------
function bindControls() {
  // 탭 네비게이션
  document.getElementById('tabbar').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-tab]');
    if (!btn) return;
    // 묶음 탭은 마지막에 보던 하위 탭으로 들어간다
    const g = tabGroupOf(btn.dataset.tab);
    showTab(g !== btn.dataset.tab || SECTIONS.find((x) => x.id === btn.dataset.tab).group ? (state.lastSub && state.lastSub[g]) || btn.dataset.tab : btn.dataset.tab);
  });

  // 시세/뉴스 보기 전환
  const viewToggle = document.getElementById('viewToggle');
  viewToggle.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-view]');
    if (!btn) return;
    state.view = btn.dataset.view;
    viewToggle.querySelectorAll('button').forEach((b) =>
      b.classList.toggle('active', b === btn)
    );
    syncViewControls();
  });

  // 지수/선물 토글 (섹션 2 헤더에 생성됨)
  const modeToggle = document.getElementById('modeToggle');
  if (modeToggle) {
    modeToggle.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-mode]');
      if (!btn) return;
      state.mode = btn.dataset.mode;
      modeToggle.querySelectorAll('button').forEach((b) =>
        b.classList.toggle('active', b === btn)
      );
      refreshAll(true);
    });
  }
}

// ==========================================================================
// 코인 탭: ① 오늘 코인 한 줄  ② BTC/USDT 일봉 차트  ③ 코인 랭킹 표
// 데이터는 모두 우리 서버(/api/coin/*)에서 받는다. (브라우저가 바이낸스를 직접 부르지 않음)
// ==========================================================================
const coin = {
  symbol: 'BTCUSDT', // 지금 차트에 보이는 거래쌍
  interval: '1d', // 1d | 1w | 1M
  range: '1y', // 1y | 3y | all
  limit: 10, // 랭킹 표 개수 (Top 10 고정)
  mode: 'live', // live | final
  chart: null, candle: null, volume: null, sma: null, priceLine: null, smaLine: null,
  rows: [], // 현재 차트에 그린 캔들
  lastTime: null,
  loadSeq: 0, rankSeq: 0,
  loaded: false,
  rankAt: 0, sigAt: 0,
  refs: {},
};
const COIN_RANGE_DAYS = { '1y': 365, '3y': 1095 };

function coinEsc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function coinDigits(v) {
  const a = Math.abs(v);
  return a >= 1000 ? 2 : a >= 1 ? 3 : a >= 0.01 ? 4 : 6;
}
function coinFmtUsd(v) {
  if (v == null || !isFinite(v)) return '—';
  const d = coinDigits(v);
  return '$' + v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}
function coinPct(v) {
  if (v == null || !isFinite(v)) return '<span class="coin-na">—</span>';
  const cls = v > 0 ? 'up' : v < 0 ? 'down' : '';
  return `<span class="${cls}">${v > 0 ? '+' : ''}${v.toFixed(2)}%</span>`;
}
async function coinFetch(url) {
  const res = await fetch(url, { cache: 'no-store' });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.available === false) throw new Error(j.error || `HTTP ${res.status}`);
  return j;
}
function coinTimeText(ms) {
  const d = new Date(ms);
  const z = (n) => String(n).padStart(2, '0');
  return `${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`;
}
// "데이터 지연" 배지를 켜고 끈다. (오래된 값을 조용히 보여 주지 않기 위함)
function staleLabel(min) {
  return min == null ? '데이터 지연' : min < 1 ? '1분 이내 값(지연)' : `${min}분 전 값`;
}
// 값이 바이낸스가 아니라 야후에서 왔을 때 붙이는 안내 문구
const COIN_YAHOO_NOTE = '야후 값으로 표시 중';
function coinFromYahoo(j) { return !!(j && j.source === 'yahoo'); }

function coinSourceBadge(kl, dl) {
  const el = coin.refs.chartDelay;
  if (!el) return;
  const y = coinFromYahoo(kl) || coinFromYahoo(dl);
  if (!y) return;
  const delayed = !el.hidden;
  el.hidden = false;
  el.textContent = COIN_YAHOO_NOTE + (kl && kl.holes ? ` · 빠진 날 ${kl.holes}일` : '') + (delayed ? ' · ' + el.textContent : '');
  el.title = (el.title ? el.title + ' / ' : '') + '바이낸스를 못 받아 야후 BTC-USD 등의 값으로 그리는 중입니다. 거래량은 표시하지 않습니다.';
}

function coinSetDelay(refName, on, why, staleMin) {
  const el = coin.refs[refName];
  if (!el) return;
  el.hidden = !on;
  if (on) el.textContent = staleLabel(staleMin);
  el.title = on && why ? why : '';
}

function buildCoinPanel(sec) {
  const wrap = document.createElement('div');
  wrap.className = 'coin-panel';
  wrap.innerHTML = `
    <div class="card coin-signal" data-ref="sigCard">
      <div class="coin-card-top">
        <span class="coin-signal-label">오늘 코인 한 줄</span>
        <span class="coin-delay" data-ref="sigDelay" hidden>데이터 지연</span>
      </div>
      <div class="coin-signal-main" data-ref="sigMain">불러오는 중…</div>
      <div class="coin-signal-asof" data-ref="sigAsof">마감된 일봉 기준 · BTC 종가 vs 120일 단순이동평균(SMA120)</div>
      <div class="coin-stats">
        <div><span>BTC 종가</span><b data-ref="sigClose">—</b></div>
        <div><span>BTC 현재가</span><b data-ref="sigNow">—</b></div>
        <div><span>120일선</span><b data-ref="sigSma">—</b></div>
        <div><span>120일선 대비 이격률</span><b data-ref="sigGap">—</b></div>
        <div><span>현재 상태</span><b data-ref="sigStreak">—</b></div>
      </div>
    </div>

    <div class="card coin-prices" data-ref="priceCard">
      <div class="coin-card-top"><b>비트코인 · 이더리움 현재가</b><span class="coin-rank-sub" data-ref="pNote">불러오는 중…</span></div>
      <div class="cp-row"><span class="cp-name">BTC</span><span class="cp-usd" data-ref="pBtcUsd">—</span><span class="cp-chg" data-ref="pBtcChg"></span><span class="cp-krw" data-ref="pBtcKrw"></span></div>
      <div class="cp-row"><span class="cp-name">ETH</span><span class="cp-usd" data-ref="pEthUsd">—</span><span class="cp-chg" data-ref="pEthChg"></span><span class="cp-krw" data-ref="pEthKrw"></span></div>
    </div>

    <div class="card coin-kimchi">
      <div class="coin-kimchi-row">
        <span class="coin-signal-label">BTC 김치프리미엄</span>
        <span class="coin-kimchi-val" data-ref="kpVal">불러오는 중…</span>
      </div>
      <div class="coin-kimchi-detail" data-ref="kpDetail"></div>
      <div class="coin-kimchi-time" data-ref="kpTime"></div>
    </div>

    <div class="card coin-chart-card">
      <div class="coin-card-top">
        <div class="coin-chart-title">
          <b data-ref="chartTitle">BTC/USDT</b>
          <span class="coin-chart-price" data-ref="chartPrice">—</span>
          <span class="coin-delay" data-ref="chartDelay" hidden>데이터 지연</span>
        </div>
        <div class="coin-btns">
          <div class="toggle" data-ref="rangeToggle" role="group" aria-label="차트 기간">
            <button data-range="1y" class="active">1년</button>
            <button data-range="3y">3년</button>
            <button data-range="all">전체</button>
          </div>
          <div class="toggle" data-ref="intervalToggle" role="group" aria-label="봉 단위">
            <button data-interval="1d" class="active">일봉</button>
            <button data-interval="1w">주봉</button>
            <button data-interval="1M">월봉</button>
          </div>
        </div>
      </div>
      <div class="coin-chart" data-ref="chartBox"></div>
      <div class="coin-chart-foot">
        <span class="coin-legend"><i></i> 120일선 (마감된 일봉 기준)</span>
        <span>바이낸스 · 일봉은 UTC 0시(한국시간 09시) 마감 · 마지막 캔들은 약 10초마다 갱신</span>
        <span class="coin-attrib">차트: <a href="https://www.tradingview.com/" target="_blank" rel="noopener">TradingView Lightweight Charts™</a></span>
      </div>
    </div>

`;
  sec.appendChild(wrap);
  const refs = coin.refs;
  wrap.querySelectorAll('[data-ref]').forEach((el) => { refs[el.dataset.ref] = el; });

  // 차트 만들기 (이 차트는 확대/이동 가능)
  const chart = LightweightCharts.createChart(refs.chartBox, {
    autoSize: true,
    layout: { background: { type: 'solid', color: 'transparent' }, textColor: '#8ba396', fontSize: 11 },
    grid: { vertLines: { color: 'rgba(34,48,41,0.4)' }, horzLines: { color: 'rgba(34,48,41,0.4)' } },
    rightPriceScale: { borderColor: '#223029', scaleMargins: { top: 0.06, bottom: 0.25 } },
    timeScale: { borderColor: '#223029', rightOffset: 4 },
    crosshair: { mode: 0 },
  });
  coin.chart = chart;
  coin.candle = chart.addCandlestickSeries({
    upColor: '#2ebd85', downColor: '#f6465c', borderVisible: false,
    wickUpColor: '#2ebd85', wickDownColor: '#f6465c',
    lastValueVisible: false, priceLineVisible: false,
  });
  coin.volume = chart.addHistogramSeries({ priceFormat: { type: 'volume' }, priceScaleId: '', lastValueVisible: false, priceLineVisible: false });
  coin.volume.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
  coin.sma = chart.addLineSeries({ color: '#f0b429', lineWidth: 2, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false });

  // 버튼들
  const setActive = (box, attr, val) =>
    box.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset[attr] === String(val)));
  refs.rangeToggle.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-range]');
    if (!b) return;
    coin.range = b.dataset.range;
    setActive(refs.rangeToggle, 'range', coin.range);
    coinApplyRange();
  });
  refs.intervalToggle.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-interval]');
    if (!b) return;
    coin.interval = b.dataset.interval;
    setActive(refs.intervalToggle, 'interval', coin.interval);
    coinLoadChart();
  });
}

// 신호 카드의 현재가(진행 중인 오늘 캔들의 마지막 값). 신호 판단은 위의 종가 기준이다.
async function coinLoadSigNow() {
  const el = coin.refs.sigNow;
  if (!el) return;
  try {
    const j = await coinFetch('/api/coin/last?symbol=BTCUSDT&interval=1d');
    const row = j.rows[j.rows.length - 1];
    el.textContent = coinFmtUsd(row[4]) + (j.source === 'yahoo' ? ' (야후)' : '');
  } catch (e) {
    el.textContent = '받지 못함';
  }
}

// ---- ① 오늘 코인 한 줄 -----------------------------------------------------
async function coinLoadSignal() {
  const r = coin.refs;
  try {
    const j = await coinFetch('/api/strategy/btc-sma120');
    coin.sigAt = Date.now();
    const hold = j.signal === 'hold';
    r.sigCard.classList.toggle('hold', hold);
    r.sigCard.classList.toggle('cash', !hold);
    r.sigMain.textContent = hold ? '코인 보유' : '규칙상 현금 보유 — BTC가 120일선 아래';
    r.sigAsof.textContent = `${j.closeDateKst} 마감 기준 (한국시간 ${j.closeTimeKst} · ${coinFromYahoo(j) ? '야후 일봉' : '바이낸스 일봉'} UTC ${j.candleDateUtc})`;
    r.sigClose.textContent = coinFmtUsd(j.close);
    coinLoadSigNow();
    r.sigSma.textContent = coinFmtUsd(j.sma120);
    r.sigGap.innerHTML = coinPct(j.gapPct);
    r.sigStreak.textContent = `${j.above ? '위' : '아래'} ${j.streakDays}일째${j.streakCapped ? ' 이상' : ''}`;
    coinSetDelay('sigDelay', !!j.delayed, j.error, j.staleMinutes);
  } catch (e) {
    coinSetDelay('sigDelay', true, String(e.message || e));
    r.sigCard.classList.remove('hold', 'cash');
    r.sigMain.textContent = '데이터 지연 — 신호를 계산하지 못했습니다';
  }
}

// ---- ② 차트 ----------------------------------------------------------------
function coinSetPriceFormat(price) {
  const d = coinDigits(price);
  coin.candle.applyOptions({ priceFormat: { type: 'price', precision: d, minMove: Math.pow(10, -d) } });
  coin.sma.applyOptions({ priceFormat: { type: 'price', precision: d, minMove: Math.pow(10, -d) } });
}
function coinUpdatePriceTag(price) {
  if (coin.priceLine) coin.candle.removePriceLine(coin.priceLine);
  coin.priceLine = coin.candle.createPriceLine({
    price, color: '#8ba396', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '현재가',
  });
  coin.refs.chartPrice.textContent = coinFmtUsd(price);
}
function coinApplyRange() {
  if (!coin.chart || !coin.rows.length) return;
  const ts = coin.chart.timeScale();
  try {
    if (coin.range === 'all') ts.fitContent();
    else {
      const last = coin.rows[coin.rows.length - 1][0];
      ts.setVisibleRange({ from: last - COIN_RANGE_DAYS[coin.range] * 86400, to: last + 3 * 86400 });
    }
  } catch (_) {
    ts.fitContent();
  }
}
async function coinLoadChart() {
  const seq = ++coin.loadSeq;
  const base = coin.symbol.replace(/USDT$/, '');
  coin.refs.chartTitle.textContent = `${base}/USDT`;
  coin.candle.setData([]); coin.volume.setData([]); coin.sma.setData([]);
  if (coin.smaLine) { coin.sma.removePriceLine(coin.smaLine); coin.smaLine = null; }
  coin.rows = []; coin.lastTime = null;
  try {
    const q = (iv) => `/api/coin/klines?symbol=${coin.symbol}&interval=${iv}`;
    const [kl, dl] = await Promise.all([coinFetch(q(coin.interval)), coin.interval === '1d' ? null : coinFetch(q('1d'))]);
    if (seq !== coin.loadSeq) return; // 그 사이에 다른 코인을 눌렀다면 버린다
    const rows = kl.rows;
    const daily = dl ? dl.rows : rows;
    coin.rows = rows;
    coin.lastTime = rows.length ? rows[rows.length - 1][0] : null;
    coinSetPriceFormat(rows[rows.length - 1][4]);
    coin.candle.setData(rows.map((r) => ({ time: r[0], open: r[1], high: r[2], low: r[3], close: r[4] })));
    coin.volume.setData(rows.map((r) => ({ time: r[0], value: r[5], color: r[4] >= r[1] ? 'rgba(46,189,133,0.45)' : 'rgba(246,70,92,0.45)' })));
    // 120일선: 서버가 계산한 값을 그대로 그린다 (마감된 일봉 기준, 신호 카드와 같은 계산)
    const sma = ((dl || kl).sma120 || []).map((p) => ({ time: p[0], value: p[1] }));
    coin.sma.setData(sma);
    // 120일선 현재 값 태그 (일봉일 때만): 마감된 일봉 기준 마지막 값 = 신호 카드의 120일선 값
    if (coin.interval === '1d' && sma.length) {
      coin.smaLine = coin.sma.createPriceLine({
        price: sma[sma.length - 1].value, color: '#f0b429', lineWidth: 1, lineStyle: 2,
        lineVisible: false, axisLabelVisible: true, title: '120일선',
      });
    }
    coinUpdatePriceTag(rows[rows.length - 1][4]);
    coinApplyRange();
    coinSetDelay('chartDelay', !!(kl.delayed || (dl && dl.delayed)), kl.error, kl.staleMinutes);
    coinSourceBadge(kl, dl);
  } catch (e) {
    if (seq !== coin.loadSeq) return;
    coin.refs.chartPrice.textContent = '—';
    coinSetDelay('chartDelay', true, String(e.message || e));
  }
}
// 마지막 캔들을 약 10초마다 갱신
async function coinLiveTick() {
  if (!coin.rows.length) return coinLoadChart(); // 처음 못 받았다면 전체를 다시 시도
  const seq = coin.loadSeq;
  try {
    const j = await coinFetch(`/api/coin/last?symbol=${coin.symbol}&interval=${coin.interval}`);
    if (seq !== coin.loadSeq) return;
    for (const r of j.rows) {
      if (r[0] < coin.lastTime) continue;
      if (r[0] > coin.lastTime && coin.interval === '1d') return coinLoadChart(); // 새 날이 시작됨 → 120일선까지 다시 그림
      coin.candle.update({ time: r[0], open: r[1], high: r[2], low: r[3], close: r[4] });
      coin.volume.update({ time: r[0], value: r[5], color: r[4] >= r[1] ? 'rgba(46,189,133,0.45)' : 'rgba(246,70,92,0.45)' });
      coin.lastTime = r[0];
      coin.rows[coin.rows.length - 1] = r;
    }
    coinUpdatePriceTag(j.rows[j.rows.length - 1][4]);
    coinSetDelay('chartDelay', !!j.delayed, j.error, j.staleMinutes);
    coinSourceBadge(j, null);
  } catch (e) {
    coinSetDelay('chartDelay', true, String(e.message || e));
  }
}

// ---- ③ 랭킹 표 -------------------------------------------------------------
async function coinLoadRanking() {
  const seq = ++coin.rankSeq;
  const r = coin.refs;
  try {
    const j = await coinFetch(`/api/coin/ranking?limit=${coin.limit}&mode=${coin.mode}`);
    if (seq !== coin.rankSeq) return;
    coin.rankAt = Date.now();
    r.rankBody.innerHTML = j.rows
      .map(
        (c) => `<tr data-pair="${c.pair || ''}" class="${c.pair ? '' : 'nopair'}${c.pair === coin.symbol ? ' selected' : ''}"
          title="${c.pair ? '누르면 차트가 바뀝니다' : '바이낸스 USDT 거래쌍이 없어 차트를 볼 수 없습니다'}">
          <td>${c.rank}</td>
          <td><b>${coinEsc(c.symbol)}</b> <span class="coin-name">${coinEsc(c.name)}</span></td>
          <td class="r">${coinFmtUsd(c.price)}</td><td class="r">${coinPct(c.ch24)}</td><td class="r">${coinPct(c.ch7d)}</td></tr>`
      )
      .join('');
    r.rankInfo.textContent = `확정: ${j.confirmedDateKst} 09:00 KST · 실시간: ${coinTimeText(j.asOf)}` +
      (coin.mode === 'final' ? ' (지금 표는 확정 값)' : ' (지금 표는 실시간 값)') +
      (j.rankSource === 'binance-volume' ? ' · ⚠ 시가총액 순위를 못 받아 바이낸스 거래대금 순으로 표시 중' : '') +
      (j.rankSource === 'yahoo-fixed' ? ' · ⚠ 시가총액 순위를 못 받아 대표 코인 고정 순서(야후 값)로 표시 중' : '') +
      (j.priceSource === 'coingecko' ? ' · ⚠ 바이낸스 시세를 못 받아 코인게코 가격 표시 중(순위·가격 모두 코인게코)' : '');
    coinSetDelay('rankDelay', !!j.delayed, j.error, j.staleMinutes);
  } catch (e) {
    if (seq !== coin.rankSeq) return;
    coinSetDelay('rankDelay', true, String(e.message || e));
    r.rankInfo.textContent = `데이터 지연 — 표를 갱신하지 못했습니다 (${String(e.message || e).slice(0, 120)})`;
    if (!r.rankBody.children.length) r.rankBody.innerHTML = '<tr><td colspan="5" class="coin-na">표시할 데이터가 없습니다</td></tr>';
  }
}

// ---- BTC 김치프리미엄 한 줄 ------------------------------------------------
// 기존 프리미엄 탭이 쓰는 /api/kimchi 를 그대로 재사용한다. (업비트 · 바이낸스 · 야후 환율)
// 계산: (업비트 BTC/KRW ÷ (바이낸스 BTC/USDT × 달러/원) − 1) × 100  — 서버에서 계산해 준 값을 보여 주기만 한다.
async function coinLoadKimchi() {
  const r = coin.refs;
  coin.kpAt = Date.now();
  try {
    const j = await coinFetch('/api/kimchi');
    const p = j.premium;
    if (p == null || !isFinite(p)) throw new Error('값 없음');
    r.kpVal.className = 'coin-kimchi-val';
    r.kpVal.textContent = `${p > 0 ? '+' : ''}${p.toFixed(1)}%`;
    r.kpDetail.textContent =
      `업비트 ${fmtNumber(j.upbitKrw, 0)}원 · ${j.binanceSource === 'yahoo' ? '야후 BTC-USD' : '바이낸스'} $${fmtNumber(j.binanceUsd, 2)} × 환율 ${fmtNumber(j.krw, 2)}원`;
    // 세 가격의 기준 시각 (초). 서로 많이 다르면(2분 초과) 어떤 값이 오래됐는지 작게 알린다.
    const t = [['업비트', j.upbitTime], ['바이낸스', j.binanceTime], ['환율(야후)', j.krwTime]];
    const hm = (sec) => (sec ? coinTimeText(sec * 1000) : '시각 모름');
    const known = t.filter((x) => x[1]);
    const spread = known.length ? Math.max(...known.map((x) => x[1])) - Math.min(...known.map((x) => x[1])) : 0;
    let msg = '기준 시각 · ' + t.map((x) => `${x[0]} ${hm(x[1])}`).join(' · ');
    if (known.length < 3) msg += ' · ⚠ 일부 시각을 알 수 없음';
    else if (spread > 120) {
      const oldest = known.reduce((a, b) => (a[1] <= b[1] ? a : b));
      msg += ` · ⚠ 기준 시각이 서로 다름 (${oldest[0]}가 ${agoText(nowSec() - oldest[1])} 값)`;
    }
    r.kpTime.textContent = msg;
    r.kpTime.classList.toggle('warn', spread > 120 || known.length < 3);
  } catch (e) {
    r.kpVal.className = 'coin-kimchi-val none';
    r.kpVal.textContent = '데이터 없음';
    r.kpDetail.textContent = '업비트·바이낸스·환율 중 하나를 받지 못했습니다 (값을 지어내지 않습니다)';
    r.kpTime.textContent = '';
    r.kpTime.classList.remove('warn');
  }
}

// ---- 탭 표시/타이머 --------------------------------------------------------
// ---- 비트코인·이더리움 현재가 (원화=업비트, 달러=바이낸스/야후) ----------------
const cprice = { at: 0, busy: false };
function cpChg(el, pct) {
  if (!el) return;
  if (pct == null || !isFinite(pct)) { el.textContent = ''; el.className = 'cp-chg'; return; }
  el.textContent = `${pct > 0 ? '+' : ''}${pct.toFixed(2)}%`;
  el.className = 'cp-chg ' + (pct > 0 ? 'up' : pct < 0 ? 'down' : '');
}
async function coinLoadPrices(force) {
  if (cprice.busy || (!force && Date.now() - cprice.at < 9000)) return;
  cprice.busy = true;
  cprice.at = Date.now();
  const cr = coin.refs;
  try {
    const j = await coinFetch('/api/coin/prices');
    const one = (k, krwEl, chgEl, usdEl) => {
      const d = j[k] || {};
      if (krwEl) krwEl.textContent = d.krw ? `${fmtNumber(d.krw, 0)}원` : '원화 가격 없음';
      cpChg(chgEl, d.krwChangePct);
      if (usdEl) usdEl.textContent = d.usd ? `$${fmtNumber(d.usd, d.usd < 1000 ? 2 : 0)}${d.usdSource === 'yahoo' ? ' (야후)' : ''}` : '달러 가격 없음';
    };
    one('BTC', cr.pBtcKrw, cr.pBtcChg, cr.pBtcUsd);
    one('ETH', cr.pEthKrw, cr.pEthChg, cr.pEthUsd);
    if (cr.pNote) cr.pNote.textContent = '달러 바이낸스 · 원화 업비트 · 등락률은 원화 전일 대비' + (j.delayed ? ' · 데이터 지연' : '');
    if (lazy.refs && lazy.refs.ethNow) {
      const e = j.ETH || {};
      lazy.refs.ethNow.textContent = e.usd ? `$${fmtNumber(e.usd, 0)}${e.krw ? ` · ${fmtNumber(e.krw, 0)}원` : ''}` : e.krw ? `${fmtNumber(e.krw, 0)}원` : '—';
    }
  } catch (e) {
    if (cr.pNote) cr.pNote.textContent = '데이터 지연 — 가격을 못 받음';
  } finally {
    cprice.busy = false;
  }
}

function coinOnShow() {
  coinLoadPrices(true);
  if (!coin.loaded) {
    coin.loaded = true;
    coinLoadSignal();
    coinLoadKimchi();
    coinLoadChart();
  } else {
    coinApplyRange();
    coinTick();
  }
}
function coinTick() {
  if (state.tab !== 'coin' || document.hidden || !coin.loaded) return;
  coinLoadPrices();
  const now = Date.now();
  coinLiveTick();
  if (now - coin.sigAt > 60000) coinLoadSignal();
  if (now - (coin.kpAt || 0) > 20000) coinLoadKimchi(); // 김치프리미엄은 20초마다 (환율·업비트 호출 부담 줄이기)
}
function coinStart() {
  setInterval(coinTick, 10000);
}

// ==========================================================================
// 게으른 전략 탭: 코인 탭과 같은 "전략 신호"(/api/strategy/btc-sma120)를 그대로 가져다 쓴다.
// 여기서는 신호를 새로 계산하지 않고, 받은 값을 보기 좋게 보여 주기만 한다.
// ==========================================================================
const lazy = { goldOpen: false, gToken: null, gChart: null, gCandle: null, gDailyAt: 0, loaded: false, refs: {}, chart: null, candle: null, sma: null, smaLine: null, hist: [], showAll: false, seq: 0, at: 0 };

function buildLazyPanel(sec) {
  const wrap = document.createElement('div');
  wrap.className = 'coin-panel lazy-panel';
  wrap.innerHTML = `
    <div class="card coin-signal lazy-today" data-ref="todayCard">
      <div class="coin-card-top">
        <span class="coin-signal-label">오늘 할 일</span>
        <span class="coin-delay" data-ref="delay" hidden>데이터 지연</span>
      </div>
      <div class="coin-signal-main lazy-main" data-ref="todayMain">불러오는 중…</div>
      <div class="lazy-todo" data-ref="todayTodo"></div>
      <div class="coin-signal-asof" data-ref="todayAsof"></div>
    </div>

    <div class="card">
      <div class="coin-card-top"><b>목표 보유 구성</b><span class="coin-rank-sub" data-ref="compNote"></span></div>
      <div class="lazy-bar" data-ref="bar"></div>
      <div class="lazy-legend" data-ref="barLegend"></div>
      <div class="lazy-gold" data-ref="goldPanel" hidden>
        <div class="lazy-gold-head"><b>금 (선물)</b><span class="lazy-mkt" data-ref="gMkt"></span></div>
        <div class="lazy-gold-price"><span data-ref="gPrice">불러오는 중…</span><span class="lazy-gold-chg" data-ref="gChange"></span></div>
        <div class="lazy-gold-src" data-ref="gSrc"></div>
        <div class="lazy-gold-chart" data-ref="gChartBox"></div>
        <div class="lazy-gold-ref">
          <div class="lazy-gold-ref-title">참고: 24시간 거래되는 금 코인</div>
          <div data-ref="gTokens">불러오는 중…</div>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="coin-card-top"><b>120일선과의 거리</b></div>
      <div class="coin-stats">
        <div><span>BTC 현재 가격</span><b data-ref="close">—</b></div>
        <div><span>120일선</span><b data-ref="sma">—</b></div>
        <div><span>현재 상태</span><b data-ref="streak">—</b></div>
        <div><span>ETH 현재 가격 (참고, 신호에는 안 씀)</span><b data-ref="ethNow">—</b></div>
      </div>
    </div>

    <div class="card">
      <div class="coin-card-top"><b>신호 이력</b><span class="coin-rank-sub">날짜는 한국시간 마감일(09:00)</span></div>
      <div class="coin-table-wrap">
        <table class="coin-table">
          <thead><tr><th>날짜</th><th>신호</th><th class="r">BTC 종가</th></tr></thead>
          <tbody data-ref="histBody"></tbody>
        </table>
      </div>
      <button type="button" class="lazy-more" data-ref="moreBtn" hidden>더 보기</button>
    </div>

    <div class="lazy-disclaimer">이 화면은 규칙 신호 안내이며 투자 추천이 아닙니다. 현금 이자는 보유 장소에 따라 다릅니다.</div>`;
  sec.appendChild(wrap);
  wrap.querySelectorAll('[data-ref]').forEach((el) => { lazy.refs[el.dataset.ref] = el; });

  lazy.refs.bar.addEventListener('click', (e) => {
    if (!e.target.closest('[data-gold-toggle]')) return;
    lazy.goldOpen = !lazy.goldOpen;
    const btn = lazy.refs.bar.querySelector('[data-gold-toggle]');
    if (btn) { btn.textContent = `금 1/3 ${lazy.goldOpen ? '▴' : '▾'}`; btn.setAttribute('aria-expanded', String(lazy.goldOpen)); }
    lazy.refs.goldPanel.hidden = !lazy.goldOpen;
    if (lazy.goldOpen) lazyGoldOpened();
  });
  lazy.refs.moreBtn.addEventListener('click', () => {
    lazy.showAll = !lazy.showAll;
    lazyRenderHistory();
  });
}

function lazyRenderHistory() {
  const r = lazy.refs;
  const list = lazy.showAll ? lazy.hist : lazy.hist.slice(0, 5);
  r.histBody.innerHTML = list.length
    ? list.map((h) => `<tr><td>${h.closeDateKst}</td><td class="${h.type === 'buy' ? 'up' : 'down'}"><b>${h.type === 'buy' ? '매수' : '매도'}</b></td><td class="r">${coinFmtUsd(h.close)}</td></tr>`).join('')
    : '<tr><td colspan="3" class="coin-na">이력이 없습니다</td></tr>';
  r.moreBtn.hidden = lazy.hist.length <= 5;
  r.moreBtn.textContent = lazy.showAll ? '접기' : `더 보기 (${lazy.hist.length - 5}개)`;
}

// 오늘 코인을 사고팔아야 하는 날인지(가장 최근 마감 일봉에서 방금 바뀐 경우). 코인 탭과 '오늘 할 일' 카드가 같이 쓴다.
const coinChangedToday = (j) => j.streakDays === 1;

function lazyRenderSignal(j) {
  const r = lazy.refs;
  const up = j.above;
  r.todayCard.classList.toggle('hold', up);
  r.todayCard.classList.toggle('cash', !up);
  const changed = coinChangedToday(j); // 가장 최근 마감 일봉에서 방금 바뀐 경우
  if (up) {
    r.todayMain.textContent = '코인 보유 중';
    r.todayTodo.textContent = changed
      ? '오늘 할 일: 현금으로 코인 매수 (BTC : ETH = 5 : 5)'
      : '오늘 할 일: 없음 · 금 + 코인(BTC·ETH) 보유 유지';
  } else {
    r.todayMain.textContent = changed ? '코인 매도 신호 · 금 + 현금 보유' : '코인 매도 상태 유지 · 금 + 현금 보유';
    r.todayTodo.textContent = changed
      ? '오늘 할 일: 코인(BTC·ETH) 전량 매도 → 현금으로'
      : '오늘 할 일: 없음 · 금 + 현금 보유 유지';
  }
  r.todayAsof.textContent = `${j.closeDateKst} 마감 기준 (한국시간 ${j.closeTimeKst}) · 금·코인 비중 조정(1:2)은 매년 1월 1일에만`;

  // 목표 보유 구성 막대: 위 = 금 1/3 + BTC 1/3 + ETH 1/3, 아래 = 금 1/3 + 현금 2/3
  const seg = up
    ? [['금', 1, 'gold'], ['BTC', 1, 'btc'], ['ETH', 1, 'eth']]
    : [['금', 1, 'gold'], ['현금', 2, 'cash']];
  r.compNote.textContent = up ? '금 1 : 코인 2' : '금 1 : 현금 2';
  r.bar.innerHTML = seg
    .map(([n, w, c]) =>
      n === '금'
        ? `<button type="button" class="lazy-seg ${c} lazy-gold-btn" style="flex:${w}" data-gold-toggle aria-expanded="${lazy.goldOpen}">금 1/3 ${lazy.goldOpen ? '▴' : '▾'}</button>`
        : `<div class="lazy-seg ${c}" style="flex:${w}">${n} ${w === 1 ? '1/3' : '2/3'}</div>`
    )
    .join('');
  r.barLegend.textContent = (up
    ? '코인 2/3는 BTC 1/3 + ETH 1/3 (보유 중에는 비율을 다시 맞추지 않습니다)'
    : '코인은 전량 매도한 상태라 코인 자리(2/3)는 현금(이자 받는 상태)') + ' · 금을 누르면 금 시세가 펼쳐집니다';

  r.sma.textContent = coinFmtUsd(j.sma120);
  lazyLoadNowPrice();
  r.streak.textContent = `${up ? '위' : '아래'} ${j.streakDays}일째${j.streakCapped ? ' 이상' : ''}`;
  lazy.hist = j.history || [];
  lazyRenderHistory();
}

// BTC 현재 가격(진행 중인 오늘 캔들의 마지막 값). 120일선은 확정 일봉 기준이라 따로 표시한다.
async function lazyLoadNowPrice() {
  const r = lazy.refs;
  try {
    const j = await coinFetch('/api/coin/last?symbol=BTCUSDT&interval=1d');
    const row = j.rows[j.rows.length - 1];
    r.close.textContent = coinFmtUsd(row[4]) + (j.source === 'yahoo' ? ' (야후)' : '');
  } catch (e) {
    r.close.textContent = '받지 못함';
  }
}

async function lazyLoadSignal() {
  const r = lazy.refs;
  try {
    const j = await coinFetch('/api/strategy/btc-sma120');
    lazy.at = Date.now();
    lazyRenderSignal(j);
    r.delay.hidden = !j.delayed;
    if (j.delayed) r.delay.textContent = staleLabel(j.staleMinutes);
    r.delay.title = j.delayed && j.error ? j.error : '';
  } catch (e) {
    r.delay.hidden = false;
    r.delay.title = String(e.message || e);
    r.todayCard.classList.remove('hold', 'cash');
    r.todayMain.textContent = '데이터 지연 — 신호를 불러오지 못했습니다';
    r.todayTodo.textContent = '';
  }
}


// ---- 금 항목 (펼침) ---------------------------------------------------------
// 가격/등락률은 원자재 탭의 금(GC=F) 카드가 받은 값을 그대로 쓴다. (같은 값, 새 호출 없음)
function goldMarket(g) {
  const now = nowSec();
  const age = g.marketTime ? now - g.marketTime : null;
  let closed = false;
  if (g.tradingStart && g.tradingEnd && (now < g.tradingStart || now > g.tradingEnd)) closed = true; // 거래 시간 밖
  if (age != null && age > 30 * 60) closed = true; // 30분 넘게 체결이 없으면 장 마감으로 본다
  return { closed, age };
}

function lazyRenderGold() {
  if (!lazy.refs.gPrice) return; // 탭이 아직 만들어지기 전
  const r = lazy.refs;
  const g = goldShared.v;
  if (!g || g.error || g.price == null) {
    r.gPrice.textContent = g ? '데이터 없음' : '불러오는 중…';
    r.gChange.textContent = '';
    r.gMkt.textContent = '';
    r.gSrc.textContent = g ? '금 선물 시세를 받지 못했습니다 (값을 지어내지 않습니다)' : '';
    lazyRenderTokens();
    return;
  }
  const m = goldMarket(g);
  r.gPrice.textContent = '$' + fmtNumber(g.price, g.digits) + ' /oz';
  const dir = g.diff == null ? 'flat' : g.diff > 0 ? 'up' : g.diff < 0 ? 'down' : 'flat';
  const sign = g.diff > 0 ? '+' : '';
  r.gChange.className = `lazy-gold-chg ${dir}`;
  r.gChange.textContent = g.diff == null ? '등락률 없음' : `${dir === 'up' ? '▲' : dir === 'down' ? '▼' : '—'} ${sign}${fmtNumber(g.diff, g.digits)} (${sign}${fmtNumber(g.pct, 2)}%)`;
  r.gMkt.textContent = m.closed ? '선물 장 마감 중' : '장 열림';
  r.gMkt.className = 'lazy-mkt ' + (m.closed ? 'closed' : 'open');
  r.gSrc.textContent =
    `금 선물(GC=F, COMEX 근월물 · 현물 아님) · 야후 파이낸스 시세 · 마지막 체결 ${m.age != null ? agoText(m.age) : '시각 모름'}` +
    ' · 원자재 탭과 같은 값';
  lazyRenderTokens();
}

function lazyRenderTokens() {
  const r = lazy.refs;
  const t = lazy.gToken;
  const g = goldShared.v;
  if (!t) { r.gTokens.textContent = '불러오는 중…'; return; }
  if (t.error) { r.gTokens.textContent = '데이터 없음 (금 코인 시세를 받지 못했습니다)'; return; }
  if (!t.tokens.length) { r.gTokens.textContent = '바이낸스에서 거래 중인 금 코인 쌍을 찾지 못했습니다'; return; }
  const futOk = g && !g.error && g.price > 0;
  const closed = futOk ? goldMarket(g).closed : false;
  r.gTokens.innerHTML =
    t.tokens
      .map((k) => {
        const diff = futOk ? (k.price / g.price - 1) * 100 : null;
        const dtxt = diff == null ? '선물 가격 없음' : `금 선물 대비 ${diff > 0 ? '+' : ''}${diff.toFixed(2)}%`;
        return `<div class="lazy-token"><b>${coinEsc(k.symbol)}</b> $${fmtNumber(k.price, 2)} <span class="coin-na">· 24시간 ${k.ch24 == null ? '—' : (k.ch24 > 0 ? '+' : '') + k.ch24.toFixed(2) + '%'}</span><div class="lazy-token-diff">${dtxt}</div></div>`;
      })
      .join('') +
    (closed ? '<div class="lazy-gold-note">선물 장이 닫혀 있어 차이가 평소보다 클 수 있습니다.</div>' : '') +
    '<div class="lazy-gold-note">금 코인은 금 1온스에 연동된 코인(XAUT)이며 선물 가격과 차이가 날 수 있습니다.</div>' +
    (t.source === 'yahoo' ? '<div class="lazy-gold-note">야후 값으로 표시 중입니다(24시간 등락 없음).</div>' : '') +
    (t.delayed ? '<div class="coin-delay">데이터 지연</div>' : '');
}

async function lazyGoldTokens() {
  try {
    const j = await coinFetch('/api/coin/gold-tokens');
    lazy.gToken = { tokens: j.tokens, delayed: j.delayed, source: j.source };
  } catch (e) {
    lazy.gToken = { error: String(e.message || e) };
  }
  lazyRenderTokens();
}

// 작은 일봉 차트: 기존 /api/chart 로 금 선물(GC=F) 일봉을 받는다. (6개월)
async function lazyGoldChart() {
  const r = lazy.refs;
  if (!lazy.gChart) {
    lazy.gChart = LightweightCharts.createChart(r.gChartBox, {
      autoSize: true,
      layout: { background: { type: 'solid', color: 'transparent' }, textColor: '#8ba396', fontSize: 11 },
      grid: { vertLines: { color: 'rgba(34,48,41,0.4)' }, horzLines: { color: 'rgba(34,48,41,0.4)' } },
      rightPriceScale: { borderColor: '#223029' },
      timeScale: { borderColor: '#223029', rightOffset: 2 },
      crosshair: { mode: 0 }, handleScroll: false, handleScale: false,
    });
    lazy.gCandle = lazy.gChart.addCandlestickSeries({
      upColor: '#2ebd85', downColor: '#f6465c', borderVisible: false, wickUpColor: '#2ebd85', wickDownColor: '#f6465c',
      lastValueVisible: false, priceLineVisible: false, priceFormat: { type: 'price', precision: 0, minMove: 1 },
    });
  }
  try {
    const res = await fetch('/api/chart?symbol=GC%3DF&range=6mo&interval=1d');
    const d = await res.json();
    if (!res.ok || !d.series || !d.series.length) throw new Error(d.error || '일봉 없음');
    lazy.gCandle.setData(d.series.map((x) => ({ time: x.time, open: x.open, high: x.high, low: x.low, close: x.close })));
    lazy.gChart.timeScale().fitContent();
    lazy.gDailyAt = Date.now();
    r.gChartBox.classList.remove('nodata');
  } catch (e) {
    lazy.gCandle.setData([]);
    r.gChartBox.classList.add('nodata');
    r.gChartBox.dataset.msg = '차트 데이터 없음';
  }
}

function lazyGoldOpened() {
  lazyRenderGold();
  lazyGoldTokens();
  lazyGoldChart();
}
function lazyGoldTick() {
  if (!lazy.goldOpen || state.tab !== 'lazy' || document.hidden) return;
  lazyGoldTokens();
  if (Date.now() - lazy.gDailyAt > 5 * 60 * 1000) lazyGoldChart();
}

function lazyOnShow() {
  coinLoadPrices(true);
  if (!lazy.loaded) {
    lazy.loaded = true;
    lazyLoadSignal();
  } else {
    lazyTick(true);
  }
}
function lazyTick(force) {
  if (state.tab !== 'lazy' || document.hidden || !lazy.loaded) return;
  coinLoadPrices(force);
  if (!force && Date.now() - lazy.at < 55000) return;
  lazyLoadSignal();
}
function lazyStart() {
  setInterval(lazyTick, 60000);
  setInterval(lazyGoldTick, 15000);
}


// ---- 자산배분 탭 (내 구성 / 강환국 엄마 버전 11~4월·5~10월) ---------------------
// 예수금과 보유 종목(평가금액 또는 주수)을 넣으면 총 자산 = 보유 평가금액 합 + 예수금 으로 잡고,
// 목표 비중대로 ETF별 목표 주수와 "몇 주 사고 팔지"를 계산한다. (예수금만 넣으면 첫 매수 계산)
// 시세는 기존 /api/chart (야후 파이낸스, 코드.KS) 를 그대로 쓴다. 서버 수정 없음.
// 엄마 버전 비중 출처: 마켓위자드스쿨 제3회 동창회 슬라이드 "종합 자산배분"(2026-11-09 촬영).
// 같은 코드로 '원화(ISA·연금)' 탭과 '달러(직접투자)' 탭 두 개를 만든다. 설정(CFG)만 다르다.
const ETFS_KR = {
  nas:   { name: 'KODEX 미국나스닥100',         code: '379810', group: '주식 · 미국(나스닥100)' },
  us:    { name: 'TIGER 미국S&P500',            code: '360750', group: '주식 · 미국(S&P500)' },
  kr:    { name: 'KODEX 200',                   code: '069500', group: '주식 · 한국' },
  cn:    { name: 'KODEX 차이나CSI300',          code: '283580', group: '주식 · 중국' },
  kbond: { name: 'RISE KIS 국고채30년Enhanced', code: '385560', group: '채권 · 한국' },
  ubond: { name: 'PLUS 미국채30년액티브',       code: '464470', group: '채권 · 미국' },
  gold:  { name: 'ACE KRX금현물',               code: '411060', group: '금' },
};
// 5~10월 "원화/달러화 현금" 칸에 넣을 수 있는 파킹형 ETF 후보 (야후에서 시세가 확인된 것만).
// 총보수·분배 방식은 2026-07~10월 자료 기준이라 달라졌을 수 있다. 추천이 아니라 비교용 후보 목록이다.
const CASH_KR = {
  krw: { label: '원화 현금', def: '423160', list: [
    ['459580', 'KODEX CD금리액티브(합성)', '월분배 · 총보수 0.02%'],
    ['423160', 'KODEX KOFR금리액티브(합성)', '분배형 · 총보수 0.05%'],
    ['449170', 'TIGER KOFR금리액티브(합성)', '총보수 0.03%'],
    ['479520', 'RISE KOFR금리액티브(합성)', ''],
  ] },
  usd: { label: '달러화 현금', def: '456610', list: [
    ['456610', 'TIGER 미국달러SOFR금리액티브(합성)', '재투자형 · 총보수 0.05% · 환율 영향'],
    ['456880', 'ACE 미국달러SOFR금리(합성)', '재투자형 · 총보수 0.05% · 환율 영향'],
    ['455030', 'KODEX 미국달러SOFR금리액티브(합성)', '월배당 · 환율 영향'],
    ['455960', 'RISE 미국달러SOFR금리액티브(합성)', '환율 영향'],
  ] },
};
const MODES_KR = {
  mine: {
    label: '내 구성',
    note: '지금 쓰는 구성 (주식 50 · 미국 장기채 20 · 금 30)',
    rows: [['nas', 17], ['kr', 17], ['cn', 16], ['ubond', 20], ['gold', 30]],
    cash: [],
  },
  winter: {
    label: '11~4월 50',
    rows: [['us', 100 / 6], ['kr', 100 / 6], ['cn', 100 / 6], ['kbond', 12.5], ['ubond', 12.5], ['gold', 25]],
    cash: [],
  },
  summer: {
    label: '5~10월 25',
    rows: [['us', 8.5], ['kr', 8.5], ['cn', 8], ['kbond', 12.5], ['ubond', 12.5], ['gold', 25]],
    cash: [['usd', 12.5], ['krw', 12.5]],
  },
};

const ETFS_US = {
  us:   { name: 'Vanguard S&P 500 ETF',                  code: 'VOO',  group: '주식 · 미국(S&P500)' },
  kr:   { name: 'iShares MSCI South Korea ETF',          code: 'EWY',  group: '주식 · 한국' },
  cn:   { name: 'Xtrackers Harvest CSI 300 China A',     code: 'ASHR', group: '주식 · 중국' },
  ubond:{ name: 'iShares 20+ Year Treasury Bond ETF',    code: 'TLT',  group: '채권 · 미국 장기채' },
  gold: { name: 'SPDR Gold MiniShares',                  code: 'GLDM', group: '금' },
};
// 한국 국고채30년은 미국 상장 ETF가 없어, 채권 25%를 미국 장기채(TLT) 한 종목으로 합쳤다.
const CASH_US = {
  usd: { label: '달러 현금', def: 'SGOV', list: [
    ['SGOV', 'iShares 0-3 Month Treasury Bond ETF', '월분배 · 총보수 0.09%'],
    ['BIL',  'SPDR 1-3 Month T-Bill ETF',            '월분배 · 총보수 0.1356%'],
    ['SHV',  'iShares Short Treasury Bond ETF',      '월분배 · 총보수 0.15%'],
    ['USFR', 'WisdomTree Floating Rate Treasury ETF','월분배 · 총보수 0.15%'],
  ] },
};
const MODES_US = {
  winter: {
    label: '11~4월 50',
    rows: [['us', 100 / 6], ['kr', 100 / 6], ['cn', 100 / 6], ['ubond', 25], ['gold', 25]],
    cash: [],
  },
  summer: {
    label: '5~10월 25',
    rows: [['us', 8.5], ['kr', 8.5], ['cn', 8], ['ubond', 25], ['gold', 25]],
    cash: [['usd', 25]],
  },
};
function allocMake(CFG) {
const ALLOC_ETFS = CFG.etfs;
const ALLOC_CASH = CFG.cash;
// 키가 'c:종목코드' 인 것은 파킹형 ETF. (보유 주수는 종목코드로 저장하므로 ETF를 바꿔도 섞이지 않는다)
function allocInfo(key) {
  if (ALLOC_ETFS[key]) return ALLOC_ETFS[key];
  const code = String(key).slice(2);
  for (const slot of Object.values(ALLOC_CASH)) {
    const f = slot.list.find((x) => x[0] === code);
    if (f) return { name: f[1], code, group: '현금 대용 · 파킹형' };
  }
  return { name: '파킹형 ETF ' + code, code, group: '현금 대용 · 직접 입력' };
}
const ALLOC_MODES = CFG.modes;
const ALLOC_LS = CFG.ls;
const alloc = {
  mode: CFG.defMode,
  deposit: 0,        // 예수금
  totalEval: 0,      // 총 평가금액(보유 종목 합계) 직접 입력값 — 종목별 보유를 안 넣었을 때만 사용
  hold: {},          // key -> 보유 주수
  holdVal: {},       // key -> 보유 평가금액(원) : 직접 입력했을 때만. 있으면 평가금액은 이 값을 쓴다
  price: {},         // key -> { v, t, manual }
  redis: true,       // 남은 돈으로 1주씩 더 사서 비중 맞추기
  cashSel: Object.assign({}, CFG.cashSel), // 현금 칸에 고른 ETF 종목코드 ('' = 선택 안 함, 금액만 표시)
  fx: { v: null, manual: false, src: '' }, // 원/달러 환율 (달러 탭에서만 사용)
  holdWon: {}, // key -> 원화로 직접 넣은 종목 평가금액 (달러 탭: 환율로 달러 환산해서 holdVal 에 반영)
  evalSrc: 'usd', evalWon: 0, depSrc: 'usd', depWon: 0, // 원·달러 중 어느 칸에 직접 넣었는지와 원화 입력값
  seq: 0, at: 0, loaded: false, refs: {},
};
try {
  const sv = JSON.parse(localStorage.getItem(ALLOC_LS) || 'null');
  if (sv) {
    if (ALLOC_MODES[sv.mode]) alloc.mode = sv.mode;
    if (sv.deposit > 0) alloc.deposit = sv.deposit;
    if (sv.totalEval > 0) alloc.totalEval = sv.totalEval;
    if (sv.hold && typeof sv.hold === 'object') alloc.hold = sv.hold;
    if (sv.holdVal && typeof sv.holdVal === 'object') alloc.holdVal = sv.holdVal;
    if (typeof sv.redis === 'boolean') alloc.redis = sv.redis;
    if (sv.holdWon && typeof sv.holdWon === 'object') alloc.holdWon = sv.holdWon;
    if (sv.evalSrc === 'won' && sv.evalWon > 0) { alloc.evalSrc = 'won'; alloc.evalWon = sv.evalWon; }
    if (sv.depSrc === 'won' && sv.depWon > 0) { alloc.depSrc = 'won'; alloc.depWon = sv.depWon; }
    if (sv.fxManual > 0) alloc.fx = { v: sv.fxManual, manual: true, src: '직접 입력' };
    if (sv.cashVer === 2 && sv.cashSel && typeof sv.cashSel === 'object') {
      for (const k of Object.keys(CFG.cashSel)) if (typeof sv.cashSel[k] === 'string' && (sv.cashSel[k] === '' || CFG.codeRe.test(sv.cashSel[k]))) alloc.cashSel[k] = sv.cashSel[k];
    }
  }
} catch (_) {}
function allocSave() {
  try { localStorage.setItem(ALLOC_LS, JSON.stringify({ mode: alloc.mode, deposit: alloc.deposit, totalEval: alloc.totalEval, hold: alloc.hold, holdVal: alloc.holdVal, redis: alloc.redis, cashSel: alloc.cashSel, cashVer: 2, holdWon: alloc.holdWon, evalSrc: alloc.evalSrc, evalWon: alloc.evalWon, depSrc: alloc.depSrc, depWon: alloc.depWon, fxManual: alloc.fx.manual ? alloc.fx.v : 0 })); } catch (_) {}
}

// 순수 계산: rows=[{key,w}], prices={key:price}, total=총 자산
// 각 종목 목표금액 = total*w/100. 내림으로 주수를 정하고, redis 가 true 면 남은 돈으로
// "목표보다 가장 모자란 종목"부터 1주씩 더 산다. (w=0 인 줄은 목표 0주)
function allocCalc(rows, prices, total, redis) {
  const out = rows.map((r) => {
    const price = prices[r.key];
    const target = total * r.w / 100;
    const ok = price > 0;
    return { key: r.key, w: r.w, price: ok ? price : null, target, shares: ok ? Math.floor(target / price) : 0 };
  });
  const budget = out.reduce((a, o) => a + o.target, 0);
  const spent = () => out.reduce((a, o) => a + (o.price ? o.shares * o.price : 0), 0);
  if (redis) {
    for (let guard = 0; guard < 5000; guard++) {
      const left = budget - spent();
      let best = null;
      for (const o of out) {
        if (!(o.w > 0) || !o.price || o.price > left + 1e-9) continue;
        const gap = o.target - o.shares * o.price; // 클수록 목표에 모자람
        if (!best || gap > best.gap) best = { o, gap };
      }
      if (!best) break;
      best.o.shares += 1;
    }
  }
  return { rows: out, budget, spent: spent(), left: budget - spent() };
}

// 금액 칸 옆에 단위(원/달러)를 붙인다. (칸 안 오른쪽에 표시, 입력과는 별개)
function allocU(unit, inputHtml) { return `<span class="unit-wrap"><span class="unit-in" data-unit="${unit}">${inputHtml}</span>${unit === '원' ? '<small class="kr-amt"></small>' : ''}</span>`; }
// 원 금액을 한글로 읽어 준다: 300000000 → "3억 원", 33481700 → "3,348만 원", 30000000 → "3천만 원", 123456789 → "1억 2,345만 원"
function allocKoreanWon(n) {
  n = Math.round(n);
  if (!(n >= 10000)) return '';
  const eok = Math.floor(n / 1e8), man = Math.floor((n % 1e8) / 1e4), rest = n % 1e4;
  const parts = [];
  if (eok > 0) parts.push(eok.toLocaleString('en-US') + '억');
  if (man > 0) parts.push(man % 1000 === 0 && man < 10000 ? (man / 1000) + '천만' : man.toLocaleString('en-US') + '만');
  if (n < 100000 && rest > 0) parts.push(rest.toLocaleString('en-US')); // 10만 미만은 나머지도 읽어 준다
  return parts.join(' ') + ' 원';
}
function allocKrAll() {
  const root = alloc.refs.list && alloc.refs.list.closest('.alloc-panel');
  if (!root) return;
  root.querySelectorAll('.unit-in[data-unit="원"]').forEach((w) => {
    const inp = w.querySelector('input'), sm = w.parentElement.querySelector('.kr-amt');
    if (!inp || !sm) return;
    sm.textContent = allocKoreanWon(allocParseNum(inp.value));
  });
}
// 금액 칸에 숫자를 치는 동안 천 단위 쉼표를 바로 넣는다. (커서 위치는 숫자 개수 기준으로 유지)
const ALLOC_MONEY_ROLES = new Set(['eval', 'evalWon', 'deposit', 'depWon', 'val', 'valWon']);
function allocCommaFormat(inp) {
  const raw = inp.value;
  const caret = inp.selectionStart == null ? raw.length : inp.selectionStart;
  const digitsBefore = raw.slice(0, caret).replace(/[^\d]/g, '').length;
  const hadDot = raw.indexOf('.');
  let intPart = (hadDot >= 0 ? raw.slice(0, hadDot) : raw).replace(/[^\d]/g, '');
  const decPart = hadDot >= 0 ? raw.slice(hadDot + 1).replace(/[^\d]/g, '') : null;
  intPart = intPart.replace(/^0+(?=\d)/, '');
  const out = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (decPart != null ? '.' + decPart : '');
  if (out === raw) return;
  inp.value = out;
  let seen = 0, pos = out.length;
  if (digitsBefore === 0) pos = 0;
  else for (let i = 0; i < out.length; i++) { if (/\d/.test(out[i])) seen++; if (seen === digitsBefore) { pos = i + 1; break; } }
  try { inp.setSelectionRange(pos, pos); } catch (_) {}
}
function allocParseNum(str) {
  const n = parseFloat(String(str == null ? '' : str).replace(/[^\d.]/g, ''));
  return isFinite(n) ? n : 0;
}
function allocWon(v) { return v == null || !isFinite(v) ? '—' : CFG.fmt(v); }
function allocPriceOf(key) { const p = alloc.price[key]; return p && p.v > 0 ? p.v : null; }
// 보유: 평가금액을 직접 넣었으면 그 값, 아니면 주수×현재가. sh 는 매수/매도 수량 계산에 쓰는 주수.
function allocHeld(key) {
  const price = allocPriceOf(key);
  const hv = alloc.holdVal[key];
  if (hv > 0) return { val: hv, sh: price ? Math.round(hv / price) : null, any: true };
  const sh = alloc.hold[key] || 0;
  return { val: price ? sh * price : (sh ? null : 0), sh, any: sh > 0 };
}
function allocRowKeys() {
  const mode = ALLOC_MODES[alloc.mode];
  const keys = mode.rows.map(([k, w]) => ({ key: k, w, extra: false }));
  const slots = []; // 종목을 고르지 않은 현금 칸 (금액만 표시)
  mode.cash.forEach(([slot, w]) => {
    const code = alloc.cashSel[slot];
    if (code) keys.push({ key: 'c:' + code, w, extra: false, slot });
    else slots.push({ slot, w });
  });
  const heldKeys = new Set([...Object.keys(alloc.hold), ...Object.keys(alloc.holdVal)]);
  for (const k of heldKeys) {
    if (keys.some((x) => x.key === k)) continue;
    if ((alloc.hold[k] || 0) > 0 || (alloc.holdVal[k] || 0) > 0) keys.push({ key: k, w: 0, extra: true }); // 이 구성에 없는 보유 종목 = 목표 0 (정리)
  }
  keys.slots = slots;
  return keys;
}

function buildAllocPanel(sec) {
  const wrap = document.createElement('div');
  wrap.className = 'coin-panel alloc-panel';
  wrap.innerHTML = `
    <div class="alloc-top-controls">
      <div class="toggle" data-ref="modeToggle" role="group" aria-label="구성 선택">
        ${Object.keys(CFG.modes).map((k) => `<button data-mode="${k}">${CFG.modes[k].label}</button>`).join('')}
      </div>
      <span class="alloc-season" data-ref="seasonNote"></span>
    </div>
    <div class="card alloc-input-card">
      ${CFG.fx ? `
      <div class="alloc-fxline">환율 <input class="alloc-fx" data-role="fx" inputmode="decimal" autocomplete="off" aria-label="원/달러 환율" /> 원/달러 <span class="alloc-note" data-ref="fxNote">불러오는 중…</span></div>
      <div class="alloc-total-label">총 평가금액 (보유 종목 합계) · 원 또는 달러 중 한 곳만 입력
        <div class="alloc-pair">
          ${allocU('원', '<input class="alloc-total" data-role="evalWon" inputmode="numeric" placeholder="원화" autocomplete="off" />')}
          ${allocU('달러', '<input class="alloc-total" data-role="eval" inputmode="numeric" placeholder="달러" autocomplete="off" />')}
        </div>
      </div>
      <div class="alloc-total-label">예수금 (남은 현금) · 원 또는 달러 중 한 곳만 입력
        <div class="alloc-pair">
          ${allocU('원', '<input class="alloc-total" data-role="depWon" inputmode="numeric" placeholder="원화" autocomplete="off" />')}
          ${allocU('달러', '<input class="alloc-total" data-role="deposit" inputmode="numeric" placeholder="달러" autocomplete="off" />')}
        </div>
      </div>` : `
      <label class="alloc-total-label">총 평가금액 (보유 종목 합계) · ${CFG.unit}
        ${allocU(CFG.unit, `<input class="alloc-total" data-role="eval" inputmode="numeric" placeholder="${CFG.phEval}" autocomplete="off" />`)}
      </label>
      <label class="alloc-total-label">예수금 (남은 현금) · ${CFG.unit}
        ${allocU(CFG.unit, `<input class="alloc-total" data-role="deposit" inputmode="numeric" placeholder="${CFG.phDep}" autocomplete="off" />`)}
      </label>`}
      <div class="alloc-hint"><b>총 평가금액 + 예수금 = 총 자산</b>입니다. 총 평가금액만 넣으면 종목별 <b>목표 주수</b>가 나오니 지금 들고 있는 주수와 비교하세요. 종목마다 보유 주수(또는 평가금액)를 넣으면 "몇 주 사고 팔지"를 자동으로 계산하고, 이때 총 평가금액은 종목 합계로 자동 계산됩니다.</div>
      <label class="alloc-check"><input type="checkbox" data-role="redis" /> 남은 돈으로 1주씩 더 사서 비중 맞추기</label>
      <div class="alloc-sum" data-ref="sum"></div>
    </div>
    <div class="alloc-list" data-ref="list"></div>
    <div class="alloc-status" data-ref="status"></div>
    <div class="lazy-disclaimer">${CFG.disclaimer} 시세는 야후 파이낸스 값으로 지연될 수 있으니 주문 전 증권사 앱의 현재가를 확인하세요. 현재가 칸을 직접 고치면 그 값으로 계산합니다. 입력한 값은 이 기기 브라우저에만 저장됩니다.</div>
  `;
  sec.appendChild(wrap);
  wrap.querySelectorAll('[data-ref]').forEach((el) => { alloc.refs[el.dataset.ref] = el; });
  const r = alloc.refs;
  wrap.addEventListener('input', (e) => {
    const inp = e.target;
    if (inp && inp.matches && inp.matches('input[data-role]') && ALLOC_MONEY_ROLES.has(inp.dataset.role)) allocCommaFormat(inp);
    allocKrAll();
  }, true); // 캡처 단계: 아래 계산용 입력 처리보다 먼저 쉼표를 넣는다
  const depEl = wrap.querySelector('[data-role="deposit"]');
  const evalEl = wrap.querySelector('[data-role="eval"]');
  alloc.refs.evalEl = evalEl;
  evalEl.value = alloc.totalEval > 0 ? alloc.totalEval.toLocaleString('en-US') : '';
  evalEl.addEventListener('input', () => { alloc.totalEval = allocParseNum(evalEl.value); alloc.evalSrc = 'usd'; alloc.evalWon = 0; allocSave(); allocUpdate(); });
  evalEl.addEventListener('blur', () => allocUpdate());
  if (CFG.fx) {
    const evalWonEl = wrap.querySelector('[data-role="evalWon"]');
    const depWonEl = wrap.querySelector('[data-role="depWon"]');
    const fxEl = wrap.querySelector('[data-role="fx"]');
    alloc.refs.evalWonEl = evalWonEl; alloc.refs.depWonEl = depWonEl; alloc.refs.fxEl = fxEl;
    evalWonEl.addEventListener('input', () => { alloc.evalWon = Math.round(allocParseNum(evalWonEl.value)); alloc.evalSrc = alloc.evalWon > 0 ? 'won' : 'usd'; if (alloc.evalSrc === 'usd') alloc.totalEval = 0; allocSave(); allocUpdate(); });
    depWonEl.addEventListener('input', () => { alloc.depWon = Math.round(allocParseNum(depWonEl.value)); alloc.depSrc = alloc.depWon > 0 ? 'won' : 'usd'; if (alloc.depSrc === 'usd') alloc.deposit = 0; allocSave(); allocUpdate(); });
    evalWonEl.addEventListener('blur', () => allocUpdate());
    depWonEl.addEventListener('blur', () => allocUpdate());
    fxEl.addEventListener('input', () => { const n = allocParseNum(fxEl.value); alloc.fx = n > 0 ? { v: n, manual: true, src: '직접 입력' } : { v: null, manual: false, src: '' }; allocSave(); allocUpdate(); });
    fxEl.addEventListener('blur', () => { if (!(allocParseNum(fxEl.value) > 0)) allocFetchFx().then(() => allocUpdate()); else allocUpdate(); });
  }
  const redisEl = wrap.querySelector('[data-role="redis"]');
  depEl.value = alloc.deposit > 0 ? alloc.deposit.toLocaleString('en-US') : '';
  redisEl.checked = alloc.redis;

  r.modeToggle.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-mode]');
    if (!b) return;
    alloc.mode = b.dataset.mode;
    allocSave();
    allocBuildRows();
    allocUpdate();
  });
  depEl.addEventListener('input', () => { alloc.deposit = allocParseNum(depEl.value); alloc.depSrc = 'usd'; alloc.depWon = 0; allocSave(); allocUpdate(); });
  depEl.addEventListener('blur', () => { depEl.value = alloc.deposit > 0 ? alloc.deposit.toLocaleString('en-US') : ''; });
  redisEl.addEventListener('change', () => { alloc.redis = redisEl.checked; allocSave(); allocUpdate(); });
  r.list.addEventListener('input', (e) => {
    const inp = e.target.closest('input[data-role]');
    if (!inp) return;
    const key = inp.closest('[data-key]').dataset.key;
    const role = inp.dataset.role;
    if (role === 'hold') {
      const n = Math.floor(allocParseNum(inp.value));
      if (n > 0) alloc.hold[key] = n; else delete alloc.hold[key];
      delete alloc.holdVal[key]; delete alloc.holdWon[key]; // 주수를 직접 넣으면 평가금액은 주수×현재가로 다시 계산
      allocSave();
    } else if (role === 'val') {
      const n = Math.round(allocParseNum(inp.value));
      if (n > 0) alloc.holdVal[key] = n; else delete alloc.holdVal[key];
      delete alloc.hold[key]; delete alloc.holdWon[key];
      allocSave();
    } else if (role === 'valWon') {
      const n = Math.round(allocParseNum(inp.value));
      if (n > 0) alloc.holdWon[key] = n; else { delete alloc.holdWon[key]; delete alloc.holdVal[key]; }
      delete alloc.hold[key];
      allocSave();
    } else if (role === 'price') {
      const n = allocParseNum(inp.value);
      alloc.price[key] = n > 0 ? { v: n, manual: true } : { v: null, manual: false }; // 비우면 다음 갱신 때 시세로 복귀
    }
    allocUpdate();
  });
  r.list.addEventListener('change', (e) => {
    const sel = e.target.closest('select[data-slot]');
    if (!sel) return;
    const slot = sel.dataset.slot;
    if (sel.value === '__custom') {
      const code = (window.prompt(CFG.promptMsg, '') || '').trim().toUpperCase();
      if (!CFG.codeRe.test(code)) { allocBuildRows(); return; }
      alloc.cashSel[slot] = code;
    } else {
      alloc.cashSel[slot] = sel.value;
    }
    allocSave();
    allocBuildRows();
    allocUpdate();
    allocFetchPrices();
  });
  r.list.addEventListener('focusout', (e) => {
    const inp = e.target.closest('input[data-role]');
    if (inp && inp.dataset.role !== 'hold') allocUpdate(); // 포커스가 빠지면 천 단위 쉼표로 정리
  });
  allocBuildRows();
  allocUpdate();
}

function allocBuildRows() {
  const r = alloc.refs;
  const mode = ALLOC_MODES[alloc.mode];
  r.modeToggle.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.mode === alloc.mode));
  const m = new Date().getMonth() + 1;
  const nowMode = m >= 5 && m <= 10 ? 'summer' : 'winter';
  r.seasonNote.textContent = alloc.mode === 'mine' ? mode.note : (nowMode === alloc.mode ? '지금 시기 (주식 비중 ' + (nowMode === 'winter' ? '50' : '25') + '%)' : `지금은 ${ALLOC_MODES[nowMode].label} 시기`);
  const keyRows = allocRowKeys();
  const rowsHtml = keyRows.map(({ key, w, extra, slot }) => {
    const e = allocInfo(key);
    let picker = '';
    if (slot) {
      const def = ALLOC_CASH[slot];
      const cur = alloc.cashSel[slot];
      const known = def.list.some((x) => x[0] === cur);
      const opts = def.list.map(([c, n, note]) => `<option value="${c}"${c === cur ? ' selected' : ''}>${coinEsc(n)} (${c})</option>`).join('') +
        (!known && cur ? `<option value="${cur}" selected>직접 입력 (${cur})</option>` : '') +
        '<option value="">선택 안 함 (금액만)</option><option value="__custom">${CFG.customLabel}</option>';
      const note = (def.list.find((x) => x[0] === cur) || [])[2] || '';
      picker = `<select class="alloc-pick" data-slot="${slot}" aria-label="${def.label} ETF 선택">${opts}</select>` + (note ? `<span class="alloc-sub">${coinEsc(note)}</span>` : '');
    }
    return `
    <div class="card alloc-row${extra ? ' alloc-extra' : ''}${slot ? ' alloc-cashetf' : ''}" data-key="${key}">
      <div class="alloc-row-top">
        <div><b>${slot ? coinEsc(ALLOC_CASH[slot].label) + ' · ' : ''}${coinEsc(e.name)}</b><span class="alloc-sub">${coinEsc(e.group)} · ${e.code}${extra ? ' · 이 구성에 없음 → 전량 정리' : ''}</span></div>
        <span class="alloc-w">${w.toFixed(1)}%</span>
      </div>
      ${picker}
      <div class="alloc-grid">
        <label>현재가 (${CFG.unit})${allocU(CFG.unit, '<input data-role="price" inputmode="decimal" autocomplete="off" />')}</label>
        <label>보유 주수<input data-role="hold" inputmode="numeric" placeholder="0" autocomplete="off" /></label>
        ${CFG.fx ? '<label>보유 평가금액 (원)' + allocU('원', '<input data-role="valWon" inputmode="numeric" placeholder="0" autocomplete="off" />') + '</label>' : ''}
        <label>보유 평가금액 (${CFG.unit})${allocU(CFG.unit, '<input data-role="val" inputmode="numeric" placeholder="0" autocomplete="off" />')}</label>
        <div>현재 비중<b data-ref="cur">—</b></div>
        <div>목표 금액<b data-ref="amt">—</b></div>
        <div>목표 주수<b data-ref="tgt">—</b></div>
      </div>
      <div class="alloc-buy" data-ref="buy"></div>
    </div>`;
  }).join('');
  const cashHtml = (keyRows.slots || []).map(({ slot, w }) => {
    const def = ALLOC_CASH[slot];
    const opts = def.list.map(([c, n]) => `<option value="${c}">${coinEsc(n)} (${c})</option>`).join('') + '<option value="" selected>선택 안 함 (금액만)</option><option value="__custom">${CFG.customLabel}</option>';
    return `
    <div class="card alloc-row alloc-cash" data-cash="${slot}">
      <div class="alloc-row-top">
        <div><b>${def.label}</b><span class="alloc-sub">ETF를 고르면 주수까지 계산합니다</span></div>
        <span class="alloc-w">${w.toFixed(1)}%</span>
      </div>
      <select class="alloc-pick" data-slot="${slot}" aria-label="${def.label} ETF 선택">${opts}</select>
      <div class="alloc-grid"><div>보관 금액<b data-ref="amt">—</b></div></div>
    </div>`;
  }).join('');
  r.list.innerHTML = rowsHtml + cashHtml;
  allocFillPrices(true);
  allocFillHold();
}

// 현재가 칸 채우기 (포커스 중이거나 사용자가 직접 고친 칸은 건드리지 않는다)
function allocFillPrices(force) {
  const r = alloc.refs;
  r.list.querySelectorAll('.alloc-row[data-key]').forEach((row) => {
    const inp = row.querySelector('input[data-role="price"]');
    const p = alloc.price[row.dataset.key];
    if (document.activeElement === inp) return;
    if (p && p.v > 0) inp.value = p.v.toLocaleString('en-US', { maximumFractionDigits: 2 });
    else if (force || (p && p.err)) { inp.value = ''; inp.placeholder = p && p.err ? '직접 입력' : '불러오는 중…'; }
  });
}
// 보유 주수·평가금액 칸 동기화 (입력 중인 칸은 건드리지 않는다)
function allocFillHold() {
  const r = alloc.refs;
  r.list.querySelectorAll('.alloc-row[data-key]').forEach((row) => {
    const key = row.dataset.key;
    const hEl = row.querySelector('input[data-role="hold"]');
    const vEl = row.querySelector('input[data-role="val"]');
    const h = allocHeld(key);
    if (document.activeElement !== hEl) hEl.value = alloc.hold[key] > 0 ? String(alloc.hold[key]) : (h.sh > 0 ? '≈' + h.sh : '');
    if (document.activeElement !== vEl) vEl.value = h.val > 0 ? Math.round(h.val).toLocaleString('en-US') : '';
    const wEl = row.querySelector('input[data-role="valWon"]');
    if (wEl && document.activeElement !== wEl) {
      const fxv = alloc.fx && alloc.fx.v > 0 ? alloc.fx.v : 0;
      wEl.value = alloc.holdWon[key] > 0 ? alloc.holdWon[key].toLocaleString('en-US') : (h.val > 0 && fxv > 0 ? Math.round(h.val * fxv).toLocaleString('en-US') : '');
    }
  });
}

function allocUpdate() {
  const r = alloc.refs;
  if (!r.list) return;
  if (CFG.fx) { // 원화로 넣은 칸은 환율로 달러로 바꿔서 계산한다 (환율이 바뀌면 달러 값도 따라 바뀜)
    const fxv = alloc.fx && alloc.fx.v > 0 ? alloc.fx.v : 0;
    if (alloc.evalSrc === 'won') alloc.totalEval = fxv > 0 ? alloc.evalWon / fxv : 0;
    if (alloc.depSrc === 'won') alloc.deposit = fxv > 0 ? alloc.depWon / fxv : 0;
    for (const k of Object.keys(alloc.holdWon)) { if (fxv > 0) alloc.holdVal[k] = alloc.holdWon[k] / fxv; }
  }
  const mode = ALLOC_MODES[alloc.mode];
  const keyRows = allocRowKeys();
  const prices = {};
  keyRows.forEach(({ key }) => { prices[key] = allocPriceOf(key); });
  const held = {};
  let holdTotal = 0;
  let unknown = false;
  keyRows.forEach(({ key }) => {
    held[key] = allocHeld(key);
    if (held[key].val == null) unknown = true; else holdTotal += held[key].val;
  });
  const anyHeld = keyRows.some(({ key }) => held[key].any);
  const allHeld = keyRows.filter((x) => !x.extra).every(({ key }) => held[key].any);
  // 총 평가금액을 직접 넣었으면 그 값이 우선. 안 넣고 종목별 보유만 넣었으면 종목 합계를 쓴다.
  const typedEval = alloc.totalEval > 0;
  if (typedEval) holdTotal = alloc.totalEval;
  // 종목별 보유를 다 넣지 않았으면(총 평가금액만, 또는 일부만) 보유가 없는 종목은 목표 주수만 보여 준다
  const evalOnly = typedEval && !allHeld;
  const autoSum = !typedEval && anyHeld; // 총 평가금액 칸을 종목 합계로 자동 표시
  const ev = r.evalEl;
  if (ev) {
    ev.readOnly = false;
    ev.classList.toggle('alloc-auto', autoSum);
    if (document.activeElement !== ev) ev.value = typedEval ? alloc.totalEval.toLocaleString('en-US') : (autoSum && holdTotal > 0 ? Math.round(holdTotal).toLocaleString('en-US') : '');
  }
  if (CFG.fx) allocFillFx(typedEval ? alloc.totalEval : (autoSum ? holdTotal : 0));
  const total = holdTotal + alloc.deposit;
  const cashW = mode.cash.reduce((a, [, w]) => a + w, 0);
  const cashAmt = total * cashW / 100;
  const calc = allocCalc(keyRows.map(({ key, w }) => ({ key, w })), prices, total, alloc.redis);

  let buyTotal = 0, sellTotal = 0;
  calc.rows.forEach((o) => {
    const row = r.list.querySelector(`.alloc-row[data-key="${o.key}"]`);
    if (!row) return;
    const cur = row.querySelector('[data-ref="cur"]');
    const amt = row.querySelector('[data-ref="amt"]');
    const tgt = row.querySelector('[data-ref="tgt"]');
    const buy = row.querySelector('[data-ref="buy"]');
    const hv = held[o.key];
    cur.textContent = total > 0 && hv.val != null ? (hv.val / total * 100).toFixed(1) + '%' : '—';
    amt.textContent = total > 0 ? allocWon(o.target) : '—';
    if (!(total > 0)) { tgt.textContent = '—'; buy.textContent = ''; buy.className = 'alloc-buy'; return; }
    if (!o.price) { tgt.textContent = '시세 필요'; buy.textContent = '현재가를 입력하세요'; buy.className = 'alloc-buy none'; return; }
    tgt.textContent = o.shares.toLocaleString('ko-KR') + '주';
    if (evalOnly && !hv.any) { buy.className = 'alloc-buy target'; buy.textContent = `목표 ${o.shares.toLocaleString('ko-KR')}주 보유 (지금 주수와 비교)`; return; }
    const sh = hv.sh || 0;
    const d = o.shares - sh;
    const cost = Math.abs(d) * o.price;
    if (d > 0) { buyTotal += cost; buy.className = 'alloc-buy up'; buy.textContent = `${d.toLocaleString('ko-KR')}주 매수 · 약 ${allocWon(cost)}`; }
    else if (d < 0) { sellTotal += cost; buy.className = 'alloc-buy down'; buy.textContent = `${(-d).toLocaleString('ko-KR')}주 매도 · 약 ${allocWon(cost)}`; }
    else { buy.className = 'alloc-buy none'; buy.textContent = sh > 0 ? '유지 (이미 목표 주수)' : '0주'; }
  });
  r.list.querySelectorAll('.alloc-cash').forEach((row) => {
    const w = (mode.cash.find((c) => c[0] === row.dataset.cash) || [0, 0])[1];
    row.querySelector('[data-ref="amt"]').textContent = total > 0 ? allocWon(total * w / 100) : '—';
  });
  allocFillHold();

  if (!(total > 0)) {
    r.sum.textContent = '총 평가금액과 예수금을 입력하면 주수가 계산됩니다.';
  } else {
    const after = alloc.deposit + sellTotal - buyTotal;
    r.sum.innerHTML =
      `총 자산 <b>${allocWon(total)}</b> <span class="alloc-note">(총 평가금액 ${allocWon(holdTotal)} + 예수금 ${allocWon(alloc.deposit)})</span>` +
      (evalOnly
        ? `<br>종목별 <b>목표 주수</b>를 아래에서 확인하세요. 지금 주수와의 차이가 사고팔 주수입니다.` + (cashW > 0 ? ` <span class="alloc-note">(현금 비중 목표 ${allocWon(cashAmt)})</span>` : '')
        : `<br>사야 할 금액 <b>${allocWon(buyTotal)}</b> · 팔아서 생기는 금액 <b>${allocWon(sellTotal)}</b>` +
          `<br>거래 후 현금 약 <b>${allocWon(after)}</b>` + (cashW > 0 ? ` <span class="alloc-note">(이 중 현금 비중 목표 ${allocWon(cashAmt)})</span>` : '')) +
      (unknown || calc.rows.some((o) => !o.price) ? ' <span class="coin-delay">일부 시세 없음</span>' : '');
  }
  const t = alloc.at ? new Date(alloc.at) : null;
  const hh = t ? `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}` : null;
  const failN = Object.values(alloc.price).filter((x) => x && x.err).length;
  r.status.textContent = hh
    ? `시세: 야후 파이낸스 · 마지막 확인 ${hh} · 1분마다 갱신(탭이 열려 있을 때)` + (failN ? ` · ${failN}종목 시세 실패(직접 입력 가능)` : '')
    : '시세를 불러오는 중…';
  allocKrAll();
}

function allocFillFx(evalUsd) {
  const r = alloc.refs;
  if (!r.fxEl) return;
  const fxv = alloc.fx && alloc.fx.v > 0 ? alloc.fx.v : 0;
  if (document.activeElement !== r.fxEl) r.fxEl.value = fxv > 0 ? fxv.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '';
  if (r.fxNote) r.fxNote.textContent = fxv > 0 ? (alloc.fx.manual ? '직접 입력한 환율' : '실시간 환율 · ' + (alloc.fx.src || '')) + ' (증권 앱 환율과 다르면 고쳐 쓰세요)' : '환율을 불러오지 못했어요. 환율 칸에 직접 입력하세요.';
  const set = (el, v) => { if (el && document.activeElement !== el) el.value = v > 0 ? Math.round(v).toLocaleString('en-US') : ''; };
  if (alloc.evalSrc !== 'won') set(r.evalWonEl, fxv > 0 ? evalUsd * fxv : 0);
  if (alloc.depSrc !== 'won') set(r.depWonEl, fxv > 0 ? alloc.deposit * fxv : 0);
  if (alloc.evalSrc === 'won' && r.evalEl && document.activeElement !== r.evalEl) r.evalEl.value = evalUsd > 0 ? (Math.round(evalUsd * 100) / 100).toLocaleString('en-US') : '';
  if (alloc.depSrc === 'won') { const d = r.list.closest('.alloc-panel').querySelector('[data-role="deposit"]'); if (d && document.activeElement !== d) d.value = alloc.deposit > 0 ? (Math.round(alloc.deposit * 100) / 100).toLocaleString('en-US') : ''; }
  if (alloc.evalSrc === 'won' && r.evalWonEl && document.activeElement !== r.evalWonEl) r.evalWonEl.value = alloc.evalWon > 0 ? alloc.evalWon.toLocaleString('en-US') : '';
  if (alloc.depSrc === 'won' && r.depWonEl && document.activeElement !== r.depWonEl) r.depWonEl.value = alloc.depWon > 0 ? alloc.depWon.toLocaleString('en-US') : '';
}
async function allocFetchFx() {
  if (!CFG.fx || (alloc.fx && alloc.fx.manual)) return;
  try {
    const res = await fetch('/api/fx-krw?range=5d&interval=1d');
    const d = await res.json();
    if (!res.ok || !(d.price > 500)) throw new Error(d.error || '환율 없음');
    alloc.fx = { v: Math.round(d.price * 100) / 100, manual: false, src: d.source === 'naver' ? '네이버' : '야후 파이낸스' };
  } catch (_) {
    if (!(alloc.fx && alloc.fx.v > 0)) alloc.fx = { v: null, manual: false, src: '' };
  }
}
async function allocFetchPrices() {
  const seq = ++alloc.seq;
  if (CFG.fx) allocFetchFx().then(() => allocUpdate());
  const keys = new Set(Object.keys(ALLOC_ETFS));
  Object.values(alloc.cashSel).forEach((c) => { if (c) keys.add('c:' + c); });
  [...Object.keys(alloc.hold), ...Object.keys(alloc.holdVal)].forEach((k) => { if (String(k).startsWith('c:')) keys.add(k); });
  await Promise.all([...keys].map(async (key) => {
    const e = allocInfo(key);
    try {
      const res = await fetch(`/api/chart?symbol=${e.code}${CFG.suffix}&range=5d&interval=1d`);
      const d = await res.json();
      if (!res.ok || !(d.price > 0)) throw new Error(d.error || '시세 없음');
      const p = alloc.price[key];
      if (!(p && p.manual)) alloc.price[key] = { v: d.price, t: d.marketTime, manual: false };
    } catch (_) {
      const p = alloc.price[key];
      if (!(p && p.v > 0)) alloc.price[key] = { v: null, manual: false, err: true };
    }
  }));
  if (seq !== alloc.seq) return;
  alloc.at = Date.now();
  allocFillPrices(false);
  allocUpdate();
}
function allocOnShow() {
  if (!alloc.loaded) { alloc.loaded = true; allocFetchPrices(); }
  else if (Date.now() - alloc.at > 55000) allocFetchPrices();
}
function allocStart() {
  setInterval(() => { if (state.tab === CFG.id && !document.hidden && alloc.loaded && Date.now() - alloc.at > 55000) allocFetchPrices(); }, 30000);
}
  return { buildPanel: buildAllocPanel, onShow: allocOnShow, start: allocStart };
}

const ALLOC_KR = allocMake({
  id: 'alloc', ls: 'alloc.v2', suffix: '.KS', unit: '원', defMode: 'mine',
  fmt: (v) => Math.round(v).toLocaleString('ko-KR') + '원',
  phEval: '증권사 앱의 총 평가금액', phDep: '예: 3,000,000',
  codeRe: /^\d{6}$/, promptMsg: '종목코드 6자리를 입력하세요 (예: 459580)', customLabel: '종목코드 직접 입력…',
  disclaimer: '비중은 사용자가 정한 구성(내 구성)과 강환국 슬라이드 기준이며 투자 추천이 아닙니다. ISA·연금저축·퇴직연금처럼 국내 상장 ETF로 투자할 때 쓰는 구성입니다.',
  cashSel: { krw: '423160', usd: '456610' },
  etfs: ETFS_KR, cash: CASH_KR, modes: MODES_KR,
});
const ALLOC_US = allocMake({
  id: 'allocus', ls: 'alloc.us.v1', suffix: '', unit: '달러', defMode: 'winter', fx: true,
  fmt: (v) => '$' + Math.round(v).toLocaleString('en-US'),
  phEval: '증권사 앱의 총 평가금액 ($)', phDep: '예: 10,000',
  codeRe: /^[A-Z][A-Z.]{0,5}$/, promptMsg: '미국 ETF 티커를 입력하세요 (예: SGOV)', customLabel: '티커 직접 입력…',
  disclaimer: '달러로 미국 상장 ETF를 직접 사는 구성입니다. 강환국 11~4월·5~10월 비중을 미국 티커로 옮긴 것으로, 종목 선택은 사용자 확인용 초안이며 투자 추천이 아닙니다. 시세는 야후 파이낸스(달러)로 지연될 수 있으니 주문 전 증권사 앱의 현재가를 확인하세요. 입력한 값은 이 기기 브라우저에만 저장됩니다.',
  cashSel: { usd: 'SGOV' },
  etfs: ETFS_US, cash: CASH_US, modes: MODES_US,
});

// ---- 정적 자산배분 탭: 비중을 정해 백테스트 → 구성 저장 ------------------------------------
// 월말 종가로 계산한다(월간 자료). 현금은 연 3% 이자. 비중을 바꿀 때 드는 비용은 거래액의 0.1%(수수료 0.05+슬리피지 0.05).
const ST_KEY = 'static.saved.v1';
// 자산 값은 이지 인베스팅 월수익률(배당·이자 포함)이라 그쪽 백테스트와 거의 같게 나온다. 서버(/api/static-assets)가 하루 한 번 새로 받아 둔다.
const ST_PRESETS = [
  { name: '주식60·채권40', w: { sp500: 60, ief: 40 } },
  { name: '영구 포트폴리오', w: { sp500: 25, tlt: 25, gold: 25, cash: 25 } },
  { name: 'K 올웨더 11~4월', w: { kospi: 17, sp500: 17, csi300: 16, krbond30: 12.5, tlt: 12.5, gold: 25 } },
  { name: 'K 올웨더 5~10월 (현금 25%)', w: { kospi: 8.5, sp500: 8.5, csi300: 8, cash: 25, krbond30: 12.5, tlt: 12.5, gold: 25 } },
];
const st = { data: null, started: false, w: {}, rebal: 'year', chart: null, res: null };
function stLoad() { try { return JSON.parse(localStorage.getItem(ST_KEY) || '[]'); } catch (_) { return []; } }
function stSave(list) { try { localStorage.setItem(ST_KEY, JSON.stringify(list)); } catch (_) {} }
function stBacktest(assets, w, rebal) {
  const keys = Object.keys(w).filter((k) => w[k] > 0);
  const real = keys.filter((k) => k !== 'cash');
  let start = '0000-00', end = '9999-99';
  for (const k of real) { start = start > assets[k].start ? start : assets[k].start; end = end < assets[k].end ? end : assets[k].end; }
  if (!real.length) return null;
  const months = [];
  for (const m of Object.keys(assets[real[0]].m).sort()) if (m >= start && m <= end && real.every((k) => assets[k].m[m] != null)) months.push(m);
  const mi = (m) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5));
  for (let i = months.length - 1; i > 0; i--) if (mi(months[i]) - mi(months[i - 1]) !== 1) { months.splice(0, i); break; } // 달이 비어 있으면 끊기지 않은 뒤쪽만 쓴다
  if (months.length < 13) return null;
  const cashR = Math.pow(1.03, 1 / 12) - 1, COST = 0.001;
  let V = 100; const tw = {}; for (const k of keys) tw[k] = w[k] / 100;
  let h = {}; for (const k of keys) h[k] = V * tw[k];
  const eq = [{ m: months[0], v: V }], peakArr = [];
  let peak = V, mdd = 0, trades = 0;
  for (let i = 1; i < months.length; i++) {
    const m = months[i], pm = months[i - 1];
    for (const k of keys) h[k] *= k === 'cash' ? 1 + cashR : assets[k].m[m] / assets[k].m[pm];
    V = keys.reduce((a, k) => a + h[k], 0);
    const doRebal = rebal === 'month' || (rebal === 'year' && m.slice(5) === '12');
    if (doRebal) {
      const moved = keys.reduce((a, k) => a + Math.abs(V * tw[k] - h[k]), 0);
      if (moved > 1e-9) { V -= moved * COST; trades++; }
      for (const k of keys) h[k] = V * tw[k];
    }
    eq.push({ m, v: V });
    if (V > peak) peak = V;
    mdd = Math.min(mdd, V / peak - 1);
  }
  const yrs = (months.length - 1) / 12;
  const byYear = {};
  for (const e of eq) { const y = e.m.slice(0, 4); (byYear[y] = byYear[y] || {})[e.m.slice(5)] = e.v; }
  const annual = [];
  let prevEnd = eq[0].v; const ys = Object.keys(byYear).sort();
  for (const y of ys) { const mm = byYear[y]; const lastM = Object.keys(mm).sort().pop(); const endV = mm[lastM]; annual.push({ year: y, ret: (endV / prevEnd - 1) * 100, part: !(lastM === '12' && (y !== ys[0] || Object.keys(mm).includes('01'))) }); prevEnd = endV; }
  // 비교: S&P 500 그냥 보유(가격만), 같은 기간
  const sp = assets.sp500.m; const bench = months.map((m) => 100 * sp[m] / sp[months[0]]);
  let bpk = 100, bm = 0; for (const v of bench) { bpk = Math.max(bpk, v); bm = Math.min(bm, v / bpk - 1); }
  return { start: months[0], end: months[months.length - 1], years: yrs, cagr: (Math.pow(V / 100, 1 / yrs) - 1) * 100, mdd: mdd * 100, mult: V / 100, trades, eq, annual,
    bench: { cagr: (Math.pow(bench[bench.length - 1] / 100, 1 / yrs) - 1) * 100, mdd: bm * 100, series: bench }, months };
}
function buildStaticPanel(sec) {
  const box = document.createElement('div');
  box.className = 'dyn-panel st-panel';
  box.innerHTML = '<div class="dyn-body"><div class="signal-loading">불러오는 중…</div></div>';
  sec.appendChild(box);
  st.box = box;
}
function staticOnShow() {
  if (st.started) { if (st.chart) try { st.chart.timeScale().fitContent(); } catch (_) {} return; }
  st.started = true;
  fetch('/api/static-assets').then((r) => r.json()).then((j) => {
    const pref = ['sp500', 'qqq', 'kospi', 'iwm', 'efa', 'eem', 'csi300', 'kweb', 'vnq', 'gold', 'silver', 'pdbc', 'btc', 'eth', 'shy', 'ief', 'tlt', 'tip', 'lqd', 'hyg', 'agg', 'krbond3', 'krbond10', 'krbond30'];
    const keys = pref.filter((k) => j.assets.some((a) => a.key === k));
    st.data = { assets: Object.fromEntries(j.assets.map((a) => [a.key, a])), order: keys, note: j.note };
    st.data.assets.cash = { key: 'cash', name: '현금 (연 3% 이자)', basis: '이자 가정', start: '0000-00', end: '9999-99', m: {} };
    st.data.order.push('cash');
    st.w = { ...ST_PRESETS[0].w };
    staticDraw();
  }).catch(() => { st.box.querySelector('.dyn-body').textContent = '자료를 못 불러왔어요'; });
}
const ST_GROUPS = [
  ['미국 주식', ['sp500', 'qqq', 'iwm', 'vnq']],
  ['해외 주식', ['efa', 'eem', 'csi300', 'kweb']],
  ['한국 주식', ['kospi']],
  ['미국 채권', ['shy', 'ief', 'tlt', 'tip', 'lqd', 'hyg', 'agg']],
  ['한국 채권', ['krbond3', 'krbond10', 'krbond30']],
  ['금·원자재', ['gold', 'silver', 'pdbc']],
  ['코인', ['btc', 'eth']],
  ['현금', ['cash']],
];
st.open = st.open || {};
function stGroupsHtml(rowFn) { // 자산을 묶음별로 접어 두고, 비중이 들어간 묶음만 펼쳐서 보여 준다
  const have = new Set(st.data.order), used = new Set(), groups = [];
  for (const [name, ks] of ST_GROUPS) { const k2 = ks.filter((k) => have.has(k)); k2.forEach((k) => used.add(k)); if (k2.length) groups.push([name, k2]); }
  const rest = st.data.order.filter((k) => !used.has(k)); if (rest.length) groups.push(['기타', rest]);
  const gsum = (ks) => ks.reduce((x, k) => x + (Number(st.w[k]) || 0), 0);
  if (!groups.some(([n]) => n === st.tab)) st.tab = (groups.find(([, ks]) => gsum(ks) > 0) || groups[0])[0];
  const chips = '<div class="st-chips">' + groups.map(([name, ks]) => { const sm = gsum(ks); return `<button type="button" class="st-chip${name === st.tab ? ' active' : ''}" data-g="${name}" data-ks="${ks.join(',')}">${name}<b class="st-gs${sm > 0 ? ' on' : ''}">${sm > 0 ? Math.round(sm * 10) / 10 + '%' : ''}</b></button>`; }).join('') + '</div>';
  return chips + groups.map(([name, ks]) => `<div class="st-grp" data-g="${name}"${name === st.tab ? '' : ' hidden'}>${ks.map(rowFn).join('')}</div>`).join('');
}
function staticDraw() {
  const A = st.data.assets, body = st.box.querySelector('.dyn-body');
  for (const k of Object.keys(st.w)) if (!A[k]) delete st.w[k]; // 예전에 저장한 구성에 없는 자산이 있으면 뺀다
  const sum = () => Object.values(st.w).reduce((a, v) => a + (Number(v) || 0), 0);
  const saved = stLoad();
  body.innerHTML =
    '<div class="dyn-cardh">① 비중 정하기 <small>(합계 100%)</small></div>' +
    '<div class="st-psh">예시 (눌러서 불러오기)</div><div class="st-presets">' + ST_PRESETS.map((p, i) => `<button type="button" data-p="${i}">${p.name}</button>`).join('') + '</div>' +
    '<div class="st-rows">' + stGroupsHtml((k) => `<label class="st-row"><span class="st-n">${A[k].name}<small>${k === 'cash' ? '' : A[k].start.slice(0, 4) + '년~ · ' + A[k].basis + (A[k].real ? ' · 실제 ETF ' + A[k].real + '년~, 앞은 지수·금리로 이어 붙임' : '')}</small></span><input type="number" inputmode="decimal" min="0" max="100" step="0.1" data-k="${k}" value="${st.w[k] || ''}" placeholder="0"><em>%</em></label>`) + '</div>' +
    '<div class="st-sum"></div>' +
    '<div class="bt-tabs st-rebal"><button type="button" data-r="year" class="' + (st.rebal === 'year' ? 'active' : '') + '">1년에 한 번 맞추기</button><button type="button" data-r="month" class="' + (st.rebal === 'month' ? 'active' : '') + '">매달 맞추기</button><button type="button" data-r="none" class="' + (st.rebal === 'none' ? 'active' : '') + '">안 맞추기</button></div>' +
    '<button type="button" class="st-run">② 백테스트 하기</button>' +
    '<div class="st-result"></div>' +
    '<div class="dyn-cardh">저장한 구성 <small>(이 폰 브라우저에만 저장돼요)</small></div><div class="st-saved"></div>';
  body.querySelectorAll('.st-chip').forEach((c) => c.addEventListener('click', () => { st.tab = c.dataset.g; body.querySelectorAll('.st-chip').forEach((x) => x.classList.toggle('active', x === c)); body.querySelectorAll('.st-grp').forEach((g) => { g.hidden = g.dataset.g !== st.tab; }); }));
  const upd = () => {
    body.querySelectorAll('.st-chip').forEach((g) => { const sm = g.dataset.ks.split(',').reduce((a, k) => a + (Number(st.w[k]) || 0), 0), b = g.querySelector('.st-gs'); b.textContent = sm > 0 ? Math.round(sm * 10) / 10 + '%' : ''; b.classList.toggle('on', sm > 0); });
    const t = sum(), el = body.querySelector('.st-sum');
    el.innerHTML = `합계 <b class="${Math.abs(t - 100) < 0.01 ? 'up' : 'down'}">${Math.round(t * 10) / 10}%</b>` + (Math.abs(t - 100) < 0.01 ? '' : ' · 100%로 맞춰 주세요');
    body.querySelector('.st-run').disabled = Math.abs(t - 100) >= 0.01;
  };
  body.querySelectorAll('.st-row input').forEach((inp) => inp.addEventListener('input', () => { st.w[inp.dataset.k] = Number(inp.value) || 0; upd(); }));
  body.querySelectorAll('.st-presets button').forEach((b) => b.addEventListener('click', () => { st.w = { ...ST_PRESETS[Number(b.dataset.p)].w }; st.res = null; staticDraw(); }));
  body.querySelectorAll('.st-rebal button').forEach((b) => b.addEventListener('click', () => { st.rebal = b.dataset.r; body.querySelectorAll('.st-rebal button').forEach((x) => x.classList.toggle('active', x === b)); }));
  body.querySelector('.st-run').addEventListener('click', () => { st.res = stBacktest(A, st.w, st.rebal); drawResult(); });
  const drawSaved = () => {
    const list = stLoad(), el = body.querySelector('.st-saved');
    el.innerHTML = list.length ? list.map((it, i) => `<div class="st-sv"><div class="st-svn"><b>${it.name}</b><small>${Object.entries(it.w).filter(([, v]) => v > 0).map(([k, v]) => `${(A[k] || {}).name ? A[k].name.replace(/ \(.*\)/, '') : k} ${v}%`).join(' · ')} · ${it.rebal === 'year' ? '연 1회' : it.rebal === 'month' ? '매달' : '안 맞춤'}${it.cagr != null ? ` · 연 ${it.cagr.toFixed(1)}% / 낙폭 ${it.mdd.toFixed(1)}%` : ''}</small></div><button type="button" data-a="load" data-i="${i}">불러오기</button><button type="button" data-a="ren" data-i="${i}">이름 바꾸기</button><button type="button" data-a="del" data-i="${i}">삭제</button></div>`).join('') : '<div class="dyn-note">아직 저장한 구성이 없어요. 백테스트 뒤에 "이 구성 저장"을 누르면 여기에 생겨요.</div>';
    el.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      const L = stLoad(), it = L[Number(b.dataset.i)];
      if (b.dataset.a === 'del') { L.splice(Number(b.dataset.i), 1); stSave(L); drawSaved(); return; }
      if (b.dataset.a === 'ren') { const nn = (window.prompt('새 이름을 써 주세요', it.name) || '').trim().slice(0, 20); if (nn) { it.name = nn; stSave(L); drawSaved(); } return; }
      st.w = { ...it.w }; st.rebal = it.rebal; st.res = null; staticDraw();
    }));
  };
  const drawResult = () => {
    const r = st.res, el = body.querySelector('.st-result');
    if (st.chart) { try { st.chart.remove(); } catch (_) {} st.chart = null; }
    if (!r) { el.innerHTML = '<div class="dyn-note">고른 자산이 겹치는 기간이 1년이 안 돼서 계산을 못 했어요.</div>'; return; }
    const f = (v) => (v > 0 ? '+' : '') + v.toFixed(1) + '%';
    const first = Object.keys(st.w).filter((k) => st.w[k] > 0 && k !== 'cash').sort((a, b) => A[b].start.localeCompare(A[a].start))[0];
    el.innerHTML =
      `<div class="dyn-per">${r.start} ~ ${r.end} (${r.years.toFixed(1)}년) · ${st.rebal === 'year' ? '매년 12월 말에 비중 맞춤' : st.rebal === 'month' ? '매달 비중 맞춤' : '처음 비중 그대로 두기'} · 비중을 맞출 때 거래액의 0.1% 비용 · 기간은 가장 늦게 시작한 <b>${A[first].name.replace(/ \(.*\)/, '')}</b>(${A[first].start.slice(0, 4)}년)에 맞췄어요</div>` +
      `<div class="dyn-stats"><div class="bt-stat strat"><div class="bt-tag">연복리 (CAGR)</div><div class="dyn-big ${r.cagr >= 0 ? 'up' : 'down'}">${f(r.cagr)}</div></div><div class="bt-stat hold"><div class="bt-tag">최대 낙폭 (MDD)</div><div class="dyn-big down">${r.mdd.toFixed(1)}%</div></div><div class="bt-stat"><div class="bt-tag">총 ${r.mult.toFixed(1)}배</div><div class="dyn-big" style="font-size:15px">맞춘 횟수 ${r.trades}번</div></div></div>` +
      `<div class="dyn-note">같은 기간 S&amp;P 500 그냥 보유(배당 포함): 연 ${f(r.bench.cagr)} · 낙폭 ${r.bench.mdd.toFixed(1)}%. 낙폭은 <b>월말 값끼리</b> 잰 거라 달 중간에 더 깊이 빠졌을 수 있어요.</div>` +
      `<div class="dyn-cardh">100으로 시작 (로그 눈금)</div><div class="dyn-chart" id="stChart"></div><div class="dyn-leg"><i class="g"></i>내 구성 <i class="y"></i>S&amp;P 500 그냥 보유</div>` +
      `<div class="dyn-cardh">연도별 수익률</div><div class="dyn-tw"><table class="dyn-table"><tbody>${r.annual.slice().reverse().map((a) => `<tr><th>${a.year}${a.part ? '<sup>*</sup>' : ''}</th><td class="${a.ret >= 0 ? 'up' : 'down'}"><b>${a.ret.toFixed(1)}%</b></td></tr>`).join('')}</tbody></table></div><div class="dyn-note">* 1년을 다 못 채운 해</div>` +
      `<div class="st-savebox"><input type="text" class="st-name" maxlength="20" placeholder="구성 이름 (예: 내 구성 1)"><button type="button" class="st-savebtn">이 구성 저장</button></div><button type="button" class="st-sendbtn">저장하고 리밸런싱으로 보내기 →</button>`;
    const c = el.querySelector('#stChart');
    const ch = LightweightCharts.createChart(c, { width: c.clientWidth || 340, height: 240, layout: { background: { type: 'solid', color: 'transparent' }, textColor: '#8ba396', fontSize: 11 }, grid: { vertLines: { visible: false }, horzLines: { color: 'rgba(255,255,255,.06)' } }, rightPriceScale: { mode: 1, borderVisible: false }, timeScale: { borderVisible: false }, handleScroll: false, handleScale: false });
    const a = ch.addLineSeries({ color: '#2ec28b', lineWidth: 2, priceLineVisible: false });
    const b = ch.addLineSeries({ color: '#f0b43c', lineWidth: 1, priceLineVisible: false });
    a.setData(r.eq.map((e) => ({ time: e.m + '-01', value: e.v })));
    b.setData(r.months.map((m, i) => ({ time: m + '-01', value: r.bench.series[i] })));
    ch.timeScale().fitContent(); st.chart = ch;
    const saveNow = () => {
      const nm = (el.querySelector('.st-name').value || '').trim() || ('구성 ' + (stLoad().length + 1));
      const L = stLoad(); L.push({ name: nm, w: { ...st.w }, rebal: st.rebal, cagr: r.cagr, mdd: r.mdd }); stSave(L); drawSaved();
      return L.length - 1;
    };
    el.querySelector('.st-savebtn').addEventListener('click', () => { saveNow(); el.querySelector('.st-savebtn').textContent = '저장했어요 ✓'; });
    el.querySelector('.st-sendbtn').addEventListener('click', () => { rbJump = saveNow(); rbJumpSeen = {}; showTab('rbal'); });
  };
  upd(); drawSaved();
  if (st.res) drawResult();
}

// ---- 리밸런싱 탭 (백테스트 구성): 정적 탭에서 저장한 구성 → 살 ETF 몇 주 / 현물은 금액 -------------------
// '내 구성'(맨 뒤 '내 리밸런싱' 탭)과는 완전히 별개다. 여기서는 아무것도 덮어쓰지 않고, 저장한 구성(localStorage 'static.saved.v1')을 읽기만 한다.
const RB_NAMES = { sp500: 'S&P 500', qqq: '나스닥 100', iwm: '미국 소형주', efa: '선진국 주식', eem: '신흥국 주식', vnq: '미국 리츠', gold: '금', silver: '은', pdbc: '원자재', btc: '비트코인', kospi: '코스피', shy: '미국 단기채', ief: '미국 중기채', tlt: '미국 장기채', tip: '물가연동채', lqd: '회사채', hyg: '하이일드', agg: '미국 종합채', krbond3: '한국 국고채 3년', krbond10: '한국 국고채 10년', krbond30: '한국 국고채 30년', csi300: '중국 본토 CSI300', kweb: '중국 기술·홍콩', cash: '현금', cashusd: '달러 현금' };
const RB_MAP = {
  // 원화(한국 상장 ETF): 이름과 코드를 확인한 것만 연결했다. 없는 자산은 "달러 탭을 이용하세요"로 안내한다.
  KR: { sp500: ['TIGER 미국S&P500', '360750'], qqq: ['KODEX 미국나스닥100', '379810'], kospi: ['KODEX 200', '069500'], eem: ['PLUS 신흥국MSCI(합성 H)', '195980'], vnq: ['TIGER 미국MSCI리츠(합성 H)', '182480'], csi300: ['KODEX 차이나CSI300', '283580'], kweb: ['TIGER 차이나항셍테크', '371160'], gold: ['ACE KRX금현물', '411060'], silver: ['KODEX 은선물(H)', '144600'], ief: ['TIGER 미국채10년선물', '305080'], tlt: ['PLUS 미국채30년액티브', '464470'], krbond3: ['KODEX 국고채3년', '114260'], krbond10: ['KOSEF 국고채10년', '148070'], krbond30: ['RISE KIS 국고채30년Enhanced', '385560'], cash: ['KODEX KOFR금리액티브(합성)', '423160'], cashusd: ['TIGER 미국달러SOFR금리액티브(합성)', '456610'] },
  // 달러(미국 상장 ETF): 한국 국고채는 미국 상장 ETF가 없어 미국 장기채(TLT)로 합친다.
  US: { sp500: ['Vanguard S&P 500', 'VOO'], qqq: ['Invesco QQQ', 'QQQ'], iwm: ['iShares Russell 2000', 'IWM'], efa: ['iShares MSCI EAFE', 'EFA'], eem: ['iShares MSCI Emerging Markets', 'EEM'], csi300: ['Xtrackers Harvest CSI 300 China A', 'ASHR'], kweb: ['KraneShares CSI China Internet', 'KWEB'], vnq: ['Vanguard Real Estate', 'VNQ'], gold: ['SPDR Gold MiniShares', 'GLDM'], silver: ['iShares Silver Trust', 'SLV'], pdbc: ['Invesco Optimum Yield Commodity', 'PDBC'], kospi: ['iShares MSCI South Korea', 'EWY'], shy: ['iShares 1-3 Year Treasury', 'SHY'], ief: ['iShares 7-10 Year Treasury', 'IEF'], tlt: ['iShares 20+ Year Treasury', 'TLT'], tip: ['iShares TIPS Bond', 'TIP'], lqd: ['iShares Investment Grade Corp', 'LQD'], hyg: ['iShares High Yield Corp', 'HYG'], agg: ['iShares Core US Aggregate', 'AGG'], cash: ['iShares 0-3 Month Treasury', 'SGOV'] },
};
let rbJumpSeen = {};
let rbJump = -1; // 정적 탭에서 '리밸런싱으로 보내기'를 누르면 방금 저장한 구성 번호
const RB_SPOT = { btc: '현물(거래소에서 직접 매수)' };
// 금액 칸 도우미(내 리밸런싱 탭과 같은 동작): 한글 금액 읽기, 입력 중 천 단위 쉼표
function rbKoreanWon(n) {
  n = Math.round(n);
  if (!(n >= 10000)) return '';
  const eok = Math.floor(n / 1e8), man = Math.floor((n % 1e8) / 1e4), rest = n % 1e4;
  const parts = [];
  if (eok > 0) parts.push(eok.toLocaleString('en-US') + '억');
  if (man > 0) parts.push(man % 1000 === 0 && man < 10000 ? (man / 1000) + '천만' : man.toLocaleString('en-US') + '만');
  if (n < 100000 && rest > 0) parts.push(rest.toLocaleString('en-US')); // 10만 미만은 나머지도 읽어 준다
  return parts.join(' ') + ' 원';
}
function rbCommaFormat(inp) {
  const raw = inp.value;
  const caret = inp.selectionStart == null ? raw.length : inp.selectionStart;
  const digitsBefore = raw.slice(0, caret).replace(/[^\d]/g, '').length;
  const hadDot = raw.indexOf('.');
  let intPart = (hadDot >= 0 ? raw.slice(0, hadDot) : raw).replace(/[^\d]/g, '');
  const decPart = hadDot >= 0 ? raw.slice(hadDot + 1).replace(/[^\d]/g, '') : null;
  intPart = intPart.replace(/^0+(?=\d)/, '');
  const out = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (decPart != null ? '.' + decPart : '');
  if (out === raw) return;
  inp.value = out;
  let seen = 0, pos = out.length;
  if (digitsBefore === 0) pos = 0;
  else for (let i = 0; i < out.length; i++) { if (/\d/.test(out[i])) seen++; if (seen === digitsBefore) { pos = i + 1; break; } }
  try { inp.setSelectionRange(pos, pos); } catch (_) {}
}
function rbMake(cur) {
  const KR = cur === 'KR', MAP = RB_MAP[cur], LS = 'rb.v2.' + cur;
  const rb = { dep: 0, ev: 0, sel: 0, price: {}, seq: 0, at: 0, loaded: false, box: null };
  try { const sv = JSON.parse(localStorage.getItem(LS) || 'null'); if (sv) { rb.dep = sv.dep > 0 ? sv.dep : 0; rb.sel = sv.sel >= 0 ? sv.sel : 0; rb.ev = sv.ev > 0 ? sv.ev : 0; } } catch (_) {}
  const save = () => { try { localStorage.setItem(LS, JSON.stringify({ dep: rb.dep, ev: rb.ev, sel: rb.sel })); } catch (_) {} };
  const money = (v) => KR ? Math.round(v).toLocaleString('ko-KR') + '원' : '$' + (Math.round(v * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const man = (v) => KR ? (Math.abs(v) >= 10000 ? (Math.round(v / 1000) / 10).toLocaleString('ko-KR') + '만원' : Math.round(v).toLocaleString('ko-KR') + '원') : money(v);
  const priceOf = (k) => { const p = rb.price[k]; return p && p.v > 0 ? p.v : 0; };
  const num = (s) => { const n = Number(String(s).replace(/[^0-9.]/g, '')); return n > 0 ? n : 0; };
  const savedList = () => { try { return JSON.parse(localStorage.getItem('static.saved.v1') || '[]'); } catch (_) { return []; } };
  const pct = (w) => (w % 1 ? w.toFixed(1) : w) + '%';
  function build(sec) {
    const box = document.createElement('div');
    box.className = 'dyn-panel rb-panel';
    box.innerHTML = '<div class="dyn-body"></div>';
    sec.appendChild(box); rb.box = box; draw();
  }
  function kindOf(k) { return RB_SPOT[k] ? 'spot' : MAP[k] ? 'etf' : 'none'; }
  function calc(w0) {
    const w = { ...w0 }, merged = []; let split = '';
    if (!KR) for (const k of ['krbond3', 'krbond10', 'krbond30']) if (w[k] > 0) { w.tlt = (w.tlt || 0) + w[k]; merged.push(RB_NAMES[k] + ' ' + pct(w[k])); delete w[k]; }
    if (KR && w.cash > 0) { const half = w.cash / 2; w.cash = half; w.cashusd = half; split = '현금 ' + pct(half * 2) + '는 원화 현금(KOFR) ' + pct(half) + ' + 달러 현금(SOFR, 환율 영향) ' + pct(half) + '로 반씩 나눴어요.'; }
    const keys = Object.keys(w).filter((k) => w[k] > 0).sort((a, b) => w[b] - w[a]);
    const total = (Number(rb.dep) || 0) + (Number(rb.ev) || 0);
    const rows = keys.map((k) => {
      const m = MAP[k], kind = kindOf(k), price = m ? priceOf(k) : 0;
      const r = { k, w: w[k], kind: kind === 'etf' && !(price > 0) ? 'noprice' : kind, etf: m, price, sh: 0 };
      r.name = r.etf ? r.etf[0] : (RB_NAMES[k] || k);
      r.target = total * r.w / 100; if (r.kind === 'etf') r.sh = Math.floor(r.target / r.price);
      return r;
    });
    let left = total - rows.reduce((a, r) => a + (r.kind === 'etf' ? r.sh * r.price : r.target), 0);
    for (let g = 0; g < 500; g++) { // 남는 돈으로 모자란 쪽부터 1주씩 더 산다
      let best = null;
      for (const r of rows) if (r.kind === 'etf' && r.price <= left + 1e-9) { const gap = (r.target - r.sh * r.price) / r.target; if (!best || gap > best.gap) best = { r, gap }; }
      if (!best || best.gap <= 0) break;
      best.r.sh++; left -= best.r.price;
    }
    rows.forEach((r) => { r.buyAmt = r.kind === 'etf' ? r.sh * r.price : r.target; });
    return { rows, total, left, merged, split };
  }
  function draw() {
    if (!rb.box) return;
    const body = rb.box.querySelector('.dyn-body'), saved = savedList();
    if (rb.sel >= saved.length) rb.sel = 0;
    let h = `<div class="rb-tag">백테스트에서 가져온 구성 <small>· '내 리밸런싱' 탭의 내 구성과는 별개예요. 아무것도 덮어쓰지 않아요.</small></div>`;
    if (!saved.length) {
      h += '<div class="dyn-note">아직 저장한 구성이 없어요. <b>정적 탭</b>에서 비중을 정하고 백테스트를 돌린 뒤 "이 구성 저장"을 누르면 여기에 나타나요.</div><button type="button" class="st-run rb-go">정적 탭으로 가기</button>';
      body.innerHTML = h;
      body.querySelector('.rb-go').addEventListener('click', () => showTab('staticalloc'));
      return;
    }
    const it = saved[rb.sel], keys = Object.keys(it.w).filter((k) => it.w[k] > 0).sort((a, b) => it.w[b] - it.w[a]);
    h += '<div class="dyn-cardh">① 구성 고르기</div><div class="rb-pick">' + saved.map((s, i) => `<div class="rb-prow"><button type="button" data-i="${i}" class="${i === rb.sel ? 'active' : ''}"><b>${s.name}</b><small>${Object.entries(s.w).filter(([, v]) => v > 0).map(([k, v]) => `${RB_NAMES[k] || k} ${v}%`).join(' · ')}</small></button><button type="button" class="rb-del" data-d="${i}">삭제</button></div>`).join('') + '</div>';
    h += `<div class="dyn-cardh">② 내 돈 <small>(증권사 앱에서 보이는 두 숫자만)</small></div>`;
    h += `<label class="rb-in"><span>총 평가금액 <em>${KR ? '원' : '달러'} · 지금 들고 있는 종목의 합계</em></span><input class="rb-ev" type="text" inputmode="decimal" autocomplete="off" placeholder="${KR ? '예: 12,000,000' : '예: 8,000'}" value="${rb.ev > 0 ? rb.ev.toLocaleString('en-US') : ''}"><small class="rb-ko"></small></label>`;
    h += `<label class="rb-in"><span>예수금 <em>${KR ? '원' : '달러'} · 남은 현금</em></span><input class="rb-dep" type="text" inputmode="decimal" autocomplete="off" placeholder="${KR ? '예: 3,000,000' : '예: 2,000'}" value="${rb.dep > 0 ? rb.dep.toLocaleString('en-US') : ''}"><small class="rb-ko"></small></label>`;
    h += '<div class="rb-note">입력한 숫자는 이 폰 브라우저에만 저장되고 서버로 보내지 않아요.</div>';
    h += '<div class="rb-out"></div>';
    body.innerHTML = h;
    body.querySelectorAll('.rb-pick button[data-i]').forEach((b) => b.addEventListener('click', () => { rb.sel = Number(b.dataset.i); save(); draw(); out(); }));
    body.querySelectorAll('.rb-del').forEach((b) => b.addEventListener('click', () => {
      const L = stLoad(), i = Number(b.dataset.d); if (!L[i] || !window.confirm('"' + L[i].name + '" 구성을 삭제할까요?')) return;
      L.splice(i, 1); stSave(L); if (rb.sel > i || rb.sel >= L.length) rb.sel = Math.max(0, rb.sel - 1); save(); draw(); out();
    }));
    const ko = (inp) => { const sm = inp.parentElement.querySelector('.rb-ko'); if (sm) sm.textContent = KR ? rbKoreanWon(num(inp.value)) : ''; };
    const evI = body.querySelector('.rb-ev'), depI = body.querySelector('.rb-dep');
    evI.addEventListener('input', () => { rbCommaFormat(evI); rb.ev = num(evI.value); ko(evI); save(); out(); });
    depI.addEventListener('input', () => { rbCommaFormat(depI); rb.dep = num(depI.value); ko(depI); save(); out(); });
    ko(evI); ko(depI);
    out();
  }
  function out() {
    const el = rb.box && rb.box.querySelector('.rb-out'), saved = savedList(), it = saved[rb.sel];
    if (!el || !it) return;
    const c = calc(it.w);
    if (!(c.total > 0)) { el.innerHTML = '<div class="dyn-note">총 평가금액이나 예수금을 적으면 아래에 "무엇을 몇 주 살지"가 나와요.</div>'; return; }
    let h = `<div class="dyn-cardh">③ 이렇게 사세요 <small>(${it.name} · 총 자산 ${money(c.total)})</small></div>`;
    for (const r of c.rows) {
      const head = `<div class="rb-h"><b>${r.name}${r.etf && r.etf[1] ? ' <small class="rb-code">' + r.etf[1] + '</small>' : ''}</b><span>${pct(r.w)} · 목표 ${money(r.target)}</span></div>`;
      if (r.kind === 'etf') h += `<div class="rb-row">${head}<div class="rb-b"><span class="rb-sh">${r.sh.toLocaleString('ko-KR')}주</span><span class="rb-am">${money(r.buyAmt)}</span></div><div class="rb-s">현재가 ${money(r.price)}</div></div>`;
      else h += `<div class="rb-row ${r.kind === 'spot' ? 'spot' : 'none'}">${head}<div class="rb-b"><span class="rb-sh">${man(r.target)}</span><span class="rb-am">${money(r.target)}</span></div><div class="rb-s">${r.kind === 'spot' ? '현물 · ETF가 없어서 직접 매수' : r.kind === 'noprice' ? '시세를 못 불러와 금액만 보여드려요' : (KR ? '한국에서 마땅한 ETF를 못 찾았어요. 달러 탭을 이용하세요' : '미국 상장 ETF가 없어요') + ' · 금액만'}</div></div>`;
    }
    if (c.merged.length) h += `<div class="dyn-note">${c.merged.join(', ')}는 미국 상장 ETF가 없어서 <b>미국 장기채(TLT)에 합쳤어요.</b></div>`;
    if (c.split) h += `<div class="dyn-note">${c.split}</div>`;
    h += `<div class="rb-sum">합계 <b>${money(c.total - c.left)}</b> · 남는 돈 <b>${money(c.left)}</b></div>`;
    h += `<div class="dyn-note">총 자산을 비중대로 나눈 <b>목표 주수</b>예요. 지금 들고 있는 종목과 비교해서 사고팔 수를 정하시면 돼요. 주수는 현재가(야후 파이낸스${KR ? '' : ', 달러'}, 지연될 수 있음) 기준이에요. 주문 전에 증권사 앱의 현재가를 확인하세요. 1주 단위로 맞추고 남는 돈은 모자란 쪽부터 1주씩 더 샀어요.</div>`;
    el.innerHTML = h;
  }
  async function fetchPrices() {
    const seq = ++rb.seq;
    const codes = Object.entries(MAP).map(([k, v]) => [k, v[1]]);
    await Promise.all(codes.map(async ([k, code]) => {
      try {
        const res = await fetch(`/api/chart?symbol=${code}${KR ? '.KS' : ''}&range=5d&interval=1d`);
        const d = await res.json();
        if (!res.ok || !(d.price > 0)) throw new Error('x');
        rb.price[k] = { v: d.price };
      } catch (_) { if (!rb.price[k]) rb.price[k] = { v: 0 }; }
    }));
    if (seq !== rb.seq) return;
    rb.at = Date.now(); if (rb.box && !rb.box.closest('[hidden]')) out();
  }
  function onShow() {
    if (rbJump >= 0 && !rbJumpSeen[cur]) { rbJumpSeen[cur] = true; rb.sel = rbJump; save(); }
    draw();
    if (!rb.loaded) { rb.loaded = true; fetchPrices(); }
    else if (Date.now() - rb.at > 55000) fetchPrices();
  }
  return { build, onShow };
}
const RB_KR = rbMake('KR');
const RB_US = rbMake('US');

// ---- 동적 자산배분 탭 (변형 듀얼 모멘텀 · BAA 공격형) ---------------------------------------
// 이지 인베스팅 동적 자산배분과 같은 모양: 이번 달 보유 → 연복리·낙폭·샤프 → 백테스트 차트 → 월별 수익표 → 최근 월별 보유.
const DYN_NAMES = { SPY: '미국 대형주 (SPY)', EFA: '선진국 주식 (EFA)', BIL: '현금 (BIL)', PDBC: '원자재 (PDBC)', IEMG: '신흥국 주식 (IEMG)', VEA: '선진국 주식 (VEA)', QQQ: '나스닥 100 (QQQ)', BND: '미국 종합채권 (BND)', TIP: '물가연동채 (TIP)', IEF: '미국 7~10년 국채 (IEF)', TLT: '미국 20년+ 국채 (TLT)', SHY: '미국 1~3년 국채 (SHY)', LQD: '투자등급 회사채 (LQD)', HYG: '하이일드 (HYG)', BNDX: '해외채권 (BNDX)', EMB: '신흥국 채권 (EMB)' };
const DYN_RULES = {
  modified_dm: '<b>규칙(월말에 한 번)</b><br>① 공격: SPY와 EFA 중 <b>최근 12개월 수익이 더 큰 쪽 100%</b>. 단, SPY의 12개월 수익이 0 이하면 안전 쪽으로 가요.<br>② 안전: 채권 8개(SHY·IEF·TLT·TIP·LQD·HYG·BNDX·EMB) 중 <b>최근 6개월 수익 상위 3개를 1/3씩</b>. 6개월 수익이 0 이하인 칸은 현금(BIL)이에요.',
  baa_aggressive: '<b>규칙(월말에 한 번)</b><br>① 경보 4개(SPY·IEMG·VEA·BND)의 모멘텀(1·3·6·12개월 수익 가중평균)을 봐요. <b>하나라도 0 이하면 방어</b>.<br>② 공격(경보 모두 통과): QQQ·IEMG·VEA·BND 중 <b>12개월 평균선 대비 가장 높은 1개 100%</b>.<br>③ 방어: TIP·PDBC·BIL·IEF·TLT·LQD·BND 중 같은 기준 상위 3개를 1/3씩. 현금(BIL)보다 못한 칸은 현금이에요.',
};
const dyn = { data: null, key: 'modified_dm', chart: null, started: false };
function dynWeights(w) {
  const ent = Object.entries(w || {}).sort((a, b) => b[1] - a[1]);
  return ent.map(([t, v]) => `<div class="dyn-w"><span class="dyn-wn">${DYN_NAMES[t] || t}</span><span class="dyn-wt"><i style="width:${Math.max(3, v)}%"></i></span><b>${(Math.round(v * 10) / 10)}%</b></div>`).join('');
}
function dynWeightsText(w) {
  return Object.entries(w || {}).sort((a, b) => b[1] - a[1]).map(([t, v]) => `${t} ${Math.round(v * 10) / 10}%`).join(' + ');
}
function buildDynPanel(sec) {
  const box = document.createElement('div');
  box.className = 'dyn-panel';
  box.innerHTML =
    '<div class="bt-tabs dyn-pick"><button type="button" data-k="modified_dm" class="active">변형 듀얼 모멘텀</button><button type="button" data-k="baa_aggressive">BAA 공격형</button></div>' +
    '<div class="dyn-body"><div class="signal-loading">불러오는 중…</div></div>';
  sec.appendChild(box);
  box.querySelectorAll('.dyn-pick button').forEach((b) => b.addEventListener('click', () => {
    dyn.key = b.dataset.k;
    box.querySelectorAll('.dyn-pick button').forEach((x) => x.classList.toggle('active', x === b));
    dynDraw();
  }));
  dyn.box = box;
}
function dynOnShow() {
  if (!dyn.started) {
    dyn.started = true;
    fetch('/api/dyn').then((r) => r.json()).then((j) => { dyn.data = j; dynDraw(); })
      .catch(() => { dyn.box.querySelector('.dyn-body').textContent = '자료를 못 불러왔어요'; });
  } else if (dyn.chart) {
    try { dyn.chart.timeScale().fitContent(); } catch (_) {}
  }
}
function dynDraw() {
  if (!dyn.data) return;
  const st = dyn.data.strategies[dyn.key];
  const body = dyn.box.querySelector('.dyn-body');
  const m = st.metrics, cp = st.currentPos, pv = st.preview;
  const lastMonth = (st.livePositions[st.livePositions.length - 1] || {}).date || '';
  const f = (v) => (v > 0 ? '+' : '') + v.toFixed(1) + '%';
  const [by, bm] = (cp.basis_date || '').split('-');
  const holdMonthLabel = bm ? `${bm === '12' ? Number(by) + 1 : by}년 ${bm === '12' ? 1 : Number(bm) + 1}월` : '이번 달';
  const changed = cp.changed ? `<span class="dyn-chg">지난달과 달라졌어요</span>` : `<span class="dyn-same">지난달과 같아요</span>`;
  const ck = st.check;
  const chk = ck ? (ck.match ? `직접 계산(${ck.month} 말)이 이지 인베스팅과 <b>일치</b> ✓` : `직접 계산(${ck.month} 말)이 이지 인베스팅과 <b>달라서 그 사이트 값</b>을 썼어요`) : '이지 인베스팅 값이에요';
  const pvWarn = ck && !ck.match ? ' <b class="dyn-chg">직접 계산이 지난 신호에서 틀렸으니 참고만 하세요</b>' : '';
  const pvSame = JSON.stringify(Object.entries(pv.weights).sort()) === JSON.stringify(Object.entries(cp.weights).sort());
  const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const cell = (v) => v == null ? '<td></td>' : `<td class="${v >= 0 ? 'up' : 'down'}">${v.toFixed(1)}</td>`;
  const years = st.annualTable.slice().reverse();
  const table = '<div class="dyn-tw"><table class="dyn-table"><thead><tr><th>연도</th><th>연간</th>' + MON.map((_, i) => `<th>${i + 1}월</th>`).join('') + '</tr></thead><tbody>' +
    years.map((y) => `<tr><th>${y.year}${y.is_live ? '<sup>*</sup>' : ''}</th><td class="${y.annual >= 0 ? 'up' : 'down'}"><b>${y.annual.toFixed(1)}</b></td>${MON.map((mn) => cell(y.months[mn])).join('')}</tr>`).join('') + '</tbody></table></div>';
  const recent = st.livePositions.slice().reverse().map((p) => `<tr><th>${p.date}</th><td>${dynWeightsText(p.weights)}</td></tr>`).join('');
  body.innerHTML =
    `<div class="dyn-hero"><div class="dyn-hl">${holdMonthLabel} 보유 <small>(${cp.basis_date} 월말 신호)</small></div>${dynWeights(cp.weights)}<div class="dyn-sub">${changed} · ${chk}</div></div>` +
    `<div class="dyn-prev"><div class="dyn-pl">다음 달 미리보기 <small>(${pv.asof} 종가 기준 · 확정 아님)</small></div><div class="dyn-pw">${dynWeightsText(pv.weights)} ${pvSame ? '<span class="dyn-same">지금과 같음</span>' : '<span class="dyn-chg">지금과 달라짐</span>'}</div><div class="dyn-pn">${pv.note}. 진짜 신호는 <b>월 마지막 거래일 종가</b>로 정해져요.${pvWarn}</div></div>` +
    `<div class="dyn-stats"><div class="bt-stat strat"><div class="bt-tag">연복리 수익률 (CAGR)</div><div class="dyn-big up">${f(m.cagr)}</div></div><div class="bt-stat hold"><div class="bt-tag">최대 낙폭 (MDD)</div><div class="dyn-big down">${m.mdd.toFixed(1)}%</div></div><div class="bt-stat"><div class="bt-tag">샤프</div><div class="dyn-big">${m.sharpe}</div></div></div>` +
    `<div class="dyn-per">${m.start} ~ ${m.end} (${(m.months / 12).toFixed(1)}년) · 월간 리밸런싱 · 이지 인베스팅 백테스트 값</div>` +
    `<div class="dyn-cardh">백테스트: 100으로 시작 (로그 눈금)</div><div class="dyn-chart" id="dynChart"></div><div class="dyn-leg"><i class="g"></i>${st.name} <i class="y"></i>SPY(S&amp;P 500) 그냥 보유</div>` +
    `<div class="dyn-cardh">월별 수익률 (%) <small>옆으로 밀어서 보세요</small></div>${table}<div class="dyn-note">* 이번 해(실시간 계산 구간). 2026년 3월까지는 엑셀 백테스트, 4월부터는 이지 인베스팅이 실시간으로 계산한 값이에요.</div>` +
    `<div class="dyn-cardh">최근 월별 보유 (실시간 계산 구간)</div><table class="dyn-table dyn-rec"><tbody>${recent}</tbody></table>` +
    `<div class="dyn-rule">${DYN_RULES[dyn.key]}</div>` +
    `<div class="dyn-note">출처: 이지 인베스팅(easyinvesting.app) 동적 자산배분. 자료 종류: ${st.dataSource || ''}. 수익률·낙폭은 그 사이트 계산값이고, 다음 달 미리보기는 서버가 같은 자료로 직접 계산한 값이에요(지난 월말 신호를 이 사이트와 맞춰 보고, 다르면 사이트 값을 써요). 과거 숫자라 앞날을 보장하지 않아요.</div>`;
  // 차트
  const el = body.querySelector('#dynChart');
  if (dyn.chart) { try { dyn.chart.remove(); } catch (_) {} dyn.chart = null; }
  const ch = LightweightCharts.createChart(el, {
    width: el.clientWidth || 340, height: 240,
    layout: { background: { type: 'solid', color: 'transparent' }, textColor: '#8ba396', fontSize: 11 },
    grid: { vertLines: { visible: false }, horzLines: { color: 'rgba(255,255,255,.06)' } },
    rightPriceScale: { mode: 1, borderVisible: false }, timeScale: { borderVisible: false }, handleScroll: false, handleScale: false,
  });
  const t = (d) => d + '-01';
  const a = ch.addLineSeries({ color: '#2ec28b', lineWidth: 2, priceLineVisible: false, lastValueVisible: true });
  const b = ch.addLineSeries({ color: '#f0b43c', lineWidth: 1, priceLineVisible: false, lastValueVisible: true });
  a.setData(st.chart.dates.map((d, i) => ({ time: t(d), value: st.chart.portfolio[i] })));
  b.setData(st.chart.dates.map((d, i) => ({ time: t(d), value: st.chart.spy[i] })));
  ch.timeScale().fitContent();
  dyn.chart = ch;
}

// ---- 차트 탭 (하위 탭) -------------------------------------------------------
// 완성된 차트 페이지를 iframe 으로 끼워 넣는다. 새 차트(나스닥·코스피·금·은·환율·비트코인·이더리움…)는
// 아래 목록에 한 줄만 추가하면 하위 탭이 생긴다. 하위 탭을 처음 열 때 iframe 주소를 넣는다(용량 큰 자료를 미리 받지 않으려고).
const CHART_SUBS = [
  { id: 'sp500', label: 'S&P 500', title: 'S&P 500 과거 차트 (1927~)', src: '/sp500/index.html' }, // 자료는 /sp500/data.json
  { id: 'ixic', label: '나스닥 종합', title: '나스닥 종합 차트 (1971~)', src: '/ixic/index.html' }, // 자료는 /ixic/data.json (야후 ^IXIC)
  { id: 'kospi', label: '코스피', title: '코스피 차트 (1996~)', src: '/kospi/index.html' }, // 자료는 /kospi/data.json (야후 ^KS11, 한국시간 날짜)
  { id: 'gold', label: '금', title: '금 차트 (1970~, 현물 → 선물)', src: '/gold/index.html' }, // 자료는 /gold/data.json (인베스팅 현물 + 야후 GC=F)
  { id: 'btc', label: '비트코인', title: '비트코인 차트 (2014~)', src: '/btc/index.html' },
  { id: 'eth', label: '이더리움', title: '이더리움 차트 (2017~)', src: '/eth/index.html' }, // 자료는 /eth/data.json (야후 ETH-USD, UTC 일봉)
  { id: 'usdkrw', label: '달러/원', title: '달러/원 환율 차트 (1990~)', src: '/usdkrw/index.html' }, // 자료는 /usdkrw/data.json (드라이브 USDKRW + 야후 KRW=X, 주말 제외)
  { id: 'usdjpy', label: '엔/달러', title: '엔/달러 환율 차트 (1971~, 1996년 11월 이전은 종가 선)', src: '/usdjpy/index.html' }, // 자료는 /usdjpy/data.json (FRED DEXJPUS + 야후 JPY=X, 주말 제외)
  { id: 'jpykrw', label: '엔/원', title: '엔/원 환율 차트 (100엔당 원, 1990~, 1997년 10월 이전은 종가 선)', src: '/jpykrw/index.html' }, // 자료는 /jpykrw/data.json (드라이브 JPYKRW_daily ×100 + 야후 JPYKRW=X)
];
const chartsUi = { sub: CHART_SUBS[0].id, bar: null, frames: {} };
function buildChartsPanel(sec) {
  const bar = document.createElement('div');
  bar.className = 'charts-subbar';
  const wrap = document.createElement('div');
  wrap.className = 'charts-panel';
  for (const c of CHART_SUBS) {
    const btn = document.createElement('button');
    btn.dataset.sub = c.id;
    btn.textContent = c.label;
    btn.addEventListener('click', () => chartsShowSub(c.id));
    bar.appendChild(btn);
    const fr = document.createElement('iframe');
    fr.className = 'charts-frame';
    fr.title = c.title;
    fr.setAttribute('allow', 'fullscreen');
    fr.hidden = true;
    wrap.appendChild(fr);
    chartsUi.frames[c.id] = fr;
  }
  sec.appendChild(bar);
  sec.appendChild(wrap);
  chartsUi.bar = bar;
  chartsShowSub(chartsUi.sub, true);
}
function chartsShowSub(id, noScroll) {
  chartsUi.sub = id;
  chartsUi.bar.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.sub === id));
  for (const c of CHART_SUBS) {
    const fr = chartsUi.frames[c.id];
    fr.hidden = c.id !== id;
    if (c.id === id && state.tab === 'charts' && !fr.getAttribute('src')) fr.setAttribute('src', c.src);
  }
  if (!noScroll) chartsScroll();
}
function chartsOnShow() {
  chartsShowSub(chartsUi.sub, true);
  chartsScroll();
}
// 폰에서는 위쪽 탭 줄이 화면을 많이 차지해 차트가 아래로 밀리므로, 하위 탭 줄이 맨 위에 오게 올려 준다.
function chartsScroll() {
  if (window.innerWidth <= 700 && chartsUi.bar) setTimeout(() => chartsUi.bar.scrollIntoView({ block: 'start' }), 60);
}

// ---- 개별주 (공사중) -----------------------------------------------------------
const STOCKS = [
  { id: 'hynix', label: 'SK하이닉스', n: 100, src: '/hynix/index.html',
    rows: [['최근 20년', '21.5%', '−52%'], ['최근 10년', '31.5%', '−52%'], ['최근 5년', '49.3%', '−52%']] },
  { id: 'samsung', label: '삼성전자', n: 200, src: '/samsung/index.html',
    rows: [['최근 20년', '12.0%', '−45%'], ['최근 10년', '17.9%', '−45%'], ['최근 5년', '29.6%', '−45%']] },
  { id: 'ant', label: '앤트로픽', n: 0, src: '/ant/index.html', rows: null },
];
const stocksUi = { sub: 'hynix', bar: null, frames: {} };
function buildStocksPanel(sec) {
  const wrap = document.createElement('div');
  wrap.className = 'stocks-panel';
  wrap.innerHTML = '<div class="stocks-wip">🚧 공사중 · 개별 종목 차트와 이평선 매매법을 하나씩 채워 가는 중이에요</div>';
  const sbox = document.createElement('div');
  sbox.className = 'stocks-search';
  sbox.innerHTML = '<input type="search" class="stocks-q" placeholder="🔍 종목 검색 (삼성, 애플, AAPL, 005930)" autocomplete="off" enterkeyhint="search"><div class="stocks-res"></div>';
  wrap.appendChild(sbox);
  // 내 관심종목: 이 폰 브라우저에만 저장(최대 10개). 버튼을 누르면 검색 종목 차트 상자로 연다.
  const wbox = document.createElement('div');
  wbox.className = 'stocks-watch';
  wrap.appendChild(wbox);
  const bar = document.createElement('div');
  bar.className = 'charts-subbar';
  wrap.appendChild(bar);
  for (const st of STOCKS) {
    const btn = document.createElement('button');
    btn.dataset.sub = st.id; btn.textContent = st.label;
    btn.addEventListener('click', () => stocksShow(st.id));
    bar.appendChild(btn);
    const box = document.createElement('div');
    box.hidden = true;
    box.innerHTML = `<iframe class="charts-frame stocks-frame" title="${st.label} 차트" allow="fullscreen"></iframe>
      ${st.rows ? `<div class="stocks-card">
        <h3>${st.label} · ${st.n}일선 매매</h3>
        <p class="stocks-rule">종가가 ${st.n}일선 위면 보유, 아래면 현금 · 수수료·슬리피지 0.1% · 현금 이자 연 3%</p>
        <table class="stocks-tbl"><thead><tr><th>기간</th><th>연복리</th><th>MDD</th></tr></thead><tbody>
        ${st.rows.map((r) => `<tr><td>${r[0]}</td><td><b>${r[1]}</b></td><td><b>${r[2]}</b></td></tr>`).join('')}
        </tbody></table>
      </div>` : `<div class="stocks-card"><h3>${st.label}</h3><p class="stocks-rule">2026-11-19에 상장해서 아직 이평선 매매법을 돌려 볼 만큼 기간이 길지 않아요. 120일선은 약 6개월, 240일선은 약 1년 뒤부터 그려져요.</p></div>`}`;
    wrap.appendChild(box);
    stocksUi.frames[st.id] = box;
  }
  // 검색으로 연 종목은 이 상자 하나를 재사용한다(자료는 서버가 그때그때 받아 오고 오래되면 버린다)
  const rbox = document.createElement('div');
  rbox.hidden = true;
  rbox.innerHTML = '<div class="stocks-card stocks-note2"></div><iframe class="charts-frame stocks-frame" title="검색한 종목 차트" allow="fullscreen"></iframe>';
  wrap.appendChild(rbox);
  stocksUi.frames.search = rbox;
  const input = sbox.querySelector('.stocks-q'), res = sbox.querySelector('.stocks-res');
  let timer = null, seq = 0, cur = null;
  const WK = 'stocks.watch.v1', esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const wLoad = () => { try { const a = JSON.parse(localStorage.getItem(WK) || '[]'); return Array.isArray(a) ? a.filter((x) => x && x.t) : []; } catch (_) { return []; } };
  const wSave = (a) => { try { localStorage.setItem(WK, JSON.stringify(a)); } catch (_) {} };
  const openStock = (x) => {
    cur = x;
    const fr = rbox.querySelector('iframe');
    fr.setAttribute('src', '/stock/index.html?t=' + encodeURIComponent(x.t) + '&n=' + encodeURIComponent(x.n));
    stocksShow('search');
    paintNote(); paintWatch();
  };
  const paintNote = () => {
    const nb = rbox.querySelector('.stocks-note2');
    if (!cur) return;
    const on = wLoad().some((w) => w.t === cur.t);
    nb.innerHTML = '<button type="button" class="stocks-star' + (on ? ' on' : '') + '">' + (on ? '⭐ 관심종목에서 빼기' : '☆ 관심종목에 넣기') + '</button><span class="stocks-nt">장중에는 오늘 봉이 점선으로 나와요. 한국 종목은 15~20분 늦어요.</span>';
    nb.querySelector('.stocks-star').addEventListener('click', () => {
      let a = wLoad();
      if (a.some((w) => w.t === cur.t)) a = a.filter((w) => w.t !== cur.t);
      else if (a.length >= 10) { nb.querySelector('.stocks-nt').textContent = '관심종목은 10개까지예요. 하나를 빼고 넣어 주세요.'; return; }
      else a.push({ t: cur.t, n: cur.n });
      wSave(a); paintNote(); paintWatch();
    });
  };
  const paintWatch = () => {
    const a = wLoad();
    if (!a.length) { wbox.innerHTML = '<div class="stocks-hint">⭐ 내 관심종목: 종목을 검색해서 열면 "관심종목에 넣기" 버튼이 나와요.</div>'; return; }
    wbox.innerHTML = '<div class="stocks-wt">⭐ 내 관심종목</div><div class="stocks-wl">' + a.map((w, i) => '<button type="button" data-i="' + i + '" class="' + (cur && cur.t === w.t && stocksUi.sub === 'search' ? 'active' : '') + '">' + esc(w.n) + '</button>').join('') + '</div>';
    wbox.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => openStock(a[Number(b.dataset.i)])));
  };
  paintWatch();
  const run = async () => {
    const q = input.value.trim();
    if (!q) { res.innerHTML = ''; return; }
    const my = ++seq;
    res.innerHTML = '<div class="stocks-hint">찾는 중…</div>';
    try {
      const r = await fetch('/api/stock-search?q=' + encodeURIComponent(q));
      const j = await r.json();
      if (my !== seq) return;
      if (!j.results || !j.results.length) { res.innerHTML = '<div class="stocks-hint">결과가 없어요. 영어 이름이나 종목 코드로도 찾아 보세요.</div>'; return; }
      const paintRes = () => {
        const w = wLoad();
        res.innerHTML = j.results.map((x, i) => { const on = w.some((y) => y.t === x.ticker); return `<div class="stocks-row"><button type="button" class="stocks-hit" data-i="${i}"><b>${esc(x.name)}</b> <small>${esc(x.ticker)} · ${esc(x.exchange || '')}</small></button><button type="button" class="stocks-rs${on ? ' on' : ''}" data-i="${i}" aria-label="관심종목">${on ? '⭐' : '☆'}</button></div>`; }).join('');
        res.querySelectorAll('.stocks-hit').forEach((bt) => bt.addEventListener('click', () => {
          const x = j.results[Number(bt.dataset.i)];
          res.innerHTML = '';
          input.value = x.name;
          openStock({ t: x.ticker, n: x.name });
        }));
        res.querySelectorAll('.stocks-rs').forEach((bt) => bt.addEventListener('click', () => {
          const x = j.results[Number(bt.dataset.i)];
          let a = wLoad();
          if (a.some((y) => y.t === x.ticker)) a = a.filter((y) => y.t !== x.ticker);
          else if (a.length >= 10) { alert('관심종목은 10개까지예요. 하나를 빼고 넣어 주세요.'); return; }
          else a.push({ t: x.ticker, n: x.name });
          wSave(a); paintWatch(); paintRes();
        }));
      };
      paintRes();
    } catch (_) { if (my === seq) res.innerHTML = '<div class="stocks-hint">검색이 안 됐어요. 잠시 뒤 다시 해 보세요.</div>'; }
  };
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 300); });
  sec.appendChild(wrap);
  stocksUi.bar = bar;
  stocksShow(stocksUi.sub);
}
function stocksShow(id) {
  stocksUi.sub = id;
  stocksUi.bar.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.sub === id));
  for (const st of STOCKS) {
    const box = stocksUi.frames[st.id];
    box.hidden = st.id !== id;
    const fr = box.querySelector('iframe');
    if (st.id === id && state.tab === 'stocks' && !fr.getAttribute('src')) fr.setAttribute('src', st.src);
  }
  if (stocksUi.frames.search) stocksUi.frames.search.hidden = id !== 'search';
}
function stocksOnShow() { stocksShow(stocksUi.sub); }

// ---- 시작 ------------------------------------------------------------------
const refreshSecEl = document.getElementById('refreshSec'); if (refreshSecEl) refreshSecEl.textContent = String(REFRESH_MS / 1000);
buildTabBar();
buildSections();
buildGroupSubbars();
bindControls();
syncViewControls();
tickClock();
setInterval(tickClock, 1000);
refreshAll();
setInterval(refreshAll, REFRESH_MS);
updateFearGreed();
setInterval(updateFearGreed, FEARGREED_REFRESH_MS);
updateNews();
setInterval(updateNews, NEWS_REFRESH_MS);
setInterval(updateYieldCurve, NEWS_REFRESH_MS); // 하루 1회 갱신되는 데이터라 자주 돌 필요는 없지만 서버가 캐싱하므로 부담 없음
lazyStart(); // 게으른 전략 탭 갱신 타이머
coinStart(); // 코인 탭 갱신 타이머 (코인 탭이 보일 때만 실제로 요청함)
ALLOC_KR.start(); ALLOC_US.start(); // 자산배분 탭 시세 갱신 타이머 (탭이 보일 때만)
