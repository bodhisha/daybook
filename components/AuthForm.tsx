"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Bloom } from "./Masthead";

export default function AuthForm() {
  const router = useRouter();
  const [mode, setMode] = useState<"in" | "up">("up");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const signingUp = mode === "up";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    const supabase = createClient();

    try {
      if (signingUp) {
        const handle = username.trim().toLowerCase();
        if (!/^[a-z0-9_]{3,20}$/.test(handle)) {
          setError("Usernames are 3–20 characters: lowercase letters, numbers and underscores.");
          return;
        }

        const { data: taken } = await supabase
          .from("profiles")
          .select("username")
          .eq("username", handle)
          .maybeSingle();

        if (taken) {
          setError(`${handle} is already taken. Try another.`);
          return;
        }

        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { username: handle } },
        });
        if (signUpError) throw signUpError;

        if (!data.session) {
          setNotice("Check your email for a confirmation link, then come back and sign in.");
          setMode("in");
          return;
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) throw signInError;
      }

      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="auth-card" onSubmit={submit}>
      <div className="auth-head">
        <div className="wordmark">
          <Bloom />
          Marigold Daybook
        </div>
        <h1>{signingUp ? "Start your daybook" : "Welcome back"}</h1>
        <p>
          {signingUp
            ? "Four habits are waiting for you. Change them, delete them, add your own."
            : "Pick up where you left off."}
        </p>
      </div>

      {error && <p className="error">{error}</p>}
      {notice && <p className="notice">{notice}</p>}

      {signingUp && (
        <div className="field">
          <label htmlFor="username">Username</label>
          <input
            id="username"
            type="text"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="riverwalker"
            required
          />
          <p className="hint">This is how friends find you.</p>
        </div>
      )}

      <div className="field">
        <label htmlFor="email">Email</label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </div>

      <div className="field">
        <label htmlFor="password">Password</label>
        <input
          id="password"
          type="password"
          autoComplete={signingUp ? "new-password" : "current-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={8}
          required
        />
        {signingUp && <p className="hint">At least 8 characters.</p>}
      </div>

      <button className="btn btn-primary" type="submit" disabled={busy}>
        {busy ? "One moment…" : signingUp ? "Create my daybook" : "Sign in"}
      </button>

      <div className="auth-switch">
        {signingUp ? "Already have a daybook? " : "New here? "}
        <button
          type="button"
          onClick={() => {
            setMode(signingUp ? "in" : "up");
            setError(null);
            setNotice(null);
          }}
        >
          {signingUp ? "Sign in" : "Create one"}
        </button>
      </div>
    </form>
  );
}
