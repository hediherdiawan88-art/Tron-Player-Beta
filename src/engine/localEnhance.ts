import { DEFAULT_PRESETS, DEFAULT_VIDEO_SHADER, type AiEnhanceResponse, type AudioAnalysisStats, type VideoAnalysisStats, type ComputeMode } from '../types/media';

export const DESKTOP = import.meta.env?.MODE === 'desktop' || (typeof location!=='undefined'&&location.hostname === 'tronplayer.example');

type Device = 'npu'|'gpu';
type Tensor = { destroy?: () => void };
type Graph = { destroy?: () => void };
type Context = {
  createTensor(d: {dataType:'float32';shape:number[];writable?:boolean;readable?:boolean}): Promise<Tensor>;
  writeTensor(t:Tensor, data:Float32Array): void;
  dispatch(g:Graph, inputs:Record<string,Tensor>, outputs:Record<string,Tensor>): void;
  readTensor(t:Tensor): Promise<ArrayBuffer>;
  destroy?:()=>void;
};
type Builder = {
  input(n:string,d:{dataType:'float32';shape:number[]}): unknown;
  constant(d:{dataType:'float32';shape:number[]},v:Float32Array):unknown;
  matmul(a:unknown,b:unknown):unknown;
  build(o:Record<string,unknown>):Promise<Graph>;
};
const weights = new Float32Array([-2,1,1, 1,-2,1, 1,1,-2]);
export const projectionCpu = (x: number[]) => [0,1,2].map(j=>x.reduce((sum,n,i)=>sum+n*weights[i*3+j],0));
const clamp = (n:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,Number.isFinite(n)?n:0));
let unavailable = new Set<Device>();
export async function projectLocal(x:number[], device: Device|null): Promise<{scores:number[];backend:string}> {
  const scores = projectionCpu(x);
  if (!device || unavailable.has(device)) return {scores,backend:'CPU lokal'};
  const ml=(globalThis.navigator as unknown as {ml?:{createContext(o:{deviceType:Device}):Promise<Context>}})?.ml;
  const BuilderClass=(globalThis as unknown as {MLGraphBuilder?:new(c:Context)=>Builder}).MLGraphBuilder;
  if(!ml || !BuilderClass) { unavailable.add(device); return {scores,backend:'CPU lokal (WebNN tidak tersedia)'}; }
  let timeout:ReturnType<typeof setTimeout>|undefined;
  let aborted=false;
  let context:Context|undefined, graph:Graph|undefined, input:Tensor|undefined, output:Tensor|undefined;
  const compute=async()=>{
    try {
      context=await ml.createContext({deviceType:device});
      if(aborted)throw Error('timeout');
      const b=new BuilderClass(context);
      const a=b.input('features',{dataType:'float32',shape:[1,3]});
      const w=b.constant({dataType:'float32',shape:[3,3]},weights);
      graph=await b.build({adjustment:b.matmul(a,w)});
      if(aborted)throw Error('timeout');
      input=await context.createTensor({dataType:'float32',shape:[1,3],writable:true});
      output=await context.createTensor({dataType:'float32',shape:[1,3],readable:true});
      if(aborted)throw Error('timeout');
      context.writeTensor(input,new Float32Array(x));
      context.dispatch(graph,{features:input},{adjustment:output});
      const raw=await context.readTensor(output);
      const actual=Array.from(new Float32Array(raw));
      if(actual.length!==3||actual.some((v,i)=>!Number.isFinite(v)||Math.abs(v-scores[i])>0.02))throw Error('hasil tidak valid');
      return {scores:actual,backend:'WebNN '+device.toUpperCase()+' (hasil tervalidasi; perangkat fisik perlu dicek)'};
    } finally { output?.destroy?.();input?.destroy?.();graph?.destroy?.();context?.destroy?.(); }
  };
  try {
    return await Promise.race([compute(),new Promise<never>((_,reject)=>{timeout=setTimeout(()=>{aborted=true;reject(Error('timeout'));},7000)})]);
  } catch {
    unavailable.add(device);
    return {scores,backend:'CPU lokal (WebNN '+device.toUpperCase()+' tidak berhasil)'};
  } finally {if(timeout)clearTimeout(timeout);}
}

export async function localEnhance(goal:string, mode:ComputeMode, audio:AudioAnalysisStats|null, video:VideoAnalysisStats|null):Promise<AiEnhanceResponse> {
  const id=/vokal|dialog/i.test(goal)?'vocal-focus':/bass/i.test(goal)?'bass-studio':/sinema/i.test(goal)?'cinema':/akustik|malam/i.test(goal)?'acoustic':'studio-clarity';
  const preset=DEFAULT_PRESETS.find(p=>p.id===id)!;
  const measured=audio&&audio.rmsLevel>0.005;
  const energies=measured?[audio.bassEnergy,audio.midEnergy,audio.trebleEnergy].map(v=>clamp(v,0,1)):[0.4,0.35,0.3];
  const route=mode==='eco'?null:mode==='gpu'?'gpu':'npu';
  const result=await projectLocal(energies,route);
  const eqBands=preset.bands.map((g,i)=>clamp(g+result.scores[i<3?0:i<7?1:2],-8,8));
  const peakBoost=Math.max(0,...eqBands)+Math.max(preset.bassBoost,preset.vocalClarity,preset.trebleAir);
  const v={...DEFAULT_VIDEO_SHADER};
  if(video) {
    v.brightness=clamp((.5-video.avgLuma)*.16,-.08,.08);
    v.contrast=clamp(1+(0.4-video.contrastSpread)*.25,.95,1.15);
    v.saturation=clamp(1+(0.35-video.avgSaturation)*.25,.9,1.18);
    v.hdrToneMap=0.1;
  }
  return {profileName:preset.name+' · Auto DSP lokal',audio:{eqBands,preamp:clamp(-peakBoost-1,-12,0),bassBoost:preset.bassBoost,vocalClarity:preset.vocalClarity,trebleAir:preset.trebleAir,compressorThreshold:preset.compressorThreshold,compressorRatio:preset.compressorRatio,stereoWidth:preset.stereoWidth},
    video:v,summary:result.backend+'. '+(measured?'Disesuaikan dengan statistik audio sesaat.':'Preset awal; belum ada audio aktif untuk dianalisis.')+' Proyeksi numerik berbobot tetap (bukan AI generatif); media tidak dikirim ke server.',
    recommendedEngine:result.backend.startsWith('WebNN NPU')?'npu':result.backend.startsWith('WebNN GPU')?'gpu':'auto'};
}

export function localFormatLyrics(text:string,duration:number):string {
  if (/\[\d{1,2}:\d{2}/.test(text)) return text;
  const lines=text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean).slice(0,1000);
  const interval=Math.max(.1,(Number.isFinite(duration)&&duration>0?duration:90)/Math.max(1,lines.length));
  return lines.map((line,i)=>{const t=i*interval;return '['+String(Math.floor(t/60)).padStart(2,'0')+':'+(t%60).toFixed(2).padStart(5,'0')+']'+line;}).join('\n');
}
