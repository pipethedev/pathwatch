import { DataSourceAdapter } from '../base';
import { TinybirdAdapter, TinybirdConfig } from '../tinybird';
import { OpenTelemetryAdapter, OpenTelemetryConfig } from '../opentelemetry';

export enum AdapterType {
  TINYBIRD = 'tinybird',
  OPENTELEMETRY = 'opentelemetry',
  PROMETHEUS = 'prometheus',
  LOKI = 'loki',
}

export type AdapterConfiguration =
  | { type: AdapterType.TINYBIRD; config: TinybirdConfig }
  | { type: AdapterType.OPENTELEMETRY; config: OpenTelemetryConfig }
  | { type: AdapterType.PROMETHEUS; config: OpenTelemetryConfig }
  | { type: AdapterType.LOKI; config: OpenTelemetryConfig };

export class AdapterFactory {
  static create(configuration: AdapterConfiguration): DataSourceAdapter {
    switch (configuration.type) {
      case AdapterType.TINYBIRD:
        return new TinybirdAdapter(configuration.config);

      case AdapterType.OPENTELEMETRY:
      case AdapterType.PROMETHEUS:
      case AdapterType.LOKI:
        return new OpenTelemetryAdapter(configuration.config);

      default:
        throw new Error(`Unsupported adapter type: ${(configuration as any).type}`);
    }
  }

  static createFromEnv(): DataSourceAdapter {
    const adapterTypeStr = process.env.PATHWATCH_ADAPTER_TYPE || 'tinybird';
    const adapterType = adapterTypeStr as AdapterType;

    switch (adapterType) {
      case AdapterType.TINYBIRD:
        return AdapterFactory.create({
          type: AdapterType.TINYBIRD,
          config: {
            token: process.env.TINYBIRD_TOKEN!,
            baseUrl: process.env.TINYBIRD_BASE_URL,
            datasourceName: process.env.TINYBIRD_DATASOURCE_NAME,
          },
        });

      case AdapterType.OPENTELEMETRY:
        return AdapterFactory.create({
          type: AdapterType.OPENTELEMETRY,
          config: {
            otlpEndpoint: process.env.OTLP_ENDPOINT!,
            prometheusEndpoint: process.env.PROMETHEUS_ENDPOINT,
            lokiEndpoint: process.env.LOKI_ENDPOINT,
            headers: process.env.OTLP_API_KEY
              ? { Authorization: `Bearer ${process.env.OTLP_API_KEY}` }
              : undefined,
          },
        });

      case AdapterType.PROMETHEUS:
        return AdapterFactory.create({
          type: AdapterType.PROMETHEUS,
          config: {
            otlpEndpoint: process.env.PROMETHEUS_OTLP_ENDPOINT || process.env.PROMETHEUS_ENDPOINT!,
            prometheusEndpoint: process.env.PROMETHEUS_ENDPOINT!,
            headers: process.env.PROMETHEUS_API_KEY
              ? { Authorization: `Bearer ${process.env.PROMETHEUS_API_KEY}` }
              : undefined,
          },
        });

      case AdapterType.LOKI:
        return AdapterFactory.create({
          type: AdapterType.LOKI,
          config: {
            otlpEndpoint: process.env.LOKI_OTLP_ENDPOINT || process.env.LOKI_ENDPOINT!,
            lokiEndpoint: process.env.LOKI_ENDPOINT!,
            headers: process.env.LOKI_API_KEY
              ? { Authorization: `Bearer ${process.env.LOKI_API_KEY}` }
              : undefined,
          },
        });

      default:
        throw new Error(`Unsupported adapter type from env: ${adapterType}`);
    }
  }

  static validate(configuration: AdapterConfiguration): boolean {
    switch (configuration.type) {
      case AdapterType.TINYBIRD:
        return !!configuration.config.token;

      case AdapterType.OPENTELEMETRY:
      case AdapterType.PROMETHEUS:
      case AdapterType.LOKI:
        return !!configuration.config.otlpEndpoint;

      default:
        return false;
    }
  }
}

export default AdapterFactory;
