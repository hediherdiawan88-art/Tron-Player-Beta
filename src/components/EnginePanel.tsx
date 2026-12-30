import { Cpu, RotateCcw, Sparkles, Sliders, MonitorPlay } from 'lucide-react';
import { DESKTOP } from '../engine/localEnhance';
import { resolveActivePipeline } from '../engine/hardwareEngine';
import type {
  AiEnhanceResponse,
  ComputeMode,
  HardwareCapabilities,
  VideoShaderSettings,
} from '../types/media';

interface EnginePanelProps {
  computeMode: ComputeMode;
  capabilities: HardwareCapabilities | null;
  shader: VideoShaderSettings;
  aiGoal: string;
  aiSummary: AiEnhanceResponse | null;
  aiError: string | null;
  isAiBusy: boolean;
  onComputeModeChange: (mode: ComputeMode) => void;
  onAiGoalChange: (goal: string) => void;
  onAiAutoEnhance: () => void;
  onShaderChange: (patch: Partial<VideoShaderSettings>) => void;
  onResetShader: () => void;
}

const COMPUTE_OPTIONS: { id: ComputeMode; title: string; desc: string }[] = [
  {
    id: 'auto',
    title: 'Otomatis (Hibrida)',
    desc: 'Mencoba WebNN NPU pada optimasi lokal; shader video GPU dan DSP audio Web Audio.',
  },
  {
    id: 'npu',
    title: 'Prioritas NPU',
    desc: 'Uji proyeksi profil melalui WebNN NPU. Jika tidak didukung, profil memakai CPU.',
  },
  {
    id: 'gpu',
    title: 'GPU Penuh',
    desc: 'Menjalankan shader WebGL2 presisi tinggi untuk ketajaman, denoise, dan HDR tone map.',
  },
  {
    id: 'eco',
    title: 'Hemat Daya',
    desc: 'Menurunkan resolusi FFT visualizer dan memakai filter CSS ringan.',
  },
];

const AI_GOALS = [
  'Keseimbangan studio jernih dan detail alami',
  'Vokal dan dialog film yang jelas',
  'Bass dalam dan dinamika bertenaga',
  'Sinema HDR tajam dan kontras filmis',
  'Akustik hangat santai malam hari',
];

export function EnginePanel({
  computeMode,
  capabilities,
  shader,
  aiGoal,
  aiSummary,
  aiError,
  isAiBusy,
  onComputeModeChange,
  onAiGoalChange,
  onAiAutoEnhance,
  onShaderChange,
  onResetShader,
}: EnginePanelProps) {
  const pipeline = resolveActivePipeline(computeMode, capabilities);

  return (
    <div className="space-y-8">
      {/* Header + AI Auto-Enhance Trigger */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#262B35] tracking-tight">
            Mesin AI & Akselerasi Perangkat Keras
          </h2>
          <p className="text-sm text-[#58616F] mt-0.5 max-w-2xl">
            Atur shader video GPU, DSP audio CPU, dan jalur proyeksi profil WebNN NPU/GPU yang opsional.
          </p>
        </div>

        <button
          type="button"
          onClick={onAiAutoEnhance}
          disabled={isAiBusy}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium pearl-primary bg-[#D65C26] text-white hover:bg-[#F4A66B] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Sparkles className="w-4 h-4" />
          {isAiBusy ? 'Menganalisis Media...' : DESKTOP?'Optimasi DSP Lokal':'Peningkatan AI Otomatis'}
        </button>
      </div>

      {/* AI Goal & Result */}
      <div className="bg-[#F2F4F7] border border-black/[0.08] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-medium text-[#262B35]">
            <Sparkles className="w-4 h-4 text-[#D65C26]" />
            <span>Target Optimasi AI</span>
          </div>
          <select
            value={aiGoal}
            onChange={(e) => onAiGoalChange(e.target.value)}
            className="bg-[#E6E9EE] border border-black/15 rounded-lg px-3 py-1.5 text-xs text-[#353B46] focus:outline-none focus:border-[#D65C26] max-w-full"
          >
            {AI_GOALS.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </div>

        {aiError && (
          <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">
            {aiError}
          </div>
        )}

        {aiSummary ? (
          <div className="pt-3 border-t border-black/[0.08] space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#58616F]">
              <span className="font-medium text-[#D65C26]">{aiSummary.profileName}</span>
              <span aria-hidden="true">·</span>
              <span>Rekomendasi mesin: {aiSummary.recommendedEngine.toUpperCase()}</span>
            </div>
            <p className="text-sm text-[#353B46] leading-relaxed">{aiSummary.summary}</p>
          </div>
        ) : (
          <p className="text-xs text-[#58616F] leading-relaxed">
            {DESKTOP?'Statistik audio dan video diproses di perangkat. Perhitungan profil mencoba WebNN sesuai mode; jika tidak didukung, CPU menjadi cadangan. Tidak ada media dikirim ke layanan AI.':'Saat tombol ditekan, statistik audio/video dikirim ke mesin AI server untuk optimasi profil.'}
          </p>
        )}
      </div>

      {/* Compute Routing Modes */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-sm font-medium text-[#262B35]">
          <Cpu className="w-4 h-4 text-[#535B69]" />
          <span>Mode Pemrosesan Utama</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {COMPUTE_OPTIONS.map((opt) => {
            const active = computeMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onComputeModeChange(opt.id)}
                className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#D65C26]/10 border-[#D65C26]/60 text-[#262B35]'
                    : 'bg-[#F2F4F7] border-black/[0.08] text-[#535B69] hover:border-black/20'
                }`}
              >
                <div className="text-sm font-semibold">{opt.title}</div>
                <p className="text-xs text-[#58616F] mt-1.5 leading-relaxed">{opt.desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* GPU Video Enhancement Shaders */}
      <div className="bg-[#F2F4F7] border border-black/[0.08] rounded-xl p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <MonitorPlay className="w-4 h-4 text-[#D65C26]" />
            <div>
              <h3 className="text-sm font-semibold text-[#262B35]">Peningkatan Gambar & Shader Video GPU</h3>
              <p className="text-xs text-[#58616F]">
                Pipeline aktif: {pipeline.videoPath}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onShaderChange({ enabled: !shader.enabled })}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                shader.enabled
                  ? 'bg-[#D65C26]/15 border-[#D65C26]/50 text-[#D65C26]'
                  : 'bg-[#E5E9EE] border-black/10 text-[#535B69]'
              }`}
            >
              {shader.enabled ? 'Shader Aktif' : 'Nonaktif'}
            </button>
            <button
              type="button"
              onClick={() => onShaderChange({ splitCompare: !shader.splitCompare })}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                shader.splitCompare
                  ? 'bg-white text-[#22252C] border-white'
                  : 'bg-[#E5E9EE] border-black/10 text-[#535B69] hover:text-[#262B35]'
              }`}
            >
              Split Asli/GPU
            </button>
            <button
              type="button"
              onClick={onResetShader}
              className="p-1.5 rounded-lg bg-[#E5E9EE] border border-black/10 text-[#535B69] hover:text-[#262B35] cursor-pointer"
              title="Reset shader video"
              aria-label="Reset shader video"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-5">
          <ShaderSlider
            label="Ketajaman (Unsharp)"
            value={shader.sharpness}
            min={0}
            max={1.5}
            step={0.05}
            display={`${Math.round(shader.sharpness * 100)}%`}
            onChange={(v) => onShaderChange({ sharpness: v })}
          />
          <ShaderSlider
            label="HDR Tone Map"
            value={shader.hdrToneMap}
            min={0}
            max={1}
            step={0.02}
            display={`${Math.round(shader.hdrToneMap * 100)}%`}
            onChange={(v) => onShaderChange({ hdrToneMap: v })}
          />
          <ShaderSlider
            label="Reduksi Noise (Denoise)"
            value={shader.denoise}
            min={0}
            max={1}
            step={0.02}
            display={`${Math.round(shader.denoise * 100)}%`}
            onChange={(v) => onShaderChange({ denoise: v })}
          />
          <ShaderSlider
            label="Kontras"
            value={shader.contrast}
            min={0.6}
            max={1.6}
            step={0.02}
            display={`${shader.contrast.toFixed(2)}×`}
            onChange={(v) => onShaderChange({ contrast: v })}
          />
          <ShaderSlider
            label="Kecerahan"
            value={shader.brightness}
            min={-0.35}
            max={0.35}
            step={0.01}
            display={`${shader.brightness >= 0 ? '+' : ''}${Math.round(shader.brightness * 100)}%`}
            onChange={(v) => onShaderChange({ brightness: v })}
          />
          <ShaderSlider
            label="Saturasi Warna"
            value={shader.saturation}
            min={0}
            max={2}
            step={0.02}
            display={`${Math.round(shader.saturation * 100)}%`}
            onChange={(v) => onShaderChange({ saturation: v })}
          />
          <ShaderSlider
            label="Gamma"
            value={shader.gamma}
            min={0.6}
            max={1.6}
            step={0.02}
            display={shader.gamma.toFixed(2)}
            onChange={(v) => onShaderChange({ gamma: v })}
          />
        </div>
      </div>

      {/* Real Hardware Capabilities Summary */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-sm font-medium text-[#262B35]">
          <Sliders className="w-4 h-4 text-[#535B69]" />
          <span>Kapabilitas Perangkat Terdeteksi</span>
        </div>

        <div className="divide-y divide-white/[0.07] border-y border-black/[0.08] text-sm">
          <CapabilityRow
            label="NPU (WebNN)"
            value={capabilities ? capabilities.npuLabel : 'Memeriksa...'}
            detail={`Jalur AI aktif: ${pipeline.aiPath}`}
          />
          <CapabilityRow
            label="GPU WebGPU"
            value={capabilities ? capabilities.webGpuAdapter : 'Memeriksa...'}
            detail={capabilities?.webGpuAvailable ? 'Dukungan compute shader siap' : 'Menggunakan WebGL2 sebagai fallback'}
          />
          <CapabilityRow
            label="GPU WebGL2"
            value={capabilities?.gpuRenderer || 'Memeriksa...'}
            detail={capabilities?.webgl2Available ? 'Shader video real-time aktif' : 'Filter CSS standar'}
          />
          <CapabilityRow
            label="Audio Engine & CPU"
            value={`${capabilities?.cpuThreads ?? '—'} thread · ${capabilities?.sampleRate ? `${(capabilities.sampleRate / 1000).toFixed(1)} kHz` : 'Siap saat diputar'}`}
            detail={pipeline.audioPath}
          />
        </div>
      </div>
    </div>
  );
}

function ShaderSlider({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-[#535B69]">{label}</span>
        <span className="font-mono-tabular text-[#58616F]">{display}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="tron-slider w-full"
      />
    </label>
  );
}

function CapabilityRow({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
      <span className="text-[#58616F] shrink-0 sm:w-44">{label}</span>
      <div className="sm:text-right min-w-0">
        <div className="text-[#353B46] font-medium truncate">{value}</div>
        <div className="text-xs text-[#697380]">{detail}</div>
      </div>
    </div>
  );
}
