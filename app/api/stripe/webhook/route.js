import Stripe from 'stripe';
import { createClient } from '@supabase/supabase-js';
import { sendPremiumEmail } from '../premium-email';
import { invoiceSubscriptionId, stripeId, subscriptionSnapshot } from '../../../../lib/stripeSubscription.js';
import { hasPremiumAccess } from '../../../../lib/subscriptionAccess.js';

export async function POST(request) {
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
  // App Router supplies the raw body without a Pages Router bodyParser setting.
  const body = await request.text();
  let event;
  try {
    event = stripe.webhooks.constructEvent(body, request.headers.get('stripe-signature'), process.env.STRIPE_WEBHOOK_SECRET);
  } catch {
    console.error('[webhook] invalid signature');
    return new Response('Invalid signature', { status: 400 });
  }

  try {
    const object = event.data.object;
    let subscriptionId;
    if (event.type === 'checkout.session.completed') {
      subscriptionId = stripeId(object.subscription);
      if (!object.client_reference_id || !subscriptionId) return new Response('ok');
    } else if (['invoice.payment_succeeded', 'invoice.payment_failed'].includes(event.type)) {
      subscriptionId = invoiceSubscriptionId(object);
    } else if (['customer.subscription.updated', 'customer.subscription.deleted'].includes(event.type)) {
      subscriptionId = object.id;
    } else return new Response('ok');
    if (!subscriptionId) return new Response('ok');

    // Current state prevents delayed invoices/updates from reactivating canceled
    // subscriptions or overwriting newer billing dates with old event data.
    const subscription = await stripe.subscriptions.retrieve(subscriptionId);
    const snapshot = subscriptionSnapshot(subscription, {
      priceIds: { monthly: process.env.STRIPE_PRICE_MONTHLY, annual: process.env.STRIPE_PRICE_ANNUAL },
      fallbackPlan: event.type === 'checkout.session.completed' ? object.metadata?.plan : undefined,
    });
    const values = { ...snapshot, updated_at: new Date().toISOString() };
    if (event.type === 'checkout.session.completed') {
      const { data: existing, error: lookupError } = await supabase.from('subscriptions')
        .select('stripe_subscription_id').eq('user_id', object.client_reference_id).maybeSingle();
      if (lookupError) throw new Error('Subscription lookup failed');
      if (existing?.stripe_subscription_id && existing.stripe_subscription_id !== subscriptionId
          && !hasPremiumAccess(snapshot)) return new Response('ok');
      const { error } = await supabase.from('subscriptions')
        .upsert({ user_id: object.client_reference_id, ...values }, { onConflict: 'user_id' });
      if (error) throw new Error('Subscription persistence failed');

      // An email outage must not cause retries of a successfully saved payment.
      if (hasPremiumAccess(snapshot)) {
        try {
          const { data: { user } } = await supabase.auth.admin.getUserById(object.client_reference_id);
          if (user?.email) await sendPremiumEmail(user.email, snapshot.plan);
        } catch { console.error('[webhook] confirmation email unavailable'); }
      }
    } else {
      const { data, error } = await supabase.from('subscriptions').update(values)
        .eq('stripe_subscription_id', subscriptionId).select('user_id');
      if (error) throw new Error('Subscription persistence failed');
      if (!data?.length) {
        const { data: replacement, error: lookupError } = await supabase.from('subscriptions')
          .select('stripe_subscription_id').eq('stripe_customer_id', snapshot.stripe_customer_id).maybeSingle();
        if (lookupError) throw new Error('Subscription lookup failed');
        // A superseded subscription must not overwrite the current one. An
        // invoice arriving before checkout has no row yet and should retry.
        if (!replacement?.stripe_subscription_id || replacement.stripe_subscription_id === subscriptionId) {
          throw new Error('Subscription row not ready');
        }
      }
    }
  } catch {
    // Non-2xx lets Stripe retry a failed lookup/write. No credentials in logs.
    console.error('[webhook] subscription synchronization failed');
    return new Response('Subscription synchronization failed', { status: 500 });
  }
  return new Response('ok');
}
