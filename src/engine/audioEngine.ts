import {
  EQ_FREQUENCIES,
  type AudioAnalysisStats,
  type AudioDspSettings,
} from '../types/media';

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

/**
 * Real-time Web Audio API DSP graph:
 * Source -> Preamp -> 10-band Peaking EQ -> Bass Shelf -> Vocal Presence -> Treble Air
 * -> Stereo Width (Mid/Side Matrix) -> Adaptive Dynamics Compressor -> Master Analyser -> Destination
 */
export class TronAudioEngine {
  private ctx: AudioContext | null = null;
  private sourceMap = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();
  private currentSource: MediaElementAudioSourceNode | null = null;

  private inputGain: GainNode | null = null;
  private bypassDryGain: GainNode | null = null;
  private dspWetGain: GainNode | null = null;
  private preampNode: GainNode | null = null;
  private eqNodes: BiquadFilterNode[] = [];
  private bassNode: BiquadFilterNode | null = null;
  private vocalNode: BiquadFilterNode | null = null;
  private trebleNode: BiquadFilterNode | null = null;

  // Mid/Side Stereo Width
  private splitter: ChannelSplitterNode | null = null;
  private merger: ChannelMergerNode | null = null;
  private midL: GainNode | null = null;
  private midR: GainNode | null = null;
  private sideL: GainNode | null = null;
  private sideR: GainNode | null = null;
  private outLFromMid: GainNode | null = null;
  private outRFromMid: GainNode | null = null;
  private outLFromSide: GainNode | null = null;
  private outRFromSide: GainNode | null = null;

  private compressor: DynamicsCompressorNode | null = null;
  private compBypass: GainNode | null = null;
  private compWet: GainNode | null = null;

  private masterGain: GainNode | null = null;
  public analyser: AnalyserNode | null = null;

  private freqBuffer: Uint8Array<ArrayBuffer> | null = null;
  private timeBuffer: Uint8Array<ArrayBuffer> | null = null;

  private lastSettings: AudioDspSettings | null = null;

  public getSampleRate(): number | null {
    return this.ctx ? this.ctx.sampleRate : null;
  }

  public ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
      this.buildGraph(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private buildGraph(ctx: AudioContext) {
    this.inputGain = ctx.createGain();
    this.bypassDryGain = ctx.createGain();
    this.dspWetGain = ctx.createGain();

    this.preampNode = ctx.createGain();

    this.eqNodes = EQ_FREQUENCIES.map((freq, idx) => {
      const filter = ctx.createBiquadFilter();
      filter.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
      filter.frequency.value = freq;
      filter.Q.value = idx === 0 || idx === EQ_FREQUENCIES.length - 1 ? 0.7 : 1.35;
      filter.gain.value = 0;
      return filter;
    });

    this.bassNode = ctx.createBiquadFilter();
    this.bassNode.type = 'lowshelf';
    this.bassNode.frequency.value = 95;
    this.bassNode.gain.value = 0;

    this.vocalNode = ctx.createBiquadFilter();
    this.vocalNode.type = 'peaking';
    this.vocalNode.frequency.value = 2600;
    this.vocalNode.Q.value = 1.1;
    this.vocalNode.gain.value = 0;

    this.trebleNode = ctx.createBiquadFilter();
    this.trebleNode.type = 'highshelf';
    this.trebleNode.frequency.value = 9500;
    this.trebleNode.gain.value = 0;

    // Mid/Side Stereo Widener
    this.splitter = ctx.createChannelSplitter(2);
    this.merger = ctx.createChannelMerger(2);

    this.midL = ctx.createGain();
    this.midR = ctx.createGain();
    this.sideL = ctx.createGain();
    this.sideR = ctx.createGain();
    this.midL.gain.value = 0.5;
    this.midR.gain.value = 0.5;
    this.sideL.gain.value = 0.5;
    this.sideR.gain.value = -0.5;

    this.outLFromMid = ctx.createGain();
    this.outRFromMid = ctx.createGain();
    this.outLFromSide = ctx.createGain();
    this.outRFromSide = ctx.createGain();

    this.outLFromMid.gain.value = 1.0;
    this.outRFromMid.gain.value = 1.0;
    this.outLFromSide.gain.value = 1.0;
    this.outRFromSide.gain.value = -1.0;

    this.splitter.connect(this.midL, 0);
    this.splitter.connect(this.midR, 1);
    this.splitter.connect(this.sideL, 0);
    this.splitter.connect(this.sideR, 1);

    this.midL.connect(this.outLFromMid);
    this.midR.connect(this.outLFromMid);
    this.midL.connect(this.outRFromMid);
    this.midR.connect(this.outRFromMid);

    this.sideL.connect(this.outLFromSide);
    this.sideR.connect(this.outLFromSide);
    this.sideL.connect(this.outRFromSide);
    this.sideR.connect(this.outRFromSide);

    this.outLFromMid.connect(this.merger, 0, 0);
    this.outLFromSide.connect(this.merger, 0, 0);
    this.outRFromMid.connect(this.merger, 0, 1);
    this.outRFromSide.connect(this.merger, 0, 1);

    // Compressor with dry/wet toggle
    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.knee.value = 18;
    this.compressor.attack.value = 0.008;
    this.compressor.release.value = 0.16;
    this.compressor.threshold.value = -16;
    this.compressor.ratio.value = 2.5;

    this.compBypass = ctx.createGain();
    this.compWet = ctx.createGain();

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 1.0;

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.82;
    this.analyser.minDecibels = -95;
    this.analyser.maxDecibels = -12;

    this.freqBuffer = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
    this.timeBuffer = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));

    // Dry path (bypass EQ)
    this.inputGain.connect(this.bypassDryGain);
    this.bypassDryGain.connect(this.masterGain);

    // Wet DSP path
    this.inputGain.connect(this.preampNode);
    let node: AudioNode = this.preampNode;
    for (const eq of this.eqNodes) {
      node.connect(eq);
      node = eq;
    }
    node.connect(this.bassNode);
    this.bassNode.connect(this.vocalNode);
    this.vocalNode.connect(this.trebleNode);
    this.trebleNode.connect(this.splitter);

    this.merger.connect(this.compBypass);
    this.merger.connect(this.compressor);
    this.compressor.connect(this.compWet);

    this.compBypass.connect(this.dspWetGain);
    this.compWet.connect(this.dspWetGain);
    this.dspWetGain.connect(this.masterGain);

    this.masterGain.connect(this.analyser);
    this.analyser.connect(ctx.destination);

    if (this.lastSettings) {
      this.applySettings(this.lastSettings);
    } else {
      this.bypassDryGain.gain.value = 0;
      this.dspWetGain.gain.value = 1;
      this.compBypass.gain.value = 0;
      this.compWet.gain.value = 1;
    }
  }

  public attachElement(el: HTMLMediaElement) {
    const ctx = this.ensureContext();
    if (!this.inputGain) return;

    let src = this.sourceMap.get(el);
    if (!src) {
      try {
        src = ctx.createMediaElementSource(el);
        this.sourceMap.set(el, src);
      } catch {
        return;
      }
    }

    if (this.currentSource && this.currentSource !== src) {
      try {
        this.currentSource.disconnect(this.inputGain);
      } catch {
        // ignore if already disconnected
      }
    }

    if (this.currentSource !== src) {
      src.connect(this.inputGain);
      this.currentSource = src;
    }
  }

  public setFftSize(size: number) {
    if (!this.analyser) return;
    if (this.analyser.fftSize !== size) {
      this.analyser.fftSize = size;
      this.freqBuffer = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
      this.timeBuffer = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));
    }
  }

  public applySettings(settings: AudioDspSettings) {
    this.lastSettings = settings;
    if (!this.ctx || !this.preampNode || !this.bassNode || !this.vocalNode || !this.trebleNode) return;
    const now = this.ctx.currentTime;
    const ramp = 0.04;

    if (this.bypassDryGain && this.dspWetGain) {
      this.bypassDryGain.gain.setTargetAtTime(settings.enabled ? 0 : 1, now, ramp);
      this.dspWetGain.gain.setTargetAtTime(settings.enabled ? 1 : 0, now, ramp);
    }

    // Bound estimated EQ boost to preserve headroom before the compressor.
    const peakBoost=Math.max(0,...settings.bands.map(n=>Number.isFinite(n)?Math.max(-12,Math.min(12,n)):0))+
      Math.max(0,settings.bassBoost,settings.vocalClarity,settings.trebleAir)+Math.max(0,20*Math.log10(Math.max(1,settings.stereoWidth)));
    const safePreamp = Math.min(Number.isFinite(settings.preamp)?settings.preamp:0,-peakBoost-0.5);
    this.preampNode.gain.setTargetAtTime(dbToLinear(Math.max(-30,safePreamp)), now, ramp);

    this.eqNodes.forEach((filter, i) => {
      const gain = settings.bands[i] ?? 0;
      filter.gain.setTargetAtTime(Math.max(-12, Math.min(12, gain)), now, ramp);
    });

    this.bassNode.gain.setTargetAtTime(Math.max(0, Math.min(12, settings.bassBoost)), now, ramp);
    this.vocalNode.gain.setTargetAtTime(Math.max(0, Math.min(10, settings.vocalClarity)), now, ramp);
    this.trebleNode.gain.setTargetAtTime(Math.max(0, Math.min(10, settings.trebleAir)), now, ramp);

    if (this.outLFromSide && this.outRFromSide) {
      const width = Math.max(0, Math.min(1.8, settings.stereoWidth));
      this.outLFromSide.gain.setTargetAtTime(width, now, ramp);
      this.outRFromSide.gain.setTargetAtTime(-width, now, ramp);
    }

    if (this.compressor && this.compBypass && this.compWet) {
      this.compressor.threshold.setTargetAtTime(Math.max(-40, Math.min(0, settings.compressorThreshold)), now, ramp);
      this.compressor.ratio.setTargetAtTime(Math.max(1, Math.min(12, settings.compressorRatio)), now, ramp);
      this.compBypass.gain.setTargetAtTime(settings.compressorEnabled ? 0 : 1, now, ramp);
      this.compWet.gain.setTargetAtTime(settings.compressorEnabled ? 1 : 0, now, ramp);
    }
  }

  public getFrequencyData(): Uint8Array<ArrayBuffer> | null {
    if (!this.analyser || !this.freqBuffer) return null;
    this.analyser.getByteFrequencyData(this.freqBuffer);
    return this.freqBuffer;
  }

  public getTimeDomainData(): Uint8Array<ArrayBuffer> | null {
    if (!this.analyser || !this.timeBuffer) return null;
    this.analyser.getByteTimeDomainData(this.timeBuffer);
    return this.timeBuffer;
  }

  public sampleAudioStats(): AudioAnalysisStats {
    const freq = this.getFrequencyData();
    const time = this.getTimeDomainData();
    if (!freq || !time || !this.ctx || !this.analyser) {
      return {
        bassEnergy: 0,
        midEnergy: 0,
        trebleEnergy: 0,
        rmsLevel: 0,
        peakLevel: 0,
        crestFactor: 0,
      };
    }

    const binHz = this.ctx.sampleRate / this.analyser.fftSize;
    let bassSum = 0;
    let bassCount = 0;
    let midSum = 0;
    let midCount = 0;
    let trebleSum = 0;
    let trebleCount = 0;

    for (let i = 0; i < freq.length; i++) {
      const hz = i * binHz;
      const val = freq[i] / 255;
      if (hz < 250) {
        bassSum += val;
        bassCount++;
      } else if (hz < 4000) {
        midSum += val;
        midCount++;
      } else if (hz < 16000) {
        trebleSum += val;
        trebleCount++;
      }
    }

    let sumSq = 0;
    let peak = 0;
    for (let i = 0; i < time.length; i++) {
      const sample = (time[i] - 128) / 128;
      sumSq += sample * sample;
      const abs = Math.abs(sample);
      if (abs > peak) peak = abs;
    }
    const rms = Math.sqrt(sumSq / time.length);
    const crest = rms > 0.001 ? Math.min(1, peak / (rms * 4)) : 0.4;

    const round = (n: number) => Math.round(n * 100) / 100;
    return {
      bassEnergy: round(bassCount ? bassSum / bassCount : 0),
      midEnergy: round(midCount ? midSum / midCount : 0),
      trebleEnergy: round(trebleCount ? trebleSum / trebleCount : 0),
      rmsLevel: round(rms),
      peakLevel: round(peak),
      crestFactor: round(crest),
    };
  }

  public dispose() {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

export const audioEngine = new TronAudioEngine();
