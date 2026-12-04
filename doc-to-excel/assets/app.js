import * as pdfjsLib from '../vendor/pdf.min.mjs';
import { analyze, parseDelimited, reconcile, toNumber } from './extract.js';
import { buildWorkbook, sheetFromTable } from './xlsx.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;

const PRESETS = {
  tax: { file: 'samples/sample-01-tax-invoice.pdf', label: '세금계산서' },
  po: { file: 'samples/sample-02-purchase-order.pdf', label: '발주서' },
  lab: { file: 'samples/sample-03-lab-references.pdf', label: '실험·서지' },
};

const $ = (id) => document.getElementById(id);
const state = {
  name: '',
  analysis: null,
  tables: [],
  active: 0,
  editedRows: new Set(),
  source: '',
  parseMs: 0,
};

/* ------------------------------------------------------------------ 로그 */
const t0 = performance.now();
function log(msg, cls) {
  const ol = $('log');
  const first = ol.querySelector('li.muted');
  if (first) first.remove();
  const li = document.createElement('li');
  if (cls) li.className = cls;
  const t = document.createElement('span');
  t.className = 't';
  t.textContent = ((performance.now() - t0) / 1000).toFixed(2) + 's';
  const m = document.createElement('span');
  m.textContent = msg;
  li.appendChild(t);
  li.appendChild(m);
  ol.appendChild(li);
  ol.scrollTop = ol.scrollHeight;
}

/* ------------------------------------------------------------------ 파일 읽기 */
async function readPdf(buffer) {
  const pdf = await pdfjsLib.getDocument({ data: buffer, isEvalSupported: false }).promise;
  const pages = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    pages.push({
      pageNum: p,
      width: vp.width,
      height: vp.height,
      items: tc.items
        .filter((it) => it.str !== undefined)
        .map((it) => ({
          str: it.str,
          x: it.transform[4],
          y: it.transform[5],
          w: it.width || 0,
          h: it.height || Math.abs(it.transform[3]) || 10,
        })),
    });
  }
  return pages;
}

async function loadPdf(buffer, name, source) {
  const started = performance.now();
  $('drop').classList.add('busy');
  setBusy(true);
  clearLog();
  log(`${name} 열기`);
  try {
    const pages = await readPdf(buffer);
    log(`페이지 ${pages.length}쪽 · 텍스트 항목 ${pages.reduce((a, p) => a + p.items.length, 0)}개`);

    const chars = pages.reduce((a, p) => a + p.items.reduce((b, it) => b + it.str.replace(/\s/g, '').length, 0), 0);
    if (chars < 40) {
      log('텍스트 레이어가 없습니다 (스캔본으로 보임)', 'err');
      renderNoText(name);
      return;
    }

    const res = analyze(pages);
    log(`표 ${res.tables.length}개 감지 · ${res.stats.rows}행 / ${res.tables[0] ? res.tables[0].header.length : 0}열`);
    log(`유형 판별: ${res.typeName}`);
    log(`필드 ${res.confidenceSummary.decided}개 확정 · ${res.confidenceSummary.review}개 검토 · ${res.confidenceSummary.missing}개 미인식`,
      res.confidenceSummary.missing ? 'warn' : 'ok');
    if (res.checks.length) {
      const bad = res.checks.filter((c) => c.ok === false).length;
      log(bad ? `검산 불일치 ${bad}건` : '검산 통과', bad ? 'err' : 'ok');
    }

    state.name = name;
    state.source = source;
    state.analysis = res;
    state.tables = res.tables.map((t) => ({ ...t, rows: t.rows.map((r) => [...r]) }));
    state.active = 0;
    state.editedRows = new Set();
    state.parseMs = Math.round(performance.now() - started);
    render();
    setBusy(false);
  } catch (err) {
    console.error(err);
    log('PDF 처리 실패: ' + (err && err.message ? err.message : err), 'err');
    setBusy(false);
  } finally {
    $('drop').classList.remove('busy');
  }
}

function setBusy(on) {
  ['btnXlsx', 'btnCsv', 'btnJson', 'btnCopy'].forEach((id) => {
    if (on) $(id).disabled = true;
  });
}

function clearLog() {
  $('log').innerHTML = '';
}

/* ------------------------------------------------------------------ 렌더 */
function render() {
  const a = state.analysis;
  renderDocbar();
  renderFields();
  renderTabs();
  renderTable();
  renderChecks();
  renderStats();
  $('btnXlsx').disabled = $('btnCsv').disabled = $('btnJson').disabled = $('btnCopy').disabled = false;
  $('tablefoot').hidden = false;
}

function renderDocbar() {
  const a = state.analysis;
  $('docname').textContent = state.name || '이름 없음';
  $('docname').classList.toggle('idle', !state.name);
  const chips = $('chips');
  chips.textContent = '';
  const add = (text, cls, strong) => {
    const c = document.createElement('span');
    c.className = 'chip' + (cls ? ' ' + cls : '');
    if (strong != null) {
      const b = document.createElement('b');
      b.textContent = strong;
      c.textContent = text + ' ';
      c.appendChild(b);
    } else {
      c.textContent = text;
    }
    chips.appendChild(c);
  };
  add('유형 ' + a.typeName, 'type');
  add('페이지', null, a.stats.pages);
  add('표', null, a.tables.length);
  add('행', null, a.stats.rows);
  add(state.source || 'PDF');
}

function fieldClass(conf) {
  if (conf >= 0.9) return 'c-ok';
  if (conf > 0) return 'c-review';
  return 'c-miss';
}

function renderFields() {
  const a = state.analysis;
  const box = $('fields');
  box.textContent = '';
  const sum = a.confidenceSummary;
  $('fieldSummary').textContent = `확정 ${sum.decided} · 검토 ${sum.review} · 미인식 ${sum.missing}`;

  a.fields.forEach((f, i) => {
    const d = document.createElement('div');
    d.className = 'field ' + fieldClass(f.confidence);
    const l = document.createElement('div');
    l.className = 'fl';
    l.textContent = f.label;
    const v = document.createElement('div');
    v.className = 'fv';
    v.contentEditable = 'true';
    v.spellcheck = false;
    v.dataset.field = String(i);
    v.textContent = f.value;
    const b = document.createElement('div');
    b.className = 'fb';
    const tag = f.confidence >= 0.9 ? '확정' : f.confidence > 0 ? '검토' : '미인식';
    b.textContent = tag + (f.note ? ' · ' + f.note : '');
    d.appendChild(l);
    d.appendChild(v);
    d.appendChild(b);
    box.appendChild(d);
  });

  box.oninput = (e) => {
    const el = e.target.closest('.fv');
    if (!el) return;
    const idx = Number(el.dataset.field);
    a.fields[idx].value = el.textContent.trim();
    refreshChecks();
  };
}

function renderTabs() {
  const tabs = $('tabs');
  tabs.textContent = '';
  state.tables.forEach((t, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tab' + (i === state.active ? ' on' : '');
    b.textContent = (t.title || `표 ${i + 1}`);
    const s = document.createElement('span');
    s.textContent = `${t.rows.length}행 ${t.header.length}열`;
    b.appendChild(s);
    b.onclick = () => {
      state.active = i;
      renderTabs();
      renderTable();
    };
    tabs.appendChild(b);
  });
  $('tableSummary').textContent = state.tables.length
    ? `${state.tables.length}개 표 · 활성 표 ${state.tables[state.active].rows.length}행`
    : '';
}

function renderTable() {
  const wrap = $('tablewrap');
  const t = state.tables[state.active];
  if (!t) {
    wrap.innerHTML = '';
    const e = document.createElement('div');
    e.className = 'empty';
    e.textContent = '표를 인식하면 여기서 바로 고칠 수 있습니다.';
    wrap.appendChild(e);
    return;
  }
  wrap.textContent = '';
  const table = document.createElement('table');
  table.className = 'grid';
  const thead = document.createElement('thead');
  const hr = document.createElement('tr');
  const idxTh = document.createElement('th');
  idxTh.className = 'ri';
  idxTh.textContent = '#';
  hr.appendChild(idxTh);
  t.header.forEach((h) => {
    const th = document.createElement('th');
    th.textContent = h || '(열)';
    hr.appendChild(th);
  });
  thead.appendChild(hr);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  t.rows.forEach((row, r) => {
    const tr = document.createElement('tr');
    if (state.editedRows.has(r)) tr.className = 'dirty';
    const iTd = document.createElement('td');
    iTd.className = 'ri';
    iTd.textContent = String(r + 1);
    tr.appendChild(iTd);
    t.header.forEach((_h, c) => {
      const td = document.createElement('td');
      td.contentEditable = 'true';
      td.spellcheck = false;
      td.dataset.r = String(r);
      td.dataset.c = String(c);
      td.textContent = row[c] == null ? '' : row[c];
      if ((t.numericCols || []).includes(c)) td.classList.add('num');
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  wrap.appendChild(table);

  tbody.oninput = (e) => {
    const td = e.target.closest('td[data-r]');
    if (!td) return;
    const r = Number(td.dataset.r);
    const c = Number(td.dataset.c);
    t.rows[r][c] = td.textContent.trim();
    state.editedRows.add(r);
    const tr = td.parentElement;
    tr.classList.add('dirty');
    refreshChecks();
  };
}

function renderChecks() {
  const a = state.analysis;
  const ul = $('checks');
  ul.textContent = '';
  const list = a.checks.length ? a.checks : [{ label: '검산 규칙 없음', detail: '이 유형은 대조 규칙이 없어 수치 요약만 표시합니다.', ok: null }];
  list.forEach((c) => {
    const li = document.createElement('li');
    li.className = c.ok === true ? 'ok' : c.ok === false ? 'bad' : 'info';
    const ico = document.createElement('span');
    ico.className = 'ico';
    ico.textContent = c.ok === true ? '✓' : c.ok === false ? '✕' : '·';
    const box = document.createElement('div');
    const b = document.createElement('b');
    b.textContent = c.label;
    const sm = document.createElement('small');
    sm.textContent = c.detail;
    if (c.ok === false && c.diff) {
      const d = document.createElement('span');
      d.className = 'diff';
      d.textContent = `  차이 ${Math.abs(c.diff).toLocaleString('ko-KR')}`;
      sm.appendChild(d);
    }
    box.appendChild(b);
    box.appendChild(sm);
    li.appendChild(ico);
    li.appendChild(box);
    ul.appendChild(li);
  });
}

function refreshChecks() {
  const a = state.analysis;
  a.checks = reconcile(a.type, a.fields, state.tables);
  renderChecks();
}

function renderStats() {
  const a = state.analysis;
  const dl = $('stats');
  dl.textContent = '';
  const rows = [
    ['텍스트 항목', a.stats.items.toLocaleString('ko-KR')],
    ['글자 수', a.stats.chars.toLocaleString('ko-KR')],
    ['행 수', a.stats.rows.toLocaleString('ko-KR')],
    ['파서 처리', a.stats.ms + ' ms'],
    ['전체 처리', state.parseMs + ' ms'],
  ];
  rows.forEach(([k, v]) => {
    const dt = document.createElement('dt');
    dt.textContent = k;
    const dd = document.createElement('dd');
    dd.textContent = v;
    dl.appendChild(dt);
    dl.appendChild(dd);
  });
}

function renderNoText(name) {
  state.analysis = null;
  state.tables = [];
  $('docname').textContent = name;
  $('docname').classList.remove('idle');
  $('chips').textContent = '';
  const c = document.createElement('span');
  c.className = 'chip';
  c.textContent = '텍스트 레이어 없음 · OCR 필요';
  $('chips').appendChild(c);
  const box = $('fields');
  box.textContent = '';
  const e = document.createElement('div');
  e.className = 'empty';
  e.textContent = '이 PDF는 그림으로만 되어 있어 글자를 꺼낼 수 없습니다. 스캔본은 OCR을 붙여야 하는데, 그건 맞춤 구축 범위입니다.';
  box.appendChild(e);
  $('tablewrap').textContent = '';
  $('tabs').textContent = '';
  $('checks').innerHTML = '<li class="muted">검산할 데이터가 없습니다.</li>';
  $('stats').textContent = '';
  $('tablefoot').hidden = true;
  ['btnXlsx', 'btnCsv', 'btnJson', 'btnCopy'].forEach((id) => ($(id).disabled = true));
}

/* ------------------------------------------------------------------ 내보내기 */
function cleanRows(t) {
  const dropEmpty = $('optEmpty').checked;
  return t.rows.filter((r) => !dropEmpty || r.some((c) => String(c || '').trim() !== ''));
}

function tableSheets() {
  return state.tables.map((t, i) => {
    const sheet = sheetFromTable({ ...t, rows: cleanRows(t) }, t.title || `표${i + 1}`);
    if (!$('optNum').checked) sheet.numericCols = [];
    return sheet;
  });
}

function metaSheet() {
  const a = state.analysis;
  return {
    name: '문서 정보',
    header: ['항목', '값'],
    widths: [140, 420],
    rows: [
      ['파일', state.name],
      ['유형', a.typeName],
      ['페이지', String(a.stats.pages)],
      ['추출 시각', new Date().toLocaleString('ko-KR')],
      ['처리 방식', '브라우저 내 좌표 기반 파서 (서버 전송 없음)'],
      ...a.fields.map((f) => [f.label, f.value]),
      ...a.checks.map((c) => ['검산 · ' + c.label, (c.ok === true ? '일치' : c.ok === false ? '불일치' : '참고') + ' / ' + c.detail]),
    ],
  };
}

function baseName() {
  return (state.name || '추출').replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|]/g, '_');
}

function download(bytes, filename, mime) {
  const blob = bytes instanceof Blob ? bytes : new Blob([bytes], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  log(`${filename} 저장 (${(blob.size / 1024).toFixed(0)}KB)`, 'ok');
}

function csvEscape(v) {
  const s = String(v == null ? '' : v);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function toCsv(t) {
  const rows = cleanRows(t);
  const lines = [];
  lines.push(t.header.map(csvEscape).join(','));
  rows.forEach((r) => lines.push(t.header.map((_h, i) => csvEscape(r[i])).join(',')));
  return '\ufeff' + lines.join('\r\n');
}

$('btnXlsx').onclick = () => {
  try {
    const sheets = [...tableSheets(), metaSheet()];
    const bytes = buildWorkbook(sheets);
    download(bytes, `${baseName()}_추출.xlsx`,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  } catch (e) {
    console.error(e);
    log('엑셀 생성 실패: ' + e.message, 'err');
  }
};

$('btnCsv').onclick = () => {
  const t = state.tables[state.active];
  if (!t) return;
  download(toCsv(t), `${baseName()}_표${state.active + 1}.csv`, 'text/csv;charset=utf-8');
};

$('btnJson').onclick = () => {
  const a = state.analysis;
  const payload = {
    source: state.name,
    docType: a.type,
    docTypeName: a.typeName,
    extractedAt: new Date().toISOString(),
    fields: Object.fromEntries(a.fields.map((f) => [f.label, f.value])),
    confidence: a.fields.map((f) => ({ label: f.label, confidence: f.confidence })),
    tables: state.tables.map((t, i) => ({
      name: t.title || `표${i + 1}`,
      columns: t.header,
      rows: cleanRows(t).map((r) => Object.fromEntries(t.header.map((h, k) => [h || `col${k + 1}`, r[k]]))),
    })),
    checks: a.checks.map((c) => ({ label: c.label, detail: c.detail, ok: c.ok })),
  };
  download(JSON.stringify(payload, null, 2), `${baseName()}_추출.json`, 'application/json');
};

$('btnCopy').onclick = async () => {
  const t = state.tables[state.active];
  if (!t) return;
  const rows = cleanRows(t);
  const tsv = [t.header, ...rows].map((r) => t.header.map((_h, i) => (r[i] == null ? '' : r[i])).join('\t')).join('\n');
  try {
    await navigator.clipboard.writeText(tsv);
    log('표를 클립보드에 복사했습니다 (엑셀에 그대로 붙여넣기)', 'ok');
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = tsv;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    log('표를 클립보드에 복사했습니다', 'ok');
  }
};

/* ------------------------------------------------------------------ 입력 처리 */
$('file').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  markPreset(null);
  const buf = await f.arrayBuffer();
  loadPdf(buf, f.name, 'PDF');
  e.target.value = '';
});

const drop = $('drop');
['dragenter', 'dragover'].forEach((ev) =>
  drop.addEventListener(ev, (e) => {
    e.preventDefault();
    drop.classList.add('over');
  }));
['dragleave', 'drop'].forEach((ev) =>
  drop.addEventListener(ev, (e) => {
    e.preventDefault();
    drop.classList.remove('over');
  }));
drop.addEventListener('drop', async (e) => {
  const f = e.dataTransfer.files && e.dataTransfer.files[0];
  if (!f) return;
  if (!/\.pdf$/i.test(f.name)) {
    log('PDF 파일만 지원합니다', 'warn');
    return;
  }
  markPreset(null);
  loadPdf(await f.arrayBuffer(), f.name, 'PDF');
});

function markPreset(key) {
  document.querySelectorAll('#presets button').forEach((b) => {
    b.classList.toggle('on', b.dataset.preset === key);
  });
}

document.querySelectorAll('#presets button').forEach((b) => {
  b.addEventListener('click', async () => {
    const key = b.dataset.preset;
    markPreset(key);
    const p = PRESETS[key];
    log(`샘플 불러오기: ${p.label}`);
    try {
      const res = await fetch(p.file);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const buf = await res.arrayBuffer();
      await loadPdf(buf, p.file.split('/').pop(), '샘플');
    } catch (err) {
      log('샘플을 불러오지 못했습니다: ' + err.message, 'err');
    }
  });
});

$('parsePaste').onclick = () => {
  const text = $('pastebox').value;
  if (!text.trim()) {
    log('붙여넣은 내용이 없습니다', 'warn');
    return;
  }
  const parsed = parseDelimited(text);
  if (!parsed.tables.length || parsed.tables[0].rows.length < 1) {
    log('표 형태로 읽지 못했습니다. 탭이나 쉼표로 구분해 주세요', 'warn');
    return;
  }
  const t = parsed.tables[0];
  state.name = '붙여넣기_' + new Date().toISOString().slice(0, 10);
  state.source = '텍스트';
  state.analysis = {
    type: 'generic',
    typeName: '붙여넣은 표',
    fields: [
      { label: '행 수', value: String(t.rows.length), confidence: 0.99, note: '줄 계수' },
      { label: '열 수', value: String(t.header.length), confidence: 0.99, note: '머리글 열 수' },
      { label: '숫자 열', value: String(t.numericCols.length), confidence: 0.9, note: '자동 판별' },
    ],
    tables: [t],
    checks: [],
    stats: { pages: 0, items: 0, chars: text.length, lines: t.rows.length + 1, tables: 1, rows: t.rows.length, ms: 0 },
    confidenceSummary: { decided: 3, review: 0, missing: 0, total: 3 },
  };
  state.tables = [{ ...t, rows: t.rows.map((r) => [...r]) }];
  state.active = 0;
  state.parseMs = 0;
  clearLog();
  log(`붙여넣은 표 ${t.rows.length}행 × ${t.header.length}열`);
  render();
  $('fieldSummary').textContent = '확정 3';
};

$('addRow').onclick = () => {
  const t = state.tables[state.active];
  if (!t) return;
  t.rows.push(new Array(t.header.length).fill(''));
  state.editedRows.add(t.rows.length - 1);
  renderTabs();
  renderTable();
  $('tableSummary').textContent = `${state.tables.length}개 표 · 활성 표 ${t.rows.length}행`;
  log('빈 행 1개 추가');
};

$('delRow').onclick = () => {
  const t = state.tables[state.active];
  if (!t || !t.rows.length) return;
  t.rows.pop();
  state.editedRows.delete(t.rows.length);
  renderTabs();
  renderTable();
  refreshChecks();
  log('마지막 행 삭제');
};

['optNum', 'optEmpty'].forEach((id) => $(id).addEventListener('change', () => log('내보내기 옵션 변경')));

log('준비됨 · 샘플 문서를 눌러 바로 확인할 수 있습니다');
