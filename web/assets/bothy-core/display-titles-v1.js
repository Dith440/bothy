/* BOTHY_DISPLAY_TITLES_V1: how the titles of media and games are shown, the same in their apps and in the search. */
window.BothyTitles = Object.freeze({
  // Display name without release tags: "GRP - Name 2023 1080p BluRay x265-GRP"
  // becomes "Name (2023)". Search and the card tooltip keep the full name.
  media(raw) {
    const original = String(raw || '').trim();
    if (!original) return '';
    let s = original;
    if (!/\s/.test(s) && /[._]/.test(s)) s = s.replace(/[._]+/g, ' ');
    s = s.replace(/[[(]((?:19|20)\d{2})[\])]/g, ' $1 ').replace(/\[[^\]]*\]|\{[^}]*\}/g, ' ');
    const wrapped = s.match(/^([A-Za-z0-9]+)\s+-\s+(.*)-\1$/);
    if (wrapped) s = wrapped[2];
    const tags = /\b(2160p|1080p|720p|576p|480p|4k|uhd|hdr10?|blu-?ray|bdrip|brrip|web-?dl|web-?rip|hdtv|dvdrip|remux|x26[45]|h\.?26[45]|hevc|avc|xvid|10bit|8bit|ddp?\s?5\s?1|dd\s?5\s?1|aac|ac3|dts|atmos|truehd|repack|proper|extended|remastered|unrated|internal|limited|yify|yts|rarbg|galaxyrg\d*|qxr|tigole|psa|ettv|eztv)\b/i;
    const thisYear = new Date().getFullYear() + 1;
    const tag = s.match(tags);
    const tagAt = tag ? tag.index : s.length;
    // The release year is the last plausible year before the first tag
    // ("Blade Runner 2049 2017 1080p" -> 2017; "Blade Runner 2049" has none).
    let year = null;
    for (const m of s.matchAll(/\s((?:19|20)\d{2})(?=\s|$)/g)) {
      if (m.index > 1 && m.index < tagAt && Number(m[1]) <= thisYear) year = m;
    }
    if (year) s = `${s.slice(0, year.index).trim()} (${year[1]})`;
    else if (tag && tagAt > 1) s = s.slice(0, tagAt);
    s = s.replace(/[\s\-–.(]+$/, '').replace(/\s{2,}/g, ' ').trim();
    return s || original;
  },

  // Display name for a game: drops region/revision tags (not a disc number) and moves a trailing article to the front
  // ("Legend of Zelda, The - Majora's Mask" -> "The Legend of Zelda - Majora's Mask").
  game(title) {
    const raw = String(title || '');
    let s = raw.replace(/\s*[\[(](?:USA|Europe|Japan|World|Germany|France|En|Fr|De|Es|It|Rev[^)\]]*|v\d[^)\]]*|[A-Z][a-z]?(?:,[A-Z][a-z]?)+|!)[)\]]/g,'').trim();
    const m = s.match(/^(.*?),\s*(The|A|An|Der|Die|Das|Le|La|Les)(\s+-\s+.*|\s*:.*)?$/);
    if (m) s = `${m[2]} ${m[1]}${m[3]||''}`;
    return s || raw;
  },
});
