/* AlbaPay Guard — 알바·소상공인 급여·주휴수당·퇴직금 검산 엔진
   브라우저와 Node 양쪽에서 도는 순수 로직. 서버로 나가는 값은 없음
   기준: 최저임금법, 근로기준법, 근로자퇴직급여 보장법, 4대보험 요율 고시 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AP = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = 1;
  var MONTH_WEEKS = 365 / 7 / 12; /* 4.345238… 한 달 평균 주 수 */

  /* ── 연도별 최저임금 (고용노동부 고시) ──
     2025년 10,030원 / 2026년 10,320원, 월 209시간 환산 기준 */
  var MIN_WAGE = { 2025: 10030, 2026: 10320 };
  var MIN_WAGE_MONTH = { 2025: 2096270, 2026: 2156880 };

  /* ── 연도별 4대보험 요율 ──
     2025년: 국민연금 9%, 건강보험 7.09%, 장기요양 건강보험료의 12.95%, 고용보험 1.8%
     2026년: 국민연금 9.5%, 건강보험 7.19%, 장기요양 건강보험료의 13.14%, 고용보험 1.8%
     산재보험은 업종별 요율이라 평균 1.47%를 기본값으로 두고 화면에서 고칠 수 있게 함 */
  var RATES = {
    2025: {
      pension: 0.09, health: 0.0709, ltcOfHealth: 0.1295, employment: 0.018,
      stability: 0.0025, industrial: 0.0147, wageClaim: 0.0006,
      pensionMin: 400000, pensionMax: 6370000
    },
    2026: {
      pension: 0.095, health: 0.0719, ltcOfHealth: 0.1314, employment: 0.018,
      stability: 0.0025, industrial: 0.0147, wageClaim: 0.0009,
      pensionMin: 410000, pensionMax: 6590000
    }
  };

  var ROUND_HALF_UP = function (v) { return Math.round(v); };

  function n(v, d) {
    var x = Number(String(v == null ? '' : v).replace(/,/g, '').trim());
    return isFinite(x) ? x : (d == null ? 0 : d);
  }
  function nonNeg(v, d) {
    var x = n(v, d);
    return x < 0 ? 0 : x;
  }
  function r0(v) { return Math.round(v); }
  function won(v) { return r0(v); }
  function fmt(v) {
    var x = r0(n(v));
    return String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function pct(v) { return (Math.round(n(v) * 100) / 100); }

  /* ── 기본 상태 ──
     주 5일 8시간, 2026년 최저임금, 5인 이상 사업장 기준에서 출발 */
  function defaultState() {
    return {
      year: 2026,
      payType: 'hourly',
      hourlyWage: 10320,
      monthlyWage: 2156880,
      hoursPerDay: 8,
      daysPerWeek: 5,
      size5: true,
      breakMode: 'full',
      breakMinutes: 60,
      probation: false,
      probationMonths: 3,
      reductionPct: 10,
      contractOverYear: true,
      simpleLabor: false,
      attendance: true,
      weeklyHolidayPaid: true,
      employmentType: 'employee',
      tenureMonths: 12,
      contractDoc: 'delivered',
      overtimeHours: 0,
      nightHours: 0,
      holidayHours: 0,
      holidayOverHours: 0,
      fixedOT: 0,
      severanceSet: true,
      annualGiven: true,
      industrialRate: 1.47
    };
  }

  /* ── 업종별 프리셋 ──
     현장에서 자주 나오는 조합이라 그대로 눌러서 검산해 볼 수 있게 함 */
  var PRESETS = [
    {
      id: 'cvs-night',
      name: '편의점 야간 알바',
      tag: '주 24시간 · 5인 미만',
      note: '22시부터 06시까지 주 3일, 야간 가산수당이 붙는지 확인',
      state: {
        year: 2026, payType: 'hourly', hourlyWage: 10320, hoursPerDay: 8, daysPerWeek: 3,
        size5: false, breakMode: 'full', breakMinutes: 60, overtimeHours: 0,
        nightHours: 24, holidayHours: 0, holidayOverHours: 0, tenureMonths: 8,
        contractDoc: 'delivered', employmentType: 'employee', weeklyHolidayPaid: true,
        probation: false, contractOverYear: true, simpleLabor: false
      }
    },
    {
      id: 'cafe-split',
      name: '카페 주 18시간',
      tag: '6시간씩 3일 · 휴게 쪼개기',
      note: '하루 6시간이면 휴게 30분, 10분씩 세 번 나눠 주면 문제가 생김',
      state: {
        year: 2026, payType: 'hourly', hourlyWage: 10320, hoursPerDay: 6, daysPerWeek: 3,
        size5: false, breakMode: 'split', breakMinutes: 30, overtimeHours: 0,
        nightHours: 0, holidayHours: 0, holidayOverHours: 0, tenureMonths: 6,
        contractDoc: 'notDelivered', employmentType: 'employee', weeklyHolidayPaid: false,
        probation: false, contractOverYear: false, simpleLabor: false
      }
    },
    {
      id: 'restaurant-48',
      name: '5인 이상 음식점',
      tag: '주 48시간 · 연장 8시간',
      note: '연장·휴일 가산수당과 고정OT가 실제와 맞는지 검산',
      state: {
        year: 2026, payType: 'monthly', monthlyWage: 2600000, hourlyWage: 10320,
        hoursPerDay: 8, daysPerWeek: 6, size5: true, breakMode: 'full', breakMinutes: 60,
        overtimeHours: 8, nightHours: 0, holidayHours: 8, holidayOverHours: 0,
        tenureMonths: 30, contractDoc: 'delivered', employmentType: 'employee',
        weeklyHolidayPaid: true, probation: false, contractOverYear: true, simpleLabor: false,
        fixedOT: 200000, severanceSet: false, annualGiven: false
      }
    },
    {
      id: 'probation-6m',
      name: '수습 3개월 단기계약',
      tag: '6개월 계약 · 시급 9,300원',
      note: '1년 미만 계약은 수습이라도 최저임금을 깎을 수 없음',
      state: {
        year: 2026, payType: 'hourly', hourlyWage: 9300, hoursPerDay: 8, daysPerWeek: 5,
        size5: false, breakMode: 'full', breakMinutes: 60, probation: true,
        probationMonths: 3, reductionPct: 10, contractOverYear: false, simpleLabor: false,
        tenureMonths: 2, contractDoc: 'none', employmentType: 'freelancer',
        weeklyHolidayPaid: true, overtimeHours: 0, nightHours: 0, holidayHours: 0,
        holidayOverHours: 0, fixedOT: 0, severanceSet: true, annualGiven: true
      }
    }
  ];

  /* ── 기본 계산 ── */
  function weeklyHours(s) {
    return nonNeg(s.hoursPerDay) * nonNeg(s.daysPerWeek);
  }

  /* 주휴 1일분: 주 40시간 이상이면 8시간, 미만이면 비례 (주 15시간 미만은 대상 아님) */
  function holidayHoursOf(s) {
    var w = weeklyHours(s);
    if (w < 15) return 0;
    return w >= 40 ? 8 : (w * 8) / 40;
  }

  function holidayEligible(s) {
    return weeklyHours(s) >= 15 && !!s.attendance;
  }

  /* 법정 휴게시간: 4시간 이상 30분, 8시간 이상 1시간, 8시간을 넘는 4시간마다 30분 추가 */
  function requiredBreak(hours) {
    var h = nonNeg(hours);
    if (h < 4) return 0;
    if (h < 8) return 30;
    return 60 + Math.floor((h - 8) / 4) * 30;
  }

  /* 수습 감액 요건: 1년 이상 계약 + 3개월 이내 + 단순노무직 아님 + 10% 이내 */
  function reductionValid(s) {
    if (!s.probation) return false;
    var months = nonNeg(s.probationMonths, 3);
    var rate = nonNeg(s.reductionPct, 10);
    return !!s.contractOverYear && !s.simpleLabor && months > 0 && months <= 3 && rate > 0 && rate <= 10;
  }

  function reductionReasons(s) {
    var out = [];
    if (!s.probation) return out;
    if (!s.contractOverYear) out.push('계약기간이 1년 미만이면 수습 감액 자체가 안 됩니다');
    if (s.simpleLabor) out.push('단순노무직은 수습이라도 최저임금을 깎을 수 없습니다');
    if (nonNeg(s.probationMonths, 3) > 3) out.push('감액은 수습 3개월까지만 가능합니다');
    if (nonNeg(s.reductionPct, 10) > 10) out.push('감액은 최저임금의 10%까지만 가능합니다');
    return out;
  }

  /* ── 4대보험 ── */
  function insurance(gross, year, industrialRate) {
    var r = RATES[year] || RATES[2026];
    var pensionBase = Math.min(Math.max(n(gross), r.pensionMin), r.pensionMax);
    var pension = (pensionBase * r.pension) / 2;
    var health = (n(gross) * r.health) / 2;
    var ltc = health * r.ltcOfHealth;
    var emp = (n(gross) * r.employment) / 2;
    var worker = pension + health + ltc + emp;
    var industrial = (n(gross) * (nonNeg(industrialRate, 1.47) / 100));
    var employer = worker + (n(gross) * r.stability) + industrial + (n(gross) * r.wageClaim);
    return {
      worker: r0(worker), employer: r0(employer),
      pension: r0(pension), health: r0(health), ltc: r0(ltc), emp: r0(emp),
      industrial: r0(industrial), stability: r0(n(gross) * r.stability),
      wageClaim: r0(n(gross) * r.wageClaim)
    };
  }

  /* ── 메인 계산 ──
     모든 금액은 한 달 기준, 퇴직금만 누적 기준으로 따로 표시 */
  function compute(s) {
    s = Object.assign(defaultState(), s || {});
    var year = s.year === 2025 ? 2025 : 2026;
    var minWage = MIN_WAGE[year];
    var minMonthly = MIN_WAGE_MONTH[year];
    var wh = weeklyHours(s);
    var holH = holidayHoursOf(s);
    var eligible = holidayEligible(s);
    /* 월 환산 시간은 정수로 맞춤. 주 40시간이면 174 + 35 = 209시간으로 최저임금 고시와 같아짐 */
    var monthHours = r0(wh * MONTH_WEEKS);
    var monthHolHours = eligible ? r0(holH * MONTH_WEEKS) : 0;
    var totalMonthHours = monthHours + (s.weeklyHolidayPaid ? monthHolHours : 0);

    /* 시급 또는 월급에서 기준 시급을 뽑아 냄. 월급은 주휴 포함으로 보고 역산 */
    var hourlyStated;
    if (s.payType === 'monthly') {
      var denom = s.weeklyHolidayPaid ? totalMonthHours : monthHours;
      hourlyStated = denom > 0 ? nonNeg(s.monthlyWage) / denom : 0;
    } else {
      hourlyStated = nonNeg(s.hourlyWage);
    }

    var validReduction = reductionValid(s);
    var reductionRate = s.probation ? nonNeg(s.reductionPct, 10) / 100 : 0;
    var hourlyApplied = hourlyStated * (1 - reductionRate);

    /* 기본급과 주휴수당 (수습 감액 반영) */
    var basePay = hourlyApplied * monthHours;
    var weeklyHolidayPay = (eligible && s.weeklyHolidayPaid) ? hourlyApplied * monthHolHours : 0;

    /* 월급 입력이면 지급액 합계가 입력한 월급과 맞도록 기본급에서 미세 조정 */
    if (s.payType === 'monthly' && nonNeg(s.monthlyWage) > 0) {
      basePay = nonNeg(s.monthlyWage) - weeklyHolidayPay;
      if (basePay < 0) { weeklyHolidayPay = nonNeg(s.monthlyWage); basePay = 0; }
    }

    /* 가산수당: 5인 이상 사업장에만 법정 가산 의무가 있음 */
    var premium = !!s.size5;
    var overtimeRate = premium ? 1.5 : 1.0;
    var overtimePay = nonNeg(s.overtimeHours) * MONTH_WEEKS * hourlyApplied * overtimeRate;
    var nightPay = premium ? nonNeg(s.nightHours) * MONTH_WEEKS * hourlyApplied * 0.5 : 0;
    var holidayWorkPay = (nonNeg(s.holidayHours) * (premium ? 1.5 : 1.0)
      + nonNeg(s.holidayOverHours) * (premium ? 2.0 : 1.0)) * MONTH_WEEKS * hourlyApplied;

    /* 고정OT는 월급에 이미 들어 있는 연장수당으로 보고 부족분만 더함 */
    var fixedOT = nonNeg(s.fixedOT);
    var overtimeRequired = overtimePay;
    var extraOT = Math.max(0, overtimeRequired - fixedOT);
    var overtimeGap = Math.max(0, fixedOT - overtimeRequired);

    var gross = basePay + weeklyHolidayPay + extraOT + nightPay + holidayWorkPay;

    /* 4대보험과 3.3% */
    var ins = insurance(gross, year, s.industrialRate);
    var employeeDeduction = ins.worker;
    var netEmployee = gross - employeeDeduction;
    var freelancerTax = r0(gross * 0.033);
    var netFreelancer = gross - freelancerTax;

    /* 퇴직금: 1년 이상 + 주 15시간 이상이면 한 달치 급여의 1/12씩 쌓임 */
    var severanceEligible = nonNeg(s.tenureMonths) >= 12 && wh >= 15;
    var severanceMonthly = severanceEligible ? gross / 12 : 0;
    var severanceTotal = severanceEligible ? gross * (nonNeg(s.tenureMonths) / 12) : 0;

    /* 연차: 5인 이상 사업장, 1년 미만은 1개월 개근당 1일(최대 11일), 이후 15일부터 2년마다 1일 가산 */
    var annualDays = 0;
    var years = Math.floor(nonNeg(s.tenureMonths) / 12);
    if (premium) {
      if (nonNeg(s.tenureMonths) < 12) annualDays = Math.min(11, Math.floor(nonNeg(s.tenureMonths)));
      else annualDays = Math.min(25, 15 + Math.floor((years - 1) / 2));
    }
    var dailyWage = hourlyApplied * nonNeg(s.hoursPerDay);
    var annualAllowance = annualDays * dailyWage;

    /* 사업주 총부담 = 급여 + 사업주 보험료 + 퇴직금 적립 */
    var employerTotal = gross + ins.employer + severanceMonthly;

    var result = {
      version: VERSION,
      year: year,
      minWage: minWage,
      minMonthly: minMonthly,
      weeklyHours: wh,
      holidayHours: holH,
      holidayEligible: eligible,
      monthlyHours: monthHours,
      monthlyHolidayHours: monthHolHours,
      totalMonthHours: totalMonthHours,
      hourlyStated: hourlyStated,
      hourlyApplied: hourlyApplied,
      reductionRate: reductionRate,
      reductionValid: validReduction,
      reductionReasons: reductionReasons(s),
      basePay: r0(basePay),
      weeklyHolidayPay: r0(weeklyHolidayPay),
      overtimePay: r0(overtimePay),
      overtimeRequired: r0(overtimeRequired),
      overtimeGap: r0(overtimeGap),
      extraOT: r0(extraOT),
      nightPay: r0(nightPay),
      holidayWorkPay: r0(holidayWorkPay),
      fixedOT: r0(fixedOT),
      gross: r0(gross),
      insurance: ins,
      employeeDeduction: employeeDeduction,
      netEmployee: r0(netEmployee),
      freelancerTax: freelancerTax,
      netFreelancer: r0(netFreelancer),
      severanceEligible: severanceEligible,
      severanceMonthly: r0(severanceMonthly),
      severanceTotal: r0(severanceTotal),
      annualDays: annualDays,
      dailyWage: r0(dailyWage),
      annualAllowance: r0(annualAllowance),
      employerTotal: r0(employerTotal),
      requiredBreak: requiredBreak(s.hoursPerDay),
      breakGiven: s.breakMode === 'none' ? 0 : nonNeg(s.breakMinutes)
    };
    result.risk = diagnose(s, result);
    return result;
  }

  /* ── 리스크 진단 ──
     각 항목에 신호등, 법적 근거, 예상 금액, 해결 방법을 붙임 */
  function diagnose(s, c) {
    s = Object.assign(defaultState(), s || {});
    c = c || compute(s);
    var items = [];
    var year = c.year;

    function add(id, level, title, finding, law, amount, amountNote, penalty, fix, weight) {
      items.push({
        id: id, level: level, title: title, finding: finding, law: law,
        amount: r0(amount || 0), amountNote: amountNote || '월',
        penalty: penalty || '', fix: fix || '', weight: weight || 0
      });
    }

    /* 1) 최저임금 — 수습 감액이 적법하면 최저임금의 90%까지 허용 */
    var floorWage = c.reductionValid ? c.minWage * 0.9 : c.minWage;
    var shortfall = floorWage - c.hourlyApplied;
    if (shortfall > 0.5) {
      add('minwage', 'high', '최저임금 미달',
        '적용 시급 ' + fmt(c.hourlyApplied) + '원은 ' + year + '년 최저임금 ' + fmt(c.minWage)
          + '원' + (c.reductionValid ? '의 수습 감액 하한 ' : '') + '보다 ' + fmt(shortfall) + '원 낮습니다',
        '최저임금법 제6조·제28조',
        shortfall * c.totalMonthHours, '월',
        '3년 이하 징역 또는 2,000만원 이하 벌금',
        '시급을 최저임금 이상으로 올리고 그동안의 차액을 소급 지급하세요', 30);
    } else {
      add('minwage', 'ok', '최저임금 이상',
        '적용 시급 ' + fmt(c.hourlyApplied) + '원은 ' + year + '년 최저임금 ' + fmt(c.minWage) + '원을 넘습니다',
        '최저임금법 제6조', 0, '월', '', '', 0);
    }

    /* 2) 주휴수당 */
    if (c.holidayEligible && !s.weeklyHolidayPaid) {
      add('weekly_holiday', 'high', '주휴수당 미지급',
        '주 ' + c.weeklyHours + '시간 근무하고 개근했으니 주휴 ' + (Math.round(c.holidayHours * 10) / 10)
          + '시간분을 더 줘야 합니다',
        '근로기준법 제55조·제18조, 같은 법 시행령 제30조',
        c.hourlyApplied * c.monthlyHolidayHours, '월',
        '3년 이하 징역 또는 3,000만원 이하 벌금',
        '주휴수당을 따로 지급하거나 월급에 포함해 계약서에 적으세요', 18);
    } else if (c.holidayEligible) {
      add('weekly_holiday', 'ok', '주휴수당 반영됨',
        '주 ' + c.weeklyHours + '시간 기준 주휴 ' + (Math.round(c.holidayHours * 10) / 10) + '시간분이 계산에 들어 있습니다',
        '근로기준법 제55조', 0, '월', '', '', 0);
    } else {
      add('weekly_holiday', 'low', '주휴수당 대상 아님',
        '주 ' + c.weeklyHours + '시간은 15시간 미만이라 주휴수당 의무가 없습니다'
          + (s.attendance ? '' : ' (소정근로일 미개근도 확인)'),
        '근로기준법 제18조', 0, '월', '',
        '주 15시간 이상으로 늘리면 주휴수당이 붙습니다', 0);
    }

    /* 3) 수습 감액 */
    if (s.probation && c.reductionReasons.length) {
      add('probation', 'high', '수습 감액 오적용',
        c.reductionReasons.join(' · ') + ' · 지금 ' + fmt(c.hourlyStated) + '원을 '
          + fmt(c.hourlyApplied) + '원으로 깎아 적용 중입니다',
        '최저임금법 제5조, 같은 법 시행령 제3조·별표 1',
        Math.max(0, c.hourlyStated - c.hourlyApplied) * c.totalMonthHours, '월',
        '3년 이하 징역 또는 2,000만원 이하 벌금',
        '감액을 거두고 최저임금 이상으로 다시 계산해 지급하세요', 15);
    } else if (s.probation && c.reductionValid) {
      add('probation', 'ok', '수습 감액 요건 충족',
        '1년 이상 계약 · 수습 ' + s.probationMonths + '개월 · ' + s.reductionPct + '% 감액으로 요건 안에 있습니다',
        '최저임금법 시행령 제3조', 0, '월', '',
        '수습 3개월이 지나면 감액을 바로 해제하세요', 0);
    }

    /* 4) 휴게시간 */
    if (s.breakMode === 'none' || c.breakGiven < c.requiredBreak) {
      add('break', 'high', '휴게시간 위반',
        '하루 ' + s.hoursPerDay + '시간 근무면 ' + c.requiredBreak + '분 이상 줘야 하는데 '
          + (s.breakMode === 'none' ? '휴게를 아예 주지 않았습니다' : c.breakGiven + '분만 주고 있습니다'),
        '근로기준법 제54조', 0, '월',
        '2년 이하 징역 또는 2,000만원 이하 벌금',
        '근로시간 도중에 ' + c.requiredBreak + '분을 끊어서 부여하고 근무표에 남기세요', 15);
    } else if (s.breakMode === 'split') {
      add('break', 'mid', '휴게시간 쪼개기',
        '10분씩 나눠 주면 4시간당 30분을 연속으로 준 것으로 보기 어렵습니다 · 지금 ' + c.breakGiven + '분',
        '근로기준법 제54조', 0, '월',
        '2년 이하 징역 또는 2,000만원 이하 벌금',
        '30분 이상 한 번에 쉬게 하고, 나눠야 하면 최소 30분 단위로 나누세요', 6);
    } else {
      add('break', 'ok', '휴게시간 충족',
        '하루 ' + s.hoursPerDay + '시간에 ' + c.breakGiven + '분 휴게로 법정 기준 ' + c.requiredBreak + '분을 넘습니다',
        '근로기준법 제54조', 0, '월', '', '', 0);
    }

    /* 5) 근로계약서 */
    if (s.contractDoc === 'none') {
      add('contract', 'high', '근로계약서 미작성',
        '서면으로 근로계약서를 쓰지 않았습니다 · 임금·근로시간·휴게 등을 반드시 적어야 합니다',
        '근로기준법 제17조·제114조', 0, '월',
        '500만원 이하 벌금',
        '근무 시작 전에 서면 계약서를 쓰고 사본을 근로자에게 주세요', 14);
    } else if (s.contractDoc === 'notDelivered') {
      add('contract', 'mid', '근로계약서 미교부',
        '계약서는 썼지만 근로자에게 사본을 주지 않았습니다',
        '근로기준법 제17조·제114조', 0, '월',
        '500만원 이하 벌금',
        '근로자가 요구하면 즉시 교부하고, 교부 사실을 남기세요', 7);
    } else {
      add('contract', 'ok', '근로계약서 작성·교부',
        '서면 계약서를 쓰고 사본도 건넸습니다',
        '근로기준법 제17조', 0, '월', '', '', 0);
    }

    /* 6) 3.3% 위장 프리랜서 */
    if (s.employmentType === 'freelancer') {
      var expose = c.insurance.employer + c.severanceMonthly + c.annualAllowance / 12;
      add('misclass', 'high', '3.3% 위장 프리랜서',
        '정해진 시간에 출근하고 사업주의 지시를 받는다면 근로자로 봅니다 · 3.3%로 처리하면 4대보험·퇴직금·연차가 빠집니다',
        '근로기준법 제2조, 근로자퇴직급여 보장법, 사회보험법',
        expose, '월',
        '4대보험 소급 가입과 체불 임금 지급 명령',
        '출퇴근·업무 지시가 있다면 4대보험 취득 신고하고 근로계약서를 다시 쓰세요', 16);
    } else {
      add('misclass', 'ok', '근로자로 신고됨',
        '4대보험 근로자로 처리하고 있어 근로자성 문제가 없습니다',
        '근로기준법 제2조', 0, '월', '', '', 0);
    }

    /* 7) 퇴직금 */
    if (c.severanceEligible && !s.severanceSet) {
      add('severance', 'high', '퇴직금 미적립',
        s.tenureMonths + '개월 근속이면 퇴직금 ' + fmt(c.severanceTotal) + '원이 쌓여야 합니다',
        '근로자퇴직급여 보장법 제4조·제8조', c.severanceTotal, '누적',
        '3년 이하 징역 또는 3,000만원 이하 벌금',
        '월 급여의 1/12 이상을 적립하거나 퇴직연금에 납입하세요', 10);
    } else if (c.severanceEligible) {
      add('severance', 'ok', '퇴직금 적립 중',
        '한 달에 ' + fmt(c.severanceMonthly) + '원씩, ' + s.tenureMonths + '개월이면 ' + fmt(c.severanceTotal) + '원입니다',
        '근로자퇴직급여 보장법 제4조', 0, '월', '', '', 0);
    } else {
      add('severance', 'low', '퇴직금 대상 아님',
        '1년 미만이거나 주 15시간 미만이면 퇴직금 의무가 없습니다',
        '근로자퇴직급여 보장법 제4조', 0, '월', '', '', 0);
    }

    /* 8) 연차수당 */
    if (s.size5 && !s.annualGiven && c.annualDays > 0) {
      add('annual', 'mid', '연차수당 누락',
        '연차 ' + c.annualDays + '일이 발생했는데 수당이나 휴가가 없습니다',
        '근로기준법 제60조·제62조', c.annualAllowance, '연',
        '2년 이하 징역 또는 2,000만원 이하 벌금',
        '연차를 쓰게 하거나 미사용분을 수당으로 지급하세요', 8);
    } else if (s.size5 && c.annualDays > 0) {
      add('annual', 'ok', '연차 반영됨',
        c.annualDays + '일분 ' + fmt(c.annualAllowance) + '원이 발생합니다',
        '근로기준법 제60조', 0, '연', '', '', 0);
    } else if (!s.size5) {
      add('annual', 'low', '연차 의무 없음',
        '5인 미만 사업장은 연차유급휴가 규정이 적용되지 않습니다',
        '근로기준법 제11조', 0, '연', '', '', 0);
    }

    /* 9) 연장근로 한도 */
    if (s.size5 && nonNeg(s.overtimeHours) > 12) {
      add('overtime_limit', 'mid', '연장근로 한도 초과',
        '주 ' + s.overtimeHours + '시간 연장은 법정 한도 12시간을 넘습니다',
        '근로기준법 제53조', 0, '월',
        '2년 이하 징역 또는 2,000만원 이하 벌금',
        '주 12시간 안으로 줄이거나 근로자 대표와 서면 합의하세요', 6);
    }

    /* 10) 고정OT 역산 */
    if (nonNeg(s.fixedOT) > 0 && c.fixedOT < c.overtimeRequired) {
      add('fixed_ot', 'mid', '고정OT 미달',
        '고정OT ' + fmt(s.fixedOT) + '원인데 실제 연장수당은 ' + fmt(c.overtimeRequired) + '원입니다',
        '근로기준법 제56조, 대법원 2023다216777',
        c.overtimeRequired - c.fixedOT, '월',
        '3년 이하 징역 또는 3,000만원 이하 벌금',
        '부족분을 더 주거나 연장시간을 줄이고, 고정OT는 실제 시간과 맞춰 다시 정하세요', 8);
    } else if (nonNeg(s.fixedOT) > 0) {
      add('fixed_ot', 'ok', '고정OT 충분',
        '고정OT ' + fmt(s.fixedOT) + '원이 실제 연장수당 ' + fmt(c.overtimeRequired) + '원을 덮습니다',
        '근로기준법 제56조', 0, '월', '', '', 0);
    }

    /* 11) 주 40시간 초과 안내 (5인 이상) */
    if (s.size5 && c.weeklyHours > 40 && nonNeg(s.overtimeHours) === 0) {
      add('over40', 'low', '주 40시간 초과 근무',
        '주 ' + c.weeklyHours + '시간이면 40시간을 넘는 ' + (Math.round((c.weeklyHours - 40) * 10) / 10)
          + '시간은 연장근로입니다 · 연장 시간을 넣으면 가산수당까지 계산합니다',
        '근로기준법 제56조', 0, '월', '',
        '연장 시간을 따로 적고 수당이 지급되는지 확인하세요', 0);
    }

    /* 12) 5인 미만 안내 */
    if (!s.size5) {
      add('size5_under', 'low', '5인 미만 가산수당 없음',
        '연장·야간·휴일 가산수당 의무는 없지만 최저임금·주휴수당·퇴직금은 그대로 적용됩니다',
        '근로기준법 제11조·제56조', 0, '월', '',
        '가산은 없어도 근무시간은 그대로 기록해 두세요', 0);
    }

    /* 점수: 위험 항목 가중치를 빼서 100점 만점으로 */
    var deduct = 0;
    items.forEach(function (it) {
      if (it.level === 'high' || it.level === 'mid') deduct += it.weight;
    });
    var score = Math.max(0, Math.min(100, 100 - deduct));
    var level = score >= 80 ? 'safe' : score >= 55 ? 'watch' : 'danger';
    var counts = { high: 0, mid: 0, low: 0, ok: 0 };
    items.forEach(function (it) { counts[it.level] = (counts[it.level] || 0) + 1; });

    return {
      score: score, level: level, counts: counts, items: items,
      caught: items.filter(function (it) { return it.level === 'high' || it.level === 'mid'; })
    };
  }

  /* ── 내보내기 ── */
  function toCsv(s, c) {
    c = c || compute(s);
    var rows = [['구분', '항목', '금액(원)', '비고']];
    rows.push(['지급', '기본급', c.basePay, '']);
    rows.push(['지급', '주휴수당', c.weeklyHolidayPay, c.holidayEligible ? '주 ' + c.holidayHours + '시간분' : '대상 아님']);
    rows.push(['지급', '연장수당', c.extraOT, '고정OT ' + c.fixedOT + '원 차감 후']);
    rows.push(['지급', '야간수당', c.nightPay, '22시~06시 가산']);
    rows.push(['지급', '휴일수당', c.holidayWorkPay, '']);
    rows.push(['합계', '세전 급여', c.gross, c.year + '년 기준']);
    rows.push(['공제', '4대보험 근로자분', c.employeeDeduction, '']);
    rows.push(['합계', '실수령(4대보험)', c.netEmployee, '소득세 제외']);
    rows.push(['참고', '3.3% 공제', c.freelancerTax, '사업소득세 3% + 지방소득세 0.3%']);
    rows.push(['합계', '실수령(3.3%)', c.netFreelancer, '소득세 제외']);
    rows.push(['사업주', '4대보험 사업주분', c.insurance.employer, '']);
    rows.push(['사업주', '퇴직금 적립', c.severanceMonthly, '월 기준']);
    rows.push(['사업주', '총부담', c.employerTotal, '급여+보험+퇴직금']);
    rows.push(['리스크', '점수', c.risk.score, c.risk.level]);
    c.risk.caught.forEach(function (it) {
      rows.push(['리스크', it.title, it.amount, it.amountNote + ' · ' + it.law]);
    });
    return rows.map(function (r) {
      return r.map(function (v) {
        var t = String(v == null ? '' : v);
        return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
      }).join(',');
    }).join('\n');
  }

  function toJson(s, c) {
    return JSON.stringify({ app: 'AlbaPay Guard', version: VERSION, savedAt: new Date().toISOString(), state: s, result: c }, null, 2);
  }

  return {
    VERSION: VERSION,
    MONTH_WEEKS: MONTH_WEEKS,
    MIN_WAGE: MIN_WAGE,
    MIN_WAGE_MONTH: MIN_WAGE_MONTH,
    RATES: RATES,
    PRESETS: PRESETS,
    defaultState: defaultState,
    compute: compute,
    diagnose: diagnose,
    insurance: insurance,
    weeklyHours: weeklyHours,
    holidayHoursOf: holidayHoursOf,
    holidayEligible: holidayEligible,
    requiredBreak: requiredBreak,
    reductionValid: reductionValid,
    reductionReasons: reductionReasons,
    toCsv: toCsv,
    toJson: toJson,
    fmt: fmt,
    pct: pct
  };
});
