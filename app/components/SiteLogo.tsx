import Link from 'next/link';

export default function SiteLogo({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Link className="nav-logo" href="/" onNavigate={onNavigate}>
      <span className="logo-mark" aria-hidden="true">汉</span>
      HanziDict
    </Link>
  );
}
