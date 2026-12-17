"""SkinDiag Pro 실제 브라우저 E2E — Playwright(Chromium)
로컬 http 서버에서 페이지를 열고 콘솔 에러 0, 초기 상태, 샘플 진단, 지표 토글, 모드 전환,
제휴 링크 반영, 계산기, 사진 업로드 경로, 인쇄 PDF 1장, 390px 모바일·1920px 데스크톱 레이아웃을 검증한다

사용: python3 test/e2e.py
      SKIN_BASE=https://... python3 test/e2e.py   (라이브 주소 대상, 로컬 서버 기동 생략)
"""
import base64, os, struct, subprocess, sys, time, urllib.request, zlib
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("SKIN_E2E_PORT", "8919"))
BASE = os.environ.get("SKIN_BASE", "http://127.0.0.1:%d" % PORT)
SHOT = os.environ.get("SKIN_SHOT_DIR", os.path.join(ROOT, "screenshots"))
os.makedirs(SHOT, exist_ok=True)
checks = []


def ok(name, cond, detail=""):
    checks.append({"check": name, "pass": bool(cond), "detail": str(detail)})
    print(("PASS " if cond else "FAIL ") + name + ((" — " + str(detail)) if detail else ""))
    if not cond:
        raise AssertionError(name + " " + str(detail))


def num(text):
    t = str(text).replace(",", "").replace(" ", "").replace("\n", "")
    digits = "".join(c for c in t if c.isdigit() or c == ".")
    return float(digits) if digits else 0.0


def wait_server():
    for _ in range(80):
        try:
            urllib.request.urlopen(BASE + "/", timeout=1).read()
            return True
        except Exception:
            time.sleep(0.1)
    return False


def png_bytes(w=520, h=680):
    """세로 그라데이션 + 볼 붉은기 + 이마 하이라이트를 넣은 테스트 얼굴풍 이미지"""
    rows = []
    for y in range(h):
        row = bytearray([0])
        fy = y / h
        for x in range(w):
            fx = x / w
            base = int(196 - 46 * abs(fy - 0.45) - 16 * abs(fx - 0.5))
            r, g, b = base, int(base * 0.86), int(base * 0.82)
            # 볼 붉은기
            for cxf in (0.3, 0.7):
                dx, dy = fx - cxf, fy - 0.56
                if dx * dx + dy * dy < 0.018:
                    r += 26
                    g -= 6
                    b -= 6
            # 이마 하이라이트(유분)
            dx, dy = fx - 0.5, fy - 0.18
            if dx * dx * 4 + dy * dy * 2 < 0.012:
                r += 32
                g += 30
                b += 28
            row += bytes([max(0, min(255, r)), max(0, min(255, g)), max(0, min(255, b))])
        rows.append(bytes(row))
    raw = b"".join(rows)

    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b"")


srv = None
if "SKIN_BASE" not in os.environ:
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT)], cwd=ROOT,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    ok("로컬 서버 기동", wait_server())

try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        errors = []
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(BASE + "/", wait_until="load")

        # ── 초기 상태 ──
        ok("콘솔 에러 0", len(errors) == 0, errors[:3])
        ok("엔진 로드", page.evaluate("!!window.SKIN"))
        ok("빈 상태 안내", page.is_visible("#empty"))
        ok("지표 16개 표시", page.locator("#picker .pk").count() == 16)
        ok("기본 유닛 16", num(page.inner_text("#unitNow")) == 16, page.inner_text("#unitNow"))
        ok("814유닛 50건", num(page.inner_text("#unitRuns")) == 50, page.inner_text("#unitRuns"))
        ok("계산기 건수 50", num(page.inner_text("#kRuns")) == 50)
        ok("계산기 원가 12,000", num(page.inner_text("#kCost")) == 12000, page.inner_text("#kCost"))

        # ── 지표 토글 → 유닛 재계산 ──
        page.locator("#picker .pk").nth(15).click()   # 피부타입 해제
        ok("15개 선택 시 유닛 16 유지(13~16 구간)", num(page.inner_text("#unitNow")) == 16, page.inner_text("#unitNow"))
        for i in range(15, 8, -1):
            pass
        page.locator("#picker .pk").nth(14).click()
        page.locator("#picker .pk").nth(13).click()
        page.locator("#picker .pk").nth(12).click()
        ok("12개 선택 시 유닛 14", num(page.inner_text("#unitNow")) == 14, page.inner_text("#unitNow"))
        ok("12개 선택 시 58건", num(page.inner_text("#unitRuns")) == 58, page.inner_text("#unitRuns"))
        for i in (12, 13, 14, 15):
            page.locator("#picker .pk").nth(i).click()
        ok("16개 복원 유닛 16", num(page.inner_text("#unitNow")) == 16)

        # ── 샘플 진단 ──
        page.click('[data-sample="b"]')
        ok("샘플 고객명 자동 입력", "샘플" in page.input_value("#cName"), page.input_value("#cName"))
        page.click("#btnAnalyze")
        page.wait_for_selector("#report .rep-head", timeout=8000)
        ok("리포트 렌더", page.is_visible("#report"))
        ok("빈 상태 숨김", not page.is_visible("#empty"))
        ok("지표 행 15개", page.locator("#report .mrow2").count() == 15, page.locator("#report .mrow2").count())
        ok("우선순위 카드 3개", page.locator("#report .pcard").count() == 3)
        overall = num(page.inner_text("#report .ring .v"))
        ok("종합 점수 1~100", 1 <= overall <= 100, overall)
        ok("데모 배지 표시", "데모" in page.inner_text("#report .pill-src"))
        plan_txt = page.inner_text("#report .plan")
        ok("계획 요약 노출", "회" in plan_txt and "주" in plan_txt, plan_txt.replace("\n", " / "))
        script_txt = page.inner_text("#report .script")
        ok("상담 스크립트 노출", len(script_txt) > 30)
        ok("상담 스크립트 마침표 없음", "." not in script_txt, script_txt[:60])
        ok("프로그램명 노출", page.locator("#report .pcard .prog b").count() >= 1)
        ok("홈케어 노출", page.locator("#report .pcard .home").count() == 3)
        page.screenshot(path=os.path.join(SHOT, "e2e-desktop-report.png"), full_page=True)

        # ── 모드 전환 ──
        page.click('.modes button[data-mode="funnel"]')
        ok("퍼널 모드 클래스", "funnel" in page.get_attribute("body", "class"))
        ok("퍼널: 스크립트 숨김", not page.is_visible("#report .script"))
        ok("퍼널: 제품 카드 노출", page.locator("#report .prod").count() >= 1, page.locator("#report .prod").count())
        page.click('.modes button[data-mode="clinic"]')
        ok("상담실 복귀: 스크립트 노출", page.is_visible("#report .script"))

        # ── 제휴 링크 ──
        page.click("#btnSettings")
        page.fill("#sAff", "AF8190279")
        page.click("#btnSave")
        ok("설정 저장 후 리포트 링크 갱신", page.locator("#report .home a").count() == 3, page.locator("#report .home a").count())
        href = page.get_attribute("#report .home a", "href")
        ok("제휴 ID 넣으면 쿠팡 링크로 전환", "coupang.com" in href, href)
        page.click("#btnSettings")
        page.fill("#sAff", "")
        page.click("#btnSave")

        # ── 계산기 ──
        page.fill("#kPrice", "45000")
        page.dispatch_event("#kPrice", "input")
        ok("판가 45,000 → 마진 33,000", num(page.inner_text("#kMargin")) == 33000, page.inner_text("#kMargin"))
        ok("마진율 73.3%", "73.3" in page.inner_text("#kRate"), page.inner_text("#kRate"))
        page.fill("#kConcerns", "6")
        page.dispatch_event("#kConcerns", "input")
        ok("6지표 = 12유닛", num(page.inner_text("#kPer")) == 12, page.inner_text("#kPer"))
        page.fill("#kConcerns", "16")
        page.dispatch_event("#kConcerns", "input")

        # ── 사진 업로드 경로 (데모 추정) ──
        tmp_png = os.path.join(ROOT, "test", "_fixture_face.png")
        with open(tmp_png, "wb") as f:
            f.write(png_bytes())
        if page.is_visible("#clearPhoto"):
            page.click("#clearPhoto")
        page.fill("#cName", "테스트고객")
        page.set_input_files("#file", tmp_png)
        page.wait_for_selector("#photo", state="visible", timeout=5000)
        ok("사진 미리보기 표시", page.is_visible("#preview"))
        page.click("#btnAnalyze")
        page.wait_for_function("document.querySelector('#report .who .nm') && document.querySelector('#report .who .nm').textContent.indexOf('테스트고객') >= 0", timeout=8000)
        ok("사진으로 진단 완료", page.locator("#report .mrow2").count() == 15)
        ok("사진 진단도 데모 표기", "데모" in page.inner_text("#report .pill-src"))
        same1 = page.evaluate("document.querySelector('#report .ring .v').textContent")
        page.click("#btnAnalyze")
        page.wait_for_timeout(1200)
        same2 = page.evaluate("document.querySelector('#report .ring .v').textContent")
        ok("같은 사진 반복 = 같은 점수", same1 == same2, same1 + " vs " + same2)
        os.remove(tmp_png)

        # ── 인쇄 PDF 1장 ──
        pdf_path = os.path.join(SHOT, "report-print.pdf")
        page.emulate_media(media="print")
        page.pdf(path=pdf_path, format="A4", print_background=True)
        page.emulate_media(media="screen")
        with open(pdf_path, "rb") as f:
            pdf = f.read()
        pages = pdf.count(b"/Type /Page") - pdf.count(b"/Type /Pages")
        ok("PDF 생성", os.path.getsize(pdf_path) > 8000, os.path.getsize(pdf_path))
        ok("PDF 1장", pages == 1, "pages=" + str(pages))

        # ── 데스크톱 1920 레이아웃 ──
        page.set_viewport_size({"width": 1920, "height": 1080})
        page.wait_for_timeout(300)
        cols = page.evaluate("getComputedStyle(document.querySelector('.grid')).gridTemplateColumns")
        ok("1920px 2단 레이아웃", len(cols.split()) == 2, cols)
        ok("1920px 가로 넘침 없음", page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           page.evaluate("[document.documentElement.scrollWidth, window.innerWidth]"))
        page.screenshot(path=os.path.join(SHOT, "e2e-1920.png"), full_page=False)

        # ── 모바일 390 ──
        page.set_viewport_size({"width": 390, "height": 844})
        page.wait_for_timeout(300)
        cols_m = page.evaluate("getComputedStyle(document.querySelector('.grid')).gridTemplateColumns")
        ok("390px 1단 레이아웃", len(cols_m.split()) == 1, cols_m)
        ok("390px 가로 넘침 없음", page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           page.evaluate("[document.documentElement.scrollWidth, window.innerWidth]"))
        tap = page.evaluate("""(() => {
            const b = document.querySelector('#btnAnalyze').getBoundingClientRect();
            return Math.round(b.height);
        })()""")
        ok("390px 주 버튼 높이 44px 이상", tap >= 44, tap)
        page.screenshot(path=os.path.join(SHOT, "e2e-390.png"), full_page=True)

        ok("콘솔 에러 0 (전체)", len(errors) == 0, errors[:3])
        browser.close()
finally:
    if srv:
        srv.terminate()

failed = [c for c in checks if not c["pass"]]
print("\n%d/%d 통과" % (len(checks) - len(failed), len(checks)))
sys.exit(1 if failed else 0)
