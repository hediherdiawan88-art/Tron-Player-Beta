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
    bool fullscreen,mini,switching,lyricsBusy;
    Rectangle miniRestoreBounds; FormWindowState miniRestoreState,lastMainState=FormWindowState.Normal;
    readonly CancellationTokenSource lifetime=new();
    Rectangle restoreBounds; FormWindowState restoreState;
    public PlayerWindow(){
        Text="Tron Player · Pearl Studio"; Width=1400; Height=900; MinimumSize=new Size(880,560);
        StartPosition=FormStartPosition.CenterScreen;BackColor=Color.FromArgb(230,233,238);
        try{Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);}catch{}
        Controls.Add(web);
        Shown+=async (_,_)=>await Init();
        Resize+=(_,_)=>{if(switching||mini||fullscreen)return;if(WindowState==FormWindowState.Minimized&&web.CoreWebView2!=null) BeginInvoke(new Action(EnterMini));else if(WindowState!=FormWindowState.Minimized)lastMainState=WindowState;};
        FormClosing+=(_,_)=>lifetime.Cancel();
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
    void EnterMini(){
        if(mini||switching||fullscreen||IsDisposed||web.CoreWebView2==null)return;
        switching=true;
        try{
            miniRestoreState=WindowState==FormWindowState.Minimized?lastMainState:WindowState;
            miniRestoreBounds=WindowState==FormWindowState.Normal?Bounds:RestoreBounds;
            if(miniRestoreBounds.Width<880)miniRestoreBounds=new Rectangle(80,80,1240,800);
            var area=Screen.FromControl(this).WorkingArea;
            mini=true;WindowState=FormWindowState.Normal;MinimumSize=new Size(0,0);
            FormBorderStyle=FormBorderStyle.None;TopMost=true;ShowInTaskbar=true;
            var scale=DeviceDpi/96.0;int w=(int)(325*scale),h=(int)(150*scale);
            Bounds=new Rectangle(area.Left+12,area.Bottom-h-12,w,h);
            Send(new{type="mini",active=true});
        }finally{switching=false;}
    }
    void RestoreMain(){
        if(!mini)return;
        switching=true;
        try{mini=false;TopMost=false;FormBorderStyle=FormBorderStyle.Sizable;MinimumSize=new Size(880,560);Bounds=miniRestoreBounds;WindowState=miniRestoreState;Send(new{type="mini",active=false});Activate();}
        finally{switching=false;}
    }
    async Task HandleMessage(CoreWebView2WebMessageReceivedEventArgs e){
        if(!Uri.TryCreate(e.Source,UriKind.Absolute,out var origin)||origin.GetLeftPart(UriPartial.Authority)!=Origin)return;
        try{
            using var doc=JsonDocument.Parse(e.WebMessageAsJson);
            var root=doc.RootElement;if(root.ValueKind!=JsonValueKind.Object||!root.TryGetProperty("command",out var command))return;
            switch(command.GetString()){
                case "mini":EnterMini();return;
                case "restore":RestoreMain();return;
                case "close":Close();return;
                case "lyrics-online":
                case "lyrics-offline":
                    if(!root.TryGetProperty("requestId",out var idValue)||!Guid.TryParse(idValue.GetString(),out var requestId))return;
                    string id=requestId.ToString();
                    if(lyricsBusy){Send(new{requestId=id,error="Transkripsi lain sedang berlangsung."});return;}
                    lyricsBusy=true;
                    try{var lrc=command.GetString()=="lyrics-online"?await LyricsService.Online(this,lifetime.Token):await LyricsService.Offline(this,lifetime.Token);Send(new{requestId=id,lrc});}
                    catch(OperationCanceledException){Send(new{requestId=id,error="Transkripsi dibatalkan."});}
                    catch(Exception ex){Send(new{requestId=id,error=ex.Message});}
                    finally{lyricsBusy=false;}
                    return;
            }
        }catch(JsonException){}
        catch(InvalidOperationException){}
    }
}
