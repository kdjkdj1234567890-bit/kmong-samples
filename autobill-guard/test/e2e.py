"""AutoBill Guard 실제 브라우저 E2E — Playwright (Chromium)
로컬 http 서버에서 페이지를 열고 콘솔 에러 0, 샘플/커스텀/복사 흐름을 검증한다"""
import os, sys, json
from playwright.sync_api import sync_playwright

BASE = os.environ.get("ABG_BASE", "http://127.0.0.1:8891")
SHOT = os.environ.get("ABG_SHOT", "screenshots/01-diagnosis.png")
checks = []

def ok(name, cond, detail=""):
    checks.append({"check": name, "pass": bool(cond), "detail": detail})
    print(("PASS " if cond else "FAIL ") + name + ((" — " + detail) if detail else ""))
    if not cond:
        raise AssertionError(name + " " + detail)

def money(page, sel):
    return page.inner_text(sel).strip()

with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={"width": 1440, "height": 1100}, device_scale_factor=2)
    ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE)
    page = ctx.new_page()
    errors = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))

    page.goto(BASE + "/", wait_until="load")
    ok("페이지 로드", page.title().startswith("AutoBill Guard"), page.title())
    ok("엔진 전역 로드", page.evaluate("typeof window.ABG === 'object'"))
    ok("초기 빈 상태 안내", page.is_visible("text=아직 진단한 견적이 없어요"))
    ok("진단 버튼 비활성", page.get_by_role("button", name="과잉청구 진단하기").is_disabled())

    # 1) 샘플 1
    page.click('.sample[data-sample="oil"]')
    page.wait_for_selector(".summary .sum-cut b")
    ok("샘플1 행 6개", page.locator(".item-row").count() == 6, str(page.locator(".item-row").count()))
    ok("샘플1 절감액 253,100원", "253,100" in money(page, ".sum-cut b"), money(page, ".sum-cut b"))
    ok("샘플1 청구 합계 434,000원", "434,000" in page.inner_text(".sum-nums"), page.inner_text(".sum-nums"))
    ok("샘플1 과잉 4건", page.locator(".gauge-legend .lg").first.inner_text().strip().endswith("4"))
    ok("첨가제 과잉 태그", page.locator(".issue .tag", has_text="불필요 첨가제").count() >= 3)
    script_text = page.inner_text("#scriptText")
    ok("확인 문구 생성", "확인 요청 항목" in script_text and "감사합니다" in script_text)
    ok("문구에 마침표 종결 없음", not any(l.strip().endswith(".") for l in script_text.split("\n")))

    # 2) 복사 버튼
    page.click("#copyBtn")
    page.wait_for_selector("#copyBtn.done")
    clip = page.evaluate("navigator.clipboard.readText()")
    ok("클립보드 복사 내용 일치", clip.strip() == script_text.strip(), "len=%d" % len(clip))
    ok("복사 완료 표시", "복사됨" in page.inner_text("#copyBtn"))

    # 3) 커스텀 항목 추가
    page.click("#addRow")
    idx = page.locator(".item-row").count() - 1
    page.fill(f'.item-row input[data-i="{idx}"][data-f="name"]', "미션오일 교환")
    page.fill(f'.item-row input[data-i="{idx}"][data-f="parts"]', "250000")
    page.fill(f'.item-row input[data-i="{idx}"][data-f="labor"]', "90000")
    page.click("#run")
    page.wait_for_selector(".summary .sum-cut b")
    ok("커스텀 행 반영 청구액", "774,000" in page.inner_text(".sum-nums"), page.inner_text(".sum-nums"))
    ok("커스텀 항목 과다 부품가 적발", page.locator(".issue", has_text="미션오일 교환").count() >= 1)
    ok("커스텀 절감액 합산", "353,600" in money(page, ".sum-cut b"), money(page, ".sum-cut b"))

    # 4) 샘플 2 (SUV)
    page.click('.sample[data-sample="brake"]')
    page.wait_for_selector(".summary .sum-cut b")
    ok("샘플2 SUV 기준 적용", "SUV" in page.inner_text("#resultMeta"), page.inner_text("#resultMeta"))
    ok("샘플2 절감액 425,000원", "425,000" in money(page, ".sum-cut b"), money(page, ".sum-cut b"))
    ok("중복 공임 태그", page.locator(".issue .tag", has_text="중복 공임").count() >= 1)
    page.screenshot(path=SHOT, full_page=True)

    # 5) 샘플 3 (하체 중복)
    page.click('.sample[data-sample="suspension"]')
    page.wait_for_selector(".summary .sum-cut b")
    ok("샘플3 절감액 132,000원", "132,000" in money(page, ".sum-cut b"), money(page, ".sum-cut b"))
    ok("샘플3 과잉 4건", page.locator(".issue.lv-over").count() == 4, str(page.locator(".issue.lv-over").count()))

    # 6) 비교 기준 변경 → 재진단
    before = money(page, ".sum-cut b")
    page.click('#venuePills .pill[data-venue="dealer"]')
    page.wait_for_selector(".summary .sum-cut b")
    after = money(page, ".sum-cut b")
    ok("서비스센터 기준 시 절감액 감소", before != after, before + " → " + after)
    page.click('#venuePills .pill[data-venue="general"]')

    # 7) 모바일 레이아웃
    page.set_viewport_size({"width": 390, "height": 844})
    page.wait_for_timeout(150)
    overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    ok("모바일 가로 넘침 없음", overflow <= 1, "overflow=%d" % overflow)
    page.set_viewport_size({"width": 1440, "height": 1100})

    # 8) 콘솔 에러 0
    page.wait_for_timeout(300)
    ok("콘솔 에러 0건", len(errors) == 0, "; ".join(errors[:3]))
    ok("window.__errors 0건", page.evaluate("window.__errors.length") == 0, str(page.evaluate("window.__errors")))

    browser.close()

print("\n" + json.dumps({"total": len(checks), "passed": sum(1 for c in checks if c["pass"])}, ensure_ascii=False))
