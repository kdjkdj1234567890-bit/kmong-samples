/* AMR Fleet Planner — 창고 AMR 필요 대수·처리량·회수기간 산정 엔진
   브라우저와 QuickJS/Node 양쪽에서 동작하는 순수 로직 (서버 전송 없음)
   계산 기준: 사용자가 넣은 창고 조건 + 등속·가감속 운동학 + 대기행렬(스테이션) 용량
   ※ 기본값은 참고치이며 실제 견적은 AMR 업체 사양서·창고 도면으로 다시 계산해야 한다 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AMRG = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';

  /* ── 창고 프리셋 ─────────────────────────────
     값은 흔한 규모의 참고치. 실제 값은 주문 데이터·도면·업체 사양으로 교체 */
  var PRESETS = [
    {
      id: '3pl', label: '소형 3PL', sub: '하루 6,000라인',
      v: {
        linesPerDay: 6000, peakFactor: 1.8, peakHours: 4, linesPerTote: 8,
        travelM: 45, speed: 1.5, accel: 0.5, dockSec: 45, congestion: 1.15, runHours: 16,
        utilTarget: 85, batteryRunH: 8, chargeH: 1.5,
        stations: 6, stationSec: 55,
        amrPrice: 25000000, chargerPrice: 3500000, installCost: 20000000,
        staffCut: 8, wage: 12000, shiftHours: 8, daysPerMonth: 26
      }
    },
    {
      id: 'ecom', label: '이커머스 피크형', sub: '하루 9,000라인',
      v: {
        linesPerDay: 9000, peakFactor: 1.9, peakHours: 5, linesPerTote: 8,
        travelM: 55, speed: 1.8, accel: 0.6, dockSec: 40, congestion: 1.25, runHours: 18,
        utilTarget: 85, batteryRunH: 8, chargeH: 1.2,
        stations: 8, stationSec: 50,
        amrPrice: 28000000, chargerPrice: 3500000, installCost: 25000000,
        staffCut: 12, wage: 12000, shiftHours: 8, daysPerMonth: 26
      }
    },
    {
      id: 'parts', label: '제조 부품 창고', sub: '하루 4,000라인',
      v: {
        linesPerDay: 4000, peakFactor: 1.4, peakHours: 5, linesPerTote: 10,
        travelM: 70, speed: 1.2, accel: 0.4, dockSec: 60, congestion: 1.1, runHours: 20,
        utilTarget: 88, batteryRunH: 9, chargeH: 2,
        stations: 5, stationSec: 70,
        amrPrice: 22000000, chargerPrice: 3200000, installCost: 18000000,
        staffCut: 5, wage: 13000, shiftHours: 8, daysPerMonth: 26
      }
    },
    {
      id: 'cold', label: '콜드체인', sub: '하루 2,000라인',
      v: {
        linesPerDay: 2000, peakFactor: 1.4, peakHours: 5, linesPerTote: 4,
        travelM: 60, speed: 1.0, accel: 0.35, dockSec: 90, congestion: 1.3, runHours: 16,
        utilTarget: 80, batteryRunH: 6, chargeH: 2.5,
        stations: 5, stationSec: 80,
        amrPrice: 32000000, chargerPrice: 4000000, installCost: 30000000,
        staffCut: 6, wage: 14000, shiftHours: 8, daysPerMonth: 26
      }
    }
  ];

  var DEFAULTS = {};
  (function () {
    var base = PRESETS[0].v;
    for (var k in base) if (Object.prototype.hasOwnProperty.call(base, k)) DEFAULTS[k] = base[k];
  })();

  var KEYS = Object.keys(DEFAULTS);

  var LABELS = {
    linesPerDay: '하루 출고 라인 수',
    peakFactor: '피크 계수',
    peakHours: '피크 집중 시간(h)',
    linesPerTote: '토트당 피킹 라인',
    travelM: '편도 평균 이동 거리(m)',
    speed: 'AMR 순항 속도(m/s)',
    accel: '가속도(m/s²)',
    dockSec: '도킹·상하차 시간(s)',
    congestion: '교통 혼잡 계수',
    runHours: '하루 가동 시간(h)',
    utilTarget: '목표 가동률(%)',
    batteryRunH: '배터리 가동 시간(h)',
    chargeH: '충전 시간(h)',
    stations: '픽 스테이션 수',
    stationSec: '스테이션 1토트 처리(s)',
    amrPrice: 'AMR 대당 가격(원)',
    chargerPrice: '충전기 대당 가격(원)',
    installCost: '설치·공사비(원)',
    staffCut: '감축 인원(명)',
    wage: '시급(원)',
    shiftHours: '1인 1일 근무(h)',
    daysPerMonth: '월 근무일'
  };

  var MINIMUMS = {
    linesPerDay: 0, peakFactor: 1, peakHours: 0.1, linesPerTote: 1,
    travelM: 0, speed: 0.1, accel: 0.01, dockSec: 0, congestion: 1, runHours: 0.5,
    utilTarget: 30, batteryRunH: 0.5, chargeH: 0.1,
    stations: 1, stationSec: 1,
    amrPrice: 0, chargerPrice: 0, installCost: 0,
    staffCut: 0, wage: 0, shiftHours: 0, daysPerMonth: 0
  };

  function num(v, fallback) {
    if (typeof v === 'number' && isFinite(v)) return v;
    var s = String(v == null ? '' : v).replace(/[,\s원명%m]/g, '');
    s = s.replace(/[^0-9.\-]/g, '');
    var n = parseFloat(s);
    return isFinite(n) ? n : fallback;
  }

  function fmt(n, d) {
    if (n == null || !isFinite(n)) return '—';
    var dd = d == null ? 0 : d;
    var s;
    try {
      s = Number(n).toLocaleString('ko-KR', { minimumFractionDigits: dd, maximumFractionDigits: dd });
    } catch (e) {
      s = Number(n).toFixed(dd);
    }
    return s;
  }

  function manwon(won) {
    return won / 10000;
  }

  /* 한 구간 이동 시간(초): 등속 구간 + 가감속 삼각/사다리꼴 */
  function legTime(d, v, a) {
    if (!(d > 0)) return 0;
    if (!(v > 0)) return Infinity;
    if (!(a > 0)) return d / v;
    var dAccel = (v * v) / (2 * a);
    if (d >= 2 * dAccel) return (2 * v) / a + (d - 2 * dAccel) / v;
    return 2 * Math.sqrt(d / a);
  }

  function normalize(input) {
    var src = input || {};
    var out = {};
    var errors = [];
    var notes = [];
    KEYS.forEach(function (k) {
      var raw = src[k];
      var def = DEFAULTS[k];
      var n = num(raw, def);
      if (MINIMUMS[k] != null && n < MINIMUMS[k]) {
        notes.push(LABELS[k] + ' 값이 너무 작아 최소값 ' + MINIMUMS[k] + '으로 맞췄습니다');
        n = MINIMUMS[k];
      }
      out[k] = n;
    });
    if (out.peakHours > out.runHours) {
      errors.push('피크 집중 시간(' + fmt(out.peakHours, 1) + 'h)이 하루 가동 시간(' + fmt(out.runHours, 1) + 'h)보다 큽니다');
    }
    if (out.utilTarget > 100) {
      notes.push('목표 가동률은 100%를 넘을 수 없어 100으로 맞췄습니다');
      out.utilTarget = 100;
    }
    return { v: out, errors: errors, notes: notes };
  }

  function core(v) {
    var leg = legTime(v.travelM, v.speed, v.accel);
    var cycle = (2 * leg + v.dockSec) * v.congestion;          // 임무 1건 주기(초)
    var tasksPerHourPerAmr = 3600 / cycle;                     // 대당 시간당 임무
    var linesPerHourPerAmr = tasksPerHourPerAmr * v.linesPerTote;

    var peakLinesPerHour = (v.linesPerDay * v.peakFactor) / v.peakHours;
    var requiredTasks = peakLinesPerHour / v.linesPerTote;     // 피크 시간당 필요 임무
    var util = v.utilTarget / 100;

    var fleetPeak = Math.ceil(requiredTasks / (tasksPerHourPerAmr * util));
    var fleetDaily = Math.ceil(v.linesPerDay / (v.runHours * tasksPerHourPerAmr * v.linesPerTote * util));
    var fleet = Math.max(fleetPeak, fleetDaily);

    var capacityLinesPeak = fleet * tasksPerHourPerAmr * v.linesPerTote;
    var capacityLinesDay = fleet * v.runHours * tasksPerHourPerAmr * v.linesPerTote;
    var utilization = requiredTasks / (fleet * tasksPerHourPerAmr) * 100;

    var stationCapTotes = (v.stations * 3600) / v.stationSec;
    var stationCapLines = stationCapTotes * v.linesPerTote;
    var stationMargin = requiredTasks > 0 ? ((stationCapTotes - requiredTasks) / requiredTasks) * 100 : 0;

    var chargers = Math.ceil(fleet * v.chargeH / (v.batteryRunH + v.chargeH));
    var chargeRatio = fleet * v.chargeH / (v.batteryRunH + v.chargeH);

    var capex = fleet * v.amrPrice + chargers * v.chargerPrice + v.installCost;
    var monthlySaving = v.staffCut * v.wage * v.shiftHours * v.daysPerMonth;
    var payback = monthlySaving > 0 ? capex / monthlySaving : Infinity;

    var tasksPerDay = v.linesPerDay / v.linesPerTote;
    var amrTasksPerDay = (v.runHours * 3600) / cycle;

    return {
      legSec: leg, cycleSec: cycle,
      tasksPerHourPerAmr: tasksPerHourPerAmr, linesPerHourPerAmr: linesPerHourPerAmr,
      peakLinesPerHour: peakLinesPerHour, requiredTasks: requiredTasks,
      fleetPeak: fleetPeak, fleetDaily: fleetDaily, fleet: fleet,
      capacityLinesPeak: capacityLinesPeak, capacityLinesDay: capacityLinesDay,
      utilization: utilization,
      stationCapTotes: stationCapTotes, stationCapLines: stationCapLines, stationMargin: stationMargin,
      chargers: chargers, chargeRatio: chargeRatio,
      capex: capex, monthlySaving: monthlySaving, payback: payback,
      tasksPerDay: tasksPerDay, amrTasksPerDay: amrTasksPerDay,
      peakMargin: peakLinesPerHour > 0 ? (capacityLinesPeak - peakLinesPerHour) / peakLinesPerHour * 100 : 100
    };
  }

  function judge(v, r) {
    var issues = [];
    var level = 'pass';

    function add(lv, title, detail) {
      issues.push({ level: lv, title: title, detail: detail });
      if (lv === 'fail') level = 'fail';
      else if (lv === 'warn' && level === 'pass') level = 'warn';
    }

    if (r.stationCapTotes < r.requiredTasks) {
      add('fail', '스테이션 처리능력 부족',
        '피크에 시간당 ' + fmt(r.requiredTasks, 1) + '토트가 필요한데 스테이션 ' + fmt(v.stations, 0) +
        '대는 시간당 ' + fmt(r.stationCapTotes, 1) + '토트까지만 처리합니다. 로봇을 늘려도 스테이션 앞에서 막힙니다');
    } else if (r.stationMargin < 10) {
      add('warn', '스테이션 여유 10% 미만',
        '피크 기준 여유가 ' + fmt(r.stationMargin, 1) + '%뿐입니다. 피킹 지연 한 번에 줄이 밀립니다');
    }

    if (r.utilization > 88) {
      add('warn', '로봇 가동률 과다',
        '피크 가동률이 ' + fmt(r.utilization, 1) + '%입니다. 충전 대기·고장·통로 정체를 넣을 여유가 없어 1대 이상 여유가 필요합니다');
    }

    if (r.peakMargin < 5) {
      add('warn', '피크 처리 여유 5% 미만',
        '피크 시간 처리 여유가 ' + fmt(r.peakMargin, 1) + '%입니다. 주문이 조금만 몰려도 출고가 밀립니다');
    }

    if (v.congestion > 1.3) {
      add('warn', '혼잡 계수 높음',
        '교통 혼잡 계수 ' + fmt(v.congestion, 2) + '는 통로 폭이나 대기 구역이 부족하다는 뜻입니다. 대수를 늘리기 전에 배치를 먼저 보십시오');
    }

    if (isFinite(r.payback) && r.payback > 36) {
      add('warn', '회수 기간 36개월 초과',
        '이 조건에서는 투자 회수가 ' + fmt(r.payback, 1) + '개월 걸립니다. 감축 인원이나 운용 시간을 다시 확인하십시오');
    }
    if (!isFinite(r.payback) || v.staffCut <= 0) {
      add('info', '인건비 절감 미반영',
        '감축 인원이 0이면 회수 기간이 계산되지 않습니다. 정성 효과(오피킹 감소·야간 무인)만 남습니다');
    }
    if (v.linesPerDay <= 0) {
      add('info', '수요 0으로 계산', '하루 출고 라인이 0이면 필요 대수도 0입니다. 주문 데이터를 넣어야 판정이 됩니다');
    }
    if (r.fleetDaily > r.fleetPeak) {
      add('info', '하루 물량이 대수를 결정',
        '피크가 아니라 하루 누적 물량 때문에 대수가 정해졌습니다. 가동 시간을 늘리면 대수를 줄일 수 있습니다');
    }
    if (!issues.length) {
      add('pass', '계산 조건에서 여유 확보',
        '피크 처리 여유 ' + fmt(r.peakMargin, 1) + '%, 스테이션 여유 ' + fmt(r.stationMargin, 1) +
        '%, 가동률 ' + fmt(r.utilization, 1) + '%로 계산됐습니다');
    }
    return { level: level, issues: issues };
  }

  var LEVEL_TEXT = { pass: '적합', warn: '주의', fail: '부족' };

  function sensitivity(v) {
    var factors = [0.7, 1, 1.3, 1.6];
    var rows = [];
    factors.forEach(function (f) {
      var vv = {};
      for (var k in v) if (Object.prototype.hasOwnProperty.call(v, k)) vv[k] = v[k];
      vv.travelM = Math.round(v.travelM * f);
      var r = core(vv);
      rows.push({ factor: f, travelM: vv.travelM, fleet: r.fleet, capex: r.capex, payback: r.payback });
    });
    return rows;
  }

  function compute(input) {
    var n = normalize(input);
    if (n.errors.length) return { ok: false, errors: n.errors, notes: n.notes };
    var r = core(n.v);
    var j = judge(n.v, r);
    return {
      ok: true,
      version: VERSION,
      input: n.v,
      notes: n.notes,
      values: r,
      level: j.level,
      levelText: LEVEL_TEXT[j.level],
      issues: j.issues,
      sensitivity: sensitivity(n.v)
    };
  }

  function preset(id) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) return PRESETS[i];
    return PRESETS[0];
  }

  function summary(res) {
    if (!res || !res.ok) return '';
    var v = res.input, r = res.values, L = [];
    L.push('[AMR Fleet Planner] 창고 AMR 대수 산정');
    L.push('판정: ' + res.levelText);
    L.push('필요 AMR: ' + fmt(r.fleet, 0) + '대 (피크 기준 ' + fmt(r.fleetPeak, 0) + '대 · 하루 물량 기준 ' + fmt(r.fleetDaily, 0) + '대)');
    L.push('충전기: ' + fmt(r.chargers, 0) + '대');
    L.push('임무 주기: ' + fmt(r.cycleSec, 1) + '초 (이동 ' + fmt(2 * r.legSec, 1) + '초 + 도킹 ' + fmt(v.dockSec, 0) + '초, 혼잡 ' + fmt(v.congestion, 2) + '배)');
    L.push('대당 처리: 시간당 ' + fmt(r.linesPerHourPerAmr, 1) + '라인 · 하루 ' + fmt(r.amrTasksPerDay, 0) + '임무');
    L.push('피크 수요: 시간당 ' + fmt(r.peakLinesPerHour, 0) + '라인 → ' + fmt(r.requiredTasks, 1) + '토트');
    L.push('처리 여유: 피크 ' + fmt(r.peakMargin, 1) + '% · 스테이션 ' + fmt(r.stationMargin, 1) + '%');
    L.push('투자: ' + fmt(manwon(r.capex), 0) + '만 원 (AMR ' + fmt(v.fleet, 0) + '대 + 충전기 ' + fmt(r.chargers, 0) + '대 + 공사)');
    L.push('월 절감: ' + fmt(r.monthlySaving, 0) + '원 · 회수 ' + (isFinite(r.payback) ? fmt(r.payback, 1) + '개월' : '계산 불가'));
    L.push('계산 보조 결과이며 실제 견적은 업체 사양서와 도면으로 다시 확인해야 합니다');
    return L.join('\n');
  }

  return {
    VERSION: VERSION,
    PRESETS: PRESETS,
    DEFAULTS: DEFAULTS,
    KEYS: KEYS,
    LABELS: LABELS,
    num: num,
    fmt: fmt,
    manwon: manwon,
    legTime: legTime,
    compute: compute,
    preset: preset,
    summary: summary,
    core: core,
    LEVEL_TEXT: LEVEL_TEXT
  };
});
