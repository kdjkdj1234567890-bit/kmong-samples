/* Withhold22 Guard — 2027 프리랜서 2.2% 원천징수·지급일 판정·3.3% 유지업종 검증 엔진
   브라우저와 QuickJS 양쪽에서 동작하는 순수 로직 (서버 전송 없음)

   법적 근거 (2027-01-01 확인)
   · 소득세법 [시행 2027. 1. 1.] [법률 제22151호, 2026. 12. 22., 일부개정] 제129조제1항제3호
     - 원천징수대상 사업소득(인적용역): 100분의 2 (시행 전 100분의 3)
     - 다만 다음 각 목의 소득은 해당 세율
       가. 대통령령으로 정하는 의료보건 용역: 100분의 3
       나. 1) 보험모집인 모집수당 2) 방문판매원·후원방문판매원 판매·후원수당 3) 음료품 계약배달 판매원 판매수당: 100분의 3
       다. 외국인 직업운동가(프로스포츠구단 계약): 100분의 20
     - 부칙 제1조: 2027년 1월 1일 시행
     - 부칙 제16조(인적용역 소득 원천징수세율에 관한 적용례): 이 법 시행 이후 원천징수의무자가 소득을 지급하는 경우부터 적용 → 지급일 기준
   · 지방세법 제103조의13①: 원천징수하는 소득세의 100분의 10을 개인지방소득세로 특별징수 (② 다음 달 10일까지 납부)
   · 소득세법 제128조①: 원천징수한 달의 다음 달 10일까지 납부
   · 국세기본법 제5조①: 기한이 토요일·일요일, 공휴일·대체공휴일, 노동절이면 그 다음 날
   · 국고금 관리법 제47조①: 국고금 수입·지출의 10원 미만 끝수 절사
   · 일용근로자: 소득세법 제129조①4호 단서 100분의 6 (일급 − 15만 원 기준, 지방 0.6%)
   · 기타소득: 제129조①6호 라목 기타소득금액의 100분의 20 (정률경비 60% 가정 시 총액 8% + 지방 0.8% = 8.8%)

   주의: 2.2%는 원천징수(미리 떼는 세금)만 줄인 것 — 최종 세금은 2028년 5월 종합소득세 확정신고에서 정해지므로
   덜 뗀 1.1%p만큼 환급이 줄거나 추가 납부가 늘어난다. 참고용 계산기이며 세무 자문이 아니다. */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WHG = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';
  var EPS = 1e-9;
  var MAX_SLOTS = 8;
  var CUTOFF = '2027-01-01';         /* 소득세법 부칙 제1조·제16조 — 이 날 이후 지급분부터 2% */
  var MAX_AMOUNT = 1e12;
  var DEFAULT_WORK = '2026-12-28';
  var DEFAULT_PAY = '2027-01-05';
  var DEFAULT_FIRST_PAY = '2026-12-30';
  var DEFAULT_SECOND_PAY = '2027-01-05';
  var DOW_KO = ['일', '월', '화', '수', '목', '금', '토'];

  /* ── 업종·소득 구분 ── */
  var CATEGORIES = [
    { id: 'general', short: '일반 인적용역', label: '일반 인적용역 — 디자이너·개발자·작가·강사·번역가·배달라이더 등 (2027년 지급분 2.2%)' },
    { id: 'medical', short: '의료보건 용역', label: '의료보건 용역 — 의사·간호사·약사·물리치료사·수의사·간병·응급이송·소독 등 (3.3% 유지)' },
    { id: 'insurance', short: '보험모집인', label: '보험모집인 모집수당 (3.3% 유지)' },
    { id: 'door', short: '방문판매원', label: '방문판매원·후원방문판매원 판매·후원수당 (3.3% 유지)' },
    { id: 'drink', short: '음료품 계약배달', label: '음료품 계약배달 판매원 판매수당 (3.3% 유지)' },
    { id: 'athlete', short: '외국인 직업운동가', label: '외국인 직업운동가 — 프로스포츠구단 계약 (22%)' },
    { id: 'other', short: '기타소득', label: '기타소득 — 강연료·원고료 등 (8.8% 참고)' },
    { id: 'daily', short: '일용근로자', label: '일용근로자 — 일용근로소득 (6% 방식, 3.3%·2.2% 아님)' },
    { id: 'invoice', short: '세금계산서 발급', label: '세금계산서 발급 사업자 — 사업소득 (원천징수 비대상)' },
    { id: 'employee', short: '근로소득', label: '근로소득 — 4대보험·근로소득 간이세액표 (3.3%·2.2% 아님)' }
  ];

  var MODES = [
    { id: 'single', label: '단건 지급 — 한 번에 받음' },
    { id: 'split', label: '분할 지급 — 선금·잔금으로 나눠 받음' }
  ];

  /* ── 세율 규격 ──
     kind:'general' → 지급일이 2027-01-01 이후면 2%(지방 0.2%), 이전이면 3%(지방 0.3%)
     kind:'fixed'   → 지급일과 무관하게 고정 (income 은 소득세율 %, 지방세는 소득세의 10%)
     kind:'none'    → 3.3%·2.2% 인적용역 원천징수 대상 아님 */
  var RATE_SPECS = {
    general: { kind: 'general', basis: '제129조①3호 본문' },
    medical: { kind: 'fixed', income: 3, badge: '3.3% 유지', tag: '유지', basis: '제129조①3호 가목', note: '개정 제외 — 대통령령으로 정하는 의료보건 용역' },
    insurance: { kind: 'fixed', income: 3, badge: '3.3% 유지', tag: '유지', basis: '제129조①3호 나목 1)', note: '개정 제외 — 보험모집인 모집수당' },
    door: { kind: 'fixed', income: 3, badge: '3.3% 유지', tag: '유지', basis: '제129조①3호 나목 2)', note: '개정 제외 — 방문판매원·후원방문판매원 판매·후원수당' },
    drink: { kind: 'fixed', income: 3, badge: '3.3% 유지', tag: '유지', basis: '제129조①3호 나목 3)', note: '개정 제외 — 음료품 계약배달 판매원 판매수당' },
    athlete: { kind: 'fixed', income: 20, badge: '22%', tag: '별도', basis: '제129조①3호 다목', note: '외국인 직업운동가 — 프로스포츠구단 계약 (소득세 20% + 지방소득세 2%)' },
    other: { kind: 'fixed', income: 8, badge: '8.8%', tag: '참고', basis: '제129조①6호 라목', note: '기타소득 — 기타소득금액의 20%, 정률경비 60% 가정 시 총액 8% + 지방 0.8%' },
    daily: { kind: 'none', badge: '원천징수 비대상', tag: '별도', basis: '제129조①4호 단서', note: '일용근로자 — (일급 − 15만 원) × 6% (지방 0.6%) 방식, 3.3%·2.2% 대상 아님' },
    invoice: { kind: 'none', badge: '원천징수 비대상', tag: '비대상', basis: '사업소득 (세금계산서 발급)', note: '세금계산서 발급 사업자 — 원천징수 없음, 부가가치세 별도' },
    employee: { kind: 'none', badge: '대상 아님', tag: '근로소득', basis: '제129조①4호·③', note: '근로소득 — 근로소득 간이세액표로 원천징수, 3.3%·2.2% 아님 (가짜 3.3% 주의)' }
  };

  /* ── 세율 기준표 (화면 참고표) ── */
  var RATE_ROWS = [
    { id: 'general', name: '일반 인적용역 (디자이너·개발자·작가·강사·번역가·배달라이더 등)', before: '3.3% (3% + 0.3%)', after: '2.2% (2% + 0.2%)', afterShort: '2.2%', basis: '제129조①3호 본문', note: '2026. 12. 22. 개정으로 3% → 2% 인하 · 2027. 1. 1. 이후 지급분부터' },
    { id: 'medical', name: '의료보건 용역 (대통령령으로 정하는 용역)', before: '3.3% (3% + 0.3%)', after: '3.3% 유지', afterShort: '3.3% 유지', basis: '제129조①3호 가목', note: '의사·치과의사·한의사·간호사·약사·물리치료사·수의사·간병·응급환자이송·소독 등' },
    { id: 'insurance', name: '보험모집인 모집수당', before: '3.3% (3% + 0.3%)', after: '3.3% 유지', afterShort: '3.3% 유지', basis: '제129조①3호 나목 1)', note: '독립된 자격으로 보험가입자 모집용역 제공' },
    { id: 'door', name: '방문판매원·후원방문판매원 판매·후원수당', before: '3.3% (3% + 0.3%)', after: '3.3% 유지', afterShort: '3.3% 유지', basis: '제129조①3호 나목 2)', note: '방문판매업무 수행·후원방문판매조직 판매원' },
    { id: 'drink', name: '음료품 계약배달 판매원 판매수당', before: '3.3% (3% + 0.3%)', after: '3.3% 유지', afterShort: '3.3% 유지', basis: '제129조①3호 나목 3)', note: '사업장 없이 일반 소비자에게 음료품 계약배달' },
    { id: 'athlete', name: '외국인 직업운동가 (프로스포츠구단 계약)', before: '22% (20% + 2%)', after: '22% (20% + 2%)', afterShort: '22%', basis: '제129조①3호 다목', note: '한국표준산업분류 스포츠 클럽 운영업 중 프로스포츠구단 계약' },
    { id: 'other', name: '기타소득 (강연료·원고료 등)', before: '8.8% (8% + 0.8%)', after: '8.8% (8% + 0.8%)', afterShort: '8.8%', basis: '제129조①6호 라목', note: '기타소득금액의 20% · 정률경비 60% 가정 시 총액 8% + 지방 0.8% (참고)' },
    { id: 'daily', name: '일용근로자', before: '6% (일용, 지방 0.6%)', after: '6% (일용, 지방 0.6%)', afterShort: '원천징수 비대상', basis: '제129조①4호 단서', note: '(일급 − 15만 원) × 6% + 지방 0.6% 방식 — 3.3%·2.2% 인적용역 아님' },
    { id: 'invoice', name: '세금계산서 발급 사업자', before: '원천징수 비대상', after: '원천징수 비대상', afterShort: '원천징수 비대상', basis: '사업소득 (사업자)', note: '원천징수 없음 — 부가가치세는 별도' },
    { id: 'employee', name: '근로소득', before: '근로소득 간이세액표', after: '근로소득 간이세액표', afterShort: '대상 아님', basis: '제129조①4호·③', note: '근로소득을 3.3%·2.2%로 떼면 가짜 3.3% — 근로자성 인정 위험' }
  ];

  /* ── 가짜 3.3%·2.2% 근로자성 체크리스트 4항목 ── */
  var RISK_ITEMS = [
    { id: 'risk1', short: '지시·감독', text: '회사가 출퇴근 시간·근무 장소·업무 방식을 지시·감독한다', detail: '결재·보고·업무 배분을 회사가 정하고 지각·결근을 관리한다면 사용종속관계 신호예요' },
    { id: 'risk2', short: '고정 급여', text: '월급처럼 매달 정해진 날에 일정한 금액을 받는다', detail: '업무량·성과와 무관한 고정급이면 근로소득에 가까워요' },
    { id: 'risk3', short: '회사 장비·보고체계', text: '회사 결재선 안에서 일하고, 회사 장비·자리·계정을 제공받는다', detail: '사내 메신저·이메일 계정, 회사 노트북·좌석, 팀 회의·결재선에 속해 있다면 근로자성 신호예요' },
    { id: 'risk4', short: '전속·시간 판매', text: '다른 거래처 없이 그 회사 일만 하고, 결과물이 아니라 근무 시간을 판다', detail: '전속계약·겸업 금지, 9~6시 근무처럼 시간을 팔고 있다면 근로자성 위험이 커요' }
  ];

  /* ── 프리셋 3종 ── */
  var PRESETS = [
    {
      id: 'general2027', label: '일반 외주 2026-12 작업 → 2027-01 지급 100만 원', sub: '일반 인적용역 · 100만 원 · 2027-01-05 지급',
      note: '일반 인적용역(디자이너·개발자 등) · 용역 완료 2026-12-28 → 실제 지급 2027-01-05 100만 원 → 지급일 기준 2.2% · 소득세 20,000원 + 지방소득세 2,000원 = 원천징수 22,000원 · 실수령 978,000원 (2026년 3.3%면 33,000원 → +11,000원) · 연간 1,200만 원이면 2028년 5월 정산 영향 −132,000원',
      input: { name: '일반 외주 100만 원 (2027-01 지급)', category: 'general', mode: 'single', workDate: '2026-12-28', amount: 1000000, payDate: '2027-01-05', firstAmount: 1000000, firstPayDate: '2026-12-30', secondAmount: 0, secondPayDate: '2027-01-05', annualAmount: 12000000, risk1: false, risk2: false, risk3: false, risk4: false }
    },
    {
      id: 'split', label: '선금·잔금 분할 지급 300만 원', sub: '선금 100만 2026-12-30 · 잔금 200만 2027-01-05',
      note: '일반 인적용역 · 총 300만 원을 선금 100만 원(2026-12-30 지급 → 3.3% · 33,000원)과 잔금 200만 원(2027-01-05 지급 → 2.2% · 44,000원)으로 나눠 받음 → 원천징수 77,000원 · 실수령 2,923,000원 · 2026년 전액 지급(99,000원) 대비 +22,000원 · 선금 신고일 2027-01-10(일)은 2027-01-11(월)로 순연',
      input: { name: '선금·잔금 분할 지급 300만 원', category: 'general', mode: 'split', workDate: '2026-12-28', amount: 3000000, payDate: '2027-01-05', firstAmount: 1000000, firstPayDate: '2026-12-30', secondAmount: 2000000, secondPayDate: '2027-01-05', annualAmount: 36000000, risk1: false, risk2: false, risk3: false, risk4: false }
    },
    {
      id: 'insurance', label: '보험모집인 3.3% 유지 200만 원', sub: '보험모집인 · 200만 원 · 2027-01-08 지급',
      note: '보험모집인 모집수당(3.3% 유지 업종) · 2027-01-08 지급 200만 원 → 개정 제외라 2027년에도 3.3% · 소득세 60,000원 + 지방소득세 6,000원 = 66,000원 · 실수령 1,934,000원 · 2026년 대비 차액 0원',
      input: { name: '보험모집인 모집수당 200만 원 (3.3% 유지)', category: 'insurance', mode: 'single', workDate: '2026-12-20', amount: 2000000, payDate: '2027-01-08', firstAmount: 2000000, firstPayDate: '2026-12-30', secondAmount: 0, secondPayDate: '2027-01-05', annualAmount: 24000000, risk1: false, risk2: false, risk3: false, risk4: false }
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
  function floor10(v) { return Math.floor((v + 1e-9) / 10) * 10; }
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
  /* 소수점이 있으면 최대 2자리까지, 정수면 그대로 */
  function fmtRaw(v) {
    var n = Number(v) || 0;
    if (Math.abs(n - round(n)) < 1e-7) return fmt(round(n));
    return fmtDec(n, 2);
  }
  function pctText(p) {
    var n = Number(p) || 0;
    if (Math.abs(n - round(n)) < 1e-7) return fmt(round(n)) + '%';
    return String(Math.round(n * 100) / 100) + '%';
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
  function categoryById(id) { return byId(CATEGORIES, id, CATEGORIES[0]); }
  function modeById(id) { return byId(MODES, id, MODES[0]); }
  function presetById(id) { return byId(PRESETS, id, null); }

  /* ── 날짜 ── */
  function parseDate(s) {
    var str = String(s == null ? '' : s).trim();
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
    if (!m) return null;
    var y = +m[1], mo = +m[2], dy = +m[3];
    if (mo < 1 || mo > 12 || dy < 1 || dy > 31) return null;
    var d = new Date(Date.UTC(y, mo - 1, dy));
    if (d.getUTCFullYear() !== y || d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== dy) return null;
    var dow = d.getUTCDay();
    var iso = y + '-' + pad2(mo) + '-' + pad2(dy);
    return { y: y, mo: mo, dy: dy, dow: dow, dowLabel: DOW_KO[dow], iso: iso, display: iso + ' (' + DOW_KO[dow] + ')' };
  }

  /* 지급한 달의 다음 달 10일 — 토요일은 +2일, 일요일은 +1일 (국세기본법 제5조①, 공휴일은 수동 확인) */
  function deadlineFor(payISO) {
    var p = parseDate(payISO);
    if (!p) return null;
    var y = p.y, m = p.mo + 1;
    if (m > 12) { m = 1; y += 1; }
    var base = new Date(Date.UTC(y, m - 1, 10));
    var baseDow = base.getUTCDay();
    var add = baseDow === 6 ? 2 : (baseDow === 0 ? 1 : 0);
    var due = new Date(Date.UTC(y, m - 1, 10 + add));
    var dueDow = due.getUTCDay();
    var baseISO = y + '-' + pad2(m) + '-10';
    var dueISO = due.getUTCFullYear() + '-' + pad2(due.getUTCMonth() + 1) + '-' + pad2(due.getUTCDate());
    var baseDisplay = baseISO + ' (' + DOW_KO[baseDow] + ')';
    var dueDisplay = dueISO + ' (' + DOW_KO[dueDow] + ')';
    return {
      baseISO: baseISO, baseDow: baseDow, baseDisplay: baseDisplay,
      shifted: add > 0, addDays: add,
      dueISO: dueISO, dueDow: dueDow, dueDisplay: dueDisplay,
      dueText: add > 0 ? (baseDisplay + ' → ' + dueDisplay + ' 순연') : dueDisplay,
      note: add > 0
        ? ('다음 달 10일 ' + baseDisplay + '이 ' + (baseDow === 6 ? '토요일' : '일요일') + '이라 ' + dueDisplay + '로 순연 (국세기본법 제5조①)')
        : ('다음 달 10일 ' + dueDisplay + ' (평일)')
    };
  }

  /* ── 세율 판정 ── */
  function rateFor(categoryId, payDate) {
    var cat = categoryById(categoryId);
    var spec = RATE_SPECS[cat.id] || RATE_SPECS.general;
    var pay = parseDate(payDate);
    var isNew = pay ? (pay.iso >= CUTOFF) : true;
    if (spec.kind === 'general') {
      if (isNew) {
        return {
          applicable: true, covered: true, regime: 'general2027', incomePct: 2, localPct: 0.2, totalPct: 2.2,
          badge: '2.2%', tag: '2027 개정', basis: '제129조①3호 본문',
          desc: '일반 인적용역 · 2027-01-01 이후 지급분 — 소득세 2% + 지방소득세 0.2%'
        };
      }
      return {
        applicable: true, covered: true, regime: 'general2026', incomePct: 3, localPct: 0.3, totalPct: 3.3,
        badge: '3.3%', tag: '2026 지급', basis: '제129조①3호 (개정 전 3%)',
        desc: '일반 인적용역 · 2026-12-31 이전 지급분 — 소득세 3% + 지방소득세 0.3%'
      };
    }
    if (spec.kind === 'fixed') {
      var total = round1(spec.income * 1.1);
      return {
        applicable: true, covered: false, regime: cat.id, incomePct: spec.income, localPct: round1(spec.income * 0.1), totalPct: total,
        badge: spec.badge, tag: spec.tag, basis: spec.basis, desc: spec.note
      };
    }
    return {
      applicable: false, covered: false, regime: cat.id, incomePct: 0, localPct: 0, totalPct: 0,
      badge: spec.badge, tag: spec.tag, basis: spec.basis, desc: spec.note
    };
  }

  /* ── 세액 계산 ──
     소득세 = floor10(지급액 × 소득세율) — 10원 미만 절사 (국고금 관리법 제47조①)
     지방소득세 = floor10(소득세 × 10%) — 지방세법 제103조의13① */
  function taxFor(amount, incomePct) {
    var a = round(clamp(num(amount), 0, MAX_AMOUNT));
    var incomeRaw = a * incomePct / 100;
    var incomeTax = Math.floor(a * incomePct / 1000 + 1e-9) * 10;
    var localRaw = incomeTax * 0.1;
    var localTax = Math.floor(incomeTax / 100 + 1e-9) * 10;
    var totalTax = incomeTax + localTax;
    return {
      amount: a, incomePct: incomePct, localPct: round1(incomePct * 0.1),
      incomeRaw: incomeRaw, localRaw: localRaw,
      incomeTax: incomeTax, localTax: localTax, totalTax: totalTax,
      net: a - totalTax,
      incomeCut: round1((incomeRaw - incomeTax) * 100) / 100,
      localCut: round1((localRaw - localTax) * 100) / 100
    };
  }

  /* 2026년(개정 전) 기준 세율 — 2026년 대비 차액의 기준선 */
  function baselineIncomePct(categoryId) {
    var id = categoryById(categoryId).id;
    if (id === 'general') return 3;
    if (id === 'medical' || id === 'insurance' || id === 'door' || id === 'drink') return 3;
    if (id === 'athlete') return 20;
    if (id === 'other') return 8;
    return null;
  }

  /* ── 입력 정규화 ── */
  function normalize(input) {
    var d = input || {};
    var cat = categoryById(d.category);
    var mode = (d.mode === 'split') ? 'split' : 'single';
    var wd = parseDate(d.workDate) || parseDate(DEFAULT_WORK);
    var pd = parseDate(d.payDate) || parseDate(DEFAULT_PAY);
    var fpd = parseDate(d.firstPayDate) || parseDate(DEFAULT_FIRST_PAY);
    var spd = parseDate(d.secondPayDate) || parseDate(DEFAULT_SECOND_PAY);
    var money = function (v) { return round(clamp(num(v), 0, MAX_AMOUNT)); };
    var name = String(d.name == null ? '' : d.name).trim().slice(0, 60);
    return {
      preset: d.preset || null,
      today: d.today || todayISO(),
      name: name || '프리랜서 원천징수 건',
      category: cat.id,
      mode: mode,
      workDate: wd.iso,
      amount: money(d.amount),
      payDate: pd.iso,
      firstAmount: money(d.firstAmount),
      firstPayDate: fpd.iso,
      secondAmount: money(d.secondAmount),
      secondPayDate: spd.iso,
      annualAmount: money(d.annualAmount),
      risk1: !!d.risk1, risk2: !!d.risk2, risk3: !!d.risk3, risk4: !!d.risk4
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

  /* ── 본체 계산 ── */
  function compute(input) {
    var inp = normalize(input);
    var cat = categoryById(inp.category);
    var basePct = baselineIncomePct(cat.id);

    var trancheIn = inp.mode === 'split'
      ? [
          { key: 'first', label: '선금', amount: inp.firstAmount, payDate: inp.firstPayDate },
          { key: 'second', label: '잔금', amount: inp.secondAmount, payDate: inp.secondPayDate }
        ]
      : [{ key: 'single', label: '지급', amount: inp.amount, payDate: inp.payDate }];

    var tranches = [];
    var amountTotal = 0, incomeTotal = 0, localTotal = 0, withTotal = 0, netTotal = 0, oldTotal = 0;
    for (var i = 0; i < trancheIn.length; i++) {
      var t = trancheIn[i];
      var rate = rateFor(cat.id, t.payDate);
      var pd = parseDate(t.payDate);
      var tx = rate.applicable
        ? taxFor(t.amount, rate.incomePct)
        : { amount: t.amount, incomePct: 0, localPct: 0, incomeRaw: 0, localRaw: 0, incomeTax: 0, localTax: 0, totalTax: 0, net: t.amount, incomeCut: 0, localCut: 0 };
      var oldTx = basePct == null ? null : taxFor(t.amount, basePct);
      var dl = deadlineFor(t.payDate);
      var tr = {
        key: t.key, label: t.label, amount: t.amount,
        payDate: pd.iso, payDateDisplay: pd.display, payDow: pd.dow, payDowLabel: pd.dowLabel,
        rate: rate,
        incomeTax: tx.incomeTax, localTax: tx.localTax, totalTax: tx.totalTax, net: tx.net,
        incomeRaw: tx.incomeRaw, localRaw: tx.localRaw, incomeCut: tx.incomeCut, localCut: tx.localCut,
        oldIncomeTax: oldTx ? oldTx.incomeTax : 0,
        oldLocalTax: oldTx ? oldTx.localTax : 0,
        oldTotalTax: oldTx ? oldTx.totalTax : 0,
        oldNet: oldTx ? oldTx.net : t.amount,
        diffNet: oldTx ? (oldTx.totalTax - tx.totalTax) : 0,
        deadline: dl,
        is2027: rate.regime === 'general2027'
      };
      tranches.push(tr);
      amountTotal += tr.amount;
      incomeTotal += tr.incomeTax; localTotal += tr.localTax; withTotal += tr.totalTax; netTotal += tr.net;
      oldTotal += tr.oldTotalTax;
    }

    /* 금액이 0원인 건은 세율 판정에서 빼고 본다 (금액 있는 건이 없으면 첫 건 기준) */
    var activeT = [];
    for (var a = 0; a < tranches.length; a++) if (tranches[a].amount > 0) activeT.push(tranches[a]);
    var eff = activeT.length ? activeT : [tranches[0]];
    var splitTwo = (inp.mode === 'split' && eff.length === 2);
    var first = eff[0];
    var applicable = first.rate.applicable;
    var has2027 = false, all2026 = true;
    for (var j = 0; j < eff.length; j++) {
      if (eff[j].rate.regime === 'general2027') has2027 = true;
      if (eff[j].rate.regime !== 'general2026') all2026 = false;
    }

    /* 적용 세율 배지 */
    var badge, badgeSub;
    if (!applicable) {
      badge = first.rate.badge;
      badgeSub = first.rate.tag + ' · 3.3%·2.2% 인적용역 원천징수 대상이 아니에요';
    } else if (splitTwo && eff[0].rate.badge !== eff[1].rate.badge) {
      badge = eff[0].rate.badge + '+' + eff[1].rate.badge;
      badgeSub = '선금 소득세 ' + pctText(eff[0].rate.incomePct) + ' + 지방 ' + pctText(eff[0].rate.localPct) + ' · 잔금 소득세 ' + pctText(eff[1].rate.incomePct) + ' + 지방 ' + pctText(eff[1].rate.localPct);
    } else if (splitTwo && eff[0].rate.regime === 'general2026') {
      badge = first.rate.badge;
      badgeSub = '선금·잔금 모두 2026년 지급분 — 소득세 3% + 지방소득세 0.3%';
    } else {
      badge = first.rate.badge;
      badgeSub = '소득세 ' + pctText(first.rate.incomePct) + ' + 지방소득세 ' + pctText(first.rate.localPct);
      if (splitTwo) badgeSub = '선금·잔금 모두 ' + badge + ' — 소득세 ' + pctText(first.rate.incomePct) + ' + 지방소득세 ' + pctText(first.rate.localPct);
    }

    /* 2026년 기준선 — 단건은 총액 기준, 분할은 건별 합(2026년에 전액 받았다면의 합) */
    var baseline = basePct == null ? null : taxFor(amountTotal, basePct);
    var diffNet = basePct == null ? 0 : (oldTotal - withTotal);
    var effectivePct = amountTotal > 0 ? (Math.round(withTotal / amountTotal * 10000) / 100) : (applicable ? first.rate.totalPct : 0);

    /* 연간 예상 */
    var annual = {
      active: inp.annualAmount > 0, applicable: cat.id === 'general', amount: inp.annualAmount,
      newWithholding: 0, oldWithholding: 0, delta: 0, newIncomeTax: 0, oldIncomeTax: 0
    };
    if (inp.annualAmount > 0) {
      if (cat.id === 'general') {
        var an = taxFor(inp.annualAmount, 2), ao = taxFor(inp.annualAmount, 3);
        annual.newWithholding = an.totalTax; annual.oldWithholding = ao.totalTax; annual.delta = ao.totalTax - an.totalTax;
        annual.newIncomeTax = an.incomeTax; annual.oldIncomeTax = ao.incomeTax;
      } else if (basePct != null) {
        var ab = taxFor(inp.annualAmount, basePct);
        annual.newWithholding = ab.totalTax; annual.oldWithholding = ab.totalTax; annual.delta = 0;
        annual.newIncomeTax = ab.incomeTax; annual.oldIncomeTax = ab.incomeTax;
      }
    }

    /* 차트 제목 */
    var compareOldTitle, compareNewTitle, appliedKey = 'new';
    if (!applicable) {
      compareOldTitle = ''; compareNewTitle = '';
    } else if (cat.id === 'general') {
      compareOldTitle = '2026년 지급 기준 (3.3%)';
      if (splitTwo) {
        compareOldTitle = '2026년 전액 지급 기준 (3.3%)';
        compareNewTitle = '실제 지급일 기준 (' + badge + ')';
        appliedKey = 'new';
      } else if (has2027) {
        compareNewTitle = '2027년 지급 기준 (2.2%)';
      } else {
        compareNewTitle = '2027년 지급 기준 (2.2%) — 참고';
        appliedKey = 'old';
      }
    } else if (first.rate.regime === 'athlete') {
      compareOldTitle = '2026년 기준 (22%)'; compareNewTitle = '2027년 기준 (22%)';
    } else if (first.rate.regime === 'other') {
      compareOldTitle = '2026년 기준 (8.8%)'; compareNewTitle = '2027년 기준 (8.8%)';
    } else {
      compareOldTitle = '2026년 지급 기준 (3.3%)'; compareNewTitle = '2027년 지급 기준 (3.3% 유지)';
    }

    /* 근로자성 체크 */
    var riskFlags = [inp.risk1, inp.risk2, inp.risk3, inp.risk4];
    var riskItems = [], riskCount = 0, riskShorts = [];
    for (var r = 0; r < RISK_ITEMS.length; r++) {
      var ri = RISK_ITEMS[r];
      var checked = !!riskFlags[r];
      if (checked) { riskCount++; riskShorts.push(ri.short); }
      riskItems.push({ id: ri.id, short: ri.short, text: ri.text, detail: ri.detail, checked: checked });
    }

    var wd = parseDate(inp.workDate);
    var pdSingle = parseDate(inp.payDate);
    var payDateDisplay = inp.mode === 'split'
      ? ('선금 ' + tranches[0].payDateDisplay + ' · 잔금 ' + tranches[1].payDateDisplay)
      : pdSingle.display;

    /* 지급일 기준 안내 */
    var workBefore = wd.iso < CUTOFF;
    var crossYear = workBefore && has2027;

    var metrics = {
      name: inp.name, today: inp.today,
      categoryId: cat.id, categoryShort: cat.short, categoryLabel: cat.label,
      mode: inp.mode, modeLabel: modeById(inp.mode).label, activeCount: activeT.length, splitTwo: splitTwo, activePayDisplay: eff[0].payDateDisplay,
      workDate: wd.iso, workDateDisplay: wd.display, workBefore: workBefore,
      payDate: inp.payDate, payDateDisplay: payDateDisplay, payDateOnly: pdSingle ? pdSingle.display : '',
      amountTotal: amountTotal, annualAmount: inp.annualAmount,
      badge: badge, badgeSub: badgeSub, badgeBasis: first.rate.basis,
      applicable: applicable, covered: first.rate.covered, regime: first.rate.regime,
      has2027: has2027, all2026: all2026, crossYear: crossYear,
      effectivePct: effectivePct, effectivePctText: (amountTotal > 0 ? fmtDec(effectivePct, 2) + '%' : badge),
      tranches: tranches,
      incomeTax: incomeTotal, localTax: localTotal, withholding: withTotal, net: netTotal,
      oldWithholding: oldTotal, diffNet: diffNet, baselinePct: basePct,
      baseline: baseline,
      baselineLabel: basePct == null ? '' : (basePct === 3 ? '3.3%' : (basePct === 20 ? '22%' : (basePct === 8 ? '8.8%' : pctText(basePct)))),
      annual: annual,
      compareOldTitle: compareOldTitle, compareNewTitle: compareNewTitle, appliedKey: appliedKey,
      riskCount: riskCount, riskItems: riskItems, riskShorts: riskShorts.join('·')
    };

    var flags = {
      applicable: applicable,
      has2027: has2027, all2026: all2026, crossYear: crossYear,
      riskAny: riskCount > 0, riskHigh: riskCount >= 3, riskMid: riskCount >= 1 && riskCount <= 2,
      isEmployee: cat.id === 'employee', isNone: !applicable,
      diffPositive: diffNet > 0,
      hasAmount: amountTotal > 0
    };

    var verdict = buildVerdict(inp, metrics, flags);
    var findings = buildFindings(inp, metrics, flags, verdict);

    return { input: inp, metrics: metrics, flags: flags, verdict: verdict, findings: findings };
  }

  /* ── 종합 판정 ── */
  function buildVerdict(inp, m, f) {
    var level, label, title, sub;

    if (f.isEmployee) {
      level = 'bad'; label = '대상 아님 (근로소득)';
      title = '가짜 3.3% 주의 — 근로소득은 근로소득 간이세액표로 원천징수';
      sub = '근로소득을 3.3%·2.2%로 떼면 가짜 3.3% — 소득세법 제129조①3호는 사업소득(인적용역)에만 적용됩니다 · 근로자성 인정 시 회사가 원천세·4대보험·퇴직금을 부담';
    } else if (f.isNone && m.categoryId === 'daily') {
      level = 'info'; label = '원천징수 비대상 (일용근로자)';
      title = '일용근로자 — 3.3%·2.2% 인적용역 원천징수 대상이 아님';
      sub = '일용근로소득은 (일급 − 15만 원) × 6% (지방 0.6%) 방식 — 소득세법 제129조①4호 단서 · 하루 단위로 일급을 받는 근로는 이 계산기가 아니라 일용근로소득 간이세액 방식으로 확인하세요';
    } else if (f.isNone && m.categoryId === 'invoice') {
      level = 'info'; label = '원천징수 비대상 (세금계산서 발급)';
      title = '원천징수 비대상 — 세금계산서 발급 사업자 (사업소득)';
      sub = '세금계산서를 발급하는 사업자는 원천징수 대상이 아니에요 · 부가가치세는 별도로 신고·납부하고 소득세는 2028년 5월 종합소득세 신고로 정산합니다';
    } else if (f.riskHigh) {
      level = 'bad'; label = '가짜 3.3%·2.2% 위험 (' + m.riskCount + '/4)';
      title = '가짜 3.3%·2.2% 위험 — 근로자성 신호 4개 중 ' + m.riskCount + '개 (' + m.riskShorts + ')';
      sub = '적용 세율은 ' + m.badge + '이지만 근로자성 신호가 ' + m.riskCount + '개예요 · 근로소득으로 재분류되면 회사가 원천세 추징·4대보험·퇴직금·연차를 부담하고 계약은 무효가 될 수 있습니다';
    } else if (f.riskMid) {
      level = 'warn'; label = '근로자성 주의 (' + m.riskCount + '/4)';
      title = '가짜 3.3%·2.2% 주의 — 근로자성 신호 ' + m.riskCount + '개 (' + m.riskShorts + ')';
      sub = '적용 세율은 ' + m.badge + ' · 아래 체크리스트에서 해당 항목이 계약·실제 업무와 맞는지 확인하고, 지시·감독이나 고정급이 있다면 근로계약 검토가 필요합니다';
    } else if (m.categoryId === 'general' && m.has2027) {
      level = 'good';
      if (m.splitTwo) {
        sub = '총 ' + fmt(m.amountTotal) + '원 − 원천징수 ' + fmt(m.withholding) + '원 = 실수령 ' + fmt(m.net) + '원 · 2027-01-01 이후 지급분은 2.2% · 2026년 3.3% 대비 +' + fmt(m.diffNet) + '원';
        if (m.badge.indexOf('+') >= 0) {
          label = '지급일별 적용 (' + m.badge + ')';
          title = '지급일별 적용 — 선금 ' + m.tranches[0].rate.badge + ' · 잔금 ' + m.tranches[1].rate.badge + ' (지급일 기준)';
        } else {
          label = m.badge + ' 적용';
          title = m.badge + ' 적용 — 선금·잔금 모두 2027-01-01 이후 지급분 (지급일 기준)';
        }
      } else {
        label = '2.2% 적용';
        title = '2.2% 적용 — 2027-01-01 이후 지급분 (지급일 기준)';
        sub = '지급 ' + fmt(m.amountTotal) + '원 − 원천징수 ' + fmt(m.withholding) + '원 (소득세 ' + fmt(m.incomeTax) + ' + 지방소득세 ' + fmt(m.localTax) + ') = 실수령 ' + fmt(m.net) + '원 · 2026년 3.3% 대비 +' + fmt(m.diffNet) + '원';
      }
      if (f.crossYear) sub += ' · 작업 완료 ' + m.workDateDisplay + '이 2026년이어도 지급일이 2027년이면 2.2%';
    } else if (m.categoryId === 'general' && m.all2026) {
      level = 'info'; label = '3.3% 적용 (2026년 지급분)';
      title = '3.3% 적용 — 2026-12-31 이전 지급분 (지급일 기준)';
      sub = '지급 ' + fmt(m.amountTotal) + '원 − 원천징수 ' + fmt(m.withholding) + '원 = 실수령 ' + fmt(m.net) + '원 · 같은 작업이라도 2027-01-01 이후에 지급하면 2.2%가 적용됩니다';
    } else if (m.categoryId === 'athlete') {
      level = 'info'; label = '22% (외국인 직업운동가)';
      title = '22% — 외국인 직업운동가 (프로스포츠구단 계약, 소득세 20% + 지방 2%)';
      sub = '지급 ' + fmt(m.amountTotal) + '원 − 원천징수 ' + fmt(m.withholding) + '원 = 실수령 ' + fmt(m.net) + '원 · 소득세법 제129조①3호 다목 — 2027년 개정(2%) 대상이 아닙니다';
    } else if (m.categoryId === 'other') {
      level = 'info'; label = '8.8% (기타소득)';
      title = '8.8% (참고) — 기타소득 (강연료·원고료 등)';
      sub = '지급 ' + fmt(m.amountTotal) + '원 − 원천징수 ' + fmt(m.withholding) + '원 = 실수령 ' + fmt(m.net) + '원 · 기타소득금액의 20% (정률경비 60% 가정 시 총액 8% + 지방 0.8%) · 실비 경비가 60%보다 크면 달라집니다';
    } else {
      level = 'info'; label = '3.3% 유지';
      title = '3.3% 유지 — 2027년 개정 제외 업종 (' + m.categoryShort + ')';
      sub = '지급 ' + fmt(m.amountTotal) + '원 − 원천징수 ' + fmt(m.withholding) + '원 (소득세 ' + fmt(m.incomeTax) + ' + 지방소득세 ' + fmt(m.localTax) + ') = 실수령 ' + fmt(m.net) + '원 · 2027-01-01 이후 지급분도 3.3% 그대로 — 2026년 대비 차액 0원';
    }

    /* 이유 칩 */
    var reasons = [];
    if (m.splitTwo) {
      reasons.push({ level: m.tranches[0].is2027 ? 'ok' : 'info', text: '선금 ' + fmt(m.tranches[0].amount) + '원 · ' + m.tranches[0].payDateDisplay + ' → ' + m.tranches[0].rate.badge });
      reasons.push({ level: m.tranches[1].is2027 ? 'ok' : 'info', text: '잔금 ' + fmt(m.tranches[1].amount) + '원 · ' + m.tranches[1].payDateDisplay + ' → ' + m.tranches[1].rate.badge });
    } else {
      reasons.push({ level: m.has2027 ? 'ok' : 'info', text: '지급일 ' + m.payDateDisplay + ' → ' + m.badge });
    }
    if (f.crossYear) reasons.push({ level: 'ok', text: '작업 2026년 · 지급 2027년 → 지급일 기준 적용' });
    if (f.applicable) {
      reasons.push({ level: 'info', text: '소득세 ' + fmt(m.incomeTax) + '원 + 지방소득세 ' + fmt(m.localTax) + '원 = 원천징수 ' + fmt(m.withholding) + '원' });
      reasons.push({ level: m.diffNet > 0 ? 'ok' : 'info', text: m.diffNet > 0 ? ('2026년 3.3% 대비 +' + fmt(m.diffNet) + '원') : '2026년 3.3% 대비 차액 없음' });
      reasons.push({ level: 'warn', text: '2028년 5월 정산 ' + (m.diffNet > 0 ? ('−' + fmt(m.diffNet) + '원') : '영향 없음') });
    } else {
      reasons.push({ level: 'info', text: m.categoryShort + ' — 3.3%·2.2% 원천징수 대상 아님' });
    }
    reasons.push({ level: m.riskCount >= 3 ? 'bad' : (m.riskCount > 0 ? 'warn' : 'ok'), text: '가짜 3.3% 체크 ' + m.riskCount + '/4' });

    return { level: level, label: label, badge: m.badge, title: title, sub: sub, reasons: reasons };
  }

  /* ── 진단 문구 ── */
  function incomeCalcDetail(t) {
    if (!t.rate.applicable) return t.rate.desc;
    var rawStr = fmtRaw(t.incomeRaw);
    var isInt = Math.abs(t.incomeRaw - round(t.incomeRaw)) < 1e-7 && Math.abs(t.incomeRaw - t.incomeTax) < 1e-7;
    if (isInt) return fmt(t.amount) + '원 × ' + pctText(t.rate.incomePct) + ' = ' + fmt(t.incomeTax) + '원 (10원 미만 절사)';
    if (Math.abs(t.incomeRaw - round(t.incomeRaw)) < 1e-7) return fmt(t.amount) + '원 × ' + pctText(t.rate.incomePct) + ' = ' + rawStr + '원 → 10원 미만 절사 ' + fmt(t.incomeTax) + '원';
    return fmt(t.amount) + '원 × ' + pctText(t.rate.incomePct) + ' = ' + rawStr + '원 → 10원 미만 절사 ' + fmt(t.incomeTax) + '원';
  }
  function localCalcDetail(t) {
    if (!t.rate.applicable) return t.rate.desc;
    var raw = fmtRaw(t.localRaw);
    if (Math.abs(t.localRaw - t.localTax) < 1e-7) return '소득세 ' + fmt(t.incomeTax) + '원 × 10% = ' + fmt(t.localTax) + '원';
    return '소득세 ' + fmt(t.incomeTax) + '원 × 10% = ' + raw + '원 → 10원 미만 절사 ' + fmt(t.localTax) + '원';
  }
  function trancheFinding(t) {
    if (!t.rate.applicable) {
      return {
        level: 'info',
        text: t.label + ' ' + fmt(t.amount) + '원 · ' + t.payDateDisplay + ' 지급 → ' + t.rate.badge,
        amountText: '0원',
        detail: t.rate.desc + ' · 실수령 ' + fmt(t.net) + '원'
      };
    }
    return {
      level: t.rate.regime === 'general2027' ? 'ok' : 'info',
      text: t.label + ' ' + fmt(t.amount) + '원 · ' + t.payDateDisplay + ' 지급 → ' + t.rate.badge + ' (' + t.rate.tag + ')',
      amountText: fmt(t.totalTax) + '원',
      detail: '소득세 ' + fmt(t.incomeTax) + '원 + 지방소득세 ' + fmt(t.localTax) + '원 · 실수령 ' + fmt(t.net) + '원 · 신고·납부 ' + t.deadline.dueText
    };
  }

  function buildFindings(inp, m, f, v) {
    var out = [];
    var t0 = m.tranches[0];

    /* 1. 종합 판정 */
    if (f.isEmployee) {
      out.push({ level: 'bad', text: '가짜 3.3% 주의 — 근로소득은 근로소득 간이세액표로 원천징수', amountText: '0원',
        detail: '근로소득을 3.3%·2.2%로 떼면 가짜 3.3% · 소득세법 제129조①3호는 사업소득(인적용역)에만 적용 · 근로자성 인정 시 회사가 원천세·4대보험·퇴직금·연차를 부담' });
    } else if (f.isNone) {
      out.push({ level: 'info', text: v.title, amountText: '0원', detail: t0.rate.desc + ' · 실수령 ' + fmt(m.net) + '원' });
    } else if (f.riskHigh) {
      out.push({ level: 'bad', text: v.title, amountText: m.badge,
        detail: '적용 세율 ' + m.badge + ' · 근로자성 신호 ' + m.riskCount + '개(' + m.riskShorts + ') · 근로소득으로 재분류되면 회사가 원천세 추징·4대보험·퇴직금을 부담' });
    } else if (f.riskMid) {
      out.push({ level: 'warn', text: v.title, amountText: m.badge,
        detail: '적용 세율 ' + m.badge + ' · 근로자성 신호 ' + m.riskCount + '개(' + m.riskShorts + ') · 아래 체크리스트 항목이 실제 계약·업무와 맞는지 확인' });
    } else {
      out.push({ level: v.level, text: v.title, amountText: fmt(m.withholding) + '원',
        detail: m.categoryShort + ' · ' + m.badgeSub + ' = 원천징수 ' + fmt(m.withholding) + '원 · 실수령 ' + fmt(m.net) + '원' });
    }

    /* 2. 분할 지급 — 건별 */
    if (m.mode === 'split' && m.splitTwo) {
      for (var i = 0; i < m.tranches.length; i++) out.push(trancheFinding(m.tranches[i]));
    }

    /* 3. 지급일 기준 */
    if (f.applicable) {
      var dateDetail;
      if (m.mode === 'split' && m.splitTwo) {
        dateDetail = '선금 지급일 ' + m.tranches[0].payDateDisplay + ' → ' + m.tranches[0].rate.badge + ' · 잔금 지급일 ' + m.tranches[1].payDateDisplay + ' → ' + m.tranches[1].rate.badge + ' · 소득세법 부칙 제16조(법률 제22151호) — 2027-01-01 이후 원천징수의무자가 소득을 지급하는 경우부터 2% 적용';
      } else if (m.has2027) {
        dateDetail = '소득세법 부칙 제16조(법률 제22151호) — 2027-01-01 이후 원천징수의무자가 소득을 지급하는 경우부터 2% 적용 · 작업일·완료일이 아니라 지급일이 기준입니다';
      } else if (m.all2026) {
        dateDetail = '소득세법 부칙 제16조 — 2027-01-01 이후 지급분부터 2% 적용 · 2026-12-31 이전 지급이면 3% (개정 전 제129조①3호)';
      } else {
        dateDetail = '지급일과 무관하게 ' + m.badge + ' 고정 (' + t0.rate.basis + ') · ' + t0.rate.desc;
      }
      var dLevel = m.has2027 || m.all2026 || m.mode === 'split' ? 'info' : 'info';
      out.push({
        level: dLevel,
        text: f.crossYear ? ('지급일 기준 — 용역 완료 ' + m.workDateDisplay + '이 아니라 실제 지급일이 기준') :
          (m.mode === 'split' && m.splitTwo ? ('지급일 기준 — 선금 ' + m.tranches[0].payDateDisplay + ' / 잔금 ' + m.tranches[1].payDateDisplay) :
            ('지급일 기준 — 용역 완료 ' + m.workDateDisplay + ' · 지급일 ' + m.payDateDisplay)),
        amountText: '',
        detail: dateDetail
      });
    }

    /* 4. 소득세·지방소득세 계산 */
    if (f.applicable && f.hasAmount) {
      if (m.mode === 'split' && m.splitTwo && m.tranches[0].rate.incomePct !== m.tranches[1].rate.incomePct) {
        out.push({ level: 'ok', text: '소득세 합계 ' + fmt(m.incomeTax) + '원 = 선금 ' + fmt(m.tranches[0].incomeTax) + '원 + 잔금 ' + fmt(m.tranches[1].incomeTax) + '원', amountText: fmt(m.incomeTax) + '원',
          detail: incomeCalcDetail(m.tranches[0]) + ' · ' + incomeCalcDetail(m.tranches[1]) });
        out.push({ level: 'ok', text: '지방소득세 합계 ' + fmt(m.localTax) + '원 = 선금 ' + fmt(m.tranches[0].localTax) + '원 + 잔금 ' + fmt(m.tranches[1].localTax) + '원', amountText: fmt(m.localTax) + '원',
          detail: localCalcDetail(m.tranches[0]) + ' · ' + localCalcDetail(m.tranches[1]) });
      } else {
        out.push({ level: 'ok', text: '소득세 ' + fmt(m.incomeTax) + '원 = ' + incomeCalcDetail(t0), amountText: fmt(m.incomeTax) + '원',
          detail: '10원 미만 끝수는 절사 (국고금 관리법 제47조①) · 원천징수의무자가 지급할 때 소득세를 떼고 지급합니다 (소득세법 제127조①3호)' });
        out.push({ level: 'ok', text: '지방소득세 ' + fmt(m.localTax) + '원 = ' + localCalcDetail(t0), amountText: fmt(m.localTax) + '원',
          detail: '개인지방소득세는 원천징수하는 소득세의 10% — 소득세 원천징수와 동시에 특별징수 (지방세법 제103조의13①)' });
      }
      out.push({ level: 'ok', text: '실수령 ' + fmt(m.net) + '원 = 지급액 ' + fmt(m.amountTotal) + '원 − 원천징수 ' + fmt(m.withholding) + '원', amountText: fmt(m.net) + '원',
        detail: '실효 세율 ' + m.effectivePctText + ' · 소득세 ' + fmt(m.incomeTax) + '원 + 지방소득세 ' + fmt(m.localTax) + '원' });
    }

    /* 5. 2026년 대비 차액 + 5월 정산 */
    if (f.applicable && m.baselinePct != null) {
      if (m.diffNet > 0) {
        out.push({ level: 'ok', text: '2026년 3.3% 대비 +' + fmt(m.diffNet) + '원 더 받음', amountText: '+' + fmt(m.diffNet) + '원',
          detail: '2026-12-31 이전 지급이면 소득세 ' + fmt(m.tranches[0].oldIncomeTax) + '원 + 지방소득세 ' + fmt(m.tranches[0].oldLocalTax) + '원 = ' + fmt(m.oldWithholding) + '원을 떼여 실수령 ' + fmt(m.amountTotal - m.oldWithholding) + '원 · 2027년 지급분은 2.2%로 1.1%p 덜 뗍니다' });
        out.push({ level: 'warn', text: '2.2%는 원천징수만 1.1%p 줄인 것 — 2028년 5월 종합소득세 정산에서 환급이 ' + fmt(m.diffNet) + '원 줄거나 추가 납부가 늘 수 있음', amountText: '−' + fmt(m.diffNet) + '원',
          detail: '최종 세금은 종합소득세 확정신고(2028년 5월)에서 정해집니다 · 원천징수는 미리 떼는 세금이라 덜 뗀 1.1%p는 내년 정산에서 그대로 만납니다' });
      } else {
        out.push({ level: 'info', text: '2026년 3.3% 대비 차액 없음 — ' + m.badge + (m.badge.indexOf('유지') >= 0 ? '' : ' (변동 없음)'), amountText: '0원',
          detail: '2027년 개정(2%)은 일반 인적용역(제129조①3호 본문)에만 적용 · ' + m.categoryShort + '은 ' + t0.rate.basis + '에 따라 ' + m.badge + ' 그대로입니다' });
      }
    }

    /* 6. 원천세 신고·납부 기한 */
    if (f.applicable) {
      if (m.mode === 'split' && m.splitTwo) {
        out.push({ level: 'info', text: '원천세 신고·납부 — 선금 ' + m.tranches[0].payDateDisplay + ' 지급 → ' + m.tranches[0].deadline.dueText + ' · 잔금 ' + m.tranches[1].payDateDisplay + ' 지급 → ' + m.tranches[1].deadline.dueText, amountText: '',
          detail: '소득세법 제128조①·지방세법 제103조의13② — 지급한 달의 다음 달 10일까지 · 국세기본법 제5조① 토·일요일·공휴일이면 다음 날 순연 · 지급자가 홈택스·위택스에서 신고납부 (지급 건별로 각각 신고)' });
      } else {
        out.push({ level: 'info', text: '원천세 신고·납부 — ' + m.payDateDisplay + ' 지급 → ' + t0.deadline.dueText + '까지', amountText: fmt(m.withholding) + '원',
          detail: '소득세법 제128조①·지방세법 제103조의13② — 지급한 달의 다음 달 10일까지 · 국세기본법 제5조① 토·일요일·공휴일이면 다음 날 순연 · 지급자가 홈택스·위택스에서 신고납부' + (t0.deadline.shifted ? ' · ' + t0.deadline.note : '') });
      }
    }

    /* 7. 연간 예상 */
    if (m.annual.active) {
      if (m.annual.applicable) {
        out.push({ level: m.annual.delta > 0 ? 'ok' : 'info', text: '연간 예상 ' + fmt(m.annual.amount) + '원 — 2027년 원천징수 ' + fmt(m.annual.newWithholding) + '원 (3.3%면 ' + fmt(m.annual.oldWithholding) + '원, ' + fmt(m.annual.delta) + '원 덜 뗌)', amountText: '+' + fmt(m.annual.delta) + '원',
          detail: '연간 2.2% 기준 소득세 ' + fmt(m.annual.newIncomeTax) + '원 + 지방소득세 ' + fmt(m.annual.newWithholding - m.annual.newIncomeTax) + '원 · 2028년 5월 종합소득세 정산에서 환급 감소·추가 납부로 −' + fmt(m.annual.delta) + '원' });
      } else {
        out.push({ level: 'info', text: '연간 예상 — 2.2% 개정 대상(일반 인적용역)이 아니라 연간 차이 없음', amountText: '0원',
          detail: '연간 ' + fmt(m.annual.amount) + '원 기준 ' + m.badge + ' 유지 · 연간 원천징수 ' + fmt(m.annual.newWithholding) + '원 (변동 없음)' });
      }
    } else if (f.applicable) {
      out.push({ level: 'info', text: '연간 예상 지급액을 입력하면 2027년 덜 뗌과 2028년 5월 정산 영향을 계산합니다', amountText: '',
        detail: '예: 한 해 1,200만 원이면 2027년 132,000원 덜 뗀 만큼 2028년 5월 종합소득세 정산에서 환급이 줄거나 추가 납부가 늘어납니다' });
    }

    /* 8. 가짜 3.3%·2.2% 체크리스트 */
    var riskLevel = f.riskHigh ? 'bad' : (f.riskMid ? 'warn' : 'ok');
    out.push({
      level: riskLevel,
      text: '가짜 3.3%·2.2% 근로자성 체크 — 신호 ' + m.riskCount + '/4' + (m.riskCount > 0 ? ' (' + m.riskShorts + ')' : ' (해당 없음)'),
      amountText: m.riskCount + '/4',
      detail: '지시·감독, 고정 급여, 회사 장비·보고체계, 전속·시간 판매 중 하나라도 해당되면 근로소득 재분류 위험 · 근로자성 인정 시 회사가 원천세·4대보험·퇴직금·연차를 부담하고 계약은 근로계약으로 다뤄질 수 있습니다'
    });

    /* 9. 3.3% 과다 원천징수 경고 (일반 인적용역 2027년 지급분) */
    if (m.categoryId === 'general' && m.has2027 && f.hasAmount) {
      var over = m.diffNet > 0 ? m.diffNet : (m.mode === 'split' ? m.tranches[1].diffNet : 0);
      out.push({ level: 'info', text: '회사가 2027년 지급분을 3.3%로 계속 떼면 1.1%p(' + fmt(over) + '원) 과다 원천징수', amountText: '−' + fmt(over) + '원',
        detail: '2027-01-01 이후 지급분은 소득세 2%를 적용해야 하므로 3%로 뗀 경우 초과분은 다음 달 원천세 신고에서 정산하거나 2028년 5월 종합소득세 신고에서 환급 · 의료보건·보험모집인·방문판매·음료품 계약배달은 3.3%가 맞습니다' });
    }

    /* 10. 면책 */
    out.push({ level: 'info', text: '참고용 계산기 — 개별 거래는 세무서나 세무 전문가에게 확인하세요', amountText: '',
      detail: '기준 2027-01-01 · 소득세법 제129조①3호 [법률 제22151호, 2026. 12. 22. 개정 · 2027. 1. 1. 시행] 부칙 제1조·제16조 · 지방세법 제103조의13 · 국세기본법 제5조① · 국고금 관리법 제47조① · 원천징수 대상·세율은 거래 형태에 따라 달라질 수 있습니다' });

    return out;
  }

  /* ── 요약·CSV ── */
  function summaryText(res) {
    if (!res || !res.metrics) return '';
    var m = res.metrics, v = res.verdict;
    var L = [];
    L.push('[Withhold22 Guard] ' + m.name + ' — ' + m.categoryShort + ' · ' + (m.mode === 'split' ? '분할 지급(선금·잔금)' : '단건 지급'));
    L.push('적용 세율: ' + m.badge + ' (' + m.badgeSub + ') · ' + m.badgeBasis + (m.covered ? ' · 2027-01-01 이후 지급분' : ''));
    L.push('용역 완료: ' + m.workDateDisplay + ' → 지급일: ' + m.payDateDisplay + ' (지급일 기준)');
    if (m.mode === 'split' && m.splitTwo) {
      for (var i = 0; i < m.tranches.length; i++) {
        var t = m.tranches[i];
        L.push(t.label + ': ' + fmt(t.amount) + '원 · ' + t.payDateDisplay + ' 지급 → ' + t.rate.badge + ' · 소득세 ' + fmt(t.incomeTax) + '원 + 지방소득세 ' + fmt(t.localTax) + '원 = ' + fmt(t.totalTax) + '원 · 실수령 ' + fmt(t.net) + '원 · 신고·납부 ' + t.deadline.dueText);
      }
    }
    L.push('합계: 지급 ' + fmt(m.amountTotal) + '원 → 소득세 ' + fmt(m.incomeTax) + '원 + 지방소득세 ' + fmt(m.localTax) + '원 = 원천징수 ' + fmt(m.withholding) + '원 → 실수령 ' + fmt(m.net) + '원');
    if (m.applicable) {
      if (m.diffNet > 0) {
        L.push('2026년 3.3% 대비: +' + fmt(m.diffNet) + '원 더 받음 (2028년 5월 종합소득세 정산에서 환급 감소·추가 납부로 −' + fmt(m.diffNet) + '원)');
      } else {
        L.push('2026년 3.3% 대비: 차액 없음 (' + m.badge + ' 유지)');
      }
      if (m.annual.active && m.annual.applicable) {
        L.push('연간 예상 ' + fmt(m.annual.amount) + '원: 2027년 원천징수 ' + fmt(m.annual.newWithholding) + '원 (3.3%면 ' + fmt(m.annual.oldWithholding) + '원) → ' + fmt(m.annual.delta) + '원 덜 뗌 → 2028년 5월 정산 영향 −' + fmt(m.annual.delta) + '원');
      } else if (m.annual.active) {
        L.push('연간 예상 ' + fmt(m.annual.amount) + '원: ' + m.badge + ' 유지 — 연간 차이 없음');
      }
      L.push('원천세 신고·납부: ' + (m.splitTwo ? ('선금 ' + m.tranches[0].deadline.dueText + ' · 잔금 ' + m.tranches[1].deadline.dueText) : (((m.mode === 'split' ? m.activePayDisplay : m.payDateDisplay)) + ' 지급 → ' + m.tranches[0].deadline.dueText + '까지')) + ' (지급한 달 다음 달 10일, 토·일·공휴일 순연)');
    }
    L.push('가짜 3.3%·2.2% 근로자성 체크: ' + m.riskCount + '/4' + (m.riskCount > 0 ? ' (' + m.riskShorts + ')' : ''));
    L.push('판정: ' + v.title);
    L.push('근거: 소득세법 제129조①3호 [법률 제22151호, 2026. 12. 22. 개정 · 2027. 1. 1. 시행] 부칙 제1조·제16조 · 지방세법 제103조의13 · 국고금 관리법 제47조①');
    L.push('참고용 계산기 — 개별 거래는 세무서나 세무 전문가에게 확인하세요 (' + m.today + ')');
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
    line('기본', '업종·소득 구분', m.categoryShort, m.categoryLabel);
    line('기본', '지급 방식', m.mode === 'split' ? '분할 지급(선금·잔금)' : '단건 지급', m.modeLabel);
    line('기본', '용역 완료일(작업일)', m.workDateDisplay, '지급일이 기준 (소득세법 부칙 제16조)');
    line('기본', '지급일', m.payDateDisplay, m.mode === 'split' ? '선금·잔금 각각 판정' : '2026-12-31 이전 3.3% · 2027-01-01 이후 2.2%');
    line('기본', '지급액 합계', m.amountTotal, '원');
    line('세율', '적용 세율 배지', m.badge, m.badgeSub + ' · ' + m.badgeBasis);
    line('세율', '실효 세율', m.effectivePct, '%');
    for (var i = 0; i < m.tranches.length; i++) {
      var t = m.tranches[i];
      var sec = '지급건' + (i + 1);
      var tl = (t.label === '지급' ? '지급 ' : t.label + ' ');
      line(sec, tl + '금액', t.amount, '원 · ' + t.payDateDisplay + ' 지급');
      line(sec, tl + '적용 세율', t.rate.badge, t.rate.desc);
      line(sec, tl + '소득세', t.incomeTax, '원 · ' + pctText(t.rate.incomePct) + ' · 10원 미만 절사');
      line(sec, tl + '지방소득세', t.localTax, '원 · 소득세의 10%');
      line(sec, tl + '원천징수 합계', t.totalTax, '원');
      line(sec, tl + '실수령액', t.net, '원');
      line(sec, tl + '신고·납부 기한', t.deadline.dueText, '지급한 달 다음 달 10일 (국세기본법 제5조① 순연)');
    }
    line('합계', '소득세 합계', m.incomeTax, '원');
    line('합계', '지방소득세 합계', m.localTax, '원');
    line('합계', '원천징수 합계', m.withholding, '원');
    line('합계', '실수령액', m.net, '원');
    if (m.baseline) {
      line('비교', '2026년 3.3% 기준 원천징수', m.oldWithholding, '원 · 개정 전 세율 기준');
      line('비교', '2026년 대비 추가 실수령', m.diffNet, '원 · 2027년 지급분 1.1%p 인하 효과');
      line('비교', '2028년 5월 정산 영향', -m.diffNet, '원 · 환급 감소 또는 추가 납부');
    }
    if (m.annual.active) {
      line('연간', '연간 예상 지급액', m.annual.amount, '원');
      line('연간', '2027년 연간 원천징수', m.annual.newWithholding, '원 · ' + m.badge);
      line('연간', '2026년 기준 연간 원천징수', m.annual.oldWithholding, '원');
      line('연간', '연간 차액', m.annual.delta, '원 · 2028년 5월 정산 영향 −' + m.annual.delta + '원');
    }
    line('체크', '가짜 3.3%·2.2% 근로자성 신호', m.riskCount + '/4', m.riskCount > 0 ? m.riskShorts : '해당 없음');
    line('판정', '판정', v.label, v.title);
    for (var j = 0; j < res.findings.length; j++) {
      var fd = res.findings[j];
      line('진단', fd.level, fd.text, (fd.detail || '') + (fd.amountText ? ' [' + fd.amountText + ']' : ''));
    }
    line('안내', '면책', '참고용 계산기 — 세무 자문 아님 · 개별 거래는 세무서나 세무 전문가에게 확인하세요', 'Withhold22 Guard');
    return rows.join('\r\n');
  }

  return {
    VERSION: VERSION, EPS: EPS, MAX_SLOTS: MAX_SLOTS, CUTOFF: CUTOFF, MAX_AMOUNT: MAX_AMOUNT,
    DEFAULT_WORK: DEFAULT_WORK, DEFAULT_PAY: DEFAULT_PAY, DEFAULT_FIRST_PAY: DEFAULT_FIRST_PAY, DEFAULT_SECOND_PAY: DEFAULT_SECOND_PAY,
    DOW_KO: DOW_KO, CATEGORIES: CATEGORIES, MODES: MODES, RATE_SPECS: RATE_SPECS, RATE_ROWS: RATE_ROWS, RISK_ITEMS: RISK_ITEMS, PRESETS: PRESETS,
    num: num, clamp: clamp, round: round, round1: round1, floor10: floor10, fmt: fmt, fmtDec: fmtDec, fmtRaw: fmtRaw, pctText: pctText, signed: signed, todayISO: todayISO,
    categoryById: categoryById, modeById: modeById, presetById: presetById,
    parseDate: parseDate, deadlineFor: deadlineFor, rateFor: rateFor, taxFor: taxFor, baselineIncomePct: baselineIncomePct,
    presetInput: presetInput, normalize: normalize, compute: compute,
    summaryText: summaryText, csvText: csvText
  };
});
