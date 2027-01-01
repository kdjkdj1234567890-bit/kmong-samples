/* LeaseRate Guard — 보증금↔월세 법정 전환율·전세보증금 반환보증료 손익분기 엔진
   브라우저와 QuickJS 양쪽에서 동작하는 순수 로직 (서버 전송 없음)

   법적 근거 (2027-01-02 확인)
   · 주택임대차보호법 [시행 2026. 1. 2.] [법률 제21065호, 2025. 10. 1., 타법개정] 제7조의2(월차임 전환 시 산정률의 제한)
     보증금의 전부 또는 일부를 월 단위의 차임으로 전환하는 경우 그 전환되는 금액에 다음 각 호 중 낮은 비율을 곱한
     월차임의 범위를 초과할 수 없다.
       1. 「은행법」에 따른 은행에서 적용하는 대출금리와 해당 지역의 경제 여건 등을 고려하여 대통령령으로 정하는 비율
       2. 한국은행에서 공시한 기준금리에 대통령령으로 정하는 이율을 더한 비율
   · 주택임대차보호법 시행령 [시행 2026. 7. 1.] [대통령령 제36423호, 2026. 6. 23., 타법개정] 제9조(월차임 전환 시 산정률)
       ① 법 제7조의2제1호에서 "대통령령으로 정하는 비율"이란 연 1할을 말한다.  → 10%
       ② 법 제7조의2제2호에서 "대통령령으로 정하는 이율"이란 연 2퍼센트를 말한다. → 기준금리 + 2%
     → 법정 전환율 상한 = min(10%, 한국은행 기준금리 + 2%)
   · 한국은행 기준금리: 2026. 11. 26. 금융통화위원회 3.00% → 3.25% 인상 (통화정책방향 2026.11.26). 다음 결정 2027-01-14.
     → 2027-01-02 기준 상한 = min(10%, 3.25% + 2%) = 5.25%
   · 주택임대차보호법 제10조: 이 법에 위반된 약정으로서 임차인에게 불리한 것은 효력이 없다.
   · 주택임대차보호법 제3조①(인도+주민등록 다음 날 대항력), 제3조의2②(확정일자 우선변제권)
   · 전세보증금 반환보증 참고(2027-01-02 확인)
     - HUG 전세보증금반환보증(2026.10.30부터 전세반환보증): 보증료 = 보증금액 × 보증료율 × 계약일수 ÷ 365,
       요율 24칸(보증금 4구간 × 주택유형 아파트/기타 × 부채비율 70%/80%/100% 구간) 연 0.097~0.211%
       (2025.3.31 보증 신청분부터), 부채비율 = (선순위채권 + 전세보증금) ÷ (주택가격 × 90%),
       보증한도 = 주택가격 × 90% − 선순위채권, 선순위채권 ≤ 주택가액 60%, 선순위채권 > 주택가액 50%면 보증료 10% 할증.
       월세가 있는 계약의 보증금 상한 판정은 HUG 전월세전환율 6.5%(2026.7.1 신청분부터)로 환산한
       전세보증금[보증금 + 월세×12÷6.5%] ≤ 수도권 7억·그 외 5억 — 보증료 자체는 실제 보증금액 기준.
     - HF 일반전세지킴보증: LTV 70%↓ 0.04% · 70~80% 0.11% · 80~90% 0.18% (HF 전세자금보증 이용자 한정) — 참고치
     - SGI 전세금보장신용보험: 아파트 0.229% · 기타 0.260% (개인, LTV 등 ±30% 가능) — 참고치
     - HUG 할인: 저소득 60% · 사회배려(신혼·다자녀 등) 40% · 전자계약/모바일/일시납 각 3%, 중복 불가 항목 있음

   주의: 참고용 계산기이며 법률·세무 자문이 아니다. 실제 계약·가입은 공인중개사·변호사·HUG 등에 확인할 것. */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LRG = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';
  var EPS = 1e-9;
  var MAX_SLOTS = 8;
  var MAX_AMOUNT = 1e12;
  var DEFAULT_BASE_RATE = 3.25;        /* 한국은행 기준금리 2026-11-26 인상분 */
  var RATE_ADD = 2;                    /* 시행령 제9조② 연 2% */
  var RATE_CEILING = 10;               /* 시행령 제9조① 연 1할 */
  var BOK_RATE_ASOF = '2026-11-26';
  var BOK_NEXT_MEETING = '2027-01-14';
  var HUG_CONV_RATE = 6.5;             /* HUG 전월세전환율 — 2026.7.1 신청분부터 (공지 2026-06-24) */
  var HUG_LTV = 0.9;                   /* 담보인정비율 90% */
  var HUG_SENIOR_RATIO = 0.6;          /* 선순위채권 ≤ 주택가액 60% */
  var DEFAULT_HOUSE_PRICE = 150000000;
  var DEFAULT_LOAN_RATE = 4.6;

  /* ── 주택 유형 ── */
  var HOUSING_TYPES = [
    { id: 'apartment', short: '아파트', label: '아파트 — HUG 아파트 요율', hugGroup: 'apt', hugGroupLabel: '아파트' },
    { id: 'officetel', short: '오피스텔', label: '주거용 오피스텔 — HUG 기타 요율 (계약서·설명서에 주거용 표기 필요)', hugGroup: 'other', hugGroupLabel: '기타' },
    { id: 'row', short: '연립·다세대', label: '연립·다세대주택 — HUG 기타 요율', hugGroup: 'other', hugGroupLabel: '기타' },
    { id: 'house', short: '단독·원룸', label: '단독·다가구·원룸 — HUG 기타 요율', hugGroup: 'other', hugGroupLabel: '기타' }
  ];

  /* ── 계약 기간 ── */
  var TERMS = [
    { id: '12', label: '1년 (12개월)', months: 12 },
    { id: '24', label: '2년 (24개월)', months: 24 },
    { id: 'custom', label: '직접 입력 (개월)', months: null }
  ];

  /* ── HUG 전세보증금반환보증 보증료율표 (2025.3.31 신청분부터 · 연 %) ── */
  var HUG_DEPOSIT_BANDS = [
    { id: 'le1', label: '1억 원 이하', max: 100000000 },
    { id: 'le2', label: '1억 초과~2억 원 이하', max: 200000000 },
    { id: 'le5', label: '2억 초과~5억 원 이하', max: 500000000 },
    { id: 'gt5', label: '5억 원 초과', max: Infinity }
  ];
  var HUG_RATIO_BANDS = [
    { id: 'le70', label: '부채비율 70% 이하', max: 70 },
    { id: 'le80', label: '부채비율 80% 이하', max: 80 },
    { id: 'gt80', label: '부채비율 80% 초과', max: Infinity }
  ];
  var HUG_RATES = {
    apt: {
      le1: [0.097, 0.117, 0.137],
      le2: [0.102, 0.124, 0.146],
      le5: [0.107, 0.131, 0.154],
      gt5: [0.113, 0.138, 0.164]
    },
    other: {
      le1: [0.111, 0.142, 0.172],
      le2: [0.117, 0.151, 0.184],
      le5: [0.124, 0.161, 0.197],
      gt5: [0.132, 0.172, 0.211]
    }
  };
  var HUG_RATE_ROWS = [
    { band: 'le1', bandLabel: '1억 원 이하', group: 'apt', groupLabel: '아파트', rates: [0.097, 0.117, 0.137] },
    { band: 'le1', bandLabel: '1억 원 이하', group: 'other', groupLabel: '아파트 외', rates: [0.111, 0.142, 0.172] },
    { band: 'le2', bandLabel: '1억 초과~2억 원 이하', group: 'apt', groupLabel: '아파트', rates: [0.102, 0.124, 0.146] },
    { band: 'le2', bandLabel: '1억 초과~2억 원 이하', group: 'other', groupLabel: '아파트 외', rates: [0.117, 0.151, 0.184] },
    { band: 'le5', bandLabel: '2억 초과~5억 원 이하', group: 'apt', groupLabel: '아파트', rates: [0.107, 0.131, 0.154] },
    { band: 'le5', bandLabel: '2억 초과~5억 원 이하', group: 'other', groupLabel: '아파트 외', rates: [0.124, 0.161, 0.197] },
    { band: 'gt5', bandLabel: '5억 원 초과', group: 'apt', groupLabel: '아파트', rates: [0.113, 0.138, 0.164] },
    { band: 'gt5', bandLabel: '5억 원 초과', group: 'other', groupLabel: '아파트 외', rates: [0.132, 0.172, 0.211] }
  ];
  var HF_RATES = { le70: 0.04, le80: 0.11, le90: 0.18 };   /* HF 일반전세지킴보증 — 참고치 (HF 전세자금보증 이용자) */
  var SGI_RATES = { apt: 0.229, other: 0.260 };            /* SGI 전세금보장신용보험 — 참고치 (개인) */

  /* ── 계약 전 확인 체크리스트 4항목 ── */
  var CHECK_ITEMS = [
    { id: 'chk1', short: '전입신고', text: '전입신고 — 입주(인도)와 전입신고를 마쳐야 다음 날 0시부터 대항력', detail: '주택임대차보호법 제3조① — 주민센터 또는 정부24에서 전입신고. 이사 당일~다음 날 안에 처리' },
    { id: 'chk2', short: '확정일자', text: '확정일자 — 전입신고 + 확정일자로 후순위 권리자보다 우선변제권', detail: '주택임대차보호법 제3조의2② — 주민센터 방문 또는 인터넷 무료. 계약서 원본 지참' },
    { id: 'chk3', short: '선순위 확인', text: '선순위 확인 — 등기부등본 을구 근저당·가압류, 다가구는 다른 임차인 보증금', detail: '보증금 + 선순위채권 ≤ 주택가격 × 90%(공시가 기준 126%) — 잔금일에 등기부등본 다시 확인' },
    { id: 'chk4', short: '계약서 특약·영수증', text: '계약서 특약·영수증 — 임대인 본인 확인, 반환 계좌·시점 특약, 관리비 정산, 영수증 보관', detail: '잔금일에 등기부 재확인 · 임대인 신분증·등기부 이름 대조 · 보증금 반환 지체 시 조항 확인 · 계약금·잔금 영수증 보관' }
  ];

  /* ── 프리셋 3종 ── */
  var PRESETS = [
    {
      id: 'adequate', label: '① 적정 — 전세 1.2억 → 보증금 9,000만·월세 10만', sub: '오피스텔 · 전환율 4.00% ≤ 상한 5.25%',
      note: '전세 120,000,000원을 보증금 90,000,000원 + 월세 100,000원으로 전환 · 전환율 100,000×12÷30,000,000 = 4.00% ≤ 법정 상한 5.25% · 대출금리 4.6%보다 낮아 월세 전환이 연 180,000원 유리 · HUG 반환보증료 199,800원(2년·기타 0.111%)',
      input: {
        name: '적정 — 전세 1.2억 → 보증금 9,000만·월세 10만',
        baseDeposit: 120000000, baseRent: 0, newDeposit: 90000000, newRent: 100000,
        baseRate: 3.25, term: '24', termCustom: 24, housing: 'officetel', loanRate: 4.6,
        housePrice: 150000000, seniorDebt: 0, chk1: true, chk2: true, chk3: true, chk4: true
      }
    },
    {
      id: 'caution', label: '② 주의 — 보증금 +5,000만·월세 −17만', sub: '아파트 · 전환율 4.08% < 대출 4.6% 손해',
      note: '보증금 100,000,000원·월세 350,000원을 보증금 150,000,000원·월세 180,000원으로 변경 · 전환율 170,000×12÷50,000,000 = 4.08% ≤ 상한 5.25%지만 대출금리 4.6%보다 낮아 보증금 증액 이자(230만 원/년)가 월세 절감(204만 원/년)보다 커 연 260,000원 손해 · HUG 반환보증료 306,000원(2년·아파트 0.102%)',
      input: {
        name: '주의 — 보증금 +5,000만·월세 −17만',
        baseDeposit: 100000000, baseRent: 350000, newDeposit: 150000000, newRent: 180000,
        baseRate: 3.25, term: '24', termCustom: 24, housing: 'apartment', loanRate: 4.6,
        housePrice: 280000000, seniorDebt: 0, chk1: true, chk2: true, chk3: false, chk4: false
      }
    },
    {
      id: 'overcap', label: '③ 상한 초과 — 원룸 전세 1억 → 보증금 7,000만·월세 15만', sub: '단독·원룸 · 전환율 6.00% > 상한 5.25%',
      note: '원룸 전세 100,000,000원을 보증금 70,000,000원 + 월세 150,000원으로 전환 · 전환율 150,000×12÷30,000,000 = 6.00% > 법정 상한 5.25% · 법정 상한 월세 131,250원 대비 월 18,750원(계약 24개월 450,000원) 초과 — 초과 부분은 임차인에게 불리한 약정으로 무효 주장 가능(제10조)',
      input: {
        name: '상한 초과 — 원룸 전세 1억 → 보증금 7,000만·월세 15만',
        baseDeposit: 100000000, baseRent: 0, newDeposit: 70000000, newRent: 150000,
        baseRate: 3.25, term: '24', termCustom: 24, housing: 'house', loanRate: 4.6,
        housePrice: 110000000, seniorDebt: 0, chk1: true, chk2: false, chk3: false, chk4: false
      }
    }
  ];

  /* ── 기본 유틸 ── */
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
  function round1(v) { return Math.round((v + (v >= 0 ? 1e-9 : -1e-9)) * 100) / 100; }
  function round2(v) { return Math.round((v + (v >= 0 ? 1e-9 : -1e-9)) * 10000) / 10000; }
  function floorWon(v) { return Math.floor(v + 1e-6); }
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
  function pctText(p) {
    var n = Number(p) || 0;
    if (Math.abs(n - round(n)) < 1e-7) return fmt(round(n));
    return String(Math.round(n * 100) / 100);
  }
  function pct2(p) {
    var n = Number(p) || 0;
    return (Math.round(n * 100) / 100).toFixed(2) + '%';
  }
  function signed(v) {
    var n = round(Number(v) || 0);
    return (n > 0 ? '+' : '') + fmt(n);
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function byId(list, id, fallback) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return fallback === undefined ? list[0] : fallback;
  }
  function housingById(id) { return byId(HOUSING_TYPES, id, HOUSING_TYPES[0]); }
  function termById(id) { return byId(TERMS, id, TERMS[1]); }
  function presetById(id) { return byId(PRESETS, id, null); }

  /* ── 입력 정규화 ── */
  function normalize(input) {
    var d = input || {};
    var housing = housingById(d.housing);
    var term = termById(d.term);
    var termMonths;
    if (term.id === '12') termMonths = 12;
    else if (term.id === '24') termMonths = 24;
    else termMonths = clamp(round(num(d.termCustom)) || 36, 1, 60);
    var rawBase = d.baseRate;
    var baseRate;
    if (rawBase === '' || rawBase == null || (typeof rawBase === 'string' && rawBase.trim() === '')) baseRate = DEFAULT_BASE_RATE;
    else baseRate = round1(clamp(num(rawBase), 0, 20));
    var money = function (v) { return round(clamp(num(v), 0, MAX_AMOUNT)); };
    var rawLoan = d.loanRate;
    var loanRate = null;
    if (!(rawLoan === '' || rawLoan == null || (typeof rawLoan === 'string' && rawLoan.trim() === ''))) {
      var lr = round1(clamp(num(rawLoan), 0, 30));
      if (lr > 0) loanRate = lr;
    }
    var name = String(d.name == null ? '' : d.name).trim().slice(0, 60);
    return {
      preset: d.preset || null,
      today: d.today || todayISO(),
      name: name || '보증금·월세 전환 건',
      baseDeposit: money(d.baseDeposit),
      baseRent: money(d.baseRent),
      newDeposit: money(d.newDeposit),
      newRent: money(d.newRent),
      baseRate: baseRate,
      term: term.id,
      termCustom: clamp(round(num(d.termCustom)) || 36, 1, 60),
      termMonths: termMonths,
      housing: housing.id,
      loanRate: loanRate,
      housePrice: money(d.housePrice),
      seniorDebt: money(d.seniorDebt),
      chk1: !!d.chk1, chk2: !!d.chk2, chk3: !!d.chk3, chk4: !!d.chk4
    };
  }

  function presetInput(id) {
    var p = presetById(id) || PRESETS[0];
    var base = PRESETS[0].input;
    var out = {};
    var keys = Object.keys(base);
    for (var i = 0; i < keys.length; i++) out[keys[i]] = (p.input && p.input[keys[i]] !== undefined) ? p.input[keys[i]] : base[keys[i]];
    out.preset = p.id;
    return out;
  }

  /* ── HUG / HF / SGI 보증료 ── */
  function computeFees(inp) {
    var termDays = Math.round(inp.termMonths * 365 / 12);
    var sqm = inp.housing;
    var h = housingById(sqm);
    var group = h.hugGroup;
    var out = {
      available: false, reason: '',
      deposit: inp.newDeposit, rent: inp.newRent,
      housePrice: inp.housePrice, housingValue: 0, seniorDebt: inp.seniorDebt,
      debtRatio: 0, ratioBandId: '', ratioBandLabel: '', ratioBandIdx: -1,
      depositBandId: '', depositBandLabel: '', depositBandLabelLong: '',
      group: group, groupLabel: h.hugGroupLabel,
      rate: 0, days: termDays, years: inp.termMonths / 12,
      fee: 0, surchargeApplied: false, surchargeFee: 0,
      limit: 0, guaranteeLimit: 0, withinLimit: false, seniorOk: false,
      convertedDeposit: 0, convRate: HUG_CONV_RATE, cap5: false, cap7: false,
      capLevel: 'none', termOk: inp.termMonths >= 12,
      eligible: false, eligibleLabel: '계산 불가',
      hfRate: null, hfFee: null, hfLtv: 0, hfBand: '',
      sgiRate: 0, sgiFee: 0,
      discountNote: '할인·할증 전 기준(모바일·전자계약·일시납 각 3%, 저소득 60%·신혼·다자녀 40% 별도)'
    };
    out.available = inp.housePrice > 0 && inp.newDeposit > 0;
    out.sgiRate = SGI_RATES[group];
    if (inp.housePrice > 0 && inp.newDeposit > 0) {
      out.housingValue = inp.housePrice * HUG_LTV;
      out.debtRatio = (inp.seniorDebt + inp.newDeposit) / out.housingValue * 100;
      out.ratioBandIdx = out.debtRatio <= 70 + EPS ? 0 : (out.debtRatio <= 80 + EPS ? 1 : 2);
      out.ratioBandId = HUG_RATIO_BANDS[out.ratioBandIdx].id;
      out.ratioBandLabel = HUG_RATIO_BANDS[out.ratioBandIdx].label;
      var db = HUG_DEPOSIT_BANDS[0];
      for (var i = 0; i < HUG_DEPOSIT_BANDS.length; i++) {
        if (inp.newDeposit <= HUG_DEPOSIT_BANDS[i].max + EPS) { db = HUG_DEPOSIT_BANDS[i]; break; }
      }
      out.depositBandId = db.id;
      out.depositBandLabel = db.label;
      out.rate = HUG_RATES[group][db.id][out.ratioBandIdx];
      out.fee = Math.round(inp.newDeposit * out.rate / 100 * termDays / 365);
      out.surchargeApplied = inp.seniorDebt > out.housingValue * 0.5 + EPS;
      out.surchargeFee = out.surchargeApplied ? Math.round(out.fee * 1.1) : out.fee;
      out.guaranteeLimit = out.housingValue - inp.seniorDebt;
      out.limit = out.guaranteeLimit;
      out.withinLimit = inp.newDeposit <= out.guaranteeLimit + EPS;
      out.seniorOk = inp.seniorDebt <= out.housingValue * HUG_SENIOR_RATIO + EPS;
      out.convertedDeposit = inp.newDeposit + (inp.newRent * 12 / (HUG_CONV_RATE / 100));
      out.cap5 = out.convertedDeposit <= 500000000 + EPS;
      out.cap7 = out.convertedDeposit <= 700000000 + EPS;
      out.capLevel = out.cap5 ? 'all' : (out.cap7 ? 'capital' : 'over');
      if (!out.termOk) {
        out.eligible = false; out.eligibleLabel = '계약기간 1년 미만 — HUG 가입 불가';
      } else if (!out.withinLimit || !out.seniorOk) {
        out.eligible = false;
        out.eligibleLabel = !out.seniorOk && !out.withinLimit ? '가입 불가 — 보증한도·선순위 초과'
          : (!out.seniorOk ? '가입 불가 — 선순위채권 > 주택가액 60%' : '가입 불가 — 보증금 > 보증한도(주택가격×90%−선순위)');
      } else if (out.capLevel === 'over') {
        out.eligible = false; out.eligibleLabel = '가입 불가 — 환산보증금 > 7억(수도권 상한)';
      } else if (out.capLevel === 'capital') {
        out.eligible = true; out.eligibleLabel = '수도권만 가능 — 환산보증금 5억 초과~7억 이하';
      } else {
        out.eligible = true; out.eligibleLabel = '가입 가능 — 한도·선순위·보증금 상한 이내';
      }
      /* HF 참고 */
      out.hfLtv = inp.newDeposit / inp.housePrice * 100;
      out.hfBand = out.hfLtv <= 70 + EPS ? 'le70' : (out.hfLtv <= 80 + EPS ? 'le80' : (out.hfLtv <= 90 + EPS ? 'le90' : 'over'));
      out.hfRate = HF_RATES[out.hfBand] != null ? HF_RATES[out.hfBand] : null;
      out.hfFee = out.hfRate != null ? Math.round(inp.newDeposit * out.hfRate / 100 * termDays / 365) : null;
      out.sgiFee = Math.round(inp.newDeposit * out.sgiRate / 100 * termDays / 365);
    } else {
      out.reason = inp.newDeposit <= 0 && inp.housePrice <= 0 ? '주택 시세·보증금 미입력'
        : (inp.housePrice <= 0 ? '주택 시세 미입력 — HUG 부채비율 계산 불가' : '보증금 0원 — 전세보증금 반환보증 대상 없음');
    }
    return out;
  }

  /* ── 본체 계산 ── */
  function compute(input) {
    var inp = normalize(input);
    var h = housingById(inp.housing);
    var term = termById(inp.term);

    var depDelta = inp.newDeposit - inp.baseDeposit;   /* + = 보증금 증액 */
    var rentDelta = inp.newRent - inp.baseRent;        /* + = 월세 증액 */

    /* 법정 전환율 상한 = min(10%, 기준금리 + 2%) */
    var capRaw = round2(inp.baseRate + RATE_ADD);
    var capRate = round2(Math.min(RATE_CEILING, capRaw));
    var ceilingBound = capRaw >= RATE_CEILING - EPS;

    var isConversion = depDelta !== 0 && rentDelta !== 0 && depDelta * rentDelta < 0;
    var direction = isConversion ? (depDelta > 0 ? 'up' : 'down') : null;
    var changed = depDelta !== 0 || rentDelta !== 0;

    var termMonths = inp.termMonths;
    var years = termMonths / 12;

    /* 전환율 */
    var proposedRate = null;
    if (isConversion) proposedRate = round2((-rentDelta * 12) / depDelta * 100);
    var proposedExact = isConversion ? ((-rentDelta * 12) / depDelta * 100) : null;
    var rateGap = isConversion ? Math.round(((proposedExact || 0) - capRate) * 100) / 100 : null;

    /* 법정 적정 월세/보증금 */
    var legalMonthly = null;     /* 하향(보증금→월세): 법정 상한 월세(=최대) / 상향(월세→보증금): 기준 전환율 적용 월세 */
    var legalDeposit = null;     /* 하향: 이 월세를 정당화하는 최대 보증금 / 상향: 기준 전환율을 맞추는 최소 보증금 */
    var legalMonthlyDelta = null;
    var excessMonthly = 0;       /* 하향: 초과 월세 */
    var excessTerm = 0;
    var depositOver = 0;         /* 상향: 기준 보증금(최소)보다 더 낸 금액 — 클수록 전환율이 낮아 불리 */
    if (isConversion) {
      if (direction === 'down') {
        var converted = -depDelta;                       /* 월세로 전환된 보증금 */
        legalMonthlyDelta = converted * (capRate / 100) / 12;
        legalMonthly = inp.baseRent + legalMonthlyDelta;
        legalDeposit = inp.baseDeposit - ((inp.newRent - inp.baseRent) * 12) / (capRate / 100);
        if (legalDeposit < 0) legalDeposit = 0;
        excessMonthly = Math.max(0, inp.newRent - legalMonthly);
        if (excessMonthly < 0.005) excessMonthly = 0;
        excessTerm = excessMonthly * termMonths;
      } else {
        var convertedUp = depDelta;                      /* 보증금 증액분 */
        var rentSaving = -rentDelta;
        legalMonthlyDelta = convertedUp * (capRate / 100) / 12;
        legalMonthly = Math.max(0, inp.baseRent - legalMonthlyDelta);
        legalDeposit = inp.baseDeposit + (rentSaving * 12) / (capRate / 100);
        depositOver = Math.max(0, inp.newDeposit - legalDeposit);
        if (depositOver < 0.005) depositOver = 0;
      }
    }

    /* 대출금리 비교 */
    var loanRate = inp.loanRate;
    var loanSet = loanRate != null && isConversion;
    var freedDeposit = direction === 'down' ? -depDelta : 0;
    var addedDeposit = direction === 'up' ? depDelta : 0;
    var rentIncreaseAnnual = rentDelta > 0 ? rentDelta * 12 : 0;
    var rentSavingAnnual = rentDelta < 0 ? -rentDelta * 12 : 0;
    var avoidedInterestAnnual = direction === 'down' && loanSet ? round(freedDeposit * loanRate / 100) : 0;
    var addInterestAnnual = direction === 'up' && loanSet ? round(addedDeposit * loanRate / 100) : 0;
    var netAnnual = null;       /* + = 새 조건이 손해(더 부담), − = 이득 */
    var netTerm = null;
    var netMonthly = null;
    if (loanSet) {
      if (direction === 'down') netAnnual = rentIncreaseAnnual - avoidedInterestAnnual;
      else netAnnual = addInterestAnnual - rentSavingAnnual;
      netAnnual = round(netAnnual);
      netTerm = round(netAnnual * years);
      netMonthly = round(netAnnual / 12);
    }

    /* 계약기간 총부담 (월세 합계 + 보증금 증액 대출이자) */
    var loanInterestTerm = direction === 'up' && loanSet ? round(addedDeposit * loanRate / 100 * years) : 0;
    var loanInterestAnnual = direction === 'up' && loanSet ? round(addedDeposit * loanRate / 100) : 0;
    var totalBase = inp.baseRent * termMonths;
    var totalNew = inp.newRent * termMonths + loanInterestTerm;
    var totalDiff = round(totalNew - totalBase);               /* + = 새 조건이 계약기간 더 부담 */
    var totalBaseMonthly = inp.baseRent;
    var totalNewMonthly = inp.newRent + (direction === 'up' && loanSet ? addedDeposit * loanRate / 100 / 12 : 0);
    var legalTotal = null;
    var legalLoanInterestTerm = 0;
    if (isConversion) {
      if (direction === 'down') {
        legalTotal = legalMonthly * termMonths;
      } else {
        legalLoanInterestTerm = loanSet ? Math.max(0, legalDeposit - inp.baseDeposit) * loanRate / 100 * years : 0;
        legalTotal = inp.newRent * termMonths + legalLoanInterestTerm;
      }
    }

    /* 보증료 */
    var fees = computeFees(inp);

    /* 체크리스트 */
    var chkFlags = [inp.chk1, inp.chk2, inp.chk3, inp.chk4];
    var chkItems = [], chkCount = 0, chkUnchecked = [];
    for (var c = 0; c < CHECK_ITEMS.length; c++) {
      var ci = CHECK_ITEMS[c];
      var checked = !!chkFlags[c];
      if (checked) chkCount++; else chkUnchecked.push(ci.short);
      chkItems.push({ id: ci.id, short: ci.short, text: ci.text, detail: ci.detail, checked: checked });
    }

    var flags = {
      hasBase: inp.baseDeposit > 0 || inp.baseRent > 0,
      hasNew: inp.newDeposit > 0 || inp.newRent > 0,
      changed: changed,
      isConversion: isConversion,
      direction: direction,
      overCap: isConversion && proposedExact > capRate + EPS,
      belowCap: isConversion && proposedExact < capRate - EPS,
      ceilingBound: ceilingBound,
      loanSet: loanSet,
      loanWorse: loanSet && netAnnual > EPS,
      loanBetter: loanSet && netAnnual < -EPS,
      feeAvailable: fees.available,
      hugEligible: fees.eligible,
      chkAll: chkCount === 4,
      chkAny: chkCount > 0
    };

    var metrics = {
      name: inp.name, today: inp.today,
      baseRate: inp.baseRate, rateAdd: RATE_ADD, rateCeiling: RATE_CEILING,
      capRaw: capRaw, capRate: capRate, capText: pct2(capRate), ceilingBound: ceilingBound,
      bokAsOf: BOK_RATE_ASOF, bokNext: BOK_NEXT_MEETING,
      capFormula: pctText(inp.baseRate) + '% + ' + RATE_ADD + '% = ' + pct2(capRaw) + (ceilingBound ? ' → 10% 한도 적용' : ' (10% 한도 이내)'),
      housingId: h.id, housingShort: h.short, housingLabel: h.label, hugGroup: h.hugGroup, hugGroupLabel: h.hugGroupLabel,
      termId: term.id, termLabel: term.label, termMonths: termMonths, termYears: years, termDays: fees.days,
      baseDeposit: inp.baseDeposit, baseRent: inp.baseRent, newDeposit: inp.newDeposit, newRent: inp.newRent,
      depDelta: depDelta, rentDelta: rentDelta, freedDeposit: freedDeposit, addedDeposit: addedDeposit,
      direction: direction, isConversion: isConversion, changed: changed,
      proposedRate: proposedRate, proposedExact: proposedExact,
      proposedRateText: isConversion ? pct2(proposedRate) : '—',
      rateGap: rateGap,
      rateGapText: isConversion ? ((rateGap > 0 ? '+' : '') + (Math.round(rateGap * 100) / 100) + '%p') : '—',
      legalMonthly: legalMonthly, legalDeposit: legalDeposit,
      legalMonthlyDelta: legalMonthlyDelta,
      excessMonthly: excessMonthly, excessTerm: excessTerm, depositOver: depositOver,
      rentIncreaseAnnual: rentIncreaseAnnual, rentSavingAnnual: rentSavingAnnual,
      monthlyDiff: rentDelta, annualDiff: rentDelta * 12, termDiff: rentDelta * termMonths,
      loanRate: loanRate, loanSet: loanSet,
      loanInterestTerm: loanInterestTerm, loanInterestAnnual: loanInterestAnnual,
      avoidedInterestAnnual: avoidedInterestAnnual, addInterestAnnual: addInterestAnnual,
      netAnnual: netAnnual, netTerm: netTerm, netMonthly: netMonthly,
      totalBase: totalBase, totalNew: totalNew, totalDiff: totalDiff,
      totalBaseMonthly: totalBaseMonthly, totalNewMonthly: totalNewMonthly,
      legalTotal: legalTotal, legalLoanInterestTerm: legalLoanInterestTerm,
      fees: fees,
      chkCount: chkCount, chkItems: chkItems, chkUnchecked: chkUnchecked, chkUncheckedText: chkUnchecked.join('·')
    };

    var verdict = buildVerdict(inp, metrics, flags);
    var findings = buildFindings(inp, metrics, flags, verdict);

    return { input: inp, metrics: metrics, flags: flags, verdict: verdict, findings: findings };
  }

  /* ── 종합 판정 ── */
  function buildVerdict(inp, m, f) {
    var level, label, badge, title, sub, reasons = [];

    if (!f.hasNew && !f.hasBase) {
      level = 'none'; label = '입력 없음'; badge = '대기';
      title = '보증금·월세를 입력하면 전환율과 법정 상한을 판정합니다';
      sub = '기준 조건(기존 보증금·월세)과 새 조건(비교할 보증금·월세)을 입력하세요';
      reasons.push({ level: 'info', text: '법정 상한 ' + m.capText + ' (기준금리 ' + pctText(m.baseRate) + '% + 2%)' });
      return { level: level, label: label, badge: badge, title: title, sub: sub, reasons: reasons };
    }
    if (!f.changed) {
      level = 'none'; label = '변화 없음'; badge = '동일';
      title = '기준 조건과 새 조건이 같습니다 — 비교할 변화가 없습니다';
      sub = '새 보증금 또는 새 월세를 기준 조건과 다르게 입력하면 전환율을 계산합니다';
      reasons.push({ level: 'info', text: '법정 상한 ' + m.capText + ' (기준금리 ' + pctText(m.baseRate) + '% + 2%)' });
      return { level: level, label: label, badge: badge, title: title, sub: sub, reasons: reasons };
    }
    if (!f.isConversion) {
      level = 'info'; label = '전환 아님'; badge = '비교';
      if (m.depDelta === 0) {
        title = '보증금은 그대로, 월세만 바뀌었습니다 — 전월세 전환율 비교 대상이 아닙니다';
        sub = '보증금 변동 없이 월세만 ' + (m.rentDelta > 0 ? '+' : '') + fmt(m.rentDelta) + '원 바뀌었습니다 · 계약기간 차액 ' + signed(m.termDiff) + '원';
      } else if (m.rentDelta === 0) {
        title = '월세는 그대로, 보증금만 바뀌었습니다 — 전월세 전환율 비교 대상이 아닙니다';
        sub = '보증금이 ' + signed(m.depDelta) + '원 바뀌었습니다 · 월세 변화가 없어 전환율을 계산할 수 없습니다';
      } else {
        title = '보증금과 월세가 같은 방향으로 바뀌었습니다 — 전월세 전환이 아닙니다';
        sub = '보증금 ' + signed(m.depDelta) + '원 · 월세 ' + signed(m.rentDelta) + '원 · 전환은 보증금과 월세가 반대 방향으로 움직일 때입니다';
      }
      reasons.push({ level: 'info', text: '법정 상한 ' + m.capText });
      return { level: level, label: label, badge: badge, title: title, sub: sub, reasons: reasons };
    }

    reasons.push({ level: 'info', text: '법정 상한 ' + m.capText + ' (기준금리 ' + pctText(m.baseRate) + '% + 2%)' });
    var rateChipLevel = f.overCap ? 'bad' : (f.direction === 'down' ? (f.loanWorse ? 'warn' : 'good') : ((f.belowCap || f.loanWorse) ? 'warn' : 'good'));
    reasons.push({ level: rateChipLevel, text: '제안 전환율 ' + m.proposedRateText });

    if (f.direction === 'down') {
      /* 보증금 ↓ → 월세 ↑ : 제7조의2 상한 직접 적용 */
      if (f.overCap) {
        level = 'bad'; label = '법정 상한 초과'; badge = '상한 초과';
        title = '법정 상한 초과 — 제안 전환율 ' + m.proposedRateText + ' > 법정 상한 ' + m.capText;
        sub = '월세가 법정 상한(' + fmt(m.legalMonthly) + '원)보다 월 ' + fmt(m.excessMonthly) + '원 많습니다 · 계약기간 ' + fmt(m.termMonths) + '개월이면 ' + fmt(m.excessTerm) + '원 초과 · 초과 부분은 임차인에게 불리한 약정으로 효력이 없음을 다툴 수 있습니다(주택임대차보호법 제10조)';
        reasons.push({ level: 'bad', text: '초과 월 ' + fmt(m.excessMonthly) + '원' });
        reasons.push({ level: 'bad', text: '기간 초과 ' + fmt(m.excessTerm) + '원' });
      } else if (f.loanWorse) {
        level = 'warn'; label = '주의 (대출금리 대비 손해)'; badge = '주의';
        title = '법정 상한 이내지만 대출금리보다 비쌉니다 — 전환율 ' + m.proposedRateText + ' > 대출 ' + pctText(m.loanRate) + '%';
        sub = '줄어드는 보증금 ' + fmt(m.freedDeposit) + '원을 월세로 바꾸면 연 ' + fmt(m.rentIncreaseAnnual) + '원 더 내지만, 같은 돈을 대출로 유지하면 이자 ' + fmt(m.avoidedInterestAnnual) + '원/년 → 월세 전환이 연 ' + fmt(m.netAnnual) + '원 손해';
        reasons.push({ level: 'warn', text: '대출 유지가 연 ' + fmt(m.netAnnual) + '원 유리' });
      } else {
        level = 'good'; label = '적정'; badge = '적정';
        title = '적정 — 제안 전환율 ' + m.proposedRateText + ' ≤ 법정 상한 ' + m.capText;
        sub = '법정 상한 월세 ' + fmt(m.legalMonthly) + '원 이하입니다 · 법정 여유 월 ' + fmt(Math.max(0, m.legalMonthly - m.newRent)) + '원' +
          (f.loanSet ? (' · 대출금리 ' + pctText(m.loanRate) + '% 대비 ' + (m.netAnnual < -EPS ? ('연 ' + fmt(-m.netAnnual) + '원 유리') : '동일')) : '');
        reasons.push({ level: 'good', text: '월세 전환 유리' });
        if (f.loanSet && m.netAnnual < 0) reasons.push({ level: 'good', text: '대출 대비 연 ' + fmt(-m.netAnnual) + '원 이득' });
      }
    } else {
      /* 보증금 ↑ → 월세 ↓ : 제7조의2는 직접 적용되지 않음 — 같은 비율을 참고 기준으로 유불리 판정 */
      var capsWarn = f.belowCap || f.loanWorse;
      if (capsWarn) {
        level = 'warn'; badge = '주의';
        label = f.belowCap && f.loanWorse ? '주의 (기준 미달·대출금리 손해)' : (f.belowCap ? '주의 (법정 기준 미달)' : '주의 (대출금리 대비 손해)');
        title = '주의 — ';
        if (f.belowCap) title += '전환율 ' + m.proposedRateText + ' < 법정 기준 ' + m.capText;
        if (f.belowCap && f.loanWorse) title += ' · ';
        if (f.loanWorse) title += '대출금리 ' + pctText(m.loanRate) + '%보다 낮아 손해';
        if (!f.belowCap && f.loanWorse) title = '주의 — 대출금리 대비 손해 (전환율 ' + m.proposedRateText + ' < 대출 ' + pctText(m.loanRate) + '%)';
        sub = [];
        if (f.belowCap) sub.push('보증금 ' + fmt(m.addedDeposit) + '원 증액으로 월세 ' + fmt(-m.rentDelta) + '원을 줄이려면 기준 전환율 ' + m.capText + '로는 보증금 ' + fmt(Math.round(m.legalDeposit)) + '원 이상이면 되는데 현재 ' + fmt(m.newDeposit) + '원으로 ' + fmt(Math.round(m.depositOver)) + '원 더 냈습니다');
        if (f.loanWorse) sub.push('증액 대출이자 ' + fmt(m.addInterestAnnual) + '원/년 > 월세 절감 ' + fmt(m.rentSavingAnnual) + '원/년 → 연 ' + fmt(m.netAnnual) + '원 손해');
        sub = sub.join(' · ');
        if (f.belowCap) reasons.push({ level: 'warn', text: '기준 보증금 ' + fmt(Math.round(m.legalDeposit)) + '원 필요' });
        if (f.loanWorse) reasons.push({ level: 'warn', text: '대출 대비 연 ' + fmt(m.netAnnual) + '원 손해' });
      } else {
        level = 'good'; label = '적정 (기준 이상)'; badge = '적정';
        title = '적정 — 제안 전환율 ' + m.proposedRateText + ' ≥ 법정 기준 ' + m.capText + (f.overCap ? ' (임차인에게 유리)' : '');
        sub = '보증금 ' + fmt(m.addedDeposit) + '원 증액으로 월세를 ' + fmt(-m.rentDelta) + '원 줄여 전환율 ' + m.proposedRateText + ' — 법정 기준 전환율 ' + m.capText + ' 이상이라 임차인에게 유리한 조건입니다' +
          (f.loanSet && m.netAnnual < 0 ? (' · 대출금리 ' + pctText(m.loanRate) + '%보다 높아 연 ' + fmt(-m.netAnnual) + '원 이득') : '');
        reasons.push({ level: 'good', text: '기준 전환율 이상' });
        if (f.loanSet && m.netAnnual < 0) reasons.push({ level: 'good', text: '대출 대비 연 ' + fmt(-m.netAnnual) + '원 이득' });
      }
    }

    if (f.isConversion) {
      reasons.push({ level: 'info', text: '법정 ' + (f.direction === 'down' ? '상한 월세 ' + fmt(Math.round(m.legalMonthly)) + '원' : '기준 보증금 ' + fmt(Math.round(m.legalDeposit)) + '원') });
      if (m.fees.available) {
        reasons.push({ level: m.fees.eligible ? (m.fees.capLevel === 'capital' ? 'warn' : 'good') : 'warn', text: 'HUG 보증료 ' + fmt(m.fees.fee) + '원' });
      }
      if (!f.chkAll) reasons.push({ level: 'warn', text: '계약 전 확인 ' + m.chkCount + '/4' });
    }

    return { level: level, label: label, badge: badge, title: title, sub: sub, reasons: reasons };
  }

  /* ── 진단 목록 ── */
  function buildFindings(inp, m, f, v) {
    var out = [];
    function push(level, text, detail, amountText) {
      out.push({ level: level, text: text, detail: detail || '', amountText: amountText || '' });
    }

    /* 1. 종합 판정 */
    push(v.level === 'none' ? 'info' : v.level, v.title, v.sub, v.badge);

    if (!f.isConversion) {
      if (f.changed) {
        push('info', '보증금 차액 ' + signed(m.depDelta) + '원 · 월세 차액 ' + signed(m.monthlyDiff) + '원/월',
          '전월세 전환율은 보증금과 월세가 반대 방향으로 바뀔 때(보증금↓·월세↑ 또는 보증금↑·월세↓) 계산합니다', '계약기간 ' + signed(m.termDiff) + '원');
      } else {
        push('info', '기준 조건과 새 조건이 같습니다', '새 보증금·월세를 바꾸면 법정 전환율 상한과 제안 전환율을 비교합니다', '');
      }
      push('info', '법정 전월세전환율 상한 ' + m.capText,
        '주택임대차보호법 제7조의2 · 시행령 제9조 — min(10%, 한국은행 기준금리 ' + pctText(m.baseRate) + '% + 2%) = ' + m.capFormula,
        m.capText);
      push('info', '참고용 계산기 — 개별 계약은 공인중개사·변호사 등 전문가에게 확인하세요',
        '기준 2027-01-02 · 주택임대차보호법 [시행 2026. 1. 2.] [법률 제21065호] 제7조의2·제10조 · 시행령 제9조 · 한국은행 통화정책방향(2026.11.26) · HUG 전세보증금반환보증 상품안내', '');
      return out;
    }

    /* 2. 법정 상한 산정 */
    push('info', '법정 전월세전환율 상한 = ' + m.capText + ' — ' + m.capFormula,
      '주택임대차보호법 제7조의2(제1호·제2호 중 낮은 비율) · 시행령 제9조① 연 1할(10%) · 제9조② 연 2% · 한국은행 기준금리 ' + pctText(m.baseRate) + '% (' + m.bokAsOf + ' 금통위 ' + (m.baseRate === DEFAULT_BASE_RATE ? '3.00%→3.25% 인상' : '사용자 입력값') + ', 다음 결정 ' + m.bokNext + ') → min(10%, ' + pctText(m.baseRate) + '%+2%) = ' + m.capText,
      m.capText);

    /* 3. 제안 전환율 vs 상한 */
    if (f.direction === 'down') {
      if (f.overCap) {
        push('bad', '제안 전환율 ' + m.proposedRateText + ' — 법정 상한 ' + m.capText + ' 초과 (' + m.rateGapText + ')',
          '보증금 ' + fmt(m.freedDeposit) + '원을 월세로 전환: 월 ' + fmt(m.newRent - m.baseRent) + '원 × 12 ÷ ' + fmt(m.freedDeposit) + '원 = ' + m.proposedRateText + ' · 상한 ' + m.capText + ' 초과분은 임차인에게 불리한 약정으로 효력이 없음을 다툴 수 있습니다(제10조)',
          m.proposedRateText);
      } else {
        push(f.loanWorse ? 'warn' : 'good', '제안 전환율 ' + m.proposedRateText + ' — 법정 상한 ' + m.capText + (f.belowCap ? ' 이내 (' + m.rateGapText + ')' : '과 같음'),
          '보증금 ' + fmt(m.freedDeposit) + '원을 월세로 전환: 월 ' + fmt(m.newRent - m.baseRent) + '원 × 12 ÷ ' + fmt(m.freedDeposit) + '원 = ' + m.proposedRateText,
          m.proposedRateText);
      }
      push(f.overCap ? 'bad' : 'good', '법정 상한 월세 ' + fmt(Math.round(m.legalMonthly)) + '원 (월세 증가 상한 ' + fmt(Math.round(m.legalMonthlyDelta)) + '원)',
        '전환금액 ' + fmt(m.freedDeposit) + '원 × ' + m.capText + ' ÷ 12 = ' + fmt(Math.round(m.legalMonthlyDelta)) + '원 → 기존 월세 ' + fmt(m.baseRent) + '원 + ' + fmt(Math.round(m.legalMonthlyDelta)) + '원 = ' + fmt(Math.round(m.legalMonthly)) + '원 이하',
        fmt(Math.round(m.legalMonthly)) + '원');
      if (m.excessMonthly > 0) {
        push('bad', '초과 월세 ' + fmt(Math.round(m.excessMonthly)) + '원/월 — 계약기간 ' + fmt(m.termMonths) + '개월 ' + fmt(Math.round(m.excessTerm)) + '원',
          '제안 월세 ' + fmt(m.newRent) + '원 − 법정 상한 월세 ' + fmt(Math.round(m.legalMonthly)) + '원 = ' + fmt(Math.round(m.excessMonthly)) + '원/월 · 이 월세가 상한 이내가 되려면 보증금을 ' + fmt(Math.round(m.legalDeposit)) + '원 이하로 낮춰야 합니다 · 제10조에 따라 임차인은 초과 부분의 무효를 주장할 수 있습니다',
          '월 ' + fmt(Math.round(m.excessMonthly)) + '원');
      } else {
        push('good', '법정 상한까지 월 ' + fmt(Math.round(Math.max(0, m.legalMonthly - m.newRent))) + '원 여유',
          '제안 월세 ' + fmt(m.newRent) + '원 ≤ 법정 상한 월세 ' + fmt(Math.round(m.legalMonthly)) + '원 · 이 월세가 상한 이내가 되는 최대 보증금 ' + fmt(Math.round(m.legalDeposit)) + '원',
          '여유 ' + fmt(Math.round(Math.max(0, m.legalMonthly - m.newRent))) + '원/월');
      }
    } else {
      if (f.overCap) {
        push('good', '제안 전환율 ' + m.proposedRateText + ' — 법정 기준 ' + m.capText + ' 이상 (' + m.rateGapText + ', 임차인에게 유리)',
          '보증금 ' + fmt(m.addedDeposit) + '원 증액으로 월세 ' + fmt(-m.rentDelta) + '원 절감: ' + fmt(-m.rentDelta) + '원 × 12 ÷ ' + fmt(m.addedDeposit) + '원 = ' + m.proposedRateText + ' · 제7조의2는 보증금을 월세로 바꿀 때(보증금↓)의 상한이므로 이 방향은 같은 비율을 참고 기준으로만 판정합니다 · 법정 기준보다 높은 전환율이라 임차인에게 유리합니다',
          m.proposedRateText);
      } else if (f.belowCap) {
        push('warn', '제안 전환율 ' + m.proposedRateText + ' — 법정 기준 ' + m.capText + ' 미달 (' + m.rateGapText + ')',
          '보증금 ' + fmt(m.addedDeposit) + '원 증액으로 월세 ' + fmt(-m.rentDelta) + '원 절감: ' + fmt(-m.rentDelta) + '원 × 12 ÷ ' + fmt(m.addedDeposit) + '원 = ' + m.proposedRateText + ' · 같은 월세 절감을 기준 전환율 ' + m.capText + '로 하려면 보증금 ' + fmt(Math.round(m.legalDeposit)) + '원 이상이면 되는데 현재 ' + fmt(m.newDeposit) + '원으로 ' + fmt(Math.round(m.depositOver)) + '원 더 냈습니다 — 참고 기준이며 제7조의2의 직접 상한은 아닙니다',
          m.proposedRateText);
      } else {
        push('good', '제안 전환율 ' + m.proposedRateText + ' — 법정 기준 ' + m.capText + '과 같음',
          '보증금 ' + fmt(m.addedDeposit) + '원 증액으로 월세 ' + fmt(-m.rentDelta) + '원 절감 · 기준 전환율 ' + m.capText + '와 동일한 조건입니다', m.proposedRateText);
      }
      push('info', '법정 기준 보증금 ' + fmt(Math.round(m.legalDeposit)) + '원 (최소) · 기준 적용 월세 ' + fmt(Math.round(m.legalMonthly)) + '원',
        '월세 절감 ' + fmt(m.rentSavingAnnual) + '원/년 ÷ ' + m.capText + ' = 보증금 ' + fmt(Math.round(m.rentSavingAnnual / (m.capRate / 100))) + '원 필요 → 기존 보증금 ' + fmt(m.baseDeposit) + '원 + ' + fmt(Math.round(m.rentSavingAnnual / (m.capRate / 100))) + '원 = ' + fmt(Math.round(m.legalDeposit)) + '원 · 이 방향은 참고 기준(제7조의2는 보증금→월세 전환의 상한)',
        fmt(Math.round(m.legalDeposit)) + '원');
    }

    /* 월·연·계약기간 차액 */
    push('info', '월세 차액 ' + signed(m.monthlyDiff) + '원/월 · 연 ' + signed(m.annualDiff) + '원 · 계약기간 ' + fmt(m.termMonths) + '개월 ' + signed(m.termDiff) + '원',
      '월세 ' + fmt(m.baseRent) + '원 → ' + fmt(m.newRent) + '원 · 계약기간 ' + fmt(m.termMonths) + '개월(' + fmt(m.termDays) + '일) · 보증금 ' + fmt(m.baseDeposit) + '원 → ' + fmt(m.newDeposit) + '원(' + signed(m.depDelta) + '원)' + (m.loanSet && m.direction === 'up' ? ' · 증액 대출이자 계약기간 ' + fmt(Math.round(m.loanInterestTerm)) + '원 포함 새 조건 총부담 ' + fmt(Math.round(m.totalNew)) + '원 vs 기준 ' + fmt(Math.round(m.totalBase)) + '원' : ''),
      signed(m.monthlyDiff) + '원/월');

    /* 5. 대출금리 비교 */
    if (m.loanSet) {
      if (m.direction === 'up') {
        if (f.loanWorse) {
          push('warn', '대출금리 ' + pctText(m.loanRate) + '% 대비 손해 — 연 ' + fmt(m.netAnnual) + '원 (' + fmt(m.termMonths) + '개월 ' + fmt(Math.round(m.netTerm)) + '원)',
            '보증금 증액 ' + fmt(m.addedDeposit) + '원 × 대출금리 ' + pctText(m.loanRate) + '% = 이자 ' + fmt(Math.round(m.addInterestAnnual)) + '원/년 > 월세 절감 ' + fmt(m.rentSavingAnnual) + '원/년 → 차액 ' + fmt(Math.round(m.netAnnual)) + '원/년 손해 · 전환율 ' + m.proposedRateText + ' < 대출금리 ' + pctText(m.loanRate) + '%',
            '연 ' + fmt(Math.round(m.netAnnual)) + '원 손해');
        } else if (f.loanBetter) {
          push('good', '대출금리 ' + pctText(m.loanRate) + '% 대비 이득 — 연 ' + fmt(-m.netAnnual) + '원 (' + fmt(m.termMonths) + '개월 ' + fmt(Math.round(-m.netTerm)) + '원)',
            '보증금 증액 ' + fmt(m.addedDeposit) + '원 × 대출금리 ' + pctText(m.loanRate) + '% = 이자 ' + fmt(Math.round(m.addInterestAnnual)) + '원/년 < 월세 절감 ' + fmt(m.rentSavingAnnual) + '원/년 → 차액 ' + fmt(Math.round(-m.netAnnual)) + '원/년 이득 · 전환율 ' + m.proposedRateText + ' > 대출금리 ' + pctText(m.loanRate) + '% — 보증금 올리고 대출 이자 내는 쪽이 유리',
            '연 ' + fmt(Math.round(-m.netAnnual)) + '원 이득');
        } else {
          push('info', '대출금리 ' + pctText(m.loanRate) + '%와 같음 — 연 손익 0원',
            '증액 대출이자 ' + fmt(Math.round(m.addInterestAnnual)) + '원/년 = 월세 절감 ' + fmt(m.rentSavingAnnual) + '원/년', '0원');
        }
      } else {
        if (f.loanWorse) {
          push('warn', '대출금리 ' + pctText(m.loanRate) + '% 대비 손해 — 연 ' + fmt(m.netAnnual) + '원 (' + fmt(m.termMonths) + '개월 ' + fmt(Math.round(m.netTerm)) + '원)',
            '월세 인상 ' + fmt(m.rentIncreaseAnnual) + '원/년 > 보증금 ' + fmt(m.freedDeposit) + '원을 대출로 유지할 이자 ' + fmt(Math.round(m.avoidedInterestAnnual)) + '원/년 → 차액 ' + fmt(Math.round(m.netAnnual)) + '원/년 손해 · 전환율 ' + m.proposedRateText + ' > 대출금리 ' + pctText(m.loanRate) + '% — 보증금 유지(대출)가 유리',
            '연 ' + fmt(Math.round(m.netAnnual)) + '원 손해');
        } else if (f.loanBetter) {
          push('good', '대출금리 ' + pctText(m.loanRate) + '% 대비 이득 — 연 ' + fmt(-m.netAnnual) + '원 (' + fmt(m.termMonths) + '개월 ' + fmt(Math.round(-m.netTerm)) + '원)',
            '월세 인상 ' + fmt(m.rentIncreaseAnnual) + '원/년 < 보증금 ' + fmt(m.freedDeposit) + '원을 대출로 유지할 이자 ' + fmt(Math.round(m.avoidedInterestAnnual)) + '원/년 → 차액 ' + fmt(Math.round(-m.netAnnual)) + '원/년 이득 · 전환율 ' + m.proposedRateText + ' < 대출금리 ' + pctText(m.loanRate) + '% — 월세 내는 쪽이 유리',
            '연 ' + fmt(Math.round(-m.netAnnual)) + '원 이득');
        } else {
          push('info', '대출금리 ' + pctText(m.loanRate) + '%와 같음 — 연 손익 0원',
            '월세 인상 ' + fmt(m.rentIncreaseAnnual) + '원/년 = 대출 유지 이자 ' + fmt(Math.round(m.avoidedInterestAnnual)) + '원/년', '0원');
        }
      }
    } else {
      push('info', '대출금리 미입력 — 대출 유지 vs 월세 전환 손익분기 생략',
        '전세대출 연이율(예: 4.6%)을 입력하면 보증금 증액 이자와 월세 차이를 비교해 어느 쪽이 유리한지 판정합니다', '—');
    }

    /* 6. HUG 반환보증료 */
    if (m.fees.available) {
      push(m.fees.eligible ? (m.fees.capLevel === 'capital' ? 'warn' : 'good') : 'warn',
        'HUG 전세반환보증료 예상 ' + fmt(m.fees.fee) + '원 (' + fmt(m.termMonths) + '개월 · ' + m.fees.groupLabel + ' 연 ' + m.fees.rate + '%)',
        '보증금 ' + fmt(m.fees.deposit) + '원 × ' + m.fees.rate + '% × ' + m.fees.days + '일 ÷ 365 = ' + fmt(m.fees.fee) + '원 · 부채비율 ' + fmtDec(m.fees.debtRatio, 1) + '% (' + m.fees.ratioBandLabel + ') · 보증금 구간 ' + m.fees.depositBandLabel + ' · 부채비율 = (선순위 ' + fmt(m.fees.seniorDebt) + '원 + 보증금 ' + fmt(m.fees.deposit) + '원) ÷ (주택가격 ' + fmt(m.fees.housePrice) + '원 × 90%) · ' + m.fees.discountNote,
        fmt(m.fees.fee) + '원');
      push(m.fees.eligible ? (m.fees.capLevel === 'capital' ? 'warn' : 'good') : 'warn',
        'HUG 가입 요건 — ' + m.fees.eligibleLabel,
        '보증한도 ' + fmt(Math.round(m.fees.guaranteeLimit)) + '원(주택가격×90%−선순위) vs 보증금 ' + fmt(m.fees.deposit) + '원' + (m.fees.withinLimit ? ' 이내' : ' 초과') + ' · 선순위 ' + fmt(m.fees.seniorDebt) + '원 ' + (m.fees.seniorOk ? '≤' : '>') + ' 주택가액 60%(' + fmt(Math.round(m.fees.housingValue * HUG_SENIOR_RATIO)) + '원)' + ' · 환산보증금 ' + fmt(Math.round(m.fees.convertedDeposit)) + '원(월세×12÷6.5% 포함, HUG 전월세전환율 ' + HUG_CONV_RATE + '%) → ' + (m.fees.capLevel === 'all' ? '수도권 7억·그 외 5억 모두 이내' : (m.fees.capLevel === 'capital' ? '5억 초과~7억 이하 — 수도권만 가능' : '7억 초과 — HUG 상한 초과')) + (m.fees.surchargeApplied ? ' · 선순위 > 주택가액 50%로 보증료 10% 할증 대상(할증 후 ' + fmt(m.fees.surchargeFee) + '원)' : ''),
        m.fees.eligibleLabel);
      push('info', 'HF·SGI 참고 비교 — HF ' + (m.fees.hfFee != null ? (fmt(m.fees.hfFee) + '원 (LTV ' + fmtDec(m.fees.hfLtv, 1) + '% → 연 ' + m.fees.hfRate + '%)') : 'LTV 90% 초과로 대상 아님') + ' · SGI ' + fmt(m.fees.sgiFee) + '원 (연 ' + m.fees.sgiRate + '%)',
        'HF 일반전세지킴보증은 HF 전세자금보증 이용자만 가입 가능(LTV 70%↓ 0.04% · 80%↓ 0.11% · 90%↓ 0.18%) · SGI 전세금보장신용보험은 아파트 0.229%·기타 0.260%(LTV 등 ±30% 가능) — 기관 안내 자료 기준 참고치이므로 신청 전 각 기관 공식 확인 필요',
        'HF ' + (m.fees.hfFee != null ? fmt(m.fees.hfFee) + '원' : '—') + ' · SGI ' + fmt(m.fees.sgiFee) + '원');
    } else {
      push('info', '전세보증금 반환보증료 — ' + m.fees.reason,
        '주택 시세(아파트 KB시세, 그 외 공시가격×140%)와 보증금을 입력하면 HUG 24칸 요율표로 예상 보증료와 가입 가능 여부를 계산합니다', '—');
    }

    /* 7. 체크리스트 */
    if (f.chkAll) {
      push('good', '계약 전 확인 4항목 모두 확인 — 전입신고·확정일자·선순위 확인·계약서 특약·영수증',
        '전입신고 다음 날 0시 대항력(제3조①) · 확정일자 우선변제권(제3조의2②) · 선순위 확인 · 잔금일 등기부 재확인', '4/4');
    } else {
      push('warn', '계약 전 확인 체크리스트 ' + m.chkCount + '/4 — 미확인: ' + m.chkUncheckedText,
        '전입신고(대항력) · 확정일자(우선변제권) · 선순위 권리 확인(등기부 을구·다가구 다른 보증금) · 계약서 특약·영수증 — 하나라도 빠지면 보증금 회수에 불리합니다', m.chkCount + '/4');
    }

    /* 8. 기준금리 변동 안내 */
    push('info', '기준금리 변동 시 상한도 같이 움직입니다 — 다음 금통위 ' + m.bokNext,
      '한국은행 기준금리 ' + pctText(m.baseRate) + '% (' + m.bokAsOf + ' 기준' + (m.baseRate === DEFAULT_BASE_RATE ? ' · 2026.11.26 금통위 3.00%→3.25% 인상' : ' · 사용자 입력값') + ') · 기준금리가 0.25%p 바뀌면 법정 상한도 0.25%p 변동(10% 한도 이내) · 기준금리를 직접 바꿔 미래 시나리오를 계산할 수 있습니다', '상한 ' + m.capText);

    push('info', '참고용 계산기 — 개별 계약은 공인중개사·변호사 등 전문가에게 확인하세요',
      '기준 2027-01-02 · 주택임대차보호법 [시행 2026. 1. 2.] [법률 제21065호] 제7조의2·제10조 · 시행령 [시행 2026. 7. 1.] [대통령령 제36423호] 제9조 · 한국은행 통화정책방향(2026.11.26) · HUG 전세보증금반환보증 상품안내(2025.3.31 요율 개편)·전월세전환율 공지(2026.6.24)', '');

    return out;
  }

  /* ── 요약·CSV ── */
  function summaryText(res) {
    if (!res || !res.metrics) return '';
    var m = res.metrics, v = res.verdict;
    var L = [];
    L.push('[LeaseRate Guard] ' + m.name + ' — ' + m.housingShort + ' · ' + m.termMonths + '개월');
    L.push('법정 전환율 상한: ' + m.capText + ' (' + m.capFormula + ') · 기준금리 ' + pctText(m.baseRate) + '% (' + m.bokAsOf + ' 기준)');
    L.push('기준 조건: 보증금 ' + fmt(m.baseDeposit) + '원 · 월세 ' + fmt(m.baseRent) + '원');
    L.push('새 조건: 보증금 ' + fmt(m.newDeposit) + '원 · 월세 ' + fmt(m.newRent) + '원 (' + signed(m.depDelta) + '원 · 월세 ' + signed(m.monthlyDiff) + '원)');
    if (m.isConversion) {
      L.push('제안 전환율: ' + m.proposedRateText + ' (법정 상한 ' + m.capText + ' 대비 ' + m.rateGapText + ')');
      if (m.direction === 'down') {
        L.push('법정 상한 월세: ' + fmt(Math.round(m.legalMonthly)) + '원' + (m.excessMonthly > 0 ? (' · 초과 월 ' + fmt(Math.round(m.excessMonthly)) + '원 (계약기간 ' + fmt(Math.round(m.excessTerm)) + '원)') : (' · 여유 월 ' + fmt(Math.round(Math.max(0, m.legalMonthly - m.newRent))) + '원')));
      } else {
        L.push('법정 기준 보증금: ' + fmt(Math.round(m.legalDeposit)) + '원 (최소) · 기준 적용 월세 ' + fmt(Math.round(m.legalMonthly)) + '원' + (m.depositOver > 0 ? (' · 기준보다 ' + fmt(Math.round(m.depositOver)) + '원 더 냄') : ''));
      }
    }
    L.push('월세 차액: 월 ' + signed(m.monthlyDiff) + '원 · 연 ' + signed(m.annualDiff) + '원 · 계약기간 ' + fmt(m.termMonths) + '개월 ' + signed(m.termDiff) + '원');
    if (m.loanSet) {
      L.push('대출금리 ' + pctText(m.loanRate) + '% 대비: ' + (m.netAnnual > EPS ? ('연 ' + fmt(m.netAnnual) + '원 손해 (' + fmt(m.termMonths) + '개월 ' + fmt(Math.round(m.netTerm)) + '원)') : (m.netAnnual < -EPS ? ('연 ' + fmt(-m.netAnnual) + '원 이득 (' + fmt(m.termMonths) + '개월 ' + fmt(Math.round(-m.netTerm)) + '원)') : '연 손익 0원')) + ' · 계약기간 총부담 새 조건 ' + fmt(Math.round(m.totalNew)) + '원 vs 기준 ' + fmt(Math.round(m.totalBase)) + '원 (' + signed(Math.round(m.totalDiff)) + '원)');
    } else {
      L.push('대출금리: 미입력 — 계약기간 월세 합계 기준 ' + fmt(Math.round(m.totalBase)) + '원 → ' + fmt(Math.round(m.totalNew)) + '원 (' + signed(Math.round(m.totalDiff)) + '원)');
    }
    if (m.fees.available) {
      L.push('HUG 전세반환보증료 예상: ' + fmt(m.fees.fee) + '원 (' + fmt(m.termMonths) + '개월 · ' + m.fees.groupLabel + ' 연 ' + m.fees.rate + '% · 부채비율 ' + fmtDec(m.fees.debtRatio, 1) + '% · ' + m.fees.depositBandLabel + ') — ' + m.fees.eligibleLabel);
      L.push('참고 3사: HUG ' + fmt(m.fees.fee) + '원 · HF ' + (m.fees.hfFee != null ? fmt(m.fees.hfFee) + '원' : '대상 아님') + ' · SGI ' + fmt(m.fees.sgiFee) + '원');
    } else {
      L.push('HUG 전세반환보증료: ' + m.fees.reason);
    }
    L.push('계약 전 확인: ' + m.chkCount + '/4' + (m.chkCount < 4 ? (' (미확인: ' + m.chkUncheckedText + ')') : ' (모두 확인)'));
    L.push('판정: ' + v.label + ' — ' + v.title);
    L.push('근거: 주택임대차보호법 제7조의2·제10조 · 시행령 제9조(10%·2%) · 한국은행 통화정책방향 2026.11.26(기준금리 3.25%) · HUG 전세보증금반환보증 상품안내');
    L.push('참고용 계산기 — 개별 계약은 공인중개사·변호사 등 전문가에게 확인하세요 (' + m.today + ')');
    return L.join('\n');
  }

  function csvText(res) {
    if (!res || !res.metrics) return '';
    var m = res.metrics, v = res.verdict;
    var rows = ['구분,항목,값,단위/메모'];
    function q(s) { return '"' + String(s == null ? '' : s).replace(/"/g, '""') + '"'; }
    function line(sec, key, val, note) {
      rows.push([sec, key, (typeof val === 'number' ? String(val) : q(val)), q(note || '')].join(','));
    }
    line('기본', '이름', m.name, '');
    line('기본', '주택 유형', m.housingShort, m.housingLabel);
    line('기본', '계약 기간', m.termMonths, '개월 · ' + m.termDays + '일');
    line('기준금리', '한국은행 기준금리', m.baseRate, '% · ' + m.bokAsOf + ' 기준 (다음 결정 ' + m.bokNext + ')');
    line('기준금리', '시행령 이율', m.rateAdd, '% · 주택임대차보호법 시행령 제9조②');
    line('기준금리', '시행령 상한', m.rateCeiling, '% · 시행령 제9조① 연 1할');
    line('기준금리', '법정 전환율 상한', m.capRate, '% · min(10%, 기준금리+2%) · ' + m.capFormula);
    line('기준조건', '보증금', m.baseDeposit, '원');
    line('기준조건', '월세', m.baseRent, '원/월');
    line('새조건', '보증금', m.newDeposit, '원 · 기준 대비 ' + signed(m.depDelta) + '원');
    line('새조건', '월세', m.newRent, '원/월 · 기준 대비 ' + signed(m.monthlyDiff) + '원');
    line('전환', '방향', m.direction === 'down' ? '보증금↓·월세↑ (보증금을 월세로 전환)' : (m.direction === 'up' ? '보증금↑·월세↓ (월세를 보증금으로 전환)' : '전환 아님'), m.isConversion ? '전환율 계산' : '비교 없음');
    line('전환', '제안 전환율', m.proposedRate == null ? '—' : m.proposedRate, m.isConversion ? ('% · 상한 대비 ' + m.rateGapText + ' · (' + Math.abs(m.rentDelta) + '×12)÷' + Math.abs(m.depDelta)) : '');
    line('전환', '법정 상한 월세', m.legalMonthly == null ? '—' : Math.round(m.legalMonthly), m.direction === 'down' ? '원/월 · 이 월세가 상한 이내가 되는 최대 보증금 ' + Math.round(m.legalDeposit) + '원' : (m.isConversion ? '원/월 · 기준 전환율 적용 월세' : ''));
    line('전환', '법정 적정 보증금', m.legalDeposit == null ? '—' : Math.round(m.legalDeposit), m.direction === 'down' ? '원 · 최대(이 이하로 낮춰야 상한 이내)' : (m.isConversion ? '원 · 최소(기준 전환율 충족)' : ''));
    line('전환', '초과 월세', Math.round(m.excessMonthly), '원/월 · 계약기간 ' + Math.round(m.excessTerm) + '원');
    line('전환', '기준 대비 과다 보증금', Math.round(m.depositOver), '원 · 상향(월세→보증금)에서 기준 보증금보다 더 낸 금액');
    line('차액', '월세 차액', m.monthlyDiff, '원/월 · 새 조건 − 기준 조건');
    line('차액', '연 월세 차액', m.annualDiff, '원/년');
    line('차액', '계약기간 월세 차액', m.termDiff, '원 · ' + m.termMonths + '개월');
    line('차액', '계약기간 총부담 기준 조건', Math.round(m.totalBase), '원 · 월세 합계');
    line('차액', '계약기간 총부담 새 조건', Math.round(m.totalNew), '원 · 월세 합계 + 증액 대출이자');
    line('차액', '계약기간 총부담 차액', Math.round(m.totalDiff), '원 · +면 새 조건이 더 부담');
    line('대출', '전세대출 금리', m.loanRate == null ? '미입력' : m.loanRate, m.loanRate == null ? '' : '% · 연이율');
    line('대출', '증액 대출이자', Math.round(m.loanInterestTerm), '원 · 계약기간');
    line('대출', '대출금리 대비 연 손익', m.netAnnual == null ? '—' : Math.round(m.netAnnual), m.netAnnual == null ? '' : '원 · +면 새 조건 손해, −면 이득');
    line('대출', '대출금리 대비 계약기간 손익', m.netTerm == null ? '—' : Math.round(m.netTerm), m.netTerm == null ? '' : '원');
    line('보증료', 'HUG 보증료 예상', m.fees.available ? m.fees.fee : '—', m.fees.available ? ('원 · ' + m.termMonths + '개월 · 연 ' + m.fees.rate + '% · ' + m.fees.groupLabel + ' · 부채비율 ' + m.fees.debtRatio.toFixed(1) + '% (' + m.fees.ratioBandLabel + ') · ' + m.fees.depositBandLabel) : m.fees.reason);
    line('보증료', 'HUG 부채비율', m.fees.available ? Math.round(m.fees.debtRatio * 100) / 100 : '—', m.fees.available ? '% · (선순위 + 보증금) ÷ (주택가격 × 90%)' : '');
    line('보증료', 'HUG 보증한도', m.fees.available ? Math.round(m.fees.guaranteeLimit) : '—', m.fees.available ? '원 · 주택가격×90%−선순위 · ' + (m.fees.withinLimit ? '이내' : '초과') : '');
    line('보증료', 'HUG 환산보증금', m.fees.available ? Math.round(m.fees.convertedDeposit) : '—', m.fees.available ? '원 · 월세×12÷6.5% 포함 · ' + (m.fees.capLevel === 'all' ? '수도권·그 외 모두 이내' : (m.fees.capLevel === 'capital' ? '수도권만 가능' : '7억 초과')) : '');
    line('보증료', 'HUG 가입 가능 여부', m.fees.eligibleLabel, m.fees.available ? ('할인·할증 전 기준 · ' + m.fees.discountNote) : '');
    line('보증료', 'HF 일반전세지킴보증 참고', m.fees.hfFee == null ? '대상 아님' : m.fees.hfFee, m.fees.hfFee == null ? ('LTV ' + m.fees.hfLtv.toFixed(1) + '%') : ('원 · LTV ' + m.fees.hfLtv.toFixed(1) + '% · 연 ' + m.fees.hfRate + '% · HF 전세자금보증 이용자 한정'));
    line('보증료', 'SGI 전세금보장신용보험 참고', m.fees.available ? m.fees.sgiFee : '—', m.fees.available ? ('원 · 연 ' + m.fees.sgiRate + '% · 참고치') : '');
    line('체크', '계약 전 확인 항목', m.chkCount + '/4', m.chkCount < 4 ? ('미확인: ' + m.chkUncheckedText) : '모두 확인');
    line('판정', '판정', v.label, v.title);
    for (var j = 0; j < res.findings.length; j++) {
      var fd = res.findings[j];
      line('진단', fd.level, fd.text, (fd.detail || '') + (fd.amountText ? ' [' + fd.amountText + ']' : ''));
    }
    line('안내', '면책', '참고용 계산기 — 법률 자문 아님 · 개별 계약은 공인중개사·변호사 등 전문가에게 확인하세요', 'LeaseRate Guard');
    return rows.join('\r\n');
  }

  return {
    VERSION: VERSION, EPS: EPS, MAX_SLOTS: MAX_SLOTS, MAX_AMOUNT: MAX_AMOUNT,
    DEFAULT_BASE_RATE: DEFAULT_BASE_RATE, RATE_ADD: RATE_ADD, RATE_CEILING: RATE_CEILING,
    BOK_RATE_ASOF: BOK_RATE_ASOF, BOK_NEXT_MEETING: BOK_NEXT_MEETING, HUG_CONV_RATE: HUG_CONV_RATE,
    HOUSING_TYPES: HOUSING_TYPES, TERMS: TERMS, HUG_DEPOSIT_BANDS: HUG_DEPOSIT_BANDS, HUG_RATIO_BANDS: HUG_RATIO_BANDS,
    HUG_RATES: HUG_RATES, HUG_RATE_ROWS: HUG_RATE_ROWS, HF_RATES: HF_RATES, SGI_RATES: SGI_RATES,
    CHECK_ITEMS: CHECK_ITEMS, PRESETS: PRESETS,
    num: num, clamp: clamp, round: round, round1: round1, round2: round2, floorWon: floorWon,
    fmt: fmt, fmtDec: fmtDec, pctText: pctText, pct2: pct2, signed: signed, todayISO: todayISO,
    housingById: housingById, termById: termById, presetById: presetById,
    presetInput: presetInput, normalize: normalize, computeFees: computeFees, compute: compute,
    summaryText: summaryText, csvText: csvText
  };
});
