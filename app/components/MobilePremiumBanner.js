'use client';
import { useRouter, usePathname } from 'next/navigation';
import { useSubscription } from '../hooks/useSubscription';

export default function MobilePremiumBanner() {
  const router = useRouter();
  const pathname = usePathname();
  const { isPremium, loading } = useSubscription();
  if (loading || isPremium || pathname === '/pricing') return null;
  return (
    <div className="mobile-premium-banner" role="button" onClick={() => router.push('/pricing')}>
      <span className="mobile-premium-banner-text">✨ Unlock HSK 5–9 and more</span>
      <span className="mobile-premium-banner-cta">Go Premium →</span>
    </div>
  );
}
