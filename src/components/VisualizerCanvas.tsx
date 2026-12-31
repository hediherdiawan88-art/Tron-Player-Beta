import { useEffect, useRef } from 'react';
import { audioEngine } from '../engine/audioEngine';
import { MilkdropCanvas } from './MilkdropCanvas';
import { EQ_FREQUENCIES, type VisualizerMode } from '../types/media';
import { frameDeadline, freshBand, peakColor, stepBand, type SpectrumBand } from '../engine/spectrumMotion';

interface VisualizerCanvasProps {
  mode: VisualizerMode;
  isPlaying: boolean;
  visible?: boolean;
  eqBands: number[];
  eqEnabled: boolean;
  targetFpsCap?: number;
  className?: string;
  compact?:boolean;
}

interface Particle {
  angle: number;
  radius: number;
  speed: number;
  size: number;
  alpha: number;
  band: number;
}

export function VisualizerCanvas(props:VisualizerCanvasProps) {
  if(props.mode==='milkdrop'&&!props.compact&&props.visible!==false){
    return <MilkdropCanvas playing={props.isPlaying} visible={true} fpsCap={props.targetFpsCap??60} fallback={<ClassicVisualizerCanvas {...props} mode="radial"/>}/>;
  }
  return <ClassicVisualizerCanvas {...props} mode={props.mode==='milkdrop'?'bars':props.mode}/>;
}

function ClassicVisualizerCanvas({
  mode,
  isPlaying, visible=true,
  eqBands,
  eqEnabled,
  targetFpsCap = 60,
  className = '',
}: VisualizerCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bandsRef = useRef<SpectrumBand[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const eqBandsRef = useRef<number[]>(eqBands);
  const eqEnabledRef = useRef<boolean>(eqEnabled);

  useEffect(() => {
    eqBandsRef.current = eqBands;
    eqEnabledRef.current = eqEnabled;
  }, [eqBands, eqEnabled]);

  useEffect(() => {
    if (particlesRef.current.length === 0) {
      particlesRef.current = Array.from({ length: 72 }, (_, i) => ({
        angle: (Math.PI * 2 * i) / 72 + (i % 3) * 0.14,
        radius: 0.22 + ((i * 37) % 100) / 170,
        speed: 0.002 + ((i * 19) % 100) * 0.000045,
        size: 1.2 + (i % 4) * 0.65,
        alpha: 0.25 + (i % 5) * 0.12,
        band: i % 40,
      }));
    }
  }, []);

  useEffect(() => {
    if(!visible)return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width = Math.max(1,canvas.clientWidth);
    let height = Math.max(1,canvas.clientHeight);

    const updateSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1,canvas.clientWidth);
      height = Math.max(1,canvas.clientHeight);
      const pixelWidth = Math.max(1, Math.round(width * dpr));
      const pixelHeight = Math.max(1, Math.round(height * dpr));
      // Do not clear the canvas backing store when the observed dimensions did not change.
      if(canvas.width!==pixelWidth)canvas.width=pixelWidth;
      if(canvas.height!==pixelHeight)canvas.height=pixelHeight;
      ctx.setTransform(pixelWidth/width, 0, 0, pixelHeight/height, 0, 0);
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(canvas);

    let rafId = 0;
    let lastDraw = 0;
    let nextDraw = 0;
    const frameInterval = 1000 / Math.max(15, Math.min(60,targetFpsCap));

    const draw = (now: number) => {
      rafId = requestAnimationFrame(draw);
      const interval=reducedMotion?250:isPlaying?frameInterval:100;
      const deadline=frameDeadline(now,nextDraw,interval);
      if(deadline===null)return;
      nextDraw=deadline;
      const dt=lastDraw?Math.min(.2,Math.max(0,(now-lastDraw)/1000)):interval/1000;
      lastDraw = now;

      ctx.clearRect(0, 0, width, height);

      const freq = audioEngine.getFrequencyData();
      const time = audioEngine.getTimeDomainData();

      // Provide subtle living idle curve when paused
      // A real silent audio buffer is still real input. Never substitute fake beats mid-song.
      const hasLiveSignal = Boolean(isPlaying && freq);
      const phase = reducedMotion ? 0 : now * 0.0014;

      const sampleBin = (idx: number, total: number): number => {
        if (hasLiveSignal && freq) {
          // Logarithmic distribution across musical range
          const norm = idx / Math.max(1, total - 1);
          const logIdx = Math.floor(Math.pow(norm, 1.85) * Math.min(freq.length - 1, 640));
          const span = Math.max(1, Math.floor(1 + norm * 8));
          let sum = 0;
          let count = 0;
          for (let k = logIdx; k < Math.min(freq.length, logIdx + span); k++) {
            sum += freq[k];
            count++;
          }
          return count > 0 ? sum / count / 255 : 0;
        }
        const norm = idx / Math.max(1, total - 1);
        const gentle = 0.20 + 0.13 * Math.sin(norm * Math.PI * 5 + phase) + 0.09 * Math.cos(norm * 17 - phase * 1.3);
        return Math.max(0.03, gentle * (isPlaying ? 1.15 : 0.85));
      };

      const theme=canvas.closest<HTMLElement>('.pearl-app')?.dataset.theme||'pearl';
      const colors=theme==='midnight'?['#7cafff','#7fe9fb','#c0abff']:theme==='aurora'?['#73eac5','#b298ff','#e1f188']:['#e78b4f','#39d4ef','#ffc482'];
      const dark=theme!=='pearl';
      // Subtle horizontal baseline grid
      ctx.strokeStyle = dark?'rgba(180,190,210,0.08)':'rgba(95,88,78,0.05)';
      ctx.lineWidth = 1;
      for (let g = 1; g < 4; g++) {
        const y = (height / 4) * g;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      if (mode === 'bars' || mode === 'spectrum-eq') {
        const barCount = Math.min(64, Math.max(28, Math.floor(width / 11)));
        const gap = Math.max(2, Math.min(4, width / (barCount * 4.5)));
        const barW = (width - gap * (barCount - 1)) / barCount;

        if (bandsRef.current.length !== barCount) {
          const prior=bandsRef.current;
          bandsRef.current=Array.from({length:barCount},(_,i)=>prior.length?{...prior[Math.round(i*(prior.length-1)/Math.max(1,barCount-1))]}:freshBand());
        }
        const usableHeight=Math.max(1,height-Math.min(14,height*.2));

        const grad = ctx.createLinearGradient(0, height, 0, 0);
        grad.addColorStop(0, dark?colors[0]+'28':'rgba(222, 109, 54, 0.25)');
        grad.addColorStop(.55,dark?colors[0]+'c8':'rgba(222, 109, 54, 0.78)');
        grad.addColorStop(1,dark?colors[2]:'rgba(255, 174, 113, 0.96)');

        for (let i = 0; i < barCount; i++) {
          const band=stepBand(bandsRef.current[i],sampleBin(i,barCount),dt);
          const barH = Math.max(Math.min(2,height), band.level * usableHeight);
          const x = i * (barW + gap);
          const y = height - barH;

          ctx.fillStyle = mode === 'spectrum-eq' ? 'rgba(222, 109, 54, 0.34)' : grad;
          ctx.beginPath();
          ctx.roundRect(x, y, barW, barH, [2, 2, 0, 0]);
          ctx.fill();

          if (mode === 'bars') {
            ctx.fillStyle = peakColor(band.peak);
            const capH=height<35?1.25:2.5;
            const capY=Math.max(0,Math.min(height-capH,height-Math.max(barH,band.peak*usableHeight)-capH-1));
            ctx.beginPath();
            ctx.roundRect(x,capY,barW,capH,capH/2);
            ctx.fill();
          }
        }

        // Overlay active EQ curve
        if (mode === 'spectrum-eq') {
          const bands = eqBandsRef.current;
          const active = eqEnabledRef.current;
          ctx.save();
          ctx.beginPath();
          const pts = EQ_FREQUENCIES.map((_, i) => {
            const px = (i / (EQ_FREQUENCIES.length - 1)) * width;
            const db = active ? bands[i] ?? 0 : 0;
            const py = height * 0.5 - (db / 14) * (height * 0.38);
            return { x: px, y: py };
          });

          ctx.moveTo(pts[0].x, pts[0].y);
          for (let i = 0; i < pts.length - 1; i++) {
            const cx = (pts[i].x + pts[i + 1].x) * 0.5;
            ctx.bezierCurveTo(cx, pts[i].y, cx, pts[i + 1].y, pts[i + 1].x, pts[i + 1].y);
          }
          ctx.strokeStyle = active ? '#dc6d36' : 'rgba(148, 163, 184, 0.6)';
          ctx.lineWidth = 2.25;
          ctx.stroke();

          for (const p of pts) {
            ctx.fillStyle = active ? '#a84822' : '#64748b';
            ctx.beginPath();
            ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      } else if (mode === 'wave') {
        const midY = height / 2;
        ctx.beginPath();
        ctx.strokeStyle = dark?colors[0]:'#dc6d36';
        ctx.lineWidth = 2;

        if (hasLiveSignal && time) {
          const step = width / (time.length - 1);
          for (let i = 0; i < time.length; i++) {
            const v = (time[i] - 128) / 128;
            const y = midY + v * (height * 0.42);
            if (i === 0) ctx.moveTo(0, y);
            else ctx.lineTo(i * step, y);
          }
        } else {
          const samples = 120;
          for (let i = 0; i <= samples; i++) {
            const u = i / samples;
            const env = Math.sin(u * Math.PI);
            const y =
              midY +
              Math.sin(u * Math.PI * 8 + phase * 1.4) * (height * 0.14) * env +
              Math.sin(u * Math.PI * 16 - phase) * (height * 0.05) * env;
            if (i === 0) ctx.moveTo(u * width, y);
            else ctx.lineTo(u * width, y);
          }
        }
        ctx.stroke();

        // Subtle secondary harmonic line
        ctx.beginPath();
        ctx.strokeStyle = 'rgba(157, 82, 48, 0.25)';
        ctx.lineWidth = 1.2;
        const samples = 80;
        for (let i = 0; i <= samples; i++) {
          const u = i / samples;
          const amp = sampleBin(Math.floor(u * 40), 40);
          const env = Math.sin(u * Math.PI);
          const y = midY - amp * height * 0.28 * env * Math.sin(u * 18 + phase);
          if (i === 0) ctx.moveTo(u * width, y);
          else ctx.lineTo(u * width, y);
        }
        ctx.stroke();
      } else if (mode === 'radial') {
        const cx = width / 2;
        const cy = height / 2;
        const baseR = Math.min(width, height) * 0.26;
        const maxExtra = Math.min(width, height) * 0.2;
        const spokes = 64;

        ctx.strokeStyle = 'rgba(95,88,78,0.08)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
        ctx.stroke();

        for (let i = 0; i < spokes; i++) {
          const angle = (i / spokes) * Math.PI * 2 - Math.PI / 2;
          const val = sampleBin(i % 32, 32);
          const r1 = baseR + 3;
          const r2 = r1 + Math.max(3, val * maxExtra);

          ctx.strokeStyle = val > 0.55 ? '#a84822' : 'rgba(222, 109, 54, 0.8)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(angle) * r1, cy + Math.sin(angle) * r1);
          ctx.lineTo(cx + Math.cos(angle) * r2, cy + Math.sin(angle) * r2);
          ctx.stroke();
        }
      } else if (mode==='tunnel'||mode==='prism'||mode==='ribbons'||mode==='orbit') {
        const cx=width/2,cy=height/2,dim=Math.min(width,height),bass=sampleBin(2,32);
        const clock=phase*.60,energy=hasLiveSignal?bass:.12;
        const bg=ctx.createRadialGradient(cx,cy,0,cx,cy,Math.max(width,height)*.72);
        bg.addColorStop(0,dark?'#141c31':'#e9eaf6');bg.addColorStop(1,dark?'#090e18':'#f3f5fa');
        ctx.fillStyle=bg;ctx.fillRect(0,0,width,height);
        if(mode==='tunnel'){
          for(let i=0;i<21;i++){
            const z=((i/21+clock*.17)%1),r=dim*.027+z*z*dim*.64;
            ctx.strokeStyle=colors[i%2]+Math.round(80+z*120).toString(16).padStart(2,'0');ctx.lineWidth=1+z*2.5+energy*2;
            ctx.beginPath();for(let j=0;j<=64;j++){const a=j/64*2*Math.PI,rr=r*(1+.07*Math.sin(a*8+clock*3+i));const x=cx+Math.cos(a)*rr*1.6,y=cy+Math.sin(a)*rr;if(j===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}ctx.stroke();
          }
        }else if(mode==='prism'){
          for(let layer=0;layer<6;layer++){ctx.strokeStyle=colors[layer%3]+(dark?'ce':'bc');ctx.lineWidth=1.6;ctx.beginPath();
            for(let j=0;j<=192;j++){const a=j/192*Math.PI*2;const petal=Math.abs(Math.cos(a*(3+layer%3)+clock*.5+layer*.8));const r=dim*(.08+layer*.042+petal*(.09+sampleBin(layer*4,32)*.11));const x=cx+Math.cos(a+clock*.12)*r*1.35,y=cy+Math.sin(a+clock*.12)*r;if(j===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}ctx.stroke();}
        }else if(mode==='ribbons'){
          for(let row=0;row<10;row++){ctx.beginPath();ctx.strokeStyle=colors[row%3]+Math.round(60+row*17).toString(16).padStart(2,'0');ctx.lineWidth=1.3+row*.2;
            for(let j=0;j<=110;j++){const u=j/110,amp=sampleBin(Math.floor(u*48),48);const y=cy+(row-4.5)*dim*.028+(Math.sin(u*13+clock+row*.28)*(.06+amp*.20)+Math.cos(u*24-clock*.8+row*.17)*.035)*dim;const x=u*width;if(j===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}ctx.stroke();}
        }else{
          for(let ring=1;ring<=4;ring++){const r=dim*(.08+ring*.085);ctx.strokeStyle=colors[(ring-1)%3]+'44';ctx.lineWidth=1;ctx.beginPath();ctx.ellipse(cx,cy,r*1.5,r,clock*.1,0,Math.PI*2);ctx.stroke();
            for(let j=0;j<18;j++){const a=j/18*2*Math.PI+clock*(ring%2?1:-1)/ring;const e=sampleBin(j+ring*5,40);ctx.fillStyle=colors[(j+ring)%3];ctx.beginPath();ctx.arc(cx+Math.cos(a)*r*1.5,cy+Math.sin(a)*r,1+e*4.2,0,Math.PI*2);ctx.fill();}}
        }
      } else if (mode === 'particles') {
        const cx = width / 2;
        const cy = height / 2;
        const bass = sampleBin(2, 32);
        const maxDim = Math.min(width, height) * 0.48;

        for (const p of particlesRef.current) {
          if (!reducedMotion) {
            p.angle += p.speed * (isPlaying ? 1 + bass * 2.2 : 0.35) * dt * 60;
          }
          const energy = sampleBin(p.band, 40);
          const dist = p.radius * maxDim + energy * maxDim * 0.42;
          const px = cx + Math.cos(p.angle) * dist * (width / Math.max(height, 1) > 1.8 ? 1.45 : 1.05);
          const py = cy + Math.sin(p.angle) * dist * 0.85;

          ctx.fillStyle = energy > 0.52 ? `rgba(244, 161, 99, ${Math.min(0.95, p.alpha + 0.35)})` : `rgba(222, 109, 54, ${Math.min(0.85, p.alpha + energy * 0.4)})`;
          ctx.beginPath();
          ctx.arc(px, py, p.size + energy * 2.2, 0, Math.PI * 2);
          ctx.fill();
        }

        // Subtle bass ring
        ctx.strokeStyle = `rgba(222, 109, 54, ${0.14 + bass * 0.35})`;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(cx, cy, maxDim * (0.28 + bass * 0.16), 0, Math.PI * 2);
        ctx.stroke();
      }
    };

    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [mode, isPlaying, targetFpsCap,visible]);

  return (
    <canvas
      ref={canvasRef}
      className={`w-full h-full block ${className}`}
      aria-label="Grafik visualizer spektrum audio real-time"
    />
  );
}


