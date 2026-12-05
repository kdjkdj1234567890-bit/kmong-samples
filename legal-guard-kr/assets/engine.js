/* 리걸가드 검사 엔진 — 입력 문구는 브라우저 밖으로 나가지 않음 */
window.LG = window.LG || {};

LG.engine = (function () {
  'use strict';

  var SEV_POINT = { red: 14, amber: 6 };
  var MAX_LINES = 4000;

  function splitLines(text) {
    var out = [];
    var raw = text.split(/\r?\n/);
    for (var i = 0; i < raw.length; i++) {
      var line = raw[i].trim();
      if (!line) continue;
      /* 한 줄에 여러 문장이 붙은 경우 마침표 기준으로 다시 나눔 */
      var parts = line.split(/(?<=[.?!])\s+/);
      for (var j = 0; j < parts.length; j++) {
        var p = parts[j].trim();
        if (p.length > 1) out.push(p);
      }
      if (out.length > MAX_LINES) break;
    }
    return out;
  }

  function firstHit(line, res) {
    for (var i = 0; i < res.length; i++) {
      var item = res[i];
      var rx = (item instanceof RegExp) ? item : item.re;
      var m = line.match(rx);
      if (m && numOk({ m: m }, (item instanceof RegExp) ? null : item.n)) {
        return { re: rx, m: m, n: (item instanceof RegExp) ? null : item.n };
      }
    }
    return null;
  }

  function anyHit(line, res) {
    for (var i = 0; i < (res || []).length; i++) {
      var item = res[i];
      var rx = (item instanceof RegExp) ? item : item.re;
      if (line.match(rx)) return true;
    }
    return false;
  }

  function numOk(hit, n) {
    if (!n) return true;
    var v = parseFloat(String(hit.m[n.i] || '').replace(/[^0-9.]/g, ''));
    if (isNaN(v)) return false;
    if (n.min != null && v < n.min) return false;
    if (n.max != null && v > n.max) return false;
    return true;
  }

  function clip(s, max) {
    s = s.trim();
    if (s.length <= max) return s;
    return s.slice(0, max - 1) + '…';
  }

  function scan(text, mode) {
    var lines = splitLines(text || '');
    var joined = lines.join('\n');
    var found = [];
    var greens = [];
    var seen = {};

    for (var i = 0; i < LG.patterns.length; i++) {
      var p = LG.patterns[i];
      if (p.m !== mode) continue;
      for (var k = 0; k < lines.length; k++) {
        if (p.skip && anyHit(lines[k], p.skip)) continue;
        var hit = firstHit(lines[k], p.re);
        if (!hit) continue;
        if (seen[p.id]) { seen[p.id].count++; break; }
        seen[p.id] = true;
        found.push({
          id: p.id, sev: p.sev, t: p.t, law: p.law, why: p.why, fix: p.fix, ask: p.ask,
          quote: clip(lines[k], 260),
          mark: (hit.m && hit.m[0]) ? hit.m[0] : '',
          line: k + 1, count: 1
        });
        break;
      }
    }

    for (var g = 0; g < LG.greens.length; g++) {
      var gr = LG.greens[g];
      if (gr.m !== mode) continue;
      if (firstHit(joined, gr.re)) greens.push({ id: gr.id, t: gr.t });
    }

    var missing = [];
    var list = (LG.missing[mode] || []);
    for (var mi = 0; mi < list.length; mi++) {
      var ok = true;
      for (var r = 0; r < list[mi].re.length; r++) {
        if (!list[mi].re[r].test(joined)) { ok = false; break; }
      }
      if (!ok) missing.push({ t: list[mi].t });
    }

    found.sort(function (a, b) {
      if (a.sev !== b.sev) return a.sev === 'red' ? -1 : 1;
      return a.line - b.line;
    });

    var red = found.filter(function (f) { return f.sev === 'red'; }).length;
    var amber = found.length - red;
    var score = Math.min(100, red * SEV_POINT.red + amber * SEV_POINT.amber);
    if (missing.length >= 4) score = Math.min(100, score + 6);

    var level, levelText;
    if (!lines.length) { level = 'none'; levelText = '검사 전'; score = 0; }
    else if (score < 20) { level = 'ok'; levelText = '초록 · 큰 독소조항은 안 보임'; }
    else if (score < 50) { level = 'warn'; levelText = '노랑 · 손볼 조항이 있음'; }
    else { level = 'bad'; levelText = '빨강 · 서명 전 고쳐야 함'; }

    return {
      mode: mode,
      lines: lines.length,
      chars: (text || '').length,
      found: found, greens: greens, missing: missing,
      red: red, amber: amber, green: greens.length,
      score: score, level: level, levelText: levelText
    };
  }

  /* 붙여넣은 계약서가 어느 모드인지 추정 */
  function detectMode(text) {
    var t = text || '';
    var s = {
      shop: 0, franchise: 0, service: 0
    };
    var K = {
      shop: [/임대인/, /임차인/, /보증금/, /차임/, /상가/, /점포/, /관리비/, /원상\s*복구/, /권리금/],
      franchise: [/가맹\s*본부/, /가맹\s*점/, /가맹금/, /정보\s*공개서/, /영업\s*지역/, /브랜드/, /본사/],
      service: [/용역/, /외주/, /발주자/, /수급인/, /산출물/, /검수/, /개발/, /업무\s*위탁/]
    };
    Object.keys(K).forEach(function (m) {
      for (var i = 0; i < K[m].length; i++) if (K[m][i].test(t)) s[m]++;
    });
    var best = 'shop', bv = 0;
    Object.keys(s).forEach(function (m) { if (s[m] > bv) { bv = s[m]; best = m; } });
    return bv >= 2 ? { mode: best, score: bv } : null;
  }

  return { scan: scan, detectMode: detectMode, splitLines: splitLines };
})();
