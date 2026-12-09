"""MediBill Guard 실제 브라우저 E2E — Playwright (Chromium)
로컬 http 서버에서 페이지를 열고 콘솔 에러 0, 프리셋·계산·복사·인쇄·모바일 반응형을 검증한다
"""
import os, sys, time, subprocess, urllib.request
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("MBG_PORT", "8896"))
BASE = os.environ.get("MBG_BASE", "http://127.0.0.1:%d" % PORT)
SHOT = os.environ.get("MBG_SHOT_DIR", os.path.join(ROOT, "screenshots"))
os.makedirs(SHOT, exist_ok=True)
checks = []

def ok(name, cond, detail=""):
    checks.append({"check": name, "pass": bool(cond), "detail": detail})
    print(("PASS " if cond else "FAIL ") + name + ((" — " + str(detail)) if detail else ""))
    if not cond:
        raise AssertionError(name + " " + str(detail))

def has_number(text, n):
    return ("{:,}".format(int(n)) in text)

def wait_server():
    for _ in range(50):
        try:
            urllib.request.urlopen(BASE + "/", timeout=1).read()
            return True
        except Exception:
            time.sleep(0.1)
    return False

srv = None
if not os.environ.get("MBG_BASE"):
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
        page.wait_for_selector(".summary .sum-cut b")
        ok("페이지 로드", page.title().startswith("MediBill Guard"), page.title())
        ok("엔진 전역 로드", page.evaluate("typeof window.MBG === 'object'"))
        ok("초기 프리셋 자동 진단", "1,450,000" in page.inner_text(".sum-cut b"), page.inner_text(".sum-cut b"))
        ok("초기 견적 합계", "9,570,000" in page.inner_text("#liveTotal"), page.inner_text("#liveTotal"))
        ok("초기 항목 5건", page.locator(".item-row").count() == 5, page.locator(".item-row").count())
        ok("과목·세대 메타", "치과" in page.inner_text("#resultMeta") and "4세대" in page.inner_text("#resultMeta"), page.inner_text("#resultMeta"))
        ok("임플란트 과잉 판정", page.locator(".issue", has_text="임플란트").locator(".tag.over").count() >= 1)
        ok("참고 시세 범위 표기", "참고 시세 800,000~2,500,000원" in page.inner_text(".issue"))
        ok("4세대 예상 보험금", "1,216,000" in page.inner_text(".ins-main"), page.inner_text(".ins-main").replace("\n", " | "))
        ok("체크리스트 렌더", page.locator(".check-list li").count() >= 8, page.locator(".check-list li").count())
        ok("급여 항목 중복 표시 없음", page.locator(".res-sec-title", has_text="범위 안 항목").count() == 0)
        ok("5세대 안내 문구", "5세대" in page.inner_text(".foot"))
        page.screenshot(path=os.path.join(SHOT, "medibill-desktop-01-result.png"), full_page=True)

        # 세대 전환 — 1세대는 보상 범위가 크게 달라진다
        page.click('#genPills [data-gen="1"]')
        page.wait_for_function("document.querySelector('.ins-main b').textContent.includes('7,656,000')")
        ok("1세대 보상 재계산", "7,656,000" in page.inner_text(".ins-main"), page.inner_text(".ins-main").replace("\n", " | "))
        page.click('#genPills [data-gen="4"]')
        page.wait_for_function("document.querySelector('.ins-main b').textContent.includes('1,216,000')")

        # 프리셋 2 — 도수치료
        page.click('.sample[data-preset="rehab"]')
        page.wait_for_selector(".summary .sum-cut b")
        ok("도수 프리셋 절감액", "1,450,000" in page.inner_text(".sum-cut b"), page.inner_text(".sum-cut b"))
        ok("도수 프리셋 견적", "11,000,000" in page.inner_text("#liveTotal"), page.inner_text("#liveTotal"))
        ok("3대 비급여 한도 경고", page.locator(".ins-cap").count() >= 1, page.inner_text(".ins-cap") if page.locator(".ins-cap").count() else "")
        ok("도수 20회 행", "20" in page.locator('.item-row input[data-f="qty"]').first.input_value())

        # 프리셋 3 — 피부과: 미용 전액 면책
        page.click('.sample[data-preset="derm"]')
        page.wait_for_selector(".summary .sum-cut b")
        ok("피부과 절감액", "1,200,000" in page.inner_text(".sum-cut b"), page.inner_text(".sum-cut b"))
        ok("미용 면책 7,400,000", "7,400,000" in page.inner_text(".ins-split"), page.inner_text(".ins-split").replace("\n", " | "))
        ok("피부과 보험금 0원", page.inner_text(".ins-main b").strip().startswith("0"), page.inner_text(".ins-main b"))
        ok("미용 면책 체크리스트", page.locator(".check-list li", has_text="미용 목적은 실손 보장 제외").count() >= 1)
        page.wait_for_timeout(2600)
        page.screenshot(path=os.path.join(SHOT, "medibill-desktop-02-derm.png"), full_page=True)

        # 프리셋 4 — 한의원
        page.click('.sample[data-preset="kmed"]')
        page.wait_for_selector(".summary .sum-cut b")
        ok("한의원 절감액", "630,000" in page.inner_text(".sum-cut b"), page.inner_text(".sum-cut b"))
        ok("한약 보장 제외", page.locator(".tag.warn", has_text="보장 제외").count() >= 1)

        # 커스텀 입력 — 안과, 미확인 항목, 삭제
        page.click("#clearAll")
        ok("전체 지우기 빈 상태", page.is_visible("text=아직 진단한 견적이 없어요"))
        page.click('#specialtyPills [data-specialty="eye"]')
        page.click("#addRow")
        page.fill('.item-row input[data-i="0"][data-f="name"]', "백내장 수술(1안)")
        page.fill('.item-row input[data-i="0"][data-f="unit"]', "5000000")
        page.fill('.item-row input[data-i="0"][data-f="qty"]', "1")
        page.click("#run")
        page.wait_for_selector(".summary .sum-cut b")
        ok("안과 커스텀 과잉", "1,000,000" in page.inner_text(".sum-cut b"), page.inner_text(".sum-cut b"))
        page.click("#addRow")
        page.fill('.item-row input[data-i="1"][data-f="name"]', "알수없는검사")
        page.fill('.item-row input[data-i="1"][data-f="unit"]', "330000")
        page.click("#run")
        page.wait_for_selector(".summary .sum-cut b")
        ok("미확인 항목 표시", page.locator(".tag.unknown", has_text="미확인").count() >= 1)
        ok("미확인 안내 문구", page.is_visible("text=시세 미확인 항목 330,000원"))
        page.click('.item-row [data-del="1"]')
        ok("항목 삭제", page.locator(".item-row").count() == 1, page.locator(".item-row").count())

        # 병원명 + 복사 + 인쇄
        page.click('.sample[data-preset="dental"]')
        page.wait_for_selector(".summary .sum-cut b")
        page.fill("#hospital", "광주 ○○치과의원")
        page.wait_for_timeout(200)
        ok("병원명 리포트 반영", "광주 ○○치과의원" in page.inner_text("#reportText"))
        report_text = page.inner_text("#reportText")
        page.click("#copyReport")
        page.wait_for_selector("#copyReport.done")
        clip = page.evaluate("navigator.clipboard.readText()")
        ok("리포트 클립보드 복사", clip.strip() == report_text.strip(), "len=%d" % len(clip))
        page.evaluate("window.__printed = false; window.print = function(){ window.__printed = true }")
        page.click("#printBtn")
        ok("인쇄 호출", page.evaluate("window.__printed === true"))
        ok("인쇄 문서 제목", "MediBill Guard 진단 리포트" in page.inner_text("#printDoc"))
        ok("인쇄 문서 항목표", page.locator("#printDoc table tbody tr").count() == 5, page.locator("#printDoc table tbody tr").count())
        page.emulate_media(media="print")
        pdf_path = os.path.join(SHOT, "medibill-report-print.pdf")
        page.pdf(path=pdf_path, format="A4", print_background=True)
        ok("PDF 생성", os.path.exists(pdf_path) and os.path.getsize(pdf_path) > 10000, os.path.getsize(pdf_path) if os.path.exists(pdf_path) else 0)
        page.emulate_media(media="screen")
        page.screenshot(path=os.path.join(SHOT, "medibill-desktop-03-report.png"), full_page=True)

        # 문장 끝 마침표 전수 검사 (화면 텍스트)
        body_text = page.inner_text("body")
        bad = [ln for ln in body_text.split("\n") if ln.strip().endswith(".")]
        ok("화면 문구 마침표 0건", len(bad) == 0, bad[:3])
        ok("콘솔 에러 0건", len(errors) == 0, errors[:3])

        # 모바일 반응형
        page.set_viewport_size({"width": 390, "height": 844})
        page.reload(wait_until="load")
        page.wait_for_selector(".summary .sum-cut b")
        ok("모바일 가로 넘침 없음", page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           "%s / %s" % (page.evaluate("document.documentElement.scrollWidth"), page.evaluate("window.innerWidth")))
        ok("모바일 결과 표시", "1,450,000" in page.inner_text(".sum-cut b"))
        ok("모바일 버튼 노출", page.is_visible("#run"))
        ok("모바일 브랜드 노출", page.is_visible(".brand b"))
        page.screenshot(path=os.path.join(SHOT, "medibill-mobile-01.png"), full_page=True)

        browser.close()
finally:
    if srv:
        srv.terminate()

passed = sum(1 for c in checks if c["pass"])
print("\n%d/%d checks passed" % (passed, len(checks)))
if passed != len(checks):
    sys.exit(1)
