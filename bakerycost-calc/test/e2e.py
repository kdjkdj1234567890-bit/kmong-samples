"""BakeryCost Calc 실제 브라우저 E2E — Playwright(Chromium)
로컬 http 서버(또는 라이브 주소)에서 페이지를 열고 콘솔 에러 0, 1920px 가로 스크롤 0,
프리셋 3종(적정·주의·적자 위험) 전환, 채널 탭(매장 직판·배달앱·카페 도매납품) 전환,
KPI·SVG 원가 구성/채널 비교 차트·배합비 표·채널 비교표·진단,
입력 편집(밀가루·재료 베이커스%/단가/구분, 추가/삭제, 스케일 방식 전환, 가격·수수료·포장·인건비·로스·목표),
localStorage 저장/불러오기/삭제·새로고침 유지, CSV 내려받기, 요약 복사,
인쇄 CSS·PDF 1장, 390px 모바일 반응형(가로 스크롤 0·터치 44px·글자 16px)을 검증한다
사용: python3 test/e2e.py
      BCC_BASE=https://... python3 test/e2e.py   (라이브 주소 대상, 로컬 서버 기동 생략)
"""
import os, sys, re, time, subprocess, urllib.request
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("BCC_E2E_PORT", "8848"))
BASE = os.environ.get("BCC_BASE", "http://127.0.0.1:%d" % PORT)
SHOT = os.environ.get("BCC_SHOT_DIR", os.path.join(ROOT, "screenshots"))
os.makedirs(SHOT, exist_ok=True)
_sp = urlsplit(BASE)
ORIGIN = _sp.scheme + "://" + _sp.netloc
checks = []


def ok(name, cond, detail=""):
    checks.append({"check": name, "pass": bool(cond), "detail": str(detail)})
    print(("PASS " if cond else "FAIL ") + name + ((" — " + str(detail)) if detail else ""))
    if not cond:
        raise AssertionError(name + " " + str(detail))


def num(text):
    t = str(text).strip().replace(",", "").replace(" ", "").replace("\n", "").replace("원", "").replace("kg", "").replace("%", "")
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
if not os.environ.get("BCC_BASE"):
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
        ok("CTA 38종 문구", "38종" in page.inner_text(".cta-bar") and "38종" in page.inner_text(".cta-bar a.ghost"), page.inner_text(".cta-bar"))
        ok("lang=ko", page.evaluate("document.documentElement.lang") == "ko")
        ok("title", "BakeryCost Calc" in page.title(), page.title())
        ok("meta description", "베이커스" in page.eval_on_selector("meta[name=description]", "e => e.content"))

        # 1. 초기 상태 — 프리셋 1 소금빵 (적정) · 매장 직판
        ok("초기 판정 적정", page.inner_text("#vbadgeText").strip() == "적정", page.inner_text("#vbadgeText"))
        ok("초기 verdict 클래스 ok", page.eval_on_selector("#verdict", "e => e.className").strip() == "verdict ok", page.eval_on_selector("#verdict", "e => e.className"))
        ok("초기 판정 제목", page.inner_text("#vtitle").strip() == "마진율 66.0% · 목표 30.0% 이상 달성", page.inner_text("#vtitle"))
        ok("초기 판정 부제", page.inner_text("#vsub").strip() == "개당 순마진 +1,386원 · 원가율 32.5% · 배치 순이익 +134,473원 · 매장 직판", page.inner_text("#vsub"))
        ok("초기 vstat 판매가 2,100", val(page, "#v-price") == 2100, page.inner_text("#v-price"))
        ok("초기 vstat 개당 원가 682", val(page, "#v-cost") == 682, page.inner_text("#v-cost"))
        ok("초기 vstat 순마진 +1,386", val(page, "#v-profit") == 1386 and page.inner_text("#v-profit").strip().startswith("+"), page.inner_text("#v-profit"))
        ok("초기 사유 칩 4개", page.eval_on_selector_all("#vReasons .reason", "e => e.length") == 4)
        ok("초기 사유 칩 ok", page.eval_on_selector_all("#vReasons .reason", "els => els.every(e => e.className.indexOf('ok') >= 0)"))
        ok("초기 사유 칩 문구", "마진율 66.0% — 목표 30.0% 이상 달성 (+36.0%p)" in page.inner_text("#vReasons")
           and "재료 원가율 4.2% — 목표 35.0% 이내" in page.inner_text("#vReasons")
           and "불량·폐기율 4.0% — 목표 5.0% 이내" in page.inner_text("#vReasons")
           and "밀가루 배합비 합계 100.0% — 정상" in page.inner_text("#vReasons"), page.inner_text("#vReasons")[:200])
        ok("초기 hero 마진율 66.0%", page.inner_text("#h-margin").strip() == "66.0%", page.inner_text("#h-margin"))
        ok("초기 hero 원가 682원", "682" in page.inner_text("#h-cost"), page.inner_text("#h-cost"))
        ok("초기 hero 배치 순이익 +134,473", "+134,473" in page.inner_text("#h-profit"), page.inner_text("#h-profit"))
        ok("초기 hero 판정 적정", page.inner_text("#h-level").strip() == "적정", page.inner_text("#h-level"))
        ok("프리셋 3종", page.eval_on_selector_all("#presets .pill", "e => e.length") == 3)
        ok("프리셋 라벨", "소금빵 (적정)" in page.inner_text("#presets") and "크루아상 (주의)" in page.inner_text("#presets")
           and "휘낭시에 도매납품 (적자 위험)" in page.inner_text("#presets"), page.inner_text("#presets")[:120])
        ok("현재 프리셋 표시", page.eval_on_selector("#presets .pill.on", "e => e.getAttribute('data-preset')") == "saltbread-ok")
        ok("프리셋 안내 문구", "소금빵 (적정)" in page.inner_text("#presetNote") and "마진율 66.0%" in page.inner_text("#presetNote"), page.inner_text("#presetNote")[:160])
        ok("초기 입력 조건 (스케일·로스)", page.eval_on_selector("#in-recipeName", "e => e.value") == "소금빵"
           and page.eval_on_selector("#in-scaleMode", "e => e.value") == "flour"
           and page.eval_on_selector("#in-targetFlourG", "e => e.value") == "3000"
           and page.eval_on_selector("#in-doughPerPieceG", "e => e.value") == "55"
           and page.eval_on_selector("#in-mixLoss", "e => e.value") == "2"
           and page.eval_on_selector("#in-bakeLoss", "e => e.value") == "12"
           and page.eval_on_selector("#in-defect", "e => e.value") == "3")
        ok("초기 입력 조건 (가격·수수료)", page.eval_on_selector("#in-storePrice", "e => e.value") == "2100"
           and page.eval_on_selector("#in-storeCardFeePct", "e => e.value") == "1.5"
           and page.eval_on_selector("#in-deliveryPrice", "e => e.value") == "2500"
           and page.eval_on_selector("#in-deliveryCommissionPct", "e => e.value") == "9.8"
           and page.eval_on_selector("#in-deliveryPaymentFeePct", "e => e.value") == "3"
           and page.eval_on_selector("#in-deliveryBurdenPerOrder", "e => e.value") == "2500"
           and page.eval_on_selector("#in-avgPiecesPerOrder", "e => e.value") == "2"
           and page.eval_on_selector("#in-wholesalePrice", "e => e.value") == "1100"
           and page.eval_on_selector("#in-wholesaleDeliveryPerPiece", "e => e.value") == "30")
        ok("초기 입력 조건 (원가·목표)", page.eval_on_selector("#in-packagingPerPiece", "e => e.value") == "100"
           and page.eval_on_selector("#in-laborCostBatch", "e => e.value") == "48000"
           and page.eval_on_selector("#in-targetMargin", "e => e.value") == "30"
           and page.eval_on_selector("#in-targetFoodCost", "e => e.value") == "35"
           and page.eval_on_selector("#in-targetDefect", "e => e.value") == "5")
        ok("초기 스케일 필드 밀가루 표시·개수 숨김",
           page.eval_on_selector("#field-flour", "e => getComputedStyle(e).display") != "none"
           and page.eval_on_selector("#field-piece", "e => getComputedStyle(e).display") == "none")
        ok("초기 scaleDerived", page.inner_text("#scaleDerived").strip() == "밀가루 3,000.0g → 총 반죽 5,676.0g → 로스 2.0% 후 5,562.5g → 55.0g × 101개", page.inner_text("#scaleDerived"))
        ok("초기 totalDoughQuick 5,676.0g", "5,676.0" in page.inner_text("#totalDoughQuick"), page.inner_text("#totalDoughQuick"))
        ok("초기 bakeDerived", page.inner_text("#bakeDerived").strip() == "굽기 감량 12.0% → 완성 48.4g/개 · 판매 가능 97개(폐기 4개 4.0%)", page.inner_text("#bakeDerived"))
        ok("초기 sellableQuick 97개", "97개" in page.inner_text("#sellableQuick"), page.inner_text("#sellableQuick"))
        ok("초기 costQuickDerived", page.inner_text("#costQuickDerived").strip() == "배치 원가 66,172원 (재료 8,472 + 포장 9,700 + 인건 48,000) · 매장 직판 개당 682원", page.inner_text("#costQuickDerived"))
        ok("초기 costQuick 682원", "682" in page.inner_text("#costQuick"), page.inner_text("#costQuick"))
        ok("초기 ingDerived", page.inner_text("#ingDerived").strip() == "밀가루 3,000.0g · 수분율 68.0% · 전체 베이커스 189.2% · 재료비 8,472원", page.inner_text("#ingDerived"))
        ok("초기 flourBadge 정상", page.inner_text("#flourBadge").strip() == "밀가루 100.0% · 정상"
           and page.eval_on_selector("#flourBadge", "e => e.className") == "chip ok", page.inner_text("#flourBadge"))
        ok("초기 재료 행 7개", page.eval_on_selector_all("#ingBody .ing-row", "e => e.length") == 7,
           page.eval_on_selector_all("#ingBody .ing-row", "e => e.length"))
        ok("첫 행 강력분", page.eval_on_selector("#ingBody .ing-row:first-child [data-f=name]", "e => e.value") == "강력분"
           and page.eval_on_selector("#ingBody .ing-row:first-child [data-f=kind]", "e => e.value") == "flour"
           and page.eval_on_selector("#ingBody .ing-row:first-child [data-f=pct]", "e => e.value") == "100"
           and page.eval_on_selector("#ingBody .ing-row:first-child [data-f=price]", "e => e.value") == "1100"
           and page.inner_text("#ingBody .ing-row:first-child .p-kg").strip() == "3,000.0")
        ok("물 행 water·단가 0·실제 g 2,040.0", page.eval_on_selector("#ingBody .ing-row:nth-child(2) [data-f=kind]", "e => e.value") == "water"
           and page.eval_on_selector("#ingBody .ing-row:nth-child(2) [data-f=pct]", "e => e.value") == "68"
           and page.eval_on_selector("#ingBody .ing-row:nth-child(2) [data-f=price]", "e => e.value") == ""
           and page.inner_text("#ingBody .ing-row:nth-child(2) .p-kg").strip() == "2,040.0")
        ok("밀가루 행 is-flour 클래스", "is-flour" in page.eval_on_selector("#ingBody .ing-row:first-child", "e => e.className")
           and "is-water" in page.eval_on_selector("#ingBody .ing-row:nth-child(2)", "e => e.className"))
        ok("무염 버터 행", page.eval_on_selector("#ingBody .ing-row:nth-child(6) [data-f=name]", "e => e.value") == "무염 버터"
           and page.eval_on_selector("#ingBody .ing-row:nth-child(6) [data-f=pct]", "e => e.value") == "12"
           and page.inner_text("#ingBody .ing-row:nth-child(6) .p-kg").strip() == "360.0")

        ok("초기 KPI 밀가루 3,000.0", val(page, "#k-flour") == 3000 and page.inner_text("#k-flour").strip() == "3,000.0", page.inner_text("#k-flour"))
        ok("초기 KPI 총 반죽 5,676.0", val(page, "#k-dough") == 5676, page.inner_text("#k-dough"))
        ok("초기 KPI 판매 가능 97", val(page, "#k-pieces") == 97, page.inner_text("#k-pieces"))
        ok("초기 KPI 완성 중량 48.4", val(page, "#k-weight") == 48.4, page.inner_text("#k-weight"))
        ok("초기 KPI 배치 재료비 8,472", val(page, "#k-ingcost") == 8472, page.inner_text("#k-ingcost"))
        ok("초기 KPI 개당 원가 682", val(page, "#k-unitcost") == 682, page.inner_text("#k-unitcost"))
        ok("초기 KPI 마진율 66.0", val(page, "#k-margin") == 66, page.inner_text("#k-margin"))
        ok("초기 KPI 배치 순이익 +134,473", val(page, "#k-batchprofit") == 134473 and page.inner_text("#k-batchprofit").strip().startswith("+"), page.inner_text("#k-batchprofit"))
        ok("초기 KPI 설명", "수분율 68.0%" in page.inner_text("#k-flour-s") and "베이커스 189.2%" in page.inner_text("#k-flour-s")
           and "로스 2.0% 후 5,562.5g" in page.inner_text("#k-dough-s")
           and "분할 101개 · 폐기 4개(4.0%)" in page.inner_text("#k-pieces-s")
           and "굽기 감량 12.0% · 반죽 55.0g" in page.inner_text("#k-weight-s")
           and "개당 재료 87원 · 7종" in page.inner_text("#k-ingcost-s")
           and "재료 87 + 포장 100 + 인건 495" in page.inner_text("#k-unitcost-s")
           and "목표 30.0% 대비 +36.0%p · 매장 직판" in page.inner_text("#k-margin-s")
           and "매장 직판 · 판매 가능 97개 기준" in page.inner_text("#k-batchprofit-s"), page.inner_text("#k-unitcost-s"))
        ok("초기 KPI 강조 클래스", "hl" in page.eval_on_selector("#kpi-margin", "e => e.className")
           and "hl" in page.eval_on_selector("#kpi-batchprofit", "e => e.className"))

        ok("초기 요약 배합비", page.inner_text("#b-spec").strip() == "수분율 68.0% · 베이커스 189.2%", page.inner_text("#b-spec"))
        ok("초기 요약 원가 구성", page.inner_text("#b-cost").strip() == "재료 87 + 포장 100 + 인건 495 = 682원", page.inner_text("#b-cost"))
        ok("초기 요약 판매가", page.inner_text("#b-price").strip() == "매장 직판 2,100원", page.inner_text("#b-price"))
        ok("초기 요약 수수료", page.inner_text("#b-fee").strip() == "32원 (1.5%)", page.inner_text("#b-fee"))
        ok("초기 요약 마진", page.inner_text("#b-margin").strip() == "66.0% / 30.0%", page.inner_text("#b-margin"))
        ok("초기 요약 손익분기", page.inner_text("#b-be").strip() == "32개 / 97개 (33.0%)", page.inner_text("#b-be"))
        ok("초기 요약 노트", "소금빵" in page.inner_text("#b-note") and "배치 원가 66,172원" in page.inner_text("#b-note") and "재료 1위 무염 버터 51.0%" in page.inner_text("#b-note"), page.inner_text("#b-note"))
        ok("초기 요약 산식", "배치 원가 66,172원 ÷ 판매 가능 97개 = 682원" in page.inner_text("#b-rule") and "순마진 = 판매가 2,100원 − 원가 682원 − 수수료 32원 = +1,386원" in page.inner_text("#b-rule")
           and "마진율 66.0%" in page.inner_text("#b-rule") and "32개" in page.inner_text("#b-rule"), page.inner_text("#b-rule"))

        # 채널 탭
        ok("채널 탭 3개", page.eval_on_selector_all("#channelTabs .pill", "e => e.length") == 3)
        ok("초기 채널 탭 매장 직판 on", page.eval_on_selector("#channelTabs .pill.on", "e => e.getAttribute('data-channel')") == "store")
        ok("채널 탭 문구", "매장 직판" in page.inner_text("#channelTabs") and "2,100원 · 순 +1,386원" in page.inner_text("#channelTabs")
           and "배달앱" in page.inner_text("#channelTabs") and "2,500원 · 순 +248원" in page.inner_text("#channelTabs")
           and "카페 도매납품" in page.inner_text("#channelTabs") and "1,100원 · 순 +388원" in page.inner_text("#channelTabs"), page.inner_text("#channelTabs").replace("\n", " "))

        # SVG 차트 1 — 개당 원가 구성
        ok("원가 차트 세그먼트 5개", page.eval_on_selector_all("#costChart rect.cost-seg", "e => e.length") == 5,
           page.eval_on_selector_all("#costChart rect.cost-seg", "e => e.length"))
        ok("원가 차트 세그먼트 순서", page.eval_on_selector_all("#costChart rect.cost-seg", "els => els.map(e => e.getAttribute('data-seg')).join(',')") == "material,packaging,labor,fee,profit",
           page.eval_on_selector_all("#costChart rect.cost-seg", "els => els.map(e => e.getAttribute('data-seg')).join(',')"))
        _w = page.eval_on_selector_all("#costChart rect.cost-seg", "els => els.map(e => parseFloat(e.getAttribute('width')))")
        ok("원가 차트 막대 폭 합 1000", abs(sum(_w) - 1000) < 1.0, _w)
        ok("원가 차트 순이익 폭 ≈ 660", abs(_w[4] - 660.15) < 0.5, _w[4])
        ok("원가 차트 타이틀", "매장 직판 — 판매가 2,100원 · 순마진 +1,386원 (66.0%)" in page.inner_text("#costChart"), page.inner_text("#costChart")[:120])
        ok("원가 차트 범례 5개", page.eval_on_selector_all("#costLegend .lg", "e => e.length") == 5)
        _lg = page.inner_text("#costLegend")
        ok("원가 차트 범례 문구", "재료비" in _lg and "87원 · 4.2%" in _lg and "포장비" in _lg and "100원 · 4.8%" in _lg
           and "인건비·전력" in _lg and "495원 · 23.6%" in _lg and "수수료" in _lg and "32원 · 1.5%" in _lg
           and "순이익" in _lg and "1,386원 · 66.0%" in _lg, _lg.replace("\n", " "))
        ok("원가 차트 세그먼트 title", "재료비 87원 · 판매가의 4.2%" in page.eval_on_selector("#costChart rect.cost-seg[data-seg=material]", "e => e.querySelector('title').textContent"),
           page.eval_on_selector("#costChart rect.cost-seg[data-seg=material]", "e => e.querySelector('title').textContent"))

        # SVG 차트 2 — 채널 비교
        ok("채널 차트 막대 3개", page.eval_on_selector_all("#channelChart rect.ch-bar", "e => e.length") == 3,
           page.eval_on_selector_all("#channelChart rect.ch-bar", "e => e.length"))
        ok("채널 차트 data-net", page.eval_on_selector_all("#channelChart rect.ch-bar", "els => els.map(e => e.getAttribute('data-channel') + ':' + e.getAttribute('data-net')).join(',')") == "store:1386,delivery:248,wholesale:388",
           page.eval_on_selector_all("#channelChart rect.ch-bar", "els => els.map(e => e.getAttribute('data-channel') + ':' + e.getAttribute('data-net')).join(',')"))
        ok("채널 차트 1위 매장 최대폭 600", float(page.eval_on_selector("#channelChart rect.ch-bar[data-channel=store]", "e => e.getAttribute('width')")) == 600)
        ok("채널 차트 선택 채널 ★ 표시", "매장 직판 ★" in page.inner_text("#channelChart") and "배달앱 ★" not in page.inner_text("#channelChart"), page.inner_text("#channelChart")[:160])
        ok("채널 차트 금액·마진율 문구", "+1,386원 · 66.0%" in page.inner_text("#channelChart") and "+248원 · 9.9%" in page.inner_text("#channelChart")
           and "+388원 · 35.3%" in page.inner_text("#channelChart"), page.inner_text("#channelChart")[:240])
        ok("채널 차트 안내 문구", "매장 직판 판매가 2,100원" in page.inner_text("#chartNote") and "선택 채널(★)" in page.inner_text("#chartNote"), page.inner_text("#chartNote"))

        # 배합비·원가 정산표
        ok("배합비 표 재료 행 7개", page.eval_on_selector_all("#ingTableBody tr.res-row", "e => e.length") == 7)
        ok("배합비 표 합계 행", page.eval_on_selector_all("#ingTotalRow", "e => e.length") == 1)
        row1 = page.inner_text("#ingTableBody tr.res-row:nth-child(1)")
        ok("배합비 표 첫 행 강력분", "강력분" in row1 and "밀가루" in row1 and "100.00" in row1 and "3,000.0" in row1 and "1,100" in row1 and "3,300" in row1 and "39.0%" in row1, row1)
        row2 = page.inner_text("#ingTableBody tr.res-row:nth-child(2)")
        ok("배합비 표 물 행", "물" in row2 and "물·수분" in row2 and "68.00" in row2 and "2,040.0" in row2 and "0.0%" in row2, row2)
        row6 = page.inner_text("#ingTableBody tr.res-row:nth-child(6)")
        ok("배합비 표 버터 행", "무염 버터" in row6 and "12.00" in row6 and "360.0" in row6 and "12,000" in row6 and "4,320" in row6 and "51.0%" in row6, row6)
        tot = page.inner_text("#ingTotalRow")
        ok("배합비 표 합계 행", "합계" in tot and "재료 7종" in tot and "189.2" in tot and "5,676.0" in tot and "8,472" in tot and "100.0%" in tot, tot)
        ok("배합비 표 안내", "밀가루 입력량 3,000.0g" in page.inner_text("#ingNote") and "수분율 68.0%" in page.inner_text("#ingNote")
           and "전체 베이커스 189.2%" in page.inner_text("#ingNote") and "무염 버터 4,320원 (51.0%)" in page.inner_text("#ingNote"), page.inner_text("#ingNote"))

        # 채널별 마진 비교표
        ok("채널 표 행 3개", page.eval_on_selector_all("#chTableBody tr.chrow", "e => e.length") == 3)
        ok("채널 표 활성 행 매장", "activech" in page.eval_on_selector("#chTableBody tr.chrow:nth-child(1)", "e => e.className"))
        r_ch1 = page.inner_text("#chTableBody tr.chrow:nth-child(1)")
        ok("채널 표 매장 행", "매장 직판" in r_ch1 and "선택" in r_ch1 and "2,100" in r_ch1 and "32" in r_ch1 and "682" in r_ch1 and "+1,386" in r_ch1 and "66.0%" in r_ch1 and "32.5%" in r_ch1 and "+134,473" in r_ch1 and "32개" in r_ch1 and "적정" in r_ch1, r_ch1.replace("\n", " "))
        r_ch2 = page.inner_text("#chTableBody tr.chrow:nth-child(2)")
        ok("채널 표 배달 행", "배달앱" in r_ch2 and "중개 245 + 결제 75 + 배달 1,250" in r_ch2 and "2,500" in r_ch2 and "1,570" in r_ch2 and "+248" in r_ch2 and "9.9%" in r_ch2 and "27.3%" in r_ch2 and "+24,038" in r_ch2 and "72개" in r_ch2 and "주의" in r_ch2, r_ch2.replace("\n", " "))
        r_ch3 = page.inner_text("#chTableBody tr.chrow:nth-child(3)")
        ok("채널 표 도매 행", "카페 도매납품" in r_ch3 and "납품 운송비 30원" in r_ch3 and "1,100" in r_ch3 and "30" in r_ch3 and "+388" in r_ch3 and "35.3%" in r_ch3 and "62.0%" in r_ch3 and "+37,618" in r_ch3 and "62개" in r_ch3 and "적정" in r_ch3, r_ch3.replace("\n", " "))
        ok("채널 표 안내", "선택 채널: 매장 직판" in page.inner_text("#chNote") and "배치 원가 66,172원 ÷ 판매 가능 97개" in page.inner_text("#chNote")
           and "개당 순마진 × 97개" in page.inner_text("#chNote"), page.inner_text("#chNote"))

        # 진단
        ok("초기 진단 10건", page.eval_on_selector_all("#finds li", "e => e.length") == 10,
           page.eval_on_selector_all("#finds li", "e => e.length"))
        ok("초기 진단 첫 항목 info", page.eval_on_selector("#finds li", "e => e.className").startswith("info"),
           page.eval_on_selector("#finds li", "e => e.className"))
        finds1 = page.inner_text("#finds")
        ok("초기 진단 배치 원가", "배치 원가 66,172원 — 재료 8,472 + 포장 9,700 + 인건비·전력 48,000" in finds1 and "개당 원가 682원(재료 87 + 포장 100 + 인건 495)" in finds1, finds1[:240])
        ok("초기 진단 최고 채널·손익분기", "최고 채널 매장 직판 — 개당 +1,386원 · 배치 +134,473원" in finds1 and "배달앱 +248원(9.9%) · 카페 도매납품 +388원(35.3%)" in finds1, finds1[:400])
        ok("초기 진단 재료비 1위", "재료비 1위 무염 버터 — 4,320원 (51.0%)" in finds1 and "2위 강력분 3,300원 (39.0%)" in finds1, finds1[:500])
        ok("초기 진단 마진·수분율", "마진율 66.0% — 목표 30.0% 이상 달성 (+36.0%p)" in finds1 and "수분율 68.0% · 전체 베이커스 189.2% — 밀가루 3,000.0g 기준" in finds1)
        ok("초기 진단 반죽·폐기", "반죽 5,676.0g → 로스 2.0% 후 5,562.5g → 55.0g × 101개" in finds1 and "불량·폐기율 4.0% — 목표 5.0% 이내" in finds1)
        ok("초기 진단 인쇄 안내", "나머지 4건" in page.inner_text("#printMore"), page.inner_text("#printMore"))
        ok("초기 저장 슬롯 비어 있음", "저장한 레시피가 없습니다" in page.inner_text("#slotList"))
        page.screenshot(path=os.path.join(SHOT, "01-preset1-ok.png"), full_page=True)

        # 2. 프리셋 2 — 크루아상 (주의) · 배달앱
        page.click("#presets .pill[data-preset=croissant-warn]")
        page.wait_for_timeout(300)
        ok("P2 판정 주의", page.inner_text("#vbadgeText").strip() == "주의", page.inner_text("#vbadgeText"))
        ok("P2 verdict 클래스 warn", "warn" in page.eval_on_selector("#verdict", "e => e.className"))
        ok("P2 판정 제목", page.inner_text("#vtitle").strip() == "마진율 17.4% · 목표 30.0% 미달", page.inner_text("#vtitle"))
        ok("P2 판정 부제", page.inner_text("#vsub").strip() == "개당 순마진 +575원 · 원가율 31.9% · 배치 순이익 +33,369원 · 배달앱 · 목표 마진 도달 판매가 3,892원", page.inner_text("#vsub"))
        ok("P2 vstat", val(page, "#v-price") == 3300 and val(page, "#v-cost") == 1052 and val(page, "#v-profit") == 575, page.inner_text("#v-profit"))
        ok("P2 hero", page.inner_text("#h-margin").strip() == "17.4%" and page.inner_text("#h-level").strip() == "주의", page.inner_text("#h-margin"))
        ok("P2 사유 칩 1개", page.eval_on_selector_all("#vReasons .reason", "e => e.length") == 1)
        ok("P2 사유 칩 warn", "warn" in page.eval_on_selector("#vReasons .reason", "e => e.className")
           and "마진율 17.4% — 목표 30.0%보다 12.6%p 낮음" in page.inner_text("#vReasons"), page.inner_text("#vReasons"))
        ok("P2 입력 조건 (스케일)", page.eval_on_selector("#in-recipeName", "e => e.value") == "크루아상"
           and page.eval_on_selector("#in-scaleMode", "e => e.value") == "piece"
           and page.eval_on_selector("#in-targetPieces", "e => e.value") == "60"
           and page.eval_on_selector("#in-doughPerPieceG", "e => e.value") == "65"
           and page.eval_on_selector("#in-mixLoss", "e => e.value") == "2"
           and page.eval_on_selector("#in-bakeLoss", "e => e.value") == "15"
           and page.eval_on_selector("#in-defect", "e => e.value") == "3")
        ok("P2 스케일 필드 개수 표시·밀가루 숨김",
           page.eval_on_selector("#field-flour", "e => getComputedStyle(e).display") == "none"
           and page.eval_on_selector("#field-piece", "e => getComputedStyle(e).display") != "none")
        ok("P2 재료 행 8개", page.eval_on_selector_all("#ingBody .ing-row", "e => e.length") == 8)
        ok("P2 마지막 행 버터(시트)", page.eval_on_selector("#ingBody .ing-row:nth-child(8) [data-f=name]", "e => e.value") == "버터(시트)"
           and page.eval_on_selector("#ingBody .ing-row:nth-child(8) [data-f=pct]", "e => e.value") == "35"
           and page.inner_text("#ingBody .ing-row:nth-child(8) .p-kg").strip() == "630.3")
        ok("P2 scaleDerived", page.inner_text("#scaleDerived").strip() == "목표 60개 × 65.0g = 3,900.0g → 로스 2.0% 보정 밀가루 1,800.7g · 총 반죽 3,979.6g → 60개", page.inner_text("#scaleDerived"))
        ok("P2 bakeDerived", page.inner_text("#bakeDerived").strip() == "굽기 감량 15.0% → 완성 55.3g/개 · 판매 가능 58개(폐기 2개 3.3%)", page.inner_text("#bakeDerived"))
        ok("P2 KPI", page.inner_text("#k-flour").strip() == "1,800.7" and page.inner_text("#k-dough").strip() == "3,979.6"
           and val(page, "#k-pieces") == 58 and val(page, "#k-weight") == 55.3 and val(page, "#k-ingcost") == 18072
           and val(page, "#k-unitcost") == 1052 and val(page, "#k-margin") == 17.4 and val(page, "#k-batchprofit") == 33369,
           page.inner_text("#k-unitcost") + " / " + page.inner_text("#k-margin"))
        ok("P2 KPI 마진 warn", "warn" in page.eval_on_selector("#kpi-margin", "e => e.className")
           and "warn" in page.eval_on_selector("#kpi-batchprofit", "e => e.className"))
        ok("P2 채널 탭 배달앱 on", page.eval_on_selector("#channelTabs .pill.on", "e => e.getAttribute('data-channel')") == "delivery")
        ok("P2 요약", page.inner_text("#b-price").strip() == "배달앱 3,300원" and page.inner_text("#b-fee").strip() == "1,672원 (50.7%)"
           and page.inner_text("#b-margin").strip() == "17.4% / 30.0%" and page.inner_text("#b-be").strip() == "38개 / 58개 (65.5%)",
           page.inner_text("#b-fee"))
        ok("P2 원가 차트 타이틀", "배달앱 — 판매가 3,300원 · 순마진 +575원 (17.4%)" in page.inner_text("#costChart"))
        ok("P2 원가 차트 5세그·수수료 폭", page.eval_on_selector_all("#costChart rect.cost-seg", "e => e.length") == 5
           and abs(float(page.eval_on_selector("#costChart rect.cost-seg[data-seg=fee]", "e => e.getAttribute('width')")) - 1672.4 / 3300 * 1000) < 0.5,
           page.eval_on_selector("#costChart rect.cost-seg[data-seg=fee]", "e => e.getAttribute('width')"))
        ok("P2 원가 범례 수수료 50.7%", "수수료" in page.inner_text("#costLegend") and "1,672원 · 50.7%" in page.inner_text("#costLegend"), page.inner_text("#costLegend").replace("\n", " "))
        ok("P2 채널 차트 data-net", page.eval_on_selector_all("#channelChart rect.ch-bar", "els => els.map(e => e.getAttribute('data-channel') + ':' + e.getAttribute('data-net')).join(',')") == "store:1804,delivery:575,wholesale:318",
           page.eval_on_selector_all("#channelChart rect.ch-bar", "els => els.map(e => e.getAttribute('data-channel') + ':' + e.getAttribute('data-net')).join(',')"))
        ok("P2 채널 차트 배달앱 ★", "배달앱 ★" in page.inner_text("#channelChart"))
        ok("P2 채널 표 활성 행 배달앱", "activech" in page.eval_on_selector("#chTableBody tr.chrow:nth-child(2)", "e => e.className"))
        ok("P2 진단 첫 항목 warn", page.eval_on_selector("#finds li", "e => e.className").startswith("warn"))
        finds2 = page.inner_text("#finds")
        ok("P2 진단 문구", "마진율 17.4% — 목표 30.0%보다 12.6%p 낮음 (배달앱)" in finds2
           and "배달앱 수수료 1,672원/개 — 판매가의 50.7%" in finds2
           and "중개이용료 323원 + 결제수수료 99원 + 배달비 부담 1,250원(2,500원 ÷ 2.0개)" in finds2
           and "최고 채널 매장 직판 — 개당 +1,804원 · 배치 +104,645원" in finds2, finds2[:400])
        ok("P2 진단 10건·인쇄 안내", page.eval_on_selector_all("#finds li", "e => e.length") == 10 and "나머지 4건" in page.inner_text("#printMore"))
        ok("P2 1920 가로 스크롤 없음", page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
        page.screenshot(path=os.path.join(SHOT, "02-preset2-warn.png"), full_page=True)

        # 3. 프리셋 3 — 휘낭시에 도매납품 (적자 위험) · 카페 도매납품
        page.click("#presets .pill[data-preset=financier-bad]")
        page.wait_for_timeout(300)
        ok("P3 판정 적자 위험", page.inner_text("#vbadgeText").strip() == "적자 위험", page.inner_text("#vbadgeText"))
        ok("P3 verdict 클래스 bad", "bad" in page.eval_on_selector("#verdict", "e => e.className"))
        ok("P3 판정 제목", page.inner_text("#vtitle").strip() == "개당 순마진 -47원 · 마진율 -5.6%", page.inner_text("#vtitle"))
        ok("P3 판정 부제", page.inner_text("#vsub").strip() == "판매가 850원 < 개당 원가 867원 + 수수료 30원 · 폐기 8개(8.5%) · 판매 가능 86개", page.inner_text("#vsub"))
        ok("P3 vstat", val(page, "#v-price") == 850 and val(page, "#v-cost") == 867 and val(page, "#v-profit") == -47, page.inner_text("#v-profit"))
        ok("P3 hero", page.inner_text("#h-margin").strip() == "-5.6%" and page.inner_text("#h-level").strip() == "적자 위험", page.inner_text("#h-margin"))
        ok("P3 사유 칩 3개", page.eval_on_selector_all("#vReasons .reason", "e => e.length") == 3)
        ok("P3 사유 칩 첫 bad", "bad" in page.eval_on_selector("#vReasons .reason", "e => e.className")
           and "개당 순마진 -47원 — 판매가 850원 < 개당 원가 867원 + 수수료 30원" in page.inner_text("#vReasons"), page.inner_text("#vReasons")[:160])
        ok("P3 사유 원가율·폐기율", "재료 원가율 50.4% — 목표 35.0% 초과 (15.4%p)" in page.inner_text("#vReasons")
           and "불량·폐기율 8.5% — 목표 5.0% 초과 (3.5%p)" in page.inner_text("#vReasons"))
        ok("P3 입력 조건", page.eval_on_selector("#in-recipeName", "e => e.value") == "휘낭시에"
           and page.eval_on_selector("#in-scaleMode", "e => e.value") == "flour"
           and page.eval_on_selector("#in-targetFlourG", "e => e.value") == "1000"
           and page.eval_on_selector("#in-doughPerPieceG", "e => e.value") == "50"
           and page.eval_on_selector("#in-mixLoss", "e => e.value") == "3"
           and page.eval_on_selector("#in-bakeLoss", "e => e.value") == "10"
           and page.eval_on_selector("#in-defect", "e => e.value") == "8"
           and page.eval_on_selector("#in-wholesalePrice", "e => e.value") == "850")
        ok("P3 재료 행 7개", page.eval_on_selector_all("#ingBody .ing-row", "e => e.length") == 7)
        ok("P3 첫 행 박력분", page.eval_on_selector("#ingBody .ing-row:first-child [data-f=name]", "e => e.value") == "박력분"
           and page.inner_text("#ingBody .ing-row:first-child .p-kg").strip() == "1,000.0")
        ok("P3 흰자 water 행", page.eval_on_selector("#ingBody .ing-row:nth-child(4) [data-f=name]", "e => e.value") == "흰자"
           and page.eval_on_selector("#ingBody .ing-row:nth-child(4) [data-f=kind]", "e => e.value") == "water"
           and page.inner_text("#ingBody .ing-row:nth-child(4) .p-kg").strip() == "800.0")
        ok("P3 scaleDerived", page.inner_text("#scaleDerived").strip() == "밀가루 1,000.0g → 총 반죽 4,860.0g → 로스 3.0% 후 4,714.2g → 50.0g × 94개", page.inner_text("#scaleDerived"))
        ok("P3 bakeDerived", page.inner_text("#bakeDerived").strip() == "굽기 감량 10.0% → 완성 45.0g/개 · 판매 가능 86개(폐기 8개 8.5%)", page.inner_text("#bakeDerived"))
        ok("P3 ingDerived", page.inner_text("#ingDerived").strip() == "밀가루 1,000.0g · 수분율 80.0% · 전체 베이커스 486.0% · 재료비 36,840원", page.inner_text("#ingDerived"))
        ok("P3 KPI", val(page, "#k-flour") == 1000 and val(page, "#k-dough") == 4860 and val(page, "#k-pieces") == 86
           and val(page, "#k-weight") == 45 and val(page, "#k-ingcost") == 36840 and val(page, "#k-unitcost") == 867
           and val(page, "#k-margin") == -5.6 and val(page, "#k-batchprofit") == -4060,
           page.inner_text("#k-unitcost") + " / " + page.inner_text("#k-batchprofit"))
        ok("P3 KPI bad·warn", "bad" in page.eval_on_selector("#kpi-margin", "e => e.className")
           and "bad" in page.eval_on_selector("#kpi-batchprofit", "e => e.className")
           and "warn" in page.eval_on_selector("#kpi-pieces", "e => e.className")
           and "bad" in page.eval_on_selector("#kpi-unitcost", "e => e.className"))
        ok("P3 채널 탭 도매 on", page.eval_on_selector("#channelTabs .pill.on", "e => e.getAttribute('data-channel')") == "wholesale")
        ok("P3 요약", page.inner_text("#b-price").strip() == "카페 도매납품 850원" and page.inner_text("#b-fee").strip() == "30원 (3.5%)"
           and page.inner_text("#b-margin").strip() == "-5.6% / 30.0%" and page.inner_text("#b-be").strip() == "91개 / 86개 · 미달",
           page.inner_text("#b-be"))
        ok("P3 원가 차트 타이틀", "카페 도매납품 — 판매가 850원 · 순마진 -47원 (-5.6%)" in page.inner_text("#costChart"), page.inner_text("#costChart")[:120])
        ok("P3 원가 차트 적자 세그먼트", page.eval_on_selector_all("#costChart rect.cost-seg[data-seg=loss]", "e => e.length") == 1
           and "lossHatch" in page.eval_on_selector("#costChart rect.cost-seg[data-seg=loss]", "e => e.getAttribute('fill')"))
        ok("P3 원가 차트 판매가 기준선", page.eval_on_selector_all("#costSvg line", "e => e.length") == 1
           and "판매가 850원" in page.inner_text("#costChart"))
        ok("P3 원가 범례 적자", "적자" in page.inner_text("#costLegend") and "47원 · 5.6%" in page.inner_text("#costLegend"), page.inner_text("#costLegend").replace("\n", " "))
        ok("P3 채널 차트 음수 막대", page.eval_on_selector_all("#channelChart rect.ch-bar.neg", "e => e.length") == 1
           and page.eval_on_selector("#channelChart rect.ch-bar.neg", "e => e.getAttribute('data-channel')") == "wholesale"
           and page.eval_on_selector("#channelChart rect.ch-bar.neg", "e => e.getAttribute('data-net')") == "-47")
        ok("P3 채널 차트 문구", "-47원 · -5.6%" in page.inner_text("#channelChart") and "+1,300원 · 59.1%" in page.inner_text("#channelChart")
           and "+150원 · 5.8%" in page.inner_text("#channelChart"), page.inner_text("#channelChart")[:260])
        ok("P3 채널 차트 ★ 카페 도매납품", "카페 도매납품 ★" in page.inner_text("#channelChart"))
        ok("P3 채널 표 활성 행 도매", "activech" in page.eval_on_selector("#chTableBody tr.chrow:nth-child(3)", "e => e.className"))
        r_ch3 = page.inner_text("#chTableBody tr.chrow:nth-child(3)")
        ok("P3 채널 표 도매 행", "카페 도매납품" in r_ch3 and "850" in r_ch3 and "-47" in r_ch3 and "-5.6%" in r_ch3 and "102.0%" in r_ch3 and "-4,060" in r_ch3 and "91개" in r_ch3 and "미달" in r_ch3 and "적자" in r_ch3, r_ch3.replace("\n", " "))
        ok("P3 진단 첫 항목 bad", page.eval_on_selector("#finds li", "e => e.className").startswith("bad"))
        finds3 = page.inner_text("#finds")
        ok("P3 진단 문구", "개당 순마진 -47원 · 마진율 -5.6% — 카페 도매납품 적자" in finds3
           and "재료 원가율 50.4% — 목표 35.0% 초과 (15.4%p)" in finds3
           and "불량·폐기율 8.5% — 목표 5.0% 초과 (3.5%p)" in finds3
           and "손익분기 91개 — 판매 가능 86개로는 5개 부족" in finds3, finds3[:420])
        ok("P3 진단 10건·인쇄 안내", page.eval_on_selector_all("#finds li", "e => e.length") == 10 and "나머지 4건" in page.inner_text("#printMore"))
        ok("P3 1920 가로 스크롤 없음", page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
        page.screenshot(path=os.path.join(SHOT, "03-preset3-bad.png"), full_page=True)

        # 4. 채널 탭 전환 (프리셋 1)
        page.click("#presets .pill[data-preset=saltbread-ok]")
        page.wait_for_timeout(250)
        ok("프리셋 1 복귀 적정", page.inner_text("#vbadgeText").strip() == "적정" and val(page, "#k-unitcost") == 682)
        page.click("#channelTabs .pill[data-channel=delivery]")
        page.wait_for_timeout(300)
        ok("P1 배달앱 전환 → 주의", page.inner_text("#vbadgeText").strip() == "주의", page.inner_text("#vbadgeText"))
        ok("P1 배달앱 제목", page.inner_text("#vtitle").strip() == "마진율 9.9% · 목표 30.0% 미달", page.inner_text("#vtitle"))
        ok("P1 배달앱 부제", page.inner_text("#vsub").strip() == "개당 순마진 +248원 · 원가율 27.3% · 배치 순이익 +24,038원 · 배달앱 · 목표 마진 도달 판매가 3,217원", page.inner_text("#vsub"))
        ok("P1 배달앱 KPI·요약", val(page, "#k-margin") == 9.9 and val(page, "#k-batchprofit") == 24038
           and page.inner_text("#b-price").strip() == "배달앱 2,500원" and page.inner_text("#b-fee").strip() == "1,570원 (62.8%)"
           and page.inner_text("#b-be").strip() == "72개 / 97개 (74.2%)", page.inner_text("#b-fee"))
        ok("P1 배달앱 원가 차트", "배달앱 — 판매가 2,500원 · 순마진 +248원 (9.9%)" in page.inner_text("#costChart")
           and abs(float(page.eval_on_selector("#costChart rect.cost-seg[data-seg=fee]", "e => e.getAttribute('width')")) - 1570 / 2500 * 1000) < 0.5)
        ok("P1 배달앱 채널 차트 ★·채널표 활성", "배달앱 ★" in page.inner_text("#channelChart")
           and "activech" in page.eval_on_selector("#chTableBody tr.chrow:nth-child(2)", "e => e.className"))
        ok("P1 배달앱 토스트", "배달앱 기준으로 계산했습니다" in page.inner_text("#toast"), page.inner_text("#toast"))
        page.click("#channelTabs .pill[data-channel=wholesale]")
        page.wait_for_timeout(300)
        ok("P1 도매 전환 → 적정", page.inner_text("#vbadgeText").strip() == "적정" and page.inner_text("#vtitle").strip() == "마진율 35.3% · 목표 30.0% 이상 달성", page.inner_text("#vtitle"))
        ok("P1 도매 마진율 35.3%", val(page, "#k-margin") == 35.3 and "목표 30.0% 대비 +5.3%p · 카페 도매납품" in page.inner_text("#k-margin-s"), page.inner_text("#k-margin-s"))
        ok("P1 도매 차트", "카페 도매납품 — 판매가 1,100원 · 순마진 +388원 (35.3%)" in page.inner_text("#costChart"))
        page.click("#channelTabs .pill[data-channel=store]")
        page.wait_for_timeout(300)
        ok("P1 매장 복귀 적정", page.inner_text("#vbadgeText").strip() == "적정" and val(page, "#k-batchprofit") == 134473)

        # 5. 입력 편집 동작 — 프리셋 1 기준
        page.fill("#ingBody .ing-row:first-child [data-f=price]", "2200")
        page.wait_for_timeout(300)
        ok("밀가루 단가 2,200 → 재료비 11,772", val(page, "#k-ingcost") == 11772, page.inner_text("#k-ingcost"))
        ok("밀가루 단가 2,200 → 개당 원가 716", val(page, "#k-unitcost") == 716, page.inner_text("#k-unitcost"))
        ok("밀가루 단가 2,200 → 마진율 64.4%", val(page, "#k-margin") == 64.4, page.inner_text("#k-margin"))
        ok("밀가루 단가 2,200 → 제목", page.inner_text("#vtitle").strip() == "마진율 64.4% · 목표 30.0% 이상 달성", page.inner_text("#vtitle"))
        ok("밀가루 단가 2,200 → 재료 행 p-kg 변동 없음", page.inner_text("#ingBody .ing-row:first-child .p-kg").strip() == "3,000.0")
        page.click("#presets .pill[data-preset=saltbread-ok]")
        page.wait_for_timeout(250)

        page.fill("#ingBody .ing-row:first-child [data-f=pct]", "110")
        page.wait_for_timeout(300)
        ok("밀가루 110% → flourBadge 과대", page.inner_text("#flourBadge").strip() == "밀가루 110.0% · 과대 +10.0%p"
           and "warn" in page.eval_on_selector("#flourBadge", "e => e.className"), page.inner_text("#flourBadge"))
        ok("밀가루 110% → 판정 주의", page.inner_text("#vbadgeText").strip() == "주의" and page.inner_text("#vtitle").strip() == "밀가루 배합비 합계 110.0% · 100% 기준과 다름", page.inner_text("#vtitle"))
        ok("밀가루 110% → 사유 과대", "밀가루 배합비 합계 110.0% — 100%보다 10.0%p 과대" in page.inner_text("#vReasons"), page.inner_text("#vReasons"))
        ok("밀가루 110% → 실제 g 3,300.0", page.inner_text("#ingBody .ing-row:first-child .p-kg").strip() == "3,300.0"
           and val(page, "#k-flour") == 3300, page.inner_text("#k-flour"))
        page.click("#presets .pill[data-preset=saltbread-ok]")
        page.wait_for_timeout(250)

        page.fill("#ingBody .ing-row:nth-child(2) [data-f=pct]", "0")
        page.wait_for_timeout(300)
        ok("물 0% → 수분율 0.0%", "수분율 0.0%" in page.inner_text("#k-flour-s") and "수분율 0.0%" in page.inner_text("#ingDerived"), page.inner_text("#k-flour-s"))
        ok("물 0% → 실제 g 0.0", page.inner_text("#ingBody .ing-row:nth-child(2) .p-kg").strip() == "0.0")
        page.click("#presets .pill[data-preset=saltbread-ok]")
        page.wait_for_timeout(250)

        page.fill("#ingBody .ing-row:nth-child(6) [data-f=pct]", "0")
        page.wait_for_timeout(300)
        ok("버터 0% → 버터비 절감", val(page, "#k-ingcost") == 8472 - 4320, page.inner_text("#k-ingcost"))
        page.click("#presets .pill[data-preset=saltbread-ok]")
        page.wait_for_timeout(250)

        # 스케일 방식 전환 flour → piece → flour
        page.select_option("#in-scaleMode", "piece")
        page.wait_for_timeout(350)
        ok("스케일 piece 전환 → 필드 전환", page.eval_on_selector("#field-flour", "e => getComputedStyle(e).display") == "none"
           and page.eval_on_selector("#field-piece", "e => getComputedStyle(e).display") != "none")
        ok("스케일 piece 전환 → 밀가루 2,966.3", page.inner_text("#k-flour").strip() == "2,966.3" and page.inner_text("#k-dough").strip() == "5,612.2", page.inner_text("#k-flour"))
        ok("스케일 piece 전환 → 판매 가능 97", val(page, "#k-pieces") == 97 and page.eval_on_selector("#in-targetPieces", "e => e.value") == "100")
        ok("스케일 piece 전환 → scaleDerived", page.inner_text("#scaleDerived").strip() == "목표 100개 × 55.0g = 5,500.0g → 로스 2.0% 보정 밀가루 2,966.3g · 총 반죽 5,612.2g → 100개", page.inner_text("#scaleDerived"))
        ok("스케일 piece 전환 → 토스트", "스케일 방식을 바꿨습니다" in page.inner_text("#toast"), page.inner_text("#toast"))
        ok("스케일 piece 전환 → 판정 적정", page.inner_text("#vbadgeText").strip() == "적정" and val(page, "#k-margin") == 66.1, page.inner_text("#k-margin"))
        page.select_option("#in-scaleMode", "flour")
        page.wait_for_timeout(350)
        ok("스케일 flour 복귀 → 밀가루 3,000.0", page.inner_text("#k-flour").strip() == "3,000.0"
           and page.eval_on_selector("#field-flour", "e => getComputedStyle(e).display") != "none"
           and page.eval_on_selector("#field-piece", "e => getComputedStyle(e).display") == "none")
        ok("스케일 flour 복귀 → 판정 적정", page.inner_text("#vbadgeText").strip() == "적정" and val(page, "#k-unitcost") == 682)

        page.fill("#in-targetFlourG", "6000")
        page.wait_for_timeout(300)
        ok("밀가루 6,000 → KPI 6,000/11,352", page.inner_text("#k-flour").strip() == "6,000.0" and page.inner_text("#k-dough").strip() == "11,352.0", page.inner_text("#k-dough"))
        ok("밀가루 6,000 → 판매 가능 195", val(page, "#k-pieces") == 195 and val(page, "#k-margin") == 77.9, page.inner_text("#k-pieces"))
        page.click("#presets .pill[data-preset=saltbread-ok]")
        page.wait_for_timeout(250)

        page.fill("#in-storePrice", "3000")
        page.wait_for_timeout(300)
        ok("매장 판매가 3,000 → 마진율 75.8%", val(page, "#k-margin") == 75.8 and val(page, "#k-batchprofit") == 220463, page.inner_text("#k-margin"))
        ok("매장 판매가 3,000 → 제목", page.inner_text("#vtitle").strip() == "마진율 75.8% · 목표 30.0% 이상 달성", page.inner_text("#vtitle"))
        page.click("#presets .pill[data-preset=saltbread-ok]")
        page.wait_for_timeout(250)

        page.fill("#in-storeCardFeePct", "5")
        page.wait_for_timeout(300)
        ok("카드 수수료 5% → 수수료 105원", page.inner_text("#b-fee").strip() == "105원 (5.0%)", page.inner_text("#b-fee"))
        ok("카드 수수료 5% → 마진율 62.5%", val(page, "#k-margin") == 62.5, page.inner_text("#k-margin"))
        page.click("#presets .pill[data-preset=saltbread-ok]")
        page.wait_for_timeout(250)

        page.fill("#in-packagingPerPiece", "200")
        page.wait_for_timeout(300)
        ok("포장비 200 → 개당 원가 782·마진 61.3%", val(page, "#k-unitcost") == 782 and val(page, "#k-margin") == 61.3, page.inner_text("#k-unitcost"))
        page.click("#presets .pill[data-preset=saltbread-ok]")
        page.wait_for_timeout(250)

        page.fill("#in-laborCostBatch", "60000")
        page.wait_for_timeout(300)
        ok("인건비 60,000 → 배치 원가 78,172", "78,172" in page.inner_text("#costQuickDerived"), page.inner_text("#costQuickDerived"))
        ok("인건비 60,000 → 개당 원가 806", val(page, "#k-unitcost") == 806, page.inner_text("#k-unitcost"))
        page.click("#presets .pill[data-preset=saltbread-ok]")
        page.wait_for_timeout(250)

        page.fill("#in-mixLoss", "10")
        page.wait_for_timeout(300)
        ok("반죽 로스 10% → 분할 92·판매 가능 89", "× 92개" in page.inner_text("#scaleDerived") and val(page, "#k-pieces") == 89, page.inner_text("#scaleDerived"))
        ok("반죽 로스 10% → bakeDerived", "판매 가능 89개(폐기 3개 3.3%)" in page.inner_text("#bakeDerived"), page.inner_text("#bakeDerived"))
        ok("반죽 로스 10% → 마진율 63.5%", val(page, "#k-margin") == 63.5, page.inner_text("#k-margin"))
        page.click("#presets .pill[data-preset=saltbread-ok]")
        page.wait_for_timeout(250)

        page.fill("#in-bakeLoss", "20")
        page.wait_for_timeout(300)
        ok("굽기 감량 20% → 완성 44.0g", val(page, "#k-weight") == 44 and "완성 44.0g/개" in page.inner_text("#bakeDerived"), page.inner_text("#k-weight"))
        page.click("#presets .pill[data-preset=saltbread-ok]")
        page.wait_for_timeout(250)

        page.fill("#in-defect", "10")
        page.wait_for_timeout(300)
        ok("폐기율 10% → 판매 가능 90·폐기 11", val(page, "#k-pieces") == 90 and "폐기 11개 10.9%" in page.inner_text("#bakeDerived"), page.inner_text("#bakeDerived"))
        ok("폐기율 10% → 판정 주의", page.inner_text("#vbadgeText").strip() == "주의" and page.inner_text("#vtitle").strip() == "불량·폐기율 10.9% · 목표 5.0% 초과", page.inner_text("#vtitle"))
        ok("폐기율 10% → 사유", "불량·폐기율 10.9% — 목표 5.0% 초과 (5.9%p)" in page.inner_text("#vReasons"), page.inner_text("#vReasons"))
        page.click("#presets .pill[data-preset=saltbread-ok]")
        page.wait_for_timeout(250)

        page.fill("#in-targetMargin", "70")
        page.wait_for_timeout(300)
        ok("목표 마진 70% → 주의", page.inner_text("#vbadgeText").strip() == "주의" and page.inner_text("#vtitle").strip() == "마진율 66.0% · 목표 70.0% 미달", page.inner_text("#vtitle"))
        ok("목표 마진 70% → 도달 판매가 2,379원", "목표 마진 도달 판매가 2,379원" in page.inner_text("#vsub"), page.inner_text("#vsub"))
        page.click("#presets .pill[data-preset=saltbread-ok]")
        page.wait_for_timeout(250)

        page.fill("#in-targetFoodCost", "3")
        page.wait_for_timeout(300)
        ok("목표 재료 원가율 3% → 주의", page.inner_text("#vbadgeText").strip() == "주의" and page.inner_text("#vtitle").strip() == "재료 원가율 4.2% · 목표 3.0% 초과", page.inner_text("#vtitle"))
        page.click("#presets .pill[data-preset=saltbread-ok]")
        page.wait_for_timeout(250)

        page.fill("#in-targetDefect", "2")
        page.wait_for_timeout(300)
        ok("목표 폐기율 2% → 주의", page.inner_text("#vbadgeText").strip() == "주의" and page.inner_text("#vtitle").strip() == "불량·폐기율 4.0% · 목표 2.0% 초과", page.inner_text("#vtitle"))
        page.click("#presets .pill[data-preset=saltbread-ok]")
        page.wait_for_timeout(250)

        page.fill("#in-deliveryCommissionPct", "20")
        page.wait_for_timeout(300)
        ok("배달 중개 20% → 채널 차트 배달앱 -7원", page.eval_on_selector("#channelChart rect.ch-bar[data-channel=delivery]", "e => e.getAttribute('data-net')") == "-7"
           and "neg" in page.eval_on_selector("#channelChart rect.ch-bar[data-channel=delivery]", "e => e.getAttribute('class')"),
           page.eval_on_selector("#channelChart rect.ch-bar[data-channel=delivery]", "e => e.getAttribute('data-net')"))
        page.click("#presets .pill[data-preset=saltbread-ok]")
        page.wait_for_timeout(250)

        page.fill("#in-avgPiecesPerOrder", "0")
        page.wait_for_timeout(300)
        ok("주문당 평균 개수 0 → 배달 수수료 320원", page.inner_text("#chTableBody tr.chrow:nth-child(2)").find("320") >= 0, page.inner_text("#chTableBody tr.chrow:nth-child(2)").replace("\n", " ")[:120])
        page.click("#presets .pill[data-preset=saltbread-ok]")
        page.wait_for_timeout(250)

        # 재료 추가·삭제
        page.click("#addOther")
        page.wait_for_timeout(200)
        ok("재료 추가 → 입력 행 8개", page.eval_on_selector_all("#ingBody .ing-row", "e => e.length") == 8)
        page.fill("#ingBody .ing-row:last-child [data-f=name]", "호두")
        page.fill("#ingBody .ing-row:last-child [data-f=pct]", "10")
        page.fill("#ingBody .ing-row:last-child [data-f=price]", "15000")
        page.wait_for_timeout(300)
        ok("호두 추가 → 실제 g 300.0", page.inner_text("#ingBody .ing-row:last-child .p-kg").strip() == "300.0")
        ok("호두 추가 → 재료비 12,972·총 반죽 5,976.0", val(page, "#k-ingcost") == 12972 and page.inner_text("#k-dough").strip() == "5,976.0", page.inner_text("#k-ingcost"))
        ok("호두 추가 → 판매 가능 102", val(page, "#k-pieces") == 102, page.inner_text("#k-pieces"))
        page.click("#ingBody .ing-row:last-child .p-del")
        page.wait_for_timeout(300)
        ok("호두 삭제 → 7행·재료비 8,472 복원", page.eval_on_selector_all("#ingBody .ing-row", "e => e.length") == 7 and val(page, "#k-ingcost") == 8472)

        # 밀가루 추가 → 밀가루 합계 200% → 삭제 복원
        page.click("#addFlour")
        page.wait_for_timeout(250)
        ok("밀가루 추가 → 8행·합계 200%", page.eval_on_selector_all("#ingBody .ing-row", "e => e.length") == 8
           and page.eval_on_selector("#ingBody .ing-row:last-child [data-f=kind]", "e => e.value") == "flour"
           and page.inner_text("#flourBadge").strip() == "밀가루 200.0% · 과대 +100.0%p", page.inner_text("#flourBadge"))
        ok("밀가루 추가 → 판정 주의", page.inner_text("#vbadgeText").strip() == "주의" and page.inner_text("#vtitle").strip() == "밀가루 배합비 합계 200.0% · 100% 기준과 다름", page.inner_text("#vtitle"))
        page.click("#ingBody .ing-row:last-child .p-del")
        page.wait_for_timeout(300)
        ok("밀가루 삭제 → 7행 복원", page.eval_on_selector_all("#ingBody .ing-row", "e => e.length") == 7 and page.inner_text("#vbadgeText").strip() == "적정")

        # 구분 변경 밀가루 → 기타 (밀가루 행 없음)
        page.select_option("#ingBody .ing-row:first-child [data-f=kind]", "other")
        page.wait_for_timeout(300)
        ok("밀가루 구분 기타 → 입력 대기", page.inner_text("#vbadgeText").strip() == "입력 대기"
           and page.inner_text("#vtitle").strip() == "밀가루(기준) 행을 추가하세요", page.inner_text("#vtitle"))
        ok("밀가루 행 없음 → badge bad", page.inner_text("#flourBadge").strip() == "밀가루 행 없음"
           and "bad" in page.eval_on_selector("#flourBadge", "e => e.className"), page.inner_text("#flourBadge"))
        page.click("#presets .pill[data-preset=saltbread-ok]")
        page.wait_for_timeout(250)

        # 밀가루 0 → 입력 대기
        page.fill("#in-targetFlourG", "0")
        page.wait_for_timeout(300)
        ok("밀가루 0 → 입력 대기", page.inner_text("#vbadgeText").strip() == "입력 대기" and page.inner_text("#vtitle").strip() == "밀가루 중량을 입력하세요", page.inner_text("#vtitle"))
        ok("밀가루 0 → none 클래스", "none" in page.eval_on_selector("#verdict", "e => e.className"))
        page.click("#presets .pill[data-preset=saltbread-ok]")
        page.wait_for_timeout(250)

        # 초기화 · 다시 계산 버튼
        page.fill("#in-storePrice", "9000")
        page.wait_for_timeout(250)
        page.click("#btnReset")
        page.wait_for_timeout(300)
        ok("프리셋 초기화 → 판매가 2,100 복원", page.eval_on_selector("#in-storePrice", "e => e.value") == "2100" and val(page, "#k-batchprofit") == 134473)
        page.click("#btnCalc")
        page.wait_for_timeout(300)
        ok("다시 계산 토스트", "다시 계산했습니다" in page.inner_text("#toast"), page.inner_text("#toast"))

        # 6. localStorage 저장·불러오기·삭제·새로고침 유지 (이름 있는 레시피)
        page.click("#presets .pill[data-preset=croissant-warn]")
        page.wait_for_timeout(250)
        page.click("#btnSaveSlot")
        page.wait_for_timeout(350)
        ok("저장 슬롯 1개", page.eval_on_selector_all("#slotList .slot", "e => e.length") == 1)
        slot_txt = page.inner_text("#slotList")
        ok("저장 슬롯 내용", "크루아상" in slot_txt and "배달앱" in slot_txt and "밀가루 1,801g" in slot_txt and "판매 가능 58개" in slot_txt
           and "마진율 17.4%" in slot_txt and "배치 순이익 +33,369원" in slot_txt and "주의" in slot_txt, slot_txt.replace("\n", " "))
        ok("저장 토스트", "저장했습니다" in page.inner_text("#toast"), page.inner_text("#toast"))
        ok("localStorage 저장됨", page.evaluate("!!localStorage.getItem('bakerycost-calc.slots.v1')"))
        page.click("#presets .pill[data-preset=financier-bad]")
        page.wait_for_timeout(250)
        ok("불러오기 전 P3", page.inner_text("#vbadgeText").strip() == "적자 위험", page.inner_text("#vbadgeText"))
        page.click("#slotList .slot button[data-act=load]")
        page.wait_for_timeout(400)
        ok("불러오기 원가 복원", val(page, "#k-unitcost") == 1052, page.inner_text("#k-unitcost"))
        ok("불러오기 판정·마진 복원", page.inner_text("#vbadgeText").strip() == "주의" and val(page, "#k-margin") == 17.4)
        ok("불러오기 프리셋 표시 복원", page.eval_on_selector("#presets .pill.on", "e => e.getAttribute('data-preset')") == "croissant-warn")
        ok("불러오기 채널 복원", page.eval_on_selector("#channelTabs .pill.on", "e => e.getAttribute('data-channel')") == "delivery")
        ok("불러오기 레시피 이름 복원", page.eval_on_selector("#in-recipeName", "e => e.value") == "크루아상"
           and page.eval_on_selector("#in-scaleMode", "e => e.value") == "piece"
           and page.eval_on_selector("#in-targetPieces", "e => e.value") == "60"
           and page.eval_on_selector_all("#ingBody .ing-row", "e => e.length") == 8)
        ok("불러오기 안내 문구", "불러온 레시피" in page.inner_text("#presetNote"), page.inner_text("#presetNote")[:80])
        # 이름 있는 레시피 저장
        page.fill("#in-recipeName", "내 크루아상")
        page.wait_for_timeout(250)
        page.click("#btnSaveSlot")
        page.wait_for_timeout(300)
        ok("이름 있는 레시피 저장 2개", page.eval_on_selector_all("#slotList .slot", "e => e.length") == 2
           and "내 크루아상" in page.inner_text("#slotList"), page.inner_text("#slotList")[:160])
        page.click("#slotList .slot:first-child button[data-act=del]")
        page.wait_for_timeout(300)
        ok("삭제 후 슬롯 1개", page.eval_on_selector_all("#slotList .slot", "e => e.length") == 1)
        page.reload(wait_until="load")
        page.wait_for_selector("#vbadgeText")
        page.wait_for_timeout(300)
        ok("새로고침 후 슬롯 유지", page.eval_on_selector_all("#slotList .slot", "e => e.length") == 1)
        ok("새로고침 후 초기 프리셋", val(page, "#k-unitcost") == 682 and page.inner_text("#vbadgeText").strip() == "적정")
        page.click("#slotList .slot button[data-act=load]")
        page.wait_for_timeout(350)
        ok("새로고침 후 불러오기", val(page, "#k-unitcost") == 1052 and page.inner_text("#vbadgeText").strip() == "주의"
           and page.eval_on_selector("#channelTabs .pill.on", "e => e.getAttribute('data-channel')") == "delivery")
        page.click("#slotList .slot button[data-act=del]")
        page.wait_for_timeout(300)
        ok("슬롯 전체 삭제", "저장한 레시피가 없습니다" in page.inner_text("#slotList"))

        # 7. CSV 내려받기 (프리셋 1)
        page.click("#presets .pill[data-preset=saltbread-ok]")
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
        ok("CSV 파일명", d.suggested_filename.startswith("bakerycost-calc_") and d.suggested_filename.endswith(".csv"), d.suggested_filename)
        ok("CSV 헤더", lines[0] == "구분,항목,베이커스(%),중량(g),단가(원/kg),금액(원),비고", lines[0])
        ok("CSV 21행", len(lines) == 21, len(lines))
        ok("CSV 레시피 행", "레시피,소금빵,,,,,스케일 밀가루 중량 기준 (g) · 수분율 68.0% · 전체 베이커스 189.2%" in raw)
        ok("CSV 강력분 행", "재료,강력분 (밀가루),100,3000,1100,3300,재료비 비중 39.0%" in raw)
        ok("CSV 버터 행", "재료,무염 버터 (기타),12,360,12000,4320,재료비 비중 51.0%" in raw)
        ok("CSV 합계 행", "합계,재료비,189.2,5676,,8472,개당 재료비 87원" in raw)
        ok("CSV 포장·인건비 행", "포장,포장비,,,,9700,개당 100원 × 판매 가능 97개" in raw and "인건비,인건비·오븐 전력비,,,,48000,배치 기준 · 개당 495원" in raw)
        ok("CSV 배치·개당 원가", "원가,배치 원가 합계,,,,66172,재료 + 포장 + 인건비" in raw and "원가,개당 원가,,,,682,재료 87 + 포장 100 + 인건 495" in raw)
        ok("CSV 수율 행", "수율,스케일,,5676,,,\"밀가루 3,000.0g · 로스 2.0% → 5,562.5g · 개당 반죽 55.0g\"" in raw
           and "수율,분할·판매 가능,,,,97,분할 101개 · 폐기 4개(4.0%) · 굽기 감량 12.0% → 완성 48.4g/개" in raw)
        ok("CSV 채널 3행", "채널,매장 직판 ★선택,,,,1386,\"판매가 2,100원 · 수수료 32원 · 마진율 66.0% · 원가율 32.5% · 배치 순이익 +134,473원 · 손익분기 32개 · 적정\"" in raw
           and "채널,배달앱,,,,248,\"판매가 2,500원 · 수수료 1,570원 · 마진율 9.9% · 원가율 27.3% · 배치 순이익 +24,038원 · 손익분기 72개 · 주의\"" in raw
           and "채널,카페 도매납품,,,,388,\"판매가 1,100원 · 수수료 30원 · 마진율 35.3% · 원가율 62.0% · 배치 순이익 +37,618원 · 손익분기 62개 · 적정\"" in raw)
        ok("CSV 판정", "판정,종합,,,,,\"적정 — 마진율 66.0% · 목표 30.0% 이상 달성 · 개당 순마진 +1,386원 · 원가율 32.5% · 배치 순이익 +134,473원 · 매장 직판\"" in raw)
        os.remove(cpath)
        ok("CSV 토스트", "CSV로 내려받았습니다" in page.inner_text("#toast"), page.inner_text("#toast"))
        page.click("#presets .pill[data-preset=financier-bad]")
        page.wait_for_timeout(250)
        with page.expect_download() as dl3:
            page.click("#btnCsv")
        d3 = dl3.value
        cpath3 = os.path.join(ROOT, "test-export3.csv")
        d3.save_as(cpath3)
        raw3 = open(cpath3, encoding="utf-8-sig").read()
        ok("CSV P3 21행", len([ln for ln in raw3.splitlines() if ln.strip()]) == 21)
        ok("CSV P3 도매 적자", "채널,카페 도매납품 ★선택,,,,-47,\"판매가 850원 · 수수료 30원 · 마진율 -5.6% · 원가율 102.0% · 배치 순이익 -4,060원 · 손익분기 91개 · 적자\"" in raw3)
        ok("CSV P3 판정", "판정,종합,,,,,적자 위험 — 개당 순마진 -47원 · 마진율 -5.6%" in raw3)
        os.remove(cpath3)

        # 8. 요약 복사
        page.click("#presets .pill[data-preset=saltbread-ok]")
        page.wait_for_timeout(250)
        page.click("#btnSummary")
        page.wait_for_timeout(350)
        clip = page.evaluate("navigator.clipboard.readText()")
        ok("요약 복사 헤더", clip.startswith("[베이커리 베이커스 퍼센트·실원가 요약 — BakeryCost Calc]"), clip[:60])
        ok("요약 복사 레시피·배치", "레시피: 소금빵 · 스케일: 밀가루 중량 기준 (g) · 수분율 68.0% · 전체 베이커스 189.2%" in clip
           and "배치 원가: 66,172원 (재료 8,472 + 포장 9,700 + 인건비·전력 48,000) · 개당 원가 682원" in clip, clip[:500])
        ok("요약 복사 선택 채널", "선택 채널: 매장 직판 · 판매가 2,100원 · 수수료 32원 · 개당 순마진 +1,386원 (66.0%) · 원가율 32.5% · 배치 순이익 +134,473원" in clip)
        ok("요약 복사 재료·채널", "- 무염 버터 [기타]: 12.00% · 360.0g · 12,000원/kg · 4,320원 (51.0%)" in clip
           and "매장 직판: 판매가 2,100원 · 수수료 32원 · 순마진 +1,386원 (66.0%) · 원가율 32.5% · 배치 +134,473원 · 손익분기 32개 ★선택" in clip)
        ok("요약 복사 판정·참고", "[판정] 적정 — 마진율 66.0% · 목표 30.0% 이상 달성" in clip and "※ 참고용 시뮬레이션" in clip)
        page.click("#presets .pill[data-preset=financier-bad]")
        page.wait_for_timeout(250)
        page.click("#btnSummary")
        page.wait_for_timeout(350)
        clip3 = page.evaluate("navigator.clipboard.readText()")
        ok("요약 복사 P3 적자", "[판정] 적자 위험 — 개당 순마진 -47원 · 마진율 -5.6%" in clip3
           and "사유: 개당 순마진 -47원 — 판매가 850원 < 개당 원가 867원 + 수수료 30원" in clip3, clip3[:300])

        # 9. 인쇄 CSS · PDF 1장 (P3 → P1)
        page.emulate_media(media="print")
        page.wait_for_timeout(250)
        ok("인쇄에서 입력 숨김", page.eval_on_selector(".inputs-panel", "e => getComputedStyle(e).display") == "none")
        ok("인쇄 제목 보임", page.eval_on_selector(".print-head", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 저장 패널 숨김", page.eval_on_selector("#btnSummary", "e => getComputedStyle(e.closest('.panel')).display") == "none")
        ok("인쇄에서 CTA 숨김", page.eval_on_selector(".cta-bar", "e => getComputedStyle(e).display") == "none")
        ok("인쇄에서 사유 칩 숨김", page.eval_on_selector("#vReasons", "e => getComputedStyle(e).display") == "none")
        ok("인쇄에서 채널 탭 숨김", page.eval_on_selector("#channelTabs", "e => getComputedStyle(e).display") == "none")
        ok("인쇄에서 차트 보임", page.eval_on_selector("#costChart", "e => getComputedStyle(e).display") != "none"
           and page.eval_on_selector("#channelChart", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 판정 보임", page.eval_on_selector("#verdict", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 법적 고지 보임", page.eval_on_selector(".print-legal", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 표 보임", page.eval_on_selector("#ingTable", "e => getComputedStyle(e).display") != "none"
           and page.eval_on_selector("#chTable", "e => getComputedStyle(e).display") != "none")
        ok("인쇄 머리 판정 P3", "적자 위험" in page.inner_text("#p-verdict"), page.inner_text("#p-verdict"))
        ok("인쇄 머리 제목 P3", "휘낭시에" in page.inner_text("#p-title") and "밀가루 1,000.0g" in page.inner_text("#p-title")
           and "카페 도매납품" in page.inner_text("#p-title"), page.inner_text("#p-title"))
        ok("인쇄 머리 요약 P3", "850" in page.inner_text("#p-summary") and "867" in page.inner_text("#p-summary")
           and "-47" in page.inner_text("#p-summary") and "-5.6%" in page.inner_text("#p-summary")
           and "-4,060" in page.inner_text("#p-summary"), page.inner_text("#p-summary"))
        ok("인쇄 진단 축약 안내", "상위 6건" in page.inner_text("#printMore") and "나머지 4건" in page.inner_text("#printMore"), page.inner_text("#printMore"))
        pdf3 = os.path.join(SHOT, "07-print-preset3.pdf")
        page.pdf(format="A4", print_background=True, path=pdf3)
        ok("인쇄 PDF P3 생성", os.path.getsize(pdf3) > 15000, os.path.getsize(pdf3))
        ok("인쇄 PDF P3 1장", pdf_pages(pdf3) == 1, pdf_pages(pdf3))

        page.emulate_media(media="screen")
        page.click("#presets .pill[data-preset=saltbread-ok]")
        page.wait_for_timeout(250)
        page.emulate_media(media="print")
        page.wait_for_timeout(250)
        ok("인쇄 머리 판정 P1", "적정" in page.inner_text("#p-verdict"), page.inner_text("#p-verdict"))
        ok("인쇄 머리 제목 P1", "소금빵" in page.inner_text("#p-title") and "밀가루 3,000.0g" in page.inner_text("#p-title")
           and "97개" in page.inner_text("#p-title") and "매장 직판" in page.inner_text("#p-title"), page.inner_text("#p-title"))
        ok("인쇄 머리 요약 P1", "2,100" in page.inner_text("#p-summary") and "682" in page.inner_text("#p-summary")
           and "+1,386" in page.inner_text("#p-summary") and "66.0%" in page.inner_text("#p-summary")
           and "+134,473" in page.inner_text("#p-summary"), page.inner_text("#p-summary"))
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
        ok("모바일 재료 행 7개", mob.eval_on_selector_all("#ingBody .ing-row", "e => e.length") == 7)
        ok("모바일 원가 차트 5세그", mob.eval_on_selector_all("#costChart rect.cost-seg", "e => e.length") == 5)
        ok("모바일 채널 차트 3막대", mob.eval_on_selector_all("#channelChart rect.ch-bar", "e => e.length") == 3)
        ok("모바일 채널 탭 3개", mob.eval_on_selector_all("#channelTabs .pill", "e => e.length") == 3)
        ok("모바일 CTA 바 보임", mob.eval_on_selector(".cta-bar", "e => e.getBoundingClientRect().height") > 40,
           mob.eval_on_selector(".cta-bar", "e => e.getBoundingClientRect().height"))
        ok("모바일 CTA 링크 2개", mob.eval_on_selector_all(".cta-bar a", "e => e.length") == 2)
        ok("본문이 CTA에 가리지 않음",
           mob.evaluate("""() => { const b=document.body; const bar=document.querySelector('.cta-bar');
              const pb=parseFloat(getComputedStyle(b).paddingBottom); return pb >= bar.getBoundingClientRect().height - 2; }"""))
        small = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('.btn, .pill, input[type=text], input[type=number], select, .slot-btn, .cta-bar a, .tdel, .row-add, .brand')];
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
        ok("모바일 재료 행 2줄 배치", mob.evaluate("""() => {
            const row = document.querySelector('#ingBody .ing-row');
            const name = row.querySelector('.p-name').getBoundingClientRect();
            const kind = row.querySelector('.p-kind').getBoundingClientRect();
            return kind.top > name.top + 10;
        }"""))
        mob.click("#presets .pill[data-preset=financier-bad]")
        mob.wait_for_timeout(350)
        ok("모바일 프리셋3 전환", mob.inner_text("#vbadgeText").strip() == "적자 위험" and val(mob, "#k-unitcost") == 867, mob.inner_text("#vbadgeText"))
        ok("모바일 프리셋3 후 가로 스크롤 없음", mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        ok("모바일 프리셋3 적자 세그", mob.eval_on_selector_all("#costChart rect.cost-seg[data-seg=loss]", "e => e.length") == 1)
        ok("모바일 프리셋3 음수 막대", mob.eval_on_selector_all("#channelChart rect.ch-bar.neg", "e => e.length") == 1)
        mob.click("#presets .pill[data-preset=saltbread-ok]")
        mob.wait_for_timeout(300)
        mob.click("#addOther")
        mob.wait_for_timeout(250)
        ok("모바일 재료 추가 8행", mob.eval_on_selector_all("#ingBody .ing-row", "e => e.length") == 8)
        ok("모바일 재료 추가 후 가로 스크롤 없음", mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        mob.fill("#ingBody .ing-row:last-child [data-f=name]", "모바일호두")
        mob.fill("#ingBody .ing-row:last-child [data-f=pct]", "5")
        mob.fill("#ingBody .ing-row:last-child [data-f=price]", "10000")
        mob.wait_for_timeout(300)
        ok("모바일 재료 추가 계산", val(mob, "#k-pieces") == 99 and val(mob, "#k-ingcost") == 8472 + 1500, mob.inner_text("#k-pieces") + " / " + mob.inner_text("#k-ingcost"))
        small2 = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('.btn, .pill, input[type=text], input[type=number], select, .slot-btn, .cta-bar a, .tdel, .row-add, .brand')];
          return els.filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
                    .map(e => ({t: e.tagName + ':' + (e.id || e.className), h: Math.round(e.getBoundingClientRect().height)}))
                    .filter(x => x.h < 44);
        }""")
        ok("모바일 재료 추가 후 터치 44px 유지", len(small2) == 0, small2[:5])
        mob.screenshot(path=os.path.join(SHOT, "08-mobile.png"), full_page=True)
        ok("모바일 콘솔 에러 0", len(merr) == 0, merr[:2])

        ok("page __errors 0", page.evaluate("window.__errors.length") == 0, page.evaluate("window.__errors"))
        ok("데스크톱 콘솔 에러 0", len(errors) == 0, errors[:3])
        browser.close()
finally:
    if srv:
        srv.terminate()

print("\nE2E %d/%d 통과" % (len([c for c in checks if c["pass"]]), len(checks)))
