import React, { useState } from 'react';
import { FurnitureModel, WoodSpecies } from '../types/furniture';
import { getClientFinishSpecies } from '../types/woodSpecies';
import { Viewport3D } from './Viewport3D';
import {
  Sparkles,
  ArrowLeft,
  CheckCircle,
  Compass,
  Box,
  Layers,
  Heart
} from 'lucide-react';

interface ClientViewProps {
  model: FurnitureModel;
  onExitClientView: () => void;
  onModelUpdate: (updated: FurnitureModel) => void;
}

const CLIENT_FINISHES = getClientFinishSpecies();

/** Read-only client presentation view with wood finish swapping, dimensions, and exploded view. */
export const ClientView: React.FC<ClientViewProps> = ({
  model,
  onExitClientView,
  onModelUpdate
}) => {
  const [explodeFactor, setExplodeFactor] = useState(0);
  const [showDimensions, setShowDimensions] = useState(true);
  const [wireframe, setWireframe] = useState(false);
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [isApproved, setIsApproved] = useState(false);

  const handleFinishChange = (species: WoodSpecies) => {
    const updated = { ...model, material: { ...model.material, species } };
    onModelUpdate(updated);
  };

  return (
    <div className="relative w-screen h-screen bg-stone-950 flex flex-col select-none overflow-hidden text-stone-100">
      {/* Client Header */}
      <header className="z-10 bg-stone-900/90 backdrop-blur-md border-b border-stone-800/80 px-6 py-3.5 flex items-center justify-between">
        <div className="flex items-center space-x-4">
          <button
            onClick={onExitClientView}
            className="flex items-center space-x-1.5 px-3 py-1.5 text-xs font-medium text-stone-400 hover:text-white bg-stone-800/80 hover:bg-stone-800 rounded-lg transition border border-stone-700/60"
            title="Return to Woodworking Studio"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Studio</span>
          </button>

          <div>
            <div className="flex items-center space-x-2">
              <h1 className="text-base font-semibold text-white">{model.name}</h1>
              <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded-full font-medium">
                Client 3D Showcase
              </span>
            </div>
            <p className="text-xs text-stone-400 font-mono">
              Dimensions: {model.width}" W × {model.height}" H × {model.depth}" D • Handcrafted Solid Wood
            </p>
          </div>
        </div>

        {/* Client Approval Action */}
        <div className="flex items-center space-x-3">
          <button
            onClick={() => setIsApproved(!isApproved)}
            className={`flex items-center space-x-2 px-4 py-2 rounded-xl text-xs font-semibold shadow-lg transition ${
              isApproved
                ? 'bg-emerald-600 text-white'
                : 'bg-amber-600 hover:bg-amber-500 text-white'
            }`}
          >
            <CheckCircle className="w-4 h-4" />
            <span>{isApproved ? 'Proposal Approved!' : 'Approve Custom Design'}</span>
          </button>
        </div>
      </header>

      {/* 3D Main Viewport */}
      <div className="flex-1 relative">
        <Viewport3D
          spec={model}
          primarySpecies={model.material?.species || 'white_oak'}
          wireframe={wireframe}
          setWireframe={setWireframe}
          selectedPartId={selectedPartId}
          setSelectedPartId={setSelectedPartId}
        />

        {/* Client Floating Wood Selector Bar */}
        <div className="absolute top-5 left-1/2 -translate-x-1/2 bg-stone-900/90 backdrop-blur-md border border-stone-700/70 px-4 py-2 rounded-2xl shadow-2xl flex items-center space-x-3">
          <span className="text-xs font-medium text-stone-300 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            Finish:
          </span>
          <div className="flex items-center space-x-2">
            {CLIENT_FINISHES.map((f) => {
              const active = model.material.species === f.id;
              return (
                <button
                  key={f.id}
                  onClick={() => handleFinishChange(f.id)}
                  className={`flex items-center space-x-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition border ${
                    active
                      ? 'bg-stone-800 text-amber-300 border-amber-500 shadow-sm'
                      : 'bg-stone-950/60 text-stone-400 border-stone-800 hover:border-stone-700 hover:text-stone-200'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full inline-block border border-white/20"
                    style={{ backgroundColor: f.getSwatchColor() }}
                  />
                  <span>{f.getShortName()}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Client Guidance Tooltip */}
        <div className="absolute bottom-16 right-5 bg-stone-900/80 backdrop-blur border border-stone-800 p-3 rounded-xl max-w-xs text-xs text-stone-400 pointer-events-none shadow-xl hidden md:block">
          <div className="font-semibold text-stone-200 mb-1 flex items-center gap-1">
            <Compass className="w-3.5 h-3.5 text-amber-500" />
            Interactive 3D Controls
          </div>
          <p className="leading-relaxed text-[11px]">
            • Click and drag to orbit 360°<br />
            • Scroll to zoom in/out<br />
            • Right click and drag to pan<br />
            • Use slider below to explode joinery
          </p>
        </div>
      </div>
    </div>
  );
};
