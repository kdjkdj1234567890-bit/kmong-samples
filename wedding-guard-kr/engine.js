/* WeddingGuard KR — 스드메 계약 추가금·위약금·독소조항 감지 엔진
   브라우저와 QuickJS 양쪽에서 동작하는 순수 로직 (서버 전송 없음)
   기준: 공정거래위원회 「결혼준비대행업 표준계약서」(표준약관 제10082호, 2025.3.26 제정),
         「소비자분쟁해결기준」 별표2 결혼준비대행업·예식업 (공정위고시 제2025-14호, 2025.12.18 시행),
         「예식장이용 표준약관」(제10030호)
   ※ 기준선은 분쟁조정에서 쓰는 권고 기준이다. 계약서 특약이 있으면 그 특약이 먼저이므로
      이 엔진의 결과는 협상·검토 근거로만 쓴다 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WEDDING = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';

  var LEVEL_LABEL = { ok: '적정', warn: '주의', bad: '위험' };

  /* 계약가 밖에서 붙는 추가금 항목 — 국내 스드메 실무에서 되풀이되는 것만 */
  var FEE_ITEMS = [
    { key: 'source', label: '스튜디오 원본·수정본', hint: '원본 전체 구매·수정본 장당' },
    { key: 'helper', label: '본식·촬영 헬퍼비', hint: '출장비·야간비 포함' },
    { key: 'fitting', label: '드레스 피팅비', hint: '화이트·블랙라벨·최종가봉' },
    { key: 'upgrade', label: '드레스 업그레이드', hint: '등급 상향 금액' },
    { key: 'makeup', label: '메이크업 지정·얼리스타트', hint: '부원장·원장, 5시 30분 이전' },
    { key: 'extra', label: '2부·폐백 의상·부케', hint: '폐백복·한복·부케 추가' }
  ];

  /* 판정 임계값 */
  var TH = {
    feeWarn: 15, feeBad: 30,          /* 실제 총액 중 추가금 비중 % */
    unlistedWarn: 8, unlistedBad: 15, /* 실제 총액 중 계약서 미기재 비중 % */
    depositWarnShare: 10,             /* 표준계약서 제6조 상한 */
    depositSpecial: 20,               /* 특별한 사정 합의 상한 */
    excessWarn: 8, excessBad: 20,     /* 실제 총액 중 위약금 초과 비중 % */
    withdrawBase: 7,                  /* 표준계약서 제4조 청약철회 */
    withdrawOffsite: 14,              /* 방문판매법 — 박람회 등 사업장 밖 계약 */
    withdrawHall: 15,                 /* 예식업 분쟁해결기준 청약철회 */
    riskWarn: 35, riskBad: 70,
    nearDays: 10                      /* 철회 기간이 막 지난 것으로 보는 범위 */
  };

  var PENALTY_TIERS = [
    { key: 'd90', prop: 'r90', label: 'D-90 이상', min: 90 },
    { key: 'd60', prop: 'r60', label: 'D-90~D-61', min: 60 },
    { key: 'd30', prop: 'r30', label: 'D-60~D-31', min: 30 },
    { key: 'last', prop: 'rLast', label: 'D-30 이내·당일', min: 0 }
  ];

  var BASIS_LABEL = {
    dispute: '소비자분쟁해결기준(결혼준비대행)',
    model: '결혼준비대행 표준계약서 제10조',
    hall: '소비자분쟁해결기준(예식업)'
  };

  /* ── 숫자 도우미 ── */
  function num(v, d) {
    if (typeof v === 'number') return isFinite(v) ? v : (d == null ? 0 : d);
    var s = String(v == null ? '' : v).replace(/,/g, '').replace(/[^0-9.\-]/g, '');
    var n = parseFloat(s);
    return isFinite(n) ? n : (d == null ? 0 : d);
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function pctOf(a, b) { return b > 0 ? (a / b) * 100 : 0; }
  function comma(n) {
    var v = Math.round(n);
    var sign = v < 0 ? '-' : '';
    return sign + String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function won(n) { return comma(n) + '원'; }
  function man(n) { return comma(Math.round(n / 10000)) + '만 원'; }

  /* ── 입력 정규화 ── */
  function normInput(input) {
    var I = input || {};
    var f = I.fees || {};
    var p = I.penalty || {};
    var fees = {};
    FEE_ITEMS.forEach(function (it) {
      var x = f[it.key] || {};
      fees[it.key] = { amount: Math.max(0, num(x.amount, 0)), listed: !!x.listed };
    });
    return {
      price: Math.max(0, num(I.price, 0)),
      deposit: Math.max(0, num(I.deposit, 0)),
      dday: clamp(Math.round(num(I.dday, 120)), 0, 900),
      elapsedDays: clamp(Math.round(num(I.elapsedDays, 0)), 0, 3650),
      accompanied: I.accompanied == null ? true : !!I.accompanied,
      started: !!I.started,
      offsite: !!I.offsite,
      hall: !!I.hall,
      provided: Math.max(0, num(I.provided, 0)),
      fees: fees,
      penalty: {
        r90: clamp(num(p.r90, 10), 0, 100),
        r60: clamp(num(p.r60, 20), 0, 100),
        r30: clamp(num(p.r30, 30), 0, 100),
        rLast: clamp(num(p.rLast, 50), 0, 100),
        refundBan: !!p.refundBan,
        delay: !!p.delay,
        noTransfer: !!p.noTransfer
      }
    };
  }

  /* ── 위약금 구간 ── */
  function penaltyTier(dday, p) {
    var d = num(dday, 0);
    for (var i = 0; i < PENALTY_TIERS.length; i++) {
      if (d >= PENALTY_TIERS[i].min) {
        return {
          key: PENALTY_TIERS[i].key,
          label: PENALTY_TIERS[i].label,
          rate: p ? p[PENALTY_TIERS[i].prop] : 0
        };
      }
    }
    return { key: 'last', label: 'D-30 이내·당일', rate: p ? p.rLast : 0 };
  }

  /* 예식업(웨딩홀) 기준 — 소비자 귀책 해제, 예식일까지 남은 일수 */
  function hallRate(dday) {
    var d = num(dday, 0);
    if (d >= 150) return { rate: 0, label: '150일 이상 — 계약금 환급' };
    if (d >= 60) return { rate: 10, label: '149~60일 — 총비용 10%' };
    if (d >= 30) return { rate: 20, label: '59~30일 — 총비용 20%' };
    if (d >= 10) return { rate: 40, label: '29~10일 — 총비용 40%' };
    if (d >= 1) return { rate: 50, label: '9~1일 — 총비용 50%' };
    return { rate: 70, label: '예식 당일 — 총비용 70%' };
  }

  function levelOfScore(score) {
    if (score >= TH.riskBad) return 'bad';
    if (score >= TH.riskWarn) return 'warn';
    return 'ok';
  }

  /* ── 본 계산 ── */
  function compute(input) {
    var inp = normInput(input);
    var price = inp.price;
    var deposit = price > 0 ? Math.min(inp.deposit, price) : inp.deposit;

    var totalFees = 0, unlisted = 0, listedTotal = 0;
    var items = FEE_ITEMS.map(function (it) {
      var f = inp.fees[it.key];
      totalFees += f.amount;
      if (f.listed) listedTotal += f.amount; else unlisted += f.amount;
      return {
        key: it.key, label: it.label, hint: it.hint,
        amount: f.amount, listed: f.listed, sharePct: 0
      };
    });

    var actualTotal = price + totalFees;
    items.forEach(function (x) { x.sharePct = pctOf(x.amount, actualTotal); });

    var feeRatio = pctOf(totalFees, actualTotal);
    var feeOverPrice = pctOf(totalFees, price);
    var unlistedRatio = pctOf(unlisted, actualTotal);
    var depositRatio = pctOf(deposit, price);
    var multiple = price > 0 ? actualTotal / price : 0;

    var withdrawDays = inp.offsite ? TH.withdrawOffsite : TH.withdrawBase;
    var inWithdraw = inp.elapsedDays <= withdrawDays;
    var provided = Math.min(inp.provided, price);

    var tier = penaltyTier(inp.dday, inp.penalty);
    var vendor = Math.min(price, Math.max(price * tier.rate / 100, inp.penalty.refundBan ? deposit : 0));

    var dispute, model;
    if (inWithdraw) {
      dispute = 0; model = 0;
    } else if (!inp.started) {
      dispute = price * 0.10;
      model = deposit;
    } else {
      dispute = provided + (price - provided) * 0.10;
      model = provided + (price - provided) * 0.10;
    }

    var hall = hallRate(inp.dday);
    var hallStd = inp.hall ? (inp.elapsedDays <= TH.withdrawHall ? 0 : price * hall.rate / 100) : 0;

    var tiers = PENALTY_TIERS.map(function (t) {
      var rate = inp.penalty[t.prop];
      return {
        key: t.key, label: t.label, rate: rate,
        amount: price * rate / 100,
        floor: inp.penalty.refundBan ? deposit : 0,
        current: t.key === tier.key
      };
    });
    tiers.forEach(function (t) {
      t.payable = Math.min(price, Math.max(t.amount, t.floor));
    });

    var excess = Math.max(0, vendor - dispute);
    var excessModel = Math.max(0, vendor - model);
    var excessHall = inp.hall ? Math.max(0, vendor - hallStd) : 0;

    /* 독소조항 리스크 점수 */
    var risk = {
      fee: clamp(pctOf(totalFees, actualTotal) / 60 * 24, 0, 24),
      unlisted: clamp(pctOf(unlisted, actualTotal) / 40 * 22, 0, 22),
      deposit: 0, refundban: inp.penalty.refundBan ? 12 : 0,
      penalty: clamp(pctOf(excess, actualTotal) / 50 * 22, 0, 22),
      delay: inp.penalty.delay ? 6 : 0,
      transfer: inp.penalty.noTransfer ? 5 : 0
    };
    var depCap = inp.accompanied ? TH.depositWarnShare : TH.depositSpecial;
    if (depositRatio > depCap * 2) risk.deposit = 14;
    else if (depositRatio > depCap) risk.deposit = clamp(7 + (depositRatio - depCap) * 0.8, 0, 14);
    else if (depositRatio > TH.depositWarnShare) risk.deposit = clamp((depositRatio - TH.depositWarnShare) * 0.7, 0, 14);
    risk.total = Math.round(clamp(risk.fee + risk.unlisted + risk.deposit + risk.refundban + risk.penalty + risk.delay + risk.transfer, 0, 100));
    risk.level = levelOfScore(risk.total);

    return {
      version: VERSION,
      inputs: inp,
      items: items,
      money: {
        price: price,
        deposit: deposit,
        depositRatio: depositRatio,
        totalFees: totalFees,
        listedTotal: listedTotal,
        unlisted: unlisted,
        unlistedRatio: unlistedRatio,
        actualTotal: actualTotal,
        feeRatio: feeRatio,
        feeOverPrice: feeOverPrice,
        multiple: multiple,
        cashToPrepare: actualTotal - deposit
      },
      penalty: {
        tier: tier,
        tiers: tiers,
        vendor: vendor,
        dispute: dispute,
        model: model,
        hall: hallStd,
        hallRate: hall.rate,
        hallLabel: hall.label,
        excess: excess,
        excessModel: excessModel,
        excessHall: excessHall,
        withdrawDays: withdrawDays,
        inWithdraw: inWithdraw,
        remainingWithdraw: withdrawDays - inp.elapsedDays,
        refundVendor: deposit - vendor,
        refundStandard: deposit - dispute,
        basis: '분쟁해결기준'
      },
      risk: risk,
      thresholds: TH,
      labels: BASIS_LABEL
    };
  }

  /* ── 진단 ── */
  function judge(res) {
    var R = res || compute(null);
    var M = R.money, P = R.penalty, K = R.risk, inp = R.inputs, th = R.thresholds || TH;
    var f = [];
    function add(level, key, text, detail, ask) {
      f.push({ level: level, key: key, text: text, detail: detail || '', ask: ask || '' });
    }

    /* 1. 추가금 비중 */
    if (M.totalFees <= 0) {
      add('ok', 'fees', '계약가 밖 추가금이 없습니다 — 표기 ' + won(M.price) + ' 그대로',
        '원본·헬퍼·피팅비가 모두 계약가에 들어 있는지 계약서 가격표에서 한 번 더 확인하세요');
    } else if (M.feeRatio >= th.feeBad) {
      add('bad', 'fees', '추가금이 실제 총액의 ' + M.feeRatio.toFixed(1) + '% — 표기 ' + won(M.price) + '이 실지출 ' + won(M.actualTotal) + '이 됩니다',
        '계약가의 ' + M.multiple.toFixed(2) + '배 · 추가금 ' + won(M.totalFees),
        '계약가에 무엇이 포함인지 항목별로 적고, 추가금 상한을 계약서에 숫자로 넣어 주세요');
    } else if (M.feeRatio >= th.feeWarn) {
      add('warn', 'fees', '실제 예상 총액 ' + won(M.actualTotal) + ' 중 ' + won(M.totalFees) + '(' + M.feeRatio.toFixed(1) + '%)이 계약가 밖 추가금',
        '계약가의 ' + M.multiple.toFixed(2) + '배로 봐야 합니다',
        '추가금 항목과 금액을 계약서에 먼저 적고, 안 쓰면 청구하지 않는다는 문구를 넣어 주세요');
    } else {
      add('ok', 'fees', '표기 ' + won(M.price) + '에 추가금 ' + won(M.totalFees) + '이 붙어 실제 ' + won(M.actualTotal) + ' · 추가금 비중 ' + M.feeRatio.toFixed(1) + '%',
        '예식 준비에서 흔한 수준이니 추가금이 더 붙지 않는지만 확인하세요');
    }

    /* 2. 계약서에 없는 항목 */
    if (M.unlisted <= 0) {
      add('ok', 'unlisted', '추가금 ' + won(M.totalFees) + '이 모두 계약서에 적혀 있습니다',
        '표준계약서 제8조는 적지 않은 요금을 나중에 요구하지 못하게 합니다');
    } else if (M.unlistedRatio >= th.unlistedBad) {
      add('bad', 'unlisted', '계약서에 없는 목 ' + won(M.unlisted) + ' — 표준계약서 제8조는 계약서에 적지 않은 추가 요금을 진행 중에 요구할 수 없다고 정합니다',
        '실제 총액의 ' + M.unlistedRatio.toFixed(1) + '% · 미기재 항목은 나중에 빠질 수 있는 돈이자 다툼이 되는 돈입니다',
        '계약서에 없는 항목은 나중에 청구하지 않는다는 문구를 특약에 넣어 주세요');
    } else {
      add('warn', 'unlisted', '계약서에 없는 항목 ' + won(M.unlisted) + '이 있습니다',
        '실제 총액의 ' + M.unlistedRatio.toFixed(1) + '%',
        '금액이 정해지지 않은 항목은 상한과 함께 계약서에 적어 주세요');
    }

    /* 3. 계약금 비율 */
    var depCap = inp.accompanied ? th.depositWarnShare : th.depositSpecial;
    if (M.price <= 0) {
      add('warn', 'deposit', '계약가가 0으로 들어와 계약금 비율을 볼 수 없습니다', '계약서에 적힌 총액을 넣으세요');
    } else if (M.depositRatio > Math.max(depCap * 2, th.depositSpecial)) {
      add('bad', 'deposit', '계약금 ' + won(M.deposit) + '은 계약가의 ' + M.depositRatio.toFixed(1) + '% — 상한 ' + depCap + '%를 크게 넘습니다',
        inp.accompanied ? '표준계약서 제6조는 총 대행요금의 10% 이내(특별한 사정 20%)로 정합니다' : '개별 업체 계약도 20%를 넘으면 해지 때 통째로 묶입니다',
        '계약금을 총액의 10%로 낮추고 나머지는 촬영 전·본식 전으로 나눠 주세요');
    } else if (M.depositRatio > depCap) {
      add('warn', 'deposit', '계약금 ' + won(M.deposit) + '은 계약가의 ' + M.depositRatio.toFixed(1) + '% — 상한 ' + depCap + '%를 넘습니다',
        inp.accompanied ? '표준계약서 제6조 상한 10%(특별한 사정 20%) 기준입니다' : '개별 업체 계약에 적용되는 상한은 없지만 해지 때 부담이 커집니다',
        '계약금을 총액의 10%로 낮추고 나머지는 일정별로 나눠 주세요');
    } else {
      add('ok', 'deposit', '계약금 ' + won(M.deposit) + '은 계약가의 ' + M.depositRatio.toFixed(1) + '% — 상한 안입니다',
        '잔금은 촬영 전·본식 전으로 나누고, 남은 금액을 한 번에 주지 않는 조건이 좋습니다');
    }

    /* 4. 계약금 환불 불가 조항 */
    if (inp.penalty.refundBan) {
      add('bad', 'refundban', '계약금 전액 환불 불가 조항 — 남은 기간을 보지 않고 계약금을 몰수하는 조항은 소비자원이 불공정 약관으로 본 유형입니다',
        '약관규제법 제9조로 다툴 수 있고, 해지 시점별 위약금 표로 바꾸는 것이 표준입니다',
        '계약금 환불 불가 조항을 지우고 해지 시점별 위약금 표로 바꿔 주세요');
    } else {
      add('ok', 'refundban', '계약금 환불 불가 조항은 없습니다', '해지하면 남은 일수에 따라 위약금만 빠지고 계약금은 정산됩니다');
    }

    /* 5. 위약금 초과 */
    var pct = P.excess > 0 ? pctOf(P.excess, M.actualTotal) : 0;
    if (P.excess <= 0) {
      add('ok', 'penalty', '지금(D-' + inp.dday + ') 취소해도 업체 표와 공정위 기준이 ' + won(P.vendor) + '으로 같습니다',
        '업체 약관 ' + P.tier.label + ' ' + P.tier.rate + '% · 기준 ' + R.labels.dispute);
    } else if (pct >= th.excessBad) {
      add('bad', 'penalty', '지금(D-' + inp.dday + ') 취소하면 업체 표대로 ' + won(P.vendor) + ', 공정위 기준 ' + won(P.dispute) + ' — ' + won(P.excess) + ' 초과',
        '업체 약관 ' + P.tier.label + ' 계약가의 ' + P.tier.rate + '% · 초과분이 실제 총액의 ' + pct.toFixed(1) + '%',
        '위약금을 소비자분쟁해결기준(개시 전 총 대행요금의 10%)으로 맞춰 주세요');
    } else {
      add('warn', 'penalty', '지금(D-' + inp.dday + ') 취소하면 업체 표 ' + won(P.vendor) + ' · 공정위 기준 ' + won(P.dispute) + ' — ' + won(P.excess) + ' 차이',
        '업체 약관 ' + P.tier.label + ' ' + P.tier.rate + '% 기준',
        '해지 위약금 상한을 공정위 기준으로 맞추고, 표를 계약서에 붙여 주세요');
    }

    /* 6. 청약철회 기간 */
    if (P.inWithdraw) {
      add('ok', 'withdraw', '계약서를 받은 지 ' + inp.elapsedDays + '일 — ' + P.withdrawDays + '일 안이면 계약금까지 돌려받고 위약금이 없습니다',
        (inp.offsite ? '박람회처럼 사업장 밖에서 맺은 계약은 방문판매법 14일' : '표준계약서 제4조 7일') + ' · 남은 기간 ' + P.remainingWithdraw + '일',
        '지금이 가장 싸게 빠질 수 있는 구간이라, 해지할 생각이면 오늘 서면으로 통보하세요');
    } else if (inp.elapsedDays <= P.withdrawDays + th.nearDays) {
      add('warn', 'withdraw', '청약철회 기간 ' + P.withdrawDays + '일이 ' + (inp.elapsedDays - P.withdrawDays) + '일 지났습니다 — 이제는 해지 시점별 위약금이 적용됩니다',
        '계약 체결일 ' + inp.elapsedDays + '일 전 · 기준 ' + P.withdrawDays + '일');
    } else {
      add('ok', 'withdraw', '청약철회 기간(' + P.withdrawDays + '일)은 지났습니다 — 해지하면 D-day 위약금으로 정산합니다',
        '계약 체결일 ' + inp.elapsedDays + '일 전');
    }

    /* 7. 원본·수정본 구매비 */
    var src = inp.fees.source;
    if (src.amount > 0 && !src.listed) {
      add('bad', 'source', '원본·수정본 ' + won(src.amount) + '이 계약서에 없습니다 — 원본은 보통 선택인데 패키지에 묶고 나중에 값을 부르는 구조입니다',
        '표준계약서 가격표도 원본·수정본을 기본 포함과 따로 받는 항목으로 나눠 적게 합니다',
        '원본 전체 구매는 선택으로 두고, 필요할 때 장당 단가로 사겠습니다');
    } else if (src.amount > 0) {
      add('warn', 'source', '원본·수정본 ' + won(src.amount) + '이 계약서에 적혀 있습니다',
        '수정본 장당 단가와 원본 전체 구매가가 각각 얼마인지 나눠 적혀 있는지 확인하세요',
        '원본 전체 구매는 선택으로 두고 장당 단가를 적어 주세요');
    } else {
      add('ok', 'source', '원본·수정본 구매비 0원 — 계약가에 들어간 조건입니다',
        '나중에 원본 전체 구매를 권하면 그때 단가를 확인하세요');
    }

    /* 8. 헬퍼비 */
    var hel = inp.fees.helper;
    if (hel.amount > 0 && !hel.listed) {
      add('bad', 'helper', '헬퍼비 ' + won(hel.amount) + '이 계약서에 없습니다 — 본식·촬영 당일에 현장에서 부르기 쉬운 항목입니다',
        '표준계약서 가격표도 헬퍼비를 따로 받는 항목으로 두고 금액을 적게 합니다',
        '헬퍼비는 본식·촬영 각각 얼마인지 계약서에 적고 출장·야간비 포함인지 확인해 주세요');
    } else if (hel.amount > 0) {
      add('ok', 'helper', '헬퍼비 ' + won(hel.amount) + '이 계약서에 적혀 있습니다',
        '출장비·야간비가 이 금액에 포함인지, 몇 명 기준인지 확인하세요');
    } else {
      add('ok', 'helper', '헬퍼비 0원 — 별도 청구가 없는 조건입니다',
        '본식 당일 헬퍼가 붙는지 계약서에 적어 두면 안전합니다');
    }

    /* 9. 일정 연기 */
    if (inp.penalty.delay) {
      add('warn', 'delay', '일정을 연기해도 위약금이 붙는 조항입니다',
        '보통 1회까지는 위약금 없이 날짜를 바꿀 수 있고, 업체도 그렇게 처리합니다',
        '일정 변경은 1회까지 위약금 없이 가능하다는 문구를 넣어 주세요');
    } else {
      add('ok', 'delay', '일정 연기 시 위약금 조항은 없습니다', '날짜 변경 가능 시점과 횟수를 계약서에 적어 두세요');
    }

    /* 10. 제3자 양도 */
    if (inp.penalty.noTransfer) {
      add('warn', 'transfer', '제3자 양도를 막는 조항이 있습니다 — 불가피할 때 가족·지인에게 넘길 수 없습니다',
        '양도가 아예 안 되는 것은 아니고 업체 동의가 필요하다는 정도로 좁히는 것이 보통입니다',
        '업체 동의가 있으면 가족·지인에게 양도할 수 있다는 문구를 넣어 주세요');
    } else {
      add('ok', 'transfer', '양도를 막는 조항은 없습니다', '양도 시 비용이 붙는지 정도만 확인하세요');
    }

    /* 11. 예식장 대관이 포함된 경우 */
    if (inp.hall) {
      var hallPct = pctOf(P.excessHall, M.actualTotal);
      if (P.excessHall > 0) {
        add(hallPct >= th.excessBad ? 'bad' : 'warn', 'hall',
          '예식장 대관이 포함된 계약 — 예식업 기준(D-' + inp.dday + ')은 ' + won(P.hall) + '인데 업체 표는 ' + won(P.vendor) + '입니다',
          '예식업 분쟁유형 ' + P.hallLabel + ' · 위약금은 연회비·대관료·예식비용을 합친 총비용 기준입니다',
          '예식장 몫 위약금은 예식업 기준(시기별 총비용 비율)으로 따로 계산해 달라고 하세요');
      } else {
        add('ok', 'hall', '예식장 기준(D-' + inp.dday + ') ' + won(P.hall) + ' — 업체 표보다 높지 않습니다',
          '예식업 분쟁유형 ' + P.hallLabel);
      }
    }

    var worst = 'ok';
    f.forEach(function (x) {
      if (x.level === 'bad') worst = 'bad';
      else if (x.level === 'warn' && worst !== 'bad') worst = 'warn';
    });

    var level = R.risk.level;
    /* 점수가 낮게 나와도 위험 항목이 있으면 적정으로 두지 않는다 */
    if (level === 'ok' && worst === 'bad') level = 'warn';

    return {
      level: level,
      worstFinding: worst,
      findings: f,
      asks: f.filter(function (x) { return x.ask && x.level !== 'ok'; }).map(function (x) { return { key: x.key, level: x.level, ask: x.ask }; })
    };
  }

  /* ── 비교 시뮬레이션 ── */
  function cloneInput(input) {
    var I = input || {};
    var f = I.fees || {};
    var p = I.penalty || {};
    var fees = {};
    FEE_ITEMS.forEach(function (it) {
      var x = f[it.key] || {};
      fees[it.key] = { amount: x.amount, listed: x.listed };
    });
    return {
      price: I.price, deposit: I.deposit, dday: I.dday, elapsedDays: I.elapsedDays,
      accompanied: I.accompanied, started: I.started, offsite: I.offsite, hall: I.hall,
      provided: I.provided, fees: fees,
      penalty: { r90: p.r90, r60: p.r60, r30: p.r30, rLast: p.rLast, refundBan: p.refundBan, delay: p.delay, noTransfer: p.noTransfer }
    };
  }

  function scenarios(input) {
    var base = compute(input);
    var list = [];

    function push(id, label, note, raw, basisPenalty) {
      var c = compute(raw);
      var j = judge(c);
      list.push({
        id: id, label: label, note: note,
        total: c.money.actualTotal,
        diff: c.money.actualTotal - base.money.actualTotal,
        penalty: basisPenalty ? c.penalty.dispute : c.penalty.vendor,
        standard: c.penalty.dispute,
        risk: c.risk.total,
        level: j.level,
        current: id === 'now'
      });
    }

    push('now', '지금 계약 그대로', '입력한 조건', input);

    if (base.inputs.fees.source.amount > 0) {
      var noSrc = cloneInput(input);
      noSrc.fees.source.amount = 0;
      push('no-source', '원본·수정본 구매 빼기', '원본은 필요할 때 장당으로', noSrc);
    }

    if (base.inputs.fees.upgrade.amount > 1000000) {
      var capUp = cloneInput(input);
      capUp.fees.upgrade.amount = 1000000;
      push('upgrade-cap', '드레스 업그레이드 100만 원 상한', '기본 등급에서 고르는 조건', capUp);
    }

    var listedOnly = cloneInput(input);
    FEE_ITEMS.forEach(function (it) { if (!listedOnly.fees[it.key].listed) listedOnly.fees[it.key].amount = 0; });
    if (base.money.unlisted > 0) {
      push('listed-only', '계약서에 없는 항목 전부 빼기', '표준계약서 제8조 적용', listedOnly);
    }

    if (base.inputs.deposit > base.inputs.price * 0.1) listedOnly.deposit = base.inputs.price * 0.1;
    listedOnly.penalty.r90 = 10; listedOnly.penalty.r60 = 10;
    listedOnly.penalty.r30 = 10; listedOnly.penalty.rLast = 10;
    listedOnly.penalty.refundBan = false; listedOnly.penalty.delay = false; listedOnly.penalty.noTransfer = false;
    push('standard', '표준약관대로 다시 쓰기', '미기재 항목 제외 · 계약금 10% · 위약금 10%', listedOnly, true);

    return list;
  }

  /* ── 프리셋 ── */
  var PRESETS = [
    {
      id: 'gangnam', label: '강남 플래너 동행 스드메', sub: '적정',
      note: '플래너가 붙은 강남 표준 구성 — 계약가 420만 원에 헬퍼비 50만 원이 계약서에 적혀 있고, 해지 위약금도 공정위 기준과 같은 10%라 계약서대로 두고 추가금만 막으면 됩니다',
      v: {
        price: 4200000, deposit: 420000, dday: 120, elapsedDays: 40,
        accompanied: true, started: false, offsite: false, hall: false, provided: 0,
        fees: {
          source: { amount: 0, listed: true },
          helper: { amount: 500000, listed: true },
          fitting: { amount: 0, listed: true },
          upgrade: { amount: 0, listed: true },
          makeup: { amount: 0, listed: true },
          extra: { amount: 0, listed: true }
        },
        penalty: { r90: 10, r60: 20, r30: 30, rLast: 50, refundBan: false, delay: false, noTransfer: true }
      }
    },
    {
      id: 'expo', label: '박람회 저가 패키지', sub: '주의',
      note: '박람회에서 190만 원짜리 패키지로 계약하고 계약서를 받은 지 사흘째 — 원본 165만 원과 헬퍼비 60만 원이 계약서에 없어 실제로는 415만 원이 되고, 14일 안이라 지금이면 계약금까지 돌려받고 빠질 수 있습니다',
      v: {
        price: 1900000, deposit: 300000, dday: 150, elapsedDays: 3,
        accompanied: false, started: false, offsite: true, hall: false, provided: 0,
        fees: {
          source: { amount: 1650000, listed: false },
          helper: { amount: 600000, listed: false },
          fitting: { amount: 0, listed: true },
          upgrade: { amount: 0, listed: true },
          makeup: { amount: 0, listed: true },
          extra: { amount: 0, listed: true }
        },
        penalty: { r90: 30, r60: 50, r30: 70, rLast: 90, refundBan: false, delay: false, noTransfer: true }
      }
    },
    {
      id: 'high-end', label: '하이엔드 드레스샵', sub: '위험',
      note: '드레스샵에서 620만 원에 계약하고 계약금 200만 원을 낸 상태 — 업그레이드 280만 원이 계약서에 없고 계약금 환불 불가·연기 위약금·양도 금지까지 붙었으며, 지금 취소하면 업체 표대로 620만 원, 공정위 기준으로는 62만 원입니다',
      v: {
        price: 6200000, deposit: 2000000, dday: 100, elapsedDays: 25,
        accompanied: false, started: false, offsite: false, hall: true, provided: 0,
        fees: {
          source: { amount: 1200000, listed: true },
          helper: { amount: 0, listed: true },
          fitting: { amount: 600000, listed: true },
          upgrade: { amount: 2800000, listed: false },
          makeup: { amount: 0, listed: true },
          extra: { amount: 450000, listed: true }
        },
        penalty: { r90: 100, r60: 100, r30: 100, rLast: 100, refundBan: true, delay: true, noTransfer: true }
      }
    },
    {
      id: 'direct', label: '직거래 스튜디오·메이크업', sub: '적정',
      note: '스튜디오와 메이크업을 따로 계약한 구성 — 원본 30만 원·헬퍼비 15만 원·얼리스타트 15만 원이 모두 계약서에 적혀 있고 계약금도 10%라 위약금까지 기준과 같습니다',
      v: {
        price: 2400000, deposit: 240000, dday: 200, elapsedDays: 60,
        accompanied: false, started: false, offsite: false, hall: false, provided: 0,
        fees: {
          source: { amount: 300000, listed: true },
          helper: { amount: 150000, listed: true },
          fitting: { amount: 0, listed: true },
          upgrade: { amount: 0, listed: true },
          makeup: { amount: 150000, listed: true },
          extra: { amount: 0, listed: true }
        },
        penalty: { r90: 10, r60: 20, r30: 40, rLast: 60, refundBan: false, delay: false, noTransfer: false }
      }
    }
  ];

  function preset(id) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) return PRESETS[i];
    return PRESETS[0];
  }

  return {
    VERSION: VERSION,
    LEVEL_LABEL: LEVEL_LABEL,
    THRESHOLDS: TH,
    PRESETS: PRESETS,
    FEE_ITEMS: FEE_ITEMS,
    PENALTY_TIERS: PENALTY_TIERS,
    BASIS_LABEL: BASIS_LABEL,
    num: num, clamp: clamp, pctOf: pctOf,
    comma: comma, won: won, man: man,
    normInput: normInput, penaltyTier: penaltyTier, hallRate: hallRate,
    levelOfScore: levelOfScore,
    compute: compute, judge: judge, scenarios: scenarios, cloneInput: cloneInput,
    preset: preset
  };
});
