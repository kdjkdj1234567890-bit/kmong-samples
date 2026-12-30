"""CareBill Guard 실제 브라우저 E2E — Playwright(Chromium)
로컬 http 서버(또는 라이브 주소)에서 페이지를 열고 콘솔 에러 0, 1920px 가로 스크롤 0,
프리셋 3종(적정 장기요양 3등급 · 주의 요양병원 공동간병 · 과다청구 의심 고액 비급여) 전환,
입원·입소 유형 6종(요양병원 + 장기요양 1~5등급), 월 입원 일수, 소득분위 10종·120일 초과 상한액,
요양병원 환자분류군 5종(2026 정액수가), 급여 기준치 대조, 간병비·식대·상급병실·기저귀 항목 판정 경계,
비급여 비중 60% 기준, 본인부담상한제 예상 환급·실질 최종 부담, KPI 8종·SVG 차트 2종·청구서 대조표 18행,
비급여 참고 단가표 7행·소득분위 상한액표 7행·진단, localStorage 저장/불러오기/삭제·새로고침 유지·최대 8건,
CSV 내려받기, 요약 복사, 인쇄 CSS·PDF 1장, 390px 모바일 반응형(가로 스크롤 0·터치 44px·글자 16px)을 검증한다
사용: python3 test/e2e.py
      CBG_BASE=https://... python3 test/e2e.py   (라이브 주소 대상, 로컬 서버 기동 생략)
"""
import os, sys, re, time, subprocess, urllib.request
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("CBG_E2E_PORT", "8863"))
BASE = os.environ.get("CBG_BASE", "http://127.0.0.1:%d" % PORT)
SHOT = os.environ.get("CBG_SHOT_DIR", os.path.join(ROOT, "screenshots"))
os.makedirs(SHOT, exist_ok=True)
_sp = urlsplit(BASE)
ORIGIN = _sp.scheme + "://" + _sp.netloc
SLOT_KEY = "carebill-guard.slots.v1"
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
    page.wait_for_timeout(120)


srv = None
if not os.environ.get("CBG_BASE"):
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
        ok("CTA 44종 문구", "44종" in txt(page, ".cta-bar") and "44종" in txt(page, ".cta-bar a.ghost"), txt(page, ".cta-bar"))
        ok("lang=ko", page.evaluate("document.documentElement.lang") == "ko")
        ok("title", "CareBill Guard" in page.title(), page.title())
        ok("meta description", "요양병원" in page.eval_on_selector("meta[name=description]", "e => e.content")
           and "본인부담상한제" in page.eval_on_selector("meta[name=description]", "e => e.content")
           and "간병비" in page.eval_on_selector("meta[name=description]", "e => e.content"))
        ok("canonical", page.eval_on_selector("link[rel=canonical]", "e => e.href").endswith("/kmong-samples/carebill-guard/"),
           page.eval_on_selector("link[rel=canonical]", "e => e.href"))
        ok("og:type website", page.eval_on_selector("meta[property='og:type']", "e => e.content") == "website")
        ok("og:title", "CareBill Guard" in page.eval_on_selector("meta[property='og:title']", "e => e.content"))
        ok("og:description", "본인부담상한제" in page.eval_on_selector("meta[property='og:description']", "e => e.content"))
        ok("og:url", page.eval_on_selector("meta[property='og:url']", "e => e.content").endswith("/kmong-samples/carebill-guard/"),
           page.eval_on_selector("meta[property='og:url']", "e => e.content"))
        ok("JSON-LD WebApplication", page.evaluate("JSON.parse(document.querySelector('script[type=\"application/ld+json\"]').textContent)['@type']") == "WebApplication")
        ok("JSON-LD url", page.evaluate("JSON.parse(document.querySelector('script[type=\"application/ld+json\"]').textContent).url").endswith("/kmong-samples/carebill-guard/"))
        ok("noindex 없음", "noindex" not in page.content().lower())
        ok("프리셋 3종", page.locator("#presets .pill").count() == 3)
        ok("입원·입소 유형 6종", page.locator("#in-careType option").count() == 6, page.locator("#in-careType option").count())
        ok("환자분류군 5종", page.locator("#in-patientClass option").count() == 5, page.locator("#in-patientClass option").count())
        ok("소득분위 10종", page.locator("#in-decile option").count() == 10, page.locator("#in-decile option").count())
        ok("유형 첫 항목 요양병원", txt(page, "#in-careType option >> nth=0").startswith("요양병원 급여 입원"), txt(page, "#in-careType option >> nth=0"))
        ok("유형 마지막 5등급", txt(page, "#in-careType option >> nth=-1").startswith("노인요양시설 · 장기요양 5등급"), txt(page, "#in-careType option >> nth=-1"))
        ok("분위 첫 항목 상한 90만", "1분위 — 일반 900,000원 / 요양병원 120일 초과 1,430,000원" == txt(page, "#in-decile option >> nth=0"), txt(page, "#in-decile option >> nth=0"))
        ok("분위 마지막 10분위", "10분위 — 일반 8,430,000원 / 요양병원 120일 초과 10,960,000원" == txt(page, "#in-decile option >> nth=-1"), txt(page, "#in-decile option >> nth=-1"))
        ok("환자분류군 첫 항목 최고도", txt(page, "#in-patientClass option >> nth=0").startswith("의료최고도"), txt(page, "#in-patientClass option >> nth=0"))
        ok("프리셋 라벨", all(s in txt(page, "#presets") for s in ["적정 (장기요양 3등급 표준)", "주의 (요양병원 공동간병)", "과다청구 의심 (고액 비급여·상급병실)"]), txt(page, "#presets"))
        ok("기본 프리셋 fair active", "on" in page.eval_on_selector('button[data-preset="fair"]', "e => e.className"))
        ok("기본 장기요양 3등급", page.eval_on_selector("#in-careType", "e => e.value") == "ltc3")
        ok("기본 요양시설은 환자분류군 숨김", page.eval_on_selector("#pcWrap", "e => e.hidden") is True)
        ok("기본 요양시설은 120일 초과 숨김", page.eval_on_selector("#over120Wrap", "e => e.hidden") is True)

        # 1. 프리셋 ① 적정 — 장기요양 3등급
        ok("fair 판정 적정", txt(page, "#vbadgeText") == "적정", txt(page, "#vbadgeText"))
        ok("fair vtitle", txt(page, "#vtitle") == "적정 — 비급여 비중 42.2%", txt(page, "#vtitle"))
        ok("fair vsub", "월 청구액 846,240원 (급여 489,240원 + 비급여 357,000원)" in txt(page, "#vsub") and "평가 항목 모두 시장 참고 범위 이내" in txt(page, "#vsub"), txt(page, "#vsub"))
        ok("hero 판정", txt(page, "#h-verdict") == "적정")
        ok("hero 비중 42.2%", "42.2" in txt(page, "#h-share"), txt(page, "#h-share"))
        ok("hero 환급 0", val(page, "#h-refund") == 0, txt(page, "#h-refund"))
        ok("hero 총액 846,240", val(page, "#h-total") == 846240, txt(page, "#h-total"))
        ok("KPI 총액 846,240", val(page, "#k-total") == 846240, txt(page, "#k-total"))
        ok("KPI 급여 489,240", val(page, "#k-copay") == 489240, txt(page, "#k-copay"))
        ok("KPI 비급여 357,000", val(page, "#k-nb") == 357000, txt(page, "#k-nb"))
        ok("KPI 비중 42.2", val(page, "#k-share") == 42.2, txt(page, "#k-share"))
        ok("KPI 연간 합산 1,500,000", val(page, "#k-eligible") == 1500000, txt(page, "#k-eligible"))
        ok("KPI 상한액 1,730,000", val(page, "#k-cap") == 1730000, txt(page, "#k-cap"))
        ok("KPI 환급 0", val(page, "#k-refund") == 0, txt(page, "#k-refund"))
        ok("KPI 실질 846,240", val(page, "#k-final") == 846240, txt(page, "#k-final"))
        ok("KPI 급여 보조문", "2026 기준치 489,240원 (100.0%)" in txt(page, "#k-copay-s"), txt(page, "#k-copay-s"))
        ok("KPI 비급여 보조문", "간병 0 · 식대 207,000 · 병실 0 · 소모품 150,000 · 기타 0" in txt(page, "#k-nb-s"), txt(page, "#k-nb-s"))
        ok("KPI 비중 보조문", "일당 비급여 11,900원" in txt(page, "#k-share-s"), txt(page, "#k-share-s"))
        ok("KPI 합산 보조문", "누적 1,500,000 · 장기요양 본인부담 제외" in txt(page, "#k-eligible-s"), txt(page, "#k-eligible-s"))
        ok("KPI 상한 보조문", "4~5분위 · 2026 진료분" in txt(page, "#k-cap-s"), txt(page, "#k-cap-s"))
        ok("KPI 환급 보조문", "상한액의 86.7% — 환급 없음" in txt(page, "#k-refund-s"), txt(page, "#k-refund-s"))
        ok("파생 급여 기준치", "2026 기준 급여 본인부담 489,240원 — 2026 장기요양 시설급여 3등급 81,540원 × 30일 × 20% = 489,240원" in txt(page, "#copayRefDerived"), txt(page, "#copayRefDerived"))
        ok("파생 비급여", "비급여 합계 357,000원 (비중 42.2% · 일당 11,900원)" in txt(page, "#nbDerived"), txt(page, "#nbDerived"))
        ok("파생 총액", "월 총청구액 846,240원 = 급여 본인부담 489,240원 + 비급여 357,000원" in txt(page, "#totalDerived"), txt(page, "#totalDerived"))
        ok("파생 합산", "연간 합산 대상 급여 본인부담 1,500,000원 = 누적 1,500,000원 (장기요양 본인부담 489,240원 제외)" in txt(page, "#eligibleDerived"), txt(page, "#eligibleDerived"))
        ok("파생 환급", "2026 상한액 1,730,000원 (4~5분위) · 예상 환급 0원 (상한액의 86.7%)" in txt(page, "#refundDerived"), txt(page, "#refundDerived"))
        ok("이유칩 급여", "급여 본인부담 489,240원 (2026 기준치 489,240원 · 100.0%)" in txt(page, "#vReasons"), txt(page, "#vReasons"))
        ok("이유칩 비중", "비급여 비중 42.2% (일 11,900원)" in txt(page, "#vReasons"))
        ok("이유칩 환급", "상한제 예상 환급 0원" in txt(page, "#vReasons"))
        ok("판정 카드 class ok", "ok" in page.eval_on_selector("#verdict", "e => e.className"), page.eval_on_selector("#verdict", "e => e.className"))
        ok("판정 요약 유형", "장기요양 3등급 · 30일" == txt(page, "#b-type"), txt(page, "#b-type"))
        ok("판정 요약 급여", "489,240원 (기준치의 100.0%)" == txt(page, "#b-copay"), txt(page, "#b-copay"))
        ok("판정 요약 비급여", "357,000원 · 42.2%" == txt(page, "#b-nb"), txt(page, "#b-nb"))
        ok("판정 요약 상한", "1,730,000원 (4~5분위)" == txt(page, "#b-cap"), txt(page, "#b-cap"))
        ok("판정 요약 환급", "0원" == txt(page, "#b-refund"), txt(page, "#b-refund"))
        ok("판정 요약 판정", "적정 · 비급여 비중 42.2%" == txt(page, "#b-verdict"), txt(page, "#b-verdict"))
        ok("산식 줄", "급여 기준치 489,240원 (2026 장기요양 시설급여 3등급 81,540원 × 30일 × 20% = 489,240원) vs 입력 489,240원 (100.0%)" in txt(page, "#b-rule"), txt(page, "#b-rule")[:240])
        ok("산식 줄 상한", "연간 합산 급여 1,500,000원 vs 2026 상한액 1,730,000원 (4~5분위) → 예상 환급 0원" in txt(page, "#b-rule"))
        ok("기본 안내 문구", "노인요양시설 · 장기요양 3등급" in txt(page, "#b-note") and "4분위 (4~5분위)" in txt(page, "#b-note"), txt(page, "#b-note"))

        # 2. 차트 (fair)
        ok("구성 막대 SVG", page.locator("#costSvg").count() == 1)
        ok("구성 막대 3구간(fair)", page.locator("#costSvg .cost-seg").count() == 3, page.locator("#costSvg .cost-seg").count())
        ok("구성 막대 data-share 42.2", abs(float(page.eval_on_selector("#costSvg", "e => e.getAttribute('data-share')")) - 42.2) < 0.05)
        ok("구성 막대 data-total", page.eval_on_selector("#costSvg", "e => e.getAttribute('data-total')") == "846240")
        ok("구성 막대 급여 구간", page.locator('#costSvg .cost-seg[data-seg="copay"]').count() == 1)
        ok("구성 막대 식대 구간", page.locator('#costSvg .cost-seg[data-seg="meal"]').count() == 1)
        ok("구성 막대 라벨", "월 총청구액 846,240원 — 급여 본인부담 489,240원 (57.8%) · 비급여 357,000원 (42.2%)" in txt(page, "#costChart"), txt(page, "#costChart")[:200])
        ok("구성 60% 기준선", "비급여 60% 기준선 (급여 본인부담 40% 지점)" in txt(page, "#costChart"), txt(page, "#costChart")[:300])
        ok("구성 주석 일당", "일당 비급여 11,900원 · 일당 총청구 28,208원 · 30일 기준" in txt(page, "#costChart"), txt(page, "#costChart")[-160:])
        ok("구성 범례", "급여 본인부담 489,240원 · 57.8%" in txt(page, "#costLegend") and "식대 207,000원 · 24.5%" in txt(page, "#costLegend"), txt(page, "#costLegend"))
        ok("비중 눈금 적정 강조", "on" in page.eval_on_selector('#shareScale span[data-zone="good"]', "e => e.className") and "warn" not in page.eval_on_selector('#shareScale span[data-zone="good"]', "e => e.className"))
        ok("상한제 게이지 SVG", page.locator("#gaugeSvg").count() == 1)
        ok("게이지 data-cap", page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-cap')") == "1730000")
        ok("게이지 data-eligible", page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-eligible')") == "1500000")
        ok("게이지 data-refund 0", page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-refund')") == "0")
        ok("게이지 data-usage 86.7", abs(float(page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-usage')")) - 86.7) < 0.05)
        ok("게이지 머리", "4분위 · 2026 상한액 1,730,000원 · 연간 합산 급여 1,500,000원 = 상한액의 86.7%" in txt(page, "#gaugeChart"), txt(page, "#gaugeChart")[:220])
        ok("게이지 구역 라벨", all(s in txt(page, "#gaugeChart") for s in ["상한액까지 본인부담", "초과분 = 예상 환급", "상한액 1,730,000원"]))
        ok("게이지 범례", "연간 합산 급여 1,500,000원 · 상한액의 86.7%" in txt(page, "#gaugeLegend") and "2026 상한액 1,730,000원 (4~5분위)" in txt(page, "#gaugeLegend"), txt(page, "#gaugeLegend"))
        ok("게이지 범례 장기요양 제외", "장기요양 시설급여 본인부담은 합산 제외" in txt(page, "#gaugeLegend"))
        ok("차트 안내", "비급여 357,000원은 합산 제외" in txt(page, "#chartNote"), txt(page, "#chartNote")[-160:])

        # 3. 청구서 대조표
        ok("대조표 18행", page.locator("#cmpBody tr").count() == 18, page.locator("#cmpBody tr").count())
        ok("대조표 유형", "장기요양 3등급" == txt(page, "#t-type"), txt(page, "#t-type"))
        ok("대조표 일수", "30일" == txt(page, "#t-days"), txt(page, "#t-days"))
        ok("대조표 분위", "4분위" == txt(page, "#t-decile"), txt(page, "#t-decile"))
        ok("대조표 급여", val(page, "#t-copay") == 489240)
        ok("대조표 기준치", val(page, "#t-copayref") == 489240)
        ok("대조표 간병 없음", txt(page, "#t-caregiver") == "0원", txt(page, "#t-caregiver"))
        ok("대조표 식대", val(page, "#t-meal") == 207000)
        ok("대조표 비급여", val(page, "#t-nonbenefit") == 357000)
        ok("대조표 총액", val(page, "#t-total") == 846240)
        ok("대조표 비중 42.2%", txt(page, "#t-share") == "42.2%", txt(page, "#t-share"))
        ok("대조표 합산", val(page, "#t-eligible") == 1500000)
        ok("대조표 상한", val(page, "#t-cap") == 1730000)
        ok("대조표 환급", val(page, "#t-refund") == 0)
        ok("대조표 실질", val(page, "#t-final") == 846240)
        ok("대조표 판정", txt(page, "#t-verdict") == "적정", txt(page, "#t-verdict"))
        ok("대조표 식대 메모", "일 6,900원 · 적정 · 요양원 식사재료비 하루 중간값 10,500원" in txt(page, '#cmpBody tr[data-row="meal"]'), txt(page, '#cmpBody tr[data-row="meal"]'))
        ok("대조표 메모", "항목별 판정: 간병비 해당 없음 · 식대 적정" in txt(page, "#cmpNote"), txt(page, "#cmpNote")[:240])

        # 4. 기준표
        ok("단가표 7행", page.locator("#itemRefBody tr").count() == 7)
        ok("상한액표 7행", page.locator("#capRefBody tr").count() == 7)
        ok("단가표 요양시설 강조", "activeopt" in page.eval_on_selector('#itemRefBody tr[data-row="r-meal-l"]', "e => e.className") and "activeopt" not in page.eval_on_selector('#itemRefBody tr[data-row="r-meal-h"]', "e => e.className"))
        ok("상한액표 현재 분위", "activeopt" in page.eval_on_selector('#capRefBody tr[data-row="b3"]', "e => e.className") and "현재" in txt(page, '#capRefBody tr[data-row="b3"]'), txt(page, '#capRefBody tr[data-row="b3"]'))
        ok("단가표 간병 행", "공동간병 6대1 월 21~57만" in txt(page, '#itemRefBody tr[data-row="r-caregiver-h"]'), txt(page, '#itemRefBody tr[data-row="r-caregiver-h"]'))
        ok("상한액표 10분위", "10분위" in txt(page, '#capRefBody tr[data-row="b7"]') and "843만 원" in txt(page, '#capRefBody tr[data-row="b7"]'))
        ok("기준 출처", "국민건강보험공단 2026년 본인부담상한제" in txt(page, "#refNote") and "2026-12-30 기준" in txt(page, "#refNote"))

        # 5. 진단
        ok("진단 10건", page.locator("#finds li").count() == 10, page.locator("#finds li").count())
        ok("진단 첫 항목 적정", "적정 — 비급여 비중 42.2%" in txt(page, "#finds li >> nth=0"), txt(page, "#finds li >> nth=0"))
        ok("진단 급여 기준치 범위", "급여 본인부담금이 2026 기준치 범위 내" in txt(page, "#finds"))
        ok("진단 요양시설 상한제 제외", "장기요양 시설급여 본인부담은 건강보험 본인부담상한제 합산 제외" in txt(page, "#finds"))
        ok("진단 인쇄 상위 6건 안내", "인쇄에는 상위 6건만 담았습니다" in txt(page, "#printMore"), txt(page, "#printMore"))

        # 6. 프리셋 ② 주의 — 요양병원 공동간병
        page.click('button[data-preset="caution"]')
        page.wait_for_timeout(220)
        ok("caution 판정 주의", txt(page, "#vbadgeText") == "주의", txt(page, "#vbadgeText"))
        ok("caution vtitle", "간병비 주의" in txt(page, "#vtitle") and "비급여 비중 73.7%" in txt(page, "#vtitle"), txt(page, "#vtitle"))
        ok("caution 총액 2,022,710", val(page, "#k-total") == 2022710, txt(page, "#k-total"))
        ok("caution 급여 532,710", val(page, "#k-copay") == 532710)
        ok("caution 비중 73.7", val(page, "#k-share") == 73.7, txt(page, "#k-share"))
        ok("caution 상한 4,040,000", val(page, "#k-cap") == 4040000, txt(page, "#k-cap"))
        ok("caution 환급 92,710", val(page, "#k-refund") == 92710, txt(page, "#k-refund"))
        ok("caution 실질 1,930,000", val(page, "#k-final") == 1930000, txt(page, "#k-final"))
        ok("caution 합산 4,132,710", val(page, "#k-eligible") == 4132710, txt(page, "#k-eligible"))
        ok("caution 120일 보조문", "6~7분위 · 요양병원 120일 초과 · 2026 진료분" in txt(page, "#k-cap-s"), txt(page, "#k-cap-s"))
        ok("caution 요양병원 환자분류군 표시", page.eval_on_selector("#pcWrap", "e => e.hidden") is False)
        ok("caution 120일 체크", page.eval_on_selector("#in-over120", "e => e.checked") is True)
        ok("caution 환급 파생", "2026 상한액 4,040,000원 (6~7분위 · 요양병원 120일 초과) · 예상 환급 92,710원" in txt(page, "#refundDerived"), txt(page, "#refundDerived"))
        ok("caution 게이지 환급", page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-refund')") == "92710")
        ok("caution 게이지 초과 라벨", "예상 환급 92,710원" in txt(page, "#gaugeChart")[-400:], txt(page, "#gaugeChart")[-400:])
        ok("caution 간병 주의 셀", "일 40,000원 · 주의" in txt(page, '#cmpBody tr[data-row="caregiver"]'), txt(page, '#cmpBody tr[data-row="caregiver"]'))
        ok("caution 비중 눈금 주의", "on" in page.eval_on_selector('#shareScale span[data-zone="warn"]', "e => e.className") and "warn" in page.eval_on_selector('#shareScale span[data-zone="warn"]', "e => e.className"))
        ok("caution 120일 진단", "요양병원 120일 초과 입원 — 2026 상한액 상향 적용" in txt(page, "#finds"))
        ok("caution 간병 진단", "간병비 점검 — 월 1,200,000원 (일 40,000원)" in txt(page, "#finds"))

        # 7. 프리셋 ③ 과다청구 의심
        page.click('button[data-preset="over"]')
        page.wait_for_timeout(220)
        ok("over 판정 과다", txt(page, "#vbadgeText") == "과다청구 의심", txt(page, "#vbadgeText"))
        ok("over vtitle", txt(page, "#vtitle") == "과다청구 의심 — 과다 항목 4개 (간병비·식대·상급병실·기저귀)", txt(page, "#vtitle"))
        ok("over 총액 8,250,150", val(page, "#k-total") == 8250150, txt(page, "#k-total"))
        ok("over 비중 92.7", val(page, "#k-share") == 92.7)
        ok("over 환급 870,150", val(page, "#k-refund") == 870150)
        ok("over 실질 7,380,000", val(page, "#k-final") == 7380000, txt(page, "#k-final"))
        ok("over 구성 6구간", page.locator("#costSvg .cost-seg").count() == 6, page.locator("#costSvg .cost-seg").count())
        ok("over 구성 기타 구간", page.locator('#costSvg .cost-seg[data-seg="other"]').count() == 1)
        ok("over 비중 눈금 높음", "on" in page.eval_on_selector('#shareScale span[data-zone="high"]', "e => e.className") and "bad" in page.eval_on_selector('#shareScale span[data-zone="high"]', "e => e.className"))
        ok("over 간병 과다 셀", "일 90,000원 · 과다" in txt(page, '#cmpBody tr[data-row="caregiver"]'), txt(page, '#cmpBody tr[data-row="caregiver"]'))
        ok("over 상급병실 과다 셀", "일 100,000원 · 과다" in txt(page, '#cmpBody tr[data-row="room"]'), txt(page, '#cmpBody tr[data-row="room"]'))
        ok("over 상급병실 누수 진단", "상급병실료 누수 점검" in txt(page, "#finds"))
        ok("over 소모품 누수 진단", "비급여 소모품 누수 점검 — 기저귀·위생소모품 일 15,000원" in txt(page, "#finds"))
        ok("over 과다 진단 금액", "기준 상한 74,000원의 121.6%" in txt(page, "#finds"))
        page.screenshot(path=os.path.join(SHOT, "01-desktop-over.png"), full_page=True)

        # 8. 유형 전환 — 요양병원 → 장기요양 1등급
        select(page, "#in-careType", "ltc1")
        ok("ltc1 환자분류군 숨김", page.eval_on_selector("#pcWrap", "e => e.hidden") is True)
        ok("ltc1 120일 체크 해제", page.eval_on_selector("#in-over120", "e => e.checked") is False)
        ok("ltc1 기준치 558,420", val(page, "#copayRefQuick") == 558420, txt(page, "#copayRefQuick"))
        ok("ltc1 상한 4~5분위로 복귀", val(page, "#k-cap") == 1730000, txt(page, "#k-cap"))
        ok("ltc1 합산은 누적만", val(page, "#k-eligible") == 2000000, txt(page, "#k-eligible"))
        ok("ltc1 환급 270,000", val(page, "#k-refund") == 270000, txt(page, "#k-refund"))
        ok("ltc1 간병 과다(시설 기준)", "일 90,000원 · 과다" in txt(page, '#cmpBody tr[data-row="caregiver"]'))
        ok("ltc1 식대 과다(시설 기준)", "일 40,000원 · 과다" in txt(page, '#cmpBody tr[data-row="meal"]'))
        ok("ltc1 유형 셀", "장기요양 1등급" == txt(page, "#t-type"), txt(page, "#t-type"))

        # 9. 일수 변경
        page.click('button[data-preset="fair"]')
        page.wait_for_timeout(200)
        set_input(page, "#in-days", 31)
        ok("31일 기준치 505,548", val(page, "#copayRefQuick") == 505548, txt(page, "#copayRefQuick"))
        ok("31일 급여 비율", "96.8%" in txt(page, "#b-copay"), txt(page, "#b-copay"))
        ok("31일 비중 유지 42.2", val(page, "#k-share") == 42.2, txt(page, "#k-share"))
        ok("31일 일당 비급여", "일당 비급여 11,516원" in txt(page, "#k-share-s"), txt(page, "#k-share-s"))
        set_input(page, "#in-days", 1)
        ok("1일 기준치 16,308", val(page, "#copayRefQuick") == 16308, txt(page, "#copayRefQuick"))
        set_input(page, "#in-days", 45)
        ok("45일 → 31일 보정", page.eval_on_selector("#in-days", "e => e.value") in ("45", "31") and val(page, "#copayRefQuick") == 505548, page.eval_on_selector("#in-days", "e => e.value") + " / " + txt(page, "#copayRefQuick"))
        set_input(page, "#in-days", 30)

        # 10. 소득분위·120일 초과
        page.click('button[data-preset="caution"]')
        page.wait_for_timeout(200)
        select(page, "#in-decile", "1")
        ok("1분위 120일 상한 1,430,000", val(page, "#k-cap") == 1430000, txt(page, "#k-cap"))
        ok("1분위 120일 환급 2,702,710", val(page, "#k-refund") == 2702710, txt(page, "#k-refund"))
        page.uncheck("#in-over120")
        page.wait_for_timeout(140)
        ok("1분위 일반 상한 900,000", val(page, "#k-cap") == 900000, txt(page, "#k-cap"))
        ok("1분위 일반 환급 3,232,710", val(page, "#k-refund") == 3232710, txt(page, "#k-refund"))
        ok("1분위 실질 부담 0", val(page, "#k-final") == 0)
        select(page, "#in-decile", "10")
        page.check("#in-over120")
        page.wait_for_timeout(140)
        ok("10분위 120일 상한 10,960,000", val(page, "#k-cap") == 10960000, txt(page, "#k-cap"))
        ok("10분위 120일 환급 0", val(page, "#k-refund") == 0)

        # 11. 환자분류군
        page.click('button[data-preset="over"]')
        page.wait_for_timeout(200)
        select(page, "#in-patientClass", "top")
        ok("최고도 기준치 658,410", val(page, "#copayRefQuick") == 658410, txt(page, "#copayRefQuick"))
        ok("최고도 급여 비율 91.2%", "91.2%" in txt(page, "#b-copay"), txt(page, "#b-copay"))
        ok("최고도 유형 셀", "의료최고도" in txt(page, "#b-type"), txt(page, "#b-type"))
        select(page, "#in-patientClass", "option")
        ok("선택입원군 기준치 615,510", val(page, "#copayRefQuick") == 615510, txt(page, "#copayRefQuick"))
        ok("선택입원군 비율 97.5%", "97.5%" in txt(page, "#b-copay"), txt(page, "#b-copay"))
        ok("선택입원군 진단 포함", "선택입원군" in txt(page, "#b-note"))
        select(page, "#in-patientClass", "low")
        ok("의료경도 기준치 519,930", val(page, "#copayRefQuick") == 519930, txt(page, "#copayRefQuick"))
        ok("의료경도 급여 초과 주의 진단", "급여 본인부담금이 2026 기준치보다 80,220원 많음" in txt(page, "#finds"), txt(page, "#finds")[:400])

        # 12. 항목 판정 경계 (요양병원 · 의료중도 기준)
        page.click('button[data-preset="fair"]')
        page.wait_for_timeout(200)
        select(page, "#in-careType", "hospital")
        select(page, "#in-patientClass", "mid")
        set_input(page, "#in-copay", 532710)
        set_input(page, "#in-meal", 0)
        set_input(page, "#in-supplies", 0)
        set_input(page, "#in-annualPaid", 0)
        set_input(page, "#in-caregiver", 1110000)
        ok("간병 37,000 적정", "일 37,000원 · 적정" in txt(page, '#cmpBody tr[data-row="caregiver"]'), txt(page, '#cmpBody tr[data-row="caregiver"]'))
        ok("간병 37,000 적정·비중 주의", txt(page, "#vbadgeText") == "주의" and val(page, "#k-share") == 67.6, txt(page, "#vbadgeText") + " / " + txt(page, "#k-share"))
        set_input(page, "#in-caregiver", 1110300)
        ok("간병 37,010 주의", "일 37,010원 · 주의" in txt(page, '#cmpBody tr[data-row="caregiver"]'), txt(page, '#cmpBody tr[data-row="caregiver"]'))
        ok("간병 주의 판정", txt(page, "#vbadgeText") == "주의", txt(page, "#vbadgeText"))
        set_input(page, "#in-caregiver", 2220000)
        ok("간병 74,000 주의", "일 74,000원 · 주의" in txt(page, '#cmpBody tr[data-row="caregiver"]'))
        set_input(page, "#in-caregiver", 2223000)
        ok("간병 74,100 과다", "일 74,100원 · 과다" in txt(page, '#cmpBody tr[data-row="caregiver"]'), txt(page, '#cmpBody tr[data-row="caregiver"]'))
        ok("간병 과다 판정", txt(page, "#vbadgeText") == "과다청구 의심", txt(page, "#vbadgeText"))
        ok("간병 과다 초과분 진단", "상한 초과분 월 3,000원" in txt(page, "#finds"), txt(page, "#finds")[:600])
        set_input(page, "#in-caregiver", 0)
        set_input(page, "#in-meal", 810000)
        ok("식대 27,000 적정", "일 27,000원 · 적정" in txt(page, '#cmpBody tr[data-row="meal"]'), txt(page, '#cmpBody tr[data-row="meal"]'))
        set_input(page, "#in-meal", 810300)
        ok("식대 27,010 주의", "일 27,010원 · 주의" in txt(page, '#cmpBody tr[data-row="meal"]'))
        set_input(page, "#in-meal", 1080300)
        ok("식대 36,010 과다", "일 36,010원 · 과다" in txt(page, '#cmpBody tr[data-row="meal"]'))
        set_input(page, "#in-meal", 0)
        set_input(page, "#in-room", 1200000)
        ok("상급병실 40,000 적정", "일 40,000원 · 적정" in txt(page, '#cmpBody tr[data-row="room"]'), txt(page, '#cmpBody tr[data-row="room"]'))
        set_input(page, "#in-room", 1200300)
        ok("상급병실 40,010 주의", "일 40,010원 · 주의" in txt(page, '#cmpBody tr[data-row="room"]'))
        set_input(page, "#in-room", 2403000)
        ok("상급병실 80,100 과다", "일 80,100원 · 과다" in txt(page, '#cmpBody tr[data-row="room"]'))
        set_input(page, "#in-room", 0)
        set_input(page, "#in-supplies", 240000)
        ok("소모품 8,000 적정", "일 8,000원 · 적정" in txt(page, '#cmpBody tr[data-row="supplies"]'))
        set_input(page, "#in-supplies", 240300)
        ok("소모품 8,010 주의", "일 8,010원 · 주의" in txt(page, '#cmpBody tr[data-row="supplies"]'))
        set_input(page, "#in-supplies", 360300)
        ok("소모품 12,010 과다", "일 12,010원 · 과다" in txt(page, '#cmpBody tr[data-row="supplies"]'))
        set_input(page, "#in-supplies", 0)
        ok("항목 없음 → 적정", txt(page, "#vbadgeText") == "적정", txt(page, "#vbadgeText"))
        ok("급여만 비중 0", val(page, "#k-share") == 0, txt(page, "#k-share"))

        # 13. 비급여 비중 60% 경계
        set_input(page, "#in-copay", 400000)
        set_input(page, "#in-meal", 590000)
        ok("비중 59.6% 적정", val(page, "#k-share") == 59.6 and txt(page, "#vbadgeText") == "적정", txt(page, "#k-share") + " / " + txt(page, "#vbadgeText"))
        set_input(page, "#in-meal", 600000)
        ok("비중 60% 이상 주의", val(page, "#k-share") >= 60 and txt(page, "#vbadgeText") == "주의", txt(page, "#k-share") + " / " + txt(page, "#vbadgeText"))
        set_input(page, "#in-meal", 0)

        # 14. 입력 대기
        set_input(page, "#in-copay", 0)
        ok("전부 0 → 입력 대기", txt(page, "#vbadgeText") == "입력 대기", txt(page, "#vbadgeText"))
        ok("입력 대기 제목", txt(page, "#vtitle") == "입력 대기 — 청구서 금액을 넣어 주세요", txt(page, "#vtitle"))
        ok("입력 대기 hero —", txt(page, "#h-share").strip() == "—" and txt(page, "#h-refund").strip() == "—")
        ok("입력 대기 차트 안내", "급여 본인부담금·비급여 항목을 입력하면" in txt(page, "#costChart"), txt(page, "#costChart"))
        ok("입력 대기 게이지 안내", "2026 상한액" in txt(page, "#gaugeChart"))
        ok("입력 대기 대조표 유지", page.locator("#cmpBody tr").count() == 18)

        # 15. 저장·불러오기·삭제
        page.click('button[data-preset="fair"]')
        page.wait_for_timeout(200)
        page.evaluate("localStorage.removeItem('%s')" % SLOT_KEY)
        page.reload(wait_until="load")
        page.wait_for_timeout(320)
        ok("새로고침 후 저장 없음", "저장한 청구서가 없습니다" in txt(page, "#slotList"))
        page.click('button[data-preset="over"]')
        page.wait_for_timeout(220)
        page.click("#btnSaveSlot")
        page.wait_for_timeout(180)
        ok("저장 후 slot 1개", page.locator("#slotList .slot").count() == 1, page.locator("#slotList .slot").count())
        ok("slot 요약", "요양병원 입원" in txt(page, "#slotList") and "30일" in txt(page, "#slotList") and "총 8,250,150원" in txt(page, "#slotList") and "비급여 92.7%" in txt(page, "#slotList") and "환급 870,150원" in txt(page, "#slotList") and "과다청구 의심" in txt(page, "#slotList"), txt(page, "#slotList"))
        ok("localStorage 1개", page.evaluate("JSON.parse(localStorage.getItem('%s')).length" % SLOT_KEY) == 1)
        page.reload(wait_until="load")
        page.wait_for_timeout(320)
        ok("새로고침 후 slot 유지", page.locator("#slotList .slot").count() == 1)
        page.click("#slotList .slot button[data-act=load]")
        page.wait_for_timeout(260)
        ok("불러오기 이름", page.eval_on_selector("#in-name", "e => e.value") == "요양병원 1인실 고액 청구 (과다청구 의심)")
        ok("불러오기 유형", page.eval_on_selector("#in-careType", "e => e.value") == "hospital")
        ok("불러오기 환자군", page.eval_on_selector("#in-patientClass", "e => e.value") == "high")
        ok("불러오기 총액", val(page, "#k-total") == 8250150)
        ok("불러오기 판정", txt(page, "#vbadgeText") == "과다청구 의심")
        page.click("#slotList .slot button[data-act=del]")
        page.wait_for_timeout(160)
        ok("삭제 후 빈 목록", "저장한 청구서가 없습니다" in txt(page, "#slotList"))
        ok("삭제 후 localStorage 0", page.evaluate("JSON.parse(localStorage.getItem('%s') || '[]').length" % SLOT_KEY) == 0)
        page.evaluate("""
          (function(){
            var arr = [];
            for (var i = 0; i < 8; i++) arr.push({id:'x'+i, label:'청구서'+i, savedLabel:'2026-12-30 08:0'+i, careShort:'요양병원 입원', days:30, total:'2,022,710', share:'73.7', refund:'92,710', verdict:'주의',
              input:{name:'청구서'+i, careType:'hospital', days:30, decile:6, patientClass:'mid', over120:true, copay:532710, caregiver:1200000, meal:0, room:0, supplies:240000, other:50000, annualPaid:3600000}});
            localStorage.setItem('%s', JSON.stringify(arr));
          })()
        """ % SLOT_KEY)
        page.reload(wait_until="load")
        page.wait_for_timeout(320)
        ok("slot 최대 8개 표시", page.locator("#slotList .slot").count() == 8, page.locator("#slotList .slot").count())
        page.click("#slotList .slot button[data-act=load]")
        page.wait_for_timeout(240)
        ok("불러오기 입력 반영", page.eval_on_selector("#in-name", "e => e.value") == "청구서0")
        ok("불러오기 후 주의 계산", txt(page, "#vbadgeText") == "주의" and val(page, "#k-total") == 2022710, txt(page, "#vbadgeText"))
        page.evaluate("localStorage.removeItem('%s')" % SLOT_KEY)
        page.reload(wait_until="load")
        page.wait_for_timeout(320)

        # 16. CSV · 요약 · 다시 계산 · 초기화
        page.click('button[data-preset="fair"]')
        page.wait_for_timeout(220)
        with page.expect_download() as dl:
            page.click("#btnCsv")
        d = dl.value
        csv_path = os.path.join(SHOT, "_tmp.csv")
        d.save_as(csv_path)
        csv_text = open(csv_path, encoding="utf-8-sig").read()
        ok("CSV 파일명", d.suggested_filename.startswith("carebill-guard_") and d.suggested_filename.endswith(".csv"), d.suggested_filename)
        ok("CSV BOM·헤더", csv_text.startswith("구분,항목,값,단위/메모"), csv_text[:40])
        ok("CSV 이름 행", '기본,이름,"요양원 3등급 12월분 (적정)"' in csv_text, csv_text[:160])
        ok("CSV 급여 행", "급여,급여 본인부담금,489240," in csv_text)
        ok("CSV 기준치 행", "급여,2026 기준치,489240," in csv_text)
        ok("CSV 비급여 합계", "비급여,비급여 합계,357000," in csv_text)
        ok("CSV 총액 행", "청구,월 총청구액,846240," in csv_text)
        ok("CSV 비중 행", "청구,비급여 비중,42.2," in csv_text)
        ok("CSV 상한 행", "상한제,2026 본인부담상한액,1730000," in csv_text)
        ok("CSV 실질 부담 행", "상한제,실질 최종 부담액,846240," in csv_text)
        ok("CSV 면책", "참고용 시뮬레이션" in csv_text)
        os.remove(csv_path)

        page.click("#btnSummary")
        page.wait_for_timeout(260)
        clip = page.evaluate("navigator.clipboard.readText()")
        ok("요약 복사 머리", clip.startswith("[CareBill Guard] 요양원 3등급 12월분 (적정) — 장기요양 3등급 · 30일 · 4분위"), clip[:120])
        ok("요약 복사 총액", "월 총청구액: 846,240원 (급여 본인부담 489,240원 + 비급여 357,000원 · 비급여 비중 42.2%" in clip, clip[:300])
        ok("요약 복사 상한제", "본인부담상한제: 연간 합산 급여 1,500,000원 · 2026 상한액 1,730,000원 (4~5분위) → 예상 환급 0원" in clip, clip)
        ok("요약 복사 판정", "판정: 적정 —" in clip)
        ok("복사 토스트", "복사" in txt(page, "#toast"), txt(page, "#toast"))

        set_input(page, "#in-meal", 300000)
        page.click("#btnCalc")
        page.wait_for_timeout(160)
        ok("다시 계산 토스트", "다시 계산" in txt(page, "#toast"), txt(page, "#toast"))
        page.click("#btnReset")
        page.wait_for_timeout(220)
        ok("프리셋 초기화 식대", val(page, "#t-meal") == 207000, txt(page, "#t-meal"))

        # 17. 인쇄
        page.click('button[data-preset="over"]')
        page.wait_for_timeout(220)
        page.emulate_media(media="print")
        page.wait_for_timeout(160)
        ok("인쇄 제목 보임", page.eval_on_selector(".print-head", "e => getComputedStyle(e).display") != "none")
        ok("인쇄 입력패널 숨김", page.eval_on_selector(".inputs-panel", "e => getComputedStyle(e).display") == "none")
        ok("인쇄 CTA 숨김", page.eval_on_selector(".cta-bar", "e => getComputedStyle(e).display") == "none")
        ok("인쇄 법적 고지 보임", page.eval_on_selector(".print-legal", "e => getComputedStyle(e).display") != "none")
        ok("인쇄 KPI 보임", page.eval_on_selector(".kpis", "e => getComputedStyle(e).display") != "none")
        ok("인쇄 기준표 숨김", page.eval_on_selector("#refPanel", "e => getComputedStyle(e).display") == "none")
        ok("인쇄 진단 보임", page.eval_on_selector("#finds", "e => getComputedStyle(e).display") != "none")
        pdf1 = os.path.join(SHOT, "07-print.pdf")
        page.pdf(format="A4", print_background=True, path=pdf1)
        ok("인쇄 PDF 생성", os.path.getsize(pdf1) > 15000, os.path.getsize(pdf1))
        ok("인쇄 PDF 1장", pdf_pages(pdf1) == 1, pdf_pages(pdf1))
        page.screenshot(path=os.path.join(SHOT, "06-print.png"), full_page=True)
        page.emulate_media(media="screen")
        page.wait_for_timeout(120)

        page.click('button[data-preset="fair"]')
        page.wait_for_timeout(200)
        page.screenshot(path=os.path.join(SHOT, "01-desktop-fair.png"), full_page=True)

        # 18. 모바일 390px
        mobile = ctx.new_page()
        mobile.set_viewport_size({"width": 390, "height": 844})
        mobile.goto(BASE + "/", wait_until="load")
        mobile.wait_for_timeout(380)
        ok("모바일 390px 가로 스크롤 없음",
           mobile.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mobile.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        ok("모바일 패널 넘침 없음",
           mobile.evaluate("Array.from(document.querySelectorAll('.panel,.kpi,.verdict,.chart-box,.basis-cell,.slot')).every(e => e.scrollWidth <= e.clientWidth + 1)"),
           mobile.evaluate("Array.from(document.querySelectorAll('.panel,.kpi,.verdict,.chart-box,.basis-cell,.slot')).filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.className).slice(0,5)"))
        ok("모바일 입력 글자 16px",
           mobile.evaluate("Array.from(document.querySelectorAll('input[type=number],input[type=text],select')).filter(e => e.getBoundingClientRect().height > 0).every(e => parseFloat(getComputedStyle(e).fontSize) >= 16)"),
           mobile.evaluate("Array.from(document.querySelectorAll('input,select')).filter(e => e.getBoundingClientRect().height > 0).map(e => getComputedStyle(e).fontSize).slice(0,4)"))
        ok("모바일 입력 높이 44px+",
           mobile.evaluate("Array.from(document.querySelectorAll('input[type=number],input[type=text],select')).filter(e => e.getBoundingClientRect().height > 0).every(e => e.getBoundingClientRect().height >= 44)"),
           mobile.evaluate("Array.from(document.querySelectorAll('input,select')).filter(e => e.getBoundingClientRect().height > 0).map(e => Math.round(e.getBoundingClientRect().height)).slice(0,4)"))
        ok("모바일 버튼 44px+",
           mobile.evaluate("Array.from(document.querySelectorAll('.btn,.pill,.slot-btn,.cta-bar a,.brand,.chk')).filter(e => e.getBoundingClientRect().height > 0).every(e => e.getBoundingClientRect().height >= 44)"),
           mobile.evaluate("Array.from(document.querySelectorAll('.btn,.pill,.cta-bar a')).filter(e => e.getBoundingClientRect().height > 0).map(e => Math.round(e.getBoundingClientRect().height)).slice(0,6)"))
        ok("모바일 KPI 2열",
           mobile.evaluate("(() => { const els = Array.from(document.querySelectorAll('.kpis .kpi')).slice(0,2).map(e => Math.round(e.getBoundingClientRect().top)); return els[0] === els[1]; })()"))
        ok("모바일 CTA 허브·크몽",
           mobile.eval_on_selector(".cta-bar a.ghost", "e => e.getAttribute('href')") == "../" and "kmong.com/gig/893254" in mobile.eval_on_selector(".cta-bar a.main", "e => e.getAttribute('href')"))
        ok("모바일 차트 표시", mobile.locator("#gaugeSvg").count() == 1 and mobile.locator("#costSvg").count() == 1)
        ok("모바일 판정 표시", mobile.inner_text("#vbadgeText") == "적정")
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
