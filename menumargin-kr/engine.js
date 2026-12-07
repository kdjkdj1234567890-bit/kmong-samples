/* MenuMargin KR — 메뉴 실마진 계산 엔진
   브라우저와 Node 양쪽에서 도는 순수 로직. 서버로 나가는 값은 없음
   계산 순서: 판매가 → 부가세 제외 매출 → 중개이용료·결제수수료·배달비·할인 부담 → 수수료 부가세 → 식자재·용기비 → 순이익 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MM = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = 1;
  var VAT = 0.1;

  function n(v, d) { var x = Number(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(x) ? x : (d || 0); }
  function nonNeg(v, d) { var x = n(v, d); return x < 0 ? 0 : x; }
  function r0(v) { return Math.round(v); }
  function r1(v) { return Math.round(v * 10) / 10; }
  function clampPct(v) { var x = n(v); return Math.min(100, Math.max(-100, x)); }

  /* ── 채널 기본 요율 ─────────────────────────
     2026년 11월 각사 공지 기준(부가세 별도). 화면에서 직접 고칠 수 있게 두었고,
     실제 적용 요율은 계약·매출 구간에 따라 다르므로 정산 내역이 최종 기준 */
  var CHANNELS = [
    { id: 'hall', name: '홀 매장', kind: 'hall',
      brokerRate: 0, paymentRate: 1.5, deliveryBurden: 0, discountBurden: 0, feeVat: false,
      note: '매장에서 먹고 가는 판매 · 카드 수수료는 가맹점 등급에 따라 0.5~2%대' },
    { id: 'pickup_baemin', name: '배민 포장', kind: 'pickup',
      brokerRate: 6.8, paymentRate: 3.0, deliveryBurden: 0, discountBurden: 0, feeVat: true,
      note: '고객이 직접 픽업 · 중개이용료 6.8% + 결제 3%' },
    { id: 'pickup_coupang', name: '쿠팡이츠 포장', kind: 'pickup',
      brokerRate: 6.8, paymentRate: 3.0, deliveryBurden: 0, discountBurden: 0, feeVat: true,
      note: '포장 중개 6.8% · 매출 하위 20%·전통시장은 2027년 3월까지 면제' },
    { id: 'pickup_yogiyo', name: '요기요 포장', kind: 'pickup',
      brokerRate: 7.7, paymentRate: 3.0, deliveryBurden: 0, discountBurden: 0, feeVat: true,
      note: '요기요 라이트 포장 7.7%' },
    { id: 'baemin', name: '배민배달', kind: 'delivery',
      brokerRate: 7.8, paymentRate: 3.0, deliveryBurden: 3400, discountBurden: 0, feeVat: true,
      note: '상생요금제 기본 7.8%(매출 구간별 2.0~6.8%) · 배달비는 구간별 1,900~3,400원' },
    { id: 'coupang', name: '쿠팡이츠 배달', kind: 'delivery',
      brokerRate: 7.8, paymentRate: 3.0, deliveryBurden: 3400, discountBurden: 0, feeVat: true,
      note: '상생요금제 기본 7.8%(구간별 2.0~6.8%) · 배달비 구간별 차등' },
    { id: 'yogiyo', name: '요기배달', kind: 'delivery',
      brokerRate: 9.7, paymentRate: 3.0, deliveryBurden: 2900, discountBurden: 0, feeVat: true,
      note: '요기요 라이트 9.7% + 건당 2,900원 · 성과에 따라 4.7%까지 인하' },
    { id: 'own', name: '가게배달(직접)', kind: 'delivery',
      brokerRate: 6.8, paymentRate: 3.0, deliveryBurden: 4000, discountBurden: 0, feeVat: true,
      note: '중개 6.8% + 배달대행비 직접 지급 · 대행비는 지역·거리별 3,000~5,000원' },
    { id: 'public', name: '공공배달앱', kind: 'delivery',
      brokerRate: 2.0, paymentRate: 3.0, deliveryBurden: 2900, discountBurden: 0, feeVat: true,
      note: '땡겨요·배달특급 등 지자체 앱 · 중개 2% 안팎, 배달비는 앱마다 달라요' }
  ];

  /* ── 샘플 메뉴 ─────────────────────────────
     실제 카페·음식점에서 흔한 구성. 단가는 2026년 시세를 감각적으로 잡은 참고값 */
  var SAMPLE_MENUS = [
    { id: 'm-americano', name: '아메리카노', category: '음료', price: 4500, packaging: 0,
      monthlyQty: 900, channelId: 'hall', mode: 'items',
      items: [
        { name: '원두 18g', qty: 18, unit: 'g', unitCost: 33 },
        { name: '종이컵·리드', qty: 1, unit: '개', unitCost: 120 },
        { name: '빨대·냅킨', qty: 1, unit: '세트', unitCost: 25 },
        { name: '얼음·정수', qty: 1, unit: '잔', unitCost: 40 }
      ] },
    { id: 'm-croffle', name: '크로플', category: '디저트', price: 6500, packaging: 250,
      monthlyQty: 300, channelId: 'hall', mode: 'items',
      items: [
        { name: '크로플 생지', qty: 1, unit: '개', unitCost: 1150 },
        { name: '휘핑크림', qty: 60, unit: 'g', unitCost: 8 },
        { name: '시럽·파우더', qty: 1, unit: '회', unitCost: 220 },
        { name: '토핑 과일', qty: 1, unit: '회', unitCost: 450 }
      ] },
    { id: 'm-maratang', name: '마라탕', category: '식사', price: 12000, packaging: 800,
      monthlyQty: 420, channelId: 'baemin', mode: 'items',
      items: [
        { name: '채소·버섯', qty: 200, unit: 'g', unitCost: 9 },
        { name: '두부·어묵', qty: 100, unit: 'g', unitCost: 12 },
        { name: '고기·해물', qty: 80, unit: 'g', unitCost: 22 },
        { name: '면사리', qty: 1, unit: '개', unitCost: 450 },
        { name: '마라 소스·육수', qty: 1, unit: '인분', unitCost: 700 }
      ] },
    { id: 'm-donkatsu', name: '돈까스 세트', category: '식사', price: 15000, packaging: 900,
      monthlyQty: 380, channelId: 'baemin', mode: 'items',
      items: [
        { name: '돼지고기 160g', qty: 160, unit: 'g', unitCost: 22 },
        { name: '빵가루·튀김옷', qty: 1, unit: '회', unitCost: 350 },
        { name: '소스·드레싱', qty: 1, unit: '회', unitCost: 400 },
        { name: '밥 250g', qty: 250, unit: 'g', unitCost: 1.2 },
        { name: '샐러드·반찬', qty: 1, unit: '세트', unitCost: 700 },
        { name: '국·김치', qty: 1, unit: '세트', unitCost: 450 }
      ] }
  ];

  var DEFAULT_SHOP = {
    name: '우리 가게',
    fixedMonthly: 3800000,
    vatIncluded: true,
    avgItemsPerOrder: 1,
    targetMargin: 15
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function defaultState() {
    return {
      version: VERSION,
      shop: clone(DEFAULT_SHOP),
      channels: clone(CHANNELS),
      menus: clone(SAMPLE_MENUS)
    };
  }

  function emptyState() {
    var s = defaultState();
    s.menus = [];
    return s;
  }

  /* ── 원가 ───────────────────────────────── */
  function menuFoodCost(menu) {
    if (!menu) return 0;
    if (menu.mode === 'lump') return nonNeg(menu.lumpCost);
    return (menu.items || []).reduce(function (sum, it) {
      return sum + nonNeg(it.qty) * nonNeg(it.unitCost);
    }, 0);
  }

  function findChannel(state, id) {
    var list = (state && state.channels) || CHANNELS;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[0];
  }

  function findMenu(state, id) {
    var list = (state && state.menus) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function signalOf(profit, margin, target) {
    if (!(profit > 0)) return 'loss';
    if (margin < nonNeg(target, 15)) return 'watch';
    return 'safe';
  }
  var SIGNAL_LABEL = { loss: '적자', watch: '주의', safe: '안전' };
  var SIGNAL_DESC = {
    loss: '팔수록 손해',
    watch: '목표 마진에 못 미침',
    safe: '목표 마진 확보'
  };

  /* ── 1개 판매 기준 계산 ──────────────────── */
  function computeChannel(menu, channel, shop) {
    shop = shop || DEFAULT_SHOP;
    var price = nonNeg(menu && menu.price);
    var avg = Math.max(1, n(shop.avgItemsPerOrder, 1));
    var vatIncluded = shop.vatIncluded !== false;
    var supply = vatIncluded ? price / (1 + VAT) : price;      // 부가세 제외 실매출
    var brokerBase = supply * nonNeg(channel.brokerRate) / 100;
    var paymentBase = price * nonNeg(channel.paymentRate) / 100; // 결제수수료는 결제금액 기준
    var deliveryBase = nonNeg(channel.deliveryBurden) / avg;
    var discountBase = nonNeg(channel.discountBurden) / avg;
    var feeBase = brokerBase + paymentBase + deliveryBase + discountBase;
    var feeVat = channel.feeVat ? feeBase * VAT : 0;
    var fees = feeBase + feeVat;
    var food = menuFoodCost(menu);
    var pack = nonNeg(menu && menu.packaging);
    var deposit = price - fees;                                  // 통장에 들어오는 돈
    var profit = supply - fees - food - pack;
    var margin = supply > 0 ? (profit / supply) * 100 : 0;
    var target = nonNeg(shop.targetMargin, 15);
    return {
      channelId: channel.id,
      channelName: channel.name,
      price: r0(price),
      supply: r0(supply),
      broker: r0(brokerBase),
      payment: r0(paymentBase),
      delivery: r0(deliveryBase),
      discount: r0(discountBase),
      feeVat: r0(feeVat),
      fees: r0(fees),
      feeRate: supply > 0 ? r1((fees / supply) * 100) : 0,
      food: r0(food),
      pack: r0(pack),
      deposit: r0(deposit),
      depositRate: price > 0 ? r1((deposit / price) * 100) : 0,
      profit: r0(profit),
      margin: r1(margin),
      costRate: supply > 0 ? r1((food / supply) * 100) : 0,
      signal: signalOf(profit, margin, target)
    };
  }

  /* 목표 마진을 만족하는 최소 판매가 (100원 단위 올림) */
  function minPriceForMargin(menu, channel, state, targetPct) {
    var shop = (state && state.shop) || DEFAULT_SHOP;
    var target = nonNeg(targetPct == null ? shop.targetMargin : targetPct, 15);
    var base = nonNeg(menu && menu.price);
    var lo = 0, hi = Math.max(base * 4, 40000);
    if (computeChannel(menu, channel, shop).margin >= target) {
      // 이미 목표를 넘으면 지금 가격 아래쪽에서 다시 찾는다
      hi = base;
    } else if (marginAt(hi) < target) {
      return null;
    }
    for (var i = 0; i < 60; i++) {
      var mid = (lo + hi) / 2;
      if (marginAt(mid) >= target) hi = mid; else lo = mid;
    }
    return Math.ceil(hi / 100) * 100;

    function marginAt(p) {
      return computeChannel({ price: p, packaging: menu.packaging, mode: menu.mode, items: menu.items, lumpCost: menu.lumpCost }, channel, shop).margin;
    }
  }

  /* ── 메뉴 1개 종합 ───────────────────────── */
  function evaluateMenu(menu, state) {
    state = state || defaultState();
    var shop = state.shop || DEFAULT_SHOP;
    var main = findChannel(state, menu.channelId);
    var byChannel = (state.channels || CHANNELS).map(function (ch) {
      return computeChannel(menu, ch, shop);
    });
    var mainCalc = byChannel.filter(function (c) { return c.channelId === main.id; })[0] || byChannel[0];
    var qty = nonNeg(menu.monthlyQty);
    var fixed = nonNeg(shop.fixedMonthly);
    var bep = mainCalc.profit > 0 && fixed > 0 ? Math.ceil(fixed / mainCalc.profit) : null;
    var minPrice = minPriceForMargin(menu, main, state);
    return {
      id: menu.id,
      menu: menu,
      main: mainCalc,
      byChannel: byChannel,
      food: r0(menuFoodCost(menu)),
      qty: qty,
      monthly: {
        revenue: r0(qty * nonNeg(menu.price)),
        profit: r0(qty * mainCalc.profit),
        deposit: r0(qty * mainCalc.deposit)
      },
      bep: bep,
      minPrice: minPrice,
      priceGap: minPrice == null ? null : minPrice - r0(nonNeg(menu.price)),
      signal: mainCalc.signal
    };
  }

  function evaluateAll(state) {
    return (state.menus || []).map(function (m) { return evaluateMenu(m, state); });
  }

  /* ── 가게 전체 ───────────────────────────── */
  function totals(state) {
    var evals = evaluateAll(state);
    var t = {
      count: evals.length, revenue: 0, supply: 0, profit: 0, deposit: 0,
      food: 0, fees: 0, pack: 0, loss: 0, watch: 0, safe: 0,
      margin: 0, best: null, worst: null, fixedMonthly: nonNeg(state.shop && state.shop.fixedMonthly)
    };
    evals.forEach(function (e) {
      t.revenue += e.monthly.revenue;
      t.profit += e.monthly.profit;
      t.deposit += e.monthly.deposit;
      t.supply += e.main.supply * e.qty;
      t.food += e.food * e.qty;
      t.fees += e.main.fees * e.qty;
      t.pack += e.main.pack * e.qty;
      t[e.signal === 'loss' ? 'loss' : e.signal === 'watch' ? 'watch' : 'safe'] += 1;
      if (!t.best || e.main.margin > t.best.main.margin) t.best = e;
      if (!t.worst || e.main.margin < t.worst.main.margin) t.worst = e;
    });
    t.margin = t.supply > 0 ? r1((t.profit / t.supply) * 100) : 0;
    t.netAfterFixed = r0(t.profit - t.fixedMonthly);
    t.bepRevenue = t.profit > 0 && t.supply > 0 ? r0(t.fixedMonthly / (t.profit / t.supply)) : null;
    t.revenueGap = t.bepRevenue == null ? null : r0(t.bepRevenue - t.revenue);
    t.evals = evals;
    return t;
  }

  /* ── 가격 인상 시뮬레이션 ────────────────── */
  function priceScenario(menu, newPrice, state, qtyDeltaPct) {
    var shop = (state && state.shop) || DEFAULT_SHOP;
    var ch = findChannel(state, menu.channelId);
    var before = computeChannel(menu, ch, shop);
    var afterMenu = clone(menu);
    afterMenu.price = Math.max(0, r0(newPrice));
    var after = computeChannel(afterMenu, ch, shop);
    var qty = nonNeg(menu.monthlyQty);
    var factor = 1 + clampPct(qtyDeltaPct) / 100;
    var qtyAfter = Math.max(0, Math.round(qty * factor));
    return {
      channelName: ch.name,
      before: before,
      after: after,
      priceBefore: r0(menu.price),
      priceAfter: r0(afterMenu.price),
      deltaPrice: r0(afterMenu.price) - r0(menu.price),
      deltaProfit: after.profit - before.profit,
      deltaMargin: r1(after.margin - before.margin),
      qtyBefore: qty,
      qtyAfter: qtyAfter,
      monthlyBefore: r0(qty * before.profit),
      monthlyAfter: r0(qtyAfter * after.profit),
      monthlyDelta: r0(qtyAfter * after.profit - qty * before.profit),
      signal: after.signal
    };
  }

  /* ── 내보내기 ───────────────────────────── */
  function csvCell(v) {
    var s = v == null ? '' : String(v);
    if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function toCSV(state) {
    var evals = evaluateAll(state);
    var head = ['메뉴', '분류', '판매가', '식자재원가', '원가율(%)', '포장·용기비', '주력채널',
      '중개+결제 수수료', '실수령액', '순이익', '실마진율(%)', '판정', '목표마진 최소가',
      '월 판매량', '월 매출', '월 순이익'];
    var rows = [head.map(csvCell).join(',')];
    evals.forEach(function (e) {
      rows.push([
        e.menu.name, e.menu.category || '', e.main.price, e.food, e.main.costRate, e.main.pack,
        e.main.channelName, e.main.fees, e.main.deposit, e.main.profit, e.main.margin,
        SIGNAL_LABEL[e.signal], e.minPrice == null ? '' : e.minPrice,
        e.qty, e.monthly.revenue, e.monthly.profit
      ].map(csvCell).join(','));
    });
    var t = totals(state);
    rows.push('');
    rows.push(['합계', '', '', t.food, t.supply > 0 ? r1(t.food / t.supply * 100) : 0, t.pack, '',
      t.fees, t.deposit, t.profit, t.margin, '', '',
      '', t.revenue, t.profit].map(csvCell).join(','));
    return rows.join('\r\n');
  }

  function toJSON(state) {
    return JSON.stringify({
      app: 'MenuMargin KR',
      version: VERSION,
      savedAt: new Date().toISOString(),
      shop: state.shop,
      channels: state.channels,
      menus: state.menus
    }, null, 2);
  }

  function normalizeChannel(raw, fallback) {
    fallback = fallback || {};
    if (!raw || typeof raw !== 'object') throw new Error('채널 정보가 비어 있어요');
    return {
      id: String(raw.id || fallback.id || ('ch-' + Math.random().toString(36).slice(2, 7))),
      name: String(raw.name || fallback.name || '새 채널').slice(0, 30),
      kind: raw.kind || fallback.kind || 'delivery',
      brokerRate: nonNeg(raw.brokerRate, fallback.brokerRate),
      paymentRate: nonNeg(raw.paymentRate, fallback.paymentRate),
      deliveryBurden: nonNeg(raw.deliveryBurden, fallback.deliveryBurden),
      discountBurden: nonNeg(raw.discountBurden, fallback.discountBurden),
      feeVat: raw.feeVat == null ? !!fallback.feeVat : !!raw.feeVat,
      note: typeof raw.note === 'string' ? raw.note.slice(0, 200) : (fallback.note || '')
    };
  }

  function normalizeMenu(raw) {
    if (!raw || typeof raw !== 'object') throw new Error('메뉴 정보가 비어 있어요');
    var items = Array.isArray(raw.items) ? raw.items.map(function (it) {
      return {
        name: String((it && it.name) || '').slice(0, 40),
        qty: nonNeg(it && it.qty),
        unit: String((it && it.unit) || '').slice(0, 8),
        unitCost: nonNeg(it && it.unitCost)
      };
    }) : [];
    return {
      id: String(raw.id || ('m-' + Math.random().toString(36).slice(2, 8))),
      name: String(raw.name || '이름 없는 메뉴').slice(0, 40),
      category: String(raw.category || '기타').slice(0, 20),
      price: nonNeg(raw.price),
      packaging: nonNeg(raw.packaging),
      monthlyQty: nonNeg(raw.monthlyQty),
      channelId: String(raw.channelId || 'hall'),
      mode: raw.mode === 'lump' ? 'lump' : 'items',
      items: items,
      lumpCost: nonNeg(raw.lumpCost)
    };
  }

  function normalize(raw) {
    if (!raw || typeof raw !== 'object') throw new Error('파일 내용을 읽을 수 없어요');
    var menusRaw = raw.menus;
    if (!Array.isArray(menusRaw)) throw new Error('menus 항목이 없어요');
    var channelsRaw = Array.isArray(raw.channels) && raw.channels.length ? raw.channels : CHANNELS;
    var channels = channelsRaw.map(function (ch, i) {
      return normalizeChannel(ch, CHANNELS[i] || {});
    });
    // 기본 프리셋 채널이 빠졌으면 뒤에 붙여 준다(주력 채널이 사라지지 않게)
    CHANNELS.forEach(function (base) {
      if (!channels.some(function (c) { return c.id === base.id; })) channels.push(clone(base));
    });
    var ids = {};
    var menus = menusRaw.map(function (m) {
      var nm = normalizeMenu(m);
      if (ids[nm.id]) nm.id = nm.id + '-' + Math.random().toString(36).slice(2, 6);
      ids[nm.id] = 1;
      if (!channels.some(function (c) { return c.id === nm.channelId; })) nm.channelId = channels[0].id;
      return nm;
    });
    var shop = raw.shop || {};
    return {
      version: VERSION,
      shop: {
        name: String(shop.name || DEFAULT_SHOP.name).slice(0, 40),
        fixedMonthly: nonNeg(shop.fixedMonthly, DEFAULT_SHOP.fixedMonthly),
        vatIncluded: shop.vatIncluded !== false,
        avgItemsPerOrder: Math.max(1, n(shop.avgItemsPerOrder, 1)),
        targetMargin: nonNeg(shop.targetMargin, DEFAULT_SHOP.targetMargin)
      },
      channels: channels,
      menus: menus
    };
  }

  function fromJSON(text) {
    var raw;
    try { raw = JSON.parse(text); }
    catch (e) { throw new Error('JSON 형식이 아니에요'); }
    return normalize(raw);
  }

  return {
    VERSION: VERSION,
    CHANNELS: CHANNELS,
    SAMPLE_MENUS: SAMPLE_MENUS,
    DEFAULT_SHOP: DEFAULT_SHOP,
    SIGNAL_LABEL: SIGNAL_LABEL,
    SIGNAL_DESC: SIGNAL_DESC,
    defaultState: defaultState,
    emptyState: emptyState,
    clone: clone,
    menuFoodCost: menuFoodCost,
    findChannel: findChannel,
    findMenu: findMenu,
    computeChannel: computeChannel,
    minPriceForMargin: minPriceForMargin,
    evaluateMenu: evaluateMenu,
    evaluateAll: evaluateAll,
    totals: totals,
    priceScenario: priceScenario,
    toCSV: toCSV,
    toJSON: toJSON,
    normalize: normalize,
    normalizeMenu: normalizeMenu,
    normalizeChannel: normalizeChannel,
    fromJSON: fromJSON
  };
});
