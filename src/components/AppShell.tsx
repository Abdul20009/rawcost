import type { ReactNode } from 'react';
import {
  Calculator,
  Scale,
  Ship,
  FileBarChart2,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import { formatDateShort, formatFx } from '../lib/format.ts';
import type { RatesLatestResponse } from '../lib/types.ts';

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

const NAV_ITEMS: Array<{
  id: ScreenId;
  label: string;
  mobileLabel: string;
  icon: typeof Calculator;
}> = [
  { id: 'deal-check', label: 'New Deal Check', mobileLabel: 'Deal', icon: Calculator },
  { id: 'results', label: 'Decision Engine', mobileLabel: 'Results', icon: Scale },
  { id: 'shipment-desk', label: 'Shipment Desk', mobileLabel: 'Desk', icon: Ship },
  { id: 'close-out', label: 'Close-Out', mobileLabel: 'Actuals', icon: FileBarChart2 },
  { id: 'agent-view', label: 'Agent View', mobileLabel: 'Agent', icon: ShieldCheck },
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
  return (
    <div className="min-h-screen bg-[#F7F6F2] text-[#171A17] pb-20 lg:pb-10">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-[#E5E2D9] bg-[#FFFFFF]/95 backdrop-blur-sm">
        <div className="mx-auto max-w-7xl px-3 sm:px-6">
          <div className="flex h-15 sm:h-16 items-center justify-between gap-2 sm:gap-3">
            {/* Brand */}
            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              <div className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl bg-[#0D4A3A] text-white font-extrabold text-xs sm:text-sm tracking-tight">
                LN
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm sm:text-base font-extrabold tracking-tight text-[#171A17] whitespace-nowrap">
                    LandedNG
                  </span>
                  <span className="hidden sm:inline-block rounded-md bg-[#EBF3F0] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#0D4A3A]">
                    China → Lagos
                  </span>
                </div>
                <p className="hidden sm:block text-[11px] text-[#6C746D] leading-tight truncate">
                  Predictive Import Intelligence · Know your real cost before you wire
                </p>
              </div>
            </div>

            {/* Live FX Provenance Pills */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              {rates ? (
                <div className="flex items-center gap-1 sm:gap-2">
                  <div
                    className="rounded-lg border border-[#E5E2D9] bg-[#FAF9F5] px-2 sm:px-2.5 py-1 text-right"
                    title={`${rates.cbnCustoms.source} (${formatDateShort(rates.cbnCustoms.effectiveDate)})`}
                  >
                    <div className="text-[8px] sm:text-[9px] font-semibold uppercase tracking-wider text-[#6C746D] leading-none whitespace-nowrap">
                      <span className="sm:hidden">CBN</span>
                      <span className="hidden sm:inline">CBN Customs</span>
                    </div>
                    <div className="font-mono text-[11px] sm:text-xs font-bold text-[#0D4A3A] tabular-nums mt-0.5">
                      {formatFx(rates.cbnCustoms.rate, 0)}
                    </div>
                  </div>
                  <div
                    className="rounded-lg border border-[#E5E2D9] bg-[#FAF9F5] px-2 sm:px-2.5 py-1 text-right"
                    title={`${rates.parallelNgn.source} (${formatDateShort(rates.parallelNgn.effectiveDate)})`}
                  >
                    <div className="text-[8px] sm:text-[9px] font-semibold uppercase tracking-wider text-[#6C746D] leading-none whitespace-nowrap">
                      Parallel
                    </div>
                    <div className="font-mono text-[11px] sm:text-xs font-bold text-[#171A17] tabular-nums mt-0.5">
                      {formatFx(rates.parallelNgn.rate, 0)}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-[#6C746D]">Loading rates…</div>
              )}

              <button
                id="btn-refresh-data"
                type="button"
                onClick={onRefresh}
                disabled={isRefreshing}
                aria-label="Refresh rates and shipments"
                className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg border border-[#E5E2D9] bg-white text-[#4E5650] hover:bg-[#F0EEE7] hover:text-[#171A17] transition-colors cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Desktop Tab Bar */}
          <nav
            aria-label="Primary sections"
            className="hidden lg:flex items-center gap-1 -mb-px overflow-x-auto"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeScreen === item.id;
              const badgeCount =
                item.id === 'shipment-desk'
                  ? activePortCount
                  : item.id === 'agent-view'
                    ? pendingReviewCount
                    : 0;

              return (
                <button
                  key={item.id}
                  id={`nav-tab-${item.id}`}
                  type="button"
                  onClick={() => onSelectScreen(item.id)}
                  className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    isActive
                      ? 'border-[#0D4A3A] text-[#0D4A3A]'
                      : 'border-transparent text-[#4E5650] hover:border-[#D5D0C4] hover:text-[#171A17]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                  {badgeCount > 0 && (
                    <span
                      className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[10px] font-bold tabular-nums ${
                        isActive
                          ? 'bg-[#0D4A3A] text-white'
                          : 'bg-[#FEF3DC] text-[#B45309]'
                      }`}
                    >
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-7">
        {children}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 inset-x-0 z-30 border-t border-[#E5E2D9] bg-[#FFFFFF]/95 backdrop-blur-sm lg:hidden"
      >
        <div className="grid grid-cols-5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeScreen === item.id;
            const badgeCount =
              item.id === 'shipment-desk'
                ? activePortCount
                : item.id === 'agent-view'
                  ? pendingReviewCount
                  : 0;

            return (
              <button
                key={item.id}
                id={`mobile-nav-${item.id}`}
                type="button"
                onClick={() => onSelectScreen(item.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-2.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                  isActive ? 'text-[#0D4A3A]' : 'text-[#6C746D]'
                }`}
              >
                <span className="relative">
                  <Icon className="h-5 w-5" />
                  {badgeCount > 0 && (
                    <span className="absolute -top-1 -right-2 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#B45309] px-1 text-[9px] font-bold text-white tabular-nums">
                      {badgeCount}
                    </span>
                  )}
                </span>
                <span>{item.mobileLabel}</span>
                {isActive && (
                  <span className="absolute top-0 inset-x-3 h-0.5 rounded-full bg-[#0D4A3A]" />
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
