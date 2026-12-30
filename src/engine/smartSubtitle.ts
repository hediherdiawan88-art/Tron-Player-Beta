import {desktopHost} from './nativeBridge';
import type {MediaTrack,SubtitleCue} from '../types/media';
export const CHUNK=30;
export type SubtitleModel='base'|'small'|'turbo';
export type SubtitleSettings={enabled:boolean;model:SubtitleModel;language:string;gpu:boolean;dual:boolean};
export const DEFAULT_SUBTITLE:SubtitleSettings={enabled:false,model:'small',language:'auto',gpu:true,dual:true};
export function chunkOrder(time:number,duration:number,done:number[],all:boolean):number[]{
 if(!Number.isFinite(duration)||duration<=0||duration>21600)return [];
 const n=Math.ceil(duration/CHUNK),here=Math.min(n-1,Math.max(0,Math.floor(time/CHUNK))), covered=new Set(done);
 const preferred=Array.from({length:Math.min(3,n-here)},(_,i)=>here+i);
 if(all)preferred.push(...Array.from({length:n},(_,i)=>i));
 return [...new Set(preferred)].filter(x=>!covered.has(x));
}
export function mergeChunk(track:MediaTrack,chunk:number,cues:SubtitleCue[],backend:string):MediaTrack{
 if((track.subtitleCoverage||[]).includes(chunk))return track;
 const existing=track.subtitles||[];
 const incoming=cues.filter(c=>/^s\d+-\d+$/.test(c.id)&&Number.isFinite(c.start)&&Number.isFinite(c.end)&&c.start>=0&&c.end>c.start&&(!track.duration||c.end<=track.duration+.5)&&typeof c.text==='string'&&c.text.trim()&&c.text.length<=800)
  .filter(c=>!existing.some(e=>e.id===c.id||e.text.trim().toLocaleLowerCase()===c.text.trim().toLocaleLowerCase()&&Math.min(e.end,c.end)>Math.max(e.start,c.start)));
 return {...track,subtitles:[...existing,...incoming].sort((a,b)=>a.start-b.start||a.end-b.end),subtitleCoverage:[...new Set([...(track.subtitleCoverage||[]),chunk])].sort((a,b)=>a-b),subtitleBackend:backend};
}
export function activeSubtitle(cues:SubtitleCue[],time:number):SubtitleCue|undefined{
 for(let i=cues.length-1;i>=0;i--){const c=cues[i];if(c.start<=time&&time<c.end)return c;}
 return undefined;
}
export function subtitleStamp(value:number,vtt=false):string{
 let ms=Math.max(0,Math.round(value*1000));const h=Math.floor(ms/3600000);ms%=3600000;const m=Math.floor(ms/60000);ms%=60000;const s=Math.floor(ms/1000);ms%=1000;
 return [h,m,s].map(x=>String(x).padStart(2,'0')).join(':')+(vtt?'.':',')+String(ms).padStart(3,'0');
}
export function exportSubtitle(cues:SubtitleCue[],format:'srt'|'vtt',dual:boolean):string{
 const vtt=format==='vtt';
 return (vtt?'WEBVTT\n\n':'')+cues.map((c,i)=>(vtt?'':i+1+'\n')+subtitleStamp(c.start,vtt)+' --> '+subtitleStamp(c.end,vtt)+'\n'+c.text.replace(/\r?\n/g,' ')+(dual&&c.translation?'\n'+c.translation.replace(/\r?\n/g,' '):'')).join('\n\n')+'\n';
}
type Reply=Record<string,any>;
export function subtitleRequest(command:string,payload:Record<string,unknown>,progress:(s:string)=>void,signal:AbortSignal,files?:File[],timeout=46*60*1000):Promise<Reply>{
 const host=desktopHost();if(!host)return Promise.reject(Error('Smart Subtitle memerlukan aplikasi Windows.'));
 if(signal.aborted)return Promise.reject(Error('Dibatalkan.'));
 const requestId=crypto.randomUUID();
 return new Promise((resolve,reject)=>{
  const clean=()=>{clearTimeout(timer);host.removeEventListener('message',receive);signal.removeEventListener('abort',cancel);};
  const cancel=()=>{if(command==='subtitle-chunk'||command==='subtitle-translate')host.postMessage({command:'subtitle-cancel'});};
  const receive=(e:MessageEvent)=>{const d=e.data;if(d?.requestId!==requestId)return;if(d.type==='subtitle-progress'){progress(String(d.stage||''));return;}clean();if(d.error)reject(Error(String(d.error)));else if(signal.aborted)reject(Error('Dibatalkan.'));else resolve(d);};
  const timer=setTimeout(()=>{clean();cancel();reject(Error('Mesin subtitle tidak merespons.'));},timeout);
  host.addEventListener('message',receive);signal.addEventListener('abort',cancel,{once:true});
  const req={command,requestId,...payload};
  try{
   if(files?.length&&host.postMessageWithAdditionalObjects)host.postMessageWithAdditionalObjects(req,files);
   else host.postMessage(req);
  }catch{try{host.postMessage(req);}catch(err){clean();reject(err);}}
 });
}
export function registerSubtitleSource(id:string,file:File){
 const job=new AbortController();
 return subtitleRequest('subtitle-bind',{sourceId:id,size:file.size},()=>{},job.signal,[file],2500).catch(()=>null);
}
export function removeSubtitleSource(id?:string){if(id)desktopHost()?.postMessage({command:'subtitle-remove',sourceId:id});}
export function clearSubtitleSources(){desktopHost()?.postMessage({command:'subtitle-clear'});}
