# Knowledge packs

Guides and protocols come in **packs**: folders of plain files that anyone can read, write, review and share. A pack is either private (yours, on your device) or shareable (for the community collection).

The Knowledge app starts empty. Medical starts with two packs that come with Bothy, `saa-bpr-2025` (98 emergency protocols, edited from the SAA and BPR 2025) and `bothy-medications` (the medication library); the installer adds them to `knowledge/packs/` on the first install, and an update never puts back one you deleted or overwrites one you edited. Their sources are in `content/packs/` in the repo.

## A Knowledge pack

```
my-pack/
  pack.json                        id, title, version, licence, authors, private or shareable
  sources.json                     the books and websites the guides cite
  _files/                          PDFs of those books, each with its .json (who made it, where from, licence)
  water/                           one folder per category
    category.json                  name, icon, intro, sections, and the order of the guides
    lexicon.json                   glossary entries
    references.json                reference blocks: tables, cards, calculators
    _images/                       pictures the category itself shows (visual guides, knot atlas, species),
                                   each with its .json like a guide's pictures
    boil-water/                    one folder per guide
      guide.json                   structure: section, risk, figure files, source pages
      guide.en.md                  all English text
      guide.de.md                  German text (optional; older packs)
      images/boil.svg              a picture
      images/boil.json             who made it, where it comes from, its licence
```

Folder names are the ids: lowercase letters, digits and hyphens. `_images` starts with an underscore so it can never clash with a guide.

### Shelves, sections and pages of your own

A pack can add to the built-in shelves, or bring its own shelves. All of it lives in `category.json`:

- **A custom shelf:** a category with `"title"`, `"icon"`, `"group"` (one of the built-in groups) and `"custom": true`.
- **A custom section:** an entry in `"sections"` with a `"title"` (and `"custom": true`), on any shelf.
- **Pages:** `"pages"` lists free pages, each shown as an extra tab on the shelf: `{"id", "title", "blocks": [...]}`, where a block is `{"type": "heading" | "text", "text": {"en", "de"}}` or `{"type": "image", "src": "/_images/<shelf>/<file>", "alt": {...}}`. The pictures are in the shelf's `_images/`, each with its `.json`.

When two packs share a shelf, Knowledge shows the guides, sections, pages and list entries of both; for each text, the first pack that fills it in wins (your own packs come first).

### A guide's text

Each language has its own file. The header holds the short fields; the rest is ordinary Markdown with fixed section names, so it reads well on GitHub and in any editor.

```markdown
---
title: Boil water
summary: Kill germs by boiling.
outcome: Water that is safe from germs.
time: 15 min
level: Beginner
keywords: boil | germs
---

> **Warning: Not for chemicals**
> Boiling doesn't remove fuel, salts or toxic chemicals.

## Figures

1. ![A pot of water at a rolling boil](images/boil.svg)
   - Bring the water to a rolling boil
   - Let it cool, covered

## You need

- A pot with a lid

## Steps

1. **Heat** Bring the water to a rolling boil for one minute.
2. **Cool** Let it cool, covered.

## Check

- Large bubbles keep rising.

## Common mistakes

- Stopping before a rolling boil.

## Notes

1. **At altitude** Above 2,000 m, boil for three minutes.

## Source notes

1. Boiling times at altitude.
```

A step's text, a section's text and the warning may have several lines: each following line is indented by three spaces under its item (`> ` lines for the warning). Every other text is one line.

A guide has only the fields it uses: leave a section out and the page doesn't show it. **Notes** holds the guide's custom sections, each with a heading and a text. Their look is in `guide.json` under `"notes"`: `icon` (one of the Knowledge icons), `color` (teal, green, blue, violet, amber, red, grey) and `style` (`text`, `list`: one bullet per line, `numbered`: one numbered item per line).

The page is a grid of modules after the title card: pictures, "you need", warning, steps, custom sections (one module each), checks, common mistakes and sources. `guide.json` may hold their order and width as `"layout": [{"module": "warning", "wide": false}, {"module": "note", "wide": true}, ...]` (modules: `figures`, `technical`, `tools`, `warning`, `steps`, `note`, `checks`, `mistakes`, `sources`; the n-th `note` is the n-th custom section). Pictures, you need, steps, checks and common mistakes may be listed more than once: the guide still keeps one list of each, and each such module shows the next `count` items of it (the last one shows the rest), under its own `"title": {"en", "de"}` if it has one. A pictures module with `"look": "album"` is an **album**: its pictures are in one row to slide through, and each opens large (`{"module": "figures", "wide": true, "count": 8, "look": "album", "title": {"en": "The tour", "de": "Die Tour"}}`). They are in the guide's one list of pictures like any other, so a Bothy before 0.1.11 shows them as ordinary pictures. Without a layout the page uses the classic order; a module the guide has but the layout doesn't list goes at the end.

### Entries: kinds and the modules beyond how-tos

A guide is an **entry**, and an entry can be any kind of knowledge, not only instructions. `guide.json` may name its
**kind**: `"kind": "explainer"` (how and why something works), `"profile"` (one thing: a plant, an animal, a knot, a
device) or `"reference"` (numbers, codes, tables to look up). An entry without a kind is a **how-to**, as every
older guide is. The kind is a label and where a new entry starts; any entry may hold any module. (Entries made with
an early 0.1.2-dev may name `"comparison"` or `"report"`; they read as a reference card and an explainer.)

Five sections hold the modules beyond how-tos. Their Markdown:

```markdown
## Quick facts

- **Season:** June–October
- **Edible:** Yes, cooked

## Key facts

1. **Identification**
   - **Cap:** 3–10 cm, egg-yellow
   - **Underside:** forked ridges

## Tables

1. **Look-alikes**
   | Species | Underside |
   | --- | --- |
   | False chanterelle | True gills \| thin |

## Callouts

1. **Never eat on one feature** Check every feature.
   If in doubt, leave it.

## See also

1. **Related**
   - False chanterelle
   - QR codes in Tools
```

- **Quick facts** are shown on the title card, as label and value. A label is one line without `**`; an empty value is
  written as `- **Label:**`.
- **Key facts**, **Tables**, **Callouts** and **See also** may each hold several modules (numbered); the n-th module of
  a kind in `"layout"` (`factsheet`, `table`, `callout`, `links`) shows the n-th of them. An empty heading is `****`,
  and the page then shows the usual one.
- A table has 1–8 columns and up to 60 rows, each with a cell per column; a `|` in a cell is written `\|`.
- A callout's kind is in `guide.json`, `"callouts": [{"type": "danger"}]`: `info`, `tip`, `caution` or `danger`.
  Its text may have several lines, like a step's.
- A link's target is in `guide.json`, `"links": [{"items": [{"to": "guide:mushrooms/false-chanterelle"}, ...]}]`:
  another entry (`guide:<shelf>/<entry>`), a page of the Bothy (`/tools/#qr`) or a website (`https://…`). The
  Markdown holds the link's text; an empty one shows the entry's title.
- In a Text module (a custom section in the Text form) and in callouts, `### ` starts a sub-heading, `- ` a bullet,
  and `**bold**`, `*italic*` and `[text](link)` work inside a line.

Eight more sections are for profiles and comparisons. Their Markdown:

```markdown
## Questions

1. **Common questions**
   - **Can I eat it raw?** No. Cook it first.
     At least 15 minutes.

## Quotes

1. **Field guide, p. 112** Never eat a mushroom you can't name.

## Features

1. **Identification**
   - **Cap:** Egg-yellow, 3–10 cm

## Look-alikes

1. **Look-alikes**
   - **False chanterelle** True gills, thinner flesh.

## Season calendar

1. **Season**
   - **Fruiting:** Jun, Jul, Aug, Sep, Oct

## Comparisons

1. **Which filter?**
   - **Pump filter**
     - **What it is:** A hand pump with a ceramic cartridge
     - **Good for:** Groups
     - **Downsides:** Heavy
     - **Choose it when:** Base camp

## Video and audio

1. **Clips**
   - Cleaning chanterelles

## Places

1. **Where I found them**
   - **Beech wood** North slope
```

- **Questions** (Q&A): a question in bold, then its answer, with each following line indented five spaces. **Quotes**:
  the source (with its page) in bold, then the passage, like a callout.
- **Features** are written like key facts. **Look-alikes** are a name in bold and how to tell them apart, which may go
  on over indented lines. A feature or a look-alike may show one of the entry's own pictures (with that picture's
  licence): `guide.json` names it, `"features": [{"rows": [{"picture": "images/cap.webp"}, {}]}]`, and the same under
  `"lookalikes": [{"items": [...]}]`.
- A **season calendar**'s months are in `guide.json`, `"seasons": [{"rows": [{"months": [6, 7, 8, 9, 10]}]}]` (1 is
  January, in order, each once); the Markdown lists them by name for reading.
- A **comparison** has 1 to 4 options, each with its four fields in this order: what it is, good for, downsides, choose
  it when. The labels are for reading; an empty field is written as its label alone.
- A clip of **Video and audio** is a file of the shelf's media folder (Knowledge › the shelf › Media), named in
  `guide.json`, `"media": [{"items": [{"file": "Cleaning chanterelles.mp4"}]}]`; video (MP4, WebM, OGG, MOV, MKV) or
  audio (MP3, M4A, Opus, WAV, FLAC). The clip itself isn't in the pack: a Bothy that has a file of that name in the
  shelf's media folder plays it, others say it isn't there.
- A **place**'s coordinates are in `guide.json`, `"places": [{"items": [{"lat": 47.5123, "lon": 9.2501}]}]` (degrees,
  north and east positive); the Markdown has its name in bold and a note. **Open in Maps** opens Maps there.
- Each of these may be on the page several times; their modules in `"layout"` are `qa`, `quote`, `features`,
  `lookalike`, `season`, `comparison`, `media` and `place`.

Bothy 0.1.1 and older can't read kinds or these sections. A pack that uses them names the first Bothy that can:
`"minBothy": "0.1.2"` in `pack.json`, which Bothy's export and the community site add on their own, so older
Bothys list such a pack as needing a newer Bothy instead of failing on it.

German files (older packs) use the German section names: *Warnung*, *Abbildungen*, *Du brauchst*, *Schritte*, *Prüfen*, *Häufige Fehler*, *Notizen*, *Quellenhinweise*, *Weiterführend*; for the sections above *Kurzinfo*, *Steckbrief*, *Tabellen*,
*Hinweise*, *Siehe auch*, *Fragen*, *Zitate*, *Merkmale*, *Verwechslungen*, *Jahreskalender*, *Vergleiche*, *Video und Audio*, *Orte*. Lists are numbered in the same order in both languages, so the n-th step in German is the n-th step in English.

### Pictures

Every picture has a `.json` file next to it:

```json
{"author": "Jane Doe", "source": "Drawn for this guide", "licence": "CC BY-SA 4.0"}
```

Only pictures with an open licence (CC BY, CC BY-SA, CC0 or public domain) can go into a shareable pack. Crops from books and anything marked non-commercial, no-derivatives or unknown stay in private packs.

### Sources and their PDFs

`sources.json` lists books and documents under `"sources"` and websites under `"verificationSources"`. A book's PDF lives in the pack's `_files/` with a `.json` next to it like a picture's, and the source points at it with `"localPath": "/_files/<name>.pdf"` and its SHA-256. A guide cites a book in `sourceRefs` (`{"sourceId", "pages", "page"}`, the note in the Markdown) and a website in `externalRefs`. The same licence rule applies: a shareable pack carries only openly licensed PDFs; the others are left out and the source is still cited.

A Bothy keeps no active content in a PDF: when a pack is installed (from a pack file or the community collection) and when a PDF is added in the editor, every PDF is rewritten without scripts, automatic actions, attached files, media and links to programs or other files (`bothy_pdf_clean.py`, with python3-pikepdf; links to web pages stay). A PDF without any is kept byte for byte. A password-protected PDF, or one that can't be read, stops the import or the upload. The community site and the collection's checks use the same rules.

## A Medical pack

```
my-protocols/
  pack.json                        kind "medical"; protocols carry a review state
  docs.json                        the guideline documents the protocols cite
  visuals.json                     figures from those documents
  protocols/cpr/protocol.json      icon, category, severity, sources, figures
  protocols/cpr/protocol.en.md     title, summary, red flags, steps, things to avoid
  protocols/cpr/protocol.de.md
```

```markdown
---
title: Adult CPR
summary: Start chest compressions and get a defibrillator.
---

## Red flags

- Not breathing normally

## Steps

1. Call the emergency number.
2. Push hard and fast in the centre of the chest.

## Avoid

- Pausing compressions for long.
```

German section names: *Warnzeichen*, *Schritte*, *Vermeiden*. A protocol counts as medically reviewed only when a named, qualified reviewer signed it off; otherwise the app shows it as not reviewed.

A protocol may also have custom sections, under `## Notes` (*Notizen*), written like a guide's: `1. **Heading** text`, following lines indented by three spaces. Their look is in `protocol.json` under `"notes"`, as for a guide's: `icon`, `color` and `style` (`text`, `list`: one bullet per line, `numbered`, `table`: one row per line, cells split by `|`, the first line the header row). `"layout"` in `protocol.json` holds the order and width of the protocol's modules: `[{"module": "red" | "steps" | "avoid" | "note", "wide": false}, ...]`, the n-th `note` being the n-th custom section. Without a layout the page shows red flags, steps and things to avoid, then the custom sections.

A protocol's `category` is one of `survey` (primary survey, xABCDE), `resus`, `airway`, `medical`, `trauma`, `obstetric`, `skills`, `medication` and `basics`; the Medical page has a filter for each. A document in `docs.json` with a `"file"` that the pack carries in `_files/` opens from the pack, at the cited page.

## Writing protocols on the Medical page

The Medical page has its own edit mode, which works like the Knowledge one. **Edit** (beside the search field) turns it on; as for Knowledge, other devices need the Settings PIN.

- **New protocol** (in the bar, or **Write a new protocol** before the protocol cards): give it a title and a category. It goes into **My protocols**, made the first time, or another Medical pack of yours, and opens right away.
- A protocol opens in the Protocols tab, in place of the protocol cards (its address is `/medical/#/protocol/<id>`); the tabs and filters stay. **Back** and the browser's back button return to where it was opened from.
- In an open protocol, tap any text and type: title, summary, each red flag, step and thing to avoid, and the headings and texts of its custom sections. Lists have **Add an item**, ↑ ↓ and ✕. Bothy saves a moment after you stop typing.
- The protocol is built from **modules**, each with its own icon and colour: red flags, immediate priorities, cautions, and custom sections. **Add a module** (in the bar, and at the end of the protocol) opens the module palette: drag a module to where it should go, or tap it to add it at the end. A kind the protocol already has comes in again as a custom section that looks like it ("+ another"). For medication and procedure cards the palette also has ready-made modules: indications, contraindications, a dosage table, side effects and target values. **Own module** lets you pick a heading, an icon, a colour and a form: text, a bullet list, a numbered list (one line per item) or a table (one row per line, cells split by `|`, the first line the header). Each module has a small bar: ⠿ to drag it somewhere else (arrow keys work too), ◐ to change a custom module's look, ↔ / ½ for full or half width, ✕ to remove it.
- The bar also has **Undo**, **History** (every earlier version, with **Restore**), **Details** (category, short label, severity, for trained people only, review), **Delete protocol**, and **Mark as ready** / **Back to draft**. **Deleted protocols** (with no protocol open) brings deleted ones back.
- A protocol from a pack that can't be changed here (the community collection) has **Copy to My protocols**.

Changes show up straight away, without reloading the page.

## Writing entries on the Knowledge pages

A new install has every shelf (Water, Shelter, ...) with its sections, and no entries. You write them right on the Knowledge pages:

1. Tap **Edit** in the Knowledge bar. On the Bothy screen itself that's all; from a phone or laptop on the network, Bothy asks for the Settings PIN.
2. Tap **Write a new entry** at the top of the overview, or **New** in the bar at the bottom: choose what kind of entry it is, a shelf and a section, give it a title, and the new entry opens, laid out as readers will see it. On a shelf, every section card also has **+ Entry**, and a section page has **+ Add an entry here**.
   The kind decides what the entry starts with, nothing more: a **how-to** pictures, "you need", a warning and steps; an **explainer** a text, key facts, pictures and sources; a **profile** quick facts (season, where), key facts, pictures and a caution; a **reference card** a table and key facts. The kind shows on the entry and its card, and a section with several kinds can be filtered by kind.
3. Tap any text and type: title, summary, the warning, each step, each list item. There's no dialog; Bothy saves a moment after you stop typing (the bar shows **Saved**). Enter finishes a text, Shift+Enter starts a new line in a step, a section or the warning, Esc takes back what you typed. Lists and steps have **+ Add**, ↑ ↓ to move and ✕ to remove.
4. The page is built from **modules** you arrange yourself, each with its own icon and colour. A new guide starts with pictures, "you need", a warning and steps. **Add a module** (in the bar, and at the bottom of the page) opens the module palette: drag a module to where it should go on the page, or tap it to add it at the end. Pictures, "you need", steps, checks and common mistakes can be on the page as often as you like ("+ another" in the palette), each with its own items and, if you type one, its own heading; a second warning comes in as a custom module that looks the same. Sources gather in one module. **Own module** lets you pick a heading, an icon, a colour and a form: text, a bullet list or a numbered list (one line per item). Each module has a small bar: ⠿ to drag it somewhere else (arrow keys work too), ◐ to change a custom module's look, ↔ / ½ for full or half width, ✕ to remove it. The palette also adds the title card's small fields (outcome, time, level) and **quick facts** (a label and a value of your own, like "Season" or "Range"); their ✕ removes them. Readers see only the modules that have something in them.
   Beyond how-tos, the palette has **Text** (paragraphs with sub-headings, bullets, bold, italic and links), **Key facts** (label and value rows, like a fact sheet), **Table** (+ Add a row, + Add a column, ✕ on a column heading removes the column), **Callout** (good to know, tip, caution or danger; ◐ in its bar changes the kind) and **See also** (**+ Add a link** to another entry, a page of this Bothy such as `/tools/#qr`, or a website). Each can be on the page as often as you like.
   For profiles and comparisons there are also **Q&A** (+ Add a question), **Quote** (the passage and its source), **Features** and **Look-alikes** (the picture tool on a row picks one of the entry's pictures, so add pictures with the Pictures module first), **Season calendar** (tap a month to mark it), **Comparison** (two to four options side by side, each with what it is, good for, downsides and when to choose it), **Video or audio** (+ Add a clip picks a video or audio file from the shelf's Media tab, which now also takes MP3, M4A, Opus, WAV and FLAC) and **Place** (+ Add a place asks a name, the coordinates as latitude, longitude, and a note; readers get **Open in Maps**).
5. **Sources:** **+ Add a source** cites a book or document (with the pages and what it says about this guide) or a website. A book can come with its PDF: Bothy asks who made it, where it comes from and its licence, keeps it with the pack, and readers open it at the right page. A source the pack already has can be picked again.
6. **+ Add a picture**: tap it or drop a picture onto it. Bothy asks what it shows, who made it, where it comes from and its licence (remembered for the next one), and shrinks photos to 1600 px. Each picture can be replaced, labelled, moved or removed.
7. Every change is saved straight away, and the page shows it as readers will. **Undo** takes back the last change; the bar also has **Delete guide**.
8. **Draft or ready:** a new guide is a **draft**, and the Knowledge pages mark it so. When it's finished, tap **Mark as ready** in the bar (**Back to draft** undoes it). **Share** says when a guide you share is still a draft.
9. **Done** leaves edit mode.

**New** in the bar also makes:

- **a page**: a free tab next to Sections, Guides, Lexicon … (e.g. "Season calendar"), with headings, texts and pictures you can add, change, move and remove. The shelf page has **+ Page** next to its tabs for the same.

Shelves and sections are the same on every Bothy, so an entry written on one can be sent to the community collection and has its place on all the others. If none fits, pick the closest one, or suggest a new section with an entry on the community website. Until 0.1.18, Bothy could make its own shelves and sections: those stay, with their entries. Sections and shelves you made can still be renamed and deleted there (**Delete shelf** works once no guide or page is left on it), and every section can be described.

On any shelf, the "About this topic" text has a ✎ too. The **Lexicon** tab has **+ Add a term**: type the word and what it means right on its card. A shelf without terms shows this tab only in edit mode. The **Reference** tab lists the shelf's reference cards (and the tables of a pack's `references.json`); it's there as soon as the shelf has one.

Guides and protocols are written in English, whatever language Bothy's screens are set to (Settings → Display → Language). A text that exists only in German (older packs) shows faintly as a hint while you write the English one; changing a text replaces it with the English one.

New entries go into a pack called **My entries** (its folder is `my-guides`; a pack still named "My guides" from before is renamed when you next add an entry), made the first time you add one. An entry from one of your other packs is changed in that pack. An entry from the community collection can't be changed in place: **Copy to My entries** makes your own copy, which is then the one Knowledge shows.

On a guide, the bar also has **History** (every earlier version, each with **Restore**) and **Details**: the guide's shelf and section (choosing others moves it), its risk, its search words, and who reviewed it.

**Packs** in the bar lists every pack on this Bothy, what it holds and whose it is (your own, from the community collection, or built in), and says in words when a pack doesn't load. **New pack** makes an empty one, for guides or for Medical protocols; **Import a pack file** is described under *Pack files*. Open a pack for **Export**, **Make an editable copy** (packs that can't be changed here), **Remove pack**, and:

- in a Knowledge pack of your own, its **Deleted guides**, each with **Restore**, which puts the guide back where it was;
- in a Medical pack, its **Protocols**. **New** › *A Medical protocol* (or **+ New protocol** in the pack) and **Open** on a protocol lead to its form: title, summary, red flags, steps and what to avoid, in the language chosen at the top (the other language shows as a hint); the protocol id, short label, category, severity and whether it is for trained people only; and its review. A protocol counts as medically reviewed only with the name of the person who checked it. The Medical app shows a saved protocol straight away.

The editor service (`bothy-knowledge-editor`) listens only on the device itself. Browsers reach it through the Settings gateway, which checks the Settings session, the form token and a rate limit; the service also requires the gateway's own token. Its history lives in `/var/lib/bothy-knowledge/history`.

`tools/sim/check-editor.py` checks all of this on the simulator: access rules, pictures, adding guides from a section, fields and sections of a guide's own, sources with PDFs, lexicon terms, saving, renaming, moving, deleting, listing and restoring deleted guides, restoring earlier versions, copying community guides, protocols, and that every installed guide comes back unchanged when saved without edits (`--roundtrip`).

## Sharing your guides

In edit mode, **Share** makes a shareable file of one entry, its shelf, or everything in My entries, and leaves out pictures that aren't free to share. It then shows two QR codes:

1. **Get the file** onto a phone or laptop on the same network (it's also in the Files app).
2. **Open the "Share guides" form** of the community collection on GitHub and attach the file. You only need a free GitHub account, not git.

A robot on GitHub checks the file within minutes and replies on the form: what to fix, or that it has prepared the addition. A maintainer reads the guides before they go live, and from then on every Bothy can install them from **Community** in Knowledge.

### Sending straight to the community site

With a community account (you get the site's link once you're approved on the Discord, and sign in with Discord), a Bothy can send guides without a file or GitHub:

1. **Link once:** Knowledge → **Community** → **Link account** shows a code and a QR code. On a phone or laptop, open the address it shows, sign in, and enter the code. Bothy carries on by itself within a few seconds. The link is listed on the site under **My account → Linked Bothys**, where it can be removed; **Unlink** on the Bothy removes it too.
2. **Send:** in edit mode, **Share** now offers **Send**: choose the licence for the texts and confirm that you wrote the guides or may share them. The guides go to your account on the site, as drafts sent for review; pictures without an open licence are left out, and so are drawings (SVG), because the site takes photos only (JPEG, PNG, WebP). A guide that isn't complete yet (a title and summary in the same language, for example) stays a draft on the site, and Bothy says why, so you can finish it there.
3. **Outbox:** without a connection, the guides wait on the Bothy and go out on their own once the site can be reached (every 10 minutes, and when Community is opened). **Community** lists what was sent and what the moderators decided: in review, accepted, or changes requested with their note.

The site only accepts a linked Bothy while the account is active: a locked account (for example, after losing the Content Creator role on Discord) stops it, and Bothy asks to link again. Guides still waiting when a Bothy is unlinked are not sent to the next account on their own; they need **Send again**. Only your own guides can be sent, not community packs. The site's address is the `BOTHY_COMMUNITY_SITE` setting; the link's key is kept in `/var/lib/bothy-knowledge/community-link.json`, readable by the Knowledge editor service only.

## Managing packs

**Files › Packs** is the one place for packs. It lists:

- **Pack files** in the Inbox and on USB sticks, each compared with what's installed: *Not installed*, *Newer than the installed …*, *Installed* or *Older than the installed …*, or *Not a pack file*. **Install** and **Update** install it after the usual checks; **Replace…** replaces an installed pack of the same version or installs the file as a copy; **Put away** moves a file from the Inbox to its trash. In the Inbox itself, every pack file has **Install…**, which leads here.
- **Installed** packs, with **Export** (backup or shareable; the file goes into the Inbox) and **Remove** (kept aside on the device, not deleted).
- The **Community collection**: **Check for updates** lists its packs with Install and Update.

Exporting the same pack again doesn't pile up files: an older file of the same name made by Bothy goes to the Inbox trash, and an identical one is reused. The Packs dialog in Knowledge's edit mode does the same for one pack at a time.

## Pack files

A pack travels as one zip file, `<id>-<version>.bothy-pack.zip`, with the pack's folder inside. In edit mode, **Packs** in the bar has **Import a pack file**, and each pack has **Export**.

**Export** a whole pack, one shelf, or one guide, as:

- **Backup**: everything, as it is, for your own decks.
- **Shareable**: only what may be passed on. The texts need an open licence (CC BY-SA 4.0, CC BY 4.0 or CC0). Pictures without one are left out, together with whatever shows them (a figure, a visual-guide card), and the pack is marked shareable. The export says how many were left out.

The file goes to the **Files** app, where any phone or laptop on the network can download it, and optionally to a USB stick (in a `Bothy packs` folder).

**Import** lists pack files in the Files app and on USB sticks; add one from another device with the Files app. Before anything is installed, the file is checked:

- the zip itself: one folder named after the pack, no paths leaving it, no links, only text, JSON and pictures, sane sizes;
- the pack: its format, and that it compiles;
- every picture is a real picture, and SVGs carry no scripts.

A new pack is added. If a pack with the same id is installed, you choose: replace it (the old one is kept aside in `knowledge/.replaced`, the last three per pack) or import it as a copy under a new id. **Remove** takes a pack off the device the same way, kept aside rather than deleted.

When two packs have the same guide on the same shelf, the Knowledge pages show one and the build reports the others: your own packs come before packs from the community collection, and otherwise packs are read in name order.

## The community collection

Shared packs live in a separate repository, [bothy-knowledge](https://github.com/Dith440/bothy-knowledge). Each pack is a folder there, so changes read like any other pull request. GitHub checks every contribution: the format, open licences for texts and pictures, real pictures, sizes, a higher version when a pack changes, and, for medical protocols, a named qualified reviewer. After a merge it publishes the pack files and `catalogue.json` (version, size and SHA-256 of each).

On a deck, the **Community** button on the Knowledge page shows how many installed packs have a newer version and opens the community library: **Update all**, **Install** for new packs, and **Check now**. Bothy asks the collection again in the background once a day while Knowledge is opened, so the count is never more than a day old and the page never waits for the internet. On the command line: `bothy content knowledge list`, `sudo bothy content knowledge add ID` and `sudo bothy content knowledge update`. Every download is checked against the catalogue's size and SHA-256, then like any pack file.

The collection signs its catalogue: next to `catalogue.json` is `catalogue.json.sig`, the Ed25519 signature of its exact bytes. Bothy carries the collection's public key and refuses the catalogue when the signature is missing or doesn't match, so a changed or redirected catalogue can't offer other packs. Another collection, set with `BOTHY_KNOWLEDGE_CATALOGUE`, can bring its own key (`BOTHY_KNOWLEDGE_CATALOGUE_KEY`) or stay unsigned.

A pack can name the oldest Bothy it works with (`"minBothy": "0.2.0"` in `pack.json`). An older Bothy lists it as needing a newer Bothy instead of installing it.

When the collection withdraws a pack (for example, every guide in it was taken back), its catalogue lists the pack under `withdrawn` instead of dropping it silently. A Bothy that installed it from that collection shows it under **Updates** as withdrawn, and **Update all** (or `bothy content knowledge update`) removes it: it moves aside with the replaced packs, so it isn't deleted outright. Your own packs are never removed, even with the same id. A single guide taken back from a pack that stays arrives as an ordinary update without it.

Packs from the collection are installed read-only and remember their origin and version (`"origin"` in `pack.json`), so an update can replace them. A pack of your own is never replaced, even with the same id. To change a community pack for yourself, use **Make an editable copy**; your own packs come first when both have the same guide. The catalogue address is the `BOTHY_KNOWLEDGE_CATALOGUE` setting.

## Tools

```sh
bothy-knowledge-pack compile PACK...               # what the Knowledge pages read
bothy-knowledge-pack convert CONTENT.js OUT ...    # existing Knowledge content into a pack
bothy-knowledge-pack convert-medical MEDICAL.js OUT ...
bothy-knowledge-pack export PACK_DIR OUT_DIR [--category C] [--guide C/G] [--shareable]   # a pack file
bothy-knowledge-pack inspect FILE [--shareable]    # check a pack file; --shareable: fit for the community collection?
sudo -u USER bothy-knowledge-pack import FILE [--replace | --as ID]
bothy-knowledge-pack add-category-pictures PACK_DIR --web-root DIR   # for packs converted before _images existed
```

On a device, packs live in `knowledge/packs` in the content folder (one folder per pack, named after its id). `bothy-knowledge-build.service` compiles them into the files the Knowledge and Medical pages load; it runs at boot and whenever a pack folder is added or removed. A pack with a problem is reported and left out, and the others still load.

`tools/release/check-packs.py` checks that writing and reading a pack loses nothing, that a backup export installs back unchanged, that a shareable export keeps no picture without an open licence, and that harmful pack files are refused.
