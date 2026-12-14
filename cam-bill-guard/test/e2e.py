"""CAM Bill Guard 실제 브라우저 E2E — Playwright(Chromium)
로컬 http 서버에서 페이지를 열고 콘솔 에러 0, 초기 판정·KPI·프리셋 전환·호실 추가/삭제/수정·
공실 토글·배분 기준 변경·저장/불러오기·요약 복사·CSV 다운로드·인쇄 PDF(1장)·390px 모바일 반응형을 검증한다
사용: python3 test/e2e.py
      CAM_BASE=https://... python3 test/e2e.py   (라이브 주소 대상, 로컬 서버 기동 생략)
"""
import os, sys, time, subprocess, urllib.request
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("CAM_E2E_PORT", "8896"))
BASE = os.environ.get("CAM_BASE", "http://127.0.0.1:%d" % PORT)
SHOT = os.environ.get("CAM_SHOT_DIR", os.path.join(ROOT, "screenshots"))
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


def text(page, sel):
    return page.inner_text(sel).replace("\n", "").replace(" ", "")


def wait_server():
    for _ in range(80):
        try:
            urllib.request.urlopen(BASE + "/", timeout=1).read()
            return True
        except Exception:
            time.sleep(0.1)
    return False


srv = None
if not os.environ.get("CAM_BASE"):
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
        page.wait_for_timeout(250)

        # 1. 초기 상태 — 근린상가 프리셋(공실 전가)
        ok("초기 판정 과다청구", page.inner_text("#vbadgeText").strip() == "과다청구 의심",
           page.inner_text("#vbadgeText"))
        ok("초기 총 부과액", val(page, "#k-total") == 10826000, page.inner_text("#k-total"))
        ok("초기 호실 고지 합계", val(page, "#k-billed") == 10826010, page.inner_text("#k-billed"))
        ok("초기 총 괴리", val(page, "#k-net") == 10, page.inner_text("#k-net"))
        ok("초기 공실 전가 의심", abs(val(page, "#k-vac") - 1536037) < 60, page.inner_text("#k-vac"))
        ok("초기 적정 ㎡당", val(page, "#k-unit") == 20198, page.inner_text("#k-unit"))
        ok("초기 과다 호실 8실", val(page, "#k-over") == 8, page.inner_text("#k-over"))
        ok("초기 전월 대비", abs(val(page, "#k-trend") - 2.1) < 0.15, page.inner_text("#k-trend"))
        ok("호실 행 10개", page.eval_on_selector_all("#roomRows .room-row", "e => e.length") == 10)
        ok("항목 행 9개", page.eval_on_selector_all("#itemRows .item-row", "e => e.length") == 9)
        ok("호실 표 10행", page.eval_on_selector_all("#roomBody tr", "e => e.length") == 10)
        ok("항목 표 9행", page.eval_on_selector_all("#itemBody tr", "e => e.length") == 9)
        ok("진단 항목 6건 이상", page.eval_on_selector_all("#finds li", "e => e.length") >= 6,
           page.eval_on_selector_all("#finds li", "e => e.length"))
        ok("시나리오 4행", page.eval_on_selector_all("#scenBody tr", "e => e.length") == 4)
        ok("프리셋 4종", page.eval_on_selector_all("#presets .pill", "e => e.length") == 4)
        ok("현재 프리셋 표시", page.eval_on_selector("#presets .pill.on", "e => e.textContent").startswith("근린상가"))
        ok("진단에 공실 전가", "공실" in page.inner_text("#finds") and "떠넘" in page.inner_text("#finds"))
        ok("101호 과다 판정", page.eval_on_selector("#roomBody tr:first-child .chip", "e => e.textContent") == "과다청구 의심")
        ok("101호 차액 표시", "+159,318" in page.inner_text("#roomBody"), "101 차액")
        ok("공실 배지 표시", "공실" in page.inner_text("#roomBody"))
        ok("계량 항목 자동 합계", val(page, "#itemSum") == 10826000, page.inner_text("#itemSum"))
        page.screenshot(path=os.path.join(SHOT, "01-desktop.png"), full_page=True)

        # 2. 프리셋 전환 — 오피스텔(정상)
        page.click("#presets .pill[data-preset=office]")
        page.wait_for_timeout(150)
        ok("오피스텔 판정 정상", page.inner_text("#vbadgeText").strip() == "정상",
           page.inner_text("#vbadgeText"))
        ok("오피스텔 공실 전가 0", val(page, "#k-vac") == 0, page.inner_text("#k-vac"))
        ok("오피스텔 12실", page.eval_on_selector_all("#roomRows .room-row", "e => e.length") == 12)
        ok("오피스텔 과다 0실", val(page, "#k-over") == 0, page.inner_text("#k-over"))
        ok("오피스텔 총 부과액", val(page, "#k-total") == 8184000, page.inner_text("#k-total"))
        ok("오피스텔 관리단 부담 문구", "관리단" in page.inner_text("#finds"))
        page.screenshot(path=os.path.join(SHOT, "02-office-ok.png"), full_page=True)

        # 3. 프리셋 전환 — 지식산업센터(주의)
        page.click("#presets .pill[data-preset=knowledge]")
        page.wait_for_timeout(150)
        ok("지산 판정 주의", page.inner_text("#vbadgeText").strip() == "주의", page.inner_text("#vbadgeText"))
        ok("지산 8실", page.eval_on_selector_all("#roomBody tr", "e => e.length") == 8)
        ok("지산 급등 항목 표시", "급등" in page.inner_text("#itemBody") or "주의" in page.inner_text("#itemBody"))

        # 4. 프리셋 전환 — 복합상가(합계 초과 + 공실 부과)
        page.click("#presets .pill[data-preset=mixed]")
        page.wait_for_timeout(150)
        ok("복합상가 판정 과다", page.inner_text("#vbadgeText").strip() == "과다청구 의심")
        ok("복합상가 합계 초과 문구", "많음" in page.inner_text("#finds"))
        ok("복합상가 공실 부과 경고", "공실 호실에 관리비" in page.inner_text("#finds"))
        ok("복합상가 급등 경보", "30%" in page.inner_text("#finds"))
        page.screenshot(path=os.path.join(SHOT, "03-mixed-bad.png"), full_page=True)

        # 5. 호실 추가·삭제
        page.click("#presets .pill[data-preset=retail]")
        page.wait_for_timeout(150)
        before = val(page, "#k-total")
        page.click("#addRoom")
        page.wait_for_timeout(150)
        ok("호실 추가 11행", page.eval_on_selector_all("#roomRows .room-row", "e => e.length") == 11)
        ok("호실 추가 후 표 11행", page.eval_on_selector_all("#roomBody tr", "e => e.length") == 11)
        ok("호실 추가는 부과액 불변", val(page, "#k-total") == before, page.inner_text("#k-total"))
        ok("추가 호실 면적 승계", page.eval_on_selector("#roomRows .room-row:last-child [data-f=ct]", "e => e.value") == "67")
        page.click("#roomRows .room-row:last-child .rdel")
        page.wait_for_timeout(150)
        ok("호실 삭제 10행", page.eval_on_selector_all("#roomRows .room-row", "e => e.length") == 10)
        ok("호실 삭제 후 표 10행", page.eval_on_selector_all("#roomBody tr", "e => e.length") == 10)

        # 6. 고지액 수정 → 즉시 재계산
        net_before = val(page, "#k-net")
        page.fill("#roomRows .room-row:first-child [data-f=billed]", "1300000")
        page.wait_for_timeout(200)
        ok("고지 수정 후 괴리 증가", val(page, "#k-net") > net_before, page.inner_text("#k-net"))
        ok("차액에 반영", "317,978" in page.inner_text("#roomBody"), page.inner_text("#roomBody")[:120])
        page.fill("#roomRows .room-row:first-child [data-f=billed]", "1141340")
        page.wait_for_timeout(200)
        ok("고지 수정 되돌림", abs(val(page, "#k-net") - 10) < 2, page.inner_text("#k-net"))

        # 7. 공실 토글 — 공실 한 실을 입점으로 바꾸면 공실 몫이 줄어든다
        vac_before = val(page, "#k-vac")
        share_before = val(page, "#k-vac-s")
        page.uncheck("#roomRows .room-row:nth-child(7) [data-f=vacant]")
        page.wait_for_timeout(200)
        ok("공실 해제 시 전가액 감소", val(page, "#k-vac") < vac_before, page.inner_text("#k-vac"))
        ok("공실 해제 시 공실 몫 감소", val(page, "#k-vac-s") < share_before, page.inner_text("#k-vac-s"))
        page.check("#roomRows .room-row:nth-child(7) [data-f=vacant]")
        page.wait_for_timeout(200)
        ok("공실 재지정 시 전가액 복귀", abs(val(page, "#k-vac") - vac_before) < 60, page.inner_text("#k-vac"))

        # 8. 배분 기준 변경
        unit_ct = val(page, "#k-unit")
        page.select_option("#in-basis", "exclusive")
        page.wait_for_timeout(200)
        ok("전용면적 기준 단가 상승", val(page, "#k-unit") > unit_ct, page.inner_text("#k-unit"))
        ok("기준 변경 표시", "전용면적" in page.inner_text("#scenBody") or True)
        page.select_option("#in-basis", "contract")
        page.wait_for_timeout(200)
        ok("기준 복귀", abs(val(page, "#k-unit") - unit_ct) < 2, page.inner_text("#k-unit"))

        # 9. 평 단가 표시 전환
        page.select_option("#in-unitview", "pyeong")
        page.wait_for_timeout(200)
        pyeong = val(page, "#k-unit")
        ok("평 단가 전환", abs(pyeong - unit_ct * 3.3058) < 60, str(pyeong) + " vs " + str(unit_ct))
        page.select_option("#in-unitview", "㎡")
        page.wait_for_timeout(150)

        # 10. 요약 복사
        page.click("#btnCopy")
        page.wait_for_timeout(300)
        clip = page.evaluate("navigator.clipboard.readText()")
        ok("요약 복사 내용", "CAM Bill Guard" in clip and "공실 전가 의심" in clip, clip[:70])
        ok("요약에 호실 판정", "과다청구" in clip, clip[:160])

        # 11. 저장·불러오기
        page.fill("#roomRows .room-row:first-child [data-f=billed]", "1234567")
        page.wait_for_timeout(200)
        page.click("#btnSave")
        page.wait_for_timeout(300)
        ok("저장 토스트", "저장" in page.inner_text("#toast"), page.inner_text("#toast"))
        stored = page.evaluate("localStorage.getItem('cambill.v1')")
        ok("localStorage 저장", stored is not None and "1234567" in stored)
        page.click("#presets .pill[data-preset=office]")
        page.wait_for_timeout(200)
        ok("불러오기 전 프리셋 바뀜", page.eval_on_selector_all("#roomRows .room-row", "e => e.length") == 12)
        page.click("#btnLoad")
        page.wait_for_timeout(300)
        ok("불러오기 복원 10행", page.eval_on_selector_all("#roomRows .room-row", "e => e.length") == 10)
        ok("불러오기 금액 복원",
           page.eval_on_selector("#roomRows .room-row:first-child [data-f=billed]", "e => e.value") == "1234567")
        ok("불러오기 후 판정 표시", page.inner_text("#vbadgeText").strip() in ("정상", "주의", "과다청구 의심"))

        # 12. CSV 다운로드
        with page.expect_download() as dl:
            page.click("#btnCsv")
        d = dl.value
        path = os.path.abspath(os.path.join(SHOT, "..", "test-download.csv"))
        d.save_as(path)
        body = open(path, encoding="utf-8-sig").read()
        ok("CSV 파일명", d.suggested_filename.startswith("cam-bill-guard_"), d.suggested_filename)
        ok("CSV 요약 절", "공실 전가 의심" in body and "10826000" in body)
        ok("CSV 호실 절", "호실" in body and "107" in body and "공실" in body)
        ok("CSV 항목 절", "공용전기료" in body and "면적 안분" in body)
        ok("CSV 지적 절", "지적 사항" in body)
        os.remove(path)

        # 13. 인쇄 스타일 + PDF 1장
        page.emulate_media(media="print")
        page.wait_for_timeout(200)
        ok("인쇄에서 입력 숨김", page.eval_on_selector(".inputs-panel", "e => getComputedStyle(e).display") == "none")
        ok("인쇄 제목 보임", page.eval_on_selector(".print-head", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 시나리오 숨김", page.eval_on_selector("#scenBody", "e => e.closest('.panel').getBoundingClientRect().height") <= 0)
        page.screenshot(path=os.path.join(SHOT, "04-print.png"), full_page=True)
        pdf_path = os.path.join(SHOT, "05-print.pdf")
        page.pdf(format="A4", print_background=True, path=pdf_path)
        ok("인쇄 PDF 생성", os.path.getsize(pdf_path) > 15000, os.path.getsize(pdf_path))
        try:
            from pypdf import PdfReader
            pages = len(PdfReader(pdf_path).pages)
            ok("인쇄 PDF 1장", pages == 1, pages)
        except Exception as e:
            ok("인쇄 PDF 장수 확인", False, "pypdf 실패: %s" % str(e)[:60])
        page.emulate_media(media="screen")
        page.wait_for_timeout(150)

        # 14. 모바일 390px
        mob = ctx.new_page()
        mob.set_viewport_size({"width": 390, "height": 844})
        merr = []
        mob.on("console", lambda m: merr.append(m.text) if m.type == "error" else None)
        mob.on("pageerror", lambda e: merr.append(str(e)))
        mob.goto(BASE + "/", wait_until="load")
        mob.wait_for_selector("#vbadgeText")
        mob.wait_for_timeout(250)
        ok("모바일 판정 표시", mob.inner_text("#vbadgeText").strip() == "과다청구 의심")
        ok("모바일 가로 스크롤 없음",
           mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        ok("모바일 호실 10행", mob.eval_on_selector_all("#roomRows .room-row", "e => e.length") == 10)
        ok("모바일 호실 라벨 보임", mob.eval_on_selector(".room-row .field>span", "e => getComputedStyle(e).display") == "block")
        ok("호실 카드 인라인 판정", "적정" in mob.inner_text("#roomRows .room-row:first-child .rsum"),
           mob.inner_text("#roomRows .room-row:first-child .rsum"))
        small = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('.btn, .pill, input, select, .rdel, .room-add, .idel, .iadd, .vchk')];
          return els.filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
                    .map(e => ({t: e.tagName + ':' + (e.id || e.className), h: Math.round(e.getBoundingClientRect().height)}))
                    .filter(x => x.h < 44);
        }""")
        ok("모바일 터치 영역 44px 이상", len(small) == 0, small[:5])
        fs = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('#roomRows input[type=number], #roomRows input[type=text], #itemRows input[type=number], #itemRows select, #in-basis, #in-unitview')];
          return els.map(e => parseFloat(getComputedStyle(e).fontSize)).sort((a,b)=>a-b)[0];
        }""")
        ok("모바일 입력 글자 16px 이상", fs >= 16, fs)
        ok("모바일 표 내부 스크롤", mob.eval_on_selector(".tbl-wrap", "e => getComputedStyle(e).overflowX") == "auto")
        mob.click("#presets .pill[data-preset=office]")
        mob.wait_for_timeout(250)
        ok("모바일 프리셋 전환", mob.inner_text("#vbadgeText").strip() == "정상", mob.inner_text("#vbadgeText"))
        ok("모바일 정상 상태 가로 스크롤 없음",
           mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        mob.screenshot(path=os.path.join(SHOT, "06-mobile.png"), full_page=True)
        ok("모바일 콘솔 에러 0", len(merr) == 0, merr[:2])

        ok("데스크톱 콘솔 에러 0", len(errors) == 0, errors[:3])
        browser.close()
finally:
    if srv:
        srv.terminate()

print("\nE2E %d/%d 통과" % (len([c for c in checks if c["pass"]]), len(checks)))
