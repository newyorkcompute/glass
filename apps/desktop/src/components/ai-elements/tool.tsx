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
        "group/details w-full overflow-hidden rounded-lg border bg-card text-sm",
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
        <Badge className="gap-1 bg-info/10 text-info">
          <Loader2 className="size-3 animate-spin" />
          Running
        </Badge>
      );
    case "completed":
      return (
        <Badge className="gap-1 bg-success/10 text-success">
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
        "flex cursor-pointer list-none items-center gap-2 min-h-9 px-3 py-1.5 marker:hidden [&::-webkit-details-marker]:hidden",
        className
      )}
      {...props}
    >
      <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 ease-out group-not-open/details:-rotate-90" />
      <Wrench className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 truncate" title={label}>{label}</span>
      <span className="ml-auto shrink-0">{statusBadge(state)}</span>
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
        "grid gap-3 border-t px-3 py-3",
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
      <div className="text-xs font-medium text-muted-foreground">
        Input
      </div>
      <pre className="overflow-x-auto rounded-md bg-muted p-2.5 font-mono text-xs">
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
      <div className="text-xs font-medium text-muted-foreground">
        {errorText ? "Error" : "Output"}
      </div>
      <div
        className={cn(
          "rounded-md p-2.5 text-xs",
          errorText
            ? "bg-destructive/10 text-destructive"
            : "bg-muted"
        )}
      >
        {errorText ?? output}
      </div>
    </div>
  );
}
