/* CCP Lethal Guard — 식품 열처리·냉각 CCP 검증 엔진
   브라우저와 Node 양쪽에서 동작하는 순수 로직 (서버 전송 없음)
   계산 기준: 사용자가 입력한 한계기준 + 참조 살균도(F0·P값) 적분
   ※ 모든 기본값은 참고치이며 업체 HACCP 계획서의 한계기준을 따로 넣어야 한다 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CCPG = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';

  /* ── 공정 프리셋 ─────────────────────────────
     기본값은 일반적으로 쓰이는 참고치. 실제 한계기준은 업체 HACCP 계획서 기준 */
  var PRESETS = [
    {
      id: 'cook75', label: '가열살균', sub: '중심 75℃ · 1분',
      heat: true,
      criteria: { targetTemp: 75, holdMin: 1, refTemp: 121.1, z: 10, minF0: 0, maxZoneMin: 240, cool1Limit: 120, cool2Limit: 240 }
    },
    {
      id: 'ltlt', label: '저온살균 LTLT', sub: '63℃ · 30분',
      heat: true,
      criteria: { targetTemp: 63, holdMin: 30, refTemp: 121.1, z: 10, minF0: 0, maxZoneMin: 240, cool1Limit: 120, cool2Limit: 240 }
    },
    {
      id: 'htst', label: '고온단시간 HTST', sub: '72℃ · 15초',
      heat: true,
      criteria: { targetTemp: 72, holdMin: 0.25, refTemp: 121.1, z: 10, minF0: 0, maxZoneMin: 240, cool1Limit: 120, cool2Limit: 240 }
    },
    {
      id: 'retort', label: '레토르트 F0', sub: '121.1℃ · F0 3분',
      heat: true,
      criteria: { targetTemp: 121.1, holdMin: 0, refTemp: 121.1, z: 10, minF0: 3, maxZoneMin: 240, cool1Limit: 120, cool2Limit: 240 }
    },
    {
      id: 'cool', label: '냉각만 검증', sub: '2단 냉각 시간',
      heat: false,
      criteria: { targetTemp: 0, holdMin: 0, refTemp: 121.1, z: 10, minF0: 0, maxZoneMin: 240, cool1Limit: 120, cool2Limit: 240 }
    }
  ];

  var DEFAULTS = {
    targetTemp: 75, holdMin: 1, refTemp: 121.1, z: 10, minF0: 0,
    maxZoneMin: 240, cool1Limit: 120, cool2Limit: 240,
    cool1From: 57, cool1To: 21, cool2To: 5,
    zoneLow: 5, zoneHigh: 57, maxGapMin: 15
  };

  function num(v, fallback) {
    var n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : fallback;
  }

  function fmt(n, d) {
    if (!isFinite(n)) return '—';
    var dd = d == null ? 0 : d;
    var s;
    try {
      s = Number(n).toLocaleString('ko-KR', { minimumFractionDigits: dd, maximumFractionDigits: dd });
    } catch (e) {
      s = Number(n).toFixed(dd);
    }
    if (!s) s = Number(n).toFixed(dd);
    // Intl이 없는 엔진(QuickJS 등)에서도 세 자리 구분 유지
    if (s.indexOf(',') === -1 && Math.abs(n) >= 1000) {
      var parts = Number(n).toFixed(dd).split('.');
      parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      s = parts.join('.');
    }
    return s;
  }

  function fmtDur(min) {
    if (!isFinite(min)) return '—';
    if (min < 1) return Math.round(min * 60) + '초';
    var h = Math.floor(min / 60), m = Math.round(min % 60);
    if (m === 60) { h += 1; m = 0; }
    if (h === 0) return m + '분';
    return h + '시간' + (m ? ' ' + m + '분' : '');
  }

  /* ── 로그 파싱 ───────────────────────────────
     "07:10, 82.4" / "0,20" / "0분\t20" / "12:30 76.1" 모두 허용
     시각(HH:MM)은 첫 행을 0분으로 바꾸고 자정을 넘기면 +24시간 처리 */
  function parseTime(raw) {
    var s = String(raw == null ? '' : raw).trim().replace(/시|분|min/gi, function (m) {
      return /min/i.test(m) ? '' : ':';
    });
    var m = s.match(/^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/);
    if (m) {
      var hh = parseInt(m[1], 10), mm = parseInt(m[2], 10), ss = m[3] ? parseInt(m[3], 10) : 0;
      if (hh > 23 || mm > 59 || ss > 59) return null;
      return { value: hh * 60 + mm + ss / 60, clock: true };
    }
    var n = parseFloat(s.replace(/[^0-9.\-]/g, ''));
    if (!isFinite(n) || n < 0 || n > 60 * 24 * 14) return null;
    return { value: n, clock: false };
  }

  function parseTemp(raw) {
    var s = String(raw == null ? '' : raw).trim()
      .replace(/[℃°C]/g, '')
      .replace(/도$/, '')
      .replace(/\s/g, '')
      .replace(/,/g, '');
    if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
    var n = parseFloat(s);
    if (!isFinite(n)) return null;
    return n;
  }

  function parseLog(text) {
    var errors = [], warnings = [], rows = [], clockSeen = false, numericSeen = false;
    var lines = String(text == null ? '' : text).split(/\r?\n/);
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line || line.charAt(0) === '#') continue;
      var parts = line.split(/[,;\t]+|\s+/).filter(function (x) { return x !== ''; });
      if (parts.length < 2) {
        // 머리글 한 줄은 조용히 넘김
        if (rows.length === 0 && /[가-힣a-zA-Z]/.test(line)) continue;
        errors.push((i + 1) + '행: 시간과 온도를 함께 적어 주세요');
        continue;
      }
      var tt = parseTime(parts[0]);
      var vv = parseTemp(parts[1]);
      if (tt == null) {
        if (rows.length === 0 && /[가-힣a-zA-Z]/.test(parts[0])) continue;
        errors.push((i + 1) + '행: 시간 형식이 아니에요 (예: 07:10 또는 0)');
        continue;
      }
      if (vv == null) {
        if (rows.length === 0 && /[가-힣a-zA-Z]/.test(parts[1])) continue;
        errors.push((i + 1) + '행: 온도가 숫자가 아니에요');
        continue;
      }
      if (vv < -40 || vv > 320) warnings.push((i + 1) + '행: 온도 ' + vv + '℃는 범위를 벗어나요');
      if (tt.clock) clockSeen = true; else numericSeen = true;
      rows.push({ line: i + 1, t: tt.value, clock: tt.clock, temp: vv, tRaw: String(parts[0]) });
    }

    if (clockSeen && numericSeen) warnings.push('시각(HH:MM)과 경과분이 섞여 있어요. 한 가지 형식으로 통일해 주세요');
    if (rows.length < 2) {
      if (!errors.length) errors.push('측정점이 2개 미만이에요. 시간-온도 쌍을 2줄 이상 넣어 주세요');
      return { ok: false, rows: [], errors: errors, warnings: warnings, duration: 0, startClock: null, endClock: null };
    }

    if (clockSeen) {
      // 자정 넘김 보정
      for (var j = 1; j < rows.length; j++) {
        if (rows[j].clock && rows[j - 1].clock && rows[j].t + 720 < rows[j - 1].t) rows[j].t += 1440;
      }
    }
    var t0 = rows[0].t;
    for (var k = 0; k < rows.length; k++) {
      rows[k].t = +(rows[k].t - t0).toFixed(4);
      if (k > 0 && rows[k].t < rows[k - 1].t) {
        errors.push(rows[k].line + '행: 시간이 앞 행보다 뒤로 갑니다');
      }
    }
    var dur = rows[rows.length - 1].t;
    var startClock = clockSeen ? rows[0].tRaw : null;
    var endClock = clockSeen ? rows[rows.length - 1].tRaw : null;
    return {
      ok: errors.length === 0, rows: rows, errors: errors, warnings: warnings,
      duration: dur, startClock: startClock, endClock: endClock
    };
  }

  /* ── 기초 지표 ─────────────────────────────── */
  function maxTemp(rows) {
    var best = { temp: -Infinity, t: 0 };
    rows.forEach(function (r) { if (r.temp > best.temp) best = { temp: r.temp, t: r.t }; });
    return best;
  }

  function minTemp(rows) {
    var best = { temp: Infinity, t: 0 };
    rows.forEach(function (r) { if (r.temp < best.temp) best = { temp: r.temp, t: r.t }; });
    return best;
  }

  /* 임계값을 위로 통과한 시각 */
  function upCross(rows, target) {
    for (var i = 0; i < rows.length - 1; i++) {
      var a = rows[i], b = rows[i + 1];
      if (a.temp < target && b.temp >= target) {
        var span = b.t - a.t;
        var frac = (target - a.temp) / ((b.temp - a.temp) || 1);
        return +(a.t + span * frac).toFixed(4);
      }
    }
    if (rows.length && rows[0].temp >= target) return rows[0].t;
    return null;
  }

  /* startT 이후 처음 target 아래로 내려가는 시각 */
  function downCross(rows, target, startT) {
    var from = startT == null ? 0 : startT;
    for (var i = 0; i < rows.length - 1; i++) {
      var a = rows[i], b = rows[i + 1];
      if (b.t <= from) continue;
      var tStart = Math.max(a.t, from);
      var span = b.t - a.t;
      var vStart = a.temp + (b.temp - a.temp) * (span ? (tStart - a.t) / span : 0);
      if (vStart <= target) return +tStart.toFixed(4);
      if (b.temp <= target) {
        var frac = (vStart - target) / ((vStart - b.temp) || 1);
        return +(tStart + (b.t - tStart) * frac).toFixed(4);
      }
    }
    return null;
  }

  /* 기준온도 이상 유지 시간 */
  function holdWindow(rows, target) {
    var inT = upCross(rows, target);
    if (inT == null) return { in: null, out: null, minutes: 0, reached: false };
    // 마지막으로 기준 위에 있던 지점에서 내려오는 시각
    var outT = null;
    for (var i = rows.length - 1; i > 0; i--) {
      if (rows[i].temp >= target) {
        if (i === rows.length - 1) { outT = rows[i].t; }
        else outT = downCross(rows.slice(0, i + 2), target, rows[i].t);
        break;
      }
    }
    if (outT == null) outT = inT;
    if (outT < inT) outT = inT;
    return { in: inT, out: outT, minutes: +(outT - inT).toFixed(4), reached: true };
  }

  /* 살균도 적분: F0 또는 P값 = Σ 10^((T-ref)/z) Δt */
  function lethality(rows, refTemp, z) {
    var ref = isFinite(refTemp) ? refTemp : DEFAULTS.refTemp;
    var zz = isFinite(z) && z > 0 ? z : DEFAULTS.z;
    var curve = [], cum = 0;
    for (var i = 0; i < rows.length; i++) {
      var L = Math.pow(10, (rows[i].temp - ref) / zz);
      if (i > 0) {
        var dt = rows[i].t - rows[i - 1].t;
        var Lprev = Math.pow(10, (rows[i - 1].temp - ref) / zz);
        cum += ((L + Lprev) / 2) * dt;
      }
      curve.push({ t: rows[i].t, temp: rows[i].temp, rate: L, cum: +cum.toFixed(6) });
    }
    return { value: +cum.toFixed(6), curve: curve, refTemp: ref, z: zz };
  }

  /* 위험온도대(기본 5~57℃) 체류 시간 */
  function zoneMinutes(rows, low, high) {
    var lo = isFinite(low) ? low : DEFAULTS.zoneLow;
    var hi = isFinite(high) ? high : DEFAULTS.zoneHigh;
    var total = 0;
    for (var i = 0; i < rows.length - 1; i++) {
      var a = rows[i], b = rows[i + 1];
      var dt = b.t - a.t;
      if (dt <= 0) continue;
      var d = b.temp - a.temp;
      var s1, s2;
      if (Math.abs(d) < 1e-9) {
        if (a.temp >= lo && a.temp <= hi) total += dt;
        continue;
      }
      s1 = (lo - a.temp) / d;
      s2 = (hi - a.temp) / d;
      var sLo = Math.max(0, Math.min(s1, s2));
      var sHi = Math.min(1, Math.max(s1, s2));
      if (sHi > sLo) total += dt * (sHi - sLo);
    }
    return +total.toFixed(4);
  }

  /* 2단 냉각 검증 */
  function cooling(rows, opts) {
    var o = opts || {};
    var from = num(o.cool1From, DEFAULTS.cool1From);
    var mid = num(o.cool1To, DEFAULTS.cool1To);
    var to = num(o.cool2To, DEFAULTS.cool2To);
    var peak = maxTemp(rows);
    var hotStart = peak.temp > from;
    var startT = hotStart ? downCross(rows, from, peak.t - 0.0001) : peak.t;
    if (startT == null) startT = peak.t;
    var tMid = hotStart ? downCross(rows, mid, startT) : null;
    var tLow = tMid == null ? null : downCross(rows, to, tMid);
    return {
      peak: peak,
      hotStart: hotStart,
      startT: +startT,
      midT: tMid,
      lowT: tLow,
      stage1: tMid == null ? null : +(tMid - startT).toFixed(4),
      stage2: (tMid == null || tLow == null) ? null : +(tLow - tMid).toFixed(4),
      startTemp: hotStart ? from : peak.temp,
      complete: tLow != null
    };
  }

  function maxGap(rows) {
    var gap = 0, at = null;
    for (var i = 1; i < rows.length; i++) {
      var g = rows[i].t - rows[i - 1].t;
      if (g > gap) { gap = g; at = rows[i - 1].t; }
    }
    return { minutes: +gap.toFixed(2), at: at };
  }

  /* ── 종합 판정 ─────────────────────────────── */
  function evaluate(input) {
    var crit = {}, key;
    for (key in DEFAULTS) crit[key] = DEFAULTS[key];
    if (input && input.criteria) for (key in input.criteria) if (input.criteria[key] != null && input.criteria[key] !== '') crit[key] = num(input.criteria[key], crit[key]);
    if (input && input.criteria && input.criteria.heat === false) crit.heat = false;
    var parsed = input && input.parsed ? input.parsed : parseLog(input && input.log);
    var issues = [];
    var out = {
      ok: false, verdict: 'fail', verdictLabel: '판정 불가',
      criteria: crit, rows: parsed.rows || [], errors: parsed.errors || [], warnings: parsed.warnings || [],
      metrics: null, issues: issues
    };
    if (!parsed.rows || parsed.rows.length < 2) {
      issues.push({ level: 'fail', code: 'no-data', title: '로그 없음', detail: '시간-온도 쌍을 2줄 이상 넣어 주세요' });
      return out;
    }
    var rows = parsed.rows;
    var peak = maxTemp(rows);
    var low = minTemp(rows);
    var hold = crit.heat === false ? { minutes: 0, reached: null } : holdWindow(rows, crit.targetTemp);
    var f0 = lethality(rows, crit.refTemp, crit.z);
    var zone = zoneMinutes(rows, crit.zoneLow, crit.zoneHigh);
    var cool = cooling(rows, crit);
    var gap = maxGap(rows);

    out.ok = true;
    out.metrics = {
      points: rows.length,
      duration: parsed.duration,
      maxTemp: peak.temp, maxAt: peak.t,
      minTemp: low.temp,
      hold: hold.minutes, holdReached: hold.reached !== false,
      f0: f0.value, f0Ref: f0.refTemp, f0z: f0.z,
      zone: zone,
      cool: cool,
      gap: gap.minutes, gapAt: gap.at
    };
    out.f0curve = f0.curve;

    /* 가열 공정 검증 */
    if (crit.heat !== false) {
      if (peak.temp < crit.targetTemp) {
        issues.push({
          level: 'fail', code: 'temp-low', title: '기준온도 미달',
          detail: '최고 중심온도 ' + fmt(peak.temp, 1) + '℃ · 기준 ' + fmt(crit.targetTemp, 1) + '℃보다 ' + fmt(crit.targetTemp - peak.temp, 1) + '℃ 낮습니다'
        });
      } else if (!hold.reached) {
        issues.push({ level: 'fail', code: 'hold-none', title: '유지시간 없음', detail: '기준온도 구간이 로그에 없습니다' });
      } else if (hold.minutes + 1e-9 < crit.holdMin) {
        issues.push({
          level: 'fail', code: 'hold-short', title: '유지시간 부족',
          detail: '기준온도 이상 ' + fmtDur(hold.minutes) + ' · 기준 ' + fmtDur(crit.holdMin) + '에 ' + fmtDur(crit.holdMin - hold.minutes) + ' 모자랍니다'
        });
      } else {
        issues.push({
          level: 'ok', code: 'hold-ok', title: '기준온도 유지 충족',
          detail: fmt(crit.targetTemp, 1) + '℃ 이상 ' + fmtDur(hold.minutes) + ' 유지' + (crit.holdMin > 0 ? ' (기준 ' + fmtDur(crit.holdMin) + ')' : ' · 유지시간 하한 없음')
        });
      }
    }

    /* 살균도(F0) 하한 */
    if (crit.minF0 > 0) {
      if (f0.value + 1e-9 < crit.minF0) {
        issues.push({
          level: 'fail', code: 'f0-short', title: 'F0 미달',
          detail: 'F0 ' + fmt(f0.value, 2) + '분 · 기준 ' + fmt(crit.minF0, 1) + '분에 ' + fmt(crit.minF0 - f0.value, 2) + '분 모자랍니다'
        });
      } else {
        issues.push({ level: 'ok', code: 'f0-ok', title: 'F0 충족', detail: 'F0 ' + fmt(f0.value, 2) + '분 (기준 ' + fmt(crit.minF0, 1) + '분 · ' + fmt(crit.refTemp, 1) + '℃, z=' + fmt(crit.z, 1) + ')' });
      }
    }

    /* 냉각 검증 */
    if (!cool.hotStart) {
      issues.push({ level: 'warn', code: 'cool-start-low', title: '냉각 시작 온도 미달', detail: '최고 온도 ' + fmt(peak.temp, 1) + '℃가 냉각 시작 기준 ' + fmt(crit.cool1From, 0) + '℃보다 낮아 1·2단 냉각을 재지 못했습니다' });
    } else if (cool.stage1 == null) {
      issues.push({ level: 'warn', code: 'cool1-missing', title: '1단 냉각 데이터 없음', detail: fmt(crit.cool1From, 0) + '℃ 아래로 내려간 기록이 없습니다' });
    } else if (cool.stage1 > crit.cool1Limit + 1e-9) {
      issues.push({
        level: 'fail', code: 'cool1-slow', title: '1단 냉각 초과',
        detail: fmt(crit.cool1From, 0) + '→' + fmt(crit.cool1To, 0) + '℃ ' + fmtDur(cool.stage1) + ' · 한도 ' + fmtDur(crit.cool1Limit) + '보다 ' + fmtDur(cool.stage1 - crit.cool1Limit) + ' 깁니다'
      });
    } else if (cool.stage1 > crit.cool1Limit * 0.8) {
      issues.push({ level: 'warn', code: 'cool1-close', title: '1단 냉각 한도 근접', detail: fmtDur(cool.stage1) + ' / 한도 ' + fmtDur(crit.cool1Limit) });
    } else {
      issues.push({ level: 'ok', code: 'cool1-ok', title: '1단 냉각 충족', detail: fmt(crit.cool1From, 0) + '→' + fmt(crit.cool1To, 0) + '℃ ' + fmtDur(cool.stage1) + ' (한도 ' + fmtDur(crit.cool1Limit) + ')' });
    }

    if (cool.stage2 == null) {
      if (cool.stage1 != null) issues.push({ level: 'warn', code: 'cool2-missing', title: '2단 냉각 데이터 없음', detail: fmt(crit.cool2To, 0) + '℃까지 내려간 기록이 없습니다' });
    } else if (cool.stage2 > crit.cool2Limit + 1e-9) {
      issues.push({
        level: 'fail', code: 'cool2-slow', title: '2단 냉각 초과',
        detail: fmt(crit.cool1To, 0) + '→' + fmt(crit.cool2To, 0) + '℃ ' + fmtDur(cool.stage2) + ' · 한도 ' + fmtDur(crit.cool2Limit) + '보다 ' + fmtDur(cool.stage2 - crit.cool2Limit) + ' 깁니다'
      });
    } else if (cool.stage2 > crit.cool2Limit * 0.8) {
      issues.push({ level: 'warn', code: 'cool2-close', title: '2단 냉각 한도 근접', detail: fmtDur(cool.stage2) + ' / 한도 ' + fmtDur(crit.cool2Limit) });
    } else {
      issues.push({ level: 'ok', code: 'cool2-ok', title: '2단 냉각 충족', detail: fmt(crit.cool1To, 0) + '→' + fmt(crit.cool2To, 0) + '℃ ' + fmtDur(cool.stage2) + ' (한도 ' + fmtDur(crit.cool2Limit) + ')' });
    }

    /* 위험온도대 체류 */
    if (zone > crit.maxZoneMin + 1e-9) {
      issues.push({
        level: 'warn', code: 'zone-long', title: '위험온도대 체류 초과',
        detail: fmt(crit.zoneLow, 0) + '~' + fmt(crit.zoneHigh, 0) + '℃에서 ' + fmtDur(zone) + ' · 경고 기준 ' + fmtDur(crit.maxZoneMin)
      });
    } else {
      issues.push({ level: 'ok', code: 'zone-ok', title: '위험온도대 관리', detail: fmt(crit.zoneLow, 0) + '~' + fmt(crit.zoneHigh, 0) + '℃ 체류 ' + fmtDur(zone) });
    }

    /* 로그 품질 */
    if (gap.minutes > crit.maxGapMin) {
      issues.push({
        level: 'warn', code: 'gap', title: '측정 간격 벌어짐',
        detail: '최대 ' + fmtDur(gap.minutes) + ' 간격 (기준 ' + fmtDur(crit.maxGapMin) + ') · 시작 ' + fmtDur(gap.at || 0) + ' 지점'
      });
    }
    if (rows.length < 5) issues.push({ level: 'warn', code: 'few-points', title: '측정점 적음', detail: rows.length + '점 · 판정 신뢰도를 위해 5점 이상 권장' });
    if (parsed.duration > 24 * 60) issues.push({ level: 'warn', code: 'long-log', title: '로그 24시간 초과', detail: '배치 1회 범위인지 확인해 주세요' });

    var fails = issues.filter(function (x) { return x.level === 'fail'; }).length;
    var warns = issues.filter(function (x) { return x.level === 'warn'; }).length;
    out.verdict = fails ? 'fail' : (warns ? 'warn' : 'pass');
    out.verdictLabel = fails ? '부적합' : (warns ? '주의' : '적합');
    out.fails = fails; out.warns = warns;
    out.summary = buildSummary(out);
    return out;
  }

  function buildSummary(res) {
    if (!res.metrics) return '로그를 확인해 주세요';
    var m = res.metrics;
    var parts = [];
    parts.push('최고 ' + fmt(m.maxTemp, 1) + '℃');
    if (res.criteria.heat !== false) parts.push('유지 ' + fmtDur(m.hold));
    parts.push('F0 ' + (m.f0 > 0 && m.f0 < 0.01 ? '<0.01' : fmt(m.f0, 2)));
    if (m.cool.stage1 != null) parts.push('냉각 ' + fmtDur(m.cool.stage1) + (m.cool.stage2 != null ? ' / ' + fmtDur(m.cool.stage2) : ''));
    parts.push('판정 ' + res.verdictLabel);
    return parts.join(' · ');
  }

  /* 기록지용 요약 문장 */
  function recordLines(res, meta) {
    var m = res.metrics, m2 = meta || {};
    var lines = [];
    lines.push('제품 ' + (m2.product || '-') + ' / 배치 ' + (m2.batch || '-'));
    lines.push('설비 ' + (m2.equipment || '-') + ' / 작업자 ' + (m2.worker || '-'));
    if (!m) return lines;
    lines.push('측정 ' + m.points + '점 · ' + fmtDur(m.duration) + ' · 최고 ' + fmt(m.maxTemp, 1) + '℃');
    lines.push('판정 ' + res.verdictLabel + ' (부적합 ' + (res.fails || 0) + ' · 주의 ' + (res.warns || 0) + ')');
    return lines;
  }

  return {
    VERSION: VERSION,
    PRESETS: PRESETS,
    DEFAULTS: DEFAULTS,
    parseLog: parseLog,
    maxTemp: maxTemp,
    minTemp: minTemp,
    upCross: upCross,
    downCross: downCross,
    holdWindow: holdWindow,
    lethality: lethality,
    zoneMinutes: zoneMinutes,
    cooling: cooling,
    maxGap: maxGap,
    evaluate: evaluate,
    recordLines: recordLines,
    fmt: fmt,
    fmtDur: fmtDur,
    num: num
  };
});
