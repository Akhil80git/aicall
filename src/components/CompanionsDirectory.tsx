import { MessageSquare, Phone } from 'lucide-react';
import type { PersonaProfile } from '../data/hinglishDataset';
import { Avatar } from './Avatar';

interface VoiceOption {
  id: string;
  displayName: string;
  description: string;
}

interface CompanionsDirectoryProps {
  personas: PersonaProfile[];
  activePersonaId: PersonaProfile['id'];
  selectedVoice: string;
  voices: VoiceOption[];
  onSelectVoice: (voiceId: string) => void;
  onOpenChat: (id: PersonaProfile['id']) => void;
  onStartCall: (id: PersonaProfile['id']) => void;
}

export function CompanionsDirectory({
  personas,
  activePersonaId,
  selectedVoice,
  voices,
  onSelectVoice,
  onOpenChat,
  onStartCall,
}: CompanionsDirectoryProps) {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 md:pb-10 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight text-[#14161B]">
            AI Girl Companions
          </h1>
          <p className="text-sm text-[#525866] mt-1 max-w-2xl">
            Har companion ka apna Hinglish style aur female voice preset hai — apni pasand ki
            companion choose karke chat ya live voice call start karein.
          </p>
        </div>

        <div className="w-full md:w-72 shrink-0">
          <label htmlFor="directory-voice-select" className="block text-xs text-[#6B7280] mb-1">
            Voice Call &amp; Audio Note Preset
          </label>
          <select
            id="directory-voice-select"
            value={selectedVoice}
            onChange={(e) => onSelectVoice(e.target.value)}
            className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white border border-[#E6E8EE] text-sm text-[#14161B] focus:outline-none focus:border-[#D6285B]"
          >
            {voices.map((v) => (
              <option key={v.id} value={v.id}>
                {v.displayName} — {v.description}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {personas.map((p) => {
          const isActive = p.id === activePersonaId;
          return (
            <article
              key={p.id}
              className={`bg-white rounded-2xl p-6 border flex flex-col justify-between gap-5 ${
                isActive ? 'border-[#D6285B]' : 'border-[#E6E8EE]'
              }`}
            >
              <div>
                <div className="flex items-center gap-4">
                  <Avatar src={p.avatarUrl} name={p.name} sizeClass="w-16 h-16" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="text-lg font-display font-semibold text-[#14161B]">{p.name}</h2>
                      {isActive && (
                        <span className="text-xs font-medium text-[#D6285B]">· Active</span>
                      )}
                    </div>
                    <p className="text-xs text-[#6B7280]">
                      {p.city} · Default {p.defaultVoiceName} voice
                    </p>
                  </div>
                </div>

                <p className="mt-4 text-sm text-[#14161B] leading-relaxed">{p.subtitle}</p>

                <p className="mt-3 text-xs text-[#525866]">
                  {p.personalityTraits.join(' · ')}
                </p>

                <div className="mt-4 p-3 rounded-xl bg-[#FAFAFB] border border-[#E6E8EE] text-xs text-[#525866] leading-relaxed">
                  &ldquo;{p.greetingPrompt}&rdquo;
                </div>
              </div>

              <div className="flex items-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => onOpenChat(p.id)}
                  className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-xs font-medium text-[#14161B] transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Chat</span>
                </button>
                <button
                  type="button"
                  onClick={() => onStartCall(p.id)}
                  className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-[#D6285B] hover:bg-[#BE1E4D] text-xs font-medium text-white transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Phone className="w-4 h-4" />
                  <span>Voice Call</span>
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
