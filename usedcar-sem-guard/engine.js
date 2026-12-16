/* UsedCar SEM Guard — 중고차 성능상태점검기록부(SEM)·침수·누유·부대비용 검증 엔진
   브라우저와 QuickJS 양쪽에서 동작하는 순수 로직 (서버 전송 없음)

   검증 기준
   - 자동차관리법 제58조의3(성능·상태점검의무) · 제58조의4(성능·상태점검기록부 작성·보관)
     : 매도인 또는 매매업자는 성능·상태점검을 받고 기록부를 작성해 인도해야 한다
   - 성능·상태점검기록부 기재 항목: 엔진룸 누유(상/중/하)·변속기 누유·냉각수·파워스티어링 누수,
     외판 패널별 판금/교환/부식, 골격(프레임·사이드멤버·필러·휠하우스) 손상, 침수·전손·렌트 이력,
     주행거리 계기판 상태, 리콜 미조치, 특기사항
   - 소비자분쟁해결기준(공정거래위원회 고시) 중고자동차 매매: 매매일로부터 30일·주행 2,000km 이내
     주요 하자 발생 시 수리비 보상, 중대 하자는 교환·환불
   - 약관의 규제에 관한 법률 제7조: 사업자의 고의·중과실 책임을 면제하는 조항은 무효
   - 매매업자 수수료(매도비·알선수수료)는 자동차관리법령에 요율 상한이 없다(1999년 상한 폐지).
     여기 값은 사전 고지 의무와 관행 수준(차량가 1~2%, 통상 30만원 내외)을 넘는지 보는 검증 참고치다
   - 취득세 7%(비영업용 승용), 등록면허세·번호판·인지세 등 실비 약 5만원은 추정치다
   ※ 정비 추정액·시세·수수료 기준은 참고치이며, 최종 판단은 기록부 원본·보험개발원 이력·정밀점검으로 한다 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.USG = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';

  /* ── 연료 ── */
  var FUELS = {
    gasoline: { id: 'gasoline', label: '가솔린' },
    diesel: { id: 'diesel', label: '디젤' },
    hybrid: { id: 'hybrid', label: '하이브리드' },
    ev: { id: 'ev', label: '전기' }
  };

  /* ── 누유 단계 ── */
  var ENG_STAGES = {
    none: { id: 'none', label: '이상 없음', repair: 0 },
    mist: { id: 'mist', label: '미세누유(습기)', repair: 25 },
    drip: { id: 'drip', label: '누유(방울 맺힘)', repair: 65 },
    flow: { id: 'flow', label: '누유(흘러내림)', repair: 150 }
  };
  var TRS_STAGES = {
    none: { id: 'none', label: '이상 없음', repair: 0 },
    mist: { id: 'mist', label: '미세누유(습기)', repair: 18 },
    drip: { id: 'drip', label: '누유(방울 맺힘)', repair: 45 }
  };

  /* ── 골격 · 침수 · 계기판 ── */
  var FRAME_STATES = {
    none: { id: 'none', label: '이상 없음', loss: 0, score: 0 },
    repair: { id: 'repair', label: '판금·수정', loss: 12, score: 25 },
    replace: { id: 'replace', label: '교환·용접', loss: 28, score: 45 }
  };
  var FLOOD_STATES = {
    none: { id: 'none', label: '이상 없음', loss: 0, score: 0 },
    suspect: { id: 'suspect', label: '의심 흔적', loss: 20, score: 30 },
    history: { id: 'history', label: '침수 이력', loss: 45, score: 60 }
  };
  var ODO_STATES = {
    normal: { id: 'normal', label: '정상 표기', loss: 0, score: 0 },
    suspect: { id: 'suspect', label: '조작 의심', loss: 10, score: 20 },
    tampered: { id: 'tampered', label: '조작 확인', loss: 22, score: 45 }
  };

  var LEVEL_LABEL = { ok: '적정', warn: '주의', bad: '위험', na: '미확인' };

  /* ── 정비 추정 단가 (만원) ── */
  var REPAIR = {
    cool: 25, steer: 30,
    weld: 20, swap: 32,
    corrosion: 40, floodInspect: 55, odoCheck: 15
  };

  /* ── 판정 임계값 ── */
  var TH = {
    gapWarn: 10,        /* 시세보다 10% 이상 싸면 사유 확인 */
    gapBait: 20,        /* 20% 이상 저가 = 허위·사고 매물 경고 */
    gapBaitBad: 35,     /* 35% 이상 = 미끼매물 */
    gapOver: 10,        /* 시세보다 10% 이상 비싸면 주의 */
    gapOverBad: 20,
    feePct: 3, feeMin: 30,          /* 매도비+알선수수료 관행 상한 (차량가 %, 최소 만원) */
    feeBadPct: 5, feeBadMin: 50,
    warrantyMax: 60,                /* 성능보증보험료 정상 상한(만원) */
    regRate: 7, regEtc: 5,          /* 취득세 7%, 등록 부대 실비 5만원 */
    regUnderPct: 15, regUnderAmt: 20, /* 자동 추정 대비 15%·20만원 이상 낮으면 과소신고 의심 */
    repairWarn: 100, repairBad: 250,  /* 초기 정비비(만원) */
    premiumWarn: 3, premiumBad: 8,    /* 세금 제외 인수원가가 시세보다 비싼 비율(%) */
    gradeOk: 85, gradeWarn: 60,
    kmPerYearWarn: 20000, kmPerYearBad: 30000,
    lowKmPerYear: 5000,             /* 연식 대비 주행이 너무 적으면 실주행 확인 */
    ageLowKm: 5,
    lossWarn: 10, lossBad: 20        /* 잔존가치 손실률(%) */
  };

  /* ── 도우미 ── */
  function num(v, d) {
    if (typeof v === 'number') return isFinite(v) ? v : (d == null ? 0 : d);
    var s = String(v == null ? '' : v).replace(/[^0-9.\-]/g, '');
    var n = parseFloat(s);
    return isFinite(n) ? n : (d == null ? 0 : d);
  }
  function int(v, d) { return Math.round(num(v, d == null ? 0 : d)); }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function roundTo(v, unit) {
    var u = num(unit, 1);
    if (!(u > 0)) return Math.round(v);
    return Math.round(v / u) * u;
  }
  function pctOf(a, b) { return b > 0 ? (a / b) * 100 : 0; }
  function man(v) { return Math.round(num(v, 0) * 10000); }   /* 만원 → 원 */
  function nf(v) {
    var n = Math.round(num(v, 0));
    var s = String(Math.abs(n));
    var out = '';
    for (var i = 0; i < s.length; i++) {
      if (i > 0 && (s.length - i) % 3 === 0) out += ',';
      out += s.charAt(i);
    }
    return (n < 0 ? '−' : '') + out;
  }
  function wonTxt(v) { return nf(v) + '원'; }
  function manTxt(v) { return nf(Math.round(num(v, 0) / 10000)) + '만원'; }
  function pctTxt(v, d) {
    var n = num(v, 0);
    return (n > 0 ? '+' : (n < 0 ? '−' : '')) + Math.abs(n).toFixed(d == null ? 1 : d) + '%';
  }
  function pick(table, id, fallback) { return table[id] || table[fallback]; }
  function str(v, d) { return v == null || v === '' ? (d == null ? '' : d) : String(v); }

  /* ── 입력 정규화 ── */
  function norm(input) {
    var I = input || {};
    var c = I.car || {};
    var s = I.sem || {};
    var f = I.fees || {};
    var year = int(c.year, 0);
    if (year > 0 && year < 100) year += 2000;
    return {
      car: {
        name: str(c.name, '입력 차량'),
        price: Math.max(0, man(c.price)),
        market: Math.max(0, man(c.market)),
        year: year,
        km: Math.max(0, int(c.km, 0)),
        fuel: FUELS[c.fuel] ? c.fuel : 'gasoline'
      },
      sem: {
        missing: !!s.missing,
        engLeak: pick(ENG_STAGES, s.engLeak, 'none').id,
        trsLeak: pick(TRS_STAGES, s.trsLeak, 'none').id,
        coolLeak: !!s.coolLeak,
        steerLeak: !!s.steerLeak,
        panelWeld: clamp(int(s.panelWeld, 0), 0, 15),
        panelSwap: clamp(int(s.panelSwap, 0), 0, 15),
        frame: pick(FRAME_STATES, s.frame, 'none').id,
        flood: pick(FLOOD_STATES, s.flood, 'none').id,
        totalLoss: !!s.totalLoss,
        rental: !!s.rental,
        claims: clamp(int(s.claims, 0), 0, 20),
        odo: pick(ODO_STATES, s.odo, 'normal').id,
        recall: clamp(int(s.recall, 0), 0, 10),
        corrosion: clamp(int(s.corrosion, 0), 0, 5)
      },
      fees: {
        sellFee: Math.max(0, man(f.sellFee)),
        brokerFee: Math.max(0, man(f.brokerFee)),
        warrantyFee: Math.max(0, man(f.warrantyFee)),
        regFee: Math.max(0, man(f.regFee)),
        asIs: !!f.asIs
      },
      thresholds: I.thresholds || {}
    };
  }

  /* 연식 → 차령 */
  function carAge(year, nowYear) {
    var y = nowYear || new Date().getFullYear();
    if (!(year > 1950)) return 0;
    return Math.max(0, y - year);
  }

  /* ── 시세 괴리 ── */
  function gapOf(car, th) {
    var t = th || TH;
    var amount = car.market - car.price;          /* + 면 시세보다 싸다 */
    var pct = pctOf(amount, car.market);
    var level = 'ok', dir = 'fair';
    if (car.market <= 0) { level = 'na'; dir = 'unknown'; }
    else if (pct >= t.gapBaitBad) { level = 'bad'; dir = 'bait'; }
    else if (pct >= t.gapBait) { level = 'warn'; dir = 'low'; }
    else if (pct >= t.gapWarn) { level = 'warn'; dir = 'slight'; }
    else if (-pct >= t.gapOverBad) { level = 'bad'; dir = 'high'; }
    else if (-pct >= t.gapOver) { level = 'warn'; dir = 'high'; }
    return { amount: amount, pct: pct, level: level, dir: dir, adj: car.price };
  }

  /* ── 초기 정비 추정 ── */
  function repairItems(semIn) {
    var sem = semIn || {};
    var out = [];
    function add(key, label, amountMan, note) {
      if (amountMan > 0) out.push({ key: key, label: label, amount: man(amountMan), note: note || '' });
    }
    var eng = ENG_STAGES[sem.engLeak] || ENG_STAGES.none;
    var trs = TRS_STAGES[sem.trsLeak] || TRS_STAGES.none;
    var weld = Math.max(0, int(sem.panelWeld, 0));
    var swap = Math.max(0, int(sem.panelSwap, 0));
    var corro = Math.max(0, int(sem.corrosion, 0));
    if (eng.repair > 0) add('eng', '엔진 누유 — ' + eng.label, eng.repair, '밸브커버·오일팬 가스켓, 실링 교체 기준');
    if (trs.repair > 0) add('trs', '변속기 누유 — ' + trs.label, trs.repair, '미션 오일팬·케이스 실링');
    if (sem.coolLeak) add('cool', '냉각수 누수', REPAIR.cool, '라디에이터·호스·워터펌프');
    if (sem.steerLeak) add('steer', '파워스티어링 오일 누수', REPAIR.steer, '랙 부트·오일 리저버');
    if (weld > 0) add('weld', '외판 판금 ' + weld + '패널', REPAIR.weld * weld, '패널당 판금·도장 20만원 기준');
    if (swap > 0) add('swap', '외판 교환 ' + swap + '패널', REPAIR.swap * swap, '패널당 교환·도장 32만원 기준');
    if (corro > 0) add('corrosion', '부식 신호 ' + corro + '곳 정밀점검', REPAIR.corrosion, '실내 분해·배선 확인 포함');
    if (sem.flood === 'suspect') add('flood', '침수 의심 정밀점검·내부 세척', REPAIR.floodInspect, '시트·카펫 탈거 후 배선 확인');
    if (sem.odo === 'suspect') add('odo', '주행거리 검증', REPAIR.odoCheck, '계기판 탈거 흔적·정비이력 대조');
    return out;
  }

  /* ── 잔존가치 손실 ── */
  function lossOf(car, semIn) {
    var sem = semIn || {};
    var parts = [];
    var frame = FRAME_STATES[sem.frame] || FRAME_STATES.none;
    var flood = FLOOD_STATES[sem.flood] || FLOOD_STATES.none;
    var odo = ODO_STATES[sem.odo] || ODO_STATES.normal;
    if (frame.loss > 0) parts.push({ key: 'frame', label: '골격 ' + frame.label, rate: frame.loss });
    if (flood.loss > 0) parts.push({ key: 'flood', label: '침수 ' + flood.label, rate: flood.loss });
    if (sem.totalLoss) parts.push({ key: 'total', label: '전손 이력', rate: 50 });
    if (sem.rental) parts.push({ key: 'rental', label: '렌트·영업용 이력', rate: 8 });
    if (odo.loss > 0) parts.push({ key: 'odo', label: '계기판 ' + odo.label, rate: odo.loss });
    var rate = 0;
    for (var i = 0; i < parts.length; i++) rate += parts[i].rate;
    rate = clamp(rate, 0, 80);
    return { rate: rate, amount: Math.round(car.market * rate / 100), parts: parts };
  }

  /* ── 이전등록비 (취득세 + 등록 실비) ── */
  function regOf(car, fees, th) {
    var t = th || TH;
    var acqTax = Math.round(car.price * t.regRate / 100);
    var etc = car.price > 0 ? man(t.regEtc) : 0;
    var estimate = car.price > 0 ? acqTax + etc : 0;
    var entered = fees.regFee > 0;
    var used = entered ? fees.regFee : estimate;
    var gap = used - estimate;
    var underPct = estimate > 0 ? (-gap / estimate) * 100 : 0;
    return {
      taxBase: car.price, rate: t.regRate, acqTax: acqTax, etc: etc,
      estimate: estimate, entered: entered, used: used, gap: gap, underPct: underPct
    };
  }

  /* ── 수수료 상한 대조 ── */
  function commissionOf(car, fees, th) {
    var t = th || TH;
    var sum = fees.sellFee + fees.brokerFee;
    var capByPct = car.price * t.feePct / 100;
    var cap = Math.max(capByPct, man(t.feeMin));
    var over = Math.max(0, sum - cap);
    var bad = Math.max(car.price * t.feeBadPct / 100, man(t.feeBadMin));
    return {
      sum: sum, cap: cap, capByPct: Math.round(capByPct), capMin: man(t.feeMin),
      over: over, overPct: pctOf(over, cap), sumPct: pctOf(sum, car.price), badAt: bad,
      level: over <= 0 ? 'ok' : (over >= bad ? 'bad' : 'warn')
    };
  }

  /* ── 본 계산 ── */
  function compute(input) {
    var I = norm(input);
    var th = Object.assign({}, TH, I.thresholds || {});
    var car = I.car, sem = I.sem, fees = I.fees;
    var age = carAge(car.year);
    var kmPerYear = age > 0 ? car.km / age : car.km;

    var gap = gapOf(car, th);
    var repairs = repairItems(sem);
    var repairSum = repairs.reduce(function (a, b) { return a + b.amount; }, 0);
    var reg = regOf(car, fees, th);
    var comm = commissionOf(car, fees, th);
    var loss = lossOf(car, sem);

    var feeTotal = fees.sellFee + fees.brokerFee + fees.warrantyFee + reg.used;
    var acquire = car.price + feeTotal + repairSum;
    var netOfTax = acquire - reg.used;
    var vsMarket = netOfTax - car.market;
    var vsMarketPct = pctOf(vsMarket, car.market);
    var acquireVsMarket = acquire - car.market;

    /* 인수비용 명세 */
    var rows = [];
    rows.push({ key: 'price', label: '차량 대금(표시가)', amount: car.price, note: car.market > 0 ? '시세 ' + manTxt(car.market) : '시세 미입력' });
    rows.push({ key: 'sell', label: '매도비(관리비)', amount: fees.sellFee, note: fees.sellFee > 0 ? pctTxt(pctOf(fees.sellFee, car.price)) + ' 수준' : '없음' });
    rows.push({ key: 'broker', label: '알선수수료', amount: fees.brokerFee, note: fees.brokerFee > 0 ? pctTxt(pctOf(fees.brokerFee, car.price)) + ' 수준' : '없음' });
    rows.push({ key: 'warranty', label: '성능보증보험료', amount: fees.warrantyFee, note: '매매업자 부담 항목 — 별도 청구 근거 확인' });
    rows.push({ key: 'reg', label: '이전등록비(취득세 ' + reg.rate + '% 포함)', amount: reg.used, note: reg.entered ? '입력값' : '자동 추정 ' + manTxt(reg.estimate) });
    rows.push({ key: 'repair', label: '예상 초기 정비비', amount: repairSum, note: repairs.length ? repairs.length + '건 추정' : '기록부상 없음' });
    rows.push({ key: 'total', label: '실제 총 인수비용', amount: acquire, note: car.market > 0 ? '취득세 포함 시세 대비 ' + pctTxt(pctOf(acquireVsMarket, car.market)) : '', total: true });
    rows.push({ key: 'market', label: '같은 연식·트림 평균 시세', amount: car.market, note: '세금·수수료 미포함 거래가', market: true });
    rows.push({ key: 'premium', label: '세금 제외 실질 취득원가', amount: netOfTax, note: car.market > 0 ? '시세 대비 ' + pctTxt(vsMarketPct) : '', premium: true });

    /* 성능 항목 표 */
    var eng = ENG_STAGES[sem.engLeak], trs = TRS_STAGES[sem.trsLeak];
    var frame = FRAME_STATES[sem.frame], flood = FLOOD_STATES[sem.flood], odo = ODO_STATES[sem.odo];
    var semRows = [
      { key: 'eng', label: '엔진 누유', state: eng.label, level: sem.engLeak === 'none' ? 'ok' : (sem.engLeak === 'mist' ? 'warn' : 'bad'), note: eng.repair > 0 ? manTxt(man(eng.repair)) : '' },
      { key: 'trs', label: '변속기 누유', state: trs.label, level: sem.trsLeak === 'none' ? 'ok' : 'warn', note: trs.repair > 0 ? manTxt(man(trs.repair)) : '' },
      { key: 'cool', label: '냉각수 누수', state: sem.coolLeak ? '있음' : '없음', level: sem.coolLeak ? 'warn' : 'ok', note: sem.coolLeak ? manTxt(man(REPAIR.cool)) : '' },
      { key: 'steer', label: '스티어링 오일 누수', state: sem.steerLeak ? '있음' : '없음', level: sem.steerLeak ? 'warn' : 'ok', note: sem.steerLeak ? manTxt(man(REPAIR.steer)) : '' },
      { key: 'weld', label: '외판 판금', state: sem.panelWeld + '패널', level: sem.panelWeld >= 4 ? 'bad' : (sem.panelWeld > 0 ? 'warn' : 'ok'), note: sem.panelWeld ? manTxt(man(REPAIR.weld * sem.panelWeld)) : '' },
      { key: 'swap', label: '외판 교환', state: sem.panelSwap + '패널', level: sem.panelSwap >= 2 ? 'bad' : (sem.panelSwap > 0 ? 'warn' : 'ok'), note: sem.panelSwap ? manTxt(man(REPAIR.swap * sem.panelSwap)) : '' },
      { key: 'frame', label: '주요 골격', state: frame.label, level: sem.frame === 'none' ? 'ok' : (sem.frame === 'replace' ? 'bad' : 'warn'), note: frame.loss ? '가치 −' + frame.loss + '%' : '' },
      { key: 'flood', label: '침수', state: flood.label, level: sem.flood === 'none' ? 'ok' : 'bad', note: flood.loss ? '가치 −' + flood.loss + '%' : '' },
      { key: 'totalLoss', label: '전손 이력', state: sem.totalLoss ? '있음' : '없음', level: sem.totalLoss ? 'bad' : 'ok', note: sem.totalLoss ? '가치 −50%' : '' },
      { key: 'rental', label: '렌트·영업용 이력', state: sem.rental ? '있음' : '없음', level: sem.rental ? 'warn' : 'ok', note: sem.rental ? '가치 −8%' : '' },
      { key: 'claims', label: '보험 사고이력', state: sem.claims ? sem.claims + '건' : '없음', level: sem.claims >= 3 ? 'bad' : (sem.claims ? 'warn' : 'ok'), note: sem.claims ? '사고 이력 조회로 규모 확인' : '' },
      { key: 'odo', label: '주행거리 계기판', state: odo.label, level: sem.odo === 'normal' ? 'ok' : (sem.odo === 'tampered' ? 'bad' : 'warn'), note: car.km ? nf(car.km) + 'km' : '' },
      { key: 'recall', label: '리콜 미조치', state: sem.recall ? sem.recall + '건' : '없음', level: sem.recall ? 'warn' : 'ok', note: sem.recall ? '무상 조치 대상' : '' },
      { key: 'corrosion', label: '부식 신호(벨트·레일·배선)', state: sem.corrosion ? sem.corrosion + '곳' : '없음', level: sem.corrosion >= 2 ? 'bad' : (sem.corrosion ? 'warn' : 'ok'), note: sem.corrosion ? '침수 의심 신호' : '' }
    ];

    return {
      version: VERSION,
      thresholds: th,
      car: {
        name: car.name, price: car.price, market: car.market,
        year: car.year, age: age, km: car.km, fuel: car.fuel, fuelLabel: FUELS[car.fuel].label,
        kmPerYear: kmPerYear
      },
      sem: sem,
      fees: {
        sell: fees.sellFee, broker: fees.brokerFee, warranty: fees.warrantyFee,
        reg: reg.used, asIs: fees.asIs, total: feeTotal
      },
      gap: gap,
      repairs: repairs,
      repairSum: repairSum,
      reg: reg,
      commission: comm,
      loss: loss,
      total: {
        acquire: acquire, netOfTax: netOfTax,
        vsMarket: vsMarket, vsMarketPct: vsMarketPct, acquireVsMarket: acquireVsMarket
      },
      rows: rows,
      semRows: semRows
    };
  }

  /* ── 종합 판정 ── */
  function judge(res) {
    var R = res || {};
    var th = R.thresholds || TH;
    var car = R.car || { price: 0, market: 0, km: 0, age: 0, kmPerYear: 0 };
    var sem = R.sem || {};
    var gap = R.gap || { pct: 0, level: 'na', amount: 0 };
    var comm = R.commission || { sum: 0, over: 0, level: 'ok', cap: 0 };
    var reg = R.reg || { entered: false, gap: 0, underPct: 0, estimate: 0 };
    var loss = R.loss || { rate: 0, amount: 0, parts: [] };
    var fees = R.fees || { sell: 0, broker: 0, warranty: 0, asIs: false };
    var total = R.total || { acquire: 0, netOfTax: 0, vsMarket: 0, vsMarketPct: 0 };
    var repairSum = R.repairSum || 0;
    var score = 100;
    var f = [];
    function add(level, key, text, detail) { f.push({ level: level, key: key, text: text, detail: detail || '' }); }
    function pen(p) { score -= p; }

    /* 0. 입력 확인 */
    if (!(car.price > 0) || !(car.market > 0)) {
      add('warn', 'input', '차량 표시가와 같은 연식·트림 평균 시세를 넣어야 검증이 됩니다', '시세는 보험개발원·매매단지 시세표 기준으로 입력하세요');
    }

    /* 1. 성능·상태점검기록부 미제시 */
    if (sem.missing) {
      add('bad', 'sem', '성능·상태점검기록부를 주지 않는 매물 — 자동차관리법상 매도인의 작성·인도 의무 위반 소지', '자동차관리법 제58조의3·제58조의4');
      pen(60);
    }

    /* 2. 시세 괴리 */
    if (car.market > 0) {
      if (gap.dir === 'bait') {
        add('bad', 'gap', '시세보다 ' + Math.abs(gap.pct).toFixed(1) + '% 싼 가격 — 실물 확인 전에는 미끼매물로 보세요',
          '시세 ' + manTxt(car.market) + ' · 표시 ' + manTxt(car.price));
        pen(25);
      } else if (gap.dir === 'low') {
        add('warn', 'gap', '시세보다 ' + Math.abs(gap.pct).toFixed(1) + '% 낮음 — 사고·침수·주행거리 사유를 먼저 확인하세요',
          '시세 ' + manTxt(car.market) + ' · 표시 ' + manTxt(car.price));
        pen(10);
      } else if (gap.dir === 'slight') {
        add('warn', 'gap', '시세보다 ' + Math.abs(gap.pct).toFixed(1) + '% 낮은 편 — 정상 범위지만 사유는 확인하세요',
          '시세 ' + manTxt(car.market) + ' · 표시 ' + manTxt(car.price));
        pen(3);
      } else if (gap.dir === 'high') {
        add(gap.pct <= -th.gapOverBad ? 'bad' : 'warn', 'gap',
          '시세보다 ' + Math.abs(gap.pct).toFixed(1) + '% 비싼 가격 — 같은 조건 매물과 다시 비교하세요',
          '시세 ' + manTxt(car.market) + ' · 표시 ' + manTxt(car.price));
        pen(gap.pct <= -th.gapOverBad ? 10 : 5);
      } else {
        add('ok', 'gap', '표시가가 시세와 ' + pctTxt(gap.pct) + ' 차이 — 정상 범위',
          '시세 ' + manTxt(car.market) + ' · 표시 ' + manTxt(car.price));
      }
    }

    /* 3. 주요 골격 */
    if (sem.frame === 'replace') {
      add('bad', 'frame', '주요 골격 교환·용접 이력 — 구조 수리 차량입니다. 감가와 재판매 난이도를 감수할 때만 검토하세요',
        '가치 손실 ' + manTxt(loss.amount) + ' 추정');
      pen(45);
    } else if (sem.frame === 'repair') {
      add('warn', 'frame', '주요 골격 판금·수정 이력 — 사고 견적과 수리 내역서로 범위를 확인하세요',
        '가치 손실 ' + manTxt(loss.amount) + ' 추정');
      pen(25);
    } else {
      add('ok', 'frame', '주요 골격(프레임·사이드멤버·필러) 이상 없음', '기록부 기재 기준');
    }

    /* 4. 침수·전손·렌트 */
    if (sem.flood === 'history') {
      add('bad', 'flood', '침수 이력 차량 — 배선·ECU 부식이 몇 년 뒤 전기 계통 고장으로 나옵니다. 매수 대상에서 빼는 것을 권합니다',
        '가치 손실 ' + manTxt(loss.amount) + ' 추정');
      pen(60);
    } else if (sem.flood === 'suspect') {
      add('bad', 'flood', '침수 의심 흔적 — 시트 레일·안전벨트 하부·배선 커넥터 부식은 침수 신호입니다. 보험 이력 조회 전에는 계약하지 마세요',
        sem.corrosion ? '부식 신호 ' + sem.corrosion + '곳' : '정밀점검 필요');
      pen(30);
    } else {
      add('ok', 'flood', '침수 흔적 없음', '실내 하부·배선 육안 기준');
    }
    if (sem.totalLoss) {
      add('bad', 'totalLoss', '전손 이력 차량 — 보험 전손 처리 후 수리한 차량은 보험 인수·재판매가 막힐 수 있습니다', '가치 −50%');
      pen(50);
    }
    if (sem.rental) {
      add('warn', 'rental', '렌트·영업용 이력 — 같은 연식 일반 차량보다 감가가 큽니다', '가치 −8%');
      pen(10);
    }

    /* 4-1. 보험 사고이력 */
    if (sem.claims >= 3) {
      add('warn', 'claims', '보험 사고이력 ' + sem.claims + '건 — 사고 규모와 수리 위치를 이력서로 확인하세요',
        '보험개발원 사고이력 조회');
      pen(Math.min(12, sem.claims * 3));
    } else if (sem.claims > 0) {
      add('ok', 'claims', '보험 사고이력 ' + sem.claims + '건 — 경미한 접촉 사고 여부 확인', '사고 이력서로 확인');
      pen(Math.min(12, sem.claims * 3));
    } else {
      add('ok', 'claims', '보험 사고이력 없음', '기록부·보험 이력 기준');
    }

    /* 5. 주행거리 계기판 */
    if (sem.odo === 'tampered') {
      add('bad', 'odo', '주행거리 계기판 조작 확인 — 자동차관리법상 매매·알선 시 주행거리 거짓 고지는 처벌 대상입니다', '계약 즉시 중단 권고');
      pen(45);
    } else if (sem.odo === 'suspect') {
      add('warn', 'odo', '주행거리 조작 의심 — 계기판 탈거 흔적·정비이력과 대조하기 전에는 신뢰하지 마세요', '조회 이력 3년치 요구');
      pen(20);
    } else {
      add('ok', 'odo', '주행거리 계기판 정상 표기', car.km ? nf(car.km) + 'km' : '');
    }

    /* 6. 누유·누수 */
    var leaks = [];
    if (sem.engLeak === 'flow') { leaks.push('엔진 누유(흘러내림)'); pen(25); }
    else if (sem.engLeak === 'drip') { leaks.push('엔진 누유(방울)'); pen(12); }
    else if (sem.engLeak === 'mist') { leaks.push('엔진 미세누유'); pen(5); }
    if (sem.trsLeak === 'drip') { leaks.push('변속기 누유(방울)'); pen(10); }
    else if (sem.trsLeak === 'mist') { leaks.push('변속기 미세누유'); pen(4); }
    if (sem.coolLeak) { leaks.push('냉각수 누수'); pen(5); }
    if (sem.steerLeak) { leaks.push('스티어링 오일 누수'); pen(5); }
    var leakLevel = (sem.engLeak === 'flow' || sem.trsLeak === 'drip') ? 'bad'
      : (leaks.length ? 'warn' : 'ok');
    if (leaks.length) {
      add(leakLevel, 'leak', leaks.join(' · ') + ' — 정비 범위를 견적서로 확정하고 대금에서 빼세요',
        '초기 정비 추정 ' + manTxt(R.repairSum || 0));
    } else {
      add('ok', 'leak', '엔진룸·하부 누유·누수 없음', '기록부 기재 기준');
    }

    /* 7. 외판 */
    var panels = (sem.panelWeld || 0) + (sem.panelSwap || 0);
    if ((sem.panelSwap || 0) >= 2 || panels >= 5) {
      add('bad', 'panel', '외판 판금·교환 ' + panels + '패널 — 사고 범위가 넓습니다. 사고 견적과 수리 위치를 확인하세요',
        '판금 ' + (sem.panelWeld || 0) + ' · 교환 ' + (sem.panelSwap || 0));
    } else if (panels >= 2) {
      add('warn', 'panel', '외판 판금·교환 ' + panels + '패널 — 접합부 도장·용접 상태를 직접 확인하세요',
        '판금 ' + (sem.panelWeld || 0) + ' · 교환 ' + (sem.panelSwap || 0));
    } else if (panels === 1) {
      add('warn', 'panel', '외판 판금·교환 1패널 — 경미한 접촉 사고 가능성', '수리 위치 확인');
    } else {
      add('ok', 'panel', '외판 판금·교환 없음', '기록부 기재 기준');
    }
    pen(Math.min(12, (sem.panelWeld || 0) * 2) + Math.min(20, (sem.panelSwap || 0) * 5));

    /* 8. 부식 신호 */
    if (sem.corrosion >= 2) {
      add('bad', 'corrosion', '부식 신호 ' + sem.corrosion + '곳 — 침수나 장기 누수 흔적입니다. 시트·카펫을 들어내고 배선 커넥터까지 확인하세요',
        '안전벨트 텐션·시트 레일·실내 배선');
      pen(18);
    } else if (sem.corrosion === 1) {
      add('warn', 'corrosion', '부식 신호 1곳 — 국소 누수인지 침수 흔적인지 확인이 필요합니다', '하부 배선 커넥터 확인');
      pen(8);
    }

    /* 9. 리콜 */
    if (sem.recall > 0) {
      add('warn', 'recall', '미조치 리콜 ' + sem.recall + '건 — 제작사 무상 조치 대상입니다. 매도 전 조치 여부를 확인하세요', '자동차리콜센터 조회');
      pen(Math.min(9, sem.recall * 3));
    }

    /* 10. 매도비·알선수수료 */
    if (comm.over > 0) {
      var badFee = comm.over >= comm.badAt;
      add(badFee ? 'bad' : 'warn', 'fees',
        '매도비·알선수수료 ' + manTxt(comm.sum) + ' — 관행 상한(' + manTxt(comm.cap) + ')보다 ' + manTxt(comm.over) + ' 많습니다',
        '차량가의 ' + comm.sumPct.toFixed(1) + '% · 매매업자 수수료는 사전 고지 대상');
      pen(badFee ? 14 : 8);
    } else if (comm.sum > 0) {
      add('ok', 'fees', '매도비·알선수수료 ' + manTxt(comm.sum) + ' — 관행 범위 안', '차량가의 ' + comm.sumPct.toFixed(1) + '%');
    } else {
      add('ok', 'fees', '매도비·알선수수료 없음', '');
    }
    if (fees.warranty > man(th.warrantyMax) * 1.5) {
      add('bad', 'warranty', '성능보증보험료 ' + manTxt(fees.warranty) + ' 별도 청구 — 매매업자 부담 항목을 매수인에게 넘긴 것으로 보입니다',
        '정상 ' + th.warrantyMax + '만원 이내 · 계약서 항목 확인');
      pen(12);
    } else if (fees.warranty > man(th.warrantyMax)) {
      add('warn', 'warranty', '성능보증보험료 ' + manTxt(fees.warranty) + ' 별도 청구 — 매매업자 부담 항목인지 확인하세요',
        '정상 ' + th.warrantyMax + '만원 이내 · 계약서 항목 확인');
      pen(6);
    }

    /* 11. 이전등록비 */
    if (reg.entered && reg.underPct >= th.regUnderPct && -reg.gap >= man(th.regUnderAmt)) {
      add('warn', 'reg', '이전등록비가 추정(' + manTxt(reg.estimate) + ')보다 ' + manTxt(-reg.gap) + ' 적습니다 — 계약서 금액을 낮춰 신고하면 취득세 과소신고가 됩니다',
        '취득세 ' + reg.rate + '% 기준 · 실제 거래금액으로 기재');
      pen(5);
    } else if (reg.entered && reg.gap > man(30)) {
      add('warn', 'reg', '이전등록비가 추정보다 ' + manTxt(reg.gap) + ' 많습니다 — 항목별 내역을 요구하세요', '추정 ' + manTxt(reg.estimate));
    }

    /* 12. 현 상태 매각(성능보증 면책) 특약 */
    var danger = (sem.flood !== 'none') || (sem.frame !== 'none') || sem.totalLoss || (sem.odo !== 'normal') || (sem.recall > 0);
    if (fees.asIs) {
      if (danger) {
        add('bad', 'asIs', '"현 상태 매각" 면책 특약 + 기록부상 하자 — 하자를 안고 사라는 조건입니다. 특약 삭제 없이는 계약하지 마세요',
          '기록부에 없는 하자·고의 은폐에는 특약도 효력이 없습니다(약관규제법 제7조)');
        pen(18);
      } else {
        add('warn', 'asIs', '"현 상태 매각" 면책 특약 — 기록부 기재 하자는 보증에서 빠집니다. 30일 하자 보증 조항을 요구하세요',
          '소비자분쟁해결기준: 30일·2,000km 이내 주요 하자 보상');
        pen(10);
      }
    } else {
      add('ok', 'asIs', '성능보증 면책 특약 없음', '30일·2,000km 하자 보증 적용 가능');
    }

    /* 13. 초기 정비비 */
    if (repairSum >= man(th.repairBad)) {
      add('bad', 'repair', '초기 정비비 ' + manTxt(repairSum) + ' 추정 — 대금에서 빼거나 매도인 수리를 조건으로 하세요',
        (R.repairs || []).length + '건 · 기록부 기재 기준');
      pen(12);
    } else if (repairSum >= man(th.repairWarn)) {
      add('warn', 'repair', '초기 정비비 ' + manTxt(repairSum) + ' 추정 — 견적서를 받아 협상 재료로 쓰세요', (R.repairs || []).length + '건');
      pen(5);
    }

    /* 14. 시세 대비 실질 부담 */
    if (car.market > 0) {
      if (total.vsMarketPct >= th.premiumBad) {
        add('bad', 'premium', '세금 제외 인수원가가 시세보다 ' + manTxt(total.vsMarket) + ' 비쌉니다 — 표시가만 보면 알 수 없는 과대 지급',
          '정비·수수료 포함 ' + manTxt(total.netOfTax) + ' · 시세 ' + manTxt(car.market));
      } else if (total.vsMarketPct >= th.premiumWarn) {
        add('warn', 'premium', '정비·수수료를 더하면 시세보다 ' + manTxt(total.vsMarket) + ' 비쌉니다', '시세 대비 ' + pctTxt(total.vsMarketPct));
      } else if (total.vsMarketPct <= -th.premiumWarn) {
        add('ok', 'premium', '정비·수수료를 더해도 시세보다 ' + manTxt(-total.vsMarket) + ' 쌉니다', '시세 대비 ' + pctTxt(total.vsMarketPct));
      }
    }

    /* 15. 주행 패턴 */
    if (car.age >= 1 && car.km > 0) {
      if (car.kmPerYear >= th.kmPerYearBad) {
        add('bad', 'mileage', '연평균 ' + nf(Math.round(car.kmPerYear)) + 'km — 고주행 차량입니다. 하체·미션·타이어 소모품 상태를 확인하세요',
          car.age + '년 · ' + nf(car.km) + 'km');
        pen(8);
      } else if (car.kmPerYear >= th.kmPerYearWarn) {
        add('warn', 'mileage', '연평균 ' + nf(Math.round(car.kmPerYear)) + 'km — 평균보다 많은 주행', car.age + '년 · ' + nf(car.km) + 'km');
        pen(4);
      } else if (car.kmPerYear > 0 && car.kmPerYear < th.lowKmPerYear && car.age >= th.ageLowKm) {
        add('warn', 'mileage', '연평균 ' + nf(Math.round(car.kmPerYear)) + 'km — 연식 대비 주행이 너무 적습니다. 실주행·계기판을 다시 확인하세요',
          car.age + '년 · ' + nf(car.km) + 'km');
        pen(5);
      } else {
        add('ok', 'mileage', '연평균 ' + nf(Math.round(car.kmPerYear)) + 'km — 정상 주행 범위', car.age + '년 · ' + nf(car.km) + 'km');
      }
    }

    /* 16. 잔존가치 손실 */
    if (loss.rate >= th.lossBad) {
      add('bad', 'loss', '잔존가치 손실 ' + manTxt(loss.amount) + ' 추정(' + loss.rate + '%) — 되팔 때 그대로 손실로 남습니다',
        loss.parts.map(function (p) { return p.label + ' −' + p.rate + '%'; }).join(' · '));
    } else if (loss.rate >= th.lossWarn) {
      add('warn', 'loss', '잔존가치 손실 ' + manTxt(loss.amount) + ' 추정(' + loss.rate + '%)', loss.parts.map(function (p) { return p.label + ' −' + p.rate + '%'; }).join(' · '));
    } else {
      add('ok', 'loss', '잔존가치 손실 요인 없음', '기록부 기재 기준');
    }

    score = clamp(Math.round(score), 0, 100);
    var grade = score >= th.gradeOk ? 'ok' : (score >= th.gradeWarn ? 'warn' : 'bad');
    var critical = f.some(function (x) {
      if (x.level !== 'bad') return false;
      if (['sem', 'frame', 'flood', 'totalLoss', 'odo', 'asIs'].indexOf(x.key) >= 0) return true;
      if (x.key === 'leak' && sem.engLeak === 'flow') return true;
      if (x.key === 'corrosion' && (sem.corrosion || 0) >= 2) return true;
      if (x.key === 'panel' && (sem.panelSwap || 0) >= 2) return true;
      return false;
    });
    if (critical) grade = 'bad';
    var worst = 'ok';
    f.forEach(function (x) {
      if (x.level === 'bad') worst = 'bad';
      else if (x.level === 'warn' && worst !== 'bad') worst = 'warn';
    });
    /* 점수가 높아도 지적 사항이 있으면 '적정'으로 두지 않는다 */
    if (worst !== 'ok' && grade === 'ok') grade = 'warn';
    return { level: grade, worst: worst, score: score, gradeLabel: LEVEL_LABEL[grade], findings: f };
  }

  /* ── 현장 체크리스트 (입력에 따라 바뀐다) ── */
  function checklist(res) {
    var R = res || {};
    var sem = R.sem || {};
    var fees = R.fees || {};
    var car = R.car || {};
    var out = [];
    function add(text, note) { out.push({ text: text, note: note || '' }); }

    add('차대번호가 성능·상태점검기록부·자동차등록증과 같은지 대조', '차대번호 위치: 앞 유리 하단·엔진룸·도어 프레임');
    add('주행거리 계기판 · 기록부 · 보험이력 세 곳의 주행거리 대조', car.km ? '표기 ' + nf(car.km) + 'km' : '');
    if (sem.flood !== 'none' || sem.corrosion > 0) {
      add('안전벨트 텐션 하부·시트 레일·실내 배선 커넥터 부식 확인', '물때·녹·이물질이 있으면 침수 의심');
      add('트렁크 스페어타이어 하우스·카펫 밑 물때와 배수 플러그 확인', '');
      add('에어컨·히터 송풍구 안쪽 흙먼지, 실내 시트 볼트 녹 확인', '');
    }
    if (sem.frame !== 'none') {
      add('리프트에 올려 프레임·사이드멤버·휠하우스 용접 자국 확인', '정비소 동반 권장');
      add('도장 두께 측정기로 패널별 두께 편차 확인', '200µm 이상이면 재도장');
    }
    if (sem.panelWeld > 0 || sem.panelSwap > 0) {
      add('판금·교환 패널의 볼트 도색 흔적·용접 자국·유리 제조일 확인', '유리 제조일이 차량 연식보다 늦으면 교환 흔적');
    }
    if (sem.engLeak !== 'none' || sem.trsLeak !== 'none') {
      add('시동 30분 뒤 주차 자리에 오일 자국이 떨어지는지 확인', '방울이 맺히면 누유 진행 중');
      add('엔진 오일팬·밸브커버·미션 케이스 주변 누유·세척 흔적 확인', '누유 세척 후 감춘 경우 많음');
    }
    if (sem.coolLeak) add('라디에이터·호스 연결부 냉각수 색과 냄새 확인', '');
    if (sem.steerLeak) add('파워스티어링 오일 리저버·랙 부트 누유 확인', '');
    if (sem.odo !== 'normal') {
      add('계기판 탈거 나사 자국, 페달·시트·핸들 마모도와 주행거리 비교', '마모가 많은데 주행이 적으면 조작 의심');
    }
    if (sem.recall > 0) add('자동차리콜센터에서 차대번호로 미조치 리콜 확인', '무상 조치 대상');
    if (sem.rental || sem.totalLoss || sem.flood !== 'none' || sem.claims >= 2) {
      add('보험개발원 자동차 사고이력 조회(사고·침수·전손) 결과지 확인', '매도인이 조회 동의해야 함');
    }
    add('콜드 스타트 시 흰 연기·푸른 연기, 변속 충격, 하체 소음 확인', '');
    add('타이어 DOT 4자리(제조연도)·브레이크 패드·배터리 제조일 확인', '');
    if (fees.asIs) add('계약서 특약란의 "현 상태 매각" 문구 원문 확인', '삭제 또는 하자 보증 조항 삽입 요구');
    add('매매업자 등록증·보증보험 가입증, 계약서 특약란 공란 여부 확인', '');
    return out;
  }

  /* ── 딜러 질의 문구 ── */
  function questions(res) {
    var R = res || {};
    var sem = R.sem || {};
    var fees = R.fees || {};
    var comm = R.commission || { over: 0, sum: 0 };
    var reg = R.reg || {};
    var out = [];
    function add(text) { out.push(text); }

    add('성능·상태점검기록부 원본을 차대번호와 대조해서 보여 주세요. 사본만 있으면 발급일도 확인하고 싶습니다');
    if (sem.flood === 'suspect' || sem.corrosion >= 1) {
      add('안전벨트 하부·시트 레일 부식이 보이는데, 침수 이력 조회 결과를 보험개발원 기준으로 출력해 주세요');
    }
    if (sem.frame !== 'none') add('골격 수정·교환 이력의 사고 견적서와 정비 내역서를 보여 주세요. 수리 위치도 알려 주세요');
    if (sem.odo !== 'normal') add('주행거리 이력(보험·정비·정기검사) 최근 3년치를 출력해 주세요. 계기판 교환 이력이 있나요');
    if (comm.over > 0) {
      add('매도비와 알선수수료 ' + manTxt(comm.sum) + '의 산정 근거를 계약서에 적어 주세요. 사전에 고지받은 금액인가요');
    }
    if (fees.warranty > 0) add('성능보증보험료 ' + manTxt(fees.warranty) + '을 매수인이 내는 근거를 주세요. 매매업자 부담 항목 아닌가요');
    if (sem.missing) add('성능·상태점검기록부 없이 계약할 수 없습니다. 점검 후 기록부를 발급해 주세요');
    if (fees.asIs) add('"현 상태 매각" 특약은 기록부에 없는 하자에는 효력이 없습니다. 특약을 빼고 30일 하자 보증 조항을 넣어 주세요');
    if (sem.recall > 0) add('미조치 리콜 ' + sem.recall + '건은 매도 전에 무상 조치해 주세요');
    if (sem.claims >= 3) add('보험 사고이력 ' + sem.claims + '건의 사고 견적과 수리 위치를 이력서로 보여 주세요');
    if (reg.entered && reg.underPct >= (R.thresholds ? R.thresholds.regUnderPct : TH.regUnderPct)) {
      add('계약서 금액을 실제 거래금액으로 기재해 주세요. 낮게 신고하면 취득세 과소신고가 됩니다');
    }
    if ((R.repairSum || 0) > 0) add('기록부에 적힌 하자 수리 견적서를 주세요. 대금에서 조정하거나 매도인 수리를 조건으로 하고 싶습니다');
    add('계약금 넣기 전에 정밀점검 결과를 확인하고, 중대 하자 발견 시 계약 해지·계약금 반환 조항을 넣어 주세요');
    return out;
  }

  /* ── 요약 문구 ── */
  function summary(res, j) {
    var R = res || {}, J = j || judge(R);
    var L = [];
    L.push('[UsedCar SEM Guard] 중고차 인수 검증 — ' + (R.car ? R.car.name : '입력 차량'));
    L.push('판정: ' + LEVEL_LABEL[J.level] + ' (안전점수 ' + J.score + '/100)');
    L.push('표시가 ' + manTxt(R.car.price) + ' · 시세 ' + manTxt(R.car.market) + ' · 괴리 ' + pctTxt(R.gap.pct));
    L.push('부대비용 ' + manTxt(R.fees.total) + '(매도 ' + manTxt(R.fees.sell) + '/알선 ' + manTxt(R.fees.broker) + '/보증 ' + manTxt(R.fees.warranty) + '/등록 ' + manTxt(R.fees.reg) + ')');
    L.push('초기 정비 추정 ' + manTxt(R.repairSum) + ' · 실제 총 인수비용 ' + manTxt(R.total.acquire));
    L.push('세금 제외 인수원가 ' + manTxt(R.total.netOfTax) + ' (시세 대비 ' + pctTxt(R.total.vsMarketPct) + ') · 잔존가치 손실 ' + manTxt(R.loss.amount));
    var bad = J.findings.filter(function (f) { return f.level === 'bad'; });
    var warn = J.findings.filter(function (f) { return f.level === 'warn'; });
    L.push('위험 ' + bad.length + '건 · 주의 ' + warn.length + '건');
    bad.concat(warn).forEach(function (f) { L.push('- [' + LEVEL_LABEL[f.level] + '] ' + f.text + (f.detail ? ' (' + f.detail + ')' : '')); });
    return L.join('\n');
  }

  /* ── 프리셋 ── */
  var PRESETS = [
    {
      id: 'clean', label: '무사고 1인신조 5만km', sub: '적정',
      note: '1인 신조 무사고 매물. 표시가가 시세보다 조금 낮고 기록부에 누유·판금이 없습니다. 검증 결과가 적정으로 나와야 기준선이 맞습니다',
      v: {
        car: { name: '2020 그랜저 IG 2.5 프리미엄', price: 1830, market: 1880, year: 2020, km: 51000, fuel: 'gasoline' },
        sem: { missing: false, engLeak: 'none', trsLeak: 'none', coolLeak: false, steerLeak: false, panelWeld: 0, panelSwap: 0, frame: 'none', flood: 'none', totalLoss: false, rental: false, claims: 0, odo: 'normal', recall: 0, corrosion: 0 },
        fees: { sellFee: 20, brokerFee: 0, warrantyFee: 0, regFee: 0, asIs: false }
      }
    },
    {
      id: 'mist', label: '미세누유 2곳 + 판금 2패널', sub: '주의',
      note: '엔진·변속기 미세누유에 판금 2패널, 매도비 60만원. 치명적이지 않지만 정비비와 수수료를 대금에서 빼야 하는 매물입니다',
      v: {
        car: { name: '2017 투싼 1.7 디젤', price: 1150, market: 1320, year: 2017, km: 118000, fuel: 'diesel' },
        sem: { missing: false, engLeak: 'mist', trsLeak: 'mist', coolLeak: false, steerLeak: false, panelWeld: 2, panelSwap: 0, frame: 'none', flood: 'none', totalLoss: false, rental: false, claims: 1, odo: 'normal', recall: 1, corrosion: 0 },
        fees: { sellFee: 60, brokerFee: 0, warrantyFee: 0, regFee: 0, asIs: false }
      }
    },
    {
      id: 'flood', label: '침수 의심 + 보증 면책', sub: '위험',
      note: '안전벨트·시트 레일 부식 2곳에 리콜 미조치 2건, 침수 의심 흔적. "현 상태 매각" 특약까지 붙은 매물입니다',
      v: {
        car: { name: '2016 K5 2.0 프레스티지', price: 890, market: 1150, year: 2016, km: 165000, fuel: 'gasoline' },
        sem: { missing: false, engLeak: 'drip', trsLeak: 'none', coolLeak: true, steerLeak: false, panelWeld: 3, panelSwap: 1, frame: 'repair', flood: 'suspect', totalLoss: false, rental: false, claims: 4, odo: 'normal', recall: 2, corrosion: 2 },
        fees: { sellFee: 30, brokerFee: 20, warrantyFee: 40, regFee: 0, asIs: true }
      }
    },
    {
      id: 'bait', label: '허위 저가 미끼매물', sub: '위험',
      note: '시세 1,090만원 차량을 690만원에 올린 매물. 알선수수료 130만·보증료 120만을 붙여 실제로는 시세보다 비쌉니다',
      v: {
        car: { name: '2018 아반떼 AD 1.6 스마트', price: 690, market: 1090, year: 2018, km: 96000, fuel: 'gasoline' },
        sem: { missing: false, engLeak: 'mist', trsLeak: 'none', coolLeak: false, steerLeak: false, panelWeld: 1, panelSwap: 0, frame: 'none', flood: 'none', totalLoss: false, rental: false, claims: 2, odo: 'suspect', recall: 0, corrosion: 0 },
        fees: { sellFee: 80, brokerFee: 130, warrantyFee: 120, regFee: 0, asIs: true }
      }
    }
  ];

  return {
    VERSION: VERSION,
    FUELS: FUELS, ENG_STAGES: ENG_STAGES, TRS_STAGES: TRS_STAGES,
    FRAME_STATES: FRAME_STATES, FLOOD_STATES: FLOOD_STATES, ODO_STATES: ODO_STATES,
    LEVEL_LABEL: LEVEL_LABEL, REPAIR: REPAIR, THRESHOLDS: TH, PRESETS: PRESETS,
    num: num, int: int, clamp: clamp, roundTo: roundTo, pctOf: pctOf,
    man: man, nf: nf, wonTxt: wonTxt, manTxt: manTxt, pctTxt: pctTxt,
    norm: norm, carAge: carAge, gapOf: gapOf, repairItems: repairItems, lossOf: lossOf,
    regOf: regOf, commissionOf: commissionOf,
    compute: compute, judge: judge, checklist: checklist, questions: questions, summary: summary
  };
});
