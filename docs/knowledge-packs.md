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
    boil-water/                    one folder per guide
      guide.json                   structure: section, risk, figure files, source pages
      guide.en.md                  all English text
      guide.de.md                  all German text
      images/boil.svg              a picture
      images/boil.json             who made it, where it comes from, its licence
```

Folder names are the ids: lowercase letters, digits and hyphens.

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
- English and German sit side by side. A text that has one language but not the other is marked in yellow, and the bar counts them.
- **Add picture** shrinks photos to 1600 px and stores them as WebP. Every picture needs who made it, where it comes from and its licence; pictures without an open licence are marked private-only.
- **Save** writes the files above and rebuilds the Knowledge and Medical content at once. If a change would stop the pack from loading, the editor says so.
- **History** keeps the last 50 versions of each guide, and deleted guides, so any of them can be restored.
- Review state: *Draft*, *Ready for review*, or *Reviewed* with the reviewer's name. For medical protocols, *Reviewed* must name the qualified person who checked it.
- Built-in packs (`"readOnly": true` in `pack.json`) can be opened but not changed.

The editor service (`bothy-knowledge-editor`) listens only on the device itself. Browsers reach it through the Settings gateway, which checks the Settings session, the form token and a rate limit; the service also requires the gateway's own token. Its history lives in `/var/lib/bothy-knowledge/history`.

`tools/sim/check-editor.py` checks all of this on the simulator: access rules, pictures, saving, renaming, moving, deleting, restoring, protocols, and that every installed guide comes back unchanged when saved without edits (`--roundtrip`).

## Tools

```sh
bothy-knowledge-pack compile PACK...               # what the Knowledge pages read
bothy-knowledge-pack convert CONTENT.js OUT ...    # existing Knowledge content into a pack
bothy-knowledge-pack convert-medical MEDICAL.js OUT ...
```

On a device, packs live in `knowledge/packs` in the content folder (one folder per pack, named after its id). `bothy-knowledge-build.service` compiles them into the files the Knowledge and Medical pages load; it runs at boot and whenever a pack folder is added or removed. A pack with a problem is reported and left out, and the others still load.

`tools/release/check-packs.py` checks that writing and reading a pack loses nothing.
