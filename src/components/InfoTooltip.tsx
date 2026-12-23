import { useEffect, useId, useRef, useState } from 'react';
import { HelpCircle, X } from 'lucide-react';

export const GLOSSARY = {
  officialCustomsRate:
    'The exchange rate set by the Central Bank of Nigeria to calculate your import duties and taxes.',
  marketRate:
    'The real Dollar rate you pay at the market or bank to settle your supplier balance.',
  hsCode:
    'A standard product code that tells Nigeria Customs which duty rate and permits apply to your goods.',
  latePortPenalty:
    'The daily fee (demurrage) shipping lines and terminals charge for every day your container stays past free port days.',
  formM:
    'The official import form opened through your Nigerian bank that locks in your Customs exchange rate before shipping.',
} as const;

interface InfoTooltipProps {
  term: string;
  text: string;
  align?: 'left' | 'center' | 'right';
}

export function InfoTooltip({ term, text, align = 'center' }: InfoTooltipProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLSpanElement | null>(null);
  const tooltipId = useId();

  useEffect(() => {
    if (!open) return;

    function handleOutside(event: MouseEvent | TouchEvent) {
      if (
        containerRef.current &&
        event.target instanceof Node &&
        !containerRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    }

    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const alignClass =
    align === 'right'
      ? 'right-0'
      : align === 'left'
        ? 'left-0'
        : 'left-1/2 -translate-x-1/2';

  return (
    <span
      ref={containerRef}
      className="relative inline-flex items-center align-middle"
      onMouseEnter={() => {
        if (typeof window !== 'undefined' && window.innerWidth >= 640) setOpen(true);
      }}
      onMouseLeave={() => {
        if (typeof window !== 'undefined' && window.innerWidth >= 640) setOpen(false);
      }}
    >
      <button
        type="button"
        aria-label={`What is ${term}?`}
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="inline-flex items-center justify-center rounded-full p-1.5 -m-1.5 text-[#64748B] hover:text-[#059669] focus-visible:text-[#059669] transition-colors cursor-pointer"
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>

      {open && (
        <>
          {/* Mobile bottom tooltip card (never clips off-screen or inside overflow-hidden) */}
          <span
            role="tooltip"
            className="sm:hidden fixed inset-x-4 bottom-24 z-50 rounded-2xl border border-white/10 bg-[#0F172A] p-4 text-left text-sm font-normal leading-relaxed text-white shadow-2xl pointer-events-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="flex items-start justify-between gap-3">
              <span className="block">
                <span className="block font-bold text-white mb-1">{term}</span>
                <span className="text-[#CBD5E1] text-xs leading-relaxed block">{text}</span>
              </span>
              <button
                type="button"
                aria-label="Close help tip"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setOpen(false);
                }}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </span>
          </span>

          {/* Desktop floating popover */}
          <span
            id={tooltipId}
            role="tooltip"
            className={`hidden sm:block absolute top-full mt-2 z-50 w-60 max-w-[min(15rem,85vw)] rounded-xl border border-[#E2E8F0] bg-[#0F172A] px-3 py-2.5 text-left text-xs font-normal leading-relaxed text-white shadow-lg pointer-events-none ${alignClass}`}
          >
            <span className="block font-semibold text-white mb-0.5">{term}</span>
            <span className="text-[#CBD5E1]">{text}</span>
          </span>
        </>
      )}
    </span>
  );
}
