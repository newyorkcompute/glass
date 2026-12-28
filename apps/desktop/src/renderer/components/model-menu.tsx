import { Check, ChevronDown, Search } from "lucide-react";
import { useState } from "react";

import {
  PromptInputActionMenu,
  PromptInputActionMenuContent,
  PromptInputActionMenuItem,
  PromptInputActionMenuTrigger,
} from "../../components/ai-elements/prompt-input";
import { Input } from "@/components/ui/input";
import { visibleModels } from "@/lib/model-options";
import type { ModelOption } from "@/types";

export function ModelMenu({
  error,
  label,
  loading,
  onChange,
  options,
  value,
}: {
  error: string | null;
  label: string;
  loading: boolean;
  onChange: (model: string) => void;
  options: ModelOption[];
  value: string;
}) {
  const [search, setSearch] = useState("");
  const visible = visibleModels(options, value, search);

  return (
    <PromptInputActionMenu onOpenChange={() => setSearch("")}>
      <PromptInputActionMenuTrigger
        aria-label={`Model: ${label}`}
        className="h-9 w-auto min-w-0 max-w-48 shrink rounded-xl bg-[#f7f2e8] px-3 text-zinc-700 shadow-none hover:bg-[#efe7da] dark:bg-transparent dark:text-zinc-300 dark:hover:bg-white/6"
        type="button"
        variant="ghost"
      >
        <span className="truncate text-left">{label}</span>
        <ChevronDown className="size-3" />
      </PromptInputActionMenuTrigger>
      <PromptInputActionMenuContent className="w-72 rounded-2xl border-black/8 bg-[#fffdf9] p-2 shadow-xl dark:border-white/8 dark:bg-[#2a2b2f]">
        <div className="mb-2 flex items-center gap-2 rounded-xl bg-black/4 px-3 py-2 text-zinc-500 dark:bg-white/6 dark:text-zinc-400">
          <Search className="size-4 shrink-0" />
          <Input
            aria-label="Search models"
            className="h-6 border-0 bg-transparent! px-0 py-0 text-sm text-zinc-700 shadow-none outline-none ring-0 placeholder:text-zinc-500 focus-visible:ring-0 dark:bg-transparent! dark:text-zinc-100 dark:placeholder:text-zinc-400"
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => event.key !== "Escape" && event.stopPropagation()}
            placeholder="Search models"
            value={search}
          />
        </div>
        <div className="max-h-72 overflow-y-auto">
          {visible.map((option) => (
            <PromptInputActionMenuItem
              className="gap-2 rounded-xl px-3 py-2 text-sm"
              key={option.value}
              onSelect={() => onChange(option.value)}
              title={option.value}
            >
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
              {value === option.value && <Check className="size-4" />}
            </PromptInputActionMenuItem>
          ))}
        </div>
        {(loading || error || visible.length === 0) && (
          <p className="px-3 py-2 text-xs text-zinc-500 dark:text-zinc-400">
            {loading ? "Loading models…" : (error ?? "No models match.")}
          </p>
        )}
      </PromptInputActionMenuContent>
    </PromptInputActionMenu>
  );
}
