"""RebarCut Calc 실제 브라우저 E2E — Playwright(Chromium)
로컬 http 서버(또는 라이브 주소)에서 페이지를 열고 콘솔 에러 0, 1920px 가로 스크롤 0,
프리셋 3종(적정·주의·과다청구 의심) 전환, KPI·바 차트·정척 비교·레미콘 원가·견적 판정,
입력 편집(규격·정척·직접입력·kerf·부재 추가/삭제/수정·부위 추가·할증·배합·야간/주말·견적),
localStorage 저장/불러오기/삭제·새로고침 유지, CSV 내려받기, 요약 복사,
인쇄 CSS·PDF 1장, 390px 모바일 반응형(가로 스크롤 0·터치 44px·글자 16px)을 검증한다
사용: python3 test/e2e.py
      RCC_BASE=https://... python3 test/e2e.py   (라이브 주소 대상, 로컬 서버 기동 생략)
"""
import os, sys, re, time, subprocess, urllib.request
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("RCC_E2E_PORT", "8844"))
BASE = os.environ.get("RCC_BASE", os.environ.get("RCC_BASE", "http://127.0.0.1:%d" % PORT))
SHOT = os.environ.get("RCC_SHOT_DIR", os.path.join(ROOT, "screenshots"))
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
if not os.environ.get("RCC_BASE"):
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
        ok("브랜드 링크 허브(../)", page.eval_on_selector(".brand", "e => e.getAttribute('href')") == "../")
        ok("CTA 허브 링크(../)", page.eval_on_selector(".cta-bar a.ghost", "e => e.getAttribute('href')") == "../")
        ok("CTA 크몽 의뢰 링크", "kmong.com/gig/893254" in page.eval_on_selector(".cta-bar a.main", "e => e.getAttribute('href')"),
           page.eval_on_selector(".cta-bar a.main", "e => e.getAttribute('href')"))
        ok("CTA 35종 문구", "35종" in page.inner_text(".cta-bar"), page.inner_text(".cta-bar"))

        # 1. 초기 상태 — 프리셋 1 적정 발주
        ok("초기 판정 적정", page.inner_text("#vbadgeText").strip() == "적정", page.inner_text("#vbadgeText"))
        ok("초기 판정 제목", "1,120,000원" in page.inner_text("#vtitle") and "+24,808원" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        ok("초기 판정 부제", "1.8%" in page.inner_text("#vsub") and "15본" in page.inner_text("#vsub"), page.inner_text("#vsub"))
        ok("초기 예상 원가 1,095,192", val(page, "#v-expected") == 1095192, page.inner_text("#v-expected"))
        ok("초기 업체 견적 1,120,000", val(page, "#v-quote") == 1120000, page.inner_text("#v-quote"))
        ok("초기 차이 +24,808", val(page, "#v-diff") == 24808 and page.inner_text("#v-diff").strip().startswith("+"), page.inner_text("#v-diff"))
        ok("초기 hero 로스율 1.8%", "1.8%" in page.inner_text("#h-loss"), page.inner_text("#h-loss"))
        ok("초기 hero 정척 15본", "15" in page.inner_text("#h-bars"), page.inner_text("#h-bars"))
        ok("초기 hero 발주 5.562", "5.562" in page.inner_text("#h-vol"), page.inner_text("#h-vol"))
        ok("초기 hero 판정 적정", page.inner_text("#h-level").strip() == "적정", page.inner_text("#h-level"))
        ok("프리셋 3종", page.eval_on_selector_all("#presets .pill", "e => e.length") == 3)
        ok("현재 프리셋 표시", page.eval_on_selector("#presets .pill.on", "e => e.getAttribute('data-preset')") == "slab-ok")
        ok("프리셋 안내 문구", "적정 발주" in page.inner_text("#presetNote") and "1,095,192" in page.inner_text("#presetNote"), page.inner_text("#presetNote"))
        ok("초기 부재 행 4개", page.eval_on_selector_all("#memberBody .mem-row", "e => e.length") == 4,
           page.eval_on_selector_all("#memberBody .mem-row", "e => e.length"))
        ok("초기 부위 행 2개", page.eval_on_selector_all("#sectionBody .sec-row", "e => e.length") == 2,
           page.eval_on_selector_all("#sectionBody .sec-row", "e => e.length"))
        ok("첫 부재 값", page.eval_on_selector("#memberBody .mem-row [data-f=name]", "e => e.value") == "기초 상부근"
           and page.eval_on_selector("#memberBody .mem-row [data-f=length]", "e => e.value") == "3950"
           and page.eval_on_selector("#memberBody .mem-row [data-f=qty]", "e => e.value") == "8")
        ok("첫 부위 값", page.eval_on_selector("#sectionBody .sec-row [data-f=name]", "e => e.value") == "바닥 슬래브"
           and page.eval_on_selector("#sectionBody .sec-row [data-f=w]", "e => e.value") == "6"
           and page.eval_on_selector("#sectionBody .sec-row [data-f=h]", "e => e.value") == "0.15"
           and page.eval_on_selector("#sectionBody .sec-row [data-f=count]", "e => e.value") == "1")
        ok("초기 입력 조건", page.eval_on_selector("#in-barSize", "e => e.value") == "D13"
           and page.eval_on_selector("#in-stockMode", "e => e.value") == "8m"
           and page.eval_on_selector("#in-stockCustom", "e => e.disabled")
           and page.eval_on_selector("#in-kerf", "e => e.value") == "3"
           and page.eval_on_selector("#in-price", "e => e.value") == "1050000"
           and page.eval_on_selector("#in-mix", "e => e.value") == "25-24-150"
           and page.eval_on_selector("#in-unitPrice", "e => e.value") == "116000"
           and page.eval_on_selector("#in-allowance", "e => e.value") == "3"
           and page.eval_on_selector("#in-truckCap", "e => e.value") == "6"
           and page.eval_on_selector("#in-pump", "e => e.value") == "450000")
        ok("초기 체크박스 해제", not page.eval_on_selector("#in-night", "e => e.checked") and not page.eval_on_selector("#in-weekend", "e => e.checked"))
        ok("초기 견적 입력 1,120,000", page.eval_on_selector("#in-quote", "e => e.value") == "1120000")
        ok("초기 rebarDerived", "D13" in page.inner_text("#rebarDerived") and "0.995 kg/m" in page.inner_text("#rebarDerived") and "8,000mm" in page.inner_text("#rebarDerived"), page.inner_text("#rebarDerived"))
        ok("초기 rebarPrice", "1,050,000원/ton" in page.inner_text("#rebarPrice"), page.inner_text("#rebarPrice"))
        ok("초기 memDerived", "부재 4종" in page.inner_text("#memDerived") and "34개" in page.inner_text("#memDerived") and "15본" in page.inner_text("#memDerived") and "1.8%" in page.inner_text("#memDerived"), page.inner_text("#memDerived"))
        ok("초기 memTotal 117,800", val(page, "#memTotal") == 117800, page.inner_text("#memTotal"))
        ok("초기 netDerived", "5.4" in page.inner_text("#netDerived") and "5.562" in page.inner_text("#netDerived"), page.inner_text("#netDerived"))
        ok("초기 netTotal 5.400", page.inner_text("#netTotal").strip() == "5.400", page.inner_text("#netTotal"))
        ok("초기 concDerived", "5.562" in page.inner_text("#concDerived") and "1대" in page.inner_text("#concDerived") and "1,095,192" in page.inner_text("#concDerived"), page.inner_text("#concDerived"))
        ok("초기 expectedQuick 1,095,192", val(page, "#expectedQuick") == 1095192, page.inner_text("#expectedQuick"))
        ok("초기 concOrder 5.562", page.inner_text("#concOrder").strip() == "5.562", page.inner_text("#concOrder"))

        ok("초기 KPI 로스율 1.8", val(page, "#k-loss") == 1.8, page.inner_text("#k-loss"))
        ok("초기 KPI 정척 15", val(page, "#k-bars") == 15, page.inner_text("#k-bars"))
        ok("초기 KPI 중량 119.4", val(page, "#k-weight") == 119.4, page.inner_text("#k-weight"))
        ok("초기 KPI 철근 자재비 125,370", val(page, "#k-mat") == 125370, page.inner_text("#k-mat"))
        ok("초기 KPI 순 체적 5.4", val(page, "#k-net") == 5.4, page.inner_text("#k-net"))
        ok("초기 KPI 발주 5.562", val(page, "#k-order") == 5.562, page.inner_text("#k-order"))
        ok("초기 KPI 트럭 1", val(page, "#k-trucks") == 1, page.inner_text("#k-trucks"))
        ok("초기 KPI 총 예상 1,095,192", val(page, "#k-total") == 1095192, page.inner_text("#k-total"))
        ok("초기 KPI 로스 설명", "2,098" in page.inner_text("#k-loss-s") and "102" in page.inner_text("#k-loss-s"), page.inner_text("#k-loss-s"))
        ok("초기 KPI 정척 설명", "FFD 15" in page.inner_text("#k-bars-s") and "BFD 15" in page.inner_text("#k-bars-s"), page.inner_text("#k-bars-s"))
        ok("초기 KPI 중량 설명", "0.119 t" in page.inner_text("#k-weight-s"), page.inner_text("#k-weight-s"))
        ok("초기 KPI 순 체적 설명", "2개" in page.inner_text("#k-net-s"), page.inner_text("#k-net-s"))
        ok("초기 KPI 발주 설명", "3.0%" in page.inner_text("#k-order-s"), page.inner_text("#k-order-s"))
        ok("초기 KPI 트럭 설명", "6.0m³" in page.inner_text("#k-trucks-s"), page.inner_text("#k-trucks-s"))
        ok("초기 KPI 총액 설명", "645,192" in page.inner_text("#k-total-s") and "450,000" in page.inner_text("#k-total-s"), page.inner_text("#k-total-s"))
        ok("초기 KPI 총액 hl", "hl" in page.eval_on_selector("#kpi-total", "e => e.className"))

        ok("초기 절단 요약 b-bars", page.inner_text("#b-bars").strip() == "15본 (FFD)", page.inner_text("#b-bars"))
        ok("초기 절단 요약 b-loss", page.inner_text("#b-loss").strip() == "1.8%", page.inner_text("#b-loss"))
        ok("초기 절단 요약 b-weight", "119.4 kg" in page.inner_text("#b-weight") and "0.119 t" in page.inner_text("#b-weight"), page.inner_text("#b-weight"))
        ok("초기 절단 요약 b-mat", "125,370원" in page.inner_text("#b-mat"), page.inner_text("#b-mat"))
        ok("초기 절단 요약 b-algo", page.inner_text("#b-algo").strip() == "FFD 15본 · BFD 15본", page.inner_text("#b-algo"))
        ok("초기 절단 요약 b-len", page.inner_text("#b-len").strip() == "117,800 / 120,000 mm", page.inner_text("#b-len"))
        ok("초기 절단 요약 설명", "D13(0.995 kg/m)" in page.inner_text("#b-note") and "정척 8,000mm" in page.inner_text("#b-note") and "절단날 손실 3.0mm" in page.inner_text("#b-note") and "부재 4종 34개" in page.inner_text("#b-note"), page.inner_text("#b-note"))
        ok("초기 절단 규칙", "1.8%" in page.inner_text("#b-rule") and "양호" in page.inner_text("#b-rule"), page.inner_text("#b-rule"))

        # 정척별 바 차트
        ok("정척 바 15행", page.eval_on_selector_all("#barChart .cut-row", "e => e.length") == 15,
           page.eval_on_selector_all("#barChart .cut-row", "e => e.length"))
        ok("1번 정척 조각 2 + 자투리", page.eval_on_selector_all("#barChart .cut-row[data-bar-no='1'] .seg", "e => e.length") == 3,
           page.eval_on_selector_all("#barChart .cut-row[data-bar-no='1'] .seg", "e => e.length"))
        ok("1번 정척 머리", "정척 1 / 15" in page.inner_text("#barChart .cut-row[data-bar-no='1'] .cut-head") and "8,000mm" in page.inner_text("#barChart .cut-row[data-bar-no='1'] .cut-head") and "자투리 94mm" in page.inner_text("#barChart .cut-row[data-bar-no='1'] .cut-head"), page.inner_text("#barChart .cut-row[data-bar-no='1'] .cut-head"))
        ok("1번 정척 조각 title", "기초 상부근 3,950mm" in page.eval_on_selector("#barChart .cut-row[data-bar-no='1'] .seg", "e => e.getAttribute('title')"),
           page.eval_on_selector("#barChart .cut-row[data-bar-no='1'] .seg", "e => e.getAttribute('title')"))
        ok("1번 정척 자투리 seg", "자투리 94mm + 절단날 손실 6mm" in page.eval_on_selector("#barChart .cut-row[data-bar-no='1'] .seg.scrap", "e => e.getAttribute('title')"),
           page.eval_on_selector("#barChart .cut-row[data-bar-no='1'] .seg.scrap", "e => e.getAttribute('title')"))
        ok("1번 정척 조각 너비 비율", abs(float(page.eval_on_selector("#barChart .cut-row[data-bar-no='1'] .seg", "e => (e.getBoundingClientRect().width / e.parentElement.getBoundingClientRect().width) * 100")) - 49.375) < 0.6,
           page.eval_on_selector("#barChart .cut-row[data-bar-no='1'] .seg", "e => (e.getBoundingClientRect().width / e.parentElement.getBoundingClientRect().width) * 100"))
        ok("12번 정척 조각 3 + 자투리", page.eval_on_selector_all("#barChart .cut-row[data-bar-no='12'] .seg", "e => e.length") == 4
           and "슬래브 단변근 2,600mm" in page.eval_on_selector("#barChart .cut-row[data-bar-no='12'] .seg", "e => e.getAttribute('title')"))
        ok("모든 정척 바 100% 채움", page.evaluate("""() => [...document.querySelectorAll('#barChart .cut-row')].every(r => {
            const bar = r.querySelector('.cut-bar'); const bw = bar.getBoundingClientRect().width;
            const sum = [...bar.querySelectorAll('.seg')].reduce((a, s) => a + s.getBoundingClientRect().width, 0);
            return Math.abs(sum / bw * 100 - 100) < 1.2;
        })"""))
        ok("바 범례", "기초 상부근" in page.inner_text("#barLegend") and "8개" in page.inner_text("#barLegend") and "자투리" in page.inner_text("#barLegend"), page.inner_text("#barLegend"))
        ok("바 차트 안내", "FFD 채택" in page.inner_text("#barNote") and "FFD 15본 / BFD 15본" in page.inner_text("#barNote"), page.inner_text("#barNote"))

        # 정척 길이별 비교
        ok("정척 비교 표 3행", page.eval_on_selector_all("#cmpBody tr", "e => e.length") == 3)
        row8 = page.inner_text("#cmpBody tr:nth-child(1)")
        ok("비교 8m 행", "8m" in row8 and "15본" in row8 and "120,000 mm" in row8 and "1.8%" in row8 and "119.4 kg" in row8 and "125,370" in row8 and "추천" in row8 and "현재" in row8, row8)
        row10 = page.inner_text("#cmpBody tr:nth-child(2)")
        ok("비교 10m 행", "10m" in row10 and "15본" in row10 and "150,000 mm" in row10 and "21.5%" in row10 and "156,713" in row10, row10)
        row12 = page.inner_text("#cmpBody tr:nth-child(3)")
        ok("비교 12m 행", "12m" in row12 and "11본" in row12 and "132,000 mm" in row12 and "10.8%" in row12 and "137,907" in row12, row12)
        ok("비교 안내 8m 최저", "8m" in page.inner_text("#cmpNote") and "가장 저렴" in page.inner_text("#cmpNote"), page.inner_text("#cmpNote"))

        # 레미콘 표·원가
        ok("타설 부위 표 3행", page.eval_on_selector_all("#secBody tr", "e => e.length") == 3)
        sec1 = page.inner_text("#secBody tr:nth-child(1)")
        ok("첫 부위 행", "바닥 슬래브" in sec1 and "6.00 × 4.00 × 0.15 m" in sec1 and "1개" in sec1 and "3.600" in sec1, sec1)
        sec3 = page.inner_text("#secBody tr:nth-child(3)")
        ok("부위 합계 행", "합계 — 순 체적" in sec3 and "5.400" in sec3 and "5.562" in sec3, sec3)
        ok("원가 표 4행", page.eval_on_selector_all("#costBody tr", "e => e.length") == 4)
        cost_txt = page.inner_text("#costBody")
        ok("원가 표 내용", "645,192" in cost_txt and "450,000" in cost_txt and "1,095,192" in cost_txt and "5.562m³ × 116,000원" in cost_txt, cost_txt)
        ok("원가 합계 설명", "5.400" in page.inner_text("#concSum") and "5.562" in page.inner_text("#concSum") and "645,192" in page.inner_text("#concSum") and "450,000" in page.inner_text("#concSum") and "1,095,192" in page.inner_text("#concSum"), page.inner_text("#concSum"))

        # 견적 비교
        ok("견적 바 마커 표시", "on" in page.eval_on_selector("#qmark", "e => e.className"))
        ok("견적 비교 표 6행", page.eval_on_selector_all("#quoteBody tr", "e => e.length") == 6)
        ok("견적 하한 라벨", val(page, "#qLowLbl") == 1040432, page.inner_text("#qLowLbl"))
        ok("견적 상한 라벨", val(page, "#qHighLbl") == 1182807, page.inner_text("#qHighLbl"))
        ok("견적 과다 기준 라벨", val(page, "#qWarnLbl") == 1259471, page.inner_text("#qWarnLbl"))
        ok("견적 판정 칩", "적정" in page.inner_text("#quoteBody tr:nth-child(5)"), page.inner_text("#quoteBody tr:nth-child(5)"))
        ok("견적 안내", "1,095,192" in page.inner_text("#quoteNote") and "1,120,000" in page.inner_text("#quoteNote") and "+24,808" in page.inner_text("#quoteNote") and "적정" in page.inner_text("#quoteNote"), page.inner_text("#quoteNote"))
        finds1 = page.inner_text("#finds")
        ok("초기 진단 양호", "절단 로스율 1.8% — 양호" in finds1 and "업체 견적 1,120,000원" in finds1 and "적정" in finds1, finds1)
        ok("초기 저장 슬롯 비어 있음", "저장한 조건이 없습니다" in page.inner_text("#slotList"))
        page.screenshot(path=os.path.join(SHOT, "01-preset1-ok.png"), full_page=True)

        # 2. 프리셋 2 — 주의 (로스율 높음/정척 변경 권장)
        page.click("#presets .pill[data-preset=loss-warn]")
        page.wait_for_timeout(300)
        ok("P2 판정 주의", page.inner_text("#vbadgeText").strip() == "주의", page.inner_text("#vbadgeText"))
        ok("P2 verdict 클래스 warn", "warn" in page.eval_on_selector("#verdict", "e => e.className"))
        ok("P2 제목", "26.3%" in page.inner_text("#vtitle") and "로스율 높음" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        ok("P2 부제", "12m" in page.inner_text("#vsub") and "25.0%" in page.inner_text("#vsub") and "25,074원" in page.inner_text("#vsub") and "레미콘 견적은 적정" in page.inner_text("#vsub"), page.inner_text("#vsub"))
        ok("P2 KPI 로스율 26.3", val(page, "#k-loss") == 26.3, page.inner_text("#k-loss"))
        ok("P2 KPI 정척 12", val(page, "#k-bars") == 12, page.inner_text("#k-bars"))
        ok("P2 KPI 중량 95.5", val(page, "#k-weight") == 95.5, page.inner_text("#k-weight"))
        ok("P2 KPI 자재비 100,296", val(page, "#k-mat") == 100296, page.inner_text("#k-mat"))
        ok("P2 KPI 순 체적 4.016", val(page, "#k-net") == 4.016, page.inner_text("#k-net"))
        ok("P2 KPI 발주 4.136", val(page, "#k-order") == 4.136, page.inner_text("#k-order"))
        ok("P2 KPI 트럭 1", val(page, "#k-trucks") == 1, page.inner_text("#k-trucks"))
        ok("P2 KPI 예상 929,832", val(page, "#k-total") == 929832, page.inner_text("#k-total"))
        ok("P2 KPI 로스 warn", "warn" in page.eval_on_selector("#kpi-loss", "e => e.className"))
        ok("P2 KPI 총액 warn", "warn" in page.eval_on_selector("#kpi-total", "e => e.className"))
        ok("P2 부재 행 2개", page.eval_on_selector_all("#memberBody .mem-row", "e => e.length") == 2)
        ok("P2 부재 값", page.eval_on_selector("#memberBody .mem-row:nth-child(1) [data-f=name]", "e => e.value") == "보 주근"
           and page.eval_on_selector("#memberBody .mem-row:nth-child(1) [data-f=length]", "e => e.value") == "5950"
           and page.eval_on_selector("#memberBody .mem-row:nth-child(1) [data-f=qty]", "e => e.value") == "8")
        ok("P2 부위 행 2개", page.eval_on_selector_all("#sectionBody .sec-row", "e => e.length") == 2)
        ok("P2 견적 입력 950,000", page.eval_on_selector("#in-quote", "e => e.value") == "950000")
        ok("P2 바 12행", page.eval_on_selector_all("#barChart .cut-row", "e => e.length") == 12)
        ok("P2 1번 정척 자투리 2,047", "자투리 2,047mm" in page.inner_text("#barChart .cut-row[data-bar-no='1'] .cut-head"), page.inner_text("#barChart .cut-row[data-bar-no='1'] .cut-head"))
        ok("P2 비교 12m 추천", "추천" in page.inner_text("#cmpBody tr:nth-child(3)") and "6본" in page.inner_text("#cmpBody tr:nth-child(3)") and "75,222" in page.inner_text("#cmpBody tr:nth-child(3)"), page.inner_text("#cmpBody tr:nth-child(3)"))
        ok("P2 비교 8m 현재", "현재" in page.inner_text("#cmpBody tr:nth-child(1)") and "12본" in page.inner_text("#cmpBody tr:nth-child(1)") and "100,296" in page.inner_text("#cmpBody tr:nth-child(1)"), page.inner_text("#cmpBody tr:nth-child(1)"))
        ok("P2 비교 안내 추천", "추천 정척 12m" in page.inner_text("#cmpNote") and "25,074원" in page.inner_text("#cmpNote") and "25.0%" in page.inner_text("#cmpNote"), page.inner_text("#cmpNote"))
        ok("P2 절단 요약", page.inner_text("#b-bars").strip() == "12본 (FFD)" and page.inner_text("#b-loss").strip() == "26.3%" and "12m 변경 시 25,074원" in page.inner_text("#b-note") and "로스율 높음" in page.inner_text("#b-rule"), page.inner_text("#b-note"))
        finds2 = page.inner_text("#finds")
        ok("P2 진단 로스 경고", "26.3% — 로스율 높음 (15% 초과)" in finds2 and "25,074원 절감" in finds2, finds2)
        ok("P2 진단 정척 권장", "정척 12m 권장" in finds2 and "25,074원" in finds2, finds2)
        ok("P2 레미콘 견적 적정", "+20,168원" in page.inner_text("#quoteNote") and "적정" in page.inner_text("#quoteNote"), page.inner_text("#quoteNote"))
        page.screenshot(path=os.path.join(SHOT, "02-preset2-warn.png"), full_page=True)

        # 3. 프리셋 3 — 과다청구 의심
        page.click("#presets .pill[data-preset=overquote]")
        page.wait_for_timeout(300)
        ok("P3 판정 과다청구 의심", page.inner_text("#vbadgeText").strip() == "과다청구 의심", page.inner_text("#vbadgeText"))
        ok("P3 verdict 클래스 bad", "bad" in page.eval_on_selector("#verdict", "e => e.className"))
        ok("P3 제목", "528,200원" in page.inner_text("#vtitle") and "18.4%" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        ok("P3 부제", "과다청구 의심 기준" in page.inner_text("#vsub") and "3,302,570원" in page.inner_text("#vsub"), page.inner_text("#vsub"))
        ok("P3 KPI 로스율 5.6", val(page, "#k-loss") == 5.6, page.inner_text("#k-loss"))
        ok("P3 KPI 정척 10", val(page, "#k-bars") == 10, page.inner_text("#k-bars"))
        ok("P3 KPI 중량 156.0", val(page, "#k-weight") == 156.0, page.inner_text("#k-weight"))
        ok("P3 KPI 자재비 163,800", val(page, "#k-mat") == 163800, page.inner_text("#k-mat"))
        ok("P3 KPI 순 체적 11.2", val(page, "#k-net") == 11.2, page.inner_text("#k-net"))
        ok("P3 KPI 발주 12.880", val(page, "#k-order") == 12.88, page.inner_text("#k-order"))
        ok("P3 KPI 트럭 3", val(page, "#k-trucks") == 3, page.inner_text("#k-trucks"))
        ok("P3 KPI 예상 2,871,800", val(page, "#k-total") == 2871800, page.inner_text("#k-total"))
        ok("P3 KPI 총액 bad", "bad" in page.eval_on_selector("#kpi-total", "e => e.className"))
        ok("P3 입력 조건", page.eval_on_selector("#in-barSize", "e => e.value") == "D16"
           and page.eval_on_selector("#in-stockMode", "e => e.value") == "10m"
           and page.eval_on_selector("#in-allowance", "e => e.value") == "15"
           and page.eval_on_selector("#in-unitPrice", "e => e.value") == "138000"
           and page.eval_on_selector("#in-pump", "e => e.value") == "650000"
           and page.eval_on_selector("#in-quote", "e => e.value") == "3400000")
        ok("P3 야간·주말 체크", page.eval_on_selector("#in-night", "e => e.checked") and page.eval_on_selector("#in-weekend", "e => e.checked"))
        ok("P3 부재 행 3개", page.eval_on_selector_all("#memberBody .mem-row", "e => e.length") == 3)
        ok("P3 부위 행 2개", page.eval_on_selector_all("#sectionBody .sec-row", "e => e.length") == 2)
        ok("P3 rebarDerived", "D16" in page.inner_text("#rebarDerived") and "1.560 kg/m" in page.inner_text("#rebarDerived") and "10,000mm" in page.inner_text("#rebarDerived"), page.inner_text("#rebarDerived"))
        ok("P3 memDerived", "부재 3종" in page.inner_text("#memDerived") and "32개" in page.inner_text("#memDerived") and "10본" in page.inner_text("#memDerived") and "5.6%" in page.inner_text("#memDerived"), page.inner_text("#memDerived"))
        ok("P3 netDerived", "11.2" in page.inner_text("#netDerived") and "12.88" in page.inner_text("#netDerived"), page.inner_text("#netDerived"))
        ok("P3 concDerived", "12.88" in page.inner_text("#concDerived") and "3대" in page.inner_text("#concDerived") and "2,871,800" in page.inner_text("#concDerived"), page.inner_text("#concDerived"))
        ok("P3 바 10행", page.eval_on_selector_all("#barChart .cut-row", "e => e.length") == 10)
        ok("P3 비교 10m 추천·현재", "추천" in page.inner_text("#cmpBody tr:nth-child(2)") and "현재" in page.inner_text("#cmpBody tr:nth-child(2)") and "10본" in page.inner_text("#cmpBody tr:nth-child(2)") and "163,800" in page.inner_text("#cmpBody tr:nth-child(2)"), page.inner_text("#cmpBody tr:nth-child(2)"))
        ok("P3 비교 8m 행", "13본" in page.inner_text("#cmpBody tr:nth-child(1)") and "170,352" in page.inner_text("#cmpBody tr:nth-child(1)"), page.inner_text("#cmpBody tr:nth-child(1)"))
        ok("P3 비교 12m 행", "9본" in page.inner_text("#cmpBody tr:nth-child(3)") and "176,904" in page.inner_text("#cmpBody tr:nth-child(3)"), page.inner_text("#cmpBody tr:nth-child(3)"))
        ok("P3 비교 안내 10m 최저", "10m" in page.inner_text("#cmpNote") and "가장 저렴" in page.inner_text("#cmpNote"), page.inner_text("#cmpNote"))
        cost3 = page.inner_text("#costBody")
        ok("P3 원가 표", "1,777,440" in cost3 and "650,000" in cost3 and "444,360" in cost3 and "2,871,800" in cost3 and "+22,000원(19.0%)" in cost3, cost3)
        ok("P3 원가 합계 설명", "444,360" in page.inner_text("#concSum") and "2,871,800" in page.inner_text("#concSum") and "3" in page.inner_text("#concSum"), page.inner_text("#concSum"))
        ok("P3 견적 표 판정", "과다청구 의심" in page.inner_text("#quoteBody tr:nth-child(5)"), page.inner_text("#quoteBody tr:nth-child(5)"))
        ok("P3 견적 안내", "3,400,000" in page.inner_text("#quoteNote") and "+528,200" in page.inner_text("#quoteNote") and "18.4%" in page.inner_text("#quoteNote") and "과다청구 의심" in page.inner_text("#quoteNote"), page.inner_text("#quoteNote"))
        ok("P3 진단 7건", page.eval_on_selector_all("#finds li", "e => e.length") == 7)
        ok("P3 인쇄 숨김 지적 존재", page.eval_on_selector_all("#finds li.print-hide", "e => e.length") == 2)
        ok("P3 인쇄 더보기 안내", "2건" in page.inner_text("#printMore"), page.inner_text("#printMore"))
        finds3 = page.inner_text("#finds")
        ok("P3 진단 주요 문구", "과다청구 의심" in finds3 and "참고단가 116,000원 대비" in finds3 and "할증률 15%" in finds3 and "야간 +10%" in finds3 and "믹서트럭 3대" in finds3, finds3)
        ok("P3 진단 금액", "+528,200원" in finds3 and "283,360원" in finds3 and "444,360원" in finds3, finds3)
        page.screenshot(path=os.path.join(SHOT, "03-preset3-bad.png"), full_page=True)

        # 4. 입력 편집 동작
        page.click("#presets .pill[data-preset=slab-ok]")
        page.wait_for_timeout(250)
        # 강종·규격 D16
        page.select_option("#in-barSize", "D16")
        page.wait_for_timeout(250)
        ok("규격 D16 전환 중량 187.2", val(page, "#k-weight") == 187.2, page.inner_text("#k-weight"))
        ok("규격 D16 전환 자재비 196,560", val(page, "#k-mat") == 196560, page.inner_text("#k-mat"))
        ok("규격 D16 파생 문구", "D16" in page.inner_text("#rebarDerived") and "1.560 kg/m" in page.inner_text("#rebarDerived"), page.inner_text("#rebarDerived"))
        page.select_option("#in-barSize", "D13")
        page.wait_for_timeout(250)
        ok("규격 D13 복원", val(page, "#k-weight") == 119.4 and val(page, "#k-mat") == 125370)
        # 정척 10m → 로스율 높음·8m 추천
        page.select_option("#in-stockMode", "10m")
        page.wait_for_timeout(250)
        ok("정척 10m 전환 본수 15", val(page, "#k-bars") == 15, page.inner_text("#k-bars"))
        ok("정척 10m 전환 로스율 21.5", val(page, "#k-loss") == 21.5, page.inner_text("#k-loss"))
        ok("정척 10m 전환 판정 주의", page.inner_text("#vbadgeText").strip() == "주의", page.inner_text("#vbadgeText"))
        ok("정척 10m 전환 8m 추천", "추천 정척 8m" in page.inner_text("#cmpNote") and "31,343원" in page.inner_text("#cmpNote"), page.inner_text("#cmpNote"))
        ok("정척 10m 전환 비교 현재 10m", "현재" in page.inner_text("#cmpBody tr:nth-child(2)") and "추천" in page.inner_text("#cmpBody tr:nth-child(1)"), page.inner_text("#cmpBody tr:nth-child(2)"))
        page.select_option("#in-stockMode", "12m")
        page.wait_for_timeout(250)
        ok("정척 12m 전환 본수 11", val(page, "#k-bars") == 11, page.inner_text("#k-bars"))
        ok("정척 12m 전환 로스율 10.8", val(page, "#k-loss") == 10.8, page.inner_text("#k-loss"))
        ok("정척 12m 전환 8m 추천", "추천 정척 8m" in page.inner_text("#cmpNote"), page.inner_text("#cmpNote"))
        ok("정척 12m 전환 자재비 137,907", val(page, "#k-mat") == 137907, page.inner_text("#k-mat"))
        page.select_option("#in-stockMode", "custom")
        page.wait_for_timeout(250)
        ok("정척 직접 입력 활성화", page.eval_on_selector("#in-stockCustom", "e => !e.disabled && e.value") == "8000",
           page.eval_on_selector("#in-stockCustom", "e => e.value"))
        page.fill("#in-stockCustom", "9000")
        page.wait_for_timeout(300)
        ok("정척 9000mm 적용", "9,000mm" in page.inner_text("#rebarDerived"), page.inner_text("#rebarDerived"))
        ok("정척 9000mm 비교 4종", page.eval_on_selector_all("#cmpBody tr", "e => e.length") == 4)
        ok("정척 9000mm 비교 행", "9,000mm" in page.inner_text("#cmpBody tr:nth-child(4)") and "15본" in page.inner_text("#cmpBody tr:nth-child(4)"), page.inner_text("#cmpBody tr:nth-child(4)"))
        page.fill("#in-stockCustom", "0")
        page.wait_for_timeout(300)
        ok("정척 0mm → 절단 계산 없음", page.eval_on_selector_all("#barChart .cut-row", "e => e.length") == 0
           and "정척 직접 입력 길이" in page.inner_text("#finds"), page.inner_text("#finds")[:120])
        ok("정척 0mm → 입력 대기", page.inner_text("#vbadgeText").strip() == "입력 대기", page.inner_text("#vbadgeText"))
        page.select_option("#in-stockMode", "8m")
        page.wait_for_timeout(250)
        ok("정척 8m 복원", page.inner_text("#vbadgeText").strip() == "적정" and val(page, "#k-bars") == 15)

        # 부재 추가(절단 불가) → 삭제
        page.click("#addMember")
        page.wait_for_timeout(200)
        ok("부재 추가 행 5개", page.eval_on_selector_all("#memberBody .mem-row", "e => e.length") == 5)
        page.fill("#memberBody .mem-row:last-child [data-f=name]", "긴 테스트근")
        page.fill("#memberBody .mem-row:last-child [data-f=length]", "9000")
        page.fill("#memberBody .mem-row:last-child [data-f=qty]", "1")
        page.wait_for_timeout(300)
        ok("절단 불가 부재 → 판정 절단 불가", page.inner_text("#vbadgeText").strip() == "절단 불가", page.inner_text("#vbadgeText"))
        ok("절단 불가 제목", "정척보다 긴 부재가 1건" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        ok("절단 불가 진단", "긴 테스트근 9,000mm × 1개" in page.inner_text("#finds") and "절단 불가" in page.inner_text("#finds"), page.inner_text("#finds"))
        ok("절단 불가여도 정상 부재 계산", page.eval_on_selector_all("#barChart .cut-row", "e => e.length") == 15)
        page.click("#memberBody .mem-row:last-child .tdel")
        page.wait_for_timeout(300)
        ok("부재 삭제 → 4행 복원", page.eval_on_selector_all("#memberBody .mem-row", "e => e.length") == 4)
        ok("부재 삭제 → 판정 적정 복원", page.inner_text("#vbadgeText").strip() == "적정", page.inner_text("#vbadgeText"))

        # 부재 길이 수정
        page.fill("#memberBody .mem-row:first-child [data-f=length]", "1000")
        page.wait_for_timeout(300)
        ok("부재 길이 수정 → 총 요구 길이 94,200", val(page, "#memTotal") == 94200, page.inner_text("#memTotal"))
        ok("부재 길이 수정 → 본수 변화", val(page, "#k-bars") != 15, page.inner_text("#k-bars"))
        # 부재 길이 0 → 경고·제외
        page.fill("#memberBody .mem-row:first-child [data-f=length]", "0")
        page.wait_for_timeout(300)
        ok("부재 길이 0 경고", "0 이하라 계산에서 제외" in page.inner_text("#finds"), page.inner_text("#finds"))
        ok("부재 길이 0 제외 후 유효 26개 계산", "26개" in page.inner_text("#memDerived") and "11본" in page.inner_text("#memDerived"), page.inner_text("#memDerived"))
        page.click("#presets .pill[data-preset=slab-ok]")
        page.wait_for_timeout(250)

        # 부위 추가 → 삭제
        page.click("#addSection")
        page.wait_for_timeout(200)
        ok("부위 추가 행 3개", page.eval_on_selector_all("#sectionBody .sec-row", "e => e.length") == 3)
        page.fill("#sectionBody .sec-row:last-child [data-f=name]", "기둥")
        page.fill("#sectionBody .sec-row:last-child [data-f=w]", "0.4")
        page.fill("#sectionBody .sec-row:last-child [data-f=l]", "0.4")
        page.fill("#sectionBody .sec-row:last-child [data-f=h]", "2.9")
        page.fill("#sectionBody .sec-row:last-child [data-f=count]", "4")
        page.wait_for_timeout(300)
        ok("부위 추가 순 체적 7.256", val(page, "#k-net") == 7.256, page.inner_text("#k-net"))
        ok("부위 추가 발주 7.474", val(page, "#k-order") == 7.474, page.inner_text("#k-order"))
        ok("부위 추가 트럭 2대", val(page, "#k-trucks") == 2, page.inner_text("#k-trucks"))
        ok("부위 추가 3개", "3개" in page.inner_text("#k-net-s"), page.inner_text("#k-net-s"))
        page.click("#sectionBody .sec-row:last-child .tdel")
        page.wait_for_timeout(300)
        ok("부위 삭제 → 2행 복원", page.eval_on_selector_all("#sectionBody .sec-row", "e => e.length") == 2 and val(page, "#k-net") == 5.4)

        # 할증률 범위 밖 클램프
        page.fill("#in-allowance", "20")
        page.wait_for_timeout(300)
        ok("할증 20% → 15% 보정 발주 6.210", val(page, "#k-order") == 6.21, page.inner_text("#k-order"))
        ok("할증 20% 보정 경고", "15%로 보정" in page.inner_text("#finds") and "일반 3%보다 높습니다" in page.inner_text("#finds"), page.inner_text("#finds"))
        ok("할증 20% KPI warn", "warn" in page.eval_on_selector("#kpi-order", "e => e.className"))
        page.fill("#in-allowance", "-3")
        page.wait_for_timeout(300)
        ok("할증 -3% → 0% 보정", val(page, "#k-order") == 5.4 and "0.0%" in page.inner_text("#k-order-s"), page.inner_text("#k-order-s"))
        ok("할증 -3% 보정 경고", "0%로 보정" in page.inner_text("#finds"), page.inner_text("#finds"))
        page.click("#presets .pill[data-preset=slab-ok]")
        page.wait_for_timeout(250)

        # 배합 변경 → 단가 자동 · custom
        page.select_option("#in-mix", "30-24-150")
        page.wait_for_timeout(300)
        ok("배합 30-24-150 단가 자동 124,000", page.eval_on_selector("#in-unitPrice", "e => e.value") == "124000", page.eval_on_selector("#in-unitPrice", "e => e.value"))
        ok("배합 변경 자재비 689,688", val(page, "#k-total") == 1139688, page.inner_text("#k-total"))
        page.select_option("#in-mix", "custom")
        page.wait_for_timeout(300)
        ok("배합 직접 입력 라벨", "직접 입력" in page.inner_text("#costBody"), page.inner_text("#costBody")[:120])
        page.click("#presets .pill[data-preset=slab-ok]")
        page.wait_for_timeout(250)

        # 야간·주말 할증
        page.check("#in-night")
        page.wait_for_timeout(300)
        ok("야간 할증 총액 1,159,711", val(page, "#k-total") == 1159711, page.inner_text("#k-total"))
        ok("야간 할증 진단", "야간 +10%" in page.inner_text("#finds") and "64,519원" in page.inner_text("#finds"), page.inner_text("#finds"))
        page.check("#in-weekend")
        page.wait_for_timeout(300)
        ok("야간+주말 할증 총액 1,256,490", val(page, "#k-total") == 1256490, page.inner_text("#k-total"))
        ok("야간+주말 할증 161,298", "161,298" in page.inner_text("#costBody"), page.inner_text("#costBody"))
        ok("할증으로 과소 견적 주의", page.inner_text("#vbadgeText").strip() == "주의" and "낮습니다" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        page.uncheck("#in-night")
        page.uncheck("#in-weekend")
        page.wait_for_timeout(300)
        ok("야간·주말 해제 복원", val(page, "#k-total") == 1095192 and page.inner_text("#vbadgeText").strip() == "적정")

        # 견적 금액 변경 → 미입력·과다·적정 경계
        page.fill("#in-quote", "")
        page.wait_for_timeout(300)
        ok("견적 비움 → 견적 미입력", page.inner_text("#vbadgeText").strip() == "견적 미입력" and page.inner_text("#v-quote").strip() == "—" and page.inner_text("#v-diff").strip() == "—", page.inner_text("#vbadgeText"))
        ok("견적 비움 안내", "업체 견적 금액을 입력하면" in page.inner_text("#quoteNote"), page.inner_text("#quoteNote"))
        page.fill("#in-quote", "1300000")
        page.wait_for_timeout(300)
        ok("견적 1,300,000 → 과다청구 의심", page.inner_text("#vbadgeText").strip() == "과다청구 의심", page.inner_text("#vbadgeText"))
        page.fill("#in-quote", "1150000")
        page.wait_for_timeout(300)
        ok("견적 1,150,000 → 적정", page.inner_text("#vbadgeText").strip() == "적정", page.inner_text("#vbadgeText"))
        page.fill("#in-quote", "1190000")
        page.wait_for_timeout(300)
        ok("견적 1,190,000 → 주의", page.inner_text("#vbadgeText").strip() == "주의", page.inner_text("#vbadgeText"))
        page.fill("#in-quote", "1040432")
        page.wait_for_timeout(300)
        ok("견적 하한 정확 → 적정", page.inner_text("#vbadgeText").strip() == "적정", page.inner_text("#vbadgeText"))
        page.fill("#in-quote", "1000000")
        page.wait_for_timeout(300)
        ok("견적 1,000,000 → 과소 주의", page.inner_text("#vbadgeText").strip() == "주의" and "낮습니다" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        page.click("#presets .pill[data-preset=slab-ok]")
        page.wait_for_timeout(250)
        ok("프리셋 복원 → 적정", page.inner_text("#vbadgeText").strip() == "적정" and val(page, "#k-total") == 1095192)

        # 5. localStorage 저장·불러오기·삭제·새로고침 유지
        page.click("#presets .pill[data-preset=loss-warn]")
        page.wait_for_timeout(250)
        page.click("#btnSaveSlot")
        page.wait_for_timeout(350)
        ok("저장 슬롯 1개", page.eval_on_selector_all("#slotList .slot", "e => e.length") == 1)
        slot_txt = page.inner_text("#slotList")
        ok("저장 슬롯 내용", "주의 — 로스율 높음" in slot_txt and "12본" in slot_txt and "26.3%" in slot_txt and "929,832원" in slot_txt and "주의" in slot_txt, slot_txt)
        ok("저장 토스트", "저장했습니다" in page.inner_text("#toast"), page.inner_text("#toast"))
        ok("localStorage 저장됨", page.evaluate("!!localStorage.getItem('rebarcut-calc.slots.v1')"))
        page.click("#presets .pill[data-preset=overquote]")
        page.wait_for_timeout(250)
        ok("불러오기 전 프리셋3", page.inner_text("#vbadgeText").strip() == "과다청구 의심", page.inner_text("#vbadgeText"))
        page.click("#slotList .slot button[data-act=load]")
        page.wait_for_timeout(400)
        ok("불러오기 예상 원가 복원", val(page, "#k-total") == 929832, page.inner_text("#k-total"))
        ok("불러오기 로스율 복원", val(page, "#k-loss") == 26.3 and val(page, "#k-bars") == 12)
        ok("불러오기 판정 복원 주의", page.inner_text("#vbadgeText").strip() == "주의", page.inner_text("#vbadgeText"))
        ok("불러오기 프리셋 표시 복원", page.eval_on_selector("#presets .pill.on", "e => e.getAttribute('data-preset')") == "loss-warn")
        ok("불러오기 안내 문구", "불러온 조건" in page.inner_text("#presetNote"), page.inner_text("#presetNote"))
        ok("불러오기 후 견적 입력", page.eval_on_selector("#in-quote", "e => e.value") == "950000")
        ok("불러오기 후 부재 2행", page.eval_on_selector_all("#memberBody .mem-row", "e => e.length") == 2)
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
        ok("새로고침 후 초기 프리셋", val(page, "#k-total") == 1095192 and page.inner_text("#vbadgeText").strip() == "적정")
        page.click("#slotList .slot button[data-act=load]")
        page.wait_for_timeout(350)
        ok("새로고침 후 불러오기", val(page, "#k-total") == 929832 and page.inner_text("#vbadgeText").strip() == "주의")
        page.click("#slotList .slot button[data-act=del]")
        page.wait_for_timeout(300)
        ok("슬롯 전체 삭제", "저장한 조건이 없습니다" in page.inner_text("#slotList"))

        # 6. CSV 내려받기 (프리셋 1)
        page.click("#presets .pill[data-preset=slab-ok]")
        page.wait_for_timeout(250)
        with page.expect_download() as dl:
            page.click("#btnCsv")
        d = dl.value
        cpath = os.path.join(ROOT, "test-export.csv")
        d.save_as(cpath)
        raw = open(cpath, encoding="utf-8-sig").read()
        lines = [ln for ln in raw.splitlines() if ln.strip()]
        ok("CSV 파일명", d.suggested_filename.startswith("rebarcut-calc_") and d.suggested_filename.endswith(".csv"), d.suggested_filename)
        ok("CSV 헤더", lines[0] == "구분,항목,수량,단위,단가(원),금액(원),비고", lines[0])
        ok("CSV 부재 행 4개", len([ln for ln in lines if ln.startswith("철근,부재 ")]) == 4, len([ln for ln in lines if ln.startswith("철근,부재 ")]))
        ok("CSV 규격 행", "철근,규격 D13,1,식,,," in raw and "단위중량 0.995 kg/m" in raw)
        ok("CSV 정척 배치 15행", len([ln for ln in lines if "번 배치" in ln]) == 15, len([ln for ln in lines if "번 배치" in ln]))
        ok("CSV 1번 배치 행", "철근,정척 1번 배치,2,개,,94," in raw and "기초 상부근 3,950mm" in raw and "자투리 94mm" in raw)
        ok("CSV 필요 정척 행", "철근,필요 정척 (8m),15,본,8000,," in raw and "FFD 15본 · BFD 15본" in raw and "로스율 1.8%" in raw)
        ok("CSV 정척 비교 3행", len([ln for ln in lines if "정척 비교 " in ln]) == 3)
        ok("CSV 정척 비교 12m 행", "철근,정척 비교 12m,11,본,12000,137907," in raw, [ln for ln in lines if "정척 비교 12m" in ln])
        ok("CSV 정척 비교 8m 추천", "철근,정척 비교 8m,15,본,8000,125370," in raw and "추천" in raw)
        ok("CSV 순 체적 행", "레미콘,순 체적,1,m³,,5.4," in raw)
        ok("CSV 발주 체적 행", "레미콘,할증 반영 발주 체적,1,m³,,5.562," in raw)
        ok("CSV 총 예상 원가", "합계,총 예상 원가,1,식,,1095192," in raw)
        ok("CSV 업체 견적 판정", "판정,업체 견적,1,식,,1120000," in raw and "적정 — " in raw)
        ok("CSV 차이 행", "판정,예상 원가 대비 차이,1,식,,24808," in raw and "+24,808원 · 2.3%" in raw)
        ok("CSV 종합 판정", "판정,종합,1,식,,," in raw and "적정 — 업체 견적 1,120,000원" in raw)
        ok("CSV 줄 수", len(lines) == 40, len(lines))
        os.remove(cpath)

        # 7. 요약 복사
        page.click("#btnSummary")
        page.wait_for_timeout(350)
        clip = page.evaluate("navigator.clipboard.readText()")
        ok("요약 복사 헤더", clip.startswith("[철근·레미콘 견적 요약 — RebarCut Calc]"), clip[:60])
        ok("요약 복사 철근", "D13" in clip and "15본" in clip and "1.8%" in clip and "125,370" in clip, clip[:240])
        ok("요약 복사 레미콘", "5.400m³" in clip and "5.562m³" in clip and "1,095,192" in clip, clip[:400])
        ok("요약 복사 판정", "1,120,000원" in clip and "판정 적정" in clip and "종합 판정: 적정" in clip, clip[-200:])
        ok("요약 복사 참고용", "참고용 시뮬레이션" in clip)
        page.click("#presets .pill[data-preset=overquote]")
        page.wait_for_timeout(250)
        page.click("#btnSummary")
        page.wait_for_timeout(350)
        clip3 = page.evaluate("navigator.clipboard.readText()")
        ok("요약 복사 P3 과다청구", "과다청구 의심" in clip3 and "2,871,800원" in clip3 and "3,400,000원" in clip3 and "+528,200원 (18.4%)" in clip3, clip3[:400])

        # 8. 인쇄 CSS · PDF 1장 (프리셋 3 → 프리셋 1)
        page.emulate_media(media="print")
        page.wait_for_timeout(250)
        ok("인쇄에서 입력 숨김", page.eval_on_selector(".inputs-panel", "e => getComputedStyle(e).display") == "none")
        ok("인쇄 제목 보임", page.eval_on_selector(".print-head", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 저장 패널 숨김", page.eval_on_selector("#btnSummary", "e => getComputedStyle(e.closest('.panel')).display") == "none")
        ok("인쇄에서 견적 바 숨김", page.eval_on_selector(".qbar", "e => getComputedStyle(e).display") == "none")
        ok("인쇄에서 CTA 숨김", page.eval_on_selector(".cta-bar", "e => getComputedStyle(e).display") == "none")
        ok("인쇄에서 바 범례 숨김", page.eval_on_selector(".bar-legend", "e => getComputedStyle(e).display") == "none")
        ok("인쇄에서 바 메타 숨김", page.eval_on_selector(".cut-meta", "e => getComputedStyle(e).display") == "none")
        ok("인쇄에서 판정 보임", page.eval_on_selector("#verdict", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 법적 고지 보임", page.eval_on_selector(".print-legal", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 바 차트 보임", page.eval_on_selector("#barChart", "e => getComputedStyle(e).display") != "none")
        ok("인쇄 머리 판정 P3", "과다청구 의심" in page.inner_text("#p-verdict"), page.inner_text("#p-verdict"))
        ok("인쇄 머리 요약 P3", "5.6%" in page.inner_text("#p-summary") and "2,871,800" in page.inner_text("#p-summary") and "3,400,000" in page.inner_text("#p-summary"), page.inner_text("#p-summary"))
        pdf3 = os.path.join(SHOT, "07-print-preset3.pdf")
        page.pdf(format="A4", print_background=True, path=pdf3)
        ok("인쇄 PDF P3 생성", os.path.getsize(pdf3) > 15000, os.path.getsize(pdf3))
        ok("인쇄 PDF P3 1장", pdf_pages(pdf3) == 1, pdf_pages(pdf3))

        page.emulate_media(media="screen")
        page.click("#presets .pill[data-preset=slab-ok]")
        page.wait_for_timeout(250)
        page.emulate_media(media="print")
        page.wait_for_timeout(250)
        ok("인쇄 머리 판정 P1", "적정" in page.inner_text("#p-verdict"), page.inner_text("#p-verdict"))
        ok("인쇄 머리 요약 P1", "1.8%" in page.inner_text("#p-summary") and "1,095,192" in page.inner_text("#p-summary") and "1,120,000" in page.inner_text("#p-summary"), page.inner_text("#p-summary"))
        ok("인쇄 바 15행", page.eval_on_selector_all("#barChart .cut-row", "e => e.length") == 15)
        page.screenshot(path=os.path.join(SHOT, "06-print.png"), full_page=True)
        pdf1 = os.path.join(SHOT, "07-print.pdf")
        page.pdf(format="A4", print_background=True, path=pdf1)
        ok("인쇄 PDF P1 생성", os.path.getsize(pdf1) > 15000, os.path.getsize(pdf1))
        ok("인쇄 PDF P1 1장", pdf_pages(pdf1) == 1, pdf_pages(pdf1))
        page.emulate_media(media="screen")
        page.wait_for_timeout(200)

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
        ok("모바일 부재 행 4", mob.eval_on_selector_all("#memberBody .mem-row", "e => e.length") == 4)
        ok("모바일 부위 행 2", mob.eval_on_selector_all("#sectionBody .sec-row", "e => e.length") == 2)
        ok("모바일 바 15행", mob.eval_on_selector_all("#barChart .cut-row", "e => e.length") == 15)
        ok("모바일 CTA 바 보임", mob.eval_on_selector(".cta-bar", "e => e.getBoundingClientRect().height") > 40,
           mob.eval_on_selector(".cta-bar", "e => e.getBoundingClientRect().height"))
        ok("모바일 CTA 링크 2개", mob.eval_on_selector_all(".cta-bar a", "e => e.length") == 2)
        ok("본문이 CTA에 가리지 않음",
           mob.evaluate("""() => { const b=document.body; const bar=document.querySelector('.cta-bar');
              const pb=parseFloat(getComputedStyle(b).paddingBottom); return pb >= bar.getBoundingClientRect().height - 2; }"""))
        small = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('.btn, .pill, input[type=text], input[type=number], select, .chk, .slot-btn, .cta-bar a, .tdel, .row-add, .brand')];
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
        ok("모바일 바 차트 100% 채움", mob.evaluate("""() => [...document.querySelectorAll('#barChart .cut-row')].every(r => {
            const bar = r.querySelector('.cut-bar'); const bw = bar.getBoundingClientRect().width;
            const sum = [...bar.querySelectorAll('.seg')].reduce((a, s) => a + s.getBoundingClientRect().width, 0);
            return Math.abs(sum / bw * 100 - 100) < 1.5;
        })"""))
        mob.click("#presets .pill[data-preset=overquote]")
        mob.wait_for_timeout(350)
        ok("모바일 프리셋3 전환", mob.inner_text("#vbadgeText").strip() == "과다청구 의심" and val(mob, "#k-total") == 2871800, mob.inner_text("#vbadgeText"))
        ok("모바일 전환 후 가로 스크롤 없음", mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        ok("모바일 바 10행", mob.eval_on_selector_all("#barChart .cut-row", "e => e.length") == 10)
        mob.click("#addMember")
        mob.wait_for_timeout(250)
        ok("모바일 부재 추가 4행", mob.eval_on_selector_all("#memberBody .mem-row", "e => e.length") == 4)
        ok("모바일 부재 추가 후 가로 스크롤 없음", mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        mob.fill("#memberBody .mem-row:last-child [data-f=length]", "1000")
        mob.fill("#memberBody .mem-row:last-child [data-f=qty]", "2")
        mob.wait_for_timeout(300)
        ok("모바일 부재 추가 계산", val(mob, "#k-bars") > 10, mob.inner_text("#k-bars"))
        mob.screenshot(path=os.path.join(SHOT, "08-mobile.png"), full_page=True)
        ok("모바일 콘솔 에러 0", len(merr) == 0, merr[:2])

        ok("page __errors 0", page.evaluate("window.__errors.length") == 0, page.evaluate("window.__errors"))
        ok("데스크톱 콘솔 에러 0", len(errors) == 0, errors[:3])
        browser.close()
finally:
    if srv:
        srv.terminate()

print("\nE2E %d/%d 통과" % (len([c for c in checks if c["pass"]]), len(checks)))
