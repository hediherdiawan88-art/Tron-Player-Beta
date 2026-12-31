using TronPlayer;
using System.Diagnostics;
var valid=new[]{"pearl","neon","midnight","aurora"};
double Luminance(uint c){
 double lin(double n){n/=255;return n<=.04045?n/12.92:Math.Pow((n+.055)/1.055,2.4);}
 return .2126*lin(c&255)+.7152*lin((c>>8)&255)+.0722*lin((c>>16)&255);
}
if(TitleBarTheme.ColorRef(12,34,56)!=0x38220C)throw new Exception("BGR mapping failure");
foreach(var name in valid){
 if(!TitleBarTheme.TryPalette(name,out var bg,out var fg,out var dark))throw new Exception("Invalid palette");
 var a=Luminance(bg);var b=Luminance(fg);
 var contrast=(Math.Max(a,b)+.05)/(Math.Min(a,b)+.05);
 if(contrast<4.5||dark!=(name!="pearl"))throw new Exception("Contrast or mode failure");
 Console.WriteLine($"{name} COLORREF 0x{bg:X6}, text 0x{fg:X6}, contrast {contrast:F1}:1");
}
if(TitleBarTheme.TryPalette("arbitrary hex",out _,out _,out _))throw new Exception("Unexpected theme accepted");
Console.WriteLine("TITLEBAR_PALETTE_OK: native DWM not invoked in cross-platform test.");
// Test-only shim: Windows API is not exercised in a Linux console test.
namespace TronPlayer { internal static class SystemInformation { public static bool HighContrast=>false; } }
