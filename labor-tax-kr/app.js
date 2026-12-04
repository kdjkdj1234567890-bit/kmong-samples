/* 계약서CT — 데모 로직 (순수 브라우저, 서버 없음) */
(function () {
  "use strict";
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const won = n => n.toLocaleString("ko-KR");

  /* ── 토스트 ─────────────────────────────── */
  let toastT;
  function toast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.add("on");
    clearTimeout(toastT);
    toastT = setTimeout(() => el.classList.remove("on"), 2100);
  }

  /* ── 최저임금 (고용노동부 고시) ──────────── */
  const MW = {
    2026: { hourly: 10320, monthly: 2156880 },
    2027: { hourly: 10700, monthly: 2236300 }
  };

  /* ── 샘플 계약서 ────────────────────────── */
  const PRESETS = {
    cafe: {
      weekly: "20", contract: "long",
      text: `근로계약서

사용자: 대박식당 (대표 김○○)
근로자: 이○○ (2003년생)

1. 근로계약기간: 2026년 1월 2일부터 1년
2. 근무 장소: 광주 광산구 수완동 ○○로 12, 대박식당 매장
3. 업무 내용: 홀 서빙 및 주방 보조
4. 근로시간: 1일 4시간(17:00~21:00), 주 5일 (주 20시간)
5. 임금: 시급 10,000원, 매월 10일 근로자 명의 계좌로 지급
6. 수습기간: 입사 후 3개월. 수습 기간 중 임금은 최저임금의 80%를 적용한다.
7. 휴게시간: 근무 중 30분
8. 휴일: 매주 일요일
9. 연차유급휴가: 없음 (주 15시간 이상이나 별도 부여하지 않음)
10. 기타: 성실 근무 시 1년 후 정규직 전환을 검토한다.`
    },
    it: {
      weekly: "40", contract: "long",
      text: `근로계약서

사용자: (주)넥스트웨어 (대표 정○○)
근로자: 박○○ (1995년생)

제1조 (계약기간) 2026년 3월 1일부터 기간의 정함이 없이
제2조 (업무) 백엔드 개발 및 운영, 장애 대응
제3조 (근무장소) 서울시 강남구 테헤란로 ○○, 본사 (재택근무 병행)
제4조 (근로시간) 주 40시간, 09:00~18:00 (휴게 1시간)
제5조 (임금) 연봉 4,500만원, 월 375만원
   - 월 급여에는 연장·야간·휴일근로수당, 식대, 교통비, 직책수당이 모두 포함된 포괄임금으로 한다.
   - 실제 초과근로 시간과 관계없이 위 금액으로 정산한다.
   - 연차 미사용수당도 위 금액에 포함한다.
제6조 (지급일) 매월 25일 근로자 명의 계좌로 지급
제7조 (수습) 3개월, 수습 기간 급여는 월 300만원으로 한다.
제8조 (퇴직금) 퇴직금은 월 급여에 포함하여 지급한다.
제9조 (기타) 회사 규정에 따르며, 근로계약 위반 시 위약금 300만원을 지급한다.`
    },
    clean: {
      weekly: "40", contract: "long",
      text: `표준근로계약서

사용자: ○○테크(주) (대표 최○○)
근로자: 김○○ (1998년생)

제1조 (계약기간) 2026년 1월 1일부터 2026년 12월 31일까지 (1년)
제2조 (취업의 장소) 대전시 유성구 ○○로 55, 본사 3층
제3조 (종사할 업무) 고객사 솔루션 운영 지원
제4조 (소정근로시간) 주 40시간, 1일 8시간 (09:00~18:00, 휴게 12:00~13:00)
제5조 (임금)
  1. 기본급: 월 2,600,000원
  2. 식대: 월 200,000원 (비과세 한도 내)
  3. 연장·야간·휴일근로수당: 실제 근로시간에 따라 근로기준법 제56조에 의하여 별도 산정·지급
  4. 임금 계산방법: 월 소정근로시간 209시간 기준, 통상시급 = 기본급 ÷ 209
  5. 지급방법: 매월 25일 근로자 명의 예금계좌로 이체
제6조 (휴일) 주휴일은 매주 일요일로 하며, 관공서의 공휴일은 유급휴일로 한다
제7조 (연차유급휴가) 근로기준법 제60조에 따라 부여하며, 1년 미만 근로자는 1개월 개근 시 1일을 부여한다
제8조 (주휴수당) 주 15시간 이상 근로자는 1주 소정근로일을 개근한 경우 유급 주휴일을 부여한다
제9조 (수습) 수습기간은 입사일로부터 3개월로 한다. 다만 임금은 감액하지 않는다
제10조 (퇴직금) 1년 이상 근무 시 근로자퇴직급여 보장법에 따라 별도 적립·지급한다
제11조 (서면 교부) 본 계약서 2부를 작성하여 사용자와 근로자가 각 1부씩 보관한다`
    }
  };

  /* ── 증빙 샘플 ──────────────────────────── */
  const EV_PRESETS = {
    card: `2026-11-03, 한우마을 광주수완점, 128000
2026-11-04, 스타벅스 광주터미널점, 23400
2026-11-05, 카카오T 택시, 12800
2026-11-06, GS25 수완점, 8600
2026-11-07, 문구나라 광주점, 15400
2026-11-08, SK텔레콤, 66000
2026-11-10, SK엔크린 셀프주유소, 78000
2026-11-12, 롯데렌터카, 412000
2026-11-15, 유흥주점 별밤, 350000
2026-11-18, 교보문고 광주점, 18000`,
    mixed: `2026-11-02, 김밥천국 수완점, 9000
11/05, 이마트 수완점, 45200
11/06, 배달의민족, 21000
11/09, 네이버 광고, 330000
11/11, 대한항공, 220000
11/14, 수완약국, 12000
11/17, 대성철물, 38000
11/21, 코인노래방 수완, 15000
11/23, 우체국택배, 6800
11/28, 프린트카페, 7500`,
    clean: ``
  };

  /* ══════════════════════════════════════════
     TAB 1 — 계약서 리스크 진단
     ══════════════════════════════════════════ */

  function monthlyHours(weekly) {
    if (weekly >= 40) return 209;
    return Math.round((weekly + weekly * 8 / 40) * 4.345);
  }

  function parseMoney(s) {
    return parseInt(String(s).replace(/[^\d]/g, ""), 10) || 0;
  }

  function analyze(text, opts) {
    const t = text.replace(/\r/g, "");
    const flat = t.replace(/[ \t]+/g, " ").replace(/\n+/g, "\n");
    const one = flat.replace(/\n/g, " ");
    const mw = MW[opts.year];
    const mh = monthlyHours(opts.weekly);
    const big = opts.size >= 5;
    const findings = [];
    const checks = [];

    const has = re => re.test(one);
    const grab = re => { const m = one.match(re); return m ? m[1] : null; };

    /* 임금 파악 */
    let hourly = parseMoney(grab(/(?:시급|시간당)[^0-9\n]{0,12}([\d,]{4,})\s*원/));
    let monthly = 0;
    const mMonthly = one.match(/(?:월\s*급여|월급|월\s*임금|기본급)[^0-9\n]{0,16}([\d,]{5,})\s*원/);
    const mAnnual = one.match(/연봉[^0-9\n]{0,12}([\d,]{3,})\s*(만)?\s*원/);
    if (mMonthly) monthly = parseMoney(mMonthly[1]);
    if (!monthly && mAnnual) {
      const v = parseMoney(mAnnual[1]);
      monthly = mAnnual[2] ? v * 10000 / 12 : v / 12;
      monthly = Math.round(monthly);
    }
    // "월 375만원" 형태
    if (!monthly) {
      const mMan = one.match(/월\s*([\d.]{2,7})\s*만\s*원/);
      if (mMan) monthly = Math.round(parseFloat(mMan[1]) * 10000);
    }
    const monthlyFromText = monthly;

    let effective = 0, basis = "";
    if (hourly) { effective = hourly; basis = "시급 기준"; }
    else if (monthly) { effective = Math.round(monthly / mh); basis = `월급 ÷ ${mh}시간 환산`; }

    /* 1. 최저임금 */
    if (effective) {
      if (effective < mw.hourly) {
        const diff = mw.hourly - effective;
        findings.push({
          lv: "red", title: "최저임금 미달", tag: `최저임금법 제6조 · ${opts.year}년 ${won(mw.hourly)}원`,
          quote: hourly ? `시급 ${won(hourly)}원` : `월 ${won(monthly)}원 (월 소정근로 ${mh}시간 환산 시급 ${won(effective)}원)`,
          why: `${opts.year}년 적용 최저임금은 시간급 <code>${won(mw.hourly)}원</code>입니다. ${basis}으로 <b>${won(diff)}원 부족</b>하며, 월 기준 약 <code>${won(Math.round(diff * mh))}원</code>을 더 지급해야 합니다. 최저임금 미달은 근로계약 조항이 무효가 되고 차액 청구 대상이 됩니다.`,
          fix: `제5조 (임금)\n1. 기본급: 시급 ${won(Math.max(mw.hourly, hourly || 0))}원 (${opts.year}년 최저임금 ${won(mw.hourly)}원 이상)\n2. 월 급여: ${won(Math.round(Math.max(mw.hourly, hourly || 0) * mh))}원 (월 소정근로 ${mh}시간 기준)\n3. 지급일: 매월 10일, 근로자 명의 예금계좌로 이체`
        });
      } else {
        checks.push("minwage");
        findings.push({
          lv: "grn", title: "최저임금 충족", tag: `${opts.year}년 ${won(mw.hourly)}원`,
          quote: hourly ? `시급 ${won(hourly)}원` : `월 ${won(monthly)}원 → 시급 ${won(effective)}원 환산`,
          why: `${opts.year}년 최저임금 ${won(mw.hourly)}원 대비 <code>+${won(effective - mw.hourly)}원</code> 여유가 있습니다. 다만 2027년에는 ${won(MW[2027].hourly)}원이 적용되므로 인상 시점에 재검토가 필요합니다.`,
          fix: `2027년 최저임금 인상 대비: 시급을 ${won(MW[2027].hourly)}원 이상으로 조정하거나, 인상 시점에 임금을 재협의한다는 조항을 둡니다.`
        });
      }
    } else {
      findings.push({
        lv: "amb", title: "임금 액수를 읽지 못했습니다", tag: "근로기준법 제17조",
        quote: "계약서에서 시급·월급·연봉 금액을 찾지 못했습니다",
        why: "임금 액수가 없으면 최저임금 대조가 불가능합니다. 임금은 근로계약서에 반드시 명시해야 하는 사항이며, 금액이 빠진 계약서는 그 자체로 제17조 위반 소지가 있습니다.",
        fix: `제5조 (임금) 1. 기본급: 월 ○○○,○○○원\n2. 계산방법: 월 소정근로시간 ${mh}시간 기준\n3. 지급방법: 매월 ○○일 계좌이체`
      });
    }

    /* 2. 주휴수당 */
    const hourlyType = !!hourly || /시급/.test(one);
    if (opts.weekly >= 15) {
      if (!/주휴/.test(one) && hourlyType) {
        findings.push({
          lv: "red", title: "주휴수당 조항 누락", tag: "근로기준법 제55조 제1항 · 제18조 제3항",
          quote: `주 ${opts.weekly}시간 근로 · 계약서에 '주휴' 관련 조항 없음`,
          why: `주 15시간 이상 근로하고 소정근로일을 개근하면 <b>유급 주휴일</b>이 발생합니다. 시급제라면 주휴수당(1일 소정근로시간 × 시급)을 별도로 지급해야 하는데, 조항이 없으면 미지급 분쟁의 근거가 됩니다. 5인 미만 사업장에도 제55조 제1항(주휴일)은 적용됩니다.`,
          fix: `제○조 (주휴일 및 주휴수당)\n1. 주휴일은 매주 일요일로 한다.\n2. 주 15시간 이상 근로하고 1주 소정근로일을 개근한 근로자에게는 유급 주휴일을 부여한다.\n3. 시급제의 경우 주휴수당은 (1주 소정근로시간 ÷ 40 × 8)시간 × 시급으로 산정하여 월 임금과 함께 지급한다.`
        });
      } else if (!/주휴/.test(one)) {
        findings.push({
          lv: "amb", title: "주휴수당 포함 여부 불명확", tag: "근로기준법 제55조 제1항",
          quote: `월급제 계약 · 계약서에 '주휴' 관련 조항 없음`,
          why: `월급제는 통상 월 소정근로시간(209시간)에 주휴시간이 포함된 것으로 봅니다. 다만 계약서에 <b>주휴일과 209시간 기준</b>이 적혀 있지 않으면, 나중에 "주휴수당을 별도로 달라"는 주장이 나올 때 사업주가 설명하기 어렵습니다.`,
          fix: `제○조 (주휴일 및 임금 계산)\n1. 주휴일은 매주 일요일로 한다.\n2. 월 급여는 주휴시간(주 8시간)을 포함한 월 소정근로시간 209시간을 기준으로 산정한다.`
        });
      } else { checks.push("juhyu"); }
    } else {
      findings.push({
        lv: "blu", title: "주 15시간 미만 — 주휴수당 미발생", tag: "근로기준법 제18조 제3항",
        quote: `주 ${opts.weekly}시간 근로`,
        why: "주 15시간 미만(초단시간) 근로자는 주휴일·연차 규정이 적용되지 않습니다. 다만 실제 근로시간이 늘어 15시간을 넘기면 그 주부터 발생하므로, 계약서에 실근로시간 기준임을 적어 두는 편이 안전합니다.",
        fix: `제○조 (근로시간) 1주 소정근로시간은 ${opts.weekly}시간으로 한다. 실제 근로시간이 주 15시간 이상이 되는 주에는 근로기준법 제55조에 따른 주휴일을 부여한다.`
      });
    }

    /* 3. 수습 감액 */
    const hasProb = /수습|시용|인턴(?!십)/.test(one);
    if (hasProb) {
      const rateM = one.match(/(?:최저임금의|최저임금\s*대비)?\s*(\d{2,3})\s*%/);
      const rate = rateM ? parseInt(rateM[1], 10) : null;
      if (rate && rate < 90) {
        findings.push({
          lv: "red", title: `수습 감액 ${rate}% — 법정 하한(90%) 미달`, tag: "최저임금법 제5조 제2항",
          quote: `수습 기간 중 임금은 최저임금의 ${rate}%를 적용`,
          why: `수습 감액은 <b>최저임금의 90% 이상</b>만 가능합니다(${won(Math.round(mw.hourly * 0.9))}원 이상). ${rate}%는 법정 하한을 밑돌아 그 부분이 무효이고, 차액을 소급 지급해야 합니다.`,
          fix: `제○조 (수습) 1. 수습기간은 입사일로부터 3개월로 한다.\n2. 수습기간 중 임금은 최저임금의 90% 이상인 시급 ${won(Math.round(mw.hourly * 0.9))}원으로 한다.\n3. 수습기간 종료 후에는 시급 ${won(mw.hourly)}원 이상으로 한다.`
        });
      } else if (rate) {
        checks.push("prob");
      }
      // 기간
      const probMonth = grab(/수습[^0-9\n]{0,10}(\d)\s*개월/);
      if (probMonth && parseInt(probMonth, 10) > 3) {
        findings.push({
          lv: "red", title: `수습기간 ${probMonth}개월 — 3개월 초과`, tag: "최저임금법 제5조 제2항",
          quote: `수습기간 ${probMonth}개월`,
          why: "최저임금 감액이 허용되는 수습기간은 <b>3개월 이내</b>입니다. 3개월을 넘긴 기간의 감액은 최저임금 위반이 됩니다.",
          fix: `제○조 (수습) 수습기간은 입사일로부터 3개월로 한다. 수습기간 중에도 최저임금의 90% 미만으로는 지급하지 않는다.`
        });
      }
      if (opts.contract === "short") {
        findings.push({
          lv: "amb", title: "1년 미만 계약 + 수습 감액", tag: "최저임금법 제5조 제2항",
          quote: "계약기간 1년 미만인데 수습 감액 조항이 있음",
          why: "최저임금 감액은 <b>1년 이상 근로계약을 체결한 경우</b>에만 허용됩니다. 1년 미만 계약이면 수습이라는 이유로 감액할 수 없습니다.",
          fix: `제○조 (수습) 1년 미만 근로계약의 경우 수습기간에도 최저임금 이상을 지급한다.`
        });
      }
      if (/단순노무|주방\s*보조|서빙|청소|배달/.test(one)) {
        findings.push({
          lv: "amb", title: "단순노무 업무 — 수습 감액 적용 제외", tag: "최저임금법 시행령 제3조",
          quote: "업무 내용에 단순노무 성격(서빙·주방보조·청소 등)이 포함",
          why: "최저임금법 시행령이 정한 <b>단순노무업무</b>에는 수습 감액을 적용할 수 없습니다. 업무가 단순노무에 해당하면 100% 지급해야 합니다.",
          fix: `제○조 (수습) 단순노무업무 종사자의 경우 수습기간에도 최저임금 전액을 지급한다.`
        });
      }
    }

    /* 4. 포괄임금 */
    const isBlanket = /포괄\s*임금|포괄임금|제\s*수당\s*포함|수당이?\s*모두\s*포함|초과근로\s*시간과\s*관계없이|고정\s*OT|고정OT/.test(one);
    if (isBlanket) {
      findings.push({
        lv: "red", title: "포괄임금 약정 — 오남용 소지", tag: "근로기준법 제56조 · 포괄임금 오남용 방지 지도지침(2026.4.9)",
        quote: (one.match(/[^.\n]{0,40}포괄임금[^.\n]{0,60}/) || one.match(/[^.\n]{0,30}초과근로[^.\n]{0,40}/) || ["포괄임금 조항"])[0].trim(),
        why: `2026년 4월 9일 시행 지도지침은 <b>기본급과 제수당을 구분하지 않는 정액급제, 수당을 포괄하는 정액수당제</b>를 명시적으로 금지합니다. 고정OT 약정도 실제 근로시간 기준 법정수당에 미달하면 차액을 지급해야 하고, 미지급 시 임금체불로 처리됩니다. 위 조항은 "실제 시간과 관계없이 정산"한다고 적어 특히 위험합니다.`,
        fix: `제5조 (임금의 구성)
1. 기본급: 월 ○,○○○,○○○원 (통상시급 = 기본급 ÷ 209)
2. 연장근로수당: 통상시급 × 1.5 × 실제 연장근로시간
3. 야간근로수당: 통상시급 × 0.5 × 22:00~06:00 근로시간
4. 휴일근로수당: 통상시급 × 1.5(8시간 초과분 2.0) × 실제 휴일근로시간
5. 고정OT 약정을 두는 경우: 월 ○시간을 초과근로로 간주하되, 실제 근로시간 기준 법정수당이 약정액을 넘으면 그 차액을 다음 임금 지급일에 지급한다.
   (※ 임금대장·임금명세서에 근로시간수와 기본급·수당을 구분 기재)`
      });
      if (/임금\s*대장|명세서/.test(one) === false) {
        findings.push({
          lv: "blu", title: "임금대장·임금명세서 구분 기재 문구 없음", tag: "근로기준법 제48조 · 지도지침",
          quote: "포괄임금 약정이 있으나 임금대장·명세서 기재 방식에 대한 조항 없음",
          why: "지도지침은 임금대장과 임금명세서에 <b>기본급과 각종 수당, 근로일수·근로시간수</b>를 구분해 적도록 요구합니다. 미작성·미교부는 500만원 이하 과태료 대상입니다.",
          fix: `제○조 (임금대장 및 임금명세서) 사용자는 매월 임금 지급 시 근로일수·근로시간수(연장·야간·휴일 포함)와 기본급·수당을 구분한 임금대장을 작성하고, 그 내용이 담긴 임금명세서를 근로자에게 교부한다.`
        });
      }
    }

    /* 5. 연차 */
    const noLeave = /연차[^.\n]{0,16}(없|미부여|별도로?\s*부여하지|포함)/.test(one);
    if (big) {
      if (noLeave) {
        findings.push({
          lv: "red", title: "연차유급휴가 미부여·수당 포함", tag: "근로기준법 제60조 · 제17조",
          quote: (one.match(/연차[^.\n]{0,40}/) || ["연차 조항"])[0].trim(),
          why: "5인 이상 사업장은 연차유급휴가를 법정대로 부여해야 하며, <b>연차 미사용수당을 미리 임금에 포함</b>시키는 약정은 휴가 사용권을 무력화해 무효가 될 수 있습니다(지도지침도 포함 지급을 지양하도록 안내).",
          fix: `제○조 (연차유급휴가)
1. 1년 이상 근로자: 15일(3년 이상 근속 시 가산)
2. 1년 미만 근로자: 1개월 개근 시 1일
3. 미사용 연차는 사용촉진 절차를 거친 경우에만 보상하며, 임금에 미리 포함하지 않는다.`
        });
      } else if (!/연차/.test(one)) {
        findings.push({
          lv: "red", title: "연차유급휴가 조항 없음", tag: "근로기준법 제17조 제1항 제4호",
          quote: "계약서에 '연차' 관련 조항이 없습니다",
          why: "연차유급휴가는 근로계약서에 <b>반드시 명시해야 하는 4대 사항</b> 중 하나입니다. 누락 시 500만원 이하 벌금 대상(제114조 제1호)입니다.",
          fix: `제○조 (연차유급휴가) 근로기준법 제60조에 따라 1년 이상 근로자에게 15일, 1년 미만 근로자에게 1개월 개근 시 1일의 유급휴가를 부여한다.`
        });
      } else { checks.push("leave"); }
    } else if (noLeave) {
      findings.push({
        lv: "amb", title: "5인 미만 — 연차 법정 의무는 없음", tag: "근로기준법 시행령 별표 1",
        quote: "연차유급휴가를 부여하지 않는다는 조항",
        why: "5인 미만 사업장에는 제60조(연차)가 적용되지 않아 법정 부여 의무는 없습니다. 다만 <b>계약서에 적어 약정한 휴가는 지켜야</b> 하므로, '없음'이라고 못 박기보다 약정 휴가를 따로 정하는 편이 분쟁이 적습니다.",
        fix: `제○조 (휴가) 법정 연차유급휴가는 적용되지 않으나, 당사자 합의로 연 ○일의 유급휴가를 부여한다.`
      });
    }

    /* 6. 위약금·손해배상 */
    if (/위약금|손해배상|배상금|벌금을?\s*지급/.test(one)) {
      findings.push({
        lv: "red", title: "위약금·손해배상 예정 조항", tag: "근로기준법 제20조",
        quote: (one.match(/[^.\n]{0,30}위약금[^.\n]{0,40}/) || ["위약금 조항"])[0].trim(),
        why: "근로계약 불이행을 이유로 <b>위약금이나 손해배상액을 미리 정하는 약정은 무효</b>입니다(제20조). 조항 자체가 무효일 뿐 아니라 노동청 신고 시 사업주가 문제될 수 있습니다.",
        fix: `제○조 (손해배상) 근로계약 불이행에 대한 위약금 또는 손해배상액을 예정하지 않는다. 다만 고의·중과실로 회사에 손해를 입힌 경우 민법에 따라 처리한다.`
      });
    }

    /* 7. 퇴직금 포함 */
    if (/퇴직금[^.\n]{0,14}(포함|월\s*급여에)/.test(one)) {
      findings.push({
        lv: "amb", title: "퇴직금을 월 급여에 포함", tag: "근로자퇴직급여 보장법 제8조",
        quote: (one.match(/[^.\n]{0,24}퇴직금[^.\n]{0,30}/) || ["퇴직금 조항"])[0].trim(),
        why: "퇴직금은 퇴직 시점에 <b>별도로 적립·지급</b>해야 하며, 월 급여에 포함해 지급하는 방식은 퇴직금제도의 요건을 갖추지 못해 같은 금액을 다시 지급해야 할 위험이 있습니다.",
        fix: `제○조 (퇴직금) 1년 이상 근무하고 퇴직한 경우 근로자퇴직급여 보장법에 따라 별도 산정하여 지급한다. 월 급여에 포함하지 않는다.`
      });
    }

    /* 8. 3.3% / 프리랜서 위장 */
    if (/3\.3\s*%|사업소득|프리랜서|용역\s*계약|위탁\s*계약/.test(one)) {
      findings.push({
        lv: "red", title: "근로자 아닌 사업소득으로 처리", tag: "근로기준법 제2조 · 소득세법",
        quote: (one.match(/[^.\n]{0,24}(3\.3\s*%|사업소득|프리랜서)[^.\n]{0,30}/) || ["사업소득 처리"])[0].trim(),
        why: "근로계약서를 쓰면서 3.3% 원천징수·사업소득으로 처리하면 <b>근로자성 판단은 실제 사용관계</b>로 이뤄지므로 4대보험·퇴직금·최저임금 소급 문제가 발생합니다. 계약서 명칭과 무관하게 실질이 근로면 근로자입니다.",
        fix: `제○조 (근로자 지위) 본 계약은 근로계약으로서, 사용자는 근로자에게 근로기준법·최저임금법이 정한 기준을 적용하고 4대보험에 가입한다.`
      });
    }

    /* 9. 근로시간·휴게 */
    const dayH = grab(/1일\s*(\d{1,2})\s*시간/);
    if (dayH && parseInt(dayH, 10) >= 8 && !/휴게/.test(one)) {
      findings.push({
        lv: "amb", title: "휴게시간 미기재", tag: "근로기준법 제54조",
        quote: `1일 ${dayH}시간 근로 · 휴게시간 조항 없음`,
        why: "근로시간 4시간 이상이면 30분, 8시간 이상이면 <b>1시간 이상</b>의 휴게를 근로시간 도중에 주어야 합니다. 휴게시간을 근무시간으로 적으면 임금 계산이 어긋납니다.",
        fix: `제○조 (휴게시간) 1일 8시간 근로 시 12:00~13:00(1시간)의 휴게시간을 근로시간 도중에 부여한다.`
      });
    }
    if (big && opts.weekly >= 30 && /52시간|1주\s*12시간|주\s*6일/.test(one) === false && /연장|야간|휴일근로/.test(one) === false) {
      findings.push({
        lv: "blu", title: "연장·야간·휴일근로 처리 조항 없음", tag: "근로기준법 제53조 · 제56조",
        quote: "연장·야간·휴일근로에 대한 가산수당 조항이 보이지 않습니다",
        why: "실제 연장·야간·휴일근로가 발생하면 계약서에 조항이 없어도 <b>법정 가산수당(50% 이상)</b>을 지급해야 합니다. 조항이 없으면 지급 기준 분쟁이 생기므로 산정 방식을 적어 두는 편이 안전합니다.",
        fix: `제○조 (연장·야간·휴일근로) 1주 12시간 한도 내에서 근로자 동의를 받아 연장근로를 시킬 수 있으며, 통상시급의 1.5배(야간·휴일 8시간 초과분 2배)를 가산 지급한다.`
      });
    }

    /* 10. 제17조 필수 기재사항 */
    const req = [
      { k: "wage", label: "임금의 구성항목·계산방법·지급방법", ok: has(/(기본급|시급|월급|연봉)/) && has(/(계산|산정|÷|나누)/) || has(/지급방법|계좌|이체/), note: "제17조 제2항" },
      { k: "hours", label: "소정근로시간", ok: has(/(소정근로|근로시간|주\s*\d+\s*시간|1일\s*\d+\s*시간)/), note: "제17조 제1항 제2호" },
      { k: "holiday", label: "휴일", ok: has(/(주휴일|공휴일|유급휴일|휴일\s*[:：]|휴일은|매주\s*[일토]요일)/), note: "제55조" },
      { k: "leave", label: "연차 유급휴가", ok: has(/연차/), note: "제60조" },
      { k: "place", label: "취업의 장소", ok: has(/(근무\s*장소|취업\s*장소|근무지|소재지|주소|본사|매장)/), note: "시행령 제8조" },
      { k: "duty", label: "종사할 업무", ok: has(/(업무|직무|담당)/), note: "시행령 제8조" },
      { k: "give", label: "서면 교부 (2부 작성·각 1부)", ok: has(/(교부|1부씩|각\s*1부|보관)/), note: "제17조 제2항" }
    ];
    const miss = req.filter(r => !r.ok);
    if (miss.length) {
      findings.push({
        lv: miss.length >= 3 ? "red" : "amb",
        title: `제17조 필수 기재 ${miss.length}건 누락`,
        tag: "근로기준법 제17조 · 제114조 제1호 (500만원 이하 벌금)",
        quote: miss.map(m => "· " + m.label).join("\n"),
        why: `근로계약서에 명시·교부해야 하는 사항이 빠졌습니다. 제17조 위반은 <b>500만원 이하 벌금</b> 대상이고, 기간제 계약에도 그대로 적용됩니다(대법원 2020도16541). 5인 미만 사업장에도 적용됩니다.`,
        fix: `누락 항목 보완 문구\n${miss.map(m => `- ${m.label}: (내용 기재)`).join("\n")}\n\n※ 계약서 2부를 작성하여 근로자에게 1부를 교부하고, 교부 사실을 확인한다.`
      });
    }

    /* 결과 정렬: red > amb > blu > grn */
    const ord = { red: 0, amb: 1, blu: 2, grn: 3 };
    findings.sort((a, b) => ord[a.lv] - ord[b.lv]);

    const cnt = { red: 0, amb: 0, blu: 0, grn: 0 };
    findings.forEach(f => cnt[f.lv]++);
    const lost = cnt.red * 11 + cnt.amb * 5 + cnt.blu * 1.2;
    const score = Math.max(6, Math.min(100, Math.round(100 - lost)));

    return { findings, checks: req, score, cnt, mw, mh, effective, hourly, monthly: monthlyFromText, big };
  }

  const LV = {
    red: { label: "위험", cls: "red", chip: "t-red" },
    amb: { label: "주의", cls: "amb", chip: "t-amb" },
    blu: { label: "확인", cls: "blu", chip: "t-blu" },
    grn: { label: "통과", cls: "grn", chip: "t-grn" }
  };

  function gradeOf(score) {
    if (score >= 90) return { g: "양호", cls: "t-grn", d: "치명적인 조항은 보이지 않습니다. 인상 시점·근로시간 변경만 다시 확인하세요." };
    if (score >= 75) return { g: "경미", cls: "t-blu", d: "대체로 갖췄지만 몇 가지는 손봐야 합니다." };
    if (score >= 50) return { g: "취약", cls: "t-amb", d: "분쟁 시 사업주가 불리해지는 조항이 있습니다." };
    return { g: "위험", cls: "t-red", d: "그대로 서명하면 임금체불·벌금 리스크가 큽니다." };
  }

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function renderResult(r, meta) {
    const g = gradeOf(r.score);
    const R = 46, C = 2 * Math.PI * R;
    const off = C * (1 - r.score / 100);
    const col = r.score >= 90 ? "#5c9070" : r.score >= 75 ? "#4c79a4" : r.score >= 50 ? "#c08a1e" : "#a8281f";

    const tallyHtml = [
      r.cnt.red ? `<em class="t-red">위험 ${r.cnt.red}</em>` : "",
      r.cnt.amb ? `<em class="t-amb">주의 ${r.cnt.amb}</em>` : "",
      r.cnt.blu ? `<em class="t-blu">확인 ${r.cnt.blu}</em>` : "",
      r.cnt.grn ? `<em class="t-grn">통과 ${r.cnt.grn}</em>` : ""
    ].join("");

    const items = r.findings.map((f, i) => `
      <div class="f lv-${LV[f.lv].cls}">
        <div class="fh" data-f="${i}">
          <span class="sev sev-${LV[f.lv].cls}">${LV[f.lv].label}</span>
          <span class="tt"><b>${esc(f.title)}</b><small>${esc(f.tag)}</small></span>
          <span class="cv">⌄</span>
        </div>
        <div class="fb">
          <div class="quote">${esc(f.quote)}</div>
          <p class="why">${f.why}</p>
          <span class="law">근거 · ${esc(f.tag)}</span>
          <div class="fix">
            <div class="hd"><span>수정 조항</span><button class="copy" data-copy="${i}">복사</button></div>
            <pre>${esc(f.fix)}</pre>
          </div>
        </div>
      </div>`).join("");

    const reqRows = r.checks.map(c => `
      <tr><td class="${c.ok ? "ok" : "ng"}">${c.ok ? "✓" : "✕"}</td><td>${esc(c.label)}</td><td>${c.ok ? "명시됨" : "누락"} · ${esc(c.note)}</td></tr>`).join("");

    const head = `
      <div class="scorecard">
        <div class="gauge">
          <svg viewBox="0 0 112 112">
            <circle cx="56" cy="56" r="${R}" fill="none" stroke="#ece6da" stroke-width="9"/>
            <circle cx="56" cy="56" r="${R}" fill="none" stroke="${col}" stroke-width="9" stroke-linecap="round"
              stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"/>
          </svg>
          <div class="val"><b style="color:${col}">${r.score}</b><span>RISK SCORE</span></div>
        </div>
        <div class="verdict">
          <span class="grade ${g.cls}">${g.g} · ${r.cnt.red ? "치명 " + r.cnt.red + "건" : "치명 없음"}</span>
          <h3>${meta.label} 진단 결과</h3>
          <p>${g.d}</p>
          <div class="tally">${tallyHtml || '<em class="t-grn">특이사항 없음</em>'}</div>
        </div>
      </div>`;

    const checklist = `
      <div class="cl">
        <div class="clh"><span>근로기준법 제17조 필수 기재 대조</span><span>${r.checks.filter(c => c.ok).length}/${r.checks.length}</span></div>
        <table>${reqRows}</table>
      </div>`;

    const foot = `
      <div style="display:flex;gap:8px;padding:0 20px 18px;flex-wrap:wrap">
        <button class="btn btn-ghost sm" id="copyAll">수정 조항 전체 복사</button>
        <button class="btn btn-ghost sm" id="printBtn">인쇄 · PDF 저장</button>
        <button class="btn btn-ghost sm" id="rerun">다시 진단</button>
      </div>`;

    $("#resultBody").innerHTML = head + `<div class="findings">${items}</div>` + checklist + foot;
    $("#stamp").textContent = `${meta.label} · ${new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })}`;
    const sc = $("#srcChip");
    sc.style.display = "inline-flex";
    sc.textContent = `${meta.year}년 · ${meta.size >= 5 ? "5인 이상" : "5인 미만"} · 주 ${meta.weekly}시간`;

    // 이벤트
    $$(".fh", $("#resultBody")).forEach(h => h.addEventListener("click", () => {
      h.parentElement.classList.toggle("open");
    }));
    $$(".copy", $("#resultBody")).forEach(b => b.addEventListener("click", e => {
      e.stopPropagation();
      const f = r.findings[+b.dataset.copy];
      copy(f.fix, b);
    }));
    $("#copyAll").addEventListener("click", e => {
      const all = r.findings.filter(f => f.lv !== "grn").map(f => `[${LV[f.lv].label}] ${f.title}\n${f.fix}`).join("\n\n──────────\n\n");
      copy(all, e.currentTarget);
    });
    $("#printBtn").addEventListener("click", () => window.print());
    $("#rerun").addEventListener("click", () => $("#runBtn").click());

    // 첫 위험 항목은 펼쳐 둔다
    const first = $(".f.lv-red .fh", $("#resultBody")) || $(".f .fh", $("#resultBody"));
    if (first) first.parentElement.classList.add("open");
    $("#resultCard").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function copy(text, btn) {
    const done = () => {
      if (btn) {
        const t0 = btn.textContent;
        btn.textContent = "복사됨";
        btn.classList.add("done");
        setTimeout(() => { btn.textContent = t0; btn.classList.remove("done"); }, 1500);
      }
      toast("클립보드에 복사했습니다");
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallback());
    } else fallback();
    function fallback() {
      const ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); done(); } catch (err) { toast("복사에 실패했습니다"); }
      document.body.removeChild(ta);
    }
  }

  function runDiagnosis() {
    const text = $("#doc").value.trim();
    if (text.length < 30) { toast("계약서 본문을 먼저 붙여넣어 주세요"); $("#doc").focus(); return; }
    const opts = {
      size: +$("#size").value,
      year: +$("#year").value,
      weekly: +$("#weekly").value,
      contract: $("#contract").value
    };
    const activePreset = $(".preset.on[data-preset]");
    const label = activePreset ? activePreset.textContent.replace(/^[A-C]/, "").trim() : "직접 입력";
    const r = analyze(text, opts);
    renderResult(r, { ...opts, label });
    $("#resultCard").dataset.score = r.score;
  }

  /* 입력 카운터 */
  const docEl = $("#doc");
  docEl.addEventListener("input", () => {
    const n = docEl.value.length;
    const clauses = (docEl.value.match(/제\s*\d+\s*조|\n\s*\d+\./g) || []).length;
    $("#docCount").textContent = `${won(n)}자 · 조항 ${clauses}개 인식`;
    $$(".preset[data-preset]").forEach(p => p.classList.remove("on"));
  });

  $$(".preset[data-preset]").forEach(btn => {
    btn.addEventListener("click", () => {
      const p = PRESETS[btn.dataset.preset];
      docEl.value = p.text;
      $("#weekly").value = p.weekly;
      $("#contract").value = p.contract;
      $$(".preset[data-preset]").forEach(x => x.classList.remove("on"));
      btn.classList.add("on");
      docEl.dispatchEvent(new Event("input"));
      $$(".preset[data-preset]").forEach(x => x.classList.remove("on"));
      btn.classList.add("on");
      runDiagnosis();
    });
  });

  $("#runBtn").addEventListener("click", runDiagnosis);
  $("#clearBtn").addEventListener("click", () => {
    docEl.value = "";
    docEl.dispatchEvent(new Event("input"));
    $("#stamp").textContent = "대기 중";
    $("#srcChip").style.display = "none";
    $("#resultBody").innerHTML = `<div class="empty">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M9 12h6M9 16h4"/><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>
      <b>아직 진단 전입니다</b><p>왼쪽에 계약서를 붙여넣고 <b>리스크 진단</b>을 누르거나, 샘플 A를 눌러 결과를 확인하세요.</p></div>`;
  });

  // 설정 변경 시 이미 결과가 있으면 재진단
  ["size", "year", "weekly", "contract"].forEach(id => {
    $("#" + id).addEventListener("change", () => {
      if ($("#resultCard").dataset.score) runDiagnosis();
    });
  });

  document.addEventListener("keydown", e => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && $("#tab1").classList.contains("on")) runDiagnosis();
  });

  /* ══════════════════════════════════════════
     TAB 2 — 증빙 자동분류
     ══════════════════════════════════════════ */

  const RULES = [
    { id: "ent", kw: ["유흥", "노래방", "단란", "이자카야", "호프", "술집", "골프", "골프장", "가라오케", "선술집"],
      acc: "기업업무추진비(접대비)", vat: "no", basis: "부가가치세법 §39①6",
      memo: "접대·유흥 지출은 매입세액 불공제. 건당 3만원 초과 적격증빙·연간한도 확인, 참석자·목적 기록" },
    { id: "ent2", kw: ["한우", "고기", "삼겹", "갈비", "횟집", "조개", "해물", "화환", "꽃배달"],
      acc: "기업업무추진비(접대비)", vat: "no", basis: "부가가치세법 §39①6",
      memo: "거래처 접대 성격이면 접대비·매입세액 불공제. 임직원 식사라면 복리후생비로 재분류" },
    { id: "meal", kw: ["식당", "김밥", "분식", "국밥", "치킨", "피자", "중식", "일식", "양식", "뷔페", "마을", "배달의민족", "쿠팡이츠"],
      acc: "복리후생비", vat: "chk", basis: "법인세법 §25 · 부가세법 §39①6",
      memo: "참석자에 거래처가 있으면 접대비로 재분류(불공제). 임직원 식대·야근식사는 복리후생비(공제)" },
    { id: "cafe", kw: ["스타벅스", "커피", "카페", "베이커리", "투썸", "이디야", "메가커피", "빽다방", "파리바게뜨", "던킨"],
      acc: "복리후생비", vat: "ok", basis: "법인세법 §19",
      memo: "임직원 다과·회의 음료. 거래처 접대면 접대비로 재분류" },
    { id: "conv", kw: ["GS25", "CU", "세븐일레븐", "이마트24", "편의점", "이마트", "홈플러스", "마트", "하나로"],
      acc: "소모품비", vat: "ok", basis: "법인세법 §19",
      memo: "사무용품·다과 성격 확인. 생활용품 대량 구입은 복리후생비 검토" },
    { id: "office", kw: ["문구", "오피스", "복사", "프린트", "토너", "잉크", "사무", "철물", "공구"],
      acc: "소모품비", vat: "ok", basis: "법인세법 §19",
      memo: "사무용 소모품. 100만원 이상·내용연수 있는 물품은 자산(비품) 검토" },
    { id: "taxi", kw: ["택시", "카카오T", "버스", "지하철", "KTX", "SRT", "기차", "주차", "통행료", "하이패스", "고속"],
      acc: "여비교통비", vat: "ok", basis: "부가세법 §38",
      memo: "업무 출장·방문 목적. 시내버스·지하철은 면세(매입세액 없음)" },
    { id: "air", kw: ["항공", "대한항공", "아시아나", "제주항공", "진에어", "티웨이"],
      acc: "여비교통비", vat: "chk", basis: "부가세법 §24 · §26",
      memo: "국내선은 과세(공제), 국제선은 영세율로 매입세액 없음. 탑승권·이동 목적 보관" },
    { id: "fuel", kw: ["주유", "셀프", "엔크린", "SK에너지", "GS칼텍스", "오일", "충전소", "세차"],
      acc: "차량유지비", vat: "ok", basis: "부가세법 §39①5",
      memo: "영업용(업무용) 차량만 공제. 비영업용 승용차의 유류비는 불공제" },
    { id: "rent", kw: ["렌터카", "렌트", "리스", "쏘카", "그린카"],
      acc: "차량유지비", vat: "no", basis: "부가세법 §39①5",
      memo: "비영업용 승용차 임차료는 매입세액 불공제. 업무용 승용차 운행기록 필수" },
    { id: "repair", kw: ["정비", "타이어", "카센터", "오토", "부품"],
      acc: "차량유지비", vat: "chk", basis: "부가세법 §39①5",
      memo: "해당 차량이 업무용인지 확인. 승용차는 불공제, 화물·영업용은 공제" },
    { id: "tel", kw: ["SK텔레콤", "SKT", "KT", "LGU", "유플러스", "통신", "인터넷", "휴대폰", "알뜰폰"],
      acc: "통신비", vat: "ok", basis: "법인세법 §19",
      memo: "사업용 회선. 대표 개인 명의·가족 회선은 사적 사용분 안분" },
    { id: "ad", kw: ["광고", "네이버", "메타", "구글", "인쇄", "현수막", "배너", "홍보", "전단", "리플릿"],
      acc: "광고선전비", vat: "ok", basis: "법인세법 §19",
      memo: "불특정 다수 대상 홍보물. 특정 거래처 선물은 접대비로 재분류" },
    { id: "book", kw: ["교보문고", "서점", "도서", "yes24", "알라딘", "북스"],
      acc: "도서구입비", vat: "ex", basis: "부가세법 §26①6",
      memo: "도서류는 부가세 면세 — 매입세액 없음. 계산서·영수증으로 손금 처리" },
    { id: "med", kw: ["약국", "의원", "병원", "한의원", "치과", "의료"],
      acc: "복리후생비", vat: "ex", basis: "부가세법 §26①4",
      memo: "의료·보건 용역은 면세. 임직원 건강관리 목적이면 복리후생비" },
    { id: "ins", kw: ["보험", "화재", "생명", "손해보험"],
      acc: "보험료", vat: "ex", basis: "부가세법 §26①3",
      memo: "보험 용역은 면세. 임직원 단체보험은 복리후생비 검토" },
    { id: "util", kw: ["임대", "관리비", "전기", "수도", "가스", "도시가스", "한전"],
      acc: "임차료·수도광열비", vat: "ok", basis: "부가세법 §38",
      memo: "사업장 사용분만. 임차인이 부담한 관리비는 세금계산서 수취 여부 확인" },
    { id: "ship", kw: ["택배", "우체국", "운송", "화물", "로젠", "CJ대한통운", "한진"],
      acc: "운반비", vat: "chk", basis: "부가세법 §38",
      memo: "택배는 과세(공제), 우편은 면세. 운송장에 거래처·목적 기재" },
    { id: "sw", kw: ["AWS", "아마존웹", "Adobe", "구독", "클라우드", "노션", "소프트웨어", "라이선스", "호스팅"],
      acc: "지급수수료", vat: "chk", basis: "부가세법 §38",
      memo: "국내 사업자 구독은 세금계산서 수취 시 공제. 해외 결제는 매입세액 없음" }
  ];

  const VATLBL = { ok: ["공제", "v-ok"], no: ["불공제", "v-no"], ex: ["면세", "v-ex"], chk: ["확인", "v-chk"] };

  function classify(merchant, amount) {
    const m = merchant.replace(/\s+/g, "").toLowerCase();
    for (const r of RULES) {
      for (const k of r.kw) {
        if (m.includes(k.toLowerCase())) {
          let conf = r.vat === "chk" ? 62 : 88;
          if (r.kw.length > 6) conf -= 4;
          if (amount >= 100000 && (r.id === "meal" || r.id === "cafe")) conf -= 8;
          return { ...r, conf: Math.min(96, conf), hit: k };
        }
      }
    }
    return {
      id: "etc", acc: "기타(검토 필요)", vat: "chk", basis: "—", conf: 30, hit: "",
      memo: "가맹점명으로 성격을 특정하지 못했습니다. 지출 목적·참석자를 확인해 계정과목을 지정하세요"
    };
  }

  function parseRows(text) {
    return text.split(/\n/).map(l => l.trim()).filter(Boolean).map(line => {
      // CSV 우선
      let parts = line.split(/\s*[,;\t]\s*/).filter(Boolean);
      let date = "", merchant = "", amount = 0;
      const dateRe = /(\d{4}[-./]\d{1,2}[-./]\d{1,2}|\d{1,2}\s*\/\s*\d{1,2})/;
      const dm = line.match(dateRe);
      if (dm) { date = dm[1].replace(/\s/g, ""); }
      // 금액: 마지막 숫자(원 포함)
      const ams = Array.from(line.matchAll(/([\d,]{3,})\s*원?/g));
      if (ams.length) {
        const last = ams[ams.length - 1][1];
        amount = parseInt(last.replace(/,/g, ""), 10) || 0;
      }
      if (parts.length >= 3) {
        merchant = parts[1];
        if (!amount) amount = parseInt(String(parts[2]).replace(/[^\d]/g, ""), 10) || 0;
        if (!date) date = parts[0];
      } else {
        // "11/03 한우마을 128,000" 형태
        let rest = line.replace(dateRe, "").replace(/([\d,]{3,})\s*원?/g, "").replace(/[,;\t]/g, " ").trim();
        merchant = rest.replace(/\s{2,}/g, " ").trim();
      }
      if (merchant && merchant.startsWith('"')) merchant = merchant.replace(/"/g, "");
      return { date: date || "-", merchant: merchant || "(가맹점 미상)", amount };
    }).filter(r => r.amount > 0);
  }

  let lastRows = [];

  function fmtDate(d) {
    if (!d || d === "-") return "-";
    const m = d.match(/^(\d{1,2})\s*\/\s*(\d{1,2})$/);
    if (m) return `2026-${String(m[1]).padStart(2, "0")}-${String(m[2]).padStart(2, "0")}`;
    return d.replace(/\./g, "-").replace(/\//g, "-");
  }

  function renderEvidence(rows) {
    const out = rows.map(r => ({ ...r, c: classify(r.merchant, r.amount) }));
    lastRows = out;
    const total = out.reduce((s, r) => s + r.amount, 0);
    const okAmt = out.filter(r => r.c.vat === "ok").reduce((s, r) => s + r.amount, 0);
    const noAmt = out.filter(r => r.c.vat === "no").reduce((s, r) => s + r.amount, 0);
    const chkAmt = out.filter(r => r.c.vat === "chk").reduce((s, r) => s + r.amount, 0);
    const refund = Math.round(out.filter(r => r.c.vat === "ok").reduce((s, r) => s + r.amount / 11, 0));
    const chkN = out.filter(r => r.c.vat === "chk").length;

    const sumHtml = `
      <div class="sum">
        <div class="sumb"><span>총 건수</span><b>${out.length}<small>건</small></b></div>
        <div class="sumb"><span>합계 금액</span><b>${won(total)}<small>원</small></b></div>
        <div class="sumb"><span>공제 예상액</span><b style="color:var(--green)">${won(refund)}<small>원</small></b></div>
        <div class="sumb"><span>확인 필요</span><b style="color:var(--amber)">${chkN}<small>건</small></b></div>
      </div>`;

    const dist = [
      ["공제", okAmt, "v-ok"], ["불공제", noAmt, "v-no"], ["확인", chkAmt, "v-chk"]
    ].filter(d => d[1] > 0).map(d => `<span class="vtag ${d[2]}" style="margin-right:4px">${d[0]} ${won(d[1])}원</span>`).join("");

    const rowsHtml = out.map(r => {
      const [lbl, cls] = VATLBL[r.c.vat];
      return `<tr>
        <td style="white-space:nowrap;color:var(--mut);font-size:11.5px">${esc(fmtDate(r.date))}</td>
        <td class="mer">${esc(r.merchant)}</td>
        <td class="amt">${won(r.amount)}</td>
        <td><span class="acc">${esc(r.c.acc)}<small>${esc(r.c.basis)}</small></span></td>
        <td><span class="vtag ${cls}">${lbl}</span></td>
        <td class="note">${esc(r.c.memo)}</td>
        <td><span class="conf">${r.c.conf}%</span></td>
      </tr>`;
    }).join("");

    $("#evBody").innerHTML = `
      ${sumHtml}
      <div style="margin-bottom:10px">${dist}</div>
      <div class="tblwrap">
        <table class="ev">
          <thead><tr><th>거래일</th><th>가맹점</th><th style="text-align:right">금액</th><th>추천 계정과목</th><th>부가세</th><th>근거 · 검토 메모</th><th>확신</th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
      <div style="font-size:11px;color:var(--dim);margin-top:10px;line-height:1.7">
        금액은 부가세 포함으로 보고 공제 예상액을 <code>금액 ÷ 11</code>로 계산했습니다. 확신도 70% 미만 행은 사람이 확인하는 것을 권장합니다.
      </div>`;

    $("#evStamp").textContent = `${out.length}건 분류 완료 · ${new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })}`;
    $("#evCsv").disabled = false;
  }

  function toCsv(rows) {
    const head = ["거래일", "가맹점", "금액", "추천계정과목", "부가세", "예상공제세액", "판정근거", "검토메모", "확신도"];
    const lines = [head.join(",")];
    rows.forEach(r => {
      const refund = r.c.vat === "ok" ? Math.round(r.amount / 11) : 0;
      const cells = [fmtDate(r.date), r.merchant, r.amount, r.c.acc, VATLBL[r.c.vat][0], refund, r.c.basis, r.c.memo, r.c.conf + "%"];
      lines.push(cells.map(c => {
        const s = String(c);
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      }).join(","));
    });
    return "\ufeff" + lines.join("\r\n");
  }

  $("#evRun").addEventListener("click", () => {
    const text = $("#ev").value.trim();
    if (!text) { toast("증빙 내역을 먼저 붙여넣어 주세요"); $("#ev").focus(); return; }
    const rows = parseRows(text);
    if (!rows.length) { toast("금액이 있는 줄을 찾지 못했습니다"); return; }
    renderEvidence(rows);
  });

  $("#evCsv").addEventListener("click", () => {
    if (!lastRows.length) return;
    const blob = new Blob([toCsv(lastRows)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "증빙분류_" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
    toast("CSV로 내려받았습니다");
  });

  $$(".preset[data-evpreset]").forEach(btn => {
    btn.addEventListener("click", () => {
      $("#ev").value = EV_PRESETS[btn.dataset.evpreset];
      $$(".preset[data-evpreset]").forEach(x => x.classList.remove("on"));
      btn.classList.add("on");
      if (btn.dataset.evpreset !== "clean") $("#evRun").click();
    });
  });

  /* ── 탭 ─────────────────────────────────── */
  $$(".tab").forEach(tab => {
    tab.addEventListener("click", () => {
      const id = tab.dataset.tab;
      $$(".tab").forEach(t => t.classList.toggle("on", t === tab));
      $$(".panel").forEach(p => p.classList.toggle("on", p.id === "tab" + id));
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });
  $$('.tnav a[href="#tab1"], .tnav a[href="#tab2"]').forEach(a => {
    a.addEventListener("click", e => {
      e.preventDefault();
      const id = a.getAttribute("href").replace("#tab", "");
      $(`.tab[data-tab="${id}"]`).click();
    });
  });
  $('.tnav a[href="#pricing"]').addEventListener("click", e => {
    e.preventDefault();
    $('.tab[data-tab="1"]').click();
    setTimeout(() => $("#pricing").scrollIntoView({ behavior: "smooth", block: "start" }), 120);
  });

  /* ── 데모 CTA ────────────────────────────── */
  $("#demoMail").addEventListener("click", () => toast("데모 화면입니다 — 실제 문의는 판매 페이지에서"));
  $("#demoTalk").addEventListener("click", () => toast("데모 화면입니다 — 실제 문의는 판매 페이지에서"));

  /* ── 초기화 ──────────────────────────────── */
  $("#ev").value = EV_PRESETS.card;
  docEl.dispatchEvent(new Event("input"));
  window.__appReady = true;
})();
