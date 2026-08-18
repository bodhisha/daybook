// End-to-end check against your real Supabase project.
//
//   npm run verify
//
// Creates two throwaway accounts, exercises the whole flow, and — most
// importantly — checks that one account cannot read the other's journal.
// Requires "Confirm email" to be OFF (Authentication → Sign In / Providers).
//
// Talks to the REST endpoints with plain fetch: no supabase-js, so it runs
// on any Node with fetch (18+) and never touches the realtime client.

import { readFileSync } from "node:fs";

const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split("\n")
    .filter((l) => l.trim() && !l.trim().startsWith("#"))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    })
);

const BASE = env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!BASE || !KEY) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local");
  process.exit(1);
}

let failures = 0;
function check(label, ok, detail) {
  console.log(`${ok ? "  ok  " : " FAIL "} ${label}${detail && !ok ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function shiftDay(key, n) {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + n);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

async function rest(token, path, { method = "GET", body, prefer } = {}) {
  const res = await fetch(`${BASE}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(prefer ? { Prefer: prefer } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${text.slice(0, 200)}`);
  return data;
}

async function signUp(username) {
  const email = `daybook.${username}@example.com`;
  const password = "test-" + Math.random().toString(36).slice(2) + "-Aa1!";
  const res = await fetch(`${BASE}/auth/v1/signup`, {
    method: "POST",
    headers: { apikey: KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, data: { username } }),
  });
  const json = await res.json();

  if (!res.ok) throw new Error(`signup failed (${res.status}): ${json.msg || json.error_description || JSON.stringify(json)}`);
  if (!json.access_token) {
    throw new Error(
      "Signup returned no session — email confirmation is still ON.\n" +
        "  Turn it off while testing: Authentication → Sign In / Providers → Email → Confirm email."
    );
  }
  return { token: json.access_token, userId: json.user.id, email, username };
}

const stamp = Date.now().toString(36);
const t = today();

console.log(`\nMarigold Daybook — verifying against ${BASE}\n`);

const A = await signUp("t" + stamp + "a");
const B = await signUp("t" + stamp + "b");
console.log(`  created two throwaway accounts (${A.username}, ${B.username})\n`);

console.log("Account setup");
const habits = await rest(A.token, "habits?select=*&order=created_at.asc");
check("signup trigger seeds four starter habits", habits.length === 4, `got ${habits.length}`);
const [profile] = await rest(A.token, `profiles?select=username&id=eq.${A.userId}`);
check("profile row created with chosen username", profile?.username === A.username, `got ${profile?.username}`);

if (habits.length !== 4) {
  console.log("\nCannot continue without the seeded habits — has schema.sql been run?\n");
  process.exit(1);
}

console.log("\nMarking habits");
const water = habits.find((h) => h.name.includes("water"));
const sleep = habits.find((h) => h.name.includes("Lights out"));

await rest(A.token, "entries?on_conflict=habit_id,day", {
  method: "POST",
  prefer: "resolution=merge-duplicates",
  body: [
    { habit_id: water.id, day: t, user_id: A.userId, value: 8 },
    { habit_id: sleep.id, day: t, user_id: A.userId, value: 1 },
    { habit_id: sleep.id, day: shiftDay(t, -1), user_id: A.userId, value: 1 },
    { habit_id: sleep.id, day: shiftDay(t, -2), user_id: A.userId, value: 1 },
  ],
});
const [back] = await rest(A.token, `entries?select=value&habit_id=eq.${water.id}&day=eq.${t}`);
check("counting habit saves and reads back", back?.value === 8, `got ${back?.value}`);

console.log("\nJournal");
await rest(A.token, "journal?on_conflict=user_id,day", {
  method: "POST",
  prefer: "resolution=merge-duplicates",
  body: {
    user_id: A.userId,
    day: t,
    gratitude: ["a quiet morning", "my sister called", "rain later"],
    note: "private note",
    mood: 4,
  },
});
const [mine] = await rest(A.token, `journal?select=*&day=eq.${t}`);
check("gratitude, mood and note save for the author", mine?.mood === 4 && mine?.gratitude?.length === 3);

console.log("\nPrivacy boundaries (the important part)");
const peekJournal = await rest(B.token, `journal?select=*&user_id=eq.${A.userId}`);
check("a stranger cannot read your journal", peekJournal.length === 0, `saw ${peekJournal.length} rows`);
const peekHabits = await rest(B.token, `habits?select=*&user_id=eq.${A.userId}`);
check("a stranger cannot read your habits table", peekHabits.length === 0, `saw ${peekHabits.length} rows`);
const peekEntries = await rest(B.token, `entries?select=*&user_id=eq.${A.userId}`);
check("a stranger cannot read your entries table", peekEntries.length === 0, `saw ${peekEntries.length} rows`);

console.log("\nFriends");
const [found] = await rest(B.token, `profiles?select=id&username=eq.${A.username}`);
check("you can be found by username", found?.id === A.userId);

await rest(B.token, "friendships", {
  method: "POST",
  body: { requester: B.userId, addressee: A.userId },
});
check("friend request sends", true);

const beforeAccept = await rest(B.token, "rpc/friend_streaks", {
  method: "POST",
  body: { p_today: t },
});
check("nothing is shared before the request is accepted", beforeAccept.length === 0, `got ${beforeAccept.length}`);

const [incoming] = await rest(A.token, "friendships?select=id&status=eq.pending");
await rest(A.token, `friendships?id=eq.${incoming.id}`, {
  method: "PATCH",
  body: { status: "accepted" },
});

const board = await rest(B.token, "rpc/friend_streaks", { method: "POST", body: { p_today: t } });
check("friend board shows your habits after accepting", board.length === 4, `got ${board.length}`);

const sleepRow = board.find((r) => r.habit_id === sleep.id);
check("streak counts three consecutive days", sleepRow?.streak === 3, `got ${sleepRow?.streak}`);
check("today shows as marked", sleepRow?.done_today === true);
check(
  "friend board carries no journal content",
  board.every((r) => !("note" in r) && !("gratitude" in r) && !("mood" in r))
);

const stillHidden = await rest(B.token, `journal?select=*&user_id=eq.${A.userId}`);
check("even an accepted friend cannot read your journal", stillHidden.length === 0, `saw ${stillHidden.length} rows`);

console.log("\nPer-habit privacy");
await rest(A.token, `habits?id=eq.${sleep.id}`, { method: "PATCH", body: { is_public: false } });
const trimmed = await rest(B.token, "rpc/friend_streaks", { method: "POST", body: { p_today: t } });
check("a habit marked private drops off the board", trimmed.length === 3, `got ${trimmed.length}`);
check("the other habits stay", trimmed.some((r) => r.habit_id === water.id));

console.log(
  failures === 0
    ? `\nAll checks passed.\n\nTwo test accounts are left in your project (${A.email}, ${B.email}).\nDelete them under Authentication → Users when you are done.\n`
    : `\n${failures} check(s) failed. See above.\n`
);

process.exit(failures === 0 ? 0 : 1);
