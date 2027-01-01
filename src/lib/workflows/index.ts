import { daily, defineSchedule, registerWorkflows } from "@lovable.dev/workflows-sdk";

import { renewalReminders } from "./renewal-reminders";

const renewalSchedule = defineSchedule({
  id: "renewal-reminders-daily",
  workflow: renewalReminders,
  cadence: daily({ at: [15] }),
  timeZone: "UTC",
  input: {},
  overlapPolicy: "skip",
});

export default registerWorkflows({ workflows: [renewalReminders], triggers: [renewalSchedule] });
