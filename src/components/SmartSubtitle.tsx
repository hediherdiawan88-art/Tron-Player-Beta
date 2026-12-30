import {useRef,useState} from 'react';
import type {MediaTrack,SubtitleCue} from '../types/media';
import {activeSubtitle,exportSubtitle,subtitleStamp,type SubtitleSettings,type SubtitleModel} from '../engine/smartSubtitle';

export function SmartSubtitleCaption({track,time,dual,status}:{track:MediaTrack;time:number;dual:boolean;status?:string}){
 const cue=activeSubtitle(track.subtitles||[],time);if(!cue)return status?<div className="smart-caption-status" role="status">{status}</div>:null;
 return <div className="smart-caption" aria-label="Subtitle otomatis" data-smart-cc="active">
  <span>{cue.text}</span>{dual&&cue.translation&&<span className="smart-caption-translation">{cue.translation}</span>}
 </div>;
}
type Controller={stage:string;busy:boolean;error:string;all:boolean;setAll:(v:boolean)=>void;retry:()=>void;stop:()=>Promise<void>;bind:()=>Promise<void>;translate:()=>Promise<void>};
export function SmartSubtitlePanel({track,settings,change,controller,seek,update}:{track:MediaTrack;settings:SubtitleSettings;change:(s:Partial<SubtitleSettings>)=>void;controller:Controller;seek:(t:number)=>void;update:(fn:(t:MediaTrack)=>MediaTrack)=>void}){
 const [edit,setEdit]=useState<{id:string;field:'text'|'translation';value:string}|null>(null);
 const editRef=useRef<typeof edit>(null);
 const [notice,setNotice]=useState('');
 const cues=track.subtitles||[],count=track.subtitleCoverage?.length||0,total=Math.max(1,Math.ceil(track.duration/30));
 const eligible=track.kind==='video'&&!track.isDemo&&!track.isStreamUrl;
 function save(){const current=editRef.current;if(!current)return;editRef.current=null;const text=current.value.trim();if(text||current.field==='translation')update(t=>({...t,subtitles:t.subtitles?.map(c=>c.id===current.id?{...c,[current.field]:text,...(current.field==='text'?{translation:undefined}:{})}:c)}));setEdit(null);setNotice('Tersimpan otomatis.');}
 function download(format:'srt'|'vtt'){
  const data=exportSubtitle(cues,format,settings.dual);
  const url=URL.createObjectURL(new Blob([data],{type:format==='vtt'?'text/vtt':'application/x-subrip'}));const a=document.createElement('a');a.href=url;a.download=track.title.replace(/[^\p{L}\p{N} _-]/gu,'')+'.'+format;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
 }
 function begin(c:SubtitleCue,field:'text'|'translation'){const next={id:c.id,field,value:c[field]||''};editRef.current=next;setEdit(next);}
 return <section className="smart-panel space-y-3" aria-label="Pengaturan Smart Subtitle">
  <div className="flex items-center justify-between gap-2 flex-wrap">
   <div><h2 className="font-display text-lg font-bold text-[#262b35]">Smart Subtitle</h2><p className="text-xs text-[#58616F]">Caption percakapan lokal · analisis bergilir mengikuti waktu video</p></div>
   <button type="button" className={'caption-cc '+(settings.enabled?'caption-active':'')} onClick={()=>change({enabled:!settings.enabled})}>Auto CC {settings.enabled?'ON':'OFF'}</button>
  </div>
  <div className="karaoke-options flex-wrap">
   <label>Model <select aria-label="Model subtitle" value={settings.model} onChange={e=>change({model:e.target.value as SubtitleModel})}><option value="base">Base · ringan</option><option value="small">Small · seimbang (190 MB)</option><option value="turbo">Large V3 Turbo · detail (574 MB)</option></select></label>
   <label>Bahasa <select aria-label="Bahasa subtitle" value={settings.language} onChange={e=>change({language:e.target.value})}>{[['auto','Otomatis'],['id','Indonesia'],['en','Inggris'],['ja','Jepang'],['ko','Korea'],['zh','Mandarin'],['ar','Arab'],['es','Spanyol'],['fr','Prancis'],['de','Jerman']].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
   <label><input type="checkbox" checked={settings.gpu} onChange={e=>change({gpu:e.target.checked})}/> Vulkan jika tersedia</label>
   <label><input type="checkbox" checked={settings.dual} onChange={e=>change({dual:e.target.checked})}/> Dual subtitle</label>
  </div>
  {!eligible&&<p className="text-xs text-[#58616F]">Auto CC hanya untuk video lokal yang dipilih sendiri. Karaoke audio dan impor subtitle tetap tersedia terpisah.</p>}
  {eligible&&<div className="smart-status">
   <div className="flex justify-between gap-2"><span>{controller.stage||`${count}/${total} bagian dianalisis`}</span><span>{track.subtitleBackend||'Lokal'}</span></div>
   <progress max={total} value={Math.min(count,total)} className="w-full h-1.5" aria-label="Kemajuan subtitle"/>
   {controller.error&&<div className="text-orange-800">{controller.error==='SOURCE_REQUIRED'?'Hubungkan file lokal yang sama satu kali. Subtitle yang sudah tersimpan tidak hilang.':controller.error} <button className="underline" onClick={controller.error==='SOURCE_REQUIRED'?()=>void controller.bind():controller.retry}>{controller.error==='SOURCE_REQUIRED'?'Pilih file':'Coba lagi'}</button></div>}
   <div className="flex gap-2 flex-wrap">
    <button className="smart-action" disabled={controller.busy&&controller.all} onClick={()=>{change({enabled:true});controller.retry();controller.setAll(true);}}>Analisis seluruh video</button>
    <button className="smart-action" disabled={!controller.busy} onClick={()=>{change({enabled:false});void controller.stop();}}>Hentikan</button>
    <button className="smart-action" disabled={controller.busy} onClick={()=>void controller.bind()}>Hubungkan file</button>
    <button className="smart-action" disabled={controller.busy||!cues.length} onClick={()=>{if(confirm('Hapus caption otomatis track ini untuk analisis ulang? Lirik karaoke tidak diubah.')){update(t=>({...t,subtitles:[],subtitleCoverage:[],subtitleBackend:undefined}));controller.retry();}}}>Analisis ulang</button>
   </div>
  </div>}
  <div className="flex gap-2 flex-wrap"><button className="smart-action" disabled={!cues.some(c=>!c.translation)} onClick={()=>void controller.translate()}>Terjemahkan Indonesia · online</button><button className="smart-action" disabled={!cues.length} onClick={()=>download('srt')}>Ekspor SRT</button><button className="smart-action" disabled={!cues.length} onClick={()=>download('vtt')}>Ekspor VTT</button></div>
  <p className="text-xs text-[#58616F]">{notice||'Dobel klik teks untuk edit; klik luar atau Enter menyimpan. Terjemahan online hanya setelah izin; hasil tersimpan offline.'}</p>
  <div className="space-y-1 max-h-[45vh] overflow-y-auto tron-scroll">
   {cues.map(c=><div key={c.id} className="smart-row"><button type="button" onClick={()=>seek(c.start)} className="text-[#D65C26] font-mono text-xs">{subtitleStamp(c.start,true)}</button><div className="min-w-0 flex-1">
    {(['text','translation'] as const).map(field=>edit?.id===c.id&&edit.field===field?<input key={field} aria-label={'Edit subtitle '+field} autoFocus spellCheck={false} className="lyric-inline-input w-full" value={edit.value} onChange={e=>{const next={...edit,value:e.target.value};editRef.current=next;setEdit(next);}} onBlur={save} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();save();}else if(e.key==='Escape'){e.preventDefault();editRef.current=null;setEdit(null);}}}/>:<button key={field} type="button" className={'block w-full text-left text-sm '+(field==='translation'?'text-[#9a4c27] text-xs':'')} onDoubleClick={()=>begin(c,field)} title="Dobel klik untuk edit">{c[field]||(field==='translation'?'Tambah terjemahan…':'')}</button>)}
   </div></div>)}
   {!cues.length&&<p className="text-xs text-[#58616F] py-3">Belum ada percakapan yang dikenali. Aktifkan Auto CC; jika pemrosesan tertinggal, jeda video sebentar agar buffer terisi.</p>}
  </div>
 </section>;
}
