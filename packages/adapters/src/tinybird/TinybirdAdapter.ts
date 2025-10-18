import axios, { AxiosInstance } from 'axios';
import {
  BaseDataSourceAdapter,
  IngestionAdapter,
  QueryAdapter,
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
} from '../base';

export interface TinybirdConfig {
  token: string;
  baseUrl?: string;
  datasourceName?: string;
  timeout?: number;
}

interface TinybirdResponse<T = any> {
  data: T[];
  meta: Array<{ name: string; type: string }>;
  rows: number;
  statistics: {
    elapsed: number;
    rows_read: number;
    bytes_read: number;
  };
}

export class TinybirdAdapter extends BaseDataSourceAdapter {
  private config: Required<TinybirdConfig>;
  private client: AxiosInstance;
  private datasourceUrl: string;

  constructor(config: TinybirdConfig) {
    super();
    this.config = {
      baseUrl: config.baseUrl || 'https://api.europe-west2.gcp.tinybird.co',
      datasourceName: config.datasourceName || 'ingestions',
      timeout: config.timeout || 30000,
      token: config.token,
    };

    this.client = axios.create({
      baseURL: this.config.baseUrl,
      timeout: this.config.timeout,
      headers: {
        Authorization: `Bearer ${this.config.token}`,
      },
    });

    this.datasourceUrl = `/v0/events?name=${this.config.datasourceName}`;
    this.ingest = new TinybirdIngestionAdapter(this.client, this.datasourceUrl);
    this.query = new TinybirdQueryAdapter(this.client);
  }

  async initialize(): Promise<void> {
    try {
      const healthCheck = await this.healthCheck();
      if (!healthCheck) {
        throw new Error('Tinybird health check failed');
      }
      this.initialized = true;
    } catch (error) {
      throw new Error(
        `Failed to initialize Tinybird adapter: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
    }
  }

  async healthCheck(): Promise<boolean> {
    try {
      await this.client.get('/v0/pipes');
      return true;
    } catch (error) {
      console.error('Tinybird health check failed:', error);
      return false;
    }
  }

  async close(): Promise<void> {
    this.initialized = false;
  }

  ingest: IngestionAdapter;
  query: QueryAdapter;
}

class TinybirdIngestionAdapter implements IngestionAdapter {
  constructor(
    private client: AxiosInstance,
    private datasourceUrl: string
  ) {}

  async single(event: IngestionEvent): Promise<IngestionResult> {
    try {
      const tinybirdEvent = this.mapToTinybirdSchema(event);
      await this.client.post(this.datasourceUrl, tinybirdEvent);

      return {
        success: true,
        event_id: event.event_id,
      };
    } catch (error) {
      const errorMessage = axios.isAxiosError(error)
        ? error.response?.data?.error || error.message
        : 'Unknown error';

      return {
        success: false,
        event_id: event.event_id,
        error: errorMessage,
      };
    }
  }

  async batch(events: IngestionEvent[]): Promise<BatchIngestionResult> {
    const results = await Promise.allSettled(
      events.map((event) => this.single(event))
    );

    const successful = results.filter(
      (r) => r.status === 'fulfilled' && r.value.success
    ).length;

    const failed = results.length - successful;

    const errors = results
      .map((r, idx) => {
        if (r.status === 'rejected') {
          return { event_id: events[idx].event_id, error: r.reason };
        }
        if (r.status === 'fulfilled' && !r.value.success) {
          return { event_id: r.value.event_id, error: r.value.error || 'Unknown error' };
        }
        return null;
      })
      .filter((e): e is { event_id: string; error: string } => e !== null);

    return {
      success: failed === 0,
      total: events.length,
      successful,
      failed,
      errors: errors.length > 0 ? errors : undefined,
    };
  }

  private mapToTinybirdSchema(event: IngestionEvent): any {
    return {
      id: event.event_id,
      timestamp: event.timestamp,
      org_id: event.org_id,
      project_id: event.project_id,
      method: event.method,
      path: event.path,
      status: event.status_code,
      latency_ms: event.response_time,
      req_size: event.request_size || 0,
      res_size: event.response_size || 0,
      ip: event.ip_address || null,
      user_agent: event.user_agent || null,
      url: null,
      host: null,
      body: event.error_message || null,
    };
  }
}

class TinybirdQueryAdapter implements QueryAdapter {
  constructor(private client: AxiosInstance) {}

  async getTotalRequests(filters: QueryFilters): Promise<TotalRequestsResult> {
    const response = await this.queryPipe<{ total_requests: number }>(
      'total_requests',
      this.buildQueryParams(filters)
    );

    return {
      total_requests: response.data[0]?.total_requests || 0,
    };
  }

  async getErrorRate(filters: QueryFilters): Promise<ErrorRateResult> {
    const response = await this.queryPipe<{
      error_rate: number;
      total_requests: number;
      error_requests: number;
    }>('error_rate', this.buildQueryParams(filters));

    const data = response.data[0] || {
      error_rate: 0,
      total_requests: 0,
      error_requests: 0,
    };

    return {
      error_rate: data.error_rate,
      total_requests: data.total_requests,
      error_requests: data.error_requests,
    };
  }

  async getAvgLatency(filters: QueryFilters): Promise<AvgLatencyResult> {
    const response = await this.queryPipe<{ avg_latency: number }>(
      'avg_latency',
      this.buildQueryParams(filters)
    );

    return {
      avg_latency: response.data[0]?.avg_latency || 0,
    };
  }

  async getTopPaths(
    filters: QueryFilters,
    limit: number = 10
  ): Promise<TopPathsResult[]> {
    const response = await this.queryPipe<TopPathsResult>(
      'top_paths',
      {
        ...this.buildQueryParams(filters),
        limit: limit.toString(),
      }
    );

    return response.data;
  }

  async getRequestsOverTime(
    filters: QueryFilters,
    interval: string = '1h'
  ): Promise<RequestsOverTimeResult[]> {
    const response = await this.queryPipe<RequestsOverTimeResult>(
      'requests_over_time',
      {
        ...this.buildQueryParams(filters),
        interval,
      }
    );

    return response.data;
  }

  async getRequestCountsByPeriod(
    filters: QueryFilters,
    period: 'hour' | 'day' | 'week' | 'month'
  ): Promise<RequestCountsByPeriodResult[]> {
    const response = await this.queryPipe<RequestCountsByPeriodResult>(
      'request_counts_by_period',
      {
        ...this.buildQueryParams(filters),
        period,
      }
    );

    return response.data;
  }

  async getIngestions(
    filters: QueryFilters,
    limit: number = 100,
    offset: number = 0
  ): Promise<IngestionsResult[]> {
    const response = await this.queryPipe<IngestionsResult>(
      'ingestions_endpoint',
      {
        ...this.buildQueryParams(filters),
        limit: limit.toString(),
        offset: offset.toString(),
      }
    );

    return response.data;
  }

  private async queryPipe<T = any>(
    pipeName: string,
    params: Record<string, string> = {}
  ): Promise<TinybirdResponse<T>> {
    try {
      const response = await this.client.get<TinybirdResponse<T>>(
        `/v0/pipes/${pipeName}.json`,
        { params }
      );

      return response.data;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        throw new Error(
          `Tinybird query error: ${error.response?.data?.error || error.message}`
        );
      }
      throw error;
    }
  }

  private buildQueryParams(filters: QueryFilters): Record<string, string> {
    const params: Record<string, string> = {
      org_id: filters.org_id,
      project_id: filters.project_id,
      start_date: filters.time_range.start.toISOString(),
      end_date: filters.time_range.end.toISOString(),
    };

    if (filters.path) params.path = filters.path;
    if (filters.method) params.method = filters.method;
    if (filters.status_code) params.status_code = filters.status_code.toString();
    if (filters.min_response_time)
      params.min_response_time = filters.min_response_time.toString();
    if (filters.max_response_time)
      params.max_response_time = filters.max_response_time.toString();

    return params;
  }
}

export default TinybirdAdapter;
