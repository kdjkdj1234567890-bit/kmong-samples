// 대본(script.txt) · 자막(SRT) · 편집 가이드(md) · 썸네일 — 납품에 같이 나가는 문서.

import { clipDuration, timeline, totalDuration, formatTime, srtTime } from './model.js?v=1796395769';
import { THEMES, LOOKS, SUBTITLES, BGM, MOTIONS, TRANSITIONS, ASPECTS } from '../data/style.js?v=1796395769';

const pad2 = (n) => String(n).padStart(2, '0');

export function buildScript(proj) {
  const loc = timeline(proj);
  const total = totalDuration(proj);
  const aspect = ASPECTS[proj.aspect];
  const lines = [];
  lines.push('CUTROOM 제작 대본');
  lines.push('');
  lines.push(`프로젝트 : ${proj.name}`);
  lines.push(`화면     : ${aspect.label} (${aspect.w}×${aspect.h}) · ${formatTime(total)} · 컷 ${proj.clips.length}개`);
  lines.push(`테마     : ${THEMES[proj.theme].name} · 톤 ${LOOKS[proj.look].name} · 자막 ${SUBTITLES[proj.subtitle].name} · BGM ${BGM[proj.bgm].name}`);
  lines.push('');
  lines.push('─'.repeat(46));

  loc.forEach((e, i) => {
    const c = e.clip;
    const motion = c.type === 'video' ? '원본' : MOTIONS[c.motion] ? MOTIONS[c.motion].name : '고정';
    lines.push('');
    lines.push(`#${pad2(i + 1)}  ${formatTime(e.start)} – ${formatTime(e.end)}  (${e.dur.toFixed(1)}초)  ${c.type === 'video' ? '영상' : c.type === 'card' ? '텍스트' : '사진'} · ${motion} · ${TRANSITIONS[c.transition] ? TRANSITIONS[c.transition].name : '컷'}`);
    if (c.src) lines.push(`  소스   : ${c.name || c.src.split('/').pop()}`);
    if (c.kicker) lines.push(`  머리말 : ${c.kicker}`);
    if (c.title) lines.push(`  제목   : ${c.title.replace(/\n/g, ' / ')}`);
    if (c.caption) lines.push(`  자막   : ${c.caption.replace(/\n/g, ' / ')}`);
    if ((c.list || []).length) lines.push(`  목록   : ${c.list.join(' · ')}`);
    if (c.voice) lines.push(`  내레이션: ${c.voice}`);
  });

  lines.push('');
  lines.push('─'.repeat(46));
  lines.push('읽는 법');
  lines.push('- 자막은 화면에 그대로 나갑니다. 내레이션은 자막을 그대로 읽지 말고 한 문장 더 붙이십시오.');
  lines.push('- 컷 길이가 2.4~3.4초로 흔들리는 것은 의도한 호흡입니다. 같은 초수로 맞추지 마십시오.');
  lines.push('- 컷이 바뀔 때 소리는 0.22초 페이드로 넘어갑니다. 별도로 오디오를 자르지 않아도 됩니다.');
  lines.push('');
  return lines.join('\n');
}

export function buildSrt(proj) {
  const loc = timeline(proj);
  const cues = [];
  loc.forEach((e) => {
    const text = (e.clip.caption || e.clip.title || '').trim();
    if (!text) return;
    cues.push({
      start: e.start,
      end: Math.max(e.start + 0.4, e.end - 0.05),
      text: text.replace(/\n/g, '\n'),
    });
  });
  return cues
    .map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text}\n`)
    .join('\n');
}

export function buildGuide(proj, analysis) {
  const total = totalDuration(proj);
  const loc = timeline(proj);
  const aspect = ASPECTS[proj.aspect];
  const durations = loc.map((e) => e.dur);
  const avg = durations.reduce((a, b) => a + b, 0) / Math.max(1, durations.length);
  const rows = loc.map((e, i) => {
    const c = e.clip;
    const label = (c.title || c.caption || c.kicker || c.name || '').replace(/\n/g, ' ').slice(0, 26);
    return `| ${pad2(i + 1)} | ${formatTime(e.start)} | ${e.dur.toFixed(1)}s | ${c.type === 'video' ? '영상' : c.type === 'card' ? '텍스트' : '사진'} | ${TRANSITIONS[c.transition] ? TRANSITIONS[c.transition].name : '컷'} | ${label} |`;
  });

  const lines = [];
  lines.push(`# ${proj.name} — 편집 가이드`);
  lines.push('');
  lines.push(`- 화면 ${aspect.label} · ${aspect.w}×${aspect.h} · 30fps`);
  lines.push(`- 길이 ${formatTime(total)} · 컷 ${proj.clips.length}개 · 평균 ${avg.toFixed(1)}초 (${Math.min(...durations).toFixed(1)}–${Math.max(...durations).toFixed(1)}초)`);
  lines.push(`- 테마 ${THEMES[proj.theme].name} · 톤 ${LOOKS[proj.look].name} · 자막 ${SUBTITLES[proj.subtitle].name}`);
  lines.push(`- 오디오 ${BGM[proj.bgm].name}${proj.userAudioName ? ` (사용자 음원: ${proj.userAudioName})` : ''} · 볼륨 ${Math.round((proj.bgmVolume ?? 0.5) * 100)}%`);
  lines.push('');
  lines.push('## 컷 구성');
  lines.push('');
  lines.push('| # | 시작 | 길이 | 소스 | 전환 | 자막 |');
  lines.push('|---|---|---|---|---|---|');
  lines.push(...rows);
  lines.push('');
  lines.push('## 톤 · 색');
  lines.push('');
  lines.push(`- 색감은 프로젝트 전체에 한 가지(${LOOKS[proj.look].name})만 씁니다. 컷마다 다른 필터를 섞으면 이질감이 납니다.`);
  lines.push(`- 보정값 brightness ${proj.grade.brightness} · contrast ${proj.grade.contrast} · saturation ${proj.grade.saturation}`);
  if (LOOKS[proj.look].grain) lines.push('- 필름 입자는 6~8%만. 10%를 넘기면 압축 노이즈로 보입니다.');
  lines.push('');
  lines.push('## 소리');
  lines.push('');
  lines.push('- 컷 경계마다 원음 0.22초 페이드 인 / 0.30초 페이드 아웃. 잘린 티가 나지 않습니다.');
  lines.push(`- BGM은 ${BGM[proj.bgm].name}, 시작 0.9초 · 끝 1.2초 페이드.`);
  lines.push('- 자막이 나올 때 BGM을 3dB 정도 눌러 주면 말이 또렷해집니다(외부 편집에서 마무리).');
  lines.push('');
  lines.push('## 자막');
  lines.push('');
  lines.push(`- 스타일 ${SUBTITLES[proj.subtitle].name} — 흰 글자 + 얇은 그림자. 형광·그라데이션·외곽선 금지.`);
  lines.push('- 한 줄 19자(제목) / 27자(자막) 이내. 넘으면 두 줄로 끊지 말고 문장을 줄이십시오.');
  lines.push('- 세이프 마진: 위아래 8%. 릴스 UI에 가리지 않습니다.');
  lines.push('');
  lines.push('## 올리는 곳');
  lines.push('');
  lines.push('- 릴스·쇼츠·틱톡: 9:16, 첫 3초에 결론. 업로드 후 자동 자막은 끄고 이 자막을 씁니다.');
  lines.push('- 파일: MP4(H.264)가 가장 넓게 열립니다. 소리 코덱이 Opus라 일부 편집 프로그램에서 무음으로 보이면 WebM을 쓰십시오.');
  lines.push('- 썸네일: 내보내기 화면의 "현재 프레임 PNG"로 뽑아 같이 납품합니다.');
  lines.push('');
  if (proj.mode === 'shop') {
    lines.push('## 쇼핑 숏츠 체크');
    lines.push('');
    lines.push('- 첫 2.5초에 불편이 그대로 보여야 합니다. 제품은 3초 뒤에 나와도 됩니다.');
    lines.push('- 가격은 한 화면에 한 번만, 크게. 할인율보다 실제 결제 금액을 먼저 보여 주십시오.');
    lines.push('- CTA는 마지막 컷에 한 곳만. 링크가 여러 개면 아무도 누르지 않습니다.');
    lines.push('- 제휴 고지: 설명란에 "이 영상은 제휴 활동으로 수수료를 받을 수 있습니다"를 넣으십시오.');
    lines.push('');
  }
  if (analysis) {
    lines.push('## 진단 결과');
    lines.push('');
    lines.push(`- 점수 ${analysis.score}/100 (${analysis.grade}) · 걸린 항목 ${analysis.issues.length}개`);
    for (const it of analysis.issues) {
      lines.push(`- [${it.label}] ${it.fieldName}: ${String(it.src).replace(/\n/g, ' ').slice(0, 60)}`);
    }
    lines.push('');
  }
  lines.push('## 납품 체크');
  lines.push('');
  lines.push('- [ ] 실제 전화·주소·계정으로 바꿨는가');
  lines.push('- [ ] 첫 3초에 무엇을 파는지 보이는가');
  lines.push('- [ ] 마지막 컷에 다음 행동(연락·구매·구독)이 있는가');
  lines.push('- [ ] 세로 영상이 릴스 UI에 가리지 않는가');
  lines.push('- [ ] 소리가 들어 있는가 (무음 렌더 금지)');
  lines.push('');
  return lines.join('\n');
}

export function thumbnailName(proj, index) {
  const base = (proj.name || 'cutroom').replace(/[^\w가-힣]+/g, '-').replace(/^-|-$/g, '');
  return `${base}-${pad2(index + 1)}.png`;
}
