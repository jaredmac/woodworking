import React, { useState, useEffect, useRef } from 'react';
import { FurnitureSpec, WoodSpecies } from './types/furniture';
import { getPrimaryWoodSpecies, getPrimaryPaintFinishes, getWoodSpecies } from './types/woodSpecies';
import { Viewport3D } from './components/Viewport3D';
import { downloadCanvasPng, downloadBlueprintFile, parseBlueprintFile } from './utils/export';
import { specToScript } from './engine/dsl';
import { listSavedModels, saveModelToLibrary, deleteSavedModel, SavedModelEntry } from './utils/savedModels';
import { BUILTIN_SPECS } from './specs';
import { ChevronDown, ClipboardList, Trees, Paintbrush, FileText, Home, Ruler, Camera, SlidersHorizontal, X, Sparkles, Bookmark, Save } from 'lucide-react';
import { CutListModal } from './components/CutListModal';
import { PhotorealModal } from './components/PhotorealModal';
import { StartPage } from './components/StartPage';
import { RefinementBar } from './components/RefinementBar';
import { ApiKeyModal } from './components/ApiKeyModal';
import { generateFurnitureModel, refineFurnitureModel, consumeStudioInviteFromUrl, prewarmGeminiModels, generatePhotorealisticRoomRender } from './agent/geminiAgent';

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
  const [sourceExampleId, setSourceExampleId] = useState<string | null>('credenza');
  const [spec, setSpec] = useState<FurnitureSpec>(BUILTIN_SPECS['credenza']);
  const [primarySpecies, setPrimarySpecies] = useState<WoodSpecies>('walnut');
  const [wireframe, setWireframe] = useState(false);
  const [showDimensions, setShowDimensions] = useState(false);
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [selectedPartIds, setSelectedPartIds] = useState<string[]>([]);
  const [photoDownloaded, setPhotoDownloaded] = useState(false);
  const [blueprintDownloaded, setBlueprintDownloaded] = useState(false);
  const [isToolsMenuOpen, setIsToolsMenuOpen] = useState(false);
  const viewportCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isCutListModalOpen, setIsCutListModalOpen] = useState(false);
  const [savedModels, setSavedModels] = useState<SavedModelEntry[]>(() => listSavedModels());
  const [activeSavedModelId, setActiveSavedModelId] = useState<string | null>(null);
  const [modelSavedFlash, setModelSavedFlash] = useState(false);
  const [exampleSavedFlash, setExampleSavedFlash] = useState(false);
  const [isRenderModalOpen, setIsRenderModalOpen] = useState(false);
  const [renderedImageUrl, setRenderedImageUrl] = useState<string | null>(null);
  const [renderedModelUsed, setRenderedModelUsed] = useState<string | null>(null);
  const [isRenderingPhoto, setIsRenderingPhoto] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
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
      setSelectedPartIds([]);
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
    setSourceExampleId(BUILTIN_SPECS[specId] ? specId : null);
    setActiveSavedModelId(null);
    if (BUILTIN_SPECS[specId]) {
      setSpec(BUILTIN_SPECS[specId]);
      setSelectedPartId(null);
      setSelectedPartIds([]);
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
    setSourceExampleId(null);
    setActiveSavedModelId(null);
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

  const handleApplyPartFinish = (partIds: string[], finish: WoodSpecies | 'default') => {
    if (partIds.length === 0) return;
    const idSet = new Set(partIds);
    const previousSnapshot: HistoryEntry = {
      spec,
      species: primarySpecies,
      craftsmanNote,
      suggestedFollowUps,
      activePrompt
    };
    const nextParts = spec.parts.map(p => {
      if (!idSet.has(p.id)) return p;
      if (finish === 'default') {
        const { species: _drop, ...rest } = p;
        return rest;
      }
      return { ...p, species: finish };
    });
    const nextSpec: FurnitureSpec = {
      ...spec,
      parts: nextParts
    };
    delete nextSpec.sourceScript;
    nextSpec.sourceScript = specToScript(nextSpec);

    setHistoryStack(prev => [...prev, previousSnapshot]);
    setSpec(nextSpec);
    const label = finish === 'default'
      ? `piece default (${getWoodSpecies(primarySpecies).getShortName()})`
      : getWoodSpecies(finish).getShortName();
    setCraftsmanNote(`Updated ${partIds.length} selected part${partIds.length > 1 ? 's' : ''} to ${label}.`);
  };

  const handleSaveCustomModel = () => {
    let thumb: string | undefined;
    try {
      if (viewportCanvasRef.current) {
        thumb = viewportCanvasRef.current.toDataURL('image/jpeg', 0.72);
      }
    } catch (_) {}

    const saved = saveModelToLibrary({
      id: activeSavedModelId,
      name: spec.name,
      spec,
      species: primarySpecies,
      craftsmanNote,
      thumbnailDataUrl: thumb
    });
    setActiveSavedModelId(saved.id);
    setSavedModels(listSavedModels());
    setModelSavedFlash(true);
    setTimeout(() => setModelSavedFlash(false), 2000);
  };

  const handleSelectSavedModel = (entry: SavedModelEntry) => {
    setSelectedSpecId('custom');
    setSourceExampleId(null);
    setActiveSavedModelId(entry.id);
    setSpec(entry.spec);
    setPrimarySpecies(entry.species);
    setCraftsmanNote(entry.craftsmanNote || `Loaded saved piece: ${entry.name}`);
    setHistoryStack([]);
    setConversationHistory([]);
    setApiError(null);
    setShowStartPage(false);
    window.history.pushState({ page: 'model', specId: 'custom' }, '');
  };

  const handleDeleteSavedModel = (id: string) => {
    const next = deleteSavedModel(id);
    setSavedModels(next);
    if (activeSavedModelId === id) {
      setActiveSavedModelId(null);
    }
  };

  const handlePromoteSavedModel = async (entry: SavedModelEntry) => {
    if (!import.meta.env.DEV) return;
    try {
      const res = await fetch('/__dev/promote-example', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: entry.name,
          category: 'Custom',
          defaultSpecies: entry.species,
          spec: entry.spec
        })
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      const { specId } = await res.json();

      // Update thumbnail cache for the newly promoted example
      try {
        const cacheKey = 'jm_woodworking_thumbnails_v3';
        if (entry.thumbnailDataUrl) {
          const raw = sessionStorage.getItem(cacheKey);
          const cached = raw ? JSON.parse(raw) : {};
          cached[specId] = entry.thumbnailDataUrl;
          sessionStorage.setItem(cacheKey, JSON.stringify(cached));
        } else {
          sessionStorage.removeItem(cacheKey);
        }
      } catch (_) {}

      const next = deleteSavedModel(entry.id);
      setSavedModels(next);
      if (activeSavedModelId === entry.id) {
        setActiveSavedModelId(null);
      }
      setSelectedSpecId(specId);
      setSourceExampleId(specId);
    } catch (err: any) {
      setApiError(err?.message || 'Failed to promote saved piece to example.');
    }
  };

  const handleImportBlueprint = async (file: File) => {
    try {
      const importedSpec = await parseBlueprintFile(file);
      setSelectedSpecId('custom');
      setSourceExampleId(null);
      setActiveSavedModelId(null);
      setSpec(importedSpec);
      setCraftsmanNote(`Imported blueprint: ${importedSpec.name} (${importedSpec.parts.length} parts).`);
      setHistoryStack([]);
      setConversationHistory([]);
      setApiError(null);
      setShowStartPage(false);
      window.history.pushState({ page: 'model', specId: 'custom' }, '');
    } catch (err: any) {
      setApiError(err?.message || 'Failed to import blueprint file.');
    }
  };

  const handleSaveExampleToRepo = async () => {
    if (!import.meta.env.DEV || !sourceExampleId || !BUILTIN_SPECS[sourceExampleId]) return;
    try {
      const res = await fetch('/__dev/save-example', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ specId: sourceExampleId, spec })
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `HTTP ${res.status}`);
      }

      // Refresh the cached Home thumbnail for this example (using the live Room viewport)
      try {
        const cacheKey = 'jm_woodworking_thumbnails_v3';
        if (viewportCanvasRef.current) {
          const snapshot = viewportCanvasRef.current.toDataURL('image/jpeg', 0.85);
          const raw = sessionStorage.getItem(cacheKey);
          const cached = raw ? JSON.parse(raw) : {};
          cached[sourceExampleId] = snapshot;
          sessionStorage.setItem(cacheKey, JSON.stringify(cached));
        } else {
          sessionStorage.removeItem(cacheKey);
        }
      } catch (_) {}

      setExampleSavedFlash(true);
      setTimeout(() => setExampleSavedFlash(false), 2000);
    } catch (err: any) {
      setApiError(err?.message || 'Failed to save example file.');
    }
  };

  // Clear cached photoreal render whenever the piece or finish changes
  useEffect(() => {
    setRenderedImageUrl(null);
    setRenderError(null);
  }, [spec, primarySpecies]);

  const handlePhotorealRender = async (forceRegenerate = false) => {
    if (!forceRegenerate && renderedImageUrl) {
      setIsRenderModalOpen(true);
      return;
    }
    if (!viewportCanvasRef.current) return;
    setIsRenderModalOpen(true);
    setIsRenderingPhoto(true);
    setRenderError(null);
    setRenderedImageUrl(null);
    try {
      const snapshot = viewportCanvasRef.current.toDataURL('image/png');
      const result = await generatePhotorealisticRoomRender(snapshot, spec.name, primarySpecies);
      setRenderedImageUrl(result.imageUrl);
      setRenderedModelUsed(result.modelUsed);
    } catch (err: any) {
      setRenderError(err?.message || 'Failed to generate photorealistic render.');
    } finally {
      setIsRenderingPhoto(false);
    }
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

      {/* Top Right Toolbar: Expanded on Desktop, Collapsible Tools Menu on Mobile */}
      <div className="absolute top-4 right-4 sm:top-5 sm:right-6 z-30 flex flex-col items-end">
        {/* Expanded Desktop Toolbar (Vertically Aligned & Grouped on Right) */}
        <div className="hidden lg:flex flex-col items-stretch w-44 gap-2.5">
          {/* Interactive Workshop Controls */}
          <div className="bg-white/85 backdrop-blur-md border border-stone-200/80 rounded-xl shadow-sm p-1.5 flex flex-col gap-1.5">
            <span className="px-1.5 pt-0.5 text-[9px] font-mono uppercase tracking-[0.16em] text-stone-400">
              Workshop
            </span>
            {/* Wood Species / Paint Finish Select */}
            <div className="relative flex items-center w-full">
              {getWoodSpecies(primarySpecies).isPainted ? (
                <Paintbrush className="w-3.5 h-3.5 text-stone-500 absolute left-3 pointer-events-none" />
              ) : (
                <Trees className="w-3.5 h-3.5 text-stone-500 absolute left-3 pointer-events-none" />
              )}
              <select
                aria-label="Wood or Paint Finish"
                value={primarySpecies}
                disabled={isProcessingPrompt}
                onChange={(e) => setPrimarySpecies(e.target.value as WoodSpecies)}
                className="w-full appearance-none bg-stone-50/90 hover:bg-stone-100 text-stone-900 border border-stone-200/90 rounded-lg text-xs font-medium pl-8 pr-7 py-2 cursor-pointer transition-all"
              >
                <optgroup label="Wood">
                  {getPrimaryWoodSpecies().map(s => (
                    <option key={s.id} value={s.id}>{s.getShortName()}</option>
                  ))}
                </optgroup>
                <optgroup label="Paint">
                  {getPrimaryPaintFinishes().map(p => (
                    <option key={p.id} value={p.id}>{p.getShortName()}</option>
                  ))}
                </optgroup>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-stone-400 absolute right-2.5 pointer-events-none" />
            </div>

            <button
              type="button"
              onClick={() => setShowDimensions(!showDimensions)}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium border transition-all cursor-pointer ${
                showDimensions
                  ? 'bg-stone-900 text-white border-stone-900'
                  : 'bg-stone-50/90 hover:bg-stone-100 text-stone-800 border-stone-200/90'
              }`}
            >
              <span className="flex items-center space-x-2"><Ruler className="w-3.5 h-3.5" /><span>Dimensions</span></span>
              <span className="text-[10px] font-mono">{showDimensions ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={handleSaveCustomModel}
              className="w-full flex items-center space-x-2 px-3 py-2 bg-stone-50/90 hover:bg-stone-100 text-stone-800 border border-stone-200/90 rounded-lg text-xs font-medium transition-all cursor-pointer"
            >
              <Bookmark className="w-3.5 h-3.5 text-stone-500" />
              <span>{modelSavedFlash ? 'Saved!' : 'Save Piece'}</span>
            </button>

            {import.meta.env.DEV && sourceExampleId && BUILTIN_SPECS[sourceExampleId] && (
              <button
                type="button"
                onClick={handleSaveExampleToRepo}
                className="w-full flex items-center space-x-2 px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300/90 rounded-lg text-xs font-medium transition-all cursor-pointer"
                title={`Overwrite src/specs/${sourceExampleId}.json (localhost dev only)`}
              >
                <Save className="w-3.5 h-3.5 text-amber-700" />
                <span>{exampleSavedFlash ? 'Example Updated!' : 'Update Example'}</span>
              </button>
            )}
          </div>

          {/* End-of-Workflow Outputs */}
          <div className="bg-white/85 backdrop-blur-md border border-stone-200/80 rounded-xl shadow-sm p-1.5 flex flex-col gap-1.5">
            <span className="px-1.5 pt-0.5 text-[9px] font-mono uppercase tracking-[0.16em] text-stone-400">
              Export
            </span>
            <button
              type="button"
              onClick={() => setIsCutListModalOpen(true)}
              className="w-full flex items-center space-x-2 px-3 py-2 bg-stone-50/90 hover:bg-stone-100 text-stone-800 border border-stone-200/90 rounded-lg text-xs font-medium transition-all cursor-pointer"
            >
              <ClipboardList className="w-3.5 h-3.5 text-stone-500" />
              <span>Cut List</span>
            </button>

            <button
              type="button"
              onClick={() => handlePhotorealRender(false)}
              disabled={isProcessingPrompt || isInitialCrafting || isRenderingPhoto}
              className="w-full flex items-center space-x-2 px-3 py-2 bg-stone-50/90 hover:bg-stone-100 text-stone-800 border border-stone-200/90 rounded-lg text-xs font-medium transition-all cursor-pointer disabled:opacity-60"
              title="Generate photorealistic interior photo with Nano Banana"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              <span>Photo</span>
            </button>

            <button
              type="button"
              onClick={handleTakePhoto}
              disabled={isProcessingPrompt || isInitialCrafting}
              className="w-full flex items-center space-x-2 px-3 py-2 bg-stone-50/90 hover:bg-stone-100 text-stone-800 border border-stone-200/90 rounded-lg text-xs font-medium transition-all cursor-pointer disabled:opacity-60"
            >
              <Camera className="w-3.5 h-3.5 text-stone-500" />
              <span>{photoDownloaded ? 'Image Saved!' : 'Save Image'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportBlueprint}
              className="w-full flex items-center space-x-2 px-3 py-2 bg-stone-50/90 hover:bg-stone-100 text-stone-800 border border-stone-200/90 rounded-lg text-xs font-medium transition-all cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-stone-500" />
              <span>{blueprintDownloaded ? 'Blueprint Saved!' : 'Blueprint (.txt)'}</span>
            </button>
          </div>
        </div>

        {/* Mobile Collapsible Tools Button */}
        <button
          type="button"
          onClick={() => setIsToolsMenuOpen(prev => !prev)}
          aria-label="Toggle workshop tools menu"
          className="lg:hidden flex items-center space-x-1.5 px-3 py-2 bg-white/95 hover:bg-white text-stone-800 border border-stone-200/90 hover:border-stone-400 rounded-lg shadow-sm backdrop-blur-md text-xs font-medium transition-all cursor-pointer"
        >
          {isToolsMenuOpen ? <X className="w-4 h-4" /> : <SlidersHorizontal className="w-4 h-4" />}
          <span>Tools</span>
        </button>

        {isToolsMenuOpen && (
          <div className="lg:hidden mt-2 w-56 bg-white/95 backdrop-blur-md border border-stone-200 rounded-xl shadow-xl p-2.5 flex flex-col gap-1.5">
            <span className="px-1 pt-0.5 text-[9px] font-mono uppercase tracking-[0.16em] text-stone-400">
              Workshop
            </span>
            {/* Wood Species / Paint Finish Select */}
            <div className="relative flex items-center w-full">
              {getWoodSpecies(primarySpecies).isPainted ? (
                <Paintbrush className="w-3.5 h-3.5 text-stone-500 absolute left-3 pointer-events-none" />
              ) : (
                <Trees className="w-3.5 h-3.5 text-stone-500 absolute left-3 pointer-events-none" />
              )}
              <select
                aria-label="Wood or Paint Finish"
                value={primarySpecies}
                disabled={isProcessingPrompt}
                onChange={(e) => { setPrimarySpecies(e.target.value as WoodSpecies); setIsToolsMenuOpen(false); }}
                className="w-full appearance-none bg-stone-50 hover:bg-stone-100 text-stone-900 border border-stone-200 rounded-lg text-xs font-medium pl-8 pr-7 py-2 cursor-pointer"
              >
                <optgroup label="Wood">
                  {getPrimaryWoodSpecies().map(s => (
                    <option key={s.id} value={s.id}>{s.getShortName()}</option>
                  ))}
                </optgroup>
                <optgroup label="Paint">
                  {getPrimaryPaintFinishes().map(p => (
                    <option key={p.id} value={p.id}>{p.getShortName()}</option>
                  ))}
                </optgroup>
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
              onClick={() => { handleSaveCustomModel(); setIsToolsMenuOpen(false); }}
              className="w-full flex items-center space-x-2 px-3 py-2 bg-stone-50 hover:bg-stone-100 text-stone-800 border border-stone-200 rounded-lg text-xs font-medium transition-colors cursor-pointer"
            >
              <Bookmark className="w-3.5 h-3.5 text-stone-500" />
              <span>{modelSavedFlash ? 'Saved!' : 'Save Piece'}</span>
            </button>

            {import.meta.env.DEV && sourceExampleId && BUILTIN_SPECS[sourceExampleId] && (
              <button
                type="button"
                onClick={() => { handleSaveExampleToRepo(); setIsToolsMenuOpen(false); }}
                className="w-full flex items-center space-x-2 px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-lg text-xs font-medium transition-colors cursor-pointer"
              >
                <Save className="w-3.5 h-3.5 text-amber-700" />
                <span>{exampleSavedFlash ? 'Example Updated!' : 'Update Example'}</span>
              </button>
            )}

            <div className="my-1 border-t border-stone-200/80" />
            <span className="px-1 text-[9px] font-mono uppercase tracking-[0.16em] text-stone-400">
              Export
            </span>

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
              onClick={() => { handlePhotorealRender(false); setIsToolsMenuOpen(false); }}
              disabled={isProcessingPrompt || isInitialCrafting || isRenderingPhoto}
              className="w-full flex items-center space-x-2 px-3 py-2 bg-stone-50 hover:bg-stone-100 text-stone-800 border border-stone-200 rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-60"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              <span>Photo</span>
            </button>

            <button
              type="button"
              onClick={() => { handleTakePhoto(); setIsToolsMenuOpen(false); }}
              disabled={isProcessingPrompt || isInitialCrafting}
              className="w-full flex items-center space-x-2 px-3 py-2 bg-stone-50 hover:bg-stone-100 text-stone-800 border border-stone-200 rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-60"
            >
              <Camera className="w-3.5 h-3.5 text-stone-500" />
              <span>{photoDownloaded ? 'Image Saved!' : 'Save Image'}</span>
            </button>

            <button
              type="button"
              onClick={() => { handleExportBlueprint(); setIsToolsMenuOpen(false); }}
              className="w-full flex items-center space-x-2 px-3 py-2 bg-stone-50 hover:bg-stone-100 text-stone-800 border border-stone-200 rounded-lg text-xs font-medium transition-colors cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-stone-500" />
              <span>{blueprintDownloaded ? 'Blueprint Saved!' : 'Blueprint (.txt)'}</span>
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
        selectedPartIds={selectedPartIds}
        setSelectedPartIds={setSelectedPartIds}
        onApplyPartFinish={handleApplyPartFinish}
        showDimensions={showDimensions && !isCutListModalOpen && !isInitialCrafting}
        showRoom={!isInitialCrafting}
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

      {/* Nano Banana Photorealistic Render Modal */}
      <PhotorealModal
        isOpen={isRenderModalOpen}
        onClose={() => setIsRenderModalOpen(false)}
        modelName={spec.name}
        imageUrl={renderedImageUrl}
        modelUsed={renderedModelUsed}
        isLoading={isRenderingPhoto}
        error={renderError}
        onRegenerate={() => handlePhotorealRender(true)}
        onOpenApiKeyModal={() => setIsApiKeyModalOpen(true)}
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
          savedModels={savedModels}
          onSelectSavedModel={handleSelectSavedModel}
          onDeleteSavedModel={handleDeleteSavedModel}
          onPromoteSavedModel={import.meta.env.DEV ? handlePromoteSavedModel : undefined}
          onImportBlueprint={handleImportBlueprint}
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
