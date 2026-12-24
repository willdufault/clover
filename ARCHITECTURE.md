# Clover architecture

Single prod environment in `us-east-1`. Requests flow SPA → Cognito (login) → API Gateway → Lambda → DynamoDB. Terraform manages the API and auth. The frontend deploys to GitHub Pages (`https://willdufault.dev/clover/`) from `main` via `.github/workflows/pages.yml`.

## Components

- **Frontend**: React SPA.
- **Auth**: Cognito user pool with Google as the only sign-in method. Any Google account can sign in, and Cognito creates its user on first sign-in (self sign-up stays off, so there are no password accounts). The Google identity provider requests `openid email` and maps `email` to `email` and `sub` to the username. Public app client: code grant + PKCE, no secret, scopes `openid email`, callback/logout URLs `<origin>/clover/` for each of `app_origins` (localhost, `willdufault.dev`, `willdufault.github.io`). On load, `oidc-client-ts` exchanges any `?code=` for tokens, then `AuthGate` renders the app, or a signed-out screen when there is no usable token. Nothing redirects automatically: "Sign in with Google" goes to `/oauth2/authorize` with `identity_provider=Google`. It uses the user pool issuer for discovery, stores the user in `localStorage`, renews an expired access token via the refresh token before the API call, and revokes the refresh token on logout. Logout ends the app and Cognito sessions, not the Google one. The SPA sends the **access token** as `Authorization: Bearer`; the authorizer matches its `client_id` claim against the audience. Id tokens last 12h, access tokens 1h. A failed refresh or a 401 removes the stored user, which shows the signed-out screen; a failed callback shows it with an error.
- **API**: API Gateway HTTP API. Cognito JWT authorizer on every route requiring the `openid` scope (rejects id tokens, which have no `scope` claim). One Lambda proxy integration (payload v2). CORS allows `app_origins`, methods `GET POST PATCH DELETE`, headers `authorization content-type`. `$default` stage throttles at 100 rps, burst 100.
- **Lambda** (`clover-api`): Python 3.14, arm64, 30s timeout, stdlib + boto3 from the runtime. `backend/` is zipped by `archive_file`. Env: `TABLE_NAME`. IAM scoped to the table. Logs kept 7 days.
- **DynamoDB**: one table (`clover-tasks`), on-demand. No PITR or deletion protection (also none on the user pool): personal app, data is low-stakes.

## Backend code

- `index.py`: `handler` looks up `event["routeKey"]`, reads user id from JWT claim `sub`, maps `ApiError` to `{"error": ...}`.
- `handlers.py`: one `(event, user_id)` function per route, plus limit and parent checks.
- `api.py`: `ApiError`/`StaleError`, responses, JSON body parsing.
- `schema.py`: limits, field validation, id and patch parsing.
- `db.py`: table client, item helpers, transactions with retry, create/update/delete.
- `tests/`: pytest with moto-mocked DynamoDB.

## Data model

- `PK` = user id (Cognito `sub`), `SK` = `LIST#<id>` | `TASK#<id>` | `STEP#<id>` | `META`, id = `uuid.uuid7()`.
- Meta: `version` (number), one per user.
- List: `name`, `order`.
- Task: `title`, `stage` (`open|inProgress|waiting|done|cancelled`, default `open`), `due` (ISO date or null), `priority` (`low|medium|high`, default `medium`), `isAddedToToday` (default false), `listId` (null = no list), `order`, `repeat` (`daily|weekly|monthly` or null, default null).
- Repeat needs a due date; clearing `due` clears `repeat`. Whenever `repeat` is set, or `due` changes on a repeating task, the server stores `repeatDay` (day of month of `due`) and `isRepeatEndOfMonth` (`due` is the month's last day); whenever `repeat` ends up null, both are null. Both are returned by the API but can't be set by the client.
- Marking a repeating task `done` resets it instead: `due` moves forward from the current due date (monthly: `repeatDay`, clamped to the month's length, or the last day if `isRepeatEndOfMonth`) until it is after the client's today, `stage` goes back to `open`, and all its steps go back to `open`. No history is kept. Cancelling does not advance.
- Step: `taskId`, `title`, `stage` (same enum and default as task), `order`. `taskId` is set on create and can't be patched.
- `order`: integer, required on POST, settable on PATCH. Lists sort ascending, steps ascending within their task, tasks ascending within their list (the task view shows them reversed, highest first). Ties keep load order.
- Every request loads all of a user's items with one strongly consistent Query (`ConsistentRead=True`, no pagination; worst case ~210 items).

## Concurrency

- Writes that change counts or parents (creates, `PATCH /tasks` changing a task's `listId`, `DELETE /lists`/`/tasks`) bump `META.version` in their transaction, conditioned on it being unchanged since the read (or absent). On mismatch the route re-runs from the read, up to 3 tries, with the same backoff and jitter as below. This keeps count limits and parent existence strict under concurrency.
- PATCH transactions are also tried up to 3 times with backoff and jitter on `TransactionConflict`.
- Failing every attempt returns 409 `Concurrent update`.

## API

All JSON. Items are returned as `{id, ...fields}`. Every write returns all three keys `lists`, `tasks`, `steps` (empty arrays when none): POST/PATCH list the created or changed items, DELETE lists the removed ids.

| Route | Behavior |
|---|---|
| `GET /data` | 200 `{"lists": [...], "tasks": [...], "steps": [...]}` |
| `POST /lists`, `/tasks`, `/steps` | Body: one item's fields (defaults filled). Checks limits and that `listId`/`taskId` exists. One `TransactWriteItems`: Put + META bump. 201 `{"lists": [...], "tasks": [...], "steps": [...]}` with the created item under its kind. |
| `PATCH /lists`, `/tasks`, `/steps` | Body: `[{"id": ..., ...fields}]`, 1–99 unique ids, partial fields. All-or-nothing: one `TransactWriteItems` that SETs only given fields (condition `attribute_exists(PK)`), plus a META bump if any task moves into a list. Id-only patches are skipped. 200 `{"lists": [...], "tasks": [...], "steps": [...]}` with full updated items under their kind, in request order. Tasks only: completing a repeating task requires `?today=YYYY-MM-DD` (client's local date); the task is saved first in the transaction, then its closed steps are reopened separately (see the delete cascade) and returned in `steps` (steps deleted meanwhile are skipped). |
| `DELETE /lists`, `/tasks`, `/steps` | Body: `{"ids": [...]}`, 1–99 unique. Cascades list → its tasks → their steps, and task → its steps. Lists/tasks: one `TransactWriteItems` {META bump, Delete parents} first, then batch delete children. Steps: batch delete, plus any orphan steps (task gone, e.g. after a crash mid-cascade). Ids already gone are skipped, so retries are safe. 200 `{"lists": [ids], "tasks": [ids], "steps": [ids]}` of everything removed, including cascaded children and swept orphan steps. Restarting a repeating task follows the same pattern, task then its steps: a failure in between leaves the task restarted with its steps still checked. |

Errors (`{"error": "..."}`; nothing is written):

- 400: bad JSON, bad body shape, bad/duplicate ids, unknown, invalid or missing field, repeat without due (`Repeat requires a due date`), bad or missing `today` (`Invalid today`).
- 404: unknown route, PATCH id not found, referenced `listId`/`taskId` not found.
- 409: limit reached (including a PATCH batch moving too many tasks into a list), or concurrent update after retries (`Concurrent update`).
- 500: unexpected error (`Internal error`).

## Limits

Defined once in `shared/limits.json`. Both apps reach it through a `shared` folder symlink (`backend/shared`, `frontend/src/shared`), so the Lambda zip includes it. `backend/schema.py` reads it; the frontend uses the text limits as input `maxLength`. Stage, priority and repeat values live in `shared/enums.json` the same way.

- Per user: 10 lists, 99 tasks, 100 steps.
- Per parent: 20 tasks per list, 10 steps per task. Tasks with no list count only toward the user cap.
- Count limits apply on create, and on task PATCH when `listId` changes (checked against the whole batch).
- Text: list `name` ≤ 50 chars, task/step `title` ≤ 100 chars, not blank.
- Batch size: 1–99 ids per PATCH/DELETE (`batch_max`; transactions cap at 100 actions and META takes one).

## Frontend data flow

- `GET /data` once on load, then group steps under tasks. Sorting is in the UI.
- Not optimistic: await each call, then apply the server response (creates use the server id). Every write goes through one of two helpers: changes are merged by id into lists, tasks and each task's steps (by `taskId`), adding new ones; removed ids are dropped. The UI never derives cascades or recurrence itself. On error, state is unchanged and the error is shown.
- Lists, tasks and steps are sorted by `order` on load and after every server response. A new list gets the highest list `order` + 1, a new task the highest `order` of all tasks + 1, and a new step the highest `order` of its task's steps + 1.
- Drag-and-drop reorder: the drop computes the new order of the one visible group (lists, the current view's tasks, or the open task's steps), then sends one `PATCH` with `{id, order: index}` for each item whose `order` changed. The UI updates from the response. Tasks in smart lists or a sorted view can't be reordered.
- Dropping a task on a sidebar list is a `PATCH /tasks` of `listId` and an `order` below the target list's lowest, so it shows at the bottom. Dropping on Today sets `isAddedToToday`.
