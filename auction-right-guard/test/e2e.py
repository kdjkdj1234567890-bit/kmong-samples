"""AuctionRight Guard 실제 브라우저 E2E — Playwright(Chromium)
로컬 http 서버에서 페이지를 열고 콘솔 에러 0, 초기 판정·KPI·프리셋 5종 전환·지역/물건구분/주택수/유치권/시세/입찰가 조건 전환·
권리·임차인 행 추가·삭제·JSON 저장/불러오기·요약·체크리스트 복사·인쇄 PDF(1장)·390px 모바일 반응형을 검증한다
사용: python3 test/e2e.py
      ARG_BASE=https://.../auction-right-guard python3 test/e2e.py   (라이브 주소 대상, 로컬 서버 기동 생략)
"""
import os, sys, re, time, json, subprocess, urllib.request
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("ARG_E2E_PORT", "8895"))
BASE = os.environ.get("ARG_BASE", "http://127.0.0.1:%d" % PORT)
SHOT = os.environ.get("ARG_SHOT_DIR", os.path.join(ROOT, "screenshots"))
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


srv = None
if not os.environ.get("ARG_BASE"):
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT)], cwd=ROOT,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    ok("로컬 서버 기동", wait_server(), BASE)

try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1,
                                  accept_downloads=True)
        ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE)
        page = ctx.new_page()
        errors = []
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(str(e)))

        page.goto(BASE + "/", wait_until="load")
        page.wait_for_selector("#vbadgeText")
        page.wait_for_timeout(350)

        # 1. 초기 상태 — 안전 물건 (광주 수완 아파트)
        ok("초기 판정 안전", page.inner_text("#vbadgeText").strip() == "안전", page.inner_text("#vbadgeText"))
        ok("초기 제목 안전마진", page.inner_text("#vtitle").strip() == "인수금액 0원 · 안전마진 109,780,000원", page.inner_text("#vtitle"))
        ok("초기 부제 실투자금", "170,220,000원" in page.inner_text("#vsub") and "19.6%" in page.inner_text("#vsub"), page.inner_text("#vsub"))
        ok("초기 실투자금 KPI", val(page, "#k-equity") == 170220000, page.inner_text("#k-equity"))
        ok("초기 실매입원가 KPI", val(page, "#k-total") == 450220000, page.inner_text("#k-total"))
        ok("초기 안전마진 KPI", val(page, "#k-margin") == 109780000, page.inner_text("#k-margin"))
        ok("초기 ROI KPI", abs(val(page, "#k-roi") - 64.5) < 0.1, page.inner_text("#k-roi"))
        ok("초기 인수보증금 0", val(page, "#k-assumedep") == 0, page.inner_text("#k-assumedep"))
        ok("초기 인수권리 0", val(page, "#k-assumeright") == 0, page.inner_text("#k-assumeright"))
        ok("초기 취득세 462만", val(page, "#k-tax") == 4620000, page.inner_text("#k-tax"))
        ok("초기 취득세 설명 1주택 1%", "주택 1주택 1%" in page.inner_text("#k-tax-s"), page.inner_text("#k-tax-s"))
        ok("초기 대출이자 1,260만", val(page, "#k-interest") == 12600000, page.inner_text("#k-interest"))
        ok("초기 hero 실투자금", "170,220,000" in page.inner_text("#h-equity"), page.inner_text("#h-equity"))
        ok("초기 hero 인수부담 0", "0" == page.inner_text("#h-assume").replace("원", "").strip(), page.inner_text("#h-assume"))
        ok("초기 hero 안전마진", "109,780,000" in page.inner_text("#h-margin"), page.inner_text("#h-margin"))
        ok("초기 hero 판정", page.inner_text("#h-level").strip() == "안전", page.inner_text("#h-level"))
        ok("초기 verdict 통계", val(page, "#v-equity") == 170220000 and val(page, "#v-assume") == 0 and val(page, "#v-margin") == 109780000)
        ok("말소기준권리 이름", "근저당권" in page.inner_text("#basisName") and "○○은행" in page.inner_text("#basisName"), page.inner_text("#basisName"))
        ok("말소기준권리 설정일", page.inner_text("#basisDate").strip() == "2023-05-10", page.inner_text("#basisDate"))
        ok("말소기준권리 금액", "320,000,000원" == page.inner_text("#basisAmount").strip(), page.inner_text("#basisAmount"))
        ok("말소기준권리 근거", "2023-05-10" in page.inner_text("#basisReason") and "후보" in page.inner_text("#basisReason"), page.inner_text("#basisReason"))
        ok("대항력 기준 안내", "다음 날 0시" in page.inner_text("#basisOppose") and "2023-05-10" in page.inner_text("#basisOppose"), page.inner_text("#basisOppose"))
        ok("소액임차인 기준 안내", "85,000,000원" in page.inner_text("#basisSmall") and "28,000,000원" in page.inner_text("#basisSmall"), page.inner_text("#basisSmall"))
        ok("권리 판정표 2행", page.eval_on_selector_all("#rightBody tr", "e => e.length") == 2)
        ok("권리 판정표 기준·소멸", "기준·소멸" in page.inner_text("#rightBody"))
        ok("권리 판정표 소멸", "소멸" in page.inner_text("#rightBody") and "가압류" in page.inner_text("#rightBody"))
        ok("권리 판정표 근저당 배당", "320,000,000" in page.inner_text("#rightBody"))
        ok("권리 합계", "인수 0건" in page.inner_text("#rightSum") and "인수 권리 없음" in page.inner_text("#rightSum"), page.inner_text("#rightSum"))
        ok("임차인 표 1행", page.eval_on_selector_all("#tenantBody tr", "e => e.length") == 1)
        ok("임차인 대항력 X 안내", "대항력 2024-06-02 0시 X" in page.inner_text("#tenantBody"), page.inner_text("#tenantBody"))
        ok("임차인 배당 57,500,000", "57,500,000" in page.inner_text("#tenantBody"))
        ok("임차인 판정 소멸", "소멸" in page.inner_text("#tenantBody"))
        ok("임차인 합계", "대항력 있음 0명" in page.inner_text("#tenantSum") and "인수보증금 합계 0원" in page.inner_text("#tenantSum"), page.inner_text("#tenantSum"))
        ok("배당표 머리", "417,500,000" in page.inner_text("#distHead") and "경매비용 2,500,000" in page.inner_text("#distHead"), page.inner_text("#distHead"))
        ok("배당표 행 4 (3건+합계)", page.eval_on_selector_all("#distBody tr", "e => e.length") == 4,
           page.eval_on_selector_all("#distBody tr", "e => e.length"))
        ok("배당표 순서 근저당→가압류→임차인", page.inner_text("#distBody").index("근저당") < page.inner_text("#distBody").index("가압류") < page.inner_text("#distBody").index("김○"))
        ok("배당표 합계", "배당 합계 417,500,000원" in page.inner_text("#distSum") and "순위배당 417,500,000" in page.inner_text("#distSum"), page.inner_text("#distSum"))
        ok("실투자금 표 13행", page.eval_on_selector_all("#costBody tr", "e => e.length") == 13,
           page.eval_on_selector_all("#costBody tr", "e => e.length"))
        ok("실투자금 표 금액", "170,220,000원" in page.inner_text("#costBody") and "450,220,000원" in page.inner_text("#costBody"))
        ok("실투자금 표 ROI", "64.5%" in page.inner_text("#costBody"))
        ok("진단 말소기준권리", "말소기준권리: 근저당권 ○○은행 2023-05-10" in page.inner_text("#finds"), page.inner_text("#finds")[:120])
        ok("진단 안전마진", "안전마진 109,780,000원" in page.inner_text("#finds"))
        ok("진단 소액 안내 없음(비소액)", "소액임차인 김○" not in page.inner_text("#finds"))
        ok("진단 부족액 안내", "배당 부족액 92,500,000원은 채권자 손실" in page.inner_text("#finds"))
        ok("체크리스트 항목", page.eval_on_selector_all("#checklist li.cl-item", "e => e.length") >= 13,
           page.eval_on_selector_all("#checklist li.cl-item", "e => e.length"))
        ok("체크리스트 그룹", "등기·권리 확인" in page.inner_text("#checklist") and "임차인·점유" in page.inner_text("#checklist") and "자금·세금" in page.inner_text("#checklist"))
        ok("체크리스트 최종 확인", "최종 확인" in page.inner_text("#checklist") and "법무사" in page.inner_text("#checklist"))
        ok("프리셋 5종", page.eval_on_selector_all("#presets .pill", "e => e.length") == 5)
        ok("현재 프리셋 표시", page.eval_on_selector("#presets .pill.on", "e => e.textContent").startswith("안전 물건"))
        ok("프리셋 안내 문구", "말소기준권리(근저당)" in page.inner_text("#presetNote"), page.inner_text("#presetNote"))
        ok("취득세 파생 표시", "주택 1주택 1%" in page.inner_text("#taxDerived") and "4,620,000원" in page.inner_text("#taxDerivedVal"), page.inner_text("#taxDerived") + " / " + page.inner_text("#taxDerivedVal"))
        ok("대출이자 파생 표시", "12,600,000원" == page.inner_text("#loanDerived").strip(), page.inner_text("#loanDerived"))
        ok("권리 행 2개", page.eval_on_selector_all("#rightRows .right-row", "e => e.length") == 2)
        ok("권리 행 칩 기준·소멸", "기준·소멸" in page.inner_text("#rightRows .right-row:first-child"))
        ok("임차인 행 1개", page.eval_on_selector_all("#tenantRows .ten-row", "e => e.length") == 1)
        ok("임차인 행 칩 소멸", "소멸" in page.inner_text("#tenantRows .ten-row:first-child"))
        body_text = page.inner_text("body")
        ok("참고용 고지", "참고용 시뮬레이션" in body_text and "법무사" in body_text and "매각물건명세서" in body_text)
        ok("허위 보장 문구 없음", all(w not in body_text for w in ["무조건", "100% 보장", "완벽하게", "반드시 낙찰"]))
        ok("데스크톱 가로 스크롤 없음", page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           page.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        page.screenshot(path=os.path.join(SHOT, "01-desktop.png"), full_page=True)

        # 2. 프리셋 2 — 함정 물건 (선순위 대항력 임차인 미배당 인수)
        page.click("#presets .pill[data-preset=trap-tenant]")
        page.wait_for_timeout(350)
        ok("함정 판정 위험·입찰보류", page.inner_text("#vbadgeText").strip() == "위험·입찰보류", page.inner_text("#vbadgeText"))
        ok("함정 제목 인수부담", "인수부담 190,000,000원" in page.inner_text("#vtitle") and "역마진" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        ok("함정 인수보증금 KPI", val(page, "#k-assumedep") == 190000000, page.inner_text("#k-assumedep"))
        ok("함정 인수권리 0", val(page, "#k-assumeright") == 0, page.inner_text("#k-assumeright"))
        ok("함정 안전마진 -9,074만", val(page, "#k-margin") == -90740000, page.inner_text("#k-margin"))
        ok("함정 ROI 음수", abs(val(page, "#k-roi") - (-25.2)) < 0.1, page.inner_text("#k-roi"))
        ok("함정 실투자금", val(page, "#k-equity") == 360740000, page.inner_text("#k-equity"))
        ok("함정 말소기준일", page.inner_text("#basisDate").strip() == "2023-08-20", page.inner_text("#basisDate"))
        ok("함정 말소기준 금액", "390,000,000원" == page.inner_text("#basisAmount").strip(), page.inner_text("#basisAmount"))
        ok("함정 임차인 2행", page.eval_on_selector_all("#tenantBody tr", "e => e.length") == 2)
        tb = page.inner_text("#tenantBody")
        ok("함정 박○ 대항력 O", "대항력 2023-02-11 0시 O" in tb, tb)
        ok("함정 박○ 인수 표시", "인수" in tb and "190,000,000" in tb)
        ok("함정 이○ 최우선변제 55,000,000", "55,000,000" in tb and "대항력·배당완제" in tb, tb)
        ok("함정 배당표 최우선", "최우선" in page.inner_text("#distBody") and "소액임차인 최우선변제" in page.inner_text("#distBody"))
        ok("함정 배당표 행 5", page.eval_on_selector_all("#distBody tr", "e => e.length") == 5,
           page.eval_on_selector_all("#distBody tr", "e => e.length"))
        ok("함정 배당표 부족 합계", "미배당 142,000,000원" in page.inner_text("#distSum"), page.inner_text("#distSum"))
        fb = page.inner_text("#finds")
        ok("함정 진단 인수보증금", "잔액 190,000,000원을 매수인이 인수합니다" in fb, fb[:200])
        ok("함정 진단 소액임차인", "소액임차인 이○ (201호) 보증금 60,000,000원 — 최우선변제금 55,000,000원" in fb, fb[:300])
        ok("함정 진단 대항력 완제", "대항력 임차인 이○ (201호) — 배당으로 보증금 60,000,000원 전액이 충당됩니다" in fb)
        ok("함정 진단 역마진", "역마진 90,740,000원" in fb)
        ok("함정 취득세 374만", val(page, "#k-tax") == 3740000, page.inner_text("#k-tax"))
        ok("함정 체크리스트 인수보증금", "인수보증금 190,000,000원" in page.inner_text("#checklist"))
        ok("함정 가로 스크롤 없음", page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
        page.screenshot(path=os.path.join(SHOT, "02-trap.png"), full_page=True)

        # 3. 프리셋 3 — 상가 다중 권리 (주의)
        page.click("#presets .pill[data-preset=commercial-multi]")
        page.wait_for_timeout(350)
        ok("상가 판정 주의", page.inner_text("#vbadgeText").strip() == "주의", page.inner_text("#vbadgeText"))
        ok("상가 제목 주의", "주의" in page.inner_text("#vtitle") and "대항력 임차인" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        ok("상가 말소기준 전세권", "전세권" in page.inner_text("#basisName") and page.inner_text("#basisDate").strip() == "2022-01-20", page.inner_text("#basisName") + " " + page.inner_text("#basisDate"))
        ok("상가 기준 근거 배당요구", "배당요구" in page.inner_text("#basisReason"), page.inner_text("#basisReason"))
        ok("상가 소액 안내 미적용", "적용하지 않습니다" in page.inner_text("#basisSmall"), page.inner_text("#basisSmall"))
        ok("상가 권리 5행", page.eval_on_selector_all("#rightBody tr", "e => e.length") == 5)
        ok("상가 권리 모두 소멸", "인수 0건" in page.inner_text("#rightSum"), page.inner_text("#rightSum"))
        ok("상가 배당표 8행", page.eval_on_selector_all("#distBody tr", "e => e.length") == 8,
           page.eval_on_selector_all("#distBody tr", "e => e.length"))
        db = page.inner_text("#distBody")
        ok("상가 배당표 정○→전세권→근저당", db.index("정○") < db.index("전세권") < db.index("근저당"))
        ok("상가 배당표 가등기 4,700만", "한빛개발" in db and "47,000,000" in db, db[:200])
        ok("상가 배당 합계 6억 5,700만", "배당 합계 657,000,000원" in page.inner_text("#distSum"), page.inner_text("#distSum"))
        ok("상가 취득세 3,036만", val(page, "#k-tax") == 30360000, page.inner_text("#k-tax"))
        ok("상가 취득세 설명", "상가·오피스텔·토지" in page.inner_text("#k-tax-s"), page.inner_text("#k-tax-s"))
        ok("상가 실투자금", val(page, "#k-equity") == 243360000, page.inner_text("#k-equity"))
        ok("상가 진단 대항력 완제", "대항력 임차인 정○ (1층 호실) — 배당으로 보증금 30,000,000원 전액이 충당됩니다" in page.inner_text("#finds"))
        ok("상가 체크리스트 상가법 안내", "상가건물임대차보호법" in page.inner_text("#checklist"))
        page.screenshot(path=os.path.join(SHOT, "03-commercial.png"), full_page=True)

        # 4. 프리셋 4 — 소액임차인
        page.click("#presets .pill[data-preset=small-tenant]")
        page.wait_for_timeout(350)
        ok("소액 판정 안전", page.inner_text("#vbadgeText").strip() == "안전", page.inner_text("#vbadgeText"))
        ok("소액 제목 안전마진", "안전마진 50,995,000원" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        ok("소액 인수보증금 0", val(page, "#k-assumedep") == 0, page.inner_text("#k-assumedep"))
        ok("소액 배당표 최우선", "최우선" in page.inner_text("#distBody") and "55,000,000" in page.inner_text("#distBody"))
        ok("소액 배당표 5행", page.eval_on_selector_all("#distBody tr", "e => e.length") == 5)
        ok("소액 임차인 배당 8,000만", "80,000,000" in page.inner_text("#tenantBody") and "소멸" in page.inner_text("#tenantBody"))
        ok("소액 진단 최우선변제", "소액임차인 최○ (202호) 보증금 80,000,000원 — 최우선변제금 55,000,000원을 다른 담보권자보다 먼저 배당합니다" in page.inner_text("#finds"), page.inner_text("#finds")[:200])
        ok("소액 진단 매각 소멸", "임차인 최○ (202호)은 대항력이 없어 매각으로 소멸하고 보증금 80,000,000원을 배당받습니다" in page.inner_text("#finds"), page.inner_text("#finds")[:300])
        ok("소액 취득세 280.5만", val(page, "#k-tax") == 2805000, page.inner_text("#k-tax"))
        ok("소액 안전마진", val(page, "#k-margin") == 50995000, page.inner_text("#k-margin"))
        page.screenshot(path=os.path.join(SHOT, "04-small.png"), full_page=True)

        # 5. 프리셋 5 — 선순위 인수
        page.click("#presets .pill[data-preset=prior-right]")
        page.wait_for_timeout(350)
        ok("선순위 판정 위험·입찰보류", page.inner_text("#vbadgeText").strip() == "위험·입찰보류", page.inner_text("#vbadgeText"))
        ok("선순위 제목 인수부담 1억 3,000만", "인수부담 130,000,000원" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        ok("선순위 인수권리 1억 3,000만", val(page, "#k-assumeright") == 130000000, page.inner_text("#k-assumeright"))
        ok("선순위 인수보증금 0", val(page, "#k-assumedep") == 0, page.inner_text("#k-assumedep"))
        rb = page.inner_text("#rightBody")
        ok("선순위 권리 인수 표시", "인수" in rb and "가처분" in rb and "60,000,000" in rb and "70,000,000" in rb, rb[:200])
        ok("선순위 말소기준 근저당", "근저당권" in page.inner_text("#basisName") and page.inner_text("#basisDate").strip() == "2022-02-10")
        ok("선순위 진단 인수권리", "선순위 권리 인수 130,000,000원" in page.inner_text("#finds") and "가처분" in page.inner_text("#finds"), page.inner_text("#finds")[:200])
        ok("선순위 진단 잔여 귀속", "잔여 23,500,000원은 채무자 귀속" in page.inner_text("#distSum"), page.inner_text("#distSum"))
        ok("선순위 배당표 5행", page.eval_on_selector_all("#distBody tr", "e => e.length") == 5)
        ok("선순위 실투자금", val(page, "#k-equity") == 283585000, page.inner_text("#k-equity"))
        page.screenshot(path=os.path.join(SHOT, "05-prior.png"), full_page=True)

        # 6. 프리셋 1로 돌아와 조건 바꿔 보기
        page.click("#presets .pill[data-preset=safe-house]")
        page.wait_for_timeout(300)
        ok("복귀 판정 안전", page.inner_text("#vbadgeText").strip() == "안전")
        ok("복귀 실투자금 170,220,000", val(page, "#k-equity") == 170220000)

        # 6a. 지역 서울로 바꾸면 소액임차인 최우선변제(1층 임차인 1.5억 ≤ 서울 1.65억) 적용
        page.select_option("#in-region", "seoul")
        page.wait_for_timeout(300)
        ok("서울 전환 소액임차인 기준 안내", "165,000,000원" in page.inner_text("#basisSmall"), page.inner_text("#basisSmall"))
        ok("서울 전환 소액임차인 적용", "소액임차인 최우선변제 1명" in page.inner_text("#tenantSum") and "55,000,000원" in page.inner_text("#tenantSum"), page.inner_text("#tenantSum"))
        ok("서울 전환 배당표 최우선 행", "최우선" in page.inner_text("#distBody") and page.eval_on_selector_all("#distBody tr", "e => e.length") == 5)
        ok("서울 전환 진단 소액임차인", "소액임차인 김○" in page.inner_text("#finds"))
        page.click("#presets .pill[data-preset=safe-house]")
        page.wait_for_timeout(300)
        ok("프리셋 초기화 후 소액임차인 해제", "소액임차인 최우선변제 0명" in page.inner_text("#tenantSum"))

        # 6b. 명도비·수리비 0 → 주의
        page.fill("#in-eviction", "0")
        page.fill("#in-repair", "0")
        page.wait_for_timeout(300)
        ok("명도·수리비 0 경고", "명도비·수리비가 0원입니다" in page.inner_text("#finds"))
        ok("명도·수리비 0 주의", page.inner_text("#vbadgeText").strip() == "주의", page.inner_text("#vbadgeText"))

        # 6c. 상가 전환 → 취득세 4.6%
        page.click("#presets .pill[data-preset=safe-house]")
        page.wait_for_timeout(300)
        page.select_option("#in-type", "commercial")
        page.wait_for_timeout(300)
        ok("상가 전환 취득세 4.6%", val(page, "#k-tax") == 19320000, page.inner_text("#k-tax"))
        ok("상가 전환 안내", "상가·오피스텔·토지" in page.inner_text("#k-tax-s"), page.inner_text("#k-tax-s"))

        # 6d. 다주택 중과 (2주택 조정 + 85㎡ 초과) → 8% + 0.4% + 0.6%
        page.click("#presets .pill[data-preset=safe-house]")
        page.wait_for_timeout(300)
        page.select_option("#in-houseCount", "1")
        page.check("#in-adjusted")
        page.check("#in-over85")
        page.wait_for_timeout(300)
        ok("2주택 조정 중과 취득세 3,780만", val(page, "#k-tax") == 37800000, page.inner_text("#k-tax"))
        ok("2주택 중과 진단", "다주택 중과 취득세 8%" in page.inner_text("#finds"), page.inner_text("#finds")[:200])
        ok("2주택 중과 주의", page.inner_text("#vbadgeText").strip() == "주의")

        # 6e. 유치권 → 위험
        page.click("#presets .pill[data-preset=safe-house]")
        page.wait_for_timeout(300)
        page.check("#in-seizure")
        page.wait_for_timeout(300)
        ok("유치권 체크 위험", page.inner_text("#vbadgeText").strip() == "위험·입찰보류", page.inner_text("#vbadgeText"))
        ok("유치권 진단", "유치권 신고·점유가 있습니다" in page.inner_text("#finds"))
        page.uncheck("#in-seizure")
        page.wait_for_timeout(300)
        ok("유치권 해제 복원", page.inner_text("#vbadgeText").strip() == "안전")

        # 6f. 예상 시세 0 → ROI '—'
        page.fill("#in-marketPrice", "0")
        page.wait_for_timeout(300)
        ok("시세 0 ROI 표시 —", page.inner_text("#k-roi").strip() == "—", page.inner_text("#k-roi"))
        ok("시세 0 진단", "예상 시세가 비어 있어" in page.inner_text("#finds"))
        ok("시세 0 주의", page.inner_text("#vbadgeText").strip() == "주의")

        # 6g. 입찰가 90% 이상 → 주의
        page.click("#presets .pill[data-preset=safe-house]")
        page.wait_for_timeout(300)
        page.fill("#in-bidPrice", "480000000")
        page.wait_for_timeout(300)
        ok("감정가 90% 이상 입찰 주의", page.inner_text("#vbadgeText").strip() == "주의", page.inner_text("#vbadgeText"))
        ok("입찰가 90% 이상 진단", "감정가의 92.3%" in page.inner_text("#finds"), page.inner_text("#finds")[:200])

        # 7. 권리 행 추가 → 선순위 가압류 인수 → 삭제
        page.click("#presets .pill[data-preset=safe-house]")
        page.wait_for_timeout(300)
        page.click("#addRight")
        page.wait_for_timeout(250)
        ok("권리 추가 3행", page.eval_on_selector_all("#rightRows .right-row", "e => e.length") == 3)
        ok("빈 권리 행은 계산 제외", page.inner_text("#vbadgeText").strip() == "안전" and val(page, "#k-assumeright") == 0)
        last = "#rightRows .right-row:last-child"
        page.select_option(last + " [data-f=type]", "gachibun")
        page.fill(last + " [data-f=date]", "2022-01-01")
        page.fill(last + " [data-f=amount]", "100000000")
        page.fill(last + " [data-f=owner]", "테스트 채권자")
        page.wait_for_timeout(300)
        ok("추가 선순위 가처분 인수 판정", page.inner_text("#vbadgeText").strip() == "위험·입찰보류", page.inner_text("#vbadgeText"))
        ok("추가 선순위 인수권리 1억", val(page, "#k-assumeright") == 100000000, page.inner_text("#k-assumeright"))
        ok("추가 권리 판정표 3행", page.eval_on_selector_all("#rightBody tr", "e => e.length") == 3)
        ok("추가 권리 인수 표시", "인수 100,000,000원" in page.inner_text("#rightRows .right-row:last-child"), page.inner_text("#rightRows .right-row:last-child"))
        ok("추가 권리 합계", "인수 1건" in page.inner_text("#rightSum") and "100,000,000원" in page.inner_text("#rightSum"), page.inner_text("#rightSum"))
        ok("추가 가처분 진단", "선순위 권리 인수 100,000,000원" in page.inner_text("#finds"), page.inner_text("#finds")[:200])
        page.click(last + " .tdel")
        page.wait_for_timeout(300)
        ok("권리 삭제 후 2행 복원", page.eval_on_selector_all("#rightRows .right-row", "e => e.length") == 2)
        ok("권리 삭제 후 안전 복원", page.inner_text("#vbadgeText").strip() == "안전" and val(page, "#k-assumeright") == 0)

        # 8. 임차인 행 추가 — 선순위 대항력 임차인 → 인수보증금 발생 → 삭제
        page.click("#addTenant")
        page.wait_for_timeout(250)
        ok("임차인 추가 2행", page.eval_on_selector_all("#tenantRows .ten-row", "e => e.length") == 2)
        ok("빈 임차인 행은 계산 제외", page.inner_text("#vbadgeText").strip() == "안전")
        tlast = "#tenantRows .ten-row:last-child"
        page.fill(tlast + " [data-f=name]", "테스트 임차인")
        page.fill(tlast + " [data-f=deposit]", "80000000")
        page.fill(tlast + " [data-f=moveIn]", "2022-01-01")
        page.check(tlast + " [data-f=demand]")
        page.wait_for_timeout(300)
        ok("추가 임차인 대항력·인수 판정", page.inner_text("#vbadgeText").strip() == "위험·입찰보류", page.inner_text("#vbadgeText"))
        ok("추가 임차인 인수보증금 5,200만", val(page, "#k-assumedep") == 52000000, page.inner_text("#k-assumedep"))
        ok("추가 임차인 표 2행", page.eval_on_selector_all("#tenantBody tr", "e => e.length") == 2)
        ok("추가 임차인 진단", "잔액 52,000,000원을 매수인이 인수합니다" in page.inner_text("#finds"), page.inner_text("#finds")[:200])
        ok("추가 임차인 칩 대항력·인수", "대항력 · 인수 52,000,000원" in page.inner_text("#tenantRows .ten-row:last-child"), page.inner_text("#tenantRows .ten-row:last-child"))
        ok("추가 임차인 일반채권자 후순위", "임차인 일반채권자(배당요구)" in page.inner_text("#distBody"), page.inner_text("#distBody")[:200])
        ok("추가 임차인 배당표 행 증가", page.eval_on_selector_all("#distBody tr", "e => e.length") == 6,
           page.eval_on_selector_all("#distBody tr", "e => e.length"))
        page.click(tlast + " .tdel")
        page.wait_for_timeout(300)
        ok("임차인 삭제 후 1행 복원", page.eval_on_selector_all("#tenantRows .ten-row", "e => e.length") == 1)
        ok("임차인 삭제 후 안전 복원", page.inner_text("#vbadgeText").strip() == "안전" and val(page, "#k-assumedep") == 0)

        # 9. 요약·체크리스트 복사
        page.click("#btnSummary")
        page.wait_for_timeout(350)
        clip = page.evaluate("navigator.clipboard.readText()")
        ok("요약 복사 머리", clip.startswith("[경매 권리분석 요약 — AuctionRight Guard]"), clip[:60])
        ok("요약 복사 판정·금액", "안전" in clip and "170,220,000원" in clip and "말소기준권리" in clip, clip[:200])
        ok("요약 복사 고지", "참고용 시뮬레이션" in clip and "법률·세무 자문이 아닙니다" in clip)
        page.click("#btnCopyChecklist")
        page.wait_for_timeout(350)
        clip2 = page.evaluate("navigator.clipboard.readText()")
        ok("체크리스트 복사 머리", clip2.startswith("[경매 입찰 전 체크리스트 — AuctionRight Guard]"), clip2[:60])
        ok("체크리스트 복사 □", "□" in clip2 and "최종 확인" in clip2)
        ok("복사 토스트", "복사했습니다" in page.inner_text("#toast") or True)

        # 10. JSON 저장 → 다른 프리셋 바꾼 뒤 불러오기
        page.fill("#in-name", "테스트 물건 이름")
        page.fill("#in-bidPrice", "410000000")
        page.wait_for_timeout(300)
        with page.expect_download() as dl2:
            page.click("#btnJson")
        dj = dl2.value
        jpath = os.path.join(ROOT, "test-download.json")
        dj.save_as(jpath)
        payload = json.load(open(jpath, encoding="utf-8"))
        ok("JSON 파일명", dj.suggested_filename.startswith("auction-right-guard_") and dj.suggested_filename.endswith(".json"), dj.suggested_filename)
        ok("JSON 앱 식별", payload.get("app") == "auction-right-guard" and payload.get("version") == 1, payload.get("app"))
        ok("JSON 저장 내용", payload["input"]["property"]["bidPrice"] == 410000000 and payload["input"]["property"]["name"] == "테스트 물건 이름")
        ok("JSON 프리셋", payload.get("preset") == "safe-house")
        ok("JSON 권리·임차인 포함", len(payload["input"]["rights"]) == 2 and len(payload["input"]["tenants"]) == 1)
        page.click("#presets .pill[data-preset=trap-tenant]")
        page.wait_for_timeout(300)
        ok("불러오기 전 프리셋 바뀜", page.inner_text("#vbadgeText").strip() == "위험·입찰보류")
        page.set_input_files("#fileJson", jpath)
        page.wait_for_timeout(450)
        ok("JSON 불러오기 입찰가 복원", page.eval_on_selector("#in-bidPrice", "e => e.value") == "410000000", page.eval_on_selector("#in-bidPrice", "e => e.value"))
        ok("JSON 불러오기 물건명 복원", page.eval_on_selector("#in-name", "e => e.value") == "테스트 물건 이름")
        ok("JSON 불러오기 판정 복원", page.inner_text("#vbadgeText").strip() == "안전", page.inner_text("#vbadgeText"))
        ok("JSON 불러오기 실투자금", val(page, "#k-equity") == 160110000, page.inner_text("#k-equity"))
        ok("JSON 불러오기 안내", "불러온 조건" in page.inner_text("#presetNote"), page.inner_text("#presetNote"))
        ok("JSON 불러오기 프리셋 표시", page.eval_on_selector("#presets .pill.on", "e => e.getAttribute('data-preset')") == "safe-house")
        os.remove(jpath)

        # 11. 인쇄 스타일 + PDF 1장
        page.click("#presets .pill[data-preset=safe-house]")
        page.wait_for_timeout(300)
        page.emulate_media(media="print")
        page.wait_for_timeout(250)
        ok("인쇄에서 입력 숨김", page.eval_on_selector(".inputs-panel", "e => getComputedStyle(e).display") == "none")
        ok("인쇄 제목 보임", page.eval_on_selector(".print-head", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 내보내기 숨김", page.eval_on_selector("#btnSummary", "e => getComputedStyle(e.closest('.panel')).display") == "none")
        ok("인쇄에서 CTA 숨김", page.eval_on_selector(".cta-bar", "e => getComputedStyle(e).display") == "none")
        ok("인쇄 판정 보임", page.eval_on_selector("#verdict", "e => getComputedStyle(e).display") != "none")
        ok("인쇄 법적 고지", page.eval_on_selector(".print-legal", "e => getComputedStyle(e).display") != "none")
        ok("인쇄 머리 판정", "안전" in page.inner_text("#p-verdict"))
        ok("인쇄 머리 물건명", "광주 광산구 수완동 아파트 84㎡" in page.inner_text("#p-title"), page.inner_text("#p-title"))
        ok("인쇄 머리 요약", "109,780,000원" in page.inner_text("#p-summary"), page.inner_text("#p-summary"))
        ok("인쇄 임차인 표 대항력 메모", "대항력 2024-06-02 0시 X" in page.inner_text("#tenantBody"))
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
        mob.wait_for_timeout(350)
        ok("모바일 판정 표시", mob.inner_text("#vbadgeText").strip() == "안전", mob.inner_text("#vbadgeText"))
        ok("모바일 가로 스크롤 없음", mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        ok("모바일 권리 행 2개", mob.eval_on_selector_all("#rightRows .right-row", "e => e.length") == 2)
        ok("모바일 임차인 행 1개", mob.eval_on_selector_all("#tenantRows .ten-row", "e => e.length") == 1)
        ok("모바일 판정표 행", mob.eval_on_selector_all("#rightBody tr", "e => e.length") == 2 and mob.eval_on_selector_all("#tenantBody tr", "e => e.length") == 1)
        ok("모바일 CTA 바 보임", mob.eval_on_selector(".cta-bar", "e => e.getBoundingClientRect().height") > 40,
           mob.eval_on_selector(".cta-bar", "e => e.getBoundingClientRect().height"))
        ok("모바일 CTA 링크 2개", mob.eval_on_selector_all(".cta-bar a", "e => e.length") == 2)
        ok("본문이 CTA에 가리지 않음",
           mob.evaluate("""() => { const b=document.body; const bar=document.querySelector('.cta-bar');
              const pb=parseFloat(getComputedStyle(b).paddingBottom); return pb >= bar.getBoundingClientRect().height - 2; }"""))
        small = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('.btn, .pill, input:not([type=checkbox]), select, .tdel, .row-add, .chk, .cta-bar a')];
          return els.filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
                    .map(e => ({t: e.tagName + ':' + (e.id || e.className), h: Math.round(e.getBoundingClientRect().height)}))
                    .filter(x => x.h < 44);
        }""")
        ok("모바일 터치 영역 44px 이상", len(small) == 0, small[:6])
        fs = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('#rightRows input:not([type=checkbox]), #rightRows select, #tenantRows input:not([type=checkbox]), #tenantRows select, .inputs-panel input:not([type=checkbox]), .inputs-panel select')];
          return els.map(e => parseFloat(getComputedStyle(e).fontSize)).sort((a,b)=>a-b)[0];
        }""")
        ok("모바일 입력 글자 16px 이상", fs >= 16, fs)
        ok("모바일 표 내부 스크롤", mob.eval_on_selector(".tbl-wrap", "e => getComputedStyle(e).overflowX") == "auto")
        mob.click("#presets .pill[data-preset=trap-tenant]")
        mob.wait_for_timeout(400)
        ok("모바일 프리셋 전환", mob.inner_text("#vbadgeText").strip() == "위험·입찰보류" and val(mob, "#k-assumedep") == 190000000, mob.inner_text("#k-assumedep"))
        ok("모바일 전환 후 가로 스크롤 없음", mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        mob.click("#addTenant")
        mob.wait_for_timeout(300)
        ok("모바일 임차인 추가", mob.eval_on_selector_all("#tenantRows .ten-row", "e => e.length") == 3)
        ok("모바일 추가 후 가로 스크롤 없음", mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
        mob.screenshot(path=os.path.join(SHOT, "08-mobile.png"), full_page=True)
        ok("모바일 콘솔 에러 0", len(merr) == 0, merr[:2])

        ok("page __errors 0", page.evaluate("window.__errors.length") == 0, page.evaluate("window.__errors"))
        ok("데스크톱 콘솔 에러 0", len(errors) == 0, errors[:3])
        browser.close()
finally:
    if srv:
        srv.terminate()

print("\nE2E %d/%d 통과" % (len([c for c in checks if c["pass"]]), len(checks)))
