import {useEffect,useRef,useState,type ReactNode} from 'react';
import {audioEngine} from '../engine/audioEngine';
import {makeMilkdropPreset,MILKDROP_NAMES} from '../engine/milkdropPresets';
import {frameDeadline} from '../engine/spectrumMotion';
const KEY='tron_milkdrop_preset_v1',AUTO='tron_milkdrop_auto_v1';
const stored=()=>{try{return Math.max(0,Math.min(MILKDROP_NAMES.length-1,Number(localStorage.getItem(KEY))||0));}catch{return 0;}};
export function MilkdropCanvas({playing,visible,fpsCap,fallback}:{playing:boolean;visible:boolean;fpsCap:number;fallback:ReactNode}){
 const canvas=useRef<HTMLCanvasElement>(null);
 const wrapper=useRef<HTMLDivElement>(null);
 const [index,setIndex]=useState(stored);
 const [automatic,setAutomatic]=useState(()=>{try{return localStorage.getItem(AUTO)!=='0'}catch{return true}});
 const [status,setStatus]=useState<'loading'|'ready'|'fallback'>('loading');
 const idx=useRef(index),auto=useRef(automatic),play=useRef(playing),fps=useRef(fpsCap);
 idx.current=index;auto.current=automatic;play.current=playing;fps.current=fpsCap;
 useEffect(()=>{try{localStorage.setItem(KEY,String(index));localStorage.setItem(AUTO,automatic?'1':'0');}catch{}},[index,automatic]);
 useEffect(()=>{
  if(!visible||!canvas.current)return;
  const target=canvas.current;
  let stopped=false,raf=0,observer:ResizeObserver|null=null,visualizer:ReturnType<typeof import('butterchurn').default.createVisualizer>|null=null,node:AudioNode|null=null,gl:WebGL2RenderingContext|null=null;
  let deadline=0,last=0,loaded=-1,activePresetMs=0,lastTick=0;
  let lastW=0,lastH=0;
  const measures=()=>{const w=Math.max(32,target.clientWidth),h=Math.max(32,target.clientHeight),scale=Math.min(1,960/w,540/h);return [Math.max(32,Math.round(w*scale)),Math.max(32,Math.round(h*scale))] as const};
  const fallbackNow=()=>{if(!stopped){cancelAnimationFrame(raf);observer?.disconnect();if(node&&visualizer){try{visualizer.disconnectAudio(node)}catch{};node=null;}setStatus('fallback');}};
  const lost=(e:Event)=>{e.preventDefault();fallbackNow();};
  target.addEventListener('webglcontextlost',lost);
  setStatus('loading');
  (async()=>{
    try{
     // Same-origin, bundled engine only; no downloaded/executed user preset.
     const {default:raw}=await import('butterchurn');
     const bc=typeof raw.createVisualizer==='function'?raw:(raw as unknown as {default:typeof raw}).default;
     if(!bc||typeof bc.createVisualizer!=='function')throw Error('Butterchurn export unavailable');
     if(stopped)return;
     const [w,h]=measures();lastW=w;lastH=h;target.width=w;target.height=h;
     gl=target.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false,premultipliedAlpha:false});
     if(!gl)throw Error('WebGL2 unavailable');
     const ctx=audioEngine.ensureContext();
     visualizer=bc.createVisualizer(ctx,target,{width:w,height:h,pixelRatio:1,textureRatio:1,meshWidth:32,meshHeight:24});
     node=audioEngine.analyser;
     if(node)visualizer.connectAudio(node);
     const inst=visualizer;
     inst.loadPreset(makeMilkdropPreset(idx.current),0);loaded=idx.current;
     inst.render();if(gl.getError()!==gl.NO_ERROR)throw Error('WebGL initialization');
     setStatus('ready');
     observer=new ResizeObserver(()=>{if(stopped)return;const [w,h]=measures();if(w!==lastW||h!==lastH){lastW=w;lastH=h;try{target.width=w;target.height=h;inst.setRendererSize(w,h);}catch{fallbackNow()}}});
     observer.observe(target);
     const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
     const draw=(time:number)=>{
      if(stopped)return;
      const interval=reduce?250:play.current?1000/Math.max(15,Math.min(60,fps.current)):125;
      const next=frameDeadline(time,deadline,interval);
      if(next!==null){
       deadline=next;
       try{
        const elapsed=lastTick?Math.min(250,Math.max(0,time-lastTick)):0;lastTick=time;
        if(play.current&&auto.current&&!reduce)activePresetMs+=elapsed;
        if(activePresetMs>=18000){idx.current=(idx.current+1)%MILKDROP_NAMES.length;setIndex(idx.current);activePresetMs=0;}
        const changed=loaded!==idx.current;
        if(changed){
         inst.loadPreset(makeMilkdropPreset(idx.current),reduce?0:2);loaded=idx.current;activePresetMs=0;
        }
        if(play.current||!last||changed||time-last>125){inst.render();last=time;}
       }catch(error){console.warn('MilkDrop frame:',error);fallbackNow();return;}
      }
      raf=requestAnimationFrame(draw);
     };
     raf=requestAnimationFrame(draw);
    }catch(error){console.warn('MilkDrop setup:',error);fallbackNow();}
  })();
  return ()=>{stopped=true;cancelAnimationFrame(raf);observer?.disconnect();target.removeEventListener('webglcontextlost',lost);if(node&&visualizer)try{visualizer.disconnectAudio(node)}catch{};gl?.getExtension('WEBGL_lose_context')?.loseContext();};
 },[visible]);
 return <div ref={wrapper} className="milkdrop-stage" data-renderer={status}>
  <canvas ref={canvas} className="milkdrop-canvas" aria-label="Visualizer MilkDrop WebGL2" style={{visibility:status==='fallback'?'hidden':'visible'}}/>
  {status==='loading'&&<div className="milkdrop-note">Memuat MilkDrop…</div>}
  {status==='fallback'&&<div className="milkdrop-fallback">{fallback}<span className="milkdrop-note">WebGL2 tidak tersedia · grafik cadangan</span></div>}
  <div className="milkdrop-controls" onClick={e=>e.stopPropagation()} onKeyDown={e=>e.stopPropagation()}>
   <button type="button" aria-label="Preset sebelumnya" onClick={()=>setIndex(i=>(i-1+MILKDROP_NAMES.length)%MILKDROP_NAMES.length)}>‹</button>
   <select aria-label="Preset MilkDrop" value={index} onChange={e=>setIndex(Number(e.target.value))}>{MILKDROP_NAMES.map((n,i)=><option value={i} key={n}>{n}</option>)}</select>
   <button type="button" aria-label="Preset berikutnya" onClick={()=>setIndex(i=>(i+1)%MILKDROP_NAMES.length)}>›</button>
   <button type="button" aria-label="Ganti preset otomatis" aria-pressed={automatic} onClick={()=>setAutomatic(a=>!a)}>{automatic?'Auto':'Manual'}</button>
  </div>
 </div>
}
