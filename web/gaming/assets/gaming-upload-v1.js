/* BOTHY_GAMES_UPLOAD_V1: "Add games" on the Games page: files from this device, or from a USB stick in the Bothy. Game files go into their system's folder (BIOS files into
   the BIOS folder), through the Settings gateway, with the Settings PIN on other devices; the library is scanned a few
   seconds after the last one, and the page shows the new games when that scan is done. */
(function () {
  'use strict';
  var de = function () { return String(document.documentElement.lang || '').toLowerCase().indexOf('de') === 0; };
  // The file types that only one system uses. .zip, .iso, .chd, .cue, .bin and .m3u fit several: the person chooses.
  var ONLY = {
    nes: ['.nes', '.unf', '.unif'], snes: ['.sfc', '.smc', '.fig', '.bs'], gb: ['.gb', '.gbc', '.dmg'], gba: ['.gba'],
    megadrive: ['.md', '.gen', '.smd', '.32x'], psx: ['.pbp'], gamecube: ['.gcm', '.rvz', '.gcz', '.ciso', '.wia'],
    n64: ['.z64', '.n64', '.v64'], ps2: ['.cso', '.isz', '.elf'],
  };
  var SYSTEMS = [
    ['nes', 'NES'], ['snes', 'SNES'], ['gb', 'Game Boy / Color'], ['gba', 'Game Boy Advance'], ['megadrive', 'Mega Drive / Genesis'],
    ['n64', 'Nintendo 64'], ['psx', 'PlayStation'], ['ps2', 'PlayStation 2'], ['gamecube', 'GameCube'],
  ];

  function detect(file) {
    var dot = file.name.lastIndexOf('.');
    var ext = dot >= 0 ? file.name.slice(dot).toLowerCase() : '';
    for (var system in ONLY) if (ONLY[system].indexOf(ext) >= 0) return system;
    if (/^(scph|bios|ps2-|sega_|bios7|bios9|gba_bios|syscard)/i.test(file.name) && (ext === '.bin' || ext === '.rom')) return 'bios';
    return '';
  }

  function choices() {
    return SYSTEMS.map(function (s) { return {value: s[0], label: s[1]}; })
      .concat([{value: 'bios', label: de() ? 'BIOS-Datei' : 'BIOS file'}]);
  }

  // After the uploads: wait for the library scan the Bothy starts, then show the games.
  async function followScan() {
    var refresh = function () { var b = document.getElementById('refreshLibraryBtn'); if (b) b.click(); };
    await new Promise(function (r) { setTimeout(r, 5000); });
    for (var i = 0; i < 90; i++) {
      try {
        var data = await (await fetch('/api/gaming/jobs', {cache: 'no-store'})).json();
        var busy = (data.jobs || []).some(function (job) { return job.kind === 'scan' && !/^(done|failed|error|cancelled)$/.test(String(job.state)); });
        if (!busy) break;
      } catch (error) { break; }
      await new Promise(function (r) { setTimeout(r, 2000); });
    }
    refresh();
  }

  // BOTHY_GAMES_ADD_V1: game files on USB sticks in the Bothy are copied on the device (one job per stick).
  var usb = {
    list: async function () {
      var mounts = (await (await fetch('/api/gaming/usb', {cache: 'no-store'})).json()).mounts || [];
      var drives = [];
      for (var i = 0; i < mounts.length; i++) {
        var data = await (await fetch('/api/gaming/usb/files?system=all&mount_id=' + encodeURIComponent(mounts[i].id), {cache: 'no-store'})).json();
        drives.push({id: mounts[i].id, label: mounts[i].label, files: data.files || []});
      }
      return drives;
    },
    import: async function (driveId, items, onProgress) {
      var started = await window.BothyProtectedAPI.request('/gaming/import', {body: JSON.stringify({mount_id: driveId, items: items})});
      var id = started.job && started.job.id;
      for (var n = 0; n < 1800 && id; n++) {
        await new Promise(function (r) { setTimeout(r, 1000); });
        var jobs = (await (await fetch('/api/gaming/jobs', {cache: 'no-store'})).json()).jobs || [];
        var job = jobs.filter(function (j) { return j.id === id; })[0];
        if (!job) continue;
        onProgress(Number(job.progress) || 0, Number(job.total) || 0, job.current || '');
        if (job.state === 'done') return job.result;
        if (job.state === 'failed') throw new Error(job.error || job.message || 'The copy failed.');
      }
    },
  };

  function openUpload() {
    window.BothyUploadDialog.open({
      title: de() ? 'Spiele hinzufügen' : 'Add games',
      lead: de()
        ? 'Spieldateien kommen in den Ordner ihres Systems. Bei .zip-, .iso-, .chd-, .cue- und .bin-Dateien wählst du das System selbst.'
        : 'Game files go into their system’s folder. For .zip, .iso, .chd, .cue and .bin files, choose the system yourself.',
      route: '/gaming/upload',
      param: 'system',
      choices: choices(),
      detect: detect,
      usb: usb,
      words: de() ? {upload: 'Hinzufügen', uploadN: '{n} Dateien hinzufügen'} : {upload: 'Add', uploadN: 'Add {n} files'},
      done: followScan,
    });
  }

  function addButton() {
    var actions = document.querySelector('.gaming-hero-actions');
    if (!actions || document.getElementById('uploadGamesBtn') || !window.BothyUploadDialog || !window.BothyProtectedAPI) return;
    var button = document.createElement('button');
    button.type = 'button';
    button.id = 'uploadGamesBtn';
    button.className = 'gaming-btn';
    button.setAttribute('data-cd-icon', 'upload');
    var label = function () { button.textContent = de() ? 'Spiele hinzufügen' : 'Add games'; };
    label();
    window.addEventListener('bothyLanguageChanged', label);
    button.addEventListener('click', openUpload);
    var scan = document.getElementById('scanLibraryBtn');
    actions.insertBefore(button, scan ? scan.nextSibling : null);
    // The separate USB import tab is replaced by this dialog: its sidebar entry goes (the panel stays for the page
    // script, which binds to it on start).
    var tab = document.querySelector('[data-gaming-tab="import"]');
    if (tab) { tab.hidden = true; tab.style.setProperty('display', 'none', 'important'); }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addButton);
  else addButton();
})();
