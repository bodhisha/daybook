import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Friends from "@/components/Friends";

export default async function FriendsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("username")
    .eq("id", user.id)
    .maybeSingle();

  return <Friends userId={user.id} myUsername={profile?.username ?? ""} />;
}
