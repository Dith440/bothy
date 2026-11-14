# Library downloads

Open **Library → Download books**. Search the official Kiwix catalogue, choose a
content language, optionally filter by category next to the language selector,
and choose a book, then confirm its download. Categories come from Kiwix and are
combined with the search and language filters across all result pages. Sizes are shown before
downloading; catalogue sizes are approximate and the exact size is checked against
Kiwix's Metalink metadata before transfer. Internet access is needed to browse the
catalogue and download. Reading a downloaded book works offline.

To remove a downloaded book, use **Delete** below its Library card. A confirmation
shows the book, exact relative filename and size. **Cancel** keeps the file;
**Delete book** permanently removes only that ZIM and refreshes the Library and
reader. This also works without internet. The same administrator access as
downloads is required. If the catalogue refresh fails, use **Refresh Library**;
this retry never deletes another file. Deleting the last book returns to the empty
Library view. Other ZIMs, media, maps and partial downloads are kept.

Downloads run on Bothy, one at a time, and continue when the page is closed.
Pause and resume are available. After a device restart an unfinished download can
be resumed from this dialog. Discard removes only the unfinished download, never
a completed book. Downloads require the same administrator session as other
protected content controls; remote clients can unlock it in Settings.

Completed files are verified against Kiwix's SHA-256 checksum and ZIM signature,
then published without overwriting an existing file. Bothy refreshes the local
catalogue and Kiwix server automatically. The download manager retains at least
200 MiB of free space before starting a transfer, with a further low-space check
during the download. Existing ZIMs, media, maps and other content are preserved.

Implementation:

- Official catalogue: `https://opds.library.kiwix.org/catalog/v2/entries`.
- Download metadata: official `download.kiwix.org` / `lb.download.kiwix.org` ZIM
  Metalinks over HTTPS. Transfers use Kiwix's selected download mirror.
- Service: `bothy-library.service`, loopback port 8108, the `bothy` service user, 160 MB limit. ZIM files go into the shared `kiwix/` folder (group `bothy`).
- Public read-only endpoints: `/api/library/catalogue`, `/api/library/downloads`.
- Protected gateway routes: `/library/download`, `/library/pause`,
  `/library/resume`, `/library/discard`, `/library/remove` via `BothyProtectedAPI`.
  Removal requires an explicit confirmation and an inventory identifier tied to
  the file's path, inode, size and timestamps. Changed files must be confirmed
  again. Symlinks and non-ZIM files cannot be removed through this API.
- Content: configured Bothy content root, `kiwix/`. Incomplete files are stored in
  its private `.bothy-download/` directory and are never indexed.
- Job state: `/var/lib/bothy-library/job.json`.
- Removal/index-refresh state: `/var/lib/bothy-library/removal.json`.
- A fixed root operation (`bothy-library-index.path` / `.service`) runs the
  existing Kiwix refresh command after publication. Its result is written to
  root-owned `/var/lib/bothy-library-index/result.json`; no download runs as root.
- If indexing fails, use **Add to Library** to retry without downloading again.

All runtime files, service units and gateway secrets are included in the normal
Bothy installer manifests. This feature adds no Python or browser dependencies.
