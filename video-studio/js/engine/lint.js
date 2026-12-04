// AI 티 진단 — 상투어·번역투·자막 길이·컷 리듬을 규칙으로 잡는다.
// 같은 원고는 항상 같은 점수. 문장을 새로 창작하지 않고, 안전하게 치환되는 것만 자동 수정한다.

import { clipDuration, timeline } from './model.js?v=1796395769';

// 정확히 이 표현이 들어 있을 때만 치환한다(문장이 무너지지 않는 것만).
export const PHRASES = [
  { find: '혁신적인 ', to: '', label: 'AI 상투어' },
  { find: '혁신적인', to: '', label: 'AI 상투어' },
  { find: '원스톱', to: '한 번에', label: 'AI 상투어' },
  { find: '최고의 솔루션', to: '이렇게 해결합니다', label: 'AI 상투어' },
  { find: '최고의 ', to: '', label: 'AI 상투어' },
  { find: '알아볼까요', to: '살펴봅니다', label: 'AI 상투어' },
  { find: '마법 같은', to: '눈에 띄는', label: 'AI 상투어' },
  { find: '놀라운', to: '생각보다 큰', label: 'AI 상투어' },
  { find: '완벽한', to: '빈틈없는', label: 'AI 상투어' },
  { find: '압도적인', to: '큰', label: 'AI 상투어' },
  { find: '차별화된', to: '다른', label: 'AI 상투어' },
  { find: '새로운 경험', to: '다음 단계', label: 'AI 상투어' },
  { find: '시너지', to: '맞물림', label: 'AI 상투어' },
  { find: '극대화', to: '끌어올리기', label: 'AI 상투어' },
  { find: '초개인화', to: '사람별 설정', label: 'AI 상투어' },
  { find: '올인원', to: '한 화면', label: 'AI 상투어' },
  { find: '게임 체인저', to: '판을 바꾸는 것', label: 'AI 상투어' },
  { find: '패러다임', to: '방식', label: 'AI 상투어' },
  { find: '스마트한', to: '간단한', label: 'AI 상투어' },
  { find: '감성적인', to: '', label: 'AI 상투어' },
  { find: '특별한 ', to: '', label: 'AI 상투어' },
  { find: '단 하나뿐인', to: '하나뿐인', label: 'AI 상투어' },
  { find: '지금 바로', to: '지금', label: 'AI 상투어' },
  { find: '지금 확인하세요', to: '확인해 보십시오', label: 'AI 상투어' },
  { find: '더 이상 고민하지 마세요', to: '', label: 'AI 상투어' },
  { find: '라고 할 수 있습니다', to: '입니다', label: 'AI 상투어' },
  { find: '에 대해 알아보겠습니다', to: '를 봅니다', label: 'AI 상투어' },
  { find: '결론적으로', to: '', label: 'AI 상투어' },
  { find: '요약하자면', to: '', label: 'AI 상투어' },
  { find: '여러분 안녕하세요', to: '안녕하세요', label: '유튜브 상투구' },
  { find: '구독과 좋아요', to: '', label: '유튜브 상투구' },
  { find: '끝까지 봐주세요', to: '', label: '유튜브 상투구' },
  { find: '끝까지 시청', to: '', label: '유튜브 상투구' },
  { find: '충격적인', to: '', label: '낚시 표현' },
  { find: '역대급', to: '이번', label: '낚시 표현' },
  { find: '미쳤다', to: '', label: '낚시 표현' },
  { find: '이거 하나면 끝', to: '이걸로 정리됩니다', label: '낚시 표현' },
  { find: '단 3초 만에', to: '3초면', label: '낚시 표현' },
  { find: '100% 보장', to: '', label: '낚시 표현' },
  { find: '최저가 보장', to: '', label: '낚시 표현' },
  { find: '유일무이', to: '드문', label: 'AI 상투어' },
  { find: '꿈의 ', to: '', label: 'AI 상투어' },
  { find: '우리는 믿습니다', to: '', label: 'AI 상투어' },
  { find: '함께 만들어가', to: '같이 만듭니다', label: 'AI 상투어' },
  { find: '솔루션', to: '해결책', label: 'AI 상투어' },
  { find: '당신의 ', to: '', label: '번역투' },
];

// 번역투 — 정규식으로 안전하게 바뀌는 것만.
export const RULES = [
  { find: /되어집니다/g, to: '됩니다', label: '번역투' },
  { find: /되어진다/g, to: '된다', label: '번역투' },
  { find: /만들어집니다/g, to: '만듭니다', label: '번역투' },
  { find: /하는 것이 가능합니다/g, to: '할 수 있습니다', label: '번역투' },
  { find: /할 수가 있습니다/g, to: '할 수 있습니다', label: '번역투' },
  { find: /에 있어서/g, to: '에서', label: '번역투' },
  { find: /를 통하여/g, to: '로', label: '번역투' },
  { find: /를 통해/g, to: '로', label: '번역투' },
  { find: /에 대한 /g, to: ' ', label: '번역투' },
  { find: /그것은/g, to: '그건', label: '번역투' },
  { find: /그것이/g, to: '그게', label: '번역투' },
  { find: /가지고 있습니다/g, to: '있습니다', label: '번역투' },
  { find: /에 위치하고 있습니다/g, to: '에 있습니다', label: '번역투' },
];

const FIELDS = [
  ['title', '제목'],
  ['caption', '자막'],
  ['kicker', '머리말'],
  ['voice', '나레이션'],
];

const PENALTY = { phrase: 6, translate: 4, long: 3, rhythm: 8, still: 5, hook: 4, cta: 2 };

function findAll(text) {
  const hits = [];
  for (const p of PHRASES) {
    let at = text.indexOf(p.find);
    while (at >= 0) {
      hits.push({ at, len: p.find.length, label: p.label, find: p.find, to: p.to, kind: 'phrase' });
      at = text.indexOf(p.find, at + p.find.length);
    }
  }
  for (const r of RULES) {
    r.find.lastIndex = 0;
    let m;
    while ((m = r.find.exec(text))) {
      hits.push({ at: m.index, len: m[0].length, label: r.label, find: m[0], to: r.to, kind: 'translate' });
      if (m[0].length === 0) break;
    }
  }
  hits.sort((a, b) => a.at - b.at);
  return hits;
}

export function lintText(text) {
  return findAll(String(text || ''));
}

export function fixText(text) {
  let out = String(text || '');
  for (const p of PHRASES) out = out.split(p.find).join(p.to);
  for (const r of RULES) out = out.replace(r.find, r.to);
  return out.replace(/[ \t]{2,}/g, ' ').replace(/ +([,.!?])/g, '$1').trim();
}

const CTA_WORDS = ['문의', '상담', '주문', '구매', '예약', '신청', '카톡', '카카오', '프로필', '링크', '구독', '팔로우', 'DM', '@', '전화', '방문', '다운로드'];

export function analyze(proj) {
  const issues = [];
  const loc = timeline(proj);
  const durations = loc.map((e) => e.dur);

  proj.clips.forEach((clip, ci) => {
    for (const [field, fieldName] of FIELDS) {
      const text = clip[field];
      if (!text) continue;
      for (const hit of findAll(text)) {
        const suggestion = fixText(text);
        issues.push({
          id: `p${ci}-${field}-${hit.at}`,
          kind: hit.kind,
          label: hit.label,
          field,
          fieldName,
          clipIndex: ci,
          clipId: clip.id,
          find: hit.find,
          src: text,
          suggestion,
          penalty: PENALTY[hit.kind],
        });
      }
    }
    // 자막 길이 — 영상 자막은 한 줄에 읽혀야 한다.
    const longTitle = (clip.title || '').split('\n').some((l) => l.replace(/\s/g, '').length > 19);
    const longCap = (clip.caption || '').replace(/\s/g, '').length > 27;
    if (longTitle || longCap) {
      issues.push({
        id: `long${ci}`,
        kind: 'long',
        label: '자막 길이',
        field: longTitle ? 'title' : 'caption',
        fieldName: longTitle ? '제목' : '자막',
        clipIndex: ci,
        clipId: clip.id,
        src: longTitle ? clip.title : clip.caption,
        suggestion: null,
        penalty: PENALTY.long,
        note: '한 줄 19자(제목) / 27자(자막) 이내로 줄이십시오.',
      });
    }
  });

  // 리듬 — 모든 컷이 같은 초수면 기계적으로 들린다.
  if (durations.length >= 3) {
    const min = Math.min(...durations);
    const max = Math.max(...durations);
    if (max - min < 0.35) {
      issues.push({
        id: 'rhythm',
        kind: 'rhythm',
        label: '컷 리듬',
        field: null,
        fieldName: '전체',
        clipIndex: -1,
        src: `모든 컷이 ${min.toFixed(1)}초 안팎`,
        suggestion: null,
        penalty: PENALTY.rhythm,
        note: '호흡이 같으면 자동 편집처럼 들립니다. 자막 분량에 맞춰 길이를 다시 잡습니다.',
        action: 'pace',
      });
    }
  }

  // 정지 컷 — 사진이 움직이지 않으면 슬라이드처럼 보인다.
  const stills = proj.clips.filter((c) => c.type !== 'video' && (!c.motion || c.motion === 'still' || c.motion === 'none'));
  if (stills.length) {
    issues.push({
      id: 'still',
      kind: 'still',
      label: '정지 화면',
      field: null,
      fieldName: '전체',
      clipIndex: -1,
      src: `움직임 없는 컷 ${stills.length}개`,
      suggestion: null,
      penalty: PENALTY.still,
      note: '줌인·줌아웃을 번갈아 넣으면 정지 슬라이드로 보이지 않습니다.',
      action: 'motion',
    });
  }

  // 첫 컷 — 3초 안에 승부.
  if (loc.length && durations[0] > 3.6) {
    issues.push({
      id: 'hook',
      kind: 'hook',
      label: '첫 3초',
      field: 'title',
      fieldName: '첫 컷',
      clipIndex: 0,
      clipId: proj.clips[0].id,
      src: `첫 컷 ${durations[0].toFixed(1)}초`,
      suggestion: null,
      penalty: PENALTY.hook,
      note: '첫 컷은 3.5초 아래로 끊으십시오. 늘어지면 스크롤됩니다.',
      action: 'shorten-first',
    });
  }

  // 마지막 컷 — 다음 행동이 없으면 광고로 끝나지 않는다.
  const last = proj.clips[proj.clips.length - 1];
  if (last) {
    const text = `${last.title || ''} ${last.caption || ''} ${last.kicker || ''}`;
    if (!CTA_WORDS.some((w) => text.includes(w))) {
      issues.push({
        id: 'cta',
        kind: 'cta',
        label: '마지막 컷',
        field: 'caption',
        fieldName: '마지막 컷',
        clipIndex: proj.clips.length - 1,
        clipId: last.id,
        src: text.trim() || '(비어 있음)',
        suggestion: null,
        penalty: PENALTY.cta,
        note: '연락처·주소·구매 링크 중 하나는 넣으십시오.',
      });
    }
  }

  const penalty = issues.reduce((s, i) => s + i.penalty, 0);
  const score = Math.max(12, Math.min(100, 100 - penalty));
  const total = durations.reduce((a, b) => a + b, 0);
  return {
    score,
    grade: score >= 95 ? '납품 가능' : score >= 85 ? '한 번 더' : '손봐야 함',
    issues,
    stats: {
      clips: proj.clips.length,
      total,
      avg: durations.length ? total / durations.length : 0,
      min: durations.length ? Math.min(...durations) : 0,
      max: durations.length ? Math.max(...durations) : 0,
      textIssues: issues.filter((i) => i.field).length,
    },
  };
}

export function fixAll(proj) {
  let fixed = 0;
  for (const clip of proj.clips) {
    for (const [field] of FIELDS) {
      const before = clip[field] || '';
      if (!before) continue;
      const after = fixText(before);
      if (after !== before) {
        clip[field] = after;
        fixed++;
      }
    }
  }
  return fixed;
}
