/* EVENTGATE — 화면 로직. 입력은 localStorage에만 남는다. */
(function () {
  'use strict';
  var E = window.EventCore;
  var $ = function (id) { return document.getElementById(id); };

  var state = {
    req: null,
    check: null,
    events: [],
    saved: [],
    dup: null,
    tab: 'check'
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function num(n) { return (Number(n) || 0).toLocaleString('ko-KR'); }

  var toastTimer;
  function toast(msg) {
    var t = document.querySelector('.toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('on'); }, 2200);
  }

  /* ------------------------------------------------------------- 저장 */
  var saveTimer;
  function persist() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try {
        localStorage.setItem('eg.rules', $('rules').value);
        localStorage.setItem('eg.answer', $('answer').value);
        localStorage.setItem('eg.events', JSON.stringify(state.events));
        localStorage.setItem('eg.saved', JSON.stringify(state.saved));
        localStorage.setItem('eg.tab', state.tab);
      } catch (e) { /* 저장 불가 환경 무시 */ }
    }, 300);
  }

  function restore() {
    try {
      var r = localStorage.getItem('eg.rules');
      var a = localStorage.getItem('eg.answer');
      var ev = localStorage.getItem('eg.events');
      var sv = localStorage.getItem('eg.saved');
      var tb = localStorage.getItem('eg.tab');
      if (r) $('rules').value = r;
      if (a) $('answer').value = a;
      if (ev) state.events = JSON.parse(ev) || [];
      if (sv) state.saved = JSON.parse(sv) || [];
      if (tb) switchTab(tb, true);
    } catch (e) { /* ignore */ }
  }

  /* -------------------------------------------------------------- 탭 */
  function switchTab(name, silent) {
    state.tab = name;
    var hero = document.querySelector('.hero');
    if (hero) hero.hidden = name !== 'check';
    ['check', 'ev', 'ledger'].forEach(function (t) {
      document.getElementById('view-' + t).hidden = t !== name;
      var btn = document.querySelector('.tab[data-tab="' + t + '"]');
      if (btn) btn.classList.toggle('on', t === name);
    });
    if (name === 'ev') renderEvTable();
    if (name === 'ledger') renderLedger();
    if (!silent) persist();
  }

  /* ------------------------------------------------------------ 검수 */
  function readReqFromForm() {
    var tags = ($('reqTags').value.match(/#[^\s,#]+/g) || []);
    return {
      minLen: Number($('reqMin').value) || null,
      maxLen: Number($('reqMax').value) || null,
      spaceMode: $('reqSpace').value,
      hashtags: tags,
      mentions: Number($('reqMentions').value) || null,
      banned: $('reqBanned').value.split(/[,，]/).map(function (s) { return s.trim(); }).filter(Boolean),
      deadline: $('reqDeadline').value || null,
      follow: $('reqFollow').checked,
      like: $('reqLike').checked,
      save: $('reqSave').checked,
      repost: $('reqRepost').checked,
      keywords: (state.req && state.req.keywords) || [],
      _source: $('rules').value
    };
  }

  function fillFormFromReq(req) {
    $('reqMin').value = req.minLen || '';
    $('reqMax').value = req.maxLen || '';
    $('reqSpace').value = req.spaceMode || 'include';
    $('reqMentions').value = req.mentions || '';
    $('reqTags').value = (req.hashtags || []).join(' ');
    $('reqBanned').value = (req.banned || []).join(', ');
    $('reqDeadline').value = req.deadline || '';
    $('reqFollow').checked = !!req.follow;
    $('reqLike').checked = !!req.like;
    $('reqSave').checked = !!req.save;
    $('reqRepost').checked = !!req.repost;
  }

  var parseTimer;
  function onRulesInput() {
    clearTimeout(parseTimer);
    parseTimer = setTimeout(function () {
      var parsed = E.parseRequirements($('rules').value);
      state.req = parsed;
      fillFormFromReq(parsed);
      runCheck(true);
      persist();
    }, 350);
  }

  function runCheck(silent) {
    var req = readReqFromForm();
    req._source = $('rules').value;
    req = Object.assign({}, state.req || {}, req);
    state.req = req;
    var answer = $('answer').value;
    if (!answer.trim()) {
      renderReqOnly(req);
      if (!silent) toast('답변이 비어 있어 요건만 정리했습니다');
      return;
    }
    var res = E.checkAnswer(answer, req);
    state.check = res;
    renderCheck(res, req);
    if (!silent) toast(res.disqualified ? '실격 위험 ' + res.errors + '건' : '실격 위험 없음');
  }

  function renderReqOnly(req) {
    var rows = [];
    if (req.minLen || req.maxLen) rows.push(['글자수', (req.minLen || 0) + '자 이상 ' + (req.maxLen ? req.maxLen + '자 이내' : ''), req.spaceMode === 'exclude' ? '공백 제외' : '공백 포함']);
    if (req.hashtags && req.hashtags.length) rows.push(['필수 해시태그', req.hashtags.join(' '), req.hashtags.length + '개']);
    if (req.hashtagMin) rows.push(['해시태그 개수', req.hashtagMin + '개 이상', '']);
    if (req.mentions) rows.push(['@태그', req.mentions + '명', '']);
    if (req.banned && req.banned.length) rows.push(['금지어', req.banned.join(', '), '']);
    if (req.deadline) {
      var d = E.daysUntil(req.deadline);
      rows.push(['마감', req.deadline, d === null ? '' : d >= 0 ? 'D-' + d : '지남']);
    }
    var acts = [];
    if (req.follow) acts.push('팔로우');
    if (req.like) acts.push('좋아요');
    if (req.save) acts.push('저장');
    if (req.repost) acts.push('리그램');

    var html = '<div class="verdict pass"><div><div class="score">' + (rows.length ? '요건' : '—') + '</div><div class="label">답변 미입력</div></div>' +
      '<div class="sub">요강에서 뽑은 요건' + (rows.length ? ' ' + rows.length + '개' : '이 없습니다') +
      '<small>답변을 넣으면 실격 위험을 검사합니다. 인식이 안 된 항목은 아래 요건 칸에서 직접 고치세요.</small></div>' +
      '<div class="stamp">READY</div></div>';

    if (rows.length) {
      html += '<div class="card"><div class="card-head"><h2>요건</h2></div>';
      rows.forEach(function (r) {
        html += '<div class="issue"><div class="sev" style="background:#f2efe6;border:1px solid #e2ddcf;color:#6d6a60">' + esc(r[0]) + '</div>' +
          '<div><div class="t">' + esc(r[1]) + '</div>' + (r[2] ? '<div class="d">' + esc(r[2]) + '</div>' : '') + '</div></div>';
      });
      html += '</div>';
    }
    if (acts.length) {
      html += '<div class="card"><div class="card-head"><h2>잊기 쉬운 필수 행동</h2></div><div class="actions-list">' +
        acts.map(function (a) { return '<span class="pill">' + a + '</span>'; }).join('') + '</div></div>';
    }
    $('checkResult').innerHTML = html;
  }

  function renderCheck(res, req) {
    var m = res.metrics;
    var html = '<div class="verdict ' + (res.disqualified ? 'fail' : 'pass') + '">' +
      '<div><div class="score">' + res.score + '</div><div class="label">검수 점수</div></div>' +
      '<div class="sub">' + (res.disqualified ? '실격 위험 ' + res.errors + '건' : '실격 요건은 없습니다') +
      '<small>' + (res.warnings ? '감점 요인 ' + res.warnings + '건 · ' : '') + '글자수 기준 ' + (req.spaceMode === 'exclude' ? '공백 제외' : '공백 포함') + '</small></div>' +
      '<div class="stamp">' + (res.disqualified ? 'HOLD' : 'PASS') + '</div></div>';

    html += '<div class="metric-row">' +
      metric('글자수', m.used + '자', (req.minLen && m.used < req.minLen) || (req.maxLen && m.used > req.maxLen) ? 'bad' : 'good', (req.minLen ? req.minLen + '~' : '~') + (req.maxLen || '')) +
      metric('해시태그', m.hashtags + '개', (req.hashtags && req.hashtags.length > m.hashtags) || (req.hashtagMin && m.hashtags < req.hashtagMin) ? 'bad' : 'good', (req.hashtags ? '필수 ' + req.hashtags.length : '') ) +
      metric('@태그', m.mentions + '명', (req.mentions && m.mentions < req.mentions) ? 'bad' : 'good', req.mentions ? '기준 ' + req.mentions : '') +
      metric('이모지', m.emojis + '개', m.emojis > 8 ? 'bad' : '') +
      metric('외부 링크', m.links + '개', m.links ? 'bad' : '') +
      '</div>';

    html += '<div class="card"><div class="card-head"><h2>판정</h2><span class="micro">' + res.issues.length + '건</span></div>';
    if (!res.issues.length) {
      html += '<div class="ok-box">글자수·해시태그·태그 인원·금지어·개인정보 검사에서 걸리는 항목이 없습니다.</div>';
    } else {
      res.issues.forEach(function (i) {
        html += '<div class="issue ' + i.severity + '">' +
          '<div class="sev">' + (i.severity === 'error' ? '실격' : '감점') + '</div>' +
          '<div><div class="t">' + esc(i.title) + ' <small>' + esc(i.code) + '</small></div>' +
          '<div class="d">' + esc(i.detail) + '</div>' +
          '<div class="h">→ ' + esc(i.hint) + '</div></div></div>';
      });
    }
    html += '</div>';

    if (res.actions.length) {
      html += '<div class="card"><div class="card-head"><h2>응모 전 체크</h2><span class="micro">직접 확인</span></div><div class="actions-list">' +
        res.actions.map(function (a) { return '<span class="pill">' + a + '</span>'; }).join('') + '</div></div>';
    }

    if (req.deadline) {
      var d = E.daysUntil(req.deadline);
      html += '<div class="card"><div class="card-head"><h2>마감</h2></div><div class="actions-list">' +
        '<span class="dday ' + (d !== null && d <= 3 ? 'hot' : 'soon') + '">' + esc(req.deadline) + ' · ' + (d === null ? '' : d >= 0 ? 'D-' + d : '지남') + '</span></div></div>';
    }
    $('checkResult').innerHTML = html;
  }

  function metric(label, value, cls, sub) {
    return '<div class="metric ' + (cls || '') + '"><b>' + esc(value) + '</b><span>' + esc(label) + (sub ? ' · ' + esc(sub) : '') + '</span></div>';
  }

  /* ----------------------------------------------------------- 기대값 */
  function renderEvTable() {
    var tbody = $('evRows');
    tbody.innerHTML = '';
    if (!state.events.length) {
      state.events = [{ name: '', channel: '', value: '', participants: '', winners: '', minutes: '', deadline: '' }];
    }
    state.events.forEach(function (e, i) {
      var tr = document.createElement('tr');
      tr.innerHTML =
        '<td><input data-i="' + i + '" data-f="name" value="' + esc(e.name || '') + '" placeholder="이벤트명"></td>' +
        '<td><input class="num" data-i="' + i + '" data-f="value" value="' + esc(e.value || '') + '" placeholder="0"></td>' +
        '<td><input class="num" data-i="' + i + '" data-f="participants" value="' + esc(e.participants || '') + '" placeholder="0"></td>' +
        '<td><input class="num" data-i="' + i + '" data-f="winners" value="' + esc(e.winners || '') + '" placeholder="1"></td>' +
        '<td><input class="num" data-i="' + i + '" data-f="minutes" value="' + esc(e.minutes || '') + '" placeholder="5"></td>' +
        '<td><input type="date" data-i="' + i + '" data-f="deadline" value="' + esc(e.deadline || '') + '"></td>' +
        '<td><button class="del" data-del="' + i + '" title="삭제">×</button></td>';
      tbody.appendChild(tr);
    });
    renderRank();
  }

  function renderRank() {
    var ev = E.computeEV(state.events.filter(function (e) { return e.name; }));
    var rankEl = $('evRank');
    if (!ev.count) {
      rankEl.innerHTML = '<div class="empty"><h3>이벤트가 없습니다</h3><p>위 표에 한 줄 이상 채우면 분당 기대값 순으로 정렬합니다.</p></div>';
      $('evSummary').textContent = '';
      return;
    }
    var maxPer = ev.ranked[0].evPerMin || 1;
    var urgent = ev.ranked.filter(function (r) { return r.dday !== null && r.dday >= 0 && r.dday <= 3; }).length;
    $('evSummary').textContent = ev.count + '건 · 마감 임박 ' + urgent + '건';

    var html = '<div class="ev-sum">' +
      '<div><b>' + E.won(ev.totalEV) + '</b><span>기대값 합계</span></div>' +
      '<div><b>' + num(ev.totalMin) + '분</b><span>총 소요</span></div>' +
      '<div><b>' + E.won(ev.totalMin ? ev.totalEV / ev.totalMin : 0) + '</b><span>분당 기대값</span></div>' +
      '<div><b>' + (ev.totalEV ? Math.round(ev.ranked.slice(0, 3).reduce(function (s, r) { return s + r.ev; }, 0) / ev.totalEV * 100) : 0) + '%</b><span>상위 3건 비중</span></div>' +
      '</div>';

    ev.ranked.forEach(function (r) {
      var dcls = r.dday === null ? '' : r.dday < 0 ? 'done' : r.dday <= 3 ? 'hot' : r.dday <= 7 ? 'soon' : '';
      var dtext = r.dday === null ? '마감 미정' : r.dday < 0 ? '마감' : r.dday === 0 ? 'D-day' : 'D-' + r.dday;
      html += '<div class="rank-row">' +
        '<div class="rk">' + r.rank + '</div>' +
        '<div class="nm">' + esc(r.name) +
          '<small>' + esc(r.channel || '채널 미지정') + ' · 참여 ' + num(r.participants) + '명 · 당첨 ' + num(r.winners) + '명 · ' + num(r.minutes) + '분' +
          ' · 당첨확률 ' + (r.prob ? (r.prob * 100).toFixed(r.prob < 0.001 ? 4 : r.prob < 0.01 ? 3 : 2) + '%' : '미입력') + '</small>' +
          '<div class="bar"><i style="width:' + Math.max(2, Math.round(r.evPerMin / maxPer * 100)) + '%"></i></div>' +
        '</div>' +
        '<div class="val"><b>' + E.won(r.evPerMin) + '</b><span>분당</span></div>' +
        '<span class="dday ' + dcls + '">' + dtext + '</span>' +
      '</div>';
    });
    rankEl.innerHTML = html;
  }

  /* ------------------------------------------------------------- 원장 */
  function renderLedger() {
    var stats = E.ledgerStats(state.saved);
    var html = '<div class="card"><div class="card-head"><h2>저장된 원장</h2><span class="micro">' + stats.total + '건</span></div>';
    if (!stats.total) {
      html += '<div class="empty" style="padding:18px"><p>아직 저장된 원장이 없습니다. 위에서 검사한 목록을 <b>원장에 저장</b>하면 다음 응모 때 중복을 잡습니다.</p></div>';
    } else {
      html += '<div class="led-stats">' +
        '<div><b>' + stats.total + '</b><span>총 응모</span></div>' +
        '<div><b>' + stats.recent7 + '</b><span>최근 7일</span></div>' +
        Object.keys(stats.byPlatform).slice(0, 3).map(function (p) {
          return '<div><b>' + stats.byPlatform[p] + '</b><span>' + esc(p) + '</span></div>';
        }).join('') + '</div>';
      html += '<div class="table-scroll"><table class="led-table"><thead><tr><th>플랫폼</th><th>이벤트</th><th>응모일</th><th>URL</th></tr></thead><tbody>';
      state.saved.slice(-12).reverse().forEach(function (r) {
        html += '<tr><td>' + esc(r.platform) + '</td><td>' + esc(r.title) + '</td><td>' + esc(r.date) + '</td><td class="url">' + esc(r.url) + '</td></tr>';
      });
      html += '</tbody></table></div>';
    }
    html += '</div>';
    $('ledgerResult').innerHTML = html;
  }

  function runLedger() {
    var rows = E.parseLedger($('ledger').value);
    if (!rows.length) { toast('원장에 넣을 줄이 없습니다'); return; }
    var dups = E.findDuplicates(rows, state.saved);
    state.dup = { rows: rows, dups: dups };

    var stats = E.ledgerStats(rows);
    var html = '<div class="card"><div class="card-head"><h2>대조 결과</h2><span class="micro">입력 ' + rows.length + '건 · 저장된 원장 ' + state.saved.length + '건</span></div>' +
      '<div class="led-stats"><div><b>' + rows.length + '</b><span>입력</span></div>' +
      '<div><b>' + dups.length + '</b><span>중복 그룹</span></div>' +
      '<div><b>' + rows.filter(function (r) { return r.urlKey; }).length + '</b><span>URL 인식</span></div>' +
      '<div><b>' + Object.keys(stats.byPlatform).length + '</b><span>플랫폼</span></div></div>';

    if (!dups.length) {
      html += '<div class="ok-box">같은 이벤트로 묶이는 줄이 없습니다. URL과 제목 모두 겹치지 않습니다.</div>';
    } else {
      dups.forEach(function (g) {
        html += '<div class="dup-group"><div class="key">' + esc(g.reason || '중복') + ' · ' + g.items.length + '건</div>';
        g.items.forEach(function (it) {
          html += '<div class="dup-item"><span class="src ' + it.source + '">' + (it.source === 'input' ? '입력' : '원장') + '</span> ' +
            esc(it.row.title || '(제목 없음)') + ' <span style="color:#a8a194">· ' + esc(it.row.url || '') + '</span></div>';
        });
        html += '</div>';
      });
    }
    html += '<p class="micro" style="margin-top:10px">중복은 응모 자체를 막는 규칙이 아니라 확인 신호입니다. 같은 브랜드의 다른 회차라면 제목에 회차를 넣어 원장에서 구분하세요.</p></div>';
    $('ledgerResult').innerHTML = html;
  }

  function saveLedger() {
    var rows = E.parseLedger($('ledger').value);
    if (!rows.length) { toast('저장할 줄이 없습니다'); return; }
    var added = 0;
    rows.forEach(function (r) {
      var exists = state.saved.some(function (s) {
        return (r.urlKey && s.urlKey === r.urlKey) || (r.titleKey && r.titleKey.length >= 6 && s.titleKey === r.titleKey);
      });
      if (!exists) { state.saved.push(r); added++; }
    });
    persist();
    renderLedger();
    runLedger();
    toast(added + '건 저장 · 중복 ' + (rows.length - added) + '건 건너뜀');
  }

  function exportLedger() {
    if (!state.saved.length) { toast('내보낼 원장이 없습니다'); return; }
    var lines = ['플랫폼,이벤트명,응모일,URL'];
    state.saved.forEach(function (r) {
      lines.push([r.platform, r.title, r.date, r.url].map(function (v) { return '"' + String(v || '').replace(/"/g, '""') + '"'; }).join(','));
    });
    var blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'event-ledger-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    toast('CSV로 내보냈습니다');
  }

  /* ------------------------------------------------------------ 이벤트 */
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest('button');
    if (t) {
      if (t.dataset.tab) { switchTab(t.dataset.tab); return; }
      if (t.id === 'loadRules') { $('rules').value = E.SAMPLES.rules.text; onRulesInput(); return; }
      if (t.id === 'loadAnswer') { $('answer').value = E.SAMPLES.goodAnswer.text; runCheck(); return; }
      if (t.id === 'clearCheck') { $('rules').value = ''; $('answer').value = ''; state.req = null; fillFormFromReq(E.parseRequirements('')); $('checkResult').innerHTML = '<div class="empty"><h3>검수 결과가 여기에 나옵니다</h3><p>요강과 답변을 넣고 <b>검수 실행</b>을 누르세요.</p></div>'; persist(); return; }
      if (t.id === 'checkBtn') { runCheck(); return; }
      if (t.id === 'loadEvents') {
        state.events = E.SAMPLES.events.map(function (e) { return Object.assign({}, e); });
        renderEvTable(); persist(); toast('예시 5건을 채웠습니다'); return;
      }
      if (t.id === 'addEvent') {
        state.events.push({ name: '', channel: '', value: '', participants: '', winners: '', minutes: '', deadline: '' });
        renderEvTable(); persist(); return;
      }
      if (t.dataset.del !== undefined) {
        state.events.splice(Number(t.dataset.del), 1);
        renderEvTable(); persist(); return;
      }
      if (t.id === 'loadLedger') { $('ledger').value = E.SAMPLES.ledger; runLedger(); return; }
      if (t.id === 'ledgerBtn') { runLedger(); return; }
      if (t.id === 'ledgerSave') { saveLedger(); return; }
      if (t.id === 'ledgerExport') { exportLedger(); return; }
      if (t.id === 'ledgerClear') {
        if (confirm('저장된 원장 ' + state.saved.length + '건을 지웁니다. 되돌릴 수 없습니다.')) {
          state.saved = []; persist(); renderLedger(); toast('원장을 비웠습니다');
        }
        return;
      }
    }
  });

  $('rules').addEventListener('input', onRulesInput);
  $('answer').addEventListener('input', function () {
    persist();
    clearTimeout(state._checkTimer);
    state._checkTimer = setTimeout(function () { runCheck(true); }, 400);
  });
  ['reqMin', 'reqMax', 'reqSpace', 'reqMentions', 'reqTags', 'reqBanned', 'reqDeadline', 'reqFollow', 'reqLike', 'reqSave', 'reqRepost'].forEach(function (id) {
    $(id).addEventListener('input', function () { runCheck(true); persist(); });
    $(id).addEventListener('change', function () { runCheck(true); persist(); });
  });

  $('evRows').addEventListener('input', function (ev) {
    var el = ev.target;
    if (el.dataset.i === undefined) return;
    var i = Number(el.dataset.i), f = el.dataset.f;
    if (!state.events[i]) return;
    state.events[i][f] = el.value;
    if (f !== 'name') renderRank(); else renderRank();
    persist();
  });

  $('ledger').addEventListener('input', persist);

  document.addEventListener('keydown', function (ev) {
    if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') {
      if (state.tab === 'check') { ev.preventDefault(); runCheck(); }
    }
  });

  /* -------------------------------------------------------------- 시작 */
  restore();
  switchTab(state.tab || 'check', true);
  if (!$('rules').value) {
    $('rules').value = E.SAMPLES.rules.text;
    $('answer').value = E.SAMPLES.goodAnswer.text;
  }
  // 저장된 요강을 다시 파싱해 요건 칸을 채운 뒤 검사한다
  state.req = E.parseRequirements($('rules').value);
  fillFormFromReq(state.req);
  if ($('answer').value.trim()) runCheck(true);
  else renderReqOnly(state.req);
  renderEvTable();
  renderLedger();
})();
