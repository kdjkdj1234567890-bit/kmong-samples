/* ATELIER — 팔레트와 타이포 페어링
   모든 색은 토큰으로만 쓰입니다. 사이트 CSS 는 이 토큰에서 생성되므로
   팔레트를 바꾸면 배경·선·버튼·캡션이 한 번에 따라옵니다. */

export const PALETTES = [
  {
    id: 'ink',
    name: '잉크',
    note: '검정 바탕 · 산성 라임 한 점',
    mode: 'dark',
    bg: '#0C0D0C',
    ink: '#F1F0EA',
    muted: '#9A9C93',
    line: '#2A2C28',
    surface: '#151714',
    accent: '#D9FF57',
    accentInk: '#0C0D0C'
  },
  {
    id: 'paper',
    name: '본 페이퍼',
    note: '아이보리 바탕 · 짙은 녹색',
    mode: 'light',
    bg: '#F6F3EE',
    ink: '#191A17',
    muted: '#6B6B62',
    line: '#DFDACF',
    surface: '#EFEBE3',
    accent: '#2E4A3A',
    accentInk: '#F6F3EE'
  },
  {
    id: 'chalk',
    name: '화이트',
    note: '순백 · 흑백만',
    mode: 'light',
    bg: '#FFFFFF',
    ink: '#0E0E0E',
    muted: '#6E6E6E',
    line: '#E5E5E3',
    surface: '#F4F4F1',
    accent: '#111111',
    accentInk: '#FFFFFF'
  },
  {
    id: 'oxblood',
    name: '산화철',
    note: '한지 바탕 · 오래된 붉은색',
    mode: 'light',
    bg: '#F2EDE3',
    ink: '#1B1A17',
    muted: '#6B665C',
    line: '#D7D0C1',
    surface: '#EAE3D6',
    accent: '#6E2A24',
    accentInk: '#F2EDE3'
  },
  {
    id: 'clay',
    name: '클레이',
    note: '따뜻한 살구빛 · 테라코타',
    mode: 'light',
    bg: '#F4E9DE',
    ink: '#23180F',
    muted: '#7A6455',
    line: '#E1CFBE',
    surface: '#EDDFD0',
    accent: '#9C4B2B',
    accentInk: '#FBF5EE'
  },
  {
    id: 'slate',
    name: '슬레이트',
    note: '회녹색 바탕 · 청록 잉크',
    mode: 'light',
    bg: '#EDEEEA',
    ink: '#121614',
    muted: '#5F6862',
    line: '#D2D6CE',
    surface: '#E3E6DF',
    accent: '#1F4B4B',
    accentInk: '#EDEEEA'
  },
  {
    id: 'night',
    name: '밤 황동',
    note: '따뜻한 검정 · 놋쇠',
    mode: 'dark',
    bg: '#12100E',
    ink: '#EDE6DA',
    muted: '#9A9083',
    line: '#312B25',
    surface: '#1B1815',
    accent: '#C6A47A',
    accentInk: '#12100E'
  },
  {
    id: 'sand',
    name: '모래',
    note: '회베이지 · 올리브',
    mode: 'light',
    bg: '#E8E2D5',
    ink: '#26231C',
    muted: '#6E675A',
    line: '#D2C9B8',
    surface: '#DED5C4',
    accent: '#3E4A32',
    accentInk: '#E8E2D5'
  }
];

const SANS = 'Pretendard, Inter, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif';
const SERIF = '"Noto Serif KR", "Instrument Serif", "Apple SD Gothic Neo", serif';
const MONO = '"IBM Plex Mono", "SFMono-Regular", Menlo, monospace';

export const TYPES = [
  {
    id: 'serif',
    name: '명조 · 세리프',
    note: '천천히 읽히는 제목. 건축·병원·법률에 맞습니다.',
    display: SERIF,
    displayWeight: 300,
    displayTracking: '-0.012em',
    displayLeading: 1.22,
    body: SANS,
    mono: MONO,
    koreanSerif: true
  },
  {
    id: 'grotesk',
    name: '그로테스크',
    note: '꽉 조인 산세리프. SaaS·테크에 맞습니다.',
    display: 'Inter, ' + SANS,
    displayWeight: 500,
    displayTracking: '-0.038em',
    displayLeading: 1.02,
    body: SANS,
    mono: MONO,
    koreanSerif: false
  },
  {
    id: 'mixed',
    name: '라틴 세리프 · 한글 산세리프',
    note: '영문은 세리프, 한글은 본문체. 브랜드에 맞습니다.',
    display: '"Instrument Serif", ' + SERIF,
    displayWeight: 400,
    displayTracking: '-0.014em',
    displayLeading: 1.06,
    body: SANS,
    mono: MONO,
    koreanSerif: false
  },
  {
    id: 'mono',
    name: '테크노',
    note: '모노 라벨에 각진 산세리프. 데이터 제품에 맞습니다.',
    display: 'Inter, ' + SANS,
    displayWeight: 450,
    displayTracking: '-0.03em',
    displayLeading: 1.06,
    body: SANS,
    mono: MONO,
    koreanSerif: false
  }
];

export const DENSITY = {
  airy: { pad: 'clamp(76px, 9.2vw, 144px)', gap: 'clamp(26px, 3.2vw, 48px)' },
  normal: { pad: 'clamp(58px, 7vw, 104px)', gap: 'clamp(20px, 2.4vw, 36px)' },
  compact: { pad: 'clamp(44px, 5vw, 76px)', gap: 'clamp(16px, 1.8vw, 28px)' }
};

export const FONT_LINK =
  'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600&family=Instrument+Serif:ital@0;1&family=Noto+Serif+KR:wght@200;300;400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap';

export const PRETENDARD_LINK =
  'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css';
