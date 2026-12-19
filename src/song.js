import { createPad } from './audio';
import { SONG_OFFSET } from './rose/timeline';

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
  let closed = false;
  let synced = false; // false until the song has jumped to the animation's position
  let fadeId = 0;

  const fadeTo = (target, ms = 1200) => {
    cancelAnimationFrame(fadeId);
    const from = audio.volume;
    const start = performance.now();
    const step = (now) => {
      const k = Math.min(1, Math.max(0, (now - start) / ms)); // a frame's timestamp can precede start
      audio.volume = from + (target - from) * k;
      if (k < 1) fadeId = requestAnimationFrame(step);
      else if (target === 0) audio.pause();
    };
    fadeId = requestAnimationFrame(step);
  };

  return {
    /**
     * Returns { on, source } where source is 'song' or 'pad', or { blocked: true } when the
     * browser won't allow sound until the visitor interacts with the page.
     * getTime gives the animation time, so the song joins in sync with the rose.
     */
    async toggle(getTime) {
      on = !on;
      if (!usePad) {
        if (on) {
          try {
            synced = false;
            await audio.play();
            if (!on || closed) return { on: false, source: null };
            audio.currentTime = SONG_OFFSET + getTime();
            synced = true;
            fadeTo(0.85);
            return { on, source: 'song' };
          } catch (err) {
            if (!on || closed) return { on: false, source: null }; // muted or closed while loading
            if (err.name === 'NotAllowedError' || navigator.userActivation?.hasBeenActive === false) {
              on = false;
              return { on, source: null, blocked: true };
            }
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
    seek(t) {
      if (!usePad) audio.currentTime = SONG_OFFSET + t;
    },
    /** Song position on the animation timeline, or null when it isn't driving. */
    time() {
      if (!on || !synced || usePad || audio.paused || audio.seeking) return null;
      return audio.currentTime - SONG_OFFSET;
    },
    close() {
      closed = true;
      cancelAnimationFrame(fadeId);
      audio.pause();
      audio.src = '';
      pad?.close();
    },
  };
}
