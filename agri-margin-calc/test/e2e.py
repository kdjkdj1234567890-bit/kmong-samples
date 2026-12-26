"""AgriMargin Calc 실제 브라우저 E2E — Playwright(Chromium)
로컬 http 서버(또는 라이브 주소)에서 페이지를 열고 콘솔 에러 0, 1920px 가로 스크롤 0,
프리셋 4종(감귤·한라봉·설향 딸기·포장 김치 2026 과세) 전환, 채널 5종(스마트스토어 기본·마케팅링크·쿠팡 MP·팔랑·쿠팡 파트너스),
Npay 요율·팔랑 수수료·원천징수 변경, 과세 토글, 판매가 경계(적자·마진 부족·목표 근접·목표 달성),
CS·광고·택배 비율, 무사업자 한도(건수·금액·직전 연도·80% 경고·도달),
KPI·SVG 차트 2종·마진 정산표·채널 비교표·한도 바·진단, localStorage 저장/불러오기/삭제·새로고침 유지,
CSV 내려받기, 요약 복사, 인쇄 CSS·PDF 1장, 390px 모바일 반응형(가로 스크롤 0·터치 44px·글자 16px)을 검증한다
사용: python3 test/e2e.py
      REG_BASE=https://... python3 test/e2e.py   (라이브 주소 대상, 로컬 서버 기동 생략)
"""
import os, sys, re, time, subprocess, urllib.request
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("REG_E2E_PORT", "8849"))
BASE = os.environ.get("REG_BASE", "http://127.0.0.1:%d" % PORT)
SHOT = os.environ.get("REG_SHOT_DIR", os.path.join(ROOT, "screenshots"))
os.makedirs(SHOT, exist_ok=True)
_sp = urlsplit(BASE)
ORIGIN = _sp.scheme + "://" + _sp.netloc
SLOT_KEY = "agrimargin-calc.slots.v1"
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


def set_input(page, sel, value):
    page.fill(sel, str(value))
    page.wait_for_timeout(60)


def select(page, sel, value):
    page.select_option(sel, value)
    page.wait_for_timeout(80)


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
        page.wait_for_timeout(350)

        # 0. 기본 상태
        ok("HTTP 200 인덱스", http_status(BASE + "/") == 200, http_status(BASE + "/"))
        ok("HTTP 200 엔진", http_status(BASE + "/engine.js") == 200, http_status(BASE + "/engine.js"))
        ok("page errors 0", page.evaluate("window.__errors.length") == 0, page.evaluate("window.__errors"))
        ok("콘솔 에러 0", len(errors) == 0, errors[:3])
        ok("window.__ready", page.evaluate("window.__ready === true"))
        ok("데스크톱 1920px 가로 스크롤 없음",
           page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           page.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        ok("화면에서 print-head 숨김", page.eval_on_selector(".print-head", "e => getComputedStyle(e).display") == "none")
        ok("화면에서 print-legal 숨김", page.eval_on_selector(".print-legal", "e => getComputedStyle(e).display") == "none")
        ok("브랜드 링크 허브(../)", page.eval_on_selector(".brand", "e => e.getAttribute('href')") == "../")
        ok("CTA 허브 링크(../)", page.eval_on_selector(".cta-bar a.ghost", "e => e.getAttribute('href')") == "../")
        ok("CTA 크몽 의뢰 링크", "kmong.com/gig/893254" in page.eval_on_selector(".cta-bar a.main", "e => e.getAttribute('href')"))
        ok("CTA 40종 문구", "40종" in page.inner_text(".cta-bar") and "40종" in page.inner_text(".cta-bar a.ghost"), page.inner_text(".cta-bar"))
        ok("lang=ko", page.evaluate("document.documentElement.lang") == "ko")
        ok("title", "AgriMargin Calc" in page.title(), page.title())
        ok("meta description", "위탁판매" in page.eval_on_selector("meta[name=description]", "e => e.content"))
        ok("canonical", page.eval_on_selector("link[rel=canonical]", "e => e.href").endswith("/kmong-samples/agri-margin-calc/"),
           page.eval_on_selector("link[rel=canonical]", "e => e.href"))
        ok("noindex 없음", "noindex" not in page.content().lower())
        ok("프리셋 4종", page.locator("#presets .pill").count() == 4)
        ok("채널 옵션 5종", page.locator("#in-channel option").count() == 5)
        ok("과세 옵션 2종", page.locator("#in-taxMode option").count() == 2)
        ok("Npay 옵션 5종", page.locator("#in-npayPct option").count() == 5)
        ok("기본 프리셋 감귤 active", "on" in page.eval_on_selector('button[data-preset="gamgyul"]', "e => e.className"))
        ok("채널 5종 이름", all(s in page.inner_text("#in-channel") for s in ["스마트스토어", "쿠팡 마켓플레이스", "팔랑", "쿠팡 파트너스"]))

        # 1. 감귤 프리셋
        ok("감귤 판정", page.inner_text("#vbadgeText") == "목표 달성", page.inner_text("#vbadgeText"))
        ok("감귤 vtitle", "목표 마진 18%" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        ok("hero 채널 요율 6.63%", "6.63" in page.inner_text("#h-fee"), page.inner_text("#h-fee"))
        ok("hero 박스당 순익 4,337원", val(page, "#h-profit") == 4337, page.inner_text("#h-profit"))
        ok("hero 실마진 18.1%", "18.1%" in page.inner_text("#h-margin"), page.inner_text("#h-margin"))
        ok("hero 한도 50건", val(page, "#h-limit") == 50, page.inner_text("#h-limit"))
        ok("KPI 권장 판매가 23,900", val(page, "#k-rec") == 23900, page.inner_text("#k-rec"))
        ok("KPI 판매가 23,900", val(page, "#k-sale") == 23900)
        ok("KPI 수수료 1,585", val(page, "#k-fee") == 1585)
        ok("KPI 순익 4,337", val(page, "#k-profit") == 4337)
        ok("KPI 실마진 18.1", val(page, "#k-margin") == 18.1)
        ok("KPI 손익분기 19,153", val(page, "#k-be") == 19153)
        ok("KPI 남은 건수 50", val(page, "#k-remain") == 50)
        ok("KPI 추가 가능 50", val(page, "#k-units") == 50)
        ok("kpi-rec hl", "hl" in page.eval_on_selector("#kpi-rec", "e => e.className"))
        ok("reason 목표 달성", "목표 마진 18% 달성" in page.inner_text("#vReasons"), page.inner_text("#vReasons"))
        ok("reason 순익", "박스당 순익 4,337원" in page.inner_text("#vReasons"))
        ok("basis 채널", "스마트스토어(기본)" in page.inner_text("#b-channel") and "6.63%" in page.inner_text("#b-channel"), page.inner_text("#b-channel"))
        ok("basis 순익", "4,337원" in page.inner_text("#b-profit") and "18.1%" in page.inner_text("#b-profit"), page.inner_text("#b-profit"))
        ok("basis 권장·손익분기", "23,900원" in page.inner_text("#b-rec") and "19,153원" in page.inner_text("#b-rec"), page.inner_text("#b-rec"))
        ok("basis 한도", "50건" in page.inner_text("#b-limit") and "44,000,000원" in page.inner_text("#b-limit"), page.inner_text("#b-limit"))
        ok("basis rule 순익 수식", "4,337원" in page.inner_text("#b-rule") and "권장 판매가" in page.inner_text("#b-rule"), page.inner_text("#b-rule")[:120])
        ok("파생 채널 요율", "6.63%" in page.inner_text("#feeDerived") and "Npay 3.630%" in page.inner_text("#feeDerived"), page.inner_text("#feeDerived"))
        ok("파생 원가", "19,563원" in page.inner_text("#costDerived"), page.inner_text("#costDerived"))
        ok("파생 한도", "안전" in page.inner_text("#limitDerived") and "50건" in page.inner_text("#limitDerived"), page.inner_text("#limitDerived"))

        # 2. SVG 차트
        ok("costSvg 존재", page.locator("#costSvg").count() == 1)
        segs = page.eval_on_selector_all("#costSvg .cost-seg", "els => els.map(e => e.getAttribute('data-seg'))")
        ok("비용 구성 세그먼트", segs == ["supply", "ship", "fee", "cs", "profit"], segs)
        ok("channelSvg 존재", page.locator("#channelSvg").count() == 1)
        bars = page.eval_on_selector_all("#channelSvg .ch-bar", "els => els.map(e => [e.getAttribute('data-channel'), +e.getAttribute('data-profit')])")
        ok("채널 막대 5개", len(bars) == 5, bars)
        ok("채널 막대 값", dict(bars) == {"smartstore_basic": 4337, "smartstore_marketing": 4815, "coupang_mp": 3135, "pallang": 5085, "partners": 693}, bars)
        ok("차트 best = 팔랑", "팔랑 ★" in page.inner_text("#channelChart"), page.inner_text("#channelChart")[:200])
        ok("차트 active = 스마트스토어(기본)", "스마트스토어(기본) ●" in page.inner_text("#channelChart"))
        ok("costLegend 8항목", page.locator("#costLegend .lg").count() == 8, page.locator("#costLegend .lg").count())
        ok("차트 설명", "판매가 23,900원" in page.inner_text("#chartNote"), page.inner_text("#chartNote")[:80])

        # 3. 마진 정산표
        rows = page.eval_on_selector_all("#tableBody tr", "els => els.map(e => e.getAttribute('data-row'))")
        ok("정산표 행", rows == ["sale", "supply", "shipping", "fee", "ad", "cs", "vat", "totalCost", "profit", "margin", "recommended", "breakeven"], rows)
        ok("정산표 순익 4,337", val(page, "#t-profit") == 4337)
        ok("정산표 수수료 1,585", val(page, "#t-fee") == 1585)
        ok("정산표 부가세 0", val(page, "#t-vat") == 0)
        ok("정산표 권장 23,900", val(page, "#t-recommended") == 23900)
        ok("정산표 손익분기 19,153", val(page, "#t-breakeven") == 19153)
        ok("정산표 note", "박스당 순익 =" in page.inner_text("#tableNote") and "4,337원" in page.inner_text("#tableNote"))

        # 4. 채널 비교표
        ch_rows = page.eval_on_selector_all("#chTableBody tr", "els => els.map(e => e.getAttribute('data-channel'))")
        ok("채널표 5행", ch_rows == ["smartstore_basic", "smartstore_marketing", "coupang_mp", "pallang", "partners"], ch_rows)
        ok("채널표 현재 강조", "activeopt" in page.eval_on_selector('#chTableBody tr[data-channel="smartstore_basic"]', "e => e.className"))
        ok("채널표 팔랑 순익최고 chip", "순익 최고" in page.inner_text('#chTableBody tr[data-channel="pallang"]'))
        ok("채널표 파트너스 무자본 chip", "무자본" in page.inner_text('#chTableBody tr[data-channel="partners"]'))
        ok("채널표 비고", "6.63" in page.inner_text("#chNote") or "5,085원" in page.inner_text("#chNote"), page.inner_text("#chNote")[:100])

        # 5. 한도 바
        ok("한도 바 3개", page.locator("#limitBars .lbar").count() == 3)
        ok("한도 바 첫 줄 0 / 50건", "0 / 50건" in page.inner_text('#limitBars .lbar[data-limit="구매확정 건수"]'), page.inner_text('#limitBars .lbar[data-limit="구매확정 건수"]'))
        ok("한도 박스 안전", "안전" in page.inner_text("#limitBox"))
        ok("한도 note", "통신판매업 신고번호" in page.inner_text("#limitNote") and "4,400만 원" in page.inner_text("#limitNote"))

        # 6. 진단
        ok("진단 li 6개 이상", page.locator("#finds li").count() >= 6, page.locator("#finds li").count())
        ok("진단 면세", "면세 원물(0%)" in page.inner_text("#finds"))
        ok("진단 수수료", "채널 수수료 1,585원" in page.inner_text("#finds"))
        ok("진단 한도 여유", "무사업자 한도 여유" in page.inner_text("#finds"))
        ok("진단 6건이면 인쇄 안내 없음", page.inner_text("#printMore") == "", page.inner_text("#printMore"))

        page.screenshot(path=os.path.join(SHOT, "01-preset-gamgyul.png"), full_page=True)

        # 7. 판매가 경계
        set_input(page, "#in-salePrice", 15000)
        ok("적자 판정", page.inner_text("#vbadgeText") == "적자", page.inner_text("#vbadgeText"))
        ok("적자 순익 -3,795", val(page, "#k-profit") == -3795, page.inner_text("#k-profit"))
        ok("적자 kpi bad", "bad" in page.eval_on_selector("#kpi-profit", "e => e.className"))
        ok("적자 진단", "적자 — 판매가가 원가·수수료보다 낮습니다" in page.inner_text("#finds"))
        ok("적자 차트 세그먼트에 순익 없음", "profit" not in page.eval_on_selector_all("#costSvg .cost-seg", "els => els.map(e => e.getAttribute('data-seg'))"))
        ok("적자 차트 음수 막대 4(파트너스만 양수)", page.locator("#channelSvg .ch-bar.neg").count() == 4, page.locator("#channelSvg .ch-bar.neg").count())
        ok("적자 파트너스 막대 양수", page.eval_on_selector('#channelSvg .ch-bar[data-channel="partners"]', "e => +e.getAttribute('data-profit')") == 435, page.eval_on_selector('#channelSvg .ch-bar[data-channel="partners"]', "e => e.getAttribute('data-profit')"))
        ok("적자 hero 순익", val(page, "#h-profit") == -3795)

        set_input(page, "#in-salePrice", 21000)
        ok("마진 부족 판정", page.inner_text("#vbadgeText") == "마진 부족", page.inner_text("#vbadgeText"))
        ok("마진 부족 순익 1,688", val(page, "#k-profit") == 1688)
        ok("마진 부족 kpi warn", "warn" in page.eval_on_selector("#kpi-margin", "e => e.className"))

        set_input(page, "#in-salePrice", 23000)
        ok("목표 근접 판정", page.inner_text("#vbadgeText") == "목표 근접", page.inner_text("#vbadgeText"))
        ok("목표 근접 순익 3,515", val(page, "#k-profit") == 3515)
        ok("목표 근접 진단", "목표 근접" in page.inner_text("#finds"))

        set_input(page, "#in-salePrice", 0)
        ok("판매가 0 입력 대기", page.inner_text("#vbadgeText") == "입력 대기", page.inner_text("#vbadgeText"))
        ok("판매가 0 차트 안내", "판매가를 입력하면" in page.inner_text("#costChart") and "판매가를 입력하면" in page.inner_text("#channelChart"))
        ok("판매가 0 진단 1건", page.locator("#finds li").count() == 1, page.locator("#finds li").count())

        page.click("#btnReset")
        page.wait_for_timeout(150)
        ok("초기화 후 감귤 복귀", page.inner_text("#vbadgeText") == "목표 달성" and val(page, "#k-profit") == 4337)

        # 8. 프리셋 2·3·4
        page.click('button[data-preset="hallabong"]')
        page.wait_for_timeout(150)
        ok("한라봉 판정", page.inner_text("#vbadgeText") == "목표 달성")
        ok("한라봉 권장 30,700", val(page, "#k-rec") == 30700)
        ok("한라봉 수수료 2,035", val(page, "#k-fee") == 2035)
        ok("한라봉 순익 5,551", val(page, "#k-profit") == 5551)
        ok("한라봉 손익분기 24,625", val(page, "#k-be") == 24625)

        page.click('button[data-preset="strawberry"]')
        page.wait_for_timeout(150)
        ok("딸기 채널 쿠팡 MP", page.eval_on_selector("#in-channel", "e => e.value") == "coupang_mp")
        ok("딸기 판정", page.inner_text("#vbadgeText") == "목표 달성")
        ok("딸기 요율 11.66", "11.66" in page.inner_text("#feeDerived"), page.inner_text("#feeDerived"))
        ok("딸기 수수료 5,002", val(page, "#k-fee") == 5002)
        ok("딸기 CS 2,145", val(page, "#t-cs") == 2145)
        ok("딸기 순익 7,753", val(page, "#k-profit") == 7753)
        ok("딸기 권장 42,900", val(page, "#k-rec") == 42900)
        ok("딸기 진단 쿠팡 MP", "쿠팡 MP 수수료 11.66%" in page.inner_text("#finds"))
        ok("딸기 진단 CS", "CS·변질 손실률 5.0%" in page.inner_text("#finds"))
        ok("딸기 진단 7건 → 인쇄 안내", "상위 6건" in page.inner_text("#printMore") and "나머지 1건" in page.inner_text("#printMore"), page.inner_text("#printMore"))
        ok("딸기 Npay 필드 숨김", page.eval_on_selector("#f-npayPct", "e => e.hidden") is True)
        page.screenshot(path=os.path.join(SHOT, "02-preset-strawberry.png"), full_page=True)

        page.click('button[data-preset="kimchi"]')
        page.wait_for_timeout(150)
        ok("김치 과세 선택", page.eval_on_selector("#in-taxMode", "e => e.value") == "taxable")
        ok("김치 판정", page.inner_text("#vbadgeText") == "목표 달성")
        ok("김치 부가세 918", val(page, "#t-vat") == 918)
        ok("김치 수수료 1,465", val(page, "#k-fee") == 1465)
        ok("김치 순익 3,996", val(page, "#k-profit") == 3996)
        ok("김치 권장 22,100", val(page, "#k-rec") == 22100)
        ok("김치 한도 근접", "near" in page.eval_on_selector("#limitBox", "e => e.className"))
        ok("김치 한도 메시지", "한도 80% 돌파" in page.inner_text("#limitBox"), page.inner_text("#limitBox"))
        ok("김치 남은 3건", val(page, "#k-remain") == 3)
        ok("김치 추가 3건", val(page, "#k-units") == 3)
        ok("김치 진단 과세", "2026-01-01 과세 전환 상품" in page.inner_text("#finds") and "부가세 918원" in page.inner_text("#finds"))
        ok("김치 면세 문구 없음", "면세 원물(0%)" not in page.inner_text("#finds"))
        ok("김치 한도 바 94%", "47 / 50건" in page.inner_text('#limitBars .lbar[data-limit="구매확정 건수"]'), page.inner_text('#limitBars .lbar[data-limit="구매확정 건수"]'))
        ok("김치 한도 바 near", "near" in page.eval_on_selector('#limitBars .lbar[data-limit="구매확정 건수"]', "e => e.className"))
        ok("김치 KPI 남은금액", "4,500,000원" in page.inner_text("#k-remain-s"), page.inner_text("#k-remain-s"))
        page.screenshot(path=os.path.join(SHOT, "03-preset-kimchi.png"), full_page=True)

        # 9. 채널 전환
        page.click('button[data-preset="gamgyul"]')
        page.wait_for_timeout(120)
        select(page, "#in-channel", "smartstore_marketing")
        ok("마케팅링크 요율 4.63", "4.63%" in page.inner_text("#feeDerived"), page.inner_text("#feeDerived"))
        ok("마케팅링크 수수료 1,107", val(page, "#k-fee") == 1107)
        ok("마케팅링크 순익 4,815", val(page, "#k-profit") == 4815)
        ok("마케팅링크 진단", "마케팅링크 1%" in page.inner_text("#finds"))

        select(page, "#in-channel", "coupang_mp")
        ok("쿠팡 MP 수수료 2,787", val(page, "#k-fee") == 2787)
        ok("쿠팡 MP 순익 3,135", val(page, "#k-profit") == 3135)
        ok("쿠팡 MP 판정", page.inner_text("#vbadgeText") == "목표 근접", page.inner_text("#vbadgeText"))
        ok("쿠팡 MP 진단", "쿠팡 MP 수수료 11.66%" in page.inner_text("#finds"))
        ok("쿠팡 MP 모든 세부필드 숨김", page.eval_on_selector("#f-npayPct", "e => e.hidden") and page.eval_on_selector("#f-pallangFeePct", "e => e.hidden") and page.eval_on_selector("#f-withholdingPct", "e => e.hidden"))

        select(page, "#in-channel", "pallang")
        ok("팔랑 필드 보임", page.eval_on_selector("#f-pallangFeePct", "e => e.hidden") is False)
        ok("팔랑 기본 요율 3.5", "3.50%" in page.inner_text("#feeDerived"), page.inner_text("#feeDerived"))
        ok("팔랑 기본 수수료 837", val(page, "#k-fee") == 837)
        ok("팔랑 기본 순익 5,085", val(page, "#k-profit") == 5085)
        set_input(page, "#in-pallangFeePct", 5)
        ok("팔랑 5% 수수료 1,195", val(page, "#k-fee") == 1195)
        ok("팔랑 5% 순익 4,727", val(page, "#k-profit") == 4727)
        ok("팔랑 진단", "팔랑 수수료는 입력형" in page.inner_text("#finds"))

        select(page, "#in-channel", "partners")
        ok("파트너스 원천징수 필드 보임", page.eval_on_selector("#f-withholdingPct", "e => e.hidden") is False)
        ok("파트너스 판정", page.inner_text("#vbadgeText") == "제휴 수익형", page.inner_text("#vbadgeText"))
        ok("파트너스 순익 693", val(page, "#k-profit") == 693)
        ok("파트너스 수수료 0", val(page, "#k-fee") == 0)
        ok("파트너스 권장 —", page.inner_text("#k-rec") == "—")
        ok("파트너스 손익분기 —", page.inner_text("#k-be") == "—")
        ok("파트너스 hero 요율 2.90", "2.90" in page.inner_text("#h-fee"), page.inner_text("#h-fee"))
        ok("파트너스 파생 문구", "제휴 3%" in page.inner_text("#feeDerived") and "2.901%" in page.inner_text("#feeDerived"), page.inner_text("#feeDerived"))
        ok("파트너스 정산표 행", page.eval_on_selector_all("#tableBody tr", "els => els.map(e => e.getAttribute('data-row'))") == ["sale", "affiliate", "withholding", "profit", "margin"])
        ok("파트너스 정산표 실수령 693", val(page, "#t-profit") == 693)
        ok("파트너스 정산표 원천징수 -24", val(page, "#t-withholding") == -24, page.inner_text("#t-withholding"))
        ok("파트너스 진단 대가성", "대가성 문구 필수" in page.inner_text("#finds"))
        ok("파트너스 진단 15만", "15만 원" in page.inner_text("#finds"))
        ok("파트너스 차트 세그먼트", page.eval_on_selector_all("#costSvg .cost-seg", "els => els.map(e => e.getAttribute('data-seg'))") == ["partner", "rest"])
        ok("파트너스 basis rule", "실수령률 2.901%" in page.inner_text("#b-rule"), page.inner_text("#b-rule"))
        set_input(page, "#in-withholdingPct", 2.2)
        ok("파트너스 2.2% 순익 701", val(page, "#k-profit") == 701, page.inner_text("#k-profit"))
        ok("파트너스 2.2% 진단 문구", "2027-01-01 지급분부터 2.2%" not in page.inner_text("#finds") and "원천징수 2.2%" in page.inner_text("#finds"))
        page.screenshot(path=os.path.join(SHOT, "04-partners.png"), full_page=True)

        # 10. Npay 요율
        page.click('button[data-preset="gamgyul"]')
        page.wait_for_timeout(120)
        select(page, "#in-npayPct", "1.947")
        ok("Npay 1.947 요율 4.95", "4.95%" in page.inner_text("#feeDerived") and "Npay 1.947%" in page.inner_text("#feeDerived"), page.inner_text("#feeDerived"))
        ok("Npay 1.947 수수료 1,182", val(page, "#k-fee") == 1182)
        ok("Npay 1.947 순익 4,740", val(page, "#k-profit") == 4740)
        select(page, "#in-npayPct", "3.630")

        # 11. 비용 입력
        set_input(page, "#in-adPct", 10)
        ok("광고비 10% 차감 2,390", val(page, "#t-ad") == 2390)
        ok("광고비 순익 1,947", val(page, "#k-profit") == 1947)
        ok("광고비 진단", "광고비 2,390원" in page.inner_text("#finds"))
        set_input(page, "#in-adPct", 0)
        set_input(page, "#in-csLossPct", 5)
        ok("CS 5% 차감 1,195", val(page, "#t-cs") == 1195)
        ok("CS 5% 순익 3,620", val(page, "#k-profit") == 3620)
        ok("CS 5% 진단 warn", "신선식품 CS·변질 손실률 5.0%" in page.inner_text("#finds"))
        set_input(page, "#in-csLossPct", 2)
        set_input(page, "#in-otherCost", 500)
        ok("기타 500 순익 3,837", val(page, "#k-profit") == 3837)
        set_input(page, "#in-otherCost", 0)
        set_input(page, "#in-supplyCost", 0)
        ok("공급가 0 진단", "공급가 0원" in page.inner_text("#finds"))
        set_input(page, "#in-supplyCost", 14000)
        set_input(page, "#in-name", "테스트 감귤 3kg")
        ok("상품명 반영", "테스트 감귤 3kg" in page.inner_text("#p-title") and "테스트 감귤 3kg" in page.inner_text("#b-note"))
        page.click('button[data-preset="gamgyul"]')
        page.wait_for_timeout(120)

        # 12. 한도 경계
        set_input(page, "#in-orders", 39)
        ok("건수 39 안전", "limit-box" == page.eval_on_selector("#limitBox", "e => e.className"), page.eval_on_selector("#limitBox", "e => e.className"))
        ok("건수 39 남은 11건", val(page, "#k-remain") == 11)
        set_input(page, "#in-orders", 40)
        ok("건수 40 80% 경고", "near" in page.eval_on_selector("#limitBox", "e => e.className"))
        ok("건수 40 한도 바 near", "near" in page.eval_on_selector('#limitBars .lbar[data-limit="구매확정 건수"]', "e => e.className"))
        set_input(page, "#in-orders", 50)
        ok("건수 50 도달", "over" in page.eval_on_selector("#limitBox", "e => e.className"))
        ok("건수 50 메시지", "통신판매업 신고번호" in page.inner_text("#limitBox"), page.inner_text("#limitBox"))
        ok("건수 50 추가 0", val(page, "#k-units") == 0)
        ok("건수 50 진단 bad", "무사업자 한도 도달" in page.inner_text("#finds"))
        ok("건수 50 kpi bad", "bad" in page.eval_on_selector("#kpi-remain", "e => e.className"))
        set_input(page, "#in-orders", 0)
        set_input(page, "#in-salesYtd", 44000000)
        ok("금액 4,400만 도달", "over" in page.eval_on_selector("#limitBox", "e => e.className") and "사업자 전환 안내" in page.inner_text("#limitBox"), page.inner_text("#limitBox"))
        set_input(page, "#in-salesYtd", 35200000)
        ok("금액 3,520만 80% 경고", "near" in page.eval_on_selector("#limitBox", "e => e.className"))
        set_input(page, "#in-salesYtd", 0)
        set_input(page, "#in-salesPrev", 48000000)
        ok("직전 4,800만 도달", "over" in page.eval_on_selector("#limitBox", "e => e.className") and "직전 연도" in page.inner_text("#limitBox"), page.inner_text("#limitBox"))
        set_input(page, "#in-salesPrev", 0)
        set_input(page, "#in-salesYtd", 43500000)
        set_input(page, "#in-orders", 10)
        ok("금액 한도 우선(20건)", val(page, "#k-units") == 20, page.inner_text("#k-units"))
        ok("먼저 걸리는 한도 금액", "누적 4,400만 원" in page.inner_text("#k-units-s"), page.inner_text("#k-units-s"))
        page.click('button[data-preset="gamgyul"]')
        page.wait_for_timeout(120)

        # 13. 저장·불러오기·삭제
        page.evaluate("localStorage.removeItem('%s')" % SLOT_KEY)
        page.reload(wait_until="load")
        page.wait_for_timeout(300)
        ok("새로고침 후 저장 없음", "저장한 상품이 없습니다" in page.inner_text("#slotList"))
        page.click('button[data-preset="kimchi"]')
        page.wait_for_timeout(120)
        page.click("#btnSaveSlot")
        page.wait_for_timeout(150)
        ok("저장 후 slot 1개", page.locator("#slotList .slot").count() == 1, page.locator("#slotList .slot").count())
        ok("slot 요약", "포장 김치 2kg" in page.inner_text("#slotList") and "한도 80%↑" in page.inner_text("#slotList"), page.inner_text("#slotList"))
        saved = page.evaluate("JSON.parse(localStorage.getItem('%s')).length" % SLOT_KEY)
        ok("localStorage 1개", saved == 1, saved)
        page.reload(wait_until="load")
        page.wait_for_timeout(300)
        ok("새로고침 후 slot 유지", page.locator("#slotList .slot").count() == 1)
        page.click("#slotList .slot button[data-act=load]")
        page.wait_for_timeout(150)
        ok("불러오기 후 김치", page.eval_on_selector("#in-name", "e => e.value") == "포장 김치 2kg (2026 과세)" and val(page, "#k-profit") == 3996)
        ok("불러오기 후 과세", page.eval_on_selector("#in-taxMode", "e => e.value") == "taxable")
        ok("불러오기 후 한도", val(page, "#k-remain") == 3)
        page.click("#slotList .slot button[data-act=del]")
        page.wait_for_timeout(150)
        ok("삭제 후 빈 목록", "저장한 상품이 없습니다" in page.inner_text("#slotList"))
        ok("삭제 후 localStorage 0", page.evaluate("JSON.parse(localStorage.getItem('%s') || '[]').length" % SLOT_KEY) == 0)

        # 최대 8개 제한
        page.evaluate("""
          (function(){
            var arr = [];
            for (var i = 0; i < 8; i++) arr.push({id:'x'+i, label:'상품'+i, savedLabel:'2026-12-26 10:0'+i, channelShort:'스마트스토어(기본)', sale:'23,900', profit:'4,337', verdict:'목표 달성', limitLabel:'여유', input:{name:'상품'+i}});
            localStorage.setItem('%s', JSON.stringify(arr));
          })()
        """ % SLOT_KEY)
        page.reload(wait_until="load")
        page.wait_for_timeout(300)
        ok("slot 최대 8개 표시", page.locator("#slotList .slot").count() == 8, page.locator("#slotList .slot").count())
        page.click("#slotList .slot button[data-act=load]")
        page.wait_for_timeout(120)
        ok("불러오기 입력 반영", page.eval_on_selector("#in-name", "e => e.value") == "상품0")
        page.evaluate("localStorage.removeItem('%s')" % SLOT_KEY)
        page.reload(wait_until="load")
        page.wait_for_timeout(300)

        # 14. CSV·요약·인쇄
        with page.expect_download() as dl:
            page.click("#btnCsv")
        d = dl.value
        csv_path = os.path.join(SHOT, "_tmp.csv")
        d.save_as(csv_path)
        csv_text = open(csv_path, encoding="utf-8-sig").read()
        ok("CSV 파일명", d.suggested_filename.startswith("agrimargin-calc_") and d.suggested_filename.endswith(".csv"), d.suggested_filename)
        ok("CSV BOM·헤더", csv_text.startswith("구분,항목,값,단위/메모"), csv_text[:40])
        ok("CSV 순익 행", "정산,박스당 순익,4337,원" in csv_text)
        ok("CSV 채널비교", "채널비교,쿠팡 MP,3135" in csv_text)
        ok("CSV 한도", "한도,남은 건수,50,건" in csv_text)
        ok("CSV 면책", "참고용 시뮬레이션" in csv_text)
        os.remove(csv_path)

        page.click("#btnSummary")
        page.wait_for_timeout(250)
        clip = page.evaluate("navigator.clipboard.readText()")
        ok("요약 복사 상품명", "제주 노지온주 감귤 5kg" in clip, clip[:60])
        ok("요약 복사 요율", "6.63%" in clip and "박스당 순익 4,337원" in clip, clip[:200])
        ok("요약 복사 한도", "남은 50건" in clip)
        ok("요약 복사 면책", "참고용 시뮬레이션" in clip)
        ok("복사 토스트", "복사" in page.inner_text("#toast"), page.inner_text("#toast"))

        set_input(page, "#in-csLossPct", 10)
        page.click("#btnCalc")
        page.wait_for_timeout(150)
        ok("다시 계산 토스트", "다시 계산" in page.inner_text("#toast"), page.inner_text("#toast"))
        page.click('button[data-preset="gamgyul"]')
        page.wait_for_timeout(120)

        page.emulate_media(media="print")
        page.wait_for_timeout(150)
        ok("인쇄 제목 보임", page.eval_on_selector(".print-head", "e => getComputedStyle(e).display") != "none")
        ok("인쇄 입력패널 숨김", page.eval_on_selector(".inputs-panel", "e => getComputedStyle(e).display") == "none")
        ok("인쇄 CTA 숨김", page.eval_on_selector(".cta-bar", "e => getComputedStyle(e).display") == "none")
        ok("인쇄에서 법적 고지 보임", page.eval_on_selector(".print-legal", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 KPI 보임", page.eval_on_selector(".kpis", "e => getComputedStyle(e).display") != "none")
        ok("인쇄 진단 6건이면 안내 없음", page.inner_text("#printMore") == "")
        pdf1 = os.path.join(SHOT, "07-print.pdf")
        page.pdf(format="A4", print_background=True, path=pdf1)
        ok("인쇄 PDF 생성", os.path.getsize(pdf1) > 15000, os.path.getsize(pdf1))
        ok("인쇄 PDF 1장", pdf_pages(pdf1) == 1, pdf_pages(pdf1))
        page.screenshot(path=os.path.join(SHOT, "06-print.png"), full_page=True)
        page.emulate_media(media="screen")
        page.wait_for_timeout(100)
        page.click('button[data-preset="strawberry"]')
        page.wait_for_timeout(120)
        page.emulate_media(media="print")
        page.wait_for_timeout(120)
        ok("인쇄 진단 상위 6건(딸기)", "상위 6건" in page.inner_text("#printMore") and "나머지 1건" in page.inner_text("#printMore"), page.inner_text("#printMore"))
        page.emulate_media(media="screen")
        page.wait_for_timeout(100)

        # 15. 모바일 390px
        mobile = ctx.new_page()
        mobile.set_viewport_size({"width": 390, "height": 844})
        mobile.goto(BASE + "/", wait_until="load")
        mobile.wait_for_timeout(350)
        ok("모바일 390px 가로 스크롤 없음",
           mobile.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mobile.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        ok("모바일 패널 넘침 없음",
           mobile.evaluate("Array.from(document.querySelectorAll('.panel,.kpi,.verdict,.chart-box')).every(e => e.scrollWidth <= e.clientWidth + 1)"),
           mobile.evaluate("Array.from(document.querySelectorAll('.panel,.kpi,.verdict,.chart-box')).filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.className).slice(0,5)"))
        ok("모바일 입력 글자 16px",
           mobile.evaluate("Array.from(document.querySelectorAll('input[type=number],input[type=text],select')).every(e => parseFloat(getComputedStyle(e).fontSize) >= 16)"),
           mobile.evaluate("Array.from(document.querySelectorAll('input,select')).map(e => getComputedStyle(e).fontSize).slice(0,4)"))
        ok("모바일 입력 높이 44px+",
           mobile.evaluate("Array.from(document.querySelectorAll('input[type=number],input[type=text],select')).filter(e => e.getBoundingClientRect().height > 0).every(e => e.getBoundingClientRect().height >= 44)"),
           mobile.evaluate("Array.from(document.querySelectorAll('input,select')).filter(e => e.getBoundingClientRect().height > 0).map(e => Math.round(e.getBoundingClientRect().height)).slice(0,4)"))
        ok("모바일 버튼 44px+",
           mobile.evaluate("Array.from(document.querySelectorAll('.btn,.pill,.slot-btn,.cta-bar a,.brand')).filter(e => e.getBoundingClientRect().height > 0).every(e => e.getBoundingClientRect().height >= 44)"),
           mobile.evaluate("Array.from(document.querySelectorAll('.btn,.pill,.cta-bar a')).map(e => Math.round(e.getBoundingClientRect().height)).slice(0,6)"))
        ok("모바일 KPI 2열",
           mobile.evaluate("(() => { const els = Array.from(document.querySelectorAll('.kpis .kpi')).slice(0,2).map(e => Math.round(e.getBoundingClientRect().top)); return els[0] === els[1]; })()"))
        ok("모바일 CTA 허브·크몽",
           mobile.eval_on_selector(".cta-bar a.ghost", "e => e.getAttribute('href')") == "../" and "kmong.com/gig/893254" in mobile.eval_on_selector(".cta-bar a.main", "e => e.getAttribute('href')"))
        ok("모바일 콘솔 에러 0", mobile.evaluate("window.__errors.length") == 0, mobile.evaluate("window.__errors"))
        mobile.screenshot(path=os.path.join(SHOT, "08-mobile.png"), full_page=True)
        mobile.close()

        ok("최종 콘솔 에러 0", len(errors) == 0, errors[:3])
        ok("최종 page errors 0", page.evaluate("window.__errors.length") == 0)
        browser.close()
finally:
    if srv is not None:
        srv.terminate()

failed = [c for c in checks if not c["pass"]]
print("\nE2E %d/%d 통과" % (len(checks) - len(failed), len(checks)))
sys.exit(1 if failed else 0)
