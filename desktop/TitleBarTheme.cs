using System.Runtime.InteropServices;
namespace TronPlayer;
/// <summary>Per-window DWM attributes only. Never changes Windows settings or registry.</summary>
internal static class TitleBarTheme
{
    // Microsoft DWMWINDOWATTRIBUTE: caption/text color supported Windows 11 build 22000.
    const int ImmersiveDarkMode=20, CaptionColor=35, TextColor=36;
    const uint DefaultColor=0xFFFFFFFF;
    [DllImport("dwmapi.dll", ExactSpelling=true)]
    static extern int DwmSetWindowAttribute(IntPtr hwnd,int attr,ref uint value,int size);
    internal static uint ColorRef(byte r,byte g,byte b)=>(uint)(r|(g<<8)|(b<<16));
    internal static bool TryPalette(string? theme,out uint background,out uint foreground,out bool dark)
    {
        dark=true;
        switch(theme){
            case "neon":background=ColorRef(32,43,57);foreground=ColorRef(237,243,251);return true;
            case "midnight":background=ColorRef(35,54,87);foreground=ColorRef(232,241,255);return true;
            case "aurora":background=ColorRef(43,51,75);foreground=ColorRef(241,242,254);return true;
            case "pearl":background=ColorRef(247,248,250);foreground=ColorRef(36,41,52);dark=false;return true;
            default:background=foreground=DefaultColor;dark=false;return false;
        }
    }
    internal static void Apply(IntPtr hwnd,string theme)
    {
        if(hwnd==IntPtr.Zero||!OperatingSystem.IsWindowsVersionAtLeast(10)||!TryPalette(theme,out uint bg,out uint fg,out bool dark))return;
        try{
            // High contrast retains system colors. Windows 10 receives best-effort dark framing.
            bool contrast=SystemInformation.HighContrast;
            uint flag=!contrast&&dark?1u:0u;
            DwmSetWindowAttribute(hwnd,ImmersiveDarkMode,ref flag,sizeof(uint));
            if(OperatingSystem.IsWindowsVersionAtLeast(10,0,22000)){
                if(contrast)bg=fg=DefaultColor;
                DwmSetWindowAttribute(hwnd,CaptionColor,ref bg,sizeof(uint));
                DwmSetWindowAttribute(hwnd,TextColor,ref fg,sizeof(uint));
            }
        }catch(DllNotFoundException){}catch(EntryPointNotFoundException){}
    }
}
