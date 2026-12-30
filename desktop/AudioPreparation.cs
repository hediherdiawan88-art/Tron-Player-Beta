using Windows.Media.MediaProperties;
using Windows.Media.Transcoding;
using Windows.Storage;
using System.Text;

namespace TronPlayer;
internal static class AudioPreparation
{
    internal static bool DirectWhisper(string path)=>new[]{".wav",".mp3",".flac",".ogg"}.Contains(Path.GetExtension(path).ToLowerInvariant());
    // Uses installed Windows decoders to extract PCM from user-selected media, without uploading files.
    internal static async Task<string> ToWave(string input,string folder,Action<string> progress,CancellationToken ct){
        progress("Menyiapkan trek audio lokal…");
        var output=Path.Combine(folder,"audio.wav");
        await File.WriteAllBytesAsync(output,Array.Empty<byte>(),ct);
        try{
            var src=await StorageFile.GetFileFromPathAsync(input).AsTask(ct);
            var dst=await StorageFile.GetFileFromPathAsync(output).AsTask(ct);
            var profile=MediaEncodingProfile.CreateWav(AudioEncodingQuality.Low);
            profile.Audio=AudioEncodingProperties.CreatePcm(16000,1,16);
            var transcoder=new MediaTranscoder{HardwareAccelerationEnabled=true,AlwaysReencode=true};
            var prepared=await transcoder.PrepareFileTranscodeAsync(src,dst,profile).AsTask(ct);
            if(!prepared.CanTranscode)throw new InvalidOperationException("Codec Windows tidak mendukung ekstraksi audio ("+prepared.FailureReason+").");
            int last=-10;
            await prepared.TranscodeAsync().AsTask(ct,new Progress<double>(v=>{
                var pc=Math.Clamp((int)v,0,100);if(pc>=last+5){last=pc;progress("Ekstraksi audio lokal · "+pc+"%");}
            }));
            ct.ThrowIfCancellationRequested();
            using var inspect=new WaveData(output);
            return output;
        }catch(OperationCanceledException){throw;}
        catch(Exception ex){throw new InvalidOperationException("Gagal mengekstrak audio video. Coba MP4 yang didukung Windows atau ekspor audio WAV/MP3 terlebih dahulu. "+ex.Message);}
    }
    // Parse PCM RIFF safely and construct independent, bounded WAV segments.
    internal sealed class WaveData:IDisposable{
        readonly FileStream stream;
        readonly int rate,channels,bits,align;readonly long start,length;
        public double Duration=>length/(double)(rate*align);
        public WaveData(string path){
            stream=File.OpenRead(path);
            try{
                using var rd=new BinaryReader(stream,Encoding.ASCII,true);
                string Four()=>Encoding.ASCII.GetString(rd.ReadBytes(4));
                if(Four()!="RIFF")throw new InvalidDataException("Audio bukan RIFF.");
                rd.ReadUInt32();if(Four()!="WAVE")throw new InvalidDataException("Audio bukan WAVE.");
                int r=0,c=0,b=0,a=0;long at=-1,n=0;bool pcm=false;
                while(stream.Position+8<=stream.Length){
                    var tag=Four();long len=rd.ReadUInt32();long pos=stream.Position;
                    if(len<0||pos+len>stream.Length)throw new InvalidDataException("RIFF rusak.");
                    if(tag=="fmt "&&len>=16){
                        var format=rd.ReadUInt16();c=rd.ReadUInt16();r=rd.ReadInt32();rd.ReadUInt32();a=rd.ReadUInt16();b=rd.ReadUInt16();
                        pcm=format==1;
                        if(format==0xfffe&&len>=40){stream.Position=pos+24;pcm=new Guid(rd.ReadBytes(16))==new Guid("00000001-0000-0010-8000-00aa00389b71");}
                    }else if(tag=="data"){at=pos;n=len;}
                    stream.Position=Math.Min(stream.Length,pos+len+(len%2));
                }
                if(!pcm||at<0||n<=0||b!=16||c<1||c>2||r<8000||r>48000||a!=c*2)throw new InvalidDataException("PCM16 tidak didukung.");
                rate=r;channels=c;bits=b;align=a;start=at;length=n-n%a;
            }catch{stream.Dispose();throw;}
        }
        int ChunkBytes=>Math.Max(align,Math.Min(240*rate*align,10*1024*1024)/align*align);
        public int Count=>(int)((length+ChunkBytes-1)/ChunkBytes);
        public async Task<(byte[] bytes,double offset,double duration)> ReadChunk(int index,CancellationToken ct){
            long offset=(long)index*ChunkBytes;if(offset>=length||index<0)throw new ArgumentOutOfRangeException(nameof(index));
            int len=(int)Math.Min(ChunkBytes,length-offset);byte[] audio=new byte[44+len];
            using(var w=new BinaryWriter(new MemoryStream(audio),Encoding.ASCII,false)){
                w.Write(Encoding.ASCII.GetBytes("RIFF"));w.Write(36+len);w.Write(Encoding.ASCII.GetBytes("WAVEfmt "));w.Write(16);
                w.Write((ushort)1);w.Write((ushort)channels);w.Write(rate);w.Write(rate*align);w.Write((ushort)align);w.Write((ushort)bits);
                w.Write(Encoding.ASCII.GetBytes("data"));w.Write(len);
            }
            stream.Position=start+offset;await stream.ReadExactlyAsync(audio.AsMemory(44,len),ct);
            return(audio,offset/(double)(rate*align),len/(double)(rate*align));
        }
        public void Dispose()=>stream.Dispose();
    }
}
