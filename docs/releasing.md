# Making a release

A release is a tag such as `v0.1.0` on `main`. Pushing the tag starts the **Release** workflow
(`.github/workflows/release.yml`). It:

1. runs the usual checks (the same as on every push),
2. makes sure the tag, the `VERSION` file and `main` agree,
3. builds `bothy-0.1.0.tar.gz`, with everything in one top folder `bothy-0.1.0/`,
4. unpacks it with the code Settings → Updates uses on a deck, and test-installs it (`tools/release/check-release.py`),
5. puts it on a **draft** release, with a `.sha256` file next to it.

Nothing reaches anyone until you publish the draft. Drafts can't be seen by decks or downloaded with the
README's install link.

## Steps

1. Check that the last run on the Actions tab passed.
2. Set the version and push it:

   ```bash
   echo 0.1.0 > VERSION
   git commit -am "Bothy 0.1.0"
   git push origin main
   ```

3. Tag that commit and push the tag:

   ```bash
   git tag -a v0.1.0 -m "Bothy 0.1.0"
   git push origin v0.1.0
   ```

4. Wait for **Release** on the Actions tab (about two minutes). Its summary shows the SHA-256.
5. On the Releases page, open the draft, write or edit the notes (GitHub fills in a list of changes), and
   **Publish release**.
6. Move `main` on to the next version, so builds from `main` don't claim to be the release:

   ```bash
   echo 0.1.1-dev > VERSION
   git commit -am "Start 0.1.1"
   git push origin main
   ```

Decks check `https://api.github.com/repos/Dith440/bothy/releases/latest` without signing in, so they only see
releases while the repository is public. The same goes for the download link in the README.

## Versions

- `v0.1.0`, `v0.2.0`, `v1.0.0`: normal releases. Decks offer them in Settings → Updates when they're newer than
  what's installed. A deck running `0.1.0-dev` counts as older than `0.1.0`.
- `v0.2.0-rc.1` and other tags with a dash: marked as pre-releases. Decks never offer them, but people can
  download and install them by hand.

## When something goes wrong

- **The workflow stops before the draft:** the error on the Actions tab says why (for example
  "VERSION says 0.1.0-dev but the tag is v0.1.0"). Delete the tag, fix it, and tag again:

  ```bash
  git push origin :refs/tags/v0.1.0
  git tag -d v0.1.0
  ```

- **The draft is wrong:** delete the draft on the Releases page, delete the tag the same way, fix, and tag
  again. Running the workflow again while the release is still a draft only replaces its files.
- **A published release is wrong:** leave it and its tag alone, because decks may already have installed it.
  Fix it on `main` and release the next version (`v0.1.1`). The workflow refuses to change the files of a
  published release.
