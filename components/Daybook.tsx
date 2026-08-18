"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Icon } from "@/lib/icons";
import Masthead from "./Masthead";
import HabitSheet, { type HabitDraft } from "./HabitSheet";
import type { Entry, Habit, Journal } from "@/lib/types";
import {
  DOW,
  MON,
  countLast,
  dateOf,
  dayScore,
  doneCount,
  entryKey,
  goalOf,
  shift,
  streakFor,
  todayKey,
  valueOf,
  type EntryMap,
} from "@/lib/days";

const PROMPTS = [
  "Small and steady beats big and rare.",
  "You are not starting over. You are continuing.",
  "Ten minutes counts. So does one page.",
  "The day does not have to be perfect to be good.",
  "Rest is part of the practice, not a break from it.",
  "Missing one day is a blip. Missing two is a pattern.",
  "Notice one thing you would otherwise walk straight past.",
  "Done imperfectly still counts as done.",
  "Begin before you feel ready.",
  "Mark it, then let it go. That is the whole ritual.",
  "The version of you at 10pm decides how tomorrow starts.",
  "Tend what you have. It grows quietly.",
];

const MOODS = [
  { v: 1, label: "Rough" },
  { v: 2, label: "Low" },
  { v: 3, label: "Steady" },
  { v: 4, label: "Good" },
  { v: 5, label: "Glowing" },
];

const GRAT_PLACEHOLDERS = [
  "Something small that went right",
  "Someone you are glad exists",
  "Something you are looking forward to",
];

const HISTORY_DAYS = 120;
const EMPTY_JOURNAL = { gratitude: ["", "", ""], note: "", mood: 0 };

export default function Daybook({ userId }: { userId: string }) {
  const supabase = useMemo(() => createClient(), []);

  const [habits, setHabits] = useState<Habit[]>([]);
  const [entries, setEntries] = useState<EntryMap>(new Map());
  const [journal, setJournal] = useState<Omit<Journal, "user_id" | "day">>(EMPTY_JOURNAL);
  const [cursor, setCursor] = useState(todayKey());
  const [loading, setLoading] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<Habit | null>(null);
  const [popId, setPopId] = useState<string | null>(null);
  const [coachSeen, setCoachSeen] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const journalTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const say = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2400);
  }, []);

  useEffect(() => {
    setCoachSeen(window.localStorage.getItem("daybook-coach") === "seen");
  }, []);

  // Habits and the recent history the streaks and grid are drawn from.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      const since = shift(todayKey(), -HISTORY_DAYS);
      const [habitRes, entryRes] = await Promise.all([
        supabase
          .from("habits")
          .select("*")
          .eq("archived", false)
          .order("created_at", { ascending: true }),
        supabase.from("entries").select("*").gte("day", since),
      ]);

      if (cancelled) return;

      if (habitRes.error || entryRes.error) {
        say("Could not reach your daybook. Check your connection.");
        setLoading(false);
        return;
      }

      setHabits((habitRes.data ?? []) as Habit[]);
      const map: EntryMap = new Map();
      ((entryRes.data ?? []) as Entry[]).forEach((e) => map.set(entryKey(e.habit_id, e.day), e));
      setEntries(map);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [supabase, say]);

  // The written part of the day, reloaded whenever the date changes.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      const { data } = await supabase
        .from("journal")
        .select("gratitude, note, mood")
        .eq("day", cursor)
        .maybeSingle();

      if (cancelled) return;
      setJournal(
        data
          ? {
              gratitude: [0, 1, 2].map((i) => data.gratitude?.[i] ?? ""),
              note: data.note ?? "",
              mood: data.mood ?? 0,
            }
          : { ...EMPTY_JOURNAL, gratitude: ["", "", ""] }
      );
    })();

    return () => {
      cancelled = true;
    };
  }, [supabase, cursor]);

  /* ------------------------------------------------------------ writes */

  async function setValue(h: Habit, value: number, kindLabel?: string | null) {
    const key = entryKey(h.id, cursor);
    const previous = entries.get(key);
    const optimistic: Entry = {
      habit_id: h.id,
      day: cursor,
      user_id: userId,
      value,
      kind_label: kindLabel === undefined ? previous?.kind_label ?? null : kindLabel,
    };

    setEntries((prev) => new Map(prev).set(key, optimistic));

    const { error } = await supabase.from("entries").upsert(
      {
        habit_id: optimistic.habit_id,
        day: optimistic.day,
        user_id: userId,
        value: optimistic.value,
        kind_label: optimistic.kind_label,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "habit_id,day" }
    );

    if (error) {
      setEntries((prev) => {
        const next = new Map(prev);
        if (previous) next.set(key, previous);
        else next.delete(key);
        return next;
      });
      say("That did not save. Try again.");
    }
  }

  function saveJournal(next: Omit<Journal, "user_id" | "day">) {
    setJournal(next);
    if (journalTimer.current) clearTimeout(journalTimer.current);
    const day = cursor;
    journalTimer.current = setTimeout(async () => {
      const { error } = await supabase.from("journal").upsert(
        {
          user_id: userId,
          day,
          gratitude: next.gratitude,
          note: next.note,
          mood: next.mood,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,day" }
      );
      if (error) say("Your writing did not save. Try again.");
    }, 600);
  }

  async function saveHabit(draft: HabitDraft) {
    if (editing) {
      const updated = { ...editing, ...draft };
      setHabits((prev) => prev.map((h) => (h.id === editing.id ? updated : h)));
      setSheetOpen(false);
      const { error } = await supabase.from("habits").update(draft).eq("id", editing.id);
      if (error) say("Could not update that habit.");
      else say("Habit updated");
    } else {
      setSheetOpen(false);
      const { data, error } = await supabase
        .from("habits")
        .insert({ ...draft, user_id: userId })
        .select()
        .single();
      if (error || !data) {
        say("Could not add that habit.");
        return;
      }
      setHabits((prev) => [...prev, data as Habit]);
      say("Added — the first mark is the hard one");
    }
    setEditing(null);
  }

  async function deleteHabit() {
    if (!editing) return;
    const gone = editing;
    setHabits((prev) => prev.filter((h) => h.id !== gone.id));
    setSheetOpen(false);
    setEditing(null);
    const { error } = await supabase.from("habits").delete().eq("id", gone.id);
    if (error) {
      setHabits((prev) => [...prev, gone]);
      say("Could not remove that habit.");
    } else {
      say("Removed " + gone.name);
    }
  }

  /* ----------------------------------------------------------- derived */

  const today = todayKey();
  const total = habits.length;
  const done = doneCount(entries, habits, cursor);
  const complete = total > 0 && done === total;
  const seed = Math.floor(dateOf(cursor).getTime() / 86400000);
  const prompt = PROMPTS[((seed % PROMPTS.length) + PROMPTS.length) % PROMPTS.length];
  const d = dateOf(cursor);

  const journalStreak = useMemo(() => {
    const touched = (key: string) => doneCount(entries, habits, key) > 0;
    let k = touched(today) ? today : shift(today, -1);
    let n = 0;
    while (touched(k) && n < 3650) {
      n++;
      k = shift(k, -1);
    }
    return n;
  }, [entries, habits, today]);

  const monday = shift(cursor, -((dateOf(cursor).getDay() + 6) % 7));

  /* ------------------------------------------------------------ render */

  if (loading) {
    return (
      <main className="shell">
        <Masthead page="today" />
        <div className="skeleton" style={{ height: 150 }} />
        <div className="skeleton" style={{ height: 300 }} />
      </main>
    );
  }

  return (
    <main className="shell">
      <Masthead
        page="today"
        chip={
          <span className="streak-chip">
            {journalStreak > 0
              ? `${journalStreak} day${journalStreak === 1 ? "" : "s"} in a row`
              : "Your first day"}
          </span>
        }
      />

      <section className="dayhead">
        <div className="dayhead-text">
          <div className="eyebrow">
            {cursor === today ? "Today" : cursor === shift(today, -1) ? "Yesterday" : "Looking back"}
          </div>
          <h1 className="daytitle">
            {DOW[d.getDay()]}, {d.getDate()} {MON[d.getMonth()]}
          </h1>
          <p className="prompt">{prompt}</p>
        </div>
        <Ring done={done} total={total} />
      </section>

      <WeekStrip
        cursor={cursor}
        today={today}
        monday={monday}
        entries={entries}
        habits={habits}
        onPick={setCursor}
      />

      {!coachSeen && (
        <div className="coach">
          <Icon name="heart" size={19} />
          <div>
            <b>New here? Two things.</b> Tap a habit to mark it — there is no save button, it keeps
            itself. And do not aim for a perfect day. Aim for a marked one.
          </div>
          <button
            className="dismiss"
            onClick={() => {
              window.localStorage.setItem("daybook-coach", "seen");
              setCoachSeen(true);
            }}
          >
            Got it
          </button>
        </div>
      )}

      {complete && (
        <div className="celebrate">
          <Icon name="sun" size={20} />
          <span>Every habit tended. That is the whole day — go be somewhere else now.</span>
        </div>
      )}

      <section>
        <div className="section-head">
          <h2 className="section-title">Daily habits</h2>
          <span className="section-note">
            {total === 0 ? "" : complete ? "All tended" : `${total - done} left today`}
          </span>
        </div>

        <div className="card">
          <div className="habits">
            {habits.length === 0 && (
              <p className="empty">
                No habits yet. Add one below — one is plenty to begin with.
              </p>
            )}
            {habits.map((h) => {
              const val = valueOf(entries, h.id, cursor);
              const goal = goalOf(h);
              const isOn = val >= goal;
              const streak = streakFor(entries, h, today);
              const label = entries.get(entryKey(h.id, cursor))?.kind_label ?? null;

              return (
                <div key={h.id}>
                  <div className={"habit" + (isOn ? " done" : "")}>
                    <div className="habit-mark">
                      <Icon name={h.icon} size={19} />
                    </div>

                    <div className="habit-body">
                      <span className="habit-name">{h.name}</span>
                      <span className="habit-meta">
                        {h.kind === "count" && (
                          <span>
                            {val} of {goal} {h.unit ?? ""}
                          </span>
                        )}
                        {streak > 0 && <span className="flame">{streak}-day streak</span>}
                        {label && <span>{label}</span>}
                        {!h.is_public && <span className="private">private</span>}
                      </span>
                    </div>

                    <div className="habit-control">
                      {h.kind === "check" ? (
                        <button
                          className={"tickbox" + (popId === h.id ? " pop" : "")}
                          aria-pressed={isOn}
                          aria-label={"Mark " + h.name + " as done"}
                          onClick={() => {
                            if (!isOn) setPopId(h.id);
                            setValue(h, isOn ? 0 : 1, isOn ? null : undefined);
                          }}
                        >
                          <svg
                            width="20"
                            height="20"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.4"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M5 12.6 10 17.5 19.2 7" />
                          </svg>
                        </button>
                      ) : h.pips && goal <= 12 ? (
                        <div className="pips" role="group" aria-label={h.name}>
                          {Array.from({ length: goal }, (_, i) => i + 1).map((i) => (
                            <button
                              key={i}
                              className={"pip" + (i <= val ? " on" : "")}
                              aria-pressed={i <= val}
                              aria-label={`${i} of ${goal} ${h.unit ?? ""}`}
                              onClick={() => setValue(h, val === i ? i - 1 : i)}
                            >
                              <Icon name={h.icon} size={16} />
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="stepper">
                          <button
                            aria-label={"Fewer " + (h.unit ?? "")}
                            disabled={val <= 0}
                            onClick={() => setValue(h, Math.max(0, val - 1))}
                          >
                            &minus;
                          </button>
                          <span className="val">
                            {val}/{goal}
                          </span>
                          <button aria-label={"More " + (h.unit ?? "")} onClick={() => setValue(h, val + 1)}>
                            +
                          </button>
                          {goal >= 10 && (
                            <button
                              className="big"
                              aria-label={"Add 5 " + (h.unit ?? "")}
                              onClick={() => setValue(h, val + 5)}
                            >
                              +5
                            </button>
                          )}
                        </div>
                      )}

                      <button
                        className="habit-menu"
                        aria-label={"Edit " + h.name}
                        onClick={() => {
                          setEditing(h);
                          setSheetOpen(true);
                        }}
                      >
                        <svg
                          width="15"
                          height="15"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                        >
                          <circle cx="12" cy="5" r="1" />
                          <circle cx="12" cy="12" r="1" />
                          <circle cx="12" cy="19" r="1" />
                        </svg>
                      </button>
                    </div>
                  </div>

                  {h.choices && (
                    <div className="chips">
                      {h.choices.map((c) => {
                        const on = label === c;
                        return (
                          <button
                            key={c}
                            className={"chip" + (on ? " on" : "")}
                            aria-pressed={on}
                            onClick={() => (on ? setValue(h, 0, null) : setValue(h, 1, c))}
                          >
                            {c}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <button
            className="addbar"
            onClick={() => {
              setEditing(null);
              setSheetOpen(true);
            }}
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
            Add a habit of your own
          </button>
        </div>
      </section>

      <section>
        <div className="section-head">
          <h2 className="section-title">Gratitude</h2>
          <span className="section-note">Three small things from today</span>
        </div>

        <div className="card journal">
          <div className="grat-lines">
            {[0, 1, 2].map((i) => (
              <div className="grat-row" key={i}>
                <span className="grat-num">{i + 1}</span>
                <input
                  className="lineinput"
                  type="text"
                  maxLength={140}
                  placeholder={GRAT_PLACEHOLDERS[i]}
                  aria-label={"Gratitude " + (i + 1)}
                  value={journal.gratitude[i] ?? ""}
                  onChange={(e) => {
                    const gratitude = [...journal.gratitude];
                    gratitude[i] = e.target.value;
                    saveJournal({ ...journal, gratitude });
                  }}
                />
              </div>
            ))}
          </div>

          <div>
            <div className="section-head" style={{ marginBottom: 9 }}>
              <h3 className="section-title">How the day felt</h3>
            </div>
            <div className="moods">
              {MOODS.map((m) => (
                <button
                  key={m.v}
                  className={"mood" + (journal.mood === m.v ? " on" : "")}
                  aria-pressed={journal.mood === m.v}
                  onClick={() => saveJournal({ ...journal, mood: journal.mood === m.v ? 0 : m.v })}
                >
                  <span className="glyph" style={{ width: 10 + m.v * 4 }} />
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="section-head" style={{ marginBottom: 9 }}>
              <h3 className="section-title">Note to self</h3>
            </div>
            <textarea
              className="noteinput"
              placeholder="One honest sentence about today. What you noticed, what you'd do differently, what you want to carry into tomorrow."
              value={journal.note}
              onChange={(e) => saveJournal({ ...journal, note: e.target.value })}
            />
            <p className="hint" style={{ marginTop: 8 }}>
              Gratitude, mood and notes stay private. Friends only ever see your streaks.
            </p>
          </div>
        </div>
      </section>

      <section>
        <div className="section-head">
          <h2 className="section-title">Your rhythm</h2>
        </div>
        <div className="card rhythm">
          <HeatGrid entries={entries} habits={habits} today={today} />
          <div className="legend">
            <span>Nothing marked</span>
            <span className="heatcell" />
            <span className="heatcell l1" />
            <span className="heatcell l2" />
            <span className="heatcell l3" />
            <span className="heatcell l4" />
            <span>Full day</span>
          </div>
          <div className="streaks">
            {habits.map((h) => {
              const s = streakFor(entries, h, today);
              const last30 = countLast(entries, h, 30, today);
              return (
                <div className="streak-row" key={h.id}>
                  <span className="streak-name">
                    <Icon name={h.icon} size={15} />
                    {h.name}
                  </span>
                  <span className="streak-val">
                    {s > 0 && (
                      <>
                        <b>{s}</b> in a row ·{" "}
                      </>
                    )}
                    {last30}/30 days
                  </span>
                  <span className="minibar">
                    <i style={{ width: `${Math.round((last30 / 30) * 100)}%` }} />
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <footer className="footer">
        <span>Saved to your account, so it follows you to any device.</span>
      </footer>

      <HabitSheet
        open={sheetOpen}
        habit={editing}
        onClose={() => {
          setSheetOpen(false);
          setEditing(null);
        }}
        onSave={saveHabit}
        onDelete={deleteHabit}
      />

      <div className={"toast" + (toast ? " show" : "")} role="status" aria-live="polite">
        {toast}
      </div>
    </main>
  );
}

/* -------------------------------------------------------------- pieces */

function Ring({ done, total }: { done: number; total: number }) {
  const frac = total ? done / total : 0;
  const circumference = 2 * Math.PI * 50;
  return (
    <div className={"ring-wrap" + (total > 0 && done === total ? " full" : "")}>
      <svg viewBox="0 0 118 118" aria-hidden="true">
        <circle className="ring-track" cx="59" cy="59" r="50" fill="none" strokeWidth="9" />
        <circle
          className="ring-fill"
          cx="59"
          cy="59"
          r="50"
          fill="none"
          strokeWidth="9"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - frac)}
        />
      </svg>
      <div className="ring-label">
        <span className="ring-num">
          {done}/{total}
        </span>
        <span className="ring-sub">tended</span>
      </div>
    </div>
  );
}

function WeekStrip({
  cursor,
  today,
  monday,
  entries,
  habits,
  onPick,
}: {
  cursor: string;
  today: string;
  monday: string;
  entries: EntryMap;
  habits: Habit[];
  onPick: (key: string) => void;
}) {
  return (
    <nav className="weekstrip" aria-label="Choose a day">
      <button className="arrow" aria-label="Previous week" onClick={() => onPick(shift(cursor, -7))}>
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M15 5l-7 7 7 7" />
        </svg>
      </button>

      {Array.from({ length: 7 }, (_, i) => shift(monday, i)).map((key) => {
        const dd = dateOf(key);
        const future = key > today;
        const score = dayScore(entries, habits, key);
        return (
          <button
            key={key}
            className={"daypip" + (key === cursor ? " sel" : "")}
            disabled={future}
            aria-current={key === cursor ? "date" : undefined}
            aria-label={`${DOW[dd.getDay()]} ${dd.getDate()} ${MON[dd.getMonth()]}`}
            onClick={() => onPick(key)}
          >
            <span className="daypip-dow">{DOW[dd.getDay()].slice(0, 1)}</span>
            <span className="daypip-date">{dd.getDate()}</span>
            <span className="daypip-bar">
              <i style={{ width: `${Math.round(score * 100)}%` }} />
            </span>
          </button>
        );
      })}

      <button
        className="arrow"
        aria-label="Next week"
        onClick={() => {
          const candidate = shift(cursor, 7);
          onPick(candidate > today ? today : candidate);
        }}
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 5l7 7-7 7" />
        </svg>
      </button>
    </nav>
  );
}

function HeatGrid({
  entries,
  habits,
  today,
}: {
  entries: EntryMap;
  habits: Habit[];
  today: string;
}) {
  const end = shift(today, 6 - ((dateOf(today).getDay() + 6) % 7));
  const start = shift(end, -(11 * 7) + 1);

  return (
    <div className="grid-scroll">
      <div className="heatgrid">
        {Array.from({ length: 11 * 7 }, (_, i) => shift(start, i)).map((key) => {
          const score = dayScore(entries, habits, key);
          const level = score === 0 ? 0 : score >= 1 ? 4 : score >= 0.66 ? 3 : score >= 0.34 ? 2 : 1;
          const dd = dateOf(key);
          return (
            <div
              key={key}
              className={
                "heatcell" +
                (level ? " l" + level : "") +
                (key > today ? " future" : "") +
                (key === today ? " today" : "")
              }
              title={`${dd.getDate()} ${MON[dd.getMonth()]} — ${doneCount(entries, habits, key)} of ${habits.length} tended`}
            />
          );
        })}
      </div>
    </div>
  );
}
