using TronPlayer;
static void Check(bool ok,string msg){if(!ok)throw new Exception(msg);}
var windows=KaraokeTiming.Windows(1811,1950);
Check(windows.Count==3&&windows[0].Offset==1809&&windows[0].Start==1811&&windows[0].End==1871&&windows[0].Length==64,"tail window");
var sample="1\n00:00:00,100 --> 00:00:01,100\nOld window\n\n2\n00:00:02,000 --> 00:00:05,000\nNew line\n\n3\n00:01:03,000 --> 00:01:04,000\nNext window\n";
var cues=KaraokeTiming.ParseSrt(sample,windows[0]);
Check(cues.Count==1&&cues[0].start==1811&&KaraokeTiming.Lrc(cues)=="[30:11.00] New line","global time and no overwrite");
var padded=KaraokeTiming.ParseSrt("1\n00:00:00,000 --> 00:00:07,000\nSpeech preceded by silence",windows[0]);
Check(padded.Count==1&&padded[0].start==1811,"leading padding clipped to repair boundary");
var repeated=Enumerable.Range(0,7).Select(i=>new SubtitleCue("i"+i,1811+i*5,1814+i*5,"Repeated test phrase")).ToList();
repeated.Add(new("after",1851,1853,"Correct continuation"));
Check(KaraokeTiming.SuspiciousRuns(repeated).Count==1,"loop detection");
var guard=KaraokeTiming.Guard(repeated);
Check(guard.Removed==5&&guard.Cues.Count==3&&guard.Cues[^1].text=="Correct continuation","guard preserves continuation");
var shortRepeat=repeated.Take(4);
Check(KaraokeTiming.Guard(shortRepeat).Removed==0,"four legitimate repetitions");
var refrain=new List<SubtitleCue>{new("a",0,1,"Refrain"),new("b",5,6,"Verse"),new("c",15,16,"Refrain"),new("d",20,21,"Refrain")};
Check(KaraokeTiming.Guard(refrain).Removed==0,"refrains preserved");
Check(KaraokeTiming.Windows(0,3601).Count==61,"long file");
Console.WriteLine("KARAOKE_30_MIN_LOOP_NATIVE_OK");
if(args.Length>0){
    var actual=KaraokeTiming.ParseSrt(File.ReadAllText(args[0]),new(1809,12,1811,1821));
    Check(actual.Count>0&&actual.Any(c=>c.text.Contains("subtitle",StringComparison.OrdinalIgnoreCase))&&actual.All(c=>c.start>=1811),"actual Whisper tail timestamps");
    Console.WriteLine("KARAOKE_REAL_WHISPER_TAIL_SRT_OK");
}
