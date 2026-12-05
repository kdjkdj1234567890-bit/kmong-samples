// Standalone runtime for one brand mini-game. This function is stringified into the
// exported HTML, so it must stay self-contained (no imports, no external assets).

function runtime(cfg) {
  var TAU = Math.PI * 2;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === "class") el.className = attrs[k];
      else if (k === "text") el.textContent = attrs[k];
      else if (k === "html") el.innerHTML = attrs[k];
      else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), attrs[k]);
      else el.setAttribute(k, attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c) el.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return el;
  }

  var STYLE = ""
    + "*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}"
    + "html,body{height:100%}"
    + "body{--c1:" + cfg.color + ";--c2:" + cfg.color2 + ";--bg:" + cfg.bg + ";margin:0;background:var(--bg);color:#fff;"
    + "font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif;"
    + "display:flex;align-items:center;justify-content:center;padding:14px;overflow:hidden}"
    + ".wrap{width:100%;max-width:440px;height:min(100%,780px);display:flex;flex-direction:column;position:relative;"
    + "background:linear-gradient(180deg,rgba(255,255,255,.06),rgba(255,255,255,.01));"
    + "border:1px solid rgba(255,255,255,.14);border-radius:26px;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.45)}"
    + ".top{display:flex;align-items:center;gap:10px;padding:14px 16px 10px;position:relative;z-index:3}"
    + ".mark{width:38px;height:38px;border-radius:12px;display:grid;place-items:center;font-size:20px;"
    + "background:linear-gradient(140deg,var(--c1),var(--c2));box-shadow:0 6px 18px rgba(0,0,0,.3);overflow:hidden}"
    + ".mark img{width:100%;height:100%;object-fit:cover}"
    + ".who{display:flex;flex-direction:column;min-width:0;flex:1}"
    + ".who b{font-size:14px;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
    + ".who span{font-size:10.5px;opacity:.62;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
    + ".sample{font-size:9px;letter-spacing:.14em;padding:4px 7px;border-radius:6px;border:1px solid rgba(255,255,255,.24);opacity:.75}"
    + ".stage{position:relative;flex:1;min-height:0;margin:0 12px 12px;border-radius:18px;overflow:hidden;"
    + "background:radial-gradient(120% 90% at 50% 10%,rgba(255,255,255,.08),rgba(0,0,0,.25));touch-action:none}"
    + "canvas{position:absolute;inset:0;width:100%;height:100%;display:block}"
    + ".overlay{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;"
    + "padding:20px;text-align:center;gap:10px;background:rgba(4,6,12,.48);backdrop-filter:blur(6px);z-index:4;transition:opacity .25s}"
    + ".overlay.hide{opacity:0;pointer-events:none}"
    + ".kicker{font-size:9.5px;letter-spacing:.24em;opacity:.6;text-transform:uppercase}"
    + ".overlay h1{font-size:22px;margin:0;line-height:1.25;letter-spacing:-.02em}"
    + ".overlay p{font-size:12.5px;opacity:.75;margin:0;line-height:1.55;max-width:300px}"
    + ".btn{border:0;cursor:pointer;font-family:inherit;font-weight:700;font-size:14px;color:#fff;padding:14px 26px;border-radius:14px;"
    + "background:linear-gradient(180deg,var(--c1),var(--c2));box-shadow:0 10px 26px rgba(0,0,0,.35);transition:transform .12s}"
    + ".btn:active{transform:scale(.97)}"
    + ".btn.ghost{background:transparent;border:1px solid rgba(255,255,255,.24);box-shadow:none;font-weight:500;font-size:12px;padding:10px 16px}"
    + ".prizes{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;max-width:320px}"
    + ".prizes span{font-size:10.5px;padding:5px 9px;border-radius:99px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.04)}"
    + ".code{font-family:ui-monospace,Menlo,monospace;font-size:17px;letter-spacing:.12em;padding:12px 18px;border-radius:12px;"
    + "border:1.5px dashed var(--c2);background:rgba(255,255,255,.06);margin-top:2px}"
    + ".score{font-size:32px;font-weight:800;line-height:1}"
    + ".timer{position:absolute;left:0;top:0;height:3px;background:var(--c2);z-index:3;box-shadow:0 0 12px var(--c2)}"
    + ".foot{font-size:10px;opacity:.5;text-align:center;padding:0 16px 12px;line-height:1.5}"
    + ".form{display:flex;flex-direction:column;gap:8px;width:100%;max-width:280px}"
    + ".form input{padding:12px;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.06);"
    + "color:#fff;font-size:13px;font-family:inherit}"
    + ".err{color:#ffb0b0;font-size:11px;min-height:14px}"
    + "@media (max-width:420px){body{padding:0}.wrap{height:100%;max-width:none;border-radius:0;border:0}}";

  var sheet = h("style", { text: STYLE });
  document.head.appendChild(sheet);

  var canvas = h("canvas", { "aria-label": cfg.title });
  var overlay = h("div", { class: "overlay" });
  var timerBar = h("div", { class: "timer", style: "width:0" });
  var stage = h("div", { class: "stage" }, [canvas, timerBar, overlay]);
  var mark = cfg.logoImage
    ? h("div", { class: "mark" }, [h("img", { src: cfg.logoImage, alt: "" })])
    : h("div", { class: "mark", text: cfg.logo || "★" });
  var head = h("div", { class: "top" }, [
    mark,
    h("div", { class: "who" }, [h("b", { text: cfg.brand }), h("span", { text: cfg.slogan })]),
    cfg.watermark ? h("div", { class: "sample", text: "SAMPLE" }) : null,
  ]);
  var foot = h("div", { class: "foot", text: cfg.footer || "" });
  var wrap = h("div", { class: "wrap" }, [head, stage, foot]);
  document.body.innerHTML = "";
  document.body.appendChild(wrap);
  document.body.style.setProperty("--c1", cfg.color);
  document.body.style.setProperty("--c2", cfg.color2);
  document.body.style.setProperty("--bg", cfg.bg);

  var ctx = canvas.getContext("2d");
  var W = 320, H = 480, dpr = 1;
  var state = "start"; // start | playing | result
  var prize = null;
  var score = 0;
  var keep = { t: 0 };

  function fit() {
    var r = stage.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(220, Math.round(r.width));
    H = Math.max(260, Math.round(r.height));
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener("resize", fit);

  function hexA(hex, a) {
    var s = hex.replace("#", "");
    if (s.length === 3) s = s.split("").map(function (c) { return c + c; }).join("");
    var n = parseInt(s, 16);
    return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")";
  }

  // ---- sound (created on first gesture) ----
  var actx = null;
  function beep(freq, dur, type) {
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      var o = actx.createOscillator(), g = actx.createGain();
      o.type = type || "sine";
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, actx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.16, actx.currentTime + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + dur);
      o.connect(g).connect(actx.destination);
      o.start();
      o.stop(actx.currentTime + dur + 0.02);
    } catch (e) { /* audio is optional */ }
  }

  // ---- attempt gating (client-side demo; pair with a server for real campaigns) ----
  var key = "bgs:" + cfg.brand + ":" + cfg.game;
  function today() { return new Date().toISOString().slice(0, 10); }
  function alreadyPlayed() {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return false;
      var v = JSON.parse(raw);
      return cfg.oncePerDay ? v.date === today() : false;
    } catch (e) { return false; }
  }
  function markPlayed() {
    try { localStorage.setItem(key, JSON.stringify({ date: today(), at: Date.now() })); } catch (e) {}
  }

  function sendLead(extra) {
    if (!cfg.webhookUrl) return;
    try {
      fetch(cfg.webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.assign({ brand: cfg.brand, game: cfg.game, at: new Date().toISOString() }, extra)),
      }).catch(function () {});
    } catch (e) {}
  }

  function showScreen(kids) {
    overlay.innerHTML = "";
    kids.forEach(function (k) { if (k) overlay.appendChild(k); });
    overlay.classList.remove("hide");
  }
  function hideOverlay() { overlay.classList.add("hide"); }

  function startScreen() {
    var list = h("div", { class: "prizes" }, cfg.prizes.slice(0, 4).map(function (p) { return h("span", { text: p.name }); }));
    showScreen([
      h("div", { class: "kicker", text: cfg.brand }),
      h("h1", { text: cfg.title }),
      h("p", { text: cfg.subtitle }),
      list,
      h("button", { class: "btn", text: alreadyPlayed() ? "오늘 참여 완료" : "시작하기", onclick: begin, id: "startBtn" }),
      alreadyPlayed() ? h("p", { text: "내일 다시 참여할 수 있어요" }) : h("p", { text: "참여에는 개인정보가 필요하지 않아요" }),
    ]);
    state = "start";
  }

  function begin() {
    beep(660, 0.12, "triangle");
    markPlayed();
    state = "playing";
    keep.t = 0;
    score = 0;
    hideOverlay();
    timerBar.style.width = "100%";
    game.init();
  }

  function resultScreen(prizeIdx, extraText) {
    state = "result";
    var p = prizeIdx >= 0 ? cfg.prizes[prizeIdx] : null;
    var won = p && p.code;
    var kids = [
      h("div", { class: "kicker", text: won ? "당첨" : "결과" }),
      h("h1", { text: won ? p.name : (p ? p.name : "아쉽지만 다음 기회에") }),
    ];
    if (extraText) kids.push(h("p", { text: extraText }));
    if (won) kids.push(h("div", { class: "code", text: p.code }));
    if (cfg.collectLeads && won) {
      var name = h("input", { placeholder: "이름", type: "text", maxlength: "20", "aria-label": "이름" });
      var phone = h("input", { placeholder: "휴대폰 번호", type: "tel", maxlength: "20", "aria-label": "휴대폰 번호" });
      var err = h("div", { class: "err" });
      var form = h("div", { class: "form" }, [
        name, phone, err,
        h("button", {
          class: "btn", text: "쿠폰 받기",
          onclick: function () {
            if (!name.value.trim() || phone.value.replace(/\D/g, "").length < 9) {
              err.textContent = "이름과 연락처를 확인해 주세요";
              return;
            }
            sendLead({ name: name.value.trim(), phone: phone.value.trim(), prize: p.name, code: p.code });
            name.disabled = phone.disabled = true;
            err.textContent = "쿠폰이 발급되었습니다";
            beep(880, 0.18, "sine");
          },
        }),
      ]);
      kids.splice(2, 0, h("p", { text: "쿠폰 수령을 위해 이름과 연락처를 남겨주세요" }));
      kids.push(form);
    } else if (won) {
      kids.push(h("p", { text: "화면의 코드를 매장에서 보여주세요" }));
    }
    if (cfg.cta) {
      var cta = h("a", { class: "btn", text: cfg.cta, href: cfg.ctaUrl || "#", target: cfg.ctaUrl ? "_blank" : "_self", rel: "noopener" });
      if (!cfg.ctaUrl) cta.addEventListener("click", function (e) { e.preventDefault(); beep(520, 0.1, "triangle"); });
      kids.push(cta);
    }
    kids.push(h("button", {
      class: "btn ghost", text: "다시 하기",
      onclick: function () {
        if (cfg.oncePerDay && alreadyPlayed()) { beep(220, 0.15, "sine"); return; }
        begin();
      },
    }));
    showScreen(kids);
    window.__BGS.lastResult = { index: prizeIdx, name: p ? p.name : "", code: won ? p.code : "" };
    if (won) { beep(740, 0.16, "triangle"); setTimeout(function () { beep(988, 0.22, "triangle"); }, 140); }
  }

  // ================= ROULETTE =================
  var roulette = {
    rot: 0, spinning: false, t0: 0, dur: 4.4, from: 0, to: 0, chosen: 0, done: false,
    init: function () {
      this.spinning = true;
      this.done = false;
      this.t0 = performance.now();
      this.from = this.rot;
      var n = cfg.prizes.length;
      var idx = 0, r = Math.random();
      var total = cfg.prizes.reduce(function (s, p) { return s + Math.max(0, p.weight || 0); }, 0) || 1;
      for (var i = 0; i < n; i++) {
        r -= Math.max(0, cfg.prizes[i].weight || 0) / total;
        if (r <= 0) { idx = i; break; }
      }
      this.chosen = idx;
      if (reduce) this.dur = 0.1;
      var seg = TAU / n;
      var center = idx * seg + seg / 2;
      var target = -Math.PI / 2 - center;
      var cur = this.rot % TAU;
      var delta = ((target - cur) % TAU + TAU) % TAU;
      this.to = this.rot + TAU * 5 + delta;
      beep(320, 0.08, "square");
      setTimeout(function () { beep(420, 0.1, "square"); }, 90);
    },
    update: function (dt, now) {
      if (!this.spinning) return;
      var p = Math.min(1, (now - this.t0) / (this.dur * 1000));
      var e = 1 - Math.pow(1 - p, 4);
      this.rot = this.from + (this.to - this.from) * e;
      if (p >= 1) {
        this.spinning = false;
        this.done = true;
        var idx = this.chosen;
        setTimeout(function () {
          resultScreen(idx, "행운의 결과입니다");
        }, 320);
      }
    },
    draw: function () {
      var cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.42;
      var n = cfg.prizes.length, seg = TAU / n;
      ctx.clearRect(0, 0, W, H);
      // glow
      var g = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R * 1.5);
      g.addColorStop(0, hexA(cfg.color, 0.28));
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(this.rot);
      for (var i = 0; i < n; i++) {
        var a0 = i * seg, a1 = a0 + seg;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, R, a0, a1);
        ctx.closePath();
        ctx.fillStyle = i % 2 ? hexA(cfg.color, 0.92) : hexA(cfg.color2, 0.92);
        ctx.fill();
        ctx.strokeStyle = "rgba(0,0,0,.18)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        // label
        ctx.save();
        ctx.rotate(a0 + seg / 2);
        ctx.fillStyle = "rgba(10,10,16,.85)";
        ctx.font = "700 " + Math.max(9, Math.min(13, R * 0.12)) + "px system-ui,sans-serif";
        var label = cfg.prizes[i].name;
        if (label.length > 9) label = label.slice(0, 8) + "…";
        if (Math.cos(this.rot + a0 + seg / 2) < 0) {
          ctx.rotate(Math.PI);
          ctx.textAlign = "left";
          ctx.fillText(label, -(R - 14), 4);
        } else {
          ctx.textAlign = "right";
          ctx.fillText(label, R - 14, 4);
        }
        ctx.restore();
      }
      ctx.restore();

      // rim
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, TAU);
      ctx.strokeStyle = "rgba(255,255,255,.55)";
      ctx.lineWidth = 3;
      ctx.stroke();
      // pointer
      ctx.save();
      ctx.translate(cx, cy - R - 2);
      ctx.beginPath();
      ctx.moveTo(0, 14);
      ctx.lineTo(-10, -8);
      ctx.lineTo(10, -8);
      ctx.closePath();
      ctx.fillStyle = "#fff";
      ctx.shadowColor = cfg.color2;
      ctx.shadowBlur = 16;
      ctx.fill();
      ctx.restore();
      // hub
      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.2, 0, TAU);
      ctx.fillStyle = "rgba(12,14,22,.92)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.35)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.font = Math.round(R * 0.24) + "px system-ui,sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      if (cfg.logoImage) {
        try {
          var im = new Image();
          im.src = cfg.logoImage;
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, R * 0.17, 0, TAU);
          ctx.clip();
          if (im.complete) ctx.drawImage(im, cx - R * 0.17, cy - R * 0.17, R * 0.34, R * 0.34);
          ctx.restore();
        } catch (e) {}
      } else {
        ctx.fillText(cfg.logo || "★", cx, cy + 1);
      }
      ctx.textBaseline = "alphabetic";
    },
  };

  // ================= CATCH =================
  var catchGame = {
    items: [], basket: 0, target: 0.5, left: 0, hits: 0, misses: 0, spawnT: 0, speed: 1, keys: {},
    init: function () {
      this.items = [];
      this.hits = 0;
      this.misses = 0;
      this.spawnT = 0.2;
      this.speed = 1;
      this.basket = 0.5;
      this.target = 0.5;
      this.left = cfg.duration;
      this.keys = {};
    },
    update: function (dt) {
      this.left -= dt;
      timerBar.style.width = Math.max(0, (this.left / cfg.duration) * 100) + "%";
      this.speed = 1 + (1 - Math.max(0, this.left) / cfg.duration) * 0.9;
      this.basket += (this.target - this.basket) * Math.min(1, dt * 10);
      if (this.keys.ArrowLeft || this.keys.a) this.target = Math.max(0.06, this.target - dt * 0.9);
      if (this.keys.ArrowRight || this.keys.d) this.target = Math.min(0.94, this.target + dt * 0.9);
      this.spawnT -= dt;
      if (this.spawnT <= 0) {
        this.spawnT = 0.62 / this.speed;
        var bw = Math.min(0.24, 0.1 + 60 / W);
        this.items.push({
          x: 0.06 + Math.random() * 0.88,
          y: -0.08,
          r: Math.max(16, Math.min(26, W * 0.055)),
          vy: (0.32 + Math.random() * 0.16) * this.speed,
          spin: Math.random() * TAU,
          vx: (Math.random() - 0.5) * 0.06,
        });
      }
      var bw2 = Math.min(0.24, 0.1 + 60 / W);
      for (var i = this.items.length - 1; i >= 0; i--) {
        var it = this.items[i];
        it.y += it.vy * dt;
        it.x += it.vx * dt;
        it.spin += dt * 2;
        if (it.y > 0.86 && it.y < 1.02 && Math.abs(it.x - this.basket) < bw2 / 2 + it.r / W) {
          this.items.splice(i, 1);
          this.hits++;
          beep(680 + Math.min(300, this.hits * 12), 0.06, "sine");
          continue;
        }
        if (it.y > 1.1) {
          this.items.splice(i, 1);
          this.misses++;
        }
      }
      if (this.left <= 0) this.finish();
    },
    finish: function () {
      var n = cfg.prizes.length;
      var th = (cfg.thresholds && cfg.thresholds.length === n - 1) ? cfg.thresholds : [];
      if (!th.length) for (var i = 0; i < n - 1; i++) th.push(Math.max(1, 14 - i * 4));
      var idx = n - 1;
      for (var k = 0; k < th.length; k++) if (this.hits >= th[k]) { idx = k; break; }
      resultScreen(idx, "잡은 상품 " + this.hits + "개 · 결과");
    },
    draw: function () {
      ctx.clearRect(0, 0, W, H);
      var g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, hexA(cfg.color, 0.18));
      g.addColorStop(0.6, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      // floor line
      ctx.strokeStyle = "rgba(255,255,255,.12)";
      ctx.beginPath();
      ctx.moveTo(0, H * 0.9);
      ctx.lineTo(W, H * 0.9);
      ctx.stroke();

      for (var i = 0; i < this.items.length; i++) {
        var it = this.items[i];
        var x = it.x * W, y = it.y * H;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.sin(it.spin) * 0.25);
        ctx.fillStyle = hexA(cfg.color2, 0.92);
        ctx.strokeStyle = "rgba(255,255,255,.65)";
        ctx.lineWidth = 2;
        roundRect(ctx, -it.r, -it.r, it.r * 2, it.r * 2, it.r * 0.34);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "rgba(12,12,18,.9)";
        ctx.font = "700 " + Math.round(it.r * 0.95) + "px system-ui,sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(cfg.logoImage ? "★" : (cfg.logo || "★"), 0, 1);
        ctx.restore();
      }

      // basket
      var bx = this.basket * W, by = H * 0.9, bw = Math.min(W * 0.28, 130), bh = Math.max(30, H * 0.062);
      ctx.save();
      ctx.fillStyle = hexA(cfg.color, 0.95);
      ctx.strokeStyle = "rgba(255,255,255,.7)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bx - bw / 2, by - bh);
      ctx.lineTo(bx + bw / 2, by - bh);
      ctx.lineTo(bx + bw * 0.38, by);
      ctx.lineTo(bx - bw * 0.38, by);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,.85)";
      ctx.font = "600 12px system-ui,sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(cfg.brand.slice(0, 10), bx, by - bh / 2 + 4);
      ctx.restore();

      // score
      ctx.fillStyle = "rgba(255,255,255,.9)";
      ctx.font = "700 15px system-ui,sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("잡은 상품 " + this.hits, 16, 42);
      ctx.textAlign = "right";
      ctx.fillStyle = "rgba(255,255,255,.55)";
      ctx.fillText(Math.ceil(Math.max(0, this.left)) + "s", W - 16, 42);
    },
  };

  // ================= RUNNER =================
  var GROUND = 0.72;
  var runner = {
    py: 0, vy: 0, ground: true, plats: [], items: [], scroll: 0, left: 0, collected: 0, speed: 0.42, over: false,
    init: function () {
      this.py = 0;
      this.vy = 0;
      this.ground = true;
      this.scroll = 0;
      this.collected = 0;
      this.left = Math.min(30, Math.max(10, cfg.duration));
      this.speed = 0.42;
      this.over = false;
      this.done = false;
      this.plats = [
        { x: -0.2, w: 0.9 },
        { x: 0.78, w: 0.44 },
        { x: 1.32, w: 0.4 },
      ];
      this.items = [{ x: 0.42, y: GROUND - 0.12 }, { x: 0.95, y: GROUND - 0.16 }, { x: 1.5, y: GROUND - 0.12 }];
    },
    jump: function () {
      if (this.ground) {
        this.vy = -1.25;
        this.ground = false;
        beep(520, 0.09, "triangle");
      }
    },
    update: function (dt) {
      this.left -= dt;
      timerBar.style.width = Math.max(0, (this.left / cfg.duration) * 100) + "%";
      this.speed = 0.42 + (1 - this.left / cfg.duration) * 0.26;
      this.scroll += this.speed * dt;
      this.vy += 3.2 * dt;
      this.py += this.vy * dt;

      // stand on a platform when one is under the fixed player column
      var onPlat = false;
      if (this.py <= 0.06 && this.vy >= 0) {
        for (var i = 0; i < this.plats.length; i++) {
          var p = this.plats[i];
          var px = p.x - this.scroll;
          if (px <= 0.34 && px + p.w >= 0.3) { onPlat = true; break; }
        }
      }
      if (onPlat && this.py >= 0) { this.ground = true; this.py = 0; this.vy = 0; } else this.ground = false;

      // recycle platforms ahead of the player
      for (var j = 0; j < this.plats.length; j++) {
        var q = this.plats[j];
        if (q.x - this.scroll + q.w < -0.15) {
          var last = this.plats[this.plats.length - 1];
          var gap = 0.14 + Math.random() * 0.13;
          this.plats.splice(j, 1);
          this.plats.push({ x: last.x + last.w + gap, w: 0.26 + Math.random() * 0.24 });
          j--;
        }
      }

      // collect coupons
      var rpx = 0.34, rpy = GROUND + this.py - 0.05;
      for (var k = this.items.length - 1; k >= 0; k--) {
        var it = this.items[k];
        var ix = it.x - this.scroll;
        if (Math.abs(ix - rpx) < 0.075 && Math.abs(it.y - rpy) < 0.1) {
          this.items.splice(k, 1);
          this.collected++;
          beep(820, 0.07, "sine");
        }
      }
      if (this.items.length < 4) {
        var pickP = this.plats[Math.floor(Math.random() * this.plats.length)];
        this.items.push({ x: pickP.x + pickP.w * (0.25 + Math.random() * 0.5), y: GROUND - 0.11 - Math.random() * 0.07 });
      }

      if (this.py > 0.34) { this.over = true; this.finish(); return; }
      if (this.left <= 0) this.finish();
    },
    finish: function () {
      if (this.done) return;
      this.done = true;
      var dist = Math.floor(this.scroll * 100);
      var total = dist + this.collected * 10;
      var n = cfg.prizes.length;
      var idx = n - 1;
      var th = (cfg.thresholds && cfg.thresholds.length === n - 1) ? cfg.thresholds : [];
      if (!th.length) for (var i = 0; i < n - 1; i++) th.push(Math.max(1, 60 - i * 12));
      for (var k = 0; k < th.length; k++) if (total >= th[k]) { idx = k; break; }
      resultScreen(idx, "달린 거리 " + dist + "m · 쿠폰 " + this.collected + "개");
    },
    draw: function () {
      ctx.clearRect(0, 0, W, H);
      var gy = GROUND * H;
      var g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, hexA(cfg.color, 0.22));
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);

      // soft depth blobs
      for (var bnum = 0; bnum < 4; bnum++) {
        var bx0 = ((bnum * 0.37 - this.scroll * (0.06 + bnum * 0.02)) % 1.4 + 1.4) % 1.4;
        var rad = W * (0.18 + bnum * 0.05);
        var bgGrad = ctx.createRadialGradient(bx0 * W, H * (0.2 + bnum * 0.08), 0, bx0 * W, H * (0.2 + bnum * 0.08), rad);
        bgGrad.addColorStop(0, hexA(bnum % 2 ? cfg.color : cfg.color2, 0.13));
        bgGrad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, W, H);
      }
      // ground haze
      var haze = ctx.createLinearGradient(0, gy - H * 0.18, 0, gy + H * 0.1);
      haze.addColorStop(0, "rgba(0,0,0,0)");
      haze.addColorStop(0.7, hexA(cfg.color, 0.1));
      haze.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = haze;
      ctx.fillRect(0, gy - H * 0.18, W, H * 0.28);

      // parallax dust
      ctx.fillStyle = "rgba(255,255,255,.16)";
      for (var d = 0; d < 26; d++) {
        var dx = ((d * 97 - this.scroll * 80) % (W + 40) + W + 40) % (W + 40) - 20;
        var dy = 20 + ((d * 53) % Math.max(60, gy - 40));
        ctx.fillRect(dx, dy, 2, 2);
      }

      // platform
      for (var i = 0; i < this.plats.length; i++) {
        var p = this.plats[i];
        var x = (p.x - this.scroll) * W, w = p.w * W;
        var ph = Math.max(8, H * 0.014);
        ctx.fillStyle = hexA(cfg.color, 0.95);
        roundRect(ctx, x, gy, w, ph, ph / 2);
        ctx.fill();
        ctx.fillStyle = hexA(cfg.color2, 0.85);
        roundRect(ctx, x + 3, gy, w - 6, 3, 1.5);
        ctx.fill();
        ctx.fillStyle = "rgba(0,0,0,.18)";
        ctx.fillRect(x + 4, gy + ph, w - 8, 3);
      }

      // coupons
      for (var k = 0; k < this.items.length; k++) {
        var it = this.items[k];
        var ix = (it.x - this.scroll) * W, iy = it.y * H - this.py * H;
        if (ix < -20 || ix > W + 20) continue;
        ctx.save();
        ctx.translate(ix, iy);
        ctx.rotate(performance.now() / 800);
        ctx.fillStyle = hexA(cfg.color2, 0.95);
        ctx.beginPath();
        for (var s = 0; s < 4; s++) {
          var a = (s / 4) * TAU;
          var xx = Math.cos(a) * 9, yy = Math.sin(a) * 9;
          s ? ctx.lineTo(xx, yy) : ctx.moveTo(xx, yy);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // player
      var pr = Math.max(15, W * 0.052);
      var px2 = 0.34 * W, py2 = gy - pr + this.py * H;
      ctx.beginPath();
      ctx.arc(px2, py2, pr, 0, TAU);
      ctx.fillStyle = hexA(cfg.color, 0.98);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.8)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "rgba(12,12,18,.85)";
      ctx.font = "700 " + Math.round(pr * 0.95) + "px system-ui,sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(cfg.logoImage ? "★" : (cfg.logo || "★"), px2, py2 + 1);
      ctx.textBaseline = "alphabetic";

      ctx.fillStyle = "rgba(255,255,255,.92)";
      ctx.font = "700 15px system-ui,sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("쿠폰 " + this.collected, 16, 42);
      ctx.textAlign = "right";
      ctx.fillStyle = "rgba(255,255,255,.6)";
      ctx.fillText(Math.ceil(Math.max(0, this.left)) + "s", W - 16, 42);
    },
  };

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  var game = cfg.game === "catch" ? catchGame : cfg.game === "runner" ? runner : roulette;

  // input wiring
  function pos(e) {
    var r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  }
  stage.addEventListener("pointermove", function (e) {
    if (state !== "playing" || game !== catchGame) return;
    game.target = Math.max(0.06, Math.min(0.94, pos(e).x));
  });
  stage.addEventListener("pointerdown", function (e) {
    if (state !== "playing") return;
    if (game === catchGame) game.target = Math.max(0.06, Math.min(0.94, pos(e).x));
    else if (game === runner) game.jump();
  });
  window.addEventListener("keydown", function (e) {
    if (state !== "playing") return;
    if (game === catchGame) catchGame.keys[e.key] = true;
    if (game === runner && (e.key === " " || e.key === "ArrowUp" || e.key === "w")) { e.preventDefault(); game.jump(); }
  });
  window.addEventListener("keyup", function (e) { if (game === catchGame) catchGame.keys[e.key] = false; });

  // loop
  var last = performance.now();
  function loop(now) {
    requestAnimationFrame(loop);
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (state === "playing") {
      game.update(dt, now);
    }
    game.draw();
  }

  fit();
  game.initDraw && game.initDraw();
  startScreen();
  requestAnimationFrame(loop);

  // expose a tiny test surface (no secrets, client-side only)
  window.__BGS = {
    get state() { return state; },
    start: begin,
    config: cfg,
    game,
    score: function () { return score; },
    hits: function () { return catchGame.hits; },
    resetAttempt: function () { try { localStorage.removeItem(key); } catch (e) {} },
  };
}

export function buildGameHtml(config) {
  const json = JSON.stringify(config).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="${config.bg}">
<title>${String(config.brand).replace(/[<>&"]/g, "")} · ${String(config.title).replace(/[<>&"]/g, "")}</title>
<meta name="description" content="${String(config.subtitle).replace(/[<>&"]/g, "")}">
</head>
<body>
<noscript>이 게임을 이용하려면 JavaScript를 켜 주세요.</noscript>
<script>(${runtime.toString()})(${json});</script>
</body>
</html>`;
}

export const RUNTIME_SOURCE = runtime.toString();
