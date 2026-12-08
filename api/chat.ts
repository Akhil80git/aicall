import type { Request, Response } from 'express';
import { ThinkingLevel } from '@google/genai';
import type { ChatMessage } from '../src/data/hinglishDataset';
import { ai, buildDatasetContext, formatApiError, getPersona, isTransientError, withRetry } from './_gemini';

export default async function handler(req: Request, res: Response) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const {
      personaId,
      messages = [],
      userMessage,
      replyStyle = 'balanced',
    } = (req.body || {}) as {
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

    res.status(200).json({ reply });
  } catch (err) {
    console.error('Vercel /api/chat error:', err);
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
}
