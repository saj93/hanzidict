import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
let existing, dbError, user, status, customerCalls, checkoutCalls, options, failStripe;
process.env.STRIPE_PRICE_MONTHLY = 'price_monthly_fixture';
process.env.STRIPE_PRICE_ANNUAL = 'price_annual_fixture';
mock.module('stripe', { defaultExport: class {
  subscriptions = { retrieve: async () => { if (failStripe) throw Error('private upstream details'); return { status }; } };
  customers = { create: async () => { customerCalls++; return { id: 'cus_fixture' }; } };
  checkout = { sessions: { create: async value => { checkoutCalls++; options = value; return { url: 'https://checkout.stripe.com/fixture' }; } } };
} });
mock.module('@supabase/supabase-js', { namedExports: { createClient: () => ({
  auth: { getUser: async () => ({ data: { user }, error: null }) },
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: existing, error: dbError }) }) }) }),
}) } });
const { POST } = await import('../app/api/stripe/checkout/route.js');
const request = (plan = 'annual', auth = true) => new Request('https://example.test/api/stripe/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: 'Bearer fixture' } : {}) }, body: JSON.stringify({ plan }) });
beforeEach(() => { existing = null; dbError = null; user = { id: 'verified-user', email: 'fixture@example.invalid' }; status = 'active'; customerCalls = 0; checkoutCalls = 0; options = null; failStripe = false; });
test('Missing or invalid identity never creates a customer or checkout', async () => {
  assert.equal((await POST(request('annual', false))).status, 401);
  user = null; assert.equal((await POST(request())).status, 401);
  assert.equal(customerCalls + checkoutCalls, 0);
});
test('Both billing choices use their configured Stripe prices and verified identity', async () => {
  for (const plan of ['monthly', 'annual']) {
    assert.equal((await POST(request(plan))).status, 200);
    assert.equal(options.line_items[0].price, plan === 'monthly' ? 'price_monthly_fixture' : 'price_annual_fixture');
    assert.equal(options.client_reference_id, 'verified-user');
    assert.deepEqual(options.subscription_data.metadata, { plan, supabase_user_id: 'verified-user' });
    assert.equal(options.mode, 'subscription');
  }
});
test('An existing live subscription is managed, not billed as a second subscription', async () => {
  existing = { stripe_customer_id: 'cus_existing', stripe_subscription_id: 'sub_existing' };
  for (const current of ['active', 'trialing', 'past_due', 'unpaid', 'paused']) {
    status = current; const r = await POST(request()); assert.equal(r.status, 409);
    assert.equal((await r.json()).code, 'SUBSCRIPTION_EXISTS');
  }
  assert.equal(customerCalls + checkoutCalls, 0);
});
test('A canceled subscriber can resubscribe using the same customer', async () => {
  existing = { stripe_customer_id: 'cus_existing', stripe_subscription_id: 'sub_existing' }; status = 'canceled';
  assert.equal((await POST(request())).status, 200); assert.equal(options.customer, 'cus_existing'); assert.equal(customerCalls, 0);
});
test('A subscription lookup failure cannot accidentally create another purchase', async () => {
  dbError = { code: 'fixture' }; assert.equal((await POST(request())).status, 503);
  assert.equal(customerCalls + checkoutCalls, 0);
});
test('Stripe failures expose no private error details and do not proceed to payment', async t => {
  t.mock.method(console, 'error', () => {});
  existing = { stripe_subscription_id: 'sub_fixture' }; failStripe = true;
  const r = await POST(request()); assert.equal(r.status, 503); assert.ok(!(await r.text()).includes('private upstream'));
  assert.equal(customerCalls + checkoutCalls, 0);
});
