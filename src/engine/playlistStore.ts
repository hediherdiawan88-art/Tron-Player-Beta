import type {MediaTrack} from '../types/media';
const KEY='tron_playlist_v2';
const DB='tron_player_media_v2';
function open():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{
  const req=indexedDB.open(DB,1);
  req.onupgradeneeded=()=>req.result.createObjectStore('files');
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
});}
async function useStore<T>(mode:IDBTransactionMode,action:(s:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
 const db=await open();
 try{return await new Promise<T>((resolve,reject)=>{
  const tx=db.transaction('files',mode);const req=action(tx.objectStore('files'));
  tx.oncomplete=()=>resolve(req.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
 });}finally{db.close();}
}
export const storeFile=(id:string,file:Blob)=>useStore('readwrite',s=>s.put(file,id));
export const removeFile=(id:string)=>useStore('readwrite',s=>s.delete(id));
export const removeAllFiles=()=>useStore('readwrite',s=>s.clear());
export function savePlaylist(tracks:MediaTrack[],current:string){
 const persistent=tracks.filter(t=>!t.isLocalFile||t.savedLocal).map(t=>({...t,src:t.isLocalFile||t.isDemo?'':t.src}));
 localStorage.setItem(KEY,JSON.stringify({tracks:persistent,current}));
}
export async function restorePlaylist():Promise<{tracks:MediaTrack[],current:string,missing:number}|null>{
 const raw=localStorage.getItem(KEY);if(!raw)return null;
 const saved=JSON.parse(raw);
 if(!Array.isArray(saved.tracks))throw Error('Playlist tidak valid');
 const tracks:MediaTrack[]=[];let missing=0;
 for(const t of saved.tracks as MediaTrack[]){
   if(!t.id||!t.title||!['audio','video'].includes(t.kind))continue;
   if(t.isLocalFile){
    const blob=await useStore<Blob|undefined>('readonly',s=>s.get(t.id));
    if(!blob){missing++;continue;}
    tracks.push({...t,src:URL.createObjectURL(blob),savedLocal:true});
   }else tracks.push(t);
 }
 return {tracks,current:tracks.some(t=>t.id===saved.current)?saved.current:tracks[0]?.id||'',missing};
}
