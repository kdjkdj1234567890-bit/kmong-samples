/* TBM · 위험성평가 생성기 — 동작 로직 */
(function () {
  'use strict';

  var D = window.TBM_DATA;
  var HZ = {};
  D.hazards.forEach(function (h) { HZ[h.id] = h; });
  var TASK_MAP = {};
  D.TASKS.forEach(function (t) { TASK_MAP[t.id] = t; });

  var STORE_KEY = 'tbm-safety-kr-v1';

  var state = {
    company: '', site: '', place: '', date: todayISO(), time: '',
    writer: '', supervisor: '', rep: '', attendees: [], tasks: [], memo: '',
    autoTasks: {}, overrides: {}, activeTab: 'tbm'
  };

  /* ── 유틸 ─────────────────────────────── */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function todayISO() {
    var d = new Date();
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function dateKR(iso) {
    if (!iso) return '－';
    var day = ['일', '월', '화', '수', '목', '금', '토'];
    var d = new Date(iso + 'T00:00:00');
    if (isNaN(d)) return iso;
    return d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '. (' + day[d.getDay()] + ')';
  }
  function shortMD(iso) {
    if (!iso) return '';
    var p = iso.split('-');
    return p.length === 3 ? p[1] + '.' + p[2] : iso;
  }
  function stamp(iso) {
    var s = String(iso || todayISO()).replace(/-/g, '');
    return s;
  }
  function grade(f, s) {
    var r = Number(f) * Number(s);
    if (r >= 12) return { r: r, k: 'crit', label: '매우높음' };
    if (r >= 8) return { r: r, k: 'high', label: '높음' };
    if (r >= 4) return { r: r, k: 'mid', label: '보통' };
    return { r: r, k: 'low', label: '낮음' };
  }
  function gradeClass(k) { return { low: 'g-low', mid: 'g-mid', high: 'g-high', crit: 'g-crit' }[k]; }

  /* ── 행 구성 ──────────────────────────── */
  function buildRows() {
    var rows = [];
    var seen = {};
    var tasks = state.tasks.slice();

    D.TASKS.forEach(function (t) {
      if (tasks.indexOf(t.id) === -1) return;
      D.hazards.forEach(function (h) {
        if (h.task !== t.id || seen[h.id]) return;
        seen[h.id] = 1; rows.push(mkRow(h, false));
      });
    });

    var memo = state.memo || '';
    if (memo.trim()) {
      D.KEYWORD_RULES.forEach(function (rule) {
        if (!rule.re.test(memo)) return;
        if (rule.task && tasks.indexOf(rule.task) === -1) {
          var t = TASK_MAP[rule.task];
          if (t) {
            tasks.push(t.id);
            state.autoTasks[t.id] = true;
            D.hazards.forEach(function (h) {
              if (h.task !== t.id || seen[h.id]) return;
              seen[h.id] = 1; rows.push(mkRow(h, true));
            });
          }
        }
        (rule.ids || []).forEach(function (id) {
          if (seen[id] || !HZ[id]) return;
          seen[id] = 1; rows.push(mkRow(HZ[id], true));
        });
      });
    } else {
      state.autoTasks = {};
    }

    // 사용자가 직접 추가한 행 유지
    (state.manualRows || []).forEach(function (r) { rows.push(r); });
    return rows;
  }

  function mkRow(h, auto) {
    var ov = state.overrides[h.id] || {};
    var ms = (ov.measures && ov.measures.length) ? ov.measures : h.measures;
    return {
      id: h.id, work: ov.work || h.work, hazard: ov.hazard || h.hazard, type: ov.type || h.type,
      f: ov.f || h.f, s: ov.s || h.s,
      measures: ms.map(function (m) { return { k: m.k, t: m.t }; }),
      laws: (h.laws || []).slice(), auto: !!auto,
      own: ov.own !== undefined ? ov.own : (state.supervisor || ''),
      due: ov.due !== undefined ? ov.due : shortMD(state.date)
    };
  }

  function rowsSorted() {
    return state.rows.slice().sort(function (a, b) {
      return grade(b.f, b.s).r - grade(a.f, a.s).r;
    });
  }

  /* ── 입력 → 상태 ──────────────────────── */
  var FIELDS = {
    fCompany: 'company', fSite: 'site', fPlace: 'place', fDate: 'date', fTime: 'time',
    fWriter: 'writer', fSupervisor: 'supervisor', fRep: 'rep', fMemo: 'memo'
  };

  function readInputs() {
    Object.keys(FIELDS).forEach(function (id) {
      var el = document.getElementById(id);
      if (el) state[FIELDS[id]] = el.value;
    });
    var att = document.getElementById('fAttendees');
    state.attendees = splitNames(att ? att.value : '');
    document.getElementById('fAttendeesCount').value =
      state.attendees.length ? state.attendees.length + '명' : '미입력';
  }

  function splitNames(v) {
    return String(v || '').split(/[,\n·\/]+/).map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 20);
  }

  /* ── 렌더 ─────────────────────────────── */
  function renderChips() {
    var box = $('#taskChips');
    box.innerHTML = D.TASKS.map(function (t) {
      var on = state.tasks.indexOf(t.id) !== -1;
      var auto = !!state.autoTasks[t.id];
      return '<button type="button" class="chip' + (on ? ' is-on' : '') + '" data-task="' + t.id + '" aria-pressed="' + on + '" title="' + esc(t.hint) + '">' +
        '<span class="tick"></span><span><span class="chip__grp">' + esc(t.group) + '</span><br><span class="chip__name">' + esc(t.name) + '</span></span>' +
        (auto ? '<span style="margin-left:auto;font-size:10px;color:#b8480c;font-weight:700">메모</span>' : '') +
        '</button>';
    }).join('');
  }

  function renderDetected() {
    var box = $('#detected'), list = $('#detectedList');
    var tags = [];
    Object.keys(state.autoTasks).forEach(function (id) {
      if (state.tasks.indexOf(id) !== -1) tags.push({ auto: true, label: TASK_MAP[id].name });
    });
    var memo = state.memo || '';
    D.KEYWORD_RULES.forEach(function (rule) {
      if (!rule.re.test(memo)) return;
      (rule.ids || []).forEach(function (id) {
        if (HZ[id]) tags.push({ auto: true, label: HZ[id].work.replace(/^기상\(|\)$/g, '') });
      });
    });
    if (!tags.length) { box.hidden = true; return; }
    box.hidden = false;
    list.innerHTML = tags.slice(0, 8).map(function (t) {
      return '<li class="auto">' + esc(t.label) + '</li>';
    }).join('');
  }

  function renderTbm() {
    var rows = rowsSorted().slice(0, 4);
    var total = state.rows.length;

    var info = [
      ['회사명', state.company || '－'],
      ['현장명', state.site || '－'],
      ['작업일시', dateKR(state.date) + (state.time ? ' ' + state.time : '')],
      ['작업장소', state.place || '－'],
      ['작성자', state.writer ? state.writer + ' (안전관리자)' : '－'],
      ['관리감독자', state.supervisor || '－'],
      ['근로자대표', state.rep || '－'],
      ['참석 인원', state.attendees.length ? state.attendees.length + '명' : '－']
    ];

    var infoRows = '';
    for (var i = 0; i < info.length; i += 2) {
      infoRows += '<tr><th>' + esc(info[i][0]) + '</th><td>' + esc(info[i][1]) + '</td>' +
        '<th>' + esc(info[i + 1][0]) + '</th><td>' + esc(info[i + 1][1]) + '</td></tr>';
    }

    var workChips = state.tasks.map(function (id) {
      return '<span>' + esc(TASK_MAP[id].group) + ' · ' + esc(TASK_MAP[id].name) + '</span>';
    }).join('') || '<span style="color:#6b767f">작업 미선택</span>';

    var focus = rows.length ? rows.map(function (r, i) {
      var g = grade(r.f, r.s);
      var top = (r.measures[0] || {}).t || '－';
      return '<tr><td class="n">' + (i + 1) + '</td>' +
        '<td class="hz"><b>' + esc(r.hazard) + '</b><em>' + esc(r.work) + '</em></td>' +
        '<td>' + esc(r.type) + '</td>' +
        '<td class="mid"><span class="grade ' + gradeClass(g.k) + '">' + g.label + '</span></td>' +
        '<td>' + esc(top) + '</td></tr>';
    }).join('') : '<tr><td colspan="5" style="text-align:center;color:#6b767f;padding:18px">작업을 선택하거나 현장 메모를 입력하면 중점 위험요인이 채워집니다.</td></tr>';

    var briefs = [];
    if (rows.length) {
      briefs.push('<b>' + esc(rows[0].hazard) + '</b> — ' + esc((rows[0].measures[0] || {}).t || ''));
    }
    if (rows[1]) briefs.push('<b>' + esc(rows[1].hazard) + '</b> — ' + esc((rows[1].measures[0] || {}).t || ''));
    if (rows[2]) briefs.push('<b>' + esc(rows[2].hazard) + '</b> — ' + esc((rows[2].measures[0] || {}).t || ''));
    briefs.push('작업에 맞는 <b>보호구</b>(안전모·안전화·안전대·방진마스크 등)를 착용하고, 파손·변형된 것은 교체한 뒤 착수한다.');
    briefs.push('위험하다고 판단되면 <b>작업을 멈추고</b> 관리감독자에게 즉시 알린다. 작업중지권은 근로자에게 있다.');
    briefs.push('오늘 새로 생긴 위험이나 <b>아차사고</b>는 숨기지 않고 이 자리에서 말한다. 위험성평가에 반영한다.');
    briefs.push('사고·부상 시 <b>119 신고 → 관리감독자·안전관리자</b> 순으로 연락하고, 임의로 구조에 들어가지 않는다.');
    if (state.tasks.indexOf('s1') !== -1) {
      briefs.push('밀폐공간은 <b>측정 → 환기 → 감시인 배치</b> 순서를 지키고, 측정 결과를 기록한다(규칙 제619조의2).');
    }

    var checks = [
      '작업 내용과 위험요인을 전원이 같은 내용으로 이해했다',
      '보호구(안전모·안전화·안전대 등) 지급·착용 상태를 확인했다',
      '장비·공구·가설구조물의 이상 유무를 작업 전 점검했다',
      '출입금지 구역과 신호 방법을 정했다',
      '신규 투입 인력의 작업 배치와 짝을 확인했다',
      '비상연락처와 대피 경로를 공유했다',
      '아차사고·건의 사항을 접수했다',
      '작업 중지 기준(기상·이상 징후)을 정했다'
    ].map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');

    var signRows = '';
    var names = state.attendees.length ? state.attendees : ['', '', '', '', '', ''];
    names.forEach(function (n, i) {
      signRows += '<tr><td style="text-align:center;width:34px">' + (i + 1) + '</td><td>' + esc(n || '') + '</td><td class="sig"></td><td class="sig"></td><td style="width:70px"></td></tr>';
    });

    var memoBlock = state.memo.trim()
      ? '<p class="memoquote">' + esc(state.memo.trim()) + '</p>'
      : '<p class="memoquote" style="border-left-color:#c9cdc8;color:#6b767f">현장 메모 없음 — 작업 선택 내용만으로 작성되었습니다.</p>';

    return '' +
      '<div class="doc__head">' +
        '<div><div class="doc__kicker">Tool Box Meeting · 작업 전 안전점검회의</div>' +
        '<h1 class="doc__title">TBM 실시 일지<small>산업안전보건법 제36조 · 위험성평가 지침(고시 제2026-73호) 제16조③에 따른 작업 전 공유 기록</small></h1></div>' +
        '<div class="doc__meta">문서번호 <b>TBM-' + stamp(state.date) + '-01</b><br>출력 ' + new Date().toLocaleString('ko-KR', { hour12: false }) + '<br>보존기간 <b>3년</b></div>' +
      '</div>' +
      '<table class="info">' + infoRows + '</table>' +
      '<div class="sec"><h2 class="sec__h"><span class="n">1</span>오늘 작업<span class="s">총 ' + state.tasks.length + '개 공종 · 위험요인 ' + total + '건</span></h2>' +
        '<div class="workline">' + workChips + '</div>' + memoBlock + '</div>' +
      '<div class="sec"><h2 class="sec__h"><span class="n">2</span>오늘의 중점 위험요인<span class="s">위험성 높은 순</span></h2>' +
        '<table class="focus"><thead><tr><th style="width:26px">No</th><th>유해·위험요인</th><th style="width:74px">재해형태</th><th style="width:66px">등급</th><th style="width:40%">핵심 조치</th></tr></thead><tbody>' + focus + '</tbody></table></div>' +
      '<div class="sec"><h2 class="sec__h"><span class="n">3</span>전달·교육 사항<span class="s">구두 전달 후 확인</span></h2>' +
        '<ol class="brief">' + briefs.map(function (b) { return '<li>' + b + '</li>'; }).join('') + '</ol></div>' +
      '<div class="sec"><h2 class="sec__h"><span class="n">4</span>확인 체크</h2><ul class="check">' + checks + '</ul></div>' +
      '<div class="sec"><h2 class="sec__h"><span class="n">5</span>근로자 의견·건의<span class="s">아차사고 포함</span></h2>' +
        '<div style="border:1px solid #c9cdc8;height:54px;background:#fff"></div></div>' +
      '<div class="sec"><h2 class="sec__h"><span class="n">6</span>참석자 서명<span class="s">' + (state.attendees.length || 0) + '명</span></h2>' +
        '<table class="signs"><thead><tr><th>No</th><th>성명</th><th>서명</th><th>확인</th><th>비고</th></tr></thead><tbody>' + signRows + '</tbody></table></div>' +
      '<div class="doc__foot"><div>근거 · 산업안전보건법 시행규칙 제37조의4(기록·보존 3년) · 고시 제2026-73호 제16조③(매 작업일 공유) · 제17조(공유 방법)</div>' +
        '<div style="text-align:right">작성자 <b>' + esc(state.writer || '________') + '</b> (서명)</div></div>';
  }

  function renderRisk() {
    var rows = state.rows;
    var cnt = { total: rows.length, crit: 0, high: 0, mid: 0, low: 0 };
    var laws = {};
    rows.forEach(function (r) {
      cnt[grade(r.f, r.s).k]++;
      (r.laws || []).forEach(function (l) {
        var base = l.replace(/[①②③④]/g, '').trim();
        var dup = Object.keys(laws).some(function (k) { return k.replace(/[①②③④]/g, '').trim() === base; });
        if (!dup) laws[l] = 1;
      });
    });

    var body = rows.map(function (r, i) {
      var g = grade(r.f, r.s);
      var ms = r.measures.map(function (m) {
        return '<span class="ms"><i>' + esc(m.k) + '</i> ' + esc(m.t) + '</span>';
      }).join('');
      return '<tr class="' + (g.k === 'crit' ? 'is-crit' : g.k === 'high' ? 'is-high' : '') + '" data-row="' + esc(r.id) + '">' +
        '<td class="n">' + (i + 1) + '</td>' +
        '<td contenteditable="true" data-col="work" data-ph="공정">' + esc(r.work) + '</td>' +
        '<td contenteditable="true" data-col="hazard" data-ph="위험요인">' + esc(r.hazard) + '</td>' +
        '<td contenteditable="true" data-col="type" data-ph="재해형태">' + esc(r.type) + '</td>' +
        '<td class="mid">' + selF(r.f) + '</td>' +
        '<td class="mid">' + selS(r.s) + '</td>' +
        '<td class="rt">' + g.r + '</td>' +
        '<td class="mid"><span class="grade ' + gradeClass(g.k) + '">' + g.label + '</span></td>' +
        '<td contenteditable="true" data-col="measures" data-ph="감소대책">' + ms + '</td>' +
        '<td contenteditable="true" data-col="own" data-ph="담당">' + esc(r.own) + '</td>' +
        '<td contenteditable="true" data-col="due" data-ph="기한">' + esc(r.due) + '</td>' +
        '</tr>';
    }).join('');

    if (!rows.length) {
      body = '<tr><td colspan="11" style="text-align:center;padding:26px;color:#6b767f">왼쪽에서 공종을 고르거나 현장 메모를 입력하면 위험요인과 감소대책이 자동으로 채워집니다. 빈 표에 직접 행을 추가할 수도 있습니다.</td></tr>';
    }

    var emptyRow = !rows.length ? '' : '';

    // 4×4 매트릭스
    var cellClass = function (f, s) { return grade(f, s).k; };
    var matrix = '<table><thead><tr><th>강도＼빈도</th><th>1</th><th>2</th><th>3</th><th>4</th></tr></thead><tbody>';
    [4, 3, 2, 1].forEach(function (s) {
      matrix += '<tr><th>' + s + '</th>';
      for (var f = 1; f <= 4; f++) matrix += '<td class="' + cellClass(f, s) + '">' + (f * s) + '</td>';
      matrix += '</tr>';
    });
    matrix += '</tbody></table>';

    var lawList = Object.keys(laws).join(', ');

    var info = [
      ['회사명', state.company || '－'], ['현장명', state.site || '－'],
      ['평가일', dateKR(state.date)], ['평가방법', '빈도·강도법 (4×4)'],
      ['작성자', state.writer ? state.writer + ' (안전관리자)' : '－'], ['관리감독자', state.supervisor || '－'],
      ['근로자대표', state.rep || '－'], ['참석 인원', (state.attendees.length || '－') + (state.attendees.length ? '명' : '')]
    ];
    var infoRows = '';
    for (var i = 0; i < info.length; i += 2) {
      infoRows += '<tr><th>' + esc(info[i][0]) + '</th><td>' + esc(info[i][1]) + '</td>' +
        '<th>' + esc(info[i + 1][0]) + '</th><td>' + esc(info[i + 1][1]) + '</td></tr>';
    }

    return '' +
      '<div class="doc__head">' +
        '<div><div class="doc__kicker">Risk Assessment · 위험성평가</div>' +
        '<h1 class="doc__title">위험성평가표<small>산업안전보건법 제36조 · 시행규칙 제37조~제37조의4 · 고시 제2026-73호 제9조·제11조·제12조</small></h1></div>' +
        '<div class="doc__meta">문서번호 <b>RA-' + stamp(state.date) + '-01</b><br>평가 구분 <b>' + (state.tasks.length ? '상시평가 · 매 작업일 공유' : '－') + '</b><br>보존기간 <b>3년</b></div>' +
      '</div>' +
      '<table class="info">' + infoRows + '</table>' +
      '<div class="rk-summary">' +
        '<div><b>' + cnt.total + '</b>유해·위험요인</div>' +
        '<div style="border-color:#e3b3ad;background:#fdf1ef"><b style="color:#a8231b">' + (cnt.crit + cnt.high) + '</b>허용불가(높음 이상)</div>' +
        '<div><b style="color:#a8231b">' + cnt.crit + '</b>매우높음 · 즉시 조치</div>' +
        '<div><b style="color:#a86a00">' + cnt.mid + '</b>보통 · 조건부 허용</div>' +
        '<div><b style="color:#2c6b3f">' + cnt.low + '</b>낮음 · 허용</div>' +
      '</div>' +
      '<table class="risk">' +
        '<colgroup><col class="c-no"><col class="c-work"><col class="c-hz"><col class="c-type"><col class="c-f"><col class="c-s"><col class="c-r"><col class="c-g"><col class="c-m"><col class="c-own"><col class="c-due"></colgroup>' +
        '<thead><tr><th>No</th><th>공정·작업</th><th>유해·위험요인</th><th>재해형태</th><th>빈도</th><th>강도</th><th>위험성</th><th>등급</th><th>위험성 감소대책 (제거→공학→관리→보호구)</th><th>담당</th><th>완료</th></tr></thead>' +
        '<tbody>' + body + emptyRow + '</tbody>' +
      '</table>' +
      '<div class="matrix">' + matrix +
        '<div class="matrix__legend">' +
          '<b>판단 기준</b> — 위험성 = 빈도 × 강도. 1~3 낮음(허용), 4·6 보통(조건부 허용), 8·9 높음(개선대책 필수), 12·16 매우높음(즉시 조치·작업 중지 검토).<br>' +
          '<b>기록 항목</b> — 실시 시기·담당자, 참여 근로자·근로자대표, 유해·위험요인과 위험성 결정 결과, 개선대책 수립·이행 결과(규칙 제37조의4).<br>' +
          '<b>관련 법규</b> — ' + esc(lawList || '해당 없음') +
        '</div>' +
      '</div>' +
      '<div style="display:flex;gap:26px;margin-top:16px;font-size:10px;color:#3c454d">' +
        '<div>실시 구분 : ☐ 최초평가(작업 시작 전) &nbsp; ☐ 정기평가(매년 1회 이상) &nbsp; ☐ 수시평가(변경·재해 발생 시)</div>' +
      '</div>' +
      '<div class="doc__foot"><div>작성자 서명 ____________ &nbsp;&nbsp; 근로자대표 확인 ____________ &nbsp;&nbsp; 안전보건관리책임자 ____________</div>' +
        '<div style="text-align:right">개선대책 완료 다음 날부터 <b>3년</b> 보존 (규칙 제37조의4②)</div></div>';
  }

  function selF(v) {
    return '<select data-role="f" aria-label="빈도">' + [1, 2, 3, 4].map(function (n) {
      return '<option value="' + n + '"' + (Number(v) === n ? ' selected' : '') + '>' + n + '</option>';
    }).join('') + '</select>';
  }
  function selS(v) {
    return '<select data-role="s" aria-label="강도">' + [1, 2, 3, 4].map(function (n) {
      return '<option value="' + n + '"' + (Number(v) === n ? ' selected' : '') + '>' + n + '</option>';
    }).join('') + '</select>';
  }

  var renderTimer = null;
  function renderAll(rebuild) {
    if (rebuild) state.rows = buildRows();
    renderChips();
    renderDetected();
    $('#docTbm').innerHTML = renderTbm();
    $('#docRisk').innerHTML = renderRisk();
    $('#tabTbm').classList.toggle('is-on', state.activeTab === 'tbm');
    $('#tabRisk').classList.toggle('is-on', state.activeTab === 'risk');
    $('#docTbm').hidden = state.activeTab !== 'tbm';
    $('#docRisk').hidden = state.activeTab !== 'risk';
    save();
  }
  function renderSoon() {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(function () { renderAll(true); }, 120);
  }

  /* ── 저장 ─────────────────────────────── */
  function save() {
    try {
      var copy = {
        company: state.company, site: state.site, place: state.place, date: state.date, time: state.time,
        writer: state.writer, supervisor: state.supervisor, rep: state.rep,
        attendees: state.attendees, tasks: state.tasks, memo: state.memo,
        autoTasks: state.autoTasks, overrides: state.overrides,
        manualRows: state.manualRows, activeTab: state.activeTab
      };
      localStorage.setItem(STORE_KEY, JSON.stringify(copy));
      $('#saveState').textContent = '자동 저장됨';
      setTimeout(function () { $('#saveState').textContent = ''; }, 1600);
    } catch (e) { /* 저장 실패는 조용히 무시 */ }
  }

  function fillInputs() {
    Object.keys(FIELDS).forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.value = state[FIELDS[id]] || '';
    });
    document.getElementById('fAttendees').value = state.attendees.join(', ');
    document.getElementById('fAttendeesCount').value =
      state.attendees.length ? state.attendees.length + '명' : '미입력';
  }

  /* ── CSV ──────────────────────────────── */
  function csvCell(v) {
    var s = String(v == null ? '' : v).replace(/"/g, '""');
    return '"' + s + '"';
  }
  function exportCsv() {
    var head = ['현장명', '작업일', '공정·작업', '유해·위험요인', '재해형태', '빈도', '강도', '위험성', '등급', '위험성 감소대책', '담당', '완료기한', '관련 법규'];
    var lines = [head.map(csvCell).join(',')];
    state.rows.forEach(function (r) {
      var g = grade(r.f, r.s);
      lines.push([
        state.site, state.date, r.work, r.hazard, r.type, r.f, r.s, g.r, g.label,
        r.measures.map(function (m) { return '[' + m.k + '] ' + m.t; }).join(' / '),
        r.own, r.due, (r.laws || []).join(' ')
      ].map(csvCell).join(','));
    });
    var blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '위험성평가_' + (state.site || '현장') + '_' + (state.date || todayISO()) + '.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 800);
  }

  /* ── 인쇄 ─────────────────────────────── */
  function printDoc() {
    var styleId = 'print-page-rule';
    var st = document.getElementById(styleId);
    if (!st) { st = document.createElement('style'); st.id = styleId; document.head.appendChild(st); }
    st.textContent = state.activeTab === 'risk'
      ? '@page{size:A4 landscape;margin:8mm}'
      : '@page{size:A4 portrait;margin:12mm}';
    var before = document.title;
    document.title = (state.activeTab === 'risk' ? '위험성평가표_' : 'TBM일지_') +
      (state.site || state.company || '현장') + '_' + (state.date || '');
    window.print();
    setTimeout(function () { document.title = before; }, 600);
  }

  /* ── 음성 입력 ─────────────────────────── */
  var recog = null, listening = false;
  function initVoice() {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    var btn = $('#btnMic'), label = $('#micLabel'), note = $('#micNote'), st = $('#voiceStatus');
    if (!SR) {
      btn.disabled = true;
      btn.style.opacity = '.55';
      note.textContent = '이 브라우저는 음성 인식을 지원하지 않습니다 (Chrome·Edge 권장)';
      return;
    }
    btn.addEventListener('click', function () {
      if (listening) { recog.stop(); return; }
      try {
        recog = new SR();
        recog.lang = 'ko-KR';
        recog.continuous = true;
        recog.interimResults = true;
        var base = $('#fMemo').value;
        recog.onstart = function () {
          listening = true;
          btn.classList.add('is-live');
          btn.setAttribute('aria-pressed', 'true');
          label.textContent = '듣는 중… (눌러서 중지)';
          st.className = 'statusline';
          st.textContent = '말씀하세요. 문장이 끝나면 메모에 붙습니다.';
        };
        recog.onresult = function (ev) {
          var finalTxt = '', interim = '';
          for (var i = ev.resultIndex; i < ev.results.length; i++) {
            var t = ev.results[i][0].transcript;
            if (ev.results[i].isFinal) finalTxt += t + ' ';
            else interim += t;
          }
          if (finalTxt) {
            base = (base ? base.replace(/\s+$/, '') + ' ' : '') + finalTxt.trim();
            $('#fMemo').value = base;
            state.memo = base;
            renderSoon();
          }
          st.textContent = interim ? '인식 중: ' + interim : '듣는 중…';
        };
        recog.onerror = function (e) {
          var msg = '음성 인식 오류: ' + (e.error || 'unknown');
          if (e.error === 'not-allowed' || e.error === 'service-not-allowed') msg = '마이크 권한이 차단되었습니다. 주소창의 자물쇠 → 마이크 허용으로 바꿔 주세요.';
          if (e.error === 'no-speech') msg = '소리가 잡히지 않았습니다. 마이크에 가까이 대고 다시 시도해 주세요.';
          st.className = 'statusline err'; st.textContent = msg;
        };
        recog.onend = function () {
          listening = false;
          btn.classList.remove('is-live');
          btn.setAttribute('aria-pressed', 'false');
          label.textContent = '음성으로 말하기';
        };
        recog.start();
      } catch (e) {
        st.className = 'statusline err';
        st.textContent = '음성 인식을 시작하지 못했습니다: ' + e.message;
      }
    });
  }

  /* ── 이벤트 ───────────────────────────── */
  function bind() {
    Object.keys(FIELDS).forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('input', function () {
        readInputs();
        renderSoon();
      });
    });

    $('#fAttendees').addEventListener('input', function () { readInputs(); renderSoon(); });

    $('#taskChips').addEventListener('click', function (e) {
      var b = e.target.closest('[data-task]');
      if (!b) return;
      var id = b.getAttribute('data-task');
      var i = state.tasks.indexOf(id);
      if (i === -1) state.tasks.push(id);
      else {
        state.tasks.splice(i, 1);
        delete state.autoTasks[id];
      }
      // 공종 선택 순서를 TASKS 순서로 정렬
      state.tasks.sort(function (a, b2) { return indexOfTask(a) - indexOfTask(b2); });
      renderAll(true);
    });

    $('#presets').addEventListener('click', function (e) {
      var b = e.target.closest('[data-preset]');
      if (!b) return;
      applyPreset(b.getAttribute('data-preset'));
    });

    $('#btnReset').addEventListener('click', function () {
      state.company = ''; state.site = ''; state.place = ''; state.time = '';
      state.writer = ''; state.supervisor = ''; state.rep = ''; state.attendees = [];
      state.tasks = []; state.memo = ''; state.autoTasks = {}; state.overrides = {}; state.manualRows = [];
      state.date = todayISO();
      fillInputs();
      $$('.preset').forEach(function (p) { p.classList.remove('is-on'); });
      renderAll(true);
    });

    $('#btnCsv').addEventListener('click', exportCsv);
    $('#btnPrint').addEventListener('click', printDoc);
    $('#btnPrint2').addEventListener('click', printDoc);

    $$('.tab').forEach(function (t) {
      t.addEventListener('click', function () {
        state.activeTab = t.getAttribute('data-tab');
        renderAll(false);
      });
    });

    $('#btnAddRow').addEventListener('click', function () {
      var row = {
        id: 'm-' + Date.now(), work: '', hazard: '', type: '', f: 2, s: 2,
        measures: [{ k: '관리', t: '' }], laws: [], auto: false, own: '', due: ''
      };
      state.manualRows = state.manualRows || [];
      state.manualRows.push(row);
      state.activeTab = 'risk';
      renderAll(true);
    });

    // 표 안에서 빈도·강도 변경 / 내용 수정
    $('#docRisk').addEventListener('change', function (e) {
      var sel = e.target.closest('select[data-role]');
      if (!sel) return;
      var tr = sel.closest('[data-row]');
      if (!tr) return;
      var id = tr.getAttribute('data-row');
      var row = state.rows.filter(function (r) { return r.id === id; })[0];
      if (!row) return;
      if (sel.getAttribute('data-role') === 'f') row.f = Number(sel.value);
      else row.s = Number(sel.value);
      if (!state.overrides[id]) state.overrides[id] = {};
      state.overrides[id].f = row.f;
      state.overrides[id].s = row.s;
      renderAll(false);
    });

    $('#docRisk').addEventListener('blur', function (e) {
      var cell = e.target.closest('[contenteditable][data-col]');
      if (!cell) return;
      var tr = cell.closest('[data-row]');
      if (!tr) return;
      var id = tr.getAttribute('data-row');
      var col = cell.getAttribute('data-col');
      var row = state.rows.filter(function (r) { return r.id === id; })[0];
      if (!row) return;
      if (col === 'measures') {
        var lines = cell.innerText.split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
        row.measures = lines.length ? lines.map(function (l, i) {
          var k = (row.measures[i] && row.measures[i].k) || '관리';
          return { k: k, t: l.replace(/^(제거|공학|관리|보호구)\s+/, '') };
        }) : [{ k: '관리', t: '' }];
      } else {
        row[col] = cell.innerText.trim();
      }
      if (!state.overrides[id]) state.overrides[id] = {};
      state.overrides[id][col] = row[col];
      if (col === 'measures') state.overrides[id].measures = row.measures;
      renderAll(false);
    }, true);

    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'p') { e.preventDefault(); printDoc(); }
    });
  }

  function indexOfTask(id) {
    for (var i = 0; i < D.TASKS.length; i++) if (D.TASKS[i].id === id) return i;
    return 99;
  }

  /* ── 프리셋 ───────────────────────────── */
  function applyPreset(key) {
    var p = D.PRESETS.filter(function (x) { return x.key === key; })[0];
    if (!p) return;
    var s = p.state;
    state.company = s.company; state.site = s.site; state.place = s.place;
    state.time = s.time; state.writer = s.writer; state.supervisor = s.supervisor; state.rep = s.rep;
    state.attendees = splitNames(s.attendees);
    state.tasks = s.tasks.slice();
    state.memo = s.memo;
    state.date = state.date || todayISO();
    state.autoTasks = {}; state.overrides = {}; state.manualRows = [];
    fillInputs();
    $$('.preset').forEach(function (el) {
      el.classList.toggle('is-on', el.getAttribute('data-preset') === key);
    });
    renderAll(true);
  }

  /* ── 시작 ─────────────────────────────── */
  function boot() {
    $('#presets').innerHTML = D.PRESETS.map(function (p) {
      return '<button type="button" class="preset" data-preset="' + p.key + '">' + esc(p.label) + '</button>';
    }).join('');

    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { saved = null; }

    if (saved && (saved.company || saved.tasks.length)) {
      Object.keys(FIELDS).forEach(function (k) { if (saved[FIELDS[k]] != null) state[FIELDS[k]] = saved[FIELDS[k]]; });
      state.attendees = saved.attendees || [];
      state.tasks = saved.tasks || [];
      state.autoTasks = saved.autoTasks || {};
      state.overrides = saved.overrides || {};
      state.manualRows = saved.manualRows || [];
      state.date = saved.date || todayISO();
      fillInputs();
      bind(); initVoice(); renderAll(true);
    } else {
      applyPreset('c1');
      bind(); initVoice(); renderAll(true);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
