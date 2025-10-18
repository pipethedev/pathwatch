import { AdapterFactory, IngestionEvent } from "@pathwatch/adapters";
import { Elysia } from "elysia";
import { Client } from "pg";
import { z } from "zod";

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

console.log("Data source adapter initialized successfully");

const EventSchema = z.object({
  api_key: z.string(),
  method: z.string(),
  path: z.string(),
  url: z.string().optional(),
  host: z.string().optional(),
  status: z.number(),
  latency_ms: z.number(),
  req_size: z.number(),
  res_size: z.number(),
  ip: z.string().optional(),
  user_agent: z.string().optional(),
  body: z.any().optional(),
});

const app = new Elysia();

app
  .post("/ingest", async ({ body, set }) => {
    try {
      const parsed = z.array(EventSchema).parse(body);
      const apiKey = parsed[0].api_key;

      const project = await db.query(
        `SELECT id, org_id, log_full_url FROM projects WHERE api_key = $1`,
        [apiKey],
      );

      if (!project.rows.length) {
        set.status = 403;
        return { success: false, error: "Invalid API key" };
      }

      const { id: project_id, org_id, log_full_url } = project.rows[0];

      const events: IngestionEvent[] = parsed.map((e) => ({
        event_id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        org_id: String(org_id),
        project_id: String(project_id),
        method: String(e.method),
        path: String(e.path),
        status_code: Number(Math.round(e.status)),
        response_time: Number(Math.round(e.latency_ms)),
        request_size: Number(Math.round(e.req_size)),
        response_size: Number(Math.round(e.res_size)),
        ip_address: e.ip ? String(e.ip) : undefined,
        user_agent: e.user_agent ? String(e.user_agent) : undefined,
        error_message: e.body
          ? typeof e.body === "string"
            ? e.body
            : JSON.stringify(e.body)
          : undefined,
        metadata: {
          url: log_full_url && e.url ? String(e.url) : null,
          host: e.host ? String(e.host) : null,
        },
      }));

      const result = await adapter.ingest.batch(events);

      if (!result.success) {
        console.error("Ingestion errors:", result.errors);
        set.status = 500;
        return {
          success: false,
          error: "Partial ingestion failure",
          details: {
            total: result.total,
            successful: result.successful,
            failed: result.failed,
          },
        };
      }

      return {
        success: true,
        count: result.successful,
      };
    } catch (err: any) {
      console.error("Ingest error", err);
      set.status = 400;
      return { success: false, error: err.message };
    }
  })
  .get("/health", async () => {
    const adapterHealthy = await adapter.healthCheck();
    return {
      status: adapterHealthy ? "healthy" : "unhealthy",
      adapter: adapterHealthy,
    };
  })
  .get("/", () => "PathWatch Collector Service");

app.listen(6000, () => {
  console.log(
    `🦊 PathWatch Collector is running at ${app.server?.hostname}:${app.server?.port}`,
  );
});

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
