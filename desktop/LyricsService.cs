using System.Diagnostics;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace TronPlayer;
internal static class LyricsService
{
    static string Pick(Form parent,string title,string filter){
        using var dlg=new OpenFileDialog{Title=title,Filter=filter,CheckFileExists=true,Multiselect=false,RestoreDirectory=true};
        if(dlg.ShowDialog(parent)!=DialogResult.OK)throw new OperationCanceledException();
        return dlg.FileName;
    }
    static string Validate(string raw){
        var lines=raw.Replace("\r","").Split('\n').Select(x=>x.Trim()).Where(x=>Regex.IsMatch(x,@"^\[\d{1,3}:\d{2}(?:[.,]\d{1,3})?\]\s*\S")).Take(3000).ToArray();
        if(lines.Length==0)throw new InvalidOperationException("Tidak ada segmen vokal dengan timestamp. Coba file lain atau impor/tulis lirik.");
        return string.Join("\n",lines);
    }
    internal static async Task<string> Offline(Form parent,CancellationToken lifetime){
        var engine=Path.Combine(AppContext.BaseDirectory,"Whisper");
        var exe=Path.Combine(engine,"whisper-cli.exe");
        var model=Path.Combine(engine,"ggml-base-q5_1.bin");
        // Shift+click in the native prompt is optional; bundled CPU engine keeps first use simple.
        if(!File.Exists(exe)||!File.Exists(model)||(Control.ModifierKeys&Keys.Shift)!=0){
            MessageBox.Show(parent,"Pilih whisper-cli.exe resmi dan model GGML multilingual. Tidak ada pengiriman ke internet. Build Vulkan dapat memakai Radeon jika kompatibel.","Mesin Whisper",MessageBoxButtons.OK,MessageBoxIcon.Information);
            exe=Pick(parent,"Pilih whisper-cli.exe resmi","Whisper CLI|whisper-cli.exe");
            if(!Path.GetFileName(exe).Equals("whisper-cli.exe",StringComparison.OrdinalIgnoreCase))throw new InvalidOperationException("Pilih whisper-cli.exe resmi.");
            model=Pick(parent,"Pilih model Whisper (ggml-base / ggml-small)","Model Whisper|*.bin");
        }
        var input=Pick(parent,"Pilih audio yang sesuai dengan lagu aktif","Audio|*.wav;*.mp3;*.flac;*.ogg");
        if(new FileInfo(input).Length>128*1024*1024)throw new InvalidOperationException("Batas offline 128 MB per file.");
        if(MessageBox.Show(parent,"Transkripsikan "+Path.GetFileName(input)+"? Hasil berupa draf, mungkin kurang akurat pada vokal dengan instrumen. Proses lokal menggunakan mesin Whisper; tidak ada upload.","Konfirmasi offline",MessageBoxButtons.OKCancel)!=DialogResult.OK)throw new OperationCanceledException();
        var dir=Directory.CreateTempSubdirectory("tron-lyrics-").FullName;
        using var timeout=CancellationTokenSource.CreateLinkedTokenSource(lifetime);timeout.CancelAfter(TimeSpan.FromMinutes(18));
        try{
            var output=Path.Combine(dir,"lyrics");
            var psi=new ProcessStartInfo(exe){WorkingDirectory=Path.GetDirectoryName(exe)!,UseShellExecute=false,CreateNoWindow=true,RedirectStandardError=true,RedirectStandardOutput=true};
            foreach(var arg in new[]{"-m",model,"-f",input,"-l","auto","-t","2","-olrc","-of",output})psi.ArgumentList.Add(arg);
            using var process=Process.Start(psi)??throw new InvalidOperationException("Whisper tidak dapat dibuka.");
            var stdout=process.StandardOutput.ReadToEndAsync();var stderr=process.StandardError.ReadToEndAsync();
            try{await process.WaitForExitAsync(timeout.Token);}
            catch(OperationCanceledException){if(!process.HasExited)process.Kill(true);await process.WaitForExitAsync();throw;}
            await Task.WhenAll(stdout,stderr);
            if(process.ExitCode!=0||!File.Exists(output+".lrc"))throw new InvalidOperationException("Whisper gagal mengenali audio. Coba WAV PCM 16-bit mono 16 kHz dan model yang kompatibel.");
            return Validate(await File.ReadAllTextAsync(output+".lrc",lifetime));
        }finally{try{Directory.Delete(dir,true);}catch{}}
    }
    static string Secret(Form parent){
        using var dialog=new Form{Text="Gemini API key (hanya sesi ini)",Width=460,Height=158,StartPosition=FormStartPosition.CenterParent,FormBorderStyle=FormBorderStyle.FixedDialog,MaximizeBox=false,MinimizeBox=false};
        var label=new Label{Text="API key Gemini (tidak disimpan):",AutoSize=true,Left=12,Top=12};
        var input=new TextBox{Left=12,Top=38,Width=420,UseSystemPasswordChar=true,MaxLength=300};
        var ok=new Button{Text="Lanjut",Left=260,Top=70,DialogResult=DialogResult.OK};var cancel=new Button{Text="Batal",Left=348,Top=70,DialogResult=DialogResult.Cancel};
        dialog.Controls.AddRange(new Control[]{label,input,ok,cancel});dialog.AcceptButton=ok;dialog.CancelButton=cancel;
        if(dialog.ShowDialog(parent)!=DialogResult.OK||string.IsNullOrWhiteSpace(input.Text))throw new OperationCanceledException();
        return input.Text.Trim();
    }
    internal static async Task<string> Online(Form parent,CancellationToken lifetime){
        var file=Pick(parent,"Pilih audio milik Anda untuk transkripsi online","Audio|*.mp3;*.wav;*.flac;*.ogg;*.m4a;*.aac");
        if(new FileInfo(file).Length>12*1024*1024)throw new InvalidOperationException("Batas online 12 MB per file. Gunakan versi audio lebih kecil.");
        string mime=Path.GetExtension(file).ToLowerInvariant() switch{".mp3"=>"audio/mp3",".wav"=>"audio/wav",".flac"=>"audio/flac",".ogg"=>"audio/ogg",".m4a"=>"audio/mp4",".aac"=>"audio/aac",_=>throw new InvalidOperationException("Format tidak didukung.")};
        if(MessageBox.Show(parent,"File "+Path.GetFileName(file)+" akan dikirim ke Google Gemini untuk transkripsi, dapat menggunakan kuota API berbayar. Pastikan Anda berhak memproses audio ini. Lanjutkan?","Izin pengiriman audio",MessageBoxButtons.OKCancel,MessageBoxIcon.Warning)!=DialogResult.OK)throw new OperationCanceledException();
        var key=Secret(parent);
        using var client=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false}){Timeout=TimeSpan.FromMinutes(5)};
        using var req=new HttpRequestMessage(HttpMethod.Post,"https://generativelanguage.googleapis.com/v1beta/interactions");
        req.Headers.Add("x-goog-api-key",key);req.Headers.Add("Api-Revision","2026-05-20");
        var bytes=await File.ReadAllBytesAsync(file,lifetime);
        req.Content=JsonContent.Create(new{model="gemini-helium",input=new object[]{
            new{type="text",text="Transcribe only intelligible sung or spoken words in the supplied audio. Do not infer missing words from song title, memory or external references. If uncertain omit the line. Output only plain LRC [mm:ss.xx] text, timestamp corresponds to start of each line in the audio. Do not translate or compose new lyrics."},
            new{type="audio",data=Convert.ToBase64String(bytes),mime_type=mime}},store=false});
        using var res=await client.SendAsync(req,lifetime);
        if(!res.IsSuccessStatusCode)throw new InvalidOperationException("Gemini gagal (HTTP "+(int)res.StatusCode+"). Periksa API key, kuota, model dan jaringan.");
        using var json=JsonDocument.Parse(await res.Content.ReadAsStringAsync(lifetime));
        if(json.RootElement.TryGetProperty("output_text",out var direct)&&direct.ValueKind==JsonValueKind.String)return Validate(direct.GetString()!);
        var texts=new List<string>();
        // Interactions API returns output blocks; ignore thought, function and input blocks.
        void Collect(JsonElement node){
            if(node.ValueKind==JsonValueKind.Array){foreach(var item in node.EnumerateArray())Collect(item);return;}
            if(node.ValueKind!=JsonValueKind.Object)return;
            if(node.TryGetProperty("type",out var t)&&t.ValueKind==JsonValueKind.String&&t.GetString()=="text"&&node.TryGetProperty("text",out var value)&&value.ValueKind==JsonValueKind.String){texts.Add(value.GetString()!);return;}
            foreach(var n in new[]{"outputs","output","content","steps","parts"})if(node.TryGetProperty(n,out var child))Collect(child);
        }
        if(json.RootElement.TryGetProperty("steps",out var steps)&&steps.ValueKind==JsonValueKind.Array){
            foreach(var step in steps.EnumerateArray())if(step.TryGetProperty("type",out var kind)&&kind.GetString()=="model_output"&&step.TryGetProperty("content",out var content))Collect(content);
        }else if(json.RootElement.TryGetProperty("outputs",out var outputs))Collect(outputs);
        return Validate(string.Join("\n",texts));
    }
}
