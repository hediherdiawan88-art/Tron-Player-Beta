import React, { useEffect, useRef, useState } from 'react';
import { Columns2, Maximize2, PictureInPicture2 } from 'lucide-react';
import { audioEngine } from '../engine/audioEngine';
import { buildCssVideoFilter, WebGLVideoEnhancer } from '../engine/videoShader';
import type { MediaTrack, VideoShaderSettings } from '../types/media';

interface VideoStageProps {
  track: MediaTrack;
  isPlaying: boolean;
  currentTime: number;
  shader: VideoShaderSettings;
  useGpuShader: boolean;
  visible: boolean;
  fpsCap: number;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  sourceCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  onShaderChange: (patch: Partial<VideoShaderSettings>) => void;
  onToggleFullscreen: () => void;
  onTogglePip: () => void;
  caption?: React.ReactNode;
}

export function VideoStage({
  track,
  isPlaying,
  currentTime,
  shader,
  useGpuShader, visible, fpsCap,
  videoRef,
  sourceCanvasRef,
  onShaderChange,
  onToggleFullscreen,
  onTogglePip,caption,
}: VideoStageProps) {
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const enhancerRef = useRef<WebGLVideoEnhancer | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const [webglActive, setWebglActive] = useState(true);
  const [draggingSplit, setDraggingSplit] = useState(false);

  const isProceduralDemo = Boolean(track.isDemo && track.demoSynthId === 'cinema_shader');

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = track.coverUrl || '/src/assets/images/backdrop_video_stage_1798603930784.jpg';
    img.onload = () => {
      bgImgRef.current = img;
    };
  }, [track.coverUrl]);

  useEffect(() => {
    if (!useGpuShader || !glCanvasRef.current) {
      setWebglActive(false);
      return;
    }
    const enhancer = new WebGLVideoEnhancer(glCanvasRef.current);
    enhancerRef.current = enhancer;
    setWebglActive(enhancer.isReady);

    return () => {
      enhancer.dispose();
      enhancerRef.current = null;
    };
  }, [useGpuShader]);

  // Procedural demo scene + WebGL2 GPU shader loop
  useEffect(() => {
    if(!visible)return;
    let rafId = 0;
    let lastFrame=-Infinity;

    const renderProceduralFrame = (ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
      // Base mastering stage backdrop
      const img = bgImgRef.current;
      if (img && img.naturalWidth > 0) {
        const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight) * (1.03 + 0.025 * Math.sin(t * 0.25));
        const dw = img.naturalWidth * scale;
        const dh = img.naturalHeight * scale;
        const dx = (w - dw) / 2 + Math.sin(t * 0.2) * 10;
        const dy = (h - dh) / 2 + Math.cos(t * 0.17) * 5;
        ctx.drawImage(img, dx, dy, dw, dh);
      } else {
        ctx.fillStyle = '#0e1116';
        ctx.fillRect(0, 0, w, h);
      }

      // Subtle atmospheric scrim
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.06, w * 0.5, h * 0.5, w * 0.65);
      grad.addColorStop(0, 'rgba(56, 189, 248, 0.12)');
      grad.addColorStop(0.55, 'rgba(10, 11, 14, 0.35)');
      grad.addColorStop(1, 'rgba(10, 11, 14, 0.72)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Audio-reactive architectural light bars
      const freq = audioEngine.getFrequencyData();
      const bars = 32;
      const centerX = w / 2;
      const baseY = h * 0.74;
      const totalW = Math.min(w * 0.68, 620);
      const step = totalW / bars;

      for (let i = 0; i < bars; i++) {
        const bin = freq && isPlaying ? freq[i * 4] / 255 : 0.14 + 0.09 * Math.sin(t * 2 + i * 0.35);
        const bh = 8 + bin * (h * 0.32);
        const x = centerX - totalW / 2 + i * step;
        const alpha = 0.25 + bin * 0.55;
        ctx.fillStyle = `rgba(226, 232, 240, ${alpha})`;
        ctx.fillRect(x, baseY - bh, Math.max(2, step * 0.48), bh);
      }

      // Precision optical horizon ring & reference reticle
      const bass = freq && isPlaying ? freq[3] / 255 : 0.2 + 0.08 * Math.sin(t * 1.6);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(centerX, h * 0.42, 46 + bass * 26, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(248, 250, 252, 0.32)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(centerX, h * 0.42, 74 + bass * 18, t * 0.35, t * 0.35 + Math.PI * 1.25);
      ctx.stroke();

      // Color gradient test strip at bottom corner to clearly demonstrate HDR / Saturation / Sharpness shader
      const stripW = Math.min(220, w * 0.28);
      const stripX = w - stripW - 24;
      const stripY = 24;
      const swatches = ['#1e293b', '#475569', '#94a3b8', '#e2e8f0', '#38bdf8', '#f59e0b', '#10b981'];
      const sw = stripW / swatches.length;
      swatches.forEach((color, idx) => {
        ctx.fillStyle = color;
        ctx.fillRect(stripX + idx * sw, stripY, sw - 2, 10);
      });

      ctx.fillStyle = 'rgba(241, 245, 249, 0.8)';
      ctx.font = '500 12px "JetBrains Mono", monospace';
      ctx.fillText('Referensi Shader HDR', stripX, stripY + 26);

      // Clean subtle center caption
      ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
      ctx.font = '600 18px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(track.title, centerX, baseY + 34);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.9)';
      ctx.font = '400 13px "Manrope", sans-serif';
      ctx.fillText(
        shader.enabled ? 'GPU Shader Aktif · Ketajaman & Tone Mapping Real-Time' : 'Mode Asli (Tanpa Shader)',
        centerX,
        baseY + 56
      );
      ctx.textAlign = 'start';
    };

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      if(now-lastFrame<1000/(isPlaying?fpsCap:10))return;
      lastFrame=now;
      const t = currentTime + now * 0.0005;

      if (isProceduralDemo) {
        const srcCanvas = sourceCanvasRef.current;
        if (!srcCanvas) return;
        const w = 960;
        const h = 540;
        if (srcCanvas.width !== w || srcCanvas.height !== h) {
          srcCanvas.width = w;
          srcCanvas.height = h;
        }
        const ctx = srcCanvas.getContext('2d');
        if (ctx) {
          renderProceduralFrame(ctx, w, h, t);
        }
        if (useGpuShader && enhancerRef.current?.isReady) {
          const ok = enhancerRef.current.render(srcCanvas, w, h, shader);
          if (!ok && webglActive) setWebglActive(false);
        }
      } else {
        const vid = videoRef.current;
        if (!vid || vid.readyState < 2) return;
        if (useGpuShader && enhancerRef.current?.isReady) {
          const ow=vid.videoWidth||1280,oh=vid.videoHeight||720;
          const scale=Math.min(1,1920/ow,1080/oh);
          const vw=Math.round(ow*scale),vh=Math.round(oh*scale);
          const ok = enhancerRef.current.render(vid, vw, vh, shader);
          if (!ok && webglActive) setWebglActive(false);
        }
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isProceduralDemo, isPlaying, currentTime, shader, useGpuShader, track.title, videoRef, sourceCanvasRef, webglActive,visible,fpsCap]);

  const updateSplitFromClientX = (clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const pos = Math.max(0.05, Math.min(0.95, (clientX - rect.left) / rect.width));
    onShaderChange({ splitPosition: Math.round(pos * 100) / 100 });
  };

  useEffect(() => {
    if (!draggingSplit) return;
    const onMove = (e: PointerEvent) => updateSplitFromClientX(e.clientX);
    const onUp = () => setDraggingSplit(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [draggingSplit]);

  const cssFilter = buildCssVideoFilter(shader);

  return (
    <div
      ref={containerRef}
      className="video-surface relative w-full aspect-video bg-black rounded-xl overflow-hidden border border-white/[0.08] group select-none"
    >
      {/* Hidden source canvas for procedural demo track (kept visible if WebGL fallback needed) */}
      <canvas
        ref={sourceCanvasRef}
        className={`w-full h-full object-contain ${
          isProceduralDemo && !(useGpuShader && webglActive) ? 'block' : 'hidden'
        }`}
        style={isProceduralDemo && !(useGpuShader && webglActive) ? { filter: cssFilter } : undefined}
      />

      {/* Native video element (hidden visually when WebGL2 shader canvas renders it cleanly) */}
      <video
        ref={videoRef}
        playsInline
        crossOrigin="anonymous"
        className={`w-full h-full object-contain ${
          !isProceduralDemo && !(useGpuShader && webglActive) ? 'block' : 'absolute opacity-0 pointer-events-none inset-0'
        }`}
        style={!isProceduralDemo && !(useGpuShader && webglActive) ? { filter: cssFilter } : undefined}
      />

      {/* Real-time WebGL2 GPU Shader output canvas */}
      {useGpuShader && (
        <canvas
          ref={glCanvasRef}
          className={`w-full h-full object-contain ${webglActive?'block':'hidden'}`}
        />
      )}

      {caption}
      {/* Draggable Before/After Split Comparison Handle */}
      {shader.enabled && shader.splitCompare && useGpuShader && webglActive && (
        <div
          className="absolute inset-y-0 z-20 cursor-ew-resize"
          style={{ left: `${shader.splitPosition * 100}%` }}
          onPointerDown={(e) => {
            e.preventDefault();
            setDraggingSplit(true);
            updateSplitFromClientX(e.clientX);
          }}
        >
          <div className="absolute inset-y-0 -translate-x-1/2 w-[2px] bg-white/90 shadow-[0_0_12px_rgba(0,0,0,0.85)]" />
          <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-[#0A0B0E]/90 border border-white/40 flex items-center justify-center text-white shadow-lg">
            <Columns2 className="w-4 h-4" />
          </div>
          <span className="absolute bottom-3 -left-2 -translate-x-full px-2 py-0.5 rounded bg-black/70 text-[11px] font-medium text-white/90 whitespace-nowrap">
            Asli
          </span>
          <span className="absolute bottom-3 left-2 px-2 py-0.5 rounded bg-black/70 text-[11px] font-medium text-[#38BDF8] whitespace-nowrap">
            Peningkatan GPU
          </span>
        </div>
      )}

      {/* Top-left subtle quick-control bar on hover */}
      <div className="absolute top-3 left-3 right-3 flex items-center justify-between opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-200 z-10 pointer-events-none">
        <button
          type="button"
          onClick={() => onShaderChange({ splitCompare: !shader.splitCompare })}
          className={`pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium backdrop-blur-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            shader.splitCompare
              ? 'bg-[#38BDF8] text-[#0A0B0E]'
              : 'bg-black/65 text-white hover:bg-black/85 border border-white/15'
          }`}
          title="Bandingkan gambar asli dan hasil shader GPU"
        >
          <Columns2 className="w-3.5 h-3.5" />
          Bandingkan
        </button>

        <div className="pointer-events-auto flex items-center gap-2">
          {!isProceduralDemo && (
            <button
              type="button"
              onClick={onTogglePip}
              className="p-2 rounded-lg bg-black/65 text-white hover:bg-black/85 border border-white/15 backdrop-blur-md transition-colors cursor-pointer"
              aria-label="Picture in Picture"
              title="Picture-in-Picture"
            >
              <PictureInPicture2 className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleFullscreen}
            className="p-2 rounded-lg bg-black/65 text-white hover:bg-black/85 border border-white/15 backdrop-blur-md transition-colors cursor-pointer"
            aria-label="Layar penuh"
            title="Layar penuh (F)"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
