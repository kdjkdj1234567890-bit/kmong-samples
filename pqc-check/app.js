/* TLS PQC 진단 — 진단 로직 + 렌더링
 *
 * 데이터 출처
 *  1) 같은 오리진에 /api/check 가 있으면 그것을 먼저 쓴다(자체 호스팅).
 *  2) 없으면 공개 TLS 스캐너 api.ssltest.com 의 /v1/check 를 쓴다(무키·CORS 허용).
 * 판정은 어느 쪽이든 이 파일이 인증서 체인을 직접 읽어 계산한다.
 */
(function () {
  'use strict';

  var DEADLINE = Date.UTC(2027, 2, 15); // 2027-03-15
  var PUBLIC_SCANNER = 'https://api.ssltest.com/v1/check?host=';
  var SELF_SCANNER = 'api/check?host=';

  var $ = function (id) { return document.getElementById(id); };
  var el = {
    form: $('scan-form'), host: $('host'), btn: $('scan-btn'),
    idle: $('idle'), loading: $('loading'), error: $('error'), result: $('result'),
    loadHost: $('load-host'), loadMsg: $('load-msg'), loadStep: $('load-step'), loadList: $('load-list'),
    errTitle: $('err-title'), errBody: $('err-body'),
    verdict: $('verdict'), vMain: $('v-main'), vSub: $('v-sub'), vTarget: $('v-target'), vMeta: $('v-meta'),
    kpis: $('kpis'), chainBody: $('chain-body'), chainNote: $('chain-note'), actions: $('actions'),
    scanTime: $('scan-time'), dday: $('dday'), clock: $('clock')
  };

  /* ---------- helpers ---------- */
  function daysUntil(ts) { return Math.ceil((ts - Date.now()) / 86400000); }
  function dd(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return '—';
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function normalizeHost(v) {
    var s = String(v || '').trim().toLowerCase();
    s = s.replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/\s+/g, '');
    return s;
  }

  /* ---------- ssltest.com 응답 → 공통 리포트 ---------- */
  function keyOf(c) {
    var pk = c.public_key || {};
    var alg = pk.algorithm || '';
    var curve = pk.curve || null;
    var bits = pk.size || null;
    var isEc = /ecPublicKey/i.test(alg);
    var p256 = isEc && (curve === 'prime256v1' || curve === 'secp256r1' ||
      (!curve && bits === 256));
    var label;
    if (isEc) {
      label = 'ECDSA ' + (curve === 'secp384r1' ? 'P-384' : curve === 'prime256v1' || curve === 'secp256r1' ? 'P-256' : curve === 'secp521r1' ? 'P-521' : (bits ? bits + 'bit' : 'EC'));
    } else if (/rsa/i.test(alg)) {
      label = 'RSA ' + (bits || '?');
    } else {
      label = (alg || '알 수 없음') + (bits ? ' ' + bits : '');
    }
    return { label: label, p256: p256, bits: bits, curve: curve };
  }
  function cnOf(n) {
    if (!n) return '—';
    return n.common_name || n.organization || '—';
  }
  function fromSsltest(raw) {
    var pr = raw.primary_result || {};
    var certs = pr.certificates || [];
    var conn = pr.connection || {};
    var chain = certs.map(function (c, i) {
      var k = keyOf(c);
      return {
        index: i,
        role: i === 0 ? 'leaf' : 'ca',
        subject: cnOf(c.subject),
        issuer: cnOf(c.issuer),
        key: k,
        notAfter: c.not_after,
        daysLeft: c.not_after ? daysUntil(new Date(c.not_after).getTime()) : null,
        sig: c.signature_algorithm || null,
        isCa: i > 0
      };
    });
    return {
      host: raw.host, port: raw.port || 443,
      ip: raw.primary_ip || null,
      scannedAt: raw.scanned_at ? new Date(raw.scanned_at * 1000).toISOString() : new Date().toISOString(),
      chain: chain,
      tls: {
        protocol: conn.protocol || null,
        cipher: conn.cipher || null,
        group: conn.key_exchange_group || null,
        pqc: (typeof conn.post_quantum === 'boolean')
          ? conn.post_quantum
          : (conn.key_exchange_group ? /MLKEM/i.test(conn.key_exchange_group) : null)
      },
      engine: 'ssltest.com'
    };
  }
  /* 자체 API(/api/check) 응답도 같은 모양으로 정규화 */
  function fromSelf(raw) {
    var chain = (raw.chain || []).map(function (c, i) {
      var k = c.key || {};
      return {
        index: i, role: i === 0 ? 'leaf' : 'ca',
        subject: (c.subject && (c.subject.cn || c.subject.text)) || '—',
        issuer: (c.issuer && (c.issuer.cn || c.issuer.text)) || '—',
        key: { label: k.label || '?', p256: !!k.p256, bits: k.bits, curve: k.curve },
        notAfter: c.not_after, daysLeft: c.days_left,
        sig: c.signature_algorithm || null, isCa: i > 0
      };
    });
    return {
      host: raw.target, port: raw.port || 443, ip: (raw.ip || []).join(', ') || null,
      scannedAt: raw.checked_at || new Date().toISOString(), chain: chain,
      tls: {
        protocol: raw.tls && raw.tls.tls13 ? 'TLSv1.3' : null,
        cipher: (raw.tls && raw.tls.cipher) || null,
        group: (raw.tls && raw.tls.negotiated_group) || null,
        pqc: (raw.tls && typeof raw.tls.hybrid_mlkem === 'boolean') ? raw.tls.hybrid_mlkem : null
      },
      engine: raw.scanner || 'check_pqc'
    };
  }

  /* ---------- 판정 ---------- */
  function judge(r) {
    var leaf = r.chain[0] || null;
    var cas = r.chain.slice(1).filter(function (c) { return c.isCa; });
    var p256cas = cas.filter(function (c) { return c.key.p256; });
    var status, title, sub;
    if (!r.chain.length) {
      status = 'unk'; title = '판정 보류'; sub = '인증서를 읽지 못했습니다.';
    } else if (!cas.length) {
      status = 'unk'; title = '판정 보류';
      sub = '서버가 중간 CA 인증서를 보내지 않아 체인 상위 키를 읽을 수 없습니다. 공개 스캐너가 체인을 못 만든 경우이며, CLI로 확인하면 정확합니다.';
    } else if (p256cas.length) {
      status = 'bad'; title = '2027-03-15 크롬 차단 대상';
      sub = '체인 상위 인증서 ' + p256cas.map(function (c) { return c.subject; }).join(', ') +
        ' 가 ECDSA P-256 키입니다. 2027년 3월 15일부터 크롬이 이 체인을 신뢰하지 않고 전체 화면 경고를 띄웁니다. 발급 CA에서 P-384 또는 RSA 체인으로 재발급을 받아야 합니다.';
    } else {
      status = 'ok'; title = '차단 대상 아님';
      sub = '체인 상위 CA 키는 모두 P-256이 아닙니다(' + cas.map(function (c) { return c.key.label; }).join(' / ') +
        '). 리프 키가 P-256이면 차단 사유는 아니지만 크롬 권고에 따라 교체 대상입니다.';
    }
    return {
      status: status, title: title, sub: sub, leaf: leaf, cas: cas, p256cas: p256cas
    };
  }

  /* ---------- 렌더 ---------- */
  function render(r) {
    var v = judge(r);
    var cls = v.status === 'bad' ? 'bad' : v.status === 'ok' ? 'ok' : 'unk';
    el.verdict.className = 'verdict ' + cls;
    el.vMain.textContent = v.title;
    el.vSub.textContent = v.sub;
    el.vTarget.textContent = r.host + (r.port && r.port !== 443 ? ':' + r.port : '');
    el.vMeta.textContent = new Date(r.scannedAt).toLocaleString('ko-KR', { hour12: false }) +
      (r.ip ? ' · ' + r.ip : '');

    /* KPI */
    var leaf = v.leaf;
    var kpi = [];
    kpi.push({
      k: '체인 내 P-256 CA', v: v.p256cas.length ? '있음' : (v.cas.length ? '없음' : '확인 불가'),
      n: v.p256cas.length ? v.p256cas.map(function (c) { return c.subject; }).join(', ') + ' · 차단 사유'
        : (v.cas.length ? '차단 사유 아님' : '중간 CA 미수신'),
      cls: v.p256cas.length ? 'v-bad' : (v.cas.length ? 'v-ok' : 'v-warn')
    });
    kpi.push({
      k: '리프(서버) 키', v: leaf ? leaf.key.label : '—',
      n: leaf && leaf.key.p256 ? '크롬 권고: P-256 밖으로' : '권고 충족',
      cls: leaf && leaf.key.p256 ? 'v-warn' : 'v-ok', mono: true
    });
    var pqc = r.tls.pqc;
    kpi.push({
      k: '하이브리드 ML-KEM',
      v: pqc === true ? '협상됨' : pqc === false ? '미협상' : '확인 불가',
      n: pqc === null
        ? '스캐너가 그룹을 판정하지 못함 · 차단 사유 아님'
        : (r.tls.group ? r.tls.group + (r.tls.cipher ? ' · ' + r.tls.cipher : '') : '권고 사항 · 차단 사유 아님'),
      cls: pqc === true ? 'v-ok' : pqc === false ? 'v-warn' : '', mono: true
    });
    kpi.push({
      k: '리프 만료', v: leaf && leaf.daysLeft != null ? 'D-' + leaf.daysLeft : '—',
      n: leaf && leaf.notAfter ? dd(leaf.notAfter) + ' 까지' : '',
      cls: leaf && leaf.daysLeft != null && leaf.daysLeft < 30 ? 'v-warn' : ''
    });
    el.kpis.innerHTML = kpi.filter(function (x) { return x && x.k; }).map(function (x) {
      return '<div class="kpi ' + (x.cls || '') + '"><div class="kpi-k">' + esc(x.k) + '</div>' +
        '<div class="kpi-v' + (x.mono ? ' mono' : '') + '">' + esc(x.v) + '</div>' +
        '<div class="kpi-n">' + esc(x.n) + '</div></div>';
    }).join('');

    /* chain table */
    el.chainBody.innerHTML = r.chain.map(function (c) {
      var zn = c.daysLeft != null && c.daysLeft < 30 ? 'exp-warn' : 'exp-ok';
      return '<tr>' +
        '<td class="c-idx mono dim">' + c.index + '</td>' +
        '<td><span class="subj">' + esc(c.subject) +
        '<span class="role ' + (c.role === 'leaf' ? 'leaf' : '') + '">' + (c.role === 'leaf' ? '리프' : 'CA') + '</span></span></td>' +
        '<td class="iss">' + esc(c.issuer) + '</td>' +
        '<td class="mono key">' + esc(c.key.label) + '</td>' +
        '<td class="' + zn + ' mono hide-s">' + dd(c.notAfter) + '<span class="dim"> · ' + (c.daysLeft != null ? c.daysLeft + '일' : '') + '</span></td>' +
        '<td class="c-flag">' + (c.key.p256 ? '<span class="tag yes">P-256</span>' : '<span class="tag no">—</span>') + '</td>' +
        '</tr>';
    }).join('') || '<tr><td colspan="6" class="dim">체인 정보 없음</td></tr>';
    el.chainNote.textContent = r.chain.length + '개 인증서 · 서버 응답 순서';

    /* actions */
    var acts = [];
    if (v.p256cas.length) {
      acts.push({ p: 'p0', mark: '01', t: 'CA 체인 교체', w: '발급 CA에 P-384 ECDSA 또는 RSA(3072비트 이상) 체인으로 재발급 요청. 같은 도메인이라도 발급사·프로파일에 따라 체인이 달라집니다.' });
    } else if (v.cas.length) {
      acts.push({ p: 'p2', mark: '✓', t: 'CA 체인 유지', w: '현재 체인(' + v.cas.map(function (c) { return c.key.label; }).join(', ') + ')은 2027-03-15 이후에도 신뢰됩니다. 다만 발급사가 만료 전 교체할 때 체인이 바뀔 수 있으니 재발급 후 재진단하세요.', done: true });
    }
    if (leaf && leaf.key.p256) {
      acts.push({ p: 'p1', mark: '02', t: '서버 키를 P-384 또는 RSA 3072+ 로', w: '크롬은 리프 키도 P-256 밖으로 옮기라고 권고합니다. ACME 클라이언트라면 키 타입/곡선 설정만 바꾸면 됩니다.' });
    }
    if (r.tls.pqc === null) {
      acts.push({ p: 'p1', mark: '03', t: '하이브리드 ML-KEM 직접 확인', w: '스캐너가 키 교환 그룹을 돌려주지 않았습니다. check_pqc.py(OpenSSL 3.5+)나 서버에서 openssl s_client -groups X25519MLKEM768 로 확인하세요.' });
    } else if (r.tls.pqc === false) {
      acts.push({ p: 'p1', mark: '03', t: '하이브리드 ML-KEM 활성화', w: 'TLS 1.3 그룹에 X25519MLKEM768 추가(OpenSSL 3.5+ 서버). 차단 사유는 아니지만 지금 트래픽을 양자 공격에서 지키는 유일한 조치입니다.' });
    } else {
      acts.push({ p: 'p2', mark: '✓', t: '하이브리드 ML-KEM 적용됨', w: 'X25519MLKEM768 협상 확인. TLS 1.2 구간은 별도로 X25519를 계속 쓰게 되니 프로토콜 최소 버전을 확인하세요.', done: true });
    }
    if (leaf && leaf.daysLeft != null && leaf.daysLeft < 45) {
      acts.push({ p: 'p1', mark: '!', t: '만료 ' + leaf.daysLeft + '일 전', w: '재발급 시점에 체인을 함께 바꾸는 게 가장 싸게 끝나는 방법입니다.' });
    }
    el.actions.innerHTML = acts.map(function (a) {
      return '<li class="' + a.p + (a.done ? ' done' : '') + '"><span class="mark">' + a.mark + '</span>' +
        '<span><b>' + esc(a.t) + '</b><span class="why">' + esc(a.w) + '</span></span></li>';
    }).join('');

    el.scanTime.textContent = new Date(r.scannedAt).toLocaleString('ko-KR', { hour12: false });
    show('result');
  }

  /* ---------- 상태 ---------- */
  function show(which) {
    ['idle', 'loading', 'error', 'result'].forEach(function (k) {
      if (el[k]) el[k].hidden = k !== which;
    });
  }
  function step(i) {
    el.loadStep.textContent = '0' + Math.min(i + 1, 3) + ' / 03';
    Array.prototype.forEach.call(el.loadList.children, function (li) {
      var s = Number(li.getAttribute('data-step'));
      li.className = s < i ? 'done' : s === i ? 'on' : '';
    });
  }
  function setMsg(m) { el.loadMsg.textContent = m; }

  function fail(title, body) {
    el.errTitle.textContent = title || '진단 실패';
    el.errBody.textContent = body;
    show('error');
    el.btn.disabled = false;
  }

  /* ---------- 스캔 ---------- */
  var inflight = 0;

  function fetchJson(url, timeoutMs) {
    var ctl = new AbortController();
    var t = setTimeout(function () { ctl.abort(); }, timeoutMs || 30000);
    return fetch(url, { signal: ctl.signal, headers: { 'Accept': 'application/json' } })
      .then(function (r) {
        if (!r.ok && r.status !== 202) throw new Error('HTTP ' + r.status);
        return r.json().then(function (j) { return { status: r.status, body: j }; });
      })
      .finally(function () { clearTimeout(t); });
  }

  function wait(n) { return new Promise(function (res) { setTimeout(res, n); }); }

  function poll(url, started) {
    return fetchJson(url, 30000).then(function (res) {
      if (res.status === 200 && res.body && (res.body.primary_result || res.body.chain)) return res.body;
      if (res.status === 202 || (res.body && res.body.status === 'processing')) {
        if (Date.now() - started > 100000) throw new Error('스캔 대기 시간 초과');
        var q = res.body && typeof res.body.queue_position === 'number' ? ' (대기열 ' + res.body.queue_position + ')' : '';
        setMsg('스캔 진행 중' + q + '…');
        step(2);
        return wait(2800).then(function () { return poll(url, started); });
      }
      throw new Error('예상하지 못한 응답');
    });
  }

  function scanPublic(host) {
    var started = Date.now();
    return fetchJson(PUBLIC_SCANNER + encodeURIComponent(host), 30000).then(function (res) {
      if (res.status === 200 && res.body && res.body.primary_result) return fromSsltest(res.body);
      if (res.status === 202) {
        step(2); setMsg('스캔 대기 중…');
        return poll(PUBLIC_SCANNER + encodeURIComponent(host), started).then(fromSsltest);
      }
      if (res.body && res.body.error) throw new Error(res.body.error);
      throw new Error('스캐너 응답을 해석하지 못했습니다');
    });
  }

  function scan(host) {
    if (!host) return;
    var my = ++inflight;
    el.btn.disabled = true;
    show('loading');
    el.loadHost.textContent = host;
    setMsg('TLS 핸드셰이크 중…');
    step(0);

    var t1 = setTimeout(function () { if (my === inflight) { step(1); setMsg('공개키 알고리즘 판독 중…'); } }, 1200);

    // 1) 자체 API가 있으면 우선 사용, 실패하면 공개 스캐너로 폴백
    var selfTry = fetchJson(SELF_SCANNER + encodeURIComponent(host), 25000)
      .then(function (res) {
        if (res.status === 200 && res.body && res.body.chain && res.body.chain.length) return fromSelf(res.body);
        throw new Error('self-unavailable');
      });

    selfTry.catch(function () { return scanPublic(host); })
      .then(function (report) {
        if (my !== inflight) return;
        clearTimeout(t1);
        step(3);
        render(report);
        try {
          var u = new URL(location.href);
          u.searchParams.set('d', host);
          history.replaceState(null, '', u.toString());
        } catch (e) { /* file:// 등 */ }
      })
      .catch(function (err) {
        if (my !== inflight) return;
        clearTimeout(t1);
        var msg = String(err && err.message || err);
        if (/abort/i.test(msg)) msg = '스캐너 응답 시간 초과';
        fail('진단 실패', '스캔을 마치지 못했습니다: ' + msg +
          '. 스캐너가 잠시 응답하지 않거나, 대상 서버가 해외 스캐너의 접속을 막고 있을 수 있습니다. CLI로 직접 확인하면 같은 판정을 얻습니다.');
      })
      .finally(function () {
        if (my === inflight) el.btn.disabled = false;
      });
  }

  /* ---------- events ---------- */
  el.form.addEventListener('submit', function (e) {
    e.preventDefault();
    var h = normalizeHost(el.host.value);
    if (!h) { el.host.focus(); return; }
    el.host.value = h;
    scan(h);
  });
  Array.prototype.forEach.call(document.querySelectorAll('.chip'), function (b) {
    b.addEventListener('click', function () {
      el.host.value = b.getAttribute('data-host');
      scan(b.getAttribute('data-host'));
    });
  });
  $('retry-btn').addEventListener('click', function () { scan(el.host.value); });
  $('cli-link').addEventListener('click', function () {
    show('result');
    var cli = $('cli');
    if (cli) cli.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.copy');
    if (!b) return;
    var src = $(b.getAttribute('data-copy'));
    if (!src) return;
    var txt = src.textContent.replace(/^복사/, '').trim();
    (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject())
      .then(function () { b.textContent = '복사됨'; setTimeout(function () { b.textContent = '복사'; }, 1600); })
      .catch(function () { b.textContent = '직접 선택'; });
  });

  /* ---------- 부팅 ---------- */
  (function boot() {
    el.dday.textContent = 'D-' + daysUntil(DEADLINE);
    el.clock.textContent = new Date().toLocaleDateString('ko-KR');
    var p = new URLSearchParams(location.search).get('d');
    if (p) { var h = normalizeHost(p); el.host.value = h; scan(h); }
  })();

  // 테스트용 노출
  window.__pqc = { judge: judge, fromSsltest: fromSsltest, fromSelf: fromSelf, normalizeHost: normalizeHost };
})();
