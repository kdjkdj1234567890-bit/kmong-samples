/* SkinDiag Pro — 엔진 (순수 계산 + YouCam API 페이로드 해석)
   브라우저와 QuickJS 양쪽에서 동작한다. 외부 의존성 없음. */
(function (global) {
  'use strict';

  var VERSION = '1.0.0';

  /* ── 16개 지표 (YouCam AI Skin Analysis V2.1 SD 16 actions 와 1:1) ── */
  var METRICS = [
    { key: 'wrinkle', ko: '주름', api: 'wrinkle', group: 'line', unit: '깊이', help: '이마·미간·눈가·팔자 주름의 깊이와 개수' },
    { key: 'firmness', ko: '탄력', api: 'firmness', group: 'line', unit: '탄력', help: '볼·턱선의 처짐과 피부 탄성' },
    { key: 'pore', ko: '모공', api: 'pore', group: 'texture', unit: '면적', help: '코·볼 안쪽의 모공 벌어짐과 개수' },
    { key: 'texture', ko: '피부결', api: 'texture', group: 'texture', unit: '균일도', help: '각질·요철로 인한 결의 거칠기' },
    { key: 'acne', ko: '트러블', api: 'acne', group: 'texture', unit: '염증', help: '붉은 여드름·좁쌀·흉터 흔적' },
    { key: 'moisture', ko: '수분', api: 'moisture', group: 'inner', unit: '보습', help: '각질층 수분량과 속건조' },
    { key: 'oiliness', ko: '유분', api: 'oiliness', group: 'inner', unit: '번들거림', help: 'T존 피지 분비와 번들거림' },
    { key: 'redness', ko: '홍조', api: 'redness', group: 'tone', unit: '붉은기', help: '볼·코 주변의 붉은기와 민감 반응' },
    { key: 'radiance', ko: '광채', api: 'radiance', group: 'tone', unit: '밝기', help: '피부 톤의 밝기와 생기' },
    { key: 'age_spot', ko: '색소침착', api: 'age_spot', group: 'tone', unit: '착색', help: '볼·광대의 갈색 반점과 침착' },
    { key: 'dark_circle_v2', ko: '다크서클', api: 'dark_circle_v2', group: 'eye', unit: '어두움', help: '눈밑 색소·혈관성 어두움' },
    { key: 'eye_bag', ko: '눈밑지방', api: 'eye_bag', group: 'eye', unit: '볼륨', help: '눈밑 볼록함과 부기' },
    { key: 'tear_trough', ko: '눈물고랑', api: 'tear_trough', group: 'eye', unit: '고랑', help: '눈밑에서 볼로 이어지는 고랑' },
    { key: 'droopy_upper_eyelid', ko: '윗눈꺼풀 처짐', api: 'droopy_upper_eyelid', group: 'eye', unit: '처짐', help: '윗눈꺼풀 덮임 정도' },
    { key: 'droopy_lower_eyelid', ko: '아랫눈꺼풀 처짐', api: 'droopy_lower_eyelid', group: 'eye', unit: '처짐', help: '아랫눈꺼풀 늘어짐' },
    { key: 'skin_type', ko: '피부타입', api: 'skin_type', group: 'class', unit: '분류', help: 'T존·U존 기준 건성·지성·복합성 판정', text: true }
  ];

  var BY_KEY = {};
  METRICS.forEach(function (m) { BY_KEY[m.key] = m; });

  var GROUP_LABEL = { line: '라인·탄력', texture: '결·트러블', inner: '속보습·유수분', tone: '톤·색소', eye: '눈가', class: '피부타입' };

  /* ── 점수 구간 ── */
  function band(score) {
    if (score == null || !isFinite(score)) return { id: 'none', ko: '미측정', note: '' };
    if (score >= 85) return { id: 'best', ko: '최상', note: '유지 관리' };
    if (score >= 70) return { id: 'good', ko: '양호', note: '현 상태 유지' };
    if (score >= 55) return { id: 'care', ko: '관리 필요', note: '홈케어 강화' };
    if (score >= 40) return { id: 'warn', ko: '주의', note: '관리실 주기 관리' };
    return { id: 'focus', ko: '집중관리', note: '집중 케어 필요' };
  }

  /* ── 분석 단가(YouCam 공식 표 · SD 기준) ── */
  var UNIT_TABLE = {
    sd: [{ max: 4, units: 9 }, { max: 8, units: 12 }, { max: 12, units: 14 }, { max: 16, units: 16 }],
    hd: [{ max: 4, units: 12 }, { max: 8, units: 16 }, { max: 12, units: 20 }, { max: 16, units: 22 }]
  };
  var ADDON = {
    report: [{ max: 4, units: 15 }, { max: 8, units: 25 }, { max: 12, units: 35 }, { max: 16, units: 40 }],
    recommend: [{ max: 4, units: 10 }, { max: 8, units: 15 }, { max: 12, units: 20 }, { max: 16, units: 25 }]
  };

  function tableUnits(table, count) {
    if (!count || count < 1) return 0;
    for (var i = 0; i < table.length; i++) if (count <= table[i].max) return table[i].units;
    return table[table.length - 1].units;
  }

  /* concerns: 지표 수, opt: {mode:'sd'|'hd', report:bool, recommend:bool} */
  function units(concerns, opt) {
    opt = opt || {};
    var mode = opt.mode === 'hd' ? 'hd' : 'sd';
    var total = tableUnits(UNIT_TABLE[mode], concerns);
    if (opt.report) total += tableUnits(ADDON.report, concerns);
    if (opt.recommend) total += tableUnits(ADDON.recommend, concerns);
    return total;
  }

  /* 보유 유닛으로 가능한 분석 건수 */
  function reportsAvailable(balance, perReport) {
    if (!perReport || perReport < 1) return 0;
    return Math.floor((balance || 0) / perReport);
  }

  /* ── 실측 1건 원가와 판가 마진 ── */
  function economics(o) {
    o = o || {};
    var perReport = o.perReport || 16;
    var unitCostWon = o.unitCostWon == null ? 500 : o.unitCostWon;  // 1유닛 원가(원)
    var price = o.price == null ? 0 : o.price;                       // 고객 1건 판가
    var extraCost = o.extraCost == null ? 0 : o.extraCost;           // 상담·출력·인건비
    var cost = perReport * unitCostWon + extraCost;
    var margin = price - cost;
    var rate = price > 0 ? (margin / price) * 100 : 0;
    return {
      perReport: perReport, cost: cost, price: price, margin: margin,
      marginRate: Math.round(rate * 10) / 10,
      breakEven: margin > 0 ? Math.ceil(cost / margin) : null
    };
  }

  /* ── 데모 모드: 업로드 사진의 실제 픽셀 통계 → 지표 추정 ──
     features 는 featuresFromImageData() 결과. 같은 사진이면 항상 같은 값이 나온다. */
  function featuresFromImageData(data, w, h) {
    if (!data || !w || !h) return null;
    var n = w * h;
    var sumL = 0, sumRed = 0, shine = 0, dark = 0, darkN = 0, spot = 0;
    var prevL = -1, grad = 0;
    for (var y = 0; y < h; y++) {
      prevL = -1;
      for (var x = 0; x < w; x++) {
        var i = (y * w + x) * 4;
        var r = data[i], g = data[i + 1], b = data[i + 2];
        var l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        sumL += l;
        var red = r - (g + b) / 2;
        if (red > 0) sumRed += red / 255;
        if (l > 0.88) shine++;
        var rel = y / h;
        if (rel > 0.46 && rel < 0.62 && Math.abs(x / w - 0.5) < 0.32) { dark += l; darkN++; }
        if (prevL >= 0) grad += Math.abs(l - prevL);
        prevL = l;
        if (l > 0.75 && red > 12) spot++;
      }
    }
    var meanL = sumL / n;
    var tex = Math.min(1, grad / n * 6);
    return {
      bright: round3(meanL),
      red: round3(Math.min(1, sumRed / n * 4)),
      shine: round3(Math.min(1, shine / n * 8)),
      tex: round3(tex),
      under: round3(darkN ? Math.min(1, dark / darkN) : meanL),
      spot: round3(Math.min(1, spot / n * 10))
    };
  }

  function round3(v) { return Math.round(v * 1000) / 1000; }

  function hashFeatures(f) {
    var s = [f.bright, f.red, f.shine, f.tex, f.under, f.spot].map(function (v) { return Math.round((v || 0) * 1000); }).join('|');
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h * 16777619) >>> 0; }
    return h >>> 0;
  }

  function mulberry(seed) {
    var a = seed >>> 0;
    return function () {
      a += 0x6D2B79F5;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* 계수: (feature - 기준값) × 계수 = 점수 변동(점). 음수면 그 특징이 많을수록 점수가 깎인다 */
  var MODEL = {
    moisture: { base: 73, f: { bright: 55, tex: -120, red: -50, under: 18 } },
    oiliness: { base: 76, f: { shine: -260, tex: -25, red: -20 } },
    redness: { base: 84, f: { red: -320, bright: 25 } },
    pore: { base: 81, f: { tex: -160, shine: -40 } },
    texture: { base: 83, f: { tex: -175, shine: -25 } },
    acne: { base: 86, f: { red: -200, spot: -180 } },
    radiance: { base: 67, f: { bright: 130, under: 35, tex: -45 } },
    firmness: { base: 79, f: { tex: -90, bright: 20 } },
    wrinkle: { base: 81, f: { tex: -80, bright: 15 } },
    age_spot: { base: 85, f: { spot: -220, bright: 20 } },
    dark_circle_v2: { base: 85, f: { under: 150 } },
    eye_bag: { base: 84, f: { under: 120, shine: 15 } },
    tear_trough: { base: 85, f: { under: 110 } },
    droopy_upper_eyelid: { base: 83, f: { under: 50 } },
    droopy_lower_eyelid: { base: 83, f: { under: 55 } }
  };
  var REF = { bright: 0.55, red: 0.14, shine: 0.05, tex: 0.32, under: 0.48, spot: 0.08 };
  /* 나이대 보정: 30대 초과분만큼 라인·눈가 지표에서 감점 */
  var AGE_SENSITIVE = { wrinkle: 0.34, firmness: 0.3, droopy_upper_eyelid: 0.22, droopy_lower_eyelid: 0.24, tear_trough: 0.16, age_spot: 0.18, eye_bag: 0.14 };

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  /* 한국어 조사 처리: 받침 유무에 따라 은/는, 이/가, 을/를, 과/와, 으로/로 */
  function hasBatchim(word) {
    var s = String(word == null ? '' : word).trim();
    if (!s) return false;
    var c = s.charCodeAt(s.length - 1);
    if (c < 0xAC00 || c > 0xD7A3) return false;
    return (c - 0xAC00) % 28 !== 0;
  }
  function josa(word, pair) {
    var b = hasBatchim(word);
    if (pair === '으로로') return word + ((!b || (String(word).trim().charCodeAt(String(word).trim().length - 1) - 0xAC00) % 28 === 8) ? '로' : '으로');
    return word + pair.charAt(b ? 0 : 1);
  }

  function estimate(features, profile) {
    profile = profile || {};
    var f = features || { bright: 0.55, red: 0.14, shine: 0.05, tex: 0.32, under: 0.48, spot: 0.08 };
    var rnd = mulberry(hashFeatures(f));
    var age = profile.age || 32;
    var scores = {};
    Object.keys(MODEL).forEach(function (key) {
      var m = MODEL[key];
      var s = m.base;
      Object.keys(m.f).forEach(function (fk) { s += (f[fk] - REF[fk]) * m.f[fk]; });
      var agePenalty = (AGE_SENSITIVE[key] || 0) * Math.max(0, age - 30);
      s -= agePenalty;
      s += (rnd() - 0.5) * 5;                       // 사진마다 고정된 미세 편차
      scores[key] = Math.round(clamp(s, 12, 99));
    });
    scores.skin_type = null;
    return { scores: scores, skinType: skinTypeOf(f, scores), confidence: 'demo', features: f };
  }

  function skinTypeOf(f, scores) {
    var oily = (f.shine || 0) > 0.07 || (scores && scores.oiliness != null && scores.oiliness < 62);
    var dry = (f.tex || 0) > 0.4 || (scores && scores.moisture != null && scores.moisture < 60);
    var red = (f.red || 0) > 0.18 || (scores && scores.redness != null && scores.redness < 60);
    var t = oily ? (dry ? '복합성' : '지성') : (dry ? '건성' : '보통');
    var u = dry ? (oily ? '복합성' : '건성') : (oily ? '지성' : '보통');
    var whole = t === u ? t : '복합성';
    return { whole: whole + (red ? '·홍조' : ''), t: t, u: u, red: red };
  }

  /* ── 종합 점수·피부나이 ── */
  var WEIGHT = { line: 1.15, texture: 1.1, inner: 1.0, tone: 1.05, eye: 0.85 };

  function overall(scores) {
    var sum = 0, wsum = 0;
    METRICS.forEach(function (m) {
      var v = scores[m.key];
      if (v == null || typeof v !== 'number') return;
      var w = WEIGHT[m.group] || 1;
      sum += v * w; wsum += w;
    });
    return wsum ? Math.round(sum / wsum) : null;
  }

  function skinAge(overallScore, age) {
    if (overallScore == null) return null;
    var base = age || 32;
    return clamp(Math.round(base + (74 - overallScore) / 4.2), 18, 78);
  }

  /* ── 관리 프로그램 카탈로그 (관리실 시술) ── */
  var PROGRAMS = {
    moisture: { title: '수분 장벽 리커버리', modality: '히알루론산 무침·수분 앰플 + 크라이오', sessions: 4, cycle: '주 1회', price: 120000, why: '속건조와 각질로 수분이 빠져나가는 상태라 장벽부터 채워야 합니다' },
    oiliness: { title: '피지 밸런스 케어', modality: '아쿠아필 + 모공 딥클렌징 + 피지 조절 앰플', sessions: 4, cycle: '주 1회', price: 110000, why: 'T존 피지가 과다해 모공이 막히기 전에 분비를 조절해야 합니다' },
    pore: { title: '모공 타이트닝', modality: '프락셔널 레이저(저출력) + 모공 앰플', sessions: 3, cycle: '2주 1회', price: 180000, why: '벌어진 모공은 홈케어만으로 되돌리기 어려워 장비 관리가 필요합니다' },
    texture: { title: '각질·결 정돈', modality: '필링 + 진정 관리 + 재생 앰플', sessions: 4, cycle: '주 1회', price: 100000, why: '요철이 있으면 화장품 흡수가 떨어져 결부터 정돈하는 편이 빠릅니다' },
    acne: { title: '트러블 진정 프로그램', modality: '여드름 압출 + LED + 진정 앰플', sessions: 6, cycle: '주 1회', price: 90000, why: '염증이 반복되는 단계라 압출과 진정을 같이 가야 흉터를 줄입니다' },
    redness: { title: '홍조 진정 케어', modality: '저자극 진정 + IPL(약한 세기) + 쿨링', sessions: 4, cycle: '2주 1회', price: 160000, why: '혈관성 홍조는 열과 자극을 줄이면서 서서히 가라앉혀야 합니다' },
    radiance: { title: '톤업 광채 관리', modality: '비타민C 이온토 + LDM', sessions: 4, cycle: '주 1회', price: 130000, why: '톤이 어두우면 피부가 피곤해 보여 밝기 관리부터 잡는 편이 좋습니다' },
    age_spot: { title: '색소 집중 관리', modality: '토닝 + 색소 앰플 + 자외선 차단 코칭', sessions: 6, cycle: '2주 1회', price: 150000, why: '색소는 관리와 차단을 같이 해야 재발을 막을 수 있습니다' },
    wrinkle: { title: '주름 리프팅', modality: '고주파 + 보톡스 상담 연계', sessions: 3, cycle: '4주 1회', price: 220000, why: '표정 주름과 처짐을 나눠 접근해야 효과가 오래갑니다' },
    firmness: { title: '탄력 리프팅', modality: '고주파·초음파 리프팅 + 콜라겐 앰플', sessions: 3, cycle: '4주 1회', price: 250000, why: '볼 처짐은 콜라겐 재생 주기(4주)에 맞춰 반복해야 합니다' },
    dark_circle_v2: { title: '눈가 브라이트닝', modality: '눈가 전용 앰플 + 저자극 이온토', sessions: 4, cycle: '2주 1회', price: 80000, why: '색소형과 혈관형을 나눠 접근하면 홈케어만보다 개선이 빠릅니다' },
    eye_bag: { title: '눈밑 부기·볼륨 케어', modality: '림프 배출 + 냉온 요법', sessions: 4, cycle: '주 1회', price: 85000, why: '부기형이면 배출 관리를, 지방형이면 진료 연계가 맞습니다' },
    tear_trough: { title: '눈물고랑 케어', modality: '볼륨 상담 + 눈가 탄력 관리', sessions: 2, cycle: '4주 1회', price: 120000, why: '고랑이 깊으면 관리보다 필러 상담이 먼저일 수 있습니다' },
    droopy_upper_eyelid: { title: '눈꺼풀 리프팅', modality: '눈가 고주파 + 탄력 앰플', sessions: 3, cycle: '4주 1회', price: 140000, why: '처짐이 심하면 시야·인상에 영향을 줘 진료 연계를 함께 봅니다' },
    droopy_lower_eyelid: { title: '아랫눈꺼풀 탄력', modality: '눈가 탄력 관리 + 보습', sessions: 3, cycle: '4주 1회', price: 130000, why: '늘어짐은 건조와 함께 오는 경우가 많아 보습을 병행합니다' }
  };

  /* ── 홈케어 카탈로그 (제휴 슬롯: 카테고리·성분만 제시, 브랜드 단정 없음) ── */
  var HOMECARE = {
    moisture: { category: '저자극 보습 크림', actives: '세라마이드·히알루론산·판테놀', when: '세안 후 3분 안에', search: '세라마이드 보습크림' },
    oiliness: { category: '약산성 클렌저 + 피지 케어 토너', actives: '살리실산 0.5%·나이아신아마이드', when: '저녁 세안', search: '살리실산 약산성 클렌저' },
    pore: { category: '모공 케어 세럼', actives: '나이아신아마이드·BHA', when: '저녁 토너 다음', search: '나이아시나마이드 모공세럼' },
    texture: { category: '약산성 각질 케어', actives: 'PHA·라카토닐', when: '주 2회 저녁', search: 'PHA 각질 케어 토너' },
    acne: { category: '트러블 스팟 케어', actives: '티트리·징크 PCA', when: '트러블 부위만', search: '티트리 스팟케어' },
    redness: { category: '진정 크림', actives: '병풀(센텔라)·판테놀·아줄렌', when: '아침저녁', search: '센텔라 진정크림' },
    radiance: { category: '비타민C 세럼', actives: '아스코빌글루코사이드·나이아신아마이드', when: '아침 (자외선 차단 필수)', search: '비타민C 세럼' },
    age_spot: { category: '색소 케어 앰플 + 선크림', actives: '트라넥삼산·알부틴·SPF50+', when: '아침저녁 + 외출 시', search: '트라넥삼산 앰플' },
    wrinkle: { category: '레티놀 크림', actives: '레티놀 0.1%·펩타이드', when: '주 2회 밤부터 시작', search: '레티놀 크림' },
    firmness: { category: '탄력 앰플', actives: '콜라겐·아데노신', when: '저녁', search: '아데노신 탄력앰플' },
    dark_circle_v2: { category: '눈가 크림', actives: '카페인·비타민K', when: '아침저녁 눈가만', search: '카페인 아이크림' },
    eye_bag: { category: '눈가 쿨링 젤', actives: '카페인·알로에', when: '아침 붓기 있을 때', search: '카페인 아이젤' },
    tear_trough: { category: '눈가 보습 크림', actives: '세라마이드·스쿠알란', when: '저녁', search: '눈가 보습크림' },
    droopy_upper_eyelid: { category: '눈가 탄력 앰플', actives: '펩타이드·레티닐', when: '저녁', search: '눈가 탄력 앰플' },
    droopy_lower_eyelid: { category: '눈가 탄력 앰플', actives: '펩타이드·아데노신', when: '저녁', search: '아이리프팅 앰플' }
  };

  /* ── 리포트 생성 ── */
  function report(scores, profile) {
    profile = profile || {};
    var all = overall(scores);
    var rows = METRICS.filter(function (m) { return !m.text; }).map(function (m) {
      var v = scores[m.key];
      return { key: m.key, ko: m.ko, group: m.group, score: v == null ? null : v, band: band(v), help: m.help };
    });
    var ranked = rows.filter(function (r) { return r.score != null; }).sort(function (a, b) { return a.score - b.score; });
    var top = ranked.slice(0, 3);
    var priorities = top.map(function (r) {
      var p = PROGRAMS[r.key] || null;
      var h = HOMECARE[r.key] || null;
      return {
        key: r.key, ko: r.ko, score: r.score, band: r.band.ko,
        program: p, homecare: h,
        gap: Math.max(0, 78 - r.score)
      };
    });
    var planCost = priorities.reduce(function (s, p) { return s + (p.program ? p.program.price * p.program.sessions : 0); }, 0);
    var planWeeks = priorities.reduce(function (s, p) { return Math.max(s, p.program ? p.program.sessions * (p.program.cycle === '주 1회' ? 1 : p.program.cycle === '2주 1회' ? 2 : 4) : 0); }, 0);
    var type = scores.skin_type || skinTypeOf(profile.features || {}, scores);
    return {
      overall: all,
      overallBand: band(all),
      skinAge: skinAge(all, profile.age),
      ageGap: profile.age ? skinAge(all, profile.age) - profile.age : null,
      skinType: type,
      rows: rows,
      priorities: priorities,
      plan: { cost: planCost, weeks: planWeeks, sessions: priorities.reduce(function (s, p) { return s + (p.program ? p.program.sessions : 0); }, 0) },
      headline: headline(all, band(all), profile),
      script: script(priorities, all, profile)
    };
  }

  function headline(all, b, profile) {
    var who = profile.name ? profile.name + ' 님' : '고객';
    if (all == null) return josa(who, '은는') + ' 피부 지표를 측정하지 못했습니다';
    if (b.id === 'best') return josa(who, '은는') + ' 지금 관리가 잘 되고 있어 유지가 답입니다';
    if (b.id === 'good') return josa(who, '은는') + ' 전반적으로 안정권이고 손볼 곳만 정리하면 됩니다';
    if (b.id === 'care') return josa(who, '은는') + ' 지금이 관리 시작 적기입니다';
    if (b.id === 'warn') return josa(who, '은는') + ' 우선순위 2~3개를 먼저 잡아야 합니다';
    return josa(who, '은는') + ' 집중 관리가 필요한 상태입니다';
  }

  function script(priorities, all, profile) {
    var lines = [];
    if (!priorities.length) return lines;
    lines.push('오늘 측정에서 눈에 띄는 곳은 ' + priorities.map(function (p) { return p.ko; }).join(', ') + ' 순이었어요');
    priorities.slice(0, 2).forEach(function (p) {
      if (p.program) lines.push(josa(p.ko, '은는') + ' ' + p.program.why);
    });
    if (all != null) lines.push('전체 점수는 100점 만점에 ' + all + '점이고, 집에서 쓰시는 제품은 이 두 곳에 맞춰서 바꾸시면 됩니다');
    lines.push('관리실에서는 ' + priorities.slice(0, 2).map(function (p) { return p.program ? p.program.title : p.ko; }).join(', ') + ' 순서로 진행하고, 4주 뒤 같은 조건으로 다시 찍어 비교해 보시죠');
    return lines;
  }

  /* ── YouCam API 페이로드 ── */
  function taskPayload(fileId, opts) {
    opts = opts || {};
    var actions = opts.actions || METRICS.filter(function (m) { return !m.text || m.api === 'skin_type'; }).map(function (m) { return m.api; });
    var body = { src_file_id: fileId, dst_actions: actions, format: 'json' };
    if (opts.url) { delete body.src_file_id; body.src_file_url = opts.url; }
    return body;
  }

  /* YouCam 결과(v2.0/v2.1, json/zip score_info)를 우리 지표로 정규화 */
  function parseYoucam(json) {
    var out = { scores: {}, all: null, skinAge: null, skinType: null, raw: {}, taskStatus: null, error: null };
    if (!json) return out;
    var data = json.data || json;
    out.taskStatus = data.task_status || data.status || null;
    if (data.error || data.error_code) { out.error = data.error || data.error_code; return out; }
    if (data.all != null) out.all = Number(data.all);
    if (data.skin_age != null) out.skinAge = Number(data.skin_age);

    var nodes = [];
    (function walk(node, depth) {
      if (!node || depth > 6) return;
      if (Array.isArray(node)) { node.forEach(function (n) { walk(n, depth + 1); }); return; }
      if (typeof node !== 'object') return;
      if (node.type && (node.ui_score != null || node.raw_score != null || node.score != null || node.skin_type != null || node.value != null)) nodes.push(node);
      Object.keys(node).forEach(function (k) { if (typeof node[k] === 'object') walk(node[k], depth + 1); });
    })(data, 0);

    nodes.forEach(function (o) {
      var t = String(o.type).replace(/^hd_/, '');
      if (t === 'skin_type') {
        var st = o.skin_type || o.value || o.label || null;
        if (st && typeof st === 'object') out.skinType = { whole: st.whole || null, t: st.t_zone || st.t || null, u: st.u_zone || st.u || null };
        else if (typeof st === 'string') out.skinType = { whole: st, t: null, u: null };
      }
      var key = t === 'dark_circle' ? 'dark_circle_v2' : t;
      if (BY_KEY[key] && !BY_KEY[key].text) {
        var s = o.ui_score != null ? Number(o.ui_score) : (o.score != null ? Number(o.score) : (o.raw_score != null ? Math.round(Number(o.raw_score)) : null));
        if (s != null && isFinite(s)) { out.scores[key] = s; out.raw[key] = o.raw_score != null ? Number(o.raw_score) : s; }
      }
      if (t === 'skin_age' && (o.skin_age != null || o.value != null)) out.skinAge = Number(o.skin_age != null ? o.skin_age : o.value);
    });
    if (out.all == null) out.all = overall(out.scores);
    if (out.skinAge == null) out.skinAge = skinAge(out.all, null);
    return out;
  }

  /* ── 상담 기록(로컬) 요약 — 저장은 페이지가 localStorage 로 ── */
  function recordSummary(rec) {
    if (!rec) return '';
    var d = rec.at ? rec.at.slice(0, 10) : '';
    return [d, rec.name || '고객', rec.overall != null ? rec.overall + '점' : '-', rec.skinAge != null ? '피부나이 ' + rec.skinAge : ''].filter(Boolean).join(' · ');
  }

  var API = {
    VERSION: VERSION,
    METRICS: METRICS,  BY_KEY: BY_KEY,
    GROUP_LABEL: GROUP_LABEL,
    UNIT_TABLE: UNIT_TABLE,
    PROGRAMS: PROGRAMS,
    HOMECARE: HOMECARE,
    band: band,
    units: units,
    reportsAvailable: reportsAvailable,
    economics: economics,
    featuresFromImageData: featuresFromImageData,
    estimate: estimate,
    overall: overall,
    skinAge: skinAge,
    report: report,
    taskPayload: taskPayload,
    parseYoucam: parseYoucam,
    recordSummary: recordSummary,
    josa: josa
  };

  global.SKIN = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
