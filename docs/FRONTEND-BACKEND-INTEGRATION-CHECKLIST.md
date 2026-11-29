# Frontend–Backend Integration Readiness Checklist

Use this checklist to agree on product behavior and verify the API/UI contract before connecting the frontend to the backend. Items marked **Decision required** need an explicit product or operations answer; do not infer the policy in code. Payment processing and delivery photos are not currently implemented just because they appear in this checklist.

## 1. Agree on the end-to-end workflows

- [ ] **Decision required:** Confirm the customer journey from sign-in through request submission, matching, pickup, delivery, and request history.
- [ ] Confirm the runner journey from signed-in access through queue, acceptance, pickup, delivery, and issue reporting.
- [ ] Map every UI status and action to the API status and allowed transition. In particular, distinguish a request saved as `awaiting_policy` from one available for runners to accept.
- [ ] Agree on the terminal states and what the customer and runner see for completed, cancelled, and issue-reported requests.
- [ ] **Decision required:** Define cancellation eligibility, no-show handling, reassignment, issue resolution, and who can perform each action. Keep unsupported actions unavailable in the UI.
- [ ] Show tracking, runner identity, ETA, or “live” indicators only when the backend has supplied current, real data.

## 2. Request form and validation

- [ ] Match the form fields to the API contract: category, item/task details, pickup location, precise drop-off location, and optional handoff note.
- [ ] **Decision required:** Decide whether time windows, contact details, item restrictions, or other fields are required for the initial service area.
- [ ] Validate required fields and sensible length/format limits in the UI for usability and again on the server for correctness.
- [ ] Agree on supported categories and prohibited or restricted errands; do not allow the UI and API to accept different sets.
- [ ] Prevent accidental duplicate submissions (for example, repeated taps or retries) and show clear loading, success, validation, and recoverable error states.
- [ ] Confirm review-screen values are exactly the values submitted, and that estimates are clearly identified as non-binding until an approved backend quote exists.
- [ ] Agree which request details are visible before runner acceptance and which are revealed only to the assigned runner.

## 3. Delivery validation and photo evidence

- [ ] **Decision required:** Decide whether a runner must photograph a sealed deliverable, and at what point (such as after sealing at pickup or as proof at drop-off).
- [ ] Define what the photo proves, who can view it, whether it is shown to the customer, and what happens if a photo cannot be taken or the package cannot be sealed.
- [ ] **Decision required:** Define who verifies the seal and whether a photo is mandatory before the runner can advance the request. A photo should not silently replace customer confirmation or other proof of delivery.
- [ ] Choose allowed image types and size limits, and define upload, retry, and offline/poor-network behavior.
- [ ] If photos are approved, store image files in controlled object storage and keep only necessary metadata/reference data in the database. Specify access, retention, and deletion rules before launch.
- [ ] Ensure only authorized parties can upload or view evidence for the relevant request; avoid public image URLs and remove unnecessary location/device metadata where practical.
- [ ] Define whether delivery also requires customer confirmation, a one-time code, or another proof method, and align the UI transition with the API rule.

## 4. Functional payments and GCash readiness

- [ ] **Decision required:** Select the supported payment methods and a payment provider/gateway. GCash support requires an enabled provider integration and merchant setup; a frontend payment-method label alone cannot process a transaction.
- [ ] **Decision required:** Approve the price components, currency, estimate/quote rules, runner compensation, and any fees before collecting money or presenting a payable total.
- [ ] Have the backend produce the authoritative quote. Never trust a client-submitted amount when creating or confirming a payment.
- [ ] Define when payment is authorized/captured relative to request acceptance and completion, and the user experience for pending, successful, declined, expired, and retried payments.
- [ ] Define payment states and persist provider transaction references without storing card credentials, wallet passwords, or other payment secrets.
- [ ] Implement provider webhook verification, duplicate-event handling, and reconciliation so delayed or repeated provider notifications do not create incorrect payment state.
- [ ] **Decision required:** Define refunds, cancellation charges, partial refunds, failed delivery, disputed payments, and support ownership.
- [ ] Keep payment controls disabled or clearly unavailable until the full provider flow and approved pricing policy are in place. Do not imply that a request is paid when it is not.

## 5. Runner access and request privacy

- [x] Runner application and eligibility review removed. Courier endpoints are available to every signed-in account; request assignment and ownership checks remain server-controlled.
- [ ] Confirm the open queue contains only fields approved for pre-acceptance discovery and hides customer contact and precise private details until assignment.
- [ ] Verify that assignment is atomic: if two runners attempt to accept one request, only one succeeds and the other gets a useful recoverable message.
- [ ] Ensure customer and runner views derive from authenticated API responses, not frontend role flags or bundled example data.

## 6. API and session alignment

- [ ] Use `docs/API.md` as the shared source of truth; confirm each screen action has a supported route, HTTP method, request shape, response shape, and authorization rule.
- [ ] Document any UI-to-API field/status mapping in one adapter layer instead of scattering translations across screens.
- [ ] Confirm the standard error format and map validation, unauthenticated, forbidden, conflict, policy-not-configured, and server errors to helpful UI messages.
- [ ] Define access-token refresh and expired-session behavior, including what happens to an unsent form when the user must sign in again.
- [ ] Confirm frontend and backend environment settings (API base URL, allowed origins, Supabase project) for local, test, and production environments.
- [ ] Keep privileged Supabase credentials on the server; frontend code must use only the intended public configuration and the signed-in user session.
- [ ] Agree on pagination or limits for request history and runner queues before lists can grow beyond a small test dataset.

## 7. Screens, controls, and user feedback

- [ ] Inventory all visible buttons, links, menu items, and status actions. Each must work, be intentionally disabled with an explanation, or be removed from the connected flow.
- [ ] Check login, registration, sign-out, profile, request details, past requests, issue reporting, and runner/customer view switching against actual backend capabilities.
- [ ] Replace mock data in connected screens with API data and label any remaining example content so it cannot be mistaken for a real request or participant.
- [ ] Add loading, empty, offline/network failure, permission-denied, and retry states to every data-backed screen.
- [ ] Refresh and navigation should display server-persisted state correctly; do not rely on in-memory frontend state for requests that must persist.
- [ ] Ensure menu navigation, back behavior, and post-submit destination are consistent on phone and desktop widths.

## 8. Privacy, access, and operational readiness

- [ ] Verify customer ownership rules for request list, detail, update, cancellation, and evidence access.
- [ ] Verify any signed-in user can access the runner queue, and sensitive request fields appear only after assignment.
- [ ] Check database row policies and server authorization together; hiding a button is not access control.
- [ ] Keep credentials, access tokens, payment details, precise addresses, handoff notes, and image contents out of logs and analytics.
- [ ] Define support contact and operational steps for stuck requests, payment mismatches, runner incidents, and evidence-access requests.
- [ ] Confirm backup, retention, and deletion expectations for account, request, event, payment-reference, and photo data.

## 9. Accessibility and mobile usability

- [ ] Test the complete flow at supported phone and desktop widths, including long addresses and validation messages.
- [ ] Ensure fields have persistent labels, errors are tied to the relevant field, and keyboard focus moves to or announces errors appropriately.
- [ ] Verify menus/dialogs can be operated by keyboard and assistive technology, and touch targets are comfortable on mobile.
- [ ] Make status changes understandable without relying on color alone; provide clear text and confirmation before consequential actions.

## 10. Integration verification and release gate

- [ ] Run the flow in a non-production environment using separate customer and runner accounts.
- [ ] Verify registration/sign-in, own-profile access, create/list/detail, validation failures, and request history against the API.
- [ ] Verify policy-not-configured requests cannot be mistaken for posted jobs or enter a live runner queue.
- [ ] Verify authenticated runner access, queue privacy, competing acceptance, approved lifecycle transitions, and event history.
- [ ] If photo evidence is approved, verify upload authorization, size/type rejection, retry behavior, visibility restrictions, and transition gating.
- [ ] If payments are approved, test provider success, pending, failure, duplicate webhook, cancellation/refund, and reconciliation paths in provider test mode.
- [ ] Rehearse customer and runner tasks on a phone-sized screen and record confusing or blocked steps before inviting real participants.
- [ ] Confirm no screen claims a real payment, assignment, tracking update, or delivery unless the backend/provider has confirmed it.
- [ ] Record unresolved decisions and assign an owner and target date before enabling each dependent feature.

## Current integration boundary

The backend provides authenticated profile, customer-request, and runner operations. Request posting remains subject to the approved fee/service policy. Lifecycle, payment-provider processing, and photo-evidence behavior must be checked against the current implementation and approved decisions before being described as live.
