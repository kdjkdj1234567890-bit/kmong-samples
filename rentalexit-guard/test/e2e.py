"""RentalExit Guard 실제 브라우저 E2E — Playwright(Chromium)
로컬 http 서버(또는 라이브 주소)에서 페이지를 열고 콘솔 에러 0, 1920px 가로 스크롤 0,
프리셋 3종(적정·주의·과다청구 의심) 전환, 옵션 탭(유지·해지+자가구매·해지+신규렌탈) 전환,
KPI·SVG 비용 구성/옵션 비교 차트·위약금 정산표·옵션 비교표·진단,
입력 편집(청구 위약금 대조 경계, 산정 방식·상한·환급·미납·철거비·잔존가치·할인율·기간·품목),
localStorage 저장/불러오기/삭제·새로고침 유지, CSV 내려받기, 요약 복사,
인쇄 CSS·PDF 1장, 390px 모바일 반응형(가로 스크롤 0·터치 44px·글자 16px)을 검증한다
사용: python3 test/e2e.py
      REG_BASE=https://... python3 test/e2e.py   (라이브 주소 대상, 로컬 서버 기동 생략)
"""
import os, sys, re, time, subprocess, urllib.request
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("REG_E2E_PORT", "8848"))
BASE = os.environ.get("REG_BASE", "http://127.0.0.1:%d" % PORT)
SHOT = os.environ.get("REG_SHOT_DIR", os.path.join(ROOT, "screenshots"))
os.makedirs(SHOT, exist_ok=True)
_sp = urlsplit(BASE)
ORIGIN = _sp.scheme + "://" + _sp.netloc
SLOT_KEY = "rentalexit-guard.slots.v1"
checks = []


def ok(name, cond, detail=""):
    checks.append({"check": name, "pass": bool(cond), "detail": str(detail)})
    print(("PASS " if cond else "FAIL ") + name + ((" — " + str(detail)) if detail else ""))
    if not cond:
        raise AssertionError(name + " " + str(detail))


def num(text):
    t = str(text).strip().replace(",", "").replace(" ", "").replace("\n", "").replace("원", "").replace("%", "")
    neg = t.startswith("−") or t.startswith("-")
    digits = "".join(c for c in t if c.isdigit() or c == ".")
    try:
        v = float(digits) if digits else 0.0
    except ValueError:
        v = 0.0
    return -v if neg else v


def val(page, sel):
    return num(page.inner_text(sel))


def wait_server():
    for _ in range(80):
        try:
            urllib.request.urlopen(BASE + "/", timeout=1).read()
            return True
        except Exception:
            time.sleep(0.1)
    return False


def http_status(url):
    try:
        return urllib.request.urlopen(url, timeout=15).status
    except Exception:
        return 0


def pdf_pages(path):
    try:
        from pypdf import PdfReader
        return len(PdfReader(path).pages)
    except Exception:
        data = open(path, "rb").read()
        return len(re.findall(rb"/Type\s*/Page[^s]", data))


srv = None
if not os.environ.get("REG_BASE"):
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT)], cwd=ROOT,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    ok("로컬 서버 기동", wait_server(), BASE)

try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1920, "height": 1300}, device_scale_factor=1,
                                  accept_downloads=True)
        ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=ORIGIN)
        page = ctx.new_page()
        errors = []
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(str(e)))

        page.goto(BASE + "/", wait_until="load")
        page.wait_for_selector("#vbadgeText")
        page.wait_for_timeout(300)

        # 0. HTTP 200 · 1920px 가로 스크롤 없음 · 화면 기본 상태
        ok("HTTP 200 인덱스", http_status(BASE + "/") == 200, http_status(BASE + "/"))
        ok("HTTP 200 엔진", http_status(BASE + "/engine.js") == 200, http_status(BASE + "/engine.js"))
        ok("데스크톱 1920px 가로 스크롤 없음",
           page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           page.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        ok("화면에서 print-head 숨김", page.eval_on_selector(".print-head", "e => getComputedStyle(e).display") == "none")
        ok("화면에서 print-legal 숨김", page.eval_on_selector(".print-legal", "e => getComputedStyle(e).display") == "none")
        ok("브랜드 링크 허브(../)", page.eval_on_selector(".brand", "e => e.getAttribute('href')") == "../")
        ok("CTA 허브 링크(../)", page.eval_on_selector(".cta-bar a.ghost", "e => e.getAttribute('href')") == "../")
        ok("CTA 크몽 의뢰 링크", "kmong.com/gig/893254" in page.eval_on_selector(".cta-bar a.main", "e => e.getAttribute('href')"),
           page.eval_on_selector(".cta-bar a.main", "e => e.getAttribute('href')"))
        ok("CTA 39종 문구", "39종" in page.inner_text(".cta-bar") and "39종" in page.inner_text(".cta-bar a.ghost"), page.inner_text(".cta-bar"))
        ok("lang=ko", page.evaluate("document.documentElement.lang") == "ko")
        ok("title", "RentalExit Guard" in page.title(), page.title())
        ok("meta description", "위약금" in page.eval_on_selector("meta[name=description]", "e => e.content"))
        ok("robots noindex", page.eval_on_selector("meta[name=robots]", "e => e.content") == "noindex")
        ok("engine 전역 REG 로드", page.evaluate("typeof window.REG === 'object' && typeof REG.compute === 'function'"))

        # 1. 초기 상태 — 프리셋 1 정수기 5년 약정 (적정) · 해지+자가구매
        ok("초기 판정 적정", page.inner_text("#vbadgeText").strip() == "적정", page.inner_text("#vbadgeText"))
        ok("초기 verdict 클래스 ok", page.eval_on_selector("#verdict", "e => e.className").strip() == "verdict ok", page.eval_on_selector("#verdict", "e => e.className"))
        ok("초기 판정 제목", page.inner_text("#vtitle").strip() == "해지+자가구매 유리 · 117,600원 절감 (9.8%)", page.inner_text("#vtitle"))
        ok("초기 판정 부제", page.inner_text("#vsub").strip() == "유지 1,197,000원 vs 해지+자가구매 1,079,400원 · 청구 위약금 239,400원 (기준값) · 잔여 30개월", page.inner_text("#vsub"))
        ok("초기 vstat 청구 위약금 239,400", val(page, "#v-penalty") == 239400, page.inner_text("#v-penalty"))
        ok("초기 vstat 해지 총비용 269,400", val(page, "#v-exit") == 269400, page.inner_text("#v-exit"))
        ok("초기 vstat 절감 +117,600", val(page, "#v-saving") == 117600 and page.inner_text("#v-saving").strip().startswith("+"), page.inner_text("#v-saving"))
        ok("초기 사유 칩 4개", page.eval_on_selector_all("#vReasons .reason", "e => e.length") == 4)
        ok("초기 사유 칩 전부 ok", page.eval_on_selector_all("#vReasons .reason", "els => els.every(e => e.className.indexOf('ok') >= 0)"))
        ok("초기 사유 칩 문구", "청구 위약금 미입력 — 계약서 산식 기준 239,400원으로 계산" in page.inner_text("#vReasons")
           and "위약금 상한 적용 — 기준 300,000원 → 상한 239,400원" in page.inner_text("#vReasons")
           and "해지+자가구매 1,079,400원 — 유지 1,197,000원 대비 117,600원 (9.8%) 절감" in page.inner_text("#vReasons")
           and "잔여 30개월 ≥ 손익분기 26개월 — 해지 유리" in page.inner_text("#vReasons"), page.inner_text("#vReasons")[:240])
        ok("초기 hero 판정 적정", page.inner_text("#h-level").strip() == "적정", page.inner_text("#h-level"))
        ok("초기 hero 청구 위약금", "239,400" in page.inner_text("#h-penalty"), page.inner_text("#h-penalty"))
        ok("초기 hero 절감 +117,600", "+117,600" in page.inner_text("#h-saving"), page.inner_text("#h-saving"))
        ok("초기 hero 손익분기 위약금 357,000", "357,000" in page.inner_text("#h-be"), page.inner_text("#h-be"))
        ok("프리셋 3종", page.eval_on_selector_all("#presets .pill", "e => e.length") == 3)
        ok("프리셋 라벨", "정수기 5년 약정 (적정)" in page.inner_text("#presets") and "비데 3년 약정 (주의)" in page.inner_text("#presets")
           and "매트리스 5년 약정 (과다청구 의심)" in page.inner_text("#presets"), page.inner_text("#presets")[:120])
        ok("현재 프리셋 표시", page.eval_on_selector("#presets .pill.on", "e => e.getAttribute('data-preset')") == "water-purifier-ok")
        ok("프리셋 안내 문구", "정수기 5년 약정 (적정)" in page.inner_text("#presetNote") and "239,400원" in page.inner_text("#presetNote"), page.inner_text("#presetNote")[:120])
        ok("초기 입력 조건 (계약)", page.eval_on_selector("#in-contractName", "e => e.value") == "정수기 5년 약정"
           and page.eval_on_selector("#in-product", "e => e.value") == "water"
           and page.eval_on_selector("#in-penaltyMode", "e => e.value") == "discountReturn"
           and page.eval_on_selector("#in-termMonths", "e => e.value") == "60"
           and page.eval_on_selector("#in-usedMonths", "e => e.value") == "30"
           and page.eval_on_selector("#in-monthlyFee", "e => e.value") == "39900"
           and page.eval_on_selector("#in-regularFee", "e => e.value") == "49900")
        ok("초기 입력 조건 (비용·위약금)", page.eval_on_selector("#in-signupFee", "e => e.value") == "100000"
           and page.eval_on_selector("#in-removeFee", "e => e.value") == "30000"
           and page.eval_on_selector("#in-unpaidFee", "e => e.value") == "0"
           and page.eval_on_selector("#in-refundAmount", "e => e.value") == "0"
           and page.eval_on_selector("#in-penaltyRate", "e => e.value") == "100"
           and page.eval_on_selector("#in-fixedPenalty", "e => e.value") == "0"
           and page.eval_on_selector("#in-capPct", "e => e.value") == "10"
           and page.eval_on_selector("#in-quotedPenalty", "e => e.value") == "0"
           and page.eval_on_selector("#in-discountAnnual", "e => e.value") == "0")
        ok("초기 입력 조건 (자가구매·신규)", page.eval_on_selector("#in-buyoutPrice", "e => e.value") == "450000"
           and page.eval_on_selector("#in-buyoutMonthly", "e => e.value") == "12000"
           and page.eval_on_selector("#in-buyoutResidual", "e => e.value") == "0"
           and page.eval_on_selector("#in-newMonthly", "e => e.value") == "42000"
           and page.eval_on_selector("#in-newSignupFee", "e => e.value") == "100000")
        ok("품목 셀렉트 6개", page.eval_on_selector_all("#in-product option", "e => e.length") == 6)
        ok("위약금 방식 셀렉트 4개", page.eval_on_selector_all("#in-penaltyMode option", "e => e.length") == 4)
        ok("초기 termDerived", page.inner_text("#termDerived").strip() == "약정 60개월 중 30개월 사용 → 잔여 30개월 · 월 할인액 10,000원", page.inner_text("#termDerived"))
        ok("초기 remainQuick 1,197,000원", page.inner_text("#remainQuick").strip() == "1,197,000원", page.inner_text("#remainQuick"))
        ok("초기 penDerived", page.inner_text("#penDerived").strip() == "기준 위약금 239,400원 — 할인반환금 300,000원 → 상한 239,400원 적용", page.inner_text("#penDerived"))
        ok("초기 penQuick 239,400원", page.inner_text("#penQuick").strip() == "239,400원", page.inner_text("#penQuick"))
        ok("초기 exitDerived", page.inner_text("#exitDerived").strip() == "해지 총비용 269,400원 = 위약금 239,400 + 철거·수거 30,000 + 미납 0 − 환급 0", page.inner_text("#exitDerived"))
        ok("초기 exitQuick 269,400원", page.inner_text("#exitQuick").strip() == "269,400원", page.inner_text("#exitQuick"))
        ok("초기 optDerived", page.inner_text("#optDerived").strip() == "자가구매 1,079,400원 (기기 450,000 + 월 유지비 12,000×30개월 360,000) · 신규렌탈 1,629,400원", page.inner_text("#optDerived"))
        ok("초기 optQuick", page.inner_text("#optQuick").strip() == "해지+자가구매 1,079,400원", page.inner_text("#optQuick"))

        ok("초기 KPI 남은 약정 30", val(page, "#k-remain") == 30 and page.inner_text("#k-remain-s").strip() == "약정 60개월 중 30개월 사용", page.inner_text("#k-remain"))
        ok("초기 KPI 남은 약정액 1,197,000", val(page, "#k-remaincost") == 1197000 and page.inner_text("#k-remaincost-s").strip() == "월 39,900원 × 30개월", page.inner_text("#k-remaincost"))
        ok("초기 KPI 기준 위약금 239,400", val(page, "#k-refpenalty") == 239400 and page.inner_text("#k-refpenalty-s").strip() == "할인반환금 · 상한 239,400원 적용", page.inner_text("#k-refpenalty"))
        ok("초기 KPI 청구 위약금 239,400", val(page, "#k-quoted") == 239400 and page.inner_text("#k-quoted-s").strip() == "청구 미입력 — 기준값 사용", page.inner_text("#k-quoted"))
        ok("초기 KPI 해지 총비용 269,400", val(page, "#k-exitcost") == 269400 and page.inner_text("#k-exitcost-s").strip() == "위약금 239,400 + 철거 30,000 − 환급 0", page.inner_text("#k-exitcost"))
        ok("초기 KPI 선택 옵션 총비용 1,079,400", val(page, "#k-totalcost") == 1079400 and page.inner_text("#k-totalcost-s").strip() == "해지 + 자가구매 · 유지 대비 -117,600원", page.inner_text("#k-totalcost"))
        ok("초기 KPI 유지 대비 절감액 +117,600", val(page, "#k-saving") == 117600 and page.inner_text("#k-saving-s").strip() == "유지 1,197,000원 대비 9.8% 절감", page.inner_text("#k-saving"))
        ok("초기 KPI 손익분기 위약금 357,000", val(page, "#k-be") == 357000 and page.inner_text("#k-be-s").strip() == "이 위약금 이하이면 자가구매 유리", page.inner_text("#k-be"))
        ok("초기 KPI 강조 클래스", "hl" in page.eval_on_selector("#kpi-totalcost", "e => e.className")
           and "hl" in page.eval_on_selector("#kpi-saving", "e => e.className")
           and "warn" in page.eval_on_selector("#kpi-refpenalty", "e => e.className"), page.eval_on_selector("#kpi-totalcost", "e => e.className"))

        ok("초기 요약 약정", page.inner_text("#b-spec").strip() == "60개월 중 30개월 · 잔여 30개월", page.inner_text("#b-spec"))
        ok("초기 요약 기준 위약금", page.inner_text("#b-penalty").strip() == "239,400원 · 할인반환금 · 상한 적용", page.inner_text("#b-penalty"))
        ok("초기 요약 청구 대조", page.inner_text("#b-quote").strip() == "239,400원 · 기준값", page.inner_text("#b-quote"))
        ok("초기 요약 해지 총비용", page.inner_text("#b-exit").strip() == "269,400원 (위약금 239,400 + 철거 30,000 − 환급 0)", page.inner_text("#b-exit"))
        ok("초기 요약 최저 옵션", page.inner_text("#b-best").strip() == "해지+자가구매 1,079,400원", page.inner_text("#b-best"))
        ok("초기 요약 손익분기", page.inner_text("#b-be").strip() == "357,000원 · 잔여 26개월", page.inner_text("#b-be"))
        ok("초기 요약 노트", "정수기 5년 약정" in page.inner_text("#b-note") and "총 약정금액 2,394,000원" in page.inner_text("#b-note")
           and "남은 약정액 1,197,000원" in page.inner_text("#b-note"), page.inner_text("#b-note")[:160])
        ok("초기 요약 산식", "기준 위약금 = 할인반환금 300,000원 → 상한 239,400원 적용 239,400원" in page.inner_text("#b-rule")
           and "해지 총비용 = 위약금 239,400 + 철거 30,000 + 미납 0 − 환급 0 = 269,400원" in page.inner_text("#b-rule")
           and "357,000원" in page.inner_text("#b-rule"), page.inner_text("#b-rule")[:200])

        # 옵션 탭
        ok("옵션 탭 3개", page.eval_on_selector_all("#optionTabs .pill", "e => e.length") == 3)
        ok("초기 옵션 탭 buy on", page.eval_on_selector("#optionTabs .pill.on", "e => e.getAttribute('data-option')") == "buy")
        ok("옵션 탭 문구", "유지 (계속 렌탈)" in page.inner_text("#optionTabs") and "총 1,197,000원" in page.inner_text("#optionTabs")
           and "해지 + 자가구매" in page.inner_text("#optionTabs") and "총 1,079,400원 · -117,600원" in page.inner_text("#optionTabs")
           and "해지 + 신규렌탈" in page.inner_text("#optionTabs") and "총 1,629,400원 · +432,400원" in page.inner_text("#optionTabs"),
           page.inner_text("#optionTabs").replace("\n", " "))

        # SVG 차트 1 — 선택 옵션 총비용 구성
        ok("비용 차트 세그먼트 4개", page.eval_on_selector_all("#costChart rect.cost-seg", "e => e.length") == 4,
           page.eval_on_selector_all("#costChart rect.cost-seg", "e => e.length"))
        ok("비용 차트 세그먼트 순서", page.eval_on_selector_all("#costChart rect.cost-seg", "els => els.map(e => e.getAttribute('data-seg')).join(',')") == "penalty,remove,device,upkeep",
           page.eval_on_selector_all("#costChart rect.cost-seg", "els => els.map(e => e.getAttribute('data-seg')).join(',')"))
        _w = page.eval_on_selector_all("#costChart rect.cost-seg", "els => els.map(e => parseFloat(e.getAttribute('width')))")
        ok("비용 차트 막대 폭 = 총비용/유지 비율", abs(sum(_w) - 1079400 / 1197000 * 1000) < 1.0, _w)
        ok("비용 차트 위약금 폭", abs(_w[0] - 239400 / 1197000 * 1000) < 0.5, _w[0])
        ok("비용 차트 타이틀", "해지 + 자가구매 — 총 1,079,400원 · 유지 대비 -117,600원" in page.inner_text("#costChart"), page.inner_text("#costChart")[:120])
        ok("비용 차트 유지 기준선 문구", "유지 1,197,000원" in page.inner_text("#costChart"), page.inner_text("#costChart")[-80:])
        ok("비용 차트 범례 4개", page.eval_on_selector_all("#costLegend .lg", "e => e.length") == 4)
        _lg = page.inner_text("#costLegend")
        ok("비용 차트 범례 문구", "위약금" in _lg and "239,400원 · 22.2%" in _lg and "철거·수거비" in _lg and "30,000원 · 2.8%" in _lg
           and "기기 구매" in _lg and "450,000원 · 41.7%" in _lg and "월 유지비" in _lg and "360,000원 · 33.4%" in _lg, _lg.replace("\n", " "))
        ok("비용 차트 세그먼트 title", "위약금 239,400원 · 총비용의 22.2%" in page.eval_on_selector("#costChart rect.cost-seg[data-seg=penalty]", "e => e.querySelector('title').textContent"),
           page.eval_on_selector("#costChart rect.cost-seg[data-seg=penalty]", "e => e.querySelector('title').textContent"))

        # SVG 차트 2 — 옵션 3종 비교
        ok("옵션 차트 막대 3개", page.eval_on_selector_all("#optionChart rect.ch-bar", "e => e.length") == 3)
        ok("옵션 차트 data-total", page.eval_on_selector_all("#optionChart rect.ch-bar", "els => els.map(e => e.getAttribute('data-option') + ':' + e.getAttribute('data-total')).join(',')") == "keep:1197000,buy:1079400,renew:1629400",
           page.eval_on_selector_all("#optionChart rect.ch-bar", "els => els.map(e => e.getAttribute('data-option') + ':' + e.getAttribute('data-total')).join(',')"))
        ok("옵션 차트 최대폭 600 (신규렌탈)", float(page.eval_on_selector("#optionChart rect.ch-bar[data-option=renew]", "e => e.getAttribute('width')")) == 600)
        ok("옵션 차트 최저 ★ 표시", "해지 + 자가구매 ★" in page.inner_text("#optionChart") and "유지 (계속 렌탈) ★" not in page.inner_text("#optionChart"), page.inner_text("#optionChart")[:120])
        ok("옵션 차트 선택 ● 표시", "해지 + 자가구매 ★ ●" in page.inner_text("#optionChart"), page.inner_text("#optionChart")[:120])
        ok("옵션 차트 금액 문구", "1,197,000원" in page.inner_text("#optionChart") and "1,079,400원 ★최저" in page.inner_text("#optionChart")
           and "1,629,400원" in page.inner_text("#optionChart"), page.inner_text("#optionChart")[:200])
        ok("옵션 차트 손익분기 문구", "손익분기 위약금 357,000원" in page.inner_text("#optionChart") and "손익분기 위약금 -193,000원" in page.inner_text("#optionChart"))
        ok("차트 안내 문구", "해지 + 자가구매 총비용 1,079,400원" in page.inner_text("#chartNote") and "유지 비용 1,197,000원" in page.inner_text("#chartNote")
           and "최저 옵션(★)" in page.inner_text("#chartNote"), page.inner_text("#chartNote")[:160])

        # 위약금 · 해지 정산표
        ok("정산표 행 14개", page.eval_on_selector_all("#penTableBody tr.res-row", "e => e.length") == 14,
           page.eval_on_selector_all("#penTableBody tr.res-row", "e => e.length"))
        ok("정산표 총 약정금액", val(page, "#t-totalContract") == 2394000 and "월 렌탈료 39,900원 × 약정 60개월" in page.inner_text("#penTableBody tr[data-row=totalContract]"))
        ok("정산표 남은 약정액", val(page, "#t-remainContract") == 1197000)
        ok("정산표 누적 납부액", val(page, "#t-paidToDate") == 1197000 and "초기 등록비 100,000원 별도" in page.inner_text("#penTableBody tr[data-row=paidToDate]"))
        ok("정산표 월 할인액", val(page, "#t-discountMonthly") == 10000)
        ok("정산표 기준 위약금 산식", val(page, "#t-penaltyRaw") == 300000 and "월 할인액 × 사용 30개월 × 반환율 100%" in page.inner_text("#penTableBody tr[data-row=penaltyRaw]"))
        ok("정산표 위약금 상한", val(page, "#t-capAmount") == 239400 and "총 약정금액의 10%" in page.inner_text("#penTableBody tr[data-row=capAmount]"))
        ok("정산표 기준 위약금 상한 적용", val(page, "#t-penalty") == 239400 and "상한 적용 — 산식 300,000원 → 239,400원" in page.inner_text("#penTableBody tr[data-row=penalty]"))
        ok("정산표 청구 위약금", val(page, "#t-quoted") == 239400 and "미입력 — 기준 위약금을 그대로 사용" in page.inner_text("#penTableBody tr[data-row=quoted]"))
        ok("정산표 차액 0", page.inner_text("#t-excess").strip() == "0")
        ok("정산표 철거·수거비", val(page, "#t-removeFee") == 30000)
        ok("정산표 미납·환급 0", val(page, "#t-unpaidFee") == 0 and page.inner_text("#t-refundAmount").strip() == "0")
        ok("정산표 해지 총비용", val(page, "#t-exitCost") == 269400 and "위약금 + 철거·수거 + 미납 − 환급" in page.inner_text("#penTableBody tr[data-row=exitCost]"))
        ok("정산표 부담률", page.inner_text("#t-burden").strip() == "10.0%" and "남은 약정액 대비 20.0%" in page.inner_text("#penTableBody tr[data-row=burden]"))
        ok("정산표 안내", "할인반환금 산식 300,000원 → 상한 239,400원 적용 239,400원" in page.inner_text("#penNote")
           and "위약금은 총 약정금액의 10.0%" in page.inner_text("#penNote") and "해지 총비용 269,400원" in page.inner_text("#penNote"), page.inner_text("#penNote"))

        # 옵션별 총비용 비교표
        ok("옵션표 행 3개", page.eval_on_selector_all("#optTableBody tr.optrow", "e => e.length") == 3)
        ok("옵션표 활성 행 buy", "activeopt" in page.eval_on_selector("#optTableBody tr.optrow:nth-child(2)", "e => e.className"))
        r_o1 = page.inner_text("#optTableBody tr.optrow:nth-child(1)")
        ok("옵션표 유지 행", "유지 (계속 렌탈)" in r_o1 and "1,197,000" in r_o1 and "39,900" in r_o1 and "차선" in r_o1, r_o1.replace("\n", " "))
        r_o2 = page.inner_text("#optTableBody tr.optrow:nth-child(2)")
        ok("옵션표 자가구매 행", "해지 + 자가구매" in r_o2 and "선택" in r_o2 and "1,079,400" in r_o2 and "-117,600" in r_o2 and "35,980" in r_o2 and "357,000" in r_o2 and "최저 비용" in r_o2, r_o2.replace("\n", " "))
        r_o3 = page.inner_text("#optTableBody tr.optrow:nth-child(3)")
        ok("옵션표 신규렌탈 행", "해지 + 신규렌탈" in r_o3 and "1,629,400" in r_o3 and "+432,400" in r_o3 and "54,313" in r_o3 and "-193,000" in r_o3 and "차선" in r_o3, r_o3.replace("\n", " "))
        ok("옵션표 안내", "남은 30개월 기준" in page.inner_text("#optNote") and "손익분기 위약금(자가구매) 357,000원 이하이면 해지+자가구매 유리" in page.inner_text("#optNote")
           and "손익분기 잔여 26개월" in page.inner_text("#optNote") and "할인율 0%(단순 합계)" in page.inner_text("#optNote"), page.inner_text("#optNote")[:200])

        # 진단
        ok("초기 진단 10건", page.eval_on_selector_all("#finds li", "e => e.length") == 10, page.eval_on_selector_all("#finds li", "e => e.length"))
        finds1 = page.inner_text("#finds")
        ok("초기 진단 고지 미입력", "회사 고지 위약금이 비어 있어 계약서 산식 기준 239,400원으로 계산했습니다" in finds1, finds1[:200])
        ok("초기 진단 상한 적용", "기준 위약금 300,000원이 상한 239,400원에서 잘렸습니다 (총 약정금액의 10%)" in finds1)
        ok("초기 진단 할인반환금", "월 할인액 10,000원 × 사용 30개월 × 반환율 100% = 300,000원" in finds1)
        ok("초기 진단 부담률", "총 약정금액 2,394,000원의 10.0% · 남은 약정액 1,197,000원의 20.0%" in finds1)
        ok("초기 진단 해지 총비용", "해지 총비용 269,400원 = 위약금 239,400 + 철거·수거 30,000 + 미납 0" in finds1)
        ok("초기 진단 절감", "최저 비용은 해지+자가구매 1,079,400원 — 유지 1,197,000원보다 117,600원 (9.8%) 저렴합니다" in finds1)
        ok("초기 진단 손익분기 잔여", "손익분기 잔여 개월 26개월 — 잔여 30개월이면 해지가 유리합니다" in finds1)
        ok("초기 진단 손익분기 위약금", "손익분기 위약금(자가구매) 357,000원" in finds1 and "손익분기 위약금(신규렌탈) -193,000원" in finds1)
        ok("초기 진단 인쇄 안내", "상위 6건" in page.inner_text("#printMore") and "나머지 4건" in page.inner_text("#printMore"), page.inner_text("#printMore"))
        ok("초기 저장 슬롯 비어 있음", "저장한 계약이 없습니다" in page.inner_text("#slotList"))
        page.screenshot(path=os.path.join(SHOT, "01-preset1-ok.png"), full_page=True)

        # 2. 프리셋 2 — 비데 3년 약정 (주의)
        page.click("#presets .pill[data-preset=bidet-warn]")
        page.wait_for_timeout(300)
        ok("P2 판정 주의", page.inner_text("#vbadgeText").strip() == "주의", page.inner_text("#vbadgeText"))
        ok("P2 verdict 클래스 warn", "warn" in page.eval_on_selector("#verdict", "e => e.className"))
        ok("P2 판정 제목", page.inner_text("#vtitle").strip() == "청구 위약금 84,800원 · 기준보다 +4,800원 (+6.0%) 높음", page.inner_text("#vtitle"))
        ok("P2 판정 부제", page.inner_text("#vsub").strip() == "계약서 산식 기준 위약금 80,000원 (할인반환금) — 내역을 확인하세요 · 최저 비용 해지+자가구매 494,800원", page.inner_text("#vsub"))
        ok("P2 vstat", val(page, "#v-penalty") == 84800 and val(page, "#v-exit") == 114800 and val(page, "#v-saving") == 103200, page.inner_text("#v-saving"))
        ok("P2 hero", page.inner_text("#h-level").strip() == "주의" and "84,800" in page.inner_text("#h-penalty") and "+103,200" in page.inner_text("#h-saving") and "188,000" in page.inner_text("#h-be"), page.inner_text("#h-be"))
        ok("P2 사유 칩 3개", page.eval_on_selector_all("#vReasons .reason", "e => e.length") == 3)
        ok("P2 사유 칩 warn", "warn" in page.eval_on_selector("#vReasons .reason", "e => e.className")
           and "청구 위약금 84,800원 — 기준보다 +4,800원 (+6.0%) 높음" in page.inner_text("#vReasons")
           and "해지+자가구매 494,800원 — 유지 598,000원 대비 103,200원 (17.3%) 절감" in page.inner_text("#vReasons")
           and "잔여 20개월 ≥ 손익분기 17개월 — 해지 유리" in page.inner_text("#vReasons"), page.inner_text("#vReasons")[:200])
        ok("P2 입력 조건", page.eval_on_selector("#in-contractName", "e => e.value") == "비데 3년 약정"
           and page.eval_on_selector("#in-product", "e => e.value") == "bidet"
           and page.eval_on_selector("#in-termMonths", "e => e.value") == "36"
           and page.eval_on_selector("#in-usedMonths", "e => e.value") == "16"
           and page.eval_on_selector("#in-monthlyFee", "e => e.value") == "29900"
           and page.eval_on_selector("#in-regularFee", "e => e.value") == "34900"
           and page.eval_on_selector("#in-removeFee", "e => e.value") == "30000"
           and page.eval_on_selector("#in-quotedPenalty", "e => e.value") == "84800"
           and page.eval_on_selector("#in-buyoutPrice", "e => e.value") == "300000"
           and page.eval_on_selector("#in-buyoutMonthly", "e => e.value") == "4000"
           and page.eval_on_selector("#in-newMonthly", "e => e.value") == "32000"
           and page.eval_on_selector("#in-newSignupFee", "e => e.value") == "80000")
        ok("P2 derived", page.inner_text("#penDerived").strip() == "기준 위약금 80,000원 — 할인반환금 80,000원 (상한 107,640원 이내)"
           and page.inner_text("#penQuick").strip() == "84,800원"
           and page.inner_text("#exitDerived").strip() == "해지 총비용 114,800원 = 위약금 84,800 + 철거·수거 30,000 + 미납 0 − 환급 0"
           and page.inner_text("#optDerived").strip() == "자가구매 494,800원 (기기 300,000 + 월 유지비 4,000×20개월 80,000) · 신규렌탈 834,800원", page.inner_text("#optDerived"))
        ok("P2 KPI", val(page, "#k-remain") == 20 and val(page, "#k-remaincost") == 598000 and val(page, "#k-refpenalty") == 80000
           and val(page, "#k-quoted") == 84800 and val(page, "#k-exitcost") == 114800 and val(page, "#k-totalcost") == 494800
           and val(page, "#k-saving") == 103200 and val(page, "#k-be") == 188000,
           page.inner_text("#k-totalcost") + " / " + page.inner_text("#k-be"))
        ok("P2 KPI 설명", page.inner_text("#k-quoted-s").strip() == "기준 대비 +4,800원 (6.0%)" and page.inner_text("#k-refpenalty-s").strip() == "할인반환금 · 상한 107,640원"
           and page.inner_text("#k-saving-s").strip() == "유지 598,000원 대비 17.3% 절감", page.inner_text("#k-quoted-s"))
        ok("P2 KPI warn 클래스", "warn" in page.eval_on_selector("#kpi-quoted", "e => e.className") and "warn" in page.eval_on_selector("#kpi-totalcost", "e => e.className"))
        ok("P2 요약", page.inner_text("#b-spec").strip() == "36개월 중 16개월 · 잔여 20개월"
           and page.inner_text("#b-penalty").strip() == "80,000원 · 할인반환금"
           and page.inner_text("#b-quote").strip() == "84,800원 · 기준 대비 +4,800원 (6.0%)"
           and page.inner_text("#b-best").strip() == "해지+자가구매 494,800원"
           and page.inner_text("#b-be").strip() == "188,000원 · 잔여 17개월", page.inner_text("#b-be"))
        ok("P2 정산표 차액 +4,800", page.inner_text("#t-excess").strip() == "+4,800" and val(page, "#t-quoted") == 84800 and val(page, "#t-penalty") == 80000)
        ok("P2 옵션표", "598,000" in page.inner_text("#optTableBody tr.optrow:nth-child(1)") and "494,800" in page.inner_text("#optTableBody tr.optrow:nth-child(2)")
           and "834,800" in page.inner_text("#optTableBody tr.optrow:nth-child(3)") and "17개월" in page.inner_text("#optNote"))
        ok("P2 비용 차트 위약금 폭", abs(float(page.eval_on_selector("#costChart rect.cost-seg[data-seg=penalty]", "e => e.getAttribute('width')")) - 84800 / 598000 * 1000) < 0.5,
           page.eval_on_selector("#costChart rect.cost-seg[data-seg=penalty]", "e => e.getAttribute('width')"))
        finds2 = page.inner_text("#finds")
        ok("P2 진단 첫 항목 warn", "warn" in page.eval_on_selector("#finds li", "e => e.className"), page.eval_on_selector("#finds li", "e => e.className"))
        ok("P2 진단 청구 초과", "청구 위약금 84,800원이 기준 80,000원보다 4,800원 (6.0%) 높습니다" in finds2, finds2[:200])
        ok("P2 진단 상한 초과 없음", "초과했습니다" not in finds2)
        ok("P2 인쇄 안내 3건", "나머지 3건" in page.inner_text("#printMore"), page.inner_text("#printMore"))
        page.screenshot(path=os.path.join(SHOT, "02-preset2-warn.png"), full_page=True)

        # 3. 프리셋 3 — 매트리스 5년 약정 (과다청구 의심)
        page.click("#presets .pill[data-preset=mattress-over]")
        page.wait_for_timeout(300)
        ok("P3 판정 과다청구 의심", page.inner_text("#vbadgeText").strip() == "과다청구 의심", page.inner_text("#vbadgeText"))
        ok("P3 verdict 클래스 bad", "bad" in page.eval_on_selector("#verdict", "e => e.className"))
        ok("P3 판정 제목", page.inner_text("#vtitle").strip() == "청구 위약금 250,000원 · 기준 대비 +180,000원 (+257.1%)", page.inner_text("#vtitle"))
        ok("P3 판정 부제", page.inner_text("#vsub").strip() == "계약서 산식 기준 위약금 70,000원 (할인반환금) — 청구 내역을 다시 확인하세요 · 최저 비용 해지+자가구매 1,290,000원", page.inner_text("#vsub"))
        ok("P3 vstat", val(page, "#v-penalty") == 250000 and val(page, "#v-exit") == 300000 and val(page, "#v-saving") == 1837000, page.inner_text("#v-saving"))
        ok("P3 hero", page.inner_text("#h-level").strip() == "과다청구 의심" and "250,000" in page.inner_text("#h-penalty") and "+1,837,000" in page.inner_text("#h-saving") and "2,087,000" in page.inner_text("#h-be"))
        ok("P3 사유 칩 3개", page.eval_on_selector_all("#vReasons .reason", "e => e.length") == 3)
        ok("P3 사유 칩 bad", "bad" in page.eval_on_selector("#vReasons .reason", "e => e.className")
           and "청구 위약금 250,000원 — 기준 70,000원보다 +180,000원 (+257.1%) 높음" in page.inner_text("#vReasons")
           and "해지+자가구매 1,290,000원 — 유지 3,127,000원 대비 1,837,000원 (58.7%) 절감" in page.inner_text("#vReasons")
           and "잔여 53개월 ≥ 손익분기 22개월 — 해지 유리" in page.inner_text("#vReasons"), page.inner_text("#vReasons")[:200])
        ok("P3 입력 조건", page.eval_on_selector("#in-contractName", "e => e.value") == "매트리스 5년 약정"
           and page.eval_on_selector("#in-product", "e => e.value") == "mattress"
           and page.eval_on_selector("#in-termMonths", "e => e.value") == "60"
           and page.eval_on_selector("#in-usedMonths", "e => e.value") == "7"
           and page.eval_on_selector("#in-monthlyFee", "e => e.value") == "59000"
           and page.eval_on_selector("#in-regularFee", "e => e.value") == "69000"
           and page.eval_on_selector("#in-removeFee", "e => e.value") == "50000"
           and page.eval_on_selector("#in-quotedPenalty", "e => e.value") == "250000"
           and page.eval_on_selector("#in-buyoutPrice", "e => e.value") == "990000"
           and page.eval_on_selector("#in-buyoutMonthly", "e => e.value") == "0"
           and page.eval_on_selector("#in-newMonthly", "e => e.value") == "62000"
           and page.eval_on_selector("#in-newSignupFee", "e => e.value") == "150000")
        ok("P3 derived", page.inner_text("#penDerived").strip() == "기준 위약금 70,000원 — 할인반환금 70,000원 (상한 354,000원 이내)"
           and page.inner_text("#exitDerived").strip() == "해지 총비용 300,000원 = 위약금 250,000 + 철거·수거 50,000 + 미납 0 − 환급 0"
           and page.inner_text("#optDerived").strip() == "자가구매 1,290,000원 (기기 990,000 + 월 유지비 0×53개월 0) · 신규렌탈 3,736,000원", page.inner_text("#optDerived"))
        ok("P3 KPI", val(page, "#k-remain") == 53 and val(page, "#k-remaincost") == 3127000 and val(page, "#k-refpenalty") == 70000
           and val(page, "#k-quoted") == 250000 and val(page, "#k-exitcost") == 300000 and val(page, "#k-totalcost") == 1290000
           and val(page, "#k-saving") == 1837000 and val(page, "#k-be") == 2087000,
           page.inner_text("#k-totalcost") + " / " + page.inner_text("#k-saving"))
        ok("P3 KPI 설명", page.inner_text("#k-quoted-s").strip() == "기준 대비 +180,000원 (257.1%)" and page.inner_text("#k-refpenalty-s").strip() == "할인반환금 · 상한 354,000원"
           and page.inner_text("#k-saving-s").strip() == "유지 3,127,000원 대비 58.7% 절감", page.inner_text("#k-quoted-s"))
        ok("P3 KPI bad 클래스", "bad" in page.eval_on_selector("#kpi-quoted", "e => e.className") and "bad" in page.eval_on_selector("#kpi-totalcost", "e => e.className"))
        ok("P3 요약", page.inner_text("#b-spec").strip() == "60개월 중 7개월 · 잔여 53개월"
           and page.inner_text("#b-quote").strip() == "250,000원 · 기준 대비 +180,000원 (257.1%)"
           and page.inner_text("#b-exit").strip() == "300,000원 (위약금 250,000 + 철거 50,000 − 환급 0)"
           and page.inner_text("#b-best").strip() == "해지+자가구매 1,290,000원"
           and page.inner_text("#b-be").strip() == "2,087,000원 · 잔여 22개월", page.inner_text("#b-be"))
        ok("P3 정산표", val(page, "#t-penaltyRaw") == 70000 and val(page, "#t-capAmount") == 354000 and val(page, "#t-penalty") == 70000
           and page.inner_text("#t-excess").strip() == "+180,000" and page.inner_text("#t-burden").strip() == "7.1%"
           and "남은 약정액 대비 8.0%" in page.inner_text("#penTableBody tr[data-row=burden]"))
        ok("P3 비용 차트 세그먼트 3개(유지비 0)", page.eval_on_selector_all("#costChart rect.cost-seg", "e => e.length") == 3
           and page.eval_on_selector_all("#costChart rect.cost-seg", "els => els.map(e => e.getAttribute('data-seg')).join(',')") == "penalty,remove,device",
           page.eval_on_selector_all("#costChart rect.cost-seg", "els => els.map(e => e.getAttribute('data-seg')).join(',')"))
        ok("P3 비용 차트 타이틀", "해지 + 자가구매 — 총 1,290,000원 · 유지 대비 -1,837,000원" in page.inner_text("#costChart"), page.inner_text("#costChart")[:80])
        ok("P3 옵션 차트", "3,127,000원" in page.inner_text("#optionChart") and "1,290,000원 ★최저" in page.inner_text("#optionChart") and "3,736,000원" in page.inner_text("#optionChart"))
        finds3 = page.inner_text("#finds")
        ok("P3 진단 첫 항목 bad", "bad" in page.eval_on_selector("#finds li", "e => e.className"), page.eval_on_selector("#finds li", "e => e.className"))
        ok("P3 진단 과다 문구", "청구 위약금 250,000원이 계약서 산식 기준 70,000원보다 180,000원 (257.1%) 높습니다 — 청구 명세서와 계약서 위약금 조항을 대조하세요" in finds3, finds3[:200])
        ok("P3 진단 부담률", "총 약정금액 3,540,000원의 7.1% · 남은 약정액 3,127,000원의 8.0%" in finds3)
        ok("P3 인쇄 안내 3건", "나머지 3건" in page.inner_text("#printMore"), page.inner_text("#printMore"))
        page.screenshot(path=os.path.join(SHOT, "03-preset3-bad.png"), full_page=True)

        # 4. 옵션 탭 전환 (프리셋 3 → 프리셋 1)
        page.click("#presets .pill[data-preset=water-purifier-ok]")
        page.wait_for_timeout(300)
        page.click("#optionTabs .pill[data-option=keep]")
        page.wait_for_timeout(300)
        ok("탭 keep on", page.eval_on_selector("#optionTabs .pill.on", "e => e.getAttribute('data-option')") == "keep")
        ok("탭 keep KPI 총비용", val(page, "#k-totalcost") == 1197000 and page.inner_text("#k-totalcost-s").strip() == "유지 (계속 렌탈) · 유지 대비 0원", page.inner_text("#k-totalcost-s"))
        ok("탭 keep KPI 절감 0", page.inner_text("#k-saving").strip() == "0" and page.inner_text("#k-saving-s").strip() == "유지 1,197,000원 기준", page.inner_text("#k-saving-s"))
        ok("탭 keep KPI 손익분기 = max", val(page, "#k-be") == 357000 and page.inner_text("#k-be-s").strip() == "이 위약금 이하이면 해지 유리", page.inner_text("#k-be-s"))
        ok("탭 keep 비용 차트 세그먼트 1개", page.eval_on_selector_all("#costChart rect.cost-seg", "e => e.length") == 1
           and page.eval_on_selector("#costChart rect.cost-seg", "e => e.getAttribute('data-seg')") == "keep")
        ok("탭 keep 비용 차트 타이틀", "유지 (계속 렌탈) — 총 1,197,000원 (유지)" in page.inner_text("#costChart"), page.inner_text("#costChart")[:80])
        ok("탭 keep 범례 1개", page.eval_on_selector_all("#costLegend .lg", "e => e.length") == 1 and "남은 렌탈료" in page.inner_text("#costLegend") and "1,197,000원 · 100.0%" in page.inner_text("#costLegend"), page.inner_text("#costLegend"))
        ok("탭 keep 옵션표 활성 행 1", "activeopt" in page.eval_on_selector("#optTableBody tr.optrow:nth-child(1)", "e => e.className"))
        ok("탭 keep 차트 안내", "유지 (계속 렌탈) 총비용 1,197,000원" in page.inner_text("#chartNote"))
        page.click("#optionTabs .pill[data-option=renew]")
        page.wait_for_timeout(300)
        ok("탭 renew on", page.eval_on_selector("#optionTabs .pill.on", "e => e.getAttribute('data-option')") == "renew")
        ok("탭 renew KPI 총비용", val(page, "#k-totalcost") == 1629400 and page.inner_text("#k-totalcost-s").strip() == "해지 + 신규렌탈 · 유지 대비 +432,400원", page.inner_text("#k-totalcost-s"))
        ok("탭 renew KPI 절감 음수", val(page, "#k-saving") == -432400 and page.inner_text("#k-saving-s").strip() == "유지보다 432,400원 비쌈", page.inner_text("#k-saving-s"))
        ok("탭 renew KPI 손익분기", page.inner_text("#k-be").strip() == "-193,000" and page.inner_text("#k-be-s").strip() == "이 위약금 이하이면 신규렌탈 유리", page.inner_text("#k-be"))
        ok("탭 renew 비용 차트 세그먼트 4개", page.eval_on_selector_all("#costChart rect.cost-seg", "els => els.map(e => e.getAttribute('data-seg')).join(',')") == "penalty,remove,signup,rental")
        ok("탭 renew 비용 차트 타이틀", "해지 + 신규렌탈 — 총 1,629,400원 · 유지 대비 +432,400원" in page.inner_text("#costChart"), page.inner_text("#costChart")[:80])
        ok("탭 renew 차트 안내 (점선 넘으면 비쌈)", "막대 끝이 점선을 넘으면 유지보다 비쌉니다" in page.inner_text("#chartNote"), page.inner_text("#chartNote")[-80:])
        ok("탭 renew 옵션표 활성 행 3", "activeopt" in page.eval_on_selector("#optTableBody tr.optrow:nth-child(3)", "e => e.className"))
        ok("탭 전환 토스트", "해지 + 신규렌탈 기준으로 계산했습니다" in page.inner_text("#toast"), page.inner_text("#toast"))
        page.click("#optionTabs .pill[data-option=buy]")
        page.wait_for_timeout(300)
        ok("탭 buy 복귀", page.eval_on_selector("#optionTabs .pill.on", "e => e.getAttribute('data-option')") == "buy" and val(page, "#k-totalcost") == 1079400)
        ok("탭 전환 후 판정 불변", page.inner_text("#vbadgeText").strip() == "적정" and page.inner_text("#vtitle").strip() == "해지+자가구매 유리 · 117,600원 절감 (9.8%)")

        # 5. 입력 편집 — 청구 위약금 대조 경계
        page.fill("#in-quotedPenalty", "235000")
        page.wait_for_timeout(300)
        ok("청구 235,000(< 기준) → 적정", page.inner_text("#vbadgeText").strip() == "적정" and page.inner_text("#k-quoted-s").strip() == "기준 대비 -4,400원 (-1.8%)", page.inner_text("#k-quoted-s"))
        ok("청구 235,000 → 사유 quote-match", "청구 위약금 235,000원 — 기준 239,400원과 일치" in page.inner_text("#vReasons"), page.inner_text("#vReasons")[:80])
        page.fill("#in-quotedPenalty", "239400")
        page.wait_for_timeout(300)
        ok("청구 = 기준 → 일치 사유", "청구 위약금 239,400원 — 기준 239,400원과 일치" in page.inner_text("#vReasons") and page.inner_text("#vbadgeText").strip() == "적정", page.inner_text("#vReasons")[:80])

        page.fill("#in-quotedPenalty", "250000")
        page.wait_for_timeout(300)
        ok("청구 250,000 → 과다청구 의심", page.inner_text("#vbadgeText").strip() == "과다청구 의심", page.inner_text("#vbadgeText"))
        ok("청구 250,000 → 제목", page.inner_text("#vtitle").strip() == "청구 위약금 250,000원 · 기준 대비 +10,600원 (+4.4%)", page.inner_text("#vtitle"))
        ok("청구 250,000 → 상한 초과 칩", "위약금 상한 239,400원(총 약정금액의 10%) 초과 — 10,600원 초과" in page.inner_text("#vReasons"), page.inner_text("#vReasons")[:120])
        ok("청구 250,000 → KPI", val(page, "#k-quoted") == 250000 and val(page, "#k-exitcost") == 280000 and val(page, "#k-totalcost") == 1090000 and val(page, "#k-saving") == 107000 and val(page, "#k-be") == 357000,
           page.inner_text("#k-totalcost") + " / " + page.inner_text("#k-be"))
        ok("청구 250,000 → 정산표 차액", page.inner_text("#t-excess").strip() == "+10,600" and val(page, "#t-exitCost") == 280000)
        ok("청구 250,000 → 진단 상한 초과", "위약금 상한(총 약정금액의 10% = 239,400원)을 10,600원 초과했습니다" in page.inner_text("#finds"), page.inner_text("#finds")[:200])
        ok("청구 250,000 → 비용 차트 위약금 갱신", page.eval_on_selector_all("#costChart rect.cost-seg", "els => els.map(e => e.getAttribute('data-seg')).join(',')") == "penalty,remove,device,upkeep")

        page.fill("#in-quotedPenalty", "239402")
        page.wait_for_timeout(300)
        ok("청구 239,402 → 2원 초과 과다", page.inner_text("#vbadgeText").strip() == "과다청구 의심"
           and "위약금 상한 239,400원(총 약정금액의 10%) 초과 — 2원 초과" in page.inner_text("#vReasons"), page.inner_text("#vReasons")[:120])
        page.fill("#in-quotedPenalty", "239401")
        page.wait_for_timeout(300)
        ok("청구 239,401 → 1원 허용 적정", page.inner_text("#vbadgeText").strip() == "적정" and val(page, "#k-exitcost") == 269401, page.inner_text("#vbadgeText"))

        # 5b. 프리셋 2에서 주의·과다 경계
        page.click("#presets .pill[data-preset=bidet-warn]")
        page.wait_for_timeout(300)
        page.fill("#in-quotedPenalty", "80000")
        page.wait_for_timeout(300)
        ok("P2 청구 = 기준 → 적정", page.inner_text("#vbadgeText").strip() == "적정" and "청구 위약금 80,000원 — 기준 80,000원과 일치" in page.inner_text("#vReasons"), page.inner_text("#vtitle"))
        page.fill("#in-quotedPenalty", "84000")
        page.wait_for_timeout(300)
        ok("P2 청구 84,000 (+5.0%) → 주의", page.inner_text("#vbadgeText").strip() == "주의" and page.inner_text("#vtitle").strip() == "청구 위약금 84,000원 · 기준보다 +4,000원 (+5.0%) 높음", page.inner_text("#vtitle"))
        page.fill("#in-quotedPenalty", "90000")
        page.wait_for_timeout(300)
        ok("P2 청구 90,000 (+12.5%) → 과다(상한 이내)", page.inner_text("#vbadgeText").strip() == "과다청구 의심"
           and page.inner_text("#vtitle").strip() == "청구 위약금 90,000원 · 기준 대비 +10,000원 (+12.5%)", page.inner_text("#vtitle"))
        ok("P2 청구 90,000 → 상한 초과 아님", "위약금 상한" not in page.inner_text("#vReasons"), page.inner_text("#vReasons")[:120])
        page.fill("#in-quotedPenalty", "115000")
        page.wait_for_timeout(300)
        ok("P2 청구 115,000 → 상한(107,640) 초과 칩", "위약금 상한 107,640원(총 약정금액의 10%) 초과 — 7,360원 초과" in page.inner_text("#vReasons"), page.inner_text("#vReasons")[:160])
        page.fill("#in-quotedPenalty", "84800")
        page.wait_for_timeout(300)

        # 5c. 프리셋 1 — 산정 방식·상한·환급·미납·철거비·잔존가치·할인율·기간·품목
        page.click("#presets .pill[data-preset=water-purifier-ok]")
        page.wait_for_timeout(300)
        page.select_option("#in-penaltyMode", "remainingPct")
        page.fill("#in-penaltyRate", "10")
        page.wait_for_timeout(300)
        ok("잔여 약정률 10% → 기준 119,700", val(page, "#k-refpenalty") == 119700 and page.inner_text("#penDerived").strip() == "기준 위약금 119,700원 — 잔여 약정률 119,700원 (상한 239,400원 이내)", page.inner_text("#penDerived"))
        ok("잔여 약정률 10% → KPI", val(page, "#k-quoted") == 119700 and val(page, "#k-exitcost") == 149700 and val(page, "#k-totalcost") == 959700 and val(page, "#k-saving") == 237300,
           page.inner_text("#k-totalcost"))
        ok("잔여 약정률 10% → 진단 문구", "남은 약정액 1,197,000원 × 위약금률 10% = 119,700원" in page.inner_text("#finds"), page.inner_text("#finds")[:200])
        page.fill("#in-penaltyRate", "50")
        page.wait_for_timeout(300)
        ok("잔여 약정률 50% → 598,500 → 상한 239,400", val(page, "#k-refpenalty") == 239400 and "상한 239,400원 적용" in page.inner_text("#penDerived")
           and "상한 적용" in page.inner_text("#b-penalty"), page.inner_text("#penDerived"))
        page.click("#presets .pill[data-preset=water-purifier-ok]")
        page.wait_for_timeout(300)

        page.select_option("#in-penaltyMode", "fixed")
        page.fill("#in-fixedPenalty", "50000")
        page.wait_for_timeout(300)
        ok("정액 50,000 → 기준 50,000", val(page, "#k-refpenalty") == 50000 and page.inner_text("#penDerived").strip() == "기준 위약금 50,000원 — 정액 50,000원 (상한 239,400원 이내)", page.inner_text("#penDerived"))
        ok("정액 50,000 → 해지 총비용 80,000", val(page, "#k-exitcost") == 80000 and val(page, "#k-totalcost") == 890000 and val(page, "#k-saving") == 307000, page.inner_text("#k-totalcost"))
        ok("정액 50,000 → 진단", "계약서 정액 위약금 50,000원" in page.inner_text("#finds"))
        page.fill("#in-fixedPenalty", "400000")
        page.wait_for_timeout(300)
        ok("정액 400,000 → 상한 239,400", val(page, "#k-refpenalty") == 239400 and "상한 239,400원 적용" in page.inner_text("#penDerived"))
        page.click("#presets .pill[data-preset=water-purifier-ok]")
        page.wait_for_timeout(300)

        page.select_option("#in-penaltyMode", "none")
        page.wait_for_timeout(300)
        ok("위약금 면제 → 기준 0", val(page, "#k-refpenalty") == 0 and page.inner_text("#penDerived").strip() == "기준 위약금 0원 — 면제 0원 (상한 239,400원 이내)", page.inner_text("#penDerived"))
        ok("위약금 면제 → 해지 총비용 = 철거비 30,000", val(page, "#k-exitcost") == 30000 and val(page, "#k-totalcost") == 840000 and val(page, "#k-saving") == 357000)
        ok("위약금 면제 → 판정 제목", page.inner_text("#vtitle").strip() == "해지+자가구매 유리 · 357,000원 절감 (29.8%)", page.inner_text("#vtitle"))
        ok("위약금 면제 → 진단", "위약금 없음(면제)으로 설정 — 기준 위약금 0원" in page.inner_text("#finds"))
        page.click("#presets .pill[data-preset=water-purifier-ok]")
        page.wait_for_timeout(300)

        page.fill("#in-capPct", "20")
        page.wait_for_timeout(300)
        ok("상한 20% → 기준 300,000 (상한 이내)", val(page, "#k-refpenalty") == 300000 and page.inner_text("#k-refpenalty-s").strip() == "할인반환금 · 상한 478,800원", page.inner_text("#k-refpenalty-s"))
        ok("상한 20% → 판정 주의(차이 4.8% 비슷)", page.inner_text("#vbadgeText").strip() == "주의" and page.inner_text("#vtitle").strip() == "해지+자가구매 유리하나 차이 57,000원 (4.8%) — 비슷함", page.inner_text("#vtitle"))
        ok("상한 20% → 사유 similar", "해지+자가구매 1,140,000원 — 유지 1,197,000원과 차이 57,000원 (4.8%)로 비슷함" in page.inner_text("#vReasons"), page.inner_text("#vReasons")[:160])
        ok("상한 20% → 진단 비슷", "싼데 차이가 5% 미만입니다" in page.inner_text("#finds"), page.inner_text("#finds")[:200])
        page.fill("#in-capPct", "0")
        page.wait_for_timeout(300)
        ok("상한 0% → 상한 없음", val(page, "#k-refpenalty") == 300000 and page.inner_text("#k-refpenalty-s").strip() == "할인반환금 · 상한 없음", page.inner_text("#k-refpenalty-s"))
        ok("상한 0% → 기준값 300,000", val(page, "#k-quoted") == 300000 and val(page, "#k-exitcost") == 330000)
        page.click("#presets .pill[data-preset=water-purifier-ok]")
        page.wait_for_timeout(300)

        page.fill("#in-refundAmount", "50000")
        page.wait_for_timeout(300)
        ok("환급 50,000 → 해지 총비용 219,400", val(page, "#k-exitcost") == 219400 and "− 환급 50,000" in page.inner_text("#exitDerived"), page.inner_text("#exitDerived"))
        ok("환급 50,000 → 정산표 -50,000", page.inner_text("#t-refundAmount").strip() == "-50,000")
        ok("환급 50,000 → 자가구매 1,029,400", val(page, "#k-totalcost") == 1029400 and val(page, "#k-be") == 407000, page.inner_text("#k-totalcost") + " / " + page.inner_text("#k-be"))
        page.fill("#in-refundAmount", "0")
        page.fill("#in-unpaidFee", "40000")
        page.wait_for_timeout(300)
        ok("미납 40,000 → 해지 총비용 309,400", val(page, "#k-exitcost") == 309400 and val(page, "#t-unpaidFee") == 40000)
        page.fill("#in-unpaidFee", "0")
        page.fill("#in-removeFee", "0")
        page.wait_for_timeout(300)
        ok("철거비 0 → 해지 총비용 239,400", val(page, "#k-exitcost") == 239400 and val(page, "#k-totalcost") == 1049400 and val(page, "#k-be") == 387000, page.inner_text("#k-be"))
        page.click("#presets .pill[data-preset=water-purifier-ok]")
        page.wait_for_timeout(300)

        page.fill("#in-buyoutResidual", "100000")
        page.wait_for_timeout(300)
        ok("잔존가치 100,000 → 기기 실부담 350,000", "기기 350,000" in page.inner_text("#optDerived") and val(page, "#k-totalcost") == 979400 and val(page, "#k-be") == 457000, page.inner_text("#optDerived"))
        ok("잔존가치 → 진단 문구", "기기 350,000" in page.inner_text("#b-rule") and val(page, "#k-saving") == 217600)
        page.click("#presets .pill[data-preset=water-purifier-ok]")
        page.wait_for_timeout(300)

        page.fill("#in-discountAnnual", "6")
        page.wait_for_timeout(300)
        ok("연 할인율 6% → 현재가치 반영", val(page, "#k-totalcost") < 1079400 and val(page, "#k-totalcost") > 1050000, page.inner_text("#k-totalcost"))
        ok("연 할인율 6% → 옵션표 안내", "연 할인율 6.0% 현재가치" in page.inner_text("#optNote"), page.inner_text("#optNote")[-80:])
        ok("연 할인율 6% → 진단", "연 할인율 6.0% 적용" in page.inner_text("#finds"))
        page.click("#presets .pill[data-preset=water-purifier-ok]")
        page.wait_for_timeout(300)

        page.fill("#in-usedMonths", "60")
        page.wait_for_timeout(300)
        ok("사용 60개월 → 만료(잔여 0)", val(page, "#k-remain") == 0 and page.inner_text("#k-remain-s").strip() == "약정 60개월 중 60개월 사용", page.inner_text("#k-remain-s"))
        ok("만료 → 유지가 최저 비용", page.inner_text("#vbadgeText").strip() == "적정" and page.inner_text("#vtitle").strip() == "유지가 최저 비용 · 0원", page.inner_text("#vtitle"))
        ok("만료 → 사유 expired·keep-best", "약정 만료 — 잔여 0개월, 위약금 없는 상태" in page.inner_text("#vReasons")
           and "유지 0원이 최저 비용" in page.inner_text("#vReasons"), page.inner_text("#vReasons")[:200])
        ok("만료 → 진단", "약정이 만료됐습니다(잔여 0개월)" in page.inner_text("#finds"))
        page.fill("#in-usedMonths", "70")
        page.wait_for_timeout(300)
        ok("사용 70개월 → 약정 기간으로 보정 경고", "사용 기간이 약정 기간을 넘어 약정 기간 60개월로 보정했습니다" in page.inner_text("#finds"), page.inner_text("#finds")[:120])
        page.click("#presets .pill[data-preset=water-purifier-ok]")
        page.wait_for_timeout(300)

        page.fill("#in-termMonths", "0")
        page.wait_for_timeout(300)
        ok("약정 기간 0 → 입력 대기", page.inner_text("#vbadgeText").strip() == "입력 대기" and page.inner_text("#vtitle").strip() == "약정 기간을 입력하세요", page.inner_text("#vtitle"))
        ok("약정 기간 0 → none 클래스·사유 숨김", "none" in page.eval_on_selector("#verdict", "e => e.className")
           and page.eval_on_selector("#vReasons", "e => getComputedStyle(e).display") == "none")
        page.click("#presets .pill[data-preset=water-purifier-ok]")
        page.wait_for_timeout(300)

        page.fill("#in-monthlyFee", "0")
        page.wait_for_timeout(300)
        ok("월 렌탈료 0 → 입력 대기", page.inner_text("#vbadgeText").strip() == "입력 대기" and page.inner_text("#vtitle").strip() == "월 렌탈료를 입력하세요", page.inner_text("#vtitle"))
        page.click("#presets .pill[data-preset=water-purifier-ok]")
        page.wait_for_timeout(300)

        page.fill("#in-buyoutPrice", "0")
        page.fill("#in-buyoutMonthly", "0")
        page.fill("#in-newMonthly", "0")
        page.fill("#in-newSignupFee", "0")
        page.wait_for_timeout(300)
        ok("해지 대안 모두 0 → 입력 대기", page.inner_text("#vbadgeText").strip() == "입력 대기" and page.inner_text("#vtitle").strip() == "자가구매·신규렌탈 비용을 입력하세요", page.inner_text("#vtitle"))
        ok("해지 대안 0 → 차트 빈 안내", "약정 기간·월 렌탈료·자가구매/신규렌탈 비용을 입력하면" in page.inner_text("#costChart"))
        page.click("#presets .pill[data-preset=water-purifier-ok]")
        page.wait_for_timeout(300)

        page.fill("#in-contractName", "")
        page.select_option("#in-product", "air")
        page.wait_for_timeout(300)
        ok("계약명 비움 + 품목 공기청정기 → 인쇄 제목 갱신", "공기청정기 렌탈" in page.inner_text("#p-title") and "60개월 약정 중 30개월 사용" in page.inner_text("#p-title"), page.inner_text("#p-title"))
        ok("품목 변경 후 판정 유지", page.inner_text("#vbadgeText").strip() == "적정")
        page.click("#presets .pill[data-preset=water-purifier-ok]")
        page.wait_for_timeout(300)

        page.fill("#in-monthlyFee", "45000")
        page.wait_for_timeout(300)
        ok("월 렌탈료 45,000 → 남은 약정액·위약금 변동", val(page, "#k-remaincost") == 1350000 and val(page, "#k-refpenalty") == 147000, page.inner_text("#k-remaincost") + " / " + page.inner_text("#k-refpenalty"))
        page.click("#btnReset")
        page.wait_for_timeout(300)
        ok("프리셋 초기화 → 월 39,900 복원", page.eval_on_selector("#in-monthlyFee", "e => e.value") == "39900" and val(page, "#k-remaincost") == 1197000 and page.inner_text("#vbadgeText").strip() == "적정")
        page.click("#btnCalc")
        page.wait_for_timeout(300)
        ok("다시 계산 토스트", "다시 계산했습니다" in page.inner_text("#toast"), page.inner_text("#toast"))

        # 6. localStorage 저장·불러오기·삭제·새로고침 유지
        page.click("#presets .pill[data-preset=bidet-warn]")
        page.wait_for_timeout(250)
        page.click("#btnSaveSlot")
        page.wait_for_timeout(350)
        ok("저장 슬롯 1개", page.eval_on_selector_all("#slotList .slot", "e => e.length") == 1)
        slot_txt = page.inner_text("#slotList")
        ok("저장 슬롯 내용", "비데 3년 약정" in slot_txt and "비데" in slot_txt and "잔여 20개월" in slot_txt and "청구 위약금 84,800원" in slot_txt
           and "해지+자가구매 494,800원" in slot_txt and "주의" in slot_txt, slot_txt.replace("\n", " "))
        ok("저장 토스트", "저장했습니다" in page.inner_text("#toast"), page.inner_text("#toast"))
        ok("localStorage 저장됨", page.evaluate("!!localStorage.getItem('rentalexit-guard.slots.v1')"))
        page.click("#presets .pill[data-preset=mattress-over]")
        page.wait_for_timeout(250)
        ok("불러오기 전 P3", page.inner_text("#vbadgeText").strip() == "과다청구 의심", page.inner_text("#vbadgeText"))
        page.click("#slotList .slot button[data-act=load]")
        page.wait_for_timeout(400)
        ok("불러오기 KPI 복원", val(page, "#k-totalcost") == 494800 and val(page, "#k-quoted") == 84800, page.inner_text("#k-totalcost"))
        ok("불러오기 판정 복원", page.inner_text("#vbadgeText").strip() == "주의" and page.inner_text("#vtitle").strip() == "청구 위약금 84,800원 · 기준보다 +4,800원 (+6.0%) 높음")
        ok("불러오기 프리셋 표시 복원", page.eval_on_selector("#presets .pill.on", "e => e.getAttribute('data-preset')") == "bidet-warn")
        ok("불러오기 옵션 탭 복원", page.eval_on_selector("#optionTabs .pill.on", "e => e.getAttribute('data-option')") == "buy")
        ok("불러오기 입력값 복원", page.eval_on_selector("#in-contractName", "e => e.value") == "비데 3년 약정"
           and page.eval_on_selector("#in-termMonths", "e => e.value") == "36"
           and page.eval_on_selector("#in-usedMonths", "e => e.value") == "16"
           and page.eval_on_selector("#in-quotedPenalty", "e => e.value") == "84800")
        ok("불러오기 안내 문구", "불러온 계약" in page.inner_text("#presetNote"), page.inner_text("#presetNote")[:60])
        page.fill("#in-quotedPenalty", "90000")
        page.wait_for_timeout(250)
        page.click("#btnSaveSlot")
        page.wait_for_timeout(300)
        ok("수정 계약 저장 2개", page.eval_on_selector_all("#slotList .slot", "e => e.length") == 2, page.inner_text("#slotList")[:160])
        page.click("#slotList .slot:first-child button[data-act=del]")
        page.wait_for_timeout(300)
        ok("삭제 후 슬롯 1개", page.eval_on_selector_all("#slotList .slot", "e => e.length") == 1)
        page.reload(wait_until="load")
        page.wait_for_selector("#vbadgeText")
        page.wait_for_timeout(300)
        ok("새로고침 후 슬롯 유지", page.eval_on_selector_all("#slotList .slot", "e => e.length") == 1)
        ok("새로고침 후 초기 프리셋", val(page, "#k-totalcost") == 1079400 and page.inner_text("#vbadgeText").strip() == "적정")
        page.click("#slotList .slot button[data-act=load]")
        page.wait_for_timeout(350)
        ok("새로고침 후 불러오기", val(page, "#k-totalcost") == 494800 and page.inner_text("#vbadgeText").strip() == "주의")
        page.click("#slotList .slot button[data-act=del]")
        page.wait_for_timeout(300)
        ok("슬롯 전체 삭제", "저장한 계약이 없습니다" in page.inner_text("#slotList"))

        # 7. CSV 내려받기 (프리셋 1)
        page.click("#presets .pill[data-preset=water-purifier-ok]")
        page.wait_for_timeout(250)
        with page.expect_download() as dl:
            page.click("#btnCsv")
        d = dl.value
        cpath = os.path.join(ROOT, "test-export.csv")
        d.save_as(cpath)
        raw_bytes = open(cpath, "rb").read()
        ok("CSV BOM UTF-8", raw_bytes[:3] == b"\xef\xbb\xbf")
        raw = raw_bytes.decode("utf-8-sig")
        lines = [ln for ln in raw.splitlines() if ln.strip()]
        ok("CSV 파일명", d.suggested_filename.startswith("rentalexit-guard_") and d.suggested_filename.endswith(".csv"), d.suggested_filename)
        ok("CSV 헤더", lines[0] == "구분,항목,금액(원),비율/기간,메모", lines[0])
        ok("CSV 21행", len(lines) == 21, len(lines))
        ok("CSV 계약 행", "계약,정수기 5년 약정,,약정 60개월 · 사용 30개월 · 잔여 30개월,품목 정수기" in raw)
        ok("CSV 월 렌탈료 행", '계약,월 렌탈료(약정가),39900,,"정상가 49,900원 · 월 할인 10,000원"' in raw)
        ok("CSV 총 약정금액 행", "계약,총 약정금액,2394000,월 렌탈료 × 60개월," in raw)
        ok("CSV 기준 위약금 산식 행", "위약금,기준 위약금(산식),300000,할인반환금 (월 할인액 × 사용개월 × 반환율),반환율/위약금률 100%" in raw)
        ok("CSV 상한·상한 적용 행", "위약금,위약금 상한,239400,총 약정금액의 10%," in raw and "위약금,기준 위약금(상한 적용),239400,상한 적용," in raw)
        ok("CSV 청구·해지 총비용 행", "위약금,청구 위약금,239400,미입력 — 기준값 사용," in raw and "위약금,해지 총비용,269400,위약금 + 철거·미납 − 환급," in raw)
        ok("CSV 옵션 3행", '옵션,유지 (계속 렌탈),1197000,유지 대비 0원,"월 환산 39,900원"' in raw
           and '옵션,해지 + 자가구매 ★최저,1079400,"유지 대비 -117,600원","월 환산 35,980원 · 손익분기 위약금 357,000원"' in raw
           and '옵션,해지 + 신규렌탈,1629400,"유지 대비 +432,400원","월 환산 54,313원 · 손익분기 위약금 -193,000원"' in raw)
        ok("CSV 손익분기 행", "손익분기,자가구매,357000,위약금 이하이면 유리,잔여 26개월 이상" in raw and "손익분기,신규렌탈,-193000,위약금 이하이면 유리,잔여 해당 없음" in raw)
        ok("CSV 판정 행", "판정,종합,,적정," in raw and "해지+자가구매 유리 · 117,600원 절감 (9.8%)" in raw)
        ok("CSV 안내 행", "안내,참고용,,," in raw)
        os.remove(cpath)
        ok("CSV 토스트", "CSV로 내려받았습니다" in page.inner_text("#toast"), page.inner_text("#toast"))
        page.click("#presets .pill[data-preset=mattress-over]")
        page.wait_for_timeout(250)
        with page.expect_download() as dl3:
            page.click("#btnCsv")
        d3 = dl3.value
        cpath3 = os.path.join(ROOT, "test-export3.csv")
        d3.save_as(cpath3)
        raw3 = open(cpath3, encoding="utf-8-sig").read()
        ok("CSV P3 21행", len([ln for ln in raw3.splitlines() if ln.strip()]) == 21)
        ok("CSV P3 청구 차액", '위약금,청구 위약금,250000,"기준 대비 +180,000원",' in raw3)
        ok("CSV P3 판정", "판정,종합,,과다청구 의심," in raw3 and "청구 위약금 250,000원 · 기준 대비 +180,000원 (+257.1%)" in raw3)
        ok("CSV P3 손익분기 해당 없음", "손익분기,신규렌탈,-359000,위약금 이하이면 유리,잔여 해당 없음" in raw3)
        os.remove(cpath3)

        # 8. 요약 복사
        page.click("#presets .pill[data-preset=water-purifier-ok]")
        page.wait_for_timeout(250)
        page.click("#btnSummary")
        page.wait_for_timeout(350)
        clip = page.evaluate("navigator.clipboard.readText()")
        ok("요약 복사 헤더", clip.startswith("[렌탈 중도해지 위약금·손익분기 요약 — RentalExit Guard]"), clip[:60])
        ok("요약 복사 계약", "계약: 정수기 5년 약정 (정수기) · 약정 60개월 중 30개월 사용 · 잔여 30개월" in clip
           and "월 렌탈료 39,900원 (정상가 49,900원 · 월 할인 10,000원) · 총 약정금액 2,394,000원 · 남은 약정액 1,197,000원 · 누적 납부 1,197,000원" in clip, clip[:400])
        ok("요약 복사 위약금", "기준 위약금 239,400원 (할인반환금 · 상한 239,400원 적용) · 청구 위약금 239,400원 (기준값 사용)" in clip
           and "해지 총비용 269,400원 = 위약금 239,400 + 철거·수거 30,000 + 미납 0" in clip)
        ok("요약 복사 옵션", "- 해지 + 자가구매: 1,079,400원 (유지 대비 -117,600원) · 월 환산 35,980원 ★최저 · 손익분기 위약금 357,000원" in clip
           and "- 유지 (계속 렌탈): 1,197,000원 · 월 환산 39,900원" in clip)
        ok("요약 복사 손익분기·판정", "손익분기 — 위약금 357,000원 이하이면 해지+자가구매 유리 · 신규렌탈 0원이어도 불리 · 잔여 26개월 이상이면 해지 유리" in clip
           and "[판정] 적정 — 해지+자가구매 유리 · 117,600원 절감 (9.8%)" in clip and "※ 참고용 시뮬레이션" in clip, clip[-260:])
        page.click("#presets .pill[data-preset=mattress-over]")
        page.wait_for_timeout(250)
        page.click("#btnSummary")
        page.wait_for_timeout(350)
        clip3 = page.evaluate("navigator.clipboard.readText()")
        ok("요약 복사 P3 과다", "[판정] 과다청구 의심 — 청구 위약금 250,000원 · 기준 대비 +180,000원 (+257.1%)" in clip3
           and "사유: 청구 위약금 250,000원 — 기준 70,000원보다 +180,000원 (+257.1%) 높음" in clip3, clip3[:300])

        # 9. 인쇄 CSS · PDF 1장 (P3 → P1)
        page.emulate_media(media="print")
        page.wait_for_timeout(250)
        ok("인쇄에서 입력 숨김", page.eval_on_selector(".inputs-panel", "e => getComputedStyle(e).display") == "none")
        ok("인쇄 제목 보임", page.eval_on_selector(".print-head", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 저장 패널 숨김", page.eval_on_selector("#btnSummary", "e => getComputedStyle(e.closest('.panel')).display") == "none")
        ok("인쇄에서 CTA 숨김", page.eval_on_selector(".cta-bar", "e => getComputedStyle(e).display") == "none")
        ok("인쇄에서 사유 칩 숨김", page.eval_on_selector("#vReasons", "e => getComputedStyle(e).display") == "none")
        ok("인쇄에서 옵션 탭 숨김", page.eval_on_selector("#optionTabs", "e => getComputedStyle(e).display") == "none")
        ok("인쇄에서 차트 보임", page.eval_on_selector("#costChart", "e => getComputedStyle(e).display") != "none"
           and page.eval_on_selector("#optionChart", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 판정 보임", page.eval_on_selector("#verdict", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 법적 고지 보임", page.eval_on_selector(".print-legal", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 표 보임", page.eval_on_selector("#penTable", "e => getComputedStyle(e).display") != "none"
           and page.eval_on_selector("#optTable", "e => getComputedStyle(e).display") != "none")
        ok("인쇄 머리 판정 P3", "과다청구 의심" in page.inner_text("#p-verdict"), page.inner_text("#p-verdict"))
        ok("인쇄 머리 제목 P3", "매트리스 5년 약정" in page.inner_text("#p-title") and "60개월 약정 중 7개월 사용" in page.inner_text("#p-title")
           and "잔여 53개월" in page.inner_text("#p-title"), page.inner_text("#p-title"))
        ok("인쇄 머리 요약 P3", "250,000" in page.inner_text("#p-summary") and "300,000" in page.inner_text("#p-summary")
           and "3,127,000" in page.inner_text("#p-summary") and "1,290,000" in page.inner_text("#p-summary")
           and "1,837,000" in page.inner_text("#p-summary") and "2,087,000" in page.inner_text("#p-summary"), page.inner_text("#p-summary"))
        ok("인쇄 진단 축약 안내", "상위 6건" in page.inner_text("#printMore") and "나머지 3건" in page.inner_text("#printMore"), page.inner_text("#printMore"))
        pdf3 = os.path.join(SHOT, "07-print-preset3.pdf")
        page.pdf(format="A4", print_background=True, path=pdf3)
        ok("인쇄 PDF P3 생성", os.path.getsize(pdf3) > 15000, os.path.getsize(pdf3))
        ok("인쇄 PDF P3 1장", pdf_pages(pdf3) == 1, pdf_pages(pdf3))

        page.emulate_media(media="screen")
        page.click("#presets .pill[data-preset=water-purifier-ok]")
        page.wait_for_timeout(250)
        page.emulate_media(media="print")
        page.wait_for_timeout(250)
        ok("인쇄 머리 판정 P1", "적정" in page.inner_text("#p-verdict"), page.inner_text("#p-verdict"))
        ok("인쇄 머리 제목 P1", "정수기 5년 약정" in page.inner_text("#p-title") and "잔여 30개월" in page.inner_text("#p-title")
           and "해지 + 자가구매" in page.inner_text("#p-title"), page.inner_text("#p-title"))
        ok("인쇄 머리 요약 P1", "239,400" in page.inner_text("#p-summary") and "269,400" in page.inner_text("#p-summary")
           and "1,197,000" in page.inner_text("#p-summary") and "1,079,400" in page.inner_text("#p-summary")
           and "117,600" in page.inner_text("#p-summary") and "357,000" in page.inner_text("#p-summary"), page.inner_text("#p-summary"))
        page.screenshot(path=os.path.join(SHOT, "06-print.png"), full_page=True)
        pdf1 = os.path.join(SHOT, "07-print.pdf")
        page.pdf(format="A4", print_background=True, path=pdf1)
        ok("인쇄 PDF P1 생성", os.path.getsize(pdf1) > 15000, os.path.getsize(pdf1))
        ok("인쇄 PDF P1 1장", pdf_pages(pdf1) == 1, pdf_pages(pdf1))
        page.emulate_media(media="screen")
        page.wait_for_timeout(200)
        ok("인쇄 후 화면 복귀", page.eval_on_selector(".inputs-panel", "e => getComputedStyle(e).display") != "none")

        # 10. 모바일 390px
        mob = ctx.new_page()
        mob.set_viewport_size({"width": 390, "height": 844})
        merr = []
        mob.on("console", lambda m: merr.append(m.text) if m.type == "error" else None)
        mob.on("pageerror", lambda e: merr.append(str(e)))
        mob.goto(BASE + "/", wait_until="load")
        mob.wait_for_selector("#vbadgeText")
        mob.wait_for_timeout(300)
        ok("모바일 초기 판정 표시", mob.inner_text("#vbadgeText").strip() == "적정", mob.inner_text("#vbadgeText"))
        ok("모바일 가로 스크롤 없음", mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        ok("모바일 비용 차트 4세그", mob.eval_on_selector_all("#costChart rect.cost-seg", "e => e.length") == 4)
        ok("모바일 옵션 차트 3막대", mob.eval_on_selector_all("#optionChart rect.ch-bar", "e => e.length") == 3)
        ok("모바일 옵션 탭 3개", mob.eval_on_selector_all("#optionTabs .pill", "e => e.length") == 3)
        ok("모바일 KPI 8개", mob.eval_on_selector_all(".kpis .kpi", "e => e.length") == 8)
        ok("모바일 정산표 행 14개", mob.eval_on_selector_all("#penTableBody tr.res-row", "e => e.length") == 14)
        ok("모바일 CTA 바 보임", mob.eval_on_selector(".cta-bar", "e => e.getBoundingClientRect().height") > 40,
           mob.eval_on_selector(".cta-bar", "e => e.getBoundingClientRect().height"))
        ok("모바일 CTA 링크 2개", mob.eval_on_selector_all(".cta-bar a", "e => e.length") == 2)
        ok("본문이 CTA에 가리지 않음",
           mob.evaluate("""() => { const b=document.body; const bar=document.querySelector('.cta-bar');
              const pb=parseFloat(getComputedStyle(b).paddingBottom); return pb >= bar.getBoundingClientRect().height - 2; }"""))
        small = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('.btn, .pill, input[type=text], input[type=number], select, .slot-btn, .cta-bar a, .brand')];
          return els.filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
                    .map(e => ({t: e.tagName + ':' + (e.id || e.className), h: Math.round(e.getBoundingClientRect().height)}))
                    .filter(x => x.h < 44);
        }""")
        ok("모바일 터치 영역 44px 이상", len(small) == 0, small[:5])
        fs = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('input[type=text], input[type=number], select')];
          return els.map(e => parseFloat(getComputedStyle(e).fontSize)).sort((a, b) => a - b)[0];
        }""")
        ok("모바일 입력 글자 16px 이상", fs >= 16, fs)
        ok("모바일 표 내부 스크롤", mob.eval_on_selector(".tbl-wrap", "e => getComputedStyle(e).overflowX") == "auto")
        mob.click("#presets .pill[data-preset=mattress-over]")
        mob.wait_for_timeout(350)
        ok("모바일 프리셋3 전환", mob.inner_text("#vbadgeText").strip() == "과다청구 의심" and val(mob, "#k-totalcost") == 1290000, mob.inner_text("#vbadgeText"))
        ok("모바일 프리셋3 후 가로 스크롤 없음", mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        ok("모바일 프리셋3 차트 세그 3개", mob.eval_on_selector_all("#costChart rect.cost-seg", "e => e.length") == 3)
        mob.click("#optionTabs .pill[data-option=keep]")
        mob.wait_for_timeout(300)
        ok("모바일 탭 keep 전환", mob.eval_on_selector("#optionTabs .pill.on", "e => e.getAttribute('data-option')") == "keep" and val(mob, "#k-totalcost") == 3127000,
           mob.inner_text("#k-totalcost"))
        ok("모바일 탭 keep 후 가로 스크롤 없음", mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        mob.click("#presets .pill[data-preset=water-purifier-ok]")
        mob.wait_for_timeout(300)
        mob.fill("#in-quotedPenalty", "250000")
        mob.wait_for_timeout(300)
        ok("모바일 청구 금액 편집 → 과다", mob.inner_text("#vbadgeText").strip() == "과다청구 의심")
        ok("모바일 편집 후 가로 스크롤 없음", mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        small2 = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('.btn, .pill, input[type=text], input[type=number], select, .slot-btn, .cta-bar a, .brand')];
          return els.filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
                    .map(e => ({t: e.tagName + ':' + (e.id || e.className), h: Math.round(e.getBoundingClientRect().height)}))
                    .filter(x => x.h < 44);
        }""")
        ok("모바일 편집 후 터치 44px 유지", len(small2) == 0, small2[:5])
        mob.screenshot(path=os.path.join(SHOT, "08-mobile.png"), full_page=True)
        ok("모바일 콘솔 에러 0", len(merr) == 0, merr[:2])

        ok("page __errors 0", page.evaluate("window.__errors.length") == 0, page.evaluate("window.__errors"))
        ok("데스크톱 콘솔 에러 0", len(errors) == 0, errors[:3])
        browser.close()
finally:
    if srv:
        srv.terminate()

print("\nE2E %d/%d 통과" % (len([c for c in checks if c["pass"]]), len(checks)))
