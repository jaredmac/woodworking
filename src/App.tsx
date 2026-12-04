import React, { useState, useEffect, useRef } from 'react';
import { FurnitureSpec, WoodSpecies } from './types/furniture';
import { getPrimaryWoodSpecies } from './types/woodSpecies';
import { Viewport3D } from './components/Viewport3D';
import { downloadJsonFile, downloadCanvasPng } from './utils/export';
import { BUILTIN_SPECS, SPEC_LIST } from './specs';
import { Check, ChevronDown, Layers, ClipboardList, Trees, FileCode, ArrowLeft, Ruler, Camera } from 'lucide-react';
import { CutListModal } from './components/CutListModal';
import { StartPage } from './components/StartPage';
import { RefinementBar } from './components/RefinementBar';
import { ApiKeyModal } from './components/ApiKeyModal';
import { generateFurnitureModel, refineFurnitureModel, consumeStudioInviteFromUrl } from './agent/geminiAgent';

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
  const [selectedSpecId, setSelectedSpecId] = useState<string>('piano_coat_rack');
  const [spec, setSpec] = useState<FurnitureSpec>(BUILTIN_SPECS['piano_coat_rack']);
  const [primarySpecies, setPrimarySpecies] = useState<WoodSpecies>('white_oak');
  const [wireframe, setWireframe] = useState(false);
  const [showDimensions, setShowDimensions] = useState(false);
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [jsonDownloaded, setJsonDownloaded] = useState(false);
  const [photoDownloaded, setPhotoDownloaded] = useState(false);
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
    'Solid White Oak Piano Key Coat Rack featuring 21 articulated drop-down keys pivoting on an internal brass rod.'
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
    setProcessingMessage(`Refining joinery: "${refinementPrompt}"...`);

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

  const handleSaveJson = () => {
    downloadJsonFile(spec);
    setJsonDownloaded(true);
    setTimeout(() => setJsonDownloaded(false), 2000);
  };

  const handleTakePhoto = () => {
    if (!viewportCanvasRef.current) return;
    downloadCanvasPng(viewportCanvasRef.current, spec.name);
    setPhotoDownloaded(true);
    setTimeout(() => setPhotoDownloaded(false), 2000);
  };

  return (
    <div className="relative w-screen h-screen bg-[#f5f4ef] overflow-hidden select-none">
      {/* Top Left Navigation - Return to Home Page */}
      <div className="absolute top-5 left-6 z-20 flex items-center space-x-3">
        {/* Back Button */}
        <button
          onClick={handleReturnHome}
          className="flex items-center space-x-1.5 px-3 py-1.5 bg-white/95 hover:bg-white text-stone-700 hover:text-stone-950 border border-stone-200/90 hover:border-stone-400 rounded-lg shadow-sm backdrop-blur-md text-xs font-medium tracking-wide transition-all duration-150 active:scale-95 group cursor-pointer"
          title="Return to Home Page"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-stone-500 group-hover:text-stone-950 group-hover:-translate-x-0.5 transition-all" />
          <span>Back</span>
        </button>

        <div className="h-4 w-px bg-stone-300/80" />

        {/* Studio Masthead Link */}
        <button
          onClick={handleReturnHome}
          className="text-left group cursor-pointer focus:outline-none transition-all duration-150"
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

      {/* Floating Action Controls - Vertically Stacked on the Right */}
      <div className="absolute top-5 right-6 z-20 flex flex-col items-stretch gap-2 w-52">
        {/* Spec Selection Dropdown */}
        <div className="relative w-full">
          <label htmlFor="spec-select" className="sr-only">
            Select Piece
          </label>
          <div className="relative flex items-center w-full">
            <Layers className="w-3.5 h-3.5 text-stone-500 absolute left-3 pointer-events-none" />
            <select
              id="spec-select"
              value={selectedSpecId}
              disabled={isProcessingPrompt}
              onChange={(e) => handleSelectSpec(e.target.value)}
              className="w-full appearance-none bg-white/95 hover:bg-white text-stone-900 border border-stone-200/90 hover:border-stone-400 rounded-lg shadow-sm backdrop-blur-md text-xs font-medium pl-8 pr-8 py-2.5 cursor-pointer focus:outline-none focus:ring-1 focus:ring-stone-900 transition-all truncate disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {selectedSpecId === 'custom' && (
                <option value="custom" className="bg-white text-stone-900 font-semibold">
                  {isProcessingPrompt ? `Crafting: "${activePrompt || 'Custom'}"` : `Custom: ${spec.name}`}
                </option>
              )}
              {SPEC_LIST.map((item) => (
                <option key={item.id} value={item.id} className="bg-white text-stone-900">
                  {item.name}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-stone-400 absolute right-3 pointer-events-none" />
          </div>
        </div>

        {/* Wood Species Dropdown */}
        <div className="relative w-full">
          <label htmlFor="species-select" className="sr-only">
            Wood Species
          </label>
          <div className="relative flex items-center w-full">
            <Trees className="w-3.5 h-3.5 text-stone-500 absolute left-3 pointer-events-none" />
            <select
              id="species-select"
              value={primarySpecies}
              disabled={isProcessingPrompt}
              onChange={(e) => setPrimarySpecies(e.target.value as WoodSpecies)}
              className="w-full appearance-none bg-white/95 hover:bg-white text-stone-900 border border-stone-200/90 hover:border-stone-400 rounded-lg shadow-sm backdrop-blur-md text-xs font-medium pl-8 pr-8 py-2.5 cursor-pointer focus:outline-none focus:ring-1 focus:ring-stone-900 transition-all disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {getPrimaryWoodSpecies().map(s => (
                <option key={s.id} value={s.id} className="bg-white text-stone-900">
                  {s.getShortName()}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-stone-400 absolute right-3 pointer-events-none" />
          </div>
        </div>

        {/* Toggle Overall Dimensions Button */}
        <button
          onClick={() => setShowDimensions(!showDimensions)}
          disabled={isProcessingPrompt}
          className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg shadow-sm backdrop-blur-md text-xs font-medium tracking-wide transition-all duration-150 active:scale-95 cursor-pointer text-left border disabled:opacity-60 disabled:cursor-not-allowed ${
            showDimensions && !isProcessingPrompt
              ? 'bg-stone-900 text-white border-stone-900'
              : 'bg-white/95 hover:bg-white text-stone-800 hover:text-stone-950 border-stone-200/90 hover:border-stone-400'
          }`}
          title="Toggle overall dimensions (Width, Depth, Height)"
        >
          <div className="flex items-center space-x-2.5">
            <Ruler className={`w-3.5 h-3.5 flex-shrink-0 ${showDimensions && !isProcessingPrompt ? 'text-amber-400' : 'text-stone-500'}`} />
            <span>Dimensions</span>
          </div>
          <span className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded ${
            showDimensions && !isProcessingPrompt ? 'bg-stone-800 text-amber-300' : 'bg-stone-100 text-stone-500'
          }`}>
            {showDimensions && !isProcessingPrompt ? 'ON' : 'OFF'}
          </span>
        </button>

        {/* View Interactive Cut List Button */}
        <button
          onClick={() => setIsCutListModalOpen(true)}
          disabled={isProcessingPrompt}
          className="w-full flex items-center space-x-2.5 px-3.5 py-2.5 bg-white/95 hover:bg-white text-stone-800 hover:text-stone-950 border border-stone-200/90 hover:border-stone-400 rounded-lg shadow-sm backdrop-blur-md text-xs font-medium tracking-wide transition-all duration-150 active:scale-95 group text-left cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          title="View Cut List, Sheet Breakdown & Bill of Materials"
        >
          <ClipboardList className="w-3.5 h-3.5 text-stone-500 group-hover:text-stone-900 transition-colors flex-shrink-0" />
          <span>Cut List</span>
        </button>

        {/* Photo Snapshot Button */}
        <button
          onClick={handleTakePhoto}
          disabled={isProcessingPrompt || isInitialCrafting}
          className="w-full flex items-center space-x-2.5 px-3.5 py-2.5 bg-white/95 hover:bg-white text-stone-800 hover:text-stone-950 border border-stone-200/90 hover:border-stone-400 rounded-lg shadow-sm backdrop-blur-md text-xs font-medium tracking-wide transition-all duration-150 active:scale-95 group text-left cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          title="Download a PNG photo of the current 3D view"
        >
          {photoDownloaded ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
              <span className="text-emerald-700 font-semibold">Photo Saved!</span>
            </>
          ) : (
            <>
              <Camera className="w-3.5 h-3.5 text-stone-500 group-hover:text-stone-900 transition-colors flex-shrink-0" />
              <span>Photo</span>
            </>
          )}
        </button>

        {/* Save JSON Model Button */}
        <button
          onClick={handleSaveJson}
          disabled={isProcessingPrompt}
          className="w-full flex items-center space-x-2.5 px-3.5 py-2.5 bg-white/95 hover:bg-white text-stone-800 hover:text-stone-950 border border-stone-200/90 hover:border-stone-400 rounded-lg shadow-sm backdrop-blur-md text-xs font-medium tracking-wide transition-all duration-150 active:scale-95 group text-left cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          title="Save Furniture Model to local JSON file"
        >
          {jsonDownloaded ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
              <span className="text-emerald-700 font-semibold">Saved Model!</span>
            </>
          ) : (
            <>
              <FileCode className="w-3.5 h-3.5 text-stone-500 group-hover:text-stone-900 transition-colors flex-shrink-0" />
              <span>Save JSON</span>
            </>
          )}
        </button>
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
