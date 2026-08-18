"use client";

import { useEffect, useRef, useState } from "react";
import { Icon, ICON_KEYS } from "@/lib/icons";
import type { Habit } from "@/lib/types";

export type HabitDraft = {
  name: string;
  kind: "check" | "count";
  target: number;
  unit: string | null;
  icon: string;
  pips: boolean;
  is_public: boolean;
};

export default function HabitSheet({
  open,
  habit,
  onClose,
  onSave,
  onDelete,
}: {
  open: boolean;
  habit: Habit | null;
  onClose: () => void;
  onSave: (draft: HabitDraft) => void;
  onDelete: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"check" | "count">("check");
  const [target, setTarget] = useState(10);
  const [unit, setUnit] = useState("pages");
  const [icon, setIcon] = useState("sun");
  const [isPublic, setIsPublic] = useState(true);

  useEffect(() => {
    if (!open) {
      ref.current?.close();
      return;
    }
    setName(habit?.name ?? "");
    setKind(habit?.kind ?? "check");
    setTarget(habit?.target && habit.target > 1 ? habit.target : 10);
    setUnit(habit?.unit ?? "pages");
    setIcon(habit?.icon ?? "sun");
    setIsPublic(habit?.is_public ?? true);
    if (!ref.current?.open) ref.current?.showModal();
  }, [open, habit]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    const counting = kind === "count";
    const goal = Math.max(1, Math.min(999, Math.round(target) || 1));
    onSave({
      name: clean,
      kind,
      target: counting ? goal : 1,
      unit: counting ? unit.trim() || "times" : null,
      icon,
      pips: counting && goal <= 12,
      is_public: isPublic,
    });
  }

  return (
    <dialog ref={ref} onClose={onClose}>
      <form className="sheet" onSubmit={submit}>
        <h2>{habit ? "Edit habit" : "Add a habit"}</h2>

        <div className="field">
          <label htmlFor="hName">What do you want to do?</label>
          <input
            id="hName"
            type="text"
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Stretch for five minutes"
            required
            autoFocus
          />
        </div>

        <div className="field">
          <label>How do you want to track it?</label>
          <div className="seg">
            <button
              type="button"
              className={kind === "check" ? "on" : ""}
              onClick={() => setKind("check")}
            >
              Just tick it off
            </button>
            <button
              type="button"
              className={kind === "count" ? "on" : ""}
              onClick={() => setKind("count")}
            >
              Count toward a goal
            </button>
          </div>
        </div>

        {kind === "count" && (
          <div className="field">
            <label htmlFor="hTarget">Daily goal</label>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                id="hTarget"
                type="number"
                min={1}
                max={999}
                value={target}
                onChange={(e) => setTarget(Number(e.target.value))}
                style={{ width: 96 }}
              />
              <input
                type="text"
                maxLength={14}
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="pages"
                aria-label="Unit"
              />
            </div>
          </div>
        )}

        <div className="field">
          <label>Pick a mark</label>
          <div className="iconpick">
            {ICON_KEYS.map((k) => (
              <button
                key={k}
                type="button"
                className={k === icon ? "on" : ""}
                aria-label={"Mark: " + k}
                aria-pressed={k === icon}
                onClick={() => setIcon(k)}
              >
                <Icon name={k} size={18} />
              </button>
            ))}
          </div>
        </div>

        <label className="checkrow">
          <input
            type="checkbox"
            checked={isPublic}
            onChange={(e) => setIsPublic(e.target.checked)}
          />
          Show this streak to my friends
        </label>

        <p className="hint">
          {habit
            ? "Changing the goal keeps everything you have already logged."
            : "Start with something so small it feels almost too easy. You can raise the bar once it sticks."}
        </p>

        <div className="sheet-actions">
          {habit && (
            <button type="button" className="btn btn-danger" onClick={onDelete}>
              Remove
            </button>
          )}
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary">
            {habit ? "Save changes" : "Add habit"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
