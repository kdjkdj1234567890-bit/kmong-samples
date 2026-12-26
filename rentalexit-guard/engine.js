/* RentalExit Guard — 정수기·비데·공기청정기·매트리스 렌탈 중도해지 위약금·철거비·등록비·손익분기 계산 엔진
   브라우저와 QuickJS 양쪽에서 동작하는 순수 로직 (서버 전송 없음)

   기준 (2026-12 참고 모델 · 계약서·회사·시점에 따라 달라짐 — 화면에서 모두 고칠 수 있음)
   · 약정 기간(termMonths)과 사용 기간(usedMonths) → 남은 개월 R = 약정 − 사용
     총 약정금액 = 월 렌탈료(약정가) × 약정 기간
     남은 약정액 = 월 렌탈료 × 남은 개월 · 누적 납부액 = 월 렌탈료 × 사용 개월
     월 할인액 = max(0, 정상가 − 약정가)
   · 기준 위약금(계약서 산식) — 산정 방식 4종
     - 할인반환금(discountReturn): 월 할인액 × 사용 개월 × 반환율%
     - 잔여 약정률(remainingPct): 남은 약정액 × 위약금률%
     - 정액(fixed): 계약서 정액
     - 면제(none): 0원
     상한(capPct > 0) = 총 약정금액 × 상한% → 기준 위약금 = min(산식 값, 상한)
     (capPct = 0 이면 상한 없음)
   · 청구 위약금 = 회사 고지 금액(quotedPenalty). 0(미입력)이면 기준 위약금을 그대로 쓴다.
     기준 대비 초과율 = (청구 − 기준) ÷ 기준
     · 청구 > 기준 × 1.10 + 1원, 또는 청구 > 위약금 상한, 또는 청구 > 남은 약정액 → 과다청구 의심
     · 그보다 작게 청구 > 기준 + 1원 → 주의
   · 해지 총비용 = 청구 위약금 + 철거·수거비 + 미납 요금 − 환급액(등록비·보증금)
   · 비교 옵션 3종 (남은 개월 R을 기준으로 현재가치 NPV로 비교)
     - 유지: 남은 개월 × 월 렌탈료의 현재가치
     - 해지 + 자가구매: 해지 총비용 + 기기 실부담(구매가 − 잔존가치 현재가치) + 월 유지비 × R의 현재가치
     - 해지 + 신규렌탈: 해지 총비용 + 신규 등록비·설치비 + 신규 월 렌탈료 × R의 현재가치
     월 할인율 d = (1 + 연 할인율%)^(1/12) − 1 (연 0%면 단순 합계)
   · 최저 비용 옵션 = 세 옵션 중 총비용 최소(같으면 유지 우선)
     절감액 = 유지 비용 − 최저 비용 · 절감률 = 절감액 ÷ 유지 비용 (5% 미만이면 "비슷" → 주의)
   · 손익분기 위약금(자가구매) = 유지 비용 − (철거비 + 미납 − 환급) − 기기 실부담 − 월 유지비 현재가치
     → 청구 위약금이 이 금액 이하이면 해지+자가구매가 유리
     손익분기 잔여 개월 = 해지안이 유지보다 싸지는 최소 남은 개월 수
   · 금액은 '원' 단위 정수로 반올림하고 비율은 표시에서 반올림한다.

   숫자는 모두 참고용 시뮬레이션이며 법률·소비자분쟁 자문이 아니다. */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.REG = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';
  var EPS = 1e-9;
  var WARN_OVER_RATE = 0.10;            /* 기준 위약금 대비 10% 초과 → 과다청구 의심 */
  var TOL_ABS = 1;                      /* 1원 이내 차이는 무시 */
  var SIMILAR_RATE = 0.05;              /* 절감액이 유지 비용의 5% 미만 → 비슷(주의) */
  var MAX_SLOTS = 8;
  var MAX_TERM_MONTHS = 120;
  var MAX_RATE_PCT = 100;
  var MAX_DISCOUNT_PCT = 50;
  var DEFAULT_CAP_PCT = 10;
  var DEFAULT_RATE_PCT = 100;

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
  function pvAnnuity(m, n, d) {
    if (n <= 0 || m <= 0) return 0;
    if (d <= 0) return m * n;
    return m * (1 - Math.pow(1 + d, -n)) / d;
  }

  /* ── 선택지 ── */
  var PRODUCTS = [
    { id: 'water', label: '정수기' },
    { id: 'bidet', label: '비데' },
    { id: 'air', label: '공기청정기' },
    { id: 'mattress', label: '매트리스' },
    { id: 'massage', label: '안마의자' },
    { id: 'other', label: '기타' }
  ];
  var PRODUCT_MAP = {};
  PRODUCTS.forEach(function (p) { PRODUCT_MAP[p.id] = p; });
  function productLabel(id) { var p = PRODUCT_MAP[id]; return p ? p.label : id; }

  var PENALTY_MODES = [
    { id: 'discountReturn', label: '할인반환금 (월 할인액 × 사용개월 × 반환율)', short: '할인반환금', desc: '정상가와 약정가의 차액(월 할인액)을 사용한 개월 수만큼 돌려 내는 방식' },
    { id: 'remainingPct', label: '잔여 약정액 × 위약금률 (%)', short: '잔여 약정률', desc: '남은 약정액에 위약금률을 곱하는 방식' },
    { id: 'fixed', label: '계약서 정액', short: '정액', desc: '계약서에 적힌 고정 위약금' },
    { id: 'none', label: '위약금 없음 (면제)', short: '면제', desc: '중도해지 위약금이 없는 계약' }
  ];
  var PENALTY_MODE_MAP = {};
  PENALTY_MODES.forEach(function (p) { PENALTY_MODE_MAP[p.id] = p; });
  function penaltyModeLabel(id) { var p = PENALTY_MODE_MAP[id]; return p ? p.label : id; }
  function penaltyModeShort(id) { var p = PENALTY_MODE_MAP[id]; return p ? p.short : id; }

  var OPTIONS = [
    { id: 'keep', label: '유지 (계속 렌탈)', short: '유지', desc: '남은 개월 동안 약정 렌탈료를 계속 낸다' },
    { id: 'buy', label: '해지 + 자가구매', short: '해지+자가구매', desc: '위약금·철거비를 내고 해지한 뒤 기기를 직접 산다' },
    { id: 'renew', label: '해지 + 신규렌탈', short: '해지+신규렌탈', desc: '해지한 뒤 새 렌탈 계약으로 바꾼다' }
  ];
  var OPTION_MAP = {};
  OPTIONS.forEach(function (o) { OPTION_MAP[o.id] = o; });
  function optionLabel(id) { var o = OPTION_MAP[id]; return o ? o.label : id; }

  /* ── 프리셋 3종 ── */
  var PRESETS = [
    {
      id: 'water-purifier-ok', label: '정수기 5년 약정 (적정)',
      sub: '30/60개월 사용 · 위약금 상한 적용 · 자가구매 9.8% 절감',
      note: '정수기 · 60개월 약정 중 30개월 사용(잔여 30개월) · 월 39,900원(정상가 49,900원) · 월 할인액 10,000원 × 30개월 = 300,000원이지만 총 약정금액의 10% 상한 239,400원 적용 → 기준 위약금 239,400원 · 철거비 30,000원 → 해지 총비용 269,400원 · 유지 1,197,000원 vs 해지+자가구매 1,079,400원 → 117,600원(9.8%) 절감으로 적정',
      input: {
        contractName: '정수기 5년 약정', product: 'water',
        termMonths: 60, usedMonths: 30, monthlyFee: 39900, regularFee: 49900,
        signupFee: 100000, removeFee: 30000, unpaidFee: 0, refundAmount: 0,
        penaltyMode: 'discountReturn', penaltyRatePct: 100, fixedPenalty: 0, capPct: 10,
        quotedPenalty: 0,
        buyoutPrice: 450000, buyoutMonthly: 12000, buyoutResidual: 0,
        newMonthly: 42000, newSignupFee: 100000,
        discountAnnualPct: 0, activeOption: 'buy'
      }
    },
    {
      id: 'bidet-warn', label: '비데 3년 약정 (주의)',
      sub: '16/36개월 사용 · 청구 위약금이 기준보다 6.0% 높음',
      note: '비데 · 36개월 약정 중 16개월 사용(잔여 20개월) · 월 29,900원(정상가 34,900원) · 월 할인액 5,000원 × 16개월 = 기준 위약금 80,000원(상한 107,640원 이내)인데 청구 84,800원으로 +4,800원(6.0%) 높아 주의 · 해지 총비용 114,800원 · 해지+자가구매 494,800원이 유지 598,000원보다 103,200원(17.3%) 저렴',
      input: {
        contractName: '비데 3년 약정', product: 'bidet',
        termMonths: 36, usedMonths: 16, monthlyFee: 29900, regularFee: 34900,
        signupFee: 80000, removeFee: 30000, unpaidFee: 0, refundAmount: 0,
        penaltyMode: 'discountReturn', penaltyRatePct: 100, fixedPenalty: 0, capPct: 10,
        quotedPenalty: 84800,
        buyoutPrice: 300000, buyoutMonthly: 4000, buyoutResidual: 0,
        newMonthly: 32000, newSignupFee: 80000,
        discountAnnualPct: 0, activeOption: 'buy'
      }
    },
    {
      id: 'mattress-over', label: '매트리스 5년 약정 (과다청구 의심)',
      sub: '7/60개월 사용 · 기준 70,000원인데 250,000원 청구',
      note: '매트리스 · 60개월 약정 중 7개월 사용(잔여 53개월) · 월 59,000원(정상가 69,000원) · 월 할인액 10,000원 × 7개월 = 기준 위약금 70,000원(상한 354,000원 이내)인데 청구 250,000원으로 +180,000원(257.1%) 높아 과다청구 의심 · 해지 총비용 300,000원 · 해지+자가구매 1,290,000원이 유지 3,127,000원보다 1,837,000원(58.7%) 저렴',
      input: {
        contractName: '매트리스 5년 약정', product: 'mattress',
        termMonths: 60, usedMonths: 7, monthlyFee: 59000, regularFee: 69000,
        signupFee: 150000, removeFee: 50000, unpaidFee: 0, refundAmount: 0,
        penaltyMode: 'discountReturn', penaltyRatePct: 100, fixedPenalty: 0, capPct: 10,
        quotedPenalty: 250000,
        buyoutPrice: 990000, buyoutMonthly: 0, buyoutResidual: 0,
        newMonthly: 62000, newSignupFee: 150000,
        discountAnnualPct: 0, activeOption: 'buy'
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
      contractName: raw.contractName == null ? '' : String(raw.contractName),
      product: raw.product,
      termMonths: raw.termMonths,
      usedMonths: raw.usedMonths,
      monthlyFee: raw.monthlyFee,
      regularFee: raw.regularFee,
      signupFee: raw.signupFee,
      removeFee: raw.removeFee,
      unpaidFee: raw.unpaidFee,
      refundAmount: raw.refundAmount,
      penaltyMode: raw.penaltyMode,
      penaltyRatePct: raw.penaltyRatePct,
      fixedPenalty: raw.fixedPenalty,
      capPct: raw.capPct,
      quotedPenalty: raw.quotedPenalty,
      buyoutPrice: raw.buyoutPrice,
      buyoutMonthly: raw.buyoutMonthly,
      buyoutResidual: raw.buyoutResidual,
      newMonthly: raw.newMonthly,
      newSignupFee: raw.newSignupFee,
      discountAnnualPct: raw.discountAnnualPct,
      activeOption: raw.activeOption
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
    var tm = round(num(input.termMonths));
    tm = clamp(tm, 0, MAX_TERM_MONTHS);
    var um = round(num(input.usedMonths));
    um = clamp(um, 0, tm);
    var rate = input.penaltyRatePct;
    var cap = input.capPct;
    var disc = input.discountAnnualPct;
    return {
      preset: input.preset || null,
      today: input.today || todayISO(),
      contractName: String(input.contractName == null ? '' : input.contractName).trim(),
      product: PRODUCT_MAP[input.product] ? input.product : 'water',
      termMonths: tm,
      usedMonths: um,
      monthlyFee: max0(input.monthlyFee),
      regularFee: max0(input.regularFee),
      signupFee: max0(input.signupFee),
      removeFee: max0(input.removeFee),
      unpaidFee: max0(input.unpaidFee),
      refundAmount: max0(input.refundAmount),
      penaltyMode: PENALTY_MODE_MAP[input.penaltyMode] ? input.penaltyMode : 'discountReturn',
      penaltyRatePct: clamp(rate == null || rate === '' ? DEFAULT_RATE_PCT : num(rate), 0, MAX_RATE_PCT),
      fixedPenalty: max0(input.fixedPenalty),
      capPct: clamp(cap == null || cap === '' ? DEFAULT_CAP_PCT : num(cap), 0, 100),
      quotedPenalty: max0(input.quotedPenalty),
      buyoutPrice: max0(input.buyoutPrice),
      buyoutMonthly: max0(input.buyoutMonthly),
      buyoutResidual: max0(input.buyoutResidual),
      newMonthly: max0(input.newMonthly),
      newSignupFee: max0(input.newSignupFee),
      discountAnnualPct: clamp(disc == null || disc === '' ? 0 : num(disc), 0, MAX_DISCOUNT_PCT),
      activeOption: OPTION_MAP[input.activeOption] ? input.activeOption : 'keep'
    };
  }

  /* ── 입력 보정 경고 ── */
  function collectWarnings(raw, inp) {
    var w = [];
    raw = raw || {};
    if (num(raw.termMonths) < 0) w.push({ key: 'term-negative', level: 'warn', text: '약정 기간이 음수라 0개월로 보정했습니다' });
    if (num(raw.termMonths) > MAX_TERM_MONTHS) w.push({ key: 'term-clamp', level: 'warn', text: '약정 기간이 ' + MAX_TERM_MONTHS + '개월을 넘어 ' + MAX_TERM_MONTHS + '개월로 보정했습니다' });
    if (num(raw.usedMonths) < 0) w.push({ key: 'used-negative', level: 'warn', text: '사용 기간이 음수라 0개월로 보정했습니다' });
    if (inp.termMonths > 0 && round(num(raw.usedMonths)) > inp.termMonths) {
      w.push({ key: 'used-clamp', level: 'warn', text: '사용 기간이 약정 기간을 넘어 약정 기간 ' + inp.termMonths + '개월로 보정했습니다' });
    }
    if (num(raw.monthlyFee) < 0) w.push({ key: 'monthly-negative', level: 'warn', text: '월 렌탈료가 음수라 0원으로 보정했습니다' });
    if (num(raw.regularFee) < 0) w.push({ key: 'regular-negative', level: 'warn', text: '정상가가 음수라 0원으로 보정했습니다' });
    if (num(raw.signupFee) < 0) w.push({ key: 'signup-negative', level: 'warn', text: '초기 등록비·설치비가 음수라 0원으로 보정했습니다' });
    if (num(raw.removeFee) < 0) w.push({ key: 'remove-negative', level: 'warn', text: '철거·수거비가 음수라 0원으로 보정했습니다' });
    if (num(raw.unpaidFee) < 0) w.push({ key: 'unpaid-negative', level: 'warn', text: '미납 요금이 음수라 0원으로 보정했습니다' });
    if (num(raw.refundAmount) < 0) w.push({ key: 'refund-negative', level: 'warn', text: '환급액이 음수라 0원으로 보정했습니다' });
    if (num(raw.penaltyRatePct) < 0) w.push({ key: 'rate-under', level: 'warn', text: '반환율·위약금률이 음수라 0%로 보정했습니다' });
    if (num(raw.penaltyRatePct) > MAX_RATE_PCT) w.push({ key: 'rate-clamp', level: 'warn', text: '반환율·위약금률이 100%를 넘어 100%로 보정했습니다' });
    if (num(raw.fixedPenalty) < 0) w.push({ key: 'fixed-negative', level: 'warn', text: '정액 위약금이 음수라 0원으로 보정했습니다' });
    if (num(raw.capPct) < 0) w.push({ key: 'cap-under', level: 'warn', text: '위약금 상한이 음수라 0%(상한 없음)로 보정했습니다' });
    if (num(raw.capPct) > 100) w.push({ key: 'cap-clamp', level: 'warn', text: '위약금 상한이 100%를 넘어 100%로 보정했습니다' });
    if (num(raw.quotedPenalty) < 0) w.push({ key: 'quoted-negative', level: 'warn', text: '청구 위약금이 음수라 0원(미입력)으로 보정했습니다' });
    if (num(raw.buyoutPrice) < 0) w.push({ key: 'buyout-negative', level: 'warn', text: '자가구매 기기값이 음수라 0원으로 보정했습니다' });
    if (num(raw.buyoutMonthly) < 0) w.push({ key: 'upkeep-negative', level: 'warn', text: '자가구매 월 유지비가 음수라 0원으로 보정했습니다' });
    if (num(raw.buyoutResidual) < 0) w.push({ key: 'residual-negative', level: 'warn', text: '잔존가치가 음수라 0원으로 보정했습니다' });
    if (num(raw.newMonthly) < 0) w.push({ key: 'newmonthly-negative', level: 'warn', text: '신규 렌탈 월료가 음수라 0원으로 보정했습니다' });
    if (num(raw.newSignupFee) < 0) w.push({ key: 'newsignup-negative', level: 'warn', text: '신규 등록비·설치비가 음수라 0원으로 보정했습니다' });
    if (num(raw.discountAnnualPct) < 0) w.push({ key: 'disc-under', level: 'warn', text: '연 할인율이 음수라 0%로 보정했습니다' });
    if (num(raw.discountAnnualPct) > MAX_DISCOUNT_PCT) w.push({ key: 'disc-clamp', level: 'warn', text: '연 할인율이 ' + MAX_DISCOUNT_PCT + '%를 넘어 ' + MAX_DISCOUNT_PCT + '%로 보정했습니다' });
    return w;
  }

  /* ── 옵션별 비용 구성 조각 (합 = 옵션 총비용) ── */
  function buildSegments(id, m) {
    var parts;
    if (id === 'keep') {
      parts = [{ key: 'keep', label: '남은 렌탈료', val: m.keepCost }];
    } else if (id === 'buy') {
      parts = [
        { key: 'penalty', label: '위약금', val: m.quotedPenalty },
        { key: 'remove', label: '철거·수거비', val: m.removeFee },
        { key: 'unpaid', label: '미납 요금', val: m.unpaidFee },
        { key: 'device', label: (m.residualPV > 0 ? '기기 구매(잔존가치 차감)' : '기기 구매'), val: m.netDeviceCost },
        { key: 'upkeep', label: '월 유지비', val: m.buyUpkeepPV }
      ];
    } else {
      parts = [
        { key: 'penalty', label: '위약금', val: m.quotedPenalty },
        { key: 'remove', label: '철거·수거비', val: m.removeFee },
        { key: 'unpaid', label: '미납 요금', val: m.unpaidFee },
        { key: 'signup', label: '신규 등록비·설치비', val: m.newSignupFee },
        { key: 'rental', label: '신규 렌탈료', val: m.newRentalPV }
      ];
    }
    /* 환급액은 앞에서부터 차감 */
    var rem = m.refundAmount;
    for (var i = 0; i < parts.length && rem > 0; i++) {
      var cut = Math.min(parts[i].val, rem);
      parts[i].val -= cut;
      rem -= cut;
    }
    return parts.filter(function (p) { return p.val > 0.0001; });
  }
  function sumSegs(segs) {
    var s = 0;
    for (var i = 0; i < segs.length; i++) s += segs[i].val;
    return s;
  }

  /* ── 계산 ── */
  function compute(input) {
    var raw = input || {};
    var inp = normalize(raw);
    var warnings = collectWarnings(raw, inp);

    var term = inp.termMonths;
    var used = inp.usedMonths;
    var R = Math.max(0, term - used);
    var monthly = inp.monthlyFee;
    var regular = inp.regularFee;

    /* 1차: 약정 금액 */
    var totalContract = round(monthly * term);
    var paidToDate = round(monthly * used);
    var remainContract = round(monthly * R);
    var discountMonthly = Math.max(0, regular - monthly);
    var capAmount = round(totalContract * inp.capPct / 100);
    var hasCap = inp.capPct > 0;

    /* 2차: 기준 위약금 (계약서 산식) */
    var penaltyRaw = 0;
    if (inp.penaltyMode === 'discountReturn') {
      penaltyRaw = round(discountMonthly * used * inp.penaltyRatePct / 100);
    } else if (inp.penaltyMode === 'remainingPct') {
      penaltyRaw = round(remainContract * inp.penaltyRatePct / 100);
    } else if (inp.penaltyMode === 'fixed') {
      penaltyRaw = round(inp.fixedPenalty);
    } else {
      penaltyRaw = 0;
    }
    var penaltyCapped = hasCap && penaltyRaw > capAmount;
    var penalty = hasCap ? Math.min(penaltyRaw, capAmount) : penaltyRaw;

    /* 3차: 청구 위약금 대조 */
    var quoteEntered = inp.quotedPenalty > 0;
    var quoted = quoteEntered ? round(inp.quotedPenalty) : penalty;
    var excess = quoted - penalty;
    var excessRate = penalty > 0 ? excess / penalty : null;
    var overCap = hasCap && quoted > capAmount + TOL_ABS;
    var overRemain = remainContract > 0 && quoted > remainContract + TOL_ABS;
    var overBase = penalty > 0 ? quoted > penalty * (1 + WARN_OVER_RATE) + TOL_ABS : quoted > TOL_ABS;
    var overBad = quoteEntered && (overCap || overRemain || overBase);
    var overWarn = quoteEntered && !overBad && quoted > penalty + TOL_ABS;

    /* 4차: 해지 총비용 */
    var exitCost = quoted + inp.removeFee + inp.unpaidFee - inp.refundAmount;

    /* 5차: 현재가치(NPV) */
    var d = inp.discountAnnualPct > 0 ? Math.pow(1 + inp.discountAnnualPct / 100, 1 / 12) - 1 : 0;
    var keepCost = pvAnnuity(monthly, R, d);
    var buyUpkeepPV = pvAnnuity(inp.buyoutMonthly, R, d);
    var residualPV = R > 0 ? inp.buyoutResidual / Math.pow(1 + d, R) : 0;
    var netDeviceCost = Math.max(0, inp.buyoutPrice - residualPV);
    var buyCost = exitCost + netDeviceCost + buyUpkeepPV;
    var newRentalPV = pvAnnuity(inp.newMonthly, R, d);
    var renewCost = exitCost + inp.newSignupFee + newRentalPV;

    /* 손익분기 위약금 */
    var fixedExitOthers = inp.removeFee + inp.unpaidFee - inp.refundAmount;
    var bePenaltyBuy = keepCost - fixedExitOthers - netDeviceCost - buyUpkeepPV;
    var bePenaltyRenew = keepCost - fixedExitOthers - inp.newSignupFee - newRentalPV;
    var bePenalty = Math.max(bePenaltyBuy, bePenaltyRenew);

    /* 손익분기 잔여 개월 (현재 청구 위약금 기준) */
    var beRemainBuy = null, beRemainRenew = null, r;
    for (r = 1; r <= term; r++) {
      var residR = d > 0 ? inp.buyoutResidual / Math.pow(1 + d, r) : inp.buyoutResidual;
      var ndR = Math.max(0, inp.buyoutPrice - residR);
      if (exitCost + ndR + pvAnnuity(inp.buyoutMonthly, r, d) <= pvAnnuity(monthly, r, d) + 1e-6) { beRemainBuy = r; break; }
    }
    for (r = 1; r <= term; r++) {
      if (exitCost + inp.newSignupFee + pvAnnuity(inp.newMonthly, r, d) <= pvAnnuity(monthly, r, d) + 1e-6) { beRemainRenew = r; break; }
    }
    var beRemainMonths = null;
    if (beRemainBuy != null) beRemainMonths = beRemainBuy;
    if (beRemainRenew != null && (beRemainMonths == null || beRemainRenew < beRemainMonths)) beRemainMonths = beRemainRenew;

    /* 6차: 옵션 3종 */
    var base = {
      termMonths: term, usedMonths: used, remainingMonths: R,
      monthlyFee: monthly, regularFee: regular, discountMonthly: discountMonthly,
      signupFee: inp.signupFee, removeFee: inp.removeFee, unpaidFee: inp.unpaidFee, refundAmount: inp.refundAmount,
      penaltyMode: inp.penaltyMode, penaltyModeLabel: penaltyModeLabel(inp.penaltyMode),
      penaltyModeDesc: PENALTY_MODE_MAP[inp.penaltyMode].desc,
      penaltyRatePct: inp.penaltyRatePct, capPct: inp.capPct, capAmount: capAmount, hasCap: hasCap,
      penaltyRaw: penaltyRaw, penalty: penalty, penaltyCapped: penaltyCapped,
      quoteEntered: quoteEntered, quotedPenalty: quoted, excess: excess, excessRate: excessRate,
      exitCost: exitCost,
      totalContract: totalContract, paidToDate: paidToDate, remainContract: remainContract,
      discountAnnualPct: inp.discountAnnualPct, monthlyDiscountRate: d,
      keepCost: keepCost, buyoutPrice: inp.buyoutPrice, buyoutMonthly: inp.buyoutMonthly,
      buyoutResidual: inp.buyoutResidual, residualPV: residualPV, netDeviceCost: netDeviceCost,
      buyUpkeepPV: buyUpkeepPV, buyCost: buyCost,
      newMonthly: inp.newMonthly, newSignupFee: inp.newSignupFee, newRentalPV: newRentalPV, renewCost: renewCost,
      bePenaltyBuy: bePenaltyBuy, bePenaltyRenew: bePenaltyRenew, bePenalty: bePenalty,
      beRemainBuy: beRemainBuy, beRemainRenew: beRemainRenew, beRemainMonths: beRemainMonths
    };

    var rawOpts = [
      { id: 'keep', totalCost: keepCost, bePenalty: null },
      { id: 'buy', totalCost: buyCost, bePenalty: bePenaltyBuy },
      { id: 'renew', totalCost: renewCost, bePenalty: bePenaltyRenew }
    ];
    var bestId = 'keep', bestCost = keepCost;
    rawOpts.forEach(function (o) {
      if (o.totalCost < bestCost - 1e-6) { bestCost = o.totalCost; bestId = o.id; }
    });
    var sortedCosts = rawOpts.map(function (o) { return o.totalCost; }).slice().sort(function (a, b) { return a - b; });

    var options = rawOpts.map(function (o) {
      var def = OPTION_MAP[o.id];
      var segs = buildSegments(o.id, base);
      var total = sumSegs(segs);
      return {
        id: o.id, label: def.label, short: def.short, desc: def.desc,
        totalCost: total,
        diffVsKeep: total - keepCost,
        savingsVsKeep: keepCost - total,
        monthlyEquivalent: R > 0 ? total / R : total,
        bePenalty: o.bePenalty,
        isBest: o.id === bestId,
        rank: sortedCosts.indexOf(o.totalCost) + 1,
        segments: segs
      };
    });
    var active = options[0];
    for (var oi = 0; oi < options.length; oi++) if (options[oi].id === inp.activeOption) active = options[oi];
    var bestOpt = options[0];
    for (var bi = 0; bi < options.length; bi++) if (options[bi].isBest) bestOpt = options[bi];

    var exitOnly = options.filter(function (o) { return o.id !== 'keep'; });
    var bestExit = exitOnly[0];
    for (var ei = 1; ei < exitOnly.length; ei++) if (exitOnly[ei].totalCost < bestExit.totalCost) bestExit = exitOnly[ei];

    var savings = keepCost - bestCost;
    var savingsRate = keepCost > 0 ? savings / keepCost : 0;

    var metrics = {
      contractName: inp.contractName,
      product: inp.product, productLabel: productLabel(inp.product),
      termMonths: term, usedMonths: used, remainingMonths: R,
      monthlyFee: monthly, regularFee: regular, discountMonthly: discountMonthly,
      signupFee: inp.signupFee, removeFee: inp.removeFee, unpaidFee: inp.unpaidFee, refundAmount: inp.refundAmount,
      penaltyMode: inp.penaltyMode, penaltyModeLabel: penaltyModeLabel(inp.penaltyMode),
      penaltyModeShort: penaltyModeShort(inp.penaltyMode),
      penaltyModeDesc: PENALTY_MODE_MAP[inp.penaltyMode].desc,
      penaltyRatePct: inp.penaltyRatePct, capPct: inp.capPct, capAmount: capAmount, hasCap: hasCap,
      penaltyRaw: penaltyRaw, penalty: penalty, penaltyCapped: penaltyCapped,
      quoteEntered: quoteEntered, quotedPenalty: quoted, excess: excess, excessRate: excessRate,
      exitCost: exitCost,
      totalContract: totalContract, paidToDate: paidToDate, remainContract: remainContract,
      discountAnnualPct: inp.discountAnnualPct, monthlyDiscountRate: d,
      keepCost: keepCost,
      buyoutPrice: inp.buyoutPrice, buyoutMonthly: inp.buyoutMonthly, buyoutResidual: inp.buyoutResidual,
      residualPV: residualPV, netDeviceCost: netDeviceCost, buyUpkeepPV: buyUpkeepPV, buyCost: buyCost,
      newMonthly: inp.newMonthly, newSignupFee: inp.newSignupFee, newRentalPV: newRentalPV, renewCost: renewCost,
      bePenaltyBuy: bePenaltyBuy, bePenaltyRenew: bePenaltyRenew, bePenalty: bePenalty,
      beRemainBuy: beRemainBuy, beRemainRenew: beRemainRenew, beRemainMonths: beRemainMonths,
      bestOption: bestId, bestOptionLabel: optionLabel(bestId), bestOptionShort: OPTION_MAP[bestId].short, bestCost: bestCost,
      bestExitOption: bestExit.id, bestExitLabel: bestExit.label, bestExitShort: bestExit.short, bestExitCost: bestExit.totalCost,
      savings: Math.max(0, savings), savingsRaw: savings, savingsRate: Math.max(0, savingsRate),
      activeOption: active.id, activeOptionLabel: active.label, activeOptionShort: active.short,
      activeTotalCost: active.totalCost, activeDiffVsKeep: active.diffVsKeep,
      activeSavings: active.savingsVsKeep, activeMonthlyEquivalent: active.monthlyEquivalent,
      activeBePenalty: active.id === 'keep' ? bePenalty : active.bePenalty,
      activeSegments: active.segments,
      penaltyBurdenTotal: totalContract > 0 ? quoted / totalContract : 0,
      penaltyBurdenRemain: remainContract > 0 ? quoted / remainContract : null,
      exitCostOthers: inp.removeFee + inp.unpaidFee - inp.refundAmount
    };

    var flags = {
      hasTerm: term > 0,
      hasMonthly: monthly > 0,
      hasExitTerms: inp.buyoutPrice > 0 || inp.buyoutMonthly > 0 || inp.newMonthly > 0 || inp.newSignupFee > 0,
      expired: term > 0 && R <= 0,
      quoteEntered: quoteEntered,
      quoteMatches: quoteEntered && Math.abs(excess) <= TOL_ABS,
      over: quoteEntered && quoted > penalty + TOL_ABS,
      overBad: overBad,
      overWarn: overWarn,
      overCap: overCap,
      overRemain: overRemain,
      penaltyCapped: penaltyCapped,
      hasDiscount: discountMonthly > 0,
      keepBest: bestId === 'keep',
      similar: bestId !== 'keep' && savingsRate + EPS < SIMILAR_RATE,
      savingsClear: bestId !== 'keep' && savingsRate + EPS >= SIMILAR_RATE,
      buyFavorable: buyCost <= keepCost + TOL_ABS,
      renewFavorable: renewCost <= keepCost + TOL_ABS,
      zeroBuyout: inp.buyoutPrice <= 0,
      zeroNewMonthly: inp.newMonthly <= 0
    };

    var res = {
      version: VERSION, input: inp, warnings: warnings,
      options: options, active: active,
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
    if (!f.hasTerm) {
      return { level: 'none', label: '입력 대기', title: '약정 기간을 입력하세요', sub: '약정 기간(개월)이 0이면 남은 개월과 남은 약정액을 계산할 수 없습니다', reasons: reasons };
    }
    if (!f.hasMonthly) {
      return { level: 'none', label: '입력 대기', title: '월 렌탈료를 입력하세요', sub: '약정 월 렌탈료(원)가 0원이면 남은 약정액·유지 비용·위약금을 계산할 수 없습니다', reasons: reasons };
    }
    if (!f.hasExitTerms) {
      return { level: 'none', label: '입력 대기', title: '자가구매·신규렌탈 비용을 입력하세요', sub: '자가구매 기기값·월 유지비 또는 신규 렌탈료가 0원이면 해지와 유지 중 어디가 싼지 비교할 수 없습니다', reasons: reasons };
    }

    var overTxt = m.excessRate == null ? '' : ' (+' + pct(m.excessRate, 1) + ')';
    var capTxt = f.penaltyCapped ? ' · 상한 ' + fmt(m.capAmount) + '원 적용' : '';

    /* 위약금 대조 사유 */
    if (!f.quoteEntered) {
      reasons.push({ key: 'quote-assumed', level: 'ok', text: '청구 위약금 미입력 — 계약서 산식 기준 ' + fmt(m.penalty) + '원으로 계산' });
    } else if (m.excess <= TOL_ABS) {
      reasons.push({ key: 'quote-match', level: 'ok', text: '청구 위약금 ' + fmt(m.quotedPenalty) + '원 — 기준 ' + fmt(m.penalty) + '원과 일치' });
    } else if (f.overBad) {
      reasons.push({ key: 'overcharge', level: 'bad', text: '청구 위약금 ' + fmt(m.quotedPenalty) + '원 — 기준 ' + fmt(m.penalty) + '원보다 ' + signed(m.excess) + '원' + overTxt + ' 높음' });
    } else if (f.overWarn) {
      reasons.push({ key: 'overcharge-warn', level: 'warn', text: '청구 위약금 ' + fmt(m.quotedPenalty) + '원 — 기준보다 ' + signed(m.excess) + '원' + overTxt + ' 높음' });
    }
    if (f.overCap) reasons.push({ key: 'cap-exceed', level: 'bad', text: '위약금 상한 ' + fmt(m.capAmount) + '원(총 약정금액의 ' + fmtDec(m.capPct, 0) + '%) 초과 — ' + fmt(m.quotedPenalty - m.capAmount) + '원 초과' });
    if (f.overRemain) reasons.push({ key: 'remain-exceed', level: 'bad', text: '남은 약정액 ' + fmt(m.remainContract) + '원보다 청구 위약금 ' + fmt(m.quotedPenalty) + '원이 큼' });
    if (f.penaltyCapped) reasons.push({ key: 'cap-applied', level: 'ok', text: '위약금 상한 적용 — 기준 ' + fmt(m.penaltyRaw) + '원 → 상한 ' + fmt(m.penalty) + '원' });
    if (m.penaltyMode === 'discountReturn' && !f.hasDiscount) reasons.push({ key: 'no-discount', level: 'warn', text: '정상가 = 월 렌탈료 — 월 할인액 0원으로 할인반환금 0원' });
    if (f.expired) reasons.push({ key: 'expired', level: 'ok', text: '약정 만료 — 잔여 0개월, 위약금 없는 상태' });

    /* 경제성 사유 */
    if (!f.keepBest) {
      if (f.similar) {
        reasons.push({ key: 'similar', level: 'warn', text: m.bestOptionShort + ' ' + fmt(m.bestCost) + '원 — 유지 ' + fmt(m.keepCost) + '원과 차이 ' + fmt(m.savings) + '원 (' + pct(m.savingsRate, 1) + ')로 비슷함' });
      } else {
        reasons.push({ key: 'savings', level: 'ok', text: m.bestOptionShort + ' ' + fmt(m.bestCost) + '원 — 유지 ' + fmt(m.keepCost) + '원 대비 ' + fmt(m.savings) + '원 (' + pct(m.savingsRate, 1) + ') 절감' });
      }
      if (m.beRemainMonths != null) {
        if (m.remainingMonths >= m.beRemainMonths) reasons.push({ key: 'be-months', level: 'ok', text: '잔여 ' + m.remainingMonths + '개월 ≥ 손익분기 ' + m.beRemainMonths + '개월 — 해지 유리' });
        else reasons.push({ key: 'be-months-short', level: 'warn', text: '잔여 ' + m.remainingMonths + '개월 < 손익분기 ' + m.beRemainMonths + '개월 — 해지 신중' });
      }
    } else {
      var gap = m.bestExitCost - m.keepCost;
      reasons.push({ key: 'keep-best', level: 'ok', text: '유지 ' + fmt(m.keepCost) + '원이 최저 비용 — 최저 해지안 ' + m.bestExitShort + ' ' + fmt(m.bestExitCost) + '원보다 ' + fmt(gap) + '원 저렴' });
    }

    var level, label, title, sub;
    if (f.overBad) {
      level = 'bad'; label = '과다청구 의심';
      title = '청구 위약금 ' + fmt(m.quotedPenalty) + '원 · 기준 대비 ' + signed(m.excess) + '원' + overTxt;
      sub = '계약서 산식 기준 위약금 ' + fmt(m.penalty) + '원 (' + m.penaltyModeShort + capTxt + ') — 청구 내역을 다시 확인하세요 · 최저 비용 ' + m.bestOptionShort + ' ' + fmt(m.bestCost) + '원';
    } else if (f.overWarn) {
      level = 'warn'; label = '주의';
      title = '청구 위약금 ' + fmt(m.quotedPenalty) + '원 · 기준보다 ' + signed(m.excess) + '원' + overTxt + ' 높음';
      sub = '계약서 산식 기준 위약금 ' + fmt(m.penalty) + '원 (' + m.penaltyModeShort + capTxt + ') — 내역을 확인하세요 · 최저 비용 ' + m.bestOptionShort + ' ' + fmt(m.bestCost) + '원';
    } else if (f.similar) {
      level = 'warn'; label = '주의';
      title = m.bestOptionShort + ' 유리하나 차이 ' + fmt(m.savings) + '원 (' + pct(m.savingsRate, 1) + ') — 비슷함';
      sub = '유지 ' + fmt(m.keepCost) + '원 vs ' + m.bestOptionShort + ' ' + fmt(m.bestCost) + '원 · 위약금 ' + fmt(m.quotedPenalty) + '원 · 차이가 유지 비용의 5% 미만이라 위약금·철거비를 다시 확인하세요';
    } else if (f.keepBest) {
      level = 'ok'; label = '적정';
      title = '유지가 최저 비용 · ' + fmt(m.keepCost) + '원';
      sub = '최저 해지안 ' + m.bestExitShort + ' ' + fmt(m.bestExitCost) + '원보다 ' + fmt(m.bestExitCost - m.keepCost) + '원 저렴 · 청구 위약금 ' + fmt(m.quotedPenalty) + '원' + (f.quoteEntered ? '' : ' (기준값)') + ' · 잔여 ' + m.remainingMonths + '개월';
    } else {
      level = 'ok'; label = '적정';
      title = m.bestOptionShort + ' 유리 · ' + fmt(m.savings) + '원 절감 (' + pct(m.savingsRate, 1) + ')';
      sub = '유지 ' + fmt(m.keepCost) + '원 vs ' + m.bestOptionShort + ' ' + fmt(m.bestCost) + '원 · 청구 위약금 ' + fmt(m.quotedPenalty) + '원' + (f.quoteEntered ? '' : ' (기준값)') + ' · 잔여 ' + m.remainingMonths + '개월';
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

    if (!f.hasTerm) {
      list.push({ level: 'info', text: '약정 기간(개월)을 입력하면 남은 개월·남은 약정액을 계산합니다', detail: '약정 기간은 보통 36·48·60개월입니다', amountText: '' });
      return list;
    }
    if (!f.hasMonthly) {
      list.push({ level: 'info', text: '월 렌탈료(약정가)를 입력하면 위약금·해지 총비용·옵션 비교를 계산합니다', detail: '청구서·계약서의 월 렌탈료를 원 단위로 넣으세요', amountText: '' });
      return list;
    }
    if (!f.hasExitTerms) {
      list.push({ level: 'info', text: '자가구매 기기값·월 유지비 또는 신규 렌탈료를 입력하면 옵션 3종 비교와 손익분기를 계산합니다', detail: '자가구매 기기값(원) 또는 신규 렌탈 월료(원)가 0원이면 해지안 비용이 0원으로 잠힙니다', amountText: '' });
      return list;
    }

    /* 위약금 대조 */
    if (f.overBad) {
      list.push({
        level: 'bad',
        text: '청구 위약금 ' + fmt(m.quotedPenalty) + '원이 계약서 산식 기준 ' + fmt(m.penalty) + '원보다 ' + fmt(m.excess) + '원' + (m.excessRate == null ? '' : ' (' + pct(m.excessRate, 1) + ')') + ' 높습니다 — 청구 명세서와 계약서 위약금 조항을 대조하세요',
        detail: m.penaltyModeLabel + ' · 상한 ' + (m.hasCap ? fmt(m.capAmount) + '원' : '없음'),
        amountText: signed(m.excess) + '원'
      });
    } else if (f.overWarn) {
      list.push({
        level: 'warn',
        text: '청구 위약금 ' + fmt(m.quotedPenalty) + '원이 기준 ' + fmt(m.penalty) + '원보다 ' + fmt(m.excess) + '원' + (m.excessRate == null ? '' : ' (' + pct(m.excessRate, 1) + ')') + ' 높습니다 — 10% 이내라 산식 차이·올림 여부를 확인하세요',
        detail: m.penaltyModeLabel + ' · 상한 ' + (m.hasCap ? fmt(m.capAmount) + '원' : '없음'),
        amountText: signed(m.excess) + '원'
      });
    } else if (f.quoteEntered) {
      list.push({
        level: 'ok',
        text: '청구 위약금 ' + fmt(m.quotedPenalty) + '원이 계약서 산식 기준 ' + fmt(m.penalty) + '원과 일치합니다',
        detail: m.penaltyModeLabel + ' · 상한 ' + (m.hasCap ? fmt(m.capAmount) + '원' : '없음'),
        amountText: '일치'
      });
    } else {
      list.push({
        level: 'info',
        text: '회사 고지 위약금이 비어 있어 계약서 산식 기준 ' + fmt(m.penalty) + '원으로 계산했습니다 — 청구 금액을 넣으면 대조합니다',
        detail: m.penaltyModeLabel + ' · 상한 ' + (m.hasCap ? fmt(m.capAmount) + '원' : '없음'),
        amountText: fmt(m.penalty) + '원'
      });
    }
    if (f.overCap) {
      list.push({
        level: 'bad',
        text: '위약금 상한(총 약정금액의 ' + fmtDec(m.capPct, 0) + '% = ' + fmt(m.capAmount) + '원)을 ' + fmt(m.quotedPenalty - m.capAmount) + '원 초과했습니다',
        detail: '총 약정금액 ' + fmt(m.totalContract) + '원 × ' + fmtDec(m.capPct, 0) + '% = ' + fmt(m.capAmount) + '원',
        amountText: fmt(m.quotedPenalty - m.capAmount) + '원'
      });
    }
    if (f.overRemain) {
      list.push({
        level: 'bad',
        text: '청구 위약금 ' + fmt(m.quotedPenalty) + '원이 남은 약정액 ' + fmt(m.remainContract) + '원보다 큽니다 — 해지를 포기하고 유지·승계가 낫습니다',
        detail: '월 렌탈료 ' + fmt(m.monthlyFee) + '원 × 잔여 ' + m.remainingMonths + '개월 = ' + fmt(m.remainContract) + '원',
        amountText: signed(m.quotedPenalty - m.remainContract) + '원'
      });
    }
    if (f.penaltyCapped) {
      list.push({
        level: 'info',
        text: '기준 위약금 ' + fmt(m.penaltyRaw) + '원이 상한 ' + fmt(m.capAmount) + '원에서 잘렸습니다 (총 약정금액의 ' + fmtDec(m.capPct, 0) + '%)',
        detail: '청구 위약금도 상한 이내인지 함께 확인하세요',
        amountText: '상한 적용'
      });
    }
    /* 기준 위약금 산식 */
    if (m.penaltyMode === 'discountReturn') {
      if (f.hasDiscount) {
        list.push({
          level: 'info',
          text: '월 할인액 ' + fmt(m.discountMonthly) + '원 × 사용 ' + m.usedMonths + '개월 × 반환율 ' + fmtDec(m.penaltyRatePct, 0) + '% = ' + fmt(m.penaltyRaw) + '원',
          detail: '정상가 ' + fmt(m.regularFee) + '원 − 약정가 ' + fmt(m.monthlyFee) + '원 = 월 할인액 ' + fmt(m.discountMonthly) + '원',
          amountText: fmt(m.penaltyRaw) + '원'
        });
      } else {
        list.push({
          level: 'warn',
          text: '정상가가 월 렌탈료와 같아 월 할인액이 0원입니다 — 할인반환금이 0원으로 계산됩니다. 정상가를 입력하세요',
          detail: '정상가(할인 전 월 렌탈료)를 넣어야 할인반환금이 계산됩니다',
          amountText: '0원'
        });
      }
    } else if (m.penaltyMode === 'remainingPct') {
      list.push({
        level: 'info',
        text: '남은 약정액 ' + fmt(m.remainContract) + '원 × 위약금률 ' + fmtDec(m.penaltyRatePct, 0) + '% = ' + fmt(m.penaltyRaw) + '원',
        detail: '월 렌탈료 ' + fmt(m.monthlyFee) + '원 × 잔여 ' + m.remainingMonths + '개월 = ' + fmt(m.remainContract) + '원',
        amountText: fmt(m.penaltyRaw) + '원'
      });
    } else if (m.penaltyMode === 'fixed') {
      list.push({
        level: 'info',
        text: '계약서 정액 위약금 ' + fmt(m.penaltyRaw) + '원',
        detail: '계약서에 적힌 고정 위약금 — 상한 ' + (m.hasCap ? fmt(m.capAmount) + '원' : '없음'),
        amountText: fmt(m.penaltyRaw) + '원'
      });
    } else {
      list.push({
        level: 'info',
        text: '위약금 없음(면제)으로 설정 — 기준 위약금 0원',
        detail: '면제 계약이면 철거·수거비만 해지 비용입니다',
        amountText: '0원'
      });
    }

    if (m.totalContract > 0) {
      list.push({
        level: 'info',
        text: '청구 위약금은 총 약정금액 ' + fmt(m.totalContract) + '원의 ' + pct(m.penaltyBurdenTotal) + ' · 남은 약정액 ' + fmt(m.remainContract) + '원의 ' + (m.penaltyBurdenRemain == null ? '—' : pct(m.penaltyBurdenRemain)),
        detail: '부담률이 높을수록 계약서 위약금 조항을 다시 확인하세요',
        amountText: pct(m.penaltyBurdenTotal)
      });
    }
    list.push({
      level: 'info',
      text: '해지 총비용 ' + fmt(m.exitCost) + '원 = 위약금 ' + fmt(m.quotedPenalty) + ' + 철거·수거 ' + fmt(m.removeFee) + ' + 미납 ' + fmt(m.unpaidFee) + (m.refundAmount > 0 ? ' − 환급 ' + fmt(m.refundAmount) : ''),
      detail: '초기 등록비·설치비 ' + fmt(m.signupFee) + '원과 누적 납부액 ' + fmt(m.paidToDate) + '원은 이미 낸 돈이라 비교에서 뺐습니다',
      amountText: fmt(m.exitCost) + '원'
    });

    /* 경제성 */
    if (!f.keepBest) {
      if (f.similar) {
        list.push({
          level: 'warn',
          text: '최저 비용은 ' + m.bestOptionShort + ' ' + fmt(m.bestCost) + '원 — 유지 ' + fmt(m.keepCost) + '원보다 ' + fmt(m.savings) + '원 (' + pct(m.savingsRate, 1) + ') 싼데 차이가 5% 미만입니다 — 위약금·철거비를 다시 확인하세요',
          detail: '차이가 작으면 해지 절차·기사 방문 비용으로 뒤집힐 수 있습니다',
          amountText: fmt(m.savings) + '원'
        });
      } else {
        list.push({
          level: 'ok',
          text: '최저 비용은 ' + m.bestOptionShort + ' ' + fmt(m.bestCost) + '원 — 유지 ' + fmt(m.keepCost) + '원보다 ' + fmt(m.savings) + '원 (' + pct(m.savingsRate, 1) + ') 저렴합니다 (월 환산 ' + fmt(m.bestCost / Math.max(1, m.remainingMonths)) + '원)',
          detail: '유지 ' + fmt(m.keepCost) + '원 vs ' + m.bestOptionShort + ' ' + fmt(m.bestCost) + '원 (잔여 ' + m.remainingMonths + '개월)',
          amountText: '-' + fmt(m.savings) + '원'
        });
      }
      if (m.beRemainMonths != null) {
        if (m.remainingMonths >= m.beRemainMonths) {
          list.push({
            level: 'ok',
            text: '손익분기 잔여 개월 ' + m.beRemainMonths + '개월 — 잔여 ' + m.remainingMonths + '개월이면 해지가 유리합니다',
            detail: '잔여가 ' + (m.beRemainMonths - 1) + '개월 이하로 줄면 유지가 유리해집니다',
            amountText: m.beRemainMonths + '개월'
          });
        } else {
          list.push({
            level: 'warn',
            text: '손익분기 잔여 개월 ' + m.beRemainMonths + '개월 — 잔여 ' + m.remainingMonths + '개월은 아직 짧아 해지가 불리합니다',
            detail: '남은 약정이 ' + m.beRemainMonths + '개월 이상일 때 해지가 유리합니다',
            amountText: m.beRemainMonths + '개월'
          });
        }
      }
    } else {
      list.push({
        level: 'ok',
        text: '유지가 최저 비용 ' + fmt(m.keepCost) + '원 — 최저 해지안 ' + m.bestExitShort + ' ' + fmt(m.bestExitCost) + '원보다 ' + fmt(m.bestExitCost - m.keepCost) + '원 저렴합니다',
        detail: '남은 약정 ' + m.remainingMonths + '개월이 짧거나 위약금·철거비가 남은 렌탈료보다 큽니다',
        amountText: fmt(m.keepCost) + '원'
      });
    }

    /* 손익분기 위약금 */
    if (m.bePenaltyBuy >= 0) {
      list.push({
        level: 'info',
        text: '손익분기 위약금(자가구매) ' + fmt(m.bePenaltyBuy) + '원 — 청구 위약금이 이 금액 이하이면 해지+자가구매가 유리합니다',
        detail: m.quotedPenalty <= m.bePenaltyBuy ? '현재 청구 위약금 ' + fmt(m.quotedPenalty) + '원은 여유 ' + fmt(m.bePenaltyBuy - m.quotedPenalty) + '원 이내' : '현재 청구 위약금이 손익분기를 ' + fmt(m.quotedPenalty - m.bePenaltyBuy) + '원 넘음',
        amountText: fmt(m.bePenaltyBuy) + '원'
      });
    } else {
      list.push({
        level: 'info',
        text: '손익분기 위약금(자가구매) ' + fmt(m.bePenaltyBuy) + '원 — 위약금이 0원이어도 자가구매가 유지보다 ' + fmt(-m.bePenaltyBuy) + '원 비쌉니다',
        detail: '자가구매 기기값·유지비가 남은 렌탈료보다 큽니다',
        amountText: fmt(m.bePenaltyBuy) + '원'
      });
    }
    if (m.bePenaltyRenew >= 0) {
      list.push({
        level: 'info',
        text: '손익분기 위약금(신규렌탈) ' + fmt(m.bePenaltyRenew) + '원 — 이 금액 이하이면 해지+신규렌탈이 유리합니다',
        detail: '신규 월 렌탈료 ' + fmt(m.newMonthly) + '원 × ' + m.remainingMonths + '개월 + 등록비 ' + fmt(m.newSignupFee) + '원',
        amountText: fmt(m.bePenaltyRenew) + '원'
      });
    } else {
      list.push({
        level: 'info',
        text: '손익분기 위약금(신규렌탈) ' + fmt(m.bePenaltyRenew) + '원 — 신규 렌탈료가 지금 렌탈료보다 비싸 위약금이 0원이어도 신규렌탈은 불리합니다',
        detail: '신규 월 렌탈료 ' + fmt(m.newMonthly) + '원 vs 현재 ' + fmt(m.monthlyFee) + '원',
        amountText: fmt(m.bePenaltyRenew) + '원'
      });
    }

    list.push({
      level: 'info',
      text: '옵션 3종 총비용 — 유지 ' + fmt(m.keepCost) + '원 · 해지+자가구매 ' + fmt(m.buyCost) + '원 · 해지+신규렌탈 ' + fmt(m.renewCost) + '원',
      detail: '남은 ' + m.remainingMonths + '개월 기준' + (m.monthlyDiscountRate > 0 ? ' · 연 할인율 ' + fmtDec(m.discountAnnualPct, 1) + '% 현재가치' : ' · 할인율 0%(단순 합계)'),
      amountText: '최저 ' + m.bestOptionShort
    });

    if (f.expired) {
      list.push({
        level: 'info',
        text: '약정이 만료됐습니다(잔여 0개월) — 위약금 없이 반납·인수·재계약 조건만 확인하면 됩니다',
        detail: '만기 후에는 위약금이 없고 남은 렌탈료도 0원입니다',
        amountText: '만료'
      });
    }
    if (m.discountAnnualPct > 0) {
      list.push({
        level: 'info',
        text: '연 할인율 ' + fmtDec(m.discountAnnualPct, 1) + '% 적용 — 월 할인율 ' + fmtDec(m.monthlyDiscountRate * 100, 2) + '%로 남은 개월의 납부액을 현재가치로 환산했습니다',
        detail: '할인율을 0%로 두면 단순 합계로 비교합니다',
        amountText: fmtDec(m.monthlyDiscountRate * 100, 2) + '%'
      });
    }
    return list;
  }

  /* ── 요약 텍스트 ── */
  function summaryText(res) {
    var m = res.metrics, v = res.verdict, inp = res.input;
    var name = m.contractName || (m.productLabel + ' 렌탈');
    var lines = [];
    lines.push('[렌탈 중도해지 위약금·손익분기 요약 — RentalExit Guard]');
    lines.push('계약: ' + name + ' (' + m.productLabel + ') · 약정 ' + m.termMonths + '개월 중 ' + m.usedMonths + '개월 사용 · 잔여 ' + m.remainingMonths + '개월');
    lines.push('월 렌탈료 ' + fmt(m.monthlyFee) + '원 (정상가 ' + fmt(m.regularFee) + '원 · 월 할인 ' + fmt(m.discountMonthly) + '원) · 총 약정금액 ' + fmt(m.totalContract) + '원 · 남은 약정액 ' + fmt(m.remainContract) + '원 · 누적 납부 ' + fmt(m.paidToDate) + '원');
    lines.push('기준 위약금 ' + fmt(m.penalty) + '원 (' + m.penaltyModeShort + (m.penaltyCapped ? ' · 상한 ' + fmt(m.capAmount) + '원 적용' : '') + ') · 청구 위약금 ' + fmt(m.quotedPenalty) + '원' + (m.quoteEntered ? (m.excess === 0 ? ' (기준 일치)' : ' (기준 대비 ' + signed(m.excess) + '원)') : ' (기준값 사용)'));
    lines.push('해지 총비용 ' + fmt(m.exitCost) + '원 = 위약금 ' + fmt(m.quotedPenalty) + ' + 철거·수거 ' + fmt(m.removeFee) + ' + 미납 ' + fmt(m.unpaidFee) + (m.refundAmount > 0 ? ' − 환급 ' + fmt(m.refundAmount) : ''));
    lines.push('');
    lines.push('[옵션별 총비용 — 남은 ' + m.remainingMonths + '개월]');
    res.options.forEach(function (o) {
      lines.push('- ' + o.label + ': ' + fmt(o.totalCost) + '원' + (o.id === 'keep' ? '' : ' (유지 대비 ' + signed(o.diffVsKeep) + '원)') + ' · 월 환산 ' + fmt(o.monthlyEquivalent) + '원' + (o.isBest ? ' ★최저' : '') + (o.bePenalty != null ? ' · 손익분기 위약금 ' + fmt(o.bePenalty) + '원' : ''));
    });
    lines.push('손익분기 — 위약금 ' + (m.bePenaltyBuy >= 0 ? fmt(m.bePenaltyBuy) + '원 이하이면 해지+자가구매 유리' : '0원이어도 해지+자가구매 불리') + ' · 신규렌탈 ' + (m.bePenaltyRenew >= 0 ? fmt(m.bePenaltyRenew) + '원 이하이면 유리' : '0원이어도 불리') + ' · 잔여 ' + (m.beRemainMonths == null ? '해당 없음' : m.beRemainMonths + '개월 이상이면 해지 유리'));
    lines.push('');
    lines.push('[판정] ' + v.label + ' — ' + v.title);
    lines.push(v.sub);
    if (v.reasons.length) lines.push('사유: ' + v.reasons.map(function (r) { return r.text; }).join(' / '));
    lines.push('');
    lines.push('※ 참고용 시뮬레이션 — 위약금 산식·상한·철거비는 계약서와 회사 안내에 따라 다릅니다');
    return lines.join('\n');
  }

  /* ── CSV ── */
  function csvText(res) {
    var m = res.metrics, v = res.verdict;
    var lines = [];
    lines.push(['구분', '항목', '금액(원)', '비율/기간', '메모'].map(csvCell).join(','));
    lines.push(['계약', m.contractName || (m.productLabel + ' 렌탈'), '', '약정 ' + m.termMonths + '개월 · 사용 ' + m.usedMonths + '개월 · 잔여 ' + m.remainingMonths + '개월', '품목 ' + m.productLabel].map(csvCell).join(','));
    lines.push(['계약', '월 렌탈료(약정가)', round(m.monthlyFee), '', '정상가 ' + fmt(m.regularFee) + '원 · 월 할인 ' + fmt(m.discountMonthly) + '원'].map(csvCell).join(','));
    lines.push(['계약', '총 약정금액', round(m.totalContract), '월 렌탈료 × ' + m.termMonths + '개월', ''].map(csvCell).join(','));
    lines.push(['계약', '남은 약정액', round(m.remainContract), '월 렌탈료 × ' + m.remainingMonths + '개월', ''].map(csvCell).join(','));
    lines.push(['계약', '누적 납부액', round(m.paidToDate), '월 렌탈료 × ' + m.usedMonths + '개월', '초기 등록비 ' + fmt(m.signupFee) + '원 별도'].map(csvCell).join(','));
    lines.push(['위약금', '기준 위약금(산식)', round(m.penaltyRaw), m.penaltyModeLabel, '반환율/위약금률 ' + fmtDec(m.penaltyRatePct, 0) + '%'].map(csvCell).join(','));
    lines.push(['위약금', '위약금 상한', round(m.capAmount), m.hasCap ? '총 약정금액의 ' + fmtDec(m.capPct, 0) + '%' : '상한 없음', ''].map(csvCell).join(','));
    lines.push(['위약금', '기준 위약금(상한 적용)', round(m.penalty), m.penaltyCapped ? '상한 적용' : '상한 이내', ''].map(csvCell).join(','));
    lines.push(['위약금', '청구 위약금', round(m.quotedPenalty), m.quoteEntered ? '기준 대비 ' + signed(m.excess) + '원' : '미입력 — 기준값 사용', ''].map(csvCell).join(','));
    lines.push(['위약금', '철거·수거비', round(m.removeFee), '', ''].map(csvCell).join(','));
    lines.push(['위약금', '미납 요금', round(m.unpaidFee), '', ''].map(csvCell).join(','));
    lines.push(['위약금', '환급액', round(m.refundAmount), '', '등록비·보증금 환급'].map(csvCell).join(','));
    lines.push(['위약금', '해지 총비용', round(m.exitCost), '위약금 + 철거·미납 − 환급', ''].map(csvCell).join(','));
    res.options.forEach(function (o) {
      lines.push(['옵션', o.label + (o.isBest ? ' ★최저' : ''), round(o.totalCost), '유지 대비 ' + signed(o.diffVsKeep) + '원', '월 환산 ' + fmt(o.monthlyEquivalent) + '원' + (o.bePenalty != null ? ' · 손익분기 위약금 ' + fmt(o.bePenalty) + '원' : '')].map(csvCell).join(','));
    });
    lines.push(['손익분기', '자가구매', round(m.bePenaltyBuy), '위약금 이하이면 유리', '잔여 ' + (m.beRemainBuy == null ? '해당 없음' : m.beRemainBuy + '개월 이상')].map(csvCell).join(','));
    lines.push(['손익분기', '신규렌탈', round(m.bePenaltyRenew), '위약금 이하이면 유리', '잔여 ' + (m.beRemainRenew == null ? '해당 없음' : m.beRemainRenew + '개월 이상')].map(csvCell).join(','));
    lines.push(['판정', '종합', '', v.label, v.title + ' · ' + v.sub].map(csvCell).join(','));
    lines.push(['안내', '참고용', '', '', '위약금 산식·상한·철거비는 계약서와 회사 안내에 따라 달라지는 참고용 시뮬레이션'].map(csvCell).join(','));
    return lines.join('\n');
  }

  return {
    VERSION: VERSION,
    WARN_OVER_RATE: WARN_OVER_RATE, TOL_ABS: TOL_ABS, SIMILAR_RATE: SIMILAR_RATE,
    MAX_SLOTS: MAX_SLOTS, MAX_TERM_MONTHS: MAX_TERM_MONTHS, MAX_RATE_PCT: MAX_RATE_PCT,
    MAX_DISCOUNT_PCT: MAX_DISCOUNT_PCT, DEFAULT_CAP_PCT: DEFAULT_CAP_PCT, DEFAULT_RATE_PCT: DEFAULT_RATE_PCT,
    PRODUCTS: PRODUCTS, PRODUCT_MAP: PRODUCT_MAP, productLabel: productLabel,
    PENALTY_MODES: PENALTY_MODES, PENALTY_MODE_MAP: PENALTY_MODE_MAP, penaltyModeLabel: penaltyModeLabel, penaltyModeShort: penaltyModeShort,
    OPTIONS: OPTIONS, OPTION_MAP: OPTION_MAP, optionLabel: optionLabel,
    PRESETS: PRESETS, presetById: presetById, presetInput: presetInput,
    normalize: normalize, compute: compute, buildVerdict: buildVerdict, buildFindings: buildFindings,
    summaryText: summaryText, csvText: csvText,
    num: num, max0: max0, clamp: clamp, round: round, round1: round1, round2: round2,
    fmt: fmt, fmtDec: fmtDec, signed: signed, pct: pct, todayISO: todayISO, csvCell: csvCell, pvAnnuity: pvAnnuity
  };
});
