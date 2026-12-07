import React, { useEffect, useState } from 'react';
import { CURRENCY_CONFIG, formatCurrency } from '../config/currency';
import type { Charger, ChargingSession, ChargingStation, Customer, UserRole } from '../types/ev';

/* -------------------------------------------------------------------------- */
/* 1. Charging Station Management                                              */
/* -------------------------------------------------------------------------- */

interface StationsViewProps {
  stations: ChargingStation[];
  chargers: Charger[];
  userRole?: UserRole;
  onSaveStation: (payload: Partial<ChargingStation>, editingId: string | null) => Promise<void>;
  onDeleteStation: (id: string) => Promise<void>;
}

export const StationsView: React.FC<StationsViewProps> = ({
  stations,
  chargers,
  userRole = 'Super Admin',
  onSaveStation,
  onDeleteStation,
}) => {
  const canEditStations = userRole === 'Super Admin' || userRole === 'Station Admin';
  const canDeleteStations = userRole === 'Super Admin';
  const [search, setSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [region, setRegion] = useState('Metro Central');
  const [address, setAddress] = useState('');
  const [capacity, setCapacity] = useState('350');
  const [status, setStatus] = useState('Operational');
  const [modalError, setModalError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const regions = Array.from(new Set(stations.map((s) => s.region)));

  const filtered = stations.filter((s) => {
    if (regionFilter !== 'all' && s.region !== regionFilter) return false;
    const q = search.trim().toLowerCase();
    if (q && !s.name.toLowerCase().includes(q) && !s.id.toLowerCase().includes(q)) return false;
    return true;
  });

  const openAdd = () => {
    setModalError(null);
    setEditingId(null);
    setName('');
    setRegion('Metro Central');
    setAddress('');
    setCapacity('350');
    setStatus('Operational');
    setModalOpen(true);
  };

  const openEdit = (st: ChargingStation) => {
    setModalError(null);
    setEditingId(st.id);
    setName(st.name);
    setRegion(st.region);
    setAddress(st.address);
    setCapacity(String(st.grid_capacity_kw));
    setStatus(st.status);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      setModalError(null);
      await onSaveStation(
        {
          name,
          region,
          address,
          grid_capacity_kw: Number(capacity) || 250,
          status,
        },
        editingId
      );
      setModalOpen(false);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to save station.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md">
          <span className="font-label text-label-lg text-light-on-surface-variant">
            Configured Hubs
          </span>
          <p className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface tabular-nums mt-1">
            {stations.length}
          </p>
        </article>
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md">
          <span className="font-label text-label-lg text-light-on-surface-variant">
            Operational
          </span>
          <p className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-secondary tabular-nums mt-1">
            {stations.filter((s) => s.status === 'Operational').length}
          </p>
        </article>
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md">
          <span className="font-label text-label-lg text-light-on-surface-variant">
            Total Grid Cap
          </span>
          <p className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-primary tabular-nums mt-1">
            {stations.reduce((sum, s) => sum + s.grid_capacity_kw, 0)} kW
          </p>
        </article>
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md">
          <span className="font-label text-label-lg text-light-on-surface-variant">
            Attention Needed
          </span>
          <p className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-error tabular-nums mt-1">
            {stations.filter((s) => s.status !== 'Operational').length}
          </p>
        </article>
      </section>

      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <button
            type="button"
            onClick={() => setRegionFilter('all')}
            className={`px-3 py-1.5 rounded font-label text-label-sm ${
              regionFilter === 'all'
                ? 'bg-dark-surface text-dark-on-surface'
                : 'bg-light-surface-container text-light-on-surface-variant'
            }`}
          >
            All Regions
          </button>
          {regions.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRegionFilter(r)}
              className={`px-3 py-1.5 rounded font-label text-label-sm ${
                regionFilter === r
                  ? 'bg-dark-surface text-dark-on-surface'
                  : 'bg-light-surface-container text-light-on-surface-variant'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-gutter-sm w-full sm:w-auto">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search stations..."
            className="w-full sm:w-64 rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface"
          />
          {canEditStations && (
            <button
              type="button"
              onClick={openAdd}
              className="px-gutter-md py-2 rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap shrink-0"
            >
              Add Station
            </button>
          )}
        </div>
      </section>

      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Station ID
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Hub Name &amp; Address
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Region
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Grid Cap
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Status
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-gutter-md py-8 text-center">
                    <p className="font-headline text-title-md text-light-on-surface">
                      No charging stations match the current filter
                    </p>
                    <div className="mt-3 flex items-center justify-center gap-gutter-sm">
                      {(regionFilter !== 'all' || search) && (
                        <button
                          type="button"
                          onClick={() => {
                            setRegionFilter('all');
                            setSearch('');
                          }}
                          className="px-gutter-md py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low"
                        >
                          Reset Filters
                        </button>
                      )}
                      {canEditStations && (
                        <button
                          type="button"
                          onClick={openAdd}
                          className="px-gutter-md py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm"
                        >
                          Add Station
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((st) => {
                  const bayCount = chargers.filter(
                    (c) => c.stationId === st.id || c.location.startsWith(st.name)
                  ).length;
                  return (
                    <tr key={st.id} className="hover:bg-light-surface-container-low">
                      <td className="px-gutter-md py-3 font-mono text-mono-md text-light-on-surface">
                        {st.id}
                      </td>
                      <td className="px-gutter-md py-3">
                        <p className="font-label text-label-lg text-light-on-surface">{st.name}</p>
                        <p className="font-body text-body-md text-light-on-surface-variant">
                          {st.address} • {bayCount} mapped bays
                        </p>
                      </td>
                      <td className="px-gutter-md py-3 font-body text-body-md text-light-on-surface">
                        {st.region}
                      </td>
                      <td className="px-gutter-md py-3 font-mono text-mono-md text-light-on-surface tabular-nums">
                        {st.grid_capacity_kw} kW
                      </td>
                      <td className="px-gutter-md py-3">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-label text-label-sm ${
                            st.status === 'Operational'
                              ? 'bg-light-secondary-container text-light-on-secondary-container'
                              : 'bg-light-error-container text-light-on-error-container'
                          }`}
                        >
                          {st.status}
                        </span>
                      </td>
                      <td className="px-gutter-md py-3">
                        <div className="flex items-center gap-gutter-xs">
                          {canEditStations && (
                            <button
                              type="button"
                              onClick={() => openEdit(st)}
                              aria-label={`Edit ${st.name}`}
                              className="p-1.5 rounded border border-light-outline-variant text-light-on-surface-variant hover:bg-light-surface-container"
                            >
                              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                                edit
                              </span>
                            </button>
                          )}
                          {canDeleteStations && (
                            <button
                              type="button"
                              onClick={() => void onDeleteStation(st.id)}
                              aria-label={`Delete ${st.name}`}
                              className="p-1.5 rounded border border-light-outline-variant text-light-error hover:bg-light-error-container"
                            >
                              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                                delete
                              </span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-dark-surface-container-lowest/80 flex items-center justify-center p-gutter-md"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg max-w-md w-full p-gutter-lg flex flex-col gap-gutter-md shadow-lg">
            <div className="flex items-center justify-between">
              <h3 className="font-headline text-title-lg text-light-on-surface">
                {editingId ? `Edit Station ${editingId}` : 'Add Charging Station'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
            <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-gutter-md">
              {modalError && (
                <div
                  role="alert"
                  className="rounded border border-light-error bg-light-error-container text-light-on-error-container px-3 py-2 font-body text-body-md"
                >
                  {modalError}
                </div>
              )}
              <div>
                <label className="block font-label text-label-sm text-light-on-surface mb-1">
                  Station Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Harbor EV Plaza"
                  className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface"
                />
              </div>
              <div className="grid grid-cols-2 gap-gutter-md">
                <div>
                  <label className="block font-label text-label-sm text-light-on-surface mb-1">
                    Region
                  </label>
                  <input
                    type="text"
                    required
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface"
                  />
                </div>
                <div>
                  <label className="block font-label text-label-sm text-light-on-surface mb-1">
                    Grid Capacity (kW)
                  </label>
                  <input
                    type="number"
                    min={50}
                    max={2000}
                    required
                    value={capacity}
                    onChange={(e) => setCapacity(e.target.value)}
                    className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block font-label text-label-sm text-light-on-surface mb-1">
                  Street Address
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="100 Embarcadero Way"
                  className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface"
                />
              </div>
              <div>
                <label className="block font-label text-label-sm text-light-on-surface mb-1">
                  Operational Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface"
                >
                  <option value="Operational">Operational</option>
                  <option value="Attention">Attention</option>
                  <option value="Maintenance">Maintenance</option>
                </select>
              </div>
              <div className="flex items-center justify-end gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-gutter-md py-2 rounded border border-light-outline-variant font-label text-label-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-gutter-md py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Station'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. Live Charging Sessions                                                   */
/* -------------------------------------------------------------------------- */

interface SessionsViewProps {
  sessions: ChargingSession[];
  chargers: Charger[];
  customers: Customer[];
  userRole?: UserRole;
  operatorName?: string;
  onStartSession: (chargerId: string, customerId: string) => Promise<void>;
  onStopSession: (sessionId: string) => Promise<void>;
}

export const SessionsView: React.FC<SessionsViewProps> = ({
  sessions,
  chargers,
  customers,
  userRole = 'Super Admin',
  operatorName = 'Driver Account',
  onStartSession,
  onStopSession,
}) => {
  const isCustomer = userRole === 'Customer';
  const availableChargers = chargers.filter((c) => c.status === 'Available');
  const [selectedCharger, setSelectedCharger] = useState(availableChargers[0]?.id ?? '');
  const [selectedCustomer, setSelectedCustomer] = useState(customers[0]?.id ?? '');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Active' | 'Completed'>('all');
  const [starting, setStarting] = useState(false);
  const [stoppingId, setStoppingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!availableChargers.some((c) => c.id === selectedCharger)) {
      setSelectedCharger(availableChargers[0]?.id ?? '');
    }
  }, [availableChargers, selectedCharger]);

  useEffect(() => {
    if (!customers.some((c) => c.id === selectedCustomer)) {
      setSelectedCustomer(customers[0]?.id ?? '');
    }
  }, [customers, selectedCustomer]);

  const filtered = sessions.filter((s) =>
    statusFilter === 'all' ? true : s.status === statusFilter
  );

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetCharger = selectedCharger || availableChargers[0]?.id;
    const targetCustomer = isCustomer ? 'self' : selectedCustomer || customers[0]?.id;
    if (!targetCharger || !targetCustomer) return;
    try {
      setStarting(true);
      setFormError(null);
      await onStartSession(targetCharger, targetCustomer);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to start session.');
    } finally {
      setStarting(false);
    }
  };

  const handleStop = async (sessionId: string) => {
    try {
      setStoppingId(sessionId);
      setFormError(null);
      await onStopSession(sessionId);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to stop session.');
    } finally {
      setStoppingId(null);
    }
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg">
        <div className="flex flex-wrap items-center justify-between gap-gutter-md mb-gutter-md">
          <div>
            <h2 className="font-headline text-title-lg text-light-on-surface">
              Dispatch Charging Session
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Initiate a live OCPP / ESP32-MQTT simulated session and track energy billing
            </p>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm">
            {sessions.filter((s) => s.status === 'Active').length} Active Sessions
          </span>
        </div>

        {formError && (
          <div
            role="alert"
            className="mb-gutter-md rounded border border-light-error bg-light-error-container text-light-on-error-container px-3 py-2 font-body text-body-md"
          >
            {formError}
          </div>
        )}

        <form onSubmit={(e) => void handleStart(e)} className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md items-end">
          <div>
            <label className="block font-label text-label-sm text-light-on-surface mb-1">
              Available Charger
            </label>
            <select
              value={selectedCharger}
              onChange={(e) => setSelectedCharger(e.target.value)}
              className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface"
            >
              {availableChargers.length === 0 ? (
                <option value="">No available chargers</option>
              ) : (
                availableChargers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.id} — {c.location} ({c.maxKw} kW)
                  </option>
                ))
              )}
            </select>
          </div>
          <div>
            <label className="block font-label text-label-sm text-light-on-surface mb-1">
              Driver / Fleet Account
            </label>
            {isCustomer ? (
              <div className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface-container-low text-light-on-surface">
                {operatorName} (Self-Service)
              </div>
            ) : (
              <select
                value={selectedCustomer}
                onChange={(e) => setSelectedCustomer(e.target.value)}
                className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface"
              >
                {customers.length === 0 ? (
                  <option value="">No customers registered</option>
                ) : (
                  customers.map((cu) => (
                    <option key={cu.id} value={cu.id}>
                      {cu.name} ({cu.vehicle})
                    </option>
                  ))
                )}
              </select>
            )}
          </div>
          <button
            type="submit"
            disabled={starting || availableChargers.length === 0 || (!isCustomer && customers.length === 0)}
            className="px-gutter-lg py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-50"
          >
            {starting ? 'Starting...' : 'Start Charging Session'}
          </button>
        </form>
      </section>

      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
        <div className="p-gutter-md border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
          <h2 className="font-headline text-title-lg text-light-on-surface">Session Ledger</h2>
          <div className="flex items-center gap-gutter-xs">
            {(['all', 'Active', 'Completed'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`px-3 py-1 rounded font-label text-label-sm ${
                  statusFilter === tab
                    ? 'bg-dark-surface text-dark-on-surface'
                    : 'bg-light-surface-container text-light-on-surface-variant'
                }`}
              >
                {tab === 'all' ? 'All' : tab}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Session
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Charger &amp; Hub
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Customer
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Delivered
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Cost
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Status
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-gutter-md py-8 text-center font-body text-body-md text-light-on-surface-variant">
                    No charging sessions match the selected status filter.
                  </td>
                </tr>
              ) : (
                filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-light-surface-container-low">
                    <td className="px-gutter-md py-3 font-mono text-mono-md text-light-on-surface">
                      {s.id}
                    </td>
                    <td className="px-gutter-md py-3">
                      <p className="font-mono text-mono-md text-light-on-surface">{s.charger_id}</p>
                      <p className="font-label text-label-sm text-light-on-surface-variant">
                        {s.station_name} • {s.telemetry_source}
                      </p>
                    </td>
                    <td className="px-gutter-md py-3 font-body text-body-md text-light-on-surface">
                      {s.customer_name}
                    </td>
                    <td className="px-gutter-md py-3 font-mono text-mono-md text-light-on-surface tabular-nums">
                      {s.kwh_delivered.toFixed(1)} kWh ({s.peak_kw.toFixed(1)} kW)
                    </td>
                    <td className="px-gutter-md py-3 font-headline text-title-md text-light-on-surface tabular-nums">
                      {formatCurrency(s.total_cost)}
                    </td>
                    <td className="px-gutter-md py-3">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-label text-label-sm ${
                          s.status === 'Active'
                            ? 'bg-light-secondary-container text-light-on-secondary-container'
                            : 'bg-light-surface-container text-light-on-surface-variant'
                        }`}
                      >
                        {s.status}
                      </span>
                    </td>
                    <td className="px-gutter-md py-3">
                      {s.status === 'Active' ? (
                        <button
                          type="button"
                          disabled={stoppingId === s.id}
                          onClick={() => void handleStop(s.id)}
                          className="px-3 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:bg-light-surface-container disabled:opacity-60"
                        >
                          {stoppingId === s.id ? 'Stopping...' : 'Stop & Invoice'}
                        </button>
                      ) : (
                        <span className="font-mono text-mono-md text-light-on-surface-variant">
                          {s.ended_at || 'Settled'}
                        </span>
                      )}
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

/* -------------------------------------------------------------------------- */
/* 3. Customer Management                                                      */
/* -------------------------------------------------------------------------- */

interface CustomersViewProps {
  customers: Customer[];
  userRole?: UserRole;
  onSaveCustomer: (payload: Partial<Customer>, editingId: string | null) => Promise<void>;
  onDeleteCustomer: (id: string) => Promise<void>;
}

export const CustomersView: React.FC<CustomersViewProps> = ({
  customers,
  userRole = 'Super Admin',
  onSaveCustomer,
  onDeleteCustomer,
}) => {
  const canEditCustomers = userRole === 'Super Admin' || userRole === 'Station Admin';
  const canDeleteCustomers = userRole === 'Super Admin';
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [accountType, setAccountType] = useState('Individual');
  const [vehicle, setVehicle] = useState('');
  const [wallet, setWallet] = useState('120');
  const [modalError, setModalError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const filtered = customers.filter((c) => {
    if (typeFilter !== 'all' && c.account_type !== typeFilter) return false;
    const q = search.trim().toLowerCase();
    if (
      q &&
      !c.name.toLowerCase().includes(q) &&
      !c.email.toLowerCase().includes(q) &&
      !c.vehicle.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  const openAdd = () => {
    setModalError(null);
    setEditingId(null);
    setName('');
    setEmail('');
    setPhone('+1 (415) 555-0188');
    setAccountType('Individual');
    setVehicle('');
    setWallet('150');
    setModalOpen(true);
  };

  const openEdit = (cu: Customer) => {
    setModalError(null);
    setEditingId(cu.id);
    setName(cu.name);
    setEmail(cu.email);
    setPhone(cu.phone);
    setAccountType(cu.account_type);
    setVehicle(cu.vehicle);
    setWallet(String(cu.wallet_balance));
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      setModalError(null);
      await onSaveCustomer(
        {
          name,
          email,
          phone,
          account_type: accountType,
          vehicle,
          wallet_balance: Number(wallet) || 0,
        },
        editingId
      );
      setModalOpen(false);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to save customer.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          {(['all', 'Individual', 'Fleet Corporate'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setTypeFilter(tab)}
              className={`px-3 py-1.5 rounded font-label text-label-sm ${
                typeFilter === tab
                  ? 'bg-dark-surface text-dark-on-surface'
                  : 'bg-light-surface-container text-light-on-surface-variant'
              }`}
            >
              {tab === 'all' ? 'All Accounts' : tab}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-gutter-sm w-full sm:w-auto">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search driver, email, or EV..."
            className="w-full sm:w-64 rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface"
          />
          {canEditCustomers && (
            <button
              type="button"
              onClick={openAdd}
              className="px-gutter-md py-2 rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap shrink-0"
            >
              Add Customer
            </button>
          )}
        </div>
      </section>

      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Customer
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Type
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Vehicle
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Wallet Balance
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Total Consumed
                </th>
                <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-gutter-md py-8 text-center">
                    <p className="font-headline text-title-md text-light-on-surface">
                      No customer accounts match the current filter
                    </p>
                    <div className="mt-3 flex items-center justify-center gap-gutter-sm">
                      {(typeFilter !== 'all' || search) && (
                        <button
                          type="button"
                          onClick={() => {
                            setTypeFilter('all');
                            setSearch('');
                          }}
                          className="px-gutter-md py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low"
                        >
                          Reset Filters
                        </button>
                      )}
                      {canEditCustomers && (
                        <button
                          type="button"
                          onClick={openAdd}
                          className="px-gutter-md py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm"
                        >
                          Add Customer
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((cu) => (
                  <tr key={cu.id} className="hover:bg-light-surface-container-low">
                    <td className="px-gutter-md py-3">
                      <p className="font-label text-label-lg text-light-on-surface">{cu.name}</p>
                      <p className="font-body text-body-md text-light-on-surface-variant">
                        {cu.email} • {cu.phone}
                      </p>
                    </td>
                    <td className="px-gutter-md py-3">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-label-sm">
                        {cu.account_type}
                      </span>
                    </td>
                    <td className="px-gutter-md py-3 font-body text-body-md text-light-on-surface">
                      {cu.vehicle}
                    </td>
                    <td className="px-gutter-md py-3 font-headline text-title-md text-light-secondary tabular-nums">
                      {formatCurrency(cu.wallet_balance)}
                    </td>
                    <td className="px-gutter-md py-3 font-mono text-mono-md text-light-on-surface tabular-nums">
                      {cu.total_kwh.toFixed(1)} kWh
                    </td>
                    <td className="px-gutter-md py-3">
                      <div className="flex items-center gap-gutter-xs">
                        {canEditCustomers && (
                          <button
                            type="button"
                            onClick={() => openEdit(cu)}
                            aria-label={`Edit ${cu.name}`}
                            className="p-1.5 rounded border border-light-outline-variant text-light-on-surface-variant hover:bg-light-surface-container"
                          >
                            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                              edit
                            </span>
                          </button>
                        )}
                        {canDeleteCustomers && (
                          <button
                            type="button"
                            onClick={() => void onDeleteCustomer(cu.id)}
                            aria-label={`Delete ${cu.name}`}
                            className="p-1.5 rounded border border-light-outline-variant text-light-error hover:bg-light-error-container"
                          >
                            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                              delete
                            </span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-dark-surface-container-lowest/80 flex items-center justify-center p-gutter-md"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg max-w-md w-full p-gutter-lg flex flex-col gap-gutter-md shadow-lg">
            <div className="flex items-center justify-between">
              <h3 className="font-headline text-title-lg text-light-on-surface">
                {editingId ? 'Edit Customer' : 'Add Customer'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
            <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-gutter-md">
              {modalError && (
                <div
                  role="alert"
                  className="rounded border border-light-error bg-light-error-container text-light-on-error-container px-3 py-2 font-body text-body-md"
                >
                  {modalError}
                </div>
              )}
              <div>
                <label className="block font-label text-label-sm text-light-on-surface mb-1">
                  Full Name or Fleet Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface"
                />
              </div>
              <div className="grid grid-cols-2 gap-gutter-md">
                <div>
                  <label className="block font-label text-label-sm text-light-on-surface mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface"
                  />
                </div>
                <div>
                  <label className="block font-label text-label-sm text-light-on-surface mb-1">
                    Phone
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-gutter-md">
                <div>
                  <label className="block font-label text-label-sm text-light-on-surface mb-1">
                    Account Type
                  </label>
                  <select
                    value={accountType}
                    onChange={(e) => setAccountType(e.target.value)}
                    className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface"
                  >
                    <option value="Individual">Individual</option>
                    <option value="Fleet Corporate">Fleet Corporate</option>
                  </select>
                </div>
                <div>
                  <label className="block font-label text-label-sm text-light-on-surface mb-1">
                    Wallet Balance ({CURRENCY_CONFIG.symbol} {CURRENCY_CONFIG.code})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={wallet}
                    onChange={(e) => setWallet(e.target.value)}
                    className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block font-label text-label-sm text-light-on-surface mb-1">
                  Vehicle Model
                </label>
                <input
                  type="text"
                  required
                  value={vehicle}
                  onChange={(e) => setVehicle(e.target.value)}
                  placeholder="Tesla Model Y"
                  className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface"
                />
              </div>
              <div className="flex items-center justify-end gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-gutter-md py-2 rounded border border-light-outline-variant font-label text-label-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-gutter-md py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
