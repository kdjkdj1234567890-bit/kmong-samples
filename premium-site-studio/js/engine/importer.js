/* ATELIER — HTML / ZIP 불러오기
   원본 사이트의 글·이미지·구조를 읽어 편집 가능한 문서로 바꿉니다.
   디자인은 버리고 "무엇을 말하는 사이트인지"만 가져옵니다. */

import { readZip, mimeOf, bytesToBase64 } from './zip.js?v=1796389279';
import { PRESETS } from '../data/presets.js?v=1796389279';
import { PALETTES } from '../data/palettes.js?v=1796389279';

const clean = (s = '') =>
  s.replace(/\u00a0/g, ' ').replace(/[\u200b-\u200d\ufeff]/g, '').replace(/\s+/g, ' ').trim();

function splitTitle(title) {
  const t = clean(title);
  const cut = t.split(/\s[|·—–-]\s/)[0];
  return cut.length > 1 && cut.length <= 40 ? cut : t.slice(0, 40);
}

function domainOf(doc) {
  const link = doc.querySelector('link[rel="canonical"]');
  if (link?.href) {
    try { return new URL(link.href).hostname.replace(/^www\./, ''); } catch (e) { /* noop */ }
  }
  const og = doc.querySelector('meta[property="og:url"]')?.content;
  if (og) {
    try { return new URL(og).hostname.replace(/^www\./, ''); } catch (e) { /* noop */ }
  }
  return 'example.com';
}

/* 원본 배경색에 가장 가까운 팔레트를 고릅니다. */
function paletteFrom(html) {
  const bodyStyle = (html.match(/body\s*\{[^}]*background(?:-color)?\s*:\s*([^;}]+)/i) || [])[1] || '';
  const hex = (bodyStyle.match(/#([0-9a-f]{3,8})/i) || [])[1] || '';
  if (!hex) return 'paper';
  const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex.slice(0, 6);
  const val = parseInt(full, 16);
  const r = (val >> 16) & 255, g = (val >> 8) & 255, b = val & 255;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  let best = PALETTES[0], bestD = Infinity;
  PALETTES.forEach((p) => {
    const pv = parseInt(p.bg.slice(1), 16);
    const pr = (pv >> 16) & 255, pg = (pv >> 8) & 255, pb = pv & 255;
    const d = Math.abs(pr - r) + Math.abs(pg - g) + Math.abs(pb - b);
    if (d < bestD) { bestD = d; best = p; }
  });
  if (lum > 0.82 && best.mode !== 'light') return 'chalk';
  return best.id;
}

function makeSection(type, props) {
  return { id: props.id || type, type, nav: !!props.nav, ...props };
}

function textOf(el) {
  if (!el) return '';
  const html = el.innerHTML || '';
  return clean(html.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' '));
}

function liToItem(li, i) {
  const h = li.querySelector('h3,h4,strong,b');
  const title = h ? textOf(h) : clean(textOf(li).split(/[.!?。，]/)[0]).slice(0, 40);
  let body = textOf(li);
  if (body.startsWith(title)) body = clean(body.slice(title.length)).replace(/^[.。!?,]\s*/, '');
  if (h) body = clean(body.slice(body.indexOf(title) === 0 ? title.length : 0));
  return {
    no: String(i + 1).padStart(2, '0'),
    title: title || `항목 ${i + 1}`,
    body: body === title ? '' : body.length > 220 ? body.slice(0, 220) + '…' : body,
    meta: ''
  };
}

export function htmlToDoc(html, opts = {}) {
  const parser = new DOMParser();
  const src = parser.parseFromString(html, 'text/html');
  const body = src.body;
  const base = JSON.parse(JSON.stringify(PRESETS.find((p) => p.id === (opts.basePreset || 'dodam'))));

  const titleTag = textOf(src.querySelector('title'));
  const h1 = src.querySelector('h1') || body.querySelector('h2');
  const brandName = splitTitle(titleTag) || textOf(h1) || '새 프로젝트';
  const desc = src.querySelector('meta[name="description"]')?.content || '';

  const navLinks = [...src.querySelectorAll('header a, nav a')]
    .map(textOf)
    .filter((t) => t && t.length < 20 && !/^(홈|home|메뉴|menu|logo)$/i.test(t))
    .slice(0, 4);

  /* 본문 요소를 순서대로 훑어 섹션을 만듭니다. */
  const blocks = [];
  const all = [...body.querySelectorAll('h1,h2,h3,p,ul,ol,img,figure')];
  const seen = new Set();
  all.forEach((el) => {
    if (seen.has(el)) return;
    if (el.closest('header') || el.closest('nav') || el.closest('footer')) return;
    blocks.push(el);
  });

  const heroTitle = textOf(h1) || brandName;
  let heroBody = '';
  const heroImg = src.querySelector('h1 ~ img, img')?.getAttribute('src') || '';
  for (const b of blocks) {
    if (b.tagName === 'P') {
      const t = textOf(b);
      if (t.length > 30) heroBody = t.length > 260 ? t.slice(0, 260) + '…' : t;
      if (heroBody) break;
    }
  }

  const sections = [];
  const usedIds = new Set();

  sections.push(makeSection('hero', {
    id: 'hero',
    eyebrow: brandName,
    title: heroTitle.length > 80 ? heroTitle.slice(0, 78) + '…' : heroTitle,
    body: heroBody || '원본에서 가져온 문장이 없습니다. 첫 문단을 직접 써 주십시오.',
    cta1: '문의하기', cta2: '자세히 보기',
    note: '',
    image: heroImg,
    imageAlt: brandName
  }));
  usedIds.add('hero');

  /* h2 단위로 섹션 분해 */
  const h2s = [...body.querySelectorAll('h2')].filter((h) => !h.closest('header,nav,footer'));
  h2s.slice(0, 7).forEach((h, idx) => {
    const heading = textOf(h);
    if (!heading || heading === heroTitle) return;
    const texts = [];
    const imgs = [];
    let items = [];
    let sib = h.nextElementSibling;
    let guard = 0;
    while (sib && guard < 14) {
      if (['H2', 'H1'].includes(sib.tagName)) break;
      if (sib.tagName === 'P') {
        const t = textOf(sib);
        if (t) texts.push(t);
      } else if (sib.tagName === 'IMG') {
        imgs.push(sib.getAttribute('src'));
      } else if (sib.tagName === 'FIGURE') {
        const im = sib.querySelector('img');
        if (im) imgs.push(im.getAttribute('src'));
      } else if (['UL', 'OL'].includes(sib.tagName)) {
        const lis = [...sib.querySelectorAll(':scope > li')];
        if (lis.length >= 2) items = lis.map(liToItem);
      } else if (sib.querySelectorAll) {
        sib.querySelectorAll('img').forEach((im) => imgs.push(im.getAttribute('src')));
        if (items.length === 0) {
          const lis = [...sib.querySelectorAll('li')];
          if (lis.length >= 3 && lis.length <= 6) items = lis.map(liToItem);
        }
      }
      sib = sib.nextElementSibling;
      guard++;
    }

    let id = `sec${idx + 1}`;
    if (usedIds.has(id)) id = `sec${idx + 1}b`;
    usedIds.add(id);

    if (items.length >= 2) {
      sections.push(makeSection('index', {
        id,
        label: 'SERVICE',
        title: heading,
        body: texts[0] || '',
        items: items.slice(0, 4),
        nav: navLinks.some((n) => heading.includes(n))
      }));
    } else if (imgs.length >= 2) {
      sections.push(makeSection('gallery', {
        id,
        label: 'WORK',
        title: heading,
        items: imgs.slice(0, 4).map((src, i) => ({ image: src, caption: `이미지 ${i + 1}`, meta: '' })),
        nav: false
      }));
    } else {
      const paragraph = texts.join(' ');
      sections.push(makeSection('statement', {
        id,
        label: 'ABOUT',
        title: heading,
        body: paragraph.length > 520 ? paragraph.slice(0, 518) + '…' : paragraph || '내용을 채워 주십시오.',
        image: imgs[0] || '',
        imageAlt: heading,
        nav: navLinks.some((n) => heading.includes(n))
      }));
    }
  });

  /* 연락처 */
  const tel = src.querySelector('a[href^="tel:"]')?.getAttribute('href')?.replace('tel:', '') || '';
  const mail = src.querySelector('a[href^="mailto:"]')?.getAttribute('href')?.replace('mailto:', '') || '';

  // 진짜 CTA 섹션이 없으면 마지막에 하나 붙입니다.
  sections.push(makeSection('cta', {
    id: 'cta',
    label: 'CONTACT',
    title: `${brandName}에 대해 더 알고 싶다면`,
    body: '원본의 문의 문구를 다듬어 쓰십시오.',
    cta1: tel || '문의하기',
    cta2: mail ? '이메일 보내기' : '',
    note: '',
    nav: true
  }));

  const doc = {
    ...base,
    id: 'imported-' + Date.now().toString(36),
    presetId: null,
    source: 'import',
    importedFrom: opts.fileName || 'HTML',
    brand: {
      ...base.brand,
      name: brandName,
      mark: brandName.slice(0, 1),
      tagline: clean(desc).slice(0, 60) || base.brand.tagline,
      domain: domainOf(src),
      phone: tel || '',
      email: mail || '',
      address: '',
      hours: ''
    },
    nav: navLinks.map((n, i) => {
      const target = sections.find((s) => s.nav) || sections[Math.min(i + 1, sections.length - 1)];
      return { label: n, href: '#' + target.id };
    }),
    navCta: '문의하기',
    meta: {
      title: titleTag || `${brandName} — 홈페이지`,
      description: clean(desc) || `${brandName}의 소개와 문의.`
    },
    theme: { ...base.theme, palette: paletteFrom(html) },
    sections
  };

  /* 내비 라벨을 실제 섹션에 순서대로 붙입니다. */
  const navSecs = doc.sections.filter((s) => s.nav);
  navLinks.forEach((label, i) => {
    if (navSecs[i]) navSecs[i].navLabel = label;
  });
  doc.nav = navSecs.slice(0, 4).map((s) => ({ label: s.navLabel, href: '#' + s.id }));

  return doc;
}

/* ZIP 안의 CSS·이미지를 HTML 에 인라인해 미리보기와 편집이 가능하게 만듭니다. */
async function inlineZipAssets(html, zip, htmlPath) {
  const dir = htmlPath.includes('/') ? htmlPath.slice(0, htmlPath.lastIndexOf('/') + 1) : '';
  const resolve = (p) => {
    if (!p || /^(https?:|data:|#)/.test(p)) return p;
    const cleanP = p.replace(/^\.\//, '');
    const candidates = [dir + cleanP, cleanP, decodeURIComponent(dir + cleanP)];
    for (const c of candidates) {
      const f = zip.files.find((x) => x.name === c || x.name.endsWith('/' + c));
      if (f) return f;
    }
    return null;
  };

  let out = html;

  // <link rel=stylesheet> → <style>
  const links = [...out.matchAll(/<link[^>]+rel=["']?stylesheet["']?[^>]*>/gi)].map((m) => m[0]);
  for (const tag of links) {
    const href = (tag.match(/href=["']([^"']+)["']/i) || [])[1];
    const f = resolve(href);
    if (f && /\.css$/i.test(f.name)) {
      const css = new TextDecoder().decode(f.data).replace(/url\((['"]?)([^)'"]+)\1\)/g, (m0, q, p) => {
        const asset = resolve(p);
        return asset && !/\.css$/i.test(asset.name)
          ? `url(data:${mimeOf(asset.name)};base64,${bytesToBase64(asset.data)})`
          : m0;
      });
      out = out.replace(tag, `<style>\n${css}\n</style>`);
    } else {
      out = out.replace(tag, '');
    }
  }

  // 이미지 → data URL
  out = out.replace(/(<img[^>]+src=["'])([^"']+)(["'])/gi, (m0, a, src, b) => {
    const f = resolve(src);
    return f ? `${a}data:${mimeOf(f.name)};base64,${bytesToBase64(f.data)}${b}` : m0;
  });

  return out;
}

export async function importFile(file) {
  const name = file.name || 'file';
  if (/\.zip$/i.test(name)) {
    const zip = await readZip(file);
    const htmlEntry =
      zip.files.find((f) => /(^|\/)index\.html?$/i.test(f.name)) ||
      zip.files.find((f) => /\.html?$/i.test(f.name));
    if (!htmlEntry) throw new Error('ZIP 안에 HTML 파일이 없습니다.');
    const html = new TextDecoder().decode(htmlEntry.data);
    const inlined = await inlineZipAssets(html, zip, htmlEntry.name);
    return htmlToDoc(inlined, { fileName: name, basePreset: 'dodam' });
  }
  if (/\.html?$/i.test(name)) {
    const html = await file.text();
    return htmlToDoc(html, { fileName: name, basePreset: 'dodam' });
  }
  throw new Error('.html 또는 .zip 파일만 읽을 수 있습니다.');
}
