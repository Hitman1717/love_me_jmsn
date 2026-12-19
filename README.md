# ILU

A blush pink rose (dark pink rims fading to white, then light yellow) woven from over 8,800 "I love you" phrases in 142 languages. Built with React and three.js.

The rose grows in six chapters (bud, stem, bloom, read, love and bouquet). The words drift in and weave the bud, stem and leaves. The petals then open, and the camera stops to read a few languages. The love chapter shows the full rose and a quote. Then 16 more roses weave in and open on the next "love me"s, and paper and a ribbon wrap them into a bouquet of over 96,000 phrases.

Telugu, Hindi, Punjabi, French and Spanish appear most often and are lit in gold. Change `READ_LANGS` in `src/rose/phrases.js` to pick other favourites.

## Run it

```
npm install
npm run dev
```

## Music

Sound is on from the start (the speaker button mutes it). Browsers that block autoplay get a "tap anywhere to begin" screen first. The music is `public/music/love-me.mp3` if it exists. The song isn't included in this repo, so add your own copy there. The song drives the animation: it starts at 1:37 so the chorus "love me" lands on the bloom, and each "love me" after it opens the petals further. The times are in `LOVE_ME_IN_SONG` in `src/rose/timeline.js`; they need changing if your copy is a different edit. Without it, you get a soft ambient tune generated in code.

## Where things live

- `src/rose/phrases.js`: the languages and phrases
- `src/rose/geometry.js`: the rose shape and colours
- `src/rose/bouquet.js`: where the other roses stand, plus the paper and ribbon
- `src/rose/timeline.js`: chapter timing and camera path
- `src/App.jsx`: page layout and UI

Add `?t=20` to the URL to start at 20 seconds.
