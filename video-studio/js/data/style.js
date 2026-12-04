// 화면·필터·전환·자막 정의. 색은 전부 중성·저채도로 고정한다.
// (네온·무지개·보라 그라데이션 금지 — 사람이 손본 결과물처럼 보이게 하는 규칙)

export const ASPECTS = {
  '9:16': { w: 1080, h: 1920, label: '세로 9:16', note: '릴스 · 쇼츠 · 틱톡' },
  '16:9': { w: 1920, h: 1080, label: '가로 16:9', note: '유튜브 · 홈페이지' },
  '1:1':  { w: 1080, h: 1080, label: '정사각 1:1', note: '피드 · 카드' },
};

export const THEMES = {
  editorial: {
    name: '에디토리얼',
    note: '명조 · 괘선 · 종이',
    bg: '#F3EEE4',
    ink: '#191712',
    sub: '#514B40',
    accent: '#8A6A3B',
    titleFont: '"Noto Serif KR", "Nanum Myeongjo", serif',
    bodyFont: 'Pretendard, system-ui, sans-serif',
    titleWeight: 400,
    titleScale: 1,
    tracking: -0.01,
  },
  modern: {
    name: '모던',
    note: '고딕 · 큰 활자 · 여백',
    bg: '#0F0F0E',
    ink: '#FAF8F2',
    sub: '#B7B2A4',
    accent: '#CFC8B6',
    titleFont: 'Pretendard, "Helvetica Neue", system-ui, sans-serif',
    bodyFont: 'Pretendard, system-ui, sans-serif',
    titleWeight: 700,
    titleScale: 1.06,
    tracking: -0.035,
  },
  dark: {
    name: '다크',
    note: '차콜 · 황동 · 저채도',
    bg: '#141310',
    ink: '#EFE7D6',
    sub: '#B3AA97',
    accent: '#C09A4A',
    titleFont: 'Pretendard, system-ui, sans-serif',
    bodyFont: 'Pretendard, system-ui, sans-serif',
    titleWeight: 500,
    titleScale: 1,
    tracking: -0.02,
  },
  minimal: {
    name: '미니멀',
    note: '작은 활자 · 넓은 자간',
    bg: '#FAF9F5',
    ink: '#171610',
    sub: '#5C584C',
    accent: '#6E6A5C',
    titleFont: 'Pretendard, system-ui, sans-serif',
    bodyFont: 'Pretendard, system-ui, sans-serif',
    titleWeight: 400,
    titleScale: 0.86,
    tracking: -0.01,
  },
};

// 톤 통일 색감 — 프로젝트 전체에 한 번만 적용한다. 컷마다 다른 색을 섞지 않는다.
export const LOOKS = {
  none:      { name: '보정 없음', filter: 'none', grain: 0, vignette: 0, note: '원본 그대로' },
  film:      { name: '필름', filter: 'saturate(0.9) contrast(1.07) sepia(0.12) brightness(1.01)', grain: 0.075, vignette: 0.22, note: '따뜻한 암부 · 입자' },
  editorial: { name: '에디토리얼', filter: 'saturate(0.82) contrast(1.05) brightness(1.03)', grain: 0.03, vignette: 0.1, note: '낮은 채도 · 정돈' },
  clean:     { name: '클린', filter: 'saturate(1.02) contrast(1.02) brightness(1.05)', grain: 0, vignette: 0, note: '밝고 중립' },
  dark:      { name: '다크', filter: 'saturate(0.72) contrast(1.14) brightness(0.9)', grain: 0.045, vignette: 0.3, note: '깊은 암부 · 차분' },
  // 항공 · 드론 톤
  aerial:    { name: '시네마틱', filter: 'saturate(0.9) contrast(1.12) brightness(1.01)', grain: 0.05, vignette: 0.26, note: '항공 · 깊은 대비' },
  daylight:  { name: '자연광', filter: 'saturate(1.0) contrast(1.03) brightness(1.06)', grain: 0.015, vignette: 0.06, note: '항공 · 중립' },
  sunset:    { name: '노을', filter: 'saturate(0.95) contrast(1.05) sepia(0.18) brightness(1.02)', grain: 0.04, vignette: 0.18, note: '항공 · 따뜻한 저녁' },
};

export const SUBTITLES = {
  bar:    { name: '반투명 바', note: '검정 55% 바 · 흰 글자' },
  shadow: { name: '그림자', note: '바 없이 얇은 그림자' },
  rule:   { name: '괘선', note: '가는 선 + 자간' },
  none:   { name: '자막 없음', note: '화면만' },
};

export const TRANSITIONS = {
  cut:   { name: '컷', note: '즉시' },
  fade:  { name: '페이드', note: '0.5초 디졸브' },
  slide: { name: '슬라이드', note: '살짝 밀기' },
  wipe:  { name: '와이프', note: '왼쪽부터' },
};

export const MOTIONS = {
  'zoom-in':  { name: '천천히 줌인', note: '1.03 → 1.10' },
  'zoom-out': { name: '천천히 줌아웃', note: '1.10 → 1.03' },
  'pan-left': { name: '왼쪽으로 패닝', note: '가로 이동' },
  'pan-right':{ name: '오른쪽으로 패닝', note: '가로 이동' },
  'drift':    { name: '대각선 드리프트', note: '아주 느리게' },
  still:      { name: '고정', note: '정지 컷 (권장하지 않음)' },
};

export const BGM = {
  none:    { name: '무음', note: '직접 음원을 올리십시오' },
  pulse:   { name: '펄스', note: '92 BPM · 낮은 킥과 베이스' },
  ambient: { name: '앰비언트', note: '패드 · 숨 쉬는 화음' },
  keys:    { name: '키스', note: '펜타토닉 건반 · 잔향' },
};

export const SFX = {
  none:   { name: '없음' },
  whoosh: { name: '휘익 (전환)' },
  pop:    { name: '툭 (자막)' },
  both:   { name: '둘 다' },
};

export const FORMATS = {
  'video/mp4;codecs=avc1.42E01E': { name: 'MP4 (H.264)', ext: 'mp4' },
  'video/webm;codecs=vp9,opus':   { name: 'WebM (VP9)', ext: 'webm' },
  'video/webm;codecs=vp8,opus':   { name: 'WebM (VP8)', ext: 'webm' },
};

export const SAFE_MARGIN = 0.082; // 프레임 폭 대비 안전 여백

// 드론 · 항공 컷 배지 (위치 · 면적 · 고도) 표기 단위
export const BADGE_UNITS = { area: '㎡', alt: 'm' };

export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4];

export const LETTERBOX_RATIO = 2.39;
