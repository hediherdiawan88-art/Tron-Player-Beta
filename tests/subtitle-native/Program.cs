using TronPlayer;
static void Check(bool ok,string label){if(!ok)throw new Exception(label);}
var w=SubtitleTiming.Window(1,90);Check(w.offset==28&&w.start==30&&w.end==60&&w.length==34,"overlap");
var text="1\n00:00:00,100 --> 00:00:01,100\nPrevious window\n\n2\n00:00:03,000 --> 00:00:05,000\nTest spoken line\n\n3\n00:00:08,000 --> 00:00:10,000\n[Music]\n\n4\n00:00:32,000 --> 00:00:33,500\nNext window\n";
var parsed=SubtitleTiming.Parse(text,1,90);
Check(parsed.Count==1&&parsed[0].start==31&&parsed[0].end==33&&parsed[0].text=="Test spoken line","offset and midpoint gate");
Check(SubtitleTiming.Parse("1\n00:00:04,000 --> 00:00:04,000\nInvalid",0,90).Count==0,"bad timestamp");
Check(SubtitleTiming.Parse("1\n00:00:03,000 --> 00:00:05,000\nTest line\n\n2\n00:00:04,000 --> 00:00:06,000\nTest line",0,90).Count==1,"dedup");
if(args.Length>0){var actual=SubtitleTiming.Parse(File.ReadAllText(args[0]),0,30);Check(actual.Count>0&&actual.Any(c=>c.text.Contains("subtitle",StringComparison.OrdinalIgnoreCase)),"actual Whisper result");Console.WriteLine("WHISPER_REAL_SRT_PARSE_OK");}
Console.WriteLine("SMART_SUBTITLE_NATIVE_TIMING_OK");
