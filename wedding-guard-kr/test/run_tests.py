"""WeddingGuard KR 단위 테스트 러너
- 기본: QuickJS(Python 패키지)로 engine.js와 test/engine.test.js를 실행 (node·브라우저 없이도 동작)
- 옵션: --playwright 를 주면 Chromium에서 같은 테스트를 실행 (브라우저 환경 검증)
사용: python3 test/run_tests.py [--playwright]
"""
import os, sys, json, time, subprocess, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENGINE = os.path.join(ROOT, "engine.js")
TESTS = os.path.join(ROOT, "test", "engine.test.js")
RESULT_VAR = "__weddingTests"


def run_quickjs():
    import quickjs
    ctx = quickjs.Context()
    ctx.eval("var window = globalThis;")
    ctx.eval(open(ENGINE, encoding="utf-8").read())
    ctx.eval(open(TESTS, encoding="utf-8").read())
    raw = ctx.eval("JSON.stringify(window.%s)" % RESULT_VAR)
    return json.loads(raw)


def run_playwright():
    from playwright.sync_api import sync_playwright
    PORT = int(os.environ.get("WEDDING_PORT", "8893"))
    BASE = "http://127.0.0.1:%d" % PORT
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT)], cwd=ROOT,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(60):
            try:
                urllib.request.urlopen(BASE + "/engine.js", timeout=1).read()
                break
            except Exception:
                time.sleep(0.1)
        with sync_playwright() as p:
            browser = p.chromium.launch()
            page = browser.new_page()
            page.goto(BASE + "/engine.js", wait_until="load")
            page.add_script_tag(content=open(ENGINE, encoding="utf-8").read())
            page.add_script_tag(content=open(TESTS, encoding="utf-8").read())
            results = page.evaluate("window.%s" % RESULT_VAR)
            browser.close()
            return results
    finally:
        srv.terminate()


if __name__ == "__main__":
    mode = "playwright" if "--playwright" in sys.argv else "quickjs"
    try:
        results = run_playwright() if mode == "playwright" else run_quickjs()
    except Exception as e:
        if mode == "playwright":
            print("playwright 실행 실패(%s) — QuickJS로 대체" % str(e).splitlines()[0])
            results = run_quickjs()
            mode = "quickjs"
        else:
            raise
    failed = [r for r in results if not r["pass"]]
    for r in results:
        print(("PASS " if r["pass"] else "FAIL ") + r["name"] +
              ((" — " + r.get("detail", "")) if r.get("detail") and not r["pass"] else ""))
    print("\n[%s] %d/%d 통과" % (mode, len(results) - len(failed), len(results)))
    sys.exit(1 if failed else 0)
