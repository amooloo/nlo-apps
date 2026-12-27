// Fixed references chosen by the practice: the staff-meeting goals from Month-End Numbers.
window.NLO_GOALS = { conversion: 75, sameDay: 15, collection: 95, noAppointment: 7, overTime: 18 };
window.NLO_COLLECTION_GOAL = window.NLO_GOALS.collection;

dash.calc('monthly', {
  inputs: ['pm', 'contracts'],
  title: 'Monthly figures with derived measures',
  description: 'Each Practice Monitor month, with net production, active patients and total past due added. Starts are the new treatment contracts on the Transaction Summary for that month. A month with no Transaction Summary figures yet falls back to the Practice Monitor count and is flagged.',
  fn: (practiceMonitor, contracts) => {
    const list = (Array.isArray(contracts) ? contracts : (contracts && contracts.rows) || []);
    const byMonth = new Map(list.map((r) => [r.year + ' ' + r.month, r]));
    return (Array.isArray(practiceMonitor) ? practiceMonitor : (practiceMonitor && practiceMonitor.rows) || []).map((r) => {
      const c = byMonth.get(+r.year + ' ' + r.month) || null;
      return {
        label: r.label, year: +r.year, month: r.month, asOf: r.asOf, partial: +r.partial || 0,
        netProduction: +r.adjProduction, collections: +r.collections, grossCharges: +r.production,
        exams: +r.npExams, edgeStarts: +r.startsTotal, noContracts: c ? 0 : 1,
        starts: c ? +c.contracts : +r.startsTotal,
        phase1Starts: c ? +c.phase1 : +r.phase1, phase2Starts: c ? +c.phase2 : +r.phase2,
        limitedStarts: c ? +c.limited : +r.limited, fullStarts: c ? +c.full : +r.fullTx, otherStarts: c ? +c.other : 0,
        contractAmount: c ? +c.contractAmount : null,
        adjustments: c ? +c.adjustments : null, badDebt: c ? +c.badDebt : null, writeOff: c ? +c.writeOff : null,
        courtesy: c ? +c.courtesy : null, ended: c ? +c.ended : null, discounts: c ? +c.discounts : null,
        changed: c ? +c.changed : null, otherAdj: c ? +c.otherAdj : null,
        debonds: +r.fullDebonds,
        phase1Patients: +r.ptPhase1, phase2Patients: +r.ptPhase2, fullPatients: +r.ptFull,
        active: +r.ptPhase1 + +r.ptPhase2 + +r.ptFull,
        pd30: +r.pd30, pd60: +r.pd60, pd90: +r.pd90, pd120: +r.pd120,
        pastDue: +r.pd30 + +r.pd60 + +r.pd90 + +r.pd120, balance: +r.balance
      };
    });
  }
});

dash.calc('period', {
  inputs: ['monthly'],
  title: 'The period picked at the top of the page',
  description: 'Marks which months belong to the period picked (one month or one year chosen from the list, the latest quarter or the last 12 months) and which belong to the same period one year earlier.',
  fn: (monthly) => {
    if (!monthly || !monthly.length) return [];
    const picked = dash.params() || {};
    const view = picked.view || 'year';
    const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const rows = monthly.map((r, i) => { const mi = SHORT.indexOf(r.month); return { ...r, i, mi, key: r.year + '-' + String(mi + 1).padStart(2, '0') }; });
    const yearRows = view === 'year' ? rows.filter((r) => String(r.year) === String(picked.year)) : [];
    const last = (view === 'month' && rows.find((r) => r.key === picked.month)) || (yearRows.length ? yearRows[yearRows.length - 1] : rows[rows.length - 1]);
    const quarter = (r) => Math.floor(r.mi / 3);
    const inPeriod = (r) => (view === 'month' ? r.i === last.i
      : view === 'quarter' ? r.year === last.year && quarter(r) === quarter(last)
      : view === '12m' ? r.i > last.i - 12
      : r.year === last.year);
    const yearBefore = new Set(rows.filter(inPeriod).map((r) => (r.year - 1) + '-' + r.mi));
    const q = 'Q' + (quarter(last) + 1);
    const periodLabel = view === 'month' ? FULL[last.mi] + ' ' + last.year : view === 'quarter' ? q + ' ' + last.year : view === '12m' ? 'the last 12 months' : String(last.year);
    const prevLabel = view === 'month' ? FULL[last.mi] + ' ' + (last.year - 1) : view === 'quarter' ? q + ' ' + (last.year - 1) : view === '12m' ? 'the 12 months before' : String(last.year - 1);
    return rows.map((r) => ({ ...r, monthName: FULL[r.mi], view, periodLabel, prevLabel, inPeriod: inPeriod(r) ? 1 : 0, inPrev: yearBefore.has(r.year + '-' + r.mi) ? 1 : 0 }));
  }
});

dash.calc('recent', {
  inputs: ['period'],
  title: 'The last 24 months',
  description: 'The 24 latest Practice Monitor months, for the charts, or every month when an older month is picked. The months of the period picked are flagged so the charts can shade them.',
  fn: (period) => {
    const rows = period || [], first = rows.findIndex((r) => r.inPeriod === 1);
    return first >= 0 && first < rows.length - 24 ? rows : rows.slice(-24);
  }
});

dash.calc('kpi', {
  inputs: ['period'],
  title: 'Headline figures: the period picked against a year earlier',
  description: 'Totals, rates and changes for the period picked, compared with the same months one year earlier. Starts are new treatment contracts from the Transaction Summary. Conversion is starts, not counting Phase 2, divided by new patient exams, as in Month-End Numbers.',
  fn: (period) => {
    if (!period || !period.length) return [];
    const cur = period.filter((r) => r.inPeriod === 1), prev = period.filter((r) => r.inPrev === 1);
    if (!cur.length) return [];
    const sum = (rows, key) => d3.sum(rows, (r) => r[key]);
    const round1 = (v) => (v == null || !isFinite(v) ? null : Math.round(v * 10) / 10);
    const change = (now, before) => (before ? round1((now - before) / before * 100) : null);
    const share = (part, whole) => (whole ? round1(part / whole * 100) : null);
    const last = cur[cur.length - 1], lastPrev = prev.length ? prev[prev.length - 1] : null;
    const netProd = sum(cur, 'netProduction'), netProdPrev = sum(prev, 'netProduction');
    const coll = sum(cur, 'collections'), collPrev = sum(prev, 'collections');
    const exams = sum(cur, 'exams'), examsPrev = sum(prev, 'exams');
    const starts = sum(cur, 'starts'), startsPrev = sum(prev, 'starts');
    const collRate = share(coll, netProd);
    return [{
      view: last.view, periodLabel: last.periodLabel, prevLabel: last.prevLabel,
      prevPoint: lastPrev ? lastPrev.monthName + ' ' + lastPrev.year : null, asOf: last.asOf, partial: last.partial,
      netProd, netProdPrev, netProdChg: change(netProd, netProdPrev),
      coll, collPrev, collChg: change(coll, collPrev),
      collRate, collRatePrev: share(collPrev, netProdPrev),
      collRateGap: collRate == null ? null : round1(collRate - window.NLO_GOALS.collection),
      exams, examsPrev, examsChg: change(exams, examsPrev),
      starts, startsPrev, startsChg: change(starts, startsPrev),
      edgeStarts: sum(cur, 'edgeStarts'), monthsWithoutContracts: sum(cur, 'noContracts'),
      otherStarts: sum(cur, 'otherStarts'), otherStartsPrev: prev.length ? sum(prev, 'otherStarts') : null,
      avgContract: starts && !sum(cur, 'noContracts') ? Math.round(sum(cur, 'contractAmount') / starts) : null,
      avgContractPrev: startsPrev && !sum(prev, 'noContracts') ? Math.round(sum(prev, 'contractAmount') / startsPrev) : null,
      startsPerExam: share(starts, exams), startsPerExamPrev: share(startsPrev, examsPrev),
      conversion: share(starts - sum(cur, 'phase2Starts'), exams),
      active: last.active, activePrev: lastPrev ? lastPrev.active : null,
      activeChg: lastPrev ? last.active - lastPrev.active : null,
      fullStarts: sum(cur, 'fullStarts'), debonds: sum(cur, 'debonds'),
      fullStartsPrev: prev.length ? sum(prev, 'fullStarts') : null,
      phase1Starts: sum(cur, 'phase1Starts'), phase1StartsPrev: prev.length ? sum(prev, 'phase1Starts') : null,
      phase2Starts: sum(cur, 'phase2Starts'), phase2StartsPrev: prev.length ? sum(prev, 'phase2Starts') : null,
      limitedStarts: sum(cur, 'limitedStarts'), limitedStartsPrev: prev.length ? sum(prev, 'limitedStarts') : null,
      phase1Patients: last.phase1Patients, phase2Patients: last.phase2Patients, fullPatients: last.fullPatients,
      debondRatio: sum(cur, 'fullStarts') ? Math.round(sum(cur, 'debonds') / sum(cur, 'fullStarts') * 100) / 100 : null,
      debondRatioPrev: sum(prev, 'fullStarts') ? Math.round(sum(prev, 'debonds') / sum(prev, 'fullStarts') * 100) / 100 : null,
      pastDue: last.pastDue, pastDueShare: share(last.pastDue, last.balance), balance: last.balance,
      balancePrev: lastPrev ? lastPrev.balance : null, balanceChg: lastPrev ? last.balance - lastPrev.balance : null,
      pastDueChg: lastPrev ? change(last.pastDue, lastPrev.pastDue) : null
    }];
  }
});

dash.calc('tx', {
  inputs: ['counts', 'monthly'],
  title: 'Treatment time and follow-up counts',
  description: 'Counts read from Edge reports, with each one as a share of active patients in the latest Practice Monitor month.',
  fn: (counts, monthly) => {
    const all = Array.isArray(counts) ? counts : (counts && counts.rows) || [];
    const c = all[all.length - 1];
    if (!c || !monthly || !monthly.length) return [];
    const active = monthly[monthly.length - 1].active;
    const share = (part) => (active ? Math.round(part / active * 1000) / 10 : null);
    return [{
      asOf: c.asOf, active,
      pastTreatmentTime: +c.pastTreatmentTime, pastShare: share(+c.pastTreatmentTime),
      pastOver6Months: +c.pastOver6Months, pastOver12Months: +c.pastOver12Months,
      activeNoAppointment: +c.activeNoAppointment, noAppointmentShare: share(+c.activeNoAppointment),
      observationNoAppointment: +c.observationNoAppointment,
      sameDayStarts: +c.sameDayStarts, sameDayYear: +c.sameDayYear,
      sameDayPerMonth: +c.sameDayMonths ? Math.round(+c.sameDayStarts / +c.sameDayMonths * 10) / 10 : null
    }];
  }
});

dash.calc('txBefore', {
  inputs: ['counts'],
  title: 'The patient counts taken before the latest ones',
  description: 'The second-latest set of counts read from Edge, once there is more than one, so the latest can be compared with it.',
  fn: (counts) => {
    const all = Array.isArray(counts) ? counts : (counts && counts.rows) || [];
    if (all.length < 2) return [];
    const b = all[all.length - 2];
    return [{ asOf: b.asOf, pastTreatmentTime: +b.pastTreatmentTime, activeNoAppointment: +b.activeNoAppointment }];
  }
});

dash.calc('adjYears', {
  inputs: ['monthly'],
  title: 'Adjustments and write-offs by year',
  description: 'Charge adjustments from the Transaction Summary added up for each year, one row per kind. The share is adjustments divided by total charges before adjustments.',
  fn: (monthly) => {
    const rows = (monthly || []).filter((r) => r.adjustments != null);
    const years = Array.from(new Set(rows.map((r) => r.year))).sort();
    if (!years.length) return [];
    const total = (y, key) => Math.round(d3.sum(rows.filter((r) => r.year === y), (r) => r[key]));
    const kinds = [['adjustments', 'All adjustments', 'usdFull'], ['share', 'Share of charges', 'pct'], ['badDebt', 'Bad debt write-offs', 'usdFull'], ['writeOff', 'Other write-offs', 'usdFull'],
      ['courtesy', 'Professional courtesy', 'usdFull'], ['discounts', 'Discounts', 'usdFull'], ['ended', 'Treatment ended early or transferred', 'usdFull'], ['changed', 'Changed plans and credits', 'usdFull'], ['otherAdj', 'Other', 'usdFull']];
    return kinds.map(([id, name, fmt]) => {
      const out = { id, name, fmt, years: years.join(' ') };
      years.forEach((y) => {
        if (id === 'share') { const gross = total(y, 'grossCharges'); out['y' + y] = gross ? Math.round(total(y, 'adjustments') / gross * 1000) / 10 : null; }
        else out['y' + y] = total(y, id);
      });
      return out;
    }).filter((r) => r.id !== 'otherAdj' || years.some((y) => r['y' + y]));
  }
});

dash.calc('trendMonths', {
  inputs: ['monthly'],
  title: 'One measure, month by month, for every year on file',
  description: 'The measure picked on the Trends tab for each month of each year. Rates are worked out from the two figures shown beside them.',
  fn: (monthly) => {
    const picked = (dash.params() || {}).measure;
    const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const MEASURES = {
      netProduction: { name: 'Net production', kind: 'sum', fmt: 'usd', num: (r) => r.netProduction },
      collections: { name: 'Collections', kind: 'sum', fmt: 'usd', num: (r) => r.collections },
      collRate: { name: 'Collection rate', kind: 'rate', fmt: 'pct', num: (r) => r.collections, den: (r) => r.netProduction },
      exams: { name: 'New patient exams', kind: 'sum', fmt: 'int', num: (r) => r.exams },
      starts: { name: 'New starts', kind: 'sum', fmt: 'int', num: (r) => r.starts },
      conversion: { name: 'Conversion', kind: 'rate', fmt: 'pct', num: (r) => r.starts - r.phase2Starts, den: (r) => r.exams },
      active: { name: 'Active patients', kind: 'point', fmt: 'int', num: (r) => r.active },
      pastDue: { name: 'Past due', kind: 'point', fmt: 'usd', num: (r) => r.pastDue },
      balance: { name: 'Accounts receivable balance', kind: 'point', fmt: 'usd', num: (r) => r.balance }
    };
    const id = MEASURES[picked] ? picked : 'netProduction', m = MEASURES[id];
    return (monthly || []).map((r) => {
      const num = m.num(r), den = m.den ? m.den(r) : null;
      return { measure: id, name: m.name, kind: m.kind, fmt: m.fmt, year: r.year, mi: SHORT.indexOf(r.month), month: r.month, label: r.label, partial: r.partial,
        num, den, value: m.kind === 'rate' ? (den ? Math.round(num / den * 1000) / 10 : null) : num };
    });
  }
});

dash.calc('trendTotals', {
  inputs: ['trendMonths'],
  title: 'The measure picked, by year',
  description: 'One figure for each year: a total for money and counts, the rate over the whole year for rates, and the last month for balances and patient counts. Each year is compared with the same months of the year before.',
  fn: (trendMonths) => {
    const rows = trendMonths || [];
    if (!rows.length) return [];
    const kind = rows[0].kind, fmt = rows[0].fmt;
    const valueOf = (list) => {
      if (!list.length) return null;
      if (kind === 'point') return list[list.length - 1].value;
      const num = d3.sum(list, (r) => r.num);
      if (kind === 'sum') return num;
      const den = d3.sum(list, (r) => r.den);
      return den ? Math.round(num / den * 1000) / 10 : null;
    };
    return Array.from(new Set(rows.map((r) => r.year))).sort().map((year) => {
      const mine = rows.filter((r) => r.year === year), months = new Set(mine.map((r) => r.mi));
      const value = valueOf(mine), was = valueOf(rows.filter((r) => r.year === year - 1 && months.has(r.mi)));
      const unfinished = mine.length < 12 || mine[mine.length - 1].partial === 1;
      return { label: unfinished ? year + ' so far' : String(year), year, value, fmt,
        change: value == null || was == null ? null : kind === 'rate' ? Math.round((value - was) * 10) / 10 : was ? Math.round((value - was) / was * 1000) / 10 : null,
        subFmt: kind === 'rate' ? 'deltaPts' : 'deltaPct' };
    }).reverse();
  }
});

dash.calc('goals', {
  inputs: ['kpi', 'tx'],
  title: 'Staff-meeting goals',
  description: 'The five Month-End Numbers goals with the current value of each. Conversion and collection rate use the period picked. The other three use counts read from Edge.',
  fn: (kpi, tx) => {
    const k = kpi && kpi[0], t = tx && tx[0];
    if (!k) return [];
    const G = window.NLO_GOALS;
    const rows = [
      { id: 'conversion', name: 'Conversion rate', value: k.conversion, unit: '%', goal: G.conversion, better: 'higher', basis: 'Starts, not counting Phase 2, for every 100 new patient exams in ' + k.periodLabel },
      { id: 'sameDay', name: 'Same-day starts a month', value: t ? t.sameDayPerMonth : null, unit: '', goal: G.sameDay, better: 'higher', basis: t ? t.sameDayStarts + ' same-day-start visits kept in ' + t.sameDayYear : '' },
      { id: 'collection', name: 'Collection rate', value: k.collRate, unit: '%', goal: G.collection, better: 'higher', basis: 'Collections as a share of net production in ' + k.periodLabel },
      { id: 'noAppointment', name: 'Active patients without an appointment', value: t ? t.noAppointmentShare : null, unit: '%', goal: G.noAppointment, better: 'lower', basis: t ? t.activeNoAppointment + ' of ' + t.active + ' active patients' : '' },
      { id: 'overTime', name: 'Active patients past treatment time', value: t ? t.pastShare : null, unit: '%', goal: G.overTime, better: 'lower', basis: t ? t.pastTreatmentTime + ' of ' + t.active + ' active patients' : '' }
    ];
    return rows.map((r) => ({
      ...r,
      gap: r.value == null ? null : Math.round((r.value - r.goal) * 10) / 10,
      met: r.value == null ? null : (r.better === 'higher' ? r.value >= r.goal : r.value <= r.goal) ? 1 : 0
    }));
  }
});

dash.calc('attention', {
  inputs: ['kpi', 'goals', 'tx'],
  title: 'What needs attention',
  description: 'One line for each staff-meeting goal that is not met, and one if accounts receivable grew by more than 5% over the comparison period. Each line is written from the figures it names.',
  fn: (kpi, goals, tx) => {
    const k = kpi && kpi[0], t = tx && tx[0];
    if (!k) return [];
    const usd = (v) => (Math.abs(v) >= 1e6 ? '$' + (v / 1e6).toFixed(2) + 'M' : '$' + Math.round(v / 1e3) + 'K');
    const out = [];
    (goals || []).filter((g) => g.met === 0).forEach((g) => {
      const tone = Math.abs(g.gap) / g.goal > 0.25 ? 'bad' : 'watch';
      if (g.id === 'collection') out.push({ id: g.id, tone, tab: 'money', title: 'Collection rate is ' + Math.abs(g.gap).toFixed(1) + ' points under goal', detail: g.value.toFixed(1) + '% of net production was collected in ' + k.periodLabel + '. The goal is ' + g.goal + '%.' });
      if (g.id === 'overTime' && t) out.push({ id: g.id, tone, tab: 'patients', title: t.pastTreatmentTime + ' active patients are past their treatment time', detail: 'That is ' + g.value.toFixed(1) + '% of active patients, against a goal of ' + g.goal + '% or less. ' + t.pastOver12Months + ' are more than a year over.' });
      if (g.id === 'sameDay' && t) out.push({ id: g.id, tone, tab: 'growth', title: 'Same-day starts average ' + g.value.toFixed(1) + ' a month', detail: 'The goal is ' + g.goal + ' a month. ' + t.sameDayStarts + ' were kept in ' + t.sameDayYear + '.' });
      if (g.id === 'conversion') out.push({ id: g.id, tone, tab: 'growth', title: 'Conversion is ' + g.value.toFixed(1) + '%', detail: 'The goal is ' + g.goal + '% of new patient exams turning into starts in ' + k.periodLabel + '.' });
      if (g.id === 'noAppointment' && t) out.push({ id: g.id, tone, tab: 'patients', title: t.activeNoAppointment + ' active patients have no appointment', detail: 'That is ' + g.value.toFixed(1) + '% of active patients, against a goal of ' + g.goal + '% or less.' });
    });
    if (k.balanceChg != null && k.balancePrev && k.balanceChg / k.balancePrev > 0.05) {
      out.push({ id: 'balance', tone: 'watch', tab: 'money', title: 'Accounts receivable grew ' + usd(k.balanceChg), detail: 'The balance is ' + usd(k.balance) + ', up from ' + usd(k.balancePrev) + ' in ' + k.prevPoint + '. Production is running ahead of collections.' });
    }
    return out;
  }
});

dash.calc('attentionAr', {
  inputs: ['ar'],
  title: 'Collections lines that need attention',
  description: 'One line for each delinquency rate in NLO A/R that is over its goal.',
  fn: (ar) => {
    const a = ar && ar[0];
    if (!a) return [];
    const usd = (v) => '$' + d3.format(',.0f')(v);
    const out = [];
    [['insurance', 'Insurance', a.insuranceDelinquencyPct, a.insuranceGoalPct, a.insurancePastDue, a.insuranceAccounts],
      ['patient', 'Patient', a.patientDelinquencyPct, a.patientGoalPct, a.patientPastDue, a.patientAccounts]].forEach(([id, name, rate, goal, total, accounts]) => {
      if (rate == null || goal == null || rate <= goal) return;
      out.push({ id, tone: rate > goal * 1.25 ? 'bad' : 'watch', tab: 'money', title: name + ' delinquency is ' + rate.toFixed(1) + '%', detail: 'The goal is ' + goal + '%. ' + usd(total) + ' is past due on ' + accounts + ' accounts.' });
    });
    return out;
  }
});

dash.calc('examStats', {
  inputs: ['exams', 'counts'],
  title: 'New patient exams followed to a start',
  description: 'Year totals from the exam-by-exam report: how many exams have started, the share for exams at least three months old, and the average treatment fee of those that started.',
  fn: (exams, counts) => {
    const rows = (Array.isArray(exams) ? exams : (exams && exams.rows) || []).map((r) => ({ exams: +r.exams, started: +r.started, feeTotal: +r.feeTotal, feeCount: +r.feeCount, year: +r.year }));
    const c = (Array.isArray(counts) ? counts : (counts && counts.rows) || [])[0];
    if (!rows.length) return [];
    const sum = (list, key) => d3.sum(list, (r) => r[key]);
    const mature = rows.slice(0, -3);
    const pct = (part, whole) => (whole ? Math.round(part / whole * 1000) / 10 : null);
    return [{
      year: rows[rows.length - 1].year, exams: sum(rows, 'exams'), started: sum(rows, 'started'),
      startedShare: pct(sum(rows, 'started'), sum(rows, 'exams')),
      matureShare: pct(sum(mature, 'started'), sum(mature, 'exams')),
      avgFee: sum(rows, 'feeCount') ? Math.round(sum(rows, 'feeTotal') / sum(rows, 'feeCount')) : null,
      medianDays: c ? +c.medianDaysExamToStart : null
    }];
  }
});

dash.calc('outcomeMix', {
  inputs: ['outcomes'],
  title: 'Where this year\'s exams stand',
  description: 'Each outcome group with its share of all exams.',
  fn: (outcomes) => {
    const rows = (Array.isArray(outcomes) ? outcomes : (outcomes && outcomes.rows) || []).map((r) => ({ outcome: r.outcome, count: +r.count }));
    const total = d3.sum(rows, (r) => r.count);
    return rows.sort((a, b) => b.count - a.count).map((r) => ({ ...r, share: total ? Math.round(r.count / total * 1000) / 10 : null }));
  }
});

dash.calc('refKinds', {
  inputs: ['referrals'],
  title: 'Starts by kind of referral',
  description: 'Starts added up by kind of referral source, each as a share of all patients who started.',
  fn: (referrals) => {
    const rows = (Array.isArray(referrals) ? referrals : (referrals && referrals.rows) || []).map((r) => ({ kind: r.kind, starts: +r.starts }));
    const total = d3.sum(rows, (r) => r.starts);
    const ids = { 'Dentists and doctors': 'professional', 'Patients and families': 'patient', 'Online and other': 'other', 'No source recorded': 'none' };
    return Object.keys(ids).map((kind) => {
      const of = rows.filter((r) => r.kind === kind), starts = d3.sum(of, (r) => r.starts);
      return { id: ids[kind], kind, starts, sources: of.length, share: total ? Math.round(starts / total * 1000) / 10 : null };
    });
  }
});

dash.calc('refTop', {
  inputs: ['referrals'],
  title: 'Top referral sources',
  description: 'The twelve sources with the most starts, each as a share of all patients who started.',
  fn: (referrals) => {
    const rows = (Array.isArray(referrals) ? referrals : (referrals && referrals.rows) || []).map((r) => ({ source: r.source, kind: r.kind, starts: +r.starts }));
    const total = d3.sum(rows, (r) => r.starts);
    return rows.filter((r) => r.kind !== 'No source recorded').sort((a, b) => b.starts - a.starts).slice(0, 12)
      .map((r) => ({ ...r, share: total ? Math.round(r.starts / total * 1000) / 10 : null }));
  }
});

dash.calc('mixActive', {
  inputs: ['caseMix'],
  title: 'Active patients by appliance',
  description: 'Patients in an active status on the latest count, grouped by appliance, with each group\'s share and the count from about a year earlier.',
  fn: (caseMix) => {
    const rows = (Array.isArray(caseMix) ? caseMix : (caseMix && caseMix.rows) || []).filter((r) => +r.active === 1);
    if (!rows.length) return [];
    const dates = Array.from(new Set(rows.map((r) => r.asOf))).sort();
    const latest = dates[dates.length - 1];
    const daysApart = (a, b) => Math.abs((new Date(a) - new Date(b)) / 864e5);
    const before = dates.slice(0, -1).sort((a, b) => Math.abs(daysApart(latest, a) - 365) - Math.abs(daysApart(latest, b) - 365))[0] || null;
    const sumOn = (date, group) => d3.sum(rows.filter((r) => r.asOf === date && (!group || r.group === group)), (r) => +r.patients);
    const pct = (part, whole) => (whole ? Math.round(part / whole * 1000) / 10 : null);
    const total = sumOn(latest), totalBefore = before ? sumOn(before) : null;
    return Array.from(new Set(rows.map((r) => r.group))).map((group) => {
      const patients = sumOn(latest, group), was = before ? sumOn(before, group) : null;
      return { appliance: group, patients, share: pct(patients, total), asOf: latest, before, patientsBefore: was, shareBefore: was == null ? null : pct(was, totalBefore), change: was == null ? null : patients - was, total, totalBefore };
    }).filter((r) => r.patients || r.patientsBefore).sort((a, b) => b.patients - a.patients);
  }
});

dash.calc('mixSummary', {
  inputs: ['mixActive'],
  title: 'Aligners against braces among active patients',
  description: 'Aligners add Next Level Aligners, Oliv and Invisalign. Braces add braces and InBrace. Each is a share of all active patients on the latest count and on the count about a year earlier.',
  fn: (mixActive) => {
    const rows = mixActive || [];
    if (!rows.length) return [];
    const pick = (names, key) => d3.sum(rows.filter((r) => names.includes(r.appliance)), (r) => +r[key] || 0);
    const pct = (part, whole) => (whole ? Math.round(part / whole * 1000) / 10 : null);
    const aligners = ['Next Level Aligners', 'Oliv aligners', 'Invisalign'], braces = ['Braces', 'InBrace'];
    const f = rows[0];
    return [{ asOf: f.asOf, before: f.before, total: f.total, totalBefore: f.totalBefore,
      aligners: pick(aligners, 'patients'), alignerShare: pct(pick(aligners, 'patients'), f.total), alignerShareBefore: f.before ? pct(pick(aligners, 'patientsBefore'), f.totalBefore) : null,
      braces: pick(braces, 'patients'), bracesShare: pct(pick(braces, 'patients'), f.total), bracesShareBefore: f.before ? pct(pick(braces, 'patientsBefore'), f.totalBefore) : null }];
  }
});

dash.calc('mixStarts', {
  inputs: ['caseStarts'],
  title: 'This year\'s starts by appliance',
  description: 'Patients examined this year who have started, grouped by the appliance in their current status, with each group\'s share and average treatment fee.',
  fn: (caseStarts) => {
    const rows = (Array.isArray(caseStarts) ? caseStarts : (caseStarts && caseStarts.rows) || []).map((r) => ({ appliance: r.appliance, starts: +r.starts, feeTotal: +r.feeTotal, feeCount: +r.feeCount }));
    const total = d3.sum(rows, (r) => r.starts);
    return rows.sort((a, b) => b.starts - a.starts).map((r) => ({ appliance: r.appliance, starts: r.starts, share: total ? Math.round(r.starts / total * 1000) / 10 : null, avgFee: r.feeCount ? Math.round(r.feeTotal / r.feeCount) : null }));
  }
});

dash.calc('pipeline', {
  inputs: ['caseMix'],
  title: 'Patients waiting to start',
  description: 'Patients in the Start Needed, Start Scheduled and Phase II Pending statuses on the latest count, with the count from about a year earlier.',
  fn: (caseMix) => {
    const rows = Array.isArray(caseMix) ? caseMix : (caseMix && caseMix.rows) || [];
    if (!rows.length) return [];
    const dates = Array.from(new Set(rows.map((r) => r.asOf))).sort();
    const latest = dates[dates.length - 1];
    const daysApart = (a, b) => Math.abs((new Date(a) - new Date(b)) / 864e5);
    const before = dates.slice(0, -1).sort((a, b) => Math.abs(daysApart(latest, a) - 365) - Math.abs(daysApart(latest, b) - 365))[0] || null;
    const on = (date, abbr) => { const r = rows.find((x) => x.asOf === date && x.abbr === abbr); return r ? +r.patients : null; };
    return [['needed', 'Start need'], ['scheduled', 'Start Sche'], ['phase2', 'PH II Pend']].map(([id, abbr]) => {
      const patients = on(latest, abbr), was = before ? on(before, abbr) : null;
      return { id, status: abbr, patients, patientsBefore: was, change: patients == null || was == null ? null : patients - was, asOf: latest, before };
    });
  }
});

dash.calc('qbScope', {
  inputs: ['qb', 'qbPrev', 'period'],
  title: 'QuickBooks rows for the period picked',
  description: 'Chooses which QuickBooks rows the Profit section shows: one month when a month is picked, last year when last year is picked, otherwise this year to date. It also adds the matching months a year earlier, for comparison.',
  fn: (qb, qbPrev, period) => {
    const thisYear = qb || [], lastYear = qbPrev || [];
    const pick = (period || []).filter((r) => r.inPeriod === 1);
    const view = pick.length ? pick[0].view : 'year';
    const monthsOf = (rows) => rows.filter((r) => r.kind === 'month');
    let rows = thisYear, monthLabel = null, scope = 'this year to date';
    if (view === 'month' && pick.length === 1) {
      const home = [thisYear, lastYear].find((set) => monthsOf(set).some((r) => r.label === pick[0].label));
      if (home) { rows = home; monthLabel = pick[0].label; scope = pick[0].monthName + ' ' + pick[0].year; }
    } else if (view === 'year' && pick.length && monthsOf(lastYear).length && +monthsOf(lastYear)[0].year === pick[0].year) {
      rows = lastYear; scope = String(pick[0].year);
    }
    const months = monthsOf(rows), earlier = rows === thisYear ? monthsOf(lastYear) : [];
    const matched = monthLabel ? earlier.filter((r) => r.month === pick[0].month) : earlier.slice(0, months.length);
    const prevScope = !matched.length ? null : monthLabel ? pick[0].monthName + ' ' + (pick[0].year - 1) : 'the same months of ' + matched[0].year;
    return rows.map((r) => ({ ...r, scope, monthLabel, prevScope }))
      .concat(matched.map((r) => ({ ...r, kind: 'earlier', scope, monthLabel, prevScope })));
  }
});

dash.calc('profit', {
  inputs: ['qbScope'],
  title: 'Profit and overhead',
  description: 'Totals from the QuickBooks Profit and Loss report for the period shown, with the change from the matching months a year earlier. Overhead is operating expenses as a share of income. Staff pay adds the Staff Compensation and Staff Benefits groups. Own pay waiting is an estimate: the doctor\'s salary, payroll tax and retirement booked so far, averaged by month, times the later months whose payroll is still in Payroll Clearing. The adjusted overhead takes that estimate out of operating expenses.',
  fn: (qbScope) => {
    const rows = qbScope || [];
    if (!rows.length) return [];
    const scope = rows[0].scope, monthLabel = rows[0].monthLabel, prevScope = rows[0].prevScope;
    const month = monthLabel ? rows.find((r) => r.kind === 'month' && r.label === monthLabel) : null;
    const total = (name) => { const r = rows.find((x) => x.kind === 'total' && x.name === name); return r ? +r.amount : null; };
    const income = month ? +month.income : total('Total Income');
    if (income == null) return [];
    const expenses = month ? +month.expenses : total('Total Expenses');
    const operatingIncome = month ? +month.operatingIncome : total('Net Operating Income');
    const netIncome = month ? +month.netIncome : total('Net Income');
    const round1 = (v) => Math.round(v * 10) / 10;
    const pct = (part) => (income && part != null ? round1(part / income * 100) : null);
    const group = (kind, test) => d3.sum(rows.filter((r) => (month ? r.kind === kind + 'Month' && r.label === month.label : r.kind === kind) && test.test(r.name)), (r) => +r.amount);
    const months = rows.filter((r) => r.kind === 'month');
    const byMonth = (kind, label) => d3.sum(rows.filter((r) => r.kind === kind && r.label === label), (r) => +r.amount);
    let lastPaid = -1;
    months.forEach((m, i) => { if (byMonth('doctorPayMonth', m.label) > 0) lastPaid = i; });
    const waiting = month || lastPaid < 0 ? [] : months.filter((m, i) => i > lastPaid && byMonth('clearingMonth', m.label) > 0);
    const ownPayBooked = d3.sum(rows.filter((r) => r.kind === 'doctorPay'), (r) => +r.amount);
    const ownPayWaiting = waiting.length ? Math.round(ownPayBooked / (lastPaid + 1) * waiting.length) : 0;
    const earlier = rows.filter((r) => r.kind === 'earlier');
    const before = (key) => (earlier.length ? d3.sum(earlier, (r) => +r[key]) : null);
    const change = (now, was) => (was ? round1((now - was) / Math.abs(was) * 100) : null);
    const incomePrev = before('income'), overheadPrev = incomePrev ? round1(before('expenses') / incomePrev * 100) : null;
    return [{
      scope, prevScope, byMonth: month ? 1 : 0,
      income, expenses, overheadPct: pct(expenses), operatingIncome, operatingMargin: pct(operatingIncome),
      netIncome, netMargin: pct(netIncome), staff: group('expense', /^Staff/), staffPct: pct(group('expense', /^Staff/)),
      doctorExpenses: group('other', /^Doctor/), payrollClearing: group('clearing', /./),
      ownPayWaiting, overheadAdjPct: ownPayWaiting ? pct(expenses - ownPayWaiting) : null,
      incomeChg: change(income, incomePrev), overheadPrev,
      overheadChg: overheadPrev == null || pct(expenses) == null ? null : round1(pct(expenses) - overheadPrev),
      operatingChg: change(operatingIncome, before('operatingIncome')), netChg: change(netIncome, before('netIncome'))
    }];
  }
});

dash.calc('qbMonths', {
  inputs: ['qbScope'],
  title: 'Income and operating expenses by month',
  description: 'The month columns of the QuickBooks Profit and Loss report for the year shown. A picked month is flagged so the chart can shade it.',
  fn: (qbScope) => (qbScope || []).filter((r) => r.kind === 'month').map((r) => ({ label: r.label, month: r.month, year: +r.year, partial: +r.partial, income: +r.income, expenses: +r.expenses, operatingIncome: +r.operatingIncome, inPeriod: r.monthLabel && r.label === r.monthLabel ? 1 : 0 }))
});

dash.calc('qbCats', {
  inputs: ['qbScope'],
  title: 'Operating expenses by group',
  description: 'Each operating expense group from QuickBooks with its share of income, largest first, for the period shown.',
  fn: (qbScope) => {
    const rows = qbScope || [];
    if (!rows.length) return [];
    const monthLabel = rows[0].monthLabel;
    const month = monthLabel ? rows.find((r) => r.kind === 'month' && r.label === monthLabel) : null;
    const incomeRow = rows.find((r) => r.kind === 'total' && r.name === 'Total Income');
    const income = month ? +month.income : incomeRow ? +incomeRow.amount : 0;
    return rows.filter((r) => (month ? r.kind === 'expenseMonth' && r.label === monthLabel : r.kind === 'expense') && +r.amount)
      .map((r) => ({ name: r.name, amount: +r.amount, share: income ? Math.round(+r.amount / income * 1000) / 10 : null }))
      .sort((a, b) => b.amount - a.amount);
  }
});

dash.calc('missedRows', {
  inputs: ['missed', 'period'],
  title: 'Missed appointments by month',
  description: 'Missed appointments for each month, with the months of the period picked flagged so the chart can shade them.',
  fn: (missed, period) => {
    const rows = Array.isArray(missed) ? missed : (missed && missed.rows) || [];
    const picked = new Set((period || []).filter((r) => r.inPeriod === 1).map((r) => r.label));
    return rows.map((r) => ({ label: r.label, year: +r.year, month: r.month, partial: +r.partial || 0, missed: +r.missed, inPeriod: picked.has(r.label) ? 1 : 0 }));
  }
});

dash.calc('missedPick', {
  inputs: ['missedRows', 'period'],
  title: 'Missed appointments in the month picked',
  description: 'When one month is picked: missed appointments in that month and in the same month a year earlier.',
  fn: (missedRows, period) => {
    const pick = (period || []).filter((r) => r.inPeriod === 1);
    if (pick.length !== 1 || pick[0].view !== 'month') return [];
    const cur = (missedRows || []).find((r) => r.label === pick[0].label);
    if (!cur) return [];
    const before = (missedRows || []).find((r) => r.month === cur.month && r.year === cur.year - 1);
    return [{ label: pick[0].monthName + ' ' + pick[0].year, missed: cur.missed, missedPrev: before ? before.missed : null }];
  }
});

dash.calc('examRows', {
  inputs: ['exams', 'period'],
  title: 'New patient exams by month, followed to a start',
  description: 'Each month of exams with how many have started, with a picked month flagged so the chart can shade it.',
  fn: (exams, period) => {
    const rows = Array.isArray(exams) ? exams : (exams && exams.rows) || [];
    const pick = (period || []).filter((r) => r.inPeriod === 1);
    const label = pick.length === 1 && pick[0].view === 'month' ? pick[0].label : null;
    return rows.map((r) => ({ label: r.label, year: +r.year, month: r.month, exams: +r.exams, started: +r.started, feeTotal: +r.feeTotal, feeCount: +r.feeCount, inPeriod: r.label === label ? 1 : 0 }));
  }
});

dash.calc('examPick', {
  inputs: ['examRows', 'period'],
  title: 'Exams in the month picked',
  description: 'When one month is picked: that month\'s exams, how many have started so far and their average treatment fee.',
  fn: (examRows, period) => {
    const cur = (examRows || []).find((r) => r.inPeriod === 1);
    const pick = (period || []).find((r) => r.inPeriod === 1);
    if (!cur || !pick) return [];
    return [{ label: pick.monthName + ' ' + pick.year, exams: cur.exams, started: cur.started,
      share: cur.exams ? Math.round(cur.started / cur.exams * 1000) / 10 : null,
      avgFee: cur.feeCount ? Math.round(cur.feeTotal / cur.feeCount) : null }];
  }
});

const nloQbLoader = {
  description: 'Turns the QuickBooks Profit and Loss report into rows: one for each month, one for each expense group (for the whole period and for each month) and one for each report total. Nothing is recalculated.',
  fn: ({ answer, items }) => {
    const parse = (v) => { if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch (e) { return null; } };
    const report = [answer].concat(items || []).map(parse).find((v) => v && Array.isArray(v.rows) && Array.isArray(v.columns));
    if (!report) throw new Error('QuickBooks did not return the Profit and Loss report.');
    const n = (v) => (v == null || v === '' || !isFinite(+v) ? 0 : +v);
    const tidy = (label) => String(label).replace(/^Total\s+/, '').replace(/^\d+\s+/, '').replace(/\s+/g, ' ').trim();
    const blank = { kind: null, label: null, month: null, year: null, partial: null, income: null, expenses: null, operatingIncome: null, netIncome: null, name: null, amount: null };
    const totals = report.totals && report.totals.length ? report.totals : report.rows.filter((r) => r.kind === 'Summary' && r.level === 0);
    const valueOf = (label, key) => { const r = totals.find((x) => x.label === label); return r && r.values ? n(r.values[key]) : 0; };
    const out = [], months = [];
    report.columns.filter((c) => c.type === 'Money' && c.key !== 'Total').forEach((c) => {
      const month = String(c.key).slice(0, 3), year = +String(c.key).slice(-4);
      months.push({ key: c.key, label: month + ' ' + String(year).slice(2) });
      out.push({ ...blank, kind: 'month', label: month + ' ' + String(year).slice(2), month, year, partial: /\d-\d/.test(c.key) ? 1 : 0,
        income: valueOf('Total Income', c.key), expenses: valueOf('Total Expenses', c.key),
        operatingIncome: valueOf('Net Operating Income', c.key), netIncome: valueOf('Net Income', c.key) });
    });
    report.rows.forEach((r) => {
      const amount = r.values ? n(r.values.Total) : 0;
      const kind = r.level === 1 && (r.kind === 'Summary' || r.kind === 'Data') && (r.group === 'Expenses' || r.group === 'OtherExpenses') ? (r.group === 'Expenses' ? 'expense' : 'other')
        : r.kind === 'Data' && /Payroll Clearing/i.test(r.label) ? 'clearing'
        : r.kind === 'Data' && r.group === 'OtherExpenses' && /Doctor/i.test((r.path || []).join(' ')) && /Salary|Payroll Tax|Retirement/i.test(r.label) ? 'doctorPay' : null;
      if (!kind) return;
      out.push({ ...blank, kind, name: tidy(r.label), amount });
      months.forEach((m) => out.push({ ...blank, kind: kind + 'Month', label: m.label, name: tidy(r.label), amount: r.values ? n(r.values[m.key]) : 0 }));
    });
    totals.forEach((r) => out.push({ ...blank, kind: 'total', name: r.label, amount: r.values ? n(r.values.Total) : 0 }));
    const m = report.meta || {};
    const meta = [];
    if (m.basis) meta.push({ label: 'Basis', value: String(m.basis) });
    if (m.period && m.period.start) meta.push({ label: 'Period', value: m.period.start + ' to ' + m.period.end });
    return { data: out, columns: Object.keys(blank), meta };
  }
};
dash.loader('qb', nloQbLoader);
dash.loader('qbPrev', nloQbLoader);

dash.calc('sched', {
  inputs: ['visitYears'],
  title: 'Schedule figures: this year against last',
  description: 'Missed rate is missed appointments divided by kept plus missed. Comfort share is comfort visits divided by kept visits.',
  fn: (visitYears) => {
    const years = (Array.isArray(visitYears) ? visitYears : (visitYears && visitYears.rows) || [])
      .map((r) => ({ year: +r.year, kept: +r.kept, comfort: +r.comfort, missed: r.missed == null ? null : +r.missed }))
      .sort((a, b) => a.year - b.year);
    if (!years.length) return [];
    const round1 = (v) => (v == null || !isFinite(v) ? null : Math.round(v * 10) / 10);
    const missedRate = (y) => (y && y.missed != null && y.kept + y.missed ? round1(y.missed / (y.kept + y.missed) * 100) : null);
    const comfortShare = (y) => (y && y.kept ? round1(y.comfort / y.kept * 100) : null);
    const cur = years[years.length - 1], prev = years.length > 1 ? years[years.length - 2] : null;
    return [{
      year: cur.year, prevYear: prev ? prev.year : null,
      kept: cur.kept, keptPrev: prev ? prev.kept : null, keptChg: prev && prev.kept ? round1((cur.kept - prev.kept) / prev.kept * 100) : null,
      missed: cur.missed, missedPrev: prev ? prev.missed : null, missedRate: missedRate(cur), missedRatePrev: missedRate(prev),
      comfort: cur.comfort, comfortShare: comfortShare(cur), comfortSharePrev: comfortShare(prev)
    }];
  }
});

dash.calc('visitMix', {
  inputs: ['visitTypes'],
  title: 'Kept visits by type, latest year against the year before',
  description: 'Kept visits in the latest year for each type of visit, with the percent change from the year before.',
  fn: (visitTypes) => {
    const all = (Array.isArray(visitTypes) ? visitTypes : (visitTypes && visitTypes.rows) || []).map((r) => ({ year: +r.year, category: r.category, visits: +r.visits }));
    if (!all.length) return [];
    const year = d3.max(all, (r) => r.year);
    const before = new Map(all.filter((r) => r.year === year - 1).map((r) => [r.category, r.visits]));
    return all.filter((r) => r.year === year && r.category !== 'Other')
      .map((r) => {
        const prev = before.get(r.category);
        return { category: r.category, visits: r.visits, prev: prev == null ? null : prev, change: prev ? Math.round((r.visits - prev) / prev * 1000) / 10 : null };
      })
      .sort((a, b) => b.visits - a.visits);
  }
});

dash.loader('ar', {
  description: 'Flattens the NLO A/R overview into one row of totals. Nothing is recalculated.',
  fn: ({ answer }) => {
    const a = typeof answer === 'string' ? JSON.parse(answer) : answer;
    if (!a || !a.totals || !a.totals.pastDue) throw new Error('NLO A/R did not return its overview.');
    const pastDue = a.totals.pastDue, over90 = a.totals.over90 || {}, credits = a.totals.credits || {}, goals = a.goals || {};
    const patient = pastDue.patient || {}, insurance = pastDue.insurance || {};
    const pg = goals.patientDelinquency || {}, ig = goals.insuranceDelinquency || {};
    const n = (v) => (v == null || v === '' || !isFinite(+v) ? null : +v);
    return [{
      reportDate: a.reportDate || null,
      pastDue: n(pastDue.total), pastDueAccounts: n(pastDue.accounts),
      patientPastDue: n(patient.total), patientAccounts: n(patient.accounts),
      insurancePastDue: n(insurance.total), insuranceAccounts: n(insurance.accounts),
      over90: n(over90.total), over90Accounts: n(over90.accounts),
      creditsToWork: n(credits.toWork), creditAccounts: n(credits.toWorkAccounts),
      patientDelinquencyPct: n(pg.ratePct), patientGoalPct: n(pg.goalPct),
      insuranceDelinquencyPct: n(ig.ratePct), insuranceGoalPct: n(ig.goalPct)
    }];
  }
});
