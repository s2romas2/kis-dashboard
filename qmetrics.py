#!/usr/bin/env python3
# 분기 체력지표 수집기 — 재고일수 · 순현금 · CapEx · 주주환원
#
#   왜: 마이크론이 실적 콜에서 말하는 "재고일수 115일", "순현금 1,144억 달러" 같은 숫자를
#       한국 기업에 대해서도 같은 잣대로 직접 계산해, 회사가 말해 주기를 기다리지 않고 비교한다.
#       (미국분은 secwatch.py가 SEC XBRL에서 같은 식으로 뽑는다 — 식을 고치면 두 파일을 함께 고친다)
#
#   식 — 전부 공시값에서만 만든다. 추정·역산하지 않는다.
#     재고일수   = 기말 재고자산 ÷ (분기 매출원가 ÷ 91)
#     순현금     = 현금성자산 + 단기금융상품 + 장기금융자산 − 총차입금
#     CapEx      = 유형자산 취득(현금흐름표) ※ 총액. 회사 가이던스의 '순 CapEx'와 다를 수 있다
#     주주환원   = 배당금 지급 + 자기주식 취득(현금흐름표)
#
#   원천: OpenDART 전체 재무제표(fnlttSinglAcntAll) — BS·IS·CF가 한 번에 온다
#   결과: public/data/qmetrics.json        필요 시크릿: DART_API_KEY
import os, sys, json, time, datetime, urllib.request, urllib.parse, ssl

FV = 1
KEY = os.environ.get('DART_API_KEY') or os.environ.get('DART_KEY') or ''
OUT = os.environ.get('OUT', 'public/data/qmetrics.json')
SRC = os.environ.get('SRC', 'public/data/semipeer.json')     # 대상 종목(반도체 우선)
BUDGET = int(os.environ.get('BUDGET_MIN', '45')) * 60
GAP = float(os.environ.get('DART_GAP', '0.35'))
NQ = int(os.environ.get('NQ', '6'))                          # 최근 몇 분기
MAXCO = int(os.environ.get('MAXCO', '0'))                    # 0 = 전부
ONLY = [c for c in os.environ.get('ONLY', '').split(',') if c]
UA = {'User-Agent': 'Mozilla/5.0'}
CTX = ssl.create_default_context(); CTX.check_hostname = False; CTX.verify_mode = ssl.CERT_NONE
KST = datetime.timezone(datetime.timedelta(hours=9)); NOW = datetime.datetime.now(KST)
T0 = time.time(); BASE = 'https://opendart.fss.or.kr/api'; EOK = 1e8
REPRT = {1: '11013', 2: '11012', 3: '11014', 4: '11011'}
DEBUG = []; STAT = {'dart': 0, 'err': 0, 'stop': False}; FAILRUN = [0]; _last = [0.0]
SEEN = {}            # 못 맞춘 계정을 모은다 — 첫 실행 뒤 이걸 보고 규칙을 고친다
class DartFail(Exception): pass

def log(s):
    s = str(s)[:300]; DEBUG.append(s); print(s, file=sys.stderr, flush=True)
def left(): return BUDGET - (time.time() - T0)
def tonum(s):
    try:
        s = str(s).replace(',', '').strip()
        if s in ('', '-', 'N/A'): return None
        if s.startswith('(') and s.endswith(')'): s = '-' + s[1:-1]
        return float(s)
    except Exception: return None
def fetch(url, timeout=30, tries=2):
    err = None
    for i in range(tries):
        try: return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout, context=CTX).read()
        except Exception as e: err = e; time.sleep(1.5 * (i + 1))
    raise err
def api(name, **kw):
    if not KEY or STAT['stop']: raise DartFail('키 없음/중단')
    w = _last[0] + GAP - time.time()
    if w > 0: time.sleep(w)
    _last[0] = time.time()
    try:
        j = json.loads(fetch('%s/%s.json?%s' % (BASE, name, urllib.parse.urlencode(dict(crtfc_key=KEY, **kw)))).decode('utf-8'))
    except Exception as e:
        STAT['err'] += 1; FAILRUN[0] += 1; log('DART 실패 %s %r (연속 %d)' % (name, str(e)[:60], FAILRUN[0]))
        if FAILRUN[0] >= 10: STAT['stop'] = True; log('연속 실패 10회 → 이번 실행 중단')
        raise DartFail(name)
    FAILRUN[0] = 0; STAT['dart'] += 1
    st = j.get('status')
    if st == '020': STAT['stop'] = True; log('DART 한도 초과'); raise DartFail('limit')
    if st != '000': return []
    return j.get('list') or []

# ── 계정 찾기 ────────────────────────────────────────────────────────────────
# 한국 공시는 표준 계정 ID가 비어 있는 경우가 많아 ID와 계정명을 함께 본다.
# ID가 맞으면 그걸 믿고, 없으면 계정명으로 찾는다. 둘 다 실패하면 SEEN 에 남겨 다음에 고친다.
BS, IS, CF = ('BS',), ('IS', 'CIS'), ('CF',)
SPEC = {
 'inv':   (BS, ['ifrs-full_Inventories'], ['재고자산'], []),
 'cash':  (BS, ['ifrs-full_CashAndCashEquivalents'], ['현금및현금성자산'], []),
 'stinv': (BS, ['dart_ShortTermDepositsNotClassifiedAsCashEquivalents', 'dart_ShortTermInvestmentFinancialAssets'],
           ['단기금융상품', '단기투자자산', '당기손익-공정가치측정금융자산'], []),
 'ltinv': (BS, ['dart_LongTermDepositsNotClassifiedAsCashEquivalents'], ['장기금융상품', '상각후원가측정유가증권'], []),
 'stdebt':(BS, ['ifrs-full_ShorttermBorrowings'], ['단기차입금', '유동성장기부채', '유동성사채'], []),
 'ltdebt':(BS, ['ifrs-full_LongtermBorrowings', 'ifrs-full_BondsIssued'], ['장기차입금', '사채'], ['전환사채']),
 'cogs':  (IS, ['ifrs-full_CostOfSales'], ['매출원가'], []),
 'rev':   (IS, ['ifrs-full_Revenue'], ['매출액', '수익(매출액)', '영업수익'], []),
 'capex': (CF, ['ifrs-full_PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities'],
           ['유형자산의 취득', '유형자산의취득'], []),
 'div':   (CF, ['ifrs-full_DividendsPaidClassifiedAsFinancingActivities'], ['배당금지급', '배당금의 지급', '현금배당'], []),
 'tstk':  (CF, ['ifrs-full_PaymentsToAcquireOrRedeemEntitysShares'], ['자기주식의 취득', '자기주식취득'], []),
}
def norm(s): return ''.join((s or '').split()).replace('(', '').replace(')', '').replace('△', '-')

def grab(rows, key, amt_field):
    """해당 분기 원문에서 key 계정을 찾는다. 여러 줄이면 합산(차입금·단기투자처럼 쪼개져 있을 수 있다)."""
    sj, ids, names, bans = SPEC[key]
    tot = None; hit = []
    for r in rows:
        if (r.get('sj_div') or '') not in sj: continue
        aid = (r.get('account_id') or '').strip()
        nm = norm(r.get('account_nm'))
        if any(norm(b) in nm for b in bans): continue
        ok = (aid in ids) or any(norm(n) == nm for n in names)
        if not ok: continue
        v = tonum(r.get(amt_field))
        if v is None: continue
        tot = (tot or 0) + v; hit.append(nm)
    if tot is None:
        SEEN.setdefault(key, {})
        for r in rows:
            if (r.get('sj_div') or '') not in sj: continue
            nm = norm(r.get('account_nm'))
            if key in ('inv',) and '재고' in nm: SEEN[key][nm] = SEEN[key].get(nm, 0) + 1
            if key in ('capex',) and '유형자산' in nm: SEEN[key][nm] = SEEN[key].get(nm, 0) + 1
            if key in ('stdebt', 'ltdebt') and '차입' in nm: SEEN[key][nm] = SEEN[key].get(nm, 0) + 1
    return tot, hit

def quarters(n):
    """최근 n개 분기 (연도, 분기). 공시 지연을 감안해 두 분기 전부터 거슬러 올라간다."""
    y, m = NOW.year, NOW.month
    q = (m - 1) // 3 + 1
    out = []
    for _ in range(n + 2):
        q -= 1
        if q == 0: q = 4; y -= 1
        out.append((y, q))
    return list(reversed(out))[-(n + 2):]

def one(corp, code, name):
    """한 종목의 분기별 지표. 분기 금액은 '3개월' 칸을 쓰고, 없으면 누적 차분."""
    qs = quarters(NQ); out = {}
    prev_cum = {}
    for (y, q) in qs:
        if left() < 60 or STAT['stop']: break
        rows = []; used = None
        for fs in ('CFS', 'OFS'):                      # 연결 우선, 없으면 별도
            try: rows = api('fnlttSinglAcntAll', corp_code=corp, bsns_year=y, reprt_code=REPRT[q], fs_div=fs)
            except DartFail: rows = []
            if rows: used = fs; break
        if not rows: continue
        lab = '%dQ%02d' % (q, y % 100)
        d = {'fs': used}
        # 잔액 항목(BS) — 기말 금액
        for k in ('inv', 'cash', 'stinv', 'ltinv', 'stdebt', 'ltdebt'):
            v, _ = grab(rows, k, 'thstrm_amount')
            if v is not None: d[k] = v
        # 기간 항목(IS·CF) — 3개월 칸이 있으면 그것, 없으면 누적 차분
        for k in ('cogs', 'rev', 'capex', 'div', 'tstk'):
            v3, _ = grab(rows, k, 'thstrm_add_amount')   # 3개월
            cum, _ = grab(rows, k, 'thstrm_amount')      # 누적
            if v3 is not None: d[k] = v3
            elif cum is not None:
                d[k] = cum - prev_cum.get(k, 0) if q > 1 else cum
            if cum is not None: prev_cum[k] = cum      # 다음 분기에서 뺄 누적값
        out[lab] = d
    # ── 계산 ────────────────────────────────────────────────
    res = {}
    for lab, d in out.items():
        r = {'fs': d.get('fs')}
        inv, cogs = d.get('inv'), d.get('cogs')
        if inv is not None and cogs and cogs > 0:
            r['invdays'] = round(inv / (cogs / 91.0), 1)
            r['inv'] = round(inv / EOK, 1)
        cash = sum(d.get(k) or 0 for k in ('cash', 'stinv', 'ltinv'))
        debt = sum(d.get(k) or 0 for k in ('stdebt', 'ltdebt'))
        if d.get('cash') is not None:
            r['netcash'] = round((cash - debt) / EOK, 1)
            r['cash'] = round(cash / EOK, 1); r['debt'] = round(debt / EOK, 1)
        if d.get('capex') is not None: r['capex'] = round(abs(d['capex']) / EOK, 1)
        ret = (abs(d.get('div') or 0) + abs(d.get('tstk') or 0))
        if d.get('div') is not None or d.get('tstk') is not None:
            r['payout'] = round(ret / EOK, 1)
            r['div'] = round(abs(d.get('div') or 0) / EOK, 1)
            r['tstk'] = round(abs(d.get('tstk') or 0) / EOK, 1)
        if d.get('rev') is not None: r['rev'] = round(d['rev'] / EOK, 1)
        res[lab] = r
    return res

def main():
    if not KEY: log('DART_API_KEY 없음 — 중단'); return 1
    try: SP = json.load(open(SRC, encoding='utf-8'))
    except Exception as e: log('대상 목록 %s 읽기 실패: %r' % (SRC, e)); return 1
    co = {}
    for r in (SP.get('rows') or SP.get('co') or []):
        c = r.get('c') if isinstance(r, dict) else None
        n = r.get('n') if isinstance(r, dict) else None
        if c and n: co[c] = n
    if not co and isinstance(SP.get('co'), dict): co = dict(SP['co'])
    if ONLY: co = {c: n for c, n in co.items() if c in ONLY}
    if MAXCO: co = dict(list(co.items())[:MAXCO])
    log('대상 %d종목 · 최근 %d분기' % (len(co), NQ))

    # 종목코드 → DART 고유번호
    try: old = json.load(open(OUT, encoding='utf-8'))
    except Exception: old = {}
    cmap = dict(old.get('corpmap') or {})
    need = [c for c in co if c not in cmap]
    if need:
        log('고유번호 조회 %d건' % len(need))
        import zipfile, io as _io
        try:
            z = zipfile.ZipFile(_io.BytesIO(fetch('%s/corpCode.xml?crtfc_key=%s' % (BASE, KEY), 120)))
            xml = z.read(z.namelist()[0]).decode('utf-8')
            import re as _re
            for m in _re.finditer(r'<list>(.*?)</list>', xml, _re.S):
                b = m.group(1)
                sc = (_re.search(r'<stock_code>(.*?)</stock_code>', b) or [None, ''])[1].strip()
                cc = (_re.search(r'<corp_code>(.*?)</corp_code>', b) or [None, ''])[1].strip()
                if sc and sc in co: cmap[sc] = cc
        except Exception as e: log('corpCode 실패: %r' % e)

    res = dict(old.get('co') or {})
    done = 0
    for code, name in co.items():
        if left() < 90 or STAT['stop']: log('시간/한도 — 여기까지'); break
        corp = cmap.get(code)
        if not corp: continue
        try: r = one(corp, code, name)
        except DartFail: continue
        except Exception as e: log('%s %s 계산 실패 %r' % (code, name, e)); continue
        if r: res[code] = {'n': name, 'q': r}
        done += 1
        if done % 20 == 0: log('  %d/%d (%.0f초)' % (done, len(co), time.time() - T0))

    out = {'updated': NOW.strftime('%Y-%m-%d %H:%M') + ' KST', 'fv': FV, 'n': len(res), 'done': done,
           'nq': NQ, 'corpmap': cmap, 'co': res, 'dart_calls': STAT['dart'], 'err': STAT['err'],
           'unmatched': {k: dict(sorted(v.items(), key=lambda x: -x[1])[:12]) for k, v in SEEN.items()},
           'basis': {'invdays': '기말 재고자산 ÷ (분기 매출원가 ÷ 91일)',
                     'netcash': '현금및현금성자산 + 단기금융상품 + 장기금융상품 − (단기차입금 + 장기차입금·사채)',
                     'capex': '현금흐름표 유형자산 취득액(총액) — 회사가 말하는 순 CapEx와 다를 수 있다',
                     'payout': '배당금 지급 + 자기주식 취득(현금흐름표)',
                     'unit': '억원', 'src': 'OpenDART 전체 재무제표(fnlttSinglAcntAll), 연결 우선'},
           'debug': DEBUG[-40:]}
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump(out, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    log('완료 %d종목 · DART %d콜 · %.0f초' % (len(res), STAT['dart'], time.time() - T0))
    if SEEN: log('못 맞춘 계정: %s' % json.dumps(out['unmatched'], ensure_ascii=False)[:400])
    return 0

if __name__ == '__main__':
    sys.exit(main())
