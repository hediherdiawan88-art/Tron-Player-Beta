using System.Diagnostics;
using System.Globalization;
using System.IO.Compression;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text.Json;

namespace TronPlayer;

// FFmpeg is an independent local command-line tool, obtained from its published Windows build.
// Never use the user's media as a URL or read a file path supplied as arbitrary JSON.
internal static class CodecService
{
    internal const string DownloadUrl = "https://github.com/GyanD/codexffmpeg/releases/download/9.1/ffmpeg-9.1-essentials_build.zip";
    internal const string DownloadSha = "b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd";
    internal const long DownloadBytes = 119467219;
    internal const long MaxCache = 10L * 1024 * 1024 * 1024;
    const long Reserve = 4L * 1024 * 1024 * 1024;
    internal const string Formats = "mpegts,mpeg,mpegvideo,mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,asf,flv,ogg,wav,mp3,aac,aiff,flac,ape,wv,ac3,eac3,dts,rm,tta";
    internal static string Base => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"TronPlayer");
    internal static string Cache => Path.Combine(Base,"CodecCache");
    internal static string Tools => Path.Combine(Base,"CodecTools","ffmpeg-9.1");
    internal static string FFmpeg => Path.Combine(Tools,"ffmpeg.exe");
    internal static string FFprobe => Path.Combine(Tools,"ffprobe.exe");
    internal static bool Installed => File.Exists(FFmpeg) && File.Exists(FFprobe);
    internal record MediaInfo(string Kind,string Video,string Audio,string PixelFormat,double Duration);
    internal record Result(string FileName,string Kind,string Mode,double Duration);
    static string[] Input(string source) => new[]{"-protocol_whitelist","file,pipe","-format_whitelist",Formats,"-i",source};
    internal static async Task Install(Action<string> progress,CancellationToken ct)
    {
        if(Installed)return;
        Directory.CreateDirectory(Tools);
        if(new DriveInfo(Path.GetPathRoot(Tools)!).AvailableFreeSpace<Reserve+450L*1024*1024)throw new IOException("Ruang disk tidak cukup untuk unduhan codec.");
        var temp=Path.Combine(Tools,Guid.NewGuid().ToString("N")+".download");
        var staging=Path.Combine(Tools,Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(staging);
        try{
            using var client=new HttpClient{Timeout=Timeout.InfiniteTimeSpan};
            using var response=await client.GetAsync(DownloadUrl,HttpCompletionOption.ResponseHeadersRead,ct);
            response.EnsureSuccessStatusCode();
            using(var input=await response.Content.ReadAsStreamAsync(ct))
            using(var output=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None,128*1024,true)){
                byte[] buf=new byte[128*1024];long total=0;int n;int prev=-1;
                while((n=await input.ReadAsync(buf,ct))>0){
                    total+=n;if(total>DownloadBytes)throw new IOException("Ukuran unduhan codec tidak cocok.");
                    await output.WriteAsync(buf.AsMemory(0,n),ct);
                    int pct=(int)(100*total/DownloadBytes);if(pct!=prev){prev=pct;progress("Mengunduh codec: "+pct+"%");}
                }
                if(total!=DownloadBytes)throw new IOException("Unduhan codec belum lengkap.");
            }
            using(var fs=File.OpenRead(temp)){
                if(!Convert.ToHexString(await SHA256.HashDataAsync(fs,ct)).Equals(DownloadSha,StringComparison.OrdinalIgnoreCase))
                    throw new IOException("SHA-256 paket codec tidak cocok. Tidak dijalankan.");
            }
            progress("Memasang codec terverifikasi…");
            using(var zip=ZipFile.OpenRead(temp)){
                foreach(var exe in new[]{"ffmpeg.exe","ffprobe.exe"}){
                    var entry=zip.Entries.Single(e=>e.FullName.EndsWith("/bin/"+exe,StringComparison.Ordinal));
                    if(entry.Length<=0||entry.Length>250L*1024*1024)throw new IOException("Isi paket codec tidak valid.");
                    entry.ExtractToFile(Path.Combine(staging,exe));
                }
                foreach(var entry in zip.Entries.Where(e=>e.Name.Equals("LICENSE",StringComparison.OrdinalIgnoreCase)||e.Name.Equals("LICENSE.txt",StringComparison.OrdinalIgnoreCase))){
                    if(entry.Length>0&&entry.Length<1024*1024)entry.ExtractToFile(Path.Combine(staging,"LICENSE.txt"),true);
                }
            }
            ct.ThrowIfCancellationRequested();
            foreach(var name in new[]{"ffmpeg.exe","ffprobe.exe","LICENSE.txt"}){
                var p=Path.Combine(staging,name);if(File.Exists(p))File.Move(p,Path.Combine(Tools,name),true);
            }
        }finally{TryDelete(temp);try{Directory.Delete(staging,true);}catch{}}
    }
    internal static async Task<MediaInfo> Probe(string probe,string source,CancellationToken ct)
    {
        var args=new List<string>{"-v","error","-of","json","-show_streams","-show_format"};
        args.AddRange(Input(source));
        var (code,output,_)=await Run(probe,args,null,ct);
        if(code!=0)throw new IOException("Format tidak dapat diperiksa oleh FFprobe.");
        using var doc=JsonDocument.Parse(output);
        var root=doc.RootElement;string video="",audio="",pixel="";
        foreach(var stream in root.GetProperty("streams").EnumerateArray()){
            string type=Get(stream,"codec_type");
            if(type=="video"&&video==""&&(!stream.TryGetProperty("disposition",out var disp)||!disp.TryGetProperty("attached_pic",out var pic)||pic.GetInt32()==0)){
                video=Get(stream,"codec_name");pixel=Get(stream,"pix_fmt");
            }
            if(type=="audio"&&audio=="")audio=Get(stream,"codec_name");
        }
        if(video==""&&audio=="")throw new IOException("Tidak ada trek audio/video yang dapat digunakan.");
        double duration=0;
        if(root.TryGetProperty("format",out var format))double.TryParse(Get(format,"duration"),NumberStyles.Float,CultureInfo.InvariantCulture,out duration);
        return new(video!=""?"video":"audio",video,audio,pixel,double.IsFinite(duration)?Math.Max(0,duration):0);
    }
    static string Get(JsonElement root,string key)=>root.TryGetProperty(key,out var el)&&el.ValueKind==JsonValueKind.String?(el.GetString()??""):"";
    // For fallback we preserve standard H.264 video; WebView2 already plays other supported codecs directly.
    // Unsupported codecs: AMF conversion first, then two-thread CPU encoding. AAC/MP3 can be copied.
    internal static List<string> BuildArgs(string source,string output,MediaInfo info,string mode,long limit)
    {
        var args=new List<string>{"-hide_banner","-loglevel","error","-nostdin","-y","-progress","pipe:1","-nostats","-threads","2","-filter_threads","2"};
        if(mode=="GPU"){
            args.AddRange(new[]{"-hwaccel","d3d11va"});
        }
        args.AddRange(Input(source));
        if(info.Kind=="video"){
            args.AddRange(new[]{"-map","0:V:0","-map","0:a:0?"});
            // Copy is only selected for standard 8-bit H.264; other codecs are converted for compatibility.
            if(mode=="Remux"||mode=="Audio AAC")args.AddRange(new[]{"-c:v","copy"});
            else if(mode=="GPU")args.AddRange(new[]{"-vf","scale=trunc(iw/2)*2:trunc(ih/2)*2,format=nv12","-c:v","h264_amf","-quality","speed","-rc","cqp","-qp_i","22","-qp_p","24"});
            else args.AddRange(new[]{"-vf","scale=trunc(iw/2)*2:trunc(ih/2)*2","-pix_fmt","yuv420p","-c:v","libx264","-preset","veryfast","-crf","22","-threads","2"});
        }else args.AddRange(new[]{"-map","0:a:0","-vn"});
        if(info.Audio!=""){
            if(mode=="Remux"&&info.Audio is "aac" or "mp3")args.AddRange(new[]{"-c:a","copy"});
            else args.AddRange(new[]{"-c:a","aac","-b:a","192k","-ac","2"});
        }
        args.AddRange(new[]{"-sn","-dn","-map_metadata","-1","-map_chapters","-1","-movflags","+faststart","-fs",limit.ToString(CultureInfo.InvariantCulture),"-f","mp4",output});
        return args;
    }
    internal static async Task<Result> Prepare(string source,Guid id,Action<string> progress,CancellationToken ct,string? ffmpeg=null,string? ffprobe=null,string? cache=null,bool tryGpu=true)
    {
        ffmpeg??=FFmpeg;ffprobe??=FFprobe;cache??=Cache;
        Directory.CreateDirectory(cache);
        var input=new FileInfo(source);
        if(!input.Exists||input.Length==0)throw new IOException("Berkas media lokal tidak ditemukan.");
        if(input.Length>8L*1024*1024*1024)throw new IOException("Batas media masuk codec adalah 8 GiB.");
        progress("Memeriksa codec audio/video…");
        MediaInfo info=await Probe(ffprobe,source,ct);
        string ext=info.Kind=="video"?".mp4":".m4a", name=id.ToString("N")+ext;
        var final=Path.Combine(cache,name);
        if(File.Exists(final))throw new IOException("ID cache sudah terpakai.");
        var temp=Path.Combine(cache,id.ToString("N")+".partial");
        long used=Directory.EnumerateFiles(cache).Where(f=>IsCacheFile(f)||Path.GetExtension(f)==".partial").Sum(f=>new FileInfo(f).Length);
        long limit=Math.Min(MaxCache-used,new DriveInfo(Path.GetPathRoot(cache)!).AvailableFreeSpace-Reserve);
        if(limit<128L*1024*1024)throw new IOException("Ruang codec hampir penuh. Hapus media playlist yang tidak diperlukan; file asli tetap aman.");
        bool compatibleVideo=info.Kind=="audio"||(info.Video=="h264"&&info.PixelFormat is "yuv420p" or "yuvj420p");
        var modes=new List<string>();
        if(compatibleVideo)modes.Add(info.Audio is "" or "aac" or "mp3"?"Remux":"Audio AAC");
        if(info.Kind=="video"&&tryGpu)modes.Add("GPU");
        modes.Add("CPU");
        try{
            foreach(var mode in modes.Distinct()){
                ct.ThrowIfCancellationRequested();TryDelete(temp);
                progress(mode switch{"Remux"=>"Codec: remux tanpa ubah kualitas…","Audio AAC"=>"Codec: video asli, konversi audio AAC…","GPU"=>"Codec: mencoba akselerasi GPU AMD…",_=>"Codec: konversi CPU hemat (2 thread)…"});
                int last=-1;
                var (code,_,_)=await Run(ffmpeg,BuildArgs(source,temp,info,mode,limit),line=>{
                    if(info.Duration>0&&line.StartsWith("out_time_us=",StringComparison.Ordinal)&&long.TryParse(line.AsSpan(12),out long us)){
                        int p=(int)Math.Clamp(us/(info.Duration*10000),0,99);if(p!=last){last=p;progress("Codec "+mode+": "+p+"%");}
                    }
                },ct);
                if(code!=0||!File.Exists(temp)||new FileInfo(temp).Length==0)continue;
                if(new FileInfo(temp).Length>=limit-1024*1024)throw new IOException("Batas cache tercapai; keluaran tidak lengkap.");
                MediaInfo result;
                try{result=await Probe(ffprobe,temp,ct);}catch(IOException){continue;}
                if(result.Kind!=info.Kind||result.Kind=="video"&&result.Video!="h264"||result.Audio!=""&&result.Audio is not ("aac" or "mp3"))continue;
                // Never publish silently truncated media, e.g. from FFmpeg -fs.
                if(info.Duration>3&&result.Duration<info.Duration-Math.Max(2,info.Duration*.01))continue;
                File.Move(temp,final);
                return new(name,result.Kind,mode,result.Duration);
            }
            throw new IOException("Codec belum dapat menghasilkan media kompatibel. Format rusak, terenkripsi, atau tidak didukung.");
        }finally{TryDelete(temp);}
    }
    internal static bool IsCacheFile(string path){
        string ext=Path.GetExtension(path);
        return (ext==".mp4"||ext==".m4a")&&Guid.TryParseExact(Path.GetFileNameWithoutExtension(path),"N",out _);
    }
    internal static void Delete(string name){
        if(name==Path.GetFileName(name)&&IsCacheFile(name))TryDelete(Path.Combine(Cache,name));
    }
    internal static void Clear(){
        if(Directory.Exists(Cache))foreach(var f in Directory.EnumerateFiles(Cache).Where(f=>IsCacheFile(f)||Path.GetExtension(f)==".partial"&&Guid.TryParseExact(Path.GetFileNameWithoutExtension(f),"N",out _)))TryDelete(f);
    }
    static void TryDelete(string path){try{File.Delete(path);}catch{}}
    internal static async Task<(int Code,string Output,string Error)> Run(string exe,IEnumerable<string> args,Action<string>? onLine,CancellationToken ct)
    {
        ct.ThrowIfCancellationRequested();
        var psi=new ProcessStartInfo(exe){UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true};
        foreach(var arg in args)psi.ArgumentList.Add(arg);
        using var process=Process.Start(psi)??throw new IOException("Codec gagal dimulai.");
        using var cancel=ct.Register(()=>{try{if(!process.HasExited)process.Kill(true);}catch{}});
        var errors=process.StandardError.ReadToEndAsync(ct);
        var output=Task.Run(async ()=>{
            var buffer=new System.Text.StringBuilder();
            while(await process.StandardOutput.ReadLineAsync(ct) is { } line){
                onLine?.Invoke(line);if(onLine==null&&buffer.Length<2*1024*1024)buffer.AppendLine(line);
            }
            return buffer.ToString();
        },ct);
        await process.WaitForExitAsync(ct);
        return(process.ExitCode,await output,await errors);
    }
}
