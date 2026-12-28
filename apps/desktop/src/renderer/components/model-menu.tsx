import { Check, ChevronDown } from "lucide-react";
import { useState } from "react";

import {
  PromptInputActionMenu,
  PromptInputActionMenuContent,
  PromptInputActionMenuItem,
  PromptInputActionMenuTrigger,
} from "../../components/ai-elements/prompt-input";
import { MenuSearch } from "@/components/menu-search";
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
        className="max-w-48 min-w-0 shrink text-muted-foreground"
        type="button"
        variant="ghost"
      >
        <span className="truncate text-left">{label}</span>
        <ChevronDown className="size-3" />
      </PromptInputActionMenuTrigger>
      <PromptInputActionMenuContent align="end" className="w-72">
        <MenuSearch label="Search models" onChange={setSearch} value={search} />
        <div className="max-h-72 overflow-y-auto overscroll-contain">
          {visible.map((option) => (
            <PromptInputActionMenuItem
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
          <p className="px-3 py-2 text-xs text-muted-foreground">
            {loading ? "Loading models…" : (error ?? "No models match.")}
          </p>
        )}
      </PromptInputActionMenuContent>
    </PromptInputActionMenu>
  );
}
