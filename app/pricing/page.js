'use client';

import { useState, useEffect } from 'react';
import SiteLogo from '@/app/components/SiteLogo';
import { useRouter } from 'next/navigation';
import { useAuth } from '../components/AuthProvider';
import { useSubscription } from '../hooks/useSubscription';
import UserMenu from '../components/UserMenu';
import NavSearch from '../components/NavSearch';
import Footer from '../components/Footer';

export default function PricingPage() {
  const router = useRouter();
  const { user, session, loading: authLoading } = useAuth();
  const { isPremium, plan: currentPlan, loading: subscriptionLoading } = useSubscription();
  const [dark, setDark] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [loading, setLoading] = useState(null);
  const [billing, setBilling] = useState('annual');
  const [error, setError] = useState('');
  const [needsBilling, setNeedsBilling] = useState(false);

  useEffect(() => { document.title = 'Pricing — HanziDict'; }, []);

  useEffect(() => {
    if (typeof window.fbq === 'function') {
      window.fbq('track', 'ViewContent', { content_name: 'Pricing' });
    }
  }, []);

  useEffect(() => {
    setDark(document.documentElement.classList.contains('dark'));
  }, []);

  function toggleDark() {
    const isDark = document.documentElement.classList.toggle('dark');
    try { localStorage.setItem('hanzidict-dark', String(isDark)); } catch (e) {}
    setDark(isDark);
  }

  async function manageSubscription() {
    if (!session) return;
    setError(''); setLoading('manage');
    try {
      const res = await fetch('/api/stripe/portal', {
        method: 'POST', headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const data = await res.json();
      if (!res.ok || !data.url) throw new Error(data.error || 'Unable to open billing. Please try again.');
      window.location.assign(data.url);
    } catch (e) { setError(e.message); setLoading(null); }
  }

  async function subscribe(plan) {
    if (!user) {
      router.push('/login?next=/pricing');
      return;
    }
    setError('');
    setNeedsBilling(false);
    setLoading(plan);
    try {
      const res = await fetch('/api/stripe/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ plan }),
      });
      const data = await res.json();
      if (res.ok && data.url) {
        window.location.href = data.url;
      } else {
        setNeedsBilling(data.code === 'SUBSCRIPTION_EXISTS');
        setError(data.error || 'Something went wrong. Please try again.');
        setLoading(null);
      }
    } catch {
      setError('Unable to reach checkout. Please try again.');
      setLoading(null);
    }
  }

  const nav = (
    <>
      <nav className="nav">
        <SiteLogo />
        <div className="nav-search-center"><NavSearch /></div>
        <div className="nav-right">
          <button className="nav-link" onClick={() => router.push('/')}>Dictionary</button>
          <button className="nav-link" onClick={() => router.push('/hsk')}>HSK</button>
          <button className="nav-link" onClick={() => router.push('/learn')}>Learn</button>
          <button className="nav-link" onClick={() => router.push('/blog')}>Blog</button>
          <button className="nav-link" onClick={() => router.push('/about')}>About</button>
          <button className="theme-btn" onClick={toggleDark} title={dark ? 'Light mode' : 'Dark mode'}>{dark ? '☀️' : '🌙'}</button>
          <UserMenu />
          <button className="hamburger-btn" onClick={() => setMenuOpen(o => !o)} aria-label="Menu">
            <span className="ham-line" /><span className="ham-line" /><span className="ham-line" />
          </button>
        </div>
      </nav>
      {menuOpen && (
        <div className="mobile-menu">
          <button className="mobile-menu-link" onClick={() => { setMenuOpen(false); router.push('/'); }}>Dictionary</button>
          <button className="mobile-menu-link" onClick={() => { setMenuOpen(false); router.push('/hsk'); }}>HSK</button>
          <button className="mobile-menu-link" onClick={() => { setMenuOpen(false); router.push('/learn'); }}>Learn</button>
          <button className="mobile-menu-link" onClick={() => { setMenuOpen(false); router.push('/blog'); }}>Blog</button>
          <button className="mobile-menu-link" onClick={() => { setMenuOpen(false); router.push('/about'); }}>About</button>
        </div>
      )}
    </>
  );

  return (
    <main>
      {nav}

      <div className="pricing-page">
        <div className="pricing-header">
          <h1 className="pricing-title">Find your words. Keep learning.</h1>
          <p className="pricing-sub">
            Explore Chinese for free. Go Premium for advanced HSK study,
            unlimited word lists, and the complete phrasebook.
          </p>
        </div>

        {isPremium && (
          <div className="pricing-active-banner">
            Your {currentPlan === 'annual' ? 'annual' : 'monthly'} Premium plan is active.
            {' '}Manage your plan and billing below.
          </div>
        )}

        <div className="pricing-cards">
          <section className="pricing-card" aria-labelledby="free-plan-title">
            <h2 className="pricing-plan-name" id="free-plan-title">Free</h2>
            <p className="pricing-description">A dictionary and a place to start learning.</p>
            <div className="pricing-price-row">
              <span className="pricing-amount">$0</span>
              <span className="pricing-period">forever</span>
            </div>
            <ul className="pricing-features">
              <li className="pricing-feature">Full dictionary with audio and stroke order</li>
              <li className="pricing-feature">Unlimited single-syllable tone practice</li>
              <li className="pricing-feature">HSK 1–4 flashcards with spaced repetition</li>
              <li className="pricing-feature">3 custom word lists, with study mode</li>
              <li className="pricing-feature">Progress tracking</li>
              <li className="pricing-feature">Core phrasebook phrases and 35 common verbs</li>
            </ul>
            <button className="pricing-btn pricing-btn-secondary" onClick={() => router.push('/learn')}>
              {user ? 'Keep learning' : 'Start learning free'}
            </button>
            <p className="pricing-renewal">No payment details needed.</p>
          </section>

          <section className="pricing-card pricing-card-featured" aria-labelledby="premium-plan-title">
            <h2 className="pricing-plan-name" id="premium-plan-title">Premium</h2>
            <p className="pricing-description">More room for the Chinese you want to learn.</p>
            <fieldset className="pricing-billing" disabled={!!loading}>
              <legend className="sr-only">Billing period</legend>
              <label className={billing === 'monthly' ? 'selected' : ''}>
                <input type="radio" name="billing" value="monthly" checked={billing === 'monthly'} onChange={() => setBilling('monthly')} />
                Monthly
              </label>
              <label className={billing === 'annual' ? 'selected' : ''}>
                <input type="radio" name="billing" value="annual" checked={billing === 'annual'} onChange={() => setBilling('annual')} />
                Annual <span className="pricing-saving">Save 33%</span>
              </label>
            </fieldset>
            <div className="pricing-billing-price" aria-live="polite" aria-atomic="true">
              <div className="pricing-price-row">
                <span className="pricing-amount">{billing === 'annual' ? '$39.99' : '$4.99'}</span>
                <span className="pricing-period">{billing === 'annual' ? '/ year' : '/ month'}</span>
              </div>
              <p className="pricing-billing-note">
                {billing === 'annual' ? '$3.33/month equivalent. Billed $39.99 each year.' : 'Billed $4.99 each month.'}
              </p>
            </div>
            <ul className="pricing-features">
              <li className="pricing-feature">Everything in Free</li>
              <li className="pricing-feature">HSK 5–9 flashcards with spaced repetition</li>
              <li className="pricing-feature">Unlimited custom word lists</li>
              <li className="pricing-feature">Full phrasebook: all situations and phrases</li>
              <li className="pricing-feature">All 100 common verbs</li>
            </ul>
            {error && <div className="pricing-error" role="alert">
              <p>{error}</p>
              {needsBilling && <button className="pricing-feature-link" onClick={manageSubscription} disabled={!!loading}>Manage existing subscription</button>}
            </div>}
            <button className="pricing-btn pricing-btn-primary"
              onClick={() => isPremium ? manageSubscription() : subscribe(billing)}
              disabled={!!loading || authLoading || subscriptionLoading}>
              {loading ? (loading === 'manage' ? 'Opening billing…' : 'Opening secure checkout…')
                : authLoading || subscriptionLoading ? 'Checking your account…'
                : isPremium ? 'Manage subscription' : `Get Premium — ${billing === 'annual' ? '$39.99/year' : '$4.99/month'}`}
            </button>
            {!isPremium && <p className="pricing-renewal">Renews automatically. Manage renewal or cancellation in your account.</p>}
          </section>
        </div>

        <div className="pricing-questions">
          <details>
            <summary>Can I keep using HanziDict for free?</summary>
            <p>Yes. The dictionary, tone practice, HSK 1–4 flashcards, and your first three custom lists are free. Premium adds advanced HSK study, unlimited lists, and the full phrasebook and verb collection.</p>
          </details>
          <details>
            <summary>How do I manage or cancel Premium?</summary>
            <p>Open your account settings and choose Manage subscription. Your account shows when your Premium access ends. If you cancel renewal at the end of the billing period, you keep access through that date.</p>
          </details>
          <details>
            <summary>Will I lose my saved words if Premium ends?</summary>
            <p>Your saved lists and progress stay in your account. On the Free plan, you can create new lists while you have fewer than three.</p>
          </details>
        </div>
        <p className="pricing-footnote">Prices are in USD. Payments and subscription management are handled securely by Stripe.</p>
      </div>

      <Footer />
    </main>
  );
}
