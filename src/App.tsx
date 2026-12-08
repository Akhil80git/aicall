import { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, MessageSquare, Phone, PhoneOff, Settings, Users } from 'lucide-react';
import {
  PERSONAS,
  matchHinglishBankReply,
  type ChatMessage,
  type PersonaProfile,
} from './data/hinglishDataset';
import { useLiveCall, type LiveTranscriptLine } from './hooks/useLiveCall';
import { safeJsonFetch } from './utils/safeFetch';
import { ChatWorkspace } from './components/ChatWorkspace';
import { VoiceCallStage } from './components/VoiceCallStage';
import { TopicsLibrary } from './components/TopicsLibrary';
import { CompanionsDirectory } from './components/CompanionsDirectory';
import { SettingsPanel, type AppSettings } from './components/SettingsPanel';

type ActiveTab = 'chat' | 'call' | 'topics' | 'companions' | 'settings';

interface VoiceOption {
  id: string;
  displayName: string;
  description: string;
}

const STORAGE_KEY_THREADS = 'baatcheet_threads_v1';
const STORAGE_KEY_SETTINGS = 'baatcheet_settings_v1';

const DEFAULT_SETTINGS: AppSettings = {
  autoPlayVoiceNotes: false,
  defaultCallMode: 'live',
  replyStyle: 'balanced',
};

function getInitialSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SETTINGS);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      autoPlayVoiceNotes: Boolean(parsed.autoPlayVoiceNotes),
      defaultCallMode: parsed.defaultCallMode === 'backup' ? 'backup' : 'live',
      replyStyle:
        parsed.replyStyle === 'short' || parsed.replyStyle === 'detailed'
          ? parsed.replyStyle
          : 'balanced',
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

const DEFAULT_VOICES: VoiceOption[] = [
  { id: 'Kore', displayName: 'Kore', description: 'Warm, expressive female voice' },
  { id: 'Zephyr', displayName: 'Zephyr', description: 'Bright, friendly female voice' },
];

function getInitialThreads(): Record<PersonaProfile['id'], ChatMessage[]> {
  const defaults: Record<PersonaProfile['id'], ChatMessage[]> = {
    riya: PERSONAS[0].starterMessages,
    meera: PERSONAS[1].starterMessages,
    kavya: PERSONAS[2].starterMessages,
  };

  try {
    const raw = localStorage.getItem(STORAGE_KEY_THREADS);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<Record<PersonaProfile['id'], ChatMessage[]>>;
    return {
      riya: Array.isArray(parsed.riya) && parsed.riya.length > 0 ? parsed.riya : defaults.riya,
      meera: Array.isArray(parsed.meera) && parsed.meera.length > 0 ? parsed.meera : defaults.meera,
      kavya: Array.isArray(parsed.kavya) && parsed.kavya.length > 0 ? parsed.kavya : defaults.kavya,
    };
  } catch {
    return defaults;
  }
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('chat');
  const [activePersonaId, setActivePersonaId] = useState<PersonaProfile['id']>('riya');
  const [threads, setThreads] = useState<Record<PersonaProfile['id'], ChatMessage[]>>(getInitialThreads);
  const [settings, setSettings] = useState<AppSettings>(getInitialSettings);
  const [isSending, setIsSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [voices, setVoices] = useState<VoiceOption[]>(DEFAULT_VOICES);
  const [selectedVoices, setSelectedVoices] = useState<Record<PersonaProfile['id'], string>>({
    riya: 'Kore',
    meera: 'Zephyr',
    kavya: 'Kore',
  });
  const [activeCallScenario, setActiveCallScenario] = useState<string | undefined>(undefined);

  const liveCall = useLiveCall();

  const activePersona = useMemo(
    () => PERSONAS.find((p) => p.id === activePersonaId) ?? PERSONAS[0],
    [activePersonaId]
  );

  const currentMessages = threads[activePersonaId];
  const currentVoice = selectedVoices[activePersonaId] || activePersona.defaultVoiceName;

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_THREADS, JSON.stringify(threads));
    } catch {
      // ignore storage quota issues
    }
  }, [threads]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  useEffect(() => {
    let mounted = true;
    safeJsonFetch<{ voices?: VoiceOption[] }>('/api/voices').then((result) => {
      if (mounted && result.ok && result.data?.voices && result.data.voices.length > 0) {
        setVoices(result.data.voices);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const handleSelectVoice = useCallback(
    (voiceId: string) => {
      setSelectedVoices((prev) => ({
        ...prev,
        [activePersonaId]: voiceId,
      }));
    },
    [activePersonaId]
  );

  const handleSendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      setChatError(null);

      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: trimmed,
        timestamp: nowTimeLabel(),
        source: 'chat',
      };

      const historySnapshot = threads[activePersonaId];
      setThreads((prev) => ({
        ...prev,
        [activePersonaId]: [...prev[activePersonaId], userMsg],
      }));
      setIsSending(true);

      try {
        const result = await safeJsonFetch<{ reply?: string; error?: string }>('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            personaId: activePersonaId,
            messages: historySnapshot,
            userMessage: trimmed,
            replyStyle: settings.replyStyle,
          }),
        });

        let replyText = result.data?.reply;
        if (!result.ok || !replyText) {
          replyText = matchHinglishBankReply(trimmed, activePersona.name);
          setChatError(
            result.status === 503
              ? 'AI server abhi high demand mein hai (503) — Hinglish offline reply bank active hai.'
              : 'Live AI backend unreachable — Hinglish offline reply bank active hai.'
          );
        }

        const aiMsg: ChatMessage = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: replyText,
          timestamp: nowTimeLabel(),
          source: 'chat',
        };

        setThreads((prev) => ({
          ...prev,
          [activePersonaId]: [...prev[activePersonaId], aiMsg],
        }));
      } catch (err) {
        setChatError(err instanceof Error ? err.message : 'Something went wrong.');
      } finally {
        setIsSending(false);
      }
    },
    [activePersona.name, activePersonaId, settings.replyStyle, threads]
  );

  const handleResetChat = useCallback(() => {
    const starter = PERSONAS.find((p) => p.id === activePersonaId)?.starterMessages ?? [];
    setThreads((prev) => ({
      ...prev,
      [activePersonaId]: starter,
    }));
    setChatError(null);
  }, [activePersonaId]);

  const handleResetAllChats = useCallback(() => {
    setThreads({
      riya: PERSONAS[0].starterMessages,
      meera: PERSONAS[1].starterMessages,
      kavya: PERSONAS[2].starterMessages,
    });
    setChatError(null);
  }, []);

  const handleUpdateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleLaunchVoiceCall = useCallback(
    (
      scenario?: string,
      overridePersonaId?: PersonaProfile['id'],
      preferBackupMode?: boolean
    ) => {
      const targetId = overridePersonaId ?? activePersonaId;
      if (overridePersonaId && overridePersonaId !== activePersonaId) {
        setActivePersonaId(overridePersonaId);
      }
      const targetPersona = PERSONAS.find((p) => p.id === targetId) ?? PERSONAS[0];
      const targetVoice = selectedVoices[targetId] || targetPersona.defaultVoiceName;
      const recentMsgs = threads[targetId]
        .slice(-6)
        .map((m) => `${m.role === 'user' ? 'User' : targetPersona.name}: ${m.text}`)
        .join('\n');

      const useBackup =
        preferBackupMode !== undefined
          ? preferBackupMode
          : settings.defaultCallMode === 'backup';

      setActiveCallScenario(scenario);
      setActiveTab('call');

      liveCall.startCall({
        personaId: targetId,
        voiceName: targetVoice,
        scenario,
        recentContext: recentMsgs,
        preferBackupMode: useBackup,
        onTurnFinalized: (line: LiveTranscriptLine) => {
          setThreads((prev) => {
            const list = prev[targetId];
            if (list.some((existing) => existing.id === line.id)) {
              return prev;
            }
            return {
              ...prev,
              [targetId]: [
                ...list,
                {
                  id: line.id,
                  role: line.role,
                  text: line.text,
                  timestamp: line.timestamp,
                  source: 'call',
                },
              ],
            };
          });
        },
      });
    },
    [activePersonaId, liveCall, selectedVoices, threads]
  );

  const isCallActive = liveCall.callState === 'connected' || liveCall.callState === 'connecting';

  const navItems: { id: ActiveTab; label: string }[] = [
    { id: 'chat', label: 'Chat' },
    { id: 'call', label: 'Voice Call' },
    { id: 'topics', label: 'Topics & Data' },
    { id: 'companions', label: 'Companions' },
    { id: 'settings', label: 'Settings' },
  ];

  return (
    <div className="min-h-screen bg-[#F6F6F8] text-[#14161B]">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-[#E6E8EE]">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className="text-lg font-display font-bold tracking-tight text-[#14161B] whitespace-nowrap shrink-0 cursor-pointer"
          >
            BaatCheet
          </button>

          {/* Zone 2: 5 single-line nav links */}
          <nav className="hidden md:flex items-center gap-7" aria-label="Primary navigation">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors border-b-2 cursor-pointer ${
                    isActive
                      ? 'text-[#14161B] border-[#D6285B]'
                      : 'text-[#525866] border-transparent hover:text-[#14161B]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary CTA */}
          <div className="flex items-center shrink-0">
            {isCallActive ? (
              <button
                type="button"
                onClick={() => liveCall.endCall()}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-medium transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <PhoneOff className="w-3.5 h-3.5" />
                <span>End Call</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleLaunchVoiceCall()}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#D6285B] hover:bg-[#BE1E4D] text-white text-xs font-medium transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>Call {activePersona.name}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main>
        {activeTab === 'chat' && (
          <ChatWorkspace
            persona={activePersona}
            personas={PERSONAS}
            messages={currentMessages}
            isSending={isSending}
            chatError={chatError}
            selectedVoice={currentVoice}
            voices={voices}
            autoPlayVoiceNotes={settings.autoPlayVoiceNotes}
            onSelectPersona={(id) => {
              setActivePersonaId(id);
              setChatError(null);
            }}
            onSelectVoice={handleSelectVoice}
            onSendMessage={handleSendMessage}
            onResetChat={handleResetChat}
            onStartCall={(scenario) => handleLaunchVoiceCall(scenario)}
          />
        )}

        {activeTab === 'call' && (
          <VoiceCallStage
            persona={activePersona}
            callState={liveCall.callState}
            callMode={liveCall.callMode}
            statusNotice={liveCall.statusNotice}
            errorMessage={liveCall.errorMessage}
            isMicMuted={liveCall.isMicMuted}
            isSpeakerMuted={liveCall.isSpeakerMuted}
            durationSeconds={liveCall.durationSeconds}
            inputLevel={liveCall.inputLevel}
            outputLevel={liveCall.outputLevel}
            transcripts={liveCall.transcripts}
            isAiSpeaking={liveCall.isAiSpeaking}
            activeScenario={activeCallScenario}
            selectedVoice={currentVoice}
            voices={voices}
            audioDevices={liveCall.audioDevices}
            selectedMicId={liveCall.selectedMicId}
            isMicSilentWarning={liveCall.isMicSilentWarning}
            onSelectVoice={handleSelectVoice}
            onSelectMic={liveCall.setSelectedMicId}
            onStartCall={(scenario, preferBackup) =>
              handleLaunchVoiceCall(scenario, undefined, preferBackup)
            }
            onEndCall={liveCall.endCall}
            onToggleMicMute={liveCall.toggleMicMute}
            onToggleSpeakerMute={liveCall.toggleSpeakerMute}
            onSendNudge={liveCall.sendCallNudge}
            onSwitchToChat={() => setActiveTab('chat')}
          />
        )}

        {activeTab === 'topics' && (
          <TopicsLibrary
            personaName={activePersona.name}
            onSendPromptToChat={(prompt) => {
              setActiveTab('chat');
              handleSendMessage(prompt);
            }}
            onStartCallWithScenario={(scenario) => handleLaunchVoiceCall(scenario)}
          />
        )}

        {activeTab === 'companions' && (
          <CompanionsDirectory
            personas={PERSONAS}
            activePersonaId={activePersonaId}
            selectedVoice={currentVoice}
            voices={voices}
            onSelectVoice={handleSelectVoice}
            onOpenChat={(id) => {
              setActivePersonaId(id);
              setActiveTab('chat');
            }}
            onStartCall={(id) => handleLaunchVoiceCall(undefined, id)}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsPanel
            personas={PERSONAS}
            activePersonaId={activePersonaId}
            selectedVoice={currentVoice}
            voices={voices}
            audioDevices={liveCall.audioDevices}
            selectedMicId={liveCall.selectedMicId}
            settings={settings}
            onSelectPersona={(id) => {
              setActivePersonaId(id);
              setChatError(null);
            }}
            onSelectVoice={handleSelectVoice}
            onSelectMic={liveCall.setSelectedMicId}
            onRefreshMics={liveCall.refreshAudioDevices}
            onUpdateSettings={handleUpdateSettings}
            onResetAllChats={handleResetAllChats}
          />
        )}
      </main>

      {/* Mobile Thumb Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 backdrop-blur-md border-t border-[#E6E8EE] grid grid-cols-5 items-center"
      >
        <button
          type="button"
          onClick={() => setActiveTab('chat')}
          className={`flex flex-col items-center justify-center min-h-[44px] cursor-pointer ${
            activeTab === 'chat' ? 'text-[#D6285B]' : 'text-[#525866]'
          }`}
        >
          <MessageSquare className="w-5 h-5" />
          <span className="text-[10px] font-medium mt-1">Chat</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('call')}
          className={`flex flex-col items-center justify-center min-h-[44px] cursor-pointer ${
            activeTab === 'call' ? 'text-[#D6285B]' : 'text-[#525866]'
          }`}
        >
          <Phone className="w-5 h-5" />
          <span className="text-[10px] font-medium mt-1">Call</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('topics')}
          className={`flex flex-col items-center justify-center min-h-[44px] cursor-pointer ${
            activeTab === 'topics' ? 'text-[#D6285B]' : 'text-[#525866]'
          }`}
        >
          <BookOpen className="w-5 h-5" />
          <span className="text-[10px] font-medium mt-1">Topics</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('companions')}
          className={`flex flex-col items-center justify-center min-h-[44px] cursor-pointer ${
            activeTab === 'companions' ? 'text-[#D6285B]' : 'text-[#525866]'
          }`}
        >
          <Users className="w-5 h-5" />
          <span className="text-[10px] font-medium mt-1">Girls</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          className={`flex flex-col items-center justify-center min-h-[44px] cursor-pointer ${
            activeTab === 'settings' ? 'text-[#D6285B]' : 'text-[#525866]'
          }`}
        >
          <Settings className="w-5 h-5" />
          <span className="text-[10px] font-medium mt-1">Settings</span>
        </button>
      </nav>
    </div>
  );
}
