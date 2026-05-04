"use client";

import { cn } from "@/lib/utils";
import { ChevronDown } from "lucide-react";
import type { ComponentProps, HTMLAttributes, ReactNode } from "react";
import { createContext, useContext } from "react";

type ReasoningContextValue = {
  isStreaming?: boolean;
};

const ReasoningContext = createContext<ReasoningContextValue>({});

export type ReasoningProps = ComponentProps<"details"> & {
  isStreaming?: boolean;
};

export function Reasoning({
  children,
  className,
  isStreaming,
  open,
  ...props
}: ReasoningProps) {
  return (
    <ReasoningContext.Provider value={{ isStreaming }}>
      <details
        className={cn(
          "group w-full overflow-hidden rounded-xl border border-black/8 bg-black/2.5 text-sm dark:border-white/8 dark:bg-white/3",
          className
        )}
        open={open ?? isStreaming}
        {...props}
      >
        {children}
      </details>
    </ReasoningContext.Provider>
  );
}

export type ReasoningTriggerProps = HTMLAttributes<HTMLElement> & {
  children?: ReactNode;
};

export function ReasoningTrigger({
  children,
  className,
  ...props
}: ReasoningTriggerProps) {
  const { isStreaming } = useContext(ReasoningContext);

  return (
    <summary
      className={cn(
        "flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-zinc-600 marker:hidden [&::-webkit-details-marker]:hidden dark:text-zinc-300",
        className
      )}
      {...props}
    >
      <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
      <span className="font-medium">
        {children ?? (isStreaming ? "Thinking..." : "Reasoning")}
      </span>
      {isStreaming && (
        <span className="ml-auto inline-flex items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400">
          <span className="size-1.5 animate-pulse rounded-full bg-current" />
          live
        </span>
      )}
    </summary>
  );
}

export type ReasoningContentProps = HTMLAttributes<HTMLDivElement>;

export function ReasoningContent({
  children,
  className,
  ...props
}: ReasoningContentProps) {
  return (
    <div
      className={cn(
        "border-t border-black/6 px-3 py-3 text-zinc-600 dark:border-white/6 dark:text-zinc-300",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}
