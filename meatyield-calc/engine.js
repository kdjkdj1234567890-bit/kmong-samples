/* MeatYield Calc — 정육점·식육포장처리 지육 발골 수율 & 부위별 마진 정산 엔진
   브라우저와 QuickJS 양쪽에서 동작하는 순수 로직 (서버 전송 없음)

   기준 (2026-12 참고값 · 지역·시점·거래처·등급에 따라 달라짐)
   · 부위별 수율(%)은 일반 정육 발골 참고 수율이다. 실제 수율은 축종·등급·지육 상태·발골 방식·
     정형 기준에 따라 달라지므로 화면에서 부위명·수율·판매가를 모두 고칠 수 있다.
   · 지육 중량(kg) × 수율(%) ÷ 100 = 부위 계산 중량(kg). 판매 부위 합계 + 로스 부위 합계가
     100%와 ±0.05%p 넘게 다르면 과대/부족 경고 배지와 판정 사유를 낸다.
   · 총 사입 원가 = 지육 중량 × kg당 사입가 + 부대비용(도축·운송·포장·인건비 등)
   · 예상 총 매출 = Σ(판매 부위 계산 중량 × kg당 판매가)  — 로스 행은 매출에서 제외
   · 실수익 = 예상 총 매출 − 총 사입 원가
   · 실마진율 = 실수익 ÷ 예상 총 매출  (매출 기준 마진율)
   · 비식용 로스율 = Σ(로스 행 계산 중량) ÷ 지육 중량
   · 판정: 실수익 < 0 → 적자 위험
           실마진율 < 목표 마진율, 로스율 > 목표 로스율, 수율 합계 ≠ 100% 중 하나 → 주의
           그 외 → 적정
   · 부위별 손익분기 kg당 단가: 총 사입 원가를 판매 부위 정육 중량에 비례 배분한 뒤
     각 부위 중량으로 나눈 값 = 총 사입 원가 ÷ 총 판매 정육 중량(kg)
   · 목표 마진 반영 kg당 최소 판매가 = 손익분기 단가 ÷ (1 − 목표 마진율)
   · 금액은 '원' 단위 정수로 반올림하고, 중량·수율은 소수 표시에서 반올림한다.

   숫자는 모두 참고용 시뮬레이션이며 법률·세무·위생 인증 자문이 아니다. */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MYC = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';
  var EPS = 1e-9;
  var YIELD_TOL = 0.05;                 /* 수율 합계 허용 오차(%p) */
  var DEFAULT_TARGET_MARGIN = 28;       /* 목표 전체 마진율(%) */
  var DEFAULT_TARGET_LOSS = 20;         /* 목표 폐기·드립 로스율(%) */
  var MAX_TARGET_MARGIN = 95;
  var MAX_SLOTS = 8;
  var MAX_PART_ROWS = 40;

  /* ── 유틸 ── */
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v == null) return 0;
    var s = String(v).replace(/[^0-9+\-.]/g, '');
    if (s === '' || s === '-' || s === '+' || s === '.') return 0;
    var n = Number(s);
    return isFinite(n) ? n : 0;
  }
  function max0(v) { return Math.max(0, num(v)); }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function round(v) { return Math.round(v + (v >= 0 ? 1e-9 : -1e-9)); }
  function round1(v) { return Math.round((v + (v >= 0 ? 1e-9 : -1e-9)) * 10) / 10; }
  function round2(v) { return Math.round((v + (v >= 0 ? 1e-9 : -1e-9)) * 100) / 100; }
  function round3(v) { return Math.round((v + (v >= 0 ? 1e-9 : -1e-9)) * 1000) / 1000; }
  function fmt(v) {
    var n = Math.round(Number(v) || 0);
    var s = String(Math.abs(n)).replace(/\B(?=(?:\d{3})+(?!\d))/g, ',');
    return (n < 0 ? '-' : '') + s;
  }
  function fmtDec(v, d) {
    var n = Number(v);
    if (!isFinite(n)) return '—';
    var f = n.toFixed(d == null ? 1 : d);
    var parts = f.split('.');
    parts[0] = parts[0].replace(/\B(?=(?:\d{3})+(?!\d))/g, ',');
    return parts.join('.');
  }
  function signed(v) { var n = Math.round(Number(v) || 0); return (n > 0 ? '+' : '') + fmt(n); }
  function pct(v, d) {
    if (v == null || !isFinite(v)) return '—';
    return (v * 100).toFixed(d == null ? 1 : d) + '%';
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function csvCell(s) {
    var t = String(s == null ? '' : s);
    if (/[",\n]/.test(t)) return '"' + t.replace(/"/g, '""') + '"';
    return t;
  }

  /* ── 축종 ── */
  var SPECIES = [
    { id: 'pork', label: '한돈 지육 (1마리 80~95kg)', short: '한돈 지육', refKg: '80~95kg', desc: '국내산 돼지 도체 1마리 기준 일반 발골 참고 수율' },
    { id: 'hanwoo', label: '한우 지육 (1++~1등급)', short: '한우 지육', refKg: '350~430kg', desc: '국내산 한우 도체 1마리 기준 일반 발골 참고 수율' },
    { id: 'hanwoo-half', label: '한우 반마리 (1++~1등급)', short: '한우 반마리', refKg: '160~220kg', desc: '한우 도체 반마리(한쪽) 기준 일반 발골 참고 수율' },
    { id: 'import-pork', label: '수입 돈육 (지육·박스)', short: '수입 돈육', refKg: '20~30kg', desc: '수입 냉동 돈육 박스 기준 참고 수율' },
    { id: 'partial', label: '부분육 묶음 (삼겹·목살 등)', short: '부분육 묶음', refKg: '직접 입력', desc: '이미 발골된 부분육 묶음 기준 참고 수율' }
  ];
  var SPECIES_MAP = {};
  SPECIES.forEach(function (s) { SPECIES_MAP[s.id] = s; });
  function speciesById(id) { return SPECIES_MAP[id] || null; }
  function speciesLabel(id) { var s = SPECIES_MAP[id]; return s ? s.label : id; }

  var PART_KINDS = [
    { id: 'sale', label: '판매' },
    { id: 'loss', label: '로스' }
  ];
  var PART_KIND_MAP = { sale: '판매', loss: '로스' };

  /* ── 참고 부위 구성 (일반 정육 발골 참고 수율 · 편집 가능) ── */
  function P(name, kind, yieldPct, pricePerKg) {
    return { name: name, kind: kind, yieldPct: yieldPct, pricePerKg: pricePerKg };
  }

  var PORK_OK_PARTS = [
    P('삼겹살', 'sale', 11, 24000),
    P('목살', 'sale', 9.5, 20000),
    P('앞다리', 'sale', 12, 12000),
    P('뒷다리', 'sale', 16, 10000),
    P('돈갈비', 'sale', 8, 14000),
    P('등심', 'sale', 4, 16000),
    P('사태·족발', 'sale', 14, 9000),
    P('항정·갈매기살', 'sale', 5.5, 21000),
    P('뼈·비계·근막', 'loss', 15, 0),
    P('드립·폐기 로스', 'loss', 5, 0)
  ];

  var PORK_WARN_PARTS = [
    P('삼겹살', 'sale', 10, 19000),
    P('목살', 'sale', 10, 16000),
    P('앞다리', 'sale', 12, 9500),
    P('뒷다리', 'sale', 16, 8000),
    P('돈갈비', 'sale', 8, 11000),
    P('등심', 'sale', 4, 12500),
    P('사태·족발', 'sale', 10, 7500),
    P('항정·갈매기살', 'sale', 5, 16000),
    P('뼈·비계·근막', 'loss', 17, 0),
    P('드립·폐기 로스', 'loss', 8, 0)
  ];

  var HANWOO_HALF_PARTS = [
    P('등심', 'sale', 8, 55000),
    P('채끝', 'sale', 4, 48000),
    P('안심', 'sale', 2.5, 40000),
    P('목심', 'sale', 6, 28000),
    P('앞다리', 'sale', 10, 15000),
    P('우둔', 'sale', 8, 16000),
    P('설도', 'sale', 6, 15000),
    P('양지', 'sale', 10, 14000),
    P('사태', 'sale', 6, 14000),
    P('갈비', 'sale', 9.5, 26000),
    P('뼈·비계·근막', 'loss', 20, 0),
    P('드립·폐기 로스', 'loss', 10, 0)
  ];

  var HANWOO_FULL_PARTS = [
    P('등심', 'sale', 8, 80000),
    P('채끝', 'sale', 4, 65000),
    P('안심', 'sale', 2.5, 55000),
    P('목심', 'sale', 6, 35000),
    P('앞다리', 'sale', 10, 19000),
    P('우둔', 'sale', 8, 22000),
    P('설도', 'sale', 6, 20000),
    P('양지', 'sale', 10, 17000),
    P('사태', 'sale', 6, 17000),
    P('갈비', 'sale', 9.5, 35000),
    P('뼈·비계·근막', 'loss', 20, 0),
    P('드립·폐기 로스', 'loss', 10, 0)
  ];

  var IMPORT_PORK_PARTS = [
    P('삼겹살', 'sale', 18, 24000),
    P('목살', 'sale', 15, 20000),
    P('앞다리', 'sale', 17, 13000),
    P('뒷다리', 'sale', 22, 11000),
    P('돈갈비', 'sale', 6, 14000),
    P('기타 부위', 'sale', 4, 10000),
    P('뼈·비계', 'loss', 12, 0),
    P('드립·폐기 로스', 'loss', 6, 0)
  ];

  var PARTIAL_PARTS = [
    P('삼겹살', 'sale', 28, 22000),
    P('목살', 'sale', 24, 19000),
    P('앞다리', 'sale', 26, 13000),
    P('뒷다리', 'sale', 20, 10000),
    P('트리밍·폐기 로스', 'loss', 2, 0)
  ];

  function cloneParts(parts) {
    return parts.map(function (p) { return { name: p.name, kind: p.kind, yieldPct: p.yieldPct, pricePerKg: p.pricePerKg }; });
  }

  /* ── 프리셋 3종 ── */
  var PRESETS = [
    {
      id: 'pork-ok', label: '한돈 지육 · 적정', sub: '88kg · 목표 28% 달성', species: 'pork',
      note: '한돈 지육 88kg · 일반 발골 참고 수율(판매 80% + 로스 20%) · 실마진율 30.7%로 목표 28%를 넘기고 로스율도 목표 20% 이내입니다',
      input: { species: 'pork', carcassKg: 88, pricePerKg: 7100, extraCost: 92000, targetMarginPct: 28, targetLossPct: 20, parts: PORK_OK_PARTS }
    },
    {
      id: 'pork-warn', label: '한돈 지육 · 주의', sub: '할인·로스 증가', species: 'pork',
      note: '한돈 지육 84kg · 판매가 할인과 로스 증가(25%)로 실마진율 4.6%에 그쳐 목표 28%에 미달하는 주의(박리) 상태입니다',
      input: { species: 'pork', carcassKg: 84, pricePerKg: 7300, extraCost: 96000, targetMarginPct: 28, targetLossPct: 20, parts: PORK_WARN_PARTS }
    },
    {
      id: 'hanwoo-half-bad', label: '한우 반마리 · 적자 위험', sub: '비선호 부위 단가 하락', species: 'hanwoo-half',
      note: '한우 반마리 185kg · 비선호 부위(앞다리·우둔·양지·사태) 단가 하락과 높은 사입가·부대비용(30만원)으로 320,350원 적자입니다',
      input: { species: 'hanwoo-half', carcassKg: 185, pricePerKg: 17500, extraCost: 300000, targetMarginPct: 30, targetLossPct: 25, parts: HANWOO_HALF_PARTS }
    }
  ];

  /* ── 축종 템플릿 (종류를 바꾸면 참고 수율·기본값을 채운다) ── */
  var SPECIES_TEMPLATES = {
    'pork': { species: 'pork', carcassKg: 88, pricePerKg: 7100, extraCost: 92000, targetMarginPct: 28, targetLossPct: 20, parts: PORK_OK_PARTS },
    'hanwoo': { species: 'hanwoo', carcassKg: 390, pricePerKg: 16500, extraCost: 520000, targetMarginPct: 22, targetLossPct: 30, parts: HANWOO_FULL_PARTS },
    'hanwoo-half': { species: 'hanwoo-half', carcassKg: 185, pricePerKg: 17500, extraCost: 300000, targetMarginPct: 30, targetLossPct: 25, parts: HANWOO_HALF_PARTS },
    'import-pork': { species: 'import-pork', carcassKg: 25, pricePerKg: 9500, extraCost: 18000, targetMarginPct: 22, targetLossPct: 18, parts: IMPORT_PORK_PARTS },
    'partial': { species: 'partial', carcassKg: 50, pricePerKg: 11500, extraCost: 25000, targetMarginPct: 25, targetLossPct: 2, parts: PARTIAL_PARTS }
  };

  function presetById(id) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) return PRESETS[i];
    return null;
  }
  function rawToInput(raw) {
    raw = raw || {};
    return {
      preset: raw.preset || null,
      today: raw.today || todayISO(),
      species: raw.species || 'pork',
      carcassKg: raw.carcassKg,
      pricePerKg: raw.pricePerKg,
      extraCost: raw.extraCost,
      targetMarginPct: raw.targetMarginPct,
      targetLossPct: raw.targetLossPct,
      parts: cloneParts(raw.parts || [])
    };
  }
  function presetInput(id) {
    var p = presetById(id);
    if (!p) return null;
    var raw = rawToInput(p.input);
    raw.preset = id;
    return normalize(raw);
  }
  function speciesTemplate(id) {
    var t = SPECIES_TEMPLATES[id] || SPECIES_TEMPLATES.pork;
    var raw = rawToInput(t);
    raw.preset = null;
    return normalize(raw);
  }

  /* ── 정규화 ── */
  function normalize(input) {
    input = input || {};
    var species = SPECIES_MAP[input.species] ? input.species : 'pork';
    var rawParts = Array.isArray(input.parts) ? input.parts : [];
    var parts = rawParts.slice(0, MAX_PART_ROWS).map(function (p, i) {
      p = p || {};
      var kind = p.kind === 'loss' ? 'loss' : 'sale';
      var nm = String(p.name == null ? '' : p.name).trim();
      if (!nm) nm = '부위 ' + (i + 1);
      return {
        name: nm,
        kind: kind,
        yieldPct: max0(p.yieldPct),
        pricePerKg: kind === 'loss' ? 0 : max0(p.pricePerKg)
      };
    });
    var tm = input.targetMarginPct;
    var tl = input.targetLossPct;
    return {
      preset: input.preset || null,
      today: input.today || todayISO(),
      species: species,
      carcassKg: max0(input.carcassKg),
      pricePerKg: max0(input.pricePerKg),
      extraCost: max0(input.extraCost),
      targetMarginPct: clamp(tm == null || tm === '' ? DEFAULT_TARGET_MARGIN : num(tm), 0, MAX_TARGET_MARGIN),
      targetLossPct: clamp(tl == null || tl === '' ? DEFAULT_TARGET_LOSS : num(tl), 0, 100),
      parts: parts
    };
  }

  /* ── 입력 보정 경고 ── */
  function collectWarnings(raw, inp) {
    var w = [];
    raw = raw || {};
    if (Array.isArray(raw.parts) && raw.parts.length === 0) {
      w.push({ key: 'no-parts', level: 'warn', text: '부위 행이 없습니다 — 판매 부위를 추가하세요' });
    }
    if (num(raw.carcassKg) < 0) w.push({ key: 'carcass-negative', level: 'warn', text: '지육 중량이 음수라 0kg로 보정했습니다' });
    if (num(raw.pricePerKg) < 0) w.push({ key: 'price-negative', level: 'warn', text: 'kg당 사입가가 음수라 0원으로 보정했습니다' });
    if (num(raw.extraCost) < 0) w.push({ key: 'extra-negative', level: 'warn', text: '부대비용이 음수라 0원으로 보정했습니다' });
    if (raw.targetMarginPct != null && raw.targetMarginPct !== '' && num(raw.targetMarginPct) < 0) {
      w.push({ key: 'margin-under', level: 'warn', text: '목표 마진율이 음수라 0%로 보정했습니다' });
    }
    if (raw.targetMarginPct != null && raw.targetMarginPct !== '' && num(raw.targetMarginPct) >= 100) {
      w.push({ key: 'margin-clamp', level: 'warn', text: '목표 마진율이 100% 이상이라 ' + MAX_TARGET_MARGIN + '%로 보정했습니다' });
    }
    if (raw.targetLossPct != null && raw.targetLossPct !== '' && num(raw.targetLossPct) < 0) {
      w.push({ key: 'loss-under', level: 'warn', text: '목표 로스율이 음수라 0%로 보정했습니다' });
    }
    if (raw.targetLossPct != null && raw.targetLossPct !== '' && num(raw.targetLossPct) > 100) {
      w.push({ key: 'loss-clamp', level: 'warn', text: '목표 로스율이 100%를 넘어 100%로 보정했습니다' });
    }
    if (Array.isArray(raw.parts)) {
      raw.parts.slice(0, MAX_PART_ROWS).forEach(function (p, i) {
        if (!p) return;
        var nm = String(p.name == null ? '' : p.name).trim() || ('부위 ' + (i + 1));
        if (num(p.yieldPct) < 0) w.push({ key: 'yield-negative-' + i, level: 'warn', text: '"' + nm + '" 수율이 음수라 0%로 보정했습니다' });
        if (p.kind !== 'loss' && num(p.pricePerKg) < 0) w.push({ key: 'part-price-negative-' + i, level: 'warn', text: '"' + nm + '" 판매가가 음수라 0원으로 보정했습니다' });
      });
    }
    return w;
  }

  /* ── 핵심 계산 ── */
  function compute(input) {
    var raw = input || {};
    var inp = normalize(raw);
    var warnings = collectWarnings(raw, inp);
    var carcassKg = inp.carcassKg;
    var carcassCost = round(carcassKg * inp.pricePerKg);
    var extraCost = round(inp.extraCost);
    var totalCost = round(carcassCost + extraCost);
    var targetMarginRate = inp.targetMarginPct / 100;
    var targetLossRate = inp.targetLossPct / 100;

    /* 1차: 중량·매출 합계 */
    var parts = inp.parts.map(function (p, i) {
      var weightKg = carcassKg * p.yieldPct / 100;
      var revenue = p.kind === 'sale' ? round(weightKg * p.pricePerKg) : 0;
      return {
        index: i, name: p.name, kind: p.kind, kindLabel: PART_KIND_MAP[p.kind],
        yieldPct: p.yieldPct, weightKg: weightKg, pricePerKg: p.pricePerKg,
        revenue: revenue, revenueShare: 0,
        costAllocated: 0, breakEvenPrice: 0, targetPrice: 0, priceGap: 0, priceGapPct: 0,
        partProfit: 0, partMarginRate: 0, meetsTarget: null, lossCost: 0
      };
    });

    var totalYieldPct = 0, saleYieldPct = 0, lossYieldPct = 0;
    var totalSaleWeight = 0, totalLossWeight = 0, totalRevenue = 0;
    parts.forEach(function (p) {
      totalYieldPct += p.yieldPct;
      if (p.kind === 'sale') { saleYieldPct += p.yieldPct; totalSaleWeight += p.weightKg; totalRevenue += p.revenue; }
      else { lossYieldPct += p.yieldPct; totalLossWeight += p.weightKg; }
    });

    var yieldSum = totalYieldPct;
    var lossRate = carcassKg > 0 ? totalLossWeight / carcassKg : 0;
    var marginRate;
    if (totalRevenue > 0) marginRate = (totalRevenue - totalCost) / totalRevenue;
    else marginRate = totalCost > 0 ? -1 : 0;
    var profit = totalRevenue - totalCost;
    var weightedAvgPrice = totalSaleWeight > 0 ? totalRevenue / totalSaleWeight : 0;
    var costPerSaleKg = totalSaleWeight > 0 ? totalCost / totalSaleWeight : 0;
    var targetPricePerKg = targetMarginRate < 1 ? costPerSaleKg / (1 - targetMarginRate) : 0;
    var targetRevenue = targetMarginRate < 1 ? totalCost / (1 - targetMarginRate) : totalCost;
    var revenueGapToTarget = totalRevenue - targetRevenue;
    var lossCost = carcassKg > 0 ? totalCost * totalLossWeight / carcassKg : 0;

    /* 2차: 부위별 배분·손익분기·목표 단가 */
    var belowTarget = [];
    parts.forEach(function (p) {
      if (p.kind === 'sale') {
        p.costAllocated = totalSaleWeight > 0 ? totalCost * p.weightKg / totalSaleWeight : 0;
        p.breakEvenPrice = p.weightKg > 0 ? p.costAllocated / p.weightKg : 0;
        p.targetPrice = targetMarginRate < 1 ? p.breakEvenPrice / (1 - targetMarginRate) : 0;
        p.priceGap = p.pricePerKg - p.targetPrice;
        p.priceGapPct = p.targetPrice > 0 ? p.priceGap / p.targetPrice : 0;
        p.partProfit = p.revenue - p.costAllocated;
        p.partMarginRate = p.revenue > 0 ? p.partProfit / p.revenue : 0;
        p.revenueShare = totalRevenue > 0 ? p.revenue / totalRevenue : 0;
        p.meetsTarget = p.weightKg > 0 ? (p.pricePerKg + 1e-6 >= p.targetPrice) : null;
        if (p.weightKg > 0 && p.meetsTarget === false) belowTarget.push(p);
      } else {
        p.costAllocated = 0;
        p.breakEvenPrice = 0;
        p.targetPrice = 0;
        p.priceGap = 0;
        p.priceGapPct = 0;
        p.partProfit = 0;
        p.partMarginRate = 0;
        p.revenueShare = 0;
        p.meetsTarget = null;
        p.lossCost = lossCost > 0 && totalLossWeight > 0 ? lossCost * p.weightKg / totalLossWeight : 0;
      }
    });

    var flags = {
      carcassValid: carcassKg > 0,
      costValid: totalCost > 0,
      saleWeightValid: totalSaleWeight > 0,
      hasSaleRows: parts.some(function (p) { return p.kind === 'sale'; }),
      yieldSumOk: Math.abs(yieldSum - 100) <= YIELD_TOL + 1e-9,
      yieldOver: yieldSum > 100 + YIELD_TOL + 1e-9,
      yieldUnder: yieldSum < 100 - YIELD_TOL - 1e-9,
      lossOver: lossRate > targetLossRate + EPS,
      marginBelow: marginRate + EPS < targetMarginRate,
      deficit: profit < 0,
      belowTargetCount: belowTarget.length,
      zeroPriceCount: parts.filter(function (p) { return p.kind === 'sale' && p.weightKg > 0 && p.pricePerKg <= 0; }).length
    };

    /* 매출 상위 부위 */
    var saleSorted = parts.filter(function (p) { return p.kind === 'sale' && p.revenue > 0; })
      .slice().sort(function (a, b) { return b.revenue - a.revenue; });
    var topPart = saleSorted[0] || null;
    var secondPart = saleSorted[1] || null;

    var metrics = {
      species: inp.species, speciesLabel: speciesLabel(inp.species),
      carcassKg: carcassKg, pricePerKg: inp.pricePerKg, extraCost: extraCost,
      carcassCost: carcassCost, totalCost: totalCost,
      totalRevenue: totalRevenue, profit: profit, marginRate: marginRate,
      weightedAvgPrice: weightedAvgPrice,
      targetMarginPct: inp.targetMarginPct, targetMarginRate: targetMarginRate,
      targetLossPct: inp.targetLossPct, targetLossRate: targetLossRate,
      targetRevenue: targetRevenue, revenueGapToTarget: revenueGapToTarget,
      costPerSaleKg: costPerSaleKg, targetPricePerKg: targetPricePerKg,
      totalSaleWeight: totalSaleWeight, totalLossWeight: totalLossWeight,
      totalYieldPct: totalYieldPct, saleYieldPct: saleYieldPct, lossYieldPct: lossYieldPct,
      yieldSum: yieldSum, lossRate: lossRate, lossCost: lossCost,
      belowTargetCount: belowTarget.length,
      belowTargetNames: belowTarget.map(function (p) { return p.name; }),
      topPart: topPart, secondPart: secondPart
    };

    var res = {
      version: VERSION, input: inp, warnings: warnings, parts: parts, metrics: metrics, flags: flags
    };
    res.verdict = buildVerdict(res);
    res.findings = buildFindings(res);
    return res;
  }

  /* ── 판정 ── */
  function buildVerdict(res) {
    var m = res.metrics, f = res.flags;
    var reasons = [];
    if (!f.carcassValid || !f.costValid) {
      return {
        level: 'none', label: '입력 대기',
        title: !f.carcassValid ? '지육 중량을 입력하세요' : 'kg당 사입가·부대비용을 입력하세요',
        sub: !f.carcassValid
          ? '지육 중량(kg)이 0이면 수율과 중량을 계산할 수 없습니다'
          : '지육 사입가 또는 부대비용을 넣으면 총 사입 원가와 마진을 계산합니다',
        reasons: reasons
      };
    }

    if (f.deficit) {
      reasons.push({ key: 'deficit', level: 'bad', text: '총 사입 원가 ' + fmt(m.totalCost) + '원 > 예상 매출 ' + fmt(m.totalRevenue) + '원 — ' + fmt(-m.profit) + '원 적자' });
    }
    if (f.marginBelow) {
      reasons.push({
        key: 'margin-below', level: f.deficit ? 'bad' : 'warn',
        text: '실마진율 ' + pct(m.marginRate) + ' — 목표 ' + pct(m.targetMarginRate) + '보다 ' + fmtDec((m.targetMarginRate - m.marginRate) * 100, 1) + '%p 낮음' + (f.deficit ? '' : ' (박리)')
      });
    }
    if (f.lossOver) {
      reasons.push({ key: 'loss-over', level: 'warn', text: '비식용 로스율 ' + pct(m.lossRate) + ' — 목표 ' + pct(m.targetLossRate) + ' 초과 (' + fmtDec((m.lossRate - m.targetLossRate) * 100, 1) + '%p)' });
    }
    if (f.yieldOver) {
      reasons.push({ key: 'yield-over', level: 'warn', text: '수율 합계 ' + fmtDec(m.yieldSum, 1) + '% — 100%보다 ' + fmtDec(m.yieldSum - 100, 1) + '%p 과대 입력' });
    }
    if (f.yieldUnder) {
      reasons.push({ key: 'yield-under', level: 'warn', text: '수율 합계 ' + fmtDec(m.yieldSum, 1) + '% — 100%보다 ' + fmtDec(100 - m.yieldSum, 1) + '%p 부족 입력' });
    }
    if (f.zeroPriceCount > 0) {
      reasons.push({ key: 'zero-price', level: 'warn', text: '판매가 0원 부위 ' + f.zeroPriceCount + '개 — 매출에 잡히지 않습니다' });
    }

    var level, label, title, sub;
    if (f.deficit) {
      level = 'bad'; label = '적자 위험';
      title = '실수익 ' + signed(m.profit) + '원 · 실마진율 ' + pct(m.marginRate);
      sub = '총 사입 원가 ' + fmt(m.totalCost) + '원 > 예상 매출 ' + fmt(m.totalRevenue) + '원 · 로스율 ' + pct(m.lossRate) + (f.lossOver ? '(목표 ' + pct(m.targetLossRate) + ' 초과)' : '(목표 ' + pct(m.targetLossRate) + ' 이내)') + ' · 수율 합계 ' + fmtDec(m.yieldSum, 1) + '%';
    } else if (f.marginBelow || f.lossOver || f.yieldOver || f.yieldUnder || f.zeroPriceCount > 0) {
      level = 'warn'; label = '주의';
      if (f.marginBelow) title = '실마진율 ' + pct(m.marginRate) + ' · 목표 ' + pct(m.targetMarginRate) + ' 미달';
      else if (f.lossOver) title = '로스율 ' + pct(m.lossRate) + ' · 목표 ' + pct(m.targetLossRate) + ' 초과';
      else if (f.yieldOver) title = '수율 합계 ' + fmtDec(m.yieldSum, 1) + '% · 100% 초과(과대)';
      else if (f.yieldUnder) title = '수율 합계 ' + fmtDec(m.yieldSum, 1) + '% · 100% 미만(부족)';
      else title = '판매가 0원 부위 ' + f.zeroPriceCount + '개';
      var bits = ['실수익 ' + signed(m.profit) + '원'];
      if (f.lossOver) bits.push('로스율 ' + pct(m.lossRate) + '(목표 ' + pct(m.targetLossRate) + ' 초과)');
      if (!f.yieldSumOk) bits.push('수율 합계 ' + fmtDec(m.yieldSum, 1) + '%(' + (f.yieldOver ? '과대' : '부족') + ')');
      if (f.marginBelow) bits.push('목표 도달 매출 대비 ' + signed(m.revenueGapToTarget) + '원');
      sub = bits.join(' · ');
    } else {
      level = 'ok'; label = '적정';
      title = '실마진율 ' + pct(m.marginRate) + ' · 목표 ' + pct(m.targetMarginRate) + ' 이상 달성';
      sub = '실수익 ' + signed(m.profit) + '원 · 로스율 ' + pct(m.lossRate) + '(목표 ' + pct(m.targetLossRate) + ' 이내) · 수율 합계 ' + fmtDec(m.yieldSum, 1) + '%';
      reasons.push({ key: 'margin-ok', level: 'ok', text: '실마진율 ' + pct(m.marginRate) + ' — 목표 ' + pct(m.targetMarginRate) + ' 이상 달성 (+' + fmtDec((m.marginRate - m.targetMarginRate) * 100, 1) + '%p)' });
      reasons.push({ key: 'loss-ok', level: 'ok', text: '비식용 로스율 ' + pct(m.lossRate) + ' — 목표 ' + pct(m.targetLossRate) + ' 이내' });
      reasons.push({ key: 'yield-ok', level: 'ok', text: '수율 합계 ' + fmtDec(m.yieldSum, 1) + '% — 판매 ' + fmtDec(m.saleYieldPct, 1) + '% + 로스 ' + fmtDec(m.lossYieldPct, 1) + '%' });
    }
    return { level: level, label: label, title: title, sub: sub, reasons: reasons };
  }

  /* ── 진단 결과 ── */
  function buildFindings(res) {
    var list = [];
    var m = res.metrics, f = res.flags, inp = res.input;
    res.warnings.forEach(function (w) {
      list.push({ level: 'warn', text: w.text, detail: '입력값 보정', amountText: '' });
    });
    if (!f.carcassValid || !f.costValid) {
      list.push({
        level: 'warn',
        text: !f.carcassValid ? '지육 중량을 입력하면 정산을 시작합니다' : 'kg당 사입가·부대비용을 입력하면 정산을 시작합니다',
        detail: '지육 중량 ' + fmtDec(m.carcassKg, 1) + 'kg · kg당 사입가 ' + fmt(m.pricePerKg) + '원 · 부대비용 ' + fmt(m.extraCost) + '원',
        amountText: ''
      });
      return list;
    }

    /* 1. 실마진율 */
    if (f.deficit) {
      list.push({
        level: 'bad',
        text: '실마진율 ' + pct(m.marginRate) + ' — 적자 ' + fmt(-m.profit) + '원',
        detail: '목표 ' + pct(m.targetMarginRate) + ' 대비 ' + fmtDec((m.targetMarginRate - m.marginRate) * 100, 1) + '%p 낮음 · 총 사입 원가 ' + fmt(m.totalCost) + '원 > 예상 매출 ' + fmt(m.totalRevenue) + '원',
        amountText: signed(m.profit) + '원'
      });
    } else if (f.marginBelow) {
      list.push({
        level: 'warn',
        text: '실마진율 ' + pct(m.marginRate) + ' — 목표 ' + pct(m.targetMarginRate) + '보다 ' + fmtDec((m.targetMarginRate - m.marginRate) * 100, 1) + '%p 낮음 (박리)',
        detail: '실수익 ' + signed(m.profit) + '원 · 목표 도달 매출 ' + fmt(m.targetRevenue) + '원 대비 ' + signed(m.revenueGapToTarget) + '원',
        amountText: signed(m.revenueGapToTarget) + '원'
      });
    } else {
      list.push({
        level: 'ok',
        text: '실마진율 ' + pct(m.marginRate) + ' — 목표 ' + pct(m.targetMarginRate) + ' 이상 달성 (+' + fmtDec((m.marginRate - m.targetMarginRate) * 100, 1) + '%p)',
        detail: '실수익 ' + signed(m.profit) + '원 · 목표 도달 매출 ' + fmt(m.targetRevenue) + '원 대비 ' + signed(m.revenueGapToTarget) + '원',
        amountText: signed(m.profit) + '원'
      });
    }

    /* 2. 비식용 로스율 */
    var lossParts = res.parts.filter(function (p) { return p.kind === 'loss'; });
    var lossDetail = lossParts.length
      ? lossParts.map(function (p) { return p.name + ' ' + fmtDec(p.weightKg, 1) + 'kg(' + fmtDec(p.yieldPct, 1) + '%)'; }).join(' + ') + ' · 로스 원가 ' + fmt(m.lossCost) + '원'
      : '로스 행이 없습니다 · 로스 원가 ' + fmt(m.lossCost) + '원';
    if (f.lossOver) {
      list.push({
        level: 'warn',
        text: '비식용 로스율 ' + pct(m.lossRate) + ' — 목표 ' + pct(m.targetLossRate) + ' 초과 (' + fmtDec((m.lossRate - m.targetLossRate) * 100, 1) + '%p)',
        detail: lossDetail,
        amountText: '+' + fmtDec((m.lossRate - m.targetLossRate) * 100, 1) + '%p'
      });
    } else {
      list.push({
        level: 'ok',
        text: '비식용 로스율 ' + pct(m.lossRate) + ' — 목표 ' + pct(m.targetLossRate) + ' 이내',
        detail: lossDetail,
        amountText: fmt(m.lossCost) + '원'
      });
    }

    /* 3. 수율 합계 */
    if (f.yieldOver) {
      list.push({
        level: 'warn',
        text: '수율 합계 ' + fmtDec(m.yieldSum, 1) + '% — 100%보다 ' + fmtDec(m.yieldSum - 100, 1) + '%p 과대',
        detail: '지육보다 많은 중량(' + fmtDec(m.carcassKg * m.yieldSum / 100, 1) + 'kg)이 계산됩니다 — 부위별 수율을 다시 확인하세요',
        amountText: '+' + fmtDec(m.yieldSum - 100, 1) + '%p'
      });
    } else if (f.yieldUnder) {
      list.push({
        level: 'warn',
        text: '수율 합계 ' + fmtDec(m.yieldSum, 1) + '% — 100%보다 ' + fmtDec(100 - m.yieldSum, 1) + '%p 부족',
        detail: '빠진 ' + fmtDec(100 - m.yieldSum, 1) + '%p(' + fmtDec(m.carcassKg * (100 - m.yieldSum) / 100, 1) + 'kg)는 누락·정형 잔여로 남습니다',
        amountText: '-' + fmtDec(100 - m.yieldSum, 1) + '%p'
      });
    } else {
      list.push({
        level: 'ok',
        text: '수율 합계 ' + fmtDec(m.yieldSum, 1) + '% — 판매 ' + fmtDec(m.saleYieldPct, 1) + '% + 로스 ' + fmtDec(m.lossYieldPct, 1) + '%',
        detail: '지육 ' + fmtDec(m.carcassKg, 1) + 'kg → 판매 정육 ' + fmtDec(m.totalSaleWeight, 1) + 'kg · 로스 ' + fmtDec(m.totalLossWeight, 1) + 'kg',
        amountText: ''
      });
    }

    /* 4. 가중평균 판매가 vs 목표 단가 */
    if (!f.saleWeightValid) {
      list.push({ level: 'warn', text: '판매 부위가 없습니다 — 판매 정육 중량이 0kg', detail: '부위 행을 추가하고 구분을 "판매"로 두세요', amountText: '' });
    } else if (m.weightedAvgPrice + 1e-6 < m.targetPricePerKg) {
      list.push({
        level: 'warn',
        text: '가중평균 판매가 ' + fmt(m.weightedAvgPrice) + '원/kg — kg당 목표 단가 ' + fmt(m.targetPricePerKg) + '원/kg보다 ' + fmt(m.targetPricePerKg - m.weightedAvgPrice) + '원 낮음',
        detail: '손익분기 ' + fmt(m.costPerSaleKg) + '원/kg · 목표 마진 ' + pct(m.targetMarginRate) + ' 반영',
        amountText: '-' + fmt(m.targetPricePerKg - m.weightedAvgPrice) + '원'
      });
    } else {
      list.push({
        level: 'ok',
        text: '가중평균 판매가 ' + fmt(m.weightedAvgPrice) + '원/kg — kg당 목표 단가 ' + fmt(m.targetPricePerKg) + '원/kg보다 ' + fmt(m.weightedAvgPrice - m.targetPricePerKg) + '원 높음',
        detail: '손익분기 ' + fmt(m.costPerSaleKg) + '원/kg · 목표 마진 ' + pct(m.targetMarginRate) + ' 반영',
        amountText: '+' + fmt(m.weightedAvgPrice - m.targetPricePerKg) + '원'
      });
    }

    /* 5. 목표 단가 미달 부위 */
    var below = res.parts.filter(function (p) { return p.kind === 'sale' && p.meetsTarget === false; });
    if (below.length) {
      var sumGap = below.reduce(function (a, p) { return a + (p.targetPrice - p.pricePerKg); }, 0);
      var nm = below.slice(0, 3).map(function (p) { return p.name; }).join(', ') + (below.length > 3 ? ' 외 ' + (below.length - 3) + '개' : '');
      list.push({
        level: 'warn',
        text: '목표 단가 미달 부위 ' + below.length + '개 — ' + nm,
        detail: below.map(function (p) { return p.name + ' ' + fmt(p.pricePerKg) + '원(목표 ' + fmt(p.targetPrice) + '원, ' + fmt(p.targetPrice - p.pricePerKg) + '원 부족)'; }).join(' · ') + ' · 합계 ' + fmt(sumGap) + '원/kg 부족',
        amountText: '-' + fmt(sumGap) + '원'
      });
    } else if (f.saleWeightValid) {
      list.push({
        level: 'ok',
        text: '모든 판매 부위가 kg당 목표 단가 ' + fmt(m.targetPricePerKg) + '원 이상',
        detail: '목표 마진 ' + pct(m.targetMarginRate) + ' 반영 기준',
        amountText: ''
      });
    }

    /* 6. 판매가 0원 부위 */
    var zeroParts = res.parts.filter(function (p) { return p.kind === 'sale' && p.weightKg > 0 && p.pricePerKg <= 0; });
    if (zeroParts.length) {
      list.push({
        level: 'warn',
        text: '판매가 0원 부위 ' + zeroParts.length + '개 — ' + zeroParts.slice(0, 3).map(function (p) { return p.name; }).join(', ') + (zeroParts.length > 3 ? ' 외 ' + (zeroParts.length - 3) + '개' : ''),
        detail: '판매 부위인데 kg당 판매가가 0원이라 매출에 잡히지 않습니다',
        amountText: ''
      });
    }

    /* 7. 매출 기여 */
    if (m.topPart) {
      var shareTop = m.topPart.revenueShare;
      var share2 = m.secondPart ? m.secondPart.revenueShare : 0;
      list.push({
        level: 'info',
        text: '매출 기여 1위 ' + m.topPart.name + ' — ' + fmt(m.topPart.revenue) + '원 (' + pct(shareTop) + ')',
        detail: m.secondPart ? ('2위 ' + m.secondPart.name + ' ' + fmt(m.secondPart.revenue) + '원 (' + pct(share2) + ') · 상위 2부위 합 ' + pct(shareTop + share2)) : '매출이 잡히는 판매 부위 1개',
        amountText: fmt(m.topPart.revenue) + '원'
      });
    }

    /* 8. 로스에 묻히는 원가 */
    list.push({
      level: 'info',
      text: '로스에 묻히는 원가 ' + fmt(m.lossCost) + '원 — 총 사입 원가의 ' + pct(m.totalCost > 0 ? m.lossCost / m.totalCost : 0),
      detail: '비식용 로스 ' + fmtDec(m.totalLossWeight, 1) + 'kg · 로스 1%p를 줄이면 원가 약 ' + fmt(m.totalCost * 0.01) + '원 절감',
      amountText: fmt(m.lossCost) + '원'
    });

    /* 9. 목표 도달 매출 */
    list.push({
      level: 'info',
      text: '목표 마진 ' + pct(m.targetMarginRate) + ' 도달 매출 ' + fmt(m.targetRevenue) + '원 — 현재 매출 ' + fmt(m.totalRevenue) + '원 (' + signed(m.revenueGapToTarget) + '원)',
      detail: 'kg당 목표 단가 ' + fmt(m.targetPricePerKg) + '원/kg × 판매 정육 ' + fmtDec(m.totalSaleWeight, 1) + 'kg · 도달 시 실수익 ' + fmt(m.targetRevenue - m.totalCost) + '원',
      amountText: signed(m.revenueGapToTarget) + '원'
    });

    return list;
  }

  /* ── 요약 텍스트 ── */
  function summaryText(res) {
    var m = res.metrics, v = res.verdict;
    var lines = [];
    lines.push('[정육 발골 수율·마진 요약 — MeatYield Calc]');
    lines.push('축종: ' + m.speciesLabel + ' · 지육 ' + fmtDec(m.carcassKg, 1) + 'kg · kg당 사입가 ' + fmt(m.pricePerKg) + '원');
    lines.push('총 사입 원가: ' + fmt(m.totalCost) + '원 (지육 ' + fmt(m.carcassCost) + '원 + 부대비용 ' + fmt(m.extraCost) + '원)');
    lines.push('예상 총 매출: ' + fmt(m.totalRevenue) + '원 · 판매 정육 ' + fmtDec(m.totalSaleWeight, 1) + 'kg · 가중평균 ' + fmt(m.weightedAvgPrice) + '원/kg');
    lines.push('실수익: ' + signed(m.profit) + '원 · 실마진율 ' + pct(m.marginRate) + ' (목표 ' + pct(m.targetMarginRate) + ')');
    lines.push('비식용 로스율: ' + pct(m.lossRate) + ' (' + (res.flags.lossOver ? '목표 ' + pct(m.targetLossRate) + ' 초과' : '목표 ' + pct(m.targetLossRate) + ' 이내') + ') · 수율 합계 ' + fmtDec(m.yieldSum, 1) + '% (판매 ' + fmtDec(m.saleYieldPct, 1) + '% + 로스 ' + fmtDec(m.lossYieldPct, 1) + '%)');
    lines.push('kg당 손익분기: ' + fmt(m.costPerSaleKg) + '원 · 목표 마진 반영 단가: ' + fmt(m.targetPricePerKg) + '원');
    lines.push('목표 도달 매출: ' + fmt(m.targetRevenue) + '원 · 현재 매출 대비 ' + signed(m.revenueGapToTarget) + '원');
    lines.push('');
    lines.push('[부위별]');
    res.parts.forEach(function (p) {
      if (p.kind === 'sale') {
        lines.push('- ' + p.name + ': 수율 ' + fmtDec(p.yieldPct, 1) + '% · ' + fmtDec(p.weightKg, 2) + 'kg · ' + fmt(p.pricePerKg) + '원/kg · 매출 ' + fmt(p.revenue) + '원 (' + pct(p.revenueShare) + ') · 손익분기 ' + fmt(p.breakEvenPrice) + '원 · 목표 단가 ' + fmt(p.targetPrice) + '원 ' + (p.meetsTarget ? '✓ +' : '✗ -') + fmt(Math.abs(p.priceGap)) + '원');
      } else {
        lines.push('- [로스] ' + p.name + ': 수율 ' + fmtDec(p.yieldPct, 1) + '% · ' + fmtDec(p.weightKg, 2) + 'kg · 로스 원가 ' + fmt(p.lossCost) + '원');
      }
    });
    lines.push('');
    lines.push('[판정] ' + v.label + ' — ' + v.title);
    lines.push(v.sub);
    if (v.reasons.length) lines.push('사유: ' + v.reasons.map(function (r) { return r.text; }).join(' / '));
    lines.push('');
    lines.push('※ 참고용 시뮬레이션 — 일반 정육 발골 참고 수율 기반이며 실제 수율·단가는 등급·지육·거래처에 따라 달라집니다');
    return lines.join('\n');
  }

  /* ── CSV ── */
  function csvText(res) {
    var m = res.metrics, v = res.verdict;
    var lines = [];
    lines.push(['구분', '항목', '수율(%)', '중량(kg)', '단가(원)', '금액(원)', '비고'].map(csvCell).join(','));
    lines.push(['지육', m.speciesLabel, 100, round1(m.carcassKg), round(m.pricePerKg), m.carcassCost, 'kg당 사입가 ' + fmt(m.pricePerKg) + '원'].map(csvCell).join(','));
    lines.push(['부대비용', '도축·운송·포장·인건비', '', '', '', m.extraCost, '합계'].map(csvCell).join(','));
    res.parts.forEach(function (p) {
      if (p.kind === 'sale') {
        lines.push(['판매', p.name, round2(p.yieldPct), round2(p.weightKg), round(p.pricePerKg), round(p.revenue),
          '매출 비중 ' + pct(p.revenueShare) + ' · 손익분기 ' + fmt(p.breakEvenPrice) + '원/kg · 목표 ' + fmt(p.targetPrice) + '원/kg · ' + (p.meetsTarget ? '목표 충족' : '목표 미달 ' + fmt(p.priceGap))].map(csvCell).join(','));
      } else {
        lines.push(['로스', p.name, round2(p.yieldPct), round2(p.weightKg), 0, 0, '비식용 · 로스 원가 ' + fmt(p.lossCost) + '원'].map(csvCell).join(','));
      }
    });
    lines.push(['합계', '총 사입 원가', '', '', '', m.totalCost, '지육 ' + fmt(m.carcassCost) + ' + 부대비용 ' + fmt(m.extraCost)].map(csvCell).join(','));
    lines.push(['합계', '예상 총 매출', round1(m.saleYieldPct), round1(m.totalSaleWeight), '', m.totalRevenue, '가중평균 ' + fmt(m.weightedAvgPrice) + '원/kg'].map(csvCell).join(','));
    lines.push(['결과', '실수익', '', '', '', round(m.profit), '실마진율 ' + pct(m.marginRate) + ' · 목표 ' + pct(m.targetMarginRate)].map(csvCell).join(','));
    lines.push(['결과', '실마진율', '', '', '', (m.marginRate * 100).toFixed(1), '% · 목표 ' + pct(m.targetMarginRate)].map(csvCell).join(','));
    lines.push(['결과', '비식용 로스율', '', '', '', (m.lossRate * 100).toFixed(1), '% · 목표 ' + pct(m.targetLossRate) + (res.flags.lossOver ? ' 초과' : ' 이내')].map(csvCell).join(','));
    lines.push(['결과', '수율 합계', '', '', '', round1(m.yieldSum), '% · 판매 ' + round1(m.saleYieldPct) + '% + 로스 ' + round1(m.lossYieldPct) + '%'].map(csvCell).join(','));
    lines.push(['결과', 'kg당 손익분기', '', '', '', round1(m.costPerSaleKg), '총 사입 원가 ÷ 판매 정육 ' + fmtDec(m.totalSaleWeight, 1) + 'kg'].map(csvCell).join(','));
    lines.push(['결과', 'kg당 목표 단가', '', '', '', round1(m.targetPricePerKg), '목표 마진 ' + pct(m.targetMarginRate) + ' 반영'].map(csvCell).join(','));
    lines.push(['판정', '종합', '', '', '', '', v.label + ' — ' + v.title + ' · ' + v.sub].map(csvCell).join(','));
    lines.push(['안내', '참고용', '', '', '', '', '일반 정육 발골 참고 수율 기반 시뮬레이션 — 실제 수율·단가는 등급·지육·거래처에 따라 달라집니다'].map(csvCell).join(','));
    return lines.join('\n');
  }

  return {
    VERSION: VERSION,
    YIELD_TOL: YIELD_TOL, DEFAULT_TARGET_MARGIN: DEFAULT_TARGET_MARGIN, DEFAULT_TARGET_LOSS: DEFAULT_TARGET_LOSS,
    MAX_TARGET_MARGIN: MAX_TARGET_MARGIN, MAX_SLOTS: MAX_SLOTS, MAX_PART_ROWS: MAX_PART_ROWS,
    SPECIES: SPECIES, SPECIES_MAP: SPECIES_MAP, speciesById: speciesById, speciesLabel: speciesLabel,
    PART_KINDS: PART_KINDS, PART_KIND_MAP: PART_KIND_MAP,
    PRESETS: PRESETS, presetById: presetById, presetInput: presetInput, speciesTemplate: speciesTemplate,
    normalize: normalize, compute: compute, buildVerdict: buildVerdict, buildFindings: buildFindings,
    summaryText: summaryText, csvText: csvText,
    num: num, max0: max0, clamp: clamp, round: round, round1: round1, round2: round2, round3: round3,
    fmt: fmt, fmtDec: fmtDec, signed: signed, pct: pct, todayISO: todayISO, csvCell: csvCell
  };
});
