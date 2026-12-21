/* MoveQuote Guard — 이삿짐 CBM·사다리차 층수·추가금 방어 견적 엔진
   브라우저와 QuickJS 양쪽에서 동작하는 순수 로직 (서버 전송 없음)

   기준 (2026-12 업계 공개 요금표 기준 · 참고용)
   · 차량 적재: 1톤 6 CBM · 1톤×2 12 CBM · 2.5톤 14 CBM · 5톤 27 CBM · 5톤+1톤 33 CBM
     (표준 적재함 부피에 실적재 효율 70~80%를 반영한 값, 1톤×2·5톤+1톤은 2대 합산)
   · 기본 운임(10km 이내 · 1층→1층 · 평일 · 사다리차·특수품목·날짜 할증 별도)
       1톤    일반 120,000 / 반포장 300,000 / 포장 500,000
       1톤×2  일반 220,000 / 반포장 540,000 / 포장 900,000
       2.5톤  일반 200,000 / 반포장 800,000 / 포장 1,000,000
       5톤    일반 350,000 / 반포장 1,100,000 / 포장 1,300,000
       5톤+1톤 일반 450,000 / 반포장 1,340,000 / 포장 1,700,000
   · 사다리차(5톤 기준 1회 · 출발지·도착지 각각 1회): 2~5층 150,000 · 6~7층 160,000 ·
     8~9층 170,000 · 10~11층 180,000 · 12~13층 190,000 · 14층 200,000 · 15층 210,000 ·
     16층 220,000 · 17층 230,000 · 18층 250,000 · 19층 260,000 · 20층 280,000 ·
     21층 310,000 · 22층 340,000 · 23층 370,000 · 24층 400,000 · 25층 500,000 ·
     26층 600,000 · 27층 이상 700,000(협의)
   · 엘리베이터: 관리사무소 사용료(1톤 50,000 · 1톤×2 60,000 · 2.5톤 80,000 · 5톤 100,000 ·
     5톤+1톤 120,000) + 6층 이상 고층 양중비(6~10층 50,000 · 11~15층 100,000 ·
     16~20층 150,000 · 21~25층 200,000 · 26층 이상 250,000)
   · 계단: 2층부터 1개 층당 30,000원
   · 거리: 기본 10km 포함, 초과 1km당 1톤 3,000 · 1톤×2 6,000 · 2.5톤 4,000 ·
     5톤 5,000 · 5톤+1톤 8,000 (통행료·주차비 별도)
   · 날짜 할증: 손없는날 +20% · 주말(토·일) +10% · 월말(매월 25일 이후) +5%
     (기본 운임 + 거리 할증에 적용)
   · 특수품목: 대형 냉장고(1,000L 이상) 50,000 · 피아노(업라이트) 150,000 ·
     안마의자 80,000 · 시스템행거 분해·조립 60,000 · 벽걸이 TV 해체·설치 50,000
   · 견적 판정: 표준 견적의 −10%~+15% 안이면 적정 · +15% 초과~+20% 이하 주의(추가금 협의 필요) ·
     +20% 초과 과다청구 의심 · 하한의 70% 미만은 저가 함정 주의
   · 손없는 날: 음력 9·10·19·20·29·30일 (한국천문연구원 음양력 기준 2026~2027년 양력 날짜 표)

   숫자는 모두 '원' 단위 정수로 반올림해 표시한다. */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MQG = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';

  /* ── 유틸 ── */
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v == null) return 0;
    var s = String(v).replace(/[,\s원층개km]/gi, '');
    if (s === '' || s === '-' || s === '+') return 0;
    var n = Number(s);
    return isFinite(n) ? n : 0;
  }
  function max0(v) { return Math.max(0, num(v)); }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function round(v) { return Math.round(v + (v >= 0 ? 1e-9 : -1e-9)); }
  function roundTo(v, unit) { return Math.round((v + (v >= 0 ? 1e-9 : -1e-9)) / unit) * unit; }
  function round2(v) { return Math.round((v + (v >= 0 ? 1e-9 : -1e-9)) * 100) / 100; }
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

  /* ── 품목별 표준 CBM ── */
  var ITEM_CATS = { furn: '침실·거실 가구', appl: '가전', box: '박스·생활' };
  var ITEMS = [
    { id: 'bed-single', name: '싱글 침대 (프레임 포함)', cbm: 1.4, cat: 'furn', note: '1인용 침대+매트리스' },
    { id: 'bed-queen', name: '퀸·더블 침대 (프레임 포함)', cbm: 2.2, cat: 'furn', note: '2인용 침대+매트리스' },
    { id: 'sofa2', name: '소파 (2인)', cbm: 1.2, cat: 'furn' },
    { id: 'sofa3', name: '소파 (3인)', cbm: 1.8, cat: 'furn' },
    { id: 'wardrobe', name: '옷장 (2도어)', cbm: 1.3, cat: 'furn' },
    { id: 'dresser', name: '서랍장 (5단)', cbm: 0.6, cat: 'furn' },
    { id: 'table4', name: '식탁 (4인·의자 포함)', cbm: 1.4, cat: 'furn' },
    { id: 'desk', name: '책상', cbm: 0.7, cat: 'furn' },
    { id: 'bookshelf', name: '책장', cbm: 1.2, cat: 'furn' },
    { id: 'tvstand', name: 'TV 거실장', cbm: 0.4, cat: 'furn' },
    { id: 'chair', name: '의자', cbm: 0.2, cat: 'furn' },
    { id: 'vanity', name: '화장대', cbm: 0.5, cat: 'furn' },
    { id: 'fridge800', name: '양문형 냉장고 (800L)', cbm: 1.5, cat: 'appl' },
    { id: 'fridge300', name: '소형 냉장고 (300L)', cbm: 0.9, cat: 'appl' },
    { id: 'kimchi', name: '김치냉장고', cbm: 1.2, cat: 'appl' },
    { id: 'washer', name: '드럼세탁기', cbm: 0.6, cat: 'appl' },
    { id: 'dryer', name: '건조기', cbm: 0.4, cat: 'appl' },
    { id: 'ac-stand', name: '스탠드 에어컨', cbm: 0.8, cat: 'appl' },
    { id: 'ac-wall', name: '벽걸이 에어컨', cbm: 0.3, cat: 'appl' },
    { id: 'tv', name: 'TV (55~65인치)', cbm: 0.5, cat: 'appl' },
    { id: 'microwave', name: '전자레인지', cbm: 0.1, cat: 'appl' },
    { id: 'purifier', name: '정수기', cbm: 0.3, cat: 'appl' },
    { id: 'vacuum', name: '청소기', cbm: 0.1, cat: 'appl' },
    { id: 'box', name: '이사 박스 (표준 0.6×0.5×0.55m)', cbm: 0.165, cat: 'box' },
    { id: 'hanger', name: '옷걸이 박스', cbm: 0.2, cat: 'box' },
    { id: 'basket', name: '바구니 (0.5×0.4×0.6m)', cbm: 0.12, cat: 'box' },
    { id: 'golf', name: '골프백', cbm: 0.1, cat: 'box' },
    { id: 'bike', name: '자전거', cbm: 0.7, cat: 'box' },
    { id: 'plant', name: '화분 (소형)', cbm: 0.2, cat: 'box' }
  ];
  var ITEM_MAP = {};
  ITEMS.forEach(function (it) { ITEM_MAP[it.id] = it; });
  var ITEM_CAT_ORDER = ['furn', 'appl', 'box'];

  /* ── 차량(적재 CBM) ── */
  var TRUCKS = [
    { id: 't1', label: '1톤 용달', short: '1톤', capacity: 6, note: '원룸·1인 가구 (약 6 CBM)' },
    { id: 't1x2', label: '1톤 × 2대', short: '1톤×2', capacity: 12, note: '1.5룸·소형 투룸 (약 12 CBM)' },
    { id: 't25', label: '2.5톤', short: '2.5톤', capacity: 14, note: '투룸·20평대 (약 14 CBM)' },
    { id: 't5', label: '5톤', short: '5톤', capacity: 27, note: '30평대 아파트 (약 27 CBM)' },
    { id: 't5p1', label: '5톤 + 1톤', short: '5톤+1톤', capacity: 33, note: '30평대 짐 많은 집 (약 33 CBM)' }
  ];
  var TRUCK_MAP = {};
  TRUCKS.forEach(function (t) { TRUCK_MAP[t.id] = t; });

  /* ── 이사 형태별 기본 운임 (10km 이내 · 1층→1층 · 평일 기준) ── */
  var MOVE_TYPES = {
    general: { id: 'general', label: '일반이사', short: '일반', desc: '고객이 직접 포장·정리하고 업체는 운반·배치' },
    semi: { id: 'semi', label: '반포장이사', short: '반포장', desc: '큰 가구·가전만 업체가 포장하고 잔짐은 고객' },
    full: { id: 'full', label: '포장이사', short: '포장', desc: '포장·운반·배치·기본 정리까지 업체가 담당' }
  };
  var MOVE_TYPE_ORDER = ['general', 'semi', 'full'];
  var PACKAGE = {
    t1: { general: 120000, semi: 300000, full: 500000 },
    t1x2: { general: 220000, semi: 540000, full: 900000 },
    t25: { general: 200000, semi: 800000, full: 1000000 },
    t5: { general: 350000, semi: 1100000, full: 1300000 },
    t5p1: { general: 450000, semi: 1340000, full: 1700000 }
  };

  /* ── 작업 방식 ── */
  var MOVE_METHODS = {
    ladder: { id: 'ladder', label: '사다리차' },
    elevator: { id: 'elevator', label: '엘리베이터' },
    stairs: { id: 'stairs', label: '계단' }
  };
  var MOVE_METHOD_ORDER = ['ladder', 'elevator', 'stairs'];

  var LADDER_BANDS = [
    { from: 2, to: 5, fee: 150000, label: '2~5층' },
    { from: 6, to: 7, fee: 160000, label: '6~7층' },
    { from: 8, to: 9, fee: 170000, label: '8~9층' },
    { from: 10, to: 11, fee: 180000, label: '10~11층' },
    { from: 12, to: 13, fee: 190000, label: '12~13층' },
    { from: 14, to: 14, fee: 200000, label: '14층' },
    { from: 15, to: 15, fee: 210000, label: '15층' },
    { from: 16, to: 16, fee: 220000, label: '16층' },
    { from: 17, to: 17, fee: 230000, label: '17층' },
    { from: 18, to: 18, fee: 250000, label: '18층' },
    { from: 19, to: 19, fee: 260000, label: '19층' },
    { from: 20, to: 20, fee: 280000, label: '20층' },
    { from: 21, to: 21, fee: 310000, label: '21층' },
    { from: 22, to: 22, fee: 340000, label: '22층' },
    { from: 23, to: 23, fee: 370000, label: '23층' },
    { from: 24, to: 24, fee: 400000, label: '24층' },
    { from: 25, to: 25, fee: 500000, label: '25층' },
    { from: 26, to: 26, fee: 600000, label: '26층' },
    { from: 27, to: 99, fee: 700000, label: '27층 이상' }
  ];
  var LADDER_SIZES = [
    { from: 2, to: 8, size: '1톤 25m' },
    { from: 9, to: 13, size: '2.5톤 38m' },
    { from: 14, to: 16, size: '3.5톤 45m' },
    { from: 17, to: 24, size: '5톤 64m' },
    { from: 25, to: 99, size: '5톤 이상·협의' }
  ];
  var ELEV_BASE = { t1: 50000, t1x2: 60000, t25: 80000, t5: 100000, t5p1: 120000 };
  var ELEV_HOIST_BANDS = [
    { from: 6, to: 10, fee: 50000, label: '6~10층' },
    { from: 11, to: 15, fee: 100000, label: '11~15층' },
    { from: 16, to: 20, fee: 150000, label: '16~20층' },
    { from: 21, to: 25, fee: 200000, label: '21~25층' },
    { from: 26, to: 99, fee: 250000, label: '26층 이상' }
  ];
  var STAIR_PER_FLOOR = 30000;

  /* ── 거리 할증 ── */
  var DIST_INCLUDED_KM = 10;
  var DIST_RATE = { t1: 3000, t1x2: 6000, t25: 4000, t5: 5000, t5p1: 8000 };
  var DIST_LONG_KM = 100;

  /* ── 날짜 할증 ── */
  var SURCHARGE = { sonless: 0.20, weekend: 0.10, monthEnd: 0.05 };
  var MONTH_END_DAY = 25;
  var WEEKDAY_KO = ['일', '월', '화', '수', '목', '금', '토'];

  /* 2026~2027 손없는 날 (음력 9·10·19·20·29·30일 · 한국천문연구원 음양력 기준 양력 날짜) */
  var SONLESS_DAYS = {
    '2026': [
      '2026-01-07', '2026-01-08', '2026-01-17', '2026-01-18', '2026-01-27', '2026-01-28',
      '2026-02-06', '2026-02-07', '2026-02-16', '2026-02-25', '2026-02-26',
      '2026-03-07', '2026-03-08', '2026-03-17', '2026-03-18', '2026-03-27', '2026-03-28',
      '2026-04-06', '2026-04-07', '2026-04-16', '2026-04-25', '2026-04-26',
      '2026-05-05', '2026-05-06', '2026-05-15', '2026-05-16', '2026-05-25', '2026-05-26',
      '2026-06-04', '2026-06-05', '2026-06-14', '2026-06-23', '2026-06-24',
      '2026-07-03', '2026-07-04', '2026-07-13', '2026-07-22', '2026-07-23',
      '2026-08-01', '2026-08-02', '2026-08-11', '2026-08-12', '2026-08-21', '2026-08-22', '2026-08-31',
      '2026-09-01', '2026-09-10', '2026-09-19', '2026-09-20', '2026-09-29', '2026-09-30',
      '2026-10-09', '2026-10-10', '2026-10-19', '2026-10-20', '2026-10-29', '2026-10-30',
      '2026-11-08', '2026-11-17', '2026-11-18', '2026-11-27', '2026-11-28',
      '2026-12-07', '2026-12-08', '2026-12-17', '2026-12-18', '2026-12-27', '2026-12-28'
    ],
    '2027': [
      '2027-01-06', '2027-01-07', '2027-01-16', '2027-01-17', '2027-01-26', '2027-01-27',
      '2027-02-05', '2027-02-06', '2027-02-15', '2027-02-16', '2027-02-25', '2027-02-26',
      '2027-03-07', '2027-03-16', '2027-03-17', '2027-03-26', '2027-03-27',
      '2027-04-05', '2027-04-06', '2027-04-15', '2027-04-16', '2027-04-25', '2027-04-26',
      '2027-05-05', '2027-05-14', '2027-05-15', '2027-05-24', '2027-05-25',
      '2027-06-03', '2027-06-04', '2027-06-13', '2027-06-14', '2027-06-23', '2027-06-24',
      '2027-07-03', '2027-07-12', '2027-07-13', '2027-07-22', '2027-07-23',
      '2027-08-01', '2027-08-10', '2027-08-11', '2027-08-20', '2027-08-21', '2027-08-30', '2027-08-31',
      '2027-09-09', '2027-09-10', '2027-09-19', '2027-09-20', '2027-09-29',
      '2027-10-08', '2027-10-09', '2027-10-18', '2027-10-19', '2027-10-28',
      '2027-11-06', '2027-11-07', '2027-11-16', '2027-11-17', '2027-11-26', '2027-11-27',
      '2027-12-06', '2027-12-07', '2027-12-16', '2027-12-17', '2027-12-26', '2027-12-27'
    ]
  };
  var SONLESS_SET = {};
  Object.keys(SONLESS_DAYS).forEach(function (y) {
    SONLESS_DAYS[y].forEach(function (d) { SONLESS_SET[d] = true; });
  });
  function isSonless(iso) { return !!SONLESS_SET[validISO(iso)]; }

  /* ── 특수품목 추가금 ── */
  var SPECIALS = [
    { id: 'bigFridge', label: '대형 냉장고 (1,000L 이상·4도어)', short: '대형 냉장고', fee: 50000, note: '중량·부피 운반 인력 추가' },
    { id: 'piano', label: '피아노 (업라이트)', short: '피아노', fee: 150000, note: '전용 장비·전문 인력 필요' },
    { id: 'massage', label: '안마의자', short: '안마의자', fee: 80000, note: '중량물 — 2인 이상 운반' },
    { id: 'hanger', label: '시스템행거 분해·조립', short: '시스템행거', fee: 60000, note: '분해·재조립 공임' },
    { id: 'wallTv', label: '벽걸이 TV 해체·설치', short: '벽걸이 TV', fee: 50000, note: '설치기사 출장비 별도 가능' }
  ];
  var SPECIAL_MAP = {};
  SPECIALS.forEach(function (s) { SPECIAL_MAP[s.id] = s; });

  /* ── 견적 판정 기준 ── */
  var RANGE_LOW_RATE = 0.90;    /* 표준 견적 −10% */
  var RANGE_HIGH_RATE = 1.15;   /* 표준 견적 +15% */
  var OVER_RATE = 1.20;         /* 상한 +20% 초과 = 과다청구 의심 */
  var LOWBALL_RATE = 0.70;      /* 하한의 70% 미만 = 저가 함정 주의 */

  /* ── 프리셋 3종 ── */
  var PRESETS = [
    {
      id: 'one-room',
      label: '원룸 1톤 자취이사',
      sub: '5.49 CBM · 일반 · 사다리차',
      note: '원룸 5.49 CBM → 1톤 용달(적재율 91.5%), 일반이사, 출발 4층 사다리차·도착 3층 엘리베이터, 12km, 평일. 업체 견적 350,000원이면 표준 범위(293,000~375,000원) 안의 적정 견적입니다',
      data: {
        moveType: 'general', date: '2026-12-22', distanceKm: 12, sonlessManual: false, quote: 350000,
        items: { 'bed-single': 1, desk: 1, dresser: 1, fridge300: 1, washer: 1, microwave: 1, box: 6, hanger: 1 },
        origin: { method: 'ladder', floor: 4 },
        dest: { method: 'elevator', floor: 3 },
        specials: {}
      }
    },
    {
      id: 'two-room',
      label: '투룸 2.5톤 반포장',
      sub: '12.58 CBM · 반포장 · 손없는날',
      note: '투룸 12.58 CBM → 2.5톤, 반포장이사, 양쪽 엘리베이터(8층·12층), 9km, 12/27 일요일 손없는날·월말 할증 35%, 벽걸이 TV 포함. 업체 견적 1,850,000원은 표준 상한을 넘어 추가금 협의가 필요합니다',
      data: {
        moveType: 'semi', date: '2026-12-27', distanceKm: 9, sonlessManual: false, quote: 1850000,
        items: {
          'bed-queen': 1, wardrobe: 1, dresser: 1, sofa2: 1, table4: 1, fridge800: 1,
          washer: 1, dryer: 1, tv: 1, box: 15, hanger: 2
        },
        origin: { method: 'elevator', floor: 8 },
        dest: { method: 'elevator', floor: 12 },
        specials: { wallTv: true }
      }
    },
    {
      id: 'thirty-pyeong',
      label: '30평대 5톤 포장이사',
      sub: '25.36 CBM · 포장 · 양쪽 사다리차',
      note: '30평대 25.36 CBM → 5톤, 포장이사, 출발 15층·도착 12층 사다리차, 38km, 12/28 손없는날·월말 할증 25%, 대형 냉장고·안마의자·시스템행거·벽걸이 TV 포함. 업체 견적 3,900,000원은 표준 상한을 20% 넘어 과다청구가 의심됩니다',
      data: {
        moveType: 'full', date: '2026-12-28', distanceKm: 38, sonlessManual: false, quote: 3900000,
        items: {
          'bed-queen': 2, 'bed-single': 1, wardrobe: 2, dresser: 1, sofa3: 1, table4: 1, desk: 1,
          bookshelf: 1, fridge800: 1, kimchi: 1, washer: 1, dryer: 1, 'ac-stand': 1, tv: 1,
          tvstand: 1, microwave: 1, purifier: 1, box: 27, hanger: 5
        },
        origin: { method: 'ladder', floor: 15 },
        dest: { method: 'ladder', floor: 12 },
        specials: { bigFridge: true, massage: true, hanger: true, wallTv: true }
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
  function normLocation(raw) {
    var loc = raw || {};
    var method = MOVE_METHODS[loc.method] ? loc.method : 'ladder';
    var floor = clamp(Math.round(num(loc.floor)), 1, 60);
    return { method: method, floor: floor };
  }
  function normalize(rawInput) {
    var raw = rawInput || {};
    var items = {};
    var rawItems = raw.items || {};
    ITEMS.forEach(function (it) {
      var q = clamp(Math.round(num(rawItems[it.id])), 0, 99);
      if (q > 0) items[it.id] = q;
    });
    var specials = {};
    SPECIALS.forEach(function (s) {
      if (raw.specials && raw.specials[s.id]) specials[s.id] = true;
    });
    return {
      preset: raw.preset || null,
      today: validISO(raw.today) || todayISO(),
      moveType: MOVE_TYPES[raw.moveType] ? raw.moveType : 'general',
      date: validISO(raw.date),
      distanceKm: clamp(Math.round(max0(raw.distanceKm)), 0, 999),
      sonlessManual: !!raw.sonlessManual,
      quote: max0(Math.round(num(raw.quote))),
      items: items,
      origin: normLocation(raw.origin),
      dest: normLocation(raw.dest),
      specials: specials
    };
  }

  /* ── 날짜 판정 ── */
  function dateInfo(iso, manualSonless) {
    var info = {
      date: '', valid: false, weekday: -1, weekdayKo: '', weekend: false, monthEnd: false,
      sonless: false, sonlessTable: false, sonlessManual: !!manualSonless,
      rate: 0, parts: []
    };
    var dt = parseISO(iso);
    if (!dt) return info;
    var d = dt.getUTCDate();
    info.date = iso;
    info.valid = true;
    info.weekday = dt.getUTCDay();
    info.weekdayKo = WEEKDAY_KO[info.weekday];
    info.weekend = info.weekday === 0 || info.weekday === 6;
    info.monthEnd = d >= MONTH_END_DAY;
    info.sonlessTable = isSonless(iso);
    info.sonless = info.sonlessTable || info.sonlessManual;
    if (info.sonless) { info.parts.push({ key: 'sonless', label: '손없는날', rate: SURCHARGE.sonless }); info.rate += SURCHARGE.sonless; }
    if (info.weekend) { info.parts.push({ key: 'weekend', label: '주말', rate: SURCHARGE.weekend }); info.rate += SURCHARGE.weekend; }
    if (info.monthEnd) { info.parts.push({ key: 'monthEnd', label: '월말', rate: SURCHARGE.monthEnd }); info.rate += SURCHARGE.monthEnd; }
    info.rate = Math.round(info.rate * 100) / 100;
    return info;
  }
  function dateLabel(iso) {
    var dt = parseISO(iso);
    if (!dt) return '날짜 없음';
    var d = dt.getUTCDate();
    return iso + ' (' + WEEKDAY_KO[dt.getUTCDay()] + ')';
  }

  /* ── 층수별 단가 ── */
  function ladderBand(floor) {
    var f = Math.round(num(floor));
    for (var i = 0; i < LADDER_BANDS.length; i++) {
      var b = LADDER_BANDS[i];
      if (f >= b.from && f <= b.to) return b;
    }
    return null;
  }
  function ladderFee(floor) {
    var f = Math.round(num(floor));
    if (f < 2) return 0;
    var b = ladderBand(f);
    return b ? b.fee : LADDER_BANDS[LADDER_BANDS.length - 1].fee;
  }
  function ladderSize(floor) {
    var f = Math.round(num(floor));
    for (var i = 0; i < LADDER_SIZES.length; i++) {
      if (f >= LADDER_SIZES[i].from && f <= LADDER_SIZES[i].to) return LADDER_SIZES[i].size;
    }
    return LADDER_SIZES[LADDER_SIZES.length - 1].size;
  }
  function elevatorHoistFee(floor) {
    var f = Math.round(num(floor));
    for (var i = 0; i < ELEV_HOIST_BANDS.length; i++) {
      var b = ELEV_HOIST_BANDS[i];
      if (f >= b.from && f <= b.to) return b.fee;
    }
    return 0;
  }
  function stairsFee(floor) {
    var f = Math.round(num(floor));
    return f <= 1 ? 0 : (f - 1) * STAIR_PER_FLOOR;
  }
  function locationFee(loc, truckId) {
    var floor = clamp(Math.round(num(loc && loc.floor)), 1, 60);
    var method = loc && MOVE_METHODS[loc.method] ? loc.method : 'ladder';
    var out = {
      method: method, methodLabel: MOVE_METHODS[method].label, floor: floor,
      fee: 0, base: 0, hoist: 0, rule: '', note: '', size: ''
    };
    if (floor <= 1) {
      out.rule = '1층 — 상하차 장비 없음';
      out.note = '1층은 사다리차·엘리베이터·계단 비용이 없습니다';
      return out;
    }
    if (method === 'ladder') {
      out.base = ladderFee(floor);
      out.fee = out.base;
      out.size = ladderSize(floor);
      out.rule = '사다리차 1회 · ' + floor + '층 · 필요 장비 ' + out.size;
      if (floor >= 27) out.note = '27층 이상은 협의 단가입니다';
      else if (floor >= 25) out.note = '25층 이상 고층 사다리차 — 협의 단가가 붙을 수 있습니다';
    } else if (method === 'elevator') {
      out.base = ELEV_BASE[truckId] || ELEV_BASE.t1;
      out.hoist = elevatorHoistFee(floor);
      out.fee = out.base + out.hoist;
      out.rule = '관리사무소 사용료 ' + fmt(out.base) + '원' + (out.hoist > 0 ? ' + 고층 양중비 ' + fmt(out.hoist) + '원' : ' · 6층 미만 양중비 없음');
      if (floor >= 11) out.note = '고층 양중비 포함 — 관리사무소 규정에 따라 사용료가 다를 수 있습니다';
    } else {
      out.base = stairsFee(floor);
      out.fee = out.base;
      out.rule = '계단 ' + (floor - 1) + '개 층 × ' + fmt(STAIR_PER_FLOOR) + '원';
      if (floor >= 5) out.note = '5층 이상 계단 운반은 과다 요금·사고 위험 — 사다리차·엘리베이터 권장';
    }
    return out;
  }

  /* ── 거리 할증 ── */
  function distanceCalc(km, truckId) {
    var k = clamp(Math.round(max0(km)), 0, 999);
    var rate = DIST_RATE[truckId] || DIST_RATE.t1;
    var extra = Math.max(0, k - DIST_INCLUDED_KM);
    return {
      km: k, includedKm: DIST_INCLUDED_KM, extraKm: extra, rate: rate, fee: extra * rate,
      long: k >= DIST_LONG_KM
    };
  }

  /* ── 차량 판정 ── */
  function pickTruck(cbm) {
    var i;
    if (!(cbm > 0)) return { index: 0, overflow: false };
    for (i = 0; i < TRUCKS.length; i++) {
      if (cbm <= TRUCKS[i].capacity + 1e-9) return { index: i, overflow: false };
    }
    return { index: TRUCKS.length - 1, overflow: true };
  }

  /* ── 핵심 계산 ── */
  function compute(rawInput) {
    var input = normalize(rawInput);
    var items = [], cbmRaw = 0;
    var byCat = { furn: 0, appl: 0, box: 0 };
    ITEMS.forEach(function (it) {
      var qty = input.items[it.id] || 0;
      if (qty <= 0) return;
      var subRaw = it.cbm * qty;
      cbmRaw += subRaw;
      byCat[it.cat] += subRaw;
      items.push({
        id: it.id, name: it.name, cbm: it.cbm, qty: qty,
        subtotal: round2(subRaw), cat: it.cat, catLabel: ITEM_CATS[it.cat]
      });
    });
    var cbm = round2(cbmRaw);
    byCat.furn = round2(byCat.furn);
    byCat.appl = round2(byCat.appl);
    byCat.box = round2(byCat.box);

    var pk = pickTruck(cbmRaw);
    var truck = TRUCKS[pk.index];
    var nextTruck = TRUCKS[pk.index + 1] || null;
    var loadPct = cbmRaw > 0 ? cbmRaw / truck.capacity : 0;
    var truckRes = {
      id: truck.id, label: truck.label, short: truck.short, capacity: truck.capacity,
      note: truck.note, index: pk.index, overflow: pk.overflow,
      loadPct: loadPct, freeCbm: round2(truck.capacity - cbmRaw),
      next: nextTruck ? { id: nextTruck.id, label: nextTruck.label, capacity: nextTruck.capacity } : null
    };

    var mt = MOVE_TYPES[input.moveType];
    var base = PACKAGE[truck.id][input.moveType];

    var origin = locationFee(input.origin, truck.id);
    var dest = locationFee(input.dest, truck.id);
    var workTotal = origin.fee + dest.fee;

    var dist = distanceCalc(input.distanceKm, truck.id);

    var specials = [];
    var specialTotal = 0;
    SPECIALS.forEach(function (sp) {
      if (!input.specials[sp.id]) return;
      specials.push({ id: sp.id, label: sp.label, short: sp.short, fee: sp.fee, note: sp.note });
      specialTotal += sp.fee;
    });

    var dInfo = dateInfo(input.date, input.sonlessManual);
    var surchargeBase = base + dist.fee;
    var dateSurcharge = round(surchargeBase * dInfo.rate);

    var subtotal = base + workTotal + dist.fee + specialTotal;
    var expected = subtotal + dateSurcharge;

    var low = roundTo(expected * RANGE_LOW_RATE, 1000);
    var high = roundTo(expected * RANGE_HIGH_RATE, 1000);
    var warnHigh = roundTo(high * OVER_RATE, 1000);

    var quote = {
      amount: input.quote, entered: input.quote > 0,
      level: 'none', levelLabel: '견적 미입력',
      diff: 0, diffPct: 0, vsLow: 0, vsHigh: 0, ratio: 0
    };
    if (input.quote > 0) {
      var q = input.quote;
      quote.diff = q - expected;
      quote.diffPct = expected > 0 ? quote.diff / expected : 0;
      quote.vsLow = q - low;
      quote.vsHigh = q - high;
      quote.ratio = expected > 0 ? q / expected : 0;
      if (q > warnHigh) { quote.level = 'bad'; quote.levelLabel = '과다청구 의심'; }
      else if (q > high) { quote.level = 'warn'; quote.levelLabel = '주의'; }
      else if (q < low * LOWBALL_RATE) { quote.level = 'warn'; quote.levelLabel = '주의'; }
      else { quote.level = 'ok'; quote.levelLabel = '적정'; }
    }

    return {
      input: input,
      items: items,
      cbm: cbm,
      cbmRaw: cbmRaw,
      byCat: byCat,
      itemCount: items.reduce(function (s, it) { return s + it.qty; }, 0),
      truck: truckRes,
      moveType: { id: mt.id, label: mt.label, short: mt.short, desc: mt.desc },
      base: base,
      origin: origin,
      dest: dest,
      workTotal: workTotal,
      distance: dist,
      specials: specials,
      specialTotal: specialTotal,
      dateInfo: dInfo,
      surchargeBase: surchargeBase,
      dateSurcharge: dateSurcharge,
      subtotal: subtotal,
      expected: expected,
      range: { low: low, high: high, warnHigh: warnHigh, lowRate: RANGE_LOW_RATE, highRate: RANGE_HIGH_RATE, overRate: OVER_RATE, lowballRate: LOWBALL_RATE },
      quote: quote
    };
  }

  /* ── 판정 ── */
  function judge(res) {
    var f = [];
    var q = res.quote;
    var r = res.range;
    var level, label, title, sub;

    if (!q.entered) {
      level = 'none'; label = '견적 미입력';
      title = '표준 견적 ' + fmt(r.low) + '~' + fmt(r.high) + '원';
      sub = '업체 견적서 금액을 넣으면 적정·주의·과다청구 의심을 판정합니다';
      f.push({ key: 'quote', level: 'info', text: '업체 견적 금액 미입력 — 표준 견적 ' + fmt(res.expected) + '원, 적정 범위 ' + fmt(r.low) + '~' + fmt(r.high) + '원', detail: '견적서 금액을 입력하면 상한 초과·과다청구 여부를 바로 판정합니다' });
    } else if (q.level === 'bad') {
      level = 'bad'; label = '과다청구 의심';
      title = '업체 견적 ' + fmt(q.amount) + '원 — 표준 상한보다 ' + fmt(q.amount - r.high) + '원 높음';
      sub = '표준 범위 ' + fmt(r.low) + '~' + fmt(r.high) + '원 · 과다청구 의심 — 항목별 추가금 내역을 서면으로 요구하세요';
      f.push({ key: 'quote', level: 'bad', text: '업체 견적 ' + fmt(q.amount) + '원 — 표준 상한 ' + fmt(r.high) + '원보다 ' + fmt(q.amount - r.high) + '원(' + pct((q.amount - r.high) / r.high) + ') 높음', detail: '과다청구 기준(상한 +20% = ' + fmt(r.warnHigh) + '원)을 넘었습니다 · 다른 업체 견적과 같은 조건으로 비교하세요', amount: q.amount - r.high });
    } else if (q.level === 'warn' && q.amount > r.high) {
      level = 'warn'; label = '주의';
      title = '업체 견적 ' + fmt(q.amount) + '원 — 표준 상한보다 ' + fmt(q.amount - r.high) + '원 높음';
      sub = '표준 범위 ' + fmt(r.low) + '~' + fmt(r.high) + '원 · 추가금 협의 필요 — 사다리차·특수품목·할증 포함 여부를 확인하세요';
      f.push({ key: 'quote', level: 'warn', text: '업체 견적 ' + fmt(q.amount) + '원 — 표준 상한 ' + fmt(r.high) + '원보다 ' + fmt(q.amount - r.high) + '원(' + pct((q.amount - r.high) / r.high) + ') 높음 · 추가금 협의 필요', detail: '표준 견적 ' + fmt(res.expected) + '원 대비 ' + signed(q.diff) + '원 (' + pct(q.diffPct) + ') · 초과 항목을 항목별로 소명 요청하세요', amount: q.amount - r.high });
    } else if (q.level === 'warn' && q.amount < r.low) {
      level = 'warn'; label = '주의';
      title = '업체 견적 ' + fmt(q.amount) + '원 — 표준 하한의 70% 미만';
      sub = '지나치게 낮은 견적 — 현장 추가금 함정을 확인하고 포함 범위를 서면으로 못 박으세요';
      f.push({ key: 'quote', level: 'warn', text: '업체 견적 ' + fmt(q.amount) + '원 — 표준 하한 ' + fmt(r.low) + '원의 70% 미만 · 저가 함정 주의', detail: '사다리차·특수품목·할증이 빠진 견적일 수 있습니다 · 계약서 특약으로 추가금 없음을 명시하세요', amount: r.low - q.amount });
    } else if (q.amount < r.low) {
      level = 'ok'; label = '적정';
      title = '업체 견적 ' + fmt(q.amount) + '원 — 표준 하한보다 ' + fmt(r.low - q.amount) + '원 낮음';
      sub = '표준 범위 ' + fmt(r.low) + '~' + fmt(r.high) + '원 · 포함 범위(사다리차·특수품목·할증)가 빠지지 않았는지 확인하세요';
      f.push({ key: 'quote', level: 'ok', text: '업체 견적 ' + fmt(q.amount) + '원 — 표준 하한보다 ' + fmt(r.low - q.amount) + '원 낮은 범위 안 견적', detail: '표준 견적 ' + fmt(res.expected) + '원 대비 ' + signed(q.diff) + '원 (' + pct(q.diffPct) + ') · 포함 범위를 견적서로 확인하세요', amount: 0 });
    } else {
      level = 'ok'; label = '적정';
      title = '업체 견적 ' + fmt(q.amount) + '원 — 적정 범위';
      sub = '표준 견적 ' + fmt(res.expected) + '원 대비 ' + signed(q.diff) + '원 (' + pct(q.diffPct) + ') · 추가금 항목이 모두 포함됐는지 확인하세요';
      f.push({ key: 'quote', level: 'ok', text: '업체 견적 ' + fmt(q.amount) + '원 — 적정 범위(' + fmt(r.low) + '~' + fmt(r.high) + '원) 안', detail: '표준 견적 ' + fmt(res.expected) + '원 대비 ' + signed(q.diff) + '원 (' + pct(q.diffPct) + ')', amount: 0 });
    }

    /* 적재·차량 */
    var t = res.truck;
    if (res.cbm <= 0) {
      f.push({ key: 'load', level: 'warn', text: '짐을 하나도 선택하지 않았습니다', detail: '가구·가전·박스 품목을 체크하면 총 CBM과 권장 차량을 계산합니다' });
    } else if (t.overflow) {
      f.push({ key: 'load', level: 'bad', text: '총 ' + res.cbm + ' CBM — 5톤+1톤(' + t.capacity + ' CBM)으로도 부족', detail: '5톤 2대 또는 7.5톤 별도 견적이 필요합니다 · 적재율 ' + pct(t.loadPct), amount: 0 });
    } else if (t.loadPct > 0.95) {
      f.push({ key: 'load', level: 'warn', text: '적재율 ' + pct(t.loadPct) + ' — ' + t.label + ' 적재 한계선', detail: '여유 ' + t.freeCbm + ' CBM · ' + (t.next ? '다음 톤수(' + t.next.label + ') 또는 짐 정리를 검토하세요' : '추가 차량을 검토하세요') });
    } else if (t.loadPct >= 0.80) {
      f.push({ key: 'load', level: 'ok', text: '적재율 ' + pct(t.loadPct) + ' — ' + t.label + ' 권장 (여유 ' + t.freeCbm + ' CBM)', detail: '총 ' + res.cbm + ' CBM ÷ ' + t.capacity + ' CBM · 포장 여유분 포함 범위' });
    } else if (t.loadPct >= 0.55) {
      f.push({ key: 'load', level: 'ok', text: '적재율 ' + pct(t.loadPct) + ' — ' + t.label + ' 여유 ' + t.freeCbm + ' CBM', detail: '총 ' + res.cbm + ' CBM ÷ ' + t.capacity + ' CBM' });
    } else {
      f.push({ key: 'load', level: 'info', text: '적재율 ' + pct(t.loadPct) + ' — ' + t.label + '에 여유 ' + t.freeCbm + ' CBM', detail: '한 단계 아래 차량(' + (t.index > 0 ? TRUCKS[t.index - 1].label : '1톤 용달') + ')과 견적을 비교해 보세요' });
    }

    /* 작업 조건 */
    function workFindings(loc, tag) {
      if (loc.floor <= 1) return;
      if (loc.method === 'stairs' && loc.floor >= 5) {
        f.push({ key: tag + '-stairs', level: 'warn', text: tag + ' 계단 작업 ' + loc.floor + '층 — 계단 할증 ' + fmt(loc.fee) + '원', detail: '5층 이상 계단 운반은 과다 요금·안전사고 위험 · 사다리차·엘리베이터를 권장합니다', amount: loc.fee });
      } else if (loc.method === 'stairs') {
        f.push({ key: tag + '-stairs', level: 'info', text: tag + ' 계단 작업 ' + loc.floor + '층 — ' + (loc.floor - 1) + '개 층 × ' + fmt(STAIR_PER_FLOOR) + '원 = ' + fmt(loc.fee) + '원', detail: '계단 폭·짐 크기에 따라 실제 작업이 어려울 수 있습니다' });
      } else if (loc.method === 'ladder' && loc.floor >= 25) {
        f.push({ key: tag + '-ladder', level: 'warn', text: tag + ' 사다리차 ' + loc.floor + '층 — 표준 ' + fmt(loc.fee) + '원 · 협의 단가', detail: '25층 이상 고층 사다리차 · 장애물·전선·바람에 따라 추가 요금이 붙을 수 있습니다', amount: loc.fee });
      } else if (loc.method === 'elevator' && loc.hoist > 0) {
        f.push({ key: tag + '-elev', level: 'info', text: tag + ' 엘리베이터 ' + loc.floor + '층 — 사용료 ' + fmt(loc.base) + '원 + 고층 양중비 ' + fmt(loc.hoist) + '원', detail: '관리사무소 규정에 따라 사용료가 0~20만 원까지 다르므로 사전 확인이 필요합니다', amount: loc.fee });
      } else if (loc.method === 'ladder') {
        f.push({ key: tag + '-ladder', level: 'info', text: tag + ' 사다리차 ' + loc.floor + '층 — ' + fmt(loc.fee) + '원 (' + loc.size + '급)', detail: '사다리차 5톤 기준 표준단가 1회 · 재세팅 시 추가 요금 확인', amount: loc.fee });
      } else if (loc.method === 'elevator') {
        f.push({ key: tag + '-elev', level: 'info', text: tag + ' 엘리베이터 ' + loc.floor + '층 — 관리사무소 사용료 ' + fmt(loc.base) + '원', detail: '6층 미만은 양중비 없음', amount: loc.fee });
      }
    }
    workFindings(res.origin, '출발');
    workFindings(res.dest, '도착');

    /* 특수품목 */
    res.specials.forEach(function (sp) {
      if (sp.id === 'piano') f.push({ key: 'sp-piano', level: 'warn', text: '피아노 운반 ' + fmt(sp.fee) + '원 — 사다리차·전용 장비 확인', detail: '엘리베이터 반입이 어려우면 사다리차·계단·전문 인력이 필요해 별도 요금이 붙을 수 있습니다', amount: sp.fee });
      else if (sp.id === 'bigFridge') f.push({ key: 'sp-bigFridge', level: 'info', text: '대형 냉장고 ' + fmt(sp.fee) + '원 — 문폭·엘리베이터 크기 확인', detail: '엘리베이터를 못 타면 사다리차가 필요하고, 냉장고 본체(1.8CBM)가 아닌 추가 인력·장비 비용입니다', amount: sp.fee });
      else if (sp.id === 'wallTv') f.push({ key: 'sp-wallTv', level: 'info', text: '벽걸이 TV 해체·설치 ' + fmt(sp.fee) + '원', detail: '설치기사 출장비·브라켓은 별도일 수 있습니다', amount: sp.fee });
      else if (sp.id === 'massage') f.push({ key: 'sp-massage', level: 'info', text: '안마의자 ' + fmt(sp.fee) + '원 — 중량물 2인 이상 운반', detail: '계단·엘리베이터 크기에 따라 별도 요금이 붙을 수 있습니다', amount: sp.fee });
      else if (sp.id === 'hanger') f.push({ key: 'sp-hanger', level: 'info', text: '시스템행거 분해·조립 ' + fmt(sp.fee) + '원', detail: '분해·재조립 공임 — 포장이사에 포함됐는지 견적서에서 확인하세요', amount: sp.fee });
    });

    /* 날짜 할증 */
    var di = res.dateInfo;
    if (res.dateSurcharge > 0) {
      var partsTxt = di.parts.map(function (p) { return p.label + ' +' + Math.round(p.rate * 100) + '%'; }).join(' · ');
      var lvl = di.rate >= 0.30 ? 'warn' : 'info';
      f.push({ key: 'date', level: lvl, text: '날짜 할증 ' + pct(di.rate, 0) + ' — ' + partsTxt + ' = ' + fmt(res.dateSurcharge) + '원', detail: dateLabel(di.date) + (di.sonlessTable ? ' · 손없는날(음력 9·0일)' : '') + ' · 기본 운임 + 거리 할증에 적용', amount: res.dateSurcharge });
    } else if (di.valid && !di.weekend && !di.monthEnd) {
      f.push({ key: 'date', level: 'ok', text: '평일 비수기 — 날짜 할증 없음', detail: dateLabel(di.date) });
    }

    /* 거리 */
    if (res.distance.extraKm > 0) {
      f.push({ key: 'distance', level: res.distance.long ? 'warn' : 'info', text: (res.distance.long ? '장거리 이사 — ' : '') + '거리 할증 ' + res.distance.extraKm + 'km × ' + fmt(res.distance.rate) + '원 = ' + fmt(res.distance.fee) + '원', detail: '기본 ' + DIST_INCLUDED_KM + 'km 포함 · 통행료·주차비는 별도입니다' + (res.distance.long ? ' · 장거리 이사 — 왕복 공차·숙식 포함 여부를 견적서에 명시하세요' : ''), amount: res.distance.fee });
    }

    return { level: level, label: label, title: title, sub: sub, findings: f };
  }

  /* ── 체크리스트 ── */
  function checklist(res) {
    var out = [];
    function add(g, t) { out.push({ group: g, text: t }); }
    var G1 = '계약 전 — 업체·견적 확인';
    add(G1, '화물자동차 운송사업 허가 업체인지, 화물 배상책임보험(적재물배상) 가입 증권을 확인한다');
    add(G1, '전화·문자 견적만 믿지 말고 방문견적 또는 화상견적을 받는다');
    add(G1, '같은 조건(톤수·이사 형태·층수·작업 방식·거리·날짜)으로 2~3곳 견적을 받아 항목별로 나란히 비교한다');
    add(G1, '최저가가 아니라 "계약서에 적힌 총액" 기준으로 비교하고, 추가금 발생 조건을 먼저 묻는다');
    var G2 = '견적서·계약서';
    add(G2, '계약서에 운임 총액(부가세 포함 여부), 차량 톤수·대수, 포장 범위를 명시한다');
    add(G2, '사다리차·엘리베이터 사용료·계단 작업비·거리 할증·손없는날/주말 할증·특수품목 비용을 항목별로 적는다');
    add(G2, '계약금은 운임 총액의 10% 이내로 한다 (이사화물 표준약관 제6조)');
    add(G2, '계약서에 "기재된 운임 외 추가 청구 금지"와 "수고비 등 어떠한 명목의 금액도 추가 청구하지 않는다" 특약을 넣는다 (표준약관 제8조 제2·3항)');
    add(G2, '고객 해제 시 인수일 1일 전이면 계약금, 당일이면 계약금 배액 — 취소·변경 수수료 기준을 확인한다 (표준약관 제9조)');
    if (res.dateSurcharge > 0) add(G2, '날짜 할증 ' + pct(res.dateInfo.rate, 0) + '(' + fmt(res.dateSurcharge) + '원)이 견적 총액에 반영됐는지 확인한다');
    if (res.origin.method === 'ladder' || res.dest.method === 'ladder') add(G2, '사다리차는 출발지·도착지 각각 1회 요금이다 — 재세팅·대기료 조건을 계약서에 적는다');
    if (res.origin.method === 'elevator' || res.dest.method === 'elevator') add(G2, '엘리베이터 사용료는 관리사무소에 전화해 이사 날짜·시간 사용 가능 여부와 사용료를 미리 확인한다');
    if (res.origin.method === 'stairs' || res.dest.method === 'stairs') add(G2, '계단 작업 층수와 할증 금액(' + fmt(res.origin.method === 'stairs' ? res.origin.fee : res.dest.fee) + '원)을 견적서에 적는다');
    res.specials.forEach(function (sp) {
      add(G2, sp.short + ' 추가금 ' + fmt(sp.fee) + '원 — 견적서에 별도 항목인지 포함인지 표시한다');
    });
    if (res.quote.entered && res.quote.level !== 'ok') {
      add(G2, '협상 문구: "표준 상한 ' + fmt(res.range.high) + '원 대비 ' + fmt(Math.max(0, res.quote.amount - res.range.high)) + '원 높습니다. 초과 항목과 금액을 서면으로 소명해 주세요"');
    }
    var G3 = '당일 현장';
    add(G3, '약속한 차량 톤수·대수·사다리차·인원이 현장에 왔는지 사진으로 남긴다');
    add(G3, '사다리차 재세팅·대기료·수고비·식대·주차비 등 계약서에 없는 추가 청구는 응하지 않는다');
    add(G3, '"짐이 예상보다 많다"며 차량·인력을 추가할 때는 사전 고지·서면 동의가 없으면 추가금을 지급하지 않는다');
    add(G3, '운반 전후 파손 부위를 사진·영상으로 찍어 두고, 귀중품·고가품은 직접 운반한다');
    add(G3, '요금은 약정한 잔금 지급 시점(일반이사는 전부 인도 확인 후, 포장이사는 정리 확인 후)에 지급한다 (표준약관 제8조 제1항)');
    var G4 = '사고·배상';
    add(G4, '파손·분실은 현장에서 바로 확인하고 사고증명서 발급을 요청한다 (1년 내 요청 가능 · 표준약관 제19조)');
    add(G4, '배상 합의가 안 되면 한국소비자원(1372) 상담·분쟁조정을 신청한다');
    add(G4, '계약서·견적서·입금 내역·현장 사진을 모두 보관한다');
    var G5 = '최종 확인';
    add(G5, '이 체크리스트와 계약서 특약 문구를 이사 전날까지 문자·카톡으로 업체에 확인받는다');
    return out;
  }
  function checklistText(res) {
    var cl = checklist(res);
    var lines = ['[MoveQuote Guard] 현장 바가지 방어 체크리스트'];
    var last = '';
    cl.forEach(function (c) {
      if (c.group !== last) { lines.push('', '■ ' + c.group); last = c.group; }
      lines.push('□ ' + c.text);
    });
    lines.push('', '※ 참고용 체크리스트 — 실제 계약 조건은 견적서·계약서와 이사화물 표준약관(공정거래위원회 제10035호)으로 확인하세요');
    return lines.join('\n');
  }

  /* ── 계약서 특약 문구 ── */
  function clauseText(res) {
    var q = res.quote;
    var totalTxt = q.entered ? fmt(q.amount) : fmt(res.range.high);
    var quoteNote = q.entered ? '' : ' (표준 견적 ' + fmt(res.range.low) + '~' + fmt(res.range.high) + '원 범위에서 기재)';
    var specTxt = res.specials.length ? res.specials.map(function (s) { return s.short; }).join('·') : '없음';
    var workTxt = [];
    if (res.origin.fee > 0) workTxt.push('출발지 ' + res.origin.methodLabel + ' ' + res.origin.floor + '층 ' + fmt(res.origin.fee) + '원');
    else workTxt.push('출발지 1층 장비 없음');
    if (res.dest.fee > 0) workTxt.push('도착지 ' + res.dest.methodLabel + ' ' + res.dest.floor + '층 ' + fmt(res.dest.fee) + '원');
    else workTxt.push('도착지 1층 장비 없음');
    var dateTxt = res.dateSurcharge > 0
      ? res.dateInfo.parts.map(function (p) { return p.label + ' +' + Math.round(p.rate * 100) + '%'; }).join('·') + ' (' + fmt(res.dateSurcharge) + '원)'
      : '없음 (평일 비수기)';
    var distTxt = res.distance.extraKm > 0 ? (res.distance.km + 'km · 초과 ' + res.distance.extraKm + 'km 할증 ' + fmt(res.distance.fee) + '원') : (res.distance.km + 'km (기본 10km 이내)');

    var L = [];
    L.push('[이사 계약서 특약 문구 — MoveQuote Guard]');
    L.push('※ 계약서 특약란 또는 문자·카톡 확인 메시지에 그대로 붙여 넣으세요');
    L.push('');
    L.push('1. 본 계약의 총 운임은 금 ' + totalTxt + '원(부가세 포함 여부: 확인)으로 하며, 차량 ' + res.truck.label + ' 운송비, ' + workTxt.join(', ') + ', 거리(' + distTxt + '), 특수품목(' + specTxt + '), 날짜 할증(' + dateTxt + ')을 모두 포함한 금액이다.' + quoteNote);
    L.push('2. 운송인은 계약서에 기재된 운임을 초과하여 청구하지 못한다. 고객의 책임 있는 사유로 금액이 초과되는 경우에도 사전에 고지하고 고객의 서면 동의를 받은 한도에서만 청구한다(이사화물 표준약관 제8조 제2항).');
    L.push('3. 운송인은 운임 및 초과운임 외에 수고비·식대·장비비 등 어떠한 명목의 금액도 추가로 청구하지 않는다(이사화물 표준약관 제8조 제3항).');
    L.push('4. 차량은 ' + res.truck.label + '(적재 ' + res.truck.capacity + ' CBM), 이사 형태는 ' + res.moveType.label + '(' + res.moveType.desc + ')로 하며, 짐은 별첨 품목표(총 ' + res.cbm + ' CBM)와 같다.');
    L.push('5. 계약금은 운임 총액의 10% 이내로 하며(표준약관 제6조), 계약 해제 시 인수일 1일 전까지 통지하면 계약금, 인수일 당일 통지하면 계약금의 배액을 손해배상한다(표준약관 제9조 제1항).');
    L.push('6. 이삿짐의 멸실·훼손·인도 지연은 운송인이 배상하며, 고객은 사고증명서 발급을 요청할 수 있다(표준약관 제14조·제19조).');
    L.push('7. 계약서에 없는 추가금(사다리차 재세팅, 대기료, 인력 추가, 포장재 추가, 주차비·통행료 등)은 고객의 사전 서면 동의 없이 청구할 수 없다.');
    L.push('8. 견적 총액이 표준 견적 범위 ' + fmt(res.range.low) + '~' + fmt(res.range.high) + '원을 넘을 경우, 초과 사유와 항목별 금액을 서면으로 제시한다.');
    return L.join('\n');
  }

  /* ── 요약 ── */
  function summaryText(input, res, j) {
    var L = [];
    L.push('[이사 견적 요약 — MoveQuote Guard]');
    var di = res.dateInfo;
    L.push('조건: ' + res.moveType.label + ' · ' + (di.valid ? dateLabel(di.date) : '날짜 미정') + ' · 이동 ' + res.distance.km + 'km');
    L.push('짐: ' + res.items.length + '종 ' + res.itemCount + '점 · 총 ' + res.cbm + ' CBM → 권장 ' + res.truck.label + ' (적재율 ' + pct(res.truck.loadPct) + ', 여유 ' + res.truck.freeCbm + ' CBM)');
    L.push('작업: 출발 ' + res.origin.methodLabel + ' ' + res.origin.floor + '층 ' + fmt(res.origin.fee) + '원 · 도착 ' + res.dest.methodLabel + ' ' + res.dest.floor + '층 ' + fmt(res.dest.fee) + '원');
    L.push('기본 운임: ' + fmt(res.base) + '원 (' + res.truck.label + ' ' + res.moveType.label + ')');
    L.push('거리 할증: ' + fmt(res.distance.fee) + '원' + (res.distance.extraKm > 0 ? (' (기본 10km + ' + res.distance.extraKm + 'km × ' + fmt(res.distance.rate) + '원)') : ' (기본 10km 이내)'));
    L.push('특수품목: ' + (res.specials.length ? res.specials.map(function (s) { return s.short + ' ' + fmt(s.fee) + '원'; }).join(' · ') + ' = ' + fmt(res.specialTotal) + '원' : '없음'));
    L.push('날짜 할증: ' + (res.dateSurcharge > 0 ? res.dateInfo.parts.map(function (p) { return p.label + ' +' + Math.round(p.rate * 100) + '%'; }).join(' · ') + ' = ' + fmt(res.dateSurcharge) + '원' : '없음'));
    L.push('표준 견적: ' + fmt(res.expected) + '원 (적정 범위 ' + fmt(res.range.low) + '~' + fmt(res.range.high) + '원 · 과다청구 기준 ' + fmt(res.range.warnHigh) + '원 초과)');
    L.push('업체 견적: ' + (res.quote.entered ? fmt(res.quote.amount) + '원 (표준 대비 ' + signed(res.quote.diff) + '원, ' + pct(res.quote.diffPct) + ')' : '미입력'));
    L.push('판정: ' + j.label + ' — ' + j.title);
    var bads = j.findings.filter(function (f) { return f.level === 'bad' || f.level === 'warn'; }).slice(0, 5);
    if (bads.length) {
      L.push('주요 지적:');
      bads.forEach(function (f, i) { L.push('  ' + (i + 1) + ') ' + f.text); });
    } else {
      L.push('주요 지적: 없음');
    }
    L.push('※ 참고용 시뮬레이션 — 실제 견적은 방문견적·현장 조건에 따라 달라질 수 있습니다. 계약은 이사화물 표준약관 기준으로 확인하세요');
    return L.join('\n');
  }

  /* ── CSV ── */
  function csvCell(v) {
    var s = v == null ? '' : String(v);
    if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  var CSV_HEADER = ['구분', '항목', '수량', '단가(원)', '금액(원)', '비고'];
  function csvText(res) {
    var j = judge(res);
    var lines = [CSV_HEADER.join(',')];
    res.items.forEach(function (it) {
      lines.push(['짐', csvCell(it.name), it.qty, '', '', csvCell(it.cbm + ' CBM × ' + it.qty + ' = ' + it.subtotal + ' CBM · ' + it.catLabel)].join(','));
    });
    lines.push(['차량', csvCell('권장 ' + res.truck.label + ' (적재율 ' + pct(res.truck.loadPct) + ')'), 1, '', '', csvCell('총 ' + res.cbm + ' CBM / 적재 ' + res.truck.capacity + ' CBM · 여유 ' + res.truck.freeCbm + ' CBM')].join(','));
    lines.push(['비용', csvCell('기본 운임 (' + res.moveType.label + ' · ' + res.truck.label + ')'), 1, res.base, res.base, ''].join(','));
    lines.push(['비용', csvCell('출발지 ' + res.origin.methodLabel + ' ' + res.origin.floor + '층'), 1, res.origin.fee, res.origin.fee, csvCell(res.origin.rule)].join(','));
    lines.push(['비용', csvCell('도착지 ' + res.dest.methodLabel + ' ' + res.dest.floor + '층'), 1, res.dest.fee, res.dest.fee, csvCell(res.dest.rule)].join(','));
    lines.push(['비용', csvCell('거리 할증 (초과 ' + res.distance.extraKm + 'km)'), res.distance.extraKm, res.distance.rate, res.distance.fee, csvCell('기본 ' + res.distance.includedKm + 'km 포함 · 총 ' + res.distance.km + 'km')].join(','));
    res.specials.forEach(function (sp) {
      lines.push(['비용', csvCell('특수품목 — ' + sp.label), 1, sp.fee, sp.fee, csvCell(sp.note)].join(','));
    });
    lines.push(['비용', csvCell('날짜 할증' + (res.dateSurcharge > 0 ? ' (' + res.dateInfo.parts.map(function (p) { return p.label + ' +' + Math.round(p.rate * 100) + '%'; }).join(' · ') + ')' : '')), '', '', res.dateSurcharge, csvCell('기본 운임 + 거리 할증 기준 · ' + (res.dateInfo.valid ? dateLabel(res.dateInfo.date) : '날짜 미정'))].join(','));
    lines.push(['합계', csvCell('표준 견적'), 1, '', res.expected, csvCell('적정 범위 ' + res.range.low + '~' + res.range.high + '원 · 과다청구 기준 ' + res.range.warnHigh + '원 초과')].join(','));
    lines.push(['판정', csvCell('업체 견적'), 1, '', res.quote.amount, csvCell(j.label + ' — ' + j.title)].join(','));
    lines.push(['판정', csvCell('표준 대비 차이'), '', '', res.quote.entered ? res.quote.diff : '', csvCell(res.quote.entered ? (signed(res.quote.diff) + '원 · ' + pct(res.quote.diffPct)) : '견적 미입력')].join(','));
    return lines.join('\n');
  }

  return {
    VERSION: VERSION,
    ITEM_CATS: ITEM_CATS, ITEM_CAT_ORDER: ITEM_CAT_ORDER, ITEMS: ITEMS, ITEM_MAP: ITEM_MAP,
    TRUCKS: TRUCKS, TRUCK_MAP: TRUCK_MAP, MOVE_TYPES: MOVE_TYPES, MOVE_TYPE_ORDER: MOVE_TYPE_ORDER,
    PACKAGE: PACKAGE,
    MOVE_METHODS: MOVE_METHODS, MOVE_METHOD_ORDER: MOVE_METHOD_ORDER,
    LADDER_BANDS: LADDER_BANDS, LADDER_SIZES: LADDER_SIZES, ELEV_BASE: ELEV_BASE,
    ELEV_HOIST_BANDS: ELEV_HOIST_BANDS, STAIR_PER_FLOOR: STAIR_PER_FLOOR,
    DIST_INCLUDED_KM: DIST_INCLUDED_KM, DIST_RATE: DIST_RATE, DIST_LONG_KM: DIST_LONG_KM,
    SURCHARGE: SURCHARGE, MONTH_END_DAY: MONTH_END_DAY, SONLESS_DAYS: SONLESS_DAYS,
    SPECIALS: SPECIALS, SPECIAL_MAP: SPECIAL_MAP,
    RANGE_LOW_RATE: RANGE_LOW_RATE, RANGE_HIGH_RATE: RANGE_HIGH_RATE, OVER_RATE: OVER_RATE, LOWBALL_RATE: LOWBALL_RATE,
    PRESETS: PRESETS, SONLESS_DAY_COUNT: Object.keys(SONLESS_SET).length,
    num: num, clamp: clamp, round: round, roundTo: roundTo, round2: round2, fmt: fmt, signed: signed, pct: pct,
    parseISO: parseISO, validISO: validISO, dateToISO: dateToISO, addDays: addDays, todayISO: todayISO,
    isSonless: isSonless, dateInfo: dateInfo, dateLabel: dateLabel,
    ladderBand: ladderBand, ladderFee: ladderFee, ladderSize: ladderSize,
    elevatorHoistFee: elevatorHoistFee, stairsFee: stairsFee, locationFee: locationFee,
    distanceCalc: distanceCalc, pickTruck: pickTruck,
    presetById: presetById, presetInput: presetInput, normalize: normalize,
    compute: compute, judge: judge, checklist: checklist, checklistText: checklistText,
    clauseText: clauseText, summaryText: summaryText, csvText: csvText
  };
});
