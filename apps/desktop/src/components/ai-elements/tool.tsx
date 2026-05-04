"use client";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { CheckCircle2, ChevronDown, Loader2, Wrench, XCircle } from "lucide-react";
import type { ComponentProps, HTMLAttributes, ReactNode } from "react";

type ToolStatus = "pending" | "running" | "completed" | "error";

export type ToolProps = ComponentProps<"details"> & {
  defaultOpen?: boolean;
};

export function Tool({
  children,
  className,
  defaultOpen,
  ...props
}: ToolProps) {
  return (
    <details
      className={cn(
        "group w-full overflow-hidden rounded-xl border border-black/8 bg-black/2 dark:border-white/8 dark:bg-white/2.5",
        className
      )}
      open={defaultOpen}
      {...props}
    >
      {children}
    </details>
  );
}

function statusBadge(status: ToolStatus) {
  switch (status) {
    case "running":
      return (
        <Badge className="gap-1 bg-blue-500/12 text-blue-300">
          <Loader2 className="size-3 animate-spin" />
          Running
        </Badge>
      );
    case "completed":
      return (
        <Badge className="gap-1 bg-emerald-500/12 text-emerald-300">
          <CheckCircle2 className="size-3" />
          Done
        </Badge>
      );
    case "error":
      return (
        <Badge variant="destructive" className="gap-1">
          <XCircle className="size-3" />
          Error
        </Badge>
      );
    default:
      return (
        <Badge variant="secondary" className="gap-1">
          <Loader2 className="size-3 animate-spin" />
          Pending
        </Badge>
      );
  }
}

export type ToolHeaderProps = HTMLAttributes<HTMLElement> & {
  label: string;
  state: ToolStatus;
};

export function ToolHeader({
  className,
  label,
  state,
  ...props
}: ToolHeaderProps) {
  return (
    <summary
      className={cn(
        "flex cursor-pointer list-none items-center gap-2 px-3 py-2 marker:hidden [&::-webkit-details-marker]:hidden",
        className
      )}
      {...props}
    >
      <ChevronDown className="size-4 text-zinc-500 transition-transform group-open:rotate-180 dark:text-zinc-400" />
      <Wrench className="size-4 text-zinc-500 dark:text-zinc-400" />
      <span className="font-medium text-zinc-800 dark:text-zinc-100">{label}</span>
      <span className="ml-auto">{statusBadge(state)}</span>
    </summary>
  );
}

export type ToolContentProps = HTMLAttributes<HTMLDivElement>;

export function ToolContent({
  children,
  className,
  ...props
}: ToolContentProps) {
  return (
    <div
      className={cn(
        "grid gap-3 border-t border-black/6 px-3 py-3 dark:border-white/6",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export type ToolInputProps = HTMLAttributes<HTMLDivElement> & {
  input?: string;
};

export function ToolInput({ className, input, ...props }: ToolInputProps) {
  if (!input) {
    return null;
  }

  return (
    <div className={cn("grid gap-1", className)} {...props}>
      <div className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
        Input
      </div>
      <pre className="overflow-x-auto rounded-lg bg-black/5 p-3 font-mono text-xs text-zinc-700 dark:bg-white/5 dark:text-zinc-200">
        {input}
      </pre>
    </div>
  );
}

export type ToolOutputProps = HTMLAttributes<HTMLDivElement> & {
  output?: ReactNode;
  errorText?: string;
};

export function ToolOutput({
  className,
  errorText,
  output,
  ...props
}: ToolOutputProps) {
  if (!output && !errorText) {
    return null;
  }

  return (
    <div className={cn("grid gap-1", className)} {...props}>
      <div className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
        {errorText ? "Error" : "Output"}
      </div>
      <div
        className={cn(
          "rounded-lg p-3 text-sm",
          errorText
            ? "bg-red-500/10 text-red-300"
            : "bg-black/5 text-zinc-700 dark:bg-white/5 dark:text-zinc-200"
        )}
      >
        {errorText ?? output}
      </div>
    </div>
  );
}
