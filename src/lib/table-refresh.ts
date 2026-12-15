export const TABLE_REFRESH_SCHEDULES = [
  ["off", "Off"], ["hourly", "Hourly"], ["daily", "Daily"], ["weekly", "Weekly"],
  ["biweekly", "Every two weeks"], ["monthly", "Monthly"], ["quarterly", "Quarterly"],
] as const;

export type TableRefreshSchedule = typeof TABLE_REFRESH_SCHEDULES[number][0];
