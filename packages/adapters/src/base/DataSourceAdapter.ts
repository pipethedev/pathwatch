import {
  IngestionEvent,
  IngestionResult,
  BatchIngestionResult,
  QueryFilters,
  TotalRequestsResult,
  ErrorRateResult,
  AvgLatencyResult,
  TopPathsResult,
  RequestsOverTimeResult,
  RequestCountsByPeriodResult,
  IngestionsResult,
} from './types';

export interface DataSourceAdapter {
  initialize(): Promise<void>;
  healthCheck(): Promise<boolean>;
  close(): Promise<void>;
  ingest: IngestionAdapter;
  query: QueryAdapter;
}

export interface IngestionAdapter {
  single(event: IngestionEvent): Promise<IngestionResult>;
  batch(events: IngestionEvent[]): Promise<BatchIngestionResult>;
}

export interface QueryAdapter {
  getTotalRequests(filters: QueryFilters): Promise<TotalRequestsResult>;
  getErrorRate(filters: QueryFilters): Promise<ErrorRateResult>;
  getAvgLatency(filters: QueryFilters): Promise<AvgLatencyResult>;
  getTopPaths(filters: QueryFilters, limit?: number): Promise<TopPathsResult[]>;
  getRequestsOverTime(
    filters: QueryFilters,
    interval?: string
  ): Promise<RequestsOverTimeResult[]>;
  getRequestCountsByPeriod(
    filters: QueryFilters,
    period: 'hour' | 'day' | 'week' | 'month'
  ): Promise<RequestCountsByPeriodResult[]>;
  getIngestions(
    filters: QueryFilters,
    limit?: number,
    offset?: number
  ): Promise<IngestionsResult[]>;
}

export abstract class BaseDataSourceAdapter implements DataSourceAdapter {
  protected initialized = false;

  abstract initialize(): Promise<void>;
  abstract healthCheck(): Promise<boolean>;
  abstract close(): Promise<void>;
  abstract ingest: IngestionAdapter;
  abstract query: QueryAdapter;

  protected ensureInitialized(): void {
    if (!this.initialized) {
      throw new Error('Adapter not initialized. Call initialize() first.');
    }
  }
}
