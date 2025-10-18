/**
 * OpenTelemetry adapter implementation using official OTEL SDK
 *
 * This adapter provides integration with OpenTelemetry backends (Prometheus, Loki, etc.)
 * It uses the official @opentelemetry packages for OTLP protocol support.
 */

import { SeverityNumber } from '@opentelemetry/api-logs';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { Resource } from '@opentelemetry/resources';
import { BatchLogRecordProcessor, LoggerProvider } from '@opentelemetry/sdk-logs';
import { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } from '@opentelemetry/semantic-conventions';
import axios, { AxiosInstance } from 'axios';
import {
  AvgLatencyResult,
  BaseDataSourceAdapter,
  BatchIngestionResult,
  ErrorRateResult,
  IngestionAdapter,
  IngestionEvent,
  IngestionResult,
  IngestionsResult,
  QueryAdapter,
  QueryFilters,
  RequestCountsByPeriodResult,
  RequestsOverTimeResult,
  TopPathsResult,
  TotalRequestsResult,
} from '../base';

export interface OpenTelemetryConfig {
  otlpEndpoint: string;
  prometheusEndpoint?: string;
  lokiEndpoint?: string;
  headers?: Record<string, string>;
  serviceName?: string;
  serviceVersion?: string;
  timeout?: number;
}

export class OpenTelemetryAdapter extends BaseDataSourceAdapter {
  private config: Required<OpenTelemetryConfig>;
  private loggerProvider?: LoggerProvider;
  private prometheusClient?: AxiosInstance;
  private lokiClient?: AxiosInstance;

  constructor(config: OpenTelemetryConfig) {
    super();
    this.config = {
      otlpEndpoint: config.otlpEndpoint,
      prometheusEndpoint: config.prometheusEndpoint || '',
      lokiEndpoint: config.lokiEndpoint || '',
      headers: config.headers || {},
      serviceName: config.serviceName || 'pathwatch',
      serviceVersion: config.serviceVersion || '1.0.0',
      timeout: config.timeout || 30000,
    };

    if (this.config.prometheusEndpoint) {
      this.prometheusClient = axios.create({
        baseURL: this.config.prometheusEndpoint,
        timeout: this.config.timeout,
        headers: this.config.headers,
      });
    }

    if (this.config.lokiEndpoint) {
      this.lokiClient = axios.create({
        baseURL: this.config.lokiEndpoint,
        timeout: this.config.timeout,
        headers: this.config.headers,
      });
    }

    this.ingest = new OpenTelemetryIngestionAdapter(
      this.loggerProvider,
      this.config.serviceName
    );
    this.query = new OpenTelemetryQueryAdapter(this.prometheusClient, this.lokiClient);
  }

  async initialize(): Promise<void> {
    try {
      const logExporter = new OTLPLogExporter({
        url: `${this.config.otlpEndpoint}/v1/logs`,
        headers: this.config.headers,
      });

      const resource = new Resource({
        [ATTR_SERVICE_NAME]: this.config.serviceName,
        [ATTR_SERVICE_VERSION]: this.config.serviceVersion,
      });

      this.loggerProvider = new LoggerProvider({ resource });

      this.loggerProvider.addLogRecordProcessor(
        new BatchLogRecordProcessor(logExporter, {
          maxQueueSize: 2048,
          maxExportBatchSize: 512,
          scheduledDelayMillis: 5000,
        })
      );

      this.ingest = new OpenTelemetryIngestionAdapter(
        this.loggerProvider,
        this.config.serviceName
      );

      const healthCheck = await this.healthCheck();
      if (!healthCheck) {
        console.warn('OpenTelemetry health check failed, but continuing...');
      }

      this.initialized = true;
    } catch (error) {
      throw new Error(
        `Failed to initialize OpenTelemetry adapter: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
    }
  }

  async healthCheck(): Promise<boolean> {
    try {
      await axios.head(this.config.otlpEndpoint, {
        timeout: 5000,
        validateStatus: (status) => status < 500,
      });
      return true;
    } catch (error) {
      console.error('OpenTelemetry health check failed:', error);
      return false;
    }
  }

  async close(): Promise<void> {
    if (this.loggerProvider) {
      await this.loggerProvider.shutdown();
    }
    this.initialized = false;
  }

  ingest: IngestionAdapter;
  query: QueryAdapter;
}

class OpenTelemetryIngestionAdapter implements IngestionAdapter {
  private logger: any;

  constructor(
    private loggerProvider: LoggerProvider | undefined,
    private serviceName: string
  ) {
    if (loggerProvider) {
      this.logger = loggerProvider.getLogger('pathwatch-ingestion', '1.0.0');
    }
  }

  async single(event: IngestionEvent): Promise<IngestionResult> {
    try {
      if (!this.logger) {
        throw new Error('Logger not initialized');
      }

      this.logger.emit({
        severityNumber: this.getSeverityNumber(event.status_code),
        severityText: this.getSeverityText(event.status_code),
        body: `${event.method} ${event.path} - ${event.status_code} (${event.response_time}ms)`,
        attributes: {
          'org.id': event.org_id,
          'project.id': event.project_id,
          'event.id': event.event_id,
          'http.method': event.method,
          'http.route': event.path,
          'http.status_code': event.status_code,
          'http.response_time_ms': event.response_time,
          ...(event.user_agent && { 'http.user_agent': event.user_agent }),
          ...(event.ip_address && { 'client.address': event.ip_address }),
          ...(event.request_size && { 'http.request.body.size': event.request_size }),
          ...(event.response_size && { 'http.response.body.size': event.response_size }),
          ...(event.error_message && { 'error.message': event.error_message }),
        },
        timestamp: Date.parse(event.timestamp),
      });

      return {
        success: true,
        event_id: event.event_id,
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';

      return {
        success: false,
        event_id: event.event_id,
        error: errorMessage,
      };
    }
  }

  async batch(events: IngestionEvent[]): Promise<BatchIngestionResult> {
    try {
      if (!this.logger) {
        throw new Error('Logger not initialized');
      }

      for (const event of events) {
        await this.single(event);
      }

      if (this.loggerProvider) {
        await this.loggerProvider.forceFlush();
      }

      return {
        success: true,
        total: events.length,
        successful: events.length,
        failed: 0,
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';

      return {
        success: false,
        total: events.length,
        successful: 0,
        failed: events.length,
        errors: events.map((e) => ({ event_id: e.event_id, error: errorMessage })),
      };
    }
  }

  private getSeverityNumber(statusCode: number): SeverityNumber {
    if (statusCode >= 500) return SeverityNumber.ERROR;
    if (statusCode >= 400) return SeverityNumber.WARN;
    return SeverityNumber.INFO;
  }

  private getSeverityText(statusCode: number): string {
    if (statusCode >= 500) return 'ERROR';
    if (statusCode >= 400) return 'WARN';
    return 'INFO';
  }
}

class OpenTelemetryQueryAdapter implements QueryAdapter {
  constructor(
    private prometheusClient?: AxiosInstance,
    private lokiClient?: AxiosInstance
  ) {}

  async getTotalRequests(filters: QueryFilters): Promise<TotalRequestsResult> {
    if (!this.prometheusClient) {
      throw new Error('Prometheus endpoint not configured');
    }

    const query = `count(pathwatch_requests{org_id="${filters.org_id}",project_id="${filters.project_id}"})`;
    const result = await this.queryPrometheus(query, filters);

    return {
      total_requests: Number(result?.value?.[1] || 0),
    };
  }

  async getErrorRate(filters: QueryFilters): Promise<ErrorRateResult> {
    if (!this.prometheusClient) {
      throw new Error('Prometheus endpoint not configured');
    }

    const totalQuery = `count(pathwatch_requests{org_id="${filters.org_id}",project_id="${filters.project_id}"})`;
    const errorQuery = `count(pathwatch_requests{org_id="${filters.org_id}",project_id="${filters.project_id}",status_code>=400})`;

    const [totalResult, errorResult] = await Promise.all([
      this.queryPrometheus(totalQuery, filters),
      this.queryPrometheus(errorQuery, filters),
    ]);

    const total = Number(totalResult?.value?.[1] || 0);
    const errors = Number(errorResult?.value?.[1] || 0);

    return {
      error_rate: total > 0 ? (errors / total) * 100 : 0,
      total_requests: total,
      error_requests: errors,
    };
  }

  async getAvgLatency(filters: QueryFilters): Promise<AvgLatencyResult> {
    if (!this.prometheusClient) {
      throw new Error('Prometheus endpoint not configured');
    }

    const query = `avg(pathwatch_response_time{org_id="${filters.org_id}",project_id="${filters.project_id}"})`;
    const result = await this.queryPrometheus(query, filters);

    return {
      avg_latency: Number(result?.value?.[1] || 0),
    };
  }

  async getTopPaths(filters: QueryFilters, limit: number = 10): Promise<TopPathsResult[]> {
    if (!this.prometheusClient) {
      throw new Error('Prometheus endpoint not configured');
    }

    const query = `topk(${limit}, count by (path) (pathwatch_requests{org_id="${filters.org_id}",project_id="${filters.project_id}"}))`;
    const results = await this.queryPrometheus(query, filters);

    return Array.isArray(results)
      ? results.map((r: any) => ({
          path: r.metric.path,
          request_count: Number(r.value[1]),
          avg_response_time: 0,
        }))
      : [];
  }

  async getRequestsOverTime(
    filters: QueryFilters,
    interval: string = '1h'
  ): Promise<RequestsOverTimeResult[]> {
    if (!this.prometheusClient) {
      throw new Error('Prometheus endpoint not configured');
    }

    const query = `count_over_time(pathwatch_requests{org_id="${filters.org_id}",project_id="${filters.project_id}"}[${interval}])`;
    const results = await this.queryPrometheusRange(query, filters);

    return Array.isArray(results)
      ? results.map((r: any) => ({
          timestamp: new Date(r[0] * 1000).toISOString(),
          request_count: Number(r[1]),
        }))
      : [];
  }

  async getRequestCountsByPeriod(
    _filters: QueryFilters,
    _period: 'hour' | 'day' | 'week' | 'month'
  ): Promise<RequestCountsByPeriodResult[]> {
    // This would use range queries and time bucketing
    // Simplified implementation for demonstration
    return [];
  }

  async getIngestions(
    filters: QueryFilters,
    limit: number = 100,
    _offset: number = 0
  ): Promise<IngestionsResult[]> {
    if (!this.lokiClient) {
      throw new Error('Loki endpoint not configured');
    }

    // Use LogQL to query raw logs
    const query = `{service_name="pathwatch",org_id="${filters.org_id}",project_id="${filters.project_id}"}`;
    const results = await this.queryLoki(query, filters, limit);

    return results;
  }

  private async queryPrometheus(query: string, filters: QueryFilters): Promise<any> {
    if (!this.prometheusClient) return null;

    try {
      const response = await this.prometheusClient.get('/api/v1/query', {
        params: {
          query,
          time: filters.time_range.end.toISOString(),
        },
      });

      return response.data?.data?.result?.[0];
    } catch (error) {
      console.error('Prometheus query error:', error);
      throw error;
    }
  }

  private async queryPrometheusRange(query: string, filters: QueryFilters): Promise<any[]> {
    if (!this.prometheusClient) return [];

    try {
      const response = await this.prometheusClient.get('/api/v1/query_range', {
        params: {
          query,
          start: filters.time_range.start.toISOString(),
          end: filters.time_range.end.toISOString(),
          step: '1h',
        },
      });

      return response.data?.data?.result?.[0]?.values || [];
    } catch (error) {
      console.error('Prometheus range query error:', error);
      throw error;
    }
  }

  private async queryLoki(
    query: string,
    filters: QueryFilters,
    limit: number
  ): Promise<IngestionsResult[]> {
    if (!this.lokiClient) return [];

    try {
      const response = await this.lokiClient.get('/loki/api/v1/query_range', {
        params: {
          query,
          start: filters.time_range.start.getTime() * 1000000,
          end: filters.time_range.end.getTime() * 1000000,
          limit,
        },
      });

      const streams = response.data?.data?.result || [];
      const results: IngestionsResult[] = [];

      for (const stream of streams) {
        for (const [timestamp] of stream.values) {
          results.push({
            org_id: filters.org_id,
            project_id: filters.project_id,
            event_id: '',
            timestamp: new Date(Number(timestamp) / 1000000).toISOString(),
            method: '',
            path: '',
            status_code: 0,
            response_time: 0, 
          });
        }
      }

      return results;
    } catch (error) {
      console.error('Loki query error:', error);
      throw error;
    }
  }
}

export default OpenTelemetryAdapter;
