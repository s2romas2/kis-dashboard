// 한국투자증권(KIS) 오픈API 중계 서버 — 국내주식 실시간 시세 대시보드
// 실행: node server.js   (Node.js 18 이상 필요 / 외부 패키지 없음)
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const RAW_BASE = 'https://raw.githubusercontent.com/s2romas2/kis-dashboard/main/public/data/';
const DATA_CACHE = new Map(); const DATA_TTL = 3 * 60 * 1000;

// .env 파일이 있으면 읽어서 환경변수로 로드
try {
  fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split('\n').forEach(function (line) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '').trim();
  });
} catch (e) {}

const APPKEY = process.env.KIS_APPKEY;
const APPSECRET = process.env.KIS_APPSECRET;
const ENV = (process.env.KIS_ENV || 'real').toLowerCase();
const PORT = process.env.PORT || 3000;
const BASE = ENV === 'mock'
  ? 'https://openapivts.koreainvestment.com:29443'
  : 'https://openapi.koreainvestment.com:9443';
const TOKEN_FILE = path.join(__dirname, '.kis_token.json');

if (!APPKEY || !APPSECRET) {
  console.error('\n[오류] 환경변수 KIS_APPKEY, KIS_APPSECRET 가 필요합니다. (README 참고)\n');
  process.exit(1);
}
if (typeof fetch !== 'function') {
  console.error('\n[오류] Node.js 18 이상이 필요합니다 (내장 fetch). node -v 로 확인하세요.\n');
  process.exit(1);
}

const sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

let tokenCache = null;
try { tokenCache = JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8')); } catch (e) {}

let tokenInflight = null; // 동시 요청 시 토큰 중복 발급 방지 (KIS tokenP는 분당 1회 제한)
async function getToken() {
  if (tokenCache && tokenCache.token && Date.now() < tokenCache.exp - 60000) return tokenCache.token;
  if (!tokenInflight) {
    tokenInflight = (async function () {
      const r = await fetch(BASE + '/oauth2/tokenP', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ grant_type: 'client_credentials', appkey: APPKEY, appsecret: APPSECRET })
      });
      const j = await r.json();
      if (!j.access_token) throw new Error('토큰 발급 실패: ' + (j.error_description || j.msg1 || JSON.stringify(j)));
      tokenCache = { token: j.access_token, exp: Date.now() + ((j.expires_in || 86400) * 1000) };
      try { fs.writeFileSync(TOKEN_FILE, JSON.stringify(tokenCache)); } catch (e) {}
      console.log('KIS 접근토큰 발급/갱신 완료');
      return tokenCache.token;
    })();
    tokenInflight.finally(function () { tokenInflight = null; });
  }
  return tokenInflight;
}
// 동시 조회 풀 — limit개씩 병렬, 호출당 소폭 간격 (KIS 실전 초당 20건 제한 대비 여유)
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let idx = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async function () {
    while (true) {
      const i = idx++;
      if (i >= items.length) break;
      try { out[i] = await fn(items[i], i); }
      catch (e) { out[i] = { code: items[i], error: e.message }; }
      await sleep(90);
    }
  });
  await Promise.all(workers);
  return out;
}

// ===== RSI(14) — 일봉 종가 기반, 일 단위 캐시 =====
function ymdSeoul(offsetDays) {
  const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Seoul' }));
  if (offsetDays) d.setDate(d.getDate() + offsetDays);
  return '' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
}
function rsiWilder(closes, period) {
  period = period || 14;
  if (!closes || closes.length < period + 1) return null;
  let gain = 0, loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d > 0) gain += d; else loss -= d;
  }
  let ag = gain / period, al = loss / period;
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    ag = (ag * (period - 1) + (d > 0 ? d : 0)) / period;
    al = (al * (period - 1) + (d < 0 ? -d : 0)) / period;
  }
  if (al === 0) return 100;
  return Math.round((100 - 100 / (1 + ag / al)) * 10) / 10;
}
const dailyCache = {}; // code -> { ymd, dates[], closes[] } 하루 1회만 KIS 일봉 호출
async function fetchDailyCloses(code) {
  const today = ymdSeoul();
  const c = dailyCache[code];
  if (c && c.ymd === today) return c;
  const token = await getToken();
  const url = BASE + '/uapi/domestic-stock/v1/quotations/inquire-daily-itemchartprice'
    + '?fid_cond_mrkt_div_code=J&fid_input_iscd=' + encodeURIComponent(code)
    + '&fid_input_date_1=' + ymdSeoul(-140) + '&fid_input_date_2=' + today
    + '&fid_period_div_code=D&fid_org_adj_prc=0';
  const r = await fetch(url, {
    headers: {
      'content-type': 'application/json',
      'authorization': 'Bearer ' + token,
      'appkey': APPKEY,
      'appsecret': APPSECRET,
      'tr_id': 'FHKST03010100',
      'custtype': 'P'
    }
  });
  const j = await r.json();
  const arr = (j.output2 || []).filter(function (x) { return x && x.stck_bsop_date && x.stck_clpr; });
  if (!arr.length) {
    const msg = j.msg1 || '';
    if (/초당|EGW00201|초과/.test(msg)) { await sleep(500); return fetchDailyCloses(code); }
    return null;
  }
  arr.sort(function (a, b) { return a.stck_bsop_date < b.stck_bsop_date ? -1 : 1; });
  const out = {
    ymd: today,
    dates: arr.map(function (x) { return x.stck_bsop_date; }),
    closes: arr.map(function (x) { return Number(x.stck_clpr); })
  };
  dailyCache[code] = out;
  return out;
}
async function rsiFor(code, livePrice) {
  try {
    const cached = dailyCache[code] && dailyCache[code].ymd === ymdSeoul();
    if (!cached) await sleep(110); // 캐시 없을 때만 추가 KIS 호출 → 호출 간격 유지
    const dc = await fetchDailyCloses(code);
    if (!dc) return null;
    const closes = dc.closes.slice();
    if (dc.dates[dc.dates.length - 1] === ymdSeoul()) closes[closes.length - 1] = livePrice; // 오늘 봉이 있으면 현재가로 대체
    else closes.push(livePrice); // 없으면 현재가를 오늘 봉으로 추가
    return rsiWilder(closes, 14);
  } catch (e) { return null; }
}

async function fetchQuoteOnce(code) {
  const token = await getToken();
  const url = BASE + '/uapi/domestic-stock/v1/quotations/inquire-price'
    + '?fid_cond_mrkt_div_code=J&fid_input_iscd=' + encodeURIComponent(code);
  const r = await fetch(url, {
    headers: {
      'content-type': 'application/json',
      'authorization': 'Bearer ' + token,
      'appkey': APPKEY,
      'appsecret': APPSECRET,
      'tr_id': 'FHKST01010100',
      'custtype': 'P'
    }
  });
  const j = await r.json();
  const o = j.output || {};
  if (!o.stck_prpr) {
    const msg = j.msg1 || 'no data';
    if (/초당|EGW00201|초과/.test(msg)) { await sleep(500); return fetchQuoteOnce(code); }
    return { code: code, error: msg };
  }
  const price = Number(o.stck_prpr);
  return {
    code: code,
    price: price,
    changePct: Number(o.prdy_ctrt),
    volume: Number(o.acml_vol),
    mktcapEok: Number(o.hts_avls),
    stat: o.iscd_stat_cls_code || '',   // 00 그외 · 51 관리 · 52 투자위험 · 53 투자경고 · 54 투자주의 · 58 거래정지 · 59 단기과열
    halt: o.temp_stop_yn || '',         // 임시정지 여부 Y/N
    rsi: await rsiFor(code, price)
  };
}

const PUB = path.join(__dirname, 'public');

// ===== 전 종목 스냅샷 — 장중 백그라운드 사전 갱신 → 화면은 즉시 응답 =====
let KTOPCODES = [];
try {
  const kt = JSON.parse(fs.readFileSync(path.join(PUB, 'ktop10.json'), 'utf8'));
  Object.keys(kt.stocks).forEach(function (s) { kt.stocks[s].forEach(function (x) { KTOPCODES.push(x[0]); }); });
  console.log('ktop10.json 로드: ' + KTOPCODES.length + '종목');
} catch (e) { console.error('ktop10.json 로드 실패:', e.message); }
const snapshot = { data: {}, ts: 0, sweeping: false, lastEnd: 0 };
function seoulHour() { try { return new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Seoul' })).getHours(); } catch (e) { return 12; } }
async function sweep() {
  if (snapshot.sweeping || !KTOPCODES.length) return;
  snapshot.sweeping = true;
  const t0 = Date.now();
  try {
    await mapLimit(KTOPCODES, 2, async function (code) {
      const q = await fetchQuoteOnce(code);
      snapshot.data[code] = q;
      snapshot.ts = Date.now();
      return q;
    });
  } catch (e) {}
  snapshot.lastEnd = Date.now();
  snapshot.sweeping = false;
  console.log('스냅샷 갱신 완료: ' + Object.keys(snapshot.data).length + '종목, ' + Math.round((Date.now() - t0) / 1000) + '초');
}
setTimeout(sweep, 2000); // 서버 기동 직후 1회
setInterval(function () {
  const h = seoulHour();
  const stale = Date.now() - snapshot.lastEnd > 180000; // 3분
  if (h >= 8 && h < 18 && stale && !snapshot.sweeping) sweep();
}, 60000);
// ───── 밸류 워크시트 서버 저장: GitHub Contents API로 public/data/valws_user.json(+valws_watch.json) 커밋
// 환경변수: GH_TOKEN(이 repo Contents 쓰기 권한 fine-grained 토큰), VALWS_PASS(페이지 저장 비밀번호). 데이터 경로 커밋이라 렌더 재배포 없음
const GH_REPO = 's2romas2/kis-dashboard';
async function ghGet(p) {
  const r = await fetch('https://api.github.com/repos/' + GH_REPO + '/contents/' + p + '?ref=main', { headers: { authorization: 'Bearer ' + process.env.GH_TOKEN, 'user-agent': 'kis-dashboard', accept: 'application/vnd.github+json' } });
  if (r.status === 404) return { sha: null, json: null };
  if (!r.ok) throw new Error('GitHub GET ' + r.status);
  const j = await r.json();
  return { sha: j.sha, json: JSON.parse(Buffer.from(j.content, 'base64').toString('utf8')) };
}
async function ghPut(p, obj, sha, msg) {
  const r = await fetch('https://api.github.com/repos/' + GH_REPO + '/contents/' + p, { method: 'PUT', headers: { authorization: 'Bearer ' + process.env.GH_TOKEN, 'user-agent': 'kis-dashboard', accept: 'application/vnd.github+json', 'content-type': 'application/json' },
    body: JSON.stringify({ message: msg, content: Buffer.from(JSON.stringify(obj, null, 1), 'utf8').toString('base64'), sha: sha || undefined, branch: 'main' }) });
  if (!r.ok) throw new Error('GitHub PUT ' + r.status + ' ' + (await r.text()).slice(0, 200));
  return r.json();
}
function readBody(req) { return new Promise(function (resolve, reject) { let b = ''; req.on('data', function (c) { b += c; if (b.length > 2e6) { reject(new Error('too large')); req.destroy(); } }); req.on('end', function () { resolve(b); }); req.on('error', reject); }); }
let valwsLock = Promise.resolve();
async function valwsSave(body) {
  const code = String(body.code || '').trim();
  if (!/^\d{6}$/.test(code)) throw new Error('code');
  const out = { code: code };
  // 1) 워크시트 본문
  const P = 'public/data/valws_user.json';
  for (let t = 0; t < 2; t++) {
    try {
      const cur = await ghGet(P); const d = cur.json || { map: {} }; if (!d.map) d.map = {};
      if (body.del) delete d.map[code]; else { const w = body.ws || {}; w.code = code; w.savedAt = new Date().toISOString(); d.map[code] = w; }
      d.updated = new Date().toISOString().slice(0, 16).replace('T', ' ');
      await ghPut(P, d, cur.sha, (body.del ? '밸류 워크시트 삭제 ' : '밸류 워크시트 저장 ') + code + (body.name ? ' ' + body.name : ''));
      out.ws = true; break;
    } catch (e) { if (t === 1) throw e; await sleep(1500); }
  }
  // 2) 관심종목(자동수집) 등록
  if (body.watch) {
    const W = 'public/data/valws_watch.json';
    const cur = await ghGet(W); const d = cur.json || { codes: [] };
    if (!(d.codes || []).includes(code)) { d.codes = (d.codes || []).concat([code]); await ghPut(W, d, cur.sha, '밸류 워크시트 관심종목 추가 ' + code + (body.name ? ' ' + body.name : '')); out.watch = 'added'; }
    else out.watch = 'exists';
  }
  DATA_CACHE.delete('/data/valws_user.json'); DATA_CACHE.delete('/data/valws_watch.json');
  return out;
}

// ───── 투자일지 서버 저장: public/data/ilji.json 커밋 (valws와 같은 GitHub Contents API 경로)
// 분기 단위로 바꿔 쓰므로 다른 분기 기록은 건드리지 않는다. 비밀번호는 VALWS_PASS를 함께 쓴다.
let iljiLock = Promise.resolve();
async function iljiSave(body) {
  // q + rows 는 한 분기 기록, bm 은 분기와 무관한 기업별 BM·소견. 둘 중 온 것만 바꾼다.
  const q = body.q == null ? null : String(body.q).trim();
  if (q !== null) {
    if (!/^\d{2}\.[1-4]Q$/.test(q)) throw new Error('분기 형식이 아닙니다 (예: 26.4Q)');
    if (!Array.isArray(body.rows)) throw new Error('rows 없음');
    if (body.rows.length > 500) throw new Error('한 분기 500종목까지');
  }
  if (body.bm != null && (typeof body.bm !== 'object' || Array.isArray(body.bm))) throw new Error('bm 형식 오류');
  if (body.bm && Object.keys(body.bm).length > 3000) throw new Error('BM·소견 3000종목까지');
  if (body.cal != null && (typeof body.cal !== 'object' || Array.isArray(body.cal))) throw new Error('cal 형식 오류');
  if (body.cal && Object.keys(body.cal).length > 4000) throw new Error('캘린더 4000일까지');
  if (q === null && body.bm == null && body.cal == null) throw new Error('저장할 내용이 없습니다');
  const P = 'public/data/ilji.json';
  for (let t = 0; t < 2; t++) {
    try {
      const cur = await ghGet(P);
      const d = cur.json || { q: {} };
      if (!d.q) d.q = {};
      if (q !== null) d.q[q] = body.rows;
      if (body.bm != null) d.bm = body.bm;
      if (body.cal != null) d.cal = body.cal;
      d.updated = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 16).replace('T', ' ');
      const what = q !== null ? q + ' ' + body.rows.length + '종목'
                 : body.bm != null ? 'BM·소견 ' + Object.keys(body.bm).length + '종목'
                 : '캘린더 ' + Object.keys(body.cal).length + '일';
      await ghPut(P, d, cur.sha, '투자일지 ' + what + ' 저장 (' + (body.who || '?') + ')');
      DATA_CACHE.delete('/data/ilji.json');
      const n = q !== null ? body.rows.length
              : body.bm != null ? Object.keys(body.bm).length : Object.keys(body.cal).length;
      return { ok: true, q: q, n: n, updated: d.updated };
    } catch (e) { if (t === 1) throw e; await sleep(1500); }
  }
}

// ───── 구글 스프레드시트 연동 ─────────────────────────────────────────────
// 방향 1 (대시보드 → 시트): /api/univ.csv · /api/live.csv 를 시트에서 IMPORTDATA 로 빨아들인다.
// 방향 2 (시트 → 대시보드): 게시된 시트를 서버가 CSV 로 읽어 온다. 시트 ID 는 저장소에 두지 않고
//   Render 환경변수 SHEET_ID 에 둔다 — ilji.json 은 공개 저장소에 올라가므로 거기 적으면 그대로 노출된다.
// /data/*.json 을 서버 안에서 읽는다 — GitHub main 최신본 우선, 실패하면 로컬 파일.
const JSON_CACHE = new Map();
async function readData(rel) {
  const name = rel.replace(/^\/data\//, '');
  const hit = JSON_CACHE.get(name);
  if (hit && Date.now() - hit.t < DATA_TTL) return hit.v;
  let v = null;
  try {
    const r = await fetch(RAW_BASE + name, { headers: { 'user-agent': 'kis-dashboard' } });
    if (r.ok) v = await r.json();
  } catch (e) { /* 폴백 */ }
  if (v == null) {
    try { v = JSON.parse(fs.readFileSync(path.join(__dirname, 'public', 'data', name), 'utf8')); }
    catch (e) { throw new Error(name + ' 을 읽지 못했습니다'); }
  }
  if (JSON_CACHE.size > 40) JSON_CACHE.clear();
  JSON_CACHE.set(name, { t: Date.now(), v: v });
  return v;
}

function csvCell(v) {
  if (v == null) return '';
  const s = String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
const csvLine = a => a.map(csvCell).join(',');

// 전 상장사 + 저장된 밸류 스냅샷. 2,500종목에 실시간 시세를 붙이면 IMPORTDATA 가 시간 초과되므로
// 여기서는 hege.json 의 스냅샷을 쓰고, 기준일을 열에 적어 오해가 없게 한다.
async function univCsv() {
  const [fin, heg] = await Promise.all([readData('/data/finall.json'), readData('/data/hege.json')]);
  const H = {};
  for (const r of (heg && heg.rows) || []) H[r.c] = r;
  const out = [csvLine(['종목코드', '종목명', '시장', '섹터', '주가', 'PER', 'PBR', 'ROE', '시가총액(억)', '재무기준', '밸류기준일'])];
  const asof = (heg && heg.updated) ? String(heg.updated).slice(0, 10) : '';
  for (const [c, v] of Object.entries((fin && fin.rows) || {})) {
    if (v.mkt !== 'KOSPI' && v.mkt !== 'KOSDAQ') continue;          // 코넥스 제외
    const h = H[c] || {};
    out.push(csvLine([c, v.n, v.mkt === 'KOSPI' ? '코스피' : '코스닥', v.sec || '',
      h.px == null ? '' : h.px, h.per == null ? '' : h.per, h.pbr == null ? '' : h.pbr,
      h.roe == null ? '' : h.roe, h.cap == null ? '' : h.cap, v.q || '', h.px == null ? '' : asof]));
  }
  return out.join('\n');
}

// KIS 종목상태 코드를 사람이 읽는 말로. 빈 값이면 정상 거래 중으로 본다.
const STAT = { '51': '관리종목', '52': '투자위험', '53': '투자경고', '54': '투자주의', '58': '거래정지', '59': '단기과열' };
function statLabel(q) {
  if (!q || q.error) return '';
  if (q.halt === 'Y') return '거래정지';
  return STAT[String(q.stat || '').padStart(2, '0')] || '';
}

// 지정한 종목만 지금 시세로. 시트의 관심 종목 줄에 =IMPORTDATA(".../api/live.csv?codes="&...) 로 쓴다.
async function liveCsv(codesRaw) {
  const codes = String(codesRaw || '').split(',').map(x => x.trim()).filter(x => /^\d{6}$/.test(x)).slice(0, 120);
  const out = [csvLine(['종목코드', '종목명', '주가', 'TTM PER', 'PBR', 'ROE(%)', '시가총액(억)', '재무기준', '거래상태', '조회시각'])];
  if (!codes.length) return out.join('\n');
  const fin = await readData('/data/finall.json');
  const F = (fin && fin.rows) || {};
  const now = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 16).replace('T', ' ');
  const qs = await mapLimit(codes, 3, function (c) { return fetchQuoteOnce(c).catch(function () { return null; }); });
  codes.forEach(function (c, i) {
    const q = qs[i], f = F[c] || {};
    const cap = q && !q.error ? q.mktcapEok : null;
    const per = (cap && f.ni > 0) ? +(cap / f.ni).toFixed(2) : '';
    const pbr = (cap && f.eq) ? +(cap / f.eq).toFixed(2) : '';
    const roe = (f.ni != null && f.eq) ? +(f.ni / f.eq * 100).toFixed(1) : '';
    out.push(csvLine([c, f.n || '', q && q.price != null ? q.price : '',
      (f.ni != null && f.ni <= 0) ? '적자' : per, pbr, roe, cap == null ? '' : cap, f.q || '',
      statLabel(q), now]));
  });
  return out.join('\n');
}

// 전 상장사 성장률 — YoY·QoQ·국면. 시트에서 =IMPORTDATA 로 받아 간다.
// 분모가 0 이하면 퍼센트가 거짓말이 되므로 숫자 대신 말로 적는다.
function growPct(a, back) {
  if (!a || a.length < back + 1) return '';
  const cur = a[a.length - 1], base = a[a.length - 1 - back];
  if (cur == null || base == null) return '';
  if (base > 0 && cur > 0) return Math.round((cur - base) / base * 1000) / 10;
  if (base > 0 && cur <= 0) return '적자전환';
  if (base <= 0 && cur > 0) return '흑자전환';
  return cur <= base ? '적자지속' : '적자축소';
}
// 국면 이름. 0국면은 「매출은 주는데 영업이익은 느는」 경우라 1~4 어디에도 안 들어간다 —
// 숫자를 붙이지 않고 뜻으로 적는다. 국면이 막 바뀐 분기(streak 1)는 4→1국면 처럼 전환을 적는다.
function phName(p) { return p === 0 ? '비용절감형' : (p + '국면'); }
function phaseLabel(h) {
  if (h.ph == null) return '';
  const cur = phName(h.ph);
  if (h.streak === 1 && h.prev != null && h.prev !== h.ph) return phName(h.prev).replace('국면', '') + '→' + cur;
  return cur + (h.streak > 1 ? ' ' + h.streak + '개분기 유지중' : '');
}

// 숫자만 보고 읽어낸 증감요인. 공시를 찾아본 게 아니라 여섯 숫자의 관계를 말로 옮긴 것이다.
function whyLabel(h) {
  const n = x => (typeof x === 'number' && isFinite(x)) ? x : null;
  const ry = n(growPct(h.rev, 4)), oy = n(growPct(h.op, 4)), ny = n(growPct(h.ni, 4));
  const rq = n(growPct(h.rev, 1)), oq = n(growPct(h.op, 1)), nq = n(growPct(h.ni, 1));
  const t = [];
  if (growPct(h.op, 4) === '흑자전환') t.push('영업이익 흑자전환');
  if (growPct(h.ni, 4) === '흑자전환') t.push('순이익 흑자전환');
  if (growPct(h.op, 4) === '적자전환') t.push('영업이익 적자전환');
  if (growPct(h.ni, 4) === '적자전환') t.push('순이익 적자전환');
  if (ry != null && oy != null) {
    if (ry > 0 && oy > ry) t.push('매출보다 영업이익이 더 늘어 마진 개선');
    else if (ry > 0 && oy > 0 && oy < ry) t.push('매출은 느는데 영업이익 증가가 더뎌 마진 희석');
    else if (ry > 0 && oy < 0) t.push('매출은 느는데 영업이익은 줄어 — 겉은 성장 속은 축소');
    else if (ry < 0 && oy > 0) t.push('매출은 주는데 영업이익은 늘어 — 비용절감 효과');
  }
  if (oy != null && ny != null && Math.abs(ny - oy) >= 40)
    t.push(ny < oy ? '순이익이 영업이익보다 크게 못 미침 — 영업외·일회성 확인 필요'
                   : '순이익이 영업이익보다 크게 앞섬 — 영업외 이익 확인 필요');
  const up = [['매출', rq], ['영업이익', oq], ['순이익', nq]].filter(x => x[1] != null && x[1] >= 20).map(x => x[0]);
  if (up.length) t.push('직전 분기 대비 ' + up.join('·') + ' 20%↑ 급증');
  const dn = [['매출', rq], ['영업이익', oq], ['순이익', nq]].filter(x => x[1] != null && x[1] <= -20).map(x => x[0]);
  if (dn.length) t.push('직전 분기 대비 ' + dn.join('·') + ' 20%↓ 급감');
  return t.join(' · ');
}

async function growthCsv() {
  const [fin, heg] = await Promise.all([readData('/data/finall.json'), readData('/data/hege.json')]);
  const H = {};
  for (const r of (heg && heg.rows) || []) H[r.c] = r;
  const out = [csvLine(['종목코드', '종목명', '시장', '섹터', '주가',
    '매출', '영업이익', '순이익', '매출', '영업이익', '순이익', '국면', '실적 증감요인(숫자 해석)'])];
  for (const [c, v] of Object.entries((fin && fin.rows) || {})) {
    if (v.mkt !== 'KOSPI' && v.mkt !== 'KOSDAQ') continue;
    const h = H[c] || {};
    out.push(csvLine([c, v.n, v.mkt === 'KOSPI' ? '코스피' : '코스닥', v.sec || '',
      h.px == null ? '' : h.px,
      growPct(h.rev, 4), growPct(h.op, 4), growPct(h.ni, 4),
      growPct(h.rev, 1), growPct(h.op, 1), growPct(h.ni, 1),
      phaseLabel(h), h.ph == null ? '' : whyLabel(h)]));
  }
  return out.join('\n');
}

// 게시된 구글 시트 한 탭을 CSV 로 읽어 온다 (60초 캐시). 탭 이름만 받고 시트 ID 는 서버가 쥔다.
const SHEET_CACHE = new Map();
async function sheetCsv(tab, headers) {
  const id = process.env.SHEET_ID;
  if (!id) throw new Error('서버에 SHEET_ID 환경변수가 없습니다 (Render → Environment)');
  if (!/^[\w-]{20,100}$/.test(id)) throw new Error('SHEET_ID 형식이 올바르지 않습니다');
  const name = String(tab || '').slice(0, 60);
  if (!name) throw new Error('탭 이름이 없습니다');
  const h = (headers === 2) ? 2 : 1;      // 머리글이 두 줄인 탭(기업별 성장률)은 2
  const key = name + '|' + h;
  const hit = SHEET_CACHE.get(key);
  if (hit && Date.now() - hit.t < 60000) return hit.v;
  // headers=1 이 없으면 구글이 머리글 행 수를 제멋대로 추론한다. 글자만 든 시트에서는
  // 여러 행을 한 머리글로 합쳐 버려서 데이터가 통째로 사라진다 (BM·소견 탭이 그랬다).
  const url = 'https://docs.google.com/spreadsheets/d/' + id
    + '/gviz/tq?tqx=out:csv&headers=' + h + '&sheet=' + encodeURIComponent(name);
  const r = await fetch(url, { redirect: 'follow' });
  const txt = await r.text();
  // 공유가 안 된 시트는 로그인 페이지로 돌려보낸다 — CSV 가 아니라 HTML 이 온다.
  if (!r.ok) throw new Error('구글 시트를 읽지 못했습니다 (HTTP ' + r.status + ')');
  if (/^\s*</.test(txt) || /accounts\.google\.com/.test(txt.slice(0, 400)))
    throw new Error('시트가 공개돼 있지 않습니다 — 공유를 "링크가 있는 모든 사용자 · 뷰어"로 바꿔 주세요');
  SHEET_CACHE.set(key, { t: Date.now(), v: txt });
  return txt;
}

const server = http.createServer(async function (req, res) {
  const u = new URL(req.url, 'http://x');
  res.setHeader('Access-Control-Allow-Origin', '*');

  if (u.pathname === '/api/valws/save') {
    res.setHeader('content-type', 'application/json; charset=utf-8');
    if (req.method !== 'POST') { res.statusCode = 405; res.end('{"error":"POST"}'); return; }
    if (!process.env.GH_TOKEN || !process.env.VALWS_PASS) { res.statusCode = 503; res.end(JSON.stringify({ error: '서버에 GH_TOKEN / VALWS_PASS 환경변수가 없습니다 (Render → Environment)' })); return; }
    try {
      const body = JSON.parse(await readBody(req) || '{}');
      if (String(body.pass || '') !== process.env.VALWS_PASS) { res.statusCode = 403; res.end('{"error":"비밀번호 불일치"}'); return; }
      const r = await (valwsLock = valwsLock.catch(function () {}).then(function () { return valwsSave(body); }));
      res.end(JSON.stringify(r));
    } catch (e) { res.statusCode = 500; res.end(JSON.stringify({ error: e.message })); }
    return;
  }

  if (u.pathname === '/api/growth.csv') {
    res.setHeader('content-type', 'text/csv; charset=utf-8');
    res.setHeader('access-control-allow-origin', '*');
    res.setHeader('cache-control', 'public, max-age=300');
    try { res.end('\uFEFF' + await growthCsv()); }
    catch (e) { res.statusCode = 500; res.end('오류,' + csvCell(e.message)); }
    return;
  }

  if (u.pathname === '/api/univ.csv' || u.pathname === '/api/live.csv') {
    // IMPORTDATA 는 교차출처로 부르므로 CORS 를 열어 둔다. 공개 시세·재무라 민감하지 않다.
    res.setHeader('content-type', 'text/csv; charset=utf-8');
    res.setHeader('access-control-allow-origin', '*');
    res.setHeader('cache-control', 'public, max-age=300');
    try {
      res.end('\uFEFF' + (u.pathname === '/api/univ.csv' ? await univCsv() : await liveCsv(u.searchParams.get('codes'))));
    } catch (e) { res.statusCode = 500; res.end('오류,' + csvCell(e.message)); }
    return;
  }

  if (u.pathname === '/api/sheet') {
    res.setHeader('content-type', 'text/plain; charset=utf-8');
    try { res.end(await sheetCsv(u.searchParams.get('tab'), Number(u.searchParams.get('h') || 1))); }
    catch (e) { res.statusCode = 502; res.end('ERROR: ' + e.message); }
    return;
  }

  if (u.pathname === '/api/ilji/save') {
    res.setHeader('content-type', 'application/json; charset=utf-8');
    if (req.method !== 'POST') { res.statusCode = 405; res.end('{"error":"POST"}'); return; }
    if (!process.env.GH_TOKEN || !process.env.VALWS_PASS) { res.statusCode = 503; res.end(JSON.stringify({ error: '서버에 GH_TOKEN / VALWS_PASS 환경변수가 없습니다 (Render → Environment)' })); return; }
    try {
      const body = JSON.parse(await readBody(req) || '{}');
      if (String(body.pass || '') !== process.env.VALWS_PASS) { res.statusCode = 403; res.end('{"error":"비밀번호 불일치"}'); return; }
      const r = await (iljiLock = iljiLock.catch(function () {}).then(function () { return iljiSave(body); }));
      res.end(JSON.stringify(r));
    } catch (e) { res.statusCode = 500; res.end(JSON.stringify({ error: e.message })); }
    return;
  }

  if (u.pathname === '/api/quotes') {
    const codes = (u.searchParams.get('codes') || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 200);
    try {
      const out = await mapLimit(codes, 3, function (code) { return fetchQuoteOnce(code); });
      out.forEach(function (q) { if (q && q.code && !q.error) { snapshot.data[q.code] = q; snapshot.ts = Date.now(); } });
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ data: out, ts: Date.now() }));
    } catch (e) {
      res.statusCode = 500;
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  if (u.pathname === '/api/summary') {
    // 백그라운드 스냅샷 즉시 응답 (전체 섹터 화면용)
    const done = KTOPCODES.filter(function (c) { return snapshot.data[c] && !snapshot.data[c].error; }).length;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({
      data: KTOPCODES.map(function (c) { return snapshot.data[c] || { code: c, pending: true }; }),
      ts: snapshot.ts,
      complete: KTOPCODES.length > 0 && done >= KTOPCODES.length - 3, // 일부 실패(거래정지 등) 허용
      progress: done + '/' + KTOPCODES.length
    }));
    return;
  }

  if (u.pathname === '/api/history') {
    // 일봉 종가 이력 (dailyCache 재활용 — /api/quotes 이후 호출하면 대부분 캐시 적중)
    const codes = (u.searchParams.get('codes') || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 200);
    const days = Math.min(Number(u.searchParams.get('days') || 60) || 60, 100);
    try {
      const out = await mapLimit(codes, 3, async function (code) {
        const dc = await fetchDailyCloses(code);
        return dc ? { code: code, dates: dc.dates.slice(-days), closes: dc.closes.slice(-days) } : { code: code, error: 'no data' };
      });
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ data: out, ts: Date.now() }));
    } catch (e) {
      res.statusCode = 500;
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  const rel = u.pathname === '/' ? '/index.html' : u.pathname;
  const full = path.join(PUB, rel);
  if (!full.startsWith(PUB)) { res.statusCode = 403; res.end('forbidden'); return; }
  // /data/* 는 GitHub main 최신본을 프록시(메모리 캐시 3분) — Actions가 갱신한 데이터를 렌더 재배포 없이 바로 반영
  // (렌더 무료 파이프라인 500분/월이 데이터 커밋 자동배포로 소진되는 문제 대응). 실패 시 로컬 파일로 폴백
  if (/^\/data\/[\w.\-\/%가-힣]+$/.test(rel) && !rel.includes('..')) {
    const key = rel; const now = Date.now(); const c = DATA_CACHE.get(key);
    if (c && now - c.ts < DATA_TTL) { res.setHeader('content-type', c.ct); res.setHeader('x-data-src', 'github-cache'); res.end(c.body); return; }
    try {
      const r = await fetch(RAW_BASE + rel.replace(/^\/data\//, '') , { headers: { 'user-agent': 'kis-dashboard' } });
      if (r.ok) {
        const body = Buffer.from(await r.arrayBuffer());
        const ct = rel.endsWith('.json') ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8';
        if (DATA_CACHE.size > 300) DATA_CACHE.clear();
        DATA_CACHE.set(key, { ts: now, ct: ct, body: body });
        res.setHeader('content-type', ct); res.setHeader('x-data-src', 'github'); res.end(body); return;
      }
    } catch (e) { /* 폴백 */ }
  }
  fs.readFile(full, function (err, data) {
    if (err) { res.statusCode = 404; res.end('not found'); return; }
    const ext = path.extname(full);
    const ct = ext === '.html' ? 'text/html; charset=utf-8'
      : ext === '.js' ? 'text/javascript; charset=utf-8'
      : ext === '.css' ? 'text/css; charset=utf-8' : 'text/plain; charset=utf-8';
    res.setHeader('content-type', ct);
    res.end(data);
  });
});

server.listen(PORT, function () {
  console.log('KIS 한국 섹터 대시보드 서버 실행 중  ->  http://localhost:' + PORT + '  (KIS_ENV=' + ENV + ')');
  console.log('브라우저로 위 주소를 여세요. 종료하려면 Ctrl+C');
});
