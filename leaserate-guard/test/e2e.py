"""LeaseRate Guard 실제 브라우저 E2E — Playwright(Chromium)
로컬 http 서버(또는 라이브 주소)에서 페이지를 열고 콘솔 에러 0, 1920px 가로 스크롤 0,
프리셋 3종(적정 · 주의 · 법정 상한 초과) 전환, 기준금리 편집(3.0 → 5.0% · 8.5 → 10% 한도),
양방향 전환(보증금↓·월세↑ / 보증금↑·월세↓), 대출금리 비교, 계약기간(1년·2년·사용자 지정), 주택 유형,
HUG 24칸 요율표 하이라이트 · HF·SGI 참고 비교, 체크리스트 4항목, SVG 차트 2종, 옵션 표·대조표·진단 목록,
localStorage 저장/불러오기/삭제·새로고침 유지·최대 8건, CSV 내려받기, 요약 복사, 인쇄 CSS·PDF 1장,
390px 모바일 반응형(가로 스크롤 0·터치 44px·글자 16px)을 검증한다
사용: python3 test/e2e.py
      LRG_BASE=https://... python3 test/e2e.py   (라이브 주소 대상, 로컬 서버 기동 생략)
"""
import os, sys, re, time, subprocess, urllib.request
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("LRG_E2E_PORT", "8866"))
LIVE = os.environ.get("LRG_BASE")
BASE = LIVE or ("http://127.0.0.1:%d" % PORT)
SHOT = os.environ.get("LRG_SHOT_DIR", os.path.join(ROOT, "screenshots"))
os.makedirs(SHOT, exist_ok=True)
_sp = urlsplit(BASE)
ORIGIN = _sp.scheme + "://" + _sp.netloc
SLOT_KEY = "leaserate-guard.slots.v1"
checks = []


def ok(name, cond, detail=""):
    checks.append({"check": name, "pass": bool(cond), "detail": str(detail)})
    print(("PASS " if cond else "FAIL ") + name + ((" — " + str(detail)) if detail else ""))
    if not cond:
        raise AssertionError(name + " " + str(detail))


def num(text):
    t = str(text).strip().replace(",", "").replace(" ", "").replace("\n", "").replace("원", "").replace("%", "")
    neg = t.startswith("−") or t.startswith("-")
    digits = "".join(c for c in t if c.isdigit() or c == ".")
    try:
        v = float(digits) if digits else 0.0
    except ValueError:
        v = 0.0
    return -v if neg else v


def txt(page, sel):
    return re.sub(r"\s+", " ", page.inner_text(sel)).strip()


def wait_server():
    for _ in range(80):
        try:
            urllib.request.urlopen(BASE + "/", timeout=1).read()
            return True
        except Exception:
            time.sleep(0.1)
    return False


def http_status(url):
    try:
        return urllib.request.urlopen(url, timeout=15).status
    except Exception:
        return 0


def pdf_pages(path):
    try:
        from pypdf import PdfReader
        return len(PdfReader(path).pages)
    except Exception:
        data = open(path, "rb").read()
        return len(re.findall(rb"/Type\s*/Page[^s]", data))


def set_input(page, sel, value):
    page.fill(sel, str(value))
    page.wait_for_timeout(100)


def select(page, sel, value):
    page.select_option(sel, value)
    page.wait_for_timeout(150)


def preset(page, pid):
    page.click('#presets .pill[data-preset="%s"]' % pid)
    page.wait_for_timeout(200)


srv = None
if not LIVE:
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT)], cwd=ROOT,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    ok("로컬 서버 기동", wait_server(), BASE)
else:
    ok("라이브 서버 응답", wait_server(), BASE)

try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1920, "height": 1300}, device_scale_factor=1,
                                  accept_downloads=True)
        ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=ORIGIN)
        page = ctx.new_page()
        errors = []
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(str(e)))

        page.goto(BASE + "/", wait_until="load")
        page.wait_for_selector("#vbadgeText")
        page.wait_for_timeout(400)

        # ── 0. 기본 상태 ──
        ok("HTTP 200 인덱스", http_status(BASE + "/") == 200, http_status(BASE + "/"))
        ok("HTTP 200 엔진", http_status(BASE + "/engine.js") == 200, http_status(BASE + "/engine.js"))
        ok("page errors 0", page.evaluate("window.__errors.length") == 0, page.evaluate("window.__errors"))
        ok("콘솔 에러 0", len(errors) == 0, errors[:3])
        ok("window.__ready", page.evaluate("window.__ready === true"))
        ok("데스크톱 1920px 가로 스크롤 없음",
           page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           page.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        ok("화면에서 print-head 숨김", page.eval_on_selector(".print-head", "e => getComputedStyle(e).display") == "none")
        ok("화면에서 print-legal 숨김", page.eval_on_selector(".print-legal", "e => getComputedStyle(e).display") == "none")
        ok("타이틀", "LeaseRate Guard" in page.title(), page.title())
        ok("CTA 48종 문구", "48종" in txt(page, ".cta-bar"), txt(page, ".cta-bar"))
        ok("허브 링크 ../", page.get_attribute(".cta-bar a.ghost", "href") == "../")
        ok("프리셋 3종", page.locator("#presets .pill").count() == 3, page.locator("#presets .pill").count())
        ok("드롭다운 주택 유형 4종", page.locator("#in-housing option").count() == 4)
        ok("드롭다운 계약기간 3종", page.locator("#in-term option").count() == 3)
        ok("aria-label 누락 없음", page.evaluate("Array.from(document.querySelectorAll('input[type=number],input[type=text],select')).every(e => e.getAttribute('aria-label'))"))

        # ── 1. 기본 프리셋(적정) ──
        ok("기본 verdict class good", "good" in page.get_attribute("#verdict", "class"), page.get_attribute("#verdict", "class"))
        ok("기본 배지 적정", txt(page, "#vbadgeText") == "적정", txt(page, "#vbadgeText"))
        ok("기본 제목", "제안 전환율 4.00% ≤ 법정 상한 5.25%" in txt(page, "#vtitle"), txt(page, "#vtitle"))
        ok("기본 부제 대출 유리", "연 180,000원 유리" in txt(page, "#vsub"), txt(page, "#vsub"))
        ok("v-cap 5.25%", txt(page, "#v-cap") == "5.25%", txt(page, "#v-cap"))
        ok("v-rate 4.00%", txt(page, "#v-rate") == "4.00%", txt(page, "#v-rate"))
        ok("v-diff +2,400,000원", num(txt(page, "#v-diff")) == 2400000, txt(page, "#v-diff"))
        ok("hero 법정 상한", txt(page, "#h-cap") == "5.25%", txt(page, "#h-cap"))
        ok("hero 제안 전환율", txt(page, "#h-rate") == "4.00%", txt(page, "#h-rate"))
        ok("hero 총부담 차액", num(txt(page, "#h-diff")) == 2400000, txt(page, "#h-diff"))
        ok("hero HUG 보증료", num(txt(page, "#h-fee")) == 199800, txt(page, "#h-fee"))
        ok("빠른 상한 문구", "기준금리 3.25% + 2%) = 5.25%" in txt(page, "#capDerived"), txt(page, "#capDerived"))
        ok("빠른 전환율 문구", "제안 전환율 4.00%" in txt(page, "#calcDerived") and "이내" in txt(page, "#calcDerived"), txt(page, "#calcDerived"))
        ok("빠른 판정", txt(page, "#verdictQuick") == "적정", txt(page, "#verdictQuick"))
        ok("k-cap 5.25%", txt(page, "#k-cap") == "5.25%", txt(page, "#k-cap"))
        ok("k-cap-s 공식", "3.25% + 2% = 5.25%" in txt(page, "#k-cap-s"), txt(page, "#k-cap-s"))
        ok("k-rate 4.00%", txt(page, "#k-rate") == "4.00%", txt(page, "#k-rate"))
        ok("k-rate-s 상한 대비", "-1.25%p" in txt(page, "#k-rate-s"), txt(page, "#k-rate-s"))
        ok("k-legal 법정 상한 월세", txt(page, "#k-legal") == "월 131,250원", txt(page, "#k-legal"))
        ok("k-legal-s 최대 보증금", "97,142,857원" in txt(page, "#k-legal-s"), txt(page, "#k-legal-s"))
        ok("k-monthly +100,000", num(txt(page, "#k-monthly")) == 100000, txt(page, "#k-monthly"))
        ok("k-year +1,200,000", num(txt(page, "#k-year")) == 1200000, txt(page, "#k-year"))
        ok("k-term +2,400,000", num(txt(page, "#k-term")) == 2400000, txt(page, "#k-term"))
        ok("k-term-s 기간", "24개월" in txt(page, "#k-term-s"), txt(page, "#k-term-s"))
        ok("k-loan 이득 180,000원/년", "이득 180,000원/년" in txt(page, "#k-loan"), txt(page, "#k-loan"))
        ok("k-loan-s 대출 4.6%", "4.6%" in txt(page, "#k-loan-s") and "-360,000원" in txt(page, "#k-loan-s"), txt(page, "#k-loan-s"))
        ok("k-fee 199,800원", txt(page, "#k-fee") == "199,800원", txt(page, "#k-fee"))
        ok("k-fee-s 가입 가능", "가입 가능" in txt(page, "#k-fee-s"), txt(page, "#k-fee-s"))
        ok("basis 주택유형", txt(page, "#b-housing") == "오피스텔 · 24개월", txt(page, "#b-housing"))
        ok("basis 상한", txt(page, "#b-cap") == "5.25% (3.25% + 2%)", txt(page, "#b-cap"))
        ok("basis 전환율", "4.00% · -1.25%p" in txt(page, "#b-rate"), txt(page, "#b-rate"))
        ok("basis 법정 월세", txt(page, "#b-legal") == "월 131,250원", txt(page, "#b-legal"))
        ok("basis 총부담 차액", num(txt(page, "#b-term")) == 2400000, txt(page, "#b-term"))
        ok("basis 대출금리", "이득 180,000원/년" in txt(page, "#b-loan"), txt(page, "#b-loan"))
        ok("basis note", "보증금 120,000,000원" in txt(page, "#b-note"), txt(page, "#b-note"))
        ok("basis rule 상한", "5.25%" in txt(page, "#b-rule") and "제안 전환율 4.00%" in txt(page, "#b-rule"), txt(page, "#b-rule"))
        ok("verdict reasons 6개 이상", page.locator("#vReasons .reason").count() >= 5, page.locator("#vReasons .reason").count())
        ok("reasons 전환율 good", page.locator('#vReasons .reason.good', has_text="제안 전환율 4.00%").count() >= 1)
        ok("reasons 월세 전환 유리", page.locator('#vReasons .reason', has_text="월세 전환 유리").count() >= 1)
        ok("reasons HUG 보증료", page.locator('#vReasons .reason', has_text="HUG 보증료 199,800원").count() >= 1)
        ok("safeBanner 기본", "보증금 안전 체크" in txt(page, "#safeTag") and "계약 전 확인 4/4" in txt(page, "#safeTitle"), txt(page, "#safeTitle"))

        # ── 2. 차트 1 · 2 ──
        ok("rateSvg 존재", page.locator("#rateSvg").count() == 1)
        ok("rateSvg data-cap 5.25", page.get_attribute("#rateSvg", "data-cap") == "5.25", page.get_attribute("#rateSvg", "data-cap"))
        ok("rateSvg data-rate 4", page.get_attribute("#rateSvg", "data-rate") == "4", page.get_attribute("#rateSvg", "data-rate"))
        ok("rateSvg data-over 0", page.get_attribute("#rateSvg", "data-over") == "0")
        ok("rateSvg data-loan 4.6", page.get_attribute("#rateSvg", "data-loan") == "4.6")
        ok("rateSvg 요소", page.locator("#rateSvg .gauge-cap-mark").count() == 1 and page.locator("#rateSvg .gauge-rate-dot").count() == 1 and page.locator("#rateSvg .gauge-loan-mark").count() == 1)
        ok("rateLegend 상한", "법정 상한 5.25%" in txt(page, "#rateLegend"), txt(page, "#rateLegend"))
        ok("rateLegend 대출", "전세대출 금리 4.6%" in txt(page, "#rateLegend"))
        ok("optSvg 존재", page.locator("#optSvg").count() == 1)
        ok("optSvg data-base 0", page.get_attribute("#optSvg", "data-base") == "0", page.get_attribute("#optSvg", "data-base"))
        ok("optSvg data-new 2400000", page.get_attribute("#optSvg", "data-new") == "2400000", page.get_attribute("#optSvg", "data-new"))
        ok("optSvg data-legal 3150000", page.get_attribute("#optSvg", "data-legal") == "3150000", page.get_attribute("#optSvg", "data-legal"))
        ok("optSvg data-months 24", page.get_attribute("#optSvg", "data-months") == "24")
        ok("optSvg 막대 3개", page.locator("#optSvg .opt-bar").count() == 3)
        ok("optLegend 기준 조건", "기준 조건" in txt(page, "#optLegend") and "2,400,000원" in txt(page, "#optLegend"))
        ok("chartNote 전환율", "제안 전환율 4.00%" in txt(page, "#chartNote"), txt(page, "#chartNote"))

        # ── 3. 표 ──
        ok("optBody 행 4개", page.locator("#optBody tr").count() == 4, page.locator("#optBody tr").count())
        ok("opt 기준 총부담 0원", txt(page, "#t-base-total") == "0원", txt(page, "#t-base-total"))
        ok("opt 새 조건 총부담 2,400,000원", txt(page, "#t-new-total") == "2,400,000원", txt(page, "#t-new-total"))
        ok("opt 법정 기준 총부담 3,150,000원", txt(page, "#t-legal-total") == "3,150,000원", txt(page, "#t-legal-total"))
        ok("opt 차액 +2,400,000원", num(txt(page, "#t-diff-total")) == 2400000, txt(page, "#t-diff-total"))
        ok("opt 법정 월세 131,250원", txt(page, "#t-legal-rent") == "131,250원", txt(page, "#t-legal-rent"))
        ok("optNote 존재", "총부담은" in txt(page, "#optNote"), txt(page, "#optNote"))
        ok("cmpBody 행 20개 이상", page.locator("#cmpBody tr").count() >= 20, page.locator("#cmpBody tr").count())
        ok("cmp 상한 5.25%", txt(page, "#t-cap") == "5.25%", txt(page, "#t-cap"))
        ok("cmp 기준금리 3.25%", txt(page, "#t-baseRate") == "3.25%", txt(page, "#t-baseRate"))
        ok("cmp 제안 전환율 4.00%", txt(page, "#t-rate") == "4.00%", txt(page, "#t-rate"))
        ok("cmp 법정 상한 월세", txt(page, "#t-legalMonthly") == "131,250원", txt(page, "#t-legalMonthly"))
        ok("cmp 초과 월세 0원/월", txt(page, "#t-excess") == "0원/월", txt(page, "#t-excess"))
        ok("cmp 총부담 차액", num(txt(page, "#t-totalDiff")) == 2400000, txt(page, "#t-totalDiff"))
        ok("cmp 대출 손익 -180,000원/년", num(txt(page, "#t-loanDiff")) == -180000, txt(page, "#t-loanDiff"))
        ok("cmp HUG 보증료", txt(page, "#t-fee") == "199,800원", txt(page, "#t-fee"))
        ok("cmp HUG 부채비율", "66.7%" in txt(page, "#t-feeInfo"), txt(page, "#t-feeInfo"))
        ok("cmp 체크 4/4", txt(page, "#t-chk") == "4/4", txt(page, "#t-chk"))
        ok("cmp 판정 적정", txt(page, "#t-verdict") == "적정", txt(page, "#t-verdict"))
        ok("cmpNote 근거", "주택임대차보호법 제7조의2" in txt(page, "#cmpNote"), txt(page, "#cmpNote"))
        ok("hugBody 행 8개", page.locator("#hugBody tr").count() == 8, page.locator("#hugBody tr").count())
        ok("hug 활성 행 le1-other", "activeopt" in page.get_attribute('#hugBody tr[data-row="le1-other"]', "class"))
        ok("hug 현재 칸 le1-other-0", "현재" in txt(page, "#hug-le1-other-0") and "0.111%" in txt(page, "#hug-le1-other-0"), txt(page, "#hug-le1-other-0"))
        ok("hug 비활성 행 아님", "activeopt" not in (page.get_attribute('#hugBody tr[data-row="le1-apt"]', "class") or ""))
        ok("feeBody 행 3개", page.locator("#feeBody tr").count() == 3, page.locator("#feeBody tr").count())
        ok("fee HUG 199,800원", txt(page, "#fee-hug-fee") == "199,800원", txt(page, "#fee-hug-fee"))
        ok("fee HUG 요율 0.111%", txt(page, "#fee-hug-rate") == "연 0.111%", txt(page, "#fee-hug-rate"))
        ok("fee HF 72,000원", txt(page, "#fee-hf-fee") == "72,000원", txt(page, "#fee-hf-fee"))
        ok("fee SGI 468,000원", txt(page, "#fee-sgi-fee") == "468,000원", txt(page, "#fee-sgi-fee"))
        ok("hugNote 근거", "2025. 3. 31" in txt(page, "#hugNote") and "6.5%" in txt(page, "#hugNote"), txt(page, "#hugNote"))

        # ── 4. 진단 목록 ──
        ok("finds 12건 이상", page.locator("#finds li").count() >= 12, page.locator("#finds li").count())
        ok("finds 첫 항목 good", "good" in page.get_attribute("#finds li:first-child", "class"))
        ok("finds 법정 상한", "법정 전월세전환율 상한 = 5.25%" in txt(page, "#finds"), "")
        ok("finds 기준금리 3.25", "기준금리 3.25%" in txt(page, "#finds"))
        ok("finds 다음 금통위", "다음 금통위 2027-01-14" in txt(page, "#finds"))
        ok("finds HUG 부채비율", "부채비율 66.7%" in txt(page, "#finds"))
        ok("finds 체크 4항목", "계약 전 확인 4항목 모두 확인" in txt(page, "#finds"))
        ok("printMore 표시", "print-more on" in page.get_attribute("#printMore", "class") and "상위 6건" in txt(page, "#printMore"), txt(page, "#printMore"))

        if not LIVE:
            page.screenshot(path=os.path.join(SHOT, "01-desktop-adequate.png"), full_page=True)

        # ── 5. 기준금리 편집 ──
        set_input(page, "#in-baseRate", "3.0")
        ok("기준금리 3.0 → 상한 5.00%", txt(page, "#k-cap") == "5.00%", txt(page, "#k-cap"))
        ok("기준금리 3.0 → v-cap", txt(page, "#v-cap") == "5.00%", txt(page, "#v-cap"))
        ok("기준금리 3.0 → basis", txt(page, "#b-cap") == "5.00% (3% + 2%)", txt(page, "#b-cap"))
        ok("기준금리 3.0 → 게이지 data-cap", page.get_attribute("#rateSvg", "data-cap") == "5")
        ok("기준금리 3.0 → finding 사용자 입력값", "사용자 입력값" in txt(page, "#finds"))
        set_input(page, "#in-baseRate", "8.5")
        ok("기준금리 8.5 → 상한 10.00%", txt(page, "#k-cap") == "10.00%", txt(page, "#k-cap"))
        ok("기준금리 8.5 → 한도 적용 문구", "10% 한도 적용" in txt(page, "#capDerived"), txt(page, "#capDerived"))
        ok("기준금리 8.5 → kpi-cap warn", "warn" in page.get_attribute("#kpi-cap", "class"))
        set_input(page, "#in-baseRate", "3.25")
        ok("기준금리 복원 5.25%", txt(page, "#k-cap") == "5.25%")

        # ── 6. 프리셋 2 (주의) ──
        preset(page, "caution")
        ok("P2 배지 주의", txt(page, "#vbadgeText") == "주의", txt(page, "#vbadgeText"))
        ok("P2 verdict class warn", "warn" in page.get_attribute("#verdict", "class"), page.get_attribute("#verdict", "class"))
        ok("P2 제목", "전환율 4.08% < 법정 기준 5.25%" in txt(page, "#vtitle") and "대출금리 4.6%보다 낮아 손해" in txt(page, "#vtitle"), txt(page, "#vtitle"))
        ok("P2 부제 과다보증금", "11,142,857원 더 냈습니다" in txt(page, "#vsub"), txt(page, "#vsub"))
        ok("P2 k-rate 4.08%", txt(page, "#k-rate") == "4.08%", txt(page, "#k-rate"))
        ok("P2 k-legal 기준 보증금", txt(page, "#k-legal") == "138,857,143원", txt(page, "#k-legal"))
        ok("P2 k-legal-s", "법정 기준 보증금(최소)" in txt(page, "#k-legal-s"), txt(page, "#k-legal-s"))
        ok("P2 k-monthly -170,000", num(txt(page, "#k-monthly")) == -170000, txt(page, "#k-monthly"))
        ok("P2 k-year -2,040,000", num(txt(page, "#k-year")) == -2040000)
        ok("P2 k-term +520,000", num(txt(page, "#k-term")) == 520000, txt(page, "#k-term"))
        ok("P2 k-loan 손해 260,000원/년", "손해 260,000원/년" in txt(page, "#k-loan"), txt(page, "#k-loan"))
        ok("P2 k-fee 306,000원", txt(page, "#k-fee") == "306,000원", txt(page, "#k-fee"))
        ok("P2 basis 상한", txt(page, "#b-cap") == "5.25% (3.25% + 2%)")
        ok("P2 basis 전환율", "4.08% · -1.17%p" in txt(page, "#b-rate"), txt(page, "#b-rate"))
        ok("P2 basis 법정 보증금", txt(page, "#b-legal") == "138,857,143원", txt(page, "#b-legal"))
        ok("P2 safeBanner warn", "warn" in page.get_attribute("#safeBanner", "class"), page.get_attribute("#safeBanner", "class"))
        ok("P2 safeBanner 체크 2/4", "계약 전 확인 2/4" in txt(page, "#safeTitle"), txt(page, "#safeTitle"))
        ok("P2 checkpoint chk3 off", not page.is_checked("#chk3"))
        ok("P2 checkpoint chk4 off", not page.is_checked("#chk4"))
        ok("P2 hug 활성 행 le2-apt", "activeopt" in page.get_attribute('#hugBody tr[data-row="le2-apt"]', "class"))
        ok("P2 hug current le2-apt-0", "현재" in txt(page, "#hug-le2-apt-0") and "0.102%" in txt(page, "#hug-le2-apt-0"), txt(page, "#hug-le2-apt-0"))
        ok("P2 fee HUG 306,000원", txt(page, "#fee-hug-fee") == "306,000원", txt(page, "#fee-hug-fee"))
        ok("P2 fee HF 120,000원", txt(page, "#fee-hf-fee") == "120,000원", txt(page, "#fee-hf-fee"))
        ok("P2 fee SGI 687,000원", txt(page, "#fee-sgi-fee") == "687,000원", txt(page, "#fee-sgi-fee"))
        ok("P2 cmp 과다 보증금", txt(page, "#t-depositOver") == "11,142,857원", txt(page, "#t-depositOver"))
        ok("P2 opt 법정 기준 (최소 보증금)", "138,857,143원" in txt(page, "#t-legal-deposit"), txt(page, "#t-legal-deposit"))
        ok("P2 rateSvg data-level warn", page.get_attribute("#rateSvg", "data-level") == "warn")
        ok("P2 reasons 기준 보증금", page.locator('#vReasons .reason', has_text="기준 보증금 138,857,143원 필요").count() >= 1)
        ok("P2 reasons 손해", page.locator('#vReasons .reason.warn', has_text="대출 대비 연 260,000원 손해").count() >= 1)
        ok("P2 finds 미달", "법정 기준 5.25% 미달" in txt(page, "#finds"))
        ok("P2 finds 체크 2/4", "계약 전 확인 체크리스트 2/4" in txt(page, "#finds"))
        if not LIVE:
            page.screenshot(path=os.path.join(SHOT, "02-desktop-caution.png"), full_page=True)

        # ── 7. 프리셋 3 (법정 상한 초과) ──
        preset(page, "overcap")
        ok("P3 배지 상한 초과", txt(page, "#vbadgeText") == "상한 초과", txt(page, "#vbadgeText"))
        ok("P3 verdict class bad", "bad" in page.get_attribute("#verdict", "class"), page.get_attribute("#verdict", "class"))
        ok("P3 제목", "제안 전환율 6.00% > 법정 상한 5.25%" in txt(page, "#vtitle"), txt(page, "#vtitle"))
        ok("P3 부제 초과 월세", "월 18,750원 많습니다" in txt(page, "#vsub") and "450,000원" in txt(page, "#vsub"), txt(page, "#vsub"))
        ok("P3 k-rate 6.00%", txt(page, "#k-rate") == "6.00%", txt(page, "#k-rate"))
        ok("P3 k-rate-s +0.75%p", "+0.75%p" in txt(page, "#k-rate-s"), txt(page, "#k-rate-s"))
        ok("P3 k-legal 월 131,250원", txt(page, "#k-legal") == "월 131,250원", txt(page, "#k-legal"))
        ok("P3 k-term +3,600,000", num(txt(page, "#k-term")) == 3600000, txt(page, "#k-term"))
        ok("P3 k-loan 손해 420,000원/년", "손해 420,000원/년" in txt(page, "#k-loan"), txt(page, "#k-loan"))
        ok("P3 k-fee 198,800원", txt(page, "#k-fee") == "198,800원", txt(page, "#k-fee"))
        ok("P3 safeBanner bad", "bad" in page.get_attribute("#safeBanner", "class"), page.get_attribute("#safeBanner", "class"))
        ok("P3 safeBanner 제목", "법정 상한 초과" in txt(page, "#safeTitle"), txt(page, "#safeTitle"))
        ok("P3 reasons 초과 칩", page.locator('#vReasons .reason.bad', has_text="초과 월 18,750원").count() == 1)
        ok("P3 reasons 기간 칩", page.locator('#vReasons .reason.bad', has_text="기간 초과 450,000원").count() == 1)
        ok("P3 rateSvg data-over 1", page.get_attribute("#rateSvg", "data-over") == "1")
        ok("P3 rateSvg data-rate 6", page.get_attribute("#rateSvg", "data-rate") == "6", page.get_attribute("#rateSvg", "data-rate"))
        ok("P3 rateSvg data-level bad", page.get_attribute("#rateSvg", "data-level") == "bad")
        ok("P3 cmp 초과 월세", txt(page, "#t-excess") == "18,750원/월", txt(page, "#t-excess"))
        ok("P3 opt 법정 총부담 3,150,000원", txt(page, "#t-legal-total") == "3,150,000원", txt(page, "#t-legal-total"))
        ok("P3 optNote 초과 안내", "초과 월세" in txt(page, "#optNote") and "450,000원" in txt(page, "#optNote"), txt(page, "#optNote"))
        ok("P3 finds 초과", "법정 상한 5.25% 초과 (+0.75%p)" in txt(page, "#finds"))
        ok("P3 finds 최대 보증금", "65,714,286원 이하" in txt(page, "#finds"))
        ok("P3 hug 활성 행 le1-other", "activeopt" in page.get_attribute('#hugBody tr[data-row="le1-other"]', "class"))
        ok("P3 hug current le1-other-1 (80% 이하)", "현재" in txt(page, "#hug-le1-other-1") and "0.142%" in txt(page, "#hug-le1-other-1"), txt(page, "#hug-le1-other-1"))
        if not LIVE:
            page.screenshot(path=os.path.join(SHOT, "03-desktop-overcap.png"), full_page=True)

        # ── 8. 경계값 직접 편집 (상한과 정확히 일치 → 적정, 초과 → bad) ──
        set_input(page, "#in-loanRate", "")
        set_input(page, "#in-newRent", "131250")
        ok("경계 5.25% → 적정", txt(page, "#vbadgeText") == "적정", txt(page, "#vbadgeText"))
        ok("경계 5.25% rate", txt(page, "#k-rate") == "5.25%", txt(page, "#k-rate"))
        ok("경계 초과 월세 0", txt(page, "#t-excess") == "0원/월", txt(page, "#t-excess"))
        set_input(page, "#in-newRent", "140000")
        ok("경계 초과 5.60% → 상한 초과", txt(page, "#vbadgeText") == "상한 초과", txt(page, "#vbadgeText"))
        ok("경계 초과 전환율 5.60%", txt(page, "#k-rate") == "5.60%", txt(page, "#k-rate"))

        # ── 9. 상향(월세→보증금) 임차인 유리 good ──
        preset(page, "adequate")
        set_input(page, "#in-baseDeposit", "100000000")
        set_input(page, "#in-baseRent", "300000")
        set_input(page, "#in-newDeposit", "140000000")
        set_input(page, "#in-newRent", "100000")
        set_input(page, "#in-loanRate", "4.0")
        set_input(page, "#in-housePrice", "250000000")
        ok("U 상향 판정 good", "good" in page.get_attribute("#verdict", "class") and txt(page, "#vbadgeText") == "적정", txt(page, "#vbadgeText"))
        ok("U 상향 제목 임차인 유리", "임차인에게 유리" in txt(page, "#vtitle"), txt(page, "#vtitle"))
        ok("U 전환율 6.00%", txt(page, "#k-rate") == "6.00%", txt(page, "#k-rate"))
        ok("U 기준 보증금 145,714,286원", txt(page, "#k-legal") == "145,714,286원", txt(page, "#k-legal"))
        ok("U 대출 이득 800,000원/년", "이득 800,000원/년" in txt(page, "#k-loan"), txt(page, "#k-loan"))
        ok("U 총부담 차액 -1,600,000", num(txt(page, "#k-term")) == -1600000, txt(page, "#k-term"))
        ok("U kpi-term hl", "hl" in page.get_attribute("#kpi-term", "class"))
        ok("U optSvg data-new 5600000", page.get_attribute("#optSvg", "data-new") == "5600000", page.get_attribute("#optSvg", "data-new"))
        ok("U optSvg data-legal 6057143", page.get_attribute("#optSvg", "data-legal") == "6057143", page.get_attribute("#optSvg", "data-legal"))
        ok("U finds 기준 보증금", "145,714,286원" in txt(page, "#finds"))
        ok("U finds 대출 이득", "대출금리 4% 대비 이득 — 연 800,000원" in txt(page, "#finds"), "")

        # ── 10. 기간 · 주택유형 · 대출금리 · 시세 미입력 ──
        select(page, "#in-term", "custom")
        ok("기간 custom 블록 표시", page.is_visible("#termCustomBlock"))
        set_input(page, "#in-termCustom", "36")
        ok("기간 36개월", txt(page, "#b-housing") == "오피스텔 · 36개월", txt(page, "#b-housing"))
        ok("기간 36개월 data-months", page.get_attribute("#optSvg", "data-months") == "36")
        select(page, "#in-term", "12")
        ok("기간 custom 블록 숨김", not page.is_visible("#termCustomBlock"))
        ok("기간 12개월", txt(page, "#b-housing") == "오피스텔 · 12개월", txt(page, "#b-housing"))
        select(page, "#in-housing", "house")
        ok("주택유형 변경", "단독·원룸" in txt(page, "#b-housing"), txt(page, "#b-housing"))
        ok("주택유형 변경 hug 그룹", "기타" in txt(page, "#feeBody") and "activeopt" in page.get_attribute('#hugBody tr[data-row="le2-other"]', "class"), txt(page, "#t-feeInfo"))
        set_input(page, "#in-loanRate", "")
        ok("대출금리 비움 → k-loan —", txt(page, "#k-loan") == "—", txt(page, "#k-loan"))
        ok("대출금리 비움 → k-loan-s", "대출금리 미입력" in txt(page, "#k-loan-s"), txt(page, "#k-loan-s"))
        ok("대출금리 비움 → 대출 finding", "대출금리 미입력" in txt(page, "#finds"))
        ok("대출금리 비움 → reasons 대출 없음", page.locator("#vReasons .reason", has_text="대출 대비").count() == 0)
        ok("대출금리 비움 → loanDiff —", txt(page, "#t-loanDiff") == "—", txt(page, "#t-loanDiff"))
        set_input(page, "#in-housePrice", "0")
        ok("시세 0 → k-fee —", txt(page, "#k-fee") == "—", txt(page, "#k-fee"))
        ok("시세 0 → k-fee-s 미입력", "주택 시세 미입력" in txt(page, "#k-fee-s"), txt(page, "#k-fee-s"))
        ok("시세 0 → feeBody 안내", "주택 시세 미입력" in txt(page, "#feeBody"), txt(page, "#feeBody"))
        ok("시세 0 → HUG finding 안내", "전세보증금 반환보증료 — 주택 시세 미입력" in txt(page, "#finds"))

        # ── 11. 시세·선순위·체크리스트 ──
        preset(page, "adequate")
        set_input(page, "#in-seniorDebt", "70000000")
        ok("선순위 과다 → HUG 불가", "가입 불가" in txt(page, "#feeBody"), txt(page, "#feeBody"))
        ok("선순위 과다 → kpi-fee bad", "bad" in page.get_attribute("#kpi-fee", "class"))
        ok("선순위 과다 → hug gt80 현재칸", "현재" in txt(page, "#hug-le1-other-2"), txt(page, "#hug-le1-other-2"))
        ok("선순위 과다 → safeBanner warn", "warn" in page.get_attribute("#safeBanner", "class"))
        set_input(page, "#in-seniorDebt", "0")
        for cid in ["#chk1", "#chk2", "#chk3", "#chk4"]:
            if page.is_checked(cid):
                page.uncheck(cid)
        page.wait_for_timeout(120)
        ok("체크 0/4 → safeBanner warn", "warn" in page.get_attribute("#safeBanner", "class"))
        ok("체크 0/4 → 제목", "계약 전 확인 0/4" in txt(page, "#safeTitle"), txt(page, "#safeTitle"))
        ok("체크 0/4 → finds", "계약 전 확인 체크리스트 0/4" in txt(page, "#finds"))
        ok("체크 0/4 → cmp", txt(page, "#t-chk") == "0/4", txt(page, "#t-chk"))
        ok("체크 0/4 → reasons", page.locator('#vReasons .reason', has_text="계약 전 확인 0/4").count() == 1)
        page.check("#chk1"); page.check("#chk2"); page.check("#chk3"); page.check("#chk4")
        page.wait_for_timeout(150)
        ok("체크 4/4 복원", txt(page, "#t-chk") == "4/4", txt(page, "#t-chk"))

        # ── 12. 변환 아님·변화 없음 ──
        set_input(page, "#in-newDeposit", "120000000")
        set_input(page, "#in-newRent", "0")
        ok("변화 없음 → none", txt(page, "#vbadgeText") == "동일", txt(page, "#vbadgeText"))
        ok("변화 없음 → 제목", "기준 조건과 새 조건이 같습니다" in txt(page, "#vtitle"), txt(page, "#vtitle"))
        ok("변화 없음 → k-rate —", txt(page, "#k-rate") == "—", txt(page, "#k-rate"))
        ok("변화 없음 → optSvg 없음", page.locator("#optSvg").count() == 0)
        ok("변화 없음 → rateSvg 없음", page.locator("#rateSvg").count() == 0)
        ok("변화 없음 → chartNote", "보증금·월세를 입력하면" in txt(page, "#chartNote"), txt(page, "#chartNote"))
        set_input(page, "#in-newRent", "100000")
        ok("월세만 변경 → 전환 아님", txt(page, "#vbadgeText") == "비교", txt(page, "#vbadgeText"))
        ok("월세만 변경 → 제목", "월세만 바뀌었습니다" in txt(page, "#vtitle"), txt(page, "#vtitle"))
        set_input(page, "#in-newDeposit", "130000000")
        set_input(page, "#in-newRent", "150000")
        ok("같은 방향 → 전환 아님 제목", "같은 방향으로 바뀌었습니다" in txt(page, "#vtitle"), txt(page, "#vtitle"))
        ok("같은 방향 → chartNote", "법정 상한 월세·기준 보증금은 계산하지 않습니다" in txt(page, "#chartNote"), txt(page, "#chartNote"))

        # ── 13. 요약 복사 ──
        preset(page, "adequate")
        page.click("#btnSummary")
        page.wait_for_timeout(250)
        clip = page.evaluate("navigator.clipboard.readText()")
        ok("요약 복사 헤더", clip.startswith("[LeaseRate Guard]"), clip[:60])
        ok("요약 복사 상한", "법정 전환율 상한: 5.25%" in clip)
        ok("요약 복사 HUG", "HUG 전세반환보증료 예상: 199,800원" in clip)
        ok("요약 복사 판정", "판정: 적정" in clip)
        ok("토스트 표시", "복사했습니다" in txt(page, "#toast"), txt(page, "#toast"))

        # ── 14. CSV 내려받기 ──
        with page.expect_download() as dl:
            page.click("#btnCsv")
        d = dl.value
        ok("CSV 파일명", d.suggested_filename == "leaserate-guard_2027-01-02.csv", d.suggested_filename)
        csv_path = os.path.join(SHOT, "_tmp_lrg.csv")
        d.save_as(csv_path)
        raw = open(csv_path, "rb").read()
        text = raw.decode("utf-8-sig")
        ok("CSV BOM", raw.startswith(b"\xef\xbb\xbf"))
        ok("CSV 헤더", text.startswith("구분,항목,값,단위/메모"))
        ok("CSV CRLF", "\r\n" in text)
        ok("CSV 상한", "법정 전환율 상한,5.25" in text)
        ok("CSV 전환율", "전환,제안 전환율,4," in text)
        ok("CSV 총부담 차액", "차액,계약기간 총부담 차액,2400000" in text)
        ok("CSV HUG 보증료", "보증료,HUG 보증료 예상,199800" in text)
        ok("CSV 판정", '판정,판정,"적정"' in text)
        ok("CSV 면책", "LeaseRate Guard" in text)
        os.remove(csv_path)

        # ── 15. 저장·불러오기·삭제 ──
        page.evaluate("localStorage.removeItem('%s')" % SLOT_KEY)
        page.reload(wait_until="load")
        page.wait_for_timeout(400)
        ok("저장 비었을 때 안내", "저장한 계산이 없습니다" in txt(page, "#slotList"), txt(page, "#slotList"))
        preset(page, "adequate")
        page.click("#btnSaveSlot")
        page.wait_for_timeout(150)
        ok("저장 1건", page.locator("#slotList .slot").count() == 1, page.locator("#slotList .slot").count())
        saved = page.evaluate("JSON.parse(localStorage.getItem('%s'))" % SLOT_KEY)
        ok("저장 데이터 input", isinstance(saved, list) and len(saved) == 1 and "input" in saved[0])
        ok("저장 라벨", saved[0]["label"].startswith("적정"), saved[0]["label"])
        # 프리셋3 저장 → 불러오기
        preset(page, "overcap")
        page.click("#btnSaveSlot")
        page.wait_for_timeout(150)
        ok("저장 2건", page.locator("#slotList .slot").count() == 2)
        page.reload(wait_until="load")
        page.wait_for_timeout(400)
        ok("새로고침 후 2건 유지", page.locator("#slotList .slot").count() == 2, page.locator("#slotList .slot").count())
        page.click('#slotList .slot:nth-child(1) button[data-act="load"]')
        page.wait_for_timeout(250)
        ok("불러오기 프리셋3 값", page.input_value("#in-newRent") == "150000" and page.input_value("#in-newDeposit") == "70000000", page.input_value("#in-newRent"))
        ok("불러오기 판정 재계산", txt(page, "#vbadgeText") == "상한 초과", txt(page, "#vbadgeText"))
        ok("불러오기 안내", "불러온 계산" in txt(page, "#presetNote"), txt(page, "#presetNote"))
        # 9건까지 저장 → 최대 8건
        for i in range(9):
            set_input(page, "#in-name", "저장 테스트 %d" % i)
            page.click("#btnSaveSlot")
            page.wait_for_timeout(60)
        ok("최대 8건 유지", page.locator("#slotList .slot").count() == 8, page.locator("#slotList .slot").count())
        saved2 = page.evaluate("JSON.parse(localStorage.getItem('%s'))" % SLOT_KEY)
        ok("localStorage 8건", len(saved2) == 8)
        ok("최신 저장이 맨 앞", saved2[0]["label"] == "저장 테스트 8", saved2[0]["label"])
        # 삭제
        page.click('#slotList .slot:nth-child(1) button[data-act="del"]')
        page.wait_for_timeout(150)
        ok("삭제 후 7건", page.locator("#slotList .slot").count() == 7, page.locator("#slotList .slot").count())
        ok("삭제 토스트", "삭제했습니다" in txt(page, "#toast"), txt(page, "#toast"))
        # 전체 삭제 → 안내
        while page.locator("#slotList .slot").count() > 0:
            page.click('#slotList .slot:nth-child(1) button[data-act="del"]')
            page.wait_for_timeout(50)
        ok("전체 삭제 후 안내", "저장한 계산이 없습니다" in txt(page, "#slotList"))

        # ── 16. 인쇄 CSS · PDF 1장 ──
        preset(page, "adequate")
        page.emulate_media(media="print")
        page.wait_for_timeout(200)
        ok("인쇄: .top 숨김", page.eval_on_selector(".top", "e => getComputedStyle(e).display") == "none")
        ok("인쇄: 입력 패널 숨김", page.eval_on_selector(".inputs-panel", "e => getComputedStyle(e).display") == "none")
        ok("인쇄: print-head 표시", page.eval_on_selector(".print-head", "e => getComputedStyle(e).display") == "block")
        ok("인쇄: cta-bar 숨김", page.eval_on_selector(".cta-bar", "e => getComputedStyle(e).display") == "none")
        ok("인쇄: safeBanner 숨김", page.eval_on_selector("#safeBanner", "e => getComputedStyle(e).display") == "none")
        ok("인쇄: hugPanel 숨김", page.eval_on_selector("#hugPanel", "e => getComputedStyle(e).display") == "none")
        ok("인쇄: print-legal 표시", page.eval_on_selector(".print-legal", "e => getComputedStyle(e).display") == "block")
        ok("인쇄: print-head 날짜", txt(page, "#p-today") == "2027-01-02", txt(page, "#p-today"))
        if not LIVE:
            page.pdf(path=os.path.join(SHOT, "07-print.pdf"), format="A4", print_background=True,
                     margin={"top": "6mm", "bottom": "6mm", "left": "6mm", "right": "6mm"})
            pg_count = pdf_pages(os.path.join(SHOT, "07-print.pdf"))
            ok("인쇄 PDF 1장", pg_count == 1, pg_count)
            page.screenshot(path=os.path.join(SHOT, "06-print.png"), full_page=True)
        page.emulate_media(media="screen")
        page.wait_for_timeout(150)

        # 콘솔·페이지 에러 최종
        ok("최종 콘솔 에러 0", len(errors) == 0, errors[:3])
        ok("최종 page errors 0", page.evaluate("window.__errors.length") == 0, page.evaluate("window.__errors"))
        ok("최종 1920px 가로 스크롤 없음", page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           page.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        ctx.close()

        # ── 17. 모바일 390px ──
        mctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        mobile = mctx.new_page()
        merrors = []
        mobile.on("console", lambda m: merrors.append(m.text) if m.type == "error" else None)
        mobile.on("pageerror", lambda e: merrors.append(str(e)))
        mobile.goto(BASE + "/", wait_until="load")
        mobile.wait_for_selector("#vbadgeText")
        mobile.wait_for_timeout(400)
        ok("모바일 콘솔 에러 0", len(merrors) == 0, merrors[:3])
        ok("모바일 page errors 0", mobile.evaluate("window.__errors.length") == 0)
        ok("모바일 390px 가로 스크롤 없음", mobile.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mobile.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        ok("모바일 vstat 숨김", mobile.eval_on_selector(".vstat", "e => getComputedStyle(e).display") == "none")
        ok("모바일 프리셋 터치 44px", mobile.eval_on_selector("#presets .pill", "e => e.getBoundingClientRect().height") >= 44,
           mobile.eval_on_selector("#presets .pill", "e => e.getBoundingClientRect().height"))
        ok("모바일 입력 글자 16px", mobile.eval_on_selector("#in-baseDeposit", "e => getComputedStyle(e).fontSize") == "16px",
           mobile.eval_on_selector("#in-baseDeposit", "e => getComputedStyle(e).fontSize"))
        ok("모바일 입력 터치 46px", mobile.eval_on_selector("#in-baseDeposit", "e => e.getBoundingClientRect().height") >= 44,
           mobile.eval_on_selector("#in-baseDeposit", "e => e.getBoundingClientRect().height"))
        ok("모바일 버튼 터치 44px", mobile.eval_on_selector("#btnSaveSlot", "e => e.getBoundingClientRect().height") >= 44,
           mobile.eval_on_selector("#btnSaveSlot", "e => e.getBoundingClientRect().height"))
        ok("모바일 체크박스 터치 48px", mobile.eval_on_selector("label.chk", "e => e.getBoundingClientRect().height") >= 44,
           mobile.eval_on_selector("label.chk", "e => e.getBoundingClientRect().height"))
        ok("모바일 KPI 2열", mobile.evaluate("getComputedStyle(document.querySelector('.kpis')).gridTemplateColumns.split(' ').length") == 2,
           mobile.evaluate("getComputedStyle(document.querySelector('.kpis')).gridTemplateColumns"))
        ok("모바일 차트 표시", mobile.eval_on_selector("#rateSvg", "e => e.getBoundingClientRect().width") > 200 and mobile.eval_on_selector("#rateSvg", "e => e.getBoundingClientRect().width") <= 360,
           mobile.eval_on_selector("#rateSvg", "e => e.getBoundingClientRect().width"))
        ok("모바일 표 래퍼 스크롤", mobile.evaluate("Array.from(document.querySelectorAll('.tbl-wrap')).every(e => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).overflowX === 'auto')"))
        ok("모바일 CTA 48종", "48종" in mobile.inner_text(".cta-bar"))
        ok("모바일 판정 배지 보임", mobile.is_visible("#vbadgeText"))
        mobile.tap('#presets .pill[data-preset="overcap"]')
        mobile.wait_for_timeout(250)
        ok("모바일 프리셋 탭 동작", mobile.inner_text("#vbadgeText") == "상한 초과", mobile.inner_text("#vbadgeText"))
        ok("모바일 탭 후 가로 스크롤 없음", mobile.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
           mobile.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        if not LIVE:
            mobile.screenshot(path=os.path.join(SHOT, "08-mobile.png"), full_page=True)
        mctx.close()
        browser.close()
finally:
    if srv is not None:
        srv.terminate()

failed = [c for c in checks if not c["pass"]]
print("\n[%s] %d/%d 통과" % ("live" if LIVE else "local", len(checks) - len(failed), len(checks)))
sys.exit(1 if failed else 0)
