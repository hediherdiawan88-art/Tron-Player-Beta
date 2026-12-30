using TronPlayer;
using System.Diagnostics;
static void Check(bool ok,string label){if(!ok)throw new Exception("FAIL: "+label);}
var ffmpeg=Environment.GetEnvironmentVariable("TRON_TEST_FFMPEG")??"ffmpeg";
var ffprobe=Environment.GetEnvironmentVariable("TRON_TEST_FFPROBE")??"ffprobe";
var temp=Path.Combine(Path.GetTempPath(),"tron-codec-test-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(temp);
try{
    var cache=Path.Combine(temp,"cache");
    async Task Make(string file,params string[] codecs){
        var args=new List<string>{"-v","error","-y","-f","lavfi","-i","testsrc2=size=160x90:rate=12","-f","lavfi","-i","sine=frequency=440:sample_rate=44100","-t","2","-threads","2"};
        args.AddRange(codecs);args.Add(file);
        var (status,_,error)=await CodecService.Run(ffmpeg,args,null,CancellationToken.None);
        Check(status==0,"fixture "+error);
    }
    async Task<CodecService.Result> Test(string file,string kind,string mode){
        var result=await CodecService.Prepare(file,Guid.NewGuid(),_=>{},CancellationToken.None,ffmpeg,ffprobe,cache,false);
        Check(result.Kind==kind&&result.Mode==mode,file+" "+result.Mode);
        var meta=await CodecService.Probe(ffprobe,Path.Combine(cache,result.FileName),CancellationToken.None);
        Check(meta.Duration>1.5&&meta.Duration<3,"duration");
        if(kind=="video")Check(meta.Video=="h264","video codec");
        Check(meta.Audio is "aac" or "mp3","audio codec");
        var (status,_,error)=await CodecService.Run(ffmpeg,new[]{"-v","error","-i",Path.Combine(cache,result.FileName),"-f","null","-"},null,CancellationToken.None);
        Check(status==0,"complete decode "+error);
        Console.WriteLine(Path.GetExtension(file)+" "+mode+" OK");return result;
    }
    string ts=Path.Combine(temp,"h264.ts");
    await Make(ts,"-c:v","libx264","-pix_fmt","yuv420p","-c:a","aac","-f","mpegts");
    var remux=await Test(ts,"video","Remux");
    async Task<string> FrameHash(string path){
        var (code,hash,error)=await CodecService.Run(ffmpeg,new[]{"-v","error","-i",path,"-map","0:v:0","-f","hash","-hash","sha256","-"},null,CancellationToken.None);
        Check(code==0,error);return hash;
    }
    Check(await FrameHash(ts)==await FrameHash(Path.Combine(cache,remux.FileName)),"remux decoded frame identity");
    string ts2=Path.Combine(temp,"mpeg2.ts");
    await Make(ts2,"-c:v","mpeg2video","-c:a","mp2","-f","mpegts");
    await Test(ts2,"video","CPU");
    string avi=Path.Combine(temp,"test.avi");
    await Make(avi,"-c:v","mpeg4","-c:a","pcm_s16le");
    await Test(avi,"video","CPU");
    string mkv=Path.Combine(temp,"test.mkv");
    await Make(mkv,"-c:v","libx264","-c:a","ac3");
    await Test(mkv,"video","Audio AAC");
    string flv=Path.Combine(temp,"test.flv");
    await Make(flv,"-c:v","flv","-c:a","libmp3lame");
    await Test(flv,"video","CPU");
    string ac3=Path.Combine(temp,"test.ac3");
    var audio=await CodecService.Run(ffmpeg,new[]{"-v","error","-f","lavfi","-i","sine=frequency=330","-t","2","-c:a","ac3",ac3},null,CancellationToken.None);
    Check(audio.Code==0,audio.Error);await Test(ac3,"audio","Audio AAC");
    Check(CodecRange.TryParse("bytes=10-19",100,out long a,out long b)&&a==10&&b==19,"closed range");
    Check(CodecRange.TryParse("bytes=-10",100,out a,out b)&&a==90&&b==99,"suffix range");
    Check(CodecRange.TryParse("bytes=50-",100,out a,out b)&&a==50&&b==99,"open range");
    Check(!CodecRange.TryParse("bytes=100-",100,out _,out _),"unsatisfiable range");
    Check(!CodecRange.TryParse("bytes=0-2,4-7",100,out _,out _),"multiple ranges rejected");
    var raw=Path.Combine(temp,"raw.bin");File.WriteAllBytes(raw,Enumerable.Range(0,100).Select(x=>(byte)x).ToArray());
    using(var range=new CodecRange(File.OpenRead(raw),10,10)){
        var bytes=new byte[40];Check(range.Read(bytes,0,40)==10&&bytes[0]==10&&bytes[9]==19,"bounded stream");
        Check(range.Read(bytes,0,40)==0,"range EOF");range.Seek(5,SeekOrigin.Begin);Check(range.Read(bytes,0,40)==5&&bytes[0]==15,"range seek");
    }
    Check(CodecService.IsCacheFile(remux.FileName)&&!CodecService.IsCacheFile("secret.txt"),"cache file guard");
    using var cancel=new CancellationTokenSource();cancel.Cancel();
    try{await CodecService.Prepare(ts,Guid.NewGuid(),_=>{},cancel.Token,ffmpeg,ffprobe,cache,false);throw new Exception("cancel ignored");}
    catch(OperationCanceledException){}
    Console.WriteLine("CODEC_NATIVE_PIPELINE_OK");
}finally{Directory.Delete(temp,true);}
