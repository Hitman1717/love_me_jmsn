# ILU

A blush pink rose woven from 21,150 "I love you" phrases in 142 languages. Built with React and three.js.

The rose grows in five chapters (bud, stem, bloom, read and love). The words drift in and weave the bud, stem and leaves. The petals then open, and the camera stops to read a few languages. The last chapter ends on the full rose and a quote.

## Run it

```
npm install
npm run dev
```

## Music

The speaker button plays `public/music/love-me.mp3` if it exists. The song isn't included in this repo, so add your own copy there. Without it, the button plays a soft ambient tune generated in code.

## Where things live

- `src/rose/phrases.js`: the languages and phrases
- `src/rose/geometry.js`: the rose shape and colours
- `src/rose/timeline.js`: chapter timing and camera path
- `src/App.jsx`: page layout and UI

Add `?t=20` to the URL to start at 20 seconds.
