import React, { useEffect, useRef } from 'react';
import Chart from 'chart.js/auto';
import {
  CURRENCY_CONFIG,
  formatCurrency,
  formatDailySavings,
  formatRatePerKwh,
  formatSignedCurrency,
} from '../config/currency';
import type { ActivePage, AiForecastResult, Charger, Transaction, UserRole } from '../types/ev';
import { ENERGY_CHART_DATA, REVENUE_CHART_DATA } from '../data/initialData';

interface AdminDashboardProps {
  chargers: Charger[];
  transactions: Transaction[];
  stationsCount: number;
  aiScheduleApplied: boolean;
  forecast: AiForecastResult | null;
  totalEnergyKwh?: number;
  settledRevenueUsd?: number;
  mqttBrokerUrl?: string;
  userRole?: UserRole;
  onApplyAiSchedule: () => void;
  onToggleRelay: (chargerId: string) => void;
  onNavigate: (page: ActivePage) => void;
  onInspectCharger: (chargerId: string) => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  chargers,
  transactions,
  stationsCount,
  aiScheduleApplied,
  forecast,
  totalEnergyKwh = 142890,
  settledRevenueUsd = 54298.2,
  mqttBrokerUrl = 'mqtt://localhost:1883',
  userRole = 'Super Admin',
  onApplyAiSchedule,
  onToggleRelay,
  onNavigate,
  onInspectCharger,
}) => {
  const isCustomer = userRole === 'Customer';
  const canOperateRelay = userRole !== 'Customer';
  const canApplyAi = userRole === 'Super Admin' || userRole === 'Station Admin';
  const revenueCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const energyCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const revenueChartRef = useRef<Chart | null>(null);
  const energyChartRef = useRef<Chart | null>(null);

  const activeFleetCount = chargers.filter((c) => c.status === 'Charging').length;
  const offlineFleetCount = chargers.filter((c) => c.status === 'Offline').length;
  const onlineFleetCount = chargers.length - offlineFleetCount;

  const networkTotalChargers = 142 + chargers.length;
  const networkOfflineChargers = 8 + offlineFleetCount;
  const networkOnlineChargers = networkTotalChargers - networkOfflineChargers;
  const networkActiveSessions = 61 + activeFleetCount;
  const utilizationPct = ((networkActiveSessions / networkTotalChargers) * 100).toFixed(1);

  useEffect(() => {
    if (!revenueCanvasRef.current) return;
    if (revenueChartRef.current) {
      revenueChartRef.current.destroy();
    }

    revenueChartRef.current = new Chart(revenueCanvasRef.current, {
      type: 'bar',
      data: {
        labels: REVENUE_CHART_DATA.labels,
        datasets: [
          {
            label: 'DC Fast Revenue ($)',
            data: REVENUE_CHART_DATA.dcFast,
            backgroundColor: '#0066FF',
            borderRadius: 6,
          },
          {
            label: 'AC & Fleet Revenue ($)',
            data: REVENUE_CHART_DATA.acFleet,
            backgroundColor: '#F59E0B',
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { stacked: true },
          y: {
            stacked: true,
            beginAtZero: true,
            ticks: {
              callback: (value) => formatCurrency(Number(value), { whole: true }),
            },
          },
        },
        plugins: {
          tooltip: {
            callbacks: {
              label: (ctx) => `${ctx.dataset.label}: ${formatCurrency(Number(ctx.parsed.y ?? 0))}`,
            },
          },
        },
      },
    });

    return () => {
      revenueChartRef.current?.destroy();
    };
  }, []);

  useEffect(() => {
    if (!energyCanvasRef.current) return;
    if (energyChartRef.current) {
      energyChartRef.current.destroy();
    }

    const labels = forecast?.series.map((p) => p.hourLabel) ?? ENERGY_CHART_DATA.labels;
    const actualSeries =
      forecast?.series.map((p) => p.actualKwh) ??
      (aiScheduleApplied
        ? ENERGY_CHART_DATA.actual.map((v, idx) => (idx >= 3 ? Math.round(v * 0.88) : v))
        : ENERGY_CHART_DATA.actual);
    const predictedSeries =
      forecast?.series.map((p) => p.predictedPeakKwh) ?? ENERGY_CHART_DATA.predictedPeak;
    const optimizedSeries =
      forecast?.series.map((p) => p.optimizedTargetKwh) ?? ENERGY_CHART_DATA.optimizedTarget;

    energyChartRef.current = new Chart(energyCanvasRef.current, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Simulated Telemetry (kWh)',
            data: actualSeries,
            borderColor: '#06B6D4',
            backgroundColor: 'rgba(6, 182, 212, 0.14)',
            fill: true,
            tension: 0.35,
          },
          {
            label: 'AI Predicted Peak (kWh)',
            data: predictedSeries,
            borderColor: '#8B5CF6',
            borderDash: [6, 4],
            tension: 0.35,
          },
          {
            label: 'AI Optimized Target (kWh)',
            data: optimizedSeries,
            borderColor: '#10B981',
            tension: 0.35,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: { beginAtZero: true },
        },
      },
    });

    return () => {
      energyChartRef.current?.destroy();
    };
  }, [aiScheduleApplied, forecast]);

  const displayedChargers = chargers.slice(0, 4);

  return (
    <>
      {/* Colorful Gradient Hero Banner */}
      <section className="rounded-lg p-gutter-lg bg-gradient-to-r from-dark-surface via-dark-surface-container to-light-primary text-dark-on-surface border border-dark-outline-variant flex flex-col md:flex-row items-start md:items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <span className="px-2.5 py-0.5 rounded-full bg-ai-purple-container text-on-ai-purple-container font-label text-label-sm whitespace-nowrap">
              Edge AI Active
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-energy-cyan-container text-on-energy-cyan-container font-label text-label-sm whitespace-nowrap">
              {aiScheduleApplied ? 'Grid Load 69% Shaved' : 'Grid Load 78% Optimal'}
            </span>
          </div>
          <h2 className="font-headline text-headline-md text-dark-on-surface">
            VoltEdge AI Command Center
          </h2>
          <p className="font-body text-body-md text-dark-on-surface-variant tabular-nums">
            {networkOnlineChargers} of {networkTotalChargers} chargers online •{' '}
            {formatCurrency(forecast?.projectedDailySavingsUsd ?? 184.5)} projected peak-shaving
            savings today
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('chargers')}
          className="shrink-0 inline-flex items-center gap-gutter-xs px-gutter-md py-2.5 rounded bg-emerald-green text-dark-on-secondary font-label text-label-lg hover:opacity-90 transition-opacity duration-150 whitespace-nowrap"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            ev_station
          </span>
          <span>Manage Chargers</span>
        </button>
      </section>

      {/* 6 Color-Coded KPI Metric Cards */}
      <section
        aria-label="Key Performance Metrics"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-gutter-md items-stretch"
      >
        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-col justify-between gap-gutter-xs hover:-translate-y-0.5 transition-transform duration-150">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-lg text-light-on-surface-variant">
              Total Charging Stations
            </span>
            <span className="w-9 h-9 rounded bg-light-surface-container text-light-primary flex items-center justify-center">
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                location_on
              </span>
            </span>
          </div>
          <p className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface tabular-nums">
            {stationsCount}
          </p>
          <p className="font-body text-body-md text-light-primary">All regions operational</p>
        </article>

        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-col justify-between gap-gutter-xs hover:-translate-y-0.5 transition-transform duration-150">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-lg text-light-on-surface-variant">
              Total EV Chargers
            </span>
            <span className="w-9 h-9 rounded bg-ai-purple-container text-on-ai-purple-container flex items-center justify-center">
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                ev_station
              </span>
            </span>
          </div>
          <p className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface tabular-nums">
            {networkTotalChargers}
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
            {networkOnlineChargers} Online • {networkOfflineChargers} Offline
          </p>
        </article>

        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-col justify-between gap-gutter-xs hover:-translate-y-0.5 transition-transform duration-150">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-lg text-light-on-surface-variant">
              Active Charging Sessions
            </span>
            <span className="w-9 h-9 rounded bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center">
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                bolt
              </span>
            </span>
          </div>
          <p className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface tabular-nums">
            {networkActiveSessions}
          </p>
          <p className="font-body text-body-md text-light-secondary tabular-nums">
            {utilizationPct}% bay utilization
          </p>
        </article>

        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-col justify-between gap-gutter-xs hover:-translate-y-0.5 transition-transform duration-150">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-lg text-light-on-surface-variant">
              Total Energy Consumed
            </span>
            <span className="w-9 h-9 rounded bg-energy-cyan-container text-on-energy-cyan-container flex items-center justify-center">
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                electric_meter
              </span>
            </span>
          </div>
          <p className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface tabular-nums">
            {totalEnergyKwh.toLocaleString()} kWh
          </p>
          <p className="font-body text-body-md text-on-energy-cyan-container tabular-nums">
            +14.2% vs prior 30 days
          </p>
        </article>

        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-col justify-between gap-gutter-xs hover:-translate-y-0.5 transition-transform duration-150">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-lg text-light-on-surface-variant">
              Total Revenue (MTD)
            </span>
            <span className="w-9 h-9 rounded bg-revenue-orange-container text-on-revenue-orange-container flex items-center justify-center">
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                payments
              </span>
            </span>
          </div>
          <p className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface tabular-nums">
            {formatCurrency(settledRevenueUsd)}
          </p>
          <p className="font-body text-body-md text-on-revenue-orange-container tabular-nums">
            Avg {formatRatePerKwh(0.38)} blended ({CURRENCY_CONFIG.code})
          </p>
        </article>

        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-col justify-between gap-gutter-xs hover:-translate-y-0.5 transition-transform duration-150">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-lg text-light-on-surface-variant">
              Charger Uptime
            </span>
            <span className="w-9 h-9 rounded bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center">
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                verified
              </span>
            </span>
          </div>
          <p className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface tabular-nums">
            99.4%
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant">
            SLA target: 99.0% ({onlineFleetCount}/{chargers.length} local bay nodes online)
          </p>
        </article>
      </section>

      {/* AI Optimization Recommendation Banner (Dark Navy + AI Purple Accent) */}
      {!isCustomer && (
        <section
          id="ai-optimizer"
          className="bg-gradient-to-r from-dark-surface via-dark-surface-container-low to-dark-surface-container text-dark-on-surface rounded-md p-gutter-lg border border-ai-purple flex flex-col md:flex-row items-start md:items-center justify-between gap-gutter-md"
        >
          <div className="flex items-start gap-gutter-md">
            <div className="w-10 h-10 rounded bg-ai-purple-container flex items-center justify-center text-on-ai-purple-container shrink-0">
              <span className="material-symbols-outlined" aria-hidden="true">
                psychology
              </span>
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-gutter-sm mb-1">
                <h2 className="font-headline text-title-md text-dark-on-surface">
                  AI Load Optimization Recommendation
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-ai-purple-container text-on-ai-purple-container font-label text-label-sm whitespace-nowrap">
                  AI Forecast • Scikit-learn
                </span>
              </div>
              <p className="font-body text-body-md text-dark-on-surface-variant">
                Peak grid tariff window detected (17:00–20:00). Shifting 4 fleet chargers at Downtown
                Hub to 80 kW cap saves an estimated{' '}
                <strong className="text-dark-on-surface tabular-nums">
                  {formatDailySavings(forecast?.projectedDailySavingsUsd ?? 184.5)}
                </strong>
                .
              </p>
            </div>
          </div>
          {canApplyAi && (
            <button
              type="button"
              onClick={onApplyAiSchedule}
              disabled={aiScheduleApplied}
              className={`shrink-0 px-gutter-md py-2.5 rounded bg-ai-purple-container text-on-ai-purple-container font-label text-label-lg transition-opacity duration-150 whitespace-nowrap ${
                aiScheduleApplied ? 'opacity-75 cursor-default' : 'hover:opacity-90'
              }`}
            >
              {aiScheduleApplied ? 'Schedule Applied (Sim)' : 'Apply AI Schedule'}
            </button>
          )}
        </section>
      )}

      {/* Charts Row: Revenue Analytics & Energy Consumption */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg items-stretch">
        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Revenue Analytics
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant text-balance">
                Daily gross charging revenue (USD)
              </p>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-revenue-orange-container text-on-revenue-orange-container font-label text-label-sm whitespace-nowrap">
              Last 7 Days
            </span>
          </div>
          <div className="relative h-64 w-full">
            <canvas ref={revenueCanvasRef} />
          </div>
        </article>

        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Energy &amp; AI Forecast
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Simulated telemetry vs. AI predicted demand
              </p>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-energy-cyan-container text-on-energy-cyan-container font-label text-label-sm whitespace-nowrap">
              Cyan + AI Purple
            </span>
          </div>
          <div className="relative h-64 w-full">
            <canvas ref={energyCanvasRef} />
          </div>
        </article>
      </section>

      {/* Live Charging Status & Recent Transactions */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-gutter-lg items-start">
        {/* Live Charging Status Table (2 cols) */}
        <article
          id="live-chargers"
          className="xl:col-span-2 bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden"
        >
          <div className="p-gutter-md border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Live Charging Status
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Simulated remote start/stop controls (OCPP &amp; ESP32-MQTT)
              </p>
            </div>
            <span className="font-mono text-mono-md text-light-on-surface-variant">
              Broker: {mqttBrokerUrl} (Sim)
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th
                    scope="col"
                    className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase"
                  >
                    Charger ID
                  </th>
                  <th
                    scope="col"
                    className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase"
                  >
                    Station
                  </th>
                  <th
                    scope="col"
                    className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase"
                  >
                    Power
                  </th>
                  <th
                    scope="col"
                    className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase"
                  >
                    Status
                  </th>
                  <th
                    scope="col"
                    className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase"
                  >
                    Control
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {displayedChargers.map((c) => (
                  <tr key={c.id} className="hover:bg-light-surface-container-low">
                    <td className="px-gutter-md py-3 font-mono text-mono-md text-light-on-surface">
                      <button
                        type="button"
                        onClick={() => {
                          onInspectCharger(c.id);
                          onNavigate('chargers');
                        }}
                        className="hover:text-light-primary hover:underline"
                      >
                        {c.id}
                      </button>
                    </td>
                    <td className="px-gutter-md py-3 font-body text-body-md text-light-on-surface">
                      {c.location}
                    </td>
                    <td className="px-gutter-md py-3 font-body text-body-md text-light-on-surface tabular-nums">
                      {c.currentKw.toFixed(1)} kW
                    </td>
                    <td className="px-gutter-md py-3">
                      {c.status === 'Charging' ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm whitespace-nowrap">
                          Charging (Sim)
                        </span>
                      ) : c.status === 'Available' ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-label-sm whitespace-nowrap">
                          Available
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-error-container text-light-on-error-container font-label text-label-sm whitespace-nowrap">
                          Offline
                        </span>
                      )}
                    </td>
                    <td className="px-gutter-md py-3">
                      {!canOperateRelay ? (
                        <button
                          type="button"
                          onClick={() => onNavigate('sessions')}
                          className="px-3 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-primary hover:bg-light-surface-container whitespace-nowrap"
                        >
                          Sessions
                        </button>
                      ) : c.status === 'Charging' ? (
                        <button
                          type="button"
                          onClick={() => onToggleRelay(c.id)}
                          className="px-3 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:bg-light-surface-container whitespace-nowrap"
                        >
                          Stop
                        </button>
                      ) : c.status === 'Available' ? (
                        <button
                          type="button"
                          onClick={() => onToggleRelay(c.id)}
                          className="px-3 py-1 rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap"
                        >
                          Start
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled
                          className="px-3 py-1 rounded bg-light-surface-container border border-light-outline-variant font-label text-label-sm text-light-on-surface-variant cursor-not-allowed whitespace-nowrap"
                        >
                          Offline
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>

        {/* Recent Transactions */}
        <article
          id="transactions"
          className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden"
        >
          <div className="p-gutter-md border-b border-light-outline-variant flex items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Recent Transactions
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Latest settled charging invoices
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="font-label text-label-sm text-light-primary hover:underline whitespace-nowrap"
            >
              View All
            </button>
          </div>
          <ul className="divide-y divide-light-outline-variant">
            {transactions.slice(0, 4).map((tx) => (
              <li
                key={tx.id}
                className="p-gutter-md flex items-center justify-between gap-gutter-sm"
              >
                <div>
                  <p className="font-label text-label-lg text-light-on-surface">
                    {tx.id} • {tx.customer}
                  </p>
                  <p className="font-mono text-mono-md text-light-on-surface-variant tabular-nums">
                    {tx.kwh.toFixed(1)} kWh @ {formatCurrency(tx.rate)}
                  </p>
                </div>
                <span className="font-headline text-title-md text-light-secondary tabular-nums whitespace-nowrap">
                  {formatSignedCurrency(tx.amount)}
                </span>
              </li>
            ))}
          </ul>
        </article>
      </section>
    </>
  );
};
