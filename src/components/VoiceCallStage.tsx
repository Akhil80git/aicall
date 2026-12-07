import { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Volume2,
  VolumeX,
  MessageSquare,
  Send,
  Loader2,
} from 'lucide-react';
import type { PersonaProfile } from '../data/hinglishDataset';
import { CALL_QUICK_NUDGES } from '../data/hinglishDataset';
import type { AudioInputDevice, CallMode, CallState, LiveTranscriptLine } from '../hooks/useLiveCall';
import { useVoiceDictation } from '../hooks/useVoiceDictation';
import { Avatar } from './Avatar';

interface VoiceOption {
  id: string;
  displayName: string;
  description: string;
}

interface VoiceCallStageProps {
  persona: PersonaProfile;
  callState: CallState;
  callMode: CallMode;
  statusNotice: string | null;
  errorMessage: string | null;
  isMicMuted: boolean;
  isSpeakerMuted: boolean;
  durationSeconds: number;
  inputLevel: number;
  outputLevel: number;
  transcripts: LiveTranscriptLine[];
  isAiSpeaking: boolean;
  activeScenario?: string;
  selectedVoice: string;
  voices: VoiceOption[];
  audioDevices: AudioInputDevice[];
  selectedMicId: string;
  isMicSilentWarning: boolean;
  onSelectVoice: (voiceId: string) => void;
  onSelectMic: (deviceId: string) => void;
  onStartCall: (scenario?: string, preferBackupMode?: boolean) => void;
  onEndCall: () => void;
  onToggleMicMute: () => void;
  onToggleSpeakerMute: () => void;
  onSendNudge: (text: string) => void;
  onSwitchToChat: () => void;
}

function formatCallTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function VoiceCallStage({
  persona,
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
  activeScenario,
  selectedVoice,
  voices,
  audioDevices,
  selectedMicId,
  isMicSilentWarning,
  onSelectVoice,
  onSelectMic,
  onStartCall,
  onEndCall,
  onToggleMicMute,
  onToggleSpeakerMute,
  onSendNudge,
  onSwitchToChat,
}: VoiceCallStageProps) {
  const [callTextInput, setCallTextInput] = useState('');
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  const callDictation = useVoiceDictation({
    deviceId: selectedMicId || undefined,
    onTranscript: (text) => {
      if (callState === 'connected') {
        onSendNudge(text);
      }
    },
  });

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcripts.length]);

  const activeLevel = Math.max(outputLevel, inputLevel * 0.65);
  const avatarRingScale = 1 + Math.min(0.22, activeLevel * 0.24);
  const micPercent = Math.min(100, Math.round(inputLevel * 100));

  const statusText =
    callState === 'connecting'
      ? 'Connecting call...'
      : callState === 'connected'
        ? isAiSpeaking
          ? `${persona.name} is speaking`
          : 'Listening to you'
        : callState === 'error'
          ? 'Call interrupted'
          : 'Ready to call';

  const handleCallTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = callTextInput.trim();
    if (!trimmed || callState !== 'connected') return;
    onSendNudge(trimmed);
    setCallTextInput('');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 pb-24 md:pb-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Primary Call Surface */}
        <section
          aria-label="Live voice call stage"
          className="lg:col-span-7 bg-[#14161B] text-white rounded-3xl p-6 sm:p-8 flex flex-col justify-between min-h-[540px]"
        >
          {/* Top Call Metadata */}
          <div className="flex items-center justify-between gap-4">
            <div className="text-xs text-white/70 flex items-center gap-2 flex-wrap">
              <span className="font-medium text-white">{persona.name}</span>
              <span aria-hidden="true">·</span>
              <span>{callMode === 'backup' ? 'Backup Call' : `${selectedVoice} Voice`}</span>
              <span aria-hidden="true">·</span>
              <span>{statusText}</span>
            </div>
            <div className="font-mono text-sm tabular-nums text-white/90 shrink-0">
              {formatCallTimer(durationSeconds)}
            </div>
          </div>

          {activeScenario && (
            <div className="mt-3 text-xs text-white/75 bg-white/5 rounded-xl px-3.5 py-2">
              Topic: {activeScenario}
            </div>
          )}

          {/* Center Portrait + Real Audio Level Ring */}
          <div className="my-6 flex flex-col items-center justify-center text-center">
            <div className="relative flex items-center justify-center w-36 h-36 sm:w-40 sm:h-40">
              <div
                aria-hidden="true"
                className="absolute inset-0 rounded-full border border-[#D6285B]/45 transition-transform duration-75"
                style={{
                  transform: `scale(${callState === 'connected' ? avatarRingScale : 1})`,
                  opacity: callState === 'connected' ? 0.35 + activeLevel * 0.65 : 0.2,
                }}
              />
              <Avatar src={persona.avatarUrl} name={persona.name} sizeClass="w-28 h-28 sm:w-32 sm:h-32 relative z-10" />
            </div>

            <h1 className="mt-4 text-2xl sm:text-3xl font-display font-semibold tracking-tight">
              {persona.name}
            </h1>
            <p className="mt-1 text-sm text-white/70 max-w-md">{persona.subtitle}</p>

            {/* Real Web Audio Level Bars */}
            <div className="mt-5 flex items-center justify-center gap-1.5 h-8" aria-hidden="true">
              {[0.35, 0.65, 1, 0.8, 0.5, 0.9, 0.6, 0.35].map((weight, idx) => {
                const level = callState === 'connected' ? Math.max(0.12, activeLevel * weight) : 0.12;
                return (
                  <span
                    key={idx}
                    className="w-1.5 rounded-full bg-[#D6285B] transition-transform duration-75 origin-center"
                    style={{
                      height: '28px',
                      transform: `scaleY(${level})`,
                    }}
                  />
                );
              })}
            </div>

            {/* Real-time Mic Input Signal Bar */}
            {callState === 'connected' && (
              <div className="mt-4 w-full max-w-xs space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-white/65">
                  <span>{isMicMuted ? 'Mic Muted' : 'Your Mic Signal'}</span>
                  <span className="tabular-nums font-mono">{micPercent}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-[#22C55E] transition-all duration-75"
                    style={{ width: `${micPercent}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {statusNotice && (
            <div className="mb-4 rounded-xl bg-white/10 border border-white/15 px-4 py-2.5 text-xs text-white/90 text-center">
              {statusNotice}
            </div>
          )}

          {isMicSilentWarning && callState === 'connected' && !isMicMuted && callMode === 'live' && (
            <div className="mb-4 rounded-xl bg-amber-500/15 border border-amber-400/35 px-4 py-2.5 text-xs text-amber-100 text-center">
              Mic se awaaz nahi aa rahi — check karein ki sahi mic selected hai ya device muted toh
              nahi hai. Aap side box mein Speak ya type karke bhi bol sakte ho.
            </div>
          )}

          {errorMessage && (
            <div className="mb-4 rounded-xl bg-[#7F1D1D]/60 border border-[#EF4444]/40 px-4 py-2.5 text-xs text-white text-center">
              {errorMessage}
            </div>
          )}

          {/* Voice & Mic Selectors before call starts */}
          {callState === 'idle' || callState === 'error' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-lg mx-auto">
                <div>
                  <label htmlFor="call-voice-picker" className="block text-xs text-white/70 mb-1.5">
                    Select Female Voice
                  </label>
                  <select
                    id="call-voice-picker"
                    value={selectedVoice}
                    onChange={(e) => onSelectVoice(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs sm:text-sm text-white focus:outline-none focus:border-[#D6285B]"
                  >
                    {voices.map((v) => (
                      <option key={v.id} value={v.id} className="text-[#14161B]">
                        {v.displayName} — {v.description}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="call-mic-picker" className="block text-xs text-white/70 mb-1.5">
                    Microphone Input
                  </label>
                  <select
                    id="call-mic-picker"
                    value={selectedMicId}
                    onChange={(e) => onSelectMic(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs sm:text-sm text-white focus:outline-none focus:border-[#D6285B]"
                  >
                    <option value="" className="text-[#14161B]">
                      System Default Microphone
                    </option>
                    {audioDevices.map((dev) => (
                      <option key={dev.deviceId} value={dev.deviceId} className="text-[#14161B]">
                        {dev.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-center gap-3 flex-wrap">
                <button
                  type="button"
                  onClick={() => onStartCall(activeScenario, false)}
                  className="min-h-[48px] px-6 py-3 rounded-2xl bg-[#D6285B] hover:bg-[#BE1E4D] text-white text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer"
                >
                  <Phone className="w-4 h-4" />
                  <span>Start Live Call</span>
                </button>
                <button
                  type="button"
                  onClick={() => onStartCall(activeScenario, true)}
                  className="min-h-[48px] px-5 py-3 rounded-2xl bg-white/10 hover:bg-white/15 text-white text-sm font-medium transition-colors flex items-center gap-2 cursor-pointer"
                >
                  <Mic className="w-4 h-4" />
                  <span>Backup Call (No 503)</span>
                </button>
                <button
                  type="button"
                  onClick={onSwitchToChat}
                  className="min-h-[48px] px-4 py-3 rounded-2xl bg-white/5 hover:bg-white/10 text-white/80 text-sm font-medium transition-colors flex items-center gap-2 cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Chat</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Quick Voice Call Nudges */}
              {callState === 'connected' && (
                <div className="flex items-center justify-center gap-2 flex-wrap">
                  {CALL_QUICK_NUDGES.map((nudge) => (
                    <button
                      key={nudge.label}
                      type="button"
                      onClick={() => onSendNudge(nudge.text)}
                      className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-white/90 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {nudge.label}
                    </button>
                  ))}
                </div>
              )}

              {/* Call Controls Dock */}
              <div className="flex items-center justify-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={onToggleMicMute}
                  aria-label={isMicMuted ? 'Unmute microphone' : 'Mute microphone'}
                  className={`min-h-[48px] min-w-[48px] px-4 rounded-2xl transition-colors flex items-center justify-center gap-2 text-xs font-medium cursor-pointer ${
                    isMicMuted
                      ? 'bg-white text-[#14161B]'
                      : 'bg-white/10 hover:bg-white/20 text-white'
                  }`}
                >
                  {isMicMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                  <span className="hidden sm:inline">{isMicMuted ? 'Muted' : 'Mute'}</span>
                </button>

                <button
                  type="button"
                  onClick={onEndCall}
                  aria-label="End voice call"
                  className="min-h-[52px] px-7 rounded-2xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <PhoneOff className="w-5 h-5" />
                  <span>End Call</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleSpeakerMute}
                  aria-label={isSpeakerMuted ? 'Unmute speaker' : 'Mute speaker'}
                  className={`min-h-[48px] min-w-[48px] px-4 rounded-2xl transition-colors flex items-center justify-center gap-2 text-xs font-medium cursor-pointer ${
                    isSpeakerMuted
                      ? 'bg-white text-[#14161B]'
                      : 'bg-white/10 hover:bg-white/20 text-white'
                  }`}
                >
                  {isSpeakerMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
                  <span className="hidden sm:inline">{isSpeakerMuted ? 'Silent' : 'Speaker'}</span>
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Live Hinglish Transcripts & In-Call Text Fallback */}
        <section
          aria-label="Live call captions"
          className="lg:col-span-5 bg-white border border-[#E6E8EE] rounded-3xl p-5 sm:p-6 flex flex-col h-[480px] lg:h-[600px]"
        >
          <div className="flex items-center justify-between pb-3 border-b border-[#E6E8EE] shrink-0">
            <div>
              <h2 className="text-base font-semibold text-[#14161B]">Live Hinglish Captions</h2>
              <p className="text-xs text-[#6B7280]">
                Real-time call transcript · Saved to chat when call ends
              </p>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto py-4 space-y-3">
            {transcripts.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-4">
                <p className="text-sm font-medium text-[#14161B]">
                  {callState === 'connected'
                    ? `${persona.name} is listening — boliye!`
                    : 'Call start karke Hinglish mein baat karein'}
                </p>
                <p className="text-xs text-[#6B7280] mt-1.5 max-w-xs leading-relaxed">
                  Aap jo bhi bolenge aur {persona.name} jo reply karegi, woh yahan live dikhega.
                  Neeche type karke bhi aap call ke beech mein bol sakte hain.
                </p>
              </div>
            ) : (
              transcripts.map((line) => (
                <div
                  key={line.id}
                  className={`p-3 rounded-2xl ${
                    line.role === 'user'
                      ? 'bg-[#F3F4F6] text-[#14161B] ml-6'
                      : 'bg-[#FDF2F5] text-[#14161B] mr-6'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] text-[#6B7280] mb-1">
                    <span className="font-medium text-[#14161B]">
                      {line.role === 'user' ? 'You' : persona.name}
                    </span>
                    <span className="tabular-nums">{line.timestamp}</span>
                  </div>
                  <p className="text-sm leading-relaxed">{line.text}</p>
                </div>
              ))
            )}
            <div ref={transcriptEndRef} />
          </div>

          {/* Live In-Call Text + Voice Clip Fallback */}
          {callDictation.dictationError && (
            <div className="pt-2 text-xs text-[#991B1B]">{callDictation.dictationError}</div>
          )}
          <form
            onSubmit={handleCallTextSubmit}
            className="pt-3 border-t border-[#E6E8EE] flex items-center gap-2 shrink-0"
          >
            <button
              type="button"
              disabled={callState !== 'connected' || callDictation.isTranscribing}
              onClick={callDictation.toggleRecording}
              title={
                callDictation.isRecording
                  ? 'Stop & send voice to call'
                  : 'Tap to record & send your voice'
              }
              aria-label={callDictation.isRecording ? 'Stop voice clip' : 'Record voice clip'}
              className={`min-h-[42px] px-3 rounded-xl border text-xs font-medium flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-40 transition-colors ${
                callDictation.isRecording
                  ? 'bg-[#D6285B] border-[#D6285B] text-white'
                  : 'bg-[#F6F6F8] border-[#E6E8EE] text-[#14161B] hover:bg-[#EAECEF]'
              }`}
            >
              {callDictation.isTranscribing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Mic className="w-4 h-4" />
              )}
              <span>
                {callDictation.isTranscribing
                  ? 'Sending'
                  : callDictation.isRecording
                    ? 'Send'
                    : 'Speak'}
              </span>
            </button>

            <input
              type="text"
              value={callTextInput}
              onChange={(e) => setCallTextInput(e.target.value)}
              disabled={callState !== 'connected'}
              placeholder={
                callState === 'connected'
                  ? `Type ya "Speak" dabakar bol dein...`
                  : 'Call connect hone par bol/type kar sakte hain'
              }
              className="flex-1 min-h-[42px] px-3.5 py-2 rounded-xl bg-[#F6F6F8] border border-[#E6E8EE] text-sm text-[#14161B] placeholder:text-[#6B7280] focus:outline-none focus:border-[#D6285B] disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={callState !== 'connected' || !callTextInput.trim()}
              aria-label="Send text to live call"
              className="min-h-[42px] min-w-[42px] px-3 rounded-xl bg-[#14161B] hover:bg-[#272A34] disabled:opacity-40 text-white flex items-center justify-center cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
