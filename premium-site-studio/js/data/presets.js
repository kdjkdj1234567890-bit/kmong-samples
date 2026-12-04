/* ATELIER — 다섯 개 프리셋
   각 프리셋은 "레이아웃 + 팔레트 + 활자 + 카피"가 통째로 다릅니다.
   같은 틀에 색만 바꾼 것이 아니라, 섹션 조합과 리듬 자체가 다르게 짜여 있습니다. */

const img = (name) => `assets/img/${name}.jpg`;

export const PRESETS = [
  /* ─────────────────────────── 01. B2B SaaS ─────────────────────────── */
  {
    id: 'strata',
    name: 'STRATA',
    category: 'B2B SaaS · 데이터',
    tagline: '데이터 파이프라인 장애 감지',
    blurb: '검정 바탕에 꽉 조인 산세리프. 숫자와 로그가 주인공인 제품 사이트.',
    accentDefault: 'ink',
    typeDefault: 'grotesk',
    theme: { skin: 'strata', palette: 'ink', type: 'grotesk', density: 'normal', image: 'mono' },
    brand: {
      name: 'STRATA',
      mark: 'S',
      tagline: 'Data orchestration, watched.',
      domain: 'strata.dev',
      phone: '+82 2 000 0000',
      email: 'hello@strata.dev',
      address: '서울 성동구 성수이로 00, 5층',
      hours: '평일 10:00–19:00 (KST)',
      legal: { name: '스트라타 주식회사', ceo: '김서준', regno: '000-00-00000', address: '서울 성동구 성수이로 00' }
    },
    nav: [
      { label: '제품', href: '#services' },
      { label: '작동 방식', href: '#process' },
      { label: '가격', href: '#pricing' },
      { label: '문서', href: '#faq' }
    ],
    navCta: '데모 신청',
    meta: {
      title: 'STRATA — 데이터 파이프라인 장애 감지',
      description: '배치 실패를 3.2초 안에, 원인이 적힌 알림으로. Airflow·Dagster 위에 얹는 장애 감지 레이어.'
    },
    heroAlt: ['새벽 3시, 배치가 죽었습니다.\n알림은 3시 4분에 옵니다.', '장애를 찾는 대신,\n원인을 받아보십시오.'],
    sections: [
      {
        id: 'hero', type: 'hero', nav: false,
        eyebrow: 'STRATA / DATA ORCHESTRATION',
        title: '새벽 3시,\n배치는 조용히 죽었다',
        body: '파이프라인은 조용히 실패합니다. 대시보드는 다음 날 아침에야 빕니다. STRATA는 3.2초 안에, 원인이 적힌 알림을 보냅니다.',
        cta1: '14일 무료로 돌려보기',
        cta2: '문서 보기',
        note: '도입 3주 만에 장애 대응 시간 62% 감소 — 커머스 B사',
        image: img('off1'),
        imageAlt: '유리벽이 이어진 사무 공간 복도'
      },
      {
        id: 'stats', type: 'stats', nav: false,
        items: [
          { value: '1,240', label: '운영 중인 파이프라인' },
          { value: '3.2초', label: '장애 감지 평균' },
          { value: '0.4%', label: '월간 실패율' },
          { value: '62%', label: '대응 시간 감소' }
        ]
      },
      {
        id: 'statement', type: 'statement', nav: false,
        label: 'WHY',
        title: '대시보드는 이미 충분히 많습니다.',
        body: '우리에게 없던 건 그래프가 아니라, 마지막으로 바뀐 세 줄이었습니다. STRATA는 실패 지점을 그 전 커밋과 나란히 놓습니다.'
      },
      {
        id: 'services', type: 'index', nav: true,
        label: 'PRODUCT',
        title: '세 가지 일만 합니다.',
        body: '기능을 늘리는 대신, 장애가 났을 때 필요한 것만 남겼습니다.',
        items: [
          { no: '01', title: '스키마 변경 감지', body: '컬럼 하나가 사라지면 배포 전에 멈춥니다. 다운스트림 리포트가 깨지기 전에요.', meta: 'BigQuery · Snowflake · Postgres' },
          { no: '02', title: '실패 원인 추적', body: '스택 트레이스 300줄 대신, 실패한 쿼리와 그 직전 커밋 두 개를 보여줍니다.', meta: 'Git 연동' },
          { no: '03', title: '비용 상한', body: '쿼리 하나가 하루 예산을 태우면 그 자리에서 멈춥니다. 월말 청구서로 알려주지 않습니다.', meta: '예산 · 알림' }
        ]
      },
      {
        id: 'process', type: 'process', nav: true,
        label: 'HOW IT WORKS',
        title: '연결하고, 감지하고, 되돌립니다.',
        items: [
          { no: '01', title: '연결', body: '워크스페이스와 리포지토리를 붙입니다. 20분이면 첫 파이프라인이 보입니다.' },
          { no: '02', title: '감지', body: '스키마·지연·비용·실패를 같은 타임라인에 쌓습니다.' },
          { no: '03', title: '복구', body: '실패한 태스크만 다시 돌립니다. 전체 배치를 다시 태우지 않습니다.' }
        ]
      },
      {
        id: 'quote', type: 'quote', nav: false,
        quote: '새벽에 울리던 전화가 없어졌습니다. 그게 전부입니다.',
        author: '김서준',
        role: '데이터 플랫폼 리드 · 커머스 B사'
      },
      {
        id: 'pricing', type: 'pricing', nav: true,
        label: 'PRICING',
        title: '파이프라인 수로 셉니다.',
        body: '좌석 수로 세지 않습니다. 데이터 팀은 늘 작으니까요.',
        plans: [
          { name: 'Starter', price: '₩0', note: '파이프라인 3개', features: ['스키마 감지', '슬랙 알림', '7일 로그'], cta: '시작하기' },
          { name: 'Team', price: '₩390,000', note: '월 · 파이프라인 50개', featured: true, features: ['비용 상한', 'Git 연동', '30일 로그', '전담 온보딩'], cta: '14일 체험' },
          { name: 'Enterprise', price: '문의', note: '계약 단위', features: ['무제한 파이프라인', '전담 엔지니어', 'SOC2 리포트'], cta: '상담 요청' }
        ]
      },
      {
        id: 'faq', type: 'faq', nav: true,
        label: 'FAQ',
        title: '자주 묻는 것',
        items: [
          { q: '기존 오케스트레이터와 같이 쓸 수 있나요?', a: 'Airflow·Dagster 위에 얹습니다. 교체가 아니라 감시입니다. 코드는 그대로 두십시오.' },
          { q: '데이터가 밖으로 나가나요?', a: '메타데이터만 저장합니다. 쿼리 결과와 테이블 내용은 읽지 않습니다.' },
          { q: '도입까지 얼마나 걸리나요?', a: '워크스페이스 연결 20분, 첫 알림까지 하루입니다. 보안 검토가 있으면 2주를 잡습니다.' }
        ]
      },
      {
        id: 'cta', type: 'cta', nav: false,
        label: 'START',
        title: '다음 배치는 실패해도 됩니다.',
        body: '실패를 알아채는 건 우리가 하니까.',
        cta1: '무료로 시작',
        cta2: '데모 요청'
      }
    ]
  },

  /* ───────────────────────── 02. 병원 · 클리닉 ───────────────────────── */
  {
    id: 'hanul',
    name: '한결 재활의학과',
    category: '병원 · 클리닉',
    tagline: '수술 후 재활 · 보행 분석',
    blurb: '아이보리 바탕에 낮은 명조. 환자가 읽어도 긴장이 풀리는 톤.',
    accentDefault: 'paper',
    typeDefault: 'serif',
    theme: { skin: 'hanul', palette: 'paper', type: 'serif', density: 'airy', image: 'warm' },
    brand: {
      name: '한결 재활의학과',
      mark: '한',
      tagline: '걸음을 다시 설계합니다',
      domain: 'hanul-clinic.kr',
      phone: '062-000-0000',
      email: 'help@hanul-clinic.kr',
      address: '광주 광산구 수완로 00, 3층',
      hours: '평일 09:00–18:30 · 토 09:00–13:00 · 일·공휴일 휴진',
      legal: { name: '한결 재활의학과의원', ceo: '정민아', regno: '000-00-00000', address: '광주 광산구 수완로 00' }
    },
    nav: [
      { label: '진료 분야', href: '#services' },
      { label: '진료 순서', href: '#process' },
      { label: '의료진', href: '#statement' },
      { label: '오시는 길', href: '#cta' }
    ],
    navCta: '초진 예약',
    meta: {
      title: '한결 재활의학과 — 광주 수완 재활·도수치료',
      description: '하루 18명, 1인 40분. 수술 후 재활과 3D 보행 분석을 하는 광주 수완 재활의학과.'
    },
    heroAlt: ['수술은 끝났는데,\n계단이 아직 무섭습니다.', '통증이 사라진 뒤에\n걸음을 다시 배웁니다.'],
    sections: [
      {
        id: 'hero', type: 'hero', nav: false,
        eyebrow: '한결 재활의학과 · 광주 수완',
        title: '다시 걷는 일은\n근육보다 순서의 문제입니다',
        body: '통증이 사라진 뒤에도 걸음은 남습니다. 한결은 그 걸음을 처음부터 다시 설계합니다.',
        cta1: '초진 예약',
        cta2: '진료 시간 보기',
        note: '하루 18명 · 1인 40분',
        image: img('off2'),
        imageAlt: '햇빛이 드는 대기 공간'
      },
      {
        id: 'statement', type: 'statement', nav: true,
        label: '진료 원칙',
        title: '한 번에 한 사람,\n하루 열여덟 명.',
        body: '예약을 더 받으면 대기 시간이 줄어드는 게 아니라, 한 사람의 걸음을 보는 시간이 줄어듭니다. 저희는 앞의 것을 포기했습니다.'
      },
      {
        id: 'services', type: 'index', nav: true,
        label: '진료 분야',
        title: '아픈 곳을 치료하기 전에, 왜 아픈지를 봅니다.',
        body: '같은 무릎 통증이라도 원인은 허리, 발목, 걸음 습관으로 갈립니다.',
        items: [
          { no: '01', title: '수술 후 재활', body: '인대·관절 수술 뒤 6주. 보행 패턴이 굳기 전에 잡습니다.', meta: '무릎 · 어깨 · 발목' },
          { no: '02', title: '스포츠 재활', body: '복귀 날짜를 먼저 정하고, 거꾸로 훈련을 짭니다.', meta: '러너 · 골퍼 · 등산' },
          { no: '03', title: '척추 · 관절', body: '허리 통증의 원인이 허리가 아닌 경우가 절반입니다.', meta: '도수 · 주사' },
          { no: '04', title: '3D 보행 분석', body: '좌우 균형과 발목 각도를 숫자로 봅니다. 30분이면 결과가 나옵니다.', meta: '30분' }
        ]
      },
      {
        id: 'process', type: 'process', nav: true,
        label: '진료 순서',
        title: '한 번 오시면, 이렇게 진행됩니다.',
        items: [
          { no: '01', title: '정밀 검진', body: '문진 20분, 보행 분석 10분. 영상보다 걸음을 먼저 봅니다.' },
          { no: '02', title: '원인 정리', body: '치료 계획서를 종이로 드립니다. 무엇을 왜 하는지 적혀 있습니다.' },
          { no: '03', title: '6주 재활', body: '주 2회 방문, 나머지는 집에서. 영상으로 자세를 확인합니다.' }
        ]
      },
      {
        id: 'stats', type: 'stats', nav: false,
        items: [
          { value: '18명', label: '하루 진료 인원' },
          { value: '12년', label: '재활 전문의 경력' },
          { value: '92%', label: '6주 내 통증 50% 이상 감소' },
          { value: '40분', label: '1인 진료 시간' }
        ]
      },
      {
        id: 'quote', type: 'quote', nav: false,
        quote: '수술만 하고 끝났으면 계단은 평생 무서웠을 겁니다. 여기서 걸음부터 다시 배웠습니다.',
        author: '박정호 (58)',
        role: '무릎 인대 재건 6개월 차'
      },
      {
        id: 'faq', type: 'faq', nav: false,
        label: '환자분들이 자주 묻는 것',
        title: '오시기 전에',
        items: [
          { q: '예약 없이 방문해도 되나요?', a: '당일 접수는 오전 11시까지 받습니다. 다만 대기 없이 진료받으시려면 전화 예약을 권합니다.' },
          { q: '보험 적용이 되나요?', a: '도수·물리치료는 적용됩니다. 비급여 항목은 접수 전에 금액과 함께 안내드립니다.' },
          { q: '수술 후 언제 와야 하나요?', a: '퇴원 후 2주 안에 오시는 것을 권합니다. 그 전에 오셔도 진료는 가능합니다.' }
        ]
      },
      {
        id: 'cta', type: 'cta', nav: true, navLabel: '오시는 길',
        label: 'CONTACT',
        title: '걸음이 불편하다면, 진단부터.',
        body: '초진 40분. 영상 자료가 있으면 가져오십시오.',
        cta1: '062-000-0000',
        cta2: '오시는 길',
        note: '평일 09:00–18:30 · 토 09:00–13:00 · 일·공휴일 휴진'
      }
    ]
  },

  /* ──────────────────────── 03. 인테리어 · 건축 ──────────────────────── */
  {
    id: 'dodam',
    name: '도담 건축',
    category: '인테리어 · 건축',
    tagline: '단독주택 설계 · 감리',
    blurb: '사진이 전면에 나오는 포트폴리오형. 활자는 최대한 조용하게.',
    accentDefault: 'chalk',
    typeDefault: 'grotesk',
    theme: { skin: 'dodam', palette: 'chalk', type: 'grotesk', density: 'airy', image: 'color' },
    brand: {
      name: '도담 건축',
      mark: '도',
      tagline: '건축사사무소 · SINCE 2011',
      domain: 'dodam.archi',
      phone: '061-000-0000',
      email: 'studio@dodam.archi',
      address: '전남 장성군 진원면 ○○로 00',
      hours: '평일 10:00–18:00',
      legal: { name: '도담 건축사사무소', ceo: '오세훈', regno: '000-00-00000', address: '전남 장성군 진원면 ○○로 00' }
    },
    nav: [
      { label: '사례', href: '#work' },
      { label: '업무', href: '#services' },
      { label: '진행', href: '#process' },
      { label: '문의', href: '#cta' }
    ],
    navCta: '상담 신청',
    meta: {
      title: '도담 건축 — 장성·광주 단독주택 설계',
      description: '준공 후 3년까지 점검하는 건축사사무소. 단독주택·리모델링·상업공간 설계와 감리.'
    },
    heroAlt: ['집은 사진 한 장으로\n남지 않습니다.', '좋은 집은\n3년 뒤에 드러납니다.'],
    sections: [
      {
        id: 'hero', type: 'hero', nav: false,
        title: '집은 사진보다\n오래 삽니다',
        eyebrow: '건축사사무소 도담 / SINCE 2011',
        body: '준공 사진은 하루면 찍습니다. 저희는 3년 뒤에도 같은 표정인 집을 짓습니다.',
        cta1: '준공 사례 보기',
        cta2: '상담 안내',
        note: '남향 마당집 / 장성 / 2024 / 124㎡',
        image: img('arch1'),
        imageAlt: '저녁 조명이 켜진 단독주택'
      },
      {
        id: 'statement', type: 'statement', nav: false,
        label: '設計 方式',
        title: '도면을 그리기 전에,\n아침에 어디로 들어오는지 묻습니다.',
        body: '빛이 드는 시간, 소리의 방향, 신발을 벗는 자리. 평면보다 먼저 정하는 것들이 있습니다.'
      },
      {
        id: 'work', type: 'gallery', nav: true,
        label: 'SELECTED WORK',
        title: '지어진 것들.',
        items: [
          { image: img('arch2'), caption: '리서치 센터', meta: '2025 · 나주 · 1,840㎡' },
          { image: img('int2'), caption: '남향 마당집', meta: '2024 · 장성 · 124㎡' },
          { image: img('int1'), caption: '○○동 주택 리모델링', meta: '2023 · 광주 · 96㎡' },
          { image: img('int3'), caption: '작은 서재가 있는 집', meta: '2022 · 담양 · 112㎡' }
        ]
      },
      {
        id: 'services', type: 'index', nav: true,
        label: 'SCOPE',
        title: '네 가지 일을 합니다.',
        body: '설계만 하고 끝내지 않습니다. 시공이 도면을 벗어나는 순간까지 봅니다.',
        items: [
          { no: '01', title: '단독주택 설계', body: '땅의 경사와 이웃과의 거리부터 계산합니다.', meta: '설계 · 감리' },
          { no: '02', title: '리모델링', body: '구조를 살릴 곳과 버릴 곳을 먼저 가릅니다.', meta: '주거 · 상업' },
          { no: '03', title: '상업공간', body: '동선이 매출을 바꿉니다. 계산대 위치까지 같이 봅니다.', meta: '카페 · 매장' },
          { no: '04', title: '현장 감리', body: '도면과 시공이 어긋나는 지점을 주 1회 확인합니다.', meta: '공사 기간' }
        ]
      },
      {
        id: 'process', type: 'process', nav: true,
        label: 'PROCESS',
        title: '답사에서 준공까지.',
        items: [
          { no: '01', title: '현장 답사', body: '땅을 두 시간 걷습니다. 그다음에 이야기합니다.' },
          { no: '02', title: '계획 설계', body: '평면 세 안을 그리고, 한 안으로 좁힙니다.' },
          { no: '03', title: '실시 설계', body: '시공사가 바로 견적을 낼 수 있는 도면까지.' },
          { no: '04', title: '감리 · 준공', body: '준공 후 3년까지 하자를 무상 점검합니다.' }
        ]
      },
      {
        id: 'quote', type: 'quote', nav: false,
        quote: '도면을 세 번 고쳤습니다. 그 시간이 아깝지 않은 집이 나왔습니다.',
        author: '이○현',
        role: '장성 주택 의뢰인'
      },
      {
        id: 'stats', type: 'stats', nav: false,
        items: [
          { value: '37', label: '준공 프로젝트' },
          { value: '14년', label: '사무소 운영' },
          { value: '3년', label: '무상 하자 점검' },
          { value: '1명', label: '프로젝트당 담당 건축가' }
        ]
      },
      {
        id: 'cta', type: 'cta', nav: true, navLabel: '문의',
        label: 'CONTACT',
        title: '땅이 있다면, 도면보다 먼저 이야기합시다.',
        body: '답사 2시간, 첫 상담은 무료입니다.',
        cta1: '상담 신청',
        cta2: '사무소 위치'
      }
    ]
  },

  /* ───────────────────────── 04. 법률 · 세무 ───────────────────────── */
  {
    id: 'cheongram',
    name: '법무법인 청람',
    category: '법률 · 세무',
    tagline: '기업자문 · 분쟁 · 가사',
    blurb: '한지 빛 바탕에 붉은 잉크. 격식 있는 조판과 괘선.',
    accentDefault: 'oxblood',
    typeDefault: 'mixed',
    theme: { skin: 'cheongram', palette: 'oxblood', type: 'mixed', density: 'airy', image: 'color' },
    brand: {
      name: '법무법인 청람',
      mark: '청',
      tagline: 'SEOUL · GWANGJU',
      domain: 'cheongram.law',
      phone: '02-000-0000',
      email: 'office@cheongram.law',
      address: '서울 서초구 서초대로 00, 12층',
      hours: '평일 09:00–19:00 · 토 10:00–15:00',
      legal: { name: '법무법인 청람', ceo: '한지훈', regno: '000-00-00000', address: '서울 서초구 서초대로 00' }
    },
    nav: [
      { label: '업무 분야', href: '#services' },
      { label: '진행 방식', href: '#process' },
      { label: '구성원', href: '#quote' },
      { label: '상담', href: '#cta' }
    ],
    navCta: '상담 접수',
    meta: {
      title: '법무법인 청람 — 기업자문·분쟁·가사',
      description: '첫 상담에서 승패의 근거를 정리하는 법무법인. 기업자문, 민·형사 분쟁, 가사·상속.'
    },
    heroAlt: ['말은 잊히고,\n서면은 남습니다.', '좋은 결과는\n첫 상담에서 갈립니다.'],
    sections: [
      {
        id: 'hero', type: 'hero', nav: false,
        eyebrow: '법무법인 청람 / SEOUL · GWANGJU',
        title: '판결은 기록에서\n갈립니다',
        body: '말은 기억에서 사라지고, 서면은 남습니다. 청람은 첫 상담에서 승패의 근거를 정리합니다.',
        cta1: '상담 접수',
        cta2: '업무 분야 보기',
        note: '긴급 사건은 24시간 접수',
        image: img('law1'),
        imageAlt: '문서에 서명하는 손'
      },
      {
        id: 'statement', type: 'statement', nav: false,
        label: '일하는 방식',
        title: '의뢰인이 묻기 전에,\n우리가 먼저 물어야 할 것이 있습니다.',
        body: '무엇을 원하는지보다, 무엇을 감수할 수 있는지. 그 답이 전략을 바꿉니다.'
      },
      {
        id: 'services', type: 'index', nav: true,
        label: 'PRACTICE',
        title: '세 갈래로 일합니다.',
        body: '사건의 성격이 다르면 준비하는 서면도 다릅니다.',
        items: [
          { no: '01', title: '기업 자문', body: '계약서 한 줄이 3년 뒤 소송을 만듭니다. 체결 전에 봅니다.', meta: '계약 · 지분 · 노무' },
          { no: '02', title: '분쟁 · 소송', body: '초기 증거 보전이 결과의 절반입니다. 첫 주에 정리합니다.', meta: '민사 · 형사 · 행정' },
          { no: '03', title: '가사 · 상속', body: '재산보다 관계가 먼저입니다. 다툼의 범위를 줄이는 방식으로.', meta: '이혼 · 상속 · 후견' }
        ]
      },
      {
        id: 'stats', type: 'stats', nav: false,
        items: [
          { value: '2,140', label: '수행 사건' },
          { value: '17년', label: '구성원 평균 경력' },
          { value: '24시간', label: '긴급 접수' },
          { value: '3일', label: '사건 검토 회신' }
        ]
      },
      {
        id: 'process', type: 'process', nav: true,
        label: 'PROCESS',
        title: '상담에서 진행까지.',
        items: [
          { no: '01', title: '상담', body: '60분. 자료를 지참하시면 그 자리에서 쟁점을 정리합니다.' },
          { no: '02', title: '전략서', body: '3일 안에 진행 방향과 예상 기간·비용을 문서로 드립니다.' },
          { no: '03', title: '진행', body: '기일마다 서면 사본을 보내드립니다. 연락을 기다리게 하지 않습니다.' }
        ]
      },
      {
        id: 'quote', type: 'quote', nav: true,
        quote: '변호사가 먼저 전화를 주는 경우는 드뭅니다. 여기서는 그랬습니다.',
        author: '기업 자문 의뢰인',
        role: '제조업 · 12년'
      },
      {
        id: 'faq', type: 'faq', nav: false,
        label: '상담 안내',
        title: '비용과 기간',
        items: [
          { q: '상담 비용은 어떻게 되나요?', a: '초회 상담 30분은 무료입니다. 이후 30분당 10만 원이며, 사건을 수임하면 선임료에 포함됩니다.' },
          { q: '사건을 맡기면 얼마나 걸리나요?', a: '민사 1심 기준 6~12개월입니다. 초기 검토에서 사건별로 더 정확히 말씀드립니다.' },
          { q: '비밀은 지켜지나요?', a: '상담 단계부터 비밀유지 의무가 적용됩니다. 제출하신 자료는 사건 종결 후 폐기합니다.' }
        ]
      },
      {
        id: 'cta', type: 'cta', nav: true, navLabel: '상담',
        label: 'CONTACT',
        title: '사건이 급하면, 오늘 접수하십시오.',
        body: '24시간 접수 · 평일 야간 상담 가능',
        cta1: '02-000-0000',
        cta2: '이메일 접수',
        note: '평일 09:00–19:00 · 토 10:00–15:00'
      }
    ]
  },

  /* ──────────────────────── 05. 프리미엄 브랜드 ──────────────────────── */
  {
    id: 'muk',
    name: 'MUK',
    category: '프리미엄 브랜드',
    tagline: '산청 도자 스튜디오',
    blurb: '따뜻한 검정에 놋쇠색. 제품 사진과 여백만 남긴 브랜드 사이트.',
    accentDefault: 'night',
    typeDefault: 'mixed',
    theme: { skin: 'muk', palette: 'night', type: 'mixed', density: 'airy', image: 'warm' },
    brand: {
      name: 'MUK',
      mark: 'MUK',
      tagline: 'CERAMIC STUDIO · 산청',
      domain: 'muk-studio.kr',
      phone: '055-000-0000',
      email: 'studio@muk-studio.kr',
      address: '경남 산청군 ○○면 ○○길 00',
      hours: '예약제 · 주말 11:00 / 14:00',
      legal: { name: '묵 도자공방', ceo: '서지원', regno: '000-00-00000', address: '경남 산청군 ○○면 ○○길 00' }
    },
    nav: [
      { label: '컬렉션', href: '#work' },
      { label: '제품', href: '#services' },
      { label: '공방', href: '#statement' },
      { label: '방문', href: '#cta' }
    ],
    navCta: '방문 예약',
    meta: {
      title: 'MUK — 산청 도자 스튜디오',
      description: '산청의 흙과 장작 가마. 손으로 만든 그릇과 다기. 공방 방문은 예약제.'
    },
    heroAlt: ['같은 그릇은\n두 번 나오지 않습니다.', '흙이 마르는 시간만큼\n기다립니다.'],
    sections: [
      {
        id: 'hero', type: 'hero', nav: false,
        eyebrow: 'MUK / CERAMIC STUDIO · SINCE 2016',
        title: '손끝에서\n두 번 구워집니다',
        body: '산청의 흙을 물레에 올리고, 장작 가마에서 1,300도로 이틀을 굽습니다. 같은 그릇은 두 개 나오지 않습니다.',
        cta1: '제품 보기',
        cta2: '공방 방문 예약',
        note: '2026 겨울 컬렉션 · 남은 수량 42점',
        image: img('ceramics1'),
        imageAlt: '나무 선반 위에 겹쳐 놓은 푸른 그릇'
      },
      {
        id: 'statement', type: 'statement', nav: true,
        label: 'THE MAKER',
        title: '빠르게 만들면,\n오래 못 씁니다.',
        body: '하루에 스무 점을 만듭니다. 더 만들면 손이 먼저 지칩니다. 그날의 그릇은 그날의 손에서만 나옵니다.',
        image: img('potter'),
        imageAlt: '물레 위에서 그릇을 빚는 손'
      },
      {
        id: 'work', type: 'gallery', nav: true,
        label: 'COLLECTION 2026',
        title: '이번 겨울.',
        items: [
          { image: img('ceram1'), caption: '겹쳐 놓는 그릇 · 4점 세트', meta: '₩180,000' },
          { image: img('ceramics1'), caption: '물빛 접시 · 2점', meta: '₩96,000' },
          { image: img('potter'), caption: '제작 과정 · 산청 공방', meta: '2026. 11.' }
        ]
      },
      {
        id: 'services', type: 'index', nav: true,
        label: 'PRODUCTS',
        title: '쓰는 그릇을 만듭니다.',
        body: '전시용이 아니라, 매일 씻고 매일 쓰는 것.',
        items: [
          { no: '01', title: '식탁', body: '매일 쓰는 그릇. 식기세척기 사용이 가능합니다.', meta: '12–18만 원' },
          { no: '02', title: '다기', body: '손으로 잡았을 때 가장 편한 각도로 빚습니다.', meta: '9–24만 원' },
          { no: '03', title: '오브제', body: '선물용 한 점. 상자와 손글씨 카드를 함께 보냅니다.', meta: '15–35만 원' },
          { no: '04', title: '주문 제작', body: '6주. 이름 각인이 가능합니다.', meta: '별도 문의' }
        ]
      },
      {
        id: 'quote', type: 'quote', nav: false,
        quote: '그릇 하나에 이틀을 굽는다고 하니, 밥을 대충 먹을 수가 없습니다.',
        author: '김○진',
        role: '서울 · 구매자'
      },
      {
        id: 'cta', type: 'cta', nav: true, navLabel: '방문',
        label: 'VISIT',
        title: '공방은 예약제입니다.',
        body: '주말 11시·14시, 회당 여섯 명. 흙을 만지고 차를 마시는 두 시간.',
        cta1: '방문 예약',
        cta2: '온라인 스토어',
        note: '경남 산청군 ○○면 ○○길 00'
      }
    ]
  }
];

export const PRESET_BY_ID = Object.fromEntries(PRESETS.map((p) => [p.id, p]));

export function clonePreset(id) {
  const src = PRESET_BY_ID[id] || PRESETS[0];
  const copy = JSON.parse(JSON.stringify(src));
  copy.presetId = copy.id;
  // 프리셑의 메뉴 이름을 실제 섹션에 매깁니다.
  (copy.nav || []).forEach((n) => {
    const sec = copy.sections.find((s) => '#' + s.id === n.href);
    if (sec) { sec.nav = true; sec.navLabel = n.label; }
  });
  return copy;
}
