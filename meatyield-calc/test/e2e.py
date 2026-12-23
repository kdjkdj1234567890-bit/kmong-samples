"""MeatYield Calc 실제 브라우저 E2E — Playwright(Chromium)
로컬 http 서버(또는 라이브 주소)에서 페이지를 열고 콘솔 에러 0, 1920px 가로 스크롤 0,
프리셋 3종(적정·주의·적자 위험) 전환, KPI·SVG 수율/매출 차트·정산표·진단,
입력 편집(지육·사입가·부대비용·목표 마진/로스·부위 수율/판매가/구분·추가/삭제·축종),
localStorage 저장/불러오기/삭제·새로고침 유지, CSV 내려받기, 요약 복사,
인쇄 CSS·PDF 1장, 390px 모바일 반응형(가로 스크롤 0·터치 44px·글자 16px)을 검증한다
사용: python3 test/e2e.py
      MYC_BASE=https://... python3 test/e2e.py   (라이브 주소 대상, 로컬 서버 기동 생략)
"""
import os, sys, re, time, subprocess, urllib.request
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("MYC_E2E_PORT", "8846"))
BASE = os.environ.get("MYC_BASE", "http://127.0.0.1:%d" % PORT)
SHOT = os.environ.get("MYC_SHOT_DIR", os.path.join(ROOT, "screenshots"))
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
if not os.environ.get("MYC_BASE"):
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
        ok("CTA 37종 문구", "37종" in page.inner_text(".cta-bar") and "37종" in page.inner_text(".cta-bar a.ghost"), page.inner_text(".cta-bar"))
        ok("lang=ko", page.evaluate("document.documentElement.lang") == "ko")
        ok("title", "MeatYield Calc" in page.title(), page.title())

        # 1. 초기 상태 — 프리셋 1 한돈 지육 · 적정
        ok("초기 판정 적정", page.inner_text("#vbadgeText").strip() == "적정", page.inner_text("#vbadgeText"))
        ok("초기 verdict 클래스 ok", page.eval_on_selector("#verdict", "e => e.className").strip() == "verdict ok", page.eval_on_selector("#verdict", "e => e.className"))
        ok("초기 판정 제목", page.inner_text("#vtitle").strip() == "실마진율 30.7% · 목표 28.0% 이상 달성", page.inner_text("#vtitle"))
        ok("초기 판정 부제", page.inner_text("#vsub").strip() == "실수익 +317,640원 · 로스율 20.0%(목표 20.0% 이내) · 수율 합계 100.0%", page.inner_text("#vsub"))
        ok("초기 vstat 원가 716,800", val(page, "#v-cost") == 716800, page.inner_text("#v-cost"))
        ok("초기 vstat 매출 1,034,440", val(page, "#v-revenue") == 1034440, page.inner_text("#v-revenue"))
        ok("초기 vstat 실수익 +317,640", val(page, "#v-profit") == 317640 and page.inner_text("#v-profit").strip().startswith("+"), page.inner_text("#v-profit"))
        ok("초기 사유 칩 3개", page.eval_on_selector_all("#vReasons .reason", "e => e.length") == 3)
        ok("초기 사유 칩 ok", page.eval_on_selector_all("#vReasons .reason", "els => els.every(e => e.className.indexOf('ok') >= 0)"))
        ok("초기 사유 칩 문구", "실마진율 30.7% — 목표 28.0% 이상 달성 (+2.7%p)" in page.inner_text("#vReasons"), page.inner_text("#vReasons")[:160])
        ok("초기 hero 실마진율 30.7%", page.inner_text("#h-margin").strip() == "30.7%", page.inner_text("#h-margin"))
        ok("초기 hero 매출", "1,034,440" in page.inner_text("#h-revenue"), page.inner_text("#h-revenue"))
        ok("초기 hero 실수익", "+317,640" in page.inner_text("#h-profit"), page.inner_text("#h-profit"))
        ok("초기 hero 판정", page.inner_text("#h-level").strip() == "적정", page.inner_text("#h-level"))
        ok("프리셋 3종", page.eval_on_selector_all("#presets .pill", "e => e.length") == 3)
        ok("현재 프리셋 표시", page.eval_on_selector("#presets .pill.on", "e => e.getAttribute('data-preset')") == "pork-ok")
        ok("프리셋 안내 문구", "한돈 지육 · 적정" in page.inner_text("#presetNote") and "실마진율 30.7%" in page.inner_text("#presetNote"), page.inner_text("#presetNote"))
        ok("초기 입력 조건", page.eval_on_selector("#in-species", "e => e.value") == "pork"
           and page.eval_on_selector("#in-carcassKg", "e => e.value") == "88"
           and page.eval_on_selector("#in-pricePerKg", "e => e.value") == "7100"
           and page.eval_on_selector("#in-extraCost", "e => e.value") == "92000"
           and page.eval_on_selector("#in-targetMargin", "e => e.value") == "28"
           and page.eval_on_selector("#in-targetLoss", "e => e.value") == "20")
        ok("초기 carcassDerived", page.inner_text("#carcassDerived").strip() == "지육 88.0kg × 7,100원 = 624,800원 + 부대비용 92,000원", page.inner_text("#carcassDerived"))
        ok("초기 costQuick 716,800원", "716,800" in page.inner_text("#costQuick"), page.inner_text("#costQuick"))
        ok("초기 targetDerived", page.inner_text("#targetDerived").strip() == "목표 마진 28.0% 도달 매출 995,556원 · 목표 단가 14,141원/kg", page.inner_text("#targetDerived"))
        ok("초기 targetPriceQuick 14,141원", "14,141" in page.inner_text("#targetPriceQuick"), page.inner_text("#targetPriceQuick"))
        ok("초기 부위 행 10개", page.eval_on_selector_all("#partBody .part-row", "e => e.length") == 10,
           page.eval_on_selector_all("#partBody .part-row", "e => e.length"))
        ok("첫 행 삼겹살", page.eval_on_selector("#partBody .part-row [data-f=name]", "e => e.value") == "삼겹살"
           and page.eval_on_selector("#partBody .part-row [data-f=kind]", "e => e.value") == "sale"
           and page.eval_on_selector("#partBody .part-row [data-f=yield]", "e => e.value") == "11"
           and page.eval_on_selector("#partBody .part-row [data-f=price]", "e => e.value") == "24000"
           and page.inner_text("#partBody .part-row .p-kg").strip() == "9.68")
        ok("로스 행 9 뼈·비계·근막", page.eval_on_selector("#partBody .part-row:nth-child(9) [data-f=name]", "e => e.value") == "뼈·비계·근막"
           and page.eval_on_selector("#partBody .part-row:nth-child(9) [data-f=kind]", "e => e.value") == "loss"
           and page.eval_on_selector("#partBody .part-row:nth-child(9) [data-f=yield]", "e => e.value") == "15"
           and page.inner_text("#partBody .part-row:nth-child(9) .p-kg").strip() == "13.20"
           and page.eval_on_selector("#partBody .part-row:nth-child(9) [data-f=price]", "e => e.disabled"))
        ok("로스 행 10 드립·폐기 로스", page.eval_on_selector("#partBody .part-row:nth-child(10) [data-f=name]", "e => e.value") == "드립·폐기 로스"
           and page.eval_on_selector("#partBody .part-row:nth-child(10) [data-f=yield]", "e => e.value") == "5"
           and page.inner_text("#partBody .part-row:nth-child(10) .p-kg").strip() == "4.40")
        ok("로스 행 is-loss 클래스", "is-loss" in page.eval_on_selector("#partBody .part-row:nth-child(9)", "e => e.className"))
        ok("초기 partDerived", page.inner_text("#partDerived").strip() == "판매 8종 70.4kg · 로스 2종 17.6kg → 수율 합계 100.0%", page.inner_text("#partDerived"))
        ok("초기 yieldBadge 정상", page.inner_text("#yieldBadge").strip() == "수율 합계 100.0% · 정상"
           and page.eval_on_selector("#yieldBadge", "e => e.className") == "chip ok", page.inner_text("#yieldBadge"))

        ok("초기 KPI 지육 88.0", val(page, "#k-carcass") == 88, page.inner_text("#k-carcass"))
        ok("초기 KPI 원가 716,800", val(page, "#k-cost") == 716800, page.inner_text("#k-cost"))
        ok("초기 KPI 매출 1,034,440", val(page, "#k-revenue") == 1034440, page.inner_text("#k-revenue"))
        ok("초기 KPI 실수익 +317,640", val(page, "#k-profit") == 317640 and page.inner_text("#k-profit").strip().startswith("+"), page.inner_text("#k-profit"))
        ok("초기 KPI 실마진율 30.7", val(page, "#k-margin") == 30.7, page.inner_text("#k-margin"))
        ok("초기 KPI 목표 28.0", val(page, "#k-target") == 28, page.inner_text("#k-target"))
        ok("초기 KPI 로스율 20.0", val(page, "#k-loss") == 20, page.inner_text("#k-loss"))
        ok("초기 KPI 판매 정육 70.4", val(page, "#k-sale") == 70.4, page.inner_text("#k-sale"))
        ok("초기 KPI 지육 설명", "한돈 지육" in page.inner_text("#k-carcass-s") and "7,100원" in page.inner_text("#k-carcass-s"), page.inner_text("#k-carcass-s"))
        ok("초기 KPI 원가 설명", "624,800" in page.inner_text("#k-cost-s") and "92,000" in page.inner_text("#k-cost-s"), page.inner_text("#k-cost-s"))
        ok("초기 KPI 매출 설명", "판매 8종" in page.inner_text("#k-revenue-s") and "70.4kg" in page.inner_text("#k-revenue-s"), page.inner_text("#k-revenue-s"))
        ok("초기 KPI 실마진율 설명", "목표 28.0% 대비 +2.7%p" in page.inner_text("#k-margin-s"), page.inner_text("#k-margin-s"))
        ok("초기 KPI 목표 설명", "도달 매출 995,556원" in page.inner_text("#k-target-s"), page.inner_text("#k-target-s"))
        ok("초기 KPI 로스 설명", "로스 17.6kg" in page.inner_text("#k-loss-s") and "목표 20.0% 이내" in page.inner_text("#k-loss-s"), page.inner_text("#k-loss-s"))
        ok("초기 KPI 판매 설명", "판매 수율 80.0%" in page.inner_text("#k-sale-s") and "판매 8부위" in page.inner_text("#k-sale-s"), page.inner_text("#k-sale-s"))
        ok("초기 KPI 실수익 hl", "hl" in page.eval_on_selector("#kpi-profit", "e => e.className"))
        ok("초기 KPI 실마진율 hl", "hl" in page.eval_on_selector("#kpi-margin", "e => e.className"))

        ok("초기 요약 수율", page.inner_text("#b-yield").strip() == "수율 합계 100.0% · 정상", page.inner_text("#b-yield"))
        ok("초기 요약 마진", page.inner_text("#b-margin").strip() == "30.7% / 28.0%", page.inner_text("#b-margin"))
        ok("초기 요약 중량", page.inner_text("#b-sale").strip() == "70.4kg / 로스 17.6kg", page.inner_text("#b-sale"))
        ok("초기 요약 가중평균", page.inner_text("#b-avg").strip() == "14,694원/kg", page.inner_text("#b-avg"))
        ok("초기 요약 손익분기", page.inner_text("#b-be").strip() == "10,182원/kg", page.inner_text("#b-be"))
        ok("초기 요약 목표 단가", page.inner_text("#b-targetPrice").strip() == "14,141원/kg", page.inner_text("#b-targetPrice"))
        ok("초기 요약 노트", "한돈 지육 (1마리 80~95kg)" in page.inner_text("#b-note") and "매출 1위 삼겹살 22.5%" in page.inner_text("#b-note"), page.inner_text("#b-note"))
        ok("초기 요약 산식", "예상 매출 1,034,440원" in page.inner_text("#b-rule") and "총 사입 원가 716,800원" in page.inner_text("#b-rule") and "30.7%" in page.inner_text("#b-rule") and "14,141원/kg" in page.inner_text("#b-rule"), page.inner_text("#b-rule"))

        # SVG 차트
        ok("수율 차트 세그먼트 10개", page.eval_on_selector_all("#mixChart rect.mix-seg", "e => e.length") == 10,
           page.eval_on_selector_all("#mixChart rect.mix-seg", "e => e.length"))
        ok("수율 차트 첫 세그먼트 삼겹살 11%", page.eval_on_selector("#mixChart rect.mix-seg", "e => e.getAttribute('data-name')") == "삼겹살"
           and float(page.eval_on_selector("#mixChart rect.mix-seg", "e => e.getAttribute('width')")) == 110,
           page.eval_on_selector("#mixChart rect.mix-seg", "e => e.getAttribute('width')"))
        ok("수율 차트 로스 세그먼트 2개", page.eval_on_selector_all("#mixChart rect.mix-seg[data-kind=loss]", "e => e.length") == 2)
        ok("수율 차트 로스 빗금 채움", page.eval_on_selector_all("#mixChart rect.mix-seg[data-kind=loss]", "els => els.every(e => (e.getAttribute('fill') || '').indexOf('lossHatch') >= 0)"))
        ok("수율 차트 미입력 구간 없음", page.eval_on_selector_all("#mixChart rect.mix-gap", "e => e.length") == 0)
        ok("수율 차트 타이틀 문구", "지육 88.0kg — 판매 70.4kg(80.0%) + 로스 17.6kg(20.0%)" in page.inner_text("#mixChart"), page.inner_text("#mixChart")[:120])
        ok("수율 차트 세그먼트 title", "삼겹살 11.0% · 9.68kg · 24,000원/kg" in page.eval_on_selector("#mixChart rect.mix-seg", "e => e.querySelector('title').textContent"),
           page.eval_on_selector("#mixChart rect.mix-seg", "e => e.querySelector('title').textContent"))
        ok("수율 차트 범례 10개", page.eval_on_selector_all("#mixLegend .lg", "e => e.length") == 10)
        _lg = page.inner_text("#mixLegend")
        ok("수율 차트 범례 문구", "삼겹살" in _lg and "11.0% · 9.7kg" in _lg and "뼈·비계·근막" in _lg and "15.0% · 13.2kg" in _lg, _lg[:200])
        ok("매출 차트 막대 8개", page.eval_on_selector_all("#revChart rect.rev-bar", "e => e.length") == 8,
           page.eval_on_selector_all("#revChart rect.rev-bar", "e => e.length"))
        ok("매출 차트 1위 삼겹살 최대폭", page.eval_on_selector("#revChart rect.rev-bar", "e => e.getAttribute('data-name')") == "삼겹살"
           and float(page.eval_on_selector("#revChart rect.rev-bar", "e => e.getAttribute('width')")) == 560,
           page.eval_on_selector("#revChart rect.rev-bar", "e => e.getAttribute('width')"))
        ok("매출 차트 금액·비중 문구", "232,320원 · 22.5%" in page.inner_text("#revChart") and "101,640원 · 9.8%" in page.inner_text("#revChart"), page.inner_text("#revChart")[:200])
        ok("차트 안내 문구", "100.0% 기준" in page.inner_text("#chartNote") and "매출순" in page.inner_text("#chartNote"), page.inner_text("#chartNote"))

        # 정산표
        ok("정산표 부위 행 10개", page.eval_on_selector_all("#partTableBody tr.res-row", "e => e.length") == 10)
        ok("정산표 합계 행 있음", page.eval_on_selector_all("#partTotalRow", "e => e.length") == 1)
        row1 = page.inner_text("#partTableBody tr.res-row:nth-child(1)")
        ok("정산표 첫 행 삼겹살", "삼겹살" in row1 and "판매" in row1 and "11.0" in row1 and "9.68" in row1 and "24,000" in row1 and "232,320" in row1 and "22.5%" in row1 and "10,182" in row1 and "14,141" in row1 and "+9,859원" in row1, row1)
        row9 = page.inner_text("#partTableBody tr.res-row:nth-child(9)")
        ok("정산표 로스 행", "뼈·비계·근막" in row9 and "로스" in row9 and "13.20" in row9 and "—" in row9, row9)
        tot = page.inner_text("#partTotalRow")
        ok("정산표 합계 행", "합계" in tot and "100.0" in tot and "88.00" in tot and "1,034,440" in tot and "10,182" in tot and "14,141" in tot and "적정" in tot, tot)
        ok("정산표 안내", "총 사입 원가 716,800원" in page.inner_text("#partNote") and "70.4kg" in page.inner_text("#partNote") and "10,182원/kg" in page.inner_text("#partNote") and "14,141원/kg" in page.inner_text("#partNote") and "목표 단가 미달 부위 4개" in page.inner_text("#partNote"), page.inner_text("#partNote"))

        # 진단
        ok("초기 진단 8건", page.eval_on_selector_all("#finds li", "e => e.length") == 8,
           page.eval_on_selector_all("#finds li", "e => e.length"))
        ok("초기 진단 첫 항목 warn", page.eval_on_selector("#finds li", "e => e.className").startswith("warn"),
           page.eval_on_selector("#finds li", "e => e.className"))
        finds1 = page.inner_text("#finds")
        ok("초기 진단 미달 부위", "목표 단가 미달 부위 4개 — 앞다리, 뒷다리, 돈갈비 외 1개" in finds1 and "합계 11,566원/kg 부족" in finds1, finds1[:300])
        ok("초기 진단 실마진율", "실마진율 30.7% — 목표 28.0% 이상 달성 (+2.7%p)" in finds1 and "실수익 +317,640원" in finds1)
        ok("초기 진단 로스·수율", "비식용 로스율 20.0% — 목표 20.0% 이내" in finds1 and "수율 합계 100.0% — 판매 80.0% + 로스 20.0%" in finds1)
        ok("초기 진단 매출기여·로스원가", "매출 기여 1위 삼겹살 — 232,320원 (22.5%)" in finds1 and "로스에 묻히는 원가 143,360원 — 총 사입 원가의 20.0%" in finds1)
        ok("초기 진단 목표매출", "목표 마진 28.0% 도달 매출 995,556원 — 현재 매출 1,034,440원 (+38,884원)" in finds1)
        ok("초기 저장 슬롯 비어 있음", "저장한 조건이 없습니다" in page.inner_text("#slotList"))
        page.screenshot(path=os.path.join(SHOT, "01-preset1-ok.png"), full_page=True)

        # 2. 프리셋 2 — 한돈 지육 · 주의
        page.click("#presets .pill[data-preset=pork-warn]")
        page.wait_for_timeout(300)
        ok("P2 판정 주의", page.inner_text("#vbadgeText").strip() == "주의", page.inner_text("#vbadgeText"))
        ok("P2 verdict 클래스 warn", "warn" in page.eval_on_selector("#verdict", "e => e.className"))
        ok("P2 판정 제목", page.inner_text("#vtitle").strip() == "실마진율 4.6% · 목표 28.0% 미달", page.inner_text("#vtitle"))
        ok("P2 판정 부제", page.inner_text("#vsub").strip() == "실수익 +34,200원 · 로스율 25.0%(목표 20.0% 초과) · 목표 도달 매출 대비 -241,600원", page.inner_text("#vsub"))
        ok("P2 vstat", val(page, "#v-cost") == 709200 and val(page, "#v-revenue") == 743400 and val(page, "#v-profit") == 34200)
        ok("P2 hero", page.inner_text("#h-margin").strip() == "4.6%" and page.inner_text("#h-level").strip() == "주의")
        ok("P2 사유 칩 2개", page.eval_on_selector_all("#vReasons .reason", "e => e.length") == 2)
        ok("P2 사유 박리", "실마진율 4.6% — 목표 28.0%보다 23.4%p 낮음 (박리)" in page.inner_text("#vReasons"), page.inner_text("#vReasons"))
        ok("P2 사유 로스", "비식용 로스율 25.0% — 목표 20.0% 초과 (5.0%p)" in page.inner_text("#vReasons"))
        ok("P2 입력 조건", page.eval_on_selector("#in-carcassKg", "e => e.value") == "84"
           and page.eval_on_selector("#in-pricePerKg", "e => e.value") == "7300"
           and page.eval_on_selector("#in-extraCost", "e => e.value") == "96000"
           and page.eval_on_selector("#in-targetMargin", "e => e.value") == "28"
           and page.eval_on_selector("#in-targetLoss", "e => e.value") == "20")
        ok("P2 부위 행 10개", page.eval_on_selector_all("#partBody .part-row", "e => e.length") == 10)
        ok("P2 첫 행 단가 19,000", page.eval_on_selector("#partBody .part-row [data-f=price]", "e => e.value") == "19000")
        ok("P2 로스 행 수율", page.eval_on_selector("#partBody .part-row:nth-child(9) [data-f=yield]", "e => e.value") == "17"
           and page.eval_on_selector("#partBody .part-row:nth-child(10) [data-f=yield]", "e => e.value") == "8")
        ok("P2 KPI", val(page, "#k-carcass") == 84 and val(page, "#k-cost") == 709200 and val(page, "#k-revenue") == 743400
           and val(page, "#k-profit") == 34200 and val(page, "#k-margin") == 4.6 and val(page, "#k-target") == 28
           and val(page, "#k-loss") == 25 and val(page, "#k-sale") == 63)
        ok("P2 KPI 실마진율 warn", "warn" in page.eval_on_selector("#kpi-margin", "e => e.className"))
        ok("P2 KPI 실수익 warn", "warn" in page.eval_on_selector("#kpi-profit", "e => e.className"))
        ok("P2 KPI 로스 warn", "warn" in page.eval_on_selector("#kpi-loss", "e => e.className"))
        ok("P2 요약", page.inner_text("#b-margin").strip() == "4.6% / 28.0%" and page.inner_text("#b-sale").strip() == "63.0kg / 로스 21.0kg"
           and page.inner_text("#b-avg").strip() == "11,800원/kg" and page.inner_text("#b-be").strip() == "11,257원/kg"
           and page.inner_text("#b-targetPrice").strip() == "15,635원/kg")
        ok("P2 수율 차트 10세그", page.eval_on_selector_all("#mixChart rect.mix-seg", "e => e.length") == 10)
        ok("P2 매출 차트 8막대·1위 문구", page.eval_on_selector_all("#revChart rect.rev-bar", "e => e.length") == 8 and "159,600원 · 21.5%" in page.inner_text("#revChart"))
        ok("P2 정산표 안내 5개", "목표 단가 미달 부위 5개" in page.inner_text("#partNote"), page.inner_text("#partNote"))
        ok("P2 진단 첫 항목 warn", page.eval_on_selector("#finds li", "e => e.className").startswith("warn"))
        finds2 = page.inner_text("#finds")
        ok("P2 진단 문구", "실마진율 4.6% — 목표 28.0%보다 23.4%p 낮음 (박리)" in finds2 and "비식용 로스율 25.0% — 목표 20.0% 초과 (5.0%p)" in finds2
           and "수율 합계 100.0% — 판매 75.0% + 로스 25.0%" in finds2 and "목표 단가 미달 부위 5개 — 앞다리, 뒷다리, 돈갈비 외 2개" in finds2, finds2[:400])
        page.screenshot(path=os.path.join(SHOT, "02-preset2-warn.png"), full_page=True)

        # 3. 프리셋 3 — 한우 반마리 · 적자 위험
        page.click("#presets .pill[data-preset=hanwoo-half-bad]")
        page.wait_for_timeout(300)
        ok("P3 판정 적자 위험", page.inner_text("#vbadgeText").strip() == "적자 위험", page.inner_text("#vbadgeText"))
        ok("P3 verdict 클래스 bad", "bad" in page.eval_on_selector("#verdict", "e => e.className"))
        ok("P3 판정 제목", page.inner_text("#vtitle").strip() == "실수익 -320,350원 · 실마진율 -10.0%", page.inner_text("#vtitle"))
        ok("P3 판정 부제", page.inner_text("#vsub").strip() == "총 사입 원가 3,537,500원 > 예상 매출 3,217,150원 · 로스율 30.0%(목표 25.0% 초과) · 수율 합계 100.0%", page.inner_text("#vsub"))
        ok("P3 vstat", val(page, "#v-cost") == 3537500 and val(page, "#v-revenue") == 3217150 and val(page, "#v-profit") == -320350)
        ok("P3 hero", page.inner_text("#h-margin").strip() == "-10.0%" and page.inner_text("#h-level").strip() == "적자 위험")
        ok("P3 사유 칩 3개", page.eval_on_selector_all("#vReasons .reason", "e => e.length") == 3)
        ok("P3 사유 첫 bad", "bad" in page.eval_on_selector("#vReasons .reason", "e => e.className")
           and "총 사입 원가 3,537,500원 > 예상 매출 3,217,150원 — 320,350원 적자" in page.inner_text("#vReasons"), page.inner_text("#vReasons")[:200])
        ok("P3 입력 조건", page.eval_on_selector("#in-species", "e => e.value") == "hanwoo-half"
           and page.eval_on_selector("#in-carcassKg", "e => e.value") == "185"
           and page.eval_on_selector("#in-pricePerKg", "e => e.value") == "17500"
           and page.eval_on_selector("#in-extraCost", "e => e.value") == "300000"
           and page.eval_on_selector("#in-targetMargin", "e => e.value") == "30"
           and page.eval_on_selector("#in-targetLoss", "e => e.value") == "25")
        ok("P3 부위 행 12개", page.eval_on_selector_all("#partBody .part-row", "e => e.length") == 12)
        ok("P3 첫 행 등심", page.eval_on_selector("#partBody .part-row [data-f=name]", "e => e.value") == "등심"
           and page.eval_on_selector("#partBody .part-row [data-f=yield]", "e => e.value") == "8"
           and page.inner_text("#partBody .part-row .p-kg").strip() == "14.80"
           and page.eval_on_selector("#partBody .part-row [data-f=price]", "e => e.value") == "55000")
        ok("P3 로스 행 2개", page.eval_on_selector_all("#partBody .part-row .is-loss, #partBody .part-row.is-loss", "e => e.length") == 2)
        ok("P3 KPI", val(page, "#k-carcass") == 185 and val(page, "#k-cost") == 3537500 and val(page, "#k-revenue") == 3217150
           and val(page, "#k-profit") == -320350 and val(page, "#k-margin") == -10 and val(page, "#k-target") == 30
           and val(page, "#k-loss") == 30 and val(page, "#k-sale") == 129.5)
        ok("P3 KPI bad·warn", "bad" in page.eval_on_selector("#kpi-profit", "e => e.className")
           and "bad" in page.eval_on_selector("#kpi-margin", "e => e.className")
           and "warn" in page.eval_on_selector("#kpi-loss", "e => e.className"))
        ok("P3 요약", page.inner_text("#b-yield").strip() == "수율 합계 100.0% · 정상"
           and page.inner_text("#b-margin").strip() == "-10.0% / 30.0%"
           and page.inner_text("#b-sale").strip() == "129.5kg / 로스 55.5kg"
           and page.inner_text("#b-avg").strip() == "24,843원/kg"
           and page.inner_text("#b-be").strip() == "27,317원/kg"
           and page.inner_text("#b-targetPrice").strip() == "39,024원/kg")
        ok("P3 수율 차트 12세그", page.eval_on_selector_all("#mixChart rect.mix-seg", "e => e.length") == 12)
        ok("P3 로스 세그먼트 2개", page.eval_on_selector_all("#mixChart rect.mix-seg[data-kind=loss]", "e => e.length") == 2)
        ok("P3 매출 차트 10막대", page.eval_on_selector_all("#revChart rect.rev-bar", "e => e.length") == 10)
        ok("P3 매출 차트 1위 등심", page.eval_on_selector("#revChart rect.rev-bar", "e => e.getAttribute('data-name')") == "등심"
           and "814,000원 · 25.3%" in page.inner_text("#revChart"))
        ok("P3 정산표 12행", page.eval_on_selector_all("#partTableBody tr.res-row", "e => e.length") == 12)
        ok("P3 정산표 안내 7개", "목표 단가 미달 부위 7개" in page.inner_text("#partNote"), page.inner_text("#partNote"))
        ok("P3 진단 첫 항목 bad", page.eval_on_selector("#finds li", "e => e.className").startswith("bad"))
        finds3 = page.inner_text("#finds")
        ok("P3 진단 문구", "실마진율 -10.0% — 적자 320,350원" in finds3 and "비식용 로스율 30.0% — 목표 25.0% 초과 (5.0%p)" in finds3
           and "목표 단가 미달 부위 7개 — 목심, 앞다리, 우둔 외 4개" in finds3 and "매출 기여 1위 등심 — 814,000원 (25.3%)" in finds3, finds3[:400])
        page.screenshot(path=os.path.join(SHOT, "03-preset3-bad.png"), full_page=True)

        # 4. 입력 편집 동작 — 프리셋 1로 복귀
        page.click("#presets .pill[data-preset=pork-ok]")
        page.wait_for_timeout(250)
        ok("프리셋 복귀 적정", page.inner_text("#vbadgeText").strip() == "적정" and val(page, "#k-cost") == 716800)

        # 삼겹살 판매가 수정 → 매출·실수익·실마진율 재계산
        page.fill("#partBody .part-row:first-child [data-f=price]", "30000")
        page.wait_for_timeout(300)
        ok("삼겹살 30,000 → 매출 1,092,520", val(page, "#k-revenue") == 1092520, page.inner_text("#k-revenue"))
        ok("삼겹살 30,000 → 실수익 375,720", val(page, "#k-profit") == 375720, page.inner_text("#k-profit"))
        ok("삼겹살 30,000 → 실마진율 34.4%", val(page, "#k-margin") == 34.4, page.inner_text("#k-margin"))
        ok("삼겹살 30,000 → 제목", page.inner_text("#vtitle").strip() == "실마진율 34.4% · 목표 28.0% 이상 달성", page.inner_text("#vtitle"))
        ok("삼겹살 30,000 → 정산표 매출", "290,400" in page.inner_text("#partTableBody tr.res-row:nth-child(1)"), page.inner_text("#partTableBody tr.res-row:nth-child(1)"))
        page.click("#presets .pill[data-preset=pork-ok]")
        page.wait_for_timeout(250)

        # 로스 수율 15→20 (합계 105 과대)
        page.fill("#partBody .part-row:nth-child(9) [data-f=yield]", "20")
        page.wait_for_timeout(300)
        ok("로스 수율 20 → 수율 합계 105", "수율 합계 105.0%" in page.inner_text("#partDerived"), page.inner_text("#partDerived"))
        ok("로스 수율 20 → yieldBadge warn", page.inner_text("#yieldBadge").strip() == "수율 합계 105.0% · 과대 +5.0%p"
           and "warn" in page.eval_on_selector("#yieldBadge", "e => e.className"), page.inner_text("#yieldBadge"))
        ok("로스 수율 20 → 판정 주의", page.inner_text("#vbadgeText").strip() == "주의" and page.inner_text("#vtitle").strip() == "로스율 25.0% · 목표 20.0% 초과", page.inner_text("#vtitle"))
        ok("로스 수율 20 → 사유 과대", "수율 합계 105.0% — 100%보다 5.0%p 과대 입력" in page.inner_text("#vReasons"), page.inner_text("#vReasons"))
        ok("로스 수율 20 → p-kg 17.60", page.inner_text("#partBody .part-row:nth-child(9) .p-kg").strip() == "17.60")
        ok("수율 105 → 100% 기준선 표시", page.eval_on_selector_all("#mixChart line", "e => e.length") == 1)
        ok("수율 105 → 미입력 구간 없음", page.eval_on_selector_all("#mixChart rect.mix-gap", "e => e.length") == 0)
        page.click("#presets .pill[data-preset=pork-ok]")
        page.wait_for_timeout(250)

        # 판매 수율 11→12 (합계 101 과대, 로스는 목표 이내)
        page.fill("#partBody .part-row:first-child [data-f=yield]", "12")
        page.wait_for_timeout(300)
        ok("삼겹 수율 12 → yieldBadge 과대 1%p", page.inner_text("#yieldBadge").strip() == "수율 합계 101.0% · 과대 +1.0%p", page.inner_text("#yieldBadge"))
        ok("삼겹 수율 12 → 제목 과대", page.inner_text("#vtitle").strip() == "수율 합계 101.0% · 100% 초과(과대)", page.inner_text("#vtitle"))
        ok("삼겹 수율 12 → p-kg 10.56", page.inner_text("#partBody .part-row:first-child .p-kg").strip() == "10.56")
        page.click("#presets .pill[data-preset=pork-ok]")
        page.wait_for_timeout(250)

        # 드립 로스 행 삭제 → 합계 95 부족
        page.click("#partBody .part-row:nth-child(10) .p-del")
        page.wait_for_timeout(300)
        ok("로스 행 삭제 → 입력 행 9개", page.eval_on_selector_all("#partBody .part-row", "e => e.length") == 9)
        ok("로스 행 삭제 → yieldBadge 부족", page.inner_text("#yieldBadge").strip() == "수율 합계 95.0% · 부족 -5.0%p"
           and "warn" in page.eval_on_selector("#yieldBadge", "e => e.className"), page.inner_text("#yieldBadge"))
        ok("로스 행 삭제 → 제목 부족", page.inner_text("#vtitle").strip() == "수율 합계 95.0% · 100% 미만(부족)", page.inner_text("#vtitle"))
        ok("로스 행 삭제 → 미입력 구간 1개", page.eval_on_selector_all("#mixChart rect.mix-gap", "e => e.length") == 1)
        ok("로스 행 삭제 → 미입력 문구", "미입력 5.0%" in page.inner_text("#mixChart"), page.inner_text("#mixChart")[:160])
        page.click("#presets .pill[data-preset=pork-ok]")
        page.wait_for_timeout(250)

        # 지육 중량 88→100
        page.fill("#in-carcassKg", "100")
        page.wait_for_timeout(300)
        ok("지육 100 → 총 원가 802,000", val(page, "#k-cost") == 802000, page.inner_text("#k-cost"))
        ok("지육 100 → 매출 1,175,500", val(page, "#k-revenue") == 1175500, page.inner_text("#k-revenue"))
        ok("지육 100 → 실수익 373,500", val(page, "#k-profit") == 373500, page.inner_text("#k-profit"))
        ok("지육 100 → KPI 100.0kg·판매 80.0", val(page, "#k-carcass") == 100 and val(page, "#k-sale") == 80, page.inner_text("#k-carcass") + "/" + page.inner_text("#k-sale"))
        ok("지육 100 → 삼겹 p-kg 11.00", page.inner_text("#partBody .part-row:first-child .p-kg").strip() == "11.00")
        ok("지육 100 → carcassDerived", "지육 100.0kg × 7,100원 = 710,000원 + 부대비용 92,000원" in page.inner_text("#carcassDerived"), page.inner_text("#carcassDerived"))
        page.click("#presets .pill[data-preset=pork-ok]")
        page.wait_for_timeout(250)

        # kg당 사입가 8,000 → 주의
        page.fill("#in-pricePerKg", "8000")
        page.wait_for_timeout(300)
        ok("사입가 8,000 → 총 원가 796,000", val(page, "#k-cost") == 796000, page.inner_text("#k-cost"))
        ok("사입가 8,000 → 실마진율 23.1%", val(page, "#k-margin") == 23.1, page.inner_text("#k-margin"))
        ok("사입가 8,000 → 판정 주의", page.inner_text("#vbadgeText").strip() == "주의" and page.inner_text("#vtitle").strip() == "실마진율 23.1% · 목표 28.0% 미달", page.inner_text("#vtitle"))
        page.click("#presets .pill[data-preset=pork-ok]")
        page.wait_for_timeout(250)

        # 부대비용 200,000 → 주의
        page.fill("#in-extraCost", "200000")
        page.wait_for_timeout(300)
        ok("부대비용 200,000 → 총 원가 824,800", val(page, "#k-cost") == 824800, page.inner_text("#k-cost"))
        ok("부대비용 200,000 → 실마진율 20.3%", val(page, "#k-margin") == 20.3, page.inner_text("#k-margin"))
        ok("부대비용 200,000 → 판정 주의", page.inner_text("#vbadgeText").strip() == "주의" and page.inner_text("#vtitle").strip() == "실마진율 20.3% · 목표 28.0% 미달", page.inner_text("#vtitle"))
        page.click("#presets .pill[data-preset=pork-ok]")
        page.wait_for_timeout(250)

        # 목표 마진율 28→35 → 주의, 목표 단가 상승
        page.fill("#in-targetMargin", "35")
        page.wait_for_timeout(300)
        ok("목표 마진 35 → KPI 35.0", val(page, "#k-target") == 35, page.inner_text("#k-target"))
        ok("목표 마진 35 → 판정 주의", page.inner_text("#vbadgeText").strip() == "주의" and page.inner_text("#vtitle").strip() == "실마진율 30.7% · 목표 35.0% 미달", page.inner_text("#vtitle"))
        ok("목표 마진 35 → 요약", page.inner_text("#b-margin").strip() == "30.7% / 35.0%" and page.inner_text("#b-targetPrice").strip() == "15,664원/kg", page.inner_text("#b-margin") + " / " + page.inner_text("#b-targetPrice"))
        page.click("#presets .pill[data-preset=pork-ok]")
        page.wait_for_timeout(250)

        # 목표 로스율 15 → 로스 초과 주의
        page.fill("#in-targetLoss", "15")
        page.wait_for_timeout(300)
        ok("목표 로스 15 → 판정 주의", page.inner_text("#vbadgeText").strip() == "주의" and page.inner_text("#vtitle").strip() == "로스율 20.0% · 목표 15.0% 초과", page.inner_text("#vtitle"))
        page.click("#presets .pill[data-preset=pork-ok]")
        page.wait_for_timeout(250)

        # 판매 부위 추가 → 수율 과대 → 삭제 복원
        page.click("#addSale")
        page.wait_for_timeout(200)
        ok("판매 부위 추가 → 입력 행 11개", page.eval_on_selector_all("#partBody .part-row", "e => e.length") == 11)
        page.fill("#partBody .part-row:last-child [data-f=name]", "테스트부위")
        page.fill("#partBody .part-row:last-child [data-f=yield]", "5")
        page.fill("#partBody .part-row:last-child [data-f=price]", "10000")
        page.wait_for_timeout(300)
        ok("테스트부위 추가 → 합계 105", "수율 합계 105.0%" in page.inner_text("#partDerived"), page.inner_text("#partDerived"))
        ok("테스트부위 추가 → 판매 9종", "판매 9종" in page.inner_text("#partDerived"))
        ok("테스트부위 추가 → p-kg 4.40", page.inner_text("#partBody .part-row:last-child .p-kg").strip() == "4.40")
        ok("테스트부위 추가 → 매출 반영", val(page, "#k-revenue") == 1034440 + 4.4 * 10000, page.inner_text("#k-revenue"))
        page.click("#partBody .part-row:last-child .p-del")
        page.wait_for_timeout(300)
        ok("테스트부위 삭제 → 10행 복원", page.eval_on_selector_all("#partBody .part-row", "e => e.length") == 10)
        ok("테스트부위 삭제 → 적정 복원", page.inner_text("#vbadgeText").strip() == "적정" and val(page, "#k-revenue") == 1034440)

        # 로스 행 추가 → 수율 과대 → 삭제 복원
        page.click("#addLoss")
        page.wait_for_timeout(200)
        ok("로스 행 추가 → 11행", page.eval_on_selector_all("#partBody .part-row", "e => e.length") == 11)
        ok("로스 행 추가 → 기본 이름 새 로스", page.eval_on_selector("#partBody .part-row:last-child [data-f=name]", "e => e.value") == "새 로스"
           and page.eval_on_selector("#partBody .part-row:last-child [data-f=kind]", "e => e.value") == "loss"
           and page.eval_on_selector("#partBody .part-row:last-child [data-f=price]", "e => e.disabled"))
        page.fill("#partBody .part-row:last-child [data-f=yield]", "10")
        page.wait_for_timeout(300)
        ok("로스 행 추가 → 합계 110", "수율 합계 110.0%" in page.inner_text("#partDerived") and "warn" in page.eval_on_selector("#yieldBadge", "e => e.className"), page.inner_text("#partDerived"))
        ok("로스 행 추가 → 판정 주의", page.inner_text("#vbadgeText").strip() == "주의")
        page.click("#partBody .part-row:last-child .p-del")
        page.wait_for_timeout(300)
        ok("로스 행 삭제 → 10행 복원", page.eval_on_selector_all("#partBody .part-row", "e => e.length") == 10)

        # 구분 변경 판매→로스
        page.select_option("#partBody .part-row:first-child [data-f=kind]", "loss")
        page.wait_for_timeout(300)
        ok("삼겹살 구분 로스 → 판매가 비활성", page.eval_on_selector("#partBody .part-row:first-child [data-f=price]", "e => e.disabled"))
        ok("삼겹살 구분 로스 → 매출 감소", val(page, "#k-revenue") == 1034440 - 232320, page.inner_text("#k-revenue"))
        ok("삼겹살 구분 로스 → 판정 주의", page.inner_text("#vbadgeText").strip() == "주의" and "실마진율 10.6%" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        page.click("#presets .pill[data-preset=pork-ok]")
        page.wait_for_timeout(250)

        # 지육 중량 0 → 입력 대기
        page.fill("#in-carcassKg", "0")
        page.wait_for_timeout(300)
        ok("지육 0 → 입력 대기", page.inner_text("#vbadgeText").strip() == "입력 대기", page.inner_text("#vbadgeText"))
        ok("지육 0 → 제목", page.inner_text("#vtitle").strip() == "지육 중량을 입력하세요", page.inner_text("#vtitle"))
        ok("지육 0 → none 클래스", "none" in page.eval_on_selector("#verdict", "e => e.className"))
        ok("지육 0 → KPI 지육 0", val(page, "#k-carcass") == 0 and val(page, "#k-revenue") == 0)
        page.click("#presets .pill[data-preset=pork-ok]")
        page.wait_for_timeout(250)

        # 축종 변경 → 템플릿
        page.select_option("#in-species", "hanwoo")
        page.wait_for_timeout(350)
        ok("축종 한우 → 입력 390/16500/520000", page.eval_on_selector("#in-carcassKg", "e => e.value") == "390"
           and page.eval_on_selector("#in-pricePerKg", "e => e.value") == "16500"
           and page.eval_on_selector("#in-extraCost", "e => e.value") == "520000"
           and page.eval_on_selector("#in-targetMargin", "e => e.value") == "22"
           and page.eval_on_selector("#in-targetLoss", "e => e.value") == "30")
        ok("축종 한우 → 행 12개·판정 적정", page.eval_on_selector_all("#partBody .part-row", "e => e.length") == 12
           and page.inner_text("#vbadgeText").strip() == "적정"
           and page.inner_text("#vtitle").strip() == "실마진율 23.7% · 목표 22.0% 이상 달성", page.inner_text("#vtitle"))
        ok("축종 한우 → 프리셋 해제·안내", page.eval_on_selector_all("#presets .pill.on", "e => e.length") == 0
           and "한우 지육" in page.inner_text("#presetNote") and "템플릿" in page.inner_text("#presetNote"), page.inner_text("#presetNote"))
        ok("축종 한우 → 토스트", "축종 템플릿을 불러왔습니다" in page.inner_text("#toast"), page.inner_text("#toast"))
        page.select_option("#in-species", "import-pork")
        page.wait_for_timeout(350)
        ok("축종 수입 돈육 → 25kg·8행·적정 22.5%", page.eval_on_selector("#in-carcassKg", "e => e.value") == "25"
           and page.eval_on_selector_all("#partBody .part-row", "e => e.length") == 8
           and page.inner_text("#vbadgeText").strip() == "적정"
           and page.inner_text("#vtitle").strip() == "실마진율 22.5% · 목표 22.0% 이상 달성", page.inner_text("#vtitle"))
        page.select_option("#in-species", "partial")
        page.wait_for_timeout(350)
        ok("축종 부분육 → 50kg·5행·적정 25.5%", page.eval_on_selector("#in-carcassKg", "e => e.value") == "50"
           and page.eval_on_selector_all("#partBody .part-row", "e => e.length") == 5
           and page.inner_text("#vtitle").strip() == "실마진율 25.5% · 목표 25.0% 이상 달성", page.inner_text("#vtitle"))
        page.select_option("#in-species", "hanwoo-half")
        page.wait_for_timeout(350)
        ok("축종 한우 반마리 → 적자 위험", page.eval_on_selector("#in-carcassKg", "e => e.value") == "185"
           and page.inner_text("#vbadgeText").strip() == "적자 위험", page.inner_text("#vbadgeText"))
        page.click("#presets .pill[data-preset=pork-ok]")
        page.wait_for_timeout(250)
        ok("프리셋으로 축종 복귀", page.eval_on_selector("#in-species", "e => e.value") == "pork" and val(page, "#k-cost") == 716800)

        # 초기화 · 다시 계산 버튼
        page.fill("#in-pricePerKg", "9000")
        page.wait_for_timeout(250)
        page.click("#btnReset")
        page.wait_for_timeout(300)
        ok("프리셋 초기화 → 사입가 7,100 복원", page.eval_on_selector("#in-pricePerKg", "e => e.value") == "7100" and val(page, "#k-cost") == 716800)
        page.click("#btnCalc")
        page.wait_for_timeout(300)
        ok("다시 계산 토스트", "다시 계산했습니다" in page.inner_text("#toast"), page.inner_text("#toast"))

        # 5. localStorage 저장·불러오기·삭제·새로고침 유지
        page.click("#presets .pill[data-preset=pork-warn]")
        page.wait_for_timeout(250)
        page.click("#btnSaveSlot")
        page.wait_for_timeout(350)
        ok("저장 슬롯 1개", page.eval_on_selector_all("#slotList .slot", "e => e.length") == 1)
        slot_txt = page.inner_text("#slotList")
        ok("저장 슬롯 내용", "한돈 지육 · 주의" in slot_txt and "지육 84.0kg" in slot_txt and "실마진율 4.6%" in slot_txt
           and "실수익 +34,200원" in slot_txt and "주의" in slot_txt, slot_txt)
        ok("저장 토스트", "저장했습니다" in page.inner_text("#toast"), page.inner_text("#toast"))
        ok("localStorage 저장됨", page.evaluate("!!localStorage.getItem('meatyield-calc.slots.v1')"))
        page.click("#presets .pill[data-preset=hanwoo-half-bad]")
        page.wait_for_timeout(250)
        ok("불러오기 전 P3", page.inner_text("#vbadgeText").strip() == "적자 위험", page.inner_text("#vbadgeText"))
        page.click("#slotList .slot button[data-act=load]")
        page.wait_for_timeout(400)
        ok("불러오기 원가 복원", val(page, "#k-cost") == 709200, page.inner_text("#k-cost"))
        ok("불러오기 판정 복원 주의", page.inner_text("#vbadgeText").strip() == "주의" and val(page, "#k-margin") == 4.6)
        ok("불러오기 프리셋 표시 복원", page.eval_on_selector("#presets .pill.on", "e => e.getAttribute('data-preset')") == "pork-warn")
        ok("불러오기 안내 문구", "불러온 조건" in page.inner_text("#presetNote"), page.inner_text("#presetNote"))
        ok("불러오기 후 입력·행 복원", page.eval_on_selector("#in-carcassKg", "e => e.value") == "84"
           and page.eval_on_selector_all("#partBody .part-row", "e => e.length") == 10
           and page.eval_on_selector("#in-species", "e => e.value") == "pork")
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
        ok("새로고침 후 초기 프리셋", val(page, "#k-cost") == 716800 and page.inner_text("#vbadgeText").strip() == "적정")
        page.click("#slotList .slot button[data-act=load]")
        page.wait_for_timeout(350)
        ok("새로고침 후 불러오기", val(page, "#k-cost") == 709200 and page.inner_text("#vbadgeText").strip() == "주의")
        page.click("#slotList .slot button[data-act=del]")
        page.wait_for_timeout(300)
        ok("슬롯 전체 삭제", "저장한 조건이 없습니다" in page.inner_text("#slotList"))

        # 6. CSV 내려받기 (프리셋 1)
        page.click("#presets .pill[data-preset=pork-ok]")
        page.wait_for_timeout(250)
        with page.expect_download() as dl:
            page.click("#btnCsv")
        d = dl.value
        cpath = os.path.join(ROOT, "test-export.csv")
        d.save_as(cpath)
        raw = open(cpath, encoding="utf-8-sig").read()
        lines = [ln for ln in raw.splitlines() if ln.strip()]
        ok("CSV 파일명", d.suggested_filename.startswith("meatyield-calc_") and d.suggested_filename.endswith(".csv"), d.suggested_filename)
        ok("CSV 헤더", lines[0] == "구분,항목,수율(%),중량(kg),단가(원),금액(원),비고", lines[0])
        ok("CSV 23행", len(lines) == 23, len(lines))
        ok("CSV 지육 행", '지육,한돈 지육 (1마리 80~95kg),100,88,7100,624800,"kg당 사입가 7,100원"' in raw)
        ok("CSV 부대비용 행", '부대비용,도축·운송·포장·인건비,,,,92000,합계' in raw)
        ok("CSV 판매 행 8개", len([ln for ln in lines if ln.startswith("판매,")]) == 8)
        ok("CSV 로스 행 2개", len([ln for ln in lines if ln.startswith("로스,")]) == 2)
        ok("CSV 삼겹살 행", '판매,삼겹살,11,9.68,24000,232320,"매출 비중 22.5% · 손익분기 10,182원/kg · 목표 14,141원/kg · 목표 충족"' in raw)
        ok("CSV 앞다리 미달 행", '판매,앞다리,12,10.56,12000,126720,"매출 비중 12.3% · 손익분기 10,182원/kg · 목표 14,141원/kg · 목표 미달 -2,141"' in raw)
        ok("CSV 로스 행", '로스,뼈·비계·근막,15,13.2,0,0,"비식용 · 로스 원가 107,520원"' in raw)
        ok("CSV 총 사입 원가", '합계,총 사입 원가,,,,716800,"지육 624,800 + 부대비용 92,000"' in raw)
        ok("CSV 매출", '합계,예상 총 매출,80,70.4,,1034440,"가중평균 14,694원/kg"' in raw)
        ok("CSV 실수익", '결과,실수익,,,,317640,실마진율 30.7% · 목표 28.0%' in raw)
        ok("CSV 손익분기·목표단가", '결과,kg당 손익분기,,,,10181.8,총 사입 원가 ÷ 판매 정육 70.4kg' in raw and '결과,kg당 목표 단가,,,,14141.4,목표 마진 28.0% 반영' in raw)
        ok("CSV 판정", '판정,종합,,,,,"적정 — 실마진율 30.7% · 목표 28.0% 이상 달성 · 실수익 +317,640원 · 로스율 20.0%(목표 20.0% 이내) · 수율 합계 100.0%"' in raw)
        os.remove(cpath)
        ok("CSV 토스트", "CSV로 내려받았습니다" in page.inner_text("#toast"), page.inner_text("#toast"))
        # P3 CSV에도 적자·음수 반영 확인
        page.click("#presets .pill[data-preset=hanwoo-half-bad]")
        page.wait_for_timeout(250)
        with page.expect_download() as dl3:
            page.click("#btnCsv")
        d3 = dl3.value
        cpath3 = os.path.join(ROOT, "test-export3.csv")
        d3.save_as(cpath3)
        raw3 = open(cpath3, encoding="utf-8-sig").read()
        ok("CSV P3 25행", len([ln for ln in raw3.splitlines() if ln.strip()]) == 25)
        ok("CSV P3 적자", '결과,실수익,,,,-320350,실마진율 -10.0% · 목표 30.0%' in raw3)
        ok("CSV P3 판정", '판정,종합,,,,,"적자 위험 — 실수익 -320,350원 · 실마진율 -10.0%' in raw3)
        os.remove(cpath3)

        # 7. 요약 복사
        page.click("#presets .pill[data-preset=pork-ok]")
        page.wait_for_timeout(250)
        page.click("#btnSummary")
        page.wait_for_timeout(350)
        clip = page.evaluate("navigator.clipboard.readText()")
        ok("요약 복사 헤더", clip.startswith("[정육 발골 수율·마진 요약 — MeatYield Calc]"), clip[:60])
        ok("요약 복사 원가·매출", "총 사입 원가: 716,800원 (지육 624,800원 + 부대비용 92,000원)" in clip
           and "예상 총 매출: 1,034,440원 · 판매 정육 70.4kg · 가중평균 14,694원/kg" in clip, clip[:400])
        ok("요약 복사 실수익·마진", "실수익: +317,640원 · 실마진율 30.7% (목표 28.0%)" in clip)
        ok("요약 복사 부위별", "- 삼겹살: 수율 11.0% · 9.68kg · 24,000원/kg · 매출 232,320원 (22.5%)" in clip and "- [로스] 뼈·비계·근막: 수율 15.0% · 13.20kg · 로스 원가 107,520원" in clip)
        ok("요약 복사 판정·참고", "[판정] 적정 — 실마진율 30.7% · 목표 28.0% 이상 달성" in clip and "※ 참고용 시뮬레이션" in clip)
        page.click("#presets .pill[data-preset=pork-warn]")
        page.wait_for_timeout(250)
        page.click("#btnSummary")
        page.wait_for_timeout(350)
        clip2 = page.evaluate("navigator.clipboard.readText()")
        ok("요약 복사 P2 박리", "[판정] 주의 — 실마진율 4.6% · 목표 28.0% 미달" in clip2 and "(박리)" in clip2, clip2[:300])

        # 8. 인쇄 CSS · PDF 1장 (P2 → P3 → P1)
        page.emulate_media(media="print")
        page.wait_for_timeout(250)
        ok("인쇄에서 입력 숨김", page.eval_on_selector(".inputs-panel", "e => getComputedStyle(e).display") == "none")
        ok("인쇄 제목 보임", page.eval_on_selector(".print-head", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 저장 패널 숨김", page.eval_on_selector("#btnSummary", "e => getComputedStyle(e.closest('.panel')).display") == "none")
        ok("인쇄에서 CTA 숨김", page.eval_on_selector(".cta-bar", "e => getComputedStyle(e).display") == "none")
        ok("인쇄에서 사유 칩 숨김", page.eval_on_selector("#vReasons", "e => getComputedStyle(e).display") == "none")
        ok("인쇄에서 차트 보임", page.eval_on_selector("#mixChart", "e => getComputedStyle(e).display") != "none"
           and page.eval_on_selector("#revChart", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 판정 보임", page.eval_on_selector("#verdict", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 법적 고지 보임", page.eval_on_selector(".print-legal", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 정산표 보임", page.eval_on_selector("#partTable", "e => getComputedStyle(e).display") != "none")
        ok("인쇄 머리 판정 P2", "주의" in page.inner_text("#p-verdict"), page.inner_text("#p-verdict"))
        ok("인쇄 머리 제목 P2", "한돈 지육" in page.inner_text("#p-title") and "84.0kg" in page.inner_text("#p-title") and "100.0%" in page.inner_text("#p-title"), page.inner_text("#p-title"))
        ok("인쇄 머리 요약 P2", "709,200" in page.inner_text("#p-summary") and "743,400" in page.inner_text("#p-summary") and "+34,200" in page.inner_text("#p-summary") and "4.6%" in page.inner_text("#p-summary"), page.inner_text("#p-summary"))
        ok("인쇄 진단 축약 안내", "상위 6건" in page.inner_text("#printMore") and "나머지 2건" in page.inner_text("#printMore"), page.inner_text("#printMore"))
        page.emulate_media(media="screen")
        page.click("#presets .pill[data-preset=hanwoo-half-bad]")
        page.wait_for_timeout(250)
        page.emulate_media(media="print")
        page.wait_for_timeout(250)
        ok("인쇄 머리 판정 P3", "적자 위험" in page.inner_text("#p-verdict"), page.inner_text("#p-verdict"))
        ok("인쇄 머리 제목 P3", "한우 반마리" in page.inner_text("#p-title") and "185.0kg" in page.inner_text("#p-title"), page.inner_text("#p-title"))
        ok("인쇄 머리 요약 P3", "3,537,500" in page.inner_text("#p-summary") and "3,217,150" in page.inner_text("#p-summary") and "-320,350" in page.inner_text("#p-summary") and "-10.0%" in page.inner_text("#p-summary"), page.inner_text("#p-summary"))
        ok("인쇄 차트 P3 세그 12", page.eval_on_selector_all("#mixChart rect.mix-seg", "e => e.length") == 12)
        pdf3 = os.path.join(SHOT, "07-print-preset3.pdf")
        page.pdf(format="A4", print_background=True, path=pdf3)
        ok("인쇄 PDF P3 생성", os.path.getsize(pdf3) > 15000, os.path.getsize(pdf3))
        ok("인쇄 PDF P3 1장", pdf_pages(pdf3) == 1, pdf_pages(pdf3))

        page.emulate_media(media="screen")
        page.click("#presets .pill[data-preset=pork-ok]")
        page.wait_for_timeout(250)
        page.emulate_media(media="print")
        page.wait_for_timeout(250)
        ok("인쇄 머리 판정 P1", "적정" in page.inner_text("#p-verdict"), page.inner_text("#p-verdict"))
        ok("인쇄 머리 제목 P1", "한돈 지육" in page.inner_text("#p-title") and "88.0kg" in page.inner_text("#p-title") and "70.4kg" in page.inner_text("#p-title"), page.inner_text("#p-title"))
        ok("인쇄 머리 요약 P1", "716,800" in page.inner_text("#p-summary") and "1,034,440" in page.inner_text("#p-summary") and "+317,640" in page.inner_text("#p-summary") and "30.7%" in page.inner_text("#p-summary"), page.inner_text("#p-summary"))
        page.screenshot(path=os.path.join(SHOT, "06-print.png"), full_page=True)
        pdf1 = os.path.join(SHOT, "07-print.pdf")
        page.pdf(format="A4", print_background=True, path=pdf1)
        ok("인쇄 PDF P1 생성", os.path.getsize(pdf1) > 15000, os.path.getsize(pdf1))
        ok("인쇄 PDF P1 1장", pdf_pages(pdf1) == 1, pdf_pages(pdf1))
        page.emulate_media(media="screen")
        page.wait_for_timeout(200)
        ok("인쇄 후 화면 복귀", page.eval_on_selector(".inputs-panel", "e => getComputedStyle(e).display") != "none")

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
        ok("모바일 입력 행 10개", mob.eval_on_selector_all("#partBody .part-row", "e => e.length") == 10)
        ok("모바일 수율 차트 10세그", mob.eval_on_selector_all("#mixChart rect.mix-seg", "e => e.length") == 10)
        ok("모바일 매출 차트 8막대", mob.eval_on_selector_all("#revChart rect.rev-bar", "e => e.length") == 8)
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
        ok("모바일 부위 행 2줄 배치", mob.evaluate("""() => {
            const row = document.querySelector('#partBody .part-row');
            const name = row.querySelector('.p-name').getBoundingClientRect();
            const kind = row.querySelector('.p-kind').getBoundingClientRect();
            return kind.top > name.top + 10;
        }"""))
        mob.click("#presets .pill[data-preset=hanwoo-half-bad]")
        mob.wait_for_timeout(350)
        ok("모바일 프리셋3 전환", mob.inner_text("#vbadgeText").strip() == "적자 위험" and val(mob, "#k-cost") == 3537500, mob.inner_text("#vbadgeText"))
        ok("모바일 프리셋3 후 가로 스크롤 없음", mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        ok("모바일 프리셋3 수율 차트 12세그", mob.eval_on_selector_all("#mixChart rect.mix-seg", "e => e.length") == 12)
        mob.click("#addSale")
        mob.wait_for_timeout(250)
        ok("모바일 판매 부위 추가 13행", mob.eval_on_selector_all("#partBody .part-row", "e => e.length") == 13)
        ok("모바일 부위 추가 후 가로 스크롤 없음", mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        mob.fill("#partBody .part-row:last-child [data-f=name]", "모바일부위")
        mob.fill("#partBody .part-row:last-child [data-f=price]", "10000")
        mob.wait_for_timeout(250)
        mob.fill("#partBody .part-row:last-child [data-f=yield]", "2")
        mob.wait_for_timeout(300)
        ok("모바일 부위 추가 계산", val(mob, "#k-sale") == 129.5 + 3.7 and "판매 11종" in mob.inner_text("#partDerived"), mob.inner_text("#partDerived"))
        small2 = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('.btn, .pill, input[type=text], input[type=number], select, .slot-btn, .cta-bar a, .tdel, .row-add, .brand')];
          return els.filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
                    .map(e => ({t: e.tagName + ':' + (e.id || e.className), h: Math.round(e.getBoundingClientRect().height)}))
                    .filter(x => x.h < 44);
        }""")
        ok("모바일 부위 추가 후 터치 44px 유지", len(small2) == 0, small2[:5])
        mob.screenshot(path=os.path.join(SHOT, "08-mobile.png"), full_page=True)
        ok("모바일 콘솔 에러 0", len(merr) == 0, merr[:2])

        ok("page __errors 0", page.evaluate("window.__errors.length") == 0, page.evaluate("window.__errors"))
        ok("데스크톱 콘솔 에러 0", len(errors) == 0, errors[:3])
        browser.close()
finally:
    if srv:
        srv.terminate()

print("\nE2E %d/%d 통과" % (len([c for c in checks if c["pass"]]), len(checks)))
