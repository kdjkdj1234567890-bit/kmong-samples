"""ARCADE RUSH — headless browser verification.

Runs a local static server, drives the real page with Playwright, checks
rendering / input / audio / state changes / both viewports and fails on any
console error. Screenshots land in ./screenshots.
"""
import json
import os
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
PORT = 8771
results = []
errors = []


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


def main():
    httpd = serve()
    base = f"http://127.0.0.1:{PORT}/"
    console_errors = []
    page_errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # ---------------- desktop ----------------
        ctx = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1)
        page = ctx.new_page()
        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: page_errors.append(str(e)))
        page.goto(base, wait_until="networkidle")
        page.wait_for_selector("#menu.on", timeout=8000)
        page.wait_for_timeout(600)
        page.screenshot(path=str(SHOTS / "01-menu-desktop.png"))

        title = page.inner_text(".logo h1")
        check("desktop: title renders", "ARCADE" in title and "RUSH" in title, title.replace("\n", " "))
        check("desktop: start button visible", page.is_visible("#btnPlay"))
        check("desktop: skins rendered", page.locator("#skins .skin").count() == 6,
              f'{page.locator("#skins .skin").count()} skins')

        # menu must not overflow horizontally
        check("desktop: no horizontal overflow",
              page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))

        page.click("#btnPlay")
        page.wait_for_timeout(700)
        st = page.evaluate("window.__ARCADE.state")
        check("desktop: play enters playing state", st == "playing", st)

        audio = page.evaluate("""() => ({
            state: window.__ARCADE.sound.ctx && window.__ARCADE.sound.ctx.state,
            music: window.__ARCADE.sound.musicOn,
            gain: window.__ARCADE.sound.master.gain.value })""")
        check("desktop: Web Audio running", audio["state"] == "running", json.dumps(audio))
        check("desktop: music sequencer started", audio["music"] is True, str(audio["music"]))

        # pointer drag moves the player
        p0 = page.evaluate("() => ({x: window.__ARCADE.game.player.x, y: window.__ARCADE.game.player.y})")
        page.mouse.move(640, 500)
        page.mouse.down()
        for i in range(12):
            page.mouse.move(640 + i * 8, 500 + i * 4)
            page.wait_for_timeout(16)
        page.mouse.up()
        page.wait_for_timeout(450)
        p1 = page.evaluate("() => ({x: window.__ARCADE.game.player.x, y: window.__ARCADE.game.player.y})")
        check("desktop: drag moves player", abs(p1["x"] - p0["x"]) > 40 or abs(p1["y"] - p0["y"]) > 20,
              f'{p0} -> {p1}')

        # auto fire at a spawned enemy -> kill + score + sfx
        page.evaluate("""() => {
            const g = window.__ARCADE.game;
            window.__ARCADE.setPlayer(640, 430);
            window.__ARCADE.spawnNow('grunt', 760, 430);
        }""")
        page.wait_for_timeout(1600)
        combat = page.evaluate("""() => new Promise((res) => {
            const s = window.__ARCADE.sound;
            let mx = 0, n = 0;
            const id = setInterval(() => {
                mx = Math.max(mx, s.getLevel());
                if (++n > 24) {
                    clearInterval(id);
                    res({
                        bullets: window.__ARCADE.game.bullets.length,
                        score: window.__ARCADE.game.run.score,
                        kills: window.__ARCADE.game.run.kills,
                        played: s.played,
                        level: mx,
                    });
                }
            }, 50);
        })""")
        check("desktop: bullets are fired automatically", combat["bullets"] > 0 or combat["kills"] > 0,
              json.dumps(combat))
        check("desktop: enemy killed and score awarded", combat["kills"] >= 1 and combat["score"] > 0,
              json.dumps(combat))
        check("desktop: sfx scheduled", combat["played"] > 0, str(combat["played"]))
        check("desktop: audio signal is non-zero", combat["level"] > 0.01, f'peak RMS={combat["level"]:.4f}')

        # dash cooldown
        page.keyboard.press("Space")
        page.wait_for_timeout(120)
        dash = page.evaluate("() => ({cd: window.__ARCADE.game.dash.cd, active: window.__ARCADE.game.dash.active})")
        check("desktop: space triggers dash", dash["cd"] > 0, json.dumps(dash))

        # a crowded frame for the gameplay screenshot
        page.evaluate("""() => {
            const g = window.__ARCADE.game;
            for (let i = 0; i < 7; i++) {
                window.__ARCADE.spawnNow(['grunt','dasher','tank','spitter'][i % 4], 200 + i * 120, 220 + (i % 3) * 210);
            }
            g.run.score = 8420; g.run.chain = 9; g.run.kills = 41;
        }""")
        page.wait_for_timeout(700)
        page.screenshot(path=str(SHOTS / "02-gameplay-desktop.png"))
        hud = page.evaluate("""() => ({
            score: document.getElementById('hudScore').textContent,
            hp: document.getElementById('hearts').childElementCount,
            timer: document.getElementById('timerFill').style.width })""")
        check("desktop: HUD score updates", hud["score"].replace(",", "") != "0", json.dumps(hud))
        check("desktop: hearts rendered", hud["hp"] >= 3, str(hud["hp"]))

        # level up overlay, 3 offers, pick one
        page.evaluate("window.__ARCADE.giveXp(200)")
        page.wait_for_selector("#levelup.on", timeout=4000)
        page.wait_for_timeout(350)
        offers = page.evaluate("() => document.querySelectorAll('#offers .offer').length")
        check("desktop: level up shows three upgrades", offers == 3, str(offers))
        page.screenshot(path=str(SHOTS / "03-levelup-desktop.png"))
        before = page.evaluate("() => JSON.stringify(window.__ARCADE.game.stats.taken)")
        page.click("#offers .offer:nth-child(1)")
        page.wait_for_timeout(500)
        after = page.evaluate("() => JSON.stringify(window.__ARCADE.game.stats.taken)")
        check("desktop: picking an upgrade applies it", before != after, f"{before} -> {after}")
        # a big XP dump queues several levels; work through them
        guard = 0
        while page.evaluate("window.__ARCADE.state") == "levelup" and guard < 12:
            page.click("#offers .offer:nth-child(1)")
            page.wait_for_timeout(280)
            guard += 1
        st2 = page.evaluate("window.__ARCADE.state")
        check("desktop: game resumes after all picks", st2 == "playing", st2)

        # pause / resume
        page.keyboard.press("Escape")
        page.wait_for_timeout(350)
        check("desktop: pause overlay", page.evaluate("window.__ARCADE.state") == "paused")
        page.screenshot(path=str(SHOTS / "04-pause-desktop.png"))
        page.click("#btnResume")
        page.wait_for_timeout(250)
        check("desktop: resume works", page.evaluate("window.__ARCADE.state") == "playing")

        # result screen
        page.evaluate("window.__ARCADE.end(true)")
        page.wait_for_timeout(900)
        check("desktop: result screen", page.is_visible("#result"))
        saved = page.evaluate("() => ({best: window.__ARCADE.save.best, runs: window.__ARCADE.save.runs})")
        check("desktop: best score persisted", saved["best"] > 0, json.dumps(saved))
        page.screenshot(path=str(SHOTS / "05-result-desktop.png"))

        # mute toggle
        page.click("#btnRetry")
        page.wait_for_timeout(500)
        page.click("#btnMute")
        page.wait_for_timeout(300)
        check("desktop: mute silences master", page.evaluate("() => window.__ARCADE.sound.muted === true && window.__ARCADE.sound.master.gain.value < 0.05"))
        page.click("#btnMute")
        page.wait_for_timeout(300)
        check("desktop: unmute restores gain", page.evaluate("() => window.__ARCADE.sound.muted === false"))

        # reload keeps the save
        page.reload(wait_until="networkidle")
        page.wait_for_selector("#menu.on")
        best_after = page.evaluate("() => window.__ARCADE.save.best")
        check("desktop: localStorage survives reload", best_after == saved["best"], f'{best_after} vs {saved["best"]}')

        ctx.close()

        # ---------------- mobile ----------------
        m = browser.new_context(
            viewport={"width": 390, "height": 844},
            device_scale_factor=3,
            is_mobile=True,
            has_touch=True,
            user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
        )
        mp = m.new_page()
        mp.on("console", lambda msg: console_errors.append("[mobile] " + msg.text) if msg.type == "error" else None)
        mp.on("pageerror", lambda e: page_errors.append("[mobile] " + str(e)))
        mp.goto(base, wait_until="networkidle")
        mp.wait_for_selector("#menu.on")
        mp.wait_for_timeout(500)
        mp.screenshot(path=str(SHOTS / "06-menu-mobile.png"), full_page=False)
        check("mobile: no horizontal overflow",
              mp.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
              mp.evaluate("document.documentElement.scrollWidth + '/' + window.innerWidth"))
        check("mobile: play button in viewport", mp.is_visible("#btnPlay"))
        box = mp.locator("#btnPlay").bounding_box()
        check("mobile: play button big enough to tap", box and box["height"] >= 44, json.dumps(box))

        mp.tap("#btnPlay")
        mp.wait_for_timeout(700)
        check("mobile: tap starts the game", mp.evaluate("window.__ARCADE.state") == "playing")

        # touch drag through real pointer events
        moved = mp.evaluate("""() => {
            const g = window.__ARCADE.game;
            const before = {x: g.player.x, y: g.player.y};
            const el = document.getElementById('stage');
            const fire = (type, x, y) => el.dispatchEvent(new PointerEvent(type, {
                pointerId: 7, pointerType: 'touch', bubbles: true, clientX: x, clientY: y, isPrimary: true }));
            fire('pointerdown', 195, 500);
            for (let i = 1; i <= 10; i++) fire('pointermove', 195 - i * 6, 500 - i * 7);
            fire('pointerup', 135, 430);
            return new Promise((res) => setTimeout(() => res({before, after: {x: g.player.x, y: g.player.y}}), 450));
        }""")
        check("mobile: touch drag moves player",
              abs(moved["after"]["x"] - moved["before"]["x"]) > 30, json.dumps(moved))

        mp.evaluate("""() => {
            window.__ARCADE.setPlayer(195, 520);
            for (let i = 0; i < 6; i++) window.__ARCADE.spawnNow(['grunt','dasher','tank','spitter'][i % 4], 60 + i * 55, 250 + i * 60);
        }""")
        mp.wait_for_timeout(1200)
        mp.screenshot(path=str(SHOTS / "07-gameplay-mobile.png"))

        # dash button
        mp.tap("#btnDash")
        mp.wait_for_timeout(150)
        check("mobile: dash button works", mp.evaluate("() => window.__ARCADE.game.dash.cd > 0"))

        # level up cards are stacked, readable, and in viewport
        mp.evaluate("window.__ARCADE.giveXp(200)")
        mp.wait_for_selector("#levelup.on")
        mp.wait_for_timeout(350)
        cards = mp.locator("#offers .offer")
        check("mobile: three stacked upgrade cards", cards.count() == 3, str(cards.count()))
        last_box = cards.nth(2).bounding_box()
        check("mobile: last card fits on screen", last_box and last_box["y"] + last_box["height"] <= 844, json.dumps(last_box))
        mp.screenshot(path=str(SHOTS / "08-levelup-mobile.png"))
        cards.nth(0).tap()
        mp.wait_for_timeout(400)

        mp.evaluate("window.__ARCADE.end(false)")
        mp.wait_for_timeout(700)
        mp.screenshot(path=str(SHOTS / "09-result-mobile.png"))
        check("mobile: result fits the viewport",
              mp.evaluate("document.querySelector('.result-inner').getBoundingClientRect().bottom <= window.innerHeight"))
        m.close()
        browser.close()

    httpd.shutdown()

    check("console errors: 0", len(console_errors) == 0, json.dumps(console_errors[:6]))
    check("uncaught page errors: 0", len(page_errors) == 0, json.dumps(page_errors[:6]))

    passed = sum(1 for r in results if r["ok"])
    print(f"\n=== {passed}/{len(results)} checks passed ===")
    (SHOTS / "report.json").write_text(json.dumps({"results": results, "console_errors": console_errors, "page_errors": page_errors}, ensure_ascii=False, indent=2))
    return 0 if not errors else 1


if __name__ == "__main__":
    sys.exit(main())
