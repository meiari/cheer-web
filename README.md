# Cheer

A small, tap-to-play encouragement web app built with vanilla JavaScript and the
Web Audio API. Cheer pairs short audio clips with Japanese captions and three
quiet visual themes.

**Status: experimental personal project.** This source edition includes
synthesized demo tones and sample captions. The tones are not spoken voices.
The [public Cheer site](https://cheer.meiari.com/) uses generated voice
recordings, which are excluded from this source release.

## Why I built it

Cheer explores how a simple interaction can feel responsive and gentle:
tap anywhere in the main area, receive a short message, and switch the mood
without leaving the page. The implementation also serves as a reusable example
of short-clip playback, asynchronous request cancellation, and caption timing
without an application framework or backend.

## Features

- **Tap, click, or use the keyboard.** The main area supports Enter and Space.
- **Three visual themes:** breathing light and ripples (`iki`), a
  letter reveal (`tegami`), and drifting firefly-like particles (`hotaru`).
- **Web Audio playback:** a new tap fades out the previous clip over 150 ms;
  stale asynchronous playback requests do not replace the latest caption.
- **Per-genre shuffle history:** clips are drawn without repetition until a
  cycle completes. With more than one clip, the cycle boundary avoids an
  immediate repeat.
- **Small prefetch and cache:** two upcoming clips are queued, with at most
  eight cached entries across genres.
- **Persistent theme selection:** URL parameter, then `localStorage`, then the
  default theme. Playback history stays in memory and resets on reload.
- **Reduced-motion styling** and layouts that use dynamic viewport height
  and device safe-area insets.

The sample manifest contains four short tones for each of three genre labels:
癒し系 (gentle), クール (cool), and アニメ (anime). These are demonstration categories;
no voice model or speech-generation API is used by this source edition.

## Run locally

You need Python 3 for a local static server. No package installation or build
step is required.

From the repository directory:

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [http://127.0.0.1:8000/](http://127.0.0.1:8000/) in a browser with Web Audio
support. Start with a low device volume: the included samples are short tones.
The app loads its manifest with `fetch()`, so opening `index.html` directly with
`file://` is not supported.

Assets currently use paths beginning with `/`. Serve the project at the origin
root; hosting it under a subdirectory needs corresponding path changes.

## Use it

1. Tap the main area to play a tone and display its matching sample caption.
2. Choose a genre at the top. The next tap uses that genre.
3. Use the three color dots at the bottom to change the theme without losing
   playback history.
4. To open a specific theme, add `?theme=tegami` or `?theme=hotaru` to the URL.

The interface and captions are in Japanese; this README describes the
implementation in English.

## Add your own audio

Replace or extend `assets/audio/manifest.json` and put cleared recordings in
the matching genre directory:

```json
{
  "iyashi": {
    "label": "癒し系",
    "items": [
      {
        "file": "my-recording.mp3",
        "text": "ひと息ついて、\nゆっくりいこう"
      }
    ]
  }
}
```

Each item resolves to `/assets/audio/<genre>/<file>`. Use a plain, unique
filename without slashes or `..`. MP3 and WAV support depends on the browser's
audio decoder. A few seconds per clip is the intended use case.

Use explicit `\n` line breaks for captions. The display helper removes a
Japanese comma or full stop immediately before an explicit break, while
preserving the source text. Keeping each line within 13 full-width characters
helps the narrow letter layout; this is a layout guideline, not a guarantee
for every device and font.

Only add audio, scripts, and voices that you have permission to distribute.
Record the relevant terms and attribution. See [Asset licenses](ASSET_LICENSES.md).

### Regenerate the included samples

```bash
python3 scripts/generate_dummy_audio.py
```

This regenerates the 12 procedural WAV tones and replaces
`assets/audio/manifest.json` with the sample manifest. Back up a customized
manifest before running it. The generator uses Python's standard library and
does not call a service.

## Project structure

| Path | Purpose |
| --- | --- |
| `index.html` | Single-page interface |
| `app/` | Theme effects and floating particles |
| `shared/audio-engine.js` | Web Audio playback, shuffle history, prefetch, and cancellation |
| `shared/app-core.js` | Manifest loading, genre selection, and tap/keyboard handling |
| `shared/ui-glue.js` | UI bindings and caption updates |
| `shared/caption-text.js` | Caption formatting |
| `shared/theme.js`, `shared/*.css` | Theme selection, colors, and common layout |
| `assets/audio/` | CC0 sample captions and procedural tones |
| `scripts/` | Sample generator and Node.js regression tests |

Colors are CSS variables in `shared/themes.css`; visual effects live in
`app/style.css`. The audio engine does not depend on those styles.

## Tests

Node.js 22 or newer is recommended for the built-in test runner and native
JavaScript module support. Run:

```bash
node --test scripts/test-*.mjs
```

All **46 tests passed** on Node.js 24.22.3. The suite covers caption formatting,
sample-file consistency, stale request completion, rapid tapping, genre
separation, shuffle cycles, prefetch/cache bounds, fade scheduling, and selected
CSS rules. It reads the actual sample bytes with mocked DOM, transport, and Web
Audio APIs.

A smoke check in Chrome for Testing 153 on Linux exercised Enter-key playback
and captions, all three genre selections, theme switching, and theme persistence
after reload. The browser ran with muted audio.

## Data and network behavior

The app fetches its manifest and audio from the same origin. It has no backend,
accounts, analytics code, third-party scripts, or remote font imports.
Only the selected theme is written to `localStorage`. Played-clip history
stays in memory. A static hosting provider may keep its own HTTP access logs.

## Known limitations

- The included audio is a functional tone sample set, not the hosted voice
  collection.
- Real-device Safari/iOS playback, interruption behavior, and audible output
  have not been verified for this source release. Autoplay restrictions and
  device settings can affect playback.
- Initial playback can wait for network fetch, audio-context startup, or decoding.
  Prefetching does not guarantee immediate playback.
- Changing genre alone does not cancel an already pending play request from the
  previous genre. A subsequent tap supersedes it.
- The eight-entry cache limit is a count limit, not a fixed memory budget.
  Long recordings can use substantially more memory.
- This is a small prototype, without a full accessibility or cross-browser audit.

## License

Original source code and documentation are available under the
[MIT License](LICENSE). Included procedural tones and sample captions are
[CC0 1.0](licenses/CC0-1.0.txt). See [ASSET_LICENSES.md](ASSET_LICENSES.md) for
scope and provenance.

Voice recordings and scripts used by a hosted version are outside this
repository's licenses and are not included.
