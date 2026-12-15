"""SolarESS Profit Guard 실제 브라우저 E2E — Playwright(Chromium)
로컬 http 서버에서 페이지를 열고 콘솔 에러 0, 초기 정산·KPI·프리셋 전환·ESS 토글·입력 수정 재계산·
C-rate 경고·REC 가중치 선택·충전 방식·저장/불러오기·요약 복사·CSV 다운로드·인쇄 PDF(1장)·390px 모바일 반응형을 검증한다
사용: python3 test/e2e.py
      SOLAR_BASE=https://... python3 test/e2e.py   (라이브 주소 대상, 로컬 서버 기동 생략)
"""
import os, sys, time, subprocess, urllib.request
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("SOLAR_E2E_PORT", "8894"))
BASE = os.environ.get("SOLAR_BASE", "http://127.0.0.1:%d" % PORT)
SHOT = os.environ.get("SOLAR_SHOT_DIR", os.path.join(ROOT, "screenshots"))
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
if not os.environ.get("SOLAR_BASE"):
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

        # 1. 초기 상태 — 지붕형 100kW 프리셋
        ok("초기 판정 적정", page.inner_text("#vbadgeText").strip() == "적정", page.inner_text("#vbadgeText"))
        ok("초기 월 판매전력", val(page, "#k-gen") == 10692, page.inner_text("#k-gen"))
        ok("초기 월 매출", val(page, "#k-rev") == 2523376, page.inner_text("#k-rev"))
        ok("초기 월 비용", val(page, "#k-cost") == 1137000, page.inner_text("#k-cost"))
        ok("초기 월 순수익", val(page, "#k-net") == 1386376, page.inner_text("#k-net"))
        ok("초기 1kW당 수익", val(page, "#k-perkw") == 13864, page.inner_text("#k-perkw"))
        ok("초기 손익분기 달성", val(page, "#k-attain") == 222, page.inner_text("#k-attain"))
        ok("초기 손익분기 SMP", page.inner_text("#k-smpp").strip() == "0", page.inner_text("#k-smpp"))
        ok("초기 손익분기 단위", "이하" in page.inner_text("#k-smpp-u"), page.inner_text("#k-smpp-u"))
        ok("초기 월 발전량 자동표시", "10,692" in page.input_value("#in-genview"), page.input_value("#in-genview"))
        ok("프리셋 4종", page.eval_on_selector_all("#presets .pill", "e => e.length") == 4)
        ok("가중치 선택 3종", page.eval_on_selector_all("#weightPills .wpill", "e => e.length") == 3)
        ok("현재 프리셋 표시", page.eval_on_selector("#presets .pill.on", "e => e.textContent").startswith("지붕형"))
        ok("정산 명세 9행(ESS 미연계)", page.eval_on_selector_all("#ledgerBody tr", "e => e.length") == 9,
           page.eval_on_selector_all("#ledgerBody tr", "e => e.length"))
        ok("정산에 SMP 판매", "SMP 판매" in page.inner_text("#ledgerBody"))
        ok("정산에 REC 판매", "REC 판매" in page.inner_text("#ledgerBody"))
        ok("연차별 6행", page.eval_on_selector_all("#lifeBody tr", "e => e.length") == 6)
        ok("연차별 현재 표시", "현재" in page.inner_text("#lifeBody"))
        ok("연차별 20년차", "20년차" in page.inner_text("#lifeBody"))
        ok("조건 비교 3행", page.eval_on_selector_all("#scenBody tr", "e => e.length") == 3,
           page.eval_on_selector_all("#scenBody tr", "e => e.length"))
        ok("조건 비교에 SMP 하락", "SMP 20% 하락" in page.inner_text("#scenBody"))
        ok("조건 비교에 REC 하락", "REC 20% 하락" in page.inner_text("#scenBody"))
        ok("진단 8항목", page.eval_on_selector_all("#finds li", "e => e.length") == 8,
           page.eval_on_selector_all("#finds li", "e => e.length"))
        ok("매출 구성 SMP", page.inner_text("#mixS").strip() == "54%", page.inner_text("#mixS"))
        ok("매출 구성 REC", page.inner_text("#mixR").strip() == "46%", page.inner_text("#mixR"))
        ok("매출 구성 ESS 0", page.inner_text("#mixE").strip() == "0%", page.inner_text("#mixE"))
        ok("REC 진단 문구", "REC" in page.inner_text("#finds") and "발급" in page.inner_text("#finds"), page.inner_text("#finds")[:80])
        ok("고정비 합계 표시", val(page, "#costSum") == 1137000, page.inner_text("#costSum"))
        ok("ESS 꺼짐 흐림 표시", "off" in page.eval_on_selector("#essBody", "e => e.className"))
        ok("ESS 꺼짐 입력 비활성", page.eval_on_selector("#in-ess-cap", "e => e.disabled") is True)
        page.screenshot(path=os.path.join(SHOT, "01-desktop.png"), full_page=True)

        # 2. ESS 켜기 — 같은 조건에서 충방전 계산이 붙는다
        page.check("#in-ess-on")
        page.fill("#in-ess-cap", "500")
        page.fill("#in-premium", "60")
        page.fill("#in-essom", "80000")
        page.select_option("#in-src", "grid")
        page.wait_for_timeout(250)
        ok("ESS 켜짐 활성화", page.eval_on_selector("#in-ess-cap", "e => e.disabled") is False)
        ok("ESS 켜짐 흐림 해제", "off" not in page.eval_on_selector("#essBody", "e => e.className"))
        ok("ESS 정보 출력", "방전 출력" in page.inner_text("#essInfo"), page.inner_text("#essInfo"))
        ok("ESS 정보 C-rate", "0.50" in page.inner_text("#essInfo"), page.inner_text("#essInfo"))
        ok("ESS 정산 행 추가", page.eval_on_selector_all("#ledgerBody tr", "e => e.length") >= 13,
           page.eval_on_selector_all("#ledgerBody tr", "e => e.length"))
        ok("정산에 ESS 방전", "ESS 방전 판매" in page.inner_text("#ledgerBody"))
        ok("정상에 ESS 순기여", "ESS 순기여" in page.inner_text("#ledgerBody"))
        ok("ESS 켜면 매출 증가", val(page, "#k-rev") > 2523376, page.inner_text("#k-rev"))
        page.uncheck("#in-ess-on")
        page.wait_for_timeout(200)
        ok("ESS 끄면 매출 복귀", abs(val(page, "#k-rev") - 2523376) < 2, page.inner_text("#k-rev"))

        # 3. 프리셋 — 부지형 500kW + ESS
        page.click("#presets .pill[data-preset=ground500ess]")
        page.wait_for_timeout(250)
        ok("부지형 판정 적정", page.inner_text("#vbadgeText").strip() == "적정", page.inner_text("#vbadgeText"))
        ok("부지형 월 순수익", val(page, "#k-net") == 7489759, page.inner_text("#k-net"))
        ok("부지형 월 매출", val(page, "#k-rev") == 15419759, page.inner_text("#k-rev"))
        ok("부지형 ESS 체크", page.eval_on_selector("#in-ess-on", "e => e.checked") is True)
        ok("부지형 정산 15행", page.eval_on_selector_all("#ledgerBody tr", "e => e.length") == 15,
           page.eval_on_selector_all("#ledgerBody tr", "e => e.length"))
        ok("부지형 충전 비용 행", "ESS 충전" in page.inner_text("#ledgerBody"))
        ok("부지형 ESS 비용 행", "ESS O&M" in page.inner_text("#ledgerBody"))
        ok("부지형 ESS 매출 비중", val(page, "#mixE") > 20, page.inner_text("#mixE"))
        ok("부지형 조건 비교 6행", page.eval_on_selector_all("#scenBody tr", "e => e.length") == 6,
           page.eval_on_selector_all("#scenBody tr", "e => e.length"))
        ok("부지형 ESS 미연계 시나리오", "ESS 미연계" in page.inner_text("#scenBody"))
        ok("부지형 잉여전력 비교", "ESS 잉여전력 충전" in page.inner_text("#scenBody"))
        page.screenshot(path=os.path.join(SHOT, "02-ground-ess.png"), full_page=True)

        # 4. 프리셋 — 호남 1MW 출력제어
        page.click("#presets .pill[data-preset=honam1mw]")
        page.wait_for_timeout(250)
        ok("호남 판정 주의", page.inner_text("#vbadgeText").strip() == "주의", page.inner_text("#vbadgeText"))
        ok("호남 출력제어 진단", "출력제어 손실 18.0%" in page.inner_text("#finds"))
        ok("호남 ESS 충전 부족 진단", "모자라" in page.inner_text("#finds"))
        ok("호남 ESS 기여 양수", "ESS 순기여" in page.inner_text("#ledgerBody"))
        ok("호남 월 순수익", val(page, "#k-net") == 9088347, page.inner_text("#k-net"))
        ok("호남 출력제어 입력", page.input_value("#in-curtail") == "18", page.input_value("#in-curtail"))
        page.screenshot(path=os.path.join(SHOT, "03-honam-warn.png"), full_page=True)

        # 5. 프리셋 — 영세 50kW 적자
        page.click("#presets .pill[data-preset=small50]")
        page.wait_for_timeout(250)
        ok("영세 판정 적자", page.inner_text("#vbadgeText").strip() == "적자", page.inner_text("#vbadgeText"))
        ok("영세 순수익 음수", val(page, "#k-net") < 0, page.inner_text("#k-net"))
        ok("영세 적자 진단", "적자" in page.inner_text("#finds"))
        ok("영세 SMP 분기 진단", "손익분기 아래" in page.inner_text("#finds"))
        ok("영세 손익분기 SMP 표시", val(page, "#k-smpp") > 96, page.inner_text("#k-smpp"))
        page.screenshot(path=os.path.join(SHOT, "04-deficit-bad.png"), full_page=True)

        # 6. 입력 수정 즉시 재계산
        page.click("#presets .pill[data-preset=roof100]")
        page.wait_for_timeout(200)
        rev_before = val(page, "#k-rev")
        page.fill("#in-smp", "200")
        page.wait_for_timeout(250)
        ok("SMP 수정 시 매출 증가", val(page, "#k-rev") > rev_before, page.inner_text("#k-rev"))
        ok("SMP 수정 시 손익분기 변화", val(page, "#k-smpp") != 0 or "이하" in page.inner_text("#k-smpp-u"))
        page.fill("#in-smp", "128")
        page.wait_for_timeout(200)
        ok("SMP 복귀", abs(val(page, "#k-rev") - rev_before) < 2, page.inner_text("#k-rev"))
        gen_before = val(page, "#k-gen")
        page.fill("#in-curtail", "25")
        page.wait_for_timeout(250)
        ok("출력제어 반영", val(page, "#k-gen") < gen_before, page.inner_text("#k-gen"))
        ok("출력제어 25% 진단", "25.0%" in page.inner_text("#finds") or "출력제어 손실 18.0%" in page.inner_text("#finds"))
        page.fill("#in-curtail", "0")
        page.wait_for_timeout(200)
        ok("출력제어 복귀", abs(val(page, "#k-gen") - gen_before) < 2, page.inner_text("#k-gen"))
        page.fill("#in-days", "28")
        page.wait_for_timeout(250)
        ok("정산 일수 반영", val(page, "#k-gen") < gen_before, page.inner_text("#k-gen"))
        page.fill("#in-days", "30")
        page.wait_for_timeout(200)
        page.fill("#in-year", "12")
        page.wait_for_timeout(250)
        ok("연차 반영 열화", val(page, "#k-gen") < gen_before, page.inner_text("#k-gen"))
        ok("연차별 현재 표시 이동", "12년차" in page.inner_text("#lifeBody"))
        page.fill("#in-year", "3")
        page.wait_for_timeout(200)

        # 7. REC 가중치 빠른 선택
        rev1 = val(page, "#k-rev")
        page.click("#weightPills .wpill[data-w='1']")
        page.wait_for_timeout(250)
        ok("가중치 1.0 입력", float(page.input_value("#in-weight")) == 1.0, page.input_value("#in-weight"))
        ok("가중치 표시", page.inner_text("#weightView").strip() == "1.00", page.inner_text("#weightView"))
        ok("가중치 낮추면 매출 감소", val(page, "#k-rev") < rev1, page.inner_text("#k-rev"))
        page.click("#weightPills .wpill[data-w='1.5']")
        page.wait_for_timeout(250)
        ok("가중치 복귀", abs(val(page, "#k-rev") - rev1) < 2, page.inner_text("#k-rev"))

        # 8. C-rate 과부하 경고
        page.click("#presets .pill[data-preset=ground500ess]")
        page.wait_for_timeout(200)
        page.fill("#in-crate", "1.5")
        page.wait_for_timeout(250)
        ok("C-rate 1.5C 경고", "C-rate 1.50C" in page.inner_text("#finds"), page.inner_text("#finds")[:200])
        ok("C-rate 수명 문구", "수명" in page.inner_text("#finds"))
        ok("C-rate 경고 색상", page.eval_on_selector_all("#finds li.bad", "e => e.length") >= 1)
        ok("ESS 정보 경고", "1.0C 초과" in page.inner_text("#essInfo"), page.inner_text("#essInfo"))
        page.fill("#in-crate", "0.5")
        page.wait_for_timeout(200)
        ok("C-rate 복귀 경고 해제", "C-rate 1.50C" not in page.inner_text("#finds"))

        # 9. 충전 방식 전환 — 계통 충전이면 충전비용 행이 사라지고 잉여전력이면 생긴다
        page.select_option("#in-src", "surplus")
        page.wait_for_timeout(250)
        ok("잉여 충전 시 충전비용 없음", "ESS 충전" not in page.inner_text("#ledgerBody"))
        ok("잉여 충전 진단", "잉여전력" in page.inner_text("#finds") or "모자라" in page.inner_text("#finds"))
        page.select_option("#in-src", "grid")
        page.wait_for_timeout(250)
        ok("계통 충전 시 충전비용 행", "ESS 충전" in page.inner_text("#ledgerBody"))

        # 10. 요약 복사
        page.click("#btnCopy")
        page.wait_for_timeout(300)
        clip = page.evaluate("navigator.clipboard.readText()")
        ok("요약 복사 제목", "[SolarESS Profit Guard]" in clip, clip[:60])
        ok("요약에 판정", "판정:" in clip, clip[:120])
        ok("요약에 순수익", "월 순수익" in clip, clip[:200])
        ok("요약에 ESS", "ESS" in clip, clip[:260])

        # 11. 저장·불러오기
        page.fill("#in-smp", "133")
        page.wait_for_timeout(200)
        page.click("#btnSave")
        page.wait_for_timeout(300)
        ok("저장 토스트", "저장" in page.inner_text("#toast"), page.inner_text("#toast"))
        stored = page.evaluate("localStorage.getItem('solaress.v1')")
        ok("localStorage 저장", stored is not None and "133" in stored)
        page.click("#presets .pill[data-preset=small50]")
        page.wait_for_timeout(200)
        ok("불러오기 전 조건 변경", val(page, "#k-net") < 0, page.inner_text("#k-net"))
        page.click("#btnLoad")
        page.wait_for_timeout(300)
        ok("불러오기 SMP 복원", page.input_value("#in-smp") == "133", page.input_value("#in-smp"))
        ok("불러오기 후 판정 표시", page.inner_text("#vbadgeText").strip() in ("적정", "주의", "적자"))
        ok("불러오기 토스트", "불러왔" in page.inner_text("#toast"), page.inner_text("#toast"))

        # 12. CSV 다운로드
        with page.expect_download() as dl:
            page.click("#btnCsv")
        d = dl.value
        path = os.path.abspath(os.path.join(SHOT, "..", "test-download.csv"))
        d.save_as(path)
        body = open(path, encoding="utf-8-sig").read()
        ok("CSV 파일명", d.suggested_filename.startswith("solaress-profit-guard_"), d.suggested_filename)
        ok("CSV 설비 조건", "설비용량" in body and "REC 가중치" in body)
        ok("CSV 정산 결과", "월 판매전력" in body and "SMP 판매" in body)
        ok("CSV ESS 절", "ESS 방전" in body and "ESS 순기여" in body)
        ok("CSV 손익분기", "손익분기 SMP" in body and "손익분기 달성률" in body)
        ok("CSV 연차", "열화계수" in body)
        ok("CSV 지적 절", "지적 사항" in body)
        os.remove(path)

        # 13. 인쇄 스타일 + PDF 1장
        page.emulate_media(media="print")
        page.set_viewport_size({"width": 794, "height": 1123})
        page.wait_for_timeout(250)
        ok("인쇄에서 입력 숨김", page.eval_on_selector(".inputs-panel", "e => getComputedStyle(e).display") == "none")
        ok("인쇄 제목 보임", page.eval_on_selector(".print-head", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 조건비교 숨김", page.eval_on_selector("#scenBody", "e => e.closest('.panel').getBoundingClientRect().height") <= 0)
        ok("인쇄에서 매출구성 숨김", page.eval_on_selector(".mix", "e => getComputedStyle(e).display") == "none")
        ok("인쇄에서 정산 명세 보임", page.eval_on_selector("#ledgerBody", "e => e.closest('.panel').getBoundingClientRect().height") > 0)
        page.screenshot(path=os.path.join(SHOT, "05-print.png"), full_page=True)
        pdf_path = os.path.join(SHOT, "06-print.pdf")
        page.pdf(format="A4", print_background=True, path=pdf_path)
        ok("인쇄 PDF 생성", os.path.getsize(pdf_path) > 15000, os.path.getsize(pdf_path))
        try:
            from pypdf import PdfReader
            pages = len(PdfReader(pdf_path).pages)
            ok("인쇄 PDF 1장", pages == 1, pages)
        except Exception as e:
            ok("인쇄 PDF 장수 확인", False, "pypdf 실패: %s" % str(e)[:60])
        page.emulate_media(media="screen")
        page.set_viewport_size({"width": 1920, "height": 1300})
        page.wait_for_timeout(200)

        # 14. 모바일 390px
        mob = ctx.new_page()
        mob.set_viewport_size({"width": 390, "height": 844})
        merr = []
        mob.on("console", lambda m: merr.append(m.text) if m.type == "error" else None)
        mob.on("pageerror", lambda e: merr.append(str(e)))
        mob.goto(BASE + "/", wait_until="load")
        mob.wait_for_selector("#vbadgeText")
        mob.wait_for_timeout(300)
        ok("모바일 판정 표시", mob.inner_text("#vbadgeText").strip() == "적정")
        ok("모바일 가로 스크롤 없음",
           mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        ok("모바일 KPI 2열", mob.eval_on_selector(".kpis", "e => getComputedStyle(e).gridTemplateColumns.split(' ').length") == 2,
           mob.eval_on_selector(".kpis", "e => getComputedStyle(e).gridTemplateColumns"))
        ok("모바일 입력 라벨 보임", mob.eval_on_selector(".field>span", "e => getComputedStyle(e).display") == "block")
        ok("모바일 월 발전량 표시", "10,692" in mob.input_value("#in-genview"))
        small = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('.btn, .pill, .wpill, input, select, .switch')];
          return els.filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
                    .map(e => ({t: e.tagName + ':' + (e.id || e.className), h: Math.round(e.getBoundingClientRect().height)}))
                    .filter(x => x.h < 44);
        }""")
        ok("모바일 터치 영역 44px 이상", len(small) == 0, small[:5])
        fs = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('#in-cap, #in-smp, #in-ess-cap, #in-crate, #in-src, #in-weight')];
          return els.map(e => parseFloat(getComputedStyle(e).fontSize)).sort((a,b)=>a-b)[0];
        }""")
        ok("모바일 입력 글자 16px 이상", fs >= 16, fs)
        ok("모바일 표 내부 스크롤", mob.eval_on_selector(".tbl-wrap", "e => getComputedStyle(e).overflowX") == "auto")
        mob.click("#presets .pill[data-preset=honam1mw]")
        mob.wait_for_timeout(300)
        ok("모바일 프리셋 전환", mob.inner_text("#vbadgeText").strip() == "주의", mob.inner_text("#vbadgeText"))
        ok("모바일 주의 상태 가로 스크롤 없음",
           mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        ok("모바일 ESS 정보 표시", "방전 출력" in mob.inner_text("#essInfo"))
        mob.screenshot(path=os.path.join(SHOT, "07-mobile.png"), full_page=True)
        ok("모바일 콘솔 에러 0", len(merr) == 0, merr[:2])

        ok("데스크톱 콘솔 에러 0", len(errors) == 0, errors[:3])
        browser.close()
finally:
    if srv:
        srv.terminate()

print("\nE2E %d/%d 통과" % (len([c for c in checks if c["pass"]]), len(checks)))
