/* FireInspect Guard — 소방시설 자체점검 불량항목·과태료·보수견적 검증 엔진
   브라우저와 QuickJS 양쪽에서 동작하는 순수 로직 (서버 전송 없음)

   기준 (2026-12 기준 현행 법령)
   · 소방시설 설치 및 관리에 관한 법률 제22조(자체점검), 제23조(점검 결과의 조치)
   · 같은 법 시행령 제34조 — 중대위반사항 4종(소화펌프·제어반·전원 / 화재수신기 /
     소화배관 폐쇄·차단 / 방화문·자동방화셔터 훼손·철거)
   · 같은 법 시행규칙 제23조 — 점검 결과 보고서는 점검이 끝난 날부터 15일 이내
     (공휴일·토요일 불산입), 관리업자는 10일 이내 관계인에게 제출
     이행계획 완료기간은 보고일부터 수리·정비 10일 / 교체 20일, 완료 보고는 10일 이내
   · 같은 법 제61조 — 점검 결과 미보고·이행계획서 미첨부/거짓·이행계획 미완료 각 300만원 이하
     제58조 — 자체점검 미실시 1년 이하 징역 또는 1,000만원 이하 벌금
   · 표준단가 범위는 2026년 소방공사 표준품셈·공개 일위대가와 시장 견적 사례를 참고한
     '검증 참고치'다. 법정 고정가격표는 없고 현장 조건·자재·접근성에 따라 달라진다 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FIRE = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';

  /* ── 점검 구분 ── */
  var CHECK_TYPES = {
    operation: {
      id: 'operation', label: '작동기능점검', short: '작동',
      desc: '소방시설을 인위적으로 조작해 정상 작동 여부를 보는 점검. 관계인도 실시할 수 있고 연 1회 이상',
      interval: '연 1회 이상'
    },
    precision: {
      id: 'precision', label: '종합정밀점검', short: '종합',
      desc: '작동점검에 더해 설비별 구성 부품의 구조·성능이 화재안전기준에 맞는지까지 보는 점검',
      interval: '연 1회 이상(특급 소방안전관리 대상은 반기 1회)'
    }
  };

  /* ── 점검 실시 주체 ── */
  var INSPECTORS = {
    manager: {
      id: 'manager', label: '소방시설관리업자(점검대행)',
      toOwnerDays: 10, ownerName: '관계인',
      note: '점검인력 배치확인서를 첨부하고, 점검이 끝난 날부터 10일 이내 관계인에게 결과를 제출'
    },
    safety: {
      id: 'safety', label: '소방안전관리자(소방시설관리사·소방기술사)',
      toOwnerDays: 0, ownerName: '',
      note: '선임된 소방안전관리자 본인이 점검. 종합정밀점검을 실시할 수 있는 자격'
    },
    owner: {
      id: 'owner', label: '관계인 직접 점검',
      toOwnerDays: 0, ownerName: '',
      note: '작동기능점검만 가능. 종합정밀점검은 관리업자나 자격을 갖춘 소방안전관리자만 실시'
    }
  };

  /* ── 건물 용도(종합정밀 대상 판정에 쓰는 구분) ── */
  var BUILDING_USES = {
    retail: { id: 'retail', label: '근린생활시설·상가', kind: '일반' },
    officetel: { id: 'officetel', label: '업무시설(오피스텔)', kind: '일반' },
    factory: { id: 'factory', label: '공장(제조소등 제외)', kind: '일반' },
    multiuse: { id: 'multiuse', label: '다중이용업소 영업장', kind: '다중이용' },
    public: { id: 'public', label: '공공기관', kind: '공공' },
    apartment: { id: 'apartment', label: '공동주택(아파트)', kind: '주거' }
  };

  /* ── 중대위반사항 (시행령 제34조) ── */
  var CRITICAL_RULES = {
    C1: {
      code: 'C1', article: '시행령 제34조 제1호',
      text: '소화펌프(가압송수장치 포함)·동력·감시 제어반·소방시설용 전원(비상전원 포함)의 고장으로 소방시설이 작동되지 않는 경우'
    },
    C2: {
      code: 'C2', article: '시행령 제34조 제2호',
      text: '화재수신기의 고장으로 화재경보음이 자동으로 울리지 않거나 수신기와 연동된 소방시설의 작동이 불가능한 경우'
    },
    C3: {
      code: 'C3', article: '시행령 제34조 제3호',
      text: '소화배관 등이 폐쇄·차단되어 소화수 또는 소화약제가 자동 방출되지 않는 경우'
    },
    C4: {
      code: 'C4', article: '시행령 제34조 제4호',
      text: '방화문 또는 자동방화셔터가 훼손되거나 철거되어 본래의 기능을 못하는 경우'
    }
  };

  /* ── 불량 유형 카탈로그 ──
     critical: 시행령 제34조 중대위반 해당 코드(없으면 경미 지적)
     escalate: 지금은 경미지만 방치하면 중대위반으로 격상될 수 있는 항목
     options: 부품·수리(part)와 전면 교체(replace)의 표준 시장 단가 범위(원, 1개 단위)
     lifeYears: 이 연수를 넘긴 설비는 전면 교체가 정당화되는 참고 기준 */
  var DEFECTS = {
    pump_fail: {
      key: 'pump_fail', label: '소화펌프(가압송수장치) 기동 불량·압력 미달', facility: '소화설비', critical: 'C1',
      unit: '대', lifeYears: 15,
      options: {
        part: { label: '펌프 수리·오버홀', min: 800000, max: 2500000, note: '임펠러·메커니컬씰·커플링 교체, 모터 재사용' },
        replace: { label: '펌프 신품 교체', min: 3000000, max: 7000000, note: '10~20HP 기준, 배관 접속·시운전 포함' }
      },
      note: '기동이 안 되거나 방수압이 나오지 않으면 즉시 조치 대상'
    },
    control_panel: {
      key: 'control_panel', label: '동력·감시 제어반 고장', facility: '소화설비', critical: 'C1',
      unit: '식', lifeYears: 20,
      options: {
        part: { label: '기판·계전기 수리', min: 300000, max: 900000, note: '계전기·표시등·단자 정비' },
        replace: { label: '제어반 교체', min: 1500000, max: 4000000, note: '회로 수·수용 용량에 따라' }
      }
    },
    emergency_power: {
      key: 'emergency_power', label: '소방시설용 비상전원(축전지·발전기) 고장', facility: '전원', critical: 'C1',
      unit: '식', lifeYears: 10,
      options: {
        part: { label: '축전지·충전기 교체', min: 200000, max: 600000, note: '밧데리 뱅크·충전부만 교체' },
        replace: { label: '비상전원반·발전기 교체', min: 2500000, max: 8000000, note: '용량·설치 위치에 따라' }
      }
    },
    receiver_fail: {
      key: 'receiver_fail', label: '화재수신기 고장(경보음·연동 불량)', facility: '경보설비', critical: 'C2',
      unit: '대', lifeYears: 15,
      options: {
        part: { label: '수신기 기판·모듈 수리', min: 250000, max: 800000, note: '회로 모듈·전원부 수리' },
        replace: { label: '수신기 교체', min: 900000, max: 2500000, note: 'P형 5~10회로 기준, 배선 재사용' }
      }
    },
    receiver_battery: {
      key: 'receiver_battery', label: '수신기 예비전원(축전지) 불량', facility: '경보설비', critical: null,
      unit: '대', lifeYears: 5,
      options: {
        part: { label: '축전지 단독 교체', min: 30000, max: 90000, note: '본체 양호 시 배터리만 교체' },
        replace: { label: '수신기 교체', min: 900000, max: 2500000, note: '본체에 문제가 있을 때만' }
      },
      note: '정전 시 경보가 울리지 않는 원인. 배터리만 바꾸면 되는 대표 항목'
    },
    detector_fault: {
      key: 'detector_fault', label: '감지기 불량(연기·열)', facility: '경보설비', critical: null,
      unit: '개', lifeYears: 10,
      options: {
        part: { label: '감지기 교체', min: 30000, max: 70000, note: '비화재보·작동 불량 감지기 개별 교체' },
        replace: { label: '감지기·배선 계통 교체', min: 120000, max: 250000, note: '노후 배선까지 교체할 때' }
      }
    },
    pipe_closed: {
      key: 'pipe_closed', label: '소화배관 폐쇄·차단(밸브 잠김)', facility: '소화설비', critical: 'C3',
      unit: '개소', lifeYears: 0,
      options: {
        part: { label: '밸브 개방·복구', min: 50000, max: 200000, note: '개폐밸브·체크밸브 복구, 누수 없음' },
        replace: { label: '배관 부분 교체', min: 500000, max: 2000000, note: '동파·부식으로 막힌 구간 교체' }
      },
      note: '잠긴 밸브를 열고 확인하는 것만으로 해결되는 경우가 많다'
    },
    sprinkler_head: {
      key: 'sprinkler_head', label: '스프링클러 헤드 도장·파손·살수장애', facility: '소화설비', critical: null,
      unit: '개', lifeYears: 20,
      options: {
        part: { label: '헤드 교체', min: 35000, max: 75000, note: '표준품셈 일위대가 3.5~3.8만원 + 잡비' },
        replace: { label: '헤드·배관 이설', min: 150000, max: 400000, note: '살수반경 확보를 위한 이설 포함' }
      }
    },
    sprinkler_valve: {
      key: 'sprinkler_valve', label: '유수검지장치·개폐밸브 작동·표시 불량', facility: '소화설비', critical: null,
      unit: '개소', lifeYears: 15,
      options: {
        part: { label: '밸브·스위치 정비', min: 60000, max: 200000, note: '표시밸브·압력스위치 정비' },
        replace: { label: '유수검지장치 교체', min: 800000, max: 2500000, note: '알람밸브 세트 교체' }
      }
    },
    hydrant_hose: {
      key: 'hydrant_hose', label: '옥내소화전 호스 노후·파열', facility: '소화설비', critical: null,
      unit: '개', lifeYears: 10,
      options: {
        part: { label: '호스만 교체', min: 25000, max: 60000, note: '25A 15m 기준 자재 2.2~2.9만원 + 교체비' },
        replace: { label: '함·밸브 포함 교체', min: 400000, max: 900000, note: '소화전함 일체 교체' }
      }
    },
    hydrant_valve: {
      key: 'hydrant_valve', label: '옥내소화전 방수구·앵글밸브 누수', facility: '소화설비', critical: null,
      unit: '개소', lifeYears: 15,
      options: {
        part: { label: '밸브·패킹 교체', min: 50000, max: 180000, note: '앵글밸브·패킹·그랜드 정비' },
        replace: { label: '방수구·배관 교체', min: 400000, max: 1200000, note: '배관 접속부까지 교체' }
      }
    },
    extinguisher_pressure: {
      key: 'extinguisher_pressure', label: '소화기 압력 미달(지시압 이탈)', facility: '소화기구', critical: null,
      unit: '대', lifeYears: 10,
      options: {
        part: { label: '약제 재충전', min: 20000, max: 35000, note: '본체 제조 5년 이내·외관 양호 시' },
        replace: { label: '소화기 신품 교체', min: 35000, max: 60000, note: '분말 3.3kg 기준 자재+설치' }
      },
      note: '압력만 떨어졌으면 재충전으로 끝나는 항목'
    },
    extinguisher_age: {
      key: 'extinguisher_age', label: '소화기 본체 내용연수 초과(10년)', facility: '소화기구', critical: null,
      unit: '대', lifeYears: 10,
      options: {
        replace: { label: '소화기 신품 교체', min: 35000, max: 60000, note: '본체 제조일로부터 10년 초과는 교체 대상' }
      },
      note: '법정 교체 대상이라 신품 교체가 정당하다'
    },
    exit_light: {
      key: 'exit_light', label: '유도등 점등 불량', facility: '피난설비', critical: null,
      unit: '개', lifeYears: 8,
      options: {
        part: { label: '축전지 단독 교체', min: 30000, max: 70000, note: '본체 양호·배터리 노후 시' },
        replace: { label: '유도등 본체 교체', min: 80000, max: 200000, note: '피난구·통로 유도등 제품+시공' }
      },
      note: '점등이 안 되는 이유가 배터리인지 등기구인지 먼저 확인해야 한다'
    },
    emergency_light: {
      key: 'emergency_light', label: '비상조명등 점등 불량', facility: '피난설비', critical: null,
      unit: '개', lifeYears: 8,
      options: {
        part: { label: '축전지 단독 교체', min: 30000, max: 70000, note: '내장 배터리만 교체' },
        replace: { label: '비상조명등 교체', min: 60000, max: 130000, note: '본체 교체' }
      }
    },
    door_closer: {
      key: 'door_closer', label: '방화문 도어클로저 파손(자동폐쇄 불량)', facility: '피난·방화', critical: null,
      escalate: 'C4', unit: '개', lifeYears: 10,
      options: {
        part: { label: '도어클로저 교체', min: 50000, max: 200000, note: '도어클로저 단독 교체로 해결되는 대표 항목' },
        replace: { label: '방화문 교체', min: 500000, max: 1100000, note: '문틀·문짝 훼손 시' }
      },
      note: '자동폐쇄가 안 되는 상태가 계속되면 제34조 제4호 중대위반으로 격상될 수 있다'
    },
    fire_door: {
      key: 'fire_door', label: '방화문 훼손·철거', facility: '피난·방화', critical: 'C4',
      unit: '짝', lifeYears: 20,
      options: {
        part: { label: '문짝 보수·조정', min: 100000, max: 400000, note: '경첩·틈새·자동폐쇄 조정' },
        replace: { label: '방화문 교체', min: 500000, max: 1100000, note: '갑종 900×2,100 기준' }
      }
    },
    shutter: {
      key: 'shutter', label: '자동방화셔터 자동폐쇄 불량', facility: '피난·방화', critical: 'C4',
      unit: '대', lifeYears: 15,
      options: {
        part: { label: '자동폐쇄장치 보수', min: 300000, max: 800000, note: '솔레노이드·감지기 연동 점검·보수' },
        replace: { label: '셔터 전체 교체', min: 2000000, max: 5000000, note: '슬랫 전체 교체, 폭 3~6m 기준' }
      }
    },
    kitchen_hood: {
      key: 'kitchen_hood', label: '주방자동소화장치 불량', facility: '소화설비', critical: null,
      unit: '세트', lifeYears: 10,
      options: {
        part: { label: '노즐·감지부 교체', min: 100000, max: 300000, note: '약제 충전·노즐 막힘 정비' },
        replace: { label: '장치 일체 교체', min: 400000, max: 1200000, note: '후드 연동 포함' }
      }
    },
    gas_detector: {
      key: 'gas_detector', label: '가스누설경보기 불량', facility: '경보설비', critical: null,
      unit: '개', lifeYears: 5,
      options: {
        part: { label: '센서·본체 교체', min: 30000, max: 90000, note: '감지부 센서 수명 3~5년' },
        replace: { label: '경보기 계통 교체', min: 80000, max: 200000, note: '차단기 연동 포함' }
      }
    }
  };

  /* 카탈로그 순서(설비별) — 화면 셀렉트 순서로도 쓴다 */
  var DEFECT_ORDER = [
    'pump_fail', 'control_panel', 'emergency_power', 'receiver_fail', 'receiver_battery',
    'detector_fault', 'pipe_closed', 'sprinkler_head', 'sprinkler_valve', 'hydrant_hose',
    'hydrant_valve', 'extinguisher_pressure', 'extinguisher_age', 'exit_light', 'emergency_light',
    'door_closer', 'fire_door', 'shutter', 'kitchen_hood', 'gas_detector'
  ];

  /* ── 작업 조건 가산 (표준 상한에만 반영) ── */
  var CONDITIONS = {
    normal: { id: 'normal', label: '보통', add: 0 },
    elevated: { id: 'elevated', label: '고소작업(3m↑)', add: 0.15 },
    night: { id: 'night', label: '야간·휴일', add: 0.2 },
    both: { id: 'both', label: '고소+야간', add: 0.35 }
  };

  var LEVEL_LABEL = {
    ok: '적정', warn: '주의', bad: '과다청구 의심', urgent: '즉시 시정 필요',
    under: '저가·누락 의심', na: '비교 불가', none: '견적 없음'
  };

  /* 판정 임계값 */
  var TH = {
    overWarnPct: 15, overWarnAmt: 50000, overBadPct: 15, overSeverePct: 50,
    underPct: 35, extraWarnPct: 5, extraBadPct: 20,
    ddayWarn: 7, savingsWarnAmt: 200000
  };

  /* ── 공휴일(토·일 제외용 참고 목록) ──
     관공서의 공휴일에 관한 규정 기준 주요 법정공휴일과 대체공휴일.
     지방선거·임시공휴일 등은 관할 소방서 공고로 확인해야 한다 */
  var HOLIDAYS = [
    '2026-01-01',
    '2026-02-16', '2026-02-17', '2026-02-18',
    '2026-03-02',
    '2026-05-05', '2026-05-25',
    '2026-06-03', '2026-08-17',
    '2026-09-24', '2026-09-25', '2026-09-28',
    '2026-10-05', '2026-10-09', '2026-12-25',
    '2027-01-01',
    '2027-02-08', '2027-02-09',
    '2027-03-01', '2027-05-05', '2027-05-13',
    '2027-06-07', '2027-08-16',
    '2027-09-14', '2027-09-15', '2027-09-16',
    '2027-10-04', '2027-10-11', '2027-12-27'
  ];

  /* ── 프리셋 4종 ──
     inspectOffset: 오늘 기준 점검일(음수 = 며칠 전). 오래된 날짜는 기한 경과 상태를 재현한다 */
  var PRESETS = [
    {
      id: 'shop', label: '상가 작동점검', sub: '부품으로 될 것을 전면 교체',
      note: '근린상가 3층 480㎡ 작동기능점검. 유도등·소화기는 배터리·재충전으로 끝나는 항목인데 전면 교체로 청구했고, 도어클로저 단가는 표준 상한의 1.5배입니다',
      v: {
        checkType: 'operation', use: 'retail', area: 480, floors: 3, sprinkler: false, hydrant: true,
        inspectOffset: -3, inspector: 'manager', planSubmitted: false, workCompleted: false,
        sameVendor: true, staffDoc: true,
        rows: [
          { key: 'exit_light', qty: 12, mode: 'replace', condition: 'normal', amount: 2400000 },
          { key: 'extinguisher_pressure', qty: 10, mode: 'replace', condition: 'normal', amount: 550000 },
          { key: 'door_closer', qty: 4, mode: 'part', condition: 'normal', amount: 1200000 },
          { key: 'hydrant_hose', qty: 2, mode: 'part', condition: 'elevated', amount: 100000 }
        ],
        extras: [
          { label: '출장·안전관리비', amount: 150000 },
          { label: '폐기물 처리비', amount: 80000 }
        ]
      }
    },
    {
      id: 'officetel', label: '오피스텔 종합점검', sub: '수리 범위가 맞는 견적',
      note: '오피스텔 12층 8,400㎡ 종합정밀점검. 축전지·감지기·호스·헤드를 부품 교체로만 잡았고 단가가 표준 범위 안입니다. 이행계획서 제출·이행 완료까지 끝난 상태입니다',
      v: {
        checkType: 'precision', use: 'officetel', area: 8400, floors: 12, sprinkler: true, hydrant: true,
        inspectOffset: -40, inspector: 'manager', planSubmitted: true, workCompleted: true,
        sameVendor: false, staffDoc: true,
        rows: [
          { key: 'receiver_battery', qty: 1, mode: 'part', condition: 'normal', amount: 60000 },
          { key: 'detector_fault', qty: 6, mode: 'part', condition: 'normal', amount: 300000 },
          { key: 'emergency_light', qty: 3, mode: 'part', condition: 'elevated', amount: 150000 },
          { key: 'hydrant_hose', qty: 2, mode: 'part', condition: 'normal', amount: 100000 },
          { key: 'sprinkler_head', qty: 4, mode: 'part', condition: 'normal', amount: 220000 }
        ],
        extras: [{ label: '출장비', amount: 40000 }]
      }
    },
    {
      id: 'factory', label: '공장 종합점검', sub: '중대위반 + 과다청구',
      note: '공장 6,200㎡ 종합정밀점검. 소화펌프 기동 불량과 잠긴 소화배관이 중대위반인데 아직 조치 전이고, 이행계획서 제출 기한도 지났습니다. 펌프는 오버홀로 가능한데 신품 교체로, 배관은 밸브만 열면 되는데 개소당 30만원으로 청구했습니다',
      v: {
        checkType: 'precision', use: 'factory', area: 6200, floors: 4, sprinkler: true, hydrant: true,
        inspectOffset: -60, inspector: 'manager', planSubmitted: false, workCompleted: false,
        sameVendor: true, staffDoc: false,
        rows: [
          { key: 'pump_fail', qty: 1, mode: 'replace', condition: 'night', amount: 10100000 },
          { key: 'pipe_closed', qty: 3, mode: 'part', condition: 'normal', amount: 900000 },
          { key: 'receiver_battery', qty: 1, mode: 'replace', condition: 'normal', amount: 2200000 },
          { key: 'detector_fault', qty: 10, mode: 'part', condition: 'normal', amount: 600000 },
          { key: 'shutter', qty: 1, mode: 'part', condition: 'normal', amount: 700000 },
          { key: 'exit_light', qty: 5, mode: 'part', condition: 'elevated', amount: 250000 }
        ],
        extras: [{ label: '소방공사 감리·행정비', amount: 300000 }]
      }
    },
    {
      id: 'model', label: '모범 적정 견적', sub: '단가·범위 모두 기준 안',
      note: '근린상가 1,150㎡ 작동기능점검. 모든 항목을 부품 교체로 잡았고 단가가 표준 범위 안이며, 점검 업체와 보수 업체가 다릅니다. 이행계획서 제출과 이행 완료가 끝나 과태료 노출이 없습니다',
      v: {
        checkType: 'operation', use: 'retail', area: 1150, floors: 4, sprinkler: false, hydrant: true,
        inspectOffset: -40, inspector: 'safety', planSubmitted: true, workCompleted: true,
        sameVendor: false, staffDoc: true,
        rows: [
          { key: 'receiver_battery', qty: 1, mode: 'part', condition: 'normal', amount: 70000 },
          { key: 'exit_light', qty: 4, mode: 'part', condition: 'normal', amount: 240000 },
          { key: 'door_closer', qty: 2, mode: 'part', condition: 'normal', amount: 260000 },
          { key: 'extinguisher_pressure', qty: 6, mode: 'part', condition: 'normal', amount: 180000 },
          { key: 'hydrant_valve', qty: 1, mode: 'part', condition: 'normal', amount: 120000 }
        ],
        extras: [{ label: '출장·이동비', amount: 40000 }]
      }
    }
  ];

  /* ── 숫자·날짜 도우미 ── */
  function num(v, d) {
    var n = typeof v === 'number' ? v : parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : (d == null ? 0 : d);
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function roundTo(v, unit) {
    var u = num(unit, 1);
    if (!(u > 0)) return Math.round(v);
    return Math.round(v / u) * u;
  }
  function pctOf(a, b) { return b > 0 ? (a / b) * 100 : 0; }
  function checkType(id) { return CHECK_TYPES[id] || CHECK_TYPES.operation; }
  function inspectorOf(id) { return INSPECTORS[id] || INSPECTORS.manager; }
  function useOf(id) { return BUILDING_USES[id] || BUILDING_USES.retail; }
  function conditionOf(id) { return CONDITIONS[id] || CONDITIONS.normal; }
  function defectOf(key) { return DEFECTS[key] || null; }

  function parseISO(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s == null ? '' : s));
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return { y: y, m: mo, d: d };
  }
  function isoToDate(s) {
    var p = parseISO(s);
    if (!p) return null;
    var dt = new Date(Date.UTC(p.y, p.m - 1, p.d));
    if (isNaN(dt.getTime())) return null;
    if (dt.getUTCFullYear() !== p.y || dt.getUTCMonth() !== p.m - 1 || dt.getUTCDate() !== p.d) return null;
    return dt;
  }
  function dateToISO(dt) {
    var p = function (n) { return n < 10 ? '0' + n : String(n); };
    return dt.getUTCFullYear() + '-' + p(dt.getUTCMonth() + 1) + '-' + p(dt.getUTCDate());
  }
  function addDays(iso, n) {
    var dt = isoToDate(iso);
    if (!dt) return null;
    return dateToISO(new Date(dt.getTime() + num(n, 0) * 86400000));
  }
  function holidaySet(list) {
    var set = {};
    var src = (list === undefined || list === null) ? HOLIDAYS : list;
    for (var i = 0; i < src.length; i++) set[String(src[i])] = true;
    return set;
  }
  function isBusinessDay(dt, set) {
    var w = dt.getUTCDay();
    if (w === 0 || w === 6) return false;
    return !(set && set[dateToISO(dt)]);
  }
  /* 영업일 더하기 — 토·일·공휴일을 빼고 n일 뒤. 기준일 다음 날부터 센다 */
  function addBusinessDays(iso, n, holidays) {
    var dt = isoToDate(iso);
    if (!dt) return null;
    var set = holidaySet(holidays);
    var left = Math.abs(num(n, 0)), step = num(n, 0) >= 0 ? 1 : -1;
    var guard = 0;
    while (left > 0 && guard < 4000) {
      dt = new Date(dt.getTime() + step * 86400000);
      guard++;
      if (isBusinessDay(dt, set)) left--;
    }
    return dateToISO(dt);
  }
  /* 두 날짜 사이의 영업일 수 — to가 미래면 양수, 과거면 음수. to는 포함 */
  function businessDaysBetween(fromISO, toISO, holidays) {
    var a = isoToDate(fromISO), b = isoToDate(toISO);
    if (!a || !b) return 0;
    var set = holidaySet(holidays);
    var sign = 1;
    if (b.getTime() < a.getTime()) { var t = a; a = b; b = t; sign = -1; }
    var n = 0, dt = new Date(a.getTime()), guard = 0;
    while (dt.getTime() < b.getTime() && guard < 4000) {
      dt = new Date(dt.getTime() + 86400000);
      guard++;
      if (isBusinessDay(dt, set)) n++;
    }
    return sign * n;
  }

  /* ── 종합정밀점검 대상 판정 (시행규칙 별표 3) ── */
  function precisionTarget(profile) {
    var p = profile || {};
    var area = num(p.area, 0), floors = num(p.floors, 0);
    var use = useOf(p.use);
    var reasons = [];
    if (area >= 5000 && p.sprinkler && !(use.id === 'apartment' && floors < 11)) {
      reasons.push('스프링클러설비 설치 + 연면적 5,000㎡ 이상');
    }
    if (use.id === 'multiuse' && area >= 2000) reasons.push('다중이용업소 영업장 + 연면적 2,000㎡ 이상');
    if (use.id === 'public' && area >= 1000 && p.hydrant !== false) reasons.push('공공기관 1,000㎡ 이상 + 옥내소화전·자탐 설치');
    return { target: reasons.length > 0, reasons: reasons, area: area, use: use.label };
  }

  /* ── 지적·견적 행 정규화 ── */
  function normRow(r, i) {
    var r0 = r || {};
    var d = defectOf(r0.key);
    var qty = Math.max(0, num(r0.qty, 1));
    var mode = r0.mode;
    if (d) {
      if (!d.options[mode]) mode = d.options.part ? 'part' : 'replace';
    } else {
      mode = 'part';
    }
    var cond = conditionOf(r0.condition);
    var amount = Math.max(0, num(r0.amount, 0));
    if (!amount && num(r0.unitPrice, 0) > 0) amount = Math.round(num(r0.unitPrice, 0) * qty);
    return {
      key: d ? d.key : 'extra_line',
      label: d ? d.label : (r0.label || ('기타 항목 ' + (i + 1))),
      qty: qty,
      mode: mode,
      condition: cond.id,
      amount: amount,
      justified: !!r0.justified,
      note: r0.note || ''
    };
  }

  function normExtras(list) {
    var src = list && list.length ? list : [];
    var out = [];
    for (var i = 0; i < src.length; i++) {
      var e = src[i] || {};
      var amount = Math.max(0, num(e.amount, 0));
      if (!e.label && !amount) continue;
      out.push({ label: e.label || ('기타 비용 ' + (i + 1)), amount: amount });
    }
    return out;
  }

  /* ── 견적 행 1건 검증 ── */
  function priceRow(row) {
    var d = defectOf(row.key);
    var cond = conditionOf(row.condition);
    var allowance = 1 + cond.add;
    var out = {
      key: row.key, label: row.label, qty: row.qty, mode: row.mode, condition: cond.id,
      conditionLabel: cond.label, amount: row.amount, justified: row.justified,
      facility: d ? d.facility : '기타',
      critical: d ? d.critical : null,
      escalate: d ? (d.escalate || null) : null,
      unit: d ? d.unit : '식',
      lifeYears: d ? num(d.lifeYears, 0) : 0,
      note: row.note || (d ? (d.note || '') : ''),
      criticalRule: d && d.critical ? CRITICAL_RULES[d.critical] : null,
      modeLabel: '', stdMin: 0, stdMax: 0, unitStdMin: 0, unitStdMax: 0,
      unitAmount: row.qty > 0 ? row.amount / row.qty : 0,
      ratio: 0, over: 0, overPct: 0, under: 0, savings: 0,
      level: 'none', levelLabel: LEVEL_LABEL.none, comparable: false, severe: false, unnecessary: false
    };
    var opt = d && d.options[row.mode] ? d.options[row.mode] : null;
    if (!opt) { out.modeLabel = row.mode === 'replace' ? '전면 교체' : '부품·수리'; return out; }
    out.modeLabel = opt.label;
    out.unitStdMin = Math.round(opt.min * allowance);
    out.unitStdMax = Math.round(opt.max * allowance);
    out.stdMin = Math.round(opt.min * row.qty * allowance);
    out.stdMax = Math.round(opt.max * row.qty * allowance);
    out.comparable = true;

    /* 부품·수리로 가능한데 전면 교체로 청구했는지 */
    if (row.mode === 'replace' && d.options.part && !row.justified) {
      out.unnecessary = true;
      var partMax = Math.round(d.options.part.max * row.qty * allowance);
      out.savings = Math.max(0, row.amount - partMax);
    }

    if (row.amount <= 0) { out.level = 'none'; out.levelLabel = LEVEL_LABEL.none; return out; }
    if (out.stdMax > 0) {
      out.over = row.amount - out.stdMax;
      out.overPct = pctOf(out.over, out.stdMax);
      out.ratio = out.unitStdMax > 0 ? out.unitAmount / out.unitStdMax : 0;
    }
    if (out.over > 0) {
      if (out.overPct > TH.overBadPct || out.over > TH.overWarnAmt) {
        out.level = 'bad';
        out.severe = out.overPct >= TH.overSeverePct;
      } else {
        out.level = 'warn';
      }
    } else if (out.stdMin > 0 && row.amount < out.stdMin) {
      out.under = out.stdMin - row.amount;
      out.level = pctOf(out.under, out.stdMin) > TH.underPct ? 'under' : 'ok';
    } else {
      out.level = 'ok';
    }
    out.levelLabel = LEVEL_LABEL[out.level] || LEVEL_LABEL.ok;
    return out;
  }

  /* ── 전체 계산 ── */
  function compute(input) {
    var raw = input || {};
    var ct = checkType(raw.checkType);
    var ins = inspectorOf(raw.inspector);
    var use = useOf(raw.use);
    var today = raw.today || dateToISO(new Date());
    var area = Math.max(0, num(raw.area, 0));
    var floors = Math.max(0, num(raw.floors, 0));
    var profile = { area: area, floors: floors, use: use.id, sprinkler: !!raw.sprinkler, hydrant: raw.hydrant !== false };
    var pt = precisionTarget(profile);

    var rowsRaw = raw.rows && raw.rows.length ? raw.rows : [];
    var rows = [];
    for (var i = 0; i < rowsRaw.length; i++) rows.push(normRow(rowsRaw[i], i));
    var priced = [];
    for (var j = 0; j < rows.length; j++) priced.push(priceRow(rows[j]));
    var extras = normExtras(raw.extras);

    var T = {
      quote: 0, comparable: 0, stdMin: 0, stdMax: 0, over: 0, overPct: 0, under: 0,
      extras: 0, extrasPct: 0, count: priced.length, quotedCount: 0,
      critical: 0, criticalKeys: [], escalate: 0, unnecessary: 0, unnecessaryAmt: 0,
      severe: 0, bad: 0, warn: 0, underCount: 0, noQuote: 0, hasReplace: false
    };
    for (var k = 0; k < priced.length; k++) {
      var p = priced[k];
      T.quote += p.amount;
      if (p.comparable) { T.comparable += p.amount; T.stdMin += p.stdMin; T.stdMax += p.stdMax; }
      if (p.amount > 0) T.quotedCount++;
      if (p.critical) { T.critical += 1; T.criticalKeys.push(p.key); }
      if (p.escalate) T.escalate += 1;
      if (p.unnecessary) { T.unnecessary += 1; T.unnecessaryAmt += p.savings; }
      if (p.severe) T.severe += 1;
      if (p.mode === 'replace') T.hasReplace = true;
      if (p.level === 'bad') T.bad++;
      else if (p.level === 'warn') T.warn++;
      else if (p.level === 'under') T.underCount++;
      else if (p.level === 'none') T.noQuote++;
      if (p.under > 0) T.under += p.under;
    }
    for (var m = 0; m < extras.length; m++) T.extras += extras[m].amount;
    T.quote += T.extras;
    T.over = T.comparable - T.stdMax;
    T.overPct = pctOf(T.over, T.stdMax);
    T.extrasPct = pctOf(T.extras, T.quote);

    /* ── 이행계획 기한 ── */
    var holidays = raw.holidays && raw.holidays.length ? raw.holidays : HOLIDAYS;
    var holidayMode = raw.holidayMode === 'weekend' ? 'weekend' : 'holiday';
    var holidayArg = holidayMode === 'holiday' ? holidays : [];
    var inspectDate = raw.inspectDate || today;
    var toOwner = ins.toOwnerDays > 0 ? addBusinessDays(inspectDate, ins.toOwnerDays, holidayArg) : null;
    var submitPlan = addBusinessDays(inspectDate, 15, holidayArg);
    var planSubmitted = !!raw.planSubmitted;
    var submittedDate = raw.planSubmittedDate && parseISO(raw.planSubmittedDate) ? raw.planSubmittedDate : submitPlan;
    var workCompleted = !!raw.workCompleted;
    var completeDays = T.hasReplace ? 20 : 10;
    var completeBasis = planSubmitted ? submittedDate : submitPlan;
    var completeDue = addDays(completeBasis, completeDays);
    var completionReport = addDays(completeDue, 10);
    var left = businessDaysBetween(today, submitPlan, holidayArg);
    var dstatus;
    if (planSubmitted) dstatus = 'done';
    else if (left > TH.ddayWarn) dstatus = 'safe';
    else if (left > 0) dstatus = 'warn';
    else if (left === 0) dstatus = 'today';
    else dstatus = 'overdue';
    var overDueDays = left < 0 ? Math.abs(businessDaysBetween(today, submitPlan, holidayArg)) : 0;
    var completePassed = !workCompleted && completeDue && isoToDate(completeDue) && isoToDate(today) &&
      isoToDate(completeDue).getTime() < isoToDate(today).getTime();

    var deadline = {
      today: today, inspectDate: inspectDate, toOwner: toOwner, toOwnerDays: ins.toOwnerDays,
      submitPlan: submitPlan, submittedDate: submittedDate, planSubmitted: planSubmitted,
      completeDue: completeDue, completeDays: completeDays, completeBasis: completeBasis,
      completionReport: completionReport, workCompleted: workCompleted,
      left: left, overDueDays: overDueDays, status: dstatus, completePassed: completePassed,
      holidayMode: holidayMode
    };

    /* ── 과태료 노출 ── */
    var fines = [
      {
        key: 'report',
        label: '점검 결과·이행계획서 미보고(또는 거짓 보고)',
        article: '법 제61조제1항제8호',
        max: 3000000,
        applied: !planSubmitted && dstatus === 'overdue',
        status: planSubmitted ? '보고 완료' : (dstatus === 'overdue' ? '기한 경과' : '기한 내 제출 필요'),
        level: planSubmitted ? 'ok' : (dstatus === 'overdue' ? 'urgent' : 'warn')
      },
      {
        key: 'complete',
        label: '이행계획 기간 내 미완료·완료 보고 누락',
        article: '법 제61조제1항제9호',
        max: 3000000,
        applied: !workCompleted && completePassed,
        status: workCompleted ? '이행 완료' : (completePassed ? '기한 경과' : '이행 중'),
        level: workCompleted ? 'ok' : (completePassed ? 'urgent' : 'ok')
      },
      {
        key: 'critical',
        label: '중대위반사항 미조치(지체 없이 수리·조치 의무)',
        article: '법 제23조제1항·시행령 제34조',
        max: null,
        applied: T.critical > 0 && !workCompleted,
        status: T.critical === 0 ? '해당 없음' : (workCompleted ? '조치 완료' : '조치 전'),
        level: T.critical === 0 ? 'ok' : (workCompleted ? 'ok' : 'urgent')
      }
    ];
    var fineMax = 0, potentialMax = 0, fineApplied = 0;
    for (var f = 0; f < fines.length; f++) {
      if (fines[f].max) potentialMax += fines[f].max;
      if (fines[f].applied) { fineApplied++; if (fines[f].max) fineMax += fines[f].max; }
    }

    /* ── 자격·대상 판정 ── */
    var eligibility = {
      precision: pt,
      typeMismatch: pt.target && ct.id === 'operation',
      overspec: !pt.target && ct.id === 'precision',
      inspectorBad: ct.id === 'precision' && ins.id === 'owner',
      inspectorNote: ins.note,
      staffDocMissing: ins.id === 'manager' && raw.staffDoc === false
    };

    return {
      checkType: ct, checkTypeLabel: ct.label, inspector: ins, use: use,
      profile: { area: area, floors: floors, sprinkler: !!raw.sprinkler, hydrant: raw.hydrant !== false },
      rows: priced, extras: extras, totals: T, deadline: deadline,
      fines: fines, fineMax: fineMax, potentialMax: potentialMax, fineApplied: fineApplied,
      eligibility: eligibility,
      sameVendor: !!raw.sameVendor, holidayMode: holidayMode
    };
  }

  /* ── 진단 (판정 근거 목록) ── */
  function judge(res) {
    var T = res.totals, D = res.deadline, E = res.eligibility;
    var F = [];
    function add(key, level, text, detail) { F.push({ key: key, level: level, text: text, detail: detail || '' }); }

    /* 중대위반 */
    if (T.critical > 0) {
      var crit = [];
      for (var i = 0; i < res.rows.length; i++) {
        if (res.rows[i].critical) crit.push(res.rows[i].label + '(' + res.rows[i].critical + ')');
      }
      var uniq = [];
      for (var c = 0; c < crit.length; c++) if (uniq.indexOf(crit[c]) < 0) uniq.push(crit[c]);
      if (!D.workCompleted) {
        add('critical', 'urgent',
          '중대위반사항 ' + T.critical + '건 — 지체 없이 수리·교체·정비해야 합니다',
          uniq.join(' · ') + ' / 법 제23조제1항, 시행령 제34조. 소방서 조치명령을 기다리지 않고 조치 대상');
      } else {
        add('critical', 'ok', '중대위반사항 ' + T.critical + '건 — 조치 완료로 보고됨', uniq.join(' · '));
      }
    }

    /* 견적 과다 */
    if (T.comparable > 0) {
      if (T.overPct > TH.overBadPct) {
        add('quote_over', 'bad',
          '견적이 표준 상한보다 ' + Math.round(T.over).toLocaleString('ko-KR') + '원(' + T.overPct.toFixed(1) + '%) 높습니다',
          '비교 가능한 항목 견적 ' + Math.round(T.comparable).toLocaleString('ko-KR') + '원 / 표준 상한 ' + Math.round(T.stdMax).toLocaleString('ko-KR') + '원');
      } else if (T.over > TH.overWarnAmt || T.overPct > 5) {
        add('quote_over', 'warn',
          '표준 상한을 ' + Math.round(T.over).toLocaleString('ko-KR') + '원(' + T.overPct.toFixed(1) + '%) 넘습니다',
          '항목별 단가 근거와 작업 범위를 서면으로 요구하세요');
      } else {
        add('quote_over', 'ok', '견적 총액이 표준 상한 ' + Math.round(T.stdMax).toLocaleString('ko-KR') + '원 이내입니다',
          '비교 가능 ' + Math.round(T.comparable).toLocaleString('ko-KR') + '원');
      }
    } else if (T.quote > 0) {
      add('quote_over', 'warn', '표준단가와 비교할 수 있는 항목이 없습니다', '불량 유형을 지정하면 항목별 표준 범위와 대조합니다');
    }

    /* 불필요 전면 교체 */
    if (T.unnecessary > 0) {
      var names = [];
      for (var u = 0; u < res.rows.length; u++) {
        if (res.rows[u].unnecessary) names.push(res.rows[u].label + '(' + res.rows[u].modeLabel + ')');
      }
      add('unnecessary', T.unnecessary >= 2 || T.unnecessaryAmt >= TH.savingsWarnAmt ? 'bad' : 'warn',
        '부품·수리로 가능한 ' + T.unnecessary + '건을 전면 교체로 청구했습니다 — 차액 ' + Math.round(T.unnecessaryAmt).toLocaleString('ko-KR') + '원',
        names.join(' · ') + ' / 전면 교체가 필요하면 사유(제조연식·부식)를 체크하세요');
    }

    /* 저가·누락 */
    if (T.underCount > 0) {
      add('under', 'warn', '표준 하한보다 ' + T.underCount + '건이 낮게 잡혀 있습니다 — 범위 누락 의심',
        '하한의 65% 미만이면 자재·철거·시운전이 빠졌는지 확인해야 합니다');
    }

    /* 비교 불가 항목 */
    if (T.extrasPct > TH.extraBadPct) {
      add('extras', 'bad', '비교 기준 없는 항목이 총액의 ' + T.extrasPct.toFixed(1) + '%(' + Math.round(T.extras).toLocaleString('ko-KR') + '원)입니다',
        '출장·안전관리·폐기물 등은 내역과 산출 근거를 요구하세요');
    } else if (T.extrasPct > TH.extraWarnPct) {
      add('extras', 'warn', '비교 기준 없는 항목이 ' + T.extrasPct.toFixed(1) + '%(' + Math.round(T.extras).toLocaleString('ko-KR') + '원) 포함돼 있습니다',
        '항목명·수량·단가가 적힌 내역서를 받아 두세요');
    }

    /* 이행계획서 기한 */
    if (D.planSubmitted) {
      add('deadline', 'ok', '이행계획서 제출 완료(' + D.submittedDate + ')', '점검일 ' + D.inspectDate + ' 기준 법정 기한 ' + D.submitPlan);
    } else if (D.status === 'overdue') {
      add('deadline', 'urgent', '이행계획서 제출 기한이 ' + D.overDueDays + '영업일 지났습니다',
        '법정 기한 ' + D.submitPlan + '(점검일 ' + D.inspectDate + ' + 15영업일, 토·공휴일 제외) · 법 제61조제1항제8호 300만원 이하');
    } else if (D.status === 'today') {
      add('deadline', 'warn', '이행계획서 제출 기한이 오늘(' + D.submitPlan + ')입니다', '오늘 안에 소방서 또는 소방민원센터로 보고해야 합니다');
    } else {
      add('deadline', 'ok', '이행계획서 제출 기한 ' + D.submitPlan + '까지 ' + D.left + '영업일 남았습니다',
        '점검일 ' + D.inspectDate + ' + 15영업일(토·공휴일 제외)');
    }

    /* 이행 완료 */
    if (D.workCompleted) {
      add('completion', 'ok', '이행 완료로 보고됨 — 완료보고서와 전·후 사진, 공사 계약서를 보관하세요',
        '완료일부터 10일 이내 이행완료 보고(법 제23조제5항·시행규칙 제23조제6항)');
    } else if (D.completePassed) {
      add('completion', 'urgent', '이행 완료 기한(' + D.completeDue + ')이 지났는데 완료되지 않았습니다',
        (D.completeDays === 20 ? '교체 포함 20일' : '수리·정비 10일') + ' · 법 제61조제1항제9호 300만원 이하');
    } else if (!D.workCompleted) {
      add('completion', 'ok', '이행 완료 기한 ' + D.completeDue + '까지 ' + D.completeDays + '일(보고일 기준)',
        '완료 후 10일 이내 이행완료 보고서(전·후 사진, 공사 계약서 첨부)');
    }

    /* 대상·자격 */
    if (E.typeMismatch) {
      add('type_mismatch', 'bad', '종합정밀점검 대상인데 작동기능점검만 실시했습니다',
        E.precision.reasons.join(' / ') + ' · 시행규칙 별표 3');
    }
    if (E.overspec) {
      add('type_overspec', 'warn', '종합정밀점검 대상이 아닌 규모입니다 — 비용이 더 들 수 있습니다',
        '연면적 ' + E.precision.area.toLocaleString('ko-KR') + '㎡ · ' + E.precision.use);
    }
    if (E.inspectorBad) {
      add('inspector', 'bad', '종합정밀점검을 관계인이 직접 할 수 없습니다',
        '소방시설관리업자 또는 소방안전관리자로 선임된 소방시설관리사·소방기술사만 실시 가능');
    }
    if (E.staffDocMissing) {
      add('staff_doc', 'warn', '점검인력 배치확인서가 빠졌습니다', '관리업자가 점검한 경우 결과보고서에 첨부해야 합니다');
    }
    if (res.sameVendor) {
      add('same_vendor', 'warn', '점검한 업체가 보수 견적까지 제시했습니다',
        '점검과 보수는 별개 계약입니다. 같은 범위로 다른 업체 견적을 1~2곳 더 받아 비교하세요');
    }
    if (T.noQuote > 0) {
      add('no_quote', 'ok', '견적 없이 직접 보수하는 ' + T.noQuote + '건이 있습니다', '직접 보수도 이행계획서에는 조치 계획으로 적어야 합니다');
    }

    /* 종합 */
    if (res.fineMax > 0) {
      add('fine', 'urgent', '지금 상태로는 과태료 최대 ' + Math.round(res.fineMax).toLocaleString('ko-KR') + '원 노출입니다',
        res.fineApplied + '건 해당 · 실제 금액은 부과기준(시행령 별표 10)의 감경·가중에 따라 달라집니다');
    }
    if (!F.length) add('ok', 'ok', '견적 단가·수리 범위·법정 기한 모두 기준 안입니다', '표준 상한 이내, 중대위반 없음, 제출·이행 완료');

    /* 전체 판정 */
    var level = 'ok';
    for (var i2 = 0; i2 < F.length; i2++) {
      if (F[i2].level === 'urgent') level = 'urgent';
      else if (F[i2].level === 'bad' && level !== 'urgent') level = 'bad';
      else if (F[i2].level === 'warn' && level === 'ok') level = 'warn';
    }
    /* 중대위반 조치 전이면 과다청구보다 먼저 '즉시 시정' */
    return { level: level, levelLabel: LEVEL_LABEL[level], findings: F };
  }

  /* ── 견적 범위별 시나리오 ── */
  function scenarios(input) {
    var res = compute(input);
    var rows = res.rows, extras = res.totals.extras;
    function sum(mode, pick) {
      var total = 0;
      for (var i = 0; i < rows.length; i++) {
        var d = defectOf(rows[i].key);
        if (!d) continue;
        var opt = d.options[mode] || d.options.part || d.options.replace;
        if (!opt) continue;
        var allow = 1 + conditionOf(rows[i].condition).add;
        var base = pick === 'max' ? opt.max : opt.min;
        total += base * rows[i].qty * allow;
      }
      return Math.round(total + (pick === 'max' ? extras : extras));
    }
    var list = [
      { id: 'part_min', label: '부품·수리 하한', note: '전 항목을 부품·수리로, 표준 하한 단가', total: sum('part', 'min') },
      { id: 'part_max', label: '부품·수리 상한', note: '전 항목을 부품·수리로, 표준 상한 단가', total: sum('part', 'max') },
      { id: 'quote', label: '업체 견적', note: '입력한 견적서 금액', total: Math.round(res.totals.quote), current: true },
      { id: 'replace_max', label: '전면 교체 상한', note: '전 항목을 전면 교체로, 표준 상한 단가', total: sum('replace', 'max') }
    ];
    for (var k = 0; k < list.length; k++) {
      list[k].diff = list[k].total - Math.round(res.totals.quote);
      list[k].ratio = res.totals.quote > 0 ? list[k].total / res.totals.quote : 0;
    }
    return list;
  }

  return {
    VERSION: VERSION,
    CHECK_TYPES: CHECK_TYPES, INSPECTORS: INSPECTORS, BUILDING_USES: BUILDING_USES,
    DEFECTS: DEFECTS, DEFECT_ORDER: DEFECT_ORDER, CRITICAL_RULES: CRITICAL_RULES,
    CONDITIONS: CONDITIONS, LEVEL_LABEL: LEVEL_LABEL, TH: TH, HOLIDAYS: HOLIDAYS, PRESETS: PRESETS,
    num: num, clamp: clamp, roundTo: roundTo, pctOf: pctOf,
    checkType: checkType, inspectorOf: inspectorOf, useOf: useOf, conditionOf: conditionOf, defectOf: defectOf,
    parseISO: parseISO, isoToDate: isoToDate, dateToISO: dateToISO, addDays: addDays,
    holidaySet: holidaySet, addBusinessDays: addBusinessDays, businessDaysBetween: businessDaysBetween,
    precisionTarget: precisionTarget, normRow: normRow, priceRow: priceRow,
    compute: compute, judge: judge, scenarios: scenarios
  };
});
