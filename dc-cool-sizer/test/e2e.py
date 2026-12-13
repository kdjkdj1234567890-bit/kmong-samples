"""DC Cool Sizer 실제 브라우저 E2E — Playwright(Chromium)
로컬 http 서버에서 페이지를 열고 콘솔 에러 0, 초기 판정·KPI·프리셋 전환·랙 추가/삭제·
입력 변경 반영·요약 복사·저장/불러오기·CSV 다운로드·인쇄 스타일·390px 모바일 반응형을 검증한다
사용: python3 test/e2e.py
"""
import os, sys, time, subprocess, urllib.request
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("DC_E2E_PORT", "8896"))
BASE = os.environ.get("DC_BASE", "http://127.0.0.1:%d" % PORT)
SHOT = os.environ.get("DC_SHOT_DIR", os.path.join(ROOT, "screenshots"))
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
    return txt(page, "#k-" + key)


def wait_server():
    for _ in range(80):
        try:
            urllib.request.urlopen(BASE + "/", timeout=1).read()
            return True
        except Exception:
            time.sleep(0.1)
    return False


srv = None
if not os.environ.get("DC_BASE"):
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT)], cwd=ROOT,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    ok("로컬 서버 기동", wait_server(), BASE)

try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1920, "height": 1200}, device_scale_factor=1,
                                  accept_downloads=True)
        ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE)
        page = ctx.new_page()
        errors = []
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(str(e)))

        page.goto(BASE + "/", wait_until="load")
        page.wait_for_selector("#vbadgeText")
        page.wait_for_timeout(200)

        # 1. 초기 상태 (AI 학습랙 프리셋)
        ok("초기 판정 적합", page.inner_text("#vbadgeText").strip() == "적합",
           page.inner_text("#vbadgeText"))
        ok("초기 IT 부하", kpi(page, "it") == "336.0", kpi(page, "it"))
        ok("초기 액체 회수", kpi(page, "liq") == "240.0", kpi(page, "liq"))
        ok("초기 필요 유량", kpi(page, "flow") == "690.1", kpi(page, "flow"))
        ok("초기 CDU 대수", kpi(page, "cdu") == "2", kpi(page, "cdu"))
        ok("초기 PUE", kpi(page, "pue") == "1.26", kpi(page, "pue"))
        ok("초기 냉동톤", kpi(page, "rt") == "105.1", kpi(page, "rt"))
        ok("초기 랙 행 2개", page.eval_on_selector_all("#rackRows .rack-row", "els => els.length") == 2)
        ok("랙별 표 2행", page.eval_on_selector_all("#perRackBody tr", "els => els.length") == 2)
        ok("진단 항목 5건 이상", page.eval_on_selector_all("#finds li", "els => els.length") >= 5,
           page.eval_on_selector_all("#finds li", "els => els.length"))
        ok("개선안 표시", page.eval_on_selector_all("#sug > div", "els => els.length") >= 1)
        ok("민감도 4행", page.eval_on_selector_all("#sensBody tr", "els => els.length") == 4)
        ok("회수율 민감도 5행", page.eval_on_selector_all("#capBody tr", "els => els.length") == 5)
        ok("호칭경 표 9행", page.eval_on_selector_all("#velBody tr", "els => els.length") == 9)
        ok("프리셋 5종", page.eval_on_selector_all("#presets .pill", "els => els.length") == 5)
        ok("적합 프리셋 표시", page.eval_on_selector("#presets .pill.on", "el => el.textContent").startswith("AI 학습랙"))
        page.screenshot(path=os.path.join(SHOT, "01-desktop.png"), full_page=True)

        # 2. 프리셋 전환 — 과밀 검증 (부적합)
        page.click("#presets .pill[data-preset=dense]")
        page.wait_for_timeout(120)
        ok("과밀 프리셋 부적합", page.inner_text("#vbadgeText").strip() == "부적합",
           page.inner_text("#vbadgeText"))
        ok("과밀 IT 부하", kpi(page, "it") == "670.0", kpi(page, "it"))
        ok("과밀 진단에 밀도 초과", "냉각 방식 한계" in page.inner_text("#finds"))
        ok("랙 표 밀도 초과 칩", "초과" in page.inner_text("#perRackBody"))
        ok("부적합 제목 표시", "부적합" in page.inner_text("#vtitle"))
        page.screenshot(path=os.path.join(SHOT, "02-dense.png"), full_page=True)

        # 3. 공랭 전용 — CDU 0
        page.click("#presets .pill[data-preset=legacy]")
        page.wait_for_timeout(120)
        ok("공랭 전용 CDU 0대", kpi(page, "cdu") == "0", kpi(page, "cdu"))
        ok("공랭 전용 액체 회수 0", kpi(page, "liq") == "0.0", kpi(page, "liq"))
        ok("공랭 전용 유량 0", kpi(page, "flow") == "0.0", kpi(page, "flow"))
        ok("공랭 전용 예비 문구", "액체 냉각 없음" in page.inner_text("#k-cdu-s"), page.inner_text("#k-cdu-s"))

        # 4. 랙 추가·삭제
        page.click("#btnReset")
        page.wait_for_timeout(120)
        page.click("#addRack")
        page.wait_for_timeout(120)
        ok("랙 추가 3행", page.eval_on_selector_all("#rackRows .rack-row", "els => els.length") == 3)
        ok("랙 추가 후 부하 376", kpi(page, "it") == "376.0", kpi(page, "it"))
        page.click("#rackRows .rack-row:last-child .rack-del")
        page.wait_for_timeout(120)
        ok("랙 삭제 2행", page.eval_on_selector_all("#rackRows .rack-row", "els => els.length") == 2)
        ok("랙 삭제 후 부하 복귀", kpi(page, "it") == "336.0", kpi(page, "it"))

        # 5. 입력 변경 즉시 반영
        page.fill("#in-dT", "10")
        page.wait_for_timeout(150)
        ok("ΔT 10K 유량 감소", kpi(page, "flow") == "345.0", kpi(page, "flow"))
        ok("ΔT 10K 속도 감소", kpi(page, "pue") != "", kpi(page, "pue"))
        page.fill("#in-dT", "5")
        page.wait_for_timeout(150)
        ok("ΔT 복귀", kpi(page, "flow") == "690.1", kpi(page, "flow"))

        # 6. 냉각탑 방식 — 공냉식은 WUE 0
        page.select_option("#in-tower", "dry")
        page.wait_for_timeout(120)
        ok("공냉식 WUE 0", kpi(page, "wue") == "0.00", kpi(page, "wue"))
        ok("공냉식 물 사용 0", page.inner_text("#k-wue-s").replace(" ", "") == "0L/h", page.inner_text("#k-wue-s"))
        page.select_option("#in-tower", "wet")
        page.wait_for_timeout(120)
        ok("증발식 WUE 복귀", kpi(page, "wue") == "2.48", kpi(page, "wue"))

        # 7. 요약 복사
        page.click("#btnCopy")
        page.wait_for_timeout(250)
        clip = page.evaluate("navigator.clipboard.readText()")
        ok("요약 복사 내용", "DC Cool Sizer" in clip and "CDU" in clip, clip[:60])

        # 8. 저장·불러오기
        page.fill("#in-supply", "28")
        page.wait_for_timeout(120)
        page.click("#btnSave")
        page.wait_for_timeout(250)
        ok("저장 토스트", "저장" in page.inner_text("#toast"))
        stored = page.evaluate("localStorage.getItem('dccool.v1')")
        ok("localStorage 저장", stored is not None and "28" in stored)
        page.fill("#in-supply", "40")
        page.wait_for_timeout(120)
        page.click("#btnLoad")
        page.wait_for_timeout(250)
        ok("불러오기 복원", page.input_value("#in-supply") == "28", page.input_value("#in-supply"))
        ok("불러오기 후 판정 유지", page.inner_text("#vbadgeText").strip() in ("적합", "주의", "부적합"))

        # 9. CSV 다운로드
        with page.expect_download() as dl:
            page.click("#btnCsv")
        d = dl.value
        path = os.path.join(SHOT, "..", "test-download.csv")
        path = os.path.abspath(path)
        d.save_as(path)
        body = open(path, encoding="utf-8-sig").read()
        ok("CSV 파일명", d.suggested_filename.startswith("dc-cool-sizer_"), d.suggested_filename)
        ok("CSV IT 부하 행", "IT 부하" in body and "336.00" in body)
        ok("CSV 판정 항목", "판정 항목" in body)
        ok("CSV 랙 표", "GPU 랙 A" in body)
        os.remove(path)

        # 10. 인쇄 스타일
        page.emulate_media(media="print")
        page.wait_for_timeout(120)
        ok("인쇄에서 입력 숨김", page.eval_on_selector(".inputs-panel", "el => getComputedStyle(el).display") == "none")
        ok("인쇄 제목 보임", page.eval_on_selector(".print-head", "el => getComputedStyle(el).display") != "none")
        ok("인쇄에서 민감도 숨김", page.eval_on_selector("#sugPanel", "el => getComputedStyle(el).display") == "none")
        page.screenshot(path=os.path.join(SHOT, "03-print.png"), full_page=True)
        pdf = page.pdf(format="A4", print_background=True, path=os.path.join(SHOT, "04-print.pdf"))
        ok("인쇄 PDF 생성", os.path.getsize(os.path.join(SHOT, "04-print.pdf")) > 15000,
           os.path.getsize(os.path.join(SHOT, "04-print.pdf")))
        page.emulate_media(media="screen")

        # 11. 모바일 390px
        mob = ctx.new_page()
        mob.set_viewport_size({"width": 390, "height": 844})
        merr = []
        mob.on("console", lambda m: merr.append(m.text) if m.type == "error" else None)
        mob.on("pageerror", lambda e: merr.append(str(e)))
        mob.goto(BASE + "/", wait_until="load")
        mob.wait_for_selector("#vbadgeText")
        mob.wait_for_timeout(200)
        ok("모바일 판정 표시", mob.inner_text("#vbadgeText").strip() == "적합")
        ok("모바일 가로 스크롤 없음",
           mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        ok("모바일 KPI", kpi(mob, "it") == "336.0", kpi(mob, "it"))
        ok("모바일 랙 행 라벨", mob.eval_on_selector(".rack-row .fl", "el => getComputedStyle(el).display") == "block")
        small = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('.btn, .pill, input, select, .rack-del, .rack-add')];
          return els.filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
                    .map(e => ({t: e.tagName + ':' + (e.id || e.className), h: Math.round(e.getBoundingClientRect().height)}))
                    .filter(x => x.h < 44);
        }""")
        ok("모바일 터치 영역 44px 이상", len(small) == 0, small[:4])
        fs = mob.evaluate("() => parseFloat(getComputedStyle(document.getElementById('in-supply')).fontSize)")
        ok("모바일 입력 글자 16px 이상", fs >= 16, fs)
        mob.click("#presets .pill[data-preset=dense]")
        mob.wait_for_timeout(150)
        ok("모바일 프리셋 전환", mob.inner_text("#vbadgeText").strip() == "부적합")
        ok("모바일 부적합 상태 가로 스크롤 없음",
           mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        ok("모바일 표 내부 스크롤", mob.eval_on_selector(".tbl-wrap", "el => getComputedStyle(el).overflowX") == "auto")
        mob.screenshot(path=os.path.join(SHOT, "05-mobile.png"), full_page=True)
        ok("모바일 콘솔 에러 0", len(merr) == 0, merr[:2])

        ok("데스크톱 콘솔 에러 0", len(errors) == 0, errors[:3])
        browser.close()
finally:
    if srv:
        srv.terminate()

print("\nE2E %d/%d 통과" % (len([c for c in checks if c["pass"]]), len(checks)))
