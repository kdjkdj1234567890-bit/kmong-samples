/* BakeryCost Calc — 베이커리·제과점 베이커스 퍼센트·발효 수율 & 실원가 정산 엔진
   브라우저와 QuickJS 양쪽에서 동작하는 순수 로직 (서버 전송 없음)

   기준 (2026-12 참고값 · 지역·시점·거래처·규격에 따라 달라짐)
   · 베이커스 퍼센트(Baker's %): 밀가루 총량을 100%로 두고 다른 재료의 중량을 밀가루 대비 %로 적는다.
     밀가루 행의 % 합계가 100%가 되면 정상이고, 다르면 경고를 내며 실제 밀가루 중량은
     '밀가루 입력량 × 밀가루 % 합계 ÷ 100'으로 계산한다.
   · 재료 중량(g) = 밀가루 입력량(g) × 베이커스 % ÷ 100
     전체 베이커스 % = 모든 재료 행의 베이커스 % 합계 (밀가루 100% 포함)
     총 반죽(g) = 밀가루 입력량 × 전체 베이커스 % ÷ 100 = Σ 재료 중량
     수분율(%) = 수분 재료(물·우유·흰자 등) 베이커스 % 합계 ÷ 밀가루 % 합계 × 100
   · 스케일 방식
     - 밀가루 기준: 밀가루 입력량(g)을 그대로 사용
     - 완성 개수 기준: 사용 가능 반죽 = 목표 개수 × 개당 반죽(g) 이 되도록
       밀가루 입력량 = 목표 개수 × 개당 반죽(g) ÷ (1 − 반죽·분할 로스%) ÷ (전체 베이커스 % ÷ 100)
   · 반죽·분할 로스% 후 사용 가능 반죽 = 총 반죽 × (1 − 로스% ÷ 100)
     분할 개수 = floor(사용 가능 반죽 ÷ 개당 반죽(g))
     불량·미판매 폐기% → 판매 가능 개수 = floor(분할 개수 × (1 − 폐기% ÷ 100))
     굽기 감량% → 완성 빵 1개 중량 = 개당 반죽(g) × (1 − 굽기 감량% ÷ 100)
   · 배치 원가 = 재료비 합계 + 포장비(개당 × 판매 가능 개수) + 배치 인건비·오븐 전력비
     개당 원가 = 배치 원가 ÷ 판매 가능 개수 (폐기·반죽 로스분은 판매 가능 개수에 실린다)
     재료 원가율 = 개당 재료비 ÷ 판매가 · 원가율 = 개당 원가 ÷ 판매가
   · 채널별 수수료
     - 매장 직판: 판매가 × 카드 수수료%
     - 배달앱: 판매가 × (중개이용료% + 결제수수료%) + 배달비 부담(원/건) ÷ 주문당 평균 개수
     - 카페 도매납품: 납품 운송비(원/개)
     개당 순마진 = 판매가 − 개당 원가 − 개당 수수료 · 마진율 = 개당 순마진 ÷ 판매가
     손익분기 판매수량 = ceil(배치 원가 ÷ (판매가 − 개당 수수료))
   · 판정(선택한 채널 기준): 순마진 < 0 → 적자 위험
     마진율 < 목표 마진율, 재료 원가율 > 목표 재료 원가율, 불량·폐기율 > 목표 폐기율,
     밀가루 배합비 합계 ≠ 100% 중 하나 → 주의 · 그 외 → 적정
   · 금액은 '원' 단위 정수로 반올림하고, 중량·수율·비율은 표시에서 반올림한다.

   숫자는 모두 참고용 시뮬레이션이며 법률·세무·위생 인증 자문이 아니다. */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BCC = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';
  var EPS = 1e-9;
  var FLOUR_TOL = 0.05;                 /* 밀가루 배합비 합계 허용 오차(%p) */
  var DEFAULT_TARGET_MARGIN = 30;       /* 목표 마진율(%) */
  var DEFAULT_TARGET_FOOD_COST = 35;    /* 목표 재료 원가율(%) */
  var DEFAULT_TARGET_DEFECT = 5;        /* 목표 불량·폐기율(%) */
  var MAX_TARGET_MARGIN = 95;
  var MAX_SLOTS = 8;
  var MAX_ING_ROWS = 40;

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

  /* ── 선택지 ── */
  var SCALE_MODES = [
    { id: 'flour', label: '밀가루 중량 기준 (g)', short: '밀가루 기준', desc: '밀가루 총량(g)을 정하면 배합비대로 재료·반죽·개수를 계산' },
    { id: 'piece', label: '완성 개수 기준 (개)', short: '개수 기준', desc: '목표 개수와 개당 반죽(g)을 정하면 필요한 밀가루·재료를 역산' }
  ];
  var SCALE_MODE_MAP = {};
  SCALE_MODES.forEach(function (s) { SCALE_MODE_MAP[s.id] = s; });

  var ING_KINDS = [
    { id: 'flour', label: '밀가루', short: '밀가루' },
    { id: 'water', label: '물·수분', short: '수분' },
    { id: 'other', label: '기타', short: '기타' }
  ];
  var ING_KIND_MAP = { flour: '밀가루', water: '물·수분', other: '기타' };

  var CHANNELS = [
    { id: 'store', label: '매장 직판', short: '매장', desc: '카드 수수료만 반영' },
    { id: 'delivery', label: '배달앱', short: '배달앱', desc: '중개이용료 + 결제수수료 + 배달비 부담' },
    { id: 'wholesale', label: '카페 도매납품', short: '도매', desc: '낮은 납품 단가 + 납품 운송비' }
  ];
  var CHANNEL_MAP = {};
  CHANNELS.forEach(function (c) { CHANNEL_MAP[c.id] = c; });
  function channelById(id) { return CHANNEL_MAP[id] || null; }
  function channelLabel(id) { var c = CHANNEL_MAP[id]; return c ? c.label : id; }

  /* ── 참고 배합비 (편집 가능) ── */
  function I(name, kind, bakersPct, pricePerKg) {
    return { name: name, kind: kind, bakersPct: bakersPct, pricePerKg: pricePerKg };
  }

  var SALT_BREAD_ING = [
    I('강력분', 'flour', 100, 1100),
    I('물', 'water', 68, 0),
    I('소금', 'other', 2, 1000),
    I('설탕', 'other', 4, 1200),
    I('인스턴트 이스트', 'other', 1.2, 8000),
    I('무염 버터', 'other', 12, 12000),
    I('탈지분유', 'other', 2, 6000)
  ];

  var CROISSANT_ING = [
    I('강력분', 'flour', 100, 1300),
    I('물', 'water', 50, 0),
    I('우유', 'other', 12, 2800),
    I('설탕', 'other', 10, 1200),
    I('소금', 'other', 2, 1000),
    I('인스턴트 이스트', 'other', 2, 8000),
    I('버터(반죽)', 'other', 10, 18000),
    I('버터(시트)', 'other', 35, 18000)
  ];

  var FINANCIER_ING = [
    I('박력분', 'flour', 100, 1200),
    I('아몬드가루', 'other', 100, 12000),
    I('무염 버터', 'other', 100, 18000),
    I('흰자', 'water', 80, 4000),
    I('설탕', 'other', 90, 1200),
    I('꿀', 'other', 15, 9000),
    I('소금', 'other', 1, 1000)
  ];

  function cloneIng(list) {
    return list.map(function (r) { return { name: r.name, kind: r.kind, bakersPct: r.bakersPct, pricePerKg: r.pricePerKg }; });
  }

  /* ── 프리셋 3종 ── */
  var PRESETS = [
    {
      id: 'saltbread-ok', label: '소금빵 (적정)', sub: '매장 직판 · 원가율 32% · 마진 66%',
      note: '소금빵 · 밀가루 3,000g · 수분율 68% · 반죽 55g × 101개 → 판매 가능 97개 · 매장 판매가 2,100원 · 개당 원가 682원(원가율 32.5%) · 마진율 66.0%로 목표 30%를 넘기고 원가율·폐기율 모두 목표 이내입니다',
      input: {
        recipeName: '소금빵', scaleMode: 'flour', targetFlourG: 3000, targetPieces: 100, doughPerPieceG: 55,
        mixLossPct: 2, bakeLossPct: 12, defectPct: 3,
        storePrice: 2100, storeCardFeePct: 1.5,
        deliveryPrice: 2500, deliveryCommissionPct: 9.8, deliveryPaymentFeePct: 3.0,
        deliveryBurdenPerOrder: 2500, avgPiecesPerOrder: 2,
        wholesalePrice: 1100, wholesaleDeliveryPerPiece: 30,
        packagingPerPiece: 100, laborCostBatch: 48000,
        targetMarginPct: 30, targetFoodCostPct: 35, targetDefectPct: 5,
        activeChannel: 'store', ingredients: SALT_BREAD_ING
      }
    },
    {
      id: 'croissant-warn', label: '크루아상 (주의)', sub: '버터 45% · 배달앱 수수료로 마진 17%',
      note: '크루아상 · 완성 60개 · 개당 반죽 65g · 버터(반죽 10% + 시트 35%)로 재료비가 높고 배달앱 판매가 3,300원에서 중개·결제·배달비 부담 1,672원이 빠져 마진율 17.4%로 목표 30%에 미달하는 주의 상태입니다',
      input: {
        recipeName: '크루아상', scaleMode: 'piece', targetFlourG: 1800, targetPieces: 60, doughPerPieceG: 65,
        mixLossPct: 2, bakeLossPct: 15, defectPct: 3,
        storePrice: 2900, storeCardFeePct: 1.5,
        deliveryPrice: 3300, deliveryCommissionPct: 9.8, deliveryPaymentFeePct: 3.0,
        deliveryBurdenPerOrder: 2500, avgPiecesPerOrder: 2,
        wholesalePrice: 1400, wholesaleDeliveryPerPiece: 30,
        packagingPerPiece: 120, laborCostBatch: 36000,
        targetMarginPct: 30, targetFoodCostPct: 35, targetDefectPct: 5,
        activeChannel: 'delivery', ingredients: CROISSANT_ING
      }
    },
    {
      id: 'financier-bad', label: '휘낭시에 도매납품 (적자 위험)', sub: '납품가 850원 · 폐기 8% · 개당 -47원',
      note: '휘낭시에 도매납품 · 밀가루 1,000g · 아몬드가루·버터 100%로 재료비가 높은데 납품가 850원 + 운송비 30원 + 폐기율 8%로 개당 -47원, 마진율 -5.6% 적자입니다',
      input: {
        recipeName: '휘낭시에', scaleMode: 'flour', targetFlourG: 1000, targetPieces: 100, doughPerPieceG: 50,
        mixLossPct: 3, bakeLossPct: 10, defectPct: 8,
        storePrice: 2200, storeCardFeePct: 1.5,
        deliveryPrice: 2600, deliveryCommissionPct: 9.8, deliveryPaymentFeePct: 3.0,
        deliveryBurdenPerOrder: 2500, avgPiecesPerOrder: 2,
        wholesalePrice: 850, wholesaleDeliveryPerPiece: 30,
        packagingPerPiece: 90, laborCostBatch: 30000,
        targetMarginPct: 30, targetFoodCostPct: 35, targetDefectPct: 5,
        activeChannel: 'wholesale', ingredients: FINANCIER_ING
      }
    }
  ];

  function presetById(id) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) return PRESETS[i];
    return null;
  }

  function rawToInput(raw) {
    raw = raw || {};
    return {
      preset: raw.preset || null,
      today: raw.today || todayISO(),
      recipeName: raw.recipeName == null ? '' : String(raw.recipeName),
      scaleMode: raw.scaleMode === 'piece' ? 'piece' : 'flour',
      targetFlourG: raw.targetFlourG,
      targetPieces: raw.targetPieces,
      doughPerPieceG: raw.doughPerPieceG,
      mixLossPct: raw.mixLossPct,
      bakeLossPct: raw.bakeLossPct,
      defectPct: raw.defectPct,
      storePrice: raw.storePrice,
      storeCardFeePct: raw.storeCardFeePct,
      deliveryPrice: raw.deliveryPrice,
      deliveryCommissionPct: raw.deliveryCommissionPct,
      deliveryPaymentFeePct: raw.deliveryPaymentFeePct,
      deliveryBurdenPerOrder: raw.deliveryBurdenPerOrder,
      avgPiecesPerOrder: raw.avgPiecesPerOrder,
      wholesalePrice: raw.wholesalePrice,
      wholesaleDeliveryPerPiece: raw.wholesaleDeliveryPerPiece,
      packagingPerPiece: raw.packagingPerPiece,
      laborCostBatch: raw.laborCostBatch,
      targetMarginPct: raw.targetMarginPct,
      targetFoodCostPct: raw.targetFoodCostPct,
      targetDefectPct: raw.targetDefectPct,
      activeChannel: raw.activeChannel,
      ingredients: cloneIng(Array.isArray(raw.ingredients) ? raw.ingredients : [])
    };
  }

  function presetInput(id) {
    var p = presetById(id);
    if (!p) return null;
    var raw = rawToInput(p.input);
    raw.preset = id;
    return normalize(raw);
  }

  /* ── 정규화 ── */
  function normalize(input) {
    input = input || {};
    var rawIng = Array.isArray(input.ingredients) ? input.ingredients : [];
    var ingredients = rawIng.slice(0, MAX_ING_ROWS).map(function (r, i) {
      r = r || {};
      var kind = (r.kind === 'flour' || r.kind === 'water') ? r.kind : 'other';
      var nm = String(r.name == null ? '' : r.name).trim();
      if (!nm) nm = '재료 ' + (i + 1);
      return {
        name: nm,
        kind: kind,
        bakersPct: max0(r.bakersPct),
        pricePerKg: max0(r.pricePerKg)
      };
    });
    var tm = input.targetMarginPct;
    var tf = input.targetFoodCostPct;
    var td = input.targetDefectPct;
    return {
      preset: input.preset || null,
      today: input.today || todayISO(),
      recipeName: String(input.recipeName == null ? '' : input.recipeName).trim(),
      scaleMode: input.scaleMode === 'piece' ? 'piece' : 'flour',
      targetFlourG: max0(input.targetFlourG),
      targetPieces: max0(input.targetPieces),
      doughPerPieceG: max0(input.doughPerPieceG),
      mixLossPct: clamp(num(input.mixLossPct), 0, 99),
      bakeLossPct: clamp(num(input.bakeLossPct), 0, 95),
      defectPct: clamp(num(input.defectPct), 0, 100),
      storePrice: max0(input.storePrice),
      storeCardFeePct: clamp(num(input.storeCardFeePct), 0, 100),
      deliveryPrice: max0(input.deliveryPrice),
      deliveryCommissionPct: clamp(num(input.deliveryCommissionPct), 0, 100),
      deliveryPaymentFeePct: clamp(num(input.deliveryPaymentFeePct), 0, 100),
      deliveryBurdenPerOrder: max0(input.deliveryBurdenPerOrder),
      avgPiecesPerOrder: max0(input.avgPiecesPerOrder),
      wholesalePrice: max0(input.wholesalePrice),
      wholesaleDeliveryPerPiece: max0(input.wholesaleDeliveryPerPiece),
      packagingPerPiece: max0(input.packagingPerPiece),
      laborCostBatch: max0(input.laborCostBatch),
      targetMarginPct: clamp(tm == null || tm === '' ? DEFAULT_TARGET_MARGIN : num(tm), 0, MAX_TARGET_MARGIN),
      targetFoodCostPct: clamp(tf == null || tf === '' ? DEFAULT_TARGET_FOOD_COST : num(tf), 0, 100),
      targetDefectPct: clamp(td == null || td === '' ? DEFAULT_TARGET_DEFECT : num(td), 0, 100),
      activeChannel: CHANNEL_MAP[input.activeChannel] ? input.activeChannel : 'store',
      ingredients: ingredients
    };
  }

  /* ── 입력 보정 경고 ── */
  function collectWarnings(raw, inp) {
    var w = [];
    raw = raw || {};
    if (!Array.isArray(raw.ingredients) || raw.ingredients.length === 0) {
      w.push({ key: 'no-ingredients', level: 'warn', text: '재료 행이 없습니다 — 밀가루와 재료를 추가하세요' });
    } else {
      raw.ingredients.slice(0, MAX_ING_ROWS).forEach(function (r, i) {
        if (!r) return;
        var nm = String(r.name == null ? '' : r.name).trim() || ('재료 ' + (i + 1));
        if (num(r.bakersPct) < 0) w.push({ key: 'pct-negative-' + i, level: 'warn', text: '"' + nm + '" 베이커스 %가 음수라 0%로 보정했습니다' });
        if (num(r.pricePerKg) < 0) w.push({ key: 'price-negative-' + i, level: 'warn', text: '"' + nm + '" 단가가 음수라 0원으로 보정했습니다' });
      });
    }
    if (num(raw.targetFlourG) < 0) w.push({ key: 'flour-negative', level: 'warn', text: '밀가루 중량이 음수라 0g으로 보정했습니다' });
    if (num(raw.targetPieces) < 0) w.push({ key: 'pieces-negative', level: 'warn', text: '목표 개수가 음수라 0개로 보정했습니다' });
    if (num(raw.doughPerPieceG) < 0) w.push({ key: 'dough-negative', level: 'warn', text: '개당 반죽 중량이 음수라 0g으로 보정했습니다' });
    if (num(raw.mixLossPct) < 0) w.push({ key: 'mixloss-under', level: 'warn', text: '반죽·분할 로스율이 음수라 0%로 보정했습니다' });
    if (num(raw.mixLossPct) > 99) w.push({ key: 'mixloss-clamp', level: 'warn', text: '반죽·분할 로스율이 99%를 넘어 99%로 보정했습니다' });
    if (num(raw.bakeLossPct) < 0) w.push({ key: 'bakeloss-under', level: 'warn', text: '굽기 감량률이 음수라 0%로 보정했습니다' });
    if (num(raw.bakeLossPct) > 95) w.push({ key: 'bakeloss-clamp', level: 'warn', text: '굽기 감량률이 95%를 넘어 95%로 보정했습니다' });
    if (num(raw.defectPct) < 0) w.push({ key: 'defect-under', level: 'warn', text: '불량·폐기율이 음수라 0%로 보정했습니다' });
    if (num(raw.defectPct) > 100) w.push({ key: 'defect-clamp', level: 'warn', text: '불량·폐기율이 100%를 넘어 100%로 보정했습니다' });
    if (num(raw.targetMarginPct) < 0) w.push({ key: 'margin-under', level: 'warn', text: '목표 마진율이 음수라 0%로 보정했습니다' });
    if (num(raw.targetMarginPct) >= 100) w.push({ key: 'margin-clamp', level: 'warn', text: '목표 마진율이 100% 이상이라 ' + MAX_TARGET_MARGIN + '%로 보정했습니다' });
    if (num(raw.targetFoodCostPct) < 0) w.push({ key: 'foodcost-under', level: 'warn', text: '목표 재료 원가율이 음수라 0%로 보정했습니다' });
    if (num(raw.targetFoodCostPct) > 100) w.push({ key: 'foodcost-clamp', level: 'warn', text: '목표 재료 원가율이 100%를 넘어 100%로 보정했습니다' });
    if (num(raw.targetDefectPct) < 0) w.push({ key: 'targetdefect-under', level: 'warn', text: '목표 폐기율이 음수라 0%로 보정했습니다' });
    if (num(raw.targetDefectPct) > 100) w.push({ key: 'targetdefect-clamp', level: 'warn', text: '목표 폐기율이 100%를 넘어 100%로 보정했습니다' });
    if (num(raw.storeCardFeePct) > 100) w.push({ key: 'cardfee-clamp', level: 'warn', text: '카드 수수료율이 100%를 넘어 100%로 보정했습니다' });
    if (num(raw.deliveryCommissionPct) > 100) w.push({ key: 'comm-clamp', level: 'warn', text: '배달앱 중개이용료가 100%를 넘어 100%로 보정했습니다' });
    if (num(raw.deliveryPaymentFeePct) > 100) w.push({ key: 'payfee-clamp', level: 'warn', text: '배달앱 결제수수료가 100%를 넘어 100%로 보정했습니다' });
    if (inp.deliveryBurdenPerOrder > 0 && inp.avgPiecesPerOrder <= 0) {
      w.push({ key: 'avg-zero', level: 'warn', text: '주문당 평균 개수가 0이라 배달비 부담을 0원으로 계산했습니다' });
    }
    var priceNames = {
      storePrice: '매장 판매가', deliveryPrice: '배달앱 판매가', wholesalePrice: '카페 납품가',
      wholesaleDeliveryPerPiece: '납품 운송비', packagingPerPiece: '포장비',
      laborCostBatch: '배치 인건비·전력비', deliveryBurdenPerOrder: '배달비 부담'
    };
    Object.keys(priceNames).forEach(function (k) {
      if (num(raw[k]) < 0) w.push({ key: k + '-negative', level: 'warn', text: priceNames[k] + '가 음수라 0원으로 보정했습니다' });
    });
    return w;
  }

  /* ── 핵심 계산 ── */
  function compute(input) {
    var raw = input || {};
    var inp = normalize(raw);
    var warnings = collectWarnings(raw, inp);
    var targetMarginRate = inp.targetMarginPct / 100;
    var targetFoodCostRate = inp.targetFoodCostPct / 100;
    var targetDefectRate = inp.targetDefectPct / 100;

    /* 1차: 배합비 합계 */
    var flourSumPct = 0, waterSumPct = 0, otherSumPct = 0, totalBakersPct = 0;
    var hasFlourRow = false;
    inp.ingredients.forEach(function (r) {
      totalBakersPct += r.bakersPct;
      if (r.kind === 'flour') { flourSumPct += r.bakersPct; hasFlourRow = true; }
      else if (r.kind === 'water') waterSumPct += r.bakersPct;
      else otherSumPct += r.bakersPct;
    });
    var flourValid = hasFlourRow && flourSumPct > 0;
    var bakersValid = totalBakersPct > 0;
    var mixKeep = 1 - inp.mixLossPct / 100;
    var bakeKeep = 1 - inp.bakeLossPct / 100;

    /* 2차: 스케일 — 밀가루 입력량과 반죽량 */
    var flourInputG = 0;
    if (inp.scaleMode === 'flour') {
      flourInputG = inp.targetFlourG;
    } else if (mixKeep > 0 && bakersValid) {
      flourInputG = (inp.targetPieces * inp.doughPerPieceG / mixKeep) / (totalBakersPct / 100);
    }
    var totalDoughG = flourInputG * totalBakersPct / 100;
    var usableDoughG = totalDoughG * mixKeep;
    var totalFlourG = flourInputG * flourSumPct / 100;
    var hydrationPct = flourSumPct > 0 ? waterSumPct / flourSumPct * 100 : 0;

    /* 3차: 분할·폐기·굽기 감량 */
    var pieces = (inp.doughPerPieceG > 0 && usableDoughG > 0) ? Math.floor(usableDoughG / inp.doughPerPieceG + 1e-7) : 0;
    var sellablePieces = Math.max(0, Math.min(pieces, Math.floor(pieces * (1 - inp.defectPct / 100) + 1e-9)));
    var wastePieces = pieces - sellablePieces;
    var bakedPieceWeightG = inp.doughPerPieceG * bakeKeep;
    var totalBakedWeightG = pieces * bakedPieceWeightG;
    var sellableWeightG = sellablePieces * bakedPieceWeightG;
    var wasteWeightG = wastePieces * bakedPieceWeightG;
    var actualWasteRate = pieces > 0 ? wastePieces / pieces : 0;
    var bakeLossWeightG = usableDoughG - totalBakedWeightG;

    /* 4차: 재료별 중량·금액 */
    var ingredientCost = 0;
    var ingredients = inp.ingredients.map(function (r, i) {
      var grams = flourInputG * r.bakersPct / 100;
      var cost = round(grams * r.pricePerKg / 1000);
      ingredientCost += cost;
      return {
        index: i, name: r.name, kind: r.kind, kindLabel: ING_KIND_MAP[r.kind],
        bakersPct: r.bakersPct, grams: grams, pricePerKg: r.pricePerKg, cost: cost,
        costShare: 0
      };
    });
    ingredients.forEach(function (r) {
      r.costShare = ingredientCost > 0 ? r.cost / ingredientCost : 0;
    });
    var totalGrams = 0;
    ingredients.forEach(function (r) { totalGrams += r.grams; });

    /* 5차: 배치 원가·개당 원가 */
    var packagingCostTotal = round(inp.packagingPerPiece * sellablePieces);
    var laborCostBatch = round(inp.laborCostBatch);
    var totalCostBatch = ingredientCost + packagingCostTotal + laborCostBatch;
    var materialCostPerPiece = sellablePieces > 0 ? ingredientCost / sellablePieces : 0;
    var packagingPerPiece = sellablePieces > 0 ? packagingCostTotal / sellablePieces : inp.packagingPerPiece;
    var laborPerPiece = sellablePieces > 0 ? laborCostBatch / sellablePieces : 0;
    var baseCostPerPiece = sellablePieces > 0 ? totalCostBatch / sellablePieces : 0;
    var wasteCost = pieces > 0 ? round(ingredientCost * wastePieces / pieces) : 0;
    var mixLossCost = round(ingredientCost * inp.mixLossPct / 100);

    /* 6차: 채널별 마진 */
    function makeChannel(id, price, fee, feeParts) {
      var net = price - baseCostPerPiece - fee;
      var margin = price > 0 ? net / price : (totalCostBatch > 0 ? -1 : 0);
      var costRate = price > 0 ? baseCostPerPiece / price : 0;
      var foodRate = price > 0 ? materialCostPerPiece / price : 0;
      var unitContribution = price - fee;
      var beRaw = unitContribution > 0 ? totalCostBatch / unitContribution : null;
      var bePieces = beRaw != null ? Math.ceil(beRaw - 1e-9) : null;
      var beShare = (bePieces != null && sellablePieces > 0) ? bePieces / sellablePieces : null;
      var feasible = bePieces != null && bePieces <= sellablePieces;
      var status = net < 0 ? 'bad' : (margin + EPS < targetMarginRate ? 'warn' : 'ok');
      return {
        id: id, label: channelLabel(id), short: CHANNEL_MAP[id].short,
        price: price, feePerPiece: fee, feeParts: feeParts,
        feeRate: price > 0 ? fee / price : 0,
        baseCostPerPiece: baseCostPerPiece,
        totalCostPerPiece: baseCostPerPiece + fee,
        netProfitPerPiece: net, netMarginRate: margin,
        costRate: costRate, foodCostRate: foodRate,
        unitContribution: unitContribution,
        batchRevenue: round(price * sellablePieces),
        batchFees: round(fee * sellablePieces),
        batchProfit: round(net * sellablePieces),
        batchCost: totalCostBatch,
        breakEvenRaw: beRaw, breakEvenPieces: bePieces, breakEvenShare: beShare,
        feasible: feasible, status: status
      };
    }

    var storeFee = inp.storePrice * inp.storeCardFeePct / 100;
    var chStore = makeChannel('store', inp.storePrice, storeFee, {
      card: storeFee
    });

    var commFee = inp.deliveryPrice * inp.deliveryCommissionPct / 100;
    var payFee = inp.deliveryPrice * inp.deliveryPaymentFeePct / 100;
    var deliveryPerPiece = inp.avgPiecesPerOrder > 0 ? inp.deliveryBurdenPerOrder / inp.avgPiecesPerOrder : 0;
    var deliveryFee = commFee + payFee + deliveryPerPiece;
    var chDelivery = makeChannel('delivery', inp.deliveryPrice, deliveryFee, {
      commission: commFee, payment: payFee, delivery: deliveryPerPiece
    });

    var chWholesale = makeChannel('wholesale', inp.wholesalePrice, inp.wholesaleDeliveryPerPiece, {
      delivery: inp.wholesaleDeliveryPerPiece
    });

    var channels = [chStore, chDelivery, chWholesale];
    var active = chStore;
    for (var ci = 0; ci < channels.length; ci++) if (channels[ci].id === inp.activeChannel) active = channels[ci];

    /* 7차: 플래그 */
    var scaleValid = inp.scaleMode === 'flour'
      ? inp.targetFlourG > 0
      : (inp.targetPieces > 0 && inp.doughPerPieceG > 0);
    var flags = {
      hasIngredients: ingredients.length > 0,
      hasFlourRow: hasFlourRow,
      flourValid: flourValid,
      bakersValid: bakersValid,
      flourSumOk: Math.abs(flourSumPct - 100) <= FLOUR_TOL + 1e-9,
      flourSumOver: flourSumPct > 100 + FLOUR_TOL + 1e-9,
      flourSumUnder: flourSumPct < 100 - FLOUR_TOL - 1e-9,
      scaleValid: scaleValid,
      doughPerPieceValid: inp.doughPerPieceG > 0,
      piecesValid: pieces > 0,
      sellableValid: sellablePieces > 0,
      priceValid: active.price > 0,
      costValid: totalCostBatch > 0,
      deficit: active.netProfitPerPiece < 0,
      marginBelow: active.price > 0 && active.netMarginRate + EPS < targetMarginRate,
      foodCostOver: active.price > 0 && active.foodCostRate > targetFoodCostRate + EPS,
      defectOver: actualWasteRate > targetDefectRate + EPS || inp.defectPct > inp.targetDefectPct + EPS,
      feasible: active.feasible,
      zeroCostCount: ingredients.filter(function (r) { return r.kind !== 'water' && r.grams > 0 && r.pricePerKg <= 0; }).length,
      waterEmpty: waterSumPct <= 0
    };

    /* 8차: 상위 재료 */
    var costSorted = ingredients.filter(function (r) { return r.cost > 0; })
      .slice().sort(function (a, b) { return b.cost - a.cost; });
    var topIng = costSorted[0] || null;
    var secondIng = costSorted[1] || null;

    /* 9차: 채널 최고 */
    var bestChannel = channels[0];
    for (var bi = 1; bi < channels.length; bi++) {
      if (channels[bi].netProfitPerPiece > bestChannel.netProfitPerPiece) bestChannel = channels[bi];
    }

    var metrics = {
      recipeName: inp.recipeName,
      scaleMode: inp.scaleMode,
      scaleModeLabel: SCALE_MODE_MAP[inp.scaleMode].label,
      targetFlourG: inp.targetFlourG, targetPieces: inp.targetPieces, doughPerPieceG: inp.doughPerPieceG,
      flourInputG: flourInputG, totalFlourG: totalFlourG,
      flourSumPct: flourSumPct, waterSumPct: waterSumPct, otherSumPct: otherSumPct,
      totalBakersPct: totalBakersPct, hydrationPct: hydrationPct,
      hydrationPctOfBakers: totalBakersPct > 0 ? waterSumPct / totalBakersPct * 100 : 0,
      mixLossPct: inp.mixLossPct, bakeLossPct: inp.bakeLossPct, defectPct: inp.defectPct,
      actualWasteRate: actualWasteRate,
      totalDoughG: totalDoughG, usableDoughG: usableDoughG,
      pieces: pieces, sellablePieces: sellablePieces, wastePieces: wastePieces,
      bakedPieceWeightG: bakedPieceWeightG,
      totalBakedWeightG: totalBakedWeightG, sellableWeightG: sellableWeightG, wasteWeightG: wasteWeightG,
      bakeLossWeightG: bakeLossWeightG,
      ingredientCost: ingredientCost, totalGrams: totalGrams,
      packagingPerPiece: packagingPerPiece, packagingCostTotal: packagingCostTotal,
      laborCostBatch: laborCostBatch, laborPerPiece: laborPerPiece,
      materialCostPerPiece: materialCostPerPiece, baseCostPerPiece: baseCostPerPiece,
      totalCostBatch: totalCostBatch,
      wasteCost: wasteCost, mixLossCost: mixLossCost,
      targetMarginPct: inp.targetMarginPct, targetMarginRate: targetMarginRate,
      targetFoodCostPct: inp.targetFoodCostPct, targetFoodCostRate: targetFoodCostRate,
      targetDefectPct: inp.targetDefectPct, targetDefectRate: targetDefectRate,
      ingredientsCount: ingredients.length,
      topIng: topIng, secondIng: secondIng,
      bestChannel: bestChannel,
      channels: channels,
      activeChannel: active.id, activeChannelLabel: active.label,
      /* 활성 채널 값 별칭 */
      price: active.price, feePerPiece: active.feePerPiece, feeParts: active.feeParts,
      netProfitPerPiece: active.netProfitPerPiece, netMarginRate: active.netMarginRate,
      costRate: active.costRate, foodCostRate: active.foodCostRate,
      batchRevenue: active.batchRevenue, batchFees: active.batchFees, batchProfit: active.batchProfit,
      breakEvenPieces: active.breakEvenPieces, breakEvenRaw: active.breakEvenRaw,
      breakEvenShare: active.breakEvenShare, feasible: active.feasible,
      storePrice: inp.storePrice, storeCardFeePct: inp.storeCardFeePct,
      deliveryPrice: inp.deliveryPrice, deliveryCommissionPct: inp.deliveryCommissionPct,
      deliveryPaymentFeePct: inp.deliveryPaymentFeePct,
      deliveryBurdenPerOrder: inp.deliveryBurdenPerOrder, avgPiecesPerOrder: inp.avgPiecesPerOrder,
      deliveryPerPiece: deliveryPerPiece,
      wholesalePrice: inp.wholesalePrice, wholesaleDeliveryPerPiece: inp.wholesaleDeliveryPerPiece
    };

    var res = {
      version: VERSION, input: inp, warnings: warnings,
      ingredients: ingredients, channels: channels, active: active,
      metrics: metrics, flags: flags
    };
    res.verdict = buildVerdict(res);
    res.findings = buildFindings(res);
    return res;
  }

  /* ── 판정 ── */
  function buildVerdict(res) {
    var m = res.metrics, f = res.flags;
    var reasons = [];
    var chLabel = m.activeChannelLabel;

    if (!f.hasIngredients || !f.flourValid) {
      return {
        level: 'none', label: '입력 대기',
        title: !f.hasIngredients ? '재료를 추가하세요' : '밀가루(기준) 행을 추가하세요',
        sub: !f.hasIngredients
          ? '베이커스 퍼센트는 밀가루를 100%로 두고 다른 재료를 비교합니다'
          : '구분을 "밀가루"로 둔 재료 행이 없으면 베이커스 퍼센트 기준을 잡을 수 없습니다',
        reasons: reasons
      };
    }
    if (!f.scaleValid) {
      return {
        level: 'none', label: '입력 대기',
        title: m.scaleMode === 'flour' ? '밀가루 중량을 입력하세요' : (m.targetPieces <= 0 ? '목표 개수를 입력하세요' : '개당 반죽 중량을 입력하세요'),
        sub: m.scaleMode === 'flour'
          ? '밀가루 중량(g)이 0이면 재료·반죽·개수를 계산할 수 없습니다'
          : '목표 개수와 개당 반죽 중량(g)을 넣으면 필요한 밀가루와 재료를 역산합니다',
        reasons: reasons
      };
    }
    if (!f.piecesValid) {
      return {
        level: 'none', label: '입력 대기',
        title: '분할 개수가 0개입니다',
        sub: '밀가루 중량·개당 반죽 중량(g)·반죽·분할 로스율을 확인하세요',
        reasons: reasons
      };
    }
    if (!f.sellableValid) {
      return {
        level: 'none', label: '입력 대기',
        title: '판매 가능한 빵이 0개입니다',
        sub: '불량·미판매 폐기율 ' + pct(m.defectPct) + '로 판매 가능 개수가 0개가 되었습니다',
        reasons: reasons
      };
    }
    if (!f.priceValid) {
      return {
        level: 'none', label: '입력 대기',
        title: '「' + chLabel + '」 판매가를 입력하세요',
        sub: '선택한 채널의 판매가(원/개)가 0원이면 마진을 계산할 수 없습니다',
        reasons: reasons
      };
    }

    var netR = round(m.netProfitPerPiece);
    if (f.deficit) {
      reasons.push({
        key: 'deficit', level: 'bad',
        text: '개당 순마진 ' + signed(m.netProfitPerPiece) + '원 — 판매가 ' + fmt(m.price) + '원 < 개당 원가 ' + fmt(m.baseCostPerPiece) + '원 + 수수료 ' + fmt(m.feePerPiece) + '원'
      });
    }
    if (f.marginBelow && !f.deficit) {
      reasons.push({
        key: 'margin-below', level: 'warn',
        text: '마진율 ' + pct(m.netMarginRate) + ' — 목표 ' + pct(m.targetMarginRate) + '보다 ' + fmtDec((m.targetMarginRate - m.netMarginRate) * 100, 1) + '%p 낮음'
      });
    }
    if (f.foodCostOver) {
      reasons.push({
        key: 'foodcost-over', level: 'warn',
        text: '재료 원가율 ' + pct(m.foodCostRate) + ' — 목표 ' + pct(m.targetFoodCostRate) + ' 초과 (' + fmtDec((m.foodCostRate - m.targetFoodCostRate) * 100, 1) + '%p)'
      });
    }
    if (f.defectOver) {
      reasons.push({
        key: 'defect-over', level: 'warn',
        text: '불량·폐기율 ' + pct(m.actualWasteRate) + ' — 목표 ' + pct(m.targetDefectRate) + ' 초과 (' + fmtDec((m.actualWasteRate - m.targetDefectRate) * 100, 1) + '%p)'
      });
    }
    if (f.flourSumOver) {
      reasons.push({ key: 'flour-over', level: 'warn', text: '밀가루 배합비 합계 ' + fmtDec(m.flourSumPct, 1) + '% — 100%보다 ' + fmtDec(m.flourSumPct - 100, 1) + '%p 과대' });
    }
    if (f.flourSumUnder) {
      reasons.push({ key: 'flour-under', level: 'warn', text: '밀가루 배합비 합계 ' + fmtDec(m.flourSumPct, 1) + '% — 100%보다 ' + fmtDec(100 - m.flourSumPct, 1) + '%p 부족' });
    }

    var level, label, title, sub;
    if (f.deficit) {
      level = 'bad'; label = '적자 위험';
      title = '개당 순마진 ' + signed(m.netProfitPerPiece) + '원 · 마진율 ' + pct(m.netMarginRate);
      sub = '판매가 ' + fmt(m.price) + '원 < 개당 원가 ' + fmt(m.baseCostPerPiece) + '원 + 수수료 ' + fmt(m.feePerPiece) + '원' +
        (m.wastePieces > 0 ? ' · 폐기 ' + m.wastePieces + '개(' + pct(m.actualWasteRate) + ')' : '') +
        ' · 판매 가능 ' + m.sellablePieces + '개';
    } else if (f.marginBelow || f.foodCostOver || f.defectOver || f.flourSumOver || f.flourSumUnder) {
      level = 'warn'; label = '주의';
      if (f.marginBelow) title = '마진율 ' + pct(m.netMarginRate) + ' · 목표 ' + pct(m.targetMarginRate) + ' 미달';
      else if (f.foodCostOver) title = '재료 원가율 ' + pct(m.foodCostRate) + ' · 목표 ' + pct(m.targetFoodCostRate) + ' 초과';
      else if (f.defectOver) title = '불량·폐기율 ' + pct(m.actualWasteRate) + ' · 목표 ' + pct(m.targetDefectRate) + ' 초과';
      else title = '밀가루 배합비 합계 ' + fmtDec(m.flourSumPct, 1) + '% · 100% 기준과 다름';
      sub = '개당 순마진 ' + signed(m.netProfitPerPiece) + '원 · 원가율 ' + pct(m.costRate) + ' · 배치 순이익 ' + signed(m.batchProfit) + '원 · ' + chLabel;
      if (f.marginBelow) {
        var need = m.price > 0 && m.netMarginRate < 1 ? (m.baseCostPerPiece + m.feePerPiece) / (1 - m.targetMarginRate) : 0;
        sub += ' · 목표 마진 도달 판매가 ' + fmt(need) + '원';
      }
    } else {
      level = 'ok'; label = '적정';
      title = '마진율 ' + pct(m.netMarginRate) + ' · 목표 ' + pct(m.targetMarginRate) + ' 이상 달성';
      sub = '개당 순마진 ' + signed(m.netProfitPerPiece) + '원 · 원가율 ' + pct(m.costRate) + ' · 배치 순이익 ' + signed(m.batchProfit) + '원 · ' + chLabel;
      reasons.push({ key: 'margin-ok', level: 'ok', text: '마진율 ' + pct(m.netMarginRate) + ' — 목표 ' + pct(m.targetMarginRate) + ' 이상 달성 (+' + fmtDec((m.netMarginRate - m.targetMarginRate) * 100, 1) + '%p)' });
      reasons.push({ key: 'food-ok', level: 'ok', text: '재료 원가율 ' + pct(m.foodCostRate) + ' — 목표 ' + pct(m.targetFoodCostRate) + ' 이내' });
      reasons.push({ key: 'defect-ok', level: 'ok', text: '불량·폐기율 ' + pct(m.actualWasteRate) + ' — 목표 ' + pct(m.targetDefectRate) + ' 이내' });
      reasons.push({ key: 'flour-ok', level: 'ok', text: '밀가루 배합비 합계 ' + fmtDec(m.flourSumPct, 1) + '% — 정상' });
    }
    return { level: level, label: label, title: title, sub: sub, reasons: reasons };
  }

  /* ── 진단 결과 ── */
  function buildFindings(res) {
    var list = [];
    var m = res.metrics, f = res.flags, inp = res.input, v = res.verdict;
    res.warnings.forEach(function (w) {
      list.push({ level: 'warn', text: w.text, detail: '입력값 보정', amountText: '' });
    });

    if (v.level === 'none') {
      list.push({
        level: 'warn',
        text: v.title,
        detail: v.sub,
        amountText: ''
      });
      return list;
    }

    /* 1. 마진율 */
    if (f.deficit) {
      list.push({
        level: 'bad',
        text: '개당 순마진 ' + signed(m.netProfitPerPiece) + '원 · 마진율 ' + pct(m.netMarginRate) + ' — ' + m.activeChannelLabel + ' 적자',
        detail: '판매가 ' + fmt(m.price) + '원 − 개당 원가 ' + fmt(m.baseCostPerPiece) + '원 − 수수료 ' + fmt(m.feePerPiece) + '원 · 목표 ' + pct(m.targetMarginRate) + ' 대비 ' + fmtDec((m.targetMarginRate - m.netMarginRate) * 100, 1) + '%p 낮음 · 배치 ' + signed(m.batchProfit) + '원',
        amountText: signed(m.netProfitPerPiece) + '원'
      });
    } else if (f.marginBelow) {
      list.push({
        level: 'warn',
        text: '마진율 ' + pct(m.netMarginRate) + ' — 목표 ' + pct(m.targetMarginRate) + '보다 ' + fmtDec((m.targetMarginRate - m.netMarginRate) * 100, 1) + '%p 낮음 (' + m.activeChannelLabel + ')',
        detail: '개당 순마진 ' + signed(m.netProfitPerPiece) + '원 · 원가율 ' + pct(m.costRate) + ' · 수수료 ' + fmt(m.feePerPiece) + '원(' + pct(m.price > 0 ? m.feePerPiece / m.price : 0) + ') · 배치 순이익 ' + signed(m.batchProfit) + '원',
        amountText: signed(m.netProfitPerPiece) + '원'
      });
    } else {
      list.push({
        level: 'ok',
        text: '마진율 ' + pct(m.netMarginRate) + ' — 목표 ' + pct(m.targetMarginRate) + ' 이상 달성 (+' + fmtDec((m.netMarginRate - m.targetMarginRate) * 100, 1) + '%p)',
        detail: '개당 순마진 ' + signed(m.netProfitPerPiece) + '원 · 원가율 ' + pct(m.costRate) + ' · 배치 순이익 ' + signed(m.batchProfit) + '원 · ' + m.activeChannelLabel,
        amountText: signed(m.netProfitPerPiece) + '원'
      });
    }

    /* 2. 재료 원가율 */
    if (f.foodCostOver) {
      list.push({
        level: 'warn',
        text: '재료 원가율 ' + pct(m.foodCostRate) + ' — 목표 ' + pct(m.targetFoodCostRate) + ' 초과 (' + fmtDec((m.foodCostRate - m.targetFoodCostRate) * 100, 1) + '%p)',
        detail: '개당 재료비 ' + fmt(m.materialCostPerPiece) + '원 ÷ 판매가 ' + fmt(m.price) + '원 · 재료비를 10% 낮추면 개당 ' + fmt(m.materialCostPerPiece * 0.1) + '원 절감',
        amountText: '+' + fmtDec((m.foodCostRate - m.targetFoodCostRate) * 100, 1) + '%p'
      });
    } else {
      list.push({
        level: 'ok',
        text: '재료 원가율 ' + pct(m.foodCostRate) + ' — 목표 ' + pct(m.targetFoodCostRate) + ' 이내',
        detail: '개당 재료비 ' + fmt(m.materialCostPerPiece) + '원 ÷ 판매가 ' + fmt(m.price) + '원',
        amountText: fmt(m.materialCostPerPiece) + '원'
      });
    }

    /* 3. 배합비·수분율 */
    list.push({
      level: 'ok',
      text: '수분율 ' + fmtDec(m.hydrationPct, 1) + '% · 전체 베이커스 ' + fmtDec(m.totalBakersPct, 1) + '% — 밀가루 ' + fmtDec(m.totalFlourG, 1) + 'g 기준',
      detail: '재료 ' + m.ingredientsCount + '종 · 총 반죽 ' + fmtDec(m.totalDoughG, 1) + 'g · 수분 재료 ' + fmtDec(m.waterSumPct, 1) + '%' + (f.waterEmpty ? ' (수분 재료 행 없음)' : '') + ' · 밀가루 배합비 합계 ' + fmtDec(m.flourSumPct, 1) + '%',
      amountText: fmtDec(m.hydrationPct, 1) + '%'
    });

    /* 4. 배합비 기준 경고 */
    if (f.flourSumOver) {
      list.push({
        level: 'warn',
        text: '밀가루 배합비 합계 ' + fmtDec(m.flourSumPct, 1) + '% — 100%보다 ' + fmtDec(m.flourSumPct - 100, 1) + '%p 과대',
        detail: '밀가루 행의 베이커스 % 합계가 100%가 되어야 밀가루 중량이 입력값과 일치합니다',
        amountText: '+' + fmtDec(m.flourSumPct - 100, 1) + '%p'
      });
    } else if (f.flourSumUnder) {
      list.push({
        level: 'warn',
        text: '밀가루 배합비 합계 ' + fmtDec(m.flourSumPct, 1) + '% — 100%보다 ' + fmtDec(100 - m.flourSumPct, 1) + '%p 부족',
        detail: '밀가루 행의 베이커스 % 합계가 100%가 되어야 밀가루 중량이 입력값과 일치합니다',
        amountText: '-' + fmtDec(100 - m.flourSumPct, 1) + '%p'
      });
    }

    /* 5. 스케일·수율 */
    list.push({
      level: 'ok',
      text: '반죽 ' + fmtDec(m.totalDoughG, 1) + 'g → 로스 ' + fmtDec(inp.mixLossPct, 1) + '% 후 ' + fmtDec(m.usableDoughG, 1) + 'g → ' + fmtDec(m.doughPerPieceG, 1) + 'g × ' + m.pieces + '개',
      detail: '굽기 감량 ' + fmtDec(inp.bakeLossPct, 1) + '% → 완성 ' + fmtDec(m.bakedPieceWeightG, 1) + 'g/개 · 판매 가능 ' + m.sellablePieces + '개(' + fmtDec(m.sellableWeightG / 1000, 2) + 'kg) · 폐기 ' + m.wastePieces + '개(' + fmtDec(m.wasteWeightG / 1000, 2) + 'kg)',
      amountText: m.sellablePieces + '개'
    });

    /* 6. 불량·폐기 */
    if (f.defectOver) {
      list.push({
        level: 'warn',
        text: '불량·폐기율 ' + pct(m.actualWasteRate) + ' — 목표 ' + pct(m.targetDefectRate) + ' 초과 (' + fmtDec((m.actualWasteRate - m.targetDefectRate) * 100, 1) + '%p)',
        detail: '폐기 ' + m.wastePieces + '개 · 손실 재료비 ' + fmt(m.wasteCost) + '원 · 폐기율을 목표 ' + pct(m.targetDefectRate) + '까지 낮추면 약 ' + fmt(Math.max(0, m.wasteCost * (1 - m.targetDefectRate / (m.actualWasteRate || 1)))) + '원 절감',
        amountText: '-' + fmt(m.wasteCost) + '원'
      });
    } else if (m.wastePieces > 0) {
      list.push({
        level: 'ok',
        text: '불량·폐기율 ' + pct(m.actualWasteRate) + ' — 목표 ' + pct(m.targetDefectRate) + ' 이내',
        detail: '폐기 ' + m.wastePieces + '개 · 손실 재료비 ' + fmt(m.wasteCost) + '원',
        amountText: fmt(m.wasteCost) + '원'
      });
    } else {
      list.push({
        level: 'ok',
        text: '불량·폐기 0개 — 목표 ' + pct(m.targetDefectRate) + ' 이내',
        detail: '분할 ' + m.pieces + '개 모두 판매 가능',
        amountText: '0원'
      });
    }

    /* 7. 배치 원가 */
    list.push({
      level: 'info',
      text: '배치 원가 ' + fmt(m.totalCostBatch) + '원 — 재료 ' + fmt(m.ingredientCost) + ' + 포장 ' + fmt(m.packagingCostTotal) + ' + 인건비·전력 ' + fmt(m.laborCostBatch),
      detail: '판매 가능 ' + m.sellablePieces + '개 기준 · 개당 원가 ' + fmt(m.baseCostPerPiece) + '원(재료 ' + fmt(m.materialCostPerPiece) + ' + 포장 ' + fmt(m.packagingPerPiece) + ' + 인건 ' + fmt(m.laborPerPiece) + ') · 반죽 로스 손실 재료비 ' + fmt(m.mixLossCost) + '원',
      amountText: fmt(m.totalCostBatch) + '원'
    });

    /* 8. 활성 채널 수수료 */
    if (m.activeChannel === 'delivery') {
      list.push({
        level: 'info',
        text: '배달앱 수수료 ' + fmt(m.feePerPiece) + '원/개 — 판매가의 ' + pct(m.price > 0 ? m.feePerPiece / m.price : 0),
        detail: '중개이용료 ' + fmt(m.feeParts.commission) + '원 + 결제수수료 ' + fmt(m.feeParts.payment) + '원 + 배달비 부담 ' + fmt(m.feeParts.delivery) + '원(' + fmt(inp.deliveryBurdenPerOrder) + '원 ÷ ' + fmtDec(inp.avgPiecesPerOrder, 1) + '개)',
        amountText: '-' + fmt(m.feePerPiece) + '원'
      });
    } else if (m.activeChannel === 'wholesale') {
      list.push({
        level: 'info',
        text: '카페 도매납품 수수료 ' + fmt(m.feePerPiece) + '원/개 — 판매가의 ' + pct(m.price > 0 ? m.feePerPiece / m.price : 0),
        detail: '납품 운송비 ' + fmt(m.feePerPiece) + '원/개 · 납품가 ' + fmt(m.price) + '원은 매장 판매가 ' + fmt(m.storePrice) + '원의 ' + pct(m.storePrice > 0 ? m.price / m.storePrice : 0),
        amountText: '-' + fmt(m.feePerPiece) + '원'
      });
    } else {
      list.push({
        level: 'info',
        text: '매장 직판 카드 수수료 ' + fmt(m.feePerPiece) + '원/개 — 판매가의 ' + pct(m.price > 0 ? m.feePerPiece / m.price : 0),
        detail: '카드 수수료율 ' + fmtDec(inp.storeCardFeePct, 1) + '% · 판매가 ' + fmt(m.price) + '원 × ' + fmtDec(inp.storeCardFeePct, 1) + '%',
        amountText: '-' + fmt(m.feePerPiece) + '원'
      });
    }

    /* 9. 채널 비교 */
    var chTxt = res.channels.map(function (c) {
      return c.label + ' ' + signed(c.netProfitPerPiece) + '원(' + pct(c.netMarginRate) + ')';
    }).join(' · ');
    list.push({
      level: 'info',
      text: '최고 채널 ' + m.bestChannel.label + ' — 개당 ' + signed(m.bestChannel.netProfitPerPiece) + '원 · 배치 ' + signed(m.bestChannel.batchProfit) + '원',
      detail: chTxt + ' · 배달앱−매장 차이 ' + signed(res.channels[1].netProfitPerPiece - res.channels[0].netProfitPerPiece) + '원/개',
      amountText: signed(m.bestChannel.netProfitPerPiece) + '원'
    });

    /* 10. 손익분기 판매수량 */
    if (m.breakEvenPieces == null) {
      list.push({
        level: 'warn',
        text: '손익분기 판매 불가 — 판매가 ' + fmt(m.price) + '원이 수수료 ' + fmt(m.feePerPiece) + '원 이하',
        detail: '한 개를 팔 때마다 수수료가 판매가를 넘어 판매할수록 손실이 커집니다',
        amountText: '—'
      });
    } else if (!m.feasible) {
      list.push({
        level: 'warn',
        text: '손익분기 ' + m.breakEvenPieces + '개 — 판매 가능 ' + m.sellablePieces + '개로는 ' + (m.breakEvenPieces - m.sellablePieces) + '개 부족',
        detail: '배치 원가 ' + fmt(m.totalCostBatch) + '원 ÷ (판매가 ' + fmt(m.price) + '원 − 수수료 ' + fmt(m.feePerPiece) + '원) = ' + fmtDec(m.breakEvenRaw, 1) + '개 · 이 채널로는 배치 원가를 회수할 수 없습니다',
        amountText: m.breakEvenPieces + '개'
      });
    } else {
      list.push({
        level: 'info',
        text: '손익분기 판매 ' + m.breakEvenPieces + '개 — 판매 가능 ' + m.sellablePieces + '개 중 ' + pct(m.breakEvenShare) + '만 팔면 본전',
        detail: '배치 원가 ' + fmt(m.totalCostBatch) + '원 ÷ (판매가 ' + fmt(m.price) + '원 − 수수료 ' + fmt(m.feePerPiece) + '원) = ' + fmtDec(m.breakEvenRaw, 1) + '개 · 나머지 ' + (m.sellablePieces - m.breakEvenPieces) + '개가 순이익',
        amountText: m.breakEvenPieces + '개'
      });
    }

    /* 11. 재료비 1위 */
    if (m.topIng) {
      list.push({
        level: 'info',
        text: '재료비 1위 ' + m.topIng.name + ' — ' + fmt(m.topIng.cost) + '원 (' + pct(m.topIng.costShare) + ')',
        detail: (m.secondIng ? '2위 ' + m.secondIng.name + ' ' + fmt(m.secondIng.cost) + '원 (' + pct(m.secondIng.costShare) + ') · 상위 2종 합 ' + pct(m.topIng.costShare + m.secondIng.costShare) : '재료비가 잡히는 재료 1종') + ' · 재료비 합계 ' + fmt(m.ingredientCost) + '원',
        amountText: fmt(m.topIng.cost) + '원'
      });
    }

    return list;
  }

  /* ── 요약 텍스트 ── */
  function summaryText(res) {
    var m = res.metrics, v = res.verdict, inp = res.input;
    var name = m.recipeName || '이름 없는 레시피';
    var lines = [];
    lines.push('[베이커리 베이커스 퍼센트·실원가 요약 — BakeryCost Calc]');
    lines.push('레시피: ' + name + ' · 스케일: ' + m.scaleModeLabel + ' · 수분율 ' + fmtDec(m.hydrationPct, 1) + '% · 전체 베이커스 ' + fmtDec(m.totalBakersPct, 1) + '%');
    lines.push('밀가루 ' + fmtDec(m.totalFlourG, 1) + 'g · 총 반죽 ' + fmtDec(m.totalDoughG, 1) + 'g → 반죽 로스 ' + fmtDec(m.mixLossPct, 1) + '% 후 ' + fmtDec(m.usableDoughG, 1) + 'g → ' + fmtDec(m.doughPerPieceG, 1) + 'g × ' + m.pieces + '개');
    lines.push('굽기 감량 ' + fmtDec(m.bakeLossPct, 1) + '% → 완성 ' + fmtDec(m.bakedPieceWeightG, 1) + 'g/개 · 판매 가능 ' + m.sellablePieces + '개(폐기 ' + m.wastePieces + '개, ' + pct(m.actualWasteRate) + ')');
    lines.push('배치 원가: ' + fmt(m.totalCostBatch) + '원 (재료 ' + fmt(m.ingredientCost) + ' + 포장 ' + fmt(m.packagingCostTotal) + ' + 인건비·전력 ' + fmt(m.laborCostBatch) + ') · 개당 원가 ' + fmt(m.baseCostPerPiece) + '원');
    lines.push('선택 채널: ' + m.activeChannelLabel + ' · 판매가 ' + fmt(m.price) + '원 · 수수료 ' + fmt(m.feePerPiece) + '원 · 개당 순마진 ' + signed(m.netProfitPerPiece) + '원 (' + pct(m.netMarginRate) + ') · 원가율 ' + pct(m.costRate) + ' · 배치 순이익 ' + signed(m.batchProfit) + '원');
    lines.push('목표 마진 ' + pct(m.targetMarginRate) + ' · 목표 재료 원가율 ' + pct(m.targetFoodCostRate) + ' · 목표 폐기율 ' + pct(m.targetDefectRate) + ' · 손익분기 판매 ' + (m.breakEvenPieces == null ? '불가' : m.breakEvenPieces + '개' + (m.feasible ? ' (' + pct(m.breakEvenShare) + ')' : ' (판매 가능 ' + m.sellablePieces + '개로 미달)')) + '');
    lines.push('');
    lines.push('[배합비 — 베이커스 퍼센트]');
    res.ingredients.forEach(function (r) {
      lines.push('- ' + r.name + ' [' + r.kindLabel + ']: ' + fmtDec(r.bakersPct, 2) + '% · ' + fmtDec(r.grams, 1) + 'g · ' + fmt(r.pricePerKg) + '원/kg · ' + fmt(r.cost) + '원 (' + pct(r.costShare) + ')');
    });
    lines.push('  합계: 베이커스 ' + fmtDec(m.totalBakersPct, 1) + '% · ' + fmtDec(m.totalGrams, 1) + 'g · 재료비 ' + fmt(m.ingredientCost) + '원');
    lines.push('');
    lines.push('[채널별 마진]');
    res.channels.forEach(function (c) {
      lines.push('- ' + c.label + ': 판매가 ' + fmt(c.price) + '원 · 수수료 ' + fmt(c.feePerPiece) + '원 · 순마진 ' + signed(c.netProfitPerPiece) + '원 (' + pct(c.netMarginRate) + ') · 원가율 ' + pct(c.costRate) + ' · 배치 ' + signed(c.batchProfit) + '원 · 손익분기 ' + (c.breakEvenPieces == null ? '불가' : c.breakEvenPieces + '개' + (c.feasible ? '' : ' (미달)')) + (c.id === m.activeChannel ? ' ★선택' : ''));
    });
    lines.push('');
    lines.push('[판정] ' + v.label + ' — ' + v.title);
    lines.push(v.sub);
    if (v.reasons.length) lines.push('사유: ' + v.reasons.map(function (r) { return r.text; }).join(' / '));
    lines.push('');
    lines.push('※ 참고용 시뮬레이션 — 재료 단가·인건비·수수료율은 시점·거래처·규격에 따라 달라집니다');
    return lines.join('\n');
  }

  /* ── CSV ── */
  function csvText(res) {
    var m = res.metrics, v = res.verdict, inp = res.input;
    var lines = [];
    lines.push(['구분', '항목', '베이커스(%)', '중량(g)', '단가(원/kg)', '금액(원)', '비고'].map(csvCell).join(','));
    lines.push(['레시피', m.recipeName || '이름 없는 레시피', '', '', '', '', '스케일 ' + m.scaleModeLabel + ' · 수분율 ' + fmtDec(m.hydrationPct, 1) + '% · 전체 베이커스 ' + fmtDec(m.totalBakersPct, 1) + '%'].map(csvCell).join(','));
    res.ingredients.forEach(function (r) {
      lines.push(['재료', r.name + ' (' + r.kindLabel + ')', round2(r.bakersPct), round2(r.grams), round(r.pricePerKg), round(r.cost),
        '재료비 비중 ' + pct(r.costShare)].map(csvCell).join(','));
    });
    lines.push(['합계', '재료비', round2(m.totalBakersPct), round2(m.totalGrams), '', m.ingredientCost, '개당 재료비 ' + fmt(m.materialCostPerPiece) + '원'].map(csvCell).join(','));
    lines.push(['포장', '포장비', '', '', '', m.packagingCostTotal, '개당 ' + fmt(m.packagingPerPiece) + '원 × 판매 가능 ' + m.sellablePieces + '개'].map(csvCell).join(','));
    lines.push(['인건비', '인건비·오븐 전력비', '', '', '', m.laborCostBatch, '배치 기준 · 개당 ' + fmt(m.laborPerPiece) + '원'].map(csvCell).join(','));
    lines.push(['원가', '배치 원가 합계', '', '', '', m.totalCostBatch, '재료 + 포장 + 인건비'].map(csvCell).join(','));
    lines.push(['원가', '개당 원가', '', '', '', round(m.baseCostPerPiece), '재료 ' + fmt(m.materialCostPerPiece) + ' + 포장 ' + fmt(m.packagingPerPiece) + ' + 인건 ' + fmt(m.laborPerPiece)].map(csvCell).join(','));
    lines.push(['수율', '스케일', '', round1(m.totalDoughG), '', '', '밀가루 ' + fmtDec(m.totalFlourG, 1) + 'g · 로스 ' + fmtDec(m.mixLossPct, 1) + '% → ' + fmtDec(m.usableDoughG, 1) + 'g · 개당 반죽 ' + fmtDec(m.doughPerPieceG, 1) + 'g'].map(csvCell).join(','));
    lines.push(['수율', '분할·판매 가능', '', '', '', m.sellablePieces, '분할 ' + m.pieces + '개 · 폐기 ' + m.wastePieces + '개(' + pct(m.actualWasteRate) + ') · 굽기 감량 ' + fmtDec(m.bakeLossPct, 1) + '% → 완성 ' + fmtDec(m.bakedPieceWeightG, 1) + 'g/개'].map(csvCell).join(','));
    res.channels.forEach(function (c) {
      lines.push(['채널', c.label + (c.id === m.activeChannel ? ' ★선택' : ''), '', '', '', round(c.netProfitPerPiece),
        '판매가 ' + fmt(c.price) + '원 · 수수료 ' + fmt(c.feePerPiece) + '원 · 마진율 ' + pct(c.netMarginRate) + ' · 원가율 ' + pct(c.costRate) + ' · 배치 순이익 ' + signed(c.batchProfit) + '원 · 손익분기 ' + (c.breakEvenPieces == null ? '불가' : c.breakEvenPieces + '개') + (c.status === 'bad' ? ' · 적자' : (c.status === 'warn' ? ' · 주의' : ' · 적정'))].map(csvCell).join(','));
    });
    lines.push(['판정', '종합', '', '', '', '', v.label + ' — ' + v.title + ' · ' + v.sub].map(csvCell).join(','));
    lines.push(['안내', '참고용', '', '', '', '', '재료 단가·인건비·수수료율은 시점·거래처·규격에 따라 달라지는 참고용 시뮬레이션'].map(csvCell).join(','));
    return lines.join('\n');
  }

  return {
    VERSION: VERSION,
    FLOUR_TOL: FLOUR_TOL, DEFAULT_TARGET_MARGIN: DEFAULT_TARGET_MARGIN,
    DEFAULT_TARGET_FOOD_COST: DEFAULT_TARGET_FOOD_COST, DEFAULT_TARGET_DEFECT: DEFAULT_TARGET_DEFECT,
    MAX_TARGET_MARGIN: MAX_TARGET_MARGIN, MAX_SLOTS: MAX_SLOTS, MAX_ING_ROWS: MAX_ING_ROWS,
    SCALE_MODES: SCALE_MODES, SCALE_MODE_MAP: SCALE_MODE_MAP,
    ING_KINDS: ING_KINDS, ING_KIND_MAP: ING_KIND_MAP,
    CHANNELS: CHANNELS, CHANNEL_MAP: CHANNEL_MAP,
    channelById: channelById, channelLabel: channelLabel,
    PRESETS: PRESETS, presetById: presetById, presetInput: presetInput,
    normalize: normalize, compute: compute, buildVerdict: buildVerdict, buildFindings: buildFindings,
    summaryText: summaryText, csvText: csvText,
    num: num, max0: max0, clamp: clamp, round: round, round1: round1, round2: round2, round3: round3,
    fmt: fmt, fmtDec: fmtDec, signed: signed, pct: pct, todayISO: todayISO, csvCell: csvCell
  };
});
