#!/usr/bin/env node
// The search page (web/search/): finds the right things, in both languages, and lists nothing that isn't there.
// Runs the page's own matcher and lists with the protocols and medications that come with Bothy.
//   node tools/checks/check-search.js
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..', '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
let failed = 0;
function check(name, problems) {
  console.log(`${problems.length ? 'FAIL' : 'PASS'} ${name}`);
  for (const problem of problems.slice(0, 30)) console.log(`     ${problem}`);
  failed += problems.length ? 1 : 0;
}

const page = {window: {}};
vm.createContext(page);
for (const file of ['web/assets/bothy-core/display-titles-v1.js', 'web/search/assets/search-match-v1.js', 'web/search/assets/search-sources-v1.js', 'web/tools/assets/field-tools-list-v1.js',
  'web/knowledge/assets/knowledge-structure-v1.js']) vm.runInContext(read(file), page, {filename: file});
const Match = page.window.BothySearchMatch, Sources = page.window.BothySearchSources;

// The protocols' titles and summaries, as the pack builder reads them.
const PACK = 'content/packs/saa-bpr-2025/protocols';
const front = (id, lang) => Object.fromEntries((read(`${PACK}/${id}/protocol.${lang}.md`).match(/^---\n([\s\S]*?)\n---/)[1].match(/^[a-z]+: .*$/gm) || [])
  .map(line => [line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 1).trim().replace(/^"(.*)"$/, '$1')]));
const protocols = fs.readdirSync(path.join(ROOT, PACK)).filter(id => fs.existsSync(path.join(ROOT, PACK, id, 'protocol.en.md'))).map(id => {
  const en = front(id, 'en'), de = front(id, 'de');
  return {id, title: {en: en.title, de: de.title}, summary: {en: en.summary, de: de.summary}};
});
const medications = JSON.parse(read('content/packs/bothy-medications/medications.json'));
const pills = Array.isArray(medications) ? medications : medications.medications;
const medical = Sources.medical({protocols, medications: pills});
const both = (en, de) => ({en, de});
const knowledge = Sources.knowledge(page.window.KNOWLEDGE_HUB_STRUCTURE, {categories: {
  water: {sections: {}, guides: [{id: 'boil', sectionId: 'purification', title: both('Boil water', 'Wasser abkochen'), summary: both('A rolling boil', 'Sprudelnd kochen'), keywords: ['germs']},
    {id: 'nur-de', sectionId: 'purification', title: {de: 'Filter bauen'}}], lexicon: [{id: 't', title: both('Turbidity', 'Trübung'), definition: both('Cloudy', 'Trüb')}]},
  fire: {sections: {}, guides: []},
}});
const own = [
  ...Sources.notes([{id: 'n/1', title: 'Boat checklist', body: 'Life jackets\nFresh water', tags: 'sea', location: 'Harbour'}, {id: 'n2', title: '', body: 'Key under the third stone'}]),
  ...Sources.places([{id: 'p1', name: 'Spring', lat: 52.1, lon: 9.5, note: 'Check in winter'}, {id: 'p2', name: 'Broken', lat: 'x', lon: 1}]),
  ...Sources.media([{id: 'm1', kind: 'movie', title: 'GRP - Blade Runner 2049 2017 1080p BluRay x265-GRP', year: 2017}, {id: 's1', kind: 'series', title: 'Mountain & Rescue', season_count: 1, episode_count: 2},
    {id: 'e1', kind: 'episode', title: 'The Avalanche', series_title: 'Mountain & Rescue', season: 1, episode: 2}]),
  ...Sources.games([{id: 'g1', title: "Legend of Zelda, The - Majora's Mask (USA)", system_label_en: 'Nintendo GameCube', system_label_de: 'Nintendo GameCube', system_short: 'GC'}]),
  ...Sources.books([{id: 'b1', title: 'Wikivoyage', summary: 'Travel guide', url: '/kiwix/viewer.html?u=x'}]),
];
const entries = [...own, ...medical, ...knowledge, ...Sources.tools(page.window.BothyFieldToolsList), ...Sources.settings(), ...Sources.apps()];

check('there is something to search', protocols.length > 80 && pills.length > 150 && knowledge.length > 3 ? [] : [`${protocols.length} protocols, ${pills.length} medications, ${knowledge.length} in Knowledge`]);

// What people type, and what has to come first.
const FIRST = [
  ['en', 'heart attack', 'protocol/acs'], ['en', 'choking', 'protocol/foreign-body'], ['en', 'cpr', 'protocol/cpr'], ['en', 'not breathing', 'protocol/cpr'],
  ['en', 'broken bone', 'protocol/fracture-alignment'], ['en', 'low blood sugar', 'protocol/hypoglycaemia'], ['en', 'bee sting', 'protocol/anaphylaxis'],
  ['en', 'bleeding', 'protocol/bleeding'], ['en', 'tournequet', 'protocol/tourniquet'], ['en', 'stroke', 'protocol/stroke'], ['en', 'nurofen', 'medication/ibuprofen'],
  ['en', 'poisoning', 'protocol/intoxication'], ['en', 'cold', 'protocol/hypothermia'], ['en', 'fainted', 'protocol/syncope'], ['en', 'burn', 'protocol/burns'],
  ['de', 'Herzinfarkt', 'protocol/acs'], ['de', 'Vergiftung', 'protocol/intoxication'], ['de', 'Verbrennung', 'protocol/burns'], ['de', 'Unterzucker', 'protocol/hypoglycaemia'],
  ['de', 'Ohnmacht', 'protocol/syncope'], ['de', 'Wespenstich', 'protocol/anaphylaxis'], ['de', 'Geburt', 'protocol/childbirth'], ['de', 'Schlaganfall', 'protocol/stroke'],
  ['de', 'bewusstlos atmet nicht', 'protocol/cpr'], ['de', 'Fieberkrampf', 'protocol/seizure-child'],
  ['en', 'wifi', 'settings/power/Wi-Fi'], ['en', 'Wi-Fi', 'settings/power/Wi-Fi'], ['de', 'wlan', 'settings/power/Wi-Fi'], ['en', 'backup', 'settings/backup/Backup'],
  ['de', 'sicherung', 'settings/backup/Backup'], ['en', 'language', 'settings/display/Language'], ['de', 'neustart', 'settings/maintenance/Restart or shut down'],
  ['en', 'morse', 'tool/morse'], ['de', 'taupunkt', 'tool/dewpoint'], ['en', 'vault', 'app/vault'], ['de', 'ubersetzen', 'app/translate'],
  ['en', 'boil water', 'guide#/guide/water/boil~2'], ['de', 'Filter bauen', 'guide#/guide/water/nur-de~3'], ['en', 'third stone', 'note/n2'], ['en', 'harbour', 'note/n/1'], ['de', 'spring', 'place/p1'], ['en', 'blade runner', 'media/m1'], ['en', 'mountain rescue', 'media/s1'], ['de', 'avalanche', 'media/e1'],
  ['en', 'the legend of zelda', 'game/g1'], ['en', 'wikivoyage', 'book/b1'],
  ['en', 'germs', 'guide#/guide/water/boil~2'],
];
check('what people type finds the right thing first', FIRST.map(([lang, query, id]) => {
  const first = Match.find(entries, query, lang).hits[0]?.entry.id;
  return first === id ? '' : `${lang} "${query}": ${first}, should be ${id}`;
}).filter(Boolean));

check('nothing that isn’t there', [
  Match.find(entries, 'hut', 'en').hits.some(hit => hit.entry.id.startsWith('settings/')) ? '"hut" finds "shut down"' : '',
  Match.find(entries, 'qqzzxx', 'en').hits.length ? 'a made-up word has results' : '',
  Match.find(entries, '', 'en').hits.length || Match.find(entries, ' .,! ', 'en').hits.length ? 'no word has results' : '',
  knowledge.some(entry => entry.url.includes('/fire/')) ? 'an empty Knowledge topic is listed' : '',
  Sources.apps(['vault', 'ask']).some(entry => /vault|ask/.test(entry.id)) ? 'an app that is off is listed' : '',
  Sources.medical({docs: [{id: 'a', title: 'Cited'}, {id: 'b', title: 'Bad', url: 'java\tscript:alert(1)'}, {id: 'c', title: 'Good', file: 'c.pdf'}]}).map(entry => entry.url).join() !== '/medical/docs/c.pdf' ? 'documents' : '',
].filter(Boolean));

// The lists that are written by hand have to fit the pages they lead to.
const settings = read('web/settings/index.html');
const german = read('web/settings/assets/settings-german-v1.js') + read('web/settings/assets/settings-backup-v1.js') + settings;
const OWN = new Set(['Power profiles', 'Wi-Fi', 'Restart or shut down']);  // clearer here than the page's own headings
check('Settings has every section and name in the list', Sources.SETTINGS.flatMap(([section, en]) => [
  settings.includes(`data-settings-category="${section}"`) ? '' : `no section ${section}`,
  OWN.has(en) || german.includes(en) || german.includes(en.replace('+', '&amp;')) ? '' : `"${en}" isn't in Settings`]).filter(Boolean)
  .concat([...settings.matchAll(/data-settings-category="([a-z]+)"/g)].map(found => found[1]).filter(id => !Sources.SETTINGS.some(([section]) => section === id)).map(id => `section ${id} can't be found`)));
const known = [...read('services/common/bothy_apps.py').split('APPS = {')[1].split('\n}')[0].matchAll(/^ {4}"([a-z]+)":/gm)].map(found => found[1]);
check('every app is in the list', known.filter(id => !Sources.APPS[id]).concat(Object.keys(Sources.APPS).filter(id => !known.includes(id)), known.length > 10 ? [] : ['apps not read'])
  .concat(Object.values(Sources.APPS).filter(app => !fs.existsSync(path.join(ROOT, 'web', app[0].endsWith('/') ? `${app[0]}index.html` : app[0]))).map(app => `${app[0]} isn't there`)));
check('the everyday words fit a protocol', Sources.EVERYDAY.filter(([parts]) => !protocols.some(item => parts.some(part => Match.fold(`${item.title.en}\n${item.title.de}`).includes(part)))).map(([parts]) => parts.join()));
const shown = id => { const entry = own.find(item => item.id === id); return entry && [entry.title.en, entry.sub.en, entry.url].join(' | '); };
check('notes, waypoints, media and games', [
  ['note/n/1', 'Boat checklist | Life jackets Fresh water | /ops/#note=n%2F1'], ['place/p1', 'Spring | Check in winter · 52.10000, 9.50000 | /maps/viewer.html?waypoint=p1'], ['place/p2', undefined],
  ['media/m1', 'Blade Runner 2049 (2017) |  | /media/#item=m1'], ['media/s1', 'Mountain & Rescue | 1 season, 2 episodes | /media/#series=Mountain%20%26%20Rescue'],
  ['media/e1', 'The Avalanche | Mountain & Rescue · S01E02 | /media/#item=e1'], ['game/g1', "The Legend of Zelda - Majora's Mask | Nintendo GameCube | /gaming/#game=g1"],
].filter(([id, want]) => shown(id) !== want).map(([id]) => `${id}: ${shown(id)}`));
// The pages these links lead to know them, the lists are read where the apps keep them, and what is typed isn't logged.
const live = read('web/search/assets/search-live-v1.js'), nginx = read('nginx/bothy-main.conf');
check('links, stored lists and the log', [
  [read('web/ops/assets/notes-v3.js'), '#note='], [read('web/maps/assets/maps-field-v1.js'), ".get('waypoint')"], [read('web/media/assets/media-v2.js'), '#(item|series)='], [read('web/gaming/assets/gaming-v1.js'), '#game='],
  [live, read('web/ops/assets/notes-v3.js').match(/STORAGE_KEY='([^']+)'/)[1]], [live, read('web/maps/assets/maps-field-v1.js').match(/STORAGE_KEY = '([^']+)'/)[1]],
  [nginx.split('location ~ ^/kiwix-native/(search|suggest)$ {')[1] || '', 'access_log off;'],
].filter(([text, part]) => !text.includes(part)).map(([, part]) => `${part} is missing`)
  .concat(/vault/i.test(live) ? ['the Vault is read'] : []));
// Every top bar has the magnifier, the Ask page's two copies too, and Home's field hands the words over behind the #.
const bars = [...fs.readdirSync(path.join(ROOT, 'web'), {recursive: true, encoding: 'utf8'}).filter(name => name.endsWith('.html')).map(name => `web/${name}`), 'web/assets/case-ui/ask-bridge.js', 'services/ask/ask-web.py']
  .map(name => [name, read(name).replaceAll('\\"', '"')]).filter(([, text]) => text.includes('class="cf-gear"'));
check('the magnifier is in every top bar', bars.filter(([, text]) => !/href="\/search\/"[^>]*class="cf-gear cf-search"/.test(text)).map(([name]) => name).concat(bars.length > 25 ? [] : [`only ${bars.length} top bars`]));
check('the field on Home', [
  /<input(?=[^>]*data-home-search-input)(?![^>]*\bname=)/.test(read('web/index.html')) ? '' : 'the field is missing or has a name, so its words could get into an address',
  read('web/assets/bothy-home/home-dashboard-v3.js').includes("'#q=' + encodeURIComponent(words)") ? '' : 'it doesn’t use #q=',
].filter(Boolean));
check('marked words', [
  JSON.stringify(Match.places('Große Übelkeit', ['ubelkeit'])) === '[[6,14,true]]' ? '' : 'after ß',
  Match.excerpt(`${'a '.repeat(200)}the tourniquet goes here ${'b '.repeat(200)}`, ['tourniquet']).includes('the tourniquet goes') ? '' : 'excerpt',
].filter(Boolean));
// The Library with a big book, as Kiwix answers: totals like "3,011", counting from 1, the article with the exact name
// far down or missing, and error 500 for the whole page when one article has "{{" in its text.
(async () => {
  const nodes = (text, name) => [...text.matchAll(new RegExp(`<(${name})>([\\s\\S]*?)</\\1>`, 'g'))].map(([, tag, inner]) => ({localName: tag, textContent: inner.replace(/<[^>]*>/g, ''),
    get children() { return nodes(inner, '[a-z]+'); }}));
  const asked = [], XML = list => `<opensearch:totalResults>3,011</opensearch:totalResults>${list.map(title => `<item><title>${title}</title><link>/kiwix-native/content/wiki/${title}</link><book><title>Wiki</title></book></item>`).join('')}`;
  const world = {console, URL, URLSearchParams, AbortSignal, AbortController, setTimeout, location: {origin: 'http://bothy'}, BothySearchMatch: Match,
    DOMParser: class { parseFromString(text) { return {querySelector: () => null, getElementsByTagName: name => nodes(text, name)}; } },
    fetch: async address => {
      const url = new URL(address, 'http://bothy'), word = url.searchParams.get('pattern'), start = Number(url.searchParams.get('start')), count = Number(url.searchParams.get('pageLength'));
      const answer = (status, body) => ({ok: status === 200, status, text: async () => body, json: async () => body});
      if (url.pathname.endsWith('/suggest')) return answer(200, ['Berlin Mitte', 'BERLIN', 'Berlin'].map(value => ({kind: 'path', value, path: value})));
      asked.push(`${start}+${count}`);
      if (word === 'Malaria' && start <= 23 && start + count > 23) return answer(500, '');
      return answer(200, XML(Array.from({length: count}, (_, n) => `${word} ${start + n}`)));
    }};
  world.window = world;
  vm.runInNewContext(live, world);
  const books = [{id: 'wiki', title: 'Wiki', languages: ['deu']}], find = words => world.BothySearchLive.articles(words, books, 'de', undefined);
  const berlin = await find('berlin'), malaria = await find('Malaria'), numbers = malaria.items.map(item => Number(item.title.split(' ')[1]));
  check('the Library with a big book', [
    berlin.items.slice(0, 3).map(item => item.title).join() === 'Berlin,BERLIN,berlin 1' ? '' : `the exact name isn't first: ${berlin.items.slice(0, 3).map(item => item.title)}`,
    berlin.more ? '' : 'a total of 3,011 isn’t more than 25',
    numbers.length === 20 && new Set(numbers).size === 20 && numbers[0] === 1 && !numbers.includes(23) ? '' : `after an error: ${numbers}`,
    asked.slice(-5).sort().join() === ['1+5', '6+5', '11+5', '16+5', '21+5'].sort().join() ? '' : `the parts: ${asked.slice(-5)}`,
  ].filter(Boolean));
  process.exit(failed ? 1 : 0);
})().catch(error => { console.error(error); process.exit(1); });
