ALTER TABLE public.account_access
  ADD COLUMN stripe_customer_id text,
  ADD COLUMN stripe_subscription_id text,
  ADD COLUMN subscription_status text,
  ADD COLUMN cancel_at_period_end boolean NOT NULL DEFAULT false,
  ADD COLUMN grace_until timestamptz,
  ADD COLUMN reminder_sent_for timestamptz;

CREATE INDEX account_access_expires_at_idx ON public.account_access (expires_at);

CREATE TABLE public.billing_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  stripe_enabled boolean NOT NULL DEFAULT false,
  paypal_enabled boolean NOT NULL DEFAULT true,
  stripe_price_id text,
  price_label text NOT NULL DEFAULT '$60 USD per year',
  reminder_enabled boolean NOT NULL DEFAULT true,
  reminder_days integer NOT NULL DEFAULT 7,
  grace_hours integer NOT NULL DEFAULT 48,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.billing_settings TO authenticated;
GRANT ALL ON public.billing_settings TO service_role;
ALTER TABLE public.billing_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY billing_settings_admin_read ON public.billing_settings
  FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

INSERT INTO public.billing_settings (id) VALUES (true);