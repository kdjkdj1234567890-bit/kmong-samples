/* VatRefund Guard — 개인사업자·소상공인 부가세 매입세액 불공제·가산세 스캐너 엔진
   브라우저와 QuickJS 양쪽에서 동작하는 순수 로직 (서버 전송 없음)

   기준 (2026-12 현행)
   · 부가가치세법 제38조(매입세액 공제), 제39조 제1항(공제하지 아니하는 매입세액)
     - 제1호: 매입처별 세금계산서합계표 미제출·불성실 → 해당 매입세액 불공제
     - 제2호: 세금계산서 미수취·필요적 기재사항 누락·사실과 다른 세금계산서 → 불공제
     - 제4호: 사업과 직접 관련이 없는 지출
     - 제5호: 「개별소비세법」 제1조 제2항 제3호에 따른 자동차(운수업·자동차판매업 등
            대통령령으로 정하는 업종에 직접 영업으로 사용하는 것은 제외)의 구입·임차·유지.
            1,000cc 이하 경형자동차(대통령령 규격), 화물자동차, 9인승 이상 승용자동차는 과세대상이 아님
     - 제6호: 기업업무추진비(접대비) 및 이와 유사한 비용
   · 부가가치세법 제36조 제1항 제2호(직전 연도 공급대가 4,800만 원 미만·신규 간이과세자는
     세금계산서 발급의무 면제 → 영수증 발급), 제46조 제3항(영수증 발급 간이과세자의
     신용카드매출전표·현금영수증은 매입세액 공제 제외)
   · 부가가치세법 제61조 제1항·시행령 제109조 제1항(간이과세 기준금액: 직전 연도 공급대가
     1억 400만 원 미만, 부동산임대업·과세유흥장소는 4,800만 원 미만)
   · 부가가치세법 제42조 제1항·제2항(면세농산물 의제매입세액 — 음식점업 개인사업자 8/108,
     과세표준 2억 원 이하 개인 음식점업은 2026년 개정으로 2028.12.31까지 9/109 우대공제율,
     공제신고서·계산서합계표 등 제출 필요. 간이과세자는 2021.7.1 이후 공급분부터 배제)
   · 부가가치세법 제60조 제7항(매입처별 세금계산서합계표 미제출·기재 오류 → 공급가액 0.5%)
   · 부가가치세법 제63조 제3항 제1호(간이과세자는 세금계산서·카드전표 수취분 공급대가의 0.5%를
     납부세액에서 차감, 환급 없음)
   · 국세기본법 제47조의3 제1항(과소신고 가산세 10%, 부정행위 40%),
     제47조의4 제1항 제1호·시행령 제27조의4(납부지연 가산세 1일 0.022%), 제48조(수정신고 감면)
   · 소득세법 제81조의6(3만 원 초과 적격증빙 미수취 → 증빙불비 가산세 2%, 소규모사업자·신규
     개업 제외: 시행령 제147조) — 법인은 법인세법 제75조의5

   숫자는 모두 '원' 단위 정수로 반올림해 표시하되, 계산 중에는 소수를 유지한다. */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VRG = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';

  var RATE = {
    EVIDENCE_PENALTY: 0.02,      /* 증빙불비 가산세 2% — 소득세법 제81조의6 */
    EVIDENCE_LIMIT: 30000,       /* 건당 3만 원 초과 거래부터 적격증빙 의무 */
    TABLE_PENALTY: 0.005,        /* 매입처별 세금계산서합계표 불성실 0.5% — 부가세법 제60조 제7항 */
    UNDER_REPORT: 0.10,          /* 과소신고 가산세 10% — 국세기본법 제47조의3 제1항 */
    UNDER_REPORT_FRAUD: 0.40,    /* 부정행위 과소신고 40% */
    LATE_DAILY: 0.00022,         /* 납부지연 1일 0.022% — 국세기본법 제47조의4 */
    SIMPLE_CREDIT: 0.005,        /* 간이과세자 매입 공제 0.5% — 부가세법 제63조 제3항 제1호 */
    SIMPLE_ELIGIBLE: 48000000,   /* 간이과세자 세금계산서 발급의무 기준 4,800만 원 */
    SIMPLE_THRESHOLD: 104000000, /* 일반과세자 전환 기준 1억 400만 원 */
    SMALL_BIZ: 48000000          /* 증빙불비 가산세 면제 소규모사업자 기준 4,800만 원 */
  };

  var EVIDENCE = {
    invoice: { id: 'invoice', label: '전자세금계산서', short: '세금계산서', valid: true },
    card: { id: 'card', label: '사업자신용카드', short: '카드전표', valid: true },
    cash: { id: 'cash', label: '현금영수증', short: '현금영수증', valid: true },
    simple: { id: 'simple', label: '간이영수증', short: '간이영수증', valid: false },
    none: { id: 'none', label: '증빙 없음', short: '무증빙', valid: false }
  };

  var CATEGORIES = {
    meal: { id: 'meal', label: '식대', short: '식대' },
    entertain: { id: 'entertain', label: '접대비', short: '접대비' },
    car: { id: 'car', label: '차량유지비', short: '차량' },
    supplies: { id: 'supplies', label: '비품·소모품', short: '비품' },
    ad: { id: 'ad', label: '광고선전비', short: '광고' },
    rent: { id: 'rent', label: '임차료', short: '임차료' },
    farm: { id: 'farm', label: '면세농산물', short: '농산물' },
    other: { id: 'other', label: '기타', short: '기타' }
  };

  var SELLERS = {
    general: { id: 'general', label: '일반과세자', short: '일반' },
    simple_tax: { id: 'simple_tax', label: '간이(세금계산서 발급)', short: '간이·발급' },
    simple_exempt: { id: 'simple_exempt', label: '간이(발급면제·영수증)', short: '간이·영수증' }
  };

  var INDUSTRIES = {
    food: { id: 'food', label: '음식점·카페', short: '음식점·카페', deemed: [9, 109], deemedNote: '과세표준 2억 원 이하 개인 음식점업 우대공제율 9/109(2026년 개정으로 2028.12.31까지 연장)' },
    it: { id: 'it', label: 'IT·프리랜서', short: 'IT·프리랜서' },
    retail: { id: 'retail', label: '소매·쇼핑몰', short: '소매·쇼핑몰' },
    clinic: { id: 'clinic', label: '병원·에스테틱', short: '병원·에스테틱' }
  };

  var CARS = {
    none: { id: 'none', label: '차량 없음', short: '없음', ok: false },
    compact: { id: 'compact', label: '경차(1,000cc 이하)', short: '경차', ok: true },
    commercial: { id: 'commercial', label: '화물차·9인승 이상 승용차', short: '화물·승합', ok: true },
    passenger: { id: 'passenger', label: '비영업용 소형승용차', short: '소형승용차', ok: false }
  };

  var PERIODS = {
    '1-1': { id: '1-1', label: '1기 예정 (1~3월)', month: 4, day: 25, yearAdd: 0 },
    '1-2': { id: '1-2', label: '1기 확정 (4~6월)', month: 7, day: 25, yearAdd: 0 },
    '2-1': { id: '2-1', label: '2기 예정 (7~9월)', month: 10, day: 25, yearAdd: 0 },
    '2-2': { id: '2-2', label: '2기 확정 (10~12월)', month: 1, day: 25, yearAdd: 1 }
  };

  var LEVEL_LABEL = { ok: '공제 정상', warn: '확인 필요', bad: '불공제 적발', urgent: '부당공제 고위험' };
  var LEVEL_LABEL_SIMPLE = { ok: '공제 정상', warn: '확인 필요', bad: '공제 상실', urgent: '부당공제 고위험' };

  /* ── 프리셋 5종 ── */
  var PRESETS = [
    {
      id: 'it-freelance', label: 'IT 프리랜서 1인 사업자', sub: '접대비·승용차·간이매입',
      note: '일반과세 IT 프리랜서가 2기 예정분을 이미 신고한 상태 — 접대비, 대표 승용차 유지비, 간이과세자(발급면제) 세금계산서, 간이영수증이 섞여 있습니다',
      profile: { vatType: 'general', industry: 'it', carType: 'passenger' },
      settings: { period: '2-1', filed: true, fraud: false, tableStatus: 'ok', smallBiz: false },
      purchases: [
        { name: 'AWS · 클라우드 사용료', supply: 500000, vat: 50000, evidence: 'card', category: 'other', seller: 'general' },
        { name: '○○스튜디오 · 브랜드 로고 디자인', supply: 1000000, vat: 100000, evidence: 'invoice', category: 'other', seller: 'general' },
        { name: '수완 ○○갈비 · 거래처 저녁 식사', supply: 300000, vat: 30000, evidence: 'card', category: 'entertain', seller: 'general' },
        { name: '○○주유소 · 대표 승용차 주유', supply: 200000, vat: 20000, evidence: 'card', category: 'car', seller: 'general' },
        { name: '○○정비 · 대표 승용차 정비', supply: 300000, vat: 30000, evidence: 'card', category: 'car', seller: 'general' },
        { name: '○○사무용품 · 소모품 구입', supply: 80000, vat: 8000, evidence: 'simple', category: 'supplies', seller: 'general' },
        { name: '○○인쇄소 · 로고 인쇄물', supply: 200000, vat: 20000, evidence: 'invoice', category: 'supplies', seller: 'simple_exempt' },
        { name: '○○통신사 · 휴대폰 요금', supply: 60000, vat: 6000, evidence: 'cash', category: 'other', seller: 'general' }
      ]
    },
    {
      id: 'cafe', label: '카페·음식점 사장님', sub: '면세농산물 의제매입·간이영수증',
      note: '일반과세 카페 사장님 — 면세농산물 의제매입세액(9/109)과 화물차 주유는 공제, 접대비와 간이영수증은 불공제입니다',
      profile: { vatType: 'general', industry: 'food', carType: 'commercial' },
      settings: { period: '2-2', filed: false, fraud: false, tableStatus: 'ok', smallBiz: false },
      purchases: [
        { name: '○○농산물 도매 · 국내산 채소·쌀', supply: 1500000, vat: 0, evidence: 'card', category: 'farm', seller: 'general' },
        { name: '○○청과 · 국내산 과일', supply: 500000, vat: 0, evidence: 'card', category: 'farm', seller: 'general' },
        { name: '○○식자재 · 수입 원두·우유', supply: 800000, vat: 80000, evidence: 'invoice', category: 'other', seller: 'general' },
        { name: '○○부동산 · 매장 임차료', supply: 1000000, vat: 100000, evidence: 'invoice', category: 'rent', seller: 'general' },
        { name: '○○주방용품 · 제빙기 수리', supply: 300000, vat: 30000, evidence: 'card', category: 'supplies', seller: 'general' },
        { name: '○○유통 · 테이크아웃 컵·빨대', supply: 200000, vat: 20000, evidence: 'invoice', category: 'supplies', seller: 'general' },
        { name: '○○식당 · 거래처 회식', supply: 150000, vat: 15000, evidence: 'card', category: 'entertain', seller: 'general' },
        { name: '○○잡화점 · 청소용품', supply: 40000, vat: 4000, evidence: 'simple', category: 'supplies', seller: 'general' },
        { name: '○○주유소 · 배달용 화물차 주유', supply: 200000, vat: 20000, evidence: 'card', category: 'car', seller: 'general' },
        { name: '○○김밥 · 직원 점심 식대', supply: 100000, vat: 10000, evidence: 'card', category: 'meal', seller: 'general' }
      ]
    },
    {
      id: 'shop', label: '쇼핑몰 초기 사업자', sub: '합계표 누락·승용차·접대비',
      note: '일반과세 쇼핑몰 첫 신고 — 매입처별 세금계산서합계표를 빠뜨린 상태에서 세금계산서 매입분이 통째로 불공제되고, 접대비·간이매입·승용차가 섞여 있습니다',
      profile: { vatType: 'general', industry: 'retail', carType: 'passenger' },
      settings: { period: '2-2', filed: false, fraud: false, tableStatus: 'missing', smallBiz: false },
      purchases: [
        { name: '○○의류공급 · 사입 의류(가을 신상)', supply: 3000000, vat: 300000, evidence: 'invoice', category: 'other', seller: 'general' },
        { name: '○○물류 · 3PL 택배비', supply: 500000, vat: 50000, evidence: 'invoice', category: 'other', seller: 'general' },
        { name: '○○광고 · 메타·인스타 광고비', supply: 1000000, vat: 100000, evidence: 'card', category: 'ad', seller: 'general' },
        { name: '○○포장재 · 택배 박스·봉투', supply: 300000, vat: 30000, evidence: 'card', category: 'supplies', seller: 'general' },
        { name: '○○창고 · 물류창고 임차료', supply: 400000, vat: 40000, evidence: 'card', category: 'rent', seller: 'general' },
        { name: '○○유통 · 거래처 명절 선물', supply: 200000, vat: 20000, evidence: 'card', category: 'entertain', seller: 'general' },
        { name: '○○사입처 · 동대문 사입(간이 발급면제)', supply: 400000, vat: 40000, evidence: 'invoice', category: 'other', seller: 'simple_exempt' },
        { name: '○○주유소 · 대표 승용차 주유', supply: 150000, vat: 15000, evidence: 'card', category: 'car', seller: 'general' }
      ]
    },
    {
      id: 'clinic-clean', label: '에스테틱 클리닉 (정상)', sub: '경차 공제·리스크 0',
      note: '일반과세 에스테틱 — 모든 매입이 적격증빙과 공제 요건을 갖췄고, 경차 주유도 공제 대상입니다',
      profile: { vatType: 'general', industry: 'clinic', carType: 'compact' },
      settings: { period: '2-2', filed: false, fraud: false, tableStatus: 'ok', smallBiz: false },
      purchases: [
        { name: '○○메디컬 · 시술 키트', supply: 800000, vat: 80000, evidence: 'invoice', category: 'supplies', seller: 'general' },
        { name: '○○코스메틱 · 스킨케어 제품 매입', supply: 1200000, vat: 120000, evidence: 'invoice', category: 'other', seller: 'general' },
        { name: '○○빌딩 · 상가 임차료', supply: 1500000, vat: 150000, evidence: 'invoice', category: 'rent', seller: 'general' },
        { name: '○○광고 · 블로그·검색 광고', supply: 300000, vat: 30000, evidence: 'card', category: 'ad', seller: 'general' },
        { name: '○○주유소 · 경차 주유', supply: 100000, vat: 10000, evidence: 'card', category: 'car', seller: 'general' },
        { name: '○○세탁 · 시술 가운·수건 세탁', supply: 100000, vat: 10000, evidence: 'card', category: 'supplies', seller: 'general' },
        { name: '○○정수기 · 정수기 렌탈료', supply: 50000, vat: 5000, evidence: 'card', category: 'other', seller: 'general' }
      ]
    },
    {
      id: 'simple-cafe', label: '간이과세 카페', sub: '공급대가 0.5% 공제',
      note: '간이과세 카페 — 매입세액 공제 대신 적격증빙 수취분 공급대가의 0.5%만 공제되고, 면세농산물 의제매입세액은 배제됩니다',
      profile: { vatType: 'simple', industry: 'food', carType: 'none' },
      settings: { period: '2-2', filed: false, fraud: false, tableStatus: 'ok', smallBiz: false },
      purchases: [
        { name: '○○농산물 도매 · 국내산 채소', supply: 1000000, vat: 0, evidence: 'card', category: 'farm', seller: 'general' },
        { name: '○○식자재 · 원두·우유', supply: 400000, vat: 40000, evidence: 'invoice', category: 'other', seller: 'general' },
        { name: '○○부동산 · 매장 임차료', supply: 500000, vat: 50000, evidence: 'invoice', category: 'rent', seller: 'general' },
        { name: '○○유통 · 컵·빨대', supply: 200000, vat: 20000, evidence: 'card', category: 'supplies', seller: 'general' },
        { name: '○○잡화점 · 청소용품', supply: 50000, vat: 5000, evidence: 'simple', category: 'supplies', seller: 'general' },
        { name: '○○식당 · 거래처 회식', supply: 100000, vat: 10000, evidence: 'card', category: 'entertain', seller: 'general' }
      ]
    }
  ];

  /* ── 숫자·날짜 유틸 ── */
  function num(v, d) {
    if (v === null || v === undefined || v === '') return d === undefined ? 0 : d;
    var n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[,\s원]/g, ''));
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
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function parseISO(s) {
    if (!s) return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s).trim());
    if (!m) return null;
    var dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (isNaN(dt.getTime())) return null;
    if (dt.getUTCMonth() !== +m[2] - 1 || dt.getUTCDate() !== +m[3]) return null;
    return dt;
  }
  function dateToISO(d) {
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }
  function addDays(iso, n) {
    var d = parseISO(iso);
    if (!d) return '';
    d.setUTCDate(d.getUTCDate() + num(n));
    return dateToISO(d);
  }
  function daysBetween(a, b) {
    var da = parseISO(a), db = parseISO(b);
    if (!da || !db) return 0;
    return Math.round((db.getTime() - da.getTime()) / 86400000);
  }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function periodDue(periodId, today) {
    var p = PERIODS[periodId] || PERIODS['2-2'];
    var y = parseInt(String(today || todayISO()).slice(0, 4), 10);
    if (!isFinite(y)) y = 2026;
    return (y + p.yearAdd) + '-' + pad2(p.month) + '-' + pad2(p.day);
  }
  function periodLabel(periodId, today) {
    var p = PERIODS[periodId] || PERIODS['2-2'];
    var y = parseInt(String(today || todayISO()).slice(0, 4), 10);
    return y + '년 ' + p.label;
  }

  /* ── 정규화 ── */
  function normPurchase(p) {
    var src = p || {};
    var supply = round(num(src.supply));
    var category = CATEGORIES[src.category] ? src.category : 'other';
    var evidence = EVIDENCE[src.evidence] ? src.evidence : 'invoice';
    var seller = SELLERS[src.seller] ? src.seller : 'general';
    var vatRaw = src.vat;
    var vat;
    if (vatRaw === null || vatRaw === undefined || vatRaw === '') {
      vat = category === 'farm' ? 0 : Math.round(supply * 0.1);
    } else {
      vat = round(num(vatRaw));
    }
    return {
      name: src.name == null ? '' : String(src.name).slice(0, 120),
      supply: supply, vat: vat,
      evidence: evidence, category: category, seller: seller
    };
  }
  function normalize(input) {
    var src = input || {};
    var p = src.profile || {};
    var s = src.settings || {};
    return {
      preset: src.preset || null,
      today: src.today || todayISO(),
      profile: {
        vatType: p.vatType === 'simple' ? 'simple' : 'general',
        industry: INDUSTRIES[p.industry] ? p.industry : 'food',
        carType: CARS[p.carType] ? p.carType : 'none'
      },
      settings: {
        period: PERIODS[s.period] ? s.period : '2-2',
        filed: !!s.filed,
        fraud: !!s.fraud,
        smallBiz: !!s.smallBiz,
        tableStatus: s.tableStatus === 'missing' ? 'missing' : 'ok'
      },
      purchases: (src.purchases || []).map(normPurchase).filter(function (x) {
        return x.supply !== 0 || x.vat !== 0 || x.name !== '';
      })
    };
  }

  function presetInput(id, today) {
    var pr = null;
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) pr = PRESETS[i];
    if (!pr) return null;
    var out = {
      preset: pr.id,
      today: today || todayISO(),
      profile: { vatType: pr.profile.vatType, industry: pr.profile.industry, carType: pr.profile.carType },
      settings: {
        period: pr.settings.period, filed: pr.settings.filed, fraud: pr.settings.fraud,
        smallBiz: pr.settings.smallBiz, tableStatus: pr.settings.tableStatus
      },
      purchases: pr.purchases.map(function (x) {
        return { name: x.name, supply: x.supply, vat: x.vat, evidence: x.evidence, category: x.category, seller: x.seller };
      })
    };
    return out;
  }
  function presetById(id) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) return PRESETS[i];
    return null;
  }

  /* ── 항목 판정 ── */
  var DENY_PRIORITY = ['entertain', 'car', 'seller', 'evidence', 'table'];

  function mainDenyGroup(groups) {
    for (var i = 0; i < DENY_PRIORITY.length; i++) {
      if (groups.indexOf(DENY_PRIORITY[i]) >= 0) return DENY_PRIORITY[i];
    }
    return null;
  }

  function evaluateItem(p, idx, profile, settings, mode) {
    var evId = p.evidence, catId = p.category, sellerId = p.seller;
    var ev = EVIDENCE[evId], cat = CATEGORIES[catId], seller = SELLERS[sellerId];
    var supply = p.supply, vat = p.vat;
    var reasons = [], denyGroups = [];
    var denied = false;

    /* 1) 증빙 */
    if (evId === 'simple' || evId === 'none') {
      denied = true; denyGroups.push('evidence');
      reasons.push({
        level: 'bad', code: 'evidence',
        text: evId === 'simple'
          ? '간이영수증은 적격증빙이 아니어서 매입세액 공제 불가 (부가가치세법 제39조 제1항 제2호)'
          : '증빙이 없어 매입세액 공제 불가 (부가가치세법 제39조 제1항 제2호)'
      });
    }

    /* 2) 거래처 유형 — 간이과세자 발급면제 */
    if (sellerId === 'simple_exempt') {
      denied = true; denyGroups.push('seller');
      reasons.push({
        level: 'bad', code: 'seller',
        text: evId === 'invoice'
          ? '세금계산서 발급의무가 없는 간이과세자(직전연도 공급대가 4,800만 원 미만)의 세금계산서 → 매입세액 불공제 (부가가치세법 제36조 제1항 제2호)'
          : '영수증 발급 간이과세자의 카드전표·현금영수증 → 매입세액 공제 제외 (부가가치세법 제46조 제3항)'
      });
    }

    /* 3) 지출 성격 */
    if (catId === 'entertain') {
      denied = true; denyGroups.push('entertain');
      reasons.push({ level: 'bad', code: 'entertain', text: '접대비(기업업무추진비) 매입세액 불공제 (부가가치세법 제39조 제1항 제6호)' });
    }
    if (catId === 'car') {
      if (profile.carType === 'passenger') {
        denied = true; denyGroups.push('car');
        reasons.push({ level: 'bad', code: 'car', text: '비영업용 소형승용차(개별소비세 과세대상) 구입·임차·유지 매입세액 불공제 (부가가치세법 제39조 제1항 제5호)' });
      } else if (profile.carType === 'compact') {
        reasons.push({ level: 'ok', code: 'car_ok', text: '1,000cc 이하 경형자동차 — 공제 대상 (개별소비세법 제1조 제2항 제3호 나목 단서)' });
      } else if (profile.carType === 'commercial') {
        reasons.push({ level: 'ok', code: 'car_ok', text: '화물자동차·9인승 이상 승용자동차 — 공제 대상 (부가가치세법 제39조 제1항 제5호)' });
      } else {
        denied = true; denyGroups.push('car');
        reasons.push({ level: 'bad', code: 'car', text: '차량 보유 유형이 없음 — 사업용 차량(경차·화물·9인승 이상)으로 등록된 차량인지 확인해야 공제됩니다' });
      }
    }
    if (catId === 'meal') {
      reasons.push({ level: 'ok', code: 'meal_note', text: '직원 급식·일반 식사는 공제 가능 — 거래처·클라이언트와의 식사는 접대비로 분류해야 불공제입니다' });
    }
    if (catId === 'ad') {
      reasons.push({ level: 'ok', code: 'ad_note', text: '불특정 다수를 대상으로 한 광고선전비는 공제 — 특정 거래처에 지급한 판촉·사례금은 접대비로 분류합니다' });
    }
    if (catId === 'rent') {
      reasons.push({ level: 'ok', code: 'rent_note', text: '사업용 임차료는 공제 — 주거용·면세 임대차는 공제 대상이 아닙니다' });
    }

    /* 4) 합계표 */
    if (settings.tableStatus !== 'ok' && evId === 'invoice' && !denied) {
      denied = true; denyGroups.push('table');
      reasons.push({ level: 'bad', code: 'table', text: '매입처별 세금계산서합계표 미제출·불성실 → 세금계산서 매입세액 불공제 (부가가치세법 제39조 제1항 제1호)' });
    }

    /* 5) 증빙불비 가산세 (3만 원 초과 + 적격증빙 아님) */
    var evidencePenalty = 0;
    if ((evId === 'simple' || evId === 'none') && (supply + vat) > RATE.EVIDENCE_LIMIT) {
      if (settings.smallBiz) {
        reasons.push({ level: 'warn', code: 'evidence_exempt', text: '소규모사업자·신규 개업은 증빙불비 가산세 2% 면제 (소득세법 시행령 제147조)' });
      } else {
        evidencePenalty = Math.round((supply + vat) * RATE.EVIDENCE_PENALTY);
        reasons.push({ level: 'bad', code: 'evidence_penalty', text: '3만 원 초과 거래 적격증빙 미수취 — 증빙불비 가산세 2% ' + fmt(evidencePenalty) + '원 (소득세법 제81조의6)' });
      }
    }

    /* 6) 면세농산물 — 의제매입세액 */
    var deemedVat = 0;
    var farmExcluded = false;
    if (catId === 'farm') {
      var evidenceOk = (evId === 'invoice' || evId === 'card' || evId === 'cash');
      if (mode === 'general' && profile.industry === 'food' && evidenceOk) {
        var ind = INDUSTRIES.food;
        deemedVat = Math.round(supply * ind.deemed[0] / ind.deemed[1]);
        reasons.push({ level: 'ok', code: 'farm_deemed', text: '면세농산물 의제매입세액 ' + fmt(deemedVat) + '원 공제 가능 — ' + ind.deemedNote + ' (부가가치세법 제42조 제1항)' });
        reasons.push({ level: 'ok', code: 'farm_deemed_note', text: '계산서·카드전표·매입자발행계산서 수취분만 대상, 의제매입세액 공제신고서 제출 필요 (제42조 제2항). 공제한도는 관련 과세표준 × 한도율(1억 원 이하 75%) × 공제율' });
      } else if (mode === 'simple') {
        farmExcluded = true;
        reasons.push({ level: 'warn', code: 'farm_excluded', text: '간이과세자는 의제매입세액 공제 배제 (2021.7.1 이후 공급분)' });
      } else if (profile.industry === 'food' && !evidenceOk) {
        farmExcluded = true;
        reasons.push({ level: 'bad', code: 'farm_excluded', text: '적격증빙(계산서·카드전표·현금영수증)이 없어 의제매입세액 공제 불가 (부가가치세법 제42조 제2항)' });
      } else {
        farmExcluded = true;
        reasons.push({ level: 'warn', code: 'farm_excluded', text: '음식점업 외 업종 — 면세농산물을 원재료로 한 과세 공급 요건을 충족할 때만 의제매입세액 공제 대상 (부가가치세법 제42조 제1항)' });
      }
    }

    /* 7) 금액 계산 */
    var deductibleVat = 0, deniedVat = 0, credit = 0;
    if (mode === 'simple') {
      if (catId === 'farm') {
        deductibleVat = 0; deniedVat = 0; credit = 0;
      } else if (!denied) {
        credit = Math.round((supply + vat) * RATE.SIMPLE_CREDIT);
        deductibleVat = credit; deniedVat = 0;
      } else {
        deniedVat = Math.round((supply + vat) * RATE.SIMPLE_CREDIT);
        deductibleVat = 0; credit = 0;
      }
    } else {
      if (catId === 'farm') {
        deductibleVat = 0; deniedVat = vat; credit = deemedVat;
      } else if (denied) {
        deductibleVat = 0; deniedVat = vat; credit = 0;
      } else {
        deductibleVat = vat; deniedVat = 0; credit = vat;
      }
    }

    var lvl = 'ok';
    for (var i = 0; i < reasons.length; i++) {
      if (reasons[i].level === 'bad') { lvl = 'bad'; break; }
      if (reasons[i].level === 'warn' && lvl === 'ok') lvl = 'warn';
    }

    var noteTexts = reasons.filter(function (r) { return r.code !== 'evidence' && r.code !== 'seller' && r.code !== 'entertain' && r.code !== 'car' && r.code !== 'table' && r.code !== 'evidence_penalty' && r.code !== 'farm_deemed'; });
    return {
      idx: idx + 1, name: p.name,
      supply: supply, vat: vat,
      evidence: evId, evidenceLabel: ev.label, evidenceShort: ev.short,
      category: catId, categoryLabel: cat.label, categoryShort: cat.short,
      seller: sellerId, sellerLabel: seller.label, sellerShort: seller.short,
      denied: denied,
      denyGroups: denyGroups,
      denyGroup: mainDenyGroup(denyGroups),
      farmExcluded: farmExcluded,
      deductibleVat: deductibleVat, deniedVat: deniedVat, deemedVat: deemedVat, credit: credit,
      evidencePenalty: evidencePenalty,
      level: lvl,
      reasons: reasons,
      note: noteTexts.map(function (r) { return r.text; }).join(' ')
    };
  }

  /* ── 전체 계산 ── */
  function compute(rawInput) {
    var input = normalize(rawInput);
    var profile = input.profile, settings = input.settings;
    var mode = profile.vatType === 'simple' ? 'simple' : 'general';
    var today = input.today;

    var due = periodDue(settings.period, today);
    var overdue = settings.filed && today > due;
    var lateDays = overdue ? daysBetween(due, today) : 0;

    var items = [];
    var invoiceSupply = 0, supplySum = 0, vatSum = 0;
    for (var i = 0; i < input.purchases.length; i++) {
      var it = evaluateItem(input.purchases[i], i, profile, settings, mode);
      items.push(it);
      supplySum += it.supply; vatSum += it.vat;
      if (it.evidence === 'invoice') invoiceSupply += it.supply;
    }

    var t = {
      count: items.length, supply: supplySum, vat: vatSum,
      credit: 0, deductibleVat: 0, deemedVat: 0, deniedVat: 0, deniedCount: 0,
      evidencePenalty: 0, invoiceSupply: invoiceSupply, tablePenalty: 0,
      underRate: settings.fraud ? RATE.UNDER_REPORT_FRAUD : RATE.UNDER_REPORT,
      underPenalty: 0, lateDays: lateDays, latePenalty: 0, totalPenalty: 0,
      cautionCount: 0, deniedGroups: {}
    };
    for (var k = 0; k < items.length; k++) {
      var x = items[k];
      t.credit += x.credit; t.deductibleVat += x.deductibleVat; t.deemedVat += x.deemedVat;
      t.deniedVat += x.deniedVat; t.evidencePenalty += x.evidencePenalty;
      if (x.deniedVat > 0) t.deniedCount++;
      if (x.level === 'warn') t.cautionCount++;
      if (x.deniedVat > 0 && x.denyGroup) {
        if (!t.deniedGroups[x.denyGroup]) t.deniedGroups[x.denyGroup] = { amount: 0, count: 0 };
        t.deniedGroups[x.denyGroup].amount += x.deniedVat;
        t.deniedGroups[x.denyGroup].count++;
      }
    }
    t.tablePenalty = settings.tableStatus === 'missing' ? Math.round(invoiceSupply * RATE.TABLE_PENALTY) : 0;
    t.underPenalty = Math.round(t.deniedVat * t.underRate);
    t.latePenalty = Math.round(t.deniedVat * RATE.LATE_DAILY * lateDays);
    t.totalPenalty = t.evidencePenalty + t.tablePenalty + t.underPenalty + t.latePenalty;

    var sumOk = mode === 'general' ? (t.deductibleVat + t.deniedVat === t.vat) : true;

    return {
      mode: mode,
      today: today,
      profile: profile, settings: settings,
      profileLabels: {
        vatType: profile.vatType === 'simple' ? '간이과세자' : '일반과세자',
        industry: INDUSTRIES[profile.industry].label,
        carType: CARS[profile.carType].label
      },
      period: {
        id: settings.period, label: periodLabel(settings.period, today), due: due,
        filed: settings.filed, overdue: overdue, lateDays: lateDays
      },
      items: items,
      totals: t,
      check: { ok: sumOk, note: mode === 'general' ? '공제 가능 매입세액 + 불공제 매입세액 = 총 매입세액' : '간이과세자는 매입세액 공제 대신 공급대가의 0.5%를 공제합니다' }
    };
  }

  /* ── 판정·진단 ── */
  function judge(res) {
    var t = res.totals, s = res.settings, mode = res.mode;
    var labels = mode === 'simple' ? LEVEL_LABEL_SIMPLE : LEVEL_LABEL;
    var level;
    if (t.deniedVat > 0) level = s.fraud ? 'urgent' : 'bad';
    else if (t.totalPenalty > 0 || t.cautionCount > 0) level = 'warn';
    else level = 'ok';

    var f = [], g = t.deniedGroups;
    function grp(key) { return g[key] || { amount: 0, count: 0 }; }

    if (t.deniedVat > 0) {
      f.push({
        key: 'denied', level: 'bad',
        text: (mode === 'simple' ? '공제 상실 ' : '불공제 적발 ') + fmt(t.deniedVat) + '원 — ' + t.deniedCount + '건',
        detail: '항목별 사유는 매입 판정표와 체크리스트에 있습니다', amount: t.deniedVat
      });
    }
    if (grp('entertain').amount > 0) f.push({
      key: 'entertain', level: 'bad',
      text: '접대비 매입세액 ' + fmt(grp('entertain').amount) + '원 불공제 — 거래처 식사·선물',
      detail: '부가가치세법 제39조 제1항 제6호 · ' + grp('entertain').count + '건', amount: grp('entertain').amount
    });
    if (grp('car').amount > 0) f.push({
      key: 'car', level: 'bad',
      text: '비영업용 소형승용차 유지비 ' + fmt(grp('car').amount) + '원 불공제',
      detail: '부가가치세법 제39조 제1항 제5호 · 개별소비세법 제1조 제2항 제3호 · ' + grp('car').count + '건', amount: grp('car').amount
    });
    if (grp('seller').amount > 0) f.push({
      key: 'seller', level: 'bad',
      text: '간이과세자(세금계산서 발급면제) 매입 ' + fmt(grp('seller').amount) + '원 불공제',
      detail: '부가가치세법 제36조 제1항 제2호·제46조 제3항 · ' + grp('seller').count + '건', amount: grp('seller').amount
    });
    if (grp('evidence').amount > 0) f.push({
      key: 'evidence', level: 'bad',
      text: '간이영수증·무증빙 매입 ' + fmt(grp('evidence').amount) + '원 불공제',
      detail: '적격증빙 아님 — 부가가치세법 제39조 제1항 제2호 · ' + grp('evidence').count + '건', amount: grp('evidence').amount
    });
    if (grp('table').amount > 0) f.push({
      key: 'table', level: 'bad',
      text: '매입처별 세금계산서합계표 미제출·불성실 — 세금계산서 매입세액 ' + fmt(grp('table').amount) + '원 불공제',
      detail: '부가가치세법 제39조 제1항 제1호 · ' + grp('table').count + '건', amount: grp('table').amount
    });
    if (t.evidencePenalty > 0) f.push({
      key: 'evidence_penalty', level: 'bad',
      text: '증빙불비 가산세 2% ' + fmt(t.evidencePenalty) + '원 — 3만 원 초과 간이영수증·무증빙',
      detail: '소득세법 제81조의6 · 종합소득세에 가산 · 신고 전 적격증빙을 보완하면 0원', amount: t.evidencePenalty
    });
    if (t.tablePenalty > 0) f.push({
      key: 'table_penalty', level: 'bad',
      text: '매입처별 세금계산서합계표 불성실 가산세 0.5% ' + fmt(t.tablePenalty) + '원',
      detail: '부가가치세법 제60조 제7항 · 세금계산서 공급가액 ' + fmt(t.invoiceSupply) + '원 기준', amount: t.tablePenalty
    });
    if (t.deniedVat > 0 && t.underPenalty > 0) f.push({
      key: 'underreport', level: s.fraud ? 'urgent' : 'bad',
      text: '과소신고 가산세 ' + (s.fraud ? '40%' : '10%') + ' ' + fmt(t.underPenalty) + '원 — 불공제분을 그대로 공제신고한 경우',
      detail: '국세기본법 제47조의3 제1항' + (s.fraud ? ' · 부정행위 40%' : ' · 일반 과소신고 10%'), amount: t.underPenalty
    });
    if (t.latePenalty > 0) f.push({
      key: 'late', level: 'bad',
      text: '납부지연 가산세 ' + fmt(t.latePenalty) + '원 — 신고기한 경과 ' + t.lateDays + '일 × 0.022%',
      detail: '국세기본법 제47조의4 제1항 제1호 · 기한 ' + res.period.due + ' · 기준일 ' + res.today, amount: t.latePenalty
    });
    if (s.fraud && t.deniedVat > 0) f.push({
      key: 'fraud', level: 'urgent',
      text: '부정행위 신고 — 과소신고 가산세 40% 적용',
      detail: '국세기본법 제47조의3 제1항 · 가공·위장 세금계산서는 부가가치세법 제60조 제3항 가산세(4%·2%)와 조세범 처벌 대상이 별도로 붙습니다', amount: 0
    });
    if (mode === 'simple') f.push({
      key: 'simple_mode', level: 'ok',
      text: '간이과세자 — 매입세액 공제 대신 적격증빙 수취분 공급대가의 0.5%를 납부세액에서 차감합니다',
      detail: '부가가치세법 제63조 제3항 제1호 · 환급 없음 · 직전연도 공급대가 4,800만 원 이상이면 세금계산서 발급의무(제36조), 1억 400만 원 이상이면 일반과세자 전환(제61조)', amount: 0
    });
    if (t.deemedVat > 0) f.push({
      key: 'farm_deemed', level: 'ok',
      text: '면세농산물 의제매입세액 ' + fmt(t.deemedVat) + '원 공제 가능 — 음식점 개인사업자 9/109',
      detail: '부가가치세법 제42조 제1항 · 과세표준 2억 원 이하 개인 음식점업 우대공제율(2026년 개정으로 2028.12.31까지 연장) · 공제신고서·계산서합계표 제출 필요', amount: t.deemedVat
    });
    var farmExc = res.items.filter(function (it) { return it.farmExcluded; });
    if (farmExc.length) f.push({
      key: 'farm_excluded', level: 'warn',
      text: '면세농산물 의제매입세액 공제 배제 — ' + farmExc.length + '건 (' + fmt(farmExc.reduce(function (a, b) { return a + b.supply; }, 0)) + '원)',
      detail: '업종·과세유형·증빙 요건 미충족 — 항목별 사유는 판정표 참조', amount: 0
    });
    if (s.smallBiz) f.push({
      key: 'smallbiz', level: 'ok',
      text: '소규모사업자(직전연도 수입 4,800만 원 미만)·신규 개업 — 증빙불비 가산세 2% 면제',
      detail: '소득세법 시행령 제147조 · 적격증빙 미수취에 따른 소득세상 불이익은 별도 확인', amount: 0
    });
    if (res.profile.industry === 'clinic') f.push({
      key: 'clinic', level: 'ok',
      text: '병원 진료(의료보건 용역)는 부가가치세 면세사업 — 에스테틱(과세)과 겸영하면 공통매입세액 안분계산이 필요합니다',
      detail: '부가가치세법 제40조 · 면세 매출에 직접 사용된 매입세액은 불공제(제39조 제1항 제7호)', amount: 0
    });
    if (t.credit > 0 && mode === 'general' && t.deductibleVat > 0) f.push({
      key: 'deductible', level: 'ok',
      text: '공제 가능 매입세액 ' + fmt(t.deductibleVat) + '원' + (t.deemedVat > 0 ? ' (+ 의제매입세액 ' + fmt(t.deemedVat) + '원)' : ''),
      detail: '적격증빙·사업 관련성 충족 ' + res.items.filter(function (it) { return it.deductibleVat > 0; }).length + '건', amount: t.deductibleVat
    });
    if (level === 'ok') f.push({
      key: 'clean', level: 'ok',
      text: '불공제·가산세 리스크 없음 — 모든 매입이 공제 요건을 충족했습니다',
      detail: '신고 전 최종 확인은 홈택스와 관할 세무사 기준으로 진행하세요', amount: 0
    });
    if (!res.period.filed) f.push({
      key: 'prefiling', level: 'ok',
      text: '신고 전 점검 모드 — 신고기한 ' + res.period.due + '까지 정정하면 과소신고·납부지연 가산세는 0원',
      detail: '이미 신고했다면 설정에서 ‘이미 신고 완료’를 체크해 납부지연 가산세를 반영하세요', amount: 0
    });

    var titles = {
      ok: '불공제·가산세 리스크가 없습니다',
      warn: '확인 필요 — 노출 가산세 ' + fmt(t.totalPenalty) + '원',
      bad: mode === 'simple'
        ? '공제 상실 ' + fmt(t.deniedVat) + '원 — 적격증빙 보완이 필요합니다'
        : '불공제 ' + fmt(t.deniedVat) + '원 적발 — 신고 전 정정이 필요합니다',
      urgent: '부당공제 고위험 — 가산세 40% 적용 대상'
    };
    var first = f.filter(function (x) { return x.level !== 'ok'; })[0];

    return {
      level: level, label: labels[level], titles: titles,
      title: titles[level],
      sub: first ? first.text : '모든 매입이 공제 요건을 충족했습니다',
      findings: f
    };
  }

  /* ── 세무사 전달용 소명·보완 체크리스트 ── */
  function checklist(res) {
    var out = [];
    var mode = res.mode;
    res.items.forEach(function (it) {
      var tag = '[' + it.idx + '] ' + (it.name || '거래처') ;
      if (it.denyGroup === 'entertain') {
        out.push({ group: '공제 제외', text: tag + ' — 접대비 ' + fmt(it.deniedVat || it.vat) + '원: 매입세액에서 빼고 소득세법 제35조 한도 내 접대비로 처리' });
      } else if (it.denyGroup === 'car') {
        out.push({ group: '공제 제외', text: tag + ' — ' + fmt(it.deniedVat || it.vat) + '원: 비영업용 소형승용차 불공제. 업무용 경차(1,000cc 이하)·화물차·9인승 이상 승용차로 전환하거나 매입세액 제외' });
      } else if (it.denyGroup === 'seller') {
        out.push({ group: '증빙 보완', text: tag + ' — ' + fmt(it.deniedVat || it.vat) + '원: 간이과세자(세금계산서 발급면제) 매입. 거래처가 세금계산서 발급대상(직전연도 공급대가 4,800만 원 이상)인지 사업자등록증으로 확인하거나 매입세액 제외' });
      } else if (it.denyGroup === 'evidence') {
        out.push({ group: '증빙 보완', text: tag + ' — ' + fmt(it.deniedVat || it.vat) + '원: 간이영수증·무증빙. 세금계산서·카드전표·현금영수증 재발급 요청, 불가하면 매입세액 제외' });
      } else if (it.denyGroup === 'table') {
        out.push({ group: '신고 보완', text: tag + ' — ' + fmt(it.deniedVat) + '원: 매입처별 세금계산서합계표 누락분에 포함된 세금계산서입니다. 합계표를 제출하면 불공제가 해소됩니다' });
      }
      if (it.evidencePenalty > 0) {
        out.push({ group: '증빙 보완', text: tag + ' — 공급대가 ' + fmt(it.supply + it.vat) + '원: 증빙불비 가산세 2% ' + fmt(it.evidencePenalty) + '원 — 적격증빙 보완 또는 종합소득세 신고 시 영수증수취명세서 반영' });
      }
      if (it.deemedVat > 0) {
        out.push({ group: '의제매입세액', text: tag + ' — 면세농산물 ' + fmt(it.supply) + '원: 의제매입세액 ' + fmt(it.deemedVat) + '원 — 의제매입세액공제신고서와 계산서합계표·카드전표 수령명세서 제출' });
      }
    });
    if (res.settings.tableStatus === 'missing') {
      out.push({ group: '신고 보완', text: '매입처별 세금계산서합계표 제출 여부 확인 — 전자세금계산서 자동반영분과 종이 세금계산서 수기 입력분을 점검하세요(미제출·오류 시 공급가액의 0.5% 가산세)' });
    }
    if (res.settings.filed && res.totals.lateDays > 0) {
      out.push({ group: '신고 보완', text: '이미 신고한 과세기간 — 수정신고 시 과소신고 가산세 10%(부정 40%)와 납부지연 0.022%/일. 기한 후 1개월 이내 수정신고하면 과소신고 가산세의 90% 감면(국세기본법 제48조), 납부지연 가산세는 감면 대상 아님' });
    }
    if (res.settings.fraud) {
      out.push({ group: '신고 보완', text: '부정행위(가공·위장) 신고 여부 — 사실과 다른 세금계산서는 4%·2% 가산세와 조세범 처벌 대상이 별도로 붙습니다. 세무사 상담 후 수정신고 여부를 결정하세요' });
    }
    if (mode === 'simple') {
      out.push({ group: '제도 확인', text: '간이과세자 — 세금계산서·카드전표 수취분 공급대가의 0.5%만 공제됩니다(환급 없음). 직전연도 공급대가 4,800만 원 이상이면 세금계산서 발급의무, 1억 400만 원 이상이면 일반과세자 전환' });
    }
    if (res.profile.industry === 'clinic') {
      out.push({ group: '제도 확인', text: '병원 진료는 면세사업 — 과세(에스테틱)와 겸영하면 공통매입세액 안분계산(부가가치세법 제40조)을 적용했는지 확인' });
    }
    out.push({ group: '최종 확인', text: '홈택스 신고서 매입세액란에서 위 제외 금액을 반영했는지 확인하고, 최종 신고는 관할 세무사·홈택스 기준으로 검증하세요. 이 스캐너는 참고용 시뮬레이션입니다' });
    return out;
  }

  function checklistText(res) {
    var list = checklist(res);
    var L = ['[VatRefund Guard] 세무사 전달용 소명·보완 체크리스트'];
    L.push('과세기간: ' + res.period.label + ' · 신고기한 ' + res.period.due + ' · ' + res.profileLabels.vatType + ' · ' + res.profileLabels.industry);
    L.push('공제 가능 ' + fmt(res.totals.credit) + '원 · 불공제(상실) ' + fmt(res.totals.deniedVat) + '원 · 노출 가산세 ' + fmt(res.totals.totalPenalty) + '원');
    var lastGroup = '';
    list.forEach(function (c) {
      if (c.group !== lastGroup) { L.push(''); L.push('[' + c.group + ']'); lastGroup = c.group; }
      L.push('□ ' + c.text);
    });
    L.push('');
    L.push('※ 참고용 시뮬레이션이며 최종 신고는 관할 세무사·홈택스 기준 확인이 필요합니다');
    return L.join('\n');
  }

  /* ── 요약 텍스트 ── */
  function summaryText(input, res, j) {
    var t = res.totals;
    var L = [];
    L.push('[VatRefund Guard] 부가세 매입세액 불공제·가산세 스캔');
    L.push(res.profileLabels.vatType + ' · ' + res.profileLabels.industry + ' · 차량: ' + res.profileLabels.carType);
    L.push(res.period.label + ' · 신고기한 ' + res.period.due + (res.settings.filed ? ' · 이미 신고' + (t.lateDays > 0 ? ' (기한 후 ' + t.lateDays + '일)' : '') : ' · 신고 전 점검'));
    L.push('매입 ' + t.count + '건 · 공급가액 ' + fmt(t.supply) + '원 · 부가세 ' + fmt(t.vat) + '원');
    L.push('공제 가능 부가세 ' + fmt(t.credit) + '원' + (res.mode === 'general' ? ' (매입세액 ' + fmt(t.deductibleVat) + ' + 의제매입세액 ' + fmt(t.deemedVat) + ')' : ' (공급대가 0.5% 공제)'));
    L.push((res.mode === 'simple' ? '공제 상실 ' : '불공제 적발 ') + fmt(t.deniedVat) + '원 (' + t.deniedCount + '건)');
    L.push('방어한 가산세 추정 ' + fmt(t.totalPenalty) + '원 (증빙불비 ' + fmt(t.evidencePenalty) + ' + 합계표 ' + fmt(t.tablePenalty) + ' + 과소신고 ' + fmt(t.underPenalty) + ' + 납부지연 ' + fmt(t.latePenalty) + ')');
    L.push('판정: ' + j.label + ' — ' + j.title);
    var bads = j.findings.filter(function (f) { return f.level !== 'ok'; });
    if (bads.length) {
      L.push('주요 지적:');
      for (var i = 0; i < bads.length; i++) L.push('- ' + bads[i].text);
    }
    L.push('※ 부가가치세법·국세기본법·소득세법 일반 기준을 참고한 참고용 시뮬레이션이며 세무·법률 자문이 아닙니다. 최종 신고는 관할 세무사·홈택스 기준 확인이 필요합니다');
    return L.join('\n');
  }

  /* ── CSV 내보내기 / 불러오기 ── */
  var CSV_HEADER = ['거래처·내용', '공급가액', '부가세', '증빙유형', '지출구분', '거래처유형'];

  function csvCell(v) {
    var s = v == null ? '' : String(v);
    if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  function csvText(res) {
    var lines = [CSV_HEADER.join(',')];
    res.items.forEach(function (it) {
      lines.push([
        csvCell(it.name), it.supply, it.vat, it.evidenceLabel, it.categoryLabel, it.sellerLabel
      ].join(','));
    });
    return lines.join('\n');
  }
  function csvDetailText(res) {
    var head = ['번호', '거래처·내용', '공급가액', '부가세', '증빙유형', '지출구분', '거래처유형', '판정', '공제가능액', '의제매입세액', '불공제액', '증빙불비가산세', '사유'];
    var lines = [head.join(',')];
    res.items.forEach(function (it) {
      var reason = it.reasons.map(function (r) { return r.text; }).join(' / ');
      lines.push([
        it.idx, csvCell(it.name), it.supply, it.vat, it.evidenceLabel, it.categoryLabel, it.sellerLabel,
        it.level === 'ok' ? '공제' : (it.denied ? '불공제' : '확인'), it.credit, it.deemedVat, it.deniedVat, it.evidencePenalty, csvCell(reason)
      ].join(','));
    });
    return lines.join('\n');
  }

  function keyOf(map, s) {
    var t = String(s == null ? '' : s).trim();
    if (!t) return null;
    if (map[t]) return t;
    var low = t.toLowerCase();
    if (map[low]) return low;
    for (var k in map) {
      if (!Object.prototype.hasOwnProperty.call(map, k)) continue;
      if (map[k].label === t || map[k].short === t) return k;
    }
    return null;
  }
  var EVIDENCE_ALIAS = { '세금계산서': 'invoice', '전자세금계산서': 'invoice', '신용카드': 'card', '카드': 'card', '사업자카드': 'card', '현금': 'cash', '간이': 'simple', '무증빙': 'none', '없음': 'none', '증빙없음': 'none' };
  var CATEGORY_ALIAS = { '차량': 'car', '차량비': 'car', '비품': 'supplies', '소모품': 'supplies', '광고선전': 'ad', '광고': 'ad', '농산물': 'farm', '면세': 'farm' };
  var SELLER_ALIAS = { '일반': 'general', '간이': 'simple_exempt', '간이과세자': 'simple_exempt', '간이(발급)': 'simple_tax', '간이(발급의무)': 'simple_tax', '간이(발급면제)': 'simple_exempt', '발급면제': 'simple_exempt', '발급의무': 'simple_tax', '영수증': 'simple_exempt' };

  function parseCSV(text) {
    var src = String(text == null ? '' : text).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    var firstLine = src.split('\n')[0] || '';
    var delim = (firstLine.indexOf('\t') >= 0 && firstLine.indexOf(',') < 0) ? '\t' : ',';
    var lines = src.split('\n');
    var rows = [], errors = [], warnings = [];
    function splitLine(line) {
      var out = [], cur = '', q = false;
      for (var i = 0; i < line.length; i++) {
        var ch = line.charAt(i);
        if (q) {
          if (ch === '"') { if (line.charAt(i + 1) === '"') { cur += '"'; i++; } else q = false; }
          else cur += ch;
        } else if (ch === '"') q = true;
        else if (ch === delim) { out.push(cur); cur = ''; }
        else cur += ch;
      }
      out.push(cur);
      return out.map(function (x) { return x.trim(); });
    }
    for (var n = 0; n < lines.length; n++) {
      var line = lines[n].trim();
      if (!line) continue;
      var cells = splitLine(line);
      if (n === 0 && /거래처|내용|공급가액|supply|이름/.test(cells[0] || '')) continue;
      if (cells.length < 2) { errors.push((n + 1) + '행: 칸이 너무 적습니다'); continue; }
      var name = (cells[0] || '').slice(0, 120);
      var supplyRaw = (cells[1] || '').replace(/[,\s원]/g, '');
      var supply = Number(supplyRaw);
      if (!isFinite(supply) || supply < 0) { errors.push((n + 1) + '행: 공급가액 ' + (cells[1] || '') + '을(를) 읽을 수 없습니다'); continue; }
      if (!name && supply === 0) continue;
      var vatRaw = (cells[2] || '').replace(/[,\s원]/g, '');
      var vat = vatRaw === '' ? null : Number(vatRaw);
      if (vat !== null && (!isFinite(vat) || vat < 0)) { warnings.push((n + 1) + '행: 부가세를 읽을 수 없어 자동 계산합니다'); vat = null; }

      var evTxt = cells[3] || '', catTxt = cells[4] || '', selTxt = cells[5] || '';
      var ev = keyOf(EVIDENCE, evTxt) || EVIDENCE_ALIAS[evTxt] || null;
      if (!ev && evTxt) { warnings.push((n + 1) + '행: 증빙유형 "' + evTxt + '" → 전자세금계산서로 처리'); ev = 'invoice'; }
      if (!ev) ev = 'invoice';
      var cat = keyOf(CATEGORIES, catTxt) || CATEGORY_ALIAS[catTxt] || null;
      if (!cat && catTxt) { warnings.push((n + 1) + '행: 지출구분 "' + catTxt + '" → 기타로 처리'); cat = 'other'; }
      if (!cat) cat = 'other';
      var sel = keyOf(SELLERS, selTxt) || SELLER_ALIAS[selTxt] || null;
      if (!sel && selTxt) { warnings.push((n + 1) + '행: 거래처유형 "' + selTxt + '" → 일반과세자로 처리'); sel = 'general'; }
      if (!sel) sel = 'general';

      rows.push({ name: name, supply: Math.round(supply), vat: vat, evidence: ev, category: cat, seller: sel });
    }
    return { ok: errors.length === 0, rows: rows, errors: errors, warnings: warnings, count: rows.length };
  }

  var CSV_SAMPLE =
    '거래처·내용,공급가액,부가세,증빙유형,지출구분,거래처유형\n' +
    '○○스튜디오 로고 디자인,1000000,100000,전자세금계산서,기타,일반과세자\n' +
    '수완 ○○갈비 거래처 식사,300000,30000,사업자신용카드,접대비,일반과세자\n' +
    '○○주유소 대표 승용차 주유,200000,20000,사업자신용카드,차량유지비,일반과세자\n' +
    '○○농산물 도매 채소,500000,0,사업자신용카드,면세농산물,일반과세자\n' +
    '○○사무용품 소모품,80000,8000,간이영수증,비품,일반과세자';

  return {
    VERSION: VERSION,
    RATE: RATE, EVIDENCE: EVIDENCE, CATEGORIES: CATEGORIES, SELLERS: SELLERS,
    INDUSTRIES: INDUSTRIES, CARS: CARS, PERIODS: PERIODS,
    LEVEL_LABEL: LEVEL_LABEL, LEVEL_LABEL_SIMPLE: LEVEL_LABEL_SIMPLE,
    PRESETS: PRESETS, CSV_HEADER: CSV_HEADER, CSV_SAMPLE: CSV_SAMPLE,
    num: num, clamp: clamp, fmt: fmt, signed: signed, round: round,
    parseISO: parseISO, dateToISO: dateToISO, addDays: addDays, daysBetween: daysBetween,
    todayISO: todayISO, periodDue: periodDue, periodLabel: periodLabel,
    normalize: normalize, presetInput: presetInput, presetById: presetById,
    compute: compute, judge: judge, checklist: checklist, checklistText: checklistText,
    summaryText: summaryText, csvText: csvText, csvDetailText: csvDetailText, parseCSV: parseCSV
  };
});
