import { useCallback, useRef, useState } from 'react';
import { safeJsonFetch } from '../utils/safeFetch';

interface UseVoiceDictationOptions {
  onTranscript: (text: string) => void;
  deviceId?: string;
}

interface BrowserSpeechRec {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

export function useVoiceDictation({ onTranscript, deviceId }: UseVoiceDictationOptions) {
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [dictationError, setDictationError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const speechRecRef = useRef<BrowserSpeechRec | null>(null);
  const browserTranscriptRef = useRef<string>('');

  const stopRecording = useCallback(() => {
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  }, []);

  const startRecording = useCallback(async () => {
    setDictationError(null);
    chunksRef.current = [];
    browserTranscriptRef.current = '';

    // Run browser SpeechRecognition alongside MediaRecorder as an instant offline/Vercel fallback
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => BrowserSpeechRec; webkitSpeechRecognition?: new () => BrowserSpeechRec })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => BrowserSpeechRec })
        .webkitSpeechRecognition;

    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.lang = 'en-IN';
        rec.continuous = true;
        rec.interimResults = false;
        rec.onresult = (ev) => {
          for (let i = ev.resultIndex; i < ev.results.length; i++) {
            const item = ev.results[i];
            if (item.isFinal && item[0]?.transcript) {
              browserTranscriptRef.current = `${browserTranscriptRef.current} ${item[0].transcript}`.trim();
            }
          }
        };
        rec.onerror = () => {};
        rec.start();
        speechRecRef.current = rec;
      } catch {
        speechRecRef.current = null;
      }
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        },
      });
      streamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };

      recorder.onstop = async () => {
        setIsRecording(false);
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
          streamRef.current = null;
        }

        const recordedChunks = chunksRef.current;
        chunksRef.current = [];
        const fallbackText = browserTranscriptRef.current.trim();

        if (recordedChunks.length === 0) {
          if (fallbackText) onTranscript(fallbackText);
          return;
        }

        const blob = new Blob(recordedChunks, {
          type: recorder.mimeType || 'audio/webm',
        });
        if (blob.size < 400) {
          if (fallbackText) onTranscript(fallbackText);
          return;
        }

        setIsTranscribing(true);
        try {
          const audioBase64 = await blobToBase64(blob);
          const result = await safeJsonFetch<{ transcript?: string; error?: string }>(
            '/api/transcribe',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                audioBase64,
                mimeType: blob.type || 'audio/webm',
              }),
            }
          );

          if (result.ok && result.data?.transcript?.trim()) {
            onTranscript(result.data.transcript.trim());
          } else if (fallbackText) {
            onTranscript(fallbackText);
          } else if (!result.ok) {
            setDictationError(
              result.errorText || 'Awaaz clear nahi mili — thoda paas se bolkar try karein.'
            );
          } else {
            setDictationError('Awaaz clear nahi mili — thoda paas se bolkar try karein.');
          }
        } catch {
          if (fallbackText) {
            onTranscript(fallbackText);
          } else {
            setDictationError('Transcription failed.');
          }
        } finally {
          setIsTranscribing(false);
        }
      };

      recorder.start(250);
      setIsRecording(true);
    } catch (err) {
      if (speechRecRef.current) {
        try {
          speechRecRef.current.stop();
        } catch {
          // ignore
        }
        speechRecRef.current = null;
      }
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Microphone permission allow karein.'
          : 'Microphone start nahi ho paya.';
      setDictationError(msg);
      setIsRecording(false);
    }
  }, [deviceId, onTranscript]);

  const toggleRecording = useCallback(() => {
    if (isRecording) {
      stopRecording();
    } else if (!isTranscribing) {
      startRecording();
    }
  }, [isRecording, isTranscribing, startRecording, stopRecording]);

  return {
    isRecording,
    isTranscribing,
    dictationError,
    toggleRecording,
    stopRecording,
  };
}
