// 간이과세자 부가세 계산기 — 계산 코어 검증 테스트 (Node 22, 외부 패키지 없음)
// 실행: node calc.test.mjs
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const core = require(path.join(here, 'app.js'));

let pass = 0;
const fails = [];
function eq(name, actual, expected) {
  if (actual === expected) { pass++; return true; }
  fails.push(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  return false;
}

// 17개 케이스 — 기대값은 공식 계산식(부가가치세법 제63조·제69조, 시행령 제111조)으로 독립 계산한 값
const CASES = [
  { id: '01', name: 'NTS 공식 예시 (음식점 15%)', input: { period: '2026', groupId: 'retail_food', supply: 70000000, purchase: 30000000, card: 0, cardCreditEligible: false, eFile: false },
    expect: { isGaniTarget: true, isExempt: false, outputTax: 1050000, purchaseCredit: 150000, cardCredit: 0, eFileCredit: 0, taxPayable: 900000, generalTax: 3636364 } },
  { id: '02', name: '카페 프리셋 (음식점 15%·카드 포함)', input: { period: '2026', groupId: 'retail_food', supply: 70000000, purchase: 30000000, card: 40000000, cardCreditEligible: true, eFile: true },
    expect: { isGaniTarget: true, isExempt: false, outputTax: 1050000, purchaseCredit: 150000, cardCredit: 520000, eFileCredit: 5000, taxPayable: 375000, generalTax: 3111364, savings: 2736364 } },
  { id: '03', name: '온라인 소매 프리셋 (납부면제)', input: { period: '2026', groupId: 'retail_food', supply: 45000000, purchase: 10000000, card: 30000000, cardCreditEligible: true, eFile: true },
    expect: { isGaniTarget: true, isExempt: true, outputTax: 675000, purchaseCredit: 50000, cardCredit: 390000, eFileCredit: 5000, taxPayable: 0, generalTax: 2786819 } },
  { id: '04', name: '프리랜서·기타서비스 프리셋 (30%)', input: { period: '2026', groupId: 'other_service', supply: 60000000, purchase: 8000000, card: 0, cardCreditEligible: false, eFile: true },
    expect: { isGaniTarget: true, isExempt: false, outputTax: 1800000, purchaseCredit: 40000, cardCredit: 0, eFileCredit: 5000, taxPayable: 1755000, generalTax: 4722273 } },
  { id: '05', name: '납부면제 경계 아래 47,999,999원', input: { period: '2026', groupId: 'retail_food', supply: 47999999, purchase: 0, card: 0, cardCreditEligible: true, eFile: true },
    expect: { isGaniTarget: true, isExempt: true, outputTax: 719999, taxPayable: 0, taxBeforeExemption: 714999 } },
  { id: '06', name: '납부면제 경계 48,000,000원 (면제 아님)', input: { period: '2026', groupId: 'retail_food', supply: 48000000, purchase: 0, card: 0, cardCreditEligible: true, eFile: true },
    expect: { isGaniTarget: true, isExempt: false, outputTax: 720000, eFileCredit: 5000, taxPayable: 715000 } },
  { id: '07', name: '간이과세 경계 아래 103,999,999원', input: { period: '2026', groupId: 'retail_food', supply: 103999999, purchase: 0, card: 0, cardCreditEligible: true, eFile: true },
    expect: { isGaniTarget: true, isExempt: false, outputTax: 1559999, taxPayable: 1554999 } },
  { id: '08', name: '간이과세 경계 104,000,000원 (일반과세 대상)', input: { period: '2026', groupId: 'retail_food', supply: 104000000, purchase: 0, card: 0, cardCreditEligible: true, eFile: true },
    expect: { isGaniTarget: false, isExempt: false, mainTax: 9449545, generalTax: 9449545 } },
  { id: '09', name: '부동산임대업 47,999,999원 (간이·면제)', input: { period: '2026', groupId: 'realty', supply: 47999999, purchase: 0, card: 0, cardCreditEligible: false, eFile: true },
    expect: { isGaniTarget: true, isExempt: true, outputTax: 1919999, taxPayable: 0 } },
  { id: '10', name: '부동산임대업 48,000,000원 (기준 초과)', input: { period: '2026', groupId: 'realty', supply: 48000000, purchase: 0, card: 0, cardCreditEligible: false, eFile: true },
    expect: { isGaniTarget: false, limit: 48000000, mainTax: 4358636 } },
  { id: '11', name: '숙박업 25% · 전자신고 미반영', input: { period: '2026', groupId: 'lodging', supply: 60000000, purchase: 0, card: 0, cardCreditEligible: true, eFile: false },
    expect: { outputTax: 1500000, eFileCredit: 0, taxPayable: 1500000 } },
  { id: '12', name: '제조업 20% + 매입세액 공제', input: { period: '2026', groupId: 'mfg', supply: 80000000, purchase: 20000000, card: 0, cardCreditEligible: false, eFile: true },
    expect: { outputTax: 1600000, purchaseCredit: 100000, taxPayable: 1495000 } },
  { id: '13', name: '건설업 30% + 카드공제 미대상', input: { period: '2026', groupId: 'construct', supply: 90000000, purchase: 10000000, card: 20000000, cardCreditEligible: false, eFile: true },
    expect: { outputTax: 2700000, purchaseCredit: 50000, cardCredit: 0, taxPayable: 2645000 } },
  { id: '14', name: '금융·전문서비스 40%', input: { period: '2026', groupId: 'finance', supply: 50000000, purchase: 5000000, card: 0, cardCreditEligible: false, eFile: true },
    expect: { outputTax: 2000000, purchaseCredit: 25000, taxPayable: 1970000 } },
  { id: '15', name: '2028년 이후 카드공제 1.0%', input: { period: '2028', groupId: 'retail_food', supply: 100000000, purchase: 0, card: 100000000, cardCreditEligible: true, eFile: true },
    expect: { cardRatePermille: 10, cardCredit: 1000000, taxPayable: 495000 } },
  { id: '16', name: '매입공제 한도 (초과분 환급 없음)', input: { period: '2026', groupId: 'retail_food', supply: 48000000, purchase: 200000000, card: 0, cardCreditEligible: true, eFile: true },
    expect: { outputTax: 720000, purchaseCreditFull: 1000000, purchaseCredit: 720000, eFileCredit: 0, taxPayable: 0 } },
  { id: '17', name: '2027년 카드공제 1.3% 연장 반영', input: { period: '2027', groupId: 'retail_food', supply: 50000000, purchase: 0, card: 30000000, cardCreditEligible: true, eFile: true },
    expect: { cardRatePermille: 13, cardCredit: 390000, taxPayable: 355000 } }
];

const results = [];
for (const c of CASES) {
  const r = core.calc(c.input);
  let ok = true;
  for (const [k, v] of Object.entries(c.expect)) {
    let actual = r[k];
    if (k === 'generalTax') actual = r.general.taxPayable;
    if (!eq(`${c.id} ${c.name} · ${k}`, actual, v)) ok = false;
  }
  results.push({ id: c.id, name: c.name, ok, r });
}

// 체크리스트·요약·CSV 동작 확인
const cafe = core.calc(CASES[1].input);
const cl = core.checklist(cafe);
eq('체크리스트 항목 수 7개 이상', cl.length >= 7, true);
eq('체크리스트에 확정신고 기한 포함', cl.some(i => i.title === '확정신고 기한' && i.text.includes('2027년 1월 25일(월)')), true);
eq('체크리스트에 매입세액 공제 금액', cl.some(i => i.title.includes('150,000원')), true);
eq('체크리스트에 카드발행세액공제 520,000원', cl.some(i => i.title.includes('520,000원')), true);

const retail = core.calc(CASES[2].input);
eq('면제 케이스 체크리스트에 납부의무 면제', core.checklist(retail).some(i => i.title === '납부의무 면제'), true);
const over = core.calc(CASES[7].input);
eq('기준 초과 케이스 체크리스트에 간이과세 대상 아님', core.checklist(over).some(i => i.title === '간이과세 대상 아님'), true);

const summary = core.summary(cafe);
eq('요약문에 예상 납부세액 375,000원', summary.includes('예상 납부세액: 375,000원'), true);
eq('요약문에 카톡 공유용 헤더', summary.startsWith('[간이과세자 부가세 모의계산]'), true);
eq('요약문에 면책 문구(마침표 없음)', summary.includes('참고용 모의 계산 — 최종 신고는 홈택스/세무사 확인'), true);

const csv = core.csv(cafe);
eq('CSV BOM 포함', csv.charCodeAt(0) === 0xFEFF, true);
const csvLines = csv.slice(1).split('\r\n');
eq('CSV 헤더', csvLines[0], '구분,항목,값,비고');
eq('CSV 행 수 23', csvLines.length, 23);
eq('CSV에 예상 납부세액 375000', csvLines.some(l => l.startsWith('결과,예상 납부세액(간이과세),375000')), true);
eq('CSV에 공급대가 70000000', csvLines.some(l => l.startsWith('입력,공급대가(부가세 포함),70000000')), true);

// 문장 끝 마침표 금지 검사 (요약문·체크리스트·CSV 문자열)
function hasSentencePeriod(text) {
  // 한글(또는 닫는 괄호/영문 단어) 뒤에 마침표가 오고 그 뒤가 공백/줄끝/태그인 경우
  return /[가-힣\)\]]\.[ \t]*(?:\n|$|<)/.test(text);
}
eq('요약문 문장 끝 마침표 없음', hasSentencePeriod(summary), false);
eq('체크리스트 문장 끝 마침표 없음', hasSentencePeriod(cl.map(i => i.title + '\n' + i.text).join('\n')), false);
eq('CSV 문장 끝 마침표 없음', hasSentencePeriod(csvLines.slice(1).map(l => l.split(',').slice(1).join(',')).join('\n')), false);

// 요약문·체크리스트를 파일로 저장 (검산표 생성용)
const rowsOut = results.map(({ id, name, ok, r }) => ({
  id, name, ok,
  period: r.period, 업종: r.group.short, rate: r.ratePct,
  supply: r.supply, purchase: r.purchase, card: r.card,
  cardEligible: r.cardCreditEligible, eFile: r.eFile,
  매출세액: r.outputTax, 매입공제: r.purchaseCredit, 카드공제: r.cardCredit, 전자신고: r.eFileCredit,
  면제전: r.taxBeforeExemption, 납부세액_간이: r.taxPayable,
  일반과세_추정: r.general.taxPayable, 일반과세_환급: r.general.refund,
  간이대상: r.isGaniTarget, 면제: r.isExempt, 절감액: r.savings
}));
fs.writeFileSync(path.join(here, '_test_results.json'), JSON.stringify({ pass, fails, results: rowsOut }, null, 2));

console.log(`PASS ${pass} / FAIL ${fails.length}`);
if (fails.length) { fails.forEach(f => console.log('  ✗ ' + f)); process.exit(1); }
console.log('계산 코어 테스트 전체 통과');
