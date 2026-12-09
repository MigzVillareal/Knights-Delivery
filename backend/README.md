# Knights Delivery Backend

## Local setup

1. Install the supported Node.js version used by the project.
2. From `backend/`, install dependencies with `npm install`.
3. Copy `.env.example` to `.env`. Set `PORT`, `NODE_ENV`, `CORS_ORIGINS`, and `JSON_BODY_LIMIT` for your local environment. For profile routes, also set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` from a non-production Supabase project. For local frontend development, use `http://localhost:5173` as an allowed origin. The server defaults to port `5000`, development mode, both local frontend origins (`5173` and `3000`), and a `100kb` JSON limit when settings are omitted.
4. Start the API using `npm run dev` or `npm start`.
5. Check `GET http://localhost:5000/api/v1/health` for a secret-free health response. `GET /` remains available for compatibility.

The API exposes health, own-profile, customer request, runner queue/acceptance, lifecycle, issue, request-history, COD collection, and protected operations endpoints. Any authenticated account may use courier features; assignment and request ownership remain enforced by the API and database policies. Do not add secrets to `.env.example` or commit `.env`.

## Environment variables

| Name | Purpose | Default |
|---|---|---|
| `PORT` | HTTP listen port, integer from 1 through 65535. | `5000` |
| `NODE_ENV` | Runtime mode: `development`, `test`, or `production`. | `development` |
| `CORS_ORIGINS` | Comma-separated explicit HTTP(S) origins. | `http://localhost:5173,http://localhost:3000` |
| `JSON_BODY_LIMIT` | Express JSON parser size limit, such as `100kb` or `1mb`. | `100kb` |
| `SUPABASE_URL` | Supabase project URL used by Auth and the PostgREST API. | Not configured |
| `SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key used with the user's access token. Never use a secret/service-role key here. | Not configured |

`MONGO_URI` is legacy and unused. The B3 profile API uses the configured Supabase project with the caller's access token; it does not use a service-role key.

## Commands

- `npm start` — start the server.
- `npm run dev` — start with nodemon.
- `npm test` — run backend API tests using Node's built-in test runner.

## Supabase schema

The schema is in `../supabase/migrations/`. Install the Supabase CLI, authenticate with `supabase login`, link the intended project with `supabase link --project-ref <project-ref>`, review the pending change with `supabase db push --dry-run --remote`, then apply it with `supabase db push --remote`. Migration `20261024000000_remove_runner_eligibility.sql` removes the courier eligibility gate and API application flow while retaining existing application records as inaccessible legacy data. Migration `20261129000000_request_fee_policy.sql` creates the protected fee-policy row. Migration `20261129120000_student_verification.sql` adds private student-ID submissions; `20261129130000_approve_pilot_fee_and_area.sql` records the ₱25 price and named pilot area; `20261129140000_operations_cod.sql` adds protected operations views and COD cash collection records; `20261129150000_approve_manual_cod_settlement.sql` approves the documented manual COD split and enables request posting once all earlier policy migrations are applied; `20261130100000_operations_actions.sql` adds admin cancellation, reassignment, and issue resolution; and `20261209000000_delivery_pin_verification.sql` adds server-verified Delivery PINs, completion lockout, and PIN rotation on reassignment. Review the dry run before applying migrations to production. SQL policy tests are in `../supabase/tests/` and can be run with `supabase test db` after the local Supabase stack is available.

The API accepts a Supabase Auth access token in `Authorization: Bearer <token>`. Sign-up and sign-in remain in the Supabase Auth client. Profile endpoints are `GET /api/v1/profile` and `PATCH /api/v1/profile`; updates accept `displayName` and `phone` only. The backend verifies the token with Supabase Auth and performs profile reads/writes with the same user token so database row policies remain in force.

Courier access is available to any authenticated account; there is no runner application or eligibility review route. The runner queue returns a restricted, generic summary with no precise addresses or customer contact details. A successful acceptance is transactional with its Delivery PIN and history event, and only one runner can win. Precise fulfillment fields and customer contact data are available only to the assigned runner. Lifecycle actions are limited to `start`; completion requires the assigned runner to submit the customer’s four-digit PIN through `POST /api/v1/requests/:requestId/verify-pin`. The owning customer retrieves it through `GET /api/v1/requests/:requestId/delivery-pin` while the request is accepted or in progress. PINs use bcrypt hashing, AES-256 encryption at rest, five-attempt lockout, a 24-hour expiry, and are deleted after successful verification. Request owners may report an issue while the request is accepted, in progress, or delivered. Request events are read through `GET /api/v1/requests/:requestId/events` by the customer or assigned runner.

Request pricing for the initial pilot is exactly ₱25, split as ₱21 (84%) for the courier and ₱4 (16%) for Knights Delivery. For COD, the courier collects ₱25 cash from the customer. The courier keeps ₱21 and remits ₱4 to Knights Delivery separately in cash or GCash; that remittance occurs outside the application and is neither initiated nor tracked here. The app records only the customer's cash payment after the assigned courier marks the request delivered. This is not online payment processing. The named initial service area is Ateneo de Naga University and Ateneo Avenue; precise geographic boundaries are not enforced. The fee policy has no calculation for amounts above ₱25. Migration `20261129150000_approve_manual_cod_settlement.sql` records this approved handling rule and enables request posting after it and the preceding policy migrations are applied. These settings are in the protected `public.request_fee_policy` row and can only be changed by a trusted database operator. The customer item estimate is separate and never determines the delivery fee or courier share. Existing unquoted open requests remain held from the courier queue. Delivery-photo evidence is not part of COD collection and remains a separate frontend/backend feature.

### COD collection and operations endpoints (Phases 6–7)

`POST /api/v1/requests/:requestId/cod/collection` is for the assigned courier after the request is `delivered`. Send an empty body (or `{}`). The API derives the fixed ₱25 amount and ₱21/₱4 split from the stored quote; clients cannot choose an amount, claim a remittance, or mark GCash as an in-app payment method. Repeating the call returns the same collection record. It creates one history event and one COD record. This record means the courier collected cash from the customer; it does not mean the courier has remitted Knights Delivery's ₱4 share.

Operations endpoints require a signed-in user listed in `public.operations_admins`, provisioned by a trusted database operator. Client users cannot grant themselves access. Only add trusted operators because these routes expose customer and courier contact details.

| Method and path | Purpose |
|---|---|
| `GET /api/v1/operations/summary` | Request counts and COD collection totals. |
| `GET /api/v1/operations/requests?limit=50` | Recent requests, customer/courier details, quote, and COD collection status. `limit` is 1–100. |
| `GET /api/v1/operations/cod-collections?limit=50` | Customer COD collection history and the ₱21/₱4 allocation. Does not show or track courier remittance. `limit` is 1–100. |
| `POST /api/v1/operations/requests/:requestId/cancel` | Cancel a request in `awaiting_policy`, `open`, `accepted`, or `in_progress`; requires `{ "reason": "..." }`. Delivered/completed/cancelled/resolved/issue-reported requests cannot be cancelled. |
| `POST /api/v1/operations/requests/:requestId/reassign` | Reassign an `accepted` or `in_progress` request to a user with an existing profile; requires `{ "courierId": "...", "reason": "..." }`. Current status is preserved. |
| `POST /api/v1/operations/requests/:requestId/resolve-issue` | Resolve only an `issue_reported` request; requires `{ "resolution": "..." }` and sets status to `resolved`. |

Each successful admin action writes an event with the acting admin, prior/next status, and reason or resolution. The database rejects unauthorized users and invalid state transitions atomically. To provision an operator:

1. Create or select the user's email/password account under Supabase **Authentication → Users**.
2. In the SQL editor, verify the account exists: `select id, email from auth.users where lower(email) = lower('admin@adnu.edu.ph');`.
3. Add that account using its email: `insert into public.operations_admins (user_id) select id from auth.users where lower(email) = lower('admin@adnu.edu.ph') on conflict (user_id) do nothing;`.
4. The operator signs in through the app to receive their own JWT. Never share their password or JWT with a developer; the operator can use their own session when calling the API.

The profile screen connects to the student verification endpoints. Ordering and operations remain mockups, so backend deployment alone does not provide an end-to-end ordering/operations UI or real fulfillment.

## Student email and ID verification (Phase 3)

Supabase Auth remains responsible for signup, sign-in, and email OTP/confirmation. Enable **Confirm email** in Supabase Auth settings; the API uses Supabase's `email_confirmed_at` as the authoritative state. Passwords and OTP codes are never stored by this API.

`GET /api/v1/profile/student-verification` returns the signed-in caller's email-confirmation state, whether a GBox domain is configured, whether the caller's email matches it, and the caller's student-ID review status. `PUT /api/v1/profile/student-verification` accepts only `{ "studentId": "..." }`; the ID is stored privately as `pending` and responses expose only its last four characters. RPCs derive the owner from `auth.uid()`. Users cannot directly read raw IDs or set their own review status.

The approved GBox domain is deliberately unset in `public.student_verification_policy`. After product approval, a trusted database operator can set the exact value in the Supabase SQL editor with `update public.student_verification_policy set gbox_email_domain = lower(btrim('<approved-domain>')) where singleton = true;`. Submissions return `503 GBOX_DOMAIN_NOT_CONFIGURED` until then. Do not insert a guessed domain. Student-ID format, reviewer workflow, resubmission, retention/deletion, and which product features require verification remain undecided. This phase does not gate existing request or courier features.
