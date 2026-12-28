import { CircleDollarSign } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ipcErrorMessage } from "@/lib/ipc-error";
import { formatCost, formatTokens } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { SpendingGroup, SpendingSummary, SpendingTotals } from "@/types";

const warnAt = 0.8;

function usedShare(summary: SpendingSummary | null) {
  return summary?.limit ? summary.month.cost / summary.limit : 0;
}

/** Costs for the open chat and the month, kept current while the agent works. */
function useSpending(sessionID: string | null) {
  const [summary, setSummary] = useState<SpendingSummary | null>(null);
  const [chat, setChat] = useState<{ sessionID: string; totals: SpendingTotals } | null>(null);
  const lastShare = useRef<number | null>(null);

  useEffect(() => {
    const apply = (next: SpendingSummary) => {
      const share = usedShare(next);
      if (lastShare.current !== null && lastShare.current < warnAt && share >= warnAt && share < 1) {
        toast.warning(
          `You've used ${formatCost(next.month.cost)} of your ${formatCost(next.limit ?? 0)} limit this month.`
        );
      }
      lastShare.current = share;
      setSummary(next);
    };

    window.glass.getSpending().then(apply).catch(() => {});
    const offChange = window.glass.onSpendingChanged(apply);
    const offLimit = window.glass.onSpendingLimitReached(() =>
      toast.error("Glass stopped because you reached your monthly spending limit.")
    );
    return () => {
      offChange();
      offLimit();
    };
  }, []);

  useEffect(() => {
    if (!sessionID) return;
    let current = true;
    window.glass
      .getChatSpending(sessionID)
      .then((totals) => current && setChat({ sessionID, totals }))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [sessionID, summary]);

  return { summary, chat: chat?.sessionID === sessionID ? chat.totals : null, setSummary };
}

function amount(totals: SpendingTotals) {
  return totals.cost > 0 || totals.tokens === 0
    ? formatCost(totals.cost)
    : formatTokens(totals.tokens);
}

function Breakdown({
  title,
  groups,
}: {
  title: string;
  groups: Array<SpendingGroup & { label: string }>;
}) {
  if (groups.length === 0) return null;

  return (
    <section>
      <h3 className="mb-1 text-xs font-medium text-muted-foreground">{title}</h3>
      <ul className="text-sm">
        {groups.map((group) => (
          <li className="flex items-baseline justify-between gap-4 py-1" key={group.name}>
            <span className="min-w-0 truncate" title={group.name}>
              {group.label}
            </span>
            <span className="shrink-0 tabular-nums">{amount(group)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function LimitForm({
  summary,
  onSaved,
}: {
  summary: SpendingSummary;
  onSaved: (summary: SpendingSummary) => void;
}) {
  const [value, setValue] = useState(summary.limit?.toString() ?? "");

  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        window.glass
          .setSpendingLimit(value.trim() || null)
          .then((next) => {
            onSaved(next);
            toast.success(next.limit ? "Monthly limit saved." : "Monthly limit removed.");
          })
          .catch((error) => toast.error(ipcErrorMessage(error)));
      }}
    >
      <Label htmlFor="spending-limit">Monthly limit in US dollars</Label>
      <div className="flex gap-2">
        <Input
          id="spending-limit"
          inputMode="decimal"
          onChange={(event) => setValue(event.target.value)}
          placeholder="No limit"
          value={value}
        />
        <Button type="submit" variant="outline">
          Save
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Chats and automations stop once the month reaches this amount. A reply already in progress
        can go slightly over. Models without a price keep working.
      </p>
    </form>
  );
}

export function SpendingButton({ sessionID }: { sessionID: string | null }) {
  const { summary, chat, setSummary } = useSpending(sessionID);
  const share = usedShare(summary);

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          aria-label="Spending"
          className={cn(
            "tabular-nums text-zinc-600 dark:text-zinc-300",
            share >= warnAt && "text-amber-700 dark:text-amber-400"
          )}
          size="sm"
          title={chat ? "Cost of this chat" : "Spending"}
          variant="ghost"
        >
          <CircleDollarSign className="size-4" />
          {chat && chat.tokens > 0 ? amount(chat) : null}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[82vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Spending</DialogTitle>
          <DialogDescription>
            Estimates from each model's public prices. Your provider's bill has the exact amount.
          </DialogDescription>
        </DialogHeader>
        {summary && (
          <div className="space-y-5 py-1">
            <dl className="grid grid-cols-2 gap-4">
              <div>
                <dt className="text-xs text-muted-foreground">This month</dt>
                <dd className="text-2xl font-medium tabular-nums">
                  {formatCost(summary.month.cost)}
                </dd>
                <dd className="text-xs text-muted-foreground">
                  {formatTokens(summary.month.tokens)}
                </dd>
              </div>
              {chat && (
                <div>
                  <dt className="text-xs text-muted-foreground">This chat</dt>
                  <dd className="text-2xl font-medium tabular-nums">{formatCost(chat.cost)}</dd>
                  <dd className="text-xs text-muted-foreground">{formatTokens(chat.tokens)}</dd>
                </div>
              )}
            </dl>
            {summary.limit !== null && (
              <div>
                <div
                  aria-label="Share of monthly limit used"
                  aria-valuemax={100}
                  aria-valuemin={0}
                  aria-valuenow={Math.min(100, Math.round(share * 100))}
                  className="h-1.5 overflow-hidden rounded-full bg-black/8 dark:bg-white/10"
                  role="progressbar"
                >
                  <div
                    className={cn(
                      "h-full rounded-full bg-zinc-800 dark:bg-zinc-200",
                      share >= warnAt && "bg-amber-600 dark:bg-amber-400"
                    )}
                    style={{ width: `${Math.min(100, share * 100)}%` }}
                  />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {Math.round(share * 100)}% of your {formatCost(summary.limit)} limit
                </p>
              </div>
            )}
            <Breakdown groups={summary.month.folders} title="By folder" />
            <Breakdown
              groups={summary.month.models.map((group) => ({
                ...group,
                label: group.name.slice(group.name.indexOf("/") + 1),
              }))}
              title="By model"
            />
            {summary.month.unpricedTokens > 0 && (
              <p className="text-xs text-muted-foreground">
                {formatTokens(summary.month.unpricedTokens)} came from models with no known price,
                such as local ones, so they aren't in the total.
              </p>
            )}
            <LimitForm onSaved={setSummary} summary={summary} />
            <p className="text-xs text-muted-foreground">
              Monthly totals count from {new Date(summary.since).toLocaleDateString()}.
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
