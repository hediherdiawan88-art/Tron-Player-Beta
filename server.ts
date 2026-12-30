import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const app = express();
app.use(express.json({ limit: '2mb' }));

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return 'Terjadi kesalahan saat menghubungi layanan AI.';
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, hasApiKey: Boolean(process.env.GEMINI_API_KEY) });
});

interface EnhanceRequestBody {
  title?: string;
  artist?: string;
  mediaType?: 'audio' | 'video';
  duration?: number;
  goal?: string;
  audioStats?: {
    bassEnergy?: number;
    midEnergy?: number;
    trebleEnergy?: number;
    rmsLevel?: number;
    peakLevel?: number;
    crestFactor?: number;
  };
  videoStats?: {
    avgLuma?: number;
    contrastSpread?: number;
    avgSaturation?: number;
    shadowRatio?: number;
    highlightRatio?: number;
  };
}

app.post('/api/ai-enhance', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Layanan AI belum dikonfigurasi. Pastikan GEMINI_API_KEY aktif di panel Secrets.',
      });
      return;
    }

    const body = (req.body || {}) as EnhanceRequestBody;
    const title = String(body.title || 'Media Tanpa Judul').slice(0, 140);
    const artist = String(body.artist || 'Tidak Diketahui').slice(0, 120);
    const mediaType = body.mediaType === 'video' ? 'video' : 'audio';
    const goal = String(body.goal || 'Keseimbangan studio jernih dan detail alami').slice(0, 200);
    const duration = Number.isFinite(body.duration) ? Math.round(body.duration!) : 0;

    const prompt = [
      `Analisis karakter media berikut untuk optimasi pemutaran real-time di Tron Player:`,
      `- Judul: ${title}`,
      `- Artis/Sumber: ${artist}`,
      `- Jenis: ${mediaType}`,
      `- Durasi: ${duration} detik`,
      `- Target Peningkatan: ${goal}`,
      body.audioStats
        ? `- Statistik Audio Real-Time (skala 0-1): bass=${body.audioStats.bassEnergy ?? 0}, mid=${body.audioStats.midEnergy ?? 0}, treble=${body.audioStats.trebleEnergy ?? 0}, rms=${body.audioStats.rmsLevel ?? 0}, peak=${body.audioStats.peakLevel ?? 0}, crest=${body.audioStats.crestFactor ?? 0}`
        : `- Statistik Audio: belum tersedia (gunakan profil referensi berdasarkan judul/target).`,
      body.videoStats
        ? `- Statistik Frame Video Real-Time (skala 0-1): luma=${body.videoStats.avgLuma ?? 0}, contrast=${body.videoStats.contrastSpread ?? 0}, saturation=${body.videoStats.avgSaturation ?? 0}, shadow=${body.videoStats.shadowRatio ?? 0}, highlight=${body.videoStats.highlightRatio ?? 0}`
        : `- Statistik Video: belum tersedia.`,
      ``,
      `Berikan pengaturan DSP audio 10-band EQ (frekuensi: 31, 62, 125, 250, 500, 1k, 2k, 4k, 8k, 16k dalam rentang -10 hingga +10 dB), pengaturan dinamika audio, dan parameter shader video GPU (jika relevan). Semua penjelasan dalam Bahasa Indonesia yang ringkas, profesional, dan jelas.`,
    ].join('\n');

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction:
        'Anda adalah insinyur mastering audio dan colorist video profesional untuk aplikasi Tron Player. Keluarkan selalu parameter teknis yang realistis, musikal, tidak ekstrem/clipping, dan berikan penjelasan singkat dalam Bahasa Indonesia.',
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            profileName: { type: 'string' },
            audio: {
              type: 'object',
              properties: {
                eqBands: {
                  type: 'array',
                  items: { type: 'number' },
                  description: 'Tepat 10 angka dB dari -10 sampai 10 untuk band 31Hz hingga 16kHz',
                },
                preamp: { type: 'number' },
                bassBoost: { type: 'number' },
                vocalClarity: { type: 'number' },
                trebleAir: { type: 'number' },
                compressorThreshold: { type: 'number' },
                compressorRatio: { type: 'number' },
                stereoWidth: { type: 'number' },
              },
              required: [
                'eqBands',
                'preamp',
                'bassBoost',
                'vocalClarity',
                'trebleAir',
                'compressorThreshold',
                'compressorRatio',
                'stereoWidth',
              ],
            },
            video: {
              type: 'object',
              properties: {
                sharpness: { type: 'number' },
                contrast: { type: 'number' },
                brightness: { type: 'number' },
                saturation: { type: 'number' },
                gamma: { type: 'number' },
                denoise: { type: 'number' },
                hdrToneMap: { type: 'number' },
              },
              required: [
                'sharpness',
                'contrast',
                'brightness',
                'saturation',
                'gamma',
                'denoise',
                'hdrToneMap',
              ],
            },
            summary: { type: 'string' },
            recommendedEngine: {
              type: 'string',
              description: 'auto, npu, atau gpu',
            },
          },
          required: ['profileName', 'audio', 'video', 'summary', 'recommendedEngine'],
        },
      },
    });

    const raw = interaction.output_text?.trim();
    if (!raw) {
      res.status(502).json({ error: 'Respons AI kosong. Silakan coba lagi.' });
      return;
    }

    const parsed = JSON.parse(raw);
    res.json(parsed);
  } catch (error) {
    console.error('Error /api/ai-enhance:', error);
    const message = getErrorMessage(error);
    const status = message.includes('429') ? 429 : message.includes('API_KEY') ? 401 : 500;
    res.status(status).json({ error: message });
  }
});

interface LyricsRequestBody {
  mode?: 'translate' | 'generate_sync' | 'format_lrc';
  title?: string;
  artist?: string;
  duration?: number;
  lyricsText?: string;
  targetLanguage?: string;
}

app.post('/api/ai-lyrics', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Layanan AI belum dikonfigurasi. Pastikan GEMINI_API_KEY aktif di panel Secrets.',
      });
      return;
    }

    const body = (req.body || {}) as LyricsRequestBody;
    const mode = body.mode || 'format_lrc';
    const title = String(body.title || 'Lagu').slice(0, 140);
    const artist = String(body.artist || '').slice(0, 120);
    const duration = Number.isFinite(body.duration) && (body.duration ?? 0) > 5 ? Math.round(body.duration!) : 90;
    const lyricsText = String(body.lyricsText || '').slice(0, 10000);
    const targetLanguage = String(body.targetLanguage || 'Bahasa Indonesia').slice(0, 50);

    let prompt = '';
    if (mode === 'translate') {
      prompt = [
        `Terjemahkan lirik LRC berikut ke ${targetLanguage} sambil mempertahankan timestamp [mm:ss.xx] tepat sama di setiap baris.`,
        `Kembalikan HANYA isi format LRC yang bersih tanpa komentar tambahan.`,
        ``,
        lyricsText,
      ].join('\n');
    } else if (mode === 'generate_sync') {
      prompt = [
        `Buat lirik lagu orisinal bertema puitis yang cocok dengan judul "${title}" oleh "${artist}" berdurasi sekitar ${duration} detik.`,
        `Format wajib LRC dengan timestamp [mm:ss.xx] yang tersebar merata dari [00:02.00] hingga mendekati akhir durasi (${Math.max(10, duration - 6)} detik).`,
        `Tulis dalam ${targetLanguage} dan kembalikan HANYA teks format LRC.`,
      ].join('\n');
    } else {
      prompt = [
        `Ubah teks lirik mentah berikut menjadi format LRC tersinkronisasi untuk lagu berdurasi sekitar ${duration} detik.`,
        `Bagikan timestamp [mm:ss.xx] secara wajar dan rapi. Kembalikan HANYA format LRC tanpa teks penjelasan.`,
        ``,
        lyricsText,
      ].join('\n');
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction:
        'Anda adalah editor lirik profesional. Keluarkan selalu baris lirik dengan format LRC valid: [mm:ss.xx] Teks baris.',
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    });

    const lrc = interaction.output_text?.trim() || '';
    if (!lrc) {
      res.status(502).json({ error: 'Respons lirik AI kosong. Silakan coba lagi.' });
      return;
    }

    res.json({ lrc });
  } catch (error) {
    console.error('Error /api/ai-lyrics:', error);
    const message = getErrorMessage(error);
    res.status(500).json({ error: message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Tron Player server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
