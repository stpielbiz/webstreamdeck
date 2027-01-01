import { createWorkflow } from "@lovable.dev/workflows-sdk";

import { findDueReminders, sendRenewalEmail } from "@/lib/billing.server";

export const renewalReminders = createWorkflow({
  id: "renewal-reminders",
  version: "v1",
  description: "Emails each account a renewal notice shortly before its Jolzplay access runs out.",
}).handler(async (ctx) => {
  const due = await ctx.step("find-due-accounts", () => findDueReminders(), { meta: {
    title: "Find accounts to remind",
    description: `Finds the accounts whose access runs out soon.
- Takes accounts that expire within the number of days set in Admin (7 by default).
- Skips accounts that never expire and accounts already expired.
- Skips accounts already reminded for that expiry date.
- Finds nobody when renewal emails are switched off in Admin.
- Stops at 200 accounts per day.`,
  } });
  for (const account of due) {
    await ctx.step(`email-${account.userId}`, () => sendRenewalEmail(account.userId), { meta: {
      title: "Email the renewal notice",
      description: `Emails one account its renewal notice and records that it was sent.
- Accounts paying by card are told the date their card is charged.
- Other accounts get the expiry date, the price and a link to pay.
- Sends nothing if the account was renewed in the meantime.`,
      group: { id: "renewal-emails", label: "Renewal emails" },
    } });
  }
  return { reminded: due.length };
});
