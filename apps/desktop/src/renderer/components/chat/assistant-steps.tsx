import {
  Bot,
  Brain,
  FilePen,
  FileText,
  Globe,
  ListTodo,
  MessageCircleQuestion,
  Search,
  Terminal,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";

import { MessageResponse } from "../../../components/ai-elements/message";
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockLine,
  CodeBlockTitle,
} from "@/components/ui/code-block";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";
import type { ChatMessage } from "@/lib/chat-state";
import { describeToolStep, type ToolStep } from "@/lib/tool-steps";
import type { ToolCallSummary } from "@/types";

const icons: Record<string, LucideIcon> = {
  bash: Terminal,
  read: FileText,
  edit: FilePen,
  write: FilePen,
  apply_patch: FilePen,
  glob: Search,
  grep: Search,
  list: Search,
  webfetch: Globe,
  websearch: Globe,
  question: MessageCircleQuestion,
  todowrite: ListTodo,
  task: Bot,
};

/** What the assistant thought and did on the way to its reply. */
export function AssistantSteps({
  directory,
  message,
}: {
  directory: string;
  message: ChatMessage;
}) {
  if (!message.reasoning && !message.tools?.length) return null;

  return (
    <Trace>
      {message.reasoning && (
        <ReasoningStep
          text={message.reasoning}
          thinking={Boolean(message.pending) && !message.content && !message.tools?.length}
        />
      )}
      {message.tools?.map((tool) => (
        <ToolStepLine directory={directory} key={tool.id} tool={tool} />
      ))}
    </Trace>
  );
}

function ReasoningStep({ text, thinking }: { text: string; thinking: boolean }) {
  // Follows the reply until the person opens or closes it.
  const [chosen, setChosen] = useState<boolean>();

  return (
    <TraceCollapsible onOpenChange={setChosen} open={chosen ?? thinking}>
      <TraceCollapsibleTrigger>
        <TraceLine status={thinking ? "running" : undefined}>
          <TraceIcon>
            <Brain />
          </TraceIcon>
          <TraceTitle>{thinking ? "Thinking…" : "Thought it through"}</TraceTitle>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="text-sm">
        <MessageResponse>{text}</MessageResponse>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}

function ToolStepLine({ directory, tool }: { directory: string; tool: ToolCallSummary }) {
  const [chosen, setChosen] = useState<boolean>();
  const { title, body } = describeToolStep(tool, directory);
  const failed = tool.state === "error";
  const Icon =
    icons[tool.name] ?? (tool.name.startsWith("glass-browser_") ? Globe : Wrench);
  const hasDetails =
    Boolean(tool.output || tool.error) ||
    body.kind === "command" ||
    body.kind === "diff" ||
    body.kind === "file" ||
    (body.kind === "other" && Boolean(body.input));

  const line = (
    <TraceLine
      status={failed ? "error" : tool.state === "completed" ? undefined : "running"}
      title={title}
    >
      <TraceIcon>
        <Icon />
      </TraceIcon>
      <TraceTitle>{title}</TraceTitle>
      {failed && !title.startsWith("Could not") && (
        <TraceDescription className="text-current">Failed</TraceDescription>
      )}
    </TraceLine>
  );

  if (!hasDetails) return <div>{line}</div>;

  return (
    <TraceCollapsible onOpenChange={setChosen} open={chosen ?? failed}>
      <TraceCollapsibleTrigger>{line}</TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
          <StepBody body={body} output={tool.output} />
          {/* A change that worked says so in one line. More than that is a problem it found. */}
          {(body.kind === "diff" || body.kind === "file") && tool.output?.trim().includes("\n") && (
            <TextBlock label="Output" text={tool.output} titled />
          )}
          {tool.error && (
            <CodeBlock size="sm" variant="destructive">
              <CodeBlockContent aria-label="Error" className="max-h-64" wrap>
                {tool.error}
              </CodeBlockContent>
            </CodeBlock>
          )}
        </div>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}

function StepBody({ body, output }: { body: ToolStep["body"]; output?: string }) {
  switch (body.kind) {
    case "command":
      return (
        <CodeBlock size="sm">
          <CodeBlockHeader>
            <CodeBlockTitle className="font-mono font-normal" title={body.command}>
              $ {body.command}
            </CodeBlockTitle>
            <CodeBlockActions>
              <CodeBlockCopyButton aria-label="Copy command" value={body.command} />
            </CodeBlockActions>
          </CodeBlockHeader>
          {output && (
            <CodeBlockContent aria-label="Output" className="max-h-64" wrap>
              {output}
            </CodeBlockContent>
          )}
        </CodeBlock>
      );
    case "diff":
      return (
        <CodeBlock size="sm">
          <CodeBlockContent aria-label="Changes" className="max-h-64" wrap>
            {body.lines.map((line, index) => (
              <CodeBlockLine
                className="pl-6!"
                key={index}
                variant={line.type === "added" || line.type === "removed" ? line.type : "default"}
              >
                {line.text}
              </CodeBlockLine>
            ))}
          </CodeBlockContent>
        </CodeBlock>
      );
    case "file":
      return (
        <CodeBlock size="sm">
          <CodeBlockContent aria-label="File text" className="max-h-64" lineNumbers wrap>
            {body.text}
          </CodeBlockContent>
          <CopyText value={body.text} />
        </CodeBlock>
      );
    case "read":
      return output ? <TextBlock label="Output" text={output} /> : null;
    case "other":
      return (
        <>
          {body.input && <TextBlock label="Input" text={body.input} titled />}
          {output && <TextBlock label="Output" text={output} titled />}
        </>
      );
  }
}

function TextBlock({ label, text, titled }: { label: string; text: string; titled?: boolean }) {
  return (
    <CodeBlock size="sm">
      {titled && (
        <CodeBlockHeader>
          <CodeBlockTitle>{label}</CodeBlockTitle>
          <CodeBlockActions>
            <CodeBlockCopyButton aria-label={`Copy ${label.toLowerCase()}`} value={text} />
          </CodeBlockActions>
        </CodeBlockHeader>
      )}
      <CodeBlockContent aria-label={label} className="max-h-64" wrap>
        {text}
      </CodeBlockContent>
      {!titled && <CopyText value={text} />}
    </CodeBlock>
  );
}

function CopyText({ value }: { value: string }) {
  return (
    <CodeBlockActions>
      <CodeBlockCopyButton value={value} />
    </CodeBlockActions>
  );
}
