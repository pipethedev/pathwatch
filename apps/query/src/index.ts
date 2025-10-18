import { AdapterFactory, QueryFilters } from "@pathwatch/adapters";
import { Elysia, t } from "elysia";
import { Client } from "pg";

const DATABASE_URL = process.env.DATABASE_URL!;

if (!DATABASE_URL) {
  console.error("Missing DATABASE_URL environment variable");
  process.exit(1);
}

const db = new Client({
  connectionString: DATABASE_URL,
});

await db.connect();

const adapter = AdapterFactory.createFromEnv();
await adapter.initialize();

const isHealthy = await adapter.healthCheck();
if (!isHealthy) {
  console.error("Data source adapter health check failed");
  process.exit(1);
}

console.log("✅ Data source adapter initialized successfully");

async function verifyApiKey(token: string) {
  const res = await db.query(
    "SELECT org_id, project_id FROM api_keys WHERE token = $1",
    [token]
  );

  if (res.rows.length === 0) return null;
  return res.rows[0];
}

export const authenticateApiKey = new Elysia().macro({
  authenticate: {
    async resolve({ set, request }) {
      const authHeader = request.headers.get("authorization");

      if (!authHeader || !authHeader.startsWith("Bearer ")) {
        set.status = 401;
        throw new Error("Unauthorized");
      }

      const token = authHeader.split(" ")[1];
      const apiKey = await verifyApiKey(token);

      if (!apiKey) {
        set.status = 401;
        throw new Error("Unauthorized");
      }

      return {
        org_id: apiKey.org_id,
        project_id: apiKey.project_id,
      };
    },
  },
});

function buildFilters(
  org_id: string,
  project_id: string,
  query: any
): QueryFilters {
  const now = new Date();
  const defaultStart = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  return {
    org_id,
    project_id,
    time_range: {
      start: query.start_date ? new Date(query.start_date) : defaultStart,
      end: query.end_date ? new Date(query.end_date) : now,
    },
    path: query.path,
    method: query.method,
    status_code: query.status,
  };
}

const app = new Elysia()
  .use(authenticateApiKey)
  .get(
    "/",
    ({ org_id, project_id }) => {
      return { org_id, project_id };
    },
    {
      authenticate: true,
    }
  )
  .get(
    "/health",
    async () => {
      const adapterHealthy = await adapter.healthCheck();
      return {
        status: adapterHealthy ? "healthy" : "unhealthy",
        adapter: adapterHealthy,
      };
    }
  )
  .get(
    "/analytics/total-requests",
    async ({ org_id, project_id, query }) => {
      try {
        const filters = buildFilters(org_id, project_id, query);
        const result = await adapter.query.getTotalRequests(filters);
        return { data: result };
      } catch (error) {
        return {
          error: error instanceof Error ? error.message : "Unknown error",
        };
      }
    },
    {
      authenticate: true,
      query: t.Object({
        start_date: t.Optional(t.String()),
        end_date: t.Optional(t.String()),
      }),
    }
  )
  .get(
    "/analytics/error-rate",
    async ({ org_id, project_id, query }) => {
      try {
        const filters = buildFilters(org_id, project_id, query);
        const result = await adapter.query.getErrorRate(filters);
        return { data: result };
      } catch (error) {
        return {
          error: error instanceof Error ? error.message : "Unknown error",
        };
      }
    },
    {
      authenticate: true,
      query: t.Object({
        start_date: t.Optional(t.String()),
        end_date: t.Optional(t.String()),
      }),
    }
  )
  .get(
    "/analytics/avg-latency",
    async ({ org_id, project_id, query }) => {
      try {
        const filters = buildFilters(org_id, project_id, query);
        const result = await adapter.query.getAvgLatency(filters);
        return { data: result };
      } catch (error) {
        return {
          error: error instanceof Error ? error.message : "Unknown error",
        };
      }
    },
    {
      authenticate: true,
      query: t.Object({
        start_date: t.Optional(t.String()),
        end_date: t.Optional(t.String()),
      }),
    }
  )
  .get(
    "/analytics/top-paths",
    async ({ org_id, project_id, query }) => {
      try {
        const filters = buildFilters(org_id, project_id, query);
        const result = await adapter.query.getTopPaths(
          filters,
          query.limit || 10
        );
        return { data: result };
      } catch (error) {
        return {
          error: error instanceof Error ? error.message : "Unknown error",
        };
      }
    },
    {
      authenticate: true,
      query: t.Object({
        start_date: t.Optional(t.String()),
        end_date: t.Optional(t.String()),
        limit: t.Optional(t.Number({ minimum: 1, maximum: 100 })),
      }),
    }
  )
  .get(
    "/analytics/requests-over-time",
    async ({ org_id, project_id, query }) => {
      try {
        const filters = buildFilters(org_id, project_id, query);
        const result = await adapter.query.getRequestsOverTime(
          filters,
          query.interval || "1h"
        );
        return { data: result };
      } catch (error) {
        return {
          error: error instanceof Error ? error.message : "Unknown error",
        };
      }
    },
    {
      authenticate: true,
      query: t.Object({
        start_date: t.Optional(t.String()),
        end_date: t.Optional(t.String()),
        interval: t.Optional(
          t.Union([
            t.Literal("1m"),
            t.Literal("5m"),
            t.Literal("15m"),
            t.Literal("1h"),
            t.Literal("1d"),
            t.Literal("1w"),
          ])
        ),
      }),
    }
  )
  .get(
    "/analytics/request-counts-by-period",
    async ({ org_id, project_id, query }) => {
      try {
        const filters = buildFilters(org_id, project_id, query);
        const result = await adapter.query.getRequestCountsByPeriod(
          filters,
          (query.period as any) || "day"
        );
        return { data: result };
      } catch (error) {
        return {
          error: error instanceof Error ? error.message : "Unknown error",
        };
      }
    },
    {
      authenticate: true,
      query: t.Object({
        start_date: t.Optional(t.String()),
        end_date: t.Optional(t.String()),
        period: t.Optional(
          t.Union([
            t.Literal("hour"),
            t.Literal("day"),
            t.Literal("week"),
            t.Literal("month"),
          ])
        ),
      }),
    }
  )
  .get(
    "/requests",
    async ({ org_id, project_id, query }) => {
      try {
        const filters = buildFilters(org_id, project_id, query);
        const result = await adapter.query.getIngestions(
          filters,
          query.limit || 100,
          query.offset || 0
        );
        return { data: result };
      } catch (error) {
        return {
          error: error instanceof Error ? error.message : "Unknown error",
        };
      }
    },
    {
      authenticate: true,
      query: t.Object({
        method: t.Optional(t.String()),
        status: t.Optional(t.Number()),
        path: t.Optional(t.String()),
        start_date: t.Optional(t.String()),
        end_date: t.Optional(t.String()),
        limit: t.Optional(t.Number({ minimum: 1, maximum: 1000 })),
        offset: t.Optional(t.Number({ minimum: 0 })),
      }),
    }
  )
  .listen(8000);

console.log(
  `🦊 PathWatch Query Service is running at ${app.server?.hostname}:${app.server?.port}`
);

process.on("SIGINT", async () => {
  console.log("\n🛑 Shutting down gracefully...");
  await adapter.close();
  await db.end();
  process.exit(0);
});

process.on("SIGTERM", async () => {
  console.log("\n🛑 Shutting down gracefully...");
  await adapter.close();
  await db.end();
  process.exit(0);
});
