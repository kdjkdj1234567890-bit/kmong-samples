/* DC Cool Sizer — 데이터센터 액체냉각·전력 용량 산정 엔진
   브라우저와 QuickJS/Node 양쪽에서 동작하는 순수 로직 (서버 전송 없음)
   기준: 물·글리콜 열용량, ASHRAE 액체냉각 수온 등급(W17~W45), Magnus 이슬점,
         냉각탑 증발·블로다운·드리프트, 냉동톤(3.517 kW/RT), 역률·UPS 여유
   ※ 장비 사양·배관 손실·동시부하율은 설계 실무 참고치이며 규격 값이 아니다 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DCCOOL = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';

  /* 냉각수 물성 (20℃ 기준) — cp kJ/kg·K, rho kg/L */
  var FLUIDS = {
    water: { id: 'water', label: '물 100%', cp: 4.186, rho: 0.997 },
    pg25: { id: 'pg25', label: '글리콜 25%', cp: 3.970, rho: 1.030 },
    pg40: { id: 'pg40', label: '글리콜 40%', cp: 3.750, rho: 1.050 }
  };

  /* 랙 냉각 방식 — 액체 회수 기본값(%)과 랙당 열밀도 한계(kW) */
  var RACK_TYPES = {
    air: { id: 'air', label: '공랭', capture: 0, warn: 15, max: 25 },
    dtc: { id: 'dtc', label: 'D2C 직접액체', capture: 75, warn: 70, max: 100 },
    imm: { id: 'imm', label: '침지', capture: 95, warn: 150, max: 250 }
  };

  /* 배관 호칭경과 내경(mm, 탄소강 SCH40 기준) */
  var PIPES = [
    { dn: 15, id: 15.8 }, { dn: 20, id: 20.9 }, { dn: 25, id: 26.6 },
    { dn: 32, id: 35.1 }, { dn: 40, id: 40.9 }, { dn: 50, id: 52.5 },
    { dn: 65, id: 62.7 }, { dn: 80, id: 77.9 }, { dn: 100, id: 102.3 },
    { dn: 125, id: 128.2 }, { dn: 150, id: 154.1 }, { dn: 200, id: 202.7 }
  ];

  /* ASHRAE 액체냉각 수온 등급 (공급 수온 상한 ℃) */
  var ASHRAE = [
    { id: 'W17', max: 17 }, { id: 'W27', max: 27 }, { id: 'W32', max: 32 },
    { id: 'W40', max: 40 }, { id: 'W45', max: 45 }
  ];

  var WATER_LATENT = 2430;   /* 증발 잠열 kJ/kg (대기압 근처) */
  var KW_PER_RT = 3.517;

  function num(v, d) {
    var n = typeof v === 'number' ? v : parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : (d == null ? 0 : d);
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function ceilTo(v, step) { return Math.ceil(v / step - 1e-9) * step; }

  function fluid(id) { return FLUIDS[id] || FLUIDS.water; }

  /* 필요 유량 L/min = kW × 60 ÷ (cp × rho × ΔT) */
  function flowLpm(kW, deltaT, fluidId) {
    var f = fluid(fluidId);
    var dT = num(deltaT, 0);
    if (!(kW > 0) || !(dT > 0)) return 0;
    return kW * 60 / (f.cp * f.rho * dT);
  }

  /* 총 흐름에서 ΔT 역산 K = kW × 60 ÷ (cp × rho × L/min) */
  function deltaTFromFlow(kW, lpm, fluidId) {
    var f = fluid(fluidId);
    if (!(kW > 0) || !(lpm > 0)) return 0;
    return kW * 60 / (f.cp * f.rho * lpm);
  }

  function pipeId(dn) {
    for (var i = 0; i < PIPES.length; i++) if (PIPES[i].dn === num(dn)) return PIPES[i].id;
    return PIPES[PIPES.length - 1].id;
  }

  /* 유속 m/s = (L/min ÷ 60000) ÷ 단면적 */
  function velocity(lpm, dn) {
    var d = pipeId(dn) / 1000;
    var area = Math.PI * d * d / 4;
    if (!(area > 0) || !(lpm > 0)) return 0;
    return (lpm / 60000) / area;
  }

  /* 주어진 유속에서 필요한 최소 호칭경 (권장 유속 이하) */
  function minPipeFor(lpm, limitMs) {
    var v = num(limitMs, 2.0);
    if (!(lpm > 0) || !(v > 0)) return PIPES[0].dn;
    var need = Math.sqrt(4 * (lpm / 60000) / (Math.PI * v)) * 1000;
    for (var i = 0; i < PIPES.length; i++) if (PIPES[i].id >= need) return PIPES[i].dn;
    return PIPES[PIPES.length - 1].dn;
  }

  /* Magnus 이슬점 ℃ */
  function dewPoint(t, rh) {
    var T = num(t, 27), R = clamp(num(rh, 45), 1, 100);
    var a = 17.27, b = 237.7;
    var g = Math.log(R / 100) + a * T / (b + T);
    return b * g / (a - g);
  }

  function ashraeClass(supply) {
    var s = num(supply, 0);
    for (var i = 0; i < ASHRAE.length; i++) if (s <= ASHRAE[i].max) return ASHRAE[i].id;
    return 'W45 초과';
  }

  function rackType(t) { return RACK_TYPES[t] || RACK_TYPES.air; }

  /* 입력 랙 목록 합계 */
  function rackTotals(rows) {
    var out = { itKW: 0, liquidKW: 0, airKW: 0, count: 0, perRack: [], maxRack: 0, maxName: '' };
    var list = rows || [];
    for (var i = 0; i < list.length; i++) {
      var r = list[i] || {};
      var type = rackType(r.type);
      var c = Math.max(0, Math.round(num(r.count, 1)));
      var kw = Math.max(0, num(r.kW, 0));
      var cap = num(r.capture, type.capture) / 100;
      var heat = c * kw;
      var liq = heat * clamp(cap, 0, 1);
      out.itKW += heat;
      out.liquidKW += liq;
      out.airKW += heat - liq;
      out.count += c;
      if (kw > out.maxRack) { out.maxRack = kw; out.maxName = r.name || ('랙 ' + (i + 1)); }
      out.perRack.push({
        name: r.name || ('랙 ' + (i + 1)), count: c, kW: kw, type: type.id,
        typeLabel: type.label, heatKW: heat, liquidKW: liq, airKW: heat - liq,
        capturePct: Math.round(clamp(cap, 0, 1) * 100)
      });
    }
    return out;
  }

  /* 냉각탑 물 사용량 L/h — 증발 + 블로다운 + 드리프트 */
  function towerWater(coolingLoadKW, mode, coc) {
    var m = mode === 'dry' ? 'dry' : (mode === 'hybrid' ? 'hybrid' : 'wet');
    var C = Math.max(1.2, num(coc, 3));
    if (!(coolingLoadKW > 0) || m === 'dry') return { evap: 0, blowdown: 0, drift: 0, total: 0, mode: m };
    var share = m === 'hybrid' ? 0.55 : 1;
    var evap = coolingLoadKW * share * 3600 / WATER_LATENT;
    var blowdown = evap / (C - 1);
    var drift = evap * 0.02;
    return { evap: evap, blowdown: blowdown, drift: drift, total: evap + blowdown + drift, mode: m };
  }

  /* 본 계산 */
  function compute(input) {
    var I = input || {};
    var t = rackTotals(I.racks);
    var dT = num(I.deltaT, 5);
    var fluidId = I.fluid || 'water';
    var flow = flowLpm(t.liquidKW, dT, fluidId);
    var cduFlow = Math.max(1, num(I.cduFlow, 1200));
    var cduBase = flow > 0 ? Math.ceil(flow / cduFlow - 1e-9) : 0;
    var cduRed = Math.max(0, Math.round(num(I.cduRedundancy, 1)));
    var cduCount = cduBase > 0 ? cduBase + cduRed : 0;
    var cduLoadPct = cduCount > 0 ? (flow / (cduCount * cduFlow)) * 100 : 0;

    var heatMargin = num(I.heatMargin, 10) / 100;
    var pumpPct = Math.max(0, num(I.pumpFactor, 4)) / 100;
    var fanPct = Math.max(0, num(I.fanFactor, 7)) / 100;
    var coolingLoad = t.itKW * (1 + heatMargin);
    var rt = coolingLoad / KW_PER_RT;

    var cop = Math.max(1.5, num(I.chillerCOP, 5));
    var freeShare = clamp(num(I.freeCooling, 30), 0, 100) / 100;
    var mechKW = (coolingLoad / cop) * (1 - freeShare);
    var freeKW = coolingLoad * 0.08 * freeShare;
    var pumpKW = t.liquidKW * pumpPct;
    var fanKW = t.airKW * fanPct;
    var lossKW = t.itKW * (num(I.lossFactor, 6) / 100);
    var coolingPower = mechKW + freeKW;
    var facilityKW = t.itKW + coolingPower + pumpKW + fanKW + lossKW;
    var pue = t.itKW > 0 ? facilityKW / t.itKW : 0;

    var pf = clamp(num(I.pf, 0.95), 0.5, 1);
    var upsMargin = num(I.upsMargin, 20) / 100;
    var kva = t.itKW > 0 ? (t.itKW / pf) * (1 + upsMargin) : 0;
    var facilityKVA = facilityKW / pf;

    var water = towerWater(coolingLoad, I.towerType || 'wet', I.coc);
    var wue = t.itKW > 0 ? water.total / t.itKW : 0;

    var roomT = num(I.roomT, 27), roomRH = num(I.roomRH, 45);
    var dew = dewPoint(roomT, roomRH);
    var supply = num(I.supplyTemp, 30);
    var v = velocity(flow, I.dn);

    var res = {
      version: VERSION,
      rackCount: t.count,
      rowCount: t.perRack.length,
      itKW: t.itKW,
      liquidKW: t.liquidKW,
      airKW: t.airKW,
      liquidShare: t.itKW > 0 ? (t.liquidKW / t.itKW) * 100 : 0,
      maxRackKW: t.maxRack,
      maxRackName: t.maxName,
      deltaT: dT,
      fluid: fluid(fluidId),
      flowLpm: flow,
      flowPerRack: t.count > 0 ? flow / t.count : 0,
      cduBase: cduBase,
      cduRedundancy: cduRed,
      cduCount: cduCount,
      cduLoadPct: cduLoadPct,
      coolingLoadKW: coolingLoad,
      rt: rt,
      mechKW: mechKW,
      freeKW: freeKW,
      coolingPowerKW: coolingPower,
      pumpKW: pumpKW,
      fanKW: fanKW,
      lossKW: lossKW,
      facilityKW: facilityKW,
      pue: pue,
      targetPUE: num(I.targetPUE, 1.25),
      kva: kva,
      facilityKVA: facilityKVA,
      water: water,
      wue: wue,
      dewPoint: dew,
      supplyTemp: supply,
      dewMargin: supply - dew,
      ashrae: ashraeClass(supply),
      velocity: v,
      dn: num(I.dn, 100),
      minDn: minPipeFor(flow, 2.0),
      perRack: t.perRack,
      heatMargin: num(I.heatMargin, 10),
      chillerCOP: cop,
      freeCooling: num(I.freeCooling, 30)
    };
    return res;
  }

  /* ΔT 민감도 (유량·CDU·공랭 잔여) */
  function sensitivity(input, list) {
    var I = input || {};
    var dts = list || [3, 5, 7, 9];
    var out = [];
    for (var i = 0; i < dts.length; i++) {
      var c = compute(Object.assign({}, I, { deltaT: dts[i] }));
      out.push({
        deltaT: dts[i],
        flowLpm: c.flowLpm,
        cduCount: c.cduCount,
        cduLoadPct: c.cduLoadPct,
        velocity: velocity(c.flowLpm, I.dn)
      });
    }
    return out;
  }

  /* 회수율 민감도 (액체 비율에 따른 PUE·공랭 잔여) */
  function captureSensitivity(input, list) {
    var I = input || {};
    var pcts = list || [50, 65, 75, 85, 95];
    var out = [];
    for (var i = 0; i < pcts.length; i++) {
      var p = pcts[i];
      var rr = (I.racks || []).map(function (r) {
        var t = rackType(r.type);
        var cap = t.id === 'imm' ? Math.max(p, 90) : p;
        return Object.assign({}, r, { capture: cap });
      });
      var c = compute(Object.assign({}, I, { racks: rr }));
      out.push({ capturePct: p, liquidKW: c.liquidKW, airKW: c.airKW, flowLpm: c.flowLpm, pue: c.pue });
    }
    return out;
  }

  /* 판정 — 적합·주의·부적합 */
  function judge(res) {
    var f = [];
    var I = res || {};
    function add(level, key, text, detail) { f.push({ level: level, key: key, text: text, detail: detail || '' }); }

    /* 결로 */
    if (I.dewMargin <= 0) add('bad', 'dew', '공급 수온이 실내 이슬점 이하 — 배관·매니폴드 결로로 누수·부식 위험', '이슬점 ' + I.dewPoint.toFixed(1) + '℃ · 공급 ' + I.supplyTemp + '℃');
    else if (I.dewMargin < 3) add('warn', 'dew', '이슬점과 공급 수온 차 3℃ 미만 — 단열재 두께와 결로 센서를 확인해야 함', '여유 ' + I.dewMargin.toFixed(1) + '℃');
    else add('ok', 'dew', '이슬점 여유 확보 — 비단열 구간 없이 운전 가능', '여유 ' + I.dewMargin.toFixed(1) + '℃');

    /* 유속 */
    if (I.velocity > 3.0) add('bad', 'vel', '배관 유속 3.0m/s 초과 — 소음·에로전·수격 진동 위험, 호칭경을 키워야 함', I.velocity.toFixed(2) + 'm/s · 권장 ' + I.minDn + 'A 이상');
    else if (I.velocity > 2.5) add('warn', 'vel', '배관 유속 2.5m/s 초과 — 소음과 압력손실이 커짐', I.velocity.toFixed(2) + 'm/s');
    else if (I.velocity > 0 && I.velocity < 0.6) add('warn', 'vel', '배관 유속 0.6m/s 미만 — 관저 침전과 온도 성층 위험', I.velocity.toFixed(2) + 'm/s');
    else if (I.velocity > 0) add('ok', 'vel', '배관 유속 권장 범위 안', I.velocity.toFixed(2) + 'm/s');

    /* ΔT */
    if (I.deltaT > 0 && I.deltaT < 3) add('warn', 'dt', '액체 ΔT 3K 미만 — 유량이 커져 펌프 동력과 배관 사이즈가 불필요하게 커짐', I.deltaT + 'K');
    else if (I.deltaT > 8) add('warn', 'dt', '액체 ΔT 8K 초과 — 랙 간 분배 불균일과 공급 온도 편차가 커짐', I.deltaT + 'K');

    /* 랙 열밀도 */
    var badRack = [], warnRack = [];
    (I.perRack || []).forEach(function (r) {
      var ty = rackType(r.type);
      if (r.kW > ty.max) badRack.push(r.name + ' ' + r.kW + 'kW(' + ty.label + ')');
      else if (r.kW > ty.warn) warnRack.push(r.name + ' ' + r.kW + 'kW(' + ty.label + ')');
    });
    if (badRack.length) add('bad', 'density', '냉각 방식 한계를 넘는 랙이 있음 — 액체냉각 전환 또는 랙 분할 필요', badRack.slice(0, 3).join(' · '));
    else if (warnRack.length) add('warn', 'density', '냉각 방식 권장 열밀도를 넘는 랙이 있음 — 국소 과열과 팬 소음 확인', warnRack.slice(0, 3).join(' · '));
    else if ((I.perRack || []).length) add('ok', 'density', '모든 랙이 냉각 방식 권장 열밀도 안', '최대 ' + I.maxRackKW + 'kW');

    /* 액체 회수율 */
    if (I.itKW > 0 && I.maxRackKW > 40 && I.liquidShare < 60) add('bad', 'share', '40kW 초과 랙이 있는데 액체 회수율 60% 미만 — 공랭으로 잔열을 감당할 수 없음', '회수율 ' + I.liquidShare.toFixed(0) + '%');
    else if (I.itKW > 0 && I.liquidShare < 40) add('warn', 'share', '액체 회수율 40% 미만 — 공랭 부하가 커져 PUE 개선 폭이 작음', '회수율 ' + I.liquidShare.toFixed(0) + '%');

    /* CDU 여유 */
    if (I.cduCount > 0 && I.cduLoadPct > 95) add('warn', 'cdu', 'CDU 부하율 95% 초과 — 예비 1대 포함 운전에서도 여유가 없음', '부하율 ' + I.cduLoadPct.toFixed(1) + '%');
    else if (I.cduCount > 0 && I.cduLoadPct < 25 && I.cduBase > 0) add('warn', 'cdu', 'CDU 부하율 25% 미만 — 대수가 과다해 저부하 운전 효율이 나쁨', '부하율 ' + I.cduLoadPct.toFixed(1) + '%');
    else if (I.cduCount > 0) add('ok', 'cdu', 'CDU 대수와 예비 구성 적정', I.cduCount + '대 · 부하율 ' + I.cduLoadPct.toFixed(1) + '%');

    /* PUE */
    if (I.pue > I.targetPUE + 0.2) add('bad', 'pue', 'PUE가 목표를 0.2 이상 초과 — 냉각 방식·자연냉각·전원 효율을 다시 봐야 함', 'PUE ' + I.pue.toFixed(2) + ' / 목표 ' + I.targetPUE);
    else if (I.pue > I.targetPUE) add('warn', 'pue', 'PUE가 목표를 넘음 — 자연냉각 비율과 냉동기 COP를 올릴 여지 확인', 'PUE ' + I.pue.toFixed(2) + ' / 목표 ' + I.targetPUE);
    else add('ok', 'pue', 'PUE 목표 달성', 'PUE ' + I.pue.toFixed(2) + ' / 목표 ' + I.targetPUE);

    /* 수온 등급 */
    if (I.supplyTemp > 45) add('bad', 'class', '공급 수온 45℃ 초과 — ASHRAE 액체냉각 등급 밖', I.supplyTemp + '℃');
    else if (I.supplyTemp > 40) add('warn', 'class', '공급 수온 W40 초과 — 서버 유입 온도 상한과 부품 수명 확인', I.ashrae + ' · ' + I.supplyTemp + '℃');

    /* 물 */
    if (I.wue > 3.0) add('warn', 'wue', 'WUE 3.0 L/kWh 초과 — 블로다운·드리프트 손실이 큼', 'WUE ' + I.wue.toFixed(2));

    var worst = 'ok';
    f.forEach(function (x) { if (x.level === 'bad') worst = 'bad'; else if (x.level === 'warn' && worst !== 'bad') worst = 'warn'; });
    return { level: worst, findings: f };
  }

  var LEVEL_LABEL = { ok: '적합', warn: '주의', bad: '부적합' };

  /* 프리셋 */
  var PRESETS = [
    {
      id: 'ai-train', label: 'AI 학습랙', sub: '40kW · D2C',
      v: {
        racks: [{ name: 'GPU 랙 A', count: 8, kW: 40, type: 'dtc' }, { name: '네트워크 랙', count: 2, kW: 8, type: 'air' }],
        deltaT: 5, fluid: 'water', supplyTemp: 32, roomT: 27, roomRH: 45,
        cduFlow: 1200, cduRedundancy: 1, chillerCOP: 5.2, freeCooling: 45,
        pumpFactor: 4, fanFactor: 7, lossFactor: 6, heatMargin: 10, pf: 0.95, upsMargin: 20,
        towerType: 'wet', coc: 3, targetPUE: 1.30, dn: 100
      }
    },
    {
      id: 'hpc', label: 'HPC·침지랙', sub: '80kW · 침지',
      v: {
        racks: [{ name: '침지 랙', count: 6, kW: 80, type: 'imm' }, { name: '스토리지 랙', count: 4, kW: 12, type: 'air' }],
        deltaT: 6, fluid: 'pg25', supplyTemp: 38, roomT: 27, roomRH: 40,
        cduFlow: 1500, cduRedundancy: 1, chillerCOP: 4.8, freeCooling: 60,
        pumpFactor: 5, fanFactor: 8, lossFactor: 5, heatMargin: 12, pf: 0.95, upsMargin: 25,
        towerType: 'hybrid', coc: 4, targetPUE: 1.20, dn: 125
      }
    },
    {
      id: 'legacy', label: '기존 IDC 증설', sub: '8kW · 공랭',
      v: {
        racks: [{ name: '기존 랙', count: 40, kW: 8, type: 'air' }, { name: '증설 랙', count: 12, kW: 18, type: 'air' }],
        deltaT: 5, fluid: 'water', supplyTemp: 30, roomT: 26, roomRH: 50,
        cduFlow: 1200, cduRedundancy: 1, chillerCOP: 4.2, freeCooling: 20,
        pumpFactor: 4, fanFactor: 9, lossFactor: 7, heatMargin: 10, pf: 0.92, upsMargin: 20,
        towerType: 'wet', coc: 3, targetPUE: 1.45, dn: 100
      }
    },
    {
      id: 'edge', label: '엣지·마이크로', sub: '15kW · 밀폐',
      v: {
        racks: [{ name: '엣지 랙', count: 3, kW: 15, type: 'dtc' }],
        deltaT: 4, fluid: 'pg25', supplyTemp: 34, roomT: 28, roomRH: 45,
        cduFlow: 400, cduRedundancy: 1, chillerCOP: 4.0, freeCooling: 55,
        pumpFactor: 4, fanFactor: 6, lossFactor: 8, heatMargin: 10, pf: 0.95, upsMargin: 20,
        towerType: 'dry', coc: 3, targetPUE: 1.3, dn: 50
      }
    },
    {
      id: 'dense', label: '과밀 검증', sub: '랙 밀도 초과',
      v: {
        racks: [{ name: '고밀도 랙', count: 10, kW: 55, type: 'air' }, { name: '추론 랙', count: 4, kW: 30, type: 'dtc' }],
        deltaT: 5, fluid: 'water', supplyTemp: 30, roomT: 27, roomRH: 45,
        cduFlow: 1200, cduRedundancy: 1, chillerCOP: 4.5, freeCooling: 30,
        pumpFactor: 4, fanFactor: 7, lossFactor: 6, heatMargin: 10, pf: 0.95, upsMargin: 20,
        towerType: 'wet', coc: 3, targetPUE: 1.25, dn: 80
      }
    }
  ];

  return {
    VERSION: VERSION, FLUIDS: FLUIDS, RACK_TYPES: RACK_TYPES, PIPES: PIPES, ASHRAE: ASHRAE,
    PRESETS: PRESETS, LEVEL_LABEL: LEVEL_LABEL,
    num: num, clamp: clamp, ceilTo: ceilTo, fluid: fluid,
    flowLpm: flowLpm, deltaTFromFlow: deltaTFromFlow, velocity: velocity, minPipeFor: minPipeFor, pipeId: pipeId,
    dewPoint: dewPoint, ashraeClass: ashraeClass, rackType: rackType, rackTotals: rackTotals,
    towerWater: towerWater, compute: compute, judge: judge,
    sensitivity: sensitivity, captureSensitivity: captureSensitivity
  };
});
