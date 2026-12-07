export function stopBrowserSpeech() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

function pickFemaleIndianVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;

  const preferredPatterns = [
    /neerja/i,
    /swara/i,
    /raveena/i,
    /aditi/i,
    /kajal/i,
    /veena/i,
    /lekha/i,
    /google हिन्दी/i,
    /hindi.*female/i,
    /female/i,
    /samantha/i,
    /karen/i,
    /zira/i,
  ];

  // Prefer en-IN or hi-IN voices first
  const indianVoices = voices.filter((v) =>
    v.lang.toLowerCase().startsWith('en-in') || v.lang.toLowerCase().startsWith('hi-in')
  );

  for (const pattern of preferredPatterns) {
    const matchIndian = indianVoices.find((v) => pattern.test(v.name));
    if (matchIndian) return matchIndian;
  }
  if (indianVoices.length > 0) return indianVoices[0];

  for (const pattern of preferredPatterns) {
    const matchAny = voices.find((v) => pattern.test(v.name));
    if (matchAny) return matchAny;
  }

  return voices[0];
}

export function speakWithBrowserFemaleVoice(text: string): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      resolve();
      return;
    }

    const cleanText = text.replace(/[\u{1F300}-\u{1FAFF}]/gu, '').trim() || text;
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(cleanText);
    const voices = window.speechSynthesis.getVoices();
    const chosen = pickFemaleIndianVoice(voices);
    if (chosen) {
      utterance.voice = chosen;
      utterance.lang = chosen.lang;
    } else {
      utterance.lang = 'en-IN';
    }
    utterance.rate = 0.98;
    utterance.pitch = 1.08;

    utterance.onend = () => resolve();
    utterance.onerror = () => resolve();

    window.speechSynthesis.speak(utterance);
  });
}
