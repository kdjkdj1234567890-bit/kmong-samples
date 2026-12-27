/* BrokerFee Guard — 부동산 중개보수 법정 상한 검증 엔진
   브라우저와 QuickJS 양쪽에서 동작하는 순수 로직 (서버 전송 없음)

   기준 (2026-12-28 웹 확인 · 시점·시·도 조례에 따라 달라질 수 있음 — 화면에서 모두 고칠 수 있음)
   · 주택 중개보수 상한: 「공인중개사법 시행규칙」 제20조 제1항 · 별표 1 (2021. 10. 19. 신설, 2026. 8. 28. 시행본 동일)
     - 매매·교환: 5천만원 미만 0.6%(한도 25만원) / 5천만~2억 미만 0.5%(한도 80만원) /
                  2억~9억 미만 0.4% / 9억~12억 미만 0.5% / 12억~15억 미만 0.6% / 15억 이상 0.7%
     - 임대차 등(전세·월세): 5천만원 미만 0.5%(한도 20만원) / 5천만~1억 미만 0.4%(한도 30만원) /
                  1억~6억 미만 0.3% / 6억~12억 미만 0.4% / 12억~15억 미만 0.5% / 15억 이상 0.6%
     - 한도액은 거래금액 × 상한요율 금액과 한도액 중 적은 금액 (시·도 조례도 같은 표를 준용)
     - 상한은 중개의뢰인 쌍방으로부터 각각 받되 그 일방으로부터 받을 수 있는 한도 (제20조 제1항)
   · 주택 외 중개보수: 「공인중개사법 시행규칙」 제20조 제4항
     - 전용면적 85㎡ 이하 + 상·하수도 시설이 갖춘 전용입식 부엌·전용수세식 화장실·목욕시설을 갖춘 오피스텔:
       매매·교환 0.5% / 임대차 0.4% (별표 2, 한도액 없음)
     - 그 외(상가·토지·업무용 오피스텔·85㎡ 초과 오피스텔): 거래금액의 0.9% 이내에서 협의
       (개업공인중개사가 정해 게시한 상한요율 이하 — 제20조 제7항)
   · 거래금액 계산: 「공인중개사법 시행규칙」 제20조 제5항
     - 월세: 보증금 + 월차임 × 100, 이 합계가 5천만원 미만이면 보증금 + 월차임 × 70
     - 교환: 교환대상 중 거래금액이 큰 중개대상물의 가액
     - 건축물 중 주택 면적이 1/2 이상이면 주택 요율, 1/2 미만이면 주택 외 요율 (제20조 제6항)
   · 부가가치세: 중개보수는 과세 대상 (부가세 제외 금액이 법정 중개보수)
     - 일반과세자: 중개보수 × 10% 별도 (세금계산서)
     - 간이과세자: 업종별 부가가치율 40% × 10% = 4% 상당 (사전 약정 시 별도 청구 가능)
       · 연 매출 4,800만원 미만 간이과세자는 납부의무 면제·세금계산서 발급 불가
       · 국토교통부 2026 유권해석: 간이과세자가 일반과세율 10%를 징수하면 초과보수 금지 위반
     - 법제처 15-0523: 부가세를 제외한 금액이 법정 중개보수를 넘지 않으면 제33조 위반 아님
   · 초과보수 금지: 「공인중개사법」 제33조 제1항 제3호 → 제49조 제1항 제10호 (1년 이하 징역 또는 1천만원 이하 벌금)
     · 자격정지(제36조)·등록취소(제38조) 사유
   · 중개사 고의·과실로 거래가 무효·취소·해제된 경우 중개보수 지급하지 않음 (법 제32조 제1항 단서)
   · 손해배상책임 보장: 법 제30조 제3항 · 시행령 제24조 — 법인 4억원(분사무소마다 2억원 추가), 개인 2억원 이상
     보증보험·공제·공탁 가입 의무, 중개 완성 시 보장금액·보증기관·보장기간 설명 및 증서 교부 (제30조 제5항)
   · 중개보수 지급 시기: 거래대금 지급 완료일 (시행령 제27조의2), 현금영수증 의무발행업종(10만원 이상)
   · 판정: 견적 공급가액 ÷ 법정 상한
     - 90% 이하 → 적정 · 90% 초과 100% 이하 → 주의(한도 근접) · 100% 초과 → 과다청구 의심

   숫자는 모두 참고용 시뮬레이션이며 법률·세무 자문이 아니다. */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BFG = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';
  var EPS = 1e-9;
  var MAX_SLOTS = 8;
  var RATIO_GOOD = 0.90;        /* 법정 상한의 90% 이하 → 적정 */
  var RATIO_CAP = 1.00;         /* 90% 초과 ~ 100% → 주의(한도 근접) · 100% 초과 → 과다청구 의심 */
  var MONTHLY_MULT = 100;       /* 월세 환산 배수 */
  var MONTHLY_MULT_SMALL = 70;  /* 환산보증금 5천만원 미만일 때 배수 */
  var SMALL_THRESHOLD = 50000000;
  var VAT_GENERAL = 0.10;
  var VAT_SIMPLE = 0.04;
  var OFFICETEL_MAX_M2 = 85;
  var COVERAGE_MIN_PERSON = 200000000;  /* 시행령 제24조 — 개인 2억원 이상 */
  var COVERAGE_MIN_CORP = 400000000;    /* 시행령 제24조 — 법인 4억원 이상 */
  var COVERAGE_MIN_BRANCH = 200000000;  /* 분사무소마다 2억원 추가 */
  var MAX_PRICE = 1e13;         /* 거래금액 상한 10조원 */
  var MAX_RENT = 1e9;           /* 월세 상한 10억원 */
  var MAX_QUOTE = 1e11;         /* 견적 상한 1,000억원 */
  var MAX_EXTRA = 1e10;         /* 실비 상한 100억원 */
  var MAX_COVERAGE = 1e12;
  var MAX_DAMAGE = 1e12;
  var DEFAULT_COVERAGE_PERSON = COVERAGE_MIN_PERSON;
  var DEFAULT_COVERAGE_CORP = COVERAGE_MIN_CORP;
  var TYPES_UNKNOWN_INDEX = 2;

  /* 주택 매매·교환 상한요율 (시행규칙 별표 1) */
  var HOUSE_SALE_BRACKETS = [
    { id: 'sale-1', min: 0, max: 50000000, rate: 0.006, capAmount: 250000, label: '5천만원 미만' },
    { id: 'sale-2', min: 50000000, max: 200000000, rate: 0.005, capAmount: 800000, label: '5천만원 이상 2억원 미만' },
    { id: 'sale-3', min: 200000000, max: 900000000, rate: 0.004, capAmount: null, label: '2억원 이상 9억원 미만' },
    { id: 'sale-4', min: 900000000, max: 1200000000, rate: 0.005, capAmount: null, label: '9억원 이상 12억원 미만' },
    { id: 'sale-5', min: 1200000000, max: 1500000000, rate: 0.006, capAmount: null, label: '12억원 이상 15억원 미만' },
    { id: 'sale-6', min: 1500000000, max: null, rate: 0.007, capAmount: null, label: '15억원 이상' }
  ];

  /* 주택 임대차(전세·월세) 상한요율 (시행규칙 별표 1) */
  var HOUSE_RENT_BRACKETS = [
    { id: 'rent-1', min: 0, max: 50000000, rate: 0.005, capAmount: 200000, label: '5천만원 미만' },
    { id: 'rent-2', min: 50000000, max: 100000000, rate: 0.004, capAmount: 300000, label: '5천만원 이상 1억원 미만' },
    { id: 'rent-3', min: 100000000, max: 600000000, rate: 0.003, capAmount: null, label: '1억원 이상 6억원 미만' },
    { id: 'rent-4', min: 600000000, max: 1200000000, rate: 0.004, capAmount: null, label: '6억원 이상 12억원 미만' },
    { id: 'rent-5', min: 1200000000, max: 1500000000, rate: 0.005, capAmount: null, label: '12억원 이상 15억원 미만' },
    { id: 'rent-6', min: 1500000000, max: null, rate: 0.006, capAmount: null, label: '15억원 이상' }
  ];

  /* 주거용 오피스텔 요율 (시행규칙 별표 2) */
  var OFFICETEL_RATES = { sale: 0.005, rent: 0.004 };
  /* 주택 외 요율 (시행규칙 제20조 제4항 제2호) */
  var OTHER_RATE = 0.009;

  var PROPERTY_TYPES = [
    { id: 'house', short: '주택', label: '주택 (아파트·단독·연립·다세대·빌라 등)',
      note: '공인중개사법 시행규칙 별표 1 — 거래금액 구간별 상한요율과 한도액(25만·80만·20만·30만원)' },
    { id: 'officetel', short: '주거용 오피스텔', label: '주거용 오피스텔 (전용 85㎡ 이하 · 부엌·욕실·목욕시설)',
      note: '공인중개사법 시행규칙 별표 2 — 매매·교환 0.5% / 임대차 0.4% (한도액 없음)' },
    { id: 'other', short: '주택 외', label: '주택 외 (상가·토지·업무용 오피스텔·85㎡ 초과)',
      note: '공인중개사법 시행규칙 제20조 제4항 제2호 — 거래금액의 0.9% 이내 협의 (사무소 게시 상한요율 이하)' }
  ];

  var DEAL_TYPES = [
    { id: 'sale', short: '매매·교환', label: '매매·교환 (교환은 큰 쪽 가액)' },
    { id: 'jeonse', short: '전세', label: '전세' },
    { id: 'monthly', short: '월세', label: '월세 (환산보증금 적용)' }
  ];

  var TAX_TYPES = [
    { id: 'general', short: '일반과세자 10%', label: '일반과세자 — 부가세 10% 별도', vatRate: VAT_GENERAL,
      note: '중개보수 외 부가세 10% 별도 · 세금계산서 발급' },
    { id: 'simple', short: '간이과세자 4%', label: '간이과세자 — 부가세 4% 상당 (부가가치율 40%)', vatRate: VAT_SIMPLE,
      note: '부가세 = 공급대가 × 부가가치율 40% × 10% 상당 · 사전 약정 시 별도 청구 가능 · 10% 요구 시 초과보수 위반' },
    { id: 'unknown', short: '면세·모름', label: '면세·모름 — 판정은 부가세 제외 금액', vatRate: 0,
      note: '부가세 제외 중개보수로만 판정 · 홈택스 사업자등록상태조회로 과세 유형 확인' }
  ];

  var BROKER_FORMS = [
    { id: 'person', short: '개인', label: '개인 개업공인중개사 — 보장 2억원 이상', min: COVERAGE_MIN_PERSON, def: DEFAULT_COVERAGE_PERSON },
    { id: 'corp', short: '법인', label: '법인 — 보장 4억원 이상 (분사무소마다 2억원 추가)', min: COVERAGE_MIN_CORP, def: DEFAULT_COVERAGE_CORP }
  ];

  /* 요율 기준표 행 (화면 표 · 테스트용) */
  var RATE_ROWS = [
    { id: 'sale-1', property: 'house', deal: '매매·교환', amount: '5천만원 미만', rate: '0.6%', cap: '250,000원', note: '요율 금액과 한도액 중 적은 금액' },
    { id: 'sale-2', property: 'house', deal: '매매·교환', amount: '5천만원 이상 2억원 미만', rate: '0.5%', cap: '800,000원', note: '요율 금액과 한도액 중 적은 금액' },
    { id: 'sale-3', property: 'house', deal: '매매·교환', amount: '2억원 이상 9억원 미만', rate: '0.4%', cap: '없음', note: '한도액 없음' },
    { id: 'sale-4', property: 'house', deal: '매매·교환', amount: '9억원 이상 12억원 미만', rate: '0.5%', cap: '없음', note: '한도액 없음' },
    { id: 'sale-5', property: 'house', deal: '매매·교환', amount: '12억원 이상 15억원 미만', rate: '0.6%', cap: '없음', note: '한도액 없음' },
    { id: 'sale-6', property: 'house', deal: '매매·교환', amount: '15억원 이상', rate: '0.7%', cap: '없음', note: '한도액 없음' },
    { id: 'rent-1', property: 'house', deal: '임대차 등', amount: '5천만원 미만', rate: '0.5%', cap: '200,000원', note: '요율 금액과 한도액 중 적은 금액' },
    { id: 'rent-2', property: 'house', deal: '임대차 등', amount: '5천만원 이상 1억원 미만', rate: '0.4%', cap: '300,000원', note: '요율 금액과 한도액 중 적은 금액' },
    { id: 'rent-3', property: 'house', deal: '임대차 등', amount: '1억원 이상 6억원 미만', rate: '0.3%', cap: '없음', note: '한도액 없음' },
    { id: 'rent-4', property: 'house', deal: '임대차 등', amount: '6억원 이상 12억원 미만', rate: '0.4%', cap: '없음', note: '한도액 없음' },
    { id: 'rent-5', property: 'house', deal: '임대차 등', amount: '12억원 이상 15억원 미만', rate: '0.5%', cap: '없음', note: '한도액 없음' },
    { id: 'rent-6', property: 'house', deal: '임대차 등', amount: '15억원 이상', rate: '0.6%', cap: '없음', note: '한도액 없음' },
    { id: 'off-sale', property: 'officetel', deal: '매매·교환', amount: '거래금액', rate: '0.5%', cap: '없음', note: '전용 85㎡ 이하 + 전용입식 부엌·전용수세식 화장실·목욕시설' },
    { id: 'off-rent', property: 'officetel', deal: '임대차 등', amount: '거래금액', rate: '0.4%', cap: '없음', note: '전용 85㎡ 이하 + 전용입식 부엌·전용수세식 화장실·목욕시설' },
    { id: 'other', property: 'other', deal: '매매·교환·임대차', amount: '거래금액', rate: '0.9% 이내 협의', cap: '없음', note: '상가·토지·업무용·85㎡ 초과 오피스텔 · 사무소 게시 상한요율 이하' }
  ];

  var PRESETS = [
    { id: 'fair', label: '아파트 매매 5억', sub: '적정 · 상한의 85.0%',
      note: '주택 매매 5억원 · 2억~9억 구간 0.4% · 한도액 없음 → 법정 상한 2,000,000원 · 일반과세자(부가세 10% 별도) 견적 1,700,000원 → 상한의 85.0% 적정',
      input: { name: '래미안 아파트 매매 5억', property: 'house', dealType: 'sale', price: 500000000, deposit: 0, monthlyRent: 0,
        taxType: 'general', quote: 1700000, quoteVatMode: 'excluded', parties: 'both', extraFee: 0,
        brokerForm: 'person', coverage: 200000000, damage: 0, brokerFault: false } },
    { id: 'caution', label: '주거용 오피스텔 전세 2억', sub: '주의 · 상한의 95.0%',
      note: '주거용 오피스텔 전세 2억원 · 임대차 0.4% → 법정 상한 800,000원 · 간이과세자(부가세 4% 상당) 견적 760,000원 → 상한의 95.0% 한도 근접 주의',
      input: { name: '주거용 오피스텔 전세 2억', property: 'officetel', dealType: 'jeonse', price: 200000000, deposit: 0, monthlyRent: 0,
        taxType: 'simple', quote: 760000, quoteVatMode: 'excluded', parties: 'both', extraFee: 0,
        brokerForm: 'person', coverage: 200000000, damage: 0, brokerFault: false } },
    { id: 'over', label: '원룸 월세 500/40', sub: '과다청구 의심 · 상한의 151.5%',
      note: '원룸 월세 보증금 500만·월 40만 → ×100 합계 4,500만 < 5천만이라 70배 적용 → 거래금액 3,300만 · 0.5% = 165,000원(한도 20만원 이하) · 일반과세자 견적 250,000원 → 상한의 151.5% 과다청구 의심',
      input: { name: '원룸 월세 보증금 500만·월 40만', property: 'house', dealType: 'monthly', price: 0, deposit: 5000000, monthlyRent: 400000,
        taxType: 'general', quote: 250000, quoteVatMode: 'excluded', parties: 'both', extraFee: 0,
        brokerForm: 'person', coverage: 200000000, damage: 0, brokerFault: false } }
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
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function round(v) { return Math.round(v + (v >= 0 ? 1e-9 : -1e-9)); }
  function round1(v) { return Math.round((v + (v >= 0 ? 1e-9 : -1e-9)) * 10) / 10; }
  function floor(v) { return Math.floor(v + 1e-9); }
  function fmt(v) {
    var n = round(Number(v) || 0);
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function fmtDec(v, d) {
    var n = Number(v) || 0;
    var s = n.toFixed(d == null ? 1 : d);
    var parts = s.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts.join('.');
  }
  function pct(v, d) {
    if (!isFinite(v)) return '—';
    return fmtDec(v * 100, d == null ? 1 : d) + '%';
  }
  function signed(v) {
    var n = round(Number(v) || 0);
    return (n > 0 ? '+' : '') + fmt(n);
  }
  function todayISO() {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function byId(list, id, fallback) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return fallback === undefined ? list[0] : fallback;
  }
  function propertyById(id) { return byId(PROPERTY_TYPES, id, PROPERTY_TYPES[0]); }
  function dealTypeById(id) { return byId(DEAL_TYPES, id, DEAL_TYPES[0]); }
  function taxById(id) { return byId(TAX_TYPES, id, TAX_TYPES[TYPES_UNKNOWN_INDEX]); }
  function brokerFormById(id) { return byId(BROKER_FORMS, id, BROKER_FORMS[0]); }
  function presetById(id) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) return PRESETS[i];
    return null;
  }
  function presetInput(id) {
    var p = presetById(id) || PRESETS[0];
    var o = {};
    Object.keys(p.input).forEach(function (k) { o[k] = p.input[k]; });
    return o;
  }

  /* ── 월세 환산보증금 (시행규칙 제20조 제5항 제1호) ── */
  function monthlyConvert(deposit, monthlyRent) {
    var d = Math.max(0, num(deposit));
    var r = Math.max(0, num(monthlyRent));
    var base = d + r * MONTHLY_MULT;
    var small = r > 0 && base < SMALL_THRESHOLD - EPS;   /* 차임이 있고 합계가 5천만원 미만일 때만 70배 · 정확히 5천만원이면 100배 유지 */
    var mult = small ? MONTHLY_MULT_SMALL : MONTHLY_MULT;
    var amount = d + r * mult;
    return {
      deposit: d, monthlyRent: r, base100: base, threshold: SMALL_THRESHOLD,
      small: small, mult: mult, amount: amount
    };
  }

  /* ── 구간 조회 ── */
  function houseBracket(kind, amount) {
    var list = kind === 'sale' ? HOUSE_SALE_BRACKETS : HOUSE_RENT_BRACKETS;
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      var lo = amount >= b.min - EPS;
      var hi = b.max == null || amount < b.max - EPS;
      if (lo && hi) return b;
    }
    return list[list.length - 1];
  }
  function bracketFor(propertyId, dealType, dealAmount) {
    var kind = dealType === 'sale' ? 'sale' : 'rent';   /* 전세·월세 모두 임대차 등 */
    var amt = Math.max(0, num(dealAmount));
    if (propertyId === 'officetel') {
      var r = kind === 'sale' ? OFFICETEL_RATES.sale : OFFICETEL_RATES.rent;
      return {
        id: kind === 'sale' ? 'off-sale' : 'off-rent', property: 'officetel', kind: kind,
        rate: r, capAmount: null,
        label: kind === 'sale' ? '주거용 오피스텔 매매·교환' : '주거용 오피스텔 임대차 등',
        bracketLabel: '전용 85㎡ 이하 + 부엌·욕실·목욕시설 (한도액 없음)'
      };
    }
    if (propertyId === 'other') {
      return {
        id: 'other', property: 'other', kind: kind,
        rate: OTHER_RATE, capAmount: null,
        label: kind === 'sale' ? '주택 외 매매·교환' : '주택 외 임대차 등',
        bracketLabel: '0.9% 이내 협의 (사무소 게시 상한요율 이하)'
      };
    }
    var b = houseBracket(kind, amt);
    return {
      id: b.id, property: 'house', kind: kind,
      rate: b.rate, capAmount: b.capAmount,
      label: (kind === 'sale' ? '주택 매매·교환 ' : '주택 임대차 등 ') + b.label,
      bracketLabel: b.label, min: b.min, max: b.max
    };
  }

  /* ── 정규화 ── */
  function normalize(input) {
    var d = input || {};
    var flags = { clamped: [] };
    var t = function (x) { return String(x == null ? '' : x).trim(); };
    var cl = function (v, lo, hi, name) {
      var n = num(v);
      if (!isFinite(n)) n = 0;
      if (n < lo) { n = lo; flags.clamped.push(name); }
      if (n > hi) { n = hi; flags.clamped.push(name); }
      return n;
    };
    var property = t(d.property) || 'house';
    if (!/^(house|officetel|other)$/.test(property)) { property = 'house'; flags.clamped.push('property'); }
    var dealType = t(d.dealType) || 'sale';
    if (!/^(sale|jeonse|monthly)$/.test(dealType)) { dealType = 'sale'; flags.clamped.push('dealType'); }
    var taxType = t(d.taxType) || 'unknown';
    if (!/^(general|simple|unknown)$/.test(taxType)) { taxType = 'unknown'; flags.clamped.push('taxType'); }
    var brokerForm = t(d.brokerForm) || 'person';
    if (!/^(person|corp)$/.test(brokerForm)) { brokerForm = 'person'; flags.clamped.push('brokerForm'); }
    var vatMode = t(d.quoteVatMode) || 'excluded';
    if (!/^(excluded|included)$/.test(vatMode)) { vatMode = 'excluded'; flags.clamped.push('quoteVatMode'); }
    var parties = t(d.parties) || 'both';
    if (!/^(both|one)$/.test(parties)) { parties = 'both'; flags.clamped.push('parties'); }
    var form = brokerFormById(brokerForm);
    var covDefault = form.def;
    var covRaw = (d.coverage === '' || d.coverage == null) ? covDefault : d.coverage;
    var out = {
      preset: d.preset || null,
      today: d.today || todayISO(),
      name: t(d.name).slice(0, 60) || '매물',
      property: property,
      dealType: dealType,
      price: cl(d.price, 0, MAX_PRICE, 'price'),
      deposit: cl(d.deposit, 0, MAX_PRICE, 'deposit'),
      monthlyRent: cl(d.monthlyRent, 0, MAX_RENT, 'monthlyRent'),
      taxType: taxType,
      quote: cl(d.quote, 0, MAX_QUOTE, 'quote'),
      quoteVatMode: vatMode,
      parties: parties,
      extraFee: cl(d.extraFee, 0, MAX_EXTRA, 'extraFee'),
      brokerForm: brokerForm,
      coverage: cl(covRaw, 0, MAX_COVERAGE, 'coverage'),
      damage: cl(d.damage, 0, MAX_DAMAGE, 'damage'),
      brokerFault: !!d.brokerFault
    };
    out.flags = flags;
    return out;
  }

  /* ── 핵심 계산 ── */
  function compute(input) {
    var inp = normalize(input);
    var prop = propertyById(inp.property);
    var deal = dealTypeById(inp.dealType);
    var tax = taxById(inp.taxType);
    var form = brokerFormById(inp.brokerForm);

    /* 1. 거래금액 */
    var conv = null;
    var dealAmount = 0;
    if (inp.dealType === 'monthly') {
      conv = monthlyConvert(inp.deposit, inp.monthlyRent);
      dealAmount = conv.amount;
    } else {
      dealAmount = inp.price;
    }

    /* 2. 구간·상한 */
    var br = bracketFor(inp.property, inp.dealType, dealAmount);
    var rateAmount = dealAmount > 0 ? floor(dealAmount * br.rate) : 0;
    var capBasis = 'none';
    var cap = 0;
    if (dealAmount > 0) {
      if (br.capAmount != null && br.capAmount < rateAmount) { cap = br.capAmount; capBasis = 'limit'; }
      else { cap = rateAmount; capBasis = 'rate'; }
    }

    /* 3. 부가세 */
    var vatRate = tax.vatRate;
    var quote = inp.quote;
    var quoteSupply = 0;
    if (quote > 0) {
      quoteSupply = inp.quoteVatMode === 'included' ? round(quote / (1 + vatRate)) : quote;
    }
    var quoteVat = round(quoteSupply * vatRate);
    var quoteGross = quoteSupply + quoteVat;

    /* 4. 판정 비율·차액 */
    var ratio = cap > 0 ? quoteSupply / cap : 0;
    var diff = quoteSupply - cap;                       /* + 초과 / − 여유 */
    var diffGross = round(diff * (1 + vatRate));
    var askedRatePct = dealAmount > 0 ? quoteSupply / dealAmount * 100 : 0;

    /* 5. 쌍방 합계 */
    var bothSidesCap = cap * 2;
    var bothSidesGrossCap = round(cap * (1 + vatRate)) * 2;
    var bothSidesQuoteGross = quoteGross * 2;
    var bothSidesDiffGross = diffGross * 2;

    /* 6. 손해배상 보장 */
    var minCoverage = form.min;
    var coverage = inp.coverage;
    var coverageOK = coverage + EPS >= minCoverage;
    var damage = inp.damage;
    var damageOver = damage > coverage + EPS;
    var shortfall = damageOver ? damage - coverage : 0;
    var damageRatio = coverage > 0 ? damage / coverage : 0;

    var m = {
      name: inp.name,
      propertyId: prop.id, propertyShort: prop.short, propertyLabel: prop.label, propertyNote: prop.note,
      dealType: inp.dealType, dealShort: deal.short, dealLabel: deal.label,
      price: inp.price, deposit: inp.deposit, monthlyRent: inp.monthlyRent,
      monthlyBase100: conv ? conv.base100 : 0, monthlyMult: conv ? conv.mult : 0,
      monthlySmall: conv ? conv.small : false, dealAmount: dealAmount,
      bracketId: br.id, bracketLabel: br.label, rate: br.rate, ratePct: br.rate * 100,
      capAmount: br.capAmount, rateAmount: rateAmount, cap: cap, capBasis: capBasis,
      quote: quote, quoteVatMode: inp.quoteVatMode, quoteSupply: quoteSupply,
      taxId: tax.id, taxShort: tax.short, taxNote: tax.note, vatRate: vatRate, vatPct: vatRate * 100,
      quoteVat: quoteVat, quoteGross: quoteGross, extraFee: inp.extraFee,
      extraGross: inp.extraFee,
      ratio: ratio, ratioPct: ratio * 100, diff: diff, diffGross: diffGross, askedRatePct: askedRatePct,
      parties: inp.parties, bothSidesCap: bothSidesCap, bothSidesGrossCap: bothSidesGrossCap,
      bothSidesQuoteGross: bothSidesQuoteGross, bothSidesDiffGross: bothSidesDiffGross,
      brokerForm: inp.brokerForm, brokerFormShort: form.short, minCoverage: minCoverage, coverage: coverage,
      coverageOK: coverageOK, damage: damage, damageOver: damageOver, shortfall: shortfall, damageRatio: damageRatio,
      brokerFault: inp.brokerFault,
      today: inp.today
    };

    var verdict = judge(inp, m);
    m.verdictLabel = verdict.label;

    var flags = {
      hasDeal: dealAmount > 0,
      hasQuote: quote > 0,
      good: quote > 0 && cap > 0 && ratio <= RATIO_GOOD + EPS,
      caution: quote > 0 && cap > 0 && ratio > RATIO_GOOD + EPS && ratio <= RATIO_CAP + EPS,
      over: quote > 0 && cap > 0 && ratio > RATIO_CAP + EPS,
      monthly: inp.dealType === 'monthly',
      monthly70: !!(conv && conv.small && inp.monthlyRent > 0),
      capByLimit: capBasis === 'limit',
      vatIncluded: inp.quoteVatMode === 'included',
      generalTax: tax.id === 'general',
      simpleTax: tax.id === 'simple',
      unknownTax: tax.id === 'unknown',
      bothParties: inp.parties === 'both',
      hasExtra: inp.extraFee > 0,
      brokerFault: inp.brokerFault,
      coverageShort: !coverageOK,
      damageOver: damageOver,
      hasDamage: damage > 0,
      clamped: inp.flags.clamped.slice()
    };

    var findings = diagnose(inp, m, verdict, flags);

    return { input: inp, metrics: m, verdict: verdict, findings: findings, flags: flags, bracket: br, conv: conv };
  }

  /* ── 판정 ── */
  function judge(inp, m) {
    var reasons = [];
    if (!(m.dealAmount > 0)) {
      return { level: 'none', label: '입력 대기', title: '거래금액을 입력하세요',
        sub: '물건 유형·거래 유형과 가액을 넣으면 공인중개사법 시행규칙 요율로 법정 중개보수 상한을 계산합니다', reasons: reasons };
    }
    if (!(m.quoteSupply > 0)) {
      return { level: 'none', label: '입력 대기', title: '견적 중개보수를 입력하세요',
        sub: '법정 상한 ' + fmt(m.cap) + '원 (' + m.bracketLabel + ') — 견적을 넣으면 적정·주의·과다청구 의심을 판정합니다', reasons: reasons };
    }
    var r = m.ratio;
    reasons.push({ level: r <= RATIO_GOOD + EPS ? 'ok' : (r <= RATIO_CAP + EPS ? 'warn' : 'bad'), text: '법정 상한 대비 ' + pct(r, 1) });
    if (m.capBasis === 'limit') reasons.push({ level: 'info', text: '한도액 ' + fmt(m.capAmount) + '원 적용' });
    if (m.dealType === 'monthly') {
      reasons.push({ level: 'info', text: '월세 ' + m.monthlyMult + '배 환산' });
    }
    if (m.taxId === 'general') reasons.push({ level: 'info', text: '일반과세자 부가세 10%' });
    else if (m.taxId === 'simple') reasons.push({ level: 'info', text: '간이과세자 부가세 4% 상당' });
    if (m.brokerFault) reasons.push({ level: 'bad', text: '중개사 귀책 무효·취소·해제' });
    if (m.coverageOK === false) reasons.push({ level: 'bad', text: '손해배상 보장금액 부족' });
    else if (m.damageOver) reasons.push({ level: 'bad', text: '손해액 보장금액 초과' });

    if (r <= RATIO_GOOD + EPS) {
      return {
        level: 'good', label: '적정',
        title: '적정 — 법정 상한의 ' + pct(r, 1),
        sub: '견적 ' + fmt(m.quoteSupply) + '원 vs 법정 상한 ' + fmt(m.cap) + '원 (' + signed(m.diff) + '원) · 부가세 포함 총액 ' + fmt(m.quoteGross) + '원',
        reasons: reasons
      };
    }
    if (r <= RATIO_CAP + EPS) {
      return {
        level: 'warn', label: '주의',
        title: '주의 — 한도 근접 (법정 상한의 ' + pct(r, 1) + ')',
        sub: '견적 ' + fmt(m.quoteSupply) + '원 vs 법정 상한 ' + fmt(m.cap) + '원 · 남은 여유 ' + fmt(-m.diff) + '원 · 법정 상한은 최대치라 실제 보수는 협의로 정합니다',
        reasons: reasons
      };
    }
    return {
      level: 'bad', label: '과다청구 의심',
      title: '과다청구 의심 — 법정 상한 초과 ' + fmt(m.diff) + '원 (' + pct(r, 1) + ')',
      sub: '견적 ' + fmt(m.quoteSupply) + '원 vs 법정 상한 ' + fmt(m.cap) + '원 (+' + fmtDec((r - 1) * 100, 1) + '%) · 초과분은 사례·증여 명목으로도 받을 수 없습니다(공인중개사법 제33조 제1항 제3호)',
      reasons: reasons
    };
  }

  /* ── 진단 ── */
  function diagnose(inp, m, verdict, flags) {
    var F = [];
    var add = function (level, text, detail, amountText) { F.push({ level: level, text: text, detail: detail || '', amountText: amountText || '' }); };
    if (!flags.hasDeal) {
      add('info', '거래금액을 입력하면 법정 중개보수 상한을 계산합니다', '물건 유형·거래 유형과 매매가액·보증금·월세를 넣으면 공인중개사법 시행규칙 별표 1(주택)·별표 2(주거용 오피스텔)·제20조 제4항(주택 외) 요율을 적용합니다');
      return F;
    }
    if (flags.monthly) {
      if (flags.monthly70) {
        add('info', '월세 환산보증금 70배 적용 — ' + fmt(m.dealAmount) + '원',
          '보증금 ' + fmt(m.deposit) + '원 + 월세 ' + fmt(m.monthlyRent) + '원 × 100 = ' + fmt(m.monthlyBase100) + '원으로 5천만원 미만이라 보증금 + 월세 × 70을 적용합니다 (시행규칙 제20조 제5항 제1호)',
          fmt(m.dealAmount) + '원');
      } else {
        add('info', '월세 환산보증금 100배 적용 — ' + fmt(m.dealAmount) + '원',
          '보증금 ' + fmt(m.deposit) + '원 + 월세 ' + fmt(m.monthlyRent) + '원 × 100 = ' + fmt(m.dealAmount) + '원 (5천만원 이상 · 시행규칙 제20조 제5항 제1호)',
          fmt(m.dealAmount) + '원');
      }
    }
    if (m.propertyId === 'house') {
      add('info', m.bracketLabel + ' — 상한요율 ' + fmtDec(m.ratePct, 1) + '%' + (m.capAmount != null ? ' · 한도액 ' + fmt(m.capAmount) + '원' : ' · 한도액 없음'),
        '공인중개사법 시행규칙 별표 1 (2021.10.19 개정) · 거래금액 ' + fmt(m.dealAmount) + '원 × ' + fmtDec(m.ratePct, 1) + '% = ' + fmt(m.rateAmount) + '원' +
        (m.capBasis === 'limit' ? ' → 한도액 ' + fmt(m.capAmount) + '원이 더 작아 상한 ' + fmt(m.cap) + '원' : ''),
        fmt(m.cap) + '원');
    } else if (m.propertyId === 'officetel') {
      add('info', '주거용 오피스텔 — 상한요율 ' + fmtDec(m.ratePct, 1) + '% (한도액 없음)',
        '전용면적 85㎡ 이하 + 상·하수도 시설이 갖춘 전용입식 부엌·전용수세식 화장실·목욕시설을 모두 갖춘 오피스텔 (시행규칙 제20조 제4항 제1호 · 별표 2) · 요건을 하나라도 못 갖추면 주택 외 0.9% 이내 협의 대상입니다',
        fmt(m.cap) + '원');
    } else {
      add('info', '주택 외 — 0.9% 이내 협의 (사무소 게시 상한요율 이하)',
        '상가·토지·업무용 오피스텔·85㎡ 초과 오피스텔 (시행규칙 제20조 제4항 제2호·제7항) · 법정 최대 0.9%로 계산했으며, 개업공인중개사가 사무소에 게시한 상한요율이 이보다 낮으면 그 요율이 상한입니다',
        fmt(m.cap) + '원');
    }
    if (m.capBasis === 'limit') {
      add('info', '한도액 적용 — 요율 금액 ' + fmt(m.rateAmount) + '원 > 한도액 ' + fmt(m.capAmount) + '원 → 법정 상한 ' + fmt(m.cap) + '원',
        '한도액은 거래금액 × 상한요율 금액과 비교해 적은 금액이 법정 상한입니다 (별표 1)', fmt(m.cap) + '원');
    }
    add('info', '중개보수는 중개의뢰인 쌍방으로부터 각각 받되 일방 한도가 ' + fmt(m.cap) + '원',
      '쌍방 합계 최대 ' + fmt(m.bothSidesCap) + '원 (부가세 포함 시 ' + fmt(m.bothSidesGrossCap) + '원) · 실제 보수는 상한 이내에서 중개의뢰인과 협의해 정합니다 (제20조 제1항)',
      fmt(m.bothSidesCap) + '원');

    if (!flags.hasQuote) {
      add('info', '견적 중개보수를 입력하면 상한 대비 판정을 계산합니다', '법정 상한 ' + fmt(m.cap) + '원 · 적정(상한의 90% 이하) / 주의(한도 근접) / 과다청구 의심(상한 초과)');
      return F;
    }

    if (flags.over) {
      add('bad', '과다청구 의심 — 법정 상한 ' + fmt(m.cap) + '원 대비 ' + pct(m.ratio, 1) + ' (+' + fmt(m.diff) + '원)',
        '초과분 ' + fmt(m.diff) + '원은 사례·증여 등 어떠한 명목으로도 받을 수 없습니다 (공인중개사법 제33조 제1항 제3호 · 제49조 제1항 제10호 1년 이하 징역 또는 1천만원 이하 벌금 · 자격정지·등록취소 사유) · 부가세 포함 초과분 ' + fmt(m.diffGross) + '원',
        '+' + fmt(m.diff) + '원');
    } else if (flags.caution) {
      add('warn', '한도 근접 — 법정 상한의 ' + pct(m.ratio, 1) + ' (견적 ' + fmt(m.quoteSupply) + '원 vs 상한 ' + fmt(m.cap) + '원)',
        '남은 여유 ' + fmt(-m.diff) + '원 · 법정 상한은 넘을 수 없는 최대치이고 실제 보수는 협의로 정합니다 · 상한의 90% 이하로 협의하면 적정 구간입니다',
        '-' + fmt(-m.diff) + '원');
    } else {
      add('ok', '법정 상한 범위 내 적정 — 법정 상한의 ' + pct(m.ratio, 1),
        '견적 ' + fmt(m.quoteSupply) + '원 ≤ 법정 상한 ' + fmt(m.cap) + '원 · 여유 ' + fmt(-m.diff) + '원 · 쌍방 합계 견적 ' + fmt(m.bothSidesQuoteGross) + '원(부가세 포함)',
        '-' + fmt(-m.diff) + '원');
    }
    add('info', '견적 요율 ' + fmtDec(m.askedRatePct, 3) + '% — 상한요율 ' + fmtDec(m.ratePct, 1) + '% 기준 (거래금액 ' + fmt(m.dealAmount) + '원)',
      '견적 공급가액 ' + fmt(m.quoteSupply) + '원 ÷ 거래금액 ' + fmt(m.dealAmount) + '원 · 부가세 제외 금액으로 한도 초과 여부를 판정합니다 (법제처 15-0523) · 지급 시기는 거래대금 지급 완료일 (시행령 제27조의2)');

    /* 부가세 */
    if (flags.generalTax) {
      add('info', '일반과세자 — 부가세 10% 별도: 부가세 ' + fmt(m.quoteVat) + '원 · 부가세 포함 총액 ' + fmt(m.quoteGross) + '원',
        (flags.vatIncluded ? '견적 ' + fmt(m.quote) + '원에 부가세가 포함된 것으로 보아 공급가액 ' + fmt(m.quoteSupply) + '원으로 환산했습니다 · ' : '견적은 부가세 별도 금액입니다 · ') +
        '세금계산서 또는 현금영수증(10만원 이상 의무발행)을 요구하세요',
        fmt(m.quoteVat) + '원');
    } else if (flags.simpleTax) {
      add('info', '간이과세자 — 부가세 4% 상당: 부가세 ' + fmt(m.quoteVat) + '원 · 부가세 포함 총액 ' + fmt(m.quoteGross) + '원',
        '부동산 중개업 업종별 부가가치율 40% × 10% = 4% 상당 · 사전 약정이 있으면 부가세 상당액을 별도로 받을 수 있습니다 · 일반과세율 10%를 징수하면 초과보수 금지 위반입니다 (국토교통부 2026 유권해석) · 연 매출 4,800만원 미만이면 납부의무 면제·세금계산서 발급 불가',
        fmt(m.quoteVat) + '원');
      if (flags.vatIncluded) {
        add('warn', '견적에 부가세 10%가 포함돼 있지 않은지 확인하세요',
          '견적 ' + fmt(m.quote) + '원을 부가세 4% 포함 총액으로 보고 공급가액 ' + fmt(m.quoteSupply) + '원으로 환산했습니다 · 10%로 계산했다면 공급가액이 더 낮아져 판정이 달라집니다');
      }
    } else {
      add('info', '과세 유형 모름 — 부가세 제외 중개보수 ' + fmt(m.quoteSupply) + '원으로만 판정',
        '국세청 홈택스 사업자등록상태조회에서 중개사무소 사업자등록번호로 과세 유형(일반/간이)을 확인할 수 있습니다 · 일반과세자는 10%, 간이과세자는 4% 상당이 별도입니다');
    }
    if (flags.vatIncluded && !flags.unknownTax) {
      add('info', '견적 총액 ' + fmt(m.quote) + '원에 부가세 포함 — 공급가액 ' + fmt(m.quoteSupply) + '원으로 환산해 판정',
        '부가세 포함 총액 ÷ ' + fmtDec(1 + m.vatRate, 2) + ' = 공급가액 · 한도 판정은 부가세 제외 공급가액 기준입니다 (법제처 15-0523)');
    }

    /* 실비 */
    if (flags.hasExtra) {
      add('info', '실비 ' + fmt(m.extraFee) + '원 별도 청구 — 중개보수 한도와 별개',
        '권리관계 확인 또는 계약금 등의 반환채무이행 보장에 드는 실비만 영수증을 첨부해 청구할 수 있습니다 (시행규칙 제20조 제2항) · 영수증 없는 실비는 거부하세요',
        fmt(m.extraFee) + '원');
    }

    /* 중개사 귀책 */
    if (flags.brokerFault) {
      add('bad', '중개사 고의·과실로 거래가 무효·취소·해제 — 중개보수 지급 대상 아님',
        '공인중개사법 제32조 제1항 단서 · 중개보수를 이미 냈다면 반환을 요구하고, 손해가 있으면 제30조 손해배상 책임을 물을 수 있습니다');
    } else {
      add('info', '거래 무효·취소·해제가 중개사의 고의·과실 때문이면 중개보수를 지급하지 않습니다',
        '공인중개사법 제32조 제1항 단서 · 단순 변심이나 당사자 사정으로 해제된 경우와 구분됩니다');
    }

    /* 손해배상 보장 */
    if (flags.coverageShort) {
      add('bad', '손해배상 보장금액 부족 — ' + fmt(m.coverage) + '원 < 법정 최소 ' + fmt(m.minCoverage) + '원 (' + m.brokerFormShort + ')',
        '개업공인중개사는 업무 개시 전 보증보험·공제·공탁으로 손해배상책임을 보장해야 합니다 (법 제30조 제3항 · 시행령 제24조: 개인 2억원, 법인 4억원 이상, 분사무소마다 2억원 추가) · 중개 완성 시 보장금액·보증기관·보장기간 설명과 증서 사본 교부 의무(제30조 제5항)',
        fmt(m.minCoverage - m.coverage) + '원 부족');
    } else {
      add('ok', '손해배상 보장금액 충족 — ' + fmt(m.coverage) + '원 (' + m.brokerFormShort + ' · 법정 최소 ' + fmt(m.minCoverage) + '원)',
        '보증보험·공제·공탁 가입 증서의 보장금액·보증기관·보장기간을 확인하세요 (법 제30조 제3항·제5항)');
    }
    if (flags.hasDamage) {
      if (flags.damageOver) {
        add('bad', '손해액 ' + fmt(m.damage) + '원이 보장금액 ' + fmt(m.coverage) + '원을 초과 — 부족분 ' + fmt(m.shortfall) + '원',
          '보장금액을 넘는 부분은 중개사의 별도 재산에 대해 손해배상 청구를 해야 합니다 (법 제30조 제1항) · 보장 비율 ' + pct(m.damageRatio, 1),
          '+' + fmt(m.shortfall) + '원');
      } else {
        add('info', '손해액 ' + fmt(m.damage) + '원 ≤ 보장금액 ' + fmt(m.coverage) + '원 — 보장 범위 내 (' + pct(m.damageRatio, 1) + ')',
          '중개사 고의·과실로 입은 재산상 손해는 보증보험·공제에서 보장받을 수 있습니다 (법 제30조 제1항·제3항)');
      }
    }

    add('info', '법정 요율은 상한 — 실제 보수는 협의로 정하고 한도 초과는 금지',
      '시·도 조례도 시행규칙 별표 1 상한을 준용 · 중개대상물과 중개사무소 소재지가 다르면 사무소 소재지 시·도 조례 적용(제20조 제3항) · 건축물 중 주택 면적이 1/2 이상이면 주택 요율, 1/2 미만이면 주택 외 요율(제20조 제6항)');
    return F;
  }

  /* ── 요약·CSV ── */
  function dealAmountExplain(m) {
    if (m.dealType === 'monthly') {
      return '보증금 ' + fmt(m.deposit) + '원 + 월세 ' + fmt(m.monthlyRent) + '원 × ' + m.monthlyMult + ' = ' + fmt(m.dealAmount) + '원' +
        (m.monthlySmall ? ' (×100 합계 ' + fmt(m.monthlyBase100) + '원 < 5천만원 → 70배)' : ' (×100 합계 5천만원 이상 → 100배)');
    }
    if (m.dealType === 'jeonse') return '전세보증금 ' + fmt(m.dealAmount) + '원';
    return '매매·교환가액 ' + fmt(m.dealAmount) + '원 (교환은 큰 쪽 가액)';
  }
  function capExplain(m) {
    var s = fmt(m.dealAmount) + '원 × ' + fmtDec(m.ratePct, 1) + '% = ' + fmt(m.rateAmount) + '원';
    if (m.capBasis === 'limit') s += ' → 한도액 ' + fmt(m.capAmount) + '원 적용';
    return s;
  }
  function summaryText(res) {
    if (!res) return '';
    var m = res.metrics, v = res.verdict;
    var L = [];
    L.push('[BrokerFee Guard] ' + m.name + ' — ' + m.propertyShort + ' · ' + m.dealShort);
    L.push('거래금액: ' + fmt(m.dealAmount) + '원 (' + dealAmountExplain(m) + ')');
    L.push('법정 상한: ' + fmt(m.cap) + '원 (' + m.bracketLabel + ' · 상한요율 ' + fmtDec(m.ratePct, 1) + '%' + (m.capAmount != null ? ' · 한도액 ' + fmt(m.capAmount) + '원' : ' · 한도액 없음') + ') — ' + capExplain(m));
    L.push('견적: 공급가액 ' + fmt(m.quoteSupply) + '원' + (m.vatRate > 0 ? ' + 부가세 ' + fmt(m.quoteVat) + '원(' + fmtDec(m.vatPct, 0) + '%) = 총액 ' + fmt(m.quoteGross) + '원' : ' · 과세 유형 모름(부가세 제외)') + (m.extraFee > 0 ? ' + 실비 ' + fmt(m.extraFee) + '원 별도' : ''));
    L.push('판정: ' + v.label + ' — 법정 상한의 ' + pct(m.ratio, 1) + ' (' + signed(m.diff) + '원' + (m.diff > 0 ? ' 초과 · 부가세 포함 ' + signed(m.diffGross) + '원' : ' 여유') + ')');
    L.push('쌍방 합계: 상한 ' + fmt(m.parties === 'both' ? m.bothSidesCap : m.cap) + '원 · 견적 ' + fmt(m.parties === 'both' ? m.bothSidesQuoteGross : m.quoteGross) + '원(부가세 포함)');
    L.push('손해배상 보장: ' + fmt(m.coverage) + '원 (' + m.brokerFormShort + ' 법정 최소 ' + fmt(m.minCoverage) + '원 · ' + (m.coverageOK ? '충족' : '부족') + ')' + (m.damage > 0 ? ' · 손해액 ' + fmt(m.damage) + '원' + (m.damageOver ? ' → 부족분 ' + fmt(m.shortfall) + '원' : ' (보장 범위 내)') : ''));
    if (m.brokerFault) L.push('주의: 중개사 고의·과실로 거래 무효·취소·해제 → 중개보수 지급 대상 아님 (법 제32조 제1항 단서)');
    L.push('※ 참고용 시뮬레이션 — 공인중개사법 시행규칙 별표 1·2·제20조 기준 · 법률 자문 아님. BrokerFee Guard');
    return L.join('\n');
  }
  function csvCell(v) {
    var s = String(v == null ? '' : v);
    if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  function csvText(res) {
    if (!res) return '';
    var m = res.metrics, v = res.verdict, inp = res.input;
    var rows = [];
    var line = function () { rows.push(Array.prototype.slice.call(arguments).map(csvCell).join(',')); };
    line('구분', '항목', '값', '단위/메모');
    line('기본', '매물명', m.name, '');
    line('기본', '물건 유형', m.propertyLabel, m.propertyShort);
    line('기본', '거래 유형', m.dealShort, m.dealLabel);
    line('기본', '기준일', inp.today, '');
    line('거래금액', '거래금액', m.dealAmount, '원 · ' + dealAmountExplain(m));
    if (m.dealType === 'monthly') {
      line('거래금액', '월세 보증금', m.deposit, '원');
      line('거래금액', '월세', m.monthlyRent, '원/월');
      line('거래금액', '×100 합계', m.monthlyBase100, '원 · 5천만원 미만이면 70배');
      line('거래금액', '적용 배수', m.monthlyMult, '배');
    } else {
      line('거래금액', '가액', m.price, m.dealType === 'jeonse' ? '원 · 전세보증금' : '원 · 매매가액(교환은 큰 쪽)');
    }
    line('법정상한', '적용 구간', m.bracketLabel, '공인중개사법 시행규칙 ' + (m.propertyId === 'house' ? '별표 1' : (m.propertyId === 'officetel' ? '별표 2' : '제20조 제4항')));
    line('법정상한', '상한요율', (m.ratePct).toFixed(2), '%');
    line('법정상한', '한도액', m.capAmount != null ? m.capAmount : '없음', m.capAmount != null ? '원' : '');
    line('법정상한', '요율 금액', m.rateAmount, '원 · 거래금액 × 상한요율 내림');
    line('법정상한', '법정 상한 (일방)', m.cap, '원 · ' + capExplain(m));
    line('법정상한', '쌍방 합계 최대', m.bothSidesCap, '원 · 일방 상한 × 2');
    line('법정상한', '쌍방 합계 최대 (부가세 포함)', m.bothSidesGrossCap, '원');
    line('견적', '견적 중개보수 (입력)', m.quote, m.quoteVatMode === 'included' ? '원 · 부가세 포함 총액' : '원 · 부가세 별도');
    line('견적', '견적 공급가액', m.quoteSupply, '원');
    line('견적', '과세 유형', m.taxShort, m.taxNote);
    line('견적', '부가세율', m.vatPct, '%');
    line('견적', '부가세', m.quoteVat, '원');
    line('견적', '부가세 포함 총액', m.quoteGross, '원');
    line('견적', '실비 별도', m.extraFee, '원 · 영수증 첨부 시 별도 (한도와 무관)');
    line('견적', '견적 요율', m.askedRatePct.toFixed(3), '% · 공급가액 ÷ 거래금액');
    line('판정', '법정 상한 대비', (m.ratio * 100).toFixed(2), '%');
    line('판정', '차액 (공급가액)', m.diff, '원 · + 초과 / − 여유');
    line('판정', '차액 (부가세 포함)', m.diffGross, '원');
    line('판정', '판정', v.label, v.title);
    line('판정', '쌍방 합계 견적 (부가세 포함)', m.bothSidesQuoteGross, '원');
    line('판정', '쌍방 합계 차액 (부가세 포함)', m.bothSidesDiffGross, '원');
    line('손해배상', '중개사 형태', m.brokerFormShort, m.brokerForm);
    line('손해배상', '법정 최소 보장금액', m.minCoverage, '원 · 시행령 제24조');
    line('손해배상', '보장금액', m.coverage, '원 · ' + (m.coverageOK ? '충족' : '부족'));
    line('손해배상', '실제 손해액', m.damage, '원');
    line('손해배상', '보장 비율', (m.damageRatio * 100).toFixed(2), '%');
    line('손해배상', '보장 초과 부족분', m.shortfall, '원');
    line('손해배상', '중개사 귀책 무효·취소·해제', m.brokerFault ? '예' : '아니오', m.brokerFault ? '중개보수 지급 대상 아님 (법 제32조 제1항 단서)' : '');
    for (var j = 0; j < res.findings.length; j++) {
      var f = res.findings[j];
      line('진단', f.level, f.text, f.detail + (f.amountText ? ' [' + f.amountText + ']' : ''));
    }
    line('안내', '면책', '참고용 시뮬레이션 — 법률·세무 자문 아님', 'BrokerFee Guard');
    return rows.join('\r\n');
  }

  return {
    VERSION: VERSION, EPS: EPS, MAX_SLOTS: MAX_SLOTS,
    RATIO_GOOD: RATIO_GOOD, RATIO_CAP: RATIO_CAP,
    MONTHLY_MULT: MONTHLY_MULT, MONTHLY_MULT_SMALL: MONTHLY_MULT_SMALL, SMALL_THRESHOLD: SMALL_THRESHOLD,
    VAT_GENERAL: VAT_GENERAL, VAT_SIMPLE: VAT_SIMPLE, OFFICETEL_MAX_M2: OFFICETEL_MAX_M2,
    COVERAGE_MIN_PERSON: COVERAGE_MIN_PERSON, COVERAGE_MIN_CORP: COVERAGE_MIN_CORP, COVERAGE_MIN_BRANCH: COVERAGE_MIN_BRANCH,
    MAX_PRICE: MAX_PRICE, MAX_RENT: MAX_RENT, MAX_QUOTE: MAX_QUOTE, MAX_EXTRA: MAX_EXTRA, MAX_COVERAGE: MAX_COVERAGE, MAX_DAMAGE: MAX_DAMAGE,
    DEFAULT_COVERAGE_PERSON: DEFAULT_COVERAGE_PERSON, DEFAULT_COVERAGE_CORP: DEFAULT_COVERAGE_CORP,
    HOUSE_SALE_BRACKETS: HOUSE_SALE_BRACKETS, HOUSE_RENT_BRACKETS: HOUSE_RENT_BRACKETS,
    OFFICETEL_RATES: OFFICETEL_RATES, OTHER_RATE: OTHER_RATE,
    PROPERTY_TYPES: PROPERTY_TYPES, DEAL_TYPES: DEAL_TYPES, TAX_TYPES: TAX_TYPES, BROKER_FORMS: BROKER_FORMS,
    RATE_ROWS: RATE_ROWS, PRESETS: PRESETS,
    num: num, clamp: clamp, round: round, round1: round1, floor: floor, fmt: fmt, fmtDec: fmtDec, pct: pct, signed: signed, todayISO: todayISO,
    propertyById: propertyById, dealTypeById: dealTypeById, taxById: taxById, brokerFormById: brokerFormById,
    presetById: presetById, presetInput: presetInput,
    monthlyConvert: monthlyConvert, houseBracket: houseBracket, bracketFor: bracketFor,
    normalize: normalize, compute: compute,
    dealAmountExplain: dealAmountExplain, capExplain: capExplain,
    summaryText: summaryText, csvText: csvText
  };
});
