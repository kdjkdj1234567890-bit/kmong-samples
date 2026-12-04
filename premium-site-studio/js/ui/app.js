/* ATELIER — 앱 로직
   상태는 doc 하나. 모든 편집은 doc을 바꾸고, 미리보기와 패널이 따라옵니다. */

import { PRESETS, clonePreset } from '../data/presets.js?v=1796388914';
import { PALETTES, TYPES } from '../data/palettes.js?v=1796388914';
import { renderDocument } from '../engine/render.js?v=1796388914';
import { lintDocument, rewriteText, isAutoFixable, getByPath, setByPath } from '../engine/copy.js?v=1796388914';
import { importFile } from '../engine/importer.js?v=1796388914';
import { downloadPackage, copyDeck, deliveryGuide, slugify } from '../engine/pkg.js?v=1796388914';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const STORE = 'atelier.doc.v3';

const PHOTOS = [
  ['arch1', '주택 외관'], ['arch2', '유리 건물'], ['arch3', '도면 작업'],
  ['int1', '거실'], ['int2', '계단 있는 집'], ['int3', '서재 있는 거실'],
  ['off1', '유리 복도'], ['off2', '밝은 라운지'], ['off3', '콘크리트 복도'],
  ['med1', '진료실'], ['med2', '의료진'], ['law1', '서명'],
  ['law2', '정의의 여신'], ['portrait2', '정장 인물'], ['portrait3', '인물'],
  ['ceram1', '도자 컵'], ['ceramics1', '그릇'], ['potter', '물레'],
  ['still1', '커피'], ['watch1', '제품']
];

const TYPE_NAMES = {
  hero: '히어로', statement: '스테이트먼트', index: '목록', gallery: '갤러리',
  process: '과정', stats: '숫자', quote: '인용', pricing: '요금제', faq: 'FAQ', cta: 'CTA'
};

const SCHEMA = {
  hero: [
    ['eyebrow', '아이브로', 'text'], ['title', '제목', 'textarea'], ['body', '본문', 'textarea'],
    ['cta1', '버튼 1', 'text'], ['cta2', '버튼 2', 'text'], ['note', '각주', 'text'],
    ['image', '사진', 'image'], ['variant', '레이아웃', 'select', ['auto', 'split', 'full', 'center']]
  ],
  statement: [['label', '라벨', 'text'], ['title', '제목', 'textarea'], ['body', '본문', 'textarea'], ['image', '사진 (선택)', 'image']],
  index: [['label', '라벨', 'text'], ['title', '제목', 'text'], ['body', '본문', 'textarea']],
  gallery: [['label', '라벨', 'text'], ['title', '제목', 'text']],
  process: [['label', '라벨', 'text'], ['title', '제목', 'text']],
  stats: [],
  quote: [['quote', '인용문', 'textarea'], ['author', '이름', 'text'], ['role', '소속', 'text']],
  pricing: [['label', '라벨', 'text'], ['title', '제목', 'text'], ['body', '본문', 'textarea']],
  faq: [['label', '라벨', 'text'], ['title', '제목', 'text']],
  cta: [['label', '라벨', 'text'], ['title', '제목', 'textarea'], ['body', '본문', 'textarea'], ['cta1', '버튼 1', 'text'], ['cta2', '버튼 2', 'text'], ['note', '각주', 'text']]
};

const LIST_SCHEMA = {
  index: [['no', '번호', 'text'], ['title', '이름', 'text'], ['body', '설명', 'textarea'], ['meta', '메타', 'text']],
  gallery: [['image', '사진', 'image'], ['caption', '캡션', 'text'], ['meta', '메타', 'text']],
  process: [['no', '번호', 'text'], ['title', '이름', 'text'], ['body', '설명', 'textarea']],
  stats: [['value', '값', 'text'], ['label', '설명', 'text']],
  faq: [['q', '질문', 'text'], ['a', '답변', 'textarea']]
};

let doc = load() || clonePreset('strata');
let step = 'start';
let dev = 'desktop';
let selectedId = null;
let history = [];
let imgTargetPath = null;
let lastScroll = 0;
let renderTimer = null;
let saveTimer = null;
let standaloneCache = null;

/* ───────────────────────── 상태 ───────────────────────── */
function load() {
  try {
    const raw = localStorage.getItem(STORE);
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (d && d.sections && d.brand) {
      // 예전 저장본에 메뉴 이름이 없으면 프리셋에서 보충합니다.
      const preset = PRESETS.find((p) => p.theme?.skin === d.theme?.skin);
      (preset?.nav || []).forEach((n) => {
        const sec = d.sections.find((s) => '#' + s.id === n.href);
        if (sec && !sec.navLabel && sec.nav) sec.navLabel = n.label;
      });
      return d;
    }
  } catch (e) { /* noop */ }
  return null;
}

function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORE, JSON.stringify(doc));
      $('#saveState').textContent = '저장됨 ' + new Date().toTimeString().slice(0, 5);
    } catch (e) {
      $('#saveState').textContent = '저장 공간 부족';
    }
  }, 350);
}

function snapshot() {
  history.push(JSON.stringify(doc));
  if (history.length > 40) history.shift();
  standaloneCache = null;
}

function undo() {
  if (!history.length) return toast('되돌릴 작업이 없습니다');
  doc = JSON.parse(history.pop());
  selectedId = null;
  buildPanel();
  renderPreview(true);
  save();
  toast('되돌렸습니다');
}

/* ───────────────────────── 미리보기 ───────────────────────── */
function renderPreview(keepScroll = true) {
  const iframe = $('#preview');
  if (keepScroll && iframe.contentWindow) lastScroll = iframe.contentWindow.scrollY || 0;
  const html = renderDocument(doc, { editable: true });
  iframe.onload = () => {
    try {
      const d = iframe.contentDocument;
      const style = d.createElement('style');
      style.textContent = `
        section[data-sec]{cursor:pointer}
        section[data-sec]:hover{outline:2px dashed #FF5A2B;outline-offset:-2px}
        section[data-sec][data-sel]{outline:2px solid #FF5A2B;outline-offset:-2px}
        a[href^="#"]{cursor:pointer}
      `;
      d.head.appendChild(style);
      d.addEventListener('click', (e) => {
        const sec = e.target.closest('[data-sec]');
        if (sec) {
          e.preventDefault();
          window.postMessage({ atelier: 'select', id: sec.dataset.sec }, '*');
        }
      }, true);
      if (lastScroll) iframe.contentWindow.scrollTo(0, lastScroll);
      markSelected();
    } catch (e) { /* noop */ }
  };
  iframe.srcdoc = html;
}

function markSelected() {
  const d = $('#preview').contentDocument;
  if (!d) return;
  $$('[data-sec]', d).forEach((el) => {
    if (el.dataset.sec === selectedId) el.setAttribute('data-sel', '');
    else el.removeAttribute('data-sel');
  });
}

window.addEventListener('message', (e) => {
  if (e.data?.atelier === 'select') {
    selectSection(e.data.id, false, false);
  }
});

function debouncePreview() {
  clearTimeout(renderTimer);
  renderTimer = setTimeout(() => renderPreview(true), 130);
}

/* ───────────────────────── 단계 전환 ───────────────────────── */
function goStep(name) {
  step = name;
  $$('.step').forEach((b) => b.classList.toggle('active', b.dataset.step === name));
  $$('.pane').forEach((p) => p.classList.toggle('active', p.dataset.pane === name));
  if (name === 'lint') runLint();
  if (name === 'edit') buildPanel(false);
  $('#panelBody').scrollTop = 0;
}

/* ───────────────────────── 패널 ───────────────────────── */
function buildPanel(includeBrand = true) {
  $('#projectName').value = doc.brand.name;
  buildPresets();
  buildThemeControls();
  buildBrandFields();
  buildSections();
  updateFoot();
}

function buildPresets() {
  const grid = $('#presetGrid');
  grid.innerHTML = PRESETS.map((p) => {
    const pal = PALETTES.find((x) => x.id === p.theme.palette) || PALETTES[0];
    const dark = pal.mode === 'dark';
    const active = doc.theme.skin === p.theme.skin ? ' active' : '';
    return `<button class="preset${active}" data-preset="${p.id}" type="button">
      <span class="thumb" style="background:${pal.bg}">
        <i style="left:10px;top:12px;width:34%;height:5px;background:${pal.ink};opacity:.9"></i>
        <i style="left:10px;top:23px;width:22%;height:3px;background:${pal.muted};opacity:.8"></i>
        <i style="left:10px;top:38px;width:44%;height:${dark ? 20 : 22}px;background:${pal.ink};opacity:.14"></i>
        <i style="right:8px;top:12px;bottom:12px;width:34%;background:${pal.accent};opacity:${dark ? .9 : .85}"></i>
        <i style="left:10px;bottom:12px;width:20%;height:2px;background:${pal.accent}"></i>
      </span>
      <span class="body">
        <span class="cat">${p.category}</span>
        <span class="nm">${p.name}</span>
        <span class="bl">${p.blurb}</span>
      </span>
      <span class="go">↗</span>
    </button>`;
  }).join('');

  $$('.preset', grid).forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.preset;
      if (doc.theme.skin === id && doc.source !== 'import') return;
      snapshot();
      const fresh = clonePreset(id);
      doc = fresh;
      selectedId = null;
      buildPanel();
      renderPreview(false);
      save();
      goStep('edit');
      toast(`${fresh.name} 프리셋을 열었습니다`);
    });
  });
}

function buildThemeControls() {
  const pg = $('#paletteGrid');
  pg.innerHTML = PALETTES.map((p) => {
    const active = doc.theme.palette === p.id ? ' active' : '';
    const dot = p.mode === 'dark' ? p.accent : p.accent;
    return `<button class="swatch${active}" data-palette="${p.id}" type="button" title="${p.name} · ${p.note}">
      <span class="bg" style="background:${p.bg}"></span>
      <span class="nm">${p.name}</span>
      <span class="chip" style="background:${dot}"></span>
    </button>`;
  }).join('');
  $$('.swatch', pg).forEach((b) => b.addEventListener('click', () => {
    snapshot();
    doc.theme.palette = b.dataset.palette;
    buildThemeControls();
    renderPreview();
    save();
  }));
  $('#paletteName').textContent = (PALETTES.find((p) => p.id === doc.theme.palette) || {}).note || '';

  const tl = $('#typeList');
  tl.innerHTML = TYPES.map((t) => `<button class="typeopt${doc.theme.type === t.id ? ' active' : ''}" data-type="${t.id}" type="button">
    <span class="nm" style="font-family:${t.display}">${t.name}</span>
    <span class="nt">${t.note}</span>
  </button>`).join('');
  $$('.typeopt', tl).forEach((b) => b.addEventListener('click', () => {
    snapshot();
    doc.theme.type = b.dataset.type;
    buildThemeControls();
    renderPreview();
    save();
  }));

  $$('#densitySeg button').forEach((b) => {
    b.classList.toggle('active', doc.theme.density === b.dataset.density);
    b.onclick = () => {
      snapshot();
      doc.theme.density = b.dataset.density;
      buildThemeControls();
      renderPreview();
      save();
    };
  });
}

function buildBrandFields() {
  $$('[data-bind]').forEach((el) => {
    const path = el.dataset.bind;
    const v = getByPath(doc, path);
    if (document.activeElement !== el) el.value = v ?? '';
    el.oninput = () => {
      setByPath(doc, path, el.value);
      standaloneCache = null;
      if (path.startsWith('brand.name')) $('#projectName').value = el.value;
      if (path === 'meta.title') doc.meta.title = el.value;
      updateFoot();
      debouncePreview();
      save();
    };
  });
}

function sectionSummary(sec) {
  if (sec.type === 'hero') return sec.title?.split('\n')[0] || '히어로';
  if (sec.type === 'quote') return sec.quote?.slice(0, 24) || '인용';
  if (sec.type === 'stats') return (sec.items || []).map((i) => i.value).join(' · ');
  if (sec.type === 'cta') return sec.title?.split('\n')[0] || 'CTA';
  return sec.title?.replace(/\n/g, ' ') || sec.items?.[0]?.title || TYPE_NAMES[sec.type];
}

function buildSections() {
  $('#sectionCount').textContent = `${doc.sections.length}개`;
  const list = $('#sectionList');
  list.innerHTML = doc.sections.map((sec, i) => `
    <div class="sec-item${selectedId === sec.id ? ' open' : ''}" data-sid="${sec.id}">
      <div class="sec-row" data-open="${sec.id}">
        <span class="idx">${String(i + 1).padStart(2, '0')}</span>
        <span class="nm">${escapeHtml(sectionSummary(sec))}</span>
        <span class="ty">${TYPE_NAMES[sec.type] || sec.type}</span>
        <span class="ctrl">
          <button class="icn" data-move="up" data-i="${i}" title="위로" type="button">↑</button>
          <button class="icn" data-move="down" data-i="${i}" title="아래로" type="button">↓</button>
          <button class="icn" data-del="${sec.id}" title="삭제" type="button">×</button>
        </span>
      </div>
      <div class="sec-fields">${fieldsHTML(sec, i)}</div>
    </div>`).join('');

  $$('.sec-row', list).forEach((row) => row.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    selectSection(row.dataset.open, false);
  }));
  $$('[data-move]', list).forEach((b) => b.addEventListener('click', () => {
    const i = +b.dataset.i;
    const j = b.dataset.move === 'up' ? i - 1 : i + 1;
    if (j < 0 || j >= doc.sections.length) return;
    snapshot();
    [doc.sections[i], doc.sections[j]] = [doc.sections[j], doc.sections[i]];
    buildSections();
    renderPreview();
    save();
  }));
  $$('[data-del]', list).forEach((b) => b.addEventListener('click', () => {
    if (doc.sections.length <= 2) return toast('섹션은 두 개 이상 남겨야 합니다');
    if (!confirm('이 섹션을 삭제할까요?')) return;
    snapshot();
    doc.sections = doc.sections.filter((s) => s.id !== b.dataset.del);
    selectedId = null;
    buildSections();
    renderPreview();
    save();
  }));

  bindFields(list);
  bindItemControls(list);
}

function escapeHtml(s = '') {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function fieldHTML(sec, secIdx, key, label, kind, value) {
  const path = `sections.${secIdx}.${key}`;
  if (kind === 'image') {
    return `<div class="imgfield">
      <img class="th" src="${escapeHtml(value || 'assets/img/arch1.jpg')}" alt="">
      <div class="acts">
        <button class="linkbtn" type="button" data-img="${path}">사진 바꾸기</button>
        ${value ? `<button class="linkbtn" type="button" data-imgclear="${path}">비우기</button>` : ''}
      </div>
    </div>`;
  }
  if (kind === 'select') {
    return `<div class="field"><label>${label}</label><select data-bind="${path}">
      ${value.options.map((o) => `<option value="${o}"${value.current === o ? ' selected' : ''}>${o === 'auto' ? '자동 (스킨 기본)' : o === 'split' ? '좌우 분할' : o === 'full' ? '전면 사진' : '가운데 정렬'}</option>`).join('')}
    </select></div>`;
  }
  if (kind === 'textarea') {
    return `<div class="field"><label>${label}</label><textarea rows="2" data-bind="${path}">${escapeHtml(value || '')}</textarea></div>`;
  }
  return `<div class="field"><label>${label}</label><input type="text" data-bind="${path}" value="${escapeHtml(value || '')}"></div>`;
}

function fieldsHTML(sec, i) {
  const schema = SCHEMA[sec.type] || [];
  let html = schema.map(([k, label, kind, opts]) => {
    if (kind === 'select') return fieldHTML(sec, i, k, label, 'select', { options: opts, current: sec[k] || 'auto' });
    return fieldHTML(sec, i, k, label, kind, sec[k]);
  }).join('');

  const listSchema = LIST_SCHEMA[sec.type];
  if (listSchema) {
    const items = sec.items || [];
    html += `<div class="items">${items.map((it, j) => `
      <div class="item">
        <div class="item-head"><span>${TYPE_NAMES[sec.type]} ${j + 1}</span>
          <button class="icn" type="button" data-itemdel="${i}:${j}" title="삭제">×</button>
        </div>
        ${listSchema.map(([k, label, kind]) => fieldHTML(sec, i, `items.${j}.${k}`, label, kind, it[k])).join('')}
      </div>`).join('')}</div>
      <button class="mini" type="button" data-itemadd="${i}" style="margin-top:8px">+ ${TYPE_NAMES[sec.type]} 항목 추가</button>`;
  }

  if (sec.type === 'pricing') {
    html += `<div class="items">${(sec.plans || []).map((p, j) => `
      <div class="item">
        <div class="item-head"><span>요금제 ${j + 1}</span>
          <button class="icn" type="button" data-plandel="${i}:${j}">×</button></div>
        ${[['name', '이름', 'text'], ['price', '가격', 'text'], ['note', '설명', 'text']].map(([k, l, kind]) => fieldHTML(sec, i, `plans.${j}.${k}`, l, kind, p[k])).join('')}
        <div class="field"><label>특징 (줄바꿈으로 구분)</label><textarea rows="3" data-bind="sections.${i}.plans.${j}.features">${escapeHtml((p.features || []).join('\n'))}</textarea></div>
      </div>`).join('')}</div>`;
  }

  html += `<div class="check" style="margin-top:10px">
    <input type="checkbox" id="nav-${sec.id}" data-navtoggle="${i}" ${sec.nav ? 'checked' : ''}>
    <label for="nav-${sec.id}">상단 메뉴에 표시</label>
  </div>`;
  if (sec.nav) {
    html += `<div class="field" style="margin-top:8px"><label>메뉴 이름</label><input type="text" data-bind="sections.${i}.navLabel" value="${escapeHtml(sec.navLabel || '')}" placeholder="비우면 라벨 사용"></div>`;
  }
  return html;
}

function bindFields(root) {
  $$('[data-bind]', root).forEach((el) => {
    const path = el.dataset.bind;
    el.oninput = () => {
      let v = el.value;
      if (path.endsWith('.features')) v = v.split('\n').map((x) => x.trim()).filter(Boolean);
      setByPath(doc, path, v);
      standaloneCache = null;
      if (path.endsWith('.title') || path.endsWith('.q') || path.endsWith('.quote')) {
        const item = el.closest('.sec-item');
        if (item) {
          const sec = doc.sections.find((s) => s.id === item.dataset.sid);
          const nm = item.querySelector('.sec-row .nm');
          if (nm && sec) nm.textContent = sectionSummary(sec);
        }
      }
      updateFoot();
      debouncePreview();
      save();
    };
  });
  $$('[data-img]', root).forEach((b) => b.addEventListener('click', () => openImageModal(b.dataset.img)));
  $$('[data-imgclear]', root).forEach((b) => b.addEventListener('click', () => {
    snapshot();
    setByPath(doc, b.dataset.imgclear, '');
    buildSections();
    renderPreview();
    save();
  }));
  $$('[data-navtoggle]', root).forEach((cb) => cb.addEventListener('change', () => {
    snapshot();
    doc.sections[+cb.dataset.navtoggle].nav = cb.checked;
    buildSections();
    renderPreview();
    save();
  }));
}

function bindItemControls(root) {
  $$('[data-itemadd]', root).forEach((b) => b.addEventListener('click', () => {
    const i = +b.dataset.itemadd;
    const sec = doc.sections[i];
    const tpl = {
      index: { no: String((sec.items?.length || 0) + 1).padStart(2, '0'), title: '새 항목', body: '설명을 적으십시오.', meta: '' },
      gallery: { image: 'assets/img/arch2.jpg', caption: '새 사진', meta: '' },
      process: { no: String((sec.items?.length || 0) + 1).padStart(2, '0'), title: '단계', body: '설명을 적으십시오.' },
      stats: { value: '00', label: '설명' },
      faq: { q: '질문을 적으십시오', a: '답변을 적으십시오.' }
    }[sec.type];
    snapshot();
    sec.items = [...(sec.items || []), { ...tpl }];
    buildSections();
    renderPreview();
    save();
  }));
  $$('[data-itemdel]', root).forEach((b) => b.addEventListener('click', () => {
    const [i, j] = b.dataset.itemdel.split(':').map(Number);
    snapshot();
    doc.sections[i].items.splice(j, 1);
    buildSections();
    renderPreview();
    save();
  }));
  $$('[data-plandel]', root).forEach((b) => b.addEventListener('click', () => {
    const [i, j] = b.dataset.plandel.split(':').map(Number);
    snapshot();
    doc.sections[i].plans.splice(j, 1);
    buildSections();
    renderPreview();
    save();
  }));
}

function selectSection(id, scrollPanel = true, scrollPreview = true) {
  selectedId = id;
  if (step !== 'edit') goStep('edit');
  $$('.sec-item').forEach((el) => el.classList.toggle('open', el.dataset.sid === id));
  const el = $(`.sec-item[data-sid="${id}"]`);
  if (el && scrollPanel) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  if (scrollPreview) {
    const target = $('#preview').contentDocument?.getElementById(id);
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  markSelected();
}

function updateFoot() {
  $('#footMeta').textContent = `${doc.brand.name} · ${doc.sections.length}섹션`;
  $('#canvasSize').textContent = dev === 'desktop' ? '1240 × auto' : dev === 'tablet' ? '834 × auto' : '390 × 780';
}

/* ───────────────────────── 섹션 추가 ───────────────────────── */
function addSection(type) {
  const n = doc.sections.filter((s) => s.type === type).length + 1;
  const id = `${type}${n > 1 ? n : ''}`;
  const base = {
    statement: { label: 'ABOUT', title: '새 문장', body: '내용을 적으십시오.' },
    index: { label: 'SERVICE', title: '하는 일', items: [1, 2, 3].map((k) => ({ no: '0' + k, title: '항목 ' + k, body: '설명을 적으십시오.', meta: '' })) },
    gallery: { label: 'WORK', title: '작업', items: [{ image: 'assets/img/arch2.jpg', caption: '사진 1', meta: '' }, { image: 'assets/img/int1.jpg', caption: '사진 2', meta: '' }] },
    process: { label: 'PROCESS', title: '진행 방식', items: [1, 2, 3].map((k) => ({ no: '0' + k, title: '단계 ' + k, body: '설명을 적으십시오.' })) },
    stats: { items: [1, 2, 3].map((k) => ({ value: '0' + k, label: '설명 ' + k })) },
    quote: { quote: '인용문을 적으십시오.', author: '이름', role: '소속' },
    pricing: { label: 'PRICING', title: '요금제', plans: [{ name: 'Basic', price: '₩0', note: '', features: ['기능 하나'] }, { name: 'Pro', price: '₩99,000', note: '', features: ['기능 하나', '기능 둘'], featured: true }] },
    faq: { label: 'FAQ', title: '자주 묻는 것', items: [{ q: '질문', a: '답변' }] },
    cta: { label: 'CONTACT', title: '문의하십시오', body: '짧게 적으십시오.', cta1: '문의하기', cta2: '', note: '' }
  }[type];
  snapshot();
  const section = { id, type, nav: false, ...base };
  const ctaIdx = doc.sections.findIndex((s) => s.type === 'cta');
  if (ctaIdx >= 0 && type !== 'cta') doc.sections.splice(ctaIdx, 0, section);
  else doc.sections.push(section);
  selectedId = id;
  buildSections();
  renderPreview();
  save();
  setTimeout(() => $(`.sec-item[data-sid="${id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60);
}

/* ───────────────────────── 카피 진단 ───────────────────────── */
function runLint() {
  const r = lintDocument(doc);
  $('#scoreValue').textContent = r.score;
  $('#scoreGrade').textContent = r.grade;
  $('#scoreSub').textContent = `${r.entries.length}개 문장에 ${r.hits.length}건 · 글자 ${r.totalChars.toLocaleString()}자`;
  $('#scoreCard').dataset.tone = r.tone;
  const list = $('#lintList');
  $('#lintEmpty').hidden = r.entries.length > 0;
  list.innerHTML = r.entries.map((e) => {
    const tags = [...new Set(e.hits.map((h) => h.rule))].slice(0, 4).map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('');
    const can = isAutoFixable(e.source);
    return `<div class="lint-row">
      <div class="top"><span class="lb">${escapeHtml(e.label || '문장')}</span><span class="pen">-${e.penalty}</span></div>
      <div class="src">${escapeHtml(e.source)}</div>
      <div class="tags">${tags}</div>
      <div class="fix"><button class="mini" type="button" data-lintfix="${e.path}" data-canfix="${can ? 1 : 0}">${can ? '이 문장 고치기 →' : '편집에서 직접 고치기 →'}</button></div>
    </div>`;
  }).join('');

  $$('[data-lintfix]', list).forEach((b) => b.addEventListener('click', () => {
    const path = b.dataset.lintfix;
    const cur = getByPath(doc, path);
    if (b.dataset.canfix !== '1') {
      const secIdx = Number((path.match(/^sections\.(\d+)\./) || [])[1]);
      const sec = doc.sections[secIdx];
      if (sec) selectSection(sec.id);
      return toast('자동으로 바꾸면 비문이 됩니다. 직접 고쳐 주십시오.');
    }
    const out = rewriteText(cur);
    if (out.text === cur) return toast('바꿀 표현이 없습니다.');
    snapshot();
    setByPath(doc, path, out.text);
    buildPanel();
    renderPreview();
    runLint();
    save();
    toast('문장을 다듬었습니다');
  }));
}

function fixAll() {
  const r = lintDocument(doc);
  if (!r.entries.length) return toast('고칠 문장이 없습니다');
  snapshot();
  let fixed = 0;
  let left = 0;
  r.entries.forEach((e) => {
    const cur = getByPath(doc, e.path);
    if (typeof cur !== 'string') return;
    if (!isAutoFixable(cur)) { left++; return; }
    setByPath(doc, e.path, rewriteText(cur).text);
    fixed++;
  });
  buildPanel();
  renderPreview();
  runLint();
  save();
  toast(left ? `${fixed}개 문장을 다듬었습니다 · ${left}개는 직접 고쳐야 합니다` : `${fixed}개 문장을 다듬었습니다`);
}

function altHeadline() {
  const hero = doc.sections.find((s) => s.type === 'hero');
  const pool = PRESETS.find((p) => p.id === doc.theme.skin)?.heroAlt;
  if (!hero || !pool) return toast('제안할 제목이 없습니다');
  const cur = hero.title;
  const idx = pool.indexOf(cur);
  snapshot();
  hero.title = pool[(idx + 1) % pool.length];
  buildSections();
  renderPreview();
  save();
  toast('제목을 바꿨습니다');
}

/* ───────────────────────── 내보내기 ───────────────────────── */
async function exportZip() {
  const btn = $('#btnZip');
  btn.disabled = true;
  btn.textContent = '묶는 중…';
  try {
    const res = await downloadPackage(doc, {
      inlineCSS: $('#optInline').checked,
      optimize: $('#optOptimize').checked
    });
    const box = $('#exportResult');
    box.hidden = false;
    box.innerHTML = `<strong>${escapeHtml(res.name)}</strong><span>${(res.size / 1024 / 1024).toFixed(2)}MB · 파일 ${res.count}개</span>`;
    toast('ZIP을 내려받았습니다');
  } catch (e) {
    toast('내보내기 실패: ' + e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'ZIP 내려받기';
  }
}

async function buildStandalone() {
  if (standaloneCache) return standaloneCache;
  const { buildPackage } = await import('../engine/pkg.js?v=1796388914');
  const { files } = await buildPackage(doc, { inlineCSS: true, optimize: true });
  const b64 = (bytes) => {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  };
  let html = new TextDecoder().decode(files.find((f) => f.name === 'index.html').data);
  files.filter((f) => f.name.startsWith('assets/')).forEach((f) => {
    const mime = f.name.endsWith('.png') ? 'image/png' : f.name.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
    html = html.split(`src="${f.name}"`).join(`src="data:${mime};base64,${b64(f.data)}"`);
  });
  standaloneCache = html;
  return html;
}

async function openStandalone() {
  try {
    const html = await buildStandalone();
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 20000);
  } catch (e) {
    toast('열지 못했습니다: ' + e.message);
  }
}

async function copyHtml() {
  try {
    const html = await buildStandalone();
    await navigator.clipboard.writeText(html);
    toast('index.html 전체를 복사했습니다');
  } catch (e) {
    toast('복사 실패: ' + e.message);
  }
}

/* ───────────────────────── 모달 ───────────────────────── */
function openModal(id) {
  $(`#${id}`).hidden = false;
  document.body.style.overflow = 'hidden';
}
function closeModal(id) {
  $(`#${id}`).hidden = true;
  document.body.style.overflow = '';
}
$$('[data-close]').forEach((b) => b.addEventListener('click', () => closeModal(b.dataset.close)));
$$('.modal').forEach((m) => m.addEventListener('click', (e) => { if (e.target === m) closeModal(m.id); }));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') $$('.modal').forEach((m) => { if (!m.hidden) closeModal(m.id); });
});

function openImageModal(path) {
  imgTargetPath = path;
  const grid = $('#imgGrid');
  grid.innerHTML = PHOTOS.map(([f, label]) => `<button type="button" data-photo="assets/img/${f}.jpg" title="${label}"><img src="assets/img/${f}.jpg" alt="${label}" loading="lazy"></button>`).join('');
  $$('[data-photo]', grid).forEach((b) => b.addEventListener('click', () => {
    snapshot();
    setByPath(doc, imgTargetPath, b.dataset.photo);
    closeModal('imageModal');
    buildSections();
    renderPreview();
    save();
  }));
  $('#imgUrl').value = '';
  openModal('imageModal');
}

$('#btnImgUpload').addEventListener('click', () => $('#imgFile').click());
$('#imgFile').addEventListener('change', (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  if (f.size > 6 * 1024 * 1024) return toast('6MB 이하 사진을 쓰십시오');
  const reader = new FileReader();
  reader.onload = () => {
    snapshot();
    setByPath(doc, imgTargetPath, reader.result);
    closeModal('imageModal');
    buildSections();
    renderPreview();
    save();
    toast('사진을 넣었습니다');
  };
  reader.readAsDataURL(f);
  e.target.value = '';
});
$('#btnImgApplyUrl').addEventListener('click', () => {
  const url = $('#imgUrl').value.trim();
  if (!url) return toast('주소를 입력하십시오');
  snapshot();
  setByPath(doc, imgTargetPath, url);
  closeModal('imageModal');
  buildSections();
  renderPreview();
  save();
});

/* ───────────────────────── 파일 가져오기 ───────────────────────── */
async function handleFile(file) {
  if (!file) return;
  if (file.size > 30 * 1024 * 1024) return toast('30MB 이하 파일만 됩니다');
  toast('원본을 읽는 중…');
  try {
    const imported = await importFile(file);
    snapshot();
    doc = imported;
    selectedId = null;
    buildPanel();
    renderPreview(false);
    save();
    goStep('edit');
    const r = lintDocument(doc);
    toast(`불러왔습니다 · 섹션 ${doc.sections.length}개 · 카피 ${r.score}점`);
  } catch (e) {
    toast('불러오기 실패: ' + e.message);
  }
}

$('#btnPickFile').addEventListener('click', () => $('#fileInput').click());
$('#fileInput').addEventListener('change', (e) => {
  handleFile(e.target.files?.[0]);
  e.target.value = '';
});
const drop = $('#dropZone');
['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => {
  e.preventDefault();
  drop.classList.add('over');
}));
['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => {
  e.preventDefault();
  drop.classList.remove('over');
}));
drop.addEventListener('drop', (e) => handleFile(e.dataTransfer.files?.[0]));

/* ───────────────────────── 기타 이벤트 ───────────────────────── */
$$('.step').forEach((b) => b.addEventListener('click', () => goStep(b.dataset.step)));
$('#btnExportTop').addEventListener('click', () => { goStep('export'); });
$('#btnAddSection').addEventListener('click', () => addSection($('#addSectionType').value));
$('#btnFixAll').addEventListener('click', fixAll);
$('#btnAltHeadline').addEventListener('click', altHeadline);
$('#btnZip').addEventListener('click', exportZip);
$('#btnOpenTab').addEventListener('click', openStandalone);
$('#btnOpenPreviewPage').addEventListener('click', openStandalone);
$('#btnCopyHtml').addEventListener('click', copyHtml);
$('#btnCopyDeck').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(copyDeck(doc));
    toast('카피 원고를 복사했습니다');
  } catch (e) { toast('복사 실패'); }
});
$('#btnShowGuide').addEventListener('click', () => {
  $('#codeKicker').textContent = 'DELIVERY';
  $('#codeTitle').textContent = 'DELIVERY.md';
  $('#codeBody').textContent = deliveryGuide(doc, {});
  $('#codeMeta').textContent = 'ZIP 안에 같은 문서가 들어갑니다';
  $('#btnDownloadFromModal').textContent = '복사';
  $('#btnDownloadFromModal').onclick = async () => {
    await navigator.clipboard.writeText(deliveryGuide(doc, {}));
    toast('복사했습니다');
  };
  openModal('codeModal');
});

$('#btnCopyFromModal').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('#codeBody').textContent);
    toast('복사했습니다');
  } catch (e) { toast('복사 실패'); }
});

$('#projectName').addEventListener('input', (e) => {
  doc.brand.name = e.target.value;
  const b = $('[data-bind="brand.name"]');
  if (b) b.value = e.target.value;
  updateFoot();
  debouncePreview();
  save();
});

$$('.dev').forEach((b) => b.addEventListener('click', () => {
  dev = b.dataset.dev;
  $$('.dev').forEach((x) => {
    x.classList.toggle('active', x === b);
    x.setAttribute('aria-pressed', x === b ? 'true' : 'false');
  });
  $('#frame').dataset.dev = dev;
  updateFoot();
}));

document.addEventListener('keydown', (e) => {
  const meta = e.metaKey || e.ctrlKey;
  if (meta && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
  if (meta && e.key.toLowerCase() === 's') { e.preventDefault(); exportZip(); }
});

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ───────────────────────── 시작 ───────────────────────── */
$('#frame').dataset.dev = dev;
$('#projectName').value = doc.brand.name;
buildPanel();
renderPreview(false);
goStep('start');
$('#saveState').textContent = '자동 저장';

/* 첫 방문이면 시작 화면에서 프리셋 고르는 법을 한 번 알려 줍니다 */
if (!localStorage.getItem(STORE + '.seen')) {
  setTimeout(() => toast('프리셋을 고르거나, 기존 홈페이지를 불러오십시오'), 600);
  localStorage.setItem(STORE + '.seen', '1');
}
