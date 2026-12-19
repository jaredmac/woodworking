import React, { useState } from 'react';
import { CutPart, FurnitureSpec, WoodSpecies } from '../types/furniture';
import { generateCutList, exportCutListToCSV, exportCutListToMarkdown, formatDim, groupCutPartsByCategory } from '../engine/cutlist';
import { downloadCsvFile, downloadMarkdownFile } from '../utils/export';
import { useEscapeKey } from '../utils/useEscapeKey';
import { Download, Printer, X, FileDown } from 'lucide-react';

interface CutListModalProps {
  model: FurnitureSpec;
  species?: WoodSpecies;
  isOpen: boolean;
  onClose: () => void;
  onShoppingListOpened?: () => void;
  onExported?: () => void;
}

/** Modal displaying the grouped hardwood, plywood, and shopping cut list with CSV/Markdown export. */
export const CutListModal: React.FC<CutListModalProps> = ({
  model,
  species = 'white_oak',
  isOpen,
  onClose,
  onShoppingListOpened,
  onExported,
}) => {
  const [activeTab, setActiveTab] = useState<'cutlist' | 'shopping'>('cutlist');
  useEscapeKey(isOpen, onClose);

  if (!isOpen) return null;

  const report = generateCutList(model, species);
  const hasBothMaterials = report.hardwoodParts.length > 0 && report.plywoodParts.length > 0;

  const handleExportCSV = () => {
    const csvData = exportCutListToCSV(report, model.name);
    const filename = `${model.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}-cutlist.csv`;
    downloadCsvFile(csvData, filename);
    onExported?.();
  };

  const handleExportMarkdown = () => {
    const markdown = exportCutListToMarkdown(model, species);
    const filename = `${model.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-cutlist.md`;
    downloadMarkdownFile(markdown, filename);
    onExported?.();
  };

  const handlePrint = () => {
    window.print();
    onExported?.();
  };

  const renderPartTable = (parts: CutPart[]) => {
    const groups = groupCutPartsByCategory(parts);
    return (
      <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
        <table className="w-full min-w-[540px] table-fixed text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-stone-200 text-stone-400 font-mono text-[11px] uppercase">
              <th className="py-2 px-3 w-72">Part Name</th>
              <th className="py-2 px-3 w-16 text-center">Qty</th>
              <th className="py-2 px-3 w-36">Thickness × Width</th>
              <th className="py-2 px-3 w-24">Length</th>
              <th className="py-2 px-3" aria-hidden="true" />
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100 font-mono text-stone-800">
            {groups.map((group) => (
              <React.Fragment key={group.category || 'all'}>
                {group.category && (
                  <tr className="bg-stone-50/80">
                    <td
                      colSpan={5}
                      className="py-1.5 px-3 font-sans text-[11px] font-semibold uppercase tracking-[0.04em] text-stone-500"
                    >
                      {group.category}
                    </td>
                  </tr>
                )}
                {group.parts.map((p) => (
                  <tr key={p.id} className="hover:bg-[#faf9f5] transition">
                    <td className="py-2 px-3 font-sans font-medium text-stone-900">
                      <span>{p.name}</span>
                      {hasBothMaterials && (
                        <span className="text-stone-400 font-normal">
                          {' '}({p.isPlywood ? 'Plywood' : 'Hardwood'})
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-center font-bold text-stone-900">{p.quantity}</td>
                    <td className="py-2 px-3">{formatDim(p.thickness)}"x{formatDim(p.width)}"</td>
                    <td className="py-2 px-3">{formatDim(p.length)}"</td>
                    <td className="py-2 px-3 font-sans text-[11px] text-stone-500">
                      {p.isGlueUp && p.glueUpBoards ? (
                        <span title="Solid hardwood panels wider than 10&quot; are typically glued up from narrower boards (8&quot;–10&quot; stock)">
                          Glued-up (~{p.glueUpBoards} boards)
                        </span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-stone-900/40 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative bg-white border-0 sm:border sm:border-stone-200 w-full max-w-5xl h-[100dvh] sm:h-[min(85dvh,760px)] sm:max-h-[92dvh] rounded-none sm:rounded-xl shadow-2xl flex flex-col min-h-0 overflow-hidden text-stone-900"
      >
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-stone-200 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 bg-[#faf9f5] flex-shrink-0">
          <div className="min-w-0 pr-10 sm:pr-0">
            <h2 className="font-serif text-lg sm:text-xl font-normal text-stone-900 truncate">
              Cut List and Shopping List
            </h2>
            <p className="text-xs text-stone-500 font-sans mt-0.5 truncate">
              {model.name}
            </p>
          </div>
          <div className="flex items-center flex-wrap sm:flex-nowrap gap-2 flex-shrink-0">
            <button
              onClick={handlePrint}
              className="h-8 flex items-center space-x-1.5 px-3 bg-white hover:bg-stone-50 text-stone-800 border border-stone-300 rounded-lg text-xs font-medium transition shadow-sm cursor-pointer"
              title="Print"
            >
              <Printer className="w-3.5 h-3.5 text-stone-500" />
              <span>Print</span>
            </button>
            <button
              onClick={handleExportMarkdown}
              className="h-8 flex items-center space-x-1.5 px-3 bg-white hover:bg-stone-50 text-stone-800 border border-stone-300 rounded-lg text-xs font-medium transition shadow-sm cursor-pointer"
              title="Download Markdown Cut List (.md)"
            >
              <FileDown className="w-3.5 h-3.5 text-stone-500" />
              <span>Export .MD</span>
            </button>
            <button
              onClick={handleExportCSV}
              className="h-8 flex items-center space-x-1.5 px-3 bg-white hover:bg-stone-50 text-stone-800 border border-stone-300 rounded-lg text-xs font-medium transition shadow-sm cursor-pointer"
              title="Download CSV Cut List (.csv)"
            >
              <Download className="w-3.5 h-3.5 text-stone-500" />
              <span>Export CSV</span>
            </button>
            <button
              onClick={onClose}
              aria-label="Close cut list"
              className="absolute top-3.5 right-3.5 sm:static h-8 w-8 flex items-center justify-center text-stone-400 hover:text-stone-900 hover:bg-stone-100 rounded-lg transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="px-4 sm:px-6 py-2.5 border-b border-stone-200 bg-[#faf9f5]/60 flex items-center space-x-2 text-xs overflow-x-auto flex-shrink-0">
          <button
            onClick={() => setActiveTab('cutlist')}
            className={`flex-shrink-0 whitespace-nowrap px-3.5 py-1.5 rounded-md font-medium transition cursor-pointer ${
              activeTab === 'cutlist'
                ? 'bg-stone-900 text-white'
                : 'text-stone-600 hover:text-stone-900 hover:bg-stone-200/50'
            }`}
          >
            Cut List
          </button>
          <button
            onClick={() => {
              if (activeTab !== 'shopping') {
                setActiveTab('shopping');
                onShoppingListOpened?.();
              }
            }}
            className={`flex-shrink-0 whitespace-nowrap px-3.5 py-1.5 rounded-md font-medium transition cursor-pointer ${
              activeTab === 'shopping'
                ? 'bg-stone-900 text-white'
                : 'text-stone-600 hover:text-stone-900 hover:bg-stone-200/50'
            }`}
          >
            Shopping List
          </button>
        </div>

        {/* Content Area */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-6">
          {/* Unified Cut List (grouped by functional unit) */}
          {activeTab === 'cutlist' && report.parts.length > 0 && (
            <div>
              {renderPartTable(report.parts)}
            </div>
          )}

          {/* Shopping List Tab */}
          {activeTab === 'shopping' && (
            <div className="space-y-6">
              <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
                <table className="w-full min-w-[500px] text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-stone-200 text-stone-400 font-mono text-[11px] uppercase">
                      <th className="py-2 px-3">Thickness</th>
                      <th className="py-2 px-3">Material</th>
                      <th className="py-2 px-3">Quantity</th>
                      <th className="py-2 px-3">Used For</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 text-stone-800">
                    {report.hardwoodGroups.map((g, idx) => (
                      <tr key={`hw-${idx}`} className="hover:bg-[#faf9f5] transition">
                        <td className="py-2 px-3 font-semibold text-stone-900">{g.nominal}</td>
                        <td className="py-2 px-3 text-stone-600">{g.material}</td>
                        <td className="py-2 px-3 font-mono font-bold text-stone-900">
                          {g.recommendedBF.toFixed(1)} BF
                        </td>
                        <td className="py-2 px-3 text-stone-500 text-[11px]">{g.parts.slice(0, 3).join(', ')}</td>
                      </tr>
                    ))}
                    {report.plywoodGroups.map((g, idx) => (
                      <tr key={`ply-${idx}`} className="hover:bg-[#faf9f5] transition">
                        <td className="py-2 px-3 font-semibold text-stone-900">{formatDim(g.thickness)}"</td>
                        <td className="py-2 px-3 text-stone-600">{g.material}</td>
                        <td className="py-2 px-3 font-mono font-bold text-stone-900">
                          {g.sheetsNeeded} Sheet{g.sheetsNeeded > 1 ? 's' : ''}
                        </td>
                        <td className="py-2 px-3 text-stone-500 text-[11px]">{g.parts.slice(0, 3).join(', ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {/* Shopping List Summary Stats */}
              <div className="pt-4 border-t border-stone-200 grid grid-cols-3 sm:flex sm:items-center gap-4 sm:gap-8 text-xs">
                <div>
                  <span className="text-stone-400 block text-[10px] uppercase font-sans font-medium tracking-[0.04em]">Total Parts</span>
                  <span className="font-mono text-base font-bold text-stone-900">{report.totalPartsCount}</span>
                </div>
                <div>
                  <span className="text-stone-400 block text-[10px] uppercase font-sans font-medium tracking-[0.04em]">Hardwood (+20% Waste)</span>
                  <span className="font-mono text-base font-bold text-stone-900">{report.estimatedBoardFeetWithWaste} BF</span>
                </div>
                <div>
                  <span className="text-stone-400 block text-[10px] uppercase font-sans font-medium tracking-[0.04em]">Plywood (4' × 8' Sheets)</span>
                  <span className="font-mono text-base font-bold text-stone-900">
                    {report.totalPlywoodSheets} Sheet{report.totalPlywoodSheets !== 1 ? 's' : ''}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Beta Verification Disclaimer */}
        <div className="px-4 sm:px-6 py-2.5 border-t border-stone-200 bg-[#faf9f5] text-xs text-stone-600 italic flex-shrink-0">
          Beta: always verify joinery and dimensions before cutting stock.
        </div>
      </div>
    </div>
  );
};
