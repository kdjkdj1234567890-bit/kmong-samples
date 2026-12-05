/* 메디마케터 OS — 광고 문구 검수 엔진
   의료 모드: 의료법 제56조② / 시행령 제23조① / 제45조의2
   일반 모드: 표시광고법 제3조 / 식품표시광고법 제8조
   ※ 참고용 규칙 엔진이며 최종 판단은 심의기관·법률 검토 영역 */

var CATS = {
  supreme: {
    name: "최상급·거짓", level: "high",
    law: "의료법 제56조②3·8 / 시행령 제23조①3·8",
    gLaw: "표시광고법 제3조①1 (거짓·과장)",
    why: "객관적 근거 없이 최고·최초·유일·1위 같은 배타적 표현을 쓰면 거짓·과장 광고로 판단됩니다",
    gWhy: "객관적 근거 없이 최고·최초·1위 같은 표현을 쓰면 표시광고법 제3조의 거짓·과장 표시로 판단됩니다",
    gFix: "최상급은 지우고 확인 가능한 사실(재료·조리법·영업 기간)로 바꿔 쓰세요",
    fix: "최상급은 지우고 확인 가능한 범위(항목·장비·경력 연수)로 바꿔 쓰세요"
  },
  guarantee: {
    name: "효과 보장", level: "high",
    law: "의료법 제56조②2 / 시행령 제23조①2",
    gLaw: "표시광고법 제3조①1 (거짓·과장)",
    why: "반드시 효과가 있다, 100% 성공, 완치, 재발 없음, 부작용 없음은 결과를 보장하는 표현으로 금지됩니다",
    gWhy: "100%, 무조건, 절대, 보장 같은 표현은 실제로 보장할 수 없는 내용을 단정해 소비자를 오인하게 하면 문제가 됩니다",
    gFix: "단정하지 말고 재료와 조리 방식, 조건을 사실대로 적으세요",
    fix: "개인차가 있습니다, 개선을 기대할 수 있습니다처럼 단정하지 않는 문장으로 바꾸세요"
  },
  beforeafter: {
    name: "전후·경험담", level: "high",
    law: "의료법 제56조②2·7 / 의료광고 심의기준",
    gLaw: "표시광고법 제3조② (추천·보증) / 공정위 추천보증 심사지침",
    why: "전후 사진을 나란히 비교하면 효과를 오인하게 할 우려가 큽니다 후기를 광고 소재로 쓰려면 동의와 대가 표시가 필요합니다",
    gWhy: "후기·사진을 광고에 쓰려면 대가와 조건을 밝혀야 하고 실제와 다르면 기만적 표시가 됩니다",
    gFix: "후기 사진은 동의와 대가 표시를 확인한 뒤 쓰고, 개별 사례는 광고로 쓰지 마세요",
    fix: "전후 비교 이미지는 빼고 개인차 안내와 시술 설명으로 대체하세요"
  },
  discount: {
    name: "할인·유인", level: "high",
    law: "의료법 제56조②13 / 시행령 제23조①13",
    gLaw: "표시광고법 제3조①2 (기만적) / 가격표시제 실시요령",
    why: "비급여 진료비용을 할인·면제한다는 내용으로 환자를 유인하는 광고는 금지입니다 일반 업종도 할인 전 가격을 부풀리면 기만적 표시가 됩니다",
    gWhy: "할인 전 가격을 부풀리거나 조건을 숨기면 기만적 표시가 되고 가격 표시 기준과 다르면 과태료 대상입니다",
    gFix: "할인은 실제 판매가와 기간, 조건을 함께 적고 할인 전 가격을 부풀리지 마세요",
    fix: "가격은 게시된 금액 그대로만 안내하고 할인·이벤트·증정 표현은 빼세요"
  },
  compare: {
    name: "비교·비방", level: "high",
    law: "의료법 제56조②4·5 / 시행령 제23조①4·5",
    gLaw: "표시광고법 제3조①3·4 (부당비교·비방)",
    why: "다른 업체와 비교해 우월하다고 표현하거나 부정적으로 언급하면 금지됩니다",
    gWhy: "다른 업체와 비교해 우월하다고 하거나 비방하면 부당비교·비방 표시로 금지됩니다",
    gFix: "비교 표현은 빼고 우리 가게의 메뉴와 서비스만 설명하세요",
    fix: "비교 대상과 비교 표현을 지우고 우리의 과정만 설명하세요"
  },
  credential: {
    name: "자격·인증", level: "high",
    law: "의료법 제56조②9·14 / 시행령 제23조①9·14",
    gLaw: "표시광고법 제3조①1 / 추천보증 심사지침",
    why: "법적 근거 없는 자격·명칭을 표방하거나 인증·보증·추천·수상을 광고에 쓰는 것은 원칙적으로 금지됩니다",
    gWhy: "근거 없는 인증·수상·추천·유명인 보증은 거짓·과장 표시가 됩니다",
    gFix: "근거 자료가 없는 인증·수상·추천은 빼세요",
    fix: "인증·수상·추천 문구는 빼고 실제 항목과 확인 가능한 사실로 대체하세요"
  },
  missing: {
    name: "필수정보 누락", level: "mid",
    law: "의료법 제56조②7 / 제45조의2",
    gLaw: "식품표시광고법 제4조·제8조 / 표시광고법 제4조",
    why: "부작용 등 중요한 정보를 빠뜨리거나 작게 표시하면 금지되고, 금액을 쓰면서 고지 기준을 밝히지 않으면 오인을 부릅니다",
    gWhy: "원산지·중량·알레르기 같은 필수 표시가 빠지면 표시 의무 위반이 됩니다",
    gFix: "원산지·중량·알레르기 안내를 메뉴 소개에 함께 넣으세요",
    fix: "부작용·개인차 안내와 비급여 비용 고지(일반 업종은 원산지·알레르기·중량)를 함께 넣으세요"
  }
};

/* ─────────── 의료 모드: 47개 패턴 ─────────── */
var P = [
  /* 최상급 */
  { c: "supreme", re: /(세계|국내|대한민국|아시아)\s*최초(로|의|인)?|최초(로|의|인)?/g, alt: "", label: "최초·유일 단정" },
  { c: "supreme", re: /최고급|최상급/g, alt: "고급", label: "최상급 표현" },
  { c: "supreme", re: /최고의|최고|최상의|최상/g, alt: "만족도가 높은", label: "최고 표현" },
  { c: "supreme", re: /최강|최대|최다|최대규모|국내\s*최대/g, alt: "규모가 큰", label: "최대·최다 표현" },
  { c: "supreme", re: /유일무이|유일한|유일/g, alt: "특화된", label: "유일 표현" },
  { c: "supreme", re: /넘버원|넘버\s*원|No\.?\s*1|no\.?\s*1/gi, alt: "만족도가 높은", label: "1위 표현" },
  { c: "supreme", re: /(?<![\d.])1\s*등|1\s*위|일등|업계\s*1위|전국\s*1위/g, alt: "만족도가 높은", label: "1위 표현" },
  { c: "supreme", re: /독보적|압도적|타의\s*추종을\s*불허|비교\s*불가/g, alt: "차별화된", label: "독보적 표현" },
  { c: "supreme", re: /최저가|업계\s*최저|가장\s*싼/g, alt: "합리적인 비용", label: "최저가 표현" },

  /* 효과 보장 */
  { c: "guarantee", re: /100\s*%\s*성공률|성공률\s*(이|은|가)?\s*100\s*%|100\s*%\s*(보장|성공|완치|만족|재발\s*없|해결)/g, alt: "높은 성공률", label: "100% 보장" },
  { c: "guarantee", re: /(9[5-9])\s*%\s*(성공|보장|만족|재발\s*없)/g, alt: "다수의 환자에게서", label: "성공률 수치 보장" },
  { c: "guarantee", re: /100\s*%/g, alt: "높은", label: "100% 단정" },
  { c: "guarantee", re: /완치|완전\s*치료|완벽\s*해결|완벽하게\s*해결/g, alt: "증상 개선", label: "완치·완벽 표현" },
  { c: "guarantee", re: /재발\s*(이|은|가)?\s*(전혀\s*)?(없|하지\s*않|걱정\s*없)(이|는|습니다|어요|고|며|음)?/g, alt: "재발 방지를 위해 관리하며", label: "재발 없음" },
  { c: "guarantee", re: /부작용\s*(이|은|가|도)?\s*(전혀\s*|거의\s*)?(없|없습니다|없어요|없음|없고|없으며|없는)/g, alt: "부작용 가능성과 주의사항을 사전에 안내하고", label: "부작용 없음" },
  { c: "guarantee", re: /부작용\s*(zero|제로|0)|무부작용/gi, alt: "부작용 가능성을 낮춘", label: "부작용 제로" },
  { c: "guarantee", re: /(통증|아픔|고통)\s*(이|은|가)?\s*(전혀\s*|하나도\s*)?없(이|는|습니다|어요|음|고|으며|지만)?|무통\s*(시술|치료)?/g, alt: "통증 부담을 줄이면서", label: "무통·통증 없음" },
  { c: "guarantee", re: /요요\s*(는|가|현상)?\s*(없|없습니다|없어요|걱정\s*없)(고|며|습니다|어요)?/g, alt: "체중 유지를 위해 관리하며", label: "요요 없음" },
  { c: "guarantee", re: /\d+\s*(주|일|개월)\s*(만에|안에|에)\s*\d+\s*(kg|킬로|㎏)/g, alt: "개인차가 있는 체중 변화", label: "기간별 감량 수치" },
  { c: "guarantee", re: /\d+\s*년(은|이나)?\s*젊어지(는|ㄴ|게)?/g, alt: "피부 결 개선을 기대할 수 있는", label: "노화 역전 표현" },
  { c: "guarantee", re: /(하루|1회|한\s*번|단\s*한\s*번|당일)\s*(만에|로)\s*(낫|완치|개선|효과|회복|완성|끝내|해결)(되며|됩니다|되어|돼요|합니다|하세요|세요|하다)?/g, alt: "꾸준히 관리하면 개선될 수 있으며", label: "즉시 효과 단정" },
  { c: "guarantee", re: /영구적(으로|인)?|평생\s*(유지|보장)/g, alt: "오래 유지되는", label: "영구·평생 보장" },
  { c: "guarantee", re: /반드시\s*(낫|효과|좋아|개선|성공)/g, alt: "개선을 기대할 수 있는", label: "반드시 효과" },
  { c: "guarantee", re: /반드시/g, alt: "가능하면", label: "반드시 표현" },
  { c: "guarantee", re: /확실(히|한|하게)[ \t]*(낫|효과|개선|완치|성공)?|확실합니다/g, alt: "기대할 수 있는", label: "확실·단정" },
  { c: "guarantee", re: /보장(합니다|해\s*드립니다|해드립니다|드립니다|한다|됩|해\s*요)?/g, alt: "목표로 하고 있습니다", label: "결과 보장" },
  { c: "guarantee", re: /절대\s*(안전|실패\s*없|아프지)/g, alt: "안전을 우선하는", label: "절대 표현" },
  { c: "guarantee", re: /실패\s*(없|하지\s*않)/g, alt: "재시술 위험을 낮춘", label: "실패 없음" },

  /* 전후·경험담 */
  { c: "beforeafter", re: /전\s*[·\/&]?\s*후\s*(사진|비교|모음|영상|이미지)(을|를)?\s*(보시면|보세요|확인하세요)?|비포\s*(앤|&|앤드)\s*애프터|before\s*[&\/]\s*after|비포애프터/gi, alt: "시술 전후 변화는 개인에 따라 차이가 있으며", label: "전후 사진 비교" },
  { c: "beforeafter", re: /(실제\s*)?(환자|고객|수술)\s*(사진|모습|얼굴)|체험\s*후기|리얼\s*후기|후기\s*(공개|모음|인증)/g, alt: "개별 사례는 게시하지 않으며", label: "환자 사진·후기 게재" },
  { c: "beforeafter", re: /치료\s*경험담|치료\s*후기|시술\s*후기\s*(공유|모음)/g, alt: "일반적인 진료 정보", label: "치료 경험담" },

  /* 할인·유인 */
  { c: "discount", re: /\d+\s*%\s*할인|할인\s*(이벤트|행사)|파격\s*(할인|가|세일)|반값|초특가|특가\s*(세일|판매)?/g, alt: "", label: "비급여 할인" },
  { c: "discount", re: /선착순|한정\s*\d*\s*명|오늘만|이번\s*(달|주)\s*만|마감\s*임박|조기\s*마감/g, alt: "", label: "선착순·한정 유인" },
  { c: "discount", re: /1\s*\+\s*1|사은품|쿠폰|상품권|포인트\s*(적립|증정)|경품/g, alt: "", label: "증정·경품" },
  { c: "discount", re: /개원\s*(기념|특가|이벤트)(으로|로)?/g, alt: "현재", label: "개원 이벤트" },
  { c: "discount", re: /무료\s*(상담|검진|진료|시술|이벤트|체험)/g, alt: "상담", label: "무료 진료·상담 유인" },
  { c: "discount", re: /이벤트\s*(진행|중)|깜짝\s*이벤트|이벤트/g, alt: "안내", label: "이벤트 유인" },

  /* 비교·비방 */
  { c: "compare", re: /(타|다른)\s*(병원|의원|치과|한의원|피부과)에서?/g, alt: "일반적인 진료에서", label: "타 병원 언급" },
  { c: "compare", re: /(다른\s*곳|타사|타\s*업체)\s*(대비|보다|와\s*비교|보다\s*낫)/g, alt: "비교 없이", label: "타사 비교" },
  { c: "compare", re: /수술\s*없이|시술\s*없이|약\s*없이/g, alt: "환자 상태에 맞춰", label: "시술법 비교" },
  { c: "compare", re: /(재수술|재시술)\s*(없|걱정\s*없|필요\s*없)/g, alt: "재시술 가능성을 낮추기 위해", label: "재수술 없음" },

  /* 자격·인증 */
  { c: "credential", re: /인증\s*(받은|획득|업체)|보증\s*(받은|된)|추천\s*(받은|된|1위)|감사장|상장|표창/g, alt: "자체 기준으로", label: "인증·보증·추천" },
  { c: "credential", re: /연예인|유명인|셀럽|모델\s*협찬|협찬\s*받/g, alt: "", label: "유명인 보증" },
  { c: "credential", re: /대한민국\s*대표|국가대표\s*(의료진|원장|병원)/g, alt: "만족도가 높은", label: "대표 표현" },
  { c: "credential", re: /(미국|독일|일본|유럽)\s*(정식\s*)?(인증|자격|연수|수료)/g, alt: "해외 연수를 마친", label: "해외 자격 표방" },
  { c: "credential", re: /특허\s*(받은|출원|등록|보유)/g, alt: "자체 프로토콜을", label: "특허 표방" },
  { c: "credential", re: /인정\s*받(았|은|는)/g, alt: "운영해 왔", label: "인정·보증 표현" }
];

/* ─────────── 일반 모드: 표시광고법 계열 ─────────── */
var GP = [
  { c: "supreme", re: /최고의|최고|최상의|최강|최저가|가장\s*싼|업계\s*최저/g, alt: "", label: "최상급 표현" },
  { c: "supreme", re: /(국내|전국|세계|업계)\s*최초|최초(로|의|인)?|유일한|유일무이/g, alt: "", label: "최초·유일 단정" },
  { c: "supreme", re: /1\s*위|1\s*등|넘버원|No\.?\s*1/gi, alt: "만족도가 높은", label: "1위 표현" },
  { c: "guarantee", re: /100\s*%|무조건|반드시|절대|보장(합니다|해드립니다|한다|됩)?/g, alt: "", label: "효과·결과 보장" },
  { c: "guarantee", re: /완벽(하게|한|해)?/g, alt: "꼼꼼하게", label: "완벽 표현" },
  { c: "guarantee", re: /(다이어트|감량|체중)\s*(보장|성공)|(\d+)\s*(주|일|개월)\s*(만에|안에)\s*(\d+)\s*(kg|킬로)/g, alt: "개인차가 있는 변화", label: "감량 수치 보장" },
  { c: "guarantee", re: /부작용\s*없|무부작용|(통증|아픔)\s*(이|은)?\s*(전혀\s*)?없/g, alt: "개인차가 있을 수 있는", label: "부작용·통증 없음" },
  { c: "beforeafter", re: /(실제|진짜)\s*(고객|손님)\s*(사진|후기)|체험\s*후기|리얼\s*후기|후기\s*(모음|인증)/g, alt: "개별 사례는 게시하지 않으며", label: "후기·사진 게재" },
  { c: "discount", re: /\d+\s*%\s*할인|반값|파격\s*(할인|세일)|초특가|특가/g, alt: "", label: "할인 표현" },
  { c: "discount", re: /선착순|한정\s*\d*\s*명|오늘만|이번\s*(달|주)\s*만|마감\s*임박/g, alt: "", label: "선착순·한정 유인" },
  { c: "discount", re: /1\s*\+\s*1|사은품|무료\s*(증정|제공|서비스)|경품/g, alt: "", label: "증정·경품" },
  { c: "discount", re: /원래\s*가격|정가\s*\d|정상가\s*\d/g, alt: "", label: "할인 전 가격 표시" },
  { c: "compare", re: /(다른\s*곳|타사|타\s*업체|옆\s*가게)\s*(보다|대비|와\s*비교|낫)/g, alt: "", label: "타사 비교" },
  { c: "compare", re: /(다른\s*곳|타사|타\s*업체)(은|는)?\s*(안\s*좋|실패|별로|못\s*함)/g, alt: "", label: "타사 비방" },
  { c: "credential", re: /인증\s*(받은|획득)|보증\s*(받은|된)|추천\s*(받은|된)|수상|대상\s*수상|표창/g, alt: "자체 기준으로", label: "인증·수상" },
  { c: "credential", re: /연예인|유명인|셀럽|방송\s*출연|방송\s*협찬/g, alt: "", label: "유명인·방송 보증" },
  { c: "credential", re: /특허\s*(받은|출원|등록|보유)|비법\s*공개/g, alt: "", label: "특허·비법 표방" },
  { c: "credential", re: /(일본|이탈리아|프랑스|미국)\s*(정통|정식|직수입)/g, alt: "직접 들여온", label: "원조·정통 표방" }
];

var LIFE_PRICE_RE = /\d[\d,]*\s*(만\s*)?원/;
var DISCOUNT_RE = /할인|이벤트|무료|파격|특가|반값|쿠폰/;
var SIDE_RE = /부작용|주의\s*사항|개인차|이상\s*반응/;
var BILLED_RE = /비급여|급여\s*항목|비급여\s*진료비|게시된\s*진료비/;
var ORIGIN_RE = /원산지|국산|수입산|알레르기|중량|함량/;

function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }

function detect(text, mode) {
  mode = mode || "medical";
  var rules = mode === "medical" ? P : GP;
  var found = [];
  for (var i = 0; i < rules.length; i++) {
    var rule = rules[i];
    var re = new RegExp(rule.re.source, rule.re.flags.indexOf("g") >= 0 ? rule.re.flags : rule.re.flags + "g");
    var m;
    while ((m = re.exec(text)) !== null) {
      if (m[0].length === 0) { re.lastIndex++; continue; }
      found.push({ start: m.index, end: m.index + m[0].length, text: m[0], cat: rule.c, alt: rule.alt, label: rule.label });
      if (m.index === re.lastIndex) re.lastIndex++;
    }
  }
  found.sort(function (a, b) { return (b.end - b.start) - (a.end - a.start) || (a.start - b.start); });
  var kept = [];
  for (var j = 0; j < found.length; j++) {
    var f = found[j], dup = false;
    for (var k = 0; k < kept.length; k++) {
      if (f.start < kept[k].end && kept[k].start < f.end) { dup = true; break; }
    }
    if (!dup) kept.push(f);
  }
  kept.sort(function (a, b) { return a.start - b.start; });

  var ctx = [];
  var trimmed = text.trim();
  if (mode === "medical") {
    if (trimmed.length > 40 && /(시술|수술|치료|레이저|리프팅|임플란트|보톡스|필러|한약|추나|도수)/.test(text) && !SIDE_RE.test(text)) {
      ctx.push({
        cat: "missing", label: "부작용·주의사항 안내 없음", text: "(문서 전체)",
        why: "시술·치료를 알리는 광고에서 부작용 등 중요한 정보를 빠뜨리면 금지됩니다 최소한 부작용 가능성과 주의사항은 진료 시 안내 문구가 필요합니다",
        fix: "문서 끝에 부작용·주의사항 안내 문장을 넣으세요"
      });
    }
    if (LIFE_PRICE_RE.test(text) && !BILLED_RE.test(text)) {
      ctx.push({
        cat: "missing", label: "비급여 진료비용 고지 없음", text: "(문서 전체)",
        why: "광고에 금액을 쓰면서 비급여 항목·고지 기준을 밝히지 않으면 실제 게시된 진료비용과 다른 금액으로 오인될 수 있습니다",
        fix: "금액을 표기할 때는 비급여 진료비용(의료기관 게시 기준) 표기를 함께 넣으세요"
      });
    }
    var months = text.match(/(?:개원|경력|임상\s*경력)\s*(\d+)\s*(개월|년)/);
    if (months && months[2] === "개월" && parseInt(months[1], 10) <= 6) {
      ctx.push({
        cat: "credential", level: "high", label: "6개월 이하 임상경력 광고", text: months[0],
        why: "임상경력 6개월 이하인 사실을 광고에 쓰는 것은 금지됩니다",
        fix: "개월 단위 경력 표현은 빼고 진료 항목 중심으로 설명하세요"
      });
    }
  } else {
    if (LIFE_PRICE_RE.test(text) && !ORIGIN_RE.test(text) && /(음식|메뉴|식당|카페|디저트|한정식|브런치)/.test(text)) {
      ctx.push({
        cat: "missing", label: "원산지·알레르기 안내 없음", text: "(문서 전체)",
        why: "음식 메뉴를 알리는 글에서 원산지와 알레르기 유발 재료 안내가 빠지면 식품표시광고법상 표시 의무를 놓치기 쉽습니다",
        fix: "메뉴 소개 끝에 원산지와 알레르기 안내 한 줄을 넣으세요"
      });
    }
  }
  return { items: kept, ctx: ctx };
}

function levelOf(item) { return item.level || CATS[item.cat].level; }

function scoreOf(items, ctx) {
  var seen = {}, list = [];
  items.forEach(function (it) {
    var key = it.cat + "|" + it.label;
    if (seen[key]) return; seen[key] = 1;
    list.push(levelOf(it));
  });
  ctx.forEach(function (c) { list.push(c.level || "mid"); });
  var order = { high: 0, mid: 1, low: 2 };
  list.sort(function (a, b) { return order[a] - order[b]; });
  var base = { high: 16, mid: 8, low: 3 }, ded = 0, w = 1;
  list.forEach(function (lv) { ded += base[lv] * w; w *= 0.72; });
  var s = Math.round(100 - ded);
  if (s < 0) s = 0;
  return s;
}

function gradeOf(s) {
  if (s >= 90) return { t: "안전권", c: "#0d7a63", d: "금지 표현이 거의 없습니다 지금 올려도 좋습니다" };
  if (s >= 70) return { t: "주의", c: "#a86400", d: "문구를 조금만 다듬으면 위험을 크게 줄일 수 있습니다" };
  if (s >= 45) return { t: "위험", c: "#c0392b", d: "그대로 올리면 행정처분과 과태료 위험이 큽니다" };
  return { t: "즉시 수정", c: "#8e1d13", d: "금지 표현이 여러 개입니다 게시 전 반드시 다시 쓰세요" };
}

function buildFixed(text, items, mode) {
  var out = "", pos = 0;
  items.forEach(function (it) {
    out += text.slice(pos, it.start);
    out += (it.alt === undefined || it.alt === null) ? it.text : it.alt;
    pos = it.end;
  });
  out += text.slice(pos);
  out = out.replace(/안내\s*안내/g, "안내")
    .replace(/([고는은도며가이을를서])\1+/g, "$1")
    .replace(/ (으로|로|이|가|은|는|을|를|와|과) (?=[가-힣])/g, " ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/^[ \t,·~]+/gm, "")
    .replace(/\n{3,}/g, "\n\n");
  if (mode !== "general") {
    out += "\n\n※ 개인에 따라 결과와 회복 기간에 차이가 있습니다 시술 전 부작용과 주의사항을 진료진에게 충분히 안내받으세요\n※ 진료비는 의료기관에 게시된 비급여 진료비용을 기준으로 안내합니다";
  }
  return out.trim();
}
