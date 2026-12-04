// WAV 인코딩 — 44.1k/48k, 16/24bit. 16bit는 TPDF 디더를 넣는다(방송 납품 표준).

export function encodeWav(chs, sampleRate, bitDepth = 24) {
  const n = chs[0].length;
  const channels = chs.length;
  const bytes = bitDepth / 8;
  const dataSize = n * channels * bytes;
  const buf = new ArrayBuffer(44 + dataSize);
  const v = new DataView(buf);
  const str = (off, s) => { for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); };

  str(0, 'RIFF');
  v.setUint32(4, 36 + dataSize, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, channels, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * channels * bytes, true);
  v.setUint16(32, channels * bytes, true);
  v.setUint16(34, bitDepth, true);
  str(36, 'data');
  v.setUint32(40, dataSize, true);

  let off = 44;
  const max = bitDepth === 16 ? 32767 : 8388607;
  const scale = bitDepth === 16 ? 32768 : 8388608;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < channels; c++) {
      let x = chs[c][i];
      if (bitDepth === 16) {
        // TPDF: 삼각분포 디더 ±1LSB
        x = x * scale + (Math.random() - Math.random());
        const s = Math.max(-32768, Math.min(32767, Math.round(x)));
        v.setInt16(off, s, true);
      } else {
        const s = Math.max(-8388608, Math.min(8388607, Math.round(x * scale)));
        v.setUint8(off, s & 0xff);
        v.setUint8(off + 1, (s >> 8) & 0xff);
        v.setUint8(off + 2, (s >> 16) & 0xff);
      }
      off += bytes;
    }
  }
  return buf;
}

export function wavBlob(chs, sampleRate, bitDepth = 24) {
  return new Blob([encodeWav(chs, sampleRate, bitDepth)], { type: 'audio/wav' });
}

export function parseWavHeader(buffer) {
  const v = new DataView(buffer);
  const tag = (off) => String.fromCharCode(v.getUint8(off), v.getUint8(off + 1), v.getUint8(off + 2), v.getUint8(off + 3));
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('RIFF/WAVE 아님');
  let off = 12, fmt = null, data = null;
  while (off + 8 <= buffer.byteLength) {
    const id = tag(off);
    const size = v.getUint32(off + 4, true);
    if (id === 'fmt ') {
      fmt = {
        format: v.getUint16(off + 8, true),
        channels: v.getUint16(off + 10, true),
        sampleRate: v.getUint32(off + 12, true),
        byteRate: v.getUint32(off + 16, true),
        blockAlign: v.getUint16(off + 20, true),
        bits: v.getUint16(off + 22, true),
      };
    } else if (id === 'data') {
      data = { offset: off + 8, size };
    }
    off += 8 + size + (size % 2);
  }
  if (!fmt || !data) throw new Error('fmt/data 청크 없음');
  return { ...fmt, dataOffset: data.offset, dataSize: data.size, seconds: data.size / fmt.byteRate };
}
