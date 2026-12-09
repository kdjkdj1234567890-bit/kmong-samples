(function () {
  "use strict";

  /* ---------- 수익·대출 계산기 ---------- */
  var PRICE = 48000;      // 매매가 (만원)
  var DEPOSIT = 5000;     // 승계 보증금
  var ACQ = 2208;         // 취득세 4.6%
  var RENT = 110;         // 월 임대료 (부가세 별도, 만원)
  var REAL = PRICE - DEPOSIT;

  var loan = document.getElementById("loan");
  var rate = document.getElementById("rate");
  var loanOut = document.getElementById("loanOut");
  var rateOut = document.getElementById("rateOut");
  var outInterest = document.getElementById("outInterest");
  var outNet = document.getElementById("outNet");
  var outEquity = document.getElementById("outEquity");
  var outYear = document.getElementById("outYear");
  var outYield = document.getElementById("outYield");
  var bigLabel = document.querySelector(".out-row.big span");
  var bigVal = document.querySelector(".out-row.big b");

  var mode = "interest";

  function eok(m) {
    m = Math.round(m);
    if (m === 0) return "0";
    var e = Math.floor(m / 10000);
    var rest = m % 10000;
    if (e && rest) return e + "억 " + rest.toLocaleString("ko-KR");
    if (e) return e + "억";
    return rest.toLocaleString("ko-KR") + "만";
  }
  function man(m) {
    var r = Math.round(m * 10) / 10;
    if (Math.abs(r) >= 100) r = Math.round(r);
    return (r % 1 === 0 ? r.toFixed(0) : r.toFixed(1)) + "만";
  }

  function calc() {
    if (!loan) return;
    var L = Number(loan.value);
    var R = Number(rate.value) / 100;
    var monthlyInterest = L * R / 12;
    var monthlyPay = monthlyInterest;

    if (mode === "amort") {
      var i = R / 12, n = 360;
      monthlyPay = i === 0 ? L / n : (L * i) / (1 - Math.pow(1 + i, -n));
    }

    var equity = REAL + ACQ - L;
    var yearNet = RENT * 12 - monthlyInterest * 12;
    var yieldPct = equity > 0 ? (yearNet / equity) * 100 : 0;
    var net = RENT - monthlyPay;

    loanOut.textContent = eok(L);
    rateOut.textContent = rate.value + "%";
    outInterest.textContent = man(monthlyPay);
    bigVal.textContent = man(monthlyPay);
    bigLabel.textContent = mode === "amort" ? "월 상환액 (원리금)" : "월 이자";

    outNet.textContent = (net >= 0 ? "+" : "−") + man(Math.abs(net));
    outNet.classList.toggle("neg", net < 0);
    outEquity.textContent = eok(equity);
    outYear.textContent = (yearNet >= 0 ? "+" : "−") + man(Math.abs(yearNet));
    outYear.classList.toggle("neg", yearNet < 0);
    outYield.textContent = (yieldPct >= 0 ? "" : "−") + Math.abs(yieldPct).toFixed(2) + "%";
    outYield.classList.toggle("neg", yieldPct < 0);
  }

  if (loan && rate) {
    loan.addEventListener("input", calc);
    rate.addEventListener("input", calc);
    document.querySelectorAll(".mode-b").forEach(function (b) {
      b.addEventListener("click", function () {
        mode = b.dataset.mode;
        document.querySelectorAll(".mode-b").forEach(function (x) { x.classList.remove("is-on"); });
        b.classList.add("is-on");
        calc();
      });
    });
    calc();
  }

  /* ---------- 갤러리 필터 ---------- */
  var gal = document.getElementById("gal");
  var shots = gal ? Array.prototype.slice.call(gal.querySelectorAll(".shot")) : [];
  var galCta = document.getElementById("galCta");

  document.querySelectorAll(".tab").forEach(function (tab) {
    tab.addEventListener("click", function () {
      document.querySelectorAll(".tab").forEach(function (t) {
        t.classList.remove("is-on");
        t.setAttribute("aria-pressed", "false");
      });
      tab.classList.add("is-on");
      tab.setAttribute("aria-pressed", "true");
      var cat = tab.dataset.cat;
      shots.forEach(function (s) {
        s.classList.toggle("hide", cat !== "all" && s.dataset.cat !== cat);
      });
      if (galCta) galCta.classList.toggle("hide", cat !== "all");
    });
  });

  /* ---------- 라이트박스 ---------- */
  var lb = document.getElementById("lb");
  var lbImg = document.getElementById("lbImg");
  var lbCap = document.getElementById("lbCap");
  var lbC = document.getElementById("lbC");
  var idx = 0;
  var list = [];

  function fullSrc(img) {
    var ss = img.getAttribute("srcset") || "";
    var parts = ss.split(",").map(function (s) { return s.trim().split(" ")[0]; }).filter(Boolean);
    return parts.length ? parts[parts.length - 1] : img.getAttribute("src");
  }

  function collect() {
    list = shots.filter(function (s) { return !s.classList.contains("hide"); });
  }

  function show(n) {
    if (!list.length) return;
    idx = (n + list.length) % list.length;
    var shot = list[idx];
    var img = shot.querySelector("img");
    var cap = shot.querySelector(".shot-cap");
    lbImg.src = fullSrc(img);
    lbImg.alt = img.alt || "";
    lbCap.innerHTML = cap ? cap.innerHTML : "";
    lbC.textContent = (idx + 1) + " / " + list.length;
  }

  function openLb(shot) {
    collect();
    show(list.indexOf(shot));
    lb.hidden = false;
    document.body.style.overflow = "hidden";
    document.getElementById("lbX").focus();
  }
  function closeLb() {
    lb.hidden = true;
    document.body.style.overflow = "";
  }

  shots.forEach(function (s) {
    s.addEventListener("click", function () { openLb(s); });
  });
  if (lb) {
    document.getElementById("lbX").addEventListener("click", closeLb);
    document.getElementById("lbP").addEventListener("click", function () { show(idx - 1); });
    document.getElementById("lbN").addEventListener("click", function () { show(idx + 1); });
    lb.addEventListener("click", function (e) {
      if (e.target === lb) closeLb();
    });
    document.addEventListener("keydown", function (e) {
      if (lb.hidden) return;
      if (e.key === "Escape") closeLb();
      if (e.key === "ArrowLeft") { show(idx - 1); e.preventDefault(); }
      if (e.key === "ArrowRight") { show(idx + 1); e.preventDefault(); }
    });
    var sx = 0, sy = 0;
    lb.addEventListener("touchstart", function (e) {
      sx = e.touches[0].clientX; sy = e.touches[0].clientY;
    }, { passive: true });
    lb.addEventListener("touchend", function (e) {
      var dx = e.changedTouches[0].clientX - sx;
      var dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) show(dx < 0 ? idx + 1 : idx - 1);
    }, { passive: true });
  }

  /* ---------- 스크롤 등장 ---------- */
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reduce && "IntersectionObserver" in window) {
    var targets = document.querySelectorAll(
      ".sec-head, .tabs, .card, .steps li, .callout, .calc, .loc-txt, .route, .rg, .cav, .spec > div, .ask-list li, .faq details"
    );
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add("in");
          io.unobserve(en.target);
        }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });

    targets.forEach(function (t, i) {
      t.classList.add("rv");
      t.style.transitionDelay = Math.min(i % 6, 5) * 45 + "ms";
      io.observe(t);
    });
  }
})();
