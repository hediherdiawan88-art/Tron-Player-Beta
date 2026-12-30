# Tron Player · Windows Studio 0.1.0 Beta
Adaptasi dari Tron-Player-Beta dengan desain React/Tailwind asli dan host native Windows x64 WinForms + WebView2 Evergreen. Tidak membutuhkan server lokal Node, WSL, API key, atau compile Chromium untuk menjalankan paket portable. UI dimuat dari folder lokal dengan virtual origin yang terkunci; navigasi keluar, pop-up, permission perangkat dan host object tidak diizinkan.

## Jalankan
Ekstrak semua isi ZIP pada folder biasa, klik TronPlayer.exe. WebView2 Evergreen diperlukan (umumnya tersedia di Windows 11; jika belum: https://developer.microsoft.com/microsoft-edge/webview2/).
- Ctrl+O / Tambah Media / drag & drop untuk berkas yang dipilih sendiri.
- Audio dan video HTML5 menggunakan codec yang didukung Windows/WebView2; MP3, WAV, FLAC, Ogg, MP4/H.264, WebM umumnya tersedia. Tidak semua varian MKV, AVI, HEVC, AC3, MOV dijamin didukung. Tidak ada download konten atau bypass DRM. URL streaming HTTP/HTTPS langsung jika codec dan CORS situs mengizinkan; URL halaman YouTube bukan URL media langsung.
- EQ 10 band + bass, presence, stereo width, compressor, guard headroom konservatif. Efek dapat bypass. Visualizer dan kontrol transport, ulang, acak, laju, seek, fullscreen, LRC/SRT/VTT. Preferensi DSP dan pengaturan disimpan pada profil yang terpisah.
- Video tetap bermain ketika membuka Equalizer/Lirik/Mesin AI, dan shader hanya merender saat area player terlihat. FPS shader dibatasi sesuai profil; resolusi mengikuti aspek video. GPU rendering WebGL2 digunakan jika konteks dan shader berhasil; ada fallback CSS.
- Klik Mesin AI (mode Auto/NPU/GPU/Eco) lalu Optimasi DSP Lokal. WebNN opsional mencoba konteks perangkat eksplisit, proyeksi fitur spektral berbobot tetap dengan perhitungan matriks; hasil dibandingkan referensi CPU. Jika API/driver tidak mendukung, pilih CPU lokal secara transparan. Ini bukan model generatif dan bukan bukti pemakaian NPU fisik hanya dari konteks WebNN; cek Task Manager saat uji. GPU AMD/NPU tidak dipaksa dengan flag yang menonaktifkan keamanan. Web Audio DSP sendiri tetap CPU.
- Pada desktop, analisis statistik dan pemformatan lirik dilakukan lokal; tidak ada pengiriman metadata media ke Gemini. Terjemah/generasi lirik tidak diaktifkan offline; timestamp format LRC untuk teks biasa adalah estimasi. Web original tetap memiliki handler server Gemini opt-in sesuai konfigurasi developer.
- Tidak ada dukungan codec native universal atau DRM. Profile di %LocalAppData%\TronPlayer\Profile. Media yang dipilih tetap di lokasi asli; playlist blob berlaku selama sesi, tidak menyalin file besar.

## Build
Windows x64: Node.js 24, .NET 8 SDK. Jalankan Build-Windows.cmd (native app) atau npm ci, npm run build:windows-ui, dotnet publish desktop/TronPlayer.csproj -c Release -r win-x64 --self-contained true.
`npm run lint` dan `npm run test:local` untuk verifikasi source/profil lokal. Bind server web dengan konfigurasi asli hanya jika memang dibutuhkan, jangan memasukkan .env atau kunci API ke GitHub.

## Referensi hardware
https://learn.microsoft.com/microsoft-edge/webview2/concepts/working-with-local-content
https://webmachinelearning.github.io/webnn/
https://learn.microsoft.com/windows/ai/directml/webnn-overview
