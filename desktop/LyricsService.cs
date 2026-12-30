using System.Diagnostics;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Globalization;
using System.Text.RegularExpressions;

namespace TronPlayer;
internal static class LyricsService
{
    const string MediaFilter="Media audio/video|*.wav;*.mp3;*.flac;*.ogg;*.m4a;*.aac;*.wma;*.mp4;*.mkv;*.mov;*.webm;*.avi;*.m4v";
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
    internal static async Task<string> Offline(Form parent,string title,Action<string> progress,CancellationToken ct){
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
        if(MessageBox.Show(parent,"Buat caption dari "+Path.GetFileName(file)+"? Analisis lokal hanya dari file ini; untuk video/audio panjang, proses dapat berlangsung lama. Pemrosesan memakai 2 thread CPU pada mesin bawaan.","Konfirmasi karaoke offline",MessageBoxButtons.OKCancel)!=DialogResult.OK)throw new OperationCanceledException();
        var dir=Directory.CreateTempSubdirectory("tron-karaoke-").FullName;
        try{
            var input=AudioPreparation.DirectWhisper(file)?file:await AudioPreparation.ToWave(file,dir,progress,ct);
            progress("Whisper lokal · mencari vokal dan timestamp…");
            var output=Path.Combine(dir,"lyrics");
            var psi=new ProcessStartInfo(exe){WorkingDirectory=Path.GetDirectoryName(exe)!,UseShellExecute=false,CreateNoWindow=true,RedirectStandardError=true,RedirectStandardOutput=true};
            foreach(var arg in new[]{"-m",model,"-f",input,"-l","auto","-t","2","-olrc","-of",output,"-pp"})psi.ArgumentList.Add(arg);
            using var process=Process.Start(psi)??throw new InvalidOperationException("Whisper tidak dapat dibuka.");
            var stdout=process.StandardOutput.ReadToEndAsync();
            async Task ReadProgress(){
                while(await process.StandardError.ReadLineAsync() is { } line){
                    var m=Regex.Match(line,@"progress\s*=\s*(\d{1,3})%",RegexOptions.IgnoreCase);
                    if(m.Success)progress("Whisper lokal · "+m.Groups[1].Value+"%");
                }
            }
            var stderr=ReadProgress();
            try{await process.WaitForExitAsync(ct);}
            catch(OperationCanceledException){try{if(!process.HasExited)process.Kill(true);}catch{}await process.WaitForExitAsync();throw;}
            await Task.WhenAll(stdout,stderr);
            if(process.ExitCode!=0||!File.Exists(output+".lrc"))throw new InvalidOperationException("Whisper gagal mengenali audio. Pastikan Visual C++ Runtime x64 terpasang dan gunakan WAV PCM jika format lain gagal.");
            return Validate(await File.ReadAllTextAsync(output+".lrc",ct));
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
    static string? Mime(string file)=>Path.GetExtension(file).ToLowerInvariant() switch{".mp3"=>"audio/mp3",".wav"=>"audio/wav",".flac"=>"audio/flac",".ogg"=>"audio/ogg",".m4a"=>"audio/mp4",".aac"=>"audio/aac",_=>null};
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
    internal static async Task<string> Online(Form parent,string title,Action<string> progress,CancellationToken ct){
        var file=Pick(parent,"Pilih file yang sama dengan track aktif: "+title,MediaFilter);
        if(new FileInfo(file).Length>8L*1024*1024*1024)throw new InvalidOperationException("Batas berkas lokal 8 GB.");
        var mime=Mime(file);bool direct=mime!=null&&new FileInfo(file).Length<=12*1024*1024;
        var dir=Directory.CreateTempSubdirectory("tron-karaoke-").FullName;
        try{
            using var wave=direct?null:new AudioPreparation.WaveData(await AudioPreparation.ToWave(file,dir,progress,ct));
            int count=wave?.Count??1;
            if(count>90)throw new InvalidOperationException("Audio terlalu panjang untuk satu sesi online. Gunakan potongan yang lebih pendek.");
            if(MessageBox.Show(parent,"Kirim audio dari "+Path.GetFileName(file)+" ke Google Gemini? "+count+" permintaan API. Video tidak diunggah; hanya audio terpilih. Kuota/tarif dapat berlaku. Pastikan Anda berhak memproses media ini.","Izin pengiriman audio",MessageBoxButtons.OKCancel,MessageBoxIcon.Warning)!=DialogResult.OK)throw new OperationCanceledException();
            var key=Secret(parent);
            using var client=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false}){Timeout=TimeSpan.FromMinutes(5)};
            var result=new List<string>();
            if(direct){
                progress("Gemini online · 1/1");
                result.Add(await Request(client,key,await File.ReadAllBytesAsync(file,ct),mime!,0,double.MaxValue,ct));
            }else{
                for(int i=0;i<count;i++){ct.ThrowIfCancellationRequested();progress("Gemini online · bagian "+(i+1)+"/"+count);
                    var part=await wave!.ReadChunk(i,ct);
                    result.Add(await Request(client,key,part.bytes,"audio/wav",part.offset,part.duration,ct));
                }
            }
            var output=string.Join("\n",result.Where(s=>!string.IsNullOrWhiteSpace(s)));
            if(string.IsNullOrWhiteSpace(output))throw new InvalidOperationException("Tidak ada vokal bertimestamp yang terdeteksi.");
            return output;
        }finally{try{Directory.Delete(dir,true);}catch{}}
    }
}
