/* CLAIMTREE — 화면 로직. 데이터는 이 탭 밖으로 나가지 않는다. */
(function () {
  'use strict';
  var C = window.ClaimCore;
  var G = window.ClaimGraph;

  var $ = function (id) { return document.getElementById(id); };
  var state = { result: null, fees: null, diff: null, opts: null };

  var SEV = { error: '오류', warn: '주의', info: '참고' };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function readOpts() {
    return {
      filing: $('filing').value,
      pages: Number($('pages').value) || 0,
      discount: $('discount').value,
      includeExam: true
    };
  }

  /* ------------------------------------------------------------- 실행 */
  function run() {
    var text = $('claims').value;
    if (!text.trim()) {
      $('result').innerHTML = '<div class="empty"><h3>입력이 비어 있습니다</h3><p>청구범위를 붙여넣거나 위의 <b>결함 예시</b>를 눌러 채우세요.</p></div>';
      return;
    }
    var result = C.analyze(text);
    var opts = readOpts();
    var fees = C.computeFees(result.stats.total, opts);
    state.result = result;
    state.fees = fees;
    state.opts = opts;
    state.diff = null;

    var after = $('claimsAfter').value;
    if (after.trim()) state.diff = C.diffClaims(text, after);

    render();
    persist();
  }

  function runDiff() {
    var before = $('claims').value, after = $('claimsAfter').value;
    if (!before.trim() || !after.trim()) {
      toast('보정 전·후 청구범위를 모두 넣어 주세요');
      return;
    }
    if (!$('diffPanel').open) $('diffPanel').open = true;
    run();
    var el = document.getElementById('diff');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ------------------------------------------------------------- 렌더 */
  function render() {
    var r = state.result, f = state.fees;
    if (!r) return;
    if (!r.stats.total) {
      $('result').innerHTML = '<div class="empty"><h3>청구항을 찾지 못했습니다</h3>' +
        '<p>“【청구항 1】”, “청구항 1.”, “1.” 형태로 시작하는 항을 인식합니다. 【청구범위】 앞의 서지 정보는 무시하지만, 청구항 번호가 없으면 읽지 못합니다.</p></div>';
      return;
    }

    var s = r.stats;
    var html = '';

    /* 요약 */
    html += '<div class="res-card">' +
      '<div class="res-head"><h2>진단 요약</h2><span class="meta">' + s.total + '항 · ' + s.chars.toLocaleString('ko-KR') + '자 · 브라우저 내 계산</span></div>' +
      '<div class="res-body">' +
      '<div class="score-row">' +
        '<div class="score-box score-' + s.grade + '"><div class="num">' + s.score + '</div><div class="lbl">형식 점수 · ' + s.grade + '</div></div>' +
        '<div class="stat-grid">' +
          stat('총 청구항', s.total) +
          stat('독립항', s.independent) +
          stat('종속항', s.dependent) +
          stat('다중 인용', s.multi) +
          stat('최대 깊이', s.maxDepth + '단계') +
          stat('오류', s.errors, 'err') +
          stat('주의', s.warnings, 'warn') +
          stat('참고', r.issues.length - s.errors - s.warnings) +
        '</div>' +
      '</div>';

    html += '<div class="fee-callout">' +
      '<div><div class="big">' + C.won(f.net.total) + '</div><div class="sub">출원~최초 3년 등록 관납료' +
      (f.rate ? ' · <b>' + Math.round(f.rate * 100) + '% 감경 적용</b> (감경 전 ' + C.won(f.gross.total) + ')' : '') + '</div></div>' +
      '<div class="sub">청구항 1항이 늘면 <b>' + C.won(f.marginalPerClaim.gross) + '</b>' +
      (f.rate ? ' → ' + C.won(f.marginalPerClaim.net) : '') + ' 증가</div>' +
      '</div>';

    html += '<div class="actions">' +
      '<button class="secondary" type="button" data-act="copy">요약 복사</button>' +
      '<button class="secondary" type="button" data-act="json">JSON 저장</button>' +
      '<button class="secondary" type="button" data-act="print">리포트 인쇄 (PDF)</button>' +
      '</div></div></div>';

    /* 이슈 */
    html += '<div class="res-card"><div class="res-head"><h2>형식 판정</h2>' +
      '<span class="meta">오류 ' + s.errors + ' · 주의 ' + s.warnings + '</span></div><div class="res-body">';
    if (!r.issues.length) {
      html += '<div class="no-issue">검사한 형식 규칙에서 걸리는 항목이 없습니다. 인용 구조와 번호가 정리되어 있습니다.</div>';
    } else {
      r.issues.forEach(function (i) {
        html += '<div class="issue ' + i.severity + '">' +
          '<div class="sev">' + SEV[i.severity] + '</div>' +
          '<div><div class="msg">' + (i.claim ? '<span class="cno">청구항 ' + i.claim + '</span>' : '') + esc(i.message) + '</div>' +
          '<div class="basis"><code>' + esc(i.code) + '</code> ' + esc(i.basis) + '</div>' +
          '<div class="hint">' + esc(i.hint) + '</div></div></div>';
      });
    }
    html += '</div></div>';

    /* 인용 구조 */
    html += '<div class="res-card" id="graph"><div class="res-head"><h2>인용 구조</h2>' +
      '<span class="meta">왼쪽이 독립항, 오른쪽으로 갈수록 인용이 깊어집니다</span></div>' +
      '<div class="res-body"><div class="graph-wrap"><svg id="graphSvg"></svg></div>' +
      '<div class="legend">' +
        '<span><i style="background:#123a5e"></i>독립항</span>' +
        '<span><i style="background:#fff;border:1px solid #c9d2dc"></i>종속항</span>' +
        '<span><i style="background:#fff;border:1.8px solid #ab3427"></i>오류 발생</span>' +
        '<span><i style="background:#fff;border:1.6px solid #946716"></i>주의</span>' +
      '</div></div></div>';

    /* 관납료 */
    html += '<div class="res-card" id="fees"><div class="res-head"><h2>관납료 계산</h2>' +
      '<span class="meta">' + optsLabel(f) + '</span></div><div class="res-body">' +
      '<table class="fee"><thead><tr><th>항목</th><th>산식</th><th>금액</th><th>감경 후</th></tr></thead><tbody>' +
      feeRow('출원료', filingFormula(state.opts), f.gross.filing, f.net.filing) +
      feeRow('심사청구료', '166,000 + 51,000 × ' + s.total, f.gross.exam, f.net.exam) +
      feeRow('최초 3년 등록료', '(13,000 + 12,000 × ' + s.total + ') × 3년', f.gross.reg3, f.net.reg3) +
      '<tr class="total"><td>합계</td><td></td><td>' + C.won(f.gross.total) + '</td><td>' + C.won(f.net.total) + '</td></tr>' +
      '</tbody></table>' +
      '<div class="marg">' +
        '<div><b>' + C.won(f.marginalPerClaim.gross) + '</b><span>청구항 1항 추가 시 관납료 증가 (감경 전)</span></div>' +
        '<div><b>' + C.won(f.marginalPerClaim.net) + '</b><span>같은 증가분의 감경 후 금액</span></div>' +
      '</div>' +
      '<p class="fee-foot">4년차부터 연차료는 1년분 36,000원 + 1항당 20,000원(4~6년 기준)입니다. 심사청구 후 보정으로 청구항을 더하면 1항당 51,000원이 별도로 붙습니다. ' +
      '금액은 2026. 2. 27. 시행 「특허료 등의 징수규칙」 기준이며, 실제 납부액은 제출 방식·면수·감경 자격·전자등록증 선택에 따라 달라집니다.</p>' +
      '</div></div>';

    /* 보정 비교 */
    if (state.diff) html += renderDiff(state.diff);
    else {
      html += '<div class="res-card" id="diff"><div class="res-head"><h2>보정 전후 비교</h2><span class="meta">선택</span></div>' +
        '<div class="res-body"><p class="micro" style="margin:0">아래 <b>보정 전후 비교</b>에 수정본을 넣고 <b>비교 실행</b>을 누르면 삭제·수정된 항과 관납료 증감이 표시됩니다.</p></div></div>';
    }

    /* 파싱 결과 */
    html += '<div class="res-card"><div class="res-head"><h2>파싱된 청구항</h2>' +
      '<span class="meta">' + s.total + '항 인식</span></div><div class="res-body"><div class="claim-list">';
    var errSet = {}, warnSet = {};
    r.issues.forEach(function (i) { if (i.claim) { if (i.severity === 'error') errSet[i.claim] = 1; else if (i.severity === 'warn') warnSet[i.claim] = 1; } });
    r.claims.forEach(function (c) {
      html += '<div class="claim-item"><div class="top-line"><span class="no">청구항 ' + c.no + '</span>' +
        '<span class="pill' + (c.dependent ? '' : ' multi') + '">' + (c.dependent ? '종속' : '독립') + '</span>' +
        (c.multi ? '<span class="pill multi">다중 인용</span>' : '') +
        (c.refs.length ? '<span class="pill">← ' + c.refs.join(',') + '</span>' : '') +
        (errSet[c.no] ? '<span class="pill err">오류</span>' : warnSet[c.no] ? '<span class="pill multi">주의</span>' : '') +
        '</div><p>' + esc(c.body) + '</p></div>';
    });
    html += '</div></div></div>';

    $('result').innerHTML = html;
    G.render(document.getElementById('graphSvg'), r);
  }

  function stat(label, value, cls) {
    return '<div class="stat ' + (cls || '') + '"><b>' + value + '</b><span>' + label + '</span></div>';
  }

  function feeRow(label, formula, gross, net) {
    return '<tr><td>' + label + '</td><td class="formula">' + esc(formula) + '</td><td>' +
      C.won(gross) + '</td><td>' + C.won(net) + '</td></tr>';
  }

  function filingFormula(o) {
    if (!o) return '';
    if (o.filing === 'paper') return '66,000 + 1,000 × ' + Math.max(0, o.pages - 20) + '면';
    if (o.filing === 'othersw') return '56,000 (외부 SW 작성)';
    return '46,000 (전자문서)';
  }

  function optsLabel(f) {
    var t = { electronic: '전자문서', othersw: '전자문서(외부 SW)', paper: '서면출원' };
    return t[(state.opts || {}).filing] + ' · ' + f.discountLabel;
  }

  function renderDiff(d) {
    var feeBefore = C.computeFees(d.beforeCount, state.opts);
    var feeAfter = C.computeFees(d.afterCount, state.opts);
    var deltaGross = feeAfter.gross.total - feeBefore.gross.total;
    var deltaNet = feeAfter.net.total - feeBefore.net.total;
    var sign = function (n) { return (n > 0 ? '+' : n < 0 ? '−' : '±') + C.won(Math.abs(n)); };

    var html = '<div class="res-card" id="diff"><div class="res-head"><h2>보정 전후 비교</h2>' +
      '<span class="meta">' + d.beforeCount + '항 → ' + d.afterCount + '항</span></div><div class="res-body">' +
      '<div class="diff-summary">' +
        '<span>삭제 <b>' + d.removed.length + '</b></span>' +
        '<span>추가 <b>' + d.added.length + '</b></span>' +
        '<span>수정 <b>' + d.modified.length + '</b></span>' +
        '<span>번호만 변경 <b>' + d.renumbered.length + '</b></span>' +
        '<span>그대로 <b>' + d.unchanged + '</b></span>' +
        '<span>관납료 <b>' + sign(deltaGross) + '</b>' + (feeBefore.rate ? ' · 감경 후 ' + sign(deltaNet) : '') + '</span>' +
      '</div>';

    if (!d.removed.length && !d.added.length && !d.modified.length && !d.renumbered.length) {
      html += '<div class="no-issue">두 입력의 청구항이 사실상 같습니다.</div>';
    }
    d.removed.forEach(function (c) {
      html += '<div class="diff-row"><span class="diff-tag del">삭제</span><div class="diff-text"><b>청구항 ' + c.no + '</b> ' + esc(trim(c.body, 150)) + '</div></div>';
    });
    d.added.forEach(function (c) {
      html += '<div class="diff-row"><span class="diff-tag add">추가</span><div class="diff-text"><b>청구항 ' + c.no + '</b> ' + esc(trim(c.body, 150)) + '</div></div>';
    });
    d.modified.forEach(function (m) {
      html += '<div class="diff-row"><span class="diff-tag mod">수정</span><div class="diff-text"><b>청구항 ' + m.no +
        (m.no !== m.afterNo ? ' → ' + m.afterNo : '') + '</b><br>' +
        '<s>' + esc(trim(m.before, 140)) + '</s><br>' + esc(trim(m.after, 140)) + '</div></div>';
    });
    d.renumbered.forEach(function (r) {
      html += '<div class="diff-row"><span class="diff-tag mod">번호</span><div class="diff-text">청구항 ' + r.no + ' → ' + r.afterNo + ' (내용 동일)</div></div>';
    });
    html += '<p class="fee-foot">' + (deltaGross === 0 ? '청구항 수가 같아 관납료 변동이 없습니다.' :
      '청구항이 ' + Math.abs(d.afterCount - d.beforeCount) + '항 ' + (deltaGross < 0 ? '줄어' : '늘어') + ' 관납료가 ' +
      C.won(Math.abs(deltaGross)) + (deltaGross < 0 ? ' 감소' : ' 증가') + '합니다' +
      (feeBefore.rate ? ' (감경 후 ' + C.won(Math.abs(deltaNet)) + ')' : '')) +
      '. 심사청구 후 보정에서 항을 추가하면 1항당 51,000원이 별도 부과됩니다.</p>';
    html += '</div></div>';
    return html;
  }

  function trim(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n) + '…' : s; }

  /* ------------------------------------------------------------- 내보내기 */
  function copySummary() {
    var text = C.summarize(state.result, state.fees);
    var done = function () { toast('요약을 복사했습니다'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
    } else fallbackCopy(text, done);
  }

  function fallbackCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { toast('복사가 차단되었습니다'); }
    document.body.removeChild(ta);
  }

  function downloadJson() {
    var payload = {
      tool: 'CLAIMTREE',
      version: '1.0',
      generatedAt: new Date().toISOString(),
      options: state.opts,
      stats: state.result.stats,
      claims: state.result.claims.map(function (c) {
        return { no: c.no, dependent: c.dependent, refs: c.refs, multi: c.multi, depth: c.depth, body: c.body };
      }),
      issues: state.result.issues,
      fees: state.fees,
      diff: state.diff ? {
        beforeCount: state.diff.beforeCount,
        afterCount: state.diff.afterCount,
        removed: state.diff.removed.map(function (c) { return c.no; }),
        added: state.diff.added.map(function (c) { return c.no; }),
        modified: state.diff.modified.map(function (m) { return m.no; })
      } : null
    };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'claimtree-report-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    toast('JSON 리포트를 저장했습니다');
  }

  /* ------------------------------------------------------------- 보조 */
  var toastTimer;
  function toast(msg) {
    var t = document.querySelector('.toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('on'); }, 2200);
  }

  var persistTimer;
  function persist() {
    clearTimeout(persistTimer);
    persistTimer = setTimeout(function () {
      try {
        localStorage.setItem('ct.claims', $('claims').value);
        localStorage.setItem('ct.after', $('claimsAfter').value);
        localStorage.setItem('ct.opts', JSON.stringify(readOpts()));
      } catch (e) { /* 저장이 막힌 환경은 무시 */ }
    }, 350);
  }

  function restore() {
    try {
      var a = localStorage.getItem('ct.claims');
      var b = localStorage.getItem('ct.after');
      var o = JSON.parse(localStorage.getItem('ct.opts') || 'null');
      if (a) $('claims').value = a;
      if (b) $('claimsAfter').value = b;
      if (o) {
        $('filing').value = o.filing || 'electronic';
        $('pages').value = o.pages || 20;
        $('discount').value = o.discount || 'none';
      }
    } catch (e) { /* ignore */ }
    syncPages();
    if ($('claims').value.trim()) run();
  }

  function syncPages() {
    $('pagesWrap').hidden = $('filing').value !== 'paper';
  }

  /* ------------------------------------------------------------- 이벤트 */
  document.addEventListener('click', function (ev) {
    var btn = ev.target.closest('button');
    if (!btn) return;

    if (btn.id === 'run') { run(); return; }
    if (btn.id === 'diffRun') { runDiff(); return; }

    if (btn.dataset.sample) {
      var key = btn.dataset.sample;
      if (key === 'revision') $('claims').value = C.SAMPLES.revisionBefore.text;
      else $('claims').value = C.SAMPLES[key].text;
      $('claimsAfter').value = key === 'revision' ? C.SAMPLES.revisionAfter.text : '';
      if (key === 'revision') $('diffPanel').open = true;
      run();
      $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    if (btn.dataset.clear) {
      $('claims').value = '';
      $('claimsAfter').value = '';
      state.result = null;
      $('result').innerHTML = '<div class="empty"><h3>아직 진단하지 않았습니다</h3><p>왼쪽에 청구범위를 붙여넣고 <b>진단 실행</b>을 누르세요.</p></div>';
      persist();
      return;
    }

    if (btn.dataset.act === 'copy') { copySummary(); return; }
    if (btn.dataset.act === 'json') { downloadJson(); return; }
    if (btn.dataset.act === 'print') { window.print(); return; }
  });

  ['filing', 'discount', 'pages'].forEach(function (id) {
    $(id).addEventListener('change', function () {
      if (id === 'filing') syncPages();
      if (state.result) {
        state.opts = readOpts();
        state.fees = C.computeFees(state.result.stats.total, state.opts);
        render();
      }
      persist();
    });
  });

  $('claims').addEventListener('input', persist);
  $('claimsAfter').addEventListener('input', persist);

  document.addEventListener('keydown', function (ev) {
    if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') {
      ev.preventDefault();
      run();
    }
  });

  restore();
})();
