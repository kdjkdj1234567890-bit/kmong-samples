"""PestQuote Guard 실제 브라우저 E2E — Playwright(Chromium)
로컬 http 서버(또는 라이브 주소)에서 페이지를 열고 콘솔 에러 0, 1920px 가로 스크롤 0,
프리셋 3종(식당 500㎡ 적정·어린이집 300㎡ 주의·학원 1,000㎡ 과다청구 의심) 전환,
시설 16종·면적·방문 횟수·초기비·계약기간·방역업체 원가 입력(적자·목표 미달·원가 0),
법정 의무소독(충족·미달·초과·면적 미만 비대상·조건·단독주택·공동화장실),
KPI 8종·SVG 차트 2종(게이지·원가 구성)·견적 대조표·원가 마진표·시설별 기준표·진단,
localStorage 저장/불러오기/삭제·새로고침 유지, CSV 내려받기, 요약 복사,
인쇄 CSS·PDF 1장, 390px 모바일 반응형(가로 스크롤 0·터치 44px·글자 16px)을 검증한다
사용: python3 test/e2e.py
      PQG_BASE=https://... python3 test/e2e.py   (라이브 주소 대상, 로컬 서버 기동 생략)
"""
import os, sys, re, time, subprocess, urllib.request
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("PQG_E2E_PORT", "8853"))
BASE = os.environ.get("PQG_BASE", "http://127.0.0.1:%d" % PORT)
SHOT = os.environ.get("PQG_SHOT_DIR", os.path.join(ROOT, "screenshots"))
os.makedirs(SHOT, exist_ok=True)
_sp = urlsplit(BASE)
ORIGIN = _sp.scheme + "://" + _sp.netloc
SLOT_KEY = "pestquote-guard.slots.v1"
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


def txt(page, sel):
    return re.sub(r"\s+", " ", page.inner_text(sel)).strip()


def val(page, sel):
    return num(txt(page, sel))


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
    page.wait_for_timeout(70)


def select(page, sel, value):
    page.select_option(sel, value)
    page.wait_for_timeout(100)


srv = None
if not os.environ.get("PQG_BASE"):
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
        ok("CTA 41종 문구", "41종" in txt(page, ".cta-bar") and "41종" in txt(page, ".cta-bar a.ghost"), txt(page, ".cta-bar"))
        ok("lang=ko", page.evaluate("document.documentElement.lang") == "ko")
        ok("title", "PestQuote Guard" in page.title(), page.title())
        ok("meta description", "방역" in page.eval_on_selector("meta[name=description]", "e => e.content") and "원가계산표" in page.eval_on_selector("meta[name=description]", "e => e.content"))
        ok("canonical", page.eval_on_selector("link[rel=canonical]", "e => e.href").endswith("/kmong-samples/pestquote-guard/"),
           page.eval_on_selector("link[rel=canonical]", "e => e.href"))
        ok("noindex 없음", "noindex" not in page.content().lower())
        ok("프리셋 3종", page.locator("#presets .pill").count() == 3)
        ok("시설 옵션 16종", page.locator("#in-facility option").count() == 16)
        ok("시설 옵션 첫 항목", txt(page, "#in-facility option >> nth=0") == "식품접객업소 (300㎡ 이상) · 연 9회", txt(page, "#in-facility option >> nth=0"))
        ok("시설 옵션 마지막", txt(page, "#in-facility option >> nth=-1") == "공동화장실 · 연 104회", txt(page, "#in-facility option >> nth=-1"))
        ok("기본 프리셋 식당 active", "on" in page.eval_on_selector('button[data-preset="restaurant"]', "e => e.className"))
        ok("프리셋 라벨", all(s in txt(page, "#presets") for s in ["식당 500㎡", "어린이집 300㎡", "학원 1,000㎡"]))

        # 1. 식당 500㎡ 프리셋 (적정)
        ok("식당 판정", txt(page, "#vbadgeText") == "적정", txt(page, "#vbadgeText"))
        ok("식당 vtitle", txt(page, "#vtitle") == "적정 — 기준 원가의 98.0%", txt(page, "#vtitle"))
        ok("식당 vsub", "견적 340,000원" in txt(page, "#vsub") and "연간 차액 -63,000원" in txt(page, "#vsub"), txt(page, "#vsub"))
        ok("hero 판정", txt(page, "#h-verdict") == "적정")
        ok("hero 기준 대비 98.0%", "98.0" in txt(page, "#h-ratio"), txt(page, "#h-ratio"))
        ok("hero 연간 차액 -63,000", val(page, "#h-diff") == -63000, txt(page, "#h-diff"))
        ok("hero 마진율 90.6%", "90.6" in txt(page, "#h-margin"), txt(page, "#h-margin"))
        ok("KPI 기준 1회 원가 347,000", val(page, "#k-ref") == 347000, txt(page, "#k-ref"))
        ok("KPI 견적 1회 340,000", val(page, "#k-quote") == 340000)
        ok("KPI 기준 대비 98.0", val(page, "#k-ratio") == 98.0, txt(page, "#k-ratio"))
        ok("KPI 연간 차액 -63,000", val(page, "#k-diff") == -63000)
        ok("KPI 법정 연간 기준 3,123,000", val(page, "#k-legalfee") == 3123000, txt(page, "#k-legalfee"))
        ok("KPI 회당 실원가 32,000", val(page, "#k-cost") == 32000)
        ok("KPI 회당 마진 308,000", val(page, "#k-margin") == 308000)
        ok("KPI 권장 견적가 50,000", val(page, "#k-rec") == 50000)
        ok("KPI 기준 보조문", "기본 313,000 + 추가 200㎡×170" in txt(page, "#k-ref-s"), txt(page, "#k-ref-s"))
        ok("KPI 견적 보조문", "초기비 0원" in txt(page, "#k-quote-s"), txt(page, "#k-quote-s"))
        ok("파생 기준 원가 문구", "기본료 313,000원 + 추가 200㎡ × 170원" in txt(page, "#refDerived"), txt(page, "#refDerived"))
        ok("파생 법정 문구", "연 9회 이상" in txt(page, "#legalDerived") and "4~9월 매월 1회" in txt(page, "#legalDerived"), txt(page, "#legalDerived"))
        ok("파생 법정 연간", val(page, "#legalQuick") == 3123000)
        ok("파생 방문 힌트 9회", txt(page, "#visitsHint") == "9회", txt(page, "#visitsHint"))
        ok("파생 견적 문구", "연간 견적 3,060,000원" in txt(page, "#quoteDerived"), txt(page, "#quoteDerived"))
        ok("파생 기준 대비", "98.0%" in txt(page, "#ratioQuick"), txt(page, "#ratioQuick"))
        ok("파생 원가 문구", "= 32,000원" in txt(page, "#opsDerived"), txt(page, "#opsDerived"))
        ok("파생 마진 문구", val(page, "#opsQuick") == 308000, txt(page, "#opsQuick"))
        ok("판정 이유칩 기준 대비", "기준 대비 98.0%" in txt(page, "#vReasons"), txt(page, "#vReasons"))
        ok("판정 이유칩 법정 충족", "법정 연 9회 충족" in txt(page, "#vReasons"), txt(page, "#vReasons"))
        ok("판정 이유칩 마진율", "마진율 90.6%" in txt(page, "#vReasons"))
        ok("판정 카드 class good", "good" in page.eval_on_selector("#verdict", "e => e.className"), page.eval_on_selector("#verdict", "e => e.className"))
        ok("판정 요약 시설", "식품접객업소 · 500㎡" in txt(page, "#b-fac"), txt(page, "#b-fac"))
        ok("판정 요약 기준", "347,000원" in txt(page, "#b-ref"), txt(page, "#b-ref"))
        ok("판정 요약 견적", "340,000원 × 연 9회" in txt(page, "#b-quote"), txt(page, "#b-quote"))
        ok("판정 요약 판정", "적정 · 기준의 98.0%" in txt(page, "#b-verdict"), txt(page, "#b-verdict"))
        ok("판정 요약 차액", "-63,000원 (연간)" in txt(page, "#b-diff"), txt(page, "#b-diff"))
        ok("판정 요약 법정", "연 9회 · 의무" in txt(page, "#b-legal"), txt(page, "#b-legal"))
        ok("산식 줄", "기준 1회 원가 = 기본료 313,000원 + (500 − 300) × 170원 = 347,000원" in txt(page, "#b-rule"), txt(page, "#b-rule"))

        # 2. 차트 2종
        ok("게이지 SVG", page.locator("#gaugeSvg").count() == 1)
        ok("게이지 data-ratio 98", abs(float(page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-ratio')")) - 98.0) < 0.2, page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-ratio')"))
        ok("게이지 구역 라벨 4종", all(s in txt(page, "#gaugeChart") for s in ["저가 주의", "적정", "주의", "과다청구 의심"]))
        ok("게이지 마커 라벨", "견적 340,000원 · 98.0%" in txt(page, "#gaugeChart"), txt(page, "#gaugeChart")[:200])
        ok("게이지 범례", "기준 1회 원가" in txt(page, "#gaugeLegend") and "100%" in txt(page, "#gaugeLegend"))
        ok("판정 눈금 강조 fair", "on fair" in page.eval_on_selector('#judgeScale span[data-zone="fair"]', "e => e.className"), page.eval_on_selector('#judgeScale span[data-zone="fair"]', "e => e.className"))
        ok("원가 구성 SVG", page.locator("#costSvg").count() == 1)
        ok("원가 구성 막대 6종(기타 0 제외)", page.locator("#costSvg .cost-seg").count() == 6, page.locator("#costSvg .cost-seg").count())
        ok("원가 구성 라벨", "견적 340,000원 = 실원가 32,000원 + 마진 +308,000원 (90.6%)" in txt(page, "#costChart"), txt(page, "#costChart")[:200])
        ok("원가 범례 마진", "마진 308,000원 · 90.6%" in txt(page, "#costLegend"), txt(page, "#costLegend"))
        ok("차트 안내", "점선" in txt(page, "#chartNote") and "347,000원" in txt(page, "#chartNote"))

        # 3. 견적 대조표
        ok("대조표 기본료", val(page, "#t-base") == 313000, txt(page, "#t-base"))
        ok("대조표 추가료", val(page, "#t-extra") == 34000, txt(page, "#t-extra"))
        ok("대조표 기준 1회 원가", val(page, "#t-ref") == 347000)
        ok("대조표 법정 횟수", txt(page, "#t-legalvisits") == "연 9회", txt(page, "#t-legalvisits"))
        ok("대조표 법정 연간 기준", val(page, "#t-legalannual") == 3123000)
        ok("대조표 견적 1회", val(page, "#t-quote") == 340000)
        ok("대조표 연간 방문", txt(page, "#t-visits") == "9회")
        ok("대조표 연간 견적 방문분", val(page, "#t-annualvisit") == 3060000)
        ok("대조표 초기 설치비", val(page, "#t-setup") == 0)
        ok("대조표 연간 견적 총액", val(page, "#t-annual") == 3060000)
        ok("대조표 기준 대비", "98.0%" in txt(page, "#t-ratio"), txt(page, "#t-ratio"))
        ok("대조표 회당 차액", val(page, "#t-diffvisit") == -7000)
        ok("대조표 연간 차액", val(page, "#t-diff") == -63000)
        ok("대조표 계약기간 총액", val(page, "#t-contract") == 3060000)
        ok("대조표 행 14개", page.locator("#cmpBody tr").count() == 14, page.locator("#cmpBody tr").count())
        ok("대조표 안내 먹이통 6개", "먹이통 6개" in txt(page, "#cmpNote") and "잔류분무 희석액 20.0L" in txt(page, "#cmpNote"), txt(page, "#cmpNote"))

        # 4. 방역업체 원가·마진표
        ok("원가표 인건비 18,000", val(page, "#t-o-labor") == 18000, txt(page, "#t-o-labor"))
        ok("원가표 약제 4,500", val(page, "#t-o-chem") == 4500)
        ok("원가표 유류 3,000", val(page, "#t-o-fuel") == 3000)
        ok("원가표 소모품 1,500", val(page, "#t-o-supply") == 1500)
        ok("원가표 고정비 배분 5,000", val(page, "#t-o-fixed") == 5000)
        ok("원가표 회당 실원가 32,000", val(page, "#t-o-cost") == 32000)
        ok("원가표 견적 1회 340,000", val(page, "#t-o-quote") == 340000)
        ok("원가표 회당 마진 308,000", val(page, "#t-o-margin") == 308000)
        ok("원가표 마진율 90.6%", "90.6%" in txt(page, "#t-o-rate"), txt(page, "#t-o-rate"))
        ok("원가표 손익분기 32,000", val(page, "#t-o-be") == 32000)
        ok("원가표 권장 견적가 50,000", val(page, "#t-o-rec") == 50000)
        ok("원가표 연간 마진 2,772,000", val(page, "#t-o-annual") == 2772000, txt(page, "#t-annual"))
        ok("원가표 행 12개(기타 0 숨김)", page.locator("#opsBody tr").count() == 12, page.locator("#opsBody tr").count())
        ok("원가표 안내", "회당 실원가 32,000원" in txt(page, "#opsNote") and "목표 35% 권장 견적가 50,000원" in txt(page, "#opsNote"), txt(page, "#opsNote"))

        # 5. 시설별 기준표
        ok("시설 기준표 16행", page.locator("#refBody tr").count() == 16)
        ok("기준표 현재 식품접객업소 강조", "activeopt" in page.eval_on_selector('#refBody tr[data-fac="food"]', "e => e.className"))
        ok("기준표 식품접객업소 기본료", "313,000" in txt(page, '#refBody tr[data-fac="food"]'))
        ok("기준표 숙박업 추가 7,430", "7,430원 / 실(25㎡)" in txt(page, '#refBody tr[data-fac="lodging"]'), txt(page, '#refBody tr[data-fac="lodging"]'))
        ok("기준표 공동주택 2,438,000", "2,438,000" in txt(page, '#refBody tr[data-fac="apartment"]'))
        ok("기준표 출처", "한국방역협회" in txt(page, "#refNote") and "별표 7" in txt(page, "#refNote"))

        # 6. 진단 (식당)
        ok("진단 5건 이상", page.locator("#finds li").count() >= 5, page.locator("#finds li").count())
        ok("진단 적정", "기준 범위 내 적정" in txt(page, "#finds"))
        ok("진단 법정 충족", "법정 소독횟수 충족 — 연 9회" in txt(page, "#finds"))
        ok("진단 소독업 신고", "소독업 신고 업체만" in txt(page, "#finds"))
        ok("진단 목표 마진 달성", "목표 마진 35% 달성" in txt(page, "#finds"))
        ok("진단 공공 예정가격 안내", "공공 예정가격 기준" in txt(page, "#finds"))
        ok("진단 첫 항목 info(안내 우선)", page.locator("#finds li").first.get_attribute("class") == "info", page.locator("#finds li").first.get_attribute("class"))
        page.screenshot(path=os.path.join(SHOT, "01-preset-restaurant.png"), full_page=False)

        # 7. 어린이집 프리셋 (주의)
        page.click('button[data-preset="daycare"]')
        page.wait_for_timeout(250)
        ok("어린이집 판정 주의", txt(page, "#vbadgeText") == "주의", txt(page, "#vbadgeText"))
        ok("어린이집 vtitle", txt(page, "#vtitle") == "주의 — 기준보다 25.7% 높음", txt(page, "#vtitle"))
        ok("어린이집 KPI 기준 334,000", val(page, "#k-ref") == 334000)
        ok("어린이집 KPI 견적 420,000", val(page, "#k-quote") == 420000)
        ok("어린이집 KPI 기준 대비 125.7", val(page, "#k-ratio") == 125.7, txt(page, "#k-ratio"))
        ok("어린이집 KPI 연간 차액 +430,000", val(page, "#k-diff") == 430000, txt(page, "#k-diff"))
        ok("어린이집 KPI 법정 연간 1,670,000", val(page, "#k-legalfee") == 1670000, txt(page, "#k-legalfee"))
        ok("어린이집 KPI 연간 견적 보조 2,200,000", "2,200,000" in txt(page, "#k-diff-s"), txt(page, "#k-diff-s"))
        ok("어린이집 초기 설치비 100,000", val(page, "#t-setup") == 100000)
        ok("어린이집 계약기간 총액 2,200,000", val(page, "#t-contract") == 2200000)
        ok("어린이집 기준 대비 125.7%", "125.7%" in txt(page, "#t-ratio"))
        ok("어린이집 판정 카드 warn", "warn" in page.eval_on_selector("#verdict", "e => e.className"))
        ok("어린이집 게이지 data-ratio", abs(float(page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-ratio')")) - 125.7) < 0.2, page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-ratio')"))
        ok("어린이집 눈금 강조 caution", "on caution" in page.eval_on_selector('#judgeScale span[data-zone="caution"]', "e => e.className"))
        ok("어린이집 진단 초기 설치비", "초기 설치비 100,000원 — 연간 견적의 4.5%" in txt(page, "#finds"), txt(page, "#finds")[:300])
        ok("어린이집 진단 법정 대상 조건", "법정 대상 조건" in txt(page, "#finds") and "어린이집·유치원 50명 이상 수용" in txt(page, "#finds"))
        ok("어린이집 진단 주의", "기준보다 25.7% 높음 — 주의" in txt(page, "#finds"))
        ok("어린이집 vsub 연간 +430,000원", "연간 +430,000원" in txt(page, "#vsub"), txt(page, "#vsub"))
        page.screenshot(path=os.path.join(SHOT, "02-preset-daycare.png"), full_page=False)

        # 8. 학원 프리셋 (과다청구 의심)
        page.click('button[data-preset="academy"]')
        page.wait_for_timeout(250)
        ok("학원 판정 과다청구 의심", txt(page, "#vbadgeText") == "과다청구 의심", txt(page, "#vbadgeText"))
        ok("학원 vtitle", txt(page, "#vtitle") == "과다청구 의심 — 기준보다 66.1% 높음", txt(page, "#vtitle"))
        ok("학원 KPI 기준 313,000", val(page, "#k-ref") == 313000)
        ok("학원 KPI 기준 대비 166.1", val(page, "#k-ratio") == 166.1)
        ok("학원 KPI 연간 차액 +1,035,000", val(page, "#k-diff") == 1035000, txt(page, "#k-diff"))
        ok("학원 KPI 견적 520,000", val(page, "#k-quote") == 520000)
        ok("학원 계약기간 총액 5,500,000", val(page, "#t-contract") == 5500000, txt(page, "#t-contract"))
        ok("학원 계약기간 24개월", page.eval_on_selector("#in-contractMonths", "e => e.value") == "24")
        ok("학원 초기 설치비 300,000", val(page, "#t-setup") == 300000)
        ok("학원 연간 견적 총액 2,900,000", val(page, "#t-annual") == 2900000)
        ok("학원 판정 카드 bad", "bad" in page.eval_on_selector("#verdict", "e => e.className"))
        ok("학원 이유칩", "법정 연 5회 충족" in txt(page, "#vReasons") and "기준 대비 166.1%" in txt(page, "#vReasons"), txt(page, "#vReasons"))
        ok("학원 진단 과다청구", "과다청구 의심 — 기준 1회 원가 313,000원 대비 166.1%" in txt(page, "#finds"), txt(page, "#finds")[:300])
        ok("학원 진단 장기 계약", "장기 계약 24개월 — 계약기간 총액 5,500,000원" in txt(page, "#finds"))
        ok("학원 진단 초기 설치비", "초기 설치비 300,000원" in txt(page, "#finds"))
        ok("학원 진단 첫 항목 bad", page.locator("#finds li").first.get_attribute("class") == "bad", page.locator("#finds li").first.get_attribute("class"))
        ok("학원 눈금 강조 over", "on over" in page.eval_on_selector('#judgeScale span[data-zone="over"]', "e => e.className"))
        ok("학원 게이지 마커 166.1%", "166.1%" in txt(page, "#gaugeChart"))
        page.screenshot(path=os.path.join(SHOT, "03-preset-academy.png"), full_page=False)

        # 9. 면적·시설 변경 (자동 동기화 포함)
        page.click('button[data-preset="restaurant"]')
        page.wait_for_timeout(200)
        set_input(page, "#in-area", 1000)
        ok("면적 1000 기준 432,000", val(page, "#k-ref") == 432000, txt(page, "#k-ref"))
        ok("면적 1000 견적 340,000 → 78.7% 저가 주의", txt(page, "#vbadgeText") == "저가 주의", txt(page, "#vbadgeText") + " / " + txt(page, "#k-ratio"))
        ok("면적 1000 비율 78.7", val(page, "#k-ratio") == 78.7, txt(page, "#k-ratio"))
        ok("저가 주의 card info", "info" in page.eval_on_selector("#verdict", "e => e.className"))
        ok("저가 주의 진단", "저가 주의 — 기준 원가의 78.7%" in txt(page, "#finds"), txt(page, "#finds")[:200])
        ok("저가 주의 눈금", "on low" in page.eval_on_selector('#judgeScale span[data-zone="low"]', "e => e.className"))
        ok("저가 주의 이유칩", "기준 대비 78.7%" in txt(page, "#vReasons"))

        # 시설을 사무실로 변경 → 방문 횟수가 이전 법정값(9)이었으므로 새 법정값(5)로 자동 변경
        select(page, "#in-facility", "office")
        ok("시설 변경 시 방문 횟수 5 자동", page.eval_on_selector("#in-visitsPerYear", "e => e.value") == "5", page.eval_on_selector("#in-visitsPerYear", "e => e.value"))
        set_input(page, "#in-area", 2500)
        ok("사무실 2500 기준 395,000", val(page, "#k-ref") == 395000, txt(page, "#k-ref"))
        ok("사무실 2500 견적 340,000 → 86.1% 적정", txt(page, "#vbadgeText") == "적정", txt(page, "#vbadgeText"))
        ok("사무실 파생 단위 30,000", val(page, "#t-extra") == 45000, txt(page, "#t-extra"))
        ok("사무실 판정 요약", "사무실·복합건축물 · 2,500㎡" in txt(page, "#b-fac"), txt(page, "#b-fac"))
        ok("사무실 법정 5회", txt(page, "#t-legalvisits") == "연 5회")
        ok("사무실 기준표 강조", "activeopt" in page.eval_on_selector('#refBody tr[data-fac="office"]', "e => e.className"))

        # 10. 법정 횟수 미달 · 초과
        select(page, "#in-facility", "food")
        set_input(page, "#in-area", 500)
        set_input(page, "#in-visitsPerYear", 6)
        ok("법정 미달 판정은 적정 유지", txt(page, "#vbadgeText") == "적정", txt(page, "#vbadgeText"))
        ok("법정 미달 진단", "법정 소독횟수 미달 — 연 9회 필요, 견적 6회" in txt(page, "#finds"), txt(page, "#finds")[:300])
        ok("법정 미달 진단 bad", "bad" in page.locator("#finds li").first.get_attribute("class"))
        ok("법정 미달 이유칩", "법정 연 9회 미달 (6회)" in txt(page, "#vReasons"))
        ok("법정 미달 대조표 메모", "미달 — -3회 부족" in txt(page, "#cmpBody"), txt(page, "#t-visits"))
        set_input(page, "#in-visitsPerYear", 12)
        ok("법정 초과 연간 견적 4,080,000", val(page, "#t-annual") == 4080000, txt(page, "#t-annual"))
        ok("법정 초과 진단", "법정 최소보다 3회 추가 방문 — 기준 원가로 1,041,000원" in txt(page, "#finds"), txt(page, "#finds")[:400])
        ok("법정 초과 이유칩", "법정보다 3회 추가" in txt(page, "#vReasons"))
        ok("법정 초과 연간 차액 -84,000", val(page, "#k-diff") == -84000, txt(page, "#k-diff"))

        # 11. 면적 미만(비대상) · 단독주택 · 공동화장실 · 아파트
        set_input(page, "#in-visitsPerYear", 9)
        set_input(page, "#in-area", 150)
        set_input(page, "#in-quotePerVisit", 150000)
        ok("면적 미만 기준 156,500", val(page, "#k-ref") == 156500, txt(page, "#k-ref"))
        ok("면적 미만 파생 문구", "기본료 313,000원 × 150/300㎡" in txt(page, "#refDerived"), txt(page, "#refDerived"))
        ok("면적 미만 판정 적정 95.8%", txt(page, "#vbadgeText") == "적정" and val(page, "#k-ratio") == 95.8, txt(page, "#k-ratio"))
        ok("면적 미만 진단", "법정 의무소독 대상 아님" in txt(page, "#finds") and "연면적 300㎡ 미만" in txt(page, "#finds"))
        ok("면적 미만 이유칩", "법정 대상 아님 (기준 미만)" in txt(page, "#vReasons"))
        ok("면적 미만 판정 요약", "비대상(면적 미만)" in txt(page, "#b-legal"), txt(page, "#b-legal"))

        select(page, "#in-facility", "house")
        page.wait_for_timeout(150)
        ok("단독주택 자동 방문 12회", page.eval_on_selector("#in-visitsPerYear", "e => e.value") == "12", page.eval_on_selector("#in-visitsPerYear", "e => e.value"))
        set_input(page, "#in-area", 100)
        set_input(page, "#in-quotePerVisit", 205000)
        ok("단독주택 기준 205,000", val(page, "#k-ref") == 205000, txt(page, "#k-ref"))
        ok("단독주택 판정 적정", txt(page, "#vbadgeText") == "적정")
        ok("단독주택 법정 연간 —", txt(page, "#k-legalfee") == "—", txt(page, "#k-legalfee"))
        ok("단독주택 진단", "법정 의무소독 대상 아님 — 단독주택" in txt(page, "#finds"))
        ok("단독주택 이유칩", "법정 의무 없음" in txt(page, "#vReasons"))

        select(page, "#in-facility", "toilet")
        page.wait_for_timeout(150)
        ok("공동화장실 자동 방문 104회", page.eval_on_selector("#in-visitsPerYear", "e => e.value") == "104", page.eval_on_selector("#in-visitsPerYear", "e => e.value"))
        set_input(page, "#in-area", 20)
        set_input(page, "#in-quotePerVisit", 40000)
        ok("공동화장실 기준 80,000", val(page, "#k-ref") == 80000, txt(page, "#k-ref"))
        ok("공동화장실 50.0% 저가 주의", txt(page, "#vbadgeText") == "저가 주의" and val(page, "#k-ratio") == 50.0, txt(page, "#k-ratio"))
        ok("공동화장실 진단", "원가계산표 소독횟수 기준" in txt(page, "#finds"))
        set_input(page, "#in-visitsPerYear", 52)
        ok("공동화장실 미달", "원가계산표 소독횟수 미달 — 연 104회 필요, 견적 52회" in txt(page, "#finds"), txt(page, "#finds")[:300])

        select(page, "#in-facility", "apartment")
        page.wait_for_timeout(150)
        set_input(page, "#in-area", 42400)
        set_input(page, "#in-quotePerVisit", 2940000)
        set_input(page, "#in-visitsPerYear", 3)
        ok("아파트 기준 2,940,000", val(page, "#k-ref") == 2940000, txt(page, "#k-ref"))
        ok("아파트 단위 400세대", "400세대" in txt(page, "#b-fac"), txt(page, "#b-fac"))
        ok("아파트 기준 보조문", "추가 100세대(106㎡)×5,020" in txt(page, "#k-ref-s"), txt(page, "#k-ref-s"))
        ok("아파트 파생", "추가 100세대(106㎡) × 5,020원" in txt(page, "#refDerived"), txt(page, "#refDerived"))
        ok("아파트 판정 적정", txt(page, "#vbadgeText") == "적정" and val(page, "#k-ratio") == 100.0, txt(page, "#k-ratio"))
        ok("아파트 법정 3회", txt(page, "#t-legalvisits") == "연 3회")

        # 12. 방역업체 적자 · 목표 미달 · 원가 0 · 초기비 과다 · 계약 6개월
        page.click('button[data-preset="restaurant"]')
        page.wait_for_timeout(200)
        set_input(page, "#in-quotePerVisit", 30000)
        ok("적자 마진 -2,000", val(page, "#k-margin") == -2000, txt(page, "#k-margin"))
        ok("적자 진단", "적자 — 회당 실원가 32,000원 > 견적 30,000원" in txt(page, "#finds"), txt(page, "#finds")[:400])
        ok("적자 이유칩", "적자 2,000원/회" in txt(page, "#vReasons"))
        ok("적자 범례", "적자 2,000원/회" in txt(page, "#costLegend"), txt(page, "#costLegend"))
        ok("적자 KPI margin class bad", "bad" in page.eval_on_selector("#kpi-margin", "e => e.className"))
        ok("적자 원가 막대 5종(마진·기타 제외)", page.locator("#costSvg .cost-seg").count() == 5, page.locator("#costSvg .cost-seg").count())
        page.screenshot(path=os.path.join(SHOT, "04-deficit.png"), full_page=False)

        set_input(page, "#in-quotePerVisit", 40000)
        ok("목표 미달 마진율 20.0", val(page, "#k-margin") == 8000 and "20.0%" in txt(page, "#k-margin-s"), txt(page, "#k-margin-s"))
        ok("목표 미달 진단", "목표 마진 35% 미달 — 현재 20.0%" in txt(page, "#finds"), txt(page, "#finds")[:400])
        ok("목표 미달 KPI class warn", "warn" in page.eval_on_selector("#kpi-margin", "e => e.className"))
        ok("목표 미달 이유칩", "마진율 20.0%" in txt(page, "#vReasons"))

        set_input(page, "#in-targetMarginPct", 50)
        ok("목표 50% 권장 64,000", val(page, "#k-rec") == 64000, txt(page, "#k-rec"))
        set_input(page, "#in-targetMarginPct", 35)

        set_input(page, "#in-quotePerVisit", 340000)
        set_input(page, "#in-chemCost", 0)
        ok("약제 0원 진단", "약제·재료비 0원 — 원가 누락 의심" in txt(page, "#finds"), txt(page, "#finds")[:400])
        ok("약제 0원 실원가 27,500", val(page, "#k-cost") == 27500, txt(page, "#k-cost"))
        set_input(page, "#in-chemCost", 4500)

        set_input(page, "#in-quotePerVisit", 100000)
        set_input(page, "#in-setupFee", 150000)
        ok("초기비 > 단가 진단", "초기 설치비 150,000원이 1회 단가보다 큼" in txt(page, "#finds"), txt(page, "#finds")[:400])
        ok("초기비 파생 연간 1,050,000", val(page, "#t-annual") == 1050000, txt(page, "#t-annual"))
        set_input(page, "#in-setupFee", 0)
        set_input(page, "#in-quotePerVisit", 340000)

        set_input(page, "#in-contractMonths", 6)
        ok("계약 6개월 진단", "계약 6개월 — 중도해지 위약금·환불 조건 확인" in txt(page, "#finds"))
        ok("계약 6개월 총액 1,530,000", val(page, "#t-contract") == 1530000, txt(page, "#t-contract"))
        set_input(page, "#in-contractMonths", 12)

        set_input(page, "#in-workMin", 0)
        set_input(page, "#in-travelMin", 0)
        set_input(page, "#in-wageHourly", 0)
        set_input(page, "#in-chemCost", 0)
        set_input(page, "#in-fuelCost", 0)
        set_input(page, "#in-supplyCost", 0)
        set_input(page, "#in-monthFixed", 0)
        ok("원가 0 실원가 0", val(page, "#k-cost") == 0, txt(page, "#k-cost"))
        ok("원가 0 진단", "방역업체 원가 0원 — 원가·마진은 참고용" in txt(page, "#finds"), txt(page, "#finds")[:300])
        ok("원가 0 권장 —", txt(page, "#k-rec") == "—", txt(page, "#k-rec"))

        # 13. 입력 대기 (견적 0 · 면적 0)
        page.click('button[data-preset="restaurant"]')
        page.wait_for_timeout(200)
        set_input(page, "#in-quotePerVisit", 0)
        ok("견적 0 입력 대기", txt(page, "#vbadgeText") == "입력 대기" and "견적 1회 단가를 입력하세요" in txt(page, "#vtitle"), txt(page, "#vtitle"))
        ok("견적 0 기준 원가 유지", val(page, "#k-ref") == 347000)
        ok("견적 0 게이지 안내", "면적과 견적 1회 단가를 입력하면" in txt(page, "#gaugeChart"))
        ok("견적 0 원가 차트 안내", "견적 1회 단가를 입력하면" in txt(page, "#costChart"))
        ok("견적 0 hero —", txt(page, "#h-ratio") == "—" and txt(page, "#h-diff") == "—", txt(page, "#h-diff"))
        set_input(page, "#in-quotePerVisit", 340000)
        set_input(page, "#in-area", 0)
        ok("면적 0 입력 대기", txt(page, "#vbadgeText") == "입력 대기" and "면적을 입력하세요" in txt(page, "#vtitle"), txt(page, "#vtitle"))
        ok("면적 0 기준 —", txt(page, "#k-ref") == "—")
        ok("면적 0 진단", "면적을 입력하면 기준 1회 원가를 계산합니다" in txt(page, "#finds"))

        # 14. 저장·불러오기·삭제
        page.evaluate("localStorage.removeItem('%s')" % SLOT_KEY)
        page.reload(wait_until="load")
        page.wait_for_timeout(300)
        ok("새로고침 후 저장 없음", "저장한 현장이 없습니다" in txt(page, "#slotList"))
        page.click('button[data-preset="academy"]')
        page.wait_for_timeout(150)
        page.click("#btnSaveSlot")
        page.wait_for_timeout(150)
        ok("저장 후 slot 1개", page.locator("#slotList .slot").count() == 1, page.locator("#slotList .slot").count())
        ok("slot 요약", "학원 1,000㎡" in txt(page, "#slotList") and "과다청구 의심" in txt(page, "#slotList") and "기준의 166.1%" in txt(page, "#slotList"), txt(page, "#slotList"))
        saved = page.evaluate("JSON.parse(localStorage.getItem('%s')).length" % SLOT_KEY)
        ok("localStorage 1개", saved == 1, saved)
        page.reload(wait_until="load")
        page.wait_for_timeout(300)
        ok("새로고침 후 slot 유지", page.locator("#slotList .slot").count() == 1)
        page.click("#slotList .slot button[data-act=load]")
        page.wait_for_timeout(200)
        ok("불러오기 후 학원", page.eval_on_selector("#in-name", "e => e.value") == "학원 1,000㎡" and val(page, "#k-quote") == 520000, txt(page, "#k-quote"))
        ok("불러오기 후 시설", page.eval_on_selector("#in-facility", "e => e.value") == "academy")
        ok("불러오기 후 계약 24개월", page.eval_on_selector("#in-contractMonths", "e => e.value") == "24")
        ok("불러오기 후 판정", txt(page, "#vbadgeText") == "과다청구 의심")
        page.click("#slotList .slot button[data-act=del]")
        page.wait_for_timeout(150)
        ok("삭제 후 빈 목록", "저장한 현장이 없습니다" in txt(page, "#slotList"))
        ok("삭제 후 localStorage 0", page.evaluate("JSON.parse(localStorage.getItem('%s') || '[]').length" % SLOT_KEY) == 0)

        # 최대 8개 제한
        page.evaluate("""
          (function(){
            var arr = [];
            for (var i = 0; i < 8; i++) arr.push({id:'x'+i, label:'현장'+i, savedLabel:'2026-12-27 08:0'+i, facilityShort:'식품접객업소', area:'500', quote:'340,000', verdict:'적정', ratio:'98.0', input:{name:'현장'+i, facility:'food', area:500, quotePerVisit:340000, visitsPerYear:9}});
            localStorage.setItem('%s', JSON.stringify(arr));
          })()
        """ % SLOT_KEY)
        page.reload(wait_until="load")
        page.wait_for_timeout(300)
        ok("slot 최대 8개 표시", page.locator("#slotList .slot").count() == 8, page.locator("#slotList .slot").count())
        page.click("#slotList .slot button[data-act=load]")
        page.wait_for_timeout(150)
        ok("불러오기 입력 반영", page.eval_on_selector("#in-name", "e => e.value") == "현장0")
        page.evaluate("localStorage.removeItem('%s')" % SLOT_KEY)
        page.reload(wait_until="load")
        page.wait_for_timeout(300)

        # 15. CSV·요약·인쇄
        with page.expect_download() as dl:
            page.click("#btnCsv")
        d = dl.value
        csv_path = os.path.join(SHOT, "_tmp.csv")
        d.save_as(csv_path)
        csv_text = open(csv_path, encoding="utf-8-sig").read()
        ok("CSV 파일명", d.suggested_filename.startswith("pestquote-guard_") and d.suggested_filename.endswith(".csv"), d.suggested_filename)
        ok("CSV BOM·헤더", csv_text.startswith("구분,항목,값,단위/메모"), csv_text[:40])
        ok("CSV 기준 1회 원가 행", "원가계산표,기준 1회 원가,347000," in csv_text, csv_text[:400])
        ok("CSV 판정 행", "판정,판정,적정," in csv_text)
        ok("CSV 회당 실원가", "방역업체,회당 실원가,32000," in csv_text)
        ok("CSV 먹이통", "부가,쥐 방서 먹이통,6," in csv_text)
        ok("CSV 면책", "참고용 시뮬레이션" in csv_text)
        os.remove(csv_path)

        page.click("#btnSummary")
        page.wait_for_timeout(250)
        clip = page.evaluate("navigator.clipboard.readText()")
        ok("요약 복사 제목", "[PestQuote Guard] 한식당 500㎡" in clip, clip[:80])
        ok("요약 복사 기준 원가", "기준 1회 원가: 347,000원" in clip, clip[:300])
        ok("요약 복사 판정", "판정: 적정 — 기준의 98.0%" in clip)
        ok("요약 복사 방역업체", "회당 실원가 32,000원" in clip)
        ok("요약 복사 면책", "참고용 시뮬레이션" in clip)
        ok("복사 토스트", "복사" in txt(page, "#toast"), txt(page, "#toast"))

        set_input(page, "#in-area", 600)
        page.click("#btnCalc")
        page.wait_for_timeout(150)
        ok("다시 계산 토스트", "다시 계산" in txt(page, "#toast"), txt(page, "#toast"))
        page.click('button[data-preset="restaurant"]')
        page.wait_for_timeout(150)

        page.emulate_media(media="print")
        page.wait_for_timeout(150)
        ok("인쇄 제목 보임", page.eval_on_selector(".print-head", "e => getComputedStyle(e).display") != "none")
        ok("인쇄 입력패널 숨김", page.eval_on_selector(".inputs-panel", "e => getComputedStyle(e).display") == "none")
        ok("인쇄 CTA 숨김", page.eval_on_selector(".cta-bar", "e => getComputedStyle(e).display") == "none")
        ok("인쇄에서 법적 고지 보임", page.eval_on_selector(".print-legal", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 KPI 보임", page.eval_on_selector(".kpis", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 시설 기준표 숨김", page.eval_on_selector("#refPanel", "e => getComputedStyle(e).display") == "none")
        ok("인쇄에서 진단 보임", page.eval_on_selector("#finds", "e => getComputedStyle(e).display") != "none")
        pdf1 = os.path.join(SHOT, "07-print.pdf")
        page.pdf(format="A4", print_background=True, path=pdf1)
        ok("인쇄 PDF 생성", os.path.getsize(pdf1) > 15000, os.path.getsize(pdf1))
        ok("인쇄 PDF 1장", pdf_pages(pdf1) == 1, pdf_pages(pdf1))
        page.screenshot(path=os.path.join(SHOT, "06-print.png"), full_page=True)
        page.emulate_media(media="screen")
        page.wait_for_timeout(100)

        # 16. 모바일 390px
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
        ok("모바일 차트 표시", mobile.locator("#gaugeSvg").count() == 1 and mobile.locator("#costSvg").count() == 1)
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
