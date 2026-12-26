# vig

Solana program audit service sold as credits. Read SPEC.md before doing anything. It is the source of truth for product, data model, API, job states, and build order.

## Read in this order
1. SPEC.md - the whole product and engineering spec. Section 2 is the decisions log; treat every row as a hard constraint.
2. docs/identity-brief.md - visual identity constraints. Design the identity before building screens.
3. docs/decisions.md - what was decided and why; add a row when you settle something. todo/ is gitignored scratch.

## Non-negotiables
- No paid API keys or paid services anywhere. Free tiers and public endpoints only.
- No mocks, no fixtures pretending to be the API, no "temporary" shortcuts in the frontend. The backend exposes a minimal real API from day one and the frontend uses only the client generated from its OpenAPI spec.
- No help text or explanatory copy in the UI. Facts are shown as badges, meters, timelines. If a screen needs a sentence to be understood, redesign the screen.
- Nothing is copied from any adjacent or competing product. Logo, mascot, copy, layouts, naming: all original.
- Target chains are adapters. Core packages never import Solana types.
- The operator API is job-scoped. There is no global operator key. Ever.
- Concierge phase: audits are run by an operator through the operator CLI. The UI, pricing and pipeline are built to the final shape anyway.

## Stack
- frontend/: React 18, Vite, TypeScript strict, Tailwind, shadcn/ui, react-router (data routers), TanStack Query, Solana wallet adapter, react-helmet-async. Vitest + Testing Library, Playwright for the wizard, checkout and Atlas (`npm run e2e`; `PLAYWRIGHT_BASE_URL` points it at a server serving the built bundle). `npm run typecheck` is the build's typecheck (`tsc -b`); a plain `tsc --noEmit -p .` checks nothing here.
- backend/: Go 1.23+, chi, huma v2 (OpenAPI 3.1 generated from Go types), Scalar at /docs, pgx, goose migrations, Postgres.
- cmd/vig-op: operator CLI, same module as the backend.
- deploy/: Helm chart, k3d+Tilt loop, ArgoCD application, GHCR release. secrets/: git-secret encrypted env files, Makefile targets to reveal and hide them.

## Conventions
- IDs are UUIDv7. Timestamps UTC. Money in USDC base units (6 decimals) as int64.
- API errors are RFC 9457 problem+json.
- Every audit state change is an audit_events row; the user timeline renders those rows and nothing else.
- Ledger is append-only. Balance is derived, never edited.
- Corrections to a delivered finding are never deleted: archiving takes a reason and keeps the finding visible, re-rating takes a reason, and both histories stay on the finding and surface as lessons on the next job for the same repository.
- A revision of a report takes a reason too (`?reason=` on the admin revise call); the report carries every version with its reason as `revisions`, shown on the rev badge.
- The generated TypeScript client lives in frontend/src/api/generated and is committed; `make gen` regenerates it from backend/openapi.json and CI fails on drift. Do not hand-edit it.
- Layouts come from the five archetypes in SPEC.md §13. Add a sixth only with a written reason in docs/decisions.md.
- Semantic colors (verified, caution, mismatch) are separate tokens from the accent.
- Finding prose (`description`, `normal_use`, `expected`, `impact`, any agent or operator that writes a report): short paragraphs split by blank lines, `- ` bullets for consequences and alternatives, backticks around files, functions, errors and arguments, a ``` fence for a code block or an exact value. Validation rejects a paragraph over 600 characters or a code block over 2000. Three or four blocks per finding. SPEC §9 has the shape; `vig-op template` prints it.
- A method that ran leaves something behind: a finding whose `evidence` names a tool, or says `live`, `fuzz` or `onchain`, is refused without an attachment on the finding or a step. `role: proof` on an attachment keeps it as evidence for operators and admins and out of every report a reader gets (`vig-op attach --proof`).
- Every submitted finding answers its `exhaustion`: vig lists five to ten things the reproduction had to rule out (`core.ExhaustionItems`, the dry run prints them), each answered `done` true or false with a `note` when not. The page shows a row of dots and the items behind a click.
- Prose may link to another finding of the same report as `[[Title of that finding]]`, for one the reader has to read first. Validation drops a link whose title no finding in the document carries, or a self link, keeping the words; the dry run advises against links in general.
- A trace (`adapter: trace`, an incident followed on public chains) points every location at an explorer page with `url` and names its `chain`. Its findings are discoveries: `normal_use` holds only what the reader already knew, as the setup, `expected` what is new, `impact` what it opens. A line that is only `![n]` sets the finding's n-th attachment inside the prose.
- A cloud (`adapter: cloud`, AWS accounts and GCP projects read under a grant) points every location at a `resource` (an ARN or a GCP full resource name) in an `account`, with no file. vig stores the names a grant covers, never a credential, and the server writes the report's `pin.cloud` from the target.
- A `fix` is stricter: every line is a `- ` bullet, one per change, and a ``` fence right after a bullet is the definite fix for it (the correct code, the exact header value, the configuration line), rendered nested under that bullet. A fence whose info line names a place (`rust src/lib.rs:41-45`) renders as a patch against those lines at the pinned commit; `path:line` alone inserts. Validation rejects a fix with a non-bullet line. A located finding without a placed fence passes but the dry run advises one; `fix_kind: operational` says there is nothing to patch. A bullet with no definite code stands alone.

## Working order
Follow SPEC.md §18. Phase 0 (contract: types, state machine, ledger rules, adapter interface, stubbed huma routes, migrations) is done before any screen. Then the identity brief. Then screens. GitHub App, Discord, USDC payments, AWS infra and the domain are deferred until the UI is complete (docs/decisions.md); build their UI states now against the real API shapes, wire the integrations later.

## Local dev
- `make setup` installs tooling; `make dev` runs backend on :7112 and frontend on :7111.
- A dev backend runs with `VIG_WATCH=0`: no live chain sessions, so nothing reaches Solana on start. `make dev-backend VIG_WATCH=1` turns the watch on; `VIG_WORKERS=0` turns every background loop off.
- Secrets: `make decrypt-env` after you have a GPG key added to .gitsecret. Env files live in secrets/ and are committed encrypted only.
- Postgres locally via docker compose (deploy/local/compose.yaml). No SQLite.
- The seed writes nothing invented: its targets are repositories from the public Bugcrowd scopes at pinned commits (`seed.engagements`), parked in pipeline states, with no reports. A report comes from an audit an operator ran.
- Atlas (`/app/atlas`, `features/atlas/`) is a plain SQL console over the indexed sources: DuckDB-WASM in the browser over the Parquet parts `/v1/atlas/index` lists (each part read whole once and kept by the engine; the URL carries the part's digest and the response is immutable, so a browser keeps it across visits; the server also answers HEAD and Range), the tables and columns read off the parts, starter statements as plain SQL in `starters.ts`. A statement runs over every build; a picked build narrows the session's views, never the SQL, so no starter names a target and every join between tables joins on `target`. A result with `src_id` and `dst_id` columns can be shown as a layered graph (dagre), and a picked node shows its place beside it from the `sources` table the index carries (a row per line) and the `bodies` text; a capture's entries are nodes in `edges` (`requests`, `returns`, `triggers` by referer, `yields` and `sent_in` for a value that travels, `sends` for a parameter name). Keep it raw: no curated questions, no drawn views.
- A repository audit's map (Atlas, the audit's Surface tab) is read off its sealed index by the `repo` adapter's surface builder: handlers under their packages, and under each handler the sinks its request reaches through the `flows` (`via: taint`) or, failing that, that its call graph can reach (`via: calls`). Sealing an index rebuilds the map; `vig index map` does it by hand for a server with its workers off.
- The demo's Atlas indexes are real: `make demo-index` fetches every seeded audit's repository at its pinned commit (and the twelve Mattermost plugin repositories for the plugin-github audit, the engagement the public Bugcrowd scope lists), `vig-op index build` reads them with vig's own indexer (`backend/internal/index`, tree-sitter through cgo, so the operator image is a cgo build and the server image reads the parts without parsers), and `vig index import` catalogues each under `DATA_DIR/index/<audit>`. No hand-written index data anywhere, no outside indexer.

## Open decisions (ask, do not guess)
See SPEC.md §19. Where a default is stated in §2 "Assumed defaults", use it and note it in docs/decisions.md.
