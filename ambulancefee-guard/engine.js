/* AmbulanceFee Guard — 사설 구급차·응급이송 법정 이송처치료(기본·거리추가·할증·대기) 검증 엔진
   브라우저와 QuickJS 양쪽에서 동작하는 순수 로직 (서버 전송 없음)

   기준 (2026-12-31 웹 확인)
   · 「응급의료에 관한 법률 시행규칙」 별표 3 이송처치료의 기준 <개정 2026. 7. 13.>
     - 2026. 8. 14. 이송 시작분부터 적용 (2014년 이후 12년 만의 개정)
     - 구분 (1km당 추가요금은 이송거리 10km 초과분에 대해 부과)
       · 일반 구급차 — 의료기관·응급환자이송업자 등(법 제44조① 1~4호): 기본 40,000원 / 1,500원/km
                        비영리법인(법 제44조① 5호): 기본 26,600원 / 1,000원/km
       · 특수 구급차 — 의료기관·응급환자이송업자 등: 기본 95,500원 / 2,300원/km
                        비영리법인: 기본 63,600원 / 1,500원/km
     - 할증요금: 평일 18:00~다음 날 09:00, 토요일·일요일·공휴일 전일 → 기본요금 및 추가요금에 각각 20% 가산
     - 대기요금: 병원(의료기관) 도착 후 환자 인계 전까지 30분 초과 시부터 10분 단위 6,000원
       (30분까지 0 · 30분 1초~40분 1단위 · 40분 1초~50분 2단위 … 별지 제5호서식 대기시간 적용 단위)
     - 이송거리는 환자가 구급차에 실제로 탑승한 거리(편도) — 별표 3 비고 1
     - 공휴일은 「관공서의 공휴일에 관한 규정」 제2조·제3조
     - 의료인(의사·간호사·응급구조사) 동승 부가요금: 2026. 8. 14. 개정으로 폐지(기준표에 없음)
   · 「응급의료에 관한 법률」 제24조② — 이송처치료 외 별도의 비용을 받을 수 없음
     · 제55조 — 이송처치료 과다 징수·별도 비용 징수 시 면허·자격 정지 또는 업무정지 처분 사유
   · 「부가가치세법 시행령」 제35조 제9호 — 응급환자이송업자가 제공하는 응급환자이송용역은 면세
   · 대법원 2015. 9. 10. 선고 2013두25856 판결 — 이송 중 응급의료장비 사용·구급처치·소모품·의약품
     비용은 이송처치료에 포함, 별도 징수 불가
   · 119 구급차(소방)는 이송 거리·환자 수와 무관하게 무료

   판정
     - 적정: 영수증 청구액 ≤ 법정 상한 (항목별 초과 없음)
     - 주의: 법정 상한 초과 10% 이내, 또는 항목별 초과·과소 계상(총액은 상한 이내)
     - 과다청구 의심: 법정 외 항목(부가세·왕복·공차료·의료인 동승료·기타) 1개 이상 또는 법정 상한 10% 초과

   숫자는 모두 참고용 시뮬레이션이며 의료·법률 자문이 아니다. 실제 분쟁 시 관할 보건소·응급의료포털 확인. */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AFG = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';
  var EPS = 1e-9;
  var MAX_SLOTS = 8;
  var YEAR = 2026;
  var FREE_KM = 10;
  var SURCHARGE_RATE = 0.20;
  var WARN_RATIO = 0.10;
  var WAIT_FREE_MIN = 30;
  var WAIT_UNIT_MIN = 10;
  var WAIT_UNIT_FEE = 6000;
  var NIGHT_START = 18;      /* 평일 18:00 ~ 다음 날 09:00 */
  var NIGHT_END = 9;
  var MAX_DIST = 500;
  var MAX_WAIT = 240;
  var MAX_MONEY = 1e9;
  var DEFAULT_DEPARTURE = '2026-12-28T14:30';
  var DOW_KO = ['일', '월', '화', '수', '목', '금', '토'];

  /* ── 2026. 8. 14. 시행 별표 3 이송처치료 기준 ── */
  var AMB_TYPES = [
    { id: 'general', short: '일반 구급차', label: '일반 구급차' },
    { id: 'special', short: '특수 구급차', label: '특수 구급차 (중증·위급·감염병 이송)' }
  ];

  var OPERATORS = [
    { id: 'medical', short: '의료기관·민간 이송업', label: '의료기관·응급환자이송업자 등 (법 제44조① 1~4호)' },
    { id: 'nonprofit', short: '비영리법인', label: '비영리법인 (법 제44조① 5호)' }
  ];

  var TARIFFS = {
    general: {
      id: 'general', short: '일반 구급차', label: '일반 구급차',
      medical: { base: 40000, perKm: 1500 },
      nonprofit: { base: 26600, perKm: 1000 }
    },
    special: {
      id: 'special', short: '특수 구급차', label: '특수 구급차',
      medical: { base: 95500, perKm: 2300 },
      nonprofit: { base: 63600, perKm: 1500 }
    }
  };

  /* 법정 기준표 (화면 참고표) */
  var REF_ROWS = [
    { id: 'general-medical', typeId: 'general', opId: 'medical', type: '일반 구급차', operator: '의료기관·응급환자이송업자 등 (제44조① 1~4호)', base: '40,000원', perKm: '1,500원/km', baseNum: 40000, perKmNum: 1500, note: '10km 이내 기본요금 · 10km 초과분 1km당 추가' },
    { id: 'general-nonprofit', typeId: 'general', opId: 'nonprofit', type: '일반 구급차', operator: '비영리법인 (제44조① 5호)', base: '26,600원', perKm: '1,000원/km', baseNum: 26600, perKmNum: 1000, note: '10km 이내 기본요금 · 10km 초과분 1km당 추가' },
    { id: 'special-medical', typeId: 'special', opId: 'medical', type: '특수 구급차', operator: '의료기관·응급환자이송업자 등 (제44조① 1~4호)', base: '95,500원', perKm: '2,300원/km', baseNum: 95500, perKmNum: 2300, note: '10km 이내 기본요금 · 10km 초과분 1km당 추가' },
    { id: 'special-nonprofit', typeId: 'special', opId: 'nonprofit', type: '특수 구급차', operator: '비영리법인 (제44조① 5호)', base: '63,600원', perKm: '1,500원/km', baseNum: 63600, perKmNum: 1500, note: '10km 이내 기본요금 · 10km 초과분 1km당 추가' },
    { id: 'surcharge', typeId: 'common', opId: 'common', type: '할증요금 (공통)', operator: '전 운용자 공통', base: '기본·추가요금의 20% 가산', perKm: '일반 300원/km · 특수 460원/km 등', baseNum: null, perKmNum: null, note: '평일 18:00~다음 날 09:00, 토요일·일요일·공휴일 전일(00:00~24:00)' },
    { id: 'wait', typeId: 'common', opId: 'common', type: '대기요금 (공통)', operator: '전 운용자 공통', base: '6,000원 / 10분', perKm: '병원 도착 30분 초과 시부터', baseNum: null, perKmNum: null, note: '30분까지 0 · 30분 1초~40분 1단위 · 이후 10분마다 1단위 증가' }
  ];

  /* 부당청구 흔한 유형 체크리스트 */
  var CHECK_ROWS = [
    { id: 'chk-vat', item: '부가세 별도 청구', how: '영수증에 부가세 10% 별도 가산', why: '부가가치세법 시행령 제35조 제9호 — 응급환자이송업의 응급환자이송용역은 면세 · 법 제24조② 별도 비용 금지' },
    { id: 'chk-roundtrip', item: '왕복·공차료 임의 부과', how: '편도 실제 탑승 거리를 왕복으로 계산하거나 공차 운행료를 별도 청구', why: '별표 3 비고 1 — 이송거리는 환자가 구급차에 실제로 탑승한 거리' },
    { id: 'chk-medic', item: '의료인·응급구조사 동승료', how: '의사·간호사·응급구조사 탑승료 또는 현장출동비 별도 청구', why: '2026. 8. 14. 개정으로 일반 구급차 동승 부가요금(15,000원) 폐지 · 장비·처치·소모품 비용은 이송처치료에 포함(대법원 2013두25856)' },
    { id: 'chk-surcharge', item: '주간·평일 할증', how: '평일 09:00~18:00에 할증요금 20% 부과', why: '별표 3 할증은 평일 18:00~다음 날 09:00, 토·일·공휴일 전일만 적용' },
    { id: 'chk-wait', item: '대기요금 과다 단위', how: '30분 미만 대기에 부과하거나 10분 단위를 넘겨 계산', why: '병원 도착 30분까지 0 · 30분 1초~40분 1단위 · 이후 10분마다 1단위(6,000원)' },
    { id: 'chk-other', item: '기타 명목(산소·장비·소모품)', how: '산소 흡입비·응급처치비·소모품비 등을 이송처치료와 별도 청구', why: '응급의료법 제24조② — 이송처치료 외 별도 비용 수령 금지 · 제55조 처분 사유' }
  ];

  var PRESETS = [
    {
      id: 'fair', label: '적정 (일반 구급차 8km 주간)', sub: '일반 · 8km · 평일 주간',
      note: '일반 구급차 · 의료기관·응급환자이송업자 · 실제 탑승 8km · 평일 주간(월 14:30) · 대기 20분 → 법정 상한 40,000원(기본 40,000 + 추가 0 + 할증 0 + 대기 0) · 영수증 청구 40,000원 → 차액 0원 적정',
      input: { name: '일반 구급차 8km 주간 (적정)', type: 'general', operator: 'medical', distance: 8, departure: '2026-12-28T14:30', holiday: false, waitMin: 20,
        billedBase: 40000, billedExtra: 0, billedSurcharge: 0, billedWait: 0, billedVat: 0, billedRoundtrip: 0, billedMedic: 0, billedOther: 0 }
    },
    {
      id: 'caution', label: '주의 (특수 구급차 25km 야간·대기)', sub: '특수 · 25km · 야간 20% · 대기 45분',
      note: '특수 구급차 · 의료기관·응급환자이송업자 · 25km · 평일 야간(화 22:10) · 대기 45분 → 법정 상한 168,000원(기본 95,500 + 추가 15km×2,300=34,500 + 야간 할증 20% 26,000 + 대기 2단위 12,000) · 영수증 174,000원(대기요금을 3단위 18,000원으로 청구) → +6,000원(3.6%) 주의',
      input: { name: '특수 구급차 야간 25km (주의)', type: 'special', operator: 'medical', distance: 25, departure: '2026-12-29T22:10', holiday: false, waitMin: 45,
        billedBase: 95500, billedExtra: 34500, billedSurcharge: 26000, billedWait: 18000, billedVat: 0, billedRoundtrip: 0, billedMedic: 0, billedOther: 0 }
    },
    {
      id: 'over', label: '과다청구 의심 (특수 15km + 공차료·동승료)', sub: '특수 · 15km · 주간 할증·부가세·공차료',
      note: '특수 구급차 · 15km · 평일 주간(수 11:00) · 대기 20분 → 법정 상한 107,000원(기본 95,500 + 추가 5km×2,300=11,500) · 영수증 219,100원(주간 할증 21,400원 + 부가세 별도 10,700원 + 왕복·공차료 50,000원 + 의료인 동승료 30,000원) → +112,100원(104.8%) 과다청구 의심',
      input: { name: '특수 구급차 15km 과다청구 (과다청구 의심)', type: 'special', operator: 'medical', distance: 15, departure: '2026-12-30T11:00', holiday: false, waitMin: 20,
        billedBase: 95500, billedExtra: 11500, billedSurcharge: 21400, billedWait: 0, billedVat: 10700, billedRoundtrip: 50000, billedMedic: 30000, billedOther: 0 }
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
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function byId(list, id, fallback) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return fallback === undefined ? list[0] : fallback;
  }
  function typeById(id) { return byId(AMB_TYPES, id, AMB_TYPES[0]); }
  function operatorById(id) { return byId(OPERATORS, id, OPERATORS[0]); }
  function presetById(id) { return byId(PRESETS, id, null); }
  function tariffFor(typeId, operatorId) {
    var t = TARIFFS[typeById(typeId).id] || TARIFFS.general;
    var op = operatorById(operatorId).id;
    return t[op] || t.medical;
  }

  /* ── 출발 시각 파싱·할증 구간 판정 ── */
  function parseDeparture(s) {
    var str = String(s == null ? '' : s).trim();
    var m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(str);
    if (!m) return null;
    var y = +m[1], mo = +m[2], dy = +m[3], hh = +m[4], mi = +m[5];
    if (mo < 1 || mo > 12 || dy < 1 || dy > 31 || hh > 23 || mi > 59) return null;
    var dow = new Date(Date.UTC(y, mo - 1, dy)).getUTCDay();
    return {
      y: y, mo: mo, dy: dy, hh: hh, mi: mi, dow: dow,
      iso: y + '-' + pad2(mo) + '-' + pad2(dy) + 'T' + pad2(hh) + ':' + pad2(mi),
      display: y + '-' + pad2(mo) + '-' + pad2(dy) + ' ' + pad2(hh) + ':' + pad2(mi) + ' (' + DOW_KO[dow] + ')',
      time: pad2(hh) + ':' + pad2(mi)
    };
  }

  /* 출발 시각 + 공휴일 여부 → 할증 구간
     zone: 'day' 평일 주간 · 'night' 평일 야간(18:00~다음 날 09:00) · 'weekend' 토·일 전일 · 'holiday' 공휴일 전일 */
  function classifyTime(departure, holiday) {
    var p = parseDeparture(departure) || parseDeparture(DEFAULT_DEPARTURE);
    var isWeekend = p.dow === 0 || p.dow === 6;
    var isNight = p.hh >= NIGHT_START || p.hh < NIGHT_END;
    var hol = !!holiday;
    var zone, zoneLabel, applies, reason;
    if (hol || isWeekend) {
      applies = true;
      if (hol && isWeekend) { zone = 'holiday'; zoneLabel = '공휴일·주말 전일 (00:00~24:00) · 20% 할증'; reason = '공휴일·주말 전일 — 시간대와 관계없이 20% 할증'; }
      else if (hol) { zone = 'holiday'; zoneLabel = '공휴일 전일 (00:00~24:00) · 20% 할증'; reason = '공휴일 전일 — 시간대와 관계없이 20% 할증'; }
      else {
        zone = 'weekend';
        zoneLabel = (p.dow === 6 ? '토요일' : '일요일') + ' 전일 (00:00~24:00) · 20% 할증';
        reason = (p.dow === 6 ? '토요일' : '일요일') + ' 전일 — 시간대와 관계없이 20% 할증';
      }
    } else if (isNight) {
      zone = 'night'; applies = true;
      zoneLabel = '평일 야간 (18:00~다음 날 09:00) · 20% 할증';
      reason = '평일 야간(18:00~다음 날 09:00) — 기본·추가요금 20% 할증';
    } else {
      zone = 'day'; applies = false;
      zoneLabel = '평일 주간 (09:00~18:00) · 할증 없음';
      reason = '평일 주간(09:00~18:00) — 할증 없음';
    }
    return {
      zone: zone, zoneLabel: zoneLabel, applies: applies, reason: reason,
      zoneShort: zone === 'day' ? '평일 주간' : (zone === 'night' ? '평일 야간' : (zone === 'weekend' ? (p.dow === 6 ? '토요일' : '일요일') : (hol && isWeekend ? '공휴일·주말' : '공휴일'))),
      isWeekend: isWeekend, isNight: isNight, holiday: hol,
      departure: p.iso, departureDisplay: p.display, departureTime: p.time,
      dow: p.dow, dowLabel: DOW_KO[p.dow]
    };
  }

  /* ── 대기요금 단위 ── */
  function waitUnitsFor(waitMin) {
    var w = round(num(waitMin));
    if (!(w > WAIT_FREE_MIN)) return 0;
    return Math.ceil((w - WAIT_FREE_MIN) / WAIT_UNIT_MIN);
  }

  /* ── 입력 정규화 ── */
  function normalize(input) {
    var d = input || {};
    var ty = typeById(d.type);
    var op = operatorById(d.operator);
    var distance = round1(clamp(num(d.distance), 0, MAX_DIST));
    var dep = parseDeparture(d.departure);
    var waitMin = clamp(round(num(d.waitMin)), 0, MAX_WAIT);
    var money = function (v) { return round(clamp(num(v), 0, MAX_MONEY)); };
    var name = String(d.name == null ? '' : d.name).trim().slice(0, 60);
    return {
      preset: d.preset || null,
      today: d.today || todayISO(),
      name: name || '구급차 이송 영수증',
      type: ty.id,
      operator: op.id,
      distance: distance,
      departure: dep ? dep.iso : DEFAULT_DEPARTURE,
      holiday: !!d.holiday,
      waitMin: waitMin,
      billedBase: money(d.billedBase),
      billedExtra: money(d.billedExtra),
      billedSurcharge: money(d.billedSurcharge),
      billedWait: money(d.billedWait),
      billedVat: money(d.billedVat),
      billedRoundtrip: money(d.billedRoundtrip),
      billedMedic: money(d.billedMedic),
      billedOther: money(d.billedOther)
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

  /* ── 법정 기준 계산 ── */
  function legalFor(inp) {
    var ty = typeById(inp.type);
    var op = operatorById(inp.operator);
    var t = tariffFor(inp.type, inp.operator);
    var extraKm = inp.distance > FREE_KM ? round1(inp.distance - FREE_KM) : 0;
    var extraFee = round(extraKm * t.perKm);
    var subtotal = t.base + extraFee;
    var tc = classifyTime(inp.departure, inp.holiday);
    var surcharge = tc.applies ? round(subtotal * SURCHARGE_RATE) : 0;
    var waitUnits = waitUnitsFor(inp.waitMin);
    var waitFee = waitUnits * WAIT_UNIT_FEE;
    var legalMax = subtotal + surcharge + waitFee;
    return {
      typeId: ty.id, typeShort: ty.short, typeLabel: ty.label,
      operatorId: op.id, operatorShort: op.short, operatorLabel: op.label,
      base: t.base, perKm: t.perKm, freeKm: FREE_KM, extraKm: extraKm, extraFee: extraFee,
      subtotal: subtotal, time: tc, surchargeApplies: tc.applies, surcharge: surcharge,
      waitMin: inp.waitMin, waitUnits: waitUnits, waitFee: waitFee, legalMax: legalMax
    };
  }

  /* ── 본체 계산 ── */
  function compute(input) {
    var inp = normalize(input);
    var legal = legalFor(inp);
    var tc = legal.time;

    var bb = inp.billedBase, be = inp.billedExtra, bs = inp.billedSurcharge, bw = inp.billedWait;
    var bv = inp.billedVat, br = inp.billedRoundtrip, bm = inp.billedMedic, bo = inp.billedOther;
    var billedTotal = bb + be + bs + bw + bv + br + bm + bo;
    var forbiddenTotal = bv + br + bm + bo;

    var diffBase = bb - legal.base;
    var diffExtra = be - legal.extraFee;
    var diffSurcharge = bs - legal.surcharge;
    var diffWait = bw - legal.waitFee;

    var excess = billedTotal - legal.legalMax;
    var excessRatio = legal.legalMax > 0 ? excess / legal.legalMax : 0;
    var billedRatio = legal.legalMax > 0 ? billedTotal / legal.legalMax : 0;
    var excessPct = round1(excessRatio * 100);
    var billedPct = round1(billedRatio * 100);

    var hasInput = billedTotal > 0;
    var hasVat = bv > 0, hasRoundtrip = br > 0, hasMedic = bm > 0, hasOther = bo > 0;
    var hasForbidden = forbiddenTotal > 0;

    var baseOver = diffBase > EPS, extraOver = diffExtra > EPS, surchargeOver = diffSurcharge > EPS, waitOver = diffWait > EPS;
    var lineOver = baseOver || extraOver || surchargeOver || waitOver;
    var surchargeDayBilled = bs > 0 && !tc.applies;
    var extraBilledWithinFree = legal.extraKm === 0 && be > 0;
    var waitChargedWithinFree = bw > 0 && legal.waitUnits === 0;
    var structural = hasForbidden || surchargeDayBilled || extraBilledWithinFree || waitChargedWithinFree;

    var forbiddenList = [];
    if (hasVat) forbiddenList.push({ key: 'vat', short: '부가세', label: '부가세 별도 청구', amount: bv });
    if (hasRoundtrip) forbiddenList.push({ key: 'roundtrip', short: '왕복·공차료', label: '왕복·공차료', amount: br });
    if (hasMedic) forbiddenList.push({ key: 'medic', short: '동승료', label: '의료인 동승료', amount: bm });
    if (hasOther) forbiddenList.push({ key: 'other', short: '기타 명목', label: '기타 명목', amount: bo });
    var forbiddenShort = forbiddenList.map(function (x) { return x.short; }).join('·');

    var reasonSuffix = [];
    if (hasForbidden) reasonSuffix.push('법정 외 항목 ' + forbiddenShort);
    if (surchargeDayBilled) reasonSuffix.push('주간 할증');
    if (extraBilledWithinFree) reasonSuffix.push('10km 이내 추가요금');
    if (waitChargedWithinFree) reasonSuffix.push('30분 이내 대기요금');

    var overLineShort = [];
    if (baseOver) overLineShort.push('기본요금');
    if (extraOver) overLineShort.push('추가요금');
    if (surchargeOver) overLineShort.push('할증요금');
    if (waitOver) overLineShort.push('대기요금');
    var overLineText = overLineShort.join('·');

    var flags = {
      hasInput: hasInput,
      over: false, warn: false, ok: false,
      excess: excess > EPS, excessOverWarn: excess > EPS && excessRatio > WARN_RATIO + EPS,
      hasForbidden: hasForbidden, hasVat: hasVat, hasRoundtrip: hasRoundtrip, hasMedic: hasMedic, hasOther: hasOther,
      lineOver: lineOver, baseOver: baseOver, extraOver: extraOver, surchargeOver: surchargeOver, waitOver: waitOver,
      surchargeApplies: tc.applies, surchargeDayBilled: surchargeDayBilled,
      extraBilledWithinFree: extraBilledWithinFree,
      waitChargedWithinFree: waitChargedWithinFree, structural: structural,
      over10: legal.extraKm > 0
    };

    /* ── 종합 판정 ── */
    var level, label, title, sub;
    if (!hasInput) {
      level = 'none'; label = '입력 대기';
      title = '입력 대기 — 영수증 청구 금액을 넣어 주세요';
      sub = '구급차 유형·이송거리·출발 시각·대기 시간을 고르고 영수증의 항목별 금액을 넣으면 법정 상한과 대조합니다';
    } else if (hasForbidden || structural || flags.excessOverWarn) {
      level = 'bad'; label = '과다청구 의심';
      if (excess > EPS) {
        title = '과다청구 의심 — 법정 상한보다 ' + fmt(excess) + '원 초과 (' + fmtDec(excessPct, 1) + '%)' + (reasonSuffix.length ? ' · ' + reasonSuffix.join(' · ') : '');
      } else if (hasForbidden) {
        title = '과다청구 의심 — 법정 외 항목 ' + forbiddenShort + ' ' + fmt(forbiddenTotal) + '원' + (reasonSuffix.length > 1 ? ' · ' + reasonSuffix.slice(1).join(' · ') : '');
      } else {
        title = '과다청구 의심 — ' + reasonSuffix.join(' · ');
      }
      sub = '영수증 청구액 ' + fmt(billedTotal) + '원 vs 법정 상한 ' + fmt(legal.legalMax) + '원 · 초과분 ' + fmt(excess > 0 ? excess : 0) + '원 — 초과 항목의 산정 근거를 운용기관에 요청하고 관할 보건소에 확인하세요';
    } else if (excess > EPS || lineOver) {
      level = 'warn'; label = '주의';
      if (excess > EPS) {
        title = '주의 — 법정 상한보다 ' + fmt(excess) + '원 초과 (' + fmtDec(excessPct, 1) + '%)' + (lineOver && !forbiddenShort ? ' · ' + overLineText : '');
      } else {
        title = '주의 — 항목별 초과·과소 계상 (' + overLineText + ' 초과)';
      }
      sub = '영수증 청구액 ' + fmt(billedTotal) + '원 vs 법정 상한 ' + fmt(legal.legalMax) + '원 (차액 ' + signed(excess) + '원) — 항목별 산정 근거를 운용기관에 확인하세요';
    } else {
      level = 'ok'; label = '적정';
      if (Math.abs(excess) < EPS) {
        title = '적정 — 법정 상한과 일치';
      } else {
        title = '적정 — 법정 상한 이하 (' + fmt(-excess) + '원 여유)';
      }
      sub = '영수증 청구액 ' + fmt(billedTotal) + '원 vs 법정 상한 ' + fmt(legal.legalMax) + '원 · 영수증 항목 모두 법정 기준 이내';
    }
    flags.over = level === 'bad';
    flags.warn = level === 'warn';
    flags.ok = level === 'ok';

    /* 이유 칩 */
    var reasons = [];
    if (hasInput) {
      reasons.push({ level: flags.excess ? (flags.excessOverWarn ? 'bad' : 'warn') : 'ok', text: '영수증 청구 ' + fmt(billedTotal) + '원 (법정 상한의 ' + fmtDec(billedPct, 1) + '%)' });
      reasons.push({ level: flags.excess ? (flags.excessOverWarn ? 'bad' : 'warn') : 'ok', text: '법정 상한 ' + fmt(legal.legalMax) + '원 대비 ' + signed(excess) + '원' });
      reasons.push({ level: tc.applies ? 'warn' : 'ok', text: tc.applies ? '할증 20% 적용 (' + tc.zoneLabel.replace(' · 20% 할증', '') + ')' : '평일 주간 — 할증 없음' });
      if (legal.waitUnits > 0) reasons.push({ level: 'warn', text: '대기 ' + legal.waitMin + '분 → ' + legal.waitUnits + '단위 · ' + fmt(legal.waitFee) + '원' });
      if (hasForbidden) reasons.push({ level: 'bad', text: '법정 외 항목 ' + forbiddenShort + ' ' + fmt(forbiddenTotal) + '원' });
      if (!hasForbidden) reasons.push({ level: 'ok', text: '법정 외 항목 없음' });
    }

    var metrics = {
      name: inp.name, today: inp.today,
      typeId: legal.typeId, typeShort: legal.typeShort, typeLabel: legal.typeLabel,
      operatorId: legal.operatorId, operatorShort: legal.operatorShort, operatorLabel: legal.operatorLabel,
      distance: inp.distance, freeKm: FREE_KM, extraKm: legal.extraKm, perKm: legal.perKm,
      base: legal.base, extraFee: legal.extraFee, subtotal: legal.subtotal,
      departure: tc.departure, departureDisplay: tc.departureDisplay, departureTime: tc.departureTime,
      dow: tc.dow, dowLabel: tc.dowLabel, zone: tc.zone, zoneShort: tc.zoneShort, zoneLabel: tc.zoneLabel, zoneReason: tc.reason,
      surchargeApplies: tc.applies, surcharge: legal.surcharge,
      holiday: inp.holiday, isWeekend: tc.isWeekend, isNight: tc.isNight,
      waitMin: inp.waitMin, waitUnits: legal.waitUnits, waitFee: legal.waitFee, legalMax: legal.legalMax,
      billedBase: bb, billedExtra: be, billedSurcharge: bs, billedWait: bw,
      billedVat: bv, billedRoundtrip: br, billedMedic: bm, billedOther: bo,
      billedTotal: billedTotal, forbiddenTotal: forbiddenTotal,
      excess: excess, excessPct: excessPct, excessRatio: excessRatio, billedRatio: billedRatio, billedPct: billedPct,
      diffBase: diffBase, diffExtra: diffExtra, diffSurcharge: diffSurcharge, diffWait: diffWait,
      overLineText: overLineText, forbiddenShort: forbiddenShort, reasonSuffix: reasonSuffix.join(' · ')
    };

    var findings = buildFindings(inp, legal, metrics, flags, level, label);

    return {
      input: inp, metrics: metrics, legal: legal, flags: flags,
      verdict: { level: level, label: label, title: title, sub: sub, reasons: reasons },
      findings: findings
    };
  }

  function lineFinding(key, labelText, billed, legalAmt, diff, detail) {
    if (billed > legalAmt + EPS) {
      return { level: 'bad', text: labelText + ' 과다 — 법정 ' + fmt(legalAmt) + '원 vs 청구 ' + fmt(billed) + '원 (+' + fmt(diff) + '원)', amountText: '+' + fmt(diff) + '원', detail: detail };
    }
    if (billed < legalAmt - EPS) {
      return { level: 'info', text: labelText + ' 법정 이하 — 법정 ' + fmt(legalAmt) + '원 vs 청구 ' + fmt(billed) + '원 (' + signed(diff) + '원)', amountText: signed(diff) + '원', detail: detail };
    }
    return { level: 'ok', text: labelText + ' 법정 일치 — ' + fmt(billed) + '원', amountText: fmt(billed) + '원', detail: detail };
  }

  /* ── 진단 문구 ── */
  function buildFindings(inp, legal, m, f, level, label) {
    var out = [];
    if (!f.hasInput) {
      out.push({ level: 'info', text: '영수증 청구 금액을 입력해 주세요', detail: '기본요금·추가요금·할증요금·대기요금과 부가세·왕복·공차료·동승료·기타 항목을 넣으면 2026.8.14 시행 별표 3 기준으로 대조합니다' });
      return out;
    }

    /* 1. 종합 판정 */
    if (f.over) {
      var ovParts = [];
      if (m.reasonSuffix) ovParts.push(m.reasonSuffix);
      if (f.excessOverWarn) ovParts.push('법정 상한 10% 초과');
      if (!ovParts.length) ovParts.push('법정 상한 10% 초과');
      out.push({ level: 'bad', text: '과다청구 의심 — ' + ovParts.join(' · '), amountText: (m.excess > 0 ? '+' : '') + fmt(m.excess > 0 ? m.excess : 0) + '원',
        detail: '영수증 청구액 ' + fmt(m.billedTotal) + '원 vs 법정 상한 ' + fmt(m.legalMax) + '원 (' + fmtDec(m.billedPct, 1) + '%) · 응급의료법 제24조②는 이송처치료 외 별도 비용 수령을 금지하고, 제55조는 과다 징수·별도 비용 징수를 처분 사유로 정합니다' });
    } else if (f.warn) {
      out.push({ level: 'warn', text: '주의 — ' + (m.excess > 0 ? '법정 상한보다 ' + fmt(m.excess) + '원 초과 (' + fmtDec(m.excessPct, 1) + '%)' : '항목별 초과·과소 계상 (' + m.overLineText + ')'), amountText: signed(m.excess) + '원',
        detail: '영수증 청구액 ' + fmt(m.billedTotal) + '원 vs 법정 상한 ' + fmt(m.legalMax) + '원 · 초과 항목의 산정 근거(주행거리·출발 시각·대기 시간)를 운용기관에 서면 요청하세요' });
    } else {
      out.push({ level: 'ok', text: '적정 — ' + (Math.abs(m.excess) < EPS ? '법정 상한과 일치' : '법정 상한 이하 (' + fmt(-m.excess) + '원 여유)'), amountText: fmt(m.billedTotal) + '원',
        detail: '영수증 청구액 ' + fmt(m.billedTotal) + '원 vs 법정 상한 ' + fmt(m.legalMax) + '원 (' + m.typeShort + ' · ' + m.operatorShort + ' · ' + m.distance + 'km · ' + m.zoneLabel + ')' });
    }

    /* 2. 기본요금 */
    var baseDetail = m.typeShort + ' · ' + m.operatorShort + ' · 10km 이내 기본요금 ' + fmt(m.base) + '원 (' + YEAR + '. 8. 14. 시행 별표 3)' + (m.diffBase < -EPS ? ' · 영수증 기본요금이 법정보다 낮게 기재돼 있습니다' : '');
    out.push(lineFinding('base', '기본요금', m.billedBase, m.base, m.diffBase, baseDetail));

    /* 3. 거리 추가요금 */
    if (!f.over10) {
      if (m.billedExtra > EPS) {
        out.push({ level: 'bad', text: '10km 이내인데 추가요금 청구 — ' + fmt(m.billedExtra) + '원', amountText: '+' + fmt(m.billedExtra) + '원',
          detail: '이송거리 ' + m.distance + 'km ≤ 10km → 추가요금 없음 · 이송거리는 환자가 구급차에 실제로 탑승한 거리(별표 3 비고 1)' });
      } else {
        out.push({ level: 'ok', text: '10km 이내 — 추가요금 없음', amountText: '0원',
          detail: '이송거리 ' + m.distance + 'km ≤ 10km · 기본요금에 이송거리가 포함됩니다' });
      }
    } else {
      var extraDetail = '이송거리 ' + m.distance + 'km − 10km = ' + m.extraKm + 'km × ' + fmt(m.perKm) + '원/km = ' + fmt(m.extraFee) + '원 · 이송거리는 실제 탑승 거리(편도)' + (m.diffExtra < -EPS ? ' · 추가요금이 법정보다 낮게 기재돼 있습니다' : '');
      out.push(lineFinding('extra', '거리 추가요금', m.billedExtra, m.extraFee, m.diffExtra, extraDetail));
    }

    /* 4. 할증요금 */
    if (m.surchargeApplies) {
      var surDetail = m.zoneReason + ' → (기본 ' + fmt(m.base) + ' + 추가 ' + fmt(m.extraFee) + ') × 20% = ' + fmt(m.surcharge) + '원' + (m.diffSurcharge < -EPS ? ' · 할증이 법정보다 낮게 기재돼 있습니다' : '');
      out.push(lineFinding('surcharge', '할증요금 (20%)', m.billedSurcharge, m.surcharge, m.diffSurcharge, surDetail));
    } else if (m.billedSurcharge > EPS) {
      out.push({ level: 'bad', text: '평일 주간인데 할증요금 청구 — ' + fmt(m.billedSurcharge) + '원', amountText: '+' + fmt(m.billedSurcharge) + '원',
        detail: '출발 ' + m.departureDisplay + ' = ' + m.zoneLabel + ' · 별표 3 할증은 평일 18:00~다음 날 09:00, 토요일·일요일·공휴일 전일만 20% 가산' });
    } else {
      out.push({ level: 'ok', text: '할증 없음 — ' + m.zoneLabel, amountText: '0원',
        detail: '출발 ' + m.departureDisplay + ' = 평일 주간(09:00~18:00) · 할증은 평일 18:00~다음 날 09:00, 토요일·일요일·공휴일 전일만 적용' });
    }

    /* 5. 대기요금 */
    if (m.waitUnits === 0) {
      if (m.billedWait > EPS) {
        out.push({ level: 'bad', text: '대기 ' + m.waitMin + '분 — 30분까지는 대기요금 없음 (청구 ' + fmt(m.billedWait) + '원)', amountText: '+' + fmt(m.billedWait) + '원',
          detail: '병원 도착 30분까지 0 · 30분 1초~40분 1단위 · 이후 10분마다 1단위(6,000원) — 별표 3 비고 3 · 별지 제5호서식 대기시간 적용 단위' });
      } else {
        out.push({ level: 'ok', text: '대기요금 없음 — 대기 ' + m.waitMin + '분 (30분 이내)', amountText: '0원',
          detail: '병원 도착 30분까지 0 · 30분 초과부터 10분 단위 6,000원' });
      }
    } else {
      var waitDetail = '대기 ' + m.waitMin + '분 → 30분 초과 ' + (m.waitMin - WAIT_FREE_MIN) + '분 → ' + m.waitUnits + '단위 × 6,000원 = ' + fmt(m.waitFee) + '원 (30분 1초~40분 1단위 · 40분 1초~50분 2단위 …)' + (m.diffWait < -EPS ? ' · 대기요금이 법정보다 낮게 기재돼 있습니다' : '');
      out.push(lineFinding('waitfee', '대기요금', m.billedWait, m.waitFee, m.diffWait, waitDetail));
    }

    /* 6. 법정 외 항목 */
    if (m.billedVat > EPS) {
      out.push({ level: 'bad', text: '부가세 별도 청구 — ' + fmt(m.billedVat) + '원 (법정 이송처치료 외 비용)', amountText: '+' + fmt(m.billedVat) + '원',
        detail: '부가가치세법 시행령 제35조 제9호 — 응급환자이송업자가 제공하는 응급환자이송용역은 부가가치세 면세 · 이송처치료에 부가세를 가산할 근거가 없습니다' });
    }
    if (m.billedRoundtrip > EPS) {
      out.push({ level: 'bad', text: '왕복·공차료 임의 부과 — ' + fmt(m.billedRoundtrip) + '원', amountText: '+' + fmt(m.billedRoundtrip) + '원',
        detail: '별표 3 비고 1 — 이송거리는 환자가 구급차에 실제로 탑승한 거리 · 왕복 거리나 공차 운행료를 별도로 부과할 근거가 없습니다 (실제 탑승 ' + m.distance + 'km 기준으로 대조)' });
    }
    if (m.billedMedic > EPS) {
      out.push({ level: 'bad', text: '의료인 동승료 청구 — ' + fmt(m.billedMedic) + '원 (2026. 8. 14. 폐지)', amountText: '+' + fmt(m.billedMedic) + '원',
        detail: '2026. 8. 14. 개정 별표 3에서 일반 구급차 의사·간호사·응급구조사 탑승 부가요금(15,000원)이 폐지돼 기준표에 없습니다 · 장비·구급처치·소모품·의약품 비용도 이송처치료에 포함(대법원 2015. 9. 10. 선고 2013두25856)' });
    }
    if (m.billedOther > EPS) {
      out.push({ level: 'bad', text: '기타 명목 별도 청구 — ' + fmt(m.billedOther) + '원', amountText: '+' + fmt(m.billedOther) + '원',
        detail: '응급의료법 제24조② — 구급차 운용자는 이송처치료 외에 별도의 비용을 받을 수 없습니다 · 산소·장비·소모품 명목은 이송처치료에 포함' });
    }
    if (!f.hasForbidden) {
      out.push({ level: 'ok', text: '법정 외 항목 없음 — 부가세·왕복·공차료·동승료·기타 0원',
        detail: '영수증에 별표 3의 기본·추가·할증·대기요금 외 항목이 없습니다' });
    }

    /* 7. 총액 대조 */
    out.push({ level: f.excess ? (f.excessOverWarn ? 'bad' : 'warn') : 'ok', text: '총액 대조 — 청구 ' + fmt(m.billedTotal) + '원 vs 법정 상한 ' + fmt(m.legalMax) + '원 (' + fmtDec(m.billedPct, 1) + '%)', amountText: signed(m.excess) + '원',
      detail: '법정 상한 = 기본 ' + fmt(m.base) + ' + 거리 추가 ' + fmt(m.extraFee) + ' + 할증 ' + fmt(m.surcharge) + ' + 대기 ' + fmt(m.waitFee) + ' = ' + fmt(m.legalMax) + '원 · 청구액 = 기본 ' + fmt(m.billedBase) + ' + 추가 ' + fmt(m.billedExtra) + ' + 할증 ' + fmt(m.billedSurcharge) + ' + 대기 ' + fmt(m.billedWait) + ' + 법정 외 ' + fmt(m.forbiddenTotal) + '원' });

    /* 8. 안내 */
    out.push({ level: 'info', text: '이의제기·신고 — 영수증과 함께 관할 보건소·응급의료포털에 확인',
      detail: '구급차 운용자는 이송처치료 영수증(별지 제5호서식: 기본·추가·할증·부가·대기 요금 표시)을 발급할 의무가 있습니다 · 과다 징수·별도 비용 징수는 응급의료법 제55조 처분 사유 · 119 구급차는 무료' });

    return out;
  }

  /* ── 요약·CSV ── */
  function summaryText(res) {
    if (!res || !res.metrics) return '';
    var m = res.metrics, v = res.verdict;
    var L = [];
    L.push('[AmbulanceFee Guard] ' + m.name + ' — ' + m.typeShort + ' · ' + m.operatorShort + ' · ' + m.distance + 'km · ' + m.zoneLabel);
    L.push('출발: ' + m.departureDisplay + ' · 대기 ' + m.waitMin + '분 → 대기요금 ' + m.waitUnits + '단위');
    L.push('법정 상한: ' + fmt(m.legalMax) + '원 (기본 ' + fmt(m.base) + ' + 거리 추가 ' + fmt(m.extraFee) + ' [' + m.extraKm + 'km×' + fmt(m.perKm) + '원] + 할증 ' + fmt(m.surcharge) + ' + 대기 ' + fmt(m.waitFee) + ')');
    L.push('영수증 청구: ' + fmt(m.billedTotal) + '원 (기본 ' + fmt(m.billedBase) + ' + 추가 ' + fmt(m.billedExtra) + ' + 할증 ' + fmt(m.billedSurcharge) + ' + 대기 ' + fmt(m.billedWait) + ' + 부가세 ' + fmt(m.billedVat) + ' + 왕복·공차 ' + fmt(m.billedRoundtrip) + ' + 동승료 ' + fmt(m.billedMedic) + ' + 기타 ' + fmt(m.billedOther) + ')');
    L.push('차액: ' + signed(m.excess) + '원 (법정 상한의 ' + fmtDec(m.billedPct, 1) + '%) → 판정: ' + v.title);
    if (m.forbiddenTotal > 0) L.push('법정 외 의심 항목: ' + m.forbiddenShort + ' 합계 ' + fmt(m.forbiddenTotal) + '원 (응급의료법 제24조② 별도 비용 금지)');
    else L.push('법정 외 의심 항목: 없음');
    L.push('근거: 응급의료에 관한 법률 시행규칙 별표 3 (2026. 7. 13. 개정 · 2026. 8. 14. 시행)');
    L.push('참고용 시뮬레이션 — 실제 분쟁 시 관할 보건소·응급의료포털 확인 (' + m.today + ')');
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
    line('기본', '구급차 유형', m.typeShort, m.typeLabel);
    line('기본', '운용 주체', m.operatorShort, m.operatorLabel);
    line('기본', '이송거리(실제 탑승 km)', m.distance, '10km 이내 기본요금 · 초과분 1km당 추가');
    line('기본', '출발 시각', m.departureDisplay, m.zoneLabel);
    line('기본', '대기 시간(분)', m.waitMin, '병원 도착 30분 초과부터 10분 단위');
    line('법정', '기본요금(10km 이내)', m.base, '원 · 별표 3 (2026.8.14 시행)');
    line('법정', '거리 추가요금', m.extraFee, '원 · ' + m.extraKm + 'km × ' + m.perKm + '원/km');
    line('법정', '할증요금(20%)', m.surcharge, '원 · ' + (m.surchargeApplies ? m.zoneLabel : '평일 주간 — 할증 없음'));
    line('법정', '대기요금', m.waitFee, '원 · ' + m.waitUnits + '단위 × 6,000원');
    line('법정', '법정 상한', m.legalMax, '원 · 기본 + 추가 + 할증 + 대기');
    line('청구', '영수증 기본요금', m.billedBase, '원');
    line('청구', '영수증 추가요금', m.billedExtra, '원');
    line('청구', '영수증 할증요금', m.billedSurcharge, '원');
    line('청구', '영수증 대기요금', m.billedWait, '원');
    line('청구', '부가세 별도', m.billedVat, '원 · 응급환자이송용역 면세 (부가가치세법 시행령 제35조 제9호)');
    line('청구', '왕복·공차료', m.billedRoundtrip, '원 · 이송거리는 실제 탑승 거리(편도)');
    line('청구', '의료인 동승료', m.billedMedic, '원 · 2026.8.14 폐지');
    line('청구', '기타 명목', m.billedOther, '원 · 법정 외 비용');
    line('청구', '영수증 청구액', m.billedTotal, '원');
    line('판정', '차액', round(m.excess), '원 · 청구 − 법정 상한');
    line('판정', '법정 상한 대비', m.billedPct, '%');
    line('판정', '판정', v.label, v.title);
    for (var j = 0; j < res.findings.length; j++) {
      var fd = res.findings[j];
      line('진단', fd.level, fd.text, (fd.detail || '') + (fd.amountText ? ' [' + fd.amountText + ']' : ''));
    }
    line('안내', '면책', '참고용 시뮬레이션 — 의료·법률 자문 아님 · 실제 분쟁 시 관할 보건소·응급의료포털 확인', 'AmbulanceFee Guard');
    return rows.join('\r\n');
  }

  return {
    VERSION: VERSION, EPS: EPS, MAX_SLOTS: MAX_SLOTS, YEAR: YEAR,
    FREE_KM: FREE_KM, SURCHARGE_RATE: SURCHARGE_RATE, WARN_RATIO: WARN_RATIO,
    WAIT_FREE_MIN: WAIT_FREE_MIN, WAIT_UNIT_MIN: WAIT_UNIT_MIN, WAIT_UNIT_FEE: WAIT_UNIT_FEE,
    NIGHT_START: NIGHT_START, NIGHT_END: NIGHT_END, MAX_DIST: MAX_DIST, MAX_WAIT: MAX_WAIT, MAX_MONEY: MAX_MONEY,
    DEFAULT_DEPARTURE: DEFAULT_DEPARTURE, DOW_KO: DOW_KO,
    AMB_TYPES: AMB_TYPES, OPERATORS: OPERATORS, TARIFFS: TARIFFS, REF_ROWS: REF_ROWS, CHECK_ROWS: CHECK_ROWS, PRESETS: PRESETS,
    num: num, clamp: clamp, round: round, round1: round1, fmt: fmt, fmtDec: fmtDec, pct: pct, signed: signed, todayISO: todayISO,
    typeById: typeById, operatorById: operatorById, presetById: presetById, tariffFor: tariffFor,
    parseDeparture: parseDeparture, classifyTime: classifyTime, waitUnitsFor: waitUnitsFor,
    presetInput: presetInput, normalize: normalize, legalFor: legalFor, compute: compute,
    summaryText: summaryText, csvText: csvText
  };
});
