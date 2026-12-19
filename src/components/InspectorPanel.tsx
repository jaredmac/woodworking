import React, { useState } from 'react';
import { FurnitureModel, WoodSpecies } from '../types/furniture';
import { getAllWoodSpecies } from '../types/woodSpecies';
import { generateFurnitureGeometry } from '../engine/generator';
import { formatDim } from '../engine/cutlist';
import {
  Sliders,
  Palette,
  FileCode,
  Layers,
  Check,
  AlertCircle
} from 'lucide-react';

interface InspectorPanelProps {
  model: FurnitureModel;
  onModelChange: (newModel: FurnitureModel) => void;
  selectedPartId: string | null;
  onSelectPart: (id: string | null) => void;
}

const WOOD_OPTIONS = getAllWoodSpecies().filter(s => s.id !== 'natural_birch');

/** Side inspector panel showing wood species selection, part list, and per-part dimensions. */
export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  model,
  onModelChange,
  selectedPartId,
  onSelectPart
}) => {
  const [activeTab, setActiveTab] = useState<'dimensions' | 'materials' | 'parts' | 'json'>('dimensions');
  const [rawJson, setRawJson] = useState(JSON.stringify(model, null, 2));
  const [jsonError, setJsonError] = useState<string | null>(null);

  // Sync rawJson when model changes externally
  React.useEffect(() => {
    setRawJson(JSON.stringify(model, null, 2));
    setJsonError(null);
  }, [model]);

  const updateParam = (updater: (draft: FurnitureModel) => void) => {
    const draft: FurnitureModel = JSON.parse(JSON.stringify(model));
    updater(draft);
    draft.updatedAt = new Date().toISOString();
    onModelChange(draft);
  };

  const handleJsonApply = () => {
    try {
      const parsed = JSON.parse(rawJson);
      if (!parsed.width || !parsed.height || !parsed.top) {
        throw new Error('Missing essential furniture attributes');
      }
      setJsonError(null);
      onModelChange(parsed);
    } catch (err: any) {
      setJsonError(err.message || 'Invalid JSON format');
    }
  };

  const { parts } = generateFurnitureGeometry(model);

  return (
    <div className="flex flex-col h-full bg-stone-900 border-l border-stone-800 text-stone-200">
      {/* Tabs */}
      <div className="flex border-b border-stone-800 bg-stone-900/90 text-xs">
        <button
          onClick={() => setActiveTab('dimensions')}
          className={`flex-1 py-3 px-2 flex items-center justify-center gap-1.5 font-medium transition border-b-2 ${
            activeTab === 'dimensions'
              ? 'border-amber-500 text-amber-400 bg-stone-800/50'
              : 'border-transparent text-stone-400 hover:text-stone-200'
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>Dims</span>
        </button>

        <button
          onClick={() => setActiveTab('materials')}
          className={`flex-1 py-3 px-2 flex items-center justify-center gap-1.5 font-medium transition border-b-2 ${
            activeTab === 'materials'
              ? 'border-amber-500 text-amber-400 bg-stone-800/50'
              : 'border-transparent text-stone-400 hover:text-stone-200'
          }`}
        >
          <Palette className="w-3.5 h-3.5" />
          <span>Wood</span>
        </button>

        <button
          onClick={() => setActiveTab('parts')}
          className={`flex-1 py-3 px-2 flex items-center justify-center gap-1.5 font-medium transition border-b-2 ${
            activeTab === 'parts'
              ? 'border-amber-500 text-amber-400 bg-stone-800/50'
              : 'border-transparent text-stone-400 hover:text-stone-200'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Parts ({parts.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('json')}
          className={`flex-1 py-3 px-2 flex items-center justify-center gap-1.5 font-medium transition border-b-2 ${
            activeTab === 'json'
              ? 'border-amber-500 text-amber-400 bg-stone-800/50'
              : 'border-transparent text-stone-400 hover:text-stone-200'
          }`}
        >
          <FileCode className="w-3.5 h-3.5" />
          <span>JSON</span>
        </button>
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5 text-xs">
        {/* 1. DIMENSIONS TAB */}
        {activeTab === 'dimensions' && (
          <div className="space-y-4">
            <div>
              <label className="text-stone-400 font-medium block mb-1.5">
                Overall Width: <span className="text-amber-400 font-mono font-bold">{model.width}"</span>
              </label>
              <input
                type="range"
                min="30"
                max="96"
                step="0.5"
                value={model.width}
                onChange={(e) => updateParam(d => { d.width = parseFloat(e.target.value); })}
                className="w-full accent-amber-500 bg-stone-800 h-1.5 rounded"
              />
              <div className="flex justify-between text-[10px] text-stone-500 mt-1">
                <span>30"</span>
                <span>60" standard</span>
                <span>96"</span>
              </div>
            </div>

            <div>
              <label className="text-stone-400 font-medium block mb-1.5">
                Overall Depth: <span className="text-amber-400 font-mono font-bold">{model.depth}"</span>
              </label>
              <input
                type="range"
                min="18"
                max="48"
                step="0.5"
                value={model.depth}
                onChange={(e) => updateParam(d => { d.depth = parseFloat(e.target.value); })}
                className="w-full accent-amber-500 bg-stone-800 h-1.5 rounded"
              />
              <div className="flex justify-between text-[10px] text-stone-500 mt-1">
                <span>18"</span>
                <span>28" standard</span>
                <span>48"</span>
              </div>
            </div>

            <div>
              <label className="text-stone-400 font-medium block mb-1.5">
                Desk Height: <span className="text-amber-400 font-mono font-bold">{model.height}"</span>
              </label>
              <input
                type="range"
                min="26"
                max="36"
                step="0.25"
                value={model.height}
                onChange={(e) => updateParam(d => { d.height = parseFloat(e.target.value); })}
                className="w-full accent-amber-500 bg-stone-800 h-1.5 rounded"
              />
              <div className="flex justify-between text-[10px] text-stone-500 mt-1">
                <span>26"</span>
                <span>30" standard ergonomic</span>
                <span>36"</span>
              </div>
            </div>

            <div className="border-t border-stone-800 pt-3">
              <h3 className="font-semibold text-stone-300 mb-2">Tabletop Stock</h3>
              <div className="space-y-3">
                <div>
                  <label className="text-stone-400 block mb-1">
                    Thickness: <span className="text-amber-400 font-mono">{model.top.thickness}"</span>
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[0.75, 1.0, 1.25, 1.75].map((t) => (
                      <button
                        key={t}
                        onClick={() => updateParam(d => { d.top.thickness = t; })}
                        className={`py-1 text-[11px] rounded border ${
                          model.top.thickness === t
                            ? 'bg-amber-600/30 text-amber-300 border-amber-500'
                            : 'border-stone-700 bg-stone-800/60 text-stone-300 hover:bg-stone-800'
                        }`}
                      >
                        {t}" ({t === 0.75 ? '4/4' : t === 1.25 ? '6/4' : t === 1.75 ? '8/4' : 'nominal'})
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-stone-400 block mb-1">
                    Overhang Sides: <span className="text-amber-400 font-mono">{model.top.overhangSides}"</span>
                  </label>
                  <input
                    type="range"
                    min="0"
                    max="4"
                    step="0.25"
                    value={model.top.overhangSides}
                    onChange={(e) => updateParam(d => { d.top.overhangSides = parseFloat(e.target.value); })}
                    className="w-full accent-amber-500 bg-stone-800 h-1.5 rounded"
                  />
                </div>
              </div>
            </div>

            <div className="border-t border-stone-800 pt-3">
              <h3 className="font-semibold text-stone-300 mb-2">Base Style</h3>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => updateParam(d => { d.base.type = 'four_legs'; })}
                  className={`p-2 rounded border text-left ${
                    model.base.type === 'four_legs'
                      ? 'bg-amber-600/20 border-amber-500 text-amber-300'
                      : 'border-stone-800 bg-stone-800/50 text-stone-400 hover:text-stone-200'
                  }`}
                >
                  <div className="font-medium text-xs">Four Legs</div>
                  <div className="text-[10px] opacity-70">Classic frame and apron</div>
                </button>
                <button
                  onClick={() => updateParam(d => { d.base.type = 'trestle'; })}
                  className={`p-2 rounded border text-left ${
                    model.base.type === 'trestle'
                      ? 'bg-amber-600/20 border-amber-500 text-amber-300'
                      : 'border-stone-800 bg-stone-800/50 text-stone-400 hover:text-stone-200'
                  }`}
                >
                  <div className="font-medium text-xs">Trestle Base</div>
                  <div className="text-[10px] opacity-70">Solid side panels and beam</div>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 2. MATERIALS TAB */}
        {activeTab === 'materials' && (
          <div className="space-y-4">
            <div>
              <label className="text-stone-400 font-medium block mb-2">Select Wood Species:</label>
              <div className="grid grid-cols-1 gap-2">
                {WOOD_OPTIONS.map((wood) => {
                  const isSelected = model.material.species === wood.id;
                  return (
                    <button
                      key={wood.id}
                      onClick={() => updateParam(d => { d.material.species = wood.id; })}
                      className={`flex items-center space-x-3 p-2.5 rounded-xl border text-left transition ${
                        isSelected
                          ? 'border-amber-500 bg-amber-950/30 text-white'
                          : 'border-stone-800 bg-stone-800/40 text-stone-300 hover:border-stone-700'
                      }`}
                    >
                      <div
                        className="w-7 h-7 rounded-lg border border-white/20 shadow-inner shrink-0"
                        style={{ backgroundColor: wood.getSwatchColor() }}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="font-medium text-xs truncate">{wood.getShortName()}</div>
                        <div className="text-[10px] text-stone-400">Hardwood</div>
                      </div>
                      {isSelected && <Check className="w-4 h-4 text-amber-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-stone-800 pt-3">
              <label className="text-stone-400 font-medium block mb-2">Top Finish Sheen:</label>
              <div className="grid grid-cols-3 gap-2">
                {(['matte', 'satin', 'gloss'] as const).map((finish) => (
                  <button
                    key={finish}
                    onClick={() => updateParam(d => { d.material.finish = finish; })}
                    className={`py-1.5 capitalize rounded-lg border text-center transition ${
                      model.material.finish === finish
                        ? 'border-amber-500 bg-amber-600/30 text-amber-300'
                        : 'border-stone-800 bg-stone-800/60 text-stone-400 hover:text-white'
                    }`}
                  >
                    {finish}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 3. PARTS TREE TAB */}
        {activeTab === 'parts' && (
          <div className="space-y-2">
            <p className="text-[11px] text-stone-400">
              Click a part to isolate it in the 3D viewport:
            </p>
            <div className="space-y-1.5 max-h-[480px] overflow-y-auto pr-1">
              {parts.map((p: any) => {
                const isSelected = selectedPartId === p.id;
                return (
                  <div
                    key={p.id}
                    onClick={() => onSelectPart(isSelected ? null : p.id)}
                    className={`p-2 rounded-lg border cursor-pointer transition flex items-center justify-between ${
                      isSelected
                        ? 'bg-amber-600/20 border-amber-500 text-amber-300'
                        : 'bg-stone-800/40 border-stone-800 hover:border-stone-700 text-stone-300'
                    }`}
                  >
                    <div className="min-w-0 pr-2">
                      <div className="font-medium truncate">{p.name}</div>
                      <div className="text-[10px] text-stone-500 font-mono">
                        {formatDim(p.dimensions[0])}" × {formatDim(p.dimensions[1])}" × {formatDim(p.dimensions[2])}"
                      </div>
                    </div>
                    <span className="text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-stone-800 text-stone-400 border border-stone-700">
                      {p.subassembly}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 4. JSON TAB */}
        {activeTab === 'json' && (
          <div className="h-full flex flex-col space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-stone-400">Editable Furniture JSON:</span>
              <button
                onClick={handleJsonApply}
                className="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 text-white rounded text-[11px] font-medium transition"
              >
                Apply Changes
              </button>
            </div>
            {jsonError && (
              <div className="p-2 rounded bg-rose-950/60 border border-rose-800 text-rose-300 text-[11px] flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{jsonError}</span>
              </div>
            )}
            <textarea
              value={rawJson}
              onChange={(e) => setRawJson(e.target.value)}
              className="w-full flex-1 min-h-[360px] bg-stone-950 text-amber-200/90 font-mono text-[11px] p-3 rounded-lg border border-stone-800 focus:outline-none focus:border-amber-500"
              spellCheck={false}
            />
          </div>
        )}
      </div>
    </div>
  );
};
