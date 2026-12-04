import React, { useState } from 'react';
import { FurnitureSpec, WoodSpecies } from '../types/furniture';
import { generateCutList, exportCutListToCSV, exportCutListToMarkdown, formatDim } from '../engine/cutlist';
import { downloadCsvFile, downloadMarkdownFile } from '../utils/export';
import { Download, Printer, X, ClipboardList, Layers, Trees, FileDown } from 'lucide-react';

interface CutListModalProps {
  model: FurnitureSpec;
  species?: WoodSpecies;
  isOpen: boolean;
  onClose: () => void;
}

/** Modal displaying the grouped hardwood, plywood, and shopping cut list with CSV/Markdown export. */
export const CutListModal: React.FC<CutListModalProps> = ({ model, species = 'white_oak', isOpen, onClose }) => {
  const [activeTab, setActiveTab] = useState<'all' | 'hardwood' | 'plywood' | 'shopping'>('all');

  if (!isOpen) return null;

  const report = generateCutList(model, species);

  const handleExportCSV = () => {
    const csvData = exportCutListToCSV(report, model.name);
    const filename = `${model.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}-cutlist.csv`;
    downloadCsvFile(csvData, filename);
  };

  const handleExportMarkdown = () => {
    const markdown = exportCutListToMarkdown(model, species);
    const filename = `${model.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-cutlist.md`;
    downloadMarkdownFile(markdown, filename);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-stone-900/40 backdrop-blur-sm">
      <div className="bg-white border-0 sm:border sm:border-stone-200 w-full max-w-5xl h-[100dvh] sm:h-auto sm:max-h-[92dvh] rounded-none sm:rounded-xl shadow-2xl flex flex-col min-h-0 overflow-hidden text-stone-900">
        {/* Editorial Header */}
        <div className="p-4 sm:p-5 border-b border-stone-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-[#faf9f5] flex-shrink-0">
          <div className="pr-8 sm:pr-0 min-w-0">
            <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-stone-400 block mb-0.5">
              Jared MacDonald Woodworking · Specification
            </span>
            <h2 className="font-serif text-lg sm:text-xl font-normal text-stone-900 truncate">
              Cut List & Bill of Materials — {model.name}
            </h2>
            <p className="text-xs text-stone-500 font-sans mt-0.5">
              {report.totalPartsCount} total parts ({report.hardwoodPartsCount} Solid Hardwood, {report.plywoodPartsCount} Plywood Sheet Goods)
            </p>
          </div>
          <div className="flex items-center flex-wrap gap-2">
            <button
              onClick={handlePrint}
              className="p-2 text-stone-400 hover:text-stone-900 hover:bg-stone-100 rounded-lg transition cursor-pointer"
              title="Print"
            >
              <Printer className="w-4 h-4" />
            </button>
            <button
              onClick={handleExportMarkdown}
              className="flex items-center space-x-1.5 px-3 py-1.5 bg-white hover:bg-stone-50 text-stone-800 border border-stone-300 rounded-lg text-xs font-medium transition shadow-sm cursor-pointer"
              title="Download Markdown Cut List (.md)"
            >
              <FileDown className="w-3.5 h-3.5 text-stone-500" />
              <span>Export .MD</span>
            </button>
            <button
              onClick={handleExportCSV}
              className="flex items-center space-x-1.5 px-3 py-1.5 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-xs font-medium transition shadow-sm cursor-pointer"
              title="Download CSV Cut List (.csv)"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              onClick={onClose}
              aria-label="Close cut list"
              className="absolute top-3.5 right-3.5 sm:static p-2 text-stone-400 hover:text-stone-900 hover:bg-stone-100 rounded-lg transition sm:ml-1 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="px-4 sm:px-6 py-2.5 border-b border-stone-200 bg-[#faf9f5]/60 flex items-center space-x-2 text-xs overflow-x-auto flex-shrink-0">
          <button
            onClick={() => setActiveTab('all')}
            className={`flex-shrink-0 whitespace-nowrap px-3.5 py-1.5 rounded-md font-medium transition cursor-pointer ${
              activeTab === 'all'
                ? 'bg-stone-900 text-white'
                : 'text-stone-600 hover:text-stone-900 hover:bg-stone-200/50'
            }`}
          >
            All Parts ({report.totalPartsCount})
          </button>
          <button
            onClick={() => setActiveTab('hardwood')}
            className={`flex-shrink-0 whitespace-nowrap flex items-center space-x-1.5 px-3.5 py-1.5 rounded-md font-medium transition cursor-pointer ${
              activeTab === 'hardwood'
                ? 'bg-stone-900 text-white'
                : 'text-stone-600 hover:text-stone-900 hover:bg-stone-200/50'
            }`}
          >
            <Trees className="w-3.5 h-3.5" />
            <span>Solid Hardwood (≤10") ({report.hardwoodPartsCount})</span>
          </button>
          <button
            onClick={() => setActiveTab('plywood')}
            className={`flex-shrink-0 whitespace-nowrap flex items-center space-x-1.5 px-3.5 py-1.5 rounded-md font-medium transition cursor-pointer ${
              activeTab === 'plywood'
                ? 'bg-stone-900 text-white'
                : 'text-stone-600 hover:text-stone-900 hover:bg-stone-200/50'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Plywood Sheet Goods (&gt;10") ({report.plywoodPartsCount})</span>
          </button>
          <button
            onClick={() => setActiveTab('shopping')}
            className={`flex-shrink-0 whitespace-nowrap px-3.5 py-1.5 rounded-md font-medium transition cursor-pointer ${
              activeTab === 'shopping'
                ? 'bg-stone-900 text-white'
                : 'text-stone-600 hover:text-stone-900 hover:bg-stone-200/50'
            }`}
          >
            Lumber Yard Shopping List
          </button>
        </div>

        {/* Content Area */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-6">
          {/* Hardwood Section */}
          {(activeTab === 'all' || activeTab === 'hardwood') && report.hardwoodParts.length > 0 && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="flex items-center space-x-2">
                  <Trees className="w-4 h-4 text-stone-600" />
                  <h3 className="text-xs font-bold text-stone-900 uppercase tracking-wider font-mono">
                    Solid Hardwood Components (≤ 10" Width)
                  </h3>
                </div>
                <span className="text-xs text-stone-500 font-mono">
                  {report.hardwoodPartsCount} parts · {report.totalBoardFeet} Net BF
                </span>
              </div>
              <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
              <table className="w-full min-w-[540px] text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 text-stone-400 font-mono text-[11px] uppercase">
                    <th className="py-2 px-3">Part Name</th>
                    <th className="py-2 px-3 text-center">Qty</th>
                    <th className="py-2 px-3">Thickness × Width</th>
                    <th className="py-2 px-3">Length</th>
                    <th className="py-2 px-3">Material</th>
                    <th className="py-2 px-3 text-right">Board Feet (BF)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 font-mono text-stone-800">
                  {report.hardwoodParts.map((p) => (
                    <tr key={p.id} className="hover:bg-[#faf9f5] transition">
                      <td className="py-2 px-3 font-sans font-medium text-stone-900">{p.name}</td>
                      <td className="py-2 px-3 text-center font-bold text-stone-900">{p.quantity}</td>
                      <td className="py-2 px-3">{formatDim(p.thickness)}"x{formatDim(p.width)}"</td>
                      <td className="py-2 px-3">{formatDim(p.length)}"</td>
                      <td className="py-2 px-3 font-sans text-stone-600">{p.material}</td>
                      <td className="py-2 px-3 text-right text-stone-900 font-semibold">{p.boardFeet.toFixed(2)} BF</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          )}

          {/* Plywood Section */}
          {(activeTab === 'all' || activeTab === 'plywood') && report.plywoodParts.length > 0 && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="flex items-center space-x-2">
                  <Layers className="w-4 h-4 text-stone-600" />
                  <h3 className="text-xs font-bold text-stone-900 uppercase tracking-wider font-mono">
                    Plywood Sheet Goods Components (&gt; 10" Width)
                  </h3>
                </div>
                <span className="text-xs text-stone-500 font-mono">
                  {report.plywoodPartsCount} parts · {report.totalPlywoodAreaSqFt} sq ft · {report.totalPlywoodSheets} Sheet(s) (4' × 8')
                </span>
              </div>
              <p className="text-[11px] text-stone-500 mb-2 italic">
                *Components wider than 10" are classified as Plywood to ensure cross-grain dimensional stability, cut from standard 4' × 8' sheets.
              </p>
              <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
              <table className="w-full min-w-[540px] text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 text-stone-400 font-mono text-[11px] uppercase">
                    <th className="py-2 px-3">Part Name</th>
                    <th className="py-2 px-3 text-center">Qty</th>
                    <th className="py-2 px-3">Thickness × Width</th>
                    <th className="py-2 px-3">Length</th>
                    <th className="py-2 px-3">Material / Veneer</th>
                    <th className="py-2 px-3 text-right">Net Area</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 font-mono text-stone-800">
                  {report.plywoodParts.map((p) => (
                    <tr key={p.id} className="hover:bg-[#faf9f5] transition">
                      <td className="py-2 px-3 font-sans font-medium text-stone-900">{p.name}</td>
                      <td className="py-2 px-3 text-center font-bold text-stone-900">{p.quantity}</td>
                      <td className="py-2 px-3">{formatDim(p.thickness)}"x{formatDim(p.width)}"</td>
                      <td className="py-2 px-3">{formatDim(p.length)}"</td>
                      <td className="py-2 px-3 font-sans text-stone-600">{p.material}</td>
                      <td className="py-2 px-3 text-right text-stone-900 font-semibold">{p.areaSqFt.toFixed(2)} sq ft</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          )}

          {/* Shopping List Tab */}
          {activeTab === 'shopping' && (
            <div className="space-y-6">
              {/* Hardwood Rough Stock */}
              <div>
                <h3 className="text-xs font-bold text-stone-900 uppercase tracking-wider mb-2 font-mono">
                  Solid Hardwood Lumber (Milled from Rough Boards with +20% Waste)
                </h3>
                <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
                <table className="w-full min-w-[540px] text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-stone-200 text-stone-400 font-mono text-[11px] uppercase">
                      <th className="py-2 px-3">Stock / Thickness</th>
                      <th className="py-2 px-3">Material</th>
                      <th className="py-2 px-3">Net Volume</th>
                      <th className="py-2 px-3">Recommended Purchase (+20%)</th>
                      <th className="py-2 px-3">Used For</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 text-stone-800">
                    {report.hardwoodGroups.map((g, idx) => (
                      <tr key={idx} className="hover:bg-[#faf9f5] transition">
                        <td className="py-2 px-3 font-semibold text-stone-900">{g.nominal}</td>
                        <td className="py-2 px-3 text-stone-600">{g.material}</td>
                        <td className="py-2 px-3 font-mono">{g.netBF.toFixed(1)} BF</td>
                        <td className="py-2 px-3 font-mono font-bold text-stone-900">{g.recommendedBF.toFixed(1)} BF</td>
                        <td className="py-2 px-3 text-stone-500 text-[11px]">{g.parts.slice(0, 3).join(', ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </div>

              {/* Plywood Sheet Goods */}
              {report.plywoodGroups.length > 0 && (
                <div>
                  <h3 className="text-xs font-bold text-stone-900 uppercase tracking-wider mb-2 font-mono">
                    Plywood Sheet Goods (Standard 4' × 8' Sheets @ 32 sq ft per sheet)
                  </h3>
                  <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
                  <table className="w-full min-w-[540px] text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-stone-200 text-stone-400 font-mono text-[11px] uppercase">
                        <th className="py-2 px-3">Sheet Thickness</th>
                        <th className="py-2 px-3">Material / Veneer</th>
                        <th className="py-2 px-3">Net Area</th>
                        <th className="py-2 px-3">Standard 4' × 8' Sheets to Buy</th>
                        <th className="py-2 px-3">Used For</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 text-stone-800">
                      {report.plywoodGroups.map((g, idx) => (
                        <tr key={idx} className="hover:bg-[#faf9f5] transition">
                          <td className="py-2 px-3 font-semibold text-stone-900">{g.thickness}" Plywood Sheet</td>
                          <td className="py-2 px-3 text-stone-600">{g.material}</td>
                          <td className="py-2 px-3 font-mono">{g.netAreaSqFt.toFixed(1)} sq ft</td>
                          <td className="py-2 px-3 font-mono font-bold text-stone-900">
                            {g.sheetsNeeded} Sheet{g.sheetsNeeded > 1 ? 's' : ''} (4' × 8')
                          </td>
                          <td className="py-2 px-3 text-stone-500 text-[11px]">{g.parts.slice(0, 3).join(', ')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Editorial Footer Summary Stats */}
        <div className="p-3.5 sm:p-5 border-t border-stone-200 bg-[#faf9f5] flex flex-col sm:flex-row sm:items-center sm:justify-between text-xs gap-3 sm:gap-4 flex-shrink-0">
          <div className="grid grid-cols-2 sm:flex sm:items-center gap-3 sm:gap-8">
            <div>
              <span className="text-stone-400 block text-[10px] uppercase font-mono tracking-wider">Total Parts</span>
              <span className="font-mono text-base font-bold text-stone-900">{report.totalPartsCount}</span>
            </div>
            <div>
              <span className="text-stone-400 block text-[10px] uppercase font-mono tracking-wider">Hardwood Net BF</span>
              <span className="font-mono text-base font-bold text-stone-900">{report.totalBoardFeet} BF</span>
            </div>
            <div>
              <span className="text-stone-400 block text-[10px] uppercase font-mono tracking-wider">Rough Lumber (+20%)</span>
              <span className="font-mono text-base font-bold text-stone-900">{report.estimatedBoardFeetWithWaste} BF</span>
            </div>
            <div>
              <span className="text-stone-400 block text-[10px] uppercase font-mono tracking-wider">Standard 4' × 8' Sheets</span>
              <span className="font-mono text-base font-bold text-stone-900">
                {report.totalPlywoodSheets} Sheet{report.totalPlywoodSheets !== 1 ? 's' : ''}
              </span>
            </div>
          </div>
          <div className="text-[11px] text-stone-400 font-mono">
            Pieces &gt; 10" wide classified as plywood sheet goods.
          </div>
        </div>
      </div>
    </div>
  );
};
