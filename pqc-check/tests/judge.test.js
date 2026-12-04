/**
 * 판정 로직 단위 테스트 — DOM 없이 app.js 의 순수 함수만 실행한다.
 * 실행: node tests/judge.test.js
 * 픽스처는 실제 스캐너 응답(dnsrobot.net)을 그대로 저장한 것.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function fakeEl() {
  return {
    hidden: false, textContent: '', className: '', innerHTML: '',
    children: [], addEventListener() {}, setAttribute() {}, getAttribute() { return null; },
    scrollIntoView() {}, focus() {}, closest() { return null; }
  };
}
const doc = {
  getElementById: () => fakeEl(),
  querySelectorAll: () => [],
  addEventListener() {}
};
const sandbox = {
  document: doc,
  window: {},
  location: { search: '', href: 'http://localhost/' },
  history: { replaceState() {} },
  navigator: {},
  URLSearchParams, URL, AbortController,
  fetch: () => Promise.reject(new Error('no network in test')),
  setTimeout, clearTimeout, console, Date, Math, JSON, Promise
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8'), sandbox);
const api = sandbox.window.__pqc;

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ok  ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + JSON.stringify(extra) : '')); }
}
function load(f) { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', '.scratch', f), 'utf8')); }

console.log('judge() — 실제 스캔 응답');

// github.com: Sectigo E36 중간 CA 가 EC 256 (= P-256) → 차단 대상이어야 한다
const gh = api.fromDnsrobot(load('dr_github.com.json'));
const ghv = api.judge(gh);
check('github.com 체인에 P-256 CA 검출', ghv.p256cas.length > 0, ghv.p256cas.map(c => c.subject));
check('github.com 판정 = bad', ghv.status === 'bad', ghv.status);
check('github.com 리프 = ECDSA P-256', ghv.leaf.key.label === 'ECDSA P-256', ghv.leaf.key);
check('github.com 체인 길이 >= 2', gh.chain.length >= 2, gh.chain.length);

// letsencrypt.org: YE2/Root YE/ISRG = P-384 → 안전
const le = api.fromDnsrobot(load('dr.json'));
const lev = api.judge(le);
check('letsencrypt.org P-256 CA 없음', lev.p256cas.length === 0);
check('letsencrypt.org 판정 = ok', lev.status === 'ok', lev.status);
check('letsencrypt.org CA 라벨 P-384', /P-384/.test(lev.cas[0].key.label), lev.cas[0].key);
check('letsencrypt.org ML-KEM 지원', le.tls.pqc === true, le.tls);

// www.naver.com: GeoTrust RSA 체인 → 안전, 리프 RSA 2048
const nv = api.fromDnsrobot(load('dr_www.naver.com.json'));
const nvv = api.judge(nv);
check('naver 판정 = ok', nvv.status === 'ok', nvv.status);
check('naver 리프 RSA 2048', nvv.leaf.key.label === 'RSA 2048', nvv.leaf.key);

// google.com: WE2 (EC 256) → 차단 대상
const gg = api.fromDnsrobot(load('dr_google.com.json'));
const ggv = api.judge(gg);
check('google.com 판정 = bad', ggv.status === 'bad', ggv.status);
check('google.com P-256 CA 이름 포함 WE2', ggv.p256cas.some(c => /WE2/.test(c.subject)), ggv.p256cas.map(c => c.subject));

console.log('judge() — 합성 케이스');

// 중간 CA 를 못 받은 경우 = 판정 보류
const onlyLeaf = JSON.parse(JSON.stringify(load('dr.json')));
onlyLeaf.chain.path = onlyLeaf.chain.path.slice(0, 1);
const unk = api.judge(api.fromDnsrobot(onlyLeaf));
check('중간 CA 없으면 unknown', unk.status === 'unk', unk.status);

// P-384 로만 이루어진 체인 = 안전
const p384 = JSON.parse(JSON.stringify(load('dr.json')));
p384.chain.path[1].keyBits = 384;
check('P-384 체인은 ok', api.judge(api.fromDnsrobot(p384)).status === 'ok');

// 그룹 정보가 없으면 null(확인 불가)
const noGroups = JSON.parse(JSON.stringify(load('dr.json')));
delete noGroups.groups;
check('그룹 정보 없으면 pqc = null', api.fromDnsrobot(noGroups).tls.pqc === null);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
