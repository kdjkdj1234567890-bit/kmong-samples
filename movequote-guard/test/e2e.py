"""MoveQuote Guard 실제 브라우저 E2E — Playwright(Chromium)
로컬 http 서버에서 페이지를 열고 콘솔 에러 0, 초기 판정·KPI·프리셋 3종 전환·이사 형태/날짜/거리/견적 전환·
작업 방식·층수 전환·품목 체크/수량/차량 변경·특수품목·localStorage 저장/불러오기/삭제·CSV 내려받기·
문구 복사·인쇄 PDF(1장)·390px 모바일 반응형을 검증한다
사용: python3 test/e2e.py
      MQG_BASE=https://... python3 test/e2e.py   (라이브 주소 대상, 로컬 서버 기동 생략)
"""
import os, sys, re, time, json, subprocess, urllib.request
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("MQG_E2E_PORT", "8843"))
BASE = os.environ.get("MQG_BASE", "http://127.0.0.1:%d" % PORT)
SHOT = os.environ.get("MQG_SHOT_DIR", os.path.join(ROOT, "screenshots"))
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


srv = None
if not os.environ.get("MQG_BASE"):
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

        # 0. HTTP 200 · 1920px 가로 스크롤 없음
        ok("HTTP 200 인덱스", http_status(BASE + "/") == 200, http_status(BASE + "/"))
        ok("HTTP 200 엔진", http_status(BASE + "/engine.js") == 200, http_status(BASE + "/engine.js"))
        ok("데스크톱 1920px 가로 스크롤 없음",
           page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           page.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))

        # 1. 초기 상태 — 프리셋 1 원룸 1톤 자취이사
        ok("초기 판정 적정", page.inner_text("#vbadgeText").strip() == "적정", page.inner_text("#vbadgeText"))
        ok("초기 판정 제목", "350,000" in page.inner_text("#vtitle") and "적정" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        ok("초기 판정 부제", "326,000" in page.inner_text("#vsub") and "+24,000" in page.inner_text("#vsub"), page.inner_text("#vsub"))
        ok("초기 CBM 5.49", val(page, "#k-cbm") == 5.49, page.inner_text("#k-cbm"))
        ok("초기 적재율 91.5", val(page, "#k-load") == 91.5, page.inner_text("#k-load"))
        ok("초기 권장 차량 1톤", page.inner_text("#k-truck").strip() == "1톤", page.inner_text("#k-truck"))
        ok("초기 표준 견적 326,000", val(page, "#k-total") == 326000, page.inner_text("#k-total"))
        ok("초기 하한 293,000", val(page, "#k-low") == 293000, page.inner_text("#k-low"))
        ok("초기 상한 375,000", val(page, "#k-high") == 375000, page.inner_text("#k-high"))
        ok("초기 업체 견적 350,000", val(page, "#k-quote") == 350000, page.inner_text("#k-quote"))
        ok("초기 표준 대비 차이 +24,000", val(page, "#k-diff") == 24000 and page.inner_text("#k-diff").strip().startswith("+"), page.inner_text("#k-diff"))
        ok("초기 KPI 차이 설명", "7.4%" in page.inner_text("#k-diff-s"), page.inner_text("#k-diff-s"))
        ok("초기 KPI 견적 설명 적정", "적정" in page.inner_text("#k-quote-s"), page.inner_text("#k-quote-s"))
        ok("hero CBM", "5.49" in page.inner_text("#h-cbm"), page.inner_text("#h-cbm"))
        ok("hero 차량", page.inner_text("#h-truck").strip() == "1톤", page.inner_text("#h-truck"))
        ok("hero 표준 견적", "326,000" in page.inner_text("#h-est"), page.inner_text("#h-est"))
        ok("hero 판정", page.inner_text("#h-level").strip() == "적정", page.inner_text("#h-level"))
        ok("프리셋 3종", page.eval_on_selector_all("#presets .pill", "e => e.length") == 3)
        ok("현재 프리셋 표시", page.eval_on_selector("#presets .pill.on", "e => e.getAttribute('data-preset')") == "one-room")
        ok("프리셋 안내 문구", "원룸 5.49 CBM" in page.inner_text("#presetNote"), page.inner_text("#presetNote"))
        ok("짐 품목 29종", page.eval_on_selector_all("#itemList .item-row", "e => e.length") == 29,
           page.eval_on_selector_all("#itemList .item-row", "e => e.length"))
        ok("초기 체크 품목 8종", page.eval_on_selector_all("#itemList .item-row.on", "e => e.length") == 8,
           page.eval_on_selector_all("#itemList .item-row.on", "e => e.length"))
        ok("초기 총 CBM 5.49", page.inner_text("#cbmTotal").strip() == "5.49", page.inner_text("#cbmTotal"))
        ok("초기 카테고리 가구 2.7", val(page, "#cat-furn") == 2.7, page.inner_text("#cat-furn"))
        ok("초기 카테고리 가전 1.6", val(page, "#cat-appl") == 1.6, page.inner_text("#cat-appl"))
        ok("초기 카테고리 박스 1.19", val(page, "#cat-box") == 1.19, page.inner_text("#cat-box"))
        ok("초기 출발지 사다리차 4층 150,000", val(page, "#originFee") == 150000 and "사다리차 4층" in page.inner_text("#originDerived"), page.inner_text("#originDerived"))
        ok("초기 도착지 엘리베이터 3층 50,000", val(page, "#destFee") == 50000 and "엘리베이터 3층" in page.inner_text("#destDerived"), page.inner_text("#destDerived"))
        ok("초기 특수품목 0원", val(page, "#specTotal") == 0, page.inner_text("#specTotal"))
        ok("초기 날짜 표시", "2026-12-22 (화)" in page.inner_text("#dateDerived") and "할증 없음" in page.inner_text("#dateDerived"), page.inner_text("#dateDerived"))
        ok("초기 날짜 할증 0원", val(page, "#dateDerivedVal") == 0, page.inner_text("#dateDerivedVal"))
        ok("초기 적재 판정 셀", page.inner_text("#basisCbm").strip() == "5.49 CBM" and page.inner_text("#basisTruck").strip() == "1톤 용달" and "91.5%" in page.inner_text("#basisLoad"), page.inner_text("#basisLoad"))
        ok("초기 적재 판정 사유", "적재율 91.5%" in page.inner_text("#basisNote") and "0.51 CBM" in page.inner_text("#basisNote"), page.inner_text("#basisNote"))
        ok("차량 표 5행", page.eval_on_selector_all("#tierBody tr", "e => e.length") == 5)
        ok("차량 표 권장 1톤", "권장" in page.inner_text("#tierBody tr:first-child") and "1톤 용달" in page.inner_text("#tierBody tr:first-child"), page.inner_text("#tierBody tr:first-child"))
        ok("차량 표 5톤 포장 1,300,000", "1,300,000" in page.inner_text("#tierBody tr:nth-child(4)"), page.inner_text("#tierBody tr:nth-child(4)"))
        ok("산출 내역 행 6", page.eval_on_selector_all("#costBody tr", "e => e.length") == 6, page.eval_on_selector_all("#costBody tr", "e => e.length"))
        ok("산출 내역 기본 운임", "기본 운임 — 1톤 용달 일반이사" in page.inner_text("#costBody") and "120,000" in page.inner_text("#costBody"))
        ok("산출 내역 출발지", "출발지 — 사다리차 4층" in page.inner_text("#costBody") and "150,000" in page.inner_text("#costBody"))
        ok("산출 내역 거리 할증", "거리 할증 (2km 초과)" in page.inner_text("#costBody") and "6,000" in page.inner_text("#costBody"))
        ok("산출 내역 합계 검증", "326,000" in page.inner_text("#costSum") and "6,000" in page.inner_text("#costSum"), page.inner_text("#costSum"))
        ok("견적 비교 행 6", page.eval_on_selector_all("#quoteBody tr", "e => e.length") == 6)
        ok("견적 비교 바 마커 표시", page.eval_on_selector("#qmark", "e => e.classList.contains('on')"))
        ok("견적 비교 안내", "1,440" not in page.inner_text("#quoteNote") and "326,000" in page.inner_text("#quoteNote") and "판정" in page.inner_text("#quoteNote") and "적정" in page.inner_text("#quoteNote"), page.inner_text("#quoteNote"))
        ok("층수표 19행", page.eval_on_selector_all("#ladderBody tr", "e => e.length") == 19, page.eval_on_selector_all("#ladderBody tr", "e => e.length"))
        ok("층수표 현재 층 표시", "출발" in page.inner_text("#ladderBody") and "도착" in page.inner_text("#ladderBody"))
        ok("층수표 24층 400,000", "400,000" in page.inner_text("#ladderBody tr:nth-child(16)"), page.inner_text("#ladderBody tr:nth-child(16)"))
        ok("층수표 25층 500,000", "500,000" in page.inner_text("#ladderBody tr:nth-child(17)"), page.inner_text("#ladderBody tr:nth-child(17)"))
        body_text = page.inner_text("body")
        ok("참고용 고지", "참고용 시뮬레이션" in body_text and "이사화물 표준약관" in body_text and "방문견적" in body_text)
        ok("허위 보장 문구 없음", all(w not in body_text for w in ["무조건", "100% 보장", "완벽하게", "반드시 최저가"]))
        ok("초기 진단 견적", "적정 범위(293,000~375,000원) 안" in page.inner_text("#finds"), page.inner_text("#finds"))
        ok("초기 진단 적재", "적재율 91.5% — 1톤 용달 권장" in page.inner_text("#finds"))
        ok("초기 진단 출발", "출발 사다리차 4층 — 150,000원" in page.inner_text("#finds"))
        ok("초기 진단 도착", "도착 엘리베이터 3층 — 관리사무소 사용료 50,000원" in page.inner_text("#finds"))
        ok("초기 진단 평일", "평일 비수기 — 날짜 할증 없음" in page.inner_text("#finds"))
        ok("초기 진단 거리", "거리 할증 2km × 3,000원 = 6,000원" in page.inner_text("#finds"))
        ok("체크리스트 항목 15개 이상", page.eval_on_selector_all("#checklist li.cl-item", "e => e.length") >= 15,
           page.eval_on_selector_all("#checklist li.cl-item", "e => e.length"))
        cl_txt = page.inner_text("#checklist")
        ok("체크리스트 그룹 5개", page.eval_on_selector_all("#checklist li.cl-head", "e => e.length") == 5)
        ok("체크리스트 특약 제8조", "표준약관 제8조 제2·3항" in cl_txt)
        ok("체크리스트 계약금 10%", "10% 이내" in cl_txt)
        ok("체크리스트 재세팅", "재세팅" in cl_txt)
        ok("프리셋1 체크리스트 날짜 할증 없음", "날짜 할증" not in cl_txt)
        clause_txt = page.inner_text("#clauseText")
        ok("특약 문구 헤더", clause_txt.startswith("[이사 계약서 특약 문구 — MoveQuote Guard]"), clause_txt[:40])
        ok("특약 문구 금액", "350,000원" in clause_txt and "1톤 용달" in clause_txt and "일반이사" in clause_txt)
        ok("특약 문구 표준약관 조문", "표준약관 제8조 제2항" in clause_txt and "제8조 제3항" in clause_txt and "제9조" in clause_txt and "제14조·제19조" in clause_txt)
        ok("특약 문구 미입력 안내 없음", "표준 견적 293,000~375,000원 범위에서 기재" not in clause_txt)
        ok("저장 슬롯 비어 있음", "저장한 조건이 없습니다" in page.inner_text("#slotList"), page.inner_text("#slotList"))
        page.screenshot(path=os.path.join(SHOT, "01-desktop.png"), full_page=True)

        # 2. 프리셋 2 — 투룸 2.5톤 반포장 (주의)
        page.click("#presets .pill[data-preset=two-room]")
        page.wait_for_timeout(300)
        ok("프리셋2 판정 주의", page.inner_text("#vbadgeText").strip() == "주의", page.inner_text("#vbadgeText"))
        ok("프리셋2 CBM 12.58", val(page, "#k-cbm") == 12.58, page.inner_text("#k-cbm"))
        ok("프리셋2 적재율 89.8", val(page, "#k-load") == 89.8, page.inner_text("#k-load"))
        ok("프리셋2 차량 2.5톤", page.inner_text("#k-truck").strip() == "2.5톤", page.inner_text("#k-truck"))
        ok("프리셋2 표준 1,440,000", val(page, "#k-total") == 1440000, page.inner_text("#k-total"))
        ok("프리셋2 하한 1,296,000", val(page, "#k-low") == 1296000, page.inner_text("#k-low"))
        ok("프리셋2 상한 1,656,000", val(page, "#k-high") == 1656000, page.inner_text("#k-high"))
        ok("프리셋2 업체 견적 1,850,000", val(page, "#k-quote") == 1850000, page.inner_text("#k-quote"))
        ok("프리셋2 차이 +410,000", val(page, "#k-diff") == 410000, page.inner_text("#k-diff"))
        ok("프리셋2 판정 제목 194,000", "194,000" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        ok("프리셋2 판정 부제 협의", "추가금 협의 필요" in page.inner_text("#vsub"), page.inner_text("#vsub"))
        ok("프리셋2 날짜 할증 3종", "손없는날 +20%" in page.inner_text("#dateDerived") and "주말 +10%" in page.inner_text("#dateDerived") and "월말 +5%" in page.inner_text("#dateDerived"), page.inner_text("#dateDerived"))
        ok("프리셋2 날짜 할증 280,000", val(page, "#dateDerivedVal") == 280000, page.inner_text("#dateDerivedVal"))
        ok("프리셋2 출발 130,000", val(page, "#originFee") == 130000, page.inner_text("#originDerived"))
        ok("프리셋2 도착 180,000", val(page, "#destFee") == 180000, page.inner_text("#destDerived"))
        ok("프리셋2 특수품목 50,000", val(page, "#specTotal") == 50000, page.inner_text("#specTotal"))
        ok("프리셋2 산출 내역 7행", page.eval_on_selector_all("#costBody tr", "e => e.length") == 7,
           page.eval_on_selector_all("#costBody tr", "e => e.length"))
        ok("프리셋2 산출 내역 특수품목", "특수품목 — 벽걸이 TV" in page.inner_text("#costBody"))
        ok("프리셋2 산출 내역 날짜 할증", "날짜 할증 (손없는날 +20% · 주말 +10% · 월말 +5%)" in page.inner_text("#costBody"))
        ok("프리셋2 견적 안내", "1,440,000" in page.inner_text("#quoteNote") and "1,850,000" in page.inner_text("#quoteNote") and "주의" in page.inner_text("#quoteNote"), page.inner_text("#quoteNote"))
        ok("프리셋2 진단 날짜", "날짜 할증 35%" in page.inner_text("#finds") and "280,000" in page.inner_text("#finds"))
        ok("프리셋2 진단 벽걸이", "벽걸이 TV 해체·설치 50,000원" in page.inner_text("#finds"))
        ok("프리셋2 진단 엘리베이터", "고층 양중비 100,000원" in page.inner_text("#finds"))
        ok("프리셋2 체크리스트 날짜 할증", "날짜 할증 35%" in page.inner_text("#checklist"))
        ok("프리셋2 체크리스트 협상 문구", "협상 문구" in page.inner_text("#checklist") and "1,656,000" in page.inner_text("#checklist"))
        ok("프리셋2 체크리스트 엘리베이터", "엘리베이터 사용료" in page.inner_text("#checklist"))
        ok("프리셋2 특약 금액", "1,850,000원" in page.inner_text("#clauseText") and "벽걸이 TV" in page.inner_text("#clauseText"))
        ok("프리셋2 특약 날짜", "손없는날 +20%·주말 +10%·월말 +5%" in page.inner_text("#clauseText"), page.inner_text("#clauseText")[:300])
        page.screenshot(path=os.path.join(SHOT, "02-two-room.png"), full_page=True)

        # 3. 프리셋 3 — 30평대 5톤 포장이사 (과다청구 의심)
        page.click("#presets .pill[data-preset=thirty-pyeong]")
        page.wait_for_timeout(300)
        ok("프리셋3 판정 과다청구 의심", page.inner_text("#vbadgeText").strip() == "과다청구 의심", page.inner_text("#vbadgeText"))
        ok("프리셋3 CBM 25.36", val(page, "#k-cbm") == 25.36, page.inner_text("#k-cbm"))
        ok("프리셋3 적재율 93.9", val(page, "#k-load") == 93.9, page.inner_text("#k-load"))
        ok("프리셋3 차량 5톤", page.inner_text("#k-truck").strip() == "5톤", page.inner_text("#k-truck"))
        ok("프리셋3 표준 2,440,000", val(page, "#k-total") == 2440000, page.inner_text("#k-total"))
        ok("프리셋3 하한 2,196,000", val(page, "#k-low") == 2196000, page.inner_text("#k-low"))
        ok("프리셋3 상한 2,806,000", val(page, "#k-high") == 2806000, page.inner_text("#k-high"))
        ok("프리셋3 업체 견적 3,900,000", val(page, "#k-quote") == 3900000, page.inner_text("#k-quote"))
        ok("프리셋3 차이 +1,460,000", val(page, "#k-diff") == 1460000, page.inner_text("#k-diff"))
        ok("프리셋3 판정 제목 1,094,000", "1,094,000" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        ok("프리셋3 판정 부제", "과다청구 의심" in page.inner_text("#vsub"), page.inner_text("#vsub"))
        ok("프리셋3 날짜 할증 25%", "손없는날 +20%" in page.inner_text("#dateDerived") and "월말 +5%" in page.inner_text("#dateDerived") and "주말" not in page.inner_text("#dateDerived"), page.inner_text("#dateDerived"))
        ok("프리셋3 날짜 할증 360,000", val(page, "#dateDerivedVal") == 360000, page.inner_text("#dateDerivedVal"))
        ok("프리셋3 산출 내역 10행", page.eval_on_selector_all("#costBody tr", "e => e.length") == 10,
           page.eval_on_selector_all("#costBody tr", "e => e.length"))
        cost3 = page.inner_text("#costBody")
        ok("프리셋3 산출 특수품목 4종", all(x in cost3 for x in ["대형 냉장고", "안마의자", "시스템행거", "벽걸이 TV"]))
        ok("프리셋3 산출 거리 140,000", "거리 할증 (28km 초과)" in cost3 and "140,000" in cost3)
        ok("프리셋3 진단 거리", "거리 할증 28km × 5,000원 = 140,000원" in page.inner_text("#finds"))
        ok("프리셋3 진단 대형 냉장고", "대형 냉장고 50,000원" in page.inner_text("#finds"))
        ok("프리셋3 체크리스트 특수품목", "대형 냉장고 추가금 50,000원" in page.inner_text("#checklist"))
        ok("프리셋3 특약 특수품목 4종", "대형 냉장고·안마의자·시스템행거·벽걸이 TV" in page.inner_text("#clauseText"))
        page.screenshot(path=os.path.join(SHOT, "03-thirty-pyeong.png"), full_page=True)

        # 4. 프리셋 1로 돌아와 조건 바꿔 보기
        page.click("#presets .pill[data-preset=one-room]")
        page.wait_for_timeout(250)
        ok("복귀 표준 326,000", val(page, "#k-total") == 326000)

        page.select_option("#in-moveType", "semi")
        page.wait_for_timeout(250)
        ok("반포장 전환 기본 운임 300,000 반영", val(page, "#k-total") == 506000, page.inner_text("#k-total"))
        ok("반포장 전환 시 하한 미만 적정", page.inner_text("#vbadgeText").strip() == "적정" and "표준 하한보다" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        page.select_option("#in-moveType", "full")
        page.wait_for_timeout(250)
        ok("포장 전환 표준 706,000", val(page, "#k-total") == 706000, page.inner_text("#k-total"))
        ok("포장 전환 견적 저가 함정 주의", page.inner_text("#vbadgeText").strip() == "주의" and "70% 미만" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        page.select_option("#in-moveType", "general")
        page.wait_for_timeout(250)
        ok("일반 복원 326,000", val(page, "#k-total") == 326000)

        # 날짜 전환 — 12/27 (일, 손없는날, 월말) 35%
        page.fill("#in-date", "2026-12-27")
        page.wait_for_timeout(250)
        ok("12/27 날짜 할증 35% 표시", "일요일" not in page.inner_text("#dateDerived") and "주말 +10%" in page.inner_text("#dateDerived") and "손없는날 +20%" in page.inner_text("#dateDerived"), page.inner_text("#dateDerived"))
        ok("12/27 날짜 할증 44,100", val(page, "#dateDerivedVal") == 44100, page.inner_text("#dateDerivedVal"))
        ok("12/27 표준 370,100", val(page, "#k-total") == 370100, page.inner_text("#k-total"))
        ok("12/27 진단 날짜 할증", "날짜 할증 35%" in page.inner_text("#finds") and "44,100" in page.inner_text("#finds"))
        ok("12/27 견적 350,000 → 적정 범위", page.inner_text("#vbadgeText").strip() == "적정" and "적정 범위" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))

        # 손없는날 직접 지정 (평일)
        page.fill("#in-date", "2026-12-22")
        page.wait_for_timeout(200)
        page.check("#in-sonlessManual")
        page.wait_for_timeout(250)
        ok("손없는날 직접 지정 20%", "손없는날 +20%" in page.inner_text("#dateDerived") and "주말" not in page.inner_text("#dateDerived"), page.inner_text("#dateDerived"))
        ok("손없는날 직접 지정 25,200", val(page, "#dateDerivedVal") == 25200, page.inner_text("#dateDerivedVal"))
        ok("손없는날 직접 지정 표준 351,200", val(page, "#k-total") == 351200, page.inner_text("#k-total"))
        page.uncheck("#in-sonlessManual")
        page.wait_for_timeout(250)
        ok("손없는날 해제 326,000", val(page, "#k-total") == 326000)

        # 날짜 비우기
        page.fill("#in-date", "")
        page.wait_for_timeout(250)
        ok("날짜 비움 안내", "날짜를 넣으면" in page.inner_text("#dateDerived"), page.inner_text("#dateDerived"))
        ok("날짜 비움 표준 326,000", val(page, "#k-total") == 326000)
        page.fill("#in-date", "2026-12-22")
        page.wait_for_timeout(250)

        # 거리 38km → 28 × 3,000 = 84,000
        page.fill("#in-distance", "38")
        page.wait_for_timeout(250)
        ok("거리 38km 1톤 84,000", "거리 할증 (28km 초과)" in page.inner_text("#costBody") and val(page, "#k-total") == 404000, page.inner_text("#k-total"))
        # 견적 금액 전환: 500,000 → 주의, 600,000 → 과다청구 의심, 100,000 → 저가 함정, 비움 → 미입력
        page.fill("#in-quote", "500000")
        page.wait_for_timeout(250)
        ok("견적 500,000 → 주의", page.inner_text("#vbadgeText").strip() == "주의" and "추가금 협의 필요" in page.inner_text("#vsub"), page.inner_text("#vtitle"))
        page.fill("#in-quote", "600000")
        page.wait_for_timeout(250)
        ok("견적 600,000 → 과다청구 의심", page.inner_text("#vbadgeText").strip() == "과다청구 의심", page.inner_text("#vbadgeText"))
        page.fill("#in-quote", "100000")
        page.wait_for_timeout(250)
        ok("견적 100,000 → 저가 함정 주의", page.inner_text("#vbadgeText").strip() == "주의" and "70% 미만" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        page.fill("#in-quote", "")
        page.wait_for_timeout(250)
        ok("견적 비움 → 견적 미입력", page.inner_text("#vbadgeText").strip() == "견적 미입력", page.inner_text("#vbadgeText"))
        ok("견적 비움 제목 표준 범위", "표준 견적" in page.inner_text("#vtitle") and "364,000" in page.inner_text("#vtitle") and "465,000" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        ok("견적 비움 바 마커 숨김", not page.eval_on_selector("#qmark", "e => e.classList.contains('on')"))
        ok("견적 비움 표준 404,000", val(page, "#k-total") == 404000, page.inner_text("#k-total"))
        page.screenshot(path=os.path.join(SHOT, "04-quote-none.png"), full_page=True)

        # 리셋 버튼
        page.click("#btnReset")
        page.wait_for_timeout(250)
        ok("프리셋 초기화 복원", val(page, "#k-total") == 326000 and page.inner_text("#vbadgeText").strip() == "적정")

        # 5. 작업 방식·층수 전환
        page.select_option("#in-originMethod", "elevator")
        page.wait_for_timeout(250)
        ok("출발 엘리베이터 4층 50,000", val(page, "#originFee") == 50000, page.inner_text("#originDerived"))
        ok("출발 엘리베이터 전환 표준 226,000", val(page, "#k-total") == 226000, page.inner_text("#k-total"))
        page.select_option("#in-originMethod", "stairs")
        page.fill("#in-originFloor", "3")
        page.wait_for_timeout(250)
        ok("출발 계단 3층 60,000", val(page, "#originFee") == 60000, page.inner_text("#originDerived"))
        ok("출발 계단 전환 표준 236,000", val(page, "#k-total") == 236000, page.inner_text("#k-total"))
        ok("계단 3층 진단", "출발 계단 작업 3층 — 2개 층 × 30,000원 = 60,000원" in page.inner_text("#finds"), page.inner_text("#finds"))
        page.fill("#in-originFloor", "6")
        page.wait_for_timeout(250)
        ok("출발 계단 6층 150,000", val(page, "#originFee") == 150000, page.inner_text("#originDerived"))
        ok("계단 6층 경고", "5층 이상 계단 운반" in page.inner_text("#finds"), page.inner_text("#finds"))
        ok("계단 6층 체크리스트", "계단 작업 층수" in page.inner_text("#checklist"))
        page.select_option("#in-originMethod", "ladder")
        page.fill("#in-originFloor", "1")
        page.wait_for_timeout(250)
        ok("출발 1층 0원", val(page, "#originFee") == 0, page.inner_text("#originDerived"))
        ok("출발 1층 표준 176,000", val(page, "#k-total") == 176000, page.inner_text("#k-total"))
        page.fill("#in-originFloor", "25")
        page.wait_for_timeout(250)
        ok("출발 사다리차 25층 500,000", val(page, "#originFee") == 500000, page.inner_text("#originDerived"))
        ok("사다리차 25층 경고", "25층" in page.inner_text("#finds") and "협의 단가" in page.inner_text("#finds"))
        page.fill("#in-originFloor", "26")
        page.wait_for_timeout(250)
        ok("출발 사다리차 26층 600,000", val(page, "#originFee") == 600000, page.inner_text("#originDerived"))
        page.select_option("#in-destMethod", "elevator")
        page.fill("#in-destFloor", "15")
        page.wait_for_timeout(250)
        ok("도착 엘리베이터 15층 150,000", val(page, "#destFee") == 150000, page.inner_text("#destDerived"))
        ok("도착 고층 양중비 진단", "고층 양중비 100,000원" in page.inner_text("#finds"), page.inner_text("#finds"))
        page.click("#presets .pill[data-preset=one-room]")
        page.wait_for_timeout(250)
        ok("조건 변경 후 프리셋 복원", val(page, "#k-total") == 326000 and val(page, "#originFee") == 150000)

        # 6. 품목 체크·수량 조절·차량 변경
        page.check("#itemList .item-row[data-item=bed-queen] [data-f=on]")
        page.wait_for_timeout(300)
        ok("퀸 침대 체크 수량 1", page.eval_on_selector("#itemList .item-row[data-item=bed-queen] [data-f=qty]", "e => e.value") == "1")
        ok("퀸 침대 체크 CBM 7.69", val(page, "#k-cbm") == 7.69, page.inner_text("#k-cbm"))
        ok("퀸 침대 체크 차량 1톤×2", page.inner_text("#k-truck").strip() == "1톤×2", page.inner_text("#k-truck"))
        ok("퀸 침대 체크 표준 442,000", val(page, "#k-total") == 442000, page.inner_text("#k-total"))
        ok("1톤×2 전환 출발 사다리차 150,000", val(page, "#originFee") == 150000, page.inner_text("#originDerived"))
        ok("1톤×2 전환 도착 엘리베이터 60,000", val(page, "#destFee") == 60000, page.inner_text("#destDerived"))
        ok("1톤×2 전환 거리 12km 12,000", "거리 할증 (2km 초과)" in page.inner_text("#costBody") and "12,000" in page.inner_text("#costBody"))
        ok("차량 표 권장 1톤×2", "1톤 × 2대" in page.inner_text("#tierBody tr.totalrow"), page.inner_text("#tierBody tr.totalrow"))
        page.click("#itemList .item-row[data-item=bed-queen] .qbtn[data-d='1']")
        page.wait_for_timeout(250)
        ok("침대 수량 + 버튼 2", page.eval_on_selector("#itemList .item-row[data-item=bed-queen] [data-f=qty]", "e => e.value") == "2")
        ok("침대 2개 CBM 9.89", val(page, "#k-cbm") == 9.89, page.inner_text("#k-cbm"))
        page.click("#itemList .item-row[data-item=bed-queen] .qbtn[data-d='-1']")
        page.wait_for_timeout(250)
        ok("침대 수량 − 버튼 1", page.eval_on_selector("#itemList .item-row[data-item=bed-queen] [data-f=qty]", "e => e.value") == "1")
        page.uncheck("#itemList .item-row[data-item=bed-queen] [data-f=on]")
        page.wait_for_timeout(250)
        ok("침대 체크 해제 수량 0", page.eval_on_selector("#itemList .item-row[data-item=bed-queen] [data-f=qty]", "e => e.value") == "0")
        ok("침대 체크 해제 복원 326,000", val(page, "#k-total") == 326000 and val(page, "#k-cbm") == 5.49)

        # 박스 수량 입력으로 변경 (6 → 10): 5.49 + 4×0.165 = 6.15 → 1톤×2
        page.fill("#itemList .item-row[data-item=box] [data-f=qty]", "10")
        page.wait_for_timeout(300)
        ok("박스 10개 CBM 6.15", val(page, "#k-cbm") == 6.15, page.inner_text("#k-cbm"))
        ok("박스 10개 체크 표시", page.eval_on_selector("#itemList .item-row[data-item=box] [data-f=on]", "e => e.checked"))
        ok("박스 10개 차량 1톤×2", page.inner_text("#k-truck").strip() == "1톤×2", page.inner_text("#k-truck"))
        # 박스 99개 → 5.49-0.99+16.335 = 20.835 → 5톤
        page.fill("#itemList .item-row[data-item=box] [data-f=qty]", "99")
        page.wait_for_timeout(300)
        ok("박스 99개 CBM 20.84", val(page, "#k-cbm") == 20.84, page.inner_text("#k-cbm"))
        ok("박스 99개 차량 5톤", page.inner_text("#k-truck").strip() == "5톤", page.inner_text("#k-truck"))
        # 침대 퀸 16개 → 16×2.2=35.2 + 15.84 = ... 초과
        page.fill("#itemList .item-row[data-item=bed-queen] [data-f=qty]", "16")
        page.wait_for_timeout(300)
        ok("퀸 침대 16개 56.04 CBM 초과 경고", "5톤+1톤(33 CBM)으로도 부족" in page.inner_text("#finds"), page.inner_text("#finds"))
        ok("초과 시 권장 5톤+1톤", page.inner_text("#k-truck").strip() == "5톤+1톤", page.inner_text("#k-truck"))
        ok("초과 시 적재율 KPI bad", page.eval_on_selector("#kpi-load", "e => e.classList.contains('bad')"))
        page.click("#presets .pill[data-preset=one-room]")
        page.wait_for_timeout(250)

        # 7. 특수품목 체크
        page.check("#specials input[data-sp=piano]")
        page.wait_for_timeout(250)
        ok("피아노 150,000", val(page, "#specTotal") == 150000, page.inner_text("#specTotal"))
        ok("피아노 표준 476,000", val(page, "#k-total") == 476000, page.inner_text("#k-total"))
        ok("피아노 진단 경고", "피아노 운반 150,000원" in page.inner_text("#finds"))
        for sp in ["bigFridge", "massage", "hanger", "wallTv"]:
            page.check("#specials input[data-sp=%s]" % sp)
        page.wait_for_timeout(250)
        ok("특수품목 5종 390,000", val(page, "#specTotal") == 390000, page.inner_text("#specTotal"))
        ok("특수품목 5종 표준 716,000", val(page, "#k-total") == 716000, page.inner_text("#k-total"))
        ok("특수품목 산출 행 수", page.eval_on_selector_all("#costBody tr", "e => e.length") == 11,
           page.eval_on_selector_all("#costBody tr", "e => e.length"))
        ok("특수품목 체크리스트", "시스템행거 추가금 60,000원" in page.inner_text("#checklist"))
        page.screenshot(path=os.path.join(SHOT, "05-special-items.png"), full_page=True)
        page.uncheck("#specials input[data-sp=piano]")
        page.wait_for_timeout(250)
        ok("피아노 해제 240,000", val(page, "#specTotal") == 240000 and val(page, "#k-total") == 566000)
        page.click("#presets .pill[data-preset=one-room]")
        page.wait_for_timeout(250)

        # 8. localStorage 저장·불러오기·삭제
        page.click("#presets .pill[data-preset=two-room]")
        page.wait_for_timeout(250)
        page.click("#btnSaveSlot")
        page.wait_for_timeout(350)
        ok("저장 슬롯 1개", page.eval_on_selector_all("#slotList .slot", "e => e.length") == 1)
        slot_txt = page.inner_text("#slotList")
        ok("저장 슬롯 내용", "투룸 2.5톤 반포장" in slot_txt and "12.58 CBM" in slot_txt and "1,440,000원" in slot_txt, slot_txt)
        ok("저장 토스트", "저장했습니다" in page.inner_text("#toast"), page.inner_text("#toast"))
        ok("localStorage 저장됨", page.evaluate("!!localStorage.getItem('movequote-guard.slots.v1')"))
        page.click("#presets .pill[data-preset=thirty-pyeong]")
        page.wait_for_timeout(250)
        ok("불러오기 전 프리셋3", val(page, "#k-total") == 2440000)
        page.click("#slotList .slot button[data-act=load]")
        page.wait_for_timeout(400)
        ok("불러오기 표준 복원 1,440,000", val(page, "#k-total") == 1440000, page.inner_text("#k-total"))
        ok("불러오기 CBM 복원 12.58", val(page, "#k-cbm") == 12.58)
        ok("불러오기 판정 복원 주의", page.inner_text("#vbadgeText").strip() == "주의")
        ok("불러오기 프리셋 표시 복원", page.eval_on_selector("#presets .pill.on", "e => e.getAttribute('data-preset')") == "two-room")
        ok("불러오기 안내 문구", "불러온 조건" in page.inner_text("#presetNote"), page.inner_text("#presetNote"))
        ok("불러오기 후 업체 견적 1,850,000", page.eval_on_selector("#in-quote", "e => e.value") == "1850000")
        # 두 번째 저장 → 2개, 삭제 → 1개
        page.click("#btnSaveSlot")
        page.wait_for_timeout(300)
        ok("저장 슬롯 2개", page.eval_on_selector_all("#slotList .slot", "e => e.length") == 2)
        page.click("#slotList .slot:first-child button[data-act=del]")
        page.wait_for_timeout(300)
        ok("삭제 후 슬롯 1개", page.eval_on_selector_all("#slotList .slot", "e => e.length") == 1)
        # 새로고침 후에도 localStorage 유지
        page.reload(wait_until="load")
        page.wait_for_selector("#vbadgeText")
        page.wait_for_timeout(300)
        ok("새로고침 후 슬롯 유지", page.eval_on_selector_all("#slotList .slot", "e => e.length") == 1)
        ok("새로고침 후 프리셋1 초기화", val(page, "#k-total") == 326000)
        page.click("#slotList .slot button[data-act=del]")
        page.wait_for_timeout(250)
        ok("슬롯 전체 삭제", "저장한 조건이 없습니다" in page.inner_text("#slotList"))

        # 9. CSV 내려받기
        page.click("#presets .pill[data-preset=two-room]")
        page.wait_for_timeout(250)
        with page.expect_download() as dl:
            page.click("#btnCsv")
        d = dl.value
        cpath = os.path.join(ROOT, "test-export.csv")
        d.save_as(cpath)
        raw = open(cpath, encoding="utf-8-sig").read()
        lines = [ln for ln in raw.splitlines() if ln.strip()]
        ok("CSV 파일명", d.suggested_filename.startswith("movequote-guard_") and d.suggested_filename.endswith(".csv"), d.suggested_filename)
        ok("CSV 헤더", lines[0] == "구분,항목,수량,단가(원),금액(원),비고", lines[0])
        ok("CSV 짐 행 11개", len([ln for ln in lines if ln.startswith("짐,")]) == 11, len([ln for ln in lines if ln.startswith("짐,")]))
        ok("CSV 퀸 침대 행", "짐,퀸·더블 침대 (프레임 포함),1,,,2.2 CBM × 1 = 2.2 CBM · 침실·거실 가구" in raw)
        ok("CSV 차량 행", "차량,권장 2.5톤 (적재율 89.8%),1,,," in raw, [ln for ln in lines if ln.startswith("차량,")])
        ok("CSV 기본 운임 행", "기본 운임 (반포장이사 · 2.5톤),1,800000,800000" in raw)
        ok("CSV 출발지 행", "출발지 엘리베이터 8층,1,130000,130000" in raw)
        ok("CSV 특수품목 행", "특수품목 — 벽걸이 TV 해체·설치,1,50000,50000" in raw)
        ok("CSV 날짜 할증 행", "날짜 할증 (손없는날 +20% · 주말 +10% · 월말 +5%),,,280000" in raw, [ln for ln in lines if "날짜 할증" in ln])
        ok("CSV 합계 행", "합계,표준 견적,1,,1440000" in raw)
        ok("CSV 판정 행", '판정,업체 견적,1,,1850000,"주의 — 업체 견적 1,850,000원' in raw, [ln for ln in lines if "업체 견적" in ln])
        ok("CSV 차이 행", "판정,표준 대비 차이,,,410000" in raw and "28.5%" in raw)
        ok("CSV 줄 수", len(lines) == 22, len(lines))
        os.remove(cpath)

        # 10. 요약·체크리스트·특약 문구 복사
        page.click("#btnSummary")
        page.wait_for_timeout(350)
        clip = page.evaluate("navigator.clipboard.readText()")
        ok("요약 복사 헤더", clip.startswith("[이사 견적 요약 — MoveQuote Guard]"), clip[:40])
        ok("요약 복사 내용", "반포장이사" in clip and "12.58 CBM" in clip and "1,440,000" in clip and "1,850,000" in clip and "주의" in clip, clip[:200])
        ok("요약 복사 참고용 고지", "참고용 시뮬레이션" in clip and "이사화물 표준약관" in clip)
        page.click("#btnCopyChecklist")
        page.wait_for_timeout(350)
        clip2 = page.evaluate("navigator.clipboard.readText()")
        ok("체크리스트 복사", clip2.startswith("[MoveQuote Guard]") and "□" in clip2 and "표준약관 제8조" in clip2 and "최종 확인" in clip2, clip2[:80])
        page.click("#btnCopyClause")
        page.wait_for_timeout(350)
        clip3 = page.evaluate("navigator.clipboard.readText()")
        ok("특약 복사 헤더", clip3.startswith("[이사 계약서 특약 문구 — MoveQuote Guard]"), clip3[:40])
        ok("특약 복사 내용", "1,850,000원" in clip3 and "표준약관 제8조 제2항" in clip3 and "표준약관 제8조 제3항" in clip3 and "2.5톤" in clip3 and "1,296,000~1,656,000" in clip3)

        # 11. 인쇄 스타일 + PDF 1장
        page.emulate_media(media="print")
        page.wait_for_timeout(250)
        ok("인쇄에서 입력 숨김", page.eval_on_selector(".inputs-panel", "e => getComputedStyle(e).display") == "none")
        ok("인쇄 제목 보임", page.eval_on_selector(".print-head", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 내보내기 패널 숨김", page.eval_on_selector("#btnSummary", "e => getComputedStyle(e.closest('.panel')).display") == "none")
        ok("인쇄에서 층수표 숨김", page.eval_on_selector("#ladderTable", "e => getComputedStyle(e.closest('.panel')).display") == "none")
        ok("인쇄에서 견적 바 숨김", page.eval_on_selector(".qbar", "e => getComputedStyle(e).display") == "none")
        ok("인쇄에서 CTA 숨김", page.eval_on_selector(".cta-bar", "e => getComputedStyle(e).display") == "none")
        ok("인쇄 판정 보임", page.eval_on_selector("#verdict", "e => getComputedStyle(e).display") != "none")
        ok("인쇄 법적 고지 보임", page.eval_on_selector(".print-legal", "e => getComputedStyle(e).display") != "none")
        ok("인쇄 특약 문구 보임", page.eval_on_selector("#clauseText", "e => getComputedStyle(e).display") != "none")
        ok("인쇄 머리 판정", "주의" in page.inner_text("#p-verdict"), page.inner_text("#p-verdict"))
        ok("인쇄 머리 요약", "12.58 CBM" in page.inner_text("#p-summary") and "1,440,000" in page.inner_text("#p-summary"), page.inner_text("#p-summary"))
        page.screenshot(path=os.path.join(SHOT, "06-print.png"), full_page=True)
        pdf_path = os.path.join(SHOT, "07-print.pdf")
        page.pdf(format="A4", print_background=True, path=pdf_path)
        ok("인쇄 PDF 생성", os.path.getsize(pdf_path) > 15000, os.path.getsize(pdf_path))
        try:
            from pypdf import PdfReader
            pages = len(PdfReader(pdf_path).pages)
            ok("인쇄 PDF 1장", pages == 1, pages)
        except Exception as e:
            ok("인쇄 PDF 장수 확인", False, "pypdf 실패: %s" % str(e)[:60])
        page.emulate_media(media="screen")
        page.wait_for_timeout(200)

        # 12. 모바일 390px
        mob = ctx.new_page()
        mob.set_viewport_size({"width": 390, "height": 844})
        merr = []
        mob.on("console", lambda m: merr.append(m.text) if m.type == "error" else None)
        mob.on("pageerror", lambda e: merr.append(str(e)))
        mob.goto(BASE + "/", wait_until="load")
        mob.wait_for_selector("#vbadgeText")
        mob.wait_for_timeout(300)
        ok("모바일 초기 판정 표시", mob.inner_text("#vbadgeText").strip() == "적정", mob.inner_text("#vbadgeText"))
        ok("모바일 가로 스크롤 없음",
           mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        ok("모바일 품목 행 29", mob.eval_on_selector_all("#itemList .item-row", "e => e.length") == 29)
        ok("모바일 차량 표 5행", mob.eval_on_selector_all("#tierBody tr", "e => e.length") == 5)
        ok("모바일 CTA 바 보임", mob.eval_on_selector(".cta-bar", "e => e.getBoundingClientRect().height") > 40,
           mob.eval_on_selector(".cta-bar", "e => e.getBoundingClientRect().height"))
        ok("모바일 CTA 링크 2개", mob.eval_on_selector_all(".cta-bar a", "e => e.length") == 2)
        ok("본문이 CTA에 가리지 않음",
           mob.evaluate("""() => { const b=document.body; const bar=document.querySelector('.cta-bar');
              const pb=parseFloat(getComputedStyle(b).paddingBottom); return pb >= bar.getBoundingClientRect().height - 2; }"""))
        small = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('.btn, .pill, .qbtn, input[type=text], input[type=number], input[type=date], select, .chk, .slot-btn, .cta-bar a')];
          return els.filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
                    .map(e => ({t: e.tagName + ':' + (e.id || e.className), h: Math.round(e.getBoundingClientRect().height)}))
                    .filter(x => x.h < 44);
        }""")
        ok("모바일 터치 영역 44px 이상", len(small) == 0, small[:5])
        fs = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('#itemList input[type=number], #in-moveType, #in-date, #in-distance, #in-quote, #in-originMethod, #in-originFloor, #in-destMethod, #in-destFloor')];
          return els.map(e => parseFloat(getComputedStyle(e).fontSize)).sort((a, b) => a - b)[0];
        }""")
        ok("모바일 입력 글자 16px 이상", fs >= 16, fs)
        ok("모바일 표 내부 스크롤", mob.eval_on_selector(".tbl-wrap", "e => getComputedStyle(e).overflowX") == "auto")
        mob.click("#presets .pill[data-preset=two-room]")
        mob.wait_for_timeout(350)
        ok("모바일 프리셋 전환", val(mob, "#k-total") == 1440000 and mob.inner_text("#vbadgeText").strip() == "주의", mob.inner_text("#k-total"))
        ok("모바일 전환 후 가로 스크롤 없음",
           mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        mob.click("#itemList .item-row[data-item=bike] .item-chk")
        mob.wait_for_timeout(350)
        ok("모바일 품목 체크 동작", mob.eval_on_selector("#itemList .item-row[data-item=bike] [data-f=on]", "e => e.checked"))
        ok("모바일 품목 체크 후 CBM", val(mob, "#k-cbm") == 13.28, mob.inner_text("#k-cbm"))
        ok("모바일 품목 체크 후 가로 스크롤 없음",
           mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        mob.click("#itemList .item-row[data-item=bike] .qbtn[data-d='-1']")
        mob.wait_for_timeout(300)
        ok("모바일 수량 − 버튼", mob.eval_on_selector("#itemList .item-row[data-item=bike] [data-f=on]", "e => !e.checked"))
        mob.screenshot(path=os.path.join(SHOT, "08-mobile.png"), full_page=True)
        ok("모바일 콘솔 에러 0", len(merr) == 0, merr[:2])

        ok("page __errors 0", page.evaluate("window.__errors.length") == 0, page.evaluate("window.__errors"))
        ok("데스크톱 콘솔 에러 0", len(errors) == 0, errors[:3])
        browser.close()
finally:
    if srv:
        srv.terminate()

print("\nE2E %d/%d 통과" % (len([c for c in checks if c["pass"]]), len(checks)))
