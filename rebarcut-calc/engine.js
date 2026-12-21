/* RebarCut Calc — 철근 1D 절단 최적화 & 레미콘 m³·할증·견적 검증 엔진
   브라우저와 QuickJS 양쪽에서 동작하는 순수 로직 (서버 전송 없음)

   기준 (2026-12 참고값 · 지역·시점·거래처에 따라 달라짐)
   · 철근 규격 단위중량(kg/m): D10 0.560 · D13 0.995 · D16 1.560 ·
     D19 2.250 · D22 3.040 · D25 3.980 (KSD 3504 이형철근 공칭 단위중량)
   · 정척 길이: 8m(8,000mm) · 10m(10,000mm) · 12m(12,000mm) 또는 직접 입력(mm)
   · 절단날 손실(kerf): 기본 3mm — 조각 하나를 배치할 때마다 길이 + kerf를 소비(보수적 모델)
   · 절단 최적화: First-Fit Decreasing(FFD)과 Best-Fit Decreasing(BFD)을 모두 돌려
     정척 본수가 적은 쪽을 채택(같으면 FFD)
   · 로스율 = (총 투입 정척 길이 − 총 부재 길이) / 총 투입 정척 길이
     = (자투리 + 절단날 손실) / 총 투입 길이
   · 정척 길이 비교: 8m·10m·12m(직접 입력이면 함께)를 각각 절단해 자재비가 가장 낮은 길이를 추천
   · 레미콘 배합 참고 단가(원/m³): 25-24-150 116,000 · 25-18-150 112,000 ·
     24-15-150 108,000 · 30-24-150 124,000 · 40-24-150 142,000 (참고값, 직접 입력 가능)
   · 물량 할증률(여유율): 기본 3% 범위 0~15% → 발주 체적 = 순 체적 × (1 + 할증률)
   · 믹서트럭: 기본 6m³ 적재, 필요 대수 = 올림(발주 체적 ÷ 트럭 용량)
   · 펌프카 비용: 기본 450,000원(1대·1회 참고값, 직접 입력)
   · 야간 할증 +10% · 주말·공휴일 할증 +15% (레미콘 자재비에만 적용, 합산)
   · 견적 판정: 예상 원가 대비 −5% 초과 +8% 이하 적정 · +8% 초과 +15% 이하 주의 ·
     +15% 초과 과다청구 의심 · −5% 미만 과소 견적(물량 누락) 주의
   · 철근 로스율 8% 초과는 주의(로스율 높음), 15% 초과는 로스율 높음 강조
     · 다른 정척 길이로 5% 이상 절감되면 정척 변경 권장

   숫자는 화면 표시에서 반올림하고, 금액은 '원' 단위 정수로 반올림한다. */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RCC = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';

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
  function signed(v) { return (v > 0 ? '+' : '') + fmt(v); }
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

  /* ── 철근 규격·정척·기준값 ── */
  var BAR_SIZES = [
    { id: 'D10', label: 'D10', weight: 0.560 },
    { id: 'D13', label: 'D13', weight: 0.995 },
    { id: 'D16', label: 'D16', weight: 1.560 },
    { id: 'D19', label: 'D19', weight: 2.250 },
    { id: 'D22', label: 'D22', weight: 3.040 },
    { id: 'D25', label: 'D25', weight: 3.980 }
  ];
  var BAR_MAP = {};
  BAR_SIZES.forEach(function (b) { BAR_MAP[b.id] = b; });

  var STOCK_OPTIONS = [
    { id: '8m', label: '8m 정척', mm: 8000 },
    { id: '10m', label: '10m 정척', mm: 10000 },
    { id: '12m', label: '12m 정척', mm: 12000 },
    { id: 'custom', label: '직접 입력 (mm)', mm: 0 }
  ];
  var STOCK_MAP = {};
  STOCK_OPTIONS.forEach(function (s) { STOCK_MAP[s.id] = s; });
  var STOCK_COMPARE_MM = [8000, 10000, 12000];

  var DEFAULT_KERF_MM = 3;
  var DEFAULT_PRICE_PER_TON = 1050000;
  var LOSS_WARN_RATE = 0.08;
  var LOSS_HIGH_RATE = 0.15;
  var STOCK_REC_WARN_PCT = 0.05;

  /* ── 레미콘 배합·기준값 ── */
  var MIXES = [
    { id: '25-24-150', label: '25-24-150', price: 116000, desc: 'fck 25MPa · 슬럼프 240mm · 골재 150mm — 일반 슬래브·기초' },
    { id: '25-18-150', label: '25-18-150', price: 112000, desc: 'fck 25MPa · 슬럼프 180mm · 골재 150mm' },
    { id: '24-15-150', label: '24-15-150', price: 108000, desc: 'fck 24MPa · 슬럼프 150mm · 골재 150mm' },
    { id: '30-24-150', label: '30-24-150', price: 124000, desc: 'fck 30MPa · 슬럼프 240mm · 골재 150mm' },
    { id: '40-24-150', label: '40-24-150', price: 142000, desc: 'fck 40MPa · 슬럼프 240mm · 골재 150mm — 고강도' },
    { id: 'custom', label: '직접 입력', price: 0, desc: '단가 직접 입력' }
  ];
  var MIX_MAP = {};
  MIXES.forEach(function (m) { MIX_MAP[m.id] = m; });

  var DEFAULT_ALLOWANCE_PCT = 3;
  var ALLOWANCE_MIN_PCT = 0;
  var ALLOWANCE_MAX_PCT = 15;
  var ALLOWANCE_TYPICAL_MAX_PCT = 5;
  var DEFAULT_TRUCK_CAPACITY = 6;
  var DEFAULT_PUMP_COST = 450000;
  var TIME_SURCHARGE = { night: 0.10, weekend: 0.15 };
  var UNIT_HIGH_RATE = 0.10;
  var UNIT_LOW_RATE = 0.90;

  var QUOTE_OK_LOW = -0.05;
  var QUOTE_OK_HIGH = 0.08;
  var QUOTE_WARN_HIGH = 0.15;

  /* ── 프리셋 3종 ── */
  var PRESETS = [
    {
      id: 'slab-ok', label: '적정 발주', sub: '소규모 슬래브·기초',
      note: 'D13 8m 정척으로 로스율 1.8%, 레미콘 25-24-150 5.4m³를 3% 할증해 발주합니다. 업체 견적 1,120,000원이 예상 원가 1,095,192원 대비 +2.3%로 적정 범위(−5%~+8%) 안입니다',
      rebar: {
        barSize: 'D13', stockMode: '8m', stockCustomMm: 0, kerfMm: 3, pricePerTon: 1050000,
        members: [
          { name: '기초 상부근', lengthMm: 3950, qty: 8 },
          { name: '기초 하부근', lengthMm: 3950, qty: 8 },
          { name: '슬래브 장변근', lengthMm: 3900, qty: 6 },
          { name: '슬래브 단변근', lengthMm: 2600, qty: 12 }
        ]
      },
      concrete: {
        sections: [
          { name: '바닥 슬래브', w: 6, l: 4, h: 0.15, count: 1 },
          { name: '줄기초', w: 0.6, l: 6, h: 0.5, count: 1 }
        ],
        mixId: '25-24-150', unitPrice: 116000, allowancePct: 3, truckCapacity: 6,
        pumpCost: 450000, night: false, weekend: false, quote: 1120000
      }
    },
    {
      id: 'loss-warn', label: '주의 — 로스율 높음', sub: '정척 12m 변경 권장',
      note: '보 주근 5,950mm 8개를 8m 정척으로 자르면 한 본에 1개만 들어가 로스율 26.3%입니다. 12m 정척으로 바꾸면 6본·로스율 1.7%로 자재비 25%가 줄어듭니다. 레미콘 견적 950,000원은 적정(+2.2%)이지만 종합 판정은 주의입니다',
      rebar: {
        barSize: 'D13', stockMode: '8m', stockCustomMm: 0, kerfMm: 3, pricePerTon: 1050000,
        members: [
          { name: '보 주근', lengthMm: 5950, qty: 8 },
          { name: '기둥 주근', lengthMm: 2900, qty: 8 }
        ]
      },
      concrete: {
        sections: [
          { name: '보', w: 0.3, l: 6, h: 0.6, count: 2 },
          { name: '기둥', w: 0.4, l: 0.4, h: 2.9, count: 4 }
        ],
        mixId: '25-24-150', unitPrice: 116000, allowancePct: 3, truckCapacity: 6,
        pumpCost: 450000, night: false, weekend: false, quote: 950000
      }
    },
    {
      id: 'overquote', label: '과다청구 의심', sub: '할증·단가·야간할증 부풀림',
      note: '레미콘 11.2m³를 할증 15%·단가 138,000원(참고 116,000원 +19%)·야간+주말 할증 25%·펌프카 650,000원으로 계산하면 예상 원가 2,871,800원입니다. 업체 견적 3,400,000원은 +18.4%로 과다청구 의심 기준(+15%)을 넘습니다',
      rebar: {
        barSize: 'D16', stockMode: '10m', stockCustomMm: 0, kerfMm: 3, pricePerTon: 1050000,
        members: [
          { name: '독립기초 주근', lengthMm: 4600, qty: 8 },
          { name: '기초 보강근', lengthMm: 3300, qty: 12 },
          { name: '스터럽', lengthMm: 1500, qty: 12 }
        ]
      },
      concrete: {
        sections: [
          { name: '기초 슬래브', w: 8, l: 5, h: 0.2, count: 1 },
          { name: '기초 보', w: 0.5, l: 8, h: 0.8, count: 1 }
        ],
        mixId: '25-24-150', unitPrice: 138000, allowancePct: 15, truckCapacity: 6,
        pumpCost: 650000, night: true, weekend: true, quote: 3400000
      }
    }
  ];

  function presetById(id) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) return PRESETS[i];
    return null;
  }
  function presetInput(id) {
    var p = presetById(id);
    if (!p) return null;
    function clone(o) { return JSON.parse(JSON.stringify(o)); }
    return { preset: id, rebar: clone(p.rebar), concrete: clone(p.concrete) };
  }

  /* ── 정규화 ── */
  function normalizeRebar(r) {
    r = r || {};
    var barSize = BAR_MAP[r.barSize] ? r.barSize : 'D13';
    var stockMode = (r.stockMode === '8m' || r.stockMode === '10m' || r.stockMode === '12m' || r.stockMode === 'custom') ? r.stockMode : '8m';
    var kerfMm = (r.kerfMm === '' || r.kerfMm == null) ? DEFAULT_KERF_MM : num(r.kerfMm);
    var pricePerTon = (r.pricePerTon === '' || r.pricePerTon == null) ? DEFAULT_PRICE_PER_TON : num(r.pricePerTon);
    var members = (Array.isArray(r.members) ? r.members : []).map(function (m, i) {
      m = m || {};
      var name = String(m.name == null ? '' : m.name).trim();
      return {
        name: name || ('부재 ' + (i + 1)),
        lengthMm: num(m.lengthMm),
        qty: num(m.qty),
        blank: name === '' && num(m.lengthMm) === 0 && num(m.qty) === 0
      };
    });
    return {
      barSize: barSize,
      stockMode: stockMode,
      stockCustomMm: num(r.stockCustomMm),
      kerfMm: kerfMm,
      pricePerTon: pricePerTon,
      members: members
    };
  }

  function normalizeConcrete(c) {
    c = c || {};
    var mixId = '25-24-150';
    if (c.mixId === 'custom') mixId = 'custom';
    else if (MIX_MAP[c.mixId]) mixId = c.mixId;
    var baseMix = MIX_MAP[mixId === 'custom' ? '25-24-150' : mixId];
    var unitPrice = (c.unitPrice === '' || c.unitPrice == null) ? (mixId === 'custom' ? 0 : baseMix.price) : num(c.unitPrice);
    var allowancePct = (c.allowancePct === '' || c.allowancePct == null) ? DEFAULT_ALLOWANCE_PCT : num(c.allowancePct);
    var truckCapacity = (c.truckCapacity === '' || c.truckCapacity == null) ? DEFAULT_TRUCK_CAPACITY : num(c.truckCapacity);
    var pumpCost = (c.pumpCost === '' || c.pumpCost == null) ? DEFAULT_PUMP_COST : num(c.pumpCost);
    var sections = (Array.isArray(c.sections) ? c.sections : []).map(function (s, i) {
      s = s || {};
      var name = String(s.name == null ? '' : s.name).trim();
      var w = num(s.w), l = num(s.l), h = num(s.h), cnt = num(s.count);
      return {
        name: name || ('부위 ' + (i + 1)),
        w: w, l: l, h: h, count: cnt,
        blank: name === '' && w === 0 && l === 0 && h === 0 && cnt === 0
      };
    });
    return {
      sections: sections,
      mixId: mixId,
      unitPrice: unitPrice,
      allowancePct: allowancePct,
      truckCapacity: truckCapacity,
      pumpCost: pumpCost,
      night: !!c.night,
      weekend: !!c.weekend,
      quote: num(c.quote)
    };
  }

  function normalize(input) {
    input = input || {};
    return {
      preset: input.preset || null,
      today: input.today || todayISO(),
      rebar: normalizeRebar(input.rebar),
      concrete: normalizeConcrete(input.concrete)
    };
  }

  /* ── 철근 절단 ── */
  function stockLabelFor(mm) {
    if (mm === 8000) return '8m';
    if (mm === 10000) return '10m';
    if (mm === 12000) return '12m';
    return fmt(mm) + 'mm';
  }

  function resolveStock(r) {
    if (r.stockMode === '8m') return { mm: 8000, label: '8m', standard: true, invalid: false };
    if (r.stockMode === '10m') return { mm: 10000, label: '10m', standard: true, invalid: false };
    if (r.stockMode === '12m') return { mm: 12000, label: '12m', standard: true, invalid: false };
    var mm = Math.round(num(r.stockCustomMm));
    if (!(mm > 0)) return { mm: 0, label: '직접 입력', standard: false, invalid: true };
    return { mm: mm, label: fmt(mm) + 'mm', standard: false, invalid: false };
  }

  function expandPieces(r, stockMm, kerf) {
    var pieces = [], impossible = [], warnings = [];
    r.members.forEach(function (m, idx) {
      if (m.blank) return;
      var len = num(m.lengthMm);
      var qty = Math.round(num(m.qty));
      if (!(len > 0) || !(qty > 0)) {
        warnings.push({
          key: 'invalid-member', level: 'warn',
          text: m.name + ' — 길이 ' + fmt(len) + 'mm · 수량 ' + fmt(qty) + '개가 0 이하라 계산에서 제외했습니다',
          detail: '부재 길이(mm)와 수량은 모두 양수여야 절단 배치를 계산합니다'
        });
        return;
      }
      if (len + kerf > stockMm) {
        impossible.push({ parentIdx: idx, name: m.name, lengthMm: len, qty: qty, reason: len > stockMm ? 'length' : 'kerf' });
        return;
      }
      for (var k = 0; k < qty; k++) pieces.push({ parentIdx: idx, name: m.name, lengthMm: len });
    });
    return { pieces: pieces, impossible: impossible, warnings: warnings };
  }

  function finalizeBins(rawBins, stockMm, kerf) {
    return rawBins.map(function (b, i) {
      var pieceMm = 0;
      b.items.forEach(function (it) { pieceMm += it.lengthMm; });
      var kerfMm = b.items.length * kerf;
      var leftoverMm = Math.max(0, stockMm - pieceMm - kerfMm);
      return {
        no: i + 1,
        items: b.items,
        pieceMm: round2(pieceMm),
        kerfMm: round2(kerfMm),
        leftoverMm: round2(leftoverMm),
        usedPct: stockMm > 0 ? pieceMm / stockMm : 0
      };
    });
  }

  function cutPack(pieces, stockMm, kerf, mode) {
    var sorted = pieces.slice().sort(function (a, b) {
      return (b.lengthMm - a.lengthMm) || (a.parentIdx - b.parentIdx);
    });
    var bins = [];
    sorted.forEach(function (p) {
      var need = p.lengthMm + kerf;
      var target = -1;
      if (mode === 'bfd') {
        var bestRem = Infinity;
        for (var i = 0; i < bins.length; i++) {
          var rem = stockMm - bins[i].used;
          if (rem >= need && rem < bestRem) { bestRem = rem; target = i; }
        }
      } else {
        for (var j = 0; j < bins.length; j++) {
          if (stockMm - bins[j].used >= need) { target = j; break; }
        }
      }
      if (target < 0) { bins.push({ items: [], used: 0 }); target = bins.length - 1; }
      bins[target].items.push({ parentIdx: p.parentIdx, name: p.name, lengthMm: p.lengthMm });
      bins[target].used += need;
    });
    return finalizeBins(bins, stockMm, kerf);
  }

  function chooseCut(pieces, stockMm, kerf) {
    var ffd = cutPack(pieces, stockMm, kerf, 'ffd');
    var bfd = cutPack(pieces, stockMm, kerf, 'bfd');
    var useBfd = bfd.length < ffd.length;
    return {
      bins: useBfd ? bfd : ffd,
      ffdBars: ffd.length,
      bfdBars: bfd.length,
      method: useBfd ? 'BFD' : 'FFD'
    };
  }

  function emptyRebarResult(r, stock, warnings, flags, impossible) {
    return {
      barSize: r.barSize, barLabel: r.barSize, unitWeight: (BAR_MAP[r.barSize] || BAR_MAP.D13).weight,
      stockLengthMm: stock.mm, stockLabel: stock.label, stockStandard: !!stock.standard,
      kerfMm: r.kerfMm, pricePerTon: r.pricePerTon,
      members: [], piecesCount: 0, totalPieceMm: 0,
      ffdBars: 0, bfdBars: 0, method: 'FFD',
      bars: [], barCount: 0, totalInputMm: 0,
      inputWeightKg: 0, inputWeightTon: 0, materialCost: 0,
      lossMm: 0, kerfTotalMm: 0, leftoverTotalMm: 0, lossRate: 0,
      comparison: [], cheapest: null,
      rec: { changeStock: false, savingsWon: 0, savingsMm: 0, savingsPct: 0, recommendedLabel: '', recommendedMm: 0 },
      impossible: impossible || [], warnings: warnings, flags: flags
    };
  }

  function computeRebar(raw) {
    var r = normalizeRebar(raw);
    var warnings = [];
    var flags = {
      empty: false, hasImpossible: false, impossibleCount: 0, negPrice: false,
      lossWarn: false, lossHigh: false, stockRec: false, stockRecWarn: false,
      currentIsCheapest: false, negKerf: false, kerfClamped: false
    };
    var bar = BAR_MAP[r.barSize] || BAR_MAP.D13;
    var stock = resolveStock(r);
    var effPrice = r.pricePerTon > 0 ? r.pricePerTon : 0;

    if (r.pricePerTon < 0) {
      flags.negPrice = true;
      warnings.push({
        key: 'price', level: 'warn',
        text: '철근 단가가 음수(' + fmt(r.pricePerTon) + '원/ton)라 0원으로 처리했습니다',
        detail: '정척 길이 비교는 가격 대신 필요 길이(mm) 기준으로 추천합니다'
      });
    }
    if (stock.invalid) {
      warnings.push({
        key: 'stock', level: 'warn',
        text: '정척 직접 입력 길이가 ' + fmt(r.stockCustomMm) + 'mm — 양수(mm)로 넣어야 계산합니다',
        detail: '8m·10m·12m 정척을 고르거나 1,000mm 이상 정수를 직접 입력하세요'
      });
      flags.empty = true;
      return emptyRebarResult(r, stock, warnings, flags);
    }

    var kerf = r.kerfMm;
    if (!(kerf >= 0)) {
      flags.negKerf = true;
      kerf = 0;
      warnings.push({ key: 'kerf', level: 'warn', text: '절단날 손실(kerf)이 음수라 0mm로 처리했습니다', detail: '보통 3mm(절단기 날 두께)를 씁니다' });
    } else if (kerf > 50) {
      flags.kerfClamped = true;
      kerf = 50;
      warnings.push({ key: 'kerf', level: 'warn', text: '절단날 손실이 50mm를 넘어 50mm로 보정했습니다', detail: '보통 3mm(절단기 날 두께)를 씁니다' });
    }

    var exp = expandPieces(r, stock.mm, kerf);
    exp.warnings.forEach(function (w) { warnings.push(w); });

    if (exp.impossible.length) {
      flags.hasImpossible = true;
      flags.impossibleCount = exp.impossible.length;
      exp.impossible.forEach(function (im) {
        var why = im.reason === 'length'
          ? ('정척 ' + stock.label + '(' + fmt(stock.mm) + 'mm)보다 길어 절단 불가')
          : ('정척 ' + fmt(stock.mm) + 'mm에서 절단날 손실 ' + fmt(kerf) + 'mm를 더하면 ' + fmt(im.lengthMm + kerf) + 'mm로 초과 — 절단 불가');
        warnings.push({
          key: 'cut', level: 'bad',
          text: im.name + ' ' + fmt(im.lengthMm) + 'mm × ' + fmt(im.qty) + '개 — ' + why,
          detail: '정척 길이를 늘리거나 부재를 두 구간으로 나눠 이음길이를 잡으세요'
        });
      });
    }

    var pieces = exp.pieces;
    if (!pieces.length) {
      flags.empty = true;
      if (!flags.hasImpossible && !exp.warnings.length) {
        warnings.push({
          key: 'empty', level: 'warn',
          text: '절단할 부재가 없습니다 — 부재명·길이(mm)·수량을 입력하세요',
          detail: '프리셋을 고르면 부재 목록이 한 번에 채워집니다'
        });
      }
      return emptyRebarResult(r, stock, warnings, flags, exp.impossible);
    }

    var packed = chooseCut(pieces, stock.mm, kerf);
    var bars = packed.bins;
    var barCount = bars.length;
    var totalPieceMm = 0;
    pieces.forEach(function (p) { totalPieceMm += p.lengthMm; });
    totalPieceMm = round2(totalPieceMm);
    var totalInputMm = barCount * stock.mm;
    var kerfTotalMm = 0, leftoverTotalMm = 0;
    bars.forEach(function (b) { kerfTotalMm += b.kerfMm; leftoverTotalMm += b.leftoverMm; });
    kerfTotalMm = round2(kerfTotalMm);
    leftoverTotalMm = round2(leftoverTotalMm);
    var lossMm = round2(totalInputMm - totalPieceMm);
    var lossRate = totalInputMm > 0 ? lossMm / totalInputMm : 0;
    var inputWeightKg = round2((totalInputMm / 1000) * bar.weight);
    var inputWeightTon = round3(inputWeightKg / 1000);
    var materialCost = round((inputWeightKg / 1000) * effPrice);

    /* 정척 길이별 비교 (8m · 10m · 12m + 직접 입력) */
    var candMm = STOCK_COMPARE_MM.slice();
    if (!stock.standard && stock.mm > 0 && candMm.indexOf(stock.mm) < 0) candMm.push(stock.mm);
    var comparison = candMm.map(function (mm) {
      var pk = chooseCut(pieces, mm, kerf);
      var bc = pk.bins.length;
      var tIn = bc * mm;
      var wKg = round2((tIn / 1000) * bar.weight);
      var cost = round((wKg / 1000) * effPrice);
      var lRate = tIn > 0 ? (tIn - totalPieceMm) / tIn : 0;
      return {
        stockLengthMm: mm,
        label: stockLabelFor(mm),
        barCount: bc,
        ffdBars: pk.ffdBars,
        bfdBars: pk.bfdBars,
        method: pk.method,
        totalInputMm: tIn,
        lossRate: lRate,
        inputWeightKg: wKg,
        inputWeightTon: round3(wKg / 1000),
        materialCost: cost,
        isCurrent: mm === stock.mm,
        isCheapest: false
      };
    });
    var cheapest = null;
    comparison.forEach(function (c) {
      if (!cheapest) { cheapest = c; return; }
      if (effPrice > 0) {
        if (c.materialCost < cheapest.materialCost ||
          (c.materialCost === cheapest.materialCost && (c.barCount < cheapest.barCount ||
            (c.barCount === cheapest.barCount && c.stockLengthMm < cheapest.stockLengthMm)))) cheapest = c;
      } else {
        if (c.totalInputMm < cheapest.totalInputMm ||
          (c.totalInputMm === cheapest.totalInputMm && c.stockLengthMm < cheapest.stockLengthMm)) cheapest = c;
      }
    });
    if (cheapest) cheapest.isCheapest = true;

    var current = null;
    comparison.forEach(function (c) { if (c.isCurrent) current = c; });
    if (!current) {
      current = {
        stockLengthMm: stock.mm, label: stock.label, barCount: barCount,
        totalInputMm: totalInputMm, lossRate: lossRate, inputWeightKg: inputWeightKg,
        materialCost: materialCost, isCurrent: true, isCheapest: false
      };
    }
    flags.currentIsCheapest = !!(cheapest && cheapest.isCurrent);
    var rec = { changeStock: false, savingsWon: 0, savingsMm: 0, savingsPct: 0, recommendedLabel: '', recommendedMm: 0 };
    if (cheapest && !cheapest.isCurrent) {
      rec.changeStock = true;
      rec.recommendedLabel = cheapest.label;
      rec.recommendedMm = cheapest.stockLengthMm;
      rec.savingsWon = Math.max(0, current.materialCost - cheapest.materialCost);
      rec.savingsMm = Math.max(0, current.totalInputMm - cheapest.totalInputMm);
      rec.savingsPct = effPrice > 0 && current.materialCost > 0
        ? rec.savingsWon / current.materialCost
        : (current.totalInputMm > 0 ? rec.savingsMm / current.totalInputMm : 0);
    }

    flags.lossWarn = lossRate > LOSS_WARN_RATE;
    flags.lossHigh = lossRate > LOSS_HIGH_RATE;
    flags.stockRec = rec.changeStock;
    flags.stockRecWarn = rec.changeStock && rec.savingsPct >= STOCK_REC_WARN_PCT;

    /* 로스율·정척 추천 경고 */
    if (flags.lossWarn) {
      var lossDetail = '필요 ' + barCount + '본 · 자투리 ' + fmt(leftoverTotalMm) + 'mm + 절단날 손실 ' + fmt(kerfTotalMm) + 'mm = 손실 ' + fmt(lossMm) + 'mm (권장 ' + pct(LOSS_WARN_RATE, 0) + ' 이하)';
      if (rec.changeStock) lossDetail += ' · 정척 ' + rec.recommendedLabel + '로 바꾸면 ' + pct(rec.savingsPct) + ' 절감(' + fmt(rec.savingsWon) + '원)';
      warnings.push({
        key: 'loss', level: 'warn',
        text: '절단 로스율 ' + pct(lossRate) + ' — 로스율 높음' + (flags.lossHigh ? ' (15% 초과)' : ''),
        detail: lossDetail,
        amountText: rec.changeStock && rec.savingsWon > 0 ? fmt(rec.savingsWon) + '원 절감' : ''
      });
    } else {
      warnings.push({
        key: 'loss', level: 'ok',
        text: '절단 로스율 ' + pct(lossRate) + ' — 양호 (권장 ' + pct(LOSS_WARN_RATE, 0) + ' 이하)',
        detail: '필요 ' + barCount + '본 · FFD ' + packed.ffdBars + '본 / BFD ' + packed.bfdBars + '본 → ' + packed.method + ' 채택 · 자투리 ' + fmt(leftoverTotalMm) + 'mm + 절단날 손실 ' + fmt(kerfTotalMm) + 'mm'
      });
    }
    if (rec.changeStock) {
      var recText = '정척 ' + rec.recommendedLabel + ' 권장 — 현재 ' + stock.label + '보다 ' + pct(rec.savingsPct) + ' 절감';
      var recDetail = '현재 ' + stock.label + ' ' + barCount + '본 ' + fmt(materialCost) + '원 → ' + rec.recommendedLabel + ' ' + cheapest.barCount + '본 ' + fmt(cheapest.materialCost) + '원 (로스율 ' + pct(cheapest.lossRate) + ')';
      if (effPrice <= 0) recDetail = '현재 ' + stock.label + ' ' + fmt(totalInputMm) + 'mm → ' + rec.recommendedLabel + ' ' + fmt(cheapest.totalInputMm) + 'mm';
      warnings.push({
        key: 'stock', level: flags.stockRecWarn ? 'warn' : 'info',
        text: recText, detail: recDetail,
        amountText: rec.savingsWon > 0 ? fmt(rec.savingsWon) + '원' : ''
      });
    } else if (cheapest) {
      warnings.push({
        key: 'stock', level: 'info',
        text: '정척 ' + cheapest.label + '가 비교 ' + comparison.length + '종 중 가장 저렴합니다',
        detail: comparison.map(function (c) { return c.label + ' ' + c.barCount + '본 ' + (effPrice > 0 ? fmt(c.materialCost) + '원' : fmt(c.totalInputMm) + 'mm'); }).join(' · ')
      });
    }

    return {
      barSize: r.barSize, barLabel: bar.label, unitWeight: bar.weight,
      stockLengthMm: stock.mm, stockLabel: stock.label, stockStandard: !!stock.standard,
      kerfMm: kerf, pricePerTon: r.pricePerTon,
      members: r.members.filter(function (m) { return !m.blank; }),
      piecesCount: pieces.length, totalPieceMm: totalPieceMm,
      ffdBars: packed.ffdBars, bfdBars: packed.bfdBars, method: packed.method,
      bars: bars, barCount: barCount, totalInputMm: totalInputMm,
      inputWeightKg: inputWeightKg, inputWeightTon: inputWeightTon, materialCost: materialCost,
      lossMm: lossMm, kerfTotalMm: kerfTotalMm, leftoverTotalMm: leftoverTotalMm, lossRate: lossRate,
      comparison: comparison, cheapest: cheapest, rec: rec,
      impossible: exp.impossible, warnings: warnings, flags: flags
    };
  }

  /* ── 레미콘 ── */
  function judgeQuote(expected, quote) {
    var range = {
      low: round(expected * (1 + QUOTE_OK_LOW)),
      high: round(expected * (1 + QUOTE_OK_HIGH)),
      warnHigh: round(expected * (1 + QUOTE_WARN_HIGH))
    };
    if (!(expected > 0)) {
      return {
        entered: false, amount: quote > 0 ? round(quote) : 0, diff: 0, diffPct: 0, ratio: 0, level: 'none', label: '물량 없음',
        title: '타설 부위를 입력하면 예상 원가와 견적 판정을 계산합니다',
        sub: '순 체적이 0이면 적정 범위를 만들 수 없습니다',
        range: range
      };
    }
    if (!(quote > 0)) {
      return {
        entered: false, amount: 0, diff: 0, diffPct: 0, ratio: 0, level: 'none', label: '견적 미입력',
        title: '업체 견적을 넣으면 적정·주의·과다청구 의심을 판정합니다',
        sub: '예상 원가 ' + fmt(expected) + '원 · 적정 범위 ' + fmt(range.low) + '~' + fmt(range.high) + '원',
        range: range
      };
    }
    var diff = round(quote - expected);
    var ratio = expected > 0 ? diff / expected : 0;
    var qRound = round(quote);
    var level, label, title, sub;
    if (qRound > range.warnHigh) {
      level = 'bad'; label = '과다청구 의심';
      title = '업체 견적이 예상 원가보다 ' + fmt(diff) + '원 (' + pct(ratio) + ') 높습니다';
      sub = '과다청구 의심 기준(상한 +' + pct(QUOTE_WARN_HIGH, 0) + ' = ' + fmt(range.warnHigh) + '원)을 넘었습니다 — 할증률·배합 단가·야간/주말 할증·펌프카 비용을 따져 보세요';
    } else if (qRound > range.high) {
      level = 'warn'; label = '주의';
      title = '업체 견적이 예상 원가보다 ' + fmt(diff) + '원 (' + pct(ratio) + ') 높습니다 — 추가금 협의 필요';
      sub = '주의 구간(+' + pct(QUOTE_OK_HIGH, 0) + '~+' + pct(QUOTE_WARN_HIGH, 0) + ')입니다 — 할증률·단가·펌프카 내역을 확인하세요';
    } else if (qRound < range.low) {
      level = 'warn'; label = '주의';
      title = '업체 견적이 예상 원가보다 ' + fmt(-diff) + '원 (' + pct(ratio) + ') 낮습니다';
      sub = '과소 견적·물량 누락(할증 미반영) 의심 — 나중에 추가 청구되지 않도록 견적 범위를 확인하세요';
    } else {
      level = 'ok'; label = '적정';
      title = '업체 견적 ' + fmt(quote) + '원 — 예상 원가 대비 ' + signed(diff) + '원 (' + pct(ratio) + ')';
      sub = '적정 범위 ' + fmt(range.low) + '~' + fmt(range.high) + '원 안입니다 — 자재비·할증·펌프카 내역이 견적서에 있는지 확인하세요';
    }
    return {
      entered: true, amount: round(quote), diff: diff, diffPct: ratio, ratio: ratio,
      level: level, label: label, title: title, sub: sub, range: range
    };
  }

  function computeConcrete(raw) {
    var c = normalizeConcrete(raw);
    var warnings = [];
    var flags = {
      empty: false, hasInvalidSection: false, allowanceClamped: false, allowanceHigh: false,
      unitHigh: false, unitLow: false, negPrice: false, negPump: false,
      night: !!c.night, weekend: !!c.weekend, truckRounded: false
    };
    var mix = c.mixId === 'custom' ? null : MIX_MAP[c.mixId];
    var mixLabel = mix ? mix.label : '직접 입력';
    var refPrice = mix ? mix.price : 0;

    /* 타설 부위 */
    var sections = [];
    var netRaw = 0;
    c.sections.forEach(function (s, i) {
      if (s.blank) return;
      var cnt = Math.round(s.count);
      var ok = s.w > 0 && s.l > 0 && s.h > 0 && cnt > 0;
      var vol = ok ? s.w * s.l * s.h * cnt : 0;
      if (!ok) {
        flags.hasInvalidSection = true;
        warnings.push({
          key: 'section', level: 'warn',
          text: s.name + ' — 가로·세로·두께·개수가 모두 양수여야 체적을 계산합니다',
          detail: '단위는 m(미터) 기준입니다 — 예: 가로 6m × 세로 4m × 두께 0.15m × 1개'
        });
      } else {
        netRaw += vol;
      }
      sections.push({
        name: s.name, w: s.w, l: s.l, h: s.h, count: cnt, valid: ok,
        volume: vol, volumeR: round3(vol)
      });
    });
    var netVolume = round3(netRaw);

    /* 할증률 */
    var allowPct = c.allowancePct;
    var clampedPct = allowPct;
    if (allowPct < ALLOWANCE_MIN_PCT) {
      clampedPct = ALLOWANCE_MIN_PCT; flags.allowanceClamped = true;
      warnings.push({ key: 'allowance', level: 'warn', text: '할증률 ' + allowPct + '%는 범위(0~15%) 밖이라 0%로 보정했습니다', detail: '일반 철근콘크리트 물량 할증은 3% 전후를 씁니다' });
    } else if (allowPct > ALLOWANCE_MAX_PCT) {
      clampedPct = ALLOWANCE_MAX_PCT; flags.allowanceClamped = true;
      warnings.push({ key: 'allowance', level: 'warn', text: '할증률 ' + allowPct + '%는 범위(0~15%) 밖이라 15%로 보정했습니다', detail: '일반 철근콘크리트 물량 할증은 3% 전후를 씁니다' });
    }
    var allowanceRate = clampedPct / 100;
    if (clampedPct > ALLOWANCE_TYPICAL_MAX_PCT) {
      flags.allowanceHigh = true;
      warnings.push({
        key: 'allowance', level: 'warn',
        text: '할증률 ' + clampedPct + '% — 일반 3%보다 높습니다',
        detail: '할증은 손실·레벨 차이를 보정하는 여유분입니다. 15%는 순 체적 ' + fmtDec(netVolume, 3) + 'm³에 ' + fmtDec(round3(netRaw * allowanceRate), 3) + 'm³를 더 붙이는 계산입니다'
      });
    }
    var orderRaw = netRaw * (1 + allowanceRate);
    var orderVolume = round3(orderRaw);

    /* 믹서트럭 용량 */
    var truckCap = c.truckCapacity;
    if (!(truckCap > 0)) {
      truckCap = DEFAULT_TRUCK_CAPACITY;
      warnings.push({ key: 'truck', level: 'warn', text: '믹서트럭 용량이 ' + fmtDec(c.truckCapacity, 2) + 'm³ — 6m³로 계산했습니다', detail: '보통 6m³(레미콘 1대) 기준이며 현장에 따라 5~7m³입니다' });
    }
    var truckCount = orderRaw > 1e-9 ? Math.ceil(orderRaw / truckCap - 1e-9) : 0;
    var lastTruckLoad = truckCount > 0 ? round3(orderRaw - (truckCount - 1) * truckCap) : 0;
    flags.truckRounded = truckCount > 0 && Math.abs(orderRaw - truckCount * truckCap) > 1e-6;

    /* 단가 */
    var unitPrice = c.unitPrice;
    if (unitPrice < 0) {
      flags.negPrice = true;
      unitPrice = 0;
      warnings.push({ key: 'unit', level: 'warn', text: '레미콘 단가가 음수라 0원으로 처리했습니다', detail: '배합 규격 참고 단가를 선택하거나 양수 단가를 직접 입력하세요' });
    }
    if (mix && refPrice > 0) {
      if (unitPrice > refPrice * (1 + UNIT_HIGH_RATE)) {
        flags.unitHigh = true;
        warnings.push({
          key: 'unit', level: 'warn',
          text: '배합 ' + mix.label + ' 단가 ' + fmt(unitPrice) + '원/m³ — 참고단가 ' + fmt(refPrice) + '원 대비 ' + signed(round(unitPrice - refPrice)) + '원 (' + pct((unitPrice - refPrice) / refPrice) + ')',
          detail: '레미콘은 지역·거리·시점·슬럼프·시간대 할증에 따라 단가가 다릅니다 — 레미콘 회사 견적서의 배합·운송거리를 확인하세요',
          amountText: fmt(round((unitPrice - refPrice) * orderRaw)) + '원'
        });
      } else if (unitPrice > 0 && unitPrice < refPrice * UNIT_LOW_RATE) {
        flags.unitLow = true;
        warnings.push({
          key: 'unit', level: 'info',
          text: '배합 ' + mix.label + ' 단가 ' + fmt(unitPrice) + '원/m³ — 참고단가 ' + fmt(refPrice) + '원보다 ' + pct((refPrice - unitPrice) / refPrice) + ' 낮습니다',
          detail: '운송 거리·펌프 포함 여부·품질(슬럼프·골재)을 확인하세요'
        });
      }
    }

    /* 펌프카 */
    var pumpCost = c.pumpCost;
    if (pumpCost < 0) {
      flags.negPump = true;
      pumpCost = 0;
      warnings.push({ key: 'pump', level: 'warn', text: '펌프카 비용이 음수라 0원으로 처리했습니다', detail: '펌프카 1대·1회 참고값은 450,000원 전후입니다' });
    }
    if (pumpCost === 0 && !flags.negPump) {
      warnings.push({ key: 'pump', level: 'info', text: '펌프카 비용 0원 — 별도 견적인지 확인하세요', detail: '펌프카가 별도 청구되면 총 예상 원가가 올라갑니다' });
    }

    /* 야간·주말 할증 */
    var timeRate = (c.night ? TIME_SURCHARGE.night : 0) + (c.weekend ? TIME_SURCHARGE.weekend : 0);
    var matRaw = orderRaw * unitPrice;
    var timeRaw = matRaw * timeRate;
    var matCost = round(matRaw);
    var timeCost = round(timeRaw);
    var totalRaw = netRaw > 0 ? (matRaw + pumpCost + timeRaw) : 0;
    var expected = round(totalRaw);
    if (timeRate > 0) {
      var parts = [];
      if (c.night) parts.push('야간 +' + pct(TIME_SURCHARGE.night, 0));
      if (c.weekend) parts.push('주말·공휴일 +' + pct(TIME_SURCHARGE.weekend, 0));
      warnings.push({
        key: 'time', level: 'info',
        text: '시간 할증 적용 — ' + parts.join(' · ') + ' = 자재비의 +' + pct(timeRate, 0),
        detail: '레미콘 자재비 ' + fmt(matCost) + '원에 적용 → ' + fmt(timeCost) + '원 (펌프카 비용에는 적용하지 않음)',
        amountText: fmt(timeCost) + '원'
      });
    }

    /* 부위·트럭·견적 */
    if (!sections.length || netRaw <= 0) {
      flags.empty = true;
      if (!warnings.length) {
        warnings.push({ key: 'section', level: 'warn', text: '타설 부위가 없습니다 — 부위명·가로·세로·두께·개수를 입력하세요', detail: '프리셋을 고르면 타설 부위가 한 번에 채워집니다' });
      }
    } else if (truckCount > 0) {
      warnings.push({
        key: 'truck', level: 'info',
        text: '믹서트럭 ' + truckCount + '대 (' + fmtDec(truckCap, 1) + 'm³ 기준' + (flags.truckRounded ? ' · 마지막 차량 ' + fmtDec(lastTruckLoad, 3) + 'm³' : ' · 꽉 채움') + ')',
        detail: '발주 체적 ' + fmtDec(orderVolume, 3) + 'm³ ÷ ' + fmtDec(truckCap, 1) + 'm³ = ' + fmtDec(orderRaw / truckCap, 2) + '대 → 올림 ' + truckCount + '대'
      });
    }

    var quote = judgeQuote(expected, c.quote);
    if (quote.entered) {
      warnings.push({
        key: 'quote', level: quote.level,
        text: '업체 견적 ' + fmt(quote.amount) + '원 — 예상 원가 ' + fmt(expected) + '원 대비 ' + signed(quote.diff) + '원 (' + pct(quote.diffPct) + ') · ' + quote.label,
        detail: quote.sub,
        amountText: signed(quote.diff) + '원'
      });
    } else {
      warnings.push({
        key: 'quote', level: 'info',
        text: quote.label === '물량 없음' ? '타설 부위가 없어 견적을 판정하지 않습니다' : ('업체 견적 미입력 — 예상 원가 ' + fmt(expected) + '원'),
        detail: quote.label === '물량 없음' ? '부위별 가로·세로·두께·개수를 입력하면 순 체적과 발주 체적을 계산합니다' : '견적서의 청구 금액을 넣으면 적정·주의·과다청구 의심을 판정합니다'
      });
    }

    return {
      sections: sections,
      netVolume: netVolume, netVolumeRaw: netRaw,
      allowancePct: clampedPct, allowanceRate: allowanceRate,
      orderVolume: orderVolume, orderVolumeRaw: orderRaw,
      truckCapacity: truckCap, truckCount: truckCount, lastTruckLoad: lastTruckLoad,
      mixId: c.mixId, mixLabel: mixLabel, mixDesc: mix ? mix.desc : '직접 입력 단가',
      unitPrice: unitPrice, refPrice: refPrice,
      materialCost: matCost, pumpCost: round(pumpCost),
      night: c.night, weekend: c.weekend, timeRate: timeRate, timeSurcharge: timeCost,
      totalExpected: expected, expected: expected,
      quote: quote, verdict: quote,
      warnings: warnings, flags: flags
    };
  }

  /* ── 종합 판정·진단 목록 ── */
  function overallVerdict(rebar, concrete) {
    var c = concrete.verdict;
    var lossWarn = rebar.flags.lossWarn;
    var stockRecWarn = rebar.flags.stockRecWarn;
    var impossible = rebar.flags.impossibleCount > 0;
    if (c.level === 'bad') {
      return { level: 'bad', label: '과다청구 의심', title: c.title, sub: c.sub, source: 'concrete' };
    }
    if (impossible) {
      return {
        level: 'bad', label: '절단 불가',
        title: '정척보다 긴 부재가 ' + rebar.flags.impossibleCount + '건 있습니다',
        sub: '정척 길이를 늘리거나 부재를 분할하세요 — 절단 전 확인 필요', source: 'rebar'
      };
    }
    if (c.level === 'warn') {
      return { level: 'warn', label: '주의', title: c.title, sub: c.sub, source: 'concrete' };
    }
    if (lossWarn || stockRecWarn) {
      var rec = rebar.rec;
      var title, sub;
      if (lossWarn) {
        title = '철근 절단 로스율 ' + pct(rebar.lossRate) + ' — 로스율 높음';
        sub = rec.changeStock
          ? ('정척 ' + rec.recommendedLabel + '로 바꾸면 ' + pct(rec.savingsPct) + ' 절감 (' + fmt(rec.savingsWon) + '원) · ' + (c.level === 'ok' ? '레미콘 견적은 적정' : '레미콘 견적 ' + c.label))
          : ('권장 ' + pct(LOSS_WARN_RATE, 0) + ' 이하 — 부재 길이를 조정하거나 정척을 비교하세요');
      } else {
        title = '정척 ' + rec.recommendedLabel + ' 권장 — ' + pct(rec.savingsPct) + ' 절감';
        sub = '현재 ' + rebar.stockLabel + ' ' + rebar.barCount + '본 → ' + rec.recommendedLabel + ' ' + rebar.cheapest.barCount + '본 (' + fmt(rec.savingsWon) + '원) · ' + (c.level === 'ok' ? '레미콘 견적은 적정' : '레미콘 견적 ' + c.label);
      }
      return { level: 'warn', label: '주의', title: title, sub: sub, source: 'rebar' };
    }
    if (c.level === 'ok') {
      if (rebar.barCount > 0) {
        return {
          level: 'ok', label: '적정',
          title: '업체 견적 ' + fmt(c.amount) + '원 — 예상 원가 대비 ' + signed(c.diff) + '원 (' + pct(c.diffPct) + ')',
          sub: '적정 범위 안 · 철근 로스율 ' + pct(rebar.lossRate) + ' · 정척 ' + rebar.barCount + '본', source: 'both'
        };
      }
      return {
        level: 'none', label: '입력 대기',
        title: '철근 부재를 입력하세요 — 레미콘 견적은 ' + c.label,
        sub: c.title, source: 'rebar'
      };
    }
    if (rebar.barCount > 0 && concrete.netVolume > 0) {
      return {
        level: 'none', label: '견적 미입력',
        title: '철근 ' + rebar.barCount + '본 · 레미콘 ' + fmtDec(concrete.orderVolume, 3) + 'm³ 계산 완료',
        sub: '업체 견적 금액을 넣으면 적정·주의·과다청구 의심을 판정합니다', source: 'none'
      };
    }
    if (rebar.barCount > 0 && concrete.netVolume <= 0) {
      return {
        level: 'none', label: '입력 대기',
        title: '레미콘 타설 부위를 입력하세요 — 철근 ' + rebar.barCount + '본 계산 완료',
        sub: '부위별 가로·세로·두께·개수를 넣으면 순 체적·발주 체적·예상 원가를 계산합니다', source: 'concrete'
      };
    }
    if (rebar.barCount === 0 && concrete.netVolume > 0) {
      return {
        level: 'none', label: '입력 대기',
        title: '철근 부재를 입력하세요 — 레미콘 ' + fmtDec(concrete.orderVolume, 3) + 'm³ 계산 완료',
        sub: '부재명·길이(mm)·수량을 넣으면 절단 배치와 로스율을 계산합니다', source: 'rebar'
      };
    }
    return {
      level: 'none', label: '입력 대기',
      title: '부재 목록과 타설 부위를 입력하세요',
      sub: '프리셋을 고르거나 직접 입력하면 바로 계산합니다', source: 'none'
    };
  }

  function buildFindings(rebar, concrete) {
    var out = [];
    rebar.warnings.forEach(function (w) { out.push(w); });
    concrete.warnings.forEach(function (w) { out.push(w); });
    return out;
  }

  function compute(input) {
    var inp = normalize(input);
    var rebar = computeRebar(inp.rebar);
    var concrete = computeConcrete(inp.concrete);
    var verdict = overallVerdict(rebar, concrete);
    var findings = buildFindings(rebar, concrete);
    return { input: inp, rebar: rebar, concrete: concrete, verdict: verdict, findings: findings };
  }

  /* ── 요약 텍스트 ── */
  function summaryText(res) {
    var r = res.rebar, c = res.concrete, v = res.verdict;
    var lines = [];
    lines.push('[철근·레미콘 견적 요약 — RebarCut Calc] ' + (res.input && res.input.today ? res.input.today : todayISO()));
    lines.push('');
    lines.push('■ 철근 절단 (' + r.barLabel + ' · ' + r.unitWeight.toFixed(3) + ' kg/m · 정척 ' + r.stockLabel + ' ' + fmt(r.stockLengthMm) + 'mm · 절단날 손실 ' + fmtDec(r.kerfMm, 1) + 'mm)');
    if (r.barCount > 0) {
      lines.push('- 부재 ' + r.members.length + '종 ' + r.piecesCount + '개 · 총 요구 길이 ' + fmt(r.totalPieceMm) + 'mm (' + fmtDec(r.totalPieceMm / 1000, 1) + 'm)');
      lines.push('- 필요 정척 ' + r.barCount + '본 (FFD ' + r.ffdBars + ' · BFD ' + r.bfdBars + ' → ' + r.method + ') · 총 투입 ' + fmt(r.totalInputMm) + 'mm (' + fmtDec(r.totalInputMm / 1000, 1) + 'm)');
      lines.push('- 절단 로스율 ' + pct(r.lossRate) + ' (자투리 ' + fmt(r.leftoverTotalMm) + 'mm + 절단날 손실 ' + fmt(r.kerfTotalMm) + 'mm)');
      lines.push('- 총 투입 중량 ' + fmtDec(r.inputWeightKg, 2) + 'kg (' + fmtDec(r.inputWeightTon, 3) + 't) · 자재비 ' + fmt(r.materialCost) + '원 (' + fmt(r.pricePerTon) + '원/ton)');
      lines.push('- 정척 비교: ' + r.comparison.map(function (x) {
        return x.label + ' ' + x.barCount + '본 ' + fmt(x.materialCost) + '원(로스 ' + pct(x.lossRate) + ')' + (x.isCheapest ? ' ★추천' : '');
      }).join(' / '));
      if (r.rec.changeStock) {
        lines.push('- 권장: 정척 ' + r.rec.recommendedLabel + '로 변경 — ' + fmt(r.rec.savingsWon) + '원 (' + pct(r.rec.savingsPct) + ') 절감');
      }
      lines.push('- 배치: ' + r.bars.map(function (b) {
        return b.no + '번[' + b.items.map(function (it) { return it.name + ' ' + fmt(it.lengthMm); }).join('+') + ' | 자투리 ' + fmt(b.leftoverMm) + ']';
      }).join(' '));
    } else {
      lines.push('- 절단 계산 없음 (부재 입력 필요' + (r.flags.hasImpossible ? ' · 절단 불가 부재 ' + r.flags.impossibleCount + '건' : '') + ')');
    }
    lines.push('');
    lines.push('■ 레미콘 (' + c.mixLabel + ' · ' + fmt(c.unitPrice) + '원/m³ · 할증 ' + fmtDec(c.allowancePct, 1) + '% · 믹서트럭 ' + fmtDec(c.truckCapacity, 1) + 'm³)');
    lines.push('- 타설 부위 ' + c.sections.filter(function (s) { return s.valid; }).length + '개 · 순 체적 ' + fmtDec(c.netVolume, 3) + 'm³ → 할증 반영 발주 ' + fmtDec(c.orderVolume, 3) + 'm³');
    lines.push('- 믹서트럭 ' + c.truckCount + '대 (마지막 차량 ' + fmtDec(c.lastTruckLoad, 3) + 'm³)');
    lines.push('- 자재비 ' + fmt(c.materialCost) + '원 + 펌프카 ' + fmt(c.pumpCost) + '원 + 야간·주말 할증 ' + fmt(c.timeSurcharge) + '원 = 예상 원가 ' + fmt(c.expected) + '원');
    if (c.quote.entered) {
      lines.push('- 업체 견적 ' + fmt(c.quote.amount) + '원 → 차이 ' + signed(c.quote.diff) + '원 (' + pct(c.quote.diffPct) + ') · 판정 ' + c.quote.label);
    } else {
      lines.push('- 업체 견적 미입력 · 적정 범위 ' + fmt(c.quote.range.low) + '~' + fmt(c.quote.range.high) + '원');
    }
    lines.push('');
    lines.push('■ 종합 판정: ' + v.label + ' — ' + v.title);
    lines.push(v.sub);
    lines.push('');
    lines.push('※ 참고용 시뮬레이션 — 실제 발주·견적은 현장 실측, 시점·지역 단가, 운송 거리에 따라 달라집니다');
    return lines.join('\n');
  }

  /* ── CSV ── */
  function csvText(res) {
    var r = res.rebar, c = res.concrete, v = res.verdict;
    var lines = [];
    lines.push(['구분', '항목', '수량', '단위', '단가(원)', '금액(원)', '비고'].map(csvCell).join(','));
    lines.push(['철근', '규격 ' + r.barLabel, 1, '식', '', '', '단위중량 ' + r.unitWeight.toFixed(3) + ' kg/m · 정척 ' + r.stockLabel + ' ' + fmt(r.stockLengthMm) + 'mm · 절단날 손실 ' + fmtDec(r.kerfMm, 1) + 'mm · 단가 ' + fmt(r.pricePerTon) + '원/ton'].map(csvCell).join(','));
    r.members.forEach(function (m) {
      lines.push(['철근', '부재 ' + m.name, m.qty, '개', m.lengthMm, '', fmt(m.lengthMm) + 'mm × ' + fmt(m.qty) + '개 = ' + fmt(m.lengthMm * m.qty) + 'mm'].map(csvCell).join(','));
    });
    r.impossible.forEach(function (im) {
      lines.push(['철근', '절단 불가 ' + im.name, im.qty, '개', im.lengthMm, '', '정척보다 길어 절단 불가 — 정척 연장 또는 부재 분할'].map(csvCell).join(','));
    });
    lines.push(['철근', '총 요구 길이', 1, 'mm', '', r.totalPieceMm, fmtDec(r.totalPieceMm / 1000, 1) + 'm'].map(csvCell).join(','));
    lines.push(['철근', '필요 정척 (' + r.stockLabel + ')', r.barCount, '본', r.stockLengthMm, '', 'FFD ' + r.ffdBars + '본 · BFD ' + r.bfdBars + '본 → ' + r.method + ' · 총 투입 ' + fmt(r.totalInputMm) + 'mm · 로스율 ' + pct(r.lossRate)].map(csvCell).join(','));
    r.bars.forEach(function (b) {
      lines.push(['철근', '정척 ' + b.no + '번 배치', b.items.length, '개', '', b.leftoverMm, b.items.map(function (it) { return it.name + ' ' + fmt(it.lengthMm) + 'mm'; }).join(' + ') + ' · 자투리 ' + fmt(b.leftoverMm) + 'mm · 절단날 손실 ' + fmt(b.kerfMm) + 'mm'].map(csvCell).join(','));
    });
    lines.push(['철근', '총 투입 중량', 1, '식', r.pricePerTon, r.materialCost, fmtDec(r.inputWeightKg, 2) + ' kg (' + fmtDec(r.inputWeightTon, 3) + ' t) · ' + fmt(r.pricePerTon) + '원/ton'].map(csvCell).join(','));
    r.comparison.forEach(function (x) {
      lines.push(['철근', '정척 비교 ' + x.label, x.barCount, '본', x.stockLengthMm, x.materialCost, '총 ' + fmt(x.totalInputMm) + 'mm · 로스율 ' + pct(x.lossRate) + ' · ' + fmtDec(x.inputWeightKg, 2) + 'kg' + (x.isCheapest ? ' · 추천' : '') + (x.isCurrent ? ' · 현재' : '')].map(csvCell).join(','));
    });
    lines.push(['레미콘', '배합 ' + c.mixLabel, 1, '식', c.unitPrice, '', c.mixDesc + ' · 할증 ' + fmtDec(c.allowancePct, 1) + '% · 믹서트럭 ' + fmtDec(c.truckCapacity, 1) + 'm³'].map(csvCell).join(','));
    c.sections.forEach(function (s) {
      lines.push(['레미콘', '부위 ' + s.name, s.count, '개', '', s.volumeR, s.valid ? (fmtDec(s.w, 2) + ' × ' + fmtDec(s.l, 2) + ' × ' + fmtDec(s.h, 2) + 'm × ' + s.count + '개 = ' + fmtDec(s.volumeR, 3) + 'm³') : '입력 오류 — 제외'].map(csvCell).join(','));
    });
    lines.push(['레미콘', '순 체적', 1, 'm³', '', c.netVolume, ''].map(csvCell).join(','));
    lines.push(['레미콘', '할증 반영 발주 체적', 1, 'm³', '', c.orderVolume, '할증률 ' + fmtDec(c.allowancePct, 1) + '%'].map(csvCell).join(','));
    lines.push(['레미콘', '믹서트럭', c.truckCount, '대', c.truckCapacity, '', '용량 ' + fmtDec(c.truckCapacity, 1) + 'm³ · 마지막 차량 ' + fmtDec(c.lastTruckLoad, 3) + 'm³'].map(csvCell).join(','));
    lines.push(['레미콘', '레미콘 자재비', 1, '식', c.unitPrice, c.materialCost, fmtDec(c.orderVolume, 3) + 'm³ × ' + fmt(c.unitPrice) + '원'].map(csvCell).join(','));
    lines.push(['레미콘', '펌프카', 1, '회', '', c.pumpCost, ''].map(csvCell).join(','));
    lines.push(['레미콘', '야간·주말 할증', 1, '식', '', c.timeSurcharge, (c.night ? '야간 +' + pct(TIME_SURCHARGE.night, 0) : '') + (c.weekend ? (c.night ? ' · ' : '') + '주말 +' + pct(TIME_SURCHARGE.weekend, 0) : '') + (c.timeRate === 0 ? '적용 없음' : '')].map(csvCell).join(','));
    lines.push(['합계', '총 예상 원가', 1, '식', '', c.expected, '자재비 + 펌프카 + 시간 할증'].map(csvCell).join(','));
    lines.push(['판정', '업체 견적', 1, '식', '', c.quote.entered ? c.quote.amount : '', c.quote.entered ? (c.quote.label + ' — ' + c.quote.title) : '견적 미입력'].map(csvCell).join(','));
    lines.push(['판정', '예상 원가 대비 차이', 1, '식', '', c.quote.entered ? c.quote.diff : '', c.quote.entered ? (signed(c.quote.diff) + '원 · ' + pct(c.quote.diffPct)) : '—'].map(csvCell).join(','));
    lines.push(['판정', '종합', 1, '식', '', '', v.label + ' — ' + v.title + ' · ' + v.sub].map(csvCell).join(','));
    return lines.join('\n');
  }

  return {
    VERSION: VERSION,
    BAR_SIZES: BAR_SIZES, BAR_MAP: BAR_MAP, STOCK_OPTIONS: STOCK_OPTIONS, STOCK_MAP: STOCK_MAP,
    STOCK_COMPARE_MM: STOCK_COMPARE_MM,
    DEFAULT_KERF_MM: DEFAULT_KERF_MM, DEFAULT_PRICE_PER_TON: DEFAULT_PRICE_PER_TON,
    LOSS_WARN_RATE: LOSS_WARN_RATE, LOSS_HIGH_RATE: LOSS_HIGH_RATE, STOCK_REC_WARN_PCT: STOCK_REC_WARN_PCT,
    MIXES: MIXES, MIX_MAP: MIX_MAP,
    DEFAULT_ALLOWANCE_PCT: DEFAULT_ALLOWANCE_PCT, ALLOWANCE_MIN_PCT: ALLOWANCE_MIN_PCT, ALLOWANCE_MAX_PCT: ALLOWANCE_MAX_PCT,
    ALLOWANCE_TYPICAL_MAX_PCT: ALLOWANCE_TYPICAL_MAX_PCT,
    DEFAULT_TRUCK_CAPACITY: DEFAULT_TRUCK_CAPACITY, DEFAULT_PUMP_COST: DEFAULT_PUMP_COST,
    TIME_SURCHARGE: TIME_SURCHARGE, UNIT_HIGH_RATE: UNIT_HIGH_RATE, UNIT_LOW_RATE: UNIT_LOW_RATE,
    QUOTE_OK_LOW: QUOTE_OK_LOW, QUOTE_OK_HIGH: QUOTE_OK_HIGH, QUOTE_WARN_HIGH: QUOTE_WARN_HIGH,
    PRESETS: PRESETS, presetById: presetById, presetInput: presetInput,
    num: num, max0: max0, clamp: clamp, round: round, round1: round1, round2: round2, round3: round3,
    fmt: fmt, fmtDec: fmtDec, signed: signed, pct: pct, todayISO: todayISO, csvCell: csvCell,
    normalizeRebar: normalizeRebar, normalizeConcrete: normalizeConcrete, normalize: normalize,
    stockLabelFor: stockLabelFor, resolveStock: resolveStock,
    cutPack: cutPack, chooseCut: chooseCut, computeRebar: computeRebar, judgeQuote: judgeQuote,
    computeConcrete: computeConcrete, overallVerdict: overallVerdict, buildFindings: buildFindings,
    compute: compute, summaryText: summaryText, csvText: csvText
  };
});
