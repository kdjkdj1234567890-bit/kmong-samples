/* PestQuote Guard — 방역·소독 용역 견적 검증 엔진
   브라우저와 QuickJS 양쪽에서 동작하는 순수 로직 (서버 전송 없음)

   기준 (2026-12-27 웹 확인 · 법령·단가는 시점과 지자체에 따라 달라짐 — 화면에서 모두 고칠 수 있음)
   · 1회 기준 원가: (사)한국방역협회 「2026년도 소독 대상시설별 방제용역비 원가계산표」 (2026. 1. 1 현재, 1회 실시 기준)
     - 기획재정부 예정가격 작성기준(계약예규 제822호, 2025.12.31.)에 의거 비목별 산출
     - 재료비·노무비·경비·일반관리비·이윤이 포함된 공공 발주(예정가격) 기준 참고값
     - 대상별 기본료(기준 단위) + 기본 단위 초과분 × 추가 단위 단가
       · 식품접객업소(300㎡ 이상): 300㎡ 313,000원 + 추가 ㎡당 170원
       · 숙박업(객실 20실 이상): 20실(500㎡) 217,000원 + 추가 객실(25㎡)당 7,430원
       · 버스 등: 10대(300㎡) 351,000원 + 추가 1대(30㎡)당 14,190원
       · 대합실·공항시설: 300㎡ 219,000원 + ㎡당 190원
       · 대형마트·전통시장: 2,000㎡ 460,000원 + ㎡당 120원
       · 병원급: 1,000㎡ 345,000원 + ㎡당 150원
       · 집단급식소·위탁급식: 300㎡ 313,000원 + ㎡당 170원
       · 기숙사·합숙소: 300㎡ 333,000원 + ㎡당 170원
       · 공연장: 500㎡ 303,000원 + ㎡당 160원
       · 학교: 3,000㎡ 589,000원 + ㎡당 100원
       · 학원: 1,000㎡ 313,000원 + ㎡당 140원
       · 사무실·복합용도: 2,000㎡ 350,000원 + ㎡당 90원
       · 어린이집·유치원: 300㎡ 334,000원 + ㎡당 180원
       · 공동주택: 300세대(1세대 106㎡) 2,438,000원 + 추가 세대(106㎡)당 5,020원
       · 단독주택: 1세대(100㎡) 205,000원 + ㎡당 150원
       · 공동화장실: 1개소(20㎡) 80,000원 + ㎡당 810원
     - 기본 단위 미만 면적은 기본료를 면적 비례로 환산한 참고값
   · 법정 의무소독: 「감염병의 예방 및 관리에 관한 법률 시행규칙」 별표 7 (제36조제4항)
     - 연 9회 이상: 4~9월 매월 1회 · 10~3월 2개월마다 1회
     - 연 5회 이상: 4~9월 2개월마다 1회 · 10~3월 3개월마다 1회
     - 연 3회 이상: 4~9월 3개월마다 1회 · 10~3월 6개월마다 1회
     - 공동화장실(원가계산표 주석): 4~9월 주 3회 이상 · 10~3월 주 1회 이상 (연 104회)
   · 소독업 신고: 감염병예방법 제52조 · 시행규칙 별표 8
     (사무실·창고, 휴대용 초미립자살충제 살포기 1대, 휴대용 연막소독기 2대, 수동식 분무기 3대, 방독면·보안경 5개, 보호복 5벌, 대표자 외 종사자 1명 이상)
   · 판정: 견적 1회 단가 ÷ 기준 1회 원가
     - 80% 미만 → 저가 주의 · 80~110% → 적정 · 110~140% → 주의 · 140% 초과 → 과다청구 의심
   · 방역업체 원가: 인건비 = (작업 + 이동·준비 분) ÷ 60 × 시급, 고정비 배분 = 월 고정비 ÷ 월 방문 건수
     회당 실원가 = 인건비 + 약제·재료비 + 유류·차량비 + 소모품·장비 + 기타 + 고정비 배분
     권장 견적가(목표 마진 m%) = 회당 실원가 ÷ (1 − m), 1,000원 올림
   · 참고: 쥐 방서 먹이통 = 둘레 추정(4×√면적) ÷ 15m, 최소 4개 · 잔류분무 희석액 = 면적 × 40㎖/㎡
   · 2026년 최저임금 시간급 10,320원 (고용노동부)

   숫자는 모두 참고용 시뮬레이션이며 법률·세무 자문이 아니다. */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PQG = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';
  var EPS = 1e-9;
  var MAX_SLOTS = 8;
  var RATIO_LOW = 0.80;        /* 기준 대비 80% 미만 → 저가 주의 */
  var RATIO_HIGH = 1.10;       /* 80~110% → 적정 */
  var RATIO_OVER = 1.40;       /* 140% 초과 → 과다청구 의심 */
  var MAX_AREA = 2000000;      /* ㎡ 상한 */
  var MAX_QUOTE = 1000000000;  /* 원 상한 */
  var MAX_VISITS = 365;        /* 회/년 상한 */
  var MAX_MONTHS = 120;        /* 계약 기간 상한 */
  var MAX_WAGE = 1000000;      /* 시급 상한 */
  var MAX_MINUTES = 600;       /* 분 상한 */
  var MAX_MONTH_VISITS = 10000;
  var DEFAULT_TARGET_MARGIN_PCT = 35;
  var DEFAULT_WAGE_HOURLY = 12000;
  var DEFAULT_CONTRACT_MONTHS = 12;
  var DEFAULT_MONTH_FIXED = 300000;
  var DEFAULT_MONTH_VISITS = 60;
  var MIN_WAGE_2026 = 10320;   /* 고용노동부 고시 2026년 최저임금 시간급 */
  var SPRAY_ML_PER_M2 = 40;    /* 잔류분무 희석액 ㎖/㎡ (노원구시설관리공단 방역·소독 과업지시서) */
  var BAIT_SPACING_M = 15;     /* 쥐 방서 먹이통 간격 15m (10~15m) */
  var BAIT_MIN = 4;
  var ULV_ML_PER_M2 = 0.4;     /* ULV(극미량 연무) 희석액 ㎖/㎡ (제품 용법 예시) */

  var BANDS = {
    '9': { key: '9', visits: 9, label: '연 9회 이상', short: '연 9회', schedule: '4~9월 매월 1회 · 10~3월 2개월마다 1회' },
    '5': { key: '5', visits: 5, label: '연 5회 이상', short: '연 5회', schedule: '4~9월 2개월마다 1회 · 10~3월 3개월마다 1회' },
    '3': { key: '3', visits: 3, label: '연 3회 이상', short: '연 3회', schedule: '4~9월 3개월마다 1회 · 10~3월 6개월마다 1회' },
    '104': { key: '104', visits: 104, label: '주 3회(4~9월) · 주 1회(10~3월)', short: '연 104회', schedule: '4~9월 주 3회 이상 · 10~3월 주 1회 이상' },
    'none': { key: 'none', visits: 0, label: '법정 의무 없음', short: '비의무', schedule: '—' }
  };

  /* unitArea = 1단위가 차지하는 ㎡ (㎡ 시설은 1)
     baseQty × unitArea = 기준면적(㎡), extraAreaM2 = 추가 단위 1개가 차지하는 ㎡
     lawBasis: 'area'(연면적 기준) · 'condition'(인원·석·업종 등 조건) · 'table'(원가계산표 주석) · 'none' */
  var FACILITIES = [
    { id: 'food', opt: '식품접객업소 (300㎡ 이상) · 연 9회', short: '식품접객업소', name: '식품접객업소 (연면적 300㎡ 이상)', unit: '㎡', unitArea: 1, baseQty: 300, baseFee: 313000, extraFee: 170, extraAreaM2: 1, extraName: '㎡', band: '9', lawBasis: 'area', lawMinM2: 300, lawThreshold: '연면적 300㎡', lawCond: '연면적 300㎡ 이상 식품접객업소', group: '식품·외식' },
    { id: 'lodging', opt: '숙박업·관광숙박업소 (20실 이상) · 연 9회', short: '숙박업·관광숙박업소', name: '숙박업·관광숙박업소 (객실 20실 이상)', unit: '실', unitArea: 25, baseQty: 20, baseFee: 217000, extraFee: 7430, extraAreaM2: 25, extraName: '실(25㎡)', band: '9', lawBasis: 'area', lawMinM2: 500, lawThreshold: '객실 20실(500㎡)', lawCond: '객실 수 20실 이상 (1실 25㎡ 환산)', group: '숙박' },
    { id: 'bus', opt: '버스·전세버스·장의차량 · 연 9회', short: '버스·전세버스·장의차량', name: '시내·농어촌·마을·시외·전세버스·장의자동차', unit: '대', unitArea: 30, baseQty: 10, baseFee: 351000, extraFee: 14190, extraAreaM2: 30, extraName: '대(30㎡)', band: '9', lawBasis: 'condition', lawMinM2: null, lawCond: '여객자동차 운수사업법 시행령 제3조(다·라·목 제외) 차량', group: '여객운송' },
    { id: 'terminal', opt: '대합실·공항시설 (300㎡ 이상) · 연 9회', short: '대합실·공항시설', name: '여객대합실(연면적 300㎡ 이상)·공항시설', unit: '㎡', unitArea: 1, baseQty: 300, baseFee: 219000, extraFee: 190, extraAreaM2: 1, extraName: '㎡', band: '9', lawBasis: 'area', lawMinM2: 300, lawThreshold: '연면적 300㎡', lawCond: '항만법 대합실 연면적 300㎡ 이상 (공항시설 포함)', group: '여객운송' },
    { id: 'mart', opt: '대형마트·전통시장 · 연 9회', short: '대형마트·전통시장', name: '대형마트·전문점·백화점·쇼핑센터·복합쇼핑몰·대규모점포·전통시장', unit: '㎡', unitArea: 1, baseQty: 2000, baseFee: 460000, extraFee: 120, extraAreaM2: 1, extraName: '㎡', band: '9', lawBasis: 'condition', lawMinM2: null, lawCond: '유통산업발전법 대규모점포·전통시장', group: '유통' },
    { id: 'hospital', opt: '병원급 의료기관 · 연 9회', short: '병원급 의료기관', name: '종합병원·병원·요양병원·치과병원·한방병원', unit: '㎡', unitArea: 1, baseQty: 1000, baseFee: 345000, extraFee: 150, extraAreaM2: 1, extraName: '㎡', band: '9', lawBasis: 'condition', lawMinM2: null, lawCond: '의료법 제3조 제2항 제3호 병원급 의료기관', group: '의료' },
    { id: 'meal', opt: '집단급식소·위탁급식 · 연 5회', short: '집단급식소·위탁급식', name: '집단급식소(1회 급식 100명 이상)·위탁급식업소(연면적 300㎡ 이상)', unit: '㎡', unitArea: 1, baseQty: 300, baseFee: 313000, extraFee: 170, extraAreaM2: 1, extraName: '㎡', band: '5', lawBasis: 'condition', lawMinM2: null, lawCond: '집단급식소 1회 급식 100명 이상 · 위탁급식 연면적 300㎡ 이상', group: '식품·외식' },
    { id: 'dorm', opt: '기숙사·합숙소 · 연 5회', short: '기숙사·합숙소', name: '기숙사·합숙소(50명 이상)', unit: '㎡', unitArea: 1, baseQty: 300, baseFee: 333000, extraFee: 170, extraAreaM2: 1, extraName: '㎡', band: '5', lawBasis: 'condition', lawMinM2: null, lawCond: '건축법 시행령 별표 1 기숙사 · 합숙소 50명 이상', group: '교육·복지' },
    { id: 'hall', opt: '공연장 · 연 5회', short: '공연장', name: '공연장 (객석 300석 이상)', unit: '㎡', unitArea: 1, baseQty: 500, baseFee: 303000, extraFee: 160, extraAreaM2: 1, extraName: '㎡', band: '5', lawBasis: 'condition', lawMinM2: null, lawCond: '공연법 공연장 객석 300석 이상', group: '문화' },
    { id: 'school', opt: '학교 · 연 5회', short: '학교', name: '초·중·고·대학·특수·각종학교', unit: '㎡', unitArea: 1, baseQty: 3000, baseFee: 589000, extraFee: 100, extraAreaM2: 1, extraName: '㎡', band: '5', lawBasis: 'condition', lawMinM2: null, lawCond: '초·중등교육법·고등교육법 학교', group: '교육·복지' },
    { id: 'academy', opt: '학원 (1,000㎡ 이상) · 연 5회', short: '학원', name: '학원 (연면적 1,000㎡ 이상)', unit: '㎡', unitArea: 1, baseQty: 1000, baseFee: 313000, extraFee: 140, extraAreaM2: 1, extraName: '㎡', band: '5', lawBasis: 'area', lawMinM2: 1000, lawThreshold: '연면적 1,000㎡', lawCond: '연면적 1,000㎡ 이상 학원', group: '교육·복지' },
    { id: 'office', opt: '사무실·복합건축물 (2,000㎡ 이상) · 연 5회', short: '사무실·복합건축물', name: '사무실용·복합용도 건축물 (연면적 2,000㎡ 이상)', unit: '㎡', unitArea: 1, baseQty: 2000, baseFee: 350000, extraFee: 90, extraAreaM2: 1, extraName: '㎡', band: '5', lawBasis: 'area', lawMinM2: 2000, lawThreshold: '연면적 2,000㎡', lawCond: '연면적 2,000㎡ 이상 사무실용·복합용도 건축물', group: '업무시설' },
    { id: 'daycare', opt: '어린이집·유치원 · 연 5회', short: '어린이집·유치원', name: '어린이집·유치원 (50명 이상)', unit: '㎡', unitArea: 1, baseQty: 300, baseFee: 334000, extraFee: 180, extraAreaM2: 1, extraName: '㎡', band: '5', lawBasis: 'condition', lawMinM2: null, lawCond: '어린이집·유치원 50명 이상 수용', group: '교육·복지' },
    { id: 'apartment', opt: '공동주택 (300세대 이상) · 연 3회', short: '공동주택', name: '공동주택 (300세대 이상)', unit: '세대', unitArea: 106, baseQty: 300, baseFee: 2438000, extraFee: 5020, extraAreaM2: 106, extraName: '세대(106㎡)', band: '3', lawBasis: 'area', lawMinM2: 31800, lawThreshold: '300세대(31,800㎡)', lawCond: '300세대 이상 공동주택 (1세대 106㎡ 환산)', group: '주거' },
    { id: 'house', opt: '단독주택 · 비의무', short: '단독주택', name: '단독주택 (1세대 100㎡ 기준)', unit: '㎡', unitArea: 1, baseQty: 100, baseFee: 205000, extraFee: 150, extraAreaM2: 1, extraName: '㎡', band: 'none', lawBasis: 'none', lawMinM2: null, lawCond: '법정 의무소독 대상 아님', group: '주거' },
    { id: 'toilet', opt: '공동화장실 · 연 104회', short: '공동화장실', name: '공동화장실 (1개소 20㎡ 기준)', unit: '㎡', unitArea: 1, baseQty: 20, baseFee: 80000, extraFee: 810, extraAreaM2: 1, extraName: '㎡', band: '104', lawBasis: 'table', lawMinM2: null, lawCond: '4~9월 주 3회 이상 · 10~3월 주 1회 이상 (원가계산표 주석)', group: '공공시설' }
  ];

  var DEFAULT_OPS = {
    workMin: 50, travelMin: 40, wageHourly: DEFAULT_WAGE_HOURLY,
    chemCost: 4500, fuelCost: 3000, supplyCost: 1500, otherCost: 0,
    monthFixed: DEFAULT_MONTH_FIXED, monthVisits: DEFAULT_MONTH_VISITS, targetMarginPct: DEFAULT_TARGET_MARGIN_PCT
  };

  var PRESETS = [
    { id: 'restaurant', label: '식당 500㎡', sub: '적정 · 연 9회 34만원',
      note: '식품접객업 500㎡ · 원가계산표 1회 347,000원(기본료 313,000 + 200㎡×170원) · 법정 연 9회(4~9월 매월 · 10~3월 격월) · 견적 1회 340,000원 → 기준의 98.0% 적정',
      input: { name: '한식당 500㎡', facility: 'food', area: 500, quotePerVisit: 340000, visitsPerYear: 9, setupFee: 0, contractMonths: 12, workMin: 50, travelMin: 40, wageHourly: 12000, chemCost: 4500, fuelCost: 3000, supplyCost: 1500, otherCost: 0, monthFixed: 300000, monthVisits: 60, targetMarginPct: 35 } },
    { id: 'daycare', label: '어린이집 300㎡', sub: '주의 · 연 5회 42만원',
      note: '어린이집 300㎡ · 원가계산표 1회 334,000원 · 법정 연 5회(4~9월 격월 · 10~3월 분기) · 견적 1회 420,000원 + 초기 설치비 100,000원 → 기준의 125.7% 주의',
      input: { name: '어린이집 300㎡', facility: 'daycare', area: 300, quotePerVisit: 420000, visitsPerYear: 5, setupFee: 100000, contractMonths: 12, workMin: 50, travelMin: 40, wageHourly: 12000, chemCost: 4500, fuelCost: 3000, supplyCost: 1500, otherCost: 0, monthFixed: 300000, monthVisits: 60, targetMarginPct: 35 } },
    { id: 'academy', label: '학원 1,000㎡', sub: '과다청구 의심 · 연 5회 52만원',
      note: '학원 1,000㎡ · 원가계산표 1회 313,000원 · 법정 연 5회 · 견적 1회 520,000원 + 초기 300,000원(24개월 계약) → 기준의 166.1% 과다청구 의심',
      input: { name: '학원 1,000㎡', facility: 'academy', area: 1000, quotePerVisit: 520000, visitsPerYear: 5, setupFee: 300000, contractMonths: 24, workMin: 50, travelMin: 40, wageHourly: 12000, chemCost: 4500, fuelCost: 3000, supplyCost: 1500, otherCost: 0, monthFixed: 300000, monthVisits: 60, targetMarginPct: 35 } }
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
  function ceil1000(v) { return Math.ceil((v - 1e-7) / 1000) * 1000; }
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
  function facilityById(id) {
    for (var i = 0; i < FACILITIES.length; i++) if (FACILITIES[i].id === id) return FACILITIES[i];
    return FACILITIES[0];
  }
  function facilityIndex(id) {
    for (var i = 0; i < FACILITIES.length; i++) if (FACILITIES[i].id === id) return i;
    return 0;
  }
  function facilityLabel(id) { return facilityById(id).short; }
  function bandOf(fac) { return BANDS[fac.band] || BANDS.none; }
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
  function facilityBaseM2(fac) { return fac.baseQty * fac.unitArea; }

  /* ── 원가계산표 기준 1회 원가 ── */
  function refCalc(fac, area) {
    var baseM2 = facilityBaseM2(fac);
    var qty = area / fac.unitArea;
    var out = {
      baseM2: baseM2, baseFee: fac.baseFee, extraFee: fac.extraFee, extraAreaM2: fac.extraAreaM2,
      extraName: fac.extraName, overM2: 0, extraSteps: 0, extraAmount: 0, total: 0,
      scaled: false, qty: qty, unit: fac.unit, unitArea: fac.unitArea
    };
    if (!(area > 0)) return out;
    if (area < baseM2 - EPS) {
      out.scaled = true;
      out.total = round(fac.baseFee * area / baseM2);
      return out;
    }
    var over = area - baseM2;
    var steps = fac.extraAreaM2 === 1 ? over : Math.ceil(over / fac.extraAreaM2 - 1e-9);
    out.overM2 = over;
    out.extraSteps = steps;
    out.extraAmount = steps * fac.extraFee;
    out.total = fac.baseFee + out.extraAmount;
    return out;
  }

  /* ── 법정 의무소독 상태 ── */
  function legalStatusFor(fac, area) {
    var band = bandOf(fac);
    var out = { key: 'none', mandatory: false, bandKey: fac.band, visits: band.visits, label: band.label, short: band.short, schedule: band.schedule, text: '' };
    if (fac.lawBasis === 'none') {
      out.key = 'none'; out.mandatory = false;
      out.text = '법정 의무소독 대상 아님 (단독주택)';
      return out;
    }
    if (fac.lawBasis === 'area') {
      var ok = area > 0 && area >= fac.lawMinM2 - EPS;
      out.key = ok ? 'yes' : 'under';
      out.mandatory = ok;
      out.text = ok
        ? ('법정 의무소독 대상 — ' + band.label + ' (' + band.schedule + ')')
        : ('법정 의무소독 대상 아님 — 법정 기준 ' + (fac.lawThreshold || fac.lawCond) + ' 미만');
      return out;
    }
    if (fac.lawBasis === 'condition') {
      out.key = 'condition'; out.mandatory = true;
      out.text = '법정 대상 조건: ' + fac.lawCond + ' — 충족 시 ' + band.label;
      return out;
    }
    if (fac.lawBasis === 'table') {
      out.key = 'table'; out.mandatory = false;
      out.text = '원가계산표 소독횟수 기준: ' + fac.lawCond;
      return out;
    }
    return out;
  }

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
    var facility = d.facility;
    var facOk = false;
    for (var i = 0; i < FACILITIES.length; i++) if (FACILITIES[i].id === facility) facOk = true;
    if (!facOk) { facility = 'food'; flags.clamped.push('facility'); }
    var fac = facilityById(facility);
    var bandVisits = bandOf(fac).visits;
    var defaultVisits = bandVisits > 0 ? bandVisits : 12;
    var visitsRaw = (d.visitsPerYear === '' || d.visitsPerYear == null) ? defaultVisits : d.visitsPerYear;
    var out = {
      preset: d.preset || null,
      today: d.today || todayISO(),
      name: t(d.name).slice(0, 60) || '현장',
      facility: facility,
      area: cl(d.area, 0, MAX_AREA, 'area'),
      quotePerVisit: cl(d.quotePerVisit, 0, MAX_QUOTE, 'quotePerVisit'),
      visitsPerYear: Math.floor(cl(visitsRaw, 0, MAX_VISITS, 'visitsPerYear')),
      setupFee: cl(d.setupFee, 0, MAX_QUOTE, 'setupFee'),
      contractMonths: Math.floor(cl((d.contractMonths === '' || d.contractMonths == null) ? DEFAULT_CONTRACT_MONTHS : d.contractMonths, 1, MAX_MONTHS, 'contractMonths')),
      workMin: cl(d.workMin === '' || d.workMin == null ? DEFAULT_OPS.workMin : d.workMin, 0, MAX_MINUTES, 'workMin'),
      travelMin: cl(d.travelMin === '' || d.travelMin == null ? DEFAULT_OPS.travelMin : d.travelMin, 0, MAX_MINUTES, 'travelMin'),
      wageHourly: cl(d.wageHourly === '' || d.wageHourly == null ? DEFAULT_WAGE_HOURLY : d.wageHourly, 0, MAX_WAGE, 'wageHourly'),
      chemCost: cl(d.chemCost === '' || d.chemCost == null ? DEFAULT_OPS.chemCost : d.chemCost, 0, MAX_QUOTE, 'chemCost'),
      fuelCost: cl(d.fuelCost === '' || d.fuelCost == null ? DEFAULT_OPS.fuelCost : d.fuelCost, 0, MAX_QUOTE, 'fuelCost'),
      supplyCost: cl(d.supplyCost === '' || d.supplyCost == null ? DEFAULT_OPS.supplyCost : d.supplyCost, 0, MAX_QUOTE, 'supplyCost'),
      otherCost: cl(d.otherCost === '' || d.otherCost == null ? DEFAULT_OPS.otherCost : d.otherCost, 0, MAX_QUOTE, 'otherCost'),
      monthFixed: cl(d.monthFixed === '' || d.monthFixed == null ? DEFAULT_MONTH_FIXED : d.monthFixed, 0, 1000000000, 'monthFixed'),
      monthVisits: Math.floor(cl(d.monthVisits === '' || d.monthVisits == null ? DEFAULT_MONTH_VISITS : d.monthVisits, 0, MAX_MONTH_VISITS, 'monthVisits')),
      targetMarginPct: cl(d.targetMarginPct === '' || d.targetMarginPct == null ? DEFAULT_TARGET_MARGIN_PCT : d.targetMarginPct, 0, 80, 'targetMarginPct')
    };
    out.flags = flags;
    return out;
  }

  /* ── 핵심 계산 ── */
  function compute(input) {
    var inp = normalize(input);
    var fac = facilityById(inp.facility);
    var band = bandOf(fac);
    var ref = refCalc(fac, inp.area);
    var ls = legalStatusFor(fac, inp.area);

    var quote = inp.quotePerVisit;
    var visits = inp.visitsPerYear;
    var refPerVisit = ref.total;
    var ratio = refPerVisit > 0 ? quote / refPerVisit : 0;
    var diffPerVisit = quote - refPerVisit;
    var annualQuoteVisits = quote * visits;
    var annualQuote = annualQuoteVisits + inp.setupFee;
    var refAnnualSame = refPerVisit * visits;
    var refAnnualLegal = refPerVisit * band.visits;
    var annualDiff = annualQuoteVisits - refAnnualSame;
    var annualDiffPct = refAnnualSame > 0 ? annualDiff / refAnnualSame : 0;
    var monthlyQuote = annualQuote / 12;
    var contractTotal = quote * visits * inp.contractMonths / 12 + inp.setupFee;
    var setupShare = annualQuote > 0 ? inp.setupFee / annualQuote : 0;
    var extraVisits = band.visits > 0 ? visits - band.visits : 0;
    var extraVisitCost = extraVisits > 0 ? extraVisits * refPerVisit : 0;

    var perimeterM = inp.area > 0 ? 4 * Math.sqrt(inp.area) : 0;
    var baitStations = inp.area > 0 ? Math.max(BAIT_MIN, Math.ceil(perimeterM / BAIT_SPACING_M - 1e-9)) : 0;
    var sprayLiters = round1(inp.area * SPRAY_ML_PER_M2 / 1000);
    var ulvLiters = round1(inp.area * ULV_ML_PER_M2 / 1000);

    var laborCost = round((inp.workMin + inp.travelMin) / 60 * inp.wageHourly);
    var fixedAlloc = inp.monthVisits > 0 ? round(inp.monthFixed / inp.monthVisits) : 0;
    var costPerVisit = laborCost + inp.chemCost + inp.fuelCost + inp.supplyCost + inp.otherCost + fixedAlloc;
    var marginPerVisit = quote - costPerVisit;
    var marginRate = quote > 0 ? marginPerVisit / quote : 0;
    var targetFrac = inp.targetMarginPct / 100;
    var recommendedQuote = (1 - targetFrac) > 0.01 ? ceil1000(costPerVisit / (1 - targetFrac)) : 0;
    if (recommendedQuote > MAX_QUOTE) recommendedQuote = 0;
    var recommendedMargin = recommendedQuote - costPerVisit;
    var annualMargin = marginPerVisit * visits;

    var m = {
      name: inp.name, facilityId: fac.id, facilityShort: fac.short, facilityName: fac.name, facilityGroup: fac.group,
      unit: fac.unit, unitArea: fac.unitArea, area: inp.area, qty: ref.qty,
      baseM2: ref.baseM2, baseFee: ref.baseFee, extraFee: fac.extraFee, extraAreaM2: fac.extraAreaM2, extraName: fac.extraName,
      overM2: ref.overM2, extraSteps: ref.extraSteps, extraAmount: ref.extraAmount, refPerVisit: refPerVisit, refScaled: ref.scaled,
      bandKey: band.key, bandVisits: band.visits, bandLabel: band.label, bandShort: band.short, bandSchedule: band.schedule,
      lawKey: ls.key, mandatory: ls.mandatory, lawText: ls.text, lawCond: fac.lawCond, lawMinM2: fac.lawMinM2, lawThreshold: fac.lawThreshold || '',
      quotePerVisit: quote, visitsPerYear: visits, setupFee: inp.setupFee, contractMonths: inp.contractMonths,
      ratio: ratio, ratioPct: ratio * 100, diffPerVisit: diffPerVisit,
      annualQuote: annualQuote, annualQuoteVisits: annualQuoteVisits, refAnnualSame: refAnnualSame, refAnnualLegal: refAnnualLegal,
      annualDiff: annualDiff, annualDiffPct: annualDiffPct, monthlyQuote: monthlyQuote, contractTotal: contractTotal,
      setupShare: setupShare, extraVisits: extraVisits, extraVisitCost: extraVisitCost,
      perimeterM: perimeterM, baitStations: baitStations, sprayLiters: sprayLiters, ulvLiters: ulvLiters,
      workMin: inp.workMin, travelMin: inp.travelMin, wageHourly: inp.wageHourly,
      chemCost: inp.chemCost, fuelCost: inp.fuelCost, supplyCost: inp.supplyCost, otherCost: inp.otherCost,
      monthFixed: inp.monthFixed, monthVisits: inp.monthVisits, targetMarginPct: inp.targetMarginPct,
      laborCost: laborCost, fixedAlloc: fixedAlloc, costPerVisit: costPerVisit,
      marginPerVisit: marginPerVisit, marginRate: marginRate, breakEven: costPerVisit,
      recommendedQuote: recommendedQuote, recommendedMargin: recommendedMargin, annualMargin: annualMargin
    };

    var verdict = judge(inp, m);
    m.verdictLabel = verdict.label;

    var flags = {
      hasArea: inp.area > 0,
      hasQuote: quote > 0,
      hasCost: costPerVisit > 0,
      clamped: inp.flags.clamped.slice(),
      low: quote > 0 && refPerVisit > 0 && ratio < RATIO_LOW - EPS,
      fair: quote > 0 && refPerVisit > 0 && ratio >= RATIO_LOW - EPS && ratio <= RATIO_HIGH + EPS,
      caution: quote > 0 && refPerVisit > 0 && ratio > RATIO_HIGH + EPS && ratio <= RATIO_OVER + EPS,
      over: quote > 0 && refPerVisit > 0 && ratio > RATIO_OVER + EPS,
      loss: quote > 0 && marginPerVisit < 0,
      meetsTarget: quote > 0 && marginRate + EPS >= targetFrac,
      legalMissing: (ls.mandatory || ls.key === 'table') && band.visits > 0 && visits < band.visits,
      legalExcess: band.visits > 0 && visits > band.visits,
      legalApplies: (ls.mandatory || ls.key === 'table') && band.visits > 0,
      belowBase: ref.scaled,
      nonMandatory: ls.key === 'under' || ls.key === 'none',
      recommendedValid: recommendedQuote > 0
    };

    var findings = diagnose(inp, m, verdict, flags);

    return { input: inp, metrics: m, verdict: verdict, findings: findings, flags: flags, ref: ref, legal: ls };
  }

  /* ── 판정 ── */
  function judge(inp, m) {
    var reasons = [];
    if (!(inp.area > 0)) {
      return { level: 'none', label: '입력 대기', title: '면적을 입력하세요', sub: '시설 유형과 면적을 넣으면 한국방역협회 2026 원가계산표 기준 1회 원가를 계산합니다', reasons: reasons };
    }
    if (!(m.quotePerVisit > 0) || !(m.refPerVisit > 0)) {
      return { level: 'none', label: '입력 대기', title: '견적 1회 단가를 입력하세요', sub: '기준 1회 원가 ' + fmt(m.refPerVisit) + '원 — 견적 단가를 넣으면 기준 대비 판정을 계산합니다', reasons: reasons };
    }
    var r = m.ratio;
    var overPct = fmtDec((r - 1) * 100, 1);
    reasons.push({ level: (r >= RATIO_LOW - EPS && r <= RATIO_HIGH + EPS) ? 'ok' : (r < RATIO_LOW - EPS ? 'info' : (r <= RATIO_OVER + EPS ? 'warn' : 'bad')), text: '기준 대비 ' + pct(r) });
    if (m.lawKey === 'under') {
      reasons.push({ level: 'info', text: '법정 대상 아님 (기준 미만)' });
    } else if (m.lawKey === 'none') {
      reasons.push({ level: 'info', text: '법정 의무 없음' });
    } else if (m.bandVisits > 0) {
      if (m.lawKey === 'table') {
        if (m.visitsPerYear < m.bandVisits) reasons.push({ level: 'bad', text: '원가계산표 주기 미달 (' + m.visitsPerYear + '/' + m.bandVisits + '회)' });
        else if (m.visitsPerYear > m.bandVisits) reasons.push({ level: 'info', text: '기준보다 ' + (m.visitsPerYear - m.bandVisits) + '회 추가' });
        else reasons.push({ level: 'ok', text: '원가계산표 주기 충족' });
      } else if (m.mandatory && m.visitsPerYear < m.bandVisits) reasons.push({ level: 'bad', text: '법정 연 ' + m.bandVisits + '회 미달 (' + m.visitsPerYear + '회)' });
      else if (m.visitsPerYear > m.bandVisits) reasons.push({ level: 'info', text: '법정보다 ' + (m.visitsPerYear - m.bandVisits) + '회 추가' });
      else reasons.push({ level: 'ok', text: '법정 연 ' + m.bandVisits + '회 충족' });
    }
    if (m.costPerVisit > 0) {
      if (m.marginPerVisit < 0) reasons.push({ level: 'bad', text: '적자 ' + fmt(-m.marginPerVisit) + '원/회' });
      else reasons.push({ level: m.marginRate + EPS >= m.targetMarginPct / 100 ? 'ok' : 'warn', text: '마진율 ' + pct(m.marginRate) });
    }
    if (r < RATIO_LOW - EPS) {
      return {
        level: 'info', label: '저가 주의',
        title: '저가 주의 — 기준 원가의 ' + pct(r),
        sub: '견적 ' + fmt(m.quotePerVisit) + '원 < 기준 ' + fmt(m.refPerVisit) + '원 (' + signed(m.diffPerVisit) + '원/회) · 약제·방문 횟수 누락, 소독업 신고 업체 여부, 소독증명서 발급 확인',
        reasons: reasons
      };
    }
    if (r <= RATIO_HIGH + EPS) {
      return {
        level: 'good', label: '적정',
        title: '적정 — 기준 원가의 ' + pct(r),
        sub: '견적 ' + fmt(m.quotePerVisit) + '원 · 기준 ' + fmt(m.refPerVisit) + '원 (' + signed(m.diffPerVisit) + '원/회) · 연간 차액 ' + signed(m.annualDiff) + '원' + (m.mandatory ? ' · 법정 연 ' + m.bandVisits + '회' : ''),
        reasons: reasons
      };
    }
    if (r <= RATIO_OVER + EPS) {
      return {
        level: 'warn', label: '주의',
        title: '주의 — 기준보다 ' + overPct + '% 높음',
        sub: '견적 ' + fmt(m.quotePerVisit) + '원 vs 기준 ' + fmt(m.refPerVisit) + '원 (+' + fmt(m.diffPerVisit) + '원/회) · 연간 +' + fmt(m.annualDiff) + '원',
        reasons: reasons
      };
    }
    return {
      level: 'bad', label: '과다청구 의심',
      title: '과다청구 의심 — 기준보다 ' + overPct + '% 높음',
      sub: '견적 ' + fmt(m.quotePerVisit) + '원 vs 기준 ' + fmt(m.refPerVisit) + '원 (+' + fmt(m.diffPerVisit) + '원/회) · 연간 +' + fmt(m.annualDiff) + '원 · 항목별 내역 요구',
      reasons: reasons
    };
  }

  /* ── 진단 ── */
  function diagnose(inp, m, verdict, flags) {
    var F = [];
    var add = function (level, text, detail, amountText) { F.push({ level: level, text: text, detail: detail || '', amountText: amountText || '' }); };
    if (!flags.hasArea) {
      add('info', '면적을 입력하면 기준 1회 원가를 계산합니다', '시설 유형과 면적을 넣으면 한국방역협회 2026 원가계산표 기본료·추가 단가를 적용합니다');
      return F;
    }
    if (!flags.hasQuote) {
      add('info', '견적 1회 단가를 입력하면 기준 대비 판정을 계산합니다', '기준 1회 원가 ' + fmt(m.refPerVisit) + '원 · 한국방역협회 2026 원가계산표');
      if (m.lawKey === 'under') add('info', '법정 의무소독 대상 아님 — 법정 기준 ' + (m.lawThreshold || m.lawCond) + ' 미만', '면적을 기준 이상으로 올리면 법정 횟수·원가계산표 기본료가 적용됩니다');
      return F;
    }

    /* 기준 대비 판정 */
    if (flags.over) {
      add('bad', '과다청구 의심 — 기준 1회 원가 ' + fmt(m.refPerVisit) + '원 대비 ' + pct(m.ratio) + ' (+' + fmt(m.diffPerVisit) + '원/회)',
        '한국방역협회 2026 원가계산표(2026.1.1. · 기획재정부 예정가격 작성기준) 대비 · 연간 +' + fmt(m.annualDiff) + '원 · 견적서에 약제·방문 횟수·추가 단위 내역을 요구하세요',
        '+' + fmt(m.diffPerVisit) + '원/회');
    } else if (flags.caution) {
      add('warn', '기준보다 ' + fmtDec((m.ratio - 1) * 100, 1) + '% 높음 — 주의 (' + fmt(m.quotePerVisit) + '원 vs 기준 ' + fmt(m.refPerVisit) + '원)',
        '차액 +' + fmt(m.diffPerVisit) + '원/회 · 연간 +' + fmt(m.annualDiff) + '원 · 야간·주말 출장, 추가 약제, 소독증명서 발급 비용이 포함됐는지 확인',
        '+' + fmt(m.diffPerVisit) + '원/회');
    } else if (flags.fair) {
      add('ok', '기준 범위 내 적정 — 기준의 ' + pct(m.ratio),
        '견적 ' + fmt(m.quotePerVisit) + '원 ≤ 기준 ' + fmt(m.refPerVisit) + '원 · ' + signed(m.diffPerVisit) + '원/회 · 연간 ' + signed(m.annualDiff) + '원',
        signed(m.diffPerVisit) + '원/회');
    } else if (flags.low) {
      add('info', '저가 주의 — 기준 원가의 ' + pct(m.ratio) + ' (' + signed(m.diffPerVisit) + '원/회)',
        '약제·방문 횟수 누락, 소독업 신고 업체 여부(감염병예방법 제52조), 소독증명서 발급 가능 여부를 확인하세요',
        signed(m.diffPerVisit) + '원/회');
    }

    /* 법정 의무소독 */
    if (flags.legalMissing) {
      add('bad', (m.lawKey === 'table' ? '원가계산표 소독횟수 미달' : '법정 소독횟수 미달') + ' — 연 ' + m.bandVisits + '회 필요, 견적 ' + m.visitsPerYear + '회',
        (m.lawKey === 'table' ? '한국방역협회 2026 원가계산표 주석 · ' : '감염병의 예방 및 관리에 관한 법률 시행규칙 별표 7 · ') + m.bandSchedule + (m.lawKey === 'table' ? '' : ' · 소독증명서 발급 대상입니다'),
        (m.visitsPerYear - m.bandVisits) + '회');
    } else if (flags.legalApplies && m.visitsPerYear > m.bandVisits) {
      add('info', '법정 최소보다 ' + (m.visitsPerYear - m.bandVisits) + '회 추가 방문 — 기준 원가로 ' + fmt(m.extraVisitCost) + '원',
        '법정 최소 연 ' + m.bandVisits + '회 · 견적 연 ' + m.visitsPerYear + '회 · 해충 발생·계절·A/S 조건이면 추가 필요할 수 있음',
        '+' + (m.visitsPerYear - m.bandVisits) + '회');
    } else if (flags.legalApplies && m.visitsPerYear === m.bandVisits) {
      add('ok', '법정 소독횟수 충족 — 연 ' + m.bandVisits + '회 (' + m.bandLabel + ')',
        m.bandSchedule + (m.lawKey === 'table' ? ' · 공동화장실 원가계산표 주석 기준' : ' · 감염병예방법 시행규칙 별표 7'));
    }
    if (m.lawKey === 'under') {
      add('info', '법정 의무소독 대상 아님 — 법정 기준 ' + (m.lawThreshold || m.lawCond) + ' 미만',
        '원가계산표 기본료를 면적 비례로 환산한 참고값 ' + fmt(m.refPerVisit) + '원/회 (기본료 ' + fmt(m.baseFee) + ' × ' + fmt(m.area) + '/' + fmt(m.baseM2) + ') · 같은 시설 기준이 ' + fmt(m.lawMinM2) + '㎡ 이상이면 법정 대상');
    } else if (m.lawKey === 'none') {
      add('info', '법정 의무소독 대상 아님 — 단독주택', '원가계산표 단독주택 참고가(1세대 100㎡ 기준 ' + fmt(m.baseFee) + '원/회)로 비교합니다');
    } else if (m.lawKey === 'condition') {
      add('info', '법정 대상 조건 — ' + m.lawCond, '조건에 해당하면 ' + m.bandLabel + ' (' + m.bandSchedule + ') · 해당하지 않으면 권장 정기 방역');
    } else if (m.lawKey === 'table') {
      add('info', '공동화장실 — 원가계산표 소독횟수 기준 ' + m.bandLabel, m.bandSchedule + ' · 연 104회 기준');
    }
    if (m.mandatory) {
      add('info', '의무소독은 소독업 신고 업체만 — 소독증명서를 요청하세요',
        '감염병예방법 제52조 · 시행규칙 별표 8 장비 기준(초미립자 살포기 1대·연막소독기 2대·수동식 분무기 3대 이상 등)');
    }

    /* 초기비·계약기간 */
    if (m.setupFee > 0) {
      if (m.setupFee > m.quotePerVisit) {
        add('warn', '초기 설치비 ' + fmt(m.setupFee) + '원이 1회 단가보다 큼', '트랩·장비 소유권, 계약 해지 시 철거·환불 조건을 계약서에 적으세요', fmt(m.setupFee) + '원');
      } else {
        add('info', '초기 설치비 ' + fmt(m.setupFee) + '원 — 연간 견적의 ' + pct(m.setupShare),
          '연간 견적 총액 ' + fmt(m.annualQuote) + '원 (방문분 ' + fmt(m.annualQuoteVisits) + ' + 초기비 ' + fmt(m.setupFee) + ') · 계약기간 ' + m.contractMonths + '개월 총액 ' + fmt(m.contractTotal) + '원',
          fmt(m.setupFee) + '원');
      }
    }
    if (m.contractMonths < 12) {
      add('info', '계약 ' + m.contractMonths + '개월 — 중도해지 위약금·환불 조건 확인', '월 환산 ' + fmt(m.monthlyQuote) + '원 · 계약기간 총액 ' + fmt(m.contractTotal) + '원');
    } else if (m.contractMonths >= 24) {
      add('info', '장기 계약 ' + m.contractMonths + '개월 — 계약기간 총액 ' + fmt(m.contractTotal) + '원',
        '연간 ' + fmt(m.annualQuote) + '원 × ' + fmtDec(m.contractMonths / 12, 1) + '년 · 중도해지 시 잔여 위약금 조항 확인');
    }

    /* 방역업체 원가·마진 */
    if (!flags.hasCost) {
      add('info', '방역업체 원가 0원 — 원가·마진은 참고용', '작업·이동 시간과 약제비를 넣으면 회당 실원가와 권장 견적가를 계산합니다');
    } else if (flags.loss) {
      add('bad', '적자 — 회당 실원가 ' + fmt(m.costPerVisit) + '원 > 견적 ' + fmt(m.quotePerVisit) + '원',
        '회당 ' + signed(m.marginPerVisit) + '원 · 연 ' + m.visitsPerYear + '회 기준 ' + signed(m.annualMargin) + '원 · 손익분기 견적가 ' + fmt(m.breakEven) + '원',
        signed(m.marginPerVisit) + '원/회');
    } else if (!flags.meetsTarget) {
      add('warn', '목표 마진 ' + m.targetMarginPct + '% 미달 — 현재 ' + pct(m.marginRate),
        '회당 마진 ' + fmt(m.marginPerVisit) + '원 · 목표 ' + m.targetMarginPct + '% 권장 견적가 ' + fmt(m.recommendedQuote) + '원 (기준 원가 대비 ' + pct(m.refPerVisit > 0 ? m.recommendedQuote / m.refPerVisit : 0) + ')',
        signed((m.marginRate - m.targetMarginPct / 100) * 100) + '%p');
    } else {
      add('ok', '목표 마진 ' + m.targetMarginPct + '% 달성 — 마진율 ' + pct(m.marginRate),
        '회당 마진 ' + fmt(m.marginPerVisit) + '원 · 손익분기 견적가 ' + fmt(m.breakEven) + '원 · 목표 ' + m.targetMarginPct + '% 권장 견적가 ' + fmt(m.recommendedQuote) + '원',
        '+' + fmt(m.marginPerVisit) + '원/회');
    }
    if (m.chemCost <= 0) {
      add('warn', '약제·재료비 0원 — 원가 누락 의심', '방역업체 약제 원가율은 보통 매출의 10~20% 수준 · 약제 단가와 1회 사용량으로 계산하세요');
    }

    /* 기준 안내 */
    add('info', '원가계산표는 공공 예정가격 기준 — 민간 정찰가와 차이가 있습니다',
      '한국방역협회 2026 원가계산표(계약예규 제822호) · 민간 실속형 정찰가는 30평 이하 월 4~8만 원대 · 모든 단가·횟수는 화면에서 고칠 수 있는 참고값');
    return F;
  }

  /* ── 요약·CSV ── */
  function qtyText(m) {
    var q = m.qty;
    var s = Math.abs(q - Math.round(q)) < 1e-6 ? fmt(q) : fmtDec(q, 1);
    return s + m.unit;
  }
  function refExplain(m) {
    if (m.refScaled) return '기본료 ' + fmt(m.baseFee) + '원 × ' + fmt(m.area) + '/' + fmt(m.baseM2) + '㎡ (기준 미만 면적 비례)';
    if (m.extraSteps > 0) return '기본료 ' + fmt(m.baseFee) + '원 + 추가 ' + m.extraSteps + m.extraName + ' × ' + fmt(m.extraFee) + '원';
    return '기본료 ' + fmt(m.baseFee) + '원 (' + fmt(m.baseM2) + '㎡ 기준)';
  }
  function summaryText(res) {
    if (!res) return '';
    var m = res.metrics, v = res.verdict;
    var L = [];
    L.push('[PestQuote Guard] ' + m.name + ' — ' + m.facilityShort);
    L.push('시설·면적: ' + m.facilityName + ' · ' + fmt(m.area) + '㎡' + (m.unit !== '㎡' ? ' (' + qtyText(m) + ')' : ''));
    L.push('기준 1회 원가: ' + fmt(m.refPerVisit) + '원 (' + refExplain(m) + ') · 한국방역협회 2026 원가계산표');
    L.push('법정 의무소독: ' + m.bandLabel + ' · ' + m.bandSchedule + ' · ' + m.lawText);
    L.push('견적: 1회 ' + fmt(m.quotePerVisit) + '원 × 연 ' + m.visitsPerYear + '회 + 초기 ' + fmt(m.setupFee) + '원 = 연간 ' + fmt(m.annualQuote) + '원');
    L.push('판정: ' + v.label + ' — 기준의 ' + pct(m.ratio) + ' (' + signed(m.diffPerVisit) + '원/회) · 연간 차액 ' + signed(m.annualDiff) + '원');
    L.push('계약 ' + m.contractMonths + '개월 총액 ' + fmt(m.contractTotal) + '원 · 월 환산 ' + fmt(m.monthlyQuote) + '원');
    L.push('방역업체: 회당 실원가 ' + fmt(m.costPerVisit) + '원 · 마진 ' + signed(m.marginPerVisit) + '원 (' + pct(m.marginRate) + ') · 목표 ' + m.targetMarginPct + '% 권장 견적가 ' + (m.recommendedQuote ? fmt(m.recommendedQuote) + '원' : '—'));
    L.push('참고: 쥐 방서 먹이통 ' + m.baitStations + '개(둘레 추정 ' + fmtDec(m.perimeterM, 0) + 'm · 15m 간격) · 잔류분무 희석액 ' + fmtDec(m.sprayLiters, 1) + 'L (㎡당 40㎖)');
    L.push('※ 참고용 시뮬레이션 — 실제 견적·법정 의무 판단은 보건소·계약서 확인. PestQuote Guard');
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
    line('기본', '현장명', m.name, '');
    line('기본', '시설 유형', m.facilityName, m.facilityGroup);
    line('기본', '면적', m.area, '㎡' + (m.unit !== '㎡' ? ' · ' + qtyText(m) : ''));
    line('기본', '기준일', inp.today, '');
    line('원가계산표', '기본료', m.baseFee, '원 · ' + fmt(m.baseM2) + '㎡ 기준');
    line('원가계산표', '추가 단위', m.extraSteps + m.extraName, '추가 ' + m.extraSteps + ' × ' + fmt(m.extraFee) + '원');
    line('원가계산표', '추가료', m.extraAmount, '원');
    line('원가계산표', '기준 1회 원가', m.refPerVisit, '원 · ' + refExplain(m) + (m.refScaled ? ' · 면적 비례 환산' : ''));
    line('법정', '소독횟수 기준', m.bandLabel, m.bandSchedule);
    line('법정', '법정 연간 횟수', m.bandVisits, '회');
    line('법정', '대상 여부', m.lawText, m.lawCond);
    line('법정', '법정 연간 기준 비용', m.refAnnualLegal, '원 · 기준 1회 × ' + m.bandVisits + '회');
    line('견적', '1회 견적 단가', m.quotePerVisit, '원');
    line('견적', '연간 방문 횟수', m.visitsPerYear, '회/년');
    line('견적', '초기 설치비', m.setupFee, '원');
    line('견적', '연간 견적 (방문분)', m.annualQuoteVisits, '원');
    line('견적', '연간 견적 총액', m.annualQuote, '원 · 초기비 포함');
    line('견적', '계약기간 총액', round(m.contractTotal), '원 · ' + m.contractMonths + '개월');
    line('견적', '월 환산', round(m.monthlyQuote), '원/월');
    line('판정', '기준 대비', (m.ratio * 100).toFixed(2), '%');
    line('판정', '회당 차액', m.diffPerVisit, '원 · + 초과 / − 절감');
    line('판정', '연간 차액', m.annualDiff, '원');
    line('판정', '판정', v.label, v.title);
    line('방역업체', '작업 시간', m.workMin, '분/회');
    line('방역업체', '이동·준비 시간', m.travelMin, '분/회');
    line('방역업체', '기사 시급', m.wageHourly, '원/시 · 2026 최저임금 10,320원');
    line('방역업체', '인건비', m.laborCost, '원/회');
    line('방역업체', '약제·재료비', m.chemCost, '원/회');
    line('방역업체', '유류·차량비', m.fuelCost, '원/회');
    line('방역업체', '소모품·장비', m.supplyCost, '원/회');
    line('방역업체', '기타', m.otherCost, '원/회');
    line('방역업체', '고정비 배분', m.fixedAlloc, '원/회 · 월 ' + fmt(m.monthFixed) + '원 ÷ ' + m.monthVisits + '회');
    line('방역업체', '회당 실원가', m.costPerVisit, '원/회');
    line('방역업체', '회당 마진', m.marginPerVisit, '원/회');
    line('방역업체', '마진율', (m.marginRate * 100).toFixed(2), '%');
    line('방역업체', '손익분기 견적가', m.breakEven, '원/회');
    line('방역업체', '권장 견적가', m.recommendedQuote || '해당 없음', '원 · 목표 마진 ' + m.targetMarginPct + '%');
    line('방역업체', '연간 마진', m.annualMargin, '원 · 방문 ' + m.visitsPerYear + '회');
    line('부가', '둘레 추정', round(m.perimeterM), 'm · 4×√면적');
    line('부가', '쥐 방서 먹이통', m.baitStations, '개 · 15m 간격 최소 4개');
    line('부가', '잔류분무 희석액', m.sprayLiters, 'L/회 · ㎡당 40㎖');
    line('부가', 'ULV 희석액', m.ulvLiters, 'L/회 · ㎡당 0.4㎖');
    for (var j = 0; j < res.findings.length; j++) {
      var f = res.findings[j];
      line('진단', f.level, f.text, f.detail + (f.amountText ? ' [' + f.amountText + ']' : ''));
    }
    line('안내', '면책', '참고용 시뮬레이션 — 법률·세무 자문 아님', 'PestQuote Guard');
    return rows.join('\r\n');
  }

  return {
    VERSION: VERSION, EPS: EPS, MAX_SLOTS: MAX_SLOTS,
    RATIO_LOW: RATIO_LOW, RATIO_HIGH: RATIO_HIGH, RATIO_OVER: RATIO_OVER,
    MAX_AREA: MAX_AREA, MAX_QUOTE: MAX_QUOTE, MAX_VISITS: MAX_VISITS, MAX_MONTHS: MAX_MONTHS,
    MAX_WAGE: MAX_WAGE, MAX_MINUTES: MAX_MINUTES, MAX_MONTH_VISITS: MAX_MONTH_VISITS,
    DEFAULT_TARGET_MARGIN_PCT: DEFAULT_TARGET_MARGIN_PCT, DEFAULT_WAGE_HOURLY: DEFAULT_WAGE_HOURLY,
    DEFAULT_CONTRACT_MONTHS: DEFAULT_CONTRACT_MONTHS, DEFAULT_MONTH_FIXED: DEFAULT_MONTH_FIXED, DEFAULT_MONTH_VISITS: DEFAULT_MONTH_VISITS,
    MIN_WAGE_2026: MIN_WAGE_2026, SPRAY_ML_PER_M2: SPRAY_ML_PER_M2, ULV_ML_PER_M2: ULV_ML_PER_M2, BAIT_SPACING_M: BAIT_SPACING_M, BAIT_MIN: BAIT_MIN,
    BANDS: BANDS, FACILITIES: FACILITIES, DEFAULT_OPS: DEFAULT_OPS, PRESETS: PRESETS,
    num: num, max0: max0, clamp: clamp, round: round, round1: round1, ceil1000: ceil1000,
    fmt: fmt, fmtDec: fmtDec, pct: pct, signed: signed, todayISO: todayISO,
    facilityById: facilityById, facilityIndex: facilityIndex, facilityLabel: facilityLabel, facilityBaseM2: facilityBaseM2,
    bandOf: bandOf, presetById: presetById, presetInput: presetInput,
    refCalc: refCalc, legalStatusFor: legalStatusFor, normalize: normalize, compute: compute,
    qtyText: qtyText, refExplain: refExplain,
    summaryText: summaryText, csvText: csvText
  };
});
