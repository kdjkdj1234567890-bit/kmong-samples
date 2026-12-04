/* 케어노트 — 문서 생성 엔진 (서버 없이 브라우저에서만 동작) */
window.CareGen = (function () {
  const { CATS, CHIPS, TONES, SHIFTS } = window.CARE;
  const catLabel = k => (CATS.find(c => c.key === k) || {}).label || '';
  const chipById = id => CHIPS.find(c => c.id === id);

  let rnd = 0;
  function pick(arr) { return arr[Math.abs(rnd++) % arr.length]; }

  function maskName(name) {
    const n = (name || '').trim();
    if (n.length <= 1) return n;
    if (n.length === 2) return n[0] + '○';
    return n[0] + '○'.repeat(n.length - 2) + n[n.length - 1];
  }

  function weekday(d) { return '일월화수목금토'[d.getDay()] + '요일'; }

  function nowStamp(d) {
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}. (${weekday(d).replace('요일', '')}) ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const toStr = m => String(Math.floor(((m % 1440) + 1440) % 1440 / 60)).padStart(2, '0') + ':' + String(((m % 60) + 60) % 60).padStart(2, '0');

  /* 근무조 안에서 가장 가까운 시각으로 맞춘다 */
  function nearestInShift(t, shiftKey) {
    const times = (SHIFTS[shiftKey] || SHIFTS.day).times;
    const m = toMin(t);
    let best = times[0], bestD = Infinity;
    times.forEach(x => {
      const d = Math.min(Math.abs(toMin(x) - m), 1440 - Math.abs(toMin(x) - m));
      if (d < bestD) { bestD = d; best = x; }
    });
    return best;
  }

  function assignTimes(ordered, shiftKey) {
    const times = (SHIFTS[shiftKey] || SHIFTS.day).times;
    const used = new Set();
    const out = ordered.map(c => {
      let t;
      if (c.wt && (shiftKey === 'day' || shiftKey === 'am')) t = c.wt;
      else if (c.wt) t = nearestInShift(c.wt, shiftKey);
      else t = times.find(x => !used.has(x)) || times[times.length - 1];
      let guard = 0;
      while (used.has(t) && guard++ < 8) t = toStr(toMin(t) + 10);
      used.add(t);
      return t;
    });
    return out;
  }

  /* 근무조에 맞춰 식사 낱말을 바꾼다 */
  function shiftWords(text, shiftKey) {
    if (shiftKey === 'pm') return text.replace(/점심/g, '저녁').replace(/오전 간식/g, '오후 간식').replace(/아침 약/g, '저녁 약');
    if (shiftKey === 'night') return text.replace(/점심/g, '야식').replace(/오전 간식/g, '야간 간식').replace(/아침 약/g, '야간 약');
    return text;
  }

  function generate(form, seed) {
    rnd = seed || 0;
    const chips = (form.chips || []).map(chipById).filter(Boolean);
    const ordered = [];
    CATS.forEach(c => chips.filter(x => x.cat === c.key).forEach(x => ordered.push(x)));

    const times = assignTimes(ordered, form.shift);

    let rows = ordered.map((c, i) => {
      const m = toMin(times[i]);
      const overnight = form.shift !== 'night' && m >= 20 * 60;   // 전일 밤 기록
      const label = overnight ? '(전일) ' + times[i] : times[i];
      return {
        time: label,
        sortKey: overnight ? m - 1440 : m,
        cat: catLabel(c.cat),
        label: c.label,
        obs: shiftWords(pick(c.obs).replace('{time}', times[i]), form.shift),
        action: shiftWords(pick(c.act) + ' ' + pick(c.res), form.shift),
        risk: c.risk,
        chip: c
      };
    });
    rows.sort((a, b) => a.sortKey - b.sortKey);

    const alerts = rows.filter(r => r.risk === 'alert');
    const watches = rows.filter(r => r.risk === 'watch');
    const displayName = form.mask ? maskName(form.name) : (form.name || '어르신');
    const today = new Date();

    /* 보호자 안내문 */
    const tone = TONES[form.tone] || TONES.warm;
    const calmChips = ordered.filter(c => c.fam && c.fam.length && c.risk !== 'alert');
    const famLines = calmChips.slice(0, 3).map(c => shiftWords(pick(c.fam), form.shift));

    const opener = form.tone === 'formal'
      ? `안녕하십니까, ${displayName} 어르신 보호자님. ${form.org || ''}입니다.`
      : tone.open.replace('{name}', displayName);

    const activityLine = form.tone === 'brief'
      ? '프로그램과 재활 활동에도 참여하셨습니다.'
      : pick([
        '오늘도 프로그램과 재활 활동에 빠짐없이 참여하셨어요.',
        '다른 어르신들과 어울려 프로그램에 참여하셨습니다.',
        '오전 프로그램과 오후 활동까지 잘 마치셨어요.'
      ]);

    const special = alerts.length
      ? (form.tone === 'brief'
        ? `확인이 필요한 사항이 있습니다(${alerts.map(a => a.label).join(', ')}).`
        : pick(alerts.map(a => a.chip.famAlert || '확인이 필요한 일이 있어 직원이 함께 살폈습니다.')))
      : '';

    const nextLine = pick([
      '내일은 오전에 인지 프로그램, 오후에 물리치료가 예정되어 있습니다.',
      '내일 오전에는 미술 프로그램이 있고, 오후에는 개인 면담이 잡혀 있습니다.',
      '내일은 오전 산책과 오후 노래 교실이 예정되어 있습니다.'
    ]);

    const closeLine = form.tone === 'brief' ? '확인 부탁드립니다. 감사합니다.' : tone.close;

    const parts = [opener, ''];
    if (form.tone === 'brief') {
      parts.push(`· 오늘 상태: ${rows.slice(0, 3).map(r => r.label).join(', ')}`);
      if (famLines[0]) parts.push('· ' + famLines[0]);
      if (special) parts.push('· ' + special);
    } else {
      if (famLines[0]) parts.push(famLines[0]);
      if (famLines[1]) parts.push(famLines[1]);
      if (famLines[2]) parts.push(famLines[2]);
      parts.push(activityLine);
      if (special) parts.push(special);
      parts.push(nextLine);
    }
    parts.push('');
    parts.push(closeLine);
    parts.push(`- ${form.org || ''} ${form.writer || ''} 드림`);

    const message = parts.join('\n').replace(/\n{3,}/g, '\n\n');

    rows = rows.map(({ chip, ...rest }) => rest);

    return {
      meta: {
        name: displayName, rawName: form.name, age: form.age, sex: form.sex, grade: form.grade,
        org: form.org, writer: form.writer, shiftLabel: (SHIFTS[form.shift] || SHIFTS.day).label,
        dateLabel: form.dateLabel, stamp: nowStamp(today)
      },
      rows, alerts, watches, message,
      summary: buildSummary(rows, form)
    };
  }

  function buildSummary(rows, form) {
    if (!rows.length) return '선택된 상태 항목이 없습니다.';
    const alertTxt = rows.filter(r => r.risk === 'alert').map(r => r.label);
    const s = [`총 ${rows.length}건의 상태 변화를 기록함.`];
    if (alertTxt.length) s.push(`보고·확인이 필요한 항목: ${alertTxt.join(', ')}.`);
    if (form.memo) s.push(`인계 사항: ${form.memo}`);
    return s.join(' ');
  }

  function toCSV(rec) {
    const head = ['일자', '시간', '수급자', '구분', '상태 항목', '관찰 내용', '조치 및 결과', '위험도', '기관', '작성자'];
    const esc = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const lines = [head.map(esc).join(',')];
    rec.rows.forEach(r => {
      lines.push([rec.meta.dateLabel, r.time, rec.meta.name, r.cat, r.label, r.obs, r.action,
        r.risk === 'alert' ? '보고' : r.risk === 'watch' ? '관찰' : '양호',
        rec.meta.org, rec.meta.writer].map(esc).join(','));
    });
    if (rec.rows.length === 0) {
      lines.push([rec.meta.dateLabel, '', rec.meta.name, '', '', '', '', '', rec.meta.org, rec.meta.writer].map(esc).join(','));
    }
    return '\ufeff' + lines.join('\r\n');
  }

  return { generate, toCSV, maskName, nowStamp, weekday };
})();
