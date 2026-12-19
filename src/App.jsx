import { useEffect, useMemo, useRef, useState } from 'react';
import { PHRASES } from './rose/phrases';
import { createEngine } from './rose/engine';
import { PHASES, END, QUOTE_AT, phaseAt, readAt, buildScript, uniformsAt } from './rose/timeline';
import { createSoundtrack } from './song';

const fmt = (n) => n.toLocaleString('en-US');
const mmss = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export default function App() {
  const canvasRef = useRef(null);
  const engineRef = useRef(null);
  const padRef = useRef(null);
  const timeRef = useRef(0);
  const [t, setT] = useState(0);
  const [counts, setCounts] = useState(null);
  const [sound, setSound] = useState(false);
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
      frozen: params.has('freeze'),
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

  useEffect(() => () => padRef.current?.close(), []);

  const script = useMemo(() => (counts ? buildScript(PHRASES, counts) : []), [counts]);
  const visible = script.filter((l) => l.t <= t).slice(-9);

  const phase = phaseAt(t);
  const read = readAt(t);
  const readPhrase = read && PHRASES.find((p) => p.lang === read.lang);

  // counters
  const u = uniformsAt(t, []);
  const woven = counts ? Math.round(counts.petalCount * u.gather + counts.stemCount * u.stem) : 0;
  const langsShown = Math.min(PHRASES.length, script.filter((l) => l.kind === 'add' && l.t <= t).length);
  const total = counts?.count ?? 0;

  const seek = (s) => {
    engineRef.current?.seek(s);
    padRef.current?.seek(s);
  };
  const replay = () => seek(0);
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

        <nav className="chips" aria-label="chapters">
          {PHASES.map((p) => (
            <button key={p.id} className={phase === p.id ? 'chip on' : 'chip'} onClick={() => seek(p.start)}>
              {p.id}
            </button>
          ))}
        </nav>

        {read && (
          <div className="card" key={read.lang}>
            <div className="card-k">read · {String(read.slot + 1).padStart(2, '0')}</div>
            <div className="card-lang">{read.lang}</div>
            <div className="card-phrase" dir={readPhrase.rtl ? 'rtl' : 'ltr'}>{readPhrase.text}</div>
            <div className="card-en">i love you</div>
          </div>
        )}

        <p className={t >= QUOTE_AT ? 'quote show' : 'quote'}>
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

      <aside className="side">
        <h1>
          {fmt(total)} ways to say <em>“i love you”</em>
        </h1>
        <p className="sub">one blush rose · {PHRASES.length} languages · pure code</p>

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

        <button className="replay" onClick={replay}>↺ replay</button>
        {sound && (
          <p className="now-playing">
            {source === 'song' ? '♪ now playing · Love Me — JMSN' : '♪ soft pad · add public/music/love-me.mp3 for the song'}
          </p>
        )}
        <p className="hint">{t >= END ? 'drag to turn the rose · scroll to zoom' : 'tap a chapter to jump'}</p>
      </aside>
    </main>
  );
}
