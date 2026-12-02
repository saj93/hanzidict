'use client';

import { useRouter } from 'next/navigation';
import SiteLogo from '@/app/components/SiteLogo';
import { useState, useEffect } from 'react';
import UserMenu from '../components/UserMenu';
import PremiumNavBtn from '../components/PremiumNavBtn';
import { useAuth } from '../components/AuthProvider';
import Footer from '../components/Footer';
import NewsletterForm from '../components/NewsletterForm';
import NavSearch from '../components/NavSearch';

export default function AboutPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [dark, setDark] = useState(false);
  const [script, setScript] = useState('simplified');
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => { document.title = 'About — HanziDict'; }, []);

  useEffect(() => {
    setDark(document.documentElement.classList.contains('dark'));
    try { if (localStorage.getItem('hanzidict-script') === 'traditional') setScript('traditional'); } catch (e) {}
  }, []);

  function toggleDark() {
    const isDark = document.documentElement.classList.toggle('dark');
    try { localStorage.setItem('hanzidict-dark', String(isDark)); } catch (e) {}
    setDark(isDark);
  }

  function toggleScript() {
    const next = script === 'simplified' ? 'traditional' : 'simplified';
    setScript(next);
    try { localStorage.setItem('hanzidict-script', next); } catch (e) {}
  }

  return (
    <main>
      <nav className="nav">
        <SiteLogo />
        <div className="nav-search-center"><NavSearch /></div>
        <div className="nav-right">
          <button className="nav-link" onClick={() => router.push('/')}>Dictionary</button>
          <button className="nav-link" onClick={() => router.push('/hsk')}>HSK</button>
          <button className="nav-link" onClick={() => router.push('/learn')}>Learn</button>
          <button className="nav-link" onClick={() => router.push('/blog')}>Blog</button>
          <button className="nav-link active">About</button>
          <PremiumNavBtn />
          <button className="theme-btn" onClick={toggleDark} title={dark ? 'Light mode' : 'Dark mode'}>{dark ? '☀️' : '🌙'}</button>
          <UserMenu />
          <button className="hamburger-btn" onClick={() => setMenuOpen(o => !o)} aria-label="Menu">
            <span className="ham-line" /><span className="ham-line" /><span className="ham-line" />
          </button>
        </div>
      </nav>
      {menuOpen && (
        <div className="mobile-menu">
          <div className="mobile-menu-search"><NavSearch /></div>
          <button className="mobile-menu-link" onClick={() => { setMenuOpen(false); router.push('/'); }}>Dictionary</button>
          <button className="mobile-menu-link" onClick={() => { setMenuOpen(false); router.push('/hsk'); }}>HSK</button>
          <button className="mobile-menu-link" onClick={() => { setMenuOpen(false); router.push('/learn'); }}>Learn</button>
          <button className="mobile-menu-link" onClick={() => { setMenuOpen(false); router.push('/blog'); }}>Blog</button>
          <button className="mobile-menu-link active">About</button>
          {!user && (
            <button className="mobile-menu-link" onClick={() => { setMenuOpen(false); router.push('/login'); }}>Log in</button>
          )}
        </div>
      )}

      <div className="about-page">
        <h1 className="about-title">About HanziDict</h1>

        <section className="about-section">
          <p>HanziDict was born out of a simple frustration — existing Chinese dictionaries are either incomplete, cluttered, or stuck in the early 2000s aesthetically. Learning Chinese is already hard enough; your tools shouldn't make it harder.</p>
          <p style={{ marginTop: 14 }}>The goal is simple: a fast, clean, and genuinely pleasant dictionary for anyone learning Mandarin — whether you're a complete beginner or preparing for HSK 7–9.</p>
        </section>

        <section className="about-section">
          <h2>Data sources</h2>
          <p style={{ marginBottom: 14 }}>HanziDict is built on open, community-maintained data:</p>
          <ul className="about-data-list">
            <li>
              <strong>CC-CEDICT</strong> — 124,000+ entries, licensed under <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a>
            </li>
            <li>
              <strong>Tatoeba</strong> — 19,000+ example sentences, licensed under <a href="https://creativecommons.org/licenses/by/2.0/" target="_blank" rel="noopener noreferrer">CC BY 2.0</a>
            </li>
            <li>
              <strong>Unihan</strong> — radical and stroke count data from the Unicode Consortium
            </li>
            <li>
              <strong>Word audio</strong> — recordings by Yue Tan (© 2009), from the Shtooka Project via <a href="https://github.com/hugolpz/audio-cmn/tree/f759a0f18f27690742957619e1248ed91e9b3f2c/64k/hsk">audio-cmn</a>, under <a href="https://creativecommons.org/licenses/by-sa/3.0/us/">CC BY-SA 3.0 US</a>. HanziDict serves the collection’s MP3s as published. The matching pinyin index uses CC-CEDICT data under <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>.
              {' '}The <a href="https://commons.wikimedia.org/wiki/File:LL-Q9192_(cmn)-Luilui6666-%E4%BD%A0%E5%A5%BD.wav">你好 recording</a> is by Luilui6666 via Lingua Libre, under <a href="https://creativecommons.org/publicdomain/zero/1.0/">CC0</a>.
              {' '}Additional whole-word recordings are from <a href="https://www.openslr.org/93/">AISHELL-3</a> by Beijing Shell Shell Technology Co., Ltd., converted to MP3 for <a href="https://github.com/fbngrm/mandarin-sentence-audio/blob/d5517c95830785e077c2fc10e6587f425066da9a/NOTICE.md">Mandarin Sentence Audio</a>, under the <a href="/audio/words/aishell3-license.txt">Apache License 2.0</a>.
              {' '}Word pages without a whole-word recording use recorded syllables where available and synthesized Mandarin for other readings.
            </li>
            <li>
              <strong>Character audio</strong> — Mandarin syllables recorded by Chen Wang, from <a href="https://github.com/hugolpz/audio-cmn/tree/f759a0f18f27690742957619e1248ed91e9b3f2c/64k/syllabs">audio-cmn</a>. Copyright © 2013 Wang Chen, Hugo Lopez, and Nicolas Vion. The original recordings and the edited 多云 clip made from duō and yún are available under <a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a>.
            </li>
          </ul>
        </section>

        <section className="about-section">
          <h2>Open source</h2>
          <p>HanziDict is open source. The code is available on <a href="https://github.com/saj93/hanzidict" target="_blank" rel="noopener noreferrer">GitHub</a> — contributions, bug reports, and suggestions are welcome.</p>
        </section>

        <section className="about-section">
          <h2>Contact</h2>
          <p>Found an error? Have a suggestion? <a href="https://github.com/saj93/hanzidict/issues" target="_blank" rel="noopener noreferrer">Open an issue on GitHub</a>.</p>
        </section>

        <div className="about-cta">
          <button className="about-cta-btn" onClick={() => router.push('/hsk')}>
            Explore Flashcards →
          </button>
        </div>
      </div>

      <NewsletterForm />
      <Footer />
    </main>
  );
}
