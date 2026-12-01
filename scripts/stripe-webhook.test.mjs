import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve(specifier, context, next) { return next(specifier === '../premium-email' ? '../premium-email.js' : specifier, context); } });
let event, signatureInvalid, subscription, dbError, rows, writes, reads, emails, stripeError, emailError, existing;
mock.module('stripe', { defaultExport: class {
  webhooks = { constructEvent: () => { if (signatureInvalid) throw new Error('sensitive fixture'); return event; } };
  subscriptions = { retrieve: async id => { reads.push(id); if (stripeError) throw Error('unavailable'); return subscription; } };
} });
mock.module('@supabase/supabase-js', { namedExports: { createClient: () => ({
  auth: { admin: { getUserById: async () => ({ data: { user: { email: 'fixture@example.invalid' } } }) } },
  from: table => {
    assert.equal(table, 'subscriptions');
    return {
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: existing, error: dbError }) }) }),
      upsert: async values => { writes.push({ kind: 'upsert', values }); return { error: dbError }; },
      update: values => ({ eq: (column, id) => ({ select: async () => {
        writes.push({ kind: 'update', values, column, id }); return { data: rows, error: dbError };
      } }) }),
    };
  },
}) } });
mock.module('../app/api/stripe/premium-email.js', { namedExports: { sendPremiumEmail: async () => { emails++; if (emailError) throw Error('email down'); } } });
const { POST } = await import('../app/api/stripe/webhook/route.js');
const request = () => new Request('https://example.test/api/stripe/webhook', { method: 'POST', headers: { 'stripe-signature': 'fixture-signature' }, body: '{}' });
beforeEach(() => {
  signatureInvalid = false; dbError = null; stripeError = false; emailError = false;
  existing = null;
  writes = []; reads = []; emails = 0; rows = [{ user_id: 'verified-user' }];
  subscription = { id: 'sub_fixture', customer: 'cus_fixture', status: 'active',
    items: { data: [{ price: { recurring: { interval: 'year' } }, current_period_end: 1893456000 }] } };
  event = { type: 'customer.subscription.updated', data: { object: { id: 'sub_fixture', current_period_end: 1 } } };
});
test('Invalid signatures never read Stripe or persist data and expose no secret fragments', async t => {
  signatureInvalid = true; const logs = []; t.mock.method(console, 'error', (...args) => logs.push(args.join(' ')));
  const r = await POST(request()); assert.equal(r.status, 400);
  assert.equal(reads.length, 0); assert.equal(writes.length, 0);
  assert.ok(!logs.join(' ').includes('sensitive')); assert.equal(await r.text(), 'Invalid signature');
});
test('Annual updates persist authoritative item dates instead of the stale event period', async () => {
  assert.equal((await POST(request())).status, 200);
  assert.equal(writes[0].values.plan, 'annual');
  assert.equal(writes[0].values.premium_until, '2030-01-01T00:00:00.000Z');
  assert.equal(writes[0].column, 'stripe_subscription_id'); assert.equal(writes[0].id, 'sub_fixture');
});
test('Current and legacy renewal invoices synchronize the same subscription', async () => {
  for (const object of [{ parent: { subscription_details: { subscription: 'sub_fixture' } } }, { subscription: 'sub_fixture' }]) {
    event = { type: 'invoice.payment_succeeded', data: { object } };
    assert.equal((await POST(request())).status, 200);
  }
  assert.equal(writes.length, 2);
});
test('Delayed payment events cannot reactivate a currently canceled subscription', async () => {
  event = { type: 'invoice.payment_succeeded', data: { object: { subscription: 'sub_fixture' } } };
  subscription.status = 'canceled';
  assert.equal((await POST(request())).status, 200);
  assert.equal(writes[0].values.status, 'cancelled');
});
test('Scheduled cancellation retains access until the actual paid period ends', async () => {
  subscription.cancel_at_period_end = true;
  assert.equal((await POST(request())).status, 200);
  assert.equal(writes[0].values.status, 'active'); assert.equal(writes[0].values.premium_until, '2030-01-01T00:00:00.000Z');
});
test('Failed payments synchronize current Stripe status instead of granting active access', async () => {
  event = { type: 'invoice.payment_failed', data: { object: { subscription: 'sub_fixture' } } };
  subscription.status = 'past_due'; await POST(request()); assert.equal(writes[0].values.status, 'past_due');
});
test('Database errors and out-of-order invoices with no row return 500 for Stripe to retry', async t => {
  t.mock.method(console, 'error', () => {});
  dbError = { code: 'fixture' }; assert.equal((await POST(request())).status, 500);
  dbError = null; rows = []; assert.equal((await POST(request())).status, 500);
});
test('Stripe outages or missing periods cannot acknowledge or invent subscription access', async t => {
  t.mock.method(console, 'error', () => {});
  stripeError = true; assert.equal((await POST(request())).status, 500);
  stripeError = false; subscription.items.data = []; assert.equal((await POST(request())).status, 500);
  assert.equal(writes.length, 0);
});
test('Checkout persists the verified user reference and actual billing date before sending email', async () => {
  event = { type: 'checkout.session.completed', data: { object: { subscription: 'sub_fixture', client_reference_id: 'verified-user', metadata: { plan: 'monthly' } } } };
  assert.equal((await POST(request())).status, 200);
  assert.equal(writes[0].values.user_id, 'verified-user'); assert.equal(writes[0].values.plan, 'annual'); assert.equal(emails, 1);
});
test('A failed checkout write returns 500 and sends no confirmation email', async t => {
  t.mock.method(console, 'error', () => {});
  event = { type: 'checkout.session.completed', data: { object: { subscription: 'sub_fixture', client_reference_id: 'verified-user' } } };
  dbError = {}; assert.equal((await POST(request())).status, 500); assert.equal(emails, 0);
});
test('Confirmation email outages do not invalidate successfully saved paid access', async t => {
  t.mock.method(console, 'error', () => {});
  event = { type: 'checkout.session.completed', data: { object: { subscription: 'sub_fixture', client_reference_id: 'verified-user' } } };
  emailError = true; assert.equal((await POST(request())).status, 200); assert.equal(writes.length, 1);
});
test('A delayed checkout for an old canceled subscription cannot overwrite a newer subscription', async () => {
  event = { type: 'checkout.session.completed', data: { object: { subscription: 'sub_fixture', client_reference_id: 'verified-user' } } };
  existing = { stripe_subscription_id: 'sub_newer' }; subscription.status = 'canceled';
  assert.equal((await POST(request())).status, 200); assert.equal(writes.length, 0); assert.equal(emails, 0);
});
test('Events for a superseded subscription are acknowledged without changing the new subscription', async () => {
  rows = []; existing = { stripe_subscription_id: 'sub_newer' };
  assert.equal((await POST(request())).status, 200);
  assert.equal(writes.length, 1); assert.equal(writes[0].id, 'sub_fixture');
});
test('Unrelated events and one-off invoices have no subscription side effects', async () => {
  for (const type of ['invoice.payment_succeeded', 'unrelated.fixture']) {
    event = { type, data: { object: {} } }; assert.equal((await POST(request())).status, 200);
  }
  assert.equal(reads.length, 0); assert.equal(writes.length, 0);
});
