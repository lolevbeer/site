# Lolev Beer

[![CI](https://github.com/lolevbeer/site/actions/workflows/ci.yml/badge.svg)](https://github.com/lolevbeer/site/actions/workflows/ci.yml)
[![Vercel](https://img.shields.io/github/deployments/lolevbeer/site/Production?label=vercel&logo=vercel)](https://lolev.beer)
[![health](https://img.shields.io/website?url=https%3A%2F%2Flolev.beer%2Fapi%2Fhealth&up_message=ok&down_message=unhealthy&label=health)](https://lolev.beer/api/health)

Website and taproom menu boards for [Lolev Beer](https://lolev.beer).
Built with Next.js, Payload CMS, and MongoDB.

## Local setup

Requires Node.js `^24.22.3 || >=26.13.1`, pnpm 11, and MongoDB.

```sh
pnpm install
cp .env.example .env
```

Set `PAYLOAD_SECRET` in `.env`. Change `DATABASE_URI` if MongoDB isn’t running locally.

Run `pnpm dev`, then open [localhost:3000](http://localhost:3000).
Create your first user at [/admin](http://localhost:3000/admin).

## Commands

```sh
pnpm type-check          # TypeScript
pnpm lint                # ESLint
pnpm test                # Vitest
pnpm build && pnpm start # Build and serve
```

## Deployment

Vercel production builds run migrations before building. Rolling back a deployment
doesn’t undo migrations. See the [deployment runbook](docs/operations/production-deploy.md).

## Reference

- [Admin and taproom operations](docs/site-reference.md)
- [Slack bot](docs/site-reference.md#slack-bot)
- [Single sign-on](docs/sso-for-other-apps.md)
- [Connect a Payload MCP client](docs/sso-for-other-apps.md#payload-mcp)
- [Distributor CSV import](public/distributor-csv-import.md)
- [Live menu boards](docs/operations/ably-kiosk-realtime.md)
