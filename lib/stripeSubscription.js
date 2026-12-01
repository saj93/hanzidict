export function stripeId(value) {
  return typeof value === 'string' ? value : value?.id;
}

export function invoiceSubscriptionId(invoice) {
  // Current Stripe API nests this under parent; older event versions don't.
  return stripeId(invoice.parent?.subscription_details?.subscription)
    || stripeId(invoice.subscription);
}

export function subscriptionSnapshot(subscription, { priceIds = {}, fallbackPlan } = {}) {
  const items = subscription.items?.data || [];
  const configuredIds = Object.values(priceIds).filter(Boolean);
  const item = items.find(row => configuredIds.includes(stripeId(row.price)))
    || (items.length === 1 ? items[0] : null);
  const interval = item?.price?.recurring?.interval;
  const plan = interval === 'year' ? 'annual' : interval === 'month' ? 'monthly' : fallbackPlan;
  // Stripe now puts billing dates on subscription items. Never estimate a
  // month/year by adding days to billing_cycle_anchor.
  const end = item?.current_period_end ?? subscription.current_period_end;
  const validEnd = Number.isSafeInteger(end) && end > 0 && Number.isFinite(new Date(end * 1000).getTime());
  if (['active', 'trialing'].includes(subscription.status) && !validEnd) {
    throw new Error('Stripe subscription has no billing period end');
  }
  if (!subscription.id || !stripeId(subscription.customer) || !subscription.status) {
    throw new Error('Invalid Stripe subscription');
  }
  return {
    stripe_customer_id: stripeId(subscription.customer),
    stripe_subscription_id: subscription.id,
    status: subscription.status === 'canceled' ? 'cancelled' : subscription.status,
    ...(validEnd ? { premium_until: new Date(end * 1000).toISOString() } : {}),
    ...(['monthly', 'annual'].includes(plan) ? { plan } : {}),
  };
}
