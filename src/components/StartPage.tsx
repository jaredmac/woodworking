import React, { useState, useEffect } from 'react';
import { WoodSpecies } from '../types/furniture';
import { 
  Sparkles, 
  ArrowUpRight,
  Box,
  Key
} from 'lucide-react';
import { getAllExampleThumbnails, renderSpecThumbnail } from '../utils/thumbnailGenerator';
import { hasApiKey } from '../agent/geminiAgent';
import { FurnitureSpec } from '../types/furniture';
import tableSpec from '../specs/table.json';

// Initial described project version (simple standard 4-legged dining table)
const INITIAL_TABLE_SPEC: FurnitureSpec = {
  name: "Initial 4-Legged Dining Table",
  units: "in",
  material: { name: "hardwood", thickness: 1.0, color: [0.60, 0.42, 0.27] },
  parts: [
    { id: "top", role: "top", origin: [0, 0, 27.25], size: [30.0, 68.0, 1.25] },
    { id: "leg1", role: "leg", origin: [2.5, 2.5, 0], size: [2.5, 2.5, 27.25] },
    { id: "leg2", role: "leg", origin: [25.0, 2.5, 0], size: [2.5, 2.5, 27.25] },
    { id: "leg3", role: "leg", origin: [2.5, 63.0, 0], size: [2.5, 2.5, 27.25] },
    { id: "leg4", role: "leg", origin: [25.0, 63.0, 0], size: [2.5, 2.5, 27.25] },
    { id: "apron_front", role: "apron", origin: [5.0, 2.5, 23.25], size: [20.0, 0.875, 4.0] },
    { id: "apron_back", role: "apron", origin: [5.0, 64.625, 23.25], size: [20.0, 0.875, 4.0] },
    { id: "apron_left", role: "apron", origin: [2.5, 5.0, 23.25], size: [0.875, 58.0, 4.0] },
    { id: "apron_right", role: "apron", origin: [26.625, 5.0, 23.25], size: [0.875, 58.0, 4.0] },
  ]
};

// Refined version: turns into a handcrafted Trestle Dining Table
const REFINED_TABLE_SPEC: FurnitureSpec = tableSpec as unknown as FurnitureSpec;

interface ExamplePrompt {
  id: string;
  specId: string;
  title: string;
  category: string;
  defaultSpecies: WoodSpecies;
}

const EXAMPLE_PROMPTS: ExamplePrompt[] = [
  {
    id: 'piano-coat-rack',
    specId: 'piano_coat_rack',
    title: 'Piano Key Coat Rack',
    category: 'Storage',
    defaultSpecies: 'white_oak'
  },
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
    title: 'Vertical Library Bookshelf',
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
  },
  {
    id: 'three-decker',
    specId: 'three_decker',
    title: 'Three-Decker Library Cabinet',
    category: 'Storage',
    defaultSpecies: 'pine'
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
  const [initialThumb, setInitialThumb] = useState<string>('');
  const [refinedThumb, setRefinedThumb] = useState<string>('');

  // Generate or load 3D model thumbnails for each example card & process steps
  useEffect(() => {
    // Generate process card thumbnails
    try {
      const initImg = renderSpecThumbnail(INITIAL_TABLE_SPEC, 'white_oak', 500, 280);
      if (initImg) setInitialThumb(initImg);
      const refImg = renderSpecThumbnail(REFINED_TABLE_SPEC, 'white_oak', 500, 280);
      if (refImg) setRefinedThumb(refImg);
    } catch (e) {
      console.warn('Could not render process card thumbnails:', e);
    }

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
    if (q.includes('coat') || q.includes('hook') || q.includes('rack') || q.includes('piano') || q.includes('key')) {
      matched = EXAMPLE_PROMPTS.find(p => p.specId === 'piano_coat_rack')!;
    } else if (q.includes('credenza') || q.includes('media') || q.includes('console') || q.includes('sideboard') || q.includes('sliding')) {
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
    } else if (q.includes('library') || q.includes('three') || q.includes('decker') || q.includes('cabinet')) {
      matched = EXAMPLE_PROMPTS.find(p => p.specId === 'three_decker')!;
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
          <span className="text-[10px] tracking-[0.16em] uppercase text-stone-400 block mt-0.5">
            Furniture Modeling Tool
          </span>
        </div>

        {onOpenApiKeyModal && (
          <button
            type="button"
            onClick={onOpenApiKeyModal}
            className="flex items-center space-x-2 px-3.5 py-2 bg-white hover:bg-stone-50 text-stone-700 hover:text-stone-900 border border-stone-200 hover:border-stone-400 rounded-lg shadow-2xs text-xs font-medium tracking-wide transition-all duration-150 cursor-pointer"
            title="Configure Google Gemini API Key"
          >
            <Key className={`w-3.5 h-3.5 ${hasApiKey() ? 'text-amber-500' : 'text-stone-400'}`} />
            <span>{hasApiKey() ? 'Gemini API Connected' : 'Connect Gemini API'}</span>
            <span className={`w-1.5 h-1.5 rounded-full ${hasApiKey() ? 'bg-emerald-500' : 'bg-stone-300'}`} />
          </button>
        )}
      </header>

      {/* Hero Section */}
      <main className="w-full max-w-5xl px-8 pt-16 pb-12 flex flex-col items-center text-center">
        <h1 className="font-serif text-4xl sm:text-6xl text-stone-900 font-normal tracking-tight mb-4 leading-tight">
          What do you want to build?
        </h1>
        <p className="text-stone-500 text-sm sm:text-base max-w-xl mb-10 font-light leading-relaxed">
          Describe and refine your custom project with specific dimensions, joinery, and wood species, or start by modifying one of the examples below.
        </p>

        {/* Prompt Bar */}
        <form 
          onSubmit={handleCustomPromptSubmit}
          className="w-full max-w-2xl mb-14"
        >
          <div className="relative flex items-center bg-white border border-stone-300 hover:border-stone-400 focus-within:border-stone-900 focus-within:ring-2 focus-within:ring-stone-900/15 rounded-lg shadow-sm transition-all duration-150">
            <Sparkles className="w-4 h-4 text-amber-500 absolute left-4 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="e.g. 60-inch walnut credenza with sliding doors, trestle dining table, birdhouse..."
              className="w-full bg-transparent pl-11 pr-28 py-3.5 text-sm text-stone-900 placeholder-stone-400 focus:outline-none font-normal"
            />
            <button
              type="submit"
              className="absolute right-1.5 px-5 py-2 bg-stone-900 hover:bg-stone-850 text-white font-medium text-xs tracking-wider uppercase rounded-md shadow transition-all duration-150 active:scale-95 cursor-pointer"
            >
              Build
            </button>
          </div>
        </form>

        {/* 3-Step Process Strip: Describe -> Refine -> Cut List */}
        <section className="w-full mb-14 text-left">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Step 1: Describe It */}
            <div 
              onClick={() => {
                if (onStartCustomPrompt) onStartCustomPrompt("6-foot dining table in white oak");
              }}
              className="bg-white border border-stone-200 hover:border-stone-900 rounded-lg p-5 shadow-sm transition-all flex flex-col justify-between cursor-pointer group hover:shadow-md"
            >
              <div>
                {/* 3D Visual Thumbnail of First Described Version */}
                <div className="w-full h-36 bg-[#f5f4ef] rounded-md mb-4 border border-stone-200/70 overflow-hidden relative select-none flex items-center justify-center">
                  {initialThumb ? (
                    <img
                      src={initialThumb}
                      alt="First version: standard 4-legged dining table"
                      className="w-full h-full object-contain p-1.5 transition-transform duration-300 group-hover:scale-[1.04]"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-stone-400">
                      <Box className="w-6 h-6 animate-pulse" />
                    </div>
                  )}
                  {/* Floating Prompt Pill */}
                  <div className="absolute top-2.5 left-2.5 flex items-center bg-white/95 border border-stone-200/90 rounded px-2.5 py-1 text-[11px] text-stone-900 shadow-xs font-sans max-w-[90%]">
                    <span className="font-medium truncate">"6-foot dining table in white oak"</span>
                  </div>
                </div>

                <h3 className="font-serif text-xl text-stone-900 mb-1.5 group-hover:text-amber-950 transition-colors">
                  Describe It
                </h3>
                <p className="text-xs text-stone-500 font-sans leading-relaxed">
                  Start with the basics: piece type, primary dimensions, and wood species.
                </p>
              </div>
            </div>

            {/* Step 2: Refine It */}
            <div 
              onClick={() => {
                if (onStartCustomPrompt) onStartCustomPrompt("trestle dining table in white oak");
              }}
              className="bg-white border border-stone-200 hover:border-stone-900 rounded-lg p-5 shadow-sm transition-all flex flex-col justify-between cursor-pointer group hover:shadow-md"
            >
              <div>
                {/* 3D Visual Thumbnail of Refined Model: Trestle Table */}
                <div className="w-full h-36 bg-[#f5f4ef] rounded-md mb-4 border border-stone-200/70 overflow-hidden relative select-none flex items-center justify-center">
                  {refinedThumb ? (
                    <img
                      src={refinedThumb}
                      alt="Refined version: handcrafted trestle table"
                      className="w-full h-full object-contain p-1.5 transition-transform duration-300 group-hover:scale-[1.04]"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-stone-400">
                      <Box className="w-6 h-6 animate-pulse" />
                    </div>
                  )}
                  {/* Floating Refinement Pill */}
                  <div className="absolute top-2.5 left-2.5 flex items-center bg-white/95 border border-stone-200/90 rounded px-2.5 py-1 text-[11px] text-stone-900 shadow-xs font-sans max-w-[90%]">
                    <span className="font-medium truncate">"make it a trestle table"</span>
                  </div>
                </div>

                <h3 className="font-serif text-xl text-stone-900 mb-1.5 group-hover:text-amber-950 transition-colors">
                  Refine It
                </h3>
                <p className="text-xs text-stone-500 font-sans leading-relaxed">
                  Inspect in 3D and make adjustments with words until it's just right.
                </p>
              </div>
            </div>

            {/* Step 3: Get Cut List */}
            <div className="bg-white border border-stone-200 hover:border-stone-400 rounded-lg p-5 shadow-sm transition-all flex flex-col justify-between">
              <div>
                {/* Visual Graphic: Cut List overlaid on faded 3D piece */}
                <div className="w-full h-36 bg-[#f5f4ef] rounded-md mb-4 border border-stone-200/70 overflow-hidden relative select-none flex items-center justify-center p-2.5">
                  {/* Faded piece in the background for symmetry */}
                  {refinedThumb && (
                    <img
                      src={refinedThumb}
                      alt="Trestle Table Background"
                      className="absolute inset-0 w-full h-full object-contain p-1.5 opacity-25 filter blur-[0.5px] pointer-events-none"
                    />
                  )}

                  {/* Cutlist Card Overlaid on Top */}
                  <div className="relative z-10 w-full bg-white/90 backdrop-blur-xs border border-stone-200/90 rounded p-2 text-[9px] shadow-xs space-y-1 font-mono">
                    <div className="flex justify-between border-b border-stone-200/80 pb-0.5 font-medium text-stone-900">
                      <span>1× Solid Tabletop</span>
                      <span className="text-stone-600 font-normal">1-1/8" × 30" × 68"</span>
                    </div>
                    <div className="flex justify-between border-b border-stone-200/80 pb-0.5 font-medium text-stone-800">
                      <span>4× Trestle Legs</span>
                      <span className="text-stone-600 font-normal">2-1/2" × 3" · 29"</span>
                    </div>
                    <div className="flex justify-between text-stone-700 font-medium">
                      <span>2× Through Stretchers</span>
                      <span className="text-stone-600 font-normal">2" × 41" · 1-1/2"</span>
                    </div>
                    <div className="flex items-center justify-between text-[8.5px] text-stone-500 pt-1 border-t border-stone-200/70">
                      <span className="font-bold text-stone-800">28.4 Net BF</span>
                      <span className="bg-stone-200/80 text-stone-700 px-1.5 py-0.5 rounded font-sans font-medium text-[8px]">Solid White Oak · +15% waste</span>
                    </div>
                  </div>
                </div>

                <h3 className="font-serif text-xl text-stone-900 mb-1.5">
                  Get the Cut List
                </h3>
                <p className="text-xs text-stone-500 font-sans leading-relaxed">
                  Consolidated parts, board footage, and workshop-ready specs.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Section Header */}
        <div className="w-full flex items-center justify-between pb-3 mb-6 border-b border-stone-200">
          <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-stone-500 font-medium">
            Examples
          </span>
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
