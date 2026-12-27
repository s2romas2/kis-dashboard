// 공통 상단 내비게이션 — 모든 페이지에서 카테고리 드롭다운으로 바로 이동
(function () {
  const MENUS = [
    { t: '시장', w: 's', items: [
      ['/', '🏠 섹터 대시보드', '11개 GICS 섹터 실시간 시세'],
      ['/pbr.html', '📐 시장 PBR·PER', '코스피·코스닥·미국 밸류에이션'],
      ['/ratesoil.html', '🛢️ 금리 vs 유가', '유가로 설명되는 10년물 — 앞서감/정상/뒤처짐 판정'],
      ['/leaders.html', '🏆 주도 업종', '일·주·월·연 업종 수익률 순위'],
      ['/leadsig.html', '📡 주도주 신호', '주봉 4·13·26·52주 정배열·데드크로스'],
      ['/ranktable.html', '🗂️ 업종 랭크테이블', '월별 수익률 순위표 + 상승 화살표'],
      ['/ipo.html', '🎟️ 공모주 캘린더', '청약·상장 일정 + 청약매력도 별표(채점 근거 공개) + 상장일 성적 검증'],
    ]},
    { t: '산업', w: 's', items: [
      ['/defense.html', '🛡️ 방산 맵', '무기 밸류체인·방산 기업 지도'],
      ['/semi.html', '💠 반도체 소부장 맵', '8대공정별 기업·제품 사진 지도'],
      ['/pcycle.html', '🔄 반도체 P→Q 추적', '판가→물량 사이클 전환 지표'],
      ['/sectorflow.html', '🌊 섹터 흐름·병목', '밸류체인 단계별 병목·정치 변수'],
      ['/power.html', '⚡ 전력 수요 파이프라인', '미국 계획 발전소·데이터센터 수요 추적'],
      ['/optics.html', '🔦 광통신 맵', 'AI 광 인터커넥트 밸류체인·병목·지정학'],
      ['/robopeer.html', '🤖 로봇 peer 상대밸류', '구동부·센서·제어·완제품·소재 14개 세부분야 58종목 PER·PBR·PSR 비교 — 쌍 채점 39/128(A 9·B 19), 저밸류 검색'],
      ['/roboroadmap.html', '🤖 휴머노이드 2027 로드맵 팩트체크', '테슬라 이미 양산 돌입·현대차 2028년 3만대·LG 2027 1Q·삼성 CES 2027 — 인포그래픽과 어긋난 6건 교정과 공급망 종목코드 대조'],
      ['/robopolicy.html', '🧲 로봇 자석·중희토 정책', '27년 1월 美 국방 자석 규정 시행·中 희토류 유예 종료 추적 — 고감속 전환과 국내 감속기·센서'],
    ]},
    { t: '교과서', w: 's', items: [
      ['/semibook.html', '💠 반도체', '대→중→세분류 · 분야별 제품 설명과 그림 · 기업별 5년 실적·이력·peer 강약점'],
      ['/battbook.html', '🔋 2차전지', '밸류체인 분류 · 쉬운 설명과 자세한 설명 · 기업별 특장점과 리스크 요인'],
      ['/fcbook.html', '⚡ 연료전지·수소', 'SOFC 중심 밸류체인 · 부품별 공급망 · 특장점과 리스크 · 증권사 리포트'],
      ['/telbook.html', '📡 통신', '유선·무선·위성 구조를 그림으로 · 5G→6G·스타링크·피지컬 AI 밸류체인 · 국내 상장사 199곳 산업 지형도'],
      ['/secbook.html', '🔐 보안', '건물 비유로 본 6개 층 · N²SF 2026.5.1 시행 · PQC 전환 · 물리보안까지 — 국내 상장사 65곳 24칸 지형도'],
    ]},
    { t: '실적', w: 's', items: [
      ['/screener.html', '📊 실적 스크리닝', '성장·연속증가·흑자전환 + 잠정 반영'],
      ['/hege.html', '🧭 헤게모니 4국면', '매출 vs 영업이익 YoY로 1~4국면 분류 · 1국면 신규·2국면 초입 필터'],
      ['/qoe.html', '💡 이익의 질', '매출·영익은 버티는데 순익만 급감한 분기 — 일회성 비용인지 DART 주석 원문에서 확인'],
      ['/sec.html', '🇺🇸 미국 공시', '반도체·광통신·로봇을 밸류체인 세부 단계로 쪼개고, 각 칸의 미국 상장사 SEC 제출을 원문 링크까지 추적'],
      ['/flash.html', '⚡ 잠정실적 속보', '실적 공시 실시간 피드'],
      ['/insider.html', '💰 내부자 매수', '임원·대주주 1억↑ 장내매수'],
    ]},
    { t: '종목분석', w: 's', items: [
      ['/valuefilter.html', '🎯 밸류 필터', 'PBR·PER·배당 조건 검색 + 엑셀'],
      ['/peg.html', '📏 소부장 PEG 밸류', '선행 PER ÷ 순이익 성장률 (린치 기준 등급)'],
      ['/semipeer.html', '⚖️ 반도체 peer 상대밸류', 'peer보다 싼데 이익 체력은 같거나 좋은 기업 · peer 선정 근거 · 국면 필터'],
      ['/cospeer.html', '💄 화장품 peer 상대밸류', '원료·부자재·ODM·브랜드·유통 35개 세부분야 · 기업/제품 특장점 · 해외 인증 · 매출+수주잔고'],
      ['/consest.html', '🔻 컨센서스 추적', '증권사 영업이익 전망이 내려간 구간과 컨센서스 적중률 — 3개월전·2개월전·1개월전·발표직전 궤적 대 실제 실적, 하향 구간에 리포트 낸 증권사 후보'],
      ['/anacons.html', '🔬 종목별 애널컨센', '종목 하나의 영업이익 컨센서스 궤적을 숫자+그래프로 — 3개월전·2개월전·1개월전·발표직전 대 실적, 하향 구간 붉은 표시, 적자전환·적자확대 분리, 종목별 ±10% 적중률 순위'],
      ['/telpeer.html', '📡 통신 peer 상대밸류', '교과서 23칸 중 통신 본업 21칸만 · 국내 상장사 164곳 PER·PBR·ROE — 플랫폼·자율주행·로봇 칸과 복합기업은 비교군에서 제외'],
      ['/secpeer.html', '🔐 보안 peer 상대밸류', '교과서 24칸 + 섹터 3군(사이버 42·물리 12·인접 11) · 65곳 PER·PBR·ROE — 지주·연결 구조 5곳 제외, 적자 23곳'],
      ['/upgrade.html', '🚀 체급개선', '기존 기술로 더 좋은 기술을 만드는 기업(1→2국면) — 기초체력 관문(현금창출·현금보유) 자동 스크린 + 기술 계보 조사(a/b)'],
      ['/valws.html', '🧮 밸류 워크시트', 'Q×ASP → EPS → 정상화·Floor·Stress 가치 (근거 태그·가시성 등급)'],
      ['/bands.html', '📉 밴드·V차트', 'PER·PBR·PSR 밴드 + 성장 흐름(수주잔고·매출·이익 YoY) + 수주잔고량 + V차트 + 비용구조'],
      ['/conews.html', '📰 기업 소식지', '종목별 사업 소식(수주·증설·신제품·고객·실적·정책) — 시세 기사 제외, 매체 중복 통합'],
      ['/deep.html', '🔬 종목 딥다이브', '품목별 매출·판가·물량·가동률·수주'],
      ['/notes.html', '📝 종목 특장점', '산업별 강점·매출비중 노트'],
      ['/ir.html', '🎤 IR 노트', '탐방·컨콜·인터뷰 + 내 메모'],
    ]},
    { t: '트렌드', w: 's', items: [
      ['/trends.html', '📈 트렌드 · 뷰티', '검색·수출·브랜드 순위·레딧'],
      ['/trends.html#channels', '🛒 채널별 순위', '올리브영·아마존·화해·네이버'],
      ['/amazon.html', '🛒 아마존 베스트셀러', 'K뷰티 브랜드 순위 일일 추적'],
    ]},
    { t: '리서치', w: 's', items: [
      ['/reports.html', '📑 리포트', '산업·종목·해외(번역) 리서치'],
      ['/repsum.html', '🔍 리포트 정밀요약', '챕터별 핵심요약 + 쉬운설명/자세한설명 + 원문 숫자로 다시 그린 차트'],
      ['/blog.html', '📓 블로그', '구독 블로거 글 자동 수집'],
      ['/calls.html', '📞 콜 노트 🔒', '팀더윤쎈 콜 아카이브 (암호)'],
      ['/lectures.html', '🎓 강의 노트 🔒', '강의 녹음+핵심 요약 (암호)'],
    ]},
    { t: '윤쎈X선진짱', w: 's', items: [
      ['/talks.html', '🎙️ 대담 전체', '삼쩜삼캠퍼스 윤지호 × 선진짱 대담 핵심 기록 (게시 시점 = 영상 업로드 시각)'],
      ['/talks.html#ep2', '2️⃣ 뼈아픈 손실에도 기회를 준비해야 하는 이유', '2026-11-20 · 손실 구간 대응·중수의 조건·컨콜+AI 추정·전공정 vs 소재'],
      ['/talks.html#ep1', '1️⃣ 반도체 사이클은 끝났을까?', '2026-11-19 · 7월 사이클 종료 인정·탑2가 데려가는 회사·삼성전자 20만원 전제'],
    ]},
    { t: '민우', w: 'm', items: [
      ['/', '🏠 섹터 대시보드', '11개 GICS 섹터 실시간 시세'],
    ]},
    { t: '공통', w: 'both', items: [
      ['/ilji.html', '📓 투자일지', '코스피·코스닥 전 상장사에서 종목을 가져와 종가기준 주가·PER·PBR·ROE와 함께 매매근거 기록 · 수정할 때마다 날짜·작성자 기록 · 엑셀 내려받기'],
    ]},
  ];

  const css = `
  #gnav { position:sticky; top:0; z-index:40; background:#fff; border-bottom:1px solid #e8eaef;
    font-family:-apple-system,"Segoe UI","Malgun Gothic",sans-serif; box-shadow:0 1px 3px rgba(20,30,60,.05); }
  #gnav .in { max-width:1140px; margin:0 auto; display:flex; align-items:center; gap:2px; padding:0 12px; height:46px; }
  #gnav .brand { font-weight:900; font-size:14px; color:#1a2a4a; text-decoration:none; margin-right:10px; white-space:nowrap; }
  #gnav .cat { position:relative; }
  #gnav .cat > button { border:none; background:none; font:inherit; font-size:13.5px; font-weight:700; color:#374151;
    padding:0 13px; height:46px; cursor:pointer; border-bottom:2.5px solid transparent; white-space:nowrap; }
  #gnav .cat > button:hover { color:#2f6df6; }
  #gnav .cat.cur > button { color:#2f6df6; border-bottom-color:#2f6df6; }
  #gnav .dd { display:none; position:absolute; left:0; top:46px; background:#fff; border:1px solid #e5e8ee;
    border-radius:0 0 12px 12px; box-shadow:0 10px 24px rgba(20,30,60,.12); min-width:250px; padding:8px; }
  #gnav .cat.open .dd { display:block; }
  #gnav .dd a { display:grid; grid-template-columns:18px 1fr; column-gap:7px; align-items:start;
    padding:9px 11px; border-radius:8px; text-decoration:none; }
  /* 별은 두 줄(이름·설명)에 걸쳐 왼쪽에 선다 */
  #gnav .dd .star { grid-row:1 / span 2; font-size:14px; line-height:1.15; color:#c3cad6; cursor:pointer;
    user-select:none; text-align:center; }
  #gnav .dd .star:hover { color:#f0a500; transform:scale(1.18); }
  #gnav .dd .star.f { color:#f0a500; }
  #gnav .dd .star:focus-visible { outline:2px solid #2f6df6; outline-offset:2px; border-radius:4px; }
  #gnav .cat.fav > button { color:#b45309; }
  #gnav .cat.fav > button .cnt { font-size:11px; font-weight:700; color:#8a93a2; }
  #gnav .dd a:hover { background:#f2f6fe; }
  #gnav .dd a.on { background:#eef4ff; }
  #gnav .dd .n { font-size:13px; font-weight:800; color:#1a1f2e; }
  #gnav .dd a.on .n { color:#2f6df6; }
  #gnav .dd .d { font-size:11px; color:#8a93a2; margin-top:1px; }
  #gnav .sp { flex:1; }
  #gnav .who { display:flex; gap:2px; background:#eef1f6; border-radius:8px; padding:2px; margin-right:10px; flex:none; }
  #gnav .who button { border:none; background:none; font:inherit; font-size:12.5px; font-weight:700; color:#6b7280;
    padding:4px 11px; border-radius:6px; cursor:pointer; white-space:nowrap; }
  #gnav .who button:hover { color:#2f6df6; }
  #gnav .who button.on { background:#fff; color:#1a2a4a; box-shadow:0 1px 2px rgba(20,30,60,.12); }
  @media (max-width:760px) {
    #gnav .in { overflow-x:auto; -webkit-overflow-scrolling:touch; scrollbar-width:none; }
    #gnav .in::-webkit-scrollbar { display:none; }
    #gnav .brand { font-size:13px; }
    #gnav .cat > button { padding:0 10px; font-size:13px; }
    #gnav .dd { position:fixed; left:8px; right:8px; top:46px; min-width:0; border-radius:12px; }
  }`;

  const path = location.pathname === '/index.html' ? '/' : location.pathname;
  const isCur = h => h.split('#')[0] === path;

  // ── 사이트 분리 ─────────────────────────────────────────────
  // 로그인이 아니라 화면 분리다. 누구나 전환할 수 있고, 접근을 막지는 않는다.
  // 그룹의 w 가 기본 소유자('s' 세호 / 'm' 민우 / 'both' 공통), 항목 4번째 칸으로 개별 예외.
  const SITES = [['s', '세호'], ['m', '민우'], ['all', '공통']];   // 'all' = 세호·민우 메뉴를 한 번에 보는 공통 뷰
  const owner = (g, it) => (it && it[3]) || g.w || 'both';
  // 공통 뷰는 '둘이 같이 쓰는 것'만 — 즐겨찾기(favCat)와 공통 그룹. 세호·민우 메뉴는 각자 뷰에서 본다.
  const visible = (g, it, site) => { const o = owner(g, it); return site === 'all' ? o === 'both' : (o === 'both' || o === site); };
  function pick() {
    let v = null;
    try { v = localStorage.getItem('site'); } catch (e) {}
    if (v !== 's' && v !== 'm' && v !== 'all') v = null;
    if (v === 'all') return v;   // 공통 뷰는 어느 페이지에서든 그대로 유지
    // 지금 보고 있는 페이지가 한쪽 전용이면 그쪽으로 맞춘다
    const owners = new Set();
    MENUS.forEach(g => g.items.forEach(it => { if (isCur(it[0])) owners.add(owner(g, it)); }));
    owners.delete('both');
    if (owners.size === 1 && !owners.has(v)) return [...owners][0];
    return v || 's';
  }
  let site = pick();
  function setSite(v) { site = v; try { localStorage.setItem('site', v); } catch (e) {} render(); }

  // ── 즐겨찾기 ───────────────────────────────────────────────
  // 세호·민우가 각자 다른 메뉴를 쓰므로 사이트별로 따로 저장한다.
  // '공통' 뷰에서는 양쪽 즐겨찾기를 합쳐 보여 준다.
  // 브라우저에만 남는다 — 기기를 바꾸면 다시 찍어야 한다.
  const favKey = v => 'fav:' + v;
  function favLoad(v) {
    try { const a = JSON.parse(localStorage.getItem(favKey(v)) || '[]'); return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  }
  function favList() {
    if (site !== 'all') return favLoad(site);
    const seen = new Set(), out = [];
    ['s', 'm'].forEach(v => favLoad(v).forEach(h => { if (!seen.has(h)) { seen.add(h); out.push(h); } }));
    return out;
  }
  function favHas(h) { return favList().indexOf(h) >= 0; }
  function favToggle(h) {
    const v = site === 'all' ? 's' : site;          // 공통 뷰에서 찍으면 세호 쪽에 넣는다
    const a = favLoad(v), i = a.indexOf(h);
    if (i >= 0) a.splice(i, 1); else a.push(h);
    try { localStorage.setItem(favKey(v), JSON.stringify(a)); } catch (e) {}
    render();
  }
  function favItems() {
    // 저장된 주소로 메뉴 항목을 되찾는다. 메뉴에서 사라진 주소는 조용히 버린다.
    const idx = {};
    MENUS.forEach(g => g.items.forEach(it => { if (!idx[it[0]]) idx[it[0]] = it; }));
    return favList().map(h => idx[h]).filter(Boolean);
  }

  const el = document.createElement('nav');
  el.id = 'gnav';
  document.body.prepend(el);

  function row(it) {
    const on = isCur(it[0]) && (location.hash ? it[0].includes(location.hash) : !it[0].includes('#'));
    const f = favHas(it[0]);
    return `<a href="${it[0]}" class="${on ? 'on' : ''}">
      <span class="star ${f ? 'f' : ''}" data-fav="${it[0]}" role="button" tabindex="0"
            title="${f ? '즐겨찾기에서 빼기' : '즐겨찾기에 넣기'}">${f ? '★' : '☆'}</span>
      <div class="n">${it[1]}</div><div class="d">${it[2]}</div></a>`;
  }
  function favCat() {
    const its = favItems();
    if (!its.length) return '';
    const cur = its.some(it => isCur(it[0]));
    return `<div class="cat fav ${cur ? 'cur' : ''}">
      <button type="button">★ 즐겨찾기 <span class="cnt">${its.length}</span> ▾</button>
      <div class="dd">${its.map(it => row(it)).join('')}</div>
    </div>`;
  }

  function render() {
    const groups = MENUS
      .map(g => ({ g: g, items: g.items.filter(it => visible(g, it, site)) }))
      .filter(x => x.items.length);
    el.innerHTML = '<style>' + css + '</style><div class="in">' +
      '<a class="brand" href="/">📊 대시보드</a>' +
      '<div class="who">' + SITES.map(([v, label]) =>
        `<button type="button" class="${v === site ? 'on' : ''}" data-site="${v}">${label}</button>`).join('') +
      '</div>' +
      favCat() +
      groups.map((x, i) => {
        const cur = x.items.some(it => isCur(it[0]));
        return `<div class="cat ${cur ? 'cur' : ''}" data-i="${i}">
          <button type="button">${x.g.t} ▾</button>
          <div class="dd">${x.items.map(it => row(it)).join('')}</div>
        </div>`;
      }).join('') + '<span class="sp"></span></div>';
    wire();
  }

  function wire() {
  el.querySelectorAll('.star').forEach(st => {
    const go = e => { e.preventDefault(); e.stopPropagation(); favToggle(st.getAttribute('data-fav')); };
    st.addEventListener('click', go);
    st.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') go(e); });
  });
  el.querySelectorAll('.who button').forEach(b => {
    b.addEventListener('click', e => { e.stopPropagation(); setSite(b.getAttribute('data-site')); });
  });
  // 카테고리 클릭으로 열고 닫기 (모바일 대응), 바깥 클릭 시 닫기
  el.querySelectorAll('.cat > button').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const cat = btn.parentElement;
      const was = cat.classList.contains('open');
      el.querySelectorAll('.cat.open').forEach(c => c.classList.remove('open'));
      if (!was) cat.classList.add('open');
    });
  });
  // 데스크톱 호버 오픈
  if (matchMedia('(hover:hover) and (min-width:761px)').matches) {
    el.querySelectorAll('.cat').forEach(cat => {
      cat.addEventListener('mouseenter', () => {
        el.querySelectorAll('.cat.open').forEach(c => c.classList.remove('open'));
        cat.classList.add('open');
      });
      cat.addEventListener('mouseleave', () => cat.classList.remove('open'));
    });
  }
  // 같은 페이지 내 해시 링크(트렌드 → 채널별 순위) 이동 시 리로드
  el.querySelectorAll('.dd a').forEach(a => {
    a.addEventListener('click', e => {
      const href = a.getAttribute('href');
      if (href.includes('#') && href.split('#')[0] === path) { e.preventDefault(); location.href = href; location.reload(); }
    });
  });
  }
  document.addEventListener('click', () => el.querySelectorAll('.cat.open').forEach(c => c.classList.remove('open')));
  render();
})();

// ── 이익의 질 조회 헬퍼 ─────────────────────────────────────────
// 어느 페이지에서든 QOE.badge(code, '2026Q3') 를 부르면 경고 배지 HTML을 돌려준다.
// 데이터는 처음 부를 때 한 번만 받아온다(안 부르면 네트워크를 쓰지 않는다).
(function () {
  let P = null;
  function load() {
    if (!P) P = fetch('/data/qoe.json', { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null).catch(() => null);
    return P;
  }
  async function get(code, q) {
    const d = await load();
    if (!d || !d.co || !d.co[code]) return null;
    const c = d.co[code];
    const L = (c.ladder || []).find(x => x.q === q);
    if (!L || L.flag !== 'below_op') return null;          // 영업 밖에서 꺾인 분기만
    const ev = (c.ev || {})[q] || {};
    const items = (ev.items || []).filter(i => i.explains !== false);
    return { name: c.name, q, lad: L, ev, items };
  }
  async function badge(code, q) {
    const r = await get(code, q);
    if (!r) return '';
    const top = r.items.slice(0, 2)
      .map(i => i.name + ' ' + (i.chg > 0 ? '+' : '') + Math.round(i.chg) + '억').join(' · ');
    const msg = r.items.length
      ? '순익 급감의 원인이 영업 밖에서 확인됩니다 — ' + top
      : '영업이익은 버티는데 순익만 꺾였습니다. 원인은 아직 확인되지 않았습니다.';
    return '<a href="/qoe.html?q=' + encodeURIComponent(code) + '" style="display:block;text-decoration:none;'
      + 'background:#fffdf8;border:1px solid #e3d9c3;border-radius:10px;padding:9px 12px;margin:8px 0;'
      + 'font-size:12.5px;line-height:1.65;color:#7a5b16">💡 <b>이익의 질</b> · ' + msg
      + ' <span style="color:#8a93a2">(근거 보기 →)</span></a>';
  }
  window.QOE = { get, badge };
})();
