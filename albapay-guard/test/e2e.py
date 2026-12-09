"""AlbaPay Guard 실제 브라우저 E2E — Playwright (Chromium)

로컬 http 서버를 띄우고 데스크톱·모바일 뷰포트를 오가며 프리셋, 실시간 재계산,
최저임금·수습·휴게·계약서 경계값, 4대보험/3.3% 비교, JSON·CSV 내보내기, 인쇄 스타일,
문장 끝 마침표 금지, 콘솔 에러 0건을 확인하고 대표 스크린샷을 남긴다

실행:
    python3 -m http.server 8892          # 또는 아래처럼 서버를 직접 띄움
    python3 test/e2e.py
    AP_BASE=http://127.0.0.1:8892 python3 test/e2e.py   # 이미 서버가 있으면 이 방식
"""
import functools
import http.server
import json
import os
import re
import sys
import threading

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
SHOTS = os.path.join(ROOT, "screenshots")
BASE = os.environ.get("AP_BASE", "http://127.0.0.1:8892")
os.makedirs(SHOTS, exist_ok=True)

checks = []


def ok(name, cond, detail=""):
    checks.append({"check": name, "pass": bool(cond), "detail": str(detail)})
    print(("PASS " if cond else "FAIL ") + name + ((" — " + str(detail)) if detail else ""))


def num(text):
    return int("".join(ch for ch in str(text) if ch.isdigit() or ch == "-") or 0)


def amount_of(text, label):
    m = re.search(re.escape(label) + r"[\s\S]*?([\d,]+)원", text)
    return int(m.group(1).replace(",", "")) if m else -1


def shot(page, name, full=False, clip=None):
    path = os.path.join(SHOTS, name)
    if clip:
        page.screenshot(path=path, clip=clip, scale="css")
    else:
        page.screenshot(path=path, full_page=full)
    print("SHOT " + path)
    return path


def start_server():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8892), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def main():
    srv = None
    if not os.environ.get("AP_BASE"):
        srv = start_server()

    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1440, "height": 1000}, device_scale_factor=2,
                                  accept_downloads=True)
        page = ctx.new_page()
        errors = []
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("dialog", lambda d: d.accept())

        page.goto(BASE + "/", wait_until="load")
        page.wait_for_timeout(450)

        # ── 1) 기본 화면 ──
        ok("페이지 로드", "AlbaPay Guard" in page.title(), page.title())
        ok("계산 엔진 로드", page.evaluate("typeof window.AP === 'object' && typeof window.AP.compute === 'function'"))
        ok("초기 렌더 완료", page.evaluate("window.__albapayReady === true"))
        ok("프리셋 4개", page.locator(".preset").count() == 4, page.locator(".preset").count())
        ok("기본 세전 급여 2,156,880원", num(page.inner_text("#kpiGross")) == 2156880, page.inner_text("#kpiGross"))
        ok("기본 실수령 1,947,288원", num(page.inner_text("#netTotal")) == 1947288, page.inner_text("#netTotal"))
        ok("기본 리스크 100점 안전", page.inner_text("#riskScore") == "100" and page.inner_text("#riskLevel") == "안전")
        ok("연도별 최저임금 KPI", num(page.inner_text("#kpiMin")) == 10320, page.inner_text("#kpiMin"))
        ok("주휴수당 35시간 반영", "주휴 8시간" in page.inner_text("#chipRow"), page.inner_text("#chipRow"))
        shot(page, "01-hero.png")
        shot(page, "02-default.png", full=True)

        # ── 2) 실시간 계산 ──
        page.fill("#hourlyWage", "9000")
        page.wait_for_timeout(200)
        ok("시급 9,000원이면 리스크 70점", page.inner_text("#riskScore") == "70", page.inner_text("#riskScore"))
        ok("최저임금 미달 카드", "최저임금 미달" in page.inner_text("#riskList"))
        ok("체불액 275,880원 표시", "275,880" in page.inner_text("#riskList"), page.inner_text("#riskList")[:120])
        page.fill("#hourlyWage", "10320")
        page.wait_for_timeout(150)
        ok("최저임금으로 되돌리면 100점", page.inner_text("#riskScore") == "100")

        # 15시간 경계
        page.fill("#hoursPerDay", "2.98")
        page.wait_for_timeout(150)
        ok("주 14.9시간은 주휴 대상 아님", "주휴 대상 아님" in page.inner_text("#chipRow"), page.inner_text("#chipRow"))
        page.fill("#hoursPerDay", "3")
        page.wait_for_timeout(150)
        ok("주 15시간이면 주휴 3시간", "주휴 3시간" in page.inner_text("#chipRow"), page.inner_text("#chipRow"))
        page.fill("#hoursPerDay", "8")

        page.fill("#daysPerWeek", "6")
        page.wait_for_timeout(150)
        ok("주 40시간 초과 참고 안내", "주 40시간 초과 근무" in page.inner_text("#riskList"), page.inner_text("#riskList")[-80:])
        page.fill("#daysPerWeek", "5")
        page.wait_for_timeout(150)

        # 5인 미만/이상 가산
        page.fill("#overtimeHours", "8")
        page.wait_for_timeout(150)
        ot5 = amount_of(page.inner_text("#payRows"), "연장수당")
        page.click('[data-size5="false"]')
        page.wait_for_timeout(150)
        ot_under = amount_of(page.inner_text("#payRows"), "연장수당")
        ok("5인 이상 연장수당 538,114원", ot5 == 538114, ot5)
        ok("5인 미만 연장수당 358,743원", ot_under == 358743, ot_under)
        page.click('[data-size5="true"]')
        page.fill("#overtimeHours", "0")

        # 연도 변경
        page.click('[data-year="2025"]')
        page.wait_for_timeout(150)
        ok("2025년 최저임금 10,030원", num(page.inner_text("#kpiMin")) == 10030, page.inner_text("#kpiMin"))
        page.fill("#hourlyWage", "10000")
        page.wait_for_timeout(150)
        ok("2025년 시급 10,000원도 미달", "최저임금 미달" in page.inner_text("#riskList"))
        page.click('[data-year="2026"]')
        page.fill("#hourlyWage", "10320")
        page.wait_for_timeout(150)

        # 월급 모드
        page.click('[data-pay="monthly"]')
        page.wait_for_timeout(150)
        ok("월급 모드에서 월급 칸 표시", page.is_visible("#monthlyBox") and not page.is_visible("#hourlyBox"))
        page.fill("#monthlyWage", "1800000")
        page.wait_for_timeout(150)
        ok("월급 180만원은 최저임금 미달", "최저임금 미달" in page.inner_text("#riskList"))
        page.click('[data-pay="hourly"]')
        page.fill("#hourlyWage", "10320")
        page.wait_for_timeout(150)

        # ── 3) 수습 감액 ──
        page.check("#probation")
        page.wait_for_timeout(150)
        ok("수습 칸 열림", page.is_visible("#probationBox"))
        ok("적법 감액은 통과", page.inner_text("#riskScore") == "100", page.inner_text("#riskScore"))
        page.uncheck("#contractOverYear")
        page.wait_for_timeout(150)
        ok("1년 미만 계약이면 감액 경고", "수습 감액 오적용" in page.inner_text("#riskList"))
        ok("인라인 경고 문구", "1년 미만" in page.inner_text("#probationNote"), page.inner_text("#probationNote"))
        page.check("#contractOverYear")
        page.uncheck("#probation")
        page.wait_for_timeout(150)

        # ── 4) 휴게·계약서 ──
        page.click('[data-break="none"]')
        page.wait_for_timeout(150)
        ok("휴게 미부여 카드", "휴게시간 위반" in page.inner_text("#riskList"))
        page.click('[data-break="split"]')
        page.wait_for_timeout(150)
        ok("휴게 쪼개기 카드", "휴게시간 쪼개기" in page.inner_text("#riskList"))
        page.click('[data-break="full"]')
        page.select_option("#contractDoc", "none")
        page.wait_for_timeout(150)
        ok("계약서 미작성 카드", "근로계약서 미작성" in page.inner_text("#riskList"))
        page.select_option("#contractDoc", "delivered")
        page.wait_for_timeout(150)

        # ── 5) 3.3% 비교 ──
        page.click('[data-emp="freelancer"]')
        page.wait_for_timeout(150)
        ok("3.3% 위장 프리랜서 카드", "3.3% 위장 프리랜서" in page.inner_text("#riskList"))
        page.click(".compare summary")
        page.wait_for_timeout(120)
        ok("4대보험 vs 3.3% 표 열림", page.is_visible("#compareBody"))
        ok("3.3% 실수령 표시", "2,085,703" in page.inner_text("#compareBody"), page.inner_text("#compareBody")[:160])
        page.click('[data-emp="employee"]')
        page.wait_for_timeout(150)

        # ── 6) 프리셋 ──
        page.click('[data-preset="probation-6m"]')
        page.wait_for_timeout(350)
        ok("수습 프리셋: 시급 9,300원", page.input_value("#hourlyWage") == "9300", page.input_value("#hourlyWage"))
        ok("수습 프리셋: 위험 신호", page.inner_text("#riskLevel") == "위험", page.inner_text("#riskLevel"))
        ok("수습 프리셋: 위험 카드 3건 이상", page.locator(".risk-card.high").count() >= 3, page.locator(".risk-card.high").count())
        ok("수습 프리셋: 계산서도 3.3% 기준", page.inner_text("#deductLabel") == "3.3% 사업소득세" and "1,691,602" in page.inner_text("#netTotal"), page.inner_text("#deductLabel") + " / " + page.inner_text("#netTotal"))
        ok("수습 프리셋: 계약서·3.3% 함께 적발",
           "근로계약서 미작성" in page.inner_text("#riskList") and "3.3%" in page.inner_text("#riskList"))
        shot(page, "03-preset-probation.png", full=True)
        shot(page, "04-risk-cards.png", clip={"x": 700, "y": 470, "width": 720, "height": 900})

        page.click('[data-preset="cvs-night"]')
        page.wait_for_timeout(350)
        ok("편의점 프리셋: 주 24시간", page.input_value("#hoursPerDay") == "8" and page.input_value("#daysPerWeek") == "3")
        ok("편의점 프리셋: 5인 미만", page.inner_text("#sizeHint").startswith("가산수당과 연차 의무는 없지만"))
        ok("편의점 프리셋: 야간수당 없음", "야간수당" not in page.inner_text("#payRows"), page.inner_text("#payRows"))

        page.click('[data-preset="cafe-split"]')
        page.wait_for_timeout(350)
        ok("카페 프리셋: 주 18시간", page.input_value("#hoursPerDay") == "6" and page.input_value("#daysPerWeek") == "3")
        ok("카페 프리셋: 주휴 미지급 적발", "주휴수당 미지급" in page.inner_text("#riskList"))
        ok("카페 프리셋: 휴게 쪼개기 적발", "휴게시간 쪼개기" in page.inner_text("#riskList"))

        page.click('[data-preset="restaurant-48"]')
        page.wait_for_timeout(350)
        ok("음식점 프리셋: 주 48시간", page.evaluate("document.querySelector('#weeklyHint').textContent") == "48시간")
        ok("음식점 프리셋: 고정OT 미달 적발", "고정OT 미달" in page.inner_text("#riskList"))
        ok("음식점 프리셋: 퇴직금·연차 적발", "퇴직금 미적립" in page.inner_text("#riskList") and "연차수당 누락" in page.inner_text("#riskList"))
        ok("음식점 프리셋: 사장님 총부담이 급여보다 큼",
           num(page.inner_text("#employerTotal")) > num(page.inner_text("#grossTotal")))
        shot(page, "05-preset-restaurant.png", full=True)

        # ── 7) 초기화 후 내보내기 ──
        page.click("#btnReset")
        page.wait_for_timeout(300)
        ok("초기화하면 기본값", page.input_value("#hourlyWage") == "10320", page.input_value("#hourlyWage"))

        with page.expect_download() as dl:
            page.click("#btnJson")
        d = dl.value
        jpath = os.path.join(SHOTS, "..", "test", ".tmp-export.json")
        d.save_as(jpath)
        data = json.load(open(jpath, encoding="utf-8"))
        ok("JSON 내보내기: 앱 이름", data.get("app") == "AlbaPay Guard", data.get("app"))
        ok("JSON 내보내기: 급여 2,156,880원", data["result"]["gross"] == 2156880, data["result"]["gross"])
        ok("JSON 내보내기: 리스크 점수 포함", data["result"]["risk"]["score"] == 100)
        os.remove(jpath)

        with page.expect_download() as dl2:
            page.click("#btnCsv")
        d2 = dl2.value
        cpath = os.path.join(SHOTS, "..", "test", ".tmp-export.csv")
        d2.save_as(cpath)
        csv = open(cpath, encoding="utf-8-sig").read()
        lines = [l for l in csv.splitlines() if l.strip()]
        ok("CSV 내보내기: 헤더", csv.splitlines()[0].startswith("구분,항목,금액"), csv.splitlines()[0])
        ok("CSV 내보내기: 15행 이상", len(lines) >= 15, len(lines))
        ok("CSV 내보내기: 실수령 행", any("실수령" in l for l in lines))
        os.remove(cpath)

        # ── 8) 인쇄 스타일 ──
        page.emulate_media(media="print")
        page.wait_for_timeout(200)
        ok("인쇄: 상단 내비 숨김", page.eval_on_selector(".top", "el => getComputedStyle(el).display") == "none")
        ok("인쇄: 입력 폼 숨김", page.eval_on_selector(".forms", "el => getComputedStyle(el).display") == "none")
        ok("인쇄: 리포트 머리글 표시", page.eval_on_selector(".print-head", "el => getComputedStyle(el).display") == "flex")
        ok("인쇄: 계산서 남음", page.eval_on_selector(".result", "el => getComputedStyle(el).display") != "none")
        shot(page, "06-print.png", full=True)
        page.emulate_media(media="screen")

        # ── 9) 문장 끝 마침표 금지 ──
        text = page.inner_text("body")
        bad = []
        for line in text.splitlines():
            line = line.strip()
            if re.search(r"[가-힣A-Za-z)\]』」”’]\.$", line):
                bad.append(line)
        ok("문장 끝 마침표 없음", len(bad) == 0, bad[:5])
        ok("화면에 undefined 없음", "undefined" not in text, [l for l in text.splitlines() if "undefined" in l][:3])
        ok("AI 상투어 없음", not any(w in text for w in ["결론적으로", "시사하는 바가", "매우 중요합니다", "도움이 되셨"]), "")

        # ── 10) 저장 유지 ──
        page.fill("#hourlyWage", "12000")
        page.wait_for_timeout(200)
        page.reload(wait_until="load")
        page.wait_for_timeout(350)
        ok("새로고침해도 입력 유지", page.input_value("#hourlyWage") == "12000", page.input_value("#hourlyWage"))
        page.click("#btnReset")
        page.wait_for_timeout(250)

        # ── 11) 콘솔 에러 ──
        ok("콘솔 에러 0건", len(errors) == 0, errors[:3])

        # ── 12) 모바일 375px ──
        m = browser.new_context(viewport={"width": 375, "height": 812}, device_scale_factor=2).new_page()
        merr = []
        m.on("console", lambda x: merr.append(x.text) if x.type == "error" else None)
        m.on("pageerror", lambda e: merr.append(str(e)))
        m.goto(BASE + "/", wait_until="load")
        m.wait_for_timeout(400)
        overflow = m.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        ok("모바일 가로 넘침 없음", overflow <= 0, overflow)
        ok("모바일 계산서 보임", m.is_visible(".result"))
        ok("모바일 프리셋 4개", m.locator(".preset").count() == 4)
        w1 = m.eval_on_selector(".preset", "el => el.getBoundingClientRect().width")
        ok("모바일 프리셋 한 줄 폭", w1 > 300, w1)
        m.click('[data-preset="probation-6m"]')
        m.wait_for_timeout(350)
        ok("모바일 프리셋 동작", m.inner_text("#riskLevel") == "위험", m.inner_text("#riskLevel"))
        ok("모바일 콘솔 에러 0건", len(merr) == 0, merr[:3])
        shot(m, "07-mobile.png", full=True)

        # ── 13) 라이브 URL(배포 후) 확인용 ──
        browser.close()

    if srv:
        srv.shutdown()

    passed = sum(1 for c in checks if c["pass"])
    total = len(checks)
    print("\n=== E2E %d/%d ===" % (passed, total))
    if passed != total:
        sys.exit(1)


if __name__ == "__main__":
    main()
