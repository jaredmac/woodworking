import React, { useState, useEffect, useRef } from 'react';
import { FurnitureSpec, WoodSpecies, RoomWallsConfig } from './types/furniture';
import { getPrimaryWoodSpecies, getPrimaryPaintFinishes, getWoodSpecies } from './types/woodSpecies';
import { Viewport3D } from './components/Viewport3D';
import { downloadCanvasPng, downloadModelFile, importModelFile, watermarkImageDataUrl } from './utils/export';
import { specToScript } from './engine/dsl';
import { listSavedModels, saveModelToLibrary, deleteSavedModel, renameSavedModel, setSavedModelArchived, SavedModelEntry } from './utils/savedModels';
import { encodeSharedPieceToHash, decodeSharedPieceFromHash, SharedCameraState } from './utils/urlState';
import { BUILTIN_SPECS } from './specs';
import { ChevronDown, ClipboardList, Trees, Paintbrush, Home, Layers, Ruler, Camera, SlidersHorizontal, X, Image as ImageIcon, Save, Share2, Check, Copy, Terminal, Download, Upload, PanelLeft } from 'lucide-react';
import { CutListModal } from './components/CutListModal';
import { PhotorealModal } from './components/PhotorealModal';
import { WallsModal } from './components/WallsModal';
import { StartPage } from './components/StartPage';
import { RefinementBar } from './components/RefinementBar';
import { ApiKeyModal } from './components/ApiKeyModal';
import { DebugLogModal } from './components/DebugLogModal';
import { FeedbackModal } from './components/FeedbackModal';
import { canUpdateExample, isDebugModeEnabled } from './utils/debugLog';
import { analyzePartDeletion, DeleteAnalysis } from './utils/partDeletion';
import { trackAppOpenedOnce, trackEvent } from './analytics';
import { generateFurnitureModel, refineFurnitureModel, hasApiKey, prewarmGeminiModels, generatePhotorealisticRoomRender } from './agent/geminiAgent';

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
  const initialShared = React.useMemo(() => decodeSharedPieceFromHash(), []);
  const [selectedSpecId, setSelectedSpecId] = useState<string>(initialShared ? 'custom' : 'credenza');
  const [sourceExampleId, setSourceExampleId] = useState<string | null>(initialShared ? null : 'credenza');
  const [spec, setSpec] = useState<FurnitureSpec>(() => initialShared?.spec || BUILTIN_SPECS['credenza']);
  const [primarySpecies, setPrimarySpecies] = useState<WoodSpecies>(initialShared?.species || 'walnut');
  const [wireframe, setWireframe] = useState(false);
  const [showDimensions, setShowDimensions] = useState(false);
  const [isExploded, setIsExploded] = useState(false);
  const [openGroupKeys, setOpenGroupKeys] = useState<string[]>([]);
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [selectedPartIds, setSelectedPartIds] = useState<string[]>([]);
  const [photoDownloaded, setPhotoDownloaded] = useState(false);
  const [shareDialogUrl, setShareDialogUrl] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const [initialSharedCamera, setInitialSharedCamera] = useState<SharedCameraState | null>(
    initialShared?.camera || null
  );
  const [isLoadingSharedLink, setIsLoadingSharedLink] = useState(Boolean(initialShared));
  const cameraGetterRef = useRef<(() => SharedCameraState | null) | null>(null);
  const [isToolsMenuOpen, setIsToolsMenuOpen] = useState(false);
  const viewportCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const pendingGeminiActionRef = useRef<(() => void) | null>(null);
  const [isCutListModalOpen, setIsCutListModalOpen] = useState(false);
  const [isWallsModalOpen, setIsWallsModalOpen] = useState(false);
  const [isDebugMode] = useState(() => isDebugModeEnabled());
  const [isDebugModalOpen, setIsDebugModalOpen] = useState(false);
  const [savedModels, setSavedModels] = useState<SavedModelEntry[]>(() => listSavedModels());
  const [activeSavedModelId, setActiveSavedModelId] = useState<string | null>(null);
  const [exampleSavedFlash, setExampleSavedFlash] = useState(false);
  const [exampleSpeciesOverrides, setExampleSpeciesOverrides] = useState<Record<string, WoodSpecies>>({});
  const [exampleViewStateOverrides, setExampleViewStateOverrides] = useState<
    Record<string, { openGroupKeys?: string[]; isExploded?: boolean }>
  >({});
  const [isRenderModalOpen, setIsRenderModalOpen] = useState(false);
  const [renderedImageUrl, setRenderedImageUrl] = useState<string | null>(null);
  const [renderedModelUsed, setRenderedModelUsed] = useState<string | null>(null);
  const [isRenderingPhoto, setIsRenderingPhoto] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [isApiKeyModalOpen, setIsApiKeyModalOpen] = useState(false);
  const [isFeedbackModalOpen, setIsFeedbackModalOpen] = useState(false);
  const [apiKeyVersion, setApiKeyVersion] = useState(0);
  const [showStartPage, setShowStartPage] = useState(!initialShared);

  // Agent State
  const [isInitialCrafting, setIsInitialCrafting] = useState(false);
  const [isProcessingPrompt, setIsProcessingPrompt] = useState(false);
  const [activePrompt, setActivePrompt] = useState<string>('');
  const [processingMessage, setProcessingMessage] = useState<string>('Crafting model with Gemini...');
  const [craftsmanNote, setCraftsmanNote] = useState<string>(
    initialShared
      ? (initialShared.craftsmanNote || `Loaded shared piece: ${initialShared.spec.name}`)
      : 'Mid-Century Credenza with clean casework and sliding doors.'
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
  const [pendingDelete, setPendingDelete] = useState<DeleteAnalysis | null>(null);

  // Pre-warm Gemini model discovery cache on startup / key updates & track app open once
  useEffect(() => {
    prewarmGeminiModels();
  }, [apiKeyVersion]);

  useEffect(() => {
    trackAppOpenedOnce();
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
          setSourceExampleId(event.state.specId);
          setSpec(BUILTIN_SPECS[event.state.specId]);
          setHistoryStack([]);
          setConversationHistory([]);
          setApiError(null);
        } else {
          setSourceExampleId(null);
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

  const handleSelectPrompt = (
    specId: string,
    species?: WoodSpecies,
    viewState?: { openGroupKeys?: string[]; isExploded?: boolean }
  ) => {
    setSelectedSpecId(specId);
    setSourceExampleId(BUILTIN_SPECS[specId] ? specId : null);
    setActiveSavedModelId(null);
    setInitialSharedCamera(null);
    setOpenGroupKeys(viewState?.openGroupKeys ?? []);
    setIsExploded(Boolean(viewState?.isExploded));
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
    if (!hasApiKey()) {
      pendingGeminiActionRef.current = () => {
        void handleStartCustomPrompt(prompt);
      };
      setIsApiKeyModalOpen(true);
      return;
    }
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
    setInitialSharedCamera(null);
    setOpenGroupKeys([]);
    setIsExploded(false);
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
      const savedId = persistSavedModel(result.spec, result.species, result.craftsmanNote, null);
      void trackEvent('project_generated', savedId);
    } catch (err: any) {
      console.error('Error generating model:', err);
      setApiError(err?.message || 'Unable to connect to Gemini AI. Please try again.');
      void trackEvent('ai_error', activeSavedModelId || sourceExampleId || null);
    } finally {
      setIsInitialCrafting(false);
      setIsProcessingPrompt(false);
    }
  };

  /**
   * Refine current model from in-viewport bottom prompt bar
   */
  const handleRefine = async (refinementPrompt: string) => {
    if (!hasApiKey()) {
      pendingGeminiActionRef.current = () => {
        void handleRefine(refinementPrompt);
      };
      setIsApiKeyModalOpen(true);
      return;
    }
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
      const savedId = persistSavedModel(result.spec, result.species, result.craftsmanNote);
      void trackEvent('project_refined', savedId || sourceExampleId || null);
    } catch (err: any) {
      console.error('Error refining model:', err);
      setApiError(err?.message || 'Unable to connect to Gemini AI. Please try again.');
      void trackEvent('ai_error', activeSavedModelId || sourceExampleId || null);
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
    if (activeSavedModelId !== null) {
      persistSavedModel(previous.spec, previous.species, previous.craftsmanNote);
    }
  };

  const commitPartDeletion = (analysis: DeleteAnalysis) => {
    setHistoryStack(prev => [
      ...prev.slice(-9),
      {
        spec,
        species: primarySpecies,
        craftsmanNote,
        suggestedFollowUps,
        activePrompt
      }
    ]);
    setSpec(analysis.nextSpec);
    setSelectedPartId(null);
    setSelectedPartIds([]);
    setConversationHistory(prev => [
      ...prev,
      `User removed: ${analysis.removedNames.join(', ')}`
    ]);
    setCraftsmanNote(`Removed ${analysis.removedNames.join(', ')}.`);
    if (activeSavedModelId !== null) {
      persistSavedModel(analysis.nextSpec, primarySpecies, `Removed ${analysis.removedNames.join(', ')}.`);
    }
  };

  const handleDeleteSelectedParts = () => {
    const activeIds =
      selectedPartIds.length > 0
        ? selectedPartIds
        : selectedPartId
        ? [selectedPartId]
        : [];
    if (activeIds.length === 0) return;
    const analysis = analyzePartDeletion(spec, activeIds);
    if (!analysis) return;
    if (analysis.requiresConfirmation) {
      setPendingDelete(analysis);
    } else {
      commitPartDeletion(analysis);
    }
  };

  // Global keyboard shortcuts: Delete/Backspace removes selected parts, Ctrl/Cmd+Z undoes
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (pendingDelete) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setPendingDelete(null);
        }
        return;
      }

      if (shareDialogUrl) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setShareDialogUrl(null);
        }
        return;
      }

      if (
        showStartPage ||
        isCutListModalOpen ||
        isRenderModalOpen ||
        isApiKeyModalOpen ||
        isFeedbackModalOpen ||
        isDebugModalOpen ||
        isProcessingPrompt ||
        isInitialCrafting
      ) {
        return;
      }

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && (selectedPartIds.length > 0 || selectedPartId)) {
        e.preventDefault();
        handleDeleteSelectedParts();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && historyStack.length > 0) {
        e.preventDefault();
        handleUndo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const clearSelection = () => {
    setSelectedPartId(null);
    setSelectedPartIds([]);
  };

  const waitForCleanFrame = () =>
    new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );

  const handleReturnHome = async () => {
    const hadSelection = Boolean(selectedPartId || selectedPartIds.length > 0);
    clearSelection();
    if (activeSavedModelId && viewportCanvasRef.current) {
      if (hadSelection) {
        await waitForCleanFrame();
      }
      try {
        const thumb = viewportCanvasRef.current.toDataURL('image/jpeg', 0.72);
        saveModelToLibrary({
          id: activeSavedModelId,
          name: spec.name,
          spec,
          species: primarySpecies,
          craftsmanNote,
          thumbnailDataUrl: thumb,
          sourceExampleId: sourceExampleId || undefined,
        });
        setSavedModels(listSavedModels());
      } catch (_) {}
    }
    setShowStartPage(true);
    if (window.history.state && window.history.state.page === 'model') {
      window.history.pushState({ page: 'home' }, '');
    }
  };

  const handleTakePhoto = async () => {
    if (!viewportCanvasRef.current) return;
    const hadSelection = Boolean(selectedPartId || selectedPartIds.length > 0);
    if (hadSelection) {
      clearSelection();
      await waitForCleanFrame();
    }
    if (!viewportCanvasRef.current) return;
    downloadCanvasPng(viewportCanvasRef.current, spec.name);
    setPhotoDownloaded(true);
    setTimeout(() => setPhotoDownloaded(false), 2000);
    void trackEvent('project_exported', activeSavedModelId || sourceExampleId || null);
  };

  const handleToggleArticulatedGroups = (keys: string[]) => {
    setOpenGroupKeys((prev) => {
      const allOpen = keys.every((k) => prev.includes(k));
      if (allOpen) {
        return prev.filter((k) => !keys.includes(k));
      }
      const next = new Set(prev);
      keys.forEach((k) => next.add(k));
      return Array.from(next);
    });
  };

  const handleShareLink = async () => {
    const camera = cameraGetterRef.current?.() || undefined;
    const shareUrl = encodeSharedPieceToHash({
      spec,
      species: primarySpecies,
      craftsmanNote,
      camera,
    });
    setShareDialogUrl(shareUrl);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setLinkCopied(true);
    } catch (_) {
      window.history.replaceState(null, '', '#' + (shareUrl.split('#')[1] || ''));
      setLinkCopied(false);
    }
  };

  const handleRoomWallsChange = (nextWalls: RoomWallsConfig | undefined) => {
    const nextSpec: FurnitureSpec = {
      ...spec,
      roomWalls: nextWalls,
    };
    if (!nextWalls) {
      delete nextSpec.roomWalls;
    }
    setSpec(nextSpec);
    if (activeSavedModelId !== null) {
      persistSavedModel(nextSpec, primarySpecies, craftsmanNote);
    }
  };

  const handleExportModel = () => {
    downloadModelFile({
      spec,
      species: primarySpecies,
      craftsmanNote,
      openGroupKeys,
      isExploded,
    });
    void trackEvent('project_exported', activeSavedModelId || sourceExampleId || null);
  };

  const handleImportModelClick = () => {
    importInputRef.current?.click();
  };

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const imported = await importModelFile(file);
      const nextSpecies = imported.species || primarySpecies;
      const nextNote = imported.craftsmanNote || `Imported ${imported.spec.name}.`;
      setSelectedSpecId('custom');
      setSourceExampleId(null);
      setInitialSharedCamera(null);
      setSelectedPartId(null);
      setSelectedPartIds([]);
      setHistoryStack([]);
      setConversationHistory([]);
      setApiError(null);
      setSpec(imported.spec);
      setPrimarySpecies(nextSpecies);
      setCraftsmanNote(nextNote);
      setActivePrompt(imported.spec.name);
      setOpenGroupKeys(imported.openGroupKeys ?? []);
      setIsExploded(Boolean(imported.isExploded));
      persistSavedModel(imported.spec, nextSpecies, nextNote, null);
      setShowStartPage(false);
      window.history.pushState({ page: 'model', specId: 'custom' }, '');
    } catch (err: any) {
      const msg = err?.message || 'Failed to import model file.';
      setApiError(msg);
      if (showStartPage) {
        window.alert(msg);
      }
    }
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
      if (!idSet.has(p.id) || p.kind === 'hardware') return p;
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
    const nextNote = `Updated ${partIds.length} selected part${partIds.length > 1 ? 's' : ''} to ${label}.`;
    setCraftsmanNote(nextNote);
    persistSavedModel(nextSpec, primarySpecies, nextNote);
  };

  const handleApplyPartStock = (partIds: string[], stock: 'wood' | 'sheet') => {
    if (partIds.length === 0) return;
    const idSet = new Set(partIds);
    const previousSnapshot: HistoryEntry = {
      spec,
      species: primarySpecies,
      craftsmanNote,
      suggestedFollowUps,
      activePrompt
    };
    let changedCount = 0;
    const nextParts = spec.parts.map(p => {
      if (!idSet.has(p.id) || p.kind === 'hardware') return p;
      if (stock === 'wood') {
        changedCount += 1;
        const hasPlywoodMaterial = p.material && p.material.toLowerCase().includes('plywood');
        if (hasPlywoodMaterial) {
          const { material: _dropMat, ...rest } = p;
          return { ...rest, kind: 'wood' as const };
        }
        return { ...p, kind: 'wood' as const };
      }
      // Plywood is limited to 3/4" thickness or thinner
      if (Math.min(...p.size) > 0.7501) return p;
      changedCount += 1;
      return { ...p, kind: 'sheet' as const };
    });
    if (changedCount === 0) return;
    const nextSpec: FurnitureSpec = {
      ...spec,
      parts: nextParts
    };
    delete nextSpec.sourceScript;
    nextSpec.sourceScript = specToScript(nextSpec);

    setHistoryStack(prev => [...prev, previousSnapshot]);
    setSpec(nextSpec);
    const label = stock === 'sheet' ? 'Plywood' : 'Hardwood';
    const nextNote = `Updated ${partIds.length} selected part${partIds.length > 1 ? 's' : ''} to ${label}.`;
    setCraftsmanNote(nextNote);
    persistSavedModel(nextSpec, primarySpecies, nextNote);
  };

  const handleApplyHardwareMaterial = (partIds: string[], material: string) => {
    if (partIds.length === 0) return;
    const idSet = new Set(partIds);
    const previousSnapshot: HistoryEntry = {
      spec,
      species: primarySpecies,
      craftsmanNote,
      suggestedFollowUps,
      activePrompt
    };
    const stripMetalPrefix = (name?: string) => {
      if (!name) return name;
      const cleaned = name
        .replace(/\b(brushed\s+nickel|black\s+iron|solid\s+brass|brass|bronze|copper|nickel|steel|chrome|iron)\b/gi, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
      return cleaned || 'Hardware';
    };

    const nextParts = spec.parts.map(p => {
      if (!idSet.has(p.id)) return p;
      return {
        ...p,
        name: stripMetalPrefix(p.name),
        kind: 'hardware' as const,
        material
      };
    });
    const nextSpec: FurnitureSpec = {
      ...spec,
      parts: nextParts
    };
    setHistoryStack(prev => [...prev, previousSnapshot]);
    setSpec(nextSpec);
    const labelMap: Record<string, string> = {
      brass: 'Brass',
      bronze: 'Bronze',
      'black iron': 'Black Iron',
      nickel: 'Brushed Nickel',
      copper: 'Copper',
    };
    const label = labelMap[material] || material;
    const nextNote = `Updated ${partIds.length} hardware part${partIds.length > 1 ? 's' : ''} to ${label}.`;
    setCraftsmanNote(nextNote);
    persistSavedModel(nextSpec, primarySpecies, nextNote);
  };

  const persistSavedModel = (
    targetSpec: FurnitureSpec,
    targetSpecies: WoodSpecies,
    targetNote: string,
    idOverride?: string | null
  ): string | null => {
    // Do not clone built-in examples into My Pieces when editing/refining them.
    if (sourceExampleId && activeSavedModelId === null && idOverride === undefined) {
      return null;
    }

    let thumb: string | undefined;
    try {
      if (viewportCanvasRef.current) {
        thumb = viewportCanvasRef.current.toDataURL('image/jpeg', 0.72);
      }
    } catch (_) {}

    const saved = saveModelToLibrary({
      id: idOverride !== undefined ? idOverride : activeSavedModelId,
      name: targetSpec.name,
      spec: targetSpec,
      species: targetSpecies,
      craftsmanNote: targetNote,
      thumbnailDataUrl: thumb,
      sourceExampleId: sourceExampleId || undefined,
      openGroupKeys,
      isExploded,
    });
    setActiveSavedModelId(saved.id);
    setSavedModels(listSavedModels());
    void trackEvent('project_saved', saved.id);
    return saved.id;
  };

  const handlePrimarySpeciesChange = (nextSpecies: WoodSpecies) => {
    setPrimarySpecies(nextSpecies);
    if (activeSavedModelId !== null || selectedSpecId === 'custom' || historyStack.length > 0) {
      persistSavedModel(spec, nextSpecies, craftsmanNote);
    }
  };

  // Refresh saved piece thumbnail shortly after the 3D viewport finishes rendering edits
  useEffect(() => {
    if (showStartPage || isInitialCrafting || isProcessingPrompt || !activeSavedModelId) return;
    const timer = setTimeout(() => {
      try {
        if (!viewportCanvasRef.current) return;
        const thumb = viewportCanvasRef.current.toDataURL('image/jpeg', 0.72);
        saveModelToLibrary({
          id: activeSavedModelId,
          name: spec.name,
          spec,
          species: primarySpecies,
          craftsmanNote,
          thumbnailDataUrl: thumb,
          openGroupKeys,
          isExploded
        });
        setSavedModels(listSavedModels());
      } catch (_) {}
    }, 450);
    return () => clearTimeout(timer);
  }, [spec, primarySpecies, craftsmanNote, openGroupKeys, isExploded, activeSavedModelId, showStartPage, isInitialCrafting, isProcessingPrompt]);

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
    setOpenGroupKeys(entry.openGroupKeys ?? []);
    setIsExploded(Boolean(entry.isExploded));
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

  const handleRenameSavedModel = (id: string, nextName: string) => {
    const next = renameSavedModel(id, nextName);
    setSavedModels(next);
    if (activeSavedModelId === id) {
      const trimmed = nextName.trim();
      if (trimmed) {
        setSpec(prev => ({ ...prev, name: trimmed }));
      }
    }
  };

  const handleToggleArchiveSavedModel = (id: string, archived: boolean) => {
    const next = setSavedModelArchived(id, archived);
    setSavedModels(next);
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
          spec: entry.spec,
          openGroupKeys: entry.openGroupKeys,
          isExploded: entry.isExploded
        })
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      const { specId } = await res.json();

      // Update thumbnail cache for the newly promoted example
      try {
        const cacheKey = 'jm_woodworking_thumbnails_v4';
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

  const handleSaveExampleToRepo = async () => {
    if (!import.meta.env.DEV || !sourceExampleId) return;
    try {
      const res = await fetch('/__dev/save-example', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          specId: sourceExampleId,
          spec,
          species: primarySpecies,
          openGroupKeys,
          isExploded
        })
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      setExampleSpeciesOverrides(prev => ({ ...prev, [sourceExampleId]: primarySpecies }));
      setExampleViewStateOverrides(prev => ({
        ...prev,
        [sourceExampleId]: { openGroupKeys: [...openGroupKeys], isExploded }
      }));

      // Refresh the cached Home thumbnail for this example (using the live Room viewport)
      try {
        const cacheKey = 'jm_woodworking_thumbnails_v4';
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

  const handleRenameExample = async (specId: string, nextTitle: string) => {
    if (!import.meta.env.DEV) return;
    const trimmed = nextTitle.trim();
    if (!trimmed) return;
    try {
      const res = await fetch('/__dev/rename-example', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ specId, title: trimmed })
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      if (sourceExampleId === specId || selectedSpecId === specId) {
        setSpec(prev => ({ ...prev, name: trimmed }));
      }
    } catch (err: any) {
      setApiError(err?.message || 'Failed to rename example.');
    }
  };

  const handleUpdateExampleSubtitle = async (specId: string, nextSubtitle: string) => {
    if (!import.meta.env.DEV) return;
    try {
      const res = await fetch('/__dev/update-example-subtitle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ specId, subtitle: nextSubtitle.trim() })
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `HTTP ${res.status}`);
      }
    } catch (err: any) {
      setApiError(err?.message || 'Failed to update example subtitle.');
    }
  };

  const handleDeleteExample = async (specId: string) => {
    if (!import.meta.env.DEV) return;
    try {
      const res = await fetch('/__dev/delete-example', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ specId })
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      if (sourceExampleId === specId) {
        setSourceExampleId(null);
      }
    } catch (err: any) {
      setApiError(err?.message || 'Failed to delete example.');
    }
  };

  const handleReorderExamples = async (specIds: string[]) => {
    if (!import.meta.env.DEV) return;
    try {
      const res = await fetch('/__dev/reorder-examples', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ specIds })
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `HTTP ${res.status}`);
      }
    } catch (err: any) {
      setApiError(err?.message || 'Failed to reorder examples.');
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
    if (!hasApiKey()) {
      pendingGeminiActionRef.current = () => {
        void handlePhotorealRender(forceRegenerate);
      };
      setIsApiKeyModalOpen(true);
      return;
    }
    if (!viewportCanvasRef.current) return;
    const hadSelection = Boolean(selectedPartId || selectedPartIds.length > 0);
    clearSelection();
    setIsRenderModalOpen(true);
    setIsRenderingPhoto(true);
    setRenderError(null);
    setRenderedImageUrl(null);
    try {
      if (hadSelection) {
        await waitForCleanFrame();
      }
      const snapshot = viewportCanvasRef.current.toDataURL('image/png');
      const result = await generatePhotorealisticRoomRender(snapshot, spec.name, primarySpecies, spec.roomWalls);
      const watermarkedUrl = await watermarkImageDataUrl(result.imageUrl);
      setRenderedImageUrl(watermarkedUrl);
      setRenderedModelUsed(result.modelUsed);
      void trackEvent('render_generated', activeSavedModelId || sourceExampleId || null);
    } catch (err: any) {
      setRenderError(err?.message || 'Failed to generate photorealistic render.');
      void trackEvent('ai_error', activeSavedModelId || sourceExampleId || null);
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
          className="h-9 w-9 flex items-center justify-center bg-white/95 hover:bg-white text-stone-700 hover:text-stone-950 border border-stone-200/90 hover:border-stone-400 rounded-lg shadow-sm backdrop-blur-md transition-all duration-150 active:scale-95 cursor-pointer"
          title="Return to Home"
        >
          <Home className="w-4 h-4" />
        </button>

        {/* Beta Feedback Button */}
        <button
          type="button"
          onClick={() => setIsFeedbackModalOpen(true)}
          aria-label="Send Beta Feedback"
          className="h-9 px-3 flex items-center bg-white/95 hover:bg-white text-stone-700 hover:text-stone-950 border border-stone-200/90 hover:border-stone-400 rounded-lg shadow-sm backdrop-blur-md transition-all duration-150 active:scale-95 cursor-pointer text-xs font-medium"
          title="Send Beta Feedback"
        >
          Feedback
        </button>

        <div className="hidden sm:block h-4 w-px bg-stone-300/80" />

        {/* Studio Masthead Link (hidden on narrow mobile screens to avoid overlap) */}
        <div className="hidden sm:block text-left">
          <a
            href="https://www.jaredmacdonald.com"
            target="_blank"
            rel="noopener noreferrer"
            className="font-sans tracking-[0.04em] text-xs uppercase font-semibold text-stone-900 hover:text-stone-600 hover:underline block transition-colors"
          >
            Jared MacDonald Woodworking
          </a>
          <button
            onClick={handleReturnHome}
            className="text-[10px] font-sans font-medium tracking-[0.04em] uppercase text-stone-400 hover:text-stone-800 block mt-0.5 transition-colors cursor-pointer"
            title="Return to Home Page"
          >
            Furniture Modeling Tool
          </button>
        </div>
      </div>

      {/* Top Right Toolbar: Expanded on Desktop, Collapsible Tools Menu on Mobile */}
      <div className="absolute top-4 right-4 sm:top-5 sm:right-6 z-30 flex flex-col items-end">
        {/* Expanded Desktop Toolbar (Vertically Aligned & Grouped on Right) */}
        <div className="hidden lg:flex flex-col items-stretch w-44 gap-2.5">
          {/* Interactive Workshop Controls */}
          <div className="bg-white/85 backdrop-blur-md border border-stone-200/80 rounded-xl shadow-sm p-1.5 flex flex-col gap-1.5">
            <span className="px-1.5 pt-0.5 text-[10px] font-sans font-semibold uppercase tracking-[0.04em] text-stone-400">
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
                onChange={(e) => handlePrimarySpeciesChange(e.target.value as WoodSpecies)}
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
              onClick={() => {
                const next = !isExploded;
                setIsExploded(next);
                if (next) void trackEvent('exploded_view_opened', activeSavedModelId || sourceExampleId || null);
              }}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium border transition-all cursor-pointer ${
                isExploded
                  ? 'bg-stone-900 text-white border-stone-900'
                  : 'bg-stone-50/90 hover:bg-stone-100 text-stone-800 border-stone-200/90'
              }`}
            >
              <span className="flex items-center space-x-2"><Layers className="w-3.5 h-3.5" /><span>Explode</span></span>
              <span className="text-[10px] font-mono">{isExploded ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsWallsModalOpen(true)}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium border transition-all cursor-pointer ${
                spec.roomWalls?.enabled
                  ? 'bg-stone-900 text-white border-stone-900'
                  : 'bg-stone-50/90 hover:bg-stone-100 text-stone-800 border-stone-200/90'
              }`}
            >
              <span className="flex items-center space-x-2"><PanelLeft className="w-3.5 h-3.5" /><span>Walls</span></span>
              <span className="text-[10px] font-mono">{spec.roomWalls?.enabled ? 'ON' : 'OFF'}</span>
            </button>

            {canUpdateExample({ isDebugMode, isDev: Boolean(import.meta.env.DEV), sourceExampleId, selectedSpecId }) && (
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

            {isDebugMode && (
              <button
                type="button"
                onClick={() => setIsDebugModalOpen(true)}
                className="w-full flex items-center space-x-2 px-3 py-2 bg-stone-50/90 hover:bg-stone-100 text-stone-800 border border-stone-200/90 rounded-lg text-xs font-medium transition-all cursor-pointer"
                title="Inspect saved Gemini responses (Debug mode)"
              >
                <Terminal className="w-3.5 h-3.5 text-stone-500" />
                <span>Gemini Debug</span>
              </button>
            )}
          </div>

          {/* End-of-Workflow Outputs */}
          <div className="bg-white/85 backdrop-blur-md border border-stone-200/80 rounded-xl shadow-sm p-1.5 flex flex-col gap-1.5">
            <span className="px-1.5 pt-0.5 text-[10px] font-sans font-semibold uppercase tracking-[0.04em] text-stone-400">
              Export
            </span>
            <button
              type="button"
              onClick={() => {
                setIsCutListModalOpen(true);
                void trackEvent('cut_list_opened', activeSavedModelId || sourceExampleId || null);
              }}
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
              title="Generate photorealistic photo"
            >
              <ImageIcon className="w-3.5 h-3.5 text-stone-500" />
              <span>Show Photo</span>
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
              onClick={handleShareLink}
              className="w-full flex items-center space-x-2 px-3 py-2 bg-stone-50/90 hover:bg-stone-100 text-stone-800 border border-stone-200/90 rounded-lg text-xs font-medium transition-all cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5 text-stone-500" />
              <span>Share Link</span>
            </button>

            <button
              type="button"
              onClick={handleExportModel}
              className="w-full flex items-center space-x-2 px-3 py-2 bg-stone-50/90 hover:bg-stone-100 text-stone-800 border border-stone-200/90 rounded-lg text-xs font-medium transition-all cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-stone-500" />
              <span>Export Model</span>
            </button>

            <button
              type="button"
              onClick={handleImportModelClick}
              className="w-full flex items-center space-x-2 px-3 py-2 bg-stone-50/90 hover:bg-stone-100 text-stone-800 border border-stone-200/90 rounded-lg text-xs font-medium transition-all cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-stone-500" />
              <span>Import Model</span>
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
            <span className="px-1 pt-0.5 text-[10px] font-sans font-semibold uppercase tracking-[0.04em] text-stone-400">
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
                onChange={(e) => { handlePrimarySpeciesChange(e.target.value as WoodSpecies); setIsToolsMenuOpen(false); }}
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
              onClick={() => {
                const next = !isExploded;
                setIsExploded(next);
                setIsToolsMenuOpen(false);
                if (next) void trackEvent('exploded_view_opened', activeSavedModelId || sourceExampleId || null);
              }}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                isExploded ? 'bg-stone-900 text-white border-stone-900' : 'bg-stone-50 hover:bg-stone-100 text-stone-800 border-stone-200'
              }`}
            >
              <span className="flex items-center space-x-2"><Layers className="w-3.5 h-3.5" /><span>Explode</span></span>
              <span className="text-[10px] font-mono">{isExploded ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => { setIsWallsModalOpen(true); setIsToolsMenuOpen(false); }}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                spec.roomWalls?.enabled ? 'bg-stone-900 text-white border-stone-900' : 'bg-stone-50 hover:bg-stone-100 text-stone-800 border-stone-200'
              }`}
            >
              <span className="flex items-center space-x-2"><PanelLeft className="w-3.5 h-3.5" /><span>Walls</span></span>
              <span className="text-[10px] font-mono">{spec.roomWalls?.enabled ? 'ON' : 'OFF'}</span>
            </button>

            {canUpdateExample({ isDebugMode, isDev: Boolean(import.meta.env.DEV), sourceExampleId, selectedSpecId }) && (
              <button
                type="button"
                onClick={() => { handleSaveExampleToRepo(); setIsToolsMenuOpen(false); }}
                className="w-full flex items-center space-x-2 px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-lg text-xs font-medium transition-colors cursor-pointer"
              >
                <Save className="w-3.5 h-3.5 text-amber-700" />
                <span>{exampleSavedFlash ? 'Example Updated!' : 'Update Example'}</span>
              </button>
            )}

            {isDebugMode && (
              <button
                type="button"
                onClick={() => { setIsDebugModalOpen(true); setIsToolsMenuOpen(false); }}
                className="w-full flex items-center space-x-2 px-3 py-2 bg-stone-50 hover:bg-stone-100 text-stone-800 border border-stone-200 rounded-lg text-xs font-medium transition-colors cursor-pointer"
              >
                <Terminal className="w-3.5 h-3.5 text-stone-500" />
                <span>Gemini Debug</span>
              </button>
            )}

            <div className="my-1 border-t border-stone-200/80" />
            <span className="px-1 text-[10px] font-sans font-semibold uppercase tracking-[0.04em] text-stone-400">
              Export
            </span>

            <button
              type="button"
              onClick={() => {
                setIsCutListModalOpen(true);
                setIsToolsMenuOpen(false);
                void trackEvent('cut_list_opened', activeSavedModelId || sourceExampleId || null);
              }}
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
              <ImageIcon className="w-3.5 h-3.5 text-stone-500" />
              <span>Show Photo</span>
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
              onClick={() => { handleShareLink(); setIsToolsMenuOpen(false); }}
              className="w-full flex items-center space-x-2 px-3 py-2 bg-stone-50 hover:bg-stone-100 text-stone-800 border border-stone-200 rounded-lg text-xs font-medium transition-colors cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5 text-stone-500" />
              <span>Share Link</span>
            </button>

            <button
              type="button"
              onClick={() => { handleExportModel(); setIsToolsMenuOpen(false); }}
              className="w-full flex items-center space-x-2 px-3 py-2 bg-stone-50 hover:bg-stone-100 text-stone-800 border border-stone-200 rounded-lg text-xs font-medium transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-stone-500" />
              <span>Export Model</span>
            </button>

            <button
              type="button"
              onClick={() => { setIsToolsMenuOpen(false); handleImportModelClick(); }}
              className="w-full flex items-center space-x-2 px-3 py-2 bg-stone-50 hover:bg-stone-100 text-stone-800 border border-stone-200 rounded-lg text-xs font-medium transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-stone-500" />
              <span>Import Model</span>
            </button>
          </div>
        )}
      </div>

      {/* 3D Viewport with reflective floor */}
      {!showStartPage && (
        <Viewport3D
          spec={spec}
          primarySpecies={primarySpecies}
          wireframe={wireframe}
          setWireframe={setWireframe}
          openGroupKeys={openGroupKeys}
          onToggleArticulatedGroups={handleToggleArticulatedGroups}
          initialCamera={initialSharedCamera}
          cameraStateRef={cameraGetterRef}
          onReady={() => setIsLoadingSharedLink(false)}
          selectedPartId={selectedPartId}
          setSelectedPartId={setSelectedPartId}
          selectedPartIds={selectedPartIds}
          setSelectedPartIds={setSelectedPartIds}
          onApplyPartFinish={handleApplyPartFinish}
          onApplyPartStock={handleApplyPartStock}
          onApplyHardwareMaterial={handleApplyHardwareMaterial}
          onDeleteSelected={handleDeleteSelectedParts}
          showDimensions={showDimensions && !isCutListModalOpen && !isInitialCrafting}
          isExploded={isExploded && !isInitialCrafting}
          showRoom={!isInitialCrafting}
          isCrafting={isInitialCrafting}
          isRefining={isProcessingPrompt && !isInitialCrafting}
          craftingPrompt={activePrompt}
          craftingMessage={processingMessage}
          canvasRef={viewportCanvasRef}
        />
      )}

      {/* Shared Link Initial Loading Spinner */}
      {isLoadingSharedLink && !showStartPage && (
        <div className="fixed inset-0 z-40 bg-[#f5f4ef] flex flex-col items-center justify-center p-6">
          <div className="w-9 h-9 rounded-full border-2 border-stone-300 border-t-stone-900 animate-spin mb-3" />
          <span className="font-serif text-sm text-stone-700 tracking-wide">
            Loading shared piece...
          </span>
        </div>
      )}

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

      {/* Room / Alcove Walls Configuration Modal */}
      <WallsModal
        isOpen={isWallsModalOpen}
        onClose={() => setIsWallsModalOpen(false)}
        value={spec.roomWalls}
        onChange={handleRoomWallsChange}
      />

      {/* Interactive Cut List Modal */}
      <CutListModal
        model={spec}
        species={primarySpecies}
        isOpen={isCutListModalOpen}
        onClose={() => setIsCutListModalOpen(false)}
        onShoppingListOpened={() => void trackEvent('shopping_list_opened', activeSavedModelId || sourceExampleId || null)}
        onExported={() => void trackEvent('project_exported', activeSavedModelId || sourceExampleId || null)}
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

      {/* Hidden file input for Import Model */}
      <input
        ref={importInputRef}
        type="file"
        accept=".json,.txt,.js,.wood"
        className="hidden"
        onChange={handleImportFileChange}
      />

      {/* "What do you want to build?" Start Page Overlay */}
      {showStartPage && (
        <StartPage
          key={`start-${apiKeyVersion}`}
          onSelectPrompt={handleSelectPrompt}
          onStartCustomPrompt={handleStartCustomPrompt}
          onImportModel={handleImportModelClick}
          onOpenApiKeyModal={() => setIsApiKeyModalOpen(true)}
          onOpenFeedback={() => setIsFeedbackModalOpen(true)}
          onClose={() => setShowStartPage(false)}
          hasActiveModel={true}
          activeSpecName={spec.name}
          savedModels={savedModels}
          onSelectSavedModel={handleSelectSavedModel}
          onDeleteSavedModel={handleDeleteSavedModel}
          onRenameSavedModel={handleRenameSavedModel}
          onToggleArchiveSavedModel={handleToggleArchiveSavedModel}
          onPromoteSavedModel={isDebugMode && import.meta.env.DEV ? handlePromoteSavedModel : undefined}
          onRenameExample={isDebugMode && import.meta.env.DEV ? handleRenameExample : undefined}
          onUpdateExampleSubtitle={isDebugMode && import.meta.env.DEV ? handleUpdateExampleSubtitle : undefined}
          onDeleteExample={isDebugMode && import.meta.env.DEV ? handleDeleteExample : undefined}
          onReorderExamples={isDebugMode && import.meta.env.DEV ? handleReorderExamples : undefined}
          exampleSpeciesOverrides={exampleSpeciesOverrides}
          exampleViewStateOverrides={exampleViewStateOverrides}
        />
      )}

      {/* Share Link Dialog */}
      {shareDialogUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/40 backdrop-blur-sm p-4"
          onClick={() => setShareDialogUrl(null)}
        >
          <div
            className="relative w-full max-w-md bg-white border border-stone-200 rounded-2xl shadow-2xl p-6 text-stone-900"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShareDialogUrl(null)}
              aria-label="Close share dialog"
              className="absolute top-4 right-4 h-8 w-8 flex items-center justify-center text-stone-400 hover:text-stone-900 hover:bg-stone-100 rounded-lg transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="font-serif text-lg font-normal text-stone-900 pr-8">
              Share Link
            </h3>
            <p className="text-xs text-stone-600 mt-1.5 leading-relaxed">
              {linkCopied ? "I've copied this link to your clipboard. " : ''}
              Anyone with it can open an interactive 3D view of this exact piece, including its current finish and camera angle.
            </p>

            <div className="mt-4 flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={shareDialogUrl}
                onFocus={(e) => e.target.select()}
                aria-label="Shareable link URL"
                className="flex-1 min-w-0 bg-stone-50 border border-stone-200 rounded-lg px-3 py-2 text-xs font-mono text-stone-700 focus:outline-none focus:border-stone-400 select-all"
              />
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(shareDialogUrl);
                    setLinkCopied(true);
                  } catch (_) {}
                }}
                className="h-9 px-3.5 rounded-lg text-xs font-medium bg-stone-900 hover:bg-stone-800 text-white flex items-center gap-1.5 flex-shrink-0 transition-colors cursor-pointer"
              >
                {linkCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{linkCopied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Structural Delete Warning Modal */}
      {pendingDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/40 backdrop-blur-xs p-4"
          onClick={() => setPendingDelete(null)}
        >
          <div
            className="w-full max-w-md bg-[#faf9f5] border border-stone-200 rounded-2xl shadow-xl p-6 text-stone-900"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-serif text-lg font-semibold text-stone-900">
              Delete structural {pendingDelete.removedParts.length === 1 ? 'part' : 'parts'}?
            </h3>
            <p className="text-xs text-stone-600 mt-1.5 leading-relaxed">
              Deleting{' '}
              <span className="font-medium text-stone-900">
                {pendingDelete.removedNames.join(', ')}
              </span>{' '}
              may leave the design structurally incomplete, so it may be regenerated or re-anchored on your next edit.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="px-3.5 py-2 rounded-lg text-xs font-medium bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-200 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const toCommit = pendingDelete;
                  setPendingDelete(null);
                  commitPartDeletion(toCommit);
                }}
                className="px-3.5 py-2 rounded-lg text-xs font-medium bg-red-600 hover:bg-red-700 text-white transition-colors cursor-pointer"
              >
                Delete Anyway
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Gemini Debug Log Modal (Debug mode only) */}
      {isDebugMode && (
        <DebugLogModal
          isOpen={isDebugModalOpen}
          onClose={() => setIsDebugModalOpen(false)}
        />
      )}

      {/* Beta Feedback Modal */}
      <FeedbackModal
        isOpen={isFeedbackModalOpen}
        onClose={() => setIsFeedbackModalOpen(false)}
        captureScreenshot={
          !showStartPage
            ? () => {
                try {
                  return viewportCanvasRef.current?.toDataURL('image/jpeg', 0.8) || null;
                } catch {
                  return null;
                }
              }
            : undefined
        }
        context={{
          view: showStartPage ? 'start' : 'workspace',
          modelName: showStartPage ? null : spec.name,
          exampleId: showStartPage ? null : sourceExampleId,
          species: showStartPage ? null : primarySpecies,
          partCount: showStartPage ? null : spec.parts.length,
          hasPasscode: hasApiKey(),
          viewport: typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : undefined,
        }}
      />

      {/* Gemini API Key Modal (Rendered on top of everything) */}
      <ApiKeyModal
        isOpen={isApiKeyModalOpen}
        onClose={() => {
          pendingGeminiActionRef.current = null;
          setIsApiKeyModalOpen(false);
        }}
        onKeySaved={() => {
          setApiKeyVersion(v => v + 1);
          setApiError(null);
          trackAppOpenedOnce();
          const pending = pendingGeminiActionRef.current;
          pendingGeminiActionRef.current = null;
          if (pending) pending();
        }}
      />
    </div>
  );
}
