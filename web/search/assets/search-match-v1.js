/* BOTHY_SEARCH_MATCH_V1: finds and ranks entries for the search page. It knows nothing about the page or the apps, so
   tools/checks/check-search.js tries it without a browser.

     entry: {id, group, title: {en, de}, sub: {en, de}, keys: [..], also: [..], body: {en, de}, weight}
            also: more words that find it, but are never shown
     BothySearchMatch.find(entries, 'stop bleeding', 'en') -> {hits: [{entry, score, words}], words, mode, instead}
       mode      'all' every word was found, 'any' only some of them, 'near' nothing was, so a similar word was used
       instead   the words used in mode 'near'
     Both languages are always searched: somebody with a German Bothy may still type "tourniquet". */
(root => {
  'use strict';
  const STOP = new Set(('a an and are at be by can do does for from how i in is it my of on or should the to what when where which who why with you'
    + ' aber als am an auch auf aus bei das dem den der des die ein eine einen einer es für fur im in ist kann man mein meine mit nach oder sich'
    + ' sind so und vom von vor was welche wenn wer wie wo zu zum zur').split(' '));

  // Lower case, without accents, ß as ss: "Übelkeit" and "ubelkeit" are the same.
  const fold = text => String(text ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss');
  const wordsOf = text => fold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

  // "Wi-Fi" and "wifi", "e-mail" and "email" should meet: words joined by a hyphen also count as one.
  const joined = text => (fold(text).match(/[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)+/gu) || []).map(word => word.replace(/-/g, ''));

  function field(values) {
    const text = values.filter(Boolean).map(value => `${fold(value)} ${joined(value).join(' ')}`).join(' \n ');
    return ` ${text.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
  }

  function prepare(entry) {
    if (entry.found) return entry.found;
    const both = value => [value?.en, value?.de];
    const titles = both(entry.title).map(title => wordsOf(title).join(' '));
    entry.found = {titles, title: field(both(entry.title)), keys: field([...(entry.keys || []), ...(entry.also || [])]), sub: field(both(entry.sub)), body: field(both(entry.body))};
    return entry.found;
  }

  // How well one word fits an entry. A word that starts with it counts more than one that has it inside, which short
  // ones don't get ("hut" in "shut").
  function fit(found, word) {
    const starts = ` ${word}`, whole = ` ${word} `, inside = word.length > 3;
    if (found.title.includes(whole)) return 80;
    if (found.title.includes(starts)) return 64;
    if (found.keys.includes(whole)) return 56;
    if (found.keys.includes(starts)) return 46;
    if (inside && found.title.includes(word)) return 38;
    if (word.length < 3) return 0;
    if (found.sub.includes(starts)) return 24;
    if (inside && found.keys.includes(word)) return 18;
    if (found.body.includes(starts)) return 10;
    if (word.length > 4 && (found.sub.includes(word) || found.body.includes(word))) return 4;
    return 0;
  }

  function rank(entries, words, phrase, lang, every) {
    const hits = [];
    for (const entry of entries) {
      const found = prepare(entry), used = [];
      let sum = 0;
      for (const word of words) {
        const points = fit(found, word);
        if (points) { sum += points; used.push(word); } else if (every) { sum = 0; break; }
      }
      if (!sum) continue;
      let score = sum / words.length;
      const own = found.titles[lang === 'de' ? 1 : 0];
      for (const title of found.titles) {
        if (title === phrase) { score += 100; break; }
        if (title.startsWith(phrase)) { score += 30; break; }
      }
      if (words.length > 1 && (`${found.title}${found.keys}`).includes(` ${phrase}`)) score += 30;  // the words together
      if (own && words.every(word => ` ${own}`.includes(` ${word}`))) score += 4;  // also in the language on the screen
      hits.push({entry, score: score + (entry.weight || 0), words: used});
    }
    return hits.sort((a, b) => b.score - a.score || (a.entry.title[lang] || a.entry.title.en || '').localeCompare(b.entry.title[lang] || b.entry.title.en || '', lang));
  }

  // Typing mistakes between two words: wrong, missing, extra and swapped letters. Stops at more than `most`.
  function mistakes(a, b, most) {
    if (Math.abs(a.length - b.length) > most) return most + 1;
    let before = [], row = Array.from({length: b.length + 1}, (_, n) => n);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) {
        next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
      }
      if (Math.min(...next) > most) return most + 1;
      before = row; row = next;
    }
    return row[b.length];
  }

  // The most similar word from the titles and keywords, for a word that is in no entry at all.
  function similar(entries, word) {
    const most = word.length < 4 ? 0 : word.length < 8 ? 1 : 2;
    if (!most) return '';
    let best = '', least = most + 1;
    const seen = new Set();
    for (const entry of entries) {
      const found = prepare(entry);
      for (const other of `${found.title}${found.keys}`.split(' ')) {
        if (other.length < 4 || seen.has(other)) continue;
        seen.add(other);
        let count = mistakes(word, other, most);
        // Also the start of a longer word, while somebody is still typing ("tournequ").
        if (count && other.length > word.length) count = Math.min(count, mistakes(word, other.slice(0, word.length), most) + .5);
        if (count < least) { least = count; best = other; }
      }
    }
    return least <= most ? best : '';
  }

  function find(entries, query, lang = 'en') {
    const all = [...new Set(wordsOf(query))], useful = all.filter(word => !STOP.has(word));
    const words = useful.length ? useful : all, phrase = wordsOf(query).join(' ');
    if (!words.length) return {hits: [], words, mode: 'all'};
    let hits = rank(entries, words, phrase, lang, true);
    // "wi fi": the words together as one.
    if (!hits.length && all.length === 2) hits = rank(entries, [all.join('')], all.join(''), lang, true);
    if (hits.length) return {hits, words, mode: 'all'};
    const known = words.map(word => entries.some(entry => fit(prepare(entry), word)) ? word : similar(entries, word));
    if (known.every(Boolean) && known.some((word, n) => word !== words[n])) {
      hits = rank(entries, known, known.join(' '), lang, true);
      if (hits.length) return {hits, words: known, mode: 'near', instead: known.join(' ')};
    }
    return {hits: words.length > 1 ? rank(entries, words, phrase, lang, false) : [], words, mode: 'any'};
  }

  // Where the words are in a text as it is shown: [[from, to], ..]. fold() can change a text's length (ß), so it goes
  // letter by letter and remembers where each one came from.
  function places(text, words) {
    let folded = '';
    const from = [];
    let at = 0;
    for (const letter of String(text ?? '')) {
      const short = fold(letter);
      for (let n = 0; n < short.length; n++) from.push(at);
      folded += short; at += letter.length;
    }
    from.push(at);
    const list = [];
    for (const word of words) {
      for (let start = folded.indexOf(word); start >= 0; start = folded.indexOf(word, start + word.length)) {
        const first = start === 0 || !/[\p{L}\p{N}]/u.test(folded[start - 1]);
        if (first || word.length > 3) list.push([from[start], from[start + word.length], first]);
      }
    }
    list.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    const merged = [];
    for (const [a, b, first] of list) {
      const last = merged[merged.length - 1];
      if (last && a <= last[1]) { last[1] = Math.max(last[1], b); last[2] = last[2] || first; } else merged.push([a, b, first]);
    }
    return merged;
  }

  // The part of a long text around the first word that was found, about `size` letters, cut between words.
  function excerpt(text, words, size = 150) {
    const value = String(text ?? ''), found = places(value, words);
    if (!found.length) return '';
    const hit = found.find(place => place[2]) || found[0];
    let from = Math.max(0, hit[0] - Math.round(size / 3)), to = Math.min(value.length, from + size);
    if (from > 0) { const gap = value.indexOf(' ', from); if (gap >= 0 && gap < hit[0]) from = gap + 1; }
    if (to < value.length) { const gap = value.lastIndexOf(' ', to); if (gap > hit[1]) to = gap; }
    return `${from > 0 ? '… ' : ''}${value.slice(from, to).trim()}${to < value.length ? ' …' : ''}`;
  }

  root.BothySearchMatch = {prepare, find, places, excerpt, fold, wordsOf};
})(typeof window === 'undefined' ? globalThis : window);
