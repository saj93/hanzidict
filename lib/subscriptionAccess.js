export function hasPremiumAccess(subscription, now = Date.now()) {
  return !!subscription && ['active', 'trialing'].includes(subscription.status)
    && new Date(subscription.premium_until).getTime() > now;
}
