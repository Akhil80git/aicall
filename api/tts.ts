import type { Request, Response } from 'express';
import { formatApiError, getPersona, isTransientError, ttsAi, withRetry } from './_gemini';

export default async function handler(req: Request, res: Response) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { text, personaId, voiceName } = (req.body || {}) as {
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

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      return res.status(502).json({ error: 'No audio returned from speech model.' });
    }

    res.status(200).json({ audioBase64: base64Audio, mimeType: 'audio/wav' });
  } catch (err) {
    console.error('Vercel /api/tts error:', err);
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
}
