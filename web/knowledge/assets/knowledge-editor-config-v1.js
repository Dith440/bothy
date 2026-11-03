// CYBERDECK_KNOWLEDGE_EDITOR_CONFIG_V1
(function(){
  'use strict';
  var host=(window.location&&window.location.hostname)||'127.0.0.1';
  window.KNOWLEDGE_EDITOR_CONFIG={
    version:'1.0',
    port:8101,
    apiBase:'http://'+host+':8101',
    maxImageBytes:20971520
  };
})();
