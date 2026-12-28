import { BookOpen } from "lucide-react";
import type { KeyboardEvent } from "react";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";
import type { Skill } from "@/types";

// Picks a skill from the message box. It opens while the message is only a
// slash and the start of a name.
export function useSkillMenu({
  input,
  setInput,
  skills,
}: {
  input: string;
  setInput: (value: string) => void;
  skills: Skill[];
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const query = input.match(/^\/(\S*)$/)?.[1]?.toLowerCase();

  useEffect(() => {
    setActiveIndex(0);
    if (query === undefined) {
      setDismissed(false);
    }
  }, [query]);

  const items =
    query === undefined || dismissed
      ? []
      : skills
          .filter((skill) => skill.name.toLowerCase().includes(query))
          .sort(
            (a, b) =>
              Number(b.name.startsWith(query)) - Number(a.name.startsWith(query))
          );

  const choose = (skill: Skill) => setInput(`/${skill.name} `);

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (items.length === 0 || event.nativeEvent.isComposing) {
      return;
    }

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActiveIndex((current) => (current + step + items.length) % items.length);
      return;
    }

    if (event.key === "Escape") {
      // Stops here so that Escape doesn't also stop the running chat.
      event.preventDefault();
      event.stopPropagation();
      setDismissed(true);
      return;
    }

    const active = items[activeIndex];
    const isComplete = active?.name === query;

    if (active && (event.key === "Tab" || (event.key === "Enter" && !event.shiftKey))) {
      // A fully typed name sends on Enter instead of being picked again.
      if (event.key === "Enter" && isComplete) {
        return;
      }

      event.preventDefault();
      choose(active);
    }
  };

  return { activeIndex, choose, items, onKeyDown };
}

export function SkillMenu({ menu }: { menu: ReturnType<typeof useSkillMenu> }) {
  const activeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest" });
  }, [menu.activeIndex]);

  if (menu.items.length === 0) {
    return null;
  }

  return (
    <div
      aria-label="Skills"
      className="max-h-60 w-full overflow-y-auto border-b border-black/6 p-2 dark:border-white/6"
      role="listbox"
    >
      {menu.items.map((skill, index) => (
        <button
          aria-selected={index === menu.activeIndex}
          className={cn(
            "flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm hover:bg-black/4 dark:hover:bg-white/5",
            index === menu.activeIndex && "bg-black/5 dark:bg-white/7"
          )}
          key={skill.path}
          // Keeps the cursor in the message box.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => menu.choose(skill)}
          ref={index === menu.activeIndex ? activeRef : undefined}
          role="option"
          type="button"
        >
          <BookOpen className="size-4 shrink-0 text-zinc-500 dark:text-zinc-400" />
          <span className="shrink-0 font-medium">/{skill.name}</span>
          <span className="min-w-0 truncate text-zinc-500 dark:text-zinc-400">
            {skill.description}
          </span>
        </button>
      ))}
    </div>
  );
}
