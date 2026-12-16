"""FireInspect Guard 실제 브라우저 E2E — Playwright(Chromium)
로컬 http 서버에서 페이지를 열고 콘솔 에러 0, 초기 판정·KPI·프리셋 전환·지적사항 편집·교체 사유 토글·
대상/자격 판정·기한 재계산·요약 복사·저장/불러오기·CSV 다운로드·인쇄 PDF(1장)·390px 모바일 반응형을 검증한다
사용: python3 test/e2e.py
      FIRE_BASE=https://... python3 test/e2e.py   (라이브 주소 대상, 로컬 서버 기동 생략)
"""
import os, sys, time, subprocess, urllib.request
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("FIRE_E2E_PORT", "8898"))
BASE = os.environ.get("FIRE_BASE", "http://127.0.0.1:%d" % PORT)
SHOT = os.environ.get("FIRE_SHOT_DIR", os.path.join(ROOT, "screenshots"))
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
if not os.environ.get("FIRE_BASE"):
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

        # 1. 초기 상태 — 상가 작동점검 프리셋
        ok("초기 판정 과다청구", page.inner_text("#vbadgeText").strip() == "과다청구 의심",
           page.inner_text("#vbadgeText"))
        ok("초기 견적 총액", val(page, "#k-quote") == 4480000, page.inner_text("#k-quote"))
        ok("초기 표준 상한 초과", val(page, "#k-over") == 312000, page.inner_text("#k-over"))
        ok("초기 초과율", abs(val(page, "#k-overpct") - 7.9) < 0.15, page.inner_text("#k-overpct"))
        ok("초기 지적 4건", val(page, "#k-count") == 4, page.inner_text("#k-count"))
        ok("초기 중대위반 0", val(page, "#k-critical") == 0, page.inner_text("#k-critical"))
        ok("초기 불필요 교체 2건", val(page, "#k-unnecessary") == 2, page.inner_text("#k-unnecessary"))
        ok("초기 불필요 차액", "1,760,000" in page.inner_text("#k-unnecessary-s"), page.inner_text("#k-unnecessary-s"))
        ok("초기 과태료 노출 0", val(page, "#k-fine") == 0, page.inner_text("#k-fine"))
        ok("초기 D-day", page.inner_text("#k-dday").strip().startswith("D-"), page.inner_text("#k-dday"))
        ok("지적 행 4개", page.eval_on_selector_all("#defRows .def-row", "e => e.length") == 4)
        ok("견적 표 4행", page.eval_on_selector_all("#rowBody tr", "e => e.length") == 4)
        ok("기타 항목 2행", page.eval_on_selector_all("#extRows .ext-row", "e => e.length") == 2)
        ok("기한 표 4행", page.eval_on_selector_all("#deadBody tr", "e => e.length") == 4)
        ok("과태료 표 3행", page.eval_on_selector_all("#fineBody tr", "e => e.length") == 3)
        ok("진단 5건 이상", page.eval_on_selector_all("#finds li", "e => e.length") >= 5,
           page.eval_on_selector_all("#finds li", "e => e.length"))
        ok("시나리오 4행", page.eval_on_selector_all("#scenBody tr", "e => e.length") == 4)
        ok("프리셋 4종", page.eval_on_selector_all("#presets .pill", "e => e.length") == 4)
        ok("현재 프리셋 표시", page.eval_on_selector("#presets .pill.on", "e => e.textContent").startswith("상가 작동점검"))
        ok("진단에 불필요 교체", "전면 교체로 청구" in page.inner_text("#finds"))
        ok("진단에 같은 업체", "보수 견적까지 제시" in page.inner_text("#finds"))
        ok("견적 표에 전면교체 표시", "전면교체" in page.inner_text("#rowBody"))
        ok("도어클로저 과다 판정", "과다청구 의심" in page.inner_text("#rowBody"))
        ok("지적 합계 표시", "4,250,000" in page.inner_text("#defSum"), page.inner_text("#defSum"))
        ok("기타 합계 비중", "5.1%" in page.inner_text("#extSum"), page.inner_text("#extSum"))
        ok("기한 여유 상태", "여유" in page.inner_text("#deadBody"))
        ok("중대위반 규정 표기", "시행령 제34조" in page.inner_text("#fineBody"))
        page.screenshot(path=os.path.join(SHOT, "01-desktop.png"), full_page=True)

        # 2. 프리셋 전환 — 오피스텔(적정)
        page.click("#presets .pill[data-preset=officetel]")
        page.wait_for_timeout(250)
        ok("오피스텔 판정 적정", page.inner_text("#vbadgeText").strip() == "적정", page.inner_text("#vbadgeText"))
        ok("오피스텔 견적", val(page, "#k-quote") == 870000, page.inner_text("#k-quote"))
        ok("오피스텔 중대위반 0", val(page, "#k-critical") == 0)
        ok("오피스텔 불필요 교체 0", val(page, "#k-unnecessary") == 0)
        ok("오피스텔 지적 5건", page.eval_on_selector_all("#rowBody tr", "e => e.length") == 5)
        ok("오피스텔 제출 완료", "완료" in page.inner_text("#k-dday"), page.inner_text("#k-dday"))
        ok("오피스텔 기한 상태", "제출 완료" in page.inner_text("#deadBody"))
        ok("오피스텔 진단 모두 적정", page.eval_on_selector_all("#finds li.ok", "e => e.length") ==
           page.eval_on_selector_all("#finds li", "e => e.length"))
        page.screenshot(path=os.path.join(SHOT, "02-officetel-ok.png"), full_page=True)

        # 3. 프리셋 전환 — 공장(즉시 시정)
        page.click("#presets .pill[data-preset=factory]")
        page.wait_for_timeout(250)
        ok("공장 판정 즉시 시정", page.inner_text("#vbadgeText").strip() == "즉시 시정 필요", page.inner_text("#vbadgeText"))
        ok("공장 견적", val(page, "#k-quote") == 15050000, page.inner_text("#k-quote"))
        ok("공장 중대위반 3건", val(page, "#k-critical") == 3, page.inner_text("#k-critical"))
        ok("공장 불필요 교체 차액", "9,210,000" in page.inner_text("#k-unnecessary-s"), page.inner_text("#k-unnecessary-s"))
        ok("공장 과태료 600만", val(page, "#k-fine") == 6000000, page.inner_text("#k-fine"))
        ok("공장 기한 경과", "경과" in page.inner_text("#k-dday"), page.inner_text("#k-dday"))
        ok("공장 기한표 경과", "기한 경과" in page.inner_text("#deadBody"))
        ok("공장 진단에 중대위반", "지체 없이 수리" in page.inner_text("#finds"))
        ok("공장 진단에 과태료", "과태료 최대" in page.inner_text("#finds"))
        ok("공장 배치확인서 지적", "점검인력 배치확인서" in page.inner_text("#finds"))
        ok("공장 펌프 행 과다", "9,800,000" in page.inner_text("#rowBody") or "10,100,000" in page.inner_text("#rowBody"))
        ok("공장 지적 6행", page.eval_on_selector_all("#rowBody tr", "e => e.length") == 6)
        ok("공장 기타 항목", "감리" in page.eval_on_selector("#extRows .ext-row [data-f=label]", "e => e.value"))
        page.screenshot(path=os.path.join(SHOT, "03-factory-urgent.png"), full_page=True)

        # 4. 프리셋 전환 — 모범(적정)
        page.click("#presets .pill[data-preset=model]")
        page.wait_for_timeout(250)
        ok("모범 판정 적정", page.inner_text("#vbadgeText").strip() == "적정")
        ok("모범 견적", val(page, "#k-quote") == 910000, page.inner_text("#k-quote"))
        ok("모범 과태료 0", val(page, "#k-fine") == 0)
        ok("모범 이행 완료", "완료" in page.inner_text("#deadBody"))

        # 5. 지적사항 추가·삭제
        page.click("#presets .pill[data-preset=shop]")
        page.wait_for_timeout(200)
        page.click("#addDef")
        page.wait_for_timeout(200)
        ok("지적 추가 5행", page.eval_on_selector_all("#defRows .def-row", "e => e.length") == 5)
        ok("추가 행은 견적 0", val(page, "#k-quote") == 4480000, page.inner_text("#k-quote"))
        ok("추가 행 지적 5건", val(page, "#k-count") == 5)
        page.click("#defRows .def-row:last-child .ddel")
        page.wait_for_timeout(200)
        ok("지적 삭제 4행", page.eval_on_selector_all("#defRows .def-row", "e => e.length") == 4)

        # 6. 견적 금액 수정 → 즉시 재계산
        page.fill("#defRows .def-row:first-child [data-f=amount]", "3000000")
        page.wait_for_timeout(250)
        ok("금액 수정 후 견적 증가", val(page, "#k-quote") == 5080000, page.inner_text("#k-quote"))
        ok("금액 수정 후 초과 증가", val(page, "#k-over") == 912000, page.inner_text("#k-over"))
        page.fill("#defRows .def-row:first-child [data-f=amount]", "2400000")
        page.wait_for_timeout(250)
        ok("금액 되돌림", val(page, "#k-quote") == 4480000, page.inner_text("#k-quote"))

        # 7. 전면교체 사유 체크 → 불필요 교체 1건 감소
        page.check("#defRows .def-row:first-child [data-f=justified]")
        page.wait_for_timeout(250)
        ok("교체 사유 체크 시 1건", val(page, "#k-unnecessary") == 1, page.inner_text("#k-unnecessary"))
        ok("교체 사유 체크 시 차액 감소", "200,000" in page.inner_text("#k-unnecessary-s"), page.inner_text("#k-unnecessary-s"))
        page.uncheck("#defRows .def-row:first-child [data-f=justified]")
        page.wait_for_timeout(250)
        ok("사유 해제 시 2건 복귀", val(page, "#k-unnecessary") == 2)

        # 8. 점검 구분 변경 → 종합정밀 대상 아님 경고
        page.select_option("#in-check", "precision")
        page.wait_for_timeout(250)
        ok("대상 아님 경고", "종합정밀점검 대상이 아닌" in page.inner_text("#finds"), page.inner_text("#finds"))
        page.select_option("#in-check", "operation")
        page.wait_for_timeout(200)

        # 9. 관계인 직접 종합정밀 → 자격 위반
        page.click("#presets .pill[data-preset=officetel]")
        page.wait_for_timeout(250)
        page.select_option("#in-inspector", "owner")
        page.wait_for_timeout(250)
        ok("관계인 종합점검 자격 지적", "관계인이 직접 할 수 없습니다" in page.inner_text("#finds"))
        ok("자격 위반 시 과다 판정", page.inner_text("#vbadgeText").strip() == "과다청구 의심",
           page.inner_text("#vbadgeText"))
        page.select_option("#in-inspector", "manager")
        page.wait_for_timeout(250)
        ok("자격 복귀 시 적정", page.inner_text("#vbadgeText").strip() == "적정")

        # 10. 점검일 변경 → D-day 재계산
        page.click("#presets .pill[data-preset=shop]")
        page.wait_for_timeout(200)
        before = page.inner_text("#k-dday").strip()
        today = page.evaluate("() => { const d = new Date(); const p = n => String(n).padStart(2,'0'); return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate()); }")
        page.fill("#in-date", today)
        page.wait_for_timeout(300)
        after = page.inner_text("#k-dday").strip()
        ok("점검일 변경 시 D-day 변동", before != after and after.startswith("D-"), before + " → " + after)

        # 11. 요약 복사
        page.click("#btnCopy")
        page.wait_for_timeout(350)
        clip = page.evaluate("navigator.clipboard.readText()")
        ok("요약 복사 내용", "FireInspect Guard" in clip and "과다청구 의심" in clip, clip[:80])
        ok("요약에 표준 상한", "표준 상한" in clip, clip[:200])
        ok("요약에 불필요 교체", "전면교체 2건" in clip, clip[:300])

        # 12. 저장·불러오기
        page.fill("#defRows .def-row:first-child [data-f=amount]", "1111000")
        page.wait_for_timeout(250)
        page.click("#btnSave")
        page.wait_for_timeout(300)
        ok("저장 토스트", "저장" in page.inner_text("#toast"), page.inner_text("#toast"))
        stored = page.evaluate("localStorage.getItem('fireinspect.v1')")
        ok("localStorage 저장", stored is not None and "1111000" in stored)
        page.click("#presets .pill[data-preset=model]")
        page.wait_for_timeout(250)
        ok("불러오기 전 프리셋 바뀜", val(page, "#k-quote") == 910000, page.inner_text("#k-quote"))
        page.click("#btnLoad")
        page.wait_for_timeout(300)
        ok("불러오기 금액 복원",
           page.eval_on_selector("#defRows .def-row:first-child [data-f=amount]", "e => e.value") == "1111000")
        ok("불러오기 후 판정 표시", page.inner_text("#vbadgeText").strip() in ("적정", "주의", "과다청구 의심", "즉시 시정 필요"))

        # 13. CSV 다운로드
        with page.expect_download() as dl:
            page.click("#btnCsv")
        d = dl.value
        path = os.path.abspath(os.path.join(SHOT, "..", "test-download.csv"))
        d.save_as(path)
        body = open(path, encoding="utf-8-sig").read()
        ok("CSV 파일명", d.suggested_filename.startswith("fire-inspect-guard_"), d.suggested_filename)
        q = int(val(page, "#k-quote"))
        ok("CSV 요약 절", "표준 상한" in body and str(q) in body, q)
        ok("CSV 지적 절", "유도등 점등 불량" in body and "전면교체" in body)
        ok("CSV 기한 절", "이행계획서" in body and "이행 완료" in body)
        ok("CSV 과태료 절", "과태료 위반 유형" in body and "3000000" in body)
        ok("CSV 진단 절", "지적 사항" in body)
        os.remove(path)

        # 14. 인쇄 스타일 + PDF 1장 (프리셋 상태로 되돌린 뒤 인쇄)
        page.click("#presets .pill[data-preset=shop]")
        page.wait_for_timeout(250)
        ok("인쇄 전 프리셋 복귀", val(page, "#k-quote") == 4480000, page.inner_text("#k-quote"))
        page.emulate_media(media="print")
        page.wait_for_timeout(250)
        ok("인쇄에서 입력 숨김", page.eval_on_selector(".inputs-panel", "e => getComputedStyle(e).display") == "none")
        ok("인쇄 제목 보임", page.eval_on_selector(".print-head", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 시나리오 숨김",
           page.eval_on_selector("#scenBody", "e => e.closest('.panel').getBoundingClientRect().height") <= 0)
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
        page.wait_for_timeout(200)

        # 15. 모바일 390px
        mob = ctx.new_page()
        mob.set_viewport_size({"width": 390, "height": 844})
        merr = []
        mob.on("console", lambda m: merr.append(m.text) if m.type == "error" else None)
        mob.on("pageerror", lambda e: merr.append(str(e)))
        mob.goto(BASE + "/", wait_until="load")
        mob.wait_for_selector("#vbadgeText")
        mob.wait_for_timeout(300)
        ok("모바일 판정 표시", mob.inner_text("#vbadgeText").strip() == "과다청구 의심")
        ok("모바일 가로 스크롤 없음",
           mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        ok("모바일 지적 4행", mob.eval_on_selector_all("#defRows .def-row", "e => e.length") == 4)
        ok("모바일 라벨 보임", mob.eval_on_selector(".def-row .field>span", "e => getComputedStyle(e).display") == "block")
        ok("행 요약 인라인", "적정" in mob.inner_text("#defRows .def-row:first-child .dsum"))
        small = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('.btn, .pill, input[type=text], input[type=number], input[type=date], select, .ddel, .edel, .def-add, .ext-add, .chk')];
          return els.filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
                    .map(e => ({t: e.tagName + ':' + (e.id || e.className), h: Math.round(e.getBoundingClientRect().height)}))
                    .filter(x => x.h < 44);
        }""")
        ok("모바일 터치 영역 44px 이상", len(small) == 0, small[:5])
        fs = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('#defRows input[type=number], #defRows select, #extRows input, #in-area, #in-use, #in-check')];
          return els.map(e => parseFloat(getComputedStyle(e).fontSize)).sort((a,b)=>a-b)[0];
        }""")
        ok("모바일 입력 글자 16px 이상", fs >= 16, fs)
        ok("모바일 표 내부 스크롤", mob.eval_on_selector(".tbl-wrap", "e => getComputedStyle(e).overflowX") == "auto")
        mob.click("#presets .pill[data-preset=officetel]")
        mob.wait_for_timeout(300)
        ok("모바일 프리셋 전환", mob.inner_text("#vbadgeText").strip() == "적정", mob.inner_text("#vbadgeText"))
        ok("모바일 전환 후 가로 스크롤 없음",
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
