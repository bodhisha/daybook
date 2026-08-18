# Marigold Daybook

A daily habit tracker and gratitude journal with accounts, so it follows you
across devices, plus a friends board showing everyone's current streaks.

- **Habits** — tick-off habits, counting habits (8 glasses of water, 10 pages),
  activity chips for movement, and any custom habit you add.
- **Journal** — three gratitude lines, a mood, and a note to self each day.
- **Rhythm** — per-habit streaks, a 30-day count, and an 11-week grid.
- **Friends** — add people by username; each side confirms. Friends see habit
  names, current streaks, and whether you marked today. **Gratitude, mood and
  notes are never shared** — no policy or function in the database exposes
  `public.journal` to another account.

Next.js 15 (App Router) · Supabase (Postgres + Auth) · plain CSS.

---

## Setup

### 1. Create a Supabase project

Go to [supabase.com](https://supabase.com), create a free project, and wait for
it to finish provisioning.

### 2. Create the tables

In the Supabase dashboard, open **SQL Editor → New query**, paste the whole of
[`supabase/schema.sql`](supabase/schema.sql), and run it. This creates the
tables, the row-level security policies, the streak functions, and a trigger
that gives every new account four starter habits.

### 3. Add your keys

Copy `.env.local.example` to `.env.local` and fill in both values from
**Project Settings → API**:

```bash
cp .env.local.example .env.local
```

```
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-public-key
```

The anon key is meant to be public — row-level security is what protects the
data. Never put the `service_role` key in this file.

### 4. Run it

```bash
npm run dev
```

Open http://localhost:3000 and create an account.

> **Email confirmation:** Supabase asks new accounts to confirm by email by
> default. While testing on your own, turn it off under **Authentication →
> Sign In / Providers → Email → Confirm email**. Leave it on in production.
>
> When it is on, set **Authentication → URL Configuration → Site URL** to your
> deployed URL and add `https://your-app.vercel.app/auth/callback` to the
> redirect allow list.

---

## Deploying

Push the repo to GitHub, then import it at [vercel.com](https://vercel.com).
Add the same two environment variables in the Vercel project settings and
deploy. Vercel runs Node 22, which is what `@supabase/supabase-js` wants —
locally you are on Node 18, which works but prints a deprecation warning.

---

## How the data is laid out

| Table | What it holds | Who can read it |
| --- | --- | --- |
| `profiles` | username, display name | any signed-in user (so friends can find you) |
| `habits` | name, kind, goal, icon, `is_public` | only you |
| `entries` | one row per habit per day, with the value | only you |
| `journal` | gratitude, mood, note | **only you, always** |
| `friendships` | requester, addressee, status | the two people involved |

Friends never query your tables directly. They call `friend_streaks(date)`,
which returns only the habit name, icon, streak length, and whether today is
marked — and only for habits you left set to public. Untick "Show this streak
to my friends" on any habit to keep it off the board.

`habit_streak()` counts back from today, or from yesterday if today is not
marked yet, so an unfinished day never reads as a broken streak.
