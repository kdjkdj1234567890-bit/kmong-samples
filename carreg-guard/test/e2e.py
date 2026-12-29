"""CarReg Guard 실제 브라우저 E2E — Playwright(Chromium)
로컬 http 서버(또는 라이브 주소)에서 페이지를 열고 콘솔 에러 0, 1920px 가로 스크롤 0,
프리셋 3종(중고 준중형 승용 2,000만 적정 · 신차 전기차 4,500만 주의 · 중고 대형 승용 3,500만 과다청구 의심) 전환,
거래 유형 3종(신차·중고차·말소), 차종 5종, 연료 4종(전기·수소 감면, 하이브리드 감면 없음), 지역 9종 공채 매입률,
취득세 과세표준(÷1.1·시가표준액)·감면 한도, 공채 할인율 조정·만기 보유·직접 입력, 번호판·증지·등록면허세,
표준 실비용 대비 판정 경계(100%·110%), KPI 8종·SVG 차트 2종·견적 대조표 23행·기준표 2종·진단,
localStorage 저장/불러오기/삭제·새로고침 유지·최대 8건, CSV 내려받기, 요약 복사,
인쇄 CSS·PDF 1장, 390px 모바일 반응형(가로 스크롤 0·터치 44px·글자 16px)을 검증한다
사용: python3 test/e2e.py
      CRG_BASE=https://... python3 test/e2e.py   (라이브 주소 대상, 로컬 서버 기동 생략)
"""
import os, sys, re, time, subprocess, urllib.request
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("CRG_E2E_PORT", "8862"))
BASE = os.environ.get("CRG_BASE", "http://127.0.0.1:%d" % PORT)
SHOT = os.environ.get("CRG_SHOT_DIR", os.path.join(ROOT, "screenshots"))
os.makedirs(SHOT, exist_ok=True)
_sp = urlsplit(BASE)
ORIGIN = _sp.scheme + "://" + _sp.netloc
SLOT_KEY = "carreg-guard.slots.v1"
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
if not os.environ.get("CRG_BASE"):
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
        ok("CTA 43종 문구", "43종" in txt(page, ".cta-bar") and "43종" in txt(page, ".cta-bar a.ghost"), txt(page, ".cta-bar"))
        ok("lang=ko", page.evaluate("document.documentElement.lang") == "ko")
        ok("title", "CarReg Guard" in page.title(), page.title())
        ok("meta description", "취득세" in page.eval_on_selector("meta[name=description]", "e => e.content") and "공채" in page.eval_on_selector("meta[name=description]", "e => e.content"))
        ok("canonical", page.eval_on_selector("link[rel=canonical]", "e => e.href").endswith("/kmong-samples/carreg-guard/"),
           page.eval_on_selector("link[rel=canonical]", "e => e.href"))
        ok("og:type website", page.eval_on_selector("meta[property='og:type']", "e => e.content") == "website")
        ok("og:title", "CarReg Guard" in page.eval_on_selector("meta[property='og:title']", "e => e.content"))
        ok("og:description", "취득세" in page.eval_on_selector("meta[property='og:description']", "e => e.content"))
        ok("og:url", page.eval_on_selector("meta[property='og:url']", "e => e.content").endswith("/kmong-samples/carreg-guard/"),
           page.eval_on_selector("meta[property='og:url']", "e => e.content"))
        ok("JSON-LD WebApplication", page.evaluate("JSON.parse(document.querySelector('script[type=\"application/ld+json\"]').textContent)['@type']") == "WebApplication")
        ok("JSON-LD url", page.evaluate("JSON.parse(document.querySelector('script[type=\"application/ld+json\"]').textContent).url").endswith("/kmong-samples/carreg-guard/"))
        ok("noindex 없음", "noindex" not in page.content().lower())
        ok("프리셋 3종", page.locator("#presets .pill").count() == 3)
        ok("거래 유형 옵션 3종", page.locator("#in-dealType option").count() == 3)
        ok("차종 옵션 5종", page.locator("#in-vehicleType option").count() == 5)
        ok("연료 옵션 4종", page.locator("#in-fuel option").count() == 4)
        ok("지역 옵션 9종", page.locator("#in-region option").count() == 9)
        ok("전기·수소 등급 옵션 4종", page.locator("#in-evSize option").count() == 4)
        ok("번호판 옵션 5종", page.locator("#in-plateType option").count() == 5)
        ok("거래 유형 첫 항목", txt(page, "#in-dealType option >> nth=0").startswith("신차 신규등록"), txt(page, "#in-dealType option >> nth=0"))
        ok("거래 유형 마지막", txt(page, "#in-dealType option >> nth=-1").startswith("말소·폐차·승계 참고"), txt(page, "#in-dealType option >> nth=-1"))
        ok("차종 첫 항목", txt(page, "#in-vehicleType option >> nth=0").startswith("비영업용 승용 (7%)"), txt(page, "#in-vehicleType option >> nth=0"))
        ok("차종 경차", "경차" in txt(page, "#in-vehicleType option >> nth=1"), txt(page, "#in-vehicleType option >> nth=1"))
        ok("지역 첫 항목 서울", txt(page, "#in-region option >> nth=0").startswith("서울"), txt(page, "#in-region option >> nth=0"))
        ok("기본 프리셋 fair active", "on" in page.eval_on_selector('button[data-preset="fair"]', "e => e.className"))
        ok("프리셋 라벨", all(s in txt(page, "#presets") for s in ["중고 준중형 승용 2,000만", "신차 전기차 4,500만", "중고 대형 승용 3,500만"]))
        ok("기본 신차 행(priceModeWrap) 숨김", page.eval_on_selector("#priceModeWrap", "e => e.hidden") is True)
        ok("기본 전기차 등급 행 숨김", page.eval_on_selector("#evSizeWrap", "e => e.hidden") is True)
        ok("기본 중고 시가표준액 행 표시", page.eval_on_selector("#rowStdWrap", "e => e.hidden") is False)
        ok("기본 cc 행 표시", page.eval_on_selector("#ccWrap", "e => e.hidden") is False)

        # 1. 프리셋 1 — 중고 준중형 승용 2,000만 (적정)
        ok("fair 판정 적정", txt(page, "#vbadgeText") == "적정", txt(page, "#vbadgeText"))
        ok("fair vtitle", txt(page, "#vtitle") == "적정 — 표준 실비용의 98.3%", txt(page, "#vtitle"))
        ok("fair vsub", "제시 1,950,000원 vs 표준 실비용 1,984,000원 (-34,000원)" in txt(page, "#vsub") and "취득세·공채·수수료 항목별로 대조하세요" in txt(page, "#vsub"), txt(page, "#vsub"))
        ok("hero 판정", txt(page, "#h-verdict") == "적정")
        ok("hero 표준 대비 98.3%", "98.3" in txt(page, "#h-ratio"), txt(page, "#h-ratio"))
        ok("hero 차액 -34,000", val(page, "#h-diff") == -34000, txt(page, "#h-diff"))
        ok("hero 표준 실비용 1,984,000", val(page, "#h-standard") == 1984000, txt(page, "#h-standard"))
        ok("KPI 표준 실비용 1,984,000", val(page, "#k-standard") == 1984000, txt(page, "#k-standard"))
        ok("KPI 취득세 1,400,000", val(page, "#k-tax") == 1400000, txt(page, "#k-tax"))
        ok("KPI 공채 할인 80,000", val(page, "#k-bond") == 80000, txt(page, "#k-bond"))
        ok("KPI 등록 실비 4,000", val(page, "#k-legal") == 4000, txt(page, "#k-legal"))
        ok("KPI 매매·대행 500,000", val(page, "#k-service") == 500000, txt(page, "#k-service"))
        ok("KPI 제시 총액 1,950,000", val(page, "#k-quote") == 1950000, txt(page, "#k-quote"))
        ok("KPI 표준 대비 98.3", val(page, "#k-ratio") == 98.3, txt(page, "#k-ratio"))
        ok("KPI 차액 -34,000", val(page, "#k-diff") == -34000, txt(page, "#k-diff"))
        ok("KPI 취득세 보조문", "세율 7% · 과세표준 20,000,000원" in txt(page, "#k-tax-s"), txt(page, "#k-tax-s"))
        ok("KPI 공채 보조문", "매입액 800,000원 × 10.0%" in txt(page, "#k-bond-s"), txt(page, "#k-bond-s"))
        ok("KPI 등록 실비 보조문", "인지 3,000 · 증지 1,000 · 번호판 0" in txt(page, "#k-legal-s"), txt(page, "#k-legal-s"))
        ok("KPI 매매대행 보조문", "매도비 300,000 · 보험 100,000 · 대행 100,000" in txt(page, "#k-service-s"), txt(page, "#k-service-s"))
        ok("KPI 제시 보조문", "표준 대비 98.3%" in txt(page, "#k-quote-s"), txt(page, "#k-quote-s"))
        ok("KPI 차액 보조문", "표준 여유" in txt(page, "#k-diff-s"), txt(page, "#k-diff-s"))
        ok("파생 과세표준 문구", "과세표준 20,000,000원 = 실거래가 20,000,000원" in txt(page, "#taxableDerived"), txt(page, "#taxableDerived"))
        ok("파생 취득세 문구", "취득세 1,400,000원 = 20,000,000원 × 7% = 1,400,000원 − 감면 0원" in txt(page, "#taxDerived"), txt(page, "#taxDerived"))
        ok("파생 공채 문구", "공채 매입액 800,000원 = 경기 경기도 지역개발채권 4% (1,600~2,000cc)" in txt(page, "#bondDerived"), txt(page, "#bondDerived"))
        ok("파생 공채 할인 문구", "공채 할인 부담 80,000원 = 800,000원 × 10.0%" in txt(page, "#bondCostDerived"), txt(page, "#bondCostDerived"))
        ok("파생 표준 실비용 문구", "표준 실비용 1,984,000원 = 취득세 1,400,000원 + 공채 80,000원 + 등록 실비 4,000원 + 매매·대행 500,000원" in txt(page, "#standardDerived"), txt(page, "#standardDerived"))
        ok("이유칩 표준 대비", "표준 실비용 대비 98.3%" in txt(page, "#vReasons"), txt(page, "#vReasons"))
        ok("이유칩 취득세", "취득세 1,400,000원" in txt(page, "#vReasons"), txt(page, "#vReasons"))
        ok("이유칩 공채 할인", "공채 할인 80,000원 (10.0%)" in txt(page, "#vReasons"), txt(page, "#vReasons"))
        ok("판정 카드 class good", "good" in page.eval_on_selector("#verdict", "e => e.className"), page.eval_on_selector("#verdict", "e => e.className"))
        ok("판정 요약 거래·차종", "중고차 이전등록 · 비영업용 승용 · 가솔린·디젤·LPG" in txt(page, "#b-deal"), txt(page, "#b-deal"))
        ok("판정 요약 과세표준", val(page, "#b-taxable") == 20000000, txt(page, "#b-taxable"))
        ok("판정 요약 취득세", "1,400,000원" in txt(page, "#b-tax"), txt(page, "#b-tax"))
        ok("판정 요약 공채", "80,000원" in txt(page, "#b-bond"), txt(page, "#b-bond"))
        ok("판정 요약 표준", val(page, "#b-standard") == 1984000, txt(page, "#b-standard"))
        ok("판정 요약 판정", "적정 · 표준의 98.3%" in txt(page, "#b-verdict"), txt(page, "#b-verdict"))
        ok("산식 줄", "과세표준 20,000,000원 (실거래가·시가표준액 중 큰 금액) · 20,000,000원 × 7% = 1,400,000원 − 감면 0원 → 취득세 1,400,000원" in txt(page, "#b-rule"), txt(page, "#b-rule"))
        ok("산식 줄 차액", "차액 = 1,950,000 − 1,984,000 = -34,000원" in txt(page, "#b-rule"), txt(page, "#b-rule"))

        # 2. 차트 2종
        ok("게이지 SVG", page.locator("#gaugeSvg").count() == 1)
        ok("게이지 data-ratio 98.3", abs(float(page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-ratio')")) - 98.3) < 0.2, page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-ratio')"))
        ok("게이지 구역 라벨", all(s in txt(page, "#gaugeChart") for s in ["적정 (100% 이하)", "주의", "과다청구 의심"]))
        ok("게이지 마커 라벨", "제시 1,950,000원 · 98.3%" in txt(page, "#gaugeChart"), txt(page, "#gaugeChart")[:200])
        ok("게이지 범례", "표준 실비용" in txt(page, "#gaugeLegend") and "100%" in txt(page, "#gaugeLegend") and "100% 이하" in txt(page, "#gaugeLegend"))
        ok("판정 눈금 강조 good", "on" in page.eval_on_selector('#judgeScale span[data-zone="good"]', "e => e.className") and "warn" not in page.eval_on_selector('#judgeScale span[data-zone="good"]', "e => e.className"), page.eval_on_selector('#judgeScale span[data-zone="good"]', "e => e.className"))
        ok("구성 SVG", page.locator("#costSvg").count() == 1)
        ok("구성 막대 4종(fair)", page.locator("#costSvg .cost-seg").count() == 4, page.locator("#costSvg .cost-seg").count())
        ok("구성 막대 tax data-seg", page.locator('#costSvg .cost-seg[data-seg="tax"]').count() == 1)
        ok("구성 라벨", "제시 총액 1,950,000원 = 취득세 1,400,000원 + 공채 할인 80,000원 + 등록 실비 4,000원 + 매매·대행 500,000원 · 표준 실비용 1,984,000원 대비 98.3%" in txt(page, "#costChart"), txt(page, "#costChart")[:260])
        ok("구성 범례 취득세", "취득세 1,400,000원" in txt(page, "#costLegend"), txt(page, "#costLegend"))
        ok("구성 범례 공채", "공채 할인 80,000원" in txt(page, "#costLegend"), txt(page, "#costLegend"))
        ok("차트 안내", "점선" in txt(page, "#chartNote") and "표준 실비용 1,984,000원" in txt(page, "#chartNote"), txt(page, "#chartNote"))

        # 3. 견적 대조표 (23행)
        ok("대조표 행 23개", page.locator("#cmpBody tr").count() == 23, page.locator("#cmpBody tr").count())
        ok("대조표 과세표준", val(page, "#t-taxable") == 20000000)
        ok("대조표 세율 7%", txt(page, "#t-taxrate") == "7%", txt(page, "#t-taxrate"))
        ok("대조표 산출세액", val(page, "#t-grosstax") == 1400000)
        ok("대조표 감면 −0원", txt(page, "#t-exemption") == "−0원", txt(page, "#t-exemption"))
        ok("대조표 취득세", val(page, "#t-tax") == 1400000)
        ok("대조표 공채 매입액", val(page, "#t-bondface") == 800000)
        ok("대조표 공채 감면 —", txt(page, "#t-bonddeduct") == "—", txt(page, "#t-bonddeduct"))
        ok("대조표 할인율 10.0%", txt(page, "#t-discount") == "10.0%", txt(page, "#t-discount"))
        ok("대조표 공채 할인", val(page, "#t-bondcost") == 80000)
        ok("대조표 수입인지", val(page, "#t-inji") == 3000)
        ok("대조표 증지대", val(page, "#t-stamp") == 1000)
        ok("대조표 번호판대 0", val(page, "#t-plate") == 0)
        ok("대조표 등록면허세 0", val(page, "#t-license") == 0)
        ok("대조표 상사 매도비", val(page, "#t-dealer") == 300000)
        ok("대조표 성능보험료", val(page, "#t-warranty") == 100000)
        ok("대조표 등록대행료", val(page, "#t-agency") == 100000)
        ok("대조표 등록 실비 합계", val(page, "#t-legal") == 4000)
        ok("대조표 매매·대행 합계", val(page, "#t-service") == 500000)
        ok("대조표 표준 실비용", val(page, "#t-standard") == 1984000)
        ok("대조표 제시 총액", val(page, "#t-quote") == 1950000)
        ok("대조표 표준 대비", "98.3%" in txt(page, "#t-ratio"), txt(page, "#t-ratio"))
        ok("대조표 차액", val(page, "#t-diff") == -34000)
        ok("대조표 안내", "표준 실비용 1,984,000원" in txt(page, "#cmpNote") and "→ 적정" in txt(page, "#cmpNote") and "차액 -34,000원" in txt(page, "#cmpNote") and "매매 15일" in txt(page, "#cmpNote"), txt(page, "#cmpNote"))

        # 4. 기준표 2종
        ok("세율 기준표 8행", page.locator("#taxRefBody tr").count() == 8)
        ok("공채 기준표 9행", page.locator("#bondRefBody tr").count() == 9)
        ok("세율표 현재 차종 강조", "activeopt" in page.eval_on_selector('#taxRefBody tr[data-row="passenger"]', "e => e.className"))
        ok("세율표 경차 75만", "75만 원 공제" in txt(page, '#taxRefBody tr[data-row="light"]'))
        ok("세율표 전기 140만", "140만 원 공제" in txt(page, '#taxRefBody tr[data-row="ev"]') and "2026.12.31" in txt(page, '#taxRefBody tr[data-row="ev"]'))
        ok("세율표 하이브리드 감면 없음", "없음" in txt(page, '#taxRefBody tr[data-row="hybrid"]'))
        ok("공채표 현재 지역 강조 gyeonggi", "activeopt" in page.eval_on_selector('#bondRefBody tr[data-row="gyeonggi"]', "e => e.className"))
        ok("공채표 서울 12%·20%", "12%" in txt(page, '#bondRefBody tr[data-row="seoul"]') and "20%" in txt(page, '#bondRefBody tr[data-row="seoul"]'))
        ok("공채표 부산 면제", "면제" in txt(page, '#bondRefBody tr[data-row="busan"]'))
        ok("기준표 출처", "지방세법" in txt(page, "#refNote") and "도시철도법" in txt(page, "#refNote") and "2026-12-29" in txt(page, "#refNote"))

        # 5. 진단 (매매 적정)
        ok("진단 10건 이상", page.locator("#finds li").count() >= 10, page.locator("#finds li").count())
        ok("진단 과세표준", "과세표준 20,000,000원 = 실거래가" in txt(page, "#finds"), txt(page, "#finds")[:400])
        ok("진단 세율", "비영업용 승용 — 세율 7% · 산출세액 1,400,000원" in txt(page, "#finds"))
        ok("진단 공채 매입액", "공채 매입액 800,000원 — 경기 경기도 지역개발채권 — 1,600~2,000cc 4%" in txt(page, "#finds"))
        ok("진단 공채 할인", "공채 즉시 매도 할인 부담 80,000원 = 매입액 800,000원 × 할인율 10.0%" in txt(page, "#finds"))
        ok("진단 등록 실비", "등록 실비 4,000원 = 수입인지 3,000원 + 증지대 1,000원 + 번호판대 0원" in txt(page, "#finds"))
        ok("진단 번호판 유지", "번호판 유지(변경 없음) — 번호판대·등록면허세 0원" in txt(page, "#finds"))
        ok("진단 매매대행", "매매·대행 비용 500,000원 — 상사 매도비 300,000원 · 성능보험료 100,000원 · 등록대행료 100,000원" in txt(page, "#finds"))
        ok("진단 적정", "표준 실비용 범위 내 적정 — 표준의 98.3%" in txt(page, "#finds"))
        ok("진단 이전등록 기한", "이전등록 기한 — 매매 15일 · 증여 20일 · 상속 6개월 · 취득세 신고납부 60일" in txt(page, "#finds"))
        ok("진단 면책", "참고용 시뮬레이션 — 지방세법·지방세특례제한법·도시철도법 시행령·시·도 조례 기준" in txt(page, "#finds"))
        page.screenshot(path=os.path.join(SHOT, "01-preset-fair.png"), full_page=False)

        # 6. 프리셋 2 — 신차 전기차 4,500만 (주의)
        page.click('button[data-preset="caution"]')
        page.wait_for_timeout(250)
        ok("전기차 판정 주의", txt(page, "#vbadgeText") == "주의", txt(page, "#vbadgeText"))
        ok("전기차 vtitle", txt(page, "#vtitle") == "주의 — 표준 실비용의 106.5%", txt(page, "#vtitle"))
        ok("전기차 vsub", "119,170원 높음" in txt(page, "#vsub"), txt(page, "#vsub"))
        ok("전기차 가격 기준 행 표시", page.eval_on_selector("#priceModeWrap", "e => e.hidden") is False)
        ok("전기차 등급 행 표시", page.eval_on_selector("#evSizeWrap", "e => e.hidden") is False)
        ok("전기차 cc 행 숨김", page.eval_on_selector("#ccWrap", "e => e.hidden") is True)
        ok("전기차 시가표준액 행 숨김", page.eval_on_selector("#rowStdWrap", "e => e.hidden") is True)
        ok("전기차 KPI 표준 1,830,830", val(page, "#k-standard") == 1830830, txt(page, "#k-standard"))
        ok("전기차 KPI 취득세 1,463,630", val(page, "#k-tax") == 1463630, txt(page, "#k-tax"))
        ok("전기차 KPI 공채 할인 240,500", val(page, "#k-bond") == 240500, txt(page, "#k-bond"))
        ok("전기차 KPI 등록 실비 26,700", val(page, "#k-legal") == 26700, txt(page, "#k-legal"))
        ok("전기차 KPI 매매대행 100,000", val(page, "#k-service") == 100000, txt(page, "#k-service"))
        ok("전기차 KPI 표준 대비 106.5", val(page, "#k-ratio") == 106.5, txt(page, "#k-ratio"))
        ok("전기차 KPI 차액 119,170", val(page, "#k-diff") == 119170, txt(page, "#k-diff"))
        ok("전기차 KPI 취득세 보조문", "감면 1,400,000원 · 세율 7%" in txt(page, "#k-tax-s"), txt(page, "#k-tax-s"))
        ok("전기차 KPI 공채 보조문", "매입액 2,405,000원 × 10.0%" in txt(page, "#k-bond-s"), txt(page, "#k-bond-s"))
        ok("전기차 파생 과세표준", "과세표준 40,909,090원 = 출고가 45,000,000원 ÷ 1.1 = 40,909,090원 (부가세 제외)" in txt(page, "#taxableDerived"), txt(page, "#taxableDerived"))
        ok("전기차 파생 취득세", "취득세 1,463,630원 = 40,909,090원 × 7% = 2,863,630원 − 감면 1,400,000원 (전기차 취득세 감면 1,400,000원)" in txt(page, "#taxDerived"), txt(page, "#taxDerived"))
        ok("전기차 파생 공채", "공채 매입액 2,405,000원 = 서울 서울 도시철도공채 12% (전기·수소 중형 12%) − 감면 2,500,000원" in txt(page, "#bondDerived"), txt(page, "#bondDerived"))
        ok("전기차 파생 표준", "표준 실비용 1,830,830원 = 취득세 1,463,630원 + 공채 240,500원 + 등록 실비 26,700원 + 매매·대행 100,000원" in txt(page, "#standardDerived"), txt(page, "#standardDerived"))
        ok("전기차 판정 카드 warn", "warn" in page.eval_on_selector("#verdict", "e => e.className"))
        ok("전기차 이유칩", "표준 실비용 대비 106.5%" in txt(page, "#vReasons") and "취득세 1,463,630원 (감면 1,400,000원)" in txt(page, "#vReasons") and "표준 초과 119,170원" in txt(page, "#vReasons"), txt(page, "#vReasons"))
        ok("전기차 대조표 과세표준", val(page, "#t-taxable") == 40909090)
        ok("전기차 대조표 산출세액", val(page, "#t-grosstax") == 2863630)
        ok("전기차 대조표 감면", txt(page, "#t-exemption") == "−1,400,000원", txt(page, "#t-exemption"))
        ok("전기차 대조표 공채 매입액", val(page, "#t-bondface") == 2405000)
        ok("전기차 대조표 공채 감면", txt(page, "#t-bonddeduct") == "−2,500,000원", txt(page, "#t-bonddeduct"))
        ok("전기차 대조표 차액", val(page, "#t-diff") == 119170)
        ok("전기차 게이지 data-ratio 106.5", abs(float(page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-ratio')")) - 106.5) < 0.2, page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-ratio')"))
        ok("전기차 눈금 강조 caution warn", "on warn" in page.eval_on_selector('#judgeScale span[data-zone="caution"]', "e => e.className"), page.eval_on_selector('#judgeScale span[data-zone="caution"]', "e => e.className"))
        ok("전기차 구성 막대 5종", page.locator("#costSvg .cost-seg").count() == 5, page.locator("#costSvg .cost-seg").count())
        ok("전기차 구성 초과분", page.locator('#costSvg .cost-seg[data-seg="excess"]').count() == 1)
        ok("전기차 구성 범례 초과", "표준 초과분 119,170원" in txt(page, "#costLegend"), txt(page, "#costLegend"))
        ok("전기차 진단 감면", "전기차 취득세 감면 1,400,000원 공제 — 취득세 1,463,630원" in txt(page, "#finds"))
        ok("전기차 진단 감면 기한", "2026.12.31 취득분까지" in txt(page, "#finds"))
        ok("전기차 진단 공채 감면", "전기·수소차 공채 매입 감면 250만 원 (2026.12.31 등록분까지)" in txt(page, "#finds"))
        ok("전기차 진단 주의", "주의 — 표준 실비용의 106.5% (제시 1,950,000원 vs 표준 1,830,830원)" in txt(page, "#finds"))
        ok("전기차 세율표 ev 강조", "activeopt" in page.eval_on_selector('#taxRefBody tr[data-row="ev"]', "e => e.className"))
        ok("전기차 공채표 seoul 강조", "activeopt" in page.eval_on_selector('#bondRefBody tr[data-row="seoul"]', "e => e.className"))
        page.screenshot(path=os.path.join(SHOT, "02-preset-caution.png"), full_page=False)

        # 7. 프리셋 3 — 중고 대형 승용 3,500만 (과다청구 의심)
        page.click('button[data-preset="over"]')
        page.wait_for_timeout(250)
        ok("대형 판정 과다청구 의심", txt(page, "#vbadgeText") == "과다청구 의심", txt(page, "#vbadgeText"))
        ok("대형 vtitle", txt(page, "#vtitle") == "과다청구 의심 — 표준 실비용 초과 1,036,000원 (132.7%)", txt(page, "#vtitle"))
        ok("대형 vsub", "+32.7%" in txt(page, "#vsub"), txt(page, "#vsub"))
        ok("대형 중고 행 표시", page.eval_on_selector("#rowStdWrap", "e => e.hidden") is False and page.eval_on_selector("#priceModeWrap", "e => e.hidden") is True)
        ok("대형 KPI 표준 3,164,000", val(page, "#k-standard") == 3164000, txt(page, "#k-standard"))
        ok("대형 KPI 취득세 2,450,000", val(page, "#k-tax") == 2450000, txt(page, "#k-tax"))
        ok("대형 KPI 공채 할인 210,000", val(page, "#k-bond") == 210000, txt(page, "#k-bond"))
        ok("대형 KPI 제시 4,200,000", val(page, "#k-quote") == 4200000, txt(page, "#k-quote"))
        ok("대형 KPI 표준 대비 132.7", val(page, "#k-ratio") == 132.7, txt(page, "#k-ratio"))
        ok("대형 KPI 차액 1,036,000", val(page, "#k-diff") == 1036000, txt(page, "#k-diff"))
        ok("대형 파생 공채", "공채 매입액 2,100,000원 = 서울 서울 도시철도공채 6% (2,000cc 이상)" in txt(page, "#bondDerived"), txt(page, "#bondDerived"))
        ok("대형 판정 카드 bad", "bad" in page.eval_on_selector("#verdict", "e => e.className"))
        ok("대형 게이지 data-ratio 132.7", abs(float(page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-ratio')")) - 132.7) < 0.2, page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-ratio')"))
        ok("대형 눈금 강조 over bad", "on bad" in page.eval_on_selector('#judgeScale span[data-zone="over"]', "e => e.className"), page.eval_on_selector('#judgeScale span[data-zone="over"]', "e => e.className"))
        ok("대형 구성 막대 5종", page.locator("#costSvg .cost-seg").count() == 5, page.locator("#costSvg .cost-seg").count())
        ok("대형 구성 범례 초과", "표준 초과 1,036,000원" in txt(page, "#costLegend"), txt(page, "#costLegend"))
        ok("대형 대조표 차액", val(page, "#t-diff") == 1036000)
        ok("대형 대조표 공채 매입액", val(page, "#t-bondface") == 2100000)
        ok("대형 진단 과다", "과다청구 의심 — 표준 실비용 3,164,000원 대비 132.7% (+1,036,000원)" in txt(page, "#finds"), txt(page, "#finds")[:400])
        ok("대형 진단 첫 항목 bad", page.locator("#finds li").first.get_attribute("class") == "bad", page.locator("#finds li").first.get_attribute("class"))
        ok("대형 진단 초과 문구", "초과 1,036,000원 · 취득세 납부영수증·공채 매입확인증·번호판대 영수증을 받아 항목별로 대조하세요" in txt(page, "#finds"))
        page.screenshot(path=os.path.join(SHOT, "03-preset-over.png"), full_page=False)

        # 8. 판정 경계 (fair 표준 1,984,000)
        page.click('button[data-preset="fair"]')
        page.wait_for_timeout(200)
        set_input(page, "#in-quoteTotal", 1984000)
        ok("딱 100% → 적정", txt(page, "#vbadgeText") == "적정" and val(page, "#k-ratio") == 100.0, txt(page, "#k-ratio"))
        ok("딱 100% vtitle", txt(page, "#vtitle") == "적정 — 표준 실비용의 100.0%", txt(page, "#vtitle"))
        ok("딱 100% 차액 0", val(page, "#k-diff") == 0, txt(page, "#k-diff"))
        set_input(page, "#in-quoteTotal", 1984001)
        ok("100% 초과 1원 → 주의", txt(page, "#vbadgeText") == "주의", txt(page, "#vbadgeText"))
        set_input(page, "#in-quoteTotal", 2182400)
        ok("딱 110% → 주의", txt(page, "#vbadgeText") == "주의" and val(page, "#k-ratio") == 110.0, txt(page, "#k-ratio"))
        set_input(page, "#in-quoteTotal", 2182401)
        ok("110% 초과 → 과다청구 의심", txt(page, "#vbadgeText") == "과다청구 의심", txt(page, "#vbadgeText"))
        ok("110% 초과 vtitle", txt(page, "#vtitle") == "과다청구 의심 — 표준 실비용 초과 198,401원 (110.0%)", txt(page, "#vtitle"))
        set_input(page, "#in-quoteTotal", 1000000)
        ok("표준 90% 미만 → 적정 + 누락 경고", txt(page, "#vbadgeText") == "적정" and "제시액이 표준 실비용보다 984,000원 낮습니다 — 누락 항목 확인" in txt(page, "#finds"), txt(page, "#vbadgeText"))
        ok("누락 이유칩", "표준보다 984,000원 낮음 — 누락 확인" in txt(page, "#vReasons"), txt(page, "#vReasons"))
        set_input(page, "#in-quoteTotal", 0)
        ok("제시 0 입력 대기", txt(page, "#vbadgeText") == "입력 대기" and "제시 총 부대비용을 입력하세요" in txt(page, "#vtitle"), txt(page, "#vtitle"))
        ok("제시 0 부제", "표준 실비용 1,984,000원" in txt(page, "#vsub"), txt(page, "#vsub"))
        ok("제시 0 게이지 안내", "제시 총 부대비용을 입력하면" in txt(page, "#gaugeChart"))
        ok("제시 0 구성 차트 안내", "제시 총 부대비용을 입력하면" in txt(page, "#costChart"))
        ok("제시 0 hero —", txt(page, "#h-ratio") == "—" and txt(page, "#h-diff") == "—", txt(page, "#h-diff"))
        set_input(page, "#in-quoteTotal", 1950000)

        # 9. 신차 전환 — 출고가 ÷ 1.1 과세표준 · 기본값 전환
        page.click('button[data-preset="fair"]')
        page.wait_for_timeout(200)
        select(page, "#in-dealType", "new")
        ok("신차 전환 시 가격 기준 행 표시", page.eval_on_selector("#priceModeWrap", "e => e.hidden") is False)
        ok("신차 전환 시 시가표준액 행 숨김", page.eval_on_selector("#rowStdWrap", "e => e.hidden") is True)
        ok("신차 전환 증지대 2,000", page.eval_on_selector("#in-stampFee", "e => e.value") == "2000", page.eval_on_selector("#in-stampFee", "e => e.value"))
        ok("신차 전환 번호판 일반", page.eval_on_selector("#in-plateType", "e => e.value") == "general", page.eval_on_selector("#in-plateType", "e => e.value"))
        ok("신차 전환 매도비 0", page.eval_on_selector("#in-dealerFee", "e => e.value") == "0")
        ok("신차 전환 성능보험료 0", page.eval_on_selector("#in-warrantyFee", "e => e.value") == "0")
        ok("신차 전환 대행료 유지 100,000", page.eval_on_selector("#in-agencyFee", "e => e.value") == "100000")
        ok("신차 20,000,000 과세표준 18,181,818", val(page, "#taxableQuick") == 18181818, txt(page, "#taxableQuick"))
        ok("신차 20,000,000 취득세 1,272,720", val(page, "#k-tax") == 1272720, txt(page, "#k-tax"))
        ok("신차 경기 공채 8% 1,450,000", val(page, "#t-bondface") == 1450000, txt(page, "#t-bondface"))
        ok("신차 표준 실비용 1,530,220", val(page, "#k-standard") == 1530220, txt(page, "#k-standard"))
        ok("신차 진단 등록면허세 없음", "취득 시 등록면허세 없음 — 2011년 등록세가 취득세로 통합" in txt(page, "#finds"))
        ok("신차 진단 기한", "신규등록은 임시운행허가 기간 만료일까지" in txt(page, "#finds"))
        set_input(page, "#in-price", 30000000)
        ok("신차 3,000만 과세표준 27,272,727", val(page, "#taxableQuick") == 27272727, txt(page, "#taxableQuick"))
        ok("신차 3,000만 취득세 1,909,090", val(page, "#k-tax") == 1909090, txt(page, "#k-tax"))
        ok("신차 3,000만 공채 2,180,000", val(page, "#t-bondface") == 2180000, txt(page, "#t-bondface"))
        ok("신차 3,000만 표준 2,239,590", val(page, "#k-standard") == 2239590, txt(page, "#k-standard"))
        select(page, "#in-priceMode", "excluded")
        set_input(page, "#in-price", 27272727)
        ok("VAT 제외 모드 과세표준 동일", val(page, "#taxableQuick") == 27272727, txt(page, "#taxableQuick"))
        ok("VAT 제외 모드 취득세 동일", val(page, "#k-tax") == 1909090)
        ok("VAT 제외 파생 문구", "과세표준 27,272,727원 = 공급가액 27,272,727원 (부가세 제외)" in txt(page, "#taxableDerived"), txt(page, "#taxableDerived"))
        select(page, "#in-priceMode", "included")

        # 10. 차종·연료 — 경차 · 하이브리드 · 전기(규격) · 수소
        select(page, "#in-vehicleType", "light")
        set_input(page, "#in-cc", 998)
        set_input(page, "#in-price", 25000000)
        ok("경차 취득세 159,090", val(page, "#k-tax") == 159090, txt(page, "#k-tax"))
        ok("경차 공채 면제", val(page, "#k-bond") == 0 and "매입 면제" in txt(page, "#k-bond-s"), txt(page, "#k-bond-s"))
        ok("경차 표준 실비용 271,590", val(page, "#k-standard") == 271590, txt(page, "#k-standard"))
        ok("경차 감면 진단", "경차 취득세 감면 750,000원 공제 — 취득세 159,090원" in txt(page, "#finds"))
        ok("경차 공채 면제 진단", "공채(채권) 매입 면제 — 경형자동차 — 채권 매입 대상 아님" in txt(page, "#finds"))
        ok("경차 세율표 light 강조", "activeopt" in page.eval_on_selector('#taxRefBody tr[data-row="light"]', "e => e.className"))

        select(page, "#in-vehicleType", "passenger")
        select(page, "#in-fuel", "hybrid")
        select(page, "#in-region", "seoul")
        set_input(page, "#in-cc", 1998)
        set_input(page, "#in-price", 30000000)
        ok("하이브리드 취득세 1,909,090 (감면 없음)", val(page, "#k-tax") == 1909090, txt(page, "#k-tax"))
        ok("하이브리드 서울 공채 1,870,000", val(page, "#t-bondface") == 1870000, txt(page, "#t-bondface"))
        ok("하이브리드 서울 공채 감면 −1,400,000", txt(page, "#t-bonddeduct") == "−1,400,000원", txt(page, "#t-bonddeduct"))
        ok("하이브리드 공채 할인 187,000", val(page, "#k-bond") == 187000, txt(page, "#k-bond"))
        ok("하이브리드 표준 2,208,590", val(page, "#k-standard") == 2208590, txt(page, "#k-standard"))
        ok("하이브리드 진단 감면 없음", "하이브리드 취득세 감면 없음 — 취득세 1,909,090원" in txt(page, "#finds"))
        ok("하이브리드 세율표 hybrid 강조", "activeopt" in page.eval_on_selector('#taxRefBody tr[data-row="hybrid"]', "e => e.className"))
        select(page, "#in-region", "busan")
        ok("하이브리드 부산 공채 면제", val(page, "#k-bond") == 0 and "매입 면제" in txt(page, "#k-bond-s"), txt(page, "#k-bond-s"))

        select(page, "#in-region", "seoul")
        set_input(page, "#in-price", 45000000)
        select(page, "#in-fuel", "ev")
        ok("전기차 등급 행 표시", page.eval_on_selector("#evSizeWrap", "e => e.hidden") is False and page.eval_on_selector("#ccWrap", "e => e.hidden") is True)
        ok("전기차 번호판 자동 전기차", page.eval_on_selector("#in-plateType", "e => e.value") == "ev", page.eval_on_selector("#in-plateType", "e => e.value"))
        ok("전기차 서울 중형 취득세 1,463,630", val(page, "#k-tax") == 1463630, txt(page, "#k-tax"))
        ok("전기차 서울 중형 공채 2,405,000", val(page, "#t-bondface") == 2405000, txt(page, "#t-bondface"))
        ok("전기차 서울 중형 표준 1,830,830", val(page, "#k-standard") == 1830830, txt(page, "#k-standard"))
        select(page, "#in-evSize", "small")
        ok("전기차 서울 소형 공채 1,180,000", val(page, "#t-bondface") == 1180000, txt(page, "#t-bondface"))
        ok("전기차 서울 소형 할인 118,000", val(page, "#k-bond") == 118000, txt(page, "#k-bond"))
        ok("전기차 파생 공채 소형 문구", "전기·수소 소형 9%" in txt(page, "#bondDerived"), txt(page, "#bondDerived"))
        select(page, "#in-evSize", "large")
        ok("전기차 서울 대형 공채 5,680,000", val(page, "#t-bondface") == 5680000, txt(page, "#t-bondface"))
        select(page, "#in-evSize", "mpv")
        ok("전기차 서울 다목적 공채 면제", val(page, "#k-bond") == 0 and "매입 면제" in txt(page, "#k-bond-s"), txt(page, "#k-bond-s"))
        select(page, "#in-evSize", "mid")
        select(page, "#in-fuel", "hydrogen")
        ok("수소차 취득세 1,463,630", val(page, "#k-tax") == 1463630, txt(page, "#k-tax"))
        ok("수소차 진단", "수소차 취득세 감면 1,400,000원 공제 — 취득세 1,463,630원" in txt(page, "#finds"))
        ok("수소차 세율표 hydrogen 강조", "activeopt" in page.eval_on_selector('#taxRefBody tr[data-row="hydrogen"]', "e => e.className"))
        select(page, "#in-fuel", "gas")

        # 11. 지역별 공채 매입률 (신차 승용 가솔린 · 과세표준 20,000,000)
        select(page, "#in-dealType", "new")
        select(page, "#in-vehicleType", "passenger")
        select(page, "#in-fuel", "gas")
        select(page, "#in-priceMode", "excluded")
        set_input(page, "#in-price", 20000000)
        select(page, "#in-plateType", "none")
        set_input(page, "#in-cc", 1998)
        for reg, expect_face, exempt in [("seoul", 2400000, False), ("gyeonggi", 1600000, False), ("incheon", 0, True), ("busan", 0, True),
                                         ("daegu", 0, True), ("gwangju", 800000, False), ("daejeon", 800000, False), ("ulsan", 1600000, False), ("other", 800000, False)]:
            select(page, "#in-region", reg)
            if exempt:
                ok("공채 신규 1998 " + reg + " 면제", val(page, "#k-bond") == 0 and "매입 면제" in txt(page, "#k-bond-s"), txt(page, "#k-bond-s"))
            else:
                ok("공채 신규 1998 " + reg + " " + str(expect_face), val(page, "#t-bondface") == expect_face, txt(page, "#t-bondface"))
        set_input(page, "#in-cc", 2497)
        for reg, expect_face, exempt in [("seoul", 4000000, False), ("gyeonggi", 2400000, False), ("incheon", 1000000, False), ("busan", 0, True),
                                         ("daegu", 1000000, False), ("gwangju", 1000000, False), ("daejeon", 1000000, False), ("ulsan", 2400000, False), ("other", 1000000, False)]:
            select(page, "#in-region", reg)
            if exempt:
                ok("공채 신규 2497 " + reg + " 면제", val(page, "#k-bond") == 0 and "매입 면제" in txt(page, "#k-bond-s"), txt(page, "#k-bond-s"))
            else:
                ok("공채 신규 2497 " + reg + " " + str(expect_face), val(page, "#t-bondface") == expect_face, txt(page, "#t-bondface"))
        select(page, "#in-region", "gyeonggi")
        set_input(page, "#in-cc", 1600)
        ok("공채 경기 1600cc 면제", val(page, "#k-bond") == 0 and "매입 면제" in txt(page, "#k-bond-s"))
        set_input(page, "#in-cc", 1601)
        ok("공채 경기 1601cc 1,600,000", val(page, "#t-bondface") == 1600000, txt(page, "#t-bondface"))
        set_input(page, "#in-cc", 2000)
        ok("공채 경기 2000cc 1,600,000", val(page, "#t-bondface") == 1600000, txt(page, "#t-bondface"))
        set_input(page, "#in-cc", 2001)
        ok("공채 경기 2001cc 2,400,000", val(page, "#t-bondface") == 2400000, txt(page, "#t-bondface"))
        select(page, "#in-region", "seoul")
        set_input(page, "#in-cc", 1599)
        ok("공채 서울 1599cc 면제", val(page, "#k-bond") == 0 and "매입 면제" in txt(page, "#k-bond-s"))
        ok("공채 서울 소형 면제 사유", "2028-12-31까지" in txt(page, "#bondDerived"), txt(page, "#bondDerived"))
        set_input(page, "#in-cc", 1600)
        ok("공채 서울 1600cc 2,400,000", val(page, "#t-bondface") == 2400000, txt(page, "#t-bondface"))

        # 중고차 이전등록 공채 (9개 지역)
        select(page, "#in-dealType", "used")
        set_input(page, "#in-price", 20000000)
        set_input(page, "#in-cc", 1998)
        for reg, expect_face, exempt in [("seoul", 1200000, False), ("gyeonggi", 800000, False), ("incheon", 600000, False), ("busan", 800000, False),
                                         ("daegu", 0, True), ("gwangju", 600000, False), ("daejeon", 800000, False), ("ulsan", 800000, False), ("other", 600000, False)]:
            select(page, "#in-region", reg)
            if exempt:
                ok("공채 이전 1998 " + reg + " 면제", val(page, "#k-bond") == 0 and "매입 면제" in txt(page, "#k-bond-s"), txt(page, "#k-bond-s"))
            else:
                ok("공채 이전 1998 " + reg + " " + str(expect_face), val(page, "#t-bondface") == expect_face, txt(page, "#t-bondface"))
        set_input(page, "#in-cc", 2497)
        select(page, "#in-region", "gyeonggi")
        ok("공채 이전 2497 경기 1,200,000", val(page, "#t-bondface") == 1200000, txt(page, "#t-bondface"))
        select(page, "#in-region", "ulsan")
        ok("공채 이전 2497 울산 1,200,000", val(page, "#t-bondface") == 1200000, txt(page, "#t-bondface"))

        # 12. 할인율 조정 · 만기 보유 · 직접 입력 (fair 기준)
        page.click('button[data-preset="fair"]')
        page.wait_for_timeout(200)
        set_input(page, "#in-discountPct", 5)
        ok("할인율 5% 공채 부담 40,000", val(page, "#k-bond") == 40000, txt(page, "#k-bond"))
        ok("할인율 5% 표준 1,944,000", val(page, "#k-standard") == 1944000, txt(page, "#k-standard"))
        ok("할인율 5% 판정 주의", txt(page, "#vbadgeText") == "주의" and val(page, "#k-ratio") == 100.3, txt(page, "#k-ratio"))
        set_input(page, "#in-discountPct", 10)
        select(page, "#in-bondMode", "hold")
        ok("만기 보유 공채 부담 0", val(page, "#k-bond") == 0, txt(page, "#k-bond"))
        ok("만기 보유 KPI 보조문", "만기 보유 · 매입액 800,000원" in txt(page, "#k-bond-s"), txt(page, "#k-bond-s"))
        ok("만기 보유 표준 1,904,000", val(page, "#k-standard") == 1904000, txt(page, "#k-standard"))
        ok("만기 보유 진단", "공채 만기 보유 — 즉시 매도 할인 부담 0원 (매입액 800,000원은 상환 시 회수)" in txt(page, "#finds"))
        ok("만기 보유 대조표", txt(page, "#t-discount") == "—" and val(page, "#t-bondcost") == 0, txt(page, "#t-discount"))
        select(page, "#in-bondMode", "sell")
        set_input(page, "#in-bondFaceOverride", 1000000)
        ok("공채 직접입력 매입액 1,000,000", val(page, "#t-bondface") == 1000000, txt(page, "#t-bondface"))
        ok("공채 직접입력 할인 100,000", val(page, "#k-bond") == 100000, txt(page, "#k-bond"))
        ok("공채 직접입력 표준 2,004,000", val(page, "#k-standard") == 2004000, txt(page, "#k-standard"))
        ok("공채 직접입력 진단", "공채 매입액 직접 입력 — 1,000,000원 (할인율 10.0%)" in txt(page, "#finds"))
        ok("공채 직접입력 파생", "공채 매입액 1,000,000원 (직접 입력)" in txt(page, "#bondDerived"), txt(page, "#bondDerived"))
        set_input(page, "#in-bondFaceOverride", "")

        # 13. 번호판 · 증지 · 매매대행 비용
        page.click('button[data-preset="fair"]')
        page.wait_for_timeout(200)
        select(page, "#in-plateType", "general")
        ok("번호 변경 번호판대 7,500", val(page, "#t-plate") == 7500, txt(page, "#t-plate"))
        ok("번호 변경 등록면허세 15,000", val(page, "#t-license") == 15000, txt(page, "#t-license"))
        ok("번호 변경 등록 실비 26,500", val(page, "#k-legal") == 26500, txt(page, "#k-legal"))
        ok("번호 변경 표준 2,006,500", val(page, "#k-standard") == 2006500, txt(page, "#k-standard"))
        ok("번호 변경 진단", "번호 변경 시 등록면허세 15,000원 + 번호판대 7,500원 추가" in txt(page, "#finds"))
        select(page, "#in-plateType", "none")
        ok("번호 유지 복귀 4,000", val(page, "#k-legal") == 4000)
        set_input(page, "#in-stampFee", 1500)
        ok("타 시·도 증지 1,500 → 등록 실비 4,500", val(page, "#k-legal") == 4500, txt(page, "#k-legal"))
        set_input(page, "#in-stampFee", 1000)
        set_input(page, "#in-dealerFee", 0)
        set_input(page, "#in-warrantyFee", 0)
        set_input(page, "#in-agencyFee", 0)
        ok("매매대행 0 → 표준 1,484,000", val(page, "#k-standard") == 1484000, txt(page, "#k-standard"))
        ok("매매대행 없음 진단", "매매·대행 비용 없음 — 직거래·직접 등록 기준" in txt(page, "#finds"))

        # 14. 시가표준액 (중고차 과세표준 max)
        page.click('button[data-preset="fair"]')
        page.wait_for_timeout(200)
        set_input(page, "#in-stdValue", 22000000)
        ok("시가표준액 22,000,000 과세표준", val(page, "#taxableQuick") == 22000000, txt(page, "#taxableQuick"))
        ok("시가표준액 취득세 1,540,000", val(page, "#k-tax") == 1540000, txt(page, "#k-tax"))
        ok("시가표준액 공채 880,000", val(page, "#t-bondface") == 880000, txt(page, "#t-bondface"))
        ok("시가표준액 표준 2,132,000", val(page, "#k-standard") == 2132000, txt(page, "#k-standard"))
        ok("시가표준액 진단 warn", "시가표준액이 실거래가 20,000,000원보다 큼" in txt(page, "#finds"))
        set_input(page, "#in-stdValue", 15000000)
        ok("시가표준액 < 실거래가 과세표준 유지", val(page, "#taxableQuick") == 20000000, txt(page, "#taxableQuick"))
        ok("시가표준액 이하 진단", "시가표준액 15,000,000원 이하" in txt(page, "#finds"))
        set_input(page, "#in-stdValue", 0)

        # 15. 말소·폐차·승계 참고
        select(page, "#in-dealType", "cancel")
        set_input(page, "#in-quoteTotal", 0)
        ok("말소 판정 참고", txt(page, "#vbadgeText") == "참고", txt(page, "#vbadgeText"))
        ok("말소 vtitle", txt(page, "#vtitle") == "말소등록 실비 16,000원 — 취득세·공채 없음", txt(page, "#vtitle"))
        ok("말소 KPI 표준 16,000", val(page, "#k-standard") == 16000, txt(page, "#k-standard"))
        ok("말소 KPI 취득세 0", val(page, "#k-tax") == 0, txt(page, "#k-tax"))
        ok("말소 KPI 공채 0", val(page, "#k-bond") == 0, txt(page, "#k-bond"))
        ok("말소 KPI 등록 실비 16,000", val(page, "#k-legal") == 16000, txt(page, "#k-legal"))
        ok("말소 KPI 매매대행 0", val(page, "#k-service") == 0, txt(page, "#k-service"))
        ok("말소 파생 과세표준", "말소·폐차 참고 — 취득세 과세표준 없음" in txt(page, "#taxableDerived"))
        ok("말소 파생 공채", "말소·폐차 — 공채 매입 없음" in txt(page, "#bondDerived"))
        ok("말소 등록면허세 15,000", val(page, "#t-license") == 15000, txt(page, "#t-license"))
        ok("말소 증지 1,000", val(page, "#t-stamp") == 1000, txt(page, "#t-stamp"))
        ok("말소 진단 실비", "말소등록 실비 16,000원 — 수수료 1,000원 + 등록면허세 15,000원" in txt(page, "#finds"))
        ok("말소 진단 과태료", "말소등록 지연 과태료 — 소유자 최대 50만 원 · 폐차업자 최대 100만 원" in txt(page, "#finds"))
        ok("말소 진단 환급", "취득세 환급은 없습니다" in txt(page, "#finds"))
        ok("말소 진단 보상금", "폐차 보상금 = (차량중량 − 폐기물중량) × 1kg당 고철 단가" in txt(page, "#finds"))
        ok("말소 진단 승계", "승계(상속·증여)는 이전등록과 같습니다 — 취득세 과세" in txt(page, "#finds"))
        set_input(page, "#in-quoteTotal", 16000)
        ok("말소 제시 16,000 적정", txt(page, "#vbadgeText") == "적정" and txt(page, "#vtitle") == "적정 — 표준 실비용의 100.0%", txt(page, "#vtitle"))
        set_input(page, "#in-quoteTotal", 100000)
        ok("말소 제시 100,000 과다 625%", txt(page, "#vbadgeText") == "과다청구 의심" and val(page, "#k-ratio") == 625.0, txt(page, "#k-ratio"))
        ok("말소 과다 진단", "과다청구 의심 — 표준 실비용 16,000원 대비 100,000원 (625.0%)" in txt(page, "#finds"))

        # 16. 저장·불러오기·삭제
        page.click('button[data-preset="fair"]')
        page.wait_for_timeout(200)
        page.evaluate("localStorage.removeItem('%s')" % SLOT_KEY)
        page.reload(wait_until="load")
        page.wait_for_timeout(300)
        ok("새로고침 후 저장 없음", "저장한 차량이 없습니다" in txt(page, "#slotList"))
        page.click('button[data-preset="over"]')
        page.wait_for_timeout(200)
        page.click("#btnSaveSlot")
        page.wait_for_timeout(150)
        ok("저장 후 slot 1개", page.locator("#slotList .slot").count() == 1, page.locator("#slotList .slot").count())
        ok("slot 요약", "중고 대형 승용 3,500만 (과다청구 의심)" in txt(page, "#slotList") and "중고차 이전등록 · 비영업용 승용" in txt(page, "#slotList") and "과다청구 의심" in txt(page, "#slotList") and "표준의 132.7%" in txt(page, "#slotList"), txt(page, "#slotList"))
        saved = page.evaluate("JSON.parse(localStorage.getItem('%s')).length" % SLOT_KEY)
        ok("localStorage 1개", saved == 1, saved)
        page.reload(wait_until="load")
        page.wait_for_timeout(300)
        ok("새로고침 후 slot 유지", page.locator("#slotList .slot").count() == 1)
        page.click("#slotList .slot button[data-act=load]")
        page.wait_for_timeout(250)
        ok("불러오기 후 차량명", page.eval_on_selector("#in-name", "e => e.value") == "중고 대형 승용 3,500만 (과다청구 의심)")
        ok("불러오기 후 거래 유형", page.eval_on_selector("#in-dealType", "e => e.value") == "used")
        ok("불러오기 후 지역 서울", page.eval_on_selector("#in-region", "e => e.value") == "seoul")
        ok("불러오기 후 배기량 2497", page.eval_on_selector("#in-cc", "e => e.value") == "2497")
        ok("불러오기 후 제시 4,200,000", val(page, "#k-quote") == 4200000)
        ok("불러오기 후 판정", txt(page, "#vbadgeText") == "과다청구 의심")
        page.click("#slotList .slot button[data-act=del]")
        page.wait_for_timeout(150)
        ok("삭제 후 빈 목록", "저장한 차량이 없습니다" in txt(page, "#slotList"))
        ok("삭제 후 localStorage 0", page.evaluate("JSON.parse(localStorage.getItem('%s') || '[]').length" % SLOT_KEY) == 0)

        # 최대 8개 제한
        page.evaluate("""
          (function(){
            var arr = [];
            for (var i = 0; i < 8; i++) arr.push({id:'x'+i, label:'차량'+i, savedLabel:'2026-12-29 08:0'+i, dealShort:'중고차 이전등록', vehicleShort:'비영업용 승용', standard:'1,984,000', quote:'1,950,000', verdict:'적정', ratio:'98.3', input:{name:'차량'+i, dealType:'used', vehicleType:'passenger', fuel:'gas', region:'gyeonggi', cc:1998, price:20000000, stdValue:0, priceMode:'excluded', evSize:'mid', bondMode:'sell', discountPct:10, bondFaceOverride:'', plateType:'none', stampFee:1000, dealerFee:300000, warrantyFee:100000, agencyFee:100000, quoteTotal:1950000}});
            localStorage.setItem('%s', JSON.stringify(arr));
          })()
        """ % SLOT_KEY)
        page.reload(wait_until="load")
        page.wait_for_timeout(300)
        ok("slot 최대 8개 표시", page.locator("#slotList .slot").count() == 8, page.locator("#slotList .slot").count())
        page.click("#slotList .slot button[data-act=load]")
        page.wait_for_timeout(200)
        ok("불러오기 입력 반영", page.eval_on_selector("#in-name", "e => e.value") == "차량0")
        ok("불러오기 후 적정 계산", txt(page, "#vbadgeText") == "적정" and val(page, "#k-standard") == 1984000, txt(page, "#vbadgeText"))
        page.evaluate("localStorage.removeItem('%s')" % SLOT_KEY)
        page.reload(wait_until="load")
        page.wait_for_timeout(300)

        # 17. CSV · 요약 · 다시 계산 · 인쇄
        page.click('button[data-preset="fair"]')
        page.wait_for_timeout(200)
        with page.expect_download() as dl:
            page.click("#btnCsv")
        d = dl.value
        csv_path = os.path.join(SHOT, "_tmp.csv")
        d.save_as(csv_path)
        csv_text = open(csv_path, encoding="utf-8-sig").read()
        ok("CSV 파일명", d.suggested_filename.startswith("carreg-guard_") and d.suggested_filename.endswith(".csv"), d.suggested_filename)
        ok("CSV BOM·헤더", csv_text.startswith("구분,항목,값,단위/메모"), csv_text[:40])
        ok("CSV 차량명", '기본,차량명,"중고 준중형 승용 2,000만 (적정)",' in csv_text, csv_text[:200])
        ok("CSV 과세표준 행", "과세표준,과세표준,20000000," in csv_text)
        ok("CSV 취득세 행", "취득세,취득세,1400000,원" in csv_text)
        ok("CSV 공채 매입액 행", "공채,채권 매입액,800000," in csv_text)
        ok("CSV 공채 할인 행", "공채,즉시 매도 할인 부담,80000," in csv_text)
        ok("CSV 표준 실비용 행", "판정,표준 실비용,1984000,원" in csv_text)
        ok("CSV 판정 행", "판정,판정,적정," in csv_text)
        ok("CSV 면책", "참고용 시뮬레이션" in csv_text)
        os.remove(csv_path)

        page.click("#btnSummary")
        page.wait_for_timeout(250)
        clip = page.evaluate("navigator.clipboard.readText()")
        ok("요약 복사 제목", "[CarReg Guard] 중고 준중형 승용 2,000만 (적정) — 중고차 이전등록 · 비영업용 승용 · 가솔린·디젤·LPG · 경기" in clip, clip[:120])
        ok("요약 복사 과세표준", "과세표준: 20,000,000원 (실거래가 20,000,000원)" in clip)
        ok("요약 복사 취득세", "취득세: 1,400,000원 (세율 7% · 산출 1,400,000원 · 감면 없음)" in clip)
        ok("요약 복사 공채", "공채: 경기 경기도 지역개발채권 4% → 매입액 800,000원 × 할인율 10.0% = 80,000원" in clip)
        ok("요약 복사 표준", "표준 실비용: 1,984,000원" in clip)
        ok("요약 복사 판정", "제시 총액: 1,950,000원 → 적정 (표준의 98.3% · -34,000원 여유)" in clip)
        ok("요약 복사 면책", "참고용 시뮬레이션" in clip)
        ok("복사 토스트", "복사" in txt(page, "#toast"), txt(page, "#toast"))

        set_input(page, "#in-quoteTotal", 1800000)
        page.click("#btnCalc")
        page.wait_for_timeout(150)
        ok("다시 계산 토스트", "다시 계산" in txt(page, "#toast"), txt(page, "#toast"))
        page.click("#btnReset")
        page.wait_for_timeout(200)
        ok("프리셋 초기화 제시 1,950,000", val(page, "#k-quote") == 1950000, txt(page, "#k-quote"))
        page.click('button[data-preset="fair"]')
        page.wait_for_timeout(150)

        page.emulate_media(media="print")
        page.wait_for_timeout(150)
        ok("인쇄 제목 보임", page.eval_on_selector(".print-head", "e => getComputedStyle(e).display") != "none")
        ok("인쇄 입력패널 숨김", page.eval_on_selector(".inputs-panel", "e => getComputedStyle(e).display") == "none")
        ok("인쇄 CTA 숨김", page.eval_on_selector(".cta-bar", "e => getComputedStyle(e).display") == "none")
        ok("인쇄에서 법적 고지 보임", page.eval_on_selector(".print-legal", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 KPI 보임", page.eval_on_selector(".kpis", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 기준표 숨김", page.eval_on_selector("#refPanel", "e => getComputedStyle(e).display") == "none")
        ok("인쇄에서 진단 보임", page.eval_on_selector("#finds", "e => getComputedStyle(e).display") != "none")
        pdf1 = os.path.join(SHOT, "07-print.pdf")
        page.pdf(format="A4", print_background=True, path=pdf1)
        ok("인쇄 PDF 생성", os.path.getsize(pdf1) > 15000, os.path.getsize(pdf1))
        ok("인쇄 PDF 1장", pdf_pages(pdf1) == 1, pdf_pages(pdf1))
        page.screenshot(path=os.path.join(SHOT, "06-print.png"), full_page=True)
        page.emulate_media(media="screen")
        page.wait_for_timeout(100)

        # 18. 모바일 390px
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
           mobile.evaluate("Array.from(document.querySelectorAll('input[type=number],input[type=text],select')).filter(e => e.getBoundingClientRect().height > 0).every(e => parseFloat(getComputedStyle(e).fontSize) >= 16)"),
           mobile.evaluate("Array.from(document.querySelectorAll('input,select')).filter(e => e.getBoundingClientRect().height > 0).map(e => getComputedStyle(e).fontSize).slice(0,4)"))
        ok("모바일 입력 높이 44px+",
           mobile.evaluate("Array.from(document.querySelectorAll('input[type=number],input[type=text],select')).filter(e => e.getBoundingClientRect().height > 0).every(e => e.getBoundingClientRect().height >= 44)"),
           mobile.evaluate("Array.from(document.querySelectorAll('input,select')).filter(e => e.getBoundingClientRect().height > 0).map(e => Math.round(e.getBoundingClientRect().height)).slice(0,4)"))
        ok("모바일 버튼 44px+",
           mobile.evaluate("Array.from(document.querySelectorAll('.btn,.pill,.slot-btn,.cta-bar a,.brand')).filter(e => e.getBoundingClientRect().height > 0).every(e => e.getBoundingClientRect().height >= 44)"),
           mobile.evaluate("Array.from(document.querySelectorAll('.btn,.pill,.cta-bar a')).filter(e => e.getBoundingClientRect().height > 0).map(e => Math.round(e.getBoundingClientRect().height)).slice(0,6)"))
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
sys.exit(1 if failed else 0)
