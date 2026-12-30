import type { MediaTrack } from '../types/media';

const SAMPLE_RATE = 22050;
const wavCache = new Map<string, string>();

function encodeWav(left: Float32Array, right: Float32Array, sampleRate: number): Blob {
  const numFrames = left.length;
  const numChannels = 2;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = numFrames * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    view.setInt16(offset + 2, r < 0 ? r * 0x8000 : r * 0x7fff, true);
    offset += 4;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function midiToFreq(note: number): number {
  return 440 * Math.pow(2, (note - 69) / 12);
}

/**
 * Generates genuinely musical, warm stereo WAV audio Blobs right in the browser
 * so Tron Player works instantaneously on first load with real EQ & FFT spectrums.
 */
export function synthesizeDemoWav(kind: NonNullable<MediaTrack['demoSynthId']>): string {
  const cached = wavCache.get(kind);
  if (cached) return cached;

  const durationSec = kind === 'cinema_shader' ? 38 : 44;
  const totalSamples = SAMPLE_RATE * durationSec;
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  const bpm = kind === 'midnight' ? 92 : kind === 'horizon' ? 76 : kind === 'velvet' ? 84 : 100;
  const beatDur = 60 / bpm;

  // Chord progressions in MIDI
  const progressions: Record<NonNullable<MediaTrack['demoSynthId']>, number[][]> = {
    midnight: [
      [45, 52, 57, 60, 64], // Am9
      [41, 48, 53, 57, 60], // Fmaj7
      [48, 55, 60, 64, 67], // Cmaj7
      [43, 50, 55, 59, 62], // G6
    ],
    horizon: [
      [48, 55, 62, 64, 67], // Cadd9
      [45, 52, 57, 60, 64], // Am7
      [41, 48, 52, 57, 60], // Fmaj7
      [43, 50, 55, 60, 62], // Gsus4
    ],
    velvet: [
      [50, 57, 62, 65, 69], // Dm9
      [43, 50, 55, 58, 62], // Gm7
      [48, 55, 60, 64, 67], // Cmaj7
      [45, 52, 57, 61, 64], // A7
    ],
    cinema_shader: [
      [40, 47, 52, 55, 59], // Em9
      [48, 55, 60, 64, 67], // Cmaj7
      [43, 50, 55, 59, 62], // G
      [47, 54, 59, 62, 66], // Bm7
    ],
  };

  const chords = progressions[kind];
  const barDur = beatDur * 4;

  // Subtle delay buffer for airy space
  const delaySamples = Math.floor(SAMPLE_RATE * beatDur * 0.75);

  for (let i = 0; i < totalSamples; i++) {
    const t = i / SAMPLE_RATE;
    const barIdx = Math.floor(t / barDur) % chords.length;
    const barPos = (t % barDur) / barDur;
    const beatPos = (t % beatDur) / beatDur;
    const chord = chords[barIdx];

    // Smooth global fade in/out
    const fadeIn = Math.min(1, t / 2.2);
    const fadeOut = Math.min(1, (durationSec - t) / 2.8);
    const envMaster = fadeIn * fadeOut;

    // Warm stereo pad voices
    let padL = 0;
    let padR = 0;
    const swell = 0.55 + 0.45 * Math.sin(Math.PI * barPos);
    for (let v = 0; v < chord.length; v++) {
      const f = midiToFreq(chord[v]);
      const detune = (v % 2 === 0 ? 1 : -1) * 0.0022;
      const wL = Math.sin(2 * Math.PI * f * (1 + detune) * t) + 0.28 * Math.sin(4 * Math.PI * f * t);
      const wR = Math.sin(2 * Math.PI * f * (1 - detune) * t + 0.4) + 0.28 * Math.sin(4 * Math.PI * f * t + 0.25);
      const pan = v / Math.max(1, chord.length - 1);
      padL += wL * (1 - pan * 0.55);
      padR += wR * (0.45 + pan * 0.55);
    }
    padL *= (0.09 / chord.length) * swell;
    padR *= (0.09 / chord.length) * swell;

    // Deep sub bass pulse
    const rootFreq = midiToFreq(chord[0] - 12);
    const bassEnv =
      kind === 'horizon'
        ? 0.5 + 0.5 * Math.sin(Math.PI * barPos)
        : Math.exp(-beatPos * (kind === 'cinema_shader' ? 3.2 : 2.1));
    const bass =
      (Math.sin(2 * Math.PI * rootFreq * t) + 0.22 * Math.sin(4 * Math.PI * rootFreq * t)) * 0.22 * bassEnv;

    // Gentle arpeggio / electric piano melody
    const arpStep = Math.floor(t / (beatDur * 0.5));
    const arpLocal = (t % (beatDur * 0.5)) / (beatDur * 0.5);
    const arpPattern = [0, 2, 3, 4, 2, 3, 1, 4];
    const arpNote = chord[arpPattern[arpStep % arpPattern.length]] + (arpStep % 16 >= 8 ? 12 : 0);
    const arpFreq = midiToFreq(arpNote);
    const arpEnv = Math.exp(-arpLocal * (kind === 'velvet' ? 4.8 : 6.2)) * (kind === 'horizon' ? 0.65 : 1);
    const arpTone =
      Math.sin(2 * Math.PI * arpFreq * t) * 0.8 +
      Math.sin(2 * Math.PI * arpFreq * 2 * t) * 0.16 * Math.exp(-arpLocal * 9);
    const arpPan = 0.5 + 0.35 * Math.sin(arpStep * 1.1);
    const arpL = arpTone * arpEnv * 0.12 * (1 - arpPan);
    const arpR = arpTone * arpEnv * 0.12 * arpPan;

    // Soft studio kick & hi-hat shimmer for rhythmic tracks
    let kick = 0;
    let hat = 0;
    if (kind === 'midnight' || kind === 'cinema_shader' || kind === 'velvet') {
      const beatNum = Math.floor(t / beatDur) % 4;
      const isKickBeat = kind === 'velvet' ? beatNum === 0 || beatNum === 2 : beatNum === 0 || beatNum === 2 || (kind === 'cinema_shader' && beatNum === 3);
      if (isKickBeat && beatPos < 0.38) {
        const kt = beatPos * beatDur;
        const kFreq = 46 + 98 * Math.exp(-kt * 26);
        kick = Math.sin(2 * Math.PI * kFreq * kt) * Math.exp(-kt * 11) * 0.28;
      }
      const hatPos = (t % (beatDur * 0.5)) / (beatDur * 0.5);
      if (hatPos < 0.08 && kind !== 'velvet') {
        const noise = Math.sin(i * 12.9898) * Math.cos(i * 78.233);
        hat = noise * Math.exp(-hatPos * 60) * 0.032;
      }
    }

    let sampleL = padL + bass + arpL + kick + hat * 0.8;
    let sampleR = padR + bass + arpR + kick + hat * 1.1;

    // Ping-pong echo tail
    if (i >= delaySamples) {
      sampleL += right[i - delaySamples] * 0.24;
      sampleR += left[i - delaySamples] * 0.24;
    }

    left[i] = Math.tanh(sampleL * envMaster * 1.15);
    right[i] = Math.tanh(sampleR * envMaster * 1.15);
  }

  const blob = encodeWav(left, right, SAMPLE_RATE);
  const url = URL.createObjectURL(blob);
  wavCache.set(kind, url);
  return url;
}

export const INITIAL_DEMO_TRACKS: MediaTrack[] = [
  {
    id: 'demo-midnight',
    title: 'Prisma Malam',
    artist: 'Ardian Kusuma',
    album: 'Studio Referensi I',
    duration: 44,
    kind: 'audio',
    format: 'WAV · 22kHz Stereo',
    src: '',
    coverUrl: '/src/assets/images/cover_midnight_signal_1798603929565.jpg',
    isDemo: true,
    demoSynthId: 'midnight',
    lrcText: `[00:01.50]Cahaya tipis membelah kaca ruang sunyi
[00:06.20]Bayang biru jatuh di atas meja batu
[00:11.00]Detak waktu melambat mengikuti nada rendah
[00:16.40]Setiap frekuensi menemukan tempatnya
[00:21.80]Biarkan gema melayang tanpa batas ruang
[00:27.50]Sunyi menjadi jernih saat suara bernapas
[00:33.20]Hingga fajar menyentuh sudut jendela
[00:38.50]Harmoni tetap hidup di dalam hening`,
  },
  {
    id: 'demo-horizon',
    title: 'Garis Cakrawala',
    artist: 'Nadia Larasati',
    album: 'Sesi Akustik Utara',
    duration: 44,
    kind: 'audio',
    format: 'WAV · 22kHz Stereo',
    src: '',
    coverUrl: '/src/assets/images/cover_horizon_acoustic_1798603930209.jpg',
    coverScale: 1.12,
    isDemo: true,
    demoSynthId: 'horizon',
    lrcText: `[00:02.00]Ombak hitam merapat ke tepi kabut senja
[00:07.80]Langit perak menyimpan dingin yang tenang
[00:13.40]Tak ada tergesa di antara bukit dan air
[00:19.00]Hanya napas angin dan senar yang bergetar
[00:24.80]Kita menatap jauh ke ujung cakrawala
[00:30.40]Di mana suara lembut berubah menjadi cahaya
[00:36.20]Simpan langkah ini dalam memori hangat
[00:40.20]Sampai malam kembali membawa pulang`,
  },
  {
    id: 'demo-velvet',
    title: 'Sorot Beton Hangat',
    artist: 'Raka Mahendra',
    album: 'Ruang Konser Brutalis',
    duration: 44,
    kind: 'audio',
    format: 'WAV · 22kHz Stereo',
    src: '',
    coverUrl: '/src/assets/images/cover_velvet_cinema_1798603931133.jpg',
    isDemo: true,
    demoSynthId: 'velvet',
    lrcText: `[00:01.80]Debu emas menari di satu garis cahaya
[00:06.80]Dinding beton memantul hangatnya nada
[00:12.00]Kursi kosong menjadi saksi alunan senar
[00:17.50]Suara rendah bergetar pelan di dada
[00:22.80]Bukan tentang keras, namun tentang rasa
[00:28.40]Detail kecil hidup di balik bayangan gelap
[00:34.00]Setiap gema turun perlahan di lantai kayu
[00:39.00]Menutup ruang dengan tenang yang utuh`,
  },
  {
    id: 'demo-cinema',
    title: 'Uji Visual Shader GPU',
    artist: 'Tron Mastering Stage',
    album: 'Demonstrasi Video & HDR',
    duration: 38,
    kind: 'video',
    format: 'Shader WebGL2 · Live',
    src: '',
    coverUrl: '/src/assets/images/backdrop_video_stage_1798603930784.jpg',
    isDemo: true,
    demoSynthId: 'cinema_shader',
    lrcText: `[00:01.00]Panggung visual shader GPU aktif secara real-time
[00:06.50]Coba geser perbandingan Sebelum / Sesudah pada layar
[00:12.00]Ubah ketajaman, HDR tone map, dan denoise di tab Mesin AI
[00:18.00]Tekan Peningkatan AI Otomatis untuk kalibrasi gambar & suara
[00:24.50]Atau seret file MP4, WebM, MOV, MKV milik Anda ke jendela ini
[00:31.50]Seluruh efek warna dan ketajaman dijalankan langsung oleh GPU`,
  },
];
