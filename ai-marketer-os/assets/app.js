/* 메디마케터 OS — 앱 로직 */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var Profile = window.Profile; /* gen.js의 전역 객체 */
  var state = { tab: "home", treat: 0, len: "std", mode: "medical", lastBlog: null, demoTk: 0, demoTimer: null };

  /* ─────────── 공통 ─────────── */
  function toast(msg) {
    var el = $("toast");
    el.textContent = msg;
    el.classList.add("on");
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.classList.remove("on"); }, 1900);
  }
  function copyText(txt, msg) {
    var done = function () { toast(msg || "복사했습니다"); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(done, function () { fallback(); });
    } else fallback();
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = txt; ta.style.position = "fixed"; ta.style.left = "-9999px";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); done(); } catch (e) { toast("복사가 막혔습니다 직접 선택해 주세요"); }
      document.body.removeChild(ta);
    }
  }
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  }

  /* ─────────── 탭 ─────────── */
  function setTab(name) {
    state.tab = name;
    var tabs = $("tabs").querySelectorAll("button");
    for (var i = 0; i < tabs.length; i++) tabs[i].classList.toggle("on", tabs[i].getAttribute("data-tab") === name);
    var panes = document.querySelectorAll(".pane");
    for (var j = 0; j < panes.length; j++) panes[j].classList.toggle("on", panes[j].id === "pane-" + name);
    $("setupBar").hidden = !(name === "blog" || name === "short" || name === "review" || name === "check");
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (name === "roi") renderRoi();
  }
  $("tabs").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-tab]");
    if (b) setTab(b.getAttribute("data-tab"));
  });
  document.querySelectorAll("[data-goto]").forEach(function (b) {
    b.addEventListener("click", function () { setTab(b.getAttribute("data-goto")); });
  });

  /* ─────────── 프로필 ─────────── */
  function loadProfile() {
    try {
      var raw = localStorage.getItem("mmos.profile");
      if (raw) {
        var p = JSON.parse(raw);
        if (p && p.ind) { Profile.ind = p.ind; Profile.treat = p.treat || 0; Profile.name = p.name || ""; Profile.area = p.area || ""; Profile.tone = p.tone || "정중"; }
      }
    } catch (e) { }
  }
  function saveProfile() {
    try {
      localStorage.setItem("mmos.profile", JSON.stringify({ ind: Profile.ind, treat: Profile.treat, name: Profile.name, area: Profile.area, tone: Profile.tone }));
    } catch (e) { }
  }

  function buildSelects() {
    var sel = $("selInd");
    var med = INDUSTRIES.filter(function (x) { return x.type === "medical"; });
    var gen = INDUSTRIES.filter(function (x) { return x.type === "general"; });
    var html = '<optgroup label="병원·의원">';
    med.forEach(function (x) { html += '<option value="' + x.id + '">' + x.label + '</option>'; });
    html += '</optgroup><optgroup label="일반 자영업">';
    gen.forEach(function (x) { html += '<option value="' + x.id + '">' + x.label + '</option>'; });
    html += '</optgroup>';
    sel.innerHTML = html;
    sel.value = Profile.ind;

    var ind = currentIndustry();
    var t = $("selTreat");
    var th = "";
    ind.treats.forEach(function (x, i) { th += '<option value="' + i + '">' + x.n + '</option>'; });
    t.innerHTML = th;
    t.value = String(Math.min(Profile.treat, ind.treats.length - 1));

    $("inpName").value = profileName();
    $("inpArea").value = profileArea();
    syncTone(Profile.tone, document.querySelectorAll("#segTone button"));
    syncNavProfile();
    renderChips();
  }

  function syncTone(tone, btns) {
    for (var i = 0; i < btns.length; i++) btns[i].classList.toggle("on", btns[i].getAttribute("data-tone") === tone);
  }
  function syncNavProfile() {
    $("navProfile").textContent = currentIndustry().label + " · " + profileName();
    $("blogMode").textContent = currentIndustry().type === "medical" ? "의료법 안전 모드" : "표시광고법 안전 모드";
    $("checkModeLbl").textContent = currentIndustry().type === "medical" ? "의료법 제56조 기준" : "표시광고법 기준";
  }

  $("selInd").addEventListener("change", function () {
    Profile.ind = this.value;
    Profile.treat = 0;
    var ind = currentIndustry();
    Profile.name = ind.defName;
    Profile.area = ind.defArea;
    if (ind.type === "general" && state.mode === "medical") { state.mode = "general"; syncMode(); }
    if (ind.type === "medical" && state.mode === "general") { state.mode = "medical"; syncMode(); }
    saveProfile();
    buildSelects();
  });
  $("selTreat").addEventListener("change", function () {
    Profile.treat = +this.value;
    saveProfile();
    syncNavProfile();
  });
  $("inpName").addEventListener("input", function () { Profile.name = this.value; saveProfile(); syncNavProfile(); });
  $("inpArea").addEventListener("input", function () { Profile.area = this.value; saveProfile(); syncNavProfile(); });
  $("segTone").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-tone]");
    if (!b) return;
    Profile.tone = b.getAttribute("data-tone");
    syncTone(Profile.tone, this.querySelectorAll("button"));
    saveProfile();
  });

  /* ─────────── 주제 칩 ─────────── */
  function renderChips() {
    var ind = currentIndustry();
    ["blogChips", "shortChips"].forEach(function (id) {
      var box = $(id);
      box.innerHTML = "";
      ind.treats.forEach(function (t, i) {
        var b = el("button", "chip" + (Profile.treat === i ? " on" : ""), t.n);
        b.type = "button";
        b.addEventListener("click", function () {
          Profile.treat = i;
          saveProfile();
          syncNavProfile();
          $("selTreat").value = String(i);
          var chips = box.querySelectorAll(".chip");
          for (var k = 0; k < chips.length; k++) chips[k].classList.remove("on");
          b.classList.add("on");
          var other = $(id === "blogChips" ? "shortChips" : "blogChips");
          if (other) {
            var oc = other.querySelectorAll(".chip");
            for (var m = 0; m < oc.length; m++) oc[m].classList.toggle("on", m === i);
          }
        });
        box.appendChild(b);
      });
    });
  }

  /* ─────────── 블로그 ─────────── */
  $("segLen").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-len]");
    if (!b) return;
    state.len = b.getAttribute("data-len");
    var all = this.querySelectorAll("button");
    for (var i = 0; i < all.length; i++) all[i].classList.toggle("on", all[i] === b);
  });

  function runBlog(again) {
    var seed = again ? Date.now() : (state.blogSeed || Date.now());
    state.blogSeed = seed;
    var blog = makeBlog({ seed: seed, long: state.len === "long" });

    /* 직접 키워드와 행동 유도 반영 */
    var kw = $("blogKw").value.trim();
    if (kw) {
      blog.titles.unshift(kw + " · " + blog.title);
      blog.title = blog.titles[0];
      blog.body = "이번 글은 " + kw + " 이야기를 함께 담았습니다\n\n" + blog.body;
      blog.tags = blog.tags.concat(["#" + kw.replace(/\s+/g, "")]);
    }
    var cta = $("blogCta").value.trim();
    if (cta) blog.body += "\n" + cta;
    blog.text = blog.title + "\n\n" + blog.body + "\n\n" + blog.tags.join(" ");

    var isMed = currentIndustry().type === "medical";
    var res = detect(blog.text, isMed ? "medical" : "general");
    var score = scoreOf(res.items, res.ctx);
    var grade = gradeOf(score);
    state.lastBlog = { text: blog.text, res: res, score: score };

    var out = $("blogOut");
    out.innerHTML = "";

    /* 본문 */
    var d1 = el("div", "doc");
    d1.innerHTML =
      '<div class="doc-h"><span class="lbl">본문</span>' +
      '<span class="pill ' + (score >= 90 ? "green" : "") + '">검수 ' + score + '점 · ' + grade.t + '</span>' +
      '<span class="sp"></span><button class="btn btn-ghost btn-sm" id="cpBlog">전체 복사</button></div>' +
      '<div class="doc-b"><h3>' + esc(blog.title) + '</h3>' +
      '<pre>' + esc(blog.body) + '</pre></div>';
    out.appendChild(d1);
    $("cpBlog").addEventListener("click", function () { copyText(blog.text, "원고를 복사했습니다"); });

    /* 제목 후보 */
    var d2 = el("div", "doc");
    var th = '<div class="doc-h"><span class="lbl">제목 ' + blog.titles.length + '안</span><span class="hint" style="font-size:11.5px;color:#737c86">검색 키워드는 앞쪽에 둡니다</span></div><div class="doc-b">';
    blog.titles.forEach(function (t, i) {
      th += '<div style="display:flex;gap:10px;align-items:flex-start;padding:7px 0;border-bottom:' + (i < blog.titles.length - 1 ? "1px solid #efede8" : "0") + '">' +
        '<span style="color:#a9b1ab;font-weight:800;font-size:12px;flex:none;width:16px">' + (i + 1) + '</span>' +
        '<span style="flex:1;font-weight:600">' + esc(t) + '</span>' +
        '<button class="btn btn-ghost btn-sm" data-t="' + i + '">복사</button></div>';
    });
    th += '</div>';
    d2.innerHTML = th;
    out.appendChild(d2);
    d2.querySelectorAll("button[data-t]").forEach(function (b) {
      b.addEventListener("click", function () { copyText(blog.titles[+b.getAttribute("data-t")], "제목을 복사했습니다"); });
    });

    /* 태그 + 검수 */
    var d3 = el("div", "doc");
    var issues = res.items.concat(res.ctx).slice(0, 3);
    var ih = '<div class="doc-h"><span class="lbl">해시태그 · 검수</span><span class="sp"></span>' +
      '<button class="btn btn-ghost btn-sm" id="cpTags">태그 복사</button></div><div class="doc-b">' +
      '<div class="tags">' + blog.tags.map(function (t) { return "<span>" + esc(t) + "</span>"; }).join("") + '</div>';
    if (issues.length) {
      ih += '<div style="margin-top:14px;border-top:1px solid #efede8;padding-top:12px">';
      issues.forEach(function (it) {
        ih += '<div style="font-size:12.5px;color:#3d464f;margin-bottom:5px"><b style="color:#b0392c">' + esc(it.text || "(문서 전체)") + '</b> · ' + esc(it.label) + '</div>';
      });
      ih += '<button class="btn btn-sm" id="goCheck" style="margin-top:6px">검수 화면에서 자세히 보기</button></div>';
    } else {
      ih += '<div style="margin-top:14px;padding-top:12px;border-top:1px solid #efede8;font-size:12.5px;color:#0d6b58;font-weight:700">금지 표현이 잡히지 않았습니다 그대로 올리셔도 됩니다</div>';
    }
    ih += '</div>';
    d3.innerHTML = ih;
    out.appendChild(d3);
    $("cpTags").addEventListener("click", function () { copyText(blog.tags.join(" "), "태그를 복사했습니다"); });
    var gc = $("goCheck");
    if (gc) gc.addEventListener("click", function () {
      $("checkSrc").value = blog.text;
      setTab("check");
      runCheck(blog.text);
    });
  }
  $("btnBlog").addEventListener("click", function () { state.blogSeed = Date.now(); runBlog(false); });
  $("btnBlogAgain").addEventListener("click", function () { runBlog(true); });

  /* ─────────── 숏폼 ─────────── */
  function runShort() {
    var s = makeThreads({ seed: Date.now() });
    var chans = {};
    $("shortChannels").querySelectorAll(".chip").forEach(function (c) { chans[c.getAttribute("data-ch")] = c.classList.contains("on"); });
    var hook = $("shortHook").value.trim();
    if (hook) {
      s.threads[0] = hook + "\n\n" + s.threads[0];
      s.insta = s.insta.replace("\n\n", "\n\n" + hook + "\n\n");
    }
    var out = $("shortOut");
    out.innerHTML = "";

    if (chans.threads) {
      s.threads.forEach(function (t, i) {
        var d = el("div", "doc");
        d.innerHTML = '<div class="doc-h"><span class="lbl">스레드 ' + (i + 1) + '편</span>' +
          '<span class="hint" style="font-size:11.5px;color:#737c86">' + t.replace(/\n/g, "").length + '자</span>' +
          '<span class="sp"></span><button class="btn btn-ghost btn-sm" data-i="' + i + '">복사</button></div>' +
          '<div class="doc-b"><pre>' + esc(t) + '</pre></div>';
        out.appendChild(d);
        d.querySelector("button[data-i]").addEventListener("click", function () { copyText(t, "스레드를 복사했습니다"); });
      });
    }
    if (chans.insta) {
      var di = el("div", "doc");
      di.innerHTML = '<div class="doc-h"><span class="lbl">인스타 캡션</span><span class="sp"></span><button class="btn btn-ghost btn-sm" id="cpInsta">복사</button></div>' +
        '<div class="doc-b"><pre>' + esc(s.insta) + '</pre></div>';
      out.appendChild(di);
      $("cpInsta").addEventListener("click", function () { copyText(s.insta, "캡션을 복사했습니다"); });
    }
    if (chans.reels) {
      var dr = el("div", "doc");
      var h = '<div class="doc-h"><span class="lbl">릴스 · 쇼츠 15초 콘티</span><span class="hint" style="font-size:11.5px;color:#737c86">나레이션은 자막과 같이 띄웁니다</span></div><div class="doc-b">';
      s.reels.forEach(function (r) {
        h += '<div style="display:grid;grid-template-columns:64px 44px 1fr;gap:10px;padding:10px 0;border-bottom:1px solid #efede8;align-items:start">' +
          '<span style="font-size:12px;font-weight:800;color:#0d6b58">' + r.t + '</span>' +
          '<span style="font-size:11.5px;font-weight:700;color:#737c86">' + r.s + '</span>' +
          '<span><b style="display:block;font-size:13.5px">' + esc(r.n) + '</b>' +
          '<span style="font-size:12px;color:#737c86">' + esc(r.v) + '</span></span></div>';
      });
      h += '</div>';
      dr.innerHTML = h;
      out.appendChild(dr);
    }
    if (!out.children.length) {
      out.innerHTML = '<div class="doc"><div class="doc-b"><div class="empty">채널을 하나 이상 골라 주세요</div></div></div>';
    }
  }
  $("shortChannels").addEventListener("click", function (e) {
    var c = e.target.closest(".chip");
    if (c) c.classList.toggle("on");
  });
  $("btnShort").addEventListener("click", runShort);

  /* ─────────── 리뷰 답글 ─────────── */
  function segValue(id) {
    var b = $(id).querySelector("button.on");
    return b ? b.getAttribute("data-rt") || b.getAttribute("data-tone") || b.getAttribute("data-mode") : "";
  }
  ["segRType", "segRTone"].forEach(function (id) {
    $(id).addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (!b) return;
      this.querySelectorAll("button").forEach(function (x) { x.classList.toggle("on", x === b); });
    });
  });

  function runReview() {
    var src = $("reviewSrc").value.trim();
    if (!src) { toast("리뷰 원문을 먼저 붙여 넣어 주세요"); return; }
    var rt = segValue("segRType");
    var tone = segValue("segRTone") || Profile.tone;
    var r = makeReplies({ text: src, type: rt === "auto" ? null : rt, tone: tone });
    var isMed = currentIndustry().type === "medical";

    var out = $("reviewOut");
    out.innerHTML = "";
    var head = el("div", "doc");
    head.innerHTML = '<div class="doc-h"><span class="lbl">분석</span>' +
      '<span class="pill">유형 <b style="margin-left:4px">' + r.type + '</b></span>' +
      '<span class="pill">말투 <b style="margin-left:4px">' + tone + '</b></span>' +
      '<span class="sp"></span><span class="hint" style="font-size:11.5px;color:#737c86">' + src.length + '자 리뷰</span></div>' +
      '<div class="doc-b"><div style="font-size:13.5px;color:#3d464f;white-space:pre-wrap">' + esc(src) + '</div></div>';
    out.appendChild(head);

    r.items.forEach(function (txt, i) {
      var res = detect(txt, isMed ? "medical" : "general");
      var badge = res.items.length
        ? '<span class="pill" style="background:#fbeceb;color:#b0392c">주의 ' + res.items.length + '건</span>'
        : '<span class="pill green">금지 표현 0건</span>';
      var d = el("div", "doc");
      d.innerHTML = '<div class="doc-h"><span class="lbl">답글 ' + (i + 1) + '안</span>' + badge +
        '<span class="sp"></span><button class="btn btn-sm" data-i="' + i + '">복사</button></div>' +
        '<div class="doc-b"><pre>' + esc(txt) + '</pre></div>';
      out.appendChild(d);
      d.querySelector("button[data-i]").addEventListener("click", function () { copyText(txt, "답글을 복사했습니다"); });
    });
    var tip = el("div", "doc");
    tip.innerHTML = '<div class="doc-b" style="font-size:12.5px;color:#737c86">불만 리뷰는 24시간 안에 답글을 다는 편이 좋습니다 답글에는 진료 내용과 개인정보를 쓰지 않고 대표번호로 안내합니다</div>';
    out.appendChild(tip);
  }
  $("btnReview").addEventListener("click", runReview);

  /* ─────────── 검수 ─────────── */
  var PRESETS = {
    derma: "국내 최초 리프팅 장비를 도입해 100% 성공을 보장합니다\n부작용은 전혀 없고 당일 바로 일상생활이 가능합니다\n전후 사진을 보시면 차이를 바로 아실 수 있습니다\n이번 달 개원 기념으로 50% 할인 이벤트, 선착순 20명",
    dental: "국내 최초 원데이 임플란트, 통증 없이 하루 만에 완성됩니다\n100% 성공률을 보장하며 재수술 걱정이 없습니다\n다른 병원에서 실패한 분들도 저희를 찾아주십니다\n개원 기념 50만원 파격 할인, 선착순 30명",
    kmedi: "2주에 5kg 감량을 보장합니다 요요는 없습니다\n허리 통증을 완치하고 재발 없이 관리해 드립니다\n대한민국 대표 한의원으로 인정받았습니다\n첫 방문 무료 상담, 이번 달 30% 할인 이벤트",
    food: "광주에서 최고로 맛있는 한정식집입니다\n100% 국내산 재료만 사용하고 방부제는 절대 넣지 않습니다\n옆 가게보다 훨씬 낫습니다\n이번 주 선착순 30팀 30% 할인",
    cafe: "수완동 최고의 카페, 전국 1위 원두를 사용합니다\n모든 음료 100% 만족 보장\n방문 후기 남기면 쿠폰 증정, 선착순 50명\n다른 카페보다 훨씬 저렴합니다",
    hair: "대전에서 가장 잘하는 미용실, 1등 헤어샵입니다\n손상 없이 100% 원하는 색으로 완벽하게 나옵니다\n첫 방문 30% 할인, 선착순 예약\n다른 곳에서 망한 머리도 책임집니다",
    pilates: "8주 만에 10kg 감량을 보장합니다\n허리 통증을 완치하고 재발 없이 관리합니다\n송파 1위 필라테스, 최고의 강사진\n체험 수업 무료, 선착순 20명"
  };

  function syncMode() {
    var btns = $("segMode").querySelectorAll("button");
    for (var i = 0; i < btns.length; i++) btns[i].classList.toggle("on", btns[i].getAttribute("data-mode") === state.mode);
  }
  $("segMode").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-mode]");
    if (!b) return;
    state.mode = b.getAttribute("data-mode");
    syncMode();
    renderPresets();
  });

  function renderPresets() {
    var box = $("checkPresets");
    box.innerHTML = "";
    INDUSTRIES.filter(function (x) { return x.type === (state.mode === "medical" ? "medical" : "general"); }).forEach(function (ind) {
      var b = el("button", "chip", ind.label);
      b.type = "button";
      b.addEventListener("click", function () {
        $("checkSrc").value = PRESETS[ind.id] || "";
        runCheck();
      });
      box.appendChild(b);
    });
  }

  function runCheck(textArg) {
    var text = (typeof textArg === "string" ? textArg : $("checkSrc").value) || "";
    if (!text.trim()) { toast("검수할 문구를 먼저 넣어 주세요"); return; }
    var res = detect(text, state.mode);
    var score = scoreOf(res.items, res.ctx);
    var g = gradeOf(score);
    var all = res.items.concat(res.ctx);

    var out = $("checkOut");
    out.innerHTML = "";
    var doc = el("div", "doc");
    var h = '<div class="doc-h"><span class="lbl">검수 결과</span><span class="pill">' + (state.mode === "medical" ? "의료법" : "표시광고법") + '</span>' +
      '<span class="sp"></span><span class="hint" style="font-size:11.5px;color:#737c86">' + all.length + '건 발견 · ' + text.length.toLocaleString() + '자</span></div><div class="doc-b">';

    var highs = all.filter(function (x) { return levelOf(x) === "high"; }).length;
    var mids = all.filter(function (x) { return levelOf(x) === "mid"; }).length;
    h += '<div class="scorecard"><div class="ring" style="--p:' + score + ';background:conic-gradient(' + g.c + ' calc(' + score + ' * 1%), #ece9e2 0)"><div class="in"><div><b style="color:' + g.c + '">' + score + '</b><small>SAFETY</small></div></div></div>' +
      '<div class="scoremeta"><h3 style="color:' + g.c + '">' + g.t + '</h3><p>' + g.d + '</p><div class="tally">' +
      (highs ? '<span class="hi">금지 위험 ' + highs + '</span>' : '') +
      (mids ? '<span class="mi">주의 ' + mids + '</span>' : '') +
      (!highs && !mids ? '<span class="ok">위반 표현 없음</span>' : '') + '</div></div></div>';

    var hl = '<div class="hlbox" id="hlbox">';
    if (!res.items.length) hl += esc(text);
    else {
      var pos = 0;
      res.items.forEach(function (it, idx) {
        hl += esc(text.slice(pos, it.start)) + '<mark class="' + levelOf(it) + '" data-idx="' + idx + '">' + esc(it.text) + '</mark>';
        pos = it.end;
      });
      hl += esc(text.slice(pos));
    }
    hl += '</div>';

    var fg = '<div class="findings">';
    if (!all.length) {
      fg += '<div class="fitem" style="cursor:default"><div style="font-size:14px;color:#0d6b58;font-weight:800">금지 패턴이 잡히지 않았습니다</div><div style="font-size:12.5px;color:#737c86;margin-top:4px">근거 없는 수치와 경력 표기는 한 번 더 확인하세요</div></div>';
    } else {
      fg += '<h4>지적 사항 ' + all.length + '건</h4>';
      all.forEach(function (it, idx) {
        var lv = levelOf(it);
        var cat = CATS[it.cat];
        fg += '<div class="fitem ' + lv + '" data-f="' + idx + '">' +
          '<div class="ftop"><span class="badge ' + lv + '">' + (lv === "high" ? "금지 위험" : lv === "mid" ? "주의" : "참고") + '</span>' +
          '<span class="badge cat">' + cat.name + '</span>' +
          '<span style="font-size:11.5px;color:#737c86;font-weight:700">' + esc(it.label || "") + '</span></div>' +
          '<div class="quote">“' + esc(it.text || "(문서 전체)") + '”</div>' +
          '<p class="why">' + esc(it.why || (state.mode === "medical" ? cat.why : (cat.gWhy || cat.why))) + '</p>' +
          '<span class="law">' + esc((state.mode === "medical" ? cat.law : cat.gLaw)) + '</span>' +
          (it.alt ? '<div class="fixline"><b>대체 문구</b>' + (it.alt ? esc(it.alt) : "(삭제)") + '</div>' :
            '<div class="fixline"><b>수정 방향</b>' + esc(it.fix || (state.mode === "medical" ? cat.fix : (cat.gFix || cat.fix))) + '</div>') +
          '</div>';
      });
    }
    fg += '</div>';

    var fixed = res.items.length ? buildFixed(text, res.items, state.mode) : "";
    h += hl + fg;
    if (fixed) {
      h += '<div style="margin-top:16px"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">' +
        '<h4 style="font-size:13px;margin:0;color:#737c86;font-weight:800">1차 자동 교정본</h4>' +
        '<button class="btn btn-sm" id="cpFixed">교정본 복사</button></div>' +
        '<textarea class="inp" id="fixed" rows="8" spellcheck="false"></textarea>' +
        '<p class="note">자동 치환 결과입니다 문장 흐름과 사실관계는 사람이 한 번 더 다듬어야 합니다</p></div>';
    }
    h += '</div>';
    doc.innerHTML = h;
    out.appendChild(doc);

    if (fixed) {
      $("fixed").value = fixed;
      $("cpFixed").addEventListener("click", function () { copyText(fixed, "교정본을 복사했습니다"); });
    }
    out.querySelectorAll(".fitem[data-f]").forEach(function (node) {
      node.addEventListener("click", function () {
        var idx = node.getAttribute("data-f");
        var mk = out.querySelector('mark[data-idx="' + idx + '"]');
        out.querySelectorAll("mark.on").forEach(function (m) { m.classList.remove("on"); });
        if (mk) { mk.classList.add("on"); mk.scrollIntoView({ block: "center", behavior: "smooth" }); }
        out.querySelectorAll(".fitem.on").forEach(function (f) { f.classList.remove("on"); });
        node.classList.add("on");
      });
    });
    out.querySelectorAll("mark").forEach(function (mk) {
      mk.addEventListener("click", function () {
        var f = out.querySelector('.fitem[data-f="' + mk.getAttribute("data-idx") + '"]');
        if (f) f.click();
      });
    });
  }
  $("btnCheck").addEventListener("click", function () { runCheck(); });
  $("btnClear").addEventListener("click", function () { $("checkSrc").value = ""; $("checkOut").innerHTML = '<div class="doc"><div class="doc-b"><div class="empty"><div class="big">✓</div>문구를 넣고 검수 실행을 눌러 주세요</div></div></div>'; });

  /* ─────────── ROI ─────────── */
  function renderRoi() {
    var o = {
      salary: +$("roiSalary").value, burden: +$("roiBurden").value, auto: +$("roiAuto").value,
      count: +$("roiCount").value, minutes: +$("roiMinutes").value, setup: +$("roiSetup").value
    };
    var r = calcROI(o);
    var max = Math.max(r.staffCost, r.agency, r.auto, 1);
    var out = $("roiOut");
    out.innerHTML =
      '<div class="roi-grid">' +
      '<div class="kpi-card dark"><div class="t">월 절감액</div><div class="v">' + r.monthlySave.toLocaleString("ko-KR") + '<small>원</small></div>' +
      '<div class="d">직원 총원가 ' + r.staffCost.toLocaleString("ko-KR") + '원 − 자동화 ' + r.auto.toLocaleString("ko-KR") + '원</div></div>' +
      '<div class="kpi-card"><div class="t">연 절감액</div><div class="v">' + (r.yearSave / 10000).toLocaleString("ko-KR") + '<small>만원</small></div>' +
      '<div class="d">3년 누적 ' + Math.round(r.threeYear / 10000).toLocaleString("ko-KR") + '만원 (구축비 반영)</div></div>' +
      '<div class="kpi-card"><div class="t">투자 회수</div><div class="v">' + r.paybackDays + '<small>일</small></div>' +
      '<div class="d">구축비 ' + r.setup.toLocaleString("ko-KR") + '원 기준</div></div>' +
      '<div class="kpi-card"><div class="t">월 1건당 원가</div><div class="v">' + r.perPiece.toLocaleString("ko-KR") + '<small>원</small></div>' +
      '<div class="d">직원이 처리하면 ' + r.staffPerPiece.toLocaleString("ko-KR") + '원</div></div>' +
      '</div>' +
      '<div class="doc" style="margin-top:14px"><div class="doc-h"><span class="lbl">월 비용 비교</span><span class="hint" style="font-size:11.5px;color:#737c86">콘텐츠 ' + o.count + '건 · 건당 ' + o.minutes + '분 기준</span></div>' +
      '<div class="doc-b bars">' +
      barRow("직원 채용", r.staffCost, max, "a", "4대보험·퇴직 포함") +
      barRow("마케팅 대행사", r.agency, max, "b", "월 200만 원 가정") +
      barRow("메디마케터", r.auto, max, "c", "월 관리 대행 기준") +
      '</div></div>' +
      '<div class="doc" style="margin-top:12px"><div class="doc-h"><span class="lbl">3년 총비용</span></div><div class="doc-b">' +
      '<div style="font-size:13.5px;line-height:2">' +
      '직원 채용 · ' + (r.staffCost * 36 / 10000).toLocaleString("ko-KR") + '만원<br>' +
      '마케팅 대행사 · ' + (r.agency * 36 / 10000).toLocaleString("ko-KR") + '만원<br>' +
      '<b>메디마케터 · ' + Math.round((r.auto * 36 + r.setup) / 10000).toLocaleString("ko-KR") + '만원</b>' +
      '</div>' +
      '<div style="margin-top:12px;padding-top:12px;border-top:1px solid #efede8;font-size:12.5px;color:#3d464f">' +
      '매달 사람이 쓰던 <b>' + r.hours + '시간</b>을 콘텐츠 제작에서 빼면, 그 시간에 진료와 상담에 집중할 수 있습니다' +
      '</div></div></div>';
  }
  function barRow(label, val, max, cls, note) {
    var w = Math.max(3, Math.round(val / max * 100));
    return '<div class="bar-row"><div class="bar-top"><span>' + label + '</span><span>' + val.toLocaleString("ko-KR") + '원 · ' + note + '</span></div>' +
      '<div class="bar"><i class="' + cls + '" style="width:' + w + '%"></i></div></div>';
  }
  ["roiSalary", "roiBurden", "roiAuto", "roiCount", "roiMinutes", "roiSetup"].forEach(function (id) {
    $(id).addEventListener("input", renderRoi);
  });
  $("btnRoi").addEventListener("click", function () { renderRoi(); toast("다시 계산했습니다"); });

  /* ─────────── 자동 시연 ─────────── */
  var DEMO_STEPS = ["블로그 원고", "숏폼 카피", "리뷰 답글", "의료법 검수", "절감 계산"];
  function sleep(ms, tk) {
    return new Promise(function (res, rej) {
      setTimeout(function () { tk === state.demoTk ? res() : rej("cancel"); }, ms);
    });
  }
  function setDemoStep(i) {
    var box = $("demoSteps");
    box.innerHTML = DEMO_STEPS.map(function (s, k) {
      return '<span class="' + (k === i - 1 ? "on" : k < i - 1 ? "done" : "") + '">' + (k + 1) + ' ' + s + '</span>';
    }).join("");
    $("dStepNo").textContent = i + " / 5";
    $("dProg").style.width = ((i - 1) / 5 * 100) + "%";
  }
  function dFields(rows) {
    $("dFields").innerHTML = rows.map(function (r) {
      return '<div class="dfield"><b>' + r[0] + '</b><span>' + r[1] + '</span></div>';
    }).join("");
  }
  function dDocHead(lbl, cls) {
    $("dDoc").innerHTML = '<div class="dlbl">' + lbl + '</div><div class="typing' + (cls ? " " + cls : "") + ' caret"></div>';
    return $("dDoc").querySelector(".typing");
  }
  async function typeInto(node, text, per, tk) {
    var i = 0, step = 2;
    while (i < text.length) {
      i = Math.min(text.length, i + step);
      node.textContent = text.slice(0, i);
      await sleep(per, tk);
    }
    node.classList.remove("caret");
  }

  async function runDemo() {
    if (!(state.demoTk >= 0)) return;
    state.demoTk++;
    var tk = state.demoTk;
    var saved = { ind: Profile.ind, treat: Profile.treat, name: Profile.name, area: Profile.area, tone: Profile.tone };
    Profile.ind = "derma"; Profile.treat = 0; Profile.name = "뷰티온 피부과"; Profile.area = "서울 강남구"; Profile.tone = "정중";

    var demo = $("demo");
    demo.classList.add("on");
    $("dDoc").innerHTML = "";
    clearInterval(state.demoTimer);
    var t0 = Date.now();
    state.demoTimer = setInterval(function () {
      var s = Math.floor((Date.now() - t0) / 1000);
      $("dTime").textContent = String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
    }, 250);

    try {
      /* 1 블로그 */
      setDemoStep(1);
      $("dLabel").textContent = "STEP 1 · 5분이면 끝";
      $("dTitle").textContent = "블로그 원고";
      $("dDesc").textContent = "지역과 진료 키워드만 넣으면 검색에 걸리는 원고가 나옵니다";
      dFields([["업종", "피부과"], ["진료", "레이저토닝"], ["상호", "뷰티온 피부과"], ["지역", "서울 강남구"]]);
      var b = makeBlog({ seed: 7 });
      var node = dDocHead("BLOG · 검색 원고");
      var head = b.title + "\n\n" + b.body.split("\n").slice(0, 9).join("\n");
      await typeInto(node, head, 17, tk);
      await sleep(700, tk);

      /* 2 숏폼 */
      setDemoStep(2);
      $("dLabel").textContent = "STEP 2 · 같은 소재로";
      $("dTitle").textContent = "숏폼 카피";
      $("dDesc").textContent = "스레드·인스타·릴스 카피를 한 번에 뽑습니다";
      dFields([["채널", "스레드 · 인스타 · 릴스"], ["소재", "레이저토닝"], ["금지 표현", "자동 회피"]]);
      var s = makeThreads({ seed: 3 });
      node = dDocHead("THREADS · 스레드 1편");
      await typeInto(node, s.threads[0], 15, tk);
      await sleep(700, tk);

      /* 3 리뷰 */
      setDemoStep(3);
      $("dLabel").textContent = "STEP 3 · 불만 리뷰도";
      $("dTitle").textContent = "리뷰 답글";
      $("dDesc").textContent = "유형을 판별하고 말투에 맞는 답글 3안을 만듭니다";
      dFields([["리뷰", "예약하고 40분 대기"], ["판별", "불만"], ["말투", "정중"]]);
      node = dDocHead("PLACE · 답글 1안");
      var r = makeReplies({ text: "예약하고 갔는데 40분 기다렸어요 설명도 짧았고 기분이 별로였습니다", tone: "정중" });
      await typeInto(node, r.items[0], 14, tk);
      await sleep(700, tk);

      /* 4 검수 */
      setDemoStep(4);
      $("dLabel").textContent = "STEP 4 · 올리기 전 3초";
      $("dTitle").textContent = "의료법 검수";
      $("dDesc").textContent = "금지 표현을 짚고 근거 조항과 교정본을 함께 줍니다";
      dFields([["기준", "의료법 제56조"], ["패턴", P.length + "개"], ["전송", "없음 · 브라우저"]])
      node = dDocHead("CHECK · 아래 문구를 검수합니다", "small");
      var bad = "국내 최초 리프팅 장비로 100% 성공을 보장합니다\n부작용은 전혀 없고 전후 사진으로 확인하세요\n개원 기념 50% 할인, 선착순 20명";
      await typeInto(node, bad, 14, tk);
      await sleep(300, tk);
      var res = detect(bad, "medical");
      var sc = scoreOf(res.items, res.ctx);
      $("dDoc").innerHTML =
        '<div class="dlbl">CHECK · 검수 결과</div>' +
        '<div class="demo-score"><div class="ring" id="dRing" style="--p:0;background:conic-gradient(#b0392c 0%, #e7e4dd 0)"><div class="in"><div><b id="dScore" style="color:#b0392c">100</b><small>SAFETY</small></div></div></div>' +
        '<div><div style="font-weight:850;font-size:18px;color:#b0392c">' + gradeOf(sc).t + '</div>' +
        '<div style="font-size:13px;color:#3d464f">금지 표현 ' + res.items.length + '건이 잡혔습니다</div></div></div>' +
        '<div class="hlbox" style="font-size:13px">' +
        (function () {
          var out = "", pos = 0;
          res.items.forEach(function (it) {
            out += esc(bad.slice(pos, it.start)) + '<mark class="' + levelOf(it) + '">' + esc(it.text) + '</mark>';
            pos = it.end;
          });
          return out + esc(bad.slice(pos));
        })() + '</div>' +
        '<div style="font-size:12.5px;color:#3d464f;line-height:1.9">' +
        res.items.slice(0, 4).map(function (it) { return '· ' + esc(it.text) + ' → ' + esc(it.alt || "삭제") + ' <span style="color:#8b948c">(' + esc(it.label) + ')</span>'; }).join("<br>") +
        '</div>';
      var ring = $("dRing"), num = $("dScore");
      var start = performance.now();
      await new Promise(function (done) {
        function tick(now) {
          if (tk !== state.demoTk) return done();
          var p = Math.min(1, (now - start) / 900);
          var v = Math.round(100 + (sc - 100) * p);
          num.textContent = v;
          ring.style.background = "conic-gradient(#b0392c " + v + "%, #e7e4dd 0)";
          if (p < 1) requestAnimationFrame(tick); else done();
        }
        requestAnimationFrame(tick);
      });
      await sleep(1400, tk);

      /* 5 ROI */
      setDemoStep(5);
      $("dLabel").textContent = "STEP 5 · 숫자로 증명";
      $("dTitle").textContent = "인건비 절감";
      $("dDesc").textContent = "직원과 대행사 비용을 같은 기준으로 비교합니다";
      dFields([["직원 급여", "월 250만원"], ["자동화", "월 49만원"], ["구축비", "49만원"]]);
      var roi = calcROI({ salary: 2500000, burden: 12, auto: 490000, count: 20, minutes: 90, setup: 490000 });
      $("dDoc").innerHTML =
        '<div class="dlbl">ROI · 월 비용 비교</div>' +
        '<div style="font-size:52px;font-weight:850;letter-spacing:-.04em;line-height:1.1;margin:10px 0 4px">월 ' + Math.round(roi.monthlySave / 10000) + '만원 절감</div>' +
        '<div style="font-size:14px;color:#3d464f;margin-bottom:22px">직원 총원가 ' + roi.staffCost.toLocaleString("ko-KR") + '원 → 메디마케터 ' + roi.auto.toLocaleString("ko-KR") + '원</div>' +
        '<div class="bars">' +
        '<div class="bar-row"><div class="bar-top"><span>직원 채용</span><span>' + roi.staffCost.toLocaleString("ko-KR") + '원</span></div><div class="bar"><i style="width:100%;background:#c9c4b8"></i></div></div>' +
        '<div class="bar-row"><div class="bar-top"><span>마케팅 대행사</span><span>' + roi.agency.toLocaleString("ko-KR") + '원</span></div><div class="bar"><i style="width:' + (roi.agency / roi.staffCost * 100) + '%;background:#9fb4ab"></i></div></div>' +
        '<div class="bar-row"><div class="bar-top"><span>메디마케터</span><span>' + roi.auto.toLocaleString("ko-KR") + '원</span></div><div class="bar"><i style="width:' + (roi.auto / roi.staffCost * 100) + '%;background:#0d6b58"></i></div></div>' +
        '</div>' +
        '<div style="display:flex;gap:10px;margin-top:26px;flex-wrap:wrap">' +
        '<div style="flex:1;min-width:130px;border:1px solid #e4e1da;border-radius:12px;padding:14px"><div style="font-size:11px;color:#737c86;font-weight:800">연 절감</div><div style="font-size:24px;font-weight:850">' + Math.round(roi.yearSave / 10000) + '만원</div></div>' +
        '<div style="flex:1;min-width:130px;border:1px solid #e4e1da;border-radius:12px;padding:14px"><div style="font-size:11px;color:#737c86;font-weight:800">투자 회수</div><div style="font-size:24px;font-weight:850">' + roi.paybackDays + '일</div></div>' +
        '<div style="flex:1;min-width:130px;border:1px solid #e4e1da;border-radius:12px;padding:14px"><div style="font-size:11px;color:#737c86;font-weight:800">월 절약 시간</div><div style="font-size:24px;font-weight:850">' + roi.hours + '시간</div></div>' +
        '</div>' +
        '<div style="margin-top:22px;font-size:12.5px;color:#737c86">이 화면 그대로 상담 자료로 쓸 수 있습니다</div>';
      $("dProg").style.width = "100%";
      await sleep(2600, tk);

      /* 마무리 */
      $("dLabel").textContent = "DONE";
      $("dTitle").textContent = "1인 마케팅실 완성";
      $("dDesc").textContent = "원고·카피·답글·검수·계산까지 한 화면에서 끝납니다";
      dFields([["완료", "원고 · 카피 · 답글 · 검수 · 계산"], ["소요", "18초"], ["서버", "사용하지 않음"]]);
      $("dDoc").innerHTML =
        '<div style="min-height:58vh;display:flex;align-items:center;justify-content:center;text-align:center;padding:20px">' +
        '<div><div style="font-size:13px;letter-spacing:.2em;color:#8b948c;font-weight:800">MEDIMARKETER OS</div>' +
        '<div style="font-size:42px;font-weight:850;letter-spacing:-.04em;margin:16px 0 10px;line-height:1.25">마케터 6명 몫을<br>원장님 혼자 5분에</div>' +
        '<div style="font-size:14.5px;color:#3d464f">블로그 · 숏폼 · 리뷰 답글 · 의료법 검수 · 절감 계산</div>' +
        '<div style="display:flex;justify-content:center;gap:8px;margin-top:26px">' +
        '<button class="btn btn-acc" id="dReplay">다시 재생</button>' +
        '<button class="btn" id="dClose2">닫기</button></div></div></div>';
      $("dReplay").addEventListener("click", function () { runDemo(); });
      $("dClose2").addEventListener("click", closeDemo);
    } catch (e) {
      if (e !== "cancel") console.warn(e);
    }
  }

  function closeDemo() {
    state.demoTk++;
    clearInterval(state.demoTimer);
    $("demo").classList.remove("on");
  }
  $("btnDemoTop").addEventListener("click", runDemo);
  $("btnHeroDemo").addEventListener("click", runDemo);
  $("cardDemo").addEventListener("click", runDemo);
  $("btnDemoClose").addEventListener("click", closeDemo);
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && $("demo").classList.contains("on")) closeDemo();
  });

  /* ─────────── 부팅 ─────────── */
  loadProfile();
  buildSelects();
  renderPresets();
  syncMode();
  renderRoi();
  $("statPatterns").textContent = P.length;
})();
