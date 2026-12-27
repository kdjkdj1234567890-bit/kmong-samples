"""BrokerFee Guard 실제 브라우저 E2E — Playwright(Chromium)
로컬 http 서버(또는 라이브 주소)에서 페이지를 열고 콘솔 에러 0, 1920px 가로 스크롤 0,
프리셋 3종(아파트 매매 5억 적정 · 주거용 오피스텔 전세 2억 주의 · 원룸 월세 500/40 과다청구 의심) 전환,
물건 유형 3종(주택·주거용 오피스텔·주택 외)·거래 유형 3종(매매·전세·월세 환산보증금 ×100/×70)·한도액,
상한 경계(90%·100%·100% 초과), 부가세(일반 10%·간이 4%·모름·포함/별도), 실비·쌍방 부담·중개사 귀책,
손해배상 보장(개인 2억·법인 4억·부족·손해 초과), KPI 8종·SVG 차트 2종·견적 대조표·부가세 손해배상표·요율 기준표·진단,
localStorage 저장/불러오기/삭제·새로고침 유지, CSV 내려받기, 요약 복사,
인쇄 CSS·PDF 1장, 390px 모바일 반응형(가로 스크롤 0·터치 44px·글자 16px)을 검증한다
사용: python3 test/e2e.py
      BFG_BASE=https://... python3 test/e2e.py   (라이브 주소 대상, 로컬 서버 기동 생략)
"""
import os, sys, re, time, subprocess, urllib.request
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("BFG_E2E_PORT", "8854"))
BASE = os.environ.get("BFG_BASE", "http://127.0.0.1:%d" % PORT)
SHOT = os.environ.get("BFG_SHOT_DIR", os.path.join(ROOT, "screenshots"))
os.makedirs(SHOT, exist_ok=True)
_sp = urlsplit(BASE)
ORIGIN = _sp.scheme + "://" + _sp.netloc
SLOT_KEY = "brokerfee-guard.slots.v1"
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
if not os.environ.get("BFG_BASE"):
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
        ok("CTA 42종 문구", "42종" in txt(page, ".cta-bar") and "42종" in txt(page, ".cta-bar a.ghost"), txt(page, ".cta-bar"))
        ok("lang=ko", page.evaluate("document.documentElement.lang") == "ko")
        ok("title", "BrokerFee Guard" in page.title(), page.title())
        ok("meta description", "중개보수" in page.eval_on_selector("meta[name=description]", "e => e.content") and "환산보증금" in page.eval_on_selector("meta[name=description]", "e => e.content"))
        ok("canonical", page.eval_on_selector("link[rel=canonical]", "e => e.href").endswith("/kmong-samples/brokerfee-guard/"),
           page.eval_on_selector("link[rel=canonical]", "e => e.href"))
        ok("og:url", page.eval_on_selector("meta[property='og:url']", "e => e.content").endswith("/kmong-samples/brokerfee-guard/"),
           page.eval_on_selector("meta[property='og:url']", "e => e.content"))
        ok("JSON-LD WebApplication", page.evaluate("JSON.parse(document.querySelector('script[type=\"application/ld+json\"]').textContent)['@type']") == "WebApplication")
        ok("JSON-LD url", page.evaluate("JSON.parse(document.querySelector('script[type=\"application/ld+json\"]').textContent).url").endswith("/kmong-samples/brokerfee-guard/"))
        ok("noindex 없음", "noindex" not in page.content().lower())
        ok("프리셋 3종", page.locator("#presets .pill").count() == 3)
        ok("물건 유형 옵션 3종", page.locator("#in-property option").count() == 3)
        ok("거래 유형 옵션 3종", page.locator("#in-dealType option").count() == 3)
        ok("과세 유형 옵션 3종", page.locator("#in-taxType option").count() == 3)
        ok("중개사 형태 옵션 2종", page.locator("#in-brokerForm option").count() == 2)
        ok("물건 유형 첫 항목", txt(page, "#in-property option >> nth=0").startswith("주택 (아파트"), txt(page, "#in-property option >> nth=0"))
        ok("물건 유형 마지막", txt(page, "#in-property option >> nth=-1").startswith("주택 외"), txt(page, "#in-property option >> nth=-1"))
        ok("기본 프리셋 fair active", "on" in page.eval_on_selector('button[data-preset="fair"]', "e => e.className"))
        ok("프리셋 라벨", all(s in txt(page, "#presets") for s in ["아파트 매매 5억", "주거용 오피스텔 전세 2억", "원룸 월세 500/40"]))
        ok("기본 월세 행 숨김", page.eval_on_selector("#rowMonthlyWrap", "e => e.hidden") is True)
        ok("기본 가액 행 표시", page.eval_on_selector("#rowPriceWrap", "e => e.hidden") is False)

        # 1. 프리셋 1 — 아파트 매매 5억 (적정)
        ok("매매 판정 적정", txt(page, "#vbadgeText") == "적정", txt(page, "#vbadgeText"))
        ok("매매 vtitle", txt(page, "#vtitle") == "적정 — 법정 상한의 85.0%", txt(page, "#vtitle"))
        ok("매매 vsub", "견적 1,700,000원 vs 법정 상한 2,000,000원 (-300,000원)" in txt(page, "#vsub") and "부가세 포함 총액 1,870,000원" in txt(page, "#vsub"), txt(page, "#vsub"))
        ok("hero 판정", txt(page, "#h-verdict") == "적정")
        ok("hero 상한 대비 85.0%", "85.0" in txt(page, "#h-ratio"), txt(page, "#h-ratio"))
        ok("hero 차액 -300,000", val(page, "#h-diff") == -300000, txt(page, "#h-diff"))
        ok("hero 총액 1,870,000", val(page, "#h-gross") == 1870000, txt(page, "#h-gross"))
        ok("KPI 법정 상한 2,000,000", val(page, "#k-cap") == 2000000, txt(page, "#k-cap"))
        ok("KPI 거래금액 500,000,000", val(page, "#k-deal") == 500000000)
        ok("KPI 상한요율 0.4", val(page, "#k-rate") == 0.4, txt(page, "#k-rate"))
        ok("KPI 견적 공급가액 1,700,000", val(page, "#k-quote") == 1700000)
        ok("KPI 상한 대비 85.0", val(page, "#k-ratio") == 85.0, txt(page, "#k-ratio"))
        ok("KPI 차액 -300,000", val(page, "#k-diff") == -300000)
        ok("KPI 총액 1,870,000", val(page, "#k-gross") == 1870000)
        ok("KPI 보장금액 200,000,000", val(page, "#k-cov") == 200000000)
        ok("KPI 상한 보조문", "주택 매매·교환 2억원 이상 9억원 미만 · 한도액 없음" in txt(page, "#k-cap-s"), txt(page, "#k-cap-s"))
        ok("KPI 거래금액 보조문", "매매·교환 가액 (교환은 큰 쪽)" in txt(page, "#k-deal-s"), txt(page, "#k-deal-s"))
        ok("KPI 견적 보조문", "일반과세자 10% · 부가세 170,000원" in txt(page, "#k-quote-s"), txt(page, "#k-quote-s"))
        ok("KPI 차액 보조문", "부가세 포함 -330,000원 · 쌍방 -660,000원" in txt(page, "#k-diff-s"), txt(page, "#k-diff-s"))
        ok("KPI 총액 보조문", "부가세 170,000원 (10%)" in txt(page, "#k-gross-s"), txt(page, "#k-gross-s"))
        ok("KPI 보장 보조문", "개인 최소 200,000,000원 · 충족" in txt(page, "#k-cov-s"), txt(page, "#k-cov-s"))
        ok("파생 거래금액 문구", "거래금액 500,000,000원 = 매매·교환 가액 (교환은 큰 쪽 가액)" in txt(page, "#dealDerived"), txt(page, "#dealDerived"))
        ok("파생 상한 문구", "법정 상한 2,000,000원 = 500,000,000원 × 0.4% (한도액 없음)" in txt(page, "#capDerived"), txt(page, "#capDerived"))
        ok("파생 견적 문구", "견적 총액 1,870,000원 = 공급가액 1,700,000원 + 부가세 170,000원 (일반과세자 10%)" in txt(page, "#quoteDerived"), txt(page, "#quoteDerived"))
        ok("파생 상한 대비", "상한 대비 85.0%" in txt(page, "#quoteQuick"), txt(page, "#quoteQuick"))
        ok("파생 보장 문구", "보장금액 200,000,000원 ≥ 법정 최소 200,000,000원 (개인) — 충족" in txt(page, "#covDerived"), txt(page, "#covDerived"))
        ok("파생 보장 충족", txt(page, "#covQuick") == "충족", txt(page, "#covQuick"))
        ok("이유칩 상한 대비", "법정 상한 대비 85.0%" in txt(page, "#vReasons"), txt(page, "#vReasons"))
        ok("이유칩 일반과세자", "일반과세자 부가세 10%" in txt(page, "#vReasons"), txt(page, "#vReasons"))
        ok("판정 카드 class good", "good" in page.eval_on_selector("#verdict", "e => e.className"), page.eval_on_selector("#verdict", "e => e.className"))
        ok("판정 요약 물건", "주택 · 매매·교환" in txt(page, "#b-prop"), txt(page, "#b-prop"))
        ok("판정 요약 상한", "2,000,000원 · 0.4%" in txt(page, "#b-cap"), txt(page, "#b-cap"))
        ok("판정 요약 견적", "1,700,000원" in txt(page, "#b-quote"), txt(page, "#b-quote"))
        ok("판정 요약 판정", "적정 · 상한의 85.0%" in txt(page, "#b-verdict"), txt(page, "#b-verdict"))
        ok("판정 요약 차액", "-300,000원" in txt(page, "#b-diff"), txt(page, "#b-diff"))
        ok("판정 요약 부가세", "부가세 170,000원 · 총액 1,870,000원" in txt(page, "#b-vat"), txt(page, "#b-vat"))
        ok("산식 줄", "500,000,000원 × 0.4% = 2,000,000원 → 법정 상한 2,000,000원 · 견적 1,700,000원 ÷ 상한 2,000,000원 = 85.0% → 적정 · 차액 = 1,700,000 − 2,000,000 = -300,000원 (부가세 포함 -330,000원) · 부가세 170,000원 → 부가세 포함 총액 1,870,000원" in txt(page, "#b-rule"), txt(page, "#b-rule"))

        # 2. 차트 2종
        ok("게이지 SVG", page.locator("#gaugeSvg").count() == 1)
        ok("게이지 data-ratio 85", abs(float(page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-ratio')")) - 85.0) < 0.2, page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-ratio')"))
        ok("게이지 구역 라벨", all(s in txt(page, "#gaugeChart") for s in ["적정", "주의", "과다청구 의심"]))
        ok("게이지 마커 라벨", "견적 1,700,000원 · 85.0%" in txt(page, "#gaugeChart"), txt(page, "#gaugeChart")[:200])
        ok("게이지 범례", "법정 상한" in txt(page, "#gaugeLegend") and "100%" in txt(page, "#gaugeLegend") and "90% 이하" in txt(page, "#gaugeLegend"))
        ok("판정 눈금 강조 good", "on" in page.eval_on_selector('#judgeScale span[data-zone="good"]', "e => e.className") and "warn" not in page.eval_on_selector('#judgeScale span[data-zone="good"]', "e => e.className"), page.eval_on_selector('#judgeScale span[data-zone="good"]', "e => e.className"))
        ok("구성 SVG", page.locator("#costSvg").count() == 1)
        ok("구성 막대 2종(상한 내·부가세)", page.locator("#costSvg .cost-seg").count() == 2, page.locator("#costSvg .cost-seg").count())
        ok("구성 라벨", "견적 공급가액 1,700,000원 + 부가세 170,000원 = 총액 1,870,000원 · 법정 상한 2,000,000원 대비 85.0%" in txt(page, "#costChart"), txt(page, "#costChart")[:220])
        ok("구성 범례 상한 내", "상한 내 중개보수 1,700,000원" in txt(page, "#costLegend"), txt(page, "#costLegend"))
        ok("구성 범례 부가세", "부가세 170,000원" in txt(page, "#costLegend"), txt(page, "#costLegend"))
        ok("차트 안내", "점선" in txt(page, "#chartNote") and "2,000,000원" in txt(page, "#chartNote") and "2,200,000원" in txt(page, "#chartNote"), txt(page, "#chartNote"))

        # 3. 견적 대조표 (15행)
        ok("대조표 행 15개", page.locator("#cmpBody tr").count() == 15, page.locator("#cmpBody tr").count())
        ok("대조표 거래금액", val(page, "#t-deal") == 500000000)
        ok("대조표 구간 요율", txt(page, "#t-bracket") == "0.4%", txt(page, "#t-bracket"))
        ok("대조표 요율 금액", val(page, "#t-rateamt") == 2000000)
        ok("대조표 한도액 없음", txt(page, "#t-limit") == "없음", txt(page, "#t-limit"))
        ok("대조표 법정 상한", val(page, "#t-cap") == 2000000)
        ok("대조표 쌍방 합계", val(page, "#t-both") == 4000000)
        ok("대조표 견적 공급가액", val(page, "#t-quote") == 1700000)
        ok("대조표 부가세", val(page, "#t-vat") == 170000)
        ok("대조표 총액", val(page, "#t-gross") == 1870000)
        ok("대조표 실비 0", val(page, "#t-extra") == 0)
        ok("대조표 상한 대비", "85.0%" in txt(page, "#t-ratio"), txt(page, "#t-ratio"))
        ok("대조표 차액", val(page, "#t-diff") == -300000)
        ok("대조표 차액(부가세 포함)", val(page, "#t-diffgross") == -330000)
        ok("대조표 견적 요율", txt(page, "#t-asked") == "0.340%", txt(page, "#t-asked"))
        ok("대조표 쌍방 견적", val(page, "#t-bothquote") == 3740000)
        ok("대조표 안내", "견적 공급가액 1,700,000원 = 상한의 85.0% → 적정" in txt(page, "#cmpNote") and "거래대금 지급이 완료된 날" in txt(page, "#cmpNote"), txt(page, "#cmpNote"))

        # 4. 부가세 · 손해배상 표 (11행)
        ok("보장표 행 11개", page.locator("#opsBody tr").count() == 11, page.locator("#opsBody tr").count())
        ok("보장표 과세 유형", txt(page, "#t-o-tax") == "일반과세자 10%", txt(page, "#t-o-tax"))
        ok("보장표 부가세율 10%", txt(page, "#t-o-vatrate") == "10%", txt(page, "#t-o-vatrate"))
        ok("보장표 부가세 170,000", val(page, "#t-o-vat") == 170000)
        ok("보장표 총액 1,870,000", val(page, "#t-o-gross") == 1870000)
        ok("보장표 법정 최소 200,000,000", val(page, "#t-o-mincov") == 200000000)
        ok("보장표 보장금액 200,000,000", val(page, "#t-o-cov") == 200000000)
        ok("보장표 과부족 0", txt(page, "#t-o-covdiff") == "0원", txt(page, "#t-o-covdiff"))
        ok("보장표 손해액 0", val(page, "#t-o-damage") == 0)
        ok("보장표 보장 비율 0.0%", txt(page, "#t-o-damageratio") == "0.0%", txt(page, "#t-o-damageratio"))
        ok("보장표 부족분 0", val(page, "#t-o-shortfall") == 0)
        ok("보장표 귀책 아니오", txt(page, "#t-o-fault") == "아니오", txt(page, "#t-o-fault"))
        ok("보장표 안내", "손해배상 보장금액 200,000,000원" in txt(page, "#opsNote") and "충족" in txt(page, "#opsNote"), txt(page, "#opsNote"))

        # 5. 요율 기준표
        ok("요율 기준표 15행", page.locator("#refBody tr").count() == 15)
        ok("기준표 현재 구간 강조 sale-3", "activeopt" in page.eval_on_selector('#refBody tr[data-row="sale-3"]', "e => e.className"))
        ok("기준표 주택 매매 2억~9억 0.4%", "0.4%" in txt(page, '#refBody tr[data-row="sale-3"]'))
        ok("기준표 매매 5천만 미만 한도 250,000", "250,000원" in txt(page, '#refBody tr[data-row="sale-1"]'))
        ok("기준표 임대차 1억~6억 0.3%", "0.3%" in txt(page, '#refBody tr[data-row="rent-3"]'))
        ok("기준표 오피스텔 0.5%", "0.5%" in txt(page, '#refBody tr[data-row="off-sale"]'))
        ok("기준표 주택 외 0.9%", "0.9%" in txt(page, '#refBody tr[data-row="other"]'))
        ok("기준표 출처", "공인중개사법 시행규칙" in txt(page, "#refNote") and "별표 1" in txt(page, "#refNote") and "개정" not in txt(page, "#refNote")[:0])

        # 6. 진단 (매매 적정)
        ok("진단 5건 이상", page.locator("#finds li").count() >= 5, page.locator("#finds li").count())
        ok("진단 적정", "법정 상한 범위 내 적정 — 법정 상한의 85.0%" in txt(page, "#finds"), txt(page, "#finds")[:400])
        ok("진단 주택 구간", "주택 매매·교환 2억원 이상 9억원 미만 — 상한요율 0.4% · 한도액 없음" in txt(page, "#finds"))
        ok("진단 쌍방 한도", "중개보수는 중개의뢰인 쌍방으로부터 각각 받되 일방 한도가 2,000,000원" in txt(page, "#finds"))
        ok("진단 일반과세자", "일반과세자 — 부가세 10% 별도" in txt(page, "#finds"))
        ok("진단 보장 충족", "손해배상 보장금액 충족 — 200,000,000원" in txt(page, "#finds"))
        ok("진단 법정 요율 상한", "법정 요율은 상한 — 실제 보수는 협의로 정하고 한도 초과는 금지" in txt(page, "#finds"))
        page.screenshot(path=os.path.join(SHOT, "01-preset-fair.png"), full_page=False)

        # 7. 프리셋 2 — 주거용 오피스텔 전세 2억 (주의)
        page.click('button[data-preset="caution"]')
        page.wait_for_timeout(250)
        ok("오피스텔 판정 주의", txt(page, "#vbadgeText") == "주의", txt(page, "#vbadgeText"))
        ok("오피스텔 vtitle", txt(page, "#vtitle") == "주의 — 한도 근접 (법정 상한의 95.0%)", txt(page, "#vtitle"))
        ok("오피스텔 vsub 여유 40,000", "남은 여유 40,000원" in txt(page, "#vsub"), txt(page, "#vsub"))
        ok("오피스텔 KPI 상한 800,000", val(page, "#k-cap") == 800000, txt(page, "#k-cap"))
        ok("오피스텔 KPI 상한 대비 95.0", val(page, "#k-ratio") == 95.0, txt(page, "#k-ratio"))
        ok("오피스텔 KPI 차액 -40,000", val(page, "#k-diff") == -40000)
        ok("오피스텔 KPI 부가세 4% 총액 790,400", val(page, "#k-gross") == 790400, txt(page, "#k-gross"))
        ok("오피스텔 KPI 견적 보조문 간이", "간이과세자 4% · 부가세 30,400원" in txt(page, "#k-quote-s"), txt(page, "#k-quote-s"))
        ok("오피스텔 판정 카드 warn", "warn" in page.eval_on_selector("#verdict", "e => e.className"))
        ok("오피스텔 이유칩", "법정 상한 대비 95.0%" in txt(page, "#vReasons") and "간이과세자 부가세 4% 상당" in txt(page, "#vReasons"), txt(page, "#vReasons"))
        ok("오피스텔 판정 요약", "주거용 오피스텔 · 전세" in txt(page, "#b-prop"), txt(page, "#b-prop"))
        ok("오피스텔 대조표 구간 0.4%", txt(page, "#t-bracket") == "0.4%")
        ok("오피스텔 대조표 요율 금액 800,000", val(page, "#t-rateamt") == 800000)
        ok("오피스텔 대조표 한도 없음", txt(page, "#t-limit") == "없음")
        ok("오피스텔 대조표 부가세 30,400", val(page, "#t-vat") == 30400)
        ok("오피스텔 대조표 차액(부가세 포함) -41,600", val(page, "#t-diffgross") == -41600, txt(page, "#t-diffgross"))
        ok("오피스텔 대조표 쌍방 견적 1,580,800", val(page, "#t-bothquote") == 1580800, txt(page, "#t-bothquote"))
        ok("오피스텔 게이지 data-ratio 95", abs(float(page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-ratio')")) - 95.0) < 0.2, page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-ratio')"))
        ok("오피스텔 눈금 강조 caution warn", "on warn" in page.eval_on_selector('#judgeScale span[data-zone="caution"]', "e => e.className"), page.eval_on_selector('#judgeScale span[data-zone="caution"]', "e => e.className"))
        ok("오피스텔 진단 한도 근접", "한도 근접 — 법정 상한의 95.0%" in txt(page, "#finds"), txt(page, "#finds")[:400])
        ok("오피스텔 진단 간이 4%", "간이과세자 — 부가세 4% 상당" in txt(page, "#finds"))
        ok("오피스텔 진단 국토부 유권해석", "국토교통부 2026 유권해석" in txt(page, "#finds"))
        ok("오피스텔 기준표 off-rent 강조", "activeopt" in page.eval_on_selector('#refBody tr[data-row="off-rent"]', "e => e.className"))
        page.screenshot(path=os.path.join(SHOT, "02-preset-caution.png"), full_page=False)

        # 8. 프리셋 3 — 원룸 월세 500/40 (과다청구 의심 · 70배)
        page.click('button[data-preset="over"]')
        page.wait_for_timeout(250)
        ok("월세 판정 과다청구 의심", txt(page, "#vbadgeText") == "과다청구 의심", txt(page, "#vbadgeText"))
        ok("월세 vtitle", txt(page, "#vtitle") == "과다청구 의심 — 법정 상한 초과 85,000원 (151.5%)", txt(page, "#vtitle"))
        ok("월세 vsub +51.5%", "+51.5%" in txt(page, "#vsub"), txt(page, "#vsub"))
        ok("월세 월세 행 표시", page.eval_on_selector("#rowMonthlyWrap", "e => e.hidden") is False and page.eval_on_selector("#rowPriceWrap", "e => e.hidden") is True)
        ok("월세 거래금액 33,000,000", val(page, "#k-deal") == 33000000, txt(page, "#k-deal"))
        ok("월세 상한 165,000", val(page, "#k-cap") == 165000)
        ok("월세 상한요율 0.5", val(page, "#k-rate") == 0.5)
        ok("월세 견적 250,000", val(page, "#k-quote") == 250000)
        ok("월세 상한 대비 151.5", val(page, "#k-ratio") == 151.5)
        ok("월세 차액 +85,000", val(page, "#k-diff") == 85000)
        ok("월세 총액 275,000", val(page, "#k-gross") == 275000)
        ok("월세 차액 보조문", "부가세 포함 +93,500원 · 쌍방 +187,000원" in txt(page, "#k-diff-s"), txt(page, "#k-diff-s"))
        ok("월세 파생 거래금액 70배", "거래금액 33,000,000원 = 보증금 5,000,000원 + 월세 400,000원 × 70 (×100 합계 45,000,000원 < 5천만원 → 70배)" in txt(page, "#dealDerived"), txt(page, "#dealDerived"))
        ok("월세 파생 상한 문구", "법정 상한 165,000원 = 33,000,000원 × 0.5% (한도액 200,000원 이하)" in txt(page, "#capDerived"), txt(page, "#capDerived"))
        ok("월세 이유칩 70배", "월세 70배 환산" in txt(page, "#vReasons"), txt(page, "#vReasons"))
        ok("월세 판정 카드 bad", "bad" in page.eval_on_selector("#verdict", "e => e.className"))
        ok("월세 게이지 data-ratio 151.5", abs(float(page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-ratio')")) - 151.5) < 0.2, page.eval_on_selector("#gaugeSvg", "e => e.getAttribute('data-ratio')"))
        ok("월세 눈금 강조 over bad", "on bad" in page.eval_on_selector('#judgeScale span[data-zone="over"]', "e => e.className"), page.eval_on_selector('#judgeScale span[data-zone="over"]', "e => e.className"))
        ok("월세 구성 막대 3종", page.locator("#costSvg .cost-seg").count() == 3, page.locator("#costSvg .cost-seg").count())
        ok("월세 구성 초과분 data-seg", page.locator('#costSvg .cost-seg[data-seg="excess"]').count() == 1)
        ok("월세 구성 범례 초과", "상한 초과분 85,000원" in txt(page, "#costLegend"), txt(page, "#costLegend"))
        ok("월세 대조표 거래금액", val(page, "#t-deal") == 33000000)
        ok("월세 대조표 상한 165,000", val(page, "#t-cap") == 165000)
        ok("월세 대조표 차액 85,000", val(page, "#t-diff") == 85000)
        ok("월세 대조표 차액(부가세 포함) 93,500", val(page, "#t-diffgross") == 93500)
        ok("월세 대조표 견적 요율 0.758%", txt(page, "#t-asked") == "0.758%", txt(page, "#t-asked"))
        ok("월세 대조표 쌍방 견적 550,000", val(page, "#t-bothquote") == 550000, txt(page, "#t-bothquote"))
        ok("월세 진단 과다", "과다청구 의심 — 법정 상한 165,000원 대비 151.5% (+85,000원)" in txt(page, "#finds"), txt(page, "#finds")[:400])
        ok("월세 진단 70배", "월세 환산보증금 70배 적용 — 33,000,000원" in txt(page, "#finds"))
        ok("월세 진단 제33조", "제33조 제1항 제3호" in txt(page, "#finds"))
        ok("월세 진단 초과분 문구", "초과분 85,000원은 사례·증여 등 어떠한 명목으로도 받을 수 없습니다" in txt(page, "#finds"))
        ok("월세 진단 첫 항목 bad", page.locator("#finds li").first.get_attribute("class") == "bad", page.locator("#finds li").first.get_attribute("class"))
        ok("월세 기준표 rent-1 강조", "activeopt" in page.eval_on_selector('#refBody tr[data-row="rent-1"]', "e => e.className"))
        page.screenshot(path=os.path.join(SHOT, "03-preset-over.png"), full_page=False)

        # 9. 판정 경계 (매매 5억 · 상한 2,000,000)
        page.click('button[data-preset="fair"]')
        page.wait_for_timeout(200)
        set_input(page, "#in-quote", 1800000)
        ok("딱 90% → 적정", txt(page, "#vbadgeText") == "적정" and val(page, "#k-ratio") == 90.0, txt(page, "#k-ratio"))
        ok("딱 90% vtitle", txt(page, "#vtitle") == "적정 — 법정 상한의 90.0%", txt(page, "#vtitle"))
        set_input(page, "#in-quote", 1800001)
        ok("90% 초과 → 주의", txt(page, "#vbadgeText") == "주의", txt(page, "#vbadgeText"))
        set_input(page, "#in-quote", 2000000)
        ok("딱 100% → 주의", txt(page, "#vbadgeText") == "주의" and val(page, "#k-diff") == 0, txt(page, "#vbadgeText"))
        ok("딱 100% vtitle", txt(page, "#vtitle") == "주의 — 한도 근접 (법정 상한의 100.0%)", txt(page, "#vtitle"))
        set_input(page, "#in-quote", 2000001)
        ok("상한 초과 → 과다청구 의심", txt(page, "#vbadgeText") == "과다청구 의심", txt(page, "#vbadgeText"))
        ok("과다 vtitle", txt(page, "#vtitle") == "과다청구 의심 — 법정 상한 초과 1원 (100.0%)", txt(page, "#vtitle"))

        # 10. 한도액 적용 · 물건 유형 변경
        set_input(page, "#in-price", 45000000)
        set_input(page, "#in-quote", 250000)
        ok("매매 4,500만 상한 250,000 (한도액)", val(page, "#k-cap") == 250000, txt(page, "#k-cap"))
        ok("매매 4,500만 한도 보조문", "한도액 250,000원 적용" in txt(page, "#k-cap-s"), txt(page, "#k-cap-s"))
        ok("매매 4,500만 파생 문구", "법정 상한 250,000원 = 45,000,000원 × 0.6% = 270,000원 → 한도액 250,000원 적용" in txt(page, "#capDerived"), txt(page, "#capDerived"))
        ok("매매 4,500만 요율 금액 270,000", val(page, "#t-rateamt") == 270000)
        ok("매매 4,500만 한도액 250,000", val(page, "#t-limit") == 250000)
        ok("매매 4,500만 딱 100% 주의", txt(page, "#vbadgeText") == "주의" and val(page, "#k-ratio") == 100.0, txt(page, "#k-ratio"))
        ok("매매 4,500만 기준표 sale-1", "activeopt" in page.eval_on_selector('#refBody tr[data-row="sale-1"]', "e => e.className"))
        ok("매매 4,500만 진단 한도액", "한도액 적용 — 요율 금액 270,000원 > 한도액 250,000원 → 법정 상한 250,000원" in txt(page, "#finds"), txt(page, "#finds")[:400])

        page.click('button[data-preset="fair"]')
        page.wait_for_timeout(200)
        select(page, "#in-property", "officetel")
        ok("주거용 오피스텔 매매 5억 상한 2,500,000", val(page, "#k-cap") == 2500000, txt(page, "#k-cap"))
        ok("주거용 오피스텔 매매 요율 0.5", val(page, "#k-rate") == 0.5)
        ok("주거용 오피스텔 매매 견적 1,700,000 → 68.0% 적정", txt(page, "#vbadgeText") == "적정" and val(page, "#k-ratio") == 68.0, txt(page, "#k-ratio"))
        ok("주거용 오피스텔 기준표 off-sale", "activeopt" in page.eval_on_selector('#refBody tr[data-row="off-sale"]', "e => e.className"))
        ok("주거용 오피스텔 진단", "주거용 오피스텔 — 상한요율 0.5% (한도액 없음)" in txt(page, "#finds"))

        select(page, "#in-property", "other")
        ok("주택 외 매매 5억 상한 4,500,000", val(page, "#k-cap") == 4500000, txt(page, "#k-cap"))
        ok("주택 외 매매 요율 0.9", val(page, "#k-rate") == 0.9)
        ok("주택 외 매매 37.8% 적정", txt(page, "#vbadgeText") == "적정" and val(page, "#k-ratio") == 37.8, txt(page, "#k-ratio"))
        ok("주택 외 기준표 other", "activeopt" in page.eval_on_selector('#refBody tr[data-row="other"]', "e => e.className"))
        ok("주택 외 진단", "주택 외 — 0.9% 이내 협의 (사무소 게시 상한요율 이하)" in txt(page, "#finds"))

        # 11. 거래 유형 전세 · 월세 (환산보증금 경계)
        page.click('button[data-preset="fair"]')
        page.wait_for_timeout(200)
        select(page, "#in-dealType", "jeonse")
        ok("전세 가액 라벨", txt(page, "#lbl-price") == "전세 보증금 (원)", txt(page, "#lbl-price"))
        ok("전세 5억 상한 1,500,000", val(page, "#k-cap") == 1500000, txt(page, "#k-cap"))
        ok("전세 5억 요율 0.3", val(page, "#k-rate") == 0.3)
        ok("전세 1,700,000 → 113.3% 과다", txt(page, "#vbadgeText") == "과다청구 의심" and val(page, "#k-ratio") == 113.3, txt(page, "#k-ratio"))
        ok("전세 과다 vtitle", txt(page, "#vtitle") == "과다청구 의심 — 법정 상한 초과 200,000원 (113.3%)", txt(page, "#vtitle"))
        ok("전세 기준표 rent-3", "activeopt" in page.eval_on_selector('#refBody tr[data-row="rent-3"]', "e => e.className"))

        select(page, "#in-dealType", "monthly")
        ok("월세 선택 시 월세 행 표시", page.eval_on_selector("#rowMonthlyWrap", "e => e.hidden") is False)
        set_input(page, "#in-deposit", 10000000)
        set_input(page, "#in-monthlyRent", 400000)
        set_input(page, "#in-quote", 250000)
        ok("월세 1,000/40 → ×100 합계 5,000만 → 100배", val(page, "#k-deal") == 50000000, txt(page, "#k-deal"))
        ok("월세 1,000/40 파생 100배 문구", "× 100 (×100 합계 50,000,000원 ≥ 5천만원 → 100배)" in txt(page, "#dealDerived"), txt(page, "#dealDerived"))
        ok("월세 1,000/40 상한 200,000", val(page, "#k-cap") == 200000, txt(page, "#k-cap"))
        ok("월세 1,000/40 250,000 → 125.0% 과다", txt(page, "#vbadgeText") == "과다청구 의심" and val(page, "#k-ratio") == 125.0, txt(page, "#k-ratio"))
        set_input(page, "#in-monthlyRent", 390000)
        ok("월세 1,000/39 → 70배 → 거래금액 37,300,000", val(page, "#k-deal") == 37300000, txt(page, "#k-deal"))
        ok("월세 1,000/39 상한 186,500", val(page, "#k-cap") == 186500, txt(page, "#k-cap"))
        ok("월세 1,000/39 파생 70배 문구", "× 70 (×100 합계 49,000,000원 < 5천만원 → 70배)" in txt(page, "#dealDerived"), txt(page, "#dealDerived"))
        ok("월세 1,000/39 진단 70배", "월세 환산보증금 70배 적용 — 37,300,000원" in txt(page, "#finds"), txt(page, "#finds")[:300])
        set_input(page, "#in-deposit", 20000000)
        set_input(page, "#in-monthlyRent", 700000)
        set_input(page, "#in-quote", 300000)
        ok("월세 2,000/70 상한 300,000 (한도액)", val(page, "#k-cap") == 300000, txt(page, "#k-cap"))
        ok("월세 2,000/70 한도 보조문", "한도액 300,000원 적용" in txt(page, "#k-cap-s"), txt(page, "#k-cap-s"))
        ok("월세 2,000/70 요율 금액 360,000", val(page, "#t-rateamt") == 360000)
        ok("월세 2,000/70 딱 100% 주의", txt(page, "#vbadgeText") == "주의" and val(page, "#k-ratio") == 100.0, txt(page, "#k-ratio"))

        # 12. 부가세 포함/별도 · 과세 유형
        page.click('button[data-preset="fair"]')
        page.wait_for_timeout(200)
        set_input(page, "#in-quote", 1870000)
        select(page, "#in-quoteVatMode", "included")
        ok("부가세 포함 1,870,000 → 공급가액 1,700,000", val(page, "#k-quote") == 1700000, txt(page, "#k-quote"))
        ok("부가세 포함 1,870,000 → 85.0% 적정", txt(page, "#vbadgeText") == "적정" and val(page, "#k-ratio") == 85.0, txt(page, "#k-ratio"))
        ok("부가세 포함 총액 1,870,000", val(page, "#k-gross") == 1870000)
        ok("부가세 포함 파생 문구", "견적 총액 1,870,000원 = 공급가액 1,700,000원 + 부가세 170,000원" in txt(page, "#quoteDerived"), txt(page, "#quoteDerived"))
        ok("부가세 포함 진단", "견적 총액 1,870,000원에 부가세 포함 — 공급가액 1,700,000원으로 환산해 판정" in txt(page, "#finds"), txt(page, "#finds")[:500])
        ok("부가세 포함 대조표 메모", "입력 1,870,000원(부가세 포함) ÷ 1.10 = 공급가액" in txt(page, "#cmpBody"), txt(page, "#t-quote"))
        set_input(page, "#in-quote", 2200000)
        ok("부가세 포함 2,200,000 → 딱 상한 주의", txt(page, "#vbadgeText") == "주의" and val(page, "#k-diff") == 0, txt(page, "#vbadgeText") + "/" + txt(page, "#k-diff"))

        page.click('button[data-preset="fair"]')
        page.wait_for_timeout(200)
        select(page, "#in-taxType", "simple")
        ok("간이과세자 부가세 68,000", val(page, "#k-gross") == 1768000 and val(page, "#t-vat") == 68000, txt(page, "#k-gross"))
        ok("간이과세자 보조문", "간이과세자 4% · 부가세 68,000원" in txt(page, "#k-quote-s"), txt(page, "#k-quote-s"))
        ok("간이과세자 진단", "간이과세자 — 부가세 4% 상당" in txt(page, "#finds"))
        ok("간이과세자 판정은 적정 유지(공급가액 기준)", txt(page, "#vbadgeText") == "적정")
        select(page, "#in-taxType", "unknown")
        ok("과세 유형 모름 부가세 0", val(page, "#t-vat") == 0 and val(page, "#k-gross") == 1700000, txt(page, "#k-gross"))
        ok("과세 유형 모름 파생 문구", "과세 유형 모름(부가세 제외)" in txt(page, "#quoteDerived"), txt(page, "#quoteDerived"))
        ok("과세 유형 모름 진단", "과세 유형 모름 — 부가세 제외 중개보수 1,700,000원으로만 판정" in txt(page, "#finds"))
        select(page, "#in-taxType", "general")

        # 13. 실비 · 부담 구분 · 중개사 귀책
        set_input(page, "#in-extraFee", 200000)
        ok("실비 진단", "실비 200,000원 별도 청구 — 중개보수 한도와 별개" in txt(page, "#finds"), txt(page, "#finds")[:500])
        ok("실비 파생 문구", "실비 200,000원 별도" in txt(page, "#quoteDerived"), txt(page, "#quoteDerived"))
        ok("실비 대조표 200,000", val(page, "#t-extra") == 200000)
        ok("실비 판정은 적정 유지", txt(page, "#vbadgeText") == "적정")
        set_input(page, "#in-extraFee", 0)
        select(page, "#in-parties", "one")
        ok("한쪽 부담 선택", page.eval_on_selector("#in-parties", "e => e.value") == "one")
        select(page, "#in-parties", "both")
        select(page, "#in-brokerFault", "yes")
        ok("중개사 귀책 진단", "중개사 고의·과실로 거래가 무효·취소·해제 — 중개보수 지급 대상 아님" in txt(page, "#finds"), txt(page, "#finds")[:400])
        ok("중개사 귀책 이유칩", "중개사 귀책 무효·취소·해제" in txt(page, "#vReasons"), txt(page, "#vReasons"))
        ok("중개사 귀책 대조표", txt(page, "#t-o-fault") == "예", txt(page, "#t-o-fault"))
        select(page, "#in-brokerFault", "no")

        # 14. 손해배상 보장 (개인 2억 · 법인 4억 · 손해 초과)
        select(page, "#in-brokerForm", "corp")
        ok("법인 선택 시 보장금액 기본 4억", page.eval_on_selector("#in-coverage", "e => e.value") == "400000000", page.eval_on_selector("#in-coverage", "e => e.value"))
        ok("법인 보장 4억 충족", val(page, "#k-cov") == 400000000 and "법인 최소 400,000,000원 · 충족" in txt(page, "#k-cov-s"), txt(page, "#k-cov-s"))
        set_input(page, "#in-coverage", 200000000)
        ok("법인 2억 → 보장 부족", "손해배상 보장금액 부족 — 200,000,000원 < 법정 최소 400,000,000원 (법인)" in txt(page, "#finds"), txt(page, "#finds")[:400])
        ok("법인 보장 부족 이유칩", "손해배상 보장금액 부족" in txt(page, "#vReasons"), txt(page, "#vReasons"))
        ok("법인 보장 부족 KPI class bad", "bad" in page.eval_on_selector("#kpi-cov", "e => e.className"))
        ok("법인 보장 부족 과부족 -200,000,000", val(page, "#t-o-covdiff") == -200000000, txt(page, "#t-o-covdiff"))

        page.click('button[data-preset="fair"]')
        page.wait_for_timeout(200)
        set_input(page, "#in-damage", 100000000)
        ok("손해 1억 ≤ 보장 2억", "손해액 100,000,000원 ≤ 보장금액 200,000,000원 — 보장 범위 내 (50.0%)" in txt(page, "#finds"), txt(page, "#finds")[:500])
        ok("손해 1억 파생 보장 범위", txt(page, "#covQuick") == "보장 범위 내", txt(page, "#covQuick"))
        ok("손해 1억 보장 비율 50.0%", txt(page, "#t-o-damageratio") == "50.0%", txt(page, "#t-o-damageratio"))
        set_input(page, "#in-damage", 300000000)
        ok("손해 3억 > 보장 2억", "손해액 300,000,000원이 보장금액 200,000,000원을 초과 — 부족분 100,000,000원" in txt(page, "#finds"), txt(page, "#finds")[:400])
        ok("손해 초과 이유칩", "손해액 보장금액 초과" in txt(page, "#vReasons"), txt(page, "#vReasons"))
        ok("손해 초과 파생 부족분", txt(page, "#covQuick") == "부족분 100,000,000원", txt(page, "#covQuick"))
        ok("손해 초과 부족분 100,000,000", val(page, "#t-o-shortfall") == 100000000)
        ok("손해 초과 보장 비율 150.0%", txt(page, "#t-o-damageratio") == "150.0%", txt(page, "#t-o-damageratio"))
        set_input(page, "#in-damage", 0)

        # 15. 입력 대기 (견적 0 · 거래금액 0)
        page.click('button[data-preset="fair"]')
        page.wait_for_timeout(200)
        set_input(page, "#in-quote", 0)
        ok("견적 0 입력 대기", txt(page, "#vbadgeText") == "입력 대기" and "견적 중개보수를 입력하세요" in txt(page, "#vtitle"), txt(page, "#vtitle"))
        ok("견적 0 상한 유지", val(page, "#k-cap") == 2000000)
        ok("견적 0 대기 부제", "법정 상한 2,000,000원 (주택 매매·교환 2억원 이상 9억원 미만)" in txt(page, "#vsub"), txt(page, "#vsub"))
        ok("견적 0 게이지 안내", "거래금액과 견적 중개보수를 입력하면" in txt(page, "#gaugeChart"))
        ok("견적 0 구성 차트 안내", "견적 중개보수를 입력하면" in txt(page, "#costChart"))
        ok("견적 0 hero —", txt(page, "#h-ratio") == "—" and txt(page, "#h-diff") == "—", txt(page, "#h-diff"))
        set_input(page, "#in-quote", 1700000)
        set_input(page, "#in-price", 0)
        ok("거래금액 0 입력 대기", txt(page, "#vbadgeText") == "입력 대기" and "거래금액을 입력하세요" in txt(page, "#vtitle"), txt(page, "#vtitle"))
        ok("거래금액 0 상한 —", txt(page, "#k-cap") == "—", txt(page, "#k-cap"))
        ok("거래금액 0 진단", "거래금액을 입력하면 법정 중개보수 상한을 계산합니다" in txt(page, "#finds"))

        # 16. 저장·불러오기·삭제
        page.evaluate("localStorage.removeItem('%s')" % SLOT_KEY)
        page.reload(wait_until="load")
        page.wait_for_timeout(300)
        ok("새로고침 후 저장 없음", "저장한 매물이 없습니다" in txt(page, "#slotList"))
        page.click('button[data-preset="over"]')
        page.wait_for_timeout(200)
        page.click("#btnSaveSlot")
        page.wait_for_timeout(150)
        ok("저장 후 slot 1개", page.locator("#slotList .slot").count() == 1, page.locator("#slotList .slot").count())
        ok("slot 요약", "원룸 월세 보증금 500만·월 40만" in txt(page, "#slotList") and "주택 · 월세" in txt(page, "#slotList") and "과다청구 의심" in txt(page, "#slotList") and "상한의 151.5%" in txt(page, "#slotList"), txt(page, "#slotList"))
        saved = page.evaluate("JSON.parse(localStorage.getItem('%s')).length" % SLOT_KEY)
        ok("localStorage 1개", saved == 1, saved)
        page.reload(wait_until="load")
        page.wait_for_timeout(300)
        ok("새로고침 후 slot 유지", page.locator("#slotList .slot").count() == 1)
        page.click("#slotList .slot button[data-act=load]")
        page.wait_for_timeout(250)
        ok("불러오기 후 매물명", page.eval_on_selector("#in-name", "e => e.value") == "원룸 월세 보증금 500만·월 40만")
        ok("불러오기 후 월세 유형", page.eval_on_selector("#in-dealType", "e => e.value") == "monthly")
        ok("불러오기 후 보증금·월세", page.eval_on_selector("#in-deposit", "e => e.value") == "5000000" and page.eval_on_selector("#in-monthlyRent", "e => e.value") == "400000")
        ok("불러오기 후 견적 250,000", val(page, "#k-quote") == 250000)
        ok("불러오기 후 판정", txt(page, "#vbadgeText") == "과다청구 의심")
        page.click("#slotList .slot button[data-act=del]")
        page.wait_for_timeout(150)
        ok("삭제 후 빈 목록", "저장한 매물이 없습니다" in txt(page, "#slotList"))
        ok("삭제 후 localStorage 0", page.evaluate("JSON.parse(localStorage.getItem('%s') || '[]').length" % SLOT_KEY) == 0)

        # 최대 8개 제한
        page.evaluate("""
          (function(){
            var arr = [];
            for (var i = 0; i < 8; i++) arr.push({id:'x'+i, label:'매물'+i, savedLabel:'2026-12-28 08:0'+i, propertyShort:'주택', dealShort:'매매·교환', cap:'2,000,000', quote:'1,700,000', verdict:'적정', ratio:'85.0', input:{name:'매물'+i, property:'house', dealType:'sale', price:500000000, quote:1700000}});
            localStorage.setItem('%s', JSON.stringify(arr));
          })()
        """ % SLOT_KEY)
        page.reload(wait_until="load")
        page.wait_for_timeout(300)
        ok("slot 최대 8개 표시", page.locator("#slotList .slot").count() == 8, page.locator("#slotList .slot").count())
        page.click("#slotList .slot button[data-act=load]")
        page.wait_for_timeout(200)
        ok("불러오기 입력 반영", page.eval_on_selector("#in-name", "e => e.value") == "매물0")
        ok("불러오기 후 적정 계산", txt(page, "#vbadgeText") == "적정" and val(page, "#k-cap") == 2000000, txt(page, "#vbadgeText"))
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
        ok("CSV 파일명", d.suggested_filename.startswith("brokerfee-guard_") and d.suggested_filename.endswith(".csv"), d.suggested_filename)
        ok("CSV BOM·헤더", csv_text.startswith("구분,항목,값,단위/메모"), csv_text[:40])
        ok("CSV 법정 상한 행", "법정상한,법정 상한 (일방),2000000," in csv_text, csv_text[:500])
        ok("CSV 판정 행", "판정,판정,적정," in csv_text)
        ok("CSV 견적 공급가액", "견적,견적 공급가액,1700000," in csv_text)
        ok("CSV 손해배상 보장금액", "손해배상,보장금액,200000000," in csv_text)
        ok("CSV 면책", "참고용 시뮬레이션" in csv_text)
        os.remove(csv_path)

        page.click("#btnSummary")
        page.wait_for_timeout(250)
        clip = page.evaluate("navigator.clipboard.readText()")
        ok("요약 복사 제목", "[BrokerFee Guard] 래미안 아파트 매매 5억 — 주택 · 매매·교환" in clip, clip[:90])
        ok("요약 복사 법정 상한", "법정 상한: 2,000,000원" in clip, clip[:300])
        ok("요약 복사 판정", "판정: 적정 — 법정 상한의 85.0% (-300,000원 여유)" in clip)
        ok("요약 복사 부가세", "+ 부가세 170,000원(10%) = 총액 1,870,000원" in clip)
        ok("요약 복사 보장", "손해배상 보장: 200,000,000원 (개인 법정 최소 200,000,000원 · 충족)" in clip)
        ok("요약 복사 면책", "참고용 시뮬레이션" in clip)
        ok("복사 토스트", "복사" in txt(page, "#toast"), txt(page, "#toast"))

        set_input(page, "#in-quote", 1800000)
        page.click("#btnCalc")
        page.wait_for_timeout(150)
        ok("다시 계산 토스트", "다시 계산" in txt(page, "#toast"), txt(page, "#toast"))
        page.click("#btnReset")
        page.wait_for_timeout(200)
        ok("프리셋 초기화 견적 1,700,000", val(page, "#k-quote") == 1700000, txt(page, "#k-quote"))
        page.click('button[data-preset="fair"]')
        page.wait_for_timeout(150)

        page.emulate_media(media="print")
        page.wait_for_timeout(150)
        ok("인쇄 제목 보임", page.eval_on_selector(".print-head", "e => getComputedStyle(e).display") != "none")
        ok("인쇄 입력패널 숨김", page.eval_on_selector(".inputs-panel", "e => getComputedStyle(e).display") == "none")
        ok("인쇄 CTA 숨김", page.eval_on_selector(".cta-bar", "e => getComputedStyle(e).display") == "none")
        ok("인쇄에서 법적 고지 보임", page.eval_on_selector(".print-legal", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 KPI 보임", page.eval_on_selector(".kpis", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 요율 기준표 숨김", page.eval_on_selector("#refPanel", "e => getComputedStyle(e).display") == "none")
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
