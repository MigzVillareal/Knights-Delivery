# Knights Delivery frontend

The Knights Delivery React + Vite application. It connects to the configured API for authentication, requests, courier queues, and delivery lifecycle updates.

## Start locally

From the `frontend/` directory:

```sh
npm install
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173`).

Create a production build with `npm run build`.

## Delivery status integration

The student live-tracking timeline is defined in `src/data.js` (`STAGES`) and rendered by `src/pages/tracking_page/TrackingPage.jsx`. Courier status prompts and actions are in `src/pages/courier_page/CourierPage.jsx`. API statuses are normalized and mapped to timeline steps in `src/api/requests.js` (`STATUS_STAGE_MAP`).

The current frontend uses the existing lifecycle API actions:

- Accepting an order changes it to `accepted`.
- The courier's **Mark picked up & start delivery** action calls `start`, changing the request to `in_progress`.
- Marking it delivered calls `mark_delivered`, changing it to `delivered`.

Until the API exposes separate pickup milestones, the UI infers **Courier heading to pickup** from `accepted`, and **Order picked up · heading to drop-off** from `in_progress`. These labels are not independent server-recorded events, so the frontend cannot know exactly when the courier starts toward the pickup or collects the order.

For distinct, accurate milestones, the backend should persist and return separate statuses through both the student's request endpoints and the courier's assigned-queue endpoint. Suggested progression:

| Backend status | Student/courier milestone |
|---|---|
| `accepted` | Courier accepted |
| `heading_to_pickup` | Courier heading to pickup |
| `picked_up` | Order picked up |
| `in_progress` | Courier heading to drop-off |
| `delivered` | Delivered |

The courier should be able to advance `accepted` → `heading_to_pickup` → `picked_up` → `in_progress` → `delivered`, with each transition validated and persisted by the API. Once these statuses are available, update `STATUS_STAGE_MAP` and the courier lifecycle controls to use the returned statuses rather than inferring pickup progress from `accepted` or `in_progress`.
