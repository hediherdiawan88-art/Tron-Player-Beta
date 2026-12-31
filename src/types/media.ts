export type MediaKind = 'audio' | 'video';

export type ComputeMode = 'auto' | 'npu' | 'gpu' | 'eco';

export type VisualizerMode = 'bars' | 'wave' | 'radial' | 'particles' | 'spectrum-eq' | 'tunnel' | 'prism' | 'ribbons' | 'orbit' | 'milkdrop';

export type RepeatMode = 'off' | 'all' | 'one';

export type WorkspaceTab = 'player' | 'equalizer' | 'lyrics' | 'engine';

export interface LyricLine {
  time: number;
  text: string;
  words?: {time:number;text:string}[];
}

export interface SubtitleCue {id:string;start:number;end:number;text:string;translation?:string;}

export interface MediaTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  kind: MediaKind;
  format: string;
  src: string;
  coverUrl?: string;
  coverScale?: number;
  lrcText?: string;
  isDemo?: boolean;
  demoSynthId?: 'midnight' | 'horizon' | 'velvet' | 'cinema_shader';
  isLocalFile?: boolean;
  savedLocal?: boolean;
  isStreamUrl?: boolean;
  codecCache?: string;
  codecMode?: string;
  subtitleSource?: string;
  subtitleSize?: number;
  subtitles?: SubtitleCue[];
  subtitleCoverage?: number[];
  subtitleBackend?: string;
}

export interface EqPreset {
  id: string;
  name: string;
  bands: number[];
  preamp: number;
  bassBoost: number;
  vocalClarity: number;
  trebleAir: number;
  stereoWidth: number;
  compressorEnabled: boolean;
  compressorThreshold: number;
  compressorRatio: number;
  isCustom?: boolean;
}

export interface AudioDspSettings {
  enabled: boolean;
  bands: number[]; // 10 bands: 31Hz..16kHz in dB (-12 to +12)
  preamp: number; // -12 to +12 dB
  bassBoost: number; // 0 to 12 dB
  vocalClarity: number; // 0 to 10 dB
  trebleAir: number; // 0 to 10 dB
  stereoWidth: number; // 0 to 1.8 (1.0 = normal)
  compressorEnabled: boolean;
  compressorThreshold: number; // -40 to 0 dB
  compressorRatio: number; // 1 to 12
  activePresetId: string;
}

export interface VideoShaderSettings {
  enabled: boolean;
  sharpness: number; // 0 to 1.5
  contrast: number; // 0.6 to 1.6
  brightness: number; // -0.35 to 0.35
  saturation: number; // 0 to 2.0
  gamma: number; // 0.6 to 1.6
  denoise: number; // 0 to 1.0
  hdrToneMap: number; // 0 to 1.0
  splitCompare: boolean;
  splitPosition: number; // 0 to 1
}

export interface HardwareCapabilities {
  npuAvailable: boolean;
  npuLabel: string;
  webGpuAvailable: boolean;
  webGpuAdapter: string;
  webgl2Available: boolean;
  gpuRenderer: string;
  cpuThreads: number;
  sampleRate: number | null;
  audioLatencyHint: string;
}

export interface AudioAnalysisStats {
  bassEnergy: number;
  midEnergy: number;
  trebleEnergy: number;
  rmsLevel: number;
  peakLevel: number;
  crestFactor: number;
}

export interface VideoAnalysisStats {
  avgLuma: number;
  contrastSpread: number;
  avgSaturation: number;
  shadowRatio: number;
  highlightRatio: number;
}

export interface AiEnhanceResponse {
  profileName: string;
  audio: {
    eqBands: number[];
    preamp: number;
    bassBoost: number;
    vocalClarity: number;
    trebleAir: number;
    compressorThreshold: number;
    compressorRatio: number;
    stereoWidth: number;
  };
  video: {
    sharpness: number;
    contrast: number;
    brightness: number;
    saturation: number;
    gamma: number;
    denoise: number;
    hdrToneMap: number;
  };
  summary: string;
  recommendedEngine: 'auto' | 'npu' | 'gpu';
}

export const EQ_FREQUENCIES = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

export const EQ_LABELS = ['31', '62', '125', '250', '500', '1K', '2K', '4K', '8K', '16K'] as const;

export const DEFAULT_PRESETS: EqPreset[] = [
  {
    id: 'flat',
    name: 'Flat Referensi',
    bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    preamp: 0,
    bassBoost: 0,
    vocalClarity: 0,
    trebleAir: 0,
    stereoWidth: 1.0,
    compressorEnabled: false,
    compressorThreshold: -18,
    compressorRatio: 3,
  },
  {
    id: 'studio-clarity',
    name: 'Kejernihan Studio',
    bands: [1.5, 1.0, 0.5, -0.5, 0, 1.5, 2.5, 3.0, 2.5, 2.0],
    preamp: -1,
    bassBoost: 1.5,
    vocalClarity: 2.5,
    trebleAir: 2.0,
    stereoWidth: 1.15,
    compressorEnabled: true,
    compressorThreshold: -16,
    compressorRatio: 2.5,
  },
  {
    id: 'bass-studio',
    name: 'Bass Dalam',
    bands: [6.0, 5.5, 4.0, 1.5, -0.5, 0, 1.0, 1.5, 1.5, 1.0],
    preamp: -2.5,
    bassBoost: 4.5,
    vocalClarity: 1.0,
    trebleAir: 1.0,
    stereoWidth: 1.1,
    compressorEnabled: true,
    compressorThreshold: -14,
    compressorRatio: 3.5,
  },
  {
    id: 'vocal-focus',
    name: 'Vokal Jernih',
    bands: [-2.0, -1.5, -0.5, 1.0, 2.5, 4.0, 4.0, 2.5, 1.0, 0.5],
    preamp: -1.5,
    bassBoost: 0,
    vocalClarity: 4.5,
    trebleAir: 1.5,
    stereoWidth: 1.0,
    compressorEnabled: true,
    compressorThreshold: -20,
    compressorRatio: 3.0,
  },
  {
    id: 'cinema',
    name: 'Sinema',
    bands: [4.5, 3.5, 2.0, 0, -0.5, 1.5, 2.5, 3.0, 2.5, 2.0],
    preamp: -2.0,
    bassBoost: 3.5,
    vocalClarity: 3.0,
    trebleAir: 2.5,
    stereoWidth: 1.35,
    compressorEnabled: true,
    compressorThreshold: -22,
    compressorRatio: 4.0,
  },
  {
    id: 'acoustic',
    name: 'Akustik',
    bands: [2.0, 1.5, 1.0, 0.5, 1.0, 2.0, 2.5, 2.0, 2.5, 1.5],
    preamp: -1.0,
    bassBoost: 1.0,
    vocalClarity: 2.0,
    trebleAir: 2.5,
    stereoWidth: 1.15,
    compressorEnabled: false,
    compressorThreshold: -18,
    compressorRatio: 2.2,
  },
  {
    id: 'electronic',
    name: 'Elektronik',
    bands: [5.0, 4.0, 2.0, 0, -1.0, 0.5, 2.0, 3.5, 4.0, 3.5],
    preamp: -2.0,
    bassBoost: 3.0,
    vocalClarity: 0.5,
    trebleAir: 3.0,
    stereoWidth: 1.3,
    compressorEnabled: true,
    compressorThreshold: -15,
    compressorRatio: 3.8,
  },
  {
    id: 'night-mode',
    name: 'Malam Hari',
    bands: [-3.0, -2.0, 0, 1.0, 1.5, 2.0, 1.5, 0.5, -1.0, -2.0],
    preamp: 0,
    bassBoost: 0,
    vocalClarity: 2.5,
    trebleAir: 0,
    stereoWidth: 0.9,
    compressorEnabled: true,
    compressorThreshold: -28,
    compressorRatio: 6.0,
  },
];

export const DEFAULT_AUDIO_DSP: AudioDspSettings = {
  enabled: true,
  bands: [1.5, 1.0, 0.5, -0.5, 0, 1.5, 2.5, 3.0, 2.5, 2.0],
  preamp: -1,
  bassBoost: 1.5,
  vocalClarity: 2.5,
  trebleAir: 2.0,
  stereoWidth: 1.15,
  compressorEnabled: true,
  compressorThreshold: -16,
  compressorRatio: 2.5,
  activePresetId: 'studio-clarity',
};

export const DEFAULT_VIDEO_SHADER: VideoShaderSettings = {
  enabled: true,
  sharpness: 0.35,
  contrast: 1.08,
  brightness: 0.02,
  saturation: 1.1,
  gamma: 1.0,
  denoise: 0.15,
  hdrToneMap: 0.22,
  splitCompare: false,
  splitPosition: 0.5,
};

