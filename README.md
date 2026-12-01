# Rangla

A colourful card game for friends. Match by colour or number, empty your hand first.

No ads, no accounts, no tracking. Play solo against bots, or make a room and send friends a code · games run directly between your devices, peer to peer.

**Play in your browser:** https://paraminder-dhiman.github.io/rangla/

## What's in it

- Solo games against 1 to 9 bots, easy to hard
- Rooms for up to 10 players with a 6-letter code or a link · empty seats can be bots, and a bot takes over if someone drops
- House rules · stacking, draw until you can play, 7 swaps and 0 passes, jump-in, challenging a +4, turn timers, points mode
- Light and dark themes, a lo-fi café soundtrack, keyboard shortcuts on PC
- Installable from the browser, plus Android and iPhone apps

## How rooms work

The person who creates a room runs the game on their device. Everyone else connects straight to them over WebRTC. To find each other, devices use free public Nostr relays through [Trystero](https://github.com/dmotz/trystero) · the relays only introduce the devices, and the game itself goes directly between them. There is no Rangla server.

## Building it yourself

You need Node.js 24 or newer.

```bash
npm install
npm run dev       # play at http://localhost:5173 · also on your phone over Wi-Fi
npm test          # rules engine, bots and rooms
npm run build     # the website, in dist/
```

The Android and iPhone apps wrap the same build with [Capacitor](https://capacitorjs.com).

```bash
npm run app:sync              # build, then copy into android/ and ios/
npx cap open android          # opens Android Studio
```

Every push to `main` also builds everything on GitHub Actions: the website, a test APK for Android and an unsigned iPhone app (sign it with Sideloadly or AltStore).

## Support

Rangla is free and always will be. If you enjoy it, you can [sponsor it on GitHub](https://github.com/sponsors/paraminder-dhiman).

## Licence

Code: [Apache 2.0](LICENSE). The name and logo: see [TRADEMARKS.md](TRADEMARKS.md). Third-party notices: [NOTICE](NOTICE).
