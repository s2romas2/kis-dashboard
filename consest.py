# -*- coding: utf-8 -*-
"""
컨센서스 추정 추적기 — public/data/consest.json
  ① 어느 분기에 전망이 하향됐나  ② 컨센서스가 실제를 얼마나 맞혔나

핵심 소스 — FnGuide 어닝서프라이즈 표
  navercomp.wisereport.co.kr .../c1050001_data.aspx?flag=5
  분기(또는 연간)마다 **3개월전(E) · 2개월전(E) · 1개월전(E) · 발표직전(E) · 실적(A)** 을 준다.
  즉 과거 컨센서스가 시점별로 남아 있어 **소급이 된다**. 최근 4개 분기 = 사용자가 말한 '최근 1년'.
    · 하향 판정 : 3개월전 → 발표직전 궤적이 내려갔는가 (특히 1개월전 → 발표직전)
    · 적중 판정 : (실적 − 발표직전) / |발표직전|. ±10% 안이면 적중
  보조로 네이버 m.stock 의 '다음 분기 컨센서스'를 매일 찍어 월중 변동까지 잡는다.

증권사별은 못 한다 — 그래서 좁히기만 한다
  증권사**별** 추정치는 리포트 PDF 본문에만 있다. 공개 경로는 전부 평균이다.
  그래서 하향이 일어난 구간에 **리포트를 낸 증권사**를 reports.json 에서 붙인다.
  9곳 중 1곳만 바꿔도 평균이 움직이므로 후보가 좁혀진다. **확정이 아니라 후보다.**

적자 구간 주의
  추정 −42억 → 실적 −57억 같은 건 퍼센트가 무의미하다. 행은 보여주되
  적중률 집계에서는 **추정·실적 중 하나라도 0 이하면 제외**한다.
"""
import json, os, re, sys, time, glob, datetime, urllib.request, urllib.error

KST   = datetime.timezone(datetime.timedelta(hours=9))
NOW   = datetime.datetime.now(KST)
TODAY = NOW.date().isoformat()
DD    = os.environ.get('DATA', 'public/data')
SRC   = os.path.join(DD, 'compare')
OUT   = os.environ.get('OUT', os.path.join(DD, 'consest.json'))
LIMIT = int(os.environ.get('LIMIT', '0'))
SLEEP = float(os.environ.get('SLEEP', '0.35'))
HITPC = float(os.environ.get('HITPC', '10'))     # 적중 기준 ±%
MINCH = float(os.environ.get('MINCHG', '3'))     # 하향으로 셀 최소 낙폭 %
WIS   = 'https://navercomp.wisereport.co.kr/company/ajax/c1050001_data.aspx'
ACC   = {'op': '121500', 'rev': '121000', 'ni': '122700'}
LOG   = []
def log(s): LOG.append(str(s)[:200]); print(s, flush=True)

def load(p, d=None):
    try:
        with open(p, encoding='utf-8') as f: return json.load(f)
    except Exception: return d

def jget(url, ref=None, tries=3):
    h = {'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json'}
    if ref: h['Referer'] = ref
    for i in range(tries):
        try:
            return json.loads(urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=20).read())
        except urllib.error.HTTPError as e:
            if e.code in (404, 403): return None
        except Exception: pass
        time.sleep(0.5 * (i + 1))
    return None

def num(v):
    if v in (None, '', '-'): return None
    try: return float(str(v).replace(',', '').strip())
    except Exception: return None

ROWK = {'발표직전(E)':'pre','1개월전(E)':'m1','2개월전(E)':'m2','3개월전(E)':'m3'}

def surprise(code, frq):
    """frq 1=분기 0=연간 → [{q, m3, m2, m1, pre, act}]"""
    u = ('%s?flag=5&cmp_cd=%s&finGubun=IFRSL&frq=%d&sDT=%s&acc_cd=%s&chartType=svg'
         % (WIS, code, frq, TODAY.replace('-', ''), ACC['op']))
    j = jget(u, 'https://navercomp.wisereport.co.kr/v2/company/c1050001.aspx?cmp_cd=' + code)
    td = ((j or {}).get('tableData') or {})
    rows = td.get('tableData') or []
    hdr = (td.get('tableHeaderData') or [{}])[0]
    if not rows: return []
    byq = {r.get('QTR'): r for r in rows}
    out = []
    for col, hk in (('FY_2','CNS_FY_2'), ('FY_1','CNS_FY_1'), ('FY0','CNS_FY0'), ('FY1','CNS_FY1')):
        q = hdr.get(hk)
        if not q: continue
        rec = {'q': q, 'act': num((byq.get('분기실적(A)') or byq.get('연간실적(A)') or {}).get(col))}
        for kr, ke in ROWK.items(): rec[ke] = num((byq.get(kr) or {}).get(col))
        if any(rec.get(k) is not None for k in ('m3','m2','m1','pre','act')): out.append(rec)
    return out

def judge(c, name, recs, per, cuts, hits):
    """한 종목의 한 주기(분기 Q / 연간 Y)를 훑어 ① 하향구간 ② 적중판정을 쌓는다.

    적자전환 주의 — 흑자 추정이 적자 추정으로 바뀌면 퍼센트가 폭발한다(11억 → -546억 = -4971%).
    그런 구간은 turn=True 로 따로 세우고 pct 를 비운다. 하향의 크기는 금액(amt)으로 본다.
    """
    for rec in (recs or []):
        seq = [(k, rec.get(k)) for k in ('m3', 'm2', 'm1', 'pre') if rec.get(k) is not None]
        for (ka, va), (kb, vb) in zip(seq, seq[1:]):
            if va is None or vb is None or vb >= va:
                continue
            amt = round(vb - va, 1)                      # 내려간 금액(억원) — 음수
            turn = (va > 0 and vb <= 0)                  # 흑자 추정 → 적자 추정
            neg = (va <= 0)                              # 이미 적자인 추정이 더 깊어짐
            pct = None if (turn or neg) else round((vb - va) / va * 100, 1)
            if pct is not None and pct > -MINCH:
                continue                                 # 퍼센트로 셀 수 있는데 낙폭이 기준 미만
            cuts.append({'c': c, 'n': name, 'per': per, 'q': rec['q'],
                         'leg': ka + '→' + kb, 'from': va, 'to': vb,
                         'amt': amt, 'pct': pct, 'turn': turn, 'neg': neg})
        e, a = rec.get('pre'), rec.get('act')
        if e is None or a is None:
            continue
        gap = round((a - e) / abs(e) * 100, 1) if e else None
        hits.append({'c': c, 'n': name, 'per': per, 'q': rec['q'],
                     'est': e, 'act': a, 'gap': gap,
                     'amt': round(a - e, 1), 'loss': (e <= 0 or a <= 0)})


def main():
    codes = [os.path.basename(p)[:-5] for p in sorted(glob.glob(os.path.join(SRC, '*.json')))]
    codes = [c for c in codes if re.fullmatch(r'[0-9A-Z]{6}', c)]
    if LIMIT: codes = codes[:LIMIT]
    log('대상 %d종목' % len(codes))
    names = {}
    for c in codes:
        d = load(os.path.join(SRC, c + '.json'))
        if d: names[c] = d.get('name') or c

    CO, cuts, hits, got = {}, [], [], 0
    for i, c in enumerate(codes):
        q = surprise(c, 1); time.sleep(SLEEP)
        y = surprise(c, 0); time.sleep(SLEEP)
        if not q and not y: continue
        got += 1
        o = {'n': names.get(c, c), 'q': q, 'y': y}
        CO[c] = o
        judge(c, o['n'], q, 'Q', cuts, hits)
        judge(c, o['n'], y, 'Y', cuts, hits)
        if i % 50 == 0: log('  %d/%d' % (i, len(codes)))

    # 하향 구간에 리포트 낸 증권사 붙이기 — 분기 끝 월을 기준으로 앞 3개월
    rep = load(os.path.join(DD, 'reports.json'), {}) or {}
    pool = [r for k in ('company','archive') for r in (rep.get(k) or []) if r.get('code') and r.get('d') and r.get('b')]
    MON = {'m3': 3, 'm2': 2, 'm1': 1, 'pre': 0}
    for ch in cuts:
        try:
            yy = int(ch['q'][:4])
            mm = int(ch['q'][5:7]) if len(ch['q']) >= 7 else 12   # 연간은 회계연도 말 기준
        except Exception:
            ch['why'] = []; continue
        a, b = MON[ch['leg'].split('→')[0]], MON[ch['leg'].split('→')[1]]
        def shift(n):
            t = yy * 12 + (mm - 1) - n
            return '%04d-%02d' % (t // 12, t % 12 + 1)
        lo, hi = shift(a), shift(b)
        ch['why'] = sorted(
            [{'b': r['b'], 'd': r['d'], 't': (r.get('t') or '')[:48]}
             for r in pool if r['code'] == ch['c'] and lo <= r['d'][:7] <= hi],
            key=lambda x: x['d'], reverse=True)[:5]

    valid = [h for h in hits if not h['loss'] and h['gap'] is not None]
    ok = [h for h in valid if abs(h['gap']) <= HITPC]
    def cnt(per):
        v = [h for h in valid if h['per'] == per]
        o = [h for h in v if abs(h['gap']) <= HITPC]
        return {'n': len(v), 'ok': len(o), 'rate': round(len(o) / len(v) * 100) if v else None}
    # 종목별 적중률 — 분기·연간 합산, 판정 3건 이상만 순위에 올린다
    byco = {}
    for h in valid:
        r = byco.setdefault(h['c'], {'c': h['c'], 'n': h['n'], 'n_all': 0, 'n_ok': 0})
        r['n_all'] += 1
        if abs(h['gap']) <= HITPC: r['n_ok'] += 1
    rank = [dict(r, rate=round(r['n_ok'] / r['n_all'] * 100)) for r in byco.values() if r['n_all'] >= 3]
    rank.sort(key=lambda r: (-r['rate'], -r['n_all']))
    D = {'updated': NOW.strftime('%Y-%m-%d %H:%M KST'),
         'src': 'FnGuide 어닝서프라이즈(navercomp.wisereport.co.kr) — 3개월전·2개월전·1개월전·발표직전 컨센서스와 실적',
         'note': ('증권사별 추정치는 공개 경로에 없다. 여기 숫자는 모두 **컨센서스 평균**이다. '
                  'why 는 그 구간에 리포트를 낸 증권사 후보이며 인과의 증명이 아니다.'),
         'basis': {'hitpc': HITPC, 'minchg': MINCH, 'acc': '영업이익', 'fin': 'K-IFRS(연결)'},
         'n': len(CO), 'got': got, 'co': CO, 'cuts': cuts, 'hits': hits,
         'stat': {'nhit': len(valid), 'ok': len(ok),
                  'rate': round(len(ok) / len(valid) * 100) if valid else None,
                  'ncut': len(cuts), 'nloss': len([h for h in hits if h['loss']]),
                  'nturn': len([x for x in cuts if x.get('turn')]),
                  'q': cnt('Q'), 'y': cnt('Y')},
         'rank': rank,
         'debug': LOG[-40:]}
    os.makedirs(os.path.dirname(OUT) or '.', exist_ok=True)
    json.dump(D, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    log('종목 %d · 컨센 보유 %d · 하향구간 %d · 적중판정 %d건(유효 %d, 적중 %d = %s%%)'
        % (len(codes), got, len(cuts), len(hits), len(valid), len(ok), D['stat']['rate']))

if __name__ == '__main__': main()
