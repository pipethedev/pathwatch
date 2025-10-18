> ⚠️ PathWatch is currently in active development.

# PathWatch

API monitoring and analytics platform built with a modern monorepo architecture.

## 🏗️ Project Structure

This is a monorepo managed with [Turborepo](https://turbo.build/repo) and workspaces:

```
pathwatch/
├── apps/
│   ├── collector/      # Data collection service (Bun + Elysia)
│   ├── console/        # Web dashboard (React + Vite)
│   └── query/          # Query API service (Bun + Elysia)
└── tinybird/           # Analytics data pipeline (Tinybird)
```

## 🚀 Getting Started

### Quick Start with Docker (Recommended)

The fastest way to get PathWatch running:

```bash
docker-compose up -d
```

Access:
- Console: http://localhost:3000
- Collector API: http://localhost:6000
- Query API: http://localhost:8000

See [DOCKER_SETUP.md](DOCKER_SETUP.md) for detailed documentation.

### Local Development Setup

#### Prerequisites

- Node.js >= 18.0.0
- Bun (for collector and query apps)
- PostgreSQL database
- Tinybird account (or another adapter)

#### Installation

Install all dependencies across the monorepo:

```bash
bun install
```

Build the adapters package:

```bash
cd packages/adapters && bun run build
```

### Development

Run all apps in development mode:

```bash
bun run dev
```

Run individual apps:

```bash
bun run collector:dev   # Run collector service
bun run console:dev     # Run web console
bun run query:dev       # Run query service
```

### Building

Build all apps:

```bash
bun run build
```

### Testing

Run tests across all packages:

```bash
bun run test
```

## 📦 Workspaces

### apps/collector

Data collection service that ingests API monitoring data.

### apps/console

Web-based dashboard for visualizing and managing API monitoring data.

### apps/query

Query API service for retrieving and analyzing monitoring data.

### tinybird

Analytics data pipeline configuration and deployment scripts.

## 🛠️ Scripts

- `bun run dev` - Start all apps in development mode
- `bun run build` - Build all apps
- `bun run test` - Run all tests
- `bun run lint` - Lint all packages
- `bun run format` - Format code with Prettier
- `bun run clean` - Clean all build artifacts and node_modules

## 📝 License

Distributed under the terms of the [GNU General Public License v3.0](LICENSE).
