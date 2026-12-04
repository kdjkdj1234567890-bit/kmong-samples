/* ATELIER — 문서 모델 → 완성 HTML
   미리보기와 내보내기가 이 함수 하나를 공유합니다. */

import { buildCSS } from './css.js?v=1796389031';
import { FONT_LINK, PRETENDARD_LINK, TYPES, PALETTES } from '../data/palettes.js?v=1796389031';

const esc = (s = '') =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* 줄바꿈은 <br>, *강조* 는 <em> 으로. 이스케이프 후 처리해서 주입은 막습니다. */
function fmt(s = '') {
  const safe = esc(s);
  return safe.replace(/\*(.+?)\*/g, '<em>$1</em>').replace(/\n/g, '<br>');
}

const attr = (s = '') => esc(s).replace(/\n/g, ' ');

function heroVariant(sec, skin) {
  if (sec.variant && sec.variant !== 'auto') return sec.variant;
  if (skin === 'dodam') return 'full';
  if (skin === 'cheongram' || skin === 'muk') return 'center';
  return 'split';
}

function renderNav(doc) {
  const links = doc.sections.filter((s) => s.nav).slice(0, 4);
  const navLinks = links
    .map((s) => `<a href="#${attr(s.id)}">${esc(s.navLabel || s.label || s.title?.split('\n')[0] || s.id)}</a>`)
    .join('');
  const mobile = doc.sections
    .filter((s) => s.nav)
    .map((s) => `<a href="#${attr(s.id)}">${esc(s.navLabel || s.label || s.title?.split('\n')[0] || s.id)}</a>`)
    .join('');
  return `<header class="nav">
  <div class="nav-in">
    <a class="brand" href="#top" aria-label="${attr(doc.brand.name)} 홈">
      <span class="mark">${esc(doc.brand.mark || doc.brand.name.slice(0, 1))}</span>
      <span class="bname">${esc(doc.brand.name)}</span>
    </a>
    <nav class="nav-links" aria-label="주요 메뉴">${navLinks}</nav>
    <div class="nav-cta">
      <a class="btn btn--sm" href="#${attr(doc.sections.find((s) => s.type === 'cta')?.id || 'cta')}">${esc(doc.navCta || '문의하기')}</a>
      <button class="nav-toggle" aria-label="메뉴 열기" aria-expanded="false" aria-controls="mmenu"><span></span><span></span></button>
    </div>
  </div>
  <div class="mobile-menu" id="mmenu">${mobile}</div>
</header>`;
}

function renderHero(sec, doc, editable) {
  const e = (f) => (editable ? ` data-e="${sec.id}.${f}"` : '');
  const variant = heroVariant(sec, doc.theme.skin);
  const actions = actionsHTML(sec, e);
  const note = sec.note ? `<p class="note"${e('note')}>${fmt(sec.note)}</p>` : '';

  if (variant === 'full') {
    return `<section class="sec hero hero--full" id="${sec.id}" data-sec="${sec.id}">
  <div class="hero-bg"><img src="${attr(sec.image)}" alt="${attr(sec.imageAlt || '')}" loading="eager"${e('image')}></div>
  <div class="hero-inner">
    <p class="eyebrow"${e('eyebrow')}>${fmt(sec.eyebrow)}</p>
    <h1 class="display" style="margin-top:22px"${e('title')}>${fmt(sec.title)}</h1>
    <div class="hero-foot">
      <div>
        <p class="lede"${e('body')}>${fmt(sec.body)}</p>
        ${actions}
      </div>
      <p class="note"${e('note')}>${fmt(sec.note || '')}</p>
    </div>
  </div>
</section>`;
  }

  if (variant === 'center') {
    return `<section class="sec hero hero--center" id="${sec.id}" data-sec="${sec.id}">
  <div class="wrap hero-copy">
    <p class="eyebrow"${e('eyebrow')}>${fmt(sec.eyebrow)}</p>
    <h1 class="display" style="margin-top:26px"${e('title')}>${fmt(sec.title)}</h1>
    <p class="lede"${e('body')}>${fmt(sec.body)}</p>
    ${actions}
    ${note}
  </div>
  <div class="hero-band">
    <div class="wrap">
      <img src="${attr(sec.image)}" alt="${attr(sec.imageAlt || '')}" loading="eager"${e('image')}>
      <div class="hero-caption"><span class="note">${fmt(sec.caption || '')}</span><span class="note">${esc(doc.brand.domain)}</span></div>
    </div>
  </div>
</section>`;
  }

  /* split */
  return `<section class="sec hero hero--split" id="${sec.id}" data-sec="${sec.id}">
  <div class="wrap">
    <div class="hero-head">
      <p class="eyebrow"${e('eyebrow')}>${fmt(sec.eyebrow)}</p>
      <span class="hero-index">${esc(doc.brand.domain)}</span>
    </div>
    <div class="hero-grid">
      <div class="hero-copy">
        <h1 class="display"${e('title')}>${fmt(sec.title)}</h1>
        <p class="lede"${e('body')}>${fmt(sec.body)}</p>
        ${actions}
      </div>
      <figure class="hero-media">
        <img src="${attr(sec.image)}" alt="${attr(sec.imageAlt || '')}" loading="eager"${e('image')}>
      </figure>
    </div>
    <div class="hero-caption">
      <span class="note"${e('note')}>${fmt(sec.note || '')}</span>
      <span class="note">${esc(doc.brand.tagline || '')}</span>
    </div>
  </div>
</section>`;
}

function actionsHTML(sec, e) {
  if (!sec.cta1 && !sec.cta2) return '';
  const one = sec.cta1
    ? `<a class="btn" href="#${attr(sec.ctaHref || 'cta')}"${e('cta1')}>${fmt(sec.cta1)}<span class="arw">→</span></a>`
    : '';
  const two = sec.cta2 ? `<a class="btn btn--ghost" href="#${attr(sec.cta2Href || 'services')}"${e('cta2')}>${fmt(sec.cta2)}</a>` : '';
  return `<div class="actions">${one}${two}</div>`;
}

function renderStats(sec, doc, editable) {
  const e = (f) => (editable ? ` data-e="${sec.id}.${f}"` : '');
  const n = Math.min(sec.items.length, 4);
  return `<section class="sec stats" id="${sec.id}" data-sec="${sec.id}">
  <div class="wrap">
    <div class="stats-grid" data-c="${n}">
      ${sec.items
        .map(
          (it, i) => `<div class="stat">
        <div class="v"${e(`items.${i}.value`)}>${fmt(it.value)}</div>
        <div class="k"${e(`items.${i}.label`)}>${fmt(it.label)}</div>
      </div>`
        )
        .join('')}
    </div>
  </div>
</section>`;
}

function renderStatement(sec, doc, editable) {
  const e = (f) => (editable ? ` data-e="${sec.id}.${f}"` : '');
  const withMedia = !!sec.image;
  return `<section class="sec statement${withMedia ? ' statement--with-media' : ''}" id="${sec.id}" data-sec="${sec.id}">
  <div class="wrap">
    <div class="st-inner">
      <span class="label"${e('label')}>${fmt(sec.label)}</span>
      <div>
        <h2 class="sec-title"${e('title')}>${fmt(sec.title)}</h2>
        <p class="body"${e('body')}>${fmt(sec.body)}</p>
      </div>
    </div>
    ${withMedia ? `<figure class="st-media"><img src="${attr(sec.image)}" alt="${attr(sec.imageAlt || '')}" loading="lazy"${e('image')}></figure>` : ''}
  </div>
</section>`;
}

function renderIndex(sec, doc, editable) {
  const e = (f) => (editable ? ` data-e="${sec.id}.${f}"` : '');
  return `<section class="sec index" id="${sec.id}" data-sec="${sec.id}">
  <div class="wrap">
    <div class="sec-head">
      <span class="label"${e('label')}>${fmt(sec.label)}</span>
      <div>
        <h2 class="sec-title"${e('title')}>${fmt(sec.title)}</h2>
        ${sec.body ? `<p class="body"${e('body')}>${fmt(sec.body)}</p>` : ''}
      </div>
    </div>
    <div class="index-list">
      ${sec.items
        .map(
          (it, i) => `<div class="index-row">
        <div class="no"${e(`items.${i}.no`)}>${fmt(it.no)}</div>
        <h3 class="t"${e(`items.${i}.title`)}>${fmt(it.title)}</h3>
        <p class="d"${e(`items.${i}.body`)}>${fmt(it.body)}</p>
        <div class="m"${e(`items.${i}.meta`)}>${fmt(it.meta || '')}</div>
      </div>`
        )
        .join('')}
    </div>
  </div>
</section>`;
}

function renderGallery(sec, doc, editable) {
  const e = (f) => (editable ? ` data-e="${sec.id}.${f}"` : '');
  return `<section class="sec gallery-sec" id="${sec.id}" data-sec="${sec.id}">
  <div class="wrap">
    <div class="sec-head">
      <span class="label"${e('label')}>${fmt(sec.label)}</span>
      <div><h2 class="sec-title"${e('title')}>${fmt(sec.title)}</h2></div>
    </div>
    <div class="gallery">
      ${sec.items
        .map(
          (it, i) => `<div class="gal-item">
        <figure>
          <img src="${attr(it.image)}" alt="${attr(it.caption || '')}" loading="lazy"${e(`items.${i}.image`)}>
        </figure>
        <div class="gal-cap"><span class="c"${e(`items.${i}.caption`)}>${fmt(it.caption)}</span><span class="m"${e(`items.${i}.meta`)}>${fmt(it.meta || '')}</span></div>
      </div>`
        )
        .join('')}
    </div>
  </div>
</section>`;
}

function renderProcess(sec, doc, editable) {
  const e = (f) => (editable ? ` data-e="${sec.id}.${f}"` : '');
  const n = Math.min(sec.items.length, 4);
  return `<section class="sec process" id="${sec.id}" data-sec="${sec.id}">
  <div class="wrap">
    <div class="sec-head">
      <span class="label"${e('label')}>${fmt(sec.label)}</span>
      <div><h2 class="sec-title"${e('title')}>${fmt(sec.title)}</h2></div>
    </div>
    <div class="process-grid" data-c="${n}">
      ${sec.items
        .map(
          (it, i) => `<div class="step">
        <div class="no"${e(`items.${i}.no`)}>${fmt(it.no)}</div>
        <h3 class="t"${e(`items.${i}.title`)}>${fmt(it.title)}</h3>
        <p class="d"${e(`items.${i}.body`)}>${fmt(it.body)}</p>
      </div>`
        )
        .join('')}
    </div>
  </div>
</section>`;
}

function renderQuote(sec, doc, editable) {
  const e = (f) => (editable ? ` data-e="${sec.id}.${f}"` : '');
  return `<section class="sec quote" id="${sec.id}" data-sec="${sec.id}">
  <div class="wrap">
    <div class="quote-in">
      <span class="label">${esc(doc.brand.tagline || '')}</span>
      <div>
        <blockquote${e('quote')}>“${fmt(sec.quote)}”</blockquote>
        <div class="who"><span class="line"></span><span class="n"${e('author')}>${fmt(sec.author)}</span><span class="r"${e('role')}>${fmt(sec.role)}</span></div>
      </div>
    </div>
  </div>
</section>`;
}

function renderPricing(sec, doc, editable) {
  const e = (f) => (editable ? ` data-e="${sec.id}.${f}"` : '');
  return `<section class="sec pricing" id="${sec.id}" data-sec="${sec.id}">
  <div class="wrap">
    <div class="sec-head">
      <span class="label"${e('label')}>${fmt(sec.label)}</span>
      <div>
        <h2 class="sec-title"${e('title')}>${fmt(sec.title)}</h2>
        ${sec.body ? `<p class="body"${e('body')}>${fmt(sec.body)}</p>` : ''}
      </div>
    </div>
    <div class="plans">
      ${sec.plans
        .map(
          (p, i) => `<div class="plan${p.featured ? ' plan--featured' : ''}">
        <div class="pname"${e(`plans.${i}.name`)}>${fmt(p.name)}</div>
        <div class="price"${e(`plans.${i}.price`)}>${fmt(p.price)}</div>
        <div class="pnote"${e(`plans.${i}.note`)}>${fmt(p.note || '')}</div>
        <ul>${(p.features || []).map((f) => `<li>${fmt(f)}</li>`).join('')}</ul>
        <a class="btn btn--sm" href="#cta">${fmt(p.cta || '문의')}</a>
      </div>`
        )
        .join('')}
    </div>
  </div>
</section>`;
}

function renderFaq(sec, doc, editable) {
  const e = (f) => (editable ? ` data-e="${sec.id}.${f}"` : '');
  return `<section class="sec faq" id="${sec.id}" data-sec="${sec.id}">
  <div class="wrap">
    <div class="sec-head">
      <span class="label"${e('label')}>${fmt(sec.label)}</span>
      <div><h2 class="sec-title"${e('title')}>${fmt(sec.title)}</h2></div>
    </div>
    <div class="faq-list">
      ${sec.items
        .map(
          (it, i) => `<details class="faq-item">
        <summary><span${e(`items.${i}.q`)}>${fmt(it.q)}</span><span class="plus" aria-hidden="true"></span></summary>
        <div class="a"${e(`items.${i}.a`)}>${fmt(it.a)}</div>
      </details>`
        )
        .join('')}
    </div>
  </div>
</section>`;
}

function renderCta(sec, doc, editable) {
  const e = (f) => (editable ? ` data-e="${sec.id}.${f}"` : '');
  return `<section class="sec cta" id="${sec.id}" data-sec="${sec.id}">
  <div class="wrap">
    <div class="cta-in">
      <span class="label"${e('label')}>${fmt(sec.label)}</span>
      <h2 class="display" style="margin-top:22px"${e('title')}>${fmt(sec.title)}</h2>
      <p class="body"${e('body')}>${fmt(sec.body)}</p>
      ${actionsHTML(sec, e)}
      ${sec.note ? `<p class="note"${e('note')}>${fmt(sec.note)}</p>` : ''}
    </div>
  </div>
</section>`;
}

function renderFooter(doc, editable) {
  const b = doc.brand;
  const links = doc.sections.filter((s) => s.nav).slice(0, 4);
  const year = new Date().getFullYear();
  return `<footer class="footer">
  <div class="wrap">
    <div class="foot-top">
      <div>
        <div class="foot-brand">${esc(b.name)}</div>
        <p class="foot-addr">${[b.address, [b.phone, b.email].filter(Boolean).join(' · '), b.hours].filter(Boolean).map(esc).join('<br>')}</p>
      </div>
      <div class="foot-col">
        <span class="label">메뉴</span>
        <ul>${links.map((s) => `<li><a href="#${attr(s.id)}">${esc(s.navLabel || s.label || s.title?.split('\n')[0] || s.id)}</a></li>`).join('')}</ul>
      </div>
      <div class="foot-col">
        <span class="label">연락</span>
        <ul>
          <li><a href="tel:${attr(b.phone.replace(/[^0-9+]/g, ''))}">${esc(b.phone)}</a></li>
          <li><a href="mailto:${attr(b.email)}">${esc(b.email)}</a></li>
          <li><a href="#top">맨 위로 ↑</a></li>
        </ul>
      </div>
    </div>
    <div class="foot-bottom">
      <span>© ${year} ${esc(b.legal?.name || b.name)}. All rights reserved.</span>
      <span>${esc(b.legal?.ceo ? `대표 ${b.legal.ceo}` : '')}${b.legal?.regno ? ` · 사업자등록번호 ${b.legal.regno}` : ''}</span>
    </div>
  </div>
</footer>`;
}

const RENDERERS = {
  hero: renderHero,
  stats: renderStats,
  statement: renderStatement,
  index: renderIndex,
  gallery: renderGallery,
  process: renderProcess,
  quote: renderQuote,
  pricing: renderPricing,
  faq: renderFaq,
  cta: renderCta
};

export function renderSections(doc, editable = true) {
  return doc.sections
    .map((sec) => {
      const fn = RENDERERS[sec.type];
      return fn ? fn(sec, doc, editable) : '';
    })
    .join('\n');
}

const RUNTIME = `
(function(){
  var t=document.querySelector('.nav-toggle'),m=document.querySelector('.mobile-menu');
  if(t&&m){t.addEventListener('click',function(){var o=m.classList.toggle('open');t.setAttribute('aria-expanded',o?'true':'false')});
    m.querySelectorAll('a').forEach(function(a){a.addEventListener('click',function(){m.classList.remove('open');t.setAttribute('aria-expanded','false')})});}
  var els=document.querySelectorAll('.rv');
  if('IntersectionObserver' in window){
    var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}})},{rootMargin:'0px 0px -8% 0px',threshold:.06});
    els.forEach(function(el){io.observe(el)});
  } else { els.forEach(function(el){el.classList.add('in')}); }
  document.querySelectorAll('a[href^="#"]').forEach(function(a){
    a.addEventListener('click',function(ev){
      var id=a.getAttribute('href').slice(1); if(!id) return;
      var el=document.getElementById(id); if(!el) return;
      ev.preventDefault(); el.scrollIntoView({behavior:'smooth',block:'start'});
    });
  });
  var y=document.getElementById('yr'); if(y) y.textContent=new Date().getFullYear();
})();
`;

export function renderDocument(doc, opts = {}) {
  const { editable = true, inlineCSS = true, cssPath = '', script = true, images = {} } = opts;
  const css = buildCSS(doc);
  let sections = renderSections(doc, editable);
  if (!editable) sections = sections.replace(/ data-sec="[^"]*"/g, '');
  // 섹션 본문은 스크롤에 맞춰 한 번만 올라옵니다(히어로 제외).
  sections = sections.replace(/<div class="wrap">/g, '<div class="wrap rv">');
  // 내보내기에서 이미지 경로를 바꿀 때
  Object.keys(images).forEach((k) => {
    sections = sections.split(`src="${esc(k)}"`).join(`src="${esc(images[k])}"`);
  });
  const head = `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(doc.meta.title)}</title>
<meta name="description" content="${attr(doc.meta.description)}">
<meta property="og:title" content="${attr(doc.meta.title)}">
<meta property="og:description" content="${attr(doc.meta.description)}">
<meta property="og:type" content="website">
<meta name="theme-color" content="${doc.theme.palette === 'ink' || doc.theme.palette === 'night' ? '#0C0D0C' : '#F6F3EE'}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${PRETENDARD_LINK}">
<link rel="stylesheet" href="${FONT_LINK}">
${inlineCSS ? `<style>\n${css}\n</style>` : `<link rel="stylesheet" href="${cssPath || 'assets/site.css'}">`}`;

  return `<!doctype html>
<html lang="ko">
<head>
${head}
</head>
<body id="top">
<a class="skip" href="#main">본문으로 건너뛰기</a>
${renderNav(doc)}
<main id="main">
${sections}
</main>
${renderFooter(doc, editable)}
${script ? `<script>${RUNTIME}</script>` : ''}
</body>
</html>`;
}

export { esc, fmt, attr };
