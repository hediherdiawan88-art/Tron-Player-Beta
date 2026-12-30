using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Globalization;
using System.Text.RegularExpressions;

namespace TronPlayer;
internal static class LyricsService
{
    const string MediaFilter="Media audio/video|*.wav;*.mp3;*.flac;*.ogg;*.m4a;*.aac;*.wma;*.mp4;*.mkv;*.mov;*.webm;*.avi;*.m4v;*.ts;*.mts;*.m2ts;*.wmv;*.flv;*.mpg;*.mpeg;*.vob;*.asf;*.ape;*.wv;*.ac3";
    static string Pick(Form parent,string title,string filter){
        using var dlg=new OpenFileDialog{Title=title,Filter=filter,CheckFileExists=true,Multiselect=false,RestoreDirectory=true};
        if(dlg.ShowDialog(parent)!=DialogResult.OK)throw new OperationCanceledException();
        return dlg.FileName;
    }
    static readonly Regex Timed=new(@"^\[(\d{1,3}):(\d{2})(?:[.,](\d{1,3}))?\]\s*(\S.*)$",RegexOptions.Compiled);
    static string Stamp(double seconds){
        long hundredths=(long)Math.Round(Math.Max(0,seconds)*100);
        return $"[{hundredths/6000:00}:{(hundredths/100)%60:00}.{hundredths%100:00}]";
    }
    static string Validate(string raw,double offset=0,double duration=double.MaxValue,bool required=true){
        var lines=new List<(double time,string text)>();
        foreach(var row in raw.Replace("\r","").Split('\n')){
            var m=Timed.Match(row.Trim());if(!m.Success)continue;
            double t=double.Parse(m.Groups[1].Value,CultureInfo.InvariantCulture)*60+double.Parse(m.Groups[2].Value,CultureInfo.InvariantCulture);
            if(m.Groups[3].Success)t+=double.Parse("0."+m.Groups[3].Value,CultureInfo.InvariantCulture);
            if(t<0||t>duration+0.5||t>3*3600)continue;
            var content=m.Groups[4].Value.Trim();
            // Models must transcribe the supplied signal only. Ignore empty/non-vocal cues.
            if(content is "[Music]" or "[MUSIC]" or "[Instrumental]" or "[Silence]")continue;
            lines.Add((t+offset,content));if(lines.Count>=15000)break;
        }
        if(required&&lines.Count==0)throw new InvalidOperationException("Tidak ditemukan segmen vokal bertimestamp. Gunakan audio vokal yang jelas atau impor LRC.");
        return string.Join("\n",lines.OrderBy(x=>x.time).Select(x=>Stamp(x.time)+" "+x.text));
    }
    internal record Result(string Lrc,int Removed);
    static async Task<double> PrepareCodec(Form parent,string file,Action<string> progress,CancellationToken ct){
        if(!CodecService.Installed){
            if(MessageBox.Show(parent,"Karaoke tahan pengulangan memerlukan FFmpeg resmi (120 MB, satu kali). File media tetap lokal. Install sekarang?","Persiapan karaoke",MessageBoxButtons.OKCancel)!=DialogResult.OK)throw new OperationCanceledException();
            await CodecService.Install(progress,ct);
        }
        var info=await CodecService.Probe(CodecService.FFprobe,file,ct);
        if(string.IsNullOrEmpty(info.Audio)||info.Duration<=0||info.Duration>10800)throw new IOException("Trek audio tidak tersedia atau durasi melebihi 3 jam.");
        return info.Duration;
    }
    static string N(double value)=>value.ToString("0.000",CultureInfo.InvariantCulture);
    static async Task<bool> Extract(string source,string wav,KaraokeTiming.Window w,CancellationToken ct){
        var args=new[]{"-hide_banner","-loglevel","error","-nostdin","-y","-threads","2","-ss",N(w.Offset),"-protocol_whitelist","file,pipe","-format_whitelist",CodecService.Formats,"-i",source,"-t",N(w.Length),"-map","0:a:0","-vn","-sn","-dn","-ac","1","-ar","16000","-c:a","pcm_s16le",wav};
        var (code,_,_)=await CodecService.Run(CodecService.FFmpeg,args,null,ct);
        if(code!=0||!File.Exists(wav))throw new IOException("Gagal membaca audio pada "+N(w.Start)+" detik.");
        return new FileInfo(wav).Length>=1024&&!SubtitleTiming.IsDigitalSilence(wav);
    }
    internal static async Task<Result> Offline(Form parent,string title,double start,Action<string> progress,CancellationToken ct){
        var engine=Path.Combine(AppContext.BaseDirectory,"Whisper");
        var exe=Path.Combine(engine,"whisper-cli.exe");var model=Path.Combine(engine,"ggml-base-q5_1.bin");
        if(!File.Exists(exe)||!File.Exists(model)||(Control.ModifierKeys&Keys.Shift)!=0){
            MessageBox.Show(parent,"Pilih whisper-cli.exe resmi dan model GGML multilingual. Tidak ada upload.","Mesin Whisper",MessageBoxButtons.OK,MessageBoxIcon.Information);
            exe=Pick(parent,"Pilih whisper-cli.exe resmi","Whisper CLI|whisper-cli.exe");
            if(!Path.GetFileName(exe).Equals("whisper-cli.exe",StringComparison.OrdinalIgnoreCase))throw new InvalidOperationException("Pilih whisper-cli.exe resmi.");
            model=Pick(parent,"Pilih model Whisper","Model Whisper|*.bin");
        }
        var file=Pick(parent,"Pilih file yang sama dengan track aktif: "+title,MediaFilter);
        if(new FileInfo(file).Length>8L*1024*1024*1024)throw new InvalidOperationException("Batas berkas lokal 8 GB.");
        if(MessageBox.Show(parent,"Analisis "+Path.GetFileName(file)+" dari "+TimeSpan.FromSeconds(start).ToString(@"hh\:mm\:ss")+"? Mesin lokal, potongan 60 detik, tanpa membawa konteks lirik sebelumnya. 2 thread CPU.","Konfirmasi karaoke offline",MessageBoxButtons.OKCancel)!=DialogResult.OK)throw new OperationCanceledException();
        double duration=await PrepareCodec(parent,file,progress,ct);
        var windows=KaraokeTiming.Windows(start,duration);
        var dir=Directory.CreateTempSubdirectory("tron-karaoke-").FullName;
        try{
            var output=Path.Combine(dir,"lyrics");var wav=Path.Combine(dir,"audio.wav");
            async Task<List<SubtitleCue>> Read(KaraokeTiming.Window w){
                ct.ThrowIfCancellationRequested();
                if(!await Extract(file,wav,w,ct))return new();
                File.Delete(output+".srt");
                var args=new[]{"-m",model,"-f",wav,"-l","auto","-t","2","-osrt","-of",output,"-mc","0","--no-speech-thold","0.6","-ng"};
                var (ret,_,err)=await CodecService.Run(exe,args,null,ct);
                if(ret!=0)throw new IOException("Whisper gagal. Periksa Visual C++ Runtime x64 dan model.");
                if(!File.Exists(output+".srt"))return new();
                return KaraokeTiming.ParseSrt(await File.ReadAllTextAsync(output+".srt",ct),w);
            }
            var cues=new List<SubtitleCue>();
            for(int i=0;i<windows.Count;i++){
                var w=windows[i];
                progress($"Karaoke lokal · bagian {i+1}/{windows.Count} · {TimeSpan.FromSeconds(w.Start).ToString(@"hh\:mm\:ss")}");
                var part=await Read(w);
                if(KaraokeTiming.SuspiciousRuns(part).Count>0){
                    progress($"Menguji ulang bagian {i+1} · potongan 20 detik");
                    part=new();
                    foreach(var smaller in KaraokeTiming.Windows(w.Start,w.End,KaraokeTiming.RetrySeconds))part.AddRange(await Read(smaller));
                }
                cues.AddRange(part);
            }
            var guarded=KaraokeTiming.Guard(cues);
            if(guarded.Cues.Count==0)throw new InvalidOperationException("Tidak ada vokal bertimestamp yang terdeteksi.");
            return new(KaraokeTiming.Lrc(guarded.Cues),guarded.Removed);
        }finally{try{Directory.Delete(dir,true);}catch{}}
    }
    internal static string Secret(Form parent){
        using var dialog=new Form{Text="Gemini API key (hanya sesi ini)",Width=460,Height=158,StartPosition=FormStartPosition.CenterParent,FormBorderStyle=FormBorderStyle.FixedDialog,MaximizeBox=false,MinimizeBox=false};
        var label=new Label{Text="API key Gemini (tidak disimpan):",AutoSize=true,Left=12,Top=12};
        var input=new TextBox{Left=12,Top=38,Width=420,UseSystemPasswordChar=true,MaxLength=300};
        var ok=new Button{Text="Lanjut",Left=260,Top=70,DialogResult=DialogResult.OK};var cancel=new Button{Text="Batal",Left=348,Top=70,DialogResult=DialogResult.Cancel};
        dialog.Controls.AddRange(new Control[]{label,input,ok,cancel});dialog.AcceptButton=ok;dialog.CancelButton=cancel;
        if(dialog.ShowDialog(parent)!=DialogResult.OK||string.IsNullOrWhiteSpace(input.Text))throw new OperationCanceledException();
        return input.Text.Trim();
    }
    static async Task<string> Request(HttpClient client,string key,byte[] bytes,string mime,double offset,double duration,CancellationToken ct){
        if(bytes.Length>12*1024*1024)throw new InvalidOperationException("Potongan audio terlalu besar.");
        using var req=new HttpRequestMessage(HttpMethod.Post,"https://generativelanguage.googleapis.com/v1beta/interactions");
        req.Headers.Add("x-goog-api-key",key);req.Headers.Add("Api-Revision","2026-05-20");
        req.Content=JsonContent.Create(new{model="gemini-helium",input=new object[]{
            new{type="text",text="Transcribe intelligible sung or spoken words only from the supplied audio. Omit missing, uncertain or instrumental segments. Do not use song titles, memory or external sources; do not translate or compose. Output plain LRC [mm:ss.xx] text relative to the start of this audio clip, one line per vocal phrase. If no vocals, output nothing."},
            new{type="audio",data=Convert.ToBase64String(bytes),mime_type=mime}},store=false});
        using var res=await client.SendAsync(req,ct);
        if(!res.IsSuccessStatusCode)throw new InvalidOperationException("Gemini gagal (HTTP "+(int)res.StatusCode+"). Periksa API key, kuota, model dan jaringan.");
        using var json=JsonDocument.Parse(await res.Content.ReadAsStringAsync(ct));
        if(json.RootElement.TryGetProperty("output_text",out var direct)&&direct.ValueKind==JsonValueKind.String)return Validate(direct.GetString()!,offset,duration,false);
        var texts=new List<string>();
        void Collect(JsonElement node){
            if(node.ValueKind==JsonValueKind.Array){foreach(var item in node.EnumerateArray())Collect(item);return;}
            if(node.ValueKind!=JsonValueKind.Object)return;
            if(node.TryGetProperty("type",out var t)&&t.ValueKind==JsonValueKind.String&&t.GetString()=="text"&&node.TryGetProperty("text",out var value)&&value.ValueKind==JsonValueKind.String){texts.Add(value.GetString()!);return;}
            foreach(var n in new[]{"outputs","output","content","parts"})if(node.TryGetProperty(n,out var child))Collect(child);
        }
        if(json.RootElement.TryGetProperty("steps",out var steps)&&steps.ValueKind==JsonValueKind.Array){
            foreach(var step in steps.EnumerateArray())if(step.TryGetProperty("type",out var kind)&&kind.GetString()=="model_output"&&step.TryGetProperty("content",out var content))Collect(content);
        }else if(json.RootElement.TryGetProperty("outputs",out var outputs))Collect(outputs);
        return Validate(string.Join("\n",texts),offset,duration,false);
    }
    internal static async Task<Result> Online(Form parent,string title,double start,Action<string> progress,CancellationToken ct){
        var file=Pick(parent,"Pilih file yang sama dengan track aktif: "+title,MediaFilter);
        if(new FileInfo(file).Length>8L*1024*1024*1024)throw new InvalidOperationException("Batas berkas lokal 8 GB.");
        double duration=await PrepareCodec(parent,file,progress,ct);
        var windows=KaraokeTiming.Windows(start,duration,120);
        if(MessageBox.Show(parent,"Kirim potongan audio dari "+Path.GetFileName(file)+" ke Google Gemini? Maksimal "+windows.Count+" permintaan API, hanya audio, bukan video. Kuota/tarif dapat berlaku. Pastikan Anda berhak memproses media ini.","Izin pengiriman audio",MessageBoxButtons.OKCancel,MessageBoxIcon.Warning)!=DialogResult.OK)throw new OperationCanceledException();
        var key=Secret(parent);
        using var client=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false}){Timeout=TimeSpan.FromMinutes(5)};
        var dir=Directory.CreateTempSubdirectory("tron-karaoke-").FullName;
        try{
            var cues=new List<SubtitleCue>();var wav=Path.Combine(dir,"audio.wav");
            for(int i=0;i<windows.Count;i++){
                var w=windows[i];ct.ThrowIfCancellationRequested();
                progress($"Gemini online · bagian {i+1}/{windows.Count}");
                if(!await Extract(file,wav,w,ct))continue;
                var raw=await Request(client,key,await File.ReadAllBytesAsync(wav,ct),"audio/wav",w.Offset,w.Length,ct);
                foreach(var row in raw.Split('\n')){
                   var m=Timed.Match(row.Trim());if(!m.Success)continue;
                   double time=double.Parse(m.Groups[1].Value,CultureInfo.InvariantCulture)*60+double.Parse(m.Groups[2].Value,CultureInfo.InvariantCulture);
                   if(m.Groups[3].Success)time+=double.Parse("0."+m.Groups[3].Value,CultureInfo.InvariantCulture);
                   if(time>=w.Start&&time<w.End&&KaraokeTiming.ValidText(m.Groups[4].Value))
                       cues.Add(new("k"+cues.Count,time,time+1,m.Groups[4].Value));
                }
            }
            var guarded=KaraokeTiming.Guard(cues);
            if(guarded.Cues.Count==0)throw new InvalidOperationException("Tidak ada vokal bertimestamp yang terdeteksi.");
            return new(KaraokeTiming.Lrc(guarded.Cues),guarded.Removed);
        }finally{try{Directory.Delete(dir,true);}catch{}}
    }
}
