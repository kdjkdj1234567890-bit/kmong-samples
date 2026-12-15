/* SolarESS Profit Guard — 태양광·ESS SMP/REC 정산·C-rate 충방전 수익 검증 엔진
   브라우저와 QuickJS 양쪽에서 동작하는 순수 로직 (서버 전송 없음)
   기준: REC 1건 = 1MWh = 1,000kWh 발급 × 가중치(건축물·수상 1.5 등),
         계통한계가격(SMP) 원/kWh, 출력제어(커테일먼트) 손실, ESS 왕복효율·C-rate·일일 사이클
   ※ SMP·REC 단가·가중치는 입찰과 정책으로 매달 바뀌므로 여기 값은 검증 참고치다 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SOLAR = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';

  var LEVEL_LABEL = { ok: '적정', warn: '주의', bad: '적자' };

  /* REC 가중치 빠른 선택 (설비 유형별 대표값) */
  var WEIGHT_PRESETS = [
    { v: 1.0, label: '일반부지' },
    { v: 1.2, label: '유휴부지' },
    { v: 1.5, label: '건축물·수상' }
  ];

  /* ESS 충전 전력 출처 */
  var CHARGE_SOURCES = {
    surplus: { id: 'surplus', label: '출력제어 잉여전력', note: '버려지던 전력을 충전 — 충전단가 0, 충전량은 출력제어 손실량까지' },
    grid: { id: 'grid', label: '계통·판매전력', note: '충전량만큼 SMP 판매를 포기하거나 계통에서 충전 — 충전단가 SMP' }
  };

  /* 판정 임계값 */
  var TH = {
    marginOk: 20,          /* 월 순수익률 이 값 이상이면 적정 */
    marginWarn: 8,
    curtailWarn: 10, curtailBad: 20,
    cRateWarn: 0.5, cRateBad: 1.0,
    fixedRatioWarn: 70, fixedRatioBad: 90,
    loanRatioWarn: 35,
    perKwWarn: 8000,
    spreadWarn: 25,
    bepHardHeadroom: 12,
    degradeYellow: 10,
    essShareWarn: 3
  };

  function num(v, d) {
    if (typeof v === 'number') return isFinite(v) ? v : (d == null ? 0 : d);
    var s = String(v == null ? '' : v).replace(/,/g, '').replace(/[^0-9.\-]/g, '');
    var n = parseFloat(s);
    return isFinite(n) ? n : (d == null ? 0 : d);
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function pctOf(a, b) { return b > 0 ? (a / b) * 100 : 0; }
  function roundTo(v, unit) {
    var u = num(unit, 1);
    if (!(u > 0)) return Math.round(v);
    return Math.round(v / u) * u;
  }
  function chargeSource(id) { return CHARGE_SOURCES[id] || CHARGE_SOURCES.surplus; }

  /* 연차 열화 계수 — 1년차는 신규(열화 없음), 2년차부터 연 열화율만큼 누적 */
  function degradeFactor(degradationPct, year) {
    var r = clamp(num(degradationPct, 0), 0, 5) / 100;
    var y = Math.max(1, Math.round(num(year, 1)));
    return Math.pow(1 - r, y - 1);
  }

  /* ── 입력 정규화 ── */
  function normInput(input) {
    var I = input || {};
    var e = I.ess || {};
    var f = I.fixed || {};
    return {
      capacityKw: Math.max(0, num(I.capacityKw, 0)),
      dailyHours: Math.max(0, num(I.dailyHours, 0)),
      days: clamp(Math.round(num(I.days, 30)), 1, 366),
      curtailPct: clamp(num(I.curtailPct, 0), 0, 100),
      degradationPct: clamp(num(I.degradationPct, 0), 0, 5),
      year: clamp(Math.round(num(I.year, 1)), 1, 40),
      smp: Math.max(0, num(I.smp, 0)),
      recPrice: Math.max(0, num(I.recPrice, 0)),
      recWeight: Math.max(0, num(I.recWeight, 0)),
      ess: {
        on: e.on == null ? false : !!e.on,
        capacityKwh: Math.max(0, num(e.capacityKwh, 0)),
        rtePct: clamp(num(e.rtePct, 88), 10, 100),
        cRate: clamp(num(e.cRate, 0.5), 0.05, 4),
        cycles: clamp(num(e.cycles, 1), 0, 12),
        premium: Math.max(0, num(e.premium, 0)),
        recWeight: Math.max(0, num(e.recWeight, 0)),
        omMonthly: Math.max(0, num(e.omMonthly, 0)),
        insuranceMonthly: Math.max(0, num(e.insuranceMonthly, 0)),
        chargeSource: chargeSource(e.chargeSource).id
      },
      fixed: {
        leaseMonthly: Math.max(0, num(f.leaseMonthly, 0)),
        omMonthly: Math.max(0, num(f.omMonthly, 0)),
        loanMonthly: Math.max(0, num(f.loanMonthly, 0)),
        inverterMonthly: Math.max(0, num(f.inverterMonthly, 0))
      }
    };
  }

  /* ── ESS 충방전·수익 ──
     방전량 = 충전량 × 왕복효율. 방전 판매단가 = SMP + 피크 차익(프리미엄).
     충전단가: 출력제어 잉여전력 0원 / 계통·판매전력 SMP (판매 포기분) */
  function essCalc(inp, curtailedKwh, soldKwh) {
    var e = inp.ess;
    var out = {
      on: e.on, capacityKwh: e.capacityKwh, cRate: e.cRate,
      cycles: 0, cyclesRequested: e.cycles,
      cycleCapByRate: 0, powerKw: 0, durationH: 0,
      chargeKwh: 0, dischargeKwh: 0, lossKwh: 0, rte: e.rtePct / 100,
      premium: e.premium, peakPrice: inp.smp + e.premium,
      chargePrice: e.chargeSource === 'surplus' ? 0 : inp.smp,
      chargeAvailable: 0, chargeNeed: 0, fillRatePct: 0, limitedByCurtail: false,
      arbRevenue: 0, chargeCost: 0, recIssued: 0, recRevenue: 0,
      om: 0, insurance: 0, profit: 0,
      chargeSource: e.chargeSource,
      genSharePct: 0, curtailRecoverPct: 0
    };
    if (!e.on) return out;

    /* C-rate 제한: 충전·방전 각 1/C 시간이 걸리므로 하루 최대 12×C 사이클 */
    out.cycleCapByRate = 12 * e.cRate;
    out.cycles = Math.min(e.cycles, out.cycleCapByRate);
    out.powerKw = e.capacityKwh * e.cRate;
    out.durationH = e.cRate > 0 ? 1 / e.cRate : 0;

    var targetDischarge = e.capacityKwh * out.cycles * inp.days;
    out.chargeNeed = out.rte > 0 ? targetDischarge / out.rte : 0;

    if (e.chargeSource === 'surplus') {
      out.chargeAvailable = Math.max(0, curtailedKwh);
      out.chargeKwh = Math.min(out.chargeNeed, out.chargeAvailable);
      out.limitedByCurtail = out.chargeKwh < out.chargeNeed - 0.5;
      out.fillRatePct = pctOf(out.chargeKwh, out.chargeNeed);
    } else {
      out.chargeAvailable = out.chargeNeed;
      out.chargeKwh = out.chargeNeed;
      out.fillRatePct = 100;
    }
    out.dischargeKwh = out.chargeKwh * out.rte;
    out.lossKwh = out.chargeKwh - out.dischargeKwh;
    out.chargeCost = out.chargeKwh * out.chargePrice;

    out.arbRevenue = out.dischargeKwh * out.peakPrice;
    out.recIssued = out.dischargeKwh / 1000 * e.recWeight;
    out.recRevenue = out.recIssued * inp.recPrice;
    out.om = e.omMonthly;
    out.insurance = e.insuranceMonthly;
    out.profit = out.arbRevenue + out.recRevenue - out.chargeCost - out.om - out.insurance;

    out.genSharePct = pctOf(out.chargeKwh, soldKwh);
    out.curtailRecoverPct = curtailedKwh > 0 ? pctOf(out.chargeKwh, curtailedKwh) : 0;
    return out;
  }

  /* ── 본 계산 ── */
  function compute(input) {
    var inp = normInput(input);
    var degrade = degradeFactor(inp.degradationPct, inp.year);

    var grossMonthly = inp.capacityKw * inp.dailyHours * inp.days;
    var genDeg = grossMonthly * degrade;
    var curtailed = genDeg * inp.curtailPct / 100;
    var sold = genDeg - curtailed;

    /* 연간은 365일 기준 환산 */
    var grossAnnual = inp.capacityKw * inp.dailyHours * 365 * degrade;
    var soldAnnual = grossAnnual * (1 - inp.curtailPct / 100);

    var smpRevenue = sold * inp.smp;
    var recIssued = sold / 1000 * inp.recWeight;
    var recRevenue = recIssued * inp.recPrice;

    var ess = essCalc(inp, curtailed, sold);

    var revenue = {
      smp: smpRevenue,
      rec: recRevenue,
      essArb: ess.arbRevenue,
      essRec: ess.recRevenue,
      total: 0, totalAnnual: 0,
      shareSmp: 0, shareRec: 0, shareEss: 0
    };
    revenue.total = revenue.smp + revenue.rec + revenue.essArb + revenue.essRec;
    revenue.totalAnnual = revenue.total * 12;
    revenue.shareSmp = pctOf(revenue.smp, revenue.total);
    revenue.shareRec = pctOf(revenue.rec + revenue.essRec, revenue.total);
    revenue.shareEss = pctOf(revenue.essArb, revenue.total);

    var cost = {
      charge: ess.chargeCost,
      essOm: ess.on ? ess.om : 0,
      essInsurance: ess.on ? ess.insurance : 0,
      lease: inp.fixed.leaseMonthly,
      om: inp.fixed.omMonthly,
      loan: inp.fixed.loanMonthly,
      inverter: inp.fixed.inverterMonthly
    };
    cost.essTotal = cost.essOm + cost.essInsurance;
    cost.otherTotal = cost.lease + cost.om + cost.loan + cost.inverter;
    cost.total = cost.charge + cost.essTotal + cost.otherTotal;

    var net = revenue.total - cost.total;
    var marginPct = pctOf(net, revenue.total);

    /* 손익분기: 순수익 0이 되는 SMP 단가 / REC 가격 */
    var smpCoeff = sold + ess.dischargeKwh - ess.chargeKwh;      /* SMP에 비례하는 순매출 계수 */
    var recCoeff = recIssued + ess.recIssued;                    /* REC 가격에 비례하는 발급량 */
    var fixedOnly = cost.essTotal + cost.otherTotal;             /* SMP·REC·ESS 판매단가와 무관한 비용 */
    var premiumPart = ess.dischargeKwh * ess.premium;
    var smpBep = smpCoeff > 0 ? (fixedOnly - recCoeff * inp.recPrice - premiumPart) / smpCoeff : 0;
    var recBep = recCoeff > 0 ? (fixedOnly - smpCoeff * inp.smp - premiumPart) / recCoeff : 0;
    var smpHeadroomPct = inp.smp > 0 ? (inp.smp - smpBep) / inp.smp * 100 : 0;
    var recHeadroomPct = inp.recPrice > 0 ? (inp.recPrice - recBep) / inp.recPrice * 100 : 0;
    var attainPct = cost.total > 0 ? revenue.total / cost.total * 100 : (revenue.total > 0 ? 100 : 0);

    return {
      version: VERSION,
      inputs: inp,
      gen: {
        degrade: degrade,
        grossMonthly: grossMonthly,
        genMonthly: genDeg,
        curtailedMonthly: curtailed,
        soldMonthly: sold,
        soldAnnual: soldAnnual,
        grossAnnual: grossAnnual,
        lossPct: inp.curtailPct,
        monthDays: inp.days
      },
      smp: { price: inp.smp, revenue: smpRevenue, annual: smpRevenue * 12 },
      rec: {
        weight: inp.recWeight, price: inp.recPrice,
        issuedMonthly: recIssued, revenue: recRevenue, annual: recRevenue * 12
      },
      ess: ess,
      revenue: revenue,
      cost: cost,
      profit: {
        monthly: net, annual: net * 12, marginPct: marginPct,
        perKwMonthly: inp.capacityKw > 0 ? net / inp.capacityKw : 0,
        perKwhMonthly: soldAnnual > 0 ? net / (soldAnnual / 12) : 0,
        fixedRatioPct: pctOf(cost.total, revenue.total),
        loanRatioPct: pctOf(cost.loan, revenue.total),
        essMonthly: ess.profit,
        essSharePct: pctOf(ess.profit, revenue.total)
      },
      bep: {
        attainPct: attainPct, smpPrice: smpBep, recPrice: recBep,
        smpHeadroomPct: smpHeadroomPct, recHeadroomPct: recHeadroomPct,
        gapMonthly: net, fixedOnly: fixedOnly, smpCoeff: smpCoeff, recCoeff: recCoeff
      },
      thresholds: TH
    };
  }

  /* ── 진단 ── */
  function judge(res) {
    var R = res || {};
    var f = [];
    var P = R.profit || {};
    var C = R.cost || {};
    var E = R.ess || {};
    var G = R.gen || {};
    var B = R.bep || {};
    var inp = R.inputs || normInput({});
    var th = R.thresholds || TH;
    function add(level, key, text, detail) { f.push({ level: level, key: key, text: text, detail: detail || '' }); }
    function won(v) { return Math.round(v).toLocaleString('ko-KR'); }

    /* 1. 월 손익 */
    if ((R.revenue.total || 0) <= 0) {
      add('warn', 'profit', '매출이 0으로 계산됩니다 — 설비용량·발전시간·단가를 입력하세요', '월 판매전력 ' + won(G.soldMonthly || 0) + 'kWh');
    } else if ((P.monthly || 0) < 0) {
      add('bad', 'profit', '월 순수익 ' + won(P.monthly) + '원 적자 — 이 조건으로는 매달 손실이 쌓입니다',
        '매출 ' + won(R.revenue.total) + '원 · 비용 ' + won(C.total) + '원 · 연 환산 ' + won(P.annual) + '원');
    } else if ((P.marginPct || 0) < th.marginWarn) {
      add('warn', 'profit', '월 순수익 ' + won(P.monthly) + '원이지만 수익률 ' + (P.marginPct || 0).toFixed(1) + '% — 고정비가 매출을 거의 다 먹습니다',
        '매출 ' + won(R.revenue.total) + '원 · 비용 ' + won(C.total) + '원');
    } else if ((P.marginPct || 0) < th.marginOk) {
      add('warn', 'profit', '월 순수익률 ' + (P.marginPct || 0).toFixed(1) + '% — 완충 여력이 얇습니다',
        '월 순수익 ' + won(P.monthly) + '원 · 1kW당 ' + won(P.perKwMonthly) + '원');
    } else {
      add('ok', 'profit', '월 순수익 ' + won(P.monthly) + '원 · 수익률 ' + (P.marginPct || 0).toFixed(1) + '% — 운영 가능한 구간',
        '1kW당 월 ' + won(P.perKwMonthly) + '원 · 연 환산 ' + won(P.annual) + '원');
    }

    /* 2. 출력제어(커테일먼트) */
    var curtail = G.lossPct || 0;
    var lostKwh = G.curtailedMonthly || 0;
    var lostWon = lostKwh * ((R.smp.price || 0) + (E.on ? E.premium : 0));
    if (curtail >= th.curtailBad) {
      add('bad', 'curtail', '출력제어로 월 ' + won(lostKwh) + 'kWh(' + curtail.toFixed(1) + '%)를 버리는 중 — 수익이 그대로 사라집니다',
        E.on ? 'ESS로 ' + won(E.chargeKwh) + 'kWh 회수 · 남은 ' + won(Math.max(0, lostKwh - E.chargeKwh)) + 'kWh 손실'
             : 'ESS 연계로 회수하거나 발전사업자 협의 대상');
    } else if (curtail >= th.curtailWarn) {
      add('warn', 'curtail', '출력제어 손실 ' + curtail.toFixed(1) + '% — 월 ' + won(lostKwh) + 'kWh가 정산에서 빠집니다',
        '판매 기준 ' + won(lostWon) + '원 상당' + (E.on ? ' · ESS 회수 ' + won(E.chargeKwh) + 'kWh' : ''));
    } else if (curtail > 0) {
      add('ok', 'curtail', '출력제어 손실 ' + curtail.toFixed(1) + '% — 월 ' + won(lostKwh) + 'kWh',
        '판매 기준 ' + won(lostWon) + '원 상당');
    } else {
      add('ok', 'curtail', '출력제어 손실 없음 — 발전량 전량 판매', '월 ' + won(G.soldMonthly) + 'kWh 정산');
    }

    /* 3. ESS 연계 */
    if (!E.on) {
      if (curtail >= th.curtailWarn) {
        add('warn', 'ess', 'ESS 미연계 — 버리는 전력을 ESS로 옮기면 회수 여지가 있습니다',
          'ESS 용량·사이클을 넣으면 회수량과 손익을 계산합니다');
      } else {
        add('ok', 'ess', 'ESS 미연계 — 발전 판매만으로 정산', 'SMP 매출 비중 ' + (R.revenue.shareSmp || 0).toFixed(0) + '%');
      }
    } else {
      if (E.cRate > th.cRateBad) {
        add('bad', 'crate', 'C-rate ' + E.cRate.toFixed(2) + 'C — 1.0C 초과는 배터리 수명이 급격히 줄어듭니다',
          '권장 0.5C 이하 · 방전 출력 ' + won(E.powerKw) + 'kW');
      } else if (E.cRate > th.cRateWarn) {
        add('warn', 'crate', 'C-rate ' + E.cRate.toFixed(2) + 'C — 0.5C를 넘으면 수명·보증 조건을 확인해야 합니다',
          '방전 출력 ' + won(E.powerKw) + 'kW · 지속 ' + E.durationH.toFixed(1) + '시간');
      } else {
        add('ok', 'crate', 'C-rate ' + E.cRate.toFixed(2) + 'C — 수명에 무리 없는 구간',
          '방전 출력 ' + won(E.powerKw) + 'kW · ' + E.durationH.toFixed(1) + '시간 지속');
      }
      if (E.limitedByCurtail) {
        add('warn', 'essfill', '출력제어 잉여전력이 모자라 ESS 충전 목표의 ' + (E.fillRatePct || 0).toFixed(0) + '%만 채워집니다',
          '충전 필요 ' + won(E.chargeNeed) + 'kWh · 가용 ' + won(E.chargeAvailable) + 'kWh');
      }
      if (E.profit < 0) {
        add('warn', 'essnet', 'ESS 연계가 월 ' + won(E.profit) + '원 손실 — 방전단가로 충전단가와 효율손실을 못 덮습니다',
          '충전 ' + won(E.chargeKwh) + 'kWh × ' + won(E.chargePrice) + '원 · 방전 ' + won(E.dischargeKwh) + 'kWh × ' + won(E.peakPrice) + '원');
      } else if (E.premium < th.spreadWarn && E.chargePrice > 0) {
        add('warn', 'essnet', 'ESS 차익 ' + won(E.premium) + '원/kWh — 왕복효율 ' + (E.rte * 100).toFixed(0) + '% 손실을 감안하면 얇습니다',
          'ESS 순기여 월 ' + won(E.profit) + '원');
      } else {
        add('ok', 'essnet', 'ESS 순기여 월 ' + won(E.profit) + '원 — 방전 ' + won(E.dischargeKwh) + 'kWh · 효율손실 ' + won(E.lossKwh) + 'kWh',
          '충전 ' + chargeSource(E.chargeSource).label + ' · ' + E.cycles.toFixed(2) + '사이클/일 · ESS REC ' + won(E.recRevenue) + '원');
      }
    }

    /* 4. SMP 하락 여유 */
    if (B.smpCoeff <= 0) {
      add('warn', 'smp', '충전량이 판매량보다 많아 SMP가 오를수록 손실이 커지는 구조입니다', '순매출 계수 ' + won(B.smpCoeff) + 'kWh');
    } else if (B.smpPrice <= 0) {
      add('ok', 'smp', 'SMP가 0원이 되어도 본전 — REC 수익만으로 고정비를 덮습니다',
        '현재 SMP ' + won(R.smp.price) + '원 · REC 매출 ' + won(R.revenue.rec + R.revenue.essRec) + '원');
    } else if ((B.smpHeadroomPct || 0) < 0) {
      add('bad', 'smp', '지금 SMP ' + won(R.smp.price) + '원으로도 손익분기 아래 — SMP가 ' + won(B.smpPrice) + '원은 되어야 본전',
        '손익분기 SMP ' + won(B.smpPrice) + '원/kWh · 부족 ' + won(-(P.monthly || 0)) + '원/월');
    } else if ((B.smpHeadroomPct || 0) < th.bepHardHeadroom) {
      add('warn', 'smp', 'SMP가 ' + won(B.smpPrice) + '원 밑으로 내려가면 적자 — 하락 여유 ' + B.smpHeadroomPct.toFixed(1) + '%뿐',
        '현재 SMP ' + won(R.smp.price) + '원 · 손익분기 SMP ' + won(B.smpPrice) + '원');
    } else {
      add('ok', 'smp', 'SMP가 ' + won(B.smpPrice) + '원까지 내려가도 본전 — 하락 여유 ' + B.smpHeadroomPct.toFixed(1) + '%',
        '현재 SMP ' + won(R.smp.price) + '원/kWh');
    }

    /* 5. REC 가격·가중치 */
    if (R.rec.weight <= 0) {
      add('warn', 'rec', 'REC 가중치 0 — 인증서 수익이 없는 SMP 단독 정산 구조', '매출 비중 SMP ' + (R.revenue.shareSmp || 0).toFixed(0) + '%');
    } else if (B.recCoeff <= 0) {
      add('warn', 'rec', 'REC 발급량이 0 — 가중치와 발전량을 확인하세요', '가중치 ' + R.rec.weight.toFixed(2));
    } else if (B.recPrice <= 0) {
      add('ok', 'rec', 'REC가 0원이 되어도 본전 — SMP 판매만으로 고정비를 덮습니다',
        '발급 ' + R.rec.issuedMonthly.toFixed(1) + ' REC/월 · 현재 ' + won(R.rec.price) + '원');
    } else {
      var recHead = B.recHeadroomPct;
      if (recHead < 0) {
        add('bad', 'rec', 'REC ' + won(R.rec.price) + '원으로는 손익분기 아래 — ' + won(B.recPrice) + '원은 되어야 본전',
          '가중치 ' + R.rec.weight.toFixed(2) + ' · 발급 ' + R.rec.issuedMonthly.toFixed(1) + 'REC/월');
      } else if (recHead < th.bepHardHeadroom) {
        add('warn', 'rec', 'REC가 ' + won(B.recPrice) + '원 밑으로 떨어지면 적자 — 여유 ' + recHead.toFixed(1) + '%',
          '현재 REC ' + won(R.rec.price) + '원 · 가중치 ' + R.rec.weight.toFixed(2));
      } else {
        add('ok', 'rec', 'REC ' + won(R.rec.price) + '원 · 발급 ' + R.rec.issuedMonthly.toFixed(1) + 'REC/월',
          'REC 매출 비중 ' + (R.revenue.shareRec || 0).toFixed(0) + '% · 손익분기 REC ' + won(B.recPrice) + '원');
      }
    }

    /* 6. 고정비·금융비 */
    var fixedRatio = P.fixedRatioPct || 0;
    if (fixedRatio >= th.fixedRatioBad && (P.monthly || 0) < 0) {
      add('bad', 'fixed', '고정비·금융비가 매출의 ' + fixedRatio.toFixed(0) + '% — 남는 게 없습니다', '비용 합계 ' + won(C.total) + '원/월');
    } else if (fixedRatio >= th.fixedRatioWarn) {
      add('warn', 'fixed', '고정비·금융비 비중 ' + fixedRatio.toFixed(0) + '% — 매출이 조금만 흔들려도 적자로 넘어갑니다', '비용 합계 ' + won(C.total) + '원/월');
    } else if ((P.loanRatioPct || 0) >= th.loanRatioWarn) {
      add('warn', 'fixed', '대출 원리금이 매출의 ' + P.loanRatioPct.toFixed(0) + '% — 금리 변동에 취약합니다', '원리금 ' + won(C.loan) + '원/월');
    } else {
      add('ok', 'fixed', '고정비·금융비 비중 ' + fixedRatio.toFixed(0) + '% — 버틸 여력 있음',
        '임대 ' + won(C.lease) + ' · O&M ' + won(C.om) + ' · 원리금 ' + won(C.loan) + ' · 적립 ' + won(C.inverter));
    }

    /* 7. 규모당 수익 */
    if (inp.capacityKw > 0) {
      var perKw = P.perKwMonthly || 0;
      if (perKw < 0) {
        add('bad', 'unit', '1kW당 월 ' + won(perKw) + '원 — 설비를 돌릴수록 손실', '설비 ' + won(inp.capacityKw) + 'kW');
      } else if (perKw < th.perKwWarn) {
        add('warn', 'unit', '1kW당 월 순수익 ' + won(perKw) + '원 — 8,000원 아래는 관리 여력이 부족합니다', '설비 ' + won(inp.capacityKw) + 'kW');
      } else {
        add('ok', 'unit', '1kW당 월 순수익 ' + won(perKw) + '원', '설비 ' + won(inp.capacityKw) + 'kW · 수익률 ' + (P.marginPct || 0).toFixed(0) + '%');
      }
    } else {
      add('warn', 'unit', '설비용량이 0 — 발전량이 계산되지 않습니다', '설비용량을 입력하세요');
    }

    /* 8. 열화 */
    var degradeLoss = (1 - (G.degrade || 1)) * 100;
    if (degradeLoss >= th.degradeYellow) {
      add('warn', 'degrade', inp.year + '년차 — 열화로 발전량이 ' + degradeLoss.toFixed(1) + '% 줄어든 상태',
        '연 ' + inp.degradationPct.toFixed(2) + '% · 열화계수 ' + (G.degrade || 1).toFixed(4));
    } else if (degradeLoss > 0) {
      add('ok', 'degrade', inp.year + '년차 — 열화 누적 ' + degradeLoss.toFixed(2) + '%', '열화계수 ' + (G.degrade || 1).toFixed(4));
    } else {
      add('ok', 'degrade', '1년차 — 열화 없음', '연 ' + inp.degradationPct.toFixed(2) + '% 기준');
    }

    var worst = 'ok';
    f.forEach(function (x) { if (x.level === 'bad') worst = 'bad'; else if (x.level === 'warn' && worst !== 'bad') worst = 'warn'; });
    return { level: worst, findings: f };
  }

  /* ── 조건 비교 시나리오 ── */
  function cloneInput(input) {
    var I = input || {};
    var e = I.ess || {};
    var f = I.fixed || {};
    return {
      capacityKw: I.capacityKw, dailyHours: I.dailyHours, days: I.days,
      curtailPct: I.curtailPct, degradationPct: I.degradationPct, year: I.year,
      smp: I.smp, recPrice: I.recPrice, recWeight: I.recWeight,
      ess: {
        on: e.on, capacityKwh: e.capacityKwh, rtePct: e.rtePct, cRate: e.cRate,
        cycles: e.cycles, premium: e.premium, recWeight: e.recWeight,
        omMonthly: e.omMonthly, insuranceMonthly: e.insuranceMonthly, chargeSource: e.chargeSource
      },
      fixed: {
        leaseMonthly: f.leaseMonthly, omMonthly: f.omMonthly,
        loanMonthly: f.loanMonthly, inverterMonthly: f.inverterMonthly
      }
    };
  }

  function scenarios(input) {
    var base = compute(input);
    var list = [{ id: 'now', label: '현재 조건', note: '입력한 그대로', res: base }];

    if (input && input.ess && input.ess.on) {
      var noEss = cloneInput(input);
      noEss.ess.on = false;
      list.push({ id: 'ess-off', label: 'ESS 미연계', note: '발전 판매만', res: compute(noEss) });
      var flip = cloneInput(input);
      flip.ess.chargeSource = (input.ess.chargeSource === 'grid') ? 'surplus' : 'grid';
      list.push({
        id: 'ess-flip',
        label: flip.ess.chargeSource === 'grid' ? 'ESS 계통 충전' : 'ESS 잉여전력 충전',
        note: flip.ess.chargeSource === 'grid' ? '충전단가 SMP 적용' : '버려지는 전력으로 충전',
        res: compute(flip)
      });
    } else if (input && input.ess && num(input.ess.capacityKwh, 0) > 0) {
      var withEss = cloneInput(input);
      withEss.ess.on = true;
      list.push({ id: 'ess-on', label: 'ESS 연계', note: '입력한 ESS 조건으로 가동', res: compute(withEss) });
    }

    if (input && num(input.curtailPct, 0) > 0) {
      var noCurtail = cloneInput(input);
      noCurtail.curtailPct = 0;
      list.push({ id: 'no-curtail', label: '출력제어 해소', note: '계통 제약 해소 가정', res: compute(noCurtail) });
    }

    var lowSmp = cloneInput(input);
    lowSmp.smp = num(input.smp, 0) * 0.8;
    list.push({ id: 'smp-down', label: 'SMP 20% 하락', note: '단가만 ' + Math.round(lowSmp.smp) + '원으로', res: compute(lowSmp) });

    var lowRec = cloneInput(input);
    lowRec.recPrice = num(input.recPrice, 0) * 0.8;
    list.push({ id: 'rec-down', label: 'REC 20% 하락', note: '단가만 ' + Math.round(lowRec.recPrice) + '원으로', res: compute(lowRec) });

    return list.map(function (s) {
      var net = s.res.profit.monthly;
      return {
        id: s.id, label: s.label, note: s.note,
        net: net, annual: s.res.profit.annual,
        marginPct: s.res.profit.marginPct,
        revenue: s.res.revenue.total,
        level: judge(s.res).level,
        diff: net - base.profit.monthly,
        current: s.id === 'now'
      };
    });
  }

  /* ── 연차별 수익(열화만 반영, 단가·가중치는 현재 값 고정) ── */
  function lifecycle(input) {
    var rows = [];
    for (var y = 1; y <= 20; y++) {
      var c = cloneInput(input);
      c.year = y;
      var r = compute(c);
      rows.push({
        year: y, degrade: r.gen.degrade,
        losePct: (1 - r.gen.degrade) * 100,
        genMonthly: r.gen.soldMonthly,
        revenue: r.revenue.total,
        net: r.profit.monthly,
        marginPct: r.profit.marginPct
      });
    }
    return rows;
  }

  /* ── 프리셋 ── */
  var PRESETS = [
    {
      id: 'roof100', label: '지붕형 100kW', sub: '건축물 REC 1.5',
      note: '공장 지붕 임대형 100kW. 건축물 가중치 1.5로 REC가 매출의 절반을 받쳐 주고 ESS는 붙이지 않은 표준형입니다',
      v: {
        capacityKw: 100, dailyHours: 3.6, days: 30, curtailPct: 0,
        degradationPct: 0.5, year: 3, smp: 128, recPrice: 72000, recWeight: 1.5,
        ess: { on: false, capacityKwh: 0, rtePct: 88, cRate: 0.5, cycles: 1, premium: 0, recWeight: 0, omMonthly: 0, insuranceMonthly: 0, chargeSource: 'surplus' },
        fixed: { leaseMonthly: 320000, omMonthly: 105000, loanMonthly: 640000, inverterMonthly: 72000 }
      }
    },
    {
      id: 'ground500ess', label: '부지형 500kW + ESS', sub: '계통 충전 피크 이전',
      note: '일반부지 500kW에 ESS 1,000kWh. 야간·저부하에 충전해 피크에 파는 구성으로 ESS 손익과 효율손실을 확인하세요',
      v: {
        capacityKw: 500, dailyHours: 3.5, days: 30, curtailPct: 4,
        degradationPct: 0.55, year: 5, smp: 121, recPrice: 68000, recWeight: 1.0,
        ess: { on: true, capacityKwh: 1000, rtePct: 88, cRate: 0.5, cycles: 1, premium: 62, recWeight: 0.3, omMonthly: 180000, insuranceMonthly: 35000, chargeSource: 'grid' },
        fixed: { leaseMonthly: 900000, omMonthly: 380000, loanMonthly: 2100000, inverterMonthly: 210000 }
      }
    },
    {
      id: 'honam1mw', label: '호남 1MW 출력제어', sub: '커테일먼트 18%',
      note: '호남권 1MW 계통연계형. 출력제어로 발전량의 18%를 버리는 조건에서 ESS 2,000kWh를 붙여 잉여전력을 회수하는 구성입니다',
      v: {
        capacityKw: 1000, dailyHours: 3.4, days: 30, curtailPct: 18,
        degradationPct: 0.5, year: 6, smp: 108, recPrice: 51000, recWeight: 1.0,
        ess: { on: true, capacityKwh: 2000, rtePct: 87, cRate: 0.5, cycles: 1, premium: 0, recWeight: 0.3, omMonthly: 260000, insuranceMonthly: 52000, chargeSource: 'surplus' },
        fixed: { leaseMonthly: 1350000, omMonthly: 620000, loanMonthly: 3200000, inverterMonthly: 320000 }
      }
    },
    {
      id: 'small50', label: '영세 50kW 적자', sub: 'REC 폭락·고금리',
      note: '지붕 50kW에 고금리 대출이 남아 있고 REC가 3만 원까지 떨어진 조건. 매달 적자가 쌓이는 구간입니다',
      v: {
        capacityKw: 50, dailyHours: 3.2, days: 30, curtailPct: 0,
        degradationPct: 0.6, year: 9, smp: 96, recPrice: 30000, recWeight: 1.5,
        ess: { on: false, capacityKwh: 0, rtePct: 88, cRate: 0.5, cycles: 1, premium: 0, recWeight: 0, omMonthly: 0, insuranceMonthly: 0, chargeSource: 'surplus' },
        fixed: { leaseMonthly: 140000, omMonthly: 90000, loanMonthly: 560000, inverterMonthly: 48000 }
      }
    }
  ];

  function preset(id) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) return PRESETS[i];
    return PRESETS[0];
  }

  return {
    VERSION: VERSION,
    LEVEL_LABEL: LEVEL_LABEL, THRESHOLDS: TH, PRESETS: PRESETS,
    WEIGHT_PRESETS: WEIGHT_PRESETS, CHARGE_SOURCES: CHARGE_SOURCES,
    num: num, clamp: clamp, pctOf: pctOf, roundTo: roundTo,
    degradeFactor: degradeFactor, chargeSource: chargeSource,
    normInput: normInput, essCalc: essCalc,
    compute: compute, judge: judge, scenarios: scenarios, lifecycle: lifecycle, preset: preset
  };
});
