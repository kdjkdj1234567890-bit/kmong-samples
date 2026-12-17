"""GymRefund Guard 실제 브라우저 E2E — Playwright(Chromium)
로컬 http 서버에서 페이지를 열고 콘솔 에러 0, 초기 판정·KPI·프리셋 5종 전환·계약 유형 전환·
사은품 편집·정가 차감 토글·환불 거부·양도 수수료·문구 복사·JSON 저장/불러오기·인쇄 PDF(1장)·
390px 모바일 반응형을 검증한다
사용: python3 test/e2e.py
      GYM_BASE=https://... python3 test/e2e.py   (라이브 주소 대상, 로컬 서버 기동 생략)
"""
import os, sys, time, json, subprocess, urllib.request
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("GYM_E2E_PORT", "8895"))
BASE = os.environ.get("GYM_BASE", "http://127.0.0.1:%d" % PORT)
SHOT = os.environ.get("GYM_SHOT_DIR", os.path.join(ROOT, "screenshots"))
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
if not os.environ.get("GYM_BASE"):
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

        # 1. 초기 상태 — PT 30회 정가 차감
        ok("초기 판정 과다 공제", page.inner_text("#vbadgeText").strip() == "과다 공제 의심",
           page.inner_text("#vbadgeText"))
        ok("초기 법정 환불액", val(page, "#k-legal") == 1760000, page.inner_text("#k-legal"))
        ok("초기 센터 제시", val(page, "#k-claimed") == 1140000, page.inner_text("#k-claimed"))
        ok("초기 더 받을 금액", val(page, "#k-diff") == 620000, page.inner_text("#k-diff"))
        ok("초기 위약금 상한", val(page, "#k-cap") == 240000, page.inner_text("#k-cap"))
        ok("초기 실이용 대금", val(page, "#k-used") == 400000, page.inner_text("#k-used"))
        ok("초기 사은품 공제", val(page, "#k-goods") == 0, page.inner_text("#k-goods"))
        ok("초기 지연배상금 계산됨", val(page, "#k-delay") > 0, page.inner_text("#k-delay"))
        ok("초기 청구 가능액", val(page, "#k-claim") > 620000, page.inner_text("#k-claim"))
        ok("프리셋 5종", page.eval_on_selector_all("#presets .pill", "e => e.length") == 5)
        ok("현재 프리셋 표시", page.eval_on_selector("#presets .pill.on", "e => e.textContent").startswith("PT 30회"))
        ok("대조표 7행", page.eval_on_selector_all("#rowBody tr", "e => e.length") == 7,
           page.eval_on_selector_all("#rowBody tr", "e => e.length"))
        ok("대조표 정당 환불", "1,760,000" in page.inner_text("#rowBody"))
        ok("대조표 정가 차액", "350,000" in page.inner_text("#rowBody"))
        ok("합계 검증 일치", "일치" in page.inner_text("#sumCheck"), page.inner_text("#sumCheck"))
        ok("적발 표 3행 이상", page.eval_on_selector_all("#violBody tr", "e => e.length") >= 3,
           page.eval_on_selector_all("#violBody tr", "e => e.length"))
        ok("적발에 정가 차감", "정가" in page.inner_text("#violBody"))
        ok("적발에 위약금 초과", "위약금이" in page.inner_text("#violBody"))
        ok("적발에 카드수수료 없음", "카드수수료" not in page.inner_text("#violBody"))
        ok("진단에 법 조문", "방문판매법" in page.inner_text("#finds"))
        ok("진단에 소비자분쟁해결기준", "소비자분쟁해결기준" in page.inner_text("#finds"))
        ok("사은품 표 1행", page.eval_on_selector_all("#goodsBody tr", "e => e.length") == 1)
        ok("사은품 미기재 처리", "공제 불가" in page.inner_text("#goodsBody"))
        ok("요청문 생성", "1,760,000" in page.inner_text("#reqText"))
        ok("내용증명 생성", "내용증명" in page.inner_text("#noticeText"))
        ok("소비자원 요약 생성", "피해구제" in page.inner_text("#reportText"))
        ok("양도 패널 숨김", page.eval_on_selector(".only-transfer", "e => getComputedStyle(e).display") == "none")
        ok("hero 법정 환불", "1,760,000" in page.inner_text("#h-legal"))
        page.screenshot(path=os.path.join(SHOT, "01-desktop.png"), full_page=True)

        # 2. 프리셋 — 12개월 헬스권 환불 거부
        page.click("#presets .pill[data-preset=gym-refuse]")
        page.wait_for_timeout(250)
        ok("헬스권 판정 거부", page.inner_text("#vbadgeText").strip() == "환불 거부·즉시 대응",
           page.inner_text("#vbadgeText"))
        ok("헬스권 센터 제시 0", val(page, "#k-claimed") == 0, page.inner_text("#k-claimed"))
        ok("헬스권 법정 환불", val(page, "#k-legal") == 288021, page.inner_text("#k-legal"))
        ok("헬스권 대조표 거부 금액", "지급 거부 금액" in page.inner_text("#rowBody"))
        ok("헬스권 진단 거부", "환불을 거부" in page.inner_text("#finds"))
        ok("헬스권 요청문에 조문", "방문판매법 제31조" in page.inner_text("#reqText"))
        ok("헬스권 실이용 표시", "61일 / 365일" in page.inner_text("#k-used-s"), page.inner_text("#k-used-s"))
        page.screenshot(path=os.path.join(SHOT, "02-refuse.png"), full_page=True)

        # 3. 프리셋 — 복합(회원권 + PT)
        page.click("#presets .pill[data-preset=composite]")
        page.wait_for_timeout(300)
        ok("복합 판정 과다 공제", page.inner_text("#vbadgeText").strip() == "과다 공제 의심")
        ok("복합 총액 표시", "1,620,000" in page.inner_text("#k-legal-s"), page.inner_text("#k-legal-s"))
        ok("복합 법정 환불", val(page, "#k-legal") == 867180, page.inner_text("#k-legal"))
        ok("복합 실이용 복합 표기", "회원권" in page.inner_text("#k-used-s"))
        ok("복합 사은품 3행", page.eval_on_selector_all("#goodsBody tr", "e => e.length") == 3)
        ok("복합 사은품 공제 40,000", val(page, "#k-goods") == 40000, page.inner_text("#k-goods"))
        ok("복합 적발 카드수수료", "카드수수료" in page.inner_text("#violBody"))
        ok("복합 적발 휴회", "휴회" in page.inner_text("#violBody"))
        ok("복합 휴회 산입 차액", "27,540" in page.inner_text("#violBody"), page.inner_text("#violBody"))
        ok("복합 이용일수 표시", "휴회 12일" in page.inner_text("#usedCalc"), page.inner_text("#usedCalc"))
        ok("복합 합계 일치", "일치" in page.inner_text("#sumCheck"))
        page.screenshot(path=os.path.join(SHOT, "03-composite.png"), full_page=True)

        # 4. 프리셋 — 양도만 제안
        page.click("#presets .pill[data-preset=transfer]")
        page.wait_for_timeout(300)
        ok("양도 판정 긴급", page.inner_text("#vbadgeText").strip() == "환불 거부·즉시 대응")
        ok("양도 패널 보임", page.eval_on_selector(".only-transfer", "e => getComputedStyle(e).display") != "none")
        ok("양도 수수료 21만", "210,000" in page.inner_text("#transferBody"), page.inner_text("#transferBody"))
        ok("양도 초과 20만", "200,000" in page.inner_text("#transferBody"))
        ok("양도 적발", "양도 수수료가 실비를 넘습니다" in page.inner_text("#finds"))
        ok("양도 요청문", "실비" in page.inner_text("#reqText"))
        page.screenshot(path=os.path.join(SHOT, "04-transfer.png"), full_page=True)

        # 5. 프리셋 — 기준대로 정산
        page.click("#presets .pill[data-preset=fair]")
        page.wait_for_timeout(300)
        ok("적정 판정", page.inner_text("#vbadgeText").strip() == "기준 정산", page.inner_text("#vbadgeText"))
        ok("적정 차액 0", val(page, "#k-diff") == 0, page.inner_text("#k-diff"))
        ok("적정 청구액 0", val(page, "#k-claim") == 0, page.inner_text("#k-claim"))
        ok("적정 적발 없음", "적발된 항목이 없습니다" in page.inner_text("#violBody"))
        ok("적정 진단 모두 기준 안", page.eval_on_selector_all("#finds li.ok", "e => e.length") ==
           page.eval_on_selector_all("#finds li", "e => e.length"))
        ok("적정 양도 패널 숨김", page.eval_on_selector(".only-transfer", "e => getComputedStyle(e).display") == "none")
        page.screenshot(path=os.path.join(SHOT, "05-fair.png"), full_page=True)

        # 6. 정가 차감 토글 → 공제 항목이 '근거 없는 공제'로 옮겨감
        page.click("#presets .pill[data-preset=pt-price]")
        page.wait_for_timeout(250)
        base_diff = val(page, "#k-diff")
        ok("정가 차감 항목 350,000", "350,000" in page.inner_text("#violBody"))
        page.uncheck("#in-pricebasis")
        page.wait_for_timeout(250)
        ok("정가 차감 해제 시 제시액은 그대로", val(page, "#k-diff") == base_diff, page.inner_text("#k-diff"))
        ok("정가 차감 해제 시 근거 없는 공제로 이동", "정가" not in page.inner_text("#violBody") and "산정 근거" in page.inner_text("#violBody"))
        ok("정가 차감 해제 시 합계 유지", "일치" in page.inner_text("#sumCheck"))
        page.check("#in-pricebasis")
        page.wait_for_timeout(250)
        ok("정가 차감 복원", "정가" in page.inner_text("#violBody") and val(page, "#k-diff") == base_diff)

        # 7. 위약금 비율 변경 → 초과액 반영
        page.fill("#in-pct", "30")
        page.wait_for_timeout(250)
        ok("위약금 30% 초과액", "480,000" in page.inner_text("#violBody"), page.inner_text("#violBody"))
        page.fill("#in-pct", "10")
        page.wait_for_timeout(250)
        ok("위약금 10%면 초과 없음", "위약금이" not in page.inner_text("#violBody"), page.inner_text("#violBody"))
        page.fill("#in-pct", "20")
        page.wait_for_timeout(250)
        ok("위약금 20% 복원", "240,000" in page.inner_text("#violBody"))

        # 8. 사은품 추가·삭제
        page.click("#addGoods")
        page.wait_for_timeout(200)
        ok("사은품 추가 2행", page.eval_on_selector_all("#goodsRows .goods-row", "e => e.length") == 2)
        ok("사은품 미기재 합계 0", val(page, "#goodsSum") == 0, page.inner_text("#goodsSum"))
        page.fill("#goodsRows .goods-row:last-child [data-f=label]", "수건")
        page.fill("#goodsRows .goods-row:last-child [data-f=amount]", "20000")
        page.select_option("#goodsRows .goods-row:last-child [data-f=used]", "1")
        page.check("#goodsRows .goods-row:last-child [data-f=listed]")
        page.wait_for_timeout(250)
        ok("사은품 사용·기재 시 공제", val(page, "#goodsSum") == 20000, page.inner_text("#goodsSum"))
        ok("사은품 공제가 정당 환불에 반영", val(page, "#k-legal") == 1740000, page.inner_text("#k-legal"))
        page.click("#goodsRows .goods-row:last-child .gdel")
        page.wait_for_timeout(250)
        ok("사은품 삭제 복원", val(page, "#k-legal") == 1760000)

        # 9. 환불금 수령 체크 → 지연배상금 0
        page.check("#in-paid")
        page.wait_for_timeout(250)
        ok("수령 완료 시 지연 0", val(page, "#k-delay") == 0, page.inner_text("#k-delay"))
        page.uncheck("#in-paid")
        page.wait_for_timeout(250)
        ok("수령 해제 시 지연 복귀", val(page, "#k-delay") > 0)

        # 10. 해지 사유 사업자 귀책
        page.select_option("#in-reason", "center")
        page.wait_for_timeout(250)
        ok("귀책 시 배상 가산", val(page, "#k-legal") == 2240000, page.inner_text("#k-legal"))
        ok("귀책 진단", "배상을 청구" in page.inner_text("#finds"))
        page.select_option("#in-reason", "consumer")
        page.wait_for_timeout(250)
        ok("귀책 해제 복원", val(page, "#k-legal") == 1760000)

        # 11. 계약 유형 전환 — 기간제 필드 표시
        page.select_option("#in-type", "membership")
        page.wait_for_timeout(300)
        ok("기간제 종료일 필드 보임",
           page.eval_on_selector("#in-end", "e => e.closest('.only-period').getBoundingClientRect().height") > 0)
        ok("기간제 PT 필드 숨김",
           page.eval_on_selector("#in-count", "e => e.closest('.only-count').getBoundingClientRect().height") == 0)
        ok("기간제 총액 필드 보임",
           page.eval_on_selector("#in-total", "e => e.closest('.only-simple').getBoundingClientRect().height") > 0)
        ok("기간제 이용일수 표시", "/" in page.inner_text("#usedDays"), page.inner_text("#usedDays"))
        page.select_option("#in-type", "pt")
        page.wait_for_timeout(250)
        ok("PT 복귀 PT 필드 보임",
           page.eval_on_selector("#in-count", "e => e.closest('.only-count').getBoundingClientRect().height") > 0)

        # 11-1. 센터 이름이 문구에 들어가는지
        page.fill("#in-center", "수완 ○○피트니스")
        page.wait_for_timeout(300)
        ok("센터 이름 반영", "수완 ○○피트니스" in page.inner_text("#reqText"), page.inner_text("#reqText")[:80])
        ok("센터 이름 요약 반영", "수완 ○○피트니스" in page.inner_text("#reportText"))
        page.fill("#in-center", "")
        page.wait_for_timeout(250)

        # 12. 요청문 복사
        page.click("#btnCopyReq")
        page.wait_for_timeout(350)
        clip = page.evaluate("navigator.clipboard.readText()")
        ok("요청문 복사 내용", "1,760,000" in clip and "방문판매법" in clip, clip[:60])
        ok("요청문에 위약금 상한", "위약금(총계약대금의 10%)" in clip, clip[:200])
        page.click("#btnCopyNotice")
        page.wait_for_timeout(350)
        clip2 = page.evaluate("navigator.clipboard.readText()")
        ok("내용증명 복사", "수신:" in clip2 and "내용증명" in clip2, clip2[:60])
        page.click("#btnSummary")
        page.wait_for_timeout(350)
        clip3 = page.evaluate("navigator.clipboard.readText()")
        ok("요약 복사", "GymRefund Guard" in clip3 and "과다 공제 의심" in clip3, clip3[:60])

        # 13. JSON 저장 → 조건 바꾼 뒤 불러오기
        page.fill("#in-refund", "1234000")
        page.wait_for_timeout(250)
        with page.expect_download() as dl:
            page.click("#btnJson")
        d = dl.value
        jpath = os.path.join(ROOT, "test-download.json")
        d.save_as(jpath)
        payload = json.load(open(jpath, encoding="utf-8"))
        ok("JSON 파일명", d.suggested_filename.startswith("gym-refund-guard_"), d.suggested_filename)
        ok("JSON 저장 내용", payload.get("app") == "gym-refund-guard" and payload["input"]["centerRefund"] == 1234000,
           payload.get("app"))
        ok("JSON에 프리셋", payload.get("preset") == "pt-price")
        page.click("#presets .pill[data-preset=fair]")
        page.wait_for_timeout(250)
        ok("불러오기 전 프리셋 바뀜", val(page, "#k-claimed") == 234000, page.inner_text("#k-claimed"))
        page.set_input_files("#fileJson", jpath)
        page.wait_for_timeout(400)
        ok("JSON 불러오기 금액 복원",
           page.eval_on_selector("#in-refund", "e => e.value") == "1234000",
           page.eval_on_selector("#in-refund", "e => e.value"))
        ok("JSON 불러오기 후 계산", val(page, "#k-claimed") == 1234000, page.inner_text("#k-claimed"))
        ok("JSON 불러오기 안내", "불러온 조건" in page.inner_text("#presetNote"), page.inner_text("#presetNote"))
        os.remove(jpath)

        # 14. 인쇄 스타일 + PDF 1장
        page.click("#presets .pill[data-preset=composite]")
        page.wait_for_timeout(300)
        page.emulate_media(media="print")
        page.wait_for_timeout(250)
        ok("인쇄에서 입력 숨김", page.eval_on_selector(".inputs-panel", "e => getComputedStyle(e).display") == "none")
        ok("인쇄 제목 보임", page.eval_on_selector(".print-head", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 문구 숨김",
           page.eval_on_selector(".script-panel", "e => getComputedStyle(e).display") == "none")
        ok("인쇄에서 CTA 숨김", page.eval_on_selector(".cta-bar", "e => getComputedStyle(e).display") == "none")
        ok("인쇄 법적 고지", page.eval_on_selector(".print-legal", "e => getComputedStyle(e).display") != "none")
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

        # 15. 모바일 390px
        mob = ctx.new_page()
        mob.set_viewport_size({"width": 390, "height": 844})
        merr = []
        mob.on("console", lambda m: merr.append(m.text) if m.type == "error" else None)
        mob.on("pageerror", lambda e: merr.append(str(e)))
        mob.goto(BASE + "/", wait_until="load")
        mob.wait_for_selector("#vbadgeText")
        mob.wait_for_timeout(300)
        ok("모바일 판정 표시", mob.inner_text("#vbadgeText").strip() == "과다 공제 의심")
        ok("모바일 가로 스크롤 없음",
           mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        ok("모바일 대조표 행", mob.eval_on_selector_all("#rowBody tr", "e => e.length") == 7)
        ok("모바일 사은품 라벨 보임", mob.eval_on_selector(".goods-row .g-used", "e => e.getBoundingClientRect().height") > 0)
        ok("모바일 CTA 바 보임", mob.eval_on_selector(".cta-bar", "e => e.getBoundingClientRect().height") > 40,
           mob.eval_on_selector(".cta-bar", "e => e.getBoundingClientRect().height"))
        ok("모바일 CTA 링크 2개", mob.eval_on_selector_all(".cta-bar a", "e => e.length") == 2)
        ok("본문이 CTA에 가리지 않음",
           mob.evaluate("""() => { const b=document.body; const bar=document.querySelector('.cta-bar');
              const pb=parseFloat(getComputedStyle(b).paddingBottom); return pb >= bar.getBoundingClientRect().height - 2; }"""))
        small = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('.btn, .pill, input[type=text], input[type=number], input[type=date], select, .gdel, .goods-add, .chk, .cta-bar a')];
          return els.filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
                    .map(e => ({t: e.tagName + ':' + (e.id || e.className), h: Math.round(e.getBoundingClientRect().height)}))
                    .filter(x => x.h < 44);
        }""")
        ok("모바일 터치 영역 44px 이상", len(small) == 0, small[:5])
        fs = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('#goodsRows input:not([type=checkbox]), #goodsRows select, #in-total, #in-type, #in-reason, #in-refund, #in-start, #in-cancel')];
          return els.map(e => parseFloat(getComputedStyle(e).fontSize)).sort((a,b)=>a-b)[0];
        }""")
        ok("모바일 입력 글자 16px 이상", fs >= 16, fs)
        ok("모바일 표 내부 스크롤", mob.eval_on_selector(".tbl-wrap", "e => getComputedStyle(e).overflowX") == "auto")
        mob.click("#presets .pill[data-preset=gym-refuse]")
        mob.wait_for_timeout(350)
        ok("모바일 프리셋 전환", mob.inner_text("#vbadgeText").strip() == "환불 거부·즉시 대응", mob.inner_text("#vbadgeText"))
        ok("모바일 전환 후 가로 스크롤 없음",
           mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        mob.screenshot(path=os.path.join(SHOT, "08-mobile.png"), full_page=True)
        ok("모바일 콘솔 에러 0", len(merr) == 0, merr[:2])

        ok("데스크톱 콘솔 에러 0", len(errors) == 0, errors[:3])
        browser.close()
finally:
    if srv:
        srv.terminate()

print("\nE2E %d/%d 통과" % (len([c for c in checks if c["pass"]]), len(checks)))
