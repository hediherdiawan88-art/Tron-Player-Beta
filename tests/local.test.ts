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
