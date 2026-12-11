"""AMR Fleet Planner 실제 브라우저 E2E — Playwright(Chromium)
로컬 http 서버에서 페이지를 열고 콘솔 에러 0, 초기 판정·프리셋·병목 판정·복사·저장/불러오기·
CSV 다운로드·인쇄 스타일·모바일 반응형을 검증한다
사용: python3 test/e2e.py
"""
import os, sys, time, subprocess, urllib.request
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("AMRG_E2E_PORT", "8892"))
BASE = os.environ.get("AMRG_BASE", "http://127.0.0.1:%d" % PORT)
SHOT = os.environ.get("AMRG_SHOT_DIR", os.path.join(ROOT, "screenshots"))
os.makedirs(SHOT, exist_ok=True)
checks = []


def ok(name, cond, detail=""):
    checks.append({"check": name, "pass": bool(cond), "detail": str(detail)})
    print(("PASS " if cond else "FAIL ") + name + ((" — " + str(detail)) if detail else ""))
    if not cond:
        raise AssertionError(name + " " + str(detail))


def wait_server():
    for _ in range(60):
        try:
            urllib.request.urlopen(BASE + "/", timeout=1).read()
            return True
        except Exception:
            time.sleep(0.1)
    return False


def fleet_text(page):
    return page.inner_text("#k-fleet b").replace("\n", "").replace(" ", "")


srv = None
if not os.environ.get("AMRG_BASE"):
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT)], cwd=ROOT,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    ok("로컬 서버 기동", wait_server(), BASE)

try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1440, "height": 1100}, device_scale_factor=2,
                                  accept_downloads=True)
        ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE)
        page = ctx.new_page()
        errors = []
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(str(e)))

        page.goto(BASE + "/", wait_until="load")
        page.wait_for_selector("#vbadgeText")
        ok("페이지 로드", page.title().startswith("AMR Fleet Planner"), page.title())
        ok("엔진 전역 로드", page.evaluate("typeof window.AMRG === 'object'"))
        ok("프리셋 4종 렌더", page.eval_on_selector_all("#presets .pill", "els => els.length") == 4)

        ok("초기 판정 적합", page.inner_text("#vbadgeText").strip() == "적합", page.inner_text("#vbadgeText"))
        ok("초기 필요 대수 15", fleet_text(page) == "15대", fleet_text(page))
        ok("초기 충전기 3대", page.inner_text("#k-charger b").replace("\n", "").replace(" ", "") == "3대")
        ok("초기 회수 기간 표시", "개월" in page.inner_text("#k-payback b"))
        ok("판정 사유 카드", page.eval_on_selector_all("#issues .issue", "els => els.length") >= 1)
        ok("처리능력 막대 3개", page.eval_on_selector_all("#capBars .brow", "els => els.length") == 3)
        ok("민감도 4행", page.eval_on_selector_all("#sensBody tr", "els => els.length") == 4)
        ok("투자 표 합계", "투자 합계" in page.inner_text("#capexBody"))
        page.screenshot(path=os.path.join(SHOT, "01-desktop-default.png"), full_page=True)

        # 프리셋 전환
        page.click('#presets .pill[data-preset="ecom"]')
        page.wait_for_timeout(300)
        ok("이커머스 프리셋 대수", fleet_text(page) == "19대", fleet_text(page))
        ok("프리셋 표시 갱신", "이커머스" in page.inner_text("#stamp"), page.inner_text("#stamp"))
        page.click('#presets .pill[data-preset="cold"]')
        page.wait_for_timeout(300)
        ok("콜드체인 프리셋 계산", fleet_text(page) == "15대", fleet_text(page))

        # 값 변경 → 자동 재계산
        page.click('#presets .pill[data-preset="3pl"]')
        page.wait_for_timeout(250)
        page.fill("#in-travelM", "120")
        page.wait_for_timeout(400)
        far = fleet_text(page)
        ok("거리 늘리면 대수 증가", int(far.replace("대", "")) > 15, far)
        ok("직접 입력 표시", "직접 입력" in page.inner_text("#stamp"))

        # 병목 → 부적합
        page.fill("#in-stations", "3")
        page.wait_for_timeout(400)
        ok("스테이션 부족 판정", page.inner_text("#vbadgeText").strip() == "부족", page.inner_text("#vbadgeText"))
        ok("병목 사유 문구", "스테이션" in page.inner_text("#issues"))
        page.screenshot(path=os.path.join(SHOT, "02-desktop-fail.png"), full_page=True)

        # 초기화
        page.click("#resetBtn")
        page.wait_for_timeout(350)
        ok("초기화 후 15대", fleet_text(page) == "15대", fleet_text(page))
        ok("초기화 후 적합", page.inner_text("#vbadgeText").strip() == "적합")
        ok("초기화 후 스테이션 6", page.input_value("#in-stations") == "6")

        # 요약 복사
        page.fill("#projName", "광주 A센터 3층")
        page.wait_for_timeout(200)
        page.click("#copyBtn")
        page.wait_for_timeout(350)
        clip = page.evaluate("navigator.clipboard.readText()")
        ok("복사에 프로젝트명", "광주 A센터 3층" in clip, clip[:60])
        ok("복사에 필요 대수", "필요 AMR: 15대" in clip, clip[:120])
        ok("복사에 면책", "계산 보조" in clip)

        # 저장·불러오기
        page.click("#saveBtn")
        page.wait_for_timeout(200)
        stored = page.evaluate("localStorage.getItem('amr-fleet-planner:v1')")
        ok("localStorage 저장", bool(stored) and "광주 A센터" in stored)
        page.fill("#in-linesPerDay", "9000")
        page.wait_for_timeout(400)
        changed = fleet_text(page)
        page.click("#loadBtn")
        page.wait_for_timeout(400)
        ok("불러오기로 대수 복원", fleet_text(page) == "15대", "changed=" + changed + " now=" + fleet_text(page))
        ok("불러오기로 이름 복원", page.input_value("#projName") == "광주 A센터 3층")

        mand = {}
        # CSV 다운로드
        with page.expect_download() as dl:
            page.click("#csvBtn")
        d = dl.value
        path = d.path()
        ok("CSV 파일명", d.suggested_filename.startswith("AMR_대수산정_"), d.suggested_filename)
        head = open(path, "rb").read(200).decode("utf-8-sig", "ignore")
        ok("CSV 머리글", "항목" in head and "판정" in head, head[:80])

        # 인쇄 스타일
        page.emulate_media(media="print")
        ok("인쇄에서 입력 패널 숨김", page.eval_on_selector(".left", "el => getComputedStyle(el).display") == "none")
        ok("인쇄 제목 보임", page.eval_on_selector(".print-head", "el => getComputedStyle(el).display") != "none")
        page.screenshot(path=os.path.join(SHOT, "03-print.png"), full_page=True)
        page.emulate_media(media="screen")

        # 모바일
        mob = ctx.new_page()
        mob.set_viewport_size({"width": 390, "height": 844})
        merr = []
        mob.on("console", lambda m: merr.append(m.text) if m.type == "error" else None)
        mob.on("pageerror", lambda e: merr.append(str(e)))
        mob.goto(BASE + "/", wait_until="load")
        mob.wait_for_selector("#vbadgeText")
        ok("모바일 판정 표시", mob.inner_text("#vbadgeText").strip() == "적합")
        ok("모바일 가로 스크롤 없음",
           mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        ok("모바일 필요 대수", fleet_text(mob) == "15대", fleet_text(mob))
        mob.screenshot(path=os.path.join(SHOT, "04-mobile.png"), full_page=True)
        ok("모바일 콘솔 에러 0", len(merr) == 0, merr[:2])

        ok("데스크톱 콘솔 에러 0", len(errors) == 0, errors[:3])
        browser.close()
finally:
    if srv:
        srv.terminate()

print("\nE2E %d/%d 통과" % (len([c for c in checks if c["pass"]]), len(checks)))
