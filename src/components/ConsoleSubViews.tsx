import React, { useEffect, useState } from 'react';
import {
  CURRENCY_CONFIG,
  formatCurrency,
  formatDailySavings,
  formatRatePerKwh,
  formatSignedCurrency,
} from '../config/currency';
import type {
  AiForecastResult,
  AiRecommendation,
  Charger,
  IotDevice,
  TariffPlan,
  TelemetryEvent,
  Transaction,
  UserRole,
} from '../types/ev';

interface AiOptimizerViewProps {
  chargers: Charger[];
  forecast: AiForecastResult | null;
  recommendations: AiRecommendation[];
  aiScheduleApplied: boolean;
  userRole?: UserRole;
  onApplyAiSchedule: (capKw: number, recId?: string) => Promise<void>;
  onRecomputeAi: (capKw: number) => Promise<void>;
}

export const AiOptimizerView: React.FC<AiOptimizerViewProps> = ({
  chargers,
  forecast,
  recommendations,
  aiScheduleApplied,
  userRole = 'Super Admin',
  onApplyAiSchedule,
  onRecomputeAi,
}) => {
  const canApplyAi = userRole === 'Super Admin' || userRole === 'Station Admin';
  const [siteCapKw, setSiteCapKw] = useState(forecast?.transformerCapKw ?? 400);
  const [peakWindowEnabled, setPeakWindowEnabled] = useState(true);
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    if (forecast?.transformerCapKw !== undefined) {
      setSiteCapKw(forecast.transformerCapKw);
    }
  }, [forecast?.transformerCapKw]);

  const activeDrawKw = chargers.reduce((sum, c) => sum + c.currentKw, 0);
  const effectiveCap = forecast?.transformerCapKw ?? siteCapKw;
  const loadPct = Math.min(100, Math.round((activeDrawKw / Math.max(1, effectiveCap)) * 100));
  const capModified = forecast !== null && siteCapKw !== forecast.transformerCapKw;

  const handleApply = async (cap: number, recId?: string) => {
    try {
      setApplying(true);
      await onApplyAiSchedule(cap, recId);
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      <section className="bg-gradient-to-r from-dark-surface via-dark-surface-container-low to-dark-surface-container text-dark-on-surface rounded-md p-gutter-lg border border-ai-purple flex flex-col md:flex-row items-start md:items-center justify-between gap-gutter-md">
        <div className="flex items-start gap-gutter-md">
          <div className="w-11 h-11 rounded bg-ai-purple-container flex items-center justify-center text-on-ai-purple-container shrink-0">
            <span className="material-symbols-outlined" aria-hidden="true">
              psychology
            </span>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-gutter-sm mb-1">
              <h2 className="font-headline text-title-lg text-dark-on-surface">
                Edge-AI Dynamic Load Balancing
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-ai-purple-container text-on-ai-purple-container font-label text-label-sm">
                Scikit-learn Demand Model • R² {(forecast?.rSquared ?? 0.91).toFixed(2)}
              </span>
            </div>
            <p className="font-body text-body-md text-dark-on-surface-variant">
              {forecast?.anomalyNote ||
                'Predict EV demand, cap peak transformer draw, and flag hardware anomalies.'}
            </p>
          </div>
        </div>
        {canApplyAi && (
          <button
            type="button"
            onClick={() => void handleApply(siteCapKw)}
            disabled={applying || (aiScheduleApplied && !capModified)}
            className={`shrink-0 px-gutter-md py-2.5 rounded bg-ai-purple-container text-on-ai-purple-container font-label text-label-lg whitespace-nowrap ${
              aiScheduleApplied && !capModified ? 'opacity-75 cursor-default' : 'hover:opacity-90'
            }`}
          >
            {applying
              ? 'Applying...'
              : aiScheduleApplied && !capModified
                ? 'Schedule Applied (Sim)'
                : 'Apply AI Schedule'}
          </button>
        )}
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-lg">
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
          <h3 className="font-headline text-title-md text-light-on-surface">
            Transformer Cap &amp; Window Controls
          </h3>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="site-cap-slider"
                className="font-label text-label-sm text-light-on-surface-variant"
              >
                Hub-04 Transformer Limit
              </label>
              <span className="font-mono text-mono-md text-light-primary tabular-nums">
                {siteCapKw} kW
              </span>
            </div>
            <input
              id="site-cap-slider"
              type="range"
              min={200}
              max={600}
              step={20}
              value={siteCapKw}
              onChange={(e) => {
                const val = Number(e.target.value);
                setSiteCapKw(val);
                void onRecomputeAi(val);
              }}
              className="w-full accent-electric-blue"
            />
          </div>

          <label className="flex items-center justify-between gap-gutter-sm p-3 rounded bg-light-surface-container-low border border-light-outline-variant cursor-pointer">
            <span className="font-body text-body-md text-light-on-surface">
              Peak Utility Shaving (17:00–20:00)
            </span>
            <input
              type="checkbox"
              checked={peakWindowEnabled}
              onChange={(e) => setPeakWindowEnabled(e.target.checked)}
              className="rounded text-electric-blue focus:ring-electric-blue"
            />
          </label>

          <div className="pt-gutter-sm border-t border-light-outline-variant flex items-center justify-between">
            <span className="font-body text-body-md text-light-on-surface-variant">
              Projected Daily Savings
            </span>
            <span className="font-headline text-title-lg text-light-secondary tabular-nums">
              {formatDailySavings(
                peakWindowEnabled ? forecast?.projectedDailySavingsUsd ?? 184.5 : 64.0
              )}
            </span>
          </div>
        </article>

        <article className="lg:col-span-2 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h3 className="font-headline text-title-md text-light-on-surface">
                Live Bay Allocation Matrix
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
                Current draw: {activeDrawKw.toFixed(1)} kW / {effectiveCap} kW ({loadPct}%
                utilization)
              </p>
            </div>
            <span className="font-mono text-mono-md text-on-ai-purple-container bg-ai-purple-container px-2.5 py-0.5 rounded-full">
              Inference: {forecast?.inferenceMs ?? 84}ms
            </span>
          </div>

          <div className="divide-y divide-light-outline-variant">
            {(forecast?.allocations ?? []).map((alloc) => (
              <div
                key={alloc.chargerId}
                className="py-3 flex flex-wrap items-center justify-between gap-gutter-sm"
              >
                <div>
                  <p className="font-mono text-mono-md text-light-on-surface">
                    {alloc.chargerId} • {alloc.location}
                  </p>
                  <p className="font-label text-label-sm text-light-on-surface-variant">
                    {alloc.status} • Current Draw: {alloc.currentKw.toFixed(1)} kW
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-mono-md text-light-primary tabular-nums">
                    Allocated Ceiling: {alloc.allocatedCapKw} kW
                  </p>
                  <p className="font-label text-label-sm text-light-on-surface-variant">
                    Rated Max: {alloc.maxKw} kW
                  </p>
                </div>
              </div>
            ))}
          </div>
        </article>
      </section>

      {/* AI Recommendations Queue */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
        <div className="p-gutter-md border-b border-light-outline-variant">
          <h3 className="font-headline text-title-lg text-light-on-surface">
            AI Recommendations &amp; Anomaly Alerts
          </h3>
        </div>
        <div className="divide-y divide-light-outline-variant">
          {recommendations.map((rec) => (
            <div
              key={rec.id}
              className="p-gutter-md flex flex-wrap items-center justify-between gap-gutter-md"
            >
              <div>
                <div className="flex flex-wrap items-center gap-gutter-sm">
                  <p className="font-label text-label-lg text-light-on-surface">{rec.title}</p>
                  <span className="px-2 py-0.5 rounded-full bg-ai-purple-container text-on-ai-purple-container font-label text-label-sm">
                    {rec.category} • {Math.round(rec.confidence * 100)}% conf
                  </span>
                </div>
                <p className="font-body text-body-md text-light-on-surface-variant mt-1">
                  {rec.summary}
                </p>
              </div>
              <div className="flex items-center gap-gutter-sm">
                <span className="font-mono text-mono-md text-light-secondary tabular-nums">
                  +{formatDailySavings(rec.estimated_savings_daily)}
                </span>
                {canApplyAi && (
                  <button
                    type="button"
                    disabled={rec.status === 'Applied' || applying}
                    onClick={() => void handleApply(rec.cap_kw || siteCapKw, rec.id)}
                    className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm disabled:opacity-60"
                  >
                    {rec.status === 'Applied' ? 'Applied' : 'Apply'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

interface TariffsViewProps {
  tariffs: TariffPlan[];
  userRole?: UserRole;
  onToggleTariff: (tariffId: string) => Promise<void>;
  onUpdateTariffRate: (tariffId: string, rate: number) => Promise<void>;
  onCreateTariff: (payload: {
    name: string;
    window: string;
    ratePerKwh: number;
    chargerType: string;
  }) => Promise<void>;
}

export const TariffsView: React.FC<TariffsViewProps> = ({
  tariffs,
  userRole = 'Super Admin',
  onToggleTariff,
  onUpdateTariffRate,
  onCreateTariff,
}) => {
  const canEditTariffs = userRole === 'Super Admin' || userRole === 'Station Admin';
  const [name, setName] = useState('');
  const [windowLabel, setWindowLabel] = useState('22:00 – 06:00');
  const [rate, setRate] = useState('0.20');
  const [chargerType, setChargerType] = useState('CCS2 DC Fast');
  const [draftRates, setDraftRates] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const next: Record<string, string> = {};
    for (const plan of tariffs) {
      next[plan.id] = plan.ratePerKwh.toFixed(2);
    }
    setDraftRates(next);
  }, [tariffs]);

  const commitRate = async (plan: TariffPlan) => {
    const raw = draftRates[plan.id];
    const parsed = parseFloat(raw ?? '');
    if (!Number.isFinite(parsed) || parsed < 0.05 || parsed > 5) {
      setDraftRates((prev) => ({ ...prev, [plan.id]: plan.ratePerKwh.toFixed(2) }));
      return;
    }
    const rounded = Number(parsed.toFixed(2));
    if (rounded === Number(plan.ratePerKwh.toFixed(2))) return;
    try {
      setFormError(null);
      await onUpdateTariffRate(plan.id, rounded);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to update tariff rate.');
      setDraftRates((prev) => ({ ...prev, [plan.id]: plan.ratePerKwh.toFixed(2) }));
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      setSubmitting(true);
      setFormError(null);
      await onCreateTariff({
        name: name.trim(),
        window: windowLabel.trim(),
        ratePerKwh: parseFloat(rate) || 0.25,
        chargerType,
      });
      setName('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to add tariff rule.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      {formError && (
        <div
          role="alert"
          className="rounded border border-light-error bg-light-error-container text-light-on-error-container px-gutter-md py-3 font-body text-body-md"
        >
          {formError}
        </div>
      )}

      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
        <div className="p-gutter-md border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
          <div>
            <h2 className="font-headline text-title-lg text-light-on-surface">
              Time-of-Use Tariff Schedule
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Configure per-kWh commercial rates and fleet contracts
            </p>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-revenue-orange-container text-on-revenue-orange-container font-label text-label-sm">
            Automated Billing Engine
          </span>
        </div>

        <div className="divide-y divide-light-outline-variant">
          {tariffs.map((plan) => (
            <div
              key={plan.id}
              className="p-gutter-md flex flex-wrap items-center justify-between gap-gutter-md"
            >
              <div>
                <p className="font-label text-label-lg text-light-on-surface">{plan.name}</p>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {plan.chargerType} • Window: {plan.window}
                </p>
              </div>
              <div className="flex items-center gap-gutter-md">
                {canEditTariffs ? (
                  <>
                    <div className="flex items-center gap-gutter-xs">
                      <span className="font-mono text-mono-md text-light-on-surface-variant">
                        {CURRENCY_CONFIG.symbol}
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0.05"
                        max="5.00"
                        aria-label={`Rate per kWh for ${plan.name}`}
                        value={draftRates[plan.id] ?? plan.ratePerKwh.toFixed(2)}
                        onChange={(e) =>
                          setDraftRates((prev) => ({ ...prev, [plan.id]: e.target.value }))
                        }
                        onBlur={() => void commitRate(plan)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.currentTarget.blur();
                          }
                        }}
                        className="w-20 rounded border border-light-outline-variant px-2 py-1 font-mono text-mono-md tabular-nums bg-light-surface"
                      />
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        / kWh
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onToggleTariff(plan.id)}
                      className={`px-3 py-1.5 rounded font-label text-label-sm whitespace-nowrap ${
                        plan.active
                          ? 'bg-light-secondary-container text-light-on-secondary-container'
                          : 'bg-light-surface-container text-light-on-surface-variant'
                      }`}
                    >
                      {plan.active ? 'Active' : 'Paused'}
                    </button>
                  </>
                ) : (
                  <>
                    <span className="font-mono text-mono-md text-light-on-surface tabular-nums">
                      {formatRatePerKwh(plan.ratePerKwh)}
                    </span>
                    <span
                      className={`px-3 py-1 rounded font-label text-label-sm whitespace-nowrap ${
                        plan.active
                          ? 'bg-light-secondary-container text-light-on-secondary-container'
                          : 'bg-light-surface-container text-light-on-surface-variant'
                      }`}
                    >
                      {plan.active ? 'Active' : 'Paused'}
                    </span>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {canEditTariffs && (
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg">
        <h3 className="font-headline text-title-md text-light-on-surface mb-gutter-md">
          Add Tariff Rule
        </h3>
        <form onSubmit={(e) => void handleAdd(e)} className="grid grid-cols-1 md:grid-cols-6 gap-gutter-md items-end">
          <div className="md:col-span-2">
            <label className="block font-label text-label-sm text-light-on-surface mb-1">
              Rule Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Super Off-Peak Night"
              className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface"
            />
          </div>
          <div>
            <label className="block font-label text-label-sm text-light-on-surface mb-1">
              Charger Type
            </label>
            <select
              value={chargerType}
              onChange={(e) => setChargerType(e.target.value)}
              className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface"
            >
              <option value="CCS2 DC Fast">CCS2 DC Fast</option>
              <option value="Type 2 AC">Type 2 AC</option>
              <option value="Fleet Priority Bays">Fleet Priority Bays</option>
            </select>
          </div>
          <div>
            <label className="block font-label text-label-sm text-light-on-surface mb-1">
              Window
            </label>
            <input
              type="text"
              value={windowLabel}
              onChange={(e) => setWindowLabel(e.target.value)}
              className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface"
            />
          </div>
          <div>
            <label className="block font-label text-label-sm text-light-on-surface mb-1">
              Rate ($/kWh)
            </label>
            <input
              type="number"
              step="0.01"
              min="0.05"
              max="5.00"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
              className="w-full rounded border border-light-outline-variant px-3 py-2 font-mono text-mono-md bg-light-surface tabular-nums"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="px-gutter-md py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-60"
          >
            {submitting ? 'Adding...' : 'Add Tariff'}
          </button>
        </form>
      </section>
      )}
    </div>
  );
};

interface TransactionsViewProps {
  transactions: Transaction[];
  chargers: Charger[];
  userRole?: UserRole;
  onCreateTransaction: (payload: {
    customer_name: string;
    charger_id: string;
    kwh: number;
    rate: number;
    payment_method: string;
  }) => Promise<void>;
}

export const TransactionsView: React.FC<TransactionsViewProps> = ({
  transactions,
  chargers,
  userRole = 'Super Admin',
  onCreateTransaction,
}) => {
  const canCreateInvoice = userRole === 'Super Admin' || userRole === 'Station Admin';
  const [search, setSearch] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [chargerId, setChargerId] = useState(chargers[0]?.id ?? 'VE-DC-001');
  const [kwh, setKwh] = useState('35');
  const [rate, setRate] = useState('0.38');
  const [exportNote, setExportNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (chargers.length > 0 && !chargers.some((c) => c.id === chargerId)) {
      setChargerId(chargers[0].id);
    }
  }, [chargers, chargerId]);

  const handleChargerChange = (nextId: string) => {
    setChargerId(nextId);
    const ch = chargers.find((c) => c.id === nextId);
    if (ch) {
      const parsed = parseFloat(ch.tariff.replace(/[^0-9.]/g, ''));
      if (Number.isFinite(parsed) && parsed > 0) {
        setRate(parsed.toFixed(2));
      }
    }
  };

  const filtered = transactions.filter((t) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      t.id.toLowerCase().includes(q) ||
      t.customer.toLowerCase().includes(q) ||
      t.chargerId.toLowerCase().includes(q)
    );
  });

  const handleExportCsv = () => {
    const header = 'Invoice ID,Customer,Charger ID,Energy (kWh),Rate ($/kWh),Amount ($),Timestamp\n';
    const rows = filtered
      .map(
        (t) =>
          `${t.id},"${t.customer}",${t.chargerId},${t.kwh.toFixed(1)},${t.rate.toFixed(2)},${t.amount.toFixed(2)},"${t.timestamp}"`
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'voltedge-invoices.csv';
    link.click();
    URL.revokeObjectURL(url);
    setExportNote('Exported voltedge-invoices.csv');
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim()) return;
    try {
      setSubmitting(true);
      setFormError(null);
      await onCreateTransaction({
        customer_name: customerName.trim(),
        charger_id: chargerId,
        kwh: parseFloat(kwh) || 25,
        rate: parseFloat(rate) || 0.38,
        payment_method: 'Card •••• 4242',
      });
      setCustomerName('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to record invoice.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      {canCreateInvoice && (
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg">
        <h2 className="font-headline text-title-md text-light-on-surface mb-gutter-md">
          Record Manual Settlement
        </h2>
        {formError && (
          <div
            role="alert"
            className="mb-gutter-md rounded border border-light-error bg-light-error-container text-light-on-error-container px-3 py-2 font-body text-body-md"
          >
            {formError}
          </div>
        )}
        <form onSubmit={(e) => void handleCreate(e)} className="grid grid-cols-1 md:grid-cols-5 gap-gutter-md items-end">
          <div className="md:col-span-2">
            <label className="block font-label text-label-sm text-light-on-surface mb-1">
              Customer / Driver
            </label>
            <input
              type="text"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Alex Rivera"
              className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface"
            />
          </div>
          <div>
            <label className="block font-label text-label-sm text-light-on-surface mb-1">
              Charger
            </label>
            <select
              value={chargerId}
              onChange={(e) => handleChargerChange(e.target.value)}
              className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface"
            >
              {chargers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.id}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-label text-label-sm text-light-on-surface mb-1">
              Energy (kWh) &amp; Rate
            </label>
            <div className="grid grid-cols-2 gap-gutter-xs">
              <input
                type="number"
                min="1"
                step="0.5"
                aria-label="Energy delivered (kWh)"
                value={kwh}
                onChange={(e) => setKwh(e.target.value)}
                className="w-full rounded border border-light-outline-variant px-2 py-2 font-mono text-mono-md bg-light-surface tabular-nums"
              />
              <input
                type="number"
                min="0.05"
                step="0.01"
                aria-label="Rate ($/kWh)"
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                className="w-full rounded border border-light-outline-variant px-2 py-2 font-mono text-mono-md bg-light-surface tabular-nums"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="px-gutter-md py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-60"
          >
            {submitting ? 'Creating...' : 'Create Invoice'}
          </button>
        </form>
      </section>
      )}

      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
        <div className="p-gutter-md border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
          <div>
            <h2 className="font-headline text-title-lg text-light-on-surface">
              Payments &amp; Settled Invoices
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {exportNote || 'Payment-gateway verified session settlements'}
            </p>
          </div>
          <div className="flex items-center gap-gutter-sm">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoices..."
              className="rounded border border-light-outline-variant px-3 py-1.5 text-body-md bg-light-surface"
            />
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-gutter-md py-2 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low whitespace-nowrap"
            >
              Download CSV
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Invoice
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Driver / Fleet
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Charger
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Method
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Energy
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Total
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-gutter-md py-8 text-center">
                    <p className="font-headline text-title-md text-light-on-surface">
                      No invoices match "{search}"
                    </p>
                    {search && (
                      <button
                        type="button"
                        onClick={() => setSearch('')}
                        className="mt-3 px-gutter-md py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low"
                      >
                        Reset Search
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filtered.map((tx) => (
                  <tr key={tx.id} className="hover:bg-light-surface-container-low">
                    <td className="px-gutter-md py-3 font-mono text-mono-md text-light-on-surface">
                      {tx.id}
                    </td>
                    <td className="px-gutter-md py-3 font-body text-body-md text-light-on-surface">
                      {tx.customer}
                    </td>
                    <td className="px-gutter-md py-3 font-mono text-mono-md text-light-on-surface-variant">
                      {tx.chargerId}
                    </td>
                    <td className="px-gutter-md py-3 font-body text-body-md text-light-on-surface-variant">
                      {tx.paymentMethod || 'Wallet Auto-Pay'}
                    </td>
                    <td className="px-gutter-md py-3 font-mono text-mono-md text-light-on-surface tabular-nums">
                      {tx.kwh.toFixed(1)} kWh @ {formatCurrency(tx.rate)}
                    </td>
                    <td className="px-gutter-md py-3 font-headline text-title-md text-light-secondary tabular-nums">
                      {formatSignedCurrency(tx.amount)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

interface IotOcppViewProps {
  devices: IotDevice[];
  logs: TelemetryEvent[];
  chargers: Charger[];
  mqttBrokerUrl?: string;
  onInjectPing: () => Promise<void>;
}

export const IotOcppView: React.FC<IotOcppViewProps> = ({
  devices,
  logs,
  chargers,
  mqttBrokerUrl = 'mqtt://localhost:1883',
  onInjectPing,
}) => {
  const [pinging, setPinging] = useState(false);
  const espCount = chargers.filter((c) => c.protocol === 'ESP32-MQTT').length;
  const ocppCount = chargers.length - espCount;

  const handlePing = async () => {
    try {
      setPinging(true);
      await onInjectPing();
    } finally {
      setPinging(false);
    }
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
        <article className="bg-dark-surface text-dark-on-surface border border-dark-outline-variant rounded-md p-gutter-md">
          <p className="font-label text-label-sm text-dark-on-surface-variant">MQTT Broker</p>
          <p className="font-mono text-title-md text-dark-secondary mt-1 break-all">
            {mqttBrokerUrl}
          </p>
          <p className="font-body text-body-md text-dark-on-surface-variant mt-1">
            {espCount} ESP32-MQTT bridge nodes
          </p>
        </article>
        <article className="bg-dark-surface text-dark-on-surface border border-dark-outline-variant rounded-md p-gutter-md">
          <p className="font-label text-label-sm text-dark-on-surface-variant">
            ThingsBoard + OCPP Bridge
          </p>
          <p className="font-mono text-title-md text-dark-on-surface mt-1">
            v1/devices/me/telemetry
          </p>
          <p className="font-body text-body-md text-dark-on-surface-variant mt-1">
            {ocppCount} OCPP 1.6J / 2.0.1 stations
          </p>
        </article>
        <article className="bg-dark-surface text-dark-on-surface border border-dark-outline-variant rounded-md p-gutter-md flex flex-col justify-between gap-gutter-sm">
          <div>
            <p className="font-label text-label-sm text-dark-on-surface-variant">
              Telemetry Simulator
            </p>
            <p className="font-body text-body-md text-dark-on-surface mt-1">
              Trigger a fresh MeterValues &amp; Heartbeat burst
            </p>
          </div>
          <button
            type="button"
            disabled={pinging}
            onClick={() => void handlePing()}
            className="self-start px-gutter-md py-2 rounded bg-electric-blue text-light-on-primary font-label text-label-sm hover:bg-light-primary whitespace-nowrap disabled:opacity-60"
          >
            {pinging ? 'Publishing...' : 'Send Simulated Heartbeat'}
          </button>
        </article>
      </section>

      {/* Registered IoT Edge Nodes */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
        <div className="p-gutter-md border-b border-light-outline-variant">
          <h2 className="font-headline text-title-lg text-light-on-surface">
            Registered ESP32 &amp; OCPP Nodes
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Hardware-compatible MQTT &amp; ThingsBoard device registry (Simulated when offline from physical hardware)
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Device
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Charger
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Broker Topic
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  RSSI / Latency
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Mode
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {devices.map((d) => (
                <tr key={d.id} className="hover:bg-light-surface-container-low">
                  <td className="px-gutter-md py-3">
                    <p className="font-mono text-mono-md text-light-on-surface">{d.id}</p>
                    <p className="font-label text-label-sm text-light-on-surface-variant">
                      {d.device_type} • {d.firmware}
                    </p>
                  </td>
                  <td className="px-gutter-md py-3 font-mono text-mono-md text-light-on-surface">
                    {d.charger_id}
                  </td>
                  <td className="px-gutter-md py-3 font-mono text-mono-md text-light-on-surface-variant">
                    {d.broker_topic}
                  </td>
                  <td className="px-gutter-md py-3 font-mono text-mono-md text-light-on-surface tabular-nums">
                    {d.rssi_dbm} dBm • {d.latency_ms > 0 ? `${d.latency_ms}ms` : 'TIMEOUT'}
                  </td>
                  <td className="px-gutter-md py-3">
                    <span className="px-2.5 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-label-sm">
                      {d.telemetry_mode}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="bg-dark-surface text-dark-on-surface border border-dark-outline-variant rounded-md overflow-hidden">
        <div className="p-gutter-md border-b border-dark-outline-variant flex items-center justify-between gap-gutter-sm">
          <div>
            <h2 className="font-headline text-title-lg text-dark-on-surface">
              Protocol Frame Inspector
            </h2>
            <p className="font-body text-body-md text-dark-on-surface-variant">
              Recent OCPP 2.0.1 &amp; ESP32 MQTT telemetry frames (Simulated)
            </p>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-dark-surface-container-high text-dark-secondary font-label text-label-sm">
            Live Stream
          </span>
        </div>

        <div className="divide-y divide-dark-outline-variant">
          {logs.map((entry) => (
            <div
              key={entry.id}
              className="p-gutter-md flex flex-col gap-1 hover:bg-dark-surface-container-low"
            >
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <span className="font-mono text-mono-md text-dark-secondary">
                  {entry.chargerId} • {entry.protocol} • {entry.topic}
                </span>
                <span className="font-mono text-mono-md text-dark-on-surface-variant tabular-nums">
                  {entry.timestamp} ({entry.latencyMs > 0 ? `${entry.latencyMs}ms` : 'TIMEOUT'})
                </span>
              </div>
              <code className="font-mono text-mono-md text-dark-on-surface break-all">
                {entry.payload}
              </code>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
