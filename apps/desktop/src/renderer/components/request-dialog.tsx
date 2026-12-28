import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { buildAnswers, type AgentRequest, type QuestionDraft } from "@/lib/agent-requests";
import { describeBrowserTool } from "@/lib/browser-tools";
import { describeConnectedTool } from "@/lib/connections";
import { shortPaths } from "@/lib/short-paths";
import { cn } from "@/lib/utils";
import type { Connection, PermissionReply } from "@/types";

type RequestDialogProps = {
  /** The address of the page in Glass's browser. */
  browserUrl: string;
  connections: Connection[];
  /** The folder of the open chat. */
  directory: string;
  request: AgentRequest | undefined;
  chatTitle?: string;
  onPermission: (requestID: string, reply: PermissionReply) => void;
  onAnswer: (requestID: string, answers: string[][] | null) => void;
};

/** Shows the oldest thing the agent is waiting on: an approval or a question. */
export function RequestDialog({
  browserUrl,
  connections,
  directory,
  request,
  chatTitle,
  onPermission,
  onAnswer,
}: RequestDialogProps) {
  const dismiss = () => {
    if (request?.kind === "permission") {
      onPermission(request.id, "reject");
    } else if (request) {
      onAnswer(request.id, null);
    }
  };

  return (
    <Dialog open={Boolean(request)} onOpenChange={(open) => !open && dismiss()}>
      <DialogContent
        className="max-h-[82vh] overflow-y-auto sm:max-w-md"
        // Escape also stops the chat, so keep it from reaching that shortcut.
        onEscapeKeyDown={(event) => event.stopPropagation()}
      >
        {request?.kind === "permission" && (
          <PermissionRequest
            browserUrl={browserUrl}
            chatTitle={chatTitle}
            connections={connections}
            directory={directory}
            key={request.id}
            onReply={(reply) => onPermission(request.id, reply)}
            request={request}
          />
        )}
        {request?.kind === "question" && (
          <QuestionRequest
            chatTitle={chatTitle}
            key={request.id}
            onAnswer={(answers) => onAnswer(request.id, answers)}
            request={request}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PermissionRequest({
  browserUrl,
  connections,
  directory,
  request,
  chatTitle,
  onReply,
}: {
  browserUrl: string;
  connections: Connection[];
  directory: string;
  request: Extract<AgentRequest, { kind: "permission" }>;
  chatTitle?: string;
  onReply: (reply: PermissionReply) => void;
}) {
  const browserTool = describeBrowserTool(request.permission, request.toolInput, browserUrl);
  const tool = browserTool ?? describeConnectedTool(request.permission, connections);
  // A connected tool's pattern is always "*", so show what it would send instead.
  const details = browserTool
    ? browserTool.details
    : tool
      ? request.toolInput
      : request.permission === "edit"
        ? shortPaths(request.patterns.join("\n"), directory)
        : // A command is shown exactly as it would run.
          request.patterns.join("\n");

  return (
    <>
      <DialogHeader>
        <DialogTitle>Permission request</DialogTitle>
        <DialogDescription>
          {chatTitle
            ? `“${chatTitle}” wants to do something that needs your approval.`
            : "The assistant wants to do something that needs your approval."}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-3 py-2">
        <div className="space-y-1">
          <Label>{tool ? tool.service : "Permission"}</Label>
          <p
            className={cn(
              "rounded-lg border bg-muted/30 p-2.5 text-sm",
              !tool && "font-mono"
            )}
          >
            {tool ? tool.title : request.permission}
          </p>
        </div>
        {details && (
          <div className="space-y-1">
            <Label>Details</Label>
            <div className="whitespace-pre-wrap break-words rounded-lg border bg-muted/30 p-2.5 font-mono text-xs">
              {details}
            </div>
          </div>
        )}
      </div>
      <DialogFooter className="gap-2 sm:gap-0">
        <Button onClick={() => onReply("reject")} variant="outline">
          Deny
        </Button>
        <Button onClick={() => onReply("once")} variant="outline">
          Allow once
        </Button>
        <Button onClick={() => onReply("always")}>Allow always</Button>
      </DialogFooter>
    </>
  );
}

function QuestionRequest({
  request,
  chatTitle,
  onAnswer,
}: {
  request: Extract<AgentRequest, { kind: "question" }>;
  chatTitle?: string;
  onAnswer: (answers: string[][] | null) => void;
}) {
  const [drafts, setDrafts] = useState<QuestionDraft[]>(() =>
    request.questions.map(() => ({ selected: [], custom: "" }))
  );
  const answers = buildAnswers(drafts);

  const update = (index: number, next: Partial<QuestionDraft>) => {
    setDrafts((current) =>
      current.map((draft, position) => (position === index ? { ...draft, ...next } : draft))
    );
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (answers) onAnswer(answers);
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {request.questions.length > 1 ? "A few questions" : "A question for you"}
        </DialogTitle>
        <DialogDescription>
          {chatTitle ? `From “${chatTitle}”` : "The assistant needs your answer to continue."}
        </DialogDescription>
      </DialogHeader>
      {request.questions.map((question, index) => {
        const draft = drafts[index];

        return (
          <fieldset className="space-y-2" key={question.question}>
            <legend className="text-sm font-medium">{question.question}</legend>
            {question.options.map((option) => {
              const selected = draft.selected.includes(option.label);

              return (
                <button
                  aria-pressed={selected}
                  className={cn(
                    "block w-full rounded-lg border p-2.5 text-left text-sm transition-colors hover:bg-muted/50",
                    selected && "border-foreground bg-muted"
                  )}
                  key={option.label}
                  onClick={() => {
                    if (question.multiple) {
                      update(index, {
                        selected: selected
                          ? draft.selected.filter((label) => label !== option.label)
                          : [...draft.selected, option.label],
                      });
                    } else {
                      update(index, { selected: [option.label], custom: "" });
                    }
                  }}
                  type="button"
                >
                  {option.label}
                  {option.description && (
                    <span className="block text-xs text-muted-foreground">
                      {option.description}
                    </span>
                  )}
                </button>
              );
            })}
            {question.custom !== false && (
              <Input
                aria-label={`Your own answer to: ${question.question}`}
                onChange={(event) =>
                  update(index, {
                    custom: event.target.value,
                    ...(question.multiple ? {} : { selected: [] }),
                  })
                }
                placeholder="Or type your own answer"
                value={draft.custom}
              />
            )}
          </fieldset>
        );
      })}
      <DialogFooter className="gap-2 sm:gap-0">
        <Button onClick={() => onAnswer(null)} type="button" variant="outline">
          Skip
        </Button>
        <Button disabled={!answers} type="submit">
          Send answer
        </Button>
      </DialogFooter>
    </form>
  );
}
