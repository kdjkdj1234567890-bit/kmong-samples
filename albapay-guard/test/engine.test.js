/* AlbaPay Guard 계산 엔진 단위 테스트
   실행: node --test test/engine.test.js  (Node 20 이상) */
const test = require('node:test');
const assert = require('node:assert');
const AP = require('../engine.js');

const base = (over) => Object.assign(AP.defaultState(), over || {});
const calc = (over) => AP.compute(base(over));

/* ── 최저임금 기준값 ── */
test('2026년 최저임금 10,320원 · 월 209시간 2,156,880원', () => {
  assert.strictEqual(AP.MIN_WAGE[2026], 10320);
  assert.strictEqual(AP.MIN_WAGE_MONTH[2026], 2156880);
});
test('2025년 최저임금 10,030원 · 월 2,096,270원', () => {
  assert.strictEqual(AP.MIN_WAGE[2025], 10030);
  assert.strictEqual(AP.MIN_WAGE_MONTH[2025], 2096270);
});
test('기본 상태는 주 40시간 · 월 209시간', () => {
  const c = calc();
  assert.strictEqual(c.weeklyHours, 40);
  assert.strictEqual(c.monthlyHours, 174);
  assert.strictEqual(c.monthlyHolidayHours, 35);
  assert.strictEqual(c.totalMonthHours, 209);
});

/* ── 기본급·주휴수당 ── */
test('주 40시간 시급 10,320원 기본급 1,795,680원', () => assert.strictEqual(calc().basePay, 1795680));
test('주 40시간 주휴수당 361,200원(35시간)', () => assert.strictEqual(calc().weeklyHolidayPay, 361200));
test('세전 급여가 최저임금 월 환산액과 일치', () => assert.strictEqual(calc().gross, 2156880));
test('주휴 1일분은 주 40시간에서 8시간 상한', () => {
  assert.strictEqual(AP.holidayHoursOf(base({ hoursPerDay: 8, daysPerWeek: 6 })), 8);
  assert.strictEqual(AP.holidayHoursOf(base({ hoursPerDay: 10, daysPerWeek: 6 })), 8);
});
test('주 18시간이면 주휴 3.6시간', () => {
  assert.strictEqual(AP.holidayHoursOf(base({ hoursPerDay: 6, daysPerWeek: 3 })), 3.6);
});
test('주 18시간 월 급여는 94시간 기준', () => {
  const c = calc({ hoursPerDay: 6, daysPerWeek: 3 });
  assert.strictEqual(c.monthlyHours, 78);
  assert.strictEqual(c.monthlyHolidayHours, 16);
  assert.strictEqual(c.hourlyApplied, 10320);
  assert.strictEqual(c.weeklyHolidayPay, 165120);
});

/* ── 주 15시간 경계 ── */
test('주 15시간 정확히면 주휴 대상', () => {
  const c = calc({ hoursPerDay: 5, daysPerWeek: 3 });
  assert.strictEqual(c.weeklyHours, 15);
  assert.strictEqual(c.holidayEligible, true);
  assert.strictEqual(c.holidayHours, 3);
});
test('주 14.9시간이면 주휴 대상 아님', () => {
  const c = calc({ hoursPerDay: 2.98, daysPerWeek: 5 });
  assert.strictEqual(c.holidayEligible, false);
  assert.strictEqual(c.holidayHours, 0);
  assert.strictEqual(c.weeklyHolidayPay, 0);
});
test('주 15시간 미만은 퇴직금도 대상 아님', () => {
  const c = calc({ hoursPerDay: 2.98, daysPerWeek: 5, tenureMonths: 24 });
  assert.strictEqual(c.severanceEligible, false);
  assert.strictEqual(c.severanceTotal, 0);
});
test('개근하지 않으면 주휴 없음', () => {
  const c = calc({ attendance: false });
  assert.strictEqual(c.holidayEligible, false);
  assert.strictEqual(c.weeklyHolidayPay, 0);
});

/* ── 주휴수당 미지급 리스크 ── */
test('주휴수당 미지급이면 361,200원 체불 신호', () => {
  const c = calc({ weeklyHolidayPaid: false });
  const item = c.risk.caught.find((i) => i.id === 'weekly_holiday');
  assert.ok(item, '주휴 미지급 항목이 있어야 함');
  assert.strictEqual(item.amount, 361200);
  assert.strictEqual(item.level, 'high');
});

/* ── 최저임금 위반 ── */
test('시급 10,000원은 2026년 최저임금 미달', () => {
  const c = calc({ hourlyWage: 10000 });
  const item = c.risk.caught.find((i) => i.id === 'minwage');
  assert.ok(item);
  assert.strictEqual(item.amount, Math.round(320 * 209));
});
test('2025년 기준 시급 10,100원은 최저임금 이상', () => {
  const c = calc({ year: 2025, hourlyWage: 10100 });
  const item = c.risk.caught.find((i) => i.id === 'minwage');
  assert.strictEqual(item, undefined);
  assert.strictEqual(c.gross, 10100 * 209);
});

/* ── 수습 감액 ── */
test('1년 이상 계약 수습 3개월 10% 감액은 적법', () => {
  const c = calc({ probation: true, contractOverYear: true, probationMonths: 3, reductionPct: 10, hourlyWage: 11500 });
  assert.strictEqual(c.reductionValid, true);
  assert.strictEqual(c.hourlyApplied, 10350);
  assert.strictEqual(c.risk.caught.find((i) => i.id === 'probation'), undefined);
});
test('적법한 수습 감액은 최저임금 90%까지 허용', () => {
  const c = calc({ probation: true, contractOverYear: true, probationMonths: 3, reductionPct: 10 });
  assert.strictEqual(c.hourlyApplied, 9288);
  assert.strictEqual(c.risk.caught.find((i) => i.id === 'minwage'), undefined);
});
test('1년 미만 계약 수습 감액은 위법', () => {
  const c = calc({ probation: true, contractOverYear: false, probationMonths: 3 });
  const item = c.risk.caught.find((i) => i.id === 'probation');
  assert.ok(item);
  assert.strictEqual(item.level, 'high');
});
test('단순노무직 수습 감액은 위법', () => {
  const c = calc({ probation: true, simpleLabor: true });
  assert.strictEqual(c.reductionValid, false);
  assert.ok(c.reductionReasons.join(' ').includes('단순노무'));
  assert.ok(c.risk.caught.find((i) => i.id === 'probation'));
});
test('수습 3개월 초과 감액은 위법', () => {
  const c = calc({ probation: true, probationMonths: 6 });
  assert.strictEqual(c.reductionValid, false);
  assert.ok(c.reductionReasons.join(' ').includes('3개월'));
});
test('10% 초과 감액은 위법', () => {
  const c = calc({ probation: true, reductionPct: 20 });
  assert.strictEqual(c.reductionValid, false);
  assert.ok(c.reductionReasons.join(' ').includes('10%'));
});
test('위법 감액이면 감액분 환급액 계산', () => {
  const c = calc({ probation: true, contractOverYear: false, reductionPct: 10 });
  const item = c.risk.caught.find((i) => i.id === 'probation');
  assert.strictEqual(item.amount, Math.round(1032 * 209));
});
test('수습 아니면 감액 자체가 없음', () => {
  const c = calc();
  assert.strictEqual(c.hourlyApplied, c.hourlyStated);
  assert.strictEqual(c.reductionValid, false);
  assert.strictEqual(c.reductionReasons.length, 0);
});

/* ── 휴게시간 ── */
test('휴게 기준: 4시간 30분 · 8시간 60분 · 12시간 90분', () => {
  assert.strictEqual(AP.requiredBreak(3.9), 0);
  assert.strictEqual(AP.requiredBreak(4), 30);
  assert.strictEqual(AP.requiredBreak(7.9), 30);
  assert.strictEqual(AP.requiredBreak(8), 60);
  assert.strictEqual(AP.requiredBreak(10), 60);
  assert.strictEqual(AP.requiredBreak(12), 90);
});
test('휴게 미부여는 high 리스크', () => {
  const c = calc({ breakMode: 'none' });
  const item = c.risk.caught.find((i) => i.id === 'break');
  assert.ok(item);
  assert.strictEqual(item.level, 'high');
});
test('휴게 부족(30분만 부여)도 high 리스크', () => {
  const c = calc({ breakMode: 'full', breakMinutes: 30 });
  assert.ok(c.risk.caught.find((i) => i.id === 'break'));
});
test('휴게 쪼개기는 mid 리스크', () => {
  const c = calc({ hoursPerDay: 6, breakMode: 'split', breakMinutes: 30 });
  const item = c.risk.caught.find((i) => i.id === 'break');
  assert.strictEqual(item.level, 'mid');
});
test('휴게 충족이면 리스크 없음', () => {
  const c = calc({ breakMode: 'full', breakMinutes: 60 });
  assert.strictEqual(c.risk.caught.find((i) => i.id === 'break'), undefined);
});

/* ── 가산수당 ── */
test('연장 8시간 5인 이상 1.5배 538,114원', () => {
  const c = calc({ overtimeHours: 8, size5: true });
  assert.strictEqual(c.overtimePay, 538114);
  assert.strictEqual(c.extraOT, 538114);
});
test('연장 8시간 5인 미만은 1배 358,743원', () => {
  const c = calc({ overtimeHours: 8, size5: false });
  assert.strictEqual(c.overtimePay, 358743);
});
test('야간 4시간 5인 이상 +0.5배 89,686원', () => {
  const c = calc({ nightHours: 4, size5: true });
  assert.strictEqual(c.nightPay, 89686);
});
test('야간 가산은 5인 미만이면 없음', () => {
  const c = calc({ nightHours: 4, size5: false });
  assert.strictEqual(c.nightPay, 0);
});
test('휴일 8시간 1.5배 + 초과 2시간 2배', () => {
  const c = calc({ holidayHours: 8, holidayOverHours: 2, size5: true });
  assert.strictEqual(c.holidayWorkPay, 717486);
});
test('5인 미만 휴일근로는 1배', () => {
  const c = calc({ holidayHours: 8, size5: false });
  assert.strictEqual(c.holidayWorkPay, 358743);
});
test('주 12시간 초과 연장은 한도 위반', () => {
  const c = calc({ overtimeHours: 14, size5: true });
  assert.ok(c.risk.caught.find((i) => i.id === 'overtime_limit'));
});
test('주 12시간 연장은 한도 안', () => {
  const c = calc({ overtimeHours: 12, size5: true });
  assert.strictEqual(c.risk.caught.find((i) => i.id === 'overtime_limit'), undefined);
});

/* ── 고정OT 역산 ── */
test('고정OT 20만원이 실제 연장수당보다 적으면 차액 지급', () => {
  const c = calc({ overtimeHours: 8, fixedOT: 200000, size5: true });
  assert.strictEqual(c.overtimeRequired, 538114);
  assert.strictEqual(c.extraOT, 338114);
  const item = c.risk.caught.find((i) => i.id === 'fixed_ot');
  assert.strictEqual(item.amount, 338114);
});
test('고정OT가 충분하면 리스크 없음', () => {
  const c = calc({ overtimeHours: 8, fixedOT: 600000, size5: true });
  assert.strictEqual(c.extraOT, 0);
  assert.strictEqual(c.risk.caught.find((i) => i.id === 'fixed_ot'), undefined);
});

/* ── 4대보험 ── */
test('2026년 4대보험 근로자분 209,592원(월 2,156,880원)', () => assert.strictEqual(calc().employeeDeduction, 209592));
test('2025년 4대보험은 2026년보다 낮음', () => {
  const y25 = AP.insurance(2000000, 2025, 1.47);
  const y26 = AP.insurance(2000000, 2026, 1.47);
  assert.strictEqual(y25.worker, 188082);
  assert.strictEqual(y26.worker, 194348);
  assert.ok(y26.worker > y25.worker);
});
test('국민연금은 기준소득월액 상한 659만원에서 멈춤', () => {
  const r = AP.insurance(7000000, 2026, 1.47);
  assert.strictEqual(r.pension, Math.round(6590000 * 0.0475));
});
test('국민연금은 하한 41만원 미만이어도 41만원 기준', () => {
  const r = AP.insurance(300000, 2026, 1.47);
  assert.strictEqual(r.pension, Math.round(410000 * 0.0475));
});
test('사업주 부담은 근로자 부담보다 큼', () => {
  const c = calc();
  assert.ok(c.insurance.employer > c.insurance.worker);
});
test('사업주 총부담 = 급여 + 사업주 보험 + 퇴직금 적립', () => {
  const c = calc();
  assert.strictEqual(c.employerTotal, c.gross + c.insurance.employer + c.severanceMonthly);
});

/* ── 3.3% ── */
test('3.3% 공제는 3% + 지방소득세 0.3%', () => {
  const c = calc();
  assert.strictEqual(c.freelancerTax, Math.round(2156880 * 0.033));
  assert.strictEqual(c.netFreelancer, 2156880 - Math.round(2156880 * 0.033));
});
test('3.3% 처리면 위장 프리랜서 리스크', () => {
  const c = calc({ employmentType: 'freelancer' });
  const item = c.risk.caught.find((i) => i.id === 'misclass');
  assert.ok(item);
  assert.strictEqual(item.level, 'high');
});

/* ── 퇴직금 ── */
test('1년 미만은 퇴직금 없음', () => {
  const c = calc({ tenureMonths: 11 });
  assert.strictEqual(c.severanceEligible, false);
  assert.strictEqual(c.severanceTotal, 0);
});
test('12개월이면 퇴직금 한 달치', () => {
  const c = calc({ tenureMonths: 12 });
  assert.strictEqual(c.severanceEligible, true);
  assert.strictEqual(c.severanceTotal, c.gross);
});
test('24개월이면 퇴직금 두 달치', () => {
  const c = calc({ tenureMonths: 24 });
  assert.strictEqual(c.severanceTotal, c.gross * 2);
});
test('퇴직금 미적립이면 누적액 리스크', () => {
  const c = calc({ tenureMonths: 24, severanceSet: false });
  const item = c.risk.caught.find((i) => i.id === 'severance');
  assert.strictEqual(item.amount, c.gross * 2);
  assert.strictEqual(item.amountNote, '누적');
});

/* ── 연차 ── */
test('1년 미만은 개월 수만큼 연차(최대 11일)', () => {
  assert.strictEqual(calc({ tenureMonths: 5, size5: true }).annualDays, 5);
  assert.strictEqual(calc({ tenureMonths: 11, size5: true }).annualDays, 11);
});
test('1년 이상은 15일', () => assert.strictEqual(calc({ tenureMonths: 12 }).annualDays, 15));
test('3년이면 16일', () => assert.strictEqual(calc({ tenureMonths: 36 }).annualDays, 16));
test('5인 미만은 연차 없음', () => assert.strictEqual(calc({ size5: false, tenureMonths: 24 }).annualDays, 0));
test('연차수당은 1일 통상임금 × 일수', () => {
  const c = calc({ tenureMonths: 24 });
  assert.strictEqual(c.annualAllowance, 15 * 8 * 10320);
});
test('연차 미부여면 수당 누락 리스크', () => {
  const c = calc({ tenureMonths: 24, annualGiven: false });
  assert.strictEqual(c.risk.caught.find((i) => i.id === 'annual').amount, 1238400);
});

/* ── 월급 입력 ── */
test('월급 260만원은 시급으로 역산', () => {
  const c = calc({ payType: 'monthly', monthlyWage: 2600000, hoursPerDay: 8, daysPerWeek: 6 });
  assert.strictEqual(c.weeklyHours, 48);
  assert.strictEqual(c.totalMonthHours, 244);
  assert.ok(Math.abs(c.hourlyStated - 2600000 / 244) < 0.001);
  assert.strictEqual(c.basePay + c.weeklyHolidayPay, 2600000);
});
test('월급이 최저임금보다 낮으면 잡아냄', () => {
  const c = calc({ payType: 'monthly', monthlyWage: 1800000 });
  assert.ok(c.risk.caught.find((i) => i.id === 'minwage'));
});

/* ── 리스크 점수 ── */
test('문제 없는 기본 상태는 100점 안전', () => {
  const c = calc();
  assert.strictEqual(c.risk.score, 100);
  assert.strictEqual(c.risk.level, 'safe');
});
test('최저임금 위반이면 70점', () => {
  const c = calc({ hourlyWage: 9000 });
  assert.strictEqual(c.risk.score, 70);
  assert.strictEqual(c.risk.level, 'watch');
});
test('위반이 겹치면 위험 구간', () => {
  const c = calc({ hourlyWage: 9000, weeklyHolidayPaid: false, contractDoc: 'none', probation: true, contractOverYear: false });
  assert.ok(c.risk.score < 55);
  assert.strictEqual(c.risk.level, 'danger');
});
test('주 40시간 초과인데 연장 0이면 참고 안내', () => {
  const c = calc({ hoursPerDay: 8, daysPerWeek: 6, overtimeHours: 0 });
  assert.ok(c.risk.items.find((i) => i.id === 'over40'));
  assert.strictEqual(c.risk.score, 100);
});
test('연장 시간을 넣으면 참고 안내 사라짐', () => {
  const c = calc({ hoursPerDay: 8, daysPerWeek: 6, overtimeHours: 8 });
  assert.strictEqual(c.risk.items.find((i) => i.id === 'over40'), undefined);
});
test('5인 미만이면 가산수당 안내 항목', () => {
  const c = calc({ size5: false });
  assert.ok(c.risk.caught.find((i) => i.id === 'size5_under') === undefined);
  assert.ok(c.risk.counts.low >= 1);
});

/* ── 내보내기 ── */
test('CSV에 지급·공제·리스크 행이 들어감', () => {
  const c = calc({ hourlyWage: 9000 });
  const csv = AP.toCsv(base({ hourlyWage: 9000 }), c);
  assert.ok(csv.startsWith('구분,항목,금액(원),비고'));
  assert.ok(csv.includes('기본급'));
  assert.ok(csv.includes('실수령(4대보험)'));
  assert.ok(csv.includes('최저임금 미달'));
});
test('JSON 내보내기는 다시 읽힘', () => {
  const c = calc();
  const parsed = JSON.parse(AP.toJson(base(), c));
  assert.strictEqual(parsed.app, 'AlbaPay Guard');
  assert.strictEqual(parsed.result.gross, 2156880);
  assert.strictEqual(parsed.state.year, 2026);
});

/* ── 프리셋 ── */
test('프리셋 4개가 모두 계산됨', () => {
  assert.strictEqual(AP.PRESETS.length, 4);
  AP.PRESETS.forEach((p) => {
    const c = calc(p.state);
    assert.ok(c.gross > 0, p.name + ' 급여');
    assert.ok(c.risk.score >= 0 && c.risk.score <= 100);
  });
});
test('편의점 야간 프리셋은 주 24시간 · 5인 미만', () => {
  const p = AP.PRESETS.find((x) => x.id === 'cvs-night');
  const c = calc(p.state);
  assert.strictEqual(c.weeklyHours, 24);
  assert.strictEqual(c.nightPay, 0);
  assert.strictEqual(c.holidayEligible, true);
});
test('수습 단기계약 프리셋은 위법 감액과 미작성 계약서를 잡음', () => {
  const p = AP.PRESETS.find((x) => x.id === 'probation-6m');
  const c = calc(p.state);
  const ids = c.risk.caught.map((i) => i.id);
  assert.ok(ids.includes('probation'));
  assert.ok(ids.includes('contract'));
  assert.ok(ids.includes('misclass'));
});
