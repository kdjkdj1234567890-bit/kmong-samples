/* MenuMargin KR — 화면 로직
   상태는 브라우저 localStorage에만 저장하고 바깥으로 보내지 않음 */
(function () {
  'use strict';

  var STORE = 'menumargin.kr.state.v1';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  function num(v, d) { var x = Number(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(x) ? x : (d || 0); }
  function fmt(v) { return Math.round(num(v)).toLocaleString('ko-KR'); }
  function won(v) { return fmt(v) + '원'; }
  function pct(v) {
    return (Math.round(num(v) * 10) / 10).toLocaleString('ko-KR', { maximumFractionDigits: 1 }) + '%';
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function signed(v) { return (v > 0 ? '+' : '') + fmt(v); }
  function sigClass(s) { return 'sig sig-' + s; }
  var SIG = MM.SIGNAL_LABEL;

  /* ── 상태 ── */
  var state = load();
  var editingId = null;

  function load() {
    try {
      var raw = localStorage.getItem(STORE);
      if (!raw) return MM.defaultState();
      return MM.fromJSON(raw);
    } catch (e) {
      return MM.defaultState();
    }
  }

  var saveTimer = null;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try {
        localStorage.setItem(STORE, MM.toJSON(state));
        var el = $('#saveState');
        if (el) {
          el.textContent = '방금 저장했어요';
          clearTimeout(save._t);
          save._t = setTimeout(function () { el.textContent = '자동 저장 켜짐'; }, 2200);
        }
      } catch (e) {
        var el2 = $('#saveState');
        if (el2) el2.textContent = '저장 공간이 부족해요';
      }
    }, 250);
  }

  var toastTimer = null;
  function toast(msg) {
    var el = $('#toast');
    el.textContent = msg;
    el.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('on'); }, 2400);
  }

  /* ── 계산 기준 ── */
  function syncBasis() {
    $('#fixedMonthly').value = fmt(state.shop.fixedMonthly);
    $('#avgItems').value = state.shop.avgItemsPerOrder;
    $('#targetMargin').value = state.shop.targetMargin;
    $('#vatIncluded').checked = state.shop.vatIncluded !== false;
  }

  function bindBasis() {
    $('#fixedMonthly').addEventListener('input', function () {
      state.shop.fixedMonthly = Math.max(0, num(this.value));
      refresh(); save();
    });
    $('#avgItems').addEventListener('input', function () {
      state.shop.avgItemsPerOrder = Math.max(1, num(this.value, 1));
      refresh(); save();
    });
    $('#targetMargin').addEventListener('input', function () {
      state.shop.targetMargin = Math.min(100, Math.max(0, num(this.value)));
      refresh(); save();
    });
    $('#vatIncluded').addEventListener('change', function () {
      state.shop.vatIncluded = this.checked;
      refresh(); save();
    });
  }

  /* ── 채널 표 ── */
  function renderChannels() {
    var body = $('#chanBody');
    body.innerHTML = state.channels.map(function (ch) {
      var kind = ch.kind === 'hall' ? '매장' : ch.kind === 'pickup' ? '포장' : '배달';
      return '<tr data-ch="' + esc(ch.id) + '">' +
        '<td><span class="chan-name">' + esc(ch.name) + '</span><span class="chan-kind">' + kind + '</span></td>' +
        '<td data-l="중개이용료"><span class="rate"><input type="number" min="0" max="100" step="0.1" inputmode="decimal" data-f="brokerRate" value="' + ch.brokerRate + '" aria-label="' + esc(ch.name) + ' 중개이용료">%</span></td>' +
        '<td data-l="결제수수료"><span class="rate"><input type="number" min="0" max="100" step="0.1" inputmode="decimal" data-f="paymentRate" value="' + ch.paymentRate + '" aria-label="' + esc(ch.name) + ' 결제수수료">%</span></td>' +
        '<td data-l="배달비 부담"><span class="rate wide"><input type="text" inputmode="numeric" data-money data-f="deliveryBurden" value="' + fmt(ch.deliveryBurden) + '" aria-label="' + esc(ch.name) + ' 배달비 부담">원</span></td>' +
        '<td data-l="할인 부담"><span class="rate wide"><input type="text" inputmode="numeric" data-money data-f="discountBurden" value="' + fmt(ch.discountBurden) + '" aria-label="' + esc(ch.name) + ' 할인 부담">원</span></td>' +
        '<td data-l="수수료 부가세"><label class="vat-toggle"><input type="checkbox" data-f="feeVat" ' + (ch.feeVat ? 'checked' : '') + '>10%</label></td>' +
        '<td class="chan-note">' + esc(ch.note || '') + '</td>' +
        '</tr>';
    }).join('');
  }

  function bindChannels() {
    var body = $('#chanBody');
    function apply(e) {
      var el = e.target;
      var f = el.getAttribute('data-f');
      if (!f) return;
      var row = el.closest('tr');
      var ch = state.channels.filter(function (c) { return c.id === row.getAttribute('data-ch'); })[0];
      if (!ch) return;
      if (f === 'feeVat') ch.feeVat = el.checked;
      else ch[f] = Math.max(0, num(el.value));
      refresh(); save();
    }
    body.addEventListener('input', apply);
    body.addEventListener('change', apply);
  }

  /* ── KPI ── */
  function renderKPIs(t) {
    $('#kpiMenus').textContent = t.count;
    $('#kpiMenusSub').textContent = t.count ? (t.best ? '가장 남는 메뉴 ' + t.best.menu.name : '') : '메뉴를 추가해 보세요';
    $('#kpiProfit').textContent = fmt(t.profit);
    $('#kpiProfitSub').textContent = '고정비 ' + won(t.fixedMonthly) + (t.profit - t.fixedMonthly < 0 ? ' · ' + won(Math.abs(t.profit - t.fixedMonthly)) + ' 모자람' : ' 빼고 남음');
    $('#kpiLoss').textContent = t.loss;
    $('#kpiLossSub').textContent = t.watch ? '주의 ' + t.watch + '개 더 있음' : '팔수록 손해인 메뉴';
    $('#kpiMargin').textContent = (Math.round(t.margin * 10) / 10).toFixed(1);
    $('#kpiMarginSub').textContent = '목표 ' + pct(state.shop.targetMargin);
    var lossKpi = $('#kpiLoss').parentNode;
    lossKpi.classList.toggle('has-loss', t.loss > 0);
  }

  /* ── 영수증 ── */
  function renderHero() {
    var ev;
    var t = MM.totals(state);
    if (t.worst) ev = t.worst;
    else {
      var base = MM.defaultState();
      ev = MM.evaluateMenu(MM.findMenu(base, 'm-maratang'), base);
    }
    var c = ev.main;
    var lines = [
      ['주문금액', won(c.price)],
      ['중개이용료 ' + pct(rateOf(c.channelId, 'brokerRate')), '-' + won(c.broker)],
      ['결제수수료 ' + pct(rateOf(c.channelId, 'paymentRate')), '-' + won(c.payment)],
      c.delivery ? ['배달비 부담', '-' + won(c.delivery)] : null,
      c.discount ? ['할인 부담', '-' + won(c.discount)] : null,
      c.feeVat ? ['수수료 부가세 10%', '-' + won(c.feeVat)] : null,
      ['식자재', '-' + won(c.food)],
      c.pack ? ['용기비', '-' + won(c.pack)] : null
    ].filter(Boolean);

    $('#heroReceipt').innerHTML =
      '<div class="rc-head"><b>' + esc(ev.menu.name) + '</b><span class="rc-badge ' + c.signal + '">' + SIG[c.signal] + '</span></div>' +
      '<div class="rc-sub">' + esc(c.channelName) + ' · 1개 판매 기준</div>' +
      '<ul class="rc-lines">' + lines.map(function (l) {
        return '<li class="minus"><span>' + l[0] + '</span><span>' + l[1] + '</span></li>';
      }).join('') + '</ul>' +
      '<div class="rc-total' + (c.profit < 0 ? ' neg' : '') + '"><span>남는 돈</span><b>' + won(c.profit) + '</b></div>' +
      '<div class="rc-foot">실마진 ' + pct(c.margin) + ' · 실수령 ' + won(c.deposit) + ' · ' + esc(c.channelName) + ' 기준</div>';
  }

  function rateOf(chId, field) {
    var ch = state.channels.filter(function (c) { return c.id === chId; })[0];
    return ch ? num(ch[field]) : 0;
  }

  /* ── 대시보드 ── */
  function sortedEvals() {
    var evals = MM.evaluateAll(state);
    var by = $('#sortBy').value;
    var cmp = {
      'margin-asc': function (a, b) { return a.main.margin - b.main.margin; },
      'margin-desc': function (a, b) { return b.main.margin - a.main.margin; },
      'profit-desc': function (a, b) { return b.main.profit - a.main.profit; },
      'profit-asc': function (a, b) { return a.main.profit - b.main.profit; },
      'monthly-desc': function (a, b) { return b.monthly.profit - a.monthly.profit; },
      'name': function (a, b) { return a.menu.name.localeCompare(b.menu.name, 'ko'); }
    }[by] || cmpDefault;
    return evals.sort(cmp);
  }
  function cmpDefault(a, b) { return a.main.margin - b.main.margin; }

  function barColor(s) { return s === 'loss' ? '#bd3f2c' : s === 'watch' ? '#d4922b' : '#1f7f56'; }

  function renderDash() {
    var evals = sortedEvals();
    var has = evals.length > 0;
    $('#dashTable').hidden = !has;
    $('#dashEmpty').hidden = has;
    $('#warnBlock').hidden = !has;
    $('#dashBody').innerHTML = evals.map(function (e) {
      var c = e.main;
      return '<tr data-menu="' + esc(e.id) + '">' +
        '<td><div class="m-name"><b>' + esc(e.menu.name) + '</b>' + (e.menu.category ? '<span class="cat">' + esc(e.menu.category) + '</span>' : '') + '</div></td>' +
        '<td class="num" data-l="판매가">' + won(c.price) + '</td>' +
        '<td class="num" data-l="식자재">' + won(c.food) + '<span class="chan-kind">' + pct(c.costRate) + '</span></td>' +
        '<td data-l="주력 채널"><span class="ch-pill">' + esc(c.channelName) + '</span></td>' +
        '<td class="num" data-l="실수령액">' + won(c.deposit) + '</td>' +
        '<td class="num" data-l="순이익">' + won(c.profit) + '</td>' +
        '<td class="num" data-l="실마진"><span class="mv' + (c.margin < 0 ? ' neg' : '') + '">' + pct(c.margin) + '</span>' +
          '<span class="mbar"><i style="width:' + Math.max(0, Math.min(100, c.margin)) + '%;background:' + barColor(c.signal) + '"></i></span></td>' +
        '<td data-l="판정"><span class="' + sigClass(c.signal) + '">' + SIG[c.signal] + '</span></td>' +
        '<td class="num" data-l="월 순익">' + won(e.monthly.profit) + '</td>' +
        '<td><button type="button" class="icon-btn" data-edit="' + esc(e.id) + '" aria-label="' + esc(e.menu.name) + ' 수정">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>' +
        '</button></td>' +
        '</tr>';
    }).join('');
    renderDashFoot(MM.totals(state));
    renderWarnings(evals);
  }

  function renderDashFoot(t) {
    var html = '<span>월 매출 <b>' + won(t.revenue) + '</b></span>' +
      '<span>월 순이익 <b>' + won(t.profit) + '</b></span>' +
      '<span>월 고정비 <b>' + won(t.fixedMonthly) + '</b></span>' +
      '<span>고정비 빼면 <b class="' + (t.netAfterFixed < 0 ? 'bad' : '') + '">' + won(t.netAfterFixed) + '</b></span>';
    if (t.bepRevenue) {
      html += '<span>손익분기 매출 <b>' + won(t.bepRevenue) + '</b>' +
        (t.revenueGap > 0 ? ' <span class="bad">(' + won(t.revenueGap) + ' 부족)</span>' : ' (넘김)') + '</span>';
    } else {
      html += '<span class="bad">지금 구성으로는 고정비를 못 건져요</span>';
    }
    $('#dashFoot').innerHTML = html;
  }

  function renderWarnings(evals) {
    var list = (evals || MM.evaluateAll(state)).filter(function (e) { return e.signal !== 'safe'; });
    list.sort(function (a, b) {
      if (a.signal !== b.signal) return a.signal === 'loss' ? -1 : 1;
      return a.main.margin - b.main.margin;
    });
    var box = $('#warnList');
    if (!list.length) {
      box.innerHTML = '<div class="warn-empty">지금 등록한 메뉴는 모두 목표 마진 ' + pct(state.shop.targetMargin) + '를 넘으니 이 상태를 유지하세요</div>';
      return;
    }
    box.innerHTML = list.map(function (e) {
      var c = e.main;
      var gap = e.minPrice ? e.minPrice - c.price : null;
      return '<div class="warn-card' + (e.signal === 'watch' ? ' watch' : '') + '">' +
        '<div class="wc-top"><b>' + esc(e.menu.name) + '</b><span class="' + sigClass(e.signal) + '">' + SIG[e.signal] + '</span></div>' +
        '<p class="wc-line">' + esc(c.channelName) + ' 1개에 <b class="' + (c.profit < 0 ? 'neg' : '') + '">' + won(c.profit) + '</b> · 실마진 <b>' + pct(c.margin) + '</b></p>' +
        '<p class="wc-line">' + (e.minPrice
          ? '목표 ' + pct(state.shop.targetMargin) + ' 맞추려면 <b>' + won(e.minPrice) + '</b> 이상' + (gap > 0 ? ' (+' + fmt(gap) + '원)' : '')
          : '이 구성으로는 어떤 가격에서도 목표 마진이 안 나오니 원가나 배달비를 먼저 손보세요') + '</p>' +
        (e.minPrice ? '<button type="button" class="btn btn-line btn-sm wc-btn" data-raise="' + esc(e.id) + '"><span>권장가로 바꾸기</span><b>' + won(e.minPrice) + '</b></button>' : '') +
        '</div>';
    }).join('');
  }

  /* ── 채널 비교 ── */
  function syncSelect(sel, items, current) {
    sel.innerHTML = items.map(function (it) {
      return '<option value="' + esc(it.id) + '">' + esc(it.name) + '</option>';
    }).join('');
    if (current && items.some(function (i) { return i.id === current; })) sel.value = current;
  }

  function cmpMenuId() {
    var v = $('#cmpMenu').value;
    if (v && MM.findMenu(state, v)) return v;
    return state.menus[0] ? state.menus[0].id : null;
  }

  function renderCmp() {
    var sel = $('#cmpMenu');
    syncSelect(sel, state.menus.map(function (m) { return { id: m.id, name: m.name }; }), sel.value);
    var id = cmpMenuId();
    var body = $('#cmpBody');
    var sum = $('#cmpSummary');
    if (!id) {
      body.innerHTML = '<tr><td colspan="7" class="warn-empty">비교할 메뉴가 없어요</td></tr>';
      sum.innerHTML = '';
      return;
    }
    var ev = MM.evaluateMenu(MM.findMenu(state, id), state);
    var rows = ev.byChannel.slice().sort(function (a, b) { return b.profit - a.profit; });
    var best = rows[0], worst = rows[rows.length - 1];
    body.innerHTML = rows.map(function (c) {
      var cls = c.channelId === best.channelId ? 'best' : c.channelId === worst.channelId ? 'worst' : '';
      if (c.channelId === ev.menu.channelId) cls += ' main-ch';
      return '<tr class="' + cls + '">' +
        '<td><span class="chan-name">' + esc(c.channelName) + '</span></td>' +
        '<td class="num" data-l="실수령액">' + won(c.deposit) + '</td>' +
        '<td class="num" data-l="수수료 합계">' + won(c.fees) + '<span class="chan-kind">' + pct(c.feeRate) + '</span></td>' +
        '<td class="num" data-l="식자재+용기">' + won(c.food + c.pack) + '</td>' +
        '<td class="num' + (c.profit < 0 ? ' neg' : '') + '" data-l="순이익">' + won(c.profit) + '</td>' +
        '<td class="num' + (c.margin < 0 ? ' neg' : '') + '" data-l="실마진">' + pct(c.margin) + '</td>' +
        '<td data-l="판정"><span class="' + sigClass(c.signal) + '">' + SIG[c.signal] + '</span></td>' +
        '</tr>';
    }).join('');
    sum.innerHTML =
      '<span class="cmp-chip">판매가<b>' + won(ev.main.price) + '</b></span>' +
      '<span class="cmp-chip">가장 남는 채널<b>' + esc(best.channelName) + ' · ' + won(best.profit) + '</b></span>' +
      '<span class="cmp-chip">가장 나쁜 채널<b>' + esc(worst.channelName) + ' · ' + won(worst.profit) + '</b></span>' +
      '<span class="cmp-chip">채널 간 차이<b>' + won(best.profit - worst.profit) + '</b></span>';
  }

  /* ── 시뮬레이터 ── */
  function simMenuId() {
    var v = $('#simMenu').value;
    if (v && MM.findMenu(state, v)) return v;
    return state.menus[0] ? state.menus[0].id : null;
  }

  function renderSim() {
    var sel = $('#simMenu');
    syncSelect(sel, state.menus.map(function (m) { return { id: m.id, name: m.name }; }), sel.value);
    var id = simMenuId();
    var out = $('#simOut');
    if (!id) {
      out.innerHTML = '<p class="warn-empty">메뉴를 먼저 등록해 주세요</p>';
      return;
    }
    var menu = MM.findMenu(state, id);
    var delta = num($('#simDelta').value);
    var qtyPct = Math.min(200, Math.max(-90, num($('#simQty').value)));
    $('#simDeltaOut').textContent = (delta > 0 ? '+' : '') + fmt(delta) + '원';
    var r = MM.priceScenario(menu, num(menu.price) + delta, state, qtyPct);
    out.innerHTML =
      '<div class="sim-card">' +
        '<span class="sim-card-l">지금</span>' +
        '<div class="price">' + won(r.priceBefore) + '</div>' +
        '<div class="sim-rows">' +
          '<div><span>실수령액</span><b>' + won(r.before.deposit) + '</b></div>' +
          '<div><span>순이익</span><b class="' + (r.before.profit < 0 ? 'neg' : '') + '">' + won(r.before.profit) + '</b></div>' +
          '<div><span>실마진</span><b>' + pct(r.before.margin) + '</b></div>' +
          '<div><span>월 순익</span><b>' + won(r.monthlyBefore) + '</b></div>' +
        '</div>' +
      '</div>' +
      '<div class="sim-arrow" aria-hidden="true">→</div>' +
      '<div class="sim-card after">' +
        '<span class="sim-card-l">바꾸면 · ' + esc(r.channelName) + '</span>' +
        '<div class="price">' + won(r.priceAfter) + '</div>' +
        '<div class="sim-rows">' +
          '<div><span>실수령액</span><b>' + won(r.after.deposit) + '</b></div>' +
          '<div><span>순이익</span><b class="' + (r.after.profit < 0 ? 'neg' : '') + '">' + won(r.after.profit) + '</b></div>' +
          '<div><span>실마진</span><b>' + pct(r.after.margin) + ' (' + (r.deltaMargin > 0 ? '+' : '') + (Math.round(r.deltaMargin * 10) / 10) + 'p)</b></div>' +
          '<div><span>월 순익</span><b>' + won(r.monthlyAfter) + '</b></div>' +
        '</div>' +
      '</div>' +
      '<div class="sim-delta">' +
        '<span>1개당 <b class="' + (r.deltaProfit < 0 ? 'neg' : '') + '">' + signed(r.deltaProfit) + '원</b></span>' +
        '<span>월 <b class="' + (r.monthlyDelta < 0 ? 'neg' : '') + '">' + signed(r.monthlyDelta) + '원</b></span>' +
        '<span>판매량 ' + fmt(r.qtyBefore) + ' → <b>' + fmt(r.qtyAfter) + '개</b></span>' +
        '<span>판정 <b>' + SIG[r.signal] + '</b></span>' +
      '</div>';
  }

  /* ── 전체 새로고침 ── */
  function refresh() {
    var t = MM.totals(state);
    renderKPIs(t);
    renderHero();
    renderDash();
    renderCmp();
    renderSim();
  }

  /* ── 메뉴 편집 ── */
  var dlg;
  function openMenu(id) {
    editingId = id || null;
    var menu = id ? MM.findMenu(state, id) : null;
    $('#dlgTitle').textContent = menu ? '메뉴 수정' : '메뉴 추가';
    $('#dlgDelete').hidden = !menu;
    var chSel = $('#fChannel');
    syncSelect(chSel, state.channels.map(function (c) { return { id: c.id, name: c.name }; }), menu ? menu.channelId : (state.channels[0] || {}).id);
    $('#fName').value = menu ? menu.name : '';
    $('#fCategory').value = menu ? (menu.category || '') : '';
    $('#fPrice').value = menu ? fmt(menu.price) : '';
    $('#fPack').value = fmt(menu ? menu.packaging : 0);
    $('#fQty').value = fmt(menu ? menu.monthlyQty : 100);
    $('#fLump').value = menu && menu.lumpCost ? fmt(menu.lumpCost) : '';
    setMode(menu && menu.mode === 'lump' ? 'lump' : 'items');
    renderRecipe(menu ? menu.items : [{ name: '', qty: 1, unit: '개', unitCost: '' }]);
    updatePreview();
    dlg.showModal();
    setTimeout(function () { $('#fName').focus(); }, 30);
  }

  function setMode(mode) {
    $$('.seg-b').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-mode') === mode); });
    $('#recipeBox').hidden = mode === 'lump';
    $('#lumpBox').hidden = mode !== 'lump';
  }

  function currentMode() {
    var on = $('.seg-b.on');
    return on ? on.getAttribute('data-mode') : 'items';
  }

  function renderRecipe(items) {
    var rows = (items && items.length ? items : [{ name: '', qty: 1, unit: '개', unitCost: '' }]);
    $('#recipeRows').innerHTML = rows.map(function (it, i) {
      return '<div class="recipe-row" data-i="' + i + '">' +
        '<label class="rf rf-name"><span>재료</span><input type="text" data-f="name" value="' + esc(it.name || '') + '" placeholder="재료 이름" aria-label="재료 이름"></label>' +
        '<label class="rf"><span>사용량</span><input type="number" data-f="qty" min="0" step="0.1" value="' + (it.qty === '' ? '' : it.qty) + '" aria-label="사용량"></label>' +
        '<label class="rf"><span>단위</span><input type="text" data-f="unit" value="' + esc(it.unit || '') + '" placeholder="g" aria-label="단위"></label>' +
        '<label class="rf"><span>단가(원)</span><input type="number" data-f="unitCost" min="0" step="1" value="' + (it.unitCost === '' ? '' : it.unitCost) + '" aria-label="단가"></label>' +
        '<span class="amt">0원</span>' +
        '<button type="button" class="icon-btn" data-del="' + i + '" aria-label="재료 삭제">✕</button>' +
        '</div>';
    }).join('');
    updateRecipeAmounts();
  }

  function readRecipe() {
    return $$('.recipe-row').map(function (row) {
      return {
        name: $('[data-f="name"]', row).value.trim(),
        qty: num($('[data-f="qty"]', row).value),
        unit: $('[data-f="unit"]', row).value.trim(),
        unitCost: num($('[data-f="unitCost"]', row).value)
      };
    }).filter(function (it) { return it.name || it.unitCost; });
  }

  function updateRecipeAmounts() {
    var total = 0;
    $$('.recipe-row').forEach(function (row) {
      var q = num($('[data-f="qty"]', row).value);
      var c = num($('[data-f="unitCost"]', row).value);
      var amt = q * c;
      total += amt;
      $('.amt', row).textContent = won(amt);
    });
    $('#recipeSum').textContent = won(total);
    updatePreview(total);
  }

  function formMenu(totalOverride) {
    var mode = currentMode();
    var items = readRecipe();
    return {
      id: editingId || ('m-' + Date.now().toString(36)),
      name: $('#fName').value.trim() || '이름 없는 메뉴',
      category: $('#fCategory').value.trim() || '기타',
      price: num($('#fPrice').value),
      packaging: num($('#fPack').value),
      monthlyQty: num($('#fQty').value),
      channelId: $('#fChannel').value,
      mode: mode,
      items: items,
      lumpCost: num($('#fLump').value)
    };
  }

  function updatePreview(recipeTotal) {
    var m = formMenu();
    var food = m.mode === 'lump' ? m.lumpCost : (recipeTotal == null ? MM.menuFoodCost(m) : recipeTotal);
    var ch = MM.findChannel(state, m.channelId);
    if (!ch) return;
    var c = MM.computeChannel(Object.assign({}, m), ch, state.shop);
    var box = $('#dlgPreview');
    box.innerHTML =
      '<span>식자재 <b>' + won(food) + '</b></span>' +
      '<span>' + esc(ch.name) + ' 1개 순이익 <b class="' + (c.profit < 0 ? 'neg' : '') + '">' + won(c.profit) + '</b></span>' +
      '<span>실마진 <b>' + pct(c.margin) + '</b></span>' +
      '<span class="' + sigClass(c.signal) + '">' + SIG[c.signal] + '</span>';
  }

  function saveMenu(e) {
    if (e) e.preventDefault();
    var m = formMenu();
    if (!$('#fName').value.trim()) { toast('메뉴 이름을 넣어 주세요'); $('#fName').focus(); return; }
    if (!(num($('#fPrice').value) > 0)) { toast('판매가를 넣어 주세요'); $('#fPrice').focus(); return; }
    if (editingId) {
      var idx = state.menus.findIndex(function (x) { return x.id === editingId; });
      if (idx >= 0) state.menus[idx] = m;
      toast('메뉴를 고쳤어요');
    } else {
      state.menus.push(m);
      toast('메뉴를 추가했어요');
    }
    dlg.close();
    refresh(); save();
  }

  function deleteMenu() {
    if (!editingId) return;
    var menu = MM.findMenu(state, editingId);
    if (!menu) return;
    if (!window.confirm('"' + menu.name + '" 메뉴를 지울까요? 되돌릴 수 없어요')) return;
    state.menus = state.menus.filter(function (m) { return m.id !== editingId; });
    dlg.close();
    refresh(); save();
    toast('메뉴를 지웠어요');
  }

  /* ── 저장·내보내기 ── */
  function download(name, text, mime) {
    var blob = new Blob([text], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  function stamp() {
    var d = new Date();
    return d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
  }

  function exportJSON() {
    download('menumargin-' + stamp() + '.json', MM.toJSON(state), 'application/json');
    toast('JSON 파일로 내려받았어요');
  }
  function exportCSV() {
    download('menumargin-' + stamp() + '.csv', '\ufeff' + MM.toCSV(state), 'text/csv;charset=utf-8');
    toast('CSV 파일로 내려받았어요');
  }

  function importJSON(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var next = MM.fromJSON(String(reader.result));
        state = next;
        syncBasis();
        renderChannels();
        refresh();
        save();
        toast('불러왔어요 · 메뉴 ' + state.menus.length + '개');
      } catch (err) {
        toast('불러오기 실패 · ' + err.message);
      }
    };
    reader.onerror = function () { toast('파일을 읽지 못했어요'); };
    reader.readAsText(file, 'utf-8');
  }

  function replaceAll(next, msg) {
    state = next;
    syncBasis();
    renderChannels();
    refresh();
    save();
    toast(msg);
  }

  /* ── 이벤트 ── */
  function bind() {
    bindBasis();
    bindChannels();

    $('#sortBy').addEventListener('change', renderDash);

    $('#dashBody').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-edit]');
      if (btn) openMenu(btn.getAttribute('data-edit'));
    });

    $('#warnList').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-raise]');
      if (!btn) return;
      var menu = MM.findMenu(state, btn.getAttribute('data-raise'));
      if (!menu) return;
      var ev = MM.evaluateMenu(menu, state);
      if (!ev.minPrice) return;
      menu.price = ev.minPrice;
      refresh(); save();
      toast(menu.name + ' ' + won(ev.minPrice) + '으로 바꿨어요');
    });

    $('#addMenu').addEventListener('click', function () { openMenu(null); });
    $('#emptySample').addEventListener('click', function () { replaceAll(MM.defaultState(), '샘플 4개를 불러왔어요'); });
    $('#loadSamples').addEventListener('click', function () {
      if (!window.confirm('지금 메뉴를 샘플 4개로 바꿀까요? 저장해 두지 않은 값은 사라져요')) return;
      replaceAll(MM.defaultState(), '샘플 4개로 되돌렸어요');
    });
    $('#clearAll').addEventListener('click', function () {
      if (!window.confirm('메뉴를 모두 비울까요? 채널 요금과 계산 기준은 남습니다')) return;
      replaceAll(MM.emptyState(), '메뉴를 모두 비웠어요');
    });

    $('#goDash').addEventListener('click', scrollDash);
    $('#heroSample').addEventListener('click', function () {
      if (!state.menus.length) replaceAll(MM.defaultState(), '샘플 4개를 불러왔어요');
      scrollDash();
    });

    $('#exportJson').addEventListener('click', exportJSON);
    $('#exportCsv').addEventListener('click', exportCSV);
    $('#importFile').addEventListener('change', function () {
      var f = this.files && this.files[0];
      if (f) importJSON(f);
      this.value = '';
    });

    dlg = $('#menuDialog');
    $('#dlgClose').addEventListener('click', function () { dlg.close(); });
    $('#dlgCancel').addEventListener('click', function () { dlg.close(); });
    $('#dlgDelete').addEventListener('click', deleteMenu);
    $('#menuForm').addEventListener('submit', saveMenu);
    $('#addItem').addEventListener('click', function () {
      var items = readRecipe();
      items.push({ name: '', qty: 1, unit: '개', unitCost: '' });
      renderRecipe(items);
      var rows = $$('.recipe-row');
      var last = rows[rows.length - 1];
      if (last) $('[data-f="name"]', last).focus();
    });
    $('#recipeRows').addEventListener('input', updateRecipeAmounts);
    $('#recipeRows').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-del]');
      if (!btn) return;
      var items = readRecipe();
      items.splice(num(btn.getAttribute('data-del')), 1);
      renderRecipe(items);
    });
    $$('.seg-b').forEach(function (b) {
      b.addEventListener('click', function () {
        setMode(b.getAttribute('data-mode'));
        updatePreview();
      });
    });
    ['#fPrice', '#fPack', '#fQty', '#fLump', '#fChannel', '#fName'].forEach(function (sel) {
      $(sel).addEventListener('input', function () { if (sel !== '#fName') updatePreview(); });
      $(sel).addEventListener('change', function () { updatePreview(); });
    });

    $('#cmpMenu').addEventListener('change', renderCmp);
    $('#simMenu').addEventListener('change', renderSim);
    $('#simDelta').addEventListener('input', renderSim);
    $('#simQty').addEventListener('input', renderSim);
    $('#simChips').addEventListener('click', function (e) {
      var b = e.target.closest('[data-d]');
      if (!b) return;
      $('#simDelta').value = b.getAttribute('data-d');
      renderSim();
    });
    $('#simApply').addEventListener('click', function () {
      var id = simMenuId();
      if (!id) return;
      var menu = MM.findMenu(state, id);
      var next = num(menu.price) + num($('#simDelta').value);
      if (next <= 0) { toast('0원보다 커야 해요'); return; }
      menu.price = Math.round(next);
      refresh(); save();
      toast(menu.name + ' ' + won(menu.price) + '으로 바꿨어요');
    });
    $('#simApplyMin').addEventListener('click', function () {
      var id = simMenuId();
      if (!id) return;
      var menu = MM.findMenu(state, id);
      var ch = MM.findChannel(state, menu.channelId);
      var p = MM.minPriceForMargin(menu, ch, state);
      if (!p) { toast('이 구성으로는 목표 마진이 안 나와요'); return; }
      menu.price = p;
      refresh(); save();
      toast(menu.name + ' ' + won(p) + '으로 맞췄어요');
    });

    document.addEventListener('focusout', function (e) {
      var el = e.target;
      if (el && el.hasAttribute && el.hasAttribute('data-money') && el.value !== '') el.value = fmt(num(el.value));
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && dlg && dlg.open) dlg.close();
    });
  }

  function scrollDash() {
    var el = $('#dashboard');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ── 시작 ── */
  syncBasis();
  renderChannels();
  bind();
  refresh();
})();
