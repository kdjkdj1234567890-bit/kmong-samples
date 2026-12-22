/* WoodCut Calc — 합판 2D 재단 최적화(Guillotine Nesting) & 견적 검증 엔진
   브라우저와 QuickJS 양쪽에서 동작하는 순수 로직 (서버 전송 없음)

   기준 (2026-12 참고값 · 지역·시점·거래처에 따라 달라짐)
   · 시트 프리셋(mm): 1220×2440(4×8 표준) · 1220×1830 · 910×1820 · 직접 입력
   · 톱날 두께(kerf): 기본 3.2mm — 부재를 놓을 때마다 톱날 띠만큼 잘려 나감
   · 트리밍(가장자리 여유): 기본 10mm — 시트 사방에서 사용하지 않는 띠
     사용영역 = (시트 가로 − 2×트리밍) × (시트 세로 − 2×트리밍)
   · 2D 길로틴 배치: 자유 직사각형 목록에 부재를 넣고 남는 공간을 두 조각으로 분할.
     휴리스틱 BSSF(남는 짧은 변 최소) · BAF(남는 면적 최소) · BLSF(남는 긴 변 최소),
     분할 방식 세로분할(fullH)·가로분할(fullW), 정렬 면적순·긴 변순을 조합한
     8개 후보를 모두 계산해 (1) 시트 수 최소 → (2) 재사용 자투리 면적 최대 →
     (3) 절단날 손실 최소 순으로 채택
   · 회전: 부재별 '회전 허용'이 false면(결 방향 고정) 가로→시트 가로, 세로→시트 세로로
     고정하고 절대 회전하지 않음
   · 재사용 자투리: 남은 자유 사각형 중 가로·세로 모두 100mm 이상인 것
   · 재단 로스율 = (총 시트 면적 − 사용 면적) ÷ 총 시트 면적
     = (자투리 + 절단날 손실 + 트리밍) ÷ 총 시트 면적
   · 비용: 합판 자재비 = 시트 수 × 시트 단가(기본 32,000원/장, 1220×2440)
     가공비 = 절단 1회당(기본 1,000원) 또는 시트 1장당
     엣지밴딩 = 부재 4면 둘레 합(m) × 원/m(기본 1,500원/m, 0이면 미적용)
     예상 원가 = 자재비 + 가공비 + 엣지밴딩
   · 견적 판정: 예상 원가 대비 −5% 초과 +8% 이하 적정 · +8% 초과 +15% 이하 주의 ·
     +15% 초과 과다청구 의심 · −5% 미만 주의(과소 견적 의심)
   · 재단 로스율 25% 초과는 주의(로스율 높음), 35% 초과는 강조

   숫자는 화면 표시에서 반올림하고, 금액은 '원' 단위 정수로 반올림한다. */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WCC = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';
  var EPS = 1e-6;

  /* ── 유틸 ── */
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v == null) return 0;
    var s = String(v).replace(/[^0-9+\-.]/g, '');
    if (s === '' || s === '-' || s === '+' || s === '.') return 0;
    var n = Number(s);
    return isFinite(n) ? n : 0;
  }
  function max0(v) { return Math.max(0, num(v)); }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function round(v) { return Math.round(v + (v >= 0 ? 1e-9 : -1e-9)); }
  function round1(v) { return Math.round((v + (v >= 0 ? 1e-9 : -1e-9)) * 10) / 10; }
  function round2(v) { return Math.round((v + (v >= 0 ? 1e-9 : -1e-9)) * 100) / 100; }
  function round3(v) { return Math.round((v + (v >= 0 ? 1e-9 : -1e-9)) * 1000) / 1000; }
  function fmt(v) {
    var n = Math.round(Number(v) || 0);
    var s = String(Math.abs(n)).replace(/\B(?=(?:\d{3})+(?!\d))/g, ',');
    return (n < 0 ? '-' : '') + s;
  }
  function fmtDec(v, d) {
    var n = Number(v);
    if (!isFinite(n)) return '—';
    var f = n.toFixed(d == null ? 1 : d);
    var parts = f.split('.');
    parts[0] = parts[0].replace(/\B(?=(?:\d{3})+(?!\d))/g, ',');
    return parts.join('.');
  }
  function signed(v) { return (v > 0 ? '+' : '') + fmt(v); }
  function pct(v, d) {
    if (v == null || !isFinite(v)) return '—';
    return (v * 100).toFixed(d == null ? 1 : d) + '%';
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function csvCell(s) {
    var t = String(s == null ? '' : s);
    if (/[",\n]/.test(t)) return '"' + t.replace(/"/g, '""') + '"';
    return t;
  }
  function m2(mm2) { return mm2 / 1000000; }

  /* ── 시트·기준값 ── */
  var SHEET_PRESETS = [
    { id: '1220x2440', label: '1220×2440 (4×8)', widthMm: 1220, heightMm: 2440, refPrice: 32000, desc: '4×8 합판·MDF 표준' },
    { id: '1220x1830', label: '1220×1830', widthMm: 1220, heightMm: 1830, refPrice: 24000, desc: '4×6' },
    { id: '910x1820', label: '910×1820', widthMm: 910, heightMm: 1820, refPrice: 18000, desc: '3×6' },
    { id: 'custom', label: '직접 입력 (mm)', widthMm: 0, heightMm: 0, refPrice: 0, desc: '가로×세로 직접 입력' }
  ];
  var SHEET_MAP = {};
  SHEET_PRESETS.forEach(function (s) { SHEET_MAP[s.id] = s; });

  var CUT_FEE_MODES = [
    { id: 'perCut', label: '절단 1회당 (원)' },
    { id: 'perSheet', label: '시트 1장당 (원)' }
  ];
  var CUT_FEE_MODE_MAP = {};
  CUT_FEE_MODES.forEach(function (m) { CUT_FEE_MODE_MAP[m.id] = m; });

  var DEFAULT_KERF_MM = 3.2;
  var DEFAULT_TRIM_MM = 10;
  var DEFAULT_UNIT_PRICE = 32000;
  var DEFAULT_CUT_FEE = 1000;
  var DEFAULT_EDGE_PRICE = 1500;

  var WASTE_WARN_RATE = 0.25;
  var WASTE_HIGH_RATE = 0.35;
  var QUOTE_OK_LOW = -0.05;
  var QUOTE_OK_HIGH = 0.08;
  var QUOTE_WARN_HIGH = 0.15;
  var OFFCUT_MIN_MM = 100;
  var MAX_INSTANCES = 400;

  var HEURISTICS = [
    { id: 'BSSF', label: 'BSSF', desc: 'Best Short Side Fit — 남는 짧은 변이 가장 작은 자리' },
    { id: 'BAF', label: 'BAF', desc: 'Best Area Fit — 남는 면적이 가장 작은 자리' },
    { id: 'BLSF', label: 'BLSF', desc: 'Best Long Side Fit — 남는 긴 변이 가장 작은 자리' }
  ];
  var HEURISTIC_MAP = {};
  HEURISTICS.forEach(function (h) { HEURISTIC_MAP[h.id] = h; });

  var SPLITS = [
    { id: 'fullH', label: '세로분할' },
    { id: 'fullW', label: '가로분할' }
  ];
  var SPLIT_MAP = {};
  SPLITS.forEach(function (s) { SPLIT_MAP[s.id] = s; });

  /* 8개 후보: 휴리스틱 3종 × 분할 2종 + 정렬(긴 변순) 2종 */
  var CANDIDATES = [
    { id: 'BSSF-A', heuristic: 'BSSF', split: 'fullH', sort: 'area', label: 'BSSF · 세로분할' },
    { id: 'BSSF-B', heuristic: 'BSSF', split: 'fullW', sort: 'area', label: 'BSSF · 가로분할' },
    { id: 'BAF-A', heuristic: 'BAF', split: 'fullH', sort: 'area', label: 'BAF · 세로분할' },
    { id: 'BAF-B', heuristic: 'BAF', split: 'fullW', sort: 'area', label: 'BAF · 가로분할' },
    { id: 'BLSF-A', heuristic: 'BLSF', split: 'fullH', sort: 'area', label: 'BLSF · 세로분할' },
    { id: 'BLSF-B', heuristic: 'BLSF', split: 'fullW', sort: 'area', label: 'BLSF · 가로분할' },
    { id: 'BSSF-B-max', heuristic: 'BSSF', split: 'fullW', sort: 'max', label: 'BSSF · 가로분할 · 긴 변순' },
    { id: 'BAF-B-max', heuristic: 'BAF', split: 'fullW', sort: 'max', label: 'BAF · 가로분할 · 긴 변순' }
  ];

  /* ── 프리셋 3종 ── */
  var PRESETS = [
    {
      id: 'shelf-ok', label: '적정 견적', sub: '책장·수납장 2장 재단',
      note: '1220×2440 합판 2장으로 옆판·선반·칸막이·문판을 재단합니다. 옆판은 결 방향 고정(회전 불가)으로 배치하고, 업체 견적 138,000원이 예상 원가의 적정 범위(−5%~+8%) 안에 듭니다',
      sheet: {
        presetId: '1220x2440', customW: 1220, customH: 2440, kerfMm: 3.2, trimMm: 10,
        unitPrice: 32000, cutFeeMode: 'perCut', cutFee: 1000, edgeBandPricePerM: 1500, quote: 138000
      },
      parts: [
        { name: '옆판', wMm: 500, hMm: 1800, qty: 2, rotatable: false },
        { name: '선반', wMm: 1160, hMm: 450, qty: 4, rotatable: true },
        { name: '칸막이', wMm: 500, hMm: 600, qty: 2, rotatable: true },
        { name: '문판', wMm: 450, hMm: 300, qty: 4, rotatable: true }
      ]
    },
    {
      id: 'waste-warn', label: '주의 — 로스율 높음', sub: '큰 판재 위주 · 자투리 과다',
      note: '2100×700mm 큰 판재 2장은 사용영역(1200×2420mm)에 한 장씩만 들어가 시트 2장에 로스율 38.5%가 됩니다. 업체 견적 102,000원은 적정 범위 안이지만 재단 로스율이 권장 25%를 넘어 종합 판정은 주의입니다',
      sheet: {
        presetId: '1220x2440', customW: 1220, customH: 2440, kerfMm: 3.2, trimMm: 10,
        unitPrice: 32000, cutFeeMode: 'perCut', cutFee: 1000, edgeBandPricePerM: 1500, quote: 102000
      },
      parts: [
        { name: '대형 상판', wMm: 700, hMm: 2100, qty: 2, rotatable: false },
        { name: '선반', wMm: 900, hMm: 400, qty: 2, rotatable: true }
      ]
    },
    {
      id: 'overquote', label: '과다청구 의심', sub: '견적서 금액 부풀림',
      note: '책상 상판·측판을 1220×2440 합판으로 재단하고 트리밍·kerf·가공비·엣지밴딩을 모두 넣어 예상 원가를 뽑습니다. 업체 견적이 과다청구 기준(+15%)을 넘으면 과다청구 의심으로 판정합니다',
      sheet: {
        presetId: '1220x2440', customW: 1220, customH: 2440, kerfMm: 3.2, trimMm: 10,
        unitPrice: 32000, cutFeeMode: 'perCut', cutFee: 1000, edgeBandPricePerM: 1500, quote: 84000
      },
      parts: [
        { name: '책상 상판', wMm: 1200, hMm: 700, qty: 1, rotatable: true },
        { name: '책상 측판', wMm: 680, hMm: 550, qty: 2, rotatable: false },
        { name: '서랍 전판', wMm: 600, hMm: 180, qty: 4, rotatable: true }
      ]
    }
  ];

  function presetById(id) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) return PRESETS[i];
    return null;
  }
  function presetInput(id) {
    var p = presetById(id);
    if (!p) return null;
    function clone(o) { return JSON.parse(JSON.stringify(o)); }
    return { preset: id, sheet: clone(p.sheet), parts: clone(p.parts) };
  }

  /* ── 정규화 ── */
  function normalizeSheet(s) {
    s = s || {};
    var presetId = SHEET_MAP[s.presetId] ? s.presetId : '1220x2440';
    var preset = SHEET_MAP[presetId];
    var adjust = [];

    var customW = num(s.customW);
    var customH = num(s.customH);
    var widthMm = presetId === 'custom' ? customW : preset.widthMm;
    var heightMm = presetId === 'custom' ? customH : preset.heightMm;

    var kerfRaw = (s.kerfMm === '' || s.kerfMm == null) ? DEFAULT_KERF_MM : num(s.kerfMm);
    var trimRaw = (s.trimMm === '' || s.trimMm == null) ? DEFAULT_TRIM_MM : num(s.trimMm);
    var priceRaw = (s.unitPrice === '' || s.unitPrice == null) ? DEFAULT_UNIT_PRICE : num(s.unitPrice);
    var cutFeeRaw = (s.cutFee === '' || s.cutFee == null) ? DEFAULT_CUT_FEE : num(s.cutFee);
    var edgeRaw = (s.edgeBandPricePerM === '' || s.edgeBandPricePerM == null) ? DEFAULT_EDGE_PRICE : num(s.edgeBandPricePerM);
    var quoteRaw = num(s.quote);
    var cutFeeMode = s.cutFeeMode === 'perSheet' ? 'perSheet' : 'perCut';

    var kerf = Math.max(0, kerfRaw);
    var trim = Math.max(0, trimRaw);
    var price = Math.max(0, priceRaw);
    var cutFee = Math.max(0, cutFeeRaw);
    var edgePrice = Math.max(0, edgeRaw);
    var quote = Math.max(0, quoteRaw);

    if (kerfRaw < 0) adjust.push({ key: 'kerf-adjust', level: 'warn', text: '절단날 손실(kerf)이 음수라 0mm로 보정했습니다', detail: '입력 ' + kerfRaw + 'mm → 0mm' });
    if (trimRaw < 0) adjust.push({ key: 'trim-adjust', level: 'warn', text: '트리밍(가장자리 여유)이 음수라 0mm로 보정했습니다', detail: '입력 ' + trimRaw + 'mm → 0mm' });
    if (priceRaw < 0) adjust.push({ key: 'price-adjust', level: 'warn', text: '시트 단가가 음수라 0원으로 보정했습니다', detail: '입력 ' + priceRaw + '원 → 0원' });
    if (cutFeeRaw < 0) adjust.push({ key: 'cutfee-adjust', level: 'warn', text: '가공비가 음수라 0원으로 보정했습니다', detail: '입력 ' + cutFeeRaw + '원 → 0원' });
    if (edgeRaw < 0) adjust.push({ key: 'edge-adjust', level: 'warn', text: '엣지밴딩 단가가 음수라 0원/m으로 보정했습니다', detail: '입력 ' + edgeRaw + '원/m → 0원/m' });
    if (quoteRaw < 0) adjust.push({ key: 'quote-adjust', level: 'warn', text: '업체 견적 금액이 음수라 0원(미입력)으로 보정했습니다', detail: '입력 ' + quoteRaw + '원 → 0원' });

    return {
      presetId: presetId, presetLabel: preset.label, widthMm: widthMm, heightMm: heightMm,
      kerfMm: kerf, trimMm: trim, unitPrice: price, cutFeeMode: cutFeeMode, cutFee: cutFee,
      edgeBandPricePerM: edgePrice, quote: quote, adjust: adjust
    };
  }

  function normalize(input) {
    input = input || {};
    var sheet = normalizeSheet(input.sheet || {});
    var rawParts = Array.isArray(input.parts) ? input.parts : [];
    var parts = [];
    rawParts.forEach(function (p, i) {
      p = p || {};
      var name = p.name == null ? '' : String(p.name).trim();
      var wRaw = p.wMm, hRaw = p.hMm, qRaw = p.qty;
      var blankField = function (v) { return v === '' || v == null; };
      var blank = name === '' && blankField(wRaw) && blankField(hRaw) && blankField(qRaw);
      if (blank) return;
      parts.push({
        index: i, name: name, wMm: num(wRaw), hMm: num(hRaw), qtyRaw: num(qRaw),
        rotatable: p.rotatable === false ? false : true
      });
    });
    return { preset: input.preset || null, today: input.today || todayISO(), sheet: sheet, parts: parts };
  }

  /* ── 시트 사용영역 ── */
  function resolveSheet(sh) {
    var w = sh.widthMm, h = sh.heightMm;
    var usableW = w - 2 * sh.trimMm;
    var usableH = h - 2 * sh.trimMm;
    var valid = w > 0 && h > 0 && usableW > 0 && usableH > 0;
    var sheetArea = Math.max(0, w) * Math.max(0, h);
    var usableArea = valid ? usableW * usableH : 0;
    var label = sh.presetId === 'custom' ? ('직접 입력 ' + fmt(w) + '×' + fmt(h)) : sh.presetLabel;
    return {
      valid: valid, label: label,
      widthMm: w, heightMm: h, trimMm: sh.trimMm, kerfMm: sh.kerfMm,
      usableW: valid ? usableW : 0, usableH: valid ? usableH : 0,
      usableX: valid ? sh.trimMm : 0, usableY: valid ? sh.trimMm : 0,
      sheetArea: sheetArea, usableArea: usableArea, trimArea: Math.max(0, sheetArea - usableArea)
    };
  }

  /* ── 배치 점수 ── */
  function scorePlacement(heuristic, fw, fh, pw, ph, kerf) {
    var lw = Math.max(0, fw - pw - kerf);
    var lh = Math.max(0, fh - ph - kerf);
    if (heuristic === 'BAF') return [fw * fh - pw * ph, Math.min(lw, lh)];
    if (heuristic === 'BLSF') return [Math.max(lw, lh), Math.min(lw, lh)];
    return [Math.min(lw, lh), Math.max(lw, lh)];
  }

  function sortInstances(instances, sort) {
    var list = instances.slice();
    list.sort(function (a, b) {
      if (sort === 'max') {
        var d1 = Math.max(b.w, b.h) - Math.max(a.w, a.h);
        if (Math.abs(d1) > EPS) return d1;
      }
      var d2 = b.w * b.h - a.w * a.h;
      if (Math.abs(d2) > EPS) return d2;
      var d3 = Math.max(b.w, b.h) - Math.max(a.w, a.h);
      if (Math.abs(d3) > EPS) return d3;
      return (a.partIndex - b.partIndex) || (a.inst - b.inst);
    });
    return list;
  }

  /* ── 길로틴 배치 1개 후보 ── */
  function packCandidate(instances, rect, kerf, cand) {
    var list = sortInstances(instances, cand.sort);
    var bins = [];
    var ok = true;

    for (var ii = 0; ii < list.length; ii++) {
      var it = list[ii];
      var best = null;
      for (var bi = 0; bi < bins.length; bi++) {
        var bin = bins[bi];
        for (var fi = 0; fi < bin.free.length; fi++) {
          var f = bin.free[fi];
          var orients = [];
          if (it.rotatable && Math.abs(it.w - it.h) > EPS) {
            orients.push({ pw: it.w, ph: it.h, rot: false });
            orients.push({ pw: it.h, ph: it.w, rot: true });
          } else {
            orients.push({ pw: it.w, ph: it.h, rot: false });
          }
          for (var oi = 0; oi < orients.length; oi++) {
            var o = orients[oi];
            if (o.pw > f.w + EPS || o.ph > f.h + EPS) continue;
            var sc = scorePlacement(cand.heuristic, f.w, f.h, o.pw, o.ph, kerf);
            var c = { bi: bi, fi: fi, pw: o.pw, ph: o.ph, rot: o.rot, s0: sc[0], s1: sc[1] };
            if (isBetterPlacement(c, best)) best = c;
          }
        }
      }
      if (!best) {
        /* 새 시트 열기 */
        var nb = { free: [{ x: rect.x, y: rect.y, w: rect.w, h: rect.h }], placements: [], kerfArea: 0, cutCount: 0 };
        bins.push(nb);
        var pw0 = it.w, ph0 = it.h, rot0 = false;
        if (!(pw0 <= rect.w + EPS && ph0 <= rect.h + EPS)) {
          if (it.rotatable && it.h <= rect.w + EPS && it.w <= rect.h + EPS) {
            pw0 = it.h; ph0 = it.w; rot0 = true;
          } else { ok = false; continue; }
        }
        best = { bi: bins.length - 1, fi: 0, pw: pw0, ph: ph0, rot: rot0 };
      }
      placeItem(bins[best.bi], best, it, kerf, cand.split);
    }

    return finalizeBins(bins, rect, kerf, ok);
  }

  function isBetterPlacement(c, b) {
    if (!b) return true;
    if (c.s0 < b.s0 - 1e-7) return true;
    if (c.s0 > b.s0 + 1e-7) return false;
    if (c.s1 < b.s1 - 1e-7) return true;
    if (c.s1 > b.s1 + 1e-7) return false;
    if (c.bi !== b.bi) return c.bi < b.bi;
    if (c.fi !== b.fi) return c.fi < b.fi;
    if (c.rot !== b.rot) return c.rot === false;
    return false;
  }

  function placeItem(bin, best, it, kerf, split) {
    var fi = best.fi;
    var f = bin.free[fi];
    var pw = best.pw, ph = best.ph;
    var gapW = f.w - pw, gapH = f.h - ph;
    var cutX = gapW > kerf ? kerf : Math.max(0, gapW);
    var cutY = gapH > kerf ? kerf : Math.max(0, gapH);
    var rw = f.w - pw - cutX;
    var rh = f.h - ph - cutY;
    if (rw < 1e-9) rw = 0;
    if (rh < 1e-9) rh = 0;

    bin.free.splice(fi, 1);
    bin.placements.push({
      partIndex: it.partIndex, name: it.name, inst: it.inst,
      x: f.x, y: f.y, w: pw, h: ph,
      origW: it.w, origH: it.h, rotated: !!best.rot, rotatable: it.rotatable
    });

    var kerfHere, cuts = 0;
    if (split === 'fullW') {
      /* 가로 전폭 분할: 아래 조각이 자유 사각형 전체 가로를 유지 */
      if (rh > 0) { bin.free.push({ x: f.x, y: f.y + ph + cutY, w: f.w, h: rh }); cuts++; }
      if (rw > 0) { bin.free.push({ x: f.x + pw + cutX, y: f.y, w: rw, h: ph }); cuts++; }
      kerfHere = ph * cutX + f.w * cutY;
    } else {
      /* 세로 전고 분할: 오른쪽 조각이 자유 사각형 전체 세로를 유지 */
      if (rw > 0) { bin.free.push({ x: f.x + pw + cutX, y: f.y, w: rw, h: f.h }); cuts++; }
      if (rh > 0) { bin.free.push({ x: f.x, y: f.y + ph + cutY, w: pw, h: rh }); cuts++; }
      kerfHere = f.h * cutX + pw * cutY;
    }
    bin.kerfArea += kerfHere;
    bin.cutCount += cuts;
  }

  function finalizeBins(bins, rect, kerf, ok) {
    var out = [];
    for (var i = 0; i < bins.length; i++) {
      var b = bins[i];
      var usedArea = 0;
      for (var j = 0; j < b.placements.length; j++) usedArea += b.placements[j].w * b.placements[j].h;
      var offcuts = b.free.map(function (f) {
        var reusable = f.w >= OFFCUT_MIN_MM - EPS && f.h >= OFFCUT_MIN_MM - EPS;
        return { x: f.x, y: f.y, w: f.w, h: f.h, area: f.w * f.h, reusable: reusable };
      });
      var offcutArea = 0, reusableArea = 0, reusableCount = 0, largest = null;
      offcuts.forEach(function (o) {
        offcutArea += o.area;
        if (o.reusable) { reusableCount++; reusableArea += o.area; }
        if (!largest || o.area > largest.area + EPS) largest = { w: o.w, h: o.h, area: o.area, reusable: o.reusable };
      });
      out.push({
        no: i + 1, placements: b.placements, offcuts: offcuts,
        usedArea: usedArea, kerfArea: b.kerfArea, offcutArea: offcutArea,
        reusableOffcuts: offcuts.filter(function (o) { return o.reusable; }),
        reusableOffcutCount: reusableCount, reusableOffcutArea: reusableArea,
        largestOffcut: largest, cutCount: b.cutCount
      });
    }
    return { ok: ok, bins: out };
  }

  function summarizeLayout(packed, sheetInfo) {
    var bins = packed.bins;
    var sheetCount = bins.length;
    var used = 0, kerf = 0, offcut = 0, reusableArea = 0, reusableCount = 0, cuts = 0, largest = null;
    bins.forEach(function (b) {
      used += b.usedArea; kerf += b.kerfArea; offcut += b.offcutArea;
      reusableArea += b.reusableOffcutArea; reusableCount += b.reusableOffcutCount; cuts += b.cutCount;
      if (b.largestOffcut && b.largestOffcut.reusable) {
        if (!largest || b.largestOffcut.area > largest.area + EPS) {
          largest = { w: b.largestOffcut.w, h: b.largestOffcut.h, area: b.largestOffcut.area, sheetNo: b.no };
        }
      }
    });
    if (!largest) {
      bins.forEach(function (b) {
        if (b.largestOffcut && (!largest || b.largestOffcut.area > largest.area + EPS)) {
          largest = { w: b.largestOffcut.w, h: b.largestOffcut.h, area: b.largestOffcut.area, sheetNo: b.no };
        }
      });
    }
    var totalSheetArea = sheetCount * sheetInfo.sheetArea;
    var totalUsableArea = sheetCount * sheetInfo.usableArea;
    var trimArea = sheetCount * sheetInfo.trimArea;
    return {
      sheetCount: sheetCount, bins: bins,
      usedArea: used, kerfArea: kerf, offcutArea: offcut, trimArea: trimArea,
      reusableOffcutArea: reusableArea, reusableOffcutCount: reusableCount,
      largestOffcut: largest, cutCount: cuts,
      totalSheetArea: totalSheetArea, totalUsableArea: totalUsableArea
    };
  }

  /* ── 전체 재단 계산 ── */
  function computeLayout(inp, sheetInfo) {
    var sh = inp.sheet;
    var warnings = [];
    sh.adjust.forEach(function (a) { warnings.push(a); });

    var flags = {
      hasImpossible: false, impossibleCount: 0, wasteWarn: false, wasteHigh: false,
      grainLocked: false, grainLockedCount: 0, limitHit: false, sheetValid: sheetInfo.valid,
      freeRotBetter: false, invalidRows: 0
    };

    var emptyCut = {
      sheetValid: sheetInfo.valid, sheetLabel: sheetInfo.label, widthMm: sheetInfo.widthMm, heightMm: sheetInfo.heightMm,
      kerfMm: sh.kerfMm, trimMm: sh.trimMm, usableW: sheetInfo.usableW, usableH: sheetInfo.usableH,
      sheetArea: sheetInfo.sheetArea, usableArea: sheetInfo.usableArea,
      parts: [], invalidParts: [], impossible: [], piecesCount: 0, partsCount: 0,
      edgeBandM: 0, sheetCount: 0, totalSheetArea: 0, totalUsableArea: 0, usedArea: 0, kerfArea: 0,
      offcutArea: 0, trimArea: 0, reusableOffcutArea: 0, reusableOffcutCount: 0, largestOffcut: null,
      wasteArea: 0, wasteRate: 0, usableWasteRate: 0, kerfRate: 0, cutCount: 0,
      sheets: [], candidates: [], chosen: null, warnings: warnings, flags: flags,
      freeRotSheets: null, grainLockedParts: []
    };

    if (!sheetInfo.valid) {
      warnings.push({
        key: 'sheet-invalid', level: 'bad',
        text: '시트 사용영역이 0 이하입니다 — 시트 크기와 트리밍(가장자리 여유)을 확인하세요',
        detail: '시트 ' + fmt(sh.widthMm) + '×' + fmt(sh.heightMm) + 'mm · 트리밍 ' + fmtDec(sh.trimMm, 1) + 'mm(사방) → 사용영역 ' + fmt(sheetInfo.usableW) + '×' + fmt(sheetInfo.usableH) + 'mm'
      });
      return emptyCut;
    }

    /* 부재 정규화·검증 */
    var validParts = [], impossible = [], invalidParts = [], instances = [];
    inp.parts.forEach(function (p, idx) {
      var displayName = p.name || ('부재 ' + (p.index + 1));
      if (!(p.wMm > 0) || !(p.hMm > 0)) {
        flags.invalidRows++;
        invalidParts.push({ name: displayName, wMm: p.wMm, hMm: p.hMm, qty: p.qtyRaw });
        warnings.push({
          key: 'part-invalid', level: 'warn',
          text: '"' + displayName + '" — 가로·세로가 0 이하라 계산에서 제외했습니다',
          detail: '가로 ' + fmtDec(p.wMm, 1) + 'mm · 세로 ' + fmtDec(p.hMm, 1) + 'mm · 수량 ' + fmtDec(p.qtyRaw, 1)
        });
        return;
      }
      if (!(p.qtyRaw > 0)) {
        flags.invalidRows++;
        invalidParts.push({ name: displayName, wMm: p.wMm, hMm: p.hMm, qty: p.qtyRaw });
        warnings.push({
          key: 'part-invalid', level: 'warn',
          text: '"' + displayName + '" — 수량이 0 이하라 계산에서 제외했습니다',
          detail: fmt(p.wMm) + '×' + fmt(p.hMm) + 'mm · 수량 ' + fmtDec(p.qtyRaw, 1)
        });
        return;
      }
      var qty = Math.floor(p.qtyRaw + 1e-9);
      if (qty < 1) qty = 1;
      if (Math.abs(p.qtyRaw - qty) > 1e-9) {
        warnings.push({
          key: 'qty-floor', level: 'warn',
          text: '"' + displayName + '" 수량 ' + fmtDec(p.qtyRaw, 2) + '를 ' + qty + '개로 ' + (p.qtyRaw > qty ? '내림' : '올림') + '했습니다',
          detail: '수량은 정수 개로 계산합니다'
        });
      }
      if (!p.rotatable) flags.grainLocked = true;

      var fitsNormal = p.wMm <= sheetInfo.usableW + EPS && p.hMm <= sheetInfo.usableH + EPS;
      var fitsRot = p.rotatable && (p.hMm <= sheetInfo.usableW + EPS && p.wMm <= sheetInfo.usableH + EPS);
      if (!fitsNormal && !fitsRot) {
        var grainOnly = !p.rotatable && (p.hMm <= sheetInfo.usableW + EPS && p.wMm <= sheetInfo.usableH + EPS);
        if (grainOnly) {
          warnings.push({
            key: 'part-grain', level: 'bad',
            text: '재단 불가 (결 방향 고정) — "' + displayName + '" ' + fmt(p.wMm) + '×' + fmt(p.hMm) + 'mm × ' + qty + '개',
            detail: '회전하면 들어가지만 결 방향 고정이라 회전할 수 없습니다 — 회전 허용을 켜거나 부재를 분할하세요 (사용영역 ' + fmtDec(sheetInfo.usableW, 1) + '×' + fmtDec(sheetInfo.usableH, 1) + 'mm)'
          });
          impossible.push({ name: displayName, wMm: p.wMm, hMm: p.hMm, qty: qty, reason: 'grain' });
        } else {
          warnings.push({
            key: 'part-oversize', level: 'bad',
            text: '재단 불가 — "' + displayName + '" ' + fmt(p.wMm) + '×' + fmt(p.hMm) + 'mm × ' + qty + '개',
            detail: '사용영역 ' + fmtDec(sheetInfo.usableW, 1) + '×' + fmtDec(sheetInfo.usableH, 1) + 'mm를 넘습니다 — 시트를 키우거나 부재를 분할하세요'
          });
          impossible.push({ name: displayName, wMm: p.wMm, hMm: p.hMm, qty: qty, reason: 'oversize' });
        }
        return;
      }
      if (!p.rotatable) flags.grainLockedCount++;
      var part = { partIndex: validParts.length, name: displayName, wMm: p.wMm, hMm: p.hMm, qty: qty, rotatable: p.rotatable };
      validParts.push(part);
      for (var k = 0; k < qty; k++) {
        instances.push({ partIndex: part.partIndex, name: displayName, w: p.wMm, h: p.hMm, rotatable: p.rotatable, inst: k + 1 });
      }
    });

    if (instances.length > MAX_INSTANCES) {
      flags.limitHit = true;
      warnings.push({
        key: 'limit', level: 'warn',
        text: '부재 인스턴스가 ' + instances.length + '개라 앞 ' + MAX_INSTANCES + '개만 배치했습니다',
        detail: '수량이 많은 경우 나눠서 계산하세요'
      });
      instances = instances.slice(0, MAX_INSTANCES);
    }

    flags.hasImpossible = impossible.length > 0;
    flags.impossibleCount = impossible.length;

    if (!instances.length) {
      emptyCut.parts = validParts;
      emptyCut.invalidParts = invalidParts;
      emptyCut.impossible = impossible;
      emptyCut.warnings = warnings;
      emptyCut.flags = flags;
      return emptyCut;
    }

    var usableRect = { x: sheetInfo.usableX, y: sheetInfo.usableY, w: sheetInfo.usableW, h: sheetInfo.usableH };
    var candidates = [], bestIdx = -1, bestSum = null;
    for (var ci = 0; ci < CANDIDATES.length; ci++) {
      var cand = CANDIDATES[ci];
      var packed = packCandidate(instances, usableRect, sh.kerfMm, cand);
      var sum = summarizeLayout(packed, sheetInfo);
      candidates.push({
        id: cand.id, label: cand.label, heuristic: cand.heuristic, split: cand.split, sort: cand.sort,
        sheetCount: sum.sheetCount, reusableOffcutCount: sum.reusableOffcutCount,
        reusableOffcutArea: sum.reusableOffcutArea, kerfArea: sum.kerfArea, cutCount: sum.cutCount,
        largestOffcut: sum.largestOffcut, usedArea: sum.usedArea, chosen: false,
        summary: sum
      });
      if (isBetterLayout(cand, sum, bestSum)) {
        bestIdx = ci; bestSum = sum;
      }
    }
    candidates[bestIdx].chosen = true;
    var best = bestSum;
    var chosen = candidates[bestIdx];

    /* 전체 재사용 자투리 집계 */
    var reusableArea = 0, reusableCount = 0, largestAll = null, cuts = 0, kerf = 0;
    best.bins.forEach(function (b) {
      reusableArea += b.reusableOffcutArea; reusableCount += b.reusableOffcutCount; cuts += b.cutCount;
      kerf += b.kerfArea;
      if (b.largestOffcut) {
        if (!largestAll || b.largestOffcut.area > largestAll.area + EPS) {
          largestAll = { w: b.largestOffcut.w, h: b.largestOffcut.h, area: b.largestOffcut.area, sheetNo: b.no, reusable: b.largestOffcut.reusable };
        }
      }
    });

    /* 결 방향 고정이 시트 수를 늘렸는지 비교 */
    var lockedParts = validParts.filter(function (p) { return !p.rotatable; });
    var freeRotSheets = null;
    if (lockedParts.length > 0) {
      var freeInstances = [];
      validParts.forEach(function (p, pi) {
        for (var k2 = 0; k2 < p.qty; k2++) freeInstances.push({ partIndex: pi, name: p.name, w: p.wMm, h: p.hMm, rotatable: true, inst: k2 + 1 });
      });
      if (freeInstances.length > MAX_INSTANCES) freeInstances = freeInstances.slice(0, MAX_INSTANCES);
      var freeBest = null;
      for (var fc = 0; fc < CANDIDATES.length; fc++) {
        var pk = packCandidate(freeInstances, usableRect, sh.kerfMm, CANDIDATES[fc]);
        if (!freeBest || pk.bins.length < freeBest) freeBest = pk.bins.length;
      }
      freeRotSheets = freeBest;
      if (freeRotSheets !== null && freeRotSheets < best.sheetCount) flags.freeRotBetter = true;
    }

    var sheetCount = best.sheetCount;
    var totalSheetArea = sheetCount * sheetInfo.sheetArea;
    var usedArea = best.usedArea;
    var trimArea = sheetCount * sheetInfo.trimArea;
    var offcutArea = best.offcutArea;
    var wasteArea = totalSheetArea - usedArea;
    var wasteRate = totalSheetArea > 0 ? wasteArea / totalSheetArea : 0;
    var usableWasteRate = best.totalUsableArea > 0 ? (best.totalUsableArea - usedArea) / best.totalUsableArea : 0;

    /* 시트별 요약 */
    var sheets = best.bins.map(function (b) {
      var sheetTotal = sheetInfo.sheetArea;
      return {
        no: b.no, placements: b.placements, offcuts: b.offcuts, reusableOffcuts: b.reusableOffcuts,
        usedArea: b.usedArea, kerfArea: b.kerfArea, offcutArea: b.offcutArea, trimArea: sheetInfo.trimArea,
        reusableOffcutCount: b.reusableOffcutCount, reusableOffcutArea: b.reusableOffcutArea,
        largestOffcut: b.largestOffcut, cutCount: b.cutCount,
        usedPct: sheetTotal > 0 ? b.usedArea / sheetTotal : 0,
        usedPctUsable: sheetInfo.usableArea > 0 ? b.usedArea / sheetInfo.usableArea : 0,
        wasteArea: sheetTotal - b.usedArea, wasteRate: sheetTotal > 0 ? (sheetTotal - b.usedArea) / sheetTotal : 0
      };
    });

    /* 엣지밴딩 길이 = 배치된 부재의 4면 둘레 합 (원래 가로·세로 기준) */
    var edgeMm = 0;
    sheets.forEach(function (s) {
      s.placements.forEach(function (p) { edgeMm += 2 * (p.origW + p.origH); });
    });
    var edgeBandM = edgeMm / 1000;

    flags.wasteWarn = wasteRate > WASTE_WARN_RATE;
    flags.wasteHigh = wasteRate > WASTE_HIGH_RATE;

    var out = {
      sheetValid: true, sheetLabel: sheetInfo.label, widthMm: sheetInfo.widthMm, heightMm: sheetInfo.heightMm,
      kerfMm: sh.kerfMm, trimMm: sh.trimMm, usableW: sheetInfo.usableW, usableH: sheetInfo.usableH,
      sheetArea: sheetInfo.sheetArea, usableArea: sheetInfo.usableArea,
      parts: validParts, invalidParts: invalidParts, impossible: impossible,
      piecesCount: instances.length, partsCount: validParts.length,
      edgeBandM: round3(edgeBandM),
      sheetCount: sheetCount, totalSheetArea: totalSheetArea, totalUsableArea: best.totalUsableArea,
      usedArea: usedArea, kerfArea: kerf, offcutArea: offcutArea, trimArea: trimArea,
      reusableOffcutArea: reusableArea, reusableOffcutCount: reusableCount, largestOffcut: largestAll,
      wasteArea: wasteArea, wasteRate: wasteRate, usableWasteRate: usableWasteRate,
      kerfRate: totalSheetArea > 0 ? kerf / totalSheetArea : 0,
      cutCount: cuts,
      sheets: sheets, candidates: candidates, chosen: chosen,
      warnings: warnings, flags: flags,
      freeRotSheets: freeRotSheets, grainLockedParts: lockedParts
    };
    return out;
  }

  function isBetterLayout(cand, sum, bestSum) {
    if (!bestSum) return true;
    if (sum.sheetCount !== bestSum.sheetCount) return sum.sheetCount < bestSum.sheetCount;
    if (Math.abs(sum.reusableOffcutArea - bestSum.reusableOffcutArea) > 1e-3) return sum.reusableOffcutArea > bestSum.reusableOffcutArea;
    if (Math.abs(sum.kerfArea - bestSum.kerfArea) > 1e-3) return sum.kerfArea < bestSum.kerfArea;
    var la = sum.largestOffcut ? sum.largestOffcut.area : 0;
    var lb = bestSum.largestOffcut ? bestSum.largestOffcut.area : 0;
    if (Math.abs(la - lb) > 1e-3) return la > lb;
    return false;
  }

  /* ── 견적 판정 ── */
  function judgeQuote(expected, quote) {
    var range = {
      low: round(expected * (1 + QUOTE_OK_LOW)),
      high: round(expected * (1 + QUOTE_OK_HIGH)),
      warnHigh: round(expected * (1 + QUOTE_WARN_HIGH))
    };
    if (!(expected > 0)) {
      return {
        entered: false, amount: quote > 0 ? round(quote) : 0, diff: 0, diffPct: 0, level: 'none', label: '물량 없음',
        title: '부재를 입력하면 예상 원가와 견적 판정을 계산합니다',
        sub: '재단할 부재가 없으면 적정 범위를 만들 수 없습니다', range: range
      };
    }
    if (!(quote > 0)) {
      return {
        entered: false, amount: 0, diff: 0, diffPct: 0, level: 'none', label: '견적 미입력',
        title: '업체 견적을 넣으면 적정·주의·과다청구 의심을 판정합니다',
        sub: '예상 원가 ' + fmt(expected) + '원 · 적정 범위 ' + fmt(range.low) + '~' + fmt(range.high) + '원', range: range
      };
    }
    var diff = round(quote - expected);
    var ratio = diff / expected;
    var qRound = round(quote);
    var level, label, title, sub;
    if (qRound > range.warnHigh) {
      level = 'bad'; label = '과다청구 의심';
      title = '업체 견적이 예상 원가보다 ' + fmt(diff) + '원 (' + pct(ratio) + ') 높습니다';
      sub = '과다청구 의심 기준(상한 +' + pct(QUOTE_WARN_HIGH, 0) + ' = ' + fmt(range.warnHigh) + '원)을 넘었습니다 — 시트 단가·가공비·엣지밴딩 내역을 따져 보세요';
    } else if (qRound > range.high) {
      level = 'warn'; label = '주의';
      title = '업체 견적이 예상 원가보다 ' + fmt(diff) + '원 (' + pct(ratio) + ') 높습니다 — 추가금 협의 필요';
      sub = '주의 구간(+' + pct(QUOTE_OK_HIGH, 0) + '~+' + pct(QUOTE_WARN_HIGH, 0) + ')입니다 — 자재·가공·엣지밴딩 내역을 확인하세요';
    } else if (qRound < range.low) {
      level = 'warn'; label = '주의';
      title = '업체 견적이 예상 원가보다 ' + fmt(-diff) + '원 (' + pct(ratio) + ') 낮습니다';
      sub = '과소 견적·부재 누락 의심 — 나중에 추가 청구되지 않도록 견적 범위를 확인하세요';
    } else {
      level = 'ok'; label = '적정';
      title = '업체 견적 ' + fmt(quote) + '원 — 예상 원가 대비 ' + signed(diff) + '원 (' + pct(ratio) + ')';
      sub = '적정 범위 ' + fmt(range.low) + '~' + fmt(range.high) + '원 안입니다 — 자재비·가공비·엣지밴딩 내역이 견적서에 있는지 확인하세요';
    }
    return {
      entered: true, amount: round(quote), diff: diff, diffPct: ratio,
      level: level, label: label, title: title, sub: sub, range: range
    };
  }

  /* ── 종합 판정 ── */
  function overallVerdict(cut, cost, quote) {
    var q = quote;
    if (!cut.sheetValid) {
      return { level: 'none', label: '입력 대기', title: '시트 사용영역이 0 이하입니다', sub: '시트 크기와 트리밍(가장자리 여유)을 확인하세요', source: 'sheet' };
    }
    if (q.level === 'bad') return { level: 'bad', label: '과다청구 의심', title: q.title, sub: q.sub, source: 'quote' };
    if (cut.flags.impossibleCount > 0) {
      return {
        level: 'bad', label: '재단 불가',
        title: '사용영역을 넘는 부재가 ' + cut.flags.impossibleCount + '건 있습니다',
        sub: '시트를 키우거나 부재를 분할하세요 — 재단 전 확인 필요', source: 'cut'
      };
    }
    if (q.level === 'warn') return { level: 'warn', label: '주의', title: q.title, sub: q.sub, source: 'quote' };
    if (cut.flags.wasteWarn) {
      var title = '재단 로스율 ' + pct(cut.wasteRate) + ' — 로스율 높음' + (cut.flags.wasteHigh ? ' (' + pct(WASTE_HIGH_RATE, 0) + ' 초과)' : '');
      var sub = '권장 ' + pct(WASTE_WARN_RATE, 0) + ' 초과 · 시트 ' + cut.sheetCount + '장 · 사용 ' + fmtDec(m2(cut.usedArea), 2) + 'm² · 재사용 자투리 ' + cut.reusableOffcutCount + '개' +
        (cut.flags.freeRotBetter ? ' · 회전 허용 시 ' + cut.freeRotSheets + '장' : '') +
        (q.level === 'ok' ? ' · 견적은 적정' : ' · 견적 ' + q.label);
      return { level: 'warn', label: '주의', title: title, sub: sub, source: 'cut' };
    }
    if (q.level === 'ok') {
      if (cut.sheetCount > 0) {
        return {
          level: 'ok', label: '적정',
          title: q.title,
          sub: '적정 범위 안 · 시트 ' + cut.sheetCount + '장 · 로스율 ' + pct(cut.wasteRate) + ' · 재사용 자투리 ' + cut.reusableOffcutCount + '개', source: 'both'
        };
      }
      return { level: 'none', label: '입력 대기', title: '부재를 입력하세요', sub: q.title, source: 'cut' };
    }
    if (cut.sheetCount > 0) {
      return {
        level: 'none', label: '견적 미입력',
        title: '시트 ' + cut.sheetCount + '장 · 로스율 ' + pct(cut.wasteRate) + ' 계산 완료',
        sub: '업체 견적 금액을 넣으면 적정·주의·과다청구 의심을 판정합니다', source: 'none'
      };
    }
    return { level: 'none', label: '입력 대기', title: '재단할 부재를 입력하세요', sub: '프리셋을 고르거나 직접 입력하면 바로 계산합니다', source: 'none' };
  }

  /* ── 진단 결과 ── */
  function buildFindings(cut, cost, quote) {
    var out = [];
    cut.warnings.forEach(function (w) { out.push(w); });
    if (!cut.sheetValid) return out;

    if (cut.sheetCount > 0) {
      if (cut.flags.wasteWarn) {
        out.push({
          key: 'waste', level: 'warn',
          text: '재단 로스율 ' + pct(cut.wasteRate) + ' — 로스율 높음' + (cut.flags.wasteHigh ? ' (' + pct(WASTE_HIGH_RATE, 0) + ' 초과)' : ''),
          detail: '시트 ' + cut.sheetCount + '장 · 사용 ' + fmtDec(m2(cut.usedArea), 2) + 'm² · 자투리 ' + fmtDec(m2(cut.offcutArea), 2) + ' + 절단날 손실 ' + fmtDec(m2(cut.kerfArea), 2) + ' + 트리밍 ' + fmtDec(m2(cut.trimArea), 2) + 'm² (권장 ' + pct(WASTE_WARN_RATE, 0) + ' 이하)',
          amountText: pct(cut.wasteRate)
        });
      } else {
        out.push({
          key: 'waste', level: 'ok',
          text: '재단 로스율 ' + pct(cut.wasteRate) + ' — 양호 (권장 ' + pct(WASTE_WARN_RATE, 0) + ' 이하)',
          detail: '시트 ' + cut.sheetCount + '장 · 사용 ' + fmtDec(m2(cut.usedArea), 2) + 'm² · 자투리 ' + fmtDec(m2(cut.offcutArea), 2) + ' + 절단날 손실 ' + fmtDec(m2(cut.kerfArea), 2) + ' + 트리밍 ' + fmtDec(m2(cut.trimArea), 2) + 'm² · ' + cut.chosen.label + ' 채택'
        });
      }

      if (cut.reusableOffcutCount > 0 && cut.largestOffcut) {
        out.push({
          key: 'offcut', level: 'info',
          text: '재사용 가능 자투리 ' + cut.reusableOffcutCount + '개 — 최대 ' + fmt(cut.largestOffcut.w) + '×' + fmt(cut.largestOffcut.h) + 'mm (' + fmtDec(m2(cut.largestOffcut.area), 2) + 'm²)',
          detail: '가로·세로 ' + OFFCUT_MIN_MM + 'mm 이상 자투리만 셌습니다 · 재사용 자투리 합 ' + fmtDec(m2(cut.reusableOffcutArea), 2) + 'm² · 시트별 ' + cut.sheets.map(function (s) { return s.no + '번 ' + s.reusableOffcutCount + '개'; }).join(', '),
          amountText: cut.reusableOffcutCount + '개'
        });
      } else {
        out.push({
          key: 'offcut', level: 'info',
          text: '재사용 가능 자투리 없음 (' + OFFCUT_MIN_MM + '×' + OFFCUT_MIN_MM + 'mm 이상)',
          detail: '남은 자투리를 합 ' + fmtDec(m2(cut.offcutArea), 2) + 'm² — 모두 ' + OFFCUT_MIN_MM + 'mm 미만 조각입니다'
        });
      }

      out.push({
        key: 'kerf', level: 'info',
        text: '절단날 손실 ' + fmtDec(m2(cut.kerfArea), 2) + 'm² (' + pct(cut.kerfRate) + ') — kerf ' + fmtDec(cut.kerfMm, 1) + 'mm · 절단 ' + cut.cutCount + '회',
        detail: '부재마다 톱날 두께 ' + fmtDec(cut.kerfMm, 1) + 'mm 띠가 잘려 나갑니다 · 시트 ' + cut.sheetCount + '장 · 사용영역 ' + fmtDec(cut.usableW, 0) + '×' + fmtDec(cut.usableH, 0) + 'mm'
      });

      var others = cut.candidates.filter(function (c) { return !c.chosen; });
      while (others.length > 4) others.pop();
      out.push({
        key: 'algo', level: 'info',
        text: '배치 알고리즘 ' + cut.chosen.label + ' 채택 — 후보 ' + cut.candidates.length + '개 중 시트 ' + cut.sheetCount + '장',
        detail: cut.candidates.map(function (c) { return c.id + ' ' + c.sheetCount + '장'; }).join(' · ')
      });

      if (cut.flags.grainLocked) {
        if (cut.flags.freeRotBetter) {
          out.push({
            key: 'grain', level: 'warn',
            text: '결 방향 고정으로 시트 ' + (cut.sheetCount - cut.freeRotSheets) + '장 더 필요합니다',
            detail: '고정 부재 ' + cut.grainLockedParts.length + '종 · 회전을 허용하면 시트 ' + cut.freeRotSheets + '장으로 줄어듭니다 — 결 방향이 걸리지 않는 부재만 회전 허용을 켜 보세요',
            amountText: '+' + (cut.sheetCount - cut.freeRotSheets) + '장'
          });
        } else {
          out.push({
            key: 'grain', level: 'info',
            text: '결 방향 고정 부재 ' + cut.grainLockedParts.length + '종 — 회전 없이 배치했습니다',
            detail: cut.grainLockedParts.map(function (p) { return p.name + ' ' + fmt(p.wMm) + '×' + fmt(p.hMm) + 'mm'; }).join(' · ')
          });
        }
      }
    }

    if (quote.entered) {
      out.push({
        key: 'quote', level: quote.level === 'ok' ? 'ok' : (quote.level === 'bad' ? 'bad' : 'warn'),
        text: '업체 견적 ' + fmt(quote.amount) + '원 — 예상 원가 대비 ' + signed(quote.diff) + '원 (' + pct(quote.diffPct) + ')',
        detail: quote.title + ' · ' + quote.sub,
        amountText: signed(quote.diff) + '원'
      });
    } else if (cost.expected > 0) {
      out.push({
        key: 'quote', level: 'info',
        text: '업체 견적 미입력 — 예상 원가 ' + fmt(cost.expected) + '원',
        detail: '적정 범위 ' + fmt(quote.range.low) + '~' + fmt(quote.range.high) + '원 (예상 원가 −' + pct(-QUOTE_OK_LOW, 0) + '~+' + pct(QUOTE_OK_HIGH, 0) + ') · 견적서 금액을 넣으면 판정합니다'
      });
    }
    if (cut.sheetCount === 0 && cut.flags.impossibleCount === 0 && cut.invalidParts.length === 0) {
      out.push({ key: 'empty', level: 'info', text: '재단할 부재가 없습니다', detail: '부재명·가로(mm)·세로(mm)·수량을 넣으면 시트 배치·로스율·견적을 계산합니다' });
    }
    return out;
  }

  /* ── 전체 계산 ── */
  function compute(input) {
    var inp = normalize(input);
    var sheetInfo = resolveSheet(inp.sheet);
    var cut = computeLayout(inp, sheetInfo);
    var sh = inp.sheet;

    var materialCost = round(cut.sheetCount * sh.unitPrice);
    var cuttingCost = round(sh.cutFeeMode === 'perSheet' ? cut.sheetCount * sh.cutFee : cut.cutCount * sh.cutFee);
    var edgeBandCost = round(cut.edgeBandM * sh.edgeBandPricePerM);
    var expected = materialCost + cuttingCost + edgeBandCost;

    var cost = {
      unitPrice: sh.unitPrice, cutFeeMode: sh.cutFeeMode, cutFee: sh.cutFee, edgeBandPricePerM: sh.edgeBandPricePerM,
      materialCost: materialCost, cuttingCost: cuttingCost, edgeBandCost: edgeBandCost,
      edgeBandM: cut.edgeBandM, expected: expected
    };
    var quote = judgeQuote(expected, sh.quote);
    var verdict = overallVerdict(cut, cost, quote);
    var findings = buildFindings(cut, cost, quote);
    return { input: inp, sheetInfo: sheetInfo, cut: cut, cost: cost, quote: quote, verdict: verdict, findings: findings };
  }

  /* ── 요약 텍스트 ── */
  function summaryText(res) {
    var c = res.cut, cost = res.cost, q = res.quote, v = res.verdict;
    var lines = [];
    lines.push('[합판 재단·견적 요약 — WoodCut Calc] ' + (res.input && res.input.today ? res.input.today : todayISO()));
    lines.push('');
    lines.push('■ 시트·배치 (' + c.sheetLabel + ' · 사용영역 ' + fmt(c.usableW) + '×' + fmt(c.usableH) + 'mm · kerf ' + fmtDec(c.kerfMm, 1) + 'mm · 트리밍 ' + fmtDec(c.trimMm, 1) + 'mm)');
    if (c.sheetCount > 0) {
      lines.push('- 부재 ' + c.partsCount + '종 ' + c.piecesCount + '개 · 총 재단 면적 ' + fmtDec(m2(c.usedArea), 2) + 'm²');
      lines.push('- 필요 시트 ' + c.sheetCount + '장 · 총 시트 면적 ' + fmtDec(m2(c.totalSheetArea), 2) + 'm² · 재단 로스율 ' + pct(c.wasteRate) + ' (자투리 ' + fmtDec(m2(c.offcutArea), 2) + ' + 절단날 손실 ' + fmtDec(m2(c.kerfArea), 2) + ' + 트리밍 ' + fmtDec(m2(c.trimArea), 2) + 'm²)');
      lines.push('- 재사용 자투리 ' + c.reusableOffcutCount + '개' + (c.largestOffcut ? ' (최대 ' + fmt(c.largestOffcut.w) + '×' + fmt(c.largestOffcut.h) + 'mm · ' + fmtDec(m2(c.largestOffcut.area), 2) + 'm²)' : '') + ' · 절단 ' + c.cutCount + '회');
      lines.push('- 배치: ' + c.chosen.label + ' 채택 (' + c.candidates.map(function (x) { return x.id + ' ' + x.sheetCount + '장'; }).join(' / ') + ')');
      lines.push('- 시트별: ' + c.sheets.map(function (s) {
        return s.no + '번[' + s.placements.map(function (p) { return p.name + ' ' + fmt(p.w) + '×' + fmt(p.h) + (p.rotated ? '↻' : ''); }).join(' + ') + ' | 사용률 ' + pct(s.usedPct) + ' · 자투리 ' + s.offcuts.length + '개]';
      }).join(' '));
    } else {
      lines.push('- 재단 계산 없음 (부재 입력 필요' + (c.flags.hasImpossible ? ' · 재단 불가 부재 ' + c.flags.impossibleCount + '건' : '') + ')');
    }
    lines.push('');
    lines.push('■ 비용·견적');
    lines.push('- 합판 ' + c.sheetCount + '장 × ' + fmt(cost.unitPrice) + '원 = ' + fmt(cost.materialCost) + '원');
    lines.push('- 가공비 ' + (cost.cutFeeMode === 'perSheet' ? (c.sheetCount + '장 × ' + fmt(cost.cutFee) + '원') : ('절단 ' + c.cutCount + '회 × ' + fmt(cost.cutFee) + '원')) + ' = ' + fmt(cost.cuttingCost) + '원');
    lines.push('- 엣지밴딩 ' + fmtDec(cost.edgeBandM, 2) + 'm × ' + fmt(cost.edgeBandPricePerM) + '원/m = ' + fmt(cost.edgeBandCost) + '원');
    lines.push('- 예상 원가 합계 ' + fmt(cost.expected) + '원');
    if (q.entered) {
      lines.push('- 업체 견적 ' + fmt(q.amount) + '원 → 차이 ' + signed(q.diff) + '원 (' + pct(q.diffPct) + ') · 판정 ' + q.label);
    } else {
      lines.push('- 업체 견적 미입력 · 적정 범위 ' + fmt(q.range.low) + '~' + fmt(q.range.high) + '원');
    }
    lines.push('');
    lines.push('■ 종합 판정: ' + v.label + ' — ' + v.title);
    lines.push(v.sub);
    lines.push('');
    lines.push('※ 참고용 시뮬레이션 — 실제 재단·견적은 시트 상태, 시점·지역 단가, 업체 가공 조건에 따라 달라집니다');
    return lines.join('\n');
  }

  /* ── CSV ── */
  function csvText(res) {
    var c = res.cut, cost = res.cost, q = res.quote, v = res.verdict;
    var lines = [];
    lines.push(['구분', '항목', '수량', '단위', '단가(원)', '금액(원)', '비고'].map(csvCell).join(','));
    lines.push(['합판', '시트 ' + c.sheetLabel, c.sheetCount, '장', cost.unitPrice, cost.materialCost, '사용영역 ' + fmt(c.usableW) + '×' + fmt(c.usableH) + 'mm · kerf ' + fmtDec(c.kerfMm, 1) + 'mm · 트리밍 ' + fmtDec(c.trimMm, 1) + 'mm'].map(csvCell).join(','));
    c.parts.forEach(function (p) {
      lines.push(['합판', '부재 ' + p.name, p.qty, '개', '', '', fmt(p.wMm) + '×' + fmt(p.hMm) + 'mm × ' + p.qty + '개 = ' + fmtDec(m2(p.wMm * p.hMm * p.qty), 3) + 'm²' + (p.rotatable ? '' : ' · 회전 불가(결 고정)')].map(csvCell).join(','));
    });
    c.impossible.forEach(function (im) {
      lines.push(['합판', '재단 불가 ' + im.name, im.qty, '개', '', '', fmt(im.wMm) + '×' + fmt(im.hMm) + 'mm — ' + (im.reason === 'grain' ? '결 방향 고정으로 회전 불가' : '사용영역 초과 — 시트 연장 또는 부재 분할')].map(csvCell).join(','));
    });
    lines.push(['합판', '총 재단 면적', 1, 'm²', '', round2(m2(c.usedArea)), '부재 ' + c.partsCount + '종 ' + c.piecesCount + '개'].map(csvCell).join(','));
    lines.push(['합판', '필요 시트 (' + c.sheetLabel + ')', c.sheetCount, '장', cost.unitPrice, cost.materialCost, (c.chosen ? c.chosen.label : '배치 없음') + ' 채택 · 총 시트 면적 ' + fmtDec(m2(c.totalSheetArea), 2) + 'm² · 로스율 ' + pct(c.wasteRate)].map(csvCell).join(','));
    c.sheets.forEach(function (s) {
      lines.push(['합판', '시트 ' + s.no + '번 배치', s.placements.length, '개', '', round2(m2(s.usedArea)), s.placements.map(function (p) { return p.name + ' ' + fmt(p.w) + '×' + fmt(p.h) + (p.rotated ? '↻' : ''); }).join(' + ') + ' · 자투리 ' + s.offcuts.length + '개 · 절단 ' + s.cutCount + '회 · 사용률 ' + pct(s.usedPct)].map(csvCell).join(','));
    });
    lines.push(['합판', '재사용 자투리', c.reusableOffcutCount, '개', '', round2(m2(c.reusableOffcutArea)), (c.largestOffcut ? '최대 ' + fmt(c.largestOffcut.w) + '×' + fmt(c.largestOffcut.h) + 'mm (' + fmtDec(m2(c.largestOffcut.area), 2) + 'm²)' : '없음') + ' · ' + OFFCUT_MIN_MM + '×' + OFFCUT_MIN_MM + 'mm 이상'].map(csvCell).join(','));
    lines.push(['합판', '재단 로스율', 1, '%', '', (c.wasteRate * 100).toFixed(1), '자투리 ' + fmtDec(m2(c.offcutArea), 2) + ' + 절단날 손실 ' + fmtDec(m2(c.kerfArea), 2) + ' + 트리밍 ' + fmtDec(m2(c.trimArea), 2) + 'm²'].map(csvCell).join(','));
    lines.push(['합판', '절단날 손실(kerf)', 1, 'm²', '', round2(m2(c.kerfArea)), 'kerf ' + fmtDec(c.kerfMm, 1) + 'mm · 절단 ' + c.cutCount + '회 · ' + pct(c.kerfRate)].map(csvCell).join(','));
    lines.push(['비용', '합판 자재비', c.sheetCount, '장', cost.unitPrice, cost.materialCost, fmt(cost.unitPrice) + '원/장'].map(csvCell).join(','));
    lines.push(['비용', '가공비', cost.cutFeeMode === 'perSheet' ? c.sheetCount : c.cutCount, cost.cutFeeMode === 'perSheet' ? '장' : '회', cost.cutFee, cost.cuttingCost, cost.cutFeeMode === 'perSheet' ? '시트 1장당' : '절단 1회당'].map(csvCell).join(','));
    lines.push(['비용', '엣지밴딩', round2(cost.edgeBandM), 'm', cost.edgeBandPricePerM, cost.edgeBandCost, '부재 4면 둘레 합 × ' + fmt(cost.edgeBandPricePerM) + '원/m'].map(csvCell).join(','));
    lines.push(['합계', '총 예상 원가', 1, '식', '', cost.expected, '자재비 + 가공비 + 엣지밴딩'].map(csvCell).join(','));
    lines.push(['판정', '업체 견적', 1, '식', '', q.entered ? q.amount : '', q.entered ? (q.label + ' — ' + q.title) : '견적 미입력'].map(csvCell).join(','));
    lines.push(['판정', '예상 원가 대비 차이', 1, '식', '', q.entered ? q.diff : '', q.entered ? (signed(q.diff) + '원 · ' + pct(q.diffPct)) : '—'].map(csvCell).join(','));
    lines.push(['판정', '종합', 1, '식', '', '', v.label + ' — ' + v.title + ' · ' + v.sub].map(csvCell).join(','));
    return lines.join('\n');
  }

  return {
    VERSION: VERSION,
    SHEET_PRESETS: SHEET_PRESETS, SHEET_MAP: SHEET_MAP,
    CUT_FEE_MODES: CUT_FEE_MODES, CUT_FEE_MODE_MAP: CUT_FEE_MODE_MAP,
    HEURISTICS: HEURISTICS, HEURISTIC_MAP: HEURISTIC_MAP,
    SPLITS: SPLITS, SPLIT_MAP: SPLIT_MAP, CANDIDATES: CANDIDATES,
    DEFAULT_KERF_MM: DEFAULT_KERF_MM, DEFAULT_TRIM_MM: DEFAULT_TRIM_MM,
    DEFAULT_UNIT_PRICE: DEFAULT_UNIT_PRICE, DEFAULT_CUT_FEE: DEFAULT_CUT_FEE, DEFAULT_EDGE_PRICE: DEFAULT_EDGE_PRICE,
    WASTE_WARN_RATE: WASTE_WARN_RATE, WASTE_HIGH_RATE: WASTE_HIGH_RATE,
    QUOTE_OK_LOW: QUOTE_OK_LOW, QUOTE_OK_HIGH: QUOTE_OK_HIGH, QUOTE_WARN_HIGH: QUOTE_WARN_HIGH,
    OFFCUT_MIN_MM: OFFCUT_MIN_MM, MAX_INSTANCES: MAX_INSTANCES,
    PRESETS: PRESETS, presetById: presetById, presetInput: presetInput,
    num: num, max0: max0, clamp: clamp, round: round, round1: round1, round2: round2, round3: round3,
    fmt: fmt, fmtDec: fmtDec, signed: signed, pct: pct, todayISO: todayISO, csvCell: csvCell,
    normalizeSheet: normalizeSheet, normalize: normalize, resolveSheet: resolveSheet,
    packCandidate: packCandidate, computeLayout: computeLayout, judgeQuote: judgeQuote,
    overallVerdict: overallVerdict, buildFindings: buildFindings, compute: compute,
    summaryText: summaryText, csvText: csvText
  };
});
