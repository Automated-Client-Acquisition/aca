import { format, isToday, isTomorrow } from "date-fns";

/** <input type="datetime-local"> value for a Date, in the browser's local time. */
export function toLocalInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** "Today 14:30", "Tomorrow 09:00", or "Mon 7 Dec, 09:00" in local time. */
export function formatScheduledFor(iso: string): string {
  const d = new Date(iso);
  const time = format(d, "HH:mm");
  if (isToday(d)) return `Today ${time}`;
  if (isTomorrow(d)) return `Tomorrow ${time}`;
  return format(d, "EEE d MMM, HH:mm");
}
