import type { AutomationAccess, AutomationRun, AutomationSchedule } from "@/types";

export const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const everyDay = [0, 1, 2, 3, 4, 5, 6];
const weekdays = [1, 2, 3, 4, 5];

export const accessOptions: Record<
  AutomationAccess,
  { label: string; description: string }
> = {
  "read-only": {
    label: "Read only",
    description:
      "Reads files in the folder and pages on the web. It can't change files, run commands or use connected tools.",
  },
  "read-connected": {
    label: "Read files and connected tools",
    description:
      "Reads files in the folder and your connected email, calendar and other listed services. It can't send or change anything, or open web pages.",
  },
  "edit-files": {
    label: "Edit files",
    description:
      "Also creates and changes files in the folder. It can't run commands or use connected tools.",
  },
  "full-access": {
    label: "Full access",
    description:
      "Runs any command and uses any connected tool without asking you, including ones that send or delete things.",
  },
};

const webMemoryRisk =
  "A web page or file it reads could trick it into sending these details to a website.";

/** Where remembered details could end up, by what the run may do. */
export const memoryRisks: Record<AutomationAccess, string> = {
  "read-only": webMemoryRisk,
  "read-connected":
    "It can't open web pages or send messages, so these details stay with your model and connected services.",
  "edit-files": webMemoryRisk,
  "full-access":
    "It could send these details to any website or connected tool, and its commands could change the memory files.",
};

export const runStatusLabels: Record<AutomationRun["status"], string> = {
  queued: "Waiting to start",
  running: "Running",
  succeeded: "Finished",
  failed: "Failed",
  "timed-out": "Ran out of time",
  stopped: "Stopped",
  interrupted: "Interrupted",
};

function sameDays(a: number[], b: number[]) {
  return a.length === b.length && b.every((day) => a.includes(day));
}

function formatTime(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  return new Date(2000, 0, 1, hours, minutes).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
}

export function describeSchedule(schedule: AutomationSchedule) {
  if (schedule.type === "interval") {
    return schedule.hours === 1 ? "Every hour" : `Every ${schedule.hours} hours`;
  }

  const time = formatTime(schedule.time);

  if (sameDays(schedule.days, everyDay)) {
    return `Every day at ${time}`;
  }

  if (sameDays(schedule.days, weekdays)) {
    return `Weekdays at ${time}`;
  }

  return `${schedule.days.map((day) => dayNames[day]).join(", ")} at ${time}`;
}

export function formatMoment(timestamp: number) {
  const date = new Date(timestamp);
  const time = date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  const dayDifference = Math.round(
    (new Date(date).setHours(0, 0, 0, 0) - midnight.getTime()) / 86_400_000
  );

  if (dayDifference === 0) {
    return `today at ${time}`;
  }

  if (dayDifference === 1) {
    return `tomorrow at ${time}`;
  }

  if (dayDifference === -1) {
    return `yesterday at ${time}`;
  }

  return `${date.toLocaleDateString([], { month: "short", day: "numeric" })} at ${time}`;
}

export function isRunActive(run: AutomationRun | undefined) {
  return run?.status === "queued" || run?.status === "running";
}
