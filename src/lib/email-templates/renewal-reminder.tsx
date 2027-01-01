import * as React from "react";
import { Body, Button, Container, Head, Heading, Html, Preview, Text } from "@react-email/components";
import type { TemplateEntry } from "./registry";

interface Props {
  expiresAt?: string | null; priceLabel?: string; autoRenew?: boolean;
  cardEnabled?: boolean; paypalEnabled?: boolean; payUrl?: string;
}
const day = (iso?: string | null) => iso
  ? new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" })
  : "soon";

function RenewalReminder({ expiresAt, priceLabel = "$60 USD per year", autoRenew, cardEnabled, paypalEnabled, payUrl = "https://jolzplay.com/pay" }: Props) {
  const date = day(expiresAt);
  return <Html lang="en" dir="ltr"><Head />
    <Preview>{autoRenew ? `Your Jolzplay account renews on ${date}` : `Your Jolzplay account expires on ${date}`}</Preview>
    <Body style={{ backgroundColor: "#ffffff", fontFamily: "Arial, sans-serif", color: "#121826" }}>
      <Container style={{ padding: "28px", maxWidth: "560px" }}>
        <Heading style={{ fontSize: "22px" }}>{autoRenew ? "Your Jolzplay renewal is coming up" : "Time to renew Jolzplay"}</Heading>
        {autoRenew ? <>
          <Text>Your Jolzplay account renews automatically on <strong>{date}</strong>. Your card will be charged {priceLabel} and there is nothing you need to do.</Text>
          <Text>To change your card or cancel, open your billing page before that date.</Text>
          <Button href={payUrl} style={button}>Manage billing</Button>
        </> : <>
          <Text>Your Jolzplay account expires on <strong>{date}</strong>. Renew for {priceLabel} to keep Live TV, movies and shows working on your TV and on the website.</Text>
          {cardEnabled && <Text>Pay by card in a minute — your new year starts when your current time runs out, so you lose nothing by paying early.</Text>}
          {paypalEnabled && <Text>{cardEnabled ? "You can also pay by PayPal Friends and Family; the steps are on the same page." : "Pay by PayPal Friends and Family; the steps are on the payment page."}</Text>}
          <Button href={payUrl} style={button}>Renew now</Button>
        </>}
        <Text style={{ color: "#667085", fontSize: "13px" }}>Sign in with your Jolzplay email if asked. On your TV, the same options are on the Home screen.</Text>
      </Container>
    </Body></Html>;
}
const button = { backgroundColor: "#16a34a", color: "#ffffff", padding: "12px 20px", borderRadius: "8px", fontWeight: 700, textDecoration: "none" };

export const template = {
  component: RenewalReminder,
  subject: (data) => data["autoRenew"] ? "Your Jolzplay account renews soon" : "Your Jolzplay account expires soon",
  displayName: "Renewal reminder",
  previewData: { expiresAt: "2027-01-08T23:59:59Z", priceLabel: "$60 USD per year", autoRenew: false, cardEnabled: true, paypalEnabled: true, payUrl: "https://jolzplay.com/pay" },
} satisfies TemplateEntry;
