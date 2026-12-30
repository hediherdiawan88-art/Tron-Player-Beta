using System.Globalization;
using System.Text.RegularExpressions;
namespace TronPlayer;
internal record SubtitleCue(string id,double start,double end,string text,string? translation=null);
internal static class SubtitleTiming
{
    internal const int ChunkSeconds=30;
    internal const int Padding=2;
    static readonly Regex Time=new(@"^(\d{1,3}):(\d{2}):(\d{2})[,.](\d{3})$");
    internal static double ParseTime(string value){
        var m=Time.Match(value.Trim());if(!m.Success)return -1;
        int h=int.Parse(m.Groups[1].Value),min=int.Parse(m.Groups[2].Value),sec=int.Parse(m.Groups[3].Value),ms=int.Parse(m.Groups[4].Value);
        return min<60&&sec<60?h*3600+min*60+sec+ms/1000.0:-1;
    }
    internal static (double offset,double length,double start,double end) Window(int chunk,double duration){
        if(chunk<0||!double.IsFinite(duration)||duration<=0||duration>21600||chunk*ChunkSeconds>=duration)throw new ArgumentException("Bagian subtitle tidak valid.");
        double start=chunk*ChunkSeconds,end=Math.Min(duration,start+ChunkSeconds),offset=Math.Max(0,start-Padding);
        return(offset,Math.Min(duration,end+Padding)-offset,start,end);
    }
    internal static bool IsDigitalSilence(string path){
        using var fs=File.OpenRead(path);using var br=new BinaryReader(fs);
        if(fs.Length<44)return true;
        if(new string(br.ReadChars(4))!="RIFF")return false;br.ReadUInt32();if(new string(br.ReadChars(4))!="WAVE")return false;
        while(fs.Position+8<=fs.Length){
            string tag=new string(br.ReadChars(4));long len=br.ReadUInt32(),start=fs.Position;
            if(len>fs.Length-start)return false;
            if(tag=="data"){long samples=len/2;if(samples==0)return true;double sum=0;for(long i=0;i<samples;i++){double v=br.ReadInt16();sum+=v*v;}return Math.Sqrt(sum/samples)<12;}
            fs.Position=Math.Min(fs.Length,start+len+(len%2));
        }
        return false;
    }
    internal static List<SubtitleCue> Parse(string raw,int chunk,double duration){
        var w=Window(chunk,duration);
        var result=new List<SubtitleCue>();
        foreach(var block in Regex.Split(raw.Replace("\r","").Trim(),@"\n\s*\n")){
            var lines=block.Split('\n');
            int k=Array.FindIndex(lines,s=>s.Contains("-->"));if(k<0||k+1>=lines.Length)continue;
            var pair=lines[k].Split("-->",StringSplitOptions.TrimEntries);if(pair.Length!=2)continue;
            double a=ParseTime(pair[0]),b=ParseTime(pair[1]);
            if(a<0||b<=a||a>w.length||b>w.length+1.0)continue;
            a+=w.offset;b=Math.Min(duration,b+w.offset);
            // Each overlapping segment owns only cues whose midpoint falls in its core window.
            double midpoint=(a+b)/2;
            if(midpoint<w.start||midpoint>=w.end&&w.end<duration)continue;
            string text=string.Join(" ",lines.Skip(k+1).Select(s=>s.Trim())).Trim();
            if(text.Length==0||text.Length>800||Regex.IsMatch(text,@"^(\[|\()(music|silence|applause|instrumental|musik|hening|tepuk tangan)(\]|\))$",RegexOptions.IgnoreCase))continue;
            if(result.Any(prev=>prev.text.Equals(text,StringComparison.OrdinalIgnoreCase)&&Math.Min(prev.end,b)>Math.Max(prev.start,a)))continue;
            result.Add(new($"s{chunk}-{result.Count}",Math.Round(a,3),Math.Round(b,3),text));
            if(result.Count>=180)break;
        }
        return result.OrderBy(c=>c.start).ThenBy(c=>c.end).ToList();
    }
}
