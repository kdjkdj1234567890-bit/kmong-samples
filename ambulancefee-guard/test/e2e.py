"""AmbulanceFee Guard 실제 브라우저 E2E — Playwright(Chromium)
로컬 http 서버(또는 라이브 주소)에서 페이지를 열고 콘솔 에러 0, 1920px 가로 스크롤 0,
프리셋 3종(적정 일반 8km 주간 · 주의 특수 25km 야간·대기 · 과다청구 의심 특수 15km+공차료·동승료) 전환,
구급차 유형 2종·운용 주체 2종, 거리 10km 경계·추가요금, 출발 시각 할증 구간(09:00/08:59/17:59/18:00·토·일·공휴일),
대기요금 단위(30/31/40/41/50/51분), 부가세·왕복·공차료·동승료·기타 법정 외 항목, 10% 판정 경계, 항목별 초과·과소 상계,
KPI 8종·SVG 차트 2종·영수증 대조표 18행·법정 기준표 6행·부당청구 체크리스트 6행·진단,
localStorage 저장/불러오기/삭제·새로고침 유지·최대 8건, CSV 내려받기, 요약 복사, 인쇄 CSS·PDF 1장,
390px 모바일 반응형(가로 스크롤 0·터치 44px·글자 16px)을 검증한다
사용: python3 test/e2e.py
      AFG_BASE=https://... python3 test/e2e.py   (라이브 주소 대상, 로컬 서버 기동 생략)
"""
import os, sys, re, time, subprocess, urllib.request
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("AFG_E2E_PORT", "8864"))
BASE = os.environ.get("AFG_BASE", "http://127.0.0.1:%d" % PORT)
SHOT = os.environ.get("AFG_SHOT_DIR", os.path.join(ROOT, "screenshots"))
os.makedirs(SHOT, exist_ok=True)
_sp = urlsplit(BASE)
ORIGIN = _sp.scheme + "://" + _sp.netloc
SLOT_KEY = "ambulancefee-guard.slots.v1"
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
    page.wait_for_timeout(80)


def select(page, sel, value):
    page.select_option(sel, value)
    page.wait_for_timeout(120)


srv = None
if not os.environ.get("AFG_BASE"):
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
        ok("CTA 45종 문구", "45종" in txt(page, ".cta-bar") and "45종" in txt(page, ".cta-bar a.ghost"), txt(page, ".cta-bar"))
        ok("lang=ko", page.evaluate("document.documentElement.lang") == "ko")
        ok("title", "AmbulanceFee Guard" in page.title(), page.title())
        md = page.eval_on_selector("meta[name=description]", "e => e.content")
        ok("meta description", all(s in md for s in ["구급차", "이송처치료", "할증", "법정"]), md[:80])
        ok("canonical", page.eval_on_selector("link[rel=canonical]", "e => e.href").endswith("/kmong-samples/ambulancefee-guard/"),
           page.eval_on_selector("link[rel=canonical]", "e => e.href"))
        ok("og:type website", page.eval_on_selector("meta[property='og:type']", "e => e.content") == "website")
        ok("og:title", "AmbulanceFee Guard" in page.eval_on_selector("meta[property='og:title']", "e => e.content"))
        ok("og:description", "할증" in page.eval_on_selector("meta[property='og:description']", "e => e.content"))
        ok("og:url", page.eval_on_selector("meta[property='og:url']", "e => e.content").endswith("/kmong-samples/ambulancefee-guard/"),
           page.eval_on_selector("meta[property='og:url']", "e => e.content"))
        ok("JSON-LD WebApplication", page.evaluate("JSON.parse(document.querySelector('script[type=\\\"application/ld+json\\\"]').textContent)['@type']") == "WebApplication")
        ok("JSON-LD url", page.evaluate("JSON.parse(document.querySelector('script[type=\\\"application/ld+json\\\"]').textContent).url").endswith("/kmong-samples/ambulancefee-guard/"))
        ok("noindex 없음", "noindex" not in page.content().lower())
        ok("프리셋 3종", page.locator("#presets .pill").count() == 3)
        ok("구급차 유형 2종", page.locator("#in-type option").count() == 2, page.locator("#in-type option").count())
        ok("운용 주체 2종", page.locator("#in-operator option").count() == 2, page.locator("#in-operator option").count())
        ok("유형 첫 항목 일반", txt(page, "#in-type option >> nth=0") == "일반 구급차", txt(page, "#in-type option >> nth=0"))
        ok("유형 둘째 항목 특수", txt(page, "#in-type option >> nth=1").startswith("특수 구급차"), txt(page, "#in-type option >> nth=1"))
        ok("운용 첫 항목 의료기관·민간", "의료기관·응급환자이송업자 등 (법 제44조① 1~4호)" == txt(page, "#in-operator option >> nth=0"), txt(page, "#in-operator option >> nth=0"))
        ok("운용 둘째 항목 비영리법인", "비영리법인 (법 제44조① 5호)" == txt(page, "#in-operator option >> nth=1"), txt(page, "#in-operator option >> nth=1"))
        ok("프리셋 라벨", all(s in txt(page, "#presets") for s in ["적정 (일반 구급차 8km 주간)", "주의 (특수 구급차 25km 야간·대기)", "과다청구 의심 (특수 15km + 공차료·동승료)"]), txt(page, "#presets"))
        ok("기본 프리셋 fair active", "on" in page.eval_on_selector('button[data-preset="fair"]', "e => e.className"))
        ok("기본 유형 general", page.eval_on_selector("#in-type", "e => e.value") == "general")
        ok("기본 운용 medical", page.eval_on_selector("#in-operator", "e => e.value") == "medical")
        ok("기본 출발 시각", page.eval_on_selector("#in-departure", "e => e.value") == "2026-12-28T14:30", page.eval_on_selector("#in-departure", "e => e.value"))
        ok("기본 공휴일 꺼짐", page.eval_on_selector("#in-holiday", "e => e.checked") is False)

        # 1. 프리셋 ① 적정 — 일반 구급차 8km 주간
        ok("fair 판정 적정", txt(page, "#vbadgeText") == "적정", txt(page, "#vbadgeText"))
        ok("fair vtitle", txt(page, "#vtitle") == "적정 — 법정 상한과 일치", txt(page, "#vtitle"))
        ok("fair vsub", txt(page, "#vsub") == "영수증 청구액 40,000원 vs 법정 상한 40,000원 · 영수증 항목 모두 법정 기준 이내", txt(page, "#vsub"))
        ok("hero 판정", txt(page, "#h-verdict") == "적정")
        ok("hero 비율 100.0%", "100.0" in txt(page, "#h-ratio"), txt(page, "#h-ratio"))
        ok("hero 차액 0", val(page, "#h-excess") == 0, txt(page, "#h-excess"))
        ok("hero 청구 40,000", val(page, "#h-total") == 40000, txt(page, "#h-total"))
        ok("KPI 청구 40,000", val(page, "#k-total") == 40000, txt(page, "#k-total"))
        ok("KPI 법정 40,000", val(page, "#k-legal") == 40000, txt(page, "#k-legal"))
        ok("KPI 차액 0", val(page, "#k-excess") == 0, txt(page, "#k-excess"))
        ok("KPI 비율 100.0", val(page, "#k-ratio") == 100.0, txt(page, "#k-ratio"))
        ok("KPI 기본 40,000", val(page, "#k-base") == 40000, txt(page, "#k-base"))
        ok("KPI 추가 0", val(page, "#k-extra") == 0, txt(page, "#k-extra"))
        ok("KPI 할증 0", val(page, "#k-surcharge") == 0, txt(page, "#k-surcharge"))
        ok("KPI 대기 0", val(page, "#k-wait") == 0, txt(page, "#k-wait"))
        ok("KPI 차액 보조문", txt(page, "#k-excess-s") == "법정 상한과 일치", txt(page, "#k-excess-s"))
        ok("KPI 비율 보조문", txt(page, "#k-ratio-s") == "100% 이하 적정 · 110% 초과 시 과다 의심", txt(page, "#k-ratio-s"))
        ok("KPI 기본 보조문", txt(page, "#k-base-s") == "일반 구급차 · 의료기관·민간 이송업 · 10km 이내", txt(page, "#k-base-s"))
        ok("KPI 추가 보조문", txt(page, "#k-extra-s") == "10km 이내 — 추가 없음", txt(page, "#k-extra-s"))
        ok("KPI 할증 보조문", txt(page, "#k-surcharge-s") == "평일 주간 — 할증 없음", txt(page, "#k-surcharge-s"))
        ok("KPI 대기 보조문", txt(page, "#k-wait-s") == "20분 — 30분 이내 0원", txt(page, "#k-wait-s"))
        ok("파생 할증", "출발 2026-12-28 14:30 (월) → 평일 주간 (09:00~18:00) · 할증 없음" in txt(page, "#surchargeDerived"), txt(page, "#surchargeDerived"))
        ok("파생 할증 quick", txt(page, "#surchargeQuick") == "할증 없음", txt(page, "#surchargeQuick"))
        ok("파생 법정", txt(page, "#legalDerived") == "법정 상한 40,000원 = 기본 40,000 (10km 이내 · 추가 0) + 할증 0 + 대기 0", txt(page, "#legalDerived"))
        ok("파생 법정 quick", txt(page, "#legalQuick") == "40,000원", txt(page, "#legalQuick"))
        ok("파생 청구", txt(page, "#billedDerived") == "영수증 청구액 40,000원 = 기본 40,000 + 추가 0 + 할증 0 + 대기 0 + 법정 외 0원", txt(page, "#billedDerived"))
        ok("파생 차액", txt(page, "#excessDerived") == "법정 상한 40,000원 대비 0원 (100.0%) → 적정", txt(page, "#excessDerived"))
        ok("이유칩 4개", page.locator("#vReasons .reason").count() == 4, page.locator("#vReasons .reason").count())
        ok("이유칩 1", "영수증 청구 40,000원 (법정 상한의 100.0%)" in txt(page, "#vReasons"))
        ok("이유칩 2", "법정 상한 40,000원 대비 0원" in txt(page, "#vReasons"))
        ok("이유칩 3", "평일 주간 — 할증 없음" in txt(page, "#vReasons"))
        ok("이유칩 4", "법정 외 항목 없음" in txt(page, "#vReasons"))
        ok("판정 카드 class ok", page.eval_on_selector("#verdict", "e => e.className") == "verdict ok", page.eval_on_selector("#verdict", "e => e.className"))
        ok("판정 요약 유형", txt(page, "#b-type") == "일반 구급차 · 8km", txt(page, "#b-type"))
        ok("판정 요약 운용", txt(page, "#b-op") == "의료기관·민간 이송업", txt(page, "#b-op"))
        ok("판정 요약 법정", txt(page, "#b-legal") == "40,000원", txt(page, "#b-legal"))
        ok("판정 요약 청구", txt(page, "#b-billed") == "40,000원", txt(page, "#b-billed"))
        ok("판정 요약 차액", txt(page, "#b-excess") == "0원 · 100.0%", txt(page, "#b-excess"))
        ok("판정 요약 판정", txt(page, "#b-verdict") == "적정", txt(page, "#b-verdict"))
        ok("판정 요약 메모", "출발 2026-12-28 14:30 (월) (평일 주간 (09:00~18:00) · 할증 없음) · 대기 20분" in txt(page, "#b-note"), txt(page, "#b-note"))
        ok("산식 줄", txt(page, "#b-rule") == "법정 상한 40,000원 = 기본 40,000 + 거리 추가 0 (0km × 1,500원) + 할증 0 (평일 주간 0) + 대기 0 (0단위) · 영수증 청구 40,000원 = 기본 40,000 + 추가 0 + 할증 0 + 대기 0 + 법정 외 0원 → 차액 0원 (법정 상한의 100.0%) → 적정", txt(page, "#b-rule"))

        # 2. 차트 (fair)
        ok("구성 막대 SVG", page.locator("#costSvg").count() == 1)
        ok("구성 막대 data-legal", page.eval_on_selector("#costSvg", "e => e.getAttribute('data-legal')") == "40000")
        ok("구성 막대 data-billed", page.eval_on_selector("#costSvg", "e => e.getAttribute('data-billed')") == "40000")
        ok("구성 막대 data-excess 0", page.eval_on_selector("#costSvg", "e => e.getAttribute('data-excess')") == "0")
        ok("구성 막대 data-level ok", page.eval_on_selector("#costSvg", "e => e.getAttribute('data-level')") == "ok")
        ok("구성 막대 구간 2개(fair: 법정 1 + 청구 1)", page.locator("#costSvg .cost-seg").count() == 2, page.locator("#costSvg .cost-seg").count())
        ok("구성 막대 기본 구간(법정·청구 각 1)", page.locator('#costSvg .cost-seg[data-seg="base"]').count() == 2)
        ok("구성 막대 머리", "법정 상한 40,000원 vs 영수증 청구 40,000원 — 차액 0원 (법정 상한의 100.0%)" in txt(page, "#costChart"), txt(page, "#costChart")[:160])
        ok("구성 막대 법정 라벨", "법정 기준 (별표 3 · 기본 + 거리 추가 + 할증 + 대기)" in txt(page, "#costChart"))
        ok("구성 범례", "기본요금 40,000원 · 100.0%" in txt(page, "#costLegend") and "법정 외 항목 = 과다청구 의심" in txt(page, "#costLegend"), txt(page, "#costLegend"))
        ok("비중 눈금 적정 강조", "on" in page.eval_on_selector('#shareScale span[data-zone="ok"]', "e => e.className") and "warn" not in page.eval_on_selector('#shareScale span[data-zone="ok"]', "e => e.className") and "bad" not in page.eval_on_selector('#shareScale span[data-zone="ok"]', "e => e.className"))
        ok("게이지 SVG", page.locator("#gaugeSvg").count() == 1)
        ok("게이지 data-legal", page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-legal')") == "40000")
        ok("게이지 data-billed", page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-billed')") == "40000")
        ok("게이지 data-excess 0", page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-excess')") == "0")
        ok("게이지 data-ratio 100.0", abs(float(page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-ratio')")) - 100.0) < 0.05)
        ok("게이지 data-level ok", page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-level')") == "ok")
        ok("게이지 구역 라벨", all(s in txt(page, "#gaugeChart") for s in ["적정 구간 (법정 상한 이내)", "과다청구 의심 구간", "법정 상한 40,000원"]), txt(page, "#gaugeChart")[:240])
        ok("게이지 마커 라벨", "청구 40,000원 (100.0%) · 법정 상한과 일치" in txt(page, "#gaugeChart"), txt(page, "#gaugeChart"))
        ok("게이지 범례", "영수증 청구 40,000원 · 법정 상한의 100.0%" in txt(page, "#gaugeLegend") and "법정 상한 40,000원 (일반 구급차 · 8km · 평일 주간)" in txt(page, "#gaugeLegend") and "현재 적정" in txt(page, "#gaugeLegend"), txt(page, "#gaugeLegend"))
        ok("차트 안내", "영수증이 법정 상한의 100.0%이고" in txt(page, "#chartNote") and "대기 20분 → 0단위" in txt(page, "#chartNote"), txt(page, "#chartNote"))

        # 3. 영수증 대조표
        ok("대조표 18행", page.locator("#cmpBody tr").count() == 18, page.locator("#cmpBody tr").count())
        ok("대조표 유형", txt(page, "#t-type") == "일반 구급차", txt(page, "#t-type"))
        ok("대조표 운용", txt(page, "#t-operator") == "의료기관·민간 이송업", txt(page, "#t-operator"))
        ok("대조표 거리", txt(page, "#t-distance") == "8km", txt(page, "#t-distance"))
        ok("대조표 출발", txt(page, "#t-departure") == "2026-12-28 14:30 (월)", txt(page, "#t-departure"))
        ok("대조표 대기", txt(page, "#t-wait") == "20분", txt(page, "#t-wait"))
        ok("대조표 기본", txt(page, "#t-base") == "40,000원", txt(page, "#t-base"))
        ok("대조표 추가", txt(page, "#t-extra") == "0원", txt(page, "#t-extra"))
        ok("대조표 할증", txt(page, "#t-surcharge") == "0원", txt(page, "#t-surcharge"))
        ok("대조표 대기료", txt(page, "#t-waitfee") == "0원", txt(page, "#t-waitfee"))
        ok("대조표 부가세", txt(page, "#t-vat") == "0원", txt(page, "#t-vat"))
        ok("대조표 왕복", txt(page, "#t-roundtrip") == "0원", txt(page, "#t-roundtrip"))
        ok("대조표 동승료", txt(page, "#t-medic") == "0원", txt(page, "#t-medic"))
        ok("대조표 기타", txt(page, "#t-other") == "0원", txt(page, "#t-other"))
        ok("대조표 청구", txt(page, "#t-billed") == "40,000원", txt(page, "#t-billed"))
        ok("대조표 법정", txt(page, "#t-legal") == "40,000원", txt(page, "#t-legal"))
        ok("대조표 차액", txt(page, "#t-excess") == "0원", txt(page, "#t-excess"))
        ok("대조표 비율", txt(page, "#t-ratio") == "100.0%", txt(page, "#t-ratio"))
        ok("대조표 판정", txt(page, "#t-verdict") == "적정", txt(page, "#t-verdict"))
        ok("대조표 기본 메모", "법정 40,000원 (일반 구급차 · 의료기관·민간 이송업) · 법정과 일치" in txt(page, '#cmpBody tr[data-row="base"]'), txt(page, '#cmpBody tr[data-row="base"]'))
        ok("대조표 메모", "차액 0원 (100.0%)" in txt(page, "#cmpNote") and "법정 외 항목 없음 → 적정" in txt(page, "#cmpNote") and "2026. 7. 13. 개정" in txt(page, "#cmpNote"), txt(page, "#cmpNote")[:260])

        # 4. 기준표·체크리스트
        ok("법정 기준표 6행", page.locator("#refBody tr").count() == 6)
        ok("부당청구 체크 6행", page.locator("#checkBody tr").count() == 6)
        ok("기준표 일반·medical 강조", "activeopt" in page.eval_on_selector('#refBody tr[data-row="general-medical"]', "e => e.className") and "activeopt" not in page.eval_on_selector('#refBody tr[data-row="general-nonprofit"]', "e => e.className"))
        ok("기준표 할증 비활성(fair)", "activeopt" not in page.eval_on_selector('#refBody tr[data-row="surcharge"]', "e => e.className"))
        ok("기준표 일반 40,000 행", "40,000원" in txt(page, '#refBody tr[data-row="general-medical"]') and "1,500원/km" in txt(page, '#refBody tr[data-row="general-medical"]'), txt(page, '#refBody tr[data-row="general-medical"]'))
        ok("기준표 특수 nonprofit 63,600", "63,600원" in txt(page, '#refBody tr[data-row="special-nonprofit"]') and "1,500원/km" in txt(page, '#refBody tr[data-row="special-nonprofit"]'))
        ok("체크리스트 부가세", "부가세 별도 청구" in txt(page, '#checkBody tr[data-row="chk-vat"]') and "제35조 제9호" in txt(page, '#checkBody tr[data-row="chk-vat"]'))
        ok("체크리스트 동승료", "2026. 8. 14." in txt(page, '#checkBody tr[data-row="chk-medic"]') and "2013두25856" in txt(page, '#checkBody tr[data-row="chk-medic"]'))
        ok("체크리스트 왕복", "실제로 탑승한 거리" in txt(page, '#checkBody tr[data-row="chk-roundtrip"]'))
        ok("기준 출처", "개정 2026. 7. 13." in txt(page, "#refNote") and "2026-12-31 기준" in txt(page, "#refNote") and "제35조 제9호" in txt(page, "#refNote"), txt(page, "#refNote")[:200])

        # 5. 진단
        ok("진단 8건", page.locator("#finds li").count() == 8, page.locator("#finds li").count())
        ok("진단 첫 항목 적정", "적정 — 법정 상한과 일치" in txt(page, "#finds li >> nth=0"), txt(page, "#finds li >> nth=0"))
        ok("진단 10km 이내", "10km 이내 — 추가요금 없음" in txt(page, "#finds"))
        ok("진단 법정외 없음", "법정 외 항목 없음 — 부가세·왕복·공차료·동승료·기타 0원" in txt(page, "#finds"))
        ok("진단 총액 대조", "총액 대조 — 청구 40,000원 vs 법정 상한 40,000원 (100.0%)" in txt(page, "#finds"))
        ok("진단 인쇄 상위 6건 안내", "인쇄에는 상위 6건만 담았습니다 — 나머지 2건" in txt(page, "#printMore"), txt(page, "#printMore"))

        # 6. 프리셋 ② 주의 — 특수 25km 야간·대기
        page.click('button[data-preset="caution"]')
        page.wait_for_timeout(220)
        ok("caution 판정 주의", txt(page, "#vbadgeText") == "주의", txt(page, "#vbadgeText"))
        ok("caution vtitle", txt(page, "#vtitle") == "주의 — 법정 상한보다 6,000원 초과 (3.6%) · 대기요금", txt(page, "#vtitle"))
        ok("caution vsub", txt(page, "#vsub") == "영수증 청구액 174,000원 vs 법정 상한 168,000원 (차액 +6,000원) — 항목별 산정 근거를 운용기관에 확인하세요", txt(page, "#vsub"))
        ok("caution 총액 174,000", val(page, "#k-total") == 174000, txt(page, "#k-total"))
        ok("caution 법정 168,000", val(page, "#k-legal") == 168000, txt(page, "#k-legal"))
        ok("caution 차액 6,000", val(page, "#k-excess") == 6000, txt(page, "#k-excess"))
        ok("caution 비율 103.6", val(page, "#k-ratio") == 103.6, txt(page, "#k-ratio"))
        ok("caution 기본 95,500", val(page, "#k-base") == 95500)
        ok("caution 추가 34,500", val(page, "#k-extra") == 34500)
        ok("caution 할증 26,000", val(page, "#k-surcharge") == 26000)
        ok("caution 대기 12,000", val(page, "#k-wait") == 12000)
        ok("caution 차액 보조문", txt(page, "#k-excess-s") == "법정 상한의 103.6% — 10% 이내", txt(page, "#k-excess-s"))
        ok("caution 추가 보조문", txt(page, "#k-extra-s") == "15km × 2,300원/km (25km − 10km)", txt(page, "#k-extra-s"))
        ok("caution 할증 보조문", txt(page, "#k-surcharge-s") == "평일 야간 (18:00~다음 날 09:00) 20%", txt(page, "#k-surcharge-s"))
        ok("caution 대기 보조문", txt(page, "#k-wait-s") == "45분 → 2단위 × 6,000원", txt(page, "#k-wait-s"))
        ok("caution 파생 할증", txt(page, "#surchargeDerived") == "출발 2026-12-29 22:10 (화) → 평일 야간 (18:00~다음 날 09:00) · 20% 할증 · 기본 95,500 + 추가 34,500의 20% = 26,000원", txt(page, "#surchargeDerived"))
        ok("caution 할증 quick", txt(page, "#surchargeQuick") == "20% · +26,000원", txt(page, "#surchargeQuick"))
        ok("caution 파생 법정", txt(page, "#legalDerived") == "법정 상한 168,000원 = 기본 95,500 + 추가 34,500 (15km × 2,300원) + 할증 26,000 + 대기 12,000 (2단위)", txt(page, "#legalDerived"))
        ok("caution 파생 차액", txt(page, "#excessDerived") == "법정 상한 168,000원 대비 +6,000원 (103.6%) → 주의", txt(page, "#excessDerived"))
        ok("caution 이유칩", "할증 20% 적용 (평일 야간 (18:00~다음 날 09:00))" in txt(page, "#vReasons") and "대기 45분 → 2단위 · 12,000원" in txt(page, "#vReasons"), txt(page, "#vReasons"))
        ok("caution 판정 카드 class warn", page.eval_on_selector("#verdict", "e => e.className") == "verdict warn", page.eval_on_selector("#verdict", "e => e.className"))
        ok("caution b-type", txt(page, "#b-type") == "특수 구급차 · 25km", txt(page, "#b-type"))
        ok("caution b-excess", txt(page, "#b-excess") == "+6,000원 · 103.6%", txt(page, "#b-excess"))
        ok("caution b-rule", "법정 상한 168,000원 = 기본 95,500 + 거리 추가 34,500 (15km × 2,300원) + 할증 26,000 (20%) + 대기 12,000 (2단위)" in txt(page, "#b-rule"), txt(page, "#b-rule"))
        ok("caution b-note 야간", "출발 2026-12-29 22:10 (화) (평일 야간 (18:00~다음 날 09:00) · 20% 할증)" in txt(page, "#b-note"), txt(page, "#b-note"))
        ok("caution 구성 막대 8구간(법정 4 + 청구 4)", page.locator("#costSvg .cost-seg").count() == 8, page.locator("#costSvg .cost-seg").count())
        ok("caution 구성 막대 data-level warn", page.eval_on_selector("#costSvg", "e => e.getAttribute('data-level')") == "warn")
        ok("caution 구성 막대 data-excess", page.eval_on_selector("#costSvg", "e => e.getAttribute('data-excess')") == "6000")
        ok("caution 게이지 data-level warn", page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-level')") == "warn")
        ok("caution 게이지 data-ratio 103.6", abs(float(page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-ratio')")) - 103.6) < 0.05)
        ok("caution 게이지 마커", "청구 174,000원 (103.6%) · +6,000원" in txt(page, "#gaugeChart"), txt(page, "#gaugeChart"))
        ok("caution 비중 눈금 주의 강조", "on" in page.eval_on_selector('#shareScale span[data-zone="warn"]', "e => e.className") and "warn" in page.eval_on_selector('#shareScale span[data-zone="warn"]', "e => e.className"))
        ok("caution 기준표 특수·medical 강조", "activeopt" in page.eval_on_selector('#refBody tr[data-row="special-medical"]', "e => e.className"))
        ok("caution 기준표 할증 강조", "activeopt" in page.eval_on_selector('#refBody tr[data-row="surcharge"]', "e => e.className"))
        ok("caution 기준표 대기 강조", "activeopt" in page.eval_on_selector('#refBody tr[data-row="wait"]', "e => e.className"))
        ok("caution 대기요금 셀", txt(page, "#t-waitfee") == "18,000원", txt(page, "#t-waitfee"))
        ok("caution 대기요금 과다 진단", "대기요금 과다 — 법정 12,000원 vs 청구 18,000원 (+6,000원)" in txt(page, "#finds"), txt(page, "#finds")[:300])
        ok("caution 대기 단위 진단", "대기 45분 → 30분 초과 15분 → 2단위 × 6,000원 = 12,000원" in txt(page, "#finds"))
        ok("caution 할증 일치 진단", "할증요금 (20%) 법정 일치 — 26,000원" in txt(page, "#finds"))
        ok("caution finds 8건", page.locator("#finds li").count() == 8)

        # 7. 프리셋 ③ 과다청구 의심 — 특수 15km + 공차료·동승료
        page.click('button[data-preset="over"]')
        page.wait_for_timeout(220)
        ok("over 판정 과다", txt(page, "#vbadgeText") == "과다청구 의심", txt(page, "#vbadgeText"))
        ok("over vtitle", txt(page, "#vtitle") == "과다청구 의심 — 법정 상한보다 112,100원 초과 (104.8%) · 법정 외 항목 부가세·왕복·공차료·동승료 · 주간 할증", txt(page, "#vtitle"))
        ok("over vsub", txt(page, "#vsub") == "영수증 청구액 219,100원 vs 법정 상한 107,000원 · 초과분 112,100원 — 초과 항목의 산정 근거를 운용기관에 요청하고 관할 보건소에 확인하세요", txt(page, "#vsub"))
        ok("over 총액 219,100", val(page, "#k-total") == 219100, txt(page, "#k-total"))
        ok("over 법정 107,000", val(page, "#k-legal") == 107000)
        ok("over 차액 112,100", val(page, "#k-excess") == 112100)
        ok("over 비율 204.8", val(page, "#k-ratio") == 204.8)
        ok("over 차액 보조문", txt(page, "#k-excess-s") == "법정 상한의 204.8% — 10% 초과", txt(page, "#k-excess-s"))
        ok("over 추가 보조문", txt(page, "#k-extra-s") == "5km × 2,300원/km (15km − 10km)", txt(page, "#k-extra-s"))
        ok("over 이유칩 법정외", "법정 외 항목 부가세·왕복·공차료·동승료 90,700원" in txt(page, "#vReasons"), txt(page, "#vReasons"))
        ok("over 판정 카드 class bad", page.eval_on_selector("#verdict", "e => e.className") == "verdict bad", page.eval_on_selector("#verdict", "e => e.className"))
        ok("over b-excess", txt(page, "#b-excess") == "+112,100원 · 204.8%", txt(page, "#b-excess"))
        ok("over b-rule 법정외", "법정 외 90,700원" in txt(page, "#b-rule"), txt(page, "#b-rule"))
        ok("over 구성 막대 8구간(법정 2 + 청구 6)", page.locator("#costSvg .cost-seg").count() == 8, page.locator("#costSvg .cost-seg").count())
        ok("over 구성 부가세 구간", page.locator('#costSvg .cost-seg[data-seg="vat"]').count() == 1)
        ok("over 구성 왕복 구간", page.locator('#costSvg .cost-seg[data-seg="roundtrip"]').count() == 1)
        ok("over 구성 동승료 구간", page.locator('#costSvg .cost-seg[data-seg="medic"]').count() == 1)
        ok("over 구성 막대 data-level bad", page.eval_on_selector("#costSvg", "e => e.getAttribute('data-level')") == "bad")
        ok("over 게이지 data-level bad", page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-level')") == "bad")
        ok("over 게이지 data-ratio 204.8", abs(float(page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-ratio')")) - 204.8) < 0.05)
        ok("over 게이지 마커", "청구 219,100원 (204.8%) · +112,100원" in txt(page, "#gaugeChart"), txt(page, "#gaugeChart")[-400:])
        ok("over 비중 눈금 과다 강조", "on" in page.eval_on_selector('#shareScale span[data-zone="bad"]', "e => e.className") and "bad" in page.eval_on_selector('#shareScale span[data-zone="bad"]', "e => e.className"))
        ok("over 대조표 부가세", txt(page, "#t-vat") == "10,700원", txt(page, "#t-vat"))
        ok("over 대조표 왕복", txt(page, "#t-roundtrip") == "50,000원", txt(page, "#t-roundtrip"))
        ok("over 대조표 동승료", txt(page, "#t-medic") == "30,000원", txt(page, "#t-medic"))
        ok("over 대조표 차액", txt(page, "#t-excess") == "+112,100원", txt(page, "#t-excess"))
        ok("over 대조표 법정", txt(page, "#t-legal") == "107,000원", txt(page, "#t-legal"))
        ok("over 대조표 판정", txt(page, "#t-verdict") == "과다청구 의심", txt(page, "#t-verdict"))
        ok("over finds 10건", page.locator("#finds li").count() == 10, page.locator("#finds li").count())
        ok("over 진단 주간 할증", "평일 주간인데 할증요금 청구 — 21,400원" in txt(page, "#finds"))
        ok("over 진단 부가세", "부가세 별도 청구 — 10,700원 (법정 이송처치료 외 비용)" in txt(page, "#finds"))
        ok("over 진단 왕복", "왕복·공차료 임의 부과 — 50,000원" in txt(page, "#finds"))
        ok("over 진단 동승료", "의료인 동승료 청구 — 30,000원 (2026. 8. 14. 폐지)" in txt(page, "#finds"))
        ok("over 진단 면세 근거", "부가가치세법 시행령 제35조 제9호" in txt(page, "#finds"))
        ok("over 진단 판결 근거", "2013두25856" in txt(page, "#finds"))
        ok("over 진단 총액 대조", "총액 대조 — 청구 219,100원 vs 법정 상한 107,000원 (204.8%)" in txt(page, "#finds"))
        page.screenshot(path=os.path.join(SHOT, "01-desktop-over.png"), full_page=True)

        # 8. 운용 주체·구급차 유형 전환 (과다 프리셋 상태에서)
        select(page, "#in-operator", "nonprofit")
        ok("nonprofit 전환 법정 71,100", val(page, "#k-legal") == 71100, txt(page, "#k-legal"))
        ok("nonprofit 전환 기본 63,600", val(page, "#k-base") == 63600)
        ok("nonprofit 전환 추가 7,500", val(page, "#k-extra") == 7500)
        ok("nonprofit b-op", txt(page, "#b-op") == "비영리법인")
        select(page, "#in-type", "general")
        ok("일반 nonprofit 법정 31,600", val(page, "#k-legal") == 31600, txt(page, "#k-legal"))
        ok("일반 nonprofit 기본 26,600", val(page, "#k-base") == 26600)
        ok("일반 nonprofit 추가 5,000", val(page, "#k-extra") == 5000)
        ok("일반 nonprofit 기준표 강조", "activeopt" in page.eval_on_selector('#refBody tr[data-row="general-nonprofit"]', "e => e.className"))

        # 9. 거리·대기 경계
        page.click('button[data-preset="fair"]')
        page.wait_for_timeout(200)
        set_input(page, "#in-distance", 10)
        ok("10km 추가 0", val(page, "#k-extra") == 0 and val(page, "#k-legal") == 40000, txt(page, "#k-legal"))
        set_input(page, "#in-distance", 10.5)
        ok("10.5km 추가 750", val(page, "#k-extra") == 750, txt(page, "#k-extra"))
        ok("10.5km 법정 40,750", val(page, "#k-legal") == 40750, txt(page, "#k-legal"))
        ok("10.5km 판정 적정 이하", txt(page, "#vtitle") == "적정 — 법정 상한 이하 (750원 여유)", txt(page, "#vtitle"))
        ok("10.5km 추가 보조문", txt(page, "#k-extra-s") == "0.5km × 1,500원/km (10.5km − 10km)", txt(page, "#k-extra-s"))
        set_input(page, "#in-distance", 15)
        ok("15km 추가 7,500", val(page, "#k-extra") == 7500)
        ok("15km 법정 47,500", val(page, "#k-legal") == 47500)
        ok("15km 여유 7,500", txt(page, "#vtitle") == "적정 — 법정 상한 이하 (7,500원 여유)", txt(page, "#vtitle"))
        set_input(page, "#in-distance", 0)
        ok("0km 추가 0", val(page, "#k-extra") == 0 and val(page, "#k-legal") == 40000)
        set_input(page, "#in-distance", 600)
        ok("600km → 500km 보정 추가 735,000", val(page, "#k-extra") == 735000, txt(page, "#k-extra"))
        ok("600km → 500km 법정 775,000", val(page, "#k-legal") == 775000, txt(page, "#k-legal"))
        set_input(page, "#in-distance", 8)
        set_input(page, "#in-wait", 30)
        ok("대기 30분 0원", val(page, "#k-wait") == 0, txt(page, "#k-wait"))
        set_input(page, "#in-wait", 31)
        ok("대기 31분 6,000", val(page, "#k-wait") == 6000, txt(page, "#k-wait"))
        ok("대기 31분 보조문", txt(page, "#k-wait-s") == "31분 → 1단위 × 6,000원", txt(page, "#k-wait-s"))
        set_input(page, "#in-wait", 40)
        ok("대기 40분 6,000", val(page, "#k-wait") == 6000)
        set_input(page, "#in-wait", 41)
        ok("대기 41분 12,000", val(page, "#k-wait") == 12000)
        set_input(page, "#in-wait", 50)
        ok("대기 50분 12,000", val(page, "#k-wait") == 12000)
        set_input(page, "#in-wait", 51)
        ok("대기 51분 18,000", val(page, "#k-wait") == 18000)
        ok("대기 51분 법정 58,000", val(page, "#k-legal") == 58000, txt(page, "#k-legal"))
        set_input(page, "#in-wait", 20)

        # 10. 출발 시각 할증 경계
        set_input(page, "#in-distance", 10)
        set_input(page, "#in-wait", 0)
        set_input(page, "#in-departure", "2026-12-28T09:00")
        ok("09:00 할증 0", val(page, "#k-surcharge") == 0 and val(page, "#k-legal") == 40000, txt(page, "#k-surcharge"))
        set_input(page, "#in-departure", "2026-12-28T08:59")
        ok("08:59 야간 할증 8,000", val(page, "#k-surcharge") == 8000, txt(page, "#k-surcharge"))
        ok("08:59 법정 48,000", val(page, "#k-legal") == 48000)
        ok("08:59 파생 할증", "평일 야간 (18:00~다음 날 09:00) · 20% 할증" in txt(page, "#surchargeDerived"), txt(page, "#surchargeDerived"))
        ok("08:59 할증 quick", txt(page, "#surchargeQuick") == "20% · +8,000원")
        set_input(page, "#in-departure", "2026-12-28T17:59")
        ok("17:59 주간 할증 0", val(page, "#k-surcharge") == 0)
        set_input(page, "#in-departure", "2026-12-28T18:00")
        ok("18:00 야간 할증 8,000", val(page, "#k-surcharge") == 8000)
        set_input(page, "#in-departure", "2026-12-26T10:00")
        ok("토요일 할증 8,000", val(page, "#k-surcharge") == 8000)
        ok("토요일 파생", "토요일 전일 (00:00~24:00) · 20% 할증" in txt(page, "#surchargeDerived"), txt(page, "#surchargeDerived"))
        ok("토요일 기준표 할증 강조", "activeopt" in page.eval_on_selector('#refBody tr[data-row="surcharge"]', "e => e.className"))
        set_input(page, "#in-departure", "2026-12-27T10:00")
        ok("일요일 할증 8,000", val(page, "#k-surcharge") == 8000)
        ok("일요일 파생", "일요일 전일 (00:00~24:00) · 20% 할증" in txt(page, "#surchargeDerived"))
        set_input(page, "#in-departure", "2026-12-28T10:00")
        ok("월요일 주간 할증 0", val(page, "#k-surcharge") == 0)
        page.check("#in-holiday")
        page.wait_for_timeout(140)
        ok("공휴일 체크 할증 8,000", val(page, "#k-surcharge") == 8000, txt(page, "#k-surcharge"))
        ok("공휴일 파생", "공휴일 전일 (00:00~24:00) · 20% 할증" in txt(page, "#surchargeDerived"), txt(page, "#surchargeDerived"))
        page.uncheck("#in-holiday")
        page.wait_for_timeout(140)
        ok("공휴일 해제 할증 0", val(page, "#k-surcharge") == 0)
        set_input(page, "#in-departure", "2026-12-28T14:30")
        set_input(page, "#in-distance", 8)
        set_input(page, "#in-wait", 20)

        # 11. 법정 외 항목 — 부가세·왕복·동승료·기타
        set_input(page, "#in-billedVat", 4000)
        ok("부가세 4,000 과다 의심", txt(page, "#vbadgeText") == "과다청구 의심", txt(page, "#vbadgeText"))
        ok("부가세 4,000 vtitle", txt(page, "#vtitle") == "과다청구 의심 — 법정 상한보다 4,000원 초과 (10.0%) · 법정 외 항목 부가세", txt(page, "#vtitle"))
        ok("부가세 4,000 총액 44,000", val(page, "#k-total") == 44000 and val(page, "#k-excess") == 4000)
        ok("부가세 진단", "부가세 별도 청구 — 4,000원 (법정 이송처치료 외 비용)" in txt(page, "#finds"), txt(page, "#finds")[:240])
        ok("부가세 대조표", txt(page, "#t-vat") == "4,000원" and "면세" in txt(page, '#cmpBody tr[data-row="vat"]'))
        set_input(page, "#in-billedVat", 0)
        set_input(page, "#in-billedRoundtrip", 20000)
        ok("왕복 20,000 과다 의심", txt(page, "#vbadgeText") == "과다청구 의심" and "왕복·공차료" in txt(page, "#vtitle"), txt(page, "#vtitle"))
        ok("왕복 20,000 총액 60,000", val(page, "#k-total") == 60000)
        ok("왕복 진단", "왕복·공차료 임의 부과 — 20,000원" in txt(page, "#finds"))
        set_input(page, "#in-billedRoundtrip", 0)
        set_input(page, "#in-billedMedic", 15000)
        ok("동승료 15,000 과다 의심", txt(page, "#vbadgeText") == "과다청구 의심" and "동승료" in txt(page, "#vtitle"), txt(page, "#vtitle"))
        ok("동승료 총액 55,000", val(page, "#k-total") == 55000)
        ok("동승료 진단", "의료인 동승료 청구 — 15,000원 (2026. 8. 14. 폐지)" in txt(page, "#finds"))
        set_input(page, "#in-billedMedic", 0)
        set_input(page, "#in-billedOther", 5000)
        ok("기타 5,000 과다 의심", txt(page, "#vbadgeText") == "과다청구 의심" and "기타 명목" in txt(page, "#vtitle"), txt(page, "#vtitle"))
        ok("기타 총액 45,000", val(page, "#k-total") == 45000)
        ok("기타 진단", "기타 명목 별도 청구 — 5,000원" in txt(page, "#finds"))
        set_input(page, "#in-billedOther", 0)
        ok("법정 외 0 → 적정 복귀", txt(page, "#vbadgeText") == "적정" and txt(page, "#vtitle") == "적정 — 법정 상한과 일치", txt(page, "#vtitle"))

        # 12. 항목별 초과·과소 상계
        set_input(page, "#in-distance", 12)
        ok("12km 법정 43,000", val(page, "#k-legal") == 43000)
        set_input(page, "#in-billedBase", 42000)
        ok("항목초과만 주의", txt(page, "#vbadgeText") == "주의", txt(page, "#vbadgeText"))
        ok("항목초과만 vtitle", txt(page, "#vtitle") == "주의 — 항목별 초과·과소 계상 (기본요금 초과)", txt(page, "#vtitle"))
        ok("항목초과만 총액 42,000", val(page, "#k-total") == 42000 and val(page, "#k-excess") == -1000, txt(page, "#k-excess"))
        ok("항목초과만 기본 과다 진단", "기본요금 과다 — 법정 40,000원 vs 청구 42,000원 (+2,000원)" in txt(page, "#finds"))
        ok("항목초과만 추가 이하 진단", "거리 추가요금 법정 이하 — 법정 3,000원 vs 청구 0원 (-3,000원)" in txt(page, "#finds"), txt(page, "#finds")[:400])

        # 13. 10% 경계·입력 대기
        page.click('button[data-preset="fair"]')
        page.wait_for_timeout(200)
        set_input(page, "#in-billedBase", 44000)
        ok("44,000 10% 경계 주의", txt(page, "#vbadgeText") == "주의", txt(page, "#vbadgeText"))
        ok("44,000 vtitle", txt(page, "#vtitle") == "주의 — 법정 상한보다 4,000원 초과 (10.0%) · 기본요금", txt(page, "#vtitle"))
        set_input(page, "#in-billedBase", 44100)
        ok("44,100 과다 의심", txt(page, "#vbadgeText") == "과다청구 의심", txt(page, "#vbadgeText"))
        set_input(page, "#in-billedBase", 0)
        ok("전부 0 → 입력 대기", txt(page, "#vbadgeText") == "입력 대기", txt(page, "#vbadgeText"))
        ok("입력 대기 제목", txt(page, "#vtitle") == "입력 대기 — 영수증 청구 금액을 넣어 주세요", txt(page, "#vtitle"))
        ok("입력 대기 hero —", txt(page, "#h-ratio").strip() == "—" and txt(page, "#h-excess").strip() == "—")
        ok("입력 대기 파생", "영수증 청구 금액을 입력하면 법정 상한과 대조합니다" in txt(page, "#excessDerived"))
        ok("입력 대기 차트 안내", "영수증 청구 금액을 입력하면 법정 기준과 청구액 구성 막대가 그려집니다" in txt(page, "#costChart"), txt(page, "#costChart"))
        ok("입력 대기 게이지 안내", "영수증 청구 금액을 입력하면 법정 상한 대비 위치 게이지가 그려집니다" in txt(page, "#gaugeChart"))
        ok("입력 대기 대조표 유지", page.locator("#cmpBody tr").count() == 18)

        # 14. 저장·불러오기·삭제
        page.click('button[data-preset="fair"]')
        page.wait_for_timeout(200)
        page.evaluate("localStorage.removeItem('%s')" % SLOT_KEY)
        page.reload(wait_until="load")
        page.wait_for_timeout(320)
        ok("새로고침 후 저장 없음", "저장한 영수증이 없습니다" in txt(page, "#slotList"))
        page.click('button[data-preset="over"]')
        page.wait_for_timeout(220)
        page.click("#btnSaveSlot")
        page.wait_for_timeout(180)
        ok("저장 후 slot 1개", page.locator("#slotList .slot").count() == 1, page.locator("#slotList .slot").count())
        ok("slot 요약", "특수 구급차" in txt(page, "#slotList") and "15km" in txt(page, "#slotList") and "청구 219,100원" in txt(page, "#slotList") and "법정 상한의 204.8%" in txt(page, "#slotList") and "과다청구 의심" in txt(page, "#slotList"), txt(page, "#slotList"))
        ok("localStorage 1개", page.evaluate("JSON.parse(localStorage.getItem('%s')).length" % SLOT_KEY) == 1)
        page.reload(wait_until="load")
        page.wait_for_timeout(320)
        ok("새로고침 후 slot 유지", page.locator("#slotList .slot").count() == 1)
        page.click("#slotList .slot button[data-act=load]")
        page.wait_for_timeout(260)
        ok("불러오기 이름", page.eval_on_selector("#in-name", "e => e.value") == "특수 구급차 15km 과다청구 (과다청구 의심)", page.eval_on_selector("#in-name", "e => e.value"))
        ok("불러오기 유형", page.eval_on_selector("#in-type", "e => e.value") == "special")
        ok("불러오기 부가세", page.eval_on_selector("#in-billedVat", "e => e.value") == "10700", page.eval_on_selector("#in-billedVat", "e => e.value"))
        ok("불러오기 총액", val(page, "#k-total") == 219100)
        ok("불러오기 판정", txt(page, "#vbadgeText") == "과다청구 의심")
        page.click("#slotList .slot button[data-act=del]")
        page.wait_for_timeout(160)
        ok("삭제 후 빈 목록", "저장한 영수증이 없습니다" in txt(page, "#slotList"))
        ok("삭제 후 localStorage 0", page.evaluate("JSON.parse(localStorage.getItem('%s') || '[]').length" % SLOT_KEY) == 0)
        page.evaluate("""
          (function(){
            var arr = [];
            for (var i = 0; i < 8; i++) arr.push({id:'x'+i, label:'영수증'+i, savedLabel:'2026-12-31 08:0'+i, typeShort:'특수 구급차', distance:15, total:'219,100', ratio:'204.8', verdict:'과다청구 의심',
              input:{name:'영수증'+i, type:'special', operator:'medical', distance:15, departure:'2026-12-30T11:00', holiday:false, waitMin:20,
                billedBase:95500, billedExtra:11500, billedSurcharge:21400, billedWait:0, billedVat:10700, billedRoundtrip:50000, billedMedic:30000, billedOther:0}});
            localStorage.setItem('%s', JSON.stringify(arr));
          })()
        """ % SLOT_KEY)
        page.reload(wait_until="load")
        page.wait_for_timeout(320)
        ok("slot 최대 8개 표시", page.locator("#slotList .slot").count() == 8, page.locator("#slotList .slot").count())
        page.click("#slotList .slot button[data-act=load]")
        page.wait_for_timeout(240)
        ok("불러오기 입력 반영", page.eval_on_selector("#in-name", "e => e.value") == "영수증0")
        ok("불러오기 후 과다 계산", txt(page, "#vbadgeText") == "과다청구 의심" and val(page, "#k-total") == 219100, txt(page, "#vbadgeText"))
        page.evaluate("localStorage.removeItem('%s')" % SLOT_KEY)
        page.reload(wait_until="load")
        page.wait_for_timeout(320)

        # 15. CSV · 요약 · 다시 계산 · 초기화
        page.click('button[data-preset="fair"]')
        page.wait_for_timeout(220)
        with page.expect_download() as dl:
            page.click("#btnCsv")
        d = dl.value
        csv_path = os.path.join(SHOT, "_tmp.csv")
        d.save_as(csv_path)
        csv_text = open(csv_path, encoding="utf-8-sig").read()
        ok("CSV 파일명", d.suggested_filename.startswith("ambulancefee-guard_") and d.suggested_filename.endswith(".csv"), d.suggested_filename)
        ok("CSV BOM·헤더", csv_text.startswith("구분,항목,값,단위/메모"), csv_text[:40])
        ok("CSV 이름 행", '기본,이름,"일반 구급차 8km 주간 (적정)"' in csv_text, csv_text[:160])
        ok("CSV 유형 행", '기본,구급차 유형,"일반 구급차","일반 구급차"' in csv_text)
        ok("CSV 법정 상한 행", "법정,법정 상한,40000," in csv_text)
        ok("CSV 청구액 행", "청구,영수증 청구액,40000," in csv_text)
        ok("CSV 차액 행", "판정,차액,0," in csv_text)
        ok("CSV 비율 행", "판정,법정 상한 대비,100," in csv_text)
        ok("CSV 판정 행", '판정,판정,"적정","적정 — 법정 상한과 일치"' in csv_text)
        ok("CSV 면책", "참고용 시뮬레이션" in csv_text)
        os.remove(csv_path)

        page.click("#btnSummary")
        page.wait_for_timeout(260)
        clip = page.evaluate("navigator.clipboard.readText()")
        ok("요약 복사 머리", clip.startswith("[AmbulanceFee Guard] 일반 구급차 8km 주간 (적정) — 일반 구급차 · 의료기관·민간 이송업 · 8km · 평일 주간 (09:00~18:00) · 할증 없음"), clip[:140])
        ok("요약 복사 법정 상한", "법정 상한: 40,000원 (기본 40,000 + 거리 추가 0 [0km×1,500원] + 할증 0 + 대기 0)" in clip, clip[:400])
        ok("요약 복사 판정", "차액: 0원 (법정 상한의 100.0%) → 판정: 적정 — 법정 상한과 일치" in clip)
        ok("요약 복사 법정 외", "법정 외 의심 항목: 없음" in clip)
        ok("복사 토스트", "복사" in txt(page, "#toast"), txt(page, "#toast"))

        set_input(page, "#in-billedBase", 39000)
        ok("39,000 적정 이하", txt(page, "#vtitle") == "적정 — 법정 상한 이하 (1,000원 여유)", txt(page, "#vtitle"))
        page.click("#btnCalc")
        page.wait_for_timeout(160)
        ok("다시 계산 토스트", "다시 계산" in txt(page, "#toast"), txt(page, "#toast"))
        page.click("#btnReset")
        page.wait_for_timeout(220)
        ok("프리셋 초기화 기본요금", val(page, "#t-base") == 40000, txt(page, "#t-base"))

        # 16. 인쇄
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

        # 17. 모바일 390px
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
           mobile.evaluate("Array.from(document.querySelectorAll('input[type=number],input[type=text],input[type=datetime-local],select')).filter(e => e.getBoundingClientRect().height > 0).every(e => parseFloat(getComputedStyle(e).fontSize) >= 16)"),
           mobile.evaluate("Array.from(document.querySelectorAll('input,select')).filter(e => e.getBoundingClientRect().height > 0).map(e => getComputedStyle(e).fontSize).slice(0,4)"))
        ok("모바일 입력 높이 44px+",
           mobile.evaluate("Array.from(document.querySelectorAll('input[type=number],input[type=text],input[type=datetime-local],select')).filter(e => e.getBoundingClientRect().height > 0).every(e => e.getBoundingClientRect().height >= 44)"),
           mobile.evaluate("Array.from(document.querySelectorAll('input,select')).filter(e => e.getBoundingClientRect().height > 0).map(e => Math.round(e.getBoundingClientRect().height)).slice(0,4)"))
        ok("모바일 버튼 44px+",
           mobile.evaluate("Array.from(document.querySelectorAll('.btn,.pill,.slot-btn,.cta-bar a,.brand,.chk')).filter(e => e.getBoundingClientRect().height > 0).every(e => e.getBoundingClientRect().height >= 44)"),
           mobile.evaluate("Array.from(document.querySelectorAll('.btn,.pill,.cta-bar a,.chk')).filter(e => e.getBoundingClientRect().height > 0).map(e => Math.round(e.getBoundingClientRect().height)).slice(0,6)"))
        ok("모바일 KPI 2열",
           mobile.evaluate("(() => { const els = Array.from(document.querySelectorAll('.kpis .kpi')).slice(0,2).map(e => Math.round(e.getBoundingClientRect().top)); return els[0] === els[1]; })()"))
        ok("모바일 CTA 허브·크몽",
           mobile.eval_on_selector(".cta-bar a.ghost", "e => e.getAttribute('href')") == "../" and "kmong.com/gig/893254" in mobile.eval_on_selector(".cta-bar a.main", "e => e.getAttribute('href')"))
        ok("모바일 차트 표시", mobile.locator("#gaugeSvg").count() == 1 and mobile.locator("#costSvg").count() == 1)
        ok("모바일 판정 표시", mobile.inner_text("#vbadgeText") == "적정")
        mobile.click('button[data-preset="caution"]')
        mobile.wait_for_timeout(220)
        ok("모바일 주의 프리셋 계산", mobile.inner_text("#vbadgeText") == "주의" and mobile.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
        mobile.click('button[data-preset="fair"]')
        mobile.wait_for_timeout(200)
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
