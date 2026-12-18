"""VatRefund Guard 실제 브라우저 E2E — Playwright(Chromium)
로컬 http 서버에서 페이지를 열고 콘솔 에러 0, 초기 판정·KPI·프리셋 5종 전환·과세유형/차량/합계표/부정행위 전환·
매입 행 추가·삭제·자동 부가세·CSV 붙여넣기·업로드·내보내기·문구 복사·JSON 저장/불러오기·인쇄 PDF(1장)·
390px 모바일 반응형을 검증한다
사용: python3 test/e2e.py
      VAT_BASE=https://... python3 test/e2e.py   (라이브 주소 대상, 로컬 서버 기동 생략)
"""
import os, sys, re, time, json, subprocess, urllib.request
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("VAT_E2E_PORT", "8899"))
BASE = os.environ.get("VAT_BASE", "http://127.0.0.1:%d" % PORT)
SHOT = os.environ.get("VAT_SHOT_DIR", os.path.join(ROOT, "screenshots"))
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
if not os.environ.get("VAT_BASE"):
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

        # 1. 초기 상태 — IT 프리랜서 1인 사업자
        ok("초기 판정 불공제 적발", page.inner_text("#vbadgeText").strip() == "불공제 적발",
           page.inner_text("#vbadgeText"))
        ok("초기 공제 가능 부가세", val(page, "#k-credit") == 156000, page.inner_text("#k-credit"))
        ok("초기 불공제 적발", val(page, "#k-denied") == 108000, page.inner_text("#k-denied"))
        ok("초기 의제매입세액 0", val(page, "#k-deemed") == 0, page.inner_text("#k-deemed"))
        ok("초기 증빙불비 1,760", val(page, "#k-evpen") == 1760, page.inner_text("#k-evpen"))
        ok("초기 합계표 0", val(page, "#k-tablepen") == 0, page.inner_text("#k-tablepen"))
        ok("초기 과소신고 10,800", val(page, "#k-underpen") == 10800, page.inner_text("#k-underpen"))
        late_txt = page.inner_text("#k-late-s")
        m = re.search(r"기한 후 (\d+)일", late_txt)
        ok("초기 납부지연 일수 표시", bool(m) and int(m.group(1)) > 0, late_txt)
        late_days = int(m.group(1)) if m else 0
        late_expected = round(108000 * 0.00022 * late_days)
        ok("초기 납부지연 가산세 계산 일치", val(page, "#k-late") == late_expected,
           "%s vs %s (days=%s)" % (page.inner_text("#k-late"), late_expected, late_days))
        ok("초기 방어한 가산세 합계", val(page, "#k-penalty") == 1760 + 10800 + late_expected,
           page.inner_text("#k-penalty"))
        ok("초기 판정 제목 금액", "108,000" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        ok("초기 진단 접대비", "접대비 매입세액 30,000원 불공제" in page.inner_text("#finds"))
        ok("초기 진단 소형승용차", "비영업용 소형승용차 유지비 50,000원 불공제" in page.inner_text("#finds"))
        ok("초기 진단 간이발급면제", "간이과세자(세금계산서 발급면제) 매입 20,000원" in page.inner_text("#finds"))
        ok("초기 진단 증빙불비", "증빙불비 가산세 2% 1,760원" in page.inner_text("#finds"))
        ok("초기 진단 과소신고 10%", "과소신고 가산세 10% 10,800원" in page.inner_text("#finds"))
        ok("초기 진단 납부지연", "납부지연 가산세" in page.inner_text("#finds") and ("%d일" % late_days) in page.inner_text("#finds"))
        ok("초기 합계 검증 일치", "일치" in page.inner_text("#sumCheck"), page.inner_text("#sumCheck"))
        ok("초기 프리셋 5종", page.eval_on_selector_all("#presets .pill", "e => e.length") == 5)
        ok("현재 프리셋 표시", page.eval_on_selector("#presets .pill.on", "e => e.textContent").startswith("IT 프리랜서"))
        ok("초기 매입 행 8개", page.eval_on_selector_all("#buyRows .buy-row", "e => e.length") == 8)
        ok("초기 판정표 8행", page.eval_on_selector_all("#itemBody tr", "e => e.length") == 8)
        ok("판정표 접대비 사유", "제39조 제1항 제6호" in page.inner_text("#itemBody"))
        ok("판정표 승용차 사유", "제39조 제1항 제5호" in page.inner_text("#itemBody"))
        ok("판정표 간이영수증 사유", "제81조의6" in page.inner_text("#itemBody"))
        ok("판정표 합계표 근거", "합계표" in page.inner_text("#penBody"))
        ok("hero 공제 가능", "156,000" in page.inner_text("#h-credit"))
        ok("hero 불공제", "108,000" in page.inner_text("#h-denied"))
        ok("체크리스트 항목", page.eval_on_selector_all("#checklist li.cl-item", "e => e.length") >= 6,
           page.eval_on_selector_all("#checklist li.cl-item", "e => e.length"))
        ok("체크리스트 접대비", "매입세액에서 빼고" in page.inner_text("#checklist"))
        ok("체크리스트 수정신고 감면", "수정신고" in page.inner_text("#checklist"))
        ok("행별 미리보기 칩", "불공제 30,000원" in page.inner_text("#buyRows"))
        body_text = page.inner_text("body")
        ok("참고용 고지", "참고용 시뮬레이션" in body_text and "세무사" in body_text and "홈택스" in body_text)
        ok("허위 보장 문구 없음", all(w not in body_text for w in ["무조건", "100% 보장", "완벽하게", "반드시 환급"]))
        ok("초기 자동 부가세 없음 확인(합계)", "2,640,000" in page.inner_text("#buySum"), page.inner_text("#buySum"))
        page.screenshot(path=os.path.join(SHOT, "01-desktop.png"), full_page=True)

        # 2. 프리셋 2 — 카페·음식점
        page.click("#presets .pill[data-preset=cafe]")
        page.wait_for_timeout(300)
        ok("카페 판정 불공제 적발", page.inner_text("#vbadgeText").strip() == "불공제 적발")
        ok("카페 공제 가능 425,137", val(page, "#k-credit") == 425137, page.inner_text("#k-credit"))
        ok("카페 의제매입세액 165,137", val(page, "#k-deemed") == 165137, page.inner_text("#k-deemed"))
        ok("카페 불공제 19,000", val(page, "#k-denied") == 19000, page.inner_text("#k-denied"))
        ok("카페 증빙불비 880", val(page, "#k-evpen") == 880, page.inner_text("#k-evpen"))
        ok("카페 과소신고 1,900", val(page, "#k-underpen") == 1900, page.inner_text("#k-underpen"))
        ok("카페 납부지연 0", val(page, "#k-late") == 0, page.inner_text("#k-late"))
        ok("카페 방어 가산세 2,780", val(page, "#k-penalty") == 2780, page.inner_text("#k-penalty"))
        ok("카페 매입 10건", page.eval_on_selector_all("#buyRows .buy-row", "e => e.length") == 10)
        ok("카페 판정표 10행", page.eval_on_selector_all("#itemBody tr", "e => e.length") == 10)
        ok("카페 판정표 9/109", "9/109" in page.inner_text("#itemBody"))
        ok("카페 판정표 화물차 공제", "화물자동차" in page.inner_text("#itemBody"))
        ok("카페 진단 의제매입세액", "면세농산물 의제매입세액 165,137원" in page.inner_text("#finds"))
        ok("카페 체크리스트 의제", "의제매입세액공제신고서" in page.inner_text("#checklist"))
        ok("카페 신고 전 모드 안내", "신고 전 점검 모드" in page.inner_text("#finds"))
        page.screenshot(path=os.path.join(SHOT, "02-cafe.png"), full_page=True)

        # 3. 프리셋 3 — 쇼핑몰 (합계표 누락)
        page.click("#presets .pill[data-preset=shop]")
        page.wait_for_timeout(300)
        ok("쇼핑몰 판정 불공제 적발", page.inner_text("#vbadgeText").strip() == "불공제 적발")
        ok("쇼핑몰 공제 가능 170,000", val(page, "#k-credit") == 170000, page.inner_text("#k-credit"))
        ok("쇼핑몰 불공제 425,000", val(page, "#k-denied") == 425000, page.inner_text("#k-denied"))
        ok("쇼핑몰 합계표 가산세 19,500", val(page, "#k-tablepen") == 19500, page.inner_text("#k-tablepen"))
        ok("쇼핑몰 과소신고 42,500", val(page, "#k-underpen") == 42500, page.inner_text("#k-underpen"))
        ok("쇼핑몰 방어 가산세 62,000", val(page, "#k-penalty") == 62000, page.inner_text("#k-penalty"))
        ok("쇼핑몰 합계표 셀렉트 missing", page.eval_on_selector("#in-table", "e => e.value") == "missing")
        ok("쇼핑몰 판정표 합계표 사유", "매입처별 세금계산서합계표" in page.inner_text("#itemBody"))
        ok("쇼핑몰 진단 합계표 가산세", "매입처별 세금계산서합계표 불성실 가산세 0.5% 19,500원" in page.inner_text("#finds"))
        ok("쇼핑몰 합계 검증 일치", "일치" in page.inner_text("#sumCheck"))
        page.screenshot(path=os.path.join(SHOT, "03-shop.png"), full_page=True)

        # 4. 프리셋 4 — 에스테틱 정상
        page.click("#presets .pill[data-preset=clinic-clean]")
        page.wait_for_timeout(300)
        ok("정상 판정 공제 정상", page.inner_text("#vbadgeText").strip() == "공제 정상", page.inner_text("#vbadgeText"))
        ok("정상 공제 가능 405,000", val(page, "#k-credit") == 405000, page.inner_text("#k-credit"))
        ok("정상 불공제 0", val(page, "#k-denied") == 0, page.inner_text("#k-denied"))
        ok("정상 방어 가산세 0", val(page, "#k-penalty") == 0, page.inner_text("#k-penalty"))
        ok("정상 판정 제목", "리스크가 없습니다" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        ok("정상 진단 clean", "불공제·가산세 리스크 없음" in page.inner_text("#finds"))
        ok("정상 경차 사유", "경형자동차" in page.inner_text("#itemBody"))
        ok("정상 체크리스트 공통매입세액", "공통매입세액" in page.inner_text("#checklist"))
        ok("정상 판정표 모두 공제", page.eval_on_selector_all("#itemBody .chip.ok", "e => e.length") >= 7)
        page.screenshot(path=os.path.join(SHOT, "04-clean.png"), full_page=True)

        # 5. 프리셋 5 — 간이과세 카페
        page.click("#presets .pill[data-preset=simple-cafe]")
        page.wait_for_timeout(300)
        ok("간이 판정 공제 상실", page.inner_text("#vbadgeText").strip() == "공제 상실", page.inner_text("#vbadgeText"))
        ok("간이 공제 가능 6,050", val(page, "#k-credit") == 6050, page.inner_text("#k-credit"))
        ok("간이 공제 상실 825", val(page, "#k-denied") == 825, page.inner_text("#k-denied"))
        ok("간이 증빙불비 1,100", val(page, "#k-evpen") == 1100, page.inner_text("#k-evpen"))
        ok("간이 과소신고 83", val(page, "#k-underpen") == 83, page.inner_text("#k-underpen"))
        ok("간이 방어 가산세 1,183", val(page, "#k-penalty") == 1183, page.inner_text("#k-penalty"))
        ok("간이 KPI 라벨 0.5%", "0.5%" in page.inner_text("#kl-credit"), page.inner_text("#kl-credit"))
        ok("간이 진단 0.5% 공제", "공급대가의 0.5%" in page.inner_text("#finds"))
        ok("간이 체크리스트", "간이과세자 — 세금계산서·카드전표 수취분" in page.inner_text("#checklist"))
        ok("간이 판정표 상실", "상실" in page.inner_text("#th-denied"))
        ok("간이 합계 안내", "0.5% 구조" in page.inner_text("#sumCheck"))
        page.screenshot(path=os.path.join(SHOT, "05-simple.png"), full_page=True)

        # 6. 프리셋 1로 돌아와 조건 바꿔 보기
        page.click("#presets .pill[data-preset=it-freelance]")
        page.wait_for_timeout(300)
        ok("복귀 불공제 108,000", val(page, "#k-denied") == 108000)

        page.select_option("#in-carType", "compact")
        page.wait_for_timeout(250)
        ok("경차 전환 시 불공제 58,000", val(page, "#k-denied") == 58000, page.inner_text("#k-denied"))
        ok("경차 전환 시 과소신고 5,800", val(page, "#k-underpen") == 5800, page.inner_text("#k-underpen"))
        ok("경차 전환 진단 소형승용차 제거", "비영업용 소형승용차 유지비" not in page.inner_text("#finds"))
        ok("경차 전환 판정표 경차 사유", "경형자동차" in page.inner_text("#itemBody"))
        page.select_option("#in-carType", "passenger")
        page.wait_for_timeout(250)
        ok("승용차 복원 불공제 108,000", val(page, "#k-denied") == 108000)

        page.check("#in-fraud")
        page.wait_for_timeout(250)
        ok("부정행위 판정 고위험", page.inner_text("#vbadgeText").strip() == "부당공제 고위험", page.inner_text("#vbadgeText"))
        ok("부정행위 과소신고 43,200", val(page, "#k-underpen") == 43200, page.inner_text("#k-underpen"))
        ok("부정행위 과소신고 라벨 40%", "40%" in page.inner_text("#kl-under"), page.inner_text("#kl-under"))
        ok("부정행위 진단", "부정행위 신고 — 과소신고 가산세 40% 적용" in page.inner_text("#finds"))
        ok("부정행위 방어 가산세", val(page, "#k-penalty") == 1760 + 43200 + late_expected, page.inner_text("#k-penalty"))
        page.uncheck("#in-fraud")
        page.wait_for_timeout(250)
        ok("부정행위 해제 복원", page.inner_text("#vbadgeText").strip() == "불공제 적발")

        page.select_option("#in-vatType", "simple")
        page.wait_for_timeout(250)
        ok("간이 전환 판정 라벨", page.inner_text("#vbadgeText").strip() == "공제 상실", page.inner_text("#vbadgeText"))
        ok("간이 전환 KPI 라벨", "0.5%" in page.inner_text("#kl-credit"))
        page.select_option("#in-vatType", "general")
        page.wait_for_timeout(250)
        ok("일반 복원 판정", page.inner_text("#vbadgeText").strip() == "불공제 적발")

        page.uncheck("#in-filed")
        page.wait_for_timeout(250)
        ok("신고 전 전환 시 납부지연 0", val(page, "#k-late") == 0, page.inner_text("#k-late"))
        ok("신고 전 안내", "신고 전 점검 모드" in page.inner_text("#finds"))
        page.check("#in-filed")
        page.wait_for_timeout(250)
        ok("신고 완료 복원 납부지연", val(page, "#k-late") == late_expected)

        # 합계표 누락을 정상 프리셋에 켜 보기
        page.click("#presets .pill[data-preset=clinic-clean]")
        page.wait_for_timeout(250)
        page.select_option("#in-table", "missing")
        page.wait_for_timeout(250)
        ok("정상+합계표 누락 판정", page.inner_text("#vbadgeText").strip() == "불공제 적발", page.inner_text("#vbadgeText"))
        ok("정상+합계표 누락 불공제 350,000", val(page, "#k-denied") == 350000, page.inner_text("#k-denied"))
        ok("정상+합계표 누락 가산세 17,500", val(page, "#k-tablepen") == 17500, page.inner_text("#k-tablepen"))
        page.select_option("#in-table", "ok")
        page.wait_for_timeout(250)
        ok("합계표 복원 공제 정상", page.inner_text("#vbadgeText").strip() == "공제 정상")

        # 7. 매입 행 추가·자동 부가세·삭제
        page.click("#presets .pill[data-preset=it-freelance]")
        page.wait_for_timeout(250)
        page.click("#addPurchase")
        page.wait_for_timeout(250)
        ok("매입 추가 9행", page.eval_on_selector_all("#buyRows .buy-row", "e => e.length") == 9)
        last = "#buyRows .buy-row:last-child"
        page.fill(last + " [data-f=name]", "테스트 · 접대비 세금계산서")
        page.fill(last + " [data-f=supply]", "100000")
        page.wait_for_timeout(250)
        ok("공급가 입력 시 부가세 자동 10%", page.eval_on_selector(last + " [data-f=vat]", "e => e.value") == "10000",
           page.eval_on_selector(last + " [data-f=vat]", "e => e.value"))
        page.select_option(last + " [data-f=category]", "entertain")
        page.wait_for_timeout(250)
        ok("추가 행 판정 칩 불공제", "불공제 10,000원" in page.inner_text(last), page.inner_text(last + " .b-sum"))
        ok("추가 행 반영 불공제 118,000", val(page, "#k-denied") == 118000, page.inner_text("#k-denied"))
        ok("추가 행 판정표 9행", page.eval_on_selector_all("#itemBody tr", "e => e.length") == 9)
        page.fill(last + " [data-f=vat]", "9500")
        page.wait_for_timeout(250)
        ok("부가세 수동 수정 반영", val(page, "#k-denied") == 117500, page.inner_text("#k-denied"))
        page.click(last + " .bdel")
        page.wait_for_timeout(250)
        ok("삭제 후 8행 복원", page.eval_on_selector_all("#buyRows .buy-row", "e => e.length") == 8)
        ok("삭제 후 불공제 복원", val(page, "#k-denied") == 108000)

        # 8. CSV 붙여넣기 → 반영
        page.click("#csvBox summary")
        page.click("#btnCsvSample")
        page.wait_for_timeout(150)
        ok("예시 CSV 채움", "거래처·내용" in page.eval_on_selector("#csvText", "e => e.value"))
        page.click("#btnCsvApply")
        page.wait_for_timeout(300)
        ok("CSV 반영 5행", page.eval_on_selector_all("#buyRows .buy-row", "e => e.length") == 5,
           page.eval_on_selector_all("#buyRows .buy-row", "e => e.length"))
        ok("CSV 반영 공제 100,000", val(page, "#k-credit") == 100000, page.inner_text("#k-credit"))
        ok("CSV 반영 불공제 58,000", val(page, "#k-denied") == 58000, page.inner_text("#k-denied"))
        ok("CSV 반영 증빙불비 1,760", val(page, "#k-evpen") == 1760, page.inner_text("#k-evpen"))
        ok("CSV 반영 프리셋 해제", page.eval_on_selector_all("#presets .pill.on", "e => e.length") == 0)
        ok("CSV 안내 문구", "CSV로 불러온 매입 내역" in page.inner_text("#presetNote"), page.inner_text("#presetNote"))
        csv_path = os.path.join(ROOT, "test-upload.csv")
        with open(csv_path, "w", encoding="utf-8") as fh:
            fh.write("거래처·내용,공급가액,부가세,증빙유형,지출구분,거래처유형\n")
            fh.write("○○문구점 복사용지,200000,20000,전자세금계산서,비품,일반과세자\n")
            fh.write("○○택시 법인카드,50000,,사업자신용카드,기타,\n")
        page.set_input_files("#fileCsv", csv_path)
        page.wait_for_timeout(400)
        ok("CSV 파일 업로드 2행", page.eval_on_selector_all("#buyRows .buy-row", "e => e.length") == 2)
        ok("CSV 파일 부가세 자동 5,000", page.eval_on_selector_all("#buyRows .buy-row [data-f=vat]", "els => els.map(e => e.value)") == ["20000", "5000"],
           page.eval_on_selector_all("#buyRows .buy-row [data-f=vat]", "els => els.map(e => e.value)"))
        ok("CSV 파일 반영 공제 25,000", val(page, "#k-credit") == 25000, page.inner_text("#k-credit"))
        os.remove(csv_path)

        # 9. CSV 내보내기
        page.click("#presets .pill[data-preset=cafe]")
        page.wait_for_timeout(250)
        with page.expect_download() as dl:
            page.click("#btnCsv")
        d = dl.value
        cpath = os.path.join(ROOT, "test-export.csv")
        d.save_as(cpath)
        raw = open(cpath, encoding="utf-8-sig").read()
        lines = [ln for ln in raw.splitlines() if ln.strip()]
        ok("CSV 파일명", d.suggested_filename.startswith("vat-refund-guard_") and d.suggested_filename.endswith(".csv"), d.suggested_filename)
        ok("CSV 헤더", lines[0].startswith("번호,거래처·내용") and "판정" in lines[0] and "불공제액" in lines[0], lines[0])
        ok("CSV 행 수 11", len(lines) == 11, len(lines))
        ok("CSV 면세농산물 포함", "면세농산물" in raw)
        ok("CSV 화물차 포함", "배달용 화물차" in raw)
        ok("CSV 사유 조문", "제39조 제1항 제6호" in raw)
        os.remove(cpath)

        # 10. 요약·체크리스트 복사
        page.click("#presets .pill[data-preset=it-freelance]")
        page.wait_for_timeout(250)
        page.click("#btnSummary")
        page.wait_for_timeout(350)
        clip = page.evaluate("navigator.clipboard.readText()")
        ok("요약 복사 내용", "VatRefund Guard" in clip and "불공제 적발" in clip and "108,000" in clip, clip[:60])
        ok("요약 참고용 고지", "참고용" in clip and "세무사" in clip)
        page.click("#btnCopyChecklist")
        page.wait_for_timeout(350)
        clip2 = page.evaluate("navigator.clipboard.readText()")
        ok("체크리스트 복사", clip2.startswith("[VatRefund Guard]") and "□" in clip2 and "최종 확인" in clip2, clip2[:70])

        # 11. JSON 저장 → 프리셋 바꾼 뒤 불러오기
        page.click("#presets .pill[data-preset=cafe]")
        page.wait_for_timeout(250)
        page.fill("#buyRows .buy-row:first-child [data-f=supply]", "1234000")
        page.wait_for_timeout(250)
        with page.expect_download() as dl2:
            page.click("#btnJson")
        dj = dl2.value
        jpath = os.path.join(ROOT, "test-download.json")
        dj.save_as(jpath)
        payload = json.load(open(jpath, encoding="utf-8"))
        ok("JSON 파일명", dj.suggested_filename.startswith("vat-refund-guard_"), dj.suggested_filename)
        ok("JSON 저장 내용", payload.get("app") == "vat-refund-guard" and payload["input"]["purchases"][0]["supply"] == 1234000,
           payload.get("app"))
        ok("JSON에 프리셋", payload.get("preset") == "cafe")
        page.click("#presets .pill[data-preset=clinic-clean]")
        page.wait_for_timeout(250)
        ok("불러오기 전 프리셋 바뀜", val(page, "#k-credit") == 405000, page.inner_text("#k-credit"))
        page.set_input_files("#fileJson", jpath)
        page.wait_for_timeout(450)
        ok("JSON 불러오기 금액 복원", page.eval_on_selector("#buyRows .buy-row:first-child [data-f=supply]", "e => e.value") == "1234000")
        ok("JSON 불러오기 후 계산", val(page, "#k-credit") == 403174, page.inner_text("#k-credit"))
        ok("JSON 불러오기 안내", "불러온 조건" in page.inner_text("#presetNote"), page.inner_text("#presetNote"))
        ok("JSON 불러오기 프리셋 표시", page.eval_on_selector("#presets .pill.on", "e => e.getAttribute('data-preset')") == "cafe")
        os.remove(jpath)

        # 12. 인쇄 스타일 + PDF 1장
        page.click("#presets .pill[data-preset=cafe]")
        page.wait_for_timeout(300)
        page.emulate_media(media="print")
        page.wait_for_timeout(250)
        ok("인쇄에서 입력 숨김", page.eval_on_selector(".inputs-panel", "e => getComputedStyle(e).display") == "none")
        ok("인쇄 제목 보임", page.eval_on_selector(".print-head", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 내보내기 숨김", page.eval_on_selector("#btnSummary", "e => getComputedStyle(e.closest('.panel')).display") == "none")
        ok("인쇄에서 CTA 숨김", page.eval_on_selector(".cta-bar", "e => getComputedStyle(e).display") == "none")
        ok("인쇄 판정 보임", page.eval_on_selector("#verdict", "e => getComputedStyle(e).display") != "none")
        ok("인쇄 법적 고지", page.eval_on_selector(".print-legal", "e => getComputedStyle(e).display") != "none")
        ok("인쇄 머리 판정", "불공제 적발" in page.inner_text("#p-verdict"))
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

        # 13. 모바일 390px
        mob = ctx.new_page()
        mob.set_viewport_size({"width": 390, "height": 844})
        merr = []
        mob.on("console", lambda m: merr.append(m.text) if m.type == "error" else None)
        mob.on("pageerror", lambda e: merr.append(str(e)))
        mob.goto(BASE + "/", wait_until="load")
        mob.wait_for_selector("#vbadgeText")
        mob.wait_for_timeout(300)
        ok("모바일 판정 표시", mob.inner_text("#vbadgeText").strip() == "불공제 적발", mob.inner_text("#vbadgeText"))
        ok("모바일 가로 스크롤 없음",
           mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        ok("모바일 판정표 행", mob.eval_on_selector_all("#itemBody tr", "e => e.length") == 8)
        ok("모바일 매입 행", mob.eval_on_selector_all("#buyRows .buy-row", "e => e.length") == 8)
        ok("모바일 CTA 바 보임", mob.eval_on_selector(".cta-bar", "e => e.getBoundingClientRect().height") > 40,
           mob.eval_on_selector(".cta-bar", "e => e.getBoundingClientRect().height"))
        ok("모바일 CTA 링크 2개", mob.eval_on_selector_all(".cta-bar a", "e => e.length") == 2)
        ok("본문이 CTA에 가리지 않음",
           mob.evaluate("""() => { const b=document.body; const bar=document.querySelector('.cta-bar');
              const pb=parseFloat(getComputedStyle(b).paddingBottom); return pb >= bar.getBoundingClientRect().height - 2; }"""))
        small = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('.btn, .pill, input[type=text], input[type=number], input[type=date], select, .bdel, .buy-add, .chk, .cta-bar a, .csv-box summary')];
          return els.filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
                    .map(e => ({t: e.tagName + ':' + (e.id || e.className), h: Math.round(e.getBoundingClientRect().height)}))
                    .filter(x => x.h < 44);
        }""")
        ok("모바일 터치 영역 44px 이상", len(small) == 0, small[:5])
        fs = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('#buyRows input:not([type=checkbox]), #buyRows select, #in-vatType, #in-industry, #in-carType, #in-period, #in-table, #csvText')];
          return els.map(e => parseFloat(getComputedStyle(e).fontSize)).sort((a,b)=>a-b)[0];
        }""")
        ok("모바일 입력 글자 16px 이상", fs >= 16, fs)
        ok("모바일 표 내부 스크롤", mob.eval_on_selector(".tbl-wrap", "e => getComputedStyle(e).overflowX") == "auto")
        mob.click("#presets .pill[data-preset=cafe]")
        mob.wait_for_timeout(350)
        ok("모바일 프리셋 전환", val(mob, "#k-credit") == 425137, mob.inner_text("#k-credit"))
        ok("모바일 전환 후 가로 스크롤 없음",
           mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        ok("모바일 CSV 박스 열기",
           (mob.click("#csvBox summary"), mob.wait_for_timeout(150), mob.eval_on_selector("#csvText", "e => e.getBoundingClientRect().height") > 40))
        mob.screenshot(path=os.path.join(SHOT, "08-mobile.png"), full_page=True)
        ok("모바일 콘솔 에러 0", len(merr) == 0, merr[:2])

        ok("page __errors 0", page.evaluate("window.__errors.length") == 0, page.evaluate("window.__errors"))
        ok("데스크톱 콘솔 에러 0", len(errors) == 0, errors[:3])
        browser.close()
finally:
    if srv:
        srv.terminate()

print("\nE2E %d/%d 통과" % (len([c for c in checks if c["pass"]]), len(checks)))
