import React, { useState, useEffect } from 'react';
import { X, Maximize2, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEscapeKey } from '../utils/useEscapeKey';

declare const __APP_VERSION__: string | undefined;

interface AboutModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface GalleryShot {
  src: string;
  alt: string;
  title: string;
  caption: string;
}

const BASE = import.meta.env.BASE_URL || '/';

const GALLERY_SHOTS: GalleryShot[] = [
  {
    src: `${BASE}about/prompt.png`,
    alt: 'Natural language furniture prompt',
    title: 'Describe What You Want to Build',
    caption: "Include as much or as little detail as you'd like."
  },
  {
    src: `${BASE}about/studio-3d.png`,
    alt: 'Interactive 3D workshop view',
    title: 'Refine in 3D',
    caption: 'Inspect in 3D and adjust anything conversationally, including dimensions, species, paint, joinery, and edge profiles, or even change the style completely.'
  },
  {
    src: `${BASE}about/drawer-open.png`,
    alt: 'Open drawer showing interior joinery',
    title: 'Inspect Joinery',
    caption: 'Select individual parts to customize finishes, or open drawers and doors to inspect joinery and construction.'
  },
  {
    src: `${BASE}about/exploded.png`,
    alt: 'Exploded assembly view',
    title: 'Explode the Assembly',
    caption: 'Toggle Explode to separate tops, frames, drawers, and panels so every component can be inspected individually.'
  },
  {
    src: `${BASE}about/cutlist.png`,
    alt: 'Cut List and Shopping List view',
    title: 'Generate a Cut List and Shopping List',
    caption: 'Parts grouped by functional unit alongside board-foot and sheet estimates, ready to print or export to Markdown and CSV.'
  },
  {
    src: `${BASE}about/photoreal.jpg`,
    alt: 'Photorealistic room render',
    title: 'Render a Studio Photo',
    caption: 'Generate a realistic studio photograph of your finished piece in its room setting.'
  }
];

/** Editorial About modal telling the tool's story through expandable studio screenshots and maker bio. */
export const AboutModal: React.FC<AboutModalProps> = ({ isOpen, onClose }) => {
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);
  const [missingImages, setMissingImages] = useState<Record<string, boolean>>({});

  const visibleShots = GALLERY_SHOTS.filter((s) => !missingImages[s.src]);
  const expandedShot =
    expandedIndex !== null && visibleShots[expandedIndex]
      ? visibleShots[expandedIndex]
      : null;

  useEscapeKey(isOpen && !expandedShot, onClose);

  useEffect(() => {
    if (expandedIndex === null || visibleShots.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setExpandedIndex(null);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        setExpandedIndex((prev) =>
          prev === null ? null : (prev - 1 + visibleShots.length) % visibleShots.length
        );
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        setExpandedIndex((prev) =>
          prev === null ? null : (prev + 1) % visibleShots.length
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expandedIndex, visibleShots.length]);

  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-stone-900/40 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative bg-white border-0 sm:border sm:border-stone-200 w-full max-w-4xl h-[100dvh] sm:h-auto sm:max-h-[90dvh] rounded-none sm:rounded-xl shadow-2xl flex flex-col min-h-0 overflow-hidden text-stone-900"
      >
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-stone-200 flex items-center justify-between gap-3 bg-[#faf9f5] flex-shrink-0">
          <div className="min-w-0">
            <h2 className="font-serif text-lg sm:text-xl font-normal text-stone-900">
              About
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close about dialog"
            className="h-8 w-8 flex items-center justify-center text-stone-400 hover:text-stone-900 hover:bg-stone-100 rounded-lg transition cursor-pointer flex-shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 sm:p-8 space-y-8 text-sm text-stone-700 leading-relaxed">
          <section className="space-y-3">
            <h3 className="font-serif text-2xl text-stone-900 font-normal">
              From a Plain-English Idea to a Shop-Ready Plan
            </h3>
            <p>
              This tool bridges furniture design and real-world construction. Describe a piece in plain English to build a 3D model composed of real structural boards, panels, and hardware, then finish with a cut list and a studio photo ready for sharing. Click any screenshot below to view it full-size.
            </p>
          </section>

          {/* Screenshot Story Gallery */}
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {visibleShots.map((shot, idx) => (
              <figure
                key={shot.src}
                className="group border border-stone-200 hover:border-stone-900 rounded-lg overflow-hidden bg-[#faf9f5] transition-colors flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => setExpandedIndex(idx)}
                  className="relative w-full h-48 overflow-hidden border-b border-stone-200 cursor-zoom-in bg-stone-100 text-left"
                  aria-label={`View ${shot.title} full size`}
                >
                  <img
                    src={shot.src}
                    alt={shot.alt}
                    onError={() => setMissingImages((prev) => ({ ...prev, [shot.src]: true }))}
                    className="w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                  <span className="absolute top-2.5 right-2.5 p-1.5 rounded-md bg-white/90 text-stone-700 border border-stone-200 opacity-0 group-hover:opacity-100 transition-opacity shadow-xs">
                    <Maximize2 className="w-3.5 h-3.5" />
                  </span>
                </button>
                <figcaption className="p-3.5 text-xs text-stone-600">
                  <span className="font-medium text-stone-900 block mb-0.5">{shot.title}</span>
                  {shot.caption}
                </figcaption>
              </figure>
            ))}
          </section>

          {/* About the Maker */}
          <section className="pt-5 border-t border-stone-200 space-y-3">
            <h4 className="font-sans text-xs uppercase tracking-[0.04em] text-stone-900 font-semibold">
              About Me
            </h4>
            <div className="flex flex-col sm:flex-row items-start gap-4 sm:gap-5">
              <img
                src={`${BASE}about/jared.png`}
                alt="Jared MacDonald"
                className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl object-cover border border-stone-200 shadow-xs flex-shrink-0"
              />
              <div className="space-y-2.5 min-w-0">
                <p>
                  I'm <strong>Jared MacDonald</strong>, a Boston-area woodworker with roughly 20 years of experience building custom furniture, built-ins, outdoor projects, and heirloom pieces meant to last for generations. Influenced by Shaker, Japanese, and mid-century modern traditions, my work centers on clean, simple designs crafted from high-quality materials.
                </p>
                <p className="text-xs text-stone-500">
                  This modeling tool grew out of frustration using tools like Google SketchUp for woodworking, where making small changes took a long time. Visit{' '}
                  <a
                    href="https://www.jaredmacdonald.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-stone-900 underline hover:text-amber-900 transition-colors"
                  >
                    jaredmacdonald.com
                  </a>{' '}
                  to see my portfolio and custom work.
                </p>
                <p className="text-xs text-stone-400">
                  Privacy note: During beta testing, this app logs anonymous usage events (feature usage and error counts) using a random browser ID. No prompts, project names, designs, or personal information are collected.
                </p>
                <p className="text-[11px] font-mono text-stone-400 pt-1">
                  Version: {typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev'}
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Full-Size Screenshot Lightbox */}
      {expandedShot && expandedIndex !== null && (
        <div
          onClick={(e) => {
            e.stopPropagation();
            setExpandedIndex(null);
          }}
          className="fixed inset-0 z-[60] bg-stone-950/85 backdrop-blur-sm flex items-center justify-center p-4 sm:p-8"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-6xl w-full max-h-full flex flex-col items-center"
          >
            <button
              type="button"
              onClick={() => setExpandedIndex(null)}
              aria-label="Close full-size screenshot"
              className="absolute -top-2 -right-2 sm:top-3 sm:right-3 z-10 p-2 rounded-full bg-white/95 hover:bg-white text-stone-900 shadow-lg cursor-pointer transition"
            >
              <X className="w-5 h-5" />
            </button>

            {visibleShots.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setExpandedIndex((expandedIndex - 1 + visibleShots.length) % visibleShots.length)
                  }
                  aria-label="Previous screenshot"
                  className="absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 z-10 p-2.5 rounded-full bg-white/90 hover:bg-white text-stone-900 shadow-lg cursor-pointer transition"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setExpandedIndex((expandedIndex + 1) % visibleShots.length)}
                  aria-label="Next screenshot"
                  className="absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 z-10 p-2.5 rounded-full bg-white/90 hover:bg-white text-stone-900 shadow-lg cursor-pointer transition"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}

            <img
              src={expandedShot.src}
              alt={expandedShot.alt}
              className="max-w-full max-h-[82dvh] object-contain rounded-lg shadow-2xl border border-stone-700/50 bg-stone-900"
            />
            <div className="mt-3 text-center max-w-2xl">
              <p className="text-sm font-medium text-white">
                {expandedShot.title}{' '}
                <span className="text-xs font-mono text-stone-400 ml-1.5">
                  ({expandedIndex + 1} / {visibleShots.length})
                </span>
              </p>
              <p className="text-xs text-stone-300 mt-0.5">{expandedShot.caption}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
