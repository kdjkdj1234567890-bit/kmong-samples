/**
 * /api/check — 자체 TLS 진단 엔드포인트 (Vercel 서버리스 / 로컬 Node 공용)
 *
 * 같은 오리진에 이 파일이 있으면 index.html 의 app.js 가 공개 스캐너 대신 이쪽을 먼저 호출한다.
 * 출력 스키마는 check_pqc.py 와 같다 (chain[].key.label, verdict.status 등).
 *
 * 로컬 실행:  node api/check.js 8899     → http://localhost:8899/  (정적 파일 + /api/check)
 */
'use strict';

const tls = require('tls');
const net = require('net');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const http = require('http');

const DEADLINE = Date.UTC(2027, 2, 15);

function normTarget(raw) {
  let s = String(raw || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  let port = 443;
  const m = s.match(/^([^:\[\]]+):(\d+)$/) || s.match(/^\[([^\]]+)\]:(\d+)$/);
  if (m) { s = m[1]; port = Number(m[2]); }
  if (!/^[a-z0-9.\-_:\[\]]+$/i.test(s)) throw new Error('invalid host');
  if (net.isIP(s) === 6) s = s.replace(/^\[|\]$/g, '');
  return { host: s, port };
}

function keyInfo(pub) {
  const t = pub.asymmetricKeyType;
  const d = pub.asymmetricKeyDetails || {};
  if (t === 'ec') {
    const curve = d.namedCurve || null;
    const p256 = curve === 'prime256v1' || curve === 'secp256r1';
    const label = 'ECDSA ' + (curve === 'secp384r1' ? 'P-384' : p256 ? 'P-256' : curve === 'secp521r1' ? 'P-521' : curve || 'EC');
    return { type: 'ECDSA', curve, bits: d.bits || null, label, p256 };
  }
  if (t === 'rsa') return { type: 'RSA', curve: null, bits: d.modulusLength || null, label: 'RSA ' + (d.modulusLength || '?'), p256: false };
  if (t === 'ed25519') return { type: 'Ed25519', curve: null, bits: 256, label: 'Ed25519', p256: false };
  if (t === 'ed448') return { type: 'Ed448', curve: null, bits: 456, label: 'Ed448', p256: false };
  return { type: t || 'unknown', curve: null, bits: null, label: t || 'unknown', p256: false };
}

function collectChain(sock) {
  const seen = new Set();
  const out = [];
  let c = sock.getPeerCertificate(true);
  while (c && c.raw && !seen.has(c.raw)) {
    seen.add(c.raw);
    let x;
    try { x = new crypto.X509Certificate(c.raw); } catch (e) { break; }
    const ki = keyInfo(x.publicKey);
    out.push({
      index: out.length,
      role: out.length === 0 ? 'leaf' : 'ca',
      subject: { cn: c.subject && c.subject.CN, o: c.subject && c.subject.O, text: x.subject.replace(/\n/g, ', ') },
      issuer: { cn: c.issuer && c.issuer.CN, o: c.issuer && c.issuer.O, text: x.issuer.replace(/\n/g, ', ') },
      not_before: new Date(x.validFrom).toISOString(),
      not_after: new Date(x.validTo).toISOString(),
      days_left: Math.ceil((new Date(x.validTo) - Date.now()) / 86400000),
      key: ki,
      is_ca: out.length > 0 && (x.ca === true || /CA/i.test(String(x.subject))),
      signature_algorithm: x.signatureAlgorithm || null,
      sha256: x.fingerprint256
    });
    c = c.issuerCertificate;
  }
  return out;
}

// 런타임 OpenSSL 이 X25519MLKEM768 그룹을 아는지 (3.5.0+). 모르면 '미협상'이 아니라 '확인 불가'로 본다.
function runtimeSupportsMlkem() {
  const v = String(process.versions.openssl || '0').split('.');
  const maj = Number(v[0] || 0), min = Number(v[1] || 0);
  return maj > 3 || (maj === 3 && min >= 5);
}

function connect(host, port, servername) {
  return new Promise((resolve, reject) => {
    const sock = tls.connect({
      host, port, servername, rejectUnauthorized: false,
      ALPNProtocols: ['http/1.1'], timeout: 12000
    }, () => {
      try {
        const chain = collectChain(sock);
        const eph = sock.getEphemeralKeyInfo() || {};
        const cipher = sock.getCipher() || {};
        const proto = sock.getProtocol ? sock.getProtocol() : null;
        resolve({
          chain,
          tls: {
            protocol: proto,
            tls13: proto === 'TLSv1.3',
            cipher: cipher.name || null,
            negotiated_group: eph.name || null,
            hybrid_mlkem: runtimeSupportsMlkem() ? (!!eph.name && /MLKEM/i.test(String(eph.name))) : null,
            mlkem_runtime: runtimeSupportsMlkem()
          },
          authorized: sock.authorized,
          verifyError: sock.authorizationError || null
        });
        sock.end();
      } catch (e) { reject(e); }
    });
    sock.on('timeout', () => { sock.destroy(); reject(new Error('timeout')); });
    sock.on('error', (e) => reject(e));
  });
}

async function check(rawHost, rawPort) {
  const { host, port } = normTarget(rawHost);
  const started = Date.now();
  const r = {
    target: host, port: rawPort || port,
    checked_at: new Date().toISOString(),
    deadline: '2027-03-15',
    days_to_deadline: Math.ceil((DEADLINE - Date.now()) / 86400000),
    scanner: 'api/check.js (Node tls 직접 핸드셰이크)',
    elapsed_ms: 0,
    errors: [], chain: [], tls: {}, verdict: {}
  };
  try {
    r.ip = (await require('dns').promises.lookup(host, { all: true })).map((a) => a.address).slice(0, 4);
  } catch (e) { /* DNS 실패도 아래 connect 에서 걸린다 */ }
  try {
    const res = await connect(host, r.port, host);
    r.chain = res.chain;
    r.tls = Object.assign(res.tls, {
      trusted: res.authorized,
      verify_error: res.verifyError
    });
  } catch (e) {
    r.errors.push('TLS 연결 실패: ' + (e.message || e));
    r.verdict = { status: 'error', label: '확인 불가' };
    r.elapsed_ms = Date.now() - started;
    return r;
  }
  const leaf = r.chain[0];
  const cas = r.chain.slice(1).filter((c) => c.is_ca);
  const p256 = cas.filter((c) => c.key.p256);
  let status, label;
  if (!cas.length) { status = 'unknown'; label = '판정 보류 (체인에 CA 인증서 없음)'; }
  else if (p256.length) { status = 'blocked'; label = '2027-03-15 크롬 차단 대상'; }
  else { status = 'safe'; label = '차단 대상 아님 (P-256 CA 없음)'; }
  r.verdict = {
    status, label,
    chain_has_p256_ca: p256.length > 0,
    p256_ca_names: p256.map((c) => c.subject.cn || c.subject.text),
    leaf_p256: leaf ? leaf.key.p256 : null,
    leaf_key: leaf ? leaf.key.label : null,
    expires_in_days: leaf ? leaf.days_left : null,
    hybrid_mlkem: r.tls.hybrid_mlkem,
    notes: [
      'Node 가 검증한 체인 기준이며, 서버가 실제로 보낸 체인과 루트 포함 여부가 다를 수 있다.',
      '차단 조건은 CA 키가 ECDSA P-256 인 경우다. 리프 키가 P-256 인 것은 차단 사유가 아니다.'
    ]
  };
  r.elapsed_ms = Date.now() - started;
  return r;
}

/* ---------------- HTTP ---------------- */
function handler(req, res) {
  const u = new URL(req.url, 'http://x');
  const host = u.searchParams.get('host') || u.searchParams.get('domain');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-store');
  if (!host) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ error: 'host 파라미터가 필요합니다' }));
  }
  check(host)
    .then((out) => {
      res.statusCode = out.verdict.status === 'error' ? 502 : 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(out));
    })
    .catch((e) => {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: String(e.message || e) }));
    });
}

module.exports = handler;

/* 로컬 개발 서버: node api/check.js [port] */
if (require.main === module) {
  const port = Number(process.argv[2] || 8899);
  const root = path.join(__dirname, '..');
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' };
  http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname.startsWith('/api/check')) return handler(req, res);
    let p = u.pathname === '/' ? '/index.html' : u.pathname;
    const f = path.join(root, path.normalize(p).replace(/^(\.\.[\/\\])+/, ''));
    fs.readFile(f, (err, buf) => {
      if (err) { res.statusCode = 404; return res.end('not found'); }
      res.setHeader('Content-Type', types[path.extname(f)] || 'application/octet-stream');
      res.end(buf);
    });
  }).listen(port, () => console.log('http://localhost:' + port + '/'));
}
