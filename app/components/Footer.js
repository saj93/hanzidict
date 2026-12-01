'use client';

import NewsletterForm from './NewsletterForm';

export default function Footer({ compactNewsletter = false }) {
  return (
    <footer className="site-footer">
      {compactNewsletter && <NewsletterForm compact />}
      <div className="footer-bottom">
        <span>HanziDict · Data from CC-CEDICT (CC BY-SA 4.0)</span>
        <span className="audio-credit">Mandarin recordings by <a href="https://github.com/hugolpz/audio-cmn">Chen Wang (audio-cmn)</a> · <a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a></span>
        <span>Open source · GitHub</span>
      </div>
    </footer>
  );
}
