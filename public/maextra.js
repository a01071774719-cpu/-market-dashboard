/* 차트 이평선 여유분 3개 — 사용자가 일수·색·두께·점선을 직접 정한다. 7개 차트 화면(S&P·나스닥·코스피·금·비트코인·이더리움·달러원)이 같이 쓴다.
   설정은 브라우저(localStorage 'maextra.v1')에 저장되고, 같은 사이트의 모든 차트에 똑같이 적용된다. 기존 5·20·60·120·240선은 건드리지 않는다. */
(function () {
  const KEY = 'maextra.v1';
  const DEF_COL = ['#8e24aa', '#00acc1', '#795548'];
  let slots = [0, 1, 2].map((i) => ({ n: 0, c: DEF_COL[i], w: 2, d: false }));
  try {
    const sv = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (Array.isArray(sv)) sv.slice(0, 3).forEach((s, i) => { if (s && typeof s === 'object') slots[i] = { n: Math.max(0, Math.min(1000, +s.n || 0)), c: /^#[0-9a-f]{6}$/i.test(s.c) ? s.c : DEF_COL[i], w: [1, 2, 3, 4].includes(+s.w) ? +s.w : 2, d: !!s.d }; });
  } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(slots)); } catch (e) {} };

  // ---- 이동평균 계산(현재 화면의 봉 기준: 일봉이면 N일, 주봉이면 N주, 월봉이면 N개월) ----
  const cache = {};
  function maArr(n) {
    const last = D.length ? D[D.length - 1][4] : 0, c = cache[n];
    if (c && c.ref === D && c.len === D.length && c.last === last) return c.arr;
    const arr = new Array(D.length);
    let s = 0;
    for (let i = 0; i < D.length; i++) {
      s += D[i][4];
      if (i >= n) s -= D[i - n][4];
      arr[i] = i >= n - 1 ? s / n : null;
    }
    cache[n] = { ref: D, len: D.length, last, arr };
    return arr;
  }
  const active = () => slots.filter((s) => s.n >= 2);

  function mxDraw() {
    const u0 = document.getElementById('mxu'); if (u0) u0.textContent = (typeof UNIT !== 'undefined' && UNIT[TF]) || '일';
    const act = active();
    if (!act.length || !D.length || typeof yMap !== 'function') return;
    const i0 = Math.max(0, Math.floor(first) - 1), i1 = Math.min(D.length - 1, Math.ceil(first + nvis()) + 1);
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.beginPath(); ctx.rect(0, 0, plotW(), H - PADB); ctx.clip();
    for (const s of act) {
      const arr = maArr(s.n);
      ctx.strokeStyle = s.c; ctx.lineWidth = s.w; ctx.setLineDash(s.d ? [5, 4] : []); ctx.lineJoin = 'round';
      ctx.beginPath();
      let st = false;
      for (let i = i0; i <= i1; i++) {
        const v = arr[i]; if (v == null) continue;
        const x = xOf(i), y = yMap(v);
        if (!st) { ctx.moveTo(x, y); st = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 위쪽 숫자 줄에도 내가 넣은 이평선 값을 붙인다
  const _info = window.info;
  window.info = function () {
    _info.apply(this, arguments);
    const act = active(); if (!act.length || !D.length) return;
    const el = document.getElementById('info'); if (!el) return;
    const i = sel >= 0 && sel < D.length ? sel : D.length - 1, u = (typeof UNIT !== 'undefined' && UNIT[TF]) || '일';
    const txt = act.map((s) => { const v = maArr(s.n)[i]; return `<span style="color:${s.c}">${s.n}${u} ${v == null ? '-' : fmt(v)}</span>`; }).join(' · ');
    const h = el.innerHTML, k = h.indexOf('<br>');
    el.innerHTML = k < 0 ? h + ' · ' + txt : h.slice(0, k) + ' · ' + txt + h.slice(k);
  };
  const _draw = window.draw;
  window.draw = function () { _draw.apply(this, arguments); mxDraw(); };

  // ---- 화면: "＋이평선" 버튼과 3칸 설정판 ----
  const css = document.createElement('style');
  css.textContent = '#mxp{padding:4px 10px 6px;display:flex;flex-direction:column;gap:6px;border-bottom:1px solid var(--mut)}#mxp[hidden]{display:none}' +
    '.mxr{display:flex;align-items:center;gap:6px;flex-wrap:nowrap}.mxr b{font-size:12.5px;min-width:16px}' +
    '.mxr input[type=number]{width:62px;font:inherit;font-size:13px;padding:4px 6px;border:1px solid var(--mut);border-radius:6px;background:transparent;color:var(--fg)}' +
    '.mxr input[type=color]{width:34px;height:28px;padding:0;border:1px solid var(--mut);border-radius:6px;background:transparent}' +
    '.mxr select{font:inherit;font-size:12.5px;padding:4px 4px;border:1px solid var(--mut);border-radius:6px;background:var(--bg);color:var(--fg)}' +
    '.mxr label{font-size:12.5px;display:flex;align-items:center;gap:3px;white-space:nowrap}.mxr button{padding:3px 8px}.mxh{font-size:11.5px;color:var(--mut)}' +
    'body.fs #mxp{padding:2px 10px 3px;gap:3px}';
  document.head.appendChild(css);
  const bar = document.getElementById('bar'), panel = document.createElement('div');
  panel.id = 'mxp'; panel.hidden = true;
  const unit = () => (typeof UNIT !== 'undefined' && UNIT[TF]) || '일';
  panel.innerHTML = '<div class="mxh">내가 넣는 이평선 3개 · 숫자를 지우면 선이 사라져요 · <span id="mxu">일</span> 기준 · 이 기기에 저장돼요</div>' +
    slots.map((s, i) => `<div class="mxr" data-i="${i}"><b>${'①②③'[i]}</b><input type="number" inputmode="numeric" min="2" max="1000" placeholder="일수" value="${s.n || ''}"><input type="color" value="${s.c}"><select>${[1, 2, 3, 4].map((w) => `<option value="${w}"${w === s.w ? ' selected' : ''}>두께 ${w}</option>`).join('')}</select><label><input type="checkbox"${s.d ? ' checked' : ''}>점선</label><button type="button" class="mxx">지우기</button></div>`).join('');
  bar.after(panel);
  const btn = document.createElement('button');
  btn.id = 'mxb'; btn.textContent = '＋이평선';
  const fsb = document.getElementById('fs'); bar.insertBefore(btn, fsb || null);
  const mark = () => btn.classList.toggle('on', active().length > 0 || !panel.hidden);
  mark();
  btn.addEventListener('click', () => { panel.hidden = !panel.hidden; mark(); document.getElementById('mxu').textContent = unit(); if (typeof resize === 'function') resize(); });
  panel.querySelectorAll('.mxr').forEach((row) => {
    const i = +row.dataset.i, num = row.querySelector('input[type=number]'), col = row.querySelector('input[type=color]'), sel2 = row.querySelector('select'), dash = row.querySelector('input[type=checkbox]');
    const apply = () => { slots[i] = { n: Math.max(0, Math.min(1000, Math.floor(+num.value) || 0)), c: col.value, w: +sel2.value, d: dash.checked }; save(); mark(); draw(); };
    num.addEventListener('input', apply); col.addEventListener('input', apply); sel2.addEventListener('change', apply); dash.addEventListener('change', apply);
    row.querySelector('.mxx').addEventListener('click', () => { num.value = ''; apply(); });
  });
  if (typeof D !== 'undefined' && D.length) draw();
})();
