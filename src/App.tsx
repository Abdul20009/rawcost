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
      setLoadError(err instanceof Error ? err.message : 'Unable to connect to API server.');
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
        <div className="ledger-card p-12 flex flex-col items-center justify-center gap-3 text-[#4E5650]">
          <Loader2 className="h-7 w-7 animate-spin text-[#0D4A3A]" />
          <p className="text-sm font-medium">Loading live CBN rates, tariffs, and Lagos port benchmarks…</p>
        </div>
      ) : loadError || !rates ? (
        <div className="ledger-card p-8 text-center space-y-3">
          <AlertTriangle className="h-8 w-8 text-[#B91C1C] mx-auto" />
          <h2 className="text-base font-bold text-[#171A17]">Backend Connection Issue</h2>
          <p className="text-sm text-[#4E5650] max-w-md mx-auto">
            {loadError ?? 'Exchange rates could not be loaded from the PostgreSQL backend.'}
          </p>
          <button type="button" onClick={() => void loadAll(true)} className="btn-primary">
            Retry Connection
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
              onCalibrationUpdated={setCalibrationStats}
            />
          )}

          {activeScreen === 'agent-view' && (
            <AgentView
              shipments={shipments}
              tariffs={tariffs}
              selectedShipmentId={selectedShipmentId}
              onSelectShipment={setSelectedShipmentId}
              onShipmentUpdated={handleShipmentUpsert}
            />
          )}
        </>
      )}
    </AppShell>
  );
}
