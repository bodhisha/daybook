// End-to-end check against your real Supabase project.
//
//   npm run verify
//
// Creates two throwaway accounts, exercises the whole flow, and — most
// importantly — checks that one account cannot read the other's journal.
// Requires "Confirm email" to be OFF (Authentication → Sign In / Providers).

import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split("\n")
    .filter((l) => l.trim() && !l.trim().startsWith("#"))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    })
);

const URL_ = env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!URL_ || !KEY) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local");
  process.exit(1);
}

const stamp = Date.now().toString(36);
const pass = "test-" + Math.random().toString(36).slice(2) + "-Aa1!";
const people = {
  a: { username: "t" + stamp + "a", email: `daybook.${stamp}.a@example.com` },
  b: { username: "t" + stamp + "b", email: `daybook.${stamp}.b@example.com` },
};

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

async function signUp(who) {
  const client = createClient(URL_, KEY);
  const { data, error } = await client.auth.signUp({
    email: who.email,
    password: pass,
    options: { data: { username: who.username } },
  });
  if (error) throw new Error(`signUp failed: ${error.message}`);
  if (!data.session) {
    throw new Error(
      "Signup returned no session — email confirmation is still ON.\n" +
        "  Turn it off while testing: Authentication → Sign In / Providers → Email → Confirm email."
    );
  }
  return { client, userId: data.user.id };
}

console.log(`\nMarigold Daybook — verifying against ${URL_}\n`);

const A = await signUp(people.a);
const B = await signUp(people.b);
console.log(`  created two throwaway accounts (${people.a.username}, ${people.b.username})\n`);

console.log("Account setup");
const { data: habits } = await A.client.from("habits").select("*").order("created_at");
check("signup trigger seeds four starter habits", habits?.length === 4, `got ${habits?.length}`);
const { data: profile } = await A.client
  .from("profiles")
  .select("username")
  .eq("id", A.userId)
  .maybeSingle();
check("profile row created with chosen username", profile?.username === people.a.username);

console.log("\nMarking habits");
const water = habits.find((h) => h.name.includes("water"));
const sleep = habits.find((h) => h.name.includes("Lights out"));
const t = today();

await A.client.from("entries").upsert(
  { habit_id: water.id, day: t, user_id: A.userId, value: 8 },
  { onConflict: "habit_id,day" }
);
await A.client.from("entries").upsert(
  [
    { habit_id: sleep.id, day: t, user_id: A.userId, value: 1 },
    { habit_id: sleep.id, day: shiftDay(t, -1), user_id: A.userId, value: 1 },
    { habit_id: sleep.id, day: shiftDay(t, -2), user_id: A.userId, value: 1 },
  ],
  { onConflict: "habit_id,day" }
);

const { data: back } = await A.client.from("entries").select("*").eq("habit_id", water.id).eq("day", t).maybeSingle();
check("counting habit saves and reads back", back?.value === 8, `got ${back?.value}`);

console.log("\nJournal");
await A.client.from("journal").upsert(
  {
    user_id: A.userId,
    day: t,
    gratitude: ["a quiet morning", "my sister called", "rain later"],
    note: "private note",
    mood: 4,
  },
  { onConflict: "user_id,day" }
);
const { data: mine } = await A.client.from("journal").select("*").eq("day", t).maybeSingle();
check("gratitude, mood and note save for the author", mine?.mood === 4 && mine?.gratitude?.length === 3);

console.log("\nPrivacy boundaries (the important part)");
const { data: peekJournal } = await B.client.from("journal").select("*").eq("user_id", A.userId);
check("a stranger cannot read your journal", (peekJournal?.length ?? 0) === 0, `saw ${peekJournal?.length} rows`);
const { data: peekHabits } = await B.client.from("habits").select("*").eq("user_id", A.userId);
check("a stranger cannot read your habits table", (peekHabits?.length ?? 0) === 0, `saw ${peekHabits?.length} rows`);
const { data: peekEntries } = await B.client.from("entries").select("*").eq("user_id", A.userId);
check("a stranger cannot read your entries table", (peekEntries?.length ?? 0) === 0, `saw ${peekEntries?.length} rows`);

console.log("\nFriends");
const { data: found } = await B.client
  .from("profiles")
  .select("id")
  .eq("username", people.a.username)
  .maybeSingle();
check("you can be found by username", found?.id === A.userId);

const { error: reqErr } = await B.client
  .from("friendships")
  .insert({ requester: B.userId, addressee: found.id });
check("friend request sends", !reqErr, reqErr?.message);

const { data: beforeAccept } = await B.client.rpc("friend_streaks", { p_today: t });
check("nothing is shared before the request is accepted", (beforeAccept?.length ?? 0) === 0);

const { data: incoming } = await A.client.from("friendships").select("*").eq("status", "pending");
await A.client.from("friendships").update({ status: "accepted" }).eq("id", incoming[0].id);

const { data: board } = await B.client.rpc("friend_streaks", { p_today: t });
check("friend board shows your habits after accepting", (board?.length ?? 0) === 4, `got ${board?.length}`);

const sleepRow = board?.find((r) => r.habit_id === sleep.id);
check("streak counts three consecutive days", sleepRow?.streak === 3, `got ${sleepRow?.streak}`);
check("today shows as marked", sleepRow?.done_today === true);
check(
  "friend board carries no journal content",
  board?.every((r) => !("note" in r) && !("gratitude" in r) && !("mood" in r))
);

const { data: stillHidden } = await B.client.from("journal").select("*").eq("user_id", A.userId);
check("even an accepted friend cannot read your journal", (stillHidden?.length ?? 0) === 0, `saw ${stillHidden?.length} rows`);

console.log("\nPer-habit privacy");
await A.client.from("habits").update({ is_public: false }).eq("id", sleep.id);
const { data: trimmed } = await B.client.rpc("friend_streaks", { p_today: t });
check("a habit marked private drops off the board", (trimmed?.length ?? 0) === 3, `got ${trimmed?.length}`);
check("the other habits stay", trimmed?.some((r) => r.habit_id === water.id));

console.log(
  failures === 0
    ? `\nAll checks passed.\n\nTwo test accounts are left in your project (${people.a.email}, ${people.b.email}).\nDelete them under Authentication → Users when you are done.\n`
    : `\n${failures} check(s) failed. See above.\n`
);

process.exit(failures === 0 ? 0 : 1);
