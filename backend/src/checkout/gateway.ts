import Stripe from "stripe";

/** A US address the customer saved on their account. Checkout prefills its shipping form from this. */
export interface ProfileShipping {
  name: string;
  address: {
    line1: string;
    line2?: string | null;
    city: string;
    state: string;
    postal_code: string;
    country: "US";
  };
}

export interface CheckoutSessionInput {
  orderId: string;
  lines: { name: string; unitAmountCents: number; quantity: number }[];
  currency: string;
  email?: string;
  /** Signed-in customer. Checkout then prefills from this customer instead of asking for an email. */
  customerId?: string;
  shipping?: ProfileShipping;
  successUrl: string;
  cancelUrl: string;
  expiresAt: Date;
}

/** The one seam between us and the payment provider, so tests can swap in a fake. */
export interface SubscriptionCheckoutInput {
  subscriptionId: string;
  customerId: string;
  priceLookupKey: string;
  quantity: number;
  shipping?: ProfileShipping;
  successUrl: string;
  cancelUrl: string;
  expiresAt: Date;
}

/** The card a customer can see. No payment-provider ids. */
export type CardOnFile = { brand: string; last4: string; expMonth: number; expYear: number };

export interface PaymentGateway {
  createCheckoutSession(input: CheckoutSessionInput): Promise<{ id: string; url: string }>;
  /** Find or create the provider's customer record for one of our users. */
  ensureCustomer(input: { userId: string; email: string; name: string }): Promise<string>;
  /** The customer's default card, or null when they have not saved one. */
  cardOnFile(customerId: string): Promise<CardOnFile | null>;
  /**
   * A short-lived page where the customer can replace that card or their billing name
   * and address. Cancel, pause, and plan changes stay on our account page.
   */
  billingPortal(customerId: string, returnUrl: string): Promise<{ url: string }>;
  createSubscriptionCheckout(input: SubscriptionCheckoutInput): Promise<{ id: string; url: string }>;
  /** Move the next charge to `until` without charging anything now. */
  deferNextCharge(providerSubscriptionId: string, until: Date): Promise<void>;
  cancelAtPeriodEnd(providerSubscriptionId: string): Promise<void>;
  /**
   * Refund part or all of a payment. Pass the payment intent for one-time orders, or the
   * invoice for a subscription shipment. `idempotencyKey` makes a retried call return the same refund.
   */
  refund(input: {
    paymentIntentId: string | null;
    invoiceId: string | null;
    amountCents: number;
    orderId: string;
    idempotencyKey: string;
  }): Promise<{ id: string }>;
  /** Stop charging until resumed. Invoices raised meanwhile are voided. */
  pauseBilling(providerSubscriptionId: string): Promise<void>;
  /** Start charging again; returns when the next charge falls, if the provider says. */
  resumeBilling(providerSubscriptionId: string): Promise<{ nextChargeAt: Date | null }>;
  /** Swap the price on the next invoice. Nothing is charged now. */
  changeSubscriptionPrice(providerSubscriptionId: string, priceLookupKey: string): Promise<void>;
}

function cardOnFileFrom(method: Stripe.PaymentMethod | string | null | undefined): CardOnFile | null {
  if (!method || typeof method === "string" || method.type !== "card" || !method.card) return null;
  return {
    brand: method.card.brand,
    last4: method.card.last4,
    expMonth: method.card.exp_month,
    expYear: method.card.exp_year,
  };
}

export function createStripeGateway(stripe: Stripe): PaymentGateway {
  /** Reused so each visit does not create another portal configuration. */
  let portalConfigurationId: string | undefined;

  async function portalConfiguration() {
    if (portalConfigurationId) return portalConfigurationId;
    const listed = await stripe.billingPortal.configurations.list({ limit: 100, active: true });
    const ours = listed.data.find((configuration) => configuration.metadata?.airone === "account-billing");
    if (ours) {
      portalConfigurationId = ours.id;
      return ours.id;
    }
    const created = await stripe.billingPortal.configurations.create({
      name: "Aironé account",
      metadata: { airone: "account-billing" },
      business_profile: { headline: "Aironé" },
      features: {
        payment_method_update: { enabled: true },
        customer_update: { enabled: true, allowed_updates: ["name", "address"] },
        invoice_history: { enabled: false },
        subscription_cancel: { enabled: false },
        subscription_pause: { enabled: false },
        subscription_update: { enabled: false, default_allowed_updates: [], products: [] },
      },
    });
    portalConfigurationId = created.id;
    return created.id;
  }

  /** Checkout reads the shipping form from the Stripe customer, not from the session itself. */
  async function rememberShipping(customerId: string, shipping: ProfileShipping) {
    await stripe.customers.update(customerId, {
      shipping: {
        name: shipping.name,
        address: {
          line1: shipping.address.line1,
          line2: shipping.address.line2 || undefined,
          city: shipping.address.city,
          state: shipping.address.state,
          postal_code: shipping.address.postal_code,
          country: "US",
        },
      },
    });
  }

  return {
    async createCheckoutSession(input) {
      const knownCustomer = Boolean(input.customerId && input.shipping);
      if (knownCustomer) await rememberShipping(input.customerId!, input.shipping!);
      const session = await stripe.checkout.sessions.create(
        {
        mode: "payment",
        // A guest becomes a Stripe customer. A signed-in customer with a saved address is reused so Checkout prefills it.
        ...(knownCustomer
          ? { customer: input.customerId, customer_update: { shipping: "auto" as const } }
          : { customer_creation: "always" as const, customer_email: input.email }),
        client_reference_id: input.orderId,
        metadata: { order_id: input.orderId },
        line_items: input.lines.map((l) => ({
          quantity: l.quantity,
          price_data: { currency: input.currency, unit_amount: l.unitAmountCents, product_data: { name: l.name } },
        })),
        shipping_address_collection: { allowed_countries: ["US"] },
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
        expires_at: Math.floor(input.expiresAt.getTime() / 1000),
        },
        // A retried request for the same order returns the same session instead of a second one.
        { idempotencyKey: `checkout-${input.orderId}` },
      );
      if (!session.url) throw new Error("Stripe returned a checkout session without a URL");
      return { id: session.id, url: session.url };
    },

    async ensureCustomer({ userId, email, name }) {
      const customer = await stripe.customers.create(
        { email, name, metadata: { user_id: userId } },
        { idempotencyKey: `customer-${userId}` },
      );
      return customer.id;
    },

    async cardOnFile(customerId) {
      const customer = await stripe.customers.retrieve(customerId, {
        expand: ["invoice_settings.default_payment_method"],
      });
      if (customer.deleted) return null;
      const preferred = cardOnFileFrom(customer.invoice_settings?.default_payment_method);
      if (preferred) return preferred;
      const list = await stripe.paymentMethods.list({ customer: customerId, type: "card", limit: 1 });
      return cardOnFileFrom(list.data[0]);
    },

    async billingPortal(customerId, returnUrl) {
      const session = await stripe.billingPortal.sessions.create({
        customer: customerId,
        return_url: returnUrl,
        configuration: await portalConfiguration(),
      });
      return { url: session.url };
    },

    async createSubscriptionCheckout(input) {
      const prices = await stripe.prices.list({ lookup_keys: [input.priceLookupKey], active: true, limit: 1 });
      const price = prices.data[0];
      if (!price) throw new Error(`No Stripe price with lookup key ${input.priceLookupKey}; run npm run stripe:sync`);
      if (input.shipping) await rememberShipping(input.customerId, input.shipping);
      const session = await stripe.checkout.sessions.create(
        {
          mode: "subscription",
          customer: input.customerId,
          ...(input.shipping ? { customer_update: { shipping: "auto" as const } } : {}),
          client_reference_id: input.subscriptionId,
          metadata: { subscription_id: input.subscriptionId },
          // Copied onto the Stripe subscription, and from there onto every invoice it raises.
          subscription_data: { metadata: { subscription_id: input.subscriptionId } },
          line_items: [{ price: price.id, quantity: input.quantity }],
          shipping_address_collection: { allowed_countries: ["US"] },
          success_url: input.successUrl,
          cancel_url: input.cancelUrl,
          expires_at: Math.floor(input.expiresAt.getTime() / 1000),
        },
        { idempotencyKey: `sub-checkout-${input.subscriptionId}` },
      );
      if (!session.url) throw new Error("Stripe returned a checkout session without a URL");
      return { id: session.id, url: session.url };
    },

    async deferNextCharge(providerSubscriptionId, until) {
      await stripe.subscriptions.update(providerSubscriptionId, {
        trial_end: Math.floor(until.getTime() / 1000),
        proration_behavior: "none",
      });
    },

    async cancelAtPeriodEnd(providerSubscriptionId) {
      await stripe.subscriptions.update(providerSubscriptionId, { cancel_at_period_end: true });
    },

    async refund({ paymentIntentId, invoiceId, amountCents, orderId, idempotencyKey }) {
      let paymentIntent = paymentIntentId;
      if (!paymentIntent && invoiceId) {
        // Subscription invoices carry their payment in the invoice's payments list.
        const payments = await stripe.invoicePayments.list({ invoice: invoiceId, limit: 10 });
        const paid = payments.data.find((p) => p.status === "paid" && p.payment.type === "payment_intent");
        const pi = paid?.payment.payment_intent;
        paymentIntent = typeof pi === "string" ? pi : (pi?.id ?? null);
      }
      if (!paymentIntent) throw new Error("No payment found to refund for this order");
      const refund = await stripe.refunds.create(
        { payment_intent: paymentIntent, amount: amountCents, metadata: { order_id: orderId } },
        { idempotencyKey },
      );
      return { id: refund.id };
    },

    async pauseBilling(providerSubscriptionId) {
      await stripe.subscriptions.update(providerSubscriptionId, { pause_collection: { behavior: "void" } });
    },

    async resumeBilling(providerSubscriptionId) {
      const sub = await stripe.subscriptions.update(providerSubscriptionId, { pause_collection: null });
      const end = sub.items.data[0]?.current_period_end;
      return { nextChargeAt: end ? new Date(end * 1000) : null };
    },

    async changeSubscriptionPrice(providerSubscriptionId, priceLookupKey) {
      const prices = await stripe.prices.list({ lookup_keys: [priceLookupKey], active: true, limit: 1 });
      const price = prices.data[0];
      if (!price) throw new Error(`No Stripe price with lookup key ${priceLookupKey}; run npm run stripe:sync`);
      const current = await stripe.subscriptions.retrieve(providerSubscriptionId);
      const itemId = current.items.data[0]?.id;
      if (!itemId) throw new Error("Subscription has no price to change");
      await stripe.subscriptions.update(providerSubscriptionId, {
        items: [{ id: itemId, price: price.id }],
        proration_behavior: "none",
      });
    },
  };
}
