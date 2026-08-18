import type { Entry, Habit } from "./types";

export const DOW = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const MON = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function keyOf(d: Date) {
  return (
    d.getFullYear() +
    "-" +
    String(d.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(d.getDate()).padStart(2, "0")
  );
}

export function todayKey() {
  return keyOf(new Date());
}

export function dateOf(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function shift(key: string, days: number) {
  const d = dateOf(key);
  d.setDate(d.getDate() + days);
  return keyOf(d);
}

export function goalOf(h: Habit) {
  return h.kind === "count" ? Math.max(1, h.target) : 1;
}

export type EntryMap = Map<string, Entry>;

export function entryKey(habitId: string, day: string) {
  return habitId + "|" + day;
}

export function valueOf(entries: EntryMap, habitId: string, day: string) {
  return entries.get(entryKey(habitId, day))?.value ?? 0;
}

export function isDone(entries: EntryMap, h: Habit, day: string) {
  return valueOf(entries, h.id, day) >= goalOf(h);
}

export function doneCount(entries: EntryMap, habits: Habit[], day: string) {
  return habits.reduce((n, h) => n + (isDone(entries, h, day) ? 1 : 0), 0);
}

export function dayScore(entries: EntryMap, habits: Habit[], day: string) {
  if (!habits.length) return 0;
  return doneCount(entries, habits, day) / habits.length;
}

export function streakFor(entries: EntryMap, h: Habit, today = todayKey()) {
  let k = isDone(entries, h, today) ? today : shift(today, -1);
  let n = 0;
  while (isDone(entries, h, k) && n < 3650) {
    n++;
    k = shift(k, -1);
  }
  return n;
}

export function countLast(entries: EntryMap, h: Habit, n: number, today = todayKey()) {
  let k = today;
  let c = 0;
  for (let i = 0; i < n; i++) {
    if (isDone(entries, h, k)) c++;
    k = shift(k, -1);
  }
  return c;
}
