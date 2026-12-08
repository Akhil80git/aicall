import { RefreshCw, RotateCcw, Volume2, Mic, Phone, MessageSquare } from 'lucide-react';
import type { PersonaProfile } from '../data/hinglishDataset';
import type { AudioInputDevice, CallMode } from '../hooks/useLiveCall';
import { Avatar } from './Avatar';

export type ReplyStyle = 'short' | 'balanced' | 'detailed';

export interface AppSettings {
  autoPlayVoiceNotes: boolean;
  defaultCallMode: CallMode;
  replyStyle: ReplyStyle;
}

interface VoiceOption {
  id: string;
  displayName: string;
  description: string;
}

interface SettingsPanelProps {
  personas: PersonaProfile[];
  activePersonaId: PersonaProfile['id'];
  selectedVoice: string;
  voices: VoiceOption[];
  audioDevices: AudioInputDevice[];
  selectedMicId: string;
  settings: AppSettings;
  onSelectPersona: (id: PersonaProfile['id']) => void;
  onSelectVoice: (voiceId: string) => void;
  onSelectMic: (deviceId: string) => void;
  onRefreshMics: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onResetAllChats: () => void;
}

export function SettingsPanel({
  personas,
  activePersonaId,
  selectedVoice,
  voices,
  audioDevices,
  selectedMicId,
  settings,
  onSelectPersona,
  onSelectVoice,
  onSelectMic,
  onRefreshMics,
  onUpdateSettings,
  onResetAllChats,
}: SettingsPanelProps) {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 md:pb-10 space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight text-[#14161B]">
          Settings
        </h1>
        <p className="text-sm text-[#525866] mt-1">
          Apni pasand ki girl companion, female voice, microphone aur chat/call preferences yahan se
          customize karein.
        </p>
      </div>

      {/* Companion & Female Voice */}
      <section className="bg-white border border-[#E6E8EE] rounded-2xl p-5 sm:p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-[#14161B]">Companion &amp; Voice</h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Default chat partner aur call ke liye female voice preset choose karein.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {personas.map((p) => {
            const active = p.id === activePersonaId;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectPersona(p.id)}
                className={`p-3 rounded-xl border text-left flex items-center gap-3 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#FDF2F5] border-[#D6285B]'
                    : 'bg-[#FAFAFB] border-[#E6E8EE] hover:bg-[#F3F4F6]'
                }`}
              >
                <Avatar src={p.avatarUrl} name={p.name} sizeClass="w-10 h-10" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#14161B]">{p.name}</div>
                  <div className="text-xs text-[#6B7280] truncate">{p.city}</div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          <div>
            <label htmlFor="settings-voice-select" className="block text-xs font-medium text-[#14161B] mb-1.5">
              Female Voice Preset
            </label>
            <select
              id="settings-voice-select"
              value={selectedVoice}
              onChange={(e) => onSelectVoice(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F6F6F8] border border-[#E6E8EE] text-sm text-[#14161B] focus:outline-none focus:border-[#D6285B]"
            >
              {voices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.displayName} — {v.description}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="settings-mic-select" className="block text-xs font-medium text-[#14161B]">
                Microphone Input
              </label>
              <button
                type="button"
                onClick={onRefreshMics}
                className="text-xs font-medium text-[#D6285B] hover:text-[#A61B44] inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Refresh</span>
              </button>
            </div>
            <select
              id="settings-mic-select"
              value={selectedMicId}
              onChange={(e) => onSelectMic(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F6F6F8] border border-[#E6E8EE] text-sm text-[#14161B] focus:outline-none focus:border-[#D6285B]"
            >
              <option value="">System Default Microphone</option>
              {audioDevices.map((dev) => (
                <option key={dev.deviceId} value={dev.deviceId}>
                  {dev.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Call & Chat Preferences */}
      <section className="bg-white border border-[#E6E8EE] rounded-2xl p-5 sm:p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-[#14161B]">Chat &amp; Call Behavior</h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Voice notes auto-play, Hinglish reply length aur default call mode set karein.
          </p>
        </div>

        {/* Auto-play Voice Notes */}
        <div className="flex items-center justify-between gap-4 py-2 border-b border-[#F1F2F6]">
          <div className="flex items-start gap-3">
            <Volume2 className="w-4 h-4 text-[#D6285B] mt-0.5 shrink-0" />
            <div>
              <div className="text-sm font-medium text-[#14161B]">
                Auto-Play AI Voice in Chat
              </div>
              <div className="text-xs text-[#6B7280]">
                Har naye Hinglish reply par female voice automatically play hogi.
              </div>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.autoPlayVoiceNotes}
            onClick={() =>
              onUpdateSettings({ autoPlayVoiceNotes: !settings.autoPlayVoiceNotes })
            }
            className={`w-12 h-7 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${
              settings.autoPlayVoiceNotes ? 'bg-[#D6285B]' : 'bg-[#D1D5DB]'
            }`}
          >
            <span
              className={`block w-6 h-6 rounded-full bg-white transition-transform ${
                settings.autoPlayVoiceNotes ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* Default Call Mode */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2 border-b border-[#F1F2F6]">
          <div className="flex items-start gap-3">
            <Phone className="w-4 h-4 text-[#D6285B] mt-0.5 shrink-0" />
            <div>
              <div className="text-sm font-medium text-[#14161B]">Default Voice Call Mode</div>
              <div className="text-xs text-[#6B7280]">
                Live Call real-time WebSocket use karta hai; Backup Call bina 503 rukawat ke chalta
                hai.
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1 p-1 bg-[#F3F4F6] rounded-xl shrink-0">
            <button
              type="button"
              onClick={() => onUpdateSettings({ defaultCallMode: 'live' })}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                settings.defaultCallMode === 'live'
                  ? 'bg-white text-[#14161B] shadow-sm'
                  : 'text-[#525866] hover:text-[#14161B]'
              }`}
            >
              Live Call
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ defaultCallMode: 'backup' })}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                settings.defaultCallMode === 'backup'
                  ? 'bg-white text-[#14161B] shadow-sm'
                  : 'text-[#525866] hover:text-[#14161B]'
              }`}
            >
              Backup Call
            </button>
          </div>
        </div>

        {/* Hinglish Reply Style */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2">
          <div className="flex items-start gap-3">
            <MessageSquare className="w-4 h-4 text-[#D6285B] mt-0.5 shrink-0" />
            <div>
              <div className="text-sm font-medium text-[#14161B]">Hinglish Reply Style</div>
              <div className="text-xs text-[#6B7280]">
                Chat replies chhoti rakhein ya thodi detail aur shayari ke saath.
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1 p-1 bg-[#F3F4F6] rounded-xl shrink-0">
            {(
              [
                { id: 'short', label: 'Short' },
                { id: 'balanced', label: 'Balanced' },
                { id: 'detailed', label: 'Expressive' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdateSettings({ replyStyle: opt.id })}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  settings.replyStyle === opt.id
                    ? 'bg-white text-[#14161B] shadow-sm'
                    : 'text-[#525866] hover:text-[#14161B]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Storage & Reset */}
      <section className="bg-white border border-[#E6E8EE] rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Mic className="w-4 h-4 text-[#525866] mt-0.5 shrink-0" />
          <div>
            <h2 className="text-sm font-semibold text-[#14161B]">Reset Saved Conversations</h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Riya, Meera aur Kavya ki chat history ko starter Hinglish messages par reset karein.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onResetAllChats}
          className="min-h-[42px] px-4 py-2 rounded-xl bg-[#FEF2F2] hover:bg-[#FEE2E2] text-xs font-medium text-[#991B1B] transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset All Chats</span>
        </button>
      </section>
    </div>
  );
}
