// Schedules use the computer's local time.
//   { type: "interval", hours: 1-24 }
//   { type: "weekly", days: [0-6, Sunday = 0], time: "HH:MM" }

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function normalizeSchedule(schedule) {
  if (schedule?.type === "interval") {
    const hours = Number(schedule.hours);

    if (!Number.isInteger(hours) || hours < 1 || hours > 24) {
      throw new Error("Choose an interval between 1 and 24 hours.");
    }

    return { type: "interval", hours };
  }

  if (schedule?.type === "weekly") {
    const days = [...new Set(schedule.days)].sort((a, b) => a - b);

    if (days.length === 0 || days.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) {
      throw new Error("Choose at least one day.");
    }

    if (!TIME_PATTERN.test(schedule.time)) {
      throw new Error("Choose a valid time.");
    }

    return { type: "weekly", days, time: schedule.time };
  }

  throw new Error("Choose a schedule.");
}

/** The first run strictly after `from` (epoch ms). */
export function nextRunAfter(schedule, from) {
  if (schedule.type === "interval") {
    return from + schedule.hours * 60 * 60 * 1000;
  }

  const [hours, minutes] = schedule.time.split(":").map(Number);
  const start = new Date(from);

  // Eight days covers "same weekday next week" when today's time has passed.
  for (let offset = 0; offset <= 8; offset += 1) {
    const candidate = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + offset,
      hours,
      minutes
    );

    if (candidate.getTime() > from && schedule.days.includes(candidate.getDay())) {
      return candidate.getTime();
    }
  }

  throw new Error("Could not work out the next run.");
}
