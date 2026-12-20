/* AuctionRight Guard — 부동산 경매 말소기준권리·배당·인수보증금·실투자금 계산 엔진
   브라우저와 QuickJS 양쪽에서 동작하는 순수 로직 (서버 전송 없음)

   기준 (2026-12 현행)
   · 민사집행법 제91조(매각으로 소멸하는 권리), 제102조(배당순위), 제148조(배당요구)
     - 매각으로 소멸하지 않고 매수인이 인수하는 권리: 말소기준권리보다 먼저 설정된 권리
     - 말소기준권리: 근저당권·저당권·압류·가압류·담보가등기·경매개시결정 등 중 설정일이
       가장 빠른 권리. 전세권은 전세권자가 경매를 신청하거나 최선순위에서 배당요구를 한
       경우에만 말소기준권리가 된다(대법원). 가처분·소유권이전청구권가등기·임차권등기는
       말소기준권리가 될 수 없다
   · 주택임대차보호법 제3조(대항력: 인도 + 전입신고, 전입신고 다음 날 0시 취득),
     제3조의2(우선변제권: 대항요건 + 확정일자), 제8조(소액임차인 최우선변제),
     시행령 제10조·제11조 (2023.2.21 시행, 2026.7.1 개정에도 유지)
       - 서울특별시: 보증금 1억 6,500만 원 이하 → 최우선변제 5,500만 원
       - 수도권 과밀억제권역(서울 제외)·세종·용인·화성·김포: 1억 4,500만 원 이하 → 4,800만 원
       - 광역시(과밀억제권역·군 제외)·안산·광주·파주·이천·평택: 8,500만 원 이하 → 2,800만 원
       - 그 밖의 지역: 7,500만 원 이하 → 2,500만 원
       - 최우선변제금은 주택가액의 1/2 한도, 2인 이상 합계가 넘으면 비율로 분할
       - 소액임차인 최우선변제는 경매개시결정 등기 전에 대항요건(인도+전입)을 갖추면 된다
   · 상가건물임대차보호법의 소액임차인 최우선변제는 주택과 기준이 달라 이 도구에서는
     주택(주거용)만 자동 계산한다. 상가·오피스텔·토지는 최우선변제를 적용하지 않는다
   · 지방세법 제11조(취득세율, 2026년 현행)
       - 주택 1주택: 6억 이하 1%, 6억 초과 9억 이하 (취득가액(억)×2/3 − 3)%, 9억 초과 3%
         지방교육세 = 취득세율의 1/10, 농어촌특별세 = 전용 85㎡ 초과만 0.2%
       - 조정대상지역 2주택·비조정 3주택 8% (지방교육세 0.4%, 농특세 85㎡ 초과 0.6%)
       - 조정대상지역 3주택 이상·4주택 이상 12% (지방교육세 0.4%, 농특세 85㎡ 초과 1.0%)
       - 상가·오피스텔·토지 유상취득: 취득세 4% + 지방교육세 0.4% + 농어촌특별세 0.2% = 4.6%

   숫자는 모두 '원' 단위 정수로 반올림해 표시하되, 계산 중에는 소수를 유지한다. */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ARG = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';

  var REGIONS = {
    seoul:   { id: 'seoul',   label: '서울특별시', short: '서울', limit: 165000000, amount: 55000000 },
    capital: { id: 'capital', label: '수도권 과밀억제권역(서울 제외)·세종·용인·화성·김포', short: '과밀억제권역', limit: 145000000, amount: 48000000 },
    metro:   { id: 'metro',   label: '광역시(과밀억제권역·군 제외)·안산·광주·파주·이천·평택', short: '광역시 등', limit: 85000000, amount: 28000000 },
    other:   { id: 'other',   label: '그 밖의 지역', short: '그 밖', limit: 75000000, amount: 25000000 }
  };

  var RIGHT_TYPES = {
    mortgage:       { id: 'mortgage',       label: '근저당권',                 short: '근저당',     basis: true,  claim: 'max' },
    jeodang:        { id: 'jeodang',        label: '저당권',                   short: '저당',       basis: true,  claim: 'claim' },
    auction_apply:  { id: 'auction_apply',  label: '경매개시결정(강제경매)',   short: '경매개시',   basis: true,  claim: 'claim' },
    apryu:          { id: 'apryu',          label: '압류',                     short: '압류',       basis: true,  claim: 'claim' },
    gainsi:         { id: 'gainsi',         label: '가압류',                   short: '가압류',     basis: true,  claim: 'claim' },
    collateral_gad: { id: 'collateral_gad', label: '담보가등기',               short: '담보가등기', basis: true,  claim: 'claim' },
    jeonse:         { id: 'jeonse',         label: '전세권',                   short: '전세권',     basis: 'conditional', claim: 'jeonse' },
    gachibun:       { id: 'gachibun',       label: '가처분',                   short: '가처분',     basis: false, claim: 'claim' },
    transfer_gad:   { id: 'transfer_gad',   label: '소유권이전청구권가등기',   short: '소유권가등기', basis: false, claim: 'claim' },
    jeonse_reg:     { id: 'jeonse_reg',     label: '임차권등기',               short: '임차권등기', basis: false, claim: 'lease' }
  };

  var PROPERTY_TYPES = {
    house:      { id: 'house',      label: '주택(아파트·빌라·다세대)', short: '주택' },
    commercial: { id: 'commercial', label: '상가·오피스텔·토지',       short: '상가·오피스텔' }
  };

  var HOUSE_COUNTS = [
    { id: 0, label: '0채 (무주택 → 1주택 취득)' },
    { id: 1, label: '1채 보유 (2주택째)' },
    { id: 2, label: '2채 보유 (3주택째)' },
    { id: 3, label: '3채 이상 (4주택째)' }
  ];

  var LEVEL_LABEL = { ok: '안전', warn: '주의', bad: '위험·입찰보류' };

  /* ── 유틸 ── */
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v == null) return 0;
    var s = String(v).replace(/[,\s원]/g, '');
    if (s === '' || s === '-' || s === '+') return 0;
    var n = Number(s);
    return isFinite(n) ? n : 0;
  }
  function max0(v) { return Math.max(0, num(v)); }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function round(v) { return Math.round(v + (v >= 0 ? 1e-9 : -1e-9)); }
  function fmt(v) {
    var n = Math.round(Number(v) || 0);
    var s = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (n < 0 ? '-' : '') + s;
  }
  function signed(v) { return (v > 0 ? '+' : '') + fmt(v); }
  function pct(v, d) {
    if (v == null || !isFinite(v)) return '—';
    return (v * 100).toFixed(d == null ? 1 : d) + '%';
  }
  function rateStr(r) {
    var p = Math.round(r * 100 * 100) / 100;
    return String(p) + '%';
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function parseISO(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s == null ? '' : s).trim());
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    var dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return dt;
  }
  function validISO(s) { return parseISO(s) ? String(s).trim() : ''; }
  function dateToISO(dt) { return dt.getUTCFullYear() + '-' + pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate()); }
  function addDays(iso, n) {
    var dt = parseISO(iso);
    if (!dt) return null;
    dt.setUTCDate(dt.getUTCDate() + n);
    return dateToISO(dt);
  }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  /* ── 취득세 ── */
  var TAX = {
    HOUSE_LOW: 600000000,     /* 6억 이하 1% */
    HOUSE_HIGH: 900000000,    /* 9억 초과 3% */
    RATE_1: 0.01,
    RATE_3: 0.03,
    RATE_2HOUSE: 0.08,        /* 조정 2주택·비조정 3주택 */
    RATE_3HOUSE: 0.12,        /* 조정 3주택·4주택 이상 */
    EDU_10: 0.1,              /* 1~3% 구간 지방교육세 = 취득세율의 1/10 */
    EDU_HEAVY: 0.004,         /* 중과 구간 지방교육세 0.4% */
    RURAL_85: 0.002,          /* 85㎡ 초과 농특세 0.2% (1~3% 구간) */
    RURAL_85_HEAVY8: 0.006,
    RURAL_85_HEAVY12: 0.010,
    COMM_ACQ: 0.04,
    COMM_EDU: 0.004,
    COMM_RURAL: 0.002
  };

  function houseBaseRate(price) {
    if (price <= 0) return 0;
    if (price <= TAX.HOUSE_LOW) return TAX.RATE_1;
    if (price <= TAX.HOUSE_HIGH) {
      var eok = price / 100000000;
      return (eok * 2 / 3 - 3) / 100;
    }
    return TAX.RATE_3;
  }

  function acquisitionTax(price, prop) {
    var out = {
      rate: 0, eduRate: 0, ruralRate: 0, acq: 0, edu: 0, rural: 0, total: 0,
      note: '', bracket: '', base: round(max0(price)), manual: false, autoTotal: 0
    };
    if (!prop || price <= 0) { out.note = '낙찰가 없음'; return out; }
    var rate, eduRate, ruralRate, bracket;
    if (prop.type === 'commercial') {
      rate = TAX.COMM_ACQ; eduRate = TAX.COMM_EDU; ruralRate = TAX.COMM_RURAL;
      bracket = '상가·오피스텔·토지 유상취득 4% + 지방교육세 0.4% + 농어촌특별세 0.2%';
    } else {
      var n = clamp(Math.round(num(prop.houseCount)), 0, 3) + 1; /* 취득 후 주택 수 */
      var baseRate;
      if (n === 1) { baseRate = houseBaseRate(price); bracket = '주택 1주택 ' + rateStr(baseRate) + (price > TAX.HOUSE_LOW && price <= TAX.HOUSE_HIGH ? ' (6억 초과 9억 이하 누진)' : (price > TAX.HOUSE_HIGH ? ' (9억 초과)' : ' (6억 이하)')); }
      else if (n === 2) { baseRate = prop.adjusted ? TAX.RATE_2HOUSE : houseBaseRate(price); bracket = prop.adjusted ? '조정대상지역 2주택 중과 8%' : '비조정대상지역 2주택 ' + rateStr(baseRate); }
      else if (n === 3) { baseRate = prop.adjusted ? TAX.RATE_3HOUSE : TAX.RATE_2HOUSE; bracket = prop.adjusted ? '조정대상지역 3주택 중과 12%' : '비조정대상지역 3주택 8%'; }
      else { baseRate = TAX.RATE_3HOUSE; bracket = '4주택 이상 중과 12%'; }
      rate = baseRate;
      if (baseRate <= TAX.RATE_3 + 1e-9) {
        eduRate = baseRate * TAX.EDU_10;
        ruralRate = prop.over85 ? TAX.RURAL_85 : 0;
        bracket += ' + 지방교육세 ' + rateStr(eduRate) + (ruralRate > 0 ? ' + 농특세 0.2% (85㎡ 초과)' : ' (농특세 없음)');
      } else if (Math.abs(baseRate - TAX.RATE_2HOUSE) < 1e-9) {
        eduRate = TAX.EDU_HEAVY;
        ruralRate = prop.over85 ? TAX.RURAL_85_HEAVY8 : 0;
        bracket += ' + 지방교육세 0.4%' + (ruralRate > 0 ? ' + 농특세 0.6% (85㎡ 초과)' : ' (농특세 없음)');
      } else {
        eduRate = TAX.EDU_HEAVY;
        ruralRate = prop.over85 ? TAX.RURAL_85_HEAVY12 : 0;
        bracket += ' + 지방교육세 0.4%' + (ruralRate > 0 ? ' + 농특세 1.0% (85㎡ 초과)' : ' (농특세 없음)');
      }
    }
    out.rate = rate; out.eduRate = eduRate; out.ruralRate = ruralRate; out.bracket = bracket;
    out.acq = round(price * rate);
    out.edu = round(price * eduRate);
    out.rural = round(price * ruralRate);
    out.total = out.acq + out.edu + out.rural;
    out.autoTotal = out.total;
    out.note = bracket;
    return out;
  }

  /* ── 프리셋 ── */
  var PRESETS = [
    {
      id: 'safe-house', label: '안전 물건', sub: '광주 수완 아파트',
      note: '말소기준권리(근저당) 뒤에 설정된 가압류·임차인만 있어 인수금액이 0원입니다. 후순위 임차인은 대항력이 없어 매각으로 소멸하고 배당에서 5,750만 원을 회수합니다',
      data: {
        property: {
          name: '광주 광산구 수완동 아파트 84㎡', type: 'house', region: 'metro',
          appraisal: 520000000, minPrice: 364000000, bidPrice: 420000000, marketPrice: 560000000,
          houseCount: 0, adjusted: false, over85: false, seizure: false, taxManual: null,
          auctionFee: 2500000, taxDue: 0, evictionCost: 8000000, repairCost: 5000000,
          loan: { principal: 280000000, rate: 4.5, months: 12 }
        },
        rights: [
          { type: 'mortgage', date: '2023-05-10', amount: 320000000, owner: '○○은행', auctionApply: false, demand: false },
          { type: 'gainsi', date: '2024-03-12', amount: 40000000, owner: '○○물산', auctionApply: false, demand: false }
        ],
        tenants: [
          { name: '김○ (302호)', deposit: 150000000, moveIn: '2024-06-01', confirmDate: '2024-06-05', occupy: true, demand: true }
        ]
      }
    },
    {
      id: 'trap-tenant', label: '함정 물건', sub: '선순위 대항력 임차인',
      note: '2023-02-10 전입한 임차인이 말소기준권리(2023-08-20 근저당)보다 먼저 대항력을 갖췄지만 확정일자가 없어 배당에서 밀리고, 보증금 1억 9,000만 원 전액을 매수인이 인수합니다',
      data: {
        property: {
          name: '서울 ○○구 빌라 3층', type: 'house', region: 'seoul',
          appraisal: 460000000, minPrice: 322000000, bidPrice: 340000000, marketPrice: 470000000,
          houseCount: 0, adjusted: false, over85: false, seizure: false, taxManual: null,
          auctionFee: 2000000, taxDue: 0, evictionCost: 10000000, repairCost: 7000000,
          loan: { principal: 200000000, rate: 5.0, months: 12 }
        },
        rights: [
          { type: 'mortgage', date: '2023-08-20', amount: 390000000, owner: '○○저축은행', auctionApply: false, demand: false },
          { type: 'apryu', date: '2024-01-15', amount: 30000000, owner: '○○세무서', auctionApply: false, demand: false }
        ],
        tenants: [
          { name: '박○ (301호)', deposit: 190000000, moveIn: '2023-02-10', confirmDate: '', occupy: true, demand: false },
          { name: '이○ (201호)', deposit: 60000000, moveIn: '2022-06-15', confirmDate: '2022-06-20', occupy: true, demand: true }
        ]
      }
    },
    {
      id: 'commercial-multi', label: '상가 다중 권리', sub: '수원 근린상가',
      note: '최선순위 전세권(2022-01-20)이 배당요구를 해 말소기준권리가 되고, 뒤이은 근저당·가압류·가등기·가처분이 모두 매각으로 소멸합니다. 대항력 있는 임차인은 배당으로 완제되지만 명도 협의가 필요합니다',
      data: {
        property: {
          name: '경기 수원시 ○○동 근린상가 1층', type: 'commercial', region: 'capital',
          appraisal: 850000000, minPrice: 595000000, bidPrice: 660000000, marketPrice: 920000000,
          houseCount: 0, adjusted: false, over85: false, seizure: false, taxManual: null,
          auctionFee: 3000000, taxDue: 0, evictionCost: 12000000, repairCost: 15000000,
          loan: { principal: 500000000, rate: 5.2, months: 12 }
        },
        rights: [
          { type: 'jeonse', date: '2022-01-20', amount: 80000000, owner: '○○상사', auctionApply: false, demand: true },
          { type: 'mortgage', date: '2022-04-05', amount: 450000000, owner: '○○은행', auctionApply: false, demand: false },
          { type: 'gainsi', date: '2023-06-01', amount: 50000000, owner: '○○설비', auctionApply: false, demand: false },
          { type: 'transfer_gad', date: '2023-09-12', amount: 120000000, owner: '한빛개발', auctionApply: false, demand: false },
          { type: 'gachibun', date: '2023-11-20', amount: 100000000, owner: '미래자산', auctionApply: false, demand: false }
        ],
        tenants: [
          { name: '정○ (1층 호실)', deposit: 30000000, moveIn: '2021-12-01', confirmDate: '2021-12-10', occupy: true, demand: true },
          { name: '한○ (2층 호실)', deposit: 50000000, moveIn: '2024-05-01', confirmDate: '2024-05-03', occupy: true, demand: true }
        ]
      }
    },
    {
      id: 'small-tenant', label: '소액임차인', sub: '서울 2.5억 주택',
      note: '보증금 8,000만 원 임차인이 서울 소액임차인 기준(1억 6,500만 원 이하)에 해당해 최우선변제금 5,500만 원을 근저당보다 먼저 배당받습니다. 임차인은 말소기준권리 뒤에 전입해 대항력이 없으므로 인수보증금은 0원입니다',
      data: {
        property: {
          name: '서울 ○○구 다세대주택 2층', type: 'house', region: 'seoul',
          appraisal: 320000000, minPrice: 224000000, bidPrice: 255000000, marketPrice: 325000000,
          houseCount: 0, adjusted: false, over85: false, seizure: false, taxManual: null,
          auctionFee: 1500000, taxDue: 0, evictionCost: 5000000, repairCost: 4000000,
          loan: { principal: 150000000, rate: 4.8, months: 12 }
        },
        rights: [
          { type: 'mortgage', date: '2023-09-01', amount: 160000000, owner: '○○은행', auctionApply: false, demand: false },
          { type: 'apryu', date: '2025-01-10', amount: 15000000, owner: '○○구청', auctionApply: false, demand: false }
        ],
        tenants: [
          { name: '최○ (202호)', deposit: 80000000, moveIn: '2024-02-01', confirmDate: '2024-02-05', occupy: true, demand: false }
        ]
      }
    },
    {
      id: 'prior-right', label: '선순위 인수', sub: '인천 다세대',
      note: '말소기준권리(2022-02-10 근저당)보다 먼저 설정된 가처분(2021-03-15, 6,000만 원)과 전세권(2021-06-10, 7,000만 원)이 매각으로 소멸하지 않고 매수인에게 인수됩니다. 인수금액 1억 3,000만 원을 실투자금에 반영해야 합니다',
      data: {
        property: {
          name: '인천 ○○구 다세대주택', type: 'house', region: 'metro',
          appraisal: 300000000, minPrice: 210000000, bidPrice: 235000000, marketPrice: 320000000,
          houseCount: 0, adjusted: false, over85: false, seizure: false, taxManual: null,
          auctionFee: 1500000, taxDue: 0, evictionCost: 6000000, repairCost: 5000000,
          loan: { principal: 100000000, rate: 5.0, months: 12 }
        },
        rights: [
          { type: 'gachibun', date: '2021-03-15', amount: 60000000, owner: '김○○', auctionApply: false, demand: false },
          { type: 'jeonse', date: '2021-06-10', amount: 70000000, owner: '이○○', auctionApply: false, demand: false },
          { type: 'mortgage', date: '2022-02-10', amount: 150000000, owner: '○○은행', auctionApply: false, demand: false },
          { type: 'apryu', date: '2024-08-01', amount: 20000000, owner: '○○세무서', auctionApply: false, demand: false }
        ],
        tenants: [
          { name: '최○ (202호)', deposit: 40000000, moveIn: '2024-01-05', confirmDate: '2024-01-08', occupy: true, demand: true }
        ]
      }
    }
  ];

  function presetById(id) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) return PRESETS[i];
    return null;
  }
  function deepCopy(o) { return JSON.parse(JSON.stringify(o)); }
  function presetInput(id, today) {
    var p = presetById(id) || PRESETS[0];
    var out = deepCopy(p.data);
    out.preset = p.id;
    out.today = today || todayISO();
    return out;
  }

  /* ── 정규화 ── */
  function normalize(rawInput) {
    var raw = rawInput || {};
    var p = raw.property || {};
    var region = REGIONS[p.region] ? p.region : 'other';
    var loan = p.loan || {};
    var prop = {
      name: String(p.name == null ? '' : p.name).trim().slice(0, 80),
      type: p.type === 'commercial' ? 'commercial' : 'house',
      region: region,
      appraisal: round(max0(p.appraisal)),
      minPrice: round(max0(p.minPrice)),
      bidPrice: round(max0(p.bidPrice)),
      marketPrice: round(max0(p.marketPrice)),
      houseCount: clamp(Math.round(num(p.houseCount)), 0, 3),
      adjusted: !!p.adjusted,
      over85: !!p.over85,
      seizure: !!p.seizure,
      taxManual: num(p.taxManual) > 0 ? round(num(p.taxManual)) : null,
      auctionFee: round(max0(p.auctionFee)),
      taxDue: round(max0(p.taxDue)),
      evictionCost: round(max0(p.evictionCost)),
      repairCost: round(max0(p.repairCost)),
      loan: {
        principal: round(max0(loan.principal)),
        rate: clamp(num(loan.rate), 0, 30),
        months: clamp(Math.round(num(loan.months)), 0, 120)
      }
    };
    if (!prop.bidPrice && prop.minPrice > 0) prop.bidPrice = prop.minPrice;

    var rights = [];
    (raw.rights || []).forEach(function (r) {
      if (!r) return;
      var type = RIGHT_TYPES[r.type] ? r.type : null;
      if (!type) return;
      var d = validISO(r.date);
      var amt = round(max0(r.amount));
      var owner = String(r.owner == null ? '' : r.owner).trim().slice(0, 40);
      if (!d && amt === 0 && !owner && !r.auctionApply && !r.demand) return; /* 빈 행 */
      rights.push({
        idx: rights.length, seq: rights.length, type: type, date: d, amount: amt, owner: owner,
        auctionApply: !!r.auctionApply, demand: !!r.demand
      });
    });

    var tenants = [];
    (raw.tenants || []).forEach(function (t) {
      if (!t) return;
      var deposit = round(max0(t.deposit));
      var ni = String(t.name == null ? '' : t.name).trim().slice(0, 40);
      var mi = validISO(t.moveIn), cd = validISO(t.confirmDate);
      if (deposit === 0 && !ni && !mi && !cd) return; /* 빈 행 */
      tenants.push({
        idx: tenants.length, seq: tenants.length,
        name: ni || ('임차인 ' + (tenants.length + 1)),
        deposit: deposit, moveIn: mi, confirmDate: cd,
        occupy: t.occupy == null ? true : !!t.occupy,
        demand: !!t.demand
      });
    });

    return {
      preset: raw.preset || null,
      today: validISO(raw.today) || todayISO(),
      property: prop, rights: rights, tenants: tenants
    };
  }

  /* ── 말소기준권리 ── */
  function findBasis(rights) {
    var dated = rights.filter(function (r) { return !!r.date; });
    dated.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.seq - b.seq; });
    var firstSeq = dated.length ? dated[0].seq : -1;
    var best = null, why = '';
    for (var i = 0; i < dated.length && !best; i++) {
      var r = dated[i], rt = RIGHT_TYPES[r.type], ok = false, w = '';
      if (r.type === 'jeonse') {
        if (r.auctionApply) { ok = true; w = '전세권자가 경매를 신청한 경우 전세권이 말소기준권리가 됩니다'; }
        else if (r.demand && r.seq === firstSeq) { ok = true; w = '최선순위 전세권자가 배당요구를 한 경우 전세권이 말소기준권리가 됩니다'; }
      } else if (rt.basis === true) {
        ok = true;
        if (r.type === 'mortgage') w = '근저당권은 채권최고액을 배당 한도로 하는 말소기준권리 후보입니다. 후보 중 설정일이 가장 빠른 ' + r.date + ' 등기를 기준으로 잡았습니다';
        else if (r.type === 'jeodang') w = '저당권은 말소기준권리 후보입니다. 후보 중 설정일이 가장 빠른 ' + r.date + ' 등기를 기준으로 잡았습니다';
        else if (r.type === 'auction_apply') w = '경매개시결정(강제경매) 등기는 말소기준권리 후보입니다. 후보 중 설정일이 가장 빠른 ' + r.date + ' 등기를 기준으로 잡았습니다';
        else if (r.type === 'apryu') w = '압류(체납처분) 등기는 말소기준권리 후보입니다. 후보 중 설정일이 가장 빠른 ' + r.date + ' 등기를 기준으로 잡았습니다';
        else if (r.type === 'gainsi') w = '가압류 등기는 말소기준권리 후보입니다. 후보 중 설정일이 가장 빠른 ' + r.date + ' 등기를 기준으로 잡았습니다';
        else if (r.type === 'collateral_gad') w = '담보가등기는 말소기준권리 후보입니다. 후보 중 설정일이 가장 빠른 ' + r.date + ' 등기를 기준으로 잡았습니다';
      }
      if (ok && !best) { best = r; why = w; }
    }
    return { right: best, why: why };
  }

  /* ── 계산 ── */
  function compute(rawInput) {
    var input = normalize(rawInput);
    var prop = input.property;
    var region = REGIONS[prop.region];

    /* 1. 말소기준권리 */
    var basisInfo = findBasis(input.rights);
    var basis = basisInfo.right;
    var basisDate = basis ? basis.date : '';

    /* 2. 권리별 소멸·인수 */
    var assumedRightsTotal = 0;
    var rights = input.rights.map(function (r) {
      var rt = RIGHT_TYPES[r.type];
      var o = {
        idx: r.idx, seq: r.seq, type: r.type, typeLabel: rt.label, short: rt.short, owner: r.owner || '—',
        date: r.date, amount: r.amount, auctionApply: r.auctionApply, demand: r.demand,
        status: 'invalid', statusLabel: '날짜 없음', dividend: 0, shortfall: 0, assumed: 0,
        note: '', isBasis: false, rank: null
      };
      if (r.type === 'jeonse_reg') {
        o.status = 'note'; o.statusLabel = '임차권';
        o.note = '임차권등기는 말소기준권리가 되지 않습니다. 보증금 반환 의무는 임차인 목록의 대항력·배당으로 계산합니다';
        return o;
      }
      if (!r.date) { o.note = '설정일자를 입력하면 판정합니다'; return o; }
      if (!basis) {
        o.status = 'assume'; o.statusLabel = '인수'; o.assumed = r.amount;
        o.note = '말소기준권리가 없어 인수로 처리했습니다 — 기준 등기를 먼저 확인하세요';
      } else {
        var earlier = r.date < basis.date || (r.date === basis.date && r.seq < basis.seq);
        if (r.seq === basis.seq) {
          o.isBasis = true; o.status = 'extinguish'; o.statusLabel = '기준·소멸';
          o.note = '말소기준권리 자체도 매각으로 소멸하고 배당순위에 따라 배당받습니다';
        } else if (earlier) {
          o.status = 'assume'; o.statusLabel = '인수'; o.assumed = r.amount;
          if (r.type === 'jeonse') o.note = '전세권이 말소기준권리보다 먼저 설정되고 배당요구·경매신청이 없어 그대로 인수됩니다';
          else if (r.type === 'gachibun') o.note = '선순위 가처분은 소멸하지 않아 인수됩니다 — 본안 소송·점유 영향 확인 필요';
          else if (r.type === 'transfer_gad') o.note = '선순위 소유권이전청구권가등기는 소멸하지 않아 인수됩니다 — 가등기권리자의 본등기 청구 위험';
          else if (r.type === 'jeonse_reg') o.note = '임차권등기';
          else o.note = '말소기준권리보다 먼저 설정된 권리는 매각으로 소멸하지 않고 인수됩니다';
        } else {
          o.status = 'extinguish'; o.statusLabel = '소멸';
          if (r.type === 'jeonse' && !r.demand && !r.auctionApply) o.note = '배당요구·경매신청이 없는 전세권은 소멸만 하고 배당은 받지 않습니다';
          else if (r.type === 'gachibun') o.note = '말소기준권리 뒤의 가처분은 매각으로 소멸합니다';
          else if (r.type === 'transfer_gad') o.note = '말소기준권리 뒤의 가등기는 매각으로 소멸합니다';
        }
      }
      if (o.status === 'assume') assumedRightsTotal += o.assumed;
      return o;
    });

    /* 3. 임차인 */
    var auctionApplyRight = null;
    input.rights.forEach(function (r) {
      if (r.type === 'auction_apply' && r.date && (!auctionApplyRight || r.date < auctionApplyRight.date)) auctionApplyRight = r;
    });
    var auctionDate = auctionApplyRight ? auctionApplyRight.date : '';
    var houseValue = prop.appraisal > 0 ? prop.appraisal : prop.bidPrice;

    var tenants = input.tenants.map(function (t) {
      var opposeDate = (t.occupy && t.moveIn) ? addDays(t.moveIn, 1) : null;
      var hasOpposition = !!(opposeDate && basisDate && opposeDate <= basisDate);
      var hasPriority = !!(opposeDate && t.confirmDate);
      var isSmall = false, smallFull = 0, smallBlock = '';
      if (prop.type === 'house' && t.occupy && t.moveIn && t.deposit > 0 && t.deposit <= region.limit) {
        if (auctionDate && opposeDate && opposeDate > auctionDate) {
          smallBlock = '경매개시결정 등기(' + auctionDate + ') 뒤에 대항요건을 갖춰 최우선변제 대상이 아닙니다';
        } else {
          isSmall = true; smallFull = Math.min(t.deposit, region.amount);
        }
      }
      return {
        idx: t.idx, seq: t.seq, name: t.name, deposit: t.deposit, moveIn: t.moveIn, confirmDate: t.confirmDate,
        occupy: t.occupy, demand: t.demand, opposeDate: opposeDate, hasOpposition: hasOpposition,
        hasPriority: hasPriority, isSmall: isSmall, smallFull: smallFull, smallAmount: 0, smallBlock: smallBlock,
        smallPaid: 0, rankPaid: 0, generalPaid: 0, dividend: 0, assumed: 0, rank: null,
        statusLabel: ''
      };
    });

    /* 소액임차인 최우선변제 합계와 주택가액 1/2 한도 */
    var smallRawTotal = 0;
    tenants.forEach(function (x) { smallRawTotal += x.smallFull; });
    var smallCap = prop.type === 'house' && houseValue > 0 ? Math.floor(houseValue / 2) : 0;
    var smallScaled = smallRawTotal > smallCap && smallRawTotal > 0;
    var smallScale = smallScaled ? smallCap / smallRawTotal : 1;
    tenants.forEach(function (x) { x.smallAmount = x.smallFull > 0 ? Math.floor(x.smallFull * smallScale) : 0; });

    /* 4. 배당표 */
    var bidPrice = prop.bidPrice;
    var auctionFee = Math.min(prop.auctionFee, bidPrice);
    var distributable = Math.max(0, bidPrice - auctionFee);
    var remaining = distributable;
    var rows = [];
    var rankNo = 0;

    tenants.forEach(function (x) {
      if (x.smallAmount > 0) {
        var pay = Math.min(x.smallAmount, remaining); remaining -= pay;
        x.smallPaid = pay;
        rows.push({
          kind: 'small', rank: '최우선', name: x.name, label: '소액임차인 최우선변제', date: x.moveIn || '',
          claim: x.smallAmount, dividend: pay, shortfall: x.smallAmount - pay, status: '최우선'
        });
      }
    });
    if (prop.taxDue > 0) {
      var payTax = Math.min(prop.taxDue, remaining); remaining -= payTax;
      rows.push({
        kind: 'tax', rank: '당해세', name: '당해세·공과금', label: '체납 지방세·국세', date: '',
        claim: prop.taxDue, dividend: payTax, shortfall: prop.taxDue - payTax, status: '당해세'
      });
    }

    var claimants = [];
    rights.forEach(function (o) {
      if (o.status !== 'extinguish' || o.type === 'jeonse_reg' || o.amount <= 0) return;
      if (o.type === 'jeonse' && !o.demand && !o.auctionApply && !o.isBasis) return;
      claimants.push({
        kind: 'right', ref: o, date: o.date, tie: 0, seq: o.seq,
        name: (o.owner && o.owner !== '—' ? o.owner + ' · ' : '') + o.short, label: o.typeLabel, claim: o.amount
      });
    });
    tenants.forEach(function (x) {
      if (!x.hasPriority) return;
      var claim = x.deposit - x.smallPaid;
      if (claim > 0) claimants.push({
        kind: 'tenant', ref: x, date: x.confirmDate, tie: 1, seq: 1000 + x.idx,
        name: x.name, label: '임차인 우선변제', claim: claim
      });
    });
    claimants.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (a.tie !== b.tie) return a.tie - b.tie;
      return a.seq - b.seq;
    });
    claimants.forEach(function (c) {
      rankNo++;
      var pay = Math.min(c.claim, remaining); remaining -= pay;
      var shortfall = c.claim - pay;
      if (c.kind === 'right') { c.ref.dividend = pay; c.ref.shortfall = shortfall; c.ref.rank = rankNo; }
      else { c.ref.rankPaid += pay; c.ref.rank = rankNo; }
      rows.push({
        kind: c.kind, rank: rankNo, name: c.name, label: c.label, date: c.date,
        claim: c.claim, dividend: pay, shortfall: shortfall, status: '소멸'
      });
    });

    var generals = [];
    tenants.forEach(function (x) {
      if (x.hasOpposition && !x.hasPriority && x.demand) {
        var claim = x.deposit - x.smallPaid;
        if (claim > 0) generals.push({
          ref: x, date: x.moveIn || x.opposeDate || '', name: x.name,
          label: '임차인 일반채권자(배당요구)', claim: claim
        });
      }
    });
    generals.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    generals.forEach(function (g) {
      rankNo++;
      var pay = Math.min(g.claim, remaining); remaining -= pay;
      g.ref.generalPaid += pay;
      rows.push({
        kind: 'general', rank: rankNo, name: g.name, label: g.label, date: g.date,
        claim: g.claim, dividend: pay, shortfall: g.claim - pay, status: '소멸'
      });
    });

    /* 5. 인수보증금 */
    var assumedDeposit = 0;
    tenants.forEach(function (x) {
      x.dividend = x.smallPaid + x.rankPaid + x.generalPaid;
      x.assumed = x.hasOpposition ? Math.max(0, x.deposit - x.dividend) : 0;
      assumedDeposit += x.assumed;
      if (x.hasOpposition) x.statusLabel = x.assumed > 0 ? '인수' : '대항력·배당완제';
      else x.statusLabel = '소멸';
    });

    var paidTotal = 0, claimTotal = 0, shortfallTotal = 0;
    rows.forEach(function (r) { paidTotal += r.dividend; claimTotal += r.claim; shortfallTotal += r.shortfall; });

    var distribution = {
      bidPrice: bidPrice, auctionFee: auctionFee, distributable: distributable,
      taxTotal: prop.taxDue, rows: rows, paidTotal: paidTotal, claimTotal: claimTotal,
      shortfallTotal: shortfallTotal, remainder: remaining,
      smallTotal: tenants.reduce(function (s, x) { return s + x.smallPaid; }, 0),
      smallScaled: smallScaled, smallCap: smallCap
    };

    /* 6. 비용·세금 */
    var tax = acquisitionTax(prop.bidPrice, prop);
    if (prop.taxManual != null) {
      tax.autoTotal = tax.total;
      tax.manual = true;
      tax.total = prop.taxManual;
      tax.acq = prop.taxManual; tax.edu = 0; tax.rural = 0;
      tax.rate = prop.bidPrice > 0 ? prop.taxManual / prop.bidPrice : 0;
      tax.note = '수동 입력 (자동 계산 ' + fmt(tax.autoTotal) + '원)';
    }
    var interest = round(prop.loan.principal * (prop.loan.rate / 100) * (prop.loan.months / 12));

    var assume = { tenantDeposit: assumedDeposit, rights: assumedRightsTotal, total: assumedDeposit + assumedRightsTotal };
    var totalCost = prop.bidPrice + assume.tenantDeposit + assume.rights + tax.total + prop.evictionCost + prop.repairCost + interest;
    var equity = totalCost - prop.loan.principal;
    var margin = prop.marketPrice > 0 ? prop.marketPrice - totalCost : 0;
    var marginRate = prop.marketPrice > 0 ? margin / prop.marketPrice : 0;
    var roi = (prop.marketPrice > 0 && equity > 0) ? margin / equity : null;
    var bidRatio = prop.appraisal > 0 ? prop.bidPrice / prop.appraisal : 0;
    var minRatio = prop.minPrice > 0 ? prop.bidPrice / prop.minPrice : 0;

    var basisPublic = {
      idx: basis ? basis.idx : -1,
      type: basis ? basis.type : null,
      typeLabel: basis ? RIGHT_TYPES[basis.type].label : '없음',
      owner: basis ? (basis.owner || '—') : '',
      label: basis ? (RIGHT_TYPES[basis.type].label + (basis.owner && basis.owner !== '—' ? ' (' + basis.owner + ')' : '') + ' ' + basis.date) : '말소기준권리 없음',
      date: basisDate,
      amount: basis ? basis.amount : 0,
      reason: basis ? basisInfo.why : '근저당권·저당권·압류·가압류·담보가등기·경매개시결정 중 어느 것도 없습니다. 전세권은 경매신청 또는 최선위 배당요구가 있을 때만 말소기준권리가 됩니다',
      opposeRule: basisDate ? ('전입신고일의 다음 날 0시가 ' + basisDate + ' 이하이면 대항력 인정') : '말소기준권리가 없어 대항력을 판정하지 못합니다',
      smallRule: prop.type === 'commercial'
        ? '상가·오피스텔·토지는 주택임대차보호법 소액임차인 최우선변제를 적용하지 않습니다 (상가건물임대차보호법은 별도 기준)'
        : region.label + ': 보증금 ' + fmt(region.limit) + '원 이하 → 최우선변제 한도 ' + fmt(region.amount) + '원 (주택가액의 1/2 한도)'
    };

    return {
      input: input, property: prop, region: region, regionLabel: region.label, regionShort: region.short,
      basis: basisPublic, rights: rights, tenants: tenants,
      distribution: distribution, assume: assume, tax: tax,
      costs: {
        acquisitionTax: tax.acq, eduTax: tax.edu, ruralTax: tax.rural, taxTotal: tax.total,
        evictionCost: prop.evictionCost, repairCost: prop.repairCost, interest: interest,
        auctionFee: auctionFee, taxDue: prop.taxDue
      },
      totals: {
        appraisal: prop.appraisal, minPrice: prop.minPrice, bidPrice: prop.bidPrice, marketPrice: prop.marketPrice,
        taxTotal: tax.total, totalCost: totalCost, equity: equity, margin: margin, marginRate: marginRate,
        roi: roi, bidRatio: bidRatio, minRatio: minRatio,
        assumedDeposit: assume.tenantDeposit, assumedRights: assume.rights, assumeTotal: assume.total,
        loanPrincipal: prop.loan.principal, interest: interest
      }
    };
  }

  /* ── 판정 ── */
  function warnSummary(key) {
    if (key === 'margin-low') return '안전마진 10% 미만';
    if (key === 'bid-high') return '감정가의 90% 이상 입찰가';
    if (key.indexOf('opposition-') === 0) return '대항력 임차인 배당·명도 확인';
    if (key === 'tax-heavy') return '다주택 중과 취득세';
    if (key === 'margin-none') return '예상 시세 미입력';
    if (key === 'lease-reg') return '임차권등기 별도 확인';
    if (key === 'equity') return '자기자본 0 이하';
    if (key === 'nocost') return '명도·수리비 0원';
    if (key === 'bid-low') return '최저매각가 미만 입찰가';
    return '확인 필요';
  }

  function judge(res) {
    var findings = [];
    var level = 'ok';
    function setLevel(lv) { if (lv === 'bad') level = 'bad'; else if (lv === 'warn' && level === 'ok') level = 'warn'; }
    function add(lv, key, text, detail, amount) {
      findings.push({ level: lv, key: key, text: text, detail: detail || '', amount: amount || 0 });
      setLevel(lv);
    }

    var prop = res.property, t = res.totals, a = res.assume, d = res.distribution, basis = res.basis, reg = res.region;

    /* 말소기준권리 */
    if (!basis.date) {
      add('bad', 'basis', '말소기준권리가 없습니다 — 권리분석의 기준이 되는 등기가 없습니다',
        '근저당권·저당권·압류·가압류·담보가등기·경매개시결정(강제경매) 중 가장 이른 등기를 추가하세요. 전세권은 경매신청 또는 최선위 배당요구가 있을 때만 기준이 됩니다');
    } else {
      add('ok', 'basis', '말소기준권리: ' + basis.typeLabel + (basis.owner && basis.owner !== '—' ? ' ' + basis.owner : '') + ' ' + basis.date + ' (' + fmt(basis.amount) + '원) — 이 날짜 이후 등기는 매각으로 소멸합니다', basis.reason);
    }

    /* 유치권 */
    if (prop.seizure) {
      add('bad', 'lien', '유치권 신고·점유가 있습니다 — 유치권은 등기에 공시되지 않아 매각 후에도 행사될 수 있습니다',
        '점유자·공사비 채권·점유 개시 시점(경매개시결정 전 점유 여부)을 확인하고 매각물건명세서의 유치권 신고·권리신고 내역을 대조하세요');
    }

    /* 인수 권리 */
    if (a.rights > 0) {
      var assumed = res.rights.filter(function (r) { return r.status === 'assume' && r.type !== 'jeonse_reg'; });
      var list = assumed.map(function (r) { return r.typeLabel + ' ' + (r.owner && r.owner !== '—' ? r.owner + ' ' : '') + fmt(r.amount) + '원'; }).join(', ');
      add('bad', 'assume-right', '선순위 권리 인수 ' + fmt(a.rights) + '원 — ' + list,
        '말소기준권리보다 먼저 설정된 권리는 매각으로 소멸하지 않고 매수인이 그대로 인수합니다. 인수 전에 배당·변제·말소 협의가 되는지 확인하세요', a.rights);
    }

    /* 임차인 */
    res.tenants.forEach(function (x) {
      if (x.assumed > 0) {
        add('bad', 'assume-deposit-' + x.idx, '대항력 임차인 ' + x.name + ' 보증금 ' + fmt(x.deposit) + '원 중 ' + fmt(x.dividend) + '원 배당 → 잔액 ' + fmt(x.assumed) + '원을 매수인이 인수합니다',
          '전입 ' + x.moveIn + ' → 대항력 ' + x.opposeDate + ' 0시, 말소기준권리 ' + basis.date + ' 이전입니다. 보증금을 돌려줄 때까지 명도할 수 없습니다', x.assumed);
      } else if (x.hasOpposition) {
        add('warn', 'opposition-' + x.idx, '대항력 임차인 ' + x.name + ' — 배당으로 보증금 ' + fmt(x.dividend) + '원 전액이 충당됩니다',
          '대항력이 있지만 배당표대로 완제되면 임차권은 배당으로 소멸합니다. 배당 확정·명도 협의 일정을 확인하세요 (배당 100% 지급은 배당표 확정 후에 확정됩니다)');
      }
      if (x.smallAmount > 0) {
        add('ok', 'small-' + x.idx, '소액임차인 ' + x.name + ' 보증금 ' + fmt(x.deposit) + '원 — 최우선변제금 ' + fmt(x.smallAmount) + '원을 다른 담보권자보다 먼저 배당합니다',
          reg.label + ' 기준: 보증금 ' + fmt(reg.limit) + '원 이하 → 한도 ' + fmt(reg.amount) + '원' + (d.smallScaled ? ' (주택가액의 1/2 한도로 비율 분배)' : ''));
      }
      if (x.smallBlock) add('warn', 'smallblock-' + x.idx, '임차인 ' + x.name + ' — ' + x.smallBlock, '소액임차인 최우선변제는 경매개시결정 등기 전에 대항요건을 갖춰야 합니다');
      if (!x.hasOpposition && x.deposit > 0) {
        if (x.dividend < x.deposit) {
          add('ok', 'sold-' + x.idx, '임차인 ' + x.name + '은 말소기준권리보다 늦게 대항력을 갖춰 매각으로 소멸합니다 — 미배당 ' + fmt(x.deposit - x.dividend) + '원은 임차인 부담입니다',
            x.opposeDate ? ('대항력 취득 ' + x.opposeDate + ' 0시 > 말소기준권리 ' + basis.date + ' — 매수인이 대항받지 않습니다') : '점유 또는 전입신고 기록이 없어 대항력이 없습니다');
        } else {
          add('ok', 'soldfull-' + x.idx, '임차인 ' + x.name + '은 대항력이 없어 매각으로 소멸하고 보증금 ' + fmt(x.dividend) + '원을 배당받습니다',
            x.opposeDate ? ('대항력 취득 ' + x.opposeDate + ' 0시 > 말소기준권리 ' + basis.date + ' — 매수인이 대항받지 않습니다') : '점유 또는 전입신고 기록이 없어 대항력이 없습니다');
        }
      }
    });

    /* 임차권등기 */
    var jr = res.rights.filter(function (r) { return r.type === 'jeonse_reg'; });
    if (jr.length) {
      add('warn', 'lease-reg', '임차권등기가 ' + jr.length + '건 있습니다 — 보증금은 임차인 목록에서 대항력·배당으로 따로 계산합니다',
        '임차권등기는 말소기준권리가 되지 않습니다. 임차권등기의 보증금을 임차인 목록에 넣어야 인수보증금이 계산됩니다');
    }

    /* 안전마진 */
    if (prop.marketPrice > 0) {
      if (t.margin < 0) {
        add('bad', 'margin', '역마진 ' + fmt(-t.margin) + '원 — 실매입원가 ' + fmt(t.totalCost) + '원이 예상 시세 ' + fmt(t.marketPrice) + '원을 넘습니다',
          '인수금액·취득세·명도비를 다시 확인하거나 입찰가를 낮춰야 합니다', -t.margin);
      } else if (t.marginRate < 0.10) {
        add('warn', 'margin-low', '안전마진 ' + fmt(t.margin) + '원(' + pct(t.marginRate) + ') — 예상 시세 대비 10% 미만으로 얇습니다',
          '실매입원가 ' + fmt(t.totalCost) + '원 · 예상 시세 ' + fmt(t.marketPrice) + '원 · 입찰가를 낮추거나 비용을 다시 점검하세요');
      } else {
        add('ok', 'margin', '안전마진 ' + fmt(t.margin) + '원 — 예상 시세 ' + fmt(t.marketPrice) + '원 대비 ' + pct(t.marginRate),
          '실매입원가 ' + fmt(t.totalCost) + '원 · 실투자금 ' + fmt(t.equity) + '원 · ROI ' + pct(t.roi));
      }
    } else {
      add('warn', 'margin-none', '예상 시세가 비어 있어 안전마진·ROI를 계산하지 못했습니다', '전매·보유 기준 예상 시세를 넣으면 안전마진과 ROI가 계산됩니다');
    }

    /* 입찰가 */
    if (prop.appraisal > 0) {
      if (t.bidRatio >= 0.9) {
        add('warn', 'bid-high', '입찰가 ' + fmt(t.bidPrice) + '원이 감정가의 ' + pct(t.bidRatio) + '입니다 — 감정가의 90% 이상은 비용이 겹치면 마진이 사라집니다',
          '감정가 ' + fmt(prop.appraisal) + '원 · 최저매각가 ' + fmt(prop.minPrice) + '원');
      } else {
        add('ok', 'bid-ratio', '입찰가 ' + fmt(t.bidPrice) + '원은 감정가의 ' + pct(t.bidRatio) + ', 최저매각가의 ' + pct(t.minRatio) + '입니다',
          '감정가 ' + fmt(prop.appraisal) + '원 · 최저매각가 ' + fmt(prop.minPrice) + '원');
      }
    } else if (prop.minPrice > 0) {
      add('ok', 'bid-ratio', '입찰가 ' + fmt(t.bidPrice) + '원은 최저매각가의 ' + pct(t.minRatio) + '입니다', '감정가가 비어 있어 감정가 대비 비율은 계산하지 않았습니다');
    }
    if (prop.minPrice > 0 && t.bidPrice < prop.minPrice) {
      add('warn', 'bid-low', '입찰가 ' + fmt(t.bidPrice) + '원이 최저매각가격 ' + fmt(prop.minPrice) + '원보다 낮습니다', '최저매각가격 이상 입찰해야 합니다. 최저매각가격으로 계산하려면 입찰가를 고치세요');
    }

    /* 세금 */
    if (res.tax.manual) {
      add('ok', 'tax', '취득세 수동 입력 ' + fmt(res.tax.total) + '원', '자동 계산값(' + fmt(res.tax.autoTotal) + '원) 대신 입력값을 사용했습니다');
    } else if (res.tax.rate >= 0.08 - 1e-9) {
      add('warn', 'tax-heavy', '다주택 중과 취득세 ' + rateStr(res.tax.rate) + ' — 취득세 ' + fmt(res.tax.total) + '원', res.tax.note);
    } else if (res.tax.total > 0) {
      add('ok', 'tax', '취득세 ' + fmt(res.tax.total) + '원 (' + res.tax.bracket + ')', '과세표준 낙찰가 ' + fmt(prop.bidPrice) + '원');
    } else {
      add('warn', 'tax', '낙찰가가 없어 취득세를 계산하지 못했습니다', '입찰가를 입력하세요');
    }

    /* 대출·비용 */
    if (res.costs.interest > 0) {
      add('ok', 'interest', '대출이자 ' + fmt(res.costs.interest) + '원 — 대출 ' + fmt(prop.loan.principal) + '원 × ' + prop.loan.rate + '% × ' + prop.loan.months + '개월',
        '보유 기간 동안의 이자를 실매입원가에 넣었습니다');
    }
    if (t.equity <= 0) {
      add('warn', 'equity', '대출금이 총 투입비용을 넘어 자기자본(실투자금)이 ' + fmt(t.equity) + '원입니다', '대출원금 ' + fmt(prop.loan.principal) + '원 · 실매입원가 ' + fmt(t.totalCost) + '원');
    }
    if (prop.evictionCost + prop.repairCost === 0) {
      add('warn', 'nocost', '명도비·수리비가 0원입니다 — 점유자 명도와 수리 견적을 반영하세요', '경매 물건은 명도비(통상 500만~2,000만 원)와 수리비가 발생하는 경우가 많습니다');
    }

    /* 배당 결과 */
    if (d.remainder > 0) {
      add('ok', 'surplus', '배당 후 잔여 ' + fmt(d.remainder) + '원은 채무자에게 귀속됩니다 — 낙찰가가 배당할 채권·비용보다 큽니다',
        '배당재원 ' + fmt(d.distributable) + '원 · 배당 합계 ' + fmt(d.paidTotal) + '원');
    }
    if (d.shortfallTotal > 0) {
      add('ok', 'shortfall', '배당 부족액 ' + fmt(d.shortfallTotal) + '원은 채권자 손실이며 매수인 부담이 아닙니다',
        '다만 부족액이 있으면 채권자가 배당이의를 할 수 있으니 법원 배당표 확정을 확인하세요');
    }

    /* 제목·부제 */
    var label = LEVEL_LABEL[level];
    var title, sub;
    if (level === 'ok') {
      title = '인수금액 0원 · 안전마진 ' + fmt(t.margin) + '원';
      sub = '실투자금 ' + fmt(t.equity) + '원 · 예상 시세 대비 ' + pct(t.marginRate) + (t.roi != null ? ' · ROI ' + pct(t.roi) : '');
    } else if (level === 'warn') {
      var w = null;
      for (var i = 0; i < findings.length; i++) if (findings[i].level === 'warn') { w = findings[i]; break; }
      title = '주의 — 입찰 전 ' + (w ? warnSummary(w.key) : '확인 필요');
      sub = '실투자금 ' + fmt(t.equity) + '원 · 안전마진 ' + signed(t.margin) + '원' + (prop.marketPrice > 0 ? ' (' + pct(t.marginRate) + ')' : '');
    } else {
      if (a.total > 0 && t.margin < 0) title = '인수부담 ' + fmt(a.total) + '원 · 역마진 — 입찰 보류 검토';
      else if (a.total > 0) title = '인수부담 ' + fmt(a.total) + '원 — 입찰 보류 검토';
      else if (t.margin < 0) title = '역마진 ' + fmt(-t.margin) + '원 — 입찰 보류 검토';
      else title = '위험 신호 — 입찰 보류 검토';
      sub = '실매입원가 ' + fmt(t.totalCost) + '원 · 안전마진 ' + signed(t.margin) + '원' + (prop.marketPrice > 0 ? ' (' + pct(t.marginRate) + ')' : '');
    }
    return { level: level, label: label, title: title, sub: sub, findings: findings };
  }

  /* ── 체크리스트 ── */
  function checklist(res) {
    var out = [];
    var t = res.totals, a = res.assume, prop = res.property, d = res.distribution;
    function add(group, text) { out.push({ group: group, text: text }); }

    add('등기·권리 확인', '등기사항전부증명서(말소사항 포함) 최신본을 발급해 갑구·을구 권리와 설정일자를 다시 대조');
    if (res.basis.date) add('등기·권리 확인', '말소기준권리 ' + res.basis.typeLabel + ' ' + res.basis.date + '보다 먼저 설정된 권리가 인수 대상인지 확인 — 인수금액 ' + fmt(a.total) + '원');
    else add('등기·권리 확인', '말소기준권리가 없습니다 — 근저당·압류·경매개시결정 등 기준이 되는 등기를 등기부에서 먼저 확인');
    add('등기·권리 확인', '선순위 가처분·소유권이전청구권가등기·담보가등기의 원인과 본안 소송·가등기권리자 연락처 확인');
    add('등기·권리 확인', '유치권 신고·점유 현황 — 현장 점유자, 공사비 채권, 점유 개시 시점 확인 (유치권은 등기에 공시되지 않음)');
    if (prop.type === 'commercial') add('등기·권리 확인', '상가건물 임대차는 상가건물임대차보호법 최우선변제 기준이 주택과 다릅니다 — 관할 상가건물임대차보호법 시행령 기준을 별도 확인');
    else add('등기·권리 확인', '당해세·공과금(재산세·종합부동산세·건강보험료) 체납액과 배당요구 여부를 매각물건명세서에서 확인');
    add('등기·권리 확인', '매각물건명세서·현황조사서의 면적·용도·임차인 기재와 등기부·현장이 일치하는지 확인');

    add('임차인·점유', '전입세대 열람과 확정일자 부여 현황(주민센터·대법원 인터넷등기소) 확인');
    add('임차인·점유', '임차인별 보증금·전입일·확정일자·점유 여부를 매각물건명세서와 대조');
    add('임차인·점유', '소액임차인 최우선변제 대상·한도 재계산 (주택가액 1/2 한도, 경매개시결정 전 대항요건 포함)');
    if (a.tenantDeposit > 0) add('임차인·점유', '대항력 임차인 미배당 인수보증금 ' + fmt(a.tenantDeposit) + '원 — 잔금일 전에 임차인과 보증금 반환·명도 조건을 협의');
    else add('임차인·점유', '대항력 있는 임차인이 있으면 배당으로 전액 충당되더라도 명도 협의 일정을 미리 잡기');
    add('임차인·점유', '명도비·이사비·수리비 견적을 현장 방문으로 재확인 (현재 반영 ' + fmt(prop.evictionCost + prop.repairCost) + '원)');

    add('자금·세금', '취득세 ' + fmt(t.taxTotal) + '원 납부 기한(소유권 이전 등기 신청 시)과 자금 계획 반영');
    add('자금·세금', '대출 한도 — 방공제(소액임차인 최우선변제액 차감)·LTV·DSR 적용 후 실제 대출 가능액 확인 (입력 대출 ' + fmt(prop.loan.principal) + '원)');
    add('자금·세금', '낙찰대금 잔금일과 대출 실행일·명도 기간(통상 2~6개월) 일정 대조 — 배당 후 잔여 ' + fmt(d.remainder) + '원');
    add('자금·세금', '배당표 시뮬레이션은 참고값입니다 — 법원 배당표 확정 후 인수보증금·실투자금을 다시 계산');
    add('자금·세금', '최종 확인 — 이 계산은 참고용 시뮬레이션이므로 입찰 전 경매 전문 변호사·법무사 검토를 권장 (그대로 넘기면 됩니다)');
    if (prop.seizure) add('등기·권리 확인', '유치권 — 점유자에게 공사비·채권 내역과 점유 개시 시점을 서면으로 요구');
    return out;
  }

  function checklistText(res) {
    var items = checklist(res);
    var lines = ['[경매 입찰 전 체크리스트 — AuctionRight Guard]'];
    var last = '';
    items.forEach(function (c) {
      if (c.group !== last) { lines.push(''); lines.push('□ ' + c.group); last = c.group; }
      lines.push('  □ ' + c.text);
    });
    lines.push('');
    lines.push('※ 참고용 시뮬레이션입니다. 최종 판단은 등기부·매각물건명세서와 전문가 검토로 확인하세요');
    return lines.join('\n');
  }

  function summaryText(input, res, j) {
    var t = res.totals, a = res.assume, d = res.distribution, prop = res.property;
    var L = [];
    L.push('[경매 권리분석 요약 — AuctionRight Guard]');
    L.push('물건: ' + (prop.name || '이름 없는 물건') + ' (' + PROPERTY_TYPES[prop.type].label + ' · 소액임차인 지역 ' + res.regionShort + ')');
    L.push('감정가 ' + fmt(prop.appraisal) + '원 · 최저매각가 ' + fmt(prop.minPrice) + '원 · 입찰가 ' + fmt(prop.bidPrice) + '원 · 예상 시세 ' + fmt(prop.marketPrice) + '원');
    L.push('판정: ' + j.label + ' — ' + j.title);
    L.push('말소기준권리: ' + res.basis.label + ' (' + fmt(res.basis.amount) + '원)' + (res.basis.date ? ' · ' + res.basis.date : ''));
    L.push('인수부담: 인수보증금 ' + fmt(a.tenantDeposit) + '원 + 인수권리 ' + fmt(a.rights) + '원 = ' + fmt(a.total) + '원');
    L.push('배당: 배당재원 ' + fmt(d.distributable) + '원 (낙찰가 ' + fmt(d.bidPrice) + '원 − 경매비용 ' + fmt(d.auctionFee) + '원) · 최우선변제 ' + fmt(d.smallTotal) + '원 · 당해세 ' + fmt(d.taxTotal) + '원 · 배당 합계 ' + fmt(d.paidTotal) + '원 · 잔여 ' + fmt(d.remainder) + '원');
    L.push('실투자금: 실매입원가 ' + fmt(t.totalCost) + '원 − 대출금 ' + fmt(t.loanPrincipal) + '원 = ' + fmt(t.equity) + '원');
    L.push('  (취득세 ' + fmt(t.taxTotal) + '원, 명도·수리 ' + fmt(prop.evictionCost + prop.repairCost) + '원, 대출이자 ' + fmt(t.interest) + '원)');
    L.push('안전마진: ' + signed(t.margin) + '원' + (prop.marketPrice > 0 ? ' (예상 시세 대비 ' + pct(t.marginRate) + ')' : '') + (t.roi != null ? ' · ROI ' + pct(t.roi) : ''));
    if (res.tenants.length) {
      L.push('임차인: ' + res.tenants.map(function (x) {
        return x.name + ' 보증금 ' + fmt(x.deposit) + '원' + (x.hasOpposition ? ' 대항력O' : ' 대항력X') + (x.smallAmount > 0 ? ' 최우선변제 ' + fmt(x.smallAmount) + '원' : '') + ' 배당 ' + fmt(x.dividend) + '원' + (x.assumed > 0 ? ' 인수 ' + fmt(x.assumed) + '원' : '');
      }).join(' / '));
    }
    var bads = j.findings.filter(function (f) { return f.level !== 'ok'; }).slice(0, 5);
    if (bads.length) {
      L.push('주요 지적:');
      bads.forEach(function (f, i) { L.push('  ' + (i + 1) + ') ' + f.text); });
    } else {
      L.push('주요 지적: 없음 (안전 신호만 확인됨)');
    }
    L.push('※ 참고용 시뮬레이션 — 법률·세무 자문이 아닙니다. 최종 판단은 등기부·매각물건명세서와 전문가 검토로 확인하세요');
    return L.join('\n');
  }

  return {
    VERSION: VERSION,
    REGIONS: REGIONS, RIGHT_TYPES: RIGHT_TYPES, PROPERTY_TYPES: PROPERTY_TYPES,
    HOUSE_COUNTS: HOUSE_COUNTS, LEVEL_LABEL: LEVEL_LABEL, TAX: TAX, PRESETS: PRESETS,
    num: num, clamp: clamp, round: round, fmt: fmt, signed: signed, pct: pct, rateStr: rateStr,
    parseISO: parseISO, validISO: validISO, dateToISO: dateToISO, addDays: addDays, todayISO: todayISO,
    houseBaseRate: houseBaseRate, acquisitionTax: acquisitionTax,
    presetById: presetById, presetInput: presetInput, normalize: normalize, findBasis: findBasis,
    compute: compute, judge: judge, checklist: checklist, checklistText: checklistText, summaryText: summaryText
  };
});
