/* SkinDiag Pro 단위 테스트 — QuickJS 또는 브라우저에서 실행
   window.__skinTests 에 결과 배열을 남긴다 (run_tests.py가 읽는다) */
(function () {
  'use strict';
  var G = window.SKIN;
  var T = window.__skinTests = [];

  function ok(name, cond, detail) {
    T.push({ name: name, pass: !!cond, detail: detail == null ? '' : String(detail) });
  }
  function eq(name, actual, expected) {
    ok(name, actual === expected, 'actual=' + JSON.stringify(actual) + ' expected=' + JSON.stringify(expected));
  }
  function close(name, actual, expected, tol) {
    ok(name, isFinite(actual) && Math.abs(actual - expected) <= (tol == null ? 0.01 : tol),
      'actual=' + actual + ' expected=' + expected);
  }

  /* ── 로드 ── */
  ok('엔진 로드', !!G && typeof G.report === 'function');
  eq('버전', G.VERSION, '1.0.0');

  /* ── 16개 지표 ── */
  eq('지표 16개', G.METRICS.length, 16);
  var keys = G.METRICS.map(function (m) { return m.key; });
  eq('키 중복 없음', keys.filter(function (k, i) { return keys.indexOf(k) === i; }).length, 16);
  eq('점수 지표 15개', G.METRICS.filter(function (m) { return !m.text; }).length, 15);
  eq('피부타입은 분류형', G.METRICS.filter(function (m) { return m.text; }).length, 1);
  ok('V2.1 SD 액션 이름 유지', ['wrinkle', 'pore', 'texture', 'acne', 'moisture', 'oiliness', 'redness', 'radiance', 'firmness', 'age_spot', 'dark_circle_v2', 'eye_bag', 'tear_trough', 'droopy_upper_eyelid', 'droopy_lower_eyelid', 'skin_type']
    .every(function (a) { return !!G.BY_KEY[a]; }), G.METRICS.map(function (m) { return m.api; }).join(','));

  /* ── 유닛 계산 (YouCam 공식 표) ── */
  eq('SD 4지표 = 9유닛', G.units(4), 9);
  eq('SD 8지표 = 12유닛', G.units(8), 12);
  eq('SD 12지표 = 14유닛', G.units(12), 14);
  eq('SD 16지표 = 16유닛', G.units(16), 16);
  eq('HD 16지표 = 22유닛', G.units(16, { mode: 'hd' }), 22);
  eq('SD 16지표 + 고급 리포트 = 56유닛', G.units(16, { report: true }), 56);
  eq('SD 16지표 + 제품 추천 = 41유닛', G.units(16, { recommend: true }), 41);
  eq('0지표 = 0유닛', G.units(0), 0);
  eq('814유닛 · 16유닛/건 = 50건', G.reportsAvailable(814, 16), 50);
  eq('잔액 0이면 0건', G.reportsAvailable(0, 16), 0);

  /* ── 점수 구간 ── */
  eq('85 = 최상', G.band(85).id, 'best');
  eq('84 = 양호', G.band(84).id, 'good');
  eq('70 = 양호', G.band(70).id, 'good');
  eq('69 = 관리 필요', G.band(69).id, 'care');
  eq('55 = 관리 필요', G.band(55).id, 'care');
  eq('54 = 주의', G.band(54).id, 'warn');
  eq('40 = 주의', G.band(40).id, 'warn');
  eq('39 = 집중관리', G.band(39).id, 'focus');
  eq('null = 미측정', G.band(null).id, 'none');

  /* ── 종합 점수: 그룹 가중 평균 ── */
  var flat = {};
  G.METRICS.forEach(function (m) { if (!m.text) flat[m.key] = 70; });
  eq('전 지표 70이면 종합 70', G.overall(flat), 70);
  var mixed = {};
  G.METRICS.forEach(function (m) { if (!m.text) mixed[m.key] = m.group === 'eye' ? 40 : 80; });
  var mixVal = G.overall(mixed);
  ok('눈가 낮아도 종합은 가중 반영', mixVal > 40 && mixVal < 80, 'overall=' + mixVal);

  /* ── 피부나이 ── */
  eq('점수 74면 나이 그대로', G.skinAge(74, 32), 32);
  ok('점수 낮으면 피부나이 높음', G.skinAge(60, 32) > 32, G.skinAge(60, 32));
  ok('점수 높으면 피부나이 낮음', G.skinAge(88, 32) < 32, G.skinAge(88, 32));
  ok('피부나이 하한 18', G.skinAge(99, 12) >= 18, G.skinAge(99, 12));
  ok('피부나이 상한 78', G.skinAge(1, 70) <= 78, G.skinAge(1, 70));

  /* ── 데모 추정: 결정성·범위 ── */
  var f1 = { bright: 0.52, red: 0.19, shine: 0.04, tex: 0.41, under: 0.42, spot: 0.11 };
  var e1 = G.estimate(f1, { age: 31 });
  var e1b = G.estimate(f1, { age: 31 });
  eq('같은 사진 = 같은 결과', JSON.stringify(e1.scores), JSON.stringify(e1b.scores));
  var f2 = { bright: 0.68, red: 0.06, shine: 0.12, tex: 0.2, under: 0.62, spot: 0.02 };
  var e2 = G.estimate(f2, { age: 31 });
  ok('다른 사진 = 다른 결과', JSON.stringify(e1.scores) !== JSON.stringify(e2.scores));
  var inRange = Object.keys(e1.scores).every(function (k) {
    var v = e1.scores[k];
    return v === null || (v >= 1 && v <= 100 && Math.round(v) === v);
  });
  ok('모든 점수 1~100 정수', inRange, JSON.stringify(e1.scores));
  ok('홍조 높은 사진은 홍조 점수 낮음', e1.scores.redness < e2.scores.redness, e1.scores.redness + ' vs ' + e2.scores.redness);
  ok('결 거친 사진은 피부결 점수 낮음', e1.scores.texture < e2.scores.texture, e1.scores.texture + ' vs ' + e2.scores.texture);
  ok('번들거리는 사진은 유분 점수 낮음', e2.scores.oiliness < e1.scores.oiliness, e2.scores.oiliness + ' vs ' + e1.scores.oiliness);
  ok('피부타입 문자열 생성', typeof e1.skinType.whole === 'string' && e1.skinType.whole.length > 0, JSON.stringify(e1.skinType));

  /* ── 리포트 ── */
  var rep = G.report(e1.scores, { age: 31, name: '테스트' });
  eq('리포트 행 15개', rep.rows.length, 15);
  eq('우선순위 3개', rep.priorities.length, 3);
  var pr = rep.priorities.map(function (p) { return p.score; });
  ok('우선순위는 낮은 점수 순', pr[0] <= pr[1] && pr[1] <= pr[2], pr.join(','));
  var lowest = rep.rows.filter(function (r) { return r.score != null; }).map(function (r) { return r.score; }).sort(function (a, b) { return a - b; }).slice(0, 3);
  eq('최저 3개와 일치', JSON.stringify(pr), JSON.stringify(lowest));
  ok('우선순위마다 관리 프로그램 있음', rep.priorities.every(function (p) { return p.program && p.program.title; }));
  ok('우선순위마다 홈케어 있음', rep.priorities.every(function (p) { return p.homecare && p.homecare.category; }));
  var costSum = rep.priorities.reduce(function (s, p) { return s + p.program.price * p.program.sessions; }, 0);
  eq('계획 비용 = 프로그램 단가×횟수 합', rep.plan.cost, costSum);
  ok('계획 주차 계산됨', rep.plan.weeks > 0, rep.plan.weeks);
  ok('헤드라인에 고객명', rep.headline.indexOf('테스트') >= 0, rep.headline);
  ok('상담 스크립트 3줄 이상', rep.script.length >= 3, rep.script.length);

  /* 점 구두점 금지 규칙: 상담 스크립트·헤드라인에 마침표 없음 */
  var copy = [rep.headline].concat(rep.script).join(' ');
  ok('상담 문구에 마침표 없음', copy.indexOf('.') < 0, copy);

  /* ── 화면 문구에 마침표 없음 ── */
  var allCopy = [];
  Object.keys(G.PROGRAMS).forEach(function (k) {
    allCopy.push(G.PROGRAMS[k].title, G.PROGRAMS[k].why, G.PROGRAMS[k].modality);
  });
  Object.keys(G.HOMECARE).forEach(function (k) { allCopy.push(G.HOMECARE[k].category, G.HOMECARE[k].actives); });
  var dotted = allCopy.filter(function (s) { return s.indexOf('.') >= 0 && !/[0-9]\.[0-9]/.test(s); });
  eq('프로그램·홈케어 문구 마침표 없음', dotted.length, 0);

  /* ── YouCam 결과 해석 (v2.0 중첩 output) ── */
  var v20 = {
    status: 200,
    data: {
      task_status: 'success',
      results: {
        output: [
          { type: 'texture', ui_score: 68, raw_score: 57.33, mask_urls: ['https://x/texture.jpg'] },
          { type: 'pore', ui_score: 92, raw_score: 95.34, mask_urls: ['https://x/pore.jpg'] },
          { type: 'redness', ui_score: 74, raw_score: 61.2 },
          { type: 'skin_type', skin_type: { whole: '복합성', t_zone: '지성', u_zone: '건성' } },
          { type: 'dark_circle', ui_score: 55, raw_score: 41.9 },
          { type: 'resize_image', mask_urls: ['https://x/base.jpg'] }
        ]
      }
    }
  };
  var p1 = G.parseYoucam(v20);
  eq('v2.0 상태', p1.taskStatus, 'success');
  eq('v2.0 피부결', p1.scores.texture, 68);
  eq('v2.0 모공', p1.scores.pore, 92);
  eq('v2.0 홍조', p1.scores.redness, 74);
  eq('v2.0 dark_circle → dark_circle_v2 매핑', p1.scores.dark_circle_v2, 55);
  eq('v2.0 피부타입 T존', p1.skinType && p1.skinType.t, '지성');
  eq('v2.0 없는 지표는 비움', p1.scores.acne === undefined, true);
  ok('v2.0 종합 점수 자동 계산', p1.all != null && p1.all > 0, p1.all);

  /* ── YouCam 결과 해석 (v2.1 all·skin_age·hd 접두) ── */
  var v21 = {
    data: {
      task_status: 'success',
      all: 72.4,
      skin_age: 29,
      results: {
        output: [
          { type: 'hd_wrinkle', ui_score: 61 },
          { type: 'hd_moisture', ui_score: 58, raw_score: 44 },
          { type: 'skin_type', skin_type: '홍조 복합성' }
        ]
      }
    }
  };
  var p2 = G.parseYoucam(v21);
  eq('v2.1 overall', p2.all, 72.4);
  eq('v2.1 skin_age', p2.skinAge, 29);
  eq('v2.1 hd_wrinkle 접두 제거', p2.scores.wrinkle, 61);
  eq('v2.1 hd_moisture 접두 제거', p2.scores.moisture, 58);
  eq('v2.1 문자열 피부타입', p2.skinType && p2.skinType.whole, '홍조 복합성');

  /* ── YouCam 오류·빈 응답 ── */
  var pErr = G.parseYoucam({ data: { task_status: 'error', error: 'error_face_not_found' } });
  eq('오류 상태', pErr.taskStatus, 'error');
  eq('오류 메시지', pErr.error, 'error_face_not_found');
  var pNull = G.parseYoucam(null);
  eq('빈 응답 안전', Object.keys(pNull.scores).length, 0);
  var pRun = G.parseYoucam({ data: { task_status: 'running' } });
  eq('실행 중 상태', pRun.taskStatus, 'running');
  eq('실행 중 점수 없음', Object.keys(pRun.scores).length, 0);

  /* ── API 페이로드 ── */
  var body = G.taskPayload('FILE_ID_X');
  eq('페이로드 액션 16개', body.dst_actions.length, 16);
  eq('페이로드 파일 ID', body.src_file_id, 'FILE_ID_X');
  eq('페이로드 형식 json', body.format, 'json');
  var bodyUrl = G.taskPayload(null, { url: 'https://example.com/a.jpg' });
  eq('URL 방식은 src_file_url', bodyUrl.src_file_url, 'https://example.com/a.jpg');
  eq('URL 방식엔 파일 ID 없음', bodyUrl.src_file_id === undefined, true);

  /* ── 단가·마진 ── */
  var eco = G.economics({ perReport: 16, unitCostWon: 500, price: 30000, extraCost: 4000 });
  eq('1건 원가 = 16×500+4000', eco.cost, 12000);
  eq('1건 마진', eco.margin, 18000);
  eq('마진율 60%', eco.marginRate, 60);
  var ecoLoss = G.economics({ perReport: 16, unitCostWon: 500, price: 10000, extraCost: 4000 });
  ok('역마진이면 손익분기 없음', ecoLoss.margin < 0 && ecoLoss.breakEven === null, ecoLoss.margin);
  var ecoZero = G.economics({});
  eq('가격 0이면 마진율 0', ecoZero.marginRate, 0);


  /* ── 한국어 조사 ── */
  eq('받침 없음 → 는', G.josa('광채', '은는'), '광채는');
  eq('받침 있음 → 은', G.josa('수분', '은는'), '수분은');
  eq('받침 있음 → 을', G.josa('모공', '을를'), '모공을');
  eq('받침 없음 → 를', G.josa('주름', '을를'), '주름을');
  eq('ㄹ받침 → 로', G.josa('탄력', '으로로'), '탄력으로');
  eq('ㄹ받침 예외 → 로', G.josa('서울', '으로로'), '서울로');
  ok('상담 스크립트에 어색한 조사 없음', JSON.stringify(rep.script).indexOf('광채은') < 0);

  /* ── 상담 기록 요약 ── */
  var sum = G.recordSummary({ at: '2026-12-17T09:00:00Z', name: '김고객', overall: 68, skinAge: 34 });
  ok('기록 요약 형식', sum.indexOf('2026-12-17') === 0 && sum.indexOf('김고객') > 0 && sum.indexOf('68점') > 0, sum);
  eq('빈 기록', G.recordSummary(null), '');
})();
