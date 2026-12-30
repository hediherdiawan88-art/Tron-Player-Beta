import { useState } from 'react';
import { RotateCcw, Save, Sparkles, Trash2 } from 'lucide-react';
import {
  EQ_LABELS,
  type AudioDspSettings,
  type EqPreset,
} from '../types/media';
import { VisualizerCanvas } from './VisualizerCanvas';

interface EqualizerPanelProps {
  dsp: AudioDspSettings;
  presets: EqPreset[];
  isPlaying: boolean;
  isAiBusy: boolean;
  onUpdateDsp: (patch: Partial<AudioDspSettings>) => void;
  onBandChange: (index: number, gain: number) => void;
  onApplyPreset: (preset: EqPreset) => void;
  onSavePreset: (name: string) => void;
  onDeletePreset: (id: string) => void;
  onAiAutoEnhance: () => void;
  onResetFlat: () => void;
}

export function EqualizerPanel({
  dsp,
  presets,
  isPlaying,
  isAiBusy,
  onUpdateDsp,
  onBandChange,
  onApplyPreset,
  onSavePreset,
  onDeletePreset,
  onAiAutoEnhance,
  onResetFlat,
}: EqualizerPanelProps) {
  const [newPresetName, setNewPresetName] = useState('');
  const [showSaveInput, setShowSaveInput] = useState(false);

  const handleSave = () => {
    const trimmed = newPresetName.trim();
    if (!trimmed) return;
    onSavePreset(trimmed);
    setNewPresetName('');
    setShowSaveInput(false);
  };

  const activePreset = presets.find((p) => p.id === dsp.activePresetId);

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#262B35] tracking-tight">
            Equalizer & Pemrosesan Audio
          </h2>
          <p className="text-sm text-[#58616F] mt-0.5">
            10-band parametrik Web Audio dengan lebar stereo dan kompresor dinamika adaptif.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onUpdateDsp({ enabled: !dsp.enabled })}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
              dsp.enabled
                ? 'bg-[#D65C26]/15 border-[#D65C26]/50 text-[#D65C26]'
                : 'bg-[#E5E9EE] border-black/10 text-[#535B69] hover:text-[#262B35]'
            }`}
          >
            {dsp.enabled ? 'DSP Aktif' : 'Bypass (Asli)'}
          </button>

          <button
            type="button"
            onClick={onAiAutoEnhance}
            disabled={isAiBusy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium pearl-primary bg-[#D65C26] text-white hover:bg-[#F4A66B] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {isAiBusy ? 'Menganalisis...' : 'Optimasi AI'}
          </button>

          <button
            type="button"
            onClick={onResetFlat}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-[#535B69] hover:text-[#262B35] bg-[#E5E9EE] border border-black/10 hover:border-black/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>
      </div>

      {/* Live Spectrum + EQ Curve */}
      <div className="h-44 w-full bg-[#F2F4F7] border border-black/[0.08] rounded-xl p-4 overflow-hidden">
        <VisualizerCanvas
          mode="spectrum-eq"
          isPlaying={isPlaying}
          eqBands={dsp.bands}
          eqEnabled={dsp.enabled}
        />
      </div>

      {/* Preset strip */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-[#58616F]">Preset Equalizer</span>
          <div className="flex items-center gap-2">
            {activePreset?.isCustom && (
              <button
                type="button"
                onClick={() => onDeletePreset(activePreset.id)}
                className="inline-flex items-center gap-1 text-xs text-rose-400 hover:text-rose-300 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Hapus Preset
              </button>
            )}
            {showSaveInput ? (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newPresetName}
                  onChange={(e) => setNewPresetName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSave()}
                  placeholder="Nama preset..."
                  className="bg-[#E6E9EE] border border-black/15 rounded-md px-2.5 py-1 text-xs text-[#262B35] focus:outline-none focus:border-[#D65C26] w-36"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={handleSave}
                  className="px-2.5 py-1 rounded-md text-xs font-medium pearl-primary bg-[#D65C26] text-white cursor-pointer"
                >
                  Simpan
                </button>
                <button
                  type="button"
                  onClick={() => setShowSaveInput(false)}
                  className="px-2 py-1 text-xs text-[#58616F] hover:text-[#262B35] cursor-pointer"
                >
                  Batal
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowSaveInput(true)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#535B69] hover:text-[#D65C26] transition-colors cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Simpan Preset
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {presets.map((preset) => {
            const active = preset.id === dsp.activePresetId;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onApplyPreset(preset)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                  active
                    ? 'bg-white text-[#22252C] border-white'
                    : 'bg-[#E5E9EE] text-[#535B69] border-black/[0.08] hover:border-black/20 hover:text-[#262B35]'
                }`}
              >
                {preset.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* 10-Band Vertical Sliders */}
      <div className="bg-[#F2F4F7] border border-black/[0.08] rounded-xl p-5">
        <div className="grid grid-cols-5 sm:grid-cols-10 gap-x-2 gap-y-5">
          {EQ_LABELS.map((label, idx) => {
            const val = dsp.bands[idx] ?? 0;
            const formatted = `${val > 0 ? '+' : ''}${val.toFixed(1)}`;
            return (
              <div key={label} className="flex flex-col items-center gap-2.5">
                <span
                  className={`font-mono-tabular text-[11px] font-medium ${
                    Math.abs(val) < 0.05 ? 'text-[#697380]' : 'text-[#D65C26]'
                  }`}
                >
                  {formatted}
                </span>

                <div className="relative h-36 w-8 flex items-center justify-center">
                  <div className="absolute inset-y-1 w-[3px] rounded-full bg-white/[0.1]" />
                  <div
                    className="absolute w-[3px] rounded-full bg-[#D65C26]"
                    style={{
                      bottom: val >= 0 ? '50%' : `${50 + (val / 12) * 50}%`,
                      height: `${(Math.abs(val) / 12) * 50}%`,
                    }}
                  />
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={0.5}
                    value={val}
                    onChange={(e) => onBandChange(idx, parseFloat(e.target.value))}
                    aria-label={`Band ${label} Hz`}
                    className="tron-eq-vertical relative z-10 h-36 w-8 opacity-0 cursor-ns-resize"
                  />
                  <div
                    className="pointer-events-none absolute w-4 h-4 rounded-full bg-[#F8FAFC] border-2 border-[#E6E9EE] shadow-[0_0_0_1px_rgba(56,189,248,0.65)] transition-transform"
                    style={{
                      bottom: `calc(${((val + 12) / 24) * 100}% - 8px)`,
                    }}
                  />
                </div>

                <span className="font-mono-tabular text-xs text-[#58616F]">{label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Macro DSP Controls */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-5 pt-2">
        <MacroSlider
          label="Preamp"
          value={dsp.preamp}
          min={-12}
          max={12}
          step={0.5}
          display={`${dsp.preamp > 0 ? '+' : ''}${dsp.preamp.toFixed(1)} dB`}
          onChange={(v) => onUpdateDsp({ preamp: v, activePresetId: 'custom' })}
        />
        <MacroSlider
          label="Bass Boost"
          value={dsp.bassBoost}
          min={0}
          max={12}
          step={0.5}
          display={`+${dsp.bassBoost.toFixed(1)} dB`}
          onChange={(v) => onUpdateDsp({ bassBoost: v, activePresetId: 'custom' })}
        />
        <MacroSlider
          label="Kejernihan Vokal"
          value={dsp.vocalClarity}
          min={0}
          max={10}
          step={0.5}
          display={`+${dsp.vocalClarity.toFixed(1)} dB`}
          onChange={(v) => onUpdateDsp({ vocalClarity: v, activePresetId: 'custom' })}
        />
        <MacroSlider
          label="Treble Air"
          value={dsp.trebleAir}
          min={0}
          max={10}
          step={0.5}
          display={`+${dsp.trebleAir.toFixed(1)} dB`}
          onChange={(v) => onUpdateDsp({ trebleAir: v, activePresetId: 'custom' })}
        />
        <MacroSlider
          label="Lebar Stereo"
          value={dsp.stereoWidth}
          min={0}
          max={1.8}
          step={0.05}
          display={`${Math.round(dsp.stereoWidth * 100)}%`}
          onChange={(v) => onUpdateDsp({ stereoWidth: v, activePresetId: 'custom' })}
        />

        <div className="flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#535B69]">Kompresor Adaptif</span>
            <button
              type="button"
              onClick={() => onUpdateDsp({ compressorEnabled: !dsp.compressorEnabled, activePresetId: 'custom' })}
              className={`px-2.5 py-0.5 rounded text-xs font-medium cursor-pointer transition-colors ${
                dsp.compressorEnabled
                  ? 'bg-[#D65C26]/20 text-[#D65C26]'
                  : 'bg-white/5 text-[#58616F] hover:text-[#262B35]'
              }`}
            >
              {dsp.compressorEnabled ? 'Aktif' : 'Nonaktif'}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 text-[11px] text-[#58616F]">
            <label className="space-y-1">
              <div className="flex justify-between font-mono-tabular">
                <span>Threshold</span>
                <span>{dsp.compressorThreshold} dB</span>
              </div>
              <input
                type="range"
                min={-40}
                max={0}
                step={1}
                value={dsp.compressorThreshold}
                onChange={(e) => onUpdateDsp({ compressorThreshold: parseFloat(e.target.value), activePresetId: 'custom' })}
                className="tron-slider w-full"
              />
            </label>
            <label className="space-y-1">
              <div className="flex justify-between font-mono-tabular">
                <span>Rasio</span>
                <span>{dsp.compressorRatio.toFixed(1)}:1</span>
              </div>
              <input
                type="range"
                min={1}
                max={12}
                step={0.2}
                value={dsp.compressorRatio}
                onChange={(e) => onUpdateDsp({ compressorRatio: parseFloat(e.target.value), activePresetId: 'custom' })}
                className="tron-slider w-full"
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}

interface MacroSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
}

function MacroSlider({ label, value, min, max, step, display, onChange }: MacroSliderProps) {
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
