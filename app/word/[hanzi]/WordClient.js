'use client';

import { useState, useEffect, useRef } from 'react';
import SiteLogo from '@/app/components/SiteLogo';
import { useRouter, useParams } from 'next/navigation';
import { convertPinyin, convertPinyinInText } from '../../../lib/pinyin';
import { isTruePointer, cleanDefinitions, firstDef, cleanDef } from '../../../lib/utils';
import { sortByHskDefs, processExactMatches } from '../../../lib/entrySort';
import { KANGXI_RADICALS } from '../../../lib/radicals';
import { wordCache } from '../../../lib/wordCache';
import { wordDetailsCache } from '../../../lib/wordDetailsCache';
import DrawCanvas from '../../components/DrawCanvas';
import UserMenu from '../../components/UserMenu';
import PremiumNavBtn from '../../components/PremiumNavBtn';
import NavSearch from '../../components/NavSearch';
import AudioButton from '../../components/AudioButton';
import AddToListButton from '../../components/AddToListButton';
import ClickableChars from '../../components/ClickableChars';
import Footer from '../../components/Footer';
import WordLoadDiagnostics from '../../components/WordLoadDiagnostics';
import { useAuth } from '../../components/AuthProvider';
import { useSimpToTrad } from '../../hooks/useSimpToTrad';
import { useTradToSimp } from '../../hooks/useTradToSimp';

// Group consecutive short defs (≤ 2 words) into semicolon-joined runs of up to 5.
// Returns objects {text, start, end} where start/end are indices in the defs array.
// Longer defs always get their own item. Used for both admin and non-admin display
// so both views are consistent.
function groupShortDefs(defs) {
  const MAX = 5;
  const groups = [];
  let run = [];
  let runStart = 0;
  for (let i = 0; i < defs.length; i++) {
    const d = defs[i];
    const words = d.trim().split(/\s+/).length;
    if (words <= 2 && run.length < MAX) {
      if (!run.length) runStart = i;
      run.push(d);
    } else {
      if (run.length) { groups.push({ text: run.join('; '), start: runStart, end: runStart + run.length - 1 }); run = []; }
      if (words <= 2) { runStart = i; run.push(d); }
      else groups.push({ text: d, start: i, end: i });
    }
  }
  if (run.length) groups.push({ text: run.join('; '), start: runStart, end: runStart + run.length - 1 });
  return groups;
}

function invalidateWordData() {
  wordCache.invalidate();
  wordDetailsCache.invalidate();
}

export default function WordPage() {
  const params = useParams();
  const hanzi = decodeURIComponent(params.hanzi || '');
  const [results, setResults] = useState(null);
  const [pronunciations, setPronunciations] = useState([]);
  const [activeTabIdx, setActiveTabIdx] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [related, setRelated] = useState([]);
  const [relatedStatus, setRelatedStatus] = useState('loading');
  const retryRelated = useRef(null);
  const [decomp, setDecomp] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [wordLoadMetrics, setWordLoadMetrics] = useState(null);
  const [script, setScript] = useState('simplified'); // 'simplified' | 'traditional'
  const toTraditional = useSimpToTrad(script);
  const toSimplified = useTradToSimp(script);
  const [searchTab, setSearchTab] = useState('text');
  const [dark, setDark] = useState(false);
  const [hwDark, setHwDark] = useState(false);
  const [hwLoaded, setHwLoaded] = useState(false);
  const [strokeLabel, setStrokeLabel] = useState('');
  const [quizActive, setQuizActive] = useState(false);
  const [strokeCharIdx, setStrokeCharIdx] = useState(0);
  const [examples, setExamples] = useState([]);
  const [exampleIdx, setExampleIdx] = useState(0);
  const [chengyu, setChengyu] = useState([]);
  const [sideView, setSideView] = useState('related'); // 'related' | 'chengyu'
  const [showAllDefs, setShowAllDefs] = useState(false);
  const [localDefinitions, setLocalDefinitions] = useState(null);
  const [localDefsTab, setLocalDefsTab] = useState(null);
  const [editingDefIdx, setEditingDefIdx] = useState(null);
  const [editVal, setEditVal] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [confirmDeleteDefIdx, setConfirmDeleteDefIdx] = useState(null);
  const [editingExampleId, setEditingExampleId] = useState(null);
  const [editExFields, setEditExFields] = useState({ chinese: '', pinyin: '', english: '' });
  const [editExSaving, setEditExSaving] = useState(false);
  const [confirmDeleteExId, setConfirmDeleteExId] = useState(null);
  const [cardLoading, setCardLoading] = useState(false);
  const [wodStatus, setWodStatus] = useState(null); // null | 'saving' | 'done' | 'error'
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestField, setSuggestField] = useState('Definition');
  const [suggestValue, setSuggestValue] = useState('');
  const [suggestReason, setSuggestReason] = useState('');
  const [suggestStatus, setSuggestStatus] = useState(null); // null | 'sending' | 'sent' | 'error'
  const hwRef = useRef(null);
  const router = useRouter();
  const { isAdmin, session, markPublicWordReady } = useAuth() ?? {};

  useEffect(() => {
    const isDark = document.documentElement.classList.contains('dark');
    setDark(isDark);
    setHwDark(isDark);
    try {
      if (localStorage.getItem('hanzidict-script') === 'traditional') setScript('traditional');
    } catch (e) {}
  }, []);

  function toggleScript() {
    const next = script === 'simplified' ? 'traditional' : 'simplified';
    setScript(next);
    try { localStorage.setItem('hanzidict-script', next); } catch (e) {}
  }

  function toggleDark() {
    const isDark = document.documentElement.classList.toggle('dark');
    try { localStorage.setItem('hanzidict-dark', String(isDark)); } catch (e) {}
    setDark(isDark);
    // Re-initialize HanziWriter with correct colors by resetting ref and toggling hwDark
    if (hwRef.current) {
      hwRef.current = null;
      const container = document.getElementById('hanzi-writer-target');
      if (container) container.innerHTML = '';
    }
    setHwDark(isDark);
  }

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.HanziWriter) { setHwLoaded(true); return; }
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/hanzi-writer@3.5/dist/hanzi-writer.min.js';
    s.onload = () => setHwLoaded(true);
    document.head.appendChild(s);
  }, []);

  useEffect(() => {
    setStrokeLabel('');
    setQuizActive(false);
    setStrokeCharIdx(0);
    setExamples([]);
    setExampleIdx(0);
    setChengyu([]);
    setSideView('related');
    setShowAllDefs(false);
    setLocalDefinitions(null); setLocalDefsTab(null);
    setEditingDefIdx(null);
    setEditingExampleId(null);
    setPronunciations([]);
    setActiveTabIdx(0);
    hwRef.current = null;
  }, [hanzi]);

  // Reset per-tab display state when switching pronunciation tabs
  useEffect(() => {
    setShowAllDefs(false);
    setExampleIdx(0);
    setLocalDefinitions(null);
    setLocalDefsTab(null);
    setEditingDefIdx(null);
  }, [activeTabIdx]);

  // Reset stroke when script toggles
  useEffect(() => {
    setStrokeCharIdx(0);
    setStrokeLabel('');
    setQuizActive(false);
    hwRef.current = null;
  }, [script]);

  useEffect(() => {
    if (!hanzi) return;
    let active = true;
    const background = new AbortController();
    const startedAt = performance.now();
    const params = new URLSearchParams(window.location.search);
    const cacheBypassed = params.get('diagnostic') === '1' && params.get('fresh') === '1';
    const cacheHit = !cacheBypassed && !!wordCache.read(hanzi);
    setWordLoadMetrics({ pending: true, cacheHit, cacheBypassed });
    setLoading(true);
    setLoadError('');
    setRelated([]);
    setRelatedStatus('loading');
    setDecomp([]);
    wordCache.load(hanzi, { refresh: cacheBypassed })
      .then(async data => {
        if (!active) return;
        setWordLoadMetrics({ pending: false, cacheHit, cacheBypassed, loadMs: performance.now() - startedAt });
        const entries = data.results || [];
        const exactMatches = entries.filter(e => e.simplified === hanzi || e.traditional === hanzi);

        // If the URL is a traditional character (primary entry has simplified≠hanzi), redirect.
        const { primary: tempPrimary } = processExactMatches(exactMatches);
        if (tempPrimary?.simplified && tempPrimary.simplified !== hanzi) {
          router.replace(`/word/${encodeURIComponent(tempPrimary.simplified)}`);
          return;
        }
        markPublicWordReady?.();

        // Render immediately with the entries we have — don't block on trad-form expansion.
        const { primary, alternates, deduped } = processExactMatches(exactMatches);
        const otherEntries = entries.filter(e => e.simplified !== hanzi && e.traditional !== hanzi);
        setResults([...(primary ? [primary] : []), ...alternates, ...otherEntries]);
        setPronunciations(deduped);
        setLoading(false);
        if (!primary) return;

        // Background: fetch any standalone simplified= entries for traditional forms
        // (e.g. 乾 qián has its own entries; show them as alternates on /word/干).
        // Non-blocking — page is already visible; pronunciations update if extras arrive.
        const ownEntries = exactMatches.filter(e => e.simplified === hanzi);
        const tradForms = [...new Set(
          ownEntries.map(e => e.traditional).filter(t => t && t !== hanzi)
        )];
        if (tradForms.length > 0) {
          Promise.all(
            tradForms.map(t =>
              wordCache.load(t)
                .then(d => (d.results || []).filter(e =>
                  e.simplified === t && !exactMatches.some(ex => ex.id === e.id)
                ))
                .catch(() => [])
            )
          ).then(extraArrays => {
            if (!active) return;
            const extras = extraArrays.flat();
            if (extras.length > 0) {
              const allExact = [...exactMatches, ...extras];
              const { primary: p2, alternates: a2, deduped: d2 } = processExactMatches(allExact);
              setResults([...(p2 ? [p2] : []), ...a2, ...otherEntries]);
              setPronunciations(d2);
            }
          });
        }

        // Related words
        function requestRelated(refresh) {
          if (!active) return;
          setRelatedStatus('loading');
          wordDetailsCache.load('related', primary.simplified, { refresh })
            .then(rows => { if (active) { setRelated(rows); setRelatedStatus('ready'); } })
            .catch(() => { if (active) setRelatedStatus('error'); });
        }
        retryRelated.current = () => requestRelated(true);
        requestRelated(cacheBypassed);

        // Example sentences
        wordDetailsCache.load('examples', primary.simplified, { refresh: cacheBypassed })
          .then(rows => { if (active && rows.length) { setExamples(rows); setExampleIdx(0); } })
          .catch(() => {});

        // Chengyu containing this character (single-char entries only)
        if (primary.simplified.length === 1) {
          fetch(`/api/chengyu?char=${encodeURIComponent(primary.simplified)}`, { signal: background.signal, credentials: 'omit' })
            .then(r => r.json())
            .then(d => { if (active) setChengyu(d.results || []); })
            .catch(() => {});
        }

        // Decomposition: one tile per character (no dedup, preserves position)
        if (primary.simplified.length > 1) {
          wordDetailsCache.load('characters', primary.simplified, { refresh: cacheBypassed })
            .then(rows => { if (active) setDecomp(rows); })
            .catch(() => {});
        }
      })
      .catch(error => { if (active) {
        markPublicWordReady?.();
        setWordLoadMetrics({ pending: false, cacheHit, cacheBypassed, failed: true, loadMs: performance.now() - startedAt });
        setLoadError(error.message); setLoading(false);
      } });
    return () => { active = false; retryRelated.current = null; background.abort(); };
  }, [hanzi, loadAttempt, router, markPublicWordReady]);


  const primary = pronunciations[activeTabIdx] ?? results?.[0] ?? null;
  const hasTraditional = !!(primary?.traditional && primary.traditional !== primary.simplified);
  const isTraditional = script === 'traditional';
  const displayHanzi = (isTraditional && hasTraditional) ? primary.traditional : (primary?.simplified ?? '');

  // Determine if this character is itself one of the 214 Kangxi radicals
  const radicalChar = KANGXI_RADICALS.has(primary?.traditional)
    ? primary.traditional
    : KANGXI_RADICALS.has(primary?.simplified)
      ? primary.simplified
      : KANGXI_RADICALS.has(hanzi) ? hanzi : null;

  // Dynamic page title
  useEffect(() => {
    const char = primary?.simplified || hanzi;
    if (char) document.title = `${char} — HanziDict`;
    return () => { document.title = 'HanziDict — Chinese Dictionary'; };
  }, [primary?.simplified, hanzi]);
  const writerChar = displayHanzi[strokeCharIdx] ?? displayHanzi[0] ?? '';
  const multiChar = displayHanzi.length > 1;

  useEffect(() => {
    if (!hwLoaded || !writerChar) return;
    const container = document.getElementById('hanzi-writer-target');
    if (!container) return;
    if (hwRef.current) {
      hwRef.current.setCharacter(writerChar);
      setStrokeLabel('');
      setQuizActive(false);
    } else {
      container.innerHTML = '';
      // Double-rAF: first frame schedules layout, second frame reads post-paint dimensions.
      // Single rAF can still fire before the browser has computed offsetHeight.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const size = window.innerWidth <= 640 ? 280 : (container.getBoundingClientRect().width || 280);
        hwRef.current = window.HanziWriter.create('hanzi-writer-target', writerChar, {
          width: size, height: size,
          padding: Math.floor(size * 0.08),
          showOutline: true,
          strokeColor: document.documentElement.classList.contains('dark') ? '#f0ede6' : '#1a1916',
          outlineColor: document.documentElement.classList.contains('dark') ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)',
          drawingColor: '#1D9E75', drawingWidth: 4,
          strokeAnimationSpeed: 1, delayBetweenStrokes: 150,
          showCharacter: true, highlightOnComplete: true, highlightColor: '#1D9E75',
        });
      }));
    }
  }, [hwLoaded, writerChar, hwDark]);

  function hwAnimate() { if (!hwRef.current) return; setQuizActive(false); setStrokeLabel(''); hwRef.current.animateCharacter(); }
  function hwReset() { if (!hwRef.current) return; setQuizActive(false); setStrokeLabel(''); hwRef.current.showCharacter(); }
  function hwQuiz() {
    if (!hwRef.current) return;
    if (quizActive) { setQuizActive(false); setStrokeLabel(''); hwRef.current.showCharacter(); return; }
    setQuizActive(true);
    hwRef.current.quiz({
      onCorrectStroke: s => setStrokeLabel(`Stroke ${s.strokeNum + 1}`),
      onComplete: () => { setQuizActive(false); setStrokeLabel('✓ Complete!'); setTimeout(() => setStrokeLabel(''), 2000); },
    });
  }

  function hwPrev() {
    if (strokeCharIdx > 0) {
      setStrokeCharIdx(i => i - 1);
      setStrokeLabel('');
      setQuizActive(false);
      hwRef.current = null;
    }
  }
  function hwNext() {
    if (strokeCharIdx < displayHanzi.length - 1) {
      setStrokeCharIdx(i => i + 1);
      setStrokeLabel('');
      setQuizActive(false);
      hwRef.current = null;
    }
  }

  const strokeTitle = multiChar
    ? `${writerChar} (${strokeCharIdx + 1}/${displayHanzi.length})`
    : writerChar;

  // Inline JSX — no nested component defs (they cause input remount / focus loss)
  const nav = (
    <>
      <nav className="nav">
        <SiteLogo />
        <div className="nav-search-center">
          <NavSearch initialQuery={hanzi} />
        </div>
        <div className="nav-right">
          <button className="nav-link active">Dictionary</button>
          <button className="nav-link" onClick={() => router.push('/hsk')}>HSK</button>
          <button className="nav-link" onClick={() => router.push('/learn')}>Learn</button>
          <button className="nav-link" onClick={() => router.push('/blog')}>Blog</button>
          <button className="nav-link" onClick={() => router.push('/about')}>About</button>
          <button className="script-btn" onClick={toggleScript} title={script === 'traditional' ? 'Switch to Simplified' : 'Switch to Traditional'}>{isTraditional ? '繁' : '简'}</button>
          <button className="theme-btn" onClick={toggleDark} title={dark ? 'Light mode' : 'Dark mode'}>{dark ? '☀️' : '🌙'}</button>
          <PremiumNavBtn />
          <UserMenu />
          <button className="hamburger-btn" onClick={() => setMenuOpen(o => !o)} aria-label="Menu">
            <span className="ham-line" /><span className="ham-line" /><span className="ham-line" />
          </button>
        </div>
      </nav>
      {menuOpen && (
        <div className="mobile-menu">
          <button className="mobile-menu-link active">Dictionary</button>
          <button className="mobile-menu-link" onClick={() => { setMenuOpen(false); router.push('/hsk'); }}>HSK</button>
          <button className="mobile-menu-link" onClick={() => { setMenuOpen(false); router.push('/learn'); }}>Learn</button>
          <button className="mobile-menu-link" onClick={() => { setMenuOpen(false); router.push('/blog'); }}>Blog</button>
          <button className="mobile-menu-link" onClick={() => { setMenuOpen(false); router.push('/about'); }}>About</button>
        </div>
      )}
    </>
  );

  const wordHeader = (
    <div className="word-header-bar">
      <div className="word-header-inner">
        <div className="word-mobile-search">
          <NavSearch initialQuery={hanzi} />
        </div>
        <div className="word-tabs">
          <button className={`wtab${searchTab === 'text' ? ' on' : ''}`} onClick={() => setSearchTab('text')}>Text</button>
          <button className={`wtab${searchTab === 'draw' ? ' on' : ''}`} onClick={() => setSearchTab('draw')}>✏️ Draw</button>
          <button className={`wtab${searchTab === 'radical' ? ' on' : ''}`} onClick={() => setSearchTab('radical')}>⊞ Radicals</button>
        </div>
      </div>
      {searchTab === 'draw' && (
        <div className="word-draw-drop">
          <div className="word-header-inner">
            <DrawCanvas />
          </div>
        </div>
      )}
    </div>
  );

  const footer = <Footer compactNewsletter />;
  const diagnostics = <WordLoadDiagnostics wordLoad={wordLoadMetrics} />;

  if (loadError) {
    return <main>
      {nav}{wordHeader}
      <div role="alert" style={{ textAlign: 'center', padding: '80px 20px' }}>
        <h1 style={{ fontSize: 22, marginBottom: 12 }}>This word couldn’t be loaded</h1>
        <p style={{ color: 'var(--fg2)', marginBottom: 20 }}>{loadError}</p>
        <button className="lp-start-btn" onClick={() => setLoadAttempt(n => n + 1)}>Try again</button>
      </div>
      {footer}
      {diagnostics}
    </main>;
  }

  if (loading || results === null) {
    return (
      <main>
        {nav}{wordHeader}
        <div style={{ textAlign: 'center', padding: '100px 0', color: 'var(--fg3)', fontSize: 15 }}>Searching…</div>
        {footer}{diagnostics}
      </main>
    );
  }

  if (results.length === 0) {
    return (
      <main>
        {nav}{wordHeader}
        <div style={{ textAlign: 'center', padding: '100px 0' }}>
          <div style={{ fontSize: 42, marginBottom: 16 }}>🔍</div>
          <div style={{ fontSize: 20, fontWeight: 500, marginBottom: 10, color: 'var(--fg)' }}>No results for &quot;{hanzi}&quot;</div>
          <div style={{ fontSize: 14, color: 'var(--fg3)' }}>Try simplified characters, pinyin, or an English keyword</div>
        </div>
        {footer}{diagnostics}
      </main>
    );
  }

  const rawDefs = (localDefsTab === activeTabIdx ? localDefinitions : null) ?? primary.definitions ?? '';
  const IDIOM_STRIP_RE = /\s*\(idiom\)[;,]?\s*/gi;
  const allDefs = (cleanDefinitions(rawDefs) || rawDefs || '')
    .split(' | ')
    .filter(Boolean)
    .map(d => d.replace(/^\(bound form\)\s*|^bound form:\s*/i, '').replace(IDIOM_STRIP_RE, '').trim())
    .filter(Boolean);

  function parseClassifiers(clStr) {
    return clStr.split(',').map(s => {
      const m = s.trim().match(/^(.+?)\[(.+?)\]$/);
      if (!m) return null;
      const parts = m[1].split('|');
      const trad = parts[0], simp = parts.length > 1 ? parts[1] : parts[0];
      return { simp, trad, pinyin: m[2] };
    }).filter(Boolean);
  }

  const clRegex = /\(?CL:([^)]+)\)?/;
  const TAIWAN_PR_RE = /^Taiwan pr\.\s*\[([^\]]+)\]/;
  const classifiers = [];
  const defs = [];
  const defIndices = []; // allDefs index for each visible def (for precise edit/delete)
  let taiwanPr = null;
  for (let ai = 0; ai < allDefs.length; ai++) {
    const d = allDefs[ai];
    const twm = d.match(TAIWAN_PR_RE);
    if (twm) { taiwanPr = twm[1]; continue; }
    const m = d.match(clRegex);
    if (m) {
      classifiers.push(...parseClassifiers(m[1]));
      const cleaned = d.replace(clRegex, '').replace(/\s{2,}/g, ' ').trim();
      if (cleaned) { defs.push(cleaned); defIndices.push(ai); }
    } else {
      defs.push(d);
      defIndices.push(ai);
    }
  }
  // Merge order from processExactMatches already ranks by HSK/frequency, so secondary
  // meanings (classical, archaic) naturally end up last. No sort needed.
  const groupedDefs = groupShortDefs(defs);
  const posLine = primary.hsk_level ? `HSK ${primary.hsk_level}` : null;
  const pinyin = convertPinyin(primary.pinyin);
  const taiwanPinyin = taiwanPr ? convertPinyin(taiwanPr) : null;

  // Find which source DB row contains `defText` (matched after minimal cleaning),
  // remove or replace it there, and PATCH that row. Returns the patched row's id or null.
  async function patchSourceEntry(defText, replacementText /* undefined = delete */) {
    const authHeader = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${session.access_token}` };
    const entries = primary._allEntries ?? [primary];
    const BOUND_IDIOM_RE = /^\(bound form\)\s*|^bound form:\s*|\s*\(idiom\)[;,]?\s*/gi;
    const clean = s => s.replace(BOUND_IDIOM_RE, '').trim();

    let firstPatchedId = null;
    for (const entry of entries) {
      const rawParts = (entry.definitions || '').split(' | ').map(s => s.trim()).filter(Boolean);
      let changed = false;
      const newParts = rawParts.reduce((acc, raw) => {
        // For replacements, only change the first occurrence (in the first matched entry).
        // For deletions, remove from every entry that has it so the merge can't re-add it.
        const matches = raw === defText || clean(raw) === defText;
        if (matches) {
          changed = true;
          if (replacementText && !firstPatchedId) acc.push(replacementText);
          // else: delete (plain deletion, or de-dup old text from sibling entry)
        } else {
          acc.push(raw);
        }
        return acc;
      }, []);
      if (changed) {
        const resp = await fetch(`/api/entries/${entry.id}`, {
          method: 'PATCH', headers: authHeader,
          body: JSON.stringify({ definitions: newParts.join(' | ') }),
        });
        if (resp.ok) {
          invalidateWordData();
          if (!firstPatchedId) firstPatchedId = entry.id;
        }
      }
    }
    return firstPatchedId;
  }

  // Reorder saves the full new order to primary and strips those defs from
  // secondary rows so the merge doesn't re-introduce duplicates.
  async function patchReorder(newAllDefs) {
    const authHeader = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${session.access_token}` };
    const newDefinitions = newAllDefs.filter(Boolean).join(' | ');
    const prev = localDefinitions ?? primary.definitions;
    setLocalDefinitions(newDefinitions); setLocalDefsTab(activeTabIdx);

    // Save canonical order to primary row
    const r = await fetch(`/api/entries/${primary.id}`, {
      method: 'PATCH', headers: authHeader,
      body: JSON.stringify({ definitions: newDefinitions }),
    });
    if (!r.ok) { setLocalDefinitions(prev); setLocalDefsTab(activeTabIdx); return; }
    invalidateWordData();

    // Remove from secondary rows any defs now owned by primary
    const BOUND_IDIOM_RE = /^\(bound form\)\s*|^bound form:\s*|\s*\(idiom\)[;,]?\s*/gi;
    const clean = s => s.replace(BOUND_IDIOM_RE, '').trim();
    const primarySet = new Set(newAllDefs.map(clean));
    for (const entry of (primary._allEntries ?? [])) {
      if (entry.id === primary.id) continue;
      const rawParts = (entry.definitions || '').split(' | ').map(s => s.trim()).filter(Boolean);
      const remaining = rawParts.filter(raw => !primarySet.has(clean(raw)) && !primarySet.has(raw));
      if (remaining.length < rawParts.length) {
        const response = await fetch(`/api/entries/${entry.id}`, {
          method: 'PATCH', headers: authHeader,
          body: JSON.stringify({ definitions: remaining.join(' | ') }),
        });
        if (response.ok) invalidateWordData();
      }
    }
  }

  // editingDefIdx is an index into groupedDefs (or groupedDefs.length for "add new")
  async function saveDefEdit() {
    if (editingDefIdx === null || !primary?.id || !session) return;
    setEditSaving(true);
    const val = editVal.trim();
    if (editingDefIdx === groupedDefs.length) {
      // Appending new def — always goes to primary row
      const newDefs = [...allDefs, ...(val ? [val] : [])].filter(Boolean).join(' | ');
      const prev = localDefinitions ?? primary.definitions;
      setLocalDefinitions(newDefs); setLocalDefsTab(activeTabIdx);
      const resp = await fetch(`/api/entries/${primary.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${session.access_token}` },
        body: JSON.stringify({ definitions: newDefs }),
      });
      if (!resp.ok) { setLocalDefinitions(prev); setLocalDefsTab(activeTabIdx); }
      else invalidateWordData();
    } else {
      const group = groupedDefs[editingDefIdx];
      // Edit operates only on the first def in the group — others are left intact.
      // (Delete-group removes all defs in the group; edit-group only changes the first.)
      const ai_first = defIndices[group.start];
      const firstText = allDefs[ai_first];
      if (val) {
        const patched = await patchSourceEntry(firstText, val);
        if (patched) {
          setLocalDefinitions(allDefs.map((d, ai) => ai === ai_first ? val : d).join(' | ')); setLocalDefsTab(activeTabIdx);
        } else {
          alert('Save failed — definition not found in DB. Reload the page and try again.');
        }
      } else {
        // Empty val = delete just the first def; the rest of the group stays
        const patched = await patchSourceEntry(firstText);
        if (patched) {
          setLocalDefinitions(allDefs.filter((_, ai) => ai !== ai_first).join(' | ')); setLocalDefsTab(activeTabIdx);
        } else {
          alert('Save failed — definition not found in DB. Reload the page and try again.');
        }
      }
    }
    setEditingDefIdx(null);
    setEditVal('');
    setEditSaving(false);
  }

  // groupIdx is an index into groupedDefs
  async function deleteGroupAt(groupIdx) {
    if (!primary?.id || !session) return;
    const group = groupedDefs[groupIdx];
    const aisToRemove = new Set();
    let anyFailed = false;
    for (let si = group.start; si <= group.end; si++) {
      const ai = defIndices[si];
      const patched = await patchSourceEntry(allDefs[ai]);
      if (patched) aisToRemove.add(ai);
      else anyFailed = true;
    }
    if (anyFailed) alert('Some definitions could not be deleted — reload and try again.');
    if (aisToRemove.size > 0) {
      setLocalDefinitions(allDefs.filter((_, ai) => !aisToRemove.has(ai)).join(' | ')); setLocalDefsTab(activeTabIdx);
    }
  }

  // Move groupedDefs[groupIdx] up or down by swapping its allDefs range with the adjacent group
  async function moveGroupUpDown(groupIdx, dir) {
    const newGroupIdx = groupIdx + dir;
    if (newGroupIdx < 0 || newGroupIdx >= groupedDefs.length) return;
    const g1 = groupedDefs[Math.min(groupIdx, newGroupIdx)];
    const g2 = groupedDefs[Math.max(groupIdx, newGroupIdx)];
    const ai1s = defIndices[g1.start], ai1e = defIndices[g1.end];
    const ai2s = defIndices[g2.start], ai2e = defIndices[g2.end];
    const newAllDefs = [
      ...allDefs.slice(0, ai1s),
      ...allDefs.slice(ai2s, ai2e + 1),
      ...allDefs.slice(ai1e + 1, ai2s),
      ...allDefs.slice(ai1s, ai1e + 1),
      ...allDefs.slice(ai2e + 1),
    ];
    await patchReorder(newAllDefs);
  }

  function startExEdit(ex) {
    setEditingExampleId(ex.id);
    setEditExFields({ chinese: ex.chinese, pinyin: ex.pinyin || '', english: ex.english });
  }

  async function saveExEdit() {
    if (!editingExampleId || !session) return;
    setEditExSaving(true);
    try {
      const resp = await fetch(`/api/examples/${editingExampleId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${session.access_token}` },
        body: JSON.stringify(editExFields),
      });
      if (resp.ok) {
        wordDetailsCache.invalidate();
        setExamples(exs => exs.map(e => e.id === editingExampleId ? { ...e, ...editExFields } : e));
        setEditingExampleId(null);
      } else {
        const err = await resp.json().catch(() => ({}));
        console.error('Save failed:', err);
      }
    } catch (e) {
      console.error('Save failed:', e);
    }
    setEditExSaving(false);
  }

  async function confirmDeleteExample(id) {
    if (!session) return;
    try {
      const resp = await fetch(`/api/examples/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${session.access_token}` },
      });
      if (resp.ok) {
        wordDetailsCache.invalidate();
        setExamples(exs => {
          const next = exs.filter(e => e.id !== id);
          setExampleIdx(idx => Math.min(idx, Math.max(0, next.length - 1)));
          return next;
        });
        setConfirmDeleteExId(null);
      } else {
        const err = await resp.json().catch(() => ({}));
        console.error('Delete failed:', err);
      }
    } catch (e) {
      console.error('Delete failed:', e);
    }
  }

  async function setWordOfDay() {
    if (!primary?.simplified || !session || wodStatus === 'saving') return;
    setWodStatus('saving');
    try {
      const resp = await fetch('/api/admin/word-of-day', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ simplified: primary.simplified }),
      });
      setWodStatus(resp.ok ? 'done' : 'error');
      setTimeout(() => setWodStatus(null), 3000);
    } catch (e) {
      setWodStatus('error');
      setTimeout(() => setWodStatus(null), 3000);
    }
  }

  async function downloadCard() {
    if (!primary?.id || !session || cardLoading) return;
    setCardLoading(true);
    try {
      const resp = await fetch(`/api/cards/${primary.id}`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (!resp.ok) {
        const msg = await resp.text();
        alert(`Card error: ${msg}`);
        return;
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${primary.simplified}-card.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      // Delay revoke so browser has time to start the download
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) {
      alert(`Card error: ${e.message}`);
    } finally {
      setCardLoading(false);
    }
  }

  async function submitSuggestion(e) {
    e.preventDefault();
    if (!suggestValue.trim()) return;
    setSuggestStatus('sending');
    const currentValue = suggestField === 'Definition'
      ? (primary.definitions || '')
      : suggestField === 'Pinyin'
        ? (primary.pinyin || '')
        : '';
    try {
      const res = await fetch('/api/suggestions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify({
          entry_id: primary.id,
          simplified: primary.simplified,
          field: suggestField,
          current_value: currentValue,
          suggested_value: suggestValue.trim(),
          reason: suggestReason.trim(),
        }),
      });
      setSuggestStatus(res.ok ? 'sent' : 'error');
      if (res.ok) setTimeout(() => { setSuggestOpen(false); setSuggestStatus(null); setSuggestValue(''); setSuggestReason(''); }, 1800);
    } catch {
      setSuggestStatus('error');
    }
  }

  return (
    <div style={{ maxWidth: '100vw', overflow: 'hidden' }}>
    <main>
      {nav}
      {wordHeader}

      {searchTab === 'radical' && (
        <div className="word-draw-drop">
          <div className="word-header-inner">
            <div className="char-breakdown">
              {(multiChar ? decomp : primary ? [primary] : []).map((entry, i) => (
                <div key={i} className="char-breakdown-tile">
                  <div className="cb-char">{entry.simplified}</div>
                  <div className="cb-row">
                    <span className="cb-label">Radical</span>
                    {entry.radical
                      ? <button className="cb-radical" onClick={() => router.push(`/radical/${encodeURIComponent(entry.radical)}`)}>{entry.radical}</button>
                      : <span className="cb-na">—</span>}
                  </div>
                  <div className="cb-row">
                    <span className="cb-label">Strokes</span>
                    <span className="cb-strokes">{entry.stroke_count ?? '—'}</span>
                  </div>
                </div>
              ))}
              {multiChar && decomp.length === 0 && (
                <div className="cb-loading">Loading…</div>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="word-body">
        {/* ── Left: Entry ── */}
        <div className="entry-col">

          {(primary.simplified || hanzi).length >= 3 ? (
            /* 3+ characters: stacked layout */
            <div className="hanzi-block">
              <div
                className="hanzi-glyph"
                style={{ fontSize: `clamp(28px, calc(85vw / ${displayHanzi.length}), 90px)` }}
              >
                {displayHanzi}
              </div>
              <div className="pinyin-line">{pinyin}</div>
              {taiwanPinyin && <div className="taiwan-pr-below">also {taiwanPinyin} in Taiwan</div>}
              {posLine && <div className="pos-line">{posLine}</div>}
              <div className="hanzi-badges-row">
                <span className="badge green">{isTraditional ? 'Traditional' : 'Simplified'}</span>
                <AudioButton text={primary?.simplified || hanzi} pinyin={primary?.pinyin} wordPage />
                <AddToListButton simplified={primary?.simplified || hanzi} />
                {isAdmin && <button className="card-dl-btn" onClick={downloadCard} disabled={cardLoading} title="Download card">{cardLoading ? '…' : '↓ Card'}</button>}
                {isAdmin && <button className="card-dl-btn" onClick={setWordOfDay} disabled={wodStatus === 'saving'} title="Set as Word of Day">{wodStatus === 'saving' ? '…' : wodStatus === 'done' ? '✓ Set!' : wodStatus === 'error' ? '✗ Error' : '📅 WoD'}</button>}
              </div>
            </div>
          ) : (
            /* 1–2 characters: original compact layout */
            <div className="hanzi-row">
              <div className="hanzi-glyph">{displayHanzi}</div>
              <div className="hanzi-meta">
                <div className="pinyin-row">
                  <div className="pinyin-line">{pinyin}</div>
                  <AudioButton text={primary?.simplified || hanzi} pinyin={primary?.pinyin} wordPage />
                  <AddToListButton simplified={primary?.simplified || hanzi} />
                  {isAdmin && <button className="card-dl-btn" onClick={downloadCard} disabled={cardLoading} title="Download card">{cardLoading ? '…' : '↓ Card'}</button>}
                {isAdmin && <button className="card-dl-btn" onClick={setWordOfDay} disabled={wodStatus === 'saving'} title="Set as Word of Day">{wodStatus === 'saving' ? '…' : wodStatus === 'done' ? '✓ Set!' : wodStatus === 'error' ? '✗ Error' : '📅 WoD'}</button>}
                </div>
                {taiwanPinyin && <div className="taiwan-pr-below">also {taiwanPinyin} in Taiwan</div>}
                {posLine && <div className="pos-line">{posLine}</div>}
                <div className="badges">
                  <span className="badge green">{isTraditional ? 'Traditional' : 'Simplified'}</span>
                </div>
              </div>
            </div>
          )}

          {pronunciations.length > 1 && (
            <div className="pron-tabs">
              {pronunciations.map((pron, i) => (
                <button
                  key={i}
                  className={`pron-tab${activeTabIdx === i ? ' active' : ''}`}
                  onClick={() => setActiveTabIdx(i)}
                >
                  {convertPinyin(pron.pinyin)}
                </button>
              ))}
            </div>
          )}

          {classifiers.length > 0 && (
            <div className="cl-inline">
              <span className="cl-label">
                量词 Classifier
                <span className="alt-tooltip">Classifiers (量词 liàngcí) are counting words used before nouns in Chinese. Example: 三辆车 (3 cars) — 辆 is the classifier for vehicles.</span>
              </span>
              <span className="cl-items">
                {classifiers.map((cl, i) => (
                  <span key={i} className="cl-item">
                    <button className="cl-char" onClick={() => router.push(`/word/${encodeURIComponent(cl.simp)}`)}>
                      {isTraditional ? cl.trad : cl.simp}
                    </button>
                    <span className="cl-py">{convertPinyin(cl.pinyin)}</span>
                  </span>
                ))}
              </span>
              <button className="cl-more" onClick={() => router.push('/blog/classifiers')}>Learn more →</button>
            </div>
          )}

          <div className="sec-label">Definitions</div>
          <ul className="defs">
            {(showAllDefs || isAdmin ? groupedDefs : groupedDefs.slice(0, 6)).map((group, i) => {
              const displayText = cleanDef(group.text);
              return (
              <li key={i} className="def-row">
                <span className="def-num">{i + 1}</span>
                <div style={{ flex: 1 }}>
                  {isAdmin && editingDefIdx === i ? (
                    <div className="def-edit-wrap">
                      <textarea
                        className="def-edit-input"
                        value={editVal}
                        onChange={e => setEditVal(e.target.value)}
                        rows={2}
                        autoFocus
                        onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) saveDefEdit(); if (e.key === 'Escape') { setEditingDefIdx(null); setEditVal(''); } }}
                      />
                      <div className="def-edit-actions">
                        <button className="def-edit-save" onClick={saveDefEdit} disabled={editSaving}>{editSaving ? 'Saving…' : 'Save'}</button>
                        <button className="def-edit-cancel" onClick={() => { setEditingDefIdx(null); setEditVal(''); }}>Cancel</button>
                      </div>
                    </div>
                  ) : confirmDeleteDefIdx === i ? (
                    <div className="def-edit-actions" style={{ marginTop: 2 }}>
                      <span style={{ fontSize: 13, color: 'var(--fg2)', marginRight: 6 }}>Delete this definition?</span>
                      <button className="def-edit-save" onClick={() => { deleteGroupAt(i); setConfirmDeleteDefIdx(null); }}>Yes</button>
                      <button className="def-edit-cancel" onClick={() => setConfirmDeleteDefIdx(null)}>No</button>
                    </div>
                  ) : (
                    <>
                      {convertPinyinInText(displayText)}
                      {isAdmin && (
                        <>
                          <button className="def-edit-btn" onClick={() => { setEditingDefIdx(i); setEditVal(cleanDef(defs[group.start])); setConfirmDeleteDefIdx(null); }}>Edit</button>
                          <button className="def-edit-btn" onClick={() => setConfirmDeleteDefIdx(i)} style={{ color: '#c0392b' }}>Delete</button>
                          <button className="def-move-btn" onClick={() => moveGroupUpDown(i, -1)} disabled={i === 0} title="Move up">↑</button>
                          <button className="def-move-btn" onClick={() => moveGroupUpDown(i, 1)} disabled={i === groupedDefs.length - 1} title="Move down">↓</button>
                        </>
                      )}
                      {i === 0 && examples.length > 0 && (() => {
                        const ex = examples[exampleIdx];
                        const isEditingEx = isAdmin && editingExampleId === ex.id;
                        return (
                          <div className="example-block">
                            {isEditingEx ? (
                              <>
                                <input
                                  className="def-edit-input"
                                  value={editExFields.chinese}
                                  onChange={e => setEditExFields(f => ({ ...f, chinese: e.target.value }))}
                                  placeholder="Chinese"
                                />
                                <input
                                  className="def-edit-input"
                                  value={editExFields.pinyin}
                                  onChange={e => setEditExFields(f => ({ ...f, pinyin: e.target.value }))}
                                  placeholder="Pinyin (optional)"
                                  style={{ marginTop: 4 }}
                                />
                                <input
                                  className="def-edit-input"
                                  value={editExFields.english}
                                  onChange={e => setEditExFields(f => ({ ...f, english: e.target.value }))}
                                  placeholder="English"
                                  style={{ marginTop: 4 }}
                                />
                                <div className="def-edit-actions" style={{ marginTop: 6 }}>
                                  <button className="def-edit-save" onClick={saveExEdit} disabled={editExSaving}>
                                    {editExSaving ? 'Saving…' : 'Save'}
                                  </button>
                                  <button className="def-edit-cancel" onClick={() => setEditingExampleId(null)}>Cancel</button>
                                </div>
                              </>
                            ) : (
                              <>
                                <div className="example-zh"><ClickableChars text={script === 'simplified' ? toSimplified(ex.chinese) : toTraditional(ex.chinese)} /></div>
                                {ex.pinyin && <div className="example-py">{ex.pinyin}</div>}
                                <div className="example-en">{ex.english}</div>
                              </>
                            )}
                            <div className="example-block-footer">
                              {examples.length > 1 && !isEditingEx && (
                                <div className="example-nav">
                                  <button className="sbtn stroke-nav-btn" onClick={() => setExampleIdx(n => n - 1)} disabled={exampleIdx === 0}>‹</button>
                                  <span className="example-counter">{exampleIdx + 1} / {examples.length}</span>
                                  <button className="sbtn stroke-nav-btn" onClick={() => setExampleIdx(n => n + 1)} disabled={exampleIdx === examples.length - 1}>›</button>
                                </div>
                              )}
                              {isAdmin && ex.id && !isEditingEx && (
                                <div className="example-admin-btns">
                                  {confirmDeleteExId === ex.id ? (
                                    <>
                                      <span className="example-delete-confirm-label">Delete this example?</span>
                                      <button className="example-delete-yes" onClick={() => confirmDeleteExample(ex.id)}>Yes</button>
                                      <button className="def-edit-cancel" onClick={() => setConfirmDeleteExId(null)}>No</button>
                                    </>
                                  ) : (
                                    <>
                                      <button className="example-edit-btn" onClick={() => startExEdit(ex)}>✎</button>
                                      <button className="example-delete-btn" onClick={() => setConfirmDeleteExId(ex.id)}>✕</button>
                                    </>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                    </>
                  )}
                </div>
              </li>
              );
            })}
            {isAdmin && editingDefIdx === groupedDefs.length && (
              <li className="def-row" key="new">
                <span className="def-num">{groupedDefs.length + 1}</span>
                <div style={{ flex: 1 }}>
                  <div className="def-edit-wrap">
                    <textarea className="def-edit-input" value={editVal} onChange={e => setEditVal(e.target.value)}
                      rows={2} autoFocus placeholder="New definition…"
                      onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) saveDefEdit(); if (e.key === 'Escape') { setEditingDefIdx(null); setEditVal(''); } }} />
                    <div className="def-edit-actions">
                      <button className="def-edit-save" onClick={saveDefEdit} disabled={editSaving}>{editSaving ? 'Saving…' : 'Save'}</button>
                      <button className="def-edit-cancel" onClick={() => { setEditingDefIdx(null); setEditVal(''); }}>Cancel</button>
                    </div>
                  </div>
                </div>
              </li>
            )}
          </ul>
          {isAdmin && editingDefIdx !== groupedDefs.length && (
            <button className="def-edit-btn" style={{ marginLeft: 0, marginTop: 8 }}
              onClick={() => { setEditingDefIdx(groupedDefs.length); setEditVal(''); setConfirmDeleteDefIdx(null); }}>
              + Add definition
            </button>
          )}
          {!isAdmin && groupedDefs.length > 6 && (
            <button className="defs-show-more" onClick={() => setShowAllDefs(v => !v)}>
              {showAllDefs ? 'Show less' : `Show ${groupedDefs.length - 6} more`}
            </button>
          )}

          <button
            className="suggest-correction-link"
            onClick={() => { setSuggestOpen(true); setSuggestField('Definition'); setSuggestValue(''); setSuggestReason(''); setSuggestStatus(null); }}
          >
            Suggest a correction
          </button>

          {radicalChar && (
            <div className="kangxi-line">
              {displayHanzi} is a Kangxi radical.{' '}
              <button
                className="kangxi-line-link"
                onClick={() => router.push(`/radical/${encodeURIComponent(radicalChar)}`)}
              >
                See all characters that contain it →
              </button>
            </div>
          )}

          {primary.simplified.length > 1 && decomp.length > 0 && (
            <>
              <div className="sec-label">Decomposition</div>
              <div className="decomp-row">
                {decomp.map((entry, i) => (
                  <button key={i} className="decomp-tile"
                    onClick={() => router.push(`/word/${encodeURIComponent(entry.simplified)}`)}>
                    <div className="decomp-hanzi">{isTraditional && entry.traditional ? entry.traditional : entry.simplified}</div>
                    <div className="decomp-info">
                      {entry.pinyin
                        ? `${convertPinyin(entry.pinyin)} · ${firstDef(entry.definitions).slice(0, 24)}`
                        : '—'}
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {/* ── Right: Sidebar ── */}
        <div className="side-col">
          <div className="side-card">
            <div className="stroke-card-header">
              {multiChar
                ? <>
                    <button className="sbtn stroke-nav-btn" onClick={hwPrev} disabled={strokeCharIdx === 0}>‹</button>
                    <span className="side-card-title" style={{ flex: 1, textAlign: 'center', margin: 0 }}>Stroke order — {strokeTitle}</span>
                    <button className="sbtn stroke-nav-btn" onClick={hwNext} disabled={strokeCharIdx === displayHanzi.length - 1}>›</button>
                  </>
                : <span className="side-card-title" style={{ margin: 0, width: '100%', textAlign: 'center' }}>Stroke order — {strokeTitle}</span>
              }
            </div>
            <div style={{
              border: '1.5px solid var(--border-mid)',
              borderRadius: '12px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '12px',
              position: 'relative',
              overflow: 'hidden',
              backgroundImage: 'linear-gradient(rgba(0,0,0,0.04) 1px,transparent 1px),linear-gradient(90deg,rgba(0,0,0,0.04) 1px,transparent 1px)',
              backgroundSize: '50% 50%,50% 50%',
            }}>
              <div id="hanzi-writer-target" style={{ width: '100%', aspectRatio: '1' }} />
            </div>
            <div className="stroke-btns">
              <button className="sbtn" onClick={hwReset}>↺ Reset</button>
              <button className="sbtn primary" onClick={hwAnimate}>▶ Animate</button>
              <button className="sbtn" onClick={hwQuiz}>{quizActive ? '↺ Stop' : 'Quiz ✎'}</button>
            </div>
            <div className="stroke-count">{strokeLabel}</div>
          </div>

          <div className="side-card">
            <div className="stroke-card-header">
              {chengyu.length > 0 && (
                <button className="sbtn stroke-nav-btn" onClick={() => setSideView('related')} disabled={sideView === 'related'}>‹</button>
              )}
              <span className="side-card-title" style={{ flex: 1, textAlign: chengyu.length > 0 ? 'center' : 'left', margin: 0 }}>
                {sideView === 'related' ? 'Related words' : '成语 Chengyu'}
              </span>
              {chengyu.length > 0 && (
                <button className="sbtn stroke-nav-btn" onClick={() => setSideView('chengyu')} disabled={sideView === 'chengyu'}>›</button>
              )}
            </div>
            {sideView === 'related' ? (
              related.length === 0
                ? <div style={{ fontSize: 13, color: 'var(--fg3)', padding: '4px 0' }}>
                    {relatedStatus === 'loading' ? 'Loading…' : relatedStatus === 'error' ? 'Related words couldn’t be loaded.' : 'No related words found.'}
                    {relatedStatus === 'error' && <div>
                      <button type="button" className="sbtn" style={{ marginTop: 8 }} aria-label="Retry related words" onClick={() => retryRelated.current?.()}>Try again</button>
                    </div>}
                  </div>
                : related.map((r, i) => (
                  <button key={i} className="related-row"
                    onClick={() => router.push(`/word/${encodeURIComponent(r.simplified)}`)}>
                    <div className="related-hz">{isTraditional && r.traditional ? r.traditional : r.simplified}</div>
                    <div className="related-info">
                      <div className="related-py">{convertPinyin(r.pinyin)}</div>
                      <div className="related-def">{firstDef(r.definitions)}</div>
                    </div>
                  </button>
                ))
            ) : (
              chengyu.map((cy, i) => (
                <button key={i} className="related-row"
                  onClick={() => router.push(`/word/${encodeURIComponent(cy.simplified)}`)}>
                  <div className="related-hz">{cy.simplified}</div>
                  <div className="related-info">
                    <div className="related-py">{convertPinyin(cy.pinyin)}</div>
                    <div className="related-def">{firstDef(cy.definitions)}</div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {footer}
      {diagnostics}
    </main>

    {suggestOpen && (
      <div className="suggest-modal-backdrop" onClick={e => { if (e.target === e.currentTarget) setSuggestOpen(false); }}>
        <div className="suggest-modal" role="dialog" aria-modal="true" aria-label="Suggest a correction">
          <div className="suggest-modal-header">
            <h2 className="suggest-modal-title">Suggest a correction</h2>
            <button className="suggest-modal-close" onClick={() => setSuggestOpen(false)} aria-label="Close">✕</button>
          </div>

          {suggestStatus === 'sent' ? (
            <p className="suggest-modal-sent">Thanks — your suggestion has been submitted.</p>
          ) : (
            <form onSubmit={submitSuggestion}>
              <div className="suggest-field-group">
                <label className="suggest-label">What are you correcting?</label>
                <select
                  className="suggest-select"
                  value={suggestField}
                  onChange={e => setSuggestField(e.target.value)}
                >
                  <option>Definition</option>
                  <option>Pinyin</option>
                  <option>Example sentence</option>
                  <option>Other</option>
                </select>
              </div>

              <div className="suggest-field-group">
                <label className="suggest-label">Your suggested correction</label>
                <textarea
                  className="suggest-textarea"
                  rows={3}
                  placeholder="Enter the corrected text…"
                  value={suggestValue}
                  onChange={e => setSuggestValue(e.target.value)}
                  required
                  autoFocus
                />
              </div>

              <div className="suggest-field-group">
                <label className="suggest-label">Why are you suggesting this? <span className="suggest-optional">(optional)</span></label>
                <input
                  className="suggest-input"
                  type="text"
                  placeholder="Source, context, or reason…"
                  value={suggestReason}
                  onChange={e => setSuggestReason(e.target.value)}
                />
              </div>

              {suggestStatus === 'error' && (
                <p className="suggest-error">Something went wrong — please try again.</p>
              )}

              <button
                type="submit"
                className="suggest-submit"
                disabled={suggestStatus === 'sending' || !suggestValue.trim()}
              >
                {suggestStatus === 'sending' ? 'Submitting…' : 'Submit'}
              </button>
            </form>
          )}
        </div>
      </div>
    )}
    </div>
  );
}
