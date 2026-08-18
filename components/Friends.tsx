"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Icon } from "@/lib/icons";
import Masthead from "./Masthead";
import { todayKey } from "@/lib/days";
import type { FriendStreak, Friendship, Profile } from "@/lib/types";

type Pending = { id: string; profile: Profile; direction: "in" | "out" };

export default function Friends({ userId, myUsername }: { userId: string; myUsername: string }) {
  const supabase = useMemo(() => createClient(), []);

  const [handle, setHandle] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [streaks, setStreaks] = useState<FriendStreak[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const say = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2400);
  }, []);

  const load = useCallback(async () => {
    const [streakRes, linkRes] = await Promise.all([
      supabase.rpc("friend_streaks", { p_today: todayKey() }),
      supabase.from("friendships").select("*").eq("status", "pending"),
    ]);

    if (streakRes.error) {
      setError(
        "Could not load your friends. Make sure schema.sql has been run in Supabase."
      );
      setLoading(false);
      return;
    }

    setStreaks((streakRes.data ?? []) as FriendStreak[]);

    const links = (linkRes.data ?? []) as Friendship[];
    const otherIds = links.map((l) => (l.requester === userId ? l.addressee : l.requester));

    let profiles: Profile[] = [];
    if (otherIds.length) {
      const { data } = await supabase
        .from("profiles")
        .select("id, username, display_name")
        .in("id", otherIds);
      profiles = (data ?? []) as Profile[];
    }

    setPending(
      links.flatMap((l) => {
        const otherId = l.requester === userId ? l.addressee : l.requester;
        const profile = profiles.find((p) => p.id === otherId);
        if (!profile) return [];
        return [{ id: l.id, profile, direction: l.requester === userId ? "out" : "in" }];
      })
    );
    setLoading(false);
  }, [supabase, userId]);

  useEffect(() => {
    load();
  }, [load]);

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    const wanted = handle.trim().toLowerCase().replace(/^@/, "");
    setError(null);
    if (!wanted) return;
    if (wanted === myUsername) {
      setError("That is you.");
      return;
    }

    setBusy(true);
    try {
      const { data: profile } = await supabase
        .from("profiles")
        .select("id, username")
        .eq("username", wanted)
        .maybeSingle();

      if (!profile) {
        setError(`No one here goes by ${wanted}.`);
        return;
      }

      const { error: insertError } = await supabase
        .from("friendships")
        .insert({ requester: userId, addressee: profile.id });

      if (insertError) {
        setError(
          insertError.code === "23505"
            ? "You have already sent them a request."
            : "Could not send that request."
        );
        return;
      }

      setHandle("");
      say(`Request sent to ${wanted}`);
      load();
    } finally {
      setBusy(false);
    }
  }

  async function accept(id: string) {
    const { error: updateError } = await supabase
      .from("friendships")
      .update({ status: "accepted" })
      .eq("id", id);
    if (updateError) say("Could not accept that request.");
    else {
      say("You are now friends");
      load();
    }
  }

  async function remove(id: string, message: string) {
    const { error: deleteError } = await supabase.from("friendships").delete().eq("id", id);
    if (deleteError) say("Could not do that.");
    else {
      say(message);
      load();
    }
  }

  const byFriend = useMemo(() => {
    const map = new Map<string, { profile: Profile; habits: FriendStreak[] }>();
    streaks.forEach((s) => {
      const existing = map.get(s.friend_id);
      if (existing) existing.habits.push(s);
      else
        map.set(s.friend_id, {
          profile: { id: s.friend_id, username: s.username, display_name: s.display_name },
          habits: [s],
        });
    });
    return [...map.values()];
  }, [streaks]);

  const incoming = pending.filter((p) => p.direction === "in");
  const outgoing = pending.filter((p) => p.direction === "out");

  return (
    <main className="shell">
      <Masthead
        page="friends"
        chip={myUsername ? <span className="streak-chip">@{myUsername}</span> : undefined}
      />

      <section className="dayhead">
        <div className="dayhead-text">
          <div className="eyebrow">Friends</div>
          <h1 className="daytitle">Who else is keeping at it</h1>
          <p className="prompt">
            Streaks only. Your gratitude, mood and notes are never shared with anyone.
          </p>
        </div>
      </section>

      <section>
        <div className="section-head">
          <h2 className="section-title">Add a friend</h2>
          <span className="section-note">They confirm before anything is shared</span>
        </div>
        <div className="card" style={{ padding: 18 }}>
          <form className="friend-form" onSubmit={invite}>
            <div className="field">
              <label htmlFor="handle">Their username</label>
              <input
                id="handle"
                type="text"
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                placeholder="riverwalker"
              />
            </div>
            <button className="btn btn-primary" type="submit" disabled={busy || !handle.trim()}>
              Send request
            </button>
          </form>
          {error && (
            <p className="error" style={{ marginTop: 12 }}>
              {error}
            </p>
          )}
          {myUsername && (
            <p className="hint" style={{ marginTop: 12 }}>
              Yours is <b>{myUsername}</b> — send that to the people you want on your board.
            </p>
          )}
        </div>
      </section>

      {incoming.length > 0 && (
        <section>
          <div className="section-head">
            <h2 className="section-title">Waiting for you</h2>
          </div>
          <div className="card">
            {incoming.map((p) => (
              <div className="request-row" key={p.id}>
                <span>
                  <b>{p.profile.display_name || p.profile.username}</b> wants to follow your streaks
                </span>
                <div className="request-actions">
                  <button className="btn" onClick={() => remove(p.id, "Request declined")}>
                    Decline
                  </button>
                  <button className="btn btn-primary" onClick={() => accept(p.id)}>
                    Accept
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {outgoing.length > 0 && (
        <section>
          <div className="section-head">
            <h2 className="section-title">Sent</h2>
          </div>
          <div className="card">
            {outgoing.map((p) => (
              <div className="request-row" key={p.id}>
                <span className="friend-handle">@{p.profile.username} — waiting on them</span>
                <button className="btn" onClick={() => remove(p.id, "Request withdrawn")}>
                  Withdraw
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="section-head">
          <h2 className="section-title">The board</h2>
          <span className="section-note">
            {byFriend.length > 0 ? `${byFriend.length} friend${byFriend.length === 1 ? "" : "s"}` : ""}
          </span>
        </div>

        {loading ? (
          <div className="skeleton" />
        ) : byFriend.length === 0 ? (
          <div className="card">
            <p className="empty">
              No one on your board yet. Send a friend your username and add theirs —
              <br />
              streaks are easier to keep when someone can see them.
            </p>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {byFriend.map(({ profile, habits }) => (
              <div className="card friend-card" key={profile.id}>
                <div className="friend-top">
                  <div className="friend-id">
                    <span className="friend-name">{profile.display_name || profile.username}</span>
                    <span className="friend-handle">@{profile.username}</span>
                  </div>
                  <span className="streak-chip">
                    {habits.filter((h) => h.done_today).length} of {habits.length} today
                  </span>
                </div>

                <div className="friend-habits">
                  {habits.map((h) => (
                    <div className="friend-habit" key={h.habit_id}>
                      <Icon name={h.icon} size={15} />
                      <span>{h.habit_name}</span>
                      <span className="friend-streak">
                        {h.streak > 0 ? (
                          <>
                            <b>{h.streak}</b> in a row
                          </>
                        ) : (
                          "no streak yet"
                        )}
                        <span
                          className={"today-dot" + (h.done_today ? " on" : "")}
                          title={h.done_today ? "Marked today" : "Not marked today"}
                        />
                      </span>
                    </div>
                  ))}
                  {habits.length === 0 && <p className="empty">Nothing shared yet.</p>}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className={"toast" + (toast ? " show" : "")} role="status" aria-live="polite">
        {toast}
      </div>
    </main>
  );
}
