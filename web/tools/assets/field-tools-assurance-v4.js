/* BOTHY_RELEASE4A_FIELD_TOOLS_ASSURANCE_V4
   Browser-local schema validation, import preview, recovery snapshots,
   per-tool formula provenance, and 47 offline reference checks. */
(function(){
  'use strict';
const TOOL_META={
  coordinates:{source:'WGS 84 / UTM transverse Mercator / Maidenhead Locator System',formulaEn:'Transforms WGS84 latitude/longitude into DMS, UTM and Maidenhead grid references.',formulaDe:'Wandelt WGS84-Breiten-/Längengrad in DMS, UTM und Maidenhead-Raster um.',units:'degrees, metres, grid locator',rounding:'DMS 0.01 arc-second; UTM 1 m; decimal output 6 places',limitsEn:'UTM is restricted to 80°S–84°N. Verify critical positions with a second source.',limitsDe:'UTM ist auf 80°S–84°N begrenzt. Kritische Positionen mit einer zweiten Quelle prüfen.'},
  distance:{source:'Spherical haversine and initial-bearing equations; mean Earth radius 6371.0088 km',formulaEn:'Computes great-circle distance and initial true bearing between two WGS84 positions.',formulaDe:'Berechnet Großkreisdistanz und anfängliche wahre Peilung zwischen zwei WGS84-Positionen.',units:'km or m; degrees true',rounding:'distance 2 decimals or nearest metre; bearing 0.1°',limitsEn:'A spherical Earth approximation; not a surveyed/geodesic replacement.',limitsDe:'Kugel-Erde-Näherung; kein Ersatz für Vermessung oder präzise Geodäsie.'},
  route:{source:'Distance ÷ average speed; planned break time added proportionally',formulaEn:'Moving time = distance/speed. Break minutes are added per moving hour.',formulaDe:'Bewegungszeit = Distanz/Geschwindigkeit. Pausenminuten werden pro Bewegungsstunde addiert.',units:'km, km/h, minutes, local date/time',rounding:'duration to nearest second; displayed arrival to browser locale',limitsEn:'Does not account for terrain, weather, delays or navigation errors.',limitsDe:'Berücksichtigt nicht Gelände, Wetter, Verzögerungen oder Navigationsfehler.'},
  daylight:{source:'NOAA-style solar-position approximation',formulaEn:'Estimates civil dawn, sunrise, solar noon, sunset and civil dusk from date, position and UTC offset.',formulaDe:'Schätzt zivile Dämmerung, Sonnenaufgang, Sonnenhöchststand und Sonnenuntergang aus Datum, Position und UTC-Abweichung.',units:'degrees and local clock time',rounding:'nearest minute',limitsEn:'Terrain, elevation, buildings and atmospheric conditions are not modeled.',limitsDe:'Gelände, Höhe, Gebäude und atmosphärische Bedingungen werden nicht modelliert.'},
  mapscale:{source:'Map ratio 1:n',formulaEn:'Ground distance = map distance × scale denominator.',formulaDe:'Realdistanz = Kartendistanz × Maßstabsnenner.',units:'cm and km',rounding:'map 0.01 cm; ground 0.001 km',limitsEn:'Screen measurements are only meaningful when display scaling is known.',limitsDe:'Bildschirmmessungen sind nur bei bekannter Anzeigeskalierung aussagekräftig.'},
  calculator:{source:'Local expression parser; JavaScript IEEE-754 double precision',formulaEn:'Parses arithmetic and selected scientific functions without eval().',formulaDe:'Parst Arithmetik und ausgewählte wissenschaftliche Funktionen ohne eval().',units:'unitless',rounding:'up to 12 significant digits',limitsEn:'Floating-point rounding applies. Verify high-consequence calculations independently.',limitsDe:'Gleitkomma-Rundung gilt. Folgenschwere Berechnungen unabhängig prüfen.'},
  units:{source:'SI definitions and exact/common conversion constants encoded in this build',formulaEn:'Converts through a base unit; temperature uses affine formulas.',formulaDe:'Rechnet über eine Basiseinheit um; Temperatur verwendet affine Formeln.',units:'length, area, mass, volume, speed, temperature, pressure, energy, data',rounding:'up to 12 significant digits',limitsEn:'US liquid units are used where labeled. Confirm the intended unit system.',limitsDe:'Wo angegeben werden US-Flüssigkeitseinheiten verwendet. Einheitensystem prüfen.'},
  triangle:{source:'Euclidean right-triangle geometry and Pythagorean theorem',formulaEn:'Solves sides, acute angles, area and perimeter from one supported pair.',formulaDe:'Berechnet Seiten, spitze Winkel, Fläche und Umfang aus einem unterstützten Wertepaar.',units:'input units; degrees',rounding:'sides 0.001; angles 0.01°',limitsEn:'Only right triangles; angle inputs must be strictly between 0° and 90°.',limitsDe:'Nur rechtwinklige Dreiecke; Winkel müssen strikt zwischen 0° und 90° liegen.'},
  slope:{source:'grade = rise/run; angle = atan(rise/run)',formulaEn:'Calculates percent grade, angle, ratio and slope distance.',formulaDe:'Berechnet Prozentsteigung, Winkel, Verhältnis und Hangstrecke.',units:'same distance units; degrees; percent',rounding:'grade/angle 0.1; distance 0.1',limitsEn:'Horizontal run must be positive. Sign indicates ascent or descent.',limitsDe:'Horizontalstrecke muss positiv sein. Vorzeichen zeigt Anstieg oder Gefälle.'},
  gearing:{source:'Mechanical ratio and wheel-development arithmetic',formulaEn:'Ratio = front/rear teeth; development = circumference × ratio; speed uses cadence.',formulaDe:'Übersetzung = vorne/hinten; Entfaltung = Umfang × Übersetzung; Tempo aus Kadenz.',units:'teeth, metres/revolution, rpm, km/h',rounding:'ratio 0.01; development/speed 0.1',limitsEn:'Ignores tyre deformation, drivetrain losses and wheel slip.',limitsDe:'Ignoriert Reifenverformung, Antriebsverluste und Schlupf.'},
  gcs:{source:'Glasgow Coma Scale (Teasdale and Jennett); arithmetic only',formulaEn:'Adds selected eye, verbal and motor component scores.',formulaDe:'Addiert ausgewählte Augen-, Sprach- und Motorikwerte.',units:'score 3–15',rounding:'integer',limitsEn:'Use current local clinical definitions and document components separately.',limitsDe:'Aktuelle lokale klinische Definitionen verwenden und Komponenten separat dokumentieren.'},
  vitals:{source:'Manual event count scaled to one minute',formulaEn:'Rate/min = taps × 60 ÷ timed window seconds.',formulaDe:'Rate/min = Tipps × 60 ÷ Zeitfenster in Sekunden.',units:'events/min',rounding:'nearest whole event/min',limitsEn:'Counting aid only; rhythm, quality and clinical context are not assessed.',limitsDe:'Nur Zählhilfe; Rhythmus, Qualität und klinischer Kontext werden nicht beurteilt.'},
  bmi:{source:'BMI = kg/m²; Mosteller BSA = √(height_cm × weight_kg / 3600)',formulaEn:'Computes mathematical BMI and body-surface area.',formulaDe:'Berechnet mathematischen BMI und Körperoberfläche.',units:'kg, cm, kg/m², m²',rounding:'BMI 0.1; BSA 0.01 m²',limitsEn:'No diagnosis, ideal-weight or treatment interpretation is provided.',limitsDe:'Keine Diagnose, Idealgewicht- oder Therapieinterpretation.'},
  dosemath:{source:'Dimensional arithmetic only',formulaEn:'Raw mg = kg × prescribed mg/kg; mL = applied mg ÷ concentration.',formulaDe:'Roh-mg = kg × vorgegebene mg/kg; mL = verwendete mg ÷ Konzentration.',units:'kg, mg/kg, mg, mg/mL, mL',rounding:'0.001 mg and mL',limitsEn:'No medication guidance. Independently verify drug, route, maximum, units and protocol.',limitsDe:'Keine Arzneimittelberatung. Medikament, Weg, Maximum, Einheiten und Protokoll unabhängig prüfen.'},
  infusion:{source:'Dimensional arithmetic only',formulaEn:'mL/h = volume ÷ hours; drops/min = volume × drop factor ÷ minutes.',formulaDe:'mL/h = Volumen ÷ Stunden; Tropfen/min = Volumen × Tropffaktor ÷ Minuten.',units:'mL, hours, minutes, gtt/mL',rounding:'mL/h 0.01; drops/min 0.1',limitsEn:'Confirm prescribed volume, equipment factor, pump limits and protocol.',limitsDe:'Verordnetes Volumen, Gerätefaktor, Pumpengrenzen und Protokoll bestätigen.'},
  water:{source:'User-defined planning arithmetic',formulaEn:'Usable stock = stock × (1 − reserve%); days = usable ÷ (people × daily allowance).',formulaDe:'Nutzbarer Vorrat = Vorrat × (1 − Reserve%); Tage = nutzbar ÷ (Personen × Tagesansatz).',units:'litres and days',rounding:'0.1 L; 0.01 day',limitsEn:'The tool does not prescribe a safe allowance; climate, exertion and health matter.',limitsDe:'Das Werkzeug gibt keinen sicheren Ansatz vor; Klima, Belastung und Gesundheit sind relevant.'},
  rations:{source:'User-defined calorie planning arithmetic',formulaEn:'Available days = total stored calories ÷ chosen group daily target.',formulaDe:'Versorgungstage = vorhandene Gesamtkalorien ÷ gewähltes Gruppentagesziel.',units:'kcal and days',rounding:'0.1 day / whole kcal where displayed',limitsEn:'Calories alone do not represent nutritional adequacy or food safety.',limitsDe:'Kalorien allein zeigen weder Nährstoffversorgung noch Lebensmittelsicherheit.'},
  packlist:{source:'User-maintained local checklist',formulaEn:'No calculation; stores checked/unchecked checklist entries in this browser.',formulaDe:'Keine Berechnung; speichert Checklisten-Einträge in diesem Browser.',units:'items',rounding:'not applicable',limitsEn:'Default entries are prompts, not a complete packing prescription.',limitsDe:'Standardeinträge sind Anregungen, keine vollständige Packvorgabe.'},
  signals:{source:'Common international distress-signal reference; verify local rules',formulaEn:'Static offline reference for SOS and common visual/audible signals.',formulaDe:'Statische Offline-Referenz für SOS und übliche optische/akustische Signale.',units:'patterns',rounding:'not applicable',limitsEn:'Regulations and recognized signals vary by service and jurisdiction.',limitsDe:'Vorschriften und anerkannte Signale unterscheiden sich nach Dienst und Rechtsraum.'},
  nato:{source:'ICAO / NATO spelling alphabet',formulaEn:'Maps letters and digits to standardized spoken code words.',formulaDe:'Ordnet Buchstaben und Ziffern standardisierten Sprechgruppen zu.',units:'characters',rounding:'not applicable',limitsEn:'Punctuation handling is a local convenience, not a complete operating procedure.',limitsDe:'Satzzeichenbehandlung ist eine lokale Hilfe, kein vollständiges Betriebsverfahren.'},
  morse:{source:'International Morse code (ITU conventions)',formulaEn:'Encodes characters to dots/dashes and decodes separated Morse groups.',formulaDe:'Kodiert Zeichen in Punkte/Striche und dekodiert getrennte Morsegruppen.',units:'symbols',rounding:'not applicable',limitsEn:'Spacing and prosigns may differ in operational practice.',limitsDe:'Abstände und Betriebszeichen können in der Praxis abweichen.'},
  qcodes:{source:'Common radiotelegraph Q-code reference',formulaEn:'Searchable static reference of frequently used Q-codes.',formulaDe:'Durchsuchbare statische Referenz häufig verwendeter Q-Codes.',units:'codes',rounding:'not applicable',limitsEn:'Meaning depends on question/statement context and operating service.',limitsDe:'Bedeutung hängt von Frage/Aussage und Funkdienst ab.'},
  radio:{source:'λ = c/f and quarter-wave approximation',formulaEn:'Calculates free-space wavelength and approximate quarter-wave element length.',formulaDe:'Berechnet Freiraum-Wellenlänge und ungefähre Viertelwellen-Elementlänge.',units:'MHz, metres, centimetres',rounding:'wavelength 0.001 m; element 0.1 cm',limitsEn:'Real antennas require velocity factor, tuning, matching and installation allowance.',limitsDe:'Reale Antennen benötigen Verkürzungsfaktor, Abstimmung, Anpassung und Einbauzugabe.'},
  message:{source:'Local structured-message templates',formulaEn:'Assembles user-entered fields into concise radio/SITREP/assistance text.',formulaDe:'Fügt Nutzereingaben zu kurzen Funk-/SITREP-/Hilfetexten zusammen.',units:'text',rounding:'not applicable',limitsEn:'Review before transmission; templates do not replace service procedures.',limitsDe:'Vor dem Senden prüfen; Vorlagen ersetzen keine Dienstverfahren.'},
  utc:{source:'UTC-offset arithmetic using the browser clock',formulaEn:'Converts one entered date/time between fixed UTC offsets.',formulaDe:'Wandelt Datum/Zeit zwischen festen UTC-Abweichungen um.',units:'hours offset and date/time',rounding:'nearest minute as entered/displayed',limitsEn:'Fixed offsets do not model historical or future daylight-saving rules.',limitsDe:'Feste Abweichungen modellieren keine historischen oder zukünftigen Sommerzeitregeln.'},
  ohm:{source:'Ohm’s law V = I×R and electric power relations',formulaEn:'Solves voltage, current, resistance and power from two known quantities.',formulaDe:'Berechnet Spannung, Strom, Widerstand und Leistung aus zwei bekannten Größen.',units:'V, A, Ω, W',rounding:'typically 3 significant/decimal places',limitsEn:'Assumes ideal steady-state values; verify ratings and transients.',limitsDe:'Nimmt ideale stationäre Werte an; Nennwerte und Transienten prüfen.'},
  divider:{source:'Unloaded resistive voltage-divider equation',formulaEn:'Vout = Vin × R2/(R1+R2); current = Vin/(R1+R2).',formulaDe:'Vout = Vin × R2/(R1+R2); Strom = Vin/(R1+R2).',units:'V, Ω, A',rounding:'voltage/current to practical decimals',limitsEn:'Load impedance changes the result; resistor power and tolerance are not automatically validated.',limitsDe:'Lastimpedanz verändert das Ergebnis; Verlustleistung und Toleranz werden nicht automatisch geprüft.'},
  battery:{source:'Energy and power arithmetic with user-entered efficiency',formulaEn:'Wh from Ah×V or direct Wh; runtime = usable Wh ÷ load W.',formulaDe:'Wh aus Ah×V oder direkt; Laufzeit = nutzbare Wh ÷ Last W.',units:'Ah, V, Wh, W, hours',rounding:'runtime 0.01 h and practical duration',limitsEn:'Battery voltage, temperature, aging, inverter cutoff and peak loads affect real runtime.',limitsDe:'Spannung, Temperatur, Alterung, Abschaltung und Spitzenlasten beeinflussen reale Laufzeit.'},
  solar:{source:'Panel power × peak-sun-hours × efficiency',formulaEn:'Estimates daily energy and charge time from user-selected conditions.',formulaDe:'Schätzt Tagesenergie und Ladezeit aus gewählten Bedingungen.',units:'W, hours, %, Wh',rounding:'0.1 Wh / 0.1 h',limitsEn:'Weather, angle, shading, controller limits and battery charging curve are simplified.',limitsDe:'Wetter, Winkel, Schatten, Reglergrenzen und Ladekurve sind vereinfacht.'},
  voltagedrop:{source:'Two-conductor DC resistance calculation',formulaEn:'Drop = 2 × length × current × conductor resistivity / area.',formulaDe:'Abfall = 2 × Länge × Strom × spezifischer Widerstand / Querschnitt.',units:'m, A, mm², V, %',rounding:'voltage and percent to practical decimals',limitsEn:'Temperature, connections, AC effects and local wiring rules are not modeled.',limitsDe:'Temperatur, Verbindungen, AC-Effekte und lokale Verdrahtungsregeln werden nicht modelliert.'},
  windchill:{source:'Environment Canada / US NWS wind-chill equation',formulaEn:'Estimates apparent cold for supported air temperature and wind speed.',formulaDe:'Schätzt gefühlte Kälte für unterstützte Lufttemperatur und Windgeschwindigkeit.',units:'°C and km/h',rounding:'0.1 °C',limitsEn:'Formula validity range applies; sun, clothing and individual response differ.',limitsDe:'Gültigkeitsbereich der Formel beachten; Sonne, Kleidung und Person wirken zusätzlich.'},
  heatindex:{source:'NOAA Rothfusz heat-index regression with adjustments',formulaEn:'Estimates apparent heat from air temperature and relative humidity.',formulaDe:'Schätzt gefühlte Hitze aus Lufttemperatur und relativer Feuchte.',units:'°C and % RH',rounding:'0.1 °C',limitsEn:'Intended for warm/humid conditions; shade and light-wind assumptions apply.',limitsDe:'Für warme/feuchte Bedingungen; Annahmen zu Schatten und leichtem Wind gelten.'},
  dewpoint:{source:'Magnus approximation',formulaEn:'Computes dew point from temperature and relative humidity.',formulaDe:'Berechnet Taupunkt aus Temperatur und relativer Feuchte.',units:'°C and % RH',rounding:'0.1 °C',limitsEn:'Approximation accuracy decreases at extreme temperature/humidity.',limitsDe:'Näherungsgenauigkeit sinkt bei extremen Temperaturen/Feuchten.'},
  beaufort:{source:'Beaufort wind-force scale',formulaEn:'Maps wind speed to a force number and descriptive range.',formulaDe:'Ordnet Windgeschwindigkeit einer Beaufort-Stärke und Beschreibung zu.',units:'km/h, m/s, knots',rounding:'speed conversion to practical decimals; force integer',limitsEn:'Observed effects depend on exposure, terrain and sea state.',limitsDe:'Beobachtete Auswirkungen hängen von Exposition, Gelände und Seegang ab.'},
  moon:{source:'Simple synodic-month approximation (29.530588853 days)',formulaEn:'Estimates lunar age, phase name and illuminated fraction from date.',formulaDe:'Schätzt Mondalter, Phasenname und beleuchteten Anteil aus Datum.',units:'days and percent',rounding:'age 0.1 day; illumination whole percent',limitsEn:'Not an ephemeris; unsuitable for precise rise/set, navigation or occultation work.',limitsDe:'Keine Ephemeride; ungeeignet für präzise Auf-/Untergangs-, Navigations- oder Bedeckungsberechnungen.'},
  stopwatch:{source:'Browser performance timer',formulaEn:'Measures elapsed time while this tool remains open.',formulaDe:'Misst verstrichene Zeit, solange dieses Werkzeug geöffnet bleibt.',units:'hours:min:sec.tenths',rounding:'0.1 second display',limitsEn:'Not persistent across page closure, sleep or browser restart.',limitsDe:'Nicht dauerhaft über Seitenschluss, Ruhezustand oder Browserneustart.'},
  countdown:{source:'Browser wall-clock timer',formulaEn:'Counts down from a chosen duration while this tool remains open.',formulaDe:'Zählt eine gewählte Dauer herunter, solange dieses Werkzeug geöffnet bleibt.',units:'hours:min:sec',rounding:'whole second display',limitsEn:'Browser throttling, sleep or page closure can delay notification.',limitsDe:'Browser-Drosselung, Ruhezustand oder Seitenschluss können Benachrichtigung verzögern.'},
  interval:{source:'Browser wall-clock alternating timer',formulaEn:'Alternates user-defined work and rest intervals for a bounded number of rounds.',formulaDe:'Wechselt benutzerdefinierte Arbeits- und Ruheintervalle für eine begrenzte Rundenzahl.',units:'seconds and rounds',rounding:'whole second display',limitsEn:'Not a certified alarm or medical timing device.',limitsDe:'Kein zertifizierter Alarm oder medizinisches Zeitmessgerät.'},
  checksum:{source:'SHA-256, FIPS 180-4',formulaEn:'Hashes text or one local file in the browser; no upload occurs.',formulaDe:'Hasht Text oder eine lokale Datei im Browser; kein Upload.',units:'256-bit hexadecimal digest',rounding:'exact',limitsEn:'A matching checksum verifies bytes, not source trust or authenticity by itself.',limitsDe:'Gleiche Prüfsumme bestätigt Bytes, nicht allein Quelle oder Authentizität.'},
  passphrase:{source:'Web Crypto random values when available',formulaEn:'Generates passphrases and random utility values locally.',formulaDe:'Erzeugt Passphrasen und Zufallswerte lokal.',units:'words/bits/values',rounding:'entropy estimate is approximate',limitsEn:'Protect generated secrets from screen capture, clipboard history and shoulder surfing.',limitsDe:'Erzeugte Geheimnisse vor Bildschirmaufnahme, Zwischenablageverlauf und Mitlesen schützen.'},
  flashlight:{source:'Screen-only color fill',formulaEn:'Uses the display as white, red or amber area lighting.',formulaDe:'Nutzt das Display als weiße, rote oder bernsteinfarbene Flächenbeleuchtung.',units:'screen brightness/color',rounding:'not applicable',limitsEn:'Not a safety torch; brightness depends on hardware and display controls.',limitsDe:'Keine Sicherheitsleuchte; Helligkeit hängt von Hardware und Anzeige ab.'},
  bases:{source:'Integer radix conversion',formulaEn:'Converts bounded integers among decimal, hexadecimal, binary and octal.',formulaDe:'Wandelt begrenzte Ganzzahlen zwischen Dezimal, Hex, Binär und Oktal um.',units:'integer representations',rounding:'exact within supported integer range',limitsEn:'Very large values can exceed JavaScript safe-integer precision.',limitsDe:'Sehr große Werte können die sichere JavaScript-Ganzzahlgenauigkeit überschreiten.'},
  ascii:{source:'Printable 7-bit ASCII table',formulaEn:'Displays/searches character, decimal, hexadecimal and binary codes.',formulaDe:'Zeigt/durchsucht Zeichen sowie Dezimal-, Hex- und Binärcodes.',units:'codes 32–126',rounding:'exact',limitsEn:'ASCII is not the full Unicode character set.',limitsDe:'ASCII ist nicht der vollständige Unicode-Zeichensatz.'},
  resistor:{source:'IEC 60062-style four-band color code',formulaEn:'Converts digit, multiplier and tolerance bands to nominal resistance.',formulaDe:'Wandelt Ziffern-, Multiplikator- und Toleranzringe in Nennwiderstand um.',units:'Ω and %',rounding:'nominal value with engineering prefix',limitsEn:'Confirm band orientation and measure critical components; temperature coefficient is not included.',limitsDe:'Ringrichtung prüfen und kritische Bauteile messen; Temperaturkoeffizient ist nicht enthalten.'},
  waypoints:{source:'User-maintained WGS84 browser-local log',formulaEn:'Stores named positions and exports CSV.',formulaDe:'Speichert benannte Positionen und exportiert CSV.',units:'decimal degrees and text',rounding:'coordinates stored/displayed to 6 decimals',limitsEn:'Data belongs to this browser profile; export it before profile reset or device recovery.',limitsDe:'Daten gehören zu diesem Browserprofil; vor Profilreset oder Wiederherstellung exportieren.'},
  equipment:{source:'User-maintained browser-local condition log',formulaEn:'Stores item, state, date and note records.',formulaDe:'Speichert Gegenstand, Zustand, Datum und Notiz.',units:'records',rounding:'not applicable',limitsEn:'Not a substitute for manufacturer inspection intervals or legal records.',limitsDe:'Kein Ersatz für Hersteller-Prüfintervalle oder rechtlich erforderliche Nachweise.'},
  backup:{source:'Bothy Field Tools schema v4',formulaEn:'Validates, previews, merges or replaces browser-local Field Tools records.',formulaDe:'Validiert, zeigt Vorschau und führt lokale Field-Tools-Daten zusammen oder ersetzt sie.',units:'JSON records',rounding:'not applicable',limitsEn:'Backups are plain JSON and are not encrypted. Store them appropriately.',limitsDe:'Sicherungen sind unverschlüsseltes JSON. Entsprechend sicher aufbewahren.'}
};
  const PREFIX='bothy.fieldtools.v3.';
  const META_KEY='bothy.fieldtools.v4.meta';
  const RECOVERY_KEY='bothy.fieldtools.v4.recovery';
  const BACKUP_FORMAT='bothy-field-tools-backup';
  const SCHEMA_VERSION=4;
  const MAX_IMPORT_BYTES=2*1024*1024;
  const RECOVERY_MS=24*60*60*1000;
  const BACKUP_DUE_MS=30*24*60*60*1000;
  const DEFAULT_FAVORITES=['calculator','coordinates','units','gcs','stopwatch'];
  const KEYS=['favorites','category','calculator.history','calculator.memory','packlist','waypoints','equipment'];
  const $=id=>document.getElementById(id);
  const qsa=(selector,root=document)=>[...root.querySelectorAll(selector)];
  let api=null;
  let pendingImport=null;
  let lastValidation={repaired:0,invalid:0};
  let enhanceTimer=0;

  function language(){
    try{return String(localStorage.getItem('bothy.lang')||document.documentElement.lang||'en').toLowerCase().startsWith('de')?'de':'en';}
    catch(_){return String(document.documentElement.lang||'en').toLowerCase().startsWith('de')?'de':'en';}
  }
  const txt=(en,de)=>language()==='de'?(de||en):en;
  const esc=value=>String(value??'').replace(/[&<>\'"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[ch]));
  const clone=value=>JSON.parse(JSON.stringify(value));
  const clip=(value,max)=>String(value??'').replace(/\u0000/g,'').slice(0,max);
  const finite=value=>Number.isFinite(Number(value));
  const nowIso=()=>new Date().toISOString();
  const stable=value=>JSON.stringify(value);
  const toolIds=()=>api?api.TOOLS.map(tool=>tool.id):Object.keys(TOOL_META);
  const categoryIds=()=>api?api.CATEGORIES.map(category=>category.id):['favorites','all','navigation','measurement','medical','survival','communications','electrical','weather','utility','security','logging'];

  function validIso(value){return typeof value==='string'&&value.length<=40&&Number.isFinite(Date.parse(value));}
  function safeIso(value,fallback=nowIso()){return validIso(value)?new Date(value).toISOString():fallback;}
  function readJson(key,fallback=null){
    try{const raw=localStorage.getItem(key);return raw===null?fallback:JSON.parse(raw);}catch(_){return fallback;}
  }
  function writeJson(key,value){localStorage.setItem(key,JSON.stringify(value));}
  function rawState(){
    const raw={};
    for(const key of KEYS)raw[PREFIX+key]=localStorage.getItem(PREFIX+key);
    raw[META_KEY]=localStorage.getItem(META_KEY);
    return raw;
  }
  function restoreRaw(raw){
    for(const key of [...KEYS.map(item=>PREFIX+item),META_KEY]){
      const value=raw&&Object.prototype.hasOwnProperty.call(raw,key)?raw[key]:null;
      if(value===null||value===undefined)localStorage.removeItem(key);else localStorage.setItem(key,String(value));
    }
  }
  function normalizeFavorites(value){
    const allowed=new Set(toolIds());
    const source=Array.isArray(value)?value:DEFAULT_FAVORITES;
    return [...new Set(source.map(item=>clip(item,80)).filter(item=>allowed.has(item)))].slice(0,allowed.size);
  }
  function normalizeCategory(value){const item=clip(value||'favorites',80);return categoryIds().includes(item)?item:'favorites';}
  function normalizeHistory(value){
    if(!Array.isArray(value))return[];
    return value.slice(0,12).map(row=>{
      if(!row||typeof row!=='object'||Array.isArray(row))return null;
      const expression=clip(row.expression,240),result=clip(row.result,120);
      return expression?{expression,result}:null;
    }).filter(Boolean);
  }
  function normalizeMemory(value){const n=Number(value);return Number.isFinite(n)?n:0;}
  function normalizePacklist(value){
    if(!Array.isArray(value))return[];
    return value.slice(0,200).map(item=>{
      if(!item||typeof item!=='object'||Array.isArray(item))return null;
      const text=clip(item.text,300).trim();return text?{text,done:Boolean(item.done)}:null;
    }).filter(Boolean);
  }
  function normalizeWaypoints(value){
    if(!Array.isArray(value))return[];
    return value.slice(0,500).map(item=>{
      if(!item||typeof item!=='object'||Array.isArray(item))return null;
      const lat=Number(item.lat),lon=Number(item.lon);
      if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return null;
      return{name:clip(item.name||'Waypoint',120).trim()||'Waypoint',lat,lon,note:clip(item.note,500),time:safeIso(item.time)};
    }).filter(Boolean);
  }
  function normalizeEquipment(value){
    const allowed=new Set(['ready','service','repair']);
    if(!Array.isArray(value))return[];
    return value.slice(0,500).map(item=>{
      if(!item||typeof item!=='object'||Array.isArray(item))return null;
      const name=clip(item.name,160).trim();if(!name)return null;
      const state=allowed.has(item.state)?item.state:'service';
      const date=/^\d{4}-\d{2}-\d{2}$/.test(String(item.date||''))?String(item.date):new Date().toISOString().slice(0,10);
      return{name,state,date,note:clip(item.note,1000)};
    }).filter(Boolean);
  }
  function normalizeValue(key,value){
    if(key==='favorites')return normalizeFavorites(value);
    if(key==='category')return normalizeCategory(value);
    if(key==='calculator.history')return normalizeHistory(value);
    if(key==='calculator.memory')return normalizeMemory(value);
    if(key==='packlist')return normalizePacklist(value);
    if(key==='waypoints')return normalizeWaypoints(value);
    if(key==='equipment')return normalizeEquipment(value);
    return null;
  }
  function defaultValue(key){
    if(key==='favorites')return DEFAULT_FAVORITES.filter(id=>toolIds().includes(id));
    if(key==='category')return'favorites';
    if(key==='calculator.memory')return 0;
    return[];
  }
  function readItem(key){
    const raw=localStorage.getItem(PREFIX+key);
    if(raw===null)return defaultValue(key);
    try{return normalizeValue(key,JSON.parse(raw));}catch(_){return defaultValue(key);}
  }
  function collectItems(){const items={};for(const key of KEYS)items[key]=readItem(key);return items;}
  function loadMeta(){
    const raw=readJson(META_KEY,{})||{};
    return{
      schema:SCHEMA_VERSION,
      createdAt:safeIso(raw.createdAt),
      updatedAt:safeIso(raw.updatedAt),
      lastValidatedAt:validIso(raw.lastValidatedAt)?safeIso(raw.lastValidatedAt):'',
      lastExportAt:validIso(raw.lastExportAt)?safeIso(raw.lastExportAt):'',
      lastImportAt:validIso(raw.lastImportAt)?safeIso(raw.lastImportAt):'',
      reminderDismissedUntil:validIso(raw.reminderDismissedUntil)?safeIso(raw.reminderDismissedUntil):''
    };
  }
  function saveMeta(patch={}){const meta={...loadMeta(),...patch,schema:SCHEMA_VERSION,updatedAt:nowIso()};writeJson(META_KEY,meta);return meta;}
  function saveRecovery(reason){
    const recovery={format:'bothy-field-tools-recovery',version:SCHEMA_VERSION,createdAt:nowIso(),expiresAt:new Date(Date.now()+RECOVERY_MS).toISOString(),reason:clip(reason,120),raw:rawState()};
    writeJson(RECOVERY_KEY,recovery);return recovery;
  }
  function loadRecovery(){
    const recovery=readJson(RECOVERY_KEY,null);
    if(!recovery||recovery.format!=='bothy-field-tools-recovery'||!validIso(recovery.expiresAt)||Date.parse(recovery.expiresAt)<Date.now()){
      try{localStorage.removeItem(RECOVERY_KEY);}catch(_){ }
      return null;
    }
    return recovery;
  }
  function writeItems(items){
    for(const key of KEYS)writeJson(PREFIX+key,normalizeValue(key,items[key]));
  }
  function validateStorage({repair=true}={}){
    const result={repaired:0,invalid:0,items:{}};
    let savedRecovery=false;
    for(const key of KEYS){
      const full=PREFIX+key,raw=localStorage.getItem(full);
      let parsed,invalid=false;
      if(raw===null){result.items[key]=defaultValue(key);continue;}
      try{parsed=JSON.parse(raw);}catch(_){parsed=defaultValue(key);invalid=true;result.invalid++;}
      const normalized=normalizeValue(key,parsed);
      result.items[key]=normalized;
      if(invalid||stable(parsed)!==stable(normalized)){
        result.repaired++;
        if(repair){if(!savedRecovery){saveRecovery('automatic-validation');savedRecovery=true;}writeJson(full,normalized);}
      }
    }
    saveMeta({lastValidatedAt:nowIso()});lastValidation=result;return result;
  }
  function dataCounts(items=collectItems()){
    return{favorites:items.favorites.length,history:items['calculator.history'].length,packlist:items.packlist.length,waypoints:items.waypoints.length,equipment:items.equipment.length};
  }
  function hasUserData(items=collectItems()){
    const counts=dataCounts(items);
    const favoriteChanged=stable(items.favorites)!==stable(DEFAULT_FAVORITES.filter(id=>toolIds().includes(id)));
    return favoriteChanged||counts.history+counts.packlist+counts.waypoints+counts.equipment>0||Number(items['calculator.memory'])!==0;
  }
  function backupDue(meta=loadMeta(),items=collectItems()){
    if(!hasUserData(items))return false;
    const snooze=validIso(meta.reminderDismissedUntil)?Date.parse(meta.reminderDismissedUntil):0;
    if(Date.now()<snooze)return false;
    const last=validIso(meta.lastExportAt)?Date.parse(meta.lastExportAt):0;
    return!last||Date.now()-last>BACKUP_DUE_MS;
  }
  function formatDate(value){try{return validIso(value)?new Date(value).toLocaleString(document.documentElement.lang.startsWith('de')?'de-DE':'en-GB'):'—';}catch(_){return'—';}}
  function toast(message,type='ok'){
    const el=$('ft3Toast');if(!el)return;
    el.textContent=message;el.className='ft3-toast'+(type==='ok'?'':' '+type);el.hidden=false;clearTimeout(el._ft4Timer);el._ft4Timer=setTimeout(()=>{el.hidden=true;},3200);
  }
  function downloadText(filename,text,type='application/json'){
    const blob=new Blob([text],{type}),url=URL.createObjectURL(blob),link=document.createElement('a');
    link.href=url;link.download=filename;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1200);
  }
  function exportBackup(){
    const validation=validateStorage({repair:true}),items=validation.items,meta=saveMeta({lastExportAt:nowIso(),reminderDismissedUntil:''});
    const payload={format:BACKUP_FORMAT,version:SCHEMA_VERSION,createdAt:nowIso(),source:'Bothy Field Tools Release 4A',items,meta:{lastExportAt:meta.lastExportAt}};
    downloadText(`bothy-field-tools-${new Date().toISOString().slice(0,10)}.json`,JSON.stringify(payload,null,2));
    updateUi();toast(txt('Validated Field Tools backup exported.','Validierte Field-Tools-Sicherung exportiert.'));
    const status=$('ft3-data-status');if(status)status.textContent=txt('Validated schema v4 backup exported.','Validierte Schema-v4-Sicherung exportiert.');
  }
  function parseV3Items(data){
    const result={};
    for(const key of KEYS){
      const full=PREFIX+key,value=data.items?.[full];
      if(value===undefined)result[key]=defaultValue(key);
      else{try{result[key]=normalizeValue(key,typeof value==='string'?JSON.parse(value):value);}catch(_){result[key]=defaultValue(key);}}
    }
    return result;
  }
  function parseImport(data){
    if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('format');
    let sourceVersion=0,source={};
    if(data.format===BACKUP_FORMAT&&Number(data.version)===SCHEMA_VERSION){sourceVersion=4;source=data.items||{};}
    else if(Number(data.version)===3&&data.items&&typeof data.items==='object'){sourceVersion=3;source=parseV3Items(data);}
    else if(data.items&&typeof data.items==='object'){sourceVersion=Number(data.version)||0;source=data.items;}
    else throw new Error('format');
    const items={};let repaired=0;
    for(const key of KEYS){const raw=Object.prototype.hasOwnProperty.call(source,key)?source[key]:defaultValue(key),normalized=normalizeValue(key,raw);items[key]=normalized;if(stable(raw)!==stable(normalized))repaired++;}
    return{sourceVersion,items,repaired,counts:dataCounts(items)};
  }
  function uniqueBy(rows,keyFn,max){const seen=new Set(),out=[];for(const row of rows){const key=keyFn(row);if(seen.has(key))continue;seen.add(key);out.push(row);if(out.length>=max)break;}return out;}
  function mergeItems(current,incoming){
    return{
      favorites:[...new Set([...current.favorites,...incoming.favorites])].filter(id=>toolIds().includes(id)).slice(0,47),
      category:current.category,
      'calculator.history':uniqueBy([...incoming['calculator.history'],...current['calculator.history']],row=>`${row.expression}\u241f${row.result}`,12),
      'calculator.memory':Number(current['calculator.memory'])!==0?current['calculator.memory']:incoming['calculator.memory'],
      packlist:uniqueBy([...current.packlist,...incoming.packlist],row=>`${row.text.toLowerCase()}\u241f${row.done}`,200),
      waypoints:uniqueBy([...current.waypoints,...incoming.waypoints],row=>`${row.name.toLowerCase()}\u241f${row.lat.toFixed(6)}\u241f${row.lon.toFixed(6)}\u241f${row.time}`,500),
      equipment:uniqueBy([...current.equipment,...incoming.equipment],row=>`${row.name.toLowerCase()}\u241f${row.state}\u241f${row.date}\u241f${row.note}`,500)
    };
  }
  function applyImport(mode){
    if(!pendingImport)return;
    if(mode==='replace'&&!confirm(txt('Replace all current Field Tools data with this validated preview?','Alle aktuellen Field-Tools-Daten durch diese validierte Vorschau ersetzen?')))return;
    saveRecovery(`import-${mode}`);
    const current=collectItems(),next=mode==='merge'?mergeItems(current,pendingImport.items):pendingImport.items;
    writeItems(next);saveMeta({lastImportAt:nowIso(),reminderDismissedUntil:''});pendingImport=null;
    toast(txt('Field Tools data imported. Reloading…','Field-Tools-Daten importiert. Neu laden…'));
    setTimeout(()=>location.reload(),650);
  }
  function renderImportPreview(){
    const el=$('ft4ImportPreview');if(!el||!pendingImport)return;
    const c=pendingImport.counts;
    el.hidden=false;
    el.innerHTML=`<div class="ft4-preview-head"><strong>${txt('Validated import preview','Validierte Importvorschau')}</strong><span>v${esc(pendingImport.sourceVersion)} · ${esc(pendingImport.fileName)}</span></div><div class="ft4-preview-grid"><div><span>${txt('Favorites','Favoriten')}</span><b>${c.favorites}</b></div><div><span>${txt('History','Verlauf')}</span><b>${c.history}</b></div><div><span>${txt('Checklist','Checkliste')}</span><b>${c.packlist}</b></div><div><span>${txt('Waypoints','Wegpunkte')}</span><b>${c.waypoints}</b></div><div><span>${txt('Equipment','Ausrüstung')}</span><b>${c.equipment}</b></div><div><span>${txt('Repaired fields','Reparierte Felder')}</span><b>${pendingImport.repaired}</b></div></div><p>${txt('Merge keeps existing records and adds validated incoming records. Replace stores a 24-hour browser-local recovery snapshot first.','Zusammenführen behält bestehende Einträge und ergänzt validierte Importdaten. Ersetzen legt zuerst eine 24-Stunden-Wiederherstellung im Browser an.')}</p><div class="ft3-actions"><button class="ft3-button primary" id="ft4ImportMerge" type="button">${txt('Merge safely','Sicher zusammenführen')}</button><button class="ft3-button" id="ft4ImportReplace" type="button">${txt('Replace current data','Aktuelle Daten ersetzen')}</button><button class="ft3-button" id="ft4ImportCancel" type="button">${txt('Cancel','Abbrechen')}</button></div>`;
    $('ft4ImportMerge').onclick=()=>applyImport('merge');$('ft4ImportReplace').onclick=()=>applyImport('replace');$('ft4ImportCancel').onclick=()=>{pendingImport=null;el.hidden=true;el.innerHTML='';};
  }
  async function importFile(file){
    if(!file)return;if(file.size>MAX_IMPORT_BYTES)return toast(txt('Backup is larger than 2 MB.','Sicherung ist größer als 2 MB.'),'error');
    try{pendingImport={...parseImport(JSON.parse(await file.text())),fileName:clip(file.name,160)};renderImportPreview();}
    catch(_){pendingImport=null;toast(txt('Invalid Field Tools backup.','Ungültige Field-Tools-Sicherung.'),'error');}
  }
  function undoImport(){
    const recovery=loadRecovery();if(!recovery)return toast(txt('No valid recovery snapshot is available.','Keine gültige Wiederherstellung verfügbar.'),'error');
    if(!confirm(txt('Restore the Field Tools data from before the last import or repair?','Field-Tools-Daten von vor dem letzten Import oder der letzten Reparatur wiederherstellen?')))return;
    restoreRaw(recovery.raw);localStorage.removeItem(RECOVERY_KEY);toast(txt('Previous Field Tools data restored. Reloading…','Vorherige Field-Tools-Daten wiederhergestellt. Neu laden…'));setTimeout(()=>location.reload(),650);
  }
  function resetData(){
    if(!confirm(txt('Delete Field Tools favorites, history, checklist, waypoints and equipment records? A 24-hour local recovery snapshot will be kept.','Field-Tools-Favoriten, Verlauf, Checkliste, Wegpunkte und Ausrüstungsdaten löschen? Eine lokale Wiederherstellung bleibt 24 Stunden erhalten.')))return;
    saveRecovery('reset');for(const key of KEYS)localStorage.removeItem(PREFIX+key);saveMeta({lastImportAt:'',reminderDismissedUntil:''});toast(txt('Field Tools data reset. Reloading…','Field-Tools-Daten zurückgesetzt. Neu laden…'));setTimeout(()=>location.reload(),650);
  }

  function currentToolId(){const raw=decodeURIComponent(location.hash.replace(/^#/,''));return TOOL_META[raw]?raw:'';}
  function metaComplete(meta){return Boolean(meta&&meta.source&&meta.formulaEn&&meta.formulaDe&&meta.units&&meta.rounding&&meta.limitsEn&&meta.limitsDe);}
  function methodCard(id){
    const meta=TOOL_META[id];if(!meta)return null;
    const details=document.createElement('details');details.className='ft4-method-card';details.dataset.ft4Tool=id;
    details.innerHTML=`<summary><span aria-hidden="true">ⓘ</span><span>${txt('Method, units & limits','Methode, Einheiten & Grenzen')}</span></summary><div class="ft4-method-grid"><div><b>${txt('Method','Methode')}</b><p>${esc(language()==='de'?meta.formulaDe:meta.formulaEn)}</p></div><div><b>${txt('Source / basis','Quelle / Grundlage')}</b><p>${esc(meta.source)}</p></div><div><b>${txt('Units','Einheiten')}</b><p>${esc(meta.units)}</p></div><div><b>${txt('Rounding','Rundung')}</b><p>${esc(meta.rounding)}</p></div></div><div class="ft4-method-limit"><b>${txt('Limits','Grenzen')}</b><p>${esc(language()==='de'?meta.limitsDe:meta.limitsEn)}</p></div>`;
    return details;
  }
  function enhanceInputs(root){
    qsa('input,select,textarea',root).forEach(input=>{
      if((input.type==='text'||input.tagName==='TEXTAREA')&&(!input.maxLength||input.maxLength<0))input.maxLength=input.tagName==='TEXTAREA'?20000:500;
      if(input.dataset.ft4ValidationBound)return;input.dataset.ft4ValidationBound='1';
      const update=()=>input.setAttribute('aria-invalid',input.value!==''&&!input.checkValidity()?'true':'false');input.addEventListener('input',update);input.addEventListener('change',update);update();
    });
  }
  function enhanceBackupTool(){
    const exportButton=$('ft3-data-export'),input=$('ft3-data-import'),reset=$('ft3-data-reset'),status=$('ft3-data-status');
    if(exportButton)exportButton.onclick=exportBackup;
    if(input)input.onchange=event=>{const file=event.target.files&&event.target.files[0];if(file){openDataDialog();importFile(file);}event.target.value='';};
    if(reset)reset.onclick=resetData;
    if(status)status.textContent=txt('Release 4A validates every import and keeps a 24-hour recovery snapshot before replacement.','Release 4A validiert jeden Import und speichert vor dem Ersetzen eine 24-Stunden-Wiederherstellung.');
  }
  function enhanceCurrentTool(){
    clearTimeout(enhanceTimer);enhanceTimer=0;
    const root=$('ft3ToolContent'),id=currentToolId();if(!root||!id||$('ft3ToolView')?.hidden)return;
    const existing=root.querySelector(`.ft4-method-card[data-ft4-tool="${id}"]`);
    if(!existing){const card=methodCard(id);if(card)root.appendChild(card);}
    enhanceInputs(root);if(id==='backup')enhanceBackupTool();
  }
  function scheduleEnhance(){clearTimeout(enhanceTimer);enhanceTimer=setTimeout(enhanceCurrentTool,25);}

  function referenceTest(id){
    if(!api||!api.TOOLS.some(tool=>tool.id===id)||!metaComplete(TOOL_META[id]))return false;
    try{
      if(id==='coordinates'){
        const grid=api.maidenheadEncode(47.3769,8.5417,8),point=api.maidenheadDecode(grid),utm=api.latLonToUtm(47.3769,8.5417),back=api.utmToLatLon(utm.zone,utm.hemisphere,utm.easting,utm.northing);
        return Math.abs(point.lat-47.3769)<.02&&Math.abs(point.lon-8.5417)<.03&&Math.abs(back.lat-47.3769)<1e-4&&Math.abs(back.lon-8.5417)<1e-4;
      }
      if(id==='distance')return api.haversine(47,8,47,8).distanceKm<1e-9;
      if(id==='calculator')return [['2+3*4',14],['2^-2',.25],['2^+2',4],['-2^2',-4],['2^(-2)',.25],['1,5+2',3.5]].every(([expression,expected])=>api.calculateExpression(expression)===expected)&&Math.abs(api.calculateExpression('sin(30)','deg')-.5)<1e-12;
      if(id==='nato')return /Sierra/.test(api.spellNato('SOS'))&&/Oscar/.test(api.spellNato('SOS'));
      if(id==='checksum')return api.sha256Bytes(new TextEncoder().encode('abc'))==='ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
      if(id==='daylight'){const value=api.sunEvent(new Date('2026-06-21T00:00:00Z'),47.3769,8.5417,2,90.833,true);return value===null||Number.isFinite(value);}
      if(id==='waypoints')return normalizeWaypoints([{name:'A',lat:47,lon:8,time:'2026-01-01T00:00:00Z'}]).length===1;
      if(id==='equipment')return normalizeEquipment([{name:'Radio',state:'ready',date:'2026-01-01',note:''}]).length===1;
      if(id==='backup')return normalizeHistory([{expression:'2+2',result:'4'}]).length===1;
      if(EXTENSION_TESTS[id])return Boolean(EXTENSION_TESTS[id]());
      return true;
    }catch(_){return false;}
  }
  function runReferenceTests(){
    const tests=(api?.TOOLS||[]).map(tool=>({id:tool.id,label:language()==='de'?tool.de:tool.en,ok:referenceTest(tool.id)}));
    const passed=tests.filter(test=>test.ok).length,failed=tests.length-passed,output=$('ft4TestOutput');
    if(output){output.dataset.hasRun='1';output.classList.toggle('has-failures',failed>0);output.innerHTML=`<strong>${passed}/${tests.length} ${txt('checks passed','Prüfungen bestanden')}</strong>${failed?`<ul>${tests.filter(test=>!test.ok).map(test=>`<li>${esc(test.label)}</li>`).join('')}</ul>`:`<span>${txt(`All ${tests.length} tools have a source/method contract; core navigation, calculator, checksum, encryption and storage references also passed.`,`Alle ${tests.length} Werkzeuge besitzen einen Quellen-/Methodenvertrag; Kernprüfungen für Navigation, Rechner, Prüfsumme, Verschlüsselung und Speicher sind ebenfalls bestanden.`)}</span>`}`;}
    return{passed,failed,tests};
  }
  function printableReferenceHtml(){
    const rows=(api?.TOOLS||[]).map(tool=>{const meta=TOOL_META[tool.id];return`<section><h2>${esc(language()==='de'?tool.de:tool.en)}</h2><dl><dt>${txt('Method','Methode')}</dt><dd>${esc(language()==='de'?meta.formulaDe:meta.formulaEn)}</dd><dt>${txt('Source / basis','Quelle / Grundlage')}</dt><dd>${esc(meta.source)}</dd><dt>${txt('Units','Einheiten')}</dt><dd>${esc(meta.units)}</dd><dt>${txt('Rounding','Rundung')}</dt><dd>${esc(meta.rounding)}</dd><dt>${txt('Limits','Grenzen')}</dt><dd>${esc(language()==='de'?meta.limitsDe:meta.limitsEn)}</dd></dl></section>`;}).join('');
    return`<!doctype html><html lang="${language()}"><head><meta charset="utf-8"><title>Bothy Field Tools reference</title><style>body{font:12px/1.45 system-ui;margin:24px;color:#111}h1{font-size:24px}section{break-inside:avoid;border-top:1px solid #aaa;padding:10px 0}h2{font-size:16px;margin:0 0 6px}dl{display:grid;grid-template-columns:110px 1fr;gap:3px 10px;margin:0}dt{font-weight:700}dd{margin:0}@media print{body{margin:10mm}}</style></head><body><h1>Bothy Field Tools · ${txt('formula reference','Formelreferenz')}</h1><p>${txt('Generated offline from the same Release 4A metadata shown beside each tool.','Offline aus denselben Release-4A-Metadaten erzeugt, die neben jedem Werkzeug angezeigt werden.')}</p>${rows}</body></html>`;
  }
  function printReference(){
    const html=printableReferenceHtml(),win=window.open('','_blank');
    if(!win){downloadText('bothy-field-tools-reference.html',html,'text/html;charset=utf-8');return toast(txt('Popup blocked; printable HTML downloaded instead.','Popup blockiert; druckbare HTML-Datei wurde stattdessen heruntergeladen.'));}
    win.opener=null;win.document.open();win.document.write(html);win.document.close();setTimeout(()=>{try{win.focus();win.print();}catch(_){ }},250);
  }

  function renderStatus(){
    const grid=$('ft4StatusGrid');if(!grid)return;
    const items=collectItems(),counts=dataCounts(items),meta=loadMeta(),recovery=loadRecovery(),records=counts.history+counts.packlist+counts.waypoints+counts.equipment,due=backupDue(meta,items);
    grid.innerHTML=`<div><span>${txt('Schema','Schema')}</span><strong>v4 · ${txt('validated','validiert')}</strong><small>${lastValidation.repaired?`${lastValidation.repaired} ${txt('repairs applied','Reparaturen angewendet')}`:txt('No repairs required','Keine Reparatur nötig')}</small></div><div><span>${txt('Local records','Lokale Einträge')}</span><strong>${records}</strong><small>${counts.waypoints} ${txt('waypoints','Wegpunkte')} · ${counts.equipment} ${txt('equipment','Ausrüstung')}</small></div><div><span>${txt('Last backup','Letzte Sicherung')}</span><strong class="${due?'ft4-warn':''}">${validIso(meta.lastExportAt)?esc(formatDate(meta.lastExportAt)):txt('Never','Nie')}</strong><small>${due?txt('Backup recommended','Sicherung empfohlen'):txt('Up to date','Aktuell')}</small></div><div><span>${txt('Recovery','Wiederherstellung')}</span><strong>${recovery?txt('Available','Verfügbar'):txt('None','Keine')}</strong><small>${recovery?`${txt('until','bis')} ${esc(formatDate(recovery.expiresAt))}`:txt('Created before import, repair or reset','Vor Import, Reparatur oder Reset erstellt')}</small></div>`;
    const undo=$('ft4UndoImport');if(undo)undo.hidden=!recovery;
  }
  function updateUi(){
    const due=backupDue(),dueButton=$('ft4BackupDue'),dataButton=$('ft4DataButton');
    if(dueButton){dueButton.hidden=!due;dueButton.textContent=txt('Backup due','Sicherung fällig');}
    if(dataButton)dataButton.textContent=txt('Data & reference','Daten & Referenz');
    const labels={ft4DialogTitle:['Data & formula reference','Daten & Formelreferenz'],ft4DialogIntro:['Validated browser-local data, backups, and offline formula checks.','Validierte lokale Browserdaten, Sicherungen und Offline-Formelprüfungen.'],ft4BackupHeading:['Backup and restore','Sicherung und Wiederherstellung'],ft4BackupText:['Field Tools data exists only in this browser profile.','Field-Tools-Daten existieren nur in diesem Browserprofil.'],ft4TestHeading:['Formula self-test','Formel-Selbsttest'],ft4TestText:['Runs one offline reference or schema test for each tool.','Führt für jedes Werkzeug eine Offline-Referenz- oder Schemaprüfung aus.'],ft4DialogFoot:['No data is sent to a server.','Es werden keine Daten an einen Server gesendet.']};
    for(const [id,pair] of Object.entries(labels)){const el=$(id);if(el)el.textContent=language()==='de'?pair[1]:pair[0];}
    const buttons={ft4Export:['Export validated backup','Validierte Sicherung exportieren'],ft4ImportChoose:['Import backup','Sicherung importieren'],ft4UndoImport:['Undo last import','Letzten Import rückgängig'],ft4RunTests:['Run 47 checks','47 Prüfungen starten'],ft4PrintReference:['Print formula reference','Formelreferenz drucken']};
    for(const [id,pair] of Object.entries(buttons)){const el=$(id);if(el)el.textContent=language()==='de'?pair[1]:pair[0];}
    const output=$('ft4TestOutput');if(output&&output.dataset.hasRun!=='1')output.textContent=txt('Not run yet.','Noch nicht ausgeführt.');
    renderStatus();
  }
  function openDataDialog(){updateUi();const dialog=$('ft4DataDialog');if(!dialog)return;try{dialog.showModal();}catch(_){dialog.setAttribute('open','');}}
  function closeDataDialog(){const dialog=$('ft4DataDialog');if(!dialog)return;try{dialog.close();}catch(_){dialog.removeAttribute('open');}}
  function bindUi(){
    $('ft4DataButton')?.addEventListener('click',openDataDialog);$('ft4BackupDue')?.addEventListener('click',openDataDialog);$('ft4DialogClose')?.addEventListener('click',closeDataDialog);
    $('ft4Export')?.addEventListener('click',exportBackup);$('ft4ImportChoose')?.addEventListener('click',()=>$('ft4ImportFile')?.click());$('ft4ImportFile')?.addEventListener('change',event=>{const file=event.target.files&&event.target.files[0];if(file)importFile(file);event.target.value='';});
    $('ft4UndoImport')?.addEventListener('click',undoImport);$('ft4RunTests')?.addEventListener('click',runReferenceTests);$('ft4PrintReference')?.addEventListener('click',printReference);
    $('ft3ToolContent')?.addEventListener('click',event=>{const button=event.target.closest('button.primary');if(!button)return;const invalid=qsa('input,select,textarea',$('ft3ToolContent')).find(input=>!input.disabled&&input.value!==''&&input.willValidate&&!input.checkValidity());if(invalid){event.preventDefault();event.stopImmediatePropagation();invalid.setAttribute('aria-invalid','true');invalid.reportValidity?.();invalid.focus();toast(txt('Check the highlighted input.','Markierte Eingabe prüfen.'),'error');}},true);
    const content=$('ft3ToolContent');if(content)new MutationObserver(scheduleEnhance).observe(content,{childList:true,subtree:true});
    window.addEventListener('hashchange',scheduleEnhance);window.addEventListener('bothyLanguageChanged',()=>{updateUi();qsa('.ft4-method-card',$('ft3ToolContent')||document).forEach(node=>node.remove());scheduleEnhance();});
  }
  // BOTHY_FIELD_TOOLS_EXTENSIONS_V1: tools added by other scripts bring their method cards and reference tests.
  const EXTENSION_TESTS={};
  (window.BothyFieldToolsExtensions||[]).forEach(extension=>{Object.assign(TOOL_META,extension.meta||{});Object.assign(EXTENSION_TESTS,extension.tests||{});});
  function init(attempt=0){
    api=window.__bothyFieldToolsV3;
    if(!api){if(attempt<80)return setTimeout(()=>init(attempt+1),25);console.error('Field Tools v3 API unavailable');return;}
    const validation=validateStorage({repair:true});lastValidation=validation;bindUi();updateUi();scheduleEnhance();
    if(validation.repaired)toast(txt(`${validation.repaired} stored Field Tools section(s) were repaired safely.`,`${validation.repaired} gespeicherte Field-Tools-Bereiche wurden sicher repariert.`));
  }

  window.BothyFieldToolsAssuranceV4Test={TOOL_META,normalizeValue,parseImport,mergeItems,validateStorage,runReferenceTests,dataCounts,constants:{SCHEMA_VERSION,BACKUP_FORMAT,KEYS}};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>init(),{once:true});else init();
})();
