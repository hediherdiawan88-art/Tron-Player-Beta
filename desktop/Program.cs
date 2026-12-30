using Microsoft.Web.WebView2.Core;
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
    readonly WebView2 web=new(){Dock=DockStyle.Fill,DefaultBackgroundColor=Color.FromArgb(10,11,14)};
    bool fullscreen;
    Rectangle restoreBounds; FormWindowState restoreState;
    public PlayerWindow(){
        Text="Tron Player · Windows Studio"; Width=1400; Height=900; MinimumSize=new Size(880,560);
        StartPosition=FormStartPosition.CenterScreen;BackColor=Color.FromArgb(10,11,14);
        try{Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);}catch{}
        Controls.Add(web);
        Shown+=async (_,_)=>await Init();
    }
    async Task Init(){
        try{
            string ui=Path.Combine(AppContext.BaseDirectory,"ui");
            if(!File.Exists(Path.Combine(ui,"index.html")))throw new FileNotFoundException("Folder ui tidak ditemukan. Ekstrak seluruh ZIP.");
            string profile=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"TronPlayer","Profile");
            var env=await CoreWebView2Environment.CreateAsync(null,profile);
            await web.EnsureCoreWebView2Async(env);
            var core=web.CoreWebView2;
            core.Settings.AreHostObjectsAllowed=false;core.Settings.IsWebMessageEnabled=false;
            core.Settings.AreDevToolsEnabled=false;core.Settings.AreDefaultContextMenusEnabled=false;
            core.Settings.IsStatusBarEnabled=false;core.Settings.AreBrowserAcceleratorKeysEnabled=false;
            core.SetVirtualHostNameToFolderMapping("tronplayer.example",ui,CoreWebView2HostResourceAccessKind.Deny);
            core.NavigationStarting+=(_,e)=>{
                if(!Uri.TryCreate(e.Uri,UriKind.Absolute,out var u)||u.Scheme!="https"||u.Host!="tronplayer.example") e.Cancel=true;
            };
            core.NewWindowRequested+=(_,e)=>{e.Handled=true;};
            core.PermissionRequested+=(_,e)=>{e.State=CoreWebView2PermissionState.Deny;};
            core.ContainsFullScreenElementChanged+=(_,_)=>{
                if(core.ContainsFullScreenElement&&!fullscreen) {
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
}
