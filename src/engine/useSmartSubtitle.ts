import {useCallback,useEffect,useRef,useState} from 'react';
import type {MediaTrack,SubtitleCue} from '../types/media';
import {chunkOrder,mergeChunk,subtitleRequest,type SubtitleSettings} from './smartSubtitle';
type Update=(id:string,fn:(track:MediaTrack)=>MediaTrack)=>void;

export function useSmartSubtitle(track:MediaTrack|undefined|null,time:number,settings:SubtitleSettings,canRun:boolean,onUpdate:Update){
 const [stage,setStage]=useState('');
 const [error,setError]=useState('');
 const [all,setAll]=useState(false);
 const [busy,setBusy]=useState(false);
 const job=useRef<{trackId:string;controller:AbortController;promise:Promise<void>;kind:'chunk'|'translation'}|null>(null);
 const blocked=useRef('');
 const latest=useRef({track,time,settings,canRun,all,onUpdate});latest.current={track,time,settings,canRun,all,onUpdate};
 const stop=useCallback(async()=>{const j=job.current;if(j){j.controller.abort();await j.promise.catch(()=>{});}},[]);
 const retry=useCallback(()=>{blocked.current='';setError('');},[]);
 useEffect(()=>{blocked.current='';setError('');setAll(false);void stop();},[track?.id,stop]);
 useEffect(()=>{blocked.current='';setError('');if(!settings.enabled){setAll(false);void stop();}},[settings.enabled,stop]);
 useEffect(()=>{
  const tick=()=>{
   const l=latest.current,t=l.track,j=job.current;
   if(j){if(j.kind==='chunk'&&(!l.settings.enabled||!l.canRun||j.trackId!==t?.id))j.controller.abort();return;}
   if(!l.canRun||!l.settings.enabled||!t||t.kind!=='video'||t.isDemo||t.isStreamUrl||blocked.current===t.id)return;
   const next=chunkOrder(l.time,t.duration,t.subtitleCoverage||[],l.all)[0];
   if(next===undefined){if(l.all)setAll(false);return;}
   if(!t.subtitleSource&&!t.codecCache){blocked.current=t.id;setError('SOURCE_REQUIRED');return;}
   const controller=new AbortController(),id=t.id;
   setBusy(true);setStage('Menyiapkan Auto CC…');setError('');
   const promise=subtitleRequest('subtitle-chunk',{
    sourceId:t.subtitleSource||'',codecCache:t.codecCache||'',chunk:next,duration:t.duration,model:l.settings.model,language:l.settings.language,gpu:l.settings.gpu
   },setStage,controller.signal).then(reply=>{
    if(controller.signal.aborted)return;
    if(reply.chunk!==next||!Array.isArray(reply.cues))throw Error('Respons subtitle tidak valid.');
    latest.current.onUpdate(id,old=>mergeChunk(old,next,reply.cues as SubtitleCue[],String(reply.backend||'Whisper')));
   }).catch(e=>{if(!controller.signal.aborted){blocked.current=id;setError(String(e?.message||e));setAll(false);}})
   .finally(()=>{if(job.current?.controller===controller){job.current=null;setBusy(false);setStage('');}});
   job.current={trackId:id,controller,promise,kind:'chunk'};
  };
  const timer=window.setInterval(tick,700);return()=>{clearInterval(timer);job.current?.controller.abort();};
 },[]);
 const bind=useCallback(async()=>{
  const t=latest.current.track;if(!t||t.isDemo||t.isStreamUrl)return;
  blocked.current=t.id;
  await stop();
  const id=t.subtitleSource||crypto.randomUUID(),controller=new AbortController();
  try{await subtitleRequest('subtitle-pick',{sourceId:id,size:t.subtitleSize||0},setStage,controller.signal,undefined,5*60*1000);
   latest.current.onUpdate(t.id,old=>({...old,subtitleSource:id}));retry();
  }catch(e){setError(String((e as Error).message));}
 },[stop,retry]);
 const translate=useCallback(async()=>{
  const t=latest.current.track;
  if(!t)return;
  const cues=(t.subtitles||[]).filter(c=>!c.translation).slice(0,2500);
  if(!cues.length)return;
  await stop();
  const controller=new AbortController(),id=t.id;
  setBusy(true);setStage('Menyiapkan terjemahan…');
  const promise=subtitleRequest('subtitle-translate',{cues},setStage,controller.signal).then(r=>{
   if(controller.signal.aborted)return;
   const translated=r.translations||{},textById=new Map(cues.map(c=>[c.id,c.text]));
   latest.current.onUpdate(id,old=>({...old,subtitles:old.subtitles?.map(c=>typeof translated[c.id]==='string'&&c.text===textById.get(c.id)?{...c,translation:translated[c.id].slice(0,1000)}:c)}));
  }).catch(e=>{if(!controller.signal.aborted)setError(String(e?.message||e));})
   .finally(()=>{if(job.current?.controller===controller){job.current=null;setBusy(false);setStage('');}});
  job.current={trackId:id,controller,promise,kind:'translation'};
  await promise;
 },[stop]);
 return {stage,busy,error,all,setAll,retry,stop,bind,translate};
}
