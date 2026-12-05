import React, { useState, useEffect } from 'react';
import { WoodSpecies } from '../types/furniture';
import { 
  ArrowUpRight,
  Box,
  Key
} from 'lucide-react';
import { getAllExampleThumbnails } from '../utils/thumbnailGenerator';
import { hasApiKey } from '../agent/geminiAgent';

interface ExamplePrompt {
  id: string;
  specId: string;
  title: string;
  category: string;
  defaultSpecies: WoodSpecies;
}

const EXAMPLE_PROMPTS: ExamplePrompt[] = [
  {
    id: 'credenza',
    specId: 'credenza',
    title: 'Mid-Century Credenza',
    category: 'Storage',
    defaultSpecies: 'walnut'
  },
  {
    id: 'table',
    specId: 'table',
    title: 'Trestle Table',
    category: 'Tables',
    defaultSpecies: 'white_oak'
  },
  {
    id: 'bookshelf',
    specId: 'bookshelf',
    title: 'Bookshelf',
    category: 'Shelving',
    defaultSpecies: 'white_oak'
  },
  {
    id: 'chair',
    specId: 'chair',
    title: 'Dining Chair',
    category: 'Seating',
    defaultSpecies: 'white_oak'
  },
  {
    id: 'round-table',
    specId: 'round_table',
    title: 'Pedestal Breakfast Table',
    category: 'Tables',
    defaultSpecies: 'cherry'
  },
  {
    id: 'corner-shelf',
    specId: 'corner_shelf',
    title: 'Dual-Wing Corner Shelf',
    category: 'Shelving',
    defaultSpecies: 'maple'
  }
];

interface StartPageProps {
  onSelectPrompt: (specId: string, species?: WoodSpecies) => void;
  onStartCustomPrompt?: (prompt: string) => void;
  onOpenApiKeyModal?: () => void;
  onClose?: () => void;
  hasActiveModel?: boolean;
  activeSpecName?: string;
}

/** Landing page with custom prompt input, example project cards, and Gemini API key status. */
export const StartPage: React.FC<StartPageProps> = ({
  onSelectPrompt,
  onStartCustomPrompt,
  onOpenApiKeyModal,
  onClose,
  hasActiveModel = false,
  activeSpecName,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});

  // Generate or load 3D model thumbnails for each example card
  useEffect(() => {

    try {
      const cached = sessionStorage.getItem('jm_woodworking_thumbnails_v3');
      if (cached) {
        setThumbnails(JSON.parse(cached));
        return;
      }
    } catch (_) {}

    // Generate thumbnails in an animation frame so UI mounts instantaneously
    const timer = setTimeout(() => {
      const generated = getAllExampleThumbnails();
      setThumbnails(generated);
      try {
        sessionStorage.setItem('jm_woodworking_thumbnails_v3', JSON.stringify(generated));
      } catch (_) {}
    }, 10);

    return () => clearTimeout(timer);
  }, []);

  // Example prompts gallery is always preserved as inspiration
  const filteredPrompts = EXAMPLE_PROMPTS;

  const handleCustomPromptSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) {
      onSelectPrompt(EXAMPLE_PROMPTS[0].specId);
      return;
    }

    // If onStartCustomPrompt is provided, launch the generative workflow
    if (onStartCustomPrompt) {
      onStartCustomPrompt(q);
      return;
    }

    // Fallback: match best spec based on user input keywords
    let matched = EXAMPLE_PROMPTS[0];
    if (q.includes('credenza') || q.includes('media') || q.includes('console') || q.includes('sideboard') || q.includes('sliding') || q.includes('cabinet')) {
      matched = EXAMPLE_PROMPTS.find(p => p.specId === 'credenza')!;
    } else if (q.includes('round') || q.includes('circle') || q.includes('pedestal')) {
      matched = EXAMPLE_PROMPTS.find(p => p.specId === 'round_table')!;
    } else if (q.includes('table') || q.includes('trestle') || q.includes('desk') || q.includes('dining')) {
      matched = EXAMPLE_PROMPTS.find(p => p.specId === 'table')!;
    } else if (q.includes('book') || q.includes('shelf') || q.includes('shelving') || q.includes('case')) {
      matched = q.includes('corner') 
        ? EXAMPLE_PROMPTS.find(p => p.specId === 'corner_shelf')!
        : EXAMPLE_PROMPTS.find(p => p.specId === 'bookshelf')!;
    } else if (q.includes('chair') || q.includes('seat') || q.includes('stool')) {
      matched = EXAMPLE_PROMPTS.find(p => p.specId === 'chair')!;
    } else if (q.includes('corner')) {
      matched = EXAMPLE_PROMPTS.find(p => p.specId === 'corner_shelf')!;
    }

    onSelectPrompt(matched.specId);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#faf9f5] text-stone-900 flex flex-col items-center">
      {/* Top Editorial Masthead */}
      <header className="w-full max-w-6xl px-8 py-8 flex items-center justify-between border-b border-stone-200/90">
        <div>
          <span className="font-serif tracking-[0.22em] text-xs uppercase font-semibold text-stone-900 block">
            Jared MacDonald Woodworking
          </span>
        </div>

        {onOpenApiKeyModal && (
          <button
            type="button"
            onClick={onOpenApiKeyModal}
            aria-label={hasApiKey() ? 'Gemini API Connected' : 'Connect Gemini API'}
            className="relative p-2.5 bg-white hover:bg-stone-50 border border-stone-200 hover:border-stone-400 rounded-lg shadow-2xs transition-all duration-150 cursor-pointer flex-shrink-0"
            title={hasApiKey() ? 'Gemini API Connected (click to configure)' : 'Connect Gemini API'}
          >
            <Key className={`w-4 h-4 ${hasApiKey() ? 'text-emerald-600' : 'text-stone-400'}`} />
          </button>
        )}
      </header>

      {/* Hero Section */}
      <main className="w-full max-w-5xl px-6 sm:px-8 pt-10 sm:pt-14 pb-12 flex flex-col items-center text-center">
        <h1 className="font-serif text-3xl sm:text-5xl text-stone-900 font-normal tracking-tight mb-8 leading-tight">
          What do you want to build?
        </h1>

        {/* Prompt Bar */}
        <form 
          onSubmit={handleCustomPromptSubmit}
          className="w-full max-w-2xl mb-12"
        >
          <div className="relative flex items-center bg-white border border-stone-300 hover:border-stone-400 focus-within:border-stone-900 focus-within:ring-2 focus-within:ring-stone-900/15 rounded-lg shadow-sm transition-all duration-150">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="60-inch walnut credenza"
              className="w-full bg-transparent pl-4 pr-28 py-3.5 text-base sm:text-sm text-stone-900 placeholder-stone-400 focus:outline-none font-normal"
            />
            <button
              type="submit"
              className="absolute right-1.5 px-5 py-2 bg-stone-900 hover:bg-stone-850 text-white font-medium text-xs tracking-wider uppercase rounded-md shadow transition-all duration-150 active:scale-95 cursor-pointer"
            >
              Build
            </button>
          </div>
        </form>

        {/* Section Header */}
        <div className="w-full flex items-baseline justify-between pb-3 mb-6 border-b border-stone-300/80">
          <h2 className="font-serif text-xl sm:text-2xl font-normal text-stone-900 tracking-tight">
            Examples
          </h2>
        </div>

        {/* Examples Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full text-left">
          {filteredPrompts.map((example) => {
            const thumbnail = thumbnails[example.specId];
            return (
              <div
                key={example.id}
                onClick={() => onSelectPrompt(example.specId, example.defaultSpecies)}
                className="group bg-white border border-stone-200 hover:border-stone-900 p-6 rounded-lg transition-all duration-200 cursor-pointer flex flex-col justify-between hover:shadow-md active:scale-[0.99]"
              >
                <div>
                  {/* Model 3D Showcase Thumbnail */}
                  <div className="w-full h-52 bg-[#f5f4ef] rounded-md overflow-hidden mb-5 border border-stone-200/70 flex items-center justify-center relative group-hover:border-stone-400 transition-colors">
                    {thumbnail ? (
                      <img
                        src={thumbnail}
                        alt={example.title}
                        className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-[1.04]"
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center text-stone-400 space-y-1.5">
                        <Box className="w-5 h-5 animate-pulse opacity-40 text-stone-500" />
                        <span className="text-[9px] font-mono uppercase tracking-widest text-stone-400">Rendering 3D Model…</span>
                      </div>
                    )}
                  </div>

                  {/* Category */}
                  <div className="mb-2 text-[10px] font-mono tracking-widest uppercase text-stone-500 font-medium">
                    {example.category}
                  </div>

                  {/* Title */}
                  <h3 className="font-serif text-2xl text-stone-900 group-hover:text-amber-950 transition-colors flex items-center justify-between">
                    <span>{example.title}</span>
                    <ArrowUpRight className="w-4 h-4 text-stone-400 group-hover:text-stone-900 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                  </h3>
                </div>
              </div>
            );
          })}
        </div>
      </main>

      {/* Editorial Footer */}
      <footer className="w-full border-t border-stone-200/80 py-8 text-center text-[10px] tracking-[0.2em] uppercase text-stone-400 font-mono">
        Jared MacDonald Woodworking · Furniture Modeling Tool
      </footer>
    </div>
  );
};
