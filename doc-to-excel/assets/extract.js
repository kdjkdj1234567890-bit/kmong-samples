/* 문서표 추출 엔진
 * 입력: PDF.js가 뽑은 페이지별 텍스트 항목(좌표 포함)
 * 출력: 문서 유형 / 필드(신뢰도 포함) / 표(여러 개, 머리글·행·요약행) / 검산 결과
 * 외부 라이브러리 없음. 좌표 기반 규칙 엔진.
 */

const NUM_RE = /^-?[\d,]+(\.\d+)?$|^-?[\d,]+$/;
const MONEY_LABEL_RE = /(공급가액|세액|합계금액|합계|총액|총\s*주문금액|금액|단가|배송비|부가세|소계|총계)/;
const SUMMARY_LABEL_RE = /^(합\s*계|총\s*계|소\s*계|총\s*액|총\s*주문금액|공급가액\s*합계|배송비|부가세.*|.*합계)$/;

export function toNumber(s) {
  if (s == null) return null;
  const t = String(s).replace(/[₩원\s]/g, '').replace(/,/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

const isNumCell = (s) => toNumber(s) !== null;

function median(arr) {
  if (!arr.length) return 0;
  const a = [...arr].sort((x, y) => x - y);
  return a[Math.floor(a.length / 2)];
}

/* ------------------------------------------------------------------ 줄 묶기 */
export function buildLines(page) {
  const items = page.items
    .filter((it) => it.str && it.str.trim() !== '')
    .map((it) => ({ ...it, x: it.x, xEnd: it.x + (it.w || 0), yc: it.y }));
  items.sort((a, b) => b.yc - a.yc || a.x - b.x);

  const h = median(items.map((i) => i.h || 10)) || 10;
  const tol = Math.max(1.6, h * 0.42);
  const lines = [];
  for (const it of items) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - it.yc) <= tol) {
      last.items.push(it);
      last.y = (last.y * (last.items.length - 1) + it.yc) / last.items.length;
    } else {
      lines.push({ y: it.yc, items: [it] });
    }
  }
  for (const ln of lines) {
    ln.items.sort((a, b) => a.x - b.x);
    // 같은 셀 안에서 쪼개진 런 병합 (단어 간격 3pt < 셀 간격 7pt 이상)
    const merged = [];
    for (const it of ln.items) {
      const prev = merged[merged.length - 1];
      const pureNum = (t) => /^[\d,.]+$/.test(t);
      const wordy = (t) => /^[^\d.,\-/%()\s]/.test(t);
      if (prev && it.x - prev.xEnd <= 4.2 && !(pureNum(prev.str) && wordy(it.str))) {
        const gap = it.x - prev.xEnd;
        const noSpace = /[-/·]$/.test(prev.str) || /^[-/·,.)]/.test(it.str);
        prev.str = prev.str + (gap > 1.0 && !noSpace ? ' ' : '') + it.str;
        prev.xEnd = Math.max(prev.xEnd, it.xEnd);
        prev.w = prev.xEnd - prev.x;
      } else {
        merged.push({ ...it });
      }
    }
    let cells = merged.map((c) => ({
      text: c.str.replace(/\s+/g, ' ').trim(),
      x: c.x,
      xEnd: c.xEnd,
      h: c.h,
      y: c.y,
    })).filter((c) => c.text !== '');
    if (cells.length >= 3 && cells[0].text.length === 1 && !/\d/.test(cells[0].text) &&
        cells[0].xEnd + 12 < cells[1].x) {
      cells = cells.slice(1);
    }
    ln.cells = cells;
    ln.text = ln.cells.map((c) => c.text).join(' ');
    ln.h = median(ln.items.map((i) => i.h || 10)) || 10;
  }
  return lines.filter((l) => l.cells.length);
}

/* -------------------------------------------------------------- 표 영역 감지 */
const LABEL_MAX = 10;

function labelish(text) {
  return text.length > 0 && text.length <= LABEL_MAX && !/\d/.test(text);
}

function labelRatio(cells) {
  if (!cells.length) return 0;
  return cells.filter((c) => labelish(c.text)).length / cells.length;
}

function strongRatio(cells) {
  if (!cells.length) return 0;
  return cells.filter((c) => c.text.length >= 2).length / cells.length;
}

/* 머리글 줄과 그 아래 몇 줄의 '셀 사이 빈틈'으로 열 경계를 잡는다.
 * 셀 내부 단어 간격(≈3pt)보다 확실히 큰 간격(6pt 이상)만 경계 후보로 쓴다. */
function columnEdges(head, rows) {
  const gaps = [];
  for (const ln of [head, ...rows]) {
    const isHead = ln === head;
    for (let k = 0; k < ln.cells.length - 1; k++) {
      const a = ln.cells[k];
      const b = ln.cells[k + 1];
      const d = b.x - a.xEnd;
      if (d < 6) continue;
      gaps.push(d <= 30 || isHead ? (a.xEnd + b.x) / 2 : a.xEnd + 10);
    }
  }
  gaps.sort((a, b) => a - b);
  const clustered = [];
  for (const g of gaps) {
    const last = clustered[clustered.length - 1];
    if (last && Math.abs(g - last.sum / last.n) <= 6) {
      last.sum += g;
      last.n += 1;
    } else {
      clustered.push({ sum: g, n: 1 });
    }
  }
  const cand = clustered.map((c) => c.sum / c.n);
  // 데이터 셀이 가로지르는 경계는 버린다 (머리글은 가운데 정렬이라 예외)
  const cells = rows.flatMap((ln) => ln.cells);
  return cand.filter((b) => !cells.some((c) => c.x < b - 0.6 && c.xEnd > b + 0.6));
}

function buildColumns(edges, allCells) {
  const xs = allCells.map((c) => c.x);
  const xe = allCells.map((c) => c.xEnd);
  const lo = Math.min(...xs) - 4;
  const hi = Math.max(...xe) + 4;
  const b = [lo, ...edges.filter((e) => e > lo + 4 && e < hi - 4), hi];
  const cols = [];
  for (let k = 0; k < b.length - 1; k++) cols.push([b[k], b[k + 1]]);
  // 가운데가 빈 열은 옆 열에 합친다
  const filled = cols.map(([a, z]) => allCells.some((c) => (c.x + c.xEnd) / 2 > a && (c.x + c.xEnd) / 2 < z));
  const out = [];
  for (let k = 0; k < cols.length; k++) {
    if (!filled[k] && out.length) {
      out[out.length - 1][1] = cols[k][1];
    } else if (!filled[k] && !out.length) {
      out.push([cols[k][0], cols[k][1]]);
    } else {
      out.push([...cols[k]]);
    }
  }
  return out;
}

function pickColumn(cell, cols) {
  let best = 0;
  let bestOv = -1;
  const mid = (cell.x + cell.xEnd) / 2;
  for (let k = 0; k < cols.length; k++) {
    const [a, z] = cols[k];
    const ov = Math.min(cell.xEnd, z) - Math.max(cell.x, a);
    const inside = mid > a && mid < z ? 1 : 0;
    const score = ov + inside * 0.5;
    if (score > bestOv) { bestOv = score; best = k; }
  }
  return best;
}

export function detectTables(lines, pageRight) {
  const tables = [];
  let i = 0;
  while (i < lines.length) {
    const head = lines[i];
    if (head.cells.length < 3 || labelRatio(head.cells) < 0.8 || strongRatio(head.cells) < 0.6) {
      i++;
      continue;
    }

    // 머리글이 세로로 쪼개진 경우(예: '번'/'호') 같은 줄들을 머리글에 합친다
    const headExtra = [];
    let headEnd = i;
    for (let m = i - 2; m <= i + 3; m++) {
      if (m < 0 || m >= lines.length || m === i || (m > i && m <= headEnd)) continue;
      const ln = lines[m];
      if (Math.abs(head.y - ln.y) > 9.5) continue;
      if (ln.cells.length >= 3) continue;
      if (ln.cells.length && ln.cells.every((c) => labelish(c.text) || /^\d+$/.test(c.text))) {
        headExtra.push(...ln.cells);
        if (m >= i) headEnd = m;
      }
    }
    const headCells = [...head.cells, ...headExtra].sort((a, b) => a.x - b.x);

    const firstRows = [];
    let j = headEnd + 1;
    while (j < lines.length && firstRows.length < 7) {
      const ln = lines[j];
      const gap = firstRows.length ? firstRows[firstRows.length - 1].y - ln.y : head.y - ln.y;
      if (gap < 0.6) { j++; continue; }
      if (gap > 46) break;
      if (ln.cells.length >= 4 && labelRatio(ln.cells) >= 0.85) break;
      firstRows.push(ln);
      j++;
    }
    if (!firstRows.length) { i++; continue; }

    const seed = [{ cells: headCells }, ...firstRows];
    const edges = columnEdges({ cells: headCells }, firstRows);
    if (edges.length < 2) { i++; continue; }
    const cols = buildColumns(edges, seed.flatMap((ln) => ln.cells));
    if (cols.length < 3) { i++; continue; }

    const header = new Array(cols.length).fill('');
    for (const c of headCells) {
      const k = pickColumn(c, cols);
      if (!header[k]) header[k] = c.text;
      else header[k] += Math.abs((c.y || 0) - (head.y || 0)) > 3 ? c.text : ' ' + c.text;
    }

    const anchors = [];
    for (let m = i + 1; m < Math.min(lines.length, i + 60); m++) {
      const first = lines[m].cells[0];
      if (first && /^\d{1,3}$/.test(first.text)) anchors.push(lines[m].y);
    }
    const anchorGaps = anchors.slice(1).map((y, m) => anchors[m] - y).filter((g) => g > 1);
    const pitch = median(anchorGaps) || 17;

    const rows = [];
    const summary = [];
    let open = null;
    let lastY = lines[headEnd].y;
    let k = headEnd + 1;
    while (k < lines.length) {
      const ln = lines[k];
      const gap = lastY - ln.y;
      if (gap < 0.6) { k++; continue; }
      if (gap > Math.max(26, pitch * 2.15)) break;
      if (rows.length && ln.cells.length >= 4 && labelRatio(ln.cells) >= 0.85) break;

      const out = new Array(cols.length).fill('');
      const endX = new Array(cols.length).fill(0);
      for (const c of ln.cells) {
        const ci = pickColumn(c, cols);
        out[ci] = out[ci] ? out[ci] + (c.x - endX[ci] > 1.4 ? ' ' : '') + c.text : c.text;
        endX[ci] = c.xEnd;
      }
      const filled = out.filter(Boolean).length;
      if (!filled) break;

      const col0Num = /^\d+$/.test(out[0] || '');
      const prevNum = rows.length >= 2 && rows.slice(-4).filter((r) => /^\d+$/.test(r[0] || '')).length >= 2;

      // 줄바꿈된 칸 이어붙이기: 아직 번호가 없는 행은 다음 줄을 받아들인다
      const joinBand = open && (
        (!open.cells[0] && gap < 34) ||
        (open.cells[0] && filled <= 3 && gap < Math.max(10, Math.min(15, pitch * 0.85)))
      );
      if (joinBand) {
        out.forEach((v, ci) => { if (v) open.cells[ci] = open.cells[ci] ? open.cells[ci] + ' ' + v : v; });
        open.y0 = ln.y;
        lastY = ln.y;
        k++;
        continue;
      }

      if (prevNum && !col0Num && out[0]) break;
      const sumLabel = out.slice(0, 3).find((t) => t && SUMMARY_LABEL_RE.test(t));
      if (sumLabel) {
        summary.push({ label: sumLabel, cells: out });
        open = null;
        lastY = ln.y;
        k++;
        continue;
      }
      if (filled < 2 && !open) { open = { cells: out, y0: ln.y }; rows.push(out); lastY = ln.y; k++; continue; }
      open = { cells: out, y0: ln.y };
      rows.push(out);
      lastY = ln.y;
      k++;
    }

    // 머리글 이름이 없는 열은 옆 열에 합친다 (가운데 정렬된 머리글 때문에 생기는 틈)
    for (let ci = header.length - 1; ci >= 0; ci--) {
      if (header[ci] !== '') continue;
      const tgt = ci + 1 < header.length && header[ci + 1] !== '' ? ci + 1 : ci > 0 ? ci - 1 : 1;
      if (tgt < header.length && tgt !== ci) {
        rows.forEach((r) => {
          if (r[ci]) r[tgt] = r[tgt] ? (tgt < ci ? r[tgt] + ' ' + r[ci] : r[ci] + ' ' + r[tgt]) : r[ci];
        });
        header.splice(ci, 1);
        rows.forEach((r) => r.splice(ci, 1));
        cols.splice(ci, 1);
      }
    }

    let keep = cols.map((_c, ci) => header[ci] !== '' || rows.some((r) => r[ci] !== ''));
    if (keep.filter(Boolean).length < 3) keep = cols.map(() => true);
    const trimmed = rows.map((r) => r.filter((_v, ci) => keep[ci]));
    const headerT = header.filter((_h, ci) => keep[ci]);
    const counts = trimmed.map((r) => r.filter(Boolean).length).sort((a, b) => a - b);
    const medFill = median(counts) || 0;
    const limit = Math.max(2, Math.ceil(medFill * 0.65));
    const good = trimmed.filter((r) => r.filter(Boolean).length >= limit);
    if (good.length >= 2) {
      const numericCols = [];
      headerT.forEach((_h, ti) => {
        const vals = good.map((r) => r[ti]).filter((t) => t !== '');
        if (vals.length >= 2 && vals.filter(isNumCell).length / vals.length >= 0.7) numericCols.push(ti);
      });
      const accepted = numericCols.length >= 2 || (headerT.length >= 5 && numericCols.length >= 1);
      if (accepted) {
        const prev = lines[i - 1];
        const title = prev && prev.cells.length <= 2 && head.y - prev.y < 30 && prev.text.trim().length > 2 ? prev.text.trim() : '';
        tables.push({
          header: headerT,
          rows: good,
          summary,
          title,
          widths: cols.filter((_c, ci) => keep[ci]).map(([a, z]) => Math.max(40, z - a)),
          numericCols,
          moneyCols: headerT
            .map((h, ci) => (MONEY_LABEL_RE.test(h) || /금액|단가|수량/.test(h) ? ci : -1))
            .filter((ci) => ci >= 0),
          rowCount: good.length,
        });
        i = k;
        continue;
      }
    }
    i++;
  }
  return tables;
}

/* ------------------------------------------------------------------ 표 병합 */
function tableSignature(t) {
  return t.header.map((h) => h.replace(/\s+/g, '')).filter(Boolean).join('|');
}

export function mergeTables(tables) {
  const out = [];
  const bySig = new Map();
  for (const t of tables) {
    const sig = tableSignature(t);
    if (bySig.has(sig)) {
      const base = bySig.get(sig);
      const norm = (x) => String(x || '').replace(/\s+/g, '');
      const tCols = t.header
        .map((h, ci) => ({ h, ci }))
        .filter((c) => c.h !== '' || t.rows.some((r) => r[c.ci] !== ''));
      let map = base.header.map((h) => {
        const hit = tCols.find((c) => norm(c.h) === norm(h));
        return hit ? hit.ci : -1;
      });
      if (map.some((m) => m < 0) && t.header.length === base.header.length) {
        map = base.header.map((_h, ci) => ci);
      }
      const rows = t.rows.map((r) => {
        if (t.header.length === base.header.length && map.every((m, idx) => m === idx)) return r;
        const outRow = new Array(base.header.length).fill('');
        base.header.forEach((_h, idx) => {
          const src = map[idx];
          if (src >= 0) outRow[idx] = r[src] || '';
        });
        return outRow;
      });
      base.rows = base.rows.concat(rows);
      base.summary = base.summary.concat(t.summary);
      base.rowCount = base.rows.length;
      base.continued = true;
    } else {
      bySig.set(sig, t);
      out.push(t);
    }
  }
  return out;
}

/* ------------------------------------------------------------------ 필드 추출 */
function normalizeLabel(s) {
  return s.replace(/\s+/g, '').replace(/[:：]$/, '');
}

function kvIndex(lines) {
  const map = new Map();
  for (const ln of lines) {
    for (let i = 0; i < ln.cells.length - 1; i++) {
      const key = normalizeLabel(ln.cells[i].text);
      if (!key || key.length > 14) continue;
      const val = ln.cells[i + 1].text;
      if (!val) continue;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(val);
    }
    for (const c of ln.cells) {
      const sp = c.text.indexOf(' ');
      if (sp < 0) continue;
      const head = normalizeLabel(c.text.slice(0, sp));
      if (!head || head.length > 9 || /\d/.test(head)) continue;
      const rest = c.text.slice(sp + 1).trim();
      if (!rest) continue;
      if (!map.has(head)) map.set(head, []);
      map.get(head).push(rest);
    }
  }
  return map;
}

function pick(map, ...keys) {
  for (const k of keys) {
    const v = map.get(normalizeLabel(k));
    if (v && v.length) return v[0];
  }
  return null;
}

function pickNum(map, ...keys) {
  for (const k of keys) {
    const v = map.get(normalizeLabel(k));
    if (v) {
      const hit = v.find((x) => toNumber(x) !== null);
      if (hit !== undefined) return hit;
    }
  }
  return null;
}

function pickNth(map, key, n) {
  const v = map.get(normalizeLabel(key));
  return v && v[n] ? v[n] : null;
}

const PATTERNS = {
  bizNo: /^\d{3}-\d{2}-\d{5}$/,
  date: /^\d{4}[-./]\d{2}[-./]\d{2}$/,
  approval: /^\d{4}-\d{2}-\d{2}-\d-\d{4}-\d{4}$/,
  orderNo: /^[A-Z]{2,4}-\d{4}-\d{4}-\d{3,4}$/,
  doi: /^10\.\d{4,9}\/\S+$/,
};

function field(label, value, confidence, note) {
  return { label, value: value == null ? '' : String(value), confidence, note: note || '' };
}

function detectType(fullText, tables) {
  const t = fullText.replace(/\s+/g, '');
  const score = { tax_invoice: 0, purchase_order: 0, lab: 0, bibliography: 0, quote: 0, generic: 0 };
  if (/세금계산서/.test(t)) score.tax_invoice += 3;
  if (/\d{4}-\d{2}-\d{2}-\d-\d{4}-\d{4}/.test(t)) score.tax_invoice += 3;
  if (/공급받는자/.test(t)) score.tax_invoice += 2;
  if (/발주서/.test(t)) score.purchase_order += 4;
  if (/주문번호/.test(t)) score.purchase_order += 2;
  if (/납기일|납품장소/.test(t)) score.purchase_order += 1;
  if (/견적서/.test(t)) score.quote += 3;
  if (tables.length) {
    const h0 = tables[0].header.join(' ');
    const all = tables.map((tb) => tb.header.join(' ')).join(' ');
    if (/DOI/i.test(h0) || /저자/.test(h0)) score.bibliography += 6;
    if (/시료|전도도|측정/.test(h0)) score.lab += 6;
    if (/상품코드|주문번호/.test(h0)) score.purchase_order += 4;
    if (/품목/.test(h0) && /공급가액|단가/.test(h0)) score.tax_invoice += 4;
    if (/DOI/i.test(all) || /저자/.test(all)) score.bibliography += 1;
  }
  let best = 'generic';
  let bestScore = 0;
  for (const [k, v] of Object.entries(score)) {
    if (v > bestScore) { bestScore = v; best = k; }
  }
  return best;
}

const TYPE_NAME = {
  tax_invoice: '세금계산서 / 거래명세서',
  purchase_order: '발주서 / 주문서',
  lab: '실험·측정 데이터',
  bibliography: '논문 서지 목록',
  quote: '견적서',
  generic: '일반 표 문서',
};

function fieldsFor(type, lines, tables, fullText) {
  const kv = kvIndex(lines);
  const f = [];
  const main = tables[0];

  if (type === 'tax_invoice' || type === 'quote') {
    const supplier = pickNth(kv, '상호', 0);
    const buyer = pickNth(kv, '상호', 1);
    const suppNo = pickNth(kv, '등록번호', 0);
    const buyerNo = pickNth(kv, '등록번호', 1);
    const approval = (fullText.match(/\d{4}-\d{2}-\d{2}-\d-\d{4}-\d{4}/) || [])[0] || null;
    f.push(field('공급자', supplier, supplier ? 0.97 : 0, supplier ? '상호 라벨 인식' : '라벨 미탐지'));
    f.push(field('공급자 등록번호', suppNo, suppNo && PATTERNS.bizNo.test(suppNo) ? 0.99 : suppNo ? 0.72 : 0,
      suppNo && PATTERNS.bizNo.test(suppNo) ? '사업자번호 형식 일치' : '형식 확인 필요'));
    f.push(field('공급받는자', buyer, buyer ? 0.95 : 0, buyer ? '두 번째 상호' : '라벨 미탐지'));
    f.push(field('공급받는자 등록번호', buyerNo, buyerNo && PATTERNS.bizNo.test(buyerNo) ? 0.99 : buyerNo ? 0.7 : 0,
      ''));
    f.push(field('작성일자', pick(kv, '작성일자', '작성일'), pick(kv, '작성일자', '작성일') ? 0.96 : 0, ''));
    f.push(field('승인번호', approval, approval ? 0.98 : 0, approval ? '전자세금계산서 패턴' : ''));
    const supply = pickNum(kv, '공급가액');
    const vat = pickNum(kv, '세액');
    const total = pickNum(kv, '합계금액', '총액');
    f.push(field('공급가액', supply, supply ? 0.96 : 0, supply ? '금액 라벨 + 숫자 대조' : '라벨 미탐지'));
    f.push(field('세액', vat, vat ? 0.96 : 0, vat ? '금액 라벨 + 숫자 대조' : '라벨 미탐지'));
    f.push(field('합계금액', total, total ? 0.97 : 0, total ? '금액 라벨 + 숫자 대조' : '라벨 미탐지'));
    const sumRow = main && main.summary.find((s) => /합계/.test(s.label));
    if (sumRow) {
      const nums = sumRow.cells.map(toNumber).filter((v) => v !== null);
      f.push(field('표 합계행', nums.join(' / '), nums.length ? 0.9 : 0.4, '표 하단 합계행에서 추출'));
    }
  } else if (type === 'purchase_order') {
    f.push(field('주문번호', pick(kv, '주문번호'), pick(kv, '주문번호') ? 0.98 : 0, ''));
    f.push(field('주문일자', pick(kv, '주문일자', '주문일'), pick(kv, '주문일자') ? 0.97 : 0, ''));
    f.push(field('납기일', pick(kv, '납기일'), pick(kv, '납기일') ? 0.95 : 0, ''));
    f.push(field('발주처', pick(kv, '발주처'), pick(kv, '발주처') ? 0.94 : 0, ''));
    f.push(field('공급처', pick(kv, '공급처', '수주처'), pick(kv, '공급처') ? 0.94 : 0, ''));
    f.push(field('납품장소', pick(kv, '납품장소', '배송지'), pick(kv, '납품장소') ? 0.9 : 0, '주소 원문 유지'));
    const poSupply = pickNum(kv, '공급가액합계');
    const poShip = pickNum(kv, '배송비');
    const poVat = pickNum(kv, '부가세(10%)', '부가세');
    const poTotal = pickNum(kv, '총주문금액');
    f.push(field('공급가액 합계', poSupply, poSupply ? 0.95 : 0, ''));
    f.push(field('배송비', poShip, poShip ? 0.93 : 0, ''));
    f.push(field('부가세', poVat, poVat ? 0.93 : 0, ''));
    f.push(field('총 주문금액', poTotal, poTotal ? 0.96 : 0, ''));
  } else if (type === 'lab') {
    const yrs = [];
    f.push(field('과제번호', pick(kv, '과제번호'), pick(kv, '과제번호') ? 0.96 : 0, ''));
    f.push(field('장비', pick(kv, '장비'), pick(kv, '장비') ? 0.9 : 0, ''));
    f.push(field('시료군', pick(kv, '시료군'), pick(kv, '시료군') ? 0.92 : 0, ''));
    f.push(field('측정자', pick(kv, '측정자'), pick(kv, '측정자') ? 0.9 : 0, ''));
    if (main) {
      f.push(field('측정 행 수', main.rows.length, 0.99, '표 1 행 계수'));
      const numCol = main.numericCols[main.numericCols.length - 1];
      if (numCol != null) {
        const vals = main.rows.map((r) => toNumber(r[numCol])).filter((v) => v !== null);
        f.push(field(`${main.header[numCol]} 평균`, vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2) : '', 0.9, '수치 열 자동 계산'));
      }
    }
  } else if (type === 'bibliography') {
    const bt = tables.find((t) => t.header.some((h) => /DOI|저자/.test(h)));
    if (bt) {
      const yearCol = bt.header.findIndex((h) => /연도/.test(h));
      const doiCol = bt.header.findIndex((h) => /DOI/i.test(h));
      if (yearCol >= 0) {
        const ys = bt.rows.map((r) => toNumber(r[yearCol])).filter((v) => v !== null);
        if (ys.length) f.push(field('연도 범위', `${Math.min(...ys)}–${Math.max(...ys)}`, 0.95, '연도 열 집계'));
      }
      f.push(field('문헌 수', bt.rows.length, 0.99, '행 계수'));
      if (doiCol >= 0) {
        const miss = bt.rows.filter((r) => r[doiCol] && r[doiCol] !== '-').length;
        f.push(field('DOI 보유', `${miss} / ${bt.rows.length}`, 0.95, 'DOI 열 검사'));
      }
    }
    f.push(field('과제번호', pick(kv, '과제번호'), pick(kv, '과제번호') ? 0.9 : 0, ''));
  } else {
    f.push(field('문서 제목', lines.length ? lines[0].text.slice(0, 60) : '', 0.6, '첫 줄 기준 추정'));
    f.push(field('표 개수', tables.length, 0.99, ''));
  }
  return f.filter((x) => x.label);
}

/* ------------------------------------------------------------------ 검산 */
function columnSum(table, k) {
  return table.rows.reduce((a, r) => a + (toNumber(r[k]) || 0), 0);
}

export function reconcile(type, fields, tables) {
  const out = [];
  const get = (label) => {
    const f = fields.find((x) => x.label === label);
    return f ? toNumber(f.value) : null;
  };
  const main = tables[0];

  if (type === 'tax_invoice' || type === 'quote') {
    const supply = get('공급가액');
    const vat = get('세액');
    const total = get('합계금액');
    if (supply != null && vat != null && total != null) {
      out.push({
        label: '공급가액 + 세액 = 합계금액',
        detail: `${fmt(supply)} + ${fmt(vat)} = ${fmt(total)}`,
        ok: supply + vat === total,
        diff: total - (supply + vat),
      });
    }
    if (main) {
      const qtyCol = main.header.findIndex((h) => /수량/.test(h));
      const unitCol = main.header.findIndex((h) => /단가/.test(h));
      const amtCol = main.header.findIndex((h) => /공급가액|금액/.test(h));
      if (qtyCol >= 0 && unitCol >= 0 && amtCol >= 0) {
        const s = columnSum(main, amtCol);
        out.push({
          label: '행 금액 합계 = 공급가액',
          detail: `${main.rows.length}행 합 ${fmt(s)}${supply != null ? ' / 표기 ' + fmt(supply) : ''}`,
          ok: supply == null ? null : s === supply,
          diff: supply == null ? null : s - supply,
        });
      }
      const taxCol = main.header.findIndex((h) => /^세액$/.test(h.trim()));
      if (taxCol >= 0 && vat != null) {
        const s = columnSum(main, taxCol);
        out.push({
          label: '행 세액 합계 = 세액',
          detail: `${fmt(s)} / 표기 ${fmt(vat)}`,
          ok: s === vat,
          diff: s - vat,
        });
      }
    }
  } else if (type === 'purchase_order') {
    if (main) {
      const amtCol = main.header.findIndex((h) => /금액/.test(h));
      if (amtCol >= 0) {
        const s = columnSum(main, amtCol);
        const supply = get('공급가액 합계');
        out.push({
          label: '행 금액 합계 = 공급가액 합계',
          detail: `${main.rows.length}행 합 ${fmt(s)}${supply != null ? ' / 표기 ' + fmt(supply) : ''}`,
          ok: supply == null ? null : s === supply,
          diff: supply == null ? null : s - supply,
        });
      }
    }
    const supply = get('공급가액 합계');
    const ship = get('배송비');
    const vat = get('부가세');
    const total = get('총 주문금액');
    if (supply != null && vat != null && total != null) {
      const base = supply + (ship || 0);
      out.push({
        label: '공급가액 + 배송비 + 부가세 = 총액',
        detail: `${fmt(base)} + ${fmt(vat)} = ${fmt(total)}`,
        ok: base + vat === total,
        diff: total - (base + vat),
      });
      out.push({
        label: '부가세 = 과세표준 × 10%',
        detail: `${fmt(base)} × 10% = ${fmt(vat)}`,
        ok: Math.round(base * 0.1) === vat,
        diff: vat - Math.round(base * 0.1),
      });
    }
  } else if (type === 'lab') {
    tables.forEach((t, idx) => {
      t.numericCols.forEach((k) => {
        const vals = t.rows.map((r) => toNumber(r[k])).filter((v) => v !== null);
        if (vals.length < 2) return;
        const min = Math.min(...vals);
        const max = Math.max(...vals);
        const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
        out.push({
          label: `표${idx + 1} · ${t.header[k]} 분포`,
          detail: `n=${vals.length} · 최소 ${min} · 평균 ${avg.toFixed(2)} · 최대 ${max}`,
          ok: null,
        });
      });
    });
  } else if (type === 'bibliography') {
    const bt = tables.find((t) => t.header.some((h) => /DOI/i.test(h)));
    if (bt) {
      const doiCol = bt.header.findIndex((h) => /DOI/i.test(h));
      const dois = bt.rows.map((r) => r[doiCol]).filter((d) => d && d !== '-');
      const bad = dois.filter((d) => !PATTERNS.doi.test(d));
      const dup = dois.filter((d, i) => dois.indexOf(d) !== i);
      out.push({
        label: 'DOI 형식 검사',
        detail: `${dois.length}건 중 형식 오류 ${bad.length}건`,
        ok: bad.length === 0,
      });
      out.push({
        label: '중복 문헌 검사',
        detail: dup.length ? `중복 ${dup.length}건: ${dup[0]}` : '중복 없음',
        ok: dup.length === 0,
      });
    }
  }
  return out;
}

function fmt(n) {
  if (n == null) return '-';
  return Number(n).toLocaleString('ko-KR');
}

/* ------------------------------------------------------------------ 전체 실행 */
export function analyze(pages) {
  const t0 = performance.now();
  const perPage = pages.map((p) => {
    const lines = buildLines(p);
    const tables = detectTables(lines, p.width);
    return { ...p, lines, tables };
  });
  const allLines = perPage.flatMap((p) => p.lines);
  const rawTables = perPage.flatMap((p) => p.tables);
  const tables = mergeTables(rawTables);
  const fullText = allLines.map((l) => l.text).join('\n');
  const type = detectType(fullText, tables);
  const fields = fieldsFor(type, allLines, tables, fullText);
  const checks = reconcile(type, fields, tables);
  const ms = performance.now() - t0;

  const stats = {
    pages: pages.length,
    items: pages.reduce((a, p) => a + p.items.length, 0),
    chars: fullText.replace(/\s/g, '').length,
    lines: allLines.length,
    tables: tables.length,
    rows: tables.reduce((a, t) => a + t.rows.length, 0),
    ms: Math.round(ms),
  };
  const decided = fields.filter((f) => f.confidence >= 0.9).length;
  const review = fields.filter((f) => f.confidence > 0 && f.confidence < 0.9).length;
  const missing = fields.filter((f) => !f.confidence).length;
  return {
    type,
    typeName: TYPE_NAME[type] || TYPE_NAME.generic,
    fields,
    tables,
    checks,
    stats,
    confidenceSummary: { decided, review, missing, total: fields.length },
    fullText,
  };
}

/* --------------------------------------------------------- 텍스트 모드 파싱 */
export function parseDelimited(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
  if (!lines.length) return { tables: [], type: 'generic' };
  const delim = ['\t', '|', ';', ','].find((d) => lines[0].split(d).length >= 3) || /\s{2,}/;
  const split = (l) => (delim instanceof RegExp ? l.split(delim) : l.split(delim)).map((c) => c.trim().replace(/^"|"$/g, ''));
  const grid = lines.map(split);
  const width = Math.max(...grid.map((r) => r.length));
  const header = grid[0].concat(new Array(width - grid[0].length).fill(''));
  const rows = grid.slice(1).map((r) => r.concat(new Array(width - r.length).fill('')));
  const numericCols = [];
  header.forEach((h, k) => {
    const vals = rows.map((r) => r[k]).filter((v) => v !== '');
    if (vals.length && vals.filter(isNumCell).length / vals.length >= 0.7) numericCols.push(k);
  });
  return {
    type: 'generic',
    tables: [{ header, rows, summary: [], widths: header.map(() => 120), numericCols, moneyCols: [], rowCount: rows.length }],
    stats: { rows: rows.length, cols: width },
  };
}
