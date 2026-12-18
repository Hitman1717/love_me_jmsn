import { createPad } from './audio';

// Put your own copy of the song here: public/music/love-me.mp3
export const SONG_URL = '/music/love-me.mp3';

/**
 * Plays the song file if it exists; otherwise falls back to the generated pad.
 * Fades in/out so toggling never clicks.
 */
export function createSoundtrack() {
  const audio = new Audio(SONG_URL);
  audio.loop = true;
  audio.preload = 'auto';
  audio.volume = 0;

  let usePad = false;
  let pad = null;
  let on = false;
  let fadeId = 0;

  const fadeTo = (target, ms = 1200) => {
    cancelAnimationFrame(fadeId);
    const from = audio.volume;
    const start = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - start) / ms);
      audio.volume = from + (target - from) * k;
      if (k < 1) fadeId = requestAnimationFrame(step);
      else if (target === 0) audio.pause();
    };
    fadeId = requestAnimationFrame(step);
  };

  return {
    /** Returns { on, source } where source is 'song' or 'pad'. */
    async toggle() {
      on = !on;
      if (!usePad) {
        if (on) {
          try {
            await audio.play();
            fadeTo(0.85);
            return { on, source: 'song' };
          } catch {
            usePad = true; // file missing or unplayable
          }
        } else {
          fadeTo(0);
          return { on, source: 'song' };
        }
      }
      if (!pad) pad = createPad();
      await pad.toggle();
      return { on, source: 'pad' };
    },
    restart() {
      if (!usePad) audio.currentTime = 0;
    },
    close() {
      cancelAnimationFrame(fadeId);
      audio.pause();
      audio.src = '';
      pad?.close();
    },
  };
}
