import type { MediaKind } from '../types/media';
import { desktopHost } from './nativeBridge';
export const VIDEO_EXT=/\.(mp4|webm|mkv|mov|m4v|ogv|avi|ts|mts|m2ts|wmv|flv|mpeg|mpg|3gp|3g2|vob|rm|rmvb|asf)$/i;
export const AUDIO_EXT=/\.(mp3|wav|flac|ogg|oga|m4a|aac|opus|wma|aiff|aif|ac3|eac3|dts|ape|wv|tta)$/i;
const NATIVE_FIRST=/\.(ts|mts|m2ts|wmv|flv|mpeg|mpg|vob|rm|rmvb|asf|ac3|eac3|dts|ape|wv|tta)$/i;
export const CODEC_ACCEPT='audio/*,video/*,.ts,.mts,.m2ts,.mkv,.avi,.mov,.wmv,.flv,.mpg,.mpeg,.vob,.3gp,.3g2,.rm,.rmvb,.asf,.flac,.opus,.wma,.aiff,.ac3,.eac3,.dts,.ape,.wv,.tta,.lrc,.srt,.vtt,.txt';
export type CodecResult={name:string;src:string;kind:MediaKind;mode:string;duration:number};
export function isCacheName(name:unknown):name is string{return typeof name==='string'&&/^[a-f0-9]{32}\.(mp4|m4a)$/.test(name);}
export async function requiresCodec(file:File,kind:MediaKind,signal:AbortSignal):Promise<boolean>{
 if(NATIVE_FIRST.test(file.name))return true;
 // Probe actual first decoded data, rather than trusting just the suffix or MIME.
 return new Promise(resolve=>{
   if(signal.aborted){resolve(false);return;}
   const el=document.createElement(kind==='video'?'video':'audio');
   const url=URL.createObjectURL(file);
   el.preload='auto';el.muted=true;
   let done=false;
   const finish=(fallback:boolean)=>{if(done)return;done=true;clearTimeout(timer);signal.removeEventListener('abort',cancel);el.onloadeddata=null;el.onerror=null;el.removeAttribute('src');el.load();URL.revokeObjectURL(url);resolve(fallback);};
   const cancel=()=>finish(false);const timer=setTimeout(()=>finish(true),5000);
   el.onloadeddata=()=>finish(false);el.onerror=()=>finish(true);
   signal.addEventListener('abort',cancel,{once:true});
   el.src=url;el.load();
 });
}
export function deleteCodec(name:unknown){if(isCacheName(name))desktopHost()?.postMessage({command:'codec-remove',name});}
export function clearCodec(){desktopHost()?.postMessage({command:'codec-clear'});}
export function prepareCodec(file:File,onProgress:(s:string)=>void,signal:AbortSignal):Promise<CodecResult>{
 const host=desktopHost();if(!host)return Promise.reject(Error('Codec Engine memerlukan aplikasi Windows.'));
 if(signal.aborted)return Promise.reject(Error('Impor dibatalkan.'));
 const requestId=crypto.randomUUID();
 return new Promise((resolve,reject)=>{
   const cleanup=()=>{clearTimeout(timer);host.removeEventListener('message',receive);signal.removeEventListener('abort',cancel);};
   const cancel=()=>host.postMessage({command:'codec-cancel'});
   const timer=setTimeout(()=>{cleanup();cancel();reject(Error('Waktu persiapan codec habis.'));},125*60*1000);
   const receive=(e:MessageEvent)=>{
     const d=e.data;if(d?.requestId!==requestId)return;
     if(d.type==='codec-progress'){onProgress(String(d.stage||'Menyiapkan media…'));return;}
     cleanup();
     if(d.error){reject(Error(String(d.error)));return;}
     if(!isCacheName(d.name)||d.src!=='https://troncodec.example/codec/'+d.name||!['audio','video'].includes(d.kind)||!['Remux','Audio AAC','GPU','CPU'].includes(d.mode)){
       reject(Error('Respons codec tidak valid.'));return;
     }
     if(signal.aborted){deleteCodec(d.name);reject(Error('Impor dibatalkan.'));return;}
     resolve({name:d.name,src:d.src,kind:d.kind,mode:d.mode,duration:Number(d.duration)||0});
   };
   host.addEventListener('message',receive);signal.addEventListener('abort',cancel,{once:true});
   const request={command:'codec-prepare',requestId,fileName:file.name,size:file.size};
   // Only pass user-selected DOM File objects, never a path string.
   try{
     if(host.postMessageWithAdditionalObjects)host.postMessageWithAdditionalObjects(request,[file]);
     else host.postMessage(request);
   }catch{try{host.postMessage(request);}catch(err){cleanup();reject(err);}}
 });
}
