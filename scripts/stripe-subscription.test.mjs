import { test } from 'node:test';
import assert from 'node:assert/strict';
import { subscriptionSnapshot, invoiceSubscriptionId } from '../lib/stripeSubscription.js';
import { hasPremiumAccess } from '../lib/subscriptionAccess.js';

const end = Date.parse('2028-02-29T12:00:00Z') / 1000;
const sub = (interval = 'year') => ({ id: 'sub_fixture', customer: 'cus_fixture', status: 'active',
  billing_cycle_anchor: 1, items: { data: [{ price: { id: 'price_fixture', recurring: { interval } }, current_period_end: end }] } });

test('Annual updates use the real Stripe item period, including leap years and scheduled cancellation', () => {
  const result = subscriptionSnapshot({ ...sub(), cancel_at_period_end: true });
  assert.equal(result.premium_until, '2028-02-29T12:00:00.000Z');
  assert.equal(result.plan, 'annual'); assert.equal(result.status, 'active');
  assert.ok(hasPremiumAccess(result, Date.parse('2028-02-01')));
});

test('Monthly, trial and legacy API periods are preserved without calendar estimates', () => {
  assert.equal(subscriptionSnapshot(sub('month')).plan, 'monthly');
  const trial = subscriptionSnapshot({ ...sub(), status: 'trialing' });
  assert.ok(hasPremiumAccess(trial, 1));
  const legacy = subscriptionSnapshot({ id: 'sub_old', customer: { id: 'cus_old' }, status: 'active', current_period_end: end }, { fallbackPlan: 'annual' });
  assert.equal(legacy.plan, 'annual'); assert.equal(legacy.premium_until, trial.premium_until);
});

test('The configured Premium price determines the period for multi-item subscriptions', () => {
  const multi = sub(); multi.items.data.unshift({ price: { id: 'unrelated', recurring: { interval: 'month' } }, current_period_end: 1 });
  const snapshot = subscriptionSnapshot(multi, { priceIds: { annual: 'price_fixture' } });
  assert.equal(snapshot.plan, 'annual'); assert.equal(snapshot.premium_until, '2028-02-29T12:00:00.000Z');
});

test('Missing or invalid billing dates fail safely rather than inventing paid access', () => {
  for (const current_period_end of [undefined, NaN, -1, 0, '123', 1e15]) {
    const broken = sub(); broken.items.data[0].current_period_end = current_period_end;
    assert.throws(() => subscriptionSnapshot(broken));
  }
});

test('Only active/trial subscriptions with unexpired dates grant access', () => {
  for (const status of ['canceled', 'unpaid', 'past_due', 'incomplete', 'incomplete_expired', 'paused']) {
    assert.equal(hasPremiumAccess(subscriptionSnapshot({ ...sub(), status }), 1), false);
  }
  assert.equal(subscriptionSnapshot({ ...sub(), status: 'canceled' }).status, 'cancelled');
  assert.equal(hasPremiumAccess(subscriptionSnapshot(sub()), end * 1000), false);
});

test('Renewal invoices support current and legacy subscription references', () => {
  assert.equal(invoiceSubscriptionId({ parent: { subscription_details: { subscription: { id: 'sub_new' } } } }), 'sub_new');
  assert.equal(invoiceSubscriptionId({ subscription: 'sub_old' }), 'sub_old');
  assert.equal(invoiceSubscriptionId({}), undefined);
});
