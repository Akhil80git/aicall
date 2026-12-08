import type { Request, Response } from 'express';
import { ttsAi } from './_gemini';

const FALLBACK_FEMALE_VOICES = [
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

export default async function handler(_req: Request, res: Response) {
  try {
    const [{ voices: regionalVoices = [] }, { voices: studioVoices = [] }] = await Promise.all([
      ttsAi.voices.list({
        type: ['prebuilt'],
        gender: ['female'],
        language_code: ['hi-IN', 'en-IN'],
        page_size: 40,
      }),
      ttsAi.voices.list({
        type: ['prebuilt'],
        gender: ['female'],
        language_code: ['en-US'],
        page_size: 40,
      }),
    ]);

    const flagshipIds = new Set(['kore', 'zephyr', 'aoede', 'achernar', 'leda', 'autonoe', 'callirrhoe']);
    const combined = [...regionalVoices, ...studioVoices];
    const seen = new Set<string>();
    const mapped = [...FALLBACK_FEMALE_VOICES];
    for (const base of FALLBACK_FEMALE_VOICES) {
      seen.add(base.id.toLowerCase());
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
      });
      if (mapped.length >= 16) break;
    }

    res.status(200).json({ voices: mapped });
  } catch {
    res.status(200).json({ voices: FALLBACK_FEMALE_VOICES });
  }
}
