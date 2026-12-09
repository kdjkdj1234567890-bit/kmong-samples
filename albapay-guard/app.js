/* AlbaPay Guard — 화면 동작
   상태를 잡고 engine.js에 넘겨 계산한 뒤 화면에 뿌리는 역할만 함 */
(function () {
  'use strict';
  var AP = window.AP;
  var KEY = 'albapay-guard:v1';
  var state = load();
  var selectedPreset = '';
  var els = {};
  var idList = [
    'hourlyWage', 'monthlyWage', 'hoursPerDay', 'daysPerWeek', 'probation', 'probationMonths',
    'reductionPct', 'contractOverYear', 'simpleLabor', 'contractDoc', 'breakMinutes',
    'overtimeHours', 'nightHours', 'holidayHours', 'holidayOverHours', 'fixedOT',
    'weeklyHolidayPaid', 'attendance', 'severanceSet', 'annualGiven', 'tenureMonths', 'industrialRate'
  ];

  function $(id) { return document.getElementById(id); }

  function load() {
    var base = AP.defaultState();
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return base;
      var saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return base;
      return Object.assign(base, saved.state || saved);
    } catch (e) {
      return base;
    }
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ state: state, savedAt: new Date().toISOString() }));
    } catch (e) {}
  }

  function num(v, d) {
    var x = Number(String(v == null ? '' : v).replace(/,/g, ''));
    return isFinite(x) ? x : (d == null ? 0 : d);
  }

  function won(v) { return AP.fmt(v) + '원'; }

  /* ── 값 읽기 ── */
  function readInputs() {
    idList.forEach(function (id) {
      var el = els[id];
      if (!el) return;
      if (el.type === 'checkbox') state[id] = el.checked;
      else if (el.tagName === 'SELECT') state[id] = el.value;
      else state[id] = num(el.value);
    });
    save();
  }

  /* ── 화면 채우기 ── */
  function writeInputs() {
    idList.forEach(function (id) {
      var el = els[id];
      if (!el) return;
      if (el.type === 'checkbox') el.checked = !!state[id];
      else el.value = state[id];
    });
  }

  function markSeg(group, attr, value) {
    group.querySelectorAll('[data-' + attr + ']').forEach(function (b) {
      b.classList.toggle('on', String(b.getAttribute('data-' + attr)) === String(value));
    });
  }

  function syncSegs() {
    var year = document.querySelector('[data-year]').parentElement;
    var pay = document.querySelector('[data-pay]').parentElement;
    var size = document.querySelector('[data-size5]').parentElement;
    var brk = document.querySelector('[data-break]').parentElement;
    var emp = document.querySelector('[data-emp]').parentElement;
    markSeg(year, 'year', state.year);
    markSeg(pay, 'pay', state.payType);
    markSeg(size, 'size5', state.size5);
    markSeg(brk, 'break', state.breakMode);
    markSeg(emp, 'emp', state.employmentType);
  }

  function chips(c) {
    var out = [];
    out.push('<span class="chip">주 ' + c.weeklyHours + '시간 · 월 ' + c.totalMonthHours + '시간</span>');
    out.push('<span class="chip ' + (state.size5 ? 'blue' : '') + '">' + (state.size5 ? '5인 이상' : '5인 미만') + '</span>');
    if (c.holidayEligible) out.push('<span class="chip ' + (state.weeklyHolidayPaid ? 'blue' : 'red') + '">' + (state.weeklyHolidayPaid ? '주휴 ' + round1(c.holidayHours) + '시간 반영' : '주휴 미지급') + '</span>');
    else out.push('<span class="chip">주휴 대상 아님</span>');
    if (state.probation) out.push('<span class="chip ' + (c.reductionValid ? 'amber' : 'red') + '">수습 ' + state.reductionPct + '% 감액</span>');
    if (state.employmentType === 'freelancer') out.push('<span class="chip red">3.3% 처리</span>');
    return out.join('');
  }

  function round1(v) { return Math.round(v * 10) / 10; }

  function payRow(label, value, sub, muted) {
    return '<tr class="' + (muted ? 'muted' : '') + '"><td>' + label + (sub ? '<span class="sub">' + sub + '</span>' : '') + '</td><td>' + won(value) + '</td></tr>';
  }

  function renderResult(c) {
    /* 계산서 표 */
    var rows = [];
    rows.push(payRow('기본급', c.basePay, AP.fmt(c.hourlyApplied) + '원 × ' + c.monthlyHours + '시간'));
    rows.push(payRow('주휴수당', c.weeklyHolidayPay, c.holidayEligible ? round1(c.holidayHours) + '시간분' : '대상 아님', !c.weeklyHolidayPay));
    rows.push(payRow('연장수당', c.extraOT, state.overtimeHours ? state.overtimeHours + '시간 × ' + (state.size5 ? '1.5배' : '1배') + (state.fixedOT ? ' · 고정OT 차감' : '') : '없음', !c.extraOT));
    if (c.nightPay > 0) rows.push(payRow('야간수당', c.nightPay, state.nightHours + '시간 × 0.5배'));
    if (c.holidayWorkPay > 0) rows.push(payRow('휴일수당', c.holidayWorkPay, state.holidayHours + '시간' + (state.holidayOverHours ? ' + 초과 ' + state.holidayOverHours + '시간' : '')));
    els.payRows.innerHTML = rows.join('');

    var chipsHtml = chips(c);
    els.chipRow.innerHTML = chipsHtml;

    var isFree = state.employmentType === 'freelancer';
    var net = isFree ? c.netFreelancer : c.netEmployee;
    var deduct = isFree ? c.freelancerTax : c.employeeDeduction;

    els.grossTotal.textContent = won(c.gross);
    els.deductLabel.textContent = isFree ? '3.3% 사업소득세' : '4대보험 근로자분';
    els.deductLine.textContent = '-' + won(deduct);
    els.netTotal.textContent = won(net);
    els.netNote.textContent = isFree ? '3.3% 원천징수 후' : '소득세 제외';
    els.employerTotal.textContent = won(isFree ? c.gross : c.employerTotal);
    els.employerNote.textContent = isFree ? '4대보험·퇴직금 없음 · 근로자성 리스크' : '급여 + 사업주 보험 + 퇴직금 적립';
    els.resultMeta.textContent = '주 ' + c.weeklyHours + '시간 · 월 ' + c.totalMonthHours + '시간 · ' + c.year + '년 기준';
    els.resultYear.textContent = c.year;

    /* 4대보험 vs 3.3% */
    var cmp = [
      ['근로자 공제', '-' + AP.fmt(c.employeeDeduction), '-' + AP.fmt(c.freelancerTax)],
      ['실수령', AP.fmt(c.netEmployee), AP.fmt(c.netFreelancer)],
      ['사업주 보험', AP.fmt(c.insurance.employer), '0'],
      ['퇴직금 적립', AP.fmt(c.severanceMonthly), '0'],
      ['사장님 총부담', AP.fmt(c.employerTotal), AP.fmt(c.gross - c.freelancerTax)]
    ];
    els.compareBody.innerHTML = cmp.map(function (r) {
      return '<tr><td>' + r[0] + '</td><td>' + r[1] + '원</td><td' + (r[0] === '근로자 공제' || r[0] === '실수령' ? '' : ' class="neg"') + '>' + r[2] + (r[2] === '0' ? '' : '원') + '</td></tr>';
    }).join('');

    /* KPI */
    els.kpiMin.textContent = AP.fmt(c.minWage);
    els.kpiMinSub.textContent = '월 209시간 ' + AP.fmt(c.minMonthly) + '원';
    els.kpiGross.textContent = AP.fmt(c.gross);
    els.kpiNet.textContent = AP.fmt(isFree ? c.netFreelancer : c.netEmployee);
    els.kpiNetSub.textContent = state.employmentType === 'freelancer' ? '3.3% 공제 후 ' + AP.fmt(c.netFreelancer) + '원' : '4대보험 공제 후';
    els.kpiScore.textContent = c.risk.score;
    els.kpiScoreSub.textContent = c.risk.level === 'safe' ? '문제 없음' : c.risk.level === 'watch' ? '확인 필요 ' + c.risk.caught.length + '건' : '위험 ' + c.risk.caught.length + '건';

    /* 히어로 계산서 */
    var hr = [];
    hr.push('<li><span>기본급</span><span>' + AP.fmt(c.basePay) + '</span></li>');
    hr.push('<li><span>주휴수당</span><span>' + AP.fmt(c.weeklyHolidayPay) + '</span></li>');
    var allow = c.extraOT + c.nightPay + c.holidayWorkPay;
    hr.push('<li><span>가산수당</span><span>' + AP.fmt(allow) + '</span></li>');
    hr.push('<li><span>' + (isFree ? '3.3% 공제' : '4대보험') + '</span><span>-' + AP.fmt(deduct) + '</span></li>');
    els.heroRows.innerHTML = hr.join('');
    els.heroNet.textContent = won(net);
    els.heroMeta.textContent = '주 ' + c.weeklyHours + '시간 · ' + (state.size5 ? '5인 이상' : '5인 미만') + ' · ' + c.year + '년';
    var stamp = els.heroStamp;
    stamp.className = 'ps-stamp ' + (c.risk.level === 'safe' ? '' : c.risk.level === 'watch' ? 'warn' : 'bad');
    stamp.textContent = c.risk.level === 'safe' ? '검산 통과' : c.risk.level === 'watch' ? '확인 ' + c.risk.caught.length + '건' : '위험 ' + c.risk.caught.length + '건';
    els.heroRisk.textContent = c.risk.score + '점 · ' + (c.risk.level === 'safe' ? '지금 조건에서 걸리는 항목이 없습니다' : c.risk.level === 'watch' ? '고쳐야 할 항목이 있습니다' : '그대로 두면 체불·과태료 위험이 큽니다');

    /* 리스크 */
    els.riskScore.textContent = c.risk.score;
    els.riskDial.className = 'dial ' + (c.risk.level === 'safe' ? '' : c.risk.level);
    els.riskLevel.textContent = c.risk.level === 'safe' ? '안전' : c.risk.level === 'watch' ? '주의' : '위험';
    els.riskSummary.textContent = c.risk.level === 'safe'
      ? '지금 조건에서 걸리는 항목이 없습니다'
      : c.risk.caught.length + '개 항목이 걸렸습니다 · 위에서부터 고치면 점수가 올라갑니다';

    var caught = c.risk.caught.slice().sort(function (a, b) {
      var rank = { high: 0, mid: 1 };
      return rank[a.level] - rank[b.level];
    });
    var notes = c.risk.items.filter(function (i) { return i.level === 'low'; });
    var noteHtml = notes.map(function (it) {
      return '<article class="risk-card low">'
        + '<div class="rc-top"><span class="rc-level">참고</span><b>' + it.title + '</b></div>'
        + '<p class="rc-find">' + it.finding + '</p>'
        + (it.law ? '<div class="rc-meta"><span class="rc-law">' + it.law + '</span></div>' : '')
        + '</article>';
    }).join('');
    if (!caught.length) {
      els.riskList.innerHTML = '<div class="risk-card ok"><div class="rc-top"><b>걸리는 항목이 없습니다</b></div><p class="rc-find">최저임금·주휴수당·휴게시간·계약서·4대보험·퇴직금·연차를 모두 확인했고 기준을 넘습니다</p></div>' + noteHtml;
    } else {
      els.riskList.innerHTML = caught.map(function (it) {
        return '<article class="risk-card ' + it.level + '">'
          + '<div class="rc-top"><span class="rc-level">' + (it.level === 'high' ? '위험' : '주의') + '</span><b>' + it.title + '</b></div>'
          + '<p class="rc-find">' + it.finding + '</p>'
          + '<div class="rc-meta">'
          + (it.amount > 0 ? '<span class="rc-amount">' + (it.amountNote === '누적' ? '누적 ' : it.amountNote === '연' ? '연 ' : '월 ') + won(it.amount) + '</span>' : '')
          + '<span class="rc-law">' + it.law + '</span></div>'
          + (it.fix ? '<p class="rc-fix">해결 · ' + it.fix + '</p>' : '')
          + (it.penalty ? '<p class="rc-penalty">벌칙 · ' + it.penalty + '</p>' : '')
          + '</article>';
      }).join('') + noteHtml;
    }

    var okOnly = c.risk.items.filter(function (i) { return i.level === 'ok'; });
    els.okCount.textContent = okOnly.length;
    els.okWrap.hidden = okOnly.length === 0;
    els.okList.innerHTML = okOnly.map(function (it) { return '<li>' + it.title + '</li>'; }).join('');

    /* 입력 힌트 */
    els.weeklyHint.textContent = c.weeklyHours + '시간';
    els.monthHint.textContent = '월 ' + c.monthlyHours + '시간 · 주휴 ' + c.monthlyHolidayHours + '시간';
    els.breakHint.textContent = c.requiredBreak + '분';
    els.breakHint.style.color = (state.breakMode === 'none' || c.breakGiven < c.requiredBreak) ? 'var(--red)' : 'var(--blue)';
    els.appliedHint.textContent = AP.fmt(c.hourlyApplied) + '원';
    els.yearHint.textContent = c.year + '년 최저임금 ' + AP.fmt(c.minWage) + '원';
    els.hourlyHint.textContent = '최저임금 ' + AP.fmt(c.minWage) + '원';
    els.sizeHint.textContent = state.size5 ? '연장·야간·휴일 가산수당과 연차 의무가 붙습니다' : '가산수당과 연차 의무는 없지만 최저임금·주휴·퇴직금은 그대로입니다';
    els.empHint.textContent = state.employmentType === 'employee' ? '4대보험·퇴직금·연차가 모두 적용됩니다' : '3.3%로 처리하면 4대보험·퇴직금·연차가 빠집니다';

    var reasons = c.reductionReasons;
    if (state.probation) {
      els.probationNote.hidden = reasons.length === 0;
      els.probationNote.textContent = reasons.length ? '이 조건에서는 감액이 안 됩니다 · ' + reasons.join(' · ') : '감액 요건을 채웠습니다 · 수습 3개월이 지나면 바로 원래 시급으로 돌리세요';
      els.probationNote.style.background = reasons.length ? '' : 'var(--green-soft)';
      els.probationNote.style.color = reasons.length ? '' : 'var(--green)';
      els.probationNote.style.borderColor = reasons.length ? '' : '#c6e6d7';
    }

    els.printDate.textContent = new Date().toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' }) + ' 기준';

    /* 인쇄용 조건 요약 */
    var meta = [
      ['기준 연도', c.year + '년'],
      ['급여', state.payType === 'monthly' ? '월급 ' + AP.fmt(state.monthlyWage) + '원' : '시급 ' + AP.fmt(state.hourlyWage) + '원'],
      ['근무', '주 ' + c.weeklyHours + '시간 · 월 ' + c.totalMonthHours + '시간'],
      ['사업장', state.size5 ? '5인 이상' : '5인 미만'],
      ['수습', state.probation ? state.probationMonths + '개월 · ' + state.reductionPct + '% 감액' : '없음'],
      ['근로계약서', state.contractDoc === 'delivered' ? '작성·교부' : state.contractDoc === 'notDelivered' ? '미교부' : '미작성'],
      ['고용 형태', state.employmentType === 'employee' ? '4대보험' : '3.3% 사업소득'],
      ['근속', state.tenureMonths + '개월']
    ];
    els.printMeta.innerHTML = meta.map(function (m) { return '<div><span>' + m[0] + '</span><b>' + m[1] + '</b></div>'; }).join('');
  }

  function renderAll() {
    var c = AP.compute(state);
    syncSegs();
    renderResult(c);
    /* 표시 전용 필드 */
    $('hourlyBox').hidden = state.payType !== 'hourly';
    $('monthlyBox').hidden = state.payType !== 'monthly';
    $('probationBox').hidden = !state.probation;
    $('breakMinBox').hidden = state.breakMode === 'none';
    $('payHint').textContent = state.payType === 'hourly' ? '시간급으로 계약한 경우' : '월 단위로 정한 경우 · 주휴 포함으로 봅니다';
    return c;
  }

  /* ── 내보내기 ── */
  function download(name, text, type) {
    var blob = new Blob([text], { type: type || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 600);
  }

  function fileStamp() {
    var d = new Date();
    function p(v) { return (v < 10 ? '0' : '') + v; }
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
  }

  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }

  /* ── 이벤트 ── */
  function bind() {
    idList.forEach(function (id) {
      var el = els[id];
      if (!el) return;
      var ev = (el.type === 'checkbox' || el.tagName === 'SELECT') ? 'change' : 'input';
      el.addEventListener(ev, function () {
        readInputs();
        selectedPreset = '';
        document.querySelectorAll('.preset.on').forEach(function (p) { p.classList.remove('on'); });
        renderAll();
      });
    });

    document.querySelector('[data-year]').parentElement.addEventListener('click', function (e) {
      var b = e.target.closest('[data-year]');
      if (!b) return;
      state.year = Number(b.getAttribute('data-year'));
      save(); renderAll();
    });
    document.querySelector('[data-pay]').parentElement.addEventListener('click', function (e) {
      var b = e.target.closest('[data-pay]');
      if (!b) return;
      state.payType = b.getAttribute('data-pay');
      save(); renderAll();
    });
    document.querySelector('[data-size5]').parentElement.addEventListener('click', function (e) {
      var b = e.target.closest('[data-size5]');
      if (!b) return;
      state.size5 = b.getAttribute('data-size5') === 'true';
      save(); renderAll();
    });
    document.querySelector('[data-break]').parentElement.addEventListener('click', function (e) {
      var b = e.target.closest('[data-break]');
      if (!b) return;
      state.breakMode = b.getAttribute('data-break');
      if (state.breakMode === 'none') state.breakMinutes = 0;
      else if (state.breakMinutes === 0) state.breakMinutes = AP.requiredBreak(state.hoursPerDay);
      save(); renderAll();
    });
    document.querySelector('[data-emp]').parentElement.addEventListener('click', function (e) {
      var b = e.target.closest('[data-emp]');
      if (!b) return;
      state.employmentType = b.getAttribute('data-emp');
      save(); renderAll();
    });

    $('btnPrint').addEventListener('click', function () {
      renderAll();
      window.print();
    });
    $('btnJson').addEventListener('click', function () {
      var c = AP.compute(state);
      download('albapay-guard-' + fileStamp() + '.json', AP.toJson(state, c), 'application/json;charset=utf-8');
      toast('JSON 파일을 저장했습니다');
    });
    $('btnCsv').addEventListener('click', function () {
      var c = AP.compute(state);
      download('albapay-guard-' + fileStamp() + '.csv', '\ufeff' + AP.toCsv(state, c), 'text/csv;charset=utf-8');
      toast('CSV 파일을 저장했습니다');
    });
    $('btnReset').addEventListener('click', function () {
      if (!window.confirm('입력한 값을 모두 지우고 기본값으로 돌아갈까요?')) return;
      state = AP.defaultState();
      save();
      selectedPreset = '';
      writeInputs();
      renderAll();
      toast('기본값으로 돌아갔습니다');
    });

    $('goCalc').addEventListener('click', function () {
      document.getElementById('calc').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    $('goPresets').addEventListener('click', function () {
      document.getElementById('presets').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    $('presetRow').addEventListener('click', function (e) {
      var b = e.target.closest('[data-preset]');
      if (!b) return;
      var p = AP.PRESETS.filter(function (x) { return x.id === b.getAttribute('data-preset'); })[0];
      if (!p) return;
      state = Object.assign(AP.defaultState(), p.state);
      selectedPreset = p.id;
      save();
      writeInputs();
      renderAll();
      document.querySelectorAll('.preset').forEach(function (el) {
        el.classList.toggle('on', el.getAttribute('data-preset') === p.id);
      });
      document.getElementById('calc').scrollIntoView({ behavior: 'smooth', block: 'start' });
      toast(p.name + ' 조건으로 계산했습니다');
    });
  }

  function renderPresets() {
    $('presetRow').innerHTML = AP.PRESETS.map(function (p, i) {
      return '<button type="button" class="preset" data-preset="' + p.id + '">'
        + '<span class="p-num">' + (i + 1 < 10 ? '0' : '') + (i + 1) + '</span>'
        + '<b>' + p.name + '</b><span class="p-tag">' + p.tag + '</span><small>' + p.note + '</small></button>';
    }).join('');
  }

  function init() {
    idList.forEach(function (id) { els[id] = $(id); });
    ['payRows', 'chipRow', 'grossTotal', 'deductLine', 'deductLabel', 'netTotal', 'netNote', 'employerTotal', 'employerNote', 'resultMeta', 'resultYear',
      'compareBody', 'kpiMin', 'kpiMinSub', 'kpiGross', 'kpiNet', 'kpiNetSub', 'kpiScore', 'kpiScoreSub',
      'heroRows', 'heroNet', 'heroMeta', 'heroStamp', 'heroRisk', 'riskScore', 'riskDial', 'riskLevel',
      'riskSummary', 'riskList', 'okList', 'okCount', 'okWrap', 'weeklyHint', 'monthHint', 'breakHint',
      'appliedHint', 'yearHint', 'hourlyHint', 'sizeHint', 'empHint', 'probationNote', 'printDate', 'printMeta',
      'hourlyBox', 'monthlyBox', 'probationBox', 'breakMinBox', 'payHint'].forEach(function (id) { els[id] = $(id); });

    renderPresets();
    writeInputs();
    bind();
    renderAll();
    window.__albapayReady = true;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
