import assert from 'node:assert/strict';
import {localEnhance,localFormatLyrics,projectionCpu} from '../src/engine/localEnhance.ts';
import {resolveActivePipeline} from '../src/engine/hardwareEngine.ts';
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-5);
const v=projectionCpu([.8,.3,.1]);near(v[0],-1.2);near(v[1],.3);near(v[2],.9);
assert.equal(localFormatLyrics('[00:01.50]contoh',90),'[00:01.50]contoh');
assert.equal(localFormatLyrics('contoh satu\ncontoh dua',10),'[00:00.00]contoh satu\n[00:05.00]contoh dua');
const result=await localEnhance('Bass dalam','eco',null,null);
assert.equal(result.audio.eqBands.length,10);
assert.ok(result.audio.preamp<=0);
assert.ok(result.summary.includes('CPU lokal'));
assert.ok(!result.summary.includes('WebNN NPU (hasil'));
assert.equal(result.recommendedEngine,'auto');
assert.equal(resolveActivePipeline('eco',null).targetFpsCap,30);
console.log('LOCAL_DSP_TESTS_OK');

// Smart Karaoke timing must not highlight future words prematurely.
import { parseLyrics } from '../src/engine/lyricsParser';
import { karaokeFrame } from '../src/engine/karaoke';
const cues=parseLyrics('[00:02.00]<00:02.00>uji <00:03.00>kata\n[00:05.00]baris kedua\n[68:54.20]penutup');
assert.equal(cues[0].text,'uji kata');
assert.equal(cues[0].words?.[1].time,3);
assert.equal(cues[2].time,4134.2);
assert.equal(karaokeFrame(cues,0.1,0,2).upcoming?.text,'uji kata');
assert.equal(karaokeFrame(cues,0.1,0,2).active,null);
assert.equal(karaokeFrame(cues,2.4,0,2).active?.text,'uji kata');
assert.equal(karaokeFrame(cues,4,0,2).upcoming?.text,'baris kedua');
assert.equal(karaokeFrame(cues,4,1,1).upcoming,null);
console.log('KARAOKE_TIMING_OK');

import {replaceLyricText} from '../src/engine/lyricEdit';
const sample='[ti:Uji]\r\n[00:01.00]<00:01.00>Teks <00:02.00>awal\r\n[00:04.00]Lain\r\n';
assert.equal(replaceLyricText(sample,0,'Teks revisi'),'[ti:Uji]\r\n[00:01.00]Teks revisi\r\n[00:04.00]Lain\r\n');
const duplicate='[00:08.00][00:02.00]Bersama\n[00:03.00]Tengah';
const dupResult=replaceLyricText(duplicate,0,'Koreksi');
assert.deepEqual(parseLyrics(dupResult).map(x=>[x.time,x.text]),[[2,'Koreksi'],[3,'Tengah'],[8,'Bersama']]);
assert.equal(replaceLyricText(duplicate,0,''),duplicate);
const srt='1\r\n00:00:01,000 --> 00:00:03,000\r\nUji\r\n\r\n2\r\n00:00:04,000 --> 00:00:05,000\r\nLain';
assert.equal(replaceLyricText(srt,0,'Benar'),'1\r\n00:00:01,000 --> 00:00:03,000\r\nBenar\r\n\r\n2\r\n00:00:04,000 --> 00:00:05,000\r\nLain');
assert.equal(replaceLyricText('Satu\nDua',1,'Dua revisi'),'Satu\nDua revisi');
console.log('LYRIC_INLINE_SOURCE_PRESERVATION_OK');

import {chunkOrder,mergeChunk,activeSubtitle,subtitleStamp,exportSubtitle} from '../src/engine/smartSubtitle';
const subTrack={id:'t',title:'Uji',artist:'Uji',album:'Uji',kind:'video' as const,duration:92,format:'MP4',src:''};
const speechCues=[{id:'s0-0',start:1,end:3,text:'Tes dialog'},{id:'s0-1',start:4,end:5,text:'Baris lain'}];
assert.deepEqual(chunkOrder(32,92,[1],false),[2,3]);
assert.deepEqual(chunkOrder(62,92,[2],true),[3,0,1]);
assert.deepEqual(chunkOrder(0,92,[0,1,2,3],false),[]);
const savedSub=mergeChunk(subTrack,0,speechCues,'CPU');
assert.deepEqual(savedSub.subtitleCoverage,[0]);
const dup=mergeChunk(savedSub,1,[{id:'s1-0',start:2,end:3,text:'Tes dialog'}],'CPU');
assert.equal(dup.subtitles?.length,2);
assert.equal(activeSubtitle(speechCues,2)?.text,'Tes dialog');
assert.equal(activeSubtitle(speechCues,3.5),undefined);
assert.equal(subtitleStamp(3661.234),'01:01:01,234');
assert.match(exportSubtitle([{...speechCues[0],translation:'Uji'}],'srt',true),/00:00:01,000 --> 00:00:03,000\nTes dialog\nUji/);
assert.ok(exportSubtitle(speechCues,'vtt',false).startsWith('WEBVTT\n\n'));
console.log('SMART_SUBTITLE_SCHEDULING_EXPORT_OK');

import {canRepairLrc,repairLrcTail} from '../src/engine/repairLyrics';
const oldLong='[ti:Uji]\r\n[00:01.00]<00:01.00>Baik <00:02.00>sekali\r\n[30:10.50]Sebelum\r\n[30:11.00]Kalimat macet\r\n[30:17.00]Kalimat macet\r\n[31:00.00]Kalimat macet';
assert.equal(repairLrcTail(oldLong,'[30:11.00]Ucapan baru\n[30:22.00]Berikutnya',1811),'[ti:Uji]\r\n[00:01.00]<00:01.00>Baik <00:02.00>sekali\r\n[30:10.50]Sebelum\r\n[30:11.00]Ucapan baru\r\n[30:22.00]Berikutnya');
assert.equal(repairLrcTail('[29:00.00][31:00.00]Refren','[30:11.00]Baru',1811),'[29:00.00]Refren\n[30:11.00]Baru');
assert.throws(()=>repairLrcTail(oldLong,'',1811));
assert.equal(canRepairLrc('1\n00:00:01,000 --> 00:00:02,000\nTes'),false);
console.log('KARAOKE_TAIL_REPAIR_OK');


import {freshBand,stepBand,peakColor,frameDeadline} from '../src/engine/spectrumMotion';
const a=freshBand(),b=freshBand();
for(let n=0;n<60;n++)stepBand(a,.85,1/60);
for(let n=0;n<30;n++)stepBand(b,.85,1/30);
near(a.level,b.level);
assert.ok(a.peak>=a.level);
const high=a.level;stepBand(a,0,1/60);
assert.ok(a.level<high&&a.level>high*.8);
assert.ok(a.peak>=high-.001);
for(let n=0;n<120;n++){stepBand(a,0,1/60);assert.ok(a.peak>=a.level);}
assert.ok(a.peak<.01);
assert.equal(peakColor(0),'rgb(25, 153, 95)');
assert.equal(peakColor(1),'rgb(197, 43, 54)');
for(const hz of [60,59.94,120]){let next=0,frames=0;
 for(let i=0;i<Math.round(hz*5);i++){const n=frameDeadline(i*1000/hz,next,1000/60);if(n!==null){next=n;frames++;}}
 assert.ok(frames>=298&&frames<=302,`${hz} Hz: ${frames}`);
}
console.log('SPECTRUM_ENVELOPE_PEAK_AND_FRAME_PACING_OK');


import {normalizeTheme,THEMES} from '../src/engine/studioThemes';
import {makeMilkdropPreset,MILKDROP_NAMES} from '../src/engine/milkdropPresets';
assert.equal(normalizeTheme('unknown'),'pearl');
assert.equal(new Set(THEMES.map(x=>normalizeTheme(x.id))).size,4);
assert.equal(new Set(MILKDROP_NAMES).size,5);
assert.equal(new Set(MILKDROP_NAMES.map((_,i)=>makeMilkdropPreset(i).comp)).size,5);
assert.ok(MILKDROP_NAMES.every((_,i)=>typeof makeMilkdropPreset(i).frame_eqs==='function'));
console.log('NEON_THEME_AND_ORIGINAL_MILKDROP_PRESETS_OK');

import {VISUALIZER_MODES,normalizeVisualizerMode} from '../src/engine/visualizerModes';
assert.equal(VISUALIZER_MODES.length,7);
for(const id of ['tunnel','prism','orbit','unknown',null])assert.equal(normalizeVisualizerMode(id),'bars');
for(const {id} of VISUALIZER_MODES)assert.equal(normalizeVisualizerMode(id),id);
console.log('VISUALIZER_REMOVED_MODES_MIGRATION_OK');
