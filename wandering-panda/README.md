# Wandering Panda

Practical mainland Mandarin for travel, published at `/wandering-panda/`.

The root page is a stylized map of China with five stops:

1. **北京 Beijing** — airport, immigration, and hotel
2. **上海 Shanghai** — Didi, metro, and WeChat / Alipay
3. **成都 Chengdu** — ordering food and reading menus
4. **西安 Xi'an** — shopping, bargaining, and directions
5. **高铁与亲友 High-Speed Rail & Family** — stations, tickets, and chatting with relatives

Each stop has three tabs:

- **认字 Recognize** — Simplified characters only on the front. Peek shows pinyin, English, a short breakdown, and Hear. A cold **✓ Got it** counts once per local calendar day; three separate days master the word.
- **阅读 Read** — short real-world snippets. Tap a word for pinyin, English, audio, and **+ Weak Words**.
- **听力 Listen** — blind-first clips at 1.0× or 0.8×, then a gist check and transcript.

**Weak Words** on the map collects missed, shaky, and tapped-while-reading words.

Progress stays on this device in `wp_progress_v1`. Optional sync uses `https://read.sneezypenguin.com/api/wp/` after sign-in. The game still works offline.

Core rules live in `wp_core.js` (also used by the Node tests). There is no reset button.

## Tests

From the repo root:

```bash
node --test wandering-panda/tests/*.test.js
```
