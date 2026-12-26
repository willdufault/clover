# AGENTS.md

See @README.md for the stack and layout.

## Verification

Exercise the behavior you changed, not just the build. Report what you ran and the result. Add or update tests for behavior changes, not for copy, styling, or layout. Changes to `shared/` need both frontend and backend checks. CI runs these checks (except `terraform plan`) on pushes to `stage`.

### Frontend (from `frontend/`)

- `npm test`, `npm run lint`, `npm run format:check`, `npm run build`
- Format with `npm run format` (oxfmt), never Prettier.
- UI changes: run `npm run e2e` covering the changed interaction, not just page load. Fail on console errors. Screenshot the change and check it.
- PR evidence: record with Playwright `video: 'on'`, then convert to GIF: `ffmpeg -i video.webm -vf "fps=25,scale=<width>:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse" <name>.gif`

### Backend (from `backend/`)

- `uv run pytest -q`, `uv run ruff check --ignore-noqa .`, `uv run ruff format --check .`, `uv run ty check`

### Infra (from `infra/`)

- `terraform fmt -check`, `terraform init -backend=false`, `terraform validate`
- With credentials, run `terraform plan` and check for unexpected changes, especially replacements and destroys.

## Setup

- Dev server: `npm run dev` from `frontend/`, at http://localhost:5173/clover/.
- `frontend/.env` is committed. Its values come from Terraform outputs: `VITE_API_URL` = `api_url`, `VITE_COGNITO_URL` = `cognito_url`, `VITE_COGNITO_ISSUER` = `cognito_issuer`, `VITE_COGNITO_CLIENT_ID` = `client_id`.
- Terraform: use `AWS_PROFILE=wduf_clover`. The state bucket was created by hand. Put `google_client_id` and `google_client_secret` in `infra/terraform.tfvars` (gitignored) or `TF_VAR_*`. The secret is also stored in the state.
- Google OAuth client (web, created in Google Cloud console): authorized redirect URI is `<cognito_url>/oauth2/idpresponse`.
- `backend/scripts/delete_password_accounts.py` deletes non-Google users and any items not owned by a Google user. Dry run by default. Run from `backend/` with `AWS_PROFILE=wduf_clover uv run python scripts/delete_password_accounts.py --user-pool-id <id>`.

## Deploys

- There is only a prod environment.
- Pushes to `main` deploy the frontend to GitHub Pages. The backend and infra deploy only through `terraform apply`.
- Never run `terraform apply` or `terraform destroy` without explicit approval.

## Design

- Auth: send the Cognito access token, not the id token, which lacks the `openid` scope the routes require.
- Data: queries are unpaginated on purpose, because limits keep each user's data small. Revisit if limits grow.
- Concurrency: writes that add items, move tasks between lists, or delete parents must include the version bump. Otherwise limits and parent checks can race.
- The frontend is not optimistic: it merges each write's response and never derives cascades or recurrence itself.
- No DynamoDB PITR or deletion protection, on purpose: the data is low-stakes.
- Frontend: reference elements with `event.currentTarget` in handlers and `useRef` elsewhere. Don't search the DOM for elements we render.
- Keyboard navigation and screen readers are out of scope, on purpose. Escape and Enter-to-save stay.
