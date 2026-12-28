import React from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { RoomWallsConfig, RoomWindowConfig } from '../types/furniture';

interface WallsModalProps {
  isOpen: boolean;
  onClose: () => void;
  value?: RoomWallsConfig;
  onChange: (next: RoomWallsConfig | undefined) => void;
}

const WALL_COLORS = [
  { label: 'Warm White', hex: '#f7f5f0' },
  { label: 'Soft Gray', hex: '#d6d3cd' },
  { label: 'Sage', hex: '#cfd6cc' },
  { label: 'Slate Navy', hex: '#3e4c5e' },
  { label: 'Terracotta', hex: '#c27862' },
];

const DEFAULT_CONFIG: RoomWallsConfig = {
  enabled: true,
  back: true,
  left: false,
  right: false,
  backGap: 0,
  leftGap: 0,
  rightGap: 0,
  height: 96,
  color: '#f7f5f0',
};

/** Modal for configuring surrounding room/alcove walls around the piece. */
export const WallsModal: React.FC<WallsModalProps> = ({
  isOpen,
  onClose,
  value,
  onChange,
}) => {
  if (!isOpen) return null;

  const current: RoomWallsConfig = value?.enabled
    ? { ...DEFAULT_CONFIG, ...value }
    : DEFAULT_CONFIG;

  const update = (patch: Partial<RoomWallsConfig>) => {
    onChange({
      ...current,
      ...patch,
      enabled: true,
    });
  };

  const applyPreset = (preset: 'none' | 'back' | 'left_corner' | 'right_corner' | 'alcove') => {
    if (preset === 'none') {
      onChange(undefined);
      return;
    }
    const base = { ...current, enabled: true, backGap: 0, leftGap: 0, rightGap: 0 };
    if (preset === 'back') {
      onChange({ ...base, back: true, left: false, right: false });
    } else if (preset === 'left_corner') {
      onChange({ ...base, back: true, left: true, right: false });
    } else if (preset === 'right_corner') {
      onChange({ ...base, back: true, left: false, right: true });
    } else {
      onChange({ ...base, back: true, left: true, right: true });
    }
  };

  const isCustomEnabled = Boolean(value?.enabled);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/40 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white border border-stone-200 rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200">
          <div>
            <h2 className="font-serif text-lg text-stone-900">Room Walls</h2>
            <p className="text-xs text-stone-500">
              Place walls around your piece for built-ins, corners, or alcoves.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Room Walls"
            className="p-1.5 text-stone-400 hover:text-stone-700 rounded-lg hover:bg-stone-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto">
          {/* Quick Presets */}
          <div>
            <span className="block text-[10px] font-sans font-semibold uppercase tracking-[0.04em] text-stone-400 mb-2">
              Presets
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => applyPreset('none')}
                className={`px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                  !isCustomEnabled
                    ? 'bg-stone-900 text-white border-stone-900'
                    : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                }`}
              >
                Studio Room
              </button>
              <button
                type="button"
                onClick={() => applyPreset('back')}
                className={`px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                  isCustomEnabled && current.back && !current.left && !current.right
                    ? 'bg-stone-900 text-white border-stone-900'
                    : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                }`}
              >
                Back Wall
              </button>
              <button
                type="button"
                onClick={() => applyPreset('left_corner')}
                className={`px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                  isCustomEnabled && current.back && current.left && !current.right
                    ? 'bg-stone-900 text-white border-stone-900'
                    : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                }`}
              >
                Left Corner
              </button>
              <button
                type="button"
                onClick={() => applyPreset('right_corner')}
                className={`px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                  isCustomEnabled && current.back && !current.left && current.right
                    ? 'bg-stone-900 text-white border-stone-900'
                    : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                }`}
              >
                Right Corner
              </button>
              <button
                type="button"
                onClick={() => applyPreset('alcove')}
                className={`px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer sm:col-span-2 ${
                  isCustomEnabled && current.back && current.left && current.right
                    ? 'bg-stone-900 text-white border-stone-900'
                    : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                }`}
              >
                Alcove (3 Walls)
              </button>
            </div>
          </div>

          {/* Individual Walls & Clearance */}
          <div className="space-y-2.5">
            <span className="block text-[10px] font-sans font-semibold uppercase tracking-[0.04em] text-stone-400">
              Walls and Clearance (inches)
            </span>

            {(
              [
                { key: 'back', gapKey: 'backGap', label: 'Back Wall' },
                { key: 'left', gapKey: 'leftGap', label: 'Left Wall' },
                { key: 'right', gapKey: 'rightGap', label: 'Right Wall' },
              ] as const
            ).map(({ key, gapKey, label }) => {
              const checked = isCustomEnabled && Boolean(current[key]);
              const gapVal = current[gapKey] ?? 0;
              return (
                <div
                  key={key}
                  className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg border border-stone-200 bg-stone-50/70"
                >
                  <label className="flex items-center gap-2.5 text-xs font-medium text-stone-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => update({ [key]: e.target.checked })}
                      className="rounded border-stone-300 text-stone-900 focus:ring-stone-900"
                    />
                    <span>{label}</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-stone-500">Gap</span>
                    <input
                      type="number"
                      min={0}
                      max={120}
                      step={0.5}
                      disabled={!checked}
                      value={gapVal}
                      onChange={(e) => {
                        const n = Math.max(0, Number(e.target.value) || 0);
                        update({ [gapKey]: n });
                      }}
                      className="w-16 px-2 py-1 text-xs text-right bg-white border border-stone-200 rounded disabled:opacity-40"
                    />
                    <span className="text-[11px] text-stone-500">in</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Wall Height & Color */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <span className="block text-[10px] font-sans font-semibold uppercase tracking-[0.04em] text-stone-400 mb-1.5">
                Wall Height
              </span>
              <div className="flex items-center gap-1.5">
                {[84, 96, 108].map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => update({ height: h })}
                    className={`px-2 py-1.5 rounded text-xs font-medium border cursor-pointer ${
                      (current.height ?? 96) === h && isCustomEnabled
                        ? 'bg-stone-900 text-white border-stone-900'
                        : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    {h / 12} ft
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-[10px] font-sans font-semibold uppercase tracking-[0.04em] text-stone-400 mb-1.5">
                Wall Color
              </span>
              <div className="flex items-center gap-1.5">
                {WALL_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    title={c.label}
                    onClick={() => update({ color: c.hex })}
                    style={{ backgroundColor: c.hex }}
                    className={`w-6 h-6 rounded-full border cursor-pointer transition-transform ${
                      (current.color || '#f7f5f0').toLowerCase() === c.hex.toLowerCase() && isCustomEnabled
                        ? 'border-stone-900 ring-2 ring-stone-900/20 scale-110'
                        : 'border-stone-300 hover:scale-105'
                    }`}
                  />
                ))}
                <input
                  type="color"
                  aria-label="Custom Wall Color"
                  value={current.color || '#f7f5f0'}
                  onChange={(e) => update({ color: e.target.value })}
                  className="w-6 h-6 p-0 border-0 rounded cursor-pointer bg-transparent"
                />
              </div>
            </div>
          </div>

          {/* Windows */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-sans font-semibold uppercase tracking-[0.04em] text-stone-400">
                Windows
              </span>
              <button
                type="button"
                onClick={() => {
                  const defaultWall: RoomWindowConfig['wall'] =
                    current.back ? 'back' : current.left ? 'left' : current.right ? 'right' : 'back';
                  const nextWallFlags =
                    !isCustomEnabled || (!current.back && !current.left && !current.right)
                      ? { back: true }
                      : {};
                  const nextWindows: RoomWindowConfig[] = [
                    ...(current.windows || []),
                    { wall: defaultWall, width: 36, height: 44, sillHeight: 30, offset: 0 },
                  ];
                  update({ ...nextWallFlags, windows: nextWindows });
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium bg-stone-100 hover:bg-stone-200 text-stone-800 cursor-pointer transition-colors"
              >
                <Plus className="w-3 h-3" />
                <span>Add Window</span>
              </button>
            </div>

            {(current.windows || []).length === 0 ? (
              <p className="text-xs text-stone-400">
                No custom windows added yet.
              </p>
            ) : (
              <div className="space-y-2">
                {(current.windows || []).map((win, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-lg border border-stone-200 bg-stone-50/70 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <select
                        aria-label={`Window ${idx + 1} Wall`}
                        value={win.wall}
                        onChange={(e) => {
                          const wall = e.target.value as RoomWindowConfig['wall'];
                          const nextWindows = (current.windows || []).map((w, i) =>
                            i === idx ? { ...w, wall } : w
                          );
                          update({ [wall]: true, windows: nextWindows });
                        }}
                        className="px-2 py-1 text-xs font-medium bg-white border border-stone-200 rounded cursor-pointer"
                      >
                        <option value="back">Back Wall</option>
                        <option value="left">Left Wall</option>
                        <option value="right">Right Wall</option>
                      </select>
                      <button
                        type="button"
                        aria-label={`Remove Window ${idx + 1}`}
                        onClick={() => {
                          const nextWindows = (current.windows || []).filter((_, i) => i !== idx);
                          update({ windows: nextWindows });
                        }}
                        className="p-1 text-stone-400 hover:text-red-600 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-4 gap-1.5">
                      {(
                        [
                          { field: 'width', label: 'W (in)', def: 36, min: 12, max: 120 },
                          { field: 'height', label: 'H (in)', def: 44, min: 12, max: 108 },
                          { field: 'sillHeight', label: 'Sill', def: 30, min: 0, max: 96 },
                          { field: 'offset', label: 'Offset', def: 0, min: -120, max: 120 },
                        ] as const
                      ).map(({ field, label, def, min, max }) => (
                        <label key={field} className="block">
                          <span className="block text-[10px] text-stone-500 mb-0.5">{label}</span>
                          <input
                            type="number"
                            min={min}
                            max={max}
                            step={1}
                            value={win[field] ?? def}
                            onChange={(e) => {
                              const raw = Number(e.target.value);
                              const val = Number.isFinite(raw) ? Math.max(min, Math.min(max, raw)) : def;
                              const nextWindows = (current.windows || []).map((w, i) =>
                                i === idx ? { ...w, [field]: val } : w
                              );
                              update({ windows: nextWindows });
                            }}
                            className="w-full px-1.5 py-1 text-xs bg-white border border-stone-200 rounded"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3 bg-stone-50 border-t border-stone-200">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-stone-900 hover:bg-stone-800 text-white text-xs font-medium rounded-lg transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
