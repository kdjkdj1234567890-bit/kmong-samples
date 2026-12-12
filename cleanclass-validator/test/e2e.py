"""CleanClass Validator 실제 브라우저 E2E — Playwright(Chromium)
로컬 http 서버에서 페이지를 열고 콘솔 에러 0, 초기 판정·프리셋·부적합·복사·저장/불러오기·
CSV 다운로드·인쇄 스타일·390px 모바일 반응형·터치 영역을 검증한다
사용: python3 test/e2e.py
"""
import os, sys, time, subprocess, urllib.request
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("CLEAN_E2E_PORT", "8894"))
BASE = os.environ.get("CLEAN_BASE", "http://127.0.0.1:%d" % PORT)
SHOT = os.environ.get("CLEAN_SHOT_DIR", os.path.join(ROOT, "screenshots"))
os.makedirs(SHOT, exist_ok=True)
checks = []


def ok(name, cond, detail=""):
    checks.append({"check": name, "pass": bool(cond), "detail": str(detail)})
    print(("PASS " if cond else "FAIL ") + name + ((" — " + str(detail)) if detail else ""))
    if not cond:
        raise AssertionError(name + " " + str(detail))


def txt(page, sel):
    return page.inner_text(sel).replace("\n", "").replace(" ", "")


def kpi(page, key):
    return txt(page, "#k-" + key + " b")


def wait_server():
    for _ in range(60):
        try:
            urllib.request.urlopen(BASE + "/", timeout=1).read()
            return True
        except Exception:
            time.sleep(0.1)
    return False


srv = None
if not os.environ.get("CLEAN_BASE"):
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
        ok("페이지 로드", page.title().startswith("CleanClass Validator"), page.title())
        ok("엔진 전역 로드", page.evaluate("typeof window.CLEANCLASS === 'object'"))
        ok("프리셋 5종 렌더", page.eval_on_selector_all("#presets .pill", "els => els.length") == 5)

        ok("초기 판정 적합", page.inner_text("#vbadgeText").strip() == "적합", page.inner_text("#vbadgeText"))
        ok("초기 ACH 250.0", kpi(page, "ach") == "250.0ACH", kpi(page, "ach"))
        ok("초기 총 풍량", kpi(page, "flow") == "18,000m³/h", kpi(page, "flow"))
        ok("초기 달성 등급 5", kpi(page, "achieved") == "5ISO", kpi(page, "achieved"))
        ok("초기 차압 15", kpi(page, "dp") == "15.0Pa", kpi(page, "dp"))
        ok("초기 회복 1.1분", kpi(page, "rec") == "1.1분", kpi(page, "rec"))
        ok("입자 표 2행", page.eval_on_selector_all("#partBody tr", "els => els.length") == 2)
        ok("입자 통과 2건", page.eval_on_selector_all("#partBody .chip.ok", "els => els.length") == 2)
        ok("판정 사유 카드", page.eval_on_selector_all("#issues .issue", "els => els.length") >= 1)
        ok("민감도 4행", page.eval_on_selector_all("#sensBody tr", "els => els.length") == 4)
        ok("개선안 표", "필요측정위치" in page.inner_text("#fixBody").replace(" ", ""))
        page.screenshot(path=os.path.join(SHOT, "01-desktop-default.png"), full_page=True)

        # 프리셋 전환
        page.click('#presets .pill[data-preset="photo"]')
        page.wait_for_timeout(350)
        ok("포토 ACH 507.3", kpi(page, "ach") == "507.3ACH", kpi(page, "ach"))
        ok("포토 달성 ISO 3", kpi(page, "achieved") == "3ISO", kpi(page, "achieved"))
        ok("포토 적합", page.inner_text("#vbadgeText").strip() == "적합")
        ok("프리셋 표시 갱신", "반도체" in page.inner_text("#stamp"), page.inner_text("#stamp"))

        page.click('#presets .pill[data-preset="battery"]')
        page.wait_for_timeout(350)
        ok("2차전지 주의", page.inner_text("#vbadgeText").strip() == "주의", page.inner_text("#vbadgeText"))
        ok("2차전지 위치 부족 사유", "측정 위치" in page.inner_text("#issues"))
        ok("2차전지 달성 ISO 7", kpi(page, "achieved") == "7ISO", kpi(page, "achieved"))
        page.screenshot(path=os.path.join(SHOT, "02-desktop-warn.png"), full_page=True)

        # 값 변경 → 부적합
        page.click('#presets .pill[data-preset="aseptic"]')
        page.wait_for_timeout(300)
        page.fill("#in-ffuCount", "3")
        page.wait_for_timeout(450)
        ok("풍량 부족 부적합", page.inner_text("#vbadgeText").strip() == "부적합", page.inner_text("#vbadgeText"))
        ok("환기 사유 문구", "환기" in page.inner_text("#issues"))
        ok("추가 FFU 안내", "12" in page.inner_text("#vquick"), page.inner_text("#vquick"))
        ok("직접 입력 표시", "직접 입력" in page.inner_text("#stamp"))
        page.screenshot(path=os.path.join(SHOT, "03-desktop-fail.png"), full_page=True)

        # 입자 초과
        page.click("#resetBtn")
        page.wait_for_timeout(350)
        page.fill("#in-c05", "4000,4200,3900,4100,4300,4050")
        page.wait_for_timeout(450)
        ok("입자 초과 부적합", page.inner_text("#vbadgeText").strip() == "부적합")
        ok("입자 한도 사유", "입자 한도" in page.inner_text("#issues"))

        # 차압 역류
        page.click("#resetBtn")
        page.wait_for_timeout(350)
        page.fill("#in-dpRoom", "-5")
        page.wait_for_timeout(450)
        ok("차압 역류 부적합", page.inner_text("#vbadgeText").strip() == "부적합")
        ok("역류 문구", "역류" in page.inner_text("#dpNote"), page.inner_text("#dpNote"))

        # 초기화
        page.click("#resetBtn")
        page.wait_for_timeout(400)
        ok("초기화 후 ACH 250", kpi(page, "ach") == "250.0ACH")
        ok("초기화 후 적합", page.inner_text("#vbadgeText").strip() == "적합")
        ok("초기화 후 차압 15", page.input_value("#in-dpRoom") == "15")

        # 요약 복사
        page.fill("#projName", "A제약 무균충전실 2호기")
        page.wait_for_timeout(250)
        page.click("#copyBtn")
        page.wait_for_timeout(400)
        clip = page.evaluate("navigator.clipboard.readText()")
        ok("복사에 프로젝트명", "A제약 무균충전실 2호기" in clip, clip[:60])
        ok("복사에 판정", "판정: 적합" in clip, clip[:120])
        ok("복사에 ACH", "250.0 ACH" in clip, clip[:200])
        ok("복사에 면책", "ISO 14644-1" in clip)

        # 저장·불러오기
        page.click("#saveBtn")
        page.wait_for_timeout(250)
        stored = page.evaluate("localStorage.getItem('cleanclass-validator:v1')")
        ok("localStorage 저장", bool(stored) and "A제약" in stored)
        page.fill("#in-ffuCount", "30")
        page.wait_for_timeout(450)
        changed = kpi(page, "ach")
        page.click("#loadBtn")
        page.wait_for_timeout(450)
        ok("불러오기로 ACH 복원", kpi(page, "ach") == "250.0ACH", "changed=" + changed + " now=" + kpi(page, "ach"))
        ok("불러오기로 이름 복원", page.input_value("#projName") == "A제약 무균충전실 2호기")

        # CSV
        with page.expect_download() as dl:
            page.click("#csvBtn")
        d = dl.value
        path = d.path()
        ok("CSV 파일명", d.suggested_filename.startswith("CleanClass_클린룸검증_"), d.suggested_filename)
        head = open(path, "rb").read(2000).decode("utf-8-sig", "ignore")
        ok("CSV 머리글", "항목" in head and "판정" in head, head[:80])
        ok("CSV UCL 행", "95% UCL" in head, head[:200])

        # 인쇄
        page.emulate_media(media="print")
        ok("인쇄에서 입력 패널 숨김", page.eval_on_selector(".left", "el => getComputedStyle(el).display") == "none")
        ok("인쇄 제목 보임", page.eval_on_selector(".print-head", "el => getComputedStyle(el).display") != "none")
        ok("인쇄에서 민감도 숨김", page.eval_on_selector(".print-hide", "el => getComputedStyle(el).display") == "none")
        page.screenshot(path=os.path.join(SHOT, "04-print.png"), full_page=True)
        page.emulate_media(media="screen")

        # 모바일 390px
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
        ok("모바일 ACH", kpi(mob, "ach") == "250.0ACH", kpi(mob, "ach"))
        small = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('.btn, .pill, input, select, textarea')];
          return els.filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
                    .map(e => ({t: e.tagName + ':' + (e.id || e.className), h: Math.round(e.getBoundingClientRect().height)}))
                    .filter(x => x.h < 44);
        }""")
        ok("모바일 터치 영역 44px 이상", len(small) == 0, small[:4])
        fs = mob.evaluate("""() => {
          const el = document.getElementById('in-c05');
          return parseFloat(getComputedStyle(el).fontSize);
        }""")
        ok("모바일 입력 글자 16px 이상", fs >= 16, fs)
        mob.screenshot(path=os.path.join(SHOT, "05-mobile.png"), full_page=True)
        ok("모바일 콘솔 에러 0", len(merr) == 0, merr[:2])

        ok("데스크톱 콘솔 에러 0", len(errors) == 0, errors[:3])
        browser.close()
finally:
    if srv:
        srv.terminate()

print("\nE2E %d/%d 통과" % (len([c for c in checks if c["pass"]]), len(checks)))
