import { GoogleGenAI } from '@google/genai';
import {
  PERSONAS,
  SONG_RECOMMENDATIONS,
  SHAYARI_COLLECTION,
  type PersonaProfile,
} from '../src/data/hinglishDataset';

export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export function getPersona(personaId?: string): PersonaProfile {
  return PERSONAS.find((p) => p.id === personaId) ?? PERSONAS[0];
}

export function buildDatasetContext(): string {
  const songsText = SONG_RECOMMENDATIONS.map(
    (s) => `- "${s.title}" (${s.artist}) [${s.mood}]: ${s.hinglishNote}`
  ).join('\n');
  const shayariText = SHAYARI_COLLECTION.map(
    (sh) => `- ${sh.title}: "${sh.lines.join(' / ')}"`
  ).join('\n');

  return `\n\nReference Hinglish Favorites you can naturally weave in when asked:\nSongs:\n${songsText}\n\nShayari:\n${shayariText}`;
}

export function isTransientError(err: unknown): boolean {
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

export async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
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

export function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  let cleanMessage = raw;
  try {
    const start = raw.indexOf('{');
    if (start >= 0) {
      const parsed = JSON.parse(raw.slice(start)) as { error?: { message?: string } };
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
      message: 'Please check your GEMINI_API_KEY configuration.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'API quota limit reached. Please try again shortly.',
    };
  }
  if (isTransientError(err)) {
    return {
      status: 503,
      message: 'AI server abhi high demand mein hai. Retry ho raha hai ya Backup Mode use karein.',
    };
  }
  return { status: 500, message: cleanMessage || 'Unexpected server error' };
}
