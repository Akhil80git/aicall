import { useMemo, useState } from 'react';
import { MessageSquare, Music, Phone, Search, Sparkles } from 'lucide-react';
import {
  HINGLISH_TOPICS,
  SHAYARI_COLLECTION,
  SONG_RECOMMENDATIONS,
  TOPIC_CATEGORIES,
  type TopicPromptItem,
} from '../data/hinglishDataset';

interface TopicsLibraryProps {
  personaName: string;
  onSendPromptToChat: (prompt: string) => void;
  onStartCallWithScenario: (scenario: string) => void;
}

export function TopicsLibrary({
  personaName,
  onSendPromptToChat,
  onStartCallWithScenario,
}: TopicsLibraryProps) {
  const [selectedCategory, setSelectedCategory] = useState<'All' | TopicPromptItem['category']>('All');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredTopics = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return HINGLISH_TOPICS.filter((item) => {
      const matchesCategory = selectedCategory === 'All' || item.category === selectedCategory;
      const matchesQuery =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.userPrompt.toLowerCase().includes(q) ||
        item.sampleReply.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q);
      return matchesCategory && matchesQuery;
    });
  }, [selectedCategory, searchQuery]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 md:pb-10 space-y-8">
      {/* Header & Search */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight text-[#14161B]">
            Hinglish Conversation Library
          </h1>
          <p className="text-sm text-[#525866] mt-1 max-w-2xl">
            {HINGLISH_TOPICS.length} curated conversation prompts, {SONG_RECOMMENDATIONS.length}{' '}
            romantic song picks, aur {SHAYARI_COLLECTION.length} shayari lines — tap karke seedha{' '}
            {personaName} ko bhejein ya call start karein.
          </p>
        </div>

        <div className="relative w-full md:w-72 shrink-0">
          <Search className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Hinglish topics..."
            aria-label="Search Hinglish topics"
            className="w-full min-h-[42px] pl-10 pr-4 py-2 rounded-xl bg-white border border-[#E6E8EE] text-sm text-[#14161B] placeholder:text-[#6B7280] focus:outline-none focus:border-[#D6285B]"
          />
        </div>
      </div>

      {/* Category Filter Buttons */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setSelectedCategory('All')}
          className={`px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            selectedCategory === 'All'
              ? 'bg-[#14161B] text-white'
              : 'bg-white border border-[#E6E8EE] text-[#525866] hover:text-[#14161B]'
          }`}
        >
          All Topics
        </button>
        {TOPIC_CATEGORIES.map((category) => (
          <button
            key={category}
            type="button"
            onClick={() => setSelectedCategory(category)}
            className={`px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              selectedCategory === category
                ? 'bg-[#14161B] text-white'
                : 'bg-white border border-[#E6E8EE] text-[#525866] hover:text-[#14161B]'
            }`}
          >
            {category}
          </button>
        ))}
      </div>

      {/* Topics Grid */}
      {filteredTopics.length === 0 ? (
        <div className="bg-white border border-[#E6E8EE] rounded-2xl p-8 text-center">
          <p className="text-sm font-medium text-[#14161B]">Koi matching topic nahi mila.</p>
          <p className="text-xs text-[#6B7280] mt-1">
            Search clear karein ya doosri category choose karein.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredTopics.map((topic) => (
            <article
              key={topic.id}
              className="bg-white border border-[#E6E8EE] rounded-2xl p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="text-xs text-[#6B7280] mb-1.5">{topic.category}</div>
                <h2 className="text-base font-semibold text-[#14161B]">{topic.title}</h2>
                <p className="text-sm text-[#14161B] mt-2 leading-relaxed">
                  &ldquo;{topic.userPrompt}&rdquo;
                </p>
                <p className="text-xs text-[#525866] mt-2.5 leading-relaxed">
                  {personaName}: {topic.sampleReply}
                </p>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-[#F1F2F6]">
                <button
                  type="button"
                  onClick={() => onSendPromptToChat(topic.userPrompt)}
                  className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-xs font-medium text-[#14161B] transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Send in Chat</span>
                </button>
                <button
                  type="button"
                  onClick={() => onStartCallWithScenario(topic.callContextHint)}
                  className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-[#FDF2F5] hover:bg-[#FCE4EC] text-xs font-medium text-[#A61B44] transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Talk on Call</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Romantic Songs & Shayari Dataset Sections */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2">
        <section className="lg:col-span-7 bg-white border border-[#E6E8EE] rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-display font-semibold text-[#14161B] flex items-center gap-2">
              <Music className="w-4 h-4 text-[#D6285B]" />
              <span>Romantic Songs Playlist</span>
            </h2>
            <span className="text-xs text-[#6B7280] tabular-nums">
              {SONG_RECOMMENDATIONS.length} tracks
            </span>
          </div>
          <div className="divide-y divide-[#F1F2F6]">
            {SONG_RECOMMENDATIONS.map((song) => (
              <div
                key={song.id}
                className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#14161B]">
                    {song.title}{' '}
                    <span className="text-xs font-normal text-[#6B7280]">· {song.mood}</span>
                  </div>
                  <div className="text-xs text-[#6B7280]">{song.artist}</div>
                  <p className="text-xs text-[#525866] mt-0.5">{song.hinglishNote}</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onSendPromptToChat(
                      `"${song.title}" ke baare mein baat karte hain — yeh gaana kaisa lagta hai?`
                    )
                  }
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#F6F6F8] hover:bg-[#EAECEF] text-xs font-medium text-[#14161B] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Ask {personaName}
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border border-[#E6E8EE] rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-display font-semibold text-[#14161B] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#D6285B]" />
              <span>Hinglish Shayari</span>
            </h2>
            <span className="text-xs text-[#6B7280] tabular-nums">
              {SHAYARI_COLLECTION.length} pieces
            </span>
          </div>
          <div className="space-y-4">
            {SHAYARI_COLLECTION.map((sh) => (
              <div key={sh.id} className="p-4 rounded-xl bg-[#FAFAFB] border border-[#E6E8EE]">
                <div className="flex items-center justify-between text-xs text-[#6B7280] mb-1.5">
                  <span className="font-medium text-[#14161B]">{sh.title}</span>
                  <span>{sh.mood}</span>
                </div>
                <p className="text-sm text-[#14161B] leading-relaxed">
                  {sh.lines[0]}
                  <br />
                  {sh.lines[1]}
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onSendPromptToChat(
                        `Yeh shayari suno: "${sh.lines.join(' ')}" — tumhe kaisi lagi?`
                      )
                    }
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white border border-[#E6E8EE] hover:bg-[#F3F4F6] text-xs font-medium text-[#14161B] whitespace-nowrap cursor-pointer"
                  >
                    Share in Chat
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onStartCallWithScenario(
                        `Discuss and recite Hinglish shayari like "${sh.lines.join(' ')}" warmly on the call.`
                      )
                    }
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#FDF2F5] hover:bg-[#FCE4EC] text-xs font-medium text-[#A61B44] whitespace-nowrap cursor-pointer"
                  >
                    Hear on Call
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
