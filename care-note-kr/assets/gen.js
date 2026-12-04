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

  function weekday(d) {
    return '일월화수목금토'[d.getDay()] + '요일';
  }

  function nowStamp(d) {
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}. (${weekday(d).replace('요일', '')}) ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function buildTimes(count, shiftKey) {
    const base = (SHIFTS[shiftKey] || SHIFTS.day).times.slice();
    const out = [];
    for (let i = 0; i < count; i++) {
      if (i < base.length) { out.push(base[i]); continue; }
      const last = out[out.length - 1];
      const [h, m] = last.split(':').map(Number);
      const t = (h * 60 + m + 35) % (24 * 60);
      out.push(String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'));
    }
    return out;
  }

  function generate(form, seed) {
    rnd = seed || 0;
    const chips = (form.chips || []).map(chipById).filter(Boolean);
    const ordered = [];
    CATS.forEach(c => chips.filter(x => x.cat === c.key).forEach(x => ordered.push(x)));

    const times = buildTimes(ordered.length, form.shift);
    const rows = ordered.map((c, i) => ({
      time: times[i],
      cat: catLabel(c.cat),
      icon: (CATS.find(x => x.key === c.cat) || {}).icon || '',
      label: c.label,
      obs: pick(c.obs).replace('{time}', times[i]),
      action: pick(c.act) + ' ' + pick(c.res),
      risk: c.risk
    }));

    const alerts = rows.filter(r => r.risk === 'alert');
    const watches = rows.filter(r => r.risk === 'watch');
    const displayName = form.mask ? maskName(form.name) : (form.name || '어르신');
    const today = new Date();

    /* 보호자 안내문 */
    const tone = TONES[form.tone] || TONES.warm;
    const famChips = ordered.filter(c => c.fam && c.fam.length).slice(0, 4);
    const famLines = famChips.map(c => pick(c.fam));

    const opener = tone === TONES.formal
      ? `안녕하십니까, ${displayName} 어르신 보호자님. ${form.org || ''}입니다.`
      : tone.open.replace('{name}', displayName);

    const activityLine = tone === TONES.brief
      ? '오늘은 프로그램과 재활 활동에 참여하셨습니다.'
      : pick([
        '오늘도 프로그램과 재활 활동에 빠짐없이 참여하셨어요.',
        '오늘 하루도 다른 어르신들과 어울려 프로그램에 참여하셨습니다.',
        '오늘은 오전 프로그램과 오후 산책까지 잘 마치셨어요.'
      ]);

    const special = alerts.length
      ? (tone === TONES.brief
        ? `확인이 필요한 사항이 있어 기록과 함께 안내드립니다. (${alerts.map(a => a.label).join(', ')})`
        : `한 가지만 꼭 알려드릴게요. ${alerts[0].obs.replace(/^[0-9:]+경\s*/, '')} 지금은 안정을 되찾으셨고, 담당 간호사와 함께 지켜보고 있습니다.`)
      : '';

    const nextLine = pick([
      '내일은 오전에 인지 프로그램, 오후에 물리치료가 예정되어 있습니다.',
      '내일 오전에는 미술 프로그램이 있고, 오후에는 개인 면담이 잡혀 있습니다.',
      '내일은 오전 산책과 오후 노래 교실이 예정되어 있습니다.'
    ]);

    const closeLine = tone === TONES.brief
      ? '확인 부탁드립니다. 감사합니다.'
      : tone.close;

    const parts = [opener, ''];
    if (form.tone === 'brief') {
      parts.push(`· ${form.dateLabel} 오늘 상태: ${rows.slice(0, 3).map(r => r.label).join(', ')}`);
      parts.push('· ' + famLines[0]);
      if (special) parts.push('· ' + special);
      parts.push('');
    } else {
      parts.push(famLines[0] || activityLine);
      if (famLines[1]) parts.push(famLines[1]);
      if (famLines[2]) parts.push(famLines[2]);
      parts.push(activityLine);
      if (special) parts.push(special);
      parts.push(nextLine);
      parts.push('');
    }
    parts.push(closeLine);
    parts.push(`- ${form.org || ''} ${form.writer || ''} 드림`);

    const message = parts.join('\n').replace(/\n{3,}/g, '\n\n');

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
        r.risk === 'alert' ? '보고' : r.risk === 'watch' ? '관찰' : '정상',
        rec.meta.org, rec.meta.writer].map(esc).join(','));
    });
    if (rec.rows.length === 0) {
      lines.push([rec.meta.dateLabel, '', rec.meta.name, '', '', '', '', '', rec.meta.org, rec.meta.writer].map(esc).join(','));
    }
    return '\ufeff' + lines.join('\r\n');
  }

  return { generate, toCSV, maskName, nowStamp, weekday };
})();
