"""MenuMargin KR 실제 브라우저 E2E — Playwright (Chromium)
로컬 http 서버에서 데스크톱·모바일 뷰포트를 오가며 메뉴 추가/삭제, 요율 변경,
적자 경고, 권장가 적용, 채널 비교, 가격 시뮬레이터, JSON/CSV 내보내기·불러오기,
콘솔 에러 0건을 확인하고 대표 스크린샷을 남긴다"""
import json
import os
import sys
from playwright.sync_api import sync_playwright

BASE = os.environ.get("MM_BASE", "http://127.0.0.1:8892")
HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, "..", "screenshots")
TMP = os.path.join(HERE, ".tmp")
os.makedirs(SHOTS, exist_ok=True)
os.makedirs(TMP, exist_ok=True)

checks = []


def ok(name, cond, detail=""):
    checks.append({"check": name, "pass": bool(cond), "detail": str(detail)})
    print(("PASS " if cond else "FAIL ") + name + ((" — " + str(detail)) if detail else ""))
    if not cond:
        raise AssertionError(name + " " + str(detail))


def num(text):
    return int("".join(ch for ch in text if ch.isdigit() or ch == "-") or 0)


def shot(page, name, full=False, clip=None):
    path = os.path.join(SHOTS, name)
    if clip:
        page.screenshot(path=path, clip=clip, scale="css")
    else:
        page.screenshot(path=path, full_page=full)
    print("SHOT " + path)
    return path


with sync_playwright() as p:
    browser = p.chromium.launch()

    # ── 1) 기능 검증용 컨텍스트 ──
    ctx = browser.new_context(viewport={"width": 1440, "height": 1000}, device_scale_factor=2,
                              accept_downloads=True)
    page = ctx.new_page()
    errors = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("dialog", lambda d: d.accept())

    page.goto(BASE + "/", wait_until="load")
    page.wait_for_timeout(400)

    ok("페이지 로드", page.title().startswith("MenuMargin KR"), page.title())
    ok("계산 엔진 로드", page.evaluate("typeof window.MM === 'object'"))
    ok("샘플 메뉴 4개", page.locator("#dashBody tr").count() == 4, page.locator("#dashBody tr").count())
    ok("월 순이익 KPI", num(page.inner_text("#kpiProfit")) == 4143720, page.inner_text("#kpiProfit"))
    ok("적자 메뉴 1개", page.inner_text("#kpiLoss") == "1", page.inner_text("#kpiLoss"))
    ok("영수증에 마라탕 적자", "마라탕" in page.inner_text("#heroReceipt") and "-873" in page.inner_text("#heroReceipt"),
       page.inner_text("#heroReceipt").replace("\n", " | ")[:120])
    ok("정렬 기본 마진 낮은 순", "마라탕" in page.inner_text("#dashBody tr:first-child"))
    ok("경고 카드 2건(적자1·주의1)", page.locator("#warnList .warn-card").count() == 2,
       page.locator("#warnList .warn-card").count())

    # 요율 수정 → 즉시 재계산
    before_profit = num(page.inner_text("#kpiProfit"))
    page.fill('#chanBody tr[data-ch="baemin"] input[data-f="brokerRate"]', "6.8")
    page.wait_for_timeout(150)
    after_profit = num(page.inner_text("#kpiProfit"))
    ok("배민 요율 6.8%로 내리면 월 순익 증가", after_profit > before_profit, f"{before_profit} → {after_profit}")
    page.fill('#chanBody tr[data-ch="baemin"] input[data-f="brokerRate"]', "7.8")
    page.wait_for_timeout(150)

    page.fill('#chanBody tr[data-ch="baemin"] input[data-f="deliveryBurden"]', "2900")
    page.wait_for_timeout(150)
    ok("배달비 부담 바꾸면 마라탕 적자폭 축소",
       num(page.inner_text("#dashBody tr:first-child td:nth-child(6)")) > -873,
       page.inner_text("#dashBody tr:first-child td:nth-child(6)"))
    page.fill('#chanBody tr[data-ch="baemin"] input[data-f="deliveryBurden"]', "3400")
    page.wait_for_timeout(150)

    # ── 메뉴 추가 (일괄 원가) ──
    page.click("#addMenu")
    page.wait_for_selector("#menuDialog[open]")
    page.fill("#fName", "김치찌개")
    page.fill("#fCategory", "식사")
    page.fill("#fPrice", "9000")
    page.fill("#fPack", "600")
    page.fill("#fQty", "200")
    page.select_option("#fChannel", "baemin")
    page.click('.seg-b[data-mode="lump"]')
    page.fill("#fLump", "3200")
    page.wait_for_timeout(120)
    ok("미리보기 순이익 표시", "순이익" in page.inner_text("#dlgPreview"), page.inner_text("#dlgPreview"))
    page.click("#dlgSave")
    page.wait_for_timeout(250)
    ok("메뉴 5개로 증가", page.locator("#dashBody tr").count() == 5, page.locator("#dashBody tr").count())
    kimchi = page.locator("#dashBody tr", has_text="김치찌개")
    ok("김치찌개 적자 판정", "적자" in kimchi.inner_text(), kimchi.inner_text().replace("\n", " | "))
    ok("김치찌개 순이익 -357원", "-357" in kimchi.inner_text(), kimchi.inner_text().replace("\n", " | "))
    ok("김치찌개 월 순익 -71,400원", "-71,400" in kimchi.inner_text(), kimchi.inner_text().replace("\n", " | "))

    # 레시피 입력 모드
    page.click("#addMenu")
    page.wait_for_selector("#menuDialog[open]")
    page.fill("#fName", "레시피 테스트")
    page.fill("#fPrice", "5000")
    page.fill("#fQty", "10")
    rows = page.locator(".recipe-row")
    page.fill('.recipe-row[data-i="0"] input[data-f="name"]', "원두")
    page.fill('.recipe-row[data-i="0"] input[data-f="qty"]', "18")
    page.fill('.recipe-row[data-i="0"] input[data-f="unitCost"]', "33")
    page.click("#addItem")
    page.fill('.recipe-row[data-i="1"] input[data-f="name"]', "컵")
    page.fill('.recipe-row[data-i="1"] input[data-f="qty"]', "1")
    page.fill('.recipe-row[data-i="1"] input[data-f="unitCost"]', "120")
    page.wait_for_timeout(150)
    ok("레시피 합계 714원", "714" in page.inner_text("#recipeSum"), page.inner_text("#recipeSum"))
    ok("레시피 미리보기 반영", "순이익" in page.inner_text("#dlgPreview"), page.inner_text("#dlgPreview"))
    page.click("#dlgCancel")
    page.wait_for_timeout(150)
    ok("취소하면 메뉴 그대로 5개", page.locator("#dashBody tr").count() == 5, page.locator("#dashBody tr").count())

    # 삭제
    page.click('#dashBody tr:has-text("김치찌개") [data-edit]')
    page.wait_for_selector("#menuDialog[open]")
    page.click("#dlgDelete")
    page.wait_for_timeout(250)
    ok("삭제 후 메뉴 4개", page.locator("#dashBody tr").count() == 4, page.locator("#dashBody tr").count())

    # 필수 입력 검증
    page.click("#addMenu")
    page.wait_for_selector("#menuDialog[open]")
    page.fill("#fPrice", "3000")
    page.click("#dlgSave")
    page.wait_for_timeout(200)
    ok("이름 없으면 저장 막힘", page.is_visible("#menuDialog[open]"))
    ok("안내 토스트 표시", page.inner_text("#toast").strip() != "", page.inner_text("#toast"))
    page.click("#dlgCancel")

    # ── 적자 경고 → 권장가 적용 ──
    warn = page.locator("#warnList .warn-card", has_text="마라탕")
    ok("권장 최소가 15,800원 표시", "15,800원" in warn.inner_text(), warn.inner_text().replace("\n", " | "))
    warn.locator("[data-raise]").click()
    page.wait_for_timeout(250)
    ok("권장가 적용 후 마라탕 15,800원",
       page.locator("#dashBody tr", has_text="마라탕").inner_text().find("15,800원") >= 0,
       page.locator("#dashBody tr", has_text="마라탕").inner_text().replace("\n", " | "))
    ok("적용 후 적자 0개", page.inner_text("#kpiLoss") == "0", page.inner_text("#kpiLoss"))

    # ── 채널 비교 ──
    page.select_option("#cmpMenu", "m-americano")
    page.wait_for_timeout(150)
    ok("채널 비교 9행", page.locator("#cmpBody tr").count() == 9, page.locator("#cmpBody tr").count())
    first = page.inner_text("#cmpBody tr:first-child")
    ok("아메리카노는 홀이 가장 남음", "홀 매장" in first, first.replace("\n", " | "))
    ok("채널 간 차이 표시", "채널 간 차이" in page.inner_text("#cmpSummary"), page.inner_text("#cmpSummary").replace("\n", " "))

    # ── 시뮬레이터 ──
    page.select_option("#simMenu", "m-donkatsu")
    page.fill("#simDelta", "1000")
    page.wait_for_timeout(150)
    out = page.inner_text("#simOut")
    ok("시뮬레이터 1,000원 인상 반영", "16,000원" in out, out.replace("\n", " | ")[:160])
    ok("월 차이 표시", "월" in out)
    page.fill("#simQty", "-10")
    page.wait_for_timeout(150)
    ok("판매량 -10% 반영", "342" in page.inner_text("#simOut"), page.inner_text("#simOut").replace("\n", " | ")[-90:])
    page.fill("#simQty", "0")
    page.click("#simApply")
    page.wait_for_timeout(250)
    ok("시뮬레이터 가격 적용", "16,000원" in page.locator("#dashBody tr", has_text="돈까스 세트").inner_text(),
       page.locator("#dashBody tr", has_text="돈까스 세트").inner_text().replace("\n", " | "))

    # ── 내보내기 ──
    with page.expect_download() as dl:
        page.click("#exportJson")
    jpath = os.path.join(TMP, "export.json")
    dl.value.save_as(jpath)
    raw = json.loads(open(jpath, encoding="utf-8").read())
    ok("JSON 내보내기 메뉴 4개", len(raw["menus"]) == 4, len(raw["menus"]))
    ok("JSON에 채널 9개", len(raw["channels"]) == 9, len(raw["channels"]))
    ok("JSON에 고정비 포함", raw["shop"]["fixedMonthly"] == 3800000, raw["shop"]["fixedMonthly"])

    with page.expect_download() as dl2:
        page.click("#exportCsv")
    cpath = os.path.join(TMP, "export.csv")
    dl2.value.save_as(cpath)
    ctext = open(cpath, encoding="utf-8-sig").read()
    lines = [l.rstrip("\r") for l in ctext.strip().split("\n")]
    ok("CSV 머리글", lines[0].startswith("메뉴,분류,판매가"), lines[0][:40])
    ok("CSV 행 4+합계", len(lines) == 7, len(lines))
    ok("CSV에 판정 포함", "적자" in ctext or "안전" in ctext)

    # ── 불러오기 ──
    sample = {
        "app": "MenuMargin KR", "version": 1,
        "shop": {"name": "테스트 가게", "fixedMonthly": 2000000, "vatIncluded": True,
                 "avgItemsPerOrder": 1, "targetMargin": 20},
        "channels": raw["channels"],
        "menus": [
            {"id": "t1", "name": "불러온 메뉴A", "category": "음료", "price": 5000, "packaging": 100,
             "monthlyQty": 100, "channelId": "baemin", "mode": "lump", "lumpCost": 1200},
            {"id": "t2", "name": "불러온 메뉴B", "category": "식사", "price": 12000, "packaging": 700,
             "monthlyQty": 50, "channelId": "hall", "mode": "items",
             "items": [{"name": "재료", "qty": 1, "unit": "인분", "unitCost": 4000}]}
        ]
    }
    ipath = os.path.join(TMP, "import.json")
    open(ipath, "w", encoding="utf-8").write(json.dumps(sample, ensure_ascii=False))
    page.set_input_files("#importFile", ipath)
    page.wait_for_timeout(400)
    ok("불러오기 후 메뉴 2개", page.locator("#dashBody tr").count() == 2, page.locator("#dashBody tr").count())
    ok("불러온 목표 마진 20%", page.input_value("#targetMargin") == "20", page.input_value("#targetMargin"))
    ok("불러온 고정비 반영", page.input_value("#fixedMonthly").replace(",", "") == "2000000", page.input_value("#fixedMonthly"))
    ok("불러온 메뉴 이름", "불러온 메뉴A" in page.inner_text("#dashBody"))

    # 깨진 파일 거부
    badp = os.path.join(TMP, "bad.json")
    open(badp, "w", encoding="utf-8").write("{not json")
    page.set_input_files("#importFile", badp)
    page.wait_for_timeout(400)
    ok("깨진 JSON은 거부하고 기존 유지", page.locator("#dashBody tr").count() == 2 and "실패" in page.inner_text("#toast"),
       page.inner_text("#toast"))

    # 샘플 복원
    page.click("#loadSamples")
    page.wait_for_timeout(300)
    ok("샘플 복원 4개", page.locator("#dashBody tr").count() == 4, page.locator("#dashBody tr").count())

    # 빈 상태
    page.click("#clearAll")
    page.wait_for_timeout(300)
    ok("전체 비우면 빈 상태 안내", page.is_visible("#dashEmpty"), page.inner_text("#dashEmpty").replace("\n", " "))
    ok("빈 상태에서 경고 숨김", not page.is_visible("#warnList"))
    page.click("#emptySample")
    page.wait_for_timeout(300)
    ok("빈 상태에서 샘플 복구", page.locator("#dashBody tr").count() == 4)

    # ── 마침표 금지 · 콘솔 에러 ──
    text = page.inner_text("body")
    import re as _re
    bad = _re.findall(r"[가-힣]\s*[.。]", text)
    ok("한국어 문장 끝 마침표 없음", len(bad) == 0, bad[:3])
    page.wait_for_timeout(300)
    ok("콘솔 에러 0건", len(errors) == 0, "; ".join(errors[:3]))
    ok("window.__errors 0건", page.evaluate("window.__errors.length") == 0, page.evaluate("window.__errors"))

    # ── 데스크톱 레이아웃 ──
    ok("데스크톱 가로 넘침 없음",
       page.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 1,
       page.evaluate("document.documentElement.scrollWidth - window.innerWidth"))
    ctx.close()

    # ── 2) 스크린샷용 새 컨텍스트 (샘플 초기 상태) ──
    ctx2 = browser.new_context(viewport={"width": 1440, "height": 1000}, device_scale_factor=2)
    pg = ctx2.new_page()
    pg.goto(BASE + "/", wait_until="load")
    pg.wait_for_timeout(500)
    shot(pg, "01-hero.png")
    shot(pg, "02-dashboard.png", full=True)
    pg.locator("#compare").screenshot(path=os.path.join(SHOTS, "03-channel-compare.png"))
    print("SHOT " + os.path.join(SHOTS, "03-channel-compare.png"))
    pg.locator("#simulator").screenshot(path=os.path.join(SHOTS, "04-simulator.png"))
    print("SHOT " + os.path.join(SHOTS, "04-simulator.png"))
    pg.locator("#warnBlock").screenshot(path=os.path.join(SHOTS, "05-warning.png"))
    print("SHOT " + os.path.join(SHOTS, "05-warning.png"))
    pg.locator("#menuDialog").screenshot(path=os.path.join(SHOTS, "06-empty.png")) if False else None

    # 메뉴 편집 창
    pg.click('#dashBody tr:has-text("마라탕") [data-edit]')
    pg.wait_for_selector("#menuDialog[open]")
    pg.wait_for_timeout(250)
    pg.locator("#menuDialog").screenshot(path=os.path.join(SHOTS, "06-menu-editor.png"))
    print("SHOT " + os.path.join(SHOTS, "06-menu-editor.png"))
    pg.click("#dlgCancel")

    # 모바일
    m = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                            is_mobile=True, has_touch=True)
    mp = m.new_page()
    merr = []
    mp.on("pageerror", lambda e: merr.append(str(e)))
    mp.goto(BASE + "/", wait_until="load")
    mp.wait_for_timeout(400)
    overflow = mp.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    ok("모바일 390px 가로 넘침 없음", overflow <= 1, overflow)
    ok("모바일에서도 메뉴 4개", mp.locator("#dashBody tr").count() == 4)
    ok("모바일 대시보드 카드 폭 맞음",
       mp.evaluate("document.querySelector('#dashboard').scrollWidth - window.innerWidth") <= 1,
       mp.evaluate("document.querySelector('#dashboard').scrollWidth - window.innerWidth"))
    ok("모바일 메뉴 카드에 판정 라벨", mp.locator('#dashBody td[data-l="판정"]').count() == 4,
       mp.locator('#dashBody td[data-l="판정"]').count())
    ok("모바일 콘솔 에러 0건", len(merr) == 0, "; ".join(merr[:2]))
    mp.screenshot(path=os.path.join(SHOTS, "07-mobile.png"))
    print("SHOT " + os.path.join(SHOTS, "07-mobile.png"))
    mp.click("#addMenu")
    mp.wait_for_selector("#menuDialog[open]")
    mp.wait_for_timeout(250)
    mp.screenshot(path=os.path.join(SHOTS, "08-mobile-editor.png"))
    print("SHOT " + os.path.join(SHOTS, "08-mobile-editor.png"))
    ok("모바일 편집창 가로 넘침 없음",
       mp.evaluate("document.querySelector('#menuDialog').scrollWidth - window.innerWidth") <= 1,
       mp.evaluate("document.querySelector('#menuDialog').scrollWidth - window.innerWidth"))
    m.close()
    ctx2.close()
    browser.close()

passed = sum(1 for c in checks if c["pass"])
print("\n" + json.dumps({"total": len(checks), "passed": passed, "failed": len(checks) - passed}, ensure_ascii=False))
sys.exit(0 if passed == len(checks) else 1)
