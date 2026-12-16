"""WeddingGuard KR 실제 브라우저 E2E — Playwright(Chromium)
로컬 http 서버에서 페이지를 열고 콘솔 에러 0, 초기 계산·KPI·프리셋 4종·증가/감소 입력 반응·
위약금 구간·계약금 환불불가·개시 후·명시 토글·저장/불러오기·요약 복사·CSV 다운로드·
인쇄 PDF(1장)·390px 모바일 반응형을 검증한다
사용: LD_LIBRARY_PATH=/workspace/.tmp-libs/root/usr/lib/x86_64-linux-gnu python3 test/e2e.py
      WEDDING_BASE=https://... python3 test/e2e.py   (라이브 주소 대상, 로컬 서버 기동 생략)
"""
import os, sys, time, subprocess, urllib.request
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("WEDDING_E2E_PORT", "8894"))
BASE = os.environ.get("WEDDING_BASE", "http://127.0.0.1:%d" % PORT)
SHOT = os.environ.get("WEDDING_SHOT_DIR", os.path.join(ROOT, "screenshots"))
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
if not os.environ.get("WEDDING_BASE"):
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

        # 1. 초기 상태 — 강남 플래너 동행 스프레드
        ok("초기 판정 적정", page.inner_text("#vbadgeText").strip() == "적정", page.inner_text("#vbadgeText"))
        ok("초기 제목", "계약서대로" in page.inner_text("#vtitle"), page.inner_text("#vtitle"))
        ok("초기 표기 계약가", val(page, "#k-price") == 4200000, page.inner_text("#k-price"))
        ok("초기 숨은 추가금", val(page, "#k-fee") == 500000, page.inner_text("#k-fee"))
        ok("초기 실제 총액", val(page, "#k-total") == 4700000, page.inner_text("#k-total"))
        ok("초기 추가금 비중", page.inner_text("#k-ratio").strip() == "10.6", page.inner_text("#k-ratio"))
        ok("초기 계약금 비율", page.inner_text("#k-deposit").strip() == "10.0", page.inner_text("#k-deposit"))
        ok("초기 위약금 초과 0", val(page, "#k-excess") == 0, page.inner_text("#k-excess"))
        ok("초기 취소 정산 0", val(page, "#k-refund") == 0, page.inner_text("#k-refund"))
        ok("초기 리스크 9", val(page, "#k-risk") == 9, page.inner_text("#k-risk"))
        ok("초기 배수 표시", "1.12" in page.inner_text("#k-total-s"), page.inner_text("#k-total-s"))
        ok("추가금 합계 표시", val(page, "#feeSum") == 500000, page.inner_text("#feeSum"))
        ok("프리셋 4종", page.eval_on_selector_all("#presets .pill", "e => e.length") == 4)
        ok("추가금 항목 6개", page.eval_on_selector_all(".feerow", "e => e.length") == 6)
        ok("현재 프리셋 표시", page.eval_on_selector("#presets .pill.on", "e => e.textContent").startswith("강남"))
        ok("히어로 총액", "470" in page.inner_text("#h-total"), page.inner_text("#h-total"))
        ok("매출 구성 계약가 비중", page.inner_text("#mixB").strip() == "89%", page.inner_text("#mixB"))
        ok("매출 구성 명시 비중", page.inner_text("#mixL").strip() == "11%", page.inner_text("#mixL"))
        ok("매출 구성 미기재 0", page.inner_text("#mixH").strip() == "0%", page.inner_text("#mixH"))
        ok("추가금 명세 8행", page.eval_on_selector_all("#ledgerBody tr", "e => e.length") == 8,
           page.eval_on_selector_all("#ledgerBody tr", "e => e.length"))
        ok("명세에 추가금 합계", "추가금 합계" in page.inner_text("#ledgerBody"))
        ok("명세에 실제 총액", "실제 예상 총액" in page.inner_text("#ledgerBody"))
        ok("명세에 계약서 적힘", "적힘" in page.inner_text("#ledgerBody"))
        ok("위약금 표 3행", page.eval_on_selector_all("#penBody tr", "e => e.length") == 3,
           page.eval_on_selector_all("#penBody tr", "e => e.length"))
        ok("위약금 표에 업체 약관", "업체 약관 표" in page.inner_text("#penBody"))
        ok("위약금 표에 분쟁해결기준", "소비자분쟁해결기준" in page.inner_text("#penBody"))
        ok("위약금 표에 표준계약서", "표준계약서 제10조" in page.inner_text("#penBody"))
        ok("위약금 동일 표시", "같음" in page.inner_text("#penBody"))
        ok("구간 4개", page.eval_on_selector_all("#tierList li", "e => e.length") == 4)
        ok("현재 구간 표시", "지금" in page.inner_text("#tierList"), page.inner_text("#tierList")[:60])
        ok("현재 구간은 D-90", page.eval_on_selector("#tierList li.cur", "e => e.textContent").find("D-90") == 0,
           page.eval_on_selector("#tierList li.cur", "e => e.textContent")[:20])
        ok("취소 정산 두 줄", "업체 표대로 취소하면" in page.inner_text("#cashVendor"))
        ok("기준 정산 두 줄", "공정위 기준대로면" in page.inner_text("#cashStd"))
        ok("조건 비교 2행", page.eval_on_selector_all("#scenBody tr", "e => e.length") == 2,
           page.eval_on_selector_all("#scenBody tr", "e => e.length"))
        ok("조건 비교에 표준약관", "표준약관대로" in page.inner_text("#scenBody"))
        ok("진단 10항목", page.eval_on_selector_all("#finds li", "e => e.length") == 10,
           page.eval_on_selector_all("#finds li", "e => e.length"))
        ok("진단에 추가금 비중", "추가금 비중" in page.inner_text("#finds"))
        ok("진단에 청약철회", "청약철회" in page.inner_text("#finds"))
        ok("요구 문구 1건", page.eval_on_selector_all("#askList li", "e => e.length") == 1,
           page.eval_on_selector_all("#askList li", "e => e.length"))
        ok("요구 문구에 양도", "양도" in page.inner_text("#askList"))
        page.screenshot(path=os.path.join(SHOT, "01-desktop.png"), full_page=True)

        # 2. 프리셋 — 박람회 저가 패키지(주의, 청약철회 기간 안)
        page.click("#presets .pill[data-preset=expo]")
        page.wait_for_timeout(250)
        ok("박람회 판정 주의", page.inner_text("#vbadgeText").strip() == "주의", page.inner_text("#vbadgeText"))
        ok("박람회 실제 총액", val(page, "#k-total") == 4150000, page.inner_text("#k-total"))
        ok("박람회 추가금", val(page, "#k-fee") == 2250000, page.inner_text("#k-fee"))
        ok("박람회 추가금 비중", page.inner_text("#k-ratio").strip() == "54.2", page.inner_text("#k-ratio"))
        ok("박람회 위약금 초과", val(page, "#k-excess") == 570000, page.inner_text("#k-excess"))
        ok("박람회 리스크 59", val(page, "#k-risk") == 59, page.inner_text("#k-risk"))
        ok("박람회 업체 표 정산", "추가 납부 270,000원" in page.inner_text("#cashV"), page.inner_text("#cashV"))
        ok("박람회 기준 정산", "돌려받음 300,000원" in page.inner_text("#cashS"), page.inner_text("#cashS"))
        ok("박람회 철회 14일 안내", "14일" in page.inner_text("#finds"), page.inner_text("#finds")[:120])
        ok("박람회 미기재 표시", "미기재" in page.inner_text("#ledgerBody"))
        ok("박람회 위약금 표 4행", page.eval_on_selector_all("#penBody tr", "e => e.length") == 4,
           page.eval_on_selector_all("#penBody tr", "e => e.length"))
        ok("박람회 철회 0원 행", "청약철회 (적용)" in page.inner_text("#penBody"))
        ok("박람회 요구 문구 6건", page.eval_on_selector_all("#askList li", "e => e.length") == 6,
           page.eval_on_selector_all("#askList li", "e => e.length"))
        ok("박람회 조건 비교 4행", page.eval_on_selector_all("#scenBody tr", "e => e.length") == 4,
           page.eval_on_selector_all("#scenBody tr", "e => e.length"))
        ok("박람회 미기재 제외 절감", "−2,250,000" in page.inner_text("#scenBody"), page.inner_text("#scenBody")[:160])
        page.screenshot(path=os.path.join(SHOT, "02-expo-warn.png"), full_page=True)

        # 3. 프리셋 — 하이엔드 드레스샵(위험)
        page.click("#presets .pill[data-preset=high-end]")
        page.wait_for_timeout(250)
        ok("하이엔드 판정 위험", page.inner_text("#vbadgeText").strip() == "위험", page.inner_text("#vbadgeText"))
        ok("하이엔드 실제 총액", val(page, "#k-total") == 11250000, page.inner_text("#k-total"))
        ok("하이엔드 계약금 비율", page.inner_text("#k-deposit").strip() == "32.3", page.inner_text("#k-deposit"))
        ok("하이엔드 위약금 초과", val(page, "#k-excess") == 5580000, page.inner_text("#k-excess"))
        ok("하이엔드 리스크 90", val(page, "#k-risk") == 90, page.inner_text("#k-risk"))
        ok("하이엔드 정산 추가 납부", "추가 납부 4,200,000원" in page.inner_text("#cashV"), page.inner_text("#cashV"))
        ok("하이엔드 기준 환급", "돌려받음 1,380,000원" in page.inner_text("#cashS"), page.inner_text("#cashS"))
        ok("하이엔드 진단 11항목", page.eval_on_selector_all("#finds li", "e => e.length") == 11,
           page.eval_on_selector_all("#finds li", "e => e.length"))
        ok("하이엔드 예식업 기준 행", "예식업 기준" in page.inner_text("#penBody"))
        ok("하이엔드 예식업 진단", "예식업 기준" in page.inner_text("#finds"))
        ok("하이엔드 요구 문구 9건", page.eval_on_selector_all("#askList li", "e => e.length") == 9,
           page.eval_on_selector_all("#askList li", "e => e.length"))
        ok("하이엔드 조건 비교 5행", page.eval_on_selector_all("#scenBody tr", "e => e.length") == 5,
           page.eval_on_selector_all("#scenBody tr", "e => e.length"))
        ok("하이엔드 표준약관 적정", "적정" in page.inner_text("#scenBody"))
        ok("환불불가 진단", "불공정" in page.inner_text("#finds"))
        page.screenshot(path=os.path.join(SHOT, "03-highrisk-bad.png"), full_page=True)

        # 4. 입력 수정 반응 — D-day를 바꾸면 위약금 구간이 바뀐다
        page.fill("#in-dday", "45")
        page.wait_for_timeout(250)
        ok("D-45 구간 이동", "지금" in page.eval_on_selector("#tierList li.cur", "e => e.textContent"),
           page.eval_on_selector("#tierList li.cur", "e => e.textContent"))
        ok("D-45는 D-60 구간", "D-60" in page.eval_on_selector("#tierList li.cur", "e => e.textContent"),
           page.eval_on_selector("#tierList li.cur", "e => e.textContent"))
        ok("D-45 진단 문구", "D-45" in page.inner_text("#finds"))
        page.fill("#in-dday", "100")
        page.wait_for_timeout(200)

        # 5. 개시 후 + 제공 금액 — 기준 위약금이 커진다
        page.select_option("#in-started", "after")
        page.fill("#in-provided", "1800000")
        page.wait_for_timeout(250)
        ok("개시 후 기준 위약금", val(page, "#k-excess") == 3960000, page.inner_text("#k-excess"))
        ok("개시 후 문구", "개시 후" in page.inner_text("#penBody"), page.inner_text("#penBody")[:200])
        page.select_option("#in-started", "before")
        page.fill("#in-provided", "0")
        page.wait_for_timeout(200)
        ok("개시 전 복귀", val(page, "#k-excess") == 5580000, page.inner_text("#k-excess"))

        # 6. 계약금 환불 불가 — 업체 위약금이 계약금까지 올라간다
        page.click("#presets .pill[data-preset=gangnam]")
        page.wait_for_timeout(200)
        page.fill("#in-r90", "0")
        page.fill("#in-deposit", "900000")
        page.wait_for_timeout(250)
        ok("비율 0이면 업체 위약금 0", val(page, "#k-excess") == 0, page.inner_text("#k-excess"))
        ok("계약금 21.4% 표시", page.inner_text("#k-deposit").strip() == "21.4", page.inner_text("#k-deposit"))
        page.check("#chk-ban")
        page.wait_for_timeout(250)
        ok("환불불가면 계약금이 위약금", val(page, "#k-excess") == 480000, page.inner_text("#k-excess"))
        ok("환불불가 진단 표시", "환불 불가 조항" in page.inner_text("#finds"))
        ok("환불불가 요구 문구", "환불 불가 조항을 지우" in page.inner_text("#askList"))
        page.uncheck("#chk-ban")
        page.fill("#in-deposit", "420000")
        page.fill("#in-r90", "10")
        page.wait_for_timeout(200)

        # 7. 추가금 항목 입력 + 명시 토글
        page.uncheck("#chk-fee-upgrade")
        page.fill("#in-fee-upgrade", "2800000")
        page.wait_for_timeout(300)
        ok("추가금 입력 반영", val(page, "#k-total") == 7500000, page.inner_text("#k-total"))
        ok("추가금 합계 갱신", val(page, "#feeSum") == 3300000, page.inner_text("#feeSum"))
        ok("미기재 표시", "2,800,000 미기재" in page.inner_text("#ledgerBody"), page.inner_text("#ledgerBody")[-160:])
        ok("미기재 비중 막대", val(page, "#mixH") > 0, page.inner_text("#mixH"))
        page.check("#chk-fee-upgrade")
        page.wait_for_timeout(250)
        ok("명시로 바꾸면 미기재 0", "전부 기재" in page.inner_text("#ledgerBody"))
        ok("명시로 바꾸면 막대 0", page.inner_text("#mixH").strip() == "0%", page.inner_text("#mixH"))
        ok("미기재 진단 사라짐", "계약서에 없는 목" not in page.inner_text("#finds"))
        page.fill("#in-fee-upgrade", "0")
        page.wait_for_timeout(200)

        # 8. 박람회 아님/맞음 — 청약철회 기간이 7일에서 14일로
        page.fill("#in-elapsed", "10")
        page.wait_for_timeout(200)
        ok("7일 지나면 철회 종료", "청약철회 기간 7일이" in page.inner_text("#finds"), page.inner_text("#finds")[:120])
        page.check("#chk-offsite")
        page.wait_for_timeout(250)
        ok("박람회면 14일 기준", "14일 안이면" in page.inner_text("#finds"), page.inner_text("#finds")[:120])
        ok("박람회면 철회 0원 행", "청약철회 (적용)" in page.inner_text("#penBody"))
        page.uncheck("#chk-offsite")
        page.fill("#in-elapsed", "40")
        page.wait_for_timeout(200)

        # 9. 요약 복사
        page.click("#btnCopy")
        page.wait_for_timeout(350)
        clip = page.evaluate("navigator.clipboard.readText()")
        ok("요약 제목", "[WeddingGuard KR]" in clip, clip[:60])
        ok("요약 판정", "판정:" in clip, clip[:120])
        ok("요약 추가금", "숨은 추가금" in clip, clip[:220])
        ok("요약 위약금", "위약금: 업체 표" in clip, clip[:400])
        ok("요약 요구 문구", "요구할 문구" in clip, clip[-160:])

        # 10. 저장·불러오기
        page.fill("#in-price", "3300000")
        page.wait_for_timeout(200)
        page.click("#btnSave")
        page.wait_for_timeout(300)
        ok("저장 토스트", "저장" in page.inner_text("#toast"), page.inner_text("#toast"))
        stored = page.evaluate("localStorage.getItem('weddingguard.v1')")
        ok("localStorage 저장", stored is not None and "3300000" in stored)
        page.click("#presets .pill[data-preset=direct]")
        page.wait_for_timeout(250)
        ok("불러오기 전 조건 변경", val(page, "#k-price") == 2400000, page.inner_text("#k-price"))
        page.click("#btnLoad")
        page.wait_for_timeout(350)
        ok("불러오기 계약가 복원", page.input_value("#in-price") == "3300000", page.input_value("#in-price"))
        ok("불러오기 토스트", "불러왔" in page.inner_text("#toast"), page.inner_text("#toast"))

        # 11. CSV 다운로드
        with page.expect_download() as dl:
            page.click("#btnCsv")
        d = dl.value
        path = os.path.abspath(os.path.join(SHOT, "..", "test-download.csv"))
        d.save_as(path)
        body = open(path, encoding="utf-8-sig").read()
        ok("CSV 파일명", d.suggested_filename.startswith("wedding-guard-kr_"), d.suggested_filename)
        ok("CSV 계약 조건", "표기 계약가" in body and "계약금 비율" in body)
        ok("CSV 추가금 항목", "추가금 항목" in body and "계약서 명시" in body)
        ok("CSV 위약금 기준", "위약금 기준" in body and "소비자분쟁해결기준" in body)
        ok("CSV 구간", "D-90 이상" in body)
        ok("CSV 리스크", "리스크 점수" in body)
        ok("CSV 요구 문구", "요구 문구" in body)
        os.remove(path)

        # 12. 인쇄 스타일 + PDF 1장 (가장 긴 조건으로)
        page.click("#presets .pill[data-preset=high-end]")
        page.wait_for_timeout(250)
        page.emulate_media(media="print")
        page.set_viewport_size({"width": 794, "height": 1123})
        page.wait_for_timeout(300)
        ok("인쇄에서 입력 숨김", page.eval_on_selector(".inputs-panel", "e => getComputedStyle(e).display") == "none")
        ok("인쇄 제목 보임", page.eval_on_selector(".print-head", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 조건비교 숨김",
           page.eval_on_selector("#scenBody", "e => e.closest('.panel').getBoundingClientRect().height") <= 0)
        ok("인쇄에서 구성막대 숨김", page.eval_on_selector(".mix", "e => getComputedStyle(e).display") == "none")
        ok("인쇄에서 추가금 명세 보임",
           page.eval_on_selector("#ledgerBody", "e => e.closest('.panel').getBoundingClientRect().height") > 0)
        ok("인쇄에서 요구 문구 보임",
           page.eval_on_selector("#askList", "e => e.closest('.panel').getBoundingClientRect().height") > 0)
        ok("인쇄에서 적정 항목 숨김",
           page.eval_on_selector_all("#finds li.p-ok", "e => e.filter(x => getComputedStyle(x).display !== 'none').length") == 0)
        ok("인쇄 문제 항목 보임",
           page.eval_on_selector_all("#finds li.bad", "e => e.filter(x => getComputedStyle(x).display !== 'none').length") >= 1)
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
        page.set_viewport_size({"width": 1920, "height": 1300})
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
        ok("모바일 판정 표시", mob.inner_text("#vbadgeText").strip() == "적정")
        ok("모바일 가로 스크롤 없음",
           mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        ok("모바일 KPI 2열", mob.eval_on_selector(".kpis", "e => getComputedStyle(e).gridTemplateColumns.split(' ').length") == 2,
           mob.eval_on_selector(".kpis", "e => getComputedStyle(e).gridTemplateColumns"))
        ok("모바일 입력 라벨 보임", mob.eval_on_selector(".field>span", "e => getComputedStyle(e).display") == "block")
        ok("모바일 추가금 6행", mob.eval_on_selector_all(".feerow", "e => e.length") == 6)
        small = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('.btn, .pill, input, select, .switch, .mark')];
          return els.filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
                    .map(e => ({t: e.tagName + ':' + (e.id || e.className), h: Math.round(e.getBoundingClientRect().height)}))
                    .filter(x => x.h < 44);
        }""")
        ok("모바일 터치 영역 44px 이상", len(small) == 0, small[:5])
        fs = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('#in-price, #in-deposit, #in-dday, #in-started, #in-fee-upgrade')];
          return els.map(e => parseFloat(getComputedStyle(e).fontSize)).sort((a,b)=>a-b)[0];
        }""")
        ok("모바일 입력 글자 16px 이상", fs >= 16, fs)
        ok("모바일 표 내부 스크롤", mob.eval_on_selector(".tbl-wrap", "e => getComputedStyle(e).overflowX") == "auto")
        mob.click("#presets .pill[data-preset=high-end]")
        mob.wait_for_timeout(300)
        ok("모바일 프리셋 전환", mob.inner_text("#vbadgeText").strip() == "위험", mob.inner_text("#vbadgeText"))
        ok("모바일 위험 상태 가로 스크롤 없음",
           mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        ok("모바일 요구 문구 표시", mob.eval_on_selector_all("#askList li", "e => e.length") == 9)
        mob.screenshot(path=os.path.join(SHOT, "06-mobile.png"), full_page=True)
        ok("모바일 콘솔 에러 0", len(merr) == 0, merr[:2])

        ok("데스크톱 콘솔 에러 0", len(errors) == 0, errors[:3])
        browser.close()
finally:
    if srv:
        srv.terminate()

print("\nE2E %d/%d 통과" % (len([c for c in checks if c["pass"]]), len(checks)))
