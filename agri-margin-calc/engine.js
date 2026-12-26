/* AgriMargin Calc — 농수산물 위탁판매 마진·수수료·무사업자 한도 계산 엔진
   브라우저와 QuickJS 양쪽에서 동작하는 순수 로직 (서버 전송 없음)

   기준 (2026-12-26 웹 확인 · 채널·시점에 따라 달라짐 — 화면에서 모두 고칠 수 있음)
   · 채널 프리셋 5종
     - 네이버 스마트스토어 기본: 판매수수료 3% + Npay(영세 1.947 ~ 일반 3.630%, 개인판매자 3.63%) → 기본 6.63%
     - 네이버 스마트스토어 마케팅링크: 판매자 마케팅수수료 1% + Npay
     - 쿠팡 마켓플레이스 식품: 10.6% × 1.1(VAT 포함) = 11.66%
     - 팔랑: 공개 요율 미확인 → 입력형 (기본 가정 3.5%)
     - 쿠팡 파트너스: 결제금액 3% × (1 − 원천징수 3.3%) = 2.901% (무자본 · 공급·배송 0)
   · 과세 구분
     - 면세 원물(0%): 감귤·한라봉·딸기·사과·배·봄동·고구마·감자·대파·버섯·생굴·꼬막·과메기·방어 등
     - 과세(10%): 2026-01-01부터 제조시설+판매목적 독립포장 단순가공식료품(김치·두부·젓갈·장류·게장 등)
       판매가·공급가 모두 부가세 포함으로 보고 납부 부가세 = (판매가 − 공급가) ÷ 11
   · 원가: 공급가(supplyCost) + 택배·보냉비(shippingCost) + 기타(otherCost)
   · 비용: 채널 수수료 = 판매가 × 요율, 광고비 = 판매가 × 광고비율, CS·변질 손실 = 판매가 × 손실률
   · 박스당 순익 = 판매가 − 공급가 − 택배비 − 기타 − 수수료 − 광고비 − CS손실 − 부가세
   · 실마진율 = 순익 ÷ 판매가
   · 권장 판매가(목표 마진 m) = (공급가(과세면 ×10/11) + 택배비 + 기타) ÷ (1 − 요율 − 광고 − CS − (과세면 1/11) − m), 100원 올림
   · 손익분기 판매가 = 같은 분자 ÷ (1 − 요율 − 광고 − CS − (과세면 1/11))
   · 무사업자 한도(스마트스토어 개인판매자) = 구매확정 50건 미만 · 당해 연도 누적 판매금액 4,400만 원 미만
     (직전 연도 4,800만 원 이상도 사업자 전환 안내 대상) · 50건 이상이면 통신판매업 신고번호 입력 필요

   숫자는 모두 참고용 시뮬레이션이며 세무·법률 자문이 아니다. */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AGC = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';
  var EPS = 1e-9;
  var MAX_SLOTS = 8;
  var ORDER_LIMIT = 50;
  var SALES_YTD_LIMIT = 44000000;
  var SALES_PREV_LIMIT = 48000000;
  var NEAR_LIMIT = 0.80;
  var VAT_DIVISOR = 11;            /* 부가세 포함 가격 ÷ 11 = 부가세 */
  var PARTNERS_RATE_PCT = 3.0;     /* 쿠팡 파트너스 기본 수익 지급률 */
  var DEFAULT_WITHHOLDING_PCT = 3.3;
  var DEFAULT_NPAY_PCT = 3.63;     /* 개인판매자 일반 등급 */
  var DEFAULT_PALLANG_FEE_PCT = 3.5;
  var DEFAULT_TARGET_MARGIN_PCT = 18;
  var NEAR_TARGET_GAP = 0.05;      /* 목표 마진보다 5%p 이내면 '목표 근접' */
  var MAX_SALE = 1000000000;
  var MAX_RATE_PCT = 50;
  var MAX_MARGIN_PCT = 80;
  var MAX_ORDERS = 1000000;

  var TAX_MODES = [
    { id: 'exempt', label: '면세 원물 (0%) — 감귤·딸기·사과·생굴·꼬막 등' },
    { id: 'taxable', label: '과세 10% — 2026 포장 단순가공식료품(김치·두부·젓갈·장류 등)' }
  ];

  var NPAY_OPTIONS = [
    { pct: 1.947, label: '영세 1.947%' },
    { pct: 2.563, label: '중소1 2.563%' },
    { pct: 2.728, label: '중소2 2.728%' },
    { pct: 3.003, label: '중소3 3.003%' },
    { pct: 3.630, label: '일반 · 개인판매자 3.630%' }
  ];

  var CHANNELS = [
    { id: 'smartstore_basic', label: '네이버 스마트스토어 · 기본 3%', short: '스마트스토어(기본)', kind: 'market',
      basePct: 3.0, usesNpay: true, desc: '판매수수료 3% + Npay 결제수수료(선택)' },
    { id: 'smartstore_marketing', label: '네이버 스마트스토어 · 마케팅링크 1%', short: '스마트스토어(마케팅링크)', kind: 'market',
      basePct: 1.0, usesNpay: true, desc: '판매자 마케팅수수료 1% + Npay 결제수수료(선택)' },
    { id: 'coupang_mp', label: '쿠팡 마켓플레이스 · 식품 11.66%', short: '쿠팡 MP', kind: 'market',
      basePct: 11.66, usesNpay: false, desc: '식품 10.6% × 1.1(VAT 포함) = 11.66%' },
    { id: 'pallang', label: '팔랑 · 입력형 (기본 3.5% 가정)', short: '팔랑', kind: 'market',
      basePct: null, usesNpay: false, desc: '결제 수수료 + 상품 판매 수수료 직접 입력(공개 요율 미확인)' },
    { id: 'partners', label: '쿠팡 파트너스 · 제휴 3% (무자본)', short: '쿠팡 파트너스', kind: 'affiliate',
      basePct: PARTNERS_RATE_PCT, usesNpay: false, desc: '결제금액 3% × (1 − 원천징수 3.3%) = 2.901% · 공급·배송 0원 · CS 0건' }
  ];

  var PRESETS = [
    { id: 'gamgyul', label: '제주 감귤 5kg', sub: '면세 · 스마트스토어',
      note: '노지온주 감귤 5kg · 가락 경락 평균 11,100원(12/26) 기준 공급가 14,000원 추정 · 택배 3,500원 · CS 2% · 목표 마진 18% → 권장 23,900원',
      input: { name: '제주 노지온주 감귤 5kg', channel: 'smartstore_basic', taxMode: 'exempt', supplyCost: 14000, shippingCost: 3500, otherCost: 0, salePrice: 23900, targetMarginPct: 18, adPct: 0, csLossPct: 2, npayPct: 3.63, pallangFeePct: 3.5, withholdingPct: 3.3, orders: 0, salesYtd: 0, salesPrev: 0 } },
    { id: 'hallabong', label: '한라봉 3kg', sub: '면세 · 스마트스토어',
      note: '제주 한라봉 3kg · 가락 경매 중앙값 14,000원·소매 27,900~34,580원 기준 공급가 19,000원 추정 · 택배 3,500원 · CS 2% → 권장 30,700원',
      input: { name: '제주 한라봉 3kg', channel: 'smartstore_basic', taxMode: 'exempt', supplyCost: 19000, shippingCost: 3500, otherCost: 0, salePrice: 30700, targetMarginPct: 18, adPct: 0, csLossPct: 2, npayPct: 3.63, pallangFeePct: 3.5, withholdingPct: 3.3, orders: 0, salesYtd: 0, salesPrev: 0 } },
    { id: 'strawberry', label: '설향 딸기 1kg', sub: '면세 · 쿠팡 MP',
      note: '설향 딸기 1kg · 가락 1kg 상 32,715원·전국 경락 20,631원(12/26) 기준 공급가 24,000원 추정 · 냉장 택배 4,000원 · CS 5% · 쿠팡 MP 11.66% → 권장 42,900원',
      input: { name: '설향 딸기 1kg (냉장)', channel: 'coupang_mp', taxMode: 'exempt', supplyCost: 24000, shippingCost: 4000, otherCost: 0, salePrice: 42900, targetMarginPct: 18, adPct: 0, csLossPct: 5, npayPct: 3.63, pallangFeePct: 3.5, withholdingPct: 3.3, orders: 0, salesYtd: 0, salesPrev: 0 } },
    { id: 'kimchi', label: '포장 김치 2kg (2026 과세)', sub: '과세 10% · 스마트스토어',
      note: '포장 김치 2kg · 2026-01-01부터 판매목적 독립포장은 과세 전환 · 공급가 12,000원(부가세 포함 가정) · 택배 3,500원 · CS 1% → 권장 22,100원. 원물로 바꾸면 면세 0%',
      input: { name: '포장 김치 2kg (2026 과세)', channel: 'smartstore_basic', taxMode: 'taxable', supplyCost: 12000, shippingCost: 3500, otherCost: 0, salePrice: 22100, targetMarginPct: 18, adPct: 0, csLossPct: 1, npayPct: 3.63, pallangFeePct: 3.5, withholdingPct: 3.3, orders: 47, salesYtd: 39500000, salesPrev: 0 } }
  ];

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
  function ceil100(v) { return Math.ceil((v - 1e-7) / 100) * 100; }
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
  function pct(v, d) {
    if (!isFinite(v)) return '—';
    return (Number(v) * 100).toFixed(d == null ? 1 : d) + '%';
  }
  function signed(v) { var n = Math.round(Number(v) || 0); return (n > 0 ? '+' : '') + fmt(n); }
  function todayISO() {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  function channelById(id) {
    for (var i = 0; i < CHANNELS.length; i++) if (CHANNELS[i].id === id) return CHANNELS[i];
    return CHANNELS[0];
  }
  function channelIndex(id) {
    for (var i = 0; i < CHANNELS.length; i++) if (CHANNELS[i].id === id) return i;
    return 0;
  }
  function channelLabel(id) { return channelById(id).label; }
  function channelShort(id) { return channelById(id).short; }
  function presetById(id) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) return PRESETS[i];
    return null;
  }
  function presetInput(id) {
    var p = presetById(id) || PRESETS[0];
    var o = {};
    Object.keys(p.input).forEach(function (k) { o[k] = p.input[k]; });
    o.preset = p.id;
    return o;
  }
  function taxLabel(mode) { return mode === 'taxable' ? '과세 10%' : '면세 원물 0%'; }

  /* ── 정규화 ── */
  function normalize(input) {
    var d = input || {};
    var flags = { clamped: [] };
    var t = function (x) { return String(x == null ? '' : x).trim(); };
    var cl = function (v, lo, hi, name) {
      var n = num(v);
      if (n < lo) { n = lo; flags.clamped.push(name); }
      if (n > hi) { n = hi; flags.clamped.push(name); }
      return n;
    };
    var channel = d.channel;
    var chOk = false;
    for (var i = 0; i < CHANNELS.length; i++) if (CHANNELS[i].id === channel) chOk = true;
    if (!chOk) { channel = 'smartstore_basic'; flags.clamped.push('channel'); }
    var taxMode = d.taxMode === 'taxable' ? 'taxable' : 'exempt';
    var out = {
      preset: d.preset || null,
      today: d.today || todayISO(),
      name: t(d.name).slice(0, 60) || '상품',
      channel: channel,
      taxMode: taxMode,
      supplyCost: cl(d.supplyCost, 0, MAX_SALE, 'supplyCost'),
      shippingCost: cl(d.shippingCost, 0, MAX_SALE, 'shippingCost'),
      otherCost: cl(d.otherCost, 0, MAX_SALE, 'otherCost'),
      salePrice: cl(d.salePrice, 0, MAX_SALE, 'salePrice'),
      targetMarginPct: cl(d.targetMarginPct === '' || d.targetMarginPct == null ? DEFAULT_TARGET_MARGIN_PCT : d.targetMarginPct, 0, MAX_MARGIN_PCT, 'targetMarginPct'),
      adPct: cl(d.adPct, 0, MAX_RATE_PCT, 'adPct'),
      csLossPct: cl(d.csLossPct, 0, MAX_RATE_PCT, 'csLossPct'),
      npayPct: cl(d.npayPct === '' || d.npayPct == null ? DEFAULT_NPAY_PCT : d.npayPct, 0, 10, 'npayPct'),
      pallangFeePct: cl(d.pallangFeePct === '' || d.pallangFeePct == null ? DEFAULT_PALLANG_FEE_PCT : d.pallangFeePct, 0, MAX_RATE_PCT, 'pallangFeePct'),
      withholdingPct: cl(d.withholdingPct === '' || d.withholdingPct == null ? DEFAULT_WITHHOLDING_PCT : d.withholdingPct, 0, 10, 'withholdingPct'),
      orders: Math.floor(cl(d.orders, 0, MAX_ORDERS, 'orders')),
      salesYtd: cl(d.salesYtd, 0, 100000000000, 'salesYtd'),
      salesPrev: cl(d.salesPrev, 0, 100000000000, 'salesPrev')
    };
    out.flags = flags;
    return out;
  }

  /* ── 채널 요율 ── */
  function effectiveFeeRatePct(inp) {
    var ch = channelById(inp.channel);
    if (ch.kind === 'affiliate') return 0;
    if (ch.id === 'pallang') return inp.pallangFeePct;
    if (ch.usesNpay) return ch.basePct + inp.npayPct;
    return ch.basePct;
  }
  function affiliateNetRatePct(inp) {
    return PARTNERS_RATE_PCT * (1 - inp.withholdingPct / 100);
  }

  /* ── 핵심 계산 ── */
  function compute(input) {
    var inp = normalize(input);
    var ch = channelById(inp.channel);
    var isAff = ch.kind === 'affiliate';
    var sale = inp.salePrice;
    var taxable = inp.taxMode === 'taxable';
    var feeRatePct = effectiveFeeRatePct(inp);
    var feeRate = feeRatePct / 100;
    var adRate = inp.adPct / 100;
    var csRate = inp.csLossPct / 100;
    var target = inp.targetMarginPct / 100;
    var vatRate = taxable ? 1 / VAT_DIVISOR : 0;

    var m = {
      name: inp.name, channel: inp.channel, channelLabel: ch.label, channelShort: ch.short, kind: ch.kind,
      taxMode: inp.taxMode, taxLabel: taxLabel(inp.taxMode), taxable: taxable,
      supplyCost: inp.supplyCost, shippingCost: inp.shippingCost, otherCost: inp.otherCost,
      salePrice: sale, targetMarginPct: inp.targetMarginPct, adPct: inp.adPct, csLossPct: inp.csLossPct,
      npayPct: inp.npayPct, pallangFeePct: inp.pallangFeePct, withholdingPct: inp.withholdingPct,
      feeRatePct: feeRatePct, feeRate: feeRate
    };

    var profit, fee, adCost, csLoss, vat, totalCost, marginRate, recommendedPrice, recommendedProfit, breakevenPrice;

    if (isAff) {
      fee = 0; adCost = 0; csLoss = 0; vat = 0;
      profit = round(sale * affiliateNetRatePct(inp) / 100);
      marginRate = sale > 0 ? profit / sale : 0;
      totalCost = 0;
      recommendedPrice = null;
      recommendedProfit = null;
      breakevenPrice = null;
      m.affiliateGrossRatePct = PARTNERS_RATE_PCT;
      m.affiliateNetRatePct = affiliateNetRatePct(inp);
      m.affiliateGross = round(sale * PARTNERS_RATE_PCT / 100);
      m.withholding = m.affiliateGross - profit;
    } else {
      fee = round(sale * feeRate);
      adCost = round(sale * adRate);
      csLoss = round(sale * csRate);
      vat = taxable ? round((sale - inp.supplyCost) / VAT_DIVISOR) : 0;
      profit = sale - inp.supplyCost - inp.shippingCost - inp.otherCost - fee - adCost - csLoss - vat;
      marginRate = sale > 0 ? profit / sale : 0;
      totalCost = inp.supplyCost + inp.shippingCost + inp.otherCost + fee + adCost + csLoss + vat;

      var numBase = inp.supplyCost * (taxable ? 10 / VAT_DIVISOR : 1) + inp.shippingCost + inp.otherCost;
      var denomTarget = 1 - feeRate - adRate - csRate - vatRate - target;
      var denomBe = 1 - feeRate - adRate - csRate - vatRate;

      recommendedPrice = denomTarget > 0.01 ? ceil100(numBase / denomTarget) : 0;
      if (recommendedPrice > MAX_SALE) recommendedPrice = 0;
      recommendedProfit = recommendedPrice ? profitAt(recommendedPrice, inp, feeRate, adRate, csRate, vatRate, taxable) : null;
      breakevenPrice = denomBe > 0.01 ? round(numBase / denomBe) : null;
      m.numBase = numBase;
      m.denomTarget = denomTarget;
      m.denomBe = denomBe;
    }

    m.fee = fee; m.adCost = adCost; m.csLoss = csLoss; m.vat = vat;
    m.profit = profit; m.marginRate = marginRate; m.totalCost = totalCost;
    m.recommendedPrice = recommendedPrice; m.recommendedProfit = recommendedProfit; m.breakevenPrice = breakevenPrice;
    m.marginGapPct = (marginRate - target) * 100;
    m.profitAtCurrent = profit;

    /* 한도 */
    var lim = limitCalc({ orders: inp.orders, salesYtd: inp.salesYtd, salesPrev: inp.salesPrev, salePrice: sale });
    m.limit = lim;

    /* 판정 */
    var verdict = judge(inp, m, ch, isAff);
    m.verdictLabel = verdict.label;

    /* 채널 비교 */
    var cmp = compareChannels(input);

    /* 진단 */
    var findings = diagnose(inp, m, ch, isAff, verdict);

    /* 플래그 */
    var flags = {
      isAffiliate: isAff,
      taxable: taxable,
      hasSale: sale > 0,
      hasCost: isAff ? true : (inp.supplyCost > 0),
      clamped: inp.flags.clamped.slice(),
      loss: !isAff && sale > 0 && profit < 0,
      meetsTarget: !isAff && sale > 0 && marginRate + EPS >= target,
      limitOver: lim.level === 'over',
      limitNear: lim.level === 'near',
      prevOver: lim.prevOver,
      recommendedValid: recommendedPrice != null && recommendedPrice > 0
    };

    return { input: inp, metrics: m, verdict: verdict, findings: findings, flags: flags, comparison: cmp, limit: lim };
  }

  function profitAt(sale, inp, feeRate, adRate, csRate, vatRate, taxable) {
    var fee = round(sale * feeRate);
    var ad = round(sale * adRate);
    var cs = round(sale * csRate);
    var vat = taxable ? round((sale - inp.supplyCost) / VAT_DIVISOR) : 0;
    return sale - inp.supplyCost - inp.shippingCost - inp.otherCost - fee - ad - cs - vat;
  }

  /* ── 판정 ── */
  function judge(inp, m, ch, isAff) {
    var reasons = [];
    if (isAff) {
      reasons.push({ level: 'info', text: '제휴 수익 ' + fmtDec(m.affiliateNetRatePct, 3) + '%' });
      reasons.push({ level: 'info', text: '공급·배송·CS 0원' });
      if (m.limit.level === 'over') reasons.push({ level: 'bad', text: '무사업자 한도 도달' });
      else if (m.limit.level === 'near') reasons.push({ level: 'warn', text: '한도 80% 돌파' });
      if (inp.salePrice <= 0) {
        return { level: 'none', label: '입력 대기', title: '판매가를 입력하세요', sub: '판매가를 넣으면 쿠팡 파트너스 제휴 수익을 계산합니다', reasons: reasons };
      }
      return {
        level: 'info', label: '제휴 수익형',
        title: '쿠팡 파트너스 — 판매가의 ' + fmtDec(m.affiliateNetRatePct, 3) + '%가 순익',
        sub: '판매가 ' + fmt(m.salePrice) + '원 → 판매 1건당 ' + fmt(m.profit) + '원 (3% ' + fmt(m.affiliateGross) + '원 − 원천징수 ' + fmt(m.withholding) + '원) · 공급·배송 0원 · 15만 원 판매 시 최종 승인',
        reasons: reasons
      };
    }
    if (inp.salePrice <= 0) {
      return { level: 'none', label: '입력 대기', title: '판매가를 입력하세요', sub: '판매가·공급가를 넣으면 순익과 권장 판매가를 계산합니다', reasons: reasons };
    }
    if (m.profit < 0) {
      reasons.push({ level: 'bad', text: '적자 ' + fmt(-m.profit) + '원' });
      if (m.breakevenPrice) reasons.push({ level: 'warn', text: '손익분기 ' + fmt(m.breakevenPrice) + '원' });
      if (m.recommendedPrice) reasons.push({ level: 'warn', text: '권장 판매가 ' + fmt(m.recommendedPrice) + '원' });
      return {
        level: 'bad', label: '적자',
        title: '적자 ' + fmt(-m.profit) + '원 — 판매가를 ' + (m.breakevenPrice ? fmt(m.breakevenPrice) + '원 이상' : '올려야') + ' 합니다',
        sub: '판매가 ' + fmt(m.salePrice) + '원 · 원가+수수료 ' + fmt(m.totalCost) + '원 · 실마진 ' + pct(m.marginRate) +
          (m.recommendedPrice ? ' · 목표 ' + inp.targetMarginPct + '% 권장 판매가 ' + fmt(m.recommendedPrice) + '원' : ''),
        reasons: reasons
      };
    }
    if (m.marginRate + EPS >= inp.targetMarginPct / 100) {
      reasons.push({ level: 'ok', text: '목표 마진 ' + inp.targetMarginPct + '% 달성' });
      reasons.push({ level: 'ok', text: '박스당 순익 ' + fmt(m.profit) + '원' });
      return {
        level: 'good', label: '목표 달성',
        title: '목표 마진 ' + inp.targetMarginPct + '% 이상 — 판매가 적정',
        sub: '판매가 ' + fmt(m.salePrice) + '원에서 박스당 순익 ' + fmt(m.profit) + '원(실마진 ' + pct(m.marginRate) + ') · 채널 수수료 ' + fmt(m.fee) + '원' +
          (m.recommendedPrice ? ' · 최소 권장 ' + fmt(m.recommendedPrice) + '원' : ''),
        reasons: reasons
      };
    }
    if (m.marginRate >= inp.targetMarginPct / 100 - NEAR_TARGET_GAP) {
      reasons.push({ level: 'warn', text: '목표보다 ' + fmtDec(-m.marginGapPct, 1) + '%p 낮음' });
      if (m.recommendedPrice) reasons.push({ level: 'info', text: '권장 판매가 ' + fmt(m.recommendedPrice) + '원' });
      return {
        level: 'ok', label: '목표 근접',
        title: '목표 근접 — 실마진 ' + pct(m.marginRate) + ' (목표 ' + inp.targetMarginPct + '%)',
        sub: '박스당 순익 ' + fmt(m.profit) + '원 · 권장 판매가 ' + fmt(m.recommendedPrice) + '원이면 목표 달성(순익 ' + fmt(m.recommendedProfit) + '원)',
        reasons: reasons
      };
    }
    reasons.push({ level: 'warn', text: '목표보다 ' + fmtDec(-m.marginGapPct, 1) + '%p 낮음' });
    if (m.recommendedPrice) reasons.push({ level: 'info', text: '권장 판매가 ' + fmt(m.recommendedPrice) + '원' });
    return {
      level: 'warn', label: '마진 부족',
      title: '마진 부족 — 실마진 ' + pct(m.marginRate) + ' (목표 ' + inp.targetMarginPct + '%)',
      sub: '박스당 순익 ' + fmt(m.profit) + '원 · 권장 판매가 ' + fmt(m.recommendedPrice) + '원이면 순익 ' + fmt(m.recommendedProfit) + '원 · 또는 공급가 인하 협상',
      reasons: reasons
    };
  }

  /* ── 채널별 비교 ── */
  function compareChannels(input) {
    var base = normalize(input);
    var out = [];
    for (var i = 0; i < CHANNELS.length; i++) {
      var ch = CHANNELS[i];
      var inp = {};
      Object.keys(base).forEach(function (k) { if (k !== 'flags') inp[k] = base[k]; });
      inp.channel = ch.id;
      var r = computeCore(inp);
      out.push({
        id: ch.id, short: ch.short, label: ch.label, kind: ch.kind, isActive: ch.id === base.channel,
        feeRatePct: r.feeRatePct, fee: r.fee, profit: r.profit, marginRate: r.marginRate,
        isAffiliate: ch.kind === 'affiliate', recommendedPrice: r.recommendedPrice,
        recommendedProfit: r.recommendedProfit
      });
    }
    return out;
  }

  /* computeCore: 채널 비교용 — 한도·진단 재귀 없이 숫자만 */
  function computeCore(inp) {
    var ch = channelById(inp.channel);
    var isAff = ch.kind === 'affiliate';
    var sale = inp.salePrice;
    var taxable = inp.taxMode === 'taxable';
    var feeRatePct = effectiveFeeRatePct(inp);
    var feeRate = feeRatePct / 100;
    var adRate = inp.adPct / 100;
    var csRate = inp.csLossPct / 100;
    var target = inp.targetMarginPct / 100;
    var vatRate = taxable ? 1 / VAT_DIVISOR : 0;
    if (isAff) {
      var profit = sale <= 0 ? 0 : round(sale * affiliateNetRatePct(inp) / 100);
      return { feeRatePct: 0, fee: 0, profit: profit, marginRate: sale > 0 ? profit / sale : 0, recommendedPrice: null, recommendedProfit: null };
    }
    var fee = round(sale * feeRate);
    var ad = round(sale * adRate);
    var cs = round(sale * csRate);
    var vat = taxable ? round((sale - inp.supplyCost) / VAT_DIVISOR) : 0;
    var prof = sale <= 0 ? 0 : (sale - inp.supplyCost - inp.shippingCost - inp.otherCost - fee - ad - cs - vat);
    var numBase = inp.supplyCost * (taxable ? 10 / VAT_DIVISOR : 1) + inp.shippingCost + inp.otherCost;
    var denom = 1 - feeRate - adRate - csRate - vatRate - target;
    var rec = denom > 0.01 ? ceil100(numBase / denom) : 0;
    var recProfit = rec ? profitAt(rec, inp, feeRate, adRate, csRate, vatRate, taxable) : null;
    return { feeRatePct: feeRatePct, fee: fee, profit: prof, marginRate: sale > 0 ? prof / sale : 0, recommendedPrice: rec || null, recommendedProfit: recProfit };
  }

  /* ── 무사업자 한도 ── */
  function limitCalc(o) {
    var orders = Math.max(0, Math.floor(num(o && o.orders)));
    var sales = Math.max(0, num(o && o.salesYtd));
    var prev = Math.max(0, num(o && o.salesPrev));
    var price = Math.max(0, num(o && o.salePrice));
    var orderPct = orders / ORDER_LIMIT;
    var salesPct = sales / SALES_YTD_LIMIT;
    var prevPct = prev / SALES_PREV_LIMIT;
    var remOrders = Math.max(0, ORDER_LIMIT - orders);
    var remSales = Math.max(0, SALES_YTD_LIMIT - sales);
    var byOrders = remOrders;
    var bySales = price > 0 ? Math.floor(remSales / price) : null;
    var additionalUnits = price > 0 ? Math.min(byOrders, bySales) : byOrders;
    var binding = price > 0 ? (byOrders <= bySales ? 'orders' : 'sales') : 'orders';
    var orderOver = orders >= ORDER_LIMIT;
    var salesOver = sales >= SALES_YTD_LIMIT;
    var prevOver = prev >= SALES_PREV_LIMIT;
    var level = (orderOver || salesOver || prevOver) ? 'over' : ((Math.max(orderPct, salesPct, prevPct) >= NEAR_LIMIT) ? 'near' : 'safe');
    var message;
    if (orderOver && salesOver) message = '두 한도 모두 도달 — 통신판매업 신고번호 입력 + 사업자 전환 안내 대상';
    else if (orderOver) message = '구매확정 50건 도달 — 통신판매업 신고번호 입력 필요' + (salesOver ? '' : ' (금액은 아직 여유)');
    else if (salesOver) message = '당해 누적 4,400만 원 도달 — 사업자 전환 안내 대상';
    else if (prevOver) message = '직전 연도 누적 4,800만 원 이상 — 사업자 전환 안내 대상';
    else if (level === 'near') message = '한도 80% 돌파 — 사업자 전환·통신판매업 신고 준비';
    else message = '안전 — 남은 ' + fmt(remOrders) + '건 · ' + fmt(remSales) + '원';
    return {
      orders: orders, salesYtd: sales, salesPrev: prev, salePrice: price,
      orderPct: orderPct, salesPct: salesPct, prevPct: prevPct,
      remainingOrders: remOrders, remainingSales: remSales,
      additionalUnits: additionalUnits, binding: binding,
      orderOver: orderOver, salesOver: salesOver, prevOver: prevOver,
      level: level, message: message,
      orderLimit: ORDER_LIMIT, salesLimit: SALES_YTD_LIMIT, prevLimit: SALES_PREV_LIMIT
    };
  }

  /* ── 진단 ── */
  function diagnose(inp, m, ch, isAff, verdict) {
    var F = [];
    var add = function (level, text, detail, amountText) { F.push({ level: level, text: text, detail: detail || '', amountText: amountText || '' }); };
    var sale = m.salePrice;

    if (sale <= 0) {
      add('info', '판매가를 입력하면 순익·권장 판매가·한도 계산이 시작됩니다', '프리셋 4종(감귤 5kg·한라봉 3kg·설향 딸기 1kg·포장 김치 2kg 2026 과세)으로 바로 볼 수 있습니다');
      return F;
    }

    if (isAff) {
      add('info', '쿠팡 파트너스 — 대가성 문구 필수', '제목 또는 첫 부분에 "이 게시물은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다." · 본문 맨 아래·더보기 뒤는 불인정', '필수');
      add('info', '최종 승인 — 누적 판매 15만 원 + 채널 검토', '승인 전에도 수익은 집계되지만 첫 정산·API는 최종 승인 후. 반려 1순위가 대가성 문구 누락·채널 게시물 미확인', '15만 원');
      add('ok', '무자본 — 공급·배송·CS 0원', '선결제 0원 · 내 링크로 내가 산 구매는 실적 제외 · 24시간 내 구매 전부 3% · 월 수익 상한 3천만 원', '+' + fmt(m.profit) + '원');
      if (inp.withholdingPct !== 2.2) {
        add('info', '원천징수 ' + fmtDec(inp.withholdingPct, 1) + '% 반영 — 2027-01-01 지급분부터 2.2%', '개인 유형은 사업소득 3.3%(소득세 3% + 지방소득세 0.3%)를 뗀 금액을 받습니다. 2027년 지급분부터 2.2% → 실수령률 2.934%', '-' + fmt(m.withholding) + '원');
      } else {
        add('info', '원천징수 2.2% 적용 — 2027-01-01 지급분부터', '소득세 2% + 지방소득세 0.2% = 2.2%. 2027년 지급분은 실수령률 2.934%로 계산됩니다', '-' + fmt(m.withholding) + '원');
      }
    } else {
      if (inp.taxMode === 'taxable') {
        add('warn', '2026-01-01 과세 전환 상품 — 포장 단순가공식료품', '제조시설+판매목적 독립포장이면 과세(김치·두부·젓갈·장류·게장·단무지·장아찌·데친 채소·메주). 면세로 잘못 신고하면 추징·가산세. 원물로 전환하면 면세 0%', '부가세 ' + fmt(m.vat) + '원');
      } else {
        add('ok', '면세 원물(0%) — 부가세 없음', '감귤·한라봉·딸기·사과·배·봄동·고구마·감자·대파·버섯·생굴·꼬막·과메기·방어 등 1차 원물은 면세 유지', '0원');
      }

      if (m.profit < 0) {
        add('bad', '적자 — 판매가가 원가·수수료보다 낮습니다', '손익분기 ' + fmt(m.breakevenPrice) + '원 · 목표 ' + inp.targetMarginPct + '% 권장 판매가 ' + (m.recommendedPrice ? fmt(m.recommendedPrice) + '원' : '계산 불가') + ' · 판매가를 올리거나 공급가를 인하 협상', fmt(m.profit) + '원');
      } else if (m.marginRate + EPS >= inp.targetMarginPct / 100) {
        add('ok', '목표 마진 ' + inp.targetMarginPct + '% 달성 — 실마진 ' + pct(m.marginRate), '권장 판매가 ' + (m.recommendedPrice ? fmt(m.recommendedPrice) + '원' : '—') + ' 이상이면 목표 유지. 현재 판매가 ' + fmt(sale) + '원', '+' + fmt(m.profit) + '원');
      } else if (m.marginRate >= inp.targetMarginPct / 100 - NEAR_TARGET_GAP) {
        add('warn', '목표 마진보다 ' + fmtDec(-m.marginGapPct, 1) + '%p 낮음 — 목표 근접', '권장 판매가 ' + (m.recommendedPrice ? fmt(m.recommendedPrice) + '원' : '—') + '이면 목표 달성 · 공급가를 ' + fmt(Math.max(0, Math.ceil((inp.targetMarginPct / 100) * sale - m.profit))) + '원 낮추면 목표 달성', fmt(m.profit) + '원');
      } else {
        add('warn', '마진 부족 — 실마진 ' + pct(m.marginRate) + ' (목표 ' + inp.targetMarginPct + '%)', '권장 판매가 ' + (m.recommendedPrice ? fmt(m.recommendedPrice) + '원' : '—') + ' · 판매가 인상·공급가 인하·수수료 낮은 채널로 전환', fmt(m.profit) + '원');
      }

      add('info', '채널 수수료 ' + fmt(m.fee) + '원 — 요율 ' + fmtDec(m.feeRatePct, 2) + '%', ch.desc + (ch.id === 'smartstore_basic' ? ' · 개인판매자는 Npay 일반 3.63% 고정이라 합계 약 6.63%' : (ch.id === 'pallang' ? ' · 입력값 ' + fmtDec(inp.pallangFeePct, 2) + '%(추정, 상담 확인)' : '')), fmt(m.fee) + '원');

      if (inp.csLossPct >= 4) {
        add('warn', '신선식품 CS·변질 손실률 ' + fmtDec(inp.csLossPct, 1) + '% — 판매가에서 ' + fmt(m.csLoss) + '원 차감', '변질·압상·반품 시 재발송·환불로 날아가는 몫. 4% 이상이면 냉장·보냉 포장·아이스팩 강화와 판매가 반영이 필요', fmt(m.csLoss) + '원');
      } else if (inp.csLossPct > 0) {
        add('info', 'CS·변질 손실률 ' + fmtDec(inp.csLossPct, 1) + '% 반영', '판매가 × 손실률 = ' + fmt(m.csLoss) + '원. 신선식품은 1~5%를 기본 반영', fmt(m.csLoss) + '원');
      } else {
        add('info', 'CS 손실률 0% — 신선식품은 1~5% 반영 권장', '냉장·과일·수산물은 변질·압상 CS를 손익에 미리 넣어야 실제 순익과 맞습니다');
      }

      if (sale > 0 && inp.shippingCost / sale >= 0.15) {
        add('info', '택배·보냉비 비중 ' + pct(inp.shippingCost / sale) + ' — ' + fmt(inp.shippingCost) + '원', '무료배송이면 판매가에 포함된 몫. 저가 상품(2만 원 이하)은 묶음·5kg 이상 규격으로 배송비 비중을 낮추세요', pct(inp.shippingCost / sale));
      }
      if (inp.adPct > 0) {
        add('info', '광고비 ' + fmt(m.adCost) + '원 — 판매가의 ' + fmtDec(inp.adPct, 1) + '%', '광고비율을 높이면 권장 판매가도 같이 올라갑니다', fmt(m.adCost) + '원');
      }
      if (inp.supplyCost <= 0) {
        add('warn', '공급가 0원 — 공급가를 입력해야 마진이 정확합니다', '굿농수산 등 공급처 상담에서 확정한 공급가·최소주문·배송비를 넣으세요');
      }

      if (ch.id === 'coupang_mp') {
        add('warn', '쿠팡 MP 수수료 11.66% — 스마트스토어 기본(6.63%)보다 5.03%p 높음', '같은 원가·판매가라면 스마트스토어가 유리. 쿠팡 MP로 목표 ' + inp.targetMarginPct + '%를 내려면 권장 판매가 ' + (m.recommendedPrice ? fmt(m.recommendedPrice) + '원' : '—'), fmtDec(m.feeRatePct - 6.63, 2) + '%p');
      }
      if (ch.id === 'smartstore_marketing') {
        add('info', '마케팅링크 1% — 판매자 홍보 유입 구매에만 적용', '네이버쇼핑 등 플랫폼 유입 구매는 기본 3%가 적용됩니다. 합계 약 ' + fmtDec(m.feeRatePct, 2) + '%', fmt(m.fee) + '원');
      }
      if (ch.id === 'pallang') {
        add('info', '팔랑 수수료는 입력형 — 공개 요율 미확인', 'FAQ상 결제 수수료 + 상품 판매 수수료가 차감. 상담·정산 화면에서 확인한 요율을 넣으세요(현재 가정 ' + fmtDec(inp.pallangFeePct, 2) + '%)', fmtDec(inp.pallangFeePct, 2) + '%');
      }
      if (inp.targetMarginPct > 0 && m.recommendedPrice && Math.abs(m.recommendedPrice - sale) <= 100) {
        add('ok', '현재 판매가가 권장 판매가와 일치', '목표 ' + inp.targetMarginPct + '% 기준 권장 판매가 ' + fmt(m.recommendedPrice) + '원 · 판매가를 이보다 낮추면 마진이 목표 아래로 내려갑니다');
      }
    }

    /* 한도 */
    var lim = m.limit;
    if (lim.level === 'over') {
      add('bad', '무사업자 한도 도달 — ' + lim.message, '구매확정 ' + fmt(lim.orders) + '건 / 50건 · 누적 ' + fmt(lim.salesYtd) + '원 / 4,400만 원. 50건 이상은 통신판매업 신고번호 입력, 4,400만 원 이상은 사업자 전환 안내 대상', '한도');
    } else if (lim.level === 'near') {
      add('warn', '무사업자 한도 80% 돌파 — ' + lim.message, '남은 ' + fmt(lim.remainingOrders) + '건 · ' + fmt(lim.remainingSales) + '원. 이 판매가로 최대 ' + fmt(lim.additionalUnits) + '건 더 판매 가능', fmt(lim.additionalUnits) + '건');
    } else {
      add('ok', '무사업자 한도 여유 — 남은 ' + fmt(lim.remainingOrders) + '건 · ' + fmt(lim.remainingSales) + '원', '이 판매가(' + fmt(sale) + '원)로 최대 ' + fmt(lim.additionalUnits) + '건 더 판매 가능 · 먼저 걸리는 한도: ' + (lim.binding === 'orders' ? '구매확정 50건' : '누적 4,400만 원') + ' · 50건 이상이면 통신판매업 신고번호 입력', lim.binding === 'orders' ? '건수' : '금액');
    }
    return F;
  }

  /* ── 요약·CSV ── */
  function summaryText(res) {
    if (!res) return '';
    var m = res.metrics, v = res.verdict, lim = res.limit;
    var L = [];
    L.push('[AgriMargin Calc] ' + m.name);
    L.push('채널: ' + m.channelLabel + ' · 요율 ' + fmtDec(m.feeRatePct, 2) + '% · 과세: ' + m.taxLabel);
    L.push('판매가 ' + fmt(m.salePrice) + '원 · 공급가 ' + fmt(m.supplyCost) + '원 · 택배 ' + fmt(m.shippingCost) + '원 · 기타 ' + fmt(m.otherCost) + '원');
    if (m.kind === 'affiliate') {
      L.push('제휴 수익: 판매가 × 3% = ' + fmt(m.affiliateGross) + '원 − 원천징수 ' + fmt(m.withholding) + '원 = ' + fmt(m.profit) + '원 (' + fmtDec(m.affiliateNetRatePct, 3) + '%)');
    } else {
      L.push('채널 수수료 ' + fmt(m.fee) + '원 · 광고 ' + fmt(m.adCost) + '원 · CS ' + fmt(m.csLoss) + '원 · 부가세 ' + fmt(m.vat) + '원');
      L.push('박스당 순익 ' + fmt(m.profit) + '원 (실마진 ' + pct(m.marginRate) + ') · 판정: ' + v.label);
      L.push('권장 판매가 ' + (m.recommendedPrice ? fmt(m.recommendedPrice) + '원 (순익 ' + fmt(m.recommendedProfit) + '원)' : '—') + ' · 손익분기 ' + (m.breakevenPrice != null ? fmt(m.breakevenPrice) + '원' : '—'));
    }
    L.push('무사업자 한도: 구매확정 ' + fmt(lim.orders) + '/50건 · 누적 ' + fmt(lim.salesYtd) + '/4,400만 원 → 남은 ' + fmt(lim.remainingOrders) + '건 · ' + fmt(lim.remainingSales) + '원 (' + lim.message + ')');
    L.push('이 판매가로 최대 ' + fmt(lim.additionalUnits) + '건 더 판매 가능');
    L.push('※ 참고용 시뮬레이션 — 실제 수수료·시세·세무 판단은 채널·세무사 확인. AgriMargin Calc');
    return L.join('\n');
  }

  function csvCell(v) {
    var s = String(v == null ? '' : v);
    if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  function csvText(res) {
    if (!res) return '';
    var m = res.metrics, v = res.verdict, lim = res.limit;
    var rows = [];
    var line = function () { rows.push(Array.prototype.slice.call(arguments).map(csvCell).join(',')); };
    line('구분', '항목', '값', '단위/메모');
    line('기본', '상품명', m.name, '');
    line('기본', '채널', m.channelLabel, '');
    line('기본', '채널 요율', fmtDec(m.feeRatePct, 2), '%');
    line('기본', '과세 구분', m.taxLabel, m.taxable ? '2026 과세 전환 주의' : '면세 원물');
    line('기본', '기준일', res.input.today, '');
    line('정산', '판매가', m.salePrice, '원');
    line('정산', '공급가', m.supplyCost, '원');
    line('정산', '택배·보냉비', m.shippingCost, '원');
    line('정산', '기타 비용', m.otherCost, '원');
    line('정산', '채널 수수료', m.fee, '원 · ' + fmtDec(m.feeRatePct, 2) + '%');
    line('정산', '광고비', m.adCost, '원 · ' + fmtDec(m.adPct, 1) + '%');
    line('정산', 'CS·변질 손실', m.csLoss, '원 · ' + fmtDec(m.csLossPct, 1) + '%');
    line('정산', '부가세', m.vat, '원');
    line('정산', '박스당 순익', m.profit, '원');
    line('정산', '실마진율', (m.marginRate * 100).toFixed(2), '%');
    line('정산', '목표 마진율', m.targetMarginPct, '%');
    line('정산', '권장 판매가', m.recommendedPrice == null ? '해당 없음' : m.recommendedPrice, '원');
    line('정산', '권장 판매가에서 순익', m.recommendedProfit == null ? '해당 없음' : m.recommendedProfit, '원');
    line('정산', '손익분기 판매가', m.breakevenPrice == null ? '해당 없음' : m.breakevenPrice, '원');
    line('정산', '판정', v.label, v.title);
    for (var i = 0; i < res.comparison.length; i++) {
      var c = res.comparison[i];
      line('채널비교', c.short, c.profit, '원 · 요율 ' + fmtDec(c.feeRatePct, 2) + '% · 마진 ' + (c.marginRate * 100).toFixed(2) + '%' + (c.isAffiliate ? ' · 무자본' : '') + (c.isActive ? ' · 현재 채널' : ''));
    }
    line('한도', '올해 구매확정 건수', lim.orders, '건 / 50건');
    line('한도', '올해 누적 판매금액', lim.salesYtd, '원 / 44,000,000원');
    line('한도', '직전 연도 누적 판매금액', lim.salesPrev, '원 / 48,000,000원');
    line('한도', '남은 건수', lim.remainingOrders, '건');
    line('한도', '남은 금액', lim.remainingSales, '원');
    line('한도', '이 판매가로 추가 가능 건수', lim.additionalUnits, '건 · 먼저 걸리는 한도 ' + (lim.binding === 'orders' ? '건수' : '금액'));
    line('한도', '상태', lim.message, '');
    for (var j = 0; j < res.findings.length; j++) {
      var f = res.findings[j];
      line('진단', f.level, f.text, f.detail + (f.amountText ? ' [' + f.amountText + ']' : ''));
    }
    line('안내', '면책', '참고용 시뮬레이션 — 세무·법률 자문 아님', 'AgriMargin Calc');
    return rows.join('\r\n');
  }

  return {
    VERSION: VERSION, EPS: EPS, MAX_SLOTS: MAX_SLOTS,
    ORDER_LIMIT: ORDER_LIMIT, SALES_YTD_LIMIT: SALES_YTD_LIMIT, SALES_PREV_LIMIT: SALES_PREV_LIMIT, NEAR_LIMIT: NEAR_LIMIT,
    VAT_DIVISOR: VAT_DIVISOR, PARTNERS_RATE_PCT: PARTNERS_RATE_PCT, DEFAULT_WITHHOLDING_PCT: DEFAULT_WITHHOLDING_PCT,
    DEFAULT_NPAY_PCT: DEFAULT_NPAY_PCT, DEFAULT_PALLANG_FEE_PCT: DEFAULT_PALLANG_FEE_PCT, DEFAULT_TARGET_MARGIN_PCT: DEFAULT_TARGET_MARGIN_PCT,
    NEAR_TARGET_GAP: NEAR_TARGET_GAP, MAX_SALE: MAX_SALE, MAX_RATE_PCT: MAX_RATE_PCT, MAX_MARGIN_PCT: MAX_MARGIN_PCT, MAX_ORDERS: MAX_ORDERS,
    TAX_MODES: TAX_MODES, NPAY_OPTIONS: NPAY_OPTIONS, CHANNELS: CHANNELS, PRESETS: PRESETS,
    num: num, max0: max0, clamp: clamp, round: round, round1: round1, ceil100: ceil100,
    fmt: fmt, fmtDec: fmtDec, pct: pct, signed: signed, todayISO: todayISO,
    channelById: channelById, channelIndex: channelIndex, channelLabel: channelLabel, channelShort: channelShort,
    presetById: presetById, presetInput: presetInput, taxLabel: taxLabel,
    normalize: normalize, effectiveFeeRatePct: effectiveFeeRatePct, affiliateNetRatePct: affiliateNetRatePct,
    compute: compute, compareChannels: compareChannels, limitCalc: limitCalc,
    summaryText: summaryText, csvText: csvText
  };
});
