"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function Bloom() {
  return (
    <span className="bloom" aria-hidden="true">
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
        <circle cx="12" cy="12" r="2.6" />
        <path
          d="M12 9.4V4M12 14.6V20M14.6 12H20M9.4 12H4M13.9 10.1l3.9-3.9M13.9 13.9l3.9 3.9M10.1 13.9l-3.9 3.9M10.1 10.1L6.2 6.2"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

export default function Masthead({
  page,
  chip,
}: {
  page: "today" | "friends";
  chip?: React.ReactNode;
}) {
  const router = useRouter();

  async function signOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <header className="masthead">
      <Link href="/" className="wordmark">
        <Bloom />
        Marigold Daybook
      </Link>
      <div className="masthead-right">
        {chip}
        <Link href="/" className={"navlink" + (page === "today" ? " on" : "")}>
          Today
        </Link>
        <Link href="/friends" className={"navlink" + (page === "friends" ? " on" : "")}>
          Friends
        </Link>
        <button className="ghost-btn" onClick={signOut}>
          Sign out
        </button>
      </div>
    </header>
  );
}
