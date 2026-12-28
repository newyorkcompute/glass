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
          "group/details w-full overflow-hidden rounded-lg border bg-card text-sm",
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
        "flex cursor-pointer list-none items-center gap-2 min-h-9 px-3 py-1.5 text-muted-foreground marker:hidden [&::-webkit-details-marker]:hidden",
        className
      )}
      {...props}
    >
      <ChevronDown className="size-4 transition-transform duration-150 ease-out group-not-open/details:-rotate-90" />
      <span>
        {children ?? (isStreaming ? "Thinking…" : "Reasoning")}
      </span>
      {isStreaming && (
        <span className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground">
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
        "border-t px-3 py-3 text-muted-foreground",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}
