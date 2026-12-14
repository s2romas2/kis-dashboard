#!/usr/bin/env python3
# 🚀 체급개선 — 기초체력 관문(자동 스크린)
# 체급개선의 정의: 기존 기술력으로 "더 좋은 기술력"을 만들어 1국면(수요 회복)→2국면(영업레버리지)으로 넘어가는 것.
# 단순히 다른 사업을 하나 붙인 것은 체급개선이 아니다. 그 전제는 기존 기술이 이미 돈을 벌고 있고(현금창출), 쌓아둔 돈이 있어야(현금보유) 한다.
# 이 스크립트는 그 "전제(기초체력)"만 숫자로 거른다. 기술 계보(기존 기술 → 상위 기술)는 숫자로 못 가리므로 upgrade.json의 조사 항목으로 채운다.
# 입력: semipeer.json(fin·finx: DART 연결 3Q 누적 현금흐름·현금·차입) + hege.json(4국면) + upgrade.json(조사 완료 목록)
# 출력: public/data/upgrade_fit.json
import json, datetime

TH = {'opm': 8.0,      # TTM 영업이익률 ≥ 8% — 기존 기술이 돈을 번다
      'cash_eq': 15.0, # 현금성(현금+단기금융+기타금융) ÷ 자기자본 ≥ 15% — 쌓아둔 돈
      'nd_eq': 20.0,   # 순부채 ÷ 자기자본 ≤ 20% (순현금이면 통과)
      'cov': 0.6}      # 영업현금흐름 ÷ 설비투자 ≥ 0.6 (증설 중이면 FCF 적자 허용, 단 현금으로 6할은 대야 함)

def main():
    sp = json.load(open('public/data/semipeer.json', encoding='utf-8'))
    hg = {r['c']: r for r in json.load(open('public/data/hege.json', encoding='utf-8')).get('rows', [])}
    try: up = {x['code']: x for x in json.load(open('public/data/upgrade.json', encoding='utf-8')).get('items', [])}
    except Exception: up = {}
    out = []
    for c, co in sp['co'].items():
        f = sp['fin'].get(c) or {}; x = sp['finx'].get(c) or {}
        if not f.get('rev') or x.get('cfo') is None: continue
        eq = f.get('eq') or 0
        opm = f['op'] / f['rev'] * 100 if f.get('op') is not None and f['rev'] else None
        cash = (x.get('cash') or 0) + (x.get('stfi') or 0) + (x.get('ofa') or 0)
        debt = x.get('debt') or 0
        netcash = cash - debt
        cash_eq = cash / eq * 100 if eq > 0 else None
        nd_eq = -netcash / eq * 100 if eq > 0 else None   # 양수 = 순부채
        cfo, capex = x.get('cfo') or 0, x.get('capex') or 0
        fcf = cfo - capex
        cov = (cfo / capex) if capex > 0 else (9.9 if cfo > 0 else 0)
        two_pos = (f.get('ni') or 0) > 0 and (f.get('ni_prev') or 0) > 0
        chk = {
            'cfo':   {'v': round(cfo), 'ok': cfo > 0, 't': '영업현금흐름 > 0 (3Q 누적, 억)'},
            'opm':   {'v': round(opm, 1) if opm is not None else None, 'ok': opm is not None and opm >= TH['opm'], 't': 'TTM 영업이익률 ≥ %d%%' % TH['opm']},
            'cash':  {'v': round(cash_eq, 1) if cash_eq is not None else None, 'ok': cash_eq is not None and cash_eq >= TH['cash_eq'], 't': '현금성 ÷ 자기자본 ≥ %d%%' % TH['cash_eq'], 'abs': round(cash)},
            'nd':    {'v': round(nd_eq, 1) if nd_eq is not None else None, 'ok': nd_eq is not None and nd_eq <= TH['nd_eq'], 't': '순부채 ÷ 자기자본 ≤ %d%% (음수 = 순현금)' % TH['nd_eq'], 'abs': round(netcash)},
            'cov':   {'v': round(cov, 2), 'ok': cov >= TH['cov'], 't': '영업현금흐름 ÷ 설비투자 ≥ %.1f (FCF %s억)' % (TH['cov'], format(round(fcf), ','))},
            'two':   {'v': [round(f.get('ni_prev') or 0), round(f.get('ni') or 0)], 'ok': two_pos, 't': '순이익 2년 연속 흑자 (전년 TTM → 최근 TTM, 억)'},
        }
        npass = sum(1 for v in chk.values() if v['ok'])
        h = hg.get(c) or {}
        ph = h.get('ph')
        out.append({'code': c, 'name': co.get('n'), 'stage': co.get('stage'), 'top': co.get('top'), 'seg': co.get('seg'),
                    'cap': co.get('cap'), 'fs': f.get('fs'), 'asof': f.get('asof'),
                    'chk': chk, 'npass': npass, 'fit': npass == len(chk),
                    'ph': ph, 'new1': h.get('new1'), 'entry2': h.get('entry2'), 'streak': h.get('streak'), 'hist': h.get('hist'),
                    'rg': h.get('rg'), 'og': h.get('og'),
                    'path12': bool(ph == 1 or h.get('entry2') or (ph == 2 and 1 in (h.get('hist') or [])[-6:-1])),  # 지금 1국면이거나, 2국면 초입이거나, 최근 5분기 안에 1국면을 거쳐 2국면
                    'studied': up.get(c, {}).get('cls')})
    out.sort(key=lambda r: (-int(r['fit']), -int(bool(r['path12'])), -(r['npass']), -(r['cap'] or 0)))
    idx = {'updated': datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).strftime('%Y-%m-%d %H:%M'),
           'th': TH, 'n': len(out), 'n_fit': sum(1 for r in out if r['fit']), 'n_fit12': sum(1 for r in out if r['fit'] and r['path12']),
           'def': {
             'what': '체급개선 = 기존에 가진 기술력으로 더 좋은 기술력(상위 공정·상위 스펙·상위 고객)을 만들어 내는 것. 1국면(매출은 도는데 이익이 못 따라옴)에서 2국면(영업이익 증가율 > 매출 증가율)으로 넘어가면서 회사의 급이 바뀐다.',
             'not': '다른 사업을 하나 더 한다고 체급개선이 아니다. 기존 기술과 계보가 끊긴 신사업(지분 투자·인수·유행 테마 진출)은 "체급"이 아니라 "사업 수"가 늘어난 것.',
             'pre': '전제는 기초체력. 기존 기술이 이미 현금을 만들고 있고(영업현금흐름·이익률), 쌓아둔 현금이 있어야(현금성 자산·순현금) 업그레이드 투자를 남의 돈 없이 버틴다. 이 관문을 못 넘는 회사의 "체급개선"은 증자·전환사채로 이어지기 쉽다.',
             'how': '① 아래 관문 6개를 전부 통과(자동) → ② 지금 1국면이거나 2국면 초입이거나, 최근 5분기 안에 1국면을 거쳐 2국면(자동) → ③ 기술 계보 확인(조사): 새 매출이 기존 공정·장비·소재의 상위 버전인가, 같은 고객이 더 비싼 품목을 사기 시작했나, 판가·마진이 기존 제품보다 높은가 → ④ 숫자 확인(b 등급): 신규 품목 매출이 연매출의 10% 이상 또는 같은 고객 반복 발주',
             'signals': ['같은 고객이 상위 제품(FC-BGA·HBM용·2nm용 등)을 사기 시작', '신규 품목의 판가·마진이 기존 평균보다 높음', '증설 투자를 영업현금흐름으로 감당(증자 없음)', '수주잔고가 매출보다 먼저 늘어남', '영업이익 증가율이 매출 증가율을 추월(2국면 진입)'],
             'traps': ['신사업 "진출" 공시만 있고 매출·수주 없음', '기존 사업이 적자인데 신사업으로 설명', '증자·CB로 투자 재원 조달', '테마(로봇·우주·AI)만 바뀌고 기술은 그대로', '이익 급증이 일회성(기저효과·환율·일회 수주)']
           },
           'note': '재무는 DART 연결(없으면 별도) 3Q26 기준 TTM·누적. 현금성 = 현금+단기금융상품+기타금융자산, 차입 = 단기+유동성장기+장기+사채+리스. 국면은 hege.json(투자의 定石 4국면). "통과"는 전제 조건 충족이지 체급개선 판정이 아니다 — 기술 계보는 upgrade.json 조사 항목으로 확인.',
           'rows': out}
    json.dump(idx, open('public/data/upgrade_fit.json', 'w', encoding='utf-8'), ensure_ascii=False)
    print('총 %d · 관문 통과 %d · 그중 1→2국면 경로 %d' % (idx['n'], idx['n_fit'], idx['n_fit12']))
    for r in out[:25]:
        print('%s %-10s 통과%d/6 %s ph=%s hist=%s %s' % (r['code'], r['name'], r['npass'], '✅' if r['fit'] else '  ', r['ph'], r['hist'], '🔁1→2' if r['path12'] else ''))

if __name__ == '__main__':
    main()
