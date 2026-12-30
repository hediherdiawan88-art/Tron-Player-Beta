using Microsoft.Web.WebView2.Core;
using System.Text.Json;
using Microsoft.Web.WebView2.WinForms;
namespace TronPlayer;
internal static class Program
{
    [STAThread] static void Main(){
        ApplicationConfiguration.Initialize();
        Application.Run(new PlayerWindow());
    }
}
internal sealed class PlayerWindow:Form
{
    const string Origin="https://tronplayer.example";
    const string CodecOrigin="https://troncodec.example";
    readonly WebView2 web=new(){Dock=DockStyle.Fill,DefaultBackgroundColor=Color.FromArgb(230,233,238)};
    bool fullscreen,mini,switching,lyricsBusy,inTray;
    CancellationTokenSource? captionJob;
    CancellationTokenSource? codecJob;
    readonly NotifyIcon tray=new();
    Rectangle miniRestoreBounds; FormWindowState miniRestoreState,lastMainState=FormWindowState.Normal;
    readonly CancellationTokenSource lifetime=new();
    Rectangle restoreBounds; FormWindowState restoreState;
    public PlayerWindow(){
        Text="Tron Player · Pearl Studio · Karaoke"; Width=1400; Height=900; MinimumSize=new Size(880,560);
        StartPosition=FormStartPosition.CenterScreen;BackColor=Color.FromArgb(230,233,238);
        try{Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);}catch{}
        Controls.Add(web);
        tray.Icon=Icon??SystemIcons.Application;tray.Text="Tron Player";
        var menu=new ContextMenuStrip();
        menu.Items.Add("Buka dashboard",null,(_,_)=>RestoreMain());
        menu.Items.Add("Mini player",null,(_,_)=>ShowMiniFromTray());
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Putar / jeda",null,(_,_)=>Send(new{type="transport",action="toggle"}));
        menu.Items.Add("Sebelumnya",null,(_,_)=>Send(new{type="transport",action="prev"}));
        menu.Items.Add("Berikutnya",null,(_,_)=>Send(new{type="transport",action="next"}));
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Keluar",null,(_,_)=>Close());
        tray.ContextMenuStrip=menu;tray.DoubleClick+=(_,_)=>RestoreMain();

        Shown+=async (_,_)=>await Init();
        Resize+=(_,_)=>{if(switching||mini||fullscreen)return;if(WindowState==FormWindowState.Minimized&&web.CoreWebView2!=null) BeginInvoke(new Action(EnterMini));else if(WindowState!=FormWindowState.Minimized)lastMainState=WindowState;};
        FormClosing+=(_,_)=>{lifetime.Cancel();captionJob?.Cancel();codecJob?.Cancel();tray.Visible=false;};
        FormClosed+=(_,_)=>{tray.Dispose();menu.Dispose();};
    }
    async Task Init(){
        try{
            string ui=Path.Combine(AppContext.BaseDirectory,"ui");
            if(!File.Exists(Path.Combine(ui,"index.html")))throw new FileNotFoundException("Folder ui tidak ditemukan. Ekstrak seluruh ZIP.");
            string profile=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"TronPlayer","Profile");
            var env=await CoreWebView2Environment.CreateAsync(null,profile);
            await web.EnsureCoreWebView2Async(env);
            var core=web.CoreWebView2;
            core.Settings.AreHostObjectsAllowed=false;core.Settings.IsWebMessageEnabled=true;
            core.Settings.AreDevToolsEnabled=false;core.Settings.AreDefaultContextMenusEnabled=false;
            core.Settings.IsStatusBarEnabled=false;core.Settings.AreBrowserAcceleratorKeysEnabled=false;
            core.SetVirtualHostNameToFolderMapping("tronplayer.example",ui,CoreWebView2HostResourceAccessKind.Deny);
            core.NavigationStarting+=(_,e)=>{
                if(!Uri.TryCreate(e.Uri,UriKind.Absolute,out var u)||u.Scheme!="https"||u.Host!="tronplayer.example") e.Cancel=true;
            };
            core.WebMessageReceived+=async (_,e)=>await HandleMessage(e);
            core.AddWebResourceRequestedFilter(CodecOrigin+"/codec/*",CoreWebView2WebResourceContext.All);
            core.WebResourceRequested+=(_,e)=>ServeCodec(core,e);
            core.FrameNavigationStarting+=(_,e)=>e.Cancel=true;
            core.NewWindowRequested+=(_,e)=>{e.Handled=true;};
            core.DownloadStarting+=(_,e)=>{
                if(!e.DownloadOperation.Uri.StartsWith("blob:"+Origin+"/",StringComparison.Ordinal)){e.Cancel=true;return;}
                using var save=new SaveFileDialog{Filter="Lirik LRC|*.lrc",FileName=Path.GetFileName(e.ResultFilePath),AddExtension=true,DefaultExt="lrc"};
                if(!Path.GetExtension(e.ResultFilePath).Equals(".lrc",StringComparison.OrdinalIgnoreCase)||save.ShowDialog(this)!=DialogResult.OK)e.Cancel=true;
                else{e.ResultFilePath=save.FileName;e.Handled=true;}
            };
            core.PermissionRequested+=(_,e)=>{e.State=CoreWebView2PermissionState.Deny;};
            core.ContainsFullScreenElementChanged+=(_,_)=>{
                if(core.ContainsFullScreenElement&&!fullscreen&&!mini) {
                    fullscreen=true;restoreBounds=Bounds;restoreState=WindowState;
                    WindowState=FormWindowState.Normal; FormBorderStyle=FormBorderStyle.None;
                    Bounds=Screen.FromControl(this).Bounds;
                } else if(!core.ContainsFullScreenElement&&fullscreen) {
                    fullscreen=false;FormBorderStyle=FormBorderStyle.Sizable;Bounds=restoreBounds;WindowState=restoreState;
                }
            };
            core.ProcessFailed+=(_,e)=>{if(!IsDisposed)Text="Tron Player · proses media gagal, buka ulang aplikasi";}
            ;
            core.NavigationCompleted+=(_,e)=>{if(!e.IsSuccess&&!IsDisposed) MessageBox.Show("Tampilan player gagal dimuat: "+e.WebErrorStatus,"Tron Player");};
            core.Navigate(Origin+"/index.html");
        }catch(Exception ex){
            MessageBox.Show("Tron Player tidak dapat dimulai. Pastikan semua file diekstrak dan Microsoft Edge WebView2 Evergreen terpasang.\n"+ex.Message,"Tron Player",MessageBoxButtons.OK,MessageBoxIcon.Error);
            Close();
        }
    }

    void Send(object value){if(!IsDisposed&&web.CoreWebView2!=null)web.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(value));}
    void CaptureMain(){
        miniRestoreState=WindowState==FormWindowState.Minimized?lastMainState:WindowState;
        miniRestoreBounds=WindowState==FormWindowState.Normal?Bounds:RestoreBounds;
        if(miniRestoreBounds.Width<880)miniRestoreBounds=new Rectangle(80,80,1240,800);
    }
    void SetMiniBounds(){
        var area=Screen.FromRectangle(miniRestoreBounds).WorkingArea;
        mini=true;inTray=false;WindowState=FormWindowState.Normal;MinimumSize=new Size(0,0);
        FormBorderStyle=FormBorderStyle.None;TopMost=true;ShowInTaskbar=true;Opacity=0.94;
        var scale=DeviceDpi/96.0;int w=(int)(425*scale),h=(int)(44*scale);
        Bounds=new Rectangle(area.Left+10,area.Bottom-h-10,Math.Min(w,area.Width-20),h);
        Send(new{type="mini",active=true,tray=false});
    }
    void EnterMini(){
        if(mini||switching||fullscreen||IsDisposed||web.CoreWebView2==null)return;
        switching=true;
        try{CaptureMain();SetMiniBounds();}
        finally{switching=false;}
    }
    void HideToTray(){
        if(switching||fullscreen||IsDisposed||web.CoreWebView2==null)return;
        switching=true;
        try{
            if(!mini)CaptureMain();mini=true;inTray=true;
            Send(new{type="mini",active=true,tray=true});tray.Visible=true;
            ShowInTaskbar=false;Hide();
        }finally{switching=false;}
    }
    void ShowMiniFromTray(){
        if(!inTray){EnterMini();return;}
        switching=true;
        try{SetMiniBounds();Show();tray.Visible=false;Activate();}
        finally{switching=false;}
    }
    void RestoreMain(){
        if(!mini&&!inTray){Show();Activate();return;}
        switching=true;
        try{
            mini=false;inTray=false;Opacity=1;TopMost=false;ShowInTaskbar=true;
            FormBorderStyle=FormBorderStyle.Sizable;MinimumSize=new Size(880,560);Bounds=miniRestoreBounds;WindowState=miniRestoreState;
            Send(new{type="mini",active=false,tray=false});Show();tray.Visible=false;Activate();
        }finally{switching=false;}
    }
    void ServeCodec(CoreWebView2 core,CoreWebView2WebResourceRequestedEventArgs e){
        try{
            if(!Uri.TryCreate(e.Request.Uri,UriKind.Absolute,out var uri)||uri.GetLeftPart(UriPartial.Authority)!=CodecOrigin||!uri.AbsolutePath.StartsWith("/codec/",StringComparison.Ordinal)){
                e.Response=core.Environment.CreateWebResourceResponse(null,404,"Not Found","");return;
            }
            string name=uri.AbsolutePath[7..];
            if(name!=Path.GetFileName(name)||!CodecService.IsCacheFile(name)||
               !e.Request.Headers.Contains("Origin")||e.Request.Headers.GetHeader("Origin")!=Origin||
               e.Request.Method is not ("GET" or "HEAD" or "OPTIONS")){
                e.Response=core.Environment.CreateWebResourceResponse(null,403,"Forbidden","");return;
            }
            const string cors="Access-Control-Allow-Origin: "+Origin+"\r\nAccess-Control-Allow-Methods: GET, HEAD, OPTIONS\r\nAccess-Control-Allow-Headers: Range\r\nAccess-Control-Expose-Headers: Content-Range, Content-Length, Accept-Ranges\r\nVary: Origin\r\n";
            if(e.Request.Method=="OPTIONS"){e.Response=core.Environment.CreateWebResourceResponse(null,204,"No Content",cors);return;}
            string path=Path.Combine(CodecService.Cache,name);
            var file=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read|FileShare.Delete);
            long size=file.Length;
            string? range=e.Request.Headers.Contains("Range")?e.Request.Headers.GetHeader("Range"):null;
            if(!CodecRange.TryParse(range,size,out long start,out long end)){
                file.Dispose();
                e.Response=core.Environment.CreateWebResourceResponse(null,416,"Range Not Satisfiable",$"Content-Range: bytes */{size}\r\n");return;
            }
            long length=end-start+1;
            string type=name.EndsWith(".m4a")?"audio/mp4":"video/mp4";
            string headers=$"Content-Type: {type}\r\nAccept-Ranges: bytes\r\nContent-Length: {length}\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nCross-Origin-Resource-Policy: cross-origin\r\n"+cors;
            if(range!=null)headers+=$"Content-Range: bytes {start}-{end}/{size}\r\n";
            if(e.Request.Method=="HEAD"){file.Dispose();e.Response=core.Environment.CreateWebResourceResponse(null,range==null?200:206,range==null?"OK":"Partial Content",headers);}
            else e.Response=core.Environment.CreateWebResourceResponse(new CodecRange(file,start,length),range==null?200:206,range==null?"OK":"Partial Content",headers);
        }catch(IOException){e.Response=core.Environment.CreateWebResourceResponse(null,404,"Not Found","");}
        catch(UnauthorizedAccessException){e.Response=core.Environment.CreateWebResourceResponse(null,403,"Forbidden","");}
    }
    async Task PrepareCodec(CoreWebView2WebMessageReceivedEventArgs e,JsonElement root){
        if(!root.TryGetProperty("requestId",out var request)||!Guid.TryParse(request.GetString(),out var id))return;
        string requestId=id.ToString();
        if(codecJob!=null){Send(new{requestId,error="Codec sedang menyiapkan media lain."});return;}
        string? source=null;
        try{if(e.AdditionalObjects?.Count==1&&e.AdditionalObjects[0] is CoreWebView2File selected)source=selected.Path;}catch(System.Runtime.InteropServices.COMException){}catch(InvalidOperationException){}
        if(string.IsNullOrEmpty(source)||!File.Exists(source)){
            using var dialog=new OpenFileDialog{Title="Pilih kembali berkas media untuk Codec Engine",Filter="Media lokal|*.ts;*.mts;*.m2ts;*.mp4;*.mkv;*.avi;*.mov;*.wmv;*.flv;*.mpeg;*.mpg;*.webm;*.mp3;*.aac;*.m4a;*.wav;*.flac;*.ogg;*.wma;*.opus;*.ac3;*.eac3;*.dts;*.aiff;*.ape;*.wv;*.tta|Semua berkas|*.*",CheckFileExists=true};
            if(root.TryGetProperty("fileName",out var fileName)&&fileName.ValueKind==JsonValueKind.String)dialog.FileName=Path.GetFileName(fileName.GetString()??"");
            if(dialog.ShowDialog(this)!=DialogResult.OK){Send(new{requestId,error="Pemilihan codec dibatalkan."});return;}
            source=dialog.FileName;
            if(root.TryGetProperty("fileName",out fileName)&&!string.Equals(Path.GetFileName(source),fileName.GetString(),StringComparison.OrdinalIgnoreCase)||
                root.TryGetProperty("size",out var size)&&size.TryGetInt64(out var original)&&new FileInfo(source).Length!=original){
                Send(new{requestId,error="Pilih berkas yang sama agar media dan lirik tetap cocok."});return;
            }
        }
        using var job=CancellationTokenSource.CreateLinkedTokenSource(lifetime.Token);
        codecJob=job;job.CancelAfter(TimeSpan.FromHours(2));
        var progress=new Progress<string>(stage=>Send(new{requestId,type="codec-progress",stage}));
        void Report(string stage)=>((IProgress<string>)progress).Report(stage);
        try{
            if(!CodecService.Installed){
                if(MessageBox.Show(this,"Codec Engine memerlukan unduhan FFmpeg 9.1 dari paket Windows Gyan (sekitar 120 MB) satu kali. SHA-256 akan diperiksa sebelum digunakan. Media Anda TIDAK diunggah. Lanjutkan?","Tron Codec Engine",MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes){
                    Send(new{requestId,error="Codec belum dipasang."});return;
                }
                await CodecService.Install(Report,job.Token);
            }
            var result=await CodecService.Prepare(source,id,Report,job.Token);
            Send(new{requestId,name=result.FileName,kind=result.Kind,mode=result.Mode,duration=result.Duration,src=CodecOrigin+"/codec/"+result.FileName});
        }catch(OperationCanceledException){Send(new{requestId,error="Persiapan codec dibatalkan."});}
        catch(Exception ex){Send(new{requestId,error=ex.Message});}
        finally{codecJob=null;}
    }
    async Task HandleMessage(CoreWebView2WebMessageReceivedEventArgs e){
        if(!Uri.TryCreate(e.Source,UriKind.Absolute,out var origin)||origin.GetLeftPart(UriPartial.Authority)!=Origin)return;
        try{
            using var doc=JsonDocument.Parse(e.WebMessageAsJson);
            var root=doc.RootElement;if(root.ValueKind!=JsonValueKind.Object||!root.TryGetProperty("command",out var command))return;
            switch(command.GetString()){
                case "mini":EnterMini();return;
                case "restore":RestoreMain();return;
                case "tray":HideToTray();return;
                case "lyrics-cancel":captionJob?.Cancel();return;
                case "codec-cancel":codecJob?.Cancel();return;
                case "codec-remove":
                    if(root.TryGetProperty("name",out var cacheName)&&cacheName.ValueKind==JsonValueKind.String)CodecService.Delete(cacheName.GetString()??"");
                    return;
                case "codec-clear":codecJob?.Cancel();CodecService.Clear();return;
                case "codec-prepare":
                    await PrepareCodec(e,root);return;
                case "close":Close();return;
                case "lyrics-online":
                case "lyrics-offline":
                    if(!root.TryGetProperty("requestId",out var idValue)||!Guid.TryParse(idValue.GetString(),out var requestId))return;
                    string id=requestId.ToString();
                    if(lyricsBusy){Send(new{requestId=id,error="Transkripsi lain sedang berlangsung."});return;}
                    lyricsBusy=true;
                    using(var job=CancellationTokenSource.CreateLinkedTokenSource(lifetime.Token)){
                        captionJob=job;job.CancelAfter(TimeSpan.FromHours(2.75));
                        string title=root.TryGetProperty("trackTitle",out var titleValue)&&titleValue.ValueKind==JsonValueKind.String?(titleValue.GetString()??"media aktif"):"media aktif";
                        void Progress(string stage)=>Send(new{requestId=id,type="lyrics-progress",stage});
                        try{var lrc=command.GetString()=="lyrics-online"?await LyricsService.Online(this,title,Progress,job.Token):await LyricsService.Offline(this,title,Progress,job.Token);Send(new{requestId=id,lrc});}
                        catch(OperationCanceledException){Send(new{requestId=id,error="Transkripsi dibatalkan."});}
                        catch(Exception ex){Send(new{requestId=id,error=ex.Message});}
                        finally{lyricsBusy=false;captionJob=null;}
                    }
                    return;
            }
        }catch(JsonException){}
        catch(InvalidOperationException){}
    }
}
