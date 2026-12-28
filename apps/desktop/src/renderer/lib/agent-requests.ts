import type { AgentQuestion, OpencodeEvent } from "@/types";

/** Something the agent is waiting on. */
export type AgentRequest =
  | {
      kind: "permission";
      id: string;
      sessionID: string;
      permission: string;
      patterns: string[];
    }
  | { kind: "question"; id: string; sessionID: string; questions: AgentQuestion[] };

export type QuestionDraft = { selected: string[]; custom: string };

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
      });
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

/** Returns one list of answers per question, or null while any is unanswered. */
export function buildAnswers(drafts: QuestionDraft[]): string[][] | null {
  const answers = drafts.map(({ selected, custom }) =>
    custom.trim() ? [...selected, custom.trim()] : selected
  );

  return answers.every((answer) => answer.length > 0) ? answers : null;
}
