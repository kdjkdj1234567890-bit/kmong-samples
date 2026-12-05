/* 리걸가드 UI */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var state = { mode: 'shop', result: null, lastText: '' };

  var el = {
    doc: $('#docText'),
    count: $('#inputCount'),
    sampleRow: $('#sampleRow'),
    hint: $('#modeHint'),
    empty: $('#emptyState'),
    body: $('#resultBody'),
    meta: $('#resultMeta'),
    issues: $('#issues'),
    missingBlock: $('#missingBlock'),
    missingList: $('#missingList'),
    missingCount: $('#missingCount'),
    greenBlock: $('#greenBlock'),
    greenList: $('#greenList'),
    greenCount: $('#greenCount'),
    vscore: $('#vscore'),
    vgauge: $('#vgauge'),
    vlevel: $('#vlevel'),
    vsummary: $('#vsummary'),
    vchips: $('#vchips'),
    sheet: $('#pricing'),
    sheetBody: $('#sheetBody'),
    toast: $('#toast'),
    heroScore: $('#heroScore'),
    heroRing: $('#heroRing'),
    heroLevel: $('#heroLevel')
  };

  var MODE_NAME = { shop: '상가 임대차', franchise: '프랜차이즈 가맹', service: '용역·외주' };
  var MODE_LAW = {
    shop: '상가건물임대차보호법', franchise: '가맹사업거래의 공정화에 관한 법률', service: '민법·하도급법'
  };
  var MODE_PH = {
    shop: '계약서의 조항·특약 부분을 그대로 붙여넣으세요\n\n예) 제5조 임차인은 계약 종료 시 원상복구 비용 전액을 부담한다\n\n전체 계약서가 아니어도 됩니다 · 특약사항만 넣어도 점검됩니다',
    franchise: '가맹계약서의 조항·특약 부분을 그대로 붙여넣으세요\n\n예) 가맹금은 어떠한 경우에도 반환하지 않는다\n\n정보공개서와 계약서 원문을 그대로 넣어도 됩니다',
    service: '용역계약서의 조항을 그대로 붙여넣으세요\n\n예) 수정은 발주자가 만족할 때까지 무제한으로 진행한다\n\n외주·개발·디자인 계약 모두 점검됩니다'
  };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.toast.hidden = true; }, 1900);
  }

  function copy(text) {
    var done = function () { toast('복사했습니다'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallback(text, done); });
    } else fallback(text, done);
  }
  function fallback(text, done) {
    var t = document.createElement('textarea');
    t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select();
    try { document.execCommand('copy'); done(); } catch (e) { toast('복사가 막혔습니다 직접 선택해 주세요'); }
    document.body.removeChild(t);
  }

  /* ── 모드 ── */
  function setMode(m) {
    var cur = (el.doc.value || '').trim();
    if (cur) {
      var isSample = false;
      Object.keys(LG.samples).forEach(function (k) {
        (LG.samples[k] || []).forEach(function (s) { if (s.text.trim() === cur) isSample = true; });
      });
      if (isSample) { el.doc.value = ''; updateCount(); }
    }
    state.mode = m;
    var btns = document.querySelectorAll('.mode');
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i].getAttribute('data-mode') === m;
      btns[i].classList.toggle('on', on);
      btns[i].setAttribute('aria-selected', on ? 'true' : 'false');
    }
    renderSamples();
    el.sheet.hidden = true;
    el.doc.setAttribute('placeholder', MODE_PH[m]);
    el.hint.textContent = MODE_NAME[m] + ' 모드 · ' + MODE_LAW[m] + ' 기준으로 점검합니다';
    if (state.result && state.result.mode !== m) {
      state.result = null;
      el.body.hidden = true;
      el.empty.hidden = false;
      el.meta.textContent = '아직 검사하지 않았습니다';
      setHero(null);
    }
  }

  function setHero(r) {
    document.getElementById('statRed').textContent = r ? r.red : 0;
    document.getElementById('statAmber').textContent = r ? r.amber : 0;
    document.getElementById('statGreen').textContent = r ? r.green : 0;
    if (!r) {
      el.heroScore.textContent = '—';
      el.heroLevel.textContent = '검사 전';
      el.heroRing.style.background = 'conic-gradient(#26324a 0deg,#26324a 360deg)';
      return;
    }
    el.heroScore.textContent = r.score;
    el.heroLevel.textContent = r.score + '점 · ' + (r.level === 'ok' ? '안전' : r.level === 'warn' ? '주의' : '위험');
    var color = r.level === 'ok' ? '#3ecf8e' : r.level === 'warn' ? '#f5b942' : '#e5484d';
    el.heroRing.style.background = 'conic-gradient(' + color + ' ' + (r.score * 3.6) + 'deg,#26324a ' + (r.score * 3.6) + 'deg)';
  }

  function renderSamples() {
    var list = LG.samples[state.mode] || [];
    var html = '';
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      html += '<button class="sbtn" data-sample="' + esc(s.id) + '">'
        + '<span class="tg' + (s.tag === '안전 예시' ? ' ok' : '') + '">' + esc(s.tag) + '</span>'
        + esc(s.name) + '</button>';
    }
    el.sampleRow.innerHTML = html;
  }

  function findSample(id) {
    var all = LG.samples[state.mode] || [];
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    return null;
  }

  function updateCount() {
    var t = el.doc.value || '';
    var lines = t ? t.split(/\r?\n/).filter(function (x) { return x.trim(); }).length : 0;
    el.count.textContent = t.length.toLocaleString() + '자 · ' + lines + '줄';
    var guess = LG.engine.detectMode(t);
    if (t.length > 60 && guess && guess.mode !== state.mode && guess.score >= 3) {
      el.hint.innerHTML = '<button class="sbtn" id="btnGuess" style="padding:3px 9px;font-size:12px">'
        + esc(MODE_NAME[guess.mode]) + ' 계약서로 보입니다 · 모드 바꾸기</button>';
      var b = $('#btnGuess');
      if (b) b.addEventListener('click', function () { setMode(guess.mode); doScan(); });
    }
  }

  /* ── 검사 ── */
  function doScan() {
    var text = el.doc.value || '';
    if (!text.trim()) { toast('계약서 문구를 먼저 넣어 주세요'); el.doc.focus(); return; }
    el.sheet.hidden = true;
    var r = LG.engine.scan(text, state.mode);
    state.result = r;
    state.lastText = text;
    render(r);
    setHero(r);
    el.empty.hidden = true;
    el.body.hidden = false;
    el.meta.textContent = MODE_NAME[state.mode] + ' · ' + r.lines + '줄 검사 · 위험 ' + r.red + ' / 주의 ' + r.amber;
  }

  function quoteHtml(q, mark) {
    var safe = esc(q);
    if (mark) {
      var m = esc(mark);
      var i = safe.indexOf(m);
      if (i >= 0) safe = safe.slice(0, i) + '<mark>' + m + '</mark>' + safe.slice(i + m.length);
    }
    return safe;
  }

  function render(r) {
    var color = r.level === 'ok' ? '#3ecf8e' : r.level === 'warn' ? '#f5b942' : '#e5484d';
    el.vgauge.style.background = 'conic-gradient(' + color + ' ' + (r.score * 3.6) + 'deg,#22304a ' + (r.score * 3.6) + 'deg)';
    el.vscore.textContent = r.score;
    el.vlevel.textContent = r.levelText;
    el.vlevel.style.color = color;

    var summary = r.found.length
      ? '위험 ' + r.red + '건, 주의 ' + r.amber + '건이 잡혔습니다 · 빨간 조항부터 고치면 협상이 쉬워집니다'
      : (r.lines ? '독소조항 패턴에 걸린 문장이 없습니다 · 빠진 항목과 안전 신호를 함께 확인하세요' : '검사할 문구가 없습니다');
    el.vsummary.textContent = summary;

    var chips = '';
    if (r.red) chips += '<span class="c r">위험 ' + r.red + '</span>';
    if (r.amber) chips += '<span class="c a">주의 ' + r.amber + '</span>';
    if (r.green) chips += '<span class="c g">안전 신호 ' + r.green + '</span>';
    chips += '<span class="c">' + r.lines + '줄 검사</span>';
    el.vchips.innerHTML = chips;

    var showAsk = $('#chkAsk').checked;
    var h = '';
    for (var i = 0; i < r.found.length; i++) {
      var f = r.found[i];
      h += '<div class="issue ' + f.sev + '">'
        + '<div class="ihead">'
        + '<span class="sev ' + f.sev + '">' + (f.sev === 'red' ? '위험' : '주의') + '</span>'
        + '<b>' + esc(f.t) + '</b>'
        + '<span class="law" title="' + esc(f.law) + '">' + esc(f.law) + '</span>'
        + '</div>'
        + '<div class="quote">' + quoteHtml(f.quote, f.mark) + '</div>'
        + '<div class="why">' + esc(f.why) + '</div>'
        + '<div class="fixbox">'
        + '<div class="fh">수정 요청 문구 <button class="cp" data-fix="' + esc(f.id) + '">복사</button></div>'
        + '<p>' + esc(f.fix) + '</p>'
        + '</div>'
        + (showAsk && f.ask ? '<div class="ask"><b>물어볼 것</b><span>' + esc(f.ask) + '</span></div>' : '')
        + '</div>';
    }
    el.issues.innerHTML = h;

    var cpBtns = el.issues.querySelectorAll('.cp');
    for (var c = 0; c < cpBtns.length; c++) {
      cpBtns[c].addEventListener('click', function () {
        var id = this.getAttribute('data-fix');
        for (var k = 0; k < state.result.found.length; k++) {
          if (state.result.found[k].id === id) { copy(state.result.found[k].fix); return; }
        }
      });
    }

    if (r.missing.length) {
      el.missingBlock.hidden = false;
      el.missingCount.textContent = r.missing.length;
      el.missingList.innerHTML = r.missing.map(function (m) { return '<li>' + esc(m.t) + '</li>'; }).join('');
    } else el.missingBlock.hidden = true;

    if (r.greens.length) {
      el.greenBlock.hidden = false;
      el.greenCount.textContent = r.greens.length;
      el.greenList.innerHTML = r.greens.map(function (g) { return '<li>' + esc(g.t) + '</li>'; }).join('');
    } else el.greenBlock.hidden = true;
  }

  /* ── 수정 요청서 ── */
  function buildSheet() {
    var r = state.result;
    if (!r) return '';
    var today = new Date();
    var d = today.getFullYear() + '-' + pad(today.getMonth() + 1) + '-' + pad(today.getDate());
    var L = [];
    L.push('[리걸가드 점검 결과] ' + MODE_NAME[r.mode] + ' 계약서');
    L.push('점검일 ' + d + ' · 위험도 ' + r.score + '/100 · ' + r.levelText.replace(/^[^·]*·\s*/, ''));
    L.push('위험 ' + r.red + '건 · 주의 ' + r.amber + '건 · 빠진 항목 ' + r.missing.length + '건');
    L.push('');

    if (r.found.length) {
      L.push('■ 수정을 요청할 조항');
      L.push('');
      for (var i = 0; i < r.found.length; i++) {
        var f = r.found[i];
        L.push((i + 1) + ') ' + f.t + ' [' + (f.sev === 'red' ? '위험' : '주의') + ']');
        L.push('   원문: ' + f.quote);
        L.push('   근거: ' + f.law);
        L.push('   요청 문구: ' + f.fix.replace(/\n/g, ' '));
        L.push('');
      }
    } else {
      L.push('■ 패턴에 걸린 독소조항은 없습니다');
      L.push('');
    }

    if (r.missing.length) {
      L.push('■ 계약서에 넣어야 할 항목');
      for (var m = 0; m < r.missing.length; m++) L.push('- ' + r.missing[m].t);
      L.push('');
    }

    L.push('■ 요청 사항');
    L.push('위 조항들을 요청 문구로 수정해 주시기 바랍니다');
    L.push('조항 삭제가 어려운 항목은 별지 특약으로 대체할 수 있는지 함께 회신 부탁드립니다');
    L.push('');
    L.push('※ 본 점검은 서명 전 위험 신호를 확인하기 위한 사전 점검으로 법률 자문을 대신하지 않습니다');
    return L.join('\n');
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function openSheet() {
    if (!state.result) { toast('먼저 검사를 해 주세요'); return; }
    el.sheetBody.textContent = buildSheet();
    el.sheet.hidden = false;
    el.sheet.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ── 이벤트 ── */
  var modes = document.querySelectorAll('.mode');
  for (var i = 0; i < modes.length; i++) {
    modes[i].addEventListener('click', function () { setMode(this.getAttribute('data-mode')); });
  }

  el.sampleRow.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('.sbtn') : null;
    if (!b) return;
    var s = findSample(b.getAttribute('data-sample'));
    if (!s) return;
    el.doc.value = s.text;
    updateCount();
    doScan();
  });

  el.doc.addEventListener('input', updateCount);
  $('#chkAsk').addEventListener('change', function () { if (state.result) render(state.result); });
  $('#btnScan').addEventListener('click', function () {
    if ($('#btnGuess')) { /* 모드 추정 버튼은 유지 */ }
    doScan();
  });
  $('#btnClear').addEventListener('click', function () {
    el.doc.value = ''; updateCount(); el.doc.focus();
    state.result = null; el.body.hidden = true; el.empty.hidden = false;
    el.meta.textContent = '아직 검사하지 않았습니다'; setHero(null); el.hint.textContent = MODE_NAME[state.mode] + ' 모드 · ' + MODE_LAW[state.mode] + ' 기준으로 점검합니다';
  });
  $('#btnPaste').addEventListener('click', function () {
    if (!navigator.clipboard || !navigator.clipboard.readText) { toast('붙여넣기는 직접 해 주세요'); el.doc.focus(); return; }
    navigator.clipboard.readText().then(function (t) {
      el.doc.value = t; updateCount(); el.doc.focus();
      if (t.trim()) toast('붙여넣었습니다 · 검사를 누르세요');
    }, function () { toast('붙여넣기 권한이 막혔습니다 직접 해 주세요'); });
  });
  $('#btnDemo').addEventListener('click', function () {
    var s = (LG.samples[state.mode] || [])[0];
    if (!s) return;
    el.doc.value = s.text; updateCount(); doScan();
  });
  $('#btnSheet').addEventListener('click', openSheet);
  $('#btnCloseSheet').addEventListener('click', function () { el.sheet.hidden = true; });
  $('#btnCopySheet').addEventListener('click', function () { copy(el.sheetBody.textContent); });
  $('#btnDownload').addEventListener('click', function () {
    var blob = new Blob([el.sheetBody.textContent], { type: 'text/plain;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '리걸가드_수정요청서_' + MODE_NAME[state.mode] + '.txt';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
    toast('txt로 저장했습니다');
  });
  $('#btnPrint').addEventListener('click', function () {
    if (!state.result) { toast('먼저 검사를 해 주세요'); return; }
    if (el.sheet.hidden) { el.sheetBody.textContent = buildSheet(); el.sheet.hidden = false; }
    setTimeout(function () { window.print(); }, 120);
  });

  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); doScan(); }
  });

  /* ── 초기화 ── */
  document.getElementById('statPatterns').textContent = LG.patterns.length;
  setMode('shop');
  updateCount();
})();
