# Tekstikaveri

A browser extension for Firefox (121+) and Chrome/Edge/Brave that recolours subtitles word by word, based on each word's status in your Anki deck. It currently works on **Yle Areena**; other sites can be added later.

| Status | Default colour | Meaning |
|---|---|---|
| Not in deck | grey `#9aa0a6` | no card for this word |
| New | white `#ffffff` | card exists, never studied |
| Young / learning | amber `#ffd166` | studied, interval < 21 days (incl. learning/relearning) |
| Mature | green `#6ee7a8` | review interval ≥ 21 days |

All colours, and the mature threshold, are configurable. There's also a "same colour for young and mature" switch. Hover a word to see the Anki headword it matched, its meaning, and the grammatical form used in the subtitle. For example, *kaupassa* shows **kauppa** · *inessive (in)*, and *puhuivat* shows **puhua** · *past · 3rd person plural (he)*. Forms cover noun cases (singular and plural), verb person/tense/mood, the passive, participles, infinitives, possessive suffixes and clitics like *-kin* and *-ko*. When an ending can be read more than one way, the most likely reading is shown.

## Setup

1. **AnkiConnect**: in Anki, go to *Tools → Add-ons → Get Add-ons…*, enter `2055492159`, then restart Anki. Keep Anki open while you watch.
2. **Load the extension**: on this GitHub page click **Code → Download ZIP** and unzip it. Then:
   - **Firefox:** open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…** and select `manifest.json` in this folder. A temporary add-on is removed when Firefox closes; see *Keeping it installed in Firefox* below.
   - **Chrome / Edge / Brave:** open `chrome://extensions` (or `edge://extensions`), turn on **Developer mode**, click **Load unpacked** and select the folder containing `manifest.json` (the unzipped download of this repository).
3. The settings page opens automatically. If it shows a red **Allow access** bar (Firefox may install it without site access), click it and accept. Then click **Connect & load decks**. The first time, Anki shows a dialog asking whether to allow the extension; click **Yes**.
4. Tick your Finnish deck(s) and check the **word field** name (the field holding the Finnish word, e.g. `Front`). The page lists the fields it found in those decks.
5. Click **Save & sync from Anki**, then open any Areena video with Finnish subtitles turned on.

The word list re-syncs every 15 minutes and whenever you open Areena (if it's over 5 minutes old). You can also use **Sync from Anki** in the toolbar popup. If Anki is closed, the last synced list is used.

### Keeping it installed in Firefox

Regular Firefox only keeps add-ons signed by Mozilla. To keep this one across restarts:

- **Sign it yourself (free):** create an account at addons.mozilla.org, zip the *contents* of this folder (so `manifest.json` is at the top of the zip), and submit it under *Submit a New Add-on → On your own*. That's an unlisted add-on: it's signed automatically, usually within minutes, and not published. Install the `.xpi` you get back. If you change the extension's code, bump `version` in `manifest.json` before submitting again.
- **Or use Firefox Developer Edition / Nightly:** set `xpinstall.signatures.required` to `false` in `about:config`, then install the zip from `about:addons` → gear icon → *Install Add-on From File…*.

## How word matching works

Finnish inflects heavily, so exact matching would leave most words grey. The extension:

- cleans each card's word field (strips HTML, sound tags and `(notes)`, and splits `talo, koti` into separate words; multi-word phrases are skipped),
- matches inflected subtitle words back to base forms using a rule-based stemmer with consonant gradation: *talossa → talo*, *kaupassa → kauppa*, *tiedän → tietää*, *otin → ottaa*, *naisia → nainen*, *pöydällä → pöytä*,
- uses a small table for irregular common words (*oli → olla*, *minulle → minä*, *teki → tehdä*),
- splits compounds when both halves are in your deck, showing the less-known status (*kirjakaupassa → kirja + kauppa*),
- leaves capitalised mid-sentence words (names) uncoloured. This can be turned off.

It's a heuristic, not a full morphological analyser like Voikko. It deliberately leaves a word grey rather than guess, so a few known words will show as grey. The hover tooltip shows which headword a word matched to.

If a note has several cards (e.g. both directions), the word gets its most advanced card's status.

## Troubleshooting

- **"Could not reach AnkiConnect"**: Anki isn't open, or AnkiConnect isn't installed or is on a different port.
- **"Anki denied access"**: either click Yes in Anki's dialog, or in *Tools → Add-ons → AnkiConnect → Config* add the extension's origin to `webCorsOriginList`. In Chrome that's `"chrome-extension://<id>"`, with the id shown on `chrome://extensions`. In Firefox it's `"moz-extension://<Internal UUID>"`, with the UUID shown in `about:debugging`. The Firefox UUID changes each time a temporary add-on is reloaded, so clicking Yes in Anki's dialog is easier.
- **Firefox: nothing happens on Areena**: open the extension's settings. If the red **Allow access** bar is showing, click it. Or go to `about:addons` → the extension → *Permissions* and allow both sites.
- **Nothing is coloured**: check that subtitles are switched on in the player and the popup shows a word count. Areena renders subtitles as `[data-testid="subtitle-row"]` elements; if Yle changes its player, update `ROW_SEL` in `content.js`.

## Files

- `manifest.json`: extension manifest (MV3)
- `background.js`: AnkiConnect client; builds the word → status index
- `content.js` / `content.css`: recolour subtitles on areena.yle.fi, tooltip, optional pause-on-hover
- `lib/fi-match.js`: Finnish tokenising and matching (no browser APIs, so it's testable)
- `lib/settings.js`: defaults and storage helpers
- `options.*`, `popup.*`, `ui.css`: settings page and toolbar popup
- `lib/fi-forms.js`: turns the matched ending into a grammar label for the tooltip
- `test/fi-match.test.js`, `test/fi-forms.test.js`: tests (`node test/fi-match.test.js`, `node test/fi-forms.test.js`)
