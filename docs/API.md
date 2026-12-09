# Knights Delivery API: Contract and Repository Findings

**Status:** Health, profile, customer request, runner queue/acceptance, Delivery PIN verification, lifecycle, issue, and request-history routes are implemented. Courier features require authentication but no application or eligibility review. A migration removes the old access gate while retaining old application records. Delivery completion requires a server-verified customer PIN.

## Repository findings

### Runtime and structure

- The backend is an Express application using ES modules. `backend/server.js` loads dotenv, validates configuration, creates the app, and starts the HTTP server. B2 removed the legacy MongoDB connection from startup. B3–B5 use Supabase Auth and PostgREST through user-scoped access tokens.
- The current server port is `PORT` or `5000`. `CORS_ORIGINS` configures explicit allowed origins, defaulting to `http://localhost:5173` and `http://localhost:3000`; credentials are enabled. `JSON_BODY_LIMIT` configures the JSON parser limit, defaulting to `100kb`. `NODE_ENV` accepts development, test, or production and is used in startup logging.
- `backend/config/db.js` and the Mongoose model remain in the repository as legacy files, but the server does not import or call them. Supabase/PostgreSQL schema and user-scoped REST access are implemented in source; the migration has not yet been applied to a Supabase project.
- Backend scripts: `npm start` runs `node server.js`; `npm run dev` runs `nodemon server.js`.
- `backend/package.json` declares Express `^4.19.2`, Mongoose `^8.3.0`, dotenv `^16.4.5`, and cors `^2.8.5`, with nodemon `^3.1.0` for development. The checked-in lockfile declares materially different ranges/versions for cors, dotenv, Express, and Mongoose (including Express 5 and Mongoose 9). Reconcile the manifest and lockfile in a later implementation phase.
- The backend uses `routes/`, `controllers/`, `services/`, `validators/`, and `middleware/` layers. Implemented versioned routes include health, profile, customer requests, runner queue/acceptance, Delivery PIN retrieval/verification, lifecycle, issue reporting, and event history.
- `backend/README.md` documents local setup and Supabase migration commands. The root README contains only the project heading.
- Runtime configuration references `PORT`, `NODE_ENV`, `CORS_ORIGINS`, and `JSON_BODY_LIMIT`. Supabase routes also use `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`; both must be configured together. The legacy `config/db.js` references `MONGO_URI`, but it is not used by the current server. A local `backend/.env` file exists, but its contents were not inspected; do not copy secrets into documentation.
- `models/User.js` has username, password, and a `user`/`courier` role shape. It is not an implemented authentication flow and should not be carried forward as a password-storage design when Supabase Auth is introduced.

### Existing backend endpoints

| Method | Path | Current behavior | Auth |
|---|---|---|---|
| `GET` | `/` | Returns plain text indicating the API is running. | None |
| `GET` | `/api/v1/health` | Returns `{ "data": { "status": "ok", "service": "knights-delivery-api" } }`; exposes no configuration or secrets. | None |
| `GET` | `/api/v1/profile` | Returns the caller’s own profile. | Supabase Auth bearer token |
| `PATCH` | `/api/v1/profile` | Updates only the caller’s `displayName` and `phone`. | Supabase Auth bearer token |
| `GET` | `/api/v1/requests/policy` | Returns the approved minimum delivery fee allocation and whether request posting is enabled. | Supabase Auth bearer token |
| `POST` | `/api/v1/requests` | Creates a request as `open` with a server-generated, immutable fee snapshot only after pilot, fee, minimum-only pricing, and settlement approval. Otherwise returns `409 POLICY_APPROVAL_REQUIRED`. | Supabase Auth bearer token |
| `GET` | `/api/v1/requests?limit=&cursor=` | Lists only the caller’s requests. | Supabase Auth bearer token |
| `GET` | `/api/v1/requests/{requestId}` | Reads only the caller’s request; other users’ or missing requests return the same `404`. | Supabase Auth bearer token |
| `GET` | `/api/v1/runner/requests?limit=&cursor=` | Lists open requests for any signed-in user with a restricted projection. | Supabase Auth bearer token |
| `GET` | `/api/v1/runner/requests/assigned?limit=&cursor=` | Lists the caller’s assigned requests with fulfillment details. | Supabase Auth bearer token |
| `POST` | `/api/v1/requests/{requestId}/accept` | Atomically accepts an open request for one signed-in user and issues a Delivery PIN. | Supabase Auth bearer token |
| `POST` | `/api/v1/requests/{requestId}/lifecycle` | Advances the caller’s assigned work with `start`. Completion requires PIN verification. | Assigned runner bearer token |
| `GET` | `/api/v1/requests/{requestId}/delivery-pin` | Returns the caller’s own Delivery PIN while the request is accepted or in progress. | Request owner bearer token |
| `POST` | `/api/v1/requests/{requestId}/verify-pin` | Verifies the rider-supplied PIN and completes the delivery. | Assigned runner bearer token |
| `POST` | `/api/v1/requests/{requestId}/issues` | Reports an issue for a customer-owned or assigned request. | Customer or assigned runner bearer token |
| `GET` | `/api/v1/requests/{requestId}/events` | Reads request history for the customer or assigned runner. | Customer or assigned runner bearer token |

Operations endpoints are implemented as described in the Phase 6 section below. Supabase-backed routes return `503 SUPABASE_NOT_CONFIGURED` until the project URL and publishable key are configured.

`GET /api/v1/requests/policy` returns the current fee values and a `postingEnabled` boolean. The initial pilot price is exactly ₱25, allocated ₱21 (84%) to the courier and ₱4 (16%) to Knights Delivery. The approved named service area is Ateneo de Naga University and Ateneo Avenue. Migration `20261129150000_approve_manual_cod_settlement.sql` records the approved COD handling policy and approves request posting when applied after the preceding policy migrations. Exact geographic boundaries and higher-fee calculation are not implemented.

### Frontend and product documents

- The frontend is a React 19 + React DOM 19 application built with Vite 6 and `@vitejs/plugin-react` 4. Its package scripts are `dev`, `build`, and `preview`; no test script is declared in the inspected package manifest.
- The frontend is a web app with responsive customer and runner screens. The current request, session, and sign-in demonstrations live in React state and are not sent to the backend. Refresh therefore clears that in-memory activity.
- The frontend README describes a minimal presentation-only shell and is stale relative to the current component-based prototype. The root README is also not an operational guide.
- The frontend contains sample identities, addresses, contact-like values, fee values, service claims, and request statuses. These are prototype fixtures, not approved production policy, and should not be copied into production seeds or treated as API truth.
- The UI’s mock fee table includes category values and the FAQ contains fee ranges and other service claims. Product documents do not establish those as approved policy. The UI’s current lifecycle labels also differ from the proposed lifecycle below; integration will need an explicit mapping.
- The product assessment and master plan identify Supabase Auth/PostgreSQL as the intended backend direction and call for keeping controllers, routes, services, and validators. Some planning text says no repository files were available; that description is stale because this inspection found backend and frontend files in the repository.

## Proposed API conventions

### Base URL and authentication

Use `/api/v1` for application endpoints. Keep `GET /` temporarily for compatibility; `GET /api/v1/health` reports service availability without exposing configuration or secrets.

Use Supabase Auth for credential sign-up, sign-in, and token refresh. The frontend obtains a Supabase access token and sends it to the Express API as:

```http
Authorization: Bearer <supabase-access-token>
```

The API validates the token and derives the user identity from its verified subject (`sub`). It must not accept a client-supplied user ID as proof of identity. This contract does not add Express password endpoints.

All signed-in accounts can use customer and courier endpoints. Operations access is restricted to IDs provisioned server-side in `public.operations_admins`; it must not be inferred from a client-side role choice.

### JSON response and errors

Successful JSON responses use a `data` envelope. Collection responses may include `page` metadata:

```json
{
  "data": {},
  "page": { "limit": 20, "nextCursor": null }
}
```

Errors use one stable shape. Do not return stack traces, SQL details, provider tokens, or secret configuration:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Some fields need attention.",
    "details": [{ "field": "dropoff.address", "issue": "Required" }],
    "requestId": "server-generated-id"
  }
}
```

`details` and `requestId` may be omitted when unavailable. Proposed HTTP mapping:

| HTTP | Use |
|---|---|
| `400` | Malformed JSON or malformed request syntax. |
| `413` | Request body exceeds the configured JSON size limit. |
| `401` | Missing, invalid, or expired authentication token. |
| `403` | Authenticated user lacks capability or access to the resource. |
| `404` | Resource does not exist or is not visible to this caller. |
| `409` | State conflict, duplicate idempotency key, or required policy is not configured. |
| `422` | Well-formed request fails field validation or a business rule. |
| `429` | Rate limit exceeded, if rate limiting is configured. |
| `500` | Unexpected server error with a generic message. |
| `503` | Required persistence or auth dependency is unavailable. |

Names and status mapping in this contract define the backend shape; frontend mapping remains future work.

### Common resource shapes

IDs are opaque strings. Timestamps are ISO 8601 UTC strings. Money should be represented as integer minor units plus an explicit currency code once approved; no currency or amount is selected by this document.

```json
{
  "id": "opaque-id",
  "createdAt": "2026-01-01T00:00:00Z",
  "updatedAt": "2026-01-01T00:00:00Z"
}
```

Pagination uses `limit` and an opaque `cursor`. The maximum page size and sort order require product/operations decisions.

## Versioned routes

Routes labeled implemented below are available in the Express API. Operations APIs are backend endpoints; the current frontend mockup is not connected to them.

### Auth context and profile

Authentication itself is handled by Supabase Auth SDK flows, not these Express routes.

| Method and path | Auth | Purpose |
|---|---|---|
| `GET /api/v1/auth/context` | Signed-in user | Return the verified caller’s ID and capabilities for app routing. Proposed. |
| `GET /api/v1/profile` | Signed-in user | Read the caller’s own profile. Implemented in B3. |
| `PATCH /api/v1/profile` | Signed-in user | Update `displayName` and `phone` on the caller’s own profile. Implemented in B3. |

`GET /auth/context` response:

```json
{
  "data": {
    "userId": "opaque-id",
    "capabilities": ["customer"],
    "profileComplete": true
  }
}
```

Current profile response shape:

```json
{
  "data": {
    "id": "opaque-id",
    "displayName": "Example name",
    "phone": null,
    "createdAt": "2026-01-01T00:00:00Z",
    "updatedAt": "2026-01-01T00:00:00Z"
  }
}
```

`PATCH /api/v1/profile` accepts `displayName` and `phone` only; each may be null. Clients cannot patch user ID or operations access. Supabase Auth verifies the bearer token and the same user token scopes profile reads and writes through row-level security. A profile row is created on first update; a read before that returns null profile fields. Phone verification/requirement and collection remain unresolved.

### Student verification (Phase 3)

| Method and path | Auth | Purpose |
|---|---|---|
| `GET /api/v1/profile/student-verification` | Signed-in user | Read only the caller's email-confirmation and student-ID status. |
| `PUT /api/v1/profile/student-verification` | Signed-in user with confirmed GBox email | Submit the caller's student ID for pending review. |

`PUT` accepts only `{ "studentId": "..." }`. The API derives identity and email-confirmation state from the verified Supabase Auth token and database `auth.uid()`. It never accepts a caller-selected user ID or verification status. Raw IDs are held in a private table with no direct authenticated table grants; status responses show only the last four characters. IDs are not marked verified automatically.

The exact GBox domain is not approved in project documentation, so `public.student_verification_policy.gbox_email_domain` defaults to `NULL` and submissions fail closed until an authorized operator configures it. Enable Supabase Auth **Confirm email** for email OTP/confirmation. This phase does not gate existing features; the gated feature set, review workflow, accepted ID format, resubmission, and data retention require product decisions.

### Customer requests

| Method and path | Auth | Purpose |
|---|---|---|
| `POST /api/v1/requests` | Customer | Implemented in B4. Validates and saves a customer-owned request. |
| `GET /api/v1/requests?limit=&cursor=` | Customer | Implemented in B4. Lists only the caller’s requests. |
| `GET /api/v1/requests/{requestId}` | Request owner | Implemented in B4. Other callers and missing IDs receive the same `404`. |
| `POST /api/v1/requests/{requestId}/cancel` | Request owner; operations | The customer route is not implemented. Operations cancellation is implemented at `/api/v1/operations/requests/{requestId}/cancel`. |
| `POST /api/v1/requests/{requestId}/confirm-completion` | Request owner | Confirm completion if the chosen lifecycle requires customer confirmation. |
| `POST /api/v1/requests/{requestId}/cod/collection` | Assigned courier | Implemented in Phase 7. Record customer cash collection after delivery, using the server-stored ₱25 quote and ₱21/₱4 allocation. |
| `POST /api/v1/requests/{requestId}/issues` | Customer or assigned runner | Implemented in B5; stores the issue in request history. |

Proposed create body:

```json
{
  "category": "food",
  "itemDetails": "Pick up the specified items",
  "pickup": {
    "address": "Pickup address",
    "instructions": "Optional pickup directions"
  },
  "dropoff": {
    "address": "Precise drop-off address",
    "instructions": "Optional drop-off directions"
  },
  "handoffNote": "Optional handoff note",
  "customerEstimate": {
    "amountMinor": 1234,
    "currency": "ABC"
  }
}
```

This is a shape example only; `ABC` is a placeholder currency code. The implemented validator accepts a lowercase category identifier without deciding the approved category list. `customerEstimate` is optional, retained only as the customer-provided estimate, and never authoritative. It is separate from the delivery-fee quote and does not affect courier compensation.

The approved initial pilot allocation is ₱25: courier share ₱21 (84%) and Knights Delivery share ₱4 (16%). For COD, the courier collects ₱25 cash from the customer, keeps ₱21, and remits ₱4 to Knights Delivery in cash or GCash outside the application. The application records the customer's cash payment only; it does not initiate or track the courier's remittance. Migration `20261129150000_approve_manual_cod_settlement.sql` records this settlement rule. Once migrations through this one are applied, request posting is enabled, subject to the request validation and existing account requirements. The implemented quote uses exactly ₱25 and does not calculate a higher fee. The approved named service area is Ateneo de Naga University and Ateneo Avenue; precise geographic boundaries are not yet enforced. The customer estimate never sets the delivery fee or courier share.

Proposed request response:

```json
{
  "data": {
    "id": "opaque-id",
    "status": "open",
    "category": "food",
    "itemDetails": "Pick up the specified items",
    "pickup": { "address": "Pickup address", "instructions": null },
    "dropoff": { "address": "Precise drop-off address", "instructions": null },
    "handoffNote": null,
    "customerEstimate": null,
    "quote": {
      "amountMinor": 2500,
      "currency": "PHP",
      "courierShareMinor": 2100,
      "courierSharePercent": 84,
      "platformShareMinor": 400,
      "platformSharePercent": 16,
      "policyVersion": "pilot-fee-v1"
    },
    "posting": { "enabled": true, "reason": null },
    "createdAt": "2026-01-01T00:00:00Z",
    "updatedAt": "2026-01-01T00:00:00Z"
  }
}
```

When a required policy approval is incomplete, `GET /api/v1/requests/policy` reports `postingEnabled: false`, the fixed minimum allocation, and `quote: null`. A create attempt returns `409 POLICY_APPROVAL_REQUIRED`. The approval state is held in a database-only policy row; clients cannot change it. Minimum-only pricing is approved for the initial pilot at exactly ₱25. Settlement handling and a rule for higher fees are not yet configured.

Do not put full precise addresses, phone numbers, or handoff details into a runner’s open queue. A customer’s own detail response and an assigned runner’s detail response can include the precise fields needed for fulfillment, subject to approved access rules.

### Runner discovery and acceptance

| Method and path | Auth | Purpose |
|---|---|---|
| `GET /api/v1/runner/requests?limit=&cursor=` | Eligible runner | List open requests with a restricted pre-acceptance projection. Implemented in B5. |
| `GET /api/v1/runner/requests/assigned?limit=&cursor=` | Eligible runner | List requests assigned to the caller. Implemented in B5. |
| `POST /api/v1/requests/{requestId}/accept` | Eligible runner | Atomically accept one open request. Implemented in B5. |
| `PATCH /api/v1/runner/availability` | Eligible runner | Update availability if the pilot uses runner availability. |

There is no runner application or eligibility review route. Any authenticated user can query and accept open requests. Assignment ownership, request-state checks, and atomic single-winner acceptance remain enforced by the database.

Open queue item (implemented shape):

```json
{
  "id": "opaque-id",
  "category": "food",
  "itemSummary": "Short non-sensitive summary",
  "pickupArea": null,
  "dropoffArea": null,
  "status": "open",
  "quote": {
    "amountMinor": 2500,
    "currency": "PHP",
    "courierShareMinor": 2100,
    "courierSharePercent": 84,
    "platformShareMinor": 400,
    "platformSharePercent": 16,
    "policyVersion": "pilot-fee-v1"
  },
  "createdAt": "2026-01-01T00:00:00Z"
}
```

The queue returns only fee-snapshotted open requests. It includes the fee breakdown while exposing no precise address, customer contact data, or handoff notes. Unquoted legacy requests are held from the courier queue and cannot be accepted. Precise fulfillment fields remain unavailable until a successful assignment; the assigned-request view then returns fulfillment addresses, instructions, and the customer’s name and phone number. Pagination uses the standard `limit`/`cursor` response.

Acceptance has an empty JSON body. It is atomic in a Supabase function: only one authenticated user can transition an open request to accepted. Response returns the newly assigned request or `409 REQUEST_NOT_AVAILABLE` if another runner won or the request changed state. Acceptance, Delivery PIN issuance, and its `request_events` history entry commit together.

### Lifecycle and issue reporting

Canonical lifecycle values in the schema:

`open` → `accepted` → `in_progress` → `delivered` → `completed`

Terminal/exception states: `cancelled`, `issue_reported`, `resolved`.

| Method and path | Auth | Purpose |
|---|---|---|
| `POST /api/v1/requests/{requestId}/lifecycle` | Assigned runner | Implemented action: `start` (`accepted` → `in_progress`). `mark_delivered` is rejected; use PIN verification. |
| `POST /api/v1/requests/{requestId}/verify-pin` | Assigned runner | Verify the customer’s four-digit Delivery PIN and move `in_progress` → `delivered`. |
| `POST /api/v1/requests/{requestId}/issues` | Customer or assigned runner | Report an issue from `accepted`, `in_progress`, or `delivered`; records an `issue_reported` history event and changes status. |
| `GET /api/v1/requests/{requestId}/events` | Customer or assigned runner | Read request history; includes issue details visible to these participants. |

Proposed lifecycle body:

```json
{
  "action": "start"
}
```

Only `start` is enabled. Arbitrary statuses, completion confirmation, cancellation, and resolution are rejected or unavailable because their rules are unresolved. Do not accept an arbitrary client-supplied status string.

### Delivery PIN verification

A four-digit Delivery PIN is generated atomically when a rider accepts a request and is stored as a bcrypt hash plus an AES-256 encrypted copy. The raw PIN is only returned by `GET /api/v1/requests/{requestId}/delivery-pin` to the request owner while the request is `accepted` or `in_progress`. It is never included in request lists, courier queues, logs, or local storage, and responses use `Cache-Control: no-store`.

The assigned runner completes the delivery by sending `{ "pin": "0047" }` to `POST /api/v1/requests/{requestId}/verify-pin`. Verification requires `in_progress`, rejects any other runner, expires after 24 hours, allows five failed attempts before a five-minute lockout, and deletes the PIN material after success. A successful verification sets `delivered` and `delivery_pin_verified_at`, writes a `delivery_pin_verified` event, and is the only supported completion path. Admin reassignment rotates the PIN.

| Condition | HTTP status | Error code |
|---|---|---|
| Completion attempted through lifecycle | 409 | `DELIVERY_PIN_REQUIRED` |
| Incorrect PIN | 422 | `DELIVERY_PIN_INCORRECT` |
| Too many failed attempts | 429 | `DELIVERY_PIN_LOCKED` |
| PIN expired | 409 | `DELIVERY_PIN_EXPIRED` |
| PIN missing or request not in an allowed state | 409 | `DELIVERY_PIN_NOT_AVAILABLE` |
| Delivery has not started | 409 | `DELIVERY_PIN_STATE_INVALID` |
| Delivery already completed | 409 | `DELIVERY_ALREADY_COMPLETED` |

Issue body:

```json
{
  "reason": "other",
  "description": "Optional description"
}
```

`reason` is required free text up to 100 characters; `description` is optional up to 1000 characters. No reason-code set, attachment support, response target, or resolution action is defined. Issue information is stored in the request event history, not a separate issue table.

The current prototype status names (`finding`, `accepted`, `picked`, `on_way`, `arriving`, `delivered`, `cancelled`) are UI mock states. They are not backend states and need an explicit mapping before frontend integration.

### Operations (Phase 6)

Operations access is limited to user IDs provisioned in `public.operations_admins` by a trusted database operator. Users cannot promote themselves. Since operations responses include personal contact information, provision only trusted operators.

| Method and path | Auth | Purpose |
|---|---|---|
| `GET /api/v1/operations/summary` | Provisioned operations user | Request totals by broad status and COD collection totals. |
| `GET /api/v1/operations/requests?limit=50` | Provisioned operations user | Recent request status, customer/courier identity and phone, fee quote, and COD status. `limit` must be 1–100. |
| `GET /api/v1/operations/cod-collections?limit=50` | Provisioned operations user | COD customer collection records and fixed fee allocation. `limit` must be 1–100. |
| `POST /api/v1/operations/requests/{requestId}/cancel` | Provisioned operations user | Cancel a nonterminal request with a required reason. Delivered, completed, cancelled, and resolved requests are rejected. |
| `POST /api/v1/operations/requests/{requestId}/reassign` | Provisioned operations user | Reassign an accepted or in-progress request to an existing courier profile; preserves its current status, rotates the Delivery PIN, and records the reason. |
| `POST /api/v1/operations/requests/{requestId}/resolve-issue` | Provisioned operations user | Resolve an `issue_reported` request with a required resolution note. |

The admin APIs are implemented in the backend, but there is no connected frontend admin dashboard yet. Operator provisioning is performed manually in the Supabase SQL editor by a trusted project operator, for example: `insert into public.operations_admins (user_id) values ('<AUTH_USER_UUID>');` after verifying the account UUID. The operator should sign in through the app to receive their own JWT; never share passwords or JWTs with a developer.

Mutation rules for this initial admin workflow: cancellation accepts requests in `awaiting_policy`, `open`, `accepted`, or `in_progress`; it does not cancel delivered or issue-reported requests. Reassignment accepts only `accepted` or `in_progress`, requires a different user with a profile, preserves the current status, and rotates the Delivery PIN so the previous rider cannot complete the handoff. Issue resolution accepts only `issue_reported` and changes it to `resolved`. All actions require a non-empty reason/resolution note and write an event atomically. These admin actions do not add customer self-cancellation or completion confirmation.

### COD collection (Phase 7)

The assigned courier can call `POST /api/v1/requests/{requestId}/cod/collection` after marking the request delivered. Send an empty body or `{}`. The database verifies assignment, delivered state, and the immutable ₱25 PHP quote with ₱21 courier share and ₱4 Knights Delivery share. The server records one `cod_collections` row and one `cod_cash_collected` request event; retries are idempotent. It records that the courier collected the customer's ₱25 in cash. The courier's subsequent remittance of ₱4 to Knights Delivery by cash or GCash is external to the application and has no record or workflow here. COD collection is separate from delivery-photo proof, which remains a separate implementation item.

## Validation and behavioral rules for implementation

- Validate every request on the server; frontend validation is for usability only.
- Derive ownership and capabilities from the verified token and server-controlled records.
- Apply state transitions through service functions so customer, runner, and operations actions share one rule set.
- Use an idempotency key for request creation to reduce duplicate submissions on retries; key format, retention, and conflict response need an implementation decision.
- Acceptance must be concurrency-safe.
- Return only caller-authorized fields. Define a field-level projection for customers, unassigned runners, assigned runners, and operations before connecting real participant data.
- Never treat the frontend’s displayed fee or customer estimate as an approved quote.
- Avoid logging exact addresses, phone numbers, tokens, passwords, or handoff notes by default.

## Policy-dependent decisions: unresolved

No values below are set by this API proposal. Product/operations must decide them before they are enforced in production:

1. Pilot geography, campus/service boundary, operating hours, and request volume limits.
2. Allowed categories, prohibited items/tasks, item size/weight limits, and whether purchases are allowed.
3. User identity and verification requirements for the pilot, if any.
4. Runner application fields, reviewer roles, approval/denial outcomes, reapplication rules, and availability requirements.
5. Required customer profile fields, phone collection/verification, and customer identity requirements.
6. The rule for delivery fees above ₱25, item-cost treatment/reconciliation, tax treatment, processing-fee treatment, cancellation charges, and when a quote is binding.
7. Higher-fee calculation beyond the initial pilot’s approved flat ₱25 price.
8. Refunds, failed deliveries, and any future changes to the approved COD cash-handling rule.
9. Cancellation eligibility/cutoffs, cancellation fees, refunds, and who can cancel at each state.
10. Lifecycle semantics, runner/customer confirmation requirements, completion timing, issue states, resolution authority, and service-level expectations.
11. Number of simultaneous active assignments per runner, queue ordering, request expiry, reassignment, and runner no-show handling.
12. Which fields appear before acceptance and after assignment; privacy rules for precise addresses, contact information, location tracking, and handoff notes.
13. Issue reason codes, evidence attachments, response targets, dispute process, and resolution options.
14. Operations role provisioning, least-privilege access, searchable fields, retention, audit logging, and export/report access.
15. Data retention and deletion, account deletion behavior, privacy notices, consent, and any legal/compliance requirements for the operating location.
16. Notifications and support channels, including whether email, SMS, push, or in-app messages are part of the pilot.
17. API page size/sort defaults, rate limits, idempotency-key policy, and whether any public health endpoint is needed.

## Implementation boundary for B1–B5

B1 documented the repository and proposed the API contract. B3 added the initial Supabase schema, token verification, and self-profile routes. B4 added customer request creation, list, detail, validation, and an atomic creation history event. B5 added courier queue, acceptance, lifecycle, issue reporting, and request event history. Any authenticated account may use courier features. Phases 6 and 7 add database-protected operations summary/request/COD views, admin cancellation/reassignment/issue resolution, and an idempotent customer-COD cash collection record for delivered requests. The ₱25 fee and named pilot area are approved; the manual COD allocation is ₱21 (84%) to the courier and ₱4 (16%) to Knights Delivery, with remittance outside the application. Applying migration `20261129150000_approve_manual_cod_settlement.sql` enables request posting after preceding migrations; apply migration `20261130100000_operations_actions.sql` to activate admin mutations. Apply migration `20261209000000_delivery_pin_verification.sql` to enable the Delivery PIN flow; `mark_delivered` lifecycle calls are then rejected and completion requires `verify-pin`. The frontend is connected to these APIs for the customer tracking PIN card and rider handoff modal; there is no admin UI or delivery-photo proof integration.
