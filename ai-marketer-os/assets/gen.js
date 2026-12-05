/* 메디마케터 OS — 원고·카피·답글 생성 엔진 (서버 없이 브라우저에서만 동작) */

/* ─────────── 유틸 ─────────── */
function hasJong(w) {
  var s = String(w).replace(/[^가-힣]/g, "");
  if (!s) return false;
  var c = s.charCodeAt(s.length - 1);
  if (c < 0xac00 || c > 0xd7a3) return false;
  return (c - 0xac00) % 28 !== 0;
}
/* pair: "을/를" 처럼 받침 있음/없음 순서 */
function J(w, pair) {
  var p = pair.split("/");
  return String(w) + (hasJong(w) ? p[0] : p[1]);
}
function won(n) { return Math.round(n).toLocaleString("ko-KR") + "원"; }

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    var t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function pick(arr, rnd) { return arr[Math.floor(rnd() * arr.length)]; }

/* ─────────── 프로필 ─────────── */
var Profile = { ind: "derma", treat: 0, name: "", area: "", tone: "정중", custom: "" };

function currentIndustry() { return industryById(Profile.ind); }
function currentTreat() {
  var ind = currentIndustry();
  if (Profile.custom && Profile.custom.trim()) {
    var base = ind.treats[Profile.treat] || ind.treats[0];
    var t = JSON.parse(JSON.stringify(base));
    t.n = Profile.custom.trim();
    return t;
  }
  return ind.treats[Profile.treat] || ind.treats[0];
}
function profileName() { return (Profile.name || currentIndustry().defName).trim(); }
function profileArea() { return (Profile.area || currentIndustry().defArea).trim(); }

/* ─────────── 블로그 원고 ─────────── */
function blogTitles(t, ind, name, area, rnd) {
  var key = t.key.split("·")[0];
  if (t.n.indexOf(key) >= 0) key = "준비 과정";
  var list = [
    area + " " + t.n + ", " + key + "부터 확인하세요",
    J(t.n, "을/를") + " 찾기 전에 보는 세 가지",
    t.n + " 상담에서 가장 많이 나오는 질문 3가지",
    t.line + " " + J(t.n, "이/가") + " 답이 되는 이유",
    J(name, "이/가") + " " + t.n + "에서 먼저 보는 것"
  ];
  /* 중복 제거 후 4개 */
  var out = [], seen = {};
  list.forEach(function (x) { if (!seen[x]) { seen[x] = 1; out.push(x); } });
  return out.slice(0, 4);
}

function makeBlog(opts) {
  opts = opts || {};
  var rnd = mulberry32((opts.seed || Date.now()) >>> 0);
  var ind = currentIndustry(), t = currentTreat();
  var name = profileName(), area = profileArea();
  var tone = TONES[Profile.tone] || TONES["정중"];
  var isMed = ind.type === "medical";

  var opens = isMed
    ? [
        area + "에서 " + J(t.n, "을/를") + " 알아보시는 분들이 상담실에서 가장 많이 하시는 말씀이 있습니다",
        area + " " + t.n + " 상담을 받으러 오시는 분들의 출발점은 대부분 같습니다",
        J(t.n, "은/는") + " 이름만 들어도 비슷해 보이는데, 막상 상담을 받으면 설명이 다 다릅니다"
      ]
    : [
        area + "에서 " + J(t.n, "을/를") + " 알아보시는 분들이 자주 하시는 말씀이 있습니다",
        area + " " + t.n + "을 고민하시는 분들과 이야기해 보면 이유가 비슷합니다",
        J(t.n, "은/는") + " 사진 한 장으로는 다 알 수 없는 부분이 있습니다"
      ];

  var angleNotes = isMed
    ? [
        "그래서 오늘은 어떤 장비를 쓰는지보다, 무엇을 먼저 확인해야 하는지에 대해 적어 보겠습니다",
        "이 글은 시술을 권하는 글보다, 상담 전에 무엇을 물어보면 좋은지 정리한 글에 가깝습니다",
        "결론부터 말하면 순서가 중요합니다 강도와 횟수는 그다음 문제입니다"
      ]
    : [
        "그래서 오늘은 메뉴보다 준비 과정을 먼저 적어 보겠습니다",
        "이 글은 예약 전에 확인하면 좋은 것들을 정리한 글입니다",
        "결론부터 말하면 시간과 동선을 먼저 정하는 편이 훨씬 편합니다"
      ];

  var line = t.line;
  var body = [];
  body.push(tone.blogOpen.replace("{name}", name).replace("{area}", area));
  body.push("");
  body.push(pick(opens, rnd));
  body.push("“" + line + "”");
  body.push("");
  body.push(pick(angleNotes, rnd));
  body.push("");
  body.push(t.cause[0]);
  body.push(t.cause[1]);
  body.push("");
  body.push("[ " + J(name, "이/가") + (isMed ? " 먼저 보는 세 가지" : " 먼저 정하는 세 가지") + " ]");
  body.push("");
  for (var i = 0; i < t.points.length; i++) {
    body.push("①②③".charAt(i) + " " + t.points[i].t);
    body.push(t.points[i].d);
    body.push("");
  }
  body.push(isMed ? "[ 실제 진행 순서 ]" : "[ 이용 흐름 ]");
  body.push(t.process.join(" → "));
  body.push("");
  body.push("[ 자주 묻는 질문 ]");
  for (var q = 0; q < t.faq.length; q++) {
    body.push("Q " + t.faq[q][0]);
    body.push("A " + t.faq[q][1]);
    body.push("");
  }
  if (opts.long) {
    body.push(isMed ? "[ 상담 전에 적어 가면 좋은 것 ]" : "[ 예약 전에 정해 가면 좋은 것 ]");
    var checklist = isMed
      ? ["증상이 시작된 시점과 그전에 했던 관리", "현재 복용 중인 약과 영양제", "원하는 결과와 피할 수 없는 일정"]
      : ["방문 인원과 도착 시간", "예산 범위와 피해야 하는 재료", "원하는 분위기와 앉고 싶은 자리"];
    for (var ck = 0; ck < checklist.length; ck++) body.push("· " + checklist[ck]);
    body.push("");
  }
  body.push("[ 한 번 더 확인하세요 ]");
  body.push(t.care);
  if (isMed) {
    body.push("개인에 따라 결과와 회복 기간에 차이가 있습니다 부작용과 주의사항은 진료 시 충분히 안내받으세요");
    body.push("진료비는 의료기관에 게시된 비급여 진료비용을 기준으로 안내합니다");
  } else {
    body.push("원산지와 알레르기 유발 재료는 매장에서 확인해 주세요");
  }
  body.push("");
  body.push(tone.blogClose);
  body.push(ind.cta);

  var titles = blogTitles(t, ind, name, area, rnd);
  var tags = buildTags(t, ind, area);
  var text = titles[0] + "\n\n" + body.join("\n");
  return { title: titles[0], titles: titles, body: body.join("\n"), tags: tags, text: text };
}

function buildTags(t, ind, area) {
  var areaKey = area.replace(/\s+/g, "");
  var base = ind.tags.slice();
  var extra = t.tags.slice();
  var out = [], seen = {};
  [areaKey].forEach(function (x) { if (x && !seen[x]) { seen[x] = 1; out.push(x); } });
  base.concat(extra).forEach(function (x) { if (!seen[x]) { seen[x] = 1; out.push(x); } });
  return out.slice(0, 15).map(function (x) { return "#" + x; });
}

/* ─────────── 숏폼: 스레드 · 인스타 · 릴스 ─────────── */
function makeThreads(opts) {
  opts = opts || {};
  var rnd = mulberry32((opts.seed || Date.now()) >>> 0);
  var ind = currentIndustry(), t = currentTreat();
  var name = profileName(), area = profileArea();
  var key = t.key.split("·")[0];

  var hookA = [
    area + "에서 " + J(t.n, "을/를") + " 알아볼 때 제일 많이 나오는 착각",
    "“" + t.line + "”",
    t.n + " " + key + " 얘기만 하면 놓치는 게 있습니다"
  ];
  var p1 = [
    hookA[0] + "\n\n" + "강도부터 올리면 안 되는 이유는 간단합니다\n" + t.cause[0] + "\n\n" + J(name, "은/는") + " 상담에서 이 순서부터 봅니다",
    hookA[1] + "\n\n" + "이 한 문장에 답이 다 들어 있습니다\n" + t.cause[0] + "\n\n" + "그래서 " + t.points[0].t.replace(/을 봅니다|를 봅니다|봅니다$/, "보는 것") + "부터 시작합니다",
    hookA[2] + "\n\n" + t.cause[1] + "\n\n" + "그래서 " + J(name, "은/는") + " " + t.n + " 전에 " + key + " 상태를 먼저 봅니다"
  ];
  var p2 = [
    "정리하면 세 가지입니다\n\n① " + t.points[0].t + "\n② " + t.points[1].t + "\n③ " + t.points[2].t + "\n\n상담에서 이 셋을 안 물어보면 한 번 더 생각해 보세요",
    "상담 갈 때 이 질문은 꼭 하세요\n\n“" + t.faq[0][0] + "”\n\n" + name + "의 답은 이렇습니다\n" + t.faq[0][1],
    "“" + t.faq[1][0] + "”\n\n" + t.faq[1][1] + "\n\n이 답이 애매하면 다른 곳도 한 번 더 비교해 보세요"
  ];
  var p3 = [
    "“" + t.line + "”로 고민이 시작됐다면\n\n" + t.care + "\n\n" + area + " " + name + " 상담은 " + ind.cta.replace(/^[^\s]*\s/, ""),
    J(t.n, "은/는") + " 한 번으로 끝나는 경우가 드뭅니다\n\n" + t.faq[2][0] + " → " + t.faq[2][1] + "\n\n" + area + "에서 상담하실 분은 " + name + "로",
    "결론\n\n" + t.points[2].t + "\n\n" + t.care + "\n\n" + ind.cta
  ];

  var threads = [pick(p1, rnd), pick(p2, rnd), pick(p3, rnd)];

  var insta = [
    "📍" + area + " " + t.n,
    "",
    t.line,
    "",
    "이런 분들이 많이 찾아오십니다",
    "· " + t.points[0].t,
    "· " + t.points[1].t,
    "· " + t.points[2].t,
    "",
    "궁금한 점은 댓글보다 DM으로 주시면 순서대로 답변드립니다",
    name + " · " + ind.cta
  ].join("\n");

  var reels = [
    { t: "0~3초", s: "훅", v: t.line + " (얼굴 클로즈업 또는 공간 와이드)", n: "“" + t.line + "”" },
    { t: "3~8초", s: "문제", v: "화면에 문장 자막이 한 줄씩 올라옴", n: t.cause[0] },
    { t: "8~12초", s: "해결", v: "준비 과정이나 상담 장면 컷 3개", n: t.points[0].t + " / " + t.points[1].t },
    { t: "12~15초", s: "행동", v: "상호·위치 자막과 함께 마무리", n: area + " " + name + " · " + ind.cta }
  ];

  return { threads: threads, insta: insta, reels: reels };
}

/* ─────────── 플레이스 리뷰 답글 ─────────── */
var REPLY_BANK = {
  칭찬: {
    정중: [
      "안녕하세요 {name}입니다\n남겨주신 후기 정말 감사합니다\n{detail}\n말씀해 주신 부분은 직원들과 함께 나누고, 다음 방문 때도 편안하게 모실 수 있도록 준비하겠습니다\n{close}",
      "안녕하세요 {name}입니다\n이렇게 정성스러운 후기를 남겨 주셔서 감사합니다\n{detail}\n작은 부분까지 기억해 주셔서 힘이 납니다 다음에도 같은 마음으로 모시겠습니다\n{close}"
    ],
    친근: [
      "안녕하세요 {name}이에요\n후기 남겨 주셔서 고맙습니다\n{detail}\n이런 말씀 한 줄이 저희에겐 제일 큰 힘이에요 다음에 오실 때도 편하게 모실게요\n{close}",
      "안녕하세요 {name}이에요\n이렇게 남겨 주시다니 감사해요\n{detail}\n직원들이랑 같이 읽었어요 다음에도 기분 좋게 다녀가실 수 있게 챙길게요\n{close}"
    ],
    간결: [
      "{name}입니다\n후기 감사합니다\n{detail}\n다음에도 편하게 모시겠습니다",
      "{name}입니다\n남겨 주신 말씀 감사히 읽었습니다\n{detail}\n또 뵙겠습니다"
    ]
  },
  불만: {
    정중: [
      "안녕하세요 {name}입니다\n먼저 불편을 드려 죄송합니다\n말씀하신 상황은 원장과 함께 확인하고 있습니다\n같은 일이 반복되지 않도록 절차를 다시 점검하겠습니다\n구체적인 경위는 글로 답하기 어려워 대표번호로 연락 주시면 자세히 안내드리겠습니다\n다시 한 번 사과드립니다",
      "안녕하세요 {name}입니다\n기다리시고 불편하셨던 점 진심으로 사과드립니다\n말씀해 주신 부분은 관련 직원과 확인했고, 예약과 안내 순서를 다시 정리하고 있습니다\n시간을 내어 이야기해 주시면 직접 설명드리고 싶습니다\n대표번호로 연락 주시면 정중히 모시겠습니다"
    ],
    친근: [
      "안녕하세요 {name}이에요\n불편하셨다니 정말 죄송해요\n말씀해 주신 부분은 원장님이랑 같이 살펴보고 있어요\n같은 일이 생기지 않게 순서를 다시 정리할게요\n자세한 이야기는 대표번호로 주시면 차분히 설명드릴게요\n정말 죄송합니다",
      "안녕하세요 {name}이에요\n기다리시게 해서 너무 죄송해요\n바로 확인해서 개선할게요\n혹시 괜찮으시면 대표번호로 연락 주세요 직접 사과드리고 싶어요\n다시 한 번 죄송합니다"
    ],
    간결: [
      "{name}입니다\n불편을 드려 죄송합니다\n확인 후 개선하겠습니다\n자세한 경위는 대표번호로 연락 주시면 안내드리겠습니다",
      "{name}입니다\n기다리시게 해서 죄송합니다\n순서를 다시 점검하겠습니다\n연락 주시면 직접 설명드리겠습니다"
    ]
  },
  문의: {
    정중: [
      "안녕하세요 {name}입니다\n문의 남겨 주셔서 감사합니다\n말씀하신 내용은 상태에 따라 안내가 달라집니다\n정확한 안내를 위해 대표번호로 연락 주시거나 상담을 예약해 주시면 자세히 설명드리겠습니다\n{close}",
      "안녕하세요 {name}입니다\n궁금한 점 남겨 주셔서 감사합니다\n{answer}\n더 자세한 내용은 전화 상담으로 안내드리겠습니다\n{close}"
    ],
    친근: [
      "안녕하세요 {name}이에요\n물어봐 주셔서 고맙습니다\n{answer}\n상태에 따라 조금씩 달라서요 편하게 전화 주시면 자세히 알려드릴게요\n{close}",
      "안녕하세요 {name}이에요\n궁금하셨던 점 남겨 주셔서 감사해요\n{answer}\n더 궁금한 건 전화로 물어보셔도 돼요\n{close}"
    ],
    간결: [
      "{name}입니다\n문의 감사합니다\n{answer}\n정확한 안내는 전화로 도와드리겠습니다",
      "{name}입니다\n{answer}\n자세한 내용은 전화 상담으로 안내드립니다"
    ]
  }
};

function reviewType(text) {
  var t = (text || "");
  if (/(환불|불친절|짜증|실망|최악|별로|아쉽|불편|기다|늦|안\s*좋|엉망|과장|바가지)/.test(t)) return "불만";
  if (/(예약|변경|취소|시간|주말|몇\s*시|언제)/.test(t)) return "예약";
  if (/(얼마|가격|비용|가능|되나요|궁금|문의|\?)/.test(t)) return "문의";
  return "칭찬";
}

function pickDetail(text, type, ind, t) {
  var t2 = (text || "").trim();
  if (type === "불만") return "말씀하신 부분은 " + (t2.length > 6 ? "“" + t2.slice(0, 28) + "”" : "불편하셨던 부분") + " 그대로 확인하겠습니다";
  var bits = [];
  if (/(친절|설명|상담)/.test(t2)) bits.push("설명이 편했다는 말씀");
  if (/(깔끔|청결|정갈|깨끗)/.test(t2)) bits.push("공간이 깔끔했다는 말씀");
  if (/(빠르|바로|금방|대기)/.test(t2)) bits.push("기다림 없이 진행됐다는 말씀");
  if (/(효과|좋아|만족|달라|편해|시원)/.test(t2)) bits.push("결과에 만족하셨다는 말씀");
  if (/(가격|합리|저렴)/.test(t2)) bits.push("비용이 합리적이었다는 말씀");
  if (!bits.length) bits.push(t.points[0].t.replace(/봅니다$/, "보는 점"));
  return "특히 " + bits.slice(0, 2).join("하고 ") + " 기억에 남습니다";
}

function makeReplies(opts) {
  var src = (opts.text || "").trim();
  var ind = currentIndustry(), t = currentTreat();
  var name = profileName();
  var type = opts.type || reviewType(src);
  var tone = opts.tone || Profile.tone;
  if (!REPLY_BANK[type]) type = "칭찬";
  if (!REPLY_BANK[type][tone]) tone = "정중";
  var close = (TONES[tone] || TONES["정중"]).replyClose.replace("{name}", name);
  var answer = t.faq[0][0] && new RegExp(t.faq[0][0].slice(0, 4)).test(src)
    ? t.faq[0][1]
    : "문의하신 내용은 " + t.n + " 기준으로 안내드릴 수 있습니다";
  var detail = pickDetail(src, type, ind, t);
  var out = REPLY_BANK[type][tone].map(function (tpl) {
    return tpl.replace(/\{name\}/g, name).replace(/\{detail\}/g, detail)
      .replace(/\{close\}/g, close).replace(/\{answer\}/g, answer)
      .replace(/\{m\}/g, t.n);
  });
  /* 답글 3안 보장 */
  if (out.length === 1) {
    out.push(out[0].replace("감사합니다", "진심으로 감사드립니다"));
  }
  if (out.length === 2) {
    var third = REPLY_BANK[type]["간결"] ? REPLY_BANK[type]["간결"][0] : out[0];
    third = third.replace(/\{name\}/g, name).replace(/\{detail\}/g, "").replace(/\{close\}/g, "").replace(/\{answer\}/g, answer).replace(/\{m\}/g, t.n);
    third = third.replace(/\n{2,}/g, "\n").replace(/\n\s*\n/g, "\n").trim();
    if (out.indexOf(third) < 0) out.push(third);
  }
  return { type: type, items: out.slice(0, 3) };
}

/* ─────────── 인건비 절감 계산 ─────────── */
function calcROI(o) {
  var salary = +o.salary || 2500000;
  var burden = +o.burden || 12;
  var auto = +o.auto || 490000;
  var count = +o.count || 20;
  var minutes = +o.minutes || 90;
  var setup = +o.setup || 490000;

  var staffCost = salary * (1 + burden / 100);
  var monthlySave = staffCost - auto;
  var yearSave = monthlySave * 12;
  var threeYear = yearSave * 3 - setup;
  var hours = count * minutes / 60;
  var days = Math.round(hours / 8 * 10) / 10;
  var paybackDays = monthlySave > 0 ? Math.max(1, Math.round(setup / monthlySave * 30)) : 0;
  var agency = 2000000;
  return {
    staffCost: Math.round(staffCost),
    auto: auto,
    agency: agency,
    setup: setup,
    monthlySave: Math.round(monthlySave),
    yearSave: Math.round(yearSave),
    threeYear: Math.round(threeYear),
    hours: Math.round(hours),
    paybackDays: paybackDays,
    perPiece: count ? Math.round(auto / count) : 0,
    staffPerPiece: count ? Math.round(staffCost / count) : 0,
    ratio: Math.round((auto / staffCost) * 100)
  };
}

/* ─────────── 데모용 위반 예시 ─────────── */
function violationSample(indId) {
  var map = {
    derma: "국내 최초 리프팅 장비를 도입해 100% 성공을 보장합니다\n부작용은 전혀 없고 당일 바로 일상생활이 가능합니다\n전후 사진을 보시면 차이를 바로 아실 수 있습니다\n이번 달 개원 기념으로 50% 할인 이벤트, 선착순 20명",
    dental: "국내 최초 원데이 임플란트, 통증 없이 하루 만에 완성됩니다\n100% 성공률을 보장하며 재수술 걱정이 없습니다\n다른 병원에서 실패한 분들도 저희를 찾아주십니다\n개원 기념 50만원 파격 할인, 선착순 30명",
    kmedi: "2주에 5kg 감량을 보장합니다 요요는 없습니다\n허리 통증을 완치하고 재발 없이 관리해 드립니다\n대한민국 대표 한의원으로 인정받았습니다\n첫 방문 무료 상담, 이번 달 30% 할인 이벤트",
    food: "광주에서 최고로 맛있는 한정식집입니다\n100% 국내산 재료만 사용하고 방부제는 절대 넣지 않습니다\n옆 가게보다 훨씬 낫습니다\n이번 주 선착순 30팀 30% 할인",
    cafe: "수완동 최고의 카페, 전국 1위 원두를 사용합니다\n모든 음료 100% 만족 보장\n방문 후기 남기면 쿠폰 증정, 선착순 50명\n다른 카페보다 훨씬 저렴합니다",
    hair: "대전에서 가장 잘하는 미용실, 1등 헤어샵입니다\n손상 없이 100% 원하는 색으로 완벽하게 나옵니다\n첫 방문 30% 할인, 선착순 예약\n다른 곳에서 망한 머리도 책임집니다",
    pilates: "8주 만에 10kg 감량을 보장합니다\n허리 통증을 완치하고 재발 없이 관리합니다\n송파 1위 필라테스, 최고의 강사진\n체험 수업 무료, 선착순 20명"
  };
  return map[indId] || map.derma;
}
