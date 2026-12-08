import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, LiveServerMessage, Modality, ThinkingLevel } from '@google/genai';
import {
  PERSONAS,
  SONG_RECOMMENDATIONS,
  SHAYARI_COLLECTION,
  type ChatMessage,
  type PersonaProfile,
} from './src/data/hinglishDataset.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

// Module-scope Gemini clients
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

interface VoiceSummary {
  id: string;
  displayName: string;
  description: string;
  gender: string;
  accent?: string;
}

const FALLBACK_FEMALE_VOICES: VoiceSummary[] = [
  {
    id: 'Kore',
    displayName: 'Kore',
    description: 'Warm, expressive and natural female voice',
    gender: 'female',
  },
  {
    id: 'Zephyr',
    displayName: 'Zephyr',
    description: 'Bright, friendly and upbeat female voice',
    gender: 'female',
  },
];

let cachedFemaleVoices: VoiceSummary[] | null = null;

function getPersona(personaId?: string): PersonaProfile {
  return PERSONAS.find((p) => p.id === personaId) ?? PERSONAS[0];
}

function buildDatasetContext(): string {
  const songsText = SONG_RECOMMENDATIONS.map(
    (s) => `- "${s.title}" (${s.artist}) [${s.mood}]: ${s.hinglishNote}`
  ).join('\n');
  const shayariText = SHAYARI_COLLECTION.map(
    (sh) => `- ${sh.title}: "${sh.lines.join(' / ')}"`
  ).join('\n');

  return `\n\nReference Hinglish Favorites you can naturally weave in when asked:\nSongs:\n${songsText}\n\nShayari:\n${shayariText}`;
}

const ttsCache = new Map<string, string>();
const MAX_TTS_CACHE = 250;

function isTransientError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('high demand') ||
    raw.includes('DEADLINE_EXCEEDED') ||
    raw.includes('ECONNRESET') ||
    raw.includes('500')
  );
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!isTransientError(err) || attempt === maxAttempts) {
        throw err;
      }
      const delayMs = attempt === 1 ? 450 : attempt === 2 ? 1100 : 2200;
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw lastErr;
}

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);

  // Extract clean inner message if SDK returned JSON string
  let cleanMessage = raw;
  try {
    const start = raw.indexOf('{');
    if (start >= 0) {
      const parsed = JSON.parse(raw.slice(start)) as { error?: { message?: string; code?: number } };
      if (parsed?.error?.message) {
        cleanMessage = parsed.error.message;
      }
    }
  } catch {
    // keep raw
  }

  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message: 'Please check your GEMINI_API_KEY in the Settings > Secrets panel.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'API quota limit reached. Please try again shortly or check Settings > Secrets.',
    };
  }
  if (isTransientError(err)) {
    return {
      status: 503,
      message: 'AI server abhi thoda busy hai (high demand). Retry ho raha hai ya Backup Mode use karein.',
    };
  }
  return { status: 500, message: cleanMessage || 'Unexpected server error' };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/voices', async (_req, res) => {
    if (cachedFemaleVoices) {
      return res.json({ voices: cachedFemaleVoices });
    }
    try {
      const [{ voices: regionalVoices = [] }, { voices: studioVoices = [] }] = await Promise.all([
        liveAi.voices.list({
          type: ['prebuilt'],
          gender: ['female'],
          language_code: ['hi-IN', 'en-IN'],
          page_size: 40,
        }),
        liveAi.voices.list({
          type: ['prebuilt'],
          gender: ['female'],
          language_code: ['en-US'],
          page_size: 40,
        }),
      ]);

      const flagshipIds = new Set(['kore', 'zephyr', 'aoede', 'achernar', 'leda', 'autonoe', 'callirrhoe']);
      const combined = [...regionalVoices, ...studioVoices];
      const seen = new Set<string>();
      const mapped: VoiceSummary[] = [];

      // Always keep our primary defaults at the top
      for (const base of FALLBACK_FEMALE_VOICES) {
        seen.add(base.id.toLowerCase());
        mapped.push(base);
      }

      for (const v of combined) {
        if (!v.id) continue;
        const lower = (v.id as string).toLowerCase();
        if (seen.has(lower)) continue;
        const lang = (v.language_code as string) || '';
        const isIndian = lang === 'hi-IN' || lang === 'en-IN';
        if (!isIndian && !flagshipIds.has(lower)) continue;

        seen.add(lower);
        mapped.push({
          id: v.id as string,
          displayName: (v.display_name as string) || (v.id as string),
          description: (v.description as string) || 'Natural female voice',
          gender: (v.gender as string) || 'female',
          accent: (v.accent as string) || undefined,
        });
        if (mapped.length >= 16) break;
      }

      cachedFemaleVoices = mapped;
      res.json({ voices: cachedFemaleVoices });
    } catch (err) {
      console.warn('Could not list voices dynamically, using fallback presets:', err);
      res.json({ voices: FALLBACK_FEMALE_VOICES });
    }
  });

  app.post('/api/chat', async (req, res) => {
    try {
      const {
        personaId,
        messages = [],
        userMessage,
        replyStyle = 'balanced',
      } = req.body as {
        personaId?: string;
        messages?: ChatMessage[];
        userMessage?: string;
        replyStyle?: 'short' | 'balanced' | 'detailed';
      };

      if (!userMessage || typeof userMessage !== 'string' || !userMessage.trim()) {
        return res.status(400).json({ error: 'Message text is required.' });
      }

      const styleNote =
        replyStyle === 'short'
          ? '\n\nKeep your reply super short and crisp (1 sentence).'
          : replyStyle === 'detailed'
            ? '\n\nReply warmly and expressively (3-5 sentences, adding playful follow-ups or a touch of shayari/music when fitting).'
            : '';

      const persona = getPersona(personaId);
      const recentHistory = messages.slice(-24).map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.text }],
      }));

      const contents = [
        ...recentHistory,
        { role: 'user', parts: [{ text: userMessage.trim() }] },
      ];

      let response;
      try {
        response = await withRetry(() =>
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents,
            config: {
              systemInstruction: `${persona.systemInstruction}${styleNote}${buildDatasetContext()}`,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          })
        );
      } catch (primaryErr) {
        if (!isTransientError(primaryErr)) throw primaryErr;
        response = await withRetry(
          () =>
            ai.models.generateContent({
              model: 'gemini-3.1-flash-lite',
              contents,
              config: {
                systemInstruction: `${persona.systemInstruction}${styleNote}${buildDatasetContext()}`,
              },
            }),
          2
        );
      }

      const reply = response.text?.trim();
      if (!reply) {
        return res.status(502).json({ error: 'Empty response from Gemini.' });
      }

      res.json({ reply });
    } catch (err) {
      console.error('Chat API error:', err);
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/tts', async (req, res) => {
    try {
      const { text, personaId, voiceName } = req.body as {
        text?: string;
        personaId?: string;
        voiceName?: string;
      };

      if (!text || typeof text !== 'string' || !text.trim()) {
        return res.status(400).json({ error: 'Text is required for speech generation.' });
      }

      const persona = getPersona(personaId);
      const selectedVoice = voiceName || persona.defaultVoiceName || 'Kore';
      const cleanedText = text.replace(/[\u{1F300}-\u{1FAFF}]/gu, '').trim() || text;
      const cacheKey = `${selectedVoice}::${persona.id}::${cleanedText}`;

      const cached = ttsCache.get(cacheKey);
      if (cached) {
        return res.json({ audioBase64: cached, mimeType: 'audio/wav', cached: true });
      }

      const runTts = (model: string) =>
        ttsAi.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: cleanedText,
                  speechMetadata: {
                    style: persona.ttsStyle,
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: selectedVoice },
              },
            },
          },
        });

      let response;
      try {
        response = await withRetry(() => runTts('gemini-3.8-flash-lite-tts'));
      } catch (primaryErr) {
        if (!isTransientError(primaryErr)) throw primaryErr;
        response = await withRetry(() => runTts('gemini-3.8-flash-tts'), 2);
      }

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

      if (!base64Audio) {
        return res.status(502).json({ error: 'No audio returned from speech model.' });
      }

      if (ttsCache.size >= MAX_TTS_CACHE) {
        const oldestKey = ttsCache.keys().next().value;
        if (oldestKey) ttsCache.delete(oldestKey);
      }
      ttsCache.set(cacheKey, base64Audio);

      res.json({ audioBase64: base64Audio, mimeType: 'audio/wav' });
    } catch (err) {
      console.error('TTS API error:', err);
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/transcribe', async (req, res) => {
    try {
      const { audioBase64, mimeType } = req.body as {
        audioBase64?: string;
        mimeType?: string;
      };

      if (!audioBase64 || typeof audioBase64 !== 'string') {
        return res.status(400).json({ error: 'Audio data is required.' });
      }

      const cleanMime = (mimeType || 'audio/webm').split(';')[0].trim();
      const transcribePrompt =
        'Transcribe the spoken audio accurately in natural Roman Hinglish (Hindi + English using Latin letters, e.g., "Hii kya kar rahi ho"). Return only the exact spoken words, nothing else. If silence or unintelligible, return empty string.';

      let response;
      try {
        response = await withRetry(() =>
          ttsAi.models.generateContent({
            model: 'gemini-3.5-transcribe',
            contents: {
              parts: [
                { inlineData: { mimeType: cleanMime, data: audioBase64 } },
                { text: transcribePrompt },
              ],
            },
          })
        );
      } catch (primaryErr) {
        if (!isTransientError(primaryErr)) throw primaryErr;
        response = await withRetry(
          () =>
            ai.models.generateContent({
              model: 'gemini-4-hydrogen',
              contents: {
                parts: [
                  { inlineData: { mimeType: cleanMime, data: audioBase64 } },
                  { text: transcribePrompt },
                ],
              },
            }),
          2
        );
      }

      const transcript = (response.text ?? '').trim();
      res.json({ transcript });
    } catch (err) {
      console.error('Transcribe API error:', err);
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/live' });

  wss.on('connection', async (clientWs: WebSocket, req) => {
    const reqUrl = new URL(req.url || '/live', `http://${req.headers.host || 'localhost'}`);
    const personaId = reqUrl.searchParams.get('personaId') || 'riya';
    const voiceNameParam = reqUrl.searchParams.get('voiceName');
    const scenario = reqUrl.searchParams.get('scenario') || '';
    const recentSummary = reqUrl.searchParams.get('recentContext') || '';

    const persona = getPersona(personaId);
    const selectedVoice = voiceNameParam || persona.defaultVoiceName || 'Kore';

    const liveSystemInstruction = `${persona.systemInstruction}${buildDatasetContext()}

VOICE CALL INSTRUCTIONS:
- You are currently on a live real-time phone call with the user.
- You are a young Indian woman (${persona.name}). Speak in natural, expressive, warm Hinglish.
- Keep each spoken turn concise (1 to 3 short sentences) so the call feels responsive, human, and natural.
- React naturally to pauses, laughter, teasing, or interruptions.
${scenario ? `- Active Call Scenario: ${scenario}` : ''}
${recentSummary ? `- Recent chat context before this call:\n${recentSummary}` : ''}`;

    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let closed = false;
    const pendingMessages: Array<{ audioBase64?: string; text?: string }> = [];

    const safeSend = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    clientWs.on('message', (raw) => {
      if (closed) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          audio?: string;
          data?: string;
          text?: string;
        };

        const audioBase64 = msg.audio || msg.data;
        if (audioBase64) {
          if (!session) {
            if (pendingMessages.length < 25) {
              pendingMessages.push({ audioBase64 });
            }
            return;
          }
          session.sendRealtimeInput({
            audio: { data: audioBase64, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.type === 'text' && msg.text) {
          if (!session) {
            pendingMessages.push({ text: msg.text });
            return;
          }
          session.sendRealtimeInput({ text: msg.text });
        }
      } catch (err) {
        console.warn('Invalid WS message from client:', err);
      }
    });

    clientWs.on('close', () => {
      closed = true;
      try {
        session?.close();
      } catch {
        // ignore close errors
      }
      session = null;
    });

    try {
      session = await withRetry(
        () =>
          liveAi.live.connect({
            model: 'gemini-4-live',
            config: {
              responseModalities: [Modality.AUDIO],
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: selectedVoice },
                },
              },
              systemInstruction: liveSystemInstruction,
            },
            callbacks: {
              onmessage: (message: LiveServerMessage) => {
                const content = message.serverContent;
                if (!content) return;

                if (content.interrupted) {
                  safeSend({ type: 'interrupted' });
                }

                if (content.inputTranscription?.text) {
                  safeSend({ type: 'inputTranscript', text: content.inputTranscription.text });
                }

                if (content.outputTranscription?.text) {
                  safeSend({ type: 'outputTranscript', text: content.outputTranscription.text });
                }

                for (const part of content.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    safeSend({ type: 'audio', data: part.inlineData.data });
                  }
                }

                if (content.turnComplete) {
                  safeSend({ type: 'turnComplete' });
                }
              },
              onerror: (err) => {
                console.error('Gemini Live session error:', err);
                safeSend({
                  type: 'error',
                  code: 503,
                  message: 'Live voice server abhi busy hai.',
                });
              },
              onclose: (ev) => {
                if (!closed) {
                  const reason = (ev as { reason?: string } | undefined)?.reason;
                  if (reason) {
                    console.warn('Gemini Live closed:', reason);
                  }
                  safeSend({ type: 'closed', reason });
                }
              },
            },
          }),
        2
      );

      if (closed) {
        session.close();
        return;
      }

      safeSend({ type: 'ready', personaName: persona.name, voiceName: selectedVoice });

      // Flush any early audio/text packets received during setup
      while (pendingMessages.length > 0) {
        const queued = pendingMessages.shift();
        if (queued?.audioBase64) {
          session.sendRealtimeInput({
            audio: { data: queued.audioBase64, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (queued?.text) {
          session.sendRealtimeInput({ text: queued.text });
        }
      }

      // Trigger a warm opening Hinglish greeting on connect
      const openingCue = scenario
        ? `User just started a voice call with scenario: "${scenario}". Pick up the call cheerfully and greet them in 1-2 short Hinglish sentences.`
        : `User just called you! Pick up the phone cheerfully in character as ${persona.name} and say a warm 1-2 sentence Hinglish hello (e.g. "${persona.greetingPrompt}").`;

      session.sendRealtimeInput({ text: openingCue });
    } catch (err) {
      console.error('Failed to connect Gemini Live:', err);
      const formatted = formatApiError(err);
      safeSend({ type: 'error', code: formatted.status, message: formatted.message });
      clientWs.close();
      return;
    }
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`BaatCheet server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
