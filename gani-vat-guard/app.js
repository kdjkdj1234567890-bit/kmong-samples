/* 간이과세자 부가세 계산기 — 계산 코어 + UI (외부 의존성 없음)
 * 기준 확인일: 2026-12-31 · 출처: 국세청(nts.go.kr) 안내 페이지, 국가법령정보센터(law.go.kr) 부가가치세법·시행령
 * 문의: 참고용 모의 계산이며 최종 신고는 홈택스/세무사 확인 권장
 */
(function (global) {
  'use strict';

  /* ------------------------------------------------------------------
   * 1. 공식 기준값
   * ------------------------------------------------------------------ */
  var INFO = {
    CHECKED_AT: '2026-12-31',
    EXEMPT_LIMIT: 48000000,   // 납부의무 면제 기준 (미만) — 부가가치세법 제69조①
    GANI_LIMIT: 104000000,    // 간이과세 적용 기준 (미만) — 부가가치세법 시행령 제109조① (2024.2.29 개정)
    REALTY_LIMIT: 48000000,   // 부동산임대업·과세유흥장소 간이과세 기준 (미만) — 부가가치세법 제61조①3호
    EFILE_CREDIT: 5000,       // 홈택스 직접 전자신고 세액공제
    // 신용카드매출전표등 발행세액공제: 1,000분율(13 = 1.3%, 10 = 1.0%) · 연 한도
    // 2026.12.22 개정(법률 제22149호)으로 우대(1.3%·1,000만원)가 2027.12.31까지 연장됨
    CARD_RATE_PERMILLE: { '2026': 13, '2027': 13, '2028': 10 },
    CARD_LIMIT: { '2026': 10000000, '2027': 10000000, '2028': 5000000 },
    PERIODS: {
      '2026': { label: '2026년 과세기간 (2026.1.1~12.31 공급분)', due: '2027-01-25' },
      '2027': { label: '2027년 과세기간 (2027.1.1~12.31 공급분)', due: '2028-01-25' },
      '2028': { label: '2028년 이후 과세기간 (연 1회 확정신고 기준)', due: '2029-01-25' }
    }
  };

  /* 업종별 부가가치율 (2021.7.1 이후 공급분 — 국세청 안내·시행령 제111조②)
   * rate: 부가가치율 %, consumer: 주로 소비자 상대(영수증 발급·카드발행세액공제 기본 대상), limit: 간이과세 기준금액(미만)
   */
  var GROUPS = [
    {
      id: 'retail_food',
      label: '소매업·재생용 재료수집 및 판매업·음식점업',
      short: '소매·음식점',
      rate: 15,
      consumer: true,
      limit: 104000000
    },
    {
      id: 'mfg',
      label: '제조업·농업·임업·어업·소화물 전문 운송업',
      short: '제조·농림어업·소화물운송',
      rate: 20,
      consumer: false,
      limit: 104000000
    },
    {
      id: 'lodging',
      label: '숙박업',
      short: '숙박업',
      rate: 25,
      consumer: true,
      limit: 104000000
    },
    {
      id: 'construct',
      label: '건설업·운수 및 창고업(소화물 전문 운송업 제외)·정보통신업',
      short: '건설·운수·정보통신',
      rate: 30,
      consumer: false,
      limit: 104000000
    },
    {
      id: 'finance',
      label: '금융·보험 관련 서비스업, 전문·과학 및 기술서비스업(인물사진·행사용 영상 촬영업 제외), 사업시설관리·사업지원 및 임대서비스업, 부동산 관련 서비스업',
      short: '금융·전문서비스·부동산서비스',
      rate: 40,
      consumer: false,
      limit: 104000000
    },
    {
      id: 'realty',
      label: '부동산임대업',
      short: '부동산임대업',
      rate: 40,
      consumer: false,
      limit: 48000000
    },
    {
      id: 'other_service',
      label: '그 밖의 서비스업',
      short: '그 밖의 서비스업',
      rate: 30,
      consumer: true,
      limit: 104000000
    }
  ];

  var PRESETS = {
    cafe: {
      label: '카페 (음식점 15%)',
      period: '2026', groupId: 'retail_food',
      supply: 70000000, purchase: 30000000, card: 40000000,
      cardCreditEligible: true, eFile: true
    },
    retail: {
      label: '온라인 소매 (15%)',
      period: '2026', groupId: 'retail_food',
      supply: 45000000, purchase: 10000000, card: 30000000,
      cardCreditEligible: true, eFile: true
    },
    freelance: {
      label: '프리랜서·기타서비스 (30%)',
      period: '2026', groupId: 'other_service',
      supply: 60000000, purchase: 8000000, card: 0,
      cardCreditEligible: false, eFile: true
    }
  };

  var SOURCES = [
    {
      name: '국세청 — 부가가치세 세율·간이과세자 업종별 부가가치율 (2021.7.1 이후)',
      url: 'https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?cntntsId=7696'
    },
    {
      name: '국세청 — 부가가치세 세액계산 흐름도 (간이과세자 계산식)',
      url: 'https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?cntntsId=7693&mi=2226'
    },
    {
      name: '국세청 보도자료(2024.6.18) — 간이과세 기준금액 1억 400만원 상향·일반/간이 비교표',
      url: 'https://www.nts.go.kr/nts/na/ntt/selectNttInfo.do?bbsId=1028&mi=2201&nttSn=1335068'
    },
    {
      name: '국세청 자주묻는 Q&A — 간이과세 (기준금액·납부면제·세금계산서·부가가치율)',
      url: 'https://call.nts.go.kr/call/qna/selectQnaInfo.do?ctgId=CTG11937&mi=1329'
    },
    {
      name: '국세청 — 간이과세자 납부면제 (4,800만원 미만·12개월 환산)',
      url: 'https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?cntntsId=7802&mi=6583'
    },
    {
      name: '국세청 — 부가가치세 신고안내 매뉴얼 (전자신고 5,000원·전자세금계산서 발급세액공제·카드발행세액공제 1.3%)',
      url: 'https://www.nts.go.kr/comm/nttFileDownload.do?fileKey=46d636c4ff6b4f035a82ab518eabc553'
    },
    {
      name: '부가가치세법 제63조(간이과세자의 과세표준과 세액) — 국가법령정보센터',
      url: 'https://law.go.kr/LSW/lsLinkProc.do?joLnkStr=%EC%A0%9C63%EC%A1%B0&lsNm=%EB%B6%80%EA%B0%80%EA%B0%80%EC%B9%98%EC%84%B8%EB%B2%95&mode=11'
    },
    {
      name: '부가가치세법 제46조(신용카드 등의 사용에 따른 세액공제 등) — 2027.1.1 시행 개정 반영',
      url: 'https://www.law.go.kr/LSW/lsLinkProc.do?efYd=20270101&joNo=004600&lsNm=%EB%B6%80%EA%B0%80%EA%B0%80%EC%B9%98%EC%84%B8%EB%B2%95&mode=11'
    },
    {
      name: '부가가치세법 시행령 제109조(간이과세의 적용 범위 — 1억 400만원)',
      url: 'https://www.law.go.kr/LSW/lsLinkProc.do?joNo=010900&lsClsCd=L&lsNm=%EB%B6%80%EA%B0%80%EA%B0%80%EC%B9%98%EC%84%B8%EB%B2%95+%EC%8B%9C%ED%96%89%EB%A0%B9&mode=11'
    },
    {
      name: '부가가치세법 제69조(간이과세자에 대한 납부의무의 면제)',
      url: 'https://www.law.go.kr/LSW/lsLinkProc.do?joNo=006900&lsNm=%EB%B6%80%EA%B0%80%EA%B0%80%EC%B9%98%EC%84%B8%EB%B2%95&mode=11'
    }
  ];

  /* ------------------------------------------------------------------
   * 2. 계산 코어
   * ------------------------------------------------------------------ */
  function toAmount(v) {
    if (typeof v === 'number') return isFinite(v) && v > 0 ? Math.floor(v) : 0;
    var d = String(v == null ? '' : v).replace(/[^\d]/g, '');
    if (!d) return 0;
    var n = Number(d);
    return isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }

  function getGroup(id) {
    for (var i = 0; i < GROUPS.length; i++) {
      if (GROUPS[i].id === id) return GROUPS[i];
    }
    return GROUPS[0];
  }

  function getPeriod(id) {
    return INFO.PERIODS[id] ? id : '2026';
  }

  function dueLabel(dueISO) {
    var p = dueISO.split('-');
    var y = Number(p[0]), m = Number(p[1]), d = Number(p[2]);
    var dt = new Date(Date.UTC(y, m - 1, d));
    var wd = ['일', '월', '화', '수', '목', '금', '토'][dt.getUTCDay()];
    return y + '년 ' + m + '월 ' + d + '일(' + wd + ')';
  }

  /**
   * 간이과세자 부가가치세 모의 계산
   * @param {object} input {period, groupId, supply, purchase, card, cardCreditEligible, eFile}
   */
  function calcGaniVat(input) {
    input = input || {};
    var period = getPeriod(input.period);
    var group = getGroup(input.groupId);
    var supply = toAmount(input.supply);
    var purchase = toAmount(input.purchase);
    var card = toAmount(input.card);
    var cardEligible = !!input.cardCreditEligible;
    var eFile = input.eFile !== false;

    var limit = group.limit;
    var isGaniTarget = supply < limit;                     // 미만 기준 (제61조①)
    var isExempt = isGaniTarget && supply < INFO.EXEMPT_LIMIT; // 미만 기준 (제69조①)

    // (1) 매출세액 = 공급대가 × 업종별 부가가치율 × 10%  (제63조②)
    var ratePct = group.rate;
    var outputTax = Math.floor(supply * ratePct / 1000);   // ratePct% × 10% = ratePct/1000

    // (2) 매입세액(세금계산서등 수취세액공제) = 매입 공급대가 × 0.5% (제63조③1호)
    var purchaseCreditFull = Math.floor(purchase * 5 / 1000);

    // (3) 신용카드매출전표등 발행세액공제 = 발행분 × 1.3%(2026·2027년 공급분) 또는 1.0%(2028년 이후 공급분), 연 한도
    var cardRatePermille = INFO.CARD_RATE_PERMILLE[period];
    var cardLimit = INFO.CARD_LIMIT[period];
    var cardCreditFull = cardEligible ? Math.min(Math.floor(card * cardRatePermille / 1000), cardLimit) : 0;

    // (4) 공제 합계액은 납부세액 한도 (초과분 환급 없음 — 제63조⑥)
    var remain = outputTax;
    var purchaseCredit = Math.min(purchaseCreditFull, remain); remain -= purchaseCredit;
    var cardCredit = Math.min(cardCreditFull, remain); remain -= cardCredit;
    var eFileCredit = eFile ? Math.min(INFO.EFILE_CREDIT, remain) : 0; remain -= eFileCredit;

    var taxBeforeExemption = remain;
    var taxPayable = isExempt ? 0 : taxBeforeExemption;

    // (5) 일반과세자 전환 가정 단순 비교 (의제매입세액·재고품 공제 등 미반영)
    var genOutputTax = Math.floor(supply * 10 / 110);
    var genInputTax = Math.floor(purchase * 10 / 110);
    var genBase = genOutputTax - genInputTax;
    var genCardCredit = 0, genEFileCredit = 0, genTaxPayable = 0, genRefund = 0;
    if (genBase <= 0) {
      genRefund = -genBase;
    } else {
      var gRemain = genBase;
      genCardCredit = Math.min(cardEligible ? Math.min(Math.floor(card * cardRatePermille / 1000), cardLimit) : 0, gRemain);
      gRemain -= genCardCredit;
      genEFileCredit = eFile ? Math.min(INFO.EFILE_CREDIT, gRemain) : 0;
      gRemain -= genEFileCredit;
      genTaxPayable = gRemain;
    }

    var mainTax = isGaniTarget ? taxPayable : genTaxPayable;
    var savings = genTaxPayable - taxPayable; // 양수면 간이과세가 유리(일반과세 단순 비교 기준)

    return {
      period: period,
      periodLabel: INFO.PERIODS[period].label,
      due: INFO.PERIODS[period].due,
      dueText: dueLabel(INFO.PERIODS[period].due),
      group: group,
      ratePct: ratePct,
      supply: supply,
      purchase: purchase,
      card: card,
      cardCreditEligible: cardEligible,
      eFile: eFile,
      limit: limit,
      isGaniTarget: isGaniTarget,
      isExempt: isExempt,
      outputTax: outputTax,
      purchaseCreditFull: purchaseCreditFull,
      purchaseCredit: purchaseCredit,
      cardRatePermille: cardRatePermille,
      cardLimit: cardLimit,
      cardCreditFull: cardCreditFull,
      cardCredit: cardCredit,
      eFileCredit: eFileCredit,
      taxBeforeExemption: taxBeforeExemption,
      taxPayable: taxPayable,
      mainTax: mainTax,
      savings: savings,
      general: {
        outputTax: genOutputTax,
        inputTax: genInputTax,
        base: genBase,
        cardCredit: genCardCredit,
        eFileCredit: genEFileCredit,
        taxPayable: genTaxPayable,
        refund: genRefund
      }
    };
  }

  /* ------------------------------------------------------------------
   * 3. 표시용 포맷 · 요약문 · CSV · 체크리스트
   * ------------------------------------------------------------------ */
  function fmtWon(n) {
    var num = Math.round(Number(n) || 0);
    return num.toLocaleString('ko-KR') + '원';
  }

  function fmtRate(permille) {
    return (permille / 10).toFixed(1) + '%';
  }

  function buildSummary(r) {
    var L = [];
    L.push('[간이과세자 부가세 모의계산]');
    L.push('· 과세기간: ' + r.periodLabel);
    L.push('· 업종: ' + r.group.label + ' (부가가치율 ' + r.ratePct + '%)');
    L.push('· 공급대가: ' + fmtWon(r.supply));
    L.push('· 세금계산서등 수취 매입액: ' + fmtWon(r.purchase));
    L.push('· 신용카드·현금영수증 발행분: ' + fmtWon(r.card) + (r.cardCreditEligible ? '' : ' (카드발행세액공제 미적용)'));
    L.push('---');
    if (r.isGaniTarget) {
      L.push('· 매출세액: ' + fmtWon(r.outputTax) + ' (공급대가 × ' + r.ratePct + '% × 10%)');
      L.push('· 매입세액 공제: ' + fmtWon(r.purchaseCredit) + ' (매입 공급대가 × 0.5%)');
      L.push('· 카드발행세액공제: ' + fmtWon(r.cardCredit) + ' (발행분 × ' + fmtRate(r.cardRatePermille) + ')');
      L.push('· 전자신고 세액공제: ' + fmtWon(r.eFileCredit));
      if (r.isExempt) {
        L.push('· 예상 납부세액: 0원 — 납부의무 면제 (공급대가 4,800만원 미만, 신고는 필수)');
        L.push('· 면제 전 계산세액: ' + fmtWon(r.taxBeforeExemption));
      } else {
        L.push('· 예상 납부세액: ' + fmtWon(r.taxPayable));
      }
      L.push('· 일반과세 전환 시(단순 비교): ' + fmtWon(r.general.taxPayable) + (r.savings >= 0 ? ' → 간이과세로 ' + fmtWon(r.savings) + ' 적음' : ' → 일반과세가 ' + fmtWon(-r.savings) + ' 적음'));
      L.push('· 납부면제: ' + (r.isExempt ? '해당 (공급대가 4,800만원 미만)' : '해당 없음 (공급대가 4,800만원 이상)'));
    } else {
      L.push('· 간이과세 대상 아님 (공급대가 ' + fmtWon(r.supply) + ' ≥ 기준 ' + fmtWon(r.limit) + ')');
      L.push('· 일반과세자 추정 납부세액: ' + fmtWon(r.general.taxPayable) + (r.general.refund > 0 ? ' (환급 추정 ' + fmtWon(r.general.refund) + ')' : ''));
      L.push('· 일반과세 계산: 매출세액 ' + fmtWon(r.general.outputTax) + ' − 매입세액 ' + fmtWon(r.general.inputTax) + ' − 카드공제 ' + fmtWon(r.general.cardCredit) + ' − 전자신고 ' + fmtWon(r.general.eFileCredit));
    }
    L.push('· 신고기한: ' + r.dueText + '까지');
    L.push('* 참고용 모의 계산 — 최종 신고는 홈택스/세무사 확인');
    return L.join('\n');
  }

  function csvCell(v) {
    var s = String(v == null ? '' : v);
    if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function buildCsv(r) {
    var rows = [];
    rows.push(['구분', '항목', '값', '비고']);
    rows.push(['입력', '과세기간', r.period, r.periodLabel]);
    rows.push(['입력', '업종', r.group.short, r.group.label + ' / 부가가치율 ' + r.ratePct + '%']);
    rows.push(['입력', '공급대가(부가세 포함)', r.supply, '']);
    rows.push(['입력', '세금계산서등 수취 매입액(공급대가)', r.purchase, '']);
    rows.push(['입력', '신용카드·현금영수증 발행분', r.card, r.cardCreditEligible ? '카드발행세액공제 대상 체크' : '카드발행세액공제 미적용']);
    rows.push(['입력', '홈택스 전자신고 세액공제 반영', r.eFile ? '예' : '아니오', '5,000원']);
    rows.push(['판정', '간이과세 대상', r.isGaniTarget ? '예' : '아니오', '기준 ' + r.limit + '원 미만']);
    rows.push(['판정', '납부의무 면제', r.isExempt ? '예' : '아니오', '기준 48,000,000원 미만']);
    rows.push(['계산', '매출세액', r.outputTax, '공급대가 × ' + r.ratePct + '% × 10%']);
    rows.push(['계산', '매입세액 공제', r.purchaseCredit, '매입 공급대가 × 0.5%']);
    rows.push(['계산', '신용카드·현금영수증 발행세액공제', r.cardCredit, '발행분 × ' + fmtRate(r.cardRatePermille) + ' (연 한도 ' + r.cardLimit + '원)']);
    rows.push(['계산', '전자신고 세액공제', r.eFileCredit, '5,000원 (공제 후 납부세액 한도)']);
    rows.push(['계산', '면제 전 납부세액', r.taxBeforeExemption, '']);
    rows.push(['결과', '예상 납부세액(간이과세)', r.taxPayable, r.isExempt ? '납부의무 면제' : '']);
    rows.push(['비교', '일반과세 전환 시 매출세액', r.general.outputTax, '공급대가 × 10/110']);
    rows.push(['비교', '일반과세 전환 시 매입세액', r.general.inputTax, '매입 공급대가 × 10/110']);
    rows.push(['비교', '일반과세 전환 시 카드발행세액공제', r.general.cardCredit, '']);
    rows.push(['비교', '일반과세 전환 시 납부세액(단순)', r.general.taxPayable, r.general.refund > 0 ? '환급 추정 ' + r.general.refund + '원' : '의제매입세액 등 미반영']);
    rows.push(['비교', '간이과세 절감액(단순)', r.savings, '양수면 간이과세 유리']);
    rows.push(['일정', '확정신고 기한', r.due, r.dueText]);
    rows.push(['안내', '기준 확인일', INFO.CHECKED_AT, '국세청·국가법령정보센터 공식 자료']);
    rows.push(['안내', '면책', '참고용 모의 계산', '최종 신고는 홈택스/세무사 확인 권장']);
    return '\uFEFF' + rows.map(function (row) {
      return row.map(csvCell).join(',');
    }).join('\r\n');
  }

  function buildChecklist(r) {
    var items = [];
    var consumer = r.group.consumer;

    items.push({
      type: 'due',
      title: '확정신고 기한',
      text: r.dueText + '까지 · 홈택스 > 신고/납부 > 부가가치세 신고(간이과세자)'
    });

    if (!r.isGaniTarget) {
      items.push({
        type: 'warn',
        title: '간이과세 대상 아님',
        text: '공급대가 ' + fmtWon(r.supply) + ' ≥ 기준금액 ' + fmtWon(r.limit) + ' → 일반과세자로 1기·2기 예정·확정 신고 (매입세액 전액 공제·환급 가능)'
      });
    } else if (r.isExempt) {
      items.push({
        type: 'ok',
        title: '납부의무 면제',
        text: '공급대가 4,800만원 미만 → 납부세액 0원 · 단, 신고는 반드시 해야 함'
      });
      items.push({
        type: 'warn',
        title: '면제 제외 항목',
        text: '재고납부세액과 가산세(사업자 미등록 등)는 납부면제 대상이 아님'
      });
    } else {
      items.push({
        type: 'info',
        title: '납부의무 있음',
        text: '공급대가 4,800만원 이상 → 예상 납부세액 ' + fmtWon(r.taxPayable)
      });
    }

    if (r.isGaniTarget) {
      if (consumer) {
        items.push({
          type: 'info',
          title: '영수증 발급 업종',
          text: '주로 소비자를 상대하는 사업(소매·음식·숙박 등) → 세금계산서 대신 영수증 발급 · 카드발행세액공제 대상'
        });
      } else if (r.supply >= INFO.EXEMPT_LIMIT) {
        items.push({
          type: 'info',
          title: '세금계산서 발급의무',
          text: '공급대가 4,800만원 이상 → 다음 해 7월 1일부터 1년간 세금계산서 발급의무 · 전자세금계산서 발급 시 건당 200원(연 100만원 한도) 발급세액공제'
        });
        items.push({
          type: 'info',
          title: '예정신고',
          text: '1~6월에 세금계산서를 발급했다면 7월 25일까지 예정신고·납부'
        });
      } else {
        items.push({
          type: 'info',
          title: '영수증 발급',
          text: '공급대가 4,800만원 미만 → 세금계산서 발급 불가 · 영수증 발급 · 1~6월분 예정부과(고지) 여부 홈택스 확인'
        });
      }

      items.push({
        type: r.purchase > 0 ? 'ok' : 'info',
        title: '매입세액 공제 ' + fmtWon(r.purchaseCredit),
        text: r.purchase > 0
          ? '세금계산서·신용카드매출전표 등 수취 매입액(공급대가) × 0.5% · 매입처별 세금계산서합계표 또는 신용카드매출전표등 수령명세서 제출'
          : '세금계산서·신용카드매출전표 등 수취분이 있으면 공급대가 × 0.5% 공제 (매입처별 합계표·수령명세서 제출)'
      });

      if (r.card > 0) {
        if (r.cardCreditEligible) {
          items.push({
            type: 'ok',
            title: '카드발행세액공제 ' + fmtWon(r.cardCredit),
            text: '신용카드·현금영수증 발행분 × ' + fmtRate(r.cardRatePermille) + ' (연 한도 ' + fmtWon(r.cardLimit) + ') · 발행분을 납부세액에서 차감'
          });
        } else {
          items.push({
            type: 'warn',
            title: '카드발행세액공제 미반영',
            text: '발행분 ' + fmtWon(r.card) + ' 입력됨 · 영수증 발급대상 간이과세자이거나 주로 소비자 상대 업종이면 대상 체크'
          });
        }
      }
    }

    items.push({
      type: 'info',
      title: '의제매입세액 공제 없음',
      text: '간이과세자는 2021.7.1 이후 공급받은 분부터 의제매입세액 공제 대상이 아님'
    });
    items.push({
      type: 'info',
      title: '환급 없음',
      text: '매입세액·공제세액이 매출세액을 넘어도 초과분은 환급되지 않음 (제63조⑥)'
    });

    if (r.isGaniTarget) {
      items.push({
        type: 'info',
        title: '일반과세 전환 비교(단순)',
        text: '같은 매출·매입이면 일반과세 추정 ' + fmtWon(r.general.taxPayable) + (r.general.refund > 0 ? ' (환급 추정 ' + fmtWon(r.general.refund) + ')' : '') + ' · 차이 ' + fmtWon(Math.abs(r.savings)) + (r.savings >= 0 ? ' (간이과세가 적음)' : ' (일반과세가 적음)') + ' · 의제매입세액·재고품 공제 등 미반영'
      });
      if (r.supply >= r.limit * 0.95) {
        items.push({
          type: 'warn',
          title: '일반과세 전환 임박',
          text: '공급대가가 기준금액 ' + fmtWon(r.limit) + '에 근접 → 다음 해 7월 1일 일반과세자 전환 가능 · 세금계산서 발급·매입세액 전액 공제 검토'
        });
      }
    }

    items.push({
      type: r.eFile ? 'ok' : 'info',
      title: '전자신고 세액공제 ' + fmtWon(r.eFile ? r.eFileCredit : 0),
      text: '홈택스에서 직접 전자신고 시 5,000원 공제 (공제 후 납부세액 한도)' + (r.eFile ? '' : ' · 현재 미반영')
    });

    if (r.isGaniTarget && !consumer && r.supply >= INFO.EXEMPT_LIMIT) {
      items.push({
        type: 'warn',
        title: '가산세 주의',
        text: '세금계산서 미발급 시 공급가액 2% · 지연발급 1% 가산세 (발급의무자)'
      });
    }

    return items;
  }

  var CORE = {
    INFO: INFO,
    GROUPS: GROUPS,
    PRESETS: PRESETS,
    SOURCES: SOURCES,
    calc: calcGaniVat,
    checklist: buildChecklist,
    summary: buildSummary,
    csv: buildCsv,
    fmtWon: fmtWon,
    fmtRate: fmtRate,
    dueLabel: dueLabel
  };

  global.GaniVatCore = CORE;
  if (typeof module !== 'undefined' && module.exports) module.exports = CORE;

  if (typeof document === 'undefined') return; // Node 테스트에서는 여기까지

  /* ------------------------------------------------------------------
   * 4. UI 바인딩
   * ------------------------------------------------------------------ */
  function $(id) { return document.getElementById(id); }

  function parseDigits(str) {
    return String(str == null ? '' : str).replace(/[^\d]/g, '').slice(0, 12);
  }
  function formatDigits(d) {
    return d ? Number(d).toLocaleString('ko-KR') : '';
  }

  var el = {
    period: $('period'),
    group: $('group'),
    supply: $('supply'),
    purchase: $('purchase'),
    card: $('card'),
    cardEligible: $('cardEligible'),
    eFile: $('eFile'),
    statusChip: $('statusChip'),
    payableLabel: $('payableLabel'),
    payableAmount: $('payableAmount'),
    payableNote: $('payableNote'),
    breakdown: $('breakdown'),
    compare: $('compare'),
    checklist: $('checklist'),
    summaryText: $('summaryText'),
    btnCopy: $('btnCopy'),
    btnCsv: $('btnCsv'),
    btnContact: $('btnContact'),
    toast: $('toast'),
    chkCount: $('chkCount')
  };

  var lastResult = null;

  function fillGroupOptions() {
    GROUPS.forEach(function (g) {
      var opt = document.createElement('option');
      opt.value = g.id;
      opt.textContent = g.label + ' — ' + g.rate + '%';
      el.group.appendChild(opt);
    });
  }

  function readInput() {
    return {
      period: el.period.value,
      groupId: el.group.value,
      supply: parseDigits(el.supply.value) || '0',
      purchase: parseDigits(el.purchase.value) || '0',
      card: parseDigits(el.card.value) || '0',
      cardCreditEligible: el.cardEligible.checked,
      eFile: el.eFile.checked
    };
  }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function row(label, sub, value, cls) {
    return '<div class="row ' + (cls || '') + '"><div class="row-l"><span class="row-t">' + esc(label) + '</span>' +
      (sub ? '<span class="row-s">' + esc(sub) + '</span>' : '') + '</div><div class="row-v">' + esc(value) + '</div></div>';
  }

  function render() {
    var r = calcGaniVat(readInput());
    lastResult = r;

    // 상태 칩
    el.statusChip.className = 'status-chip';
    if (!r.isGaniTarget) {
      el.statusChip.classList.add('danger');
      el.statusChip.textContent = '일반과세자 대상 · 간이 기준 초과';
    } else if (r.isExempt) {
      el.statusChip.classList.add('ok');
      el.statusChip.textContent = '납부의무 면제 대상 · 공급대가 4,800만원 미만';
    } else {
      el.statusChip.classList.add('brand');
      el.statusChip.textContent = '간이과세자 · 납부 대상';
    }

    // 큰 금액
    if (!r.isGaniTarget) {
      el.payableLabel.textContent = '일반과세자 추정 납부세액';
      el.payableAmount.textContent = fmtWon(r.general.taxPayable);
      el.payableNote.textContent = r.general.refund > 0
        ? '환급 추정 ' + fmtWon(r.general.refund) + ' · 간이과세 기준(' + fmtWon(r.limit) + ') 이상이면 일반과세자로 신고'
        : '간이과세 기준(' + fmtWon(r.limit) + ') 이상 → 일반과세자로 신고 · 매입세액 전액 공제';
    } else if (r.isExempt) {
      el.payableLabel.textContent = '예상 납부세액';
      el.payableAmount.textContent = fmtWon(0);
      el.payableNote.textContent = '납부의무 면제 (공급대가 4,800만원 미만) · 면제 전 계산세액 ' + fmtWon(r.taxBeforeExemption) + ' · 신고는 필수';
    } else {
      el.payableLabel.textContent = '예상 납부세액';
      el.payableAmount.textContent = fmtWon(r.taxPayable);
      el.payableNote.textContent = '공급대가 ' + fmtWon(r.supply) + ' × 부가가치율 ' + r.ratePct + '% × 10% − 공제 ' + fmtWon(r.purchaseCredit + r.cardCredit + r.eFileCredit);
    }

    // 계산 내역
    var rows = '';
    if (r.isGaniTarget) {
      rows += row('과세표준 · 공급대가', '부가세 포함 매출 합계', fmtWon(r.supply));
      rows += row('매출세액', '공급대가 × ' + r.ratePct + '% × 10%', fmtWon(r.outputTax));
      rows += row('매입세액 공제', '수취 매입액 × 0.5%' + (r.purchaseCredit < r.purchaseCreditFull ? ' (매출세액 한도 적용)' : ''), '− ' + fmtWon(r.purchaseCredit), 'minus');
      rows += row('카드발행세액공제', r.cardCreditEligible ? '발행분 × ' + fmtRate(r.cardRatePermille) + ' · 한도 ' + fmtWon(r.cardLimit) : '대상 체크 꺼짐', '− ' + fmtWon(r.cardCredit), 'minus');
      rows += row('전자신고 세액공제', r.eFile ? '홈택스 직접 전자신고' : '미반영', '− ' + fmtWon(r.eFileCredit), 'minus');
      if (r.isExempt) {
        rows += row('납부세액 (면제 전)', '공제 후 잔액', fmtWon(r.taxBeforeExemption), 'sub-total');
        rows += row('납부의무 면제', '공급대가 4,800만원 미만 → 납부세액 0원', '면제', 'total');
      } else {
        rows += row('예상 납부세액', '확정신고 기한 ' + r.dueText, fmtWon(r.taxPayable), 'total');
      }
    } else {
      rows += row('과세표준 (공급가액)', '공급대가 × 100/110', fmtWon(Math.floor(r.supply * 100 / 110)));
      rows += row('매출세액', '공급대가 × 10/110', fmtWon(r.general.outputTax));
      rows += row('매입세액', '수취 매입액 × 10/110', '− ' + fmtWon(r.general.inputTax), 'minus');
      rows += row('카드발행세액공제', r.cardCreditEligible ? '발행분 × ' + fmtRate(r.cardRatePermille) : '대상 아님', '− ' + fmtWon(r.general.cardCredit), 'minus');
      rows += row('전자신고 세액공제', r.eFile ? '홈택스 직접 전자신고' : '미반영', '− ' + fmtWon(r.general.eFileCredit), 'minus');
      if (r.general.refund > 0) {
        rows += row('환급 예상세액', '매입세액이 매출세액을 초과', fmtWon(r.general.refund), 'total');
      } else {
        rows += row('예상 납부세액', '확정신고 기한 ' + r.dueText, fmtWon(r.general.taxPayable), 'total');
      }
    }
    el.breakdown.innerHTML = rows;

    // 일반과세 비교
    var g = r.general;
    var maxV = Math.max(r.isGaniTarget ? r.taxPayable : r.mainTax, g.taxPayable, 1);
    var ganiBar = Math.max(2, Math.round(((r.isGaniTarget ? r.taxPayable : r.taxBeforeExemption) / maxV) * 100));
    var genBar = Math.max(2, Math.round((g.taxPayable / maxV) * 100));
    var diffLine = '';
    if (r.isGaniTarget) {
      if (r.savings > 0) {
        diffLine = '단순 비교로 간이과세가 <strong>' + esc(fmtWon(r.savings)) + '</strong> 적어요';
      } else if (r.savings < 0) {
        diffLine = '단순 비교로 일반과세가 <strong>' + esc(fmtWon(-r.savings)) + '</strong> 적어요 · 매입세액 전액 공제·의제매입세액 효과 확인';
      } else {
        diffLine = '단순 비교 금액이 같아요';
      }
    } else {
      diffLine = '공급대가가 간이과세 기준을 넘어 일반과세자 신고 대상이에요';
    }
    el.compare.innerHTML =
      '<div class="cmp">' +
        '<div class="cmp-card gani">' +
          '<div class="cmp-k">간이과세자 (현재 기준)</div>' +
          '<div class="cmp-v">' + esc(r.isGaniTarget ? fmtWon(r.taxPayable) : fmtWon(r.taxBeforeExemption)) + '</div>' +
          '<div class="cmp-s">' + (r.isGaniTarget ? (r.isExempt ? '납부의무 면제' : '매출세액 ' + fmtWon(r.outputTax) + ' − 공제 ' + fmtWon(r.purchaseCredit + r.cardCredit + r.eFileCredit)) : '참고값 · 간이과세 대상 아님') + '</div>' +
          '<div class="cmp-bar"><i style="width:' + (r.isGaniTarget ? ganiBar : 100) + '%"></i></div>' +
        '</div>' +
        '<div class="cmp-card general">' +
          '<div class="cmp-k">일반과세자 전환 시 (단순 비교)</div>' +
          '<div class="cmp-v">' + esc(g.refund > 0 ? '환급 ' + fmtWon(g.refund) : fmtWon(g.taxPayable)) + '</div>' +
          '<div class="cmp-s">매출세액 ' + esc(fmtWon(g.outputTax)) + ' − 매입세액 ' + esc(fmtWon(g.inputTax)) + ' − 카드공제 ' + esc(fmtWon(g.cardCredit)) + ' − 전자신고 ' + esc(fmtWon(g.eFileCredit)) + '</div>' +
          '<div class="cmp-bar"><i style="width:' + genBar + '%"></i></div>' +
        '</div>' +
      '</div>' +
      '<div class="cmp-diff">' + diffLine + '</div>' +
      '<div class="cmp-note">일반과세 비교는 매입 공급대가 전액을 세금계산서 수취분으로 가정한 단순 비교 · 의제매입세액 공제(음식점 등)·재고품등 매입세액 공제(제44조) 미반영</div>';

    // 체크리스트
    var list = buildChecklist(r);
    var icon = { due: '⏰', ok: '✓', info: 'i', warn: '!' };
    el.checklist.innerHTML = list.map(function (it) {
      return '<li class="chk-item ' + it.type + '"><span class="chk-ic" aria-hidden="true">' + icon[it.type] + '</span>' +
        '<div class="chk-body"><strong>' + esc(it.title) + '</strong><span>' + esc(it.text) + '</span></div></li>';
    }).join('');
    if (el.chkCount) el.chkCount.textContent = list.length + '개 항목';

    // 요약문
    el.summaryText.value = buildSummary(r);
  }

  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () { el.toast.classList.remove('show'); }, 2200);
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return fallbackCopy(text); });
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  function bindMoney(input) {
    input.addEventListener('input', function () {
      var d = parseDigits(input.value);
      var pos = input.selectionStart === input.value.length; // 끝에서 입력 중인 경우
      input.value = formatDigits(d);
      if (!pos && typeof input.setSelectionRange === 'function') {
        // 커서를 대략 끝에 유지
        var len = input.value.length;
        try { input.setSelectionRange(len, len); } catch (e) {}
      }
      render();
    });
  }

  function applyPreset(key) {
    var p = PRESETS[key];
    if (!p) return;
    el.period.value = p.period;
    el.group.value = p.groupId;
    el.supply.value = formatDigits(String(p.supply));
    el.purchase.value = formatDigits(String(p.purchase));
    el.card.value = formatDigits(String(p.card));
    el.cardEligible.checked = !!p.cardCreditEligible;
    el.eFile.checked = !!p.eFile;
    document.querySelectorAll('.preset').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-preset') === key);
    });
    render();
  }

  var contactCfg = { url: '', field: '' };
  function initContact() {
    try {
      var q = new URLSearchParams(window.location.search);
      var c = q.get('contact') || (window.GANI_VAT_CONTACT && window.GANI_VAT_CONTACT.url) || '';
      var f = q.get('field') || (window.GANI_VAT_CONTACT && window.GANI_VAT_CONTACT.field) || '';
      if (/^https:\/\//i.test(c)) {
        contactCfg.url = c;
        contactCfg.field = f;
        el.btnContact.hidden = false;
      }
    } catch (e) { /* URLSearchParams 미지원 무시 */ }
  }

  function onContactClick() {
    if (!contactCfg.url || !lastResult) return;
    var summary = buildSummary(lastResult);
    copyText(summary).then(function () {
      var target = contactCfg.url;
      if (target.indexOf('{summary}') >= 0) {
        target = target.replace('{summary}', encodeURIComponent(summary));
      } else if (contactCfg.field) {
        target += (target.indexOf('?') >= 0 ? '&' : '?') + encodeURIComponent(contactCfg.field) + '=' + encodeURIComponent(summary);
      }
      showToast('요약을 복사했어요 — 상담 창에 붙여넣으세요');
      window.open(target, '_blank', 'noopener');
    });
  }

  function init() {
    fillGroupOptions();
    el.period.value = '2026';
    el.group.value = 'retail_food';
    el.cardEligible.checked = true;
    el.eFile.checked = true;

    [el.supply, el.purchase, el.card].forEach(bindMoney);

    el.period.addEventListener('change', render);
    el.group.addEventListener('change', function () {
      // 업종을 바꾸면 소비자 상대 업종 여부에 맞춰 카드발행세액공제 체크를 기본값으로 되돌림
      var g = getGroup(el.group.value);
      el.cardEligible.checked = !!g.consumer;
      render();
    });
    el.cardEligible.addEventListener('change', render);
    el.eFile.addEventListener('change', render);

    document.querySelectorAll('.preset').forEach(function (b) {
      b.addEventListener('click', function () { applyPreset(b.getAttribute('data-preset')); });
    });

    el.btnCopy.addEventListener('click', function () {
      copyText(buildSummary(lastResult)).then(function (ok) {
        showToast(ok === false ? '복사가 막혔어요 — 아래 요약문을 길게 눌러 복사하세요' : '카톡·메모에 붙여넣을 요약을 복사했어요');
      });
    });

    el.btnCsv.addEventListener('click', function () {
      var csv = buildCsv(lastResult);
      var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = '간이과세_부가세_모의계산_' + lastResult.period + '.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      showToast('CSV 파일을 저장했어요');
    });

    el.btnContact.addEventListener('click', onContactClick);

    initContact();
    applyPreset('cafe');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
