# VOIDJUMP.IO — Obscurity Space Trivia

Fast-paced trivia game inspired by *krillion.io*, featuring **Daily Missions**, **Endless Solo** runs, **Multiplayer Rooms** (up to 4 players with public rooms or private invite links), 4 difficulty levels (**Easy**, **Medium**, **Hard**, **Abyss**), and 120 prompts across 12 categories.

---

## Features

- **120 Prompts (30 per difficulty)** across General Knowledge, Scary & Weird, Deep Sea, Animals, Countries, Food & Drink, History, Science, Pop Culture, Myth & Lore, Tech & Gaming, and Cosmos.
- **Obscurity Distance Thrusters**: Common answers fly `+100 LY` (Orbit) up to rare picks at `+1,000 LY` (Singularity).
- **Spelling Suggestions**: Unrecognized or misspelled answers stay open while time remains and show `"DO YOU MEAN: <input> → <SUGGESTION>?"`.
- **Multiplayer Rooms & Invite Links**: Create public rooms or share private invite links (`/?room=CODE`) supporting up to 4 pilots with non-repeating prompt rotation across rematches.
- **Discovery Log & Mission Reports**: Endless Solo tracks every prompt, answer, time taken, and distance, and unlocks real cosmic/historical discoveries up to your personal best distance.

---

## Local Development Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Run both the WebSocket game server and Vite dev client:
   ```bash
   npm run dev
   ```
3. Run tests and production build:
   ```bash
   npm test
   npm run build
   ```

---

## Deploying to Render

1. Push your changes to GitHub:
   ```bash
   git add .
   git commit -m "Remove Supabase and activity tracking"
   git push
   ```
2. In your **Render Dashboard**:
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm start`
   - *(Optional)* Set `PORT` if needed (Render provides `PORT` automatically).
