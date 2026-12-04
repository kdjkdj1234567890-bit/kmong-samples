/* 케어노트 — 노령견·묘 혈액검사 해석 (참고용, 진단 아님) */
window.PetLab = (function () {
  const REF = {
    dog: {
      label: '강아지(견)',
      items: [
        { key: 'bun', name: 'BUN (혈중요소질소)', unit: 'mg/dL', lo: 7, hi: 27 },
        { key: 'crea', name: 'Creatinine (크레아티닌)', unit: 'mg/dL', lo: 0.5, hi: 1.8 },
        { key: 'sdma', name: 'SDMA', unit: 'µg/dL', lo: 0, hi: 14 },
        { key: 'alt', name: 'ALT (간수치)', unit: 'U/L', lo: 10, hi: 100 },
        { key: 'ast', name: 'AST', unit: 'U/L', lo: 0, hi: 50 },
        { key: 'alp', name: 'ALP', unit: 'U/L', lo: 20, hi: 150 },
        { key: 'glu', name: 'Glucose (혈당)', unit: 'mg/dL', lo: 74, hi: 143 },
        { key: 'chol', name: 'T-Cholesterol', unit: 'mg/dL', lo: 110, hi: 320 },
        { key: 'tg', name: 'Triglyceride', unit: 'mg/dL', lo: 30, hi: 150 },
        { key: 't4', name: 'T4 (갑상선)', unit: 'µg/dL', lo: 1.0, hi: 4.0 },
        { key: 'wbc', name: 'WBC (백혈구)', unit: '10³/µL', lo: 6.0, hi: 17.0 },
        { key: 'hct', name: 'HCT (적혈구용적)', unit: '%', lo: 37, hi: 55 },
        { key: 'plt', name: 'PLT (혈소판)', unit: '10³/µL', lo: 200, hi: 500 },
        { key: 'alb', name: 'Albumin (알부민)', unit: 'g/dL', lo: 2.7, hi: 4.4 },
        { key: 'k', name: 'Potassium (칼륨)', unit: 'mmol/L', lo: 3.8, hi: 5.4 },
        { key: 'phos', name: 'Phosphorus (인)', unit: 'mg/dL', lo: 2.5, hi: 6.8 }
      ]
    },
    cat: {
      label: '고양이(묘)',
      items: [
        { key: 'bun', name: 'BUN (혈중요소질소)', unit: 'mg/dL', lo: 16, hi: 36 },
        { key: 'crea', name: 'Creatinine (크레아티닌)', unit: 'mg/dL', lo: 0.8, hi: 2.4 },
        { key: 'sdma', name: 'SDMA', unit: 'µg/dL', lo: 0, hi: 14 },
        { key: 'alt', name: 'ALT (간수치)', unit: 'U/L', lo: 10, hi: 100 },
        { key: 'ast', name: 'AST', unit: 'U/L', lo: 10, hi: 50 },
        { key: 'alp', name: 'ALP', unit: 'U/L', lo: 10, hi: 90 },
        { key: 'glu', name: 'Glucose (혈당)', unit: 'mg/dL', lo: 74, hi: 159 },
        { key: 'chol', name: 'T-Cholesterol', unit: 'mg/dL', lo: 65, hi: 225 },
        { key: 'tg', name: 'Triglyceride', unit: 'mg/dL', lo: 20, hi: 130 },
        { key: 't4', name: 'T4 (갑상선)', unit: 'µg/dL', lo: 0.8, hi: 4.0 },
        { key: 'wbc', name: 'WBC (백혈구)', unit: '10³/µL', lo: 5.5, hi: 19.5 },
        { key: 'hct', name: 'HCT (적혈구용적)', unit: '%', lo: 30, hi: 45 },
        { key: 'plt', name: 'PLT (혈소판)', unit: '10³/µL', lo: 200, hi: 700 },
        { key: 'alb', name: 'Albumin (알부민)', unit: 'g/dL', lo: 2.5, hi: 3.9 },
        { key: 'k', name: 'Potassium (칼륨)', unit: 'mmol/L', lo: 3.5, hi: 5.1 },
        { key: 'phos', name: 'Phosphorus (인)', unit: 'mg/dL', lo: 2.5, hi: 6.0 }
      ]
    }
  };

  const SYSTEMS = [
    {
      key: 'kidney', label: '신장', need: ['bun', 'crea', 'sdma', 'phos', 'k'],
      title: '신장 수치가 평소보다 올라가 있어요',
      body: 'BUN·크레아티닌·SDMA 가운데 올라간 항목이 있습니다. 노령견·묘에서 흔한 만성 신장질환은 초기에 증상이 거의 없어, 수치가 조금만 올라도 3~6개월 간격 재검을 권합니다. 물을 많이 마시고 소변량이 늘었는지, 입맛이 떨어졌는지 함께 살펴보세요.',
      diet: '신장 처방식(단백질·인 완화)으로 바꾸는 상담이 필요합니다. 처방식은 수의사 처방 후 급여하고, 일반 사료와 섞어 서서히 전환하세요.',
      tests: 'SDMA·크레아티닌 재검, 소변검사(단백뇨), 혈압 측정'
    },
    {
      key: 'liver', label: '간', need: ['alt', 'ast', 'alp', 'alb'],
      title: '간 수치(ALT·AST·ALP)가 높게 나왔어요',
      body: '간세포가 자극을 받으면 ALT가, 담즙 흐름이 막히면 ALP가 주로 올라갑니다. 한 번의 수치만으로 병을 단정하지 않고 2~4주 뒤 재검해 추세를 보는 것이 일반적입니다. 식욕 부진·구토·황달(눈·잇몸이 노래짐)이 있으면 바로 병원에 가야 합니다.',
      diet: '간 처방식 또는 소화가 쉬운 고품질 단백 사료로 상담하세요. 간식은 줄이고, 사람 음식·기름진 음식은 피합니다.',
      tests: 'ALT·AST·ALP 재검, 담즙산 검사, 복부 초음파'
    },
    {
      key: 'glucose', label: '혈당', need: ['glu', 'tg'],
      title: '혈당이 높게 측정됐어요',
      body: '식후 측정은 원래 올라가므로 공복 8시간 뒤 재측정이 필요합니다. 물을 많이 마시고 소변량이 늘며 체중이 줄어드는 모습이 함께 있으면 당뇨를 확인해야 합니다. 고양이는 병원 스트레스만으로도 혈당이 오르므로 과당혈증 소견과 함께 판단합니다.',
      diet: '당뇨 처방식(고섬유·저탄수) 상담이 필요합니다. 간식과 습식캔의 당 함량을 확인하고 급여 시간을 일정하게 맞춰 주세요.',
      tests: '공복 혈당, 과당아민, 소변 당·케톤'
    },
    {
      key: 'lipid', label: '지질', need: ['tg', 'chol'],
      title: '중성지방·콜레스테롤이 높아요',
      body: '식후 측정 영향이 크고, 비만·췌장·갑상선 저하와도 연결됩니다. 중성지방이 크게 높으면 췌장염 위험이 있어 구토·복통이 있으면 즉시 진료가 필요합니다.',
      diet: '저지방 처방식으로 바꾸고, 간식은 삶은 닭가슴살 정도로 제한하세요.',
      tests: '췌장 리파아제(fPL), 복부 초음파, 체중·BCS 측정'
    },
    {
      key: 'thyroid', label: '갑상선', need: ['t4'],
      title: '갑상선 수치가 참고 범위를 벗어났어요',
      body: '개에서 T4가 낮으면 갑상선 기능 저하를, 고양이에서 높으면 기능 항진을 의심합니다. 고양이 항진증은 살이 빠지는데 잘 먹고, 밤에 소리를 내는 모습으로 나타나기도 합니다. 확진에는 추가 검사가 필요합니다.',
      diet: '고양이 항진증은 요오드 제한 처방식이 사용되며, 개 기능 저하는 약물 치료가 기본입니다. 임의로 사료만 바꾸지 마세요.',
      tests: 'fT4, TSH(개), T3(고양이), 신장 수치 동반 확인'
    },
    {
      key: 'blood', label: '혈액', need: ['wbc', 'hct', 'plt'],
      title: '혈액 수치에 확인할 항목이 있어요',
      body: '백혈구가 높으면 염증·감염, 낮으면 면역 저하를 의심합니다. HCT가 낮으면 빈혈이며, 혈소판이 낮으면 출혈 위험이 있어 멍·코피를 살펴야 합니다. 잇몸이 창백한지 확인해 보세요.',
      diet: '빈혈이 있으면 철분·단백이 충분한 처방식 상담이 필요합니다. 원인 감별이 먼저입니다.',
      tests: '혈구 재검, 망상적혈구 수, 응고검사(혈소판 낮을 때)'
    },
    {
      key: 'protein', label: '단백', need: ['alb'],
      title: '알부민이 낮아요',
      body: '알부민은 간에서 만들어지고 신장·장으로 빠져나갑니다. 낮으면 간 기능 저하, 단백 소실성 신장·장 질환, 영양 부족을 감별해야 합니다. 부종이나 복수가 보이면 바로 진료하세요.',
      diet: '원인에 따라 단백질 양이 달라지므로(신장 vs 간) 임의로 고단백·저단백을 결정하면 안 됩니다.',
      tests: '소변 단백/크레아티닌 비율, 간 수치, 복부 초음파'
    }
  ];

  /* 참고용 상품 카드 — 실제 링크는 파트너스 승인 후 연결 */
  const PRODUCTS = [
    { key: 'kidney', tag: '신장 케어', title: '신장 처방식·저인 사료', kw: '강아지 신장 처방식 사료', note: '수의사 처방 후 구매' },
    { key: 'joint', tag: '관절·노령견', title: '노령견 관절·미끄럼방지 매트', kw: '노령견 관절 미끄럼방지 매트', note: '미끄러운 바닥은 관절에 부담' },
    { key: 'water', tag: '수분 섭취', title: '흐르는 물 급수기', kw: '고양이 흐르는 물 급수기', note: '신장·요로 관리에 도움' },
    { key: 'weight', tag: '체중·당뇨', title: '저지방·체중관리 사료', kw: '강아지 저지방 체중관리 사료', note: '급여량 계량 필수' }
  ];

  function num(v) { const n = parseFloat(String(v).replace(/[^0-9.\-]/g, '')); return isNaN(n) ? null : n; }

  function judge(item, value) {
    if (value == null) return null;
    if (value < item.lo) {
      const far = value < item.lo * 0.7;
      return { state: 'low', level: far ? 'warn' : 'boundary', text: far ? '낮음' : '경계(낮음)' };
    }
    if (value > item.hi) {
      const far = value > item.hi * 1.5;
      return { state: 'high', level: far ? 'warn' : 'boundary', text: far ? '높음' : '경계(높음)' };
    }
    return { state: 'ok', level: 'ok', text: '정상' };
  }

  function analyze(species, values) {
    const ref = REF[species] || REF.dog;
    const results = ref.items.map(item => {
      const v = num(values[item.key]);
      const j = judge(item, v);
      return { ...item, value: v, judge: j };
    });
    const flagged = results.filter(r => r.judge && r.judge.state !== 'ok');

    const found = [];
    SYSTEMS.forEach(sys => {
      const hits = flagged.filter(f => sys.need.includes(f.key));
      if (hits.length) found.push({ ...sys, hits });
    });

    /* 중증도 정렬: warn 먼저 */
    found.sort((a, b) => {
      const s = x => x.hits.some(h => h.judge.level === 'warn') ? 1 : 0;
      return s(b) - s(a);
    });

    const hasWarn = found.some(f => f.hits.some(h => h.judge.level === 'warn'));
    const headline = !flagged.length
      ? '입력한 수치는 모두 참고 범위 안에 있어요'
      : found.length
        ? `${flagged.length}개 수치, ${found.length}개 부문에서 확인이 필요해요`
        : '참고 범위를 살짝 벗어난 항목이 있어요';

    const level = !flagged.length ? 'ok' : hasWarn ? 'warn' : 'boundary';
    return { ref, results, flagged, found, headline, level, species };
  }

  return { REF, SYSTEMS, PRODUCTS, analyze };
})();
