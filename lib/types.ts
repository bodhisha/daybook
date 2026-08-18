export type Habit = {
  id: string;
  user_id: string;
  name: string;
  kind: "check" | "count";
  target: number;
  unit: string | null;
  icon: string;
  choices: string[] | null;
  pips: boolean;
  is_public: boolean;
  archived: boolean;
  created_at: string;
};

export type Entry = {
  habit_id: string;
  day: string;
  user_id: string;
  value: number;
  kind_label: string | null;
};

export type Journal = {
  user_id: string;
  day: string;
  gratitude: string[];
  note: string;
  mood: number;
};

export type Profile = {
  id: string;
  username: string;
  display_name: string | null;
};

export type FriendStreak = {
  friend_id: string;
  username: string;
  display_name: string | null;
  habit_id: string;
  habit_name: string;
  icon: string;
  streak: number;
  done_today: boolean;
};

export type Friendship = {
  id: string;
  requester: string;
  addressee: string;
  status: "pending" | "accepted";
};
