/* GymRefund Guard — 헬스·필라테스 PT 환불·위약금·정산 검증 엔진
   브라우저와 QuickJS 양쪽에서 동작하는 순수 로직 (서버 전송 없음)

   기준 (2026-12 기준 현행)
   · 방문판매 등에 관한 법률 제2조 제10호(계속거래), 제31조(계약기간 중 언제든 해지),
     제32조 제1항(손실을 현저하게 초과하는 위약금 금지·실공급 대가 초과 수령 대금 환급 거부 금지),
     제32조 제3항(차액 환급, 3영업일 이상 지연 시 지연배상금), 제52조(소비자에게 불리한 약정 무효)
   · 공정거래위원회 고시 「계속거래 등의 해지·해제에 따른 위약금 및 대금의 환급에 관한 산정기준」
     제3조(헬스·피트니스업, 요가·필라테스업 적용), 제4조·별표(위약금은 총계약대금의 10% 초과 금지),
     제5조(총계약대금 − 공급받은 단위대금 − 부가상품 가액 − 위약금 = 환급액,
            직접 이용하지 않았어도 기한 도래로 이용할 수 있었으면 공급으로 봄),
     제6조(부가상품 가액의 사전 고지·서면 확인, 다툼은 사업자가 입증)
   · 소비자분쟁해결기준(공정거래위원회 고시 제2025-14호) 체육시설업 — 소비자 귀책 개시일 이후
     반환금액 = 총이용금액 − (총이용금액 × 경과일수/계약일수) − 위약금(총이용금액의 1/10),
     총이용금액은 '계약 시 정한 실거래금액'. 사업자 귀책은 같은 금액에 10%를 더해 배상
   · 체육시설의 설치·이용에 관한 법률 제22조 제1항 제4호, 시행령 제21조의3·별표 3의2
     (1년 미만 일반이용자, 반환 약정이 없을 때 3영업일 내 반환·위약금 1/10·지연 시 연 15%)
   · 같은 법 제18조·시행령 제19조 제1호(회원자격 양도 제한 금지, 양도·양수 비용은 실비 기준)
   · 여신전문금융업법 제19조 제4항(신용카드 가맹점의 수수료 소비자 부담 약정 금지)

   숫자는 모두 '원' 단위 정수로 반올림해 표시하되, 계산 중에는 소수를 유지한다. */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GYM = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';
  var PENALTY_CAP = 0.10;   /* 총계약대금의 10% — 고시 별표 상한 */
  var DELAY_RATE = 0.15;    /* 지연배상금 연 15% */
  var DELAY_BIZDAYS = 3;    /* 환급 지연 기산 3영업일 */

  /* ── 계약 유형 ── */
  var TYPES = {
    membership: {
      id: 'membership', label: '헬스 회원권(기간제)', short: '회원권', unit: '일',
      basis: '계약기간 일수로 나눠 이용일수만큼 공제',
      desc: '기간을 정해 결제한 이용권. 해지일까지의 일수를 총 계약일수로 나눠 실이용 대금을 계산합니다'
    },
    pt: {
      id: 'pt', label: '1:1 PT(횟수제)', short: 'PT', unit: '회',
      basis: '총 횟수로 나눠 이용횟수만큼 공제',
      desc: '횟수를 정해 결제한 개인 강습. 이용한 횟수를 총 횟수로 나눠 실이용 대금을 계산합니다'
    },
    composite: {
      id: 'composite', label: '복합(회원권 + PT)', short: '복합', unit: '일·회',
      basis: '회원권은 일할, PT는 횟수로 각각 공제',
      desc: '회원권과 PT를 함께 결제한 계약. 두 계약을 각각의 기준으로 나눠 정산합니다'
    }
  };

  /* ── 해지 사유 ── */
  var REASONS = {
    consumer: {
      id: 'consumer', label: '소비자 사정(이사·부상·개인 사정)',
      penaltySign: 1, goodsDeduct: true,
      note: '위약금은 총계약대금의 10%까지. 반환하지 않은 사은품은 계약서에 적힌 가액만큼 공제됩니다'
    },
    center: {
      id: 'center', label: '사업자 귀책(폐업·휴업·시설 이전·이용 불가)',
      penaltySign: -1, goodsDeduct: false,
      note: '위약금을 떼지 않고 총이용금액의 10%를 오히려 배상합니다. 사은품도 반환하지 않습니다'
    }
  };

  var LEVEL_LABEL = {
    ok: '기준 정산',
    warn: '소액 과다 공제',
    bad: '과다 공제 의심',
    urgent: '환불 거부·즉시 대응'
  };

  var GOODS_SUGGEST = ['운동복', '수건', '락커(사물함)', 'OT(오리엔테이션)', '인바디 측정', '단백질 보충제', '요가매트', '세션 추가'];

  /* ── 공휴일(환급 3영업일 계산용) ── */
  var HOLIDAYS = [
    '2026-01-01',
    '2026-02-16', '2026-02-17', '2026-02-18',
    '2026-03-02',
    '2026-05-05', '2026-05-25',
    '2026-06-03', '2026-08-17',
    '2026-09-24', '2026-09-25', '2026-09-28',
    '2026-10-05', '2026-10-09', '2026-12-25',
    '2027-01-01',
    '2027-02-08', '2027-02-09',
    '2027-03-01', '2027-05-05', '2027-05-13',
    '2027-06-07', '2027-08-16',
    '2027-09-14', '2027-09-15', '2027-09-16',
    '2027-10-04', '2027-10-11', '2027-12-27'
  ];

  /* ── 숫자·날짜 유틸 ── */
  function num(v, d) {
    if (v === null || v === undefined || v === '') return d === undefined ? 0 : d;
    var n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[,\s]/g, ''));
    return isFinite(n) ? n : (d === undefined ? 0 : d);
  }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function round(v) { return Math.round(num(v)); }
  function fmt(v) {
    var x = Math.round(num(v));
    var s = String(Math.abs(x));
    var out = '';
    for (var i = 0; i < s.length; i++) {
      if (i > 0 && (s.length - i) % 3 === 0) out += ',';
      out += s.charAt(i);
    }
    return (x < 0 ? '-' : '') + out;
  }
  function signed(v) {
    var x = Math.round(num(v));
    return (x > 0 ? '+' : (x < 0 ? '−' : '')) + fmt(Math.abs(x));
  }
  function parseISO(s) {
    if (!s) return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s).trim());
    if (!m) return null;
    var dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (isNaN(dt.getTime())) return null;
    if (dt.getUTCMonth() !== +m[2] - 1 || dt.getUTCDate() !== +m[3]) return null;
    return dt;
  }
  function isoToDate(s) { return parseISO(s); }
  function dateToISO(dt) {
    if (!dt || isNaN(dt.getTime())) return '';
    var y = dt.getUTCFullYear(), m = dt.getUTCMonth() + 1, d = dt.getUTCDate();
    return y + '-' + (m < 10 ? '0' + m : m) + '-' + (d < 10 ? '0' + d : d);
  }
  function addDays(iso, n) {
    var dt = parseISO(iso);
    if (!dt) return '';
    return dateToISO(new Date(dt.getTime() + Math.round(num(n)) * 86400000));
  }
  function daysBetween(fromISO, toISO) {
    var a = parseISO(fromISO), b = parseISO(toISO);
    if (!a || !b) return 0;
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }
  function daysInclusive(fromISO, toISO) {
    var a = parseISO(fromISO), b = parseISO(toISO);
    if (!a || !b) return 0;
    return Math.round((b.getTime() - a.getTime()) / 86400000) + 1;
  }
  function holidaySet(list) {
    var set = {}, src = (list === undefined || list === null) ? HOLIDAYS : list;
    for (var i = 0; i < src.length; i++) set[String(src[i])] = true;
    return set;
  }
  function isBusinessDay(dt, set) {
    var w = dt.getUTCDay();
    if (w === 0 || w === 6) return false;
    return !(set && set[dateToISO(dt)]);
  }
  /* 기준일 다음 날부터 세어 n영업일 뒤 */
  function addBusinessDays(iso, n, holidays) {
    var dt = parseISO(iso);
    if (!dt) return '';
    var set = holidaySet(holidays);
    var left = Math.abs(round(n)), step = round(n) >= 0 ? 1 : -1, guard = 0;
    while (left > 0 && guard < 4000) {
      dt = new Date(dt.getTime() + step * 86400000);
      guard++;
      if (isBusinessDay(dt, set)) left--;
    }
    return dateToISO(dt);
  }
  function typeOf(id) { return TYPES[id] || TYPES.membership; }
  function reasonOf(id) { return REASONS[id] || REASONS.consumer; }

  /* ── 프리셋 5종 ──
     startOffset / endOffset / cancelOffset: 오늘 기준 일수. 음수가 과거 */
  var PRESETS = [
    {
      id: 'pt-price', label: 'PT 30회 정가 차감', sub: '5회 이용 후 1회 15만원 공제',
      note: 'PT 30회를 240만원(1회 8만원)에 끊고 5회 이용 후 해지했습니다. 센터는 정가 1회 15만원으로 75만원을 빼고 위약금 20%까지 붙여 114만원만 돌려준다고 합니다',
      v: {
        type: 'pt', total: 2400000, price: 4500000, totalCount: 30, usedCount: 5,
        startOffset: -98, cancelOffset: -14, reason: 'consumer',
        centerPenaltyPct: 20, centerPriceBasis: true, centerRefund: 1140000,
        centerFee: 0, centerGoods: 30000, refundPaid: false,
        goods: [{ label: '운동복', amount: 30000, used: true, listed: false }]
      }
    },
    {
      id: 'gym-refuse', label: '12개월 헬스권 환불 거부', sub: '특가 회원권이라 환불 불가',
      note: '12개월 회원권을 이벤트가 39만3천원에 결제하고 두 달 다녔습니다. 센터는 "특가 상품은 환불 불가, 양도만 가능"이라며 환불을 거부합니다',
      v: {
        type: 'membership', total: 393000, price: 1440000,
        startOffset: -62, endOffset: 302, cancelOffset: -2, holdDays: 0, bonusDays: 0,
        reason: 'consumer', centerPenaltyPct: 0, centerPriceBasis: false, centerRefund: 0,
        centerFee: 0, centerGoods: 0, refundPaid: false, goods: []
      }
    },
    {
      id: 'composite', label: '복합 사은품·카드수수료', sub: '회원권 6개월 + PT 20회',
      note: '회원권 6개월 42만원과 PT 20회 120만원을 함께 결제하고 회원권은 두 달, PT는 7회 이용했습니다. 센터가 홀딩 12일을 이용기간에 넣고 위약금 30%, 사은품 17만원, 카드수수료 10%까지 공제했습니다',
      v: {
        type: 'composite', mAmount: 420000, pAmount: 1200000, price: 0,
        startOffset: -80, endOffset: 102, cancelOffset: -12, holdDays: 12, bonusDays: 0,
        totalCount: 20, usedCount: 7, reason: 'consumer',
        centerPenaltyPct: 30, centerPriceBasis: false, centerRefund: 223640,
        centerFee: 162000, centerGoods: 170000, centerHoldIncluded: true, refundPaid: false,
        goods: [
          { label: '운동복', amount: 40000, used: true, listed: true },
          { label: '락커(사물함)', amount: 30000, used: false, listed: true },
          { label: 'OT(오리엔테이션)', amount: 100000, used: true, listed: false }
        ]
      }
    },
    {
      id: 'transfer', label: '양도만 제안·수수료 21만원', sub: '환불 거부 + 양도 수수료',
      note: '12개월 회원권 120만원을 결제하고 6개월 다녔습니다. 센터는 환불 대신 양도만 되고 양도 수수료 21만원을 내라고 합니다. 카드 재발급·등록 처리에 드는 비용은 1만원 수준입니다',
      v: {
        type: 'membership', total: 1200000, price: 0,
        startOffset: -183, endOffset: 181, cancelOffset: -3, reason: 'consumer',
        centerPenaltyPct: 0, centerPriceBasis: false, centerRefund: 0,
        centerFee: 0, centerGoods: 0, refundPaid: false,
        transferOnly: true, transferFee: 210000, transferCost: 10000, goods: []
      }
    },
    {
      id: 'fair', label: '기준대로 정산된 필라테스', sub: '실결제 기준 + 위약금 10%',
      note: '필라테스 그룹수업 24회를 36만원에 결제하고 6회 받은 뒤 해지했습니다. 센터가 결제한 금액 그대로 계산하고 위약금 10%만 떼서 23만4천원을 돌려줬습니다',
      v: {
        type: 'pt', total: 360000, price: 1320000, totalCount: 24, usedCount: 6,
        startOffset: -120, cancelOffset: -3, reason: 'consumer',
        centerPenaltyPct: 10, centerPriceBasis: false, centerRefund: 234000,
        centerFee: 0, centerGoods: 0, refundPaid: true, goods: []
      }
    }
  ];

  function presetInput(id, today) {
    var p = null;
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) p = PRESETS[i];
    if (!p) p = PRESETS[0];
    var t = today || todayISO();
    var v = p.v;
    var input = {
      preset: p.id, type: v.type, reason: v.reason || 'consumer',
      total: v.total || 0, price: v.price || 0,
      mAmount: v.mAmount || 0, pAmount: v.pAmount || 0,
      startDate: addDays(t, v.startOffset === undefined ? -90 : v.startOffset),
      endDate: v.endOffset === undefined ? '' : addDays(t, v.endOffset),
      cancelDate: addDays(t, v.cancelOffset === undefined ? -7 : v.cancelOffset),
      usedDays: '', holdDays: v.holdDays || 0, bonusDays: v.bonusDays || 0,
      totalCount: v.totalCount || 0, usedCount: v.usedCount || 0,
      centerRefund: v.centerRefund || 0, centerPenaltyPct: v.centerPenaltyPct || 0,
      centerPriceBasis: !!v.centerPriceBasis, centerGoods: v.centerGoods || 0, centerFee: v.centerFee || 0,
      centerHoldIncluded: !!v.centerHoldIncluded, centerBonusExcluded: !!v.centerBonusExcluded,
      refuse: v.centerRefund === 0 && !v.transferOnly,
      transferOnly: !!v.transferOnly, transferFee: v.transferFee || 0, transferCost: v.transferCost || 0,
      refundPaid: !!v.refundPaid,
      goods: (v.goods || []).map(function (g) {
        return { label: g.label, amount: g.amount, used: !!g.used, listed: !!g.listed };
      }),
      today: t
    };
    return input;
  }

  function todayISO() {
    var d = new Date();
    function p(n) { return n < 10 ? '0' + n : String(n); }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  /* ── 핵심 계산 ── */
  function compute(input) {
    input = input || {};
    var type = TYPES[input.type] ? input.type : 'membership';
    var T = TYPES[type];
    var reason = REASONS[input.reason] ? input.reason : 'consumer';
    var R = REASONS[reason];
    var today = input.today || todayISO();

    var startDate = input.startDate || '';
    var endDate = input.endDate || '';
    var cancelDate = input.cancelDate || '';
    var contractDays = (startDate && endDate) ? Math.max(0, daysInclusive(startDate, endDate)) : 0;
    var elapsed = (startDate && cancelDate) ? Math.max(0, daysInclusive(startDate, cancelDate)) : 0;
    var holdDays = Math.max(0, round(input.holdDays));
    var bonusDays = Math.max(0, round(input.bonusDays));
    if (contractDays > 0 && bonusDays >= contractDays) bonusDays = 0;

    /* 금액 */
    var mAmount = type === 'composite' ? Math.max(0, num(input.mAmount)) : (type === 'membership' ? Math.max(0, num(input.total)) : 0);
    var pAmount = type === 'composite' ? Math.max(0, num(input.pAmount)) : (type === 'pt' ? Math.max(0, num(input.total)) : 0);
    var total = mAmount + pAmount;
    var price = Math.max(0, num(input.price));

    /* 이용일수: 직접 입력이 있으면 그 값(휴회 반영된 값으로 본다), 없으면 경과일수 − 휴회일수 */
    var rawUsed = parseFloat(String(input.usedDays === undefined || input.usedDays === null ? '' : input.usedDays).replace(/[,\s]/g, ''));
    var usedDays = isFinite(rawUsed) && rawUsed >= 0 ? rawUsed : Math.max(0, elapsed - holdDays);
    if (contractDays > 0 && usedDays > contractDays) usedDays = contractDays;

    var totalCount = Math.max(0, round(input.totalCount));
    var usedCount = Math.max(0, round(input.usedCount));
    if (totalCount > 0 && usedCount > totalCount) usedCount = totalCount;

    /* 구성 요소 */
    var components = [];
    if (type === 'membership') {
      components.push({ kind: 'period', label: '회원권', amount: mAmount, units: contractDays, used: usedDays });
    } else if (type === 'pt') {
      components.push({ kind: 'count', label: 'PT', amount: pAmount, units: totalCount, used: usedCount });
    } else {
      components.push({ kind: 'period', label: '회원권', amount: mAmount, units: contractDays, used: usedDays });
      components.push({ kind: 'count', label: 'PT', amount: pAmount, units: totalCount, used: usedCount });
    }

    /* 센터 산정의 왜곡 — 항목별 기여분을 순서대로 누적해 합이 정확히 차액이 되게 한다 */
    var priceRatio = (input.centerPriceBasis && price > total && total > 0) ? price / total : 1;
    var holdIncluded = !!input.centerHoldIncluded;
    var bonusExcluded = !!input.centerBonusExcluded && bonusDays > 0;
    var aHold = 0, aBonus = 0, aPrice = 0;
    var legalUsed = 0, centerUsed = 0;
    var i, c;
    for (i = 0; i < components.length; i++) {
      c = components[i];
      if (!(c.units > 0) || !(c.amount > 0)) continue;
      var per = c.amount / c.units;
      var cur = per * c.used;
      legalUsed += cur;
      if (c.kind === 'period' && holdIncluded && holdDays > 0) {
        var step1 = per * (c.used + holdDays);
        aHold += step1 - cur;
        cur = step1;
      }
      if (c.kind === 'period' && bonusExcluded) {
        var per2 = c.amount / (c.units - bonusDays);
        var step2 = per2 * (c.used + (holdIncluded ? holdDays : 0));
        aBonus += step2 - cur;
        cur = step2;
      }
      if (priceRatio !== 1) {
        var step3 = cur * priceRatio;
        aPrice += step3 - cur;
        cur = step3;
      }
      centerUsed += cur;
    }

    /* 위약금·사은품·부대비용 */
    var cap = round(total * PENALTY_CAP);
    var penaltyPct = Math.max(0, num(input.centerPenaltyPct));
    var centerPenalty = round(total * penaltyPct / 100);
    var penaltyRow = R.penaltySign > 0 ? cap : -cap;   /* 양수 = 공제, 음수 = 배상 */
    var legalGoods = 0;
    var goodsList = [];
    var goods = input.goods || [];
    for (i = 0; i < goods.length; i++) {
      var g = goods[i] || {};
      var gAmt = Math.max(0, num(g.amount));
      var gDeduct = (R.goodsDeduct && !!g.used && !!g.listed) ? gAmt : 0;
      legalGoods += gDeduct;
      goodsList.push({
        label: g.label || '사은품', amount: gAmt, used: !!g.used, listed: !!g.listed, deduct: gDeduct,
        note: !R.goodsDeduct ? '사업자 귀책 — 공제 없음'
          : (!g.used ? '미사용·미개봉 — 반환으로 종결' : (!g.listed ? '계약서에 가액 없음 — 공제 불가' : '계약서 기재 가액 공제'))
      });
    }
    var centerGoods = Math.max(0, num(input.centerGoods));
    var centerFee = Math.max(0, num(input.centerFee));

    /* 센터 제시액 역산 */
    var claimed = clamp(num(input.centerRefund), 0, total);
    var composed = total - centerUsed - centerPenalty - centerGoods - centerFee;
    var unexplained = round(Math.max(0, composed - claimed));
    if (claimed > composed) unexplained = 0;

    /* 법정 정당 환불액 */
    var legalRefund = clamp(round(total - legalUsed - penaltyRow - legalGoods), 0, total);
    var diff = round(legalRefund - claimed);

    /* 지연배상금 — 해지 통지일 + 3영업일을 넘겨 환급이 늦어지면 */
    var refundPaid = !!input.refundPaid;
    var dueDate = cancelDate ? addBusinessDays(cancelDate, DELAY_BIZDAYS) : '';
    var delayDays = (dueDate && today) ? Math.max(0, daysBetween(dueDate, today)) : 0;
    var unpaid = Math.max(0, diff);
    var delayActive = !refundPaid && delayDays > 0 && unpaid > 0;
    var delayAmount = delayActive ? round(unpaid * DELAY_RATE * delayDays / 365) : 0;

    /* 양도 수수료 */
    var transferOnly = !!input.transferOnly;
    var transferFee = Math.max(0, num(input.transferFee));
    var transferCost = Math.max(0, num(input.transferCost));
    var transferOver = Math.max(0, transferFee - transferCost);

    /* 사은품 과다 공제·위약금 초과 등 분해 */
    var aPenalty = Math.max(0, centerPenalty - (R.penaltySign > 0 ? cap : -cap));
    var aGoods = Math.max(0, centerGoods - legalGoods);
    var aFee = centerFee;

    /* 항목별 기여분을 원 단위로 맞춰 합계가 차액과 정확히 같아지게 한다(단수 조정) */
    var attr = {
      hold: round(aHold), bonus: round(aBonus), price: round(aPrice),
      penalty: round(aPenalty), goods: round(aGoods), fee: round(aFee), unexplained: unexplained
    };
    var residual = diff - (attr.hold + attr.bonus + attr.price + attr.penalty + attr.goods + attr.fee + attr.unexplained);
    if (residual !== 0) {
      /* 단수 차이는 반올림 오차가 가장 큰 항목에 얹어 각 항목이 실제값에서 1원 안쪽을 유지하게 한다 */
      var exact = { hold: aHold, bonus: aBonus, price: aPrice, penalty: aPenalty, goods: aGoods, fee: aFee, unexplained: unexplained };
      var pick = null, best = -1;
      var order = ['unexplained', 'goods', 'penalty', 'fee', 'hold', 'bonus', 'price'];
      for (i = 0; i < order.length; i++) {
        var k = order[i];
        if (!(attr[k] > 0)) continue;
        var g = Math.abs(exact[k] - attr[k]);
        if (g > best) { best = g; pick = k; }
      }
      if (pick && attr[pick] + residual >= 0) attr[pick] += residual;
      else if (attr.unexplained + residual >= 0) attr.unexplained += residual;
    }

    var breakdown = [
      { key: 'total', label: '총계약대금', legal: total, center: total, note: '가입비·등록비 포함 실결제 금액' },
      { key: 'used', label: '실이용 대금', legal: round(legalUsed), center: round(centerUsed), note: T.basis },
      { key: 'penalty', label: penaltyRow >= 0 ? '위약금' : '배상(사업자 귀책)', legal: penaltyRow, center: centerPenalty, note: '총계약대금의 10% 한도' },
      { key: 'goods', label: '사은품·부가상품', legal: legalGoods, center: centerGoods, note: R.goodsDeduct ? '사용·계약서 기재분만' : '귀책이 사업자면 공제 없음' },
      { key: 'fee', label: '카드수수료·부가세', legal: 0, center: centerFee, note: '총액에 포함 — 별도 공제 불가' },
      { key: 'unexplained', label: claimed === 0 && legalRefund > 0 ? '지급 거부 금액' : '명시 안 된 추가 공제', legal: 0, center: attr.unexplained,
        note: claimed === 0 && legalRefund > 0 ? '산정 내역을 제시하지 않고 지급을 거부' : '산정 근거를 제시하지 않은 금액' }
    ];
    /* 각 행의 차액 = 센터 산정 − 법정 기준. 늘어난 공제는 환불액을 그만큼 깎는다 */
    breakdown[0].diff = 0;
    breakdown[1].diff = round(centerUsed - legalUsed);
    breakdown[2].diff = round(centerPenalty - penaltyRow);
    breakdown[3].diff = round(centerGoods - legalGoods);
    breakdown[4].diff = attr.fee;
    breakdown[5].diff = attr.unexplained;   /* 0 이면 표에서 숨긴다 */
    breakdown.push({ key: 'refund', label: '환불액', legal: legalRefund, center: claimed, diff: diff, note: '총계약대금 − 이용분 − 위약금 − 사은품' });

    var res = {
      version: VERSION,
      type: type, typeLabel: T.label, typeShort: T.short, unit: T.unit, basis: T.basis,
      reason: reason, reasonLabel: R.label, reasonNote: R.note,
      total: total, price: price, priceRatio: priceRatio,
      startDate: startDate, endDate: endDate, cancelDate: cancelDate,
      contractDays: contractDays, elapsedDays: elapsed, usedDays: usedDays,
      holdDays: holdDays, bonusDays: bonusDays,
      totalCount: totalCount, usedCount: usedCount,
      components: components,
      mAmount: mAmount, pAmount: pAmount,
      legalUsed: round(legalUsed), centerUsed: round(centerUsed),
      penaltyCap: cap, penaltyPct: penaltyPct,
      penaltyRow: penaltyRow, centerPenalty: centerPenalty,
      legalGoods: legalGoods, centerGoods: centerGoods, centerFee: centerFee,
      legalRefund: legalRefund, claimed: claimed,
      centerComposed: round(composed), unexplained: attr.unexplained,
      diff: diff,
      attribution: attr,
      transfer: {
        only: transferOnly, fee: transferFee, cost: transferCost, over: transferOver,
        cap: transferCost
      },
      delay: { dueDate: dueDate, days: delayDays, amount: delayAmount, active: delayActive, rate: DELAY_RATE, paid: refundPaid },
      claim: { unpaid: unpaid, delay: delayAmount, total: unpaid + delayAmount, transferOver: transferOver },
      goods: goodsList,
      breakdown: breakdown,
      centerFlags: {
        priceBasis: priceRatio !== 1, holdIncluded: holdIncluded, bonusExcluded: bonusExcluded,
        refuse: !!input.refuse || (claimed === 0 && legalRefund > 0), transferOnly: transferOnly
      }
    };
    res.usedText = usedText(res);
    res.checkSum = attr.hold + attr.bonus + attr.price + attr.penalty + attr.goods + attr.fee + attr.unexplained;
    return res;
  }

  function usedText(res) {
    if (res.type === 'pt') return res.usedCount + '회 / ' + res.totalCount + '회';
    if (res.type === 'composite') return '회원권 ' + res.usedDays + '일/' + res.contractDays + '일 · PT ' + res.usedCount + '회/' + res.totalCount + '회';
    return res.usedDays + '일 / ' + res.contractDays + '일';
  }

  /* ── 판정 ── */
  function judge(res) {
    var F = [];
    var A = res.attribution;
    var refuse = res.centerFlags.refuse && res.legalRefund > 0;
    var transferOnly = res.transfer.only;

    if (refuse) {
      F.push({
        key: 'refuse', level: 'urgent', amount: res.legalRefund,
        text: transferOnly ? '환불을 거부하고 양도만 제안했습니다'
          : (res.claimed === 0 ? '환불을 거부하고 있습니다 (제시액 0원)' : '환불액을 사실상 지급하지 않고 있습니다'),
        detail: '방문판매법 제31조에 따라 계약기간 중 언제든 해지할 수 있고, 같은 법 제52조에 따라 해지를 막거나 환불을 제한하는 약정은 효력이 없습니다'
      });
    }
    if (transferOnly && res.transfer.over > 0) {
      F.push({
        key: 'transfer_fee', level: 'bad', amount: res.transfer.over,
        text: '양도 수수료가 실비를 넘습니다 (' + fmt(res.transfer.fee) + '원)',
        detail: '체육시설법 제18조·시행령 제19조 제1호 — 양도·양수 비용은 실비 기준. 실비 ' + fmt(res.transfer.cost) + '원 대비 ' + fmt(res.transfer.over) + '원 초과'
      });
    }
    if (A.price > 0) {
      F.push({
        key: 'price_basis', level: 'bad', amount: A.price,
        text: '할인 전 정가로 이용료를 차감했습니다',
        detail: '방문판매법 제32조 제1항·소비자분쟁해결기준의 총이용금액은 계약 시 정한 실거래금액입니다. 공정위는 정가 기준 일할 공제를 약관 시정 대상으로 판단했습니다(2016년 스포애니 약관 건)'
      });
    }
    if (A.hold > 0) {
      F.push({
        key: 'hold_included', level: 'bad', amount: A.hold,
        text: '휴회(홀딩) 기간을 이용기간에 넣었습니다',
        detail: '휴회 기간은 이용한 기간이 아닙니다. 공정위 산정기준 제5조는 공급받은 단위로 정산하도록 하고, 휴회를 인정하지 않는 약관은 방문판매법 제52조에 따라 효력이 없습니다'
      });
    }
    if (A.bonus > 0) {
      F.push({
        key: 'bonus_excluded', level: 'bad', amount: A.bonus,
        text: '서비스(덤) 기간을 계약기간에서 뺐습니다',
        detail: '덤으로 준 기간도 계약기간에 포함됩니다. 계약기간에서 빼면 1일 단가가 올라가 공정위 산정기준 제5조의 공급 단위대금을 넘겨 떼게 됩니다'
      });
    }
    if (A.penalty > 0) {
      F.push({
        key: 'penalty_over', level: 'bad', amount: A.penalty,
        text: '위약금이 총계약대금의 10%를 넘습니다 (' + res.penaltyPct + '%)',
        detail: '방문판매법 제32조 제1항·공정위 산정기준 별표 — 헬스·피트니스업·요가·필라테스업 위약금 상한은 총계약대금의 10%. 총계약대금 ' + fmt(res.total) + '원 기준 ' + fmt(res.penaltyCap) + '원이 상한입니다'
      });
    }
    if (A.fee > 0) {
      F.push({
        key: 'fee_deduct', level: 'bad', amount: A.fee,
        text: '카드수수료·부가세를 별도로 공제했습니다',
        detail: '여신전문금융업법 제19조 제4항은 카드 가맹점이 수수료를 소비자에게 부담시키는 약정을 금지합니다. 부가세는 결제금액에 이미 포함된 금액입니다'
      });
    }
    if (A.goods > 0) {
      F.push({
        key: 'goods_over', level: 'bad', amount: A.goods,
        text: '사은품 공제가 기준을 넘습니다 (' + fmt(res.centerGoods) + '원)',
        detail: goodsDetail(res)
      });
    }
    if (A.unexplained > 0 && res.claimed > 0) {
      F.push({
        key: 'unexplained', level: 'bad', amount: A.unexplained,
        text: '산정 근거를 밝히지 않은 공제가 있습니다',
        detail: '방문판매법 제32조 제1항 — 센터가 제시한 금액이 스스로 밝힌 항목의 합계보다 ' + fmt(A.unexplained) + '원 적습니다. 항목별 내역을 요구하세요'
      });
    }
    if (res.delay.active) {
      F.push({
        key: 'delay', level: 'warn', amount: res.delay.amount,
        text: '환급이 3영업일을 넘겨 지연되고 있습니다',
        detail: res.delay.dueDate + '까지 환급해야 했고 ' + res.delay.days + '일 지났습니다. 지연일수만큼 연 15% 지연배상금을 함께 청구할 수 있습니다'
      });
    }

    if (!refuse) {
      if (A.price === 0) F.push({ key: 'ok_basis', level: 'ok', text: '실결제 금액을 기준으로 계산했습니다', detail: '총이용금액을 할인 전 정가가 아닌 결제 금액으로 잡았습니다' });
      if (A.penalty === 0 && res.penaltyRow > 0) F.push({ key: 'ok_penalty', level: 'ok', text: '위약금이 총계약대금의 10% 이내입니다', detail: '상한 ' + fmt(res.penaltyCap) + '원 · 적용 ' + fmt(res.centerPenalty) + '원' });
      if (A.goods === 0) F.push({ key: 'ok_goods', level: 'ok', text: '사은품 공제가 기준 안입니다', detail: res.goods.length ? '미사용·계약서 미기재 항목은 공제하지 않았습니다' : '공제한 사은품이 없습니다' });
      if (res.diff <= 0) F.push({ key: 'ok_refund', level: 'ok', text: '환불액이 법정 기준 이상입니다', detail: '정당 환불액 ' + fmt(res.legalRefund) + '원 · 센터 제시 ' + fmt(res.claimed) + '원' });
    }
    if (res.reason === 'center') {
      F.push({
        key: 'center_fault', level: 'warn', amount: res.penaltyCap,
        text: '사업자 귀책이라 위약금 대신 10% 배상을 청구할 수 있습니다',
        detail: '소비자분쟁해결기준 체육시설업 — 사업자 귀책 해제는 이용분을 뺀 금액에 총이용금액의 10%를 더해 반환'
      });
    }

    F.sort(function (a, b) {
      var rank = { urgent: 0, bad: 1, warn: 2, ok: 3 };
      var d = rank[a.level] - rank[b.level];
      return d !== 0 ? d : (b.amount || 0) - (a.amount || 0);
    });

    var level = 'ok';
    if (res.centerFlags.refuse && res.legalRefund > 0) level = 'urgent';
    else if (res.transfer.only) level = 'urgent';
    else if (res.diff > 0) {
      var hard = A.price + A.hold + A.bonus + A.penalty + A.fee + A.goods + A.unexplained;
      level = (hard > 0 && res.diff >= res.total * 0.01) || res.diff >= res.total * 0.05 ? 'bad' : 'warn';
    } else if (res.delay.active) level = 'warn';
    else level = 'ok';

    return {
      level: level, label: LEVEL_LABEL[level], findings: F,
      badCount: F.filter(function (f) { return f.level === 'bad'; }).length,
      urgentCount: F.filter(function (f) { return f.level === 'urgent'; }).length,
      warnCount: F.filter(function (f) { return f.level === 'warn'; }).length
    };
  }

  function goodsDetail(res) {
    var parts = [];
    for (var i = 0; i < res.goods.length; i++) {
      var g = res.goods[i];
      parts.push(g.label + ' ' + fmt(g.amount) + '원(' + g.note + ')');
    }
    if (!parts.length) parts.push('계약서에 적힌 사은품 가액이 없으면 공제할 수 없습니다');
    return '소비자분쟁해결기준 체육시설업 — 사은품은 미사용이면 반환, 사용했으면 동종 상품이나 계약서 기재 가액으로 정산합니다. ' + parts.join(' · ');
  }

  /* ── 문구 생성 ── */
  function reasonLine(res) {
    if (res.reason === 'center') return '· 사업자 귀책 배상(총이용금액의 10%): ' + fmt(res.penaltyCap) + '원 (환불액에 가산)';
    return '· 위약금(총계약대금의 10%): ' + fmt(res.penaltyCap) + '원';
  }

  function requestText(input, res, j) {
    var center = (input && input.centerName) ? input.centerName : '센터';
    var L = [];
    L.push('[정산 요청] ' + center + ' ' + res.typeShort + ' 계약 중도 해지');
    L.push('');
    L.push('안녕하세요, 담당자님. ' + (res.startDate || '계약일') + '에 결제한 ' + res.typeShort + ' 계약을 ' + (res.cancelDate || '해지 통보일') + '자로 중도 해지 요청드립니다.');
    L.push('아래 기준으로 정산 부탁드립니다.');
    L.push('');
    L.push('· 결제금액(가입비 포함): ' + fmt(res.total) + '원');
    L.push('· 해지일까지 이용분(' + res.usedText + '): ' + fmt(res.legalUsed) + '원');
    L.push(reasonLine(res));
    if (res.legalGoods > 0) L.push('· 사은품 공제: ' + fmt(res.legalGoods) + '원');
    L.push('· 정당 환불액: ' + fmt(res.legalRefund) + '원');
    if (res.claimed > 0) {
      L.push('');
      L.push('현재 안내받은 금액은 ' + fmt(res.claimed) + '원으로, 정당 환불액보다 ' + fmt(Math.max(0, res.diff)) + '원 적습니다.');
    } else if (res.centerFlags.refuse) {
      L.push('');
      L.push('현재 환불이 어렵다는 안내를 받았습니다. 계속거래는 계약기간 중 언제든 해지할 수 있고, 환불을 막는 약정은 효력이 없습니다.');
    }
    var tags = [];
    if (res.attribution.price > 0) tags.push('할인 전 정가 기준 차감(' + fmt(res.attribution.price) + '원)');
    if (res.attribution.penalty > 0) tags.push('위약금 ' + res.penaltyPct + '%(' + fmt(res.attribution.penalty) + '원 초과)');
    if (res.attribution.goods > 0) tags.push('사은품 과다 공제(' + fmt(res.attribution.goods) + '원)');
    if (res.attribution.fee > 0) tags.push('카드수수료·부가세 공제(' + fmt(res.attribution.fee) + '원)');
    if (res.attribution.hold > 0) tags.push('휴회 기간 산입(' + fmt(res.attribution.hold) + '원)');
    if (res.attribution.bonus > 0) tags.push('서비스 기간 제외(' + fmt(res.attribution.bonus) + '원)');
    if (res.attribution.unexplained > 0) tags.push('근거 없는 공제(' + fmt(res.attribution.unexplained) + '원)');
    if (tags.length) L.push('차액이 생긴 항목은 ' + tags.join(', ') + '입니다.');
    if (res.transfer.only) {
      L.push('');
      L.push('환불 대신 양도만 가능하다고 하셨는데, 방문판매법 제31조에 따라 해지는 언제든 가능하고 양도를 조건으로 달 수 없습니다. 양도 수수료도 체육시설법 시행령 제19조에 따라 실비(' + fmt(res.transfer.cost) + '원)를 넘을 수 없습니다.');
    }
    L.push('');
    L.push('근거는 방문판매법 제31조·제32조·제52조, 공정거래위원회 「계속거래 등의 해지·해제에 따른 위약금 및 대금의 환급에 관한 산정기준」 제5조와 별표, 소비자분쟁해결기준 체육시설업입니다. 총이용금액은 실제 결제금액이고 위약금 상한은 총계약대금의 10%입니다.');
    if (res.delay.active) {
      L.push('환급이 ' + res.delay.dueDate + '까지였고 지금 ' + res.delay.days + '일 지났습니다. 방문판매법 제32조 제3항에 따라 지연배상금 ' + fmt(res.delay.amount) + '원도 함께 청구합니다.');
    }
    L.push('');
    L.push('3영업일 안에 ' + fmt(res.legalRefund) + '원 환급 부탁드립니다. 산정 근거가 다르시면 항목별 내역을 문자로 보내주세요. 연락 주시면 바로 정리해 다시 말씀드리겠습니다.');
    return L.join('\n');
  }

  function noticeText(input, res, j) {
    var center = (input && input.centerName) ? input.centerName : '○○ 피트니스';
    var L = [];
    L.push('내용증명 요약 (발송 전 사실관계 확인용)');
    L.push('');
    L.push('수신: ' + center + ' 대표 귀하');
    L.push('제목: ' + res.typeLabel + ' 이용계약 해지 및 대금 환급 요구');
    L.push('');
    L.push('1. 계약 내용');
    L.push('   - 계약일: ' + (res.startDate || '—') + ' / 종결일: ' + (res.endDate || '횟수 소진 시') + ' / 해지 통지: ' + (res.cancelDate || '—'));
    L.push('   - 계약 유형: ' + res.typeLabel + ' (' + res.usedText + ')');
    L.push('   - 결제금액: ' + fmt(res.total) + '원');
    L.push('');
    L.push('2. 해지 및 환급 요구');
    L.push('   - 방문판매법 제31조에 따라 계약기간 중 언제든 해지할 수 있습니다.');
    L.push('   - 같은 법 제32조 제1항은 해지로 발생하는 손실을 현저하게 초과하는 위약금을 금지하고, 제52조는 이에 반해 소비자에게 불리한 약정의 효력을 부정합니다.');
    L.push('');
    L.push('3. 정당 환불액 산정');
    L.push('   - 총계약대금: ' + fmt(res.total) + '원');
    L.push('   - 실이용 대금: ' + fmt(res.legalUsed) + '원 (' + res.usedText + ')');
    L.push('   - 위약금: ' + (res.reason === 'center' ? '+' : '-') + fmt(res.penaltyCap) + '원 (' + (res.reason === 'center' ? '사업자 귀책 배상' : '총계약대금의 10% 상한') + ')');
    L.push('   - 사은품 공제: ' + fmt(res.legalGoods) + '원');
    L.push('   - 환불 요구액: ' + fmt(res.legalRefund) + '원');
    if (res.diff > 0) L.push('   - 귀사가 안내한 ' + fmt(res.claimed) + '원과의 차액: ' + fmt(res.diff) + '원');
    L.push('');
    L.push('4. 요구 사항');
    L.push('   - 위 금액을 3영업일 이내에 환급해 주십시오. 기한을 넘기면 지연배상금이 가산됩니다(방문판매법 제32조 제3항, 체육시설법 시행령 제21조의3).');
    L.push('   - 산정 근거가 다르면 항목별 계산 내역과 근거 조항을 서면으로 회신해 주십시오.');
    L.push('');
    L.push('5. 향후 절차');
    L.push('   - 위 기한까지 정산이 없으면 한국소비자원 피해구제 신청, 관할 지자체 체육시설업 신고 확인, 소액사건심판 청구를 진행합니다.');
    L.push('');
    L.push('※ 이 요약은 발송 전 사실관계를 정리한 참고 자료입니다. 실제 내용증명은 우체국 내용증명 우편으로 발송하고, 계약서·결제 영수증·해지 통보 기록을 함께 보관하세요.');
    return L.join('\n');
  }

  function consumerReportText(input, res, j) {
    var L = [];
    L.push('[한국소비자원 피해구제 신청 요약]');
    L.push('· 신청 이유: 계약해지·위약금 (방문판매법 제31조·제32조)');
    L.push('· 사업자: ' + ((input && input.centerName) || '○○ 피트니스'));
    L.push('· 계약: ' + res.startDate + ' ~ ' + (res.endDate || '횟수 소진 시') + ' · ' + res.typeLabel + ' · ' + fmt(res.total) + '원 결제');
    L.push('· 해지 요청: ' + res.cancelDate + ' (이용 ' + res.usedText + ')');
    L.push('· 피해 내용: 법정 환불액 ' + fmt(res.legalRefund) + '원 중 ' + fmt(res.claimed) + '원만 제시, 차액 ' + fmt(Math.max(0, res.diff)) + '원 미지급');
    if (res.transfer.only) L.push('· 특이 사항: 환불 거부, 양도만 제안(수수료 ' + fmt(res.transfer.fee) + '원)');
    if (res.delay.active) L.push('· 지연: ' + res.delay.dueDate + ' 기한 경과 ' + res.delay.days + '일, 지연배상금 ' + fmt(res.delay.amount) + '원');
    L.push('· 요구 금액: ' + fmt(res.claim.total) + '원 (환불 차액 + 지연배상금)');
    L.push('');
    L.push('첨부 서류: 계약서, 결제 영수증(카드 전표), 해지 요청 문자·카카오톡 캡처, 센터 정산 안내 내용, 이 정산표');
    return L.join('\n');
  }

  function summaryText(input, res, j) {
    var L = [];
    L.push('[GymRefund Guard] ' + res.typeLabel + ' 정산 검증');
    L.push('계약 ' + res.startDate + ' ~ ' + (res.endDate || '횟수') + ' · 해지 ' + res.cancelDate + ' · ' + res.usedText);
    L.push('결제 ' + fmt(res.total) + '원 / 정당 환불 ' + fmt(res.legalRefund) + '원 / 센터 제시 ' + fmt(res.claimed) + '원 / 차액 ' + signed(res.diff) + '원');
    L.push('위약금 상한 ' + fmt(res.penaltyCap) + '원(10%) · 실이용 대금 ' + fmt(res.legalUsed) + '원 · 사은품 공제 ' + fmt(res.legalGoods) + '원');
    L.push('판정: ' + j.label + ' (' + res.reasonLabel + ')');
    var bads = j.findings.filter(function (f) { return f.level !== 'ok'; });
    if (bads.length) {
      L.push('주요 지적:');
      for (var i = 0; i < bads.length; i++) {
        L.push('- ' + bads[i].text + (bads[i].amount ? ' (' + fmt(bads[i].amount) + '원)' : ''));
      }
    }
    if (res.claim.total > 0) L.push('청구 가능액 ' + fmt(res.claim.total) + '원 (환불 차액 ' + fmt(res.claim.unpaid) + ' + 지연배상금 ' + fmt(res.claim.delay) + ')');
    L.push('※ 공정위 소비자분쟁해결기준·방문판매법 일반 기준을 참고한 시뮬레이션이며 법률 자문이 아닙니다');
    return L.join('\n');
  }

  return {
    VERSION: VERSION,
    PENALTY_CAP: PENALTY_CAP, DELAY_RATE: DELAY_RATE, DELAY_BIZDAYS: DELAY_BIZDAYS,
    TYPES: TYPES, REASONS: REASONS, LEVEL_LABEL: LEVEL_LABEL,
    HOLIDAYS: HOLIDAYS, PRESETS: PRESETS, GOODS_SUGGEST: GOODS_SUGGEST,
    num: num, clamp: clamp, fmt: fmt, signed: signed, typeOf: typeOf, reasonOf: reasonOf,
    parseISO: parseISO, isoToDate: isoToDate, dateToISO: dateToISO, addDays: addDays,
    daysBetween: daysBetween, daysInclusive: daysInclusive,
    addBusinessDays: addBusinessDays, holidaySet: holidaySet,
    todayISO: todayISO, presetInput: presetInput,
    compute: compute, judge: judge,
    requestText: requestText, noticeText: noticeText,
    consumerReportText: consumerReportText, summaryText: summaryText
  };
});
