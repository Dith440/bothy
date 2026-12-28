# Making a release

A release is a tag such as `v0.1.0` on `main`. Pushing the tag starts the **Release** workflow
(`.github/workflows/release.yml`). It:

1. runs the usual checks (the same as on every push),
2. makes sure the tag, the `VERSION` file and `main` agree, and that the release notes are there,
3. builds `bothy-0.1.0.tar.gz`, with everything in one top folder `bothy-0.1.0/`,
4. unpacks it with the code Settings → Updates uses on a deck, and test-installs it (`tools/release/check-release.py`),
5. **publishes** it on the Releases page, with a `.sha256` file next to it and the notes from
   `docs/release-notes/0.1.0.md`,
6. builds the USB stick image (`.github/workflows/image.yml`, about 10 minutes) and adds it to the published release
   with its `.sha256`. If only this fails, the release is still good: run the failed job again.

Pushing the tag is the moment of release: nobody has to press anything on GitHub afterwards, and decks are
offered the new version a few minutes later. If any step fails, nothing is published.

## Steps

1. Check that the last run on the Actions tab passed.
2. Write the notes in `docs/release-notes/0.1.0.md`; the previous version's file is a good start. They appear on
   the release page exactly as written, so read them through now. They need the download link for this version
   (the workflow checks that).
3. Set the version, and the version in the README (the package and the stick image) and `docs/install.md`, and push it:

   ```bash
   echo 0.1.0 > VERSION
   git add -A
   git commit -m "Bothy 0.1.0"
   git push origin main
   ```

4. Once the checks on that commit have passed, tag it and push the tag. This releases it:

   ```bash
   git tag -a v0.1.0 -m "Bothy 0.1.0"
   git push origin v0.1.0
   ```

5. Wait for **Release** on the Actions tab (a few minutes, and about 10 more for the stick image). Its summary links
   the release and shows the SHA-256. Announce the release once the image is there.
6. Move `main` on to the next version, so builds from `main` don't claim to be the release:

   ```bash
   echo 0.1.1-dev > VERSION
   git commit -am "Start 0.1.1"
   git push origin main
   ```

Decks check `https://api.github.com/repos/Dith440/bothy/releases/latest` without signing in, so they only see
releases while the repository is public. The same goes for the download links in the README.

## Versions

- `v0.1.0`, `v0.2.0`, `v1.0.0`: normal releases. Decks offer them in Settings → Updates when they're newer than
  what's installed. A deck running `0.1.0-dev` counts as older than `0.1.0`.
- `v0.2.0-rc.1` and other tags with a dash: marked as pre-releases. Decks never offer them, but people can
  download and install them by hand.

## When something goes wrong

- **The workflow stops before publishing:** the error on the Actions tab says why (for example
  "VERSION says 0.1.0-dev but the tag is v0.1.0"). Delete the tag, fix it, and tag again:

  ```bash
  git push origin :refs/tags/v0.1.0
  git tag -d v0.1.0
  ```

  If it stopped in its last job, a draft may be left on the Releases page. Nobody else can see it. Run the failed
  job again (it replaces the draft's files and publishes it), or delete the draft along with the tag.
- **Only the notes are wrong:** edit them on the release page, and in `docs/release-notes/` too.
- **A published release is wrong:** leave it and its tag alone, because decks may already have installed it.
  Fix it on `main` and release the next version (`v0.1.1`). The workflow refuses to change the files of a
  published release.
