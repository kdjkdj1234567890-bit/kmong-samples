/* AgriMargin Calc 단위 테스트 — QuickJS 또는 브라우저에서 실행
   window.__regTests 에 결과 배열을 남긴다 (run_tests.py가 읽는다) */
(function () {
  'use strict';
  var M = window.AGC;
  var T = window.__regTests = [];
  var TODAY = '2026-12-26';

  function ok(name, cond, detail) {
    T.push({ name: name, pass: !!cond, detail: detail == null ? '' : String(detail) });
  }
  function eq(name, actual, expected) {
    ok(name, actual === expected, 'actual=' + JSON.stringify(actual) + ' expected=' + JSON.stringify(expected));
  }
  function near(name, actual, expected, tol) {
    var d = Math.abs(actual - expected);
    ok(name, isFinite(actual) && d <= (tol == null ? 1e-6 : tol), 'actual=' + actual + ' expected=' + expected);
  }
  function findText(findings, sub) {
    for (var i = 0; i < findings.length; i++) {
      if (String(findings[i].text).indexOf(sub) >= 0 || String(findings[i].detail || '').indexOf(sub) >= 0) return findings[i];
    }
    return null;
  }
  function cmpOf(res, id) {
    for (var i = 0; i < res.comparison.length; i++) if (res.comparison[i].id === id) return res.comparison[i];
    return null;
  }
  function baseInput(extra) {
    var d = {
      preset: null, today: TODAY, name: '테스트 상품', channel: 'smartstore_basic', taxMode: 'exempt',
      supplyCost: 14000, shippingCost: 3500, otherCost: 0, salePrice: 23900,
      targetMarginPct: 18, adPct: 0, csLossPct: 2, npayPct: 3.63, pallangFeePct: 3.5, withholdingPct: 3.3,
      orders: 0, salesYtd: 0, salesPrev: 0
    };
    if (extra) Object.keys(extra).forEach(function (k) { d[k] = extra[k]; });
    return d;
  }
  function comp(extra) { return M.compute(baseInput(extra)); }

  /* ── 1. 상수·유틸 ── */
  eq('VERSION', M.VERSION, '1.0.0');
  eq('ORDER_LIMIT', M.ORDER_LIMIT, 50);
  eq('SALES_YTD_LIMIT', M.SALES_YTD_LIMIT, 44000000);
  eq('SALES_PREV_LIMIT', M.SALES_PREV_LIMIT, 48000000);
  eq('NEAR_LIMIT', M.NEAR_LIMIT, 0.8);
  eq('VAT_DIVISOR', M.VAT_DIVISOR, 11);
  eq('PARTNERS_RATE_PCT', M.PARTNERS_RATE_PCT, 3);
  eq('DEFAULT_WITHHOLDING_PCT', M.DEFAULT_WITHHOLDING_PCT, 3.3);
  eq('DEFAULT_NPAY_PCT', M.DEFAULT_NPAY_PCT, 3.63);
  eq('DEFAULT_PALLANG_FEE_PCT', M.DEFAULT_PALLANG_FEE_PCT, 3.5);
  eq('DEFAULT_TARGET_MARGIN_PCT', M.DEFAULT_TARGET_MARGIN_PCT, 18);
  eq('NEAR_TARGET_GAP', M.NEAR_TARGET_GAP, 0.05);
  eq('MAX_SLOTS', M.MAX_SLOTS, 8);
  eq('CHANNELS.length', M.CHANNELS.length, 5);
  eq('PRESETS.length', M.PRESETS.length, 4);
  eq('NPAY_OPTIONS.length', M.NPAY_OPTIONS.length, 5);
  eq('TAX_MODES.length', M.TAX_MODES.length, 2);
  eq('CHANNELS[0].id', M.CHANNELS[0].id, 'smartstore_basic');
  eq('CHANNELS[4].id', M.CHANNELS[4].id, 'partners');
  eq('CHANNELS[4].kind', M.CHANNELS[4].kind, 'affiliate');
  eq('NPAY first', M.NPAY_OPTIONS[0].pct, 1.947);
  eq('NPAY last', M.NPAY_OPTIONS[4].pct, 3.630);

  eq('num string', M.num('23,900'), 23900);
  eq('num empty', M.num(''), 0);
  eq('num null', M.num(null), 0);
  eq('num dash', M.num('-'), 0);
  eq('num negative', M.num('-5'), -5);
  eq('num junk', M.num('abc'), 0);
  eq('fmt 0', M.fmt(0), '0');
  eq('fmt 23900', M.fmt(23900), '23,900');
  eq('fmt -3795', M.fmt(-3795), '-3,795');
  eq('fmtDec', M.fmtDec(6.63, 2), '6.63');
  eq('fmtDec 1234.5', M.fmtDec(1234.5, 1), '1,234.5');
  eq('pct', M.pct(0.18146, 1), '18.1%');
  eq('signed +', M.signed(4337), '+4,337');
  eq('signed -', M.signed(-3795), '-3,795');
  eq('ceil100', M.ceil100(22073.3), 22100);
  eq('ceil100 exact', M.ceil100(23900), 23900);
  eq('ceil100 small', M.ceil100(1), 100);
  ok('todayISO shape', /^\d{4}-\d{2}-\d{2}$/.test(M.todayISO()), M.todayISO());

  eq('channelById unknown', M.channelById('nope').id, 'smartstore_basic');
  eq('channelLabel', M.channelLabel('coupang_mp'), '쿠팡 마켓플레이스 · 식품 11.66%');
  eq('channelShort', M.channelShort('partners'), '쿠팡 파트너스');
  eq('presetById unknown', M.presetById('nope'), null);
  eq('preset ids', M.PRESETS.map(function (p) { return p.id; }).join(','), 'gamgyul,hallabong,strawberry,kimchi');
  eq('taxLabel exempt', M.taxLabel('exempt'), '면세 원물 0%');
  eq('taxLabel taxable', M.taxLabel('taxable'), '과세 10%');

  var pi = M.presetInput('gamgyul');
  eq('presetInput id', pi.preset, 'gamgyul');
  eq('presetInput sale', pi.salePrice, 23900);
  pi.salePrice = 1;
  eq('presetInput copy isolated', M.PRESETS[0].input.salePrice, 23900);
  eq('presetInput unknown fallback', M.presetInput('nope').preset, 'gamgyul');

  /* ── 2. 채널 요율 ── */
  near('fee smartstore_basic', M.effectiveFeeRatePct(M.normalize(baseInput())), 6.63);
  near('fee smartstore_marketing', M.effectiveFeeRatePct(M.normalize(baseInput({ channel: 'smartstore_marketing' }))), 4.63);
  near('fee coupang_mp', M.effectiveFeeRatePct(M.normalize(baseInput({ channel: 'coupang_mp' }))), 11.66);
  near('fee pallang default', M.effectiveFeeRatePct(M.normalize(baseInput({ channel: 'pallang' }))), 3.5);
  near('fee pallang custom', M.effectiveFeeRatePct(M.normalize(baseInput({ channel: 'pallang', pallangFeePct: 5.5 }))), 5.5);
  near('fee partners 0', M.effectiveFeeRatePct(M.normalize(baseInput({ channel: 'partners' }))), 0);
  near('fee npay 1.947', M.effectiveFeeRatePct(M.normalize(baseInput({ npayPct: 1.947 }))), 4.947);
  near('fee npay 3.003', M.effectiveFeeRatePct(M.normalize(baseInput({ npayPct: 3.003 }))), 6.003);
  near('affiliate net default', M.affiliateNetRatePct(M.normalize(baseInput({ channel: 'partners' }))), 2.901, 1e-9);
  near('affiliate net 2.2', M.affiliateNetRatePct(M.normalize(baseInput({ channel: 'partners', withholdingPct: 2.2 }))), 2.934, 1e-9);

  /* ── 3. 정규화 ── */
  var n = M.normalize({});
  eq('normalize default channel', n.channel, 'smartstore_basic');
  eq('normalize default tax', n.taxMode, 'exempt');
  eq('normalize default target', n.targetMarginPct, 18);
  eq('normalize default npay', n.npayPct, 3.63);
  eq('normalize default pallang', n.pallangFeePct, 3.5);
  eq('normalize default withholding', n.withholdingPct, 3.3);
  eq('normalize default name', n.name, '상품');
  eq('normalize empty target -> default', M.normalize({ targetMarginPct: '' }).targetMarginPct, 18);
  eq('normalize empty npay -> default', M.normalize({ npayPct: '' }).npayPct, 3.63);
  eq('normalize clamp supply', M.normalize({ supplyCost: -100 }).supplyCost, 0);
  eq('normalize clamp sale', M.normalize({ salePrice: 5e12 }).salePrice, M.MAX_SALE);
  eq('normalize clamp target', M.normalize({ targetMarginPct: 500 }).targetMarginPct, 80);
  eq('normalize clamp ad', M.normalize({ adPct: 99 }).adPct, 50);
  eq('normalize clamp cs', M.normalize({ csLossPct: -3 }).csLossPct, 0);
  eq('normalize clamp npay', M.normalize({ npayPct: 99 }).npayPct, 10);
  eq('normalize clamp pallang', M.normalize({ pallangFeePct: 99 }).pallangFeePct, 50);
  eq('normalize clamp withholding', M.normalize({ withholdingPct: 99 }).withholdingPct, 10);
  eq('normalize unknown channel', M.normalize({ channel: 'zzz' }).channel, 'smartstore_basic');
  eq('normalize unknown tax -> exempt', M.normalize({ taxMode: 'zzz' }).taxMode, 'exempt');
  eq('normalize orders floor', M.normalize({ orders: 3.9 }).orders, 3);
  eq('normalize orders clamp', M.normalize({ orders: 5e9 }).orders, M.MAX_ORDERS);
  eq('normalize name trim', M.normalize({ name: '  감귤  ' }).name, '감귤');
  ok('normalize clamped flag', M.normalize({ supplyCost: -1, adPct: 99 }).flags.clamped.indexOf('supplyCost') >= 0);
  ok('normalize clamped flag2', M.normalize({ adPct: 99 }).flags.clamped.indexOf('adPct') >= 0);
  eq('normalize clamped empty when clean', M.normalize(baseInput()).flags.clamped.length, 0);

  /* ── 4. 프리셋 4종 ── */
  var g = M.compute(M.presetInput('gamgyul'));
  eq('gamgyul feeRatePct', g.metrics.feeRatePct, 6.63);
  eq('gamgyul fee', g.metrics.fee, 1585);
  eq('gamgyul cs', g.metrics.csLoss, 478);
  eq('gamgyul ad', g.metrics.adCost, 0);
  eq('gamgyul vat', g.metrics.vat, 0);
  eq('gamgyul profit', g.metrics.profit, 4337);
  near('gamgyul margin', g.metrics.marginRate, 0.1814644, 1e-6);
  eq('gamgyul recommended', g.metrics.recommendedPrice, 23900);
  eq('gamgyul recommendedProfit', g.metrics.recommendedProfit, 4337);
  eq('gamgyul breakeven', g.metrics.breakevenPrice, 19153);
  eq('gamgyul verdict', g.verdict.label, '목표 달성');
  eq('gamgyul verdict level', g.verdict.level, 'good');
  eq('gamgyul taxLabel', g.metrics.taxLabel, '면세 원물 0%');
  ok('gamgyul flags', g.flags.hasSale && g.flags.meetsTarget && !g.flags.loss && !g.flags.isAffiliate);
  eq('gamgyul comparison length', g.comparison.length, 5);
  eq('gamgyul cmp basic', cmpOf(g, 'smartstore_basic').profit, 4337);
  eq('gamgyul cmp marketing', cmpOf(g, 'smartstore_marketing').profit, 4815);
  eq('gamgyul cmp coupang', cmpOf(g, 'coupang_mp').profit, 3135);
  eq('gamgyul cmp pallang', cmpOf(g, 'pallang').profit, 5085);
  eq('gamgyul cmp partners', cmpOf(g, 'partners').profit, 693);
  eq('gamgyul cmp active count', g.comparison.filter(function (c) { return c.isActive; }).length, 1);
  ok('gamgyul cmp active basic', cmpOf(g, 'smartstore_basic').isActive === true && cmpOf(g, 'coupang_mp').isActive === false);
  ok('gamgyul cmp partner affiliate flag', cmpOf(g, 'partners').isAffiliate === true);
  eq('gamgyul limit safe', g.limit.level, 'safe');
  eq('gamgyul limit remainingOrders', g.limit.remainingOrders, 50);
  eq('gamgyul additionalUnits', g.limit.additionalUnits, 50);
  eq('gamgyul binding', g.limit.binding, 'orders');
  ok('gamgyul finding exempt', findText(g.findings, '면세 원물(0%)') !== null);
  ok('gamgyul finding fee', findText(g.findings, '채널 수수료 1,585원') !== null);
  ok('gamgyul finding limit', findText(g.findings, '무사업자 한도 여유') !== null);
  ok('gamgyul finding recommended match', findText(g.findings, '현재 판매가가 권장 판매가와 일치') !== null);

  var h = M.compute(M.presetInput('hallabong'));
  eq('hallabong fee', h.metrics.fee, 2035);
  eq('hallabong cs', h.metrics.csLoss, 614);
  eq('hallabong profit', h.metrics.profit, 5551);
  eq('hallabong recommended', h.metrics.recommendedPrice, 30700);
  eq('hallabong breakeven', h.metrics.breakevenPrice, 24625);
  eq('hallabong verdict', h.verdict.label, '목표 달성');
  near('hallabong margin', h.metrics.marginRate, 0.1808143, 1e-6);

  var s = M.compute(M.presetInput('strawberry'));
  eq('strawberry channel', s.metrics.channel, 'coupang_mp');
  eq('strawberry feeRatePct', s.metrics.feeRatePct, 11.66);
  eq('strawberry fee', s.metrics.fee, 5002);
  eq('strawberry cs', s.metrics.csLoss, 2145);
  eq('strawberry profit', s.metrics.profit, 7753);
  eq('strawberry recommended', s.metrics.recommendedPrice, 42900);
  eq('strawberry breakeven', s.metrics.breakevenPrice, 33597);
  eq('strawberry verdict', s.verdict.label, '목표 달성');
  eq('strawberry cmp basic', cmpOf(s, 'smartstore_basic').profit, 9911);
  ok('strawberry finding coupang', findText(s.findings, '쿠팡 MP 수수료 11.66%') !== null);
  ok('strawberry finding cs', findText(s.findings, 'CS·변질 손실률 5.0%') !== null);

  var k = M.compute(M.presetInput('kimchi'));
  eq('kimchi taxMode', k.metrics.taxMode, 'taxable');
  eq('kimchi vat', k.metrics.vat, 918);
  eq('kimchi fee', k.metrics.fee, 1465);
  eq('kimchi cs', k.metrics.csLoss, 221);
  eq('kimchi profit', k.metrics.profit, 3996);
  near('kimchi margin', k.metrics.marginRate, 0.1808145, 1e-6);
  eq('kimchi recommended', k.metrics.recommendedPrice, 22100);
  eq('kimchi breakeven', k.metrics.breakevenPrice, 17302);
  eq('kimchi verdict', k.verdict.label, '목표 달성');
  eq('kimchi limit level', k.limit.level, 'near');
  eq('kimchi limit remainingOrders', k.limit.remainingOrders, 3);
  eq('kimchi limit remainingSales', k.limit.remainingSales, 4500000);
  eq('kimchi additionalUnits', k.limit.additionalUnits, 3);
  ok('kimchi finding taxable', findText(k.findings, '2026-01-01 과세 전환 상품') !== null);
  ok('kimchi finding limit near', findText(k.findings, '무사업자 한도 80% 돌파') !== null);

  /* 권장 판매가에서 계산하면 목표 달성 */
  ['gamgyul', 'hallabong', 'strawberry', 'kimchi'].forEach(function (id) {
    var p = M.presetInput(id);
    var r0 = M.compute(p);
    p.salePrice = r0.metrics.recommendedPrice;
    var r1 = M.compute(p);
    ok('recommended price meets target ' + id, r1.metrics.marginRate + 1e-9 >= p.targetMarginPct / 100, r1.metrics.marginRate);
  });
  /* 권장 판매가보다 100원 낮으면 목표 미달 */
  var p2 = M.presetInput('gamgyul');
  p2.salePrice = 23800;
  var r2 = M.compute(p2);
  ok('recommended -100 below target', r2.metrics.marginRate < 0.18, r2.metrics.marginRate);
  eq('recommended -100 verdict', r2.verdict.label, '목표 근접');

  /* ── 5. 판정 경계 ── */
  var loss = comp({ salePrice: 15000 });
  eq('loss fee', loss.metrics.fee, 995);
  eq('loss cs', loss.metrics.csLoss, 300);
  eq('loss profit', loss.metrics.profit, -3795);
  eq('loss verdict', loss.verdict.label, '적자');
  eq('loss level', loss.verdict.level, 'bad');
  ok('loss flag', loss.flags.loss === true);
  ok('loss finding', findText(loss.findings, '적자 — 판매가가 원가·수수료보다 낮습니다') !== null);

  var low = comp({ salePrice: 21000 });
  eq('low fee', low.metrics.fee, 1392);
  eq('low cs', low.metrics.csLoss, 420);
  eq('low profit', low.metrics.profit, 1688);
  eq('low verdict', low.verdict.label, '마진 부족');
  eq('low level', low.verdict.level, 'warn');
  ok('low finding', findText(low.findings, '마진 부족') !== null);

  var nearT = comp({ salePrice: 23000 });
  eq('nearT profit', nearT.metrics.profit, 3515);
  eq('nearT verdict', nearT.verdict.label, '목표 근접');
  eq('nearT level', nearT.verdict.level, 'ok');
  ok('nearT finding', findText(nearT.findings, '목표 근접') !== null);
  ok('nearT finding supply cut', findText(nearT.findings, '공급가를') !== null);

  var zeroSale = comp({ salePrice: 0 });
  eq('zeroSale verdict', zeroSale.verdict.label, '입력 대기');
  eq('zeroSale level', zeroSale.verdict.level, 'none');
  ok('zeroSale flag hasSale false', zeroSale.flags.hasSale === false);
  ok('zeroSale finding start', findText(zeroSale.findings, '판매가를 입력하면') !== null);
  eq('zeroSale limit additionalUnits', zeroSale.limit.additionalUnits, 50);
  eq('zeroSale breakeven still computed', zeroSale.metrics.breakevenPrice, 19153);
  eq('zeroSale recommended still computed', zeroSale.metrics.recommendedPrice, 23900);

  /* 정확히 목표 경계: 23900이 18.146% → target을 18.146로 두면 근접, target 20이면 마진 부족? 18.146 < 20-5=15 → no, 18.146 >= 15 → 목표 근접 */
  var t20 = comp({ targetMarginPct: 20 });
  eq('target20 verdict', t20.verdict.label, '목표 근접');
  var t30 = comp({ targetMarginPct: 30 });
  eq('target30 verdict', t30.verdict.label, '마진 부족');
  eq('target30 recommended > 23900', t30.metrics.recommendedPrice > 23900, true);

  /* ── 6. 채널·과세 전환 ── */
  var mk = comp({ channel: 'smartstore_marketing' });
  eq('marketing feeRate', mk.metrics.feeRatePct, 4.63);
  eq('marketing fee', mk.metrics.fee, 1107);
  eq('marketing profit', mk.metrics.profit, 4815);
  ok('marketing finding', findText(mk.findings, '마케팅링크 1%') !== null);

  var np = comp({ npayPct: 1.947 });
  near('npay1947 feeRate', np.metrics.feeRatePct, 4.947);
  eq('npay1947 fee', np.metrics.fee, 1182);
  eq('npay1947 profit', np.metrics.profit, 4740);

  var pal = comp({ channel: 'pallang', pallangFeePct: 5 });
  eq('pallang feeRate', pal.metrics.feeRatePct, 5);
  eq('pallang fee', pal.metrics.fee, 1195);
  eq('pallang profit', pal.metrics.profit, 4727);
  ok('pallang finding', findText(pal.findings, '팔랑 수수료는 입력형') !== null);

  var cp = comp({ channel: 'coupang_mp' });
  eq('coupang feeRate', cp.metrics.feeRatePct, 11.66);
  eq('coupang fee', cp.metrics.fee, 2787);
  eq('coupang profit', cp.metrics.profit, 3135);
  ok('coupang finding', findText(cp.findings, '쿠팡 MP 수수료 11.66%') !== null);
  ok('coupang recommended > basic', cp.metrics.recommendedPrice > g.metrics.recommendedPrice);

  var tax = comp({ taxMode: 'taxable' });
  eq('taxable vat', tax.metrics.vat, 900); /* (23900-14000)/11 = 900 */
  eq('taxable profit', tax.metrics.profit, 4337 - 900);
  ok('taxable flag', tax.flags.taxable === true);
  ok('taxable finding', findText(tax.findings, '2026-01-01 과세 전환 상품') !== null);
  ok('taxable no exempt finding', findText(tax.findings, '면세 원물(0%)') === null);
  ok('taxable recommended > exempt', tax.metrics.recommendedPrice > g.metrics.recommendedPrice);

  var taxLoss = comp({ taxMode: 'taxable', supplyCost: 12000, salePrice: 10000, csLossPct: 0 });
  eq('taxable negative vat', taxLoss.metrics.vat, -182); /* -2000/11 = -181.8 → -182 */
  eq('taxable loss profit', taxLoss.metrics.profit, 10000 - 12000 - 3500 - 663 + 182);

  /* ── 7. 파트너스 ── */
  var pa = comp({ channel: 'partners' });
  eq('partners fee', pa.metrics.fee, 0);
  eq('partners vat', pa.metrics.vat, 0);
  eq('partners profit', pa.metrics.profit, 693);
  eq('partners gross', pa.metrics.affiliateGross, 717);
  eq('partners withholding', pa.metrics.withholding, 24);
  near('partners netRate', pa.metrics.affiliateNetRatePct, 2.901, 1e-9);
  eq('partners recommended null', pa.metrics.recommendedPrice, null);
  eq('partners breakeven null', pa.metrics.breakevenPrice, null);
  eq('partners verdict', pa.verdict.label, '제휴 수익형');
  eq('partners level', pa.verdict.level, 'info');
  ok('partners flag', pa.flags.isAffiliate === true);
  ok('partners finding 대가성', findText(pa.findings, '대가성 문구 필수') !== null);
  ok('partners finding 15만', findText(pa.findings, '15만 원') !== null);
  ok('partners finding 무자본', findText(pa.findings, '무자본') !== null);
  eq('partners comparison own', cmpOf(pa, 'partners').profit, 693);
  eq('partners comparison basic', cmpOf(pa, 'smartstore_basic').profit, 4337);
  ok('partners zeroSale', M.compute(baseInput({ channel: 'partners', salePrice: 0 })).verdict.label === '입력 대기');

  var pa2 = comp({ channel: 'partners', withholdingPct: 2.2 });
  eq('partners 2.2 profit', pa2.metrics.profit, 701); /* 23900*0.02934=701.2 → 701 */
  near('partners 2.2 rate', pa2.metrics.affiliateNetRatePct, 2.934, 1e-9);
  ok('partners 2.2 finding missing', findText(pa2.findings, '원천징수 3.3% 반영') === null);
  ok('partners 3.3 finding', findText(pa.findings, '원천징수 3.3% 반영') !== null);

  /* ── 8. 광고·CS·택배·공급가 0 ── */
  var ad = comp({ adPct: 10 });
  eq('ad cost', ad.metrics.adCost, 2390);
  eq('ad profit', ad.metrics.profit, 1947);
  ok('ad finding', findText(ad.findings, '광고비 2,390원') !== null);

  var cs5 = comp({ csLossPct: 5 });
  eq('cs5 loss', cs5.metrics.csLoss, 1195);
  eq('cs5 profit', cs5.metrics.profit, 3620);
  ok('cs5 finding warn', (findText(cs5.findings, '신선식품 CS·변질 손실률 5.0%') || {}).level === 'warn');

  var cs0 = comp({ csLossPct: 0 });
  eq('cs0 profit', cs0.metrics.profit, 4815);
  ok('cs0 finding', findText(cs0.findings, 'CS 손실률 0%') !== null);

  var ship = comp({ salePrice: 9000, supplyCost: 3200, shippingCost: 3000, csLossPct: 3 });
  ok('ship ratio finding', findText(ship.findings, '택배·보냉비 비중') !== null);
  ok('ship ratio > 15%', ship.input.shippingCost / ship.metrics.salePrice >= 0.15);

  var noSup = comp({ supplyCost: 0 });
  ok('noSup finding', findText(noSup.findings, '공급가 0원') !== null);
  ok('noSup flag hasCost false', noSup.flags.hasCost === false);

  var other = comp({ otherCost: 500 });
  eq('other profit', other.metrics.profit, 3837);
  eq('other totalCost', other.metrics.totalCost, 14000 + 3500 + 500 + 1585 + 478);

  /* ── 9. 분모 소멸·한계 ── */
  var dead = comp({ channel: 'pallang', pallangFeePct: 0, adPct: 50, csLossPct: 50, targetMarginPct: 18 });
  ok('dead recommended 0', dead.metrics.recommendedPrice === 0);
  eq('dead recommendedProfit null', dead.metrics.recommendedProfit, null);
  eq('dead breakeven null', dead.metrics.breakevenPrice, null);
  eq('dead profit', dead.metrics.profit, 23900 - 14000 - 3500 - 0 - 11950 - 11950);

  /* ── 10. 무사업자 한도 ── */
  var L0 = M.limitCalc({ orders: 0, salesYtd: 0, salesPrev: 0, salePrice: 23900 });
  eq('L0 level', L0.level, 'safe');
  eq('L0 remOrders', L0.remainingOrders, 50);
  eq('L0 remSales', L0.remainingSales, 44000000);
  eq('L0 additional', L0.additionalUnits, 50);
  eq('L0 binding', L0.binding, 'orders');
  ok('L0 message', L0.message.indexOf('안전') === 0);

  var L39 = M.limitCalc({ orders: 39, salesYtd: 0, salesPrev: 0, salePrice: 23900 });
  eq('L39 level safe', L39.level, 'safe');
  var L40 = M.limitCalc({ orders: 40, salesYtd: 0, salesPrev: 0, salePrice: 23900 });
  eq('L40 level near', L40.level, 'near');
  eq('L40 remOrders', L40.remainingOrders, 10);
  ok('L40 message', L40.message.indexOf('80% 돌파') >= 0);

  var Ls80 = M.limitCalc({ orders: 0, salesYtd: 35200000, salesPrev: 0, salePrice: 23900 });
  eq('Ls80 level near', Ls80.level, 'near');
  var Ls79 = M.limitCalc({ orders: 0, salesYtd: 35199000, salesPrev: 0, salePrice: 23900 });
  eq('Ls79 level safe', Ls79.level, 'safe');

  var Lo50 = M.limitCalc({ orders: 50, salesYtd: 0, salesPrev: 0, salePrice: 23900 });
  eq('Lo50 level over', Lo50.level, 'over');
  ok('Lo50 orderOver', Lo50.orderOver === true && Lo50.salesOver === false);
  ok('Lo50 message', Lo50.message.indexOf('통신판매업 신고번호') >= 0);
  eq('Lo50 additional 0', Lo50.additionalUnits, 0);

  var Ls44 = M.limitCalc({ orders: 3, salesYtd: 44000000, salesPrev: 0, salePrice: 23900 });
  eq('Ls44 level over', Ls44.level, 'over');
  ok('Ls44 salesOver', Ls44.salesOver === true);
  ok('Ls44 message', Ls44.message.indexOf('사업자 전환 안내') >= 0);

  var Lboth = M.limitCalc({ orders: 50, salesYtd: 44000000, salesPrev: 0, salePrice: 23900 });
  ok('Lboth both message', Lboth.message.indexOf('두 한도 모두 도달') >= 0);

  var Lprev = M.limitCalc({ orders: 0, salesYtd: 0, salesPrev: 48000000, salePrice: 23900 });
  eq('Lprev level over', Lprev.level, 'over');
  ok('Lprev prevOver', Lprev.prevOver === true);
  ok('Lprev message', Lprev.message.indexOf('직전 연도') >= 0);
  ok('Lprev finding', findText(comp({ salesPrev: 48000000 }).findings, '무사업자 한도 도달') !== null);

  var Lbind = M.limitCalc({ orders: 10, salesYtd: 30000000, salesPrev: 0, salePrice: 100000 });
  eq('Lbind byOrders', Lbind.additionalUnits, 40);
  eq('Lbind binding orders', Lbind.binding, 'orders');
  var Lbind2 = M.limitCalc({ orders: 10, salesYtd: 43500000, salesPrev: 0, salePrice: 100000 });
  eq('Lbind2 bySales', Lbind2.additionalUnits, 5);
  eq('Lbind2 binding sales', Lbind2.binding, 'sales');
  var Lprice0 = M.limitCalc({ orders: 10, salesYtd: 0, salesPrev: 0, salePrice: 0 });
  eq('Lprice0 additional', Lprice0.additionalUnits, 40);
  eq('Lprice0 binding', Lprice0.binding, 'orders');
  var Lneg = M.limitCalc({ orders: -5, salesYtd: -100, salesPrev: -1, salePrice: -3 });
  eq('Lneg orders 0', Lneg.orders, 0);
  eq('Lneg sales 0', Lneg.salesYtd, 0);
  eq('Lneg price 0', Lneg.salePrice, 0);
  var Lempty = M.limitCalc({});
  eq('Lempty level', Lempty.level, 'safe');
  eq('Lempty orders', Lempty.orders, 0);

  /* compute 안 한도 연결 */
  var cLim = comp({ orders: 55, salesYtd: 1000000 });
  eq('compute limit over', cLim.limit.level, 'over');
  ok('compute limit finding bad', (findText(cLim.findings, '무사업자 한도 도달') || {}).level === 'bad');
  eq('compute limit additional 0', cLim.limit.additionalUnits, 0);
  var cNear = comp({ orders: 42, salesYtd: 0 });
  eq('compute limit near', cNear.limit.level, 'near');
  eq('compute limit near additional', cNear.limit.additionalUnits, 8);
  ok('compute findings limit near warn', (findText(cNear.findings, '무사업자 한도 80% 돌파') || {}).level === 'warn');

  /* ── 11. compareChannels ── */
  var cc = M.compareChannels(baseInput({ channel: 'coupang_mp' }));
  eq('compare length', cc.length, 5);
  eq('compare ids', cc.map(function (c) { return c.id; }).join(','), 'smartstore_basic,smartstore_marketing,coupang_mp,pallang,partners');
  eq('compare coupang active', cc[2].isActive, true);
  eq('compare basic profit', cc[0].profit, 4337);
  eq('compare pallang profit', cc[3].profit, 5085);
  eq('compare partners profit', cc[4].profit, 693);
  near('compare basic feeRate', cc[0].feeRatePct, 6.63);
  eq('compare partners fee', cc[4].fee, 0);
  ok('compare recommended valid', cc[0].recommendedPrice === 23900 && cc[2].recommendedPrice > cc[0].recommendedPrice);
  eq('compare partner recommended null', cc[4].recommendedPrice, null);
  var ccZero = M.compareChannels(baseInput({ salePrice: 0 }));
  eq('compare zero profit', ccZero[0].profit, 0);
  eq('compare zero partner', ccZero[4].profit, 0);
  ok('compare zero recommended still', ccZero[0].recommendedPrice === 23900);

  /* ── 12. 요약·CSV ── */
  var sum = M.summaryText(g);
  ok('summary name', sum.indexOf('제주 노지온주 감귤 5kg') >= 0);
  ok('summary fee', sum.indexOf('6.63%') >= 0);
  ok('summary profit', sum.indexOf('박스당 순익 4,337원') >= 0);
  ok('summary limit', sum.indexOf('남은 50건') >= 0);
  ok('summary disclaimer', sum.indexOf('참고용 시뮬레이션') >= 0);
  var sumP = M.summaryText(pa);
  ok('summary partner', sumP.indexOf('2.901%') >= 0 && sumP.indexOf('원천징수') >= 0);
  eq('summary null', M.summaryText(null), '');

  var csv = M.csvText(g);
  ok('csv header', csv.indexOf('구분,항목,값,단위/메모') === 0);
  ok('csv has profit row', csv.indexOf('정산,박스당 순익,4337,원') >= 0);
  ok('csv has channel rows', csv.indexOf('채널비교,쿠팡 MP,3135') >= 0);
  ok('csv has limit row', csv.indexOf('한도,남은 건수,50,건') >= 0);
  ok('csv has disclaimer', csv.indexOf('참고용 시뮬레이션') >= 0);
  var csvCrlf = csv.split('\r\n').length;
  ok('csv line count > 25', csvCrlf > 25, csvCrlf);
  var csvName = M.csvText(comp({ name: '딸기, 1kg "특"' }));
  ok('csv quoting', csvName.indexOf('"딸기, 1kg ""특"""') >= 0);
  eq('csv null', M.csvText(null), '');

  /* ── 13. 진단 정렬·항목 ── */
  ok('findings has amountText', g.findings.some(function (f) { return f.amountText !== ''; }));
  ok('findings levels valid', g.findings.every(function (f) { return ['ok', 'warn', 'bad', 'info'].indexOf(f.level) >= 0; }));
  ok('loss has bad first?', loss.findings.some(function (f) { return f.level === 'bad'; }));
  eq('diagnose zero sale length', zeroSale.findings.length, 1);

  eq('channelIndex partners', M.channelIndex('partners'), 4);
  eq('channelIndex unknown', M.channelIndex('nope'), 0);
})();
