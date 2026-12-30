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
    readonly WebView2 web=new(){Dock=DockStyle.Fill,DefaultBackgroundColor=Color.FromArgb(230,233,238)};
    bool fullscreen,mini,switching,lyricsBusy,inTray;
    CancellationTokenSource? captionJob;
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
        FormClosing+=(_,_)=>{lifetime.Cancel();captionJob?.Cancel();tray.Visible=false;};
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
