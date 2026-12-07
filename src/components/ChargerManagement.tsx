import React, { useState } from 'react';
import { formatRatePerKwh, formatTariffLabel } from '../config/currency';
import type { Charger, ChargerProtocol, ChargerStatus, UserRole } from '../types/ev';

interface ChargerManagementProps {
  chargers: Charger[];
  selectedChargerId: string;
  userRole?: UserRole;
  onSelectCharger: (chargerId: string) => void;
  onToggleRelay: (chargerId: string) => void;
  onSaveCharger: (entry: Charger, editingId: string | null) => Promise<void>;
  onDeleteCharger: (chargerId: string) => void;
  modalOpen: boolean;
  editingChargerId: string | null;
  onOpenAddModal: () => void;
  onOpenEditModal: (chargerId: string) => void;
  onCloseModal: () => void;
}

type FilterOption = 'all' | ChargerStatus;

export const ChargerManagement: React.FC<ChargerManagementProps> = ({
  chargers,
  selectedChargerId,
  userRole = 'Super Admin',
  onSelectCharger,
  onToggleRelay,
  onSaveCharger,
  onDeleteCharger,
  modalOpen,
  editingChargerId,
  onOpenAddModal,
  onOpenEditModal,
  onCloseModal,
}) => {
  const canEditChargers = userRole === 'Super Admin' || userRole === 'Station Admin';
  const canDeleteChargers = userRole === 'Super Admin';
  const canOperateRelay = userRole !== 'Customer';
  const [activeFilter, setActiveFilter] = useState<FilterOption>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Modal form state synced on open via key or helper
  const editingCharger = editingChargerId
    ? chargers.find((c) => c.id === editingChargerId) ?? null
    : null;

  const [formId, setFormId] = useState('');
  const [formLocation, setFormLocation] = useState('');
  const [formMaxKw, setFormMaxKw] = useState('150');
  const [formProtocol, setFormProtocol] = useState<ChargerProtocol>('OCPP 2.0.1');
  const [formStatus, setFormStatus] = useState<ChargerStatus>('Available');
  const [modalError, setModalError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const syncFormForOpen = (target: Charger | null) => {
    setModalError(null);
    if (target) {
      setFormId(target.id);
      setFormLocation(target.location);
      setFormMaxKw(String(target.maxKw));
      setFormProtocol(target.protocol);
      setFormStatus(target.status);
    } else {
      setFormId('');
      setFormLocation('');
      setFormMaxKw('150');
      setFormProtocol('OCPP 2.0.1');
      setFormStatus('Available');
    }
  };

  const handleOpenAdd = () => {
    syncFormForOpen(null);
    onOpenAddModal();
  };

  const handleOpenEdit = (charger: Charger) => {
    syncFormForOpen(charger);
    onOpenEditModal(charger.id);
  };

  // Ensure form initializes when modalOpen becomes true from header button
  React.useEffect(() => {
    if (modalOpen) {
      syncFormForOpen(editingCharger);
    }
  }, [modalOpen, editingChargerId]);

  const totalCount = chargers.length;
  const availableCount = chargers.filter((c) => c.status === 'Available').length;
  const chargingCount = chargers.filter((c) => c.status === 'Charging').length;
  const offlineCount = chargers.filter((c) => c.status === 'Offline').length;

  const filteredChargers = chargers.filter((c) => {
    if (activeFilter !== 'all' && c.status !== activeFilter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (q && !c.id.toLowerCase().includes(q) && !c.location.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  const inspectedCharger =
    chargers.find((c) => c.id === selectedChargerId) ?? chargers[0] ?? null;

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = formId.trim();
    const location = formLocation.trim();
    if (!id || !location) {
      setModalError('Charger ID and location are required.');
      return;
    }
    const maxKw = Math.max(7, Math.min(350, parseInt(formMaxKw, 10) || 50));
    const currentKw =
      formStatus === 'Charging' ? Math.round(maxKw * 0.75 * 10) / 10 : 0.0;

    const entry: Charger = {
      id,
      location,
      connector: maxKw >= 50 ? 'CCS2 DC Fast' : 'Type 2 AC',
      protocol: formProtocol,
      firmware: formProtocol === 'ESP32-MQTT' ? 'v1.9.3-esp' : 'v2.4.1',
      heartbeat: formStatus === 'Offline' ? 'Offline' : 'Just now',
      status: formStatus,
      currentKw,
      maxKw,
      sessionInfo:
        formStatus === 'Charging'
          ? 'Simulated • 0.0 kWh'
          : formStatus === 'Available'
            ? 'Idle • Ready'
            : 'No link',
      voltage: formStatus === 'Offline' ? '0.0 V' : maxKw >= 50 ? '400.0 V' : '240.0 V',
      current: formStatus === 'Charging' ? '180.0 A' : '0.0 A',
      temp: formStatus === 'Charging' ? '34.0 °C' : '24.0 °C',
      tariff: maxKw >= 50 ? formatRatePerKwh(0.38) : formatRatePerKwh(0.24),
      history: editingCharger?.history ?? [
        {
          id: `evt-${Date.now()}`,
          title: `Provisioned ${id} (${formProtocol})`,
          detail: `Configured at ${location} • Max ${maxKw} kW`,
          timestamp: 'Just now',
        },
      ],
    };

    try {
      setSaving(true);
      setModalError(null);
      await onSaveCharger(entry, editingChargerId);
      onCloseModal();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to save charger.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {/* Summary Counters */}
      <section
        aria-label="Charger Fleet Summary"
        className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md items-stretch"
      >
        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-col justify-between gap-gutter-xs">
          <span className="font-label text-label-lg text-light-on-surface-variant">
            Total Chargers
          </span>
          <p className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface tabular-nums">
            {totalCount}
          </p>
        </article>
        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-col justify-between gap-gutter-xs">
          <span className="font-label text-label-lg text-light-on-surface-variant">
            Available
          </span>
          <p className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-primary tabular-nums">
            {availableCount}
          </p>
        </article>
        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-col justify-between gap-gutter-xs">
          <span className="font-label text-label-lg text-light-on-surface-variant">
            Active Charging
          </span>
          <p className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-secondary tabular-nums">
            {chargingCount}
          </p>
        </article>
        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-col justify-between gap-gutter-xs">
          <span className="font-label text-label-lg text-light-on-surface-variant">
            Offline / Fault
          </span>
          <p className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-error tabular-nums">
            {offlineCount}
          </p>
        </article>
      </section>

      {/* Filter & Search Bar */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          {(
            [
              { value: 'all', label: 'All Units' },
              { value: 'Charging', label: 'Charging' },
              { value: 'Available', label: 'Available' },
              { value: 'Offline', label: 'Offline' },
            ] as const
          ).map((tab) => {
            const isSelected = activeFilter === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                onClick={() => setActiveFilter(tab.value)}
                className={`px-3 py-1.5 rounded font-label text-label-sm transition-colors duration-150 whitespace-nowrap ${
                  isSelected
                    ? 'bg-dark-surface text-dark-on-surface'
                    : 'bg-light-surface-container text-light-on-surface-variant hover:bg-light-surface-container-high'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="w-full sm:w-72">
          <label htmlFor="search-chargers" className="sr-only">
            Search by Charger ID or Location
          </label>
          <input
            id="search-chargers"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search ID or station..."
            className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface focus:outline-none focus:ring-2 focus:ring-electric-blue"
          />
        </div>
      </section>

      {/* Chargers Inventory & Power Monitoring Table */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
        <div className="p-gutter-md border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
          <div>
            <h2 className="font-headline text-title-lg text-light-on-surface">
              Station &amp; Charger Inventory
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Live power output monitoring and simulated relay controls
            </p>
          </div>
          <span className="font-mono text-mono-md text-light-on-surface-variant">
            OCPP 2.0.1 + ESP32 MQTT
          </span>
        </div>

        {filteredChargers.length === 0 ? (
          <div className="p-gutter-xl text-center flex flex-col items-center gap-gutter-sm">
            <span className="material-symbols-outlined text-4xl text-light-outline" aria-hidden="true">
              ev_station
            </span>
            <p className="font-headline text-title-md text-light-on-surface">
              No chargers match the current filter
            </p>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Clear your search filter or add a new OCPP / ESP32-MQTT charging unit.
            </p>
            <div className="flex items-center gap-gutter-sm pt-gutter-xs">
              {(activeFilter !== 'all' || searchQuery) && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveFilter('all');
                    setSearchQuery('');
                  }}
                  className="px-gutter-md py-2 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low"
                >
                  Reset Filters
                </button>
              )}
              {canEditChargers && (
                <button
                  type="button"
                  onClick={handleOpenAdd}
                  className="px-gutter-md py-2 rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container"
                >
                  Add Charger
                </button>
              )}
            </div>
          </div>
        ) : (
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
                    Location &amp; Connector
                  </th>
                  <th
                    scope="col"
                    className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase"
                  >
                    Protocol &amp; Firmware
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
                    Power &amp; Session
                  </th>
                  <th
                    scope="col"
                    className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant uppercase"
                  >
                    Relay &amp; Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {filteredChargers.map((c) => {
                  const pct =
                    c.maxKw > 0 ? Math.min(100, Math.round((c.currentKw / c.maxKw) * 100)) : 0;
                  const isSelected = inspectedCharger?.id === c.id;
                  return (
                    <tr
                      key={c.id}
                      className={
                        isSelected
                          ? 'bg-light-surface-container-low/70'
                          : 'hover:bg-light-surface-container-low'
                      }
                    >
                      <td className="px-gutter-md py-3 font-mono text-mono-md text-light-on-surface whitespace-nowrap">
                        {c.id}
                      </td>
                      <td className="px-gutter-md py-3">
                        <p className="font-body text-body-md text-light-on-surface">{c.location}</p>
                        <p className="font-label text-label-sm text-light-on-surface-variant">
                          {c.connector} • {formatTariffLabel(c.tariff)}
                        </p>
                      </td>
                      <td className="px-gutter-md py-3">
                        <p className="font-mono text-mono-md text-light-on-surface">
                          {c.protocol}
                        </p>
                        <p className="font-label text-label-sm text-light-on-surface-variant">
                          {c.firmware} • {c.heartbeat}
                        </p>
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
                        <div className="flex flex-col gap-1 w-36">
                          <span className="font-body text-body-md text-light-on-surface tabular-nums">
                            {c.currentKw.toFixed(1)} / {c.maxKw} kW
                          </span>
                          <div className="w-full h-1.5 rounded-full bg-light-surface-container overflow-hidden">
                            <div
                              className="h-1.5 rounded-full bg-emerald-green transition-all duration-150"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="font-label text-label-sm text-light-on-surface-variant">
                            {c.sessionInfo}
                          </span>
                        </div>
                      </td>
                      <td className="px-gutter-md py-3">
                        <div className="flex items-center gap-gutter-xs">
                          {canOperateRelay && (
                            <>
                              {c.status === 'Charging' ? (
                                <button
                                  type="button"
                                  onClick={() => onToggleRelay(c.id)}
                                  className="px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:bg-light-surface-container whitespace-nowrap"
                                >
                                  Stop
                                </button>
                              ) : c.status === 'Available' ? (
                                <button
                                  type="button"
                                  onClick={() => onToggleRelay(c.id)}
                                  className="px-2.5 py-1 rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container whitespace-nowrap"
                                >
                                  Start
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled
                                  className="px-2.5 py-1 rounded bg-light-surface-container border border-light-outline-variant font-label text-label-sm text-light-on-surface-variant cursor-not-allowed whitespace-nowrap"
                                >
                                  Offline
                                </button>
                              )}
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => onSelectCharger(c.id)}
                            aria-label={`Inspect diagnostics and history for ${c.id}`}
                            className="p-1.5 rounded border border-light-outline-variant text-light-on-surface-variant hover:bg-light-surface-container"
                          >
                            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                              history
                            </span>
                          </button>
                          {canEditChargers && (
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(c)}
                              aria-label={`Edit ${c.id}`}
                              className="p-1.5 rounded border border-light-outline-variant text-light-on-surface-variant hover:bg-light-surface-container"
                            >
                              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                                edit
                              </span>
                            </button>
                          )}
                          {canDeleteChargers && (
                            <button
                              type="button"
                              onClick={() => onDeleteCharger(c.id)}
                              aria-label={`Delete ${c.id}`}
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
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Live Sensor Diagnostics & Charger Session History */}
      {inspectedCharger && (
        <section
          id="iot-telemetry"
          className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-lg items-stretch"
        >
          {/* Hardware & Sensor Diagnostics (1 col, Dark Navy) */}
          <article className="h-full bg-dark-surface text-dark-on-surface border border-dark-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-md">
            <div className="flex items-center justify-between gap-gutter-sm border-b border-dark-outline-variant pb-gutter-sm">
              <div>
                <h2 className="font-headline text-title-md text-dark-on-surface">
                  Sensor Diagnostics
                </h2>
                <p className="font-mono text-mono-md text-dark-secondary">
                  {inspectedCharger.id} • {inspectedCharger.protocol}
                </p>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-dark-surface-container-high text-dark-on-surface-variant font-label text-label-sm whitespace-nowrap">
                Simulated
              </span>
            </div>

            <div className="grid grid-cols-2 gap-gutter-md">
              <div className="p-3 rounded bg-dark-surface-container-low border border-dark-outline-variant">
                <p className="font-label text-label-sm text-dark-on-surface-variant">Bus Voltage</p>
                <p className="font-mono text-title-md text-dark-on-surface tabular-nums">
                  {inspectedCharger.voltage}
                </p>
              </div>
              <div className="p-3 rounded bg-dark-surface-container-low border border-dark-outline-variant">
                <p className="font-label text-label-sm text-dark-on-surface-variant">
                  Output Current
                </p>
                <p className="font-mono text-title-md text-dark-on-surface tabular-nums">
                  {inspectedCharger.current}
                </p>
              </div>
              <div className="p-3 rounded bg-dark-surface-container-low border border-dark-outline-variant">
                <p className="font-label text-label-sm text-dark-on-surface-variant">
                  Connector Temp
                </p>
                <p className="font-mono text-title-md text-dark-secondary tabular-nums">
                  {inspectedCharger.temp}
                </p>
              </div>
              <div className="p-3 rounded bg-dark-surface-container-low border border-dark-outline-variant">
                <p className="font-label text-label-sm text-dark-on-surface-variant">
                  Relay Contactor
                </p>
                <p className="font-mono text-title-md text-dark-on-surface">
                  {inspectedCharger.status === 'Charging'
                    ? 'Closed'
                    : inspectedCharger.status === 'Available'
                      ? 'Open'
                      : 'Fault / Offline'}
                </p>
              </div>
            </div>

            <div className="pt-gutter-sm border-t border-dark-outline-variant flex items-center justify-between gap-gutter-sm">
              <span className="font-mono text-mono-md text-dark-on-surface-variant">
                Heartbeat: {inspectedCharger.heartbeat}
              </span>
              <span className="font-mono text-mono-md text-dark-secondary tabular-nums">
                {formatTariffLabel(inspectedCharger.tariff)}
              </span>
            </div>
          </article>

          {/* Charger Session & Telemetry History (2 cols) */}
          <article className="h-full lg:col-span-2 bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden flex flex-col">
            <div className="p-gutter-md border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
              <div>
                <h2 className="font-headline text-title-lg text-light-on-surface">
                  Charger History — {inspectedCharger.id}
                </h2>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  Recent sessions, AI load caps, and relay events
                </p>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-label-sm whitespace-nowrap">
                Simulated Log
              </span>
            </div>
            <div className="divide-y divide-light-outline-variant flex-1">
              {inspectedCharger.history.length === 0 ? (
                <div className="p-gutter-md font-body text-body-md text-light-on-surface-variant">
                  No telemetry events logged for {inspectedCharger.id} yet.
                </div>
              ) : (
                inspectedCharger.history.map((evt) => (
                  <div
                    key={evt.id}
                    className="p-gutter-md flex flex-wrap items-center justify-between gap-gutter-md"
                  >
                    <div>
                      <p className="font-label text-label-lg text-light-on-surface">{evt.title}</p>
                      <p className="font-body text-body-md text-light-on-surface-variant">
                        {evt.detail}
                      </p>
                    </div>
                    <span className="font-mono text-mono-md text-light-on-surface-variant tabular-nums">
                      {evt.timestamp}
                    </span>
                  </div>
                ))
              )}
            </div>
          </article>
        </section>
      )}

      {/* Add / Edit Charger Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-dark-surface-container-lowest/80 flex items-center justify-center p-gutter-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-heading"
        >
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg max-w-md w-full p-gutter-lg flex flex-col gap-gutter-md shadow-lg">
            <div className="flex items-center justify-between">
              <h3 id="modal-heading" className="font-headline text-title-lg text-light-on-surface">
                {editingCharger ? `Edit Charger ${editingCharger.id}` : 'Add New Charger'}
              </h3>
              <button
                type="button"
                onClick={onCloseModal}
                aria-label="Close modal"
                className="p-1 rounded hover:bg-light-surface-container-low text-light-on-surface-variant"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
            <form onSubmit={(e) => void handleFormSubmit(e)} className="flex flex-col gap-gutter-md">
              {modalError && (
                <div
                  role="alert"
                  className="rounded border border-light-error bg-light-error-container text-light-on-error-container px-3 py-2 font-body text-body-md"
                >
                  {modalError}
                </div>
              )}
              <div>
                <label
                  htmlFor="charger-id-input"
                  className="block font-label text-label-sm text-light-on-surface mb-1"
                >
                  Charger ID
                </label>
                <input
                  id="charger-id-input"
                  type="text"
                  required
                  disabled={Boolean(editingCharger)}
                  value={formId}
                  onChange={(e) => setFormId(e.target.value)}
                  placeholder="VE-DC-015"
                  className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md font-mono bg-light-surface disabled:bg-light-surface-container-low disabled:text-light-on-surface-variant focus:outline-none focus:ring-2 focus:ring-electric-blue"
                />
              </div>
              <div>
                <label
                  htmlFor="charger-loc-input"
                  className="block font-label text-label-sm text-light-on-surface mb-1"
                >
                  Station Location &amp; Bay
                </label>
                <input
                  id="charger-loc-input"
                  type="text"
                  required
                  value={formLocation}
                  onChange={(e) => setFormLocation(e.target.value)}
                  placeholder="Downtown Hub • Bay 05"
                  className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface focus:outline-none focus:ring-2 focus:ring-electric-blue"
                />
              </div>
              <div className="grid grid-cols-2 gap-gutter-md">
                <div>
                  <label
                    htmlFor="charger-kw-input"
                    className="block font-label text-label-sm text-light-on-surface mb-1"
                  >
                    Max Power (kW)
                  </label>
                  <input
                    id="charger-kw-input"
                    type="number"
                    min={7}
                    max={350}
                    required
                    value={formMaxKw}
                    onChange={(e) => setFormMaxKw(e.target.value)}
                    className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md tabular-nums bg-light-surface focus:outline-none focus:ring-2 focus:ring-electric-blue"
                  />
                </div>
                <div>
                  <label
                    htmlFor="charger-proto-input"
                    className="block font-label text-label-sm text-light-on-surface mb-1"
                  >
                    Protocol
                  </label>
                  <select
                    id="charger-proto-input"
                    value={formProtocol}
                    onChange={(e) => setFormProtocol(e.target.value as ChargerProtocol)}
                    className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface focus:outline-none focus:ring-2 focus:ring-electric-blue"
                  >
                    <option value="OCPP 2.0.1">OCPP 2.0.1</option>
                    <option value="ESP32-MQTT">ESP32-MQTT</option>
                    <option value="OCPP 1.6J">OCPP 1.6J</option>
                  </select>
                </div>
              </div>
              <div>
                <label
                  htmlFor="charger-status-input"
                  className="block font-label text-label-sm text-light-on-surface mb-1"
                >
                  Initial Status
                </label>
                <select
                  id="charger-status-input"
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value as ChargerStatus)}
                  className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface focus:outline-none focus:ring-2 focus:ring-electric-blue"
                >
                  <option value="Available">Available (Online)</option>
                  <option value="Charging">Charging (Sim)</option>
                  <option value="Offline">Offline</option>
                </select>
              </div>
              <div className="flex items-center justify-end gap-gutter-sm pt-gutter-xs">
                <button
                  type="button"
                  onClick={onCloseModal}
                  className="px-gutter-md py-2 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-gutter-md py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Charger'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
