import { useEffect, useRef, useState } from 'react';
import { Phone, Send, Volume2, Loader2, Square, RotateCcw, Sparkles, Mic, MicOff } from 'lucide-react';
import type { ChatMessage, PersonaProfile } from '../data/hinglishDataset';
import { HINGLISH_TOPICS, SONG_RECOMMENDATIONS } from '../data/hinglishDataset';
import { useVoiceDictation } from '../hooks/useVoiceDictation';
import { speakWithBrowserFemaleVoice, stopBrowserSpeech } from '../utils/browserSpeech';
import { safeJsonFetch } from '../utils/safeFetch';
import { Avatar } from './Avatar';

interface VoiceOption {
  id: string;
  displayName: string;
  description: string;
}

interface ChatWorkspaceProps {
  persona: PersonaProfile;
  personas: PersonaProfile[];
  messages: ChatMessage[];
  isSending: boolean;
  chatError: string | null;
  selectedVoice: string;
  voices: VoiceOption[];
  autoPlayVoiceNotes: boolean;
  onSelectPersona: (id: PersonaProfile['id']) => void;
  onSelectVoice: (voiceId: string) => void;
  onSendMessage: (text: string) => Promise<void>;
  onResetChat: () => void;
  onStartCall: (scenario?: string) => void;
}

const QUICK_STARTERS = [
  'Bore ho raha hoon yaar, kuch interesting batao',
  'Ek romantic song suggest karo na',
  'Koi pyaari si Hinglish shayari sunao',
  'Chalo Truth or Dare khelte hain!',
  'Khana khaya? Kya banaya aaj?',
];

export function ChatWorkspace({
  persona,
  personas,
  messages,
  isSending,
  chatError,
  selectedVoice,
  voices,
  autoPlayVoiceNotes,
  onSelectPersona,
  onSelectVoice,
  onSendMessage,
  onResetChat,
  onStartCall,
}: ChatWorkspaceProps) {
  const [input, setInput] = useState('');
  const [playingMessageId, setPlayingMessageId] = useState<string | null>(null);
  const [loadingTtsId, setLoadingTtsId] = useState<string | null>(null);
  const [ttsError, setTtsError] = useState<string | null>(null);

  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ttsCacheRef = useRef<Map<string, string>>(new Map());
  const lastAutoPlayedIdRef = useRef<string | null>(
    messages[messages.length - 1]?.id ?? null
  );

  const dictation = useVoiceDictation({
    onTranscript: (text) => {
      setInput((prev) => (prev ? `${prev.trim()} ${text}` : text));
    },
  });

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isSending]);

  useEffect(() => {
    const last = messages[messages.length - 1];
    if (!last) return;
    if (last.id === lastAutoPlayedIdRef.current) return;
    lastAutoPlayedIdRef.current = last.id;

    if (autoPlayVoiceNotes && last.role === 'assistant' && last.source === 'chat') {
      handlePlayMessageAudio(last);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, autoPlayVoiceNotes]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      stopBrowserSpeech();
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isSending) return;
    setInput('');
    await onSendMessage(trimmed);
  };

  const handlePlayMessageAudio = async (msg: ChatMessage) => {
    if (playingMessageId === msg.id) {
      audioRef.current?.pause();
      audioRef.current = null;
      stopBrowserSpeech();
      setPlayingMessageId(null);
      return;
    }

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
      setPlayingMessageId(null);
    }
    stopBrowserSpeech();

    setTtsError(null);
    const cacheKey = `${selectedVoice}::${persona.id}::${msg.text}`;
    const cachedAudio = ttsCacheRef.current.get(cacheKey);

    if (cachedAudio) {
      const audio = new Audio(`data:audio/wav;base64,${cachedAudio}`);
      audioRef.current = audio;
      setPlayingMessageId(msg.id);
      audio.onended = () => {
        setPlayingMessageId(null);
        audioRef.current = null;
      };
      await audio.play().catch(() => {});
      return;
    }

    setLoadingTtsId(msg.id);

    try {
      const result = await safeJsonFetch<{ audioBase64?: string; error?: string }>('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: msg.text,
          personaId: persona.id,
          voiceName: selectedVoice,
        }),
      });

      if (!result.ok || !result.data?.audioBase64) {
        setTtsError(
          result.status === 503
            ? 'AI voice server busy (503) — playing with device female voice.'
            : 'Playing with device female voice.'
        );
        setPlayingMessageId(msg.id);
        setLoadingTtsId(null);
        await speakWithBrowserFemaleVoice(msg.text);
        setPlayingMessageId(null);
        return;
      }

      ttsCacheRef.current.set(cacheKey, result.data.audioBase64);
      const audio = new Audio(`data:audio/wav;base64,${result.data.audioBase64}`);
      audioRef.current = audio;
      setPlayingMessageId(msg.id);
      audio.onended = () => {
        setPlayingMessageId(null);
        audioRef.current = null;
      };
      audio.onerror = () => {
        setPlayingMessageId(null);
        setTtsError('Audio playback failed.');
      };
      await audio.play();
    } catch {
      setPlayingMessageId(msg.id);
      setLoadingTtsId(null);
      await speakWithBrowserFemaleVoice(msg.text);
      setPlayingMessageId(null);
    } finally {
      setLoadingTtsId(null);
    }
  };

  const featuredTopics = HINGLISH_TOPICS.slice(0, 4);
  const featuredSongs = SONG_RECOMMENDATIONS.slice(0, 3);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 pb-24 md:pb-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Main Chat Thread */}
        <section
          aria-label="Conversation thread"
          className="lg:col-span-8 bg-white border border-[#E6E8EE] rounded-2xl flex flex-col h-[calc(100vh-11rem)] md:h-[calc(100vh-7.5rem)] min-h-[520px] overflow-hidden"
        >
          {/* Chat Header */}
          <div className="px-4 sm:px-6 py-3.5 border-b border-[#E6E8EE] flex items-center justify-between gap-4 shrink-0 bg-white">
            <div className="flex items-center gap-3 min-w-0">
              <Avatar src={persona.avatarUrl} name={persona.name} sizeClass="w-11 h-11" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-[#14161B] truncate">
                    {persona.name}
                  </h2>
                  <span className="text-xs text-[#6B7280] shrink-0">· {persona.city}</span>
                </div>
                <p className="text-xs text-[#6B7280] truncate">{persona.subtitle}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onResetChat}
                title="Reset starter conversation"
                className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl text-xs font-medium text-[#525866] hover:text-[#14161B] hover:bg-[#F3F4F6] transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span className="hidden sm:inline">Reset</span>
              </button>
              <button
                type="button"
                onClick={() => onStartCall()}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#D6285B] hover:bg-[#BE1E4D] text-white text-xs sm:text-sm font-medium transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Phone className="w-4 h-4" />
                <span>Voice Call</span>
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-4 bg-[#FAFAFB]">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              const isPlaying = playingMessageId === msg.id;
              const isLoadingAudio = loadingTtsId === msg.id;

              return (
                <div
                  key={msg.id}
                  className={`flex items-end gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  {!isUser && (
                    <Avatar src={persona.avatarUrl} name={persona.name} sizeClass="w-8 h-8 mb-1" />
                  )}

                  <div
                    className={`max-w-[82%] sm:max-w-[72%] rounded-2xl px-4 py-2.5 ${
                      isUser
                        ? 'bg-[#14161B] text-white rounded-br-sm'
                        : 'bg-white border border-[#E6E8EE] text-[#14161B] rounded-bl-sm'
                    }`}
                  >
                    <p className="text-[15px] leading-relaxed whitespace-pre-wrap">{msg.text}</p>
                    <div
                      className={`mt-1.5 flex items-center justify-between gap-3 text-[11px] ${
                        isUser ? 'text-white/65' : 'text-[#6B7280]'
                      }`}
                    >
                      <span className="tabular-nums">
                        {msg.timestamp}
                        {msg.source === 'call' ? ' · Voice Call' : ''}
                      </span>

                      {!isUser && (
                        <button
                          type="button"
                          onClick={() => handlePlayMessageAudio(msg)}
                          disabled={isLoadingAudio}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#D6285B] hover:text-[#A61B44] transition-colors py-0.5 px-1 rounded cursor-pointer disabled:opacity-50"
                        >
                          {isLoadingAudio ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Loading</span>
                            </>
                          ) : isPlaying ? (
                            <>
                              <Square className="w-3 h-3 fill-current" />
                              <span>Stop</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-3.5 h-3.5" />
                              <span>Listen</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {isSending && (
              <div className="flex items-end gap-2.5 justify-start">
                <Avatar src={persona.avatarUrl} name={persona.name} sizeClass="w-8 h-8 mb-1" />
                <div className="bg-white border border-[#E6E8EE] rounded-2xl rounded-bl-sm px-4 py-3 text-sm text-[#6B7280]">
                  {persona.name} type kar rahi hai...
                </div>
              </div>
            )}

            <div ref={threadEndRef} />
          </div>

          {(chatError || ttsError || dictation.dictationError) && (
            <div className="px-4 py-2 bg-[#FEF2F2] border-t border-[#FECACA] text-xs text-[#991B1B]">
              {chatError || ttsError || dictation.dictationError}
            </div>
          )}

          {/* Quick Starters */}
          <div className="px-4 pt-2.5 pb-1.5 bg-white border-t border-[#E6E8EE] flex items-center gap-2 overflow-x-auto shrink-0">
            {QUICK_STARTERS.map((starter) => (
              <button
                key={starter}
                type="button"
                disabled={isSending}
                onClick={() => onSendMessage(starter)}
                className="px-3 py-1.5 rounded-lg bg-[#F3F4F6] hover:bg-[#EAECEF] text-xs font-medium text-[#14161B] whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50"
              >
                {starter}
              </button>
            ))}
          </div>

          {/* Composer */}
          <form
            onSubmit={handleSubmit}
            className="p-3 sm:p-4 bg-white flex items-center gap-2 shrink-0"
          >
            <button
              type="button"
              onClick={dictation.toggleRecording}
              disabled={dictation.isTranscribing}
              aria-label={dictation.isRecording ? 'Stop voice typing' : 'Voice type in Hinglish'}
              title={dictation.isRecording ? 'Tap to stop & type' : 'Bolkar type karein'}
              className={`min-h-[44px] min-w-[44px] px-3 rounded-xl border transition-colors flex items-center justify-center gap-1.5 text-xs font-medium shrink-0 cursor-pointer disabled:opacity-50 ${
                dictation.isRecording
                  ? 'bg-[#D6285B] border-[#D6285B] text-white'
                  : 'bg-[#F6F6F8] border-[#E6E8EE] text-[#14161B] hover:bg-[#EAECEF]'
              }`}
            >
              {dictation.isTranscribing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : dictation.isRecording ? (
                <>
                  <MicOff className="w-4 h-4" />
                  <span>Stop</span>
                </>
              ) : (
                <Mic className="w-4 h-4" />
              )}
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                dictation.isRecording
                  ? 'Sun rahi hoon... bolkar Stop dabayein'
                  : dictation.isTranscribing
                    ? 'Aapki awaaz type ho rahi hai...'
                    : `Hinglish mein ${persona.name} se kuch pucho...`
              }
              aria-label="Message input"
              className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-[#F6F6F8] border border-[#E6E8EE] text-[15px] text-[#14161B] placeholder:text-[#6B7280] focus:outline-none focus:border-[#D6285B]"
            />
            <button
              type="submit"
              disabled={!input.trim() || isSending}
              aria-label="Send message"
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#14161B] hover:bg-[#272A34] disabled:opacity-40 text-white text-sm font-medium transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </section>

        {/* Right Companion & Dataset Sidebar (Desktop) */}
        <aside className="hidden lg:flex lg:col-span-4 flex-col gap-5">
          {/* Switch Companion */}
          <div className="bg-white border border-[#E6E8EE] rounded-2xl p-5">
            <h3 className="text-sm font-semibold text-[#14161B] mb-3">Choose Girl Companion</h3>
            <div className="space-y-2">
              {personas.map((p) => {
                const active = p.id === persona.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectPersona(p.id)}
                    className={`w-full text-left p-2.5 rounded-xl border transition-colors flex items-center gap-3 cursor-pointer ${
                      active
                        ? 'bg-[#FDF2F5] border-[#F4C2D0]'
                        : 'bg-white border-transparent hover:bg-[#F6F6F8]'
                    }`}
                  >
                    <Avatar src={p.avatarUrl} name={p.name} sizeClass="w-10 h-10" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#14161B]">{p.name}</span>
                        <span className="text-xs text-[#6B7280]">{p.city}</span>
                      </div>
                      <p className="text-xs text-[#6B7280] truncate">{p.subtitle}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Voice Selection & Direct Call */}
          <div className="bg-white border border-[#E6E8EE] rounded-2xl p-5">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-semibold text-[#14161B]">Her Call Voice</h3>
              <span className="text-xs text-[#6B7280]">Female Preset</span>
            </div>
            <label htmlFor="sidebar-voice-select" className="sr-only">
              Select female voice
            </label>
            <select
              id="sidebar-voice-select"
              value={selectedVoice}
              onChange={(e) => onSelectVoice(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#F6F6F8] border border-[#E6E8EE] text-sm text-[#14161B] focus:outline-none focus:border-[#D6285B] mb-3"
            >
              {voices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.displayName} — {v.description}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => onStartCall()}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#D6285B] hover:bg-[#BE1E4D] text-white text-sm font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Phone className="w-4 h-4" />
              <span>Call {persona.name} Now</span>
            </button>
          </div>

          {/* Quick Hinglish Topics & Songs */}
          <div className="bg-white border border-[#E6E8EE] rounded-2xl p-5 flex-1 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-[#14161B]">Conversation Starters</h3>
                <span className="text-xs text-[#6B7280]">Tap to ask</span>
              </div>
              <div className="space-y-2 mb-5">
                {featuredTopics.map((topic) => (
                  <button
                    key={topic.id}
                    type="button"
                    onClick={() => onSendMessage(topic.userPrompt)}
                    className="w-full text-left p-2.5 rounded-xl bg-[#FAFAFB] hover:bg-[#F1F2F6] transition-colors cursor-pointer"
                  >
                    <div className="text-xs font-medium text-[#14161B]">{topic.title}</div>
                    <div className="text-xs text-[#6B7280] truncate mt-0.5">{topic.userPrompt}</div>
                  </button>
                ))}
              </div>

              <h3 className="text-sm font-semibold text-[#14161B] mb-2.5 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#D6285B]" />
                <span>Romantic Picks</span>
              </h3>
              <div className="space-y-2">
                {featuredSongs.map((song) => (
                  <button
                    key={song.id}
                    type="button"
                    onClick={() =>
                      onSendMessage(`"${song.title}" song kaisa lagta hai tumhe? Iss vibe pe baat karein?`)
                    }
                    className="w-full text-left py-1.5 px-2 rounded-lg hover:bg-[#F6F6F8] transition-colors cursor-pointer"
                  >
                    <div className="text-xs font-medium text-[#14161B]">
                      {song.title} <span className="text-[#6B7280] font-normal">· {song.mood}</span>
                    </div>
                    <div className="text-[11px] text-[#6B7280] truncate">{song.artist}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
