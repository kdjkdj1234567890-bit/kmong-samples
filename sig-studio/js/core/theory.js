// 음악 기초: 음이름·주파수·스케일·코드.

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function midiToFreq(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

export function noteName(m) {
  return NOTE_NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
}

export const QUAL = {
  m: [0, 3, 7],
  maj: [0, 4, 7],
  '5': [0, 7, 12],
  m7: [0, 3, 7, 10],
  maj7: [0, 4, 7, 11],
  '7': [0, 4, 7, 10],
  m9: [0, 3, 7, 10, 14],
  add9: [0, 4, 7, 14],
  sus2: [0, 2, 7, 12],
};

export function chordNotes(rootMidi, quality) {
  return QUAL[quality].map((i) => rootMidi + i);
}

// 코러스: 코드톤을 살짝 벌려 3화음보다 넓게. (스튜디오 스택)
export function voiceChord(rootMidi, quality, spread = 0) {
  const q = QUAL[quality];
  return q.map((i, k) => rootMidi + i + (k >= 2 ? spread : 0));
}

// 스케일 위의 도수 이동(모티프 생성용)
export function scaleStep(pitchClasses, rootPc, degree, octave = 4) {
  const n = pitchClasses.length;
  const oct = Math.floor(degree / n);
  const idx = ((degree % n) + n) % n;
  return 12 * (octave + 1) + rootPc + pitchClasses[idx] + 12 * oct;
}

// 모티프를 조성 안에 머무르게 — 코드톤에 가까운 음으로 당긴다.
export function snapToScale(midi, pitchClasses, rootPc) {
  const pc = ((midi % 12) + 12) % 12;
  const rel = ((pc - rootPc) % 12 + 12) % 12;
  if (pitchClasses.includes(rel)) return midi;
  for (let d = 1; d <= 6; d++) {
    const up = rel + d, down = rel - d;
    if (pitchClasses.includes(((up % 12) + 12) % 12)) return midi + d;
    if (pitchClasses.includes(((down % 12) + 12) % 12)) return midi - d;
  }
  return midi;
}

export const SCALES = {
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  minorPent: [0, 3, 5, 7, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
  majorPent: [0, 2, 4, 7, 9],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
};
