import React, { useState, useEffect, useRef } from 'react';
import { WoodSpecies } from '../types/furniture';
import { 
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  ArrowUpCircle,
  Box,
  ExternalLink,
  GripVertical,
  Key,
  Menu,
  Pencil,
  Trash2,
  Upload
} from 'lucide-react';
import { getAllExampleThumbnails } from '../utils/thumbnailGenerator';
import { hasApiKey } from '../agent/geminiAgent';
import { SavedModelEntry } from '../utils/savedModels';
import { AboutModal } from './AboutModal';
import examplesManifest from '../specs/examples.json';

interface ExamplePrompt {
  id: string;
  specId: string;
  title: string;
  subtitle?: string;
  category: string;
  defaultSpecies: WoodSpecies;
  openGroupKeys?: string[];
  isExploded?: boolean;
}

const EXAMPLE_PROMPTS: ExamplePrompt[] = examplesManifest as ExamplePrompt[];

interface StartPageProps {
  onSelectPrompt: (
    specId: string,
    species?: WoodSpecies,
    viewState?: { openGroupKeys?: string[]; isExploded?: boolean }
  ) => void;
  onStartCustomPrompt?: (prompt: string) => void;
  onImportModel?: () => void;
  onOpenApiKeyModal?: () => void;
  onOpenFeedback?: () => void;
  onClose?: () => void;
  hasActiveModel?: boolean;
  activeSpecName?: string;
  savedModels?: SavedModelEntry[];
  onSelectSavedModel?: (entry: SavedModelEntry) => void;
  onDeleteSavedModel?: (id: string) => void;
  onRenameSavedModel?: (id: string, nextName: string) => void;
  onToggleArchiveSavedModel?: (id: string, archived: boolean) => void;
  onPromoteSavedModel?: (entry: SavedModelEntry) => void;
  onRenameExample?: (specId: string, nextTitle: string) => void;
  onUpdateExampleSubtitle?: (specId: string, nextSubtitle: string) => void;
  onDeleteExample?: (specId: string) => void;
  onReorderExamples?: (specIds: string[]) => void;
  exampleSpeciesOverrides?: Record<string, WoodSpecies>;
  exampleViewStateOverrides?: Record<string, { openGroupKeys?: string[]; isExploded?: boolean }>;
}

const ROTATING_PROMPT_IDEAS = [
  '60-inch walnut credenza with drawers and open shelves',
  '72-inch white oak dining table with tapered legs and chamfered edge',
  'Shaker cherry writing desk with a pencil drawer and tapered legs',
  'Minimalist maple entryway bench with slatted lower shelf',
  '48-inch painted sage bookcase with white oak top and plinth base',
  'Round walnut breakfast table on a tapered pedestal base',
];

/** Landing page with custom prompt input, saved pieces, example project cards, and Gemini API key status. */
export const StartPage: React.FC<StartPageProps> = ({
  onSelectPrompt,
  onStartCustomPrompt,
  onImportModel,
  onOpenApiKeyModal,
  onOpenFeedback,
  onClose,
  hasActiveModel = false,
  activeSpecName,
  savedModels = [],
  onSelectSavedModel,
  onDeleteSavedModel,
  onRenameSavedModel,
  onToggleArchiveSavedModel,
  onPromoteSavedModel,
  onRenameExample,
  onUpdateExampleSubtitle,
  onDeleteExample,
  onReorderExamples,
  exampleSpeciesOverrides,
  exampleViewStateOverrides,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [isPromptFocused, setIsPromptFocused] = useState(false);
  const [placeholderIdx, setPlaceholderIdx] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [exampleTitleOverrides, setExampleTitleOverrides] = useState<Record<string, string>>({});
  const [exampleSubtitleOverrides, setExampleSubtitleOverrides] = useState<Record<string, string>>({});
  const [deletedExampleIds, setDeletedExampleIds] = useState<Record<string, boolean>>({});
  const [showArchivedPieces, setShowArchivedPieces] = useState(false);
  const [orderedExamples, setOrderedExamples] = useState<ExamplePrompt[]>(EXAMPLE_PROMPTS);
  const [draggedSpecId, setDraggedSpecId] = useState<string | null>(null);
  const [dragOverSpecId, setDragOverSpecId] = useState<string | null>(null);
  const didDragRef = useRef(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isAboutOpen, setIsAboutOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isMenuOpen]);

  const renderEditableTitle = (
    itemKey: string,
    title: string,
    onCommit?: (nextTitle: string) => void
  ) => {
    if (editingId === itemKey) {
      return (
        <input
          type="text"
          autoFocus
          value={editingTitle}
          onChange={(e) => setEditingTitle(e.target.value)}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
              e.preventDefault();
              if (onCommit && editingTitle.trim()) {
                onCommit(editingTitle.trim());
              }
              setEditingId(null);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              setEditingId(null);
            }
          }}
          onBlur={() => {
            if (onCommit && editingTitle.trim()) {
              onCommit(editingTitle.trim());
            }
            setEditingId(null);
          }}
          aria-label={`Rename ${title}`}
          className="w-full font-serif text-2xl text-stone-900 bg-stone-50 border border-stone-300 rounded px-2 py-0.5 focus:outline-none focus:border-stone-900"
        />
      );
    }

    return (
      <h3 className="font-serif text-2xl text-stone-900 group-hover:text-amber-950 transition-colors flex items-center justify-between gap-2">
        <span className="truncate">{title}</span>
        <span className="flex items-center gap-1.5 flex-shrink-0">
          {onCommit && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setEditingId(itemKey);
                setEditingTitle(title);
              }}
              title={`Rename ${title}`}
              aria-label={`Rename ${title}`}
              className="p-1 text-stone-400 hover:text-stone-900 hover:bg-stone-100 rounded opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
          <ArrowUpRight className="w-4 h-4 text-stone-400 group-hover:text-stone-900 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
        </span>
      </h3>
    );
  };

  const renderEditableSubtitle = (
    itemKey: string,
    subtitle: string,
    title: string,
    onCommit?: (nextSubtitle: string) => void
  ) => {
    if (editingId === itemKey) {
      return (
        <input
          type="text"
          autoFocus
          value={editingTitle}
          placeholder="Add a subtitle..."
          onChange={(e) => setEditingTitle(e.target.value)}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
              e.preventDefault();
              onCommit?.(editingTitle.trim());
              setEditingId(null);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              setEditingId(null);
            }
          }}
          onBlur={() => {
            onCommit?.(editingTitle.trim());
            setEditingId(null);
          }}
          aria-label={`Edit subtitle for ${title}`}
          className="w-full mt-1.5 text-sm text-stone-600 bg-stone-50 border border-stone-300 rounded px-2 py-0.5 focus:outline-none focus:border-stone-900"
        />
      );
    }

    if (!subtitle && !onCommit) return null;

    if (!subtitle && onCommit) {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setEditingId(itemKey);
            setEditingTitle('');
          }}
          className="mt-1.5 text-xs text-stone-400 hover:text-stone-700 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
        >
          + Add subtitle
        </button>
      );
    }

    return (
      <p
        onClick={
          onCommit
            ? (e) => {
                e.stopPropagation();
                setEditingId(itemKey);
                setEditingTitle(subtitle);
              }
            : undefined
        }
        title={onCommit ? 'Click to edit subtitle (localhost dev only)' : undefined}
        className={`mt-1.5 text-sm text-stone-500 leading-snug ${
          onCommit ? 'hover:text-stone-800 cursor-text' : ''
        }`}
      >
        {subtitle}
      </p>
    );
  };
  const [placeholderVisible, setPlaceholderVisible] = useState(true);
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});

  // Smoothly cycle evocative prompt ideas until the user focuses or types
  useEffect(() => {
    if (isPromptFocused || searchQuery.length > 0) return;
    let swapTimer: ReturnType<typeof setTimeout> | undefined;
    const interval = setInterval(() => {
      setPlaceholderVisible(false);
      swapTimer = setTimeout(() => {
        setPlaceholderIdx((i) => (i + 1) % ROTATING_PROMPT_IDEAS.length);
        setPlaceholderVisible(true);
      }, 300);
    }, 3800);
    return () => {
      clearInterval(interval);
      if (swapTimer) clearTimeout(swapTimer);
    };
  }, [isPromptFocused, searchQuery]);

  // Generate or load 3D model thumbnails for each example card
  useEffect(() => {

    try {
      const cached = sessionStorage.getItem('jm_woodworking_thumbnails_v4');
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
        sessionStorage.setItem('jm_woodworking_thumbnails_v4', JSON.stringify(generated));
      } catch (_) {}
    }, 10);

    return () => clearTimeout(timer);
  }, []);

  // Example prompts gallery is always preserved as inspiration
  const filteredPrompts = orderedExamples;
  const visibleSavedModels = savedModels.filter((m) => !m.archived);
  const archivedSavedModels = savedModels.filter((m) => m.archived);
  const displayedSavedModels = showArchivedPieces ? savedModels : visibleSavedModels;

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
      <header className="w-full max-w-6xl px-4 sm:px-8 py-5 sm:py-8 flex items-center justify-between gap-3 border-b border-stone-200/90">
        <a
          href="https://www.jaredmacdonald.com"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex flex-col justify-center border border-stone-300/90 hover:border-stone-500 bg-white/80 px-2.5 py-2 rounded-sm transition-colors flex-shrink-0 group/logo"
        >
          <span className="font-sans text-[10px] sm:text-[11px] font-semibold tracking-[0.06em] uppercase text-stone-900 group-hover/logo:text-stone-700 leading-tight whitespace-nowrap">
            Jared MacDonald
          </span>
          <span className="font-sans pl-2.5 text-[9px] sm:text-[10px] font-medium tracking-[0.12em] uppercase text-stone-600 leading-tight mt-0.5 whitespace-nowrap">
            Woodworking
          </span>
          <span className="font-sans pl-2.5 text-[9px] sm:text-[10px] font-medium tracking-[0.08em] uppercase text-stone-400 leading-tight mt-0.5 whitespace-nowrap">
            Modeling Tool
          </span>
        </a>

        <div className="flex items-center gap-2 flex-shrink-0">
          {onOpenFeedback && (
            <button
              type="button"
              onClick={() => {
                setIsMenuOpen(false);
                onOpenFeedback();
              }}
              className="h-9 px-3.5 bg-white hover:bg-stone-50 border border-stone-200 hover:border-stone-400 rounded-lg shadow-2xs text-xs font-medium text-stone-700 hover:text-stone-900 transition-all duration-150 cursor-pointer"
            >
              Feedback
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setIsMenuOpen(false);
              setIsAboutOpen(true);
            }}
            className="h-9 px-3.5 bg-white hover:bg-stone-50 border border-stone-200 hover:border-stone-400 rounded-lg shadow-2xs text-xs font-medium text-stone-700 hover:text-stone-900 transition-all duration-150 cursor-pointer"
          >
            About
          </button>

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setIsMenuOpen((prev) => !prev)}
              aria-label="Open menu"
              aria-expanded={isMenuOpen}
              className="h-9 w-9 bg-white hover:bg-stone-50 border border-stone-200 hover:border-stone-400 rounded-lg shadow-2xs transition-all duration-150 cursor-pointer flex items-center justify-center"
              title="Menu"
            >
              <Menu className="w-4 h-4 text-stone-700" />
            </button>

            {isMenuOpen && (
              <div className="absolute right-0 mt-2 w-64 bg-white border border-stone-200 rounded-xl shadow-lg py-1.5 z-50 text-left">
                {onOpenApiKeyModal && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMenuOpen(false);
                      onOpenApiKeyModal();
                    }}
                    className="w-full px-3.5 py-2.5 text-xs text-stone-800 hover:bg-stone-50 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <span className="flex items-center gap-2.5 font-medium">
                      <Key className={`w-3.5 h-3.5 ${hasApiKey() ? 'text-emerald-600' : 'text-stone-400'}`} />
                      <span>Studio Passcode</span>
                    </span>
                    <span className={`text-[10px] font-mono uppercase ${hasApiKey() ? 'text-emerald-600' : 'text-stone-400'}`}>
                      {hasApiKey() ? 'Connected' : 'Enter Code'}
                    </span>
                  </button>
                )}

                {archivedSavedModels.length > 0 && (
                  <>
                    {onImportModel && (
                  <>
                    <div className="my-1 border-t border-stone-100" />
                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        onImportModel();
                      }}
                      className="w-full px-3.5 py-2.5 text-xs text-stone-800 hover:bg-stone-50 flex items-center gap-2.5 font-medium cursor-pointer transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5 text-stone-500" />
                      <span>Import Model</span>
                    </button>
                  </>
                )}

                <div className="my-1 border-t border-stone-100" />
                    <button
                      type="button"
                      onClick={() => {
                        setShowArchivedPieces((prev) => !prev);
                        setIsMenuOpen(false);
                      }}
                      className="w-full px-3.5 py-2.5 text-xs text-stone-800 hover:bg-stone-50 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                    >
                      <span className="flex items-center gap-2.5 font-medium">
                        {showArchivedPieces ? (
                          <ArchiveRestore className="w-3.5 h-3.5 text-stone-500" />
                        ) : (
                          <Archive className="w-3.5 h-3.5 text-stone-500" />
                        )}
                        <span>{showArchivedPieces ? 'Hide Archived Pieces' : 'Show Archived Pieces'}</span>
                      </span>
                      <span className="text-[10px] font-mono text-stone-400">
                        {archivedSavedModels.length}
                      </span>
                    </button>
                  </>
                )}

                {onImportModel && (
                  <>
                    <div className="my-1 border-t border-stone-100" />
                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        onImportModel();
                      }}
                      className="w-full px-3.5 py-2.5 text-xs text-stone-800 hover:bg-stone-50 flex items-center gap-2.5 font-medium cursor-pointer transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5 text-stone-500" />
                      <span>Import Model</span>
                    </button>
                  </>
                )}

                <div className="my-1 border-t border-stone-100" />

                <a
                  href="https://www.jaredmacdonald.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setIsMenuOpen(false)}
                  className="w-full px-3.5 py-2.5 text-xs text-stone-800 hover:bg-stone-50 flex items-center justify-between gap-2 font-medium transition-colors"
                >
                  <span>Jared MacDonald Woodworking</span>
                  <ExternalLink className="w-3.5 h-3.5 text-stone-400" />
                </a>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="w-full max-w-5xl px-6 sm:px-8 pt-10 sm:pt-14 pb-12 flex flex-col items-center text-center">
        <h1 className="font-serif text-3xl sm:text-5xl text-stone-900 font-normal tracking-tight mb-3 leading-tight">
          What do you want to build?
        </h1>
        <p className="text-sm sm:text-base text-stone-600 max-w-2xl mb-7 leading-relaxed font-normal">
          A design tool for woodworkers by a woodworker. Describe a piece, refine its dimensions, joinery, or species in 3D, and generate cut lists and photographic renderings.
        </p>

        {/* Prompt Bar */}
        <form 
          onSubmit={handleCustomPromptSubmit}
          className="w-full max-w-2xl mb-4"
        >
          <div className="relative flex items-center bg-white border border-stone-300 hover:border-stone-400 focus-within:border-stone-900 focus-within:ring-2 focus-within:ring-stone-900/15 rounded-lg shadow-sm transition-all duration-150">
            {!searchQuery && !isPromptFocused && (
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute left-4 right-28 text-left text-base sm:text-sm text-stone-400 font-normal truncate transition-opacity duration-300 ${
                  placeholderVisible ? 'opacity-100' : 'opacity-0'
                }`}
              >
                {ROTATING_PROMPT_IDEAS[placeholderIdx]}
              </span>
            )}
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => setIsPromptFocused(true)}
              onBlur={() => setIsPromptFocused(false)}
              placeholder={isPromptFocused ? 'Describe a piece of furniture...' : ''}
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

        {/* My Pieces Section */}
        {displayedSavedModels.length > 0 && onSelectSavedModel && (
          <div className="w-full mb-12">
            <div className="w-full flex items-baseline justify-between pb-3 mb-6 border-b border-stone-300/80">
              <h2 className="font-serif text-xl sm:text-2xl font-normal text-stone-900 tracking-tight">
                My Pieces
              </h2>
              {archivedSavedModels.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowArchivedPieces((prev) => !prev)}
                  className="text-xs text-stone-500 hover:text-stone-900 transition-colors cursor-pointer"
                >
                  {showArchivedPieces
                    ? 'Hide Archived'
                    : `Show Archived (${archivedSavedModels.length})`}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full text-left">
              {displayedSavedModels.map((entry) => (
                <div
                  key={entry.id}
                  onClick={() => onSelectSavedModel(entry)}
                  className={`group bg-white border border-stone-200 hover:border-stone-900 p-6 rounded-lg transition-all duration-200 cursor-pointer flex flex-col justify-between hover:shadow-md active:scale-[0.99] relative ${
                    entry.archived ? 'opacity-75' : ''
                  }`}
                >
                  <div>
                    <div className="w-full h-52 bg-[#f5f4ef] rounded-md overflow-hidden mb-5 border border-stone-200/70 flex items-center justify-center relative group-hover:border-stone-400 transition-colors">
                      {entry.thumbnailDataUrl ? (
                        <img
                          src={entry.thumbnailDataUrl}
                          alt={entry.name}
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                        />
                      ) : (
                        <div className="flex flex-col items-center justify-center text-stone-400 space-y-1.5">
                          <Box className="w-6 h-6 opacity-50 text-stone-500" />
                          <span className="text-[10px] font-mono uppercase tracking-widest text-stone-400">
                            {entry.spec.parts.length} Parts
                          </span>
                        </div>
                      )}
                      {import.meta.env.DEV && onPromoteSavedModel && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onPromoteSavedModel(entry);
                          }}
                          title="Promote to Example (localhost dev only)"
                          aria-label={`Promote ${entry.name} to Example`}
                          className="absolute top-2.5 left-2.5 flex items-center space-x-1 px-2 py-1 bg-amber-50/95 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-md text-[10px] font-medium opacity-0 group-hover:opacity-100 transition-all cursor-pointer shadow-xs"
                        >
                          <ArrowUpCircle className="w-3.5 h-3.5 text-amber-700" />
                          <span>Promote to Example</span>
                        </button>
                      )}
                      {(onToggleArchiveSavedModel || onDeleteSavedModel) && (
                        <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-all">
                          {onToggleArchiveSavedModel && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleArchiveSavedModel(entry.id, !entry.archived);
                              }}
                              title={entry.archived ? 'Restore piece to My Pieces' : 'Archive / hide piece'}
                              aria-label={entry.archived ? `Unarchive ${entry.name}` : `Archive ${entry.name}`}
                              className="p-1.5 bg-white/90 hover:bg-stone-100 text-stone-400 hover:text-stone-800 border border-stone-200 hover:border-stone-300 rounded-md transition-all cursor-pointer"
                            >
                              {entry.archived ? (
                                <ArchiveRestore className="w-3.5 h-3.5" />
                              ) : (
                                <Archive className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                          {onDeleteSavedModel && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteSavedModel(entry.id);
                              }}
                              title="Delete saved piece"
                              aria-label={`Delete ${entry.name}`}
                              className="p-1.5 bg-white/90 hover:bg-red-50 text-stone-400 hover:text-red-600 border border-stone-200 hover:border-red-200 rounded-md transition-all cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="mb-2 flex items-center justify-between text-[10px] font-mono tracking-widest uppercase text-stone-500 font-medium">
                      <span>{new Date(entry.updatedAt).toLocaleDateString()}</span>
                      {entry.archived && (
                        <span className="px-1.5 py-0.5 rounded bg-stone-100 text-stone-500 border border-stone-200">
                          Archived
                        </span>
                      )}
                    </div>

                    {renderEditableTitle(
                      `saved:${entry.id}`,
                      entry.name,
                      onRenameSavedModel ? (next) => onRenameSavedModel(entry.id, next) : undefined
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Section Header */}
        <div className="w-full flex items-baseline justify-between pb-3 mb-6 border-b border-stone-300/80">
          <h2 className="font-serif text-xl sm:text-2xl font-normal text-stone-900 tracking-tight">
            Examples
          </h2>
        </div>

        {/* Examples Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full text-left">
          {filteredPrompts.filter(ex => !deletedExampleIds[ex.specId]).map((example) => {
            const thumbnail = thumbnails[example.specId];
            const canReorder = Boolean(import.meta.env.DEV && onReorderExamples);
            const isDragging = draggedSpecId === example.specId;
            const isDragOver = dragOverSpecId === example.specId && draggedSpecId !== example.specId;
            return (
              <div
                key={example.id}
                draggable={
                  canReorder &&
                  editingId !== `example:${example.specId}` &&
                  editingId !== `example-subtitle:${example.specId}`
                }
                onDragStart={(e) => {
                  if (!canReorder) return;
                  didDragRef.current = true;
                  setDraggedSpecId(example.specId);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', example.specId);
                }}
                onDragOver={(e) => {
                  if (!canReorder || !draggedSpecId || draggedSpecId === example.specId) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverSpecId !== example.specId) {
                    setDragOverSpecId(example.specId);
                  }
                }}
                onDragLeave={() => {
                  if (dragOverSpecId === example.specId) {
                    setDragOverSpecId(null);
                  }
                }}
                onDrop={(e) => {
                  if (!canReorder) return;
                  e.preventDefault();
                  const sourceId = draggedSpecId || e.dataTransfer.getData('text/plain');
                  setDragOverSpecId(null);
                  setDraggedSpecId(null);
                  if (!sourceId || sourceId === example.specId) return;
                  setOrderedExamples((prev) => {
                    const fromIdx = prev.findIndex((item) => item.specId === sourceId);
                    const toIdx = prev.findIndex((item) => item.specId === example.specId);
                    if (fromIdx < 0 || toIdx < 0) return prev;
                    const next = [...prev];
                    const [moved] = next.splice(fromIdx, 1);
                    next.splice(toIdx, 0, moved);
                    onReorderExamples?.(next.map((item) => item.specId));
                    return next;
                  });
                }}
                onDragEnd={() => {
                  setDraggedSpecId(null);
                  setDragOverSpecId(null);
                  setTimeout(() => {
                    didDragRef.current = false;
                  }, 50);
                }}
                onClick={() => {
                  if (didDragRef.current) return;
                  const viewOverride = exampleViewStateOverrides?.[example.specId];
                  onSelectPrompt(
                    example.specId,
                    exampleSpeciesOverrides?.[example.specId] ?? example.defaultSpecies,
                    {
                      openGroupKeys: viewOverride?.openGroupKeys ?? example.openGroupKeys,
                      isExploded: viewOverride?.isExploded ?? example.isExploded,
                    }
                  );
                }}
                className={`group bg-white border p-6 rounded-lg transition-all duration-200 flex flex-col justify-between hover:shadow-md active:scale-[0.99] ${
                  canReorder ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                } ${
                  isDragOver
                    ? 'border-stone-900 ring-2 ring-stone-900/20'
                    : 'border-stone-200 hover:border-stone-900'
                } ${isDragging ? 'opacity-50' : ''}`}
              >
                <div>
                  {/* Model 3D Showcase Thumbnail */}
                  <div className="w-full h-52 bg-[#f5f4ef] rounded-md overflow-hidden mb-5 border border-stone-200/70 flex items-center justify-center relative group-hover:border-stone-400 transition-colors">
                    {thumbnail ? (
                      <img
                        src={thumbnail}
                        alt={example.title}
                        draggable={false}
                        className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-[1.04]"
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center text-stone-400 space-y-1.5">
                        <Box className="w-5 h-5 animate-pulse opacity-40 text-stone-500" />
                        <span className="text-[9px] font-mono uppercase tracking-widest text-stone-400">Rendering 3D Model…</span>
                      </div>
                    )}
                    {canReorder && (
                      <div
                        title="Drag to reorder example (localhost dev only)"
                        className="absolute top-2.5 left-2.5 p-1 bg-white/90 text-stone-400 border border-stone-200 rounded-md opacity-0 group-hover:opacity-100 transition-all pointer-events-none"
                      >
                        <GripVertical className="w-3.5 h-3.5" />
                      </div>
                    )}
                    {import.meta.env.DEV && onDeleteExample && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const title = exampleTitleOverrides[example.specId] ?? example.title;
                          if (window.confirm(`Delete example "${title}" from the repo?`)) {
                            setDeletedExampleIds(prev => ({ ...prev, [example.specId]: true }));
                            onDeleteExample(example.specId);
                          }
                        }}
                        title="Delete example (localhost dev only)"
                        aria-label={`Delete example ${example.title}`}
                        className="absolute top-2.5 right-2.5 p-1.5 bg-white/90 hover:bg-red-50 text-stone-400 hover:text-red-600 border border-stone-200 hover:border-red-200 rounded-md opacity-0 group-hover:opacity-100 transition-all cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Title */}
                  {renderEditableTitle(
                    `example:${example.specId}`,
                    exampleTitleOverrides[example.specId] ?? example.title,
                    onRenameExample
                      ? (next) => {
                          setExampleTitleOverrides(prev => ({ ...prev, [example.specId]: next }));
                          onRenameExample(example.specId, next);
                        }
                      : undefined
                  )}
                  {/* Subtitle */}
                  {renderEditableSubtitle(
                    `example-subtitle:${example.specId}`,
                    exampleSubtitleOverrides[example.specId] ?? example.subtitle ?? '',
                    exampleTitleOverrides[example.specId] ?? example.title,
                    onUpdateExampleSubtitle
                      ? (next) => {
                          setExampleSubtitleOverrides(prev => ({ ...prev, [example.specId]: next }));
                          onUpdateExampleSubtitle(example.specId, next);
                        }
                      : undefined
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </main>

      {/* Editorial Footer */}
      <footer className="w-full border-t border-stone-200/80 py-8 px-4 text-center font-sans">
        <div className="text-[11px] tracking-[0.04em] uppercase text-stone-400 font-medium">
          © Copyright{' '}
          <a
            href="https://www.jaredmacdonald.com"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-stone-700 hover:underline transition-colors"
          >
            Jared MacDonald Woodworking
          </a>
        </div>
        <p className="mt-2 text-xs text-stone-600 normal-case tracking-normal font-normal">
          Beta analytics: anonymous feature usage only. No prompts, designs, or personal info are collected.
        </p>
      </footer>
      <AboutModal isOpen={isAboutOpen} onClose={() => setIsAboutOpen(false)} />
    </div>
  );
};
