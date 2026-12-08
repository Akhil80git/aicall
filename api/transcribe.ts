import type { Request, Response } from 'express';
import { ai, formatApiError, isTransientError, ttsAi, withRetry } from './_gemini';

export default async function handler(req: Request, res: Response) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { audioBase64, mimeType } = (req.body || {}) as {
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
    res.status(200).json({ transcript });
  } catch (err) {
    console.error('Vercel /api/transcribe error:', err);
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
}
