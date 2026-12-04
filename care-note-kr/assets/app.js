/* 케어노트 — 화면 동작 */
window.CareApp = (function () {
  const { CATS, CHIPS, PRESETS } = window.CARE;
  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));

  const state = { chips: [], rec: null, seed: 0, petValues: {} };

  /* ── 탭 ───────────────────────────── */
  function initTabs() {
    $$('.tabs button').forEach(b => b.addEventListener('click', () => {
      $$('.tabs button').forEach(x => x.classList.toggle('on', x === b));
      $$('.tabpane').forEach(p => p.classList.toggle('on', p.id === 'tab-' + b.dataset.tab));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }));
  }

  /* ── 키워드 칩 ────────────────────── */
  function renderCats() {
    $('#catBox').innerHTML = CATS.map(c => `
      <div class="cat">
        <div class="cat-h">${c.icon} ${c.label}<span class="n">${c.label === '식사·수분' ? '1개 추천' : ''}</span></div>
        <div class="chips">
          ${CHIPS.filter(x => x.cat === c.key).map(x => `
            <button class="chip" data-id="${x.id}" title="${x.risk === 'alert' ? '보고가 필요한 항목' : ''}">${x.label}${x.risk === 'alert' ? ' ⚠' : ''}</button>
          `).join('')}
        </div>
      </div>`).join('');

    $$('#catBox .chip').forEach(b => b.addEventListener('click', () => toggleChip(b.dataset.id)));
  }

  function toggleChip(id) {
    const i = state.chips.indexOf(id);
    if (i >= 0) state.chips.splice(i, 1);
    else state.chips.push(id);
    syncChips();
  }

  function syncChips() {
    $$('#catBox .chip').forEach(b => b.classList.toggle('on', state.chips.includes(b.dataset.id)));
    $('#chipCount').textContent = state.chips.length + '개 선택';
  }

  /* ── 프리셋 ───────────────────────── */
  function renderPresets() {
    $('#presetBox').innerHTML = PRESETS.map((p, i) => `
      <button class="preset" data-i="${i}">
        <span class="em">${['🧠', '🚶', '🍚'][i] || '📋'}</span>
        <span><b>${p.title}</b><small>${p.desc}</small></span>
        <span class="go">불러오기 →</span>
      </button>`).join('');

    $$('#presetBox .preset').forEach(b => b.addEventListener('click', () => applyPreset(+b.dataset.i)));
  }

  function applyPreset(i, silent) {
    const p = PRESETS[i]; if (!p) return;
    const d = p.data;
    $('#name').value = d.name; $('#age').value = d.age; $('#sex').value = d.sex;
    $('#grade').value = d.grade; $('#org').value = d.org; $('#writer').value = d.writer;
    $('#shift').value = d.shift; $('#memo').value = d.memo || '';
    state.chips = d.chips.slice(); syncChips();
    if (!silent) generate();
  }

  /* ── 생성 ────────────────────────── */
  function readForm() {
    const d = new Date();
    return {
      name: $('#name').value.trim() || '어르신',
      age: $('#age').value.trim(), sex: $('#sex').value, grade: $('#grade').value,
      org: $('#org').value.trim(), writer: $('#writer').value.trim(),
      shift: $('#shift').value, chips: state.chips.slice(),
      memo: $('#memo').value.trim(), tone: $('#tone').value,
      mask: $('#mask').checked,
      dateLabel: `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}. (${CareGen.weekday(d).replace('요일', '')})`
    };
  }

  function generate() {
    const form = readForm();
    if (!form.chips.length) {
      toast('상태 키워드를 1개 이상 골라주세요');
      return;
    }
    const rec = CareGen.generate(form, state.seed);
    state.rec = rec;
    state.form = form;
    renderResult(rec, form);
    $('#emptyBox').style.display = 'none';
    $('#toolbar').style.display = 'flex';
    $('#tbName').textContent = rec.meta.name;
    $('#tbDate').textContent = rec.meta.dateLabel;
    $('#tbCount').textContent = rec.rows.length;
  }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m])); }

  function renderResult(rec, form) {
    const m = rec.meta;
    const rows = rec.rows.map(r => `
      <tr>
        <td class="t">${esc(r.time)}</td>
        <td class="c">${esc(r.cat)}</td>
        <td>${esc(r.obs)}</td>
        <td>${esc(r.action)}</td>
        <td class="c"><span class="lv ${r.risk}">${r.risk === 'alert' ? '보고' : r.risk === 'watch' ? '관찰' : '양호'}</span></td>
      </tr>`).join('');

    const record = `
    <article class="doc" id="docRecord">
      <div class="doc-h">
        <span class="tag">문서 1</span><h3>상태변화기록지</h3>
        <span class="meta">공단 평가 대응 양식 · 초안</span>
      </div>
      <div class="doc-b">
        <div class="doc-title">상 태 변 화 기 록 지</div>
        <div class="doc-sub">장기요양급여 제공 중 수급자 상태 변화 관찰·조치 기록</div>
        <div class="info-grid">
          <div><b>수급자</b>${esc(m.name)}</div>
          <div><b>연령</b>${esc(m.age || '-')}세</div>
          <div><b>성별</b>${esc(m.sex || '-')}</div>
          <div><b>등급</b>${esc(m.grade || '-')}</div>
          <div><b>기관</b>${esc(m.org || '-')}</div>
          <div><b>작성일</b>${esc(m.dateLabel)}</div>
          <div><b>근무조</b>${esc(m.shiftLabel)}</div>
          <div><b>작성자</b>${esc(m.writer || '-')}</div>
        </div>
        <table class="rec">
          <thead><tr><th style="width:60px">시간</th><th style="width:80px">구분</th><th>관찰 내용</th><th>조치 및 결과</th><th style="width:52px">상태</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="5" style="text-align:center; color:#8a8276">기록 없음</td></tr>'}</tbody>
        </table>
        <div class="note-box"><b>인계 및 특이사항</b>${esc(rec.summary)}</div>
        <div class="note-box"><b>확인</b>${rec.alerts.length ? '보고가 필요한 항목은 간호사·시설장에게 구두 보고 후 보호자에게 안내하였습니다.' : rec.watches.length ? '관찰이 필요한 항목은 다음 근무조에 인계하였습니다.' : '검사·투약 외 특이사항 없이 안정적으로 지내셨습니다.'} 기록 내용은 실제 상황과 대조하여 확인 바랍니다.</div>
        <div class="sign">
          <div><b>${esc(m.writer || '')}</b>요양보호사 · 사회복지사</div>
          <div><b>&nbsp;</b>시설장 확인</div>
        </div>
        <p style="font-size:10.5px; color:#9a9387; margin:12px 0 0; text-align:right">케어노트 생성 초안 · ${esc(m.stamp)} 기준</p>
      </div>
    </article>`;

    const family = `
    <article class="doc" id="docFamily">
      <div class="doc-h">
        <span class="tag" style="background:var(--warm)">문서 2</span><h3>보호자 가정통신문</h3>
        <span class="meta">카톡 전송용 · ${rec.message.length}자</span>
      </div>
      <div class="doc-b">
        <div class="kakao">
          <div class="kakao-in" id="kakaoBody"><div class="bubble-head"><b>${esc(m.org)}</b><span>오늘 ${esc(m.dateLabel)}</span></div>${esc(rec.message)}</div>
        </div>
        <div class="kakao-foot no-print">
          <button class="btn btn-soft" id="btnCopy2" style="font-size:12px">💬 이 문구 복사</button>
          <span class="cnt">줄바꿈 그대로 카톡에 붙여넣으면 됩니다</span>
        </div>
        <p class="no-print" style="font-size:10.8px; color:var(--mute); margin:12px 0 0">발송 전 어르신 상태와 맞는지 확인하고, 개인정보가 포함되지 않도록 한 번 더 봐주세요.</p>
      </div>
    </article>`;

    $('#printRoot').innerHTML = record + family;
    const c2 = $('#btnCopy2'); if (c2) c2.addEventListener('click', copyMessage);
  }

  /* ── 내보내기 ─────────────────────── */
  function copyMessage() {
    if (!state.rec) return;
    const t = state.rec.message;
    const done = () => toast('카톡 문구를 복사했어요');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t).then(done).catch(() => fallbackCopy(t, done));
    } else fallbackCopy(t, done);
  }

  function fallbackCopy(t, done) {
    const ta = document.createElement('textarea');
    ta.value = t; ta.style.position = 'fixed'; ta.style.top = '-1000px';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { toast('복사하지 못했어요. 직접 선택해 주세요.'); }
    document.body.removeChild(ta);
  }

  function downloadCSV() {
    if (!state.rec) return;
    const csv = CareGen.toCSV(state.rec);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const dd = new Date();
    const ds = `${dd.getFullYear()}-${String(dd.getMonth() + 1).padStart(2, '0')}-${String(dd.getDate()).padStart(2, '0')}`;
    a.download = `상태변화기록지_${state.rec.meta.name}_${ds}.csv`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    toast('CSV 파일을 내려받았어요');
  }

  /* ── 음성 ────────────────────────── */
  let recog = null;
  function initVoice() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const btn = $('#btnVoice');
    if (!SR) {
      btn.addEventListener('click', () => toast('이 브라우저는 음성 인식을 지원하지 않아요. 크롬에서 열어주세요.'));
      return;
    }
    btn.addEventListener('click', () => {
      if (recog) { try { recog.stop(); } catch (e) {} recog = null; $('#voiceLive').classList.remove('on'); btn.textContent = '🎙 음성으로 말하기'; return; }
      recog = new SR();
      recog.lang = 'ko-KR';
      recog.interimResults = true;
      recog.continuous = false;
      $('#voiceLive').classList.add('on');
      $('#voiceTxt').textContent = '듣고 있어요… 말씀해 주세요';
      btn.textContent = '■ 그만 듣기';
      let finalText = '';
      recog.onresult = e => {
        let txt = '';
        for (let i = e.resultIndex; i < e.results.length; i++) txt += e.results[i][0].transcript;
        $('#voiceTxt').textContent = txt || '듣고 있어요…';
        if (e.results[e.results.length - 1].isFinal) finalText = txt;
      };
      recog.onerror = () => { toast('음성을 듣지 못했어요. 다시 시도해 주세요.'); };
      recog.onend = () => {
        $('#voiceLive').classList.remove('on');
        btn.textContent = '🎙 음성으로 말하기';
        recog = null;
        if (finalText) applyVoice(finalText);
      };
      try { recog.start(); } catch (e) { toast('음성 인식을 시작하지 못했어요.'); }
    });
  }

  function applyVoice(text) {
    const t = text.replace(/\s+/g, ' ');
    const matched = CHIPS.filter(c => (c.syn || []).some(s => t.includes(s))).map(c => c.id);
    const merged = Array.from(new Set(state.chips.concat(matched)));
    state.chips = merged; syncChips();
    const memo = $('#memo');
    memo.value = (memo.value ? memo.value + ' ' : '') + t;
    if (matched.length) { toast(`말씀에서 ${matched.length}개 항목을 골랐어요. 확인 후 생성하세요.`); }
    else { toast('메모에 받아 적었어요. 키워드를 직접 골라주세요.'); }
  }

  /* ── 펫 ──────────────────────────── */
  function renderLabs() {
    const sp = $('#species').value;
    const ref = PetLab.REF[sp];
    const prev = state.petValues;
    $('#labGrid').innerHTML = ref.items.map(it => `
      <div class="lab" id="lab-${it.key}">
        <div class="nm">${it.name}<i>${it.lo}–${it.hi} ${it.unit}</i></div>
        <input type="number" step="any" data-key="${it.key}" value="${prev[it.key] != null ? prev[it.key] : ''}" placeholder="—">
        <span class="res" data-res="${it.key}"></span>
      </div>`).join('');

    $$('#labGrid input').forEach(inp => inp.addEventListener('input', () => {
      const k = inp.dataset.key;
      const v = inp.value;
      if (v === '') delete state.petValues[k]; else state.petValues[k] = v;
      updatePet();
    }));
    updatePet();
  }

  function updatePet() {
    const sp = $('#species').value;
    const res = PetLab.analyze(sp, state.petValues);
    res.results.forEach(r => {
      const el = document.querySelector(`#labGrid .res[data-res="${r.key}"]`);
      if (!el) return;
      el.className = 'res ' + (r.judge ? (r.judge.level === 'ok' ? 'ok' : r.judge.state) : '');
      el.textContent = r.judge ? (r.judge.state === 'ok' ? '정상' : r.judge.text) : '';
    });

    const filled = res.results.filter(r => r.value != null).length;
    if (!filled) { $('#petOut').innerHTML = ''; $('#petEmpty').style.display = 'grid'; return; }
    $('#petEmpty').style.display = 'none';

    const spLabel = PetLab.REF[sp].label;
    const age = $('#petAge').value, kg = $('#petKg').value;
    const head = `
      <div class="pet-sum ${res.level}">
        <h3>${res.headline}</h3>
        <p>${spLabel} · ${age ? age + '살' : '나이 미입력'} · ${kg ? kg + 'kg' : '체중 미입력'} · 검사 ${filled}개 항목 확인</p>
        <div class="badges">
          ${res.flagged.length ? res.flagged.map(f => `<span>${f.name.split(' ')[0]} ${f.value}${f.unit} · ${f.judge.text}</span>`).join('') : '<span>모든 항목 정상 범위</span>'}
        </div>
      </div>`;

    const systems = res.found.length ? res.found.map(f => `
      <div class="sys">
        <h4><span class="tag">${f.label}</span>${f.title.replace(new RegExp('^' + f.label + '\\s'), '')}</h4>
        <div class="hits">${f.hits.map(h => `<span>${h.name.split(' ')[0]} ${h.value} ${h.unit} (${h.judge.text})</span>`).join('')}</div>
        <p>${f.body}</p>
        <div class="diet"><b>식이·관리 방향</b> ${f.diet}</div>
        <div class="tests">다음 확인: ${f.tests}</div>
      </div>`).join('') : `
      <div class="sys">
        <h4><span class="tag">안정</span>입력한 항목은 모두 참고 범위 안입니다</h4>
        <p>참고 범위 안이라도 노령견·묘는 6~12개월마다 정기 검사를 권합니다. 물 섭취량, 체중, 소변량의 변화는 수치보다 먼저 나타나는 신호입니다.</p>
        <div class="diet"><b>식이·관리 방향</b> 현재 사료를 유지하되, 노령기에는 단백질 품질과 관절·신장 부담을 함께 보는 사료가 도움이 됩니다. 급여량은 체중 기준으로 계량하세요.</div>
        <div class="tests">다음 확인: 6~12개월 뒤 혈액·소변검사</div>
      </div>`;

    const urgent = res.found.some(f => f.hits.some(h => h.judge.level === 'warn'));
    const tail = `
      <div class="note-box" style="margin-top:2px">
        <b>이 해석은 참고용입니다</b>
        수치만으로 병을 진단할 수 없습니다. 구토·식욕 부진·물 섭취 증가·체중 감소 같은 증상이 있으면 ${urgent ? '가능한 빨리' : '가까운 시일 안에'} 동물병원에 검사지를 가지고 가세요. 처방식은 수의사 처방 후 급여해야 합니다.
      </div>`;

    $('#petOut').innerHTML = head + systems + tail;
  }

  function petPreset() {
    $('#species').value = 'dog';
    $('#petAge').value = '12'; $('#petKg').value = '5.2';
    state.petValues = { bun: '48', crea: '2.6', sdma: '22', alt: '120', alp: '160', glu: '118', wbc: '9.8', hct: '41', plt: '310' };
    renderLabs();
    toast('12살 노령견 신장 수치 예시를 채웠어요');
  }

  function renderProducts() {
    const links = window.PARTNER_LINKS || {};
    $('#prodGrid').innerHTML = PetLab.PRODUCTS.map(p => `
      <div class="prod">
        <span class="tag">${p.tag}</span>
        <b>${p.title}</b>
        <small>${p.note}</small>
        ${links[p.kw]
        ? `<a href="${links[p.kw]}" target="_blank" rel="noopener sponsored"><button>쿠팡에서 보기 →</button></a>`
        : `<button data-kw="${p.kw}">검색어 복사</button>`}
      </div>`).join('');
    $$('#prodGrid button[data-kw]').forEach(b => b.addEventListener('click', () => {
      const kw = b.dataset.kw;
      if (navigator.clipboard) navigator.clipboard.writeText(kw);
      toast(`"${kw}" 검색어를 복사했어요 (파트너스 링크 미연결)`);
    }));
  }

  /* ── 기타 ────────────────────────── */
  let toastT = null;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg; el.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(() => el.classList.remove('on'), 2400);
  }

  function contact() {
    toast('샘플 데모입니다 — 실제 문의는 크몽 메시지로 받습니다.');
  }

  function init() {
    initTabs();
    renderCats();
    renderPresets();
    initVoice();
    renderLabs();
    renderProducts();

    $('#btnGen').addEventListener('click', () => { state.seed = 0; generate(); });
    $('#btnAgain').addEventListener('click', () => { state.seed++; generate(); toast('문장을 새로 썼어요'); });
    $('#btnPrint').addEventListener('click', () => window.print());
    $('#btnCsv').addEventListener('click', downloadCSV);
    $('#btnCopy').addEventListener('click', copyMessage);

    $('#species').addEventListener('change', renderLabs);
    $('#petAge').addEventListener('input', updatePet);
    $('#petKg').addEventListener('input', updatePet);
    $('#petPreset').addEventListener('click', petPreset);
    $('#petClear').addEventListener('click', () => {
      state.petValues = {}; $$('#labGrid input').forEach(i => i.value = ''); updatePet();
      toast('입력을 비웠어요');
    });

    applyPreset(0, true);
    generate();
  }

  document.addEventListener('DOMContentLoaded', init);
  return { contact, toast };
})();
