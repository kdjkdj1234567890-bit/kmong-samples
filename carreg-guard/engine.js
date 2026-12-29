/* CarReg Guard — 자동차 취득세·공채 매입/할인·이전·말소 실비용 검증 엔진
   브라우저와 QuickJS 양쪽에서 동작하는 순수 로직 (서버 전송 없음)

   기준 (2026-12-29 웹 확인 · 시점·시·도 조례에 따라 달라질 수 있음 — 화면에서 모두 고칠 수 있음)
   · 취득세 세율: 「지방세법」 제12조 제1항 제2호 (2026.7.1. 시행)
     - 비영업용 승용 7% · 경자동차 4% · 비영업용 승합·화물·특수 5% · 영업용 4% · 그 밖의 차량 2%
     - 2011년부터 등록세가 취득세로 통합되어 자동차 취득에 별도 등록면허세는 없음
       (번호 변경·말소 등 '그 밖의 등록'만 건당 15,000원 — 지방세법 제28조 제1항 제3호 라목)
   · 취득세 과세표준: 「지방세법」 제10조의3·제10조의5
     - 신차: 사실상 취득가격에서 부가가치세를 뺀 금액 (출고가 ÷ 1.1, 원 미만 절사) — 개별소비세·교육세 포함
     - 중고차: 실제 거래가액과 시가표준액 중 큰 금액
     - 세액은 10원 미만 절사
   · 취득세 감면: 「지방세특례제한법」
     - 경형 승용(경차): 취득세액 75만원까지 면제·초과분에서 75만원 공제 (제67조 · 2027.12.31까지 · 1년 내 영업용 사용 시 추징)
     - 전기차: 140만원까지 면제·공제 (제66조 제4항 · 2026.12.31 취득분까지) — 2027년부터 90만·70만원 축소 개정안은
       2026.12.21 상임위 통과·공포 전(2026.12.22 기준)
     - 수소차: 140만원까지 면제·공제 (제66조 제5항 · 2027.12.31까지) · 수소 화물차 50% 경감 (제66조 제6항 · 2028.12.31까지)
     - 하이브리드: 제66조 제3항 감면은 2024.12.31 종료 — 2025년부터 감면 없음
     - 경차 감면과 친환경차 감면이 겹치면 유리한 한 가지만 적용 (중복 공제하지 않음)
   · 공채(채권): 「도시철도법」 제21조·시행령 제14조·별표 2(2026.7.7 시행본)와 시·도 조례
     - 서울: 도시철도공채 — 신규 중형(1,600~2,000cc 미만) 12% · 대형 2,000cc 이상 20% · 1,000~1,600cc 미만 면제(2028.12.31까지)
       이전 6% (1,000~1,600cc 미만 면제) · 전기·수소 규격별 소형 9%·중형 12%·대형 20%·다목적 5% (이전 6%),
       전기·수소 250만원·하이브리드 140만원 매입 감면 (2026.12.31 등록분까지)
     - 경기: 지역개발채권 — 신규 1,600cc 초과~2,000cc 이하 8% · 2,000cc 초과 12%, 이전 4%·6%
     - 인천: 신규 1,600~2,000cc 미만 면제(2026.12.31까지)·2,000cc 이상 5%, 이전 3%·5%
     - 부산: 도시철도채권 — 신규 비사업용 승용 전부 면제(2026.12.31까지), 이전 중형·대형 4%
     - 대구: 도시철도채권 — 2,000cc 이상 5%, 나머지 신규·이전 면제(2029.12.31까지)
     - 광주(전남광주통합특별시)·대전: 지역개발채권 — 신규 4%·5%
     - 울산: 지역개발채권 — 신규 8%·12%, 이전 4%·6%
     - 기타 지방: 4%·5% 유형 기준 (강원·충북·세종은 8%·12%, 경북 4%·8% 등 지역별 상이 — 매입률 직접 입력 가능)
     - 매입액 = 과세표준 × 매입률, 5,000원 단위 절사 · 경형자동차는 매입 대상 아님
     - 즉시 매도 할인 부담 = 매입액 × 당일 할인율 (할인율은 법정 고시가 아니라 채권 시세에 따라 매일 변동 — 기본값 10%)
   · 등록 실비: 증지대 신규 2,000원·이전 1,000원(타 시·도 +500원), 수입인지 3,000원,
     번호판대금 일반 7,500원·대형 9,000원·필름 21,000원·전기 21,700원(서울 관악구 2026.12 안내 — 지자체·제작소마다 다름)
   · 말소(폐차): 수수료 1,000원 + 등록면허세 15,000원 (+ 말소사실증명서 1,100원) · 취득세 환급 없음
     · 지연 과태료 소유자 최대 50만원·폐차업자 최대 100만원 (자동차관리법 제84조·시행령 별표 2)
   · 판정: 제시 총 부대비용 ÷ 표준 실비용
     - 100% 이하 → 적정 · 100% 초과 110% 이하 → 주의 · 110% 초과 → 과다청구 의심

   숫자는 모두 참고용 시뮬레이션이며 법률·세무 자문이 아니다. */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CRG = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';
  var EPS = 1e-9;
  var MAX_SLOTS = 8;
  var RATIO_GOOD = 1.00;   /* 표준 실비용의 100% 이하 → 적정 */
  var RATIO_WARN = 1.10;   /* 100% 초과 ~ 110% → 주의 · 110% 초과 → 과다청구 의심 */
  var VAT_DIVISOR = 1.1;
  var BOND_UNIT = 5000;
  var DEFAULT_DISCOUNT_PCT = 10;
  var INJI_FEE = 3000;
  var STAMP_NEW = 2000;
  var STAMP_USED = 1000;
  var STAMP_CANCEL = 1000;
  var LICENSE_CHANGE_FEE = 15000;
  var CANCEL_LICENSE_FEE = 15000;
  var LIGHT_TAX_LIMIT = 750000;
  var ECO_TAX_LIMIT = 1400000;
  var SEOUL_ECO_BOND_LIMIT = 2500000;
  var SEOUL_HYBRID_BOND_LIMIT = 1400000;
  var REGION_HYBRID_BOND_LIMIT = 1500000;
  var LIGHT_TAX_END = '2027-12-31';
  var EV_TAX_END = '2026-12-31';
  var HYDROGEN_TAX_END = '2027-12-31';
  var HYDROGEN_TRUCK_END = '2028-12-31';
  var SEOUL_ECO_BOND_END = '2026-12-31';
  var SEOUL_HYBRID_BOND_END = '2026-12-31';
  var BUSAN_NEW_BOND_END = '2026-12-31';
  var INCHEON_NEW_BOND_END = '2026-12-31';
  var DAEGU_EXEMPT_END = '2029-12-31';
  var SEOUL_SMALL_END = '2028-12-31';
  var MAX_PRICE = 1e12;
  var MAX_QUOTE = 1e11;
  var MAX_FEE = 1e9;
  var MAX_CC = 10000;
  var CANCEL_STANDARD = CANCEL_LICENSE_FEE + STAMP_CANCEL; /* 16,000원 */

  var TAX_RATES = { passenger: 0.07, light: 0.04, van: 0.05, truck: 0.05, business: 0.04 };

  var VEHICLE_TYPES = [
    { id: 'passenger', short: '비영업용 승용', label: '비영업용 승용 (7%)', rate: 0.07,
      note: '지방세법 제12조 제1항 제2호 가목 — 7%' },
    { id: 'light', short: '경차(경형 승용)', label: '경형 승용·경차 (4% + 75만 원 공제)', rate: 0.04,
      note: '배기량 1,000cc 미만 + 길이 3.6m·너비 1.6m·높이 2.0m 이하 — 세율 4% + 취득세 75만 원 공제(2027.12.31까지)' },
    { id: 'van', short: '비영업용 승합', label: '비영업용 승합 (5%)', rate: 0.05,
      note: '지방세법 제12조 제1항 제2호 다목 1) — 5%' },
    { id: 'truck', short: '비영업용 화물·특수', label: '비영업용 화물·특수 (5%)', rate: 0.05,
      note: '지방세법 제12조 제1항 제2호 다목 1) — 5% · 수소 화물차는 50% 경감(2028.12.31까지)' },
    { id: 'business', short: '영업용', label: '영업용 (4%)', rate: 0.04,
      note: '지방세법 제12조 제1항 제2호 다목 2) — 4% (택시·렌터카·사업용)' }
  ];

  var FUELS = [
    { id: 'gas', short: '가솔린·디젤·LPG', label: '가솔린·디젤·LPG (취득세 감면 없음)', note: '일반 내연기관 — 취득세 감면 없음' },
    { id: 'hybrid', short: '하이브리드', label: '하이브리드 (취득세 감면 없음 · 공채 지역별 감면)', note: '취득세 감면은 2024.12.31 종료 — 2025년부터 없음' },
    { id: 'ev', short: '전기', label: '전기 (취득세 140만 원 감면 · 2026.12.31까지)', note: '지방세특례제한법 제66조 제4항 — 2026.12.31 취득분까지 140만 원 감면' },
    { id: 'hydrogen', short: '수소', label: '수소 (취득세 140만 원 감면 · 2027.12.31까지)', note: '지방세특례제한법 제66조 제5항 — 2027.12.31까지 140만 원 감면 · 수소 화물차 50% 경감(2028.12.31까지)' }
  ];

  var DEAL_TYPES = [
    { id: 'new', short: '신차 신규등록', label: '신차 신규등록 (출고가 ÷ 1.1 = 과세표준)' },
    { id: 'used', short: '중고차 이전등록', label: '중고차 이전등록 (실거래가·시가표준액 중 큰 금액)' },
    { id: 'cancel', short: '말소·폐차 참고', label: '말소·폐차·승계 참고 (취득세 없음 · 등록면허세 15,000원)' }
  ];

  var EV_SIZES = [
    { id: 'small', short: '소형', label: '소형 (9%)', rate: 0.09 },
    { id: 'mid', short: '중형', label: '중형 (12%)', rate: 0.12 },
    { id: 'large', short: '대형', label: '대형 (20%)', rate: 0.20 },
    { id: 'mpv', short: '다목적형', label: '다목적형 (5%)', rate: 0.05 }
  ];

  var REGIONS = [
    { id: 'seoul', name: '서울', bondName: '서울 도시철도공채',
      note: '신규 중형 12%·대형 20% · 1,000~1,600cc 미만 면제(2028.12.31까지) · 이전 6% · 전기·수소 250만·하이브리드 140만 감면(2026.12.31까지)' },
    { id: 'gyeonggi', name: '경기', bondName: '경기도 지역개발채권',
      note: '신규 1,600cc 초과 8%·2,000cc 초과 12% · 이전 4%·6% · 1,600cc 이하 면제 · 전기·수소 면제' },
    { id: 'incheon', name: '인천', bondName: '인천 지역개발채권',
      note: '신규 1,600~2,000cc 미만 면제(2026.12.31까지)·2,000cc 이상 5% · 이전 3%·5%' },
    { id: 'busan', name: '부산', bondName: '부산 도시철도채권',
      note: '신규 비사업용 승용 전부 면제(2026.12.31까지) · 이전 중형·대형 4% · 친환경차 면제(2026.12.31까지)' },
    { id: 'daegu', name: '대구', bondName: '대구 도시철도채권',
      note: '2,000cc 이상 5% · 나머지 신규·이전 면제(2029.12.31까지) · 하이브리드 면제' },
    { id: 'gwangju', name: '광주·전남', bondName: '전남광주통합특별시 지역개발채권',
      note: '신규 1,600cc 초과 4%·2,000cc 초과 5% · 이전 3%·5% · 하이브리드 150만 원 감면 · 전기 면제' },
    { id: 'daejeon', name: '대전', bondName: '대전 지역개발채권',
      note: '신규 1,600~2,000cc 미만 4%·2,000cc 이상 5% · 이전 4%·5% · 하이브리드 150만 원 감면 · 전기 면제' },
    { id: 'ulsan', name: '울산', bondName: '울산 지역개발채권',
      note: '신규 1,600~2,000cc 미만 8%·2,000cc 이상 12% · 이전 4%·6% · 하이브리드 감면 없음 · 전기 면제' },
    { id: 'other', name: '기타 지방', bondName: '지역개발채권 (기타 지자체)',
      note: '1,600~2,000cc 미만 4%·2,000cc 이상 5% 유형 기준 — 강원·충북·세종 8%·12%, 경북 4%·8% 등 지자체별 상이(직접 입력 가능)' }
  ];

  var PLATES = [
    { id: 'none', short: '유지(변경 없음)', label: '유지 — 번호 변경 없음 (0원)', amount: 0 },
    { id: 'general', short: '일반', label: '일반 번호판 (7,500원)', amount: 7500 },
    { id: 'large', short: '대형', label: '대형 번호판 (9,000원)', amount: 9000 },
    { id: 'film', short: '필름식', label: '필름식 번호판 (21,000원)', amount: 21000 },
    { id: 'ev', short: '전기차', label: '전기차 번호판 (21,700원)', amount: 21700 }
  ];

  /* 지역별 공채 매입률 — 비사업용 승용 6인승 이하 일반형, 배기량 구간 low(<1,600)·mid(1,600~2,000)·high(2,000+) */
  var BOND_RATES = {
    seoul:    { new: { tiny: 0, low: 0, mid: 0.12, high: 0.20 }, used: { tiny: 0, low: 0, mid: 0.06, high: 0.06 } },
    gyeonggi: { new: { tiny: 0, low: 0, mid: 0.08, high: 0.12 }, used: { tiny: 0, low: 0, mid: 0.04, high: 0.06 } },
    incheon:  { new: { tiny: 0, low: 0, mid: 0,    high: 0.05 }, used: { tiny: 0, low: 0, mid: 0.03, high: 0.05 } },
    busan:    { new: { tiny: 0, low: 0, mid: 0,    high: 0 },    used: { tiny: 0, low: 0, mid: 0.04, high: 0.04 } },
    daegu:    { new: { tiny: 0, low: 0, mid: 0,    high: 0.05 }, used: { tiny: 0, low: 0, mid: 0,    high: 0.05 } },
    gwangju:  { new: { tiny: 0, low: 0, mid: 0.04, high: 0.05 }, used: { tiny: 0, low: 0, mid: 0.03, high: 0.05 } },
    daejeon:  { new: { tiny: 0, low: 0, mid: 0.04, high: 0.05 }, used: { tiny: 0, low: 0, mid: 0.04, high: 0.05 } },
    ulsan:    { new: { tiny: 0, low: 0, mid: 0.08, high: 0.12 }, used: { tiny: 0, low: 0, mid: 0.04, high: 0.06 } },
    other:    { new: { tiny: 0, low: 0, mid: 0.04, high: 0.05 }, used: { tiny: 0, low: 0, mid: 0.03, high: 0.05 } }
  };

  /* 요율 기준표 행 (화면 표 · 테스트용) */
  var TAX_ROWS = [
    { id: 'passenger', kind: '차종', name: '비영업용 승용', rate: '7%', exemption: '없음', note: '지방세법 제12조 제1항 제2호 가목' },
    { id: 'light', kind: '차종', name: '경형 승용(경차)', rate: '4%', exemption: '취득세액 75만 원 공제', note: '지방세특례제한법 제67조 · 2027.12.31까지 · 1년 내 영업용 사용 시 추징' },
    { id: 'van', kind: '차종', name: '비영업용 승합', rate: '5%', exemption: '없음', note: '지방세법 제12조 제1항 제2호 다목 1)' },
    { id: 'truck', kind: '차종', name: '비영업용 화물·특수', rate: '5%', exemption: '없음', note: '지방세법 제12조 제1항 제2호 다목 1) · 수소 화물차 50% 경감' },
    { id: 'business', kind: '차종', name: '영업용', rate: '4%', exemption: '없음', note: '지방세법 제12조 제1항 제2호 다목 2)' },
    { id: 'ev', kind: '친환경', name: '전기차', rate: '7% (승용)', exemption: '140만 원 공제', note: '지방세특례제한법 제66조 제4항 · 2026.12.31 취득분까지' },
    { id: 'hydrogen', kind: '친환경', name: '수소차', rate: '7% (승용)', exemption: '140만 원 공제', note: '지방세특례제한법 제66조 제5항 · 2027.12.31까지 · 수소 화물차 50% 경감(2028.12.31까지)' },
    { id: 'hybrid', kind: '친환경', name: '하이브리드', rate: '7% (승용)', exemption: '없음', note: '제66조 제3항 감면은 2024.12.31 종료 — 2025년부터 감면 없음' }
  ];

  var BOND_ROWS = [
    { id: 'seoul', region: '서울', bond: '도시철도공채', newRate: '1,000~1,600cc 미만 면제(2028.12.31까지) · 1,600~2,000cc 미만 12% · 2,000cc 이상 20%', usedRate: '6% (1,000~1,600cc 미만 면제)', note: '전기·수소 규격별 9·12·20%·다목적 5% (250만 감면) · 하이브리드 140만 감면 — 2026.12.31까지' },
    { id: 'gyeonggi', region: '경기', bond: '지역개발채권', newRate: '1,600cc 초과~2,000cc 이하 8% · 2,000cc 초과 12%', usedRate: '4% · 6%', note: '1,600cc 이하 매입 대상 아님 · 전기·수소 면제' },
    { id: 'incheon', region: '인천', bond: '지역개발채권', newRate: '1,600~2,000cc 미만 면제(2026.12.31까지) · 2,000cc 이상 5%', usedRate: '3% · 5%', note: '전기·수소·하이브리드 신규 면제(2026.12.31까지)' },
    { id: 'busan', region: '부산', bond: '도시철도채권', newRate: '신규 비사업용 승용 전부 면제(2026.12.31까지)', usedRate: '중형·대형 4%', note: '전기·하이브리드·수소 면제(2026.12.31까지)' },
    { id: 'daegu', region: '대구', bond: '도시철도채권', newRate: '2,000cc 이상 5% · 나머지 면제(2029.12.31까지)', usedRate: '2,000cc 이상 5% · 나머지 면제', note: '하이브리드 면제' },
    { id: 'gwangju', region: '광주·전남', bond: '지역개발채권', newRate: '1,600cc 초과~2,000cc 이하 4% · 2,000cc 초과 5%', usedRate: '3% · 5%', note: '하이브리드 150만 원 감면 · 전기 면제' },
    { id: 'daejeon', region: '대전', bond: '지역개발채권', newRate: '1,600~2,000cc 미만 4% · 2,000cc 이상 5%', usedRate: '4% · 5%', note: '하이브리드 150만 원 감면 · 전기 면제' },
    { id: 'ulsan', region: '울산', bond: '지역개발채권', newRate: '1,600~2,000cc 미만 8% · 2,000cc 이상 12%', usedRate: '4% · 6%', note: '하이브리드 감면 없음 · 전기 면제' },
    { id: 'other', region: '기타 지방', bond: '지역개발채권', newRate: '1,600~2,000cc 미만 4% · 2,000cc 이상 5% (지자체별 상이)', usedRate: '3% · 5%', note: '강원·충북·세종 8·12% · 경북 4·8% — 조례 확인 · 매입률 직접 입력 가능' }
  ];

  var PRESETS = [
    { id: 'fair', label: '중고 준중형 승용 2,000만', sub: '적정 · 표준의 98.3%',
      note: '중고 비영업용 승용 1,998cc · 경기 2,000만 원 → 과세표준 20,000,000원 × 7% = 취득세 1,400,000원 · 공채 4%(800,000원) × 할인율 10% = 80,000원 · 인지·증지 4,000원 · 상사 매도비 300,000원 + 성능보험료 100,000원 + 대행료 100,000원 → 표준 실비용 1,984,000원 · 제시 1,950,000원 → 98.3% 적정',
      input: { name: '중고 준중형 승용 2,000만 (적정)', dealType: 'used', vehicleType: 'passenger', fuel: 'gas', region: 'gyeonggi',
        cc: 1998, price: 20000000, stdValue: 0, priceMode: 'excluded', evSize: 'mid', bondMode: 'sell', discountPct: 10,
        bondFaceOverride: '', plateType: 'none', stampFee: 1000, dealerFee: 300000, warrantyFee: 100000, agencyFee: 100000,
        quoteTotal: 1950000 } },
    { id: 'caution', label: '신차 전기차 4,500만', sub: '주의 · 표준의 106.5%',
      note: '신차 전기 승용 출고가 4,500만 원(부가세 포함) → 과세표준 40,909,090원 × 7% = 2,863,630원 − 전기차 감면 1,400,000원 = 취득세 1,463,630원 · 서울 공채 중형 12%(4,905,000원) − 250만 감면 = 2,405,000원 × 할인율 10% = 240,500원 · 인지·증지·전기차 번호판 26,700원 + 대행료 100,000원 → 표준 1,830,830원 · 제시 1,950,000원 → 106.5% 주의',
      input: { name: '신차 전기차 4,500만 (주의)', dealType: 'new', vehicleType: 'passenger', fuel: 'ev', region: 'seoul',
        cc: 0, price: 45000000, stdValue: 0, priceMode: 'included', evSize: 'mid', bondMode: 'sell', discountPct: 10,
        bondFaceOverride: '', plateType: 'ev', stampFee: 2000, dealerFee: 0, warrantyFee: 0, agencyFee: 100000,
        quoteTotal: 1950000 } },
    { id: 'over', label: '중고 대형 승용 3,500만', sub: '과다청구 의심 · 표준의 132.7%',
      note: '중고 비영업용 승용 2,497cc · 서울 3,500만 원 → 과세표준 35,000,000원 × 7% = 취득세 2,450,000원 · 서울 이전 공채 6%(2,100,000원) × 할인율 10% = 210,000원 · 인지·증지 4,000원 · 상사 매도비·성능보험료·대행료 500,000원 → 표준 실비용 3,164,000원 · 제시 4,200,000원 → 132.7% 과다청구 의심',
      input: { name: '중고 대형 승용 3,500만 (과다청구 의심)', dealType: 'used', vehicleType: 'passenger', fuel: 'gas', region: 'seoul',
        cc: 2497, price: 35000000, stdValue: 0, priceMode: 'excluded', evSize: 'mid', bondMode: 'sell', discountPct: 10,
        bondFaceOverride: '', plateType: 'none', stampFee: 1000, dealerFee: 300000, warrantyFee: 100000, agencyFee: 100000,
        quoteTotal: 4200000 } }
  ];

  /* ── 유틸 ── */
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v == null) return 0;
    var s = String(v).replace(/[^0-9+\-.]/g, '');
    if (s === '' || s === '-' || s === '+' || s === '.') return 0;
    var n = Number(s);
    return isFinite(n) ? n : 0;
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function round(v) { return Math.round(v + (v >= 0 ? 1e-9 : -1e-9)); }
  function round1(v) { return Math.round((v + (v >= 0 ? 1e-9 : -1e-9)) * 10) / 10; }
  function floor(v) { return Math.floor(v + 1e-9); }
  function floor10(v) { return Math.floor((v + 1e-9) / 10) * 10; }
  function floorUnit(v, unit) { return Math.floor((v + 1e-9) / unit) * unit; }
  function fmt(v) {
    var n = round(Number(v) || 0);
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function fmtDec(v, d) {
    var n = Number(v) || 0;
    var s = n.toFixed(d == null ? 1 : d);
    var parts = s.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts.join('.');
  }
  function pct(v, d) {
    if (!isFinite(v)) return '—';
    return fmtDec(v * 100, d == null ? 1 : d) + '%';
  }
  function signed(v) {
    var n = round(Number(v) || 0);
    return (n > 0 ? '+' : '') + fmt(n);
  }
  function todayISO() {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function byId(list, id, fallback) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return fallback === undefined ? list[0] : fallback;
  }
  function vehicleById(id) { return byId(VEHICLE_TYPES, id, VEHICLE_TYPES[0]); }
  function fuelById(id) { return byId(FUELS, id, FUELS[0]); }
  function dealById(id) { return byId(DEAL_TYPES, id, DEAL_TYPES[0]); }
  function regionById(id) { return byId(REGIONS, id, REGIONS[0]); }
  function plateById(id) { return byId(PLATES, id, PLATES[0]); }
  function evSizeById(id) { return byId(EV_SIZES, id, EV_SIZES[1]); }
  function presetById(id) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) return PRESETS[i];
    return null;
  }
  function presetInput(id) {
    var p = presetById(id) || PRESETS[0];
    var o = {};
    Object.keys(p.input).forEach(function (k) { o[k] = p.input[k]; });
    return o;
  }

  /* ── 배기량 구간 ── */
  function ccBand(regionId, cc) {
    var c = Math.max(0, num(cc));
    if (!(c > 0)) return 'mid'; /* 배기량 미입력(전기차 등) — 중형 구간 기준으로 계산 */
    if (c < 1000) return 'tiny';
    var over = (regionId === 'gyeonggi' || regionId === 'gwangju'); /* 조례가 "초과" 기준 */
    if (over) {
      if (c > 2000) return 'high';
      if (c > 1600) return 'mid';
      return 'low';
    }
    if (c >= 2000) return 'high';
    if (c >= 1600) return 'mid';
    return 'low';
  }

  /* ── 취득세 감면 (가장 유리한 한 가지만) ── */
  function exemptionFor(inp, grossTax, today) {
    var best = { amount: 0, kind: 'none', label: '', note: '' };
    if (!(grossTax > 0)) return best;
    var consider = function (amount, kind, label, note) {
      if (amount > best.amount + EPS) best = { amount: amount, kind: kind, label: label, note: note };
    };
    if (inp.vehicleType === 'light' && today <= LIGHT_TAX_END) {
      consider(Math.min(grossTax, LIGHT_TAX_LIMIT), 'light', '경차 취득세 감면 750,000원',
        '취득세액 75만 원 이하 면제·초과 시 75만 원 공제 (지방세특례제한법 제67조 · 2027.12.31까지) · 취득일부터 1년 이내 영업용 사용 시 추징');
    }
    if (inp.fuel === 'ev' && today <= EV_TAX_END) {
      consider(Math.min(grossTax, ECO_TAX_LIMIT), 'ev', '전기차 취득세 감면 1,400,000원',
        '취득세액 140만 원 이하 면제·초과 시 140만 원 공제 (지방세특례제한법 제66조 제4항 · 2026.12.31 취득분까지)');
    }
    if (inp.fuel === 'hydrogen') {
      if (inp.vehicleType === 'truck' && today <= HYDROGEN_TRUCK_END) {
        consider(floor10(grossTax * 0.5), 'hydrogenTruck', '수소 화물차 취득세 50% 경감',
          '지방세특례제한법 제66조 제6항 · 2028.12.31까지');
      } else if (today <= HYDROGEN_TAX_END) {
        consider(Math.min(grossTax, ECO_TAX_LIMIT), 'hydrogen', '수소차 취득세 감면 1,400,000원',
          '취득세액 140만 원 이하 면제·초과 시 140만 원 공제 (지방세특례제한법 제66조 제5항 · 2027.12.31까지)');
      }
    }
    return best;
  }

  /* ── 공채 자동 계산 ── */
  function bondAuto(inp, taxable, today) {
    var region = regionById(inp.region);
    var vt = inp.vehicleType, fuel = inp.fuel;
    var out = { applicable: true, exempt: false, reason: '', rate: 0, band: '', bandLabel: '', face: 0, baseFace: 0, deduction: 0, deductionLabel: '' };
    var exempt = function (reason) { out.applicable = false; out.exempt = true; out.reason = reason; out.face = 0; out.baseFace = 0; return out; };

    if (!(taxable > 0)) return exempt('과세표준이 없어 공채 매입액 0원');
    if (vt === 'light' || (vt === 'passenger' && inp.cc > 0 && inp.cc < 1000)) {
      return exempt('경형자동차 — 채권 매입 대상 아님 (도시철도법 제21조 제1항 제2호 단서 · 시행령 별표 2)');
    }
    if (vt === 'van' || vt === 'truck' || vt === 'business') {
      out.applicable = false; out.exempt = true; out.autoSkipped = true;
      out.reason = (vt === 'business' ? '영업용' : (vt === 'van' ? '승합' : '화물·특수')) +
        ' — 지자체별 정액·별도 기준(예: 서울 영업용 승용 3%, 승합·화물 시행령 정액표)이라 자동 계산에서 제외했습니다. 공채 매입액을 직접 입력하면 반영됩니다';
      return out;
    }

    /* 전기·수소 */
    if (fuel === 'ev' || fuel === 'hydrogen') {
      if (inp.region === 'seoul') {
        var rate = inp.dealType === 'used' ? 0.06 : evSizeById(inp.evSize).rate;
        out.rate = rate; out.band = 'ev';
        out.bandLabel = inp.dealType === 'used' ? '전기·수소 이전등록 6%' : ('전기·수소 ' + evSizeById(inp.evSize).short + ' ' + fmtDec(rate * 100, 0) + '%');
        out.baseFace = floorUnit(taxable * rate, BOND_UNIT);
        out.face = out.baseFace;
        if (today <= SEOUL_ECO_BOND_END) {
          out.deduction = Math.min(out.face, SEOUL_ECO_BOND_LIMIT);
          out.deductionLabel = '전기·수소차 공채 매입 감면 250만 원 (2026.12.31 등록분까지)';
        }
        out.face -= out.deduction;
        return out;
      }
      if (inp.region === 'busan' && today <= BUSAN_NEW_BOND_END) {
        return exempt('부산 — 비사업용 승용 신규등록 및 친환경차 등록 매입 면제 (2026.12.31까지, 조례 제3조)');
      }
      if (inp.region === 'incheon') {
        if (inp.dealType === 'new' && today <= INCHEON_NEW_BOND_END) return exempt('인천 — 전기·수소차 신규등록 매입 면제 (2026.12.31까지, 시 고시)');
        if (inp.dealType === 'used') {
          var r2 = inp.evSize === 'large' ? 0.05 : 0.03;
          out.rate = r2; out.band = 'ev'; out.bandLabel = '전기·수소 이전등록 ' + fmtDec(r2 * 100, 0) + '%';
          out.baseFace = floorUnit(taxable * r2, BOND_UNIT);
          out.face = out.baseFace;
          if (today <= INCHEON_NEW_BOND_END) {
            out.deduction = Math.min(out.face, SEOUL_ECO_BOND_LIMIT);
            out.deductionLabel = '전기·수소차 공채 매입 감면 250만 원 (2026.12.31까지)';
          }
          out.face -= out.deduction;
          return out;
        }
      }
      if (inp.region === 'daegu') return exempt('대구 — 전기·수소차 등록 매입 면제 (2029.12.31까지)');
      return exempt(region.name + ' — 전기·수소차는 채권 매입 대상 아님(지역개발채권은 배기량 기준)' + (inp.region === 'gyeonggi' ? ' · 경기 전기·수소 신규·이전 면제' : ''));
    }

    /* 하이브리드 면제 지역 */
    if (fuel === 'hybrid') {
      if (inp.region === 'busan' && today <= BUSAN_NEW_BOND_END) return exempt('부산 — 하이브리드차 등록 매입 면제 (2026.12.31까지)');
      if (inp.region === 'daegu') return exempt('대구 — 하이브리드차 등록 매입 면제 (2029.12.31까지)');
      if (inp.region === 'incheon' && inp.dealType === 'new' && today <= INCHEON_NEW_BOND_END) return exempt('인천 — 하이브리드차 신규등록 매입 면제 (2026.12.31까지, 시 고시)');
    }

    var band = ccBand(inp.region, inp.cc);
    if (band === 'tiny' || band === 'low') {
      if (band === 'tiny') return exempt('경형(1,000cc 미만) — 채권 매입 대상 아님');
      if (inp.region === 'seoul') return exempt('서울 — 비사업용 승용 1,000~1,600cc 미만 신규·이전 매입 면제 (' + SEOUL_SMALL_END + '까지, 조례 제3조 제1항 제4호)');
      return exempt(region.name + ' — 1,600cc 이하(초과) 비사업용 승용 매입 대상 아님' + (inp.region === 'daegu' ? ' · 대구 2,000cc 미만 면제(2029.12.31까지)' : ''));
    }

    var rates = BOND_RATES[inp.region][inp.dealType === 'used' ? 'used' : 'new'];
    var r = rates[band];
    out.rate = r; out.band = band; out.bandLabel = band === 'high' ? '2,000cc 이상' : '1,600~2,000cc';
    if (!(r > 0)) {
      if (inp.region === 'incheon' && inp.dealType === 'new') return exempt('인천 — 1,600~2,000cc 미만 신규등록 매입 면제 (2026.12.31까지, 시 고시)');
      if (inp.region === 'busan' && inp.dealType === 'new') return exempt('부산 — 비사업용 승용 신규등록 매입 면제 (2026.12.31까지, 조례 제3조 제3항)');
      if (inp.region === 'daegu') return exempt('대구 — 2,000cc 미만 신규·이전 매입 면제 (' + DAEGU_EXEMPT_END + '까지)');
      return exempt(region.name + ' — 해당 배기량 채권 매입 면제/대상 아님');
    }
    out.baseFace = floorUnit(taxable * r, BOND_UNIT);
    out.face = out.baseFace;
    if (fuel === 'hybrid') {
      if (inp.region === 'seoul' && today <= SEOUL_HYBRID_BOND_END) {
        out.deduction = Math.min(out.face, SEOUL_HYBRID_BOND_LIMIT);
        out.deductionLabel = '하이브리드차 공채 매입 감면 140만 원 (2026.12.31 등록분까지)';
      } else if (inp.region === 'gwangju' || inp.region === 'daejeon') {
        out.deduction = Math.min(out.face, REGION_HYBRID_BOND_LIMIT);
        out.deductionLabel = '하이브리드차 공채 매입 감면 150만 원 (지역 조례)';
      }
      out.face -= out.deduction;
    }
    return out;
  }

  /* ── 정규화 ── */
  function normalize(input) {
    var d = input || {};
    var flags = { clamped: [] };
    var t = function (x) { return String(x == null ? '' : x).trim(); };
    var cl = function (v, lo, hi, name) {
      var n = num(v);
      if (!isFinite(n)) n = 0;
      if (n < lo) { n = lo; flags.clamped.push(name); }
      if (n > hi) { n = hi; flags.clamped.push(name); }
      return n;
    };
    var dealType = t(d.dealType) || 'new';
    if (!/^(new|used|cancel)$/.test(dealType)) { dealType = 'new'; flags.clamped.push('dealType'); }
    var vehicleType = t(d.vehicleType) || 'passenger';
    if (!/^(passenger|light|van|truck|business)$/.test(vehicleType)) { vehicleType = 'passenger'; flags.clamped.push('vehicleType'); }
    var fuel = t(d.fuel) || 'gas';
    if (!/^(gas|hybrid|ev|hydrogen)$/.test(fuel)) { fuel = 'gas'; flags.clamped.push('fuel'); }
    var region = t(d.region) || 'seoul';
    if (!BOND_RATES[region]) { region = 'seoul'; flags.clamped.push('region'); }
    var evSize = t(d.evSize) || 'mid';
    if (!/^(small|mid|large|mpv)$/.test(evSize)) { evSize = 'mid'; flags.clamped.push('evSize'); }
    var priceMode = t(d.priceMode) || 'included';
    if (!/^(included|excluded)$/.test(priceMode)) { priceMode = 'included'; flags.clamped.push('priceMode'); }
    var bondMode = t(d.bondMode) || 'sell';
    if (!/^(sell|hold)$/.test(bondMode)) { bondMode = 'sell'; flags.clamped.push('bondMode'); }
    var plateType = t(d.plateType);
    var plateIds = PLATES.map(function (p) { return p.id; });
    if (plateType === '') plateType = (dealType === 'used' || dealType === 'cancel') ? 'none' : 'general';
    if (plateIds.indexOf(plateType) < 0) { plateType = (dealType === 'used' || dealType === 'cancel') ? 'none' : 'general'; flags.clamped.push('plateType'); }
    var defaultStamp = dealType === 'new' ? STAMP_NEW : (dealType === 'used' ? STAMP_USED : STAMP_CANCEL);
    var stampRaw = (d.stampFee === '' || d.stampFee == null) ? defaultStamp : d.stampFee;
    var discountRaw = (d.discountPct === '' || d.discountPct == null) ? DEFAULT_DISCOUNT_PCT : d.discountPct;
    var overrideRaw = (d.bondFaceOverride === '' || d.bondFaceOverride == null) ? null : d.bondFaceOverride;
    var out = {
      preset: d.preset || null,
      today: t(d.today) || todayISO(),
      name: t(d.name).slice(0, 60) || '차량',
      dealType: dealType,
      vehicleType: vehicleType,
      fuel: fuel,
      region: region,
      evSize: evSize,
      cc: cl(d.cc, 0, MAX_CC, 'cc'),
      price: cl(d.price, 0, MAX_PRICE, 'price'),
      stdValue: cl(d.stdValue, 0, MAX_PRICE, 'stdValue'),
      priceMode: priceMode,
      bondMode: bondMode,
      discountPct: cl(discountRaw, 0, 100, 'discountPct'),
      bondFaceOverride: overrideRaw == null ? null : cl(overrideRaw, 0, MAX_PRICE, 'bondFaceOverride'),
      plateType: plateType,
      stampFee: cl(stampRaw, 0, MAX_FEE, 'stampFee'),
      dealerFee: cl(d.dealerFee, 0, MAX_FEE, 'dealerFee'),
      warrantyFee: cl(d.warrantyFee, 0, MAX_FEE, 'warrantyFee'),
      agencyFee: cl(d.agencyFee, 0, MAX_FEE, 'agencyFee'),
      quoteTotal: cl(d.quoteTotal, 0, MAX_QUOTE, 'quoteTotal')
    };
    out.flags = flags;
    return out;
  }

  /* ── 핵심 계산 ── */
  function compute(input) {
    var inp = normalize(input);
    var vt = vehicleById(inp.vehicleType);
    var fuel = fuelById(inp.fuel);
    var deal = dealById(inp.dealType);
    var region = regionById(inp.region);
    var plate = plateById(inp.plateType);
    var evSize = evSizeById(inp.evSize);
    var isCancel = inp.dealType === 'cancel';

    /* 1. 과세표준 */
    var taxable = 0, priceIncl = 0;
    if (inp.dealType === 'new') {
      if (inp.priceMode === 'included') { taxable = floor(inp.price / VAT_DIVISOR); priceIncl = inp.price; }
      else { taxable = inp.price; priceIncl = round(inp.price * VAT_DIVISOR); }
    } else if (inp.dealType === 'used') {
      taxable = Math.max(inp.price, inp.stdValue);
      priceIncl = inp.price;
    }

    /* 2. 취득세 */
    var taxRate = TAX_RATES[inp.vehicleType];
    var grossTax = (!isCancel && taxable > 0) ? floor10(taxable * taxRate) : 0;
    var ex = isCancel ? { amount: 0, kind: 'none', label: '', note: '' } : exemptionFor(inp, grossTax, inp.today);
    var tax = Math.max(0, grossTax - ex.amount);
    var effectiveRate = taxable > 0 ? tax / taxable : 0;

    /* 3. 공채 */
    var bond;
    if (isCancel) {
      bond = { applicable: false, exempt: true, reason: '말소·폐차 — 공채 매입 없음', rate: 0, ratePct: 0, band: '', bandLabel: '—',
        face: 0, baseFace: 0, deduction: 0, deductionLabel: '', overridden: false, bondName: region.bondName, regionName: region.name };
    } else if (inp.bondFaceOverride != null) {
      var faceO = inp.bondFaceOverride;
      bond = { applicable: faceO > 0, exempt: faceO <= 0, reason: faceO <= 0 ? '공채 매입액 0원 직접 입력' : '', rate: 0, ratePct: 0, band: 'manual', bandLabel: '직접 입력',
        face: faceO, baseFace: faceO, deduction: 0, deductionLabel: '', overridden: true, bondName: region.bondName, regionName: region.name };
    } else {
      var b = bondAuto(inp, taxable, inp.today);
      bond = { applicable: b.applicable, exempt: b.exempt, reason: b.reason, rate: b.rate, ratePct: b.rate * 100, band: b.band, bandLabel: b.bandLabel,
        face: b.face, baseFace: b.baseFace, deduction: b.deduction, deductionLabel: b.deductionLabel, overridden: false, bondName: region.bondName, regionName: region.name };
      if (bond.applicable && bond.face <= 0 && bond.deduction > 0) { bond.exempt = true; bond.applicable = false; bond.reason = '공채 매입 감면으로 매입액 0원'; }
      if (bond.applicable && bond.face <= 0) { bond.exempt = true; bond.applicable = false; bond.reason = bond.reason || '매입액 0원'; }
    }
    bond.cost = (bond.applicable && bond.face > 0 && inp.bondMode === 'sell') ? round(bond.face * inp.discountPct / 100) : 0;
    bond.hold = inp.bondMode === 'hold' && bond.applicable && bond.face > 0;

    /* 4. 등록 실비·매매대행 비용 */
    var inji = isCancel ? 0 : INJI_FEE;
    var stamp = inp.stampFee;
    var plateAmt = isCancel ? 0 : plate.amount;
    var licenseFee = 0;
    if (isCancel) licenseFee = CANCEL_LICENSE_FEE;
    else if (inp.dealType === 'used' && inp.plateType !== 'none') licenseFee = LICENSE_CHANGE_FEE;
    var dealerFee = isCancel ? 0 : inp.dealerFee;
    var warrantyFee = isCancel ? 0 : inp.warrantyFee;
    var agencyFee = inp.agencyFee;
    var legalFees = inji + stamp + plateAmt + licenseFee;
    var serviceFees = dealerFee + warrantyFee + agencyFee;
    var standard = tax + bond.cost + legalFees + serviceFees;
    var quoteTotal = inp.quoteTotal;
    var ratio = standard > 0 ? quoteTotal / standard : 0;
    var diff = quoteTotal - standard;
    var diffPct = standard > 0 ? diff / standard * 100 : 0;

    var items = [
      { key: 'tax', group: '세금', label: '취득세', amount: tax, note: isCancel ? '말소 — 취득세 없음' : (taxable > 0 ? ('과세표준 ' + fmt(taxable) + '원 × ' + fmtDec(taxRate * 100, 0) + '% − 감면 ' + fmt(ex.amount) + '원') : '과세표준을 입력하세요') },
      { key: 'bond', group: '공채', label: '공채 즉시 매도 할인 부담', amount: bond.cost, note: bond.exempt ? (bond.reason || '매입 면제') : (bond.hold ? ('만기 보유 — 부담 0원 (매입액 ' + fmt(bond.face) + '원)') : ('매입액 ' + fmt(bond.face) + '원 × 할인율 ' + fmtDec(inp.discountPct, 1) + '%')) },
      { key: 'inji', group: '등록 실비', label: '수입인지', amount: inji, note: isCancel ? '말소 — 0원' : '고정 3,000원' },
      { key: 'stamp', group: '등록 실비', label: '증지대(등록 수수료)', amount: stamp, note: inp.dealType === 'new' ? '신규 2,000원 · 타 시·도 2,500원' : (isCancel ? '말소 수수료 1,000원' : '이전 1,000원 · 타 시·도 1,500원') },
      { key: 'plate', group: '등록 실비', label: '번호판대', amount: plateAmt, note: isCancel ? '말소 — 0원' : plate.label },
      { key: 'license', group: '등록 실비', label: '등록면허세(번호 변경·말소)', amount: licenseFee, note: isCancel ? '말소 등록면허세 15,000원 (지방세법 제28조 제1항 제3호 라목)' : (licenseFee > 0 ? '번호 변경 시 건당 15,000원 · 취득세에 등록세 통합(2011~)이라 취득 시 별도 없음' : '번호 유지 — 0원') },
      { key: 'dealer', group: '매매·대행', label: '상사 매도비(관리비용)', amount: dealerFee, note: dealerFee > 0 ? '업계 평균 약 30만 원 · 상사·지역마다 다름' : '없음 (직거래 등)' },
      { key: 'warranty', group: '매매·대행', label: '성능·상태점검 책임보험료', amount: warrantyFee, note: warrantyFee > 0 ? '매매업자 의무 가입 · 차종·연식·주행거리별 차이' : '없음' },
      { key: 'agency', group: '매매·대행', label: '등록대행료', amount: agencyFee, note: agencyFee > 0 ? '직접 등록 시 0원 · 딜러·행정사 3~15만 원 사례' : '없음 (직접 등록)' }
    ];

    var m = {
      name: inp.name,
      dealType: inp.dealType, dealShort: deal.short, dealLabel: deal.label,
      vehicleType: inp.vehicleType, vehicleShort: vt.short, vehicleLabel: vt.label, vehicleNote: vt.note,
      fuel: inp.fuel, fuelShort: fuel.short, fuelLabel: fuel.label, fuelNote: fuel.note,
      region: inp.region, regionName: region.name, bondName: region.bondName, regionNote: region.note,
      cc: inp.cc,
      evSize: inp.evSize, evSizeShort: evSize.short,
      price: inp.price, priceIncl: priceIncl, stdValue: inp.stdValue,
      priceMode: inp.priceMode,
      taxable: taxable, hasTaxable: taxable > 0 && !isCancel,
      taxRate: taxRate, taxRatePct: taxRate * 100, grossTax: grossTax,
      exemptionKind: ex.kind, exemptionAmount: ex.amount, exemptionLabel: ex.label || '', exemptionNote: ex.note || '',
      tax: tax, effectiveRate: effectiveRate, effectiveRatePct: effectiveRate * 100,
      bondApplicable: bond.applicable, bondExempt: bond.exempt, bondReason: bond.reason || '',
      bondRate: bond.rate, bondRatePct: bond.ratePct, bondBand: bond.band, bondBandLabel: bond.bandLabel,
      bondFace: bond.face, bondBaseFace: bond.baseFace, bondDeduction: bond.deduction, bondDeductionLabel: bond.deductionLabel,
      bondOverridden: bond.overridden, bondHold: bond.hold, bondMode: inp.bondMode,
      discountPct: inp.discountPct, bondCost: bond.cost,
      inji: inji, stamp: stamp, plateType: inp.plateType, plateShort: plate.short, plateLabel: plate.label, plateAmt: plateAmt,
      licenseFee: licenseFee, dealerFee: dealerFee, warrantyFee: warrantyFee, agencyFee: agencyFee,
      legalFees: legalFees, serviceFees: serviceFees,
      standard: standard, quoteTotal: quoteTotal,
      ratio: ratio, ratioPct: ratio * 100, diff: diff, diffPct: diffPct,
      cancel: isCancel, cancelStandard: CANCEL_STANDARD,
      today: inp.today
    };

    var flags = {
      hasTaxable: m.hasTaxable,
      hasQuote: quoteTotal > 0,
      good: quoteTotal > 0 && standard > 0 && ratio <= RATIO_GOOD + EPS,
      caution: quoteTotal > 0 && standard > 0 && ratio > RATIO_GOOD + EPS && ratio <= RATIO_WARN + EPS,
      over: quoteTotal > 0 && standard > 0 && ratio > RATIO_WARN + EPS,
      lowQuote: quoteTotal > 0 && standard > 0 && ratio < 0.90 - EPS,
      cancel: isCancel,
      newCar: inp.dealType === 'new',
      used: inp.dealType === 'used',
      priceIncluded: inp.dealType === 'new' && inp.priceMode === 'included',
      lightExempt: ex.kind === 'light',
      evExempt: ex.kind === 'ev',
      hydrogenExempt: ex.kind === 'hydrogen' || ex.kind === 'hydrogenTruck',
      hybridFuel: inp.fuel === 'hybrid',
      evExpired: inp.fuel === 'ev' && inp.today > EV_TAX_END,
      bondExempt: !!bond.exempt,
      bondHold: !!bond.hold,
      bondSell: inp.bondMode === 'sell',
      bondOverridden: !!bond.overridden,
      bondDeducted: bond.deduction > 0,
      plateChanged: !isCancel && inp.dealType === 'used' && inp.plateType !== 'none',
      hasDealer: dealerFee > 0,
      hasWarranty: warrantyFee > 0,
      hasAgency: agencyFee > 0,
      hasService: serviceFees > 0,
      clamped: inp.flags.clamped.slice()
    };

    var verdict = judge(inp, m, flags);
    m.verdictLabel = verdict.label;
    var findings = diagnose(inp, m, verdict, flags);

    return { input: inp, metrics: m, verdict: verdict, findings: findings, flags: flags, items: items };
  }

  /* ── 판정 ── */
  function judge(inp, m, flags) {
    var reasons = [];
    if (flags.cancel && !(m.quoteTotal > 0)) {
      return { level: 'info', label: '참고', title: '말소등록 실비 16,000원 — 취득세·공채 없음',
        sub: '수수료 1,000원 + 등록면허세 15,000원 · 말소사실증명서 1,100원 별도 · 폐차 보상금은 고철 단가에 따라 다릅니다', reasons: reasons };
    }
    if (!flags.cancel && !(m.taxable > 0)) {
      return { level: 'none', label: '입력 대기', title: '차량 가격을 입력하세요',
        sub: '거래 유형과 차량 가격·배기량을 넣으면 취득세·공채 할인·등록 실비용을 계산합니다', reasons: reasons };
    }
    if (!(m.quoteTotal > 0)) {
      return { level: 'none', label: '입력 대기', title: '제시 총 부대비용을 입력하세요',
        sub: '표준 실비용 ' + fmt(m.standard) + '원 — 딜러·대행사가 제시한 총액을 넣으면 적정·주의·과다청구 의심을 판정합니다', reasons: reasons };
    }
    var r = m.ratio;
    reasons.push({ level: r <= RATIO_GOOD + EPS ? 'ok' : (r <= RATIO_WARN + EPS ? 'warn' : 'bad'), text: '표준 실비용 대비 ' + pct(r, 1) });
    if (!flags.cancel) {
      reasons.push({ level: 'info', text: '취득세 ' + fmt(m.tax) + '원' + (m.exemptionAmount > 0 ? ' (감면 ' + fmt(m.exemptionAmount) + '원)' : '') });
      if (m.bondExempt) reasons.push({ level: 'info', text: '공채 매입 면제' });
      else if (m.bondHold) reasons.push({ level: 'info', text: '공채 만기 보유' });
      else reasons.push({ level: 'info', text: '공채 할인 ' + fmt(m.bondCost) + '원 (' + fmtDec(m.discountPct, 1) + '%)' });
    }
    if (flags.over) reasons.push({ level: 'bad', text: '표준 초과 ' + fmt(m.diff) + '원' });
    else if (flags.caution) reasons.push({ level: 'warn', text: '표준 초과 ' + fmt(m.diff) + '원' });
    if (flags.lowQuote) reasons.push({ level: 'warn', text: '표준보다 ' + fmt(-m.diff) + '원 낮음 — 누락 확인' });

    if (r <= RATIO_GOOD + EPS) {
      return { level: 'good', label: '적정',
        title: '적정 — 표준 실비용의 ' + pct(r, 1),
        sub: '제시 ' + fmt(m.quoteTotal) + '원 vs 표준 실비용 ' + fmt(m.standard) + '원 (' + signed(m.diff) + '원) · 취득세·공채·수수료 항목별로 대조하세요',
        reasons: reasons };
    }
    if (r <= RATIO_WARN + EPS) {
      return { level: 'warn', label: '주의',
        title: '주의 — 표준 실비용의 ' + pct(r, 1),
        sub: '제시 ' + fmt(m.quoteTotal) + '원 vs 표준 실비용 ' + fmt(m.standard) + '원 · ' + fmt(m.diff) + '원 높음 · 항목별 내역서·영수증으로 상사 매도비·대행료를 확인하세요',
        reasons: reasons };
    }
    return { level: 'bad', label: '과다청구 의심',
      title: '과다청구 의심 — 표준 실비용 초과 ' + fmt(m.diff) + '원 (' + pct(r, 1) + ')',
      sub: '제시 ' + fmt(m.quoteTotal) + '원 vs 표준 실비용 ' + fmt(m.standard) + '원 (+' + fmtDec(m.diffPct, 1) + '%) · 취득세 납부영수증·공채 매입확인증·번호판대 영수증을 받아 항목별로 대조하세요',
      reasons: reasons };
  }

  /* ── 진단 ── */
  function diagnose(inp, m, verdict, flags) {
    var F = [];
    var add = function (level, text, detail, amountText) { F.push({ level: level, text: text, detail: detail || '', amountText: amountText || '' }); };

    if (flags.cancel) {
      add('info', '말소등록 실비 16,000원 — 수수료 1,000원 + 등록면허세 15,000원',
        '자동차 말소등록: 수수료(증지) 1,000원 + 등록면허세 15,000원 (지방세법 제28조 제1항 제3호 라목 — 그 밖의 등록 건당 15,000원) · 말소사실증명서 1,100원 별도 · 정부24·자동차365 온라인 신청 가능(평일 09:00~16:00, 개인 소유 2.5톤 미만 승용·승합·화물)',
        '16,000원');
      add('info', '말소 사유별 서류 — 폐차: 폐차인수증명서(폐차업자 발급) · 수출: 등록증·번호판·수출신용장 · 차령초과: 차량입고확인서',
        '폐차는 폐차업자가 인수일부터 1개월 내 말소등록을 대행합니다(자동차관리법 제13조 제2항) · 소유자가 직접 신청하면 사유 발생일부터 1개월 내(상속은 상속개시일이 속한 달 말일부터 6개월 내) · 압류·저당이 있으면 원칙적으로 말소 불가');
      add('warn', '말소등록 지연 과태료 — 소유자 최대 50만 원 · 폐차업자 최대 100만 원',
        '10일 이내 5만 원, 10일 초과 시 1일 1만 원씩(소유자 55일 이상 50만 원·폐차업자 105일 이상 100만 원) — 자동차관리법 제84조·시행령 별표 2');
      add('info', '취득세 환급은 없습니다',
        '이미 낸 취득세는 말소·폐차로 돌려받지 못합니다 · 자동차세는 사용일수만큼 일할 정산 · 의무보험은 말소 후 해지·환급 · 번호판·등록증은 폐차업자가 회수·폐기');
      add('info', '폐차 보상금 = (차량중량 − 폐기물중량) × 1kg당 고철 단가',
        '폐차업자가 평가액에서 폐차 비용을 뺀 금액을 소유자에게 지급합니다(자동차관리법 제65조 제2항) · 고철 단가는 시점·업체마다 다름 · 5등급 최대 300만 원·4등급 경유 최대 800만 원 조기폐차 보조금 대상 여부를 먼저 확인하세요');
      add('info', '승계(상속·증여)는 이전등록과 같습니다 — 취득세 과세',
        '상속: 상속개시일이 속한 달 말일부터 6개월 내 · 증여: 증여일부터 20일 내 · 과세표준은 신고가액과 시가표준액 중 큰 금액 · 상속·증여 취득세 감면(지방세특례제한법 제57조 등) 해당 여부 확인');
      if (flags.hasQuote) {
        if (flags.over) add('bad', '과다청구 의심 — 표준 실비용 16,000원 대비 ' + fmt(m.quoteTotal) + '원 (' + pct(m.ratio, 1) + ')',
          '초과 ' + fmt(m.diff) + '원 · 말소등록 대행 실비는 실제 소요 비용만 받을 수 있습니다(자동차관리법 시행규칙 제144조) · 견인료는 실제 견인요금 초과 불가',
          '+' + fmt(m.diff) + '원');
        else if (flags.caution) add('warn', '주의 — 표준 실비용 16,000원 대비 ' + fmt(m.quoteTotal) + '원 (' + pct(m.ratio, 1) + ')',
          fmt(m.diff) + '원 높음 · 말소 대행 수수료·견인 실비 내역을 요구하세요', '+' + fmt(m.diff) + '원');
        else add('ok', '표준 실비용 범위 내 적정 — ' + pct(m.ratio, 1), '제시 ' + fmt(m.quoteTotal) + '원 ≤ 표준 16,000원');
      }
      add('info', '참고용 시뮬레이션 — 지방세법·자동차관리법 기준 · 법률·세무 자문 아님',
        '말소등록 수수료·등록면허세 부과 방식은 지자체 안내에 따라 1,000원~16,000원 사이로 다를 수 있어 접수 전 차량등록 부서에 확인하세요');
      return F;
    }

    if (!(m.taxable > 0)) {
      add('info', '차량 가격을 입력하면 취득세·공채·등록 실비용을 계산합니다',
        '신차는 출고가(부가세 포함) ÷ 1.1이 과세표준, 중고차는 실거래가와 시가표준액 중 큰 금액이 과세표준입니다');
      if (inp.dealType === 'new') add('info', '신차 취득세 과세표준 = 출고가 ÷ 1.1 (부가세 제외 공급가액)',
        '개별소비세·교육세는 과세표준에 포함됩니다 — 예: 출고가 2,343만 원(공급 2,000 + 개소세 100 + 교육세 30 + 부가세 213) → 과세표준 2,130만 원');
      return F;
    }

    /* 과세표준 */
    if (inp.dealType === 'new') {
      if (inp.priceMode === 'included') {
        add('info', '과세표준 ' + fmt(m.taxable) + '원 = 출고가 ' + fmt(m.price) + '원 ÷ 1.1 (부가세 제외 공급가액)',
          '취득세 과세표준은 사실상 취득가격에서 부가가치세를 뺀 금액입니다(지방세법 제10조의3) · 개별소비세·교육세는 과세표준에 포함 · 원 미만 절사', fmt(m.taxable) + '원');
      } else {
        add('info', '과세표준 ' + fmt(m.taxable) + '원 = 입력 공급가액 (부가세 제외 · 부가세 포함 환산 ' + fmt(m.priceIncl) + '원)',
          '지방세법 제10조의3 — 사실상 취득가격에서 부가세를 뺀 금액이 과세표준 · 개별소비세·교육세 포함', fmt(m.taxable) + '원');
      }
    } else {
      if (inp.stdValue > inp.price) {
        add('warn', '과세표준 ' + fmt(m.taxable) + '원 = 시가표준액이 실거래가 ' + fmt(inp.price) + '원보다 큼',
          '지방세법 제10조의5 — 신고가액이 시가표준액보다 낮으면 시가표준액을 과세표준으로 합니다 · 계약서 가격을 낮게 적어도 세금은 시가표준액 아래로 내려가지 않습니다', fmt(m.taxable) + '원');
      } else {
        add('info', '과세표준 ' + fmt(m.taxable) + '원 = 실거래가' + (inp.stdValue > 0 ? ' (시가표준액 ' + fmt(inp.stdValue) + '원 이하)' : ''),
          '지방세법 제10조의5 — 실제 거래가액과 시가표준액 중 큰 금액 · 시가표준액은 행정안전부가 차종·연식별로 정한 기준 가액(잔가율 적용)', fmt(m.taxable) + '원');
      }
    }

    /* 세율·산출세액 */
    add('info', m.vehicleShort + ' — 세율 ' + fmtDec(m.taxRatePct, 0) + '% · 산출세액 ' + fmt(m.grossTax) + '원',
      '지방세법 제12조 제1항 제2호 · 과세표준 ' + fmt(m.taxable) + '원 × ' + fmtDec(m.taxRatePct, 0) + '% = ' + fmt(m.grossTax) + '원 (10원 미만 절사) · 2011년부터 등록세가 취득세로 통합되어 자동차 취득에 별도 등록면허세는 없습니다',
      fmt(m.grossTax) + '원');

    /* 감면 */
    if (flags.lightExempt) {
      add('ok', '경차 취득세 감면 750,000원 공제 — 취득세 ' + fmt(m.tax) + '원',
        '지방세특례제한법 제67조 — 취득세액 75만 원 이하 면제·초과 시 75만 원 공제(2027.12.31까지) · 취득일부터 1년 이내 영업용 사용 시 추징 · 배기량 1,000cc 미만 + 길이 3.6m·너비 1.6m·높이 2.0m 이하',
        '-' + fmt(m.exemptionAmount) + '원');
    } else if (flags.evExempt) {
      add('ok', '전기차 취득세 감면 1,400,000원 공제 — 취득세 ' + fmt(m.tax) + '원',
        '지방세특례제한법 제66조 제4항 — 취득세액 140만 원 이하 면제·초과 시 140만 원 공제(2026.12.31 취득분까지) · 2027년부터 90만·70만 원 축소 개정안은 2026.12.21 상임위 통과·공포 전(2026.12.22 기준)이니 연말 인도 차량은 취득일(인도일·잔금지급일 중 빠른 날)을 확인하세요',
        '-' + fmt(m.exemptionAmount) + '원');
    } else if (flags.hydrogenExempt) {
      add('ok', (m.exemptionKind === 'hydrogenTruck' ? '수소 화물차 취득세 50% 경감 — ' : '수소차 취득세 감면 1,400,000원 공제 — ') + '취득세 ' + fmt(m.tax) + '원',
        m.exemptionKind === 'hydrogenTruck' ? '지방세특례제한법 제66조 제6항 — 2028.12.31까지 50% 경감' : '지방세특례제한법 제66조 제5항 — 140만 원 공제(2027.12.31까지)',
        '-' + fmt(m.exemptionAmount) + '원');
    } else if (flags.hybridFuel) {
      add('info', '하이브리드 취득세 감면 없음 — 취득세 ' + fmt(m.tax) + '원',
        '지방세특례제한법 제66조 제3항 감면은 2024.12.31 종료 — 2025년부터 하이브리드 승용 취득세 감면은 없습니다 · 공채 매입 감면은 지역별로 남아 있을 수 있습니다');
    } else if (flags.evExpired) {
      add('warn', '전기차 취득세 감면 종료 — 2027년 취득분부터 감면 없음',
        '지방세특례제한법 제66조 제4항은 2026.12.31 취득분까지 · 2027년 90만·70만 원 축소 개정안은 2026.12.22 기준 공포 전이라 공포 여부를 위택스 공지로 확인하세요');
    } else {
      add('info', '취득세 감면 해당 없음 — 취득세 ' + fmt(m.tax) + '원',
        '경차(4%·75만 원 공제)·전기차(140만 원·2026.12.31까지)·수소차(140만 원·2027.12.31까지)만 해당 · 하이브리드는 감면 없음 · 다자녀·장애인·국가유공자 감면은 별도 신청(가족관계증명서·복지카드 등)');
    }
    if (m.tax > 0) {
      add('info', '실효 취득세율 ' + fmtDec(m.effectiveRatePct, 2) + '% — 취득세 ' + fmt(m.tax) + '원',
        '취득세 = 산출세액 ' + fmt(m.grossTax) + '원 − 감면 ' + fmt(m.exemptionAmount) + '원 · 취득일부터 60일 이내 신고·납부(지방세법 제20조) · 지연 시 가산세 20% · 미납 시 이전등록 불가',
        fmt(m.tax) + '원');
    }

    /* 공채 */
    if (m.bondExempt) {
      add('info', '공채(채권) 매입 면제 — ' + m.bondReason,
        m.regionName + ' ' + m.bondName + ' · 면제 사유와 기한은 조례 개정으로 바뀔 수 있어 등록 전 관할 차량등록 부서나 시금고 은행에서 확인하세요');
    } else if (m.bondOverridden) {
      add('info', '공채 매입액 직접 입력 — ' + fmt(m.bondFace) + '원 (할인율 ' + fmtDec(m.discountPct, 1) + '%)',
        '직접 입력한 매입액에 할인율을 곱해 즉시 매도 부담 ' + fmt(m.bondCost) + '원을 계산했습니다 · 할인율은 등록 당일 채권 시세에 따라 달라집니다', fmt(m.bondFace) + '원');
    } else {
      var faceLine = m.regionName + ' ' + m.bondName + ' — ' + (m.bondBand === 'ev' ? m.bondBandLabel : (m.bondBandLabel + ' ' + fmtDec(m.bondRatePct, 0) + '%')) +
        ' · 과세표준 ' + fmt(m.taxable) + '원 × ' + fmtDec(m.bondRatePct, 0) + '% = ' + fmt(m.bondBaseFace) + '원 (5,000원 단위 절사)';
      if (m.bondDeduction > 0) {
        add('ok', '공채 매입액 ' + fmt(m.bondFace) + '원 — ' + faceLine + ' − ' + m.bondDeductionLabel,
          '매입 감면 ' + fmt(m.bondDeduction) + '원 차감 후 매입액 · 도시철도법 시행령 별표 2 비고·시·도 조례', fmt(m.bondFace) + '원');
      } else {
        add('info', '공채 매입액 ' + fmt(m.bondFace) + '원 — ' + faceLine,
          '도시철도법 시행령 별표 2·' + m.regionName + ' 조례 · ' + m.regionNote, fmt(m.bondFace) + '원');
      }
      if (m.bondHold) {
        add('info', '공채 만기 보유 — 즉시 매도 할인 부담 0원 (매입액 ' + fmt(m.bondFace) + '원은 상환 시 회수)',
          '서울 7년·부산 5년·경기 5년 거치 후 일시상환 — 원금이 묶이고 이자 수령 · 중도상환은 면제 대상이었을 때만 가능');
      } else {
        add(m.bondCost > 0 ? 'info' : 'info', '공채 즉시 매도 할인 부담 ' + fmt(m.bondCost) + '원 = 매입액 ' + fmt(m.bondFace) + '원 × 할인율 ' + fmtDec(m.discountPct, 1) + '%',
          '할인율은 법정 고시가 아니라 채권 시세에 따라 매일 달라집니다(기본값 10%는 예시) · 등록 당일 시금고 은행·등록 창구 화면의 할인율로 바꿔 계산하세요 · 공채 매입 확인증·매도 정산 내역서를 요구하세요',
          fmt(m.bondCost) + '원');
      }
    }

    /* 등록 실비 */
    add('info', '등록 실비 ' + fmt(m.legalFees) + '원 = 수입인지 ' + fmt(m.inji) + '원 + 증지대 ' + fmt(m.stamp) + '원 + 번호판대 ' + fmt(m.plateAmt) + '원' + (m.licenseFee > 0 ? ' + 등록면허세 ' + fmt(m.licenseFee) + '원' : ''),
      '수입인지 3,000원(고정) · 증지대 신규 2,000원(타 시·도 2,500원)·이전 1,000원(타 시·도 1,500원) · 번호판대금 일반 7,500원·대형 9,000원·필름 21,000원·전기 21,700원(서울 관악구 2026.12 안내 — 지자체·제작소마다 다름)',
      fmt(m.legalFees) + '원');
    if (flags.plateChanged) {
      add('warn', '번호 변경 시 등록면허세 15,000원 + 번호판대 ' + fmt(m.plateAmt) + '원 추가',
        '전국번호판(지역명 없는 번호판)은 그대로 쓸 수 있어 번호를 바꿀 때만 발생 · 지방세법 제28조 제1항 제3호 라목(그 밖의 등록 건당 15,000원) · 번호판 유지 시 0원',
        fmt(m.licenseFee + m.plateAmt) + '원');
    } else if (flags.used) {
      add('info', '번호판 유지(변경 없음) — 번호판대·등록면허세 0원',
        '전국번호판은 이전등록 때 그대로 사용 · 번호를 바꾸면 등록면허세 15,000원 + 번호판대가 붙습니다');
    } else if (flags.newCar) {
      add('info', '취득 시 등록면허세 없음 — 2011년 등록세가 취득세로 통합',
        '자동차 취득에 별도 등록면허세는 없고 번호 변경·말소 등 그 밖의 등록만 건당 15,000원(지방세법 제28조 제1항 제3호)');
    }

    /* 매매·대행 비용 */
    if (flags.hasService) {
      add('info', '매매·대행 비용 ' + fmt(m.serviceFees) + '원 — 상사 매도비 ' + fmt(m.dealerFee) + '원 · 성능보험료 ' + fmt(m.warrantyFee) + '원 · 등록대행료 ' + fmt(m.agencyFee) + '원',
        '상사 매도비(관리비용)는 업계 평균 약 30만 원으로 상사·지역마다 다름 · 성능·상태점검 책임보험료는 매매업자 의무 · 등록대행료는 직접 등록 시 0원(딜러·행정사 3~15만 원 사례) — 견적서에 항목별 분리 기재를 요구하세요',
        fmt(m.serviceFees) + '원');
    } else {
      add('info', '매매·대행 비용 없음 — 직거래·직접 등록 기준',
        '상사 매도비·성능보험료·등록대행료가 견적에 있으면 각각 입력하세요 · 법정 금액이 아니므로 계약 전 항목별 합의가 필요합니다');
    }

    /* 판정 */
    if (!flags.hasQuote) {
      add('info', '제시 총 부대비용을 입력하면 표준 실비용 대비 판정을 계산합니다',
        '표준 실비용 ' + fmt(m.standard) + '원 · 적정(100% 이하) / 주의(100~110%) / 과다청구 의심(110% 초과) · 취득세·공채·수수료·매매대행 비용을 항목별로 대조하세요', fmt(m.standard) + '원');
    } else if (flags.over) {
      add('bad', '과다청구 의심 — 표준 실비용 ' + fmt(m.standard) + '원 대비 ' + pct(m.ratio, 1) + ' (+' + fmt(m.diff) + '원)',
        '초과 ' + fmt(m.diff) + '원 · 취득세 납부영수증·공채 매입확인증·번호판대 영수증을 받아 항목별로 대조하세요 · 상사 매도비·등록대행료는 법정 금액이 아니므로 계약 전 항목별 합의가 필요합니다',
        '+' + fmt(m.diff) + '원');
    } else if (flags.caution) {
      add('warn', '주의 — 표준 실비용의 ' + pct(m.ratio, 1) + ' (제시 ' + fmt(m.quoteTotal) + '원 vs 표준 ' + fmt(m.standard) + '원)',
        fmt(m.diff) + '원 높음 · 취득세·공채는 법정·시세 기준으로 고정이므로 차액은 상사 매도비·성능보험료·등록대행료에서 나옵니다 — 항목별 내역서를 요구하세요',
        '+' + fmt(m.diff) + '원');
    } else {
      add('ok', '표준 실비용 범위 내 적정 — 표준의 ' + pct(m.ratio, 1),
        '제시 ' + fmt(m.quoteTotal) + '원 ≤ 표준 실비용 ' + fmt(m.standard) + '원 · 여유 ' + fmt(-m.diff) + '원 · 취득세 납부영수증과 공채 매입확인증은 반드시 받으세요',
        '-' + fmt(-m.diff) + '원');
      if (flags.lowQuote) {
        add('warn', '제시액이 표준 실비용보다 ' + fmt(-m.diff) + '원 낮습니다 — 누락 항목 확인',
          '취득세·공채 할인·번호판대·수수료 중 빠진 항목이 없는지 확인하세요 · 취득세 미납 시 소유권 이전등록이 되지 않습니다');
      }
    }

    /* 기한·주의 */
    if (flags.newCar) {
      add('info', '신규등록은 임시운행허가 기간 만료일까지 · 취득세는 취득일부터 60일 이내',
        '취득세 미납 시 가산세 20% · 신차 취득일은 계약일·등록일이 아니라 인도일과 잔금지급일 중 빠른 날(지방세법 시행령 제20조 제3항) — 전기차 감면 기한(2026.12.31) 판단에 중요');
    } else {
      add('info', '이전등록 기한 — 매매 15일 · 증여 20일 · 상속 6개월 · 취득세 신고납부 60일',
        '이전등록 지연 시 10일 이내 10만 원, 10일 초과 시 1일 1만 원씩 최고 50만 원(자동차관리법 시행령 별표 2) · 취득세 미납 시 가산세 20%');
    }
    add('info', '참고용 시뮬레이션 — 지방세법·지방세특례제한법·도시철도법 시행령·시·도 조례 기준 · 법률·세무 자문 아님',
      '세율·감면·공채 매입률·할인율·번호판대는 시점과 지자체에 따라 달라질 수 있습니다 · 등록 전 관할 차량등록 부서와 시금고 은행에서 최종 확인하세요');
    return F;
  }

  /* ── 요약·CSV ── */
  function taxableExplain(m) {
    if (m.cancel) return '말소 — 과세표준 없음';
    if (m.dealType === 'new') {
      return m.priceMode === 'included' ? '출고가 ' + fmt(m.price) + '원 ÷ 1.1 = ' + fmt(m.taxable) + '원 (부가세 제외)' : '공급가액 ' + fmt(m.taxable) + '원 (부가세 제외)';
    }
    return m.stdValue > m.price ? '시가표준액 ' + fmt(m.stdValue) + '원 (실거래가 ' + fmt(m.price) + '원보다 큼)' : '실거래가 ' + fmt(m.price) + '원';
  }
  function bondExplain(m) {
    if (m.cancel) return '말소 — 공채 없음';
    if (m.bondExempt) return '면제 — ' + (m.bondReason || '매입 대상 아님');
    if (m.bondOverridden) return '직접 입력 ' + fmt(m.bondFace) + '원 × 할인율 ' + fmtDec(m.discountPct, 1) + '% = ' + fmt(m.bondCost) + '원';
    var s = m.regionName + ' ' + m.bondName + ' ' + fmtDec(m.bondRatePct, 0) + '% → 매입액 ' + fmt(m.bondFace) + '원';
    if (m.bondDeduction > 0) s += ' (감면 ' + fmt(m.bondDeduction) + '원 차감)';
    if (m.bondHold) s += ' · 만기 보유 (할인 부담 0원)';
    else s += ' × 할인율 ' + fmtDec(m.discountPct, 1) + '% = ' + fmt(m.bondCost) + '원';
    return s;
  }
  function summaryText(res) {
    if (!res) return '';
    var m = res.metrics, v = res.verdict;
    var L = [];
    L.push('[CarReg Guard] ' + m.name + ' — ' + m.dealShort + ' · ' + m.vehicleShort + ' · ' + m.fuelShort + ' · ' + m.regionName);
    L.push('과세표준: ' + fmt(m.taxable) + '원 (' + taxableExplain(m) + ')');
    L.push('취득세: ' + fmt(m.tax) + '원 (세율 ' + fmtDec(m.taxRatePct, 0) + '% · 산출 ' + fmt(m.grossTax) + '원' + (m.exemptionAmount > 0 ? ' − 감면 ' + fmt(m.exemptionAmount) + '원 (' + m.exemptionLabel + ')' : ' · 감면 없음') + ')');
    L.push('공채: ' + bondExplain(m));
    L.push('등록 실비: 수입인지 ' + fmt(m.inji) + '원 + 증지대 ' + fmt(m.stamp) + '원 + 번호판대 ' + fmt(m.plateAmt) + '원' + (m.licenseFee > 0 ? ' + 등록면허세 ' + fmt(m.licenseFee) + '원' : '') + ' = ' + fmt(m.legalFees) + '원');
    L.push('매매·대행: 상사 매도비 ' + fmt(m.dealerFee) + '원 · 성능보험료 ' + fmt(m.warrantyFee) + '원 · 등록대행료 ' + fmt(m.agencyFee) + '원 = ' + fmt(m.serviceFees) + '원');
    L.push('표준 실비용: ' + fmt(m.standard) + '원');
    L.push('제시 총액: ' + fmt(m.quoteTotal) + '원 → ' + v.label + ' (표준의 ' + pct(m.ratio, 1) + ' · ' + signed(m.diff) + '원' + (m.diff > 0 ? ' 초과' : ' 여유') + ')');
    L.push('※ 참고용 시뮬레이션 — 지방세법·도시철도법 시행령·지자체 조례 기준 · 법률·세무 자문 아님. CarReg Guard');
    return L.join('\n');
  }
  function csvCell(v) {
    var s = String(v == null ? '' : v);
    if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  function csvText(res) {
    if (!res) return '';
    var m = res.metrics, v = res.verdict, inp = res.input;
    var rows = [];
    var line = function () { rows.push(Array.prototype.slice.call(arguments).map(csvCell).join(',')); };
    line('구분', '항목', '값', '단위/메모');
    line('기본', '차량명', m.name, '');
    line('기본', '거래 유형', m.dealShort, m.dealLabel);
    line('기본', '차종', m.vehicleShort, m.vehicleLabel);
    line('기본', '연료', m.fuelShort, m.fuelLabel);
    line('기본', '등록 지역', m.regionName, m.bondName);
    line('기본', '배기량', m.cc, 'cc');
    line('기본', '기준일', inp.today, '');
    line('과세표준', '차량 가격', m.price, m.dealType === 'new' ? '원 · 출고가' : '원 · 실거래가');
    line('과세표준', '시가표준액', m.stdValue, '원 · 중고차');
    line('과세표준', '과세표준', m.taxable, '원 · ' + taxableExplain(m));
    line('취득세', '세율', m.taxRatePct.toFixed(0), '%');
    line('취득세', '산출세액', m.grossTax, '원 · 10원 미만 절사');
    line('취득세', '감면', m.exemptionAmount, m.exemptionAmount > 0 ? '원 · ' + m.exemptionLabel : '원 · 감면 없음');
    line('취득세', '취득세', m.tax, '원');
    line('취득세', '실효세율', m.effectiveRatePct.toFixed(2), '%');
    line('공채', '공채 종류', m.bondName, m.regionName);
    line('공채', '매입 여부', m.bondExempt ? '면제' : (m.bondOverridden ? '직접 입력' : '매입'), m.bondReason);
    line('공채', '매입률', m.bondExempt ? 0 : m.bondRatePct.toFixed(2), '%');
    line('공채', '채권 매입액', m.bondFace, '원 · 5,000원 단위 절사');
    line('공채', '매입 감면', m.bondDeduction, m.bondDeduction > 0 ? '원 · ' + m.bondDeductionLabel : '원');
    line('공채', '할인율', m.discountPct, '% · 당일 채권 시세 (조정 가능)');
    line('공채', '즉시 매도 할인 부담', m.bondCost, m.bondHold ? '원 · 만기 보유' : '원');
    line('등록실비', '수입인지', m.inji, '원');
    line('등록실비', '증지대', m.stamp, '원');
    line('등록실비', '번호판대', m.plateAmt, '원 · ' + m.plateLabel);
    line('등록실비', '등록면허세', m.licenseFee, '원 · 번호 변경·말소 시 15,000원');
    line('등록실비', '등록 실비 합계', m.legalFees, '원');
    line('매매대행', '상사 매도비', m.dealerFee, '원');
    line('매매대행', '성능·상태점검 책임보험료', m.warrantyFee, '원');
    line('매매대행', '등록대행료', m.agencyFee, '원');
    line('매매대행', '매매·대행 합계', m.serviceFees, '원');
    line('판정', '표준 실비용', m.standard, '원');
    line('판정', '제시 총 부대비용', m.quoteTotal, '원');
    line('판정', '표준 대비', (m.ratio * 100).toFixed(2), '%');
    line('판정', '차액', m.diff, '원 · + 초과 / − 여유');
    line('판정', '판정', v.label, v.title);
    for (var j = 0; j < res.findings.length; j++) {
      var f = res.findings[j];
      line('진단', f.level, f.text, f.detail + (f.amountText ? ' [' + f.amountText + ']' : ''));
    }
    line('안내', '면책', '참고용 시뮬레이션 — 법률·세무 자문 아님', 'CarReg Guard');
    return rows.join('\r\n');
  }

  return {
    VERSION: VERSION, EPS: EPS, MAX_SLOTS: MAX_SLOTS,
    RATIO_GOOD: RATIO_GOOD, RATIO_WARN: RATIO_WARN,
    VAT_DIVISOR: VAT_DIVISOR, BOND_UNIT: BOND_UNIT, DEFAULT_DISCOUNT_PCT: DEFAULT_DISCOUNT_PCT,
    INJI_FEE: INJI_FEE, STAMP_NEW: STAMP_NEW, STAMP_USED: STAMP_USED, STAMP_CANCEL: STAMP_CANCEL,
    LICENSE_CHANGE_FEE: LICENSE_CHANGE_FEE, CANCEL_LICENSE_FEE: CANCEL_LICENSE_FEE, CANCEL_STANDARD: CANCEL_STANDARD,
    LIGHT_TAX_LIMIT: LIGHT_TAX_LIMIT, ECO_TAX_LIMIT: ECO_TAX_LIMIT,
    SEOUL_ECO_BOND_LIMIT: SEOUL_ECO_BOND_LIMIT, SEOUL_HYBRID_BOND_LIMIT: SEOUL_HYBRID_BOND_LIMIT, REGION_HYBRID_BOND_LIMIT: REGION_HYBRID_BOND_LIMIT,
    LIGHT_TAX_END: LIGHT_TAX_END, EV_TAX_END: EV_TAX_END, HYDROGEN_TAX_END: HYDROGEN_TAX_END, HYDROGEN_TRUCK_END: HYDROGEN_TRUCK_END,
    SEOUL_ECO_BOND_END: SEOUL_ECO_BOND_END, SEOUL_HYBRID_BOND_END: SEOUL_HYBRID_BOND_END,
    BUSAN_NEW_BOND_END: BUSAN_NEW_BOND_END, INCHEON_NEW_BOND_END: INCHEON_NEW_BOND_END, DAEGU_EXEMPT_END: DAEGU_EXEMPT_END, SEOUL_SMALL_END: SEOUL_SMALL_END,
    MAX_PRICE: MAX_PRICE, MAX_QUOTE: MAX_QUOTE, MAX_FEE: MAX_FEE, MAX_CC: MAX_CC,
    TAX_RATES: TAX_RATES, VEHICLE_TYPES: VEHICLE_TYPES, FUELS: FUELS, DEAL_TYPES: DEAL_TYPES, EV_SIZES: EV_SIZES,
    REGIONS: REGIONS, PLATES: PLATES, BOND_RATES: BOND_RATES, TAX_ROWS: TAX_ROWS, BOND_ROWS: BOND_ROWS, PRESETS: PRESETS,
    num: num, clamp: clamp, round: round, round1: round1, floor: floor, floor10: floor10, floorUnit: floorUnit,
    fmt: fmt, fmtDec: fmtDec, pct: pct, signed: signed, todayISO: todayISO,
    vehicleById: vehicleById, fuelById: fuelById, dealById: dealById, regionById: regionById, plateById: plateById, evSizeById: evSizeById,
    presetById: presetById, presetInput: presetInput,
    ccBand: ccBand, exemptionFor: exemptionFor, bondAuto: bondAuto,
    normalize: normalize, compute: compute,
    taxableExplain: taxableExplain, bondExplain: bondExplain,
    summaryText: summaryText, csvText: csvText
  };
});
