"""UsedCar SEM Guard 실제 브라우저 E2E — Playwright(Chromium)
로컬 http 서버에서 페이지를 열고 콘솔 에러 0, 초기 판정·KPI·프리셋 전환·입력 편집 반영·
특약 토글·등록비 과소·저장/불러오기·요약 복사·질의 복사·CSV 다운로드·인쇄 PDF(1장)·
390px 모바일 반응형(가로 스크롤 없음·터치 44px·입력 16px)을 검증한다
사용: python3 test/e2e.py
      USG_BASE=https://... python3 test/e2e.py   (라이브 주소 대상, 로컬 서버 기동 생략)
"""
import os, sys, time, subprocess, urllib.request
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("USG_E2E_PORT", "8906"))
BASE = os.environ.get("USG_BASE", "http://127.0.0.1:%d" % PORT)
SHOT = os.environ.get("USG_SHOT_DIR", os.path.join(ROOT, "screenshots"))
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
if not os.environ.get("USG_BASE"):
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

        # 1. 초기 상태 — 무사고 프리셋(적정)
        ok("초기 판정 적정", page.inner_text("#vbadgeText").strip() == "적정", page.inner_text("#vbadgeText"))
        ok("초기 표시가 1,830만", val(page, "#k-price") == 1830, page.inner_text("#k-price"))
        ok("초기 시세 괴리 +2.7%", abs(val(page, "#k-gap") - 2.7) < 0.05, page.inner_text("#k-gap"))
        ok("초기 부대비용 153만", val(page, "#k-fees") == 153, page.inner_text("#k-fees"))
        ok("초기 정비 0만", val(page, "#k-repair") == 0, page.inner_text("#k-repair"))
        ok("초기 총 인수비용 1,983만", val(page, "#k-total") == 1983, page.inner_text("#k-total"))
        ok("초기 수수료 초과 0", val(page, "#k-over") == 0, page.inner_text("#k-over"))
        ok("초기 잔존가치 손실 0", val(page, "#k-loss") == 0, page.inner_text("#k-loss"))
        ok("초기 안전점수 100", val(page, "#k-score") == 100, page.inner_text("#k-score"))
        ok("인수비용 명세 9행", page.eval_on_selector_all("#costBody tr", "e => e.length") == 9)
        ok("성능 항목 14행", page.eval_on_selector_all("#semBody tr", "e => e.length") == 14)
        ok("진단 항목 10건 이상", page.eval_on_selector_all("#finds li", "e => e.length") >= 10,
           page.eval_on_selector_all("#finds li", "e => e.length"))
        ok("프리셋 4종", page.eval_on_selector_all("#presets .pill", "e => e.length") == 4)
        ok("현재 프리셋 표시", page.eval_on_selector("#presets .pill.on", "e => e.textContent").startswith("무사고"))
        ok("인수비용 표에 취득세", "취득세" in page.inner_text("#costBody"))
        ok("인수비용 표에 총 인수비용", "실제 총 인수비용" in page.inner_text("#costBody"))
        ok("성능 표에 침수 항목", "침수" in page.inner_text("#semBody"))
        ok("진단에 골격 문구", "골격" in page.inner_text("#finds"))
        ok("비교 바 노출", page.eval_on_selector("#cmp-total", "e => parseFloat(e.style.width)") > 0)
        ok("체크리스트 5개 이상", page.eval_on_selector_all("#checklist li", "e => e.length") >= 5,
           page.eval_on_selector_all("#checklist li", "e => e.length"))
        ok("질의 2개 이상", page.eval_on_selector_all("#questions li", "e => e.length") >= 2)
        ok("차량명 입력값", page.eval_on_selector("#in-name", "e => e.value").startswith("2020 그랜저"))
        page.screenshot(path=os.path.join(SHOT, "01-desktop.png"), full_page=True)

        # 2. 미세누유 프리셋(주의)
        page.click("#presets .pill[data-preset=mist]")
        page.wait_for_timeout(200)
        ok("미세누유 판정 주의", page.inner_text("#vbadgeText").strip() == "주의", page.inner_text("#vbadgeText"))
        ok("미세누유 정비 83만", val(page, "#k-repair") == 83, page.inner_text("#k-repair"))
        ok("미세누유 총액 1,379만", val(page, "#k-total") == 1379, page.inner_text("#k-total"))
        ok("미세누유 수수료 초과 26만", abs(val(page, "#k-over") - 26) <= 1, page.inner_text("#k-over"))
        ok("미세누유 부대비용 146만", abs(val(page, "#k-fees") - 146) <= 1, page.inner_text("#k-fees"))
        ok("미세누유 진단에 누유", "누유" in page.inner_text("#finds"))
        ok("미세누유 체크리스트 증가", page.eval_on_selector_all("#checklist li", "e => e.length") >= 8,
           page.eval_on_selector_all("#checklist li", "e => e.length"))
        page.screenshot(path=os.path.join(SHOT, "02-mist-warn.png"), full_page=True)

        # 3. 침수 의심 프리셋(위험)
        page.click("#presets .pill[data-preset=flood]")
        page.wait_for_timeout(200)
        ok("침수 판정 위험", page.inner_text("#vbadgeText").strip() == "위험", page.inner_text("#vbadgeText"))
        ok("침수 진단 문구", "침수" in page.inner_text("#finds") and "부식" in page.inner_text("#finds"))
        ok("침수 총액 1,324만", val(page, "#k-total") == 1324, page.inner_text("#k-total"))
        ok("침수 잔존가치 368만", val(page, "#k-loss") == 368, page.inner_text("#k-loss"))
        ok("침수 정비 277만", val(page, "#k-repair") == 277, page.inner_text("#k-repair"))
        ok("침수 질의 8개 이상", page.eval_on_selector_all("#questions li", "e => e.length") >= 8,
           page.eval_on_selector_all("#questions li", "e => e.length"))
        ok("침수 체크리스트 15개 이상", page.eval_on_selector_all("#checklist li", "e => e.length") >= 15,
           page.eval_on_selector_all("#checklist li", "e => e.length"))
        ok("위험 항목이 위에", page.eval_on_selector("#finds li", "e => e.className") == "bad")
        ok("면책 특약 체크", page.eval_on_selector("#in-asis", "e => e.checked"))
        page.screenshot(path=os.path.join(SHOT, "03-flood-bad.png"), full_page=True)

        # 4. 허위 저가 미끼 프리셋(위험)
        page.click("#presets .pill[data-preset=bait]")
        page.wait_for_timeout(200)
        ok("미끼 판정 위험", page.inner_text("#vbadgeText").strip() == "위험", page.inner_text("#vbadgeText"))
        ok("미끼 수수료 초과 180만", val(page, "#k-over") == 180, page.inner_text("#k-over"))
        ok("미끼 총액 1,133만", val(page, "#k-total") == 1133, page.inner_text("#k-total"))
        ok("미끼 진단에 미끼매물", "미끼" in page.inner_text("#finds"))
        ok("미끼 비교 문구", "시세보다" in page.inner_text("#cmp-note"), page.inner_text("#cmp-note"))
        ok("미끼 시세 괴리 +36.7%", abs(val(page, "#k-gap") - 36.7) < 0.05, page.inner_text("#k-gap"))
        page.screenshot(path=os.path.join(SHOT, "04-bait-bad.png"), full_page=True)

        # 5. 입력 수정 → 즉시 재계산
        page.click("#presets .pill[data-preset=clean]")
        page.wait_for_timeout(150)
        gap_before = val(page, "#k-gap")
        page.fill("#in-price", "1600")
        page.wait_for_timeout(200)
        ok("가격 수정 시 괴리 증가", val(page, "#k-gap") > gap_before + 5, page.inner_text("#k-gap"))
        ok("가격 수정 시 총액 감소", val(page, "#k-total") < 1983, page.inner_text("#k-total"))
        ok("가격 수정 시 주의 전환", page.inner_text("#vbadgeText").strip() in ("주의", "위험"),
           page.inner_text("#vbadgeText"))
        page.fill("#in-price", "1830")
        page.wait_for_timeout(200)
        ok("가격 되돌림", abs(val(page, "#k-gap") - 2.7) < 0.05, page.inner_text("#k-gap"))
        ok("판정 복귀", page.inner_text("#vbadgeText").strip() == "적정", page.inner_text("#vbadgeText"))

        # 6. 누유 단계 변경 → 판정·정비 반영
        page.select_option("#in-engleak", "flow")
        page.wait_for_timeout(200)
        ok("흘러내림 정비 150만", val(page, "#k-repair") == 150, page.inner_text("#k-repair"))
        ok("흘러내림 위험", page.inner_text("#vbadgeText").strip() == "위험", page.inner_text("#vbadgeText"))
        ok("흘러내림 진단 문구", "흘러내림" in page.inner_text("#finds"))
        page.select_option("#in-engleak", "none")
        page.wait_for_timeout(200)
        ok("누유 되돌림", page.inner_text("#vbadgeText").strip() == "적정", page.inner_text("#vbadgeText"))

        # 7. 특약 토글
        page.check("#in-asis")
        page.wait_for_timeout(200)
        ok("면책 특약 주의", page.inner_text("#vbadgeText").strip() == "주의", page.inner_text("#vbadgeText"))
        ok("면책 특약 체크 표시", page.eval_on_selector("#in-asis", "e => e.closest('.chk').className").find("on") >= 0,
           page.eval_on_selector("#in-asis", "e => e.closest('.chk').className"))
        page.uncheck("#in-asis")
        page.wait_for_timeout(200)
        ok("특약 해제 복귀", page.inner_text("#vbadgeText").strip() == "적정")

        # 8. 이전등록비 과소 신고
        page.fill("#in-regfee", "30")
        page.wait_for_timeout(200)
        ok("등록비 과소 지적", "과소신고" in page.inner_text("#finds"), page.inner_text("#finds")[:120])
        ok("등록비 자동 안내 교체", "입력값" in page.inner_text("#regNote"), page.inner_text("#regNote"))
        page.fill("#in-regfee", "0")
        page.wait_for_timeout(200)
        ok("등록비 자동 복귀", "추정" in page.inner_text("#regNote"))

        # 8-1. 다시 검증 · 프리셋 초기화
        page.fill("#in-km", "999000")
        page.wait_for_timeout(200)
        ok("주행 수정 반영", val(page, "#k-price") == 1830 and "km" in page.inner_text("#k-price-s"))
        page.click("#btnReset")
        page.wait_for_timeout(250)
        ok("프리셋 초기화", page.eval_on_selector("#in-km", "e => e.value") == "51000",
           page.eval_on_selector("#in-km", "e => e.value"))
        page.click("#presets .pill[data-preset=mist]")
        page.wait_for_timeout(200)
        page.fill("#in-km", "222000")
        page.wait_for_timeout(200)
        page.click("#btnCalc")
        page.wait_for_timeout(250)
        ok("다시 검증 토스트", "검증" in page.inner_text("#toast"), page.inner_text("#toast"))
        page.click("#btnReset")
        page.wait_for_timeout(250)
        ok("다시 검증 후 초기화", page.eval_on_selector("#in-km", "e => e.value") == "118000")
        page.click("#presets .pill[data-preset=clean]")
        page.wait_for_timeout(200)

        # 9. 요약 복사
        page.click("#btnCopy")
        page.wait_for_timeout(350)
        clip = page.evaluate("navigator.clipboard.readText()")
        ok("요약 복사 내용", "UsedCar SEM Guard" in clip and "실제 총 인수비용" in clip, clip[:80])
        ok("요약에 판정", "적정" in clip, clip[:120])

        # 10. 질의 문구 복사
        page.click("#btnCopyQ")
        page.wait_for_timeout(350)
        clipq = page.evaluate("navigator.clipboard.readText()")
        ok("질의 복사 내용", "성능·상태점검기록부" in clipq and "차대번호" in clipq, clipq[:80])

        # 11. 저장·불러오기
        page.fill("#in-price", "1234")
        page.wait_for_timeout(200)
        page.click("#btnSave")
        page.wait_for_timeout(300)
        ok("저장 토스트", "저장" in page.inner_text("#toast"), page.inner_text("#toast"))
        stored = page.evaluate("localStorage.getItem('usedcar-sem.v1')")
        ok("localStorage 저장", stored is not None and "1234" in stored)
        page.click("#presets .pill[data-preset=flood]")
        page.wait_for_timeout(200)
        ok("불러오기 전 프리셋 바뀜", page.eval_on_selector("#in-price", "e => e.value") == "890")
        page.click("#btnLoad")
        page.wait_for_timeout(300)
        ok("불러오기 금액 복원", page.eval_on_selector("#in-price", "e => e.value") == "1234")
        ok("불러오기 후 판정 표시", page.inner_text("#vbadgeText").strip() in ("적정", "주의", "위험"))

        # 12. CSV 다운로드
        page.click("#presets .pill[data-preset=bait]")
        page.wait_for_timeout(200)
        with page.expect_download() as dl:
            page.click("#btnCsv")
        d = dl.value
        path = os.path.abspath(os.path.join(SHOT, "..", "test-download.csv"))
        d.save_as(path)
        body = open(path, encoding="utf-8-sig").read()
        ok("CSV 파일명", d.suggested_filename.startswith("usedcar-sem-guard_"), d.suggested_filename)
        ok("CSV 요약 절", "실제 총 인수비용" in body and "1133" in body and "만원" in body)
        ok("CSV 인수비용 절", "인수비용 명세" in body and "매도비" in body)
        ok("CSV 성능 절", "성능점검 항목" in body and "침수" in body)
        ok("CSV 지적 절", "지적 사항" in body and "미끼" in body)
        ok("CSV 질의 절", "딜러 질의 문구" in body)
        os.remove(path)

        # 13. 인쇄 스타일 + PDF 1장
        page.emulate_media(media="print")
        page.wait_for_timeout(250)
        ok("인쇄에서 입력 숨김", page.eval_on_selector(".inputs-panel", "e => getComputedStyle(e).display") == "none")
        ok("인쇄 제목 보임", page.eval_on_selector(".print-head", "e => getComputedStyle(e).display") != "none")
        ok("인쇄에서 체크리스트 숨김",
           page.eval_on_selector("#checklist", "e => e.closest('.panel').getBoundingClientRect().height") <= 0)
        ok("인쇄에서 ok 진단 숨김",
           page.eval_on_selector_all("#finds li.ok", "e => e.filter(x => x.getBoundingClientRect().height > 0).length") == 0)
        page.set_viewport_size({"width": 794, "height": 1123})
        page.wait_for_timeout(200)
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
        # 프리셋 4종 모두 1장인지 (기록부가 가장 많은 침수 매물 포함)
        from pypdf import PdfReader as _R
        for pid in ["clean", "mist", "flood", "bait"]:
            page.evaluate("document.querySelector('#presets .pill[data-preset=%s]').click()" % pid)
            page.wait_for_timeout(200)
            tmp = os.path.join(SHOT, ".tmp-%s.pdf" % pid)
            page.pdf(format="A4", print_background=True, path=tmp)
            ok("프리셋 %s 인쇄 1장" % pid, len(_R(tmp).pages) == 1, len(_R(tmp).pages))
            os.remove(tmp)
        page.set_viewport_size({"width": 1920, "height": 1300})
        page.emulate_media(media="screen")
        page.wait_for_timeout(200)

        # 14. 모바일 390px
        mob = ctx.new_page()
        mob.set_viewport_size({"width": 390, "height": 844})
        merr = []
        mob.on("console", lambda m: merr.append(m.text) if m.type == "error" else None)
        mob.on("pageerror", lambda e: merr.append(str(e)))
        mob.goto(BASE + "/", wait_until="load")
        mob.wait_for_selector("#vbadgeText")
        mob.wait_for_timeout(250)
        ok("모바일 판정 표시", mob.inner_text("#vbadgeText").strip() == "적정", mob.inner_text("#vbadgeText"))
        ok("모바일 KPI 8개", mob.eval_on_selector_all(".kpi", "e => e.length") == 8)
        ok("모바일 가로 스크롤 없음",
           mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        small = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('.btn, .pill, input, select')];
          return els.filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
                    .map(e => { const r = e.getBoundingClientRect();
                      return {t: e.tagName + ':' + (e.id || e.className), h: Math.round(r.height), cb: e.type === 'checkbox'}; })
                    .filter(x => !x.cb && x.h < 44);
        }""")
        ok("모바일 터치 영역 44px 이상", len(small) == 0, small[:5])
        cbx = mob.evaluate("""() => {
          return [...document.querySelectorAll('.chk')].map(l => {
            const r = l.getBoundingClientRect();
            const i = l.querySelector('input');
            return {h: Math.round(r.height), hasInput: !!i, tag: i ? i.tagName : '-'};
          });
        }""")
        ok("체크박스 라벨이 44px 이상", len(cbx) > 0 and all(x["h"] >= 44 and x["hasInput"] for x in cbx), cbx[:3])
        fs = mob.evaluate("""() => {
          const els = [...document.querySelectorAll('input[type=number], input[type=text], select')];
          return els.map(e => parseFloat(getComputedStyle(e).fontSize)).sort((a,b)=>a-b)[0];
        }""")
        ok("모바일 입력 글자 16px 이상", fs >= 16, fs)
        ok("모바일 표 내부 스크롤", mob.eval_on_selector(".tbl-wrap", "e => getComputedStyle(e).overflowX") == "auto")
        ok("모바일 필드 라벨 보임", mob.eval_on_selector(".field>span", "e => getComputedStyle(e).display") == "block")
        mob.click("#presets .pill[data-preset=flood]")
        mob.wait_for_timeout(250)
        ok("모바일 프리셋 전환", mob.inner_text("#vbadgeText").strip() == "위험", mob.inner_text("#vbadgeText"))
        ok("모바일 정상 상태 가로 스크롤 없음",
           mob.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mob.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        mob.screenshot(path=os.path.join(SHOT, "07-mobile.png"), full_page=True)
        ok("모바일 콘솔 에러 0", len(merr) == 0, merr[:2])

        ok("데스크톱 콘솔 에러 0", len(errors) == 0, errors[:3])
        browser.close()
finally:
    if srv:
        srv.terminate()

print("\nE2E %d/%d 통과" % (len([c for c in checks if c["pass"]]), len(checks)))
