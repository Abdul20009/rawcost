import type { ReactNode } from 'react';
import { Check, FileDown, RefreshCw } from 'lucide-react';
import { formatFx } from '../lib/format.ts';
import type { RatesLatestResponse } from '../lib/types.ts';
import { GLOSSARY, InfoTooltip } from './InfoTooltip.tsx';

export type ScreenId = 'deal-check' | 'results' | 'shipment-desk' | 'close-out' | 'agent-view';

interface AppShellProps {
  activeScreen: ScreenId;
  onSelectScreen: (screen: ScreenId) => void;
  rates: RatesLatestResponse | null;
  pendingReviewCount: number;
  activePortCount: number;
  onRefresh: () => void;
  isRefreshing: boolean;
  children: ReactNode;
}

const WORKFLOW_STEPS: Array<{
  id: Exclude<ScreenId, 'agent-view'>;
  number: number;
  label: string;
  mobileLabel: string;
}> = [
  { id: 'deal-check', number: 1, label: 'Enter Order', mobileLabel: 'Order' },
  { id: 'results', number: 2, label: 'Profit & Risk', mobileLabel: 'Profit' },
  { id: 'shipment-desk', number: 3, label: 'Track Shipment', mobileLabel: 'Track' },
  { id: 'close-out', number: 4, label: 'Final Bills', mobileLabel: 'Bills' },
];

export function AppShell({
  activeScreen,
  onSelectScreen,
  rates,
  pendingReviewCount,
  activePortCount,
  onRefresh,
  isRefreshing,
  children,
}: AppShellProps) {
  const activeStepIndex = WORKFLOW_STEPS.findIndex((step) => step.id === activeScreen);
  const isQuoteView = activeScreen === 'agent-view';
  const mobileProgressPct =
    activeStepIndex >= 0 ? ((activeStepIndex + 1) / WORKFLOW_STEPS.length) * 100 : 100;

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] pb-28 lg:pb-12">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex h-14 sm:h-16 items-center justify-between gap-2 sm:gap-3">
            {/* Brand */}
            <button
              type="button"
              onClick={() => onSelectScreen('deal-check')}
              className="flex items-center gap-2 sm:gap-2.5 shrink-0 cursor-pointer"
            >
              <span className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl bg-[#059669] text-white text-xs sm:text-sm font-extrabold tracking-tight">
                LN
              </span>
              <span className="text-base sm:text-lg font-extrabold tracking-tight text-[#0F172A]">
                LandedNG
              </span>
            </button>

            {/* Right: Desktop FX Pill + PDF Quote (all widths) + Refresh */}
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              {rates && (
                <div className="hidden md:flex items-center rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-1.5 gap-3.5">
                  <div className="flex items-center gap-1.5 whitespace-nowrap">
                    <span className="text-[11px] font-medium text-[#64748B]">
                      Official Customs Rate
                    </span>
                    <span className="text-xs font-bold text-[#0F172A] tabular-nums">
                      {formatFx(rates.cbnCustoms.rate, 0)}
                    </span>
                    <InfoTooltip
                      term="Official Customs Rate"
                      text={GLOSSARY.officialCustomsRate}
                      align="center"
                    />
                  </div>
                  <span className="h-3.5 w-px bg-[#E2E8F0]" aria-hidden="true" />
                  <div className="flex items-center gap-1.5 whitespace-nowrap">
                    <span className="text-[11px] font-medium text-[#64748B]">Market Rate</span>
                    <span className="text-xs font-bold text-[#059669] tabular-nums">
                      {formatFx(rates.parallelNgn.rate, 0)}
                    </span>
                    <InfoTooltip term="Market Rate" text={GLOSSARY.marketRate} align="right" />
                  </div>
                </div>
              )}

              <button
                id="btn-header-pdf-quote"
                type="button"
                onClick={() => onSelectScreen('agent-view')}
                className={`relative inline-flex items-center gap-1.5 rounded-lg border px-2.5 sm:px-3 min-h-[38px] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  isQuoteView
                    ? 'border-[#059669] bg-[#ECFDF5] text-[#047857]'
                    : 'border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#F8FAFC]'
                }`}
              >
                <FileDown className="h-3.5 w-3.5 shrink-0" />
                <span className="sm:hidden">PDF Quote</span>
                <span className="hidden sm:inline">Share PDF Quote</span>
                {pendingReviewCount > 0 && (
                  <span className="ml-0.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#D97706] px-1 text-[10px] font-bold text-white tabular-nums">
                    {pendingReviewCount}
                  </span>
                )}
              </button>

              <button
                id="btn-refresh-data"
                type="button"
                onClick={onRefresh}
                disabled={isRefreshing}
                aria-label="Refresh rates and orders"
                title="Refresh rates and orders"
                className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A] transition-colors cursor-pointer"
              >
                <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Full-Width 2-Column Live FX Strip */}
        {rates && (
          <div className="md:hidden border-t border-[#F1F5F9] bg-[#F8FAFC]">
            <div className="mx-auto max-w-6xl grid grid-cols-2 divide-x divide-[#E2E8F0]">
              <div className="flex items-center justify-center gap-1.5 px-2 py-2 text-[11px] whitespace-nowrap">
                <span className="font-medium text-[#64748B]">Customs Rate</span>
                <span className="font-bold text-[#0F172A] tabular-nums">
                  {formatFx(rates.cbnCustoms.rate, 0)}
                </span>
                <InfoTooltip
                  term="Official Customs Rate"
                  text={GLOSSARY.officialCustomsRate}
                  align="left"
                />
              </div>
              <div className="flex items-center justify-center gap-1.5 px-2 py-2 text-[11px] whitespace-nowrap">
                <span className="font-medium text-[#64748B]">Market Rate</span>
                <span className="font-bold text-[#059669] tabular-nums">
                  {formatFx(rates.parallelNgn.rate, 0)}
                </span>
                <InfoTooltip term="Market Rate" text={GLOSSARY.marketRate} align="right" />
              </div>
            </div>
          </div>
        )}

        {/* Desktop Numbered 4-Step Progress Bar */}
        <div className="hidden lg:block border-t border-[#F1F5F9] bg-white">
          <div className="mx-auto max-w-6xl px-6 py-3">
            <nav aria-label="Order steps" className="flex items-center justify-between gap-2">
              {WORKFLOW_STEPS.map((step, index) => {
                const isActive = activeScreen === step.id;
                const isCompleted = activeStepIndex > index;
                const showTrackBadge = step.id === 'shipment-desk' && activePortCount > 0;

                return (
                  <div key={step.id} className="flex items-center flex-1 last:flex-none">
                    <button
                      id={`nav-step-${step.id}`}
                      type="button"
                      onClick={() => onSelectScreen(step.id)}
                      className={`group inline-flex items-center gap-2.5 rounded-full px-3 py-1.5 text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#ECFDF5] text-[#047857]'
                          : isCompleted
                            ? 'text-[#0F172A] hover:bg-[#F8FAFC]'
                            : 'text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
                      }`}
                    >
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums transition-colors ${
                          isActive
                            ? 'bg-[#059669] text-white'
                            : isCompleted
                              ? 'bg-[#059669]/15 text-[#059669]'
                              : 'bg-[#F1F5F9] text-[#64748B] group-hover:bg-[#E2E8F0]'
                        }`}
                      >
                        {isCompleted ? <Check className="h-3.5 w-3.5 stroke-[2.5]" /> : step.number}
                      </span>
                      <span>{step.label}</span>
                      {showTrackBadge && (
                        <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#FEF3C7] px-1.5 text-[11px] font-bold text-[#B45309] tabular-nums">
                          {activePortCount}
                        </span>
                      )}
                    </button>

                    {index < WORKFLOW_STEPS.length - 1 && (
                      <div className="mx-3 h-px flex-1 bg-[#E2E8F0]" aria-hidden="true">
                        <div
                          className={`h-full transition-all duration-300 ${
                            activeStepIndex > index ? 'w-full bg-[#059669]' : 'w-0'
                          }`}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </nav>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-8">
        {children}
      </main>

      {/* Mobile Bottom 4-Step Bar with Top Progress Indicator */}
      <nav
        aria-label="Mobile order steps"
        className="fixed bottom-0 inset-x-0 z-30 border-t border-[#E2E8F0] bg-white/95 backdrop-blur-sm pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <div className="h-[3px] w-full bg-[#F1F5F9]" aria-hidden="true">
          <div
            className="h-full bg-[#059669] transition-all duration-300"
            style={{ width: `${mobileProgressPct}%` }}
          />
        </div>
        <div className="grid grid-cols-4">
          {WORKFLOW_STEPS.map((step, index) => {
            const isActive = activeScreen === step.id;
            const isCompleted = activeStepIndex > index;
            const showTrackBadge = step.id === 'shipment-desk' && activePortCount > 0;

            return (
              <button
                key={step.id}
                id={`mobile-step-${step.id}`}
                type="button"
                onClick={() => onSelectScreen(step.id)}
                className={`relative flex min-h-[60px] flex-col items-center justify-center gap-1 py-2 text-[11px] font-semibold transition-colors cursor-pointer ${
                  isActive ? 'text-[#059669]' : 'text-[#64748B]'
                }`}
              >
                <span className="relative">
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold tabular-nums ${
                      isActive
                        ? 'bg-[#059669] text-white'
                        : isCompleted
                          ? 'bg-[#ECFDF5] text-[#059669]'
                          : 'bg-[#F1F5F9] text-[#64748B]'
                    }`}
                  >
                    {isCompleted ? <Check className="h-3.5 w-3.5 stroke-[2.5]" /> : step.number}
                  </span>
                  {showTrackBadge && (
                    <span className="absolute -top-1 -right-2 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#D97706] px-1 text-[9px] font-bold text-white tabular-nums">
                      {activePortCount}
                    </span>
                  )}
                </span>
                <span>{step.mobileLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
