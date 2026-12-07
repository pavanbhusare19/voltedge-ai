import React, { useEffect, useRef, useState } from 'react';
import Chart from 'chart.js/auto';
import { CURRENCY_CONFIG, formatCurrency, formatRatePerKwh } from '../config/currency';
import type {
  AiForecastResult,
  BackupMetadata,
  EnergyRecord,
  ReportsSummary,
  Transaction,
  UserAccount,
  UserRole,
} from '../types/ev';

/* -------------------------------------------------------------------------- */
/* 1. Energy Analytics                                                         */
/* -------------------------------------------------------------------------- */

interface EnergyAnalyticsViewProps {
  records: EnergyRecord[];
  forecast: AiForecastResult | null;
  totalEnergyKwh?: number;
}

export const EnergyAnalyticsView: React.FC<EnergyAnalyticsViewProps> = ({
  records,
  forecast,
  totalEnergyKwh = 142890,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    if (!canvasRef.current || !forecast) return;
    if (chartRef.current) chartRef.current.destroy();

    chartRef.current = new Chart(canvasRef.current, {
      type: 'line',
      data: {
        labels: forecast.series.map((p) => p.hourLabel),
        datasets: [
          {
            label: 'Simulated Telemetry (kWh)',
            data: forecast.series.map((p) => p.actualKwh),
            borderColor: '#06B6D4',
            backgroundColor: 'rgba(6, 182, 212, 0.16)',
            fill: true,
            tension: 0.35,
          },
          {
            label: 'AI Predicted Peak (kWh)',
            data: forecast.series.map((p) => p.predictedPeakKwh),
            borderColor: '#8B5CF6',
            borderDash: [6, 4],
            tension: 0.35,
          },
          {
            label: 'AI Optimized Target (kWh)',
            data: forecast.series.map((p) => p.optimizedTargetKwh),
            borderColor: '#10B981',
            tension: 0.35,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: { y: { beginAtZero: true } },
      },
    });

    return () => {
      chartRef.current?.destroy();
    };
  }, [forecast]);

  return (
    <div className="flex flex-col gap-gutter-lg">
      <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md">
          <span className="font-label text-label-sm text-on-energy-cyan-container bg-energy-cyan-container px-2 py-0.5 rounded-full">
            Simulated Telemetry
          </span>
          <p className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface tabular-nums mt-2">
            {totalEnergyKwh.toLocaleString()} kWh
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Rolling 30-day station delivery
          </p>
        </article>
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md">
          <span className="font-label text-label-sm text-on-ai-purple-container bg-ai-purple-container px-2 py-0.5 rounded-full">
            AI Forecast
          </span>
          <p className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface tabular-nums mt-2">
            R² {forecast ? forecast.rSquared.toFixed(2) : '0.92'}
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant">
            {forecast?.modelName || 'Scikit-learn LinearRegression'}
          </p>
        </article>
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md">
          <span className="font-label text-label-sm text-light-on-secondary-container bg-light-secondary-container px-2 py-0.5 rounded-full">
            Peak Reduction
          </span>
          <p className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-secondary tabular-nums mt-2">
            -28.0%
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Window {forecast?.peakWindow || '17:00–20:00'}
          </p>
        </article>
      </section>

      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm mb-gutter-md">
          <div>
            <h2 className="font-headline text-title-lg text-light-on-surface">
              24-Hour Load Curve &amp; AI Forecast
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Explicit separation between simulated meter reads and Scikit-learn predictions
            </p>
          </div>
        </div>
        <div className="relative h-72 w-full">
          <canvas ref={canvasRef} />
        </div>
      </section>

      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
        <div className="p-gutter-md border-b border-light-outline-variant">
          <h2 className="font-headline text-title-lg text-light-on-surface">
            Hourly Grid Tariff &amp; Forecast Breakdown
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Window
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Source Tag
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Actual / Sim
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  AI Predicted
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  AI Target
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Grid Rate
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {records.map((r) => (
                <tr key={r.id} className="hover:bg-light-surface-container-low">
                  <td className="px-gutter-md py-3 font-mono text-mono-md text-light-on-surface">
                    {r.slot_label}
                  </td>
                  <td className="px-gutter-md py-3">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-label text-label-sm ${
                        r.data_source === 'AI Forecast'
                          ? 'bg-ai-purple-container text-on-ai-purple-container'
                          : 'bg-energy-cyan-container text-on-energy-cyan-container'
                      }`}
                    >
                      {r.data_source}
                    </span>
                  </td>
                  <td className="px-gutter-md py-3 font-mono text-mono-md text-light-on-surface tabular-nums">
                    {r.actual_kwh} kWh
                  </td>
                  <td className="px-gutter-md py-3 font-mono text-mono-md text-on-ai-purple-container tabular-nums">
                    {r.predicted_kwh} kWh
                  </td>
                  <td className="px-gutter-md py-3 font-mono text-mono-md text-light-secondary tabular-nums">
                    {r.optimized_kwh} kWh
                  </td>
                  <td className="px-gutter-md py-3 font-mono text-mono-md text-light-on-surface-variant tabular-nums">
                    {formatRatePerKwh(r.grid_price_usd)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. Reports & Analytics                                                      */
/* -------------------------------------------------------------------------- */

interface ReportsViewProps {
  summary: ReportsSummary | null;
  transactions: Transaction[];
}

export const ReportsView: React.FC<ReportsViewProps> = ({ summary, transactions }) => {
  const [downloadedMsg, setDownloadedMsg] = useState('');

  const exportSummaryCsv = () => {
    const header = 'Invoice ID,Customer,Charger ID,Energy (kWh),Rate ($),Amount ($),Timestamp\n';
    const rows = transactions
      .map(
        (t) =>
          `${t.id},"${t.customer}",${t.chargerId},${t.kwh.toFixed(1)},${t.rate.toFixed(2)},${t.amount.toFixed(2)},"${t.timestamp}"`
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'voltedge-executive-report.csv';
    link.click();
    URL.revokeObjectURL(url);
    setDownloadedMsg('Downloaded voltedge-executive-report.csv');
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      <section className="rounded-lg p-gutter-lg bg-dark-surface text-dark-on-surface border border-dark-outline-variant flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h2 className="font-headline text-headline-md text-dark-on-surface">
            Network Performance &amp; Revenue Report
          </h2>
          <p className="font-body text-body-md text-dark-on-surface-variant">
            {downloadedMsg || 'Consolidated SQLite ledger metrics across all charging hubs'}
          </p>
        </div>
        <button
          type="button"
          onClick={exportSummaryCsv}
          className="px-gutter-lg py-2.5 rounded bg-electric-blue text-light-on-primary font-label text-label-lg hover:bg-light-primary whitespace-nowrap"
        >
          Export Executive CSV
        </button>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md">
          <span className="font-label text-label-lg text-light-on-surface-variant">
            Gross Settled Revenue
          </span>
          <p className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface tabular-nums mt-1">
            {formatCurrency(summary?.settledRevenueUsd ?? 54384.07)}
          </p>
        </article>
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md">
          <span className="font-label text-label-lg text-light-on-surface-variant">
            Cumulative Energy
          </span>
          <p className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface tabular-nums mt-1">
            {(summary?.totalEnergyKwh ?? 143133.1).toLocaleString()} kWh
          </p>
        </article>
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md">
          <span className="font-label text-label-lg text-light-on-surface-variant">
            Peak Demand Shaved
          </span>
          <p className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-secondary tabular-nums mt-1">
            -{summary?.peakDemandSavingsPct ?? 28}%
          </p>
        </article>
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md">
          <span className="font-label text-label-lg text-light-on-surface-variant">
            Network SLA Uptime
          </span>
          <p className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-primary tabular-nums mt-1">
            {summary?.uptimePct ?? 99.4}%
          </p>
        </article>
      </section>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. Settings                                                                 */
/* -------------------------------------------------------------------------- */

interface SettingsViewProps {
  settings: Record<string, string>;
  userRole?: UserRole;
  onSaveSettings: (updated: Record<string, string>) => Promise<void>;
  backups?: BackupMetadata[];
  backupEngine?: string;
  onCreateBackup?: () => Promise<void>;
  onDownloadBackup?: (filename: string) => Promise<void>;
  users?: UserAccount[];
  onCreateUser?: (payload: {
    name: string;
    email: string;
    mobileNumber?: string;
    role: UserRole;
    stationScope?: string;
    password: string;
  }) => Promise<void>;
  onUpdateUserRole?: (userId: string, role: UserRole) => Promise<void>;
}

const ALL_USER_ROLES: UserRole[] = ['Super Admin', 'Station Admin', 'Operator', 'Customer'];

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  userRole = 'Super Admin',
  onSaveSettings,
  backups = [],
  backupEngine = 'SQLite WAL',
  onCreateBackup,
  onDownloadBackup,
  users = [],
  onCreateUser,
  onUpdateUserRole,
}) => {
  const isSuperAdmin = userRole === 'Super Admin';
  const canEditSettings = userRole === 'Super Admin' || userRole === 'Station Admin';

  const [org, setOrg] = useState(settings.operator_org ?? 'VoltEdge Energy Network');
  const [mqttUrl, setMqttUrl] = useState(settings.mqtt_broker_url ?? 'mqtt://localhost:1883');
  const [tbHost, setTbHost] = useState(settings.thingsboard_host ?? 'https://thingsboard.cloud');
  const [telemetryMode, setTelemetryMode] = useState(
    settings.telemetry_mode ?? 'Simulated Hardware Mode'
  );
  const [capKw, setCapKw] = useState(settings.site_transformer_cap_kw ?? '400');
  const [peakWindow, setPeakWindow] = useState(settings.peak_window ?? '17:00–20:00');
  const [autoAi, setAutoAi] = useState(settings.ai_auto_balance !== 'false');
  const [savedNote, setSavedNote] = useState('');
  const [errorNote, setErrorNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [backupNotice, setBackupNotice] = useState('');

  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPhone, setNewUserPhone] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('Operator');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [userNotice, setUserNotice] = useState('');
  const [userError, setUserError] = useState('');
  const [creatingUser, setCreatingUser] = useState(false);

  useEffect(() => {
    if (Object.keys(settings).length === 0) return;
    setOrg(settings.operator_org ?? 'VoltEdge Energy Network');
    setMqttUrl(settings.mqtt_broker_url ?? 'mqtt://localhost:1883');
    setTbHost(settings.thingsboard_host ?? 'https://thingsboard.cloud');
    setTelemetryMode(settings.telemetry_mode ?? 'Simulated Hardware Mode');
    setCapKw(settings.site_transformer_cap_kw ?? '400');
    setPeakWindow(settings.peak_window ?? '17:00–20:00');
    setAutoAi(settings.ai_auto_balance !== 'false');
  }, [settings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      setErrorNote('');
      setSavedNote('');
      await onSaveSettings({
        operator_org: org,
        mqtt_broker_url: mqttUrl,
        thingsboard_host: tbHost,
        telemetry_mode: telemetryMode,
        site_transformer_cap_kw: capKw,
        peak_window: peakWindow,
        ai_auto_balance: String(autoAi),
      });
      setSavedNote('Configuration saved to SQLite database.');
    } catch (err) {
      setErrorNote(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-gutter-lg max-w-3xl">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-lg"
      >
      <div>
        <h2 className="font-headline text-title-lg text-light-on-surface">
          Platform, IoT &amp; Edge AI Settings
        </h2>
        <p className="font-body text-body-md text-light-on-surface-variant">
          Persist operator configuration, MQTT/ThingsBoard endpoints, and AI guardrails
        </p>
      </div>

      <fieldset disabled={!canEditSettings} className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md disabled:opacity-80">
        <div>
          <label className="block font-label text-label-sm text-light-on-surface mb-1">
            Operator Organization
          </label>
          <input
            type="text"
            value={org}
            onChange={(e) => setOrg(e.target.value)}
            className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface"
          />
        </div>
        <div>
          <label className="block font-label text-label-sm text-light-on-surface mb-1">
            Telemetry Operating Mode
          </label>
          <select
            value={telemetryMode}
            onChange={(e) => setTelemetryMode(e.target.value)}
            className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface"
          >
            <option value="Simulated Hardware Mode">Simulated Hardware Mode</option>
            <option value="Hybrid ESP32 + Simulator">Hybrid ESP32 + Simulator</option>
            <option value="Hardware Measured">Hardware Measured</option>
          </select>
        </div>
        <div>
          <label className="block font-label text-label-sm text-light-on-surface mb-1">
            MQTT Broker Endpoint
          </label>
          <input
            type="text"
            value={mqttUrl}
            onChange={(e) => setMqttUrl(e.target.value)}
            className="w-full rounded border border-light-outline-variant px-3 py-2 font-mono text-mono-md bg-light-surface"
          />
        </div>
        <div>
          <label className="block font-label text-label-sm text-light-on-surface mb-1">
            ThingsBoard Cloud / Server URL
          </label>
          <input
            type="text"
            value={tbHost}
            onChange={(e) => setTbHost(e.target.value)}
            className="w-full rounded border border-light-outline-variant px-3 py-2 font-mono text-mono-md bg-light-surface"
          />
        </div>
        <div>
          <label className="block font-label text-label-sm text-light-on-surface mb-1">
            Site Transformer Safety Cap (kW)
          </label>
          <input
            type="number"
            min={200}
            max={600}
            value={capKw}
            onChange={(e) => setCapKw(e.target.value)}
            className="w-full rounded border border-light-outline-variant px-3 py-2 font-mono text-mono-md bg-light-surface tabular-nums"
          />
        </div>
        <div>
          <label className="block font-label text-label-sm text-light-on-surface mb-1">
            Peak Utility Tariff Window
          </label>
          <input
            type="text"
            value={peakWindow}
            onChange={(e) => setPeakWindow(e.target.value)}
            className="w-full rounded border border-light-outline-variant px-3 py-2 font-mono text-mono-md bg-light-surface"
          />
        </div>
      </fieldset>

      <label className="flex items-center justify-between gap-gutter-sm p-3 rounded bg-light-surface-container-low border border-light-outline-variant cursor-pointer">
        <span className="font-body text-body-md text-light-on-surface">
          Enable automated Edge-AI peak-hour load balancing
        </span>
        <input
          type="checkbox"
          disabled={!canEditSettings}
          checked={autoAi}
          onChange={(e) => setAutoAi(e.target.checked)}
          className="rounded text-electric-blue disabled:opacity-60"
        />
      </label>

      <div className="p-3 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-label text-label-sm text-light-on-surface">
            Active Currency Standard: US Dollar ({CURRENCY_CONFIG.symbol} {CURRENCY_CONFIG.code})
          </p>
          <p className="font-body text-label-sm text-light-on-surface-variant">
            SQLite monetary ledgers are stored and formatted natively in {CURRENCY_CONFIG.code} (Baseline: {CURRENCY_CONFIG.storageBaseline}).
          </p>
        </div>
        <span className="px-2.5 py-0.5 rounded-full bg-revenue-orange-container text-on-revenue-orange-container font-mono text-label-sm">
          {CURRENCY_CONFIG.locale} • {CURRENCY_CONFIG.code}
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          {errorNote && (
            <span className="font-body text-body-md text-light-error" role="alert">
              {errorNote}
            </span>
          )}
          {!errorNote && savedNote && (
            <span className="font-body text-body-md text-light-secondary" role="status">
              {savedNote}
            </span>
          )}
        </div>
        {canEditSettings && (
          <button
            type="submit"
            disabled={saving}
            className="px-gutter-lg py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        )}
      </div>
    </form>

    {isSuperAdmin && onCreateUser && onUpdateUserRole && (
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div>
            <h2 className="font-headline text-title-lg text-light-on-surface">
              User Accounts &amp; Role-Based Access Control
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Manage Super Admin, Station Admin, Operator, and Customer roles
            </p>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-ai-purple-container text-on-ai-purple-container font-label text-label-sm">
            Super Admin Only
          </span>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setUserError('');
            setUserNotice('');
            try {
              setCreatingUser(true);
              await onCreateUser({
                name: newUserName.trim(),
                email: newUserEmail.trim(),
                mobileNumber: newUserPhone.trim(),
                role: newUserRole,
                password: newUserPassword,
              });
              setNewUserName('');
              setNewUserEmail('');
              setNewUserPhone('');
              setNewUserPassword('');
              setUserNotice(`Provisioned ${newUserRole} account.`);
            } catch (err) {
              setUserError(err instanceof Error ? err.message : 'Unable to create user.');
            } finally {
              setCreatingUser(false);
            }
          }}
          className="grid grid-cols-1 md:grid-cols-6 gap-gutter-sm items-end p-gutter-md rounded bg-light-surface-container-low border border-light-outline-variant"
        >
          <div className="md:col-span-2">
            <label className="block font-label text-label-sm text-light-on-surface mb-1">
              Full Name
            </label>
            <input
              type="text"
              required
              value={newUserName}
              onChange={(e) => setNewUserName(e.target.value)}
              placeholder="Jordan Lee"
              className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block font-label text-label-sm text-light-on-surface mb-1">
              Email
            </label>
            <input
              type="email"
              required
              value={newUserEmail}
              onChange={(e) => setNewUserEmail(e.target.value)}
              placeholder="jordan@voltedge.ai"
              className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface"
            />
          </div>
          <div>
            <label className="block font-label text-label-sm text-light-on-surface mb-1">
              Role
            </label>
            <select
              value={newUserRole}
              onChange={(e) => setNewUserRole(e.target.value as UserRole)}
              className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface"
            >
              {ALL_USER_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-label text-label-sm text-light-on-surface mb-1">
              Mobile
            </label>
            <input
              type="tel"
              value={newUserPhone}
              onChange={(e) => setNewUserPhone(e.target.value)}
              placeholder="+1 415 555 0110"
              className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface"
            />
          </div>
          <div className="md:col-span-4">
            <label className="block font-label text-label-sm text-light-on-surface mb-1">
              Initial Password (8+ chars, upper, lower, number)
            </label>
            <input
              type="password"
              required
              value={newUserPassword}
              onChange={(e) => setNewUserPassword(e.target.value)}
              placeholder="Strong temporary password"
              className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={creatingUser}
              className="w-full px-gutter-md py-2 rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container disabled:opacity-60"
            >
              {creatingUser ? 'Adding User...' : 'Create User'}
            </button>
          </div>
        </form>

        {userError && (
          <p className="font-body text-body-md text-light-error" role="alert">
            {userError}
          </p>
        )}
        {!userError && userNotice && (
          <p className="font-body text-body-md text-light-secondary" role="status">
            {userNotice}
          </p>
        )}

        <div className="overflow-x-auto border border-light-outline-variant rounded">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Account
                </th>
                <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Auth
                </th>
                <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Role
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-light-surface-container-low">
                  <td className="px-gutter-md py-2.5">
                    <p className="font-label text-label-lg text-light-on-surface">{u.name}</p>
                    <p className="font-mono text-mono-md text-light-on-surface-variant">{u.email}</p>
                  </td>
                  <td className="px-gutter-md py-2.5 font-mono text-mono-md text-light-on-surface-variant">
                    {u.authProvider}
                  </td>
                  <td className="px-gutter-md py-2.5">
                    <select
                      aria-label={`Role for ${u.name}`}
                      value={u.role}
                      onChange={async (e) => {
                        setUserError('');
                        setUserNotice('');
                        try {
                          const updatedRole = e.target.value as UserRole;
                          await onUpdateUserRole(u.id, updatedRole);
                          setUserNotice(`Updated ${u.name} to ${updatedRole}.`);
                        } catch (err) {
                          setUserError(err instanceof Error ? err.message : 'Unable to update role.');
                        }
                      }}
                      className="rounded border border-light-outline-variant px-2.5 py-1 text-body-md bg-light-surface"
                    >
                      {ALL_USER_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    )}

    {isSuperAdmin && (
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div>
          <div className="flex items-center gap-gutter-sm">
            <h2 className="font-headline text-title-lg text-light-on-surface">
              Database Persistence &amp; Backups
            </h2>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm">
              {backupEngine}
            </span>
          </div>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Atomic SQLite hot backups (VACUUM INTO) with automatic retention rotation
          </p>
        </div>

        {onCreateBackup && (
          <button
            type="button"
            disabled={creatingBackup}
            onClick={async () => {
              try {
                setCreatingBackup(true);
                setBackupNotice('');
                await onCreateBackup();
                setBackupNotice('Created verified SQLite snapshot.');
              } finally {
                setCreatingBackup(false);
              }
            }}
            className="inline-flex items-center gap-gutter-xs px-gutter-md py-2 rounded bg-electric-blue text-light-on-primary hover:bg-light-primary font-label text-label-lg disabled:opacity-60 whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              backup
            </span>
            <span>{creatingBackup ? 'Creating Snapshot...' : 'Create Backup Snapshot'}</span>
          </button>
        )}
      </div>

      {backupNotice && (
        <p className="font-body text-body-md text-light-secondary" role="status">
          {backupNotice}
        </p>
      )}

      {backups.length === 0 ? (
        <div className="p-gutter-md rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-md text-light-on-surface-variant">
          No snapshots generated yet. Click &ldquo;Create Backup Snapshot&rdquo; to archive the current SQLite ledger.
        </div>
      ) : (
        <div className="overflow-x-auto border border-light-outline-variant rounded">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Snapshot File
                </th>
                <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Size
                </th>
                <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Created
                </th>
                <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant uppercase text-right">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {backups.map((b) => (
                <tr key={b.filename} className="hover:bg-light-surface-container-low">
                  <td className="px-gutter-md py-2.5 font-mono text-mono-md text-light-on-surface">
                    {b.filename}
                  </td>
                  <td className="px-gutter-md py-2.5 font-mono text-mono-md text-light-on-surface-variant tabular-nums">
                    {(b.sizeBytes / 1024).toFixed(1)} KB
                  </td>
                  <td className="px-gutter-md py-2.5 font-body text-body-md text-light-on-surface-variant tabular-nums">
                    {new Date(b.createdAt).toLocaleString()}
                  </td>
                  <td className="px-gutter-md py-2.5 text-right">
                    {onDownloadBackup && (
                      <button
                        type="button"
                        onClick={() => void onDownloadBackup(b.filename)}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded border border-light-outline-variant text-light-primary hover:bg-light-surface-container font-label text-label-sm"
                      >
                        <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                          download
                        </span>
                        <span>Download</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
    )}
    </div>
  );
};
