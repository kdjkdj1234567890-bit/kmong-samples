/* TLS PQC 진단 — 진단 로직 + 렌더링
 *
 * 데이터 출처(순서대로 시도)
 *  1) 같은 오리진의 /api/check — 자체 호스팅 시(권장). check_pqc.py 와 같은 스키마.
 *  2) dnsrobot.net/api/v2/ssl — 무키·CORS. 체인 각 인증서의 키 알고리즘/비트와 지원 그룹을 돌려준다.
 *  3) api.ssltest.com/v1/check — 비동기 스캔(202 폴링). 곡선명까지 준다.
 * 판정(체인에 ECDSA P-256 CA 키가 있는지)은 어느 경로든 이 파일이 직접 계산한다.
 */
(function () {
  'use strict';

  var DEADLINE = Date.UTC(2027, 2, 15);
  var DNSROBOT = 'https://dnsrobot.net/api/v2/ssl?host=';
  var SSLTEST = 'https://api.ssltest.com/v1/check?host=';
  var SELF = 'api/check?host=';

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
    if (isNaN(d.getTime())) return '—';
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
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function fetchJson(url, timeoutMs) {
    var ctl = new AbortController();
    var t = setTimeout(function () { ctl.abort(); }, timeoutMs || 20000);
    return fetch(url, { signal: ctl.signal, headers: { 'Accept': 'application/json' } })
      .then(function (r) {
        return r.text().then(function (txt) {
          var body = null;
          try { body = txt ? JSON.parse(txt) : null; } catch (e) { body = null; }
          return { status: r.status, ok: r.ok, body: body };
        });
      })
      .finally(function () { clearTimeout(t); });
  }

  /* ---------- 공통 리포트 ---------- */
  function ecLabel(bits, curve) {
    if (curve === 'P-256' || curve === 'prime256v1' || curve === 'secp256r1') return 'ECDSA P-256';
    if (curve === 'P-384' || curve === 'secp384r1') return 'ECDSA P-384';
    if (curve === 'P-521' || curve === 'secp521r1') return 'ECDSA P-521';
    if (bits === 256) return 'ECDSA P-256';
    if (bits === 384) return 'ECDSA P-384';
    if (bits === 521) return 'ECDSA P-521';
    return 'ECDSA ' + (bits ? bits + 'bit' : '');
  }
  function keyFrom(algorithm, bits, curve) {
    var a = String(algorithm || '').toUpperCase();
    var isEc = a.indexOf('EC') === 0 || a === 'ECDSA';
    if (isEc) {
      var p256 = curve ? /P-256|prime256v1|secp256r1/.test(curve) : bits === 256;
      return { label: ecLabel(bits, curve), p256: !!p256, bits: bits, curve: curve || null };
    }
    if (a.indexOf('RSA') === 0) {
      return { label: 'RSA ' + (bits || '?'), p256: false, bits: bits, curve: null };
    }
    return { label: (algorithm || '?') + (bits ? ' ' + bits : ''), p256: false, bits: bits, curve: null };
  }
  function mkChain(list) {
    return list.map(function (c, i) {
      var d = c.notAfter ? new Date(c.notAfter) : null;
      return {
        index: i,
        role: i === 0 ? 'leaf' : 'ca',
        subject: c.subject,
        issuer: c.issuer || '—',
        key: c.key,
        notAfter: c.notAfter,
        daysLeft: d && !isNaN(d.getTime()) ? daysUntil(d.getTime()) : null,
        isCa: i > 0
      };
    });
  }

  /* ---------- 1) 자체 API ---------- */
  function fromSelf(raw) {
    var chain = (raw.chain || []).map(function (c) {
      var k = c.key || {};
      return {
        subject: (c.subject && (c.subject.cn || c.subject.text)) || '—',
        issuer: (c.issuer && (c.issuer.cn || c.issuer.text)) || '—',
        key: { label: k.label || keyFrom(k.type, k.bits, k.curve).label, p256: !!k.p256, bits: k.bits, curve: k.curve },
        notAfter: c.not_after
      };
    });
    return {
      host: raw.target, port: raw.port || 443,
      ip: (raw.ip || []).join(', ') || null,
      scannedAt: raw.checked_at || new Date().toISOString(),
      chain: mkChain(chain),
      tls: {
        protocol: raw.tls && raw.tls.tls13 ? 'TLS 1.3' : null,
        cipher: (raw.tls && raw.tls.cipher) || null,
        group: (raw.tls && raw.tls.negotiated_group) || null,
        pqc: (raw.tls && typeof raw.tls.hybrid_mlkem === 'boolean') ? raw.tls.hybrid_mlkem : null
      },
      engine: '자체 API (Node tls)'
    };
  }

  /* ---------- 2) dnsrobot ---------- */
  function fromDnsrobot(raw) {
    var path = (raw.chain && raw.chain.path) || [];
    var cert = raw.certificate || {};
    var chain = path.map(function (c, i) {
      var curve = i === 0 && cert.key ? cert.key.curve : null;
      return {
        subject: c.commonName || c.subject || '—',
        issuer: c.issuer || '—',
        key: keyFrom(c.keyAlgorithm, c.keyBits, curve),
        notAfter: c.notAfter
      };
    });
    var g = raw.groups || {};
    var pq = Array.isArray(g.postQuantum) ? g.postQuantum : null;
    var conn = raw.connection || {};
    return {
      host: (raw.query && raw.query.host) || raw.host,
      port: (raw.query && raw.query.port) || 443,
      ip: raw.ip || null,
      scannedAt: raw.checkedAt || new Date().toISOString(),
      chain: mkChain(chain),
      tls: {
        protocol: conn.protocol || null,
        cipher: conn.cipher || null,
        group: conn.group || null,
        pqc: pq ? pq.length > 0 : null,
        offered: Array.isArray(g.accepted) ? g.accepted : null
      },
      engine: 'dnsrobot.net TLS 스캔'
    };
  }

  /* ---------- 3) ssltest ---------- */
  function fromSsltest(raw) {
    var pr = raw.primary_result || {};
    var conn = pr.connection || {};
    var chain = (pr.certificates || []).map(function (c) {
      return {
        subject: (c.subject && (c.subject.common_name || c.subject.organization)) || '—',
        issuer: (c.issuer && (c.issuer.common_name || c.issuer.organization)) || '—',
        key: keyFrom(c.public_key && c.public_key.algorithm, c.public_key && c.public_key.size, c.public_key && c.public_key.curve),
        notAfter: c.not_after
      };
    });
    return {
      host: raw.host, port: raw.port || 443,
      ip: raw.primary_ip || null,
      scannedAt: raw.scanned_at ? new Date(raw.scanned_at * 1000).toISOString() : new Date().toISOString(),
      chain: mkChain(chain),
      tls: {
        protocol: conn.protocol || null,
        cipher: conn.cipher || null,
        group: conn.key_exchange_group || null,
        pqc: (typeof conn.post_quantum === 'boolean') ? conn.post_quantum : null
      },
      engine: 'ssltest.com TLS 스캔'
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
      sub = '서버가 중간 CA 인증서를 보내지 않아 체인 상위 키를 읽을 수 없습니다. 스캐너가 체인을 만들지 못한 경우이며, CLI로 확인하면 정확합니다.';
    } else if (p256cas.length) {
      status = 'bad'; title = '2027-03-15 크롬 차단 대상';
      sub = '체인 상위 인증서 ' + p256cas.map(function (c) { return c.subject; }).join(', ') +
        ' 가 ECDSA P-256 키입니다. 2027년 3월 15일부터 크롬이 이 체인을 신뢰하지 않고 전체 화면 경고를 띄웁니다. 발급 CA에서 P-384 또는 RSA 체인으로 재발급을 받아야 합니다.';
    } else {
      status = 'ok'; title = '차단 대상 아님';
      sub = '체인 상위 CA 키는 모두 P-256이 아닙니다(' + cas.map(function (c) { return c.key.label; }).join(' / ') +
        '). 리프 키가 P-256이면 차단 사유는 아니지만 크롬 권고에 따라 교체 대상입니다.';
    }
    return { status: status, title: title, sub: sub, leaf: leaf, cas: cas, p256cas: p256cas };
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

    var leaf = v.leaf;
    var pqc = r.tls.pqc;
    var kpi = [
      {
        k: '체인 내 P-256 CA', v: v.p256cas.length ? '있음' : (v.cas.length ? '없음' : '확인 불가'),
        n: v.p256cas.length ? v.p256cas.map(function (c) { return c.subject; }).join(', ') + ' · 차단 사유'
          : (v.cas.length ? '차단 사유 아님' : '중간 CA 미수신'),
        cls: v.p256cas.length ? 'v-bad' : (v.cas.length ? 'v-ok' : 'v-warn')
      },
      {
        k: '리프(서버) 키', v: leaf ? leaf.key.label : '—',
        n: leaf && leaf.key.p256 ? '크롬 권고: P-256 밖으로' : '권고 충족',
        cls: leaf && leaf.key.p256 ? 'v-warn' : 'v-ok', mono: true
      },
      {
        k: '하이브리드 ML-KEM',
        v: pqc === true ? '지원' : pqc === false ? '미지원' : '확인 불가',
        n: pqc === null ? '스캐너가 그룹을 판정하지 못함 · 차단 사유 아님'
          : (r.tls.group ? '협상 ' + r.tls.group + (r.tls.cipher ? ' · ' + r.tls.cipher : '') : '권고 사항 · 차단 사유 아님'),
        cls: pqc === true ? 'v-ok' : pqc === false ? 'v-warn' : '', mono: true
      },
      {
        k: '리프 만료', v: leaf && leaf.daysLeft != null ? 'D-' + leaf.daysLeft : '—',
        n: leaf && leaf.notAfter ? dd(leaf.notAfter) + ' 까지' : '',
        cls: leaf && leaf.daysLeft != null && leaf.daysLeft < 30 ? 'v-warn' : ''
      }
    ];
    el.kpis.innerHTML = kpi.map(function (x) {
      return '<div class="kpi ' + (x.cls || '') + '"><div class="kpi-k">' + esc(x.k) + '</div>' +
        '<div class="kpi-v' + (x.mono ? ' mono' : '') + '">' + esc(x.v) + '</div>' +
        '<div class="kpi-n">' + esc(x.n) + '</div></div>';
    }).join('');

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

    var acts = [];
    if (v.p256cas.length) {
      acts.push({ p: 'p0', mark: '01', t: 'CA 체인 교체', w: '발급 CA에 P-384 ECDSA 또는 RSA(3072비트 이상) 체인으로 재발급 요청. 같은 도메인이라도 발급사·프로파일에 따라 체인이 달라집니다.' });
    } else if (v.cas.length) {
      acts.push({ p: 'p2', mark: '✓', t: 'CA 체인 유지', w: '현재 체인(' + v.cas.map(function (c) { return c.key.label; }).join(', ') + ')은 2027-03-15 이후에도 신뢰됩니다. 다만 발급사가 만료 전 교체할 때 체인이 바뀔 수 있으니 재발급 후 재진단하세요.', done: true });
    }
    if (leaf && leaf.key.p256) {
      acts.push({ p: 'p1', mark: '02', t: '서버 키를 P-384 또는 RSA 3072+ 로', w: '크롬은 리프 키도 P-256 밖으로 옮기라고 권고합니다. ACME 클라이언트라면 키 타입·곡선 설정만 바꾸면 됩니다.' });
    }
    if (pqc === null) {
      acts.push({ p: 'p1', mark: '03', t: '하이브리드 ML-KEM 직접 확인', w: '스캐너가 키 교환 그룹을 돌려주지 않았습니다. check_pqc.py(OpenSSL 3.5+) 또는 openssl s_client -groups X25519MLKEM768 로 확인하세요.' });
    } else if (pqc === false) {
      acts.push({ p: 'p1', mark: '03', t: '하이브리드 ML-KEM 활성화', w: 'TLS 1.3 그룹에 X25519MLKEM768 추가(OpenSSL 3.5+ 서버). 차단 사유는 아니지만 지금 트래픽을 양자 공격에서 지키는 조치입니다.' });
    } else {
      acts.push({ p: 'p2', mark: '✓', t: '하이브리드 ML-KEM 지원 확인', w: (r.tls.offered && r.tls.offered.length ? '서버가 받는 그룹: ' + r.tls.offered.join(', ') + '. ' : '') + 'TLS 1.2 구간은 별도로 X25519를 쓰게 되니 최소 프로토콜 버전을 함께 확인하세요.', done: true });
    }
    if (leaf && leaf.daysLeft != null && leaf.daysLeft < 45) {
      acts.push({ p: 'p1', mark: '!', t: '만료 ' + leaf.daysLeft + '일 전', w: '재발급 시점에 체인을 함께 바꾸는 게 가장 싸게 끝나는 방법입니다.' });
    }
    el.actions.innerHTML = acts.map(function (a) {
      return '<li class="' + a.p + (a.done ? ' done' : '') + '"><span class="mark">' + a.mark + '</span>' +
        '<span><b>' + esc(a.t) + '</b><span class="why">' + esc(a.w) + '</span></span></li>';
    }).join('');

    el.scanTime.textContent = new Date(r.scannedAt).toLocaleString('ko-KR', { hour12: false }) + ' · ' + r.engine;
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

  async function scanSelf(host) {
    var res = await fetchJson(SELF + encodeURIComponent(host), 20000);
    if (res.status === 200 && res.body && res.body.chain && res.body.chain.length) return fromSelf(res.body);
    throw new Error('no-self');
  }

  async function scanDnsrobot(host) {
    var res = await fetchJson(DNSROBOT + encodeURIComponent(host), 20000);
    if (res.status === 200 && res.body && res.body.chain && res.body.chain.path && res.body.chain.path.length) {
      return fromDnsrobot(res.body);
    }
    var err = res.body && (res.body.error || res.body.message);
    var text = (err && (err.message || err)) || ('HTTP ' + res.status);
    var e = new Error(text);
    // 4xx 는 "이 도메인은 스캔할 수 없다"는 뜻이다. 다른 스캐너로 재시도해도 결과가 같으니 바로 알린다.
    e.fatal = res.status >= 400 && res.status < 500;
    e.code = err && err.code;
    throw e;
  }

  async function scanSsltest(host) {
    var url = SSLTEST + encodeURIComponent(host);
    var deadline = Date.now() + 30000;
    while (true) {
      var res = await fetchJson(url, 25000);
      if (res.status === 200 && res.body && res.body.primary_result) return fromSsltest(res.body);
      if (res.status === 200 && res.body && res.body.error) {
        throw new Error('ssltest: ' + (res.body.error.message || res.body.error));
      }
      if (res.status === 202 || (res.body && res.body.status === 'processing')) {
        if (Date.now() > deadline) throw new Error('ssltest: 스캔이 끝나지 않음');
        var q = res.body && typeof res.body.queue_position === 'number' ? res.body.queue_position : null;
        setMsg('두 번째 스캐너로 재시도 중' + (q != null ? ' (대기열 ' + q + ')' : '') + '…');
        await sleep(3000);
        continue;
      }
      throw new Error('ssltest: 리포트 없음 (HTTP ' + res.status + ')');
    }
  }

  function withTimeout(p, ms) {
    return Promise.race([
      p,
      new Promise(function (_, rej) { setTimeout(function () { rej(new Error('진단 시간 초과')); }, ms); })
    ]);
  }

  async function scan(host) {
    if (!host) return;
    var my = ++inflight;
    el.btn.disabled = true;
    show('loading');
    el.loadHost.textContent = host;
    setMsg('TLS 핸드셰이크 중…');
    step(0);
    var t1 = setTimeout(function () { if (my === inflight) { step(1); setMsg('공개키 알고리즘 판독 중…'); } }, 1500);

    try {
      var report = await withTimeout((async function () {
        try { return await scanSelf(host); } catch (e) { /* 자체 API 없음 */ }
        step(1);
        try { return await scanDnsrobot(host); } catch (e) {
          if (e && e.fatal) throw e;
          setMsg('첫 스캐너 응답 없음 · 대체 스캐너로 확인 중…');
          step(2);
          return await scanSsltest(host);
        }
      })(), 75000);
      if (my !== inflight) return;
      clearTimeout(t1);
      step(3);
      render(report);
      try {
        var u = new URL(location.href);
        u.searchParams.set('d', host);
        history.replaceState(null, '', u.toString());
      } catch (e) { /* file:// 등 */ }
    } catch (err) {
      if (my !== inflight) return;
      clearTimeout(t1);
      if (err && err.fatal) {
        var reason = String(err.message || '');
        var hint = err.code === 'target_not_allowed'
          ? '공인 도메인이 아니거나(사설·예약 주소), 사설 IP라 공개 스캐너가 접속할 수 없습니다. 내부 서버라면 CLI로 확인하세요.'
          : (/resolve|not found|NXDOMAIN/i.test(reason)
            ? 'DNS 에서 이 도메인을 찾지 못했습니다. 철자를 확인하세요.'
            : '이 도메인은 스캐너가 접근할 수 없습니다.');
        fail('진단할 수 없음', hint + (reason ? ' (스캐너 응답: ' + reason + ')' : ''));
        return;
      }
      var msg = String((err && err.message) || err);
      if (/abort/i.test(msg)) msg = '스캐너 응답 시간 초과';
      fail('진단 실패', '스캔을 마치지 못했습니다: ' + msg +
        '. 대상 서버가 해외 스캐너의 접속을 막고 있거나 두 스캐너가 모두 지연된 경우입니다. CLI로 직접 확인하면 같은 판정을 얻습니다.');
    } finally {
      if (my === inflight) el.btn.disabled = false;
    }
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
  $('retry-btn').addEventListener('click', function () { scan(normalizeHost(el.host.value)); });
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

  window.__pqc = { judge: judge, fromDnsrobot: fromDnsrobot, fromSsltest: fromSsltest, fromSelf: fromSelf, normalizeHost: normalizeHost };
})();
