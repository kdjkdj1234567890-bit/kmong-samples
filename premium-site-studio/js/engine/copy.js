/* ATELIER — 카피 진단기
   "AI 티"를 규칙으로 잡습니다. 모델 호출 없이 결정적으로 동작하므로
   같은 원고에는 같은 점수가 나오고, 고친 곳은 즉시 다시 채점됩니다. */

const RULES = [
  /* [정규식, 이름, 감점, 등급, 대체문(자동 수정용, 없으면 조언만)] */
  [/혁신적|혁신을|혁신하는/g, '혁신', 12, 'high', ''],
  [/최첨단|최신 기술을 (?:활용|도입)/g, '최첨단', 12, 'high', ''],
  [/원스톱|토탈 ?솔루션|올인원/g, '원스톱/솔루션', 14, 'high', '한 번에 끝나는'],
  [/솔루션/g, '솔루션', 8, 'mid', ''],
  [/시너지|패러다임|게임 ?체인저|게임 ?체인지/g, '컨설팅 용어', 14, 'high', ''],
  [/차원이 다른|차원이 다른 |압도적|독보적|유일무이|획기적|폭발적|혁명적/g, '과장 수식', 12, 'high', ''],
  [/완벽한|최고의|최상의|최강의/g, '최상급 수식', 8, 'mid', ''],
  [/무한한 가능성|새로운 지평|새로운 여정|새로운 차원/g, '추상 구호', 14, 'high', ''],
  [/함께 만들어가는|함께 성장하는|동반자/g, '추상 구호', 10, 'high', ''],
  [/고객 ?중심|고객 감동|고객의 성공/g, '기업 구호', 8, 'mid', ''],
  [/귀하|귀사의|귀사/g, '번역투', 8, 'mid', '고객님'],
  [/여러분의 성공|성공을 위한 파트너/g, '추상 구호', 10, 'high', ''],
  [/지금 바로 시작|지금 바로 확인|지금 바로 만나/g, '상투적 CTA', 6, 'mid', '시작하십시오'],
  [/문의 ?주시면 (?:친절히|자세히)|친절히 안내/g, '상투적 안내 문구', 8, 'mid', '전화 주십시오'],
  [/전문성과 신뢰|신뢰와 전문성/g, '추상 구호', 8, 'mid', '직접 해온 일로'],
  [/미래를 선도|업계를 선도|시장을 선도/g, '추상 구호', 12, 'high', ''],
  [/다양한 (?:서비스|솔루션|경험|혜택)/g, '군더더기 수식', 5, 'low', ''],
  [/를 통해|을 통해/g, '번역투(~를 통해)', 5, 'low', ''],
  [/(?:^|[.!?]\s)또한,?|(?:^|[.!?]\s)더불어|(?:^|[.!?]\s)나아가/g, '문두 접속부사', 5, 'low', ''],
  [/—/g, '줄표(—)', 3, 'low', ''],
  [/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '이모지', 15, 'high', ''],
  [/[!]{2,}|[!]/g, '감탄부호', 4, 'low', '.'],
  [/[{[]?[A-Za-z ]{0,12}AI[{]?[A-Za-z ]{0,12}[}\]]?/g, 'AI 언급', 2, 'info', ''],
  [/여정|로드맵|온보딩/g, '스타트업 용어', 4, 'low', ''],
  [/(?:습니다|입니다|합니다)\.?\s*(?:습니다|입니다|합니다)/g, '문장 종결 반복', 4, 'low', '']
];

const SAFE_FIX = {
  '원스톱/솔루션': (m) => (m.indexOf('솔루션') >= 0 && m.indexOf('원스톱') < 0 && m.indexOf('토탈') < 0 ? '' : '한 번에 끝나는'),
  '최상급 수식': () => ''
};

function countSentences(t) {
  return (t.match(/[.!?](?=\s|$)/g) || []).length;
}

export function lintText(text = '') {
  const src = String(text);
  const hits = [];
  if (!src.trim()) return { hits, penalty: 0 };

  RULES.forEach(([re, rule, weight, sev, fix]) => {
    const rx = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
    let m;
    while ((m = rx.exec(src)) !== null) {
      if (!m[0]) break;
      hits.push({
        index: m.index,
        text: m[0],
        rule,
        weight,
        severity: sev,
        fix: fix || ''
      });
      if (hits.length > 80) break;
    }
  });

  // 한 문단이 5문장을 넘으면 AI가 늘어놓은 글처럼 읽힙니다.
  const paras = src.split(/\n+/).filter((p) => p.trim());
  paras.forEach((p) => {
    if (countSentences(p) >= 5) {
      hits.push({ index: 0, text: p.slice(0, 42) + '…', rule: '긴 문단(5문장 이상)', weight: 6, severity: 'mid', fix: '' });
    }
  });

  // 같은 단어로 시작하는 문장이 세 번 이상
  const starts = {};
  (src.match(/[^.!?\n]+/g) || []).forEach((s) => {
    const w = s.trim().slice(0, 2);
    if (w.length === 2) starts[w] = (starts[w] || 0) + 1;
  });
  Object.entries(starts).forEach(([w, n]) => {
    if (n >= 3) hits.push({ index: 0, text: w + '…', rule: '문장 첫머리 반복', weight: 4, severity: 'low', fix: '' });
  });

  const penalty = hits.reduce((a, h) => a + h.weight, 0);
  return { hits, penalty };
}

export function rewriteText(text = '') {
  let out = String(text);
  const applied = [];

  /* 자동 수정은 "지워도 문장이 무너지지 않는 것"만 합니다.
     조사가 붙은 명사(솔루션으로, 혁신합니다)는 지우면 비문이 되므로
     건드리지 않고 진단 목록에만 남깁니다. */
  const replacements = [
    // 통째로 바꿔도 말이 되는 관용구
    [/원스톱 ?솔루션으로/g, '한 번에 끝나는 방식으로'],
    [/원스톱 ?솔루션을/g, '한 번에 끝나는 방식을'],
    [/원스톱 ?솔루션/g, '한 번에 끝나는 방식'],
    [/토탈 ?솔루션으로/g, '전체를 맡는 서비스로'],
    [/토탈 ?솔루션/g, '전체를 맡는 서비스'],
    [/올인원 ?솔루션/g, '한 번에 끝나는 서비스'],
    [/귀하의/g, '고객님의'],
    [/귀사의/g, '회사의'],
    [/귀하|귀사/g, '고객님'],
    [/지금 바로 (?:시작|확인|만나)[^\s.!?]*/g, '시작하십시오'],
    [/문의 ?주시면 (?:친절히|자세히) [^.!\n]*/g, '전화 주십시오'],
    [/함께 만들어가는/g, '같이 짓는'],
    [/함께 성장하는/g, '같이 크는'],
    [/무한한 가능성(을|이|은|는)?/g, '여지'],
    [/새로운 (?:여정|지평|차원)/g, '다음 단계'],
    [/완벽하게/g, '끝까지'],
    [/완벽한/g, '빈틈없는'],
    [/압도적인/g, '빠른'],
    [/차원이 다른/g, '다른'],
    [/혁명적인/g, '큰'],
    [/획기적인/g, '새로운'],
    [/독보적인/g, '단독의'],
    [/폭발적인/g, '큰'],
    [/최첨단\s?/g, ''],
    [/혁신적인\s?/g, ''],
    [/최고의\s?/g, ''],
    [/최상의\s?/g, ''],
    [/고객 ?중심의\s?/g, ''],
    [/미래를 선도하는\s?/g, ''],
    [/업계를 선도하는\s?/g, ''],
    [/(?:^|[.!?]\s)또한,?\s?/g, (m) => m.replace('또한,', '').replace('또한', '')],
    [/(?:^|[.!?]\s)더불어\s?/g, (m) => m.replace('더불어', '')],
    [/(?:^|[.!?]\s)나아가\s?/g, (m) => m.replace('나아가', '')],
    [/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ''],
    [/[!]+/g, '.'],
    [/\s—\s/g, ' · '],
    [/—/g, '·'],
    [/[ ]{2,}/g, ' ']
  ];

  replacements.forEach(([re, rep]) => {
    const before = out;
    out = out.replace(re, rep);
    if (before !== out) applied.push(re.source);
  });

  out = out.replace(/\s{2,}/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n');
  out = out.replace(/(^|\n)\s+/g, '$1').trim();
  return { text: out, applied };
}

/* 이 문장이 자동으로 고칠 수 있는지 (수정 결과가 실제로 달라지는지) */
export function isAutoFixable(text) {
  return rewriteText(text).text !== String(text);
}

export function scoreLabel(score) {
  if (score >= 92) return { grade: '사람이 쓴 글', tone: 'good' };
  if (score >= 78) return { grade: '조금만 다듬으면', tone: 'ok' };
  if (score >= 60) return { grade: 'AI 냄새가 납니다', tone: 'warn' };
  return { grade: '템플릿 냄새가 심합니다', tone: 'bad' };
}

const SKIP_KEYS = new Set([
  'image', 'imageAlt', 'ctaHref', 'cta2Href', 'href', 'domain', 'phone', 'email', 'regno',
  'id', 'type', 'variant', 'no'
]);

const FIELD_LABEL = {
  title: '제목',
  body: '본문',
  eyebrow: '아이브로',
  label: '라벨',
  note: '각주',
  quote: '인용',
  q: '질문',
  a: '답변',
  caption: '캡션',
  meta: '메타',
  cta1: '버튼 1',
  cta2: '버튼 2',
  price: '가격',
  name: '이름',
  features: '특징'
};

const SKIP_SECTIONS = new Set(['image', 'imageAlt']);

export function collectTexts(doc) {
  const out = [];
  const walk = (val, path, label) => {
    if (typeof val === 'string') {
      if (!val.trim()) return;
      out.push({ path, label, text: val });
      return;
    }
    if (Array.isArray(val)) {
      val.forEach((v, i) => walk(v, `${path}.${i}`, label));
      return;
    }
    if (val && typeof val === 'object') {
      Object.entries(val).forEach(([k, v]) => {
        if (SKIP_KEYS.has(k)) return;
        walk(v, path ? `${path}.${k}` : k, FIELD_LABEL[k] || label);
      });
    }
  };
  doc.sections.forEach((sec) => {
    Object.entries(sec).forEach(([k, v]) => {
      if (k === 'id' || k === 'type' || k === 'nav' || SKIP_KEYS.has(k)) return;
      walk(v, `sections.${doc.sections.indexOf(sec)}.${k}`, FIELD_LABEL[k] || k);
    });
  });
  ['meta.title', 'meta.description'].forEach((p) => {
    const v = p.split('.').reduce((o, k) => o?.[k], doc);
    if (v) out.push({ path: p, label: p === 'meta.title' ? '페이지 제목' : '검색 설명', text: v });
  });
  return out;
}

export function lintDocument(doc) {
  const entries = collectTexts(doc).filter((t) => t.label !== '버튼 1' || t.text.length > 6);
  const hits = [];
  let penalty = 0;
  let words = 0;
  entries.forEach((e) => {
    words += e.text.replace(/\s/g, '').length;
    const r = lintText(e.text);
    penalty += r.penalty;
    r.hits.forEach((h) => hits.push({ ...h, path: e.path, label: e.label, source: e.text }));
  });
  // 글이 많을수록 같은 실수의 총량이 커지므로 밀도로 채점합니다.
  const score = Math.max(8, Math.min(100, Math.round(100 * Math.exp((-4.0 * penalty) / Math.max(240, words)))));
  const byPath = {};
  hits.forEach((h) => {
    byPath[h.path] = byPath[h.path] || { path: h.path, label: h.label, source: h.source, hits: [], penalty: 0 };
    byPath[h.path].hits.push(h);
    byPath[h.path].penalty += h.weight;
  });
  return {
    score,
    ...scoreLabel(score),
    hits,
    entries: Object.values(byPath).sort((a, b) => b.penalty - a.penalty),
    totalChars: words
  };
}

export function getByPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

export function setByPath(obj, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  const target = keys.reduce((o, k) => o[k], obj);
  target[last] = value;
}

export function fixText(text) {
  return rewriteText(text).text;
}
