import type { FormEvent } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Questionnaire,
  QuestionnaireActions,
  QuestionnaireChoice,
  QuestionnaireChoiceDescription,
  QuestionnaireChoices,
  QuestionnaireError,
  QuestionnaireInput,
  QuestionnaireItem,
  QuestionnaireNext,
  QuestionnairePrevious,
  QuestionnaireProgress,
  QuestionnaireSubmit,
  QuestionnaireTitle,
} from "@/components/ui/questionnaire";
import { questionField, readAnswers, type AgentRequest } from "@/lib/agent-requests";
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
              "rounded-lg bg-muted p-2.5 text-sm",
              !tool && "font-mono"
            )}
          >
            {tool ? tool.title : request.permission}
          </p>
        </div>
        {details && (
          <div className="space-y-1">
            <Label>Details</Label>
            <div className="whitespace-pre-wrap break-words rounded-lg bg-muted p-2.5 font-mono text-xs">
              {details}
            </div>
          </div>
        )}
      </div>
      <DialogFooter>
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
  const several = request.questions.length > 1;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const answers = readAnswers(new FormData(event.currentTarget), request.questions.length);
    if (answers) onAnswer(answers);
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{several ? "A few questions" : "A question for you"}</DialogTitle>
        <DialogDescription>
          {chatTitle ? `From “${chatTitle}”` : "The assistant needs your answer to continue."}
        </DialogDescription>
      </DialogHeader>
      <Questionnaire onSubmit={submit} shortcuts="numbers">
        {several && (
          <QuestionnaireProgress
            render={(props, { current, total }) => (
              <div {...props}>
                Question {current} of {total}
              </div>
            )}
          />
        )}
        {request.questions.map((question, index) => (
          <QuestionnaireItem
            key={questionField(index)}
            multiple={question.multiple}
            name={questionField(index)}
            required
          >
            <QuestionnaireTitle>{question.question}</QuestionnaireTitle>
            <QuestionnaireChoices>
              {question.options.map((option) => (
                <QuestionnaireChoice key={option.label} value={option.label}>
                  <span>{option.label}</span>
                  {option.description && (
                    <QuestionnaireChoiceDescription>
                      {option.description}
                    </QuestionnaireChoiceDescription>
                  )}
                </QuestionnaireChoice>
              ))}
              {question.custom !== false && (
                <QuestionnaireInput
                  aria-label={`Your own answer to: ${question.question}`}
                  placeholder={
                    question.options.length > 0 ? "Or type your own answer" : "Type your answer"
                  }
                />
              )}
            </QuestionnaireChoices>
            <QuestionnaireError>Choose or type an answer to continue.</QuestionnaireError>
          </QuestionnaireItem>
        ))}
        <QuestionnaireActions>
          <QuestionnairePrevious />
          <Button
            className="col-start-2"
            onClick={() => onAnswer(null)}
            type="button"
            variant="outline"
          >
            {several ? "Skip all" : "Skip"}
          </Button>
          <QuestionnaireNext />
          <QuestionnaireSubmit>{several ? "Send answers" : "Send answer"}</QuestionnaireSubmit>
        </QuestionnaireActions>
      </Questionnaire>
    </>
  );
}
