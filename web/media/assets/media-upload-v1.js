/* BOTHY_MEDIA_UPLOAD_V1: "Upload" on the Media page. Films, series, music, photos and recordings go into their folder
   of the library (through the Settings gateway, with the Settings PIN on other devices); the library is scanned after. */
(function () {
  'use strict';
  var de = function () { return String(document.documentElement.lang || '').toLowerCase().indexOf('de') === 0; };
  var VIDEO = /\.(mp4|m4v|mov|webm|mkv|avi|ts|m2ts|mts|mpg|mpeg)$/i;
  var AUDIO = /\.(mp3|m4a|aac|ogg|opus|wav|flac)$/i;
  var IMAGE = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;
  var SUBTITLE = /\.(srt|vtt)$/i;
  var EPISODE = /s\d{1,2}e\d{1,3}/i;

  function detect(file) {
    var name = file.name;
    if (VIDEO.test(name) || SUBTITLE.test(name)) return EPISODE.test(name) ? 'series' : 'movie';
    if (AUDIO.test(name)) return 'music';
    if (IMAGE.test(name)) return 'photo';
    return '';
  }

  function choices() {
    return de()
      ? [{value: 'movie', label: 'Film'}, {value: 'series', label: 'Serie'}, {value: 'music', label: 'Musik'},
         {value: 'photo', label: 'Foto'}, {value: 'recording', label: 'Aufnahme'}]
      : [{value: 'movie', label: 'Film'}, {value: 'series', label: 'Series episode'}, {value: 'music', label: 'Music'},
         {value: 'photo', label: 'Photo'}, {value: 'recording', label: 'Recording'}];
  }

  function openUpload() {
    window.BothyUploadDialog.open({
      title: de() ? 'Medien hochladen' : 'Upload media',
      lead: de()
        ? 'Filme, Serienfolgen, Musik, Fotos und Aufnahmen kommen in ihren Ordner der Mediathek. Serienfolgen mit S01E02 im Namen werden erkannt.'
        : 'Films, series episodes, music, photos and recordings go into their folder of the library. Episodes with S01E02 in the name are recognised.',
      route: '/media/upload',
      param: 'category',
      choices: choices(),
      detect: detect,
      accept: 'video/*,audio/*,image/*,.mkv,.avi,.ts,.m2ts,.mts,.srt,.vtt',
      done: function () { window.dispatchEvent(new CustomEvent('bothy:media-uploaded')); },
    });
  }

  function addButton() {
    var actions = document.querySelector('.media-hero-actions');
    if (!actions || document.getElementById('uploadMedia') || !window.BothyUploadDialog || !window.BothyProtectedAPI) return;
    var button = document.createElement('button');
    button.type = 'button';
    button.id = 'uploadMedia';
    button.className = 'media-btn';
    button.setAttribute('data-cd-icon', 'upload');
    button.innerHTML = '<span aria-hidden="true" class="media-icon">⇧</span><span></span>';
    var label = function () { button.lastChild.textContent = de() ? 'Hochladen' : 'Upload'; };
    label();
    window.addEventListener('bothyLanguageChanged', label);
    button.addEventListener('click', openUpload);
    var scan = document.getElementById('scanLibrary');
    actions.insertBefore(button, scan ? scan.nextSibling : null);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addButton);
  else addButton();
})();
