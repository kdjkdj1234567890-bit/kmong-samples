/* CLAIMTREE core — 청구항 파서 · 형식 규칙 엔진 · 관납료 계산
 * 순수 자바스크립트. 브라우저(window.ClaimCore)와 Node(module.exports) 양쪽에서 동작.
 * 외부 요청 없음. 판단은 규칙 기반이며 결과가 재현된다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ClaimCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------------------------------------------------------------- 상수 */

  // 특허료 등의 징수규칙 (2026. 2. 27. 시행 / 지식재산처)
  var FEES = {
    filingElectronic: 46000,   // 제2조제1항제1호 가목 (전자문서, 지재처 제공 SW)
    filingOtherSw: 56000,      // 같은 호 가목 단서 (외부 SW로 작성)
    filingPaperBase: 66000,    // 같은 호 나목
    filingPaperPerPage: 1000,  // 20면 초과 1면당
    examBase: 166000,          // 같은 항 제7호
    examPerClaim: 51000,       // 같은 항 제7호 가산
    amendAddedClaim: 51000,    // 같은 항 제9호 (심사청구 후 보정으로 청구항 추가)
    reg3BasePerYear: 13000,    // 별표 1 (1~3년)
    reg3PerClaimPerYear: 12000,
    reg4BasePerYear: 36000,    // 별표 1 (4~6년)
    reg4PerClaimPerYear: 20000
  };

  // 감경률 (징수규칙 제7조, 별표 5 / 2025. 10. 1. 개정)
  var DISCOUNTS = {
    none:       { rate: 0,    label: '감경 없음' },
    young:      { rate: 0.85, label: '만 19~29세 개인 (85%)' },
    individual: { rate: 0.70, label: '개인 (70%)' },
    sme:        { rate: 0.70, label: '중소기업 (70%)' },
    mid:        { rate: 0.30, label: '중견기업 (30%)' }
  };

  var CATEGORY_WORDS = [
    ['방법', /방법|공정|프로세스|method|process/i],
    ['장치', /장치|디바이스|기기|설비|apparatus|device/i],
    ['시스템', /시스템|system/i],
    ['서버', /서버|server/i],
    ['단말', /단말|terminal|user equipment/i],
    ['프로그램', /프로그램|소프트웨어|program|software/i],
    ['저장매체', /저장\s*매체|기록\s*매체|medium|storage/i],
    ['조성물', /조성물|composition/i],
    ['화합물', /화합물|compound/i],
    ['키트', /키트|kit/i],
    ['구조체', /구조체|structure/i],
    ['회로', /회로|circuit/i],
    ['센서', /센서|sensor/i]
  ];

  var VAGUE = [
    ['등', /등(?:을|를|이|은|과|와|,|\s|$)/],
    ['약', /약\s*[\d0-9]/],
    ['실질적으로', /실질적으로/],
    ['바람직하게는', /바람직하게는|바람직하게/],
    ['예를 들어', /예를\s*들어/],
    ['최적', /최적(?:의|화)?/],
    ['필요에 따라', /필요에\s*따라/],
    ['경우에 따라', /경우에\s*따라/],
    ['소정의', /소정의/]
  ];

  /* ------------------------------------------------------------ 텍스트 처리 */

  function normalize(text) {
    return String(text || '')
      .replace(/\r\n?/g, '\n')
      .replace(/\u00a0/g, ' ')
      .replace(/\u3000/g, ' ')
      .replace(/[ \t]+\n/g, '\n');
  }

  function cleanBody(s) {
    return s.replace(/\s*\n\s*/g, ' ').replace(/[ \t]{2,}/g, ' ').trim();
  }

  function compact(s) {
    return String(s || '').replace(/\s+/g, '').replace(/[.,;:·ㆍ]/g, '').toLowerCase();
  }

  // 【청구범위】 이후만 남기고 【발명의 설명】 등에서 자른다
  function extractClaimsSection(text) {
    var t = normalize(text);
    var start = /【\s*청\s*구\s*범\s*위\s*】/.exec(t);
    if (start) t = t.slice(start.index + start[0].length);
    var stop = /【\s*(?:발명의\s*설명|도면의\s*간단한\s*설명|요약서|초록|명세서)\s*】/.exec(t);
    if (stop && stop.index > 0) t = t.slice(0, stop.index);
    var stop2 = /^\s*(?:발명의\s*설명|도면의\s*간단한\s*설명|요약서)\s*$/m.exec(t);
    if (stop2 && stop2.index > 20) t = t.slice(0, stop2.index);
    return t;
  }

  /* --------------------------------------------------------------- 파서 */

  var START_RE = new RegExp(
    '(?:^|\\n)[ \\t]*(?:' +
      '【[ \\t]*청구항[ \\t]*(\\d+)[ \\t]*】' +      // 1
      '|\\[[ \\t]*청구항[ \\t]*(\\d+)[ \\t]*\\]' +   // 2
      '|청구항[ \\t]*(\\d+)[ \\t]*[.):：]?' +        // 3
      '|제[ \\t]*(\\d+)[ \\t]*항[ \\t]*[.):：]?' +   // 4
      '|(?:claim|Claim)[ \\t]*(\\d+)[ \\t]*[.):]?' + // 5
      '|(\\d+)[ \\t]*[.)][ \\t]+' +                  // 6
    ')', 'g');

  function splitClaims(text) {
    var body = extractClaimsSection(text);
    var marks = [];
    var expected = 1;
    var m;
    START_RE.lastIndex = 0;
    while ((m = START_RE.exec(body)) !== null) {
      var num = Number(m[1] || m[2] || m[3] || m[4] || m[5] || m[6]);
      var plain = !!m[6];
      if (!num) continue;
      if (plain && num !== expected) continue;   // 본문 안의 번호 목록 오인 방지
      marks.push({ no: num, start: m.index, bodyStart: m.index + m[0].length, token: m[0].trim() });
      expected = num + 1;
      START_RE.lastIndex = m.index + m[0].length;
    }
    var claims = [];
    for (var i = 0; i < marks.length; i++) {
      var end = i + 1 < marks.length ? marks[i + 1].start : body.length;
      var raw = body.slice(marks[i].bodyStart, end);
      var textBody = cleanBody(raw);
      if (!textBody && i + 1 === marks.length) continue;
      claims.push({
        no: marks[i].no,
        body: textBody,
        token: marks[i].token
      });
    }
    return claims;
  }

  var RANGE_RE = /제\s*(\d+)\s*항\s*(?:내지|부터|~|∼|-|—)\s*제?\s*(\d+)\s*항/g;
  var RANGE_EN = /claims?\s*(\d+)\s*(?:to|through|~|-|—)\s*(\d+)/gi;
  var REF_KO = /제\s*(\d+)\s*항|청구항\s*(\d+)\s*항?/g;
  var REF_EN = /claims?\s*(\d+)/gi;

  function parseRefs(text) {
    var head = String(text || '').slice(0, 260);
    var refs = [];
    var push = function (n) { if (refs.indexOf(n) < 0) refs.push(n); };
    var m;

    RANGE_RE.lastIndex = 0;
    while ((m = RANGE_RE.exec(head)) !== null) {
      var a = Number(m[1]), b = Number(m[2]);
      if (a && b && Math.abs(b - a) <= 60) {
        for (var k = Math.min(a, b); k <= Math.max(a, b); k++) push(k);
      }
    }
    RANGE_EN.lastIndex = 0;
    while ((m = RANGE_EN.exec(head)) !== null) {
      var a2 = Number(m[1]), b2 = Number(m[2]);
      if (a2 && b2 && Math.abs(b2 - a2) <= 60) {
        for (var k2 = Math.min(a2, b2); k2 <= Math.max(a2, b2); k2++) push(k2);
      }
    }
    REF_KO.lastIndex = 0;
    while ((m = REF_KO.exec(head)) !== null) {
      push(Number(m[1] || m[2]));
    }
    REF_EN.lastIndex = 0;
    while ((m = REF_EN.exec(head)) !== null) {
      push(Number(m[1]));
    }
    // "claim 1 or 2", "claims 1 and 2", "claim 1, 2" 같은 열거
    var LIST_EN = /claims?\s*(\d+(?:\s*(?:,|or|and|또는|및)\s*\d+)+)/gi;
    LIST_EN.lastIndex = 0;
    while ((m = LIST_EN.exec(head)) !== null) {
      (m[1].match(/\d+/g) || []).forEach(function (n) { push(Number(n)); });
    }
    // 인용 표현부에 있는 번호만 인정 (본문 앞 260자 기준)
    return refs.filter(function (n) { return n > 0; }).sort(function (x, y) { return x - y; });
  }

  function looksDependent(body) {
    var head = String(body || '').slice(0, 260);
    if (/^\s*(?:상기\s*)?제\s*\d+\s*항/.test(head)) return true;
    if (/^\s*청구항\s*\d+/.test(head)) return true;
    if (/^[\s\S]{0,70}?\b(?:according\s+to|as\s+claimed\s+in|as\s+in|recited\s+in|of|in)\s+claims?\b/i.test(head)) return true;
    if (/^\s*제\s*\d+\s*항/.test(head)) return true;
    return false;
  }

  function isAlternative(text) {
    var head = String(text || '').slice(0, 220);
    return /또는|어느\s*한\s*항|어느\s*하나|중\s*어느|중\s*하나|및\/또는|\bor\b|any\s+one\s+of/i.test(head);
  }

  function detectCategory(text) {
    var head = String(text || '').slice(0, 200);
    for (var i = 0; i < CATEGORY_WORDS.length; i++) {
      if (CATEGORY_WORDS[i][1].test(head)) return CATEGORY_WORDS[i][0];
    }
    return '';
  }

  function claimsDepth(claims) {
    var byNo = {};
    claims.forEach(function (c) { byNo[c.no] = c; });
    claims.forEach(function (c) {
      if (!c.dependent) { c.depth = 0; return; }
      var d = 0;
      c.refs.forEach(function (r) {
        var p = byNo[r];
        if (p && typeof p.depth === 'number') d = Math.max(d, p.depth + 1);
      });
      c.depth = d;
    });
    return claims;
  }

  /* --------------------------------------------------------------- 분석 */

  var BASIS = {
    numbering: '특허법 시행령 제5조 제8항',
    citationNo: '특허법 시행령 제5조 제4항',
    alternative: '특허법 시행령 제5조 제5항',
    multiDep: '특허법 시행령 제5조 제6항',
    order: '특허법 시행령 제5조 제7항',
    independent: '특허법 시행령 제5조 제1항',
    claim1: '특허법 시행령 제5조 제1항·제7항',
    clarity: '특허법 제42조 제4항 제2호 (청구범위 기재)',
    fee: '특허료 등의 징수규칙 제2조 제1항 제7호'
  };

  function analyze(rawText) {
    var claims = splitClaims(rawText);
    var issues = [];
    var byNo = {};
    var seen = {};

    claims.forEach(function (c) {
      c.refs = parseRefs(c.body);
      c.dependent = looksDependent(c.body) && c.refs.length > 0;
      if (looksDependent(c.body) && c.refs.length === 0) c.dangling = true;
      c.multi = c.dependent && c.refs.length >= 2;
      c.alternative = isAlternative(c.body);
      c.category = detectCategory(c.body);
      c.length = c.body.length;
      seen[c.no] = (seen[c.no] || 0) + 1;
      byNo[c.no] = c;
    });
    claimsDepth(claims);

    // ---- 번호 체계
    claims.forEach(function (c, idx) {
      var expected = idx + 1;
      if (c.no !== expected) {
        issues.push(mk('E01', 'error', c.no,
          '번호가 ' + c.no + '번으로 적혀 있으나 이 자리는 ' + expected + '번입니다. 번호는 1부터 빈칸 없이 순서대로 붙여야 합니다.',
          BASIS.numbering, '청구항 번호를 다시 매기고, 삭제한 항이 있다면 번호를 유지한 채 "삭제"로 표시하는 관행을 검토하세요.'));
      }
    });
    Object.keys(seen).forEach(function (k) {
      if (seen[k] > 1) {
        issues.push(mk('E01b', 'error', Number(k), '청구항 ' + k + '번이 ' + seen[k] + '번 중복되었습니다.', BASIS.numbering, '중복 번호를 정리하세요.'));
      }
    });

    // ---- 독립항 존재 / 1항 독립
    var indep = claims.filter(function (c) { return !c.dependent; });
    if (claims.length && indep.length === 0) {
      issues.push(mk('E03', 'error', null, '독립항이 하나도 없습니다. 모든 청구항이 다른 항을 인용하고 있습니다.', BASIS.independent,
        '인용하지 않는 독립항을 최소 1개 두세요. 보통 청구항 1이 독립항입니다.'));
    }
    if (claims.length && claims[0].dependent) {
      issues.push(mk('E02', 'error', claims[0].no, '첫 항이 다른 항을 인용하고 있습니다. 청구항 1은 독립항이어야 합니다.', BASIS.claim1,
        '청구항 1에서 인용 표현을 빼고 발명의 구성을 완결해 기재하세요.'));
    }

    // ---- 인용 관계
    var multiSet = {};
    claims.forEach(function (c) { if (c.multi) multiSet[c.no] = true; });

    claims.forEach(function (c) {
      if (c.dangling) {
        issues.push(mk('E09', 'error', c.no, '"에 있어서" 형태로 다른 항을 인용하는데 인용 번호가 없습니다.', BASIS.citationNo,
          '"제1항에 있어서"처럼 인용하는 항의 번호를 적으세요.'));
      }
      c.refs.forEach(function (r) {
        if (!byNo[r]) {
          issues.push(mk('E04', 'error', c.no, '없는 ' + r + '번 항을 인용했습니다.', BASIS.order,
            '인용 번호를 실제 청구항 번호로 고치세요.'));
          return;
        }
        if (r >= c.no) {
          issues.push(mk('E08', 'error', c.no, r + '번 항을 인용했는데, 인용되는 항은 인용하는 항보다 먼저 있어야 합니다.', BASIS.order,
            '인용 번호를 앞 번호로 고치거나 청구항 순서를 바꾸세요.'));
        }
        if (c.multi && multiSet[r]) {
          issues.push(mk('E06', 'error', c.no, '인용한 ' + r + '번 항이 다시 2개 이상을 인용하는 다중 인용항입니다.', BASIS.multiDep,
            '다중 인용항이 다중 인용항을 인용할 수 없습니다. 인용 범위를 단일 인용항으로 좁히세요.'));
        } else if (c.multi && !c.refs.some(function (x) { return multiSet[x]; }) && byNo[r] && byNo[r].refs.length === 1 && multiSet[byNo[r].refs[0]]) {
          issues.push(mk('E07', 'error', c.no, '인용한 ' + r + '번 항이 결과적으로 2개 이상의 항을 인용하게 되어 간접 위반입니다(체인).', BASIS.multiDep,
            '인용하는 항의 인용 구조를 단일 계보로 정리하세요.'));
        }
      });
      if (c.multi && !c.alternative) {
        issues.push(mk('E05', 'error', c.no, '다중 인용인데 택일적 표현("또는", "중 어느 한 항")이 없습니다.', BASIS.alternative,
          '"제1항 또는 제2항에 있어서" 또는 "제1항 내지 제3항 중 어느 한 항에 있어서"로 고치세요. "및"으로 연결하면 위반입니다.'));
      }
    });

    // ---- 문장부호 · 표현
    claims.forEach(function (c) {
      var periods = (c.body.match(/[.。]/g) || []).length;
      var inner = periods - (/[.。]\s*$/.test(c.body) ? 1 : 0);
      if (inner > 0) {
        issues.push(mk('W01', 'warn', c.no, '한 청구항 안에 마침표가 ' + (periods) + '개 있습니다. 청구항은 한 문장으로 쓰는 것이 원칙입니다.', BASIS.clarity,
          '마침표를 세미콜론(;)이나 "및"으로 바꿔 한 문장으로 만드세요.'));
      }
      VAGUE.forEach(function (v) {
        if (v[1].test(c.body)) {
          issues.push(mk('W03', 'warn', c.no, '불명확 표현 "' + v[0] + '"이(가) 있습니다. 권리범위를 흐릴 수 있습니다.', BASIS.clarity,
            '수치·구성으로 특정하거나 해당 표현을 삭제하세요.'));
        }
      });
      if (/(명세서|발명의\s*설명|상세한\s*설명|도면\s*(?:제|을|를|에)|첨부\s*도면)/.test(c.body)) {
        issues.push(mk('W04', 'warn', c.no, '명세서나 도면을 참조하는 기재가 있습니다. 청구항은 그 자체로 완결되어야 합니다.', BASIS.clarity,
          '도면 부호 병기는 허용되지만 "도면에 도시된" 같은 참조 표현은 빼세요.'));
      }
      if (c.body.length > 900) {
        issues.push(mk('W08', 'warn', c.no, '청구항 길이가 ' + c.body.length + '자로 깁니다. 하나의 항에 구성이 과다하면 해석이 어려워집니다.', BASIS.clarity,
          '구성을 분리해 종속항으로 나누는 것을 검토하세요.'));
      }
      if (c.dependent && /^\s*제\s*\d+\s*항\s*에\s*있어서/.test(c.body) && c.refs.length === 1 && byNo[c.refs[0]] &&
          byNo[c.refs[0]].category && c.category && byNo[c.refs[0]].category !== c.category) {
        issues.push(mk('W05', 'warn', c.no, '주제 유형이 인용한 ' + c.refs[0] + '번(' + byNo[c.refs[0]].category + ')과 다릅니다(' + c.category + ').', BASIS.clarity,
          '종속항의 주제명을 모항과 맞추세요. 다른 유형이면 독립항으로 두는 편이 안전합니다.'));
      }
      if (c.depth >= 4) {
        issues.push(mk('W09', 'warn', c.no, '인용 깊이가 ' + c.depth + '단계입니다. 구조가 깊으면 해석·보정이 어려워집니다.', BASIS.clarity,
          '중간 항을 정리하거나 독립항으로 승격하는 것을 검토하세요.'));
      }
    });

    // ---- "상기" 선행 근거 (휴리스틱: 확인 필요 수준)
    claims.forEach(function (c) {
      var own = c.body;
      var ancestry = own;
      var guard = 0;
      var queue = c.refs.slice();
      var visited = {};
      while (queue.length && guard < 30) {
        guard++;
        var n = queue.shift();
        if (visited[n] || !byNo[n]) continue;
        visited[n] = true;
        ancestry += ' ' + byNo[n].body;
        byNo[n].refs.forEach(function (r) { queue.push(r); });
      }
      var re = /상기\s+([가-힣A-Za-z0-9]{2,20})/g;
      var hit;
      var flagged = {};
      while ((hit = re.exec(own)) !== null) {
        var term = hit[1];
        var before = own.slice(0, hit.index) + ' ' + ancestry;
        var core = term.replace(/(은|는|이|가|을|를|의|에|로|으로|과|와)$/, '');
        if (core.length < 2) continue;
        if (before.indexOf(core) < 0 && !flagged[core]) {
          flagged[core] = true;
          issues.push(mk('W02', 'warn', c.no, '"상기 ' + term + '"의 선행 구성이 이 항과 인용한 항의 앞부분에서 확인되지 않습니다.', BASIS.clarity,
            '처음 등장하는 구성에는 "상기"를 붙이지 말고, 앞에서 정의한 용어와 똑같이 쓰세요.'));
        }
      }
    });

    // ---- 관납료 관련 안내
    if (claims.length > 10) {
      issues.push(mk('I01', 'info', null, '청구항이 ' + claims.length + '개입니다. 심사청구료는 1항마다 51,000원이 가산되므로 10항을 넘는 1항당 87,000원의 관납료가 추가됩니다.', BASIS.fee,
        '권리범위에 기여하지 않는 종속항은 정리하는 것만으로 관납료가 줄어듭니다.'));
    }
    if (indep.length && claims.length && claims[0].dependent === false && !/특징으로\s*하는/.test(claims[0].body)) {
      issues.push(mk('I02', 'info', claims[0].no, '독립항에 "…특징으로 하는" 구분 기재가 없습니다. 형식상 필수는 아니지만 전제부와 특징부를 나누면 심사 대응이 쉬워집니다.', BASIS.clarity,
        '"…에 있어서, …를 특징으로 하는 …" 형태를 검토하세요.'));
    }

    // ---- 정렬: 오류 → 경고 → 정보, 항 번호 순
    var rank = { error: 0, warn: 1, info: 2 };
    issues.sort(function (a, b) {
      if (rank[a.severity] !== rank[b.severity]) return rank[a.severity] - rank[b.severity];
      return (a.claim || 0) - (b.claim || 0);
    });

    var errorCount = issues.filter(function (i) { return i.severity === 'error'; }).length;
    var warnCount = issues.filter(function (i) { return i.severity === 'warn'; }).length;
    var score = Math.max(0, 100 - errorCount * 7 - warnCount * 2);
    var grade = score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : 'D';

    return {
      claims: claims,
      issues: issues,
      stats: {
        total: claims.length,
        independent: indep.length,
        dependent: claims.length - indep.length,
        multi: claims.filter(function (c) { return c.multi; }).length,
        maxDepth: claims.reduce(function (m, c) { return Math.max(m, c.depth || 0); }, 0),
        errors: errorCount,
        warnings: warnCount,
        score: score,
        grade: grade,
        chars: claims.reduce(function (s, c) { return s + c.length; }, 0)
      }
    };
  }

  function mk(code, severity, claim, message, basis, hint) {
    return { code: code, severity: severity, claim: claim, message: message, basis: basis, hint: hint };
  }

  /* ------------------------------------------------------------ 관납료 */

  function computeFees(claimCount, opts) {
    opts = opts || {};
    var n = Math.max(0, Number(claimCount) || 0);
    var filingType = opts.filing || 'electronic';
    var pages = Number(opts.pages) || 0;
    var includeExam = opts.includeExam !== false;
    var discountKey = opts.discount || 'none';
    var d = DISCOUNTS[discountKey] || DISCOUNTS.none;

    var filing = filingType === 'paper'
      ? FEES.filingPaperBase + Math.max(0, pages - 20) * FEES.filingPaperPerPage
      : filingType === 'othersw' ? FEES.filingOtherSw : FEES.filingElectronic;

    var exam = includeExam ? FEES.examBase + FEES.examPerClaim * n : 0;
    var reg3 = (FEES.reg3BasePerYear + FEES.reg3PerClaimPerYear * n) * 3;
    var reg4 = (FEES.reg4BasePerYear + FEES.reg4PerClaimPerYear * n);

    var gross = { filing: filing, exam: exam, reg3: reg3, total: filing + exam + reg3 };
    var net = {
      filing: Math.round(filing * (1 - d.rate)),
      exam: Math.round(exam * (1 - d.rate)),
      reg3: Math.round(reg3 * (1 - d.rate))
    };
    net.total = net.filing + net.exam + net.reg3;

    return {
      claimCount: n,
      rate: d.rate,
      discountLabel: d.label,
      gross: gross,
      net: net,
      reg4PerYear: reg4,
      marginalPerClaim: {
        gross: FEES.examPerClaim + FEES.reg3PerClaimPerYear * 3,
        net: Math.round((FEES.examPerClaim + FEES.reg3PerClaimPerYear * 3) * (1 - d.rate))
      },
      amendAddedClaim: FEES.amendAddedClaim
    };
  }

  /* -------------------------------------------------------------- 보정 비교 */

  function bigrams(s) {
    var t = compact(s);
    var set = {};
    for (var i = 0; i < t.length - 1; i++) set[t.slice(i, i + 2)] = true;
    return set;
  }

  function dice(setA, setB) {
    var keysA = Object.keys(setA), keysB = Object.keys(setB);
    if (!keysA.length && !keysB.length) return 1;
    if (!keysA.length || !keysB.length) return 0;
    var inter = 0;
    for (var i = 0; i < keysA.length; i++) if (setB[keysA[i]]) inter++;
    return (2 * inter) / (keysA.length + keysB.length);
  }

  // 번호가 아니라 문장 유사도로 항을 맞춘다. 보정에서 번호가 밀려도 추적되도록.
  function diffClaims(beforeText, afterText) {
    var a = analyze(beforeText).claims;
    var b = analyze(afterText).claims;
    var m = a.length, n = b.length;
    var bgA = a.map(function (c) { return bigrams(c.body); });
    var bgB = b.map(function (c) { return bigrams(c.body); });
    var sim = [];
    for (var i = 0; i < m; i++) {
      sim.push([]);
      for (var j = 0; j < n; j++) sim[i].push(dice(bgA[i], bgB[j]));
    }

    var THRESH = 0.45;
    var dp = [];
    for (var x = 0; x <= m; x++) { dp.push(new Array(n + 1).fill(0)); }
    for (var r = 1; r <= m; r++) {
      for (var c = 1; c <= n; c++) {
        var s = sim[r - 1][c - 1] >= THRESH ? sim[r - 1][c - 1] : -1;
        var best = Math.max(dp[r - 1][c], dp[r][c - 1]);
        if (s >= 0) best = Math.max(best, dp[r - 1][c - 1] + s);
        dp[r][c] = best;
      }
    }

    var pairs = [];
    var ri = m, ci = n;
    while (ri > 0 && ci > 0) {
      var sc = sim[ri - 1][ci - 1];
      if (sc >= THRESH && Math.abs(dp[ri][ci] - (dp[ri - 1][ci - 1] + sc)) < 1e-9) {
        pairs.push([ri - 1, ci - 1]);
        ri--; ci--;
      } else if (dp[ri - 1][ci] >= dp[ri][ci - 1]) {
        ri--;
      } else {
        ci--;
      }
    }
    pairs.reverse();

    var matchedA = {}, matchedB = {};
    var modified = [], renumbered = [], unchanged = 0;
    pairs.forEach(function (p) {
      matchedA[p[0]] = true;
      matchedB[p[1]] = true;
      var before = a[p[0]], after = b[p[1]];
      if (compact(before.body) === compact(after.body)) {
        if (before.no !== after.no) renumbered.push({ no: before.no, afterNo: after.no });
        else unchanged++;
      } else {
        modified.push({ no: before.no, afterNo: after.no, before: before.body, after: after.body });
      }
    });

    var added = [], removed = [];
    b.forEach(function (c, idx) { if (!matchedB[idx]) added.push(c); });
    a.forEach(function (c, idx) { if (!matchedA[idx]) removed.push(c); });

    return {
      added: added, removed: removed, modified: modified, renumbered: renumbered,
      unchanged: unchanged, beforeCount: m, afterCount: n
    };
  }

  /* -------------------------------------------------------------- 샘플 */

  var SAMPLES = {
    broken: {
      title: '점검 예시 · 형식 결함이 있는 초안',
      note: '다중 인용 택일 위반, 다중종속항 재인용, 후행 인용, 번호 누락이 섞여 있습니다.',
      text: [
        '【청구범위】',
        '【청구항 1】 하나 이상의 센서로부터 진동 신호를 수신하는 단계; 상기 진동 신호에서 고장 주파수 성분을 추출하는 단계; 및 추출된 상기 고장 주파수 성분을 분류 모델에 입력하여 회전체의 고장 유형을 판정하는 단계를 포함하는 회전체 진단 방법.',
        '【청구항 2】 제1항에 있어서, 상기 진동 신호는 1초 내지 10초 구간에서 샘플링되는, 회전체 진단 방법.',
        '【청구항 3】 제1항 및 제2항에 있어서, 상기 분류 모델은 합성곱 신경망을 포함하는, 회전체 진단 방법.',
        '【청구항 4】 제3항에 있어서, 상기 고장 유형은 베어링 결함, 기어 결함 및 축 정렬 불량 중 적어도 하나를 포함하는, 회전체 진단 방법.',
        '【청구항 5】 제2항 내지 제4항 중 어느 한 항에 있어서, 상기 판정의 결과를 작업자 단말로 전송하는 단계를 더 포함하는, 회전체 진단 방법.',
        '【청구항 6】 제1항의 회전체 진단 방법을 실행하기 위한 프로그램을 기록한 컴퓨터 판독가능 기록매체.',
        '【청구항 7】 제6항 또는 제9항에 있어서, 상기 프로그램은 엣지 디바이스에서 실행되는, 컴퓨터 판독가능 기록매체.',
        '【청구항 9】 하나 이상의 센서; 및 상기 센서로부터 진동 신호를 수신하고 고장 유형을 판정하는 프로세서를 포함하는 회전체 진단 장치.'
      ].join('\n')
    },
    clean: {
      title: '점검 예시 · 형식이 정리된 초안',
      note: '독립항 3계열, 다중 인용은 택일식, 인용은 모두 앞 번호.',
      text: [
        '【청구범위】',
        '【청구항 1】 회전체에 장착된 센서로부터 진동 신호를 수신하는 단계; 상기 진동 신호로부터 고장 주파수 성분을 추출하는 단계; 및 상기 고장 주파수 성분을 분류 모델에 입력하여 상기 회전체의 고장 유형을 판정하는 단계를 포함하는 것을 특징으로 하는 회전체 진단 방법.',
        '【청구항 2】 제1항에 있어서, 상기 진동 신호는 1초 내지 10초 구간에서 1kHz 이상의 샘플링 주파수로 수집되는 것을 특징으로 하는 회전체 진단 방법.',
        '【청구항 3】 제1항에 있어서, 상기 고장 주파수 성분은 회전 주파수의 정수배 성분을 포함하는 것을 특징으로 하는 회전체 진단 방법.',
        '【청구항 4】 제2항 또는 제3항에 있어서, 상기 분류 모델은 합성곱 신경망인 것을 특징으로 하는 회전체 진단 방법.',
        '【청구항 5】 제4항에 있어서, 상기 판정의 결과를 작업자 단말로 전송하는 단계를 더 포함하는 것을 특징으로 하는 회전체 진단 방법.',
        '【청구항 6】 제1항 내지 제3항 중 어느 한 항에 있어서, 상기 판정의 결과를 서버에 저장하는 단계를 더 포함하는 것을 특징으로 하는 회전체 진단 방법.',
        '【청구항 7】 제1항 내지 제3항 중 어느 한 항의 방법을 실행하기 위한 프로그램을 기록한 컴퓨터 판독가능 기록매체.',
        '【청구항 8】 센서; 상기 센서로부터 진동 신호를 수신하는 입력부; 및 상기 진동 신호로부터 추출된 고장 주파수 성분을 분류 모델에 입력하여 고장 유형을 판정하는 프로세서를 포함하는 것을 특징으로 하는 회전체 진단 장치.',
        '【청구항 9】 제8항에 있어서, 상기 센서는 3축 가속도 센서인 것을 특징으로 하는 회전체 진단 장치.',
        '【청구항 10】 제8항에 있어서, 상기 프로세서는 엣지 디바이스에 포함되는 것을 특징으로 하는 회전체 진단 장치.'
      ].join('\n')
    },
    revisionBefore: {
      title: '보정 비교 · 보정 전',
      note: '10항 구성. 아래 보정 후와 비교하면 삭제·수정·관납료 증감이 계산됩니다.',
      text: [
        '【청구범위】',
        '【청구항 1】 회전체에 장착된 센서로부터 진동 신호를 수신하는 단계; 상기 진동 신호로부터 고장 주파수 성분을 추출하는 단계; 및 상기 고장 주파수 성분을 분류 모델에 입력하여 상기 회전체의 고장 유형을 판정하는 단계를 포함하는 것을 특징으로 하는 회전체 진단 방법.',
        '【청구항 2】 제1항에 있어서, 상기 진동 신호는 1초 내지 10초 구간에서 수집되는 것을 특징으로 하는 회전체 진단 방법.',
        '【청구항 3】 제1항에 있어서, 상기 고장 주파수 성분은 회전 주파수의 정수배 성분을 포함하는 것을 특징으로 하는 회전체 진단 방법.',
        '【청구항 4】 제2항에 있어서, 샘플링 주파수는 1kHz 이상인 것을 특징으로 하는 회전체 진단 방법.',
        '【청구항 5】 제3항에 있어서, 상기 분류 모델은 합성곱 신경망인 것을 특징으로 하는 회전체 진단 방법.',
        '【청구항 6】 제1항 내지 제5항 중 어느 한 항에 있어서, 상기 판정의 결과를 작업자 단말로 전송하는 단계를 더 포함하는 것을 특징으로 하는 회전체 진단 방법.',
        '【청구항 7】 제6항에 있어서, 상기 작업자 단말은 모바일 단말인 것을 특징으로 하는 회전체 진단 방법.',
        '【청구항 8】 제1항 내지 제5항 중 어느 한 항의 방법을 실행하기 위한 프로그램을 기록한 컴퓨터 판독가능 기록매체.',
        '【청구항 9】 센서; 및 상기 센서로부터 진동 신호를 수신하여 고장 유형을 판정하는 프로세서를 포함하는 것을 특징으로 하는 회전체 진단 장치.',
        '【청구항 10】 제9항에 있어서, 상기 센서는 3축 가속도 센서인 것을 특징으로 하는 회전체 진단 장치.'
      ].join('\n')
    },
    revisionAfter: {
      title: '보정 비교 · 보정 후',
      note: '불필요한 종속항 2개를 삭제하고, 6·7항을 하나로 합쳤습니다.',
      text: [
        '【청구범위】',
        '【청구항 1】 회전체에 장착된 센서로부터 진동 신호를 수신하는 단계; 상기 진동 신호로부터 고장 주파수 성분을 추출하는 단계; 및 상기 고장 주파수 성분을 분류 모델에 입력하여 상기 회전체의 고장 유형을 판정하는 단계를 포함하는 것을 특징으로 하는 회전체 진단 방법.',
        '【청구항 2】 제1항에 있어서, 상기 진동 신호는 1초 내지 10초 구간에서 1kHz 이상의 샘플링 주파수로 수집되는 것을 특징으로 하는 회전체 진단 방법.',
        '【청구항 3】 제1항에 있어서, 상기 고장 주파수 성분은 회전 주파수의 정수배 성분을 포함하는 것을 특징으로 하는 회전체 진단 방법.',
        '【청구항 4】 제3항에 있어서, 상기 분류 모델은 합성곱 신경망인 것을 특징으로 하는 회전체 진단 방법.',
        '【청구항 5】 제1항 내지 제4항 중 어느 한 항에 있어서, 상기 판정의 결과를 모바일 단말인 작업자 단말로 전송하는 단계를 더 포함하는 것을 특징으로 하는 회전체 진단 방법.',
        '【청구항 6】 제1항 내지 제5항 중 어느 한 항의 방법을 실행하기 위한 프로그램을 기록한 컴퓨터 판독가능 기록매체.',
        '【청구항 7】 센서; 및 상기 센서로부터 진동 신호를 수신하여 고장 유형을 판정하는 프로세서를 포함하는 것을 특징으로 하는 회전체 진단 장치.',
        '【청구항 8】 제7항에 있어서, 상기 센서는 3축 가속도 센서인 것을 특징으로 하는 회전체 진단 장치.'
      ].join('\n')
    }
  };

  /* -------------------------------------------------------------- 내보내기 */

  function summarize(result, fees) {
    var s = result.stats;
    var lines = [];
    lines.push('청구항 구조 점검 결과');
    lines.push('총 ' + s.total + '항 / 독립항 ' + s.independent + ' / 종속항 ' + s.dependent + ' / 다중 인용 ' + s.multi);
    lines.push('형식 점수 ' + s.score + '점 (' + s.grade + ') · 오류 ' + s.errors + ' · 주의 ' + s.warnings);
    if (fees) {
      lines.push('출원료 ' + won(fees.gross.filing) + ' · 심사청구료 ' + won(fees.gross.exam) + ' · 최초 3년 등록료 ' + won(fees.gross.reg3));
      lines.push('합계 ' + won(fees.gross.total) + (fees.rate ? ' (감경 ' + Math.round(fees.rate * 100) + '% 적용 시 ' + won(fees.net.total) + ')' : ''));
    }
    lines.push('');
    if (!result.issues.length) lines.push('발견된 형식 문제가 없습니다.');
    result.issues.forEach(function (i) {
      lines.push('[' + (i.severity === 'error' ? '오류' : i.severity === 'warn' ? '주의' : '참고') + '] ' +
        (i.claim ? '청구항 ' + i.claim + ' · ' : '') + i.message);
    });
    return lines.join('\n');
  }

  function won(n) {
    return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원';
  }

  return {
    analyze: analyze,
    parseClaims: splitClaims,
    computeFees: computeFees,
    diffClaims: diffClaims,
    summarize: summarize,
    won: won,
    FEES: FEES,
    DISCOUNTS: DISCOUNTS,
    SAMPLES: SAMPLES
  };
});
