import type { ComputeMode, HardwareCapabilities } from '../types/media';

interface WebNNHandle {
  createContext?: (options?: { deviceType?: string; powerPreference?: string }) => Promise<unknown>;
}

interface WebGPUAdapterInfo {
  vendor?: string;
  architecture?: string;
  description?: string;
  device?: string;
}

interface WebGPUAdapterLike {
  info?: WebGPUAdapterInfo;
  requestAdapterInfo?: () => Promise<WebGPUAdapterInfo>;
}

interface WebGPUHandle {
  requestAdapter?: (options?: { powerPreference?: string }) => Promise<WebGPUAdapterLike | null>;
}

export async function probeHardwareCapabilities(sampleRate: number | null): Promise<HardwareCapabilities> {
  const nav = navigator as unknown as { ml?: WebNNHandle; gpu?: WebGPUHandle };
  let npuAvailable = false;
  let npuLabel = 'WebNN tidak terdeteksi di browser ini';

  if (nav.ml && typeof nav.ml.createContext === 'function') {
    try {
      await nav.ml.createContext({ deviceType: 'npu', powerPreference: 'low-power' });
      npuAvailable = true;
      npuLabel = 'WebNN NPU aktif';
    } catch {
      try {
        await nav.ml.createContext({ powerPreference: 'default' });
        npuAvailable = true;
        npuLabel = 'WebNN tersedia (mode adaptif)';
      } catch {
        npuAvailable = false;
        npuLabel = 'WebNN tersedia tetapi NPU belum diizinkan';
      }
    }
  }

  let webGpuAvailable = false;
  let webGpuAdapter = 'WebGPU tidak aktif';
  if (nav.gpu && typeof nav.gpu.requestAdapter === 'function') {
    try {
      const adapter = await nav.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (adapter) {
        webGpuAvailable = true;
        const info = adapter.info ?? (adapter.requestAdapterInfo ? await adapter.requestAdapterInfo() : undefined);
        const parts = [info?.vendor, info?.description || info?.architecture || info?.device].filter(Boolean);
        webGpuAdapter = parts.length > 0 ? parts.join(' · ') : 'Adapter WebGPU siap';
      }
    } catch {
      webGpuAvailable = false;
      webGpuAdapter = 'WebGPU diblokir atau tidak didukung';
    }
  }

  let webgl2Available = false;
  let gpuRenderer = 'Tidak terdeteksi';
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') as WebGL2RenderingContext | null;
    if (gl) {
      webgl2Available = true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) {
        gpuRenderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || 'WebGL2 Renderer');
      } else {
        gpuRenderer = String(gl.getParameter(gl.RENDERER) || 'WebGL2 Renderer');
      }
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    webgl2Available = false;
  }

  return {
    npuAvailable,
    npuLabel,
    webGpuAvailable,
    webGpuAdapter,
    webgl2Available,
    gpuRenderer,
    cpuThreads: navigator.hardwareConcurrency || 4,
    sampleRate,
    audioLatencyHint: 'interactive',
  };
}

export function resolveActivePipeline(mode: ComputeMode, caps: HardwareCapabilities | null): {
  aiPath: string;
  videoPath: string;
  audioPath: string;
  fftSize: number;
  targetFpsCap: number;
} {
  const hasNpu = Boolean(caps?.npuAvailable);
  const hasWebGpu = Boolean(caps?.webGpuAvailable);
  const hasWebgl2 = Boolean(caps?.webgl2Available);

  if (mode === 'eco') {
    return {
      aiPath: 'AI Server + DSP Ringan',
      videoPath: 'Filter CSS Hemat Daya',
      audioPath: 'Web Audio DSP (10-Band EQ)',
      fftSize: 512,
      targetFpsCap: 30,
    };
  }

  if (mode === 'gpu') {
    return {
      aiPath: hasWebGpu ? 'WebGPU + AI Server' : 'WebGL2 + AI Server',
      videoPath: hasWebgl2 ? 'Shader WebGL2 Penuh' : 'Filter CSS Standar',
      audioPath: 'Web Audio DSP (Presisi Tinggi)',
      fftSize: 2048,
      targetFpsCap: 60,
    };
  }

  if (mode === 'npu') {
    return {
      aiPath: hasNpu ? 'WebNN NPU + AI Server' : 'Fallback Adaptif + AI Server',
      videoPath: hasWebgl2 ? 'Shader WebGL2 (Beban Berat)' : 'Filter CSS Standar',
      audioPath: 'Web Audio DSP + Profiling Lokal',
      fftSize: 1024,
      targetFpsCap: 60,
    };
  }

  // auto hybrid
  return {
    aiPath: hasNpu ? 'WebNN NPU + AI Server' : hasWebGpu ? 'WebGPU + AI Server' : 'AI Server + Profiling Lokal',
    videoPath: hasWebgl2 ? 'Shader WebGL2 Real-Time' : 'Filter CSS Standar',
    audioPath: 'Web Audio DSP (10-Band EQ)',
    fftSize: 2048,
    targetFpsCap: 60,
  };
}
