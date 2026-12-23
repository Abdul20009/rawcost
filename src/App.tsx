import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { api } from './lib/api.ts';
import type {
  CalibrationStats,
  RatesLatestResponse,
  Shipment,
  TariffRate,
} from './lib/types.ts';
import { AppShell, type ScreenId } from './components/AppShell.tsx';
import { DealCheckForm } from './components/DealCheckForm.tsx';
import { DealCheckResult } from './components/DealCheckResult.tsx';
import { ShipmentDesk } from './components/ShipmentDesk.tsx';
import { CloseOutView } from './components/CloseOutView.tsx';
import { AgentView } from './components/AgentView.tsx';

export default function App() {
  const [activeScreen, setActiveScreen] = useState<ScreenId>('deal-check');
  const [rates, setRates] = useState<RatesLatestResponse | null>(null);
  const [tariffs, setTariffs] = useState<TariffRate[]>([]);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [calibrationStats, setCalibrationStats] = useState<CalibrationStats | null>(null);
  const [selectedShipmentId, setSelectedShipmentId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadAll = useCallback(async (isInitial = false) => {
    if (isInitial) setLoading(true);
    else setIsRefreshing(true);
    setLoadError(null);
    try {
      const [ratesData, tariffsData, shipmentsData, statsData] = await Promise.all([
        api.getRatesLatest(),
        api.getTariffs(),
        api.getShipments(),
        api.getCalibrationStats(),
      ]);
      setRates(ratesData);
      setTariffs(tariffsData.tariffs);
      setShipments(shipmentsData.shipments);
      setCalibrationStats(statsData);
      setSelectedShipmentId((prev) =>
        prev && shipmentsData.shipments.some((s) => s.id === prev)
          ? prev
          : shipmentsData.shipments[0]?.id ?? null,
      );
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Could not reach the server. Please try again in a moment.',
      );
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadAll(true);
  }, [loadAll]);

  function handleShipmentUpsert(updated: Shipment) {
    setShipments((prev) => {
      const exists = prev.some((s) => s.id === updated.id);
      if (exists) return prev.map((s) => (s.id === updated.id ? updated : s));
      return [updated, ...prev];
    });
    setSelectedShipmentId(updated.id);
  }

  const selectedShipment =
    shipments.find((s) => s.id === selectedShipmentId) ?? shipments[0] ?? null;

  const pendingReviewCount = shipments.filter(
    (s) => s.needsAgentReview && !s.agentVerifiedHs,
  ).length;
  const activePortCount = shipments.filter(
    (s) => s.status === 'IN_TRANSIT' || s.status === 'AT_PORT',
  ).length;

  return (
    <AppShell
      activeScreen={activeScreen}
      onSelectScreen={setActiveScreen}
      rates={rates}
      pendingReviewCount={pendingReviewCount}
      activePortCount={activePortCount}
      onRefresh={() => void loadAll(false)}
      isRefreshing={isRefreshing}
    >
      {loading ? (
        <div className="surface-card p-12 flex flex-col items-center justify-center gap-3 text-[#475569]">
          <Loader2 className="h-7 w-7 animate-spin text-[#059669]" />
          <p className="text-sm font-medium">Loading today&apos;s exchange rates and port fees…</p>
        </div>
      ) : loadError || !rates ? (
        <div className="surface-card p-8 text-center space-y-3 max-w-lg mx-auto">
          <AlertTriangle className="h-8 w-8 text-[#DC2626] mx-auto" />
          <h2 className="text-lg font-bold text-[#0F172A]">Unable to load rates</h2>
          <p className="text-sm text-[#475569]">
            {loadError ?? 'We could not load the latest exchange rates right now. Please try again.'}
          </p>
          <button type="button" onClick={() => void loadAll(true)} className="btn-primary">
            Try Again
          </button>
        </div>
      ) : (
        <>
          {activeScreen === 'deal-check' && (
            <DealCheckForm
              rates={rates}
              tariffs={tariffs}
              onCreated={(shipment) => {
                handleShipmentUpsert(shipment);
                setActiveScreen('results');
              }}
            />
          )}

          {activeScreen === 'results' && (
            <DealCheckResult
              shipments={shipments}
              selectedShipment={selectedShipment}
              onSelectShipment={setSelectedShipmentId}
              onShipmentUpdated={handleShipmentUpsert}
              onGoToDesk={(id) => {
                setSelectedShipmentId(id);
                setActiveScreen('shipment-desk');
              }}
              onGoToAgent={(id) => {
                setSelectedShipmentId(id);
                setActiveScreen('agent-view');
              }}
            />
          )}

          {activeScreen === 'shipment-desk' && (
            <ShipmentDesk
              shipments={shipments}
              selectedShipmentId={selectedShipmentId}
              onSelectShipment={setSelectedShipmentId}
              onShipmentUpdated={handleShipmentUpsert}
              onGoToCloseOut={(id) => {
                setSelectedShipmentId(id);
                setActiveScreen('close-out');
              }}
            />
          )}

          {activeScreen === 'close-out' && (
            <CloseOutView
              shipments={shipments}
              selectedShipmentId={selectedShipmentId}
              calibrationStats={calibrationStats}
              onSelectShipment={setSelectedShipmentId}
              onShipmentUpdated={handleShipmentUpsert}
              onCalibrationUpdated={(stats) => {
                setCalibrationStats(stats);
                setRates((prev) => (prev ? { ...prev, calibrationByPort: stats.byPort } : prev));
              }}
            />
          )}

          {activeScreen === 'agent-view' && (
            <AgentView
              shipments={shipments}
              tariffs={tariffs}
              selectedShipmentId={selectedShipmentId}
              onSelectShipment={setSelectedShipmentId}
              onShipmentUpdated={handleShipmentUpsert}
              onBackToResults={() => setActiveScreen('results')}
            />
          )}
        </>
      )}
    </AppShell>
  );
}
