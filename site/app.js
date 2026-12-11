(() => {
'use strict';
// news.js 는 이 파일과 같은 폴더에서 다시 읽는다(rookieb.com/stove/ 에서 열려도 github.io 의 news.js)
const HERE = ((document.currentScript && document.currentScript.src) || location.href).replace(/[^/]*$/, '');
const D = window.STOVE;
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ic = n => `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
const TEAM = Object.fromEntries(D.teams.map(t => [t.c, t]));
const BYID = Object.fromEntries(D.players.map(p => [p.id, p]));
const POS = ['투수', '포수', '내야수', '외야수'];
const OUT_LABEL = { for: '외국인 선수', fa: '올해 FA 승인 선수', dev: '육성선수', mil: '군보류 선수(2026년 12월 상무 입대)' };
const OKID = id => BYID[id] && (BYID[id].st === 'reg' || BYID[id].st === 'chk');
// KBO 야구규약 FA 보상 (등급 → 보호 인원, 선수 보상 때 연봉 배수, 금전만일 때 배수)
const COMP = { A: { keep: 20, withP: 2, cash: 3 }, B: { keep: 25, withP: 1, cash: 2 }, C: { keep: 0, withP: 0, cash: 1.5 } };
const RB = 'https://rookieb.com';

/* ---------- 상태 ---------- */
const KEY = 'stove.v1';
let S = { team: null, mode: 20, lists: {}, tab: 'protect' };
try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
// 저장해 둔 명단에서 그 뒤 명단 밖이 된 선수(입대 등)는 뺀다
for (const t in S.lists) for (const m in S.lists[t]) S.lists[t][m] = (S.lists[t][m] || []).filter(OKID);
let ui = { q: '', pos: '전체', sort: 'sal', openOut: false, faSeg: 'left', faOpen: null, year: null, salQ: '', salAll: false, who: '전체', undo: [] };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
const list = (t = S.team, m = S.mode) => ((S.lists[t] ||= {})[m] ||= []);

/* ---------- 도우미 ---------- */
const won = v => {            // 만원 → "4억 8,000만"
  if (v == null) return '';
  const e = Math.floor(v / 10000), m = Math.round(v % 10000);
  return (e ? e.toLocaleString() + '억' : '') + (m ? (e ? ' ' : '') + m.toLocaleString() + '만' : '') || '0';
};
const age = b => {
  if (!b) return null;
  const [y, m, d] = b.split('-').map(Number), n = new Date();
  return n.getFullYear() - y - ((n.getMonth() + 1 < m || (n.getMonth() + 1 === m && n.getDate() < d)) ? 1 : 0);
};
const meta = p => [p.p, age(p.b) != null ? `만 ${age(p.b)}세` : '', p.j ? `${2026 - p.j + 1}년차` : ''].filter(Boolean).join(' · ');
const salTxt = p => p.s != null ? won(p.s) : (p.sx || '');
const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 1800); };
const teamPlayers = t => D.players.filter(p => p.t === t);
const cand = t => teamPlayers(t).filter(p => p.st === 'reg' || p.st === 'chk');
const sorters = {
  sal: (a, b) => (b.s || 0) - (a.s || 0) || b.v - a.v,
  vol: (a, b) => b.v - a.v || (b.s || 0) - (a.s || 0),
  young: (a, b) => (b.b || '').localeCompare(a.b || ''),
  no: (a, b) => (a.no === '' ? 999 : +a.no) - (b.no === '' ? 999 : +b.no),
};
const faSalary = f => {
  const c = Object.values(TEAM).find(t => t.s === f.team_from);
  const p = D.players.find(p => p.st === 'fa' && p.n === f.name && p.p === f.pos && (!c || p.t === c.c));
  return p ? p.s : null;
};

/* ---------- 구단 줄 ---------- */
function drawTeams() {
  $('#teams').innerHTML = D.teams.map(t => {
    const n = (S.lists[t.c]?.[S.mode] || []).length;
    return `<button role="tab" style="--c:${t.col}" data-team="${t.c}" class="${t.c === S.team ? 'on' : ''}" aria-selected="${t.c === S.team}">${t.s}${n && S.tab === 'protect' ? `<i class="num">${n}</i>` : ''}</button>`;
  }).join('');
  document.documentElement.style.setProperty('--team', S.team ? TEAM[S.team].col : '#ece8df');
  $('#tabs').querySelectorAll('a').forEach(a => a.classList.toggle('on', a.dataset.tab === S.tab));
}

/* ---------- 1. 보호명단 ---------- */
function rowHTML(p, on, full) {
  return `<button class="row${on ? ' on' : ''}${full ? ' full' : ''}" data-pick="${p.id}" aria-pressed="${on}">
    <span class="ck">${ic('check')}</span><span class="no num">${esc(p.no)}</span>
    <span><span class="nm">${esc(p.n)}${p.st === 'chk' ? '<em>군보류 여부 확인 필요</em>' : ''}</span><span class="meta" style="display:block">${meta(p)}</span>${p.l ? `<span class="meta st" style="display:block">${esc(p.l)}</span>` : ''}</span>
    <span class="sal num">${salTxt(p)}</span></button>`;
}
function lockerHTML(inSheet) {
  const t = TEAM[S.team], L = list(), full = L.length >= S.mode;
  const ps = L.map(id => BYID[id]).filter(Boolean);
  const cnt = POS.map(x => `<span>${x.replace('수', '')} <b class="num">${ps.filter(p => p.p === x).length}</b></span>`).join('');
  const plates = [];
  for (let i = 0; i < S.mode; i++) {
    const p = ps[i];
    plates.push(p ? `<div class="plate fill"><i class="num">${esc(p.no) || '–'}</i><b>${esc(p.n)}</b><u>${p.p[0]}</u><button data-pick="${p.id}" aria-label="${esc(p.n)} 빼기">${ic('x')}</button></div>`
      : `<div class="plate slot"></div>`);
  }
  const sum = ps.reduce((a, p) => a + (p.s || 0), 0);
  let extra = '';
  if (full) {
    const left = cand(S.team).filter(p => !L.includes(p.id)).sort(sorters.vol).slice(0, 5);
    extra = `<div class="left-out"><h3>명단 밖에 남는 선수</h3><ol>${left.map(p => `<li><b>${esc(p.n)}</b><span>${p.p} · ${p.l ? esc(p.l.split(' · ').slice(0, 2).join(' · ')) : '1군 기록 없음'}</span></li>`).join('')}</ol></div>
    <a class="after" href="${RB}/musa2/?src=stove" target="_blank" rel="noopener"><img src="rookieb.png" alt=""><span><b>무사 2루에서 한 점을 낼 수 있을까요?</b><span>ROOKIE B 승부치기 3D 야구</span></span>${ic('out')}</a>`;
  }
  const other = S.mode === 20 ? 25 : 20;
  return `<aside class="locker" aria-label="내 보호명단">
    <div class="lk-head"><div><b>${t.name}</b><span>${S.mode === 20 ? 'A등급 FA 보상' : 'B등급 FA 보상'} 보호선수</span></div><div class="lk-count num">${L.length}<small>/${S.mode}</small></div></div>
    <div class="vent"></div>
    <div class="lk-pos">${cnt}</div>
    <div class="plates">${plates.join('')}</div>
    <div class="lk-sum"><span>보호선수 올해 연봉 합</span><b class="num">${sum ? won(sum) + '원' : '–'}</b></div>
    ${extra}
    <div class="lk-act">
      <button class="btn pri wide" data-act="share" ${L.length ? '' : 'disabled'}>${ic('down')}이미지로 저장</button>
      <button class="btn" data-act="link" ${L.length ? '' : 'disabled'}>${ic('link')}링크 복사</button>
      <button class="btn" data-act="undo" ${ui.undo.length ? '' : 'disabled'}>${ic('undo')}되돌리기</button>
      ${S.mode === 20 && full ? `<button class="btn team wide" data-act="to25">이 20명에 5명 더해 25인 짜기</button>` : ''}
      <button class="btn wide ghost" data-act="clear" ${L.length ? '' : 'disabled'} >명단 비우기</button>
    </div></aside>`;
}
function drawProtect() {
  if (!S.team) {
    const left = D.fa.filter(f => f.approved && f.status !== 'signed').length;
    $('#main').innerHTML = `<div class="phead"><div><p class="eye">2027 Stove League</p><h1>어느 구단의 보호명단을 짜 볼까요?</h1><p class="lead">구단을 고르면 선수 명단과 올해 연봉이 나옵니다.</p></div></div>
      <div class="pickgrid">${D.teams.map(t => `<button data-team="${t.c}" style="--c:${t.col}"><b>${t.name}</b><span class="num">후보 ${cand(t.c).length}명</span></button>`).join('')}</div>
      <a class="quiz" href="#fa" data-tab="fa"><span class="gr A">FA</span><span><b>남은 FA ${left}명</b><span>등급과 보상 금액을 볼 수 있습니다</span></span>${ic('chev')}</a>`;
    $('#dock').hidden = true; return;
  }
  const L = list(), full = L.length >= S.mode;
  let ps = cand(S.team);
  if (ui.q) ps = ps.filter(p => p.n.includes(ui.q));
  if (ui.pos !== '전체') ps = ps.filter(p => p.p === ui.pos);
  ps.sort(sorters[ui.sort]);
  const groups = ui.pos === '전체' && ui.sort !== 'no' && !ui.q ? POS.map(x => [x, ps.filter(p => p.p === x)]) : [['', ps]];
  const out = teamPlayers(S.team).filter(p => OUT_LABEL[p.st]);
  const outCnt = Object.keys(OUT_LABEL).map(k => [OUT_LABEL[k], out.filter(p => p.st === k)]).filter(g => g[1].length);
  $('#main').innerHTML = `
  <div class="phead">
    <div><p class="eye">Protected ${S.mode}</p><h1>${TEAM[S.team].name} 보호선수 ${S.mode}인</h1>
    <p class="lead">${S.mode === 20 ? 'A등급 FA를 영입한 구단은 20명만 지킬 수 있습니다.' : 'B등급 FA를 영입한 구단은 25명을 지킬 수 있습니다.'} 고른 내용은 이 기기에 바로 저장됩니다.</p></div>
    <div class="seg" role="tablist"><button data-mode="20" class="${S.mode === 20 ? 'on' : ''}">20인<small>A등급</small></button><button data-mode="25" class="${S.mode === 25 ? 'on' : ''}">25인<small>B등급</small></button></div>
  </div>
  <div class="cols"><div>
    <div class="tools">
      <label class="search">${ic('search')}<input id="q" type="search" placeholder="선수 이름" value="${esc(ui.q)}" autocomplete="off"></label>
      <select id="sort" aria-label="정렬">${[['sal', '연봉 높은 순'], ['vol', '출전 많은 순'], ['young', '나이 어린 순'], ['no', '등번호 순']].map(([v, l]) => `<option value="${v}"${ui.sort === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
    </div>
    <div class="seg" style="max-width:100%;overflow-x:auto">${['전체', ...POS].map(x => `<button data-pos="${x}" class="${ui.pos === x ? 'on' : ''}">${x}</button>`).join('')}</div>
    ${groups.map(([g, a]) => a.length ? `${g ? `<div class="grp">${g}<span>${a.length}명</span></div>` : '<div style="height:20px"></div>'}<div class="rows">${a.map(p => rowHTML(p, L.includes(p.id), full)).join('')}</div>` : '').join('') || '<p class="empty">찾는 선수가 없습니다.</p>'}
    ${out.length ? `<button class="fold" data-act="out" aria-expanded="${ui.openOut}"><span style="color:var(--ink)">자동으로 빠지는 선수 ${out.length}명<span>${outCnt.map(g => `${g[0]} ${g[1].length}`).join(' · ')}</span></span>${ic('chev')}</button>
    ${ui.openOut ? outCnt.map(([g, a]) => `<div class="grp">${g}<span>${a.length}명</span></div><div class="rows">${a.sort(sorters.no).map(p => `<div class="row static"><span class="no num">${esc(p.no)}</span><span><span class="nm">${esc(p.n)}</span><span class="meta" style="display:block">${meta(p)}</span></span><span class="sal num">${salTxt(p)}</span></div>`).join('')}</div>`).join('') : ''}` : ''}
  </div>${lockerHTML()}</div>`;
  const dock = $('#dock');
  dock.hidden = false;
  dock.innerHTML = `<b class="num">${L.length}/${S.mode}</b><span>${full ? '다 채웠습니다' : `${S.mode - L.length}명 더 고르세요`}</span>
    <button class="ic" data-act="undo" aria-label="되돌리기" ${ui.undo.length ? '' : 'disabled style="opacity:.4"'}>${ic('undo')}</button><button data-act="sheet">${full ? '저장·공유' : '명단 보기'}</button>`;
}
function pick(id) {
  const L = list(), i = L.indexOf(id);
  if (i >= 0) L.splice(i, 1);
  else if (L.length >= S.mode) return toast(`${S.mode}명을 다 채웠습니다. 한 명을 빼고 넣어 주세요.`);
  else L.push(id);
  ui.undo.push({ t: S.team, m: S.mode, id });
  if (ui.undo.length > 40) ui.undo.shift();
  save(); redraw(true);
  if (L.length === S.mode && i < 0) { toast(`${S.mode}명을 다 채웠습니다`); if (matchMedia('(max-width:979px)').matches) openSheet(); }
}
function undo() {
  const u = ui.undo.pop(); if (!u) return;
  S.team = u.t; S.mode = u.m;
  const L = list(), i = L.indexOf(u.id);
  i >= 0 ? L.splice(i, 1) : L.push(u.id);
  save(); redraw(true);
}

/* ---------- 공유 ---------- */
function shareURL() {
  return location.origin + location.pathname + `#p=${S.team}.${S.mode}.${list().join('-')}`;
}
function readShare() {
  const m = location.hash.match(/^#p=([A-Z]{2})\.(20|25)\.([\d-]+)$/);
  if (!m || !TEAM[m[1]]) return false;
  const ids = m[3].split('-').filter(id => OKID(id) && BYID[id].t === m[1]).slice(0, +m[2]);
  S.team = m[1]; S.mode = +m[2]; S.tab = 'protect';
  const cur = list();
  if (cur.join() !== ids.join()) { if (cur.length) ui.undo = []; S.lists[S.team][S.mode] = ids; }
  save(); history.replaceState(null, '', '#protect');
  return true;
}
async function shareImage(kind) {
  await document.fonts.ready;
  const story = kind === 'story', W = 1080, H = story ? 1920 : 1080, t = TEAM[S.team];
  const ps = list().map(id => BYID[id]).filter(Boolean).sort((a, b) => POS.indexOf(a.p) - POS.indexOf(b.p));
  const ids = new Set(ps.map(p => p.id)), rest = cand(S.team).filter(p => !ids.has(p.id)).sort((a, b) => (b.s || 0) - (a.s || 0));
  const logo = await new Promise(r => { const im = new Image(); im.onload = () => r(im); im.onerror = () => r(null); im.src = 'rookieb.png'; });
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  const F = (w, s) => `${w} ${s}px "Wanted Sans Variable","Malgun Gothic",sans-serif`, M = (w, s) => `${w} ${s}px "Geist Mono Variable",Consolas,monospace`;
  x.fillStyle = '#0d0d0c'; x.fillRect(0, 0, W, H);
  // 종이 라인업 카드 한 장
  const cx = story ? 60 : 36, cy = story ? 150 : 36, cw = W - cx * 2, ch = story ? 1620 : H - 72, pad = story ? 56 : 48, L = cx + pad, R = cx + cw - pad;
  x.fillStyle = '#eee9de'; x.fillRect(cx, cy, cw, ch);
  x.fillStyle = t.col; x.fillRect(cx, cy, cw, 20);
  x.textBaseline = 'alphabetic';
  x.fillStyle = '#6d675b'; x.font = F(500, 28); x.fillText(`팬이 고른 ${S.mode === 20 ? 'A등급' : 'B등급'} FA 보상 보호명단`, L, cy + 92);
  // 오른쪽 위 표시: 로고 + rookieb.com
  x.textAlign = 'right'; x.fillStyle = '#16150f'; x.font = F(700, 28); x.fillText('rookieb.com', R, cy + 92);
  if (logo) x.drawImage(logo, R - x.measureText('rookieb.com').width - 52, cy + 60, 40, 40);
  const hy = cy + (story ? 190 : 170);
  x.font = M(500, story ? 84 : 68); x.fillText(`${ps.length}`, R - 74, hy);
  x.fillStyle = '#6d675b'; x.font = M(400, 30); x.fillText(`/${S.mode}`, R, hy); x.textAlign = 'left';
  x.fillStyle = '#16150f'; x.font = F(720, story ? 84 : 68); x.fillText(t.name, L, hy);
  // 실밥
  const sy = hy + (story ? 46 : 36);
  x.strokeStyle = '#d5432f'; x.lineWidth = 2.6; x.lineCap = 'round'; x.lineJoin = 'round';
  for (let px = L; px < R - 10; px += 22) { x.beginPath(); x.moveTo(px, sy - 8); x.lineTo(px + 8, sy); x.lineTo(px, sy + 8); x.stroke(); }
  // 아래쪽: 연봉 합 · 명단 밖 선수 · 바닥 글
  const lh = story ? 40 : 30, nfs = story ? 27 : 22, maxL = story ? 4 : 2, hasRest = rest.length > 0;
  const tail = (story ? 78 : 56) + (hasRest ? (story ? 62 : 46) + maxL * lh : 0) + (story ? 60 : 44) + (story ? 70 : 50);
  const rows = Math.ceil(S.mode / 2), y0 = sy + (story ? 40 : 24);
  const rh = Math.min(story ? 96 : 62, (cy + ch - tail - y0) / rows), gap = 44, colW = (cw - pad * 2 - gap) / 2, fs = Math.min(40, rh * .52);
  for (let i = 0; i < S.mode; i++) {
    const px = L + (i >= rows ? colW + gap : 0), py = y0 + (i % rows) * rh, base = py + rh * .66, p = ps[i];
    x.strokeStyle = 'rgba(22,21,15,.16)'; x.lineWidth = 1.5; x.setLineDash(p ? [] : [6, 6]);
    x.beginPath(); x.moveTo(px, py + rh - 1); x.lineTo(px + colW, py + rh - 1); x.stroke(); x.setLineDash([]);
    if (!p) continue;
    x.fillStyle = t.col; x.font = M(600, fs * .78); x.textAlign = 'right'; x.fillText(p.no || '–', px + fs * 1.15, base); x.textAlign = 'left';
    x.fillStyle = '#16150f'; x.font = F(700, fs); x.fillText(p.n, px + fs * 1.6, base);
    const nw = x.measureText(p.n).width;
    x.fillStyle = '#6d675b'; x.font = F(500, fs * .5); x.fillText(p.p.replace('수', ''), px + fs * 1.6 + nw + 10, base);
    x.fillStyle = '#16150f'; x.font = F(600, fs * .62); x.textAlign = 'right'; x.fillText(p.s != null ? won(p.s) : '–', px + colW, base); x.textAlign = 'left';
  }
  let y = y0 + rows * rh + (story ? 54 : 38);
  x.fillStyle = '#6d675b'; x.font = F(500, nfs); x.fillText('보호선수 올해 연봉 합', L, y);
  x.fillStyle = '#16150f'; x.font = F(700, nfs + 3); x.textAlign = 'right'; x.fillText(won(ps.reduce((a, p) => a + (p.s || 0), 0)) + '원', R, y); x.textAlign = 'left';
  if (hasRest) {
    y += story ? 62 : 46;
    x.fillStyle = '#d5432f'; x.font = F(700, nfs); x.fillText(`명단 밖 ${rest.length}명`, L, y);
    x.fillStyle = '#6d675b'; x.font = F(500, nfs - 4); x.textAlign = 'right'; x.fillText('올해 연봉 높은 순', R, y); x.textAlign = 'left';
    x.fillStyle = '#16150f'; x.font = F(500, nfs);
    const maxW = R - L, lines = ['']; let used = 0;
    for (const p of rest) {
      const cur = lines[lines.length - 1], next = cur ? cur + ', ' + p.n : p.n;
      if (x.measureText(next).width <= maxW) lines[lines.length - 1] = next;
      else if (lines.length < maxL) lines.push(p.n);
      else break;
      used++;
    }
    if (used < rest.length) {      // 다 못 적으면 마지막 줄 끝을 "외 n명"으로
      let names = lines[lines.length - 1].split(', ');
      while (names.length > 1 && x.measureText(`${names.join(', ')} 외 ${rest.length - used}명`).width > maxW) { names.pop(); used--; }
      lines[lines.length - 1] = `${names.join(', ')} 외 ${rest.length - used}명`;
    }
    lines.forEach(s => { y += lh; x.fillText(s, L, y); });
  }
  const out = teamPlayers(S.team), cnt = k => out.filter(p => p.st === k).length;
  const auto = [['올해 FA', 'fa'], ['군보류', 'mil'], ['외국인', 'for'], ['육성선수', 'dev']].map(([n, k]) => [n, cnt(k)]).filter(v => v[1]).map(v => v.join(' ')).join(' · ');
  x.fillStyle = '#6d675b'; x.font = F(500, nfs - 3);
  if (auto) x.fillText('고르지 않아도 되는 선수 · ' + auto, L, cy + ch - (story ? 92 : 68), R - L);
  x.font = F(500, story ? 24 : 20);
  x.fillText(`스토브리그 보드 · KBO 공식 명단 ${D.asof} 기준`, L, cy + ch - (story ? 44 : 30));
  return c.toDataURL('image/png');
}
async function openShare(kind = 'story') {
  const url = await shareImage(kind);
  $('#sheetBody').innerHTML = `<div class="sheet-x"><button data-close aria-label="닫기">${ic('x')}</button></div>
    <div class="share-prev"><div class="seg"><button data-sharekind="story" class="${kind === 'story' ? 'on' : ''}">스토리 9:16</button><button data-sharekind="sq" class="${kind === 'sq' ? 'on' : ''}">정사각</button></div>
    <div><img src="${url}" alt="${TEAM[S.team].name} 보호명단 이미지"></div>
    <div class="lk-act"><a class="btn pri" download="${TEAM[S.team].s}_보호${S.mode}인.png" href="${url}">${ic('down')}이미지 저장</a><button class="btn" data-act="link">${ic('link')}링크 복사</button></div></div>`;
  $('#sheet').hidden = false;
}
function openSheet() {
  $('#sheetBody').innerHTML = `<div class="sheet-x"><button data-close aria-label="닫기">${ic('x')}</button></div>` + lockerHTML(true);
  $('#sheet').hidden = false; $('#sheet').dataset.kind = 'locker';
}
const closeSheet = () => { $('#sheet').hidden = true; $('#sheet').dataset.kind = ''; };

/* ---------- 2. FA 시장 ---------- */
function compHTML(f) {
  const s = faSalary(f), r = COMP[f.grade];
  if (!r) return '';
  if (s == null) return `<dt>보상</dt><dd>올해 연봉이 확인되면 계산합니다.</dd>`;
  const a = r.keep ? `<dd>보호선수 ${r.keep}명 밖 1명과 <b class="num">${won(s * r.withP)}원</b></dd><dt></dt><dd>선수 없이 <b class="num">${won(s * r.cash)}원</b></dd>` : `<dd>선수 없이 <b class="num">${won(s * r.cash)}원</b></dd>`;
  return `<dt>다른 구단이 영입하면</dt>${a}`;
}
function drawFA() {
  const fa = D.fa.filter(f => f.approved !== false);
  const left = fa.filter(f => f.status !== 'signed'), done = fa.filter(f => f.status === 'signed');
  const go = { A: 0, B: 1, C: 2 };
  const show = (ui.faSeg === 'left' ? left : done).slice().sort((a, b) => (go[a.grade] ?? 3) - (go[b.grade] ?? 3) || (faSalary(b) || 0) - (faSalary(a) || 0));
  const row = f => {
    const s = faSalary(f), open = ui.faOpen === f.name + f.team_from + f.pos, signed = f.status === 'signed';
    const deal = signed ? `<span class="deal num">${f.total_eok != null ? `${f.years ? f.years + '년 ' : ''}${f.total_eok}억` : '계약'}<small>${esc(f.team_to || '')}${f.team_to && f.team_to !== f.team_from ? ' 이적' : ' 잔류'}</small></span>`
      : `<span class="deal num">${s != null ? won(s) : ''}<small>올해 연봉</small></span>`;
    const c = Object.values(TEAM).find(t => t.s === f.team_from);
    return `<button class="fa-row" data-fa="${esc(f.name + f.team_from + f.pos)}" aria-expanded="${open}"><span class="gr ${f.grade || 'N'}">${f.grade || '–'}</span>
      <span><span class="nm">${esc(f.name)}</span><span class="meta" style="display:block">${esc(f.team_from)} · ${esc(f.pos || '')}${f.kind ? ' · ' + esc(f.kind) : ''}</span></span>${deal}${ic('chev')}</button>
      ${open ? `<div class="fa-more"><dl>${signed ? `<dt>계약</dt><dd>${esc(f.team_to || '')} ${f.years ? f.years + '년 ' : ''}${f.total_eok != null ? `총액 <b>${f.total_eok}억 원</b>` : ''}${[['계약금', f.bonus_eok], ['연봉', f.salary_eok], ['옵션', f.option_eok]].filter(x => x[1] != null).map(x => ` · ${x[0]} ${x[1]}억`).join('')}</dd>${f.announced ? `<dt>발표</dt><dd>${esc(f.announced)}</dd>` : ''}${f.compensation ? `<dt>보상</dt><dd>${esc(f.compensation)}</dd>` : ''}` : compHTML(f)}
        ${s != null && signed ? `<dt>올해 연봉</dt><dd class="num">${won(s)}원</dd>` : ''}</dl>
        <div class="acts">${c && !signed && COMP[f.grade]?.keep ? `<button class="chip" data-goteam="${COMP[f.grade].keep}">${ic('list')}보호 ${COMP[f.grade].keep}인 짜 보기</button>` : ''}<button class="chip" data-gonews="${esc(f.name)}">${ic('news')}${esc(f.name)} 뉴스</button>${f.source_url ? `<a class="chip" href="${esc(f.source_url)}" target="_blank" rel="noopener">${ic('out')}출처</a>` : ''}</div></div>` : ''}`;
  };
  $('#main').innerHTML = `
  <div class="phead"><div><p class="eye">Free Agents</p><h1>2027 FA 시장</h1><p class="lead">KBO가 승인한 선수와 계약 발표를 모았습니다.</p></div></div>
  <div class="kpis"><div><b class="num">${left.length}</b><span>남은 선수</span></div><div><b class="num">${done.length}</b><span>계약 완료</span></div><div><b class="num">${fa.length}</b><span>승인 선수</span></div></div>
  <div class="seg"><button data-faseg="left" class="${ui.faSeg === 'left' ? 'on' : ''}">남은 선수</button><button data-faseg="done" class="${ui.faSeg === 'done' ? 'on' : ''}">계약 완료</button></div>
  <div class="rows" style="margin-top:20px">${show.map(row).join('') || '<p class="empty">해당하는 선수가 없습니다.</p>'}</div>
  <section class="section"><h2>A·B·C 등급은 무엇인가요</h2>
    <p class="lead">등급에 따라 선수를 데려가는 구단이 원소속 구단에 주는 보상이 달라집니다.</p>
    <div class="grades">${gradeCards()}</div>
    <p class="note">${esc(D.rulesNote || '')}</p>
    <a class="quiz" href="${RB}/game/baseball-quiz/?src=stove" target="_blank" rel="noopener"><img src="rookieb.png" alt=""><span><b>오늘의 야구 퀴즈를 풀어 보세요</b><span>ROOKIE B에서 매일 문제가 바뀝니다</span></span>${ic('out')}</a>
  </section>`;
}
function gradeCards() {
  const G = D.grades || [];
  return G.map(g => `<div class="grade"><span class="gr ${g.g}">${g.g}</span><h3>${esc(g.who)}</h3><p>${esc(g.desc || '')}</p><ul>${g.comp.map(c => `<li>${c}</li>`).join('')}</ul></div>`).join('');
}

/* ---------- 3. 구단 재정 ---------- */
function drawMoney() {
  const years = [...new Set(D.capRows.map(r => r[0]))].sort((a, b) => b - a);
  const est = ui.year === 2026; // 2026 칸: 공식 합계가 없어 연봉만 더한 값
  const y = est ? 2026 : ui.year && years.includes(ui.year) ? ui.year : years[0];
  const CAP26 = 1439723;
  const rows = est ? D.teams.map(t => [2026, t.s, teamPlayers(t.c).filter(p => p.s != null && p.st !== 'for' && p.j !== 2026).map(p => p.s).sort((a, b) => b - a).slice(0, 40).reduce((a, v) => a + v, 0), CAP26]).sort((a, b) => b[2] - a[2])
    : D.capRows.filter(r => r[0] === y).sort((a, b) => b[2] - a[2]);
  const cap = rows[0]?.[3] || 0, max = Math.max(cap, ...rows.map(r => r[2])) * 1.04;
  const bars = rows.map(r => {
    const c = D.teams.find(t => t.s === r[1]), over = r[2] > cap, d = Math.abs(cap - r[2]);
    return `<button class="bar${c && c.c === S.team ? ' me' : ''}" data-team="${c ? c.c : ''}"><span class="t">${r[1]}</span>
      <span class="track"><span class="cap" style="left:${cap / max * 100}%"></span><span class="fillb" style="width:${Math.min(r[2], cap) / max * 100}%"></span>${over && !est ? `<span class="over" style="left:${cap / max * 100}%;width:${(r[2] - cap) / max * 100}%"></span>` : ''}</span>
      <span class="v num${over && !est ? ' o' : ''}">${est ? won(r[2]) : (over ? '초과' : '여유') + ' ' + won(d)}</span></button>`;
  }).join('');
  let teamHTML = '';
  if (S.team) {
    let ps = teamPlayers(S.team).filter(p => p.s != null).sort(sorters.sal);
    const tot = ps.reduce((a, p) => a + p.s, 0), top = ps[0]?.s || 1, n = ps.length;
    const mid = n ? ps[Math.floor(n / 2)].s : 0;
    if (ui.salQ) ps = ps.filter(p => p.n.includes(ui.salQ));
    const shown = ui.salAll || ui.salQ ? ps : ps.slice(0, 12);
    teamHTML = `<section class="section"><h2>${TEAM[S.team].name} 2026 연봉</h2>
      <div class="tot"><div><b class="num">${won(tot)}원</b><span>국내 선수 ${n}명 연봉 합</span></div><div><b class="num">${won(mid)}원</b><span>가운데 선수 연봉</span></div></div>
      <p class="note" style="margin:0 0 10px">연봉만 더한 값입니다. 샐러리캡은 계약금과 옵션까지 넣어 계산하므로 위 그래프의 금액과 다릅니다.</p>
      <label class="search" style="max-width:320px;margin-bottom:10px">${ic('search')}<input id="salq" type="search" placeholder="선수 이름" value="${esc(ui.salQ)}" autocomplete="off"></label>
      <div class="rows sal-list">${shown.map(p => `<div class="row static"><span class="no num">${esc(p.no)}</span><span><span class="nm">${esc(p.n)}</span><span class="meta" style="display:block">${meta(p)}</span><span class="salbar" style="display:block;width:${p.s / top * 100}%"></span></span><span class="sal num">${won(p.s)}</span></div>`).join('') || '<p class="empty">찾는 선수가 없습니다.</p>'}</div>
      ${!ui.salAll && !ui.salQ && n > 12 ? `<button class="fold" data-act="salall" style="margin-top:8px"><span style="color:var(--ink)">${n}명 모두 보기</span>${ic('chev')}</button>` : ''}
      ${foreignHTML()}</section>`;
  } else teamHTML = `<p class="note" style="margin-top:18px">구단을 고르면 선수별 올해 연봉이 나옵니다.</p>`;
  $('#main').innerHTML = `
  <div class="phead"><div><p class="eye">Salary Cap</p><h1>${est ? '2026 연봉 상위 40명 합' : '샐러리캡 ' + y}</h1><p class="lead">${est ? 'KBO 공식 연봉만 더한 값입니다. 계약금과 옵션은 빠져 있어 실제 샐러리캡 합계보다 작습니다.' : 'KBO가 발표한 구단별 상위 40명 보수 합계입니다.'}</p></div>
    <div class="seg">${[2026, ...years].map(v => `<button data-year="${v}" class="${v === y ? 'on' : ''}">${v}</button>`).join('')}</div></div>
  <div class="bars">${bars}</div>
  <p class="caplabel num">${est ? `점선은 2026 상한 ${won(cap)}원입니다. 이 막대는 계약금·옵션이 빠진 값이라 상한과 바로 비교할 수 없습니다.` : `점선이 상한 ${won(cap)}원입니다.`}</p>
  ${est ? '<p class="note">KBO가 2026년 공식 합계를 발표하면 이 칸을 공식 값으로 바꿉니다. 외국인 선수와 2026년 신인은 제외했습니다.</p>' : ''}
  ${D.capNote && !est ? `<p class="note">${esc(D.capNote)}</p>` : ''}
  ${teamHTML}`;
}
function foreignHTML() {
  const f = teamPlayers(S.team).filter(p => p.st === 'for' && p.sx);
  return f.length ? `<div class="grp">외국인 선수<span>${f.length}명</span></div><div class="rows">${f.map(p => `<div class="row static"><span class="no num">${esc(p.no)}</span><span><span class="nm">${esc(p.n)}</span><span class="meta" style="display:block">${meta(p)}</span></span><span class="sal num">${esc(p.sx)}</span></div>`).join('')}</div>` : '';
}

/* ---------- 4. 뉴스 ---------- */
function ago(iso) {
  const m = (Date.now() - new Date(iso)) / 60000;
  if (m < 60) return `${Math.max(1, Math.round(m))}분 전`;
  if (m < 1440) return `${Math.round(m / 60)}시간 전`;
  return `${Math.round(m / 1440)}일 전`;
}
function drawNews() {
  const N = window.NEWS || { items: [] };
  const names = D.fa.filter(f => f.approved !== false).sort((a, b) => (a.status === 'signed') - (b.status === 'signed')).map(f => f.name);
  const cnt = n => N.items.filter(i => (i.players || []).includes(n)).length;
  const who = ['전체', ...names.filter(cnt)];
  if (!who.includes(ui.who)) ui.who = '전체';
  const items = N.items.filter(i => ui.who === '전체' || (i.players || []).includes(ui.who)).slice(0, 80);
  $('#main').innerHTML = `
  <div class="phead"><div><p class="eye">Newswire</p><h1>FA 뉴스</h1><p class="lead">${N.updated ? `${ago(N.updated)}에 새로 가져왔습니다.` : '아직 가져온 뉴스가 없습니다.'}</p></div></div>
  <div class="who">${who.map(n => `<button data-who="${esc(n)}" class="${ui.who === n ? 'on' : ''}">${esc(n)}${n !== '전체' ? `<i class="num">${cnt(n)}</i>` : ''}</button>`).join('')}</div>
  <div class="rows">${items.map(i => `<a class="nitem" href="${esc(i.link)}" target="_blank" rel="noopener"><b>${esc(i.title)}</b><span>${esc(i.source || '')} · ${ago(i.published)}</span></a>`).join('') || '<p class="empty">이 선수의 최근 뉴스가 없습니다.</p>'}</div>`;
}
function reloadNews() {
  const s = document.createElement('script');
  s.src = HERE + 'news.js?t=' + Date.now();
  s.onload = () => { if (S.tab === 'news') drawNews(); s.remove(); };
  document.body.appendChild(s);
}

/* ---------- 그리기·이벤트 ---------- */
function redraw(keep) {
  const y = scrollY, a = document.activeElement, fid = a && a.id, pos = a && a.selectionStart;
  drawTeams();
  ({ protect: drawProtect, fa: drawFA, money: drawMoney, news: drawNews })[S.tab]();
  if (S.tab !== 'protect') $('#dock').hidden = true;
  $('#teams').hidden = S.tab === 'news' || (S.tab === 'protect' && !S.team);
  $('#main').className = S.tab === 'fa' || S.tab === 'news' ? 'narrow' : '';
  if ($('#sheet').dataset.kind === 'locker' && !$('#sheet').hidden) openSheet();
  if (keep) scrollTo(0, y); else scrollTo(0, 0);
  if (fid && $('#' + fid)) { const e = $('#' + fid); e.focus(); try { e.setSelectionRange(pos, pos); } catch (e) {} }
  $('#footnote').textContent = `선수 명단과 연봉은 KBO 공식 홈페이지 ${D.asof} 기준입니다. 팬이 만든 비공식 페이지이며 KBO·구단과 관계없습니다.`;
}
function setTab(t, keep) { S.tab = t; save(); if (location.hash !== '#' + t) history.replaceState(null, '', '#' + t); redraw(keep); }

document.addEventListener('click', async e => {
  const t = e.target.closest('[data-tab],[data-team],[data-pick],[data-mode],[data-pos],[data-act],[data-close],[data-sharekind],[data-faseg],[data-fa],[data-goteam],[data-gonews],[data-year],[data-who]');
  if (!t) return;
  const d = t.dataset;
  if (d.tab) { e.preventDefault(); return setTab(d.tab); }
  if (d.team !== undefined) { if (!d.team) return; S.team = d.team; ui.q = ''; ui.salQ = ''; ui.salAll = false; save(); return redraw(S.tab !== 'protect'); }
  if (d.pick) return pick(d.pick);
  if (d.mode) { S.mode = +d.mode; save(); return redraw(true); }
  if (d.pos) { ui.pos = d.pos; return redraw(true); }
  if ('close' in d) return closeSheet();
  if (d.sharekind) return openShare(d.sharekind);
  if (d.faseg) { ui.faSeg = d.faseg; ui.faOpen = null; return redraw(true); }
  if (d.fa) { ui.faOpen = ui.faOpen === d.fa ? null : d.fa; return redraw(true); }
  if (d.goteam) { S.mode = +d.goteam; S.team ||= D.teams[0].c; closeSheet(); return setTab('protect'); }
  if (d.gonews) { ui.who = d.gonews; return setTab('news'); }
  if (d.year) { ui.year = +d.year; return redraw(true); }
  if (d.who) { ui.who = d.who; return redraw(true); }
  switch (d.act) {
    case 'out': ui.openOut = !ui.openOut; return redraw(true);
    case 'salall': ui.salAll = true; return redraw(true);
    case 'undo': return undo();
    case 'sheet': return openSheet();
    case 'clear': { const L = list(); if (!L.length || !confirm(`${TEAM[S.team].s} ${S.mode}인 명단을 비울까요?`)) return; L.length = 0; ui.undo = []; save(); return redraw(true); }
    case 'to25': { const a = list(S.team, 20).slice(), b = list(S.team, 25); S.lists[S.team][25] = [...new Set([...a, ...b])].slice(0, 25); S.mode = 25; ui.undo = []; save(); closeSheet(); toast('20명을 옮겼습니다. 5명을 더 골라 주세요.'); return redraw(); }
    case 'share': $('#sheet').dataset.kind = ''; return openShare('story');
    case 'link': try { await navigator.clipboard.writeText(shareURL()); toast('링크를 복사했습니다'); } catch (err) { prompt('아래 주소를 복사해 주세요', shareURL()); } return;
  }
});
document.addEventListener('input', e => {
  if (e.target.id === 'q') { ui.q = e.target.value.trim(); redraw(true); }
  if (e.target.id === 'salq') { ui.salQ = e.target.value.trim(); redraw(true); }
});
document.addEventListener('change', e => { if (e.target.id === 'sort') { ui.sort = e.target.value; redraw(true); } });
document.addEventListener('keydown', e => {
  if (!$('#pop').hidden) {
    if (e.key === 'Escape') return popClose();
    if (e.key === 'Tab') { const f = [...$('#pop').querySelectorAll('button,a')], i = f.indexOf(document.activeElement); e.preventDefault(); f[(i + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus(); }
    return;
  }
  if (e.key === 'Escape') closeSheet();
});

/* ---------- ROOKIE B 안내: 바깥에서 처음 온 사람에게 한 번만 ---------- */
const POP = 'stove.pop';
let popBack = null;
function popOpen() {
  if (!$('#sheet').hidden || document.hidden) return setTimeout(popOpen, 1500);   // 다른 시트 위에 겹쳐 띄우지 않음
  try { if (localStorage.getItem(POP)) return; localStorage.setItem(POP, String(Date.now())); } catch (e) { return; }   // 저장이 막혔으면 안 띄움
  popBack = document.activeElement;
  $('#pop').hidden = false; $('#pop .pop-card').focus();   // 카드에 포커스(닫기 버튼에 테두리가 먼저 뜨지 않게)
}
function popClose() { $('#pop').hidden = true; if (popBack && popBack.focus) popBack.focus(); }
document.addEventListener('click', e => { if (e.target.closest('[data-popclose],[data-popgo]') && !$('#pop').hidden) popClose(); });
const fromRB = /[?&]src=rookieb(&|$)/.test(location.search) || /^https?:\/\/([^/]+\.)?rookieb\.com(\/|$)/i.test(document.referrer);
try { if (!fromRB && !localStorage.getItem(POP)) setTimeout(popOpen, 3500); } catch (e) {}
addEventListener('hashchange', () => {
  if (readShare()) return redraw();
  const t = location.hash.slice(1);
  if (['protect', 'fa', 'money', 'news'].includes(t) && t !== S.tab) setTab(t);
});

if (!readShare()) { const t = location.hash.slice(1); if (['protect', 'fa', 'money', 'news'].includes(t)) S.tab = t; }
if (S.team && !TEAM[S.team]) S.team = null;
redraw();
setInterval(reloadNews, 10 * 60 * 1000);
// rookieb.com/stove/ 에서 열렸으면 ROOKIE B 로 가는 링크는 같은 창으로
if (location.hostname === 'rookieb.com') document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('a[href^="' + RB + '"]'); if (a) a.removeAttribute('target'); }, true);
})();
