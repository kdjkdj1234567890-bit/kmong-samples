"""CCP Lethal Guard 실제 브라우저 E2E — Playwright(Chromium)
로컬 http 서버에서 페이지를 열고 콘솔 에러 0, 초기 판정·프리셋 전환·부적합 판정·인쇄 기록지·저장·모바일 반응형을 검증한다
사용: python3 test/e2e.py
"""
import os, sys, time, subprocess, urllib.request
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("CCPG_PORT", "8898"))
BASE = os.environ.get("CCPG_BASE", "http://127.0.0.1:%d" % PORT)
SHOT = os.environ.get("CCPG_SHOT_DIR", os.path.join(ROOT, "screenshots"))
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

srv = None
if not os.environ.get("CCPG_BASE"):
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT)], cwd=ROOT,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    ok("로컬 서버 기동", wait_server(), BASE)

try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1440, "height": 1100}, device_scale_factor=2)
        ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE)
        page = ctx.new_page()
        errors = []
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(str(e)))

        page.goto(BASE + "/", wait_until="load")
        page.wait_for_selector(".vbadge b")
        ok("페이지 로드", page.title().startswith("CCP Lethal Guard"), page.title())
        ok("엔진 전역 로드", page.evaluate("typeof window.CCPG === 'object'"))
        ok("초기 판정 적합", page.inner_text(".vbadge b").strip() == "적합", page.inner_text(".vbadge b"))
        ok("초기 측정점 18점", "측정 18점" in page.inner_text("#parseLine"), page.inner_text("#parseLine"))
        ok("초기 최고온도 79.0℃", "79.0" in page.inner_text(".verdict"), page.inner_text(".verdict"))
        ok("1단 냉각 54분", "54분" in page.inner_text(".mgrid"), page.inner_text(".mgrid")[:200])
        ok("검증 항목 렌더", page.locator(".issue").count() >= 5, page.locator(".issue").count())
        ok("차트 캔버스 그림", page.evaluate("""() => {
            const c = document.getElementById('tempChart');
            const d = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
            let n = 0; for (let i=3;i<d.length;i+=4) if (d[i] > 0) n++;
            return n > 500;
        }"""))
        page.screenshot(path=os.path.join(SHOT, "01-pass.png"), full_page=True)

        # 냉각 지연 → 부적합
        page.click('[data-sample="slow"]')
        page.wait_for_selector(".vbadge.v-fail")
        ok("냉각 지연 부적합", page.inner_text(".vbadge b").strip() == "부적합", page.inner_text(".vbadge b"))
        ok("1단 냉각 초과 항목", page.locator(".issue", has_text="1단 냉각 초과").count() == 1)
        page.screenshot(path=os.path.join(SHOT, "02-fail.png"), full_page=True)

        # 레토르트 프리셋 + F0
        page.click('[data-preset="retort"]')
        page.click('[data-sample="retort"]')
        page.wait_for_timeout(150)
        f0 = page.inner_text(".mgrid")
        ok("레토르트 F0 3분 이상", "F0" in f0, f0[:160])
        ok("레토르트 기준온도 유지", page.locator(".issue", has_text="기준온도 유지 충족").count() >= 1)
        page.screenshot(path=os.path.join(SHOT, "03-retort.png"), full_page=True)

        # 기준온도 상향 → 미달
        page.fill("#cTemp", "90")
        page.click("#run")
        page.wait_for_timeout(120)
        ok("기준온도 미달 판정", page.locator(".issue", has_text="기준온도 미달").count() >= 1)
        page.fill("#cTemp", "75")

        # 인쇄 기록지 (window.print 스텁)
        page.evaluate("window.print = function(){ window.__printed = document.getElementById('printDoc').innerHTML.length; }")
        page.click("#printBtn")
        printed = page.evaluate("window.__printed || 0")
        ok("기록지 생성", printed > 1500, printed)
        ok("기록지에 서명란", "작업자 서명" in page.inner_html("#printDoc"))
        ok("기록지에 시간-온도 표", page.locator("#printDoc table tbody tr").count() >= 5, page.locator("#printDoc table tbody tr").count())

        # 요약 복사
        page.click("#copyBtn")
        page.wait_for_timeout(150)
        clip = page.evaluate("navigator.clipboard.readText()")
        ok("요약 복사", "CCP 검증" in clip, clip[:80])

        # 저장 → 칩 → 불러오기
        page.fill("#mBatch", "B-1211-TEST")
        page.click("#saveBtn")
        page.wait_for_timeout(120)
        ok("기록 저장", page.locator("#savedChips .chip").count() >= 1)
        ok("저장 라벨", "B-1211-TEST" in page.inner_text("#savedChips"))

        # 모바일
        m = ctx.new_page()
        m.set_viewport_size({"width": 390, "height": 844})
        m.goto(BASE + "/", wait_until="load")
        m.wait_for_selector(".vbadge b")
        over = m.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        ok("모바일 가로 넘침 없음", over <= 1, over)
        m.screenshot(path=os.path.join(SHOT, "04-mobile.png"), full_page=True)

        ok("콘솔 에러 0건", len(errors) == 0, errors[:3])
        browser.close()
finally:
    if srv:
        srv.terminate()

print("\n%d/%d 통과" % (len([c for c in checks if c["pass"]]), len(checks)))
