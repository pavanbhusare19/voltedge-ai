import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';

const DEFAULT_DB_PATH = path.resolve(process.cwd(), 'database', 'voltedge.db');
export const DB_PATH = process.env.DATABASE_PATH?.trim()
  ? path.resolve(process.env.DATABASE_PATH.trim())
  : DEFAULT_DB_PATH;
const DB_DIR = path.dirname(DB_PATH);

if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

export const db = new DatabaseSync(DB_PATH);

export function checkpointDatabase(): void {
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  } catch {
    // Ignore if database already closed during shutdown
  }
}

export function initDatabase(): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      mobile_number TEXT NOT NULL DEFAULT '',
      password_hash TEXT,
      google_sub TEXT,
      auth_provider TEXT NOT NULL DEFAULT 'local',
      avatar_url TEXT,
      email_verified INTEGER NOT NULL DEFAULT 0,
      role TEXT NOT NULL DEFAULT 'Customer',
      station_scope TEXT NOT NULL DEFAULT 'Self-Service',
      last_login_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT UNIQUE NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS charging_stations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      region TEXT NOT NULL,
      address TEXT NOT NULL,
      grid_capacity_kw INTEGER NOT NULL,
      status TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chargers (
      id TEXT PRIMARY KEY,
      station_id TEXT NOT NULL,
      location TEXT NOT NULL,
      connector TEXT NOT NULL,
      protocol TEXT NOT NULL,
      firmware TEXT NOT NULL,
      heartbeat TEXT NOT NULL,
      status TEXT NOT NULL,
      current_kw REAL NOT NULL,
      max_kw INTEGER NOT NULL,
      session_info TEXT NOT NULL,
      voltage TEXT NOT NULL,
      current_amp TEXT NOT NULL,
      temp TEXT NOT NULL,
      tariff TEXT NOT NULL,
      source_mode TEXT NOT NULL DEFAULT 'Simulated'
    );

    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      account_type TEXT NOT NULL,
      vehicle TEXT NOT NULL,
      wallet_balance REAL NOT NULL,
      total_kwh REAL NOT NULL,
      status TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS charging_sessions (
      id TEXT PRIMARY KEY,
      charger_id TEXT NOT NULL,
      station_name TEXT NOT NULL,
      customer_id TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      started_at TEXT NOT NULL,
      ended_at TEXT,
      duration_min INTEGER NOT NULL,
      kwh_delivered REAL NOT NULL,
      peak_kw REAL NOT NULL,
      rate_per_kwh REAL NOT NULL,
      total_cost REAL NOT NULL,
      status TEXT NOT NULL,
      telemetry_source TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      session_id TEXT,
      customer_id TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      charger_id TEXT NOT NULL,
      kwh REAL NOT NULL,
      rate REAL NOT NULL,
      amount REAL NOT NULL,
      payment_method TEXT NOT NULL,
      status TEXT NOT NULL,
      timestamp TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS energy_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slot_label TEXT NOT NULL,
      station_id TEXT NOT NULL,
      actual_kwh REAL NOT NULL,
      predicted_kwh REAL NOT NULL,
      optimized_kwh REAL NOT NULL,
      grid_price_usd REAL NOT NULL,
      data_source TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_recommendations (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      summary TEXT NOT NULL,
      target_station TEXT NOT NULL,
      cap_kw INTEGER NOT NULL,
      estimated_savings_daily REAL NOT NULL,
      confidence REAL NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS iot_devices (
      id TEXT PRIMARY KEY,
      charger_id TEXT NOT NULL,
      device_type TEXT NOT NULL,
      protocol TEXT NOT NULL,
      broker_topic TEXT NOT NULL,
      thingsboard_token TEXT NOT NULL,
      rssi_dbm INTEGER NOT NULL,
      latency_ms INTEGER NOT NULL,
      firmware TEXT NOT NULL,
      telemetry_mode TEXT NOT NULL,
      last_payload TEXT NOT NULL,
      last_seen TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tariffs (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      time_window TEXT NOT NULL,
      rate_per_kwh REAL NOT NULL,
      charger_type TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS charger_history (
      id TEXT PRIMARY KEY,
      charger_id TEXT NOT NULL,
      title TEXT NOT NULL,
      detail TEXT NOT NULL,
      timestamp TEXT NOT NULL
    );
  `);

  migrateUsersTable();
  ensureDefaultCurrencySettings();

  const stationCount = db.prepare('SELECT COUNT(*) AS count FROM charging_stations').get() as {
    count: number;
  };
  if (stationCount.count === 0) {
    seedDatabase();
  }
}

function migrateUsersTable(): void {
  const columns = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  const existing = new Set(columns.map((c) => c.name));

  const missingAlterStatements: Array<[string, string]> = [
    ['mobile_number', "ALTER TABLE users ADD COLUMN mobile_number TEXT NOT NULL DEFAULT ''"],
    ['password_hash', 'ALTER TABLE users ADD COLUMN password_hash TEXT'],
    ['google_sub', 'ALTER TABLE users ADD COLUMN google_sub TEXT'],
    ['auth_provider', "ALTER TABLE users ADD COLUMN auth_provider TEXT NOT NULL DEFAULT 'local'"],
    ['avatar_url', 'ALTER TABLE users ADD COLUMN avatar_url TEXT'],
    ['email_verified', 'ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0'],
    ['last_login_at', 'ALTER TABLE users ADD COLUMN last_login_at TEXT'],
  ];

  for (const [col, sql] of missingAlterStatements) {
    if (!existing.has(col)) {
      db.exec(sql);
    }
  }

  db.exec(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub) WHERE google_sub IS NOT NULL'
  );
  db.exec("UPDATE users SET role = 'Super Admin' WHERE role = 'Operations Admin'");
  db.exec("UPDATE users SET role = 'Station Admin' WHERE role = 'Energy Engineer'");
}

function ensureDefaultCurrencySettings(): void {
  const insertIgnore = db.prepare(
    'INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)'
  );
  insertIgnore.run('currency_code', 'USD');
  insertIgnore.run('currency_symbol', '$');
  insertIgnore.run('currency_baseline', 'NATIVE_USD');
}

function seedDatabase(): void {
  const insertUser = db.prepare(
    'INSERT INTO users (id, name, email, mobile_number, role, station_scope, email_verified, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertUser.run('USR-01', 'Elena Vance', 'elena.vance@metrogrid.io', '+1 (415) 555-0101', 'Super Admin', 'All Regions', 1, '2026-01-12T08:00:00Z');
  insertUser.run('USR-02', 'Marcus Thorne', 'm.thorne@pacificcharge.io', '+1 (415) 555-0102', 'Station Admin', 'West Coast Hubs', 1, '2026-02-04T10:30:00Z');
  insertUser.run('USR-03', 'Jordan Blake', 'operator@voltedge.ai', '+1 (415) 555-0103', 'Operator', 'Downtown Hub', 1, '2026-02-15T09:00:00Z');
  insertUser.run('USR-04', 'Sarah Jenkins', 'sarah.jenkins@evdriver.io', '+1 (415) 555-0142', 'Customer', 'Self-Service', 1, '2026-03-01T12:00:00Z');

  const insertStation = db.prepare(
    'INSERT INTO charging_stations (id, name, region, address, grid_capacity_kw, status, latitude, longitude, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  const stations: [string, string, string, string, number, string, number, number, string][] = [
    ['STN-01', 'Downtown Hub', 'Metro Central', '420 Market St, Suite A', 400, 'Operational', 37.7897, -122.4014, '2026-01-15'],
    ['STN-02', 'Tech Park', 'North Corridor', '1800 Innovation Way', 250, 'Operational', 37.4220, -122.0841, '2026-01-20'],
    ['STN-03', 'Westside Mall', 'West District', '950 Promenade Blvd', 300, 'Operational', 37.7749, -122.4494, '2026-02-02'],
    ['STN-04', 'Airport North', 'Transit Zone', '700 Terminal Access Rd', 450, 'Attention', 37.6213, -122.3790, '2026-02-18'],
  ];
  for (const s of stations) insertStation.run(...s);

  const insertCharger = db.prepare(
    `INSERT INTO chargers (
      id, station_id, location, connector, protocol, firmware, heartbeat,
      status, current_kw, max_kw, session_info, voltage, current_amp, temp, tariff, source_mode
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const chargers: [string, string, string, string, string, string, string, string, number, number, string, string, string, string, string, string][] = [
    ['VE-DC-001', 'STN-01', 'Downtown Hub • Bay 01', 'CCS2 DC Fast', 'OCPP 2.0.1', 'v2.4.1', '2s ago', 'Charging', 118.4, 150, 'Sarah J. • 28.4 kWh', '402.8 V', '294.0 A', '38.4 °C', '$0.38 / kWh', 'Simulated'],
    ['VE-DC-002', 'STN-01', 'Downtown Hub • Bay 02', 'CCS2 DC Fast', 'OCPP 2.0.1', 'v2.4.1', '4s ago', 'Charging', 94.0, 150, 'Fleet #12 • 41.0 kWh', '398.2 V', '236.0 A', '36.9 °C', '$0.32 / kWh', 'Simulated'],
    ['VE-AC-014', 'STN-02', 'Tech Park • Bay 06', 'Type 2 AC', 'ESP32-MQTT', 'v1.9.3-esp', '1s ago', 'Available', 0.0, 22, 'Idle • Ready', '239.4 V', '0.0 A', '24.1 °C', '$0.24 / kWh', 'Simulated'],
    ['VE-DC-005', 'STN-03', 'Westside Mall • Bay 01', 'CCS2 + CHAdeMO', 'OCPP 1.6J', 'v2.1.0', '5s ago', 'Charging', 62.5, 100, 'David C. • 19.2 kWh', '391.5 V', '159.6 A', '34.8 °C', '$0.40 / kWh', 'Simulated'],
    ['VE-AC-018', 'STN-02', 'Tech Park • Bay 08', 'Type 2 AC', 'ESP32-MQTT', 'v1.9.3-esp', '3s ago', 'Available', 0.0, 22, 'Idle • Ready', '240.1 V', '0.0 A', '23.8 °C', '$0.24 / kWh', 'Simulated'],
    ['VE-DC-009', 'STN-04', 'Airport North • Bay 03', 'CCS2 DC Fast', 'OCPP 2.0.1', 'v2.4.0', '42m ago', 'Offline', 0.0, 150, 'No link', '0.0 V', '0.0 A', '21.0 °C', '$0.42 / kWh', 'Simulated'],
  ];
  for (const c of chargers) insertCharger.run(...c);

  const insertHistory = db.prepare(
    'INSERT INTO charger_history (id, charger_id, title, detail, timestamp) VALUES (?, ?, ?, ?, ?)'
  );
  insertHistory.run('evt-1', 'VE-DC-001', 'Session #SES-9402 • 42.5 kWh delivered ($16.15)', 'Driver: Sarah Jenkins • Duration: 24m • Peak 121.0 kW', 'Today 18:14');
  insertHistory.run('evt-2', 'VE-DC-001', 'AI Load Cap Applied • 150 kW → 120 kW', 'Triggered by Edge-AI Peak Tariff Optimizer (17:00–20:00)', 'Today 17:00');
  insertHistory.run('evt-3', 'VE-DC-001', 'Session #SES-9388 • 61.2 kWh delivered ($19.58)', 'Driver: MetroGrid Fleet #12 • Duration: 38m • Invoice INV-8841', 'Today 14:22');
  insertHistory.run('evt-4', 'VE-DC-002', 'Session #SES-9405 • Active Fleet Dispatch', 'Driver: MetroGrid Fleet #12 • Target SoC 85% • 94.0 kW steady', 'Today 18:30');
  insertHistory.run('evt-5', 'VE-AC-014', 'Session #SES-9391 Completed • 18.6 kWh ($4.46)', 'ESP32 relay opened cleanly after vehicle charge complete signal', 'Today 15:48');
  insertHistory.run('evt-6', 'VE-DC-005', 'Session #SES-9401 • Retail Fast Charge', 'Driver: David Chen • Tapered at 72% SoC to 62.5 kW', 'Today 18:10');
  insertHistory.run('evt-7', 'VE-AC-018', 'Firmware Self-Check Passed', 'ESP32-SIM edge telemetry calibration within 0.2% tolerance', 'Today 12:15');
  insertHistory.run('evt-8', 'VE-DC-009', 'Heartbeat Timeout Alert', 'OCPP WebSocket connection dropped; cooling fan check queued', 'Today 17:40');

  const insertCustomer = db.prepare(
    'INSERT INTO customers (id, name, email, phone, account_type, vehicle, wallet_balance, total_kwh, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertCustomer.run('CUS-101', 'Sarah Jenkins', 'sarah.jenkins@evdriver.io', '+1 (415) 555-0142', 'Individual', 'Rivian R1S', 142.80, 418.5, 'Active');
  insertCustomer.run('CUS-102', 'MetroGrid Fleet #12', 'dispatch@metrogrid.io', '+1 (415) 555-0198', 'Fleet Corporate', 'Ford E-Transit', 2450.00, 3890.2, 'Active');
  insertCustomer.run('CUS-103', 'David Chen', 'dchen@pacificmail.com', '+1 (650) 555-0171', 'Individual', 'Hyundai Ioniq 5', 86.50, 214.0, 'Active');
  insertCustomer.run('CUS-104', 'Priya Nair', 'priya.nair@cloudops.co', '+1 (408) 555-0115', 'Individual', 'Polestar 2', 115.25, 305.6, 'Active');

  const insertSession = db.prepare(
    `INSERT INTO charging_sessions (
      id, charger_id, station_name, customer_id, customer_name, started_at, ended_at,
      duration_min, kwh_delivered, peak_kw, rate_per_kwh, total_cost, status, telemetry_source
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertSession.run('SES-9405', 'VE-DC-002', 'Downtown Hub', 'CUS-102', 'MetroGrid Fleet #12', 'Today 18:04', null, 38, 41.0, 94.0, 0.32, 13.12, 'Active', 'Simulated');
  insertSession.run('SES-9404', 'VE-DC-001', 'Downtown Hub', 'CUS-101', 'Sarah Jenkins', 'Today 18:18', null, 24, 28.4, 118.4, 0.38, 10.79, 'Active', 'Simulated');
  insertSession.run('SES-9403', 'VE-DC-005', 'Westside Mall', 'CUS-103', 'David Chen', 'Today 18:10', null, 32, 19.2, 62.5, 0.40, 7.68, 'Active', 'Simulated');
  insertSession.run('SES-9402', 'VE-DC-001', 'Downtown Hub', 'CUS-101', 'Sarah Jenkins', 'Today 17:40', 'Today 18:14', 24, 42.5, 121.0, 0.38, 16.15, 'Completed', 'Simulated');
  insertSession.run('SES-9388', 'VE-DC-002', 'Downtown Hub', 'CUS-102', 'MetroGrid Fleet #12', 'Today 13:44', 'Today 14:22', 38, 118.0, 140.2, 0.32, 37.76, 'Completed', 'Simulated');

  const insertTx = db.prepare(
    'INSERT INTO transactions (id, session_id, customer_id, customer_name, charger_id, kwh, rate, amount, payment_method, status, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertTx.run('INV-8842', 'SES-9402', 'CUS-101', 'Sarah Jenkins', 'VE-DC-001', 42.5, 0.38, 16.15, 'Wallet Auto-Pay', 'Settled', 'Today 18:14');
  insertTx.run('INV-8841', 'SES-9388', 'CUS-102', 'MetroGrid Fleet #12', 'VE-DC-002', 118.0, 0.32, 37.76, 'Fleet Invoice Net-15', 'Settled', 'Today 17:45');
  insertTx.run('INV-8840', 'SES-9385', 'CUS-103', 'David Chen', 'VE-DC-005', 28.4, 0.40, 11.36, 'Card •••• 4242', 'Settled', 'Today 16:30');
  insertTx.run('INV-8839', 'SES-9350', 'CUS-104', 'Priya Nair', 'VE-DC-009', 54.2, 0.38, 20.60, 'Wallet Auto-Pay', 'Settled', 'Today 11:05');

  const insertEnergy = db.prepare(
    'INSERT INTO energy_records (slot_label, station_id, actual_kwh, predicted_kwh, optimized_kwh, grid_price_usd, data_source) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  const energySlots: [string, string, number, number, number, number, string][] = [
    ['00:00', 'STN-01', 420, 440, 410, 0.14, 'Simulated Telemetry'],
    ['04:00', 'STN-01', 310, 330, 300, 0.12, 'Simulated Telemetry'],
    ['08:00', 'STN-01', 890, 920, 840, 0.22, 'Simulated Telemetry'],
    ['12:00', 'STN-01', 1140, 1180, 1020, 0.28, 'Simulated Telemetry'],
    ['16:00', 'STN-01', 1380, 1410, 1150, 0.39, 'AI Forecast'],
    ['20:00', 'STN-01', 960, 990, 890, 0.34, 'AI Forecast'],
  ];
  for (const row of energySlots) insertEnergy.run(...row);

  const insertRec = db.prepare(
    'INSERT INTO ai_recommendations (id, title, category, summary, target_station, cap_kw, estimated_savings_daily, confidence, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertRec.run(
    'REC-01',
    'AI Load Optimization Recommendation',
    'Peak Shaving',
    'Peak grid tariff window detected (17:00–20:00). Shifting 4 fleet chargers at Downtown Hub to 80 kW cap saves an estimated $184.50/day.',
    'Downtown Hub',
    80,
    184.50,
    0.94,
    'Pending',
    'Today 16:50'
  );
  insertRec.run(
    'REC-02',
    'Off-Peak Fleet Pre-Conditioning',
    'Schedule Optimization',
    'Shifting MetroGrid Fleet #12 overnight replenishment to 01:00–05:00 lowers blended tariff from $0.32 to $0.18/kWh.',
    'Tech Park',
    22,
    92.40,
    0.91,
    'Pending',
    'Today 15:15'
  );
  insertRec.run(
    'REC-03',
    'Rectifier Thermal Anomaly Alert',
    'Anomaly Detection',
    'VE-DC-009 exhibited 18% fan-draw spike prior to OCPP heartbeat drop at Airport North. Recommend inspection before re-enabling.',
    'Airport North',
    0,
    45.00,
    0.89,
    'Open',
    'Today 17:42'
  );

  const insertIot = db.prepare(
    `INSERT INTO iot_devices (
      id, charger_id, device_type, protocol, broker_topic, thingsboard_token,
      rssi_dbm, latency_ms, firmware, telemetry_mode, last_payload, last_seen
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertIot.run('IOT-01', 'VE-DC-001', 'OCPP Edge Gateway', 'OCPP 2.0.1', 'ocpp/VE-DC-001/MeterValues', 'tb_sim_ve_dc_001', -48, 38, 'v2.4.1', 'Simulated', '{"power_kw":118.4,"voltage_v":402.8,"current_a":294.0,"soc":64}', '18:42:10');
  insertIot.run('IOT-02', 'VE-AC-014', 'ESP32-S3 Relay Node', 'ESP32-MQTT', 'voltedge/esp32/VE-AC-014/telemetry', 'tb_sim_ve_ac_014', -54, 42, 'v1.9.3-esp', 'Simulated', '{"relay":"OPEN","v_rms":239.4,"temp_c":24.1,"rssi":-54}', '18:42:08');
  insertIot.run('IOT-03', 'VE-DC-002', 'OCPP Edge Gateway', 'OCPP 2.0.1', 'ocpp/VE-DC-002/MeterValues', 'tb_sim_ve_dc_002', -51, 41, 'v2.4.1', 'Simulated', '{"power_kw":94.0,"voltage_v":398.2,"current_a":236.0,"soc":71}', '18:42:05');
  insertIot.run('IOT-04', 'VE-AC-018', 'ESP32-S3 Relay Node', 'ESP32-MQTT', 'voltedge/esp32/VE-AC-018/telemetry', 'tb_sim_ve_ac_018', -57, 45, 'v1.9.3-esp', 'Simulated', '{"relay":"OPEN","v_rms":240.1,"temp_c":23.8,"rssi":-57}', '18:42:03');
  insertIot.run('IOT-05', 'VE-DC-009', 'OCPP Edge Gateway', 'OCPP 2.0.1', 'ocpp/VE-DC-009/Heartbeat', 'tb_sim_ve_dc_009', -89, 0, 'v2.4.0', 'Simulated', '{"status":"TIMEOUT","last_seen":"42m ago","retry_in_s":30}', '18:41:59');

  const insertTariff = db.prepare(
    'INSERT INTO tariffs (id, name, time_window, rate_per_kwh, charger_type, active) VALUES (?, ?, ?, ?, ?, ?)'
  );
  insertTariff.run('TRF-PEAK-DC', 'Commercial DC Peak', '17:00 – 21:00', 0.42, 'CCS2 DC Fast', 1);
  insertTariff.run('TRF-STD-DC', 'Standard Daytime DC', '07:00 – 17:00', 0.38, 'CCS2 DC Fast', 1);
  insertTariff.run('TRF-FLEET', 'MetroGrid Fleet Contract', 'All Hours (Contract)', 0.32, 'Fleet Priority Bays', 1);
  insertTariff.run('TRF-AC-WORK', 'Tech Park Workplace AC', '00:00 – 24:00', 0.24, 'Type 2 AC', 1);

  const insertSetting = db.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?)');
  insertSetting.run('mqtt_broker_url', 'mqtt://localhost:1883');
  insertSetting.run('thingsboard_host', 'https://thingsboard.cloud');
  insertSetting.run('telemetry_mode', 'Simulated Hardware Mode');
  insertSetting.run('site_transformer_cap_kw', '400');
  insertSetting.run('peak_window', '17:00–20:00');
  insertSetting.run('ai_auto_balance', 'true');
  insertSetting.run('operator_org', 'VoltEdge Energy Network');
}
