/* EVENTGATE core — 응모 요강 파서 · 답변 검수 · 기대값 계산 · 원장 중복 대조
 * 순수 자바스크립트. 브라우저(window.EventCore)와 Node(module.exports)에서 동작.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EventCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------------------------------------ 공통 */

  function normalize(t) {
    return String(t || '')
      .replace(/\r\n?/g, '\n')
      .replace(/\u00a0/g, ' ')
      .replace(/\u3000/g, ' ');
  }

  function today() {
    var d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function isoDate(y, m, d) { return y + '-' + pad(m) + '-' + pad(d); }

  /* -------------------------------------------------- 요강에서 요건 추출 */

  var FOLLOW_RE = /팔로우|follow/i;
  var LIKE_RE = /좋아요|하트/;
  var SAVE_RE = /저장/;
  var REPOST_RE = /리그램|리포스트|repost|공유/;
  var COMMENT_RE = /댓글|코멘트/;

  function parseDeadline(text) {
    var t = normalize(text);
    var m = t.match(/(20\d{2})\s*[.\-\/년]\s*(\d{1,2})\s*[.\-\/월]\s*(\d{1,2})\s*일?/);
    if (m) return isoDate(Number(m[1]), Number(m[2]), Number(m[3]));
    m = t.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
    if (m) {
      var now = new Date();
      var y = now.getFullYear();
      var cand = new Date(y, Number(m[1]) - 1, Number(m[2]));
      if (cand.getTime() < now.getTime() - 86400000 * 180) y += 1;
      return isoDate(y, Number(m[1]), Number(m[2]));
    }
    m = t.match(/(20\d{2})[.\-\/](\d{1,2})[.\-\/](\d{1,2})/);
    if (m) return isoDate(Number(m[1]), Number(m[2]), Number(m[3]));
    return null;
  }

  function parseRequirements(rulesText) {
    var t = normalize(rulesText);
    var flat = t.replace(/\n/g, ' ');
    var req = {
      minLen: null, maxLen: null, spaceMode: null,
      hashtagMin: null, hashtagMax: null, hashtags: [],
      mentions: null, follow: false, like: false, save: false, repost: false, comment: false,
      banned: [], keywords: [], deadline: null, prize: null,
      evidence: []
    };

    // 글자수
    var lenRe = /(\d{1,4})\s*자\s*(이상|이내|이하|미만|이상으로|정도)/g;
    var lm;
    while ((lm = lenRe.exec(flat)) !== null) {
      var n = Number(lm[1]);
      var kind = lm[2];
      if (kind.indexOf('이상') === 0) {
        if (!req.minLen || n < req.minLen) req.minLen = n;
        req.evidence.push({ label: '글자수 하한', snippet: clip(flat, lm.index, 40) });
      } else {
        if (!req.maxLen || n < req.maxLen) req.maxLen = n;
        req.evidence.push({ label: '글자수 상한', snippet: clip(flat, lm.index, 40) });
      }
    }
    if (req.minLen && req.maxLen && req.minLen > req.maxLen) { var tmp = req.minLen; req.minLen = req.maxLen; req.maxLen = tmp; }

    var nm = flat.match(/(\d{1,4})\s*자\s*(?:이상|이내)[^.]{0,30}?(\d{1,4})\s*자\s*(?:이내|이하)/);
    if (nm) { req.minLen = Number(nm[1]); req.maxLen = Number(nm[2]); }

    if (/공백\s*(?:포함|불포함|제외)/.test(flat)) {
      req.spaceMode = /공백\s*(?:불포함|제외)/.test(flat) ? 'exclude' : 'include';
      req.evidence.push({ label: '공백 기준', snippet: clip(flat, flat.search(/공백\s*(?:포함|불포함|제외)/), 30) });
    }

    // 해시태그
    var hm = flat.match(/해시\s*태그[^\d]{0,10}(\d{1,2})\s*개\s*(이상|이내|이하)?/);
    if (hm) {
      var hn = Number(hm[1]);
      if (hm[2] === '이상') req.hashtagMin = hn;
      else { req.hashtagMin = hn; req.hashtagMax = hn; }
      req.evidence.push({ label: '해시태그 수', snippet: clip(flat, hm.index, 40) });
    }
    var tagRe = /#[0-9A-Za-z가-힣_]{2,30}/g;
    var tags = [], tm;
    while ((tm = tagRe.exec(flat)) !== null) {
      var near = flat.slice(Math.max(0, tm.index - 24), tm.index + tm[0].length + 6);
      if (/(필수|지정|반드시|꼭)/.test(near)) {
        if (tags.indexOf(tm[0]) < 0) tags.push(tm[0]);
      }
    }
    req.hashtags = tags;

    // @태그
    var mm = flat.match(/(\d{1,2})\s*명[^.]{0,10}(?:태그|소환|멘션)/) || flat.match(/(?:태그|소환|멘션)[^.]{0,10}(\d{1,2})\s*명/);
    if (mm) {
      req.mentions = Number(mm[1]);
      req.evidence.push({ label: '@태그 인원', snippet: clip(flat, mm.index, 40) });
    } else if (/친구|지인|팔로워/.test(flat) && /태그/.test(flat)) {
      req.mentions = 1;
    }

    req.follow = FOLLOW_RE.test(flat);
    req.like = LIKE_RE.test(flat);
    req.save = SAVE_RE.test(flat);
    req.repost = REPOST_RE.test(flat);
    req.comment = COMMENT_RE.test(flat);

    // 금지어 — 한 줄 단위로 읽고, 다음 항목 이름 앞에서 자른다
    var bLine = labelValue(t, /(?:금지어|사용\s*금지|쓰면\s*안\s*되는)/);
    if (bLine) {
      var bSeg = cutAt(bLine.value, /(마감|발표|당첨|문의|경품|상품|응모\s*기간|참여\s*방법)/);
      req.banned = bSeg.split(/[,，·\/]/).map(function (s) { return s.trim(); }).filter(function (s) { return s.length >= 1 && s.length <= 20; }).slice(0, 12);
      req.evidence.push({ label: '금지어', snippet: bSeg });
    }

    // 필수 문구 (따옴표 안 문구)
    var quoteRe = /["“'']([^"”'']{4,60})["”'']/g, qm;
    while ((qm = quoteRe.exec(flat)) !== null) {
      var q = qm[1].trim();
      if (q.indexOf('#') === 0) { if (req.hashtags.indexOf(q) < 0) req.hashtags.push(q); }
      else if (req.keywords.indexOf(q) < 0) req.keywords.push(q);
    }

    // 경품
    var pLine = labelValue(t, /(?:경품|추첨\s*상품)/);
    if (pLine) req.prize = cutAt(pLine.value, /(마감|발표|당첨|문의|응모\s*기간|참여\s*방법)/).slice(0, 60).trim();

    req.deadline = parseDeadline(flat);
    if (req.deadline) req.evidence.push({ label: '마감', snippet: req.deadline });

    return req;
  }


  function labelValue(text, re) {
    var lines = normalize(text).split('\n');
    for (var i = 0; i < lines.length; i++) {
      var m = lines[i].match(re);
      if (m) return { line: lines[i], value: lines[i].slice(m.index + m[0].length).replace(/^[\s:：\-·]+/, '') };
    }
    return null;
  }

  function cutAt(value, re) {
    var m = value.match(re);
    return m ? value.slice(0, m.index).trim() : value.trim();
  }

  function clip(s, i, n) {
    return s.slice(Math.max(0, i - 10), Math.min(s.length, i + n)).trim();
  }

  /* --------------------------------------------------------- 답변 검수 */

  var EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu;
  var PII = [
    { code: 'P01', label: '휴대전화번호', re: /01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}/ },
    { code: 'P02', label: '주민등록번호', re: /\d{6}[-.\s]?[1-4]\d{6}/ },
    { code: 'P03', label: '계좌번호', re: /\d{2,6}[-.\s]\d{2,6}[-.\s]\d{2,6}(?:[-.\s]\d{2,6})?/ },
    { code: 'P04', label: '이메일', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/ },
    { code: 'P05', label: '상세 주소', re: /(?:[가-힣]{2,10}(?:로|길|동|읍|면))\s*\d{1,4}(?:-\d{1,4})?\s*(?:번지)?/ }
  ];

  function checkAnswer(answerText, req) {
    var t = normalize(answerText).trim();
    var reqs = req || parseRequirements('');
    var issues = [];
    var charsWith = t.length;
    var charsNo = t.replace(/\s/g, '').length;
    var used = reqs.spaceMode === 'exclude' ? charsNo : charsWith;

    var hashtags = (t.match(/#[0-9A-Za-z가-힣_]{1,30}/g) || []);
    var mentions = (t.match(/@[0-9A-Za-z가-힣_.]{2,30}/g) || []);
    var emojis = (t.match(EMOJI_RE) || []);
    var links = (t.match(/https?:\/\/[^\s]+/g) || []);

    if (reqs.minLen && used < reqs.minLen) {
      issues.push(mk('L01', 'error', '글자수 미달', used + '자 (기준 ' + reqs.minLen + '자 이상, ' + (reqs.spaceMode === 'exclude' ? '공백 제외' : '공백 포함') + ')',
        (reqs.minLen - used) + '자를 더 채우세요. 문장을 늘리기보다 경험·이유를 한 문장 붙이는 편이 자연스럽습니다.'));
    }
    if (reqs.maxLen && used > reqs.maxLen) {
      issues.push(mk('L02', 'error', '글자수 초과', used + '자 (기준 ' + reqs.maxLen + '자 이내)', (used - reqs.maxLen) + '자를 줄이세요. 자동 잘림은 실격 사유가 됩니다.'));
    }
    (reqs.hashtags || []).forEach(function (tag) {
      if (t.indexOf(tag) < 0) {
        issues.push(mk('L03', 'error', '필수 해시태그 누락', tag, '요강에 지정된 해시태그는 한 글자도 다르면 인정되지 않습니다.'));
      }
    });
    if (reqs.hashtagMin && hashtags.length < reqs.hashtagMin) {
      issues.push(mk('L04', 'error', '해시태그 부족', hashtags.length + '개 (기준 ' + reqs.hashtagMin + '개 이상)', '필요한 해시태그를 ' + (reqs.hashtagMin - hashtags.length) + '개 더 붙이세요.'));
    }
    if (reqs.hashtagMax && hashtags.length > reqs.hashtagMax) {
      issues.push(mk('L05', 'warn', '해시태그 초과', hashtags.length + '개 (기준 ' + reqs.hashtagMax + '개 이내)', '도배로 보이면 심사에서 불리합니다.'));
    }
    var dupTags = {};
    var dupFound = [];
    hashtags.forEach(function (h) { var k = h.toLowerCase(); if (dupTags[k]) dupFound.push(h); dupTags[k] = 1; });
    if (dupFound.length) {
      issues.push(mk('L06', 'warn', '해시태그 중복', dupFound.join(' '), '같은 해시태그를 반복하면 개수로 인정되지 않는 경우가 많습니다.'));
    }
    if (reqs.mentions && mentions.length < reqs.mentions) {
      issues.push(mk('L07', 'error', '@태그 인원 부족', mentions.length + '명 (기준 ' + reqs.mentions + '명)', '요강이 요구한 인원만큼 계정을 태그하세요.'));
    }
    (reqs.banned || []).forEach(function (w) {
      if (w && t.indexOf(w) >= 0) {
        issues.push(mk('L08', 'error', '금지어 포함', w, '요강에서 금지한 표현입니다. 다른 말로 바꾸세요.'));
      }
    });
    (reqs.keywords || []).forEach(function (k) {
      if (k && t.indexOf(k) < 0) {
        issues.push(mk('L09', 'warn', '지정 문구 누락', k, '요강이 따옴표로 지정한 문구는 그대로 넣어야 합니다.'));
      }
    });

    var probe = t;
    PII.forEach(function (p) {
      var re = new RegExp(p.re.source, p.re.flags.indexOf('g') >= 0 ? p.re.flags : p.re.flags + 'g');
      var hit = probe.match(re);
      if (hit) {
        issues.push(mk('L10', 'error', '개인정보 노출 의심', p.label,
          '공개 댓글에 개인정보(' + p.label + ')를 쓰면 그대로 노출됩니다. 요강이 요구한 경우가 아니면 빼고, 필요하면 비공개 채널로 보내세요.'));
        // 이미 잡은 개인정보를 x로 가려 다른 패턴의 중복 검출을 막는다
        probe = probe.replace(re, hit[0].replace(/[0-9]/g, 'x'));
      }
    });
    if (links.length) {
      issues.push(mk('L11', 'warn', '외부 링크 포함', links[0].slice(0, 50), '이벤트에 따라 링크 포함 댓글이 스팸으로 처리될 수 있습니다.'));
    }
    if (emojis.length > 8) {
      issues.push(mk('L12', 'warn', '이모지 과다', emojis.length + '개', '이모지는 3~5개 정도가 읽기 좋습니다.'));
    }

    // 같은 문장 반복 / 요강 문구 복사
    var sentences = t.split(/[.!?。\n]/).map(function (s) { return s.trim(); }).filter(function (s) { return s.length >= 12; });
    var seen = {}, repeated = 0;
    sentences.forEach(function (s) { if (seen[s]) repeated++; seen[s] = 1; });
    if (repeated) {
      issues.push(mk('L13', 'warn', '같은 문장 반복', repeated + '회', '반복 문장은 정성 평가에서 감점 요인이 됩니다.'));
    }
    var rulesFlat = normalize(reqs._source || '').replace(/\s+/g, '');
    if (rulesFlat && rulesFlat.indexOf(t.replace(/\s+/g, '')) >= 0) {
      issues.push(mk('L14', 'warn', '요강 문구 그대로', '요강 전문과 같은 문장입니다', '요강을 복사한 답변은 심사에서 걸러집니다. 내 말로 다시 쓰세요.'));
    }

    // 필수 행동 체크리스트 (검수 대상은 아니지만 함께 확인)
    var actions = [];
    if (reqs.follow) actions.push('팔로우');
    if (reqs.like) actions.push('좋아요');
    if (reqs.save) actions.push('저장');
    if (reqs.repost) actions.push('리그램·공유');
    if (reqs.comment) actions.push('댓글');

    var errors = issues.filter(function (i) { return i.severity === 'error'; }).length;
    var warns = issues.filter(function (i) { return i.severity === 'warn'; }).length;

    return {
      metrics: {
        charsWith: charsWith, charsNo: charsNo, used: used,
        hashtags: hashtags.length, mentions: mentions.length, emojis: emojis.length, links: links.length
      },
      issues: issues,
      actions: actions,
      errors: errors,
      warnings: warns,
      disqualified: errors > 0,
      score: Math.max(0, 100 - errors * 14 - warns * 4)
    };
  }

  function mk(code, severity, title, detail, hint) {
    return { code: code, severity: severity, title: title, detail: detail, hint: hint };
  }

  /* ------------------------------------------------------------ 기대값 */

  function daysUntil(dateStr) {
    if (!dateStr) return null;
    var parts = String(dateStr).split(/[.\-\/]/).map(Number);
    if (parts.length < 3 || !parts[0]) return null;
    var target = new Date(parts[0], parts[1] - 1, parts[2]);
    var t = today();
    return Math.round((target - t) / 86400000);
  }

  function computeEV(events) {
    var rows = (events || []).map(function (e, i) {
      var participants = Math.max(0, Number(e.participants) || 0);
      var winners = Math.max(1, Number(e.winners) || 1);
      var value = Math.max(0, Number(e.value) || 0);
      var minutes = Math.max(1, Number(e.minutes) || 1);
      var prob = participants > 0 ? Math.min(1, winners / participants) : 0;
      var ev = value * prob;
      return {
        idx: i,
        name: e.name || '(이름 없음)',
        value: value,
        participants: participants,
        winners: winners,
        minutes: minutes,
        deadline: e.deadline || '',
        channel: e.channel || '',
        prob: prob,
        ev: ev,
        evPerMin: ev / minutes,
        dday: daysUntil(e.deadline)
      };
    });
    var totalEV = rows.reduce(function (s, r) { return s + r.ev; }, 0);
    var totalMin = rows.reduce(function (s, r) { return s + r.minutes; }, 0);
    var ranked = rows.slice().sort(function (a, b) { return b.evPerMin - a.evPerMin; });
    ranked.forEach(function (r, i) { r.rank = i + 1; });
    return { rows: rows, ranked: ranked, totalEV: totalEV, totalMin: totalMin, count: rows.length };
  }

  /* ------------------------------------------------------------- 원장 */

  function normalizeUrl(u) {
    var s = String(u || '').trim();
    if (!s) return '';
    try {
      var x = new URL(s);
      return x.hostname.replace(/^(www\.|m\.|mobile\.)/, '').toLowerCase() + x.pathname.replace(/\/+$/, '');
    } catch (e) {
      return s.toLowerCase()
        .replace(/^https?:\/\//, '')
        .replace(/^(www\.|m\.|mobile\.)/, '')
        .replace(/[?#].*$/, '')
        .replace(/\/+$/, '');
    }
  }

  function normalizeTitle(t) {
    return String(t || '').toLowerCase()
      .replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}/g, ' ')
      .replace(/이벤트|응모|공모전|event|giveaway/g, ' ')
      .replace(/[^0-9a-z가-힣]/g, '');
  }

  function looksUrl(s) { return /^https?:\/\//i.test(s) || /^[\w.-]+\.(com|co\.kr|kr|net|me|io|ly|link|page|site|shop)(\/|$)/i.test(s); }

  function parseLedger(text) {
    var lines = normalize(text).split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    var rows = [];
    lines.forEach(function (line, i) {
      var cells = line.split(/\t|,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(function (c) { return c.replace(/^"|"$/g, '').trim(); });
      var url = '', title = '', platform = '', date = '';
      cells.forEach(function (c) {
        if (looksUrl(c) && !url) url = c;
        else if (/^\d{4}[.\-\/]\d{1,2}[.\-\/]\d{1,2}$/.test(c)) date = c;
        else if (/인스타|스타그램|instagram|네이버|블로그|유튜브|트위터|엑스|스레드|페이스북|카카오|당근|쿠팡|올리브영|무신사/i.test(c) && !platform) platform = c;
        else if (c.length > title.length) title = c;
      });
      if (!url && !title) return;
      rows.push({
        line: i + 1,
        url: url,
        title: title,
        platform: platform,
        date: date,
        urlKey: url ? normalizeUrl(url) : '',
        titleKey: title ? normalizeTitle(title) : ''
      });
    });
    return rows;
  }

  // 같은 이벤트를 URL 키 또는 제목 키로 묶는다. 기존 원장(existing)과의 충돌도 표시.
  function findDuplicates(rows, existing) {
    var parent = {};
    function find(k) {
      if (!(k in parent)) parent[k] = k;
      while (parent[k] !== k) {
        parent[k] = parent[parent[k]];
        k = parent[k];
      }
      return k;
    }
    function union(a, b) {
      var ra = find(a), rb = find(b);
      if (ra !== rb) parent[rb] = ra;
    }

    var entries = [];
    function collect(list, source) {
      (list || []).forEach(function (row) {
        var keys = [];
        if (row.urlKey) keys.push('u:' + row.urlKey);
        if (row.titleKey && row.titleKey.length >= 6) keys.push('t:' + row.titleKey);
        if (!keys.length) return;
        for (var i = 1; i < keys.length; i++) union(keys[0], keys[i]);
        entries.push({ row: row, source: source, keys: keys });
      });
    }
    collect(rows, 'input');
    collect(existing, 'saved');

    var map = {}, order = [];
    entries.forEach(function (e) {
      var root = find(e.keys[0]);
      if (!map[root]) { map[root] = { key: root, items: [] }; order.push(root); }
      map[root].items.push({ row: e.row, source: e.source });
    });
    return order.map(function (k) {
      var g = map[k];
      if (g.items.length < 2) return null;
      var titles = g.items.map(function (i) { return i.row.titleKey; });
      var urls = g.items.map(function (i) { return i.row.urlKey; });
      var sameTitle = titles.every(function (t) { return t && t === titles[0]; });
      var sameUrl = urls.every(function (u) { return u && u === urls[0]; });
      g.reason = sameUrl ? 'URL 동일' : sameTitle ? '제목 동일' : '제목·URL 혼합';
      return g;
    }).filter(Boolean);
  }

  function ledgerStats(rows) {
    var byPlatform = {};
    (rows || []).forEach(function (r) {
      var p = r.platform || '미분류';
      byPlatform[p] = (byPlatform[p] || 0) + 1;
    });
    var recent = (rows || []).filter(function (r) { return r.date && (daysUntil(r.date) || 0) <= 0 && (daysUntil(r.date) || 0) >= -7; }).length;
    return { total: (rows || []).length, byPlatform: byPlatform, recent7: recent };
  }

  /* ------------------------------------------------------------- 샘플 */

  var SAMPLES = {
    rules: {
      title: '요강 예시 · 인스타그램 정성형 이벤트',
      text: [
        '🎁 신제품 출시 기념 이벤트',
        '참여 방법',
        '1. @ourbrand 계정 팔로우',
        '2. 게시물 좋아요와 저장',
        '3. 댓글로 신제품을 써보고 싶은 이유를 50자 이상 200자 이내로 작성 (공백 포함)',
        '4. 필수 해시태그 #신제품출시 #우리브랜드이벤트 를 포함',
        '5. 친구 2명을 태그',
        '금지어: 최고, 100%, 부작용 없음',
        '경품: 신제품 1세트 10명',
        '마감: 2026.12.10 23:59'
      ].join('\n')
    },
    goodAnswer: {
      title: '답변 예시 · 통과',
      text: '환절기마다 피부가 뒤집어져서 진정 성분만 찾다가 이번 신제품이 눈에 들어왔어요. 민감한 편이라 성분표를 꼼꼼히 보는 편인데, 자극 없이 촉촉하게 마무리된다는 점이 제일 끌립니다. 아침에 바르고 하루 종일 당김이 없으면 좋겠어요. 친구한테도 추천해보고 싶습니다 #신제품출시 #우리브랜드이벤트 @friend_one @friend_two'
    },
    badAnswer: {
      title: '답변 예시 · 실격 위험',
      text: '좋아요! 최고의 제품이에요. 100% 만족합니다. 010-1234-5678 #신제품출시'
    },
    events: [
      { name: '신제품 체험단', channel: '인스타그램', value: 39000, participants: 1200, winners: 30, minutes: 6, deadline: '2026-12-10' },
      { name: '무선이어폰 추첨', channel: '네이버 블로그', value: 129000, participants: 8400, winners: 5, minutes: 12, deadline: '2026-12-08' },
      { name: '노트북 경품 이벤트', channel: '브랜드 홈페이지', value: 1490000, participants: 42000, winners: 2, minutes: 15, deadline: '2026-12-20' },
      { name: '커피 기프티콘 댓글 이벤트', channel: '인스타그램', value: 4500, participants: 900, winners: 100, minutes: 3, deadline: '2026-12-06' },
      { name: '에어프라이어 리그램 이벤트', channel: '인스타그램', value: 109000, participants: 15000, winners: 10, minutes: 4, deadline: '2026-12-15' }
    ],
    ledger: [
      '인스타그램\t무선이어폰 추첨\t2026-12-01\thttps://www.instagram.com/p/ABC123/?igsh=xyz',
      '네이버 블로그\t무선이어폰 추첨 이벤트\t2026-12-02\thttps://blog.naver.com/brand/22334455',
      '브랜드 홈페이지\t노트북 경품 이벤트\t2026-11-30\thttps://brand.co.kr/event/notebook',
      '인스타그램\t커피 기프티콘 댓글 이벤트\t2026-12-03\thttps://instagram.com/p/DEF456/',
      '인스타그램\t커피 기프티콘 댓글 이벤트\t2026-12-03\thttps://www.instagram.com/p/GHI789/'
    ].join('\n')
  };

  return {
    parseRequirements: parseRequirements,
    checkAnswer: checkAnswer,
    computeEV: computeEV,
    daysUntil: daysUntil,
    parseLedger: parseLedger,
    findDuplicates: findDuplicates,
    ledgerStats: ledgerStats,
    normalizeUrl: normalizeUrl,
    normalizeTitle: normalizeTitle,
    SAMPLES: SAMPLES,
    won: function (n) { return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원'; }
  };
});
