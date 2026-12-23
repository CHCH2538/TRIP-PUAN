# Architecture conventions

Every agent follows this page. If the code and this page disagree, fix one of them in the same PR.
Terms come from GLOSSARY.md. Decisions are in docs/adr/. Ticket order is in docs/product/build-order.md.

## Stack

- Next.js App Router on Vercel. Server Components are the default.
- Appwrite (auth, TablesDB, storage) is called only from the server, with the API key.
- LINE Login runs on our server (ADR 0002).
- The LINE bot webhook, PromptPay QR and Slip checking (ADR 0001) are server-side integrations.

## Folder layout

    src/
      app/                         Routes only: pages, layouts, route handlers, Server Actions
        (public)/sign-in/          Pages that need no session
        (app)/                     Signed-in pages
          (my-trips)/page.tsx      My Trips, with its own loading.tsx (a route group, so the
                                   skeleton never shows for the other signed-in pages)
          trips/new/               Create a Trip
          trips/[tripId]/...       One Trip's screens
          **/_components/          Pieces used by one route subtree only (private folder)
          **/actions.ts            Server Actions for that route
        auth/line/*/route.ts       Browser redirect flows (LINE Login)
        api/<area>/route.ts        Machine endpoints: health, line/webhook
      components/tp/               Design system. Import from "@/components/tp" only.
      components/ui/               shadcn primitives. Only components/tp imports these.
      domain/                      Pure rules: money, Collections, Balance, Settlement,
                                   PromptPay payload, trip theme, stickers
      server/                      Secrets and IO. Every file starts with import "server-only",
                                   except small pure files the proxy needs (auth/cookies.ts,
                                   auth/public-paths.ts)
        env.ts                     One zod schema per integration, read lazily with parseEnv
        appwrite.ts                Admin and session clients
        auth/                      LINE Login, session cookie, Actor
        data/                      The data layer: mutation.ts, index.ts (runMutation, runAction,
                                   getDataContext), db.ts, then one <entity>.ts per Glossary entity
        line/                      Messaging API client, webhook signature, push quota
      strings/                     UI text: th/<area>.ts, combined in th/index.ts
      lib/                         Helpers with no domain meaning (cn, ActionResult type), and
                                   liff.ts: the browser-only LIFF share picker (ADR 0003)
      test/                        Test shims and fakes only
      proxy.ts                     Checks that the session cookie is present; never does authorization

## Where code goes

| Kind of code                         | Place                                   |
|--------------------------------------|-----------------------------------------|
| A rule you could test with no IO     | src/domain                              |
| Reading or changing stored data      | src/server/data/<entity>.ts             |
| Talking to LINE or Appwrite          | src/server/<service>                    |
| Form submit from a screen            | app/**/actions.ts (Server Action)       |
| Webhook, OAuth redirect, health      | app/**/route.ts (route handler)         |
| Reusable visual building block       | src/components/tp                       |
| Screen-specific UI                   | app/**/_components                      |
| Any text a person reads              | src/strings                             |

## Server and client

- Server Components fetch data by calling read functions in src/server/data and pass plain props down.
- Use "use client" only where you need state, effects or browser APIs, and keep it at the leaves.
- Client components never import src/server: `server-only` breaks the build. They never fetch our own data in v1. They receive props or call a Server Action.
- Route handlers are not an internal API for our own screens. Use them only for third parties.
- `/api/*` is public in the proxy, because its callers are machines. Every route handler under /api checks its own auth: a webhook signature or the session. A new route must be added to the list in `src/server/auth/api-routes.test.ts` with its auth check, or the tests fail.
- The proxy only redirects when there is no session cookie. Pages and the data layer still check the session.

## Data layer rule

ESLint enforces the boundaries:
- Only src/server/data, src/server/auth and src/server/appwrite.ts import node-appwrite or server/appwrite.
- Nothing outside src/server reads server env.
- src/domain imports no React, Next, node-appwrite, server-only or @/server.

Writes:
- Every write is `defineMutation({ name, input, authorize, run })`. It lives in `server/data/<entity>.ts` and is called through `runMutation` or `runAction`.
- The order is fixed: validate, then authorize, then run.
- Every permission rule lives in `authorize`, nowhere else.
- One exception: the push log (`server/data/push-log.ts`) is bot bookkeeping with no actor, so it is plain functions that only `sendPush` calls.

Context:
- Mutations and reads get a context `{ actor, db }` (`DataContext`).
- `actor` comes from the session cookie, never from the request body. The LINE webhook is the one other source: the sender of a signature-checked event, matched to their account by LINE user ID (`findBotActor`).
- `db` is the TablesDB from the data layer. Nothing builds its own Appwrite client.
- Tests pass a fake `db`.

Reads:
- Reads are async functions in the same entity file, taking the context first: `listTripsFor(ctx)`, `getTrip(ctx, tripId)`.
- Pages get the context from `getDataContext()`.
- Reads refuse non-Members and return domain types, never raw Appwrite rows.
- What reaches the browser never contains another person's LINE user ID (Appwrite user ID).

Tables and actions:
- Appwrite tables have no permissions and row security off. Only the server key reaches them.
- Server Actions are thin: input → `runAction` → `revalidatePath` / `redirect`. Call `redirect` after `runAction` returns, never inside its try.
- Form errors come back as `ActionResult` (`{ ok: false, error: "invalid", issues }`). They are not thrown.
- Errors and logs carry names, field paths and codes, never input values, tokens or secrets.

## Money rule

- Money is an integer number of satang everywhere: storage, domain and props. Use the type `Satang` from `@/domain/money`. Never use floats, and never store baht.
- Fields end in Satang (`amountSatang`, `dueSatang`). Component props are named `satang`.
- Typed input becomes satang once, at the boundary, with `parseBaht` inside the zod schema.
- Display money only through `formatBaht` or `<Amount>`.
- Splits use `splitSatang` (largest remainder, stable Member order), so the parts always add up to the total.
- Every money rule (Balance, Shortfall, Settlement) is a pure function in src/domain, with tests.

## Naming

- Use Glossary terms in code, data and UI: Trip, Member, Trip creator, Money holder, Pool wallet, Pool log, Collection, Pool expense, Advance, Balance, Settlement, Slip, Receipt. Never use the "Avoid" words (round, ledger, owner, participant, kitty...).
- Actor means the signed-in person (a technical term). Member means a person in a Trip.
- Files are kebab-case.ts(x); components PascalCase; functions camelCase.
- IDs are named tripId, memberId. Booleans start with is, has or can.
- Mutations are verbs: createTrip, recordPoolExpense.
- TypeScript is strict, with noUncheckedIndexedAccess. No `any`; parse unknown input with zod.

## Tests

- Vitest. Tests sit next to the file: thing.ts → thing.test.ts.
- The Node environment is the default. Add `// @vitest-environment jsdom` for components.
- src/domain gets exhaustive unit tests, including money edge cases (zero, negative, remainders).
- src/server: pass narrow fakes (see server/auth/account.ts, test/fake-tables-db.ts) instead of mocking Appwrite globally.
- Mutations: test that refused actors and invalid input never reach `run`.
- `npm run check` (lint, typecheck, test) passes before every PR.

## Text and languages

- Thai first. All UI text lives in src/strings/th/<area>.ts. English (SUC-30) adds the same shape.
- Use `getStrings()`. No literal UI text in components or domain code.
- Domain data stores IDs (theme "mint", sticker "mount_fuji"). The names people see come from strings.
- Content rules: docs/design/system/README.md.

## Env and secrets

- Add each new variable to .env.example and to a zod schema in src/server/env.ts, read through `parseEnv`.
- One NEXT_PUBLIC_ variable: NEXT_PUBLIC_LIFF_ID, a public ID that only src/lib/liff.ts reads in the browser (ADR 0003). Nothing else gets the prefix: the browser needs no server settings.
- Read env lazily, so `next build` works without secrets.
- The Appwrite schema is code in src/server/data/schema.ts. The runtime key has only the row scopes.
- **Schema changes ship with the deploy (ADR 0015).** On the `DEV` and `PRD` branches `scripts/sync-schema.mjs` adds missing tables, optional columns and indexes before the new version goes live; on PRD the owner approves the list first. It never changes or deletes. A new column on a table that exists must be optional. A longer column, a new enum value or a column made optional stops the deploy until it is done by hand with `scripts/setup-appwrite.mjs`. Until the live branch is named `PRD`, live schema changes are still made by hand.
- `APP_STAGE=dev` marks the DEV site. It refuses to run with the live Appwrite project (`src/server/stage.ts`).

## Working in parallel

- A ticket owns its route folder, its server/data/<entity>.ts and its strings/th/<area>.ts.
- Shared hotspots: package.json, globals.css, strings/th/index.ts, eslint.config.mjs, public-paths.ts. Keep changes there small, and merge main in before opening a PR. Never rebase a pushed branch.
- A new pattern, or an exception to this page, needs an ADR in docs/adr/.
