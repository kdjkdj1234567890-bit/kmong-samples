/* AutoBill Guard — 정비견적 과잉청구 진단 엔진
   브라우저와 Node 양쪽에서 동작하는 순수 로직 (서버 전송 없음) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ABG = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ── 차종 기준 ─────────────────────────────
     시간당 공임(원/h)과 부품 시세 계수 — 일반 정비소 기준 참고치 */
  var VEHICLES = {
    light:   { id: 'light',   label: '경차',   rate: 26000, partsMult: 0.85 },
    compact: { id: 'compact', label: '준중형', rate: 33000, partsMult: 1.00 },
    suv:     { id: 'suv',     label: 'SUV',    rate: 38000, partsMult: 1.12 },
    imported:{ id: 'imported',label: '수입차', rate: 55000, partsMult: 1.90 }
  };

  var VENUES = {
    general: { id: 'general', label: '일반 정비소', laborMult: 1.00, partsMult: 1.00 },
    dealer:  { id: 'dealer',  label: '제조사 서비스센터', laborMult: 1.75, partsMult: 1.25 }
  };

  /* ── 표준 작업 카탈로그 ─────────────────────
     labor: [최소, 최대] 표준 공임시간(h) — 행 단위 (laborPerQty면 수량 곱)
     parts: [최소, 최대] 부품가(원) — 준중형 일반 정비소 기준 1개당 */
  var CATALOG = [
    { id: 'engine_oil',   label: '엔진오일 교환',      keys: ['엔진오일교환', '엔진오일', '엔진오일갈이', '오일교환'], labor: [0.5, 1.0],  parts: [35000, 80000],  cat: '엔진' },
    { id: 'oil_filter',   label: '엔진오일 필터',      keys: ['엔진오일필터', '오일필터'], labor: [0.1, 0.3], parts: [8000, 20000], cat: '엔진' },
    { id: 'air_filter',   label: '에어필터',           keys: ['에어필터', '에어크리너', '에어클리너'], labor: [0.1, 0.3], parts: [12000, 32000], cat: '엔진' },
    { id: 'cabin_filter', label: '에어컨 필터',        keys: ['에어컨필터', '실내필터', '캐빈필터'], labor: [0.1, 0.3], parts: [15000, 45000], cat: '냉방' },
    { id: 'spark_plug',   label: '점화플러그',         keys: ['점화플러그', '스파크플러그'], labor: [0.2, 0.4], parts: [10000, 25000], cat: '엔진', laborPerQty: true },
    { id: 'engine_flush', label: '엔진 플러싱',        keys: ['엔진플러싱', '엔진내부세척', '엔진세척', '플러싱'], labor: [0.5, 1.0], parts: [15000, 35000], cat: '엔진', additive: true, why: '정기 엔진오일 교환에 통상 포함되지 않는 별도 세척 작업' },
    { id: 'fuel_add',     label: '연료첨가제',         keys: ['연료첨가제', '인젝터클리너', '인젝터세척', '연료세정'], labor: [0.1, 0.3], parts: [12000, 30000], cat: '엔진', additive: true, why: '연료계 세정제는 정기 교환 항목이 아니라 필요성 판단이 필요한 선택 작업' },
    { id: 'throttle',     label: '스로틀바디 청소',    keys: ['스로틀바디', '스로틀청소'], labor: [0.4, 1.0], parts: [20000, 45000], cat: '엔진', additive: true, why: '증상이 없으면 정기 정비에 넣지 않는 선택 작업' },
    { id: 'urea',         label: '요소수 보충',        keys: ['요소수'], labor: [0.1, 0.3], parts: [10000, 25000], cat: '엔진' },
    { id: 'pad_front',    label: '브레이크 패드(앞)',  keys: ['브레이크패드앞', '브레이크패드프론트', '앞브레이크패드', '전륜패드', '앞패드', '브레이크패드'], labor: [0.6, 1.2], parts: [45000, 100000], cat: '브레이크' },
    { id: 'pad_rear',     label: '브레이크 패드(뒤)',  keys: ['브레이크패드뒤', '브레이크패드리어', '뒷브레이크패드', '후륜패드', '뒷패드', '리어패드'], labor: [0.6, 1.2], parts: [40000, 90000], cat: '브레이크' },
    { id: 'rotor_front',  label: '브레이크 디스크(앞)',keys: ['브레이크디스크앞', '브레이크로터앞', '앞디스크', '전륜디스크', '브레이크디스크', '브레이크로터'], labor: [1.0, 2.0], parts: [90000, 200000], cat: '브레이크' },
    { id: 'rotor_rear',   label: '브레이크 디스크(뒤)',keys: ['브레이크디스크뒤', '브레이크로터뒤', '뒷디스크', '후륜디스크'], labor: [1.0, 2.0], parts: [80000, 180000], cat: '브레이크' },
    { id: 'brake_fluid',  label: '브레이크 오일 교환', keys: ['브레이크오일'], labor: [0.4, 0.8], parts: [12000, 30000], cat: '브레이크' },
    { id: 'brake_clean',  label: '브레이크 클리너',    keys: ['브레이크클리너', '브레이크세척'], labor: [0.2, 0.5], parts: [8000, 20000], cat: '브레이크', additive: true, why: '패드 교체 시 기본 작업에 포함되는 소모품 성격' },
    { id: 'alignment',    label: '휠얼라인먼트',       keys: ['휠얼라인먼트', '얼라인먼트', '바퀴정렬'], labor: [0.5, 1.0], parts: [20000, 50000], cat: '하체' },
    { id: 'lower_arm',    label: '로어암 교체',        keys: ['로어암', '로우암', '하부암'], labor: [1.0, 2.0], parts: [70000, 180000], cat: '하체' },
    { id: 'ball_joint',   label: '볼조인트 교체',      keys: ['볼조인트'], labor: [1.0, 2.0], parts: [40000, 95000], cat: '하체' },
    { id: 'tie_rod',      label: '타이로드엔드 교체',  keys: ['타이로드엔드', '타이로드', '타이엔드'], labor: [0.8, 1.5], parts: [35000, 80000], cat: '하체' },
    { id: 'stab_link',    label: '스태빌라이저 링크',  keys: ['스태빌라이저', '스테빌라이저', '스태빌링크'], labor: [0.5, 1.0], parts: [20000, 55000], cat: '하체' },
    { id: 'shock',        label: '쇼크업소버 교체',    keys: ['쇼크업소버', '쇼크압소버', '스트럿'], labor: [1.0, 2.0], parts: [90000, 220000], cat: '하체' },
    { id: 'coolant',      label: '냉각수 교환',        keys: ['냉각수'], labor: [0.6, 1.2], parts: [20000, 55000], cat: '냉각' },
    { id: 'mission_oil',  label: '미션오일 교환',      keys: ['미션오일교환', '미션오일', '변속기오일교환', '변속기오일', 'ATF'], labor: [0.8, 1.5], parts: [80000, 190000], cat: '구동' },
    { id: 'ps_oil',       label: '파워스티어링 오일',  keys: ['파워스티어링오일', '파워오일'], labor: [0.4, 0.8], parts: [15000, 40000], cat: '조향' },
    { id: 'wiper',        label: '와이퍼 블레이드',    keys: ['와이퍼'], labor: [0.1, 0.3], parts: [15000, 55000], cat: '기타' },
    { id: 'battery',      label: '배터리 교체',        keys: ['배터리'], labor: [0.3, 0.6], parts: [80000, 240000], cat: '전장' },
    { id: 'ac_gas',       label: '에어컨 냉매 보충',   keys: ['냉매', '에어컨가스'], labor: [0.5, 1.0], parts: [40000, 90000], cat: '냉방' },
    { id: 'rad_flush',    label: '라디에이터 플러싱',  keys: ['라디에이터플러싱', '라디에이터세척'], labor: [0.5, 1.0], parts: [20000, 45000], cat: '냉각', additive: true, why: '냉각수 정기 교환에 포함되지 않는 별도 세척 작업' },
    { id: 'tire',         label: '타이어 교체',        keys: ['타이어교체', '타이어'], labor: [0.2, 0.5], parts: [60000, 220000], cat: '타이어', laborPerQty: true },
    { id: 'tire_rot',     label: '타이어 로테이션',    keys: ['타이어로테이션', '로테이션'], labor: [0.2, 0.4], parts: [0, 20000], cat: '타이어' },
    { id: 'inspect',      label: '하체·기본 점검',     keys: ['하체점검', '기본점검', '차량점검', '하체'], labor: [0.3, 0.8], parts: [0, 30000], cat: '점검' }
  ];

  /* ── 묶음 작업 중복 공임 규칙 ───────────────
     a 작업에 b 작업의 해체·재조립이 포함되면 b 공임 일부가 중복 */
  var COMBOS = [
    { a: 'lower_arm',  b: 'ball_joint',  ratio: 0.5,
      why: '로어암 어셈블리 교체에는 볼조인트 분리·재조립이 포함돼요' },
    { a: 'pad_front',  b: 'rotor_front', ratio: 0.5,
      why: '디스크(로터) 교체에는 패드 탈거·장착이 포함돼요' },
    { a: 'pad_rear',   b: 'rotor_rear',  ratio: 0.5,
      why: '디스크(로터) 교체에는 패드 탈거·장착이 포함돼요' },
    { a: 'tie_rod',    b: 'alignment',   ratio: 0, why: '' }
  ];

  var SAMPLES = [
    {
      id: 'oil',
      title: '엔진오일 + 첨가제 3종',
      sub: '정기 교환에 세척·첨가제를 끼워 넣은 흔한 견적',
      vehicle: 'compact', venue: 'general',
      items: [
        { name: '엔진오일 교환', parts: 98000, labor: 35000, qty: 1 },
        { name: '엔진오일 필터', parts: 18000, labor: 8000, qty: 1 },
        { name: '에어필터', parts: 55000, labor: 12000, qty: 1 },
        { name: '엔진 플러싱', parts: 45000, labor: 30000, qty: 1 },
        { name: '연료첨가제', parts: 38000, labor: 15000, qty: 1 },
        { name: '인젝터 클리너', parts: 55000, labor: 25000, qty: 1 }
      ]
    },
    {
      id: 'brake',
      title: '브레이크 패드·디스크',
      sub: '패드까지 닳지 않았는데 로터를 함께 갈자는 견적',
      vehicle: 'suv', venue: 'general',
      items: [
        { name: '브레이크 패드(앞)', parts: 165000, labor: 60000, qty: 1 },
        { name: '브레이크 디스크(앞)', parts: 380000, labor: 120000, qty: 1 },
        { name: '브레이크 패드(뒤)', parts: 140000, labor: 55000, qty: 1 },
        { name: '브레이크 오일 교환', parts: 55000, labor: 40000, qty: 1 },
        { name: '브레이크 클리너', parts: 25000, labor: 15000, qty: 1 }
      ]
    },
    {
      id: 'suspension',
      title: '하체 수리 중복',
      sub: '같은 해체 작업인데 공임을 두 번 받는 견적',
      vehicle: 'compact', venue: 'general',
      items: [
        { name: '로어암 교체(좌)', parts: 120000, labor: 95000, qty: 1 },
        { name: '로어암 교체(우)', parts: 120000, labor: 95000, qty: 1 },
        { name: '볼조인트 교체(좌)', parts: 65000, labor: 70000, qty: 1 },
        { name: '볼조인트 교체(우)', parts: 65000, labor: 70000, qty: 1 },
        { name: '타이로드엔드 교체', parts: 55000, labor: 45000, qty: 1 },
        { name: '휠얼라인먼트', parts: 20000, labor: 30000, qty: 1 },
        { name: '하체 점검', parts: 0, labor: 20000, qty: 1 }
      ]
    }
  ];

  var TH = { over: 1.30, caution: 1.10 };

  function parseMoney(v) {
    if (typeof v === 'number') return isFinite(v) ? Math.max(0, Math.round(v)) : 0;
    if (!v) return 0;
    var n = String(v).replace(/[^0-9]/g, '');
    return n ? parseInt(n, 10) : 0;
  }

  function fmt(n) {
    n = Math.round(Number(n) || 0);
    return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function norm(s) {
    return String(s || '').toLowerCase()
      .replace(/[\s()\[\]{}·ㆍ\/\\]/g, '')
      .replace(/[（）]/g, '');
  }

  /* 이름에서 카탈로그 항목 찾기 — 가장 긴 키가 이김 */
  function matchItem(name) {
    var n = norm(name);
    if (!n) return null;
    var best = null, bestLen = 0;
    for (var i = 0; i < CATALOG.length; i++) {
      var c = CATALOG[i];
      for (var k = 0; k < c.keys.length; k++) {
        var key = norm(c.keys[k]);
        if (key && n.indexOf(key) !== -1 && key.length > bestLen) {
          best = c; bestLen = key.length;
        }
      }
    }
    return best;
  }

  function vehicleOf(v) { return VEHICLES[v] || VEHICLES.compact; }
  function venueOf(v) { return VENUES[v] || VENUES.general; }

  /* 행 하나 계산 */
  function evaluateRow(row, veh, ven) {
    var qty = Math.max(1, Math.min(99, parseInt(row.qty, 10) || 1));
    var parts = parseMoney(row.parts);
    var labor = parseMoney(row.labor);
    var quote = parts * qty + labor;
    var cat = row.cat || matchItem(row.name);
    var out = {
      name: String(row.name || '').trim(),
      qty: qty, parts: parts, labor: labor, quote: quote,
      catId: cat ? cat.id : null,
      matched: !!cat,
      level: '미확인',
      savings: 0,
      fair: quote,
      issues: [],
      ref: null
    };
    if (!cat) return out;

    var pm = veh.partsMult * ven.partsMult;
    var rate = veh.rate * ven.laborMult;
    var hMin = cat.labor[0], hMax = cat.labor[1];
    if (cat.laborPerQty) { hMin *= qty; hMax *= qty; }
    var partsMin = Math.round(cat.parts[0] * pm);
    var partsMax = Math.round(cat.parts[1] * pm);
    var laborMin = Math.round(hMin * rate);
    var laborMax = Math.round(hMax * rate);
    out.ref = {
      partsMin: partsMin, partsMax: partsMax,
      laborMin: laborMin, laborMax: laborMax,
      hourMin: Math.round(hMin * 100) / 100, hourMax: Math.round(hMax * 100) / 100,
      rate: rate
    };

    var issues = [];

    if (cat.additive) {
      issues.push({ type: '불필요 첨가제', level: '과잉', detail: cat.why });
      out.fair = 0;
      out.savings = quote;
      out.level = '과잉';
      out.issues = issues;
      return out;
    }

    /* 과다 부품가 */
    var partQuote = parts * qty;
    if (partsMax > 0 && partQuote > partsMax * qty * TH.caution) {
      var over = partQuote / (partsMax * qty);
      issues.push({
        type: '과다 부품가',
        level: over > TH.over ? '과잉' : '주의',
        detail: '부품 시세 상한 ' + fmt(partsMax * qty) + '원 대비 ' + fmt(partQuote) + '원 (' + Math.round((over - 1) * 100) + '% 높음)'
      });
    }
    /* 부품 등급 확인 — 시세 하한보다 크게 낮으면 재생·중고 의심 */
    if (partsMin > 0 && partQuote > 0 && partQuote < partsMin * qty * 0.6) {
      issues.push({
        type: '부품 등급 확인',
        level: '주의',
        detail: '시세 하한 ' + fmt(partsMin * qty) + '원보다 낮아요 — 재생·중고 부품 여부 확인 필요'
      });
    }
    /* 과다 공임 */
    if (laborMax > 0 && labor > laborMax * TH.caution) {
      var lr = labor / laborMax;
      issues.push({
        type: '과다 공임',
        level: lr > TH.over ? '과잉' : '주의',
        detail: '표준 공임 ' + out.ref.hourMin + '~' + out.ref.hourMax + '시간 × ' + fmt(rate) + '원 = 최대 ' + fmt(laborMax) + '원인데 ' + fmt(labor) + '원 청구'
      });
    }
    if (labor === 0 && laborMin > 0 && cat.cat !== '점검' && !/얼라인/.test(cat.label)) {
      issues.push({ type: '공임 누락', level: '주의', detail: '공임이 0원으로 잡혀 있어요 — 나중에 별도 청구되는지 확인 필요' });
    }

    if (issues.length) {
      var worst = '정상';
      issues.forEach(function (it) { if (it.level === '과잉') worst = '과잉'; else if (it.level === '주의' && worst !== '과잉') worst = '주의'; });
      out.level = worst;
    } else {
      out.level = '정상';
    }
    /* 절감액은 항목별 초과분만 합산 — 부품 초과 + 공임 초과 */
    var partOver = partsMax > 0 ? Math.max(0, partQuote - partsMax * qty) : 0;
    var laborOver = Math.max(0, labor - laborMax);
    out.savings = Math.round(partOver + laborOver);
    out.fair = Math.max(0, quote - out.savings);
    out.issues = issues;
    return out;
  }

  function diagnose(input) {
    input = input || {};
    var veh = vehicleOf(input.vehicle);
    var ven = venueOf(input.venue);
    var rowsIn = Array.isArray(input.items) ? input.items : [];
    var rows = rowsIn.map(function (r) { return evaluateRow(r, veh, ven); });

    /* 묶음 중복 공임 */
    rows.forEach(function (r) {
      if (!r.catId || r.quote === 0) return;
      COMBOS.forEach(function (rule) {
        if (rule.ratio <= 0) return;
        if (r.catId !== rule.b) return;
        var partner = rows.filter(function (p) { return p.catId === rule.a && p !== r; })[0];
        if (!partner) return;
        var cap = r.ref ? r.ref.laborMax : r.labor;
        var dup = Math.round(Math.min(r.labor, cap) * rule.ratio);
        if (dup <= 0) return;
        r.fair = Math.max(0, r.fair - dup);
        r.savings += dup;
        r.level = '과잉';
        r.issues.push({ type: '중복 공임', level: '과잉', detail: rule.why + ' — 공임 ' + fmt(dup) + '원 중복 추정' });
      });
    });

    var quoted = 0, fair = 0, savings = 0, counts = { '정상': 0, '주의': 0, '과잉': 0, '미확인': 0 };
    rows.forEach(function (r) {
      quoted += r.quote; fair += r.fair; savings += r.savings;
      counts[r.level] = (counts[r.level] || 0) + 1;
    });

    var result = {
      vehicle: veh, venue: ven,
      rows: rows,
      totals: {
        quoted: quoted,
        fair: fair,
        savings: savings,
        savingsPct: quoted > 0 ? Math.round(savings / quoted * 100) : 0,
        counts: counts,
        flagged: counts['과잉'] + counts['주의']
      },
      questions: buildQuestions(rows),
      hasUnknown: counts['미확인'] > 0
    };
    result.script = buildScript(result);
    return result;
  }

  function buildQuestions(rows) {
    var qs = [];
    var seen = {};
    rows.forEach(function (r) {
      if (!r.issues.length) return;
      r.issues.forEach(function (it) {
        if (seen[it.type + r.name]) return;
        seen[it.type + r.name] = 1;
        var q = '';
        if (it.type === '불필요 첨가제') {
          q = r.name + '은 정기 정비에 통상 포함되지 않는 별도 작업으로 보입니다. 이번 견적에 넣은 사유를 알려 주실 수 있나요';
        } else if (it.type === '중복 공임') {
          q = r.name + ' 공임이 다른 작업과 겹쳐 보입니다. 같은 해체 작업으로 진행되는데 공임이 중복 계산된 건 아닌지 확인 부탁드립니다';
        } else if (it.type === '과다 부품가') {
          q = r.name + ' 부품가가 일반 시세 상한(' + fmt(r.ref.partsMax * r.qty) + '원)보다 높습니다. 순정인지 애프터마켓인지와 단가 산출 근거를 알려 주실 수 있나요';
        } else if (it.type === '과다 공임') {
          q = r.name + ' 공임이 표준 공임시간(' + r.ref.hourMax + '시간) 기준보다 높습니다. 실제 작업 시간과 공임 기준표를 확인할 수 있을까요';
        } else if (it.type === '부품 등급 확인') {
          q = r.name + ' 부품가가 일반 시세보다 낮습니다. 재생이나 중고 부품이 아닌지 확인 부탁드립니다';
        } else if (it.type === '공임 누락') {
          q = r.name + ' 공임이 0원으로 되어 있는데, 나중에 별도로 청구되는 항목인지 확인 부탁드립니다';
        }
        if (q) qs.push(q);
      });
    });
    return qs;
  }

  function buildScript(result) {
    var t = result.totals;
    var L = [];
    L.push('안녕하세요 정비 견적 확인 부탁드립니다');
    L.push('');
    L.push('차량 구분: ' + result.vehicle.label + ' / 비교 기준: ' + result.venue.label);
    L.push('청구 합계: ' + fmt(t.quoted) + '원');
    L.push('참고 적정 상한: ' + fmt(t.fair) + '원');
    L.push('차이: ' + fmt(t.savings) + '원');
    L.push('');
    if (result.questions.length) {
      L.push('확인 요청 항목');
      result.questions.forEach(function (q, i) { L.push((i + 1) + ') ' + q); });
    } else {
      L.push('시세 범위 안의 견적으로 보여 별도 확인 요청은 없습니다');
    }
    if (t.savings > 0) {
      L.push('');
      L.push('위 항목 확인 후 수정 견적서를 받아볼 수 있을까요');
    }
    L.push('감사합니다');
    return L.join('\n');
  }

  return {
    VEHICLES: VEHICLES,
    VENUES: VENUES,
    CATALOG: CATALOG,
    SAMPLES: SAMPLES,
    THRESHOLDS: TH,
    diagnose: diagnose,
    evaluateRow: evaluateRow,
    matchItem: matchItem,
    buildScript: buildScript,
    parseMoney: parseMoney,
    fmt: fmt
  };
});
