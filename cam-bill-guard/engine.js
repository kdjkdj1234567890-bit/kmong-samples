/* CAM Bill Guard — 상가·오피스텔·지식산업센터 공용관리비 안분·과다청구 검증 엔진
   브라우저와 QuickJS 양쪽에서 동작하는 순수 로직 (서버 전송 없음)
   기준: 집합건물법 제17조(공용부분 관리비는 지분 비율 부담), 관리규약상 배분 기준
         (계약면적/분양면적 vs 전용면적), 공실 부담 전가 탐지, 항목별 배분 방식
         (면적 안분·호실 정액·계량 실사용), 전월 대비 급등, 고지 합계 괴리
   ※ 관리규약·관리단 회계 기준은 건물마다 다르므로 여기 값은 검증 참고치다 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CAM = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';

  /* 배분 기준 — 호실 몫의 가중치를 무엇으로 잡는가 */
  var AREA_BASES = {
    contract: { id: 'contract', label: '계약면적(분양면적)' },
    exclusive: { id: 'exclusive', label: '전용면적' }
  };

  /* 항목별 배분 방식 */
  var ALLOC_BASES = {
    area: { id: 'area', label: '면적 안분' },
    equal: { id: 'equal', label: '호실 정액' },
    meter: { id: 'meter', label: '계량 실사용' }
  };

  /* 기본 항목 카탈로그 (프리셋이 항목 구성을 덮어쓴다) */
  var ITEM_CATALOG = [
    { key: 'general', label: '일반관리비', basis: 'area' },
    { key: 'clean', label: '청소비', basis: 'area' },
    { key: 'guard', label: '경비비', basis: 'area' },
    { key: 'lift', label: '승강기 유지비', basis: 'area' },
    { key: 'elec', label: '공용전기료', basis: 'area' },
    { key: 'water', label: '공용수도료', basis: 'area' },
    { key: 'repair', label: '장기수선충당금', basis: 'area' },
    { key: 'hvac', label: '냉난방비', basis: 'equal' },
    { key: 'meter', label: '전기·수도 실사용', basis: 'meter' }
  ];

  /* 판정 임계값 (원·%) */
  var TH = {
    overPct: 15, overAmt: 20000,
    warnPct: 5, warnAmt: 10000,
    vacBadAmt: 20000, vacBadShare: 0.5,
    vacWarnAmt: 5000, vacWarnShare: 0.15,
    spikeWarn: 15, spikeBad: 30,
    totalTolAmt: 1000, totalTolPct: 0.5,
    totalBadAmt: 50000, totalBadPct: 2,
    spreadWarn: 1.5, spreadBad: 1.8,
    meterTolAmt: 1000, meterTolPct: 1
  };

  var LEVEL_LABEL = { ok: '정상', warn: '주의', bad: '과다청구 의심', under: '과소', mut: '공실' };

  function num(v, d) {
    var n = typeof v === 'number' ? v : parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : (d == null ? 0 : d);
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function roundTo(v, unit) {
    var u = num(unit, 1);
    if (!(u > 0)) return Math.round(v);
    return Math.round(v / u) * u;
  }
  function pctOf(a, b) { return b > 0 ? (a / b) * 100 : 0; }
  function areaBasis(id) { return AREA_BASES[id] || AREA_BASES.contract; }
  function allocBasis(id) { return ALLOC_BASES[id] || ALLOC_BASES.area; }

  /* ── 호실 정규화 ── */
  function normRoom(r, i) {
    var r0 = r || {};
    var ex = Math.max(0, num(r0.ex, 0));
    var ct = num(r0.ct, 0);
    if (!(ct > 0)) ct = ex;
    if (ct < ex) ct = ex;            /* 계약면적이 전용보다 작으면 입력 오류로 보고 전용에 맞춘다 */
    return {
      no: String(r0.no == null || r0.no === '' ? (101 + i) : r0.no),
      ex: ex,
      ct: ct,
      vacant: !!r0.vacant,
      billed: Math.max(0, num(r0.billed, 0)),
      prev: Math.max(0, num(r0.prev, 0)),
      meter: Math.max(0, num(r0.meter, 0)),
      meters: r0.meters || null
    };
  }
  function normRooms(rooms) {
    var list = rooms && rooms.length ? rooms : [];
    var out = [];
    for (var i = 0; i < list.length; i++) out.push(normRoom(list[i], i));
    return out;
  }
  /* 호실 계량값 — 항목별 값(meters[key])이 있으면 그것, 없으면 대표 계량 항목('meter')만
     호실 단일 계량 입력을 쓴다. 계량 항목을 여러 개 만들 때 같은 값이 중복 계산되지 않게 한다 */
  function meterOf(room, key) {
    if (room.meters && room.meters[key] != null) return Math.max(0, num(room.meters[key], 0));
    if (key !== 'meter') return 0;
    return Math.max(0, num(room.meter, 0));
  }

  /* ── 항목 정규화 (계량 항목은 합계를 비우면 호실 계량 합으로 채운다) ── */
  function normItems(items, rooms) {
    var list = (items && items.length) ? items : [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var it = list[i] || {};
      var basis = ALLOC_BASES[it.basis] ? it.basis : 'area';
      var key = it.key ? String(it.key) : ('item' + (i + 1));
      var meterSum = 0;
      for (var j = 0; j < rooms.length; j++) meterSum += meterOf(rooms[j], key);
      var auto = (it.total == null || it.total === '' || it.total === '-');
      var total = basis === 'meter' ? (auto ? meterSum : Math.max(0, num(it.total, 0))) : Math.max(0, num(it.total, 0));
      out.push({
        key: key,
        label: it.label || ('항목 ' + (i + 1)),
        basis: basis,
        total: total,
        prev: Math.max(0, num(it.prev, 0)),
        autoTotal: auto,
        meterSum: meterSum
      });
    }
    return out;
  }

  /* ── 안분 행렬 [항목][호실] ── */
  function allocMatrix(items, rooms, weights, opts) {
    var o = opts || {};
    var totalWeight = 0, occWeight = 0, occCount = 0, allCount = rooms.length;
    for (var i = 0; i < rooms.length; i++) {
      totalWeight += weights[i];
      if (!rooms[i].vacant) { occWeight += weights[i]; occCount++; }
    }
    var rows = [];
    for (var k = 0; k < items.length; k++) {
      var it = items[k];
      var row = [];
      for (var r = 0; r < rooms.length; r++) {
        var room = rooms[r];
        var skip = o.excludeVacant && room.vacant;
        if (it.basis === 'meter') { row.push(meterOf(room, it.key)); continue; }
        if (skip) { row.push(0); continue; }
        if (it.basis === 'equal') {
          var n = o.excludeVacant ? occCount : allCount;
          row.push(n > 0 ? it.total / n : 0);
          continue;
        }
        var tw = o.excludeVacant ? occWeight : totalWeight;
        row.push(tw > 0 ? it.total * weights[r] / tw : 0);
      }
      rows.push(row);
    }
    return { rows: rows, totalWeight: totalWeight, occWeight: occWeight, occCount: occCount };
  }

  /* ── 호실 판정 ── */
  function roomLevel(room, th) {
    var t = th || TH;
    if (room.vacant) return { level: 'mut', label: LEVEL_LABEL.mut };
    var d = room.diff, p = room.proper;
    var pct = p > 0 ? d / p * 100 : 0;
    if (d >= t.overAmt && pct >= t.overPct) return { level: 'bad', label: LEVEL_LABEL.bad };
    if (d <= -t.overAmt && pct <= -t.overPct) return { level: 'under', label: LEVEL_LABEL.under };
    if (d >= t.warnAmt && pct >= t.warnPct) return { level: 'warn', label: LEVEL_LABEL.warn };
    return { level: 'ok', label: LEVEL_LABEL.ok };
  }

  /* ── 본 계산 ── */
  function compute(input) {
    var I = input || {};
    var rooms = normRooms(I.rooms);
    var items = normItems(I.items, rooms);
    var basis = areaBasis(I.areaBasis).id;
    var excludeVacant = I.vacancyMode === 'exclude';
    var th = Object.assign({}, TH, I.thresholds || {});

    var weights = rooms.map(function (r) { return basis === 'exclusive' ? r.ex : r.ct; });
    var inc = allocMatrix(items, rooms, weights, {});
    var exc = allocMatrix(items, rooms, weights, { excludeVacant: true });

    var totalWeight = inc.totalWeight;
    var properInc = rooms.map(function () { return 0; });
    var properExc = rooms.map(function () { return 0; });
    for (var k = 0; k < items.length; k++) {
      for (var r = 0; r < rooms.length; r++) {
        properInc[r] += inc.rows[k][r];
        properExc[r] += exc.rows[k][r];
      }
    }

    var areaAll = 0, areaOcc = 0, areaVac = 0, exAll = 0;
    var billedAll = 0, prevBilledAll = 0, properAll = 0, vacShare = 0, overSum = 0, underSum = 0;
    var overCount = 0, vacCount = 0, occCount = 0, vacantBilled = 0;
    var outRooms = [];

    for (var i = 0; i < rooms.length; i++) {
      var room = rooms[i];
      var area = basis === 'exclusive' ? room.ex : room.ct;
      var proper = excludeVacant ? properExc[i] : properInc[i];
      var diff = room.billed - proper;
      var extra = Math.max(0, properExc[i] - properInc[i]);
      var roomObj = {
        no: room.no, ex: room.ex, ct: room.ct, area: area,
        weight: weights[i], share: totalWeight > 0 ? weights[i] / totalWeight * 100 : 0,
        vacant: room.vacant, billed: room.billed, prev: room.prev, meter: room.meter,
        proper: proper, properInclude: properInc[i], properExclude: properExc[i],
        diff: diff, diffPct: pctOf(diff, proper),
        vacShift: Math.min(Math.max(0, diff), extra),
        unitProper: area > 0 ? proper / area : 0,
        unitBilled: area > 0 ? room.billed / area : 0,
        prevDiff: room.billed - room.prev,
        prevDiffPct: pctOf(room.billed - room.prev, room.prev),
        items: {}
      };
      for (var k2 = 0; k2 < items.length; k2++) roomObj.items[items[k2].key] = inc.rows[k2][i];

      areaAll += area;
      if (room.vacant) {
        areaVac += area; vacCount++; vacShare += properInc[i];
        if (room.billed > 0) vacantBilled += room.billed;
      }
      else { areaOcc += area; occCount++; overSum += Math.max(0, diff); underSum += Math.min(0, diff); if (diff > 0) overCount++; }
      exAll += room.ex;
      billedAll += room.billed;
      prevBilledAll += room.prev;
      properAll += proper;

      var lv = roomLevel(roomObj, th);
      roomObj.level = lv.level;
      roomObj.levelLabel = lv.label;
      outRooms.push(roomObj);
    }

    /* 공실 전가 의심액 = 입점 호실이 공실 몫까지 더 낸 금액(호실 한도 내) */
    var vacShift = 0;
    for (var m = 0; m < outRooms.length; m++) if (!outRooms[m].vacant) vacShift += outRooms[m].vacShift;
    /* 아무도 내지 않은 공실 몫 = 관리단·임대인 부담으로 남는 금액 */
    var vacBorne = Math.max(0, vacShare - vacShift - vacantBilled);

    var itemOut = items.map(function (it, ki) {
      var sumAlloc = 0;
      for (var r2 = 0; r2 < rooms.length; r2++) sumAlloc += inc.rows[ki][r2];
      var delta = it.total - it.prev;
      var deltaPct = pctOf(delta, it.prev);
      var gap = it.total - sumAlloc;
      var lv2 = 'ok';
      if (it.prev > 0 && deltaPct >= th.spikeBad) lv2 = 'bad';
      else if (it.prev > 0 && deltaPct >= th.spikeWarn) lv2 = 'warn';
      return {
        key: it.key, label: it.label, basis: it.basis, basisLabel: allocBasis(it.basis).label,
        total: it.total, prev: it.prev, autoTotal: it.autoTotal, meterSum: it.meterSum,
        delta: delta, deltaPct: deltaPct, sumAlloc: sumAlloc, allocGap: gap,
        unit: areaAll > 0 && it.basis !== 'meter' ? it.total / areaAll : 0,
        spikeLevel: lv2, perRoom: inc.rows[ki]
      };
    });

    /* ㎡당 단가 */
    var unitProper = areaAll > 0 ? properAll / areaAll : 0;
    var unitBilled = areaAll > 0 ? billedAll / areaAll : 0;
    var unitMain = 0;
    for (var q = 0; q < itemOut.length; q++) if (itemOut[q].basis !== 'meter') unitMain += itemOut[q].total;
    unitMain = areaAll > 0 ? unitMain / areaAll : 0;

    /* 호실별 ㎡당 편차 */
    var rates = outRooms.filter(function (x) { return !x.vacant && x.area > 0 && x.billed > 0; })
      .map(function (x) { return x.unitBilled; })
      .sort(function (a, b) { return a - b; });
    var spread = 1, rateMin = rates.length ? rates[0] : 0, rateMax = rates.length ? rates[rates.length - 1] : 0;
    if (rates.length > 1 && rateMin > 0) spread = rateMax / rateMin;

    return {
      version: VERSION,
      areaBasis: basis,
      areaBasisLabel: areaBasis(basis).label,
      vacancyMode: excludeVacant ? 'exclude' : 'include',
      thresholds: th,
      rooms: outRooms,
      items: itemOut,
      totals: {
        areaAll: areaAll, areaOccupied: areaOcc, areaVacant: areaVac, exclusiveAll: exAll,
        countAll: rooms.length, countOccupied: occCount, countVacant: vacCount,
        billedAll: billedAll, prevBilledAll: prevBilledAll,
        billedDelta: billedAll - prevBilledAll, billedDeltaPct: pctOf(billedAll - prevBilledAll, prevBilledAll),
        properAll: properAll, properIncludeAll: properInc.reduce(function (a, b) { return a + b; }, 0),
        diffNet: billedAll - properAll,
        itemTotalAll: itemOut.reduce(function (a, b) { return a + b.total; }, 0),
        overSum: overSum, underSum: underSum, overCount: overCount,
        vacShare: vacShare, vacShift: vacShift, vacantBilled: vacantBilled, vacBorne: vacBorne,
        occupancyRate: areaAll > 0 ? areaOcc / areaAll * 100 : 0,
        exclusiveRatio: areaAll > 0 ? exAll / areaAll * 100 : 0
      },
      unit: {
        proper: unitProper, billed: unitBilled, main: unitMain,
        diff: unitBilled - unitProper,
        rateMin: rateMin, rateMax: rateMax, spread: spread
      }
    };
  }

  /* ── 진단 ── */
  function judge(res) {
    var R = res || {};
    var f = [];
    var T = R.totals || {};
    var U = R.unit || {};
    var th = R.thresholds || TH;
    function add(level, key, text, detail) { f.push({ level: level, key: key, text: text, detail: detail || '' }); }

    /* 1. 고지 합계 괴리 — 공실 몫을 관리단이 부담하는 것은 정상, 그 이상 어긋나면 문제 */
    var tolAmt = Math.max(th.totalTolAmt, T.properAll * th.totalTolPct / 100);
    var badAmt = Math.max(th.totalBadAmt, T.properAll * th.totalBadPct / 100);
    var net = T.diffNet;
    var netTxt = (net >= 0 ? '+' : '−') + Math.abs(Math.round(net)).toLocaleString('ko-KR') + '원';
    var shortfall = -net - (T.vacBorne || 0);
    if (net > tolAmt) {
      if (net > badAmt) {
        add('bad', 'total', '호실 고지 합계가 건물 총 부과액보다 ' + netTxt + ' 많음 — 근거 없는 초과 부과',
          '총 부과 ' + Math.round(T.properAll).toLocaleString('ko-KR') + '원 · 호실 합계 ' + Math.round(T.billedAll).toLocaleString('ko-KR') + '원');
      } else {
        add('warn', 'total', '호실 고지 합계가 총 부과액보다 ' + netTxt + ' 많음 — 단수·가산 항목 확인',
          '허용 ' + Math.round(tolAmt).toLocaleString('ko-KR') + '원');
      }
    } else if (shortfall > tolAmt) {
      add('warn', 'total', '호실 고지 합계가 총 부과액보다 ' + Math.round(-net).toLocaleString('ko-KR') + '원 적게 걷힘 — 미배분 항목·누락 확인',
        '공실 부담 몫 ' + Math.round(T.vacBorne || 0).toLocaleString('ko-KR') + '원 외 ' + Math.round(shortfall).toLocaleString('ko-KR') + '원 설명 안 됨');
    } else if ((T.vacBorne || 0) > tolAmt) {
      add('ok', 'total', '호실 고지 합계가 총 부과액보다 적지만 차액은 공실 몫 — 관리단·임대인 부담으로 남은 것',
        '공실 부담 ' + Math.round(T.vacBorne).toLocaleString('ko-KR') + '원');
    } else {
      add('ok', 'total', '호실 고지 합계와 총 부과액이 맞음', '차이 ' + netTxt);
    }

    /* 2. 공실 부담 전가 */
    if (T.countVacant > 0) {
      var vs = T.vacShift;
      if (vs >= Math.max(th.vacBadAmt, T.vacShare * th.vacBadShare)) {
        add('bad', 'vacancy', '공실 ' + T.countVacant + '실 몫 ' + Math.round(T.vacShare).toLocaleString('ko-KR') + '원 중 ' +
          Math.round(vs).toLocaleString('ko-KR') + '원이 입점 호실에 떠넘겨진 것으로 보임 — 공실분은 관리단이 부담해야 함',
          '입점 호실 초과 합계 ' + Math.round(T.overSum).toLocaleString('ko-KR') + '원');
      } else if (vs >= Math.max(th.vacWarnAmt, T.vacShare * th.vacWarnShare)) {
        add('warn', 'vacancy', '공실 부담 전가 의심 ' + Math.round(vs).toLocaleString('ko-KR') + '원 — 공실 포함 배분과 대조 필요',
          '공실 몫 ' + Math.round(T.vacShare).toLocaleString('ko-KR') + '원');
      } else {
        add('ok', 'vacancy', '공실 몫이 입점 호실로 넘어가지 않음',
          '공실 ' + T.countVacant + '실 · 공실 부담 ' + Math.round(T.vacShare).toLocaleString('ko-KR') + '원');
      }
    } else {
      add('ok', 'vacancy', '공실 없음 — 부담 전가 여지 없음', '전체 ' + T.countAll + '실 입점');
    }

    /* 3. 호실별 과다·과소 */
    var bads = (R.rooms || []).filter(function (r) { return r.level === 'bad'; });
    var warns = (R.rooms || []).filter(function (r) { return r.level === 'warn'; });
    var unders = (R.rooms || []).filter(function (r) { return r.level === 'under'; });
    function roomTxt(list) {
      return list.slice(0, 4).map(function (r) {
        return r.no + '호 ' + (r.diff >= 0 ? '+' : '−') + Math.abs(Math.round(r.diff)).toLocaleString('ko-KR') + '원';
      }).join(' · ') + (list.length > 4 ? ' 외 ' + (list.length - 4) + '실' : '');
    }
    if (bads.length) {
      add('bad', 'over', '과다청구 의심 ' + bads.length + '실 — 적정 안분액보다 15% 이상 많이 고지됨', roomTxt(bads));
    } else if (warns.length) {
      add('warn', 'over', '주의 ' + warns.length + '실 — 적정 안분액보다 5% 이상 많음', roomTxt(warns));
    } else {
      add('ok', 'over', '호실별 고지액이 적정 안분액과 맞음', '과다 ' + bads.length + '실 · 주의 ' + warns.length + '실');
    }
    if (unders.length) {
      add('warn', 'under', '과소청구 ' + unders.length + '실 — 다른 호실이 그만큼 더 부담했을 수 있음', roomTxt(unders));
    }

    /* 4. 항목별 급등 */
    var spikes = (R.items || []).filter(function (i) { return i.spikeLevel === 'bad'; });
    var spikeW = (R.items || []).filter(function (i) { return i.spikeLevel === 'warn'; });
    if (spikes.length) {
      add('bad', 'spike', '전월 대비 30% 넘게 오른 항목 ' + spikes.length + '개 — 산출 근거를 요구해야 함',
        spikes.slice(0, 3).map(function (i) { return i.label + ' +' + i.deltaPct.toFixed(1) + '%'; }).join(' · '));
    } else if (spikeW.length) {
      add('warn', 'spike', '전월 대비 15% 넘게 오른 항목 ' + spikeW.length + '개', 
        spikeW.slice(0, 3).map(function (i) { return i.label + ' +' + i.deltaPct.toFixed(1) + '%'; }).join(' · '));
    } else {
      add('ok', 'spike', '전월 대비 15% 넘게 오른 항목 없음', '항목 ' + (R.items || []).length + '개 비교');
    }

    /* 5. 전체 고지 추이 */
    if (T.prevBilledAll > 0) {
      if (T.billedDeltaPct >= th.spikeBad) add('warn', 'trend', '고지 총액이 전월보다 ' + T.billedDeltaPct.toFixed(1) + '% 늘어남 — 항목별 근거 확인', '전월 ' + Math.round(T.prevBilledAll).toLocaleString('ko-KR') + '원');
      else if (T.billedDeltaPct >= th.spikeWarn) add('warn', 'trend', '고지 총액이 전월보다 ' + T.billedDeltaPct.toFixed(1) + '% 늘어남', '전월 ' + Math.round(T.prevBilledAll).toLocaleString('ko-KR') + '원');
      else add('ok', 'trend', '고지 총액 전월 대비 ' + (T.billedDeltaPct >= 0 ? '+' : '') + T.billedDeltaPct.toFixed(1) + '%', '전월 ' + Math.round(T.prevBilledAll).toLocaleString('ko-KR') + '원');
    }

    /* 6. 공실에 부과 */
    if (T.vacantBilled > 0) {
      add('warn', 'vacantBilled', '공실 호실에 관리비 ' + Math.round(T.vacantBilled).toLocaleString('ko-KR') + '원이 부과됨 — 임대인·관리단 부담인지 확인', '공실 ' + T.countVacant + '실');
    }

    /* 7. ㎡당 단가 편차 */
    if (U.spread >= th.spreadBad) {
      add('bad', 'unit', '호실별 ㎡당 고지 단가가 ' + U.spread.toFixed(2) + '배 차이 — 같은 기준이면 나올 수 없는 편차',
        '최저 ' + Math.round(U.rateMin).toLocaleString('ko-KR') + '원/㎡ · 최고 ' + Math.round(U.rateMax).toLocaleString('ko-KR') + '원/㎡');
    } else if (U.spread >= th.spreadWarn) {
      add('warn', 'unit', '호실별 ㎡당 고지 단가 편차 ' + U.spread.toFixed(2) + '배 — 용도·계량 항목 차이인지 확인',
        '최저 ' + Math.round(U.rateMin).toLocaleString('ko-KR') + '원/㎡ · 최고 ' + Math.round(U.rateMax).toLocaleString('ko-KR') + '원/㎡');
    } else if (U.rateMin > 0) {
      add('ok', 'unit', '호실별 ㎡당 단가 편차 ' + U.spread.toFixed(2) + '배 — 같은 기준으로 배분됨',
        '평균 ' + Math.round(U.proper).toLocaleString('ko-KR') + '원/㎡');
    }

    /* 8. 계량 항목 괴리 */
    var meterBad = (R.items || []).filter(function (i) {
      return i.basis === 'meter' && Math.abs(i.allocGap) > Math.max(th.meterTolAmt, i.total * th.meterTolPct / 100);
    });
    if (meterBad.length) {
      add('warn', 'meter', '계량 항목 합계와 호실 계량 합이 ' + Math.round(meterBad[0].allocGap).toLocaleString('ko-KR') + '원 다름',
        meterBad.map(function (i) { return i.label; }).join(' · '));
    }

    var worst = 'ok';
    f.forEach(function (x) { if (x.level === 'bad') worst = 'bad'; else if (x.level === 'warn' && worst !== 'bad') worst = 'warn'; });
    return { level: worst, findings: f };
  }

  /* ── 배분 기준 시나리오 (계약/전용 × 공실 포함/제외) ── */
  var SCENARIOS = [
    { id: 'contract-include', areaBasis: 'contract', vacancyMode: 'include', label: '계약면적 · 공실 포함' },
    { id: 'contract-exclude', areaBasis: 'contract', vacancyMode: 'exclude', label: '계약면적 · 공실 제외' },
    { id: 'exclusive-include', areaBasis: 'exclusive', vacancyMode: 'include', label: '전용면적 · 공실 포함' },
    { id: 'exclusive-exclude', areaBasis: 'exclusive', vacancyMode: 'exclude', label: '전용면적 · 공실 제외' }
  ];

  function scenarios(input) {
    var I = input || {};
    var out = [];
    for (var i = 0; i < SCENARIOS.length; i++) {
      var sc = SCENARIOS[i];
      var c = compute(Object.assign({}, I, { areaBasis: sc.areaBasis, vacancyMode: sc.vacancyMode }));
      var sample = null;
      for (var r = 0; r < c.rooms.length; r++) if (!c.rooms[r].vacant) { sample = c.rooms[r]; break; }
      out.push({
        id: sc.id, label: sc.label, areaBasis: sc.areaBasis, vacancyMode: sc.vacancyMode,
        unit: c.unit.proper,
        sampleNo: sample ? sample.no : '',
        sampleProper: sample ? sample.proper : 0,
        sampleBilled: sample ? sample.billed : 0,
        sampleDiff: sample ? sample.diff : 0,
        vacShare: c.totals.vacShare,
        current: (c.areaBasis === (I.areaBasis || 'contract') && c.vacancyMode === (I.vacancyMode || 'include'))
      });
    }
    return out;
  }

  /* ── 프리셋 ── */
  var PRESETS = [
    {
      id: 'retail', label: '근린상가 10호실', sub: '공실 2실 · 전가',
      note: '공실 2실 몫을 입점 8호실에 재배분해 고지한 실제 사례형. 공실 포함 안분과 대조하면 차액이 그대로 드러납니다',
      v: {
        areaBasis: 'contract',
        items: [
          { key: 'general', label: '일반관리비', basis: 'area', total: 3200000, prev: 3150000 },
          { key: 'clean', label: '청소비', basis: 'area', total: 660000, prev: 650000 },
          { key: 'guard', label: '경비비', basis: 'area', total: 2400000, prev: 2400000 },
          { key: 'lift', label: '승강기 유지비', basis: 'area', total: 380000, prev: 360000 },
          { key: 'elec', label: '공용전기료', basis: 'area', total: 720000, prev: 610000 },
          { key: 'water', label: '공용수도료', basis: 'area', total: 180000, prev: 170000 },
          { key: 'repair', label: '장기수선충당금', basis: 'area', total: 536000, prev: 536000 },
          { key: 'hvac', label: '냉난방비', basis: 'equal', total: 900000, prev: 880000 },
          { key: 'meter', label: '전기·수도 실사용', basis: 'meter', total: null, prev: 1850000 }
        ],
        rooms: [
          { no: "101", ex: 33, ct: 45, vacant: false, billed: 1141340, prev: 1118660, meter: 214000 },
          { no: "102", ex: 33, ct: 45, vacant: false, billed: 1125340, prev: 1102660, meter: 198000 },
          { no: "103", ex: 28.6, ct: 39, vacant: false, billed: 994700, prev: 974710, meter: 176000 },
          { no: "104", ex: 28.6, ct: 39, vacant: false, billed: 985700, prev: 965710, meter: 167000 },
          { no: "105", ex: 45, ct: 61, vacant: false, billed: 1485070, prev: 1455210, meter: 268000 },
          { no: "106", ex: 45, ct: 61, vacant: false, billed: 1476070, prev: 1446210, meter: 259000 },
          { no: "107", ex: 33, ct: 45, vacant: true, billed: 0, prev: 0, meter: 0 },
          { no: "108", ex: 33, ct: 45, vacant: true, billed: 0, prev: 0, meter: 0 },
          { no: "201", ex: 66, ct: 89, vacant: false, billed: 2036080, prev: 1993670, meter: 312000 },
          { no: "202", ex: 49.5, ct: 67, vacant: false, billed: 1581710, prev: 1549170, meter: 256000 }
        ]
      }
    },
    {
      id: 'knowledge', label: '지식산업센터 8호실', sub: '전용률 상이 · 냉난방 별도',
      note: '전용률이 62~79%로 갈리는 지산. 냉난방비는 호실 정액으로 따로 배분하고 일부 호실만 조금 더 고지된 상태',
      v: {
        areaBasis: 'contract',
        items: [
          { key: 'general', label: '일반관리비', basis: 'area', total: 4800000, prev: 4650000 },
          { key: 'clean', label: '청소비', basis: 'area', total: 980000, prev: 960000 },
          { key: 'guard', label: '경비비', basis: 'area', total: 3100000, prev: 3100000 },
          { key: 'lift', label: '승강기 유지비', basis: 'area', total: 640000, prev: 620000 },
          { key: 'elec', label: '공용전기료', basis: 'area', total: 1240000, prev: 1010000 },
          { key: 'water', label: '공용수도료', basis: 'area', total: 320000, prev: 310000 },
          { key: 'repair', label: '장기수선충당금', basis: 'area', total: 1120000, prev: 1120000 },
          { key: 'hvac', label: '냉난방비', basis: 'equal', total: 1600000, prev: 1580000 },
          { key: 'meter', label: '전기·수도 실사용', basis: 'meter', total: null, prev: 2440000 }
        ],
        rooms: [
          { no: "301", ex: 42, ct: 68, vacant: false, billed: 1958920, prev: 1904580, meter: 288000 },
          { no: "302", ex: 42, ct: 62, vacant: false, billed: 1806130, prev: 1756370, meter: 265000 },
          { no: "303", ex: 58, ct: 74, vacant: false, billed: 2131710, prev: 2072790, meter: 331000 },
          { no: "304", ex: 58, ct: 74, vacant: false, billed: 2122710, prev: 2063790, meter: 322000 },
          { no: "305", ex: 35, ct: 56, vacant: false, billed: 1490350, prev: 1610150, meter: 244000 },
          { no: "306", ex: 35, ct: 56, vacant: false, billed: 1649350, prev: 1604150, meter: 238000 },
          { no: "307", ex: 72, ct: 96, vacant: false, billed: 2817600, prev: 2576900, meter: 376000 },
          { no: "308", ex: 48, ct: 78, vacant: false, billed: 2263230, prev: 2201270, meter: 376000 }
        ]
      }
    },
    {
      id: 'office', label: '오피스텔 12호실', sub: '정상 배분',
      note: '관리규약대로 계약면적 안분하고 공실 부담도 관리단이 가져간 기준선. 검증 결과가 정상으로 나와야 합니다',
      v: {
        areaBasis: 'contract',
        items: [
          { key: 'general', label: '일반관리비', basis: 'area', total: 2160000, prev: 2120000 },
          { key: 'clean', label: '청소비', basis: 'area', total: 540000, prev: 540000 },
          { key: 'guard', label: '경비비', basis: 'area', total: 1800000, prev: 1800000 },
          { key: 'lift', label: '승강기 유지비', basis: 'area', total: 420000, prev: 420000 },
          { key: 'elec', label: '공용전기료', basis: 'area', total: 690000, prev: 668000 },
          { key: 'water', label: '공용수도료', basis: 'area', total: 210000, prev: 205000 },
          { key: 'repair', label: '장기수선충당금', basis: 'area', total: 396000, prev: 396000 },
          { key: 'hvac', label: '냉난방비', basis: 'area', total: 780000, prev: 760000 },
          { key: 'meter', label: '전기·수도 실사용', basis: 'meter', total: null, prev: 1188000 }
        ],
        rooms: [
          { no: "501", ex: 24, ct: 33, vacant: false, billed: 578480, prev: 572480, meter: 96000 },
          { no: "502", ex: 24, ct: 33, vacant: false, billed: 570480, prev: 564480, meter: 88000 },
          { no: "503", ex: 24, ct: 33, vacant: false, billed: 586480, prev: 580480, meter: 104000 },
          { no: "504", ex: 24, ct: 33, vacant: false, billed: 573480, prev: 567480, meter: 91000 },
          { no: "505", ex: 36, ct: 49.5, vacant: false, billed: 855720, prev: 846720, meter: 132000 },
          { no: "506", ex: 36, ct: 49.5, vacant: false, billed: 851720, prev: 842720, meter: 128000 },
          { no: "507", ex: 36, ct: 49.5, vacant: false, billed: 842720, prev: 833720, meter: 119000 },
          { no: "508", ex: 24, ct: 33, vacant: false, billed: 569480, prev: 563480, meter: 87000 },
          { no: "509", ex: 24, ct: 33, vacant: false, billed: 576480, prev: 570480, meter: 94000 },
          { no: "510", ex: 24, ct: 33, vacant: true, billed: 0, prev: 0, meter: 0 },
          { no: "511", ex: 36, ct: 49.5, vacant: false, billed: 844720, prev: 835720, meter: 121000 },
          { no: "512", ex: 36, ct: 49.5, vacant: false, billed: 851720, prev: 842720, meter: 128000 }
        ]
      }
    },
    {
      id: 'mixed', label: '소형 복합상가 6호실', sub: '급등 · 합계 불일치',
      note: '1층 상가와 2층 사무실이 섞인 건물. 공용전기료가 급등하고 호실 합계가 총 부과액과 어긋난 상태',
      v: {
        areaBasis: 'contract',
        items: [
          { key: 'general', label: '일반관리비', basis: 'area', total: 1480000, prev: 1460000 },
          { key: 'clean', label: '청소비', basis: 'area', total: 320000, prev: 315000 },
          { key: 'guard', label: '경비비', basis: 'area', total: 900000, prev: 900000 },
          { key: 'lift', label: '승강기 유지비', basis: 'area', total: 260000, prev: 260000 },
          { key: 'elec', label: '공용전기료', basis: 'area', total: 980000, prev: 640000 },
          { key: 'water', label: '공용수도료', basis: 'area', total: 140000, prev: 138000 },
          { key: 'repair', label: '장기수선충당금', basis: 'area', total: 246000, prev: 246000 },
          { key: 'hvac', label: '냉난방비', basis: 'equal', total: 540000, prev: 520000 },
          { key: 'meter', label: '전기·수도 실사용', basis: 'meter', total: null, prev: 836000 }
        ],
        rooms: [
          { no: "101", ex: 40, ct: 52, vacant: false, billed: 1412250, prev: 914500, meter: 168000 },
          { no: "102", ex: 33, ct: 43, vacant: false, billed: 828210, prev: 774300, meter: 142000 },
          { no: "103", ex: 33, ct: 43, vacant: true, billed: 210000, prev: 0, meter: 0 },
          { no: "201", ex: 49.5, ct: 66, vacant: false, billed: 1523120, prev: 1122150, meter: 198000 },
          { no: "202", ex: 41, ct: 54, vacant: false, billed: 894730, prev: 947880, meter: 176000 },
          { no: "203", ex: 41, ct: 54, vacant: false, billed: 990730, prev: 923880, meter: 152000 }
        ]
      }
    }
  ];

  return {
    VERSION: VERSION,
    AREA_BASES: AREA_BASES, ALLOC_BASES: ALLOC_BASES, ITEM_CATALOG: ITEM_CATALOG,
    THRESHOLDS: TH, LEVEL_LABEL: LEVEL_LABEL, PRESETS: PRESETS, SCENARIOS: SCENARIOS,
    num: num, clamp: clamp, roundTo: roundTo, pctOf: pctOf,
    areaBasis: areaBasis, allocBasis: allocBasis,
    normRoom: normRoom, normRooms: normRooms, normItems: normItems, meterOf: meterOf,
    allocMatrix: allocMatrix, roomLevel: roomLevel,
    compute: compute, judge: judge, scenarios: scenarios
  };
});
