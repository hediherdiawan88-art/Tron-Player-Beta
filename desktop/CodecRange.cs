namespace TronPlayer;

// A WebView2 media response must provide only the selected bytes, not the remaining file.
internal sealed class CodecRange : Stream
{
    readonly FileStream file;
    readonly long start,length;
    long position;
    public CodecRange(FileStream file,long start,long length){this.file=file;this.start=start;this.length=length;file.Position=start;}
    public override bool CanRead=>true;
    public override bool CanSeek=>true;
    public override bool CanWrite=>false;
    public override long Length=>length;
    public override long Position {get=>position; set=>Seek(value,SeekOrigin.Begin);}
    public override long Seek(long offset,SeekOrigin origin){
        long next=origin switch{SeekOrigin.Begin=>offset,SeekOrigin.Current=>position+offset,SeekOrigin.End=>length+offset,_=>throw new ArgumentException()};
        if(next<0||next>length)throw new IOException("Range seek out of bounds");
        file.Position=start+next;return position=next;
    }
    public override int Read(byte[] buffer,int offset,int count){
        int n=file.Read(buffer,offset,(int)Math.Min(count,length-position));position+=n;return n;
    }
    public override void Flush(){}
    public override void SetLength(long value)=>throw new NotSupportedException();
    public override void Write(byte[] buffer,int offset,int count)=>throw new NotSupportedException();
    protected override void Dispose(bool disposing){if(disposing)file.Dispose();base.Dispose(disposing);}
    internal static bool TryParse(string? header,long size,out long start,out long end){
        start=0;end=size-1;
        if(size<=0)return false;if(string.IsNullOrEmpty(header))return true;
        if(!header.StartsWith("bytes=",StringComparison.OrdinalIgnoreCase)||header.Contains(','))return false;
        var parts=header[6..].Split('-');if(parts.Length!=2)return false;
        if(parts[0]==""){
            if(!long.TryParse(parts[1],out long suffix)||suffix<=0)return false;
            start=Math.Max(0,size-suffix);return true;
        }
        if(!long.TryParse(parts[0],out start)||start<0||start>=size)return false;
        if(parts[1]!=""){if(!long.TryParse(parts[1],out end)||end<start)return false;end=Math.Min(end,size-1);}
        return true;
    }
}
