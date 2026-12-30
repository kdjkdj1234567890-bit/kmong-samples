/* CareBill Guard — 요양병원·요양시설 본인부담금·비급여 간병비·식대·상급병실·본인부담상한제 정산 검증 엔진
   브라우저와 QuickJS 양쪽에서 동작하는 순수 로직 (서버 전송 없음)

   기준 (2026-12-30 웹 확인 · 제도·수가·상한액은 매년 바뀔 수 있음 — 화면에서 금액은 모두 고칠 수 있음)
   · 요양병원 입원 급여 본인부담: 「국민건강보험법 시행령」 별표 2
     - 요양급여비용 총액(식대 제외)의 20% + 입원 식대의 50%
     - 선택입원군(입원치료보다 요양시설·외래가 적합한 고시 환자군)은 총액의 40% + 식대 50%
   · 2026년 요양병원 1일 정액수가 (점수당 단가 84.2원, 입원료 차등제 적용 전 · 식대·비급여 제외)
     - 의료최고도 71,110원 · 의료고도 61,400원 · 의료중도 50,160원 · 의료경도 48,030원 · 선택입원군 31,980원
     - 급여 식대 일반식 1식 5,150원(치료식 6,540원)의 50% 본인부담 → 3식 30일 231,750원
   · 노인장기요양 시설급여 (2026.1.1 시행 · 보건복지부고시 제2025-247호)
     - 1일 수가: 1등급 93,070원 · 2등급 86,340원 · 3~5등급 81,540원 (요양보호사 2.1:1 이상 배치 기준)
     - 본인부담 20% (40% 감경 12% · 60% 감경 8% · 기초수급 면제) — 3등급 30일 489,240원
   · 본인부담상한제 2026년 진료분 (국민건강보험공단 · 2026.1.1~12.31)
     - 1분위 90만 · 2~3분위 112만 · 4~5분위 173만 · 6~7분위 326만 · 8분위 446만 · 9분위 536만 · 10분위 843만 원
     - 요양병원 입원일수 120일 초과: 1분위 143만 · 2~3분위 181만 · 4~5분위 245만 · 6~7분위 404만 ·
       8분위 580만 · 9분위 698만 · 10분위 1,096만 원
     - 합산 대상은 건강보험 급여 본인부담금만 (비급여·선별급여·전액본인부담·상급병실 2~3인실 입원료 제외)
     - 요양병원은 사전급여 제외 → 사후환급(이듬해 상한액 확정 후 공단 통보) · 장기요양 시설급여 본인부담은 합산 제외
   · 비급여 시장 참고 단가
     - 간병비: 보건복지부 실태조사(2026.5, 227곳·간병인 7,167명 언론 인용) 6대1 월 21~57만 · 4대1 월 35~111만 원
       (= 일 약 7,000~37,000원) · 1:1 개인간병은 별도 계약(일 8~15만 원 수준) · 2027년 간병급여 급여화 추진
     - 요양병원 비급여 식대: 1식 5,000~9,000원 → 3식 일 15,000~27,000원
     - 요양병원 상급병실료 (심평원 비급여 신고 2026.11 · 요양병원 1,218곳):
       1인실 중앙 80,000원 · 2인실 40,000원 · 3인실 20,000원 · 4인실 20,000원 (1일)
     - 요양원 식사재료비 (공단 신고 2026.12 · 4,911곳): 하루 중간값 10,500원 · 상위 10% 12,900원
     - 요양원 상급침실료 (공단 신고 1,989곳): 하루 중간값 6,667원 · 상위 10% 20,000원 · 보호자 서면 신청 시만
     - 기저귀·위생소모품: 기저귀 1팩(10매) 7,000~14,000원 · 하루 4~6매 → 일 3,000~8,000원 수준
   · 판정: 항목별 일당 단가 vs 시장 참고 범위
     - 적정(okMax 이하) · 주의(okMax 초과 ~ warnMax 이하) · 과다(warnMax 초과)
     - 종합: 과다 항목 1개 이상 → 과다청구 의심 · 주의 항목 또는 비급여 비중 60% 이상 또는 급여 기준치 15% 초과 → 주의 · 그 외 적정

   숫자는 모두 참고용 시뮬레이션이며 의료·법률 자문이 아니다. 실제 청구·환급 확정은 기관·국민건강보험공단 확인. */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CBG = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';
  var EPS = 1e-9;
  var MAX_SLOTS = 8;
  var YEAR = 2026;
  var SHARE_WARN_PCT = 60;
  var COPAY_OVER_RATIO = 1.15;
  var COPAY_UNDER_RATIO = 0.85;
  var MAX_DAYS = 31;
  var MIN_DAYS = 1;
  var MAX_MONEY = 1e10;
  var DECILE_COUNT = 10;

  /* 2026 본인부담상한액 (원) — 1~10분위 */
  var CAPS = [900000, 1120000, 1120000, 1730000, 1730000, 3260000, 3260000, 4460000, 5360000, 8430000];
  /* 요양병원 입원일수 120일 초과 시 2026 상한액 (원) */
  var CAPS_120 = [1430000, 1810000, 1810000, 2450000, 2450000, 4040000, 4040000, 5800000, 6980000, 10960000];

  var CAP_BANDS = [
    { id: 'b1', deciles: [1], label: '1분위', cap: 900000, over120: 1430000 },
    { id: 'b2', deciles: [2, 3], label: '2~3분위', cap: 1120000, over120: 1810000 },
    { id: 'b3', deciles: [4, 5], label: '4~5분위', cap: 1730000, over120: 2450000 },
    { id: 'b4', deciles: [6, 7], label: '6~7분위', cap: 3260000, over120: 4040000 },
    { id: 'b5', deciles: [8], label: '8분위', cap: 4460000, over120: 5800000 },
    { id: 'b6', deciles: [9], label: '9분위', cap: 5360000, over120: 6980000 },
    { id: 'b7', deciles: [10], label: '10분위', cap: 8430000, over120: 10960000 }
  ];

  /* 2025년 상한액 (참고 — 2026년 진료분은 위 표 적용) */
  var CAPS_2025 = [890000, 1100000, 1100000, 1700000, 1700000, 3200000, 3200000, 4370000, 5250000, 8260000];

  var HOSPITAL_MEAL_PRICE = 5150;      /* 급여 일반식 1식 */
  var HOSPITAL_MEAL_TREAT = 6540;      /* 급여 치료식 1식 */
  var HOSPITAL_MEAL_COUNT = 3;         /* 1일 3식 */
  var HOSPITAL_COPAY_RATE = 0.20;
  var HOSPITAL_OPTION_RATE = 0.40;

  /* 2026 요양병원 1일 정액수가 (점수당 단가 84.2원 · 입원료 차등제 적용 전) */
  var CLASSES = [
    { id: 'top', short: '의료최고도', label: '의료최고도 (일 71,110원 · 본인부담 20%)', daily: 71110, rate: 0.20,
      note: '690.15점 × 84.2원 + 약제·치료재료 13,000원 = 71,110원' },
    { id: 'high', short: '의료고도', label: '의료고도 (일 61,400원 · 본인부담 20%)', daily: 61400, rate: 0.20,
      note: '634.48점 × 84.2원 + 약제·치료재료 7,980원 = 61,400원' },
    { id: 'mid', short: '의료중도', label: '의료중도 (일 50,160원 · 본인부담 20%)', daily: 50160, rate: 0.20,
      note: '516.96점 × 84.2원 + 약제·치료재료 6,630원 = 50,160원' },
    { id: 'low', short: '의료경도', label: '의료경도 (일 48,030원 · 본인부담 20%)', daily: 48030, rate: 0.20,
      note: '509.01점 × 84.2원 + 약제·치료재료 5,170원 = 48,030원' },
    { id: 'option', short: '선택입원군', label: '선택입원군 (일 31,980원 · 본인부담 40%)', daily: 31980, rate: 0.40,
      note: '329.07점 × 84.2원 + 약제·치료재료 4,270원 = 31,980원 · 입원치료보다 요양시설·외래가 적합한 고시 환자군 — 40%' }
  ];

  /* 2026 노인장기요양 시설급여 1일 수가 (노인요양시설 · 요양보호사 2.1:1 이상 배치) */
  var LTC_DAILY = { 1: 93070, 2: 86340, 3: 81540, 4: 81540, 5: 81540 };
  var LTC_COPAY_RATE = 0.20;
  var LTC_REDUCTION = [
    { id: 'general', label: '일반 (20%)', rate: 0.20 },
    { id: 'r40', label: '40% 감경 (12%)', rate: 0.12 },
    { id: 'r60', label: '60% 감경 (8%)', rate: 0.08 },
    { id: 'free', label: '면제 (0%)', rate: 0 }
  ];

  var CARE_TYPES = [
    { id: 'hospital', short: '요양병원 입원', label: '요양병원 급여 입원 (건강보험 20% · 식대 50%)', isHospital: true, grade: 0 },
    { id: 'ltc1', short: '장기요양 1등급', label: '노인요양시설 · 장기요양 1등급 (본인부담 20% · 일 93,070원)', isHospital: false, grade: 1 },
    { id: 'ltc2', short: '장기요양 2등급', label: '노인요양시설 · 장기요양 2등급 (본인부담 20% · 일 86,340원)', isHospital: false, grade: 2 },
    { id: 'ltc3', short: '장기요양 3등급', label: '노인요양시설 · 장기요양 3등급 (본인부담 20% · 일 81,540원)', isHospital: false, grade: 3 },
    { id: 'ltc4', short: '장기요양 4등급', label: '노인요양시설 · 장기요양 4등급 (본인부담 20% · 일 81,540원)', isHospital: false, grade: 4 },
    { id: 'ltc5', short: '장기요양 5등급', label: '노인요양시설 · 장기요양 5등급 (본인부담 20% · 일 81,540원)', isHospital: false, grade: 5 }
  ];

  /* 항목별 시장 참고 단가 밴드 (1일 기준 · 원) */
  var ITEM_KEYS = ['caregiver', 'meal', 'room', 'supplies'];
  var ITEM_LABEL = { caregiver: '간병비', meal: '식대 비급여', room: '상급병실료', supplies: '기저귀·위생소모품', other: '기타 비급여' };
  var ITEM_SHORT = { caregiver: '간병비', meal: '식대', room: '상급병실', supplies: '기저귀', other: '기타' };

  var BANDS = {
    hospital: {
      caregiver: { okMax: 37000, warnMax: 74000, ref: '공동간병 실태조사 6대1 월 21~57만·4대1 월 35~111만 원(일 약 7,000~37,000원) · 1:1 개인간병은 별도 계약',
        src: '보건복지부 실태조사 2026.5 (227곳·간병인 7,167명, 언론 인용)' },
      meal: { okMax: 27000, warnMax: 36000, ref: '요양병원 비급여 식대 1식 5,000~9,000원 → 3식 일 15,000~27,000원',
        src: '요양병원 공개 비급여 가격(1식 5,000~9,000원)' },
      room: { okMax: 40000, warnMax: 80000, ref: '1인실 중앙 8만 · 2인실 4만 · 3인실 2만 · 4인실 2만 원/일',
        src: '건강보험심사평가원 비급여 진료비 신고 2026.11 (요양병원 1,218곳)' },
      supplies: { okMax: 8000, warnMax: 12000, ref: '기저귀 1팩(10매) 7,000~14,000원 · 하루 4~6매 → 일 3,000~8,000원',
        src: '요양병원 공개 비급여 가격(기저귀 1팩 7,000~14,000원)' }
    },
    ltc: {
      caregiver: { okMax: 0, warnMax: 10000, ref: '요양원 돌봄(요양보호사)은 장기요양 시설급여에 포함 — 별도 간병비 원칙 없음',
        src: '노인장기요양보험법 시행령 · 시설급여 수가에 요양보호사 인건비 포함' },
      meal: { okMax: 10500, warnMax: 12900, ref: '요양원 식사재료비 하루 중간값 10,500원 · 상위 10% 12,900원',
        src: '국민건강보험공단 장기요양기관 신고 2026.12 (4,911곳)' },
      room: { okMax: 6667, warnMax: 20000, ref: '요양원 상급침실 하루 중간값 6,667원 · 상위 10% 20,000원',
        src: '국민건강보험공단 장기요양기관 신고 2026.12 (1,989곳)' },
      supplies: { okMax: 8000, warnMax: 12000, ref: '기저귀 1팩(10매) 7,000~14,000원 · 하루 4~6매 → 일 3,000~8,000원',
        src: '시판 기저귀 가격 · 개인 물품은 비급여' }
    }
  };

  var ITEM_REF_ROWS = [
    { id: 'r-caregiver-h', item: '간병비 (요양병원)', band: '병원', ref: '공동간병 6대1 월 21~57만 · 4대1 월 35~111만 (일 약 7,000~37,000원) / 1:1 개인간병 별도',
      ok: '일 37,000원 이하', warn: '~74,000원', bad: '74,000원 초과', src: '복지부 실태조사 2026.5' },
    { id: 'r-meal-h', item: '식대 비급여 (요양병원)', band: '병원', ref: '1식 5,000~9,000원 → 3식 일 15,000~27,000원 (급여 식대는 1식 5,150원의 50%)',
      ok: '일 27,000원 이하', warn: '~36,000원', bad: '36,000원 초과', src: '요양병원 공개 비급여 가격' },
    { id: 'r-room-h', item: '상급병실료 (요양병원)', band: '병원', ref: '1인실 8만 · 2인실 4만 · 3인실 2만 · 4인실 2만 원/일 (중앙값)',
      ok: '일 40,000원 이하', warn: '~80,000원', bad: '80,000원 초과', src: '심평원 신고 2026.11 (1,218곳)' },
    { id: 'r-caregiver-l', item: '간병비 (요양시설)', band: '시설', ref: '요양원 돌봄은 장기요양 시설급여에 포함 — 별도 간병비 원칙 없음',
      ok: '0원', warn: '일 10,000원 이하', bad: '10,000원 초과', src: '장기요양 시설급여 수가' },
    { id: 'r-meal-l', item: '식사재료비 (요양시설)', band: '시설', ref: '하루 중간값 10,500원 · 상위 10% 12,900원 (수입 4,911곳)',
      ok: '일 10,500원 이하', warn: '~12,900원', bad: '12,900원 초과', src: '공단 신고 2026.12' },
    { id: 'r-room-l', item: '상급침실료 (요양시설)', band: '시설', ref: '하루 중간값 6,667원 · 상위 10% 20,000원 — 보호자 서면 신청 시에만',
      ok: '일 6,667원 이하', warn: '~20,000원', bad: '20,000원 초과', src: '공단 신고 2026.12 (1,989곳)' },
    { id: 'r-supplies', item: '기저귀·위생소모품', band: '공통', ref: '기저귀 1팩(10매) 7,000~14,000원 · 하루 4~6매 → 일 3,000~8,000원',
      ok: '일 8,000원 이하', warn: '~12,000원', bad: '12,000원 초과', src: '공개 비급여 가격' }
  ];

  var CAP_REF_ROWS = [
    { id: 'b1', band: '1분위', deciles: '1분위', cap: '90만 원', over: '143만 원', note: '연평균 보험료 1분위 (지역 13,850원 이하 · 직장 57,790원 이하, 2025년 기준)' },
    { id: 'b2', band: '2~3분위', deciles: '2·3분위', cap: '112만 원', over: '181만 원', note: '2~3분위' },
    { id: 'b3', band: '4~5분위', deciles: '4·5분위', cap: '173만 원', over: '245만 원', note: '4~5분위' },
    { id: 'b4', band: '6~7분위', deciles: '6·7분위', cap: '326만 원', over: '404만 원', note: '6~7분위' },
    { id: 'b5', band: '8분위', deciles: '8분위', cap: '446만 원', over: '580만 원', note: '8분위' },
    { id: 'b6', band: '9분위', deciles: '9분위', cap: '536만 원', over: '698만 원', note: '9분위' },
    { id: 'b7', band: '10분위', deciles: '10분위', cap: '843만 원', over: '1,096만 원', note: '10분위 (최고)' }
  ];

  var PRESETS = [
    {
      id: 'fair', label: '적정 (장기요양 3등급 표준)', sub: '요양원 3등급 · 30일',
      note: '노인요양시설 3등급 · 30일 · 급여 본인부담 489,240원(2026 수가 81,540원 × 30일 × 20%) · 식사재료비 207,000원(일 6,900원) · 기저귀 150,000원(일 5,000원) · 간병비·상급침실 없음 → 비급여 비중 42.2% 적정',
      input: { name: '요양원 3등급 12월분 (적정)', careType: 'ltc3', days: 30, decile: 4, over120: false, patientClass: 'mid',
        copay: 489240, caregiver: 0, meal: 207000, room: 0, supplies: 150000, other: 0, annualPaid: 1500000 }
    },
    {
      id: 'caution', label: '주의 (요양병원 공동간병)', sub: '요양병원 · 30일 · 120일 초과',
      note: '요양병원 의료중도 · 30일 · 급여 본인부담 532,710원(정액 50,160원 × 30일 × 20% + 식대 50% 231,750원) · 공동간병 1,200,000원(일 40,000원 — 주의) · 기저귀 240,000원(일 8,000원) · 기타 50,000원 → 비급여 비중 73.7% 주의 · 120일 초과 상한액(6~7분위 404만) 적용 → 예상 환급 92,710원',
      input: { name: '요양병원 공동간병 (주의)', careType: 'hospital', days: 30, decile: 6, over120: true, patientClass: 'mid',
        copay: 532710, caregiver: 1200000, meal: 0, room: 0, supplies: 240000, other: 50000, annualPaid: 3600000 }
    },
    {
      id: 'over', label: '과다청구 의심 (고액 비급여·상급병실)', sub: '요양병원 · 1인실 · 개인간병',
      note: '요양병원 의료고도 · 30일 · 급여 600,150원 · 간병비 2,700,000원(일 90,000원 과다) · 식대 비급여 1,200,000원(일 40,000원 과다) · 상급병실 3,000,000원(일 100,000원 과다) · 기저귀 450,000원(일 15,000원 과다) · 기타 300,000원 → 비급여 비중 92.7% 과다청구 의심 · 예상 환급 870,150원',
      input: { name: '요양병원 1인실 고액 청구 (과다청구 의심)', careType: 'hospital', days: 30, decile: 4, over120: false, patientClass: 'high',
        copay: 600150, caregiver: 2700000, meal: 1200000, room: 3000000, supplies: 450000, other: 300000, annualPaid: 2000000 }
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
  function careTypeById(id) { return byId(CARE_TYPES, id, CARE_TYPES[0]); }
  function classById(id) { return byId(CLASSES, id, CLASSES[2]); }
  function presetById(id) { return byId(PRESETS, id, null); }

  function capForDecile(decile, over120) {
    var d = clamp(round(num(decile)) || 1, 1, DECILE_COUNT);
    var arr = over120 ? CAPS_120 : CAPS;
    return arr[d - 1];
  }
  function bandForDecile(decile) {
    var d = clamp(round(num(decile)) || 1, 1, DECILE_COUNT);
    for (var i = 0; i < CAP_BANDS.length; i++) if (CAP_BANDS[i].deciles.indexOf(d) >= 0) return CAP_BANDS[i];
    return CAP_BANDS[0];
  }
  function decileLabel(decile) {
    var d = clamp(round(num(decile)) || 1, 1, DECILE_COUNT);
    var b = bandForDecile(d);
    return d + '분위 (' + b.label + ' · 2026 상한 ' + fmt(CAPS[d - 1]) + '원' + (b.over120 ? ' · 120일 초과 ' + fmt(CAPS_120[d - 1]) + '원' : '') + ')';
  }
  function decileOptionLabel(decile) {
    var d = clamp(round(num(decile)) || 1, 1, DECILE_COUNT);
    var b = bandForDecile(d);
    return d + '분위 — 일반 ' + fmt(CAPS[d - 1]) + '원 / 요양병원 120일 초과 ' + fmt(CAPS_120[d - 1]) + '원';
  }

  /* ── 입력 정규화 ── */
  function normalize(input) {
    var d = input || {};
    var ct = careTypeById(d.careType);
    var days = round(num(d.days));
    if (!(days >= MIN_DAYS)) days = days === 0 ? 30 : MIN_DAYS;
    days = clamp(days, MIN_DAYS, MAX_DAYS);
    var decile = round(num(d.decile));
    if (!(decile >= 1)) decile = 4;
    decile = clamp(decile, 1, DECILE_COUNT);
    var pc = classById(d.patientClass);
    var money = function (v) { return clamp(num(v), 0, MAX_MONEY); };
    var name = String(d.name == null ? '' : d.name).trim().slice(0, 60);
    return {
      preset: d.preset || null,
      today: d.today || todayISO(),
      name: name || '요양 청구서',
      careType: ct.id,
      days: days,
      decile: decile,
      over120: ct.isHospital ? !!d.over120 : false,
      patientClass: pc.id,
      copay: money(d.copay),
      caregiver: money(d.caregiver),
      meal: money(d.meal),
      room: money(d.room),
      supplies: money(d.supplies),
      other: money(d.other),
      annualPaid: money(d.annualPaid)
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

  /* ── 항목별 참고 단가 판정 ── */
  function bandsFor(item, isHospital) {
    var bag = isHospital ? BANDS.hospital : BANDS.ltc;
    return bag[item] || null;
  }
  function judgeItemAmount(amount, days, item, isHospital) {
    var band = bandsFor(item, isHospital);
    var daily = days > 0 ? amount / days : 0;
    if (!(amount > 0)) {
      return { level: 'none', label: '해당 없음', amount: 0, daily: 0, okMax: band.okMax, warnMax: band.warnMax,
        ref: band.ref, src: band.src, ratioPct: 0, excess: 0, overPct: 0 };
    }
    var level, label;
    if (band.okMax > 0 && daily <= band.okMax + EPS) { level = 'ok'; label = '적정'; }
    else if (band.okMax <= 0) {
      if (daily <= EPS) { level = 'ok'; label = '적정'; }
      else if (daily <= band.warnMax + EPS) { level = 'warn'; label = '주의'; }
      else { level = 'bad'; label = '과다'; }
    }
    else if (daily <= band.warnMax + EPS) { level = 'warn'; label = '주의'; }
    else { level = 'bad'; label = '과다'; }
    var excess = level === 'bad' ? Math.max(0, amount - band.warnMax * days) : 0;
    var ratioPct = band.okMax > 0 ? round1(daily / band.okMax * 100) : (daily > 0 ? 9999 : 0);
    var overPct = (level === 'bad' && band.warnMax > 0) ? round1(daily / band.warnMax * 100) : 0;
    return { level: level, label: label, amount: amount, daily: daily, okMax: band.okMax, warnMax: band.warnMax,
      ref: band.ref, src: band.src, ratioPct: ratioPct, excess: excess, overPct: overPct };
  }

  /* ── 급여 본인부담 기준치 (2026 수가 기준) ── */
  function copayReference(inp) {
    var ct = careTypeById(inp.careType);
    var days = inp.days;
    if (ct.isHospital) {
      var pc = classById(inp.patientClass);
      var treatment = pc.daily * days * pc.rate;
      var meal = HOSPITAL_MEAL_PRICE * HOSPITAL_MEAL_COUNT * days * 0.5;
      var total = round(treatment + meal);
      return {
        kind: 'hospital', expected: total, treatment: round(treatment), meal: round(meal),
        daily: pc.daily, rate: pc.rate, days: days, classShort: pc.short, classLabel: pc.label, classNote: pc.note,
        text: '2026 정액수가 ' + fmt(pc.daily) + '원 × ' + days + '일 × ' + fmtDec(pc.rate * 100, 0) + '% = ' + fmt(treatment) +
          '원 + 식대 50% ' + fmt(meal) + '원(1식 ' + fmt(HOSPITAL_MEAL_PRICE) + '원 × 3식 × 50%) = ' + fmt(total) + '원'
      };
    }
    var grade = ct.grade;
    var daily = LTC_DAILY[grade];
    var exp = round(daily * days * LTC_COPAY_RATE);
    return {
      kind: 'ltc', expected: exp, treatment: exp, meal: 0,
      daily: daily, rate: LTC_COPAY_RATE, days: days, grade: grade,
      classShort: grade + '등급', classLabel: '장기요양 ' + grade + '등급',
      text: '2026 장기요양 시설급여 ' + grade + '등급 ' + fmt(daily) + '원 × ' + days + '일 × 20% = ' + fmt(exp) + '원'
    };
  }

  /* ── 본체 계산 ── */
  function compute(input) {
    var inp = normalize(input);
    var ct = careTypeById(inp.careType);
    var isH = ct.isHospital;
    var days = inp.days;
    var band = bandForDecile(inp.decile);
    var capBase = capForDecile(inp.decile, false);
    var cap = isH ? capForDecile(inp.decile, inp.over120) : capBase;
    var over120Applied = isH && inp.over120;

    var ref = copayReference(inp);
    var copay = inp.copay;
    var copayRatio = ref.expected > 0 ? copay / ref.expected : 0;
    var copayDelta = copay - ref.expected;

    var items = {};
    var badLabels = [], warnLabels = [];
    var badCount = 0, warnCount = 0;
    for (var i = 0; i < ITEM_KEYS.length; i++) {
      var k = ITEM_KEYS[i];
      var r = judgeItemAmount(inp[k], days, k, isH);
      items[k] = r;
      if (r.level === 'bad') { badCount++; badLabels.push(ITEM_SHORT[k]); }
      else if (r.level === 'warn') { warnCount++; warnLabels.push(ITEM_SHORT[k]); }
    }

    var nonBenefit = inp.caregiver + inp.meal + inp.room + inp.supplies + inp.other;
    var total = copay + nonBenefit;
    var share = total > 0 ? nonBenefit / total : 0;
    var sharePct = round1(share * 100);
    var perDayTotal = days > 0 ? total / days : 0;
    var perDayNonBenefit = days > 0 ? nonBenefit / days : 0;
    var perDayCopay = days > 0 ? copay / days : 0;

    var eligibleAnnual = inp.annualPaid + (isH ? copay : 0);
    var capUsage = cap > 0 ? eligibleAnnual / cap : 0;
    var capUsagePct = round1(capUsage * 100);
    var refund = Math.max(0, eligibleAnnual - cap);
    var finalBurden = Math.max(0, total - refund);

    var shareHigh = sharePct >= SHARE_WARN_PCT - 1e-9;
    var copayOver = ref.expected > 0 && copayRatio > COPAY_OVER_RATIO + EPS;
    var copayUnder = ref.expected > 0 && copayRatio < COPAY_UNDER_RATIO - EPS;
    var hasInput = total > 0;

    var flags = {
      hasInput: hasInput, badCount: badCount, warnCount: warnCount,
      shareHigh: shareHigh, copayOver: copayOver, copayUnder: copayUnder,
      over: badCount > 0, warn: badCount === 0 && (warnCount > 0 || shareHigh || copayOver),
      ok: hasInput && badCount === 0 && warnCount === 0 && !shareHigh && !copayOver,
      refund: refund > 0, over120Applied: over120Applied, isHospital: isH
    };

    /* ── 종합 판정 ── */
    var level, label, title, sub;
    var reasons = [];
    if (!hasInput) {
      level = 'none'; label = '입력 대기';
      title = '입력 대기 — 청구서 금액을 넣어 주세요';
      sub = '급여 본인부담금과 비급여 항목을 넣으면 비급여 비중·항목별 단가·본인부담상한제 환급액을 계산합니다';
    } else if (flags.over) {
      level = 'bad'; label = '과다청구 의심';
      title = '과다청구 의심 — 과다 항목 ' + badCount + '개 (' + badLabels.join('·') + ')';
      sub = '월 청구액 ' + fmt(total) + '원 중 비급여 ' + fmt(nonBenefit) + '원 (비중 ' + fmtDec(sharePct, 1) + '%) · 시장 참고 상한을 넘은 항목의 단가 근거를 원무과에 확인하세요';
    } else if (flags.warn) {
      level = 'warn'; label = '주의';
      var wr = [];
      for (var j = 0; j < warnLabels.length; j++) wr.push(warnLabels[j] + ' 주의');
      if (shareHigh) wr.push('비급여 비중 ' + fmtDec(sharePct, 1) + '%');
      if (copayOver) wr.push('급여 기준치 초과 ' + fmt(Math.abs(copayDelta)) + '원');
      title = '주의 — ' + wr.join(' · ');
      sub = '월 청구액 ' + fmt(total) + '원 (급여 ' + fmt(copay) + '원 + 비급여 ' + fmt(nonBenefit) + '원) · 주의 항목의 단가·청구 근거를 원무과에 확인하세요';
    } else {
      level = 'ok'; label = '적정';
      title = '적정 — 비급여 비중 ' + fmtDec(sharePct, 1) + '%';
      sub = '월 청구액 ' + fmt(total) + '원 (급여 ' + fmt(copay) + '원 + 비급여 ' + fmt(nonBenefit) + '원) · 평가 항목 모두 시장 참고 범위 이내';
    }

    /* 이유 칩 */
    if (hasInput) {
      reasons.push({ level: copayOver ? 'warn' : (copayUnder ? 'info' : 'ok'), text: '급여 본인부담 ' + fmt(copay) + '원 (2026 기준치 ' + fmt(ref.expected) + '원 · ' + fmtDec(copayRatio * 100, 1) + '%)' });
      for (var q = 0; q < ITEM_KEYS.length; q++) {
        var kk = ITEM_KEYS[q], it = items[kk];
        if (it.amount > 0) reasons.push({ level: it.level, text: ITEM_SHORT[kk] + ' ' + it.label + ' (일 ' + fmt(it.daily) + '원)' });
      }
      reasons.push({ level: shareHigh ? 'warn' : 'ok', text: '비급여 비중 ' + fmtDec(sharePct, 1) + '% (일 ' + fmt(perDayNonBenefit) + '원)' });
      reasons.push({ level: refund > 0 ? 'ok' : 'info', text: '상한제 예상 환급 ' + fmt(refund) + '원' });
      reasons.push({ level: 'info', text: '실질 최종 부담 ' + fmt(finalBurden) + '원' });
    }

    var metrics = {
      name: inp.name, today: inp.today,
      careType: ct.id, careShort: ct.short, careLabel: ct.label, isHospital: isH, grade: ct.grade || 0,
      days: days, decile: inp.decile, bandLabel: band.label,
      over120: inp.over120, over120Applied: over120Applied, capBase: capBase, cap: cap,
      patientClass: ref.classShort, patientClassLabel: ref.classLabel, patientClassNote: ref.classNote || '',
      copay: copay, copayRef: ref.expected, copayRefText: ref.text, copayRatioPct: round1(copayRatio * 100),
      copayDelta: copayDelta, copayRefDaily: ref.daily, copayRefRatePct: round(ref.rate * 100),
      copayRefMeal: ref.meal || 0,
      caregiver: inp.caregiver, meal: inp.meal, room: inp.room, supplies: inp.supplies, other: inp.other,
      nonBenefit: nonBenefit, total: total, share: share, sharePct: sharePct,
      perDayTotal: perDayTotal, perDayNonBenefit: perDayNonBenefit, perDayCopay: perDayCopay,
      annualPaid: inp.annualPaid, eligibleAnnual: eligibleAnnual, capUsage: capUsage, capUsagePct: capUsagePct,
      refund: refund, finalBurden: finalBurden,
      items: items
    };

    var findings = buildFindings(inp, metrics, flags, level, label);

    return {
      input: inp, metrics: metrics, flags: flags, items: items,
      verdict: { level: level, label: label, title: title, sub: sub, reasons: reasons },
      findings: findings
    };
  }

  /* ── 진단 문구 ── */
  function buildFindings(inp, m, f, level, label) {
    var out = [];
    var isH = m.isHospital;

    /* 1. 종합 판정 */
    if (f.hasInput) {
      if (f.over) {
        out.push({ level: 'bad', text: '과다청구 의심 — 과다 항목 ' + f.badCount + '개', amountText: '월 ' + fmt(m.total) + '원',
          detail: m.total ? ('월 청구액 ' + fmt(m.total) + '원 중 비급여 ' + fmt(m.nonBenefit) + '원 (비중 ' + fmtDec(m.sharePct, 1) + '%) — 시장 참고 상한 초과 항목의 단가·횟수·근거를 원무과에 서면 요청하세요') : '' });
      } else if (f.warn) {
        out.push({ level: 'warn', text: '주의 — ' + (f.warnCount > 0 ? '주의 항목 ' + f.warnCount + '개' : '비급여 비중·급여 기준치 점검'), amountText: '월 ' + fmt(m.total) + '원',
          detail: '월 청구액 ' + fmt(m.total) + '원 (급여 ' + fmt(m.copay) + '원 + 비급여 ' + fmt(m.nonBenefit) + '원 · 비급여 비중 ' + fmtDec(m.sharePct, 1) + '%) — 주의 항목의 단가와 청구 근거를 확인하세요' });
      } else {
        out.push({ level: 'ok', text: '적정 — 비급여 비중 ' + fmtDec(m.sharePct, 1) + '%', amountText: '월 ' + fmt(m.total) + '원',
          detail: '월 청구액 ' + fmt(m.total) + '원 (급여 ' + fmt(m.copay) + '원 + 비급여 ' + fmt(m.nonBenefit) + '원) · 평가 항목 모두 시장 참고 범위 이내' });
      }
    }

    /* 2. 급여 본인부담 기준치 대조 */
    if (f.hasInput && (m.copay > 0 || m.copayRef > 0)) {
      var ratioPct = m.copayRatioPct;
      var baseDetail = m.copayRefText + ' · 입력 ' + fmt(m.copay) + '원 (' + fmtDec(ratioPct, 1) + '%)';
      if (f.copayOver) {
        out.push({ level: 'warn', text: '급여 본인부담금이 2026 기준치보다 ' + fmt(m.copayDelta) + '원 많음', amountText: '+' + fmt(m.copayDelta) + '원',
          detail: baseDetail + ' — ' + (isH ? '환자분류군·입원료 차등제·식대 가산·별도 산정 항목(재활·치매약제)을 확인하세요' : '본인부담 감경(12%·8%·면제)이 아니라면 초과 청구 여부를 확인하세요') });
      } else if (f.copayUnder) {
        out.push({ level: 'info', text: '급여 본인부담금이 2026 기준치보다 ' + fmt(Math.abs(m.copayDelta)) + '원 적음', amountText: signed(m.copayDelta) + '원',
          detail: baseDetail + ' — ' + (isH ? '본인부담 감경·의료급여·별도 항목 누락(추후 소급 청구) 여부 확인' : '본인부담 감경(40% 감경 12% · 60% 감경 8% · 면제)이 반영된 금액일 수 있습니다') });
      } else {
        out.push({ level: 'ok', text: '급여 본인부담금이 2026 기준치 범위 내 — ' + fmt(m.copay) + '원', amountText: fmtDec(ratioPct, 1) + '%',
          detail: baseDetail + ' (기준치의 ±15% 이내)' });
      }
    }

    /* 3. 항목별 판정 */
    for (var i = 0; i < ITEM_KEYS.length; i++) {
      var k = ITEM_KEYS[i], it = m.items[k], lb = ITEM_LABEL[k];
      if (it.amount <= 0) {
        if (k === 'caregiver' && isH) {
          out.push({ level: 'ok', text: '간병비 없음 — 별도 간병비 청구 없음', detail: '요양병원 간병은 건강보험 비급여(원칙) · 2027년 간병급여 급여화(본인부담 30% 내외) 추진 중 — 시범사업 병원·대상 여부 확인' });
        }
        continue;
      }
      if (it.level === 'bad') {
        out.push({ level: 'bad', text: lb + ' 과다 — 일 ' + fmt(it.daily) + '원 (기준 상한 ' + fmt(it.warnMax) + '원의 ' + fmtDec(it.overPct, 1) + '%)',
          detail: it.ref + ' · 월 ' + fmt(it.amount) + '원 · 상한 초과분 월 ' + fmt(it.excess) + '원', amountText: '월 ' + fmt(it.amount) + '원' });
      } else if (it.level === 'warn') {
        out.push({ level: 'warn', text: lb + ' 주의 — 일 ' + fmt(it.daily) + '원',
          detail: it.ref + ' · 적정 ' + fmt(it.okMax) + '원 이하 / 주의 ' + fmt(it.warnMax) + '원 이하 · 월 ' + fmt(it.amount) + '원', amountText: '월 ' + fmt(it.amount) + '원' });
      } else {
        out.push({ level: 'ok', text: lb + ' 적정 — 일 ' + fmt(it.daily) + '원',
          detail: it.ref + ' · 적정 기준 ' + fmt(it.okMax) + '원 이하 · 월 ' + fmt(it.amount) + '원', amountText: '월 ' + fmt(it.amount) + '원' });
      }
    }

    /* 4. 누수 포인트 경고 */
    if (m.room > 0) {
      var roomLvl = m.items.room.level === 'bad' ? 'bad' : (m.items.room.level === 'warn' ? 'warn' : 'info');
      if (isH) {
        out.push({ level: roomLvl, text: '상급병실료 누수 점검 — 전액 비급여 · 본인부담상한제 제외', amountText: '월 ' + fmt(m.room) + '원',
          detail: '일 ' + fmt(m.room / m.days) + '원 · 1인실 중앙 8만·2인실 4만·3인실 2만 원/일(심평원 2026.11, 요양병원 1,218곳) — 일반병실(6인실) 이용 가능 여부, 병원 일반병상 50% 이상 운영 의무, 병실 차액 근거를 원무과에 서면 확인하세요' });
      } else {
        out.push({ level: roomLvl, text: '상급침실료 누수 점검 — 비급여 · 감경 제외', amountText: '월 ' + fmt(m.room) + '원',
          detail: '일 ' + fmt(m.room / m.days) + '원 · 공단 신고 하루 중간값 6,667원·상위 10% 20,000원(1,989곳, 2026.12) — 보호자 서면 신청 시에만 청구 가능(노인장기요양보험법 시행규칙 제14조), 기준실(다인실) 이용 시 0원' });
      }
    }
    if (m.supplies > 0) {
      var supLvl = m.items.supplies.level === 'bad' ? 'bad' : (m.items.supplies.level === 'warn' ? 'warn' : 'info');
      out.push({ level: supLvl, text: '비급여 소모품 누수 점검 — 기저귀·위생소모품 일 ' + fmt(m.supplies / m.days) + '원', amountText: '월 ' + fmt(m.supplies) + '원',
        detail: '기저귀 1팩(10매) 7,000~14,000원 · 하루 4~6매 → 일 3,000~8,000원 수준 — 병원 판매가와 외부 구입가를 비교하세요 · 체온계·소변기·환의 등 의료기관 비품 사용료는 입원료에 포함되어 별도 청구 불가(심평원 FAQ)' });
    }
    if (m.caregiver > 0) {
      var cg = m.items.caregiver;
      out.push({ level: cg.level === 'ok' ? 'info' : cg.level, text: '간병비 점검 — 월 ' + fmt(m.caregiver) + '원 (일 ' + fmt(m.caregiver / m.days) + '원)',
        amountText: '월 ' + fmt(m.caregiver) + '원',
        detail: isH
          ? '건강보험 비급여 — 복지부 실태조사(2026.5) 공동간병 6대1 월 21~57만·4대1 월 35~111만 · 1:1 개인간병은 별도 계약 · 2027년 간병급여 급여화(본인부담 30% 내외) 추진 — 시범사업 병원·대상 여부 확인'
          : '요양원 돌봄(요양보호사)은 장기요양 시설급여에 포함 — 별도 간병비는 계약서·근거 확인' });
    }
    if (m.meal > 0 && isH) {
      var mj = m.items.meal;
      out.push({ level: mj.level === 'ok' ? 'info' : mj.level, text: '식대 비급여 점검 — 급여 식대와 중복 청구 여부 확인', amountText: '월 ' + fmt(m.meal) + '원',
        detail: '급여 식대는 일반식 1식 5,150원의 50% 본인부담(3식 30일 231,750원) — 비급여 식대는 별도 계약(1식 5,000~9,000원 → 3식 일 15,000~27,000원) · 일 ' + fmt(m.meal / m.days) + '원 = 1식 약 ' + fmt(m.meal / m.days / 3) + '원' });
    }
    if (m.other > 0) {
      out.push({ level: 'info', text: '기타 비급여 ' + fmt(m.other) + '원 — 항목별 근거 확인', amountText: '월 ' + fmt(m.other) + '원',
        detail: '비급여는 병원이 가격을 정하고 고지 의무(의료법) — 도수치료·검사·제증명 등 항목명·단가·횟수를 확인하고 상한제 합산 제외 대상입니다' });
    }

    /* 5. 상한제 */
    var band = bandForDecile(inp.decile);
    if (m.refund > 0) {
      out.push({ level: 'ok', text: '본인부담상한제 예상 환급액 ' + fmt(m.refund) + '원', amountText: '+' + fmt(m.refund) + '원',
        detail: '연간 합산 대상 급여 본인부담 ' + fmt(m.eligibleAnnual) + '원 − 2026 상한액 ' + fmt(m.cap) + '원 (' + band.label + (m.over120Applied ? ' · 요양병원 120일 초과' : '') + ') · 요양병원은 사전급여 제외 → 사후환급(이듬해 상한액 확정 후 공단 통보) · 실제 환급 확정액은 국민건강보험공단 통보 기준' });
    } else if (f.hasInput) {
      out.push({ level: 'info', text: '본인부담상한제 예상 환급 없음', amountText: '0원',
        detail: '연간 합산 대상 급여 본인부담 ' + fmt(m.eligibleAnnual) + '원 ≤ 2026 상한액 ' + fmt(m.cap) + '원 (' + band.label + ') — 상한액 초과 시 초과분을 환급합니다' });
    }
    if (!isH && f.hasInput) {
      out.push({ level: 'info', text: '장기요양 시설급여 본인부담은 건강보험 본인부담상한제 합산 제외',
        detail: '이번 달 장기요양 급여 본인부담 ' + fmt(m.copay) + '원은 건강보험 급여 본인부담금이 아니라 상한제 합산 대상이 아닙니다 — 장기요양보험에는 별도 상한제가 없고 본인부담 감경(40% 감경 12% · 60% 감경 8% · 기초수급 면제)만 적용됩니다' });
    }
    if (m.over120Applied) {
      out.push({ level: 'info', text: '요양병원 120일 초과 입원 — 2026 상한액 상향 적용',
        detail: band.label + ' 일반 상한 ' + fmt(m.capBase) + '원 → 120일 초과 상한 ' + fmt(m.cap) + '원 (같은 해 요양병원 입원일수 120일 초과 시)' });
    }
    if (f.hasInput) {
      out.push({ level: 'info', text: '비급여 ' + fmt(m.nonBenefit) + '원은 본인부담상한제 합산 제외',
        detail: '상한제는 건강보험 급여 본인부담금만 합산(비급여·선별급여·전액본인부담·상급병실 2~3인실 입원료 제외) · 2026 상한액 1분위 90만 ~ 10분위 843만 원, 요양병원 120일 초과 143만 ~ 1,096만 원 · 실제 환급 확정액은 국민건강보험공단 통보 기준' });
      out.push({ level: f.shareHigh ? 'warn' : 'info', text: '비급여 비중 ' + fmtDec(m.sharePct, 1) + '% (일당 비급여 ' + fmt(m.perDayNonBenefit) + '원)',
        detail: '월 총청구액 ' + fmt(m.total) + '원 중 비급여 ' + fmt(m.nonBenefit) + '원 — 비급여 비중 60% 이상이면 주의 판정 · 일당 총청구액 ' + fmt(m.perDayTotal) + '원' });
      out.push({ level: 'info', text: '실질 최종 부담액 ' + fmt(m.finalBurden) + '원',
        detail: '월 총청구액 ' + fmt(m.total) + '원 − 상한제 예상 환급 ' + fmt(m.refund) + '원 (연간 누적 기준 환급액을 이번 달 청구에 반영한 참고치)' });
    }

    return out;
  }

  /* ── 요약·CSV ── */
  function summaryText(res) {
    if (!res || !res.metrics) return '';
    var m = res.metrics, v = res.verdict;
    var L = [];
    L.push('[CareBill Guard] ' + m.name + ' — ' + m.careShort + ' · ' + m.days + '일 · ' + m.decile + '분위');
    L.push('월 총청구액: ' + fmt(m.total) + '원 (급여 본인부담 ' + fmt(m.copay) + '원 + 비급여 ' + fmt(m.nonBenefit) + '원 · 비급여 비중 ' + fmtDec(m.sharePct, 1) + '% · 일당 비급여 ' + fmt(m.perDayNonBenefit) + '원)');
    L.push('비급여: 간병비 ' + fmt(m.caregiver) + '원 · 식대 ' + fmt(m.meal) + '원 · 상급병실료 ' + fmt(m.room) + '원 · 기저귀·위생소모품 ' + fmt(m.supplies) + '원 · 기타 ' + fmt(m.other) + '원');
    var parts = [];
    for (var i = 0; i < ITEM_KEYS.length; i++) {
      var k = ITEM_KEYS[i], it = m.items[k];
      if (it.amount > 0) parts.push(ITEM_SHORT[k] + ' ' + it.label + '(일 ' + fmt(it.daily) + '원)');
    }
    L.push('항목 판정: ' + (parts.length ? parts.join(' · ') : '비급여 항목 없음'));
    L.push('급여 기준치: ' + fmt(m.copayRef) + '원 (' + m.copayRefText + ') · 입력 ' + fmt(m.copay) + '원 (' + fmtDec(m.copayRatioPct, 1) + '%)');
    L.push('본인부담상한제: 연간 합산 급여 ' + fmt(m.eligibleAnnual) + '원 · 2026 상한액 ' + fmt(m.cap) + '원 (' + m.bandLabel + (m.over120Applied ? ' · 요양병원 120일 초과' : '') + ') → 예상 환급 ' + fmt(m.refund) + '원');
    L.push('실질 최종 부담액: ' + fmt(m.finalBurden) + '원');
    L.push('판정: ' + v.label + ' — ' + v.title);
    L.push('참고용 시뮬레이션 — 실제 청구·환급 확정은 기관·국민건강보험공단 확인 (' + m.today + ')');
    return L.join('\n');
  }

  function csvText(res) {
    if (!res || !res.metrics) return '';
    var m = res.metrics, v = res.verdict, f = res.flags;
    var rows = ['구분,항목,값,단위/메모'];
    function line(sec, key, val, note) {
      var q = function (s) { return '"' + String(s == null ? '' : s).replace(/"/g, '""') + '"'; };
      rows.push([sec, key, (typeof val === 'number' ? String(val) : q(val)), q(note || '')].join(','));
    }
    line('기본', '이름', m.name, '');
    line('기본', '입원·입소 유형', m.careShort, m.careLabel);
    line('기본', '월 입원 일수', m.days, '일 (1~31)');
    line('기본', '소득분위', m.decile, m.bandLabel + ' · 2026 상한 ' + m.cap + '원' + (m.over120Applied ? ' · 요양병원 120일 초과' : ''));
    line('급여', '급여 본인부담금', m.copay, '원 · 청구서상 급여 합계');
    line('급여', '2026 기준치', m.copayRef, '원 · ' + m.copayRefText);
    line('급여', '기준치 대비', m.copayRatioPct, '%');
    line('급여', '일당 급여 본인부담', round(m.perDayCopay), '원');
    var keys = ITEM_KEYS;
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i], it = m.items[k];
      line('비급여', ITEM_LABEL[k], it.amount, '원 · 일 ' + round(it.daily) + '원 · ' + it.label + ' (적정 ' + fmt(it.okMax) + '원 이하 / 주의 ' + fmt(it.warnMax) + '원 이하)');
      line('비급여', ITEM_SHORT[k] + ' 판정', it.label, '일 ' + round(it.daily) + '원 · 기준 ' + it.ref);
      if (it.excess > 0) line('비급여', ITEM_SHORT[k] + ' 상한 초과분', it.excess, '원');
    }
    line('비급여', '기타 비급여', m.other, '원 · 항목별 근거 확인');
    line('비급여', '비급여 합계', m.nonBenefit, '원');
    line('청구', '월 총청구액', m.total, '원');
    line('청구', '비급여 비중', m.sharePct, '% · 일당 비급여 ' + round(m.perDayNonBenefit) + '원');
    line('청구', '일당 총청구액', round(m.perDayTotal), '원');
    line('상한제', '이미 납부한 누적 급여 본인부담금', m.annualPaid, '원 · 연간');
    line('상한제', '연간 합산 대상 급여 본인부담', m.eligibleAnnual, '원' + (m.isHospital ? ' · 이번 달 급여 본인부담 포함' : ' · 장기요양 본인부담 제외'));
    line('상한제', '2026 본인부담상한액', m.cap, '원 · ' + m.bandLabel);
    line('상한제', '상한액 대비', m.capUsagePct, '%');
    line('상한제', '예상 환급액', m.refund, '원 · 초과분 (국민건강보험공단 통보 기준)');
    line('상한제', '실질 최종 부담액', m.finalBurden, '원 · 월 청구 − 예상 환급');
    line('판정', '판정', v.label, v.title);
    for (var j = 0; j < res.findings.length; j++) {
      var fd = res.findings[j];
      line('진단', fd.level, fd.text, (fd.detail || '') + (fd.amountText ? ' [' + fd.amountText + ']' : ''));
    }
    line('안내', '면책', '참고용 시뮬레이션 — 의료·법률 자문 아님 · 실제 청구·환급 확정은 기관·국민건강보험공단 확인', 'CareBill Guard');
    return rows.join('\r\n');
  }

  return {
    VERSION: VERSION, EPS: EPS, MAX_SLOTS: MAX_SLOTS, YEAR: YEAR,
    SHARE_WARN_PCT: SHARE_WARN_PCT, COPAY_OVER_RATIO: COPAY_OVER_RATIO, COPAY_UNDER_RATIO: COPAY_UNDER_RATIO,
    MAX_DAYS: MAX_DAYS, MIN_DAYS: MIN_DAYS, MAX_MONEY: MAX_MONEY, DECILE_COUNT: DECILE_COUNT,
    CAPS: CAPS, CAPS_120: CAPS_120, CAPS_2025: CAPS_2025, CAP_BANDS: CAP_BANDS, CAP_REF_ROWS: CAP_REF_ROWS,
    HOSPITAL_MEAL_PRICE: HOSPITAL_MEAL_PRICE, HOSPITAL_MEAL_TREAT: HOSPITAL_MEAL_TREAT, HOSPITAL_MEAL_COUNT: HOSPITAL_MEAL_COUNT,
    HOSPITAL_COPAY_RATE: HOSPITAL_COPAY_RATE, HOSPITAL_OPTION_RATE: HOSPITAL_OPTION_RATE,
    CLASSES: CLASSES, LTC_DAILY: LTC_DAILY, LTC_COPAY_RATE: LTC_COPAY_RATE, LTC_REDUCTION: LTC_REDUCTION,
    CARE_TYPES: CARE_TYPES, ITEM_KEYS: ITEM_KEYS, ITEM_LABEL: ITEM_LABEL, ITEM_SHORT: ITEM_SHORT,
    BANDS: BANDS, ITEM_REF_ROWS: ITEM_REF_ROWS, PRESETS: PRESETS,
    num: num, clamp: clamp, round: round, round1: round1, floor: floor,
    fmt: fmt, fmtDec: fmtDec, pct: pct, signed: signed, todayISO: todayISO,
    careTypeById: careTypeById, classById: classById, presetById: presetById,
    capForDecile: capForDecile, bandForDecile: bandForDecile, decileLabel: decileLabel, decileOptionLabel: decileOptionLabel,
    presetInput: presetInput, normalize: normalize, bandsFor: bandsFor, judgeItemAmount: judgeItemAmount,
    copayReference: copayReference, compute: compute, summaryText: summaryText, csvText: csvText
  };
});
