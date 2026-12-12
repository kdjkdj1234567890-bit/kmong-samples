/* CleanClass Validator — 클린룸 등급·회복시간·차압 검증 엔진
   브라우저와 QuickJS/Node 양쪽에서 동작하는 순수 로직 (서버 전송 없음)
   판정 기준: ISO 14644-1:2015 Table 1 입자 한도, 95% 상한 신뢰한계(UCL),
              완전혼합 가정 회복시간, GMP Annex 1 차압 구배
   ※ ACH 권장 하한은 업계 설계 관행 참고치이며 규격 값이 아니다 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CLEANCLASS = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';

  /* ISO 14644-1:2015 Table 1 — 최대 허용 입자 농도 (개/m³)
     열: ≥0.1 · ≥0.2 · ≥0.3 · ≥0.5 · ≥1.0 · ≥5.0 µm, null = 규격에 한도 없음 */
  var SIZES = [0.1, 0.2, 0.3, 0.5, 1.0, 5.0];
  var LIMITS = {
    1: [10, 2, null, null, null, null],
    2: [100, 24, 10, 4, null, null],
    3: [1000, 237, 102, 35, 8, null],
    4: [10000, 2370, 1020, 352, 83, null],
    5: [100000, 23700, 10200, 3520, 832, 29],
    6: [1000000, 237000, 102000, 35200, 8320, 293],
    7: [null, null, null, 352000, 83200, 2930],
    8: [null, null, null, 3520000, 832000, 29300],
    9: [null, null, null, 35200000, 8320000, 293000]
  };

  /* 설계 참고 하한 ACH (업계 관행, ISO·GMP 규격값 아님) */
  var ACH_REF = { 1: 600, 2: 550, 3: 500, 4: 400, 5: 240, 6: 90, 7: 30, 8: 15, 9: 5 };

  /* 95% UCL t 계수 (자유도 1~9). 10개 이상은 정규분포 1.645 */
  var T95 = [null, 12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262];

  var PRESETS = [
    {
      id: 'aseptic', label: '무균 충전실', sub: 'ISO 5 · 24㎡',
      v: {
        w: 6, d: 4, h: 3, ffuCount: 15, ffuFlow: 1200, targetIso: 5, targetAch: 240,
        recoveryRatio: 100, dpRoom: 15, dpAdjacent: 0,
        c05: '2100,1800,2600,1450,3200,1980', c5: '12,18,9,21,15,8'
      }
    },
    {
      id: 'photo', label: '반도체 포토', sub: 'ISO 3 · 240㎡',
      v: {
        w: 20, d: 12, h: 3.2, ffuCount: 167, ffuFlow: 2333, targetIso: 3, targetAch: 500,
        recoveryRatio: 100, dpRoom: 20, dpAdjacent: 5,
        c05: '8,12,15,9,11,14,7,10,13,9,6,12,16,10,8,11',
        c5: '0,0,1,0,2,0,1,0,0,1,0,0,0,1,0,0'
      }
    },
    {
      id: 'battery', label: '2차전지 조립', sub: 'ISO 7 · 216㎡',
      v: {
        w: 18, d: 12, h: 4, ffuCount: 16, ffuFlow: 2000, targetIso: 7, targetAch: 30,
        recoveryRatio: 100, dpRoom: 12, dpAdjacent: 0,
        c05: '185000,210000,168000,240000,196000,175000',
        c5: '1650,2100,1480,2350,1790,1560'
      }
    },
    {
      id: 'or', label: '병원 수술실', sub: 'ISO 7 · 42㎡',
      v: {
        w: 7, d: 6, h: 3, ffuCount: 12, ffuFlow: 2000, targetIso: 7, targetAch: 30,
        recoveryRatio: 100, dpRoom: 15, dpAdjacent: 5,
        c05: '62000,78000,54000,91000,68000,73000,58000',
        c5: '420,560,380,610,490,520,455'
      }
    },
    {
      id: 'food', label: '식품 충전실', sub: 'ISO 8 · 120㎡',
      v: {
        w: 12, d: 10, h: 3.5, ffuCount: 8, ffuFlow: 2000, targetIso: 8, targetAch: 15,
        recoveryRatio: 100, dpRoom: 10, dpAdjacent: 0,
        c05: '1420000,1680000,1250000,1910000,1530000,1380000,1750000,1620000,1480000,1810000,1330000',
        c5: '11800,14200,10500,16100,12900,11400,14700,13600,12200,15200,11000'
      }
    }
  ];

  var DEFAULTS = {};
  (function () {
    var base = PRESETS[0].v;
    for (var k in base) if (Object.prototype.hasOwnProperty.call(base, k)) DEFAULTS[k] = base[k];
  })();

  var NUM_KEYS = ['w', 'd', 'h', 'ffuCount', 'ffuFlow', 'targetIso', 'targetAch', 'recoveryRatio', 'dpRoom', 'dpAdjacent'];
  var TEXT_KEYS = ['c05', 'c5'];
  var KEYS = NUM_KEYS.concat(TEXT_KEYS);

  var LABELS = {
    w: '실내 가로(m)', d: '실내 세로(m)', h: '천장 높이(m)',
    ffuCount: 'FFU·HEPA 개수', ffuFlow: '개당 풍량(m³/h)',
    targetIso: '목표 ISO 등급', targetAch: '목표 환기 회수(ACH)',
    recoveryRatio: '회복 농도비(배)', dpRoom: '청정실 차압(Pa)', dpAdjacent: '인접 구역 차압(Pa)',
    c05: '0.5µm 측정값', c5: '5.0µm 측정값'
  };

  var MINIMUMS = {
    w: 0.1, d: 0.1, h: 0.1, ffuCount: 0, ffuFlow: 0, targetIso: 1, targetAch: 0,
    recoveryRatio: 1.1, dpRoom: -100, dpAdjacent: -100
  };

  function num(v, fallback) {
    if (typeof v === 'number' && isFinite(v)) return v;
    var s = String(v == null ? '' : v).replace(/[,\s]/g, '');
    s = s.replace(/[^0-9.\-]/g, '');
    var n = parseFloat(s);
    return isFinite(n) ? n : fallback;
  }

  function fmt(n, d) {
    if (n == null || !isFinite(n)) return '—';
    var dd = d == null ? 0 : d;
    var neg = n < 0;
    var abs = Math.abs(n);
    var fixed = abs.toFixed(dd);
    var parts = fixed.split('.');
    var int = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + int + (parts[1] ? '.' + parts[1] : '');
  }

  /* "1200, 3400 5600" → [1200,3400,5600]
     쉼표·공백·줄바꿈은 모두 구분자다 (천 단위 쉼표는 쓰지 않는다고 안내한다) */
  function parseCounts(v) {
    if (v == null) return [];
    if (Object.prototype.toString.call(v) === '[object Array]') {
      return v.map(function (x) { return num(x, NaN); }).filter(function (x) { return isFinite(x) && x >= 0; });
    }
    var s = String(v);
    var parts = s.split(/[^0-9.]+/);
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      if (parts[i] === '' || parts[i] === '.') continue;
      var n = parseFloat(parts[i]);
      if (isFinite(n) && n >= 0) out.push(n);
    }
    return out;
  }

  function limitAt(iso, size) {
    var row = LIMITS[iso];
    if (!row) return null;
    for (var i = 0; i < SIZES.length; i++) if (SIZES[i] === size) return row[i];
    return null;
  }

  function stats(values) {
    var arr = values || [];
    var n = arr.length;
    if (!n) return { n: 0, mean: null, sd: null, ucl: null };
    var sum = 0, i;
    for (i = 0; i < n; i++) sum += arr[i];
    var mean = sum / n;
    if (n === 1) return { n: 1, mean: mean, sd: 0, ucl: mean };
    var ss = 0;
    for (i = 0; i < n; i++) ss += (arr[i] - mean) * (arr[i] - mean);
    var sd = Math.sqrt(ss / (n - 1));
    var k = n >= 10 ? 1.645 : T95[n - 1];
    var ucl = mean + k * sd / Math.sqrt(n);
    return { n: n, mean: mean, sd: sd, ucl: ucl, k: k };
  }

  /* 한 측정 크기만 보고 만족하는 등급 (한도가 정의되지 않은 등급은 건너뛴다) */
  function classFor(values, size) {
    var s = stats(values);
    if (!s.n) return null;
    for (var iso = 1; iso <= 9; iso++) {
      var lim = limitAt(iso, size);
      if (lim == null) continue;
      if (s.ucl <= lim) return iso;
    }
    return 10;
  }

  /* 여러 크기를 함께 만족하는 가장 엄격한 등급 — 모든 크기가 통과해야 한다 */
  function classFromStats(s05, s5) {
    if (!s05.n && !s5.n) return null;
    for (var iso = 1; iso <= 9; iso++) {
      var pass = true, any = false;
      if (s05.n) {
        var l05 = limitAt(iso, 0.5);
        if (l05 != null) { any = true; if (s05.ucl > l05) pass = false; }
      }
      if (s5.n) {
        var l5 = limitAt(iso, 5.0);
        if (l5 != null) { any = true; if (s5.ucl > l5) pass = false; }
      }
      if (any && pass) return iso;
    }
    return 10;
  }

  function sampleLocations(area) {
    if (!(area > 0)) return 0;
    return Math.max(2, Math.ceil(Math.sqrt(area)));
  }

  function needAch(iso) {
    return ACH_REF[iso] != null ? ACH_REF[iso] : 15;
  }

  function normalize(input) {
    var src = input || {};
    var out = {}, notes = [], errors = [];
    var raw = {};
    NUM_KEYS.forEach(function (k) { raw[k] = num(src[k], DEFAULTS[k]); });
    NUM_KEYS.forEach(function (k) {
      var n = num(src[k], DEFAULTS[k]);
      if (MINIMUMS[k] != null && n < MINIMUMS[k]) {
        notes.push(LABELS[k] + ' 값이 너무 작아 최소값 ' + MINIMUMS[k] + '으로 맞췄습니다');
        n = MINIMUMS[k];
      }
      out[k] = n;
    });
    out.targetIso = Math.round(out.targetIso);
    if (out.targetIso < 1) out.targetIso = 1;
    if (out.targetIso > 9) out.targetIso = 9;
    out.ffuCount = Math.max(0, Math.round(out.ffuCount));
    TEXT_KEYS.forEach(function (k) { out[k] = src[k] == null ? DEFAULTS[k] : src[k]; });

    if (!(raw.w > 0) || !(raw.d > 0) || !(raw.h > 0)) errors.push('실내 가로·세로·높이는 0보다 커야 합니다');
    if (out.ffuCount > 0 && !(out.ffuFlow > 0)) errors.push('FFU 개수가 있으면 개당 풍량을 넣어야 합니다');
    if (out.dpRoom < out.dpAdjacent) notes.push('청정실 차압이 인접 구역보다 낮습니다 — 역류 상태로 계산합니다');
    return { v: out, errors: errors, notes: notes };
  }

  function core(v) {
    var area = v.w * v.d;
    var volume = area * v.h;
    var totalFlow = v.ffuCount * v.ffuFlow;
    var ach = volume > 0 ? totalFlow / volume : 0;

    var recRatio = v.recoveryRatio > 1 ? v.recoveryRatio : 100;
    var recMin = ach > 0 ? 60 * Math.log(recRatio) / ach : Infinity;
    var rec10 = ach > 0 ? 60 * Math.log(10) / ach : Infinity;

    var p05 = parseCounts(v.c05);
    var p5 = parseCounts(v.c5);
    var s05 = stats(p05);
    var s5 = stats(p5);

    var lim05 = limitAt(v.targetIso, 0.5);
    var lim5 = limitAt(v.targetIso, 5.0);

    var c05 = classFor(p05, 0.5);
    var c5 = classFor(p5, 5.0);
    var achieved = classFromStats(s05, s5);

    var locations = sampleLocations(area);
    var needFlow = v.targetAch * volume;
    var extraFlow = Math.max(0, needFlow - totalFlow);
    var extraFfu = v.ffuFlow > 0 ? Math.ceil(extraFlow / v.ffuFlow) : 0;
    var dp = v.dpRoom - v.dpAdjacent;
    var ffuCover = v.ffuCount > 0 ? area / v.ffuCount : 0;

    return {
      area: area, volume: volume, totalFlow: totalFlow, ach: ach,
      recMin: recMin, rec10: rec10, recRatio: recRatio,
      p05: p05, p5: p5, s05: s05, s5: s5,
      lim05: lim05, lim5: lim5, class05: c05, class5: c5, achieved: achieved,
      locations: locations, dp: dp, ffuCover: ffuCover,
      needFlow: needFlow, extraFlow: extraFlow, extraFfu: extraFfu,
      needAch: needAch(v.targetIso)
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

    /* 입자 */
    if (!r.s05.n && !r.s5.n) {
      add('info', '입자 측정값 없음', '등급 판정은 측정값이 있어야 합니다. 없는 동안은 환기·차압만 봅니다');
    } else {
      [['0.5µm', r.lim05, r.s05, r.p05], ['5.0µm', r.lim5, r.s5, r.p5]].forEach(function (row) {
        var name = row[0], lim = row[1], st = row[2], vals = row[3];
        if (lim == null || !st.n) return;
        if (st.ucl > lim) {
          add('fail', name + ' 입자 한도 초과',
            '평균 ' + fmt(st.mean, 0) + ' · 95% UCL ' + fmt(st.ucl, 0) + '개/m³가 목표 ISO ' + v.targetIso +
            ' 한도 ' + fmt(lim, 0) + '개/m³를 넘습니다. ' + (st.ucl / lim).toFixed(2) + '배');
        } else if (st.ucl > lim * 0.9) {
          add('warn', name + ' 한도 여유 10% 미만',
            '95% UCL ' + fmt(st.ucl, 0) + '개/m³로 한도 ' + fmt(lim, 0) + '의 ' + fmt(st.ucl / lim * 100, 0) + '%입니다');
        }
        var over = vals.filter(function (x) { return x > lim; });
        if (over.length) {
          add('fail', name + ' 개별 위치 초과',
            '측정 ' + vals.length + '곳 중 ' + over.length + '곳이 한도를 넘습니다 (최대 ' + fmt(Math.max.apply(null, over), 0) + '개/m³). UCL과 별개로 위치별 초과는 부적합입니다');
        }
      });
    }

    /* 환기 */
    if (r.ach < r.needAch) {
      add(r.ach < r.needAch * 0.6 ? 'fail' : 'warn', '환기 회수 부족',
        'ACH ' + fmt(r.ach, 1) + '회/h로 ISO ' + v.targetIso + ' 참고 하한 ' + fmt(r.needAch, 0) +
        '회/h보다 낮습니다. 목표 ' + fmt(v.targetAch, 0) + '회/h에는 ' + fmt(r.extraFlow, 0) + 'm³/h, FFU ' + fmt(r.extraFfu, 0) + '대가 더 필요합니다');
    }

    /* 회복시간 */
    var recLimit = v.targetIso <= 6 ? 15 : 30;
    if (isFinite(r.recMin) && r.recMin > recLimit) {
      add('warn', '회복시간 ' + fmt(recLimit, 0) + '분 초과',
        'ACH ' + fmt(r.ach, 1) + '에서 ' + fmt(r.recRatio, 0) + ':1 회복에 ' + fmt(r.recMin, 1) + '분 걸립니다');
    }

    /* 차압 */
    if (r.dp < 10) {
      add('fail', '차압 구배 부족',
        '청정실과 인접 구역 차이가 ' + fmt(r.dp, 1) + 'Pa입니다. GMP Annex 1은 다른 등급 구역 사이 10~15Pa 이상을 요구합니다' +
        (r.dp < 0 ? ' — 지금은 공기가 청정실 쪽으로 역류합니다' : ''));
    } else if (v.targetIso <= 5 && r.dp < 15) {
      add('warn', '고등급 차압 15Pa 미만',
        'ISO ' + v.targetIso + ' 구역은 15Pa 이상을 권고합니다. 현재 ' + fmt(r.dp, 1) + 'Pa');
    }

    /* 측정 위치 */
    if ((r.s05.n || r.s5.n) && Math.max(r.s05.n, r.s5.n) < r.locations) {
      add('warn', '측정 위치 부족',
        '면적 ' + fmt(r.area, 0) + '㎡에서는 최소 ' + r.locations + '곳(√면적)을 재야 합니다. 입력된 곳은 ' +
        Math.max(r.s05.n, r.s5.n) + '곳입니다');
    }

    if (!issues.length) {
      add('pass', '목표 등급 충족',
        'ACH ' + fmt(r.ach, 1) + '회/h · 95% UCL ' + (r.s05.n ? fmt(r.s05.ucl, 0) + '개/m³(0.5µm)' : '—') +
        ' · 차압 ' + fmt(r.dp, 0) + 'Pa로 목표 ISO ' + v.targetIso + '를 만족합니다');
    }
    return { level: level, issues: issues };
  }

  var LEVEL_TEXT = { pass: '적합', warn: '주의', fail: '부적합' };

  function sensitivity(v) {
    var factors = [0.7, 1, 1.3, 1.6];
    return factors.map(function (f) {
      var vv = {};
      for (var k in v) if (Object.prototype.hasOwnProperty.call(v, k)) vv[k] = v[k];
      vv.ffuCount = Math.max(0, Math.round(v.ffuCount * f));
      var r = core(vv);
      return { factor: f, ffuCount: vv.ffuCount, ach: r.ach, recMin: r.recMin, totalFlow: r.totalFlow };
    });
  }

  function compute(input) {
    var n = normalize(input);
    if (n.errors.length) return { ok: false, errors: n.errors, notes: n.notes };
    var r = core(n.v);
    var j = judge(n.v, r);
    return {
      ok: true, version: VERSION, input: n.v, notes: n.notes,
      values: r, level: j.level, levelText: LEVEL_TEXT[j.level], issues: j.issues,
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
    L.push('[CleanClass Validator] 클린룸 등급 검증');
    L.push('판정: ' + res.levelText + ' (목표 ISO ' + v.targetIso + ')');
    L.push('실: ' + fmt(v.w, 1) + ' × ' + fmt(v.d, 1) + ' × ' + fmt(v.h, 2) + ' m = ' + fmt(r.volume, 1) + ' m³ (바닥 ' + fmt(r.area, 1) + ' m²)');
    L.push('급기: FFU·HEPA ' + fmt(v.ffuCount, 0) + '대 × ' + fmt(v.ffuFlow, 0) + ' m³/h = ' + fmt(r.totalFlow, 0) + ' m³/h');
    L.push('환기: ' + fmt(r.ach, 1) + ' ACH (참고 하한 ' + fmt(r.needAch, 0) + ' · 목표 ' + fmt(v.targetAch, 0) + ')');
    L.push('회복시간: ' + fmt(r.recRatio, 0) + ':1 ' + fmt(r.recMin, 1) + '분 · 10:1 ' + fmt(r.rec10, 1) + '분');
    if (r.s05.n) L.push('0.5µm: 평균 ' + fmt(r.s05.mean, 0) + ' · 95% UCL ' + fmt(r.s05.ucl, 0) + ' (한도 ' + (r.lim05 == null ? '없음' : fmt(r.lim05, 0)) + ')');
    if (r.s5.n) L.push('5.0µm: 평균 ' + fmt(r.s5.mean, 0) + ' · 95% UCL ' + fmt(r.s5.ucl, 0) + ' (한도 ' + (r.lim5 == null ? '없음' : fmt(r.lim5, 0)) + ')');
    L.push('측정값 달성 등급: ' + (r.achieved == null ? '판정 불가' : r.achieved > 9 ? 'ISO 9 초과' : 'ISO ' + r.achieved));
    L.push('차압: ' + fmt(r.dp, 1) + ' Pa (청정실 ' + fmt(v.dpRoom, 1) + ' · 인접 ' + fmt(v.dpAdjacent, 1) + ')');
    L.push('측정 위치: ' + Math.max(r.s05.n, r.s5.n) + '곳 / 최소 ' + r.locations + '곳');
    if (r.extraFlow > 0) L.push('목표 ACH까지: ' + fmt(r.extraFlow, 0) + ' m³/h · FFU ' + fmt(r.extraFfu, 0) + '대 추가');
    L.push('ISO 14644-1:2015 Table 1 기준 계산이며, 최종 판정은 공인 측정기관 성적서로 확인해야 합니다');
    return L.join('\n');
  }

  return {
    VERSION: VERSION, SIZES: SIZES, LIMITS: LIMITS, ACH_REF: ACH_REF,
    PRESETS: PRESETS, DEFAULTS: DEFAULTS, KEYS: KEYS, NUM_KEYS: NUM_KEYS, TEXT_KEYS: TEXT_KEYS,
    LABELS: LABELS, num: num, fmt: fmt, parseCounts: parseCounts,
    limitAt: limitAt, stats: stats, classFor: classFor, classFromStats: classFromStats,
    sampleLocations: sampleLocations,
    needAch: needAch, compute: compute, core: core, preset: preset, summary: summary,
    LEVEL_TEXT: LEVEL_TEXT
  };
});
