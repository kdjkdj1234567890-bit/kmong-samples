// 쇼핑 숏츠 생성기 — 제품 정보 5줄을 넣으면 훅 → 제품 → 해결 → 가격 → CTA 5컷이 나온다.
// 문장은 새로 창작하지 않는다. 사용자가 쓴 사실(불편·해결·가격·CTA)만 배치하고,
// 훅의 꼬리 한 줄만 검증된 톤 뱅크에서 고른다(광고 문구처럼 과장하지 않는다).

import { makeClip, newId } from './model.js?v=1796395917';

const TAILS = {
  situation: ['매일 반복됩니다', '닦아도 그대로입니다', '익숙해져서 넘겼습니다', '그때마다 손이 갑니다'],
  question: ['왜 매번 같은 자리일까요', '원인이 따로 있습니다', '한 번만 짚으면 됩니다', '어디서 새는지 보셨습니까'],
  number: ['30초면 끝나는 일입니다', '설치 30초, 차이는 매일', '한 번 달면 끝입니다', '3초만 보고 판단하십시오'],
};

const KICKERS = {
  situation: 'PROBLEM',
  question: 'WHY',
  number: '3 SEC',
};

export const HOOK_STYLES = [
  { id: 'situation', name: '상황형', note: '겪은 일을 그대로' },
  { id: 'question', name: '질문형', note: '원인을 묻는다' },
  { id: 'number', name: '수치형', note: '시간·횟수로' },
];

function hashCode(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function splitPoints(text) {
  return String(text || '')
    .split(/[\n,·\/]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 3);
}

function splitPrice(text) {
  const parts = String(text || '').split(/[\/·|]/).map((s) => s.trim()).filter(Boolean);
  return { price: parts[0] || '', benefit: parts.slice(1).join(' · ') };
}

export function buildShopProject(input, preset = {}) {
  const product = String(input.product || '제품명').trim();
  const pain = String(input.pain || '').trim();
  const points = splitPoints(input.solution);
  const { price, benefit } = splitPrice(input.price);
  const cta = String(input.cta || '').trim();
  const style = input.hookStyle || 'situation';
  const tail = TAILS[style][hashCode(product + pain) % TAILS[style].length];

  const clips = [];

  // 1) 훅 — 1~3초 안에 불편을 그대로 보여준다
  clips.push(makeClip('card', {
    kicker: input.kicker || KICKERS[style],
    title: pain || '불편한 순간을 한 줄로 적으십시오',
    caption: tail,
    dur: 2.1,
    transition: 'cut',
  }));

  // 2) 제품 등장
  if (preset.photoSrc) {
    clips.push(makeClip('image', {
      src: preset.photoSrc,
      name: preset.photoName || product,
      kicker: product,
      title: points[0] || '',
      caption: '',
      dur: 2.6,
      motion: 'zoom-in',
      transition: 'fade',
    }));
  } else {
    clips.push(makeClip('card', {
      kicker: '제품',
      title: product,
      caption: points[0] || '',
      dur: 2.4,
      transition: 'fade',
    }));
  }

  // 3) 해결 포인트
  clips.push(makeClip('card', {
    kicker: '해결',
    title: points.length > 1 ? '달라지는 건\n이 세 가지입니다' : (points[0] || '무엇이 달라지는지 적으십시오'),
    list: points.length > 1 ? points : [],
    dur: 3.6,
    transition: 'cut',
  }));

  // 4) 가격 · 혜택
  if (price) {
    clips.push(makeClip('card', {
      kicker: '가격',
      title: price,
      caption: benefit,
      dur: 2.6,
      transition: 'fade',
    }));
  }

  // 5) CTA
  clips.push(makeClip('card', {
    kicker: '구매',
    title: cta || '프로필 링크에서 확인하십시오',
    caption: input.link || '',
    dur: 2.8,
    transition: 'cut',
  }));

  return {
    id: newId('p'),
    name: product,
    presetId: 'shop',
    mode: 'shop',
    aspect: '9:16',
    theme: preset.theme || 'dark',
    look: preset.look || 'film',
    subtitle: 'bar',
    bgm: preset.bgm || 'pulse',
    sfx: 'none',
    bgmVolume: 0.5,
    grade: { brightness: 1, contrast: 1, saturation: 1, sharpness: 0 },
    watermark: true,
    handle: input.handle || '',
    letterbox: false,
    clips,
  };
}

// 쇼핑 숏츠 진단 — 훅 길이·가격 표기·CTA를 따로 본다.
export function shopAdvice(proj) {
  if (!proj || proj.mode !== 'shop' || !proj.clips.length) return [];
  const out = [];
  const first = proj.clips[0];
  if (first.dur > 2.6) out.push({ label: '훅 길이', note: '첫 컷은 2.5초 아래로. 3초를 넘기면 스크롤됩니다.' });
  const hasPrice = proj.clips.some((c) => c.kicker === '가격' || /원|₩/.test(c.title || ''));
  if (!hasPrice) out.push({ label: '가격', note: '가격·혜택 컷이 없습니다. 구매 판단은 가격에서 갈립니다.' });
  const last = proj.clips[proj.clips.length - 1];
  if (!/(링크|프로필|DM|댓글|주문|구매|카톡|스토어|바로가기)/.test(`${last.title} ${last.caption}`)) {
    out.push({ label: 'CTA', note: '마지막 컷에 어디로 가야 하는지 한 줄 넣으십시오.' });
  }
  return out;
}
