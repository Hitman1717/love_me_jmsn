import { useEffect, useMemo, useRef, useState } from 'react';
import { PHRASES } from './rose/phrases';
import { createEngine } from './rose/engine';
import { PHASES, END, LOVE_LINES, loveLineAt, quoteAt, phaseAt, readAt, buildScript, uniformsAt } from './rose/timeline';
import { createSoundtrack } from './song';

const fmt = (n) => n.toLocaleString('en-US');
const mmss = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

const isFrozen = () => new URLSearchParams(window.location.search).has('freeze');

export default function App() {
  const canvasRef = useRef(null);
  const engineRef = useRef(null);
  const padRef = useRef(null);
  const timeRef = useRef(0);
  const [t, setT] = useState(0);
  const [counts, setCounts] = useState(null);
  const [sound, setSound] = useState(() => !isFrozen()); // sound is on unless muted
  const [gate, setGate] = useState(false); // waiting for the tap that lets the browser play sound
  const [source, setSource] = useState(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const startTime = parseFloat(params.get('t') || '0') || 0;
    timeRef.current = startTime;
    let lastQ = -1;
    const engine = createEngine(canvasRef.current, {
      phrases: PHRASES,
      startTime,
      songTime: () => padRef.current?.time() ?? null,
      frozen: isFrozen(),
      autoplay: false, // the sound effect below starts the film
      onTick: (time) => {
        timeRef.current = time;
        const q = Math.round(time * 20) / 20;
        if (q !== lastQ) {
          lastQ = q;
          setT(q);
        }
      },
    });
    engineRef.current = engine;
    setCounts(engine.counts);
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Start the film with the song. If the browser blocks sound, wait for one tap.
  useEffect(() => {
    if (isFrozen()) return undefined;
    let live = true;
    const track = createSoundtrack();
    padRef.current = track;
    // slow connection: don't hold the rose back, the song joins in sync once loaded
    const slow = setTimeout(() => engineRef.current?.play(), 4000);
    track.toggle(() => timeRef.current).then((r) => {
      clearTimeout(slow);
      if (!live) return;
      if (r.blocked) {
        setGate(true);
        return;
      }
      setSound(r.on);
      setSource(r.source);
      engineRef.current?.play();
    });
    return () => {
      live = false;
      clearTimeout(slow);
      padRef.current?.close();
      padRef.current = null;
    };
  }, []);

  const script = useMemo(() => (counts ? buildScript(PHRASES, counts) : []), [counts]);
  const visible = script.filter((l) => l.t <= t).slice(-9);

  const phase = phaseAt(t);
  const read = readAt(t);
  const readPhrase = read && PHRASES.find((p) => p.lang === read.lang);

  // counters
  const u = uniformsAt(t, []);
  const b = u.bouquet;
  const woven = counts
    ? Math.round(
        counts.petalCount * u.gather + counts.stemCount * u.stem +
        counts.rings[0] * b.rings[0].grow + counts.rings[1] * b.rings[1].grow +
        counts.wrap * b.wrap + counts.ribbon * b.ribbon)
    : 0;
  const langsShown = Math.min(PHRASES.length, script.filter((l) => l.kind === 'add' && l.t <= t).length);
  const total = counts?.count ?? 0;

  const seek = (s) => {
    engineRef.current?.seek(s);
    padRef.current?.seek(s);
  };
  const replay = () => seek(0);
  const begin = () => {
    setGate(false);
    engineRef.current?.play();
    toggleSound();
  };
  const toggleSound = async () => {
    if (!padRef.current) padRef.current = createSoundtrack();
    const r = await padRef.current.toggle(() => timeRef.current);
    setSound(r.on);
    setSource(r.source);
  };

  return (
    <main className="app">
      <section className="stage">
        <canvas ref={canvasRef} />
        <div className="vignette" />
        <span className="corner tl" /><span className="corner tr" />
        <span className="corner bl" /><span className="corner br" />

        {read && (
          <div className="card" key={read.lang}>
            <div className="card-k">read · {String(read.slot + 1).padStart(2, '0')}</div>
            <div className="card-lang">{read.lang}</div>
            <div className="card-phrase" dir={readPhrase.rtl ? 'rtl' : 'ltr'}>{readPhrase.text}</div>
            <div className="card-en">i love you</div>
          </div>
        )}

        {LOVE_LINES.map((lang, i) => {
          const { text, rtl } = PHRASES.find((p) => p.lang === lang);
          const latin = /^[\u0000-\u024f]+$/.test(text);
          const now = loveLineAt(t);
          const state = i === now ? ' show' : i < now ? ' past' : '';
          return (
            <p
              key={lang}
              dir={rtl ? 'rtl' : undefined}
              className={`love-line${latin ? '' : ' script'}${state}`}
              aria-hidden={i !== now}
            >
              {text}
            </p>
          );
        })}
        <p className={`quote top${quoteAt(t) ? ' show' : ''}`}>
          Love has no language,
          <br />
          yet every language knows how to say it.
        </p>

        <div className="stats">
          <div>
            <b>{fmt(woven)}</b>
            <span>phrases woven</span>
          </div>
          <div>
            <b className="small">{langsShown}</b>
            <span>languages</span>
          </div>
        </div>

        <div className="progress">
          <div className="bar"><i style={{ width: `${(t / END) * 100}%` }} /></div>
          <span>{mmss(t)}</span>
        </div>

        <button className="sound" onClick={toggleSound} aria-label={sound ? 'mute' : 'play sound'}>
          {sound ? (
            <svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4z" /><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" strokeWidth="1.8" /></svg>
          ) : (
            <svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4z" /><path d="M16.5 9.5l5 5m0-5l-5 5" fill="none" strokeWidth="1.8" /></svg>
          )}
        </button>
      </section>

      {gate && (
        <button className="gate" onClick={begin} autoFocus>
          <span>♪ tap anywhere to begin</span>
        </button>
      )}

      <aside className="side">
        <h1>
          {fmt(total)} ways to say <em>“i love you”</em>
        </h1>
        <p className="sub">one blush rose, then a bouquet · {PHRASES.length} languages · pure code</p>

        <div className="term">
          <div className="term-head">
            <span>~/rose $ npm run bloom</span>
            <span className={t >= END ? 'run done' : 'run'}>● {t >= END ? 'bloomed' : 'running'}</span>
          </div>
          <div className="term-body">
            {visible.map((l, i) => (
              <div key={`${l.t}-${i}`} className={`ln ${l.kind}`}>
                {l.kind === 'add' && <span className="plus">+ </span>}
                {l.kind === 'phase' && <span className="tag">{l.tag} </span>}
                <span className="a">{l.a}</span>
                {l.b && (
                  <>
                    {' '}
                    <span className={l.kind === 'sys' ? 'okk' : 'b'} dir={l.rtl ? 'rtl' : undefined}>{l.b}</span>
                  </>
                )}
              </div>
            ))}
            <div className="ln cursor">›<i /></div>
          </div>
        </div>

        <nav className="chips" aria-label="chapters">
          {PHASES.map((p) => (
            <button key={p.id} className={phase === p.id ? 'chip on' : 'chip'} onClick={() => seek(p.start)}>
              {p.id}
            </button>
          ))}
        </nav>

        <button className="replay" onClick={replay}>↺ replay</button>
        {sound && source && (
          <p className="now-playing">
            {source === 'song' ? '♪ now playing · Love Me — JMSN' : '♪ soft pad · add public/music/love-me.mp3 for the song'}
          </p>
        )}
        <p className="hint">{t >= END ? 'drag to turn the bouquet · scroll to zoom' : 'tap a chapter to jump'}</p>
        <p className="links">
          <a href="https://github.com/Hitman1717" target="_blank" rel="noreferrer">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" /></svg>
            Hitman1717
          </a>
          <a href="https://github.com/Hitman1717/love_me_jmsn" target="_blank" rel="noreferrer">love_me_jmsn ↗</a>
        </p>
      </aside>
    </main>
  );
}
