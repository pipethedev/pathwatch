export interface IngestionEvent {
  org_id: string;
  project_id: string;
  event_id: string;
  timestamp: string;
  method: string;
  path: string;
  status_code: number;
  response_time: number;
  user_agent?: string;
  ip_address?: string;
  request_size?: number;
  response_size?: number;
  error_message?: string;
  metadata?: Record<string, any>;
}

export interface TimeRange {
  start: Date;
  end: Date;
}

export interface QueryFilters {
  org_id: string;
  project_id: string;
  time_range: TimeRange;
  path?: string;
  method?: string;
  status_code?: number;
  min_response_time?: number;
  max_response_time?: number;
}

export interface TotalRequestsResult {
  total_requests: number;
}

export interface ErrorRateResult {
  error_rate: number;
  total_requests: number;
  error_requests: number;
}

export interface AvgLatencyResult {
  avg_latency: number;
}

export interface TopPathsResult {
  path: string;
  request_count: number;
  avg_response_time: number;
}

export interface RequestsOverTimeResult {
  timestamp: string;
  request_count: number;
}

export interface RequestCountsByPeriodResult {
  period: string;
  request_count: number;
}

export interface IngestionsResult {
  org_id: string;
  project_id: string;
  event_id: string;
  timestamp: string;
  method: string;
  path: string;
  status_code: number;
  response_time: number;
  user_agent?: string;
  ip_address?: string;
  request_size?: number;
  response_size?: number;
  error_message?: string;
}

export enum AdapterTypeEnum {
  TINYBIRD = 'tinybird',
  OPENTELEMETRY = 'opentelemetry',
  PROMETHEUS = 'prometheus',
  LOKI = 'loki',
  CUSTOM = 'custom',
}

export interface AdapterConfig {
  type: AdapterTypeEnum;
  [key: string]: any;
}

export interface IngestionResult {
  success: boolean;
  event_id: string;
  error?: string;
}

export interface BatchIngestionResult {
  success: boolean;
  total: number;
  successful: number;
  failed: number;
  errors?: Array<{ event_id: string; error: string }>;
}
