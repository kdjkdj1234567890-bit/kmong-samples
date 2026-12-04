// 쿠팡 파트너스 쇼핑 숏츠 — 상품명·가격·불편 한 줄·장점 3줄만 넣으면
// 15~25초 세로 쇼츠(훅 → 공감 → 제품 → 해결 2컷 → 가격 → 고정댓글 CTA)가 나온다.
//
// 원칙: 문장을 지어내지 않는다. 사용자가 넣은 사실(상품명·가격·불편·장점)만 배치하고,
// 훅의 꼬리 한 줄만 톤 뱅크에서 고른다. 상품명에 없는 스펙은 쓰지 않는다.

import { makeClip, newId } from './model.js?v=1796395917';
import { AFFILIATE_ID, DISCLOSURE, COUPANG_TOP5, topById } from '../data/coupang-top5.js?v=1796395917';

export { AFFILIATE_ID, DISCLOSURE, COUPANG_TOP5, topById };

const TAILS = {
  situation: ['매일 같은 자리에서 반복됩니다', '익숙해져서 그냥 넘겼습니다', '한 번 짚으면 끝나는 일입니다'],
  question: ['원인은 따로 있습니다', '어디서 막히는지 보십시오', '바꿀 건 한 가지입니다'],
  number: ['숫자로 보면 바로 압니다', '하루 한 번, 30초면 끝납니다', '한 번 사면 몇 달 갑니다'],
};

const KICKERS = { situation: 'PROBLEM', question: 'WHY', number: '3 SEC' };

// 18 / 21 / 24초 프리셋. 같은 초수로 딱 맞추지 않고 컷마다 조금씩 흔든다.
const DURATIONS = {
  18: [2.3, 2.1, 2.7, 2.5, 3.1, 2.5, 2.6],
  21: [2.6, 2.4, 3.2, 2.9, 3.6, 3.0, 3.3],
  24: [2.9, 2.7, 3.6, 3.3, 4.1, 3.4, 3.9],
};

export const TARGETS = [18, 21, 24];

function hashCode(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function splitPoints(text) {
  return String(text || '')
    .split(/,(?!\d)|[·|\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 3);
}

function splitPrice(text) {
  const parts = String(text || '').split(/[\/|]/).map((s) => s.trim()).filter(Boolean);
  return { price: parts[0] || '', benefit: parts.slice(1).join(' · ') };
}

// 파트너스 링크인지 확인한다. 상품 URL을 그대로 쓰면 수수료가 잡히지 않는다.
export function linkStatus(link) {
  const url = String(link || '').trim();
  if (!url) return { ok: false, level: 'missing', note: '파트너스 링크가 비어 있습니다. 쿠팡 파트너스에서 링크를 만들어 붙이십시오.' };
  if (/link\.coupang\.com/.test(url)) return { ok: true, level: 'ok', note: '파트너스 링크로 보입니다.' };
  if (/coupang\.com/.test(url)) return { ok: false, level: 'product', note: '상품 URL입니다. 파트너스 링크(link.coupang.com/a/…)로 바꿔야 수수료가 잡힙니다.' };
  return { ok: false, level: 'other', note: '쿠팡 링크가 아닙니다. 파트너스 링크를 붙이십시오.' };
}

export function buildCoupangShorts(input = {}) {
  const product = String(input.product || '').trim() || '상품명';
  const pain = String(input.pain || '').trim();
  const points = splitPoints(input.solution);
  const { price, benefit: priceBenefit } = splitPrice(input.price);
  const benefit = String(input.benefit || priceBenefit || '').trim();
  const cta = String(input.cta || '').trim() || '고정댓글 링크에서 확인';
  const hookLine = String(input.hook || '').trim();
  const style = input.hookStyle || 'situation';
  const target = TARGETS.includes(Number(input.targetSec)) ? Number(input.targetSec) : 21;
  const d = DURATIONS[target];
  const tail = TAILS[style][hashCode(product + pain) % TAILS[style].length];

  const p1 = points[0] || '';
  const rest = points.slice(1);

  const clips = [];

  // 1) 훅 — 2~3초. 불편을 그대로 보여 준다.
  clips.push(makeClip('card', {
    kicker: KICKERS[style],
    title: pain || '불편한 순간을 한 줄로 적으십시오',
    caption: tail,
    voice: pain,
    dur: d[0],
    transition: 'cut',
  }));

  // 2) 공감 — 왜 그냥 넘겼는지 한 줄. 제품은 아직 안 보여 준다.
  clips.push(makeClip('card', {
    kicker: '공감',
    title: hookLine || '한 번 짚으면 끝나는 일입니다',
    caption: '',
    voice: hookLine || tail,
    dur: d[1],
    transition: 'fade',
  }));

  // 3) 제품 등장
  if (input.photoSrc) {
    clips.push(makeClip('image', {
      src: input.photoSrc,
      name: input.photoName || product,
      kicker: product,
      title: p1,
      caption: '',
      voice: `${product}입니다.`,
      dur: d[2],
      motion: 'zoom-in',
      transition: 'fade',
    }));
  } else {
    clips.push(makeClip('card', {
      kicker: '제품',
      title: product,
      caption: '',
      voice: `${product}입니다.`,
      dur: d[2],
      transition: 'fade',
    }));
  }

  // 4) 해결 1
  clips.push(makeClip('card', {
    kicker: '01',
    title: p1 || '무엇이 달라지는지 적으십시오',
    caption: '',
    voice: p1,
    dur: d[3],
    transition: 'cut',
  }));

  // 5) 해결 2 · 3
  if (rest.length) {
    clips.push(makeClip('card', {
      kicker: rest.length > 1 ? '02–03' : '02',
      title: rest.length > 1 ? '나머지 두 가지' : '하나 더',
      list: rest,
      caption: '',
      voice: rest.join('. '),
      dur: d[4],
      transition: 'cut',
    }));
  } else {
    clips.push(makeClip('card', {
      kicker: '확인',
      title: p1 || '상세 페이지에서 확인하십시오',
      caption: product,
      voice: p1,
      dur: d[4],
      transition: 'cut',
    }));
  }

  // 6) 가격
  clips.push(makeClip('card', {
    kicker: '가격',
    title: price || '가격을 적으십시오',
    caption: benefit,
    voice: [price, benefit.replace(/·/g, ',')].filter(Boolean).join('. '),
    dur: d[5],
    transition: 'fade',
  }));

  // 7) CTA — 링크는 고정댓글 한 곳만.
  clips.push(makeClip('card', {
    kicker: '구매',
    title: cta.includes('댓글') ? cta : `고정댓글에서 확인\n${cta}`,
    caption: input.handle || '',
    voice: cta.includes('댓글') ? cta : `링크는 고정댓글에 두었습니다. ${cta}`,
    dur: d[6],
    transition: 'cut',
  }));

  return {
    id: newId('p'),
    name: product,
    presetId: 'coupang',
    mode: 'shop',
    aspect: '9:16',
    theme: input.theme || 'dark',
    look: input.look || 'film',
    subtitle: 'bar',
    bgm: input.bgm || 'pulse',
    sfx: 'none',
    bgmVolume: 0.5,
    grade: { brightness: 1, contrast: 1, saturation: 1, sharpness: 0 },
    watermark: true,
    handle: input.handle || '',
    letterbox: false,
    partnerId: input.partnerId || AFFILIATE_ID,
    link: String(input.link || '').trim(),
    clips,
  };
}

// 대본 패키지 — 타임라인·고정댓글·업로드 문구·제휴 고지·올리기 전 확인.
export function buildCoupangKit(input = {}, proj = null) {
  const product = String(input.product || '').trim() || '상품명';
  const price = String(input.price || '').split(/[\/|]/)[0].trim();
  const benefit = String(input.benefit || '').trim();
  const comment = String(input.comment || '').trim();
  const link = String(input.link || '').trim();
  const status = linkStatus(link);
  const tags = Array.isArray(input.tags) ? input.tags : [];
  const pain = String(input.pain || '').trim();

  const rows = [];
  let t = 0;
  const clips = proj ? proj.clips : buildCoupangShorts(input).clips;
  clips.forEach((c, i) => {
    const dur = c.dur || 2.6;
    const start = t;
    t += dur;
    rows.push({
      i: i + 1,
      start,
      end: t,
      dur,
      label: ['훅', '공감', '제품', '해결 1', '해결 2·3', '가격', 'CTA'][i] || `컷 ${i + 1}`,
      screen: [c.kicker, c.title].filter(Boolean).join(' · '),
      caption: c.caption || '',
      voice: c.voice || '',
      list: c.list || [],
    });
  });

  const mmss = (s) => {
    const m = Math.floor(s / 60);
    const r = s - m * 60;
    return `${m}:${r < 10 ? '0' : ''}${r.toFixed(1)}`;
  };

  const shortName = String(input.short || '').trim() || product;
  const title = `${pain ? pain.replace(/[.?]$/, '') : shortName} — ${shortName} ${price}`.trim();
  const commentBlock = [comment || '링크는 고정댓글에 있습니다.', link].filter(Boolean).join('\n');
  const hashtags = ['쿠팡추천', ...tags, '쇼핑쇼츠'].filter(Boolean).map((x) => `#${String(x).replace(/^#/, '')}`).join(' ');

  const lines = [];
  lines.push(`쿠팡 쇼핑 쇼츠 대본 — ${product}`);
  lines.push(`길이 ${mmss(t)} · 9:16 세로 · 컷 ${clips.length}개 · 파트너스 ${input.partnerId || AFFILIATE_ID}`);
  lines.push('');
  lines.push('[타임라인]');
  rows.forEach((r) => {
    lines.push(`${mmss(r.start)}–${mmss(r.end)} (${r.dur.toFixed(1)}초)  ${r.label}`);
    if (r.screen) lines.push(`  화면  ${r.screen}`);
    if (r.caption) lines.push(`  자막  ${r.caption}`);
    if (r.list.length) lines.push(`  목록  ${r.list.join(' / ')}`);
    if (r.voice) lines.push(`  나레이션  ${r.voice}`);
  });
  lines.push('');
  lines.push('[고정댓글]');
  lines.push(commentBlock);
  lines.push('');
  lines.push('[업로드 문구]');
  lines.push(`제목: ${title}`);
  lines.push(`해시태그: ${hashtags}`);
  lines.push('');
  lines.push('[설명란]');
  lines.push(DISCLOSURE);
  lines.push(`쿠팡 파트너스 ${input.partnerId || AFFILIATE_ID}`);
  lines.push('');
  lines.push('[올리기 전 확인]');
  lines.push(`- 가격: ${price || '없음'}${benefit ? ` (${benefit})` : ''} — 골드박스 특가는 시간이 지나면 끝납니다. 올리기 직전에 다시 확인하십시오.`);
  lines.push(`- 파트너스 링크: ${status.note}`);
  lines.push('- 상품명에 없는 스펙은 말하지 않았습니다. 상세 페이지에서 확인한 것만 자막에 더하십시오.');
  lines.push('- 첫 3초에 불편이 보이는지, 마지막 컷에 고정댓글 안내가 있는지 눈으로 확인하십시오.');
  lines.push('');
  return {
    total: t,
    rows,
    title,
    hashtags,
    comment: commentBlock,
    disclosure: DISCLOSURE,
    linkStatus: status,
    text: lines.join('\n'),
  };
}
