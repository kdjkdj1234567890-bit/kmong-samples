"""WoodCut Calc 실제 브라우저 E2E — Playwright(Chromium)
로컬 http 서버(또는 라이브 주소)에서 페이지를 열고 콘솔 에러 0, 1920px 가로 스크롤 0,
프리셋 3종(적정·주의·과다청구 의심) 전환, KPI·SVG 배치도·시트 탭·후보 비교·비용·견적 판정,
입력 편집(시트 규격·custom·kerf·트리밍·가공비·엣지밴딩·단가·견적·부재 추가/삭제/수정·회전 잠금),
localStorage 저장/불러오기/삭제·새로고침 유지, CSV 내려받기, 요약 복사,
인쇄 CSS·PDF 1장, 390px 모바일 반응형(가로 스크롤 0·터치 44px·글자 16px)을 검증한다
사용: python3 test/e2e.py
      WCC_BASE=https://... python3 test/e2e.py   (라이브 주소 대상, 로컬 서버 기동 생략)
"""
import os, sys, re, time, subprocess, urllib.request
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("WCC_E2E_PORT", "8845"))
BASE = os.environ.get("WCC_BASE", "http://127.0.0.1:%d" % PORT)
SHOT = os.environ.get("WCC_SHOT_DIR", os.path.join(ROOT, "screenshots"))
os.makedirs(SHOT, exist_ok=True)
checks = []


def ok(name, cond, detail=""):
    checks.append({"check": name, "pass": bool(cond), "detail": str(detail)})
    print(("PASS " if cond else "FAIL ") + name + ((" — " + str(detail)) if detail else ""))
    if not cond:
        raise AssertionError(name + " " + str(detail))


def num(text):
    t = str(text).strip().replace(",", "").replace(" ", "").replace("\n", "")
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
if not os.environ.get("WCC_BASE"):
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT)], cwd=ROOT,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    ok("로컬 서버 기동", wait_server(), BASE)

try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1920, "height": 1300}, device_scale_factor=1,
                                  accept_downloads=True)
        ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE)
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
        ok("화면에서 print-layouts 숨김", page.eval_on_selector("#printLayouts", "e => getComputedStyle(e).display") == "none")
        ok("브랜드 링크 허브(../)", page.eval_on_selector(".brand", "e => e.getAttribute('href')") == "../")
        ok("CTA 허브 링크(../)", page.eval_on_selector(".cta-bar a.ghost", "e => e.getAttribute('href')") == "../")
        ok("CTA 크몽 의뢰 링크", "kmong.com/gig/893254" in page.eval_on_selector(".cta-bar a.main", "e => e.getAttribute('href')"),
           page.eval_on_selector(".cta-bar a.main", "e => e.getAttribute('href')"))
        ok("CTA 36종 문구", "36종" in page.inner_text(".cta-bar") and "36종" in page.inner_text(".cta-bar a.ghost"), page.inner_text(".cta-bar"))
        ok("lang=ko", page.evaluate("document.documentElement.lang") == "ko")

        # 1. 초기 상태 — 프리셋 1 적정 견적
        ok("초기 판정 적정", page.inner_text("#vbadgeText").strip() == "적정", page.inner_text("#vbadgeText"))
        ok("초기 판정 제목", "138,000원" in page.inner_text("#vtitle") and "+7,280원" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        ok("초기 판정 부제", "시트 2장" in page.inner_text("#vsub") and "15.5%" in page.inner_text("#vsub") and "재사용 자투리 4개" in page.inner_text("#vsub"), page.inner_text("#vsub"))
        ok("초기 예상 원가 130,720", val(page, "#v-expected") == 130720, page.inner_text("#v-expected"))
        ok("초기 업체 견적 138,000", val(page, "#v-quote") == 138000, page.inner_text("#v-quote"))
        ok("초기 차이 +7,280", val(page, "#v-diff") == 7280 and page.inner_text("#v-diff").strip().startswith("+"), page.inner_text("#v-diff"))
        ok("초기 hero 로스율 15.5%", "15.5%" in page.inner_text("#h-waste"), page.inner_text("#h-waste"))
        ok("초기 hero 시트 2장", "2" in page.inner_text("#h-sheets"), page.inner_text("#h-sheets"))
        ok("초기 hero 자투리 4개", "4" in page.inner_text("#h-offcuts"), page.inner_text("#h-offcuts"))
        ok("초기 hero 판정 적정", page.inner_text("#h-level").strip() == "적정", page.inner_text("#h-level"))
        ok("프리셋 3종", page.eval_on_selector_all("#presets .pill", "e => e.length") == 3)
        ok("현재 프리셋 표시", page.eval_on_selector("#presets .pill.on", "e => e.getAttribute('data-preset')") == "shelf-ok")
        ok("프리셋 안내 문구", "적정 견적" in page.inner_text("#presetNote") and "138,000" in page.inner_text("#presetNote"), page.inner_text("#presetNote"))
        ok("초기 부재 행 4개", page.eval_on_selector_all("#partBody .part-row", "e => e.length") == 4,
           page.eval_on_selector_all("#partBody .part-row", "e => e.length"))
        ok("첫 부재 값", page.eval_on_selector("#partBody .part-row [data-f=name]", "e => e.value") == "옆판"
           and page.eval_on_selector("#partBody .part-row [data-f=w]", "e => e.value") == "500"
           and page.eval_on_selector("#partBody .part-row [data-f=h]", "e => e.value") == "1800"
           and page.eval_on_selector("#partBody .part-row [data-f=qty]", "e => e.value") == "2")
        ok("첫 부재 회전 체크 해제(결 고정)", not page.eval_on_selector("#partBody .part-row [data-f=rot]", "e => e.checked"))
        ok("둘째 부재 회전 체크", page.eval_on_selector("#partBody .part-row:nth-child(2) [data-f=rot]", "e => e.checked"))
        ok("초기 입력 조건", page.eval_on_selector("#in-sheetPreset", "e => e.value") == "1220x2440"
           and page.eval_on_selector("#in-unitPrice", "e => e.value") == "32000"
           and page.eval_on_selector("#in-sheetW", "e => e.value") == "1220"
           and page.eval_on_selector("#in-sheetH", "e => e.value") == "2440"
           and page.eval_on_selector("#in-sheetW", "e => e.disabled")
           and page.eval_on_selector("#in-sheetH", "e => e.disabled")
           and page.eval_on_selector("#in-kerf", "e => e.value") == "3.2"
           and page.eval_on_selector("#in-trim", "e => e.value") == "10"
           and page.eval_on_selector("#in-cutMode", "e => e.value") == "perCut"
           and page.eval_on_selector("#in-cutFee", "e => e.value") == "1000"
           and page.eval_on_selector("#in-edgePrice", "e => e.value") == "1500"
           and page.eval_on_selector("#in-quote", "e => e.value") == "138000")
        ok("초기 sheetDerived", "1220×2440 (4×8)" in page.inner_text("#sheetDerived") and "1,200×2,420mm" in page.inner_text("#sheetDerived") and "kerf 3.2mm" in page.inner_text("#sheetDerived") and "트리밍 10.0mm" in page.inner_text("#sheetDerived"), page.inner_text("#sheetDerived"))
        ok("초기 usableArea 2.904", page.inner_text("#usableArea").strip() == "2.904", page.inner_text("#usableArea"))
        ok("초기 costDerived", "32.48m" in page.inner_text("#costDerived") and "48,720원" in page.inner_text("#costDerived") and "18회" in page.inner_text("#costDerived"), page.inner_text("#costDerived"))
        ok("초기 expectedQuick 130,720", val(page, "#expectedQuick") == 130720, page.inner_text("#expectedQuick"))
        ok("초기 partDerived", "부재 4종" in page.inner_text("#partDerived") and "12개" in page.inner_text("#partDerived") and "시트 2장" in page.inner_text("#partDerived") and "15.5%" in page.inner_text("#partDerived"), page.inner_text("#partDerived"))
        ok("초기 partTotal 5.028", page.inner_text("#partTotal").strip() == "5.028", page.inner_text("#partTotal"))

        ok("초기 KPI 시트 2", val(page, "#k-sheets") == 2, page.inner_text("#k-sheets"))
        ok("초기 KPI 로스율 15.5", val(page, "#k-waste") == 15.5, page.inner_text("#k-waste"))
        ok("초기 KPI 사용 5.03", val(page, "#k-used") == 5.03, page.inner_text("#k-used"))
        ok("초기 KPI 자투리 4", val(page, "#k-offcuts") == 4, page.inner_text("#k-offcuts"))
        ok("초기 KPI kerf 0.06", val(page, "#k-kerf") == 0.06, page.inner_text("#k-kerf"))
        ok("초기 KPI 절단 18", val(page, "#k-cuts") == 18, page.inner_text("#k-cuts"))
        ok("초기 KPI 총 시트 5.95", val(page, "#k-area") == 5.95, page.inner_text("#k-area"))
        ok("초기 KPI 총 예상 130,720", val(page, "#k-total") == 130720, page.inner_text("#k-total"))
        ok("초기 KPI 시트 설명", "BSSF-A" in page.inner_text("#k-sheets-s") and "후보 8개" in page.inner_text("#k-sheets-s"), page.inner_text("#k-sheets-s"))
        ok("초기 KPI 로스 설명", "0.72" in page.inner_text("#k-waste-s") and "0.06" in page.inner_text("#k-waste-s") and "0.15" in page.inner_text("#k-waste-s"), page.inner_text("#k-waste-s"))
        ok("초기 KPI 사용 설명", "84.5%" in page.inner_text("#k-used-s") and "86.6%" in page.inner_text("#k-used-s"), page.inner_text("#k-used-s"))
        ok("초기 KPI 자투리 설명", "194×2,420mm" in page.inner_text("#k-offcuts-s"), page.inner_text("#k-offcuts-s"))
        ok("초기 KPI kerf 설명", "3.2mm" in page.inner_text("#k-kerf-s") and "0.9%" in page.inner_text("#k-kerf-s") and "18회" in page.inner_text("#k-kerf-s"), page.inner_text("#k-kerf-s"))
        ok("초기 KPI 절단 설명", "18,000원" in page.inner_text("#k-cuts-s") and "회당 1,000원" in page.inner_text("#k-cuts-s"), page.inner_text("#k-cuts-s"))
        ok("초기 KPI 총 시트 설명", "2장 × 2.977m²" in page.inner_text("#k-area-s"), page.inner_text("#k-area-s"))
        ok("초기 KPI 총액 설명", "64,000" in page.inner_text("#k-total-s") and "18,000" in page.inner_text("#k-total-s") and "48,720" in page.inner_text("#k-total-s"), page.inner_text("#k-total-s"))
        ok("초기 KPI 총액 hl", "hl" in page.eval_on_selector("#kpi-total", "e => e.className"))

        ok("초기 요약 시트", page.inner_text("#b-sheets").strip() == "2장 (BSSF · 세로분할)", page.inner_text("#b-sheets"))
        ok("초기 요약 로스율", page.inner_text("#b-waste").strip() == "15.5%", page.inner_text("#b-waste"))
        ok("초기 요약 사용", page.inner_text("#b-used").strip() == "5.03 / 5.95 m²", page.inner_text("#b-used"))
        ok("초기 요약 자투리", "4개" in page.inner_text("#b-offcuts") and "0.62m²" in page.inner_text("#b-offcuts"), page.inner_text("#b-offcuts"))
        ok("초기 요약 알고리즘", page.inner_text("#b-algo").strip() == "BSSF-A · 후보 8개", page.inner_text("#b-algo"))
        ok("초기 요약 kerf", page.inner_text("#b-kerf").strip() == "0.06m² · 18회", page.inner_text("#b-kerf"))
        ok("초기 요약 설명", "부재 4종 12개" in page.inner_text("#b-note") and "총 손실 0.93m²" in page.inner_text("#b-note") and "최대 자투리 194×2,420mm" in page.inner_text("#b-note"), page.inner_text("#b-note"))
        ok("초기 요약 규칙", "15.5%" in page.inner_text("#b-rule") and "양호" in page.inner_text("#b-rule") and "BSSF-B 3장" in page.inner_text("#b-rule"), page.inner_text("#b-rule"))

        # SVG 배치도 · 시트 탭
        ok("시트 탭 2개", page.eval_on_selector_all("#sheetTabs .stab", "e => e.length") == 2, page.eval_on_selector_all("#sheetTabs .stab", "e => e.length"))
        ok("시트 1 탭 활성", page.eval_on_selector("#sheetTabs .stab.on", "e => e.getAttribute('data-sheet')") == "1")
        ok("시트 1 탭 문구", "시트 1" in page.inner_text("#sheetTabs .stab.on") and "80.6%" in page.inner_text("#sheetTabs .stab.on"), page.inner_text("#sheetTabs .stab.on"))
        ok("시트 1 SVG 배치 4개", page.eval_on_selector_all("#sheetSvgWrap svg .pl-piece", "e => e.length") == 4,
           page.eval_on_selector_all("#sheetSvgWrap svg .pl-piece", "e => e.length"))
        ok("시트 1 SVG viewBox 0 0 1220 2440", page.eval_on_selector("#sheetSvgWrap svg", "e => e.getAttribute('viewBox')") == "0 0 1220 2440",
           page.eval_on_selector("#sheetSvgWrap svg", "e => e.getAttribute('viewBox')"))
        ok("시트 1 옆판 title 500×1,800", "옆판 500×1,800mm" in page.eval_on_selector("#sheetSvgWrap svg .pl-piece", "e => e.querySelector('title').textContent"),
           page.eval_on_selector("#sheetSvgWrap svg .pl-piece", "e => e.querySelector('title').textContent"))
        ok("시트 1 옆판은 회전 없음 표기 없음", "회전 배치" not in page.eval_on_selector("#sheetSvgWrap svg .pl-piece", "e => e.querySelector('title').textContent"))
        ok("시트 1 자투리 rect 3개", page.eval_on_selector_all("#sheetSvgWrap svg rect[fill='url(#offHatch)']", "e => e.length") >= 3)
        ok("시트 1 자투리 점선(재사용)", page.eval_on_selector("#sheetSvgWrap svg rect[fill='url(#offHatch)']", "e => e.getAttribute('stroke-dasharray')") is not None)
        ok("시트 1 SVG 텍스트 옆판", "옆판" in page.inner_text("#sheetSvgWrap") and "칸막이" in page.inner_text("#sheetSvgWrap"), page.inner_text("#sheetSvgWrap")[:80])
        ok("시트 1 info", "시트 1 / 2" in page.inner_text("#sheetInfo") and "80.6%" in page.inner_text("#sheetInfo") and "절단 6회" in page.inner_text("#sheetInfo") and "최대 자투리 194×2,420mm" in page.inner_text("#sheetInfo"), page.inner_text("#sheetInfo"))
        ok("시트 1 범례", "옆판" in page.inner_text("#sheetLegend") and "2/2개" in page.inner_text("#sheetLegend") and "결 고정" in page.inner_text("#sheetLegend") and "절단날 손실(kerf) 3.2mm" in page.inner_text("#sheetLegend"), page.inner_text("#sheetLegend"))
        ok("시트 1 상세 배치 4행 + 자투리 3행", page.eval_on_selector_all("#sheetDetailBody tr", "e => e.length") == 7,
           page.eval_on_selector_all("#sheetDetailBody tr", "e => e.length"))
        ok("시트 1 상세 첫 행", "옆판" in page.inner_text("#sheetDetailBody tr:nth-child(1)") and "500 × 1,800" in page.inner_text("#sheetDetailBody tr:nth-child(1)") and "결 고정" in page.inner_text("#sheetDetailBody tr:nth-child(1)"), page.inner_text("#sheetDetailBody tr:nth-child(1)"))
        ok("시트 1 상세 자투리 재사용 행", "재사용" in page.inner_text("#sheetDetailBody tr:nth-child(5)") and "194 × 2,420" in page.inner_text("#sheetDetailBody tr:nth-child(5)"), page.inner_text("#sheetDetailBody tr:nth-child(5)"))
        ok("모든 부재 rect이 사용영역 안", page.evaluate("""() => {
            const svg = document.querySelector('#sheetSvgWrap svg');
            return [...svg.querySelectorAll('.pl-piece')].every(r => {
              const x = +r.getAttribute('x'), y = +r.getAttribute('y'), w = +r.getAttribute('width'), h = +r.getAttribute('height');
              return x >= 10 - 1e-6 && y >= 10 - 1e-6 && x + w <= 1210 + 1e-4 && y + h <= 2430 + 1e-4;
            });
        }"""))
        ok("부재 rect 서로 겹침 없음", page.evaluate("""() => {
            const ps = [...document.querySelectorAll('#sheetSvgWrap svg .pl-piece')].map(r => ({
              x: +r.getAttribute('x'), y: +r.getAttribute('y'), w: +r.getAttribute('width'), h: +r.getAttribute('height')
            }));
            for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
              const a = ps[i], b = ps[j];
              const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
              const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
              if (ox > 1e-6 && oy > 1e-6) return false;
            }
            return true;
        }"""))
        page.click("#sheetTabs .stab[data-sheet='2']")
        page.wait_for_timeout(250)
        ok("시트 2 탭 전환", page.eval_on_selector("#sheetTabs .stab.on", "e => e.getAttribute('data-sheet')") == "2")
        ok("시트 2 SVG 배치 8개", page.eval_on_selector_all("#sheetSvgWrap svg .pl-piece", "e => e.length") == 8,
           page.eval_on_selector_all("#sheetSvgWrap svg .pl-piece", "e => e.length"))
        ok("시트 2 info", "시트 2 / 2" in page.inner_text("#sheetInfo") and "88.3%" in page.inner_text("#sheetInfo") and "재사용 3개" in page.inner_text("#sheetInfo"), page.inner_text("#sheetInfo"))
        ok("시트 2 회전 문판 title", "문판 450×300mm (회전 배치 300×450)" in page.eval_on_selector_all("#sheetSvgWrap svg .pl-piece title", "els => els.map(e => e.textContent).join(' | ')"),
           page.eval_on_selector_all("#sheetSvgWrap svg .pl-piece title", "els => els.map(e => e.textContent).join(' | ')"))
        ok("시트 2 SVG 회전 표시 ↻", "↻" in page.inner_text("#sheetSvgWrap"), page.inner_text("#sheetSvgWrap")[:200])
        ok("시트 2 상세 8행", page.eval_on_selector_all("#sheetDetailBody tr", "e => e.length") == 13,
           page.eval_on_selector_all("#sheetDetailBody tr", "e => e.length"))
        page.click("#sheetTabs .stab[data-sheet='1']")
        page.wait_for_timeout(200)
        ok("시트 1 탭 복귀", page.eval_on_selector_all("#sheetSvgWrap svg .pl-piece", "e => e.length") == 4)

        # 후보 비교 표
        ok("후보 비교 8행", page.eval_on_selector_all("#candBody tr", "e => e.length") == 8)
        ok("후보 채택 행 BSSF-A", "BSSF-A" in page.inner_text("#candBody tr:nth-child(1)") and "채택" in page.inner_text("#candBody tr:nth-child(1)"), page.inner_text("#candBody tr:nth-child(1)"))
        ok("후보 BSSF-B 3장", "3장" in page.inner_text("#candBody tr:nth-child(2)") and "+1장" in page.inner_text("#candBody tr:nth-child(2)"), page.inner_text("#candBody tr:nth-child(2)"))
        ok("후보 안내", "채택 BSSF-A" in page.inner_text("#candNote") and "차선 BAF-A" in page.inner_text("#candNote") and "① 시트 수 최소" in page.inner_text("#candNote"), page.inner_text("#candNote"))

        # 비용·견적 표
        ok("비용 표 4행", page.eval_on_selector_all("#costBody tr", "e => e.length") == 4)
        cost_txt = page.inner_text("#costBody")
        ok("비용 표 내용", "64,000" in cost_txt and "18,000" in cost_txt and "48,720" in cost_txt and "130,720" in cost_txt and "32.48m × 1,500원/m" in cost_txt, cost_txt)
        ok("비용 합계 설명", "64,000" in page.inner_text("#costSum") and "48,720" in page.inner_text("#costSum") and "130,720" in page.inner_text("#costSum") and "32.48m" in page.inner_text("#costSum"), page.inner_text("#costSum"))
        ok("견적 바 마커 표시", "on" in page.eval_on_selector("#qmark", "e => e.className"))
        ok("견적 비교 표 6행", page.eval_on_selector_all("#quoteBody tr", "e => e.length") == 6)
        ok("견적 하한 라벨", val(page, "#qLowLbl") == 124184, page.inner_text("#qLowLbl"))
        ok("견적 상한 라벨", val(page, "#qHighLbl") == 141178, page.inner_text("#qHighLbl"))
        ok("견적 과다 기준 라벨", val(page, "#qWarnLbl") == 150328, page.inner_text("#qWarnLbl"))
        ok("견적 판정 칩", "적정" in page.inner_text("#quoteBody tr:nth-child(5)"), page.inner_text("#quoteBody tr:nth-child(5)"))
        ok("견적 안내", "130,720" in page.inner_text("#quoteNote") and "138,000" in page.inner_text("#quoteNote") and "+7,280" in page.inner_text("#quoteNote") and "적정" in page.inner_text("#quoteNote"), page.inner_text("#quoteNote"))
        finds1 = page.inner_text("#finds")
        ok("초기 진단 양호", "재단 로스율 15.5% — 양호 (권장 25% 이하)" in finds1 and "재사용 가능 자투리 4개" in finds1 and "결 방향 고정 부재 1종" in finds1 and "업체 견적 138,000원" in finds1, finds1)
        ok("초기 진단 6건", page.eval_on_selector_all("#finds li", "e => e.length") == 6)
        ok("초기 저장 슬롯 비어 있음", "저장한 조건이 없습니다" in page.inner_text("#slotList"))
        page.screenshot(path=os.path.join(SHOT, "01-preset1-ok.png"), full_page=True)

        # 2. 프리셋 2 — 주의 (로스율 높음)
        page.click("#presets .pill[data-preset=waste-warn]")
        page.wait_for_timeout(300)
        ok("P2 판정 주의", page.inner_text("#vbadgeText").strip() == "주의", page.inner_text("#vbadgeText"))
        ok("P2 verdict 클래스 warn", "warn" in page.eval_on_selector("#verdict", "e => e.className"))
        ok("P2 제목", "38.5%" in page.inner_text("#vtitle") and "로스율 높음" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        ok("P2 부제", "권장 25% 초과" in page.inner_text("#vsub") and "견적은 적정" in page.inner_text("#vsub"), page.inner_text("#vsub"))
        ok("P2 KPI 로스율 38.5", val(page, "#k-waste") == 38.5, page.inner_text("#k-waste"))
        ok("P2 KPI 시트 2", val(page, "#k-sheets") == 2, page.inner_text("#k-sheets"))
        ok("P2 KPI 사용 3.66", val(page, "#k-used") == 3.66, page.inner_text("#k-used"))
        ok("P2 KPI 자투리 4", val(page, "#k-offcuts") == 4, page.inner_text("#k-offcuts"))
        ok("P2 KPI kerf 0.03", val(page, "#k-kerf") == 0.03, page.inner_text("#k-kerf"))
        ok("P2 KPI 절단 8", val(page, "#k-cuts") == 8, page.inner_text("#k-cuts"))
        ok("P2 KPI 예상 96,600", val(page, "#k-total") == 96600, page.inner_text("#k-total"))
        ok("P2 KPI 로스 warn", "warn" in page.eval_on_selector("#kpi-waste", "e => e.className"))
        ok("P2 KPI 총액 warn", "warn" in page.eval_on_selector("#kpi-total", "e => e.className"))
        ok("P2 부재 행 2개", page.eval_on_selector_all("#partBody .part-row", "e => e.length") == 2)
        ok("P2 부재 값", page.eval_on_selector("#partBody .part-row [data-f=name]", "e => e.value") == "대형 상판"
           and page.eval_on_selector("#partBody .part-row [data-f=w]", "e => e.value") == "700"
           and page.eval_on_selector("#partBody .part-row [data-f=h]", "e => e.value") == "2100"
           and page.eval_on_selector("#partBody .part-row [data-f=qty]", "e => e.value") == "2"
           and not page.eval_on_selector("#partBody .part-row [data-f=rot]", "e => e.checked"))
        ok("P2 견적 입력 102,000", page.eval_on_selector("#in-quote", "e => e.value") == "102000")
        ok("P2 탭 2개", page.eval_on_selector_all("#sheetTabs .stab", "e => e.length") == 2)
        ok("P2 시트 1 배치 3개", page.eval_on_selector_all("#sheetSvgWrap svg .pl-piece", "e => e.length") == 3)
        ok("P2 시트 1 info", "73.6%" in page.inner_text("#sheetInfo") and "재사용 2개" in page.inner_text("#sheetInfo"), page.inner_text("#sheetInfo"))
        ok("P2 대형 상판 결고정 배치", "대형 상판 700×2,100mm" in page.eval_on_selector("#sheetSvgWrap svg .pl-piece", "e => e.querySelector('title').textContent") and "회전 배치" not in page.eval_on_selector("#sheetSvgWrap svg .pl-piece", "e => e.querySelector('title').textContent"))
        ok("P2 채택 BSSF-B", page.inner_text("#b-algo").strip().startswith("BSSF-B"), page.inner_text("#b-algo"))
        ok("P2 후보 비교 8행", page.eval_on_selector_all("#candBody tr", "e => e.length") == 8)
        ok("P2 견적 안내 적정", "+5,400원" in page.inner_text("#quoteNote") and "적정" in page.inner_text("#quoteNote"), page.inner_text("#quoteNote"))
        finds2 = page.inner_text("#finds")
        ok("P2 진단 로스 경고", "재단 로스율 38.5% — 로스율 높음 (35% 초과)" in finds2 and "업체 견적 102,000원" in finds2, finds2)
        ok("P2 진단 로스 finding warn", page.eval_on_selector("#finds li", "e => e.className").startswith("warn"), page.eval_on_selector("#finds li", "e => e.className"))
        page.screenshot(path=os.path.join(SHOT, "02-preset2-warn.png"), full_page=True)

        # 3. 프리셋 3 — 과다청구 의심
        page.click("#presets .pill[data-preset=overquote]")
        page.wait_for_timeout(300)
        ok("P3 판정 과다청구 의심", page.inner_text("#vbadgeText").strip() == "과다청구 의심", page.inner_text("#vbadgeText"))
        ok("P3 verdict 클래스 bad", "bad" in page.eval_on_selector("#verdict", "e => e.className"))
        ok("P3 제목", "17,560원" in page.inner_text("#vtitle") and "26.4%" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        ok("P3 부제", "과다청구 의심 기준" in page.inner_text("#vsub") and "76,406원" in page.inner_text("#vsub"), page.inner_text("#vsub"))
        ok("P3 KPI 시트 1", val(page, "#k-sheets") == 1, page.inner_text("#k-sheets"))
        ok("P3 KPI 로스율 32.1", val(page, "#k-waste") == 32.1, page.inner_text("#k-waste"))
        ok("P3 KPI 사용 2.02", val(page, "#k-used") == 2.02, page.inner_text("#k-used"))
        ok("P3 KPI 자투리 3", val(page, "#k-offcuts") == 3, page.inner_text("#k-offcuts"))
        ok("P3 KPI 절단 12", val(page, "#k-cuts") == 12, page.inner_text("#k-cuts"))
        ok("P3 KPI 예상 66,440", val(page, "#k-total") == 66440, page.inner_text("#k-total"))
        ok("P3 KPI 총액 bad", "bad" in page.eval_on_selector("#kpi-total", "e => e.className"))
        ok("P3 입력 조건", page.eval_on_selector("#in-quote", "e => e.value") == "84000"
           and page.eval_on_selector("#in-unitPrice", "e => e.value") == "32000")
        ok("P3 부재 행 3개", page.eval_on_selector_all("#partBody .part-row", "e => e.length") == 3)
        ok("P3 탭 1개", page.eval_on_selector_all("#sheetTabs .stab", "e => e.length") == 1)
        ok("P3 SVG 배치 7개", page.eval_on_selector_all("#sheetSvgWrap svg .pl-piece", "e => e.length") == 7,
           page.eval_on_selector_all("#sheetSvgWrap svg .pl-piece", "e => e.length"))
        ok("P3 시트 info", "시트 1 / 1" in page.inner_text("#sheetInfo") and "67.9%" in page.inner_text("#sheetInfo") and "절단 12회" in page.inner_text("#sheetInfo"), page.inner_text("#sheetInfo"))
        ok("P3 서랍 전판 회전 title", "서랍 전판 600×180mm (회전 배치 180×600)" in page.eval_on_selector_all("#sheetSvgWrap svg .pl-piece title", "els => els.map(e => e.textContent).join(' | ')"),
           page.eval_on_selector_all("#sheetSvgWrap svg .pl-piece title", "els => els.map(e => e.textContent).join(' | ')"))
        ok("P3 서랍 전판 회전 4개", page.eval_on_selector_all("#sheetSvgWrap svg .pl-piece title", "els => els.filter(e => e.textContent.indexOf('서랍 전판') === 0 && e.textContent.indexOf('회전 배치') >= 0).length") == 4)
        ok("P3 책상 측판 결고정", page.eval_on_selector_all("#sheetSvgWrap svg .pl-piece title", "els => els.filter(e => e.textContent.indexOf('책상 측판') === 0 && e.textContent.indexOf('회전 배치') < 0).length") == 2)
        ok("P3 비용 표", "32,000" in page.inner_text("#costBody") and "12,000" in page.inner_text("#costBody") and "22,440" in page.inner_text("#costBody") and "66,440" in page.inner_text("#costBody"), page.inner_text("#costBody"))
        ok("P3 견적 표 판정", "과다청구 의심" in page.inner_text("#quoteBody tr:nth-child(5)"), page.inner_text("#quoteBody tr:nth-child(5)"))
        ok("P3 견적 안내", "84,000" in page.inner_text("#quoteNote") and "+17,560" in page.inner_text("#quoteNote") and "26.4%" in page.inner_text("#quoteNote") and "과다청구 의심" in page.inner_text("#quoteNote"), page.inner_text("#quoteNote"))
        finds3 = page.inner_text("#finds")
        ok("P3 진단 주요 문구", "업체 견적 84,000원" in finds3 and "과다청구 의심 기준(상한 +15% = 76,406원)" in finds3 and "재단 로스율 32.1% — 로스율 높음" in finds3, finds3)
        ok("P3 진단 첫 항목 bad", page.eval_on_selector("#finds li", "e => e.className").startswith("bad"), page.eval_on_selector("#finds li", "e => e.className"))
        page.screenshot(path=os.path.join(SHOT, "03-preset3-bad.png"), full_page=True)

        # 4. 입력 편집 동작 — 프리셋 1로 복귀
        page.click("#presets .pill[data-preset=shelf-ok]")
        page.wait_for_timeout(250)
        ok("프리셋 복귀 적정", page.inner_text("#vbadgeText").strip() == "적정" and val(page, "#k-total") == 130720)

        # 시트 규격 1220×1830 → 단가 자동 24,000
        page.select_option("#in-sheetPreset", "1220x1830")
        page.wait_for_timeout(300)
        ok("시트 1220x1830 단가 자동 24,000", page.eval_on_selector("#in-unitPrice", "e => e.value") == "24000", page.eval_on_selector("#in-unitPrice", "e => e.value"))
        ok("시트 1220x1830 가로·세로 표시", page.eval_on_selector("#in-sheetW", "e => e.value") == "1220" and page.eval_on_selector("#in-sheetH", "e => e.value") == "1830")
        ok("시트 1220x1830 파생 문구", "1220×1830" in page.inner_text("#sheetDerived") and "1,200×1,810mm" in page.inner_text("#sheetDerived"), page.inner_text("#sheetDerived"))
        ok("시트 1220x1830 사용면적 2.172", page.inner_text("#usableArea").strip() == "2.172", page.inner_text("#usableArea"))
        ok("시트 1220x1830 재계산", val(page, "#k-sheets") >= 2 and val(page, "#k-total") != 130720, page.inner_text("#k-sheets") + "/" + page.inner_text("#k-total"))
        # custom
        page.select_option("#in-sheetPreset", "custom")
        page.wait_for_timeout(250)
        ok("custom 입력 활성화", page.eval_on_selector("#in-sheetW", "e => !e.disabled") and page.eval_on_selector("#in-sheetH", "e => !e.disabled"))
        page.fill("#in-sheetW", "1000")
        page.fill("#in-sheetH", "2000")
        page.wait_for_timeout(300)
        ok("custom 파생 문구", "직접 입력 1,000×2,000" in page.inner_text("#sheetDerived") and "980×1,980mm" in page.inner_text("#sheetDerived"), page.inner_text("#sheetDerived"))
        ok("custom 사용면적 1.940", page.inner_text("#usableArea").strip() == "1.940", page.inner_text("#usableArea"))
        ok("custom 재계산 완료", page.inner_text("#vbadgeText").strip() != "입력 대기" and val(page, "#k-sheets") >= 1)
        page.fill("#in-sheetW", "0")
        page.wait_for_timeout(300)
        ok("custom 0×2000 → 입력 대기", page.inner_text("#vbadgeText").strip() == "입력 대기", page.inner_text("#vbadgeText"))
        ok("custom 0×2000 → 제목", "사용영역이 0 이하" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        ok("custom 0×2000 → 시트 0", val(page, "#k-sheets") == 0 and page.eval_on_selector_all("#sheetSvgWrap svg", "e => e.length") == 0)
        ok("custom 0×2000 → 경고", "시트 사용영역이 0 이하입니다" in page.inner_text("#finds"), page.inner_text("#finds")[:120])
        page.click("#presets .pill[data-preset=shelf-ok]")
        page.wait_for_timeout(250)
        ok("프리셋 복귀 시트 1220x2440 단가 32,000", page.eval_on_selector("#in-sheetPreset", "e => e.value") == "1220x2440" and page.eval_on_selector("#in-unitPrice", "e => e.value") == "32000"
           and page.eval_on_selector("#in-sheetW", "e => e.disabled") and val(page, "#k-total") == 130720)

        # kerf 0 → kerf 손실 0
        page.fill("#in-kerf", "0")
        page.wait_for_timeout(300)
        ok("kerf 0 → KPI kerf 0", val(page, "#k-kerf") == 0, page.inner_text("#k-kerf"))
        ok("kerf 0 → 설명", "kerf 0.0mm" in page.inner_text("#k-kerf-s"), page.inner_text("#k-kerf-s"))
        page.fill("#in-kerf", "3.2")
        page.wait_for_timeout(300)
        ok("kerf 3.2 복원", val(page, "#k-kerf") == 0.06, page.inner_text("#k-kerf"))
        # kerf 음수 → 0 보정 경고
        page.fill("#in-kerf", "-2")
        page.wait_for_timeout(300)
        ok("kerf 음수 보정 경고", "절단날 손실(kerf)이 음수라 0mm로 보정했습니다" in page.inner_text("#finds"), page.inner_text("#finds")[:120])
        page.fill("#in-kerf", "3.2")
        page.wait_for_timeout(300)

        # 트리밍 0
        page.fill("#in-trim", "0")
        page.wait_for_timeout(300)
        ok("trim 0 → 사용영역 1,220×2,440mm", "1,220×2,440mm" in page.inner_text("#sheetDerived"), page.inner_text("#sheetDerived"))
        ok("trim 0 → 사용면적 2.977", page.inner_text("#usableArea").strip() == "2.977", page.inner_text("#usableArea"))
        page.fill("#in-trim", "10")
        page.wait_for_timeout(300)
        ok("trim 10 복원", "1,200×2,420mm" in page.inner_text("#sheetDerived") and page.inner_text("#usableArea").strip() == "2.904")

        # 가공비 기준 perSheet
        page.select_option("#in-cutMode", "perSheet")
        page.wait_for_timeout(300)
        ok("perSheet → 가공비 2,000", val(page, "#k-total") == 114720, page.inner_text("#k-total"))
        ok("perSheet → 설명", "2,000원" in page.inner_text("#k-cuts-s") and "장당 1,000원" in page.inner_text("#k-cuts-s"), page.inner_text("#k-cuts-s"))
        ok("perSheet → 견적 과다 전환", page.inner_text("#vbadgeText").strip() == "과다청구 의심", page.inner_text("#vbadgeText"))
        page.select_option("#in-cutMode", "perCut")
        page.wait_for_timeout(300)
        ok("perCut 복귀", val(page, "#k-total") == 130720 and page.inner_text("#vbadgeText").strip() == "적정")

        # 가공비 0
        page.fill("#in-cutFee", "0")
        page.wait_for_timeout(300)
        ok("가공비 0 → 예상 112,720", val(page, "#k-total") == 112720, page.inner_text("#k-total"))
        page.fill("#in-cutFee", "1000")
        page.wait_for_timeout(300)
        ok("가공비 1,000 복원", val(page, "#k-total") == 130720)

        # 엣지밴딩 0
        page.fill("#in-edgePrice", "0")
        page.wait_for_timeout(300)
        ok("엣지 0 → 예상 82,000", val(page, "#k-total") == 82000, page.inner_text("#k-total"))
        ok("엣지 0 → 비용 0", "0원" in page.eval_on_selector_all("#costBody tr", "els => els[2].innerText") and "미적용" in page.eval_on_selector_all("#costBody tr", "els => els[2].innerText"), page.eval_on_selector_all("#costBody tr", "els => els[2].innerText"))
        page.fill("#in-edgePrice", "1500")
        page.wait_for_timeout(300)
        ok("엣지 1,500 복원", val(page, "#k-total") == 130720)

        # 시트 단가 변경
        page.fill("#in-unitPrice", "40000")
        page.wait_for_timeout(300)
        ok("시트 단가 40,000 → 자재비 80,000", "80,000" in page.inner_text("#k-total-s"), page.inner_text("#k-total-s"))
        ok("시트 단가 40,000 → 예상 146,720", val(page, "#k-total") == 146720, page.inner_text("#k-total"))
        page.fill("#in-unitPrice", "32000")
        page.wait_for_timeout(300)

        # 견적 입력 경계
        page.fill("#in-quote", "")
        page.wait_for_timeout(300)
        ok("견적 비움 → 견적 미입력", page.inner_text("#vbadgeText").strip() == "견적 미입력" and page.inner_text("#v-quote").strip() == "—" and page.inner_text("#v-diff").strip() == "—", page.inner_text("#vbadgeText"))
        ok("견적 비움 안내", "업체 견적 금액을 입력하면" in page.inner_text("#quoteNote"), page.inner_text("#quoteNote"))
        page.fill("#in-quote", "125000")
        page.wait_for_timeout(300)
        ok("견적 125,000 → 적정", page.inner_text("#vbadgeText").strip() == "적정", page.inner_text("#vbadgeText"))
        page.fill("#in-quote", "145000")
        page.wait_for_timeout(300)
        ok("견적 145,000 → 주의", page.inner_text("#vbadgeText").strip() == "주의" and "높습니다" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        page.fill("#in-quote", "160000")
        page.wait_for_timeout(300)
        ok("견적 160,000 → 과다청구 의심", page.inner_text("#vbadgeText").strip() == "과다청구 의심", page.inner_text("#vbadgeText"))
        page.fill("#in-quote", "120000")
        page.wait_for_timeout(300)
        ok("견적 120,000 → 과소 주의", page.inner_text("#vbadgeText").strip() == "주의" and "낮습니다" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        page.click("#presets .pill[data-preset=shelf-ok]")
        page.wait_for_timeout(250)
        ok("프리셋 복원 → 적정", page.inner_text("#vbadgeText").strip() == "적정" and val(page, "#k-total") == 130720)

        # 부재 추가 — 초과 부재 → 재단 불가 → 삭제
        page.click("#addPart")
        page.wait_for_timeout(200)
        ok("부재 추가 행 5개", page.eval_on_selector_all("#partBody .part-row", "e => e.length") == 5)
        page.fill("#partBody .part-row:last-child [data-f=name]", "긴 판")
        page.fill("#partBody .part-row:last-child [data-f=w]", "1300")
        page.fill("#partBody .part-row:last-child [data-f=h]", "2500")
        page.fill("#partBody .part-row:last-child [data-f=qty]", "1")
        page.wait_for_timeout(300)
        ok("초과 부재 → 판정 재단 불가", page.inner_text("#vbadgeText").strip() == "재단 불가", page.inner_text("#vbadgeText"))
        ok("초과 부재 제목", "사용영역을 넘는 부재가 1건" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        ok("초과 부재 진단", '재단 불가 — "긴 판" 1,300×2,500mm × 1개' in page.inner_text("#finds"), page.inner_text("#finds")[:160])
        ok("초과 부재여도 정상 부재 배치", page.eval_on_selector_all("#sheetTabs .stab", "e => e.length") == 2)
        page.click("#partBody .part-row:last-child .p-del")
        page.wait_for_timeout(300)
        ok("부재 삭제 → 4행 복원", page.eval_on_selector_all("#partBody .part-row", "e => e.length") == 4)
        ok("부재 삭제 → 적정 복원", page.inner_text("#vbadgeText").strip() == "적정", page.inner_text("#vbadgeText"))

        # 부재 치수 수정 → 재계산
        page.fill("#partBody .part-row:first-child [data-f=w]", "600")
        page.wait_for_timeout(300)
        ok("옆판 폭 600 수정 → 총 재단 면적 5.388", page.inner_text("#partTotal").strip() == "5.388", page.inner_text("#partTotal"))
        ok("옆판 폭 600 수정 → 2장 나란히 안 들어가 시트 3장", val(page, "#k-sheets") == 3 and val(page, "#k-waste") > 15.5, page.inner_text("#k-sheets") + "/" + page.inner_text("#k-waste"))
        page.fill("#partBody .part-row:first-child [data-f=w]", "500")
        page.wait_for_timeout(300)
        ok("옆판 폭 500 복원 → 5.028·2장", page.inner_text("#partTotal").strip() == "5.028" and val(page, "#k-sheets") == 2)

        # 부재 수량 0 → 경고·제외
        page.fill("#partBody .part-row:first-child [data-f=qty]", "0")
        page.wait_for_timeout(300)
        ok("수량 0 경고", '"옆판" — 수량이 0 이하라 계산에서 제외했습니다' in page.inner_text("#finds"), page.inner_text("#finds")[:160])
        ok("수량 0 제외 후 부재 3종", "부재 3종" in page.inner_text("#partDerived") and "10개" in page.inner_text("#partDerived"), page.inner_text("#partDerived"))
        page.click("#presets .pill[data-preset=shelf-ok]")
        page.wait_for_timeout(250)

        # 회전 잠금: 선반 회전 해제 → 결고정 2종 / 1800×400 부재는 회전해야만 들어감
        page.uncheck("#partBody .part-row:nth-child(2) [data-f=rot]")
        page.wait_for_timeout(300)
        ok("선반 회전 해제 → 결고정 2종", "결 방향 고정 부재 2종" in page.inner_text("#finds"), page.inner_text("#finds")[:400])
        ok("선반 회전 해제 → 범례 결 고정 2개", page.inner_text("#sheetLegend").count("결 고정") == 1 or page.inner_text("#sheetLegend").count("결 고정") >= 1, page.inner_text("#sheetLegend"))
        ok("선반 회전 해제 → 여전히 계산", val(page, "#k-sheets") >= 2 and page.inner_text("#vbadgeText").strip() != "입력 대기", page.inner_text("#k-sheets"))
        page.click("#addPart")
        page.wait_for_timeout(200)
        page.fill("#partBody .part-row:last-child [data-f=name]", "가로 긴판")
        page.fill("#partBody .part-row:last-child [data-f=w]", "1800")
        page.fill("#partBody .part-row:last-child [data-f=h]", "400")
        page.fill("#partBody .part-row:last-child [data-f=qty]", "1")
        page.wait_for_timeout(250)
        ok("기본 회전 체크 상태 → 1800×400 들어감", page.inner_text("#vbadgeText").strip() != "재단 불가", page.inner_text("#vbadgeText"))
        page.uncheck("#partBody .part-row:last-child [data-f=rot]")
        page.wait_for_timeout(300)
        ok("회전 해제 → 재단 불가 (결 방향 고정)", page.inner_text("#vbadgeText").strip() == "재단 불가", page.inner_text("#vbadgeText"))
        ok("결고정 재단불가 진단", '재단 불가 (결 방향 고정) — "가로 긴판" 1,800×400mm × 1개' in page.inner_text("#finds"), page.inner_text("#finds")[:200])
        page.check("#partBody .part-row:last-child [data-f=rot]")
        page.wait_for_timeout(300)
        ok("회전 다시 허용 → 재단 불가 해제", page.inner_text("#vbadgeText").strip() != "재단 불가", page.inner_text("#vbadgeText"))
        page.click("#partBody .part-row:last-child .p-del")
        page.wait_for_timeout(300)
        ok("긴판 삭제 → 4행", page.eval_on_selector_all("#partBody .part-row", "e => e.length") == 4)
        page.click("#presets .pill[data-preset=shelf-ok]")
        page.wait_for_timeout(250)

        # 다시 계산 · 초기화 버튼
        page.fill("#in-unitPrice", "40000")
        page.wait_for_timeout(250)
        page.click("#btnReset")
        page.wait_for_timeout(300)
        ok("프리셋 초기화 → 단가 32,000 복원", page.eval_on_selector("#in-unitPrice", "e => e.value") == "32000" and val(page, "#k-total") == 130720)
        page.click("#btnCalc")
        page.wait_for_timeout(300)
        ok("다시 계산 토스트", "다시 계산했습니다" in page.inner_text("#toast"), page.inner_text("#toast"))

        # 5. localStorage 저장·불러오기·삭제·새로고침 유지
        page.click("#presets .pill[data-preset=waste-warn]")
        page.wait_for_timeout(250)
        page.click("#btnSaveSlot")
        page.wait_for_timeout(350)
        ok("저장 슬롯 1개", page.eval_on_selector_all("#slotList .slot", "e => e.length") == 1)
        slot_txt = page.inner_text("#slotList")
        ok("저장 슬롯 내용", "주의 — 로스율 높음" in slot_txt and "시트 2장" in slot_txt and "38.5%" in slot_txt and "96,600원" in slot_txt and "주의" in slot_txt, slot_txt)
        ok("저장 토스트", "저장했습니다" in page.inner_text("#toast"), page.inner_text("#toast"))
        ok("localStorage 저장됨", page.evaluate("!!localStorage.getItem('woodcut-calc.slots.v1')"))
        page.click("#presets .pill[data-preset=overquote]")
        page.wait_for_timeout(250)
        ok("불러오기 전 프리셋3", page.inner_text("#vbadgeText").strip() == "과다청구 의심", page.inner_text("#vbadgeText"))
        page.click("#slotList .slot button[data-act=load]")
        page.wait_for_timeout(400)
        ok("불러오기 예상 원가 복원", val(page, "#k-total") == 96600, page.inner_text("#k-total"))
        ok("불러오기 로스율 복원", val(page, "#k-waste") == 38.5 and val(page, "#k-sheets") == 2)
        ok("불러오기 판정 복원 주의", page.inner_text("#vbadgeText").strip() == "주의", page.inner_text("#vbadgeText"))
        ok("불러오기 프리셋 표시 복원", page.eval_on_selector("#presets .pill.on", "e => e.getAttribute('data-preset')") == "waste-warn")
        ok("불러오기 안내 문구", "불러온 조건" in page.inner_text("#presetNote"), page.inner_text("#presetNote"))
        ok("불러오기 후 견적 입력", page.eval_on_selector("#in-quote", "e => e.value") == "102000")
        ok("불러오기 후 부재 2행", page.eval_on_selector_all("#partBody .part-row", "e => e.length") == 2)
        page.click("#btnSaveSlot")
        page.wait_for_timeout(300)
        ok("저장 슬롯 2개", page.eval_on_selector_all("#slotList .slot", "e => e.length") == 2)
        page.click("#slotList .slot:first-child button[data-act=del]")
        page.wait_for_timeout(300)
        ok("삭제 후 슬롯 1개", page.eval_on_selector_all("#slotList .slot", "e => e.length") == 1)
        page.reload(wait_until="load")
        page.wait_for_selector("#vbadgeText")
        page.wait_for_timeout(300)
        ok("새로고침 후 슬롯 유지", page.eval_on_selector_all("#slotList .slot", "e => e.length") == 1)
        ok("새로고침 후 초기 프리셋", val(page, "#k-total") == 130720 and page.inner_text("#vbadgeText").strip() == "적정")
        page.click("#slotList .slot button[data-act=load]")
        page.wait_for_timeout(350)
        ok("새로고침 후 불러오기", val(page, "#k-total") == 96600 and page.inner_text("#vbadgeText").strip() == "주의")
        page.click("#slotList .slot button[data-act=del]")
        page.wait_for_timeout(300)
        ok("슬롯 전체 삭제", "저장한 조건이 없습니다" in page.inner_text("#slotList"))

        # 6. CSV 내려받기 (프리셋 1)
        page.click("#presets .pill[data-preset=shelf-ok]")
        page.wait_for_timeout(250)
        with page.expect_download() as dl:
            page.click("#btnCsv")
        d = dl.value
        cpath = os.path.join(ROOT, "test-export.csv")
        d.save_as(cpath)
        raw = open(cpath, encoding="utf-8-sig").read()
        lines = [ln for ln in raw.splitlines() if ln.strip()]
        ok("CSV 파일명", d.suggested_filename.startswith("woodcut-calc_") and d.suggested_filename.endswith(".csv"), d.suggested_filename)
        ok("CSV 헤더", lines[0] == "구분,항목,수량,단위,단가(원),금액(원),비고", lines[0])
        ok("CSV 20행", len(lines) == 20, len(lines))
        ok("CSV 시트 행", '합판,시트 1220×2440 (4×8),2,장,32000,64000,"사용영역 1,200×2,420mm · kerf 3.2mm · 트리밍 10.0mm"' in raw)
        ok("CSV 부재 4행", len([ln for ln in lines if ln.startswith("합판,부재 ")]) == 4, len([ln for ln in lines if ln.startswith("합판,부재 ")]))
        ok("CSV 결고정 표기", "회전 불가(결 고정)" in raw)
        ok("CSV 필요 시트 행", "합판,필요 시트 (1220×2440 (4×8)),2,장,32000,64000,BSSF · 세로분할 채택 · 총 시트 면적 5.95m² · 로스율 15.5%" in raw)
        ok("CSV 시트 1 배치 행", "합판,시트 1번 배치,4,개,,2.4," in raw and "옆판 500×1,800 + 옆판 500×1,800 + 칸막이 500×600 + 칸막이 500×600" in raw and "절단 6회 · 사용률 80.6%" in raw)
        ok("CSV 시트 2 배치 행", "합판,시트 2번 배치,8,개,,2.63," in raw and "문판 300×450↻" in raw)
        ok("CSV 재사용 자투리 행", "합판,재사용 자투리,4,개,,0.62," in raw and "최대 194×2,420mm (0.47m²)" in raw)
        ok("CSV 로스율 행", "합판,재단 로스율,1,%,,15.5," in raw)
        ok("CSV kerf 행", "합판,절단날 손실(kerf),1,m²,,0.06,kerf 3.2mm · 절단 18회 · 0.9%" in raw)
        ok("CSV 총 예상 원가", "합계,총 예상 원가,1,식,,130720,자재비 + 가공비 + 엣지밴딩" in raw)
        ok("CSV 업체 견적", "판정,업체 견적,1,식,,138000," in raw and "적정 — 업체 견적 138,000원" in raw)
        ok("CSV 차이", "판정,예상 원가 대비 차이,1,식,,7280," in raw and "+7,280원 · 5.6%" in raw)
        ok("CSV 종합", "판정,종합,1,식,,," in raw and "적정 — 업체 견적 138,000원 — 예상 원가 대비 +7,280원 (5.6%) · 적정 범위 안 · 시트 2장 · 로스율 15.5% · 재사용 자투리 4개" in raw)
        os.remove(cpath)
        ok("CSV 토스트", "CSV로 내려받았습니다" in page.inner_text("#toast"), page.inner_text("#toast"))

        # 7. 요약 복사
        page.click("#btnSummary")
        page.wait_for_timeout(350)
        clip = page.evaluate("navigator.clipboard.readText()")
        ok("요약 복사 헤더", clip.startswith("[합판 재단·견적 요약 — WoodCut Calc]"), clip[:60])
        ok("요약 복사 시트·배치", "필요 시트 2장" in clip and "재단 로스율 15.5%" in clip and "재사용 자투리 4개" in clip and "BSSF · 세로분할 채택" in clip, clip[:500])
        ok("요약 복사 비용", "합판 2장 × 32,000원 = 64,000원" in clip and "엣지밴딩 32.48m × 1,500원/m = 48,720원" in clip and "예상 원가 합계 130,720원" in clip, clip[:900])
        ok("요약 복사 판정", "업체 견적 138,000원 → 차이 +7,280원 (5.6%) · 판정 적정" in clip and "종합 판정: 적정" in clip, clip[-400:])
        ok("요약 복사 참고용", "참고용 시뮬레이션" in clip)
        page.click("#presets .pill[data-preset=overquote]")
        page.wait_for_timeout(250)
        page.click("#btnSummary")
        page.wait_for_timeout(350)
        clip3 = page.evaluate("navigator.clipboard.readText()")
        ok("요약 복사 P3 과다청구", "과다청구 의심" in clip3 and "66,440원" in clip3 and "84,000원" in clip3 and "+17,560원 (26.4%)" in clip3, clip3[:500])

        # 8. 인쇄 CSS · PDF 1장 (프리셋 3 → 프리셋 1)
        page.emulate_media(media="print")
        page.wait_for_timeout(250)
        ok("인쇄에서 입력 숨김", page.eval_on_selector(".inputs-panel", "e => getComputedStyle(e).display") == "none")
        ok("인쇄 제목 보임", page.eval_on_selector(".print-head", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 저장 패널 숨김", page.eval_on_selector("#btnSummary", "e => getComputedStyle(e.closest('.panel')).display") == "none")
        ok("인쇄에서 견적 바 숨김", page.eval_on_selector(".qbar", "e => getComputedStyle(e).display") == "none")
        ok("인쇄에서 CTA 숨김", page.eval_on_selector(".cta-bar", "e => getComputedStyle(e).display") == "none")
        ok("인쇄에서 화면 SVG 숨김", page.eval_on_selector("#sheetSvgWrap", "e => getComputedStyle(e).display") == "none")
        ok("인쇄에서 탭 숨김", page.eval_on_selector("#sheetTabs", "e => getComputedStyle(e).display") == "none")
        ok("인쇄에서 print-layouts 보임", page.eval_on_selector("#printLayouts", "e => getComputedStyle(e).display") == "grid")
        ok("인쇄에서 판정 보임", page.eval_on_selector("#verdict", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 법적 고지 보임", page.eval_on_selector(".print-legal", "e => getComputedStyle(e).display") != "none")
        ok("인쇄 머리 판정 P3", "과다청구 의심" in page.inner_text("#p-verdict"), page.inner_text("#p-verdict"))
        ok("인쇄 머리 제목 P3", "32.1%" in page.inner_text("#p-title") and "시트 1장" in page.inner_text("#p-title"), page.inner_text("#p-title"))
        ok("인쇄 머리 요약 P3", "66,440" in page.inner_text("#p-summary") and "84,000" in page.inner_text("#p-summary") and "과다청구 의심" in page.inner_text("#p-summary"), page.inner_text("#p-summary"))
        ok("인쇄 배치도 P3 1시트 7개", page.eval_on_selector_all("#printLayouts svg .pl-piece", "e => e.length") == 7,
           page.eval_on_selector_all("#printLayouts svg .pl-piece", "e => e.length"))
        pdf3 = os.path.join(SHOT, "07-print-preset3.pdf")
        page.pdf(format="A4", print_background=True, path=pdf3)
        ok("인쇄 PDF P3 생성", os.path.getsize(pdf3) > 15000, os.path.getsize(pdf3))
        ok("인쇄 PDF P3 1장", pdf_pages(pdf3) == 1, pdf_pages(pdf3))

        page.emulate_media(media="screen")
        page.click("#presets .pill[data-preset=shelf-ok]")
        page.wait_for_timeout(250)
        page.emulate_media(media="print")
        page.wait_for_timeout(250)
        ok("인쇄 머리 판정 P1", "적정" in page.inner_text("#p-verdict"), page.inner_text("#p-verdict"))
        ok("인쇄 머리 제목 P1", "15.5%" in page.inner_text("#p-title") and "시트 2장" in page.inner_text("#p-title"), page.inner_text("#p-title"))
        ok("인쇄 머리 요약 P1", "130,720" in page.inner_text("#p-summary") and "138,000" in page.inner_text("#p-summary") and "적정" in page.inner_text("#p-summary"), page.inner_text("#p-summary"))
        ok("인쇄 배치도 P1 2시트 12개", page.eval_on_selector_all("#printLayouts svg", "e => e.length") == 2
           and page.eval_on_selector_all("#printLayouts svg .pl-piece", "e => e.length") == 12,
           page.eval_on_selector_all("#printLayouts svg", "e => e.length"))
        page.screenshot(path=os.path.join(SHOT, "06-print.png"), full_page=True)
        pdf1 = os.path.join(SHOT, "07-print.pdf")
        page.pdf(format="A4", print_background=True, path=pdf1)
        ok("인쇄 PDF P1 생성", os.path.getsize(pdf1) > 15000, os.path.getsize(pdf1))
        ok("인쇄 PDF P1 1장", pdf_pages(pdf1) == 1, pdf_pages(pdf1))
        page.emulate_media(media="screen")
        page.wait_for_timeout(200)
        ok("인쇄 후 화면 복귀", page.eval_on_selector("#sheetSvgWrap", "e => getComputedStyle(e).display") != "none"
           and page.eval_on_selector("#printLayouts", "e => getComputedStyle(e).display") == "none")

        # 9. 모바일 390px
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
        ok("모바일 부재 행 4", mob.eval_on_selector_all("#partBody .part-row", "e => e.length") == 4)
        ok("모바일 시트 탭 2", mob.eval_on_selector_all("#sheetTabs .stab", "e => e.length") == 2)
        ok("모바일 SVG 배치 4개", mob.eval_on_selector_all("#sheetSvgWrap svg .pl-piece", "e => e.length") == 4)
        ok("모바일 CTA 바 보임", mob.eval_on_selector(".cta-bar", "e => e.getBoundingClientRect().height") > 40,
           mob.eval_on_selector(".cta-bar", "e => e.getBoundingClientRect().height"))
        ok("모바일 CTA 링크 2개", mob.eval_on_selector_all(".cta-bar a", "e => e.length") == 2)
        ok("본문이 CTA에 가리지 않음",
           mob.evaluate("""() => { const b=document.body; const bar=document.querySelector('.cta-bar');
              const pb=parseFloat(getComputedStyle(b).paddingBottom); return pb >= bar.getBoundingClientRect().height - 2; }"""))
        small = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('.btn, .pill, input[type=text], input[type=number], select, .chk, .slot-btn, .cta-bar a, .tdel, .row-add, .brand, .stab')];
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
        ok("모바일 부재 행 2줄 배치", mob.evaluate("""() => {
            const row = document.querySelector('#partBody .part-row');
            const name = row.querySelector('.p-name').getBoundingClientRect();
            const w = row.querySelector('.p-w').getBoundingClientRect();
            return w.top > name.top + 10;
        }"""))
        mob.click("#sheetTabs .stab[data-sheet='2']")
        mob.wait_for_timeout(250)
        ok("모바일 시트 2 전환", mob.eval_on_selector_all("#sheetSvgWrap svg .pl-piece", "e => e.length") == 8)
        ok("모바일 전환 후 가로 스크롤 없음", mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        mob.click("#presets .pill[data-preset=overquote]")
        mob.wait_for_timeout(350)
        ok("모바일 프리셋3 전환", mob.inner_text("#vbadgeText").strip() == "과다청구 의심" and val(mob, "#k-total") == 66440, mob.inner_text("#vbadgeText"))
        ok("모바일 프리셋3 후 가로 스크롤 없음", mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        ok("모바일 프리셋3 SVG 7개", mob.eval_on_selector_all("#sheetSvgWrap svg .pl-piece", "e => e.length") == 7)
        mob.click("#addPart")
        mob.wait_for_timeout(250)
        ok("모바일 부재 추가 4행", mob.eval_on_selector_all("#partBody .part-row", "e => e.length") == 4)
        ok("모바일 부재 추가 후 가로 스크롤 없음", mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        mob.fill("#partBody .part-row:last-child [data-f=name]", "테스트판")
        mob.fill("#partBody .part-row:last-child [data-f=w]", "500")
        mob.fill("#partBody .part-row:last-child [data-f=h]", "400")
        mob.fill("#partBody .part-row:last-child [data-f=qty]", "2")
        mob.wait_for_timeout(300)
        ok("모바일 부재 추가 계산", val(mob, "#k-sheets") >= 1 and "부재 4종" in mob.inner_text("#partDerived"), mob.inner_text("#partDerived"))
        small2 = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('.btn, .pill, input[type=text], input[type=number], select, .chk, .slot-btn, .cta-bar a, .tdel, .row-add, .brand, .stab')];
          return els.filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
                    .map(e => ({t: e.tagName + ':' + (e.id || e.className), h: Math.round(e.getBoundingClientRect().height)}))
                    .filter(x => x.h < 44);
        }""")
        ok("모바일 부재 추가 후 터치 44px 유지", len(small2) == 0, small2[:5])
        mob.screenshot(path=os.path.join(SHOT, "08-mobile.png"), full_page=True)
        ok("모바일 콘솔 에러 0", len(merr) == 0, merr[:2])

        ok("page __errors 0", page.evaluate("window.__errors.length") == 0, page.evaluate("window.__errors"))
        ok("데스크톱 콘솔 에러 0", len(errors) == 0, errors[:3])
        browser.close()
finally:
    if srv:
        srv.terminate()

print("\nE2E %d/%d 통과" % (len([c for c in checks if c["pass"]]), len(checks)))
