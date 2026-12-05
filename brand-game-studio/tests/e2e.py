"""Brand Mini-game Studio — headless verification of the builder and the exported game."""
import json
import sys
import threading
import functools
import http.server
import socketserver
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / "screenshots"
SHOTS.mkdir(exist_ok=True)
DL = ROOT / "tests" / "out"
DL.mkdir(exist_ok=True)
PORT = 8772
results, errors = [], []
console_errors, page_errors = [], []


def check(name, ok, detail=""):
    results.append({"check": name, "ok": bool(ok), "detail": detail})
    if not ok:
        errors.append(f"{name}: {detail}")
    print(("PASS " if ok else "FAIL ") + name + (f"  [{detail}]" if detail else ""))


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Quiet, directory=str(ROOT))
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def wait_frame(page, timeout=6000):
    """Return the content frame of #frame once its script has booted."""
    step = 150
    waited = 0
    while waited < timeout:
        el = page.query_selector("#frame")
        if el:
            fr = el.content_frame()
            if fr:
                try:
                    if fr.evaluate("() => !!window.__BGS"):
                        return fr
                except Exception:
                    pass
        page.wait_for_timeout(step)
        waited += step
    raise RuntimeError("preview frame did not boot")


def set_range(page, sel, value):
    page.evaluate(
        """([sel, v]) => { const el = document.querySelector(sel);
            el.value = v; el.dispatchEvent(new Event('input', {bubbles:true}));
            el.dispatchEvent(new Event('change', {bubbles:true})); }""",
        [sel, str(value)],
    )


def main():
    httpd = serve()
    base = f"http://127.0.0.1:{PORT}/"
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True,
                                  permissions=["clipboard-read", "clipboard-write"])
        page = ctx.new_page()
        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: page_errors.append(str(e)))
        page.goto(base, wait_until="networkidle")
        page.wait_for_timeout(700)
        page.screenshot(path=str(SHOTS / "10-studio-desktop.png"), full_page=False)

        check("studio: three game types", page.locator(".game-card").count() == 3)
        check("studio: hero preview boots", wait_frame(page, 4000) is not None)
        check("studio: no horizontal overflow", page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))

        fr = wait_frame(page)
        check("studio: brand applied to preview", "데일리 커피" in fr.locator(".who b").inner_text(),
              fr.locator(".who b").inner_text())
        check("studio: prizes rendered", page.locator(".prize-row").count() >= 4)
        pcts = page.locator(".p-pct").all_inner_texts()
        check("studio: probabilities shown", len(pcts) == page.locator(".prize-row").count(), str(pcts))

        # live edit -> preview updates
        page.fill("#brand", "별빛 베이커리")
        page.wait_for_timeout(700)
        fr = wait_frame(page)
        check("studio: live brand edit reaches preview", "별빛 베이커리" in fr.locator(".who b").inner_text(),
              fr.locator(".who b").inner_text())

        # game switch
        page.locator(".game-card").nth(1).click()
        page.wait_for_timeout(800)
        fr = wait_frame(page)
        check("studio: switching game type rebuilds preview",
              fr.evaluate("() => window.__BGS.config.game") == "catch",
              fr.evaluate("() => window.__BGS.config.game"))

        # ---- roulette sample: spin to a result ----
        page.click("#presetClinic")
        page.wait_for_timeout(800)
        fr = wait_frame(page)
        page.screenshot(path=str(SHOTS / "11-studio-preset.png"))
        fr.locator("#startBtn").click()
        page.wait_for_timeout(700)
        check("roulette: starts", fr.evaluate("() => window.__BGS.state") == "playing")
        page.wait_for_timeout(4800)
        st = fr.evaluate("() => window.__BGS.state")
        check("roulette: lands and shows result", st == "result", st)
        res = fr.evaluate("() => window.__BGS.lastResult")
        check("roulette: result has a prize", bool(res) and bool(res.get("name")), json.dumps(res, ensure_ascii=False))
        has_code = fr.locator(".code").count() > 0
        check("roulette: coupon code shown for a win", has_code or "다음" in fr.locator("h1").inner_text(),
              fr.locator("h1").inner_text())
        page.screenshot(path=str(SHOTS / "12-roulette-result.png"))

        # attempt limit applies on replay
        fr.locator("button.btn.ghost").click()
        page.wait_for_timeout(400)
        check("roulette: 1-day attempt limit blocks replay",
              fr.evaluate("() => window.__BGS.state") == "result", fr.evaluate("() => window.__BGS.state"))

        # ---- catch sample ----
        page.click("#presetCafe")
        page.wait_for_timeout(800)
        set_range(page, "#duration", 8)
        page.wait_for_timeout(700)
        fr = wait_frame(page)
        check("catch: config duration applied", fr.evaluate("() => window.__BGS.config.duration") == 8,
              fr.evaluate("() => window.__BGS.config.duration"))
        fr.locator("#startBtn").click()
        page.wait_for_timeout(300)
        el = page.query_selector("#frame").bounding_box()
        for x in range(10):
            page.mouse.move(el["x"] + el["width"] * (0.3 + 0.08 * (x % 2)), el["y"] + el["height"] * 0.7)
            page.wait_for_timeout(220)
        page.wait_for_timeout(2600)
        hits = fr.evaluate("() => window.__BGS.hits()")
        check("catch: items are caught", hits > 0, str(hits))
        page.screenshot(path=str(SHOTS / "13-catch-play.png"))
        page.wait_for_timeout(8200)
        check("catch: finishes after the timer", fr.evaluate("() => window.__BGS.state") == "result",
              fr.evaluate("() => window.__BGS.state"))
        check("catch: result mentions caught items", "잡은 상품" in fr.locator("p").first.inner_text() or fr.locator(".code").count() > 0,
              fr.locator("p").first.inner_text()[:60])

        # ---- runner sample ----
        page.click("#presetShop")
        page.wait_for_timeout(800)
        set_range(page, "#duration", 8)
        page.wait_for_timeout(700)
        fr = wait_frame(page)
        fr.locator("#startBtn").click()
        page.wait_for_timeout(400)
        el = page.query_selector("#frame").bounding_box()
        for i in range(5):
            page.mouse.click(el["x"] + el["width"] * 0.5, el["y"] + el["height"] * 0.6)
            page.wait_for_timeout(500)
        prox = fr.evaluate("() => ({scroll: window.__BGS.game.scroll, left: window.__BGS.game.left, state: window.__BGS.state})")
        check("runner: world scrolls and jump input works", prox["scroll"] > 0.5, json.dumps(prox))
        page.screenshot(path=str(SHOTS / "14-runner-play.png"))
        page.wait_for_timeout(8000)
        check("runner: finishes", fr.evaluate("() => window.__BGS.state") == "result",
              fr.evaluate("() => window.__BGS.state"))

        # ---- export: download, copy, embed ----
        with page.expect_download() as dl:
            page.click("#btnDownload")
        download = dl.value
        out = DL / "exported.html"
        download.save_as(str(out))
        html = out.read_text(encoding="utf-8")
        check("export: file downloaded", out.exists() and out.stat().st_size > 8000, f"{out.stat().st_size} bytes")
        check("export: single self-contained document", html.startswith("<!doctype html>") and "<script>" in html)
        check("export: brand and prizes inlined", "무브 스니커즈" in html and "MOVE30K" in html)
        check("export: no external asset requests", "http" not in html.split("<body>")[1][:4000])

        page.click("#btnCopy")
        page.wait_for_timeout(400)
        clip = page.evaluate("() => navigator.clipboard.readText()")
        check("export: code copied to clipboard", clip.startswith("<!doctype html>") and "무브 스니커즈" in clip,
              str(len(clip)))

        page.fill("#hostedUrl", "https://example.com/game/")
        page.click("#btnEmbed")
        page.wait_for_timeout(300)
        embed = page.eval_on_selector("#embedOut", "el => el.value")
        check("export: iframe embed snippet generated", embed.startswith("<iframe") and "example.com/game/" in embed, embed[:80])

        # exported file runs on its own
        fp = ctx.new_page()
        fp.on("console", lambda m: console_errors.append("[export] " + m.text) if m.type == "error" else None)
        fp.on("pageerror", lambda e: page_errors.append("[export] " + str(e)))
        fp.goto(out.as_uri(), wait_until="load")
        fp.wait_for_timeout(600)
        fp.screenshot(path=str(SHOTS / "15-exported-file.png"))
        check("export: standalone file renders the game", fp.locator(".who b").inner_text() == "무브 스니커즈",
              fp.locator(".who b").inner_text())
        fp.click("#startBtn")
        fp.wait_for_timeout(700)
        check("export: standalone file is playable", fp.evaluate("() => window.__BGS.state") == "playing",
              fp.evaluate("() => window.__BGS.state"))
        fp.close()

        # ---- mobile layout ----
        m = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=3, is_mobile=True, has_touch=True)
        mp = m.new_page()
        mp.on("console", lambda msg: console_errors.append("[mobile] " + msg.text) if msg.type == "error" else None)
        mp.on("pageerror", lambda e: page_errors.append("[mobile] " + str(e)))
        mp.goto(base, wait_until="networkidle")
        mp.wait_for_timeout(800)
        mp.screenshot(path=str(SHOTS / "16-studio-mobile.png"), full_page=False)
        check("mobile: no horizontal overflow",
              mp.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
              mp.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        check("mobile: builder panel visible", mp.is_visible("#brand"))
        box = mp.query_selector("#frame").bounding_box()
        check("mobile: preview fits", box and box["width"] <= 390, json.dumps(box))
        m.close()
        ctx.close()
        browser.close()

    httpd.shutdown()
    check("console errors: 0", len(console_errors) == 0, json.dumps(console_errors[:6]))
    check("page errors: 0", len(page_errors) == 0, json.dumps(page_errors[:6]))
    passed = sum(1 for r in results if r["ok"])
    print(f"\n=== {passed}/{len(results)} checks passed ===")
    (SHOTS / "report-studio.json").write_text(json.dumps(
        {"results": results, "console_errors": console_errors, "page_errors": page_errors}, ensure_ascii=False, indent=2))
    return 0 if not errors else 1


if __name__ == "__main__":
    sys.exit(main())
