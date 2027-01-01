/* BOTHY_KNOWLEDGE_CONSTRUCTION_V1 */
/* BOTHY_KNOWLEDGE_CLOTHING_V1 */
/* BOTHY_KNOWLEDGE_TOOLS_REPAIR_V1 */
/* BOTHY_KNOWLEDGE_COMMUNICATIONS_TECHNICAL_V2 */
/* BOTHY_KNOWLEDGE_COMMUNICATIONS_V1 */
/* BOTHY_KNOWLEDGE_GARDENING_VISUAL_V1_1 */
// BOTHY_KNOWLEDGE_NAVIGATION_V1
// BOTHY_KNOWLEDGE_FOOD_VISUAL_V2
// BOTHY_KNOWLEDGE_HUB_SHELL_V1
// BOTHY_KNOWLEDGE_HUB_LAYOUT_FIX_V1
// BOTHY_KNOWLEDGE_HUB_SURFACE_ALIGNMENT_V1
// BOTHY_KNOWLEDGE_CONTENT_ENGINE_V1
// BOTHY_KNOWLEDGE_TRACKING_V1
// BOTHY_KNOWLEDGE_TRACKING_ATLAS_V2
// BOTHY_KNOWLEDGE_WATER_V1
// BOTHY_KNOWLEDGE_FIRE_V1
// BOTHY_KNOWLEDGE_KNOTS_V1
// BOTHY_KNOWLEDGE_MEDIA_V1
// BOTHY_KNOWLEDGE_RELOAD_FLASH_FIX_V1
// BOTHY_KNOWLEDGE_SILENT_BOOT_V2
// BOTHY_KNOWLEDGE_SECTION_BACK_V1
(function(){
  'use strict';
  if(window.__BOTHY_KNOWLEDGE_HUB_CONTENT_ENGINE_V1__) return;
  window.__BOTHY_KNOWLEDGE_HUB_CONTENT_ENGINE_V1__=true;

  const data=window.KNOWLEDGE_HUB_STRUCTURE;
  let published=window.KNOWLEDGE_HUB_CONTENT||{categories:{},sources:[],publishedCategoryIds:[]};
  if(!data||!Array.isArray(data.groups)||!Array.isArray(data.categories)){document.documentElement.dataset.khBoot='error';return;}

  // BOTHY_KNOWLEDGE_CUSTOM_STRUCTURE_V1: shelves and sections that packs add (written on this deck or shared by
  // others) join the built-in ones. A pack's category with a title is a shelf of its own; a section with a title
  // is a section of its own. Pages a pack adds to a shelf show as extra tabs (see tabs() and renderCategoryPage()).
  function addPackStructure(){
    const byId=new Map(data.categories.map(category=>[category.id,category]));
    for(const group of data.groups){
      group.categories=(group.categories||[]).map(item=>byId.get(typeof item==='string'?item:item.id)||item);
    }
    for(const [categoryId,entry] of Object.entries(published.categories||{})){
      if(!entry||typeof entry!=='object') continue;
      let category=byId.get(categoryId);
      if(!category){
        if(!entry.title) continue;
        const group=data.groups.find(item=>item.id===entry.group)||data.groups[data.groups.length-1];
        category={id:categoryId,icon:entry.icon||'guides',title:entry.title,description:entry.description||{en:'',de:''},
          sections:[],groupId:group.id,custom:true};
        data.categories.push(category);
        byId.set(categoryId,category);
        group.categories.push(category);
      }
      for(const [sectionId,section] of Object.entries(entry.sections||{})){
        if(section&&section.title&&!category.sections.some(item=>item.id===sectionId)){
          category.sections.push({id:sectionId,title:section.title,custom:true});
        }
      }
    }
  }
  addPackStructure();

  const $=(selector,root=document)=>root.querySelector(selector);
  const $$=(selector,root=document)=>Array.from(root.querySelectorAll(selector));
  const content=$('#khContent');
  const contentScroll=$('#khContentScroll');
  const navigation=$('#khNavigation');
  const search=$('#khSearch');
  const searchResults=$('#khSearchResults');
  const breadcrumb=$('#khBreadcrumb');
  const contextTitle=$('#khContextTitle');
  const textSize=$('#khTextSize');
  const homeButton=$('#khHomeButton');
  const toast=$('#khToast');

  const groups=new Map(data.groups.map(group=>[group.id,group]));
  // The content's indexes. indexContent() builds them again when the content is reloaded in place (edit mode).
  let categories,sources,verificationSources,categoryContent,allGuides,allTerms,allReferences,allSpecies,allKnots,allVisualGuides,guideMap,speciesMap,knotMap;
  function indexContent(){
    categories=new Map(data.categories.map(category=>[category.id,category]));
    sources=new Map((published.sources||[]).map(source=>[source.id,source]));
    verificationSources=new Map((published.verificationSources||[]).map(source=>[source.id,source]));
    categoryContent=new Map(Object.entries(published.categories||{}));
    allGuides=[];allTerms=[];allReferences=[];allSpecies=[];allKnots=[];allVisualGuides=[];
    for(const [categoryId,entry] of categoryContent){
      for(const guide of entry.guides||[]) allGuides.push({...guide,categoryId});
      for(const term of entry.lexicon||[]) allTerms.push({...term,categoryId});
      for(const reference of entry.references||[]) allReferences.push({...reference,categoryId});
      for(const species of entry.species||[]) allSpecies.push({...species,categoryId});
      for(const knot of entry.knotAtlas||[]) allKnots.push({...knot,categoryId});
      for(const visualGuide of entry.visualGuides||[]) allVisualGuides.push({...visualGuide,categoryId});
    }
    guideMap=new Map(allGuides.map(guide=>[`${guide.categoryId}/${guide.id}`,guide]));
    speciesMap=new Map(allSpecies.map(species=>[`${species.categoryId}/${species.id}`,species]));
    knotMap=new Map(allKnots.map(knot=>[`${knot.categoryId}/${knot.id}`,knot]));
  }
  indexContent();
  const collapsedGroups=new Set(readJson('knowledgeHub.collapsedGroups',[]));
  let morsePlayback=null;
  const MORSE_MAP={
    A:'.-',B:'-...',C:'-.-.',D:'-..',E:'.',F:'..-.',G:'--.',H:'....',I:'..',J:'.---',K:'-.-',L:'.-..',M:'--',N:'-.',O:'---',P:'.--.',Q:'--.-',R:'.-.',S:'...',T:'-',U:'..-',V:'...-',W:'.--',X:'-..-',Y:'-.--',Z:'--..',
    '0':'-----','1':'.----','2':'..---','3':'...--','4':'....-','5':'.....','6':'-....','7':'--...','8':'---..','9':'----.',
    '.':'.-.-.-',',':'--..--','?':'..--..','/':'-..-.','-':'-....-','=':'-...-','+':'.-.-.','(':'-.--.',')':'-.--.-','@':'.--.-.'
  };

  const ui={
    en:{
      sidebarKicker:'OFFLINE FIELD REFERENCE',sidebarTitle:'Knowledge',sidebarIntro:'Guides, explanations, profiles and references, and local source books, for field use.',searchPlaceholder:'Find a topic…',statusInUse:'Categories in use',statusSections:'Sections in use',statusOf:'{n} of {all}',statusNote:'Stored on this Bothy. Works without internet.',textSize:'Larger text',
      overview:'Overview',dashboard:'Dashboard',allGuides:'All entries',lexicons:'Lexicon',sourceLibrary:'Source library',
      dashboardKicker:'OFFLINE FIELD KNOWLEDGE',dashboardTitle:'Knowledge',dashboardLead:'Practical skills for life outdoors. Explore field guides, illustrated references and the original source books.',
      categories:'Categories',sections:'Sections',guides:'Entries',sources:'Sources',references:'References',terms:'Terms',offline:'Offline',ready:'Ready',
      quickAccess:'Quick access',quickNote:'Animal Tracking, Water, Fire & Heat, Knots & Rope, Shelter, and Food & Preservation are live. Other shortcuts open prepared category structures.',
      browseCategories:'Browse categories',browseLead:'Pick a topic to find entries and references. Empty topics are marked.',emptyHub:'No guides yet. Knowledge starts empty and is filled with knowledge packs: copy a pack into knowledge/packs in your content folder, using Files or a USB stick.',
      contentFormats:'Content formats',contentFormatsLead:'The same readable format will be reused as each category is filled.',
      formatGuides:'Practical guides',formatGuidesCopy:'Large numbered actions, original diagrams, checks, cautions, and source pages.',
      formatLexicons:'Identification lexicons',formatLexiconsCopy:'Regional track atlases, visual terminology, and comparison cards.',
      formatReference:'Reference tables',formatReferenceCopy:'Measurements, definitions, decision aids, and field records.',
      formatSources:'Source library',formatSourcesCopy:'Local PDFs with exact page ranges, paths, checksums, and limitations.',
      structureReady:'Reviewed categories live',structureReadyCopy:'The content engine, source links, guide layouts, bilingual text, and responsive views are now active.',structureStatus:'Tracking + Water + Fire + Knots + Shelter + Food + Navigation + Gardening + Communications + Tools + Construction + Clothing · 254 guides · 225 visual guide and atlas entries · 44 local PDFs',
      categoryOverview:'Sections',categoryGuides:'Entries',categoryLexicon:'Lexicon',categoryVisualGuides:'Illustrated guides',categoryReference:'Reference',categorySources:'Sources',categoryMedia:'Media',
      sectionReady:'Section ready',sectionReadyCopy:'Pick a section to see its entries.',
      categoryReadyCopy:'Entries, terms and sources on this topic.',
      noGuidesTitle:'No entries added yet',noGuidesCopy:'Write the first one with Edit, or bring in entries others have shared with Community.',
      noLexiconTitle:'No lexicon entries yet',noLexiconCopy:'Add terms with Edit, or get guide packs that bring their own.',
      noReferenceTitle:'Nothing to look up yet',noReferenceCopy:'Reference cards written for this shelf show up here.',
      noSourcesTitle:'No sources yet',noSourcesAllCopy:'Sources appear here once entries cite them.',noSourcesCopy:'Sources appear here once entries on this shelf cite them.',
      filterSearch:'Search',filterCategory:'Category',filterLanguage:'Language',allCategories:'All categories',allLanguages:'All languages',allSections:'All sections',
      name:'Name',type:'Type',status:'Status',empty:'Empty',preparedFolder:'Prepared folder',sourceFolderNote:'The persistent PDF folder is ready for future documents.',
      uploadPackZip:'Upload pack ZIP',guidePageTitle:'All entries',guidePageLead:'Every entry on this Bothy: written here, or brought in from the community collection.',
      lexiconPageTitle:'Lexicon',lexiconPageLead:'Terms and what they mean, from every shelf.',
      sourcePageTitle:'Source library',sourcePageLead:'The books, documents and websites the entries cite. Their PDFs come with the packs.',
      entries:'entries',noEntries:'0 entries',
      sectionTemplateTitle:'Content slots',sectionTemplateLead:'The page structure is ready. Each slot stays empty until reviewed material is added.',
      slotGuide:'Step-by-step guides',slotGuideCopy:'Task-oriented instructions with one action per step and large supporting visuals.',
      slotQuick:'Quick reference',slotQuickCopy:'Compact facts that remain readable without opening a full guide.',
      slotTrouble:'Troubleshooting',slotTroubleCopy:'Common failures, checks, alternatives, and clear stop conditions.',
      slotSource:'Sources',slotSourceCopy:'Exact document, page, author, date, license, and verification status.',
      contentStatus:'Content status',contentStatusCopy:'This section has no published guidance yet.',sourceCoverage:'Source coverage',sourceCoverageCopy:'No entry in this section cites a source yet.',
      searchNoResults:'No matching categories, sections, guides, illustrated guides, references, track entries, or knot entries.',searchResultsLabel:'Search results',
      breadcrumbHome:'Knowledge',structure:'Structure',largerTextOn:'Larger text enabled',largerTextOff:'Default text size restored',
      folder:'Folder',planned:'No entries yet',populated:'Entries available',categoryShell:'Category shell',subsection:'Subsection',
      lexiconFood:'Food illustrated guides',lexiconGardening:'Gardening illustrated guides',lexiconKnots:'Knot lexicon',lexiconPlants:'Plant & herb lexicon',lexiconMushrooms:'Mushroom lexicon',lexiconTracks:'Track atlas',lexiconMeasures:'Measurement reference',
      viewStructure:'Open structure',guideCount:'entries',sourceCount:'sources',referenceCount:'references',rootFolder:'/data/knowledge/pdfs/inbox/',
      pilotLive:'First reviewed category',pilotLiveCopy:'Animal Tracking now combines method guides with a practical DACH starter atlas.',startHere:'Start here',openGuide:'Open entry',
      draftBadge:'Draft',draftTitle:'Not finished yet: the author still marks it as a draft.',kind_howto:'How-to',kind_explainer:'Explainer',kind_profile:'Profile',kind_reference:'Reference card',allKinds:'All',keyFacts:'Key facts',tableTitle:'Table',seeAlso:'See also',callout_info:'Good to know',callout_tip:'Tip',callout_caution:'Caution',callout_danger:'Danger',linkEntry:'Entry',linkPage:'On this Bothy',linkWeb:'Website',albumTitle:'Album',pictureSingular:'picture',picturePlural:'pictures',enlarge:'Enlarge',morePicturesLeft:'Pictures before',morePicturesRight:'More pictures',previousPicture:'Previous picture',nextPicture:'Next picture',closeAlbum:'Close',qaTitle:'Questions',quoteTitle:'From a source',featuresTitle:'Features',lookalikesTitle:'Look-alikes: how to tell them apart',seasonTitle:'Season calendar',comparisonTitle:'Comparison',optionWhat:'What it is',optionGood:'Good for',optionBad:'Downsides',optionWhen:'Choose it when',mediaTitle:'Video and audio',clipMissing:'This clip isn’t in this shelf’s media folder on this Bothy.',clipElsewhere:'Plays on a Bothy that has this clip in the shelf’s media folder.',placesTitle:'Places',openInMaps:'Open in Maps',monthLetters:'J,F,M,A,M,J,J,A,S,O,N,D',monthNames:'January,February,March,April,May,June,July,August,September,October,November,December',practicalGuide:'Practical guide',outcome:'Outcome',duration:'Time',level:'Level',whatYouNeed:'What you need',caution:'Field caution',stepsTitle:'Steps',resultCheck:'Check your result',commonMistakes:'Common mistakes',sourcesAndPages:'Sources and page ranges',
      backToTopic:'Back to',backToSection:'Back to section',guideNotFound:'The requested entry was not found.',openSource:'Open source',sourceAvailable:'PDF available',sourceMissing:'PDF not installed',sourceChecking:'Checking PDF…',
      localPath:'Local path',methodology:'Scope',region:'Region',pages:'Pages',expectedPath:'Expected path',sourceSingular:'Source',guideSingular:'Entry',sectionSingular:'Section',categorySingular:'Category',termSingular:'Term',referenceSingular:'Reference',entrySingular:'entry',lexiconCardCopy:'Terms and what they mean.',
      editorialLimit:'Editorial limit',trackingTerms:'Track terminology',trackingTermsLead:'Use consistent terms when documenting a trail.',referenceLead:'Numbers, codes and tables to look up.',
      sourceFolderReady:'Persistent source folder',sourceFolderReadyCopy:'Knowledge PDFs are stored outside the interface so website updates and rollbacks do not remove them.',
      officialChecks:'Official verification',officialChecksLead:'Current public-health and civil-protection sources used to verify safety-critical instructions.',openOnline:'Open official source',reviewedOn:'Reviewed',onlineSource:'Online verification',lexiconWater:'Water terminology',visualGuideCount:'illustrated guides',pdfPage:'PDF page',openVisualGuide:'Open illustrated guide',
      calculatorVolume:'Water volume',calculatorConcentration:'Bleach concentration',calculatorCondition:'Water condition',calculatorClear:'Clear water',calculatorCloudy:'Cloudy, colored, or very cold',calculatorDose:'Emergency dose',calculatorAdd:'Add',calculatorDrops:'drops',calculatorWait:'Mix well and wait at least 30 minutes.',calculatorLabelFirst:'Use the product label or local authority instructions first. This fallback applies only to plain, unscented liquid bleach with no additives.',calculatorInvalid:'Enter a water volume from 0.5 to 1000 liters.',calculatorNotChemical:'Bleach does not make water contaminated by fuel, toxic chemicals, heavy metals, salt, or radioactive material safe.',localDocuments:'Books and documents',
      trackAtlas:'Track atlas',trackAtlasLead:'Compare common DACH tracks by shape, size, toes, claws, trail pattern, and likely look-alikes.',atlasEntries:'track entries',atlasStarter:'DACH starter atlas',openTrack:'Open track entry',fieldMarks:'Identification marks',lookAlikes:'Common look-alikes',trailPattern:'Trail pattern',quickIdentification:'Quick identification',sizeLabel:'Typical size',toesLabel:'Toes / hoof',clawsLabel:'Claws',shapeLabel:'Overall shape',confidenceWarning:'Do not confirm a species from one print. Compare several prints, measurements, gait, substrate, habitat, and associated sign.',backToAtlas:'Back to track atlas',sourceBasis:'Editorial source basis',recommendedAtlas:'Free regional reference',isbn:'Format',speciesNotFound:'The requested track entry was not found.',groupOverview:'Category group',groupLead:'The shelves in this group.',compareWith:'Compare with',trackAtlasCount:'10 DACH starter entries',knotAtlas:'Knot atlas',knotAtlasLead:'Choose a knot by purpose, then open the full practical guide for large steps, checks, and limits.',knotEntries:'knot entries',openKnot:'Open knot guide',knotPurpose:'Purpose',knotDifficulty:'Difficulty',knotSourceNote:'Locally extracted source illustrations from the reviewed knot PDF.'
    },
    de:{
      sidebarKicker:'OFFLINE-FELDREFERENZ',sidebarTitle:'Wissen',sidebarIntro:'Anleitungen, Erklärungen, Steckbriefe und Nachschlagewerke, dazu lokale Quellbücher, für den Einsatz draußen.',searchPlaceholder:'Thema finden…',statusInUse:'Genutzte Kategorien',statusSections:'Genutzte Bereiche',statusOf:'{n} von {all}',statusNote:'Auf diesem Bothy gespeichert. Funktioniert ohne Internet.',textSize:'Größere Schrift',
      overview:'Übersicht',dashboard:'Startseite',allGuides:'Alle Einträge',lexicons:'Lexikon',sourceLibrary:'Quellenbibliothek',
      dashboardKicker:'OFFLINE-FELDWISSEN',dashboardTitle:'Wissen',dashboardLead:'Praktisches Wissen für draußen. Entdecke Anleitungen, Bildreferenzen und die ursprünglichen Quellenbücher.',
      categories:'Kategorien',sections:'Bereiche',guides:'Einträge',sources:'Quellen',references:'Referenzen',terms:'Begriffe',offline:'Offline',ready:'Bereit',
      quickAccess:'Schnellzugriff',quickNote:'Tierspuren, Wasser, Feuer & Wärme, Knoten & Seiltechnik, Unterkunft sowie Nahrung & Konservierung sind verfügbar. Andere Verknüpfungen öffnen vorbereitete Kategorien.',
      browseCategories:'Kategorien durchsuchen',browseLead:'Wähle ein Thema, um Einträge und Referenzen zu finden. Leere Themen sind markiert.',emptyHub:'Noch keine Anleitungen. Wissen startet leer und wird mit Wissenspaketen gefüllt: Kopiere ein Paket über Dateien oder einen USB-Stick nach knowledge/packs in deinem Inhaltsordner.',
      contentFormats:'Inhaltsformate',contentFormatsLead:'Dasselbe gut lesbare Format wird für jede weitere Kategorie wiederverwendet.',
      formatGuides:'Praktische Anleitungen',formatGuidesCopy:'Große nummerierte Handlungen, eigene Diagramme, Prüfungen, Warnungen und Quellseiten.',
      formatLexicons:'Bestimmungslexika',formatLexiconsCopy:'Regionale Spurenatlanten, visuelle Begriffe und Vergleichskarten.',
      formatReference:'Referenztabellen',formatReferenceCopy:'Messungen, Definitionen, Entscheidungshilfen und Feldberichte.',
      formatSources:'Quellenbibliothek',formatSourcesCopy:'Lokale PDFs mit exakten Seitenbereichen, Pfaden, Prüfsummen und Einschränkungen.',
      structureReady:'Geprüfte Kategorien aktiv',structureReadyCopy:'Inhaltsmodul, Quellenlinks, Anleitungsseiten, zweisprachiger Text und responsive Ansichten sind aktiv.',structureStatus:'Tierspuren + Wasser + Feuer + Knoten + Unterkunft + Nahrung + Navigation + Gartenbau + Kommunikation + Werkzeuge + Bauen + Kleidung · 254 Anleitungen · 225 Bildanleitungs- und Atlas-Einträge · 44 lokale PDFs',
      categoryOverview:'Bereiche',categoryGuides:'Einträge',categoryLexicon:'Lexikon',categoryVisualGuides:'Bildanleitungen',categoryReference:'Referenz',categorySources:'Quellen',categoryMedia:'Medien',
      sectionReady:'Bereich vorbereitet',sectionReadyCopy:'Wähle einen Bereich, um seine Einträge zu sehen.',
      categoryReadyCopy:'Einträge, Begriffe und Quellen zu diesem Thema.',
      noGuidesTitle:'Noch keine Einträge',noGuidesCopy:'Schreibe den ersten mit Bearbeiten oder hole Einträge, die andere geteilt haben, über Community.',
      noLexiconTitle:'Noch keine Lexikoneinträge',noLexiconCopy:'Füge mit „Bearbeiten“ Begriffe hinzu, oder hol dir Anleitungspakete, die welche mitbringen.',
      noReferenceTitle:'Noch nichts zum Nachschlagen',noReferenceCopy:'Nachschlagekarten, die für dieses Regal geschrieben werden, erscheinen hier.',
      noSourcesTitle:'Noch keine Quellen',noSourcesAllCopy:'Quellen erscheinen hier, sobald Einträge sie zitieren.',noSourcesCopy:'Quellen erscheinen hier, sobald Einträge in diesem Regal sie zitieren.',
      filterSearch:'Suchen',filterCategory:'Kategorie',filterLanguage:'Sprache',allCategories:'Alle Kategorien',allLanguages:'Alle Sprachen',allSections:'Alle Bereiche',
      name:'Name',type:'Typ',status:'Status',empty:'Leer',preparedFolder:'Vorbereiteter Ordner',sourceFolderNote:'Der dauerhafte PDF-Ordner ist für spätere Dokumente bereit.',
      uploadPackZip:'Paket-ZIP hochladen',guidePageTitle:'Alle Einträge',guidePageLead:'Jeder Eintrag auf diesem Bothy: hier geschrieben oder aus der Community-Sammlung geholt.',
      lexiconPageTitle:'Lexikon',lexiconPageLead:'Begriffe und was sie bedeuten, aus allen Regalen.',
      sourcePageTitle:'Quellenbibliothek',sourcePageLead:'Die Bücher, Dokumente und Websites, die die Einträge zitieren. Ihre PDFs kommen mit den Paketen.',
      entries:'Einträge',noEntries:'0 Einträge',
      sectionTemplateTitle:'Inhaltsplätze',sectionTemplateLead:'Die Seitenstruktur ist bereit. Jeder Platz bleibt leer, bis geprüftes Material hinzugefügt wird.',
      slotGuide:'Schritt-für-Schritt-Anleitungen',slotGuideCopy:'Aufgabenbezogene Anweisungen mit einer Handlung pro Schritt und großen Bildern.',
      slotQuick:'Schnellreferenz',slotQuickCopy:'Kompakte Fakten, die ohne vollständige Anleitung lesbar bleiben.',
      slotTrouble:'Fehlerhilfe',slotTroubleCopy:'Häufige Fehler, Prüfungen, Alternativen und klare Abbruchkriterien.',
      slotSource:'Quellen',slotSourceCopy:'Exaktes Dokument, Seite, Autor, Datum, Lizenz und Prüfstatus.',
      contentStatus:'Inhaltsstatus',contentStatusCopy:'Für diesen Bereich gibt es noch keine veröffentlichte Anleitung.',sourceCoverage:'Quellenabdeckung',sourceCoverageCopy:'Noch kein Eintrag in diesem Bereich zitiert eine Quelle.',
      searchNoResults:'Keine passenden Kategorien, Bereiche, Anleitungen, Bildanleitungen, Referenzen, Spuren- oder Knoteneinträge.',searchResultsLabel:'Suchergebnisse',
      breadcrumbHome:'Wissen',structure:'Struktur',largerTextOn:'Größere Schrift aktiviert',largerTextOff:'Standard-Schriftgröße wiederhergestellt',
      folder:'Ordner',planned:'Noch keine Einträge',populated:'Einträge vorhanden',categoryShell:'Kategoriegerüst',subsection:'Unterbereich',
      lexiconFood:'Bebilderte Lebensmittel-Anleitungen',lexiconKnots:'Knotenlexikon',lexiconPlants:'Pflanzen- & Kräuterlexikon',lexiconMushrooms:'Pilzlexikon',lexiconTracks:'Spurenatlas',lexiconMeasures:'Messwertreferenz',
      viewStructure:'Struktur öffnen',guideCount:'Einträge',sourceCount:'Quellen',referenceCount:'Referenzen',rootFolder:'/data/knowledge/pdfs/inbox/',
      pilotLive:'Erste geprüfte Kategorie',pilotLiveCopy:'Tierspuren verbindet jetzt Methodenanleitungen mit einem praktischen DACH-Startatlas.',startHere:'Hier beginnen',openGuide:'Eintrag öffnen',
      draftBadge:'Entwurf',draftTitle:'Noch nicht fertig: die Person, die sie schreibt, führt sie noch als Entwurf.',kind_howto:'Anleitung',kind_explainer:'Hintergrund',kind_profile:'Steckbrief',kind_reference:'Nachschlagen',allKinds:'Alle',keyFacts:'Steckbrief',tableTitle:'Tabelle',seeAlso:'Siehe auch',callout_info:'Gut zu wissen',callout_tip:'Tipp',callout_caution:'Vorsicht',callout_danger:'Gefahr',linkEntry:'Eintrag',linkPage:'Auf diesem Bothy',linkWeb:'Website',albumTitle:'Album',pictureSingular:'Bild',picturePlural:'Bilder',enlarge:'Vergrößern',morePicturesLeft:'Bilder davor',morePicturesRight:'Weitere Bilder',previousPicture:'Vorheriges Bild',nextPicture:'Nächstes Bild',closeAlbum:'Schließen',qaTitle:'Fragen',quoteTitle:'Aus einer Quelle',featuresTitle:'Merkmale',lookalikesTitle:'Verwechslungen: so unterscheidest du sie',seasonTitle:'Jahreskalender',comparisonTitle:'Vergleich',optionWhat:'Was es ist',optionGood:'Gut für',optionBad:'Nachteile',optionWhen:'Wählen, wenn',mediaTitle:'Video und Audio',clipMissing:'Dieser Clip liegt auf diesem Bothy nicht im Medienordner des Regals.',clipElsewhere:'Läuft auf einem Bothy, das diesen Clip im Medienordner des Regals hat.',placesTitle:'Orte',openInMaps:'In Karten öffnen',monthLetters:'J,F,M,A,M,J,J,A,S,O,N,D',monthNames:'Januar,Februar,März,April,Mai,Juni,Juli,August,September,Oktober,November,Dezember',practicalGuide:'Praktische Anleitung',outcome:'Ergebnis',duration:'Zeit',level:'Niveau',whatYouNeed:'Benötigt',caution:'Warnung fürs Feld',stepsTitle:'Schritte',resultCheck:'Ergebnis prüfen',commonMistakes:'Häufige Fehler',sourcesAndPages:'Quellen und Seitenbereiche',
      backToTopic:'Zurück zu',backToSection:'Zurück zum Bereich',guideNotFound:'Der gesuchte Eintrag wurde nicht gefunden.',openSource:'Quelle öffnen',sourceAvailable:'PDF verfügbar',sourceMissing:'PDF nicht installiert',sourceChecking:'PDF wird geprüft…',
      localPath:'Lokaler Pfad',methodology:'Umfang',region:'Region',pages:'Seiten',expectedPath:'Erwarteter Pfad',sourceSingular:'Quelle',guideSingular:'Eintrag',sectionSingular:'Bereich',categorySingular:'Kategorie',termSingular:'Begriff',referenceSingular:'Referenz',entrySingular:'Eintrag',lexiconCardCopy:'Begriffe und was sie bedeuten.',
      editorialLimit:'Redaktionelle Grenze',trackingTerms:'Spurenbegriffe',trackingTermsLead:'Nutze beim Dokumentieren einer Fährte einheitliche Begriffe.',referenceLead:'Zahlen, Codes und Tabellen zum Nachschlagen.',
      sourceFolderReady:'Dauerhafter Quellenordner',sourceFolderReadyCopy:'Wissens-PDFs liegen außerhalb der Oberfläche, damit Updates und Rollbacks sie nicht entfernen.',
      officialChecks:'Amtliche Prüfung',officialChecksLead:'Aktuelle Quellen aus Gesundheits- und Bevölkerungsschutz zur Prüfung sicherheitskritischer Anweisungen.',openOnline:'Amtliche Quelle öffnen',reviewedOn:'Geprüft',onlineSource:'Online-Prüfquelle',lexiconWater:'Wasserbegriffe',visualGuideCount:'Bildanleitungen',pdfPage:'PDF-Seite',openVisualGuide:'Bildanleitung öffnen',
      calculatorVolume:'Wassermenge',calculatorConcentration:'Bleichmittelkonzentration',calculatorCondition:'Wasserzustand',calculatorClear:'Klares Wasser',calculatorCloudy:'Trüb, gefärbt oder sehr kalt',calculatorDose:'Notfalldosis',calculatorAdd:'Zugeben',calculatorDrops:'Tropfen',calculatorWait:'Gut mischen und mindestens 30 Minuten warten.',calculatorLabelFirst:'Zuerst Produktetikett oder örtliche Behördenanweisung befolgen. Diese Ersatzdosis gilt nur für einfache, unparfümierte Flüssigbleiche ohne Zusätze.',calculatorInvalid:'Eine Wassermenge von 0,5 bis 1000 Litern eingeben.',calculatorNotChemical:'Bleiche macht Wasser mit Kraftstoff, giftigen Chemikalien, Schwermetallen, Salz oder radioaktiven Stoffen nicht sicher.',localDocuments:'Bücher und Dokumente',
      trackAtlas:'Spurenatlas',trackAtlasLead:'Vergleiche häufige DACH-Spuren nach Form, Größe, Zehen, Krallen, Spurbild und typischen Verwechslungspartnern.',atlasEntries:'Spureneinträge',atlasStarter:'DACH-Startatlas',openTrack:'Spureneintrag öffnen',fieldMarks:'Bestimmungsmerkmale',lookAlikes:'Häufige Verwechslungen',trailPattern:'Spurbild',quickIdentification:'Schnellbestimmung',sizeLabel:'Typische Größe',toesLabel:'Zehen / Schalen',clawsLabel:'Krallen',shapeLabel:'Gesamtform',confidenceWarning:'Bestätige keine Art aus einem Einzelabdruck. Vergleiche mehrere Trittsiegel, Maße, Gangart, Untergrund, Lebensraum und Begleitzeichen.',backToAtlas:'Zurück zum Spurenatlas',sourceBasis:'Redaktionelle Quellengrundlage',recommendedAtlas:'Kostenlose Regionalreferenz',isbn:'Format',speciesNotFound:'Der angeforderte Spureneintrag wurde nicht gefunden.',groupOverview:'Kategoriegruppe',groupLead:'Die Regale dieser Gruppe.',compareWith:'Vergleichen mit',trackAtlasCount:'10 DACH-Starteinträge',knotAtlas:'Knotenatlas',knotAtlasLead:'Knoten nach Zweck auswählen und die vollständige praktische Anleitung mit großen Schritten, Prüfungen und Grenzen öffnen.',knotEntries:'Knoteneinträge',openKnot:'Knotenanleitung öffnen',knotPurpose:'Zweck',knotDifficulty:'Schwierigkeit',knotSourceNote:'Lokal extrahierte Quellabbildungen aus der geprüften Knoten-PDF.'
    }
  };

  let currentLang=getLang();
  let currentRoute=parseRoute();
  let toastTimer=0;

  function getLang(){
    try{return String(localStorage.getItem('bothy.lang')||document.documentElement.lang||'en').toLowerCase().startsWith('de')?'de':'en';}
    catch(_){return'en';}
  }
  function tr(key){return ui[currentLang]?.[key]??ui.en[key]??key;}
  // A text in the chosen language, else in the other one (a guide may be written in one language only; the editor
  // saves the missing one as an empty string). Plain values are shown as they are.
  function label(value){
    if(value&&typeof value==='object')return value[currentLang]||value.en||value.de||'';
    return String(value??'');
  }
  function escapeHtml(value){return String(value??'').replace(/[&<>'"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[ch]));}
  // Packs come from other people: an address in one may be a page of this Bothy or a website, never a script.
  function pageUrl(value){
    const url=String(value??''),scheme=url.replace(/[\x00-\x20]/g,'').match(/^([^/?#]*?):/);
    return scheme&&!/^https?$/i.test(scheme[1])?'#':url;
  }
  function icon(name,className=''){return `<svg class="kh-icon ${className}" aria-hidden="true"><use href="#kh-icon-${escapeHtml(name)}"></use></svg>`;}
  function readJson(key,fallback){try{const raw=localStorage.getItem(key);return raw?JSON.parse(raw):fallback;}catch(_){return fallback;}}
  function writeJson(key,value){try{localStorage.setItem(key,JSON.stringify(value));}catch(_){}}
  const SINGULAR={guides:'guideSingular',sections:'sectionSingular',categories:'categorySingular',terms:'termSingular',references:'referenceSingular',sources:'sourceSingular',entries:'entrySingular'};
  function countOf(n,key){
    const word=tr(n===1&&SINGULAR[key]?SINGULAR[key]:key);
    return `${n} ${currentLang==='en'?word.toLowerCase():word}`;
  }
  function slugPath(category){return `/data/knowledge/pdfs/${category.id}/`;}
  function categoryGroup(category){return groups.get(category.groupId);}
  function contentFor(categoryId){return categoryContent.get(categoryId)||null;}
  function guidesFor(categoryId,sectionId=''){return allGuides.filter(guide=>guide.categoryId===categoryId&&(!sectionId||guide.sectionId===sectionId));}
  function referencesFor(categoryId,sectionId=''){return allReferences.filter(ref=>ref.categoryId===categoryId&&(!sectionId||ref.sectionId===sectionId));}
  function speciesFor(categoryId){return allSpecies.filter(species=>species.categoryId===categoryId);}
  function knotsFor(categoryId){return allKnots.filter(knot=>knot.categoryId===categoryId);}
  function termsFor(categoryId){return allTerms.filter(term=>term.categoryId===categoryId);}
  // Entries of the kind "reference card": the Reference tab lists them, next to the tables a pack may bring.
  function referenceCardsFor(categoryId){return guidesFor(categoryId).filter(guide=>entryKind(guide)==='reference');}
  function lexiconCount(categoryId){return (contentFor(categoryId)?.visualGuides||[]).length+termsFor(categoryId).length+speciesFor(categoryId).length+knotsFor(categoryId).length;}
  function referencesForCategory(categoryId){return allReferences.filter(reference=>reference.categoryId===categoryId);}
  function categorySourceList(categoryId){const entry=contentFor(categoryId);return (entry?.sourceIds||[]).map(id=>sources.get(id)).filter(Boolean);}
  function categoryVerificationSourceList(categoryId){const entry=contentFor(categoryId);return (entry?.verificationSourceIds||[]).map(id=>verificationSources.get(id)).filter(Boolean);}
  function sectionOf(categoryId,sectionId){return categories.get(categoryId)?.sections.find(section=>section.id===sectionId)||null;}
  function activeCategoryId(){return currentRoute.categoryId||'';}

  function parseRoute(hash=location.hash){
    const raw=(hash||'#/dashboard').replace(/^#\/?/,'');
    const parts=raw.split('/').filter(Boolean);
    if(parts[0]==='group'&&groups.has(parts[1])) return {type:'group',groupId:parts[1]};
    if(parts[0]==='category'&&categories.has(parts[1])) return {type:'category',categoryId:parts[1],tab:['overview','guides','lexicon','reference','media','sources'].includes(parts[2])||/^page-[a-z0-9-]+$/.test(parts[2]||'')?parts[2]:'overview'};
    if(parts[0]==='section'&&categories.has(parts[1])){
      const category=categories.get(parts[1]);
      if(category.sections.some(section=>section.id===parts[2])) return {type:'section',categoryId:parts[1],sectionId:parts[2]};
    }
    if(parts[0]==='guide'&&guideMap.has(`${parts[1]}/${parts[2]}`)) return {type:'guide',categoryId:parts[1],guideId:parts[2]};
    if(parts[0]==='species'&&speciesMap.has(`${parts[1]}/${parts[2]}`)) return {type:'species',categoryId:parts[1],speciesId:parts[2]};
    if(['dashboard','guides','lexicons','sources'].includes(parts[0])) return {type:parts[0]};
    return {type:'dashboard'};
  }
  function routeHash(route){
    if(route.type==='group') return `#/group/${route.groupId}`;
    if(route.type==='category') return `#/category/${route.categoryId}/${route.tab||'overview'}`;
    if(route.type==='section') return `#/section/${route.categoryId}/${route.sectionId}`;
    if(route.type==='guide') return `#/guide/${route.categoryId}/${route.guideId}`;
    if(route.type==='species') return `#/species/${route.categoryId}/${route.speciesId}`;
    return `#/${route.type||'dashboard'}`;
  }
  function go(route){
    const next=routeHash(route);
    if(location.hash===next){currentRoute=parseRoute();render();return;}
    location.hash=next;
  }

  // The Status dropdown: what's in Knowledge here, in the same tiles as the other pages' Status.
  function renderStatus(){
    const panel=$('#khStatusPanel');
    if(!panel)return;
    const inUse=new Set(allGuides.map(guide=>guide.categoryId));
    const sectionsInUse=new Set(allGuides.filter(guide=>sectionOf(guide.categoryId,guide.sectionId)).map(guide=>`${guide.categoryId}/${guide.sectionId}`));
    const sectionTotal=data.categories.reduce((sum,category)=>sum+category.sections.length,0);
    const part=(n,all)=>tr('statusOf').replace('{n}',n).replace('{all}',all);
    const tile=(name,value)=>`<div><span>${escapeHtml(name)}</span><strong>${escapeHtml(value)}</strong></div>`;
    panel.dataset.categories=String(data.categories.length);
    panel.innerHTML=`<div class="kh-status-grid">${tile(tr('guides'),String(allGuides.length))}${tile(tr('sources'),String(sources.size))}${tile(tr('statusInUse'),part(inUse.size,data.categories.length))}${tile(tr('statusSections'),part(sectionsInUse.size,sectionTotal))}</div><p class="kh-status-note">${escapeHtml(tr('statusNote'))}</p>`;
    panel.hidden=false;
  }

  function applyStaticI18n(){
    renderStatus();
    $$('[data-kh-i18n]').forEach(el=>{const key=el.dataset.khI18n;if(ui[currentLang]?.[key])el.textContent=tr(key);});
    $$('[data-kh-i18n-placeholder]').forEach(el=>{const key=el.dataset.khI18nPlaceholder;if(ui[currentLang]?.[key])el.placeholder=tr(key);});
    search.setAttribute('aria-label',tr('searchPlaceholder'));
    document.documentElement.lang=currentLang;
  }

  function navButton(routeKey,title,iconName,count){
    const active=currentRoute.type===routeKey;
    return `<button data-case-side-item="1" class="kh-nav-item${active?' active':''}" type="button" aria-label="${escapeHtml(title)}" data-route="${routeHash({type:routeKey})}"${active?' aria-current="page"':''}>${icon(iconName)}<span>${escapeHtml(title)}</span><small>${escapeHtml(count)}</small></button>`;
  }

  function renderNavigation(){
    const activeId=activeCategoryId();
    const lexiconTotal=allTerms.length+allSpecies.length+allKnots.length+allVisualGuides.length;
    const overview=`<div class="kh-nav-overview"><p class="kh-nav-label">${escapeHtml(tr('overview'))}</p>${navButton('dashboard',tr('dashboard'),'dashboard',String(data.categories.length))}${navButton('guides',tr('allGuides'),'guides',String(allGuides.length))}${lexiconTotal||currentRoute.type==='lexicons'?navButton('lexicons',tr('lexicons'),'lexicon',String(lexiconTotal)):''}${navButton('sources',tr('sourceLibrary'),'sources',String(sources.size))}</div>`;
    const groupMarkup=data.groups.map(group=>{
      const isActive=group.categories.some(category=>category.id===activeId);
      const isOpen=isActive||!collapsedGroups.has(group.id);
      const categoryMarkup=group.categories.map(category=>{
        const active=category.id===activeId;
        // The number is always the topic's entries; a topic without any has none, rather than its number of sections.
        const count=guidesFor(category.id).length;
        const ready=count>0;
        const title=ready?countOf(count,'guides'):countOf(category.sections.length,'sections');
        return `<button data-case-side-item="1" class="kh-nav-item${active?' active':''}${ready?' is-populated':''}" type="button" data-route="#/category/${escapeHtml(category.id)}/overview" title="${escapeHtml(title)}"${active?' aria-current="page"':''}>${icon(category.icon)}<span>${escapeHtml(label(category.title))}</span>${ready?`<small>${count}</small>`:''}</button>`;
      }).join('');
      return `<details class="kh-nav-group" data-group="${escapeHtml(group.id)}"${isOpen?' open':''}><summary><span class="kh-nav-group-title"><strong>${escapeHtml(label(group.title))}</strong></span>${icon('chevron','kh-chevron')}</summary><div class="kh-nav-group-list">${categoryMarkup}</div></details>`;
    }).join('');
    navigation.innerHTML=overview+groupMarkup;
    $$('.kh-nav-group',navigation).forEach(details=>details.addEventListener('toggle',()=>{
      if(details.open)collapsedGroups.delete(details.dataset.group);else collapsedGroups.add(details.dataset.group);
      writeJson('knowledgeHub.collapsedGroups',[...collapsedGroups]);
    }));
  }

  function renderBreadcrumb(items){
    // Keep the common path in place when switching tabs or sibling pages.
    const pool=Array.from(breadcrumb.children);
    const specs=[];
    items.forEach((item,index)=>{
      const entry=typeof item==='string'?{label:item}:item;
      if(index)specs.push({tag:'B',label:'/'});
      specs.push({tag:entry.route?'BUTTON':'SPAN',label:String(entry.label),route:entry.route||''});
    });
    const nodes=specs.map(spec=>{
      const index=pool.findIndex(node=>node.tagName===spec.tag&&node.textContent===spec.label&&(node.dataset.route||'')===(spec.route||''));
      if(index>=0)return pool.splice(index,1)[0];
      const node=document.createElement(spec.tag.toLowerCase());
      node.textContent=spec.label;
      if(spec.tag==='BUTTON'){
        node.type='button';
        node.className='kh-breadcrumb-link';
        node.dataset.route=spec.route;
        // Apply shared button styling before the first frame, not in an observer.
        node.dataset.cdUiButton='1';
      }else if(spec.tag==='B')node.setAttribute('aria-hidden','true');
      return node;
    });
    nodes.forEach((node,index)=>{
      if(breadcrumb.children[index]!==node)breadcrumb.insertBefore(node,breadcrumb.children[index]||null);
    });
    while(breadcrumb.children.length>nodes.length)breadcrumb.lastElementChild.remove();
  }
  function setContext(title,items){
    if(contextTitle.textContent!==title)contextTitle.textContent=title;
    renderBreadcrumb(items);
  }
  function setTitle(title){document.title=`${title} · Knowledge · Bothy`;}
  function stat(iconName,value,labelText){return `<div class="kh-stat">${icon(iconName)}<div><strong>${escapeHtml(value)}</strong><small>${escapeHtml(labelText)}</small></div></div>`;}
  function pageStat(value,labelText){return `<div class="kh-page-stat"><strong>${escapeHtml(value)}</strong><small>${escapeHtml(labelText)}</small></div>`;}
  function formatCard(iconName,title,copy){return `<article class="kh-format-card"><span class="kh-icon-wrap">${icon(iconName)}</span><div><strong>${escapeHtml(title)}</strong><small>${escapeHtml(copy)}</small></div></article>`;}

  /* BOTHY_KNOWLEDGE_CATEGORY_ART_V1_1 */
  /* BOTHY_KNOWLEDGE_CATEGORY_ART_CLEAN_V3 */
  function categoryCard(category){
    const group=categoryGroup(category);
    const guideCount=guidesFor(category.id).length;
    const ready=guideCount>0;
    const meta=ready?`${countOf(guideCount,'guides')} · ${countOf(category.sections.length,'sections')}`:countOf(category.sections.length,'sections');
    const status=ready?tr('populated'):tr('planned');
    return `<button class="kh-category-card${ready?' is-populated':''}" type="button" data-route="#/category/${escapeHtml(category.id)}/overview"><span class="kh-category-head"><span class="kh-category-visual" data-rf-art="1" aria-hidden="true">${icon(category.icon, 'cd-kh-icon')}</span><span class="kh-category-heading"><span class="kh-category-group">${escapeHtml(label(group.title))}</span><h3 class="kh-card-title">${escapeHtml(label(category.title))}</h3></span></span><span class="kh-card-copy">${escapeHtml(label(category.description))}</span><span class="kh-category-footer"><span class="kh-card-meta"><span class="kh-category-availability" role="img" aria-label="${escapeHtml(status)}" title="${escapeHtml(status)}"></span>${escapeHtml(meta)}</span>${icon('arrow','kh-arrow')}</span></button>`;
  }

  function renderDashboard(){
    setContext(tr('dashboard'),[{label:tr('breadcrumbHome')}]);
    setTitle(tr('dashboard'));
    const shortcutIds=['water','fire','food','knots','tracking','shelter'];
    const shortcuts=shortcutIds.map(id=>categories.get(id)).filter(Boolean);
    const quick=shortcuts.map(category=>{
      const count=guidesFor(category.id).length;
      return `<button class="kh-quick-link" type="button" data-route="#/category/${escapeHtml(category.id)}/overview">${icon(category.icon)}<span>${escapeHtml(label(category.title))}${count?` <small>· ${count}</small>`:''}</span>${icon('arrow','kh-arrow')}</button>`;
    }).join('');
    const cards=data.categories.map(categoryCard).join('');
    content.innerHTML=`
      <section class="kh-hero">
        <div class="kh-hero-main">
          <p class="kh-kicker">${escapeHtml(tr('dashboardKicker'))}</p>
          <h2>${escapeHtml(tr('dashboardTitle'))}</h2>
          <p class="kh-hero-lead">${escapeHtml(tr('dashboardLead'))}</p>
          <div class="kh-stat-row">
            ${stat('dashboard',String(data.categories.length),tr('categories'))}
            ${stat('lexicon',String(data.categories.reduce((sum,category)=>sum+category.sections.length,0)),tr('sections'))}
            ${stat('guides',String(allGuides.length),tr('guides'))}
            ${stat('sources',String(sources.size),tr('sources'))}
          </div>
        </div>
        <aside class="kh-quick-panel">
          <p class="kh-panel-label">${escapeHtml(tr('quickAccess'))}</p>
          <div class="kh-quick-list">${quick}</div>
          <p class="kh-quick-note">${escapeHtml(tr('quickNote'))}</p>
        </aside>
      </section>
      ${allGuides.length?'':`<section class="kh-section-block"><p class="kh-hero-lead">${escapeHtml(tr('emptyHub'))}</p></section>`}
      <section class="kh-section-block">
        <header class="kh-section-heading"><div><h2>${escapeHtml(tr('browseCategories'))}</h2><p>${escapeHtml(tr('browseLead'))}</p></div><span class="kh-count">${escapeHtml(countOf(data.categories.length,'categories'))}</span></header>
        <div class="kh-category-grid">${cards}</div>
      </section>
      <div class="kh-lower-grid">
        <section class="kh-section-block" style="margin-top:0">
          <header class="kh-section-heading"><div><h2>${escapeHtml(tr('contentFormats'))}</h2><p>${escapeHtml(tr('contentFormatsLead'))}</p></div></header>
          <div class="kh-format-grid">
            ${formatCard('guides',tr('formatGuides'),tr('formatGuidesCopy'))}
            ${formatCard('lexicon',tr('formatLexicons'),tr('formatLexiconsCopy'))}
            ${formatCard('table',tr('formatReference'),tr('formatReferenceCopy'))}
            ${formatCard('sources',tr('formatSources'),tr('formatSourcesCopy'))}
          </div>
        </section>
        <aside class="kh-status-card">${icon('tracking')}<h3>${escapeHtml(tr('structureReady'))}</h3><p>${escapeHtml(tr('structureReadyCopy'))}</p><strong>${escapeHtml(tr('structureStatus'))}</strong></aside>
      </div>`;
  }

  function tabs(category,active){
    const entry=contentFor(category.id);
    const hasVisualGuides=(entry?.visualGuides||[]).length>0;
    const lexiconIcon=hasVisualGuides?'guides':'lexicon';
    const lexiconKey=hasVisualGuides?'categoryVisualGuides':category.id==='tracking'&&speciesFor(category.id).length?'trackAtlas':category.id==='knots'&&knotsFor(category.id).length?'knotAtlas':'categoryLexicon';
    const items=[['overview','dashboard','categoryOverview'],['guides','guides','categoryGuides'],['lexicon',lexiconIcon,lexiconKey],['reference','table','categoryReference'],['media','media','categoryMedia'],['sources','sources','categorySources']]
      // Lexicon and Reference only show when the shelf has something for them, or when a link opened them.
      .filter(([id])=>id===active||(id==='lexicon'?lexiconCount(category.id)>0:id==='reference'?referenceCardsFor(category.id).length+referencesFor(category.id).length>0:true));
    const pages=(entry?.pages||[]).map(page=>`<button class="kh-tab kh-page-tab${active==='page-'+page.id?' active':''}" type="button" data-route="#/category/${escapeHtml(category.id)}/page-${escapeHtml(page.id)}"${active==='page-'+page.id?' aria-current="page"':''}>${icon('folder')}<span>${escapeHtml(label(page.title))}</span></button>`).join('');
    return `<nav class="kh-tabs" aria-label="${escapeHtml(label(category.title))}">${items.map(([id,iconName,key])=>`<button class="kh-tab${active===id?' active':''}" type="button" data-route="#/category/${escapeHtml(category.id)}/${escapeHtml(id)}"${active===id?' aria-current="page"':''}>${icon(iconName)}<span>${escapeHtml(tr(key))}</span></button>`).join('')}${pages}</nav>`;
  }
  function categoryHero(category){
    const group=categoryGroup(category);
    const guides=guidesFor(category.id);
    const sourceCount=categorySourceList(category.id).length;
    return `<section class="kh-page-hero"><div class="kh-page-heading"><span class="kh-page-icon">${icon(category.icon)}</span><div><p class="kh-kicker">${escapeHtml(label(group.title))}</p><h2>${escapeHtml(label(category.title))}</h2><details class="kh-intro-detail"><summary>${document.documentElement.lang==='de'?'Über dieses Thema':'About this topic'}</summary><p>${escapeHtml(contentFor(category.id)?label(contentFor(category.id).intro):label(category.description))}</p></details></div></div><div class="kh-page-stats">${pageStat(String(category.sections.length),tr('sections'))}${pageStat(String(guides.length),tr('guides'))}${pageStat(String(sourceCount),tr('sources'))}</div></section>`;
  }

  function renderCategory(){
    const category=categories.get(currentRoute.categoryId);
    const group=categoryGroup(category);
    const active=currentRoute.tab||'overview';
    setContext(label(category.title),[{label:tr('breadcrumbHome'),route:'#/dashboard'},{label:label(group.title),route:`#/group/${group.id}`}]);
    setTitle(label(category.title));
    let body='';
    if(active==='overview') body=renderCategoryOverview(category);
    if(active==='guides') body=renderCategoryGuides(category);
    if(active==='lexicon') body=renderCategoryLexicon(category);
    if(active==='reference') body=renderCategoryReference(category);
    if(active==='media') body=renderCategoryMedia(category);
    if(active==='sources') body=renderCategorySources(category);
    if(active.startsWith('page-')) body=renderCategoryPage(category,active.slice(5));
    content.innerHTML=categoryHero(category)+tabs(category,active)+body;
    if(active==='media'&&window.KnowledgeMediaV1){
      requestAnimationFrame(()=>window.KnowledgeMediaV1.mount({
        categoryId:category.id,
        categoryTitle:label(category.title),
        lang:currentLang,
        sections:category.sections.map(section=>({id:section.id,title:label(section.title)}))
      }));
    }
  }

  // A free page a pack adds to a shelf: a title, then headings, text and pictures in order.
  function renderCategoryPage(category,pageId){
    const page=(contentFor(category.id)?.pages||[]).find(item=>item.id===pageId);
    if(!page) return emptyState('guides',tr('guideNotFound'),'');
    const blocks=(page.blocks||[]).map((block,index)=>{
      if(block.type==='heading') return `<h3 class="kh-page-block kh-page-block-heading" data-block="${index}">${escapeHtml(label(block.text))}</h3>`;
      if(block.type==='image') return `<figure class="kh-page-block kh-guide-figure kh-page-block-image" data-block="${index}"><img src="${escapeHtml(block.src||'')}" alt="${escapeHtml(label(block.alt))}" loading="lazy"/><figcaption>${escapeHtml(label(block.alt))}</figcaption></figure>`;
      return `<p class="kh-page-block kh-page-block-text" data-block="${index}">${escapeHtml(label(block.text))}</p>`;
    }).join('');
    return `<section class="kh-page-panel kh-free-page" data-page-id="${escapeHtml(page.id)}"><header class="kh-section-heading"><div><h3 class="kh-free-page-title">${escapeHtml(label(page.title))}</h3></div></header><div class="kh-free-page-blocks">${blocks}</div></section>`;
  }

  function renderCategoryOverview(category){
    const entry=contentFor(category.id);
    const start=entry?guideMap.get(`${category.id}/${entry.startGuideId}`):null;
    const speciesCount=speciesFor(category.id).length;
    const sectionCards=category.sections.map(section=>{
      const sec=entry?.sections?.[section.id];
      const guideCount=guidesFor(category.id,section.id).length;
      const isAtlas=section.id==='species-atlas'&&speciesCount>0;
      const route=isAtlas?`#/category/${category.id}/lexicon`:`#/section/${category.id}/${section.id}`;
      const countLabel=isAtlas?`${speciesCount} ${tr('atlasEntries')} · ${countOf(guideCount,'guides')}`:countOf(guideCount,'guides');
      const description=label(sec?.description);
      return `<button class="kh-section-card${guideCount||isAtlas?' is-populated':''}" type="button" data-route="${escapeHtml(route)}"><div><h3>${escapeHtml(label(section.title))}</h3>${description?`<p class="kh-section-copy">${escapeHtml(description)}</p>`:''}</div><footer><span class="kh-section-count">${escapeHtml(countLabel)}</span>${icon('arrow','kh-arrow')}</footer></button>`;
    }).join('');
    return `
      <section class="kh-page-panel">
        ${entry&&(label(entry.bannerTitle)||label(entry.bannerCopy)||start)?`<div class="kh-pilot-banner"><div class="kh-pilot-copy"><span class="kh-icon-wrap">${icon(entry.statusIcon||category.icon||'guides')}</span><div><h3>${escapeHtml(label(entry.bannerTitle)||label(category.title))}</h3><p>${escapeHtml(label(entry.bannerCopy)||'')}</p></div></div>${start?`<button class="kh-guide-open" type="button" data-route="#/guide/${escapeHtml(category.id)}/${escapeHtml(start.id)}">${icon('guides')}<span>${escapeHtml(tr('startHere'))}</span>${icon('arrow')}</button>`:''}</div>`:''}
        <header class="kh-section-heading"${entry?' style="margin-top:15px"':''}><div><h3>${escapeHtml(tr('categoryOverview'))}</h3><p>${escapeHtml(tr('sectionReadyCopy'))}</p></div><span class="kh-count">${escapeHtml(countOf(category.sections.length,'sections'))}</span></header>
        <div class="kh-subsection-grid">${sectionCards}</div>
        ${label(entry?.editorialNote)?`<div class="kh-content-note"><span class="kh-icon-wrap">${icon('security')}</span><div><h3>${escapeHtml(tr('editorialLimit'))}</h3><p>${escapeHtml(label(entry.editorialNote))}</p></div></div>`:''}
      </section>`;
  }
  // A guide its author still marks as a draft says so (reviewState comes from the pack's guide.json).
  function draftBadge(guide){
    return guide.reviewState==='draft'?` <span class="kh-draft-badge" title="${escapeHtml(tr('draftTitle'))}">${escapeHtml(tr('draftBadge'))}</span>`:'';
  }
  // BOTHY_KNOWLEDGE_ENTRIES_V1: an entry's kind (how-to, explainer, profile, reference card).
  const KINDS=['howto','explainer','profile','reference'];
  // Kinds there were for a short while read as the nearest kind there is (bothy_packs.RETIRED_KINDS).
  const RETIRED_KINDS={comparison:'reference',report:'explainer'};
  function entryKind(guide){const kind=RETIRED_KINDS[guide?.kind]||guide?.kind;return KINDS.includes(kind)?kind:'howto';}
  function kindLabel(guide){return tr('kind_'+entryKind(guide));}
  // Filter chips over a list of entries, when it holds more than one kind.
  function kindFilter(guides){
    const kinds=KINDS.filter(kind=>guides.some(guide=>entryKind(guide)===kind));
    if(kinds.length<2)return'';
    return `<div class="kh-kind-filter" role="group">${['all',...kinds].map(kind=>`<button type="button" class="kh-kind-chip" data-kind-filter="${kind}" aria-pressed="${kind==='all'}">${escapeHtml(kind==='all'?tr('allKinds'):tr('kind_'+kind))}</button>`).join('')}</div>`;
  }
  // Text with a little formatting, for the Text module and callouts: "### " a sub-heading, "- " a bullet, **bold**,
  // *italic*, [text](link). Escaped first, so nothing else gets through.
  function linkHref(to){
    const value=String(to||'');
    const m=value.match(/^guide:([a-z0-9-]+)\/([a-z0-9-]+)$/);
    if(m)return `#/guide/${m[1]}/${m[2]}`;
    if(/^\/(?!\/)/.test(value)||/^https?:\/\//.test(value))return value;
    return '';
  }
  function richInline(text){
    return escapeHtml(text).replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>').replace(/(^|[^*])\*(?=\S)(.+?)\*(?!\*)/g,'$1<em>$2</em>')
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g,(all,words,to)=>{const href=linkHref(to.replace(/&amp;/g,'&'));if(!href)return all;const outside=/^https?:/.test(href);return `<a href="${escapeHtml(href)}"${outside?' target="_blank" rel="noopener noreferrer"':''}>${words}</a>`;});
  }
  function richText(text){
    const out=[];let list=null;
    for(const line of String(text||'').split('\n').map(l=>l.trim()).filter(Boolean)){
      if(line.startsWith('- ')){if(!list){list=[];out.push(list);}list.push(`<li>${richInline(line.slice(2))}</li>`);continue;}
      list=null;
      out.push(line.startsWith('### ')?`<h4>${richInline(line.slice(4))}</h4>`:`<p>${richInline(line)}</p>`);
    }
    return out.map(part=>Array.isArray(part)?`<ul class="kh-simple-list">${part.join('')}</ul>`:part).join('');
  }
  // A picture of the entry (features, look-alikes): its own picture, with that picture's description.
  function pictureTag(src){
    if(!src)return'';
    const fig=(currentGuidePictures||[]).find(f=>f.src===src);
    return `<img src="${escapeHtml(src)}" alt="${escapeHtml(label(fig?.alt))}" loading="lazy">`;
  }
  let currentGuidePictures=[];
  function coordinates(lat,lon){
    const f=(v,pos,neg)=>`${Math.abs(Number(v)).toFixed(5)}° ${Number(v)<0?neg:pos}`;
    return `${f(lat,'N','S')}, ${f(lon,'E','W')}`;
  }
  // Clips of Video and audio modules: found by file name in the shelf's media folder (Knowledge › Media).
  async function mountClips(categoryId){
    const boxes=[...content.querySelectorAll('[data-clip-file]')];
    if(!boxes.length)return;
    let items=[],base='';
    try{
      base=window.KnowledgeMediaV1?.apiBase?.()??'';
      if(window.KnowledgeMediaV1){const r=await fetch(`${base}/api/items?category=${encodeURIComponent(categoryId)}`,{cache:'no-store'});if(r.ok)items=(await r.json()).items||[];}
    }catch(_){items=[];}
    for(const box of boxes){
      if(!box.isConnected)continue;
      const file=box.dataset.clipFile,item=items.find(i=>i.storedName===file||i.originalName===file);
      if(!item){box.innerHTML=`<p class="kh-clip-missing">${escapeHtml(tr(document.body.hasAttribute('data-community-kind')?'clipElsewhere':'clipMissing'))}</p>`;continue;}
      const tag=String(item.mime||'').startsWith('audio/')?'audio':'video';
      box.innerHTML=`<${tag} controls preload="metadata" src="${escapeHtml(base+item.streamPath)}"></${tag}>`;
    }
  }
  function guideCard(guide){
    const category=categories.get(guide.categoryId);
    const section=sectionOf(guide.categoryId,guide.sectionId);
    return `<button class="kh-guide-card" type="button" data-kind="${entryKind(guide)}" data-route="#/guide/${escapeHtml(guide.categoryId)}/${escapeHtml(guide.id)}"><div class="kh-guide-card-head"><span class="kh-icon-wrap">${icon(category?.icon||'guides')}</span><span class="kh-status-badge available">${escapeHtml(label(guide.time)||kindLabel(guide))}</span></div><h3>${escapeHtml(label(guide.title))}${draftBadge(guide)}</h3><p>${escapeHtml(label(guide.summary))}</p><div class="kh-guide-card-foot"><span class="kh-guide-card-meta">${entryKind(guide)!=='howto'&&label(guide.time)?`<span class="kh-kind-label">${escapeHtml(kindLabel(guide))}</span><span>·</span>`:''}<span>${escapeHtml(label(section?.title))}</span>${label(guide.level)?`<span>·</span><span>${escapeHtml(label(guide.level))}</span>`:''}</span>${icon('arrow','kh-arrow')}</div></button>`;
  }

  function renderCategoryGuides(category){
    const guides=guidesFor(category.id);
    if(!guides.length) return renderEmptyTab('guides',category);
    return `<section class="kh-page-panel"><header class="kh-section-heading"><div><h3>${escapeHtml(tr('categoryGuides'))}</h3><p>${escapeHtml(label(contentFor(category.id)?.intro))}</p></div><span class="kh-count">${escapeHtml(countOf(guides.length,'guides'))}</span></header><div class="kh-guide-grid">${guides.map(guideCard).join('')}</div></section>`;
  }

  function trackText(en,de){return currentLang==='de'?de:en;}
  function trackImage(species){return `${species.image}?v=tracks-20260930`;}
  function trackViewLabel(species){
    return species.id==='european-hare'?trackText('Bounding group','Sprunggruppe'):
      ['roe-deer','wild-boar'].includes(species.id)?trackText('Hoof print','Schalenabdruck'):trackText('Front print','Vorderpfote');
  }
  function trackDrawingNote(){return trackText('Schematic · not to scale · travel direction ↑','Schema · nicht maßstabsgetreu · Laufrichtung ↑');}
  function trackLegend(){return `<div class="kh-track-legend"><span><i class="kh-track-ink"></i>${trackText('Pad / hoof','Ballen / Schale')}</span><span><i class="kh-track-claw"></i>${trackText('Claw mark','Krallenabdruck')}</span><span><i class="kh-track-optional"></i>${trackText('Variable impression','Variabler Abdruck')}</span></div>`;}
  function speciesCard(species){
    return `<button class="kh-species-card" type="button" data-route="#/species/${escapeHtml(species.categoryId)}/${escapeHtml(species.id)}">
      <span class="kh-species-card-visual"><img src="${escapeHtml(trackImage(species))}" alt="${escapeHtml(label(species.title)+': '+label(species.quickId))}" width="400" height="400" loading="lazy"/><span class="kh-track-view-label">${escapeHtml(trackViewLabel(species))}</span></span>
      <span class="kh-species-card-body"><span class="kh-species-card-head"><span><strong>${escapeHtml(label(species.title))}</strong><em>${escapeHtml(species.scientific)}</em></span>${icon('arrow','kh-arrow')}</span><span class="kh-species-card-copy">${escapeHtml(label(species.quickId))}</span><span class="kh-species-card-facts"><small>${escapeHtml(label(species.size))}</small><small>${escapeHtml(label(species.toes))}</small></span></span>
    </button>`;
  }
  function knotCard(knot){
    return `<button class="kh-knot-card" type="button" data-route="#/guide/${escapeHtml(knot.categoryId)}/${escapeHtml(knot.guideId)}">
      <span class="kh-knot-card-visual"><img src="${escapeHtml(knot.image)}" alt="${escapeHtml(label(knot.title))}" loading="lazy"/></span>
      <span class="kh-knot-card-body"><span class="kh-knot-card-head"><span><strong>${escapeHtml(label(knot.title))}</strong><em>${escapeHtml(label(knot.family))}</em></span>${icon('arrow','kh-arrow')}</span><span class="kh-knot-card-copy">${escapeHtml(label(knot.purpose))}</span><span class="kh-knot-card-facts"><small>${escapeHtml(label(knot.difficulty))}</small><small>${escapeHtml(tr('openKnot'))}</small></span></span>
    </button>`;
  }

  function visualGuideCard(item){
    const guide=guideMap.get(`${item.categoryId}/${item.guideId}`);
    const route=guide?`#/guide/${item.categoryId}/${item.guideId}`:`#/category/${item.categoryId}/guides`;
    return `<button class="kh-visual-guide-card" type="button" data-route="${escapeHtml(route)}" data-cd-ui-ignore="true">
      <span class="kh-visual-guide-image"><img src="${escapeHtml(item.image)}" alt="${escapeHtml(label(item.title))}" loading="lazy"/></span>
      <span class="kh-visual-guide-body">
        <span class="kh-visual-guide-meta"><small>${escapeHtml(label(item.badge)||tr('categoryVisualGuides'))}</small><small>${escapeHtml(tr('pdfPage'))} ${escapeHtml(String(item.page||'—'))}</small></span>
        <strong>${escapeHtml(label(item.title))}</strong>
        <span>${escapeHtml(label(item.summary))}</span>
        <em>${escapeHtml(tr('openVisualGuide'))}${icon('arrow','kh-arrow')}</em>
      </span>
    </button>`;
  }

  function renderCategoryVisualGuides(category,entry,items){
    const heading=label(entry?.lexiconTitle)||tr('categoryVisualGuides');
    const lead=label(entry?.lexiconLead)||tr('categoryReadyCopy');
    return `<section class="kh-page-panel kh-visual-guides-panel">
      <header class="kh-section-heading"><div><h3>${escapeHtml(heading)}</h3><p>${escapeHtml(lead)}</p></div><span class="kh-count">${items.length} ${escapeHtml(tr('visualGuideCount'))}</span></header>
      <div class="kh-visual-guide-note">${icon('security')}<p>${escapeHtml(label(entry?.visualGuidesNote)||label(entry?.editorialNote))}</p></div>
      <div class="kh-visual-guide-grid">${items.map(item=>visualGuideCard({...item,categoryId:category.id})).join('')}</div>
      <div class="kh-content-note"><span class="kh-icon-wrap">${icon('sources')}</span><div><h3>${escapeHtml(tr('sourceBasis'))}</h3><p>${escapeHtml(label(entry?.sourceLead)||tr('sourceFolderReadyCopy'))}</p></div></div>
    </section>`;
  }

  function renderCategoryLexicon(category){
    const entry=contentFor(category.id);
    const terms=entry?.lexicon||[];
    const species=speciesFor(category.id);
    const knots=knotsFor(category.id);
    const visualGuides=entry?.visualGuides||[];
    if(visualGuides.length) return renderCategoryVisualGuides(category,entry,visualGuides);
    if(!terms.length&&!species.length&&!knots.length) return renderEmptyTab('lexicon',category);
    const trackAtlas=species.length?`
      <header class="kh-section-heading"><div><h3>${escapeHtml(tr('trackAtlas'))}</h3><p>${escapeHtml(tr('trackAtlasLead'))}</p></div><span class="kh-count">${species.length} ${escapeHtml(tr('atlasEntries'))}</span></header>
      <div class="kh-atlas-warning">${icon('security')}<p>${escapeHtml(tr('confidenceWarning'))}</p></div>
      <div class="kh-track-key"><p>${escapeHtml(trackDrawingNote())}</p>${trackLegend()}</div>
      <div class="kh-species-grid">${species.map(speciesCard).join('')}</div>
      <div class="kh-atlas-source-note"><h3>${escapeHtml(tr('sourceBasis'))}</h3><p>${escapeHtml(label(entry.speciesSourceNote))}</p></div>
      ${entry.recommendedAtlas?`<article class="kh-recommended-atlas"><span class="kh-icon-wrap">${icon('sources')}</span><div><p class="kh-kicker">${escapeHtml(tr('recommendedAtlas'))}</p><h3>${escapeHtml(entry.recommendedAtlas.title)}</h3><p>${escapeHtml(entry.recommendedAtlas.author)} · ${escapeHtml(String(entry.recommendedAtlas.year))} · ${escapeHtml(tr('isbn'))} ${escapeHtml(entry.recommendedAtlas.isbn)}</p><small>${escapeHtml(label(entry.recommendedAtlas.note))}</small></div></article>`:''}
    `:'';
    const knotAtlas=knots.length?`
      ${trackAtlas?'<div class="kh-atlas-divider"></div>':''}
      <header class="kh-section-heading"><div><h3>${escapeHtml(tr('knotAtlas'))}</h3><p>${escapeHtml(tr('knotAtlasLead'))}</p></div><span class="kh-count">${knots.length} ${escapeHtml(tr('knotEntries'))}</span></header>
      <div class="kh-knot-grid">${knots.map(knotCard).join('')}</div>
      <div class="kh-atlas-source-note"><h3>${escapeHtml(tr('sourceBasis'))}</h3><p>${escapeHtml(label(entry.knotAtlasSourceNote)||tr('knotSourceNote'))}</p></div>
    `:'';
    const termTitle=label(entry?.lexiconTitle)||(category.id==='tracking'?tr('trackingTerms'):tr('categoryLexicon'));
    const termLead=label(entry?.lexiconLead)||(category.id==='tracking'?tr('trackingTermsLead'):tr('categoryReadyCopy'));
    const terminology=terms.length?`
      ${(trackAtlas||knotAtlas)?'<div class="kh-atlas-divider"></div>':''}
      <header class="kh-section-heading"><div><h3>${escapeHtml(termTitle)}</h3><p>${escapeHtml(termLead)}</p></div><span class="kh-count">${escapeHtml(countOf(terms.length,'terms'))}</span></header>
      <div class="kh-lexicon-content-grid">${terms.map(term=>`<article class="kh-term-card" id="term-${escapeHtml(term.id)}"><h3>${escapeHtml(label(term.title))}</h3><p>${escapeHtml(label(term.definition))}</p><code>${escapeHtml(term.id)}</code></article>`).join('')}</div>`:'';
    return `<section class="kh-page-panel">${trackAtlas}${knotAtlas}${terminology}${label(entry?.editorialNote)?`<div class="kh-content-note"><span class="kh-icon-wrap">${icon('security')}</span><div><h3>${escapeHtml(tr('editorialLimit'))}</h3><p>${escapeHtml(label(entry.editorialNote))}</p></div></div>`:''}</section>`;
  }
  function formatDose(value,maxDigits=2){
    return new Intl.NumberFormat(currentLang==='de'?'de-DE':'en-US',{maximumFractionDigits:maxDigits}).format(value);
  }
  function renderBleachCalculator(reference){
    return `<article class="kh-reference-block kh-bleach-calculator" data-bleach-calculator>
      <h3>${escapeHtml(label(reference.title))}</h3>
      <p>${escapeHtml(label(reference.description))}</p>
      <div class="kh-calculator-grid">
        <label><span>${escapeHtml(tr('calculatorVolume'))}</span><div class="kh-number-field"><input class="kh-bleach-volume" type="number" min="0.5" max="1000" step="0.5" value="1" inputmode="decimal"/><b>L</b></div></label>
        <label><span>${escapeHtml(tr('calculatorConcentration'))}</span><select class="kh-bleach-strength"><option value="5to9">5–9% NaOCl</option><option value="1">1% NaOCl</option></select></label>
        <label><span>${escapeHtml(tr('calculatorCondition'))}</span><select class="kh-bleach-condition"><option value="clear">${escapeHtml(tr('calculatorClear'))}</option><option value="cloudy">${escapeHtml(tr('calculatorCloudy'))}</option></select></label>
      </div>
      <div class="kh-calculator-result" aria-live="polite"><small>${escapeHtml(tr('calculatorDose'))}</small><strong data-bleach-output>—</strong><p>${escapeHtml(tr('calculatorWait'))}</p></div>
      <div class="kh-calculator-warnings"><p>${escapeHtml(tr('calculatorLabelFirst'))}</p><p>${escapeHtml(tr('calculatorNotChemical'))}</p>${reference.note?`<p>${escapeHtml(label(reference.note))}</p>`:''}</div>
    </article>`;
  }
  function updateBleachCalculator(root){
    const volume=Number($('.kh-bleach-volume',root)?.value||0);
    const strength=$('.kh-bleach-strength',root)?.value||'5to9';
    const condition=$('.kh-bleach-condition',root)?.value||'clear';
    const output=$('[data-bleach-output]',root);
    if(!output)return;
    if(!Number.isFinite(volume)||volume<0.5||volume>1000){output.textContent=tr('calculatorInvalid');return;}
    const baseMl=strength==='1'?0.5:0.1;
    const baseDrops=strength==='1'?10:2;
    const factor=condition==='cloudy'?2:1;
    const ml=volume*baseMl*factor;
    const drops=volume*baseDrops*factor;
    output.textContent=`${tr('calculatorAdd')} ${formatDose(ml)} mL (≈ ${formatDose(drops,1)} ${tr('calculatorDrops')})`;
  }

  function localText(en,de){ return currentLang==='de'?de:en; }
  function finiteNumber(value,fallback=0){ const n=Number(value); return Number.isFinite(n)?n:fallback; }
  function formatTechnical(value,digits=2){
    return new Intl.NumberFormat(currentLang==='de'?'de-DE':'en-US',{maximumFractionDigits:digits}).format(value);
  }
  function toolNumberField(className,labelText,value,min,max,step,unit){
    return `<label class="kh-tech-field"><span>${escapeHtml(labelText)}</span><div class="kh-number-field"><input class="${className}" type="number" min="${min}" max="${max}" step="${step}" value="${value}" inputmode="decimal"/><b>${escapeHtml(unit)}</b></div></label>`;
  }
  function renderRadioHorizonCalculator(reference){
    return `<article class="kh-reference-block kh-technical-tool" data-radio-horizon>
      <div class="kh-tech-tool-head"><div><h3>${escapeHtml(label(reference.title))}</h3><p>${escapeHtml(label(reference.description))}</p></div><span class="kh-tech-badge">VHF/UHF</span></div>
      <div class="kh-calculator-grid kh-tech-grid-two">
        ${toolNumberField('kh-horizon-h1',localText('Antenna A height','Antennenhöhe A'),2,0.1,10000,0.1,'m')}
        ${toolNumberField('kh-horizon-h2',localText('Antenna B height','Antennenhöhe B'),2,0.1,10000,0.1,'m')}
      </div>
      <div class="kh-calculator-result" aria-live="polite"><small>${escapeHtml(localText('Best-case geometric horizon','Geometrischer Best-Case-Horizont'))}</small><strong data-horizon-output>—</strong><p>${escapeHtml(label(reference.note))}</p></div>
    </article>`;
  }
  function updateRadioHorizonCalculator(root){
    const h1=finiteNumber($('.kh-horizon-h1',root)?.value,NaN);
    const h2=finiteNumber($('.kh-horizon-h2',root)?.value,NaN);
    const output=$('[data-horizon-output]',root); if(!output)return;
    if(!Number.isFinite(h1)||!Number.isFinite(h2)||h1<=0||h2<=0){output.textContent=localText('Enter positive antenna heights.','Positive Antennenhöhen eingeben.');return;}
    const km=4.12*(Math.sqrt(h1)+Math.sqrt(h2));
    output.textContent=`≈ ${formatTechnical(km,1)} km`;
  }
  function renderLinkBudgetCalculator(reference){
    return `<article class="kh-reference-block kh-technical-tool" data-link-budget>
      <div class="kh-tech-tool-head"><div><h3>${escapeHtml(label(reference.title))}</h3><p>${escapeHtml(label(reference.description))}</p></div><span class="kh-tech-badge">dB</span></div>
      <div class="kh-calculator-grid kh-link-budget-grid">
        ${toolNumberField('kh-link-frequency',localText('Frequency','Frequenz'),868,0.1,100000,0.1,'MHz')}
        ${toolNumberField('kh-link-distance',localText('Distance','Distanz'),5,0.001,100000,0.1,'km')}
        ${toolNumberField('kh-link-tx',localText('TX power','Sendeleistung'),20,-100,100,0.1,'dBm')}
        ${toolNumberField('kh-link-gtx',localText('TX antenna gain','TX-Antennengewinn'),2,-30,60,0.1,'dBi')}
        ${toolNumberField('kh-link-grx',localText('RX antenna gain','RX-Antennengewinn'),2,-30,60,0.1,'dBi')}
        ${toolNumberField('kh-link-losses',localText('Cable / connector losses','Kabel-/Steckverluste'),1,0,100,0.1,'dB')}
        ${toolNumberField('kh-link-sensitivity',localText('Receiver sensitivity','Empfängerempfindlichkeit'),-130,-200,0,0.1,'dBm')}
      </div>
      <div class="kh-tech-results" aria-live="polite"><div><small>FSPL</small><strong data-link-fspl>—</strong></div><div><small>${escapeHtml(localText('Received','Empfang'))}</small><strong data-link-rx>—</strong></div><div><small>${escapeHtml(localText('Margin','Reserve'))}</small><strong data-link-margin>—</strong></div></div>
      <p class="kh-tech-note">${escapeHtml(label(reference.note))}</p>
    </article>`;
  }
  function updateLinkBudgetCalculator(root){
    const f=finiteNumber($('.kh-link-frequency',root)?.value,NaN);
    const d=finiteNumber($('.kh-link-distance',root)?.value,NaN);
    const tx=finiteNumber($('.kh-link-tx',root)?.value,0);
    const gtx=finiteNumber($('.kh-link-gtx',root)?.value,0);
    const grx=finiteNumber($('.kh-link-grx',root)?.value,0);
    const losses=finiteNumber($('.kh-link-losses',root)?.value,0);
    const sensitivity=finiteNumber($('.kh-link-sensitivity',root)?.value,-130);
    const fsplNode=$('[data-link-fspl]',root),rxNode=$('[data-link-rx]',root),marginNode=$('[data-link-margin]',root);
    if(!fsplNode||!rxNode||!marginNode)return;
    if(!Number.isFinite(f)||!Number.isFinite(d)||f<=0||d<=0){fsplNode.textContent=rxNode.textContent=marginNode.textContent='—';return;}
    const fspl=32.44+20*Math.log10(f)+20*Math.log10(d);
    const rx=tx+gtx+grx-losses-fspl;
    const margin=rx-sensitivity;
    fsplNode.textContent=`${formatTechnical(fspl,1)} dB`;
    rxNode.textContent=`${formatTechnical(rx,1)} dBm`;
    marginNode.textContent=`${margin>=0?'+':''}${formatTechnical(margin,1)} dB`;
    marginNode.classList.toggle('kh-negative',margin<0);
  }
  function renderAntennaLengthCalculator(reference){
    return `<article class="kh-reference-block kh-technical-tool" data-antenna-length>
      <div class="kh-tech-tool-head"><div><h3>${escapeHtml(label(reference.title))}</h3><p>${escapeHtml(label(reference.description))}</p></div><span class="kh-tech-badge">λ</span></div>
      <div class="kh-calculator-grid kh-tech-grid-two">
        ${toolNumberField('kh-antenna-frequency',localText('Frequency','Frequenz'),145.5,0.1,100000,0.001,'MHz')}
        ${toolNumberField('kh-antenna-factor',localText('Shortening factor','Verkürzungsfaktor'),0.95,0.1,1,0.01,'×')}
      </div>
      <div class="kh-tech-results kh-antenna-results" aria-live="polite"><div><small>${escapeHtml(localText('Full wave','Vollwelle'))}</small><strong data-antenna-full>—</strong></div><div><small>${escapeHtml(localText('Half wave','Halbwelle'))}</small><strong data-antenna-half>—</strong></div><div><small>${escapeHtml(localText('Quarter wave','Viertelwelle'))}</small><strong data-antenna-quarter>—</strong></div></div>
      <p class="kh-tech-note">${escapeHtml(label(reference.note))}</p>
    </article>`;
  }
  function formatLength(m){
    if(m>=1)return `${formatTechnical(m,3)} m`;
    return `${formatTechnical(m*100,1)} cm`;
  }
  function updateAntennaLengthCalculator(root){
    const f=finiteNumber($('.kh-antenna-frequency',root)?.value,NaN);
    const factor=finiteNumber($('.kh-antenna-factor',root)?.value,NaN);
    const full=$('[data-antenna-full]',root),half=$('[data-antenna-half]',root),quarter=$('[data-antenna-quarter]',root);
    if(!full||!half||!quarter)return;
    if(!Number.isFinite(f)||!Number.isFinite(factor)||f<=0||factor<=0||factor>1){full.textContent=half.textContent=quarter.textContent='—';return;}
    const wave=299.792458/f*factor;
    full.textContent=formatLength(wave); half.textContent=formatLength(wave/2); quarter.textContent=formatLength(wave/4);
  }
  function normalizeMorseText(value){ return String(value||'').toUpperCase().replace(/\s+/g,' ').trim(); }
  function encodeMorse(value){
    const text=normalizeMorseText(value);
    if(text==='SOS'||text==='<SOS>')return '...---...';
    return text.split(' ').map(word=>Array.from(word).map(ch=>MORSE_MAP[ch]||'........').join(' ')).join(' / ');
  }
  function morseSegments(value){
    const text=normalizeMorseText(value);
    if(text==='SOS'||text==='<SOS>')return Array.from('...---...').flatMap((symbol,index)=>[{tone:true,units:symbol==='.'?1:3},...(index<8?[{tone:false,units:1}]:[])]);
    const words=text.split(' ').filter(Boolean),segments=[];
    words.forEach((word,wi)=>{
      Array.from(word).forEach((ch,ci)=>{
        const code=MORSE_MAP[ch]; if(!code)return;
        Array.from(code).forEach((symbol,si)=>{segments.push({tone:true,units:symbol==='.'?1:3});if(si<code.length-1)segments.push({tone:false,units:1});});
        if(ci<word.length-1)segments.push({tone:false,units:3});
      });
      if(wi<words.length-1)segments.push({tone:false,units:7});
    });
    return segments;
  }
  function renderMorseTrainer(reference){
    return `<article class="kh-reference-block kh-technical-tool kh-morse-trainer" data-morse-trainer>
      <div class="kh-tech-tool-head"><div><h3>${escapeHtml(label(reference.title))}</h3><p>${escapeHtml(label(reference.description))}</p></div><span class="kh-tech-badge">CW</span></div>
      <label class="kh-morse-text"><span>${escapeHtml(localText('Practice text','Übungstext'))}</span><textarea class="kh-morse-input" rows="2" maxlength="120" spellcheck="false">CQ CQ DE BOTHY</textarea></label>
      <div class="kh-calculator-grid kh-tech-grid-two">
        ${toolNumberField('kh-morse-wpm',localText('Character speed','Zeichentempo'),15,5,40,1,'WPM')}
        ${toolNumberField('kh-morse-tone',localText('Tone frequency','Tonfrequenz'),700,300,1200,10,'Hz')}
      </div>
      <div class="kh-morse-output" aria-live="polite"><small>${escapeHtml(localText('Encoded rhythm','Codierter Rhythmus'))}</small><code data-morse-output>—</code><p data-morse-duration></p></div>
      <div class="kh-morse-controls"><button type="button" data-morse-play>${escapeHtml(localText('Play','Abspielen'))}</button><button type="button" data-morse-stop>${escapeHtml(localText('Stop','Stoppen'))}</button><button type="button" data-morse-random>${escapeHtml(localText('Random group','Zufallsgruppe'))}</button><button type="button" data-morse-sos>SOS</button></div>
      <p class="kh-tech-note">${escapeHtml(localText('Audio is generated locally. SOS is played as the continuous prosign ...---... without normal letter gaps.','Audio wird lokal erzeugt. SOS wird als durchgehendes Prosign ...---... ohne normale Buchstabenpausen abgespielt.'))}</p>
    </article>`;
  }
  function updateMorseTrainer(root){
    const text=$('.kh-morse-input',root)?.value||'';
    const wpm=finiteNumber($('.kh-morse-wpm',root)?.value,15);
    const encoded=$('[data-morse-output]',root),duration=$('[data-morse-duration]',root);
    if(encoded)encoded.textContent=encodeMorse(text)||'—';
    if(duration){const units=morseSegments(text).reduce((sum,item)=>sum+item.units,0);duration.textContent=units?`${localText('Approx.','Ca.')} ${formatTechnical(units*1.2/Math.max(5,wpm),1)} s @ ${formatTechnical(wpm,0)} WPM`:'';}
  }
  function stopMorsePlayback(){
    if(!morsePlayback)return;
    try{morsePlayback.osc.stop();}catch(_){}
    try{morsePlayback.gain.gain.cancelScheduledValues(0);}catch(_){}
    morsePlayback=null;
  }
  async function playMorseTrainer(root){
    stopMorsePlayback(); updateMorseTrainer(root);
    const text=$('.kh-morse-input',root)?.value||'';
    const segments=morseSegments(text); if(!segments.length)return;
    const wpm=Math.min(40,Math.max(5,finiteNumber($('.kh-morse-wpm',root)?.value,15)));
    const tone=Math.min(1200,Math.max(300,finiteNumber($('.kh-morse-tone',root)?.value,700)));
    const AudioContextClass=window.AudioContext||window.webkitAudioContext;
    if(!AudioContextClass){showToast(localText('Audio is not supported in this browser.','Audio wird von diesem Browser nicht unterstützt.'));return;}
    const ctx=new AudioContextClass(); await ctx.resume();
    const osc=ctx.createOscillator(),gain=ctx.createGain();
    osc.type='sine';osc.frequency.value=tone;gain.gain.value=0;osc.connect(gain);gain.connect(ctx.destination);
    const unit=1.2/wpm,start=ctx.currentTime+0.06;let cursor=start;
    for(const segment of segments){gain.gain.setValueAtTime(segment.tone?0.16:0,cursor);cursor+=segment.units*unit;gain.gain.setValueAtTime(0,cursor);}
    osc.start(start);osc.stop(cursor+0.03);morsePlayback={ctx,osc,gain};
    osc.onended=()=>{try{ctx.close();}catch(_){} if(morsePlayback?.osc===osc)morsePlayback=null;};
  }
  function randomMorseGroup(){
    const chars='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';let out=[];
    for(let group=0;group<4;group++){let value='';for(let i=0;i<5;i++)value+=chars[Math.floor(Math.random()*chars.length)];out.push(value);}
    return out.join(' ');
  }
  function renderGuideTechnicalDetails(guide){
    const actions=(guide.actions||[]).map(action=>`<a class="kh-guide-action" href="${escapeHtml(pageUrl(action.href))}"${action.external?' target="_blank" rel="noopener noreferrer"':''}>${icon(action.external?'external':'arrow')}<span>${escapeHtml(label(action.label))}</span></a>`).join('');
    const parameters=(guide.parameters||[]).map(item=>`<tr><th>${escapeHtml(label(item.name))}</th><td><strong>${escapeHtml(label(item.value))}</strong></td><td>${escapeHtml(label(item.meaning))}</td></tr>`).join('');
    const commands=(guide.commands||[]).map((item,index)=>`<article class="kh-command-card"><div><small>${escapeHtml(label(item.title))}</small><code>${escapeHtml(item.code)}</code><p>${escapeHtml(label(item.note))}</p></div><button type="button" class="kh-code-copy" data-copy-code="${escapeHtml(item.code)}" aria-label="${escapeHtml(localText('Copy command','Befehl kopieren'))}">${icon('copy')}</button></article>`).join('');
    return `${actions?`<nav class="kh-guide-actions" aria-label="${escapeHtml(localText('Related Bothy actions','Zugehörige Bothy-Aktionen'))}">${actions}</nav>`:''}${parameters?`<section class="kh-guide-section kh-parameter-section"><header><span class="kh-icon-wrap">${icon('table')}</span><h3>${escapeHtml(localText('Controls and parameters','Bedienelemente und Parameter'))}</h3></header><div class="kh-parameter-table-wrap"><table class="kh-parameter-table"><thead><tr><th>${escapeHtml(localText('Name','Name'))}</th><th>${escapeHtml(localText('Value / function','Wert / Funktion'))}</th><th>${escapeHtml(localText('Meaning','Bedeutung'))}</th></tr></thead><tbody>${parameters}</tbody></table></div></section>`:''}${commands?`<section class="kh-guide-section kh-command-section"><header><span class="kh-icon-wrap">${icon('terminal')}</span><h3>${escapeHtml(localText('Commands','Befehle'))}</h3></header><div class="kh-command-stack">${commands}</div></section>`:''}`;
  }
  async function copyText(text){
    try{await navigator.clipboard.writeText(text);showToast(localText('Copied to clipboard.','In die Zwischenablage kopiert.'));}
    catch(_){const area=document.createElement('textarea');area.value=text;area.style.position='fixed';area.style.opacity='0';document.body.appendChild(area);area.select();document.execCommand('copy');area.remove();showToast(localText('Copied to clipboard.','In die Zwischenablage kopiert.'));}
  }

  function refreshInteractiveTools(){
    $$('[data-bleach-calculator]').forEach(updateBleachCalculator);
    $$('[data-radio-horizon]').forEach(updateRadioHorizonCalculator);
    $$('[data-link-budget]').forEach(updateLinkBudgetCalculator);
    $$('[data-antenna-length]').forEach(updateAntennaLengthCalculator);
    $$('[data-morse-trainer]').forEach(updateMorseTrainer);
  }

  function renderReferenceBlock(reference){
    if(reference.type==='bleach-calculator') return renderBleachCalculator(reference);
    if(reference.type==='radio-horizon-calculator') return renderRadioHorizonCalculator(reference);
    if(reference.type==='link-budget-calculator') return renderLinkBudgetCalculator(reference);
    if(reference.type==='antenna-length-calculator') return renderAntennaLengthCalculator(reference);
    if(reference.type==='morse-trainer') return renderMorseTrainer(reference);
    if(reference.type==='table'){
      const headings=(reference.columns||[]).map(column=>`<th>${escapeHtml(label(column))}</th>`).join('');
      const rows=(reference.rows||[]).map(row=>`<tr>${row.map(cell=>`<td>${escapeHtml(label(cell))}</td>`).join('')}</tr>`).join('');
      return `<article class="kh-reference-block"><h3>${escapeHtml(label(reference.title))}</h3><p>${escapeHtml(label(reference.description))}</p><div style="overflow-x:auto"><table class="kh-reference-table"><thead><tr>${headings}</tr></thead><tbody>${rows}</tbody></table></div></article>`;
    }
    return `<article class="kh-reference-block"><h3>${escapeHtml(label(reference.title))}</h3><p>${escapeHtml(label(reference.description))}</p><div class="kh-reference-card-grid">${(reference.items||[]).map(item=>`<article class="kh-reference-card"><h4>${escapeHtml(label(item.title))}</h4><p>${escapeHtml(label(item.text))}</p></article>`).join('')}</div></article>`;
  }

  function renderCategoryReference(category){
    const refs=referencesFor(category.id);
    const cards=referenceCardsFor(category.id);
    if(!refs.length&&!cards.length) return renderReferenceTab(category);
    const entry=contentFor(category.id);
    return `<section class="kh-page-panel"><header class="kh-section-heading"><div><h3>${escapeHtml(tr('categoryReference'))}</h3><p>${escapeHtml(label(entry?.referenceLead)||tr('referenceLead'))}</p></div><span class="kh-count">${escapeHtml(countOf(refs.length+cards.length,'references'))}</span></header>${cards.length?`<div class="kh-guide-grid">${cards.map(guideCard).join('')}</div>`:''}${cards.length&&refs.length?'<div class="kh-atlas-divider"></div>':''}${refs.length?`<div class="kh-reference-stack">${refs.map(renderReferenceBlock).join('')}</div>`:''}</section>`;
  }

  function sourceViewerHref(source,page){
    const params=new URLSearchParams({src:source.localPath,title:label(source.title)});
    if(page)params.set('page',String(page));
    return `/knowledge/viewer.html?${params.toString()}`;
  }

  const byline=(...parts)=>parts.map(part=>String(part??'').trim()).filter(Boolean).map(escapeHtml).join(' · ');
  function sourceCard(source){
    const ranges=(source.ranges||[]).map(range=>`<div class="kh-source-range"><span>${escapeHtml(label(range.label))} · ${escapeHtml(range.pages)}</span><a href="${sourceViewerHref(source,range.page)}">${escapeHtml(tr('openSource'))}</a></div>`).join('');
    return `<article class="kh-source-card"><span class="kh-icon-wrap">${icon('sources')}</span><div><h3>${escapeHtml(label(source.title))}</h3><p class="kh-source-byline">${byline(source.author,source.year,source.pages?`${source.pages} ${tr('pages').toLowerCase()}`:'')}</p>${label(source.scope)?`<p>${escapeHtml(label(source.scope))}</p>`:''}${label(source.limits)?`<p>${escapeHtml(label(source.limits))}</p>`:''}${label(source.region)||source.expectedSha256?`<div class="kh-source-facts">${label(source.region)?`<span>${escapeHtml(tr('region'))}: ${escapeHtml(label(source.region))}</span>`:''}${source.expectedSha256?`<span>SHA-256: ${escapeHtml(source.expectedSha256.slice(0,12))}…</span>`:''}</div>`:''}${source.dataPath?`<code class="kh-source-path">${escapeHtml(source.dataPath)}</code>`:''}${ranges?`<div class="kh-source-range-list">${ranges}</div>`:''}</div>${source.localPath?`<div class="kh-source-side"><span class="kh-status-badge" data-source-status data-source-path="${escapeHtml(source.localPath)}">${escapeHtml(tr('sourceChecking'))}</span><a class="kh-source-button" href="${sourceViewerHref(source,0)}">${icon('external')}<span>${escapeHtml(tr('openSource'))}</span></a></div>`:''}</article>`;
  }
  function verificationSourceCard(source,note='',ref=''){
    return `<article class="kh-verification-card"${ref?` data-ref="${escapeHtml(ref)}"`:''}><span class="kh-icon-wrap">${icon('security')}</span><div><p class="kh-kicker">${escapeHtml(tr('onlineSource'))}</p><h3>${escapeHtml(label(source.title))}</h3><p class="kh-source-byline">${byline(source.organization,source.year)}</p><p>${escapeHtml(label(note)||label(source.scope))}</p><small>${escapeHtml(tr('reviewedOn'))}: ${escapeHtml(source.reviewed||'')}</small></div><a class="kh-source-button" href="${escapeHtml(pageUrl(source.url))}" target="_blank" rel="noopener noreferrer">${icon('external')}<span>${escapeHtml(tr('openOnline'))}</span></a></article>`;
  }

  function renderCategoryMedia(category){
    if(!window.KnowledgeMediaV1){
      return `<section class="kh-page-panel">${emptyState('media',tr('categoryMedia'),'Media module unavailable.')}</section>`;
    }
    return window.KnowledgeMediaV1.renderShell({
      categoryId:category.id,
      categoryTitle:label(category.title),
      lang:currentLang,
      sections:category.sections.map(section=>({id:section.id,title:label(section.title)}))
    });
  }

  function renderCategorySources(category){
    const entry=contentFor(category.id);
    const list=categorySourceList(category.id);
    const checks=categoryVerificationSourceList(category.id);
    if(!list.length&&!checks.length) return renderEmptyTab('sources',category);
    const localMarkup=list.length?`<header class="kh-section-heading"><div><h3>${escapeHtml(tr('localDocuments'))}</h3><p>${escapeHtml(label(entry?.sourceLead)||tr('sourcePageLead'))}</p></div><span class="kh-count">${list.length}</span></header><div class="kh-reference-stack">${list.map(sourceCard).join('')}</div>`:'';
    const checksMarkup=checks.length?`<div class="kh-source-divider"></div><header class="kh-section-heading"><div><h3>${escapeHtml(tr('officialChecks'))}</h3><p>${escapeHtml(tr('officialChecksLead'))}</p></div><span class="kh-count">${checks.length}</span></header><div class="kh-verification-list">${checks.map(source=>verificationSourceCard(source)).join('')}</div>`:'';
    return `<section class="kh-page-panel">${localMarkup}${checksMarkup}</section>`;
  }

  function emptyState(iconName,title,copy,code=''){return `<div class="kh-empty-state"><div class="kh-empty-state-inner"><span class="kh-empty-icon">${icon(iconName)}</span><h3>${escapeHtml(title)}</h3><p>${escapeHtml(copy)}</p>${code?`<code>${escapeHtml(code)}</code>`:''}</div></div>`;}
  function filterBar(){return `<div class="kh-filter-bar"><label class="kh-filter-field" data-cd-ui-search-shell>${icon('search')}<input type="search" disabled placeholder="${escapeHtml(tr('filterSearch'))}" aria-label="${escapeHtml(tr('filterSearch'))}"/></label><label class="kh-filter-field"><select disabled aria-label="${escapeHtml(tr('filterCategory'))}"><option>${escapeHtml(tr('allCategories'))}</option></select></label><label class="kh-filter-field"><select disabled aria-label="${escapeHtml(tr('filterLanguage'))}"><option>${escapeHtml(tr('allLanguages'))}</option></select></label></div>`;}
  function renderEmptyTab(type,category){
    if(type==='guides') return `<section class="kh-page-panel">${emptyState('guides',tr('noGuidesTitle'),tr('noGuidesCopy'))}</section>`;
    if(type==='lexicon') return `<section class="kh-page-panel">${emptyState('lexicon',tr('noLexiconTitle'),tr('noLexiconCopy'))}</section>`;
    return `<section class="kh-page-panel">${emptyState('sources',tr('noSourcesTitle'),tr('noSourcesCopy'))}</section>`;
  }
  function tableShell(){return `<div class="kh-table-shell"><div class="kh-table-head"><span>${escapeHtml(tr('name'))}</span><span>${escapeHtml(tr('type'))}</span><span>${escapeHtml(tr('status'))}</span></div>${Array.from({length:5},()=>`<div class="kh-table-row"><span class="kh-table-placeholder"></span><span class="kh-table-placeholder short"></span><span class="kh-table-placeholder short"></span></div>`).join('')}</div>`;}
  function renderReferenceTab(category){return `<section class="kh-page-panel">${emptyState('table',tr('noReferenceTitle'),tr('noReferenceCopy'))}</section>`;}
  function globalHead(iconName,title,lead){return `<header class="kh-global-page-head"><div><p class="kh-kicker">${escapeHtml(tr('structure'))}</p><h2>${escapeHtml(title)}</h2><p>${escapeHtml(lead)}</p></div><span class="kh-icon-wrap">${icon(iconName)}</span></header>`;}

  function renderGuides(){
    setContext(tr('allGuides'),[{label:tr('breadcrumbHome'),route:'#/dashboard'}]);setTitle(tr('allGuides'));
    content.innerHTML=`${globalHead('guides',tr('guidePageTitle'),tr('guidePageLead'))}<section class="kh-page-panel"><header class="kh-section-heading"><div><h3>${escapeHtml(tr('allGuides'))}</h3><span class="kh-count">${escapeHtml(countOf(allGuides.length,'guides'))}</span><p>${escapeHtml(tr('guidePageLead'))}</p></div><div class="kh-guide-import"><button class="cf-btn" type="button" data-cd-icon="upload" data-upload-knowledge-pack>${escapeHtml(tr('uploadPackZip'))}</button></div></header>${allGuides.length?`<div class="kh-guide-grid">${allGuides.map(guideCard).join('')}</div>`:emptyState('guides',tr('noGuidesTitle'),tr('noGuidesCopy'))}</section>`;
  }

  function renderLexicons(){
    setContext(tr('lexicons'),[{label:tr('breadcrumbHome'),route:'#/dashboard'}]);setTitle(tr('lexicons'));
    const cards=data.categories.map(category=>{
      const entry=contentFor(category.id);
      const n=lexiconCount(category.id);
      if(!n)return'';
      return `<article class="kh-lexicon-card" data-route="#/category/${escapeHtml(category.id)}/lexicon" tabindex="0" role="link"><span class="kh-icon-wrap">${icon(category.icon||'lexicon')}</span><div><h3>${escapeHtml(label(category.title))}</h3><p>${escapeHtml(label(entry?.lexiconLead)||tr('lexiconCardCopy'))}</p><small>${escapeHtml(countOf(n,'entries'))}</small></div></article>`;
    }).join('');
    content.innerHTML=`${globalHead('lexicon',tr('lexiconPageTitle'),tr('lexiconPageLead'))}<section class="kh-page-panel">${cards?`<div class="kh-lexicon-grid">${cards}</div>`:emptyState('lexicon',tr('noLexiconTitle'),tr('noLexiconCopy'))}</section>`;
  }

  function renderSources(){
    setContext(tr('sourceLibrary'),[{label:tr('breadcrumbHome'),route:'#/dashboard'}]);setTitle(tr('sourceLibrary'));
    const local=[...sources.values()];
    const checks=[...verificationSources.values()];
    content.innerHTML=`${globalHead('sources',tr('sourcePageTitle'),tr('sourcePageLead'))}<section class="kh-page-panel">${!local.length&&!checks.length?emptyState('sources',tr('noSourcesTitle'),tr('noSourcesAllCopy')):''}${local.length?`<header class="kh-section-heading"><div><h3>${escapeHtml(tr('localDocuments'))}</h3></div><span class="kh-count">${local.length}</span></header><div class="kh-reference-stack">${local.map(sourceCard).join('')}</div>`:''}${checks.length?`<div class="kh-source-divider"></div><header class="kh-section-heading"><div><h3>${escapeHtml(tr('officialChecks'))}</h3><p>${escapeHtml(tr('officialChecksLead'))}</p></div><span class="kh-count">${checks.length}</span></header><div class="kh-verification-list">${checks.map(source=>verificationSourceCard(source)).join('')}</div>`:''}</section>`;
  }

  function sectionBackButton(category){
    return `<div class="kh-section-back-row" style="display:flex;align-items:center;margin:0 0 8px"><button class="kh-back-button" type="button" data-route="#/category/${escapeHtml(category.id)}/overview" style="justify-self:start">${icon('arrow')}<span>${escapeHtml(tr('backToTopic'))} ${escapeHtml(label(category.title))}</span></button></div>`;
  }

  function renderSection(){
    const category=categories.get(currentRoute.categoryId);
    const group=categoryGroup(category);
    const section=sectionOf(currentRoute.categoryId,currentRoute.sectionId);
    const entry=contentFor(category.id);
    const secEntry=entry?.sections?.[section.id];
    const description=label(secEntry?.description);
    const guides=guidesFor(category.id,section.id);
    const refs=referencesFor(category.id,section.id);
    setContext(label(section.title),[{label:tr('breadcrumbHome'),route:'#/dashboard'},{label:label(group.title),route:`#/group/${group.id}`},{label:label(category.title),route:`#/category/${category.id}/overview`}]);
    setTitle(label(section.title));
    const refsMarkup=refs.length?`<div class="kh-reference-stack" style="margin-top:10px">${refs.map(renderReferenceBlock).join('')}</div>`:'';
    const sourceList=(secEntry||guides.length||refs.length)?categorySourceList(category.id):[];
    content.innerHTML=`
      ${sectionBackButton(category)}<section class="kh-page-hero"><div class="kh-page-heading"><span class="kh-page-icon">${icon(category.icon)}</span><div><p class="kh-kicker">${escapeHtml(label(category.title))}</p><h2>${escapeHtml(label(section.title))}</h2>${description?`<p>${escapeHtml(description)}</p>`:''}</div></div><div class="kh-page-stats">${pageStat(String(guides.length),tr('guides'))}${pageStat(String(refs.length),tr('references'))}${pageStat(String(sourceList.length),tr('sources'))}</div></section>
      <div class="kh-section-page-grid">
        <section class="kh-page-panel" style="margin-top:0"><header class="kh-section-heading"><div><h3>${escapeHtml(tr('categoryGuides'))}</h3>${description?`<p>${escapeHtml(description)}</p>`:''}</div></header>${guides.length?`${kindFilter(guides)}<div class="kh-guide-grid" data-kind-shown="all">${guides.map(guideCard).join('')}</div>`:emptyState('guides',tr('noGuidesTitle'),tr('noGuidesCopy'))}${refsMarkup}</section>
        <aside class="kh-side-stack"><section class="kh-info-panel"><h3>${escapeHtml(tr('contentStatus'))}</h3><p>${escapeHtml(tr(guides.length?'categoryReadyCopy':'contentStatusCopy'))}</p><div class="kh-info-list"><div><span>${escapeHtml(tr('guideCount'))}</span><strong>${guides.length}</strong></div><div><span>${escapeHtml(tr('referenceCount'))}</span><strong>${refs.length}</strong></div></div></section><section class="kh-info-panel"><h3>${escapeHtml(tr('sourceCoverage'))}</h3><p>${escapeHtml(label(sourceList[0]?.limits||'')||(sourceList.length?'':tr('sourceCoverageCopy')))}</p></section></aside>
      </div>`;
  }

  function renderGuide(){
    const guide=guideMap.get(`${currentRoute.categoryId}/${currentRoute.guideId}`);
    if(!guide){content.innerHTML=emptyState('guides',tr('guideNotFound'),tr('noGuidesCopy'));return;}
    const category=categories.get(guide.categoryId);
    const group=categoryGroup(category);
    const section=sectionOf(guide.categoryId,guide.sectionId);
    setContext(label(guide.title),[{label:tr('breadcrumbHome'),route:'#/dashboard'},{label:label(group.title),route:`#/group/${group.id}`},{label:label(category.title),route:`#/category/${category.id}/overview`},{label:label(section.title),route:`#/section/${category.id}/${section.id}`}]);
    setTitle(label(guide.title));
    const figureList=list=>list.map(figure=>{const legend=(figure.legend||[]).map((item,index)=>`<li><span>${index+1}</span><p>${escapeHtml(label(item))}</p></li>`).join('');const sourceClass=figure.kind==='source-crop'?' kh-source-crop':'';return `<figure class="kh-guide-figure${sourceClass}"><img src="${escapeHtml(figure.src)}" alt="${escapeHtml(label(figure.alt))}" loading="lazy"/><figcaption>${escapeHtml(label(figure.alt))}</figcaption>${legend?`<ol class="kh-figure-legend">${legend}</ol>`:''}</figure>`;}).join('');
    const itemList=list=>list.map(item=>`<li>${escapeHtml(label(item))}</li>`).join('');
    const stepList=list=>list.map(step=>`<article class="kh-step-card"><span class="kh-step-number" aria-hidden="true"></span><div><h3>${escapeHtml(label(step.title))}</h3><p>${escapeHtml(label(step.body))}</p></div></article>`).join('');
    const refs=(guide.sourceRefs||[]).map(ref=>{
      const source=sources.get(ref.sourceId);
      if(!source)return'';
      return `<article class="kh-source-ref" data-ref="${escapeHtml(ref.sourceId)}"><div><h4>${escapeHtml(label(source.title))}</h4><p>${escapeHtml(label(ref.note))}</p><small>${byline(ref.pages?`${tr('pages')} ${ref.pages}`:'',source.author,source.year)}</small></div>${source.localPath?`<div class="kh-source-actions"><span class="kh-status-badge" data-source-status data-source-path="${escapeHtml(source.localPath)}">${escapeHtml(tr('sourceChecking'))}</span><a class="kh-source-button" href="${sourceViewerHref(source,ref.page)}">${icon('external')}<span>${escapeHtml(tr('openSource'))}</span></a></div>`:''}</article>`;
    }).join('');
    const externalRefs=(guide.externalRefs||[]).map(ref=>{
      const source=verificationSources.get(ref.sourceId);
      return source?verificationSourceCard(source,ref.note,ref.sourceId):'';
    }).join('');
    const sourceTotal=(guide.sourceRefs?.length||0)+(guide.externalRefs?.length||0);
    // BOTHY_KNOWLEDGE_GUIDE_FIELDS_V1: a guide shows only the fields it has. A field it has but hasn't filled in yet
    // is there for edit mode and hidden from readers (CSS: kh-field-empty). data-field tells edit mode which is which.
    const has=key=>Object.prototype.hasOwnProperty.call(guide,key);
    // Something to read: a list counts when one of its items does (an entry starts with empty rows to fill in).
    const filled=value=>Array.isArray(value)?value.some(v=>filled(v)):value&&typeof value==='object'?Object.values(value).some(v=>typeof v==='string'?v.trim():filled(v)):Boolean(value);
    const field=(key,extra='')=>`data-field="${key}" class="${extra}${has(key)?(filled(guide[key])?'':' kh-field-empty'):' kh-field-absent'}"`;
    // BOTHY_KNOWLEDGE_GUIDE_MODULES_V1: the page is a grid of modules after the title card (pictures, you need, warning,
    // steps, sections of the guide's own, ...). guide.layout gives their order and width; without one, the classic order.
    const sourcesField=has('sourceRefs')||has('externalRefs');
    const technical=renderGuideTechnicalDetails(guide);
    const notes=guide.notes||[];
    const present={figures:has('figures'),technical:Boolean(technical),tools:has('tools'),warning:has('warning'),steps:has('steps'),checks:has('checks'),mistakes:has('mistakes'),sources:sourcesField};
    // Modules that each show one item of their list, like own sections: key facts, tables, callouts, see also.
    const indexed=Object.fromEntries(Object.entries(INDEXED_MODULES).map(([module,key])=>[module,(guide[key]||[]).length]));
    const shown={technical:true,warning:filled(guide.warning),sources:sourceTotal>0};
    const lengths=Object.fromEntries(Object.keys(MODULE_SLICES).map(type=>[type,(guide[type]||[]).length]));
    const modules=guideModules(guide.layout,present,indexed,lengths);
    currentGuidePictures=guide.figures||[];
    const noteFilled=note=>filled({title:note.title,text:note.text});
    // A list module (pictures, you need, steps, checks, mistakes) may be on the page several times; each shows its own
    // part of the guide's list (m.from, m.count) under its own heading (m.title) if it has one.
    const part=m=>(guide[m.module]||[]).slice(m.from,m.from+m.count);
    const itemOf=m=>(guide[INDEXED_MODULES[m.module]]||[])[m.index];
    modules.forEach(m=>{m.show=m.module==='note'?noteFilled(notes[m.note]):m.module==='callout'?filled({title:itemOf(m).title,text:itemOf(m).text}):m.module in INDEXED_MODULES?filled(itemOf(m)):m.module in MODULE_SLICES?part(m).some(item=>filled(item)):shown[m.module];});
    const heading=(m,fallback)=>escapeHtml(label(m.title)||fallback);
    const sliceField=(m,extra)=>`data-field="${m.module}" data-from="${m.from}" class="${extra}${m.count?'':' kh-field-empty'}"`;
    const readSpans=moduleSpans(modules.map(m=>({wide:m.wide,show:m.show})));
    const editSpans=moduleSpans(modules.map(m=>({wide:m.wide,show:true})));
    // An album is a pictures module with the look "album": one row of small pictures to slide through, however many there are; each opens large.
    const album=m=>`<section ${sliceField(m,'kh-guide-section kh-album')}><header><span class="kh-icon-wrap">${icon('album')}</span><h3>${heading(m,tr('albumTitle'))}</h3><span class="kh-album-count">${m.count} ${escapeHtml(tr(m.count===1?'pictureSingular':'picturePlural'))}</span></header><div class="kh-album-row"><div class="kh-album-strip">${part(m).map((figure,i)=>`<figure class="kh-album-item"><button class="kh-album-open" type="button" data-album-picture="${m.from+i}" data-cd-ui-ignore="true" aria-label="${escapeHtml(`${tr('enlarge')}: ${label(figure.alt)||i+1}`)}"><img src="${escapeHtml(figure.src)}" alt="" loading="lazy"/></button><figcaption>${escapeHtml(label(figure.alt))}</figcaption></figure>`).join('')}</div>${albumControl('back','morePicturesLeft','chevron')}${albumControl('on','morePicturesRight','chevron')}</div></section>`;
    const inner={
      figures:m=>m.look==='album'?album(m):`<section ${sliceField(m,`kh-guide-figures${m.count>1?' two':''}${part(m).some(figure=>figure.kind==='source-crop')?' kh-source-figures':''}`)}>${figureList(part(m))}</section>`,
      technical:()=>`<div class="kh-guide-technical">${technical}</div>`,
      tools:m=>`<section ${sliceField(m,'kh-guide-section')}><header><span class="kh-icon-wrap">${icon('backpack')}</span><h3>${heading(m,tr('whatYouNeed'))}</h3></header><ul class="kh-simple-list">${itemList(part(m))}</ul></section>`,
      warning:()=>`<section ${field('warning','kh-guide-section kh-warning-panel')}><header><span class="kh-icon-wrap">${icon('alert')}</span><h3>${escapeHtml(label(guide.warning?.title)||tr('caution'))}</h3></header><p>${escapeHtml(label(guide.warning?.text))}</p></section>`,
      steps:m=>`<section ${sliceField(m,'kh-guide-section')}><header><span class="kh-icon-wrap">${icon('steps')}</span><h3>${heading(m,tr('stepsTitle'))}</h3></header><div class="kh-step-list">${stepList(part(m))}</div></section>`,
      note:m=>{
        const index=m.note;
        // A module of one's own: its icon, and its text as written, as bullets or numbered (one line per item).
        const note=notes[index],style=note.style||'text';
        const lines=label(note.text).split('\n').filter(line=>line.trim());
        const items=style==='text'?`<div class="kh-note-items kh-rich-text">${richText(label(note.text))}</div>`:`<${style==='list'?'ul':'ol'} class="kh-note-items ${style==='list'?'kh-simple-list':'kh-note-numbered'}">${lines.map(line=>`<li>${richInline(line)}</li>`).join('')}</${style==='list'?'ul':'ol'}>`;
        return `<section data-field="notes" data-note="${index}" data-style="${escapeHtml(style)}" class="kh-guide-section kh-guide-note${noteFilled(note)?'':' kh-field-empty'}"><header><span class="kh-icon-wrap">${icon(note.icon||'info')}</span><h3>${escapeHtml(label(note.title))}</h3></header><p class="kh-note-text">${escapeHtml(label(note.text))}</p>${items}</section>`;
      },
      checks:m=>`<section ${sliceField(m,'kh-guide-section')}><header><span class="kh-icon-wrap">${icon('check')}</span><h3>${heading(m,tr('resultCheck'))}</h3></header><ul class="kh-simple-list kh-check-list">${itemList(part(m))}</ul></section>`,
      mistakes:m=>`<section ${sliceField(m,'kh-guide-section kh-warning-panel')}><header><span class="kh-icon-wrap">${icon('xcircle')}</span><h3>${heading(m,tr('commonMistakes'))}</h3></header><ul class="kh-simple-list kh-mistake-list">${itemList(part(m))}</ul></section>`,
      factsheet:m=>{
        const sheet=itemOf(m);
        const rows=sheet.rows.map((row,j)=>`<div class="kh-fact-row" data-row="${j}"><dt>${escapeHtml(label(row.label))}</dt><dd>${escapeHtml(label(row.value))}</dd></div>`).join('');
        return `<section data-field="factSheets" data-index="${m.index}" class="kh-guide-section kh-factsheet${filled(sheet)?'':' kh-field-empty'}"><header><span class="kh-icon-wrap">${icon('list')}</span><h3>${escapeHtml(label(sheet.title)||tr('keyFacts'))}</h3></header><dl class="kh-fact-list">${rows}</dl></section>`;
      },
      table:m=>{
        const table=itemOf(m);
        const head=table.header.map((cell,c)=>`<th scope="col" data-col="${c}">${escapeHtml(label(cell))}</th>`).join('');
        const body=table.rows.map((row,r)=>`<tr data-row="${r}">${row.map((cell,c)=>`<td data-col="${c}">${escapeHtml(label(cell))}</td>`).join('')}</tr>`).join('');
        return `<section data-field="tables" data-index="${m.index}" class="kh-guide-section kh-table-module${filled(table)?'':' kh-field-empty'}"><header><span class="kh-icon-wrap">${icon('table')}</span><h3>${escapeHtml(label(table.title)||tr('tableTitle'))}</h3></header><div class="kh-entry-table-wrap"><table class="kh-entry-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div></section>`;
      },
      callout:m=>{
        const c=itemOf(m),type=CALLOUT_ICONS[c.type]?c.type:'info';
        return `<section data-field="callouts" data-index="${m.index}" data-callout="${type}" class="kh-guide-section kh-callout${filled({title:c.title,text:c.text})?'':' kh-field-empty'}"><header><span class="kh-icon-wrap">${icon(CALLOUT_ICONS[type])}</span><h3>${escapeHtml(label(c.title)||tr('callout_'+type))}</h3></header><p class="kh-note-text">${escapeHtml(label(c.text))}</p><div class="kh-note-items kh-rich-text">${richText(label(c.text))}</div></section>`;
      },
      links:m=>{
        const block=itemOf(m);
        const items=block.items.map((item,j)=>{
          const target=item.to.match(/^guide:([a-z0-9-]+)\/([a-z0-9-]+)$/),entry=target?guideMap.get(`${target[1]}/${target[2]}`):null;
          const text=label(item.label)||label(entry?.title)||item.to;
          const kind=target?(entry?kindLabel(entry):tr('linkEntry')):/^https?:/.test(item.to)?tr('linkWeb'):tr('linkPage');
          const href=linkHref(item.to),outside=/^https?:/.test(href);
          return `<li data-item="${j}"><a class="kh-link-item" href="${escapeHtml(href)}"${outside?' target="_blank" rel="noopener noreferrer"':''}><span class="kh-link-text">${escapeHtml(text)}</span><small>${escapeHtml(kind)}</small>${icon(outside?'external':'arrow','kh-arrow')}</a></li>`;
        }).join('');
        return `<section data-field="links" data-index="${m.index}" class="kh-guide-section kh-links-module${block.items.length?'':' kh-field-empty'}"><header><span class="kh-icon-wrap">${icon('guides')}</span><h3>${escapeHtml(label(block.title)||tr('seeAlso'))}</h3></header><ul class="kh-link-list">${items}</ul></section>`;
      },
      // Release 2: Q&A, quotes, features, look-alikes, season calendar, comparisons, video and audio, places.
      qa:m=>{
        const b=itemOf(m);
        const items=b.items.map((it,j)=>`<div class="kh-qa-item" data-item="${j}"><dt>${escapeHtml(label(it.q))}</dt><dd class="kh-rt"><p class="kh-note-text">${escapeHtml(label(it.a))}</p><div class="kh-note-items kh-rich-text">${richText(label(it.a))}</div></dd></div>`).join('');
        return `<section data-field="qas" data-index="${m.index}" class="kh-guide-section kh-qa-module${filled(b.items)?'':' kh-field-empty'}"><header><span class="kh-icon-wrap">${icon('info')}</span><h3>${escapeHtml(label(b.title)||tr('qaTitle'))}</h3></header><dl class="kh-qa-list">${items}</dl></section>`;
      },
      quote:m=>{
        const q=itemOf(m);
        return `<section data-field="quotes" data-index="${m.index}" class="kh-guide-section kh-quote-module${filled(q)?'':' kh-field-empty'}"><header><span class="kh-icon-wrap">${icon('book')}</span><h3>${escapeHtml(tr('quoteTitle'))}</h3></header><blockquote class="kh-quote"><div class="kh-rt"><p class="kh-note-text">${escapeHtml(label(q.text))}</p><div class="kh-note-items kh-rich-text">${richText(label(q.text))}</div></div><footer><cite class="kh-quote-source">${escapeHtml(label(q.source))}</cite></footer></blockquote></section>`;
      },
      features:m=>{
        const b=itemOf(m),pics=b.rows.some(r=>r.picture);
        const rows=b.rows.map((r,j)=>`<div class="kh-fact-row kh-feature-row" data-row="${j}">${pics?`<span class="kh-feature-pic">${pictureTag(r.picture)}</span>`:''}<dt>${escapeHtml(label(r.label))}</dt><dd>${escapeHtml(label(r.value))}</dd></div>`).join('');
        return `<section data-field="features" data-index="${m.index}" class="kh-guide-section kh-features-module${pics?' kh-has-pics':''}${filled(b.rows)?'':' kh-field-empty'}"><header><span class="kh-icon-wrap">${icon('search')}</span><h3>${escapeHtml(label(b.title)||tr('featuresTitle'))}</h3></header><dl class="kh-fact-list">${rows}</dl></section>`;
      },
      lookalike:m=>{
        const b=itemOf(m);
        const items=b.items.map((it,j)=>`<article class="kh-lookalike" data-item="${j}">${it.picture?`<div class="kh-lookalike-pic">${pictureTag(it.picture)}</div>`:''}<h4>${escapeHtml(label(it.name))}</h4><div class="kh-rt"><p class="kh-note-text">${escapeHtml(label(it.text))}</p><div class="kh-note-items kh-rich-text">${richText(label(it.text))}</div></div></article>`).join('');
        return `<section data-field="lookalikes" data-index="${m.index}" class="kh-guide-section kh-lookalike-module${filled(b.items)?'':' kh-field-empty'}"><header><span class="kh-icon-wrap">${icon('alert')}</span><h3>${escapeHtml(label(b.title)||tr('lookalikesTitle'))}</h3></header><div class="kh-lookalike-grid">${items}</div></section>`;
      },
      season:m=>{
        const b=itemOf(m),letters=tr('monthLetters').split(','),names=tr('monthNames').split(','),now=new Date().getMonth();
        const head=`<tr><th scope="col" class="kh-season-label"></th>${letters.map((x,i)=>`<th scope="col" title="${escapeHtml(names[i])}"${i===now?' class="kh-season-now"':''}><abbr title="${escapeHtml(names[i])}">${escapeHtml(x)}</abbr></th>`).join('')}</tr>`;
        const rows=b.rows.map((r,j)=>`<tr data-row="${j}"><th scope="row" class="kh-season-label">${escapeHtml(label(r.label))}</th>${letters.map((x,i)=>{const on=(r.months||[]).includes(i+1);return `<td data-month="${i+1}" class="${on?'on':''}${i===now?' kh-season-now':''}" title="${escapeHtml(names[i])}"><span class="kh-season-bar"></span><span class="kh-visually-hidden">${on?escapeHtml(names[i]):''}</span></td>`;}).join('')}</tr>`).join('');
        return `<section data-field="seasons" data-index="${m.index}" class="kh-guide-section kh-season-module${filled(b.rows)?'':' kh-field-empty'}"><header><span class="kh-icon-wrap">${icon('clock')}</span><h3>${escapeHtml(label(b.title)||tr('seasonTitle'))}</h3></header><div class="kh-season-wrap"><table class="kh-season"><thead>${head}</thead><tbody>${rows}</tbody></table></div></section>`;
      },
      comparison:m=>{
        const b=itemOf(m),fields=[['what','optionWhat'],['good','optionGood'],['bad','optionBad'],['when','optionWhen']];
        const cards=b.options.map((o,j)=>`<article class="kh-option" data-option="${j}"><h4>${escapeHtml(label(o.name))}</h4><dl>${fields.map(([k,word])=>`<div class="kh-option-field${label(o[k]).trim()?'':' kh-option-empty'}" data-key="${k}"><dt>${escapeHtml(tr(word))}</dt><dd>${escapeHtml(label(o[k]))}</dd></div>`).join('')}</dl></article>`).join('');
        return `<section data-field="comparisons" data-index="${m.index}" class="kh-guide-section kh-comparison-module${filled(b.options)?'':' kh-field-empty'}"><header><span class="kh-icon-wrap">${icon('planning')}</span><h3>${escapeHtml(label(b.title)||tr('comparisonTitle'))}</h3></header><div class="kh-option-grid" style="--options:${Math.max(1,b.options.length)}">${cards}</div></section>`;
      },
      media:m=>{
        const b=itemOf(m);
        const items=b.items.map((it,j)=>`<li class="kh-clip" data-item="${j}"><span class="kh-clip-name">${escapeHtml(label(it.label)||it.file)}</span><div class="kh-clip-player" data-clip-file="${escapeHtml(it.file)}"></div></li>`).join('');
        return `<section data-field="media" data-index="${m.index}" class="kh-guide-section kh-media-module${b.items.length?'':' kh-field-empty'}"><header><span class="kh-icon-wrap">${icon('play')}</span><h3>${escapeHtml(label(b.title)||tr('mediaTitle'))}</h3></header><ul class="kh-clip-list">${items}</ul></section>`;
      },
      place:m=>{
        const b=itemOf(m),maps=!document.body.hasAttribute('data-community-kind');
        const items=b.items.map((it,j)=>`<li class="kh-place" data-item="${j}"><span class="kh-icon-wrap">${icon('pin')}</span><div class="kh-place-text"><strong class="kh-place-name">${escapeHtml(label(it.name))}</strong><span class="kh-place-note">${escapeHtml(label(it.note))}</span><small class="kh-place-coords">${escapeHtml(coordinates(it.lat,it.lon))}</small></div>${maps?`<a class="kh-place-open" href="/maps/#14/${Number(it.lat)}/${Number(it.lon)}">${escapeHtml(tr('openInMaps'))}${icon('arrow','kh-arrow')}</a>`:''}</li>`).join('');
        return `<section data-field="places" data-index="${m.index}" class="kh-guide-section kh-places-module${b.items.length?'':' kh-field-empty'}"><header><span class="kh-icon-wrap">${icon('pin')}</span><h3>${escapeHtml(label(b.title)||tr('placesTitle'))}</h3></header><ul class="kh-place-list">${items}</ul></section>`;
      },
      sources:()=>`<section data-field="sources" class="kh-guide-source-panel kh-guide-section${sourceTotal?'':' kh-field-empty'}"><header><span class="kh-icon-wrap">${icon('book')}</span><h3>${escapeHtml(tr('sourcesAndPages'))}</h3></header><div class="kh-source-ref-list">${refs}${externalRefs}</div></section>`
    };
    const tone=m=>m.module==='note'?(notes[m.note].color||'teal'):m.module==='callout'?CALLOUT_TONE[itemOf(m).type]||'blue':m.look==='album'?'violet':MODULE_TONE[m.module];
    const moduleMarkup=modules.map((m,i)=>`<div class="kh-module${m.show?'':' kh-module-empty'}" data-module="${m.module}" data-tone="${escapeHtml(tone(m))}" data-wide="${m.wide?1:0}"${m.module==='note'?` data-note="${m.note}"`:''}${m.module in INDEXED_MODULES?` data-index="${m.index}"`:''}${m.module in MODULE_SLICES?` data-from="${m.from}" data-count="${m.count}"`:''}${m.look?` data-look="${m.look}"`:''}${m.title?` data-title="${escapeHtml(JSON.stringify(m.title))}"`:''} style="--rs:${readSpans[i]||12};--es:${editSpans[i]}">${inner[m.module](m)}</div>`).join('');
    const albumPlaces=albumGuide===guideKey(guide)?[...content.querySelectorAll('.kh-album-strip')].map(strip=>strip.scrollLeft):[];
    content.innerHTML=`
      <div class="kh-guide-article">
        <button class="kh-back-button" type="button" data-route="#/section/${escapeHtml(guide.categoryId)}/${escapeHtml(guide.sectionId)}" style="justify-self:start">${icon('arrow')}<span>${escapeHtml(tr('backToSection'))}</span></button>
        <div class="kh-guide-modules">
          <section class="kh-guide-intro" style="--rs:7;--es:7"><p class="kh-guide-kicker"><span class="kh-kind-label">${escapeHtml(kindLabel(guide))}</span> · ${escapeHtml(label(section.title))}${draftBadge(guide)}</p><h2>${escapeHtml(label(guide.title))}</h2><p ${field('summary','kh-guide-summary')}>${escapeHtml(label(guide.summary))}</p><p ${field('outcome','kh-guide-outcome')}><strong>${escapeHtml(tr('outcome'))}:</strong> ${escapeHtml(label(guide.outcome))}</p><div class="kh-guide-meta-row"><span class="kh-guide-meta-pill kh-kind-pill" data-kind="${entryKind(guide)}"><strong>${escapeHtml(kindLabel(guide))}</strong></span><span ${field('time','kh-guide-meta-pill')}><span>${escapeHtml(tr('duration'))}</span><strong>${escapeHtml(label(guide.time))}</strong></span><span ${field('level','kh-guide-meta-pill')}><span>${escapeHtml(tr('level'))}</span><strong>${escapeHtml(label(guide.level))}</strong></span><span class="kh-guide-meta-pill${sourceTotal?'':' kh-field-empty'}"><span>${escapeHtml(tr('sourceSingular'))}</span><strong>${sourceTotal}</strong></span>${(guide.facts||[]).map((fact,i)=>`<span data-field="facts" data-fact="${i}" class="kh-guide-meta-pill kh-fact-pill${filled(fact.value)?'':' kh-field-empty'}"><span>${escapeHtml(label(fact.label))}</span><strong>${escapeHtml(label(fact.value))}</strong></span>`).join('')}</div></section>
          ${moduleMarkup}
        </div>
      </div>`;
    albumGuide=guideKey(guide);
    mountAlbums(albumPlaces);
    mountClips(guide.categoryId);
  }
  // The modules a guide page can have, in the classic order, and whether each spans the whole width by default.
  const GUIDE_MODULES=[['figures',false],['technical',true],['factsheet',false],['features',false],['tools',false],['warning',false],['callout',false],['steps',true],['note',true],['lookalike',true],['season',true],['comparison',true],['table',true],['qa',true],['quote',false],['checks',false],['mistakes',false],['media',true],['place',false],['links',true],['sources',true]];
  // Modules whose n-th copy shows the n-th item of a list in the entry (own sections work the same way).
  const INDEXED_MODULES={note:'notes',factsheet:'factSheets',table:'tables',callout:'callouts',links:'links',
    qa:'qas',quote:'quotes',features:'features',lookalike:'lookalikes',season:'seasons',comparison:'comparisons',media:'media',place:'places'};
  const CALLOUT_ICONS={info:'info',tip:'lightbulb',caution:'alert',danger:'alert'};
  const CALLOUT_TONE={info:'blue',tip:'green',caution:'amber',danger:'red'};
  const MODULE_WIDE=Object.fromEntries(GUIDE_MODULES);
  const MODULE_TONE={figures:'blue',technical:'teal',tools:'teal',warning:'amber',steps:'teal',checks:'green',mistakes:'red',sources:'violet',factsheet:'blue',table:'teal',links:'violet',
    qa:'blue',quote:'violet',features:'blue',lookalike:'amber',season:'green',comparison:'teal',media:'blue',place:'green'};
  // List modules: the guide keeps one list of each, and a module of that kind shows the next `count` items of it (the
  // last one of a kind shows the rest), so the same kind can be on the page several times.
  const MODULE_SLICES={figures:true,tools:true,steps:true,checks:true,mistakes:true};
  function guideModules(layout,present,indexed,lengths={}){
    if(typeof indexed==='number')indexed={note:indexed};  // older callers: the number of own sections
    const out=[],placed=new Set(),next={};
    const take=(module,wide,entry={},again=false)=>{
      if(module in INDEXED_MODULES){
        const n=next[module]||0;
        if(n<(indexed[module]||0)){next[module]=n+1;out.push(module==='note'?{module,wide,note:n}:{module,wide,index:n});}
        return;
      }
      if(!present[module]||(placed.has(module)&&!(again&&module in MODULE_SLICES)))return;
      placed.add(module);
      const title=entry.title&&typeof entry.title==='object'?entry.title:null;
      out.push({module,wide,count:Number.isInteger(entry.count)?entry.count:null,title,look:module==='figures'&&entry.look==='album'?'album':null});
    };
    for(const m of Array.isArray(layout)?layout:[]) if(m&&Object.prototype.hasOwnProperty.call(MODULE_WIDE,m.module)) take(m.module,typeof m.wide==='boolean'?m.wide:MODULE_WIDE[m.module],m,true);
    for(const [module,wide] of GUIDE_MODULES){if(module in INDEXED_MODULES)while((next[module]||0)<(indexed[module]||0))take(module,wide);else take(module,wide);}
    for(const type of Object.keys(MODULE_SLICES)){
      const copies=out.filter(m=>m.module===type),len=lengths[type]||0;
      let pos=0;
      copies.forEach((m,i)=>{
        const n=i===copies.length-1?len-pos:Math.max(0,Math.min(m.count??0,len-pos));
        m.from=pos;m.count=n;pos+=n;
      });
    }
    return out;
  }
  // Columns of a 12-column grid: the title card takes 7, a narrow module beside it the other 5, other narrow modules
  // half (6), wide ones all 12. Modules a reader doesn't see (show false) take none.
  function moduleSpans(list){
    let pos=7;
    return list.map(m=>{
      if(!m.show)return 0;
      if(m.wide){pos=0;return 12;}
      if(pos===7){pos=0;return 5;}
      if(pos===0){pos=6;return 6;}
      pos=0;return 6;
    });
  }


  function renderGroup(){
    const group=groups.get(currentRoute.groupId);
    if(!group){renderDashboard();return;}
    setContext(label(group.title),[{label:tr('breadcrumbHome'),route:'#/dashboard'}]);
    setTitle(label(group.title));
    const cards=group.categories.map(categoryCard).join('');
    content.innerHTML=`${globalHead('dashboard',label(group.title),tr('groupLead'))}<section class="kh-page-panel"><header class="kh-section-heading"><div><h3>${escapeHtml(tr('groupOverview'))}</h3><p>${escapeHtml(tr('groupLead'))}</p></div><span class="kh-count">${escapeHtml(countOf(group.categories.length,'categories'))}</span></header><div class="kh-category-grid">${cards}</div></section>`;
  }

  function speciesFact(labelText,value){return `<div class="kh-species-fact"><span>${escapeHtml(labelText)}</span><strong>${escapeHtml(value)}</strong></div>`;}

  function renderSpecies(){
    const species=speciesMap.get(`${currentRoute.categoryId}/${currentRoute.speciesId}`);
    if(!species){content.innerHTML=emptyState('tracking',tr('speciesNotFound'),tr('noLexiconCopy'));return;}
    const category=categories.get(species.categoryId);
    const group=categoryGroup(category);
    const entry=contentFor(category.id);
    setContext(label(species.title),[{label:tr('breadcrumbHome'),route:'#/dashboard'},{label:label(group.title),route:`#/group/${group.id}`},{label:label(category.title),route:`#/category/${category.id}/overview`},{label:tr('trackAtlas'),route:`#/category/${category.id}/lexicon`}]);
    setTitle(label(species.title));
    const marks=(species.fieldMarks||[]).map(item=>`<li>${escapeHtml(label(item))}</li>`).join('');
    const comparisons=(species.confusions||[]).map(item=>{
      const match=speciesMap.get(`${species.categoryId}/${item.id}`);
      if(!match)return'';
      return `<button class="kh-compare-card" type="button" data-route="#/species/${escapeHtml(species.categoryId)}/${escapeHtml(match.id)}"><span class="kh-compare-thumb"><img src="${escapeHtml(trackImage(match))}" alt="" loading="lazy"/></span><span><small>${escapeHtml(tr('compareWith'))}</small><strong>${escapeHtml(label(match.title))}</strong><p>${escapeHtml(label(item.note))}</p></span>${icon('arrow','kh-arrow')}</button>`;
    }).join('');
    const atlas=entry?.recommendedAtlas;
    content.innerHTML=`
      <div class="kh-species-page">
        <button class="kh-back-button" type="button" data-route="#/category/${escapeHtml(category.id)}/lexicon">${icon('arrow')}<span>${escapeHtml(tr('backToAtlas'))}</span></button>
        <section class="kh-species-hero">
          <div class="kh-species-art"><img src="${escapeHtml(trackImage(species))}" alt="${escapeHtml(label(species.quickId))}" width="400" height="400"/><button class="kh-track-enlarge" type="button" data-track-enlarge="${escapeHtml(species.id)}" aria-label="${escapeHtml(trackText('Enlarge illustration: ','Abbildung vergrößern: ')+label(species.title))}"><span>${escapeHtml(trackText('Enlarge illustration','Abbildung vergrößern'))} ↗</span></button><p class="kh-track-caption">${escapeHtml(trackViewLabel(species))}<br/>${escapeHtml(trackDrawingNote())}</p>${trackLegend()}</div>
          <div class="kh-species-intro"><p class="kh-kicker">${escapeHtml(tr('atlasStarter'))} · ${escapeHtml(label(species.family))}</p><h2>${escapeHtml(label(species.title))}</h2><p class="kh-scientific-name">${escapeHtml(species.scientific)}</p><p class="kh-species-quick">${escapeHtml(label(species.quickId))}</p><div class="kh-species-region">${icon('pin')}<span>${escapeHtml(label(species.region))}</span></div></div>
        </section>
        <section class="kh-species-facts">${speciesFact(tr('sizeLabel'),label(species.size))}${speciesFact(tr('toesLabel'),label(species.toes))}${speciesFact(tr('clawsLabel'),label(species.claws))}${speciesFact(tr('shapeLabel'),label(species.shape))}</section>
        <div class="kh-species-detail-grid">
          <section class="kh-guide-section"><header><span class="kh-icon-wrap">${icon('tracking')}</span><h3>${escapeHtml(tr('fieldMarks'))}</h3></header><ol class="kh-mark-list">${marks}</ol></section>
          <section class="kh-guide-section"><header><span class="kh-icon-wrap">${icon('navigation')}</span><h3>${escapeHtml(tr('trailPattern'))}</h3></header><p class="kh-species-trail">${escapeHtml(label(species.trail))}</p><div class="kh-species-caution">${icon('security')}<p>${escapeHtml(label(species.caution))}</p></div></section>
        </div>
        <section class="kh-guide-section"><header><span class="kh-icon-wrap">${icon('lexicon')}</span><h3>${escapeHtml(tr('lookAlikes'))}</h3></header><div class="kh-compare-grid">${comparisons||`<p>${escapeHtml(tr('noEntries'))}</p>`}</div></section>
        <div class="kh-atlas-warning">${icon('security')}<p>${escapeHtml(tr('confidenceWarning'))}</p></div>
        <section class="kh-atlas-source-note"><h3>${escapeHtml(tr('sourceBasis'))}</h3><p>${escapeHtml(label(entry?.speciesSourceNote))}</p></section>
        ${atlas?`<article class="kh-recommended-atlas"><span class="kh-icon-wrap">${icon('sources')}</span><div><p class="kh-kicker">${escapeHtml(tr('recommendedAtlas'))}</p><h3>${escapeHtml(atlas.title)}</h3><p>${escapeHtml([atlas.author,atlas.year?String(atlas.year):'',atlas.isbn?`${tr('isbn')} ${atlas.isbn}`:''].filter(Boolean).join(' · '))}</p><small>${escapeHtml(label(atlas.note))}</small></div></article>`:''}
      </div>`;
  }

  /* BOTHY_KNOWLEDGE_BACKGROUND_REVEAL_V1_1 */
  function finishBoot(){
    if(document.documentElement.dataset.khBoot==='ready')return;
    if(window.__khBootTimeout){window.clearTimeout(window.__khBootTimeout);window.__khBootTimeout=0;}
    const app=document.getElementById('knowledgeHub');
    if(app)app.setAttribute('aria-busy','false');

    document.documentElement.dataset.khBoot='ready';
    document.getElementById('khBootScreen')?.remove();
    window.dispatchEvent(new CustomEvent('bothyKnowledgeReady'));
  }

  function render(){
    stopMorsePlayback();
    currentRoute=parseRoute();
    applyStaticI18n();
    renderNavigation();
    if(currentRoute.type==='dashboard')renderDashboard();
    else if(currentRoute.type==='group')renderGroup();
    else if(currentRoute.type==='guides')renderGuides();
    else if(currentRoute.type==='lexicons')renderLexicons();
    else if(currentRoute.type==='sources')renderSources();
    else if(currentRoute.type==='category')renderCategory();
    else if(currentRoute.type==='section')renderSection();
    else if(currentRoute.type==='guide')renderGuide();
    else if(currentRoute.type==='species')renderSpecies();
    else renderDashboard();
    contentScroll.scrollTop=0;
    window.BothyDeck?.attachReader('/knowledge/'+location.hash,document.title.split(' · ')[0],contentScroll,document);
    refreshSourceStatuses();
    refreshInteractiveTools();
  }
  function searchableText(value){
    if(value==null)return'';
    if(typeof value==='string'||typeof value==='number')return String(value);
    if(Array.isArray(value))return value.map(searchableText).join(' ');
    if(typeof value==='object')return Object.values(value).map(searchableText).join(' ');
    return'';
  }
  function matchesQuery(haystack,query){
    const text=haystack.toLocaleLowerCase(currentLang);
    const words=query.split(/\s+/).filter(Boolean);
    return text.includes(query)||words.every(word=>text.includes(word));
  }
  function runSearch(){
    const query=search.value.trim().toLocaleLowerCase(currentLang);
    if(!query){searchResults.hidden=true;navigation.hidden=false;searchResults.innerHTML='';return;}
    const matches=[];
    for(const category of data.categories){
      const group=categoryGroup(category);
      const categoryHay=searchableText([category.title,category.description,group.title]);
      if(matchesQuery(categoryHay,query))matches.push({kind:'category',category,group,score:categoryHay.toLowerCase().startsWith(query)?0:8});
      for(const section of category.sections){
        const secContent=contentFor(category.id)?.sections?.[section.id];
        const sectionHay=searchableText([section.title,secContent?.description,category.title]);
        if(matchesQuery(sectionHay,query))matches.push({kind:'section',category,section,group,score:4});
      }
    }
    for(const guide of allGuides){
      const category=categories.get(guide.categoryId);
      const section=sectionOf(guide.categoryId,guide.sectionId);
      const hay=searchableText([guide.title,guide.summary,guide.outcome,guide.keywords,guide.steps,guide.parameters,guide.commands,guide.actions,category?.title,section?.title]);
      if(matchesQuery(hay,query))matches.push({kind:'guide',guide,category,section,score:guide.title?.[currentLang]?.toLowerCase().includes(query)?-10:-2});
    }
    for(const species of allSpecies){
      const category=categories.get(species.categoryId);
      const hay=searchableText([species.title,species.scientific,species.family,species.quickId,species.size,species.toes,species.claws,species.shape,species.trail,species.fieldMarks,species.confusions,species.keywords]);
      if(matchesQuery(hay,query))matches.push({kind:'species',species,category,score:label(species.title).toLowerCase().includes(query)?-12:-4});
    }
    for(const knot of allKnots){
      const category=categories.get(knot.categoryId);
      const hay=searchableText([knot.title,knot.family,knot.purpose,knot.difficulty,knot.tags,category?.title]);
      if(matchesQuery(hay,query))matches.push({kind:'knot',knot,category,score:label(knot.title).toLowerCase().includes(query)?-11:-3});
    }
    for(const term of allTerms){
      const category=categories.get(term.categoryId);
      const hay=searchableText([term.title,term.definition,term.id,category?.title]);
      if(matchesQuery(hay,query))matches.push({kind:'term',term,category,score:-1});
    }
    for(const reference of allReferences){
      const category=categories.get(reference.categoryId);
      const hay=searchableText([reference.title,reference.description,reference.columns,reference.rows,reference.items,reference.note,category?.title]);
      if(matchesQuery(hay,query))matches.push({kind:'reference',reference,category,score:1});
    }
    matches.sort((a,b)=>a.score-b.score||searchResultTitle(a).localeCompare(searchResultTitle(b),currentLang));
    navigation.hidden=true;searchResults.hidden=false;
    if(!matches.length){searchResults.innerHTML=`<div class="kh-search-empty">${escapeHtml(tr('searchNoResults'))}</div>`;return;}
    searchResults.innerHTML=matches.slice(0,20).map(match=>{
      if(match.kind==='species')return `<button class="kh-search-result" type="button" data-route="#/species/${escapeHtml(match.species.categoryId)}/${escapeHtml(match.species.id)}">${icon('tracking')}<span><strong>${escapeHtml(label(match.species.title))}</strong><small>${escapeHtml(tr('trackAtlas'))} · ${escapeHtml(match.species.scientific)}</small></span>${icon('arrow','kh-arrow')}</button>`;
      if(match.kind==='knot')return `<button class="kh-search-result" type="button" data-route="#/guide/${escapeHtml(match.knot.categoryId)}/${escapeHtml(match.knot.guideId)}">${icon('knot')}<span><strong>${escapeHtml(label(match.knot.title))}</strong><small>${escapeHtml(tr('knotAtlas'))} · ${escapeHtml(label(match.knot.purpose))}</small></span>${icon('arrow','kh-arrow')}</button>`;
      if(match.kind==='guide')return `<button class="kh-search-result" type="button" data-route="#/guide/${escapeHtml(match.guide.categoryId)}/${escapeHtml(match.guide.id)}">${icon(match.category.icon)}<span><strong>${escapeHtml(label(match.guide.title))}</strong><small>${escapeHtml(label(match.category.title))} · ${escapeHtml(label(match.section.title))}</small></span>${icon('arrow','kh-arrow')}</button>`;
      if(match.kind==='term')return `<button class="kh-search-result" type="button" data-route="#/category/${escapeHtml(match.term.categoryId)}/lexicon">${icon(match.category.icon)}<span><strong>${escapeHtml(label(match.term.title))}</strong><small>${escapeHtml(label(match.category.title))} · ${escapeHtml(tr('categoryLexicon'))}</small></span>${icon('arrow','kh-arrow')}</button>`;
      if(match.kind==='reference')return `<button class="kh-search-result" type="button" data-route="#/category/${escapeHtml(match.reference.categoryId)}/reference">${icon('table')}<span><strong>${escapeHtml(label(match.reference.title))}</strong><small>${escapeHtml(label(match.category.title))} · ${escapeHtml(tr('categoryReference'))}</small></span>${icon('arrow','kh-arrow')}</button>`;
      const title=match.kind==='category'?label(match.category.title):label(match.section.title);
      const sub=match.kind==='category'?`${label(match.group.title)} · ${tr('categoryShell')}`:`${label(match.category.title)} · ${tr('subsection')}`;
      const route=match.kind==='category'?`#/category/${match.category.id}/overview`:`#/section/${match.category.id}/${match.section.id}`;
      return `<button class="kh-search-result" type="button" data-route="${escapeHtml(route)}">${icon(match.category.icon)}<span><strong>${escapeHtml(title)}</strong><small>${escapeHtml(sub)}</small></span>${icon('arrow','kh-arrow')}</button>`;
    }).join('');
  }
  function searchResultTitle(match){
    if(match.kind==='species')return label(match.species.title);
    if(match.kind==='knot')return label(match.knot.title);
    if(match.kind==='guide')return label(match.guide.title);
    if(match.kind==='term')return label(match.term.title);
    if(match.kind==='reference')return label(match.reference.title);
    if(match.kind==='section')return label(match.section.title);
    return label(match.category.title);
  }
  function clearSearch(focus=true){search.value='';runSearch();if(focus)search.focus();}

  function setTextSize(large,notify=false){
    document.documentElement.dataset.khText=large?'large':'default';
    if(textSize)textSize.setAttribute('aria-pressed',String(large));
    writeJson('knowledgeHub.largeText',large);
    if(notify)showToast(large?tr('largerTextOn'):tr('largerTextOff'));
  }
  function showToast(message){
    clearTimeout(toastTimer);toast.textContent=message;toast.hidden=false;
    toastTimer=setTimeout(()=>{toast.hidden=true;},2200);
  }

  async function refreshSourceStatuses(){
    const nodes=$$('[data-source-status]');
    for(const node of nodes){
      const path=node.dataset.sourcePath;
      if(!path)continue;
      node.classList.remove('available','missing');
      node.textContent=tr('sourceChecking');
      try{
        const response=await fetch(path,{method:'HEAD',cache:'no-store'});
        if(response.ok){node.classList.add('available');node.textContent=tr('sourceAvailable');}
        else{node.classList.add('missing');node.textContent=tr('sourceMissing');}
      }catch(_){node.classList.add('missing');node.textContent=tr('sourceMissing');}
    }
  }

  // Native dialog provides focus containment, Escape, and inert background content.
  function openTrackDrawing(id,opener){
    const species=speciesMap.get(`tracking/${id}`);
    if(!species)return;
    document.querySelector('.kh-track-dialog')?.close();
    const dialog=document.createElement('dialog');
    dialog.className='kh-track-dialog';
    dialog.setAttribute('aria-labelledby','khTrackDialogTitle');
    dialog.innerHTML=`<header><div><h2 id="khTrackDialogTitle">${escapeHtml(label(species.title))}</h2><p>${escapeHtml(trackViewLabel(species))}</p></div><button type="button" data-track-close autofocus>${escapeHtml(trackText('Close','Schließen'))} ×</button></header><img src="${escapeHtml(trackImage(species))}" alt="${escapeHtml(label(species.quickId))}" width="400" height="400"/><p class="kh-track-caption">${escapeHtml(trackDrawingNote())}</p>${trackLegend()}<p class="kh-track-description">${escapeHtml(label(species.quickId))}</p>`;
    const displayedImage=opener.closest('.kh-species-art')?.querySelector('img');
    if(displayedImage)dialog.querySelector('img').src=displayedImage.src;
    const close=()=>dialog.close();
    dialog.querySelector('[data-track-close]').addEventListener('click',close);
    dialog.addEventListener('click',event=>{
      const r=dialog.getBoundingClientRect();
      if(event.target===dialog&&(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom))close();
    });
    const onKey=event=>{
      if(event.key==='Escape')event.stopPropagation();
      // The close button is the viewer's only interactive control.
      if(event.key==='Tab'){event.preventDefault();dialog.querySelector('[data-track-close]').focus();}
    };
    dialog.addEventListener('keydown',onKey);
    const languageOrRoute=()=>dialog.close();
    window.addEventListener('hashchange',languageOrRoute);
    window.addEventListener('bothyLanguageChanged',languageOrRoute);
    dialog.addEventListener('close',()=>{
      window.removeEventListener('hashchange',languageOrRoute);
      window.removeEventListener('bothyLanguageChanged',languageOrRoute);
      dialog.remove();
      if(opener.isConnected)opener.focus({preventScroll:true});
    },{once:true});
    document.body.append(dialog);
    dialog.showModal();
  }

  // An album's row: its arrows show while there is more to that side. A page drawn again (edit mode does that after
  // each change) keeps every row where it was.
  let albumGuide='';
  const guideKey=guide=>`${guide.categoryId}/${guide.id}`;
  const albumControl=(name,key,iconName)=>`<button type="button" class="kh-album-control" data-album-${name} data-cd-ui-ignore="true" aria-label="${escapeHtml(tr(key))}" title="${escapeHtml(tr(key))}">${icon(iconName)}</button>`;
  function albumArrows(strip){
    const back=strip.parentElement.querySelector('[data-album-back]'),on=strip.parentElement.querySelector('[data-album-on]');
    const focused=document.activeElement;
    back.hidden=strip.scrollLeft<=2;
    on.hidden=strip.scrollLeft+strip.clientWidth>=strip.scrollWidth-2;
    if(focused===back&&back.hidden&&!on.hidden)on.focus({preventScroll:true});
    if(focused===on&&on.hidden&&!back.hidden)back.focus({preventScroll:true});
  }
  const albumSizes=new ResizeObserver(entries=>entries.forEach(entry=>albumArrows(entry.target)));
  function mountAlbums(places){
    albumSizes.disconnect();
    content.querySelectorAll('.kh-album-strip').forEach((strip,i)=>{
      strip.scrollLeft=places[i]||0;
      strip.addEventListener('scroll',()=>albumArrows(strip),{passive:true});
      albumArrows(strip);
      albumSizes.observe(strip);
    });
  }
  function slideAlbum(button){
    const strip=button.parentElement.querySelector('.kh-album-strip');
    const still=document.documentElement.dataset.cdMotion||matchMedia('(prefers-reduced-motion: reduce)').matches;
    strip.scrollBy({left:strip.clientWidth*.85*(button.hasAttribute('data-album-back')?-1:1),behavior:still?'auto':'smooth'});
  }

  // An album's pictures, large: arrows, arrow keys or a swipe go to the next one; after the last comes the first.
  function openAlbum(opener){
    const items=[...opener.closest('.kh-album-strip').querySelectorAll('.kh-album-item')].map(item=>{
      const button=item.querySelector('[data-album-picture]');
      return {button,src:button.querySelector('img').src,text:item.querySelector('figcaption')?.textContent.trim()||'',
        legend:currentGuidePictures[Number(button.dataset.albumPicture)]?.legend||[]};
    });
    let at=Math.max(0,items.findIndex(item=>item.button===opener));
    document.querySelector('.kh-album-dialog')?.close();
    const dialog=document.createElement('dialog');
    dialog.className='kh-album-dialog';
    dialog.innerHTML=`<header><span class="kh-album-place" aria-live="polite"></span>${albumControl('close','closeAlbum','close')}</header><div class="kh-album-stage">${items.length>1?albumControl('previous','previousPicture','chevron'):''}<img alt=""/>${items.length>1?albumControl('next','nextPicture','chevron'):''}</div><div class="kh-album-text"><p></p><ol class="kh-figure-legend"></ol></div>`;
    const picture=dialog.querySelector('img'),legend=dialog.querySelector('ol');
    const show=index=>{
      at=(index+items.length)%items.length;
      const item=items[at];
      picture.src=item.src;
      picture.alt=item.text;
      dialog.setAttribute('aria-label',item.text||tr('albumTitle'));
      dialog.querySelector('.kh-album-place').textContent=`${at+1} / ${items.length}`;
      dialog.querySelector('.kh-album-text p').textContent=item.text;
      legend.innerHTML=item.legend.map((text,i)=>`<li><span>${i+1}</span><p>${escapeHtml(label(text))}</p></li>`).join('');
      legend.hidden=!item.legend.length;
    };
    let startX=null,startY=0,swiped=false;
    const stage=dialog.querySelector('.kh-album-stage');
    stage.addEventListener('pointerdown',event=>{startX=event.clientX;startY=event.clientY;swiped=false;});
    stage.addEventListener('pointerup',event=>{
      if(startX===null)return;
      const x=event.clientX-startX,y=event.clientY-startY;
      startX=null;
      if(items.length>1&&Math.abs(x)>50&&Math.abs(x)>Math.abs(y)*1.5){swiped=true;show(at+(x<0?1:-1));}
    });
    stage.addEventListener('pointercancel',()=>{startX=null;});
    dialog.addEventListener('click',event=>{
      event.stopPropagation();
      if(swiped){swiped=false;return;}
      if(event.target.closest('[data-album-previous]'))show(at-1);
      else if(event.target.closest('[data-album-next]'))show(at+1);
      else if(event.target.closest('[data-album-close]')||event.target===dialog||event.target===stage)dialog.close();
    });
    dialog.addEventListener('keydown',event=>{
      if(event.key==='Escape')event.stopPropagation();
      if(items.length<2||(event.key!=='ArrowLeft'&&event.key!=='ArrowRight'))return;
      event.preventDefault();event.stopPropagation();
      show(at+(event.key==='ArrowLeft'?-1:1));
    });
    const leave=()=>dialog.close();
    window.addEventListener('hashchange',leave);
    window.addEventListener('bothyLanguageChanged',leave);
    dialog.addEventListener('close',()=>{
      window.removeEventListener('hashchange',leave);
      window.removeEventListener('bothyLanguageChanged',leave);
      dialog.remove();
      const button=items[at].button;
      if(!button.isConnected)return;
      button.focus({preventScroll:true});
      if(button!==opener)button.scrollIntoView({block:'nearest',inline:'center'});  // the row follows to the picture seen last
    },{once:true});
    show(at);
    document.body.append(dialog);
    dialog.showModal();
    (dialog.querySelector('[data-album-next]')||dialog.querySelector('[data-album-close]')).focus();
  }

  document.addEventListener('click',event=>{
    const albumPicture=event.target.closest?.('[data-album-picture]');
    if(albumPicture){event.preventDefault();openAlbum(albumPicture);return;}
    const albumArrow=event.target.closest?.('[data-album-back],[data-album-on]');
    if(albumArrow){event.preventDefault();slideAlbum(albumArrow);return;}
    const chip=event.target.closest?.('[data-kind-filter]');
    if(chip){
      const kind=chip.dataset.kindFilter,box=chip.parentElement,grid=box.nextElementSibling;
      box.querySelectorAll('[data-kind-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b===chip)));
      if(grid)grid.querySelectorAll('.kh-guide-card').forEach(card=>{card.hidden=kind!=='all'&&card.dataset.kind!==kind;});
      return;
    }
    const trackPicture=event.target.closest('.kh-species-art img');
    if(trackPicture&&!document.documentElement.classList.contains('kh-edit-mode')){
      const button=trackPicture.closest('.kh-species-art').querySelector('[data-track-enlarge]');
      if(button){event.preventDefault();openTrackDrawing(button.dataset.trackEnlarge,button);return;}
    }
    const drawing=event.target.closest('[data-track-enlarge]');
    if(drawing){event.preventDefault();openTrackDrawing(drawing.dataset.trackEnlarge,drawing);return;}
    const routeTarget=event.target.closest('[data-route]');
    if(routeTarget){event.preventDefault();if(routeTarget.closest('#khSearchResults'))clearSearch(false);go(parseRoute(routeTarget.dataset.route));return;}
    const copyButton=event.target.closest('[data-copy-code]');
    if(copyButton){event.preventDefault();copyText(copyButton.dataset.copyCode||'');return;}
    const trainer=event.target.closest?.('[data-morse-trainer]');
    if(trainer&&event.target.closest('[data-morse-play]')){event.preventDefault();playMorseTrainer(trainer);return;}
    if(trainer&&event.target.closest('[data-morse-stop]')){event.preventDefault();stopMorsePlayback();return;}
    if(trainer&&event.target.closest('[data-morse-random]')){event.preventDefault();$('.kh-morse-input',trainer).value=randomMorseGroup();updateMorseTrainer(trainer);return;}
    if(trainer&&event.target.closest('[data-morse-sos]')){event.preventDefault();$('.kh-morse-input',trainer).value='SOS';updateMorseTrainer(trainer);playMorseTrainer(trainer);return;}
  });
  function updateTechnicalTarget(target){
    const bleach=target.closest?.('[data-bleach-calculator]');if(bleach)updateBleachCalculator(bleach);
    const horizon=target.closest?.('[data-radio-horizon]');if(horizon)updateRadioHorizonCalculator(horizon);
    const budget=target.closest?.('[data-link-budget]');if(budget)updateLinkBudgetCalculator(budget);
    const antenna=target.closest?.('[data-antenna-length]');if(antenna)updateAntennaLengthCalculator(antenna);
    const morse=target.closest?.('[data-morse-trainer]');if(morse)updateMorseTrainer(morse);
  }
  document.addEventListener('input',event=>updateTechnicalTarget(event.target));
  document.addEventListener('change',event=>updateTechnicalTarget(event.target));
  document.addEventListener('keydown',event=>{
    const routeTarget=event.target.closest?.('[data-route][role="link"]');
    if(routeTarget&&(event.key==='Enter'||event.key===' ')){event.preventDefault();go(parseRoute(routeTarget.dataset.route));return;}
    if(event.key==='/'&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName||'')){event.preventDefault();search.focus();}
    if(event.key==='Escape'&&search.value)clearSearch();
  });
  search.addEventListener('input',runSearch);
  homeButton.addEventListener('click',()=>go({type:'dashboard'}));
  if(textSize)textSize.addEventListener('click',()=>setTextSize(textSize.getAttribute('aria-pressed')!=='true',true));
  window.addEventListener('hashchange',render);
  window.addEventListener('bothyLanguageChanged',event=>{currentLang=event.detail?.lang==='de'?'de':'en';render();runSearch();});

  // BOTHY_KNOWLEDGE_RELOAD_IN_PLACE_V1: edit mode asks for the freshly built content after a change and the page is
  // drawn again where it was, instead of reloading the whole page. Shelves and sections that are gone need a reload.
  // fetchContent and applyContent split it in two, so edit mode can fetch what else it needs first and then draw
  // the page and its edit controls in the same frame.
  window.BothyKnowledgeHub={
    async reloadContent(){
      this.applyContent(await this.fetchContent());
    },
    async fetchContent(){
      const response=await fetch('/knowledge/data/content.js',{cache:'no-store'});
      if(!response.ok)throw new Error(`HTTP ${response.status}`);
      const text=await response.text();
      return JSON.parse(text.slice(text.indexOf('=')+1).trim().replace(/;\s*$/,''));
    },
    applyContent(fresh){
      window.KNOWLEDGE_HUB_CONTENT=fresh;
      published=fresh;
      addPackStructure();
      indexContent();
      renderStatus();
      const top=contentScroll.scrollTop;
      render();
      contentScroll.scrollTop=top;
    }
  };

  // The Larger text switch is gone (text size is set for every page in Settings > Appearance); a page that
  // was left enlarged returns to the normal size.
  setTextSize(false,false);
  if(!location.hash)history.replaceState(null,'','#/dashboard');
  render();
  finishBoot();
})();
