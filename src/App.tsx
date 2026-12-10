import React, { useState, useEffect, useRef } from 'react';
import { FurnitureSpec, WoodSpecies } from './types/furniture';
import { getPrimaryWoodSpecies } from './types/woodSpecies';
import { Viewport3D } from './components/Viewport3D';
import { downloadCanvasPng, downloadBlueprintFile } from './utils/export';
import { BUILTIN_SPECS, SPEC_LIST } from './specs';
import { ChevronDown, Layers, ClipboardList, Trees, FileText, Home, Ruler, Camera, SlidersHorizontal, Key, X } from 'lucide-react';
import { CutListModal } from './components/CutListModal';
import { StartPage } from './components/StartPage';
import { RefinementBar } from './components/RefinementBar';
import { ApiKeyModal } from './components/ApiKeyModal';
import { generateFurnitureModel, refineFurnitureModel, consumeStudioInviteFromUrl, prewarmGeminiModels } from './agent/geminiAgent';

interface HistoryEntry {
  spec: FurnitureSpec;
  species: WoodSpecies;
  craftsmanNote: string;
  suggestedFollowUps: string[];
  activePrompt: string;
}

/**
 * Root application component managing the start page, 3D woodworking viewport,
 * Gemini AI refinement loop, undo history, and cut-list/API modals.
 */
export function App() {
  const [selectedSpecId, setSelectedSpecId] = useState<string>('credenza');
  const [spec, setSpec] = useState<FurnitureSpec>(BUILTIN_SPECS['credenza']);
  const [primarySpecies, setPrimarySpecies] = useState<WoodSpecies>('walnut');
  const [wireframe, setWireframe] = useState(false);
  const [showDimensions, setShowDimensions] = useState(false);
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [photoDownloaded, setPhotoDownloaded] = useState(false);
  const [blueprintDownloaded, setBlueprintDownloaded] = useState(false);
  const [isToolsMenuOpen, setIsToolsMenuOpen] = useState(false);
  const viewportCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isCutListModalOpen, setIsCutListModalOpen] = useState(false);
  const [isApiKeyModalOpen, setIsApiKeyModalOpen] = useState(false);
  const [apiKeyVersion, setApiKeyVersion] = useState(0);
  const [showStartPage, setShowStartPage] = useState(true);

  // Agent State
  const [isInitialCrafting, setIsInitialCrafting] = useState(false);
  const [isProcessingPrompt, setIsProcessingPrompt] = useState(false);
  const [activePrompt, setActivePrompt] = useState<string>('');
  const [processingMessage, setProcessingMessage] = useState<string>('Crafting model with Gemini...');
  const [craftsmanNote, setCraftsmanNote] = useState<string>(
    'Mid-Century Credenza with clean casework and sliding doors.'
  );
  const [apiError, setApiError] = useState<string | null>(null);
  const [suggestedFollowUps, setSuggestedFollowUps] = useState<string[]>([
    'Make it 24 inches wide',
    'Taper the keys',
    'Change wood to Walnut',
    'Make it deeper'
  ]);
  const [conversationHistory, setConversationHistory] = useState<string[]>([]);
  const [historyStack, setHistoryStack] = useState<HistoryEntry[]>([]);

  // Consume ?studio=PASSCODE invite links on first mount
  useEffect(() => {
    if (consumeStudioInviteFromUrl()) {
      setApiKeyVersion(v => v + 1);
    }
  }, []);

  // Pre-warm Gemini model discovery cache on startup / key updates
  useEffect(() => {
    prewarmGeminiModels();
  }, [apiKeyVersion]);

  // Synchronize with browser Back / Forward buttons (PopState API)
  useEffect(() => {
    // Initialize base history state on first mount
    if (!window.history.state) {
      window.history.replaceState({ page: showStartPage ? 'home' : 'model', specId: selectedSpecId }, '');
    }

    const handlePopState = (event: PopStateEvent) => {
      if (event.state && event.state.page === 'home') {
        setShowStartPage(true);
      } else if (event.state && event.state.page === 'model') {
        if (event.state.specId && BUILTIN_SPECS[event.state.specId]) {
          setSelectedSpecId(event.state.specId);
          setSpec(BUILTIN_SPECS[event.state.specId]);
          setHistoryStack([]);
          setConversationHistory([]);
          setApiError(null);
        }
        setShowStartPage(false);
      } else {
        setShowStartPage(true);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleSelectSpec = (specId: string) => {
    setSelectedSpecId(specId);
    if (BUILTIN_SPECS[specId]) {
      setSpec(BUILTIN_SPECS[specId]);
      setSelectedPartId(null);
      setHistoryStack([]);
      setConversationHistory([]);
      setApiError(null);
      setCraftsmanNote(`Loaded ${BUILTIN_SPECS[specId].name}. How would you like to refine it?`);
      setSuggestedFollowUps([
        'Make it 6 inches wider',
        'Taper the legs',
        'Change wood to Walnut',
        'Add a lower shelf'
      ]);
    }
  };

  const handleSelectPrompt = (specId: string, species?: WoodSpecies) => {
    setSelectedSpecId(specId);
    if (BUILTIN_SPECS[specId]) {
      setSpec(BUILTIN_SPECS[specId]);
      setSelectedPartId(null);
      setHistoryStack([]);
      setConversationHistory([]);
      setApiError(null);
      setActivePrompt(BUILTIN_SPECS[specId].name);
      setCraftsmanNote(`Loaded ${BUILTIN_SPECS[specId].name}. You can now refine every dimension and wood species below.`);
      setSuggestedFollowUps([
        'Make it 6 inches wider',
        'Taper the legs',
        'Change wood to Walnut',
        'Add a lower shelf'
      ]);
    }
    if (species) {
      setPrimarySpecies(species);
    }
    window.history.pushState({ page: 'model', specId }, '');
    setShowStartPage(false);
  };

  /**
   * Start generative flow from home screen prompt
   */
  const handleStartCustomPrompt = async (prompt: string) => {
    setActivePrompt(prompt);
    setApiError(null);
    setIsInitialCrafting(true);
    setIsProcessingPrompt(true);
    setProcessingMessage(`Crafting "${prompt}" with Gemini...`);
    window.history.pushState({ page: 'model', specId: 'custom' }, '');
    setShowStartPage(false);
    setSelectedSpecId('custom');
    // Initialize fresh history stack for the new custom piece
    setHistoryStack([]);

    try {
      const result = await generateFurnitureModel(prompt, primarySpecies);

      setSpec(result.spec);
      setPrimarySpecies(result.species);
      setCraftsmanNote(result.craftsmanNote);
      setSuggestedFollowUps(result.suggestedFollowUps);
      setSelectedSpecId('custom');
      setConversationHistory([`User: ${prompt}`, `Craftsman: ${result.craftsmanNote}`]);
    } catch (err: any) {
      console.error('Error generating model:', err);
      setApiError(err?.message || 'Unable to connect to Gemini AI. Please try again.');
    } finally {
      setIsInitialCrafting(false);
      setIsProcessingPrompt(false);
    }
  };

  /**
   * Refine current model from in-viewport bottom prompt bar
   */
  const handleRefine = async (refinementPrompt: string) => {
    setActivePrompt(refinementPrompt);
    setApiError(null);
    setIsProcessingPrompt(true);
    setProcessingMessage(refinementPrompt);

    const previousSnapshot: HistoryEntry = {
      spec,
      species: primarySpecies,
      craftsmanNote,
      suggestedFollowUps,
      activePrompt
    };

    try {
      const result = await refineFurnitureModel(
        refinementPrompt,
        spec,
        primarySpecies,
        conversationHistory
      );

      setHistoryStack(prev => [...prev, previousSnapshot]);
      setSpec(result.spec);
      setPrimarySpecies(result.species);
      setCraftsmanNote(result.craftsmanNote);
      setSuggestedFollowUps(result.suggestedFollowUps);
      setSelectedSpecId('custom');
      setConversationHistory(prev => [
        ...prev,
        `User: ${refinementPrompt}`,
        `Craftsman: ${result.craftsmanNote}`
      ]);
    } catch (err: any) {
      console.error('Error refining model:', err);
      setApiError(err?.message || 'Unable to connect to Gemini AI. Please try again.');
    } finally {
      setIsProcessingPrompt(false);
    }
  };

  /**
   * Undo previous refinement step
   */
  const handleUndo = () => {
    if (historyStack.length === 0) return;
    const previous = historyStack[historyStack.length - 1];
    setHistoryStack(prev => prev.slice(0, -1));
    setSpec(previous.spec);
    setPrimarySpecies(previous.species);
    setCraftsmanNote(previous.craftsmanNote);
    setSuggestedFollowUps(previous.suggestedFollowUps);
    setActivePrompt(previous.activePrompt);
  };

  const handleReturnHome = () => {
    setShowStartPage(true);
    if (window.history.state && window.history.state.page === 'model') {
      window.history.pushState({ page: 'home' }, '');
    }
  };

  const handleTakePhoto = () => {
    if (!viewportCanvasRef.current) return;
    downloadCanvasPng(viewportCanvasRef.current, spec.name);
    setPhotoDownloaded(true);
    setTimeout(() => setPhotoDownloaded(false), 2000);
  };

  const handleExportBlueprint = () => {
    downloadBlueprintFile(spec);
    setBlueprintDownloaded(true);
    setTimeout(() => setBlueprintDownloaded(false), 2000);
  };

  return (
    <div className="relative w-screen h-[100dvh] bg-[#f5f4ef] overflow-hidden select-none">
      {/* Top Left Navigation - Return to Home Page */}
      <div className="absolute top-4 left-4 sm:top-5 sm:left-6 z-20 flex items-center space-x-3">
        {/* Home Button */}
        <button
          onClick={handleReturnHome}
          aria-label="Return to Home"
          className="p-2.5 bg-white/95 hover:bg-white text-stone-700 hover:text-stone-950 border border-stone-200/90 hover:border-stone-400 rounded-lg shadow-sm backdrop-blur-md transition-all duration-150 active:scale-95 cursor-pointer"
          title="Return to Home"
        >
          <Home className="w-4 h-4" />
        </button>

        <div className="hidden sm:block h-4 w-px bg-stone-300/80" />

        {/* Studio Masthead Link (hidden on narrow mobile screens to avoid overlap) */}
        <button
          onClick={handleReturnHome}
          className="hidden sm:block text-left group cursor-pointer focus:outline-none transition-all duration-150"
          title="Return to Home Page"
        >
          <span className="font-serif tracking-[0.22em] text-xs uppercase font-semibold text-stone-900 group-hover:text-stone-600 block transition-colors">
            Jared MacDonald Woodworking
          </span>
          <span className="text-[10px] tracking-[0.16em] uppercase text-stone-400 group-hover:text-stone-800 block mt-0.5 transition-colors">
            Furniture Modeling Tool
          </span>
        </button>
      </div>

      {/* Collapsible Tools Menu (Mobile & Desktop) */}
      <div className="absolute top-4 right-4 sm:top-5 sm:right-6 z-30 flex flex-col items-end">
        <button
          type="button"
          onClick={() => setIsToolsMenuOpen(prev => !prev)}
          aria-label="Toggle workshop tools menu"
          className="flex items-center space-x-1.5 px-3 py-2 bg-white/95 hover:bg-white text-stone-800 border border-stone-200/90 hover:border-stone-400 rounded-lg shadow-sm backdrop-blur-md text-xs font-medium transition-all cursor-pointer"
        >
          {isToolsMenuOpen ? <X className="w-4 h-4" /> : <SlidersHorizontal className="w-4 h-4" />}
          <span>Tools</span>
        </button>

        {isToolsMenuOpen && (
          <div className="mt-2 w-56 bg-white/95 backdrop-blur-md border border-stone-200 rounded-xl shadow-xl p-2.5 flex flex-col gap-2">
            {/* Model Select */}
            <div className="relative flex items-center w-full">
              <Layers className="w-3.5 h-3.5 text-stone-500 absolute left-3 pointer-events-none" />
              <select
                aria-label="Select Piece"
                value={selectedSpecId}
                disabled={isProcessingPrompt}
                onChange={(e) => { handleSelectSpec(e.target.value); setIsToolsMenuOpen(false); }}
                className="w-full appearance-none bg-stone-50 hover:bg-stone-100 text-stone-900 border border-stone-200 rounded-lg text-xs font-medium pl-8 pr-7 py-2 truncate cursor-pointer"
              >
                {selectedSpecId === 'custom' && (
                  <option value="custom">Custom: {spec.name}</option>
                )}
                {SPEC_LIST.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-stone-400 absolute right-2.5 pointer-events-none" />
            </div>

            {/* Wood Species Select */}
            <div className="relative flex items-center w-full">
              <Trees className="w-3.5 h-3.5 text-stone-500 absolute left-3 pointer-events-none" />
              <select
                aria-label="Wood Species"
                value={primarySpecies}
                disabled={isProcessingPrompt}
                onChange={(e) => { setPrimarySpecies(e.target.value as WoodSpecies); setIsToolsMenuOpen(false); }}
                className="w-full appearance-none bg-stone-50 hover:bg-stone-100 text-stone-900 border border-stone-200 rounded-lg text-xs font-medium pl-8 pr-7 py-2 cursor-pointer"
              >
                {getPrimaryWoodSpecies().map(s => (
                  <option key={s.id} value={s.id}>{s.getShortName()}</option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-stone-400 absolute right-2.5 pointer-events-none" />
            </div>

            <button
              type="button"
              onClick={() => { setShowDimensions(!showDimensions); setIsToolsMenuOpen(false); }}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                showDimensions ? 'bg-stone-900 text-white border-stone-900' : 'bg-stone-50 hover:bg-stone-100 text-stone-800 border-stone-200'
              }`}
            >
              <span className="flex items-center space-x-2"><Ruler className="w-3.5 h-3.5" /><span>Dimensions</span></span>
              <span className="text-[10px] font-mono">{showDimensions ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => { setIsCutListModalOpen(true); setIsToolsMenuOpen(false); }}
              className="w-full flex items-center space-x-2 px-3 py-2 bg-stone-50 hover:bg-stone-100 text-stone-800 border border-stone-200 rounded-lg text-xs font-medium transition-colors cursor-pointer"
            >
              <ClipboardList className="w-3.5 h-3.5 text-stone-500" />
              <span>Cut List</span>
            </button>

            <button
              type="button"
              onClick={() => { handleTakePhoto(); setIsToolsMenuOpen(false); }}
              disabled={isProcessingPrompt || isInitialCrafting}
              className="w-full flex items-center space-x-2 px-3 py-2 bg-stone-50 hover:bg-stone-100 text-stone-800 border border-stone-200 rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-60"
            >
              <Camera className="w-3.5 h-3.5 text-stone-500" />
              <span>{photoDownloaded ? 'Photo Saved!' : 'Photo'}</span>
            </button>

            <button
              type="button"
              onClick={() => { handleExportBlueprint(); setIsToolsMenuOpen(false); }}
              className="w-full flex items-center space-x-2 px-3 py-2 bg-stone-50 hover:bg-stone-100 text-stone-800 border border-stone-200 rounded-lg text-xs font-medium transition-colors cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-stone-500" />
              <span>{blueprintDownloaded ? 'Blueprint Saved!' : 'Blueprint (.txt)'}</span>
            </button>

            <button
              type="button"
              onClick={() => { setIsApiKeyModalOpen(true); setIsToolsMenuOpen(false); }}
              className="w-full flex items-center space-x-2 px-3 py-2 bg-stone-50 hover:bg-stone-100 text-stone-800 border border-stone-200 rounded-lg text-xs font-medium transition-colors cursor-pointer"
            >
              <Key className="w-3.5 h-3.5 text-amber-600" />
              <span>API / Studio Key</span>
            </button>
          </div>
        )}
      </div>

      {/* 3D Viewport with reflective floor */}
      <Viewport3D
        spec={spec}
        primarySpecies={primarySpecies}
        wireframe={wireframe}
        setWireframe={setWireframe}
        selectedPartId={selectedPartId}
        setSelectedPartId={setSelectedPartId}
        showDimensions={showDimensions && !isCutListModalOpen && !isInitialCrafting}
        isCrafting={isInitialCrafting}
        isRefining={isProcessingPrompt && !isInitialCrafting}
        craftingPrompt={activePrompt}
        craftingMessage={processingMessage}
        canvasRef={viewportCanvasRef}
      />

      {/* Floating Bottom Refinement Bar */}
      {!showStartPage && (
        <RefinementBar
          onRefine={handleRefine}
          isProcessing={isProcessingPrompt}
          processingMessage={processingMessage}
          activePrompt={activePrompt}
          craftsmanNote={craftsmanNote}
          errorMessage={apiError}
          onDismissError={() => setApiError(null)}
          suggestedFollowUps={suggestedFollowUps}
          onUndo={handleUndo}
          canUndo={historyStack.length > 0}
          onOpenApiKeyModal={() => setIsApiKeyModalOpen(true)}
        />
      )}

      {/* Interactive Cut List Modal */}
      <CutListModal
        model={spec}
        species={primarySpecies}
        isOpen={isCutListModalOpen}
        onClose={() => setIsCutListModalOpen(false)}
      />

      {/* "What do you want to build?" Start Page Overlay */}
      {showStartPage && (
        <StartPage
          key={`start-${apiKeyVersion}`}
          onSelectPrompt={handleSelectPrompt}
          onStartCustomPrompt={handleStartCustomPrompt}
          onOpenApiKeyModal={() => setIsApiKeyModalOpen(true)}
          onClose={() => setShowStartPage(false)}
          hasActiveModel={true}
          activeSpecName={spec.name}
        />
      )}

      {/* Gemini API Key Modal (Rendered on top of everything) */}
      <ApiKeyModal
        isOpen={isApiKeyModalOpen}
        onClose={() => setIsApiKeyModalOpen(false)}
        onKeySaved={() => {
          setApiKeyVersion(v => v + 1);
          setApiError(null);
        }}
      />
    </div>
  );
}
