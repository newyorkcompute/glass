import type { AgentQuestion, OpencodeEvent } from "@/types";

/** Something the agent is waiting on. */
export type AgentRequest =
  | {
      kind: "permission";
      id: string;
      sessionID: string;
      permission: string;
      patterns: string[];
      callID?: string;
      toolInput?: string;
    }
  | { kind: "question"; id: string; sessionID: string; questions: AgentQuestion[] };

function addRequest(requests: AgentRequest[], next: AgentRequest) {
  return requests.some((request) => request.id === next.id) ? requests : [...requests, next];
}

export function removeRequest(requests: AgentRequest[], requestID: string) {
  return requests.filter((request) => request.id !== requestID);
}

/** Keeps the queue of requests in step with opencode's events. */
export function updateRequests(requests: AgentRequest[], event: OpencodeEvent): AgentRequest[] {
  switch (event.type) {
    case "permission.asked":
      return addRequest(requests, {
        kind: "permission",
        id: event.request.id,
        sessionID: event.sessionID,
        permission: event.request.permission,
        patterns: event.request.patterns ?? [],
        callID: event.request.tool?.callID,
        toolInput: event.request.toolInput,
      });
    // opencode often asks a moment before it says what the tool would be called with.
    case "message.part.updated": {
      const { callID, state } = event.part;
      const input = state?.input;
      const waiting = requests.some(
        (request) =>
          request.kind === "permission" && request.callID === callID && !request.toolInput
      );
      if (!callID || !waiting || !input || Object.keys(input).length === 0) return requests;
      return requests.map((request) =>
        request.kind === "permission" && request.callID === callID
          ? { ...request, toolInput: JSON.stringify(input, null, 2) }
          : request
      );
    }
    case "question.asked":
      return addRequest(requests, {
        kind: "question",
        id: event.request.id,
        sessionID: event.sessionID,
        questions: event.request.questions,
      });
    case "permission.replied":
    case "question.replied":
    case "question.rejected":
      return removeRequest(requests, event.requestID);
    // A chat that has stopped is no longer waiting for anything.
    case "session.idle":
    case "session.deleted":
      return requests.filter((request) => request.sessionID !== event.sessionID);
    default:
      return requests;
  }
}

/** The form field that holds the answer to one of the questions. */
export const questionField = (index: number) => `question-${index}`;

/** Returns one list of answers per question, or null while any is unanswered. */
export function readAnswers(form: FormData, questionCount: number): string[][] | null {
  const answers = Array.from({ length: questionCount }, (_, index) =>
    form
      .getAll(questionField(index))
      .map((answer) => String(answer).trim())
      .filter(Boolean)
  );

  return answers.every((answer) => answer.length > 0) ? answers : null;
}
