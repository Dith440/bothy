/* BOTHY_UPLOAD_DIALOG_V1: the upload popup of the Media and Games pages.
 *
 * Pick files (or drop them), check what each one is (detected from the file type, and changeable per file), upload.
 * Files go one after another through BothyProtectedAPI.upload, which asks for the Settings PIN when it's needed. On the
 * Bothy itself, the file picker also shows plugged-in USB sticks, so films and games come straight from a stick.
 *
 *   BothyUploadDialog.open({
 *     title, lead, route: '/media/upload', param: 'category',
 *     choices: [{value, label}], detect: file => value or '', accept: '.mp4,.mkv,...',
 *     words: {...optional wording},
 *     done: results => {},           // after the last file, with [{name, ok, error}]
 *     usb: {list: async () => [{id, label, files: [{path, name, size, system}]}],
 *           import: async (driveId, [{path, system}], onProgress) => {}},  // optional: sticks in the Bothy
 *   });
 */
(function () {
  'use strict';
  if (window.BothyUploadDialog) return;

  var de = function () { return String(document.documentElement.lang || '').toLowerCase().indexOf('de') === 0; };
  var WORDS = {
    en: {pick: 'Choose files', drop: 'or drop them here. On the Bothy, the picker also shows USB sticks.',
         kind: 'What it is', choose: 'Choose…', upload: 'Upload', uploadN: 'Upload {n} files', cancel: 'Cancel',
         stop: 'Stop', done: 'Done', remove: 'Remove', waiting: 'Waiting', saved: 'Saved', stopped: 'Stopped',
         pickKind: 'Choose what each file is first.', empty: 'No files chosen yet.',
         summary: '{ok} of {n} saved.', failed: '{n} could not be saved.',
         usbTitle: 'On USB sticks in the Bothy', usbLooking: 'Looking for USB sticks…', usbNone: 'No USB stick with files for this page is plugged into the Bothy.',
         usbAgain: 'Look again', usbFailed: 'The USB sticks couldn’t be read.', usbFiles: '{n} files', addAll: 'Add all', showFiles: 'Show files', hideFiles: 'Hide files',
         add: 'Add', added: 'Added', usbTag: 'USB stick', copying: 'Copying…', fromHere: 'Or files from this device'},
    de: {pick: 'Dateien wählen', drop: 'oder hier ablegen. Auf dem Bothy zeigt die Auswahl auch USB-Sticks.',
         kind: 'Was es ist', choose: 'Wählen…', upload: 'Hochladen', uploadN: '{n} Dateien hochladen', cancel: 'Abbrechen',
         stop: 'Stoppen', done: 'Fertig', remove: 'Entfernen', waiting: 'Wartet', saved: 'Gespeichert', stopped: 'Gestoppt',
         pickKind: 'Wähle zuerst für jede Datei, was sie ist.', empty: 'Noch keine Dateien gewählt.',
         summary: '{ok} von {n} gespeichert.', failed: '{n} konnten nicht gespeichert werden.',
         usbTitle: 'Auf USB-Sticks im Bothy', usbLooking: 'Suche USB-Sticks…', usbNone: 'Im Bothy steckt kein USB-Stick mit passenden Dateien.',
         usbAgain: 'Erneut suchen', usbFailed: 'Die USB-Sticks konnten nicht gelesen werden.', usbFiles: '{n} Dateien', addAll: 'Alle hinzufügen', showFiles: 'Dateien zeigen', hideFiles: 'Dateien ausblenden',
         add: 'Hinzufügen', added: 'Hinzugefügt', usbTag: 'USB-Stick', copying: 'Wird kopiert…', fromHere: 'Oder Dateien von diesem Gerät'},
  };

  function size(bytes) {
    var units = ['B', 'KB', 'MB', 'GB', 'TB'], i = 0, n = bytes;
    while (n >= 1000 && i < units.length - 1) { n /= 1000; i++; }
    return (i ? n.toFixed(n < 10 ? 1 : 0) : n) + ' ' + units[i];
  }
  function el(tag, attrs, kids) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') node.textContent = attrs[k];
      else if (attrs[k] !== null && attrs[k] !== undefined && attrs[k] !== false) node.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    });
    (kids || []).forEach(function (kid) { if (kid) node.append(kid); });
    return node;
  }

  function open(options) {
    var w = Object.assign({}, WORDS[de() ? 'de' : 'en'], options.words || {});
    var fill = function (text, values) { return text.replace(/\{(\w+)\}/g, function (_, k) { return values[k]; }); };
    var rows = [];   // {file, kind, li, select, bar, status}
    var busy = false, controller = null;

    var input = el('input', {type: 'file', multiple: true, accept: options.accept || null, hidden: true});
    var pick = el('button', {type: 'button', class: 'cf-btn bud-pick', 'data-cd-icon': 'upload', text: w.pick});
    var drop = el('div', {class: 'bud-drop'}, [pick, el('p', {text: w.drop})]);
    var list = el('ul', {class: 'bud-list', 'aria-live': 'polite'});
    var note = el('p', {class: 'bud-note', role: 'status'});
    var cancel = el('button', {type: 'button', class: 'cf-btn', text: w.cancel});
    var go = el('button', {type: 'button', class: 'cf-btn primary', 'data-cd-icon': 'upload', text: w.upload, disabled: true});
    var usbBox = options.usb ? el('section', {class: 'bud-usb', 'aria-live': 'polite'}) : null;
    var dialog = el('dialog', {class: 'bud-dialog', 'aria-labelledby': 'budTitle'}, [
      el('div', {class: 'bud-card'}, [
        el('header', {class: 'bud-head'}, [el('h2', {id: 'budTitle', text: options.title}), options.lead ? el('p', {text: options.lead}) : null]),
        el('div', {class: 'bud-body'}, [usbBox, usbBox ? el('p', {class: 'bud-here', text: w.fromHere}) : null, drop, input, list, note]),
        el('footer', {class: 'bud-foot'}, [cancel, go]),
      ]),
    ]);

    function kindSelect(row) {
      var select = el('select', {'aria-label': w.kind + ': ' + row.file.name},
        [el('option', {value: '', text: w.choose})].concat(options.choices.map(function (c) { return el('option', {value: c.value, text: c.label}); })));
      select.value = row.kind || '';
      select.addEventListener('change', function () { row.kind = select.value; refresh(); });
      return select;
    }

    function addFiles(files, usb) {
      if (busy) return;
      [].forEach.call(files, function (file) {
        if (rows.some(function (r) { return r.file.name === file.name && r.file.size === file.size; })) return;
        var row = {file: file, kind: (usb && file.system) || (options.detect ? options.detect(file) || '' : ''),
                   usb: usb ? {mount: usb, path: file.path} : null};
        row.select = kindSelect(row);
        row.bar = el('span', {class: 'bud-bar'});
        row.status = el('span', {class: 'bud-status', text: w.waiting});
        var remove = el('button', {type: 'button', class: 'cf-btn bud-remove', 'aria-label': w.remove + ': ' + file.name, title: w.remove, 'data-cd-icon': 'close', text: '×'});
        remove.addEventListener('click', function () { rows = rows.filter(function (r) { return r !== row; }); row.li.remove(); refresh(); });
        row.remove = remove;
        row.li = el('li', {class: 'bud-row'}, [
          el('div', {class: 'bud-file'}, [el('strong', {text: file.name}),
            el('span', {text: size(file.size) + (usb ? ' · ' + w.usbTag : '')})]),
          row.select, remove,
          el('div', {class: 'bud-progress'}, [row.bar]), row.status,
        ]);
        rows.push(row);
        list.append(row.li);
      });
      refresh();
    }

    function refresh() {
      var waiting = rows.filter(function (r) { return !r.done; });
      var missing = waiting.some(function (r) { return !r.kind; });
      go.disabled = busy || !waiting.length || missing;
      go.textContent = waiting.length > 1 ? fill(w.uploadN, {n: waiting.length}) : w.upload;
      if (!busy) note.textContent = !rows.length ? w.empty : (missing ? w.pickKind : '');
      drop.hidden = busy;
    }

    function finish() {
      var ok = rows.filter(function (r) { return r.done === 'ok'; }).length;
      var bad = rows.filter(function (r) { return r.done === 'error'; }).length;
      note.textContent = fill(w.summary, {ok: ok, n: rows.length}) + (bad ? ' ' + fill(w.failed, {n: bad}) : '');
      cancel.textContent = w.done;
      if (options.done && ok) options.done(rows.map(function (r) { return {name: r.file.name, kind: r.kind, ok: r.done === 'ok', error: r.error}; }));
    }

    async function start() {
      busy = true;
      controller = new AbortController();
      cancel.textContent = w.stop;
      refresh();
      for (var i = 0; i < rows.length; i++) {
        var row = rows[i];
        if (row.done || row.usb) continue;
        row.select.disabled = true;
        row.remove.hidden = true;
        row.li.dataset.state = 'busy';
        try {
          var query = {};
          query[options.param] = row.kind;
          await window.BothyProtectedAPI.upload(options.route, row.file, {
            query: query, signal: controller.signal,
            onProgress: (function (r) { return function (loaded, total) {
              var pct = total ? Math.round(loaded / total * 100) : 0;
              r.bar.style.width = pct + '%';
              r.status.textContent = pct + '%';
            }; })(row),
          });
          row.done = 'ok';
          row.bar.style.width = '100%';
          row.status.textContent = w.saved;
          row.li.dataset.state = 'ok';
        } catch (error) {
          var stopped = error && error.data && error.data.cancelled;
          row.done = stopped ? '' : 'error';
          row.error = error.message;
          row.status.textContent = stopped ? w.stopped : error.message;
          row.li.dataset.state = stopped ? 'stopped' : 'error';
          if (stopped || (error && error.status === 0 && /PIN|entsperr|unlock/i.test(error.message))) break;
        }
      }
      if (!controller.signal.aborted) await copyFromUsb();
      busy = false;
      controller = null;
      rows.forEach(function (r) { if (!r.done) { r.select.disabled = false; r.remove.hidden = false; } });
      refresh();
      finish();
    }

    // Files on a USB stick in the Bothy are copied there, not sent through the browser: one job per stick.
    async function copyFromUsb() {
      var mounts = [];
      rows.forEach(function (r) { if (r.usb && !r.done && mounts.indexOf(r.usb.mount) < 0) mounts.push(r.usb.mount); });
      for (var m = 0; m < mounts.length; m++) {
        var group = rows.filter(function (r) { return r.usb && !r.done && r.usb.mount === mounts[m]; });
        group.forEach(function (r) { r.select.disabled = true; r.remove.hidden = true; r.li.dataset.state = 'busy'; r.status.textContent = w.copying; r.bar.style.width = '15%'; });
        try {
          await options.usb.import(mounts[m], group.map(function (r) { return {path: r.usb.path, system: r.kind}; }), function (done, total) {
            var pct = total ? Math.max(15, Math.round(done / total * 100)) : 15;
            group.forEach(function (r) { r.bar.style.width = pct + '%'; });
          });
          group.forEach(function (r) { r.done = 'ok'; r.bar.style.width = '100%'; r.status.textContent = w.saved; r.li.dataset.state = 'ok'; });
        } catch (error) {
          group.forEach(function (r) { r.done = 'error'; r.error = error.message; r.status.textContent = error.message; r.li.dataset.state = 'error'; });
        }
      }
    }

    async function lookForUsb() {
      usbBox.replaceChildren(el('h3', {text: w.usbTitle}), el('p', {class: 'bud-usb-note', text: w.usbLooking}));
      var drives;
      try { drives = await options.usb.list(); }
      catch (error) { drives = null; }
      var again = el('button', {type: 'button', class: 'cf-btn bud-usb-again', 'data-cd-icon': 'refresh', text: w.usbAgain});
      again.addEventListener('click', lookForUsb);
      var found = (drives || []).filter(function (d) { return d.files && d.files.length; });
      if (!found.length) {
        usbBox.replaceChildren(el('h3', {text: w.usbTitle}),
          el('div', {class: 'bud-usb-empty'}, [el('p', {class: 'bud-usb-note', text: drives ? w.usbNone : w.usbFailed}), again]));
        return;
      }
      var blocks = found.map(function (drive) {
        var files = el('ul', {class: 'bud-usb-files', hidden: true});
        drive.files.forEach(function (file) {
          var add = el('button', {type: 'button', class: 'cf-btn bud-usb-add', text: w.add});
          add.addEventListener('click', function () { addFiles([file], drive.id); add.disabled = true; add.textContent = w.added; });
          files.append(el('li', {}, [el('span', {class: 'bud-usb-name', text: file.name}), el('span', {class: 'bud-usb-size', text: size(file.size)}), add]));
        });
        var toggle = el('button', {type: 'button', class: 'cf-btn', text: w.showFiles});
        toggle.addEventListener('click', function () { files.hidden = !files.hidden; toggle.textContent = files.hidden ? w.showFiles : w.hideFiles; });
        var all = el('button', {type: 'button', class: 'cf-btn primary', 'data-cd-icon': 'add', text: w.addAll});
        all.addEventListener('click', function () {
          addFiles(drive.files, drive.id);
          files.querySelectorAll('.bud-usb-add').forEach(function (b) { b.disabled = true; b.textContent = w.added; });
        });
        return el('div', {class: 'bud-drive'}, [
          el('div', {class: 'bud-drive-head'}, [
            el('div', {class: 'bud-drive-name'}, [el('strong', {text: drive.label}), el('span', {text: fill(w.usbFiles, {n: drive.files.length})})]),
            el('div', {class: 'bud-drive-actions'}, [toggle, all]),
          ]),
          files,
        ]);
      });
      usbBox.replaceChildren.apply(usbBox, [el('div', {class: 'bud-usb-top'}, [el('h3', {text: w.usbTitle}), again])].concat(blocks));
    }

    pick.addEventListener('click', function () { input.click(); });
    input.addEventListener('change', function () { addFiles(input.files); input.value = ''; });
    drop.addEventListener('dragover', function (e) { e.preventDefault(); drop.classList.add('is-over'); });
    drop.addEventListener('dragleave', function () { drop.classList.remove('is-over'); });
    drop.addEventListener('drop', function (e) { e.preventDefault(); drop.classList.remove('is-over'); addFiles(e.dataTransfer.files); });
    go.addEventListener('click', start);
    cancel.addEventListener('click', function () { if (busy && controller) controller.abort(); else dialog.close(); });
    dialog.addEventListener('cancel', function (e) { if (busy) { e.preventDefault(); controller && controller.abort(); } });
    dialog.addEventListener('close', function () { if (controller) controller.abort(); dialog.remove(); });
    document.body.append(dialog);
    dialog.showModal();
    refresh();
    if (usbBox) lookForUsb();
    pick.focus();
    return dialog;
  }

  window.BothyUploadDialog = Object.freeze({open: open});
})();
