# Library downloads

**Library → Download books** searches the official Kiwix catalogue. Choose a language, and a category if you
like, then pick a book and confirm. The size shows before the download starts: the catalogue's figure is rough,
so Bothy gets the exact size from Kiwix before anything is transferred. Browsing and downloading need the
internet; reading a book you have doesn't.

Downloads run on the Bothy itself, one at a time, and carry on when you close the page. You can pause and resume
them, and an unfinished download can be resumed after a restart. **Discard** removes only the unfinished download,
never a finished book. From another device, downloading needs the Settings PIN, like other protected settings.

When a download is finished, Bothy checks it against Kiwix's SHA-256 checksum and the ZIM's signature, then adds it
to the Library without overwriting a file that's already there. A download only starts with at least 200 MiB free,
and the space is checked again while it runs. If adding a finished book to the Library fails, **Add to Library**
tries again without downloading it again.

## Deleting a book

**Delete** under a book's Library card asks first, and shows the book, its file name and its size. **Delete book**
removes only that ZIM file and updates the Library; **Cancel** keeps it. This works offline too, and needs the same
access as downloading. If updating the Library fails afterwards, **Refresh Library** tries again; it never deletes
another file. Other ZIM files, media, maps and unfinished downloads stay where they are.

## How it works

- Catalogue: `https://opds.library.kiwix.org/catalog/v2/entries`.
- Downloads: each ZIM's Metalink from `download.kiwix.org` / `lb.download.kiwix.org` over HTTPS; the file comes
  from the mirror Kiwix picks.
- Service: `bothy-library.service` on local port 8108, as the `bothy` user, with at most 160 MB of memory. ZIM files
  go into the shared `kiwix/` folder of the content folder (group `bothy`).
- Open to anyone: `/api/library/catalogue` and `/api/library/downloads` (read only).
- Behind the Settings gateway (`BothyProtectedAPI`): `/library/download`, `/library/pause`, `/library/resume`,
  `/library/discard` and `/library/remove`. Deleting needs a confirmation and an id tied to the file's path, inode,
  size and times, so a file that has changed since must be confirmed again. Links and files that aren't ZIMs can't
  be deleted this way.
- Unfinished downloads wait in `kiwix/.bothy-download/`, which the Library never reads.
- State: `/var/lib/bothy-library/job.json` for downloads, `/var/lib/bothy-library/removal.json` for deleting and
  refreshing.
- Updating the Library runs as root through a fixed unit (`bothy-library-index.path` / `.service`) that calls the
  usual Kiwix refresh, and writes its result to `/var/lib/bothy-library-index/result.json`. No download runs as root.
