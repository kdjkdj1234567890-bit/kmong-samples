// CUTROOM — 화면·상태·이벤트. 모든 편집은 브라우저 안에서 끝난다.

import { PRESETS, presetById } from '../data/presets.js?v=1796395769';
import {
  ASPECTS, THEMES, LOOKS, SUBTITLES, TRANSITIONS, MOTIONS, BGM, SFX, FORMATS,
} from '../data/style.js?v=1796395769';
import * as M from '../engine/model.js?v=1796395769';
import { analyze, fixAll } from '../engine/lint.js?v=1796395769';
import { MediaRegistry } from '../engine/media.js?v=1796395769';
import { Mixer } from '../engine/audio.js?v=1796395769';
import { Player } from '../engine/player.js?v=1796395769';
import { recordProject, supportedFormats } from '../engine/record.js?v=1796395769';
import { buildScript, buildSrt, buildGuide } from '../engine/exporters.js?v=1796395769';
import { buildStoryboard, storyboardBlob } from '../engine/storyboard.js?v=1796395769';
import { buildShopProject, shopAdvice, HOOK_STYLES } from '../engine/shop.js?v=1796395769';
import { buildCoupangShorts, buildCoupangKit, linkStatus, COUPANG_TOP5, AFFILIATE_ID } from '../engine/coupang.js?v=1796395769';
import { makeZip } from '../engine/zip.js?v=1796395769';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (t) => M.formatTime(t);
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

const state = {
  proj: null,
  media: new MediaRegistry(),
  mixer: new Mixer(),
  player: null,
  sel: 0,
  step: 'start',
  lint: null,
  filter: '전체',
  exportFormat: null,
  exportScale: 1,
  lastExport: null,
  recording: null,
  busy: false,
  uploadFresh: false,
  shop: { product: '', pain: '', solution: '', price: '', benefit: '', link: '', comment: '', cta: '', handle: '', hook: '', hookStyle: 'situation', targetSec: 21, photoFile: null, topId: '' },
};

// ── 부트 ──────────────────────────────────────────────────
function boot() {
  state.player = new Player({
    getProject: () => state.proj,
    media: state.media,
    mixer: state.mixer,
    canvas: $('#stage'),
    onTick: (t) => updateTransport(t),
    onEnd: () => setPlayingUI(false),
  });

  state.exportFormat = supportedFormats().find((m) => m.startsWith('video/mp4')) || supportedFormats()[0] || null;

  buildPresetGrid();
  buildTop5();
  bindEvents();
  setStep('start');
  restoreFromHash();
  window.__cutroom = { state, M, analyze, fixAll, recordProject }; // 검증용
}

// ── 프리셋 ────────────────────────────────────────────────
function presetThumb(p) {
  const first = p.clips.find((c) => c.src);
  return first ? esc(first.src) : '';
}

function buildPresetGrid() {
  const cats = ['전체', ...new Set(PRESETS.map((p) => p.cat))];
  const grid = $('#presetGrid');
  grid.innerHTML = `
    <div class="cat-row" role="group" aria-label="업종">
      ${cats.map((c) => `<button class="cat" type="button" data-act="filter" data-cat="${esc(c)}" aria-pressed="${c === state.filter}">${esc(c)}</button>`).join('')}
    </div>
    ${PRESETS.filter((p) => state.filter === '전체' || p.cat === state.filter).map((p) => {
      const dur = p.clips.reduce((s, c) => s + (c.type === 'video' ? 3 : c.dur || 2.6), 0);
      return `
      <button class="preset" type="button" data-act="preset" data-id="${p.id}">
        <span class="thumb">${presetThumb(p) ? `<img src="${presetThumb(p)}" alt="" loading="lazy">` : '<span class="thumb-card"></span>'}</span>
        <span class="body">
          <span class="cat-line">${esc(p.catEn)}</span>
          <span class="nm">${esc(p.name)}</span>
          <span class="bl">${esc(p.desc)}</span>
          <span class="meta">${esc(ASPECTS[p.aspect].label)} · ${fmt(dur)} · ${p.clips.length}컷${p.letterbox ? ' · 2.39:1' : ''}</span>
        </span>
      </button>`;
    }).join('')}
  `;
}

async function pickPreset(id) {
  const p = presetById(id);
  if (!p) return;
  stopPlayback();
  const proj = M.createProject(p);
  proj.handle = proj.handle || '';
  await setProject(proj);
  setStep('edit');
  toast(`${p.name} 시안을 열었습니다`);
}

async function setProject(proj) {
  state.proj = proj;
  state.sel = 0;
  state.lastExport = null;
  state.lint = analyze(proj);
  $('#projectName').value = proj.name;
  $('#projectName').disabled = false;
  $('#btnTopExport').disabled = false;
  $('#btnTopPlay').disabled = false;
  $('#btnPlay').disabled = false;
  $('#btnSplit').disabled = false;
  $('#btnFramePng').disabled = false;
  $('#screenEmpty').hidden = true;
  await loadAssets(proj);
  state.player.time = 0;
  renderAll();
}

async function loadAssets(proj) {
  const jobs = proj.clips
    .filter((c) => c.src && c.src.startsWith('assets/'))
    .map((c) => state.media.addImage(c.src, c.name).catch(() => null));
  await Promise.all(jobs);
}

// ── 단계 ──────────────────────────────────────────────────
function setStep(step) {
  state.step = step;
  $$('.step').forEach((b) => b.classList.toggle('active', b.dataset.step === step));
  $$('.pane').forEach((p) => p.classList.toggle('active', p.dataset.pane === step));
  renderStep(step);
  $('#panelBody').scrollTop = 0;
}

function renderStep(step) {
  if (step === 'edit') renderEdit();
  if (step === 'lint') renderLint();
  if (step === 'export') renderExport();
}

function renderAll() {
  renderStep(state.step);
  renderTimeline();
  renderStageMeta();
  state.player.render();
  updateTransport(state.player.time);
  updateFoot();
}

// ── 02 편집 ───────────────────────────────────────────────
function chips(list, active, act, group, extra = '') {
  return list.map(([v, label]) => `
    <button class="chip ${active === v ? 'on' : ''}" type="button" data-act="${act}" data-v="${esc(v)}" aria-pressed="${active === v}">${esc(label)}</button>
  `).join('') + extra;
}

function renderEdit() {
  const proj = state.proj;
  const body = $('#editBody');
  const scroller = $('#panelBody');
  const keepScroll = scroller ? scroller.scrollTop : 0;
  if (!proj) {
    body.innerHTML = `<div class="empty">먼저 프리셋을 고르거나 영상 파일을 올리십시오.</div>`;
    return;
  }
  const total = M.totalDuration(proj);

  body.innerHTML = `
    <div class="block">
      <div class="block-head"><span class="block-title">화면</span><span class="hint">${ASPECTS[proj.aspect].label}</span></div>
      <div class="seg seg-3">
        ${Object.entries(ASPECTS).map(([k, a]) => `<button type="button" data-act="aspect" data-v="${k}" class="${proj.aspect === k ? 'on' : ''}">${a.label.replace(' 9:16', '').replace(' 16:9', '').replace(' 1:1', '')}<i>${k}</i></button>`).join('')}
      </div>
      <label class="switch">
        <input type="checkbox" data-proj="letterbox" ${proj.letterbox ? 'checked' : ''}>
        <span class="switch-box" aria-hidden="true"></span>
        <span class="switch-txt">시네마틱 레터박스<i>2.39:1 · 가로 화면 권장</i></span>
      </label>
    </div>

    <div class="block">
      <div class="block-head"><span class="block-title">테마 · 활자</span><span class="hint">${THEMES[proj.theme].name}</span></div>
      <div class="theme-grid">
        ${Object.entries(THEMES).map(([k, t]) => `
          <button class="theme ${proj.theme === k ? 'on' : ''}" type="button" data-act="theme" data-v="${k}">
            <span class="th-prev" style="background:${t.bg};color:${t.ink}"><b style="font-family:${t.titleFont.replace(/"/g, '')}">가</b><i style="color:${t.accent}">Aa</i></span>
            <span class="th-nm">${t.name}</span>
            <span class="th-nt">${t.note}</span>
          </button>`).join('')}
      </div>
    </div>

    <div class="block">
      <div class="block-head"><span class="block-title">톤 · 색감</span><span class="hint">전체 컷 공통</span></div>
      <div class="look-grid">
        ${['none', 'film', 'editorial', 'clean', 'dark'].map((k) => lookChip(proj, k)).join('')}
      </div>
      <div class="look-sub">항공</div>
      <div class="look-grid">
        ${['aerial', 'daylight', 'sunset'].map((k) => lookChip(proj, k)).join('')}
      </div>
      <div class="grade">
        ${gradeRow('brightness', '노출', proj.grade.brightness, 0.8, 1.2, 0.01, proj.grade.brightness.toFixed(2))}
        ${gradeRow('contrast', '대비', proj.grade.contrast, 0.8, 1.35, 0.01, proj.grade.contrast.toFixed(2))}
        ${gradeRow('saturation', '채도', proj.grade.saturation, 0.5, 1.4, 0.01, proj.grade.saturation.toFixed(2))}
        ${gradeRow('sharpness', '선명도', proj.grade.sharpness || 0, 0, 1, 0.05, Math.round((proj.grade.sharpness || 0) * 100) + '%')}
      </div>
    </div>

    <div class="block">
      <div class="block-head"><span class="block-title">자막 스타일</span><span class="hint">${SUBTITLES[proj.subtitle].name}</span></div>
      <div class="seg seg-4">
        ${Object.entries(SUBTITLES).map(([k, s]) => `<button type="button" data-act="subtitle" data-v="${k}" class="${proj.subtitle === k ? 'on' : ''}">${s.name}</button>`).join('')}
      </div>
      <p class="fine">흰 글자 + 얇은 그림자. 형광·외곽선·그라데이션은 쓰지 않습니다(사람이 자막 단 톤).</p>
    </div>

    <div class="block">
      <div class="block-head"><span class="block-title">컷</span><span class="hint">${proj.clips.length}개 · ${fmt(total)}</span></div>
      <div class="clip-list" id="clipList"></div>
      <div class="add-row">
        <button class="btn btn--sm btn--ghost" type="button" data-act="add-video">+ 영상</button>
        <button class="btn btn--sm btn--ghost" type="button" data-act="add-image">+ 사진</button>
        <button class="btn btn--sm btn--ghost" type="button" data-act="add-card">+ 텍스트</button>
      </div>
    </div>

    <div id="inspector"></div>

    <div class="block">
      <div class="block-head"><span class="block-title">오디오</span><span class="hint">컷 경계 페이드 자동</span></div>
      <div class="chips">
        ${Object.entries(BGM).map(([k, b]) => `<button class="chip ${proj.bgm === k ? 'on' : ''}" type="button" data-act="bgm" data-v="${k}"><b>${b.name}</b><i>${b.note}</i></button>`).join('')}
      </div>
      <div class="range-row">
        <label>BGM 볼륨</label>
        <input type="range" min="0" max="1" step="0.01" value="${proj.bgmVolume}" data-range="bgmVolume">
        <output data-out="bgmVolume">${Math.round(proj.bgmVolume * 100)}%</output>
      </div>
      <div class="upload upload--sm">
        <input type="file" id="fileAudio" accept="audio/*" hidden>
        <div class="upload-copy">
          <strong>내 음원 올리기</strong>
          <span>${proj.userAudioName ? esc(proj.userAudioName) : 'MP3 · WAV · 직접 작곡한 곡'}</span>
        </div>
        <button class="btn btn--sm btn--ghost" type="button" data-act="pick-audio">파일 선택</button>
        ${proj.userAudioName ? '<button class="mini" type="button" data-act="clear-audio">해제</button>' : ''}
      </div>
      <div class="block-sub">효과음</div>
      <div class="chips chips--tight">
        ${Object.entries(SFX).map(([k, s]) => `<button class="chip chip--sm ${proj.sfx === k ? 'on' : ''}" type="button" data-act="sfx" data-v="${k}">${s.name}</button>`).join('')}
      </div>
    </div>

    <div class="block">
      <div class="block-head"><span class="block-title">시안 · 공유</span></div>
      <div class="share-row">
        <button class="btn btn--sm" type="button" data-act="copy-link">공유 링크 복사</button>
        <button class="btn btn--sm btn--ghost" type="button" data-act="storyboard">시안 보드 PNG</button>
      </div>
      <p class="fine">프리셋 시안은 링크 하나로 고객에게 보낼 수 있습니다(사진 내장). 직접 올린 영상은 링크에 담기지 않습니다.</p>
      <div class="field"><label>워터마크 (선택)</label><input type="text" data-proj="handle" value="${esc(proj.handle)}" placeholder="@studio"></div>
    </div>
  `;

  renderClipList();
  renderInspector();
  if (scroller) scroller.scrollTop = keepScroll;
}

function lookChip(proj, k) {
  const l = LOOKS[k];
  return `<button class="look ${proj.look === k ? 'on' : ''}" type="button" data-act="look" data-v="${k}">
    <span class="sw sw--${k}"></span>
    <span class="lk-nm">${l.name}</span>
    <span class="lk-nt">${l.note}</span>
  </button>`;
}

function gradeRow(key, label, value, min, max, step, out) {
  return `<div class="range-row">
    <label>${label}</label>
    <input type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-range="${key}">
    <output data-out="${key}">${out}</output>
  </div>`;
}

function renderClipList() {
  const list = $('#clipList');
  if (!list || !state.proj) return;
  const proj = state.proj;
  list.innerHTML = proj.clips.map((c, i) => {
    const d = M.clipDuration(c);
    const kind = c.type === 'video' ? '영상' : c.type === 'card' ? '텍스트' : '사진';
    const label = (c.title || c.caption || c.kicker || c.name || `컷 ${i + 1}`).replace(/\n/g, ' ');
    return `
      <div class="clip-item ${i === state.sel ? 'on' : ''}" draggable="true" data-act="select" data-i="${i}">
        <span class="ci-no">${String(i + 1).padStart(2, '0')}</span>
        <span class="ci-thumb">${c.type === 'video' ? '<i>영상</i>' : c.src ? `<img src="${esc(c.src)}" alt="">` : '<i>텍스트</i>'}</span>
        <span class="ci-main">
          <span class="ci-top"><b>${esc(label).slice(0, 34)}</b></span>
          <span class="ci-sub">${kind} · ${d.toFixed(1)}초 · ${TRANSITIONS[c.transition]?.name || '컷'}</span>
        </span>
        <span class="ci-ctrls">
          <button class="icn" type="button" data-act="mv-up" aria-label="위로">↑</button>
          <button class="icn" type="button" data-act="mv-down" aria-label="아래로">↓</button>
          <button class="icn icn--del" type="button" data-act="del" aria-label="삭제">×</button>
        </span>
      </div>`;
  }).join('');
}

function renderInspector() {
  const host = $('#inspector');
  if (!host || !state.proj) return;
  const proj = state.proj;
  const clip = proj.clips[state.sel];
  if (!clip) { host.innerHTML = ''; return; }
  const d = M.clipDuration(clip);
  const kind = clip.type === 'video' ? '영상' : clip.type === 'card' ? '텍스트' : '사진';
  const entry = M.timeline(proj)[state.sel];

  host.innerHTML = `
    <div class="block">
      <div class="block-head">
        <span class="block-title">선택한 컷</span>
        <span class="hint">${String(state.sel + 1).padStart(2, '0')} / ${String(proj.clips.length).padStart(2, '0')} · ${d.toFixed(1)}초</span>
      </div>
      <div class="ins-head">
        <span class="badge badge--${clip.type}">${kind}</span>
        <span class="ins-name">${esc(clip.name || (clip.src ? clip.src.split('/').pop() : '텍스트 카드'))}</span>
      </div>
      <div class="ins-actions">
        <button class="mini-btn" type="button" data-act="split">현재 위치에서 자르기</button>
        <button class="mini-btn" type="button" data-act="dup">복제</button>
        <button class="mini-btn" type="button" data-act="del">삭제</button>
      </div>

      ${clip.type === 'video' ? videoBlock(clip, entry) : ''}
      ${clip.type === 'image' ? imageBlock(clip) : ''}

      <div class="field"><label>머리말</label><input type="text" data-clip="kicker" value="${esc(clip.kicker)}" placeholder="01 — 흙"></div>
      <div class="field"><label>제목 (줄바꿈 가능)</label><textarea rows="2" data-clip="title">${esc(clip.title)}</textarea></div>
      <div class="field"><label>자막</label><input type="text" data-clip="caption" value="${esc(clip.caption)}"></div>
      <div class="field"><label>나레이션 (대본에 들어감)</label><textarea rows="2" data-clip="voice">${esc(clip.voice)}</textarea></div>

      ${clip.type === 'card' ? `
        <div class="field"><label>목록 (한 줄에 하나)</label><textarea rows="3" data-clip="list">${esc((clip.list || []).join('\n'))}</textarea></div>` : `
        <div class="field"><label>모션</label>
          <div class="chips chips--tight">
            ${Object.entries(MOTIONS).map(([k, m]) => `<button class="chip chip--sm ${clip.motion === k ? 'on' : ''}" type="button" data-act="motion" data-v="${k}">${m.name}</button>`).join('')}
          </div>
        </div>`}

      <div class="row2">
        <div class="field"><label>전환</label>
          <select data-clip="transition">
            ${Object.entries(TRANSITIONS).map(([k, t]) => `<option value="${k}" ${clip.transition === k ? 'selected' : ''}>${t.name}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label>전환 길이</label><input type="number" min="0.2" max="1.2" step="0.1" data-clip="transDur" value="${clip.transDur}"></div>
      </div>

      <div class="drone-fields">
        <div class="block-sub">항공 배지 (선택)</div>
        <div class="row2">
          <div class="field"><label>위치</label><input type="text" data-clip="loc" value="${esc(clip.loc)}" placeholder="전남 장성군"></div>
          <div class="field"><label>면적 (㎡)</label><input type="text" inputmode="numeric" data-clip="area" value="${esc(clip.area)}" placeholder="3200"></div>
        </div>
        <div class="row2">
          <div class="field"><label>고도 (m)</label><input type="text" inputmode="numeric" data-clip="alt" value="${esc(clip.alt)}" placeholder="120"></div>
          <div class="field"><label>컷 길이 (초)</label><input type="number" min="0.4" max="20" step="0.1" data-clip="dur" value="${clip.dur}" ${clip.type === 'video' ? 'disabled' : ''}></div>
        </div>
      </div>
    </div>
  `;

  if (clip.type === 'video') initStrip(clip, entry);
}

function videoBlock(clip, entry) {
  const rec = state.media.get(clip.src);
  const warn = rec && rec.seekable === false
    ? `<p class="warn">이 파일은 인덱스가 없어 구간 이동이 제한적입니다(브라우저 녹화 MP4). 자르기는 되지만 미리보기가 첫 프레임으로 보일 수 있습니다. WebM으로 다시 내보낸 파일은 정상입니다.</p>`
    : '';
  return `
    <div class="strip-wrap">
      <div class="strip" id="strip">
        <canvas width="640" height="176"></canvas>
        <div class="shade shade--l" style="width:${(clip.trimStart / Math.max(clip.trimEnd, 0.1)) * 100}%"></div>
        <div class="shade shade--r" style="left:${(clip.trimEnd / Math.max(clip.trimEnd, 0.1)) * 100}%"></div>
        <div class="thandle thandle--s" data-handle="start" style="left:${(clip.trimStart / Math.max(clip.trimEnd, 0.1)) * 100}%"></div>
        <div class="thandle thandle--e" data-handle="end" style="left:${(clip.trimEnd / Math.max(clip.trimEnd, 0.1)) * 100}%"></div>
      </div>
    </div>
    <div class="trim-read"><span data-out="trim">시작 ${clip.trimStart.toFixed(1)}초 · 끝 ${clip.trimEnd.toFixed(1)}초 · ${M.clipDuration(clip).toFixed(1)}초</span></div>
    <div class="ins-actions">
      <button class="mini-btn" type="button" data-act="trim-in">지금 위치를 시작으로</button>
      <button class="mini-btn" type="button" data-act="trim-out">지금 위치를 끝으로</button>
      <button class="mini-btn" type="button" data-act="reset-trim">전체 구간</button>
    </div>
    <div class="range-row">
      <label>배속</label>
      <input type="range" min="0.5" max="4" step="0.25" value="${clip.speed}" data-range="speed">
      <output data-out="speed">${clip.speed.toFixed(2).replace(/0$/, '')}×</output>
    </div>
    <div class="chips chips--tight">
      ${[0.5, 0.75, 1, 1.5, 2, 3, 4].map((s) => `<button class="chip chip--sm ${clip.speed === s ? 'on' : ''}" type="button" data-act="speed" data-v="${s}">${s}×</button>`).join('')}
    </div>
    <div class="range-row">
      <label>원음</label>
      <input type="range" min="0" max="1" step="0.01" value="${clip.volume}" data-range="volume">
      <output data-out="volume">${Math.round(clip.volume * 100)}%</output>
    </div>
    ${warn}
  `;
}

function imageBlock(clip) {
  return `
    <div class="imgfield">
      <img class="th" src="${esc(clip.src)}" alt="">
      <div class="acts">
        <button class="linkbtn" type="button" data-act="replace-image">사진 바꾸기</button>
        <span class="fine">${clip.name || ''}</span>
      </div>
    </div>
  `;
}

function initStrip(clip, entry) {
  const strip = $('#strip');
  if (!strip) return;
  const rec = state.media.get(clip.src);
  if (!rec) return;
  paintStrip(strip.querySelector('canvas'), rec, clip).catch(() => {});
  const dur = Math.max(0.1, rec.duration || clip.trimEnd || 1);
  let dragging = null;
  const move = (e) => {
    if (!dragging) return;
    const r = strip.getBoundingClientRect();
    const p = clamp((e.clientX - r.left) / r.width, 0, 1);
    const t = Math.round(p * dur * 10) / 10;
    if (dragging === 'start') clip.trimStart = clamp(t, 0, clip.trimEnd - 0.3);
    else clip.trimEnd = clamp(t, clip.trimStart + 0.3, dur);
    updateTrimVisual(strip, clip, dur);
    syncLight();
  };
  strip.addEventListener('pointerdown', (e) => {
    const h = e.target.closest('[data-handle]');
    if (!h) return;
    dragging = h.dataset.handle;
    strip.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  strip.addEventListener('pointermove', move);
  strip.addEventListener('pointerup', () => { dragging = null; });
  strip.addEventListener('pointercancel', () => { dragging = null; });
}

function updateTrimVisual(strip, clip, dur) {
  const s = (clip.trimStart / dur) * 100;
  const e = (clip.trimEnd / dur) * 100;
  const l = strip.querySelector('.shade--l');
  const r = strip.querySelector('.shade--r');
  const hs = strip.querySelector('[data-handle="start"]');
  const he = strip.querySelector('[data-handle="end"]');
  if (l) l.style.width = `${s}%`;
  if (r) r.style.left = `${e}%`;
  if (hs) hs.style.left = `${s}%`;
  if (he) he.style.left = `${e}%`;
  const out = $('[data-out="trim"]');
  if (out) out.textContent = `시작 ${clip.trimStart.toFixed(1)}초 · 끝 ${clip.trimEnd.toFixed(1)}초 · ${M.clipDuration(clip).toFixed(1)}초`;
}

async function paintStrip(canvas, rec, clip) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  ctx.fillStyle = '#141310';
  ctx.fillRect(0, 0, W, H);

  const v = document.createElement('video');
  v.src = rec.url;
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.style.cssText = 'position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
  document.body.appendChild(v);
  try {
    await new Promise((res) => {
      v.addEventListener('loadeddata', res, { once: true });
      v.addEventListener('error', res, { once: true });
      setTimeout(res, 4000);
    });
    // 대표 프레임 한 장을 미디어 바 전체에 깔고, 눈금을 얹는다 (구간 이동이 안 되는 파일도 동일하게 보인다)
    await seekVideo(v, Math.min(0.08, (v.duration || 1) / 4));
    const vw = v.videoWidth || 16;
    const vh = v.videoHeight || 9;
    const scale = Math.max(W / vw, H / vh);
    const dw = vw * scale;
    const dh = vh * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.clip();
    try { ctx.drawImage(v, (W - dw) / 2, (H - dh) / 2, dw, dh); } catch { /* noop */ }
    ctx.restore();
    ctx.fillStyle = 'rgba(10,9,7,.28)';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,.16)';
    for (let i = 1; i < 10; i++) {
      const x = Math.round((W / 10) * i) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, H - (i % 5 === 0 ? 22 : 10));
      ctx.lineTo(x, H);
      ctx.stroke();
    }
  } finally {
    v.remove();
  }
}

async function seekVideo(v, t) {
  const target = clamp(t, 0.02, Math.max(0.03, (v.duration || 1) - 0.03));
  await new Promise((res) => {
    let done = false;
    const finish = () => { if (!done) { done = true; res(); } };
    v.addEventListener('seeked', finish, { once: true });
    setTimeout(finish, 1600);
    try { v.currentTime = target; } catch { finish(); }
  });
  // seek 뒤 실제 프레임이 올라올 때까지 한 프레임 기다린다
  await new Promise((res) => {
    if (typeof v.requestVideoFrameCallback === 'function') {
      const id = v.requestVideoFrameCallback(() => res());
      setTimeout(() => { try { v.cancelVideoFrameCallback(id); } catch { /* noop */ } res(); }, 400);
    } else setTimeout(res, 90);
  });
}

// ── 03 진단 ───────────────────────────────────────────────
function renderLint() {
  const proj = state.proj;
  const card = $('#scoreCard');
  const list = $('#lintList');
  const empty = $('#lintEmpty');
  if (!proj) {
    $('#scoreValue').textContent = '—';
    $('#scoreGrade').textContent = '프로젝트 없음';
    $('#scoreSub').textContent = '먼저 시안을 여십시오.';
    list.innerHTML = '';
    empty.hidden = true;
    return;
  }
  const res = analyze(proj);
  state.lint = res;
  $('#scoreValue').textContent = res.score;
  $('#scoreGrade').textContent = res.grade;
  $('#scoreSub').textContent = `걸린 항목 ${res.issues.length}개 · 컷 ${res.stats.clips}개 · 평균 ${res.stats.avg.toFixed(1)}초`;
  card.dataset.tone = res.score >= 95 ? 'good' : res.score >= 85 ? 'warn' : 'bad';

  list.innerHTML = res.issues.map((it) => `
    <div class="lint-row">
      <div class="top">
        <span class="lb">${esc(it.label)}</span>
        <span class="pen">-${it.penalty}</span>
      </div>
      <div class="src">${esc(String(it.src).replace(/\n/g, ' '))}</div>
      <div class="tags">
        <span class="tag">${it.clipIndex >= 0 ? `컷 ${String(it.clipIndex + 1).padStart(2, '0')}` : '전체'} · ${esc(it.fieldName)}</span>
        ${it.find ? `<span class="tag">"${esc(it.find)}"</span>` : ''}
      </div>
      ${it.suggestion && it.suggestion !== it.src ? `<div class="fix"><button class="mini-btn" type="button" data-act="fix" data-id="${esc(it.id)}">→ ${esc(it.suggestion.replace(/\n/g, ' '))}</button></div>` : ''}
      ${it.note ? `<div class="note">${esc(it.note)}</div>` : ''}
      ${it.action ? `<div class="fix"><button class="mini-btn" type="button" data-act="issue-action" data-id="${esc(it.id)}">${
        it.action === 'pace' ? '호흡 자동 조정' : it.action === 'motion' ? '모션 채우기' : '첫 컷 줄이기'
      }</button></div>` : ''}
    </div>
  `).join('');
  empty.hidden = res.issues.length > 0;

  const advice = shopAdvice(proj);
  if (advice.length) {
    list.insertAdjacentHTML('beforeend', advice.map((a) => `
      <div class="lint-row lint-row--advice">
        <div class="top"><span class="lb">${esc(a.label)}</span><span class="pen">쇼핑</span></div>
        <div class="note">${esc(a.note)}</div>
      </div>`).join(''));
    empty.hidden = true;
  }
}

function applyIssue(id) {
  const proj = state.proj;
  const issue = (state.lint || analyze(proj)).issues.find((i) => i.id === id);
  if (!issue) return;
  if (issue.action === 'pace') { M.autoPace(proj); }
  else if (issue.action === 'motion') { M.fillMotions(proj); }
  else if (issue.action === 'shorten-first') { proj.clips[0].dur = Math.min(proj.clips[0].dur, 3.2); }
  else if (issue.clipId && issue.suggestion != null) {
    const clip = proj.clips.find((c) => c.id === issue.clipId);
    if (clip) clip[issue.field] = issue.suggestion;
  }
  afterTextChange(true);
}

// ── 04 내보내기 ───────────────────────────────────────────
function renderExport() {
  const body = $('#exportBody');
  const proj = state.proj;
  if (!proj) { body.innerHTML = `<div class="empty">먼저 시안을 만드십시오.</div>`; return; }
  const formats = supportedFormats();
  const total = M.totalDuration(proj);
  const est = Math.ceil(total + 2);

  body.innerHTML = `
    <div class="block">
      <div class="block-head"><span class="block-title">파일</span><span class="hint">${fmt(total)} · 약 ${est}초 소요</span></div>
      <div class="export-formats">
        ${formats.map((m) => `<button class="fmt ${state.exportFormat === m ? 'on' : ''}" type="button" data-act="format" data-v="${esc(m)}">
          <b>${FORMATS[m].name}</b><i>.${FORMATS[m].ext}</i>
        </button>`).join('')}
      </div>
      <div class="seg seg-2 mt">
        <button type="button" data-act="scale" data-v="1" class="${state.exportScale === 1 ? 'on' : ''}">1080p (원본) ${ASPECTS[proj.aspect].w}×${ASPECTS[proj.aspect].h}</button>
        <button type="button" data-act="scale" data-v="0.667" class="${state.exportScale !== 1 ? 'on' : ''}">720p ${Math.round(ASPECTS[proj.aspect].w * 0.667 / 2) * 2}×${Math.round(ASPECTS[proj.aspect].h * 0.667 / 2) * 2}</button>
      </div>
      <p class="fine">자막·레터박스·배지·BGM까지 화면에 보이는 그대로 녹화됩니다. 서버 업로드 없음.</p>
      <button class="btn btn--wide" type="button" data-act="export" id="btnExport">영상 내보내기</button>
      <div class="progress" id="progress" hidden>
        <div class="progress-track"><div class="progress-fill" id="progressFill"></div></div>
        <div class="progress-meta"><span id="progressText">준비 중</span><button class="mini" type="button" data-act="cancel-export">중단</button></div>
      </div>
      <div id="exportResult"></div>
    </div>

    <div class="block">
      <div class="block-head"><span class="block-title">납품 문서</span><span class="hint">클릭하면 바로 받습니다</span></div>
      <div class="stack">
        <button class="linkbtn" type="button" data-act="script">대본 · 나레이션 (script.txt)</button>
        <button class="linkbtn" type="button" data-act="srt">자막 파일 (subtitle.srt)</button>
        <button class="linkbtn" type="button" data-act="guide">편집 가이드 (edit-guide.md)</button>
        <button class="linkbtn" type="button" data-act="storyboard">시안 보드 (storyboard.png)</button>
        <button class="linkbtn" type="button" data-act="frame">현재 프레임 (png)</button>
        <button class="linkbtn" type="button" data-act="package">납품 패키지 (zip · 영상 포함)</button>
      </div>
      <p class="fine">패키지에는 영상·대본·자막·가이드·썸네일·프로젝트 파일이 함께 들어갑니다. 고객에게 폴더째 전달하십시오.</p>
    </div>
  `;
  renderExportResult();
}

function renderExportResult() {
  const host = $('#exportResult');
  if (!host) return;
  const ex = state.lastExport;
  if (!ex) { host.innerHTML = ''; return; }
  host.innerHTML = `
    <div class="export-result">
      <strong>${ex.width}×${ex.height} · ${(ex.bytes / 1048576).toFixed(1)}MB · ${fmt(ex.total)}</strong>
      <span>${esc(ex.mime)} · 방금 저장했습니다</span>
      <div class="stack mt">
        <button class="linkbtn" type="button" data-act="redownload">영상 다시 받기</button>
      </div>
    </div>`;
}

// ── 렌더 보조 ─────────────────────────────────────────────
function renderStageMeta() {
  const proj = state.proj;
  if (!proj) return;
  $('#stageAspect').textContent = proj.aspect;
  $('#stageRes').textContent = `${ASPECTS[proj.aspect].w} × ${ASPECTS[proj.aspect].h}`;
  $('#stageLook').textContent = LOOKS[proj.look].name + (proj.letterbox ? ' · 2.39:1' : '');
}

function renderTimeline() {
  const proj = state.proj;
  const clips = $('#tlClips');
  const playhead = $('#tlPlayhead');
  if (!clips) return;
  if (!proj || !proj.clips.length) {
    clips.innerHTML = '';
    playhead.style.left = '0%';
    return;
  }
  const total = M.totalDuration(proj);
  clips.innerHTML = proj.clips.map((c, i) => {
    const d = M.clipDuration(c);
    return `<div class="tl-clip tl-clip--${c.type} ${i === state.sel ? 'on' : ''}" data-act="select" data-i="${i}" draggable="true" style="width:${(d / total) * 100}%">
      <span class="tl-no">${i + 1}</span>
      <span class="tl-lb">${esc((c.title || c.name || (c.type === 'card' ? '텍스트' : '컷')).replace(/\n/g, ' ')).slice(0, 16)}</span>
      <span class="tl-d">${d.toFixed(1)}s</span>
    </div>`;
  }).join('');
  const t = state.player ? state.player.time : 0;
  playhead.style.left = `${clamp((t / Math.max(total, 0.01)) * 100, 0, 100)}%`;
}

function updateTransport(t) {
  const proj = state.proj;
  const total = proj ? M.totalDuration(proj) : 0;
  $('#timeNow').textContent = fmt(t);
  $('#timeTotal').textContent = fmt(total);
  const p = total ? clamp(t / total, 0, 1) : 0;
  $('#scrubFill').style.width = `${p * 100}%`;
  $('#scrubHead').style.left = `${p * 100}%`;
  const ph = $('#tlPlayhead');
  if (ph) ph.style.left = `${p * 100}%`;
}

function updateFoot() {
  const proj = state.proj;
  if (!proj) { $('#footMeta').textContent = '컷 0개 · 0:00.0'; return; }
  $('#footMeta').textContent = `컷 ${proj.clips.length}개 · ${fmt(M.totalDuration(proj))} · ${proj.aspect}`;
}

function syncLight() {
  if (!state.proj) return;
  state.player.render();
  renderTimeline();
  updateTransport(state.player.time);
  updateFoot();
  updateReadouts();
  const editPane = $('[data-pane="edit"]');
  if (editPane && editPane.classList.contains('active')) {
    // 컷 목록 라벨만 갱신 (포커스 유지)
    renderClipList();
  }
  if ($('[data-pane="lint"]').classList.contains('active')) renderLint();
}

function updateReadouts() {
  const proj = state.proj;
  if (!proj) return;
  const clip = proj.clips[state.sel];
  $$('[data-out]').forEach((out) => {
    const k = out.dataset.out;
    if (k === 'bgmVolume') out.textContent = `${Math.round(proj.bgmVolume * 100)}%`;
    else if (k === 'speed' && clip) out.textContent = `${clip.speed.toFixed(2).replace(/0$/, '')}×`;
    else if (k === 'volume' && clip) out.textContent = `${Math.round(clip.volume * 100)}%`;
    else if (k === 'trim' && clip) out.textContent = `시작 ${clip.trimStart.toFixed(1)}초 · 끝 ${clip.trimEnd.toFixed(1)}초 · ${M.clipDuration(clip).toFixed(1)}초`;
    else if (k in proj.grade) {
      const v = proj.grade[k];
      out.textContent = k === 'sharpness' ? `${Math.round(v * 100)}%` : Number(v).toFixed(2);
    }
  });
}

function afterTextChange(rerenderPanel = false) {
  if (!state.proj) return;
  if (rerenderPanel) {
    if (state.step === 'edit') renderEdit();
    else if (state.step === 'lint') renderLint();
  }
  state.lint = analyze(state.proj);
  syncLight();
}

// ── 재생 ──────────────────────────────────────────────────
function setPlayingUI(playing) {
  const btn = $('#btnPlay');
  btn.classList.toggle('playing', playing);
  btn.setAttribute('aria-label', playing ? '일시정지' : '재생');
  $('#btnTopPlay').textContent = playing ? '일시정지' : '재생';
}

async function togglePlay() {
  if (!state.proj) return;
  if (state.player.playing) {
    state.player.pause();
    setPlayingUI(false);
    return;
  }
  const total = M.totalDuration(state.proj);
  if (state.player.time >= total - 0.05) state.player.seek(0);
  await state.player.play(state.player.time);
  setPlayingUI(true);
}

function stopPlayback() {
  if (!state.player) return;
  if (state.player.playing) state.player.pause();
  setPlayingUI(false);
}

function seekRatio(r) {
  if (!state.proj) return;
  state.player.seek(clamp(r, 0, 1) * M.totalDuration(state.proj));
  renderTimeline();
}

// ── 파일 업로드 ───────────────────────────────────────────
async function ensureProject() {
  if (state.proj) return state.proj;
  const proj = M.createProject({
    id: 'blank', name: '새 프로젝트', aspect: '9:16', theme: 'dark', look: 'film', subtitle: 'bar', bgm: 'none', clips: [],
  });
  await setProject(proj);
  setStep('edit');
  return proj;
}

async function addVideoFiles(files, { fresh = false } = {}) {
  const isFreshMode = fresh || state.step === 'start';
  let proj;
  if (isFreshMode) {
    proj = M.createProject({
      id: 'blank', name: (files[0].name || '새 프로젝트').replace(/\.[^.]+$/, ''), aspect: '9:16', theme: 'dark', look: 'film', subtitle: 'bar', bgm: 'none', clips: [],
    });
    await setProject(proj);
    setStep('edit');
  } else {
    proj = await ensureProject();
  }
  stopPlayback();
  const added = [];
  for (const f of files) {
    try {
      const rec = await state.media.addVideoFile(f);
      const clip = M.addClip(proj, 'video', {
        src: rec.url,
        name: f.name,
        trimStart: 0,
        trimEnd: Math.min(rec.duration || 3, 60),
        speed: 1,
        volume: 0.9,
        transition: proj.clips.length ? 'fade' : 'cut',
        motion: 'none',
        title: '',
        caption: '',
      });
      added.push(clip);
    } catch (err) {
      toast(`${f.name}: ${err.message}`);
    }
  }
  if (added.length) {
    if (isFreshMode) {
      const first = added[0];
      const rec = state.media.get(first.src);
      if (rec && rec.w && rec.h) {
        const ratio = rec.w / rec.h;
        proj.aspect = ratio > 1.2 ? '16:9' : ratio < 0.85 ? '9:16' : '1:1';
      }
    }
    state.sel = proj.clips.indexOf(added[0]);
    if (state.step !== 'edit') setStep('edit');
    else renderEdit();
    renderAll();
    toast(`${added.length}개 컷을 추가했습니다`);
  }
}

async function addImageFiles(files, { fresh = false } = {}) {
  const isFreshMode = fresh || state.step === 'start';
  let proj;
  if (isFreshMode) {
    proj = M.createProject({
      id: 'blank', name: (files[0].name || '새 프로젝트').replace(/\.[^.]+$/, ''), aspect: '9:16', theme: 'editorial', look: 'film', subtitle: 'bar', bgm: 'none', clips: [],
    });
    await setProject(proj);
    setStep('edit');
  } else {
    proj = await ensureProject();
  }
  stopPlayback();
  const added = [];
  for (const f of files) {
    try {
      const rec = await state.media.addImageFile(f);
      const clip = M.addClip(proj, 'image', {
        src: rec.url, name: f.name, dur: 2.8, motion: 'zoom-in',
        transition: proj.clips.length ? 'fade' : 'cut',
      });
      added.push(clip);
    } catch (err) {
      toast(`${f.name}: ${err.message}`);
    }
  }
  if (added.length) {
    if (isFreshMode) {
      const first = added[0];
      const rec = state.media.get(first.src);
      if (rec && rec.w && rec.h) {
        const ratio = rec.w / rec.h;
        proj.aspect = ratio > 1.2 ? '16:9' : ratio < 0.85 ? '9:16' : '1:1';
      }
    }
    state.sel = proj.clips.indexOf(added[0]);
    if (state.step !== 'edit') setStep('edit');
    else renderEdit();
    renderAll();
    toast(`${added.length}장을 추가했습니다`);
  }
}

async function replaceImage(file) {
  const proj = state.proj;
  const clip = proj && proj.clips[state.sel];
  if (!clip) return;
  const rec = await state.media.addImageFile(file);
  clip.src = rec.url;
  clip.name = file.name;
  renderEdit();
  renderAll();
}

// ── 내보내기 실행 ─────────────────────────────────────────
async function runExport() {
  if (!state.proj || state.busy) return;
  const proj = state.proj;
  stopPlayback();
  state.busy = true;
  state.recording = { cancelled: false };
  const progress = $('#progress');
  const fill = $('#progressFill');
  const text = $('#progressText');
  const btn = $('#btnExport');
  progress.hidden = false;
  btn.disabled = true;
  text.textContent = '첫 프레임 준비';

  try {
    const res = await recordProject({
      proj,
      media: state.media,
      mixer: state.mixer,
      format: state.exportFormat,
      scale: state.exportScale,
      fps: 30,
      signal: state.recording,
      onStart: ({ W, H, mime }) => { text.textContent = `${W}×${H} 녹화 시작 · ${FORMATS[mime]?.name || mime}`; },
      onProgress: (t, total) => {
        fill.style.width = `${clamp(t / total, 0, 1) * 100}%`;
        text.textContent = `${fmt(t)} / ${fmt(total)} 녹화 중`;
      },
    });
    if (res.cancelled) {
      text.textContent = '중단했습니다';
    } else {
      state.lastExport = res;
      const name = fileName(proj, res.ext);
      downloadBlob(res.blob, name);
      text.textContent = '완료';
      fill.style.width = '100%';
      renderExportResult();
      toast(`영상 저장 · ${(res.bytes / 1048576).toFixed(1)}MB`);
    }
  } catch (err) {
    console.error(err);
    text.textContent = `실패: ${err.message}`;
    toast(`내보내기 실패 — ${err.message}`);
  } finally {
    state.busy = false;
    btn.disabled = false;
    setTimeout(() => { progress.hidden = true; fill.style.width = '0%'; }, 1200);
  }
}

function fileName(proj, ext) {
  const base = (proj.name || 'cutroom').replace(/[^\w가-힣]+/g, '-').replace(/^-+|-+$/g, '') || 'cutroom';
  return `${base}-${proj.aspect.replace(':', 'x')}.${ext}`;
}

function downloadBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}

function downloadText(text, name, mime = 'text/plain;charset=utf-8') {
  downloadBlob(new Blob([text], { type: mime }), name);
}

async function frameBlob() {
  const proj = state.proj;
  const size = M.frameSize(proj);
  const canvas = document.createElement('canvas');
  canvas.width = size.w;
  canvas.height = size.h;
  const { drawFrame } = await import('../engine/render.js?v=1796395769');
  drawFrame(canvas.getContext('2d'), proj, state.player.time, { media: state.media, W: size.w, H: size.h });
  return new Promise((res) => canvas.toBlob((b) => res(b), 'image/png'));
}

async function downloadFrame() {
  const b = await frameBlob();
  if (b) downloadBlob(b, `${(state.proj.name || 'frame').replace(/[^\w가-힣]+/g, '-')}-${Math.round(state.player.time * 10) / 10}s.png`);
}

async function downloadStoryboard() {
  if (!state.proj) return;
  toast('시안 보드를 만드는 중');
  const canvas = await buildStoryboard(state.proj, state.media);
  const blob = await storyboardBlob(canvas);
  downloadBlob(blob, `${(state.proj.name || 'cutroom').replace(/[^\w가-힣]+/g, '-')}-storyboard.png`);
}

async function downloadPackage() {
  if (!state.proj) return;
  if (!state.lastExport) { toast('먼저 영상을 내보내십시오'); return; }
  const proj = state.proj;
  const ex = state.lastExport;
  const base = (proj.name || 'cutroom').replace(/[^\w가-힣]+/g, '-');
  toast('패키지를 묶는 중');
  const files = [];
  files.push({ name: `${base}.${ex.ext}`, data: new Uint8Array(await ex.blob.arrayBuffer()), store: true });
  files.push({ name: 'script.txt', data: buildScript(proj) });
  files.push({ name: 'subtitle.srt', data: buildSrt(proj) });
  files.push({ name: 'edit-guide.md', data: buildGuide(proj, analyze(proj)) });
  const frame = await frameBlob();
  if (frame) files.push({ name: 'thumbnail.png', data: new Uint8Array(await frame.arrayBuffer()), store: true });
  const sb = await buildStoryboard(proj, state.media);
  const sbBlob = await storyboardBlob(sb);
  files.push({ name: 'storyboard.png', data: new Uint8Array(await sbBlob.arrayBuffer()), store: true });
  files.push({ name: 'project.json', data: JSON.stringify(serializeProject(proj), null, 2) });
  files.push({ name: 'README.txt', data: `CUTROOM 납품 패키지\n\n프로젝트: ${proj.name}\n길이: ${fmt(M.totalDuration(proj))}\n화면: ${proj.aspect}\n\n1. ${base}.${ex.ext} — 완성 영상\n2. subtitle.srt — 자막 파일\n3. script.txt — 대본·나레이션\n4. edit-guide.md — 편집·업로드 가이드\n5. storyboard.png — 시안 보드\n6. thumbnail.png — 썸네일\n7. project.json — 프로젝트 설정\n` });
  const zip = await makeZip(files);
  downloadBlob(zip, `${base}-package.zip`);
  toast(`패키지 저장 · ${(zip.size / 1048576).toFixed(1)}MB`);
}

function serializeProject(proj) {
  return JSON.parse(JSON.stringify({ ...proj, clips: proj.clips.map((c) => ({ ...c, src: String(c.src).startsWith('assets/') ? c.src : '(업로드 파일)' })) }));
}

// ── 공유 ──────────────────────────────────────────────────
// ── 쿠팡 파트너스 원스톱 ──────────────────────────────────
function buildTop5() {
  const host = $('#shopTop5');
  if (!host) return;
  host.innerHTML = COUPANG_TOP5.map((p) => `
    <button type="button" data-act="shop-fill" data-id="${esc(p.id)}" title="${esc(p.product)}">
      <b>${esc(p.label)}</b><span>${esc(p.price)}</span>
    </button>`).join('');
}

function fillShopFields(p) {
  Object.assign(state.shop, {
    product: p.product,
    pain: p.pain,
    solution: p.points.join(', '),
    price: p.price,
    benefit: p.benefit,
    comment: p.comment,
    hook: p.hook,
    hookStyle: p.hookStyle || 'situation',
    tags: p.tags || [],
    topId: p.id,
    link: p.linkUrl || '',
  });
  $('#shopProduct').value = p.product;
  $('#shopPain').value = p.pain;
  $('#shopSolution').value = p.points.join(', ');
  $('#shopPrice').value = p.price;
  $('#shopBenefit').value = p.benefit;
  $('#shopComment').value = p.comment;
  $('#shopLink').value = p.linkUrl || '';
  const note = $('#shopLinkNote');
  if (note) {
    const st = linkStatus(p.linkUrl || '');
    note.textContent = p.linkUrl ? `${st.note} 링크 판매가 ${p.linkPrice || ''}`.trim() : st.note;
    note.className = `fine ${st.ok ? 'fine--ok' : 'fine--warn'}`;
  }
  $$('#shopStyle button').forEach((b) => b.classList.toggle('on', b.dataset.v === state.shop.hookStyle));
  $$('#shopTop5 button').forEach((b) => b.classList.toggle('on', b.dataset.id === p.id));
}

function shopPayload() {
  return { ...state.shop, partnerId: AFFILIATE_ID };
}

function renderKit() {
  const host = $('#shopKit');
  const pre = $('#shopKitText');
  if (!host || !pre) return;
  const kit = state.shopKit;
  if (!kit) { host.hidden = true; pre.textContent = ''; return; }
  host.hidden = false;
  $('#shopKitMeta').textContent = `${kit.total.toFixed(1)}초 · 컷 ${kit.rows.length}개 · ${kit.linkStatus.ok ? '파트너스 링크 확인' : '링크 확인 필요'}`;
  pre.textContent = kit.text;
}

async function buildCoupangFromForm() {
  const s = state.shop;
  if (!s.product.trim() || !s.pain.trim()) {
    toast('제품명과 핵심 불편 한 줄은 필요합니다');
    return;
  }
  let photoSrc = '';
  let photoName = '';
  if (s.photoFile) {
    const rec = await state.media.addImageFile(s.photoFile);
    photoSrc = rec.url;
    photoName = s.photoFile.name;
  }
  const proj = buildCoupangShorts({ ...shopPayload(), photoSrc, photoName });
  stopPlayback();
  await setProject(proj);
  state.shopKit = buildCoupangKit(shopPayload(), proj);
  renderKit();
  setStep('edit');
  toast(`쇼핑 숏츠 ${proj.clips.length}컷 · ${fmt(M.totalDuration(proj))} · 대본 완성`);
}

function previewKit() {
  if (!state.shop.product.trim()) { toast('제품명을 먼저 넣으십시오'); return; }
  state.shopKit = buildCoupangKit(shopPayload());
  renderKit();
  $('#shopKit')?.scrollIntoView({ block: 'nearest' });
  toast('대본을 만들었습니다 · 영상은 "대본 · 영상 만들기"');
}

async function copyText(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMsg);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast(okMsg); } catch { toast('복사가 막혔습니다'); }
    ta.remove();
  }
}

async function copyShareLink() {
  if (!state.proj) return;
  if (!state.proj) return;
  const code = M.encodeShare(state.proj);
  const url = `${location.origin}${location.pathname}#p=${code}`;
  try {
    await navigator.clipboard.writeText(url);
    toast('공유 링크를 복사했습니다');
  } catch {
    const ta = document.createElement('textarea');
    ta.value = url;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast('공유 링크를 복사했습니다'); }
    catch { toast('복사가 막혔습니다. 주소창의 링크를 복사하십시오'); }
    ta.remove();
  }
  history.replaceState(null, '', `#p=${code}`);
}

async function restoreFromHash() {
  const m = location.hash.match(/^#p=(.+)$/);
  if (!m) return;
  const proj = M.decodeShare(m[1]);
  if (!proj) return;
  stopPlayback();
  await setProject(proj);
  setStep('edit');
  toast('공유된 시안을 열었습니다');
}

// ── 이벤트 ────────────────────────────────────────────────
function bindEvents() {
  document.addEventListener('click', (e) => {
    const stepBtn = e.target.closest('[data-step]');
    if (stepBtn) { stopPlayback(); setStep(stepBtn.dataset.step); return; }
    const act = e.target.closest('[data-act]');
    if (act) { onAct(act.dataset.act, act, e); }
  });

  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.proj) {
      if (!state.proj) return;
      state.proj[el.dataset.proj] = el.type === 'checkbox' ? el.checked : el.value;
      if (el.dataset.proj === 'letterbox') { renderStageMeta(); syncLight(); }
      if (el.dataset.proj === 'handle') syncLight();
    }
    if (el.dataset.clip === 'transition' && state.proj) {
      const c = state.proj.clips[state.sel];
      c.transition = el.value;
      syncLight();
    }
    if (el.id === 'fileAudio') { /* handled by input */ }
  });

  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el.id === 'projectName' && state.proj) {
      state.proj.name = el.value || '제목 없음';
      updateFoot();
      return;
    }
    if (el.dataset.clip && state.proj) {
      const c = state.proj.clips[state.sel];
      if (!c) return;
      if (el.dataset.clip === 'list') c.list = el.value.split('\n').map((s) => s.trim()).filter(Boolean);
      else if (['transDur', 'dur'].includes(el.dataset.clip)) c[el.dataset.clip] = Math.max(0.2, parseFloat(el.value) || 0.2);
      else c[el.dataset.clip] = el.value;
      state.lint = analyze(state.proj);
      syncLight();
      return;
    }
    if (el.dataset.range && state.proj) {
      const k = el.dataset.range;
      const v = parseFloat(el.value);
      const proj = state.proj;
      const clip = proj.clips[state.sel];
      if (k === 'bgmVolume') proj.bgmVolume = v;
      else if (k === 'speed' && clip) { clip.speed = clamp(v, 0.25, 4); }
      else if (k === 'volume' && clip) clip.volume = v;
      else if (k in proj.grade) proj.grade[k] = v;
      syncLight();
      return;
    }
    if (el.id === 'fileVideo') addVideoFiles([...el.files], { fresh: state.uploadFresh });
    if (el.id === 'fileImage') addImageFiles([...el.files], { fresh: state.uploadFresh });
    if (el.id === 'fileAudio') loadAudioFile(el.files[0]).catch((err) => toast(err.message));
    if (el.id === 'fileReplace') replaceImage(el.files[0]).catch((err) => toast(err.message));
    if (el.id === 'shopPhoto') {
      state.shop.photoFile = el.files[0] || null;
      const btn = $('#shopPhotoBtn');
      if (btn) btn.textContent = el.files[0] ? `사진: ${el.files[0].name.slice(0, 18)}` : '제품 사진 (선택)';
    }
    if (el.id === 'shopProduct') { state.shop.product = el.value; state.shop.topId = ''; }
    if (el.id === 'shopPain') state.shop.pain = el.value;
    if (el.id === 'shopSolution') state.shop.solution = el.value;
    if (el.id === 'shopPrice') state.shop.price = el.value;
    if (el.id === 'shopBenefit') state.shop.benefit = el.value;
    if (el.id === 'shopComment') state.shop.comment = el.value;
    if (el.id === 'shopHandle') state.shop.handle = el.value;
    if (el.id === 'shopCta') state.shop.cta = el.value;
    if (el.id === 'shopLink') {
      state.shop.link = el.value;
      const st = linkStatus(el.value);
      const note = $('#shopLinkNote');
      if (note) {
        note.textContent = st.note;
        note.className = `fine ${st.ok ? 'fine--ok' : 'fine--warn'}`;
      }
    }
  });

  $('#projectName').addEventListener('input', (e) => {
    if (!state.proj) return;
    state.proj.name = e.target.value || '제목 없음';
    updateFoot();
  });

  $('#btnPlay').addEventListener('click', togglePlay);
  $('#btnTopPlay').addEventListener('click', togglePlay);
  $('#btnTopExport').addEventListener('click', () => { stopPlayback(); setStep('export'); });
  $('#btnSplit').addEventListener('click', () => splitAtPlayhead());
  $('#btnFramePng').addEventListener('click', () => downloadFrame());
  $('#btnExportTop')?.addEventListener('click', runExport);

  // 스크럽
  const scrub = $('#scrub');
  let scrubbing = false;
  const scrubTo = (e) => {
    const r = scrub.getBoundingClientRect();
    seekRatio((e.clientX - r.left) / r.width);
  };
  scrub.addEventListener('pointerdown', (e) => { scrubbing = true; scrub.setPointerCapture(e.pointerId); scrubTo(e); });
  scrub.addEventListener('pointermove', (e) => { if (scrubbing) scrubTo(e); });
  scrub.addEventListener('pointerup', () => { scrubbing = false; });

  // 타임라인 클릭
  const tl = $('#timeline');
  tl.addEventListener('click', (e) => {
    if (e.target.closest('.tl-clip')) return;
    const r = tl.getBoundingClientRect();
    seekRatio((e.clientX - r.left) / r.width);
  });

  // 컷 드래그 순서
  let dragFrom = null;
  tl.addEventListener('dragstart', (e) => {
    const item = e.target.closest('.tl-clip');
    if (!item) return;
    dragFrom = +item.dataset.i;
    item.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
  });
  tl.addEventListener('dragover', (e) => {
    if (dragFrom == null) return;
    e.preventDefault();
    const items = $$('.tl-clip', tl);
    items.forEach((it) => it.classList.remove('drop'));
    const over = e.target.closest('.tl-clip');
    if (over && +over.dataset.i !== dragFrom) over.classList.add('drop');
  });
  tl.addEventListener('drop', (e) => {
    e.preventDefault();
    const over = e.target.closest('.tl-clip');
    if (over && dragFrom != null) {
      const to = +over.dataset.i;
      if (M.moveClip(state.proj, dragFrom, to)) {
        state.sel = to;
        renderEdit();
        renderAll();
      }
    }
    dragFrom = null;
  });
  tl.addEventListener('dragend', () => {
    dragFrom = null;
    $$('.tl-clip', tl).forEach((it) => it.classList.remove('drop', 'dragging'));
  });

  // 파일 드래그 앤 드롭
  ['#dropVideo', '#dropImage'].forEach((sel) => {
    const zone = $(sel);
    zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('over'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('over'));
    zone.addEventListener('drop', (e) => {
      e.preventDefault();
      zone.classList.remove('over');
      const files = [...e.dataTransfer.files];
      if (!files.length) return;
      state.uploadFresh = true;
      if (files[0].type.startsWith('video')) addVideoFiles(files, { fresh: true });
      else addImageFiles(files, { fresh: true });
    });
  });

  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (['input', 'textarea', 'select'].includes(tag)) return;
    if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
    if (e.code === 'ArrowRight') { state.player.seek(state.player.time + (e.shiftKey ? 1 : 0.2)); renderTimeline(); }
    if (e.code === 'ArrowLeft') { state.player.seek(state.player.time - (e.shiftKey ? 1 : 0.2)); renderTimeline(); }
    if (e.code === 'Delete' && state.proj && state.proj.clips.length > 1) { removeSelected(); }
  });
}

async function loadAudioFile(file) {
  if (!file) return;
  const proj = state.proj;
  if (!proj) return;
  await state.mixer.loadAudio(file);
  proj.userAudioName = file.name;
  proj.bgm = 'none';
  toast(`음원을 올렸습니다 · ${state.mixer.userBuffer.duration.toFixed(1)}초`);
  if (state.step === 'edit') renderEdit();
  syncLight();
}

function splitAtPlayhead() {
  const proj = state.proj;
  if (!proj) return;
  const pos = M.locate(proj, state.player.time);
  if (!pos) return;
  const res = M.splitClip(proj, pos.clip.id, pos.local);
  if (!res) { toast('컷 끝에서 너무 가깝습니다'); return; }
  state.sel = pos.index + 1;
  renderEdit();
  renderAll();
  toast('현재 위치에서 컷을 나눴습니다');
}

function removeSelected() {
  const proj = state.proj;
  if (!proj) return;
  const clip = proj.clips[state.sel];
  if (!clip) return;
  if (!M.removeClip(proj, clip.id)) { toast('컷은 하나 이상 있어야 합니다'); return; }
  state.sel = clamp(state.sel, 0, proj.clips.length - 1);
  renderEdit();
  renderAll();
}

async function onAct(act, el, ev) {
  const proj = state.proj;
  switch (act) {
    case 'filter':
      state.filter = el.dataset.cat;
      buildPresetGrid();
      break;
    case 'preset':
      await pickPreset(el.dataset.id);
      break;
    case 'step':
      setStep(el.dataset.step);
      break;
    case 'aspect':
      if (!proj) return;
      proj.aspect = el.dataset.v;
      renderEdit();
      renderAll();
      break;
    case 'theme':
      if (!proj) return;
      proj.theme = el.dataset.v;
      renderEdit();
      renderAll();
      break;
    case 'look':
      if (!proj) return;
      proj.look = el.dataset.v;
      renderEdit();
      renderAll();
      break;
    case 'subtitle':
      if (!proj) return;
      proj.subtitle = el.dataset.v;
      renderEdit();
      renderAll();
      break;
    case 'bgm':
      if (!proj) return;
      proj.bgm = el.dataset.v;
      proj.userAudioName = '';
      state.mixer.clearUserAudio();
      renderEdit();
      break;
    case 'sfx':
      if (!proj) return;
      proj.sfx = el.dataset.v;
      renderEdit();
      break;
    case 'select': {
      if (!proj) return;
      const i = +el.dataset.i;
      if (i === state.sel) return;
      state.sel = i;
      renderEdit();
      renderTimeline();
      break;
    }
    case 'mv-up':
      ev.stopPropagation();
      if (!proj || state.sel <= 0) return;
      M.moveClip(proj, state.sel, state.sel - 1);
      state.sel--;
      renderEdit();
      renderAll();
      break;
    case 'mv-down':
      ev.stopPropagation();
      if (!proj || state.sel >= proj.clips.length - 1) return;
      M.moveClip(proj, state.sel, state.sel + 1);
      state.sel++;
      renderEdit();
      renderAll();
      break;
    case 'del':
      ev.stopPropagation();
      removeSelected();
      break;
    case 'dup':
      if (!proj) return;
      if (M.duplicateClip(proj, proj.clips[state.sel].id)) {
        state.sel++;
        renderEdit();
        renderAll();
      }
      break;
    case 'split':
      splitAtPlayhead();
      break;
    case 'add-video':
      state.uploadFresh = false;
      $('#fileVideo').click();
      break;
    case 'add-image':
      state.uploadFresh = false;
      $('#fileImage').click();
      break;
    case 'add-card':
      if (!proj) return;
      M.addClip(proj, 'card', { title: '새 텍스트 컷', dur: 2.6, transition: 'cut' });
      state.sel = proj.clips.length - 1;
      renderEdit();
      renderAll();
      break;
    case 'motion':
      if (!proj) return;
      proj.clips[state.sel].motion = el.dataset.v;
      renderEdit();
      renderAll();
      break;
    case 'speed':
      if (!proj) return;
      proj.clips[state.sel].speed = parseFloat(el.dataset.v);
      renderEdit();
      renderAll();
      break;
    case 'trim-in': {
      if (!proj) return;
      const clip = proj.clips[state.sel];
      const entry = M.timeline(proj)[state.sel];
      const t = clamp((state.player.time - entry.start) * (clip.speed || 1) + clip.trimStart, 0, clip.trimEnd - 0.3);
      clip.trimStart = Math.round(t * 10) / 10;
      renderEdit();
      renderAll();
      break;
    }
    case 'trim-out': {
      if (!proj) return;
      const clip = proj.clips[state.sel];
      const entry = M.timeline(proj)[state.sel];
      const rec = state.media.get(clip.src);
      const t = clamp((state.player.time - entry.start) * (clip.speed || 1) + clip.trimStart, clip.trimStart + 0.3, rec?.duration || clip.trimEnd);
      clip.trimEnd = Math.round(t * 10) / 10;
      renderEdit();
      renderAll();
      break;
    }
    case 'reset-trim': {
      if (!proj) return;
      const clip = proj.clips[state.sel];
      const rec = state.media.get(clip.src);
      clip.trimStart = 0;
      clip.trimEnd = rec?.duration || clip.trimEnd;
      renderEdit();
      renderAll();
      break;
    }
    case 'replace-image': {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.onchange = () => replaceImage(input.files[0]).catch((e) => toast(e.message));
      input.click();
      break;
    }
    case 'pick-video':
      state.uploadFresh = true;
      $('#fileVideo').click();
      break;
    case 'pick-image':
      state.uploadFresh = true;
      $('#fileImage').click();
      break;
    case 'pick-audio':
      $('#fileAudio')?.click();
      break;
    case 'clear-audio':
      if (!proj) return;
      proj.userAudioName = '';
      state.mixer.clearUserAudio();
      renderEdit();
      break;
    case 'fix': {
      const issue = (state.lint || analyze(proj)).issues.find((i) => i.id === el.dataset.id);
      if (!issue) return;
      applyIssue(issue.id);
      toast('문구를 고쳤습니다');
      break;
    }
    case 'issue-action':
      applyIssue(el.dataset.id);
      break;
    case 'fix-all': {
      if (!proj) return;
      const n = fixAll(proj);
      afterTextChange(true);
      toast(n ? `${n}개 문장을 고쳤습니다` : '고칠 것이 없습니다');
      break;
    }
    case 'pace':
      if (!proj) return;
      M.autoPace(proj);
      afterTextChange(true);
      toast('자막 분량에 맞춰 컷 길이를 다시 잡았습니다');
      break;
    case 'motions':
      if (!proj) return;
      const c = M.fillMotions(proj);
      afterTextChange(true);
      toast(c ? `${c}개 컷에 모션을 넣었습니다` : '모두 움직이고 있습니다');
      break;
    case 'format':
      state.exportFormat = el.dataset.v;
      renderExport();
      break;
    case 'scale':
      state.exportScale = parseFloat(el.dataset.v);
      renderExport();
      break;
    case 'export':
      await runExport();
      break;
    case 'cancel-export':
      if (state.recording) state.recording.cancelled = true;
      break;
    case 'redownload':
      if (state.lastExport) downloadBlob(state.lastExport.blob, fileName(state.proj, state.lastExport.ext));
      break;
    case 'script':
      if (proj) downloadText(buildScript(proj), 'script.txt');
      break;
    case 'srt':
      if (proj) downloadText(buildSrt(proj), 'subtitle.srt', 'application/x-subrip;charset=utf-8');
      break;
    case 'guide':
      if (proj) downloadText(buildGuide(proj, analyze(proj)), 'edit-guide.md', 'text/markdown;charset=utf-8');
      break;
    case 'storyboard':
      await downloadStoryboard();
      break;
    case 'frame':
      await downloadFrame();
      break;
    case 'package':
      await downloadPackage();
      break;
    case 'copy-link':
      await copyShareLink();
      break;
    case 'shop-style':
      state.shop.hookStyle = el.dataset.v;
      $$('#shopStyle button').forEach((b) => b.classList.toggle('on', b.dataset.v === el.dataset.v));
      break;
    case 'shop-target':
      state.shop.targetSec = Number(el.dataset.v) || 21;
      $$('#shopTarget button').forEach((b) => b.classList.toggle('on', b.dataset.v === el.dataset.v));
      break;
    case 'shop-fill': {
      const p = COUPANG_TOP5.find((x) => x.id === el.dataset.id);
      if (!p) break;
      fillShopFields(p);
      toast(`${p.label} 불러왔습니다 · ${p.price}`);
      break;
    }
    case 'shop-script':
      previewKit();
      break;
    case 'shop-copy':
      if (state.shopKit) await copyText(state.shopKit.text, '대본을 복사했습니다');
      else toast('먼저 대본을 만드십시오');
      break;
    case 'shop-copy-comment': {
      if (!state.shopKit) { toast('먼저 대본을 만드십시오'); break; }
      const kit = state.shopKit;
      const body = [kit.comment, state.shop.link].filter(Boolean).join('\n');
      await copyText(body, '고정댓글을 복사했습니다');
      break;
    }
    case 'shop-txt':
      if (state.shopKit) downloadText(state.shopKit.text, `${(state.shop.product || '쿠팡쇼핑쇼츠').replace(/[^\w가-힣]+/g, '-')}-대본.txt`);
      else toast('먼저 대본을 만드십시오');
      break;
    case 'shop-photo':
      $('#shopPhoto').click();
      break;
    case 'shop-build':
      await buildCoupangFromForm();
      break;
    default:
      break;
  }
}

// ── 토스트 ────────────────────────────────────────────────
let toastTimer = 0;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

boot();
