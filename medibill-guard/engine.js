/* MediBill Guard — 비급여 진료비 적정가·실손 청구 판독 엔진
   브라우저와 Node 양쪽에서 동작하는 순수 로직 (서버 전송 없음) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MBG = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';

  /* ── 진료 과목 ───────────────────────────── */
  var SPECIALTIES = [
    { id: 'dental', label: '치과', short: '임플란트·크라운·신경치료' },
    { id: 'derm', label: '피부과·성형', short: '보톡스·필러·레이저' },
    { id: 'rehab', label: '도수·재활', short: '도수치료·체외충격파' },
    { id: 'kmed', label: '한의원', short: '추나·약침·한약' },
    { id: 'eye', label: '안과', short: '백내장·라식·라섹' }
  ];

  /* ── 실손보험 세대 ───────────────────────────
     판매 시기와 자기부담 구조만 요약한 참고 정보 */
  var GENERATIONS = {
    '1': {
      id: '1', label: '1세대', period: '2009년 10월 이전 가입',
      structure: '급여·비급여 통합', selfLabel: '자기부담 0%(손보)~20%(생보)',
      summary: '급여와 비급여를 함께 보장하고 자기부담이 가장 낮아요 · 가입 보험사에 따라 0% 또는 20%'
    },
    '2': {
      id: '2', label: '2세대', period: '2009년 10월~2017년 3월 가입',
      structure: '급여·비급여 통합', selfLabel: '자기부담 10~20%',
      summary: '비급여도 통합 보장하지만 10~20%를 스스로 부담해요 · 통원 공제가 붙어요'
    },
    '3': {
      id: '3', label: '3세대', period: '2017년 4월~2021년 6월 가입',
      structure: '급여·비급여 분리', selfLabel: '급여 10~20% / 비급여 20~30%',
      summary: '비급여는 특약으로 분리됐고 도수·주사·MRI는 3대 비급여 특약으로 관리해요'
    },
    '4': {
      id: '4', label: '4세대', period: '2021년 7월~2026년 5월 신규 가입',
      structure: '급여 주계약 + 비급여 특약', selfLabel: '급여 20% / 비급여 30%',
      summary: '비급여는 특약에 가입해야만 보장되고 도수·주사·MRI는 별도 한도가 있어요'
    }
  };

  /* ── 항목 카탈로그 ───────────────────────────
     min~max는 1회·1개 기준 참고 시세 범위(원)
     기준: 2025년 건강보험심사평가원 비급여 진료비용 공개자료와 일반 개원가 공개 정보
     kind: 급여 / 일부급여 / 비급여, cosmetic: 미용·시력교정 목적 면책 */
  var CATALOG = [
    /* 치과 */
    { id: 'implant', spec: 'dental', label: '임플란트(1개)', unit: '개', keys: ['임플란트', 'implant'],
      min: 800000, max: 2500000, typical: 1150000, kind: '비급여', sessionWarn: 10,
      basis: '2025 심평원 의원급 임플란트 55만~250만원, 중간 120만원',
      note: '식립술·상부구조·보철이 모두 포함된 금액인지 확인하세요 — 대학병원·상급종합은 더 높을 수 있어요' },
    { id: 'bone_graft', spec: 'dental', label: '뼈이식(1부위)', unit: '부위', keys: ['뼈이식', '골이식'],
      min: 300000, max: 800000, typical: 500000, kind: '비급여', sessionWarn: 6,
      basis: '개원가 뼈이식 30만~80만원', note: '임플란트와 별도 청구되는지, 부위당인지 확인하세요' },
    { id: 'crown', spec: 'dental', label: '크라운(1개)', unit: '개', keys: ['크라운', '지르코니아', '보철'],
      min: 500000, max: 800000, typical: 650000, kind: '비급여', sessionWarn: 16,
      basis: '개원가 지르코니아 크라운 50만~80만원, PFM 50만~70만원',
      note: '재료(지르코니아·PFM·금)와 임시치아 비용 포함 여부를 확인하세요 — 대학병원은 심평원 평균이 더 높아요' },
    { id: 'root_canal', spec: 'dental', label: '신경치료(치아 1개·3회)', unit: '치아', keys: ['신경치료', '근관치료', '근관'],
      min: 30000, max: 150000, typical: 80000, kind: '급여', sessionWarn: 8,
      basis: '신경치료는 급여 항목 · 3회 내원 본인부담 3만5천~8만원 안팎',
      note: '급여 항목인데 비급여로 전액 청구되면 과다 청구예요' },
    { id: 'root_canal_private', spec: 'dental', label: '신경 재치료(비급여·1치아)', unit: '치아', keys: ['신경재치료', '재신경치료', '근관재치료', '비급여신경치료', '현미경신경치료', '재근관'],
      min: 300000, max: 800000, typical: 500000, kind: '비급여', sessionWarn: 6,
      basis: '재치료·현미경 근관은 비급여로 30만~80만원 안팎',
      note: '이전 치료 실패·복잡한 근관이라면 비급여가 맞을 수 있어요 — 치료 필요성과 범위를 확인하세요' },
    { id: 'resin', spec: 'dental', label: '레진 충전(1개)', unit: '개', keys: ['레진', '충전'],
      min: 70000, max: 200000, typical: 100000, kind: '비급여', sessionWarn: 10,
      basis: '개원가 레진 충전 7만~15만원, 어금니 10만~20만원',
      note: '충치 범위(1면·2면)와 재료에 따라 달라져요' },
    { id: 'inlay', spec: 'dental', label: '인레이(1개)', unit: '개', keys: ['인레이', '온레이'],
      min: 200000, max: 450000, typical: 300000, kind: '비급여', sessionWarn: 10,
      basis: '개원가 인레이 20만~45만원', note: '재료와 치아 위치를 확인하세요' },
    { id: 'extraction', spec: 'dental', label: '발치(1개)', unit: '개', keys: ['발치'],
      min: 20000, max: 150000, typical: 60000, kind: '일부급여', sessionWarn: 8,
      basis: '급여 발치 2만원 안팎, 난발치·매복치는 10만원 이상',
      note: '매복치·난발치가 아니라면 급여 적용 여부를 확인하세요' },
    { id: 'scaling', spec: 'dental', label: '스케일링(1회)', unit: '회', keys: ['스케일링'],
      min: 10000, max: 120000, typical: 50000, kind: '일부급여', sessionWarn: 4,
      basis: '연 1회 급여 스케일링 본인부담 1만원 안팎, 비급여 5만~12만원',
      note: '연 1회 급여 대상인지 확인하면 비용을 줄일 수 있어요' },
    { id: 'ortho', spec: 'dental', label: '치아교정(전체)', unit: '건', keys: ['교정', '치아교정'],
      min: 3000000, max: 8000000, typical: 4500000, kind: '비급여', cosmetic: true,
      basis: '교정 350만~600만원 안팎, 장치·기간에 따라 차이',
      note: '미용 목적 교정은 실손 보장 대상이 아니에요' },
    { id: 'whitening', spec: 'dental', label: '치아미백', unit: '회', keys: ['미백'],
      min: 200000, max: 800000, typical: 400000, kind: '비급여', cosmetic: true,
      basis: '개원가 미백 20만~80만원', note: '미용 목적은 실손 보장 대상이 아니에요' },

    /* 피부과·성형 */
    { id: 'botox', spec: 'derm', label: '보톡스(1부위)', unit: '부위', keys: ['보톡스', '보툴리눔'],
      min: 50000, max: 300000, typical: 150000, kind: '비급여', cosmetic: true, sessionWarn: 8,
      basis: '부위당 5만~30만원', note: '미용 목적 보톡스는 실손 보장 대상이 아니에요' },
    { id: 'filler', spec: 'derm', label: '필러(1cc)', unit: 'cc', keys: ['필러'],
      min: 300000, max: 800000, typical: 500000, kind: '비급여', cosmetic: true, sessionWarn: 10,
      basis: '1cc당 30만~80만원', note: '미용 목적 필러는 실손 보장 대상이 아니에요' },
    { id: 'toning', spec: 'derm', label: '레이저토닝(1회)', unit: '회', keys: ['토닝', '레이저토닝'],
      min: 30000, max: 100000, typical: 60000, kind: '비급여', cosmetic: true, sessionWarn: 20,
      basis: '1회 3만~10만원', note: '미용 목적 레이저는 실손 보장 대상이 아니에요' },
    { id: 'fractional', spec: 'derm', label: '프락셀(1회)', unit: '회', keys: ['프락셀', '점레이저'],
      min: 200000, max: 600000, typical: 350000, kind: '비급여', cosmetic: true, sessionWarn: 10,
      basis: '1회 20만~60만원', note: '흉터·미용 목적은 실손 보장 대상이 아니에요' },
    { id: 'lifting', spec: 'derm', label: '리프팅(1회)', unit: '회', keys: ['리프팅', '써마지', '슈링크', '울쎄라'],
      min: 500000, max: 3000000, typical: 1500000, kind: '비급여', cosmetic: true, sessionWarn: 6,
      basis: '장비·부위에 따라 50만~300만원', note: '미용 목적 리프팅은 실손 보장 대상이 아니에요' },
    { id: 'acne', spec: 'derm', label: '여드름 치료(1회)', unit: '회', keys: ['여드름'],
      min: 50000, max: 200000, typical: 100000, kind: '비급여', sessionWarn: 20,
      basis: '1회 5만~20만원', note: '염증·낭종 치료 목적이면 급여 항목이 함께 적용될 수 있어요' },
    { id: 'double_eyelid', spec: 'derm', label: '쌍꺼풀 수술', unit: '건', keys: ['쌍꺼풀'],
      min: 2500000, max: 6000000, typical: 3500000, kind: '비급여', cosmetic: true,
      basis: '250만~600만원', note: '미용 목적 성형은 실손 보장 대상이 아니에요' },
    { id: 'rhinoplasty', spec: 'derm', label: '코 성형', unit: '건', keys: ['코성형', '비중격', '코 수술'],
      min: 4000000, max: 12000000, typical: 6000000, kind: '비급여', cosmetic: true,
      basis: '400만~1,200만원', note: '미용 목적 성형은 실손 보장 대상이 아니에요' },
    { id: 'lipo', spec: 'derm', label: '지방흡입(1부위)', unit: '부위', keys: ['지방흡입'],
      min: 2000000, max: 8000000, typical: 3500000, kind: '비급여', cosmetic: true, sessionWarn: 6,
      basis: '부위당 200만~800만원', note: '미용 목적 지방흡입은 실손 보장 대상이 아니에요' },
    { id: 'skincare', spec: 'derm', label: '피부관리(1회)', unit: '회', keys: ['피부관리', '스킨케어'],
      min: 50000, max: 150000, typical: 80000, kind: '비급여', cosmetic: true, sessionWarn: 20,
      basis: '1회 5만~15만원', note: '미용 목적 피부관리는 실손 보장 대상이 아니에요' },

    /* 도수·재활 */
    { id: 'manual', spec: 'rehab', label: '도수치료(1회)', unit: '회', keys: ['도수치료', '도수'],
      min: 50000, max: 255000, typical: 108000, kind: '비급여', rehab3: true, sessionWarn: 50,
      basis: '2025 심평원 도수치료 평균 10만8천원, 의원 최고 25만5천원',
      note: '4세대는 도수·체외충격파·증식 합산 연 350만원·50회 한도예요' },
    { id: 'eswt', spec: 'rehab', label: '체외충격파(1회)', unit: '회', keys: ['체외충격파', '충격파'],
      min: 50000, max: 175000, typical: 76000, kind: '비급여', rehab3: true, sessionWarn: 50,
      basis: '2025 심평원 체외충격파 평균 7만6천원, 의원 최고 17만5천원',
      note: '도수치료와 합산해 연 50회 한도가 적용돼요' },
    { id: 'prolotherapy', spec: 'rehab', label: '증식치료(1회)', unit: '회', keys: ['증식치료', '프롤로'],
      min: 30000, max: 120000, typical: 64000, kind: '비급여', rehab3: true, sessionWarn: 50,
      basis: '2025 심평원 증식치료 평균 6만4천원', note: '도수·체외충격파와 합산 50회 한도예요' },
    { id: 'exercise', spec: 'rehab', label: '재활운동치료(1회)', unit: '회', keys: ['재활운동', '운동치료'],
      min: 40000, max: 120000, typical: 80000, kind: '비급여', sessionWarn: 30,
      basis: '1회 4만~12만원', note: '도수치료와 별도로 청구되는지, 중복 작업은 없는지 확인하세요' },
    { id: 'traction', spec: 'rehab', label: '견인치료(1회)', unit: '회', keys: ['견인'],
      min: 20000, max: 60000, typical: 35000, kind: '일부급여', sessionWarn: 30,
      basis: '1회 2만~6만원', note: '급여 적용이 가능한 항목이에요' },
    { id: 'electro', spec: 'rehab', label: '전기치료(1회)', unit: '회', keys: ['전기치료', '저주파'],
      min: 10000, max: 40000, typical: 20000, kind: '일부급여', sessionWarn: 30,
      basis: '1회 1만~4만원', note: '급여 적용이 가능한 항목이에요' },
    { id: 'ultrasound', spec: 'rehab', label: '초음파치료(1회)', unit: '회', keys: ['초음파치료'],
      min: 10000, max: 30000, typical: 15000, kind: '급여', sessionWarn: 30,
      basis: '급여 물리치료 1회 1만~3만원', note: '급여 항목이에요' },
    { id: 'hotpack', spec: 'rehab', label: '온냉습포(1회)', unit: '회', keys: ['온냉습포', '습포', '핫팩'],
      min: 10000, max: 30000, typical: 15000, kind: '급여', sessionWarn: 30,
      basis: '급여 물리치료 1회 1만~3만원', note: '급여 항목이에요' },
    { id: 'injection', spec: 'rehab', label: '비급여 주사(1회)', unit: '회', keys: ['주사', '영양주사', '비타민주사'],
      min: 30000, max: 300000, typical: 100000, kind: '비급여', injection: true, sessionWarn: 50,
      basis: '주사 종류·용량에 따라 3만~30만원', note: '4세대는 비급여 주사료 연 250만원·50회 특약이 따로 있어요' },

    /* 한의원 */
    { id: 'chuna_simple', spec: 'kmed', label: '추나(단순·1회)', unit: '회', keys: ['단순추나', '추나단순', '추나요법단순', '추나요법', '추나'],
      min: 10000, max: 50000, typical: 28000, kind: '일부급여', sessionWarn: 30,
      basis: '2025 심평원 단순추나 평균 2만8천원, 최고 5만원',
      note: '디스크·협착 등 급여 대상이면 본인부담이 크게 줄어요' },
    { id: 'chuna_complex', spec: 'kmed', label: '추나(복잡·1회)', unit: '회', keys: ['복잡추나', '추나복잡', '추나요법복잡'],
      min: 17000, max: 100000, typical: 46000, kind: '일부급여', sessionWarn: 30,
      basis: '2025 심평원 복잡추나 평균 4만6천원, 최고 10만원',
      note: '급여 대상 여부와 본인부담률을 확인하세요' },
    { id: 'chuna_special', spec: 'kmed', label: '추나(특수·1회)', unit: '회', keys: ['특수추나', '추나특수', '추나요법특수', '탈구추나'],
      min: 35000, max: 154000, typical: 72000, kind: '비급여', sessionWarn: 20,
      basis: '2025 심평원 특수추나 평균 7만2천원, 최고 15만4천원',
      note: '특수추나는 대부분 비급여예요' },
    { id: 'pharmacopuncture', spec: 'kmed', label: '약침(1회)', unit: '회', keys: ['약침'],
      min: 10000, max: 80000, typical: 30000, kind: '비급여', injection: true, sessionWarn: 50,
      basis: '2025 심평원 약침 평균 3만원 안팎, 중간 1만원',
      note: '4세대는 비급여 주사 특약에 가입해야 보상돼요' },
    { id: 'herbal', spec: 'kmed', label: '한약(10일분)', unit: '건', keys: ['한약', '탕약', '첩약'],
      min: 100000, max: 400000, typical: 250000, kind: '비급여', notCoveredReason: '한약은 일반적으로 실손 보장 대상이 아니에요',
      basis: '10일분 10만~40만원', note: '한약은 실손 청구가 어려운 항목이에요' },
    { id: 'acupuncture', spec: 'kmed', label: '침 치료(1회)', unit: '회', keys: ['침치료', '침'],
      min: 5000, max: 40000, typical: 15000, kind: '일부급여', sessionWarn: 40,
      basis: '급여 침 1회 5천~2만원, 비급여 2만~4만원', note: '급여 적용 여부를 확인하세요' },
    { id: 'cupping', spec: 'kmed', label: '부항(1회)', unit: '회', keys: ['부항'],
      min: 10000, max: 40000, typical: 20000, kind: '비급여', sessionWarn: 40,
      basis: '1회 1만~4만원', note: '비급여 항목이에요' },
    { id: 'moxa', spec: 'kmed', label: '뜸(1회)', unit: '회', keys: ['뜸'],
      min: 10000, max: 40000, typical: 20000, kind: '비급여', sessionWarn: 40,
      basis: '1회 1만~4만원', note: '비급여 항목이에요' },

    /* 안과 */
    { id: 'cataract', spec: 'eye', label: '백내장 수술(1안)', unit: '안', keys: ['백내장'],
      min: 1500000, max: 4000000, typical: 2500000, kind: '일부급여', sessionWarn: 4,
      basis: '백내장 수술 150만~400만원, 렌즈 종류에 따라 차이',
      note: '질병 치료 목적이면 급여가 적용되고 렌즈 차액만 비급여예요' },
    { id: 'multifocal_lens', spec: 'eye', label: '다초점 인공수정체(1안)', unit: '안', keys: ['다초점', '인공수정체', '렌즈삽입'],
      min: 500000, max: 2000000, typical: 1200000, kind: '비급여', sessionWarn: 4,
      basis: '1안 50만~200만원', note: '렌즈 차액은 비급여이고 실손 보장이 제한될 수 있어요' },
    { id: 'lasik', spec: 'eye', label: '라식(양안)', unit: '양안', keys: ['라식'],
      min: 1200000, max: 3000000, typical: 1800000, kind: '비급여', cosmetic: true,
      basis: '양안 120만~300만원', note: '시력교정 목적은 실손 보장 대상이 아니에요' },
    { id: 'lasek', spec: 'eye', label: '라섹(양안)', unit: '양안', keys: ['라섹'],
      min: 1000000, max: 2500000, typical: 1600000, kind: '비급여', cosmetic: true,
      basis: '양안 100만~250만원', note: '시력교정 목적은 실손 보장 대상이 아니에요' },
    { id: 'smile', spec: 'eye', label: '스마일라식(양안)', unit: '양안', keys: ['스마일'],
      min: 2000000, max: 4000000, typical: 2800000, kind: '비급여', cosmetic: true,
      basis: '양안 200만~400만원', note: '시력교정 목적은 실손 보장 대상이 아니에요' },
    { id: 'presbyopia', spec: 'eye', label: '노안교정(양안)', unit: '양안', keys: ['노안'],
      min: 3000000, max: 6000000, typical: 4000000, kind: '비급여', cosmetic: true,
      basis: '양안 300만~600만원', note: '시력교정 목적은 실손 보장 대상이 아니에요' },
    { id: 'dry_eye', spec: 'eye', label: '안구건조증 치료(1회)', unit: '회', keys: ['안구건조', '건조증'],
      min: 30000, max: 150000, typical: 70000, kind: '일부급여', sessionWarn: 20,
      basis: '1회 3만~15만원', note: '급여 치료와 비급여 치료를 구분해 확인하세요' },
    { id: 'dream_lens', spec: 'eye', label: '드림렌즈', unit: '쌍', keys: ['드림렌즈'],
      min: 800000, max: 1800000, typical: 1200000, kind: '비급여', cosmetic: true,
      basis: '80만~180만원', note: '시력교정 목적은 실손 보장 대상이 아니에요' }
  ];

  /* ── 프리셋 견적 ─────────────────────────── */
  var PRESETS = [
    {
      id: 'dental', specialty: 'dental', title: '치과 임플란트 2개', sub: '뼈이식·크라운·신경치료까지 묶은 견적',
      items: [
        { name: '임플란트(1개)', unit: 3000000, qty: 2 },
        { name: '뼈이식(1부위)', unit: 900000, qty: 1 },
        { name: '크라운(1개)', unit: 900000, qty: 2 },
        { name: '신경치료(치아 1개·3회)', unit: 120000, qty: 1 },
        { name: '레진 충전(1개)', unit: 250000, qty: 3 }
      ]
    },
    {
      id: 'rehab', specialty: 'rehab', title: '도수치료 20회 패키지', sub: '도수·충격파·운동치료를 한 번에 결제하자는 견적',
      items: [
        { name: '도수치료(1회)', unit: 300000, qty: 20 },
        { name: '체외충격파(1회)', unit: 200000, qty: 10 },
        { name: '재활운동치료(1회)', unit: 150000, qty: 10 },
        { name: '비급여 주사(1회)', unit: 300000, qty: 5 }
      ]
    },
    {
      id: 'derm', specialty: 'derm', title: '피부과 미용 시술', sub: '보톡스·필러·토닝·리프팅을 묶은 견적',
      items: [
        { name: '보톡스(1부위)', unit: 200000, qty: 3 },
        { name: '필러(1cc)', unit: 900000, qty: 2 },
        { name: '레이저토닝(1회)', unit: 150000, qty: 10 },
        { name: '리프팅(1회)', unit: 3500000, qty: 1 }
      ]
    },
    {
      id: 'kmed', specialty: 'kmed', title: '한의원 추나·약침', sub: '추나 15회와 약침·한약을 함께 권한 견적',
      items: [
        { name: '추나(복잡·1회)', unit: 80000, qty: 10 },
        { name: '추나(특수·1회)', unit: 200000, qty: 5 },
        { name: '약침(1회)', unit: 100000, qty: 10 },
        { name: '한약(10일분)', unit: 600000, qty: 1 },
        { name: '침 치료(1회)', unit: 30000, qty: 10 }
      ]
    }
  ];

  /* ── 실손 계산 모델 ─────────────────────────
     자기부담률 lo~hi, 통원 공제 ded(원/회), visitCap(원/회) */
  var GEN_MODEL = {
    '1': { merge: true, covered: { lo: 0, hi: 0.2, ded: 0 }, non: { lo: 0, hi: 0.2, ded: 0 }, visitCap: 0, specialCap: 0, specialSessions: 0, injectionCap: 0, injectionSessions: 0 },
    '2': { merge: true, covered: { lo: 0.1, hi: 0.2, ded: 10000 }, non: { lo: 0.1, hi: 0.2, ded: 10000 }, visitCap: 0, specialCap: 0, specialSessions: 0, injectionCap: 0, injectionSessions: 0 },
    '3': { merge: false, covered: { lo: 0.1, hi: 0.2, ded: 10000 }, non: { lo: 0.2, hi: 0.3, ded: 30000 }, visitCap: 0, specialCap: 0, specialSessions: 50, injectionCap: 0, injectionSessions: 50 },
    '4': { merge: false, covered: { lo: 0.2, hi: 0.2, ded: 10000 }, non: { lo: 0.3, hi: 0.3, ded: 30000 }, visitCap: 200000, specialCap: 3500000, specialSessions: 50, injectionCap: 2500000, injectionSessions: 50 }
  };

  function parseMoney(v) {
    if (v == null) return 0;
    var s = String(v).trim();
    if (s.charAt(0) === '-') return 0;
    var n = s.replace(/[^0-9]/g, '');
    if (!n) return 0;
    var x = parseInt(n, 10);
    return isFinite(x) && x > 0 ? x : 0;
  }

  function fmt(n) {
    var x = Math.round(Number(n) || 0);
    return String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function pct(n) {
    var x = Math.round((Number(n) || 0) * 1000) / 10;
    return (x % 1 === 0 ? String(x) : String(x)) + '%';
  }

  function norm(s) {
    return String(s == null ? '' : s).toLowerCase()
      .replace(/[\s()\[\]{}·,./\\+\-]/g, '')
      .replace(/교체|시술|수술|치료|요법/g, '');
  }

  function matchItem(name, spec) {
    var n = norm(name);
    if (!n) return null;
    var best = null, bestLen = 0;
    for (var i = 0; i < CATALOG.length; i++) {
      var c = CATALOG[i];
      for (var k = 0; k < c.keys.length; k++) {
        var key = norm(c.keys[k]);
        if (!key) continue;
        if (n.indexOf(key) >= 0) {
          var score = key.length + (spec && c.spec === spec ? 100 : 0);
          if (score > bestLen) { best = c; bestLen = score; }
        }
      }
    }
    return best;
  }

  function getItem(id) {
    for (var i = 0; i < CATALOG.length; i++) if (CATALOG[i].id === id) return CATALOG[i];
    return null;
  }

  function catalogFor(spec) {
    return CATALOG.filter(function (c) { return c.spec === spec; });
  }

  function roundWon(n) { return Math.round(Number(n) || 0); }

  /* ── 항목 한 건 판정 ─────────────────────── */
  function judgeRow(row, spec) {
    var unit = parseMoney(row.unit);
    var qty = Math.max(1, Math.min(999, parseInt(row.qty, 10) || 1));
    var quote = unit * qty;
    var item = matchItem(row.name, spec);
    var out = {
      name: String(row.name == null ? '' : row.name).trim(),
      unit: unit, qty: qty, quote: quote,
      matched: false, itemId: null, item: null,
      level: '미확인', ratio: 0, savings: 0,
      ref: null, issues: [], flags: []
    };
    if (!item) {
      if (out.name) {
        out.issues.push({ type: '시세 미확인', level: '미확인', detail: '카탈로그에 없는 항목이에요 — 진료비 세부내역서의 공식 항목명과 단가를 확인하세요' });
      }
      return out;
    }
    out.matched = true;
    out.item = item;
    out.itemId = item.id;
    var p = unit;
    var ratio = item.max > 0 ? p / item.max : 0;
    out.ratio = ratio;
    out.ref = {
      min: item.min, max: item.max, typical: item.typical, unit: item.unit,
      lineMin: item.min * qty, lineMax: item.max * qty
    };
    out.savings = Math.max(0, (p - item.max) * qty);

    if (item.kind === '급여') {
      out.flags.push({ type: '급여 항목', level: 'info', detail: '건강보험이 적용되는 항목이에요 — 비급여로 전액 청구됐는지 확인하세요' });
    } else if (item.kind === '일부급여') {
      out.flags.push({ type: '일부 급여', level: 'info', detail: '급여와 비급여가 섞일 수 있는 항목이에요 — 급여 적용 가능한 부분을 확인하세요' });
    }
    if (item.cosmetic) {
      out.flags.push({ type: '미용 면책', level: 'warn', detail: '미용·시력교정 목적은 실손보험에서 보상하지 않아요' });
    }
    if (item.notCoveredReason) {
      out.flags.push({ type: '보장 제외', level: 'warn', detail: item.notCoveredReason });
    }
    if (item.rehab3) {
      out.flags.push({ type: '3대 비급여', level: 'info', detail: '3·4세대는 도수·체외충격파·증식을 합산해 연 50회 한도가 적용돼요' });
    }
    if (item.injection) {
      out.flags.push({ type: '주사 특약', level: 'info', detail: '비급여 주사는 4세대에서 별도 특약·한도가 적용돼요' });
    }

    if (p <= 0) {
      out.level = '미확인';
      out.issues.push({ type: '금액 없음', level: '미확인', detail: '단가를 입력하면 판정할 수 있어요' });
      return out;
    }

    if (ratio > 1.15) {
      out.level = '과잉';
      out.issues.push({
        type: '시세 상한 초과', level: '과잉',
        detail: '1' + item.unit + ' ' + fmt(p) + '원은 참고 상한 ' + fmt(item.max) + '원보다 ' + pct(p / item.max - 1) + ' 높아요 — 포함 범위와 재료를 확인하고 다른 병원 견적과 비교하세요'
      });
    } else if (ratio > 1) {
      out.level = '주의';
      out.issues.push({
        type: '상한 근접', level: '주의',
        detail: '1' + item.unit + ' ' + fmt(p) + '원은 참고 상한 ' + fmt(item.max) + '원을 ' + pct(p / item.max - 1) + ' 넘어요 — 상한 안이라도 포함 항목을 확인하세요'
      });
    } else if (p < item.min * 0.7) {
      out.level = '주의';
      out.issues.push({
        type: '시세 하한 미만', level: '주의',
        detail: '1' + item.unit + ' ' + fmt(p) + '원은 참고 하한 ' + fmt(item.min) + '원보다 낮아요 — 재료·추가 비용이 따로 붙는지, 축소 치료가 아닌지 확인하세요'
      });
    } else {
      out.level = '적정';
    }

    if (item.sessionWarn && qty > item.sessionWarn) {
      if (out.level === '적정') out.level = '주의';
      out.issues.push({
        type: '과다 횟수', level: '주의',
        detail: '이 항목은 ' + item.sessionWarn + '회를 넘으면 한도·효과 입증 문제가 생길 수 있어요 — ' + qty + '회 처방의 근거를 확인하세요'
      });
    }
    if (item.rehab3 && qty >= 10) {
      out.flags.push({ type: '10회 단위 입증', level: 'info', detail: '10회를 넘기면 증상 개선을 보여주는 소견서·검사기록이 필요해요' });
    }

    return out;
  }

  /* ── 실손 예상 보상 ─────────────────────── */
  function payoutRows(rows, model, visitCap) {
    var lo = 0, hi = 0, sessions = 0;
    rows.forEach(function (r) {
      sessions += r.qty;
      var capUnit = visitCap > 0 ? Math.min(r.unit, visitCap) : r.unit;
      var base = capUnit * r.qty;
      var dedLo = Math.max(model.ded, capUnit * model.lo) * r.qty;
      var dedHi = Math.max(model.ded, capUnit * model.hi) * r.qty;
      lo += Math.max(0, base - dedHi);
      hi += Math.max(0, base - dedLo);
    });
    return { lo: roundWon(lo), hi: roundWon(hi), sessions: sessions };
  }

  function applyCaps(bucket, capAmount, maxSessions) {
    var out = { lo: bucket.lo, hi: bucket.hi, capped: false, sessionCapped: false, sessions: bucket.sessions };
    if (maxSessions > 0 && bucket.sessions > maxSessions && bucket.sessions > 0) {
      var f = maxSessions / bucket.sessions;
      out.lo = roundWon(out.lo * f);
      out.hi = roundWon(out.hi * f);
      out.sessionCapped = true;
    }
    if (capAmount > 0) {
      if (out.hi > capAmount) { out.hi = capAmount; out.capped = true; }
      if (out.lo > capAmount) { out.lo = capAmount; out.capped = true; }
    }
    return out;
  }

  function insuranceFor(rows, genId) {
    var gen = GENERATIONS[String(genId)] || GENERATIONS['4'];
    var model = GEN_MODEL[gen.id];
    var covered = [], non = [], special = [], injection = [], exempt = [], pending = [];
    var sums = { covered: 0, non: 0, special: 0, injection: 0, exempt: 0, pending: 0 };

    rows.forEach(function (r) {
      if (!r.matched) { pending.push(r); sums.pending += r.quote; return; }
      if (r.item.cosmetic || r.item.notCoveredReason) { exempt.push(r); sums.exempt += r.quote; return; }
      if (r.item.rehab3) { special.push(r); sums.special += r.quote; return; }
      if (r.item.injection) { injection.push(r); sums.injection += r.quote; return; }
      if (r.item.kind === '급여') { covered.push(r); sums.covered += r.quote; return; }
      non.push(r); sums.non += r.quote;
    });

    var result = {
      gen: gen, coveredTotal: sums.covered, nonTotal: sums.non,
      specialTotal: sums.special, injectionTotal: sums.injection,
      exemptTotal: sums.exempt, pendingTotal: sums.pending,
      payoutLow: 0, payoutHigh: 0, notes: [], caps: [],
      buckets: { covered: covered, non: non, special: special, injection: injection, exempt: exempt, pending: pending }
    };
    var all = covered.concat(non, special, injection);

    if (model.merge) {
      var merged = payoutRows(all, model.covered, 0);
      result.payoutLow = merged.lo;
      result.payoutHigh = merged.hi;
    } else {
      var c = payoutRows(covered, model.covered, 0);
      var n = payoutRows(non, model.non, model.visitCap);
      var sp = applyCaps(payoutRows(special, model.non, 0), model.specialCap, model.specialSessions);
      var inj = applyCaps(payoutRows(injection, model.non, 0), model.injectionCap, model.injectionSessions);
      result.payoutLow = c.lo + n.lo + sp.lo + inj.lo;
      result.payoutHigh = c.hi + n.hi + sp.hi + inj.hi;
      if (sp.sessionCapped || sp.capped) {
        result.caps.push({
          label: '도수·체외충격파·증식',
          detail: '연 ' + model.specialSessions + '회' + (model.specialCap ? '·' + fmt(model.specialCap) + '원' : '') + ' 한도를 넘어 예상 보상을 줄였어요'
        });
      }
      if (inj.sessionCapped || inj.capped) {
        result.caps.push({
          label: '비급여 주사',
          detail: '연 ' + model.injectionSessions + '회' + (model.injectionCap ? '·' + fmt(model.injectionCap) + '원' : '') + ' 한도를 넘어 예상 보상을 줄였어요'
        });
      }
    }

    result.payoutLow = roundWon(result.payoutLow);
    result.payoutHigh = roundWon(result.payoutHigh);

    result.notes.push(gen.summary);
    if (gen.id === '4') {
      result.notes.push('급여 20%·비급여 30% 자기부담과 통원 1회당 20만원 한도, 비급여 3만원 공제를 적용했어요');
      result.notes.push('비급여 특약에 가입하지 않았다면 비급여 보상은 0원이에요');
    } else if (gen.id === '3') {
      result.notes.push('급여 10~20%·비급여 20~30% 자기부담과 비급여 3만원 공제를 적용했어요');
    } else if (gen.id === '2') {
      result.notes.push('자기부담 10~20%와 통원 공제 1만원을 적용했어요');
    } else {
      result.notes.push('자기부담 0~20% 범위를 적용했어요 — 손해보험사 가입자는 0%, 생명보험사 가입자는 20%가 많아요');
    }
    if (sums.exempt > 0) result.notes.push('미용·보장 제외 항목 ' + fmt(sums.exempt) + '원은 보상 대상에서 뺐어요');
    if (sums.pending > 0) result.notes.push('시세 미확인 항목 ' + fmt(sums.pending) + '원은 보장 여부를 판단하지 못했어요');
    result.notes.push('실제 지급액은 가입 약관·특약·청구 이력에 따라 달라지는 참고 추정이에요');

    return result;
  }

  /* ── 체크리스트 ─────────────────────────── */
  function buildChecklist(rows, genId, specialty, insurance, totals) {
    var list = [];
    var cosmetic = rows.filter(function (r) { return r.item && r.item.cosmetic; });
    var rehabRows = rows.filter(function (r) { return r.item && r.item.rehab3; });
    var rehabSessions = rehabRows.reduce(function (a, r) { return a + r.qty; }, 0);
    var injectionRows = rows.filter(function (r) { return r.item && r.item.injection; });
    var coveredRows = rows.filter(function (r) { return r.item && r.item.kind === '급여'; });

    list.push({ level: '필수', title: '진료비 세부내역서를 받으세요', detail: '비급여 항목과 단가가 항목별로 찍힌 세부내역서가 있어야 과다 항목을 확인하고 실손 청구도 할 수 있어요' });
    list.push({ level: '필수', title: '비급여 사전 설명을 요구하세요', detail: '치료 전에 비급여 항목·금액·대체 치료를 설명받을 권리가 있어요 — 설명 없이 시행된 비급여는 분쟁에서 다툴 수 있어요' });

    if (totals.counts['과잉'] > 0) {
      list.push({ level: '주의', title: '타 병원 2곳 비교 견적', detail: '시세 상한을 넘는 항목이 ' + totals.counts['과잉'] + '건이에요 — 건강보험심사평가원 건강e음에서 같은 항목의 공개 가격을 확인하고 2곳 이상 비교해 보세요' });
    }
    if (cosmetic.length) {
      list.push({ level: '주의', title: '미용 목적은 실손 보장 제외', detail: '미용·시력교정 목적 시술 ' + fmt(insurance.exemptTotal) + '원은 실손보험에서 보상하지 않아요 — 치료 목적과 미용 목적이 섞였는지 확인하세요' });
    }
    if (coveredRows.length) {
      list.push({ level: '권장', title: '급여 항목 본인부담 확인', detail: '급여 항목은 본인부담 20% 안팎인데 비급여로 전액 청구되면 과다 청구예요 — 영수증의 급여·비급여 구분을 확인하세요' });
    }
    if (rehabSessions >= 10) {
      list.push({ level: '필수', title: '도수치료 10회 단위 효과 입증', detail: '4세대는 최초 10회 이후 매 10회마다 증상 개선을 보여주는 의사 소견서·검사기록이 필요해요' });
    }
    if (rehabSessions > 50) {
      list.push({ level: '주의', title: '도수·체외충격파 연 50회 한도', detail: '3·4세대는 현재 ' + rehabSessions + '회로 연 50회를 넘어요 — 초과분은 실손 보상이 되지 않을 수 있어요' });
    }
    if (injectionRows.length) {
      list.push({ level: '권장', title: '비급여 주사 특약 확인', detail: '4세대는 비급여 주사료 연 250만원·50회 특약에 가입해야 보상돼요 — 약침·영양주사도 주사 특약으로 봐요' });
    }
    if (String(genId) === '4') {
      list.push({ level: '필수', title: '비급여 특약 가입 여부 확인', detail: '4세대는 비급여가 주계약에서 빠져 있어 특약이 없으면 비급여는 한 푼도 보상되지 않아요' });
      list.push({ level: '권장', title: '통원 1회당 20만원 한도', detail: '고액 단일 치료는 통원 1회 한도에 걸려 예상보다 보상이 적을 수 있어요' });
    } else if (String(genId) === '3') {
      list.push({ level: '권장', title: '3세대 비급여 특약 확인', detail: '3세대는 비급여 자기부담 20~30%이고 도수치료는 연 50회 한도가 있어요' });
    } else {
      list.push({ level: '권장', title: '통합형 실손의 비급여 보장 확인', detail: '1·2세대는 급여·비급여를 함께 보장하지만 가입 시기·보험사별 자기부담과 한도가 달라요' });
    }
    if (specialty === 'dental') {
      list.push({ level: '권장', title: '치과는 치아보험과 실손을 나눠 확인', detail: '임플란트·크라운은 질병·상해 치료 목적이면 실손 청구가 가능하지만 교정·미백은 면책이 많고, 치아보험은 별도 상품이에요' });
      list.push({ level: '권장', title: '65세 이상 임플란트 급여', detail: '만 65세 이상은 평생 2개까지 건강보험이 적용돼 본인부담이 30%로 줄어요' });
    }
    if (specialty === 'eye') {
      list.push({ level: '주의', title: '라식·라섹은 시력교정 목적 면책', detail: '라식·라섹·스마일·노안교정은 미용 목적으로 보아 실손 보장이 되지 않아요' });
      list.push({ level: '권장', title: '백내장은 급여와 렌즈 차액을 구분', detail: '백내장 수술은 질병 치료 목적이면 급여가 적용되고 다초점 렌즈 차액만 비급여예요' });
    }
    if (specialty === 'kmed') {
      list.push({ level: '권장', title: '추나요법 급여 여부 확인', detail: '디스크·척추협착 등 급여 대상이면 추나 본인부담이 크게 줄어요 — 비급여 추나와 구분해 청구하세요' });
      list.push({ level: '권장', title: '한약은 실손 보장이 어려워요', detail: '한약·탕약은 일반적으로 실손보험 보장 대상이 아니에요' });
    }
    if (specialty === 'derm') {
      list.push({ level: '주의', title: '피부과 미용 시술은 전액 본인부담', detail: '보톡스·필러·레이저·리프팅은 미용 목적이면 실손 보상이 0원이에요 — 여드름·흉터 치료 목적과 구분하세요' });
    }
    if (insurance.exemptTotal + insurance.pendingTotal + insurance.coveredTotal + insurance.nonTotal + insurance.specialTotal + insurance.injectionTotal >= 1000000) {
      list.push({ level: '권장', title: '고액 치료는 서류를 미리 준비', detail: '진단서·소견서·진료비 세부내역서·영수증을 함께 준비하면 청구 지연을 줄일 수 있어요' });
    }
    list.push({ level: '권장', title: '실손 청구 기한은 3년', detail: '진료비를 낸 날부터 3년이 지나면 청구할 수 없어요 — 치료가 끝나면 바로 청구하세요' });
    return list;
  }

  /* ── 리포트·문구 ─────────────────────────── */
  function levelMark(level) {
    return level === '과잉' ? '과잉' : level === '주의' ? '주의' : level === '적정' ? '적정' : '미확인';
  }

  function buildReport(ctx) {
    var r = ctx.result, t = r.totals, ins = r.insurance;
    var spec = r.specialty;
    var lines = [];
    lines.push('[MediBill Guard 진단 리포트]');
    if (ctx.dateLabel) lines.push('진단일: ' + ctx.dateLabel);
    if (ctx.hospital) lines.push('병원: ' + ctx.hospital);
    lines.push('진료과목: ' + spec.label + (spec.short ? ' (' + spec.short + ')' : ''));
    lines.push('실손 세대: ' + ins.gen.label + ' · ' + ins.gen.structure);
    lines.push('');
    lines.push('■ 총괄');
    lines.push('견적 합계: ' + fmt(t.quoted) + '원');
    lines.push('참고 적정액: ' + fmt(t.fair) + '원 (시세 상한 기준)');
    lines.push('과다 청구 추정: ' + fmt(t.savings) + '원' + (t.quoted > 0 ? ' · 견적의 ' + pct(t.savings / t.quoted) : ''));
    lines.push('판정: 과잉 ' + t.counts['과잉'] + '건 · 주의 ' + t.counts['주의'] + '건 · 적정 ' + t.counts['적정'] + '건' + (t.counts['미확인'] ? ' · 미확인 ' + t.counts['미확인'] + '건' : ''));
    lines.push('');
    lines.push('■ 항목별 판정');
    r.rows.forEach(function (row, i) {
      var head = (i + 1) + '. ' + (row.name || '이름 없는 항목') + ' ' + row.qty + row.unitLabel + ' × ' + fmt(row.unit) + '원 = ' + fmt(row.quote) + '원 — ' + levelMark(row.level);
      lines.push(head);
      if (row.ref) lines.push('   참고 ' + fmt(row.ref.min) + '~' + fmt(row.ref.max) + '원/' + row.ref.unit + (row.savings > 0 ? ' · 과다 추정 ' + fmt(row.savings) + '원' : ''));
      row.issues.forEach(function (it) { lines.push('   - ' + it.detail); });
      var flags = row.flags.map(function (f) { return f.type; });
      if (flags.length) lines.push('   · ' + flags.join(' · '));
    });
    lines.push('');
    lines.push('■ 실손보험 예상 보상 (' + ins.gen.label + ')');
    lines.push('보장 대상 추정: ' + fmt(ins.coveredTotal + ins.nonTotal + ins.specialTotal + ins.injectionTotal) + '원');
    lines.push('미용·보장 제외: ' + fmt(ins.exemptTotal) + '원');
    lines.push('예상 보험금: ' + fmt(ins.payoutLow) + '~' + fmt(ins.payoutHigh) + '원');
    lines.push('예상 본인부담: ' + fmt(t.quoted - ins.payoutHigh) + '~' + fmt(t.quoted - ins.payoutLow) + '원');
    ins.caps.forEach(function (c) { lines.push('- ' + c.label + ': ' + c.detail); });
    ins.notes.forEach(function (n) { lines.push('- ' + n); });
    lines.push('');
    lines.push('■ 체크리스트');
    r.checklist.forEach(function (c) { lines.push('[' + c.level + '] ' + c.title + ' — ' + c.detail); });
    lines.push('');
    lines.push('■ 기준과 한계');
    lines.push('참고 시세는 2025년 건강보험심사평가원 비급여 진료비용 공개자료와 일반 개원가 공개 정보를 바탕으로 만든 범위예요');
    lines.push('병원·지역·재료·치료 난이도에 따라 실제 가격은 달라지므로 진단 결과는 협상과 비교를 위한 참고 자료로만 써 주세요');
    lines.push('실손보험 계산은 세대별 평균 자기부담률과 공개된 한도를 적용한 단순 추정이며 실제 지급액과 다를 수 있어요');
    return lines.join('\n');
  }

  function buildScript(ctx) {
    var r = ctx.result;
    var over = r.rows.filter(function (x) { return x.level === '과잉' || x.level === '주의'; });
    var lines = [];
    lines.push('안녕하세요, 진료 전에 견적 항목을 확인하고 싶어 문의드립니다');
    lines.push('');
    if (over.length) {
      lines.push('아래 항목의 비급여 금액과 포함 범위를 알려 주실 수 있을까요');
      over.slice(0, 6).forEach(function (x) {
        var q = x.unit ? '1' + x.unitLabel + ' ' + fmt(x.unit) + '원' : '';
        lines.push('- ' + x.name + (x.qty > 1 ? ' ' + x.qty + x.unitLabel : '') + (q ? ': ' + q : '') + ' — ' + x.issues[0].type + '으로 확인됐어요');
      });
      lines.push('');
    }
    lines.push('같은 항목의 다른 병원 견적과 비교해 보고 결정하고 싶습니다');
    lines.push('진료비 세부내역서와 비급여 항목별 단가표도 함께 받을 수 있을까요');
    lines.push('감사합니다');
    return lines.join('\n');
  }

  /* ── 진단 ───────────────────────────────── */
  function diagnose(input) {
    var specId = input && input.specialty ? input.specialty : 'dental';
    var spec = SPECIALTIES.filter(function (s) { return s.id === specId; })[0] || SPECIALTIES[0];
    var genId = input && input.generation ? String(input.generation) : '4';
    var raw = (input && input.items) || [];
    var rows = raw.filter(function (r) {
      return String(r.name == null ? '' : r.name).trim() || parseMoney(r.unit) > 0;
    }).map(function (r) { return judgeRow(r, spec.id); });

    rows.forEach(function (r) {
      r.unitLabel = r.item ? r.item.unit : '건';
    });

    var totals = {
      quoted: 0, fair: 0, savings: 0, savingsPct: 0, counts: { '과잉': 0, '주의': 0, '적정': 0, '미확인': 0 },
      cosmeticTotal: 0, matchedCount: 0
    };
    rows.forEach(function (r) {
      totals.quoted += r.quote;
      totals.savings += r.savings;
      totals.counts[r.level] = (totals.counts[r.level] || 0) + 1;
      if (r.item && r.item.cosmetic) totals.cosmeticTotal += r.quote;
      if (r.matched) totals.matchedCount++;
    });
    totals.fair = totals.quoted - totals.savings;
    totals.savingsPct = totals.quoted > 0 ? Math.round(totals.savings / totals.quoted * 1000) / 10 : 0;
    totals.myQuoteSafe = totals.quoted || 1;

    var insurance = insuranceFor(rows, genId);
    var checklist = buildChecklist(rows, genId, spec.id, insurance, totals);

    var result = {
      specialty: spec, generation: genId,
      rows: rows, totals: totals, insurance: insurance, checklist: checklist,
      script: '', report: ''
    };
    var ctx = { result: result, dateLabel: input && input.dateLabel ? input.dateLabel : '', hospital: input && input.hospital ? String(input.hospital).trim() : '' };
    result.report = buildReport(ctx);
    result.script = buildScript(ctx);
    return result;
  }

  return {
    VERSION: VERSION,
    SPECIALTIES: SPECIALTIES,
    GENERATIONS: GENERATIONS,
    CATALOG: CATALOG,
    PRESETS: PRESETS,
    GEN_MODEL: GEN_MODEL,
    parseMoney: parseMoney,
    fmt: fmt,
    pct: pct,
    matchItem: matchItem,
    getItem: getItem,
    catalogFor: catalogFor,
    judgeRow: judgeRow,
    insuranceFor: insuranceFor,
    diagnose: diagnose,
    buildReport: buildReport,
    buildScript: buildScript
  };
});
