# Knowledge packs

Bothy ships its Knowledge and Medical apps empty. Guides and protocols come in **packs**: folders of plain files that anyone can read, write, review and share. A pack is either private (yours, on your device) or shareable (for the community collection).

## A Knowledge pack

```
my-pack/
  pack.json                        id, title, version, licence, authors, private or shareable
  sources.json                     the books and websites the guides cite
  water/                           one folder per category
    category.json                  name, icon, intro, sections, and the order of the guides
    lexicon.json                   glossary entries
    references.json                reference blocks: tables, cards, calculators
    _images/                       pictures the category itself shows (visual guides, knot atlas, species),
                                   each with its .json like a guide's pictures
    boil-water/                    one folder per guide
      guide.json                   structure: section, risk, figure files, source pages
      guide.en.md                  all English text
      guide.de.md                  all German text
      images/boil.svg              a picture
      images/boil.json             who made it, where it comes from, its licence
```

Folder names are the ids: lowercase letters, digits and hyphens. `_images` starts with an underscore so it can never clash with a guide.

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

## Source notes

1. Boiling times at altitude.
```

German files use the German section names: *Warnung*, *Abbildungen*, *Du brauchst*, *Schritte*, *Prüfen*, *Häufige Fehler*, *Quellenhinweise*, *Weiterführend*. Lists are numbered in the same order in both languages, so the n-th step in German is the n-th step in English.

### Pictures

Every picture has a `.json` file next to it:

```json
{"author": "Jane Doe", "source": "Drawn for this guide", "licence": "CC BY-SA 4.0"}
```

Only pictures with an open licence (CC BY, CC BY-SA, CC0 or public domain) can go into a shareable pack. Crops from books and anything marked non-commercial, no-derivatives or unknown stay in private packs.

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

## The editor

Open **Knowledge**, then the pencil in the top bar (or go to `/knowledge/edit/`). The pencil opens the guide that's on screen.

- On the Bothy screen itself the editor opens straight away. From a phone or laptop on the network it asks for the Settings PIN first.
- Pick a pack on the left, then a guide, or start a **New guide** (or **New protocol** in a medical pack). **New pack** makes an empty pack.
- Each text has one field, in the language chosen at the top (EN or DE); switch to write the other. A text still missing in that language is marked yellow, shows the other language as a grey hint, and the bar counts them. Guides always keep both languages.
- **Add picture** shrinks photos to 1600 px and stores them as WebP. Every picture needs who made it, where it comes from and its licence; pictures without an open licence are marked private-only.
- **Save** writes the files above and rebuilds the Knowledge and Medical content at once. If a change would stop the pack from loading, the editor says so.
- **History** keeps the last 50 versions of each guide, and deleted guides, so any of them can be restored.
- Review state: *Draft*, *Ready for review*, or *Reviewed* with the reviewer's name. For medical protocols, *Reviewed* must name the qualified person who checked it.
- Built-in packs (`"readOnly": true` in `pack.json`) can be opened but not changed.

The editor service (`bothy-knowledge-editor`) listens only on the device itself. Browsers reach it through the Settings gateway, which checks the Settings session, the form token and a rate limit; the service also requires the gateway's own token. Its history lives in `/var/lib/bothy-knowledge/history`.

`tools/sim/check-editor.py` checks all of this on the simulator: access rules, pictures, saving, renaming, moving, deleting, restoring, protocols, and that every installed guide comes back unchanged when saved without edits (`--roundtrip`).

## Pack files

A pack travels as one zip file, `<id>-<version>.bothy-pack.zip`, with the pack's folder inside. In the editor, **Export** and **Import** sit under the pack picker.

**Export** a whole pack, one shelf, or one guide, as:

- **Backup**: everything, as it is, for your own decks.
- **Shareable**: only what may be passed on. The texts need an open licence (CC BY-SA 4.0, CC BY 4.0 or CC0). Pictures without one are left out, together with whatever shows them (a figure, a visual-guide card), and the pack is marked shareable. The export says how many were left out.

The file goes to the **Files** app, where any phone or laptop on the network can download it, and optionally to a USB stick (in a `Bothy packs` folder).

**Import** lists pack files in the Files app and on USB sticks; add one from another device with the Files app. Before anything is installed, the file is checked:

- the zip itself: one folder named after the pack, no paths leaving it, no links, only text, JSON and pictures, sane sizes;
- the pack: its format, and that it compiles;
- every picture is a real picture, and SVGs carry no scripts.

A new pack is simply added. If a pack with the same id is installed, you choose: replace it (the old one is kept aside in `knowledge/.replaced`, the last three per pack) or import it as a copy under a new id. **Remove** takes a pack off the device the same way, kept aside rather than deleted.

When two packs have the same guide on the same shelf, the Knowledge pages show one and the build reports the others: your own packs come before packs from the community collection, and otherwise packs are read in name order.

## The community collection

Shared packs live in a separate repository, [bothy-knowledge](https://github.com/Dith440/bothy-knowledge). Each pack is a folder there, so changes read like any other pull request. GitHub checks every contribution: the format, open licences for texts and pictures, real pictures, sizes, a higher version when a pack changes, and, for medical protocols, a named qualified reviewer. After a merge it publishes the pack files and `catalogue.json` (version, size and SHA-256 of each).

On a deck, **Import** in the editor lists the collection under *Community collection*, with Install and Update buttons; on the command line, `bothy content knowledge list`, `sudo bothy content knowledge add ID` and `sudo bothy content knowledge update`. Every download is checked against the catalogue's size and SHA-256, then like any pack file.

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
