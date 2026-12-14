#!/usr/bin/env python3
# 📰 기업 소식지 — peer 유니버스(반도체·화장품·로봇·통신 504곳)의 "사업 소식"을 매일 모은다.
# 주가 등락·특징주·목표주가 같은 시세 기사는 버리고, 수주·증설·신제품·고객·실적·정책 소식만 남긴다.
# 소스: Google News RSS (키 불필요). 종목명 + 사업 키워드로 질의, 제목에 회사명이 실제로 있는 기사만 채택.
# 결과: public/data/conews/<코드>.json (종목별) + public/data/conews_idx.json (목록용)
# 원칙: 빈 결과로 기존 파일을 덮어쓰지 않는다. 하루 예산(MAXRUN·BUDGET_MIN) 안에서 가장 오래된 종목부터 갱신한다.
import os, re, json, time, html, datetime, urllib.request, urllib.parse

OUT = 'public/data/conews'
IDX = 'public/data/conews_idx.json'
MAXRUN = int(os.environ.get('MAXRUN', '220'))
BUDGET = float(os.environ.get('BUDGET_MIN', '13')) * 60
TODAY = datetime.date.today()
UA = {'User-Agent': 'kis-dashboard/1.0 (company news bulletin; github.com/s2romas2/kis-dashboard)'}
DEBUG = []
def log(s): DEBUG.append(s); print(s, flush=True)

# 사업 소식 질의 — 시세 단어는 넣지 않는다
Q = ('수주 OR 공급계약 OR 계약 OR 증설 OR 투자 OR 신공장 OR 양산 OR 신제품 OR 개발 OR 특허 OR 인증 OR 고객 OR 납품 OR '
     '실적 OR 영업이익 OR 컨퍼런스콜 OR 가이던스 OR 인수 OR 합작 OR 파트너 OR 수출 OR 관세 OR 규제 OR 정책')
# 제목에 이런 말이 있으면 시세 기사로 보고 버린다
NOISE = re.compile(r'주가|급등|급락|상한가|하한가|신고가|신저가|52주|특징주|장중|마감|강세|약세|상승세|하락세|급등주|급락주|'
                   r'목표주가|투자의견|매수\s*추천|매도\s*추천|외인|외국인\s*순매|기관\s*순매|순매수|순매도|'
                   r'공매도|테마주|관련주|수혜주|대장주|불기둥|빠질 때|뛴|고공행진|날개|추락|곤두박질|반등|낙폭|'
                   r'ETF|시총|시가총액\s*순위|코스피\s*\d|코스닥\s*\d|\[증시|\[마켓|마감시황|장마감|오늘의\s*증시|'
                   r'리포트\]|\[리포트|증권사\s*리포트|목표가|눈높이|'
                   r'\d+(\.\d+)?%\s*(상승|하락|올라|내려)|강보합|약보합|보합|상승확률|만원대|원대\s|AI가\s*분석|상승\s*전환|하락\s*전환|상승\s*마감|하락\s*마감')
BUCKETS = [
    ('수주·계약',   r'수주|공급\s*계약|공급계약|납품|계약\s*체결|계약을\s*체결|장기\s*공급|LTA|발주|낙찰|수주잔고'),
    ('증설·투자',   r'증설|신공장|공장\s*설립|설비\s*투자|투자\s*결정|생산\s*능력|캐파|CAPA|라인\s*증설|공장\s*착공|준공|가동'),
    ('신제품·기술', r'신제품|개발\s*완료|개발에\s*성공|양산|시제품|특허|기술\s*이전|인증|승인|출시|공개|세계\s*최초|국산화|로드맵'),
    ('고객·파트너', r'고객|파트너|협력|MOU|양해각서|합작|JV|인수|M&A|지분\s*투자|제휴|공동\s*개발|공급망|벤더|퀄'),
    ('실적·가이던스', r'실적|영업이익|매출|흑자|적자|가이던스|컨퍼런스\s*콜|컨콜|IR|분기|연간|사상\s*최대|턴어라운드'),
    ('정책·업황',   r'관세|규제|수출\s*통제|보조금|정책|지원\s*사업|업황|수요|가격\s*인상|단가|쇼티지|부족|사이클|시황'),
    ('경영·조직',   r'대표|CEO|사장|임원|조직|승계|지배구조|최대주주|자사주|배당|분할|합병|상장'),
]
PART = r'[은는이가의에도와과를을로만,·…\s\]\)\'"”’‘“!?:\-]'

def name_hit(name, title):
    n = re.sub(r'\(.*?\)', '', name).strip()
    if len(n) >= 4 and not re.fullmatch(r'[A-Za-z]+', n): return n in title
    return bool(re.search(r'(?<![가-힣A-Za-z0-9])' + re.escape(n) + r'(?=' + PART + r'|$)', title))

def fetch(u, timeout=30, tries=2):
    last = None
    for i in range(tries):
        try:
            return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=timeout).read()
        except Exception as e:
            last = e; time.sleep(2 + 2 * i)
    raise last

def universe():
    """peer 4종의 co 딕셔너리 합집합 → {code: (name, ind)}"""
    uni = {}
    for f, ind in (('semipeer', 'semi'), ('cospeer', 'cos'), ('robopeer', 'robo'), ('telpeer', 'tel')):
        try:
            co = json.load(open('public/data/%s.json' % f, encoding='utf-8')).get('co') or {}
        except Exception as e:
            log('%s 로드 실패 %s' % (f, e)); continue
        for c, v in co.items():
            n = v.get('n') or v.get('name')
            if n and c not in uni: uni[c] = (n, ind)
    return uni

def _day(d):
    try: return datetime.date.fromisoformat(d)
    except Exception: return datetime.date(1970, 1, 1)

def collect(name, old):
    seen = {x['t']: x for x in (old or {}).get('items') or []}
    after = (TODAY - datetime.timedelta(days=75)).isoformat()
    u = 'https://news.google.com/rss/search?q=%s&hl=ko&gl=KR&ceid=KR:ko' % urllib.parse.quote('"%s" (%s) after:%s' % (name, Q, after))
    x = fetch(u).decode('utf-8', 'ignore')
    n_new = 0
    for it in re.findall(r'<item>(.*?)</item>', x, re.S):
        t = re.search(r'<title>(.*?)</title>', it, re.S); l = re.search(r'<link>(.*?)</link>', it, re.S)
        d = re.search(r'<pubDate>(.*?)</pubDate>', it, re.S); s = re.search(r'<source[^>]*>(.*?)</source>', it, re.S)
        if not t or not l: continue
        src = html.unescape(s.group(1)).strip() if s else ''
        title = html.unescape(re.sub(r'<!\[CDATA\[|\]\]>', '', t.group(1))).strip()
        if src and title.endswith(' - ' + src): title = title[:-len(src) - 3].strip()
        if not name_hit(name, title): continue
        if NOISE.search(title): continue
        bs = [b for b, pat in BUCKETS if re.search(pat, title)]
        if not bs: continue
        try: dt = datetime.datetime.strptime(d.group(1)[5:16], '%d %b %Y').date().isoformat()
        except Exception: dt = ''
        if title not in seen: n_new += 1
        seen[title] = {'t': title[:120], 'u': html.unescape(l.group(1)).strip(), 's': src[:24], 'd': dt, 'b': bs[:2]}
    cut = (TODAY - datetime.timedelta(days=120)).isoformat()
    items = sorted((v for v in seen.values() if (v.get('d') or '9') >= cut), key=lambda v: v.get('d') or '', reverse=True)
    out = []   # 같은 소식의 매체별 중복 제거: 날짜 ±1일 안에 제목 2-gram 겹침 50%↑면 한 건으로(매체 수 m에 누적)
    def grams(t):
        t = re.sub(r'[^가-힣A-Za-z0-9]', '', t)
        return {t[i:i + 2] for i in range(len(t) - 1)}
    for v in items:
        g = grams(v['t']); dup = None
        for o in out:
            if abs((_day(v.get('d')) - _day(o.get('d'))).days) > 1: continue
            og = o.setdefault('_g', grams(o['t']))
            if g and og and len(g & og) / min(len(g), len(og)) >= 0.5: dup = o; break
        if dup: dup['m'] = dup.get('m', 1) + 1; continue
        v['_g'] = g; v['m'] = 1; out.append(v)
    for o in out: o.pop('_g', None)
    w2 = (TODAY - datetime.timedelta(days=14)).isoformat(); kc = {}
    for v in out:
        if (v.get('d') or '') >= w2:
            for b in v['b']: kc[b] = kc.get(b, 0) + 1
    return {'items': out[:60], 'kc': kc, 'n': len(out), 'n_new': n_new, 'at': TODAY.isoformat()}

def main():
    t0 = time.time()
    os.makedirs(OUT, exist_ok=True)
    uni = universe()
    try: idx = json.load(open(IDX, encoding='utf-8'))
    except Exception: idx = {'co': {}}
    co = idx.get('co') or {}
    # 가장 오래 안 본 종목부터
    order = sorted(uni.keys(), key=lambda c: (co.get(c, {}).get('at') or ''))
    log('유니버스 %d · 기존 기록 %d · 이번 예산 %d종목/%.0f분' % (len(uni), len(co), MAXRUN, BUDGET / 60))
    done = fail = 0
    for c in order[:MAXRUN]:
        if time.time() - t0 > BUDGET: log('시간 예산 소진'); break
        name, ind = uni[c]
        p = os.path.join(OUT, c + '.json')
        try: old = json.load(open(p, encoding='utf-8'))
        except Exception: old = None
        try:
            r = collect(name, old)
        except Exception as e:
            fail += 1; log('%s %s 실패 %r' % (c, name, str(e)[:60])); time.sleep(3)
            if fail >= 6: log('연속 실패로 중단'); break
            continue
        if not r['items'] and old and old.get('items'):   # 빈 결과로 덮어쓰지 않는다
            r['items'] = old['items']; r['n'] = old.get('n', 0)
        r.update({'code': c, 'name': name, 'ind': ind})
        json.dump(r, open(p, 'w', encoding='utf-8'), ensure_ascii=False)
        co[c] = {'n': name, 'ind': ind, 'at': r['at'], 'kc': r['kc'], 'n': r['n'],
                 'top': [[v['d'], v['t'][:60], v['b'][0]] for v in r['items'][:3]],
                 'last': r['items'][0]['d'] if r['items'] else ''}
        done += 1
        if done % 40 == 0: log('  %d/%d (%ds)' % (done, min(MAXRUN, len(order)), time.time() - t0))
        time.sleep(1.1)
    # 유니버스에서 빠진 종목은 목록에서 제거(파일은 둔다)
    for c in list(co):
        if c not in uni: co.pop(c)
    idx = {'updated': datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).strftime('%Y-%m-%d %H:%M'),
           'n': len(co), 'n_uni': len(uni), 'done': done, 'fail': fail,
           'note': 'Google News RSS에서 회사명+사업 키워드로 모은 기사. 주가·특징주·목표주가 기사는 제목 규칙으로 제외. 같은 소식의 매체별 중복은 날짜+제목 앞 14자로 1건만.',
           'buckets': [b for b, _ in BUCKETS], 'co': co, 'debug': DEBUG[-40:]}
    json.dump(idx, open(IDX, 'w', encoding='utf-8'), ensure_ascii=False)
    log('완료 %d 갱신 · %d 실패 · 목록 %d · %.0f초' % (done, fail, len(co), time.time() - t0))

if __name__ == '__main__':
    main()
