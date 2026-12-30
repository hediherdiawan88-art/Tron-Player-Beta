using System.Globalization;
using System.Text.RegularExpressions;
namespace TronPlayer;

// Independent audio windows prevent a hallucinated phrase from contaminating the rest of a long track.
internal static class KaraokeTiming
{
    internal const int ChunkSeconds=60;
    internal const int RetrySeconds=20;
    internal record Window(double Offset,double Length,double Start,double End);
    internal static List<Window> Windows(double start,double end,int size=ChunkSeconds)
    {
        if(!double.IsFinite(start)||!double.IsFinite(end)||start<0||start>=end||end>10800||size<1||size>240)
            throw new ArgumentException("Posisi atau durasi karaoke tidak valid (maksimal 3 jam).");
        var result=new List<Window>();
        for(double t=start;t<end;t+=size){
            double stop=Math.Min(end,t+size),offset=Math.Max(0,t-2);
            result.Add(new(offset,Math.Min(end,stop+2)-offset,t,stop));
        }
        return result;
    }
    internal static List<SubtitleCue> ParseSrt(string raw,Window w)
    {
        var result=new List<SubtitleCue>();
        foreach(var block in Regex.Split(raw.Replace("\r","").Trim(),@"\n\s*\n")){
            var lines=block.Split('\n');
            int k=Array.FindIndex(lines,s=>s.Contains("-->"));if(k<0||k+1>=lines.Length)continue;
            var pair=lines[k].Split("-->",StringSplitOptions.TrimEntries);if(pair.Length!=2)continue;
            double a=SubtitleTiming.ParseTime(pair[0]),b=SubtitleTiming.ParseTime(pair[1]);
            if(a<0||b<=a||a>=w.Length||b>w.Length+1)continue;
            a+=w.Offset;b=Math.Min(w.Offset+w.Length,b+w.Offset);
            // Midpoint ownership handles Whisper's occasional timestamp at the start of the
            // leading overlap. Clip to the core so partial repair never overwrites earlier lines.
            double midpoint=(a+b)/2;
            if(midpoint<w.Start||midpoint>=w.End)continue;
            a=Math.Max(a,w.Start);b=Math.Min(b,w.End);
            if(b<=a)continue;
            string text=string.Join(" ",lines.Skip(k+1).Select(x=>x.Trim())).Trim();
            if(!ValidText(text))continue;
            result.Add(new($"k{result.Count}",a,b,text));
        }
        return result.OrderBy(x=>x.start).ToList();
    }
    internal static bool ValidText(string text)=>text.Length>0&&text.Length<=800&&
      !Regex.IsMatch(text,@"^(\[|\()(music|silence|applause|instrumental|musik|hening|tepuk tangan)(\]|\))$",RegexOptions.IgnoreCase);
    static string Normal(string value)=>Regex.Replace(value.Normalize().ToLowerInvariant(),@"[^\p{L}\p{N}]+"," ").Trim();
    internal static bool Same(SubtitleCue a,SubtitleCue b)
    {
        string x=Normal(a.text);return x.Length>0&&x==Normal(b.text);
    }
    internal static List<(int Start,int Count)> SuspiciousRuns(IReadOnlyList<SubtitleCue> cues)
    {
        var runs=new List<(int,int)>();
        for(int i=0;i<cues.Count;){
            int j=i+1;
            while(j<cues.Count&&Same(cues[i],cues[j])&&cues[j].start-cues[j-1].start<=13)j++;
            // Ordinary repeated choruses and a few repeated words are allowed.
            if(j-i>=5)runs.Add((i,j-i));
            i=j;
        }
        return runs;
    }
    internal static (List<SubtitleCue> Cues,int Removed) Guard(IEnumerable<SubtitleCue> source)
    {
        var cues=new List<SubtitleCue>();
        foreach(var c in source.OrderBy(x=>x.start)){
            if(cues.Count>0&&Same(cues[^1],c)&&Math.Abs(c.start-cues[^1].start)<.35)continue;
            cues.Add(c);
        }
        var skip=new HashSet<int>();
        foreach(var run in SuspiciousRuns(cues))for(int idx=run.Start+2;idx<run.Start+run.Count;idx++)skip.Add(idx);
        return(cues.Where((_,idx)=>!skip.Contains(idx)).ToList(),skip.Count);
    }
    internal static string Lrc(IEnumerable<SubtitleCue> cues)=>string.Join("\n",cues.Select(c=>{
       long cs=(long)Math.Round(c.start*100,MidpointRounding.AwayFromZero);
       return $"[{cs/6000:00}:{cs/100%60:00}.{cs%100:00}] {c.text}";
    }));
}
