import { useCallback, useEffect, useRef, useState } from 'react';
import { PERSONAS, matchHinglishBankReply } from '../data/hinglishDataset';
import {
  base64Pcm16ToFloat32,
  computeRms,
  downsampleFloat32,
  float32ToPcm16Base64,
} from '../utils/audio';
import { speakWithBrowserFemaleVoice, stopBrowserSpeech } from '../utils/browserSpeech';
import { safeJsonFetch } from '../utils/safeFetch';

export type CallState = 'idle' | 'connecting' | 'connected' | 'error';
export type CallMode = 'live' | 'backup';

export interface LiveTranscriptLine {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

export interface AudioInputDevice {
  deviceId: string;
  label: string;
}

interface StartCallOptions {
  personaId: string;
  voiceName: string;
  scenario?: string;
  recentContext?: string;
  micDeviceId?: string;
  preferBackupMode?: boolean;
  onTurnFinalized?: (line: LiveTranscriptLine) => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

const WORKLET_CODE = `
class MicCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = new Float32Array(2048);
    this._offset = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (input && input[0] && input[0].length > 0) {
      const channel = input[0];
      for (let i = 0; i < channel.length; i++) {
        this._buffer[this._offset++] = channel[i];
        if (this._offset >= this._buffer.length) {
          this.port.postMessage(this._buffer.slice());
          this._offset = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('mic-capture-processor', MicCaptureProcessor);
`;

export function useLiveCall() {
  const [callState, setCallState] = useState<CallState>('idle');
  const [callMode, setCallMode] = useState<CallMode>('live');
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isSpeakerMuted, setIsSpeakerMuted] = useState(false);
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [inputLevel, setInputLevel] = useState(0);
  const [outputLevel, setOutputLevel] = useState(0);
  const [transcripts, setTranscripts] = useState<LiveTranscriptLine[]>([]);
  const [isAiSpeaking, setIsAiSpeaking] = useState(false);
  const [audioDevices, setAudioDevices] = useState<AudioInputDevice[]>([]);
  const [selectedMicId, setSelectedMicId] = useState<string>('');
  const [isMicSilentWarning, setIsMicSilentWarning] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const wsReadyRef = useRef(false);
  const callModeRef = useRef<CallMode>('live');
  const personaIdRef = useRef<string>('riya');
  const voiceNameRef = useRef<string>('Kore');
  const streamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const outputGainRef = useRef<GainNode | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const silentGainRef = useRef<GainNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const workletUrlRef = useRef<string | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const micMutedRef = useRef(false);
  const speakerMutedRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const silentFramesRef = useRef(0);
  const backupAudioRef = useRef<HTMLAudioElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const backupBusyRef = useRef(false);
  const callActiveRef = useRef(false);
  const onTurnFinalizedRef = useRef<((line: LiveTranscriptLine) => void) | undefined>(undefined);

  const refreshAudioDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const mics = devices
        .filter((d) => d.kind === 'audioinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Microphone ${idx + 1}`,
        }));
      setAudioDevices(mics);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    refreshAudioDevices();
  }, [refreshAudioDevices]);

  const appendTranscriptChunk = useCallback((role: 'user' | 'assistant', chunk: string, forceNewLine = false) => {
    const clean = chunk;
    if (!clean) return;
    setTranscripts((prev) => {
      const last = prev[prev.length - 1];
      if (!forceNewLine && last && last.role === role) {
        const needsSpace =
          last.text.length > 0 &&
          !last.text.endsWith(' ') &&
          !clean.startsWith(' ') &&
          !/^[.,!?;:']/.test(clean);
        const updated = {
          ...last,
          text: `${last.text}${needsSpace ? ' ' : ''}${clean}`.trim(),
        };
        return [...prev.slice(0, -1), updated];
      }
      return [
        ...prev,
        {
          id: `${role}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role,
          text: clean.trim(),
          timestamp: nowTimeLabel(),
        },
      ];
    });
  }, []);

  const stopPlaybackQueue = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
    if (backupAudioRef.current) {
      backupAudioRef.current.pause();
      backupAudioRef.current = null;
    }
    stopBrowserSpeech();
    setIsAiSpeaking(false);
  }, []);

  const stopRecognition = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.onend = null;
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
  }, []);

  const cleanupResources = useCallback(() => {
    callActiveRef.current = false;
    wsReadyRef.current = false;
    silentFramesRef.current = 0;
    setIsMicSilentWarning(false);
    stopRecognition();

    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    stopPlaybackQueue();

    if (workletNodeRef.current) {
      workletNodeRef.current.port.onmessage = null;
      workletNodeRef.current.disconnect();
      workletNodeRef.current = null;
    }

    if (workletUrlRef.current) {
      URL.revokeObjectURL(workletUrlRef.current);
      workletUrlRef.current = null;
    }

    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }

    if (sourceNodeRef.current) {
      sourceNodeRef.current.disconnect();
      sourceNodeRef.current = null;
    }

    if (silentGainRef.current) {
      silentGainRef.current.disconnect();
      silentGainRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }

    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }

    if (wsRef.current) {
      if (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING) {
        wsRef.current.close();
      }
      wsRef.current = null;
    }

    setInputLevel(0);
    setOutputLevel(0);
    setIsAiSpeaking(false);
  }, [stopPlaybackQueue, stopRecognition]);

  const speakBackupReply = useCallback(async (text: string) => {
    if (!callActiveRef.current || speakerMutedRef.current) return;
    setIsAiSpeaking(true);
    setOutputLevel(0.55);

    try {
      const result = await safeJsonFetch<{ audioBase64?: string }>('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          personaId: personaIdRef.current,
          voiceName: voiceNameRef.current,
        }),
      });
      if (!result.ok || !result.data?.audioBase64) {
        throw new Error('TTS unavailable');
      }

      if (!callActiveRef.current) return;
      const audio = new Audio(`data:audio/wav;base64,${result.data.audioBase64}`);
      backupAudioRef.current = audio;
      await new Promise<void>((resolve) => {
        audio.onended = () => resolve();
        audio.onerror = () => resolve();
        audio.play().catch(() => resolve());
      });
      backupAudioRef.current = null;
    } catch {
      if (callActiveRef.current) {
        await speakWithBrowserFemaleVoice(text);
      }
    } finally {
      setIsAiSpeaking(false);
      setOutputLevel(0);
    }
  }, []);

  const handleBackupTurn = useCallback(
    async (userText: string) => {
      const clean = userText.trim();
      if (!clean || backupBusyRef.current || !callActiveRef.current) return;

      backupBusyRef.current = true;
      appendTranscriptChunk('user', clean, true);

      const persona = PERSONAS.find((p) => p.id === personaIdRef.current) ?? PERSONAS[0];
      let replyText = '';

      const result = await safeJsonFetch<{ reply?: string }>('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          personaId: personaIdRef.current,
          messages: [],
          userMessage: `${clean} (Reply briefly in 1-2 natural spoken Hinglish sentences for a phone call.)`,
        }),
      });

      if (result.ok && result.data?.reply) {
        replyText = result.data.reply;
      } else {
        replyText = matchHinglishBankReply(clean, persona.name);
        setStatusNotice(
          result.status === 404
            ? 'Backup Call active — Hinglish offline reply bank + device female voice chal rahi hai.'
            : 'AI server abhi busy hai — Hinglish offline reply bank + device female voice use ho rahi hai.'
        );
      }

      if (callActiveRef.current) {
        appendTranscriptChunk('assistant', replyText, true);
        await speakBackupReply(replyText);
      }
      backupBusyRef.current = false;
    },
    [appendTranscriptChunk, speakBackupReply]
  );

  const startBackupSpeechListener = useCallback(() => {
    stopRecognition();
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionInstance; webkitSpeechRecognition?: new () => SpeechRecognitionInstance })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionInstance })
        .webkitSpeechRecognition;

    if (!SpeechRec) return;

    try {
      const rec = new SpeechRec();
      rec.lang = 'en-IN';
      rec.continuous = true;
      rec.interimResults = false;

      rec.onresult = (event) => {
        if (micMutedRef.current || backupBusyRef.current || !callActiveRef.current) return;
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          if (result.isFinal) {
            const spoken = result[0]?.transcript?.trim();
            if (spoken) {
              handleBackupTurn(spoken);
            }
          }
        }
      };

      rec.onerror = () => {
        // Ignore transient speech recognition errors; Speak button remains available
      };

      rec.onend = () => {
        if (callActiveRef.current && callModeRef.current === 'backup' && !micMutedRef.current) {
          try {
            rec.start();
          } catch {
            // ignore restart error
          }
        }
      };

      rec.start();
      recognitionRef.current = rec;
    } catch {
      // ignore if speech recognition blocked
    }
  }, [handleBackupTurn, stopRecognition]);

  const enterBackupCallMode = useCallback(
    async (notice: string, scenario?: string) => {
      // Tear down only the live WebSocket without ending the call UI
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.onerror = null;
        wsRef.current.onmessage = null;
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
      wsReadyRef.current = false;
      callActiveRef.current = true;
      callModeRef.current = 'backup';
      setCallMode('backup');
      setErrorMessage(null);
      setStatusNotice(notice);
      setCallState('connected');

      if (!timerRef.current) {
        timerRef.current = window.setInterval(() => {
          setDurationSeconds((s) => s + 1);
        }, 1000);
      }

      startBackupSpeechListener();

      const persona = PERSONAS.find((p) => p.id === personaIdRef.current) ?? PERSONAS[0];
      const greeting = scenario
        ? `Hii! Main ${persona.name} bol rahi hoon — chalo ${scenario} pe baat karte hain!`
        : persona.greetingPrompt;
      appendTranscriptChunk('assistant', greeting, true);
      await speakBackupReply(greeting);
    },
    [appendTranscriptChunk, speakBackupReply, startBackupSpeechListener]
  );

  const endCall = useCallback(() => {
    setTranscripts((current) => {
      if (onTurnFinalizedRef.current) {
        for (const item of current) {
          onTurnFinalizedRef.current(item);
        }
      }
      return current;
    });
    cleanupResources();
    setCallState('idle');
    setStatusNotice(null);
  }, [cleanupResources]);

  const playAudioChunk = useCallback((base64Data: string) => {
    const ctx = outputCtxRef.current;
    const gain = outputGainRef.current;
    if (!ctx || !gain) return;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const float32 = base64Pcm16ToFloat32(base64Data);
    if (float32.length === 0) return;

    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(gain);

    const startTime = Math.max(ctx.currentTime + 0.02, nextStartTimeRef.current);
    source.start(startTime);
    nextStartTimeRef.current = startTime + buffer.duration;

    activeSourcesRef.current.add(source);
    setIsAiSpeaking(true);

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        setIsAiSpeaking(false);
      }
    };
  }, []);

  const startCall = useCallback(
    async ({
      personaId,
      voiceName,
      scenario,
      recentContext,
      micDeviceId,
      preferBackupMode,
      onTurnFinalized,
    }: StartCallOptions) => {
      cleanupResources();
      onTurnFinalizedRef.current = onTurnFinalized;
      personaIdRef.current = personaId;
      voiceNameRef.current = voiceName;
      setErrorMessage(null);
      setStatusNotice(null);
      setTranscripts([]);
      setDurationSeconds(0);
      setIsMicMuted(false);
      setIsSpeakerMuted(false);
      setIsMicSilentWarning(false);
      micMutedRef.current = false;
      speakerMutedRef.current = false;
      wsReadyRef.current = false;
      callActiveRef.current = true;
      callModeRef.current = preferBackupMode ? 'backup' : 'live';
      setCallMode(preferBackupMode ? 'backup' : 'live');
      setCallState('connecting');

      if (preferBackupMode) {
        await enterBackupCallMode(
          'Backup Voice Call mode active — 503 high demand se bachne ke liye.',
          scenario
        );
        return;
      }

      try {
        const inputCtx = new AudioContext();
        inputCtxRef.current = inputCtx;
        await inputCtx.resume();

        const outputCtx = new AudioContext({ sampleRate: 24000 });
        outputCtxRef.current = outputCtx;
        await outputCtx.resume();
        nextStartTimeRef.current = outputCtx.currentTime;

        const outputGain = outputCtx.createGain();
        outputGain.gain.value = 1;
        outputGainRef.current = outputGain;

        const analyser = outputCtx.createAnalyser();
        analyser.fftSize = 256;
        outputAnalyserRef.current = analyser;

        outputGain.connect(analyser);
        analyser.connect(outputCtx.destination);

        const activeDeviceId = micDeviceId ?? selectedMicId;
        const audioConstraints: MediaTrackConstraints = {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          ...(activeDeviceId ? { deviceId: { exact: activeDeviceId } } : {}),
        };

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraints,
        });
        streamRef.current = stream;

        await inputCtx.resume();
        await outputCtx.resume();
        refreshAudioDevices();

        const micTrack = stream.getAudioTracks()[0];
        if (micTrack) {
          micTrack.enabled = true;
          micTrack.onended = () => {
            setIsMicSilentWarning(true);
          };
        }

        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const params = new URLSearchParams({
          personaId,
          voiceName,
        });
        if (scenario) params.set('scenario', scenario);
        if (recentContext) params.set('recentContext', recentContext);

        const ws = new WebSocket(`${protocol}//${window.location.host}/live?${params.toString()}`);
        wsRef.current = ws;

        const handleAudioFrame = (raw: Float32Array) => {
          const resampled = downsampleFloat32(raw, inputCtx.sampleRate, 16000);
          const rms = computeRms(resampled);

          if (micMutedRef.current) {
            setInputLevel(0);
            silentFramesRef.current = 0;
            setIsMicSilentWarning(false);
            return;
          }

          setInputLevel(rms);

          if (rms < 0.002) {
            silentFramesRef.current += 1;
            if (silentFramesRef.current > 110) {
              setIsMicSilentWarning(true);
            }
          } else {
            silentFramesRef.current = 0;
            setIsMicSilentWarning(false);
          }

          if (
            callModeRef.current === 'live' &&
            wsReadyRef.current &&
            ws.readyState === WebSocket.OPEN
          ) {
            const base64 = float32ToPcm16Base64(resampled);
            ws.send(JSON.stringify({ type: 'audio', data: base64 }));
          }
        };

        const source = inputCtx.createMediaStreamSource(stream);
        sourceNodeRef.current = source;

        const silentGain = inputCtx.createGain();
        silentGain.gain.value = 0;
        silentGainRef.current = silentGain;

        let usedWorklet = false;
        if (inputCtx.audioWorklet) {
          try {
            const blob = new Blob([WORKLET_CODE], { type: 'application/javascript' });
            const url = URL.createObjectURL(blob);
            workletUrlRef.current = url;
            await inputCtx.audioWorklet.addModule(url);

            const workletNode = new AudioWorkletNode(inputCtx, 'mic-capture-processor');
            workletNodeRef.current = workletNode;
            workletNode.port.onmessage = (e: MessageEvent<Float32Array>) => {
              if (e.data) {
                handleAudioFrame(e.data);
              }
            };

            source.connect(workletNode);
            workletNode.connect(silentGain);
            silentGain.connect(inputCtx.destination);
            usedWorklet = true;
          } catch {
            usedWorklet = false;
          }
        }

        if (!usedWorklet) {
          const processor = inputCtx.createScriptProcessor(2048, 1, 1);
          processorRef.current = processor;
          source.connect(processor);
          processor.connect(silentGain);
          silentGain.connect(inputCtx.destination);
          processor.onaudioprocess = (event) => {
            handleAudioFrame(event.inputBuffer.getChannelData(0));
          };
        }

        ws.onopen = () => {
          const freqData = new Uint8Array(analyser.frequencyBinCount);
          const tickMeter = () => {
            if (outputAnalyserRef.current && callModeRef.current === 'live') {
              outputAnalyserRef.current.getByteTimeDomainData(freqData);
              let sum = 0;
              for (let i = 0; i < freqData.length; i++) {
                const v = (freqData[i] - 128) / 128;
                sum += v * v;
              }
              setOutputLevel(Math.min(1, Math.sqrt(sum / freqData.length) * 3.5));
            }
            rafRef.current = requestAnimationFrame(tickMeter);
          };
          rafRef.current = requestAnimationFrame(tickMeter);
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data as string) as {
              type: string;
              code?: number;
              data?: string;
              text?: string;
              message?: string;
              reason?: string;
            };

            if (msg.type === 'ready') {
              wsReadyRef.current = true;
              inputCtx.resume().catch(() => {});
              outputCtx.resume().catch(() => {});
              setCallState('connected');
              if (!timerRef.current) {
                timerRef.current = window.setInterval(() => {
                  setDurationSeconds((s) => s + 1);
                }, 1000);
              }
            } else if (msg.type === 'audio' && msg.data) {
              playAudioChunk(msg.data);
            } else if (msg.type === 'interrupted') {
              stopPlaybackQueue();
            } else if (msg.type === 'inputTranscript' && msg.text) {
              appendTranscriptChunk('user', msg.text);
            } else if (msg.type === 'outputTranscript' && msg.text) {
              appendTranscriptChunk('assistant', msg.text);
            } else if (msg.type === 'error') {
              const isBusy =
                msg.code === 503 ||
                (msg.message &&
                  (msg.message.includes('503') ||
                    msg.message.toLowerCase().includes('busy') ||
                    msg.message.toLowerCase().includes('demand')));

              if (isBusy) {
                enterBackupCallMode(
                  'Live AI server abhi high demand mein hai (503) — Backup Voice Call active hai.',
                  scenario
                );
                return;
              }

              setErrorMessage(msg.message || 'Voice call error.');
              setCallState('error');
              cleanupResources();
            } else if (msg.type === 'closed') {
              if (callModeRef.current === 'backup') return;
              if (msg.reason && msg.reason.toLowerCase().includes('unavailable')) {
                enterBackupCallMode(
                  'Live AI server temporary busy tha — Backup Voice Call active hai.',
                  scenario
                );
                return;
              }
              if (msg.reason) {
                setErrorMessage(`Call ended: ${msg.reason}`);
              }
              cleanupResources();
              setCallState((prev) => (prev === 'error' ? 'error' : 'idle'));
            }
          } catch {
            // ignore
          }
        };

        ws.onerror = () => {
          if (callModeRef.current === 'backup') return;
          enterBackupCallMode(
            'Live server connection busy tha — Backup Voice Call active hai.',
            scenario
          );
        };

        ws.onclose = () => {
          if (callModeRef.current === 'backup') return;
          setCallState((prev) => {
            if (prev === 'connecting') {
              enterBackupCallMode(
                'Live server abhi busy hai — Backup Voice Call active hai.',
                scenario
              );
              return 'connected';
            }
            return prev === 'error' ? 'error' : 'idle';
          });
        };
      } catch (err) {
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'Microphone permission blocked. Browser ke address bar mein mic allow karein.'
            : err instanceof Error && err.name === 'NotFoundError'
              ? 'Koi microphone detect nahi hua. Headset ya mic connect karke try karein.'
              : err instanceof Error
                ? err.message
                : 'Unable to start microphone.';
        setErrorMessage(msg);
        setCallState('error');
        cleanupResources();
      }
    },
    [
      appendTranscriptChunk,
      cleanupResources,
      enterBackupCallMode,
      playAudioChunk,
      refreshAudioDevices,
      selectedMicId,
      stopPlaybackQueue,
    ]
  );

  const toggleMicMute = useCallback(() => {
    setIsMicMuted((prev) => {
      const next = !prev;
      micMutedRef.current = next;
      if (streamRef.current) {
        streamRef.current.getAudioTracks().forEach((track) => {
          track.enabled = !next;
        });
      }
      return next;
    });
  }, []);

  const toggleSpeakerMute = useCallback(() => {
    setIsSpeakerMuted((prev) => {
      const next = !prev;
      speakerMutedRef.current = next;
      if (outputGainRef.current) {
        outputGainRef.current.gain.value = next ? 0 : 1;
      }
      if (next) {
        stopBrowserSpeech();
        if (backupAudioRef.current) {
          backupAudioRef.current.pause();
        }
      }
      return next;
    });
  }, []);

  const sendCallNudge = useCallback(
    (text: string) => {
      if (callModeRef.current === 'backup') {
        handleBackupTurn(text);
        return;
      }
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && wsReadyRef.current) {
        wsRef.current.send(JSON.stringify({ type: 'text', text }));
        appendTranscriptChunk('user', text);
      }
    },
    [appendTranscriptChunk, handleBackupTurn]
  );

  useEffect(() => {
    return () => {
      cleanupResources();
    };
  }, [cleanupResources]);

  return {
    callState,
    callMode,
    statusNotice,
    errorMessage,
    isMicMuted,
    isSpeakerMuted,
    durationSeconds,
    inputLevel,
    outputLevel,
    transcripts,
    isAiSpeaking,
    audioDevices,
    selectedMicId,
    setSelectedMicId,
    isMicSilentWarning,
    refreshAudioDevices,
    startCall,
    endCall,
    toggleMicMute,
    toggleSpeakerMute,
    sendCallNudge,
  };
}
