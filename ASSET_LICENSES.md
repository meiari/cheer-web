# Asset licenses and provenance

The repository separates its software license from its sample media license.

| Material | License / treatment | Provenance |
| --- | --- | --- |
| HTML, JavaScript, CSS, Python, tests, and documentation | MIT; see [LICENSE](LICENSE) | Original Cheer project code |
| `assets/audio/*/sample-*.wav` | CC0 1.0 Universal | Deterministic sine-wave tones produced by `scripts/generate_dummy_audio.py`; no voice model, performer, recording, or external sample is used |
| Sample captions in `assets/audio/manifest.json` and the generator's `GENRES` list | CC0 1.0 Universal | Short demo captions written for this source edition |
| System font names in CSS | Font files are not distributed | The browser selects fonts already installed on the reader's device; there is no web-font download |

The sample WAV files and sample caption text are dedicated to the public domain
under [CC0 1.0 Universal](licenses/CC0-1.0.txt), to the extent permitted by law.
The Python generator itself remains MIT-licensed software. License identifiers
are `MIT` for the software and `CC0-1.0` for these sample assets.

The hosted project's generated voice recordings, voice-pack scripts, and original
voice-generation inputs are not included. No license for those materials is
granted by this repository. In particular, the MIT software license does not
grant permission to download or redistribute voices from a hosted site.

Before adding your own recordings, check the provider's terms applicable at the
time of generation, the account or plan used, any voice or performer consent,
and permissions for the script. Add the applicable license and attribution
beside the assets; do not assume that permission to play a recording on a site
also permits distribution of its source files.

There are no bundled third-party libraries, external images, videos, fonts, or
datasets in this source edition.

License references:

- [MIT License — Open Source Initiative](https://opensource.org/license/mit)
- [CC0 1.0 Universal — Creative Commons](https://creativecommons.org/publicdomain/zero/1.0/)
