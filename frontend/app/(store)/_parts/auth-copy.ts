export type AuthMode = "sign-in" | "sign-up";

export const AUTH_COPY = {
  "sign-in": {
    eyebrow: "Account",
    title: "Welcome back.",
    lede: "Your orders and your refills.",
  },
  "sign-up": {
    eyebrow: "Create an account",
    title: "Keep your scent close.",
    lede: "It keeps your orders and your subscription. Checkout does not need one.",
  },
} as const;

export const ACCOUNT_PERKS = [
  "Refills every 30, 45, or 60 days, at 20% off",
  "Change the scent, skip a delivery, or pause",
  "Order again from this account",
];

export const GUEST_NOTE = "Bought as a guest? Look up any order with its number and your email.";
