/* ATELIER — 납품 패키지 만들기
   index.html + assets + 납품 문서를 ZIP 하나로 묶습니다. */

import { renderDocument } from './render.js?v=1796389205';
import { buildCSS } from './css.js?v=1796389205';
import { makeZip, dataUrlToBytes, mimeOf } from './zip.js?v=1796389205';

export function slugify(name) {
  return (name || 'site')
    .toLowerCase()
    .replace(/[^a-z0-9가-힣]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'site';
}

export function collectImageSrcs(doc) {
  const out = [];
  const push = (v) => { if (typeof v === 'string' && v.trim()) out.push(v); };
  const walk = (val, key) => {
    if (Array.isArray(val)) return val.forEach((v) => walk(v, key));
    if (val && typeof val === 'object') {
      Object.entries(val).forEach(([k, v]) => walk(v, k));
      return;
    }
    if (key === 'image') push(val);
  };
  doc.sections.forEach((s) => walk(s));
  return [...new Set(out)];
}

function extOf(mime, fallback = 'jpg') {
  return { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/avif': 'avif' }[mime] || fallback;
}

async function fetchBytes(src) {
  const res = await fetch(src, { mode: 'cors' });
  if (!res.ok) throw new Error(`${res.status}`);
  const blob = await res.blob();
  return { bytes: new Uint8Array(await blob.arrayBuffer()), mime: blob.type || mimeOf(src) };
}

async function recompress(bytes, mime, maxW = 1600, quality = 0.82) {
  if (!/^image\/(jpeg|png|webp)$/.test(mime)) return { bytes, mime };
  try {
    const blob = new Blob([bytes], { type: mime });
    const bmp = await createImageBitmap(blob);
    const scale = Math.min(1, maxW / bmp.width);
    if (scale === 1 && mime === 'image/jpeg' && bytes.length < 260 * 1024) {
      bmp.close?.();
      return await canvasEncode(bmp, bmp.width, bmp.height, quality);
    }
    const out = await canvasEncode(bmp, Math.round(bmp.width * scale), Math.round(bmp.height * scale), quality);
    bmp.close?.();
    return out;
  } catch (e) {
    return { bytes, mime };
  }
}

function canvasEncode(bmp, w, h, quality) {
  return new Promise((resolve, reject) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.drawImage(bmp, 0, 0, w, h);
    c.toBlob(async (blob) => {
      if (!blob) return reject(new Error('encode failed'));
      resolve({ bytes: new Uint8Array(await blob.arrayBuffer()), mime: 'image/jpeg' });
    }, 'image/jpeg', quality);
  });
}

/* 문서에 쓰인 이미지를 모아 파일 목록과 경로 대체표를 만듭니다. */
export async function buildAssets(doc, opts = {}) {
  const { optimize = true, maxW = 1600 } = opts;
  const srcs = collectImageSrcs(doc);
  const files = [];
  const map = {};
  let n = 0;
  const names = ['hero', 'about', 'work-1', 'work-2', 'work-3', 'work-4', 'team', 'cta'];

  for (const src of srcs) {
    n++;
    try {
      let bytes, mime;
      if (src.startsWith('data:')) {
        const d = dataUrlToBytes(src);
        bytes = d.bytes; mime = d.mime;
      } else {
        const f = await fetchBytes(src);
        bytes = f.bytes; mime = f.mime;
      }
      if (optimize) {
        const r = await recompress(bytes, mime, maxW);
        bytes = r.bytes; mime = r.mime;
      }
      const base = names[(n - 1) % names.length] + (n > names.length ? `-${n}` : '');
      const path = `assets/${base}.${extOf(mime)}`;
      files.push({ name: path, data: bytes });
      map[src] = path;
    } catch (e) {
      // 외부 이미지를 받을 수 없으면 원래 주소를 그대로 씁니다.
      map[src] = src;
    }
  }
  return { files, map };
}

export function copyDeck(doc) {
  const lines = [`# ${doc.brand.name} — 카피 원고`, '', `> ATELIER로 내보낸 원고입니다. 수정은 index.html 또는 ATELIER에서.`, ''];
  doc.sections.forEach((s) => {
    if (s.type === 'hero') {
      lines.push(`## 히어로`, ``, `- 아이브로: ${s.eyebrow || ''}`, `- 제목: ${s.title.replace(/\n/g, ' / ')}`, `- 본문: ${s.body}`, ``, ``);
    } else if (s.items) {
      lines.push(`## ${s.title || s.type}`, '');
      s.items.forEach((it) => lines.push(`### ${it.no || ''} ${it.title || it.caption || it.q || ''}`, `${it.body || it.a || ''}`, it.meta ? `_${it.meta}_` : '', ''));
    } else if (s.type === 'quote') {
      lines.push(`## 인용`, ``, `> ${s.quote}`, `> — ${s.author}, ${s.role}`, '');
    } else if (s.type === 'cta') {
      lines.push(`## CTA`, ``, `${s.title}`, `${s.body}`, '');
    } else if (s.type === 'pricing') {
      lines.push(`## 요금제`, '');
      s.plans.forEach((p) => lines.push(`### ${p.name} — ${p.price} ${p.note || ''}`, p.features.map((f) => `- ${f}`).join('\n'), ''));
    } else if (s.type === 'stats') {
      lines.push(`## 숫자`, '');
      s.items.forEach((i) => lines.push(`- ${i.value} — ${i.label}`));
      lines.push('');
    }
  });
  return lines.join('\n');
}

export function deliveryGuide(doc, opts = {}) {
  const external = opts.externalImages || [];
  return `# ${doc.brand.name} — 납품 가이드

이 폴더는 ATELIER에서 내보낸 정적 사이트입니다. 빌드 도구 없이 그대로 올리면 됩니다.

## 구성

\`\`\`
index.html          페이지 전체 (스타일 포함)
assets/*.jpg        사진
README.txt          이 문서 요약
DELIVERY.md         이 문서
copy-deck.md        섹션별 카피 원고
tokens.json         색·활자·간격 토큰
\`\`\`

## 1. 올리는 방법 (셋 중 하나)

**Netlify Drop** — https://app.netlify.com/drop 에 폴더를 끌어다 놓으면 30초 안에 주소가 나옵니다. 카드 등록 없이 무료.

**Vercel** — \`npx vercel\` 로 이 폴더에서 실행하거나, GitHub에 올린 뒤 Import. 프레임워크 없음(Framework Preset: Other)으로 두십시오.

**기존 호스팅(FTP)** — index.html과 assets 폴더를 public 폴더에 그대로 업로드.

## 2. 도메인 연결

- 보유 도메인이 있으면 호스팅의 Domains 메뉴에서 A 레코드(또는 CNAME)를 안내값으로 바꿉니다.
- 카페24·가비아 같은 국내 호스팅은 FTP 업로드 후 [도메인 관리]에서 네임서버만 맞추면 됩니다.

## 2-1. Framer · Webflow 로 옮길 때

Framer는 HTML 가져오기를 지원하지 않습니다. 두 가지 길이 있습니다.

**빠른 길 — 임베드** : Framer에서 Code Component(또는 Embed)를 만들고 index.html의 \`<body>\` 안쪽과 \`<style>\`을 그대로 붙입니다. 한 페이지짜리 랜딩이면 30분이면 끝납니다. 폼·결제가 없는 소개형 사이트에 적합합니다.

**제대로 된 길 — 다시 짓기** : 이 패키지의 copy-deck.md(문구)와 tokens.json(색·활자·간격)을 Framer에 그대로 옮깁니다. 섹션 순서와 여백 값은 index.html의 CSS 변수에서 숫자만 가져오면 됩니다. 디자이너가 유지보수를 맡을 때는 이쪽을 권합니다.

Webflow도 같은 방식입니다. HTML을 직접 붙이는 대신, 토큰을 Webflow 변수로 옮기고 섹션을 다시 조립합니다.

## 3. 글 고치기

index.html에서 화면에 보이는 문장을 그대로 찾아 바꾸면 됩니다. 스타일은 상단 \`<style>\` 한 곳에 모여 있고, 아래 변수만 바꿔도 전체 색이 바뀝니다.

\`\`\`css
:root{
  --bg:${doc.theme?.palette || ''}      /* 배경 */
  --ink:#...     /* 글자 */
  --accent:#...  /* 강조 */
}
\`\`\`

## 4. 사진 바꾸기

- assets 폴더의 파일을 같은 이름으로 덮어쓰면 가장 간단합니다.
- 새 사진은 가로 1600px, JPEG 품질 80이면 충분합니다. 히어로는 1600×1100, 세로형은 1200×1600을 권합니다.

## 5. 검색·공유 설정

\`<title>\`과 \`<meta name="description">\`을 실제 문구로 바꾸십시오. 현재 값:

- 제목: ${doc.meta.title}
- 설명: ${doc.meta.description}

## 6. 인수인계 체크

- [ ] 대표 전화·주소·사업자번호를 실제 값으로 교체
- [ ] 개인정보처리방침 링크 추가(문의 폼을 붙이는 경우 필수)
- [ ] 파비콘 추가(\`<link rel="icon" href="assets/favicon.png">\`)
- [ ] 모바일에서 메뉴·버튼 확인
- [ ] 호스팅 자동 배포(Git 연동) 여부 결정
${external.length ? `\n> 외부 주소로 남아 있는 이미지 ${external.length}건: ${external.join(', ')} — 직접 내려받아 assets에 넣는 편이 안전합니다.\n` : ''}
## 7. AI 티 제거 메모

이 사이트는 다음을 지키고 있습니다. 수정할 때도 유지하십시오.

- 보라 그라데이션·이모지·3열 카드 금지
- 형용사 대신 숫자와 사실
- 버튼 이름은 동작 그대로("무료로 시작", "상담 신청")
- 한 문단 3문장 이내

## 라이선스

사진은 Unsplash 라이선스(상업 이용 가능, 저작자 표시 불필요)로 제공된 예시입니다. 실제 고객 사진으로 교체하십시오. 폰트는 Pretendard(SIL OFL)와 Google Fonts(Inter, Noto Serif KR, Instrument Serif, IBM Plex Mono)입니다.
`;
}

function readme(doc) {
  return `${doc.brand.name} — 정적 사이트 패키지
ATELIER에서 내보냄 · ${new Date().toISOString().slice(0, 10)}

index.html 을 열면 바로 보입니다. 서버 없이 파일만 올리면 됩니다.
자세한 내용은 DELIVERY.md 를 보십시오.
`;
}

export async function buildPackage(doc, opts = {}) {
  const inlineCSS = opts.inlineCSS !== false;
  const { files: assetFiles, map } = await buildAssets(doc, { optimize: opts.optimize !== false });
  const html = renderDocument(doc, { editable: false, inlineCSS, images: map, script: true });
  const external = Object.entries(map).filter(([k, v]) => v === k && /^https?:/.test(k)).map(([k]) => k);

  const files = [{ name: 'index.html', data: html }];
  if (!inlineCSS) files.push({ name: 'assets/site.css', data: buildCSS(doc) });
  files.push(...assetFiles);
  files.push({ name: 'README.txt', data: readme(doc) });
  files.push({ name: 'DELIVERY.md', data: deliveryGuide(doc, { externalImages: external }) });
  files.push({ name: 'copy-deck.md', data: copyDeck(doc) });
  files.push({
    name: 'tokens.json',
    data: JSON.stringify({ brand: doc.brand, theme: doc.theme, meta: doc.meta, exportedAt: new Date().toISOString() }, null, 2)
  });

  return { files, external, html };
}

export async function downloadPackage(doc, opts = {}) {
  const { files } = await buildPackage(doc, opts);
  const blob = await makeZip(files);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${slugify(doc.brand.name)}-site.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return { name: a.download, size: blob.size, count: files.length };
}
