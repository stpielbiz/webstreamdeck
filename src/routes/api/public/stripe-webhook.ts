import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { syncSubscription } from "@/lib/billing.server";
import { verifyStripeSignature } from "@/lib/stripe-signature";
import { StripeError } from "@/lib/stripe.server";

const id = z.union([z.string(), z.object({ id: z.string() }).transform((value) => value.id)]).nullish();
const eventSchema = z.object({
  id: z.string(),
  type: z.string(),
  data: z.object({
    object: z.object({
      id: z.string().optional(),
      object: z.string().optional(),
      mode: z.string().nullish(),
      subscription: id,
      parent: z.object({ subscription_details: z.object({ subscription: id }).nullish() }).nullish(),
    }).passthrough(),
  }),
});

/** The subscription an event is about, if it is one this app acts on. */
function subscriptionOf(event: z.infer<typeof eventSchema>): string | null {
  const object = event.data.object;
  if (event.type.startsWith("customer.subscription.")) return object.id ?? null;
  if (event.type === "checkout.session.completed") return object.mode === "subscription" ? object.subscription ?? null : null;
  if (event.type === "invoice.paid" || event.type === "invoice.payment_failed") {
    return object.subscription ?? object.parent?.subscription_details?.subscription ?? null;
  }
  return null;
}

// Stripe calls this address. Every request is verified by its signature before anything is read.
export const Route = createFileRoute("/api/public/stripe-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["STRIPE_WEBHOOK_SECRET"];
        if (!secret) return new Response("Webhook not configured", { status: 503 });
        const body = await request.text();
        if (!(await verifyStripeSignature(body, request.headers.get("stripe-signature"), secret))) {
          return new Response("Invalid signature", { status: 400 });
        }
        const parsed = eventSchema.safeParse(JSON.parse(body));
        if (!parsed.success) return new Response("ignored");
        const subscriptionId = subscriptionOf(parsed.data);
        if (!subscriptionId) return new Response("ignored");
        try {
          // The event only names the subscription; its current state is read from Stripe,
          // so repeated or out-of-order deliveries always end at the same result.
          const outcome = await syncSubscription(subscriptionId);
          console.log("Stripe event", parsed.data.type, outcome);
          return new Response("ok");
        } catch (error) {
          // A subscription that no longer exists can never succeed: don't make Stripe retry it.
          if (error instanceof StripeError && error.status === 404) return new Response("ignored");
          console.error("Stripe event failed", parsed.data.type, error);
          return new Response("Temporary failure", { status: 500 });
        }
      },
    },
  },
});
