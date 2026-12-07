export type ActivePage =
  | 'landing'
  | 'dashboard'
  | 'stations'
  | 'chargers'
  | 'sessions'
  | 'ai-optimizer'
  | 'energy'
  | 'customers'
  | 'tariffs'
  | 'transactions'
  | 'iot'
  | 'reports'
  | 'settings';

export type ChargerStatus = 'Charging' | 'Available' | 'Offline';
export type ChargerProtocol = 'OCPP 2.0.1' | 'ESP32-MQTT' | 'OCPP 1.6J';

export interface ChargerHistoryEvent {
  id: string;
  charger_id?: string;
  title: string;
  detail: string;
  timestamp: string;
}

export interface Charger {
  id: string;
  stationId?: string;
  location: string;
  connector: string;
  protocol: ChargerProtocol;
  firmware: string;
  heartbeat: string;
  status: ChargerStatus;
  currentKw: number;
  maxKw: number;
  sessionInfo: string;
  voltage: string;
  current: string;
  temp: string;
  tariff: string;
  sourceMode?: string;
  history: ChargerHistoryEvent[];
}

export interface ChargingStation {
  id: string;
  name: string;
  region: string;
  address: string;
  grid_capacity_kw: number;
  status: string;
  latitude: number;
  longitude: number;
  created_at: string;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string;
  account_type: string;
  vehicle: string;
  wallet_balance: number;
  total_kwh: number;
  status: string;
}

export interface ChargingSession {
  id: string;
  charger_id: string;
  station_name: string;
  customer_id: string;
  customer_name: string;
  started_at: string;
  ended_at: string | null;
  duration_min: number;
  kwh_delivered: number;
  peak_kw: number;
  rate_per_kwh: number;
  total_cost: number;
  status: string;
  telemetry_source: string;
}

export interface Transaction {
  id: string;
  session_id?: string | null;
  customer_id?: string;
  customer: string;
  kwh: number;
  rate: number;
  amount: number;
  chargerId: string;
  paymentMethod?: string;
  status?: string;
  timestamp: string;
}

export interface TariffPlan {
  id: string;
  name: string;
  window: string;
  ratePerKwh: number;
  chargerType: string;
  active: boolean;
}

export interface TelemetryEvent {
  id: string;
  chargerId: string;
  protocol: ChargerProtocol;
  topic: string;
  payload: string;
  latencyMs: number;
  timestamp: string;
}

export interface IotDevice {
  id: string;
  charger_id: string;
  device_type: string;
  protocol: ChargerProtocol;
  broker_topic: string;
  thingsboard_token: string;
  rssi_dbm: number;
  latency_ms: number;
  firmware: string;
  telemetry_mode: string;
  last_payload: string;
  last_seen: string;
}

export interface AiRecommendation {
  id: string;
  title: string;
  category: string;
  summary: string;
  target_station: string;
  cap_kw: number;
  estimated_savings_daily: number;
  confidence: number;
  status: string;
  created_at: string;
}

export interface ForecastPoint {
  hourLabel: string;
  actualKwh: number;
  predictedPeakKwh: number;
  optimizedTargetKwh: number;
  sourceTag: 'Simulated Telemetry' | 'AI Forecast';
}

export interface LoadAllocationItem {
  chargerId: string;
  location: string;
  status: string;
  currentKw: number;
  maxKw: number;
  allocatedCapKw: number;
  shavedKw: number;
}

export interface AiForecastResult {
  modelName: string;
  rSquared: number;
  inferenceMs: number;
  peakWindow: string;
  transformerCapKw: number;
  totalDrawKw: number;
  projectedDailySavingsUsd: number;
  anomalyDetected: boolean;
  anomalyNote: string;
  series: ForecastPoint[];
  allocations: LoadAllocationItem[];
}

export interface EnergyRecord {
  id: number;
  slot_label: string;
  station_id: string;
  actual_kwh: number;
  predicted_kwh: number;
  optimized_kwh: number;
  grid_price_usd: number;
  data_source: string;
}

export interface ReportsSummary {
  totalStations: number;
  totalChargers: number;
  totalSessionsRecorded: number;
  settledRevenueUsd: number;
  totalEnergyKwh: number;
  peakDemandSavingsPct: number;
  uptimePct: number;
}

export type UserRole = 'Super Admin' | 'Station Admin' | 'Operator' | 'Customer';
export type AuthMode = 'env' | 'claimed' | 'unclaimed';
export type AuthViewMode = 'login' | 'register' | 'forgot' | 'reset';

export interface AuthOperator {
  id?: string;
  name: string;
  email?: string;
  role: UserRole;
  avatarUrl?: string | null;
}

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  mobileNumber: string;
  role: UserRole;
  stationScope: string;
  authProvider: string;
  avatarUrl: string | null;
  emailVerified: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AuthStatus {
  configured: boolean;
  mode: AuthMode;
  authenticated: boolean;
  token?: string;
  googleClientId?: string;
  googleConfigured?: boolean;
  emailConfigured?: boolean;
  currency?: {
    code: string;
    symbol: string;
    locale: string;
    decimals: number;
    storageBaseline: string;
  };
  operator: AuthOperator | null;
}

export interface AuthSessionResponse {
  token: string;
  expiresAt: string;
  user?: UserAccount;
  operator: AuthOperator;
}

export interface BackupMetadata {
  filename: string;
  sizeBytes: number;
  createdAt: string;
}

