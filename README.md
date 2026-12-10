# VOIDJUMP.IO — Obscurity Space Trivia

Fast-paced trivia inspired by *krillion.io*, featuring Solo Endless, Daily Missions, Multiplayer Rooms (up to 4 players with public rooms or private invite links), 4 difficulty levels (**Easy**, **Medium**, **Hard**, **Abyss**), and 24/7 server-side activity logging in **Supabase**.

---

## Architecture Overview

- **Frontend**: React + TypeScript + Vite (`src/`)
- **Backend + WebSockets**: Node HTTP + `ws` server (`server/index.ts`)
- **Activity Logging (24/7 Cloud)**: Written directly by the Render backend into Supabase (`public.activity_logs`) via `server/activityLogger.ts` and `server/supabaseClient.ts` — no local scripts or open PC required.

Logged events include:
- `player_registered`, `play_time_recorded`
- `room_created`, `room_deleted`, `invite_created`, `invite_used`, `difficulty_changed`
- `player_joined`, `player_left`
- `game_started`, `score_updated`, `answer_rejected`, `round_revealed`, `game_finished`

---

## 1. Supabase Setup (Free Tier)

1. Go to [Supabase](https://supabase.com/) and create a free project.
2. Open **SQL Editor** in your Supabase dashboard and run the migration file:
   [`supabase/migrations/001_create_activity_logs.sql`](supabase/migrations/001_create_activity_logs.sql)
3. Verify the table `public.activity_logs` exists under **Table Editor** with columns:
   - `id` (`uuid`, primary key)
   - `timestamp` (`timestamptz`)
   - `player_id` (`text`)
   - `player_name` (`text`)
   - `room_id` (`text`)
   - `event_type` (`text`)
   - `event_data` (`jsonb`)
4. In Supabase Dashboard -> **Project Settings -> API**, copy:
   - **Project URL** -> `SUPABASE_URL`
   - **service_role secret key** -> `SUPABASE_SERVICE_ROLE_KEY` *(recommended so RLS stays locked to browsers while the Render backend can write & read logs securely)*

---

## 2. Local Development Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` (gitignored) and fill in your values:
   ```env
   SUPABASE_URL=https://your-project-ref.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
   ADMIN_KEY=choose-a-strong-secret-key
   ```
3. Run both backend and Vite frontend:
   ```bash
   npm run dev
   ```
4. Run unit tests and production build:
   ```bash
   npm test
   npm run build
   ```

---

## 3. Deploying to Render (24/7 Logging)

1. Push your latest code to GitHub:
   ```bash
   git add .
   git commit -m "Use server-side Supabase activity logging and fix room invites"
   git push
   ```
2. In your **Render Dashboard** for the service:
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm start`
3. Open **Environment** in Render and add these environment variables:
   - `SUPABASE_URL` = your Supabase Project URL
   - `SUPABASE_SERVICE_ROLE_KEY` = your Supabase `service_role` key *(keep secret; never expose to frontend)*
   - `ADMIN_KEY` = your secret admin key for protected `/api/admin/*` endpoints
4. Trigger a deploy (or wait for auto-deploy from GitHub). From now on, every player who visits your Render URL has their activity recorded 24/7 directly in Supabase — even when your PC, VS Code, and terminal are completely off.

---

## 4. Protected Admin API Endpoints

All `/api/admin/*` endpoints require your `ADMIN_KEY` via either header `x-admin-key: <ADMIN_KEY>` or `Authorization: Bearer <ADMIN_KEY>`.

### Existing Endpoints (Preserved)
- **Aggregated Activity Summary (from Supabase)**:
  ```bash
  curl -H "x-admin-key: YOUR_ADMIN_KEY" https://voidjump.onrender.com/api/admin/activity
  ```
- **Live SSE Stream**:
  ```bash
  curl -N -H "x-admin-key: YOUR_ADMIN_KEY" https://voidjump.onrender.com/api/admin/activity/stream
  ```

### New Filterable Log Explorer Endpoint (`GET /api/admin/logs`)
Supports filtering by `player`, `room`, `event_type`, and date range (`from` / `to`), plus `limit` (default `100`, max `500`) and `offset`:

- List latest logs:
  ```bash
  curl -H "x-admin-key: YOUR_ADMIN_KEY" "https://voidjump.onrender.com/api/admin/logs?limit=50"
  ```
- Filter by player name or player ID:
  ```bash
  curl -H "x-admin-key: YOUR_ADMIN_KEY" "https://voidjump.onrender.com/api/admin/logs?player=Piyush"
  ```
- Filter by room code:
  ```bash
  curl -H "x-admin-key: YOUR_ADMIN_KEY" "https://voidjump.onrender.com/api/admin/logs?room=HAGV24"
  ```
- Filter by date range and event type:
  ```bash
  curl -H "x-admin-key: YOUR_ADMIN_KEY" "https://voidjump.onrender.com/api/admin/logs?from=2026-12-10&to=2026-12-10&event_type=game_finished"
  ```
