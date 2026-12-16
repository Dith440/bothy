/* BOTHY_FIELD_TOOLS_LIST_V1: the Field tools and their categories. The tools' own page (field-tools-suite-v3.js) and
   the search page (/search/) use the same list. A tool opens with /tools/#<id>. */
(()=>{
'use strict';
const CATEGORIES=[
  {id:'favorites',icon:'star',en:'Favorites',de:'Favoriten',kickerEn:'PINNED',kickerDe:'ANGEHEFTET',descEn:'Your most-used tools in one place.',descDe:'Deine meistgenutzten Werkzeuge an einem Ort.'},
  {id:'all',icon:'grid',en:'All tools',de:'Alle Werkzeuge',kickerEn:'COMPLETE KIT',kickerDe:'GESAMTES KIT',descEn:'Browse every local utility.',descDe:'Alle lokalen Werkzeuge durchsuchen.'},
  {id:'navigation',icon:'compass',en:'Navigation',de:'Navigation',kickerEn:'POSITION + ROUTE',kickerDe:'POSITION + ROUTE',descEn:'Coordinates, bearings, daylight, routes, and map scale.',descDe:'Koordinaten, Peilung, Tageslicht, Routen und Kartenmaßstab.'},
  {id:'measurement',icon:'ruler',en:'Measurement',de:'Messen',kickerEn:'CALCULATE + CONVERT',kickerDe:'RECHNEN + UMWANDELN',descEn:'Calculator, units, geometry, slope, and gearing.',descDe:'Rechner, Einheiten, Geometrie, Steigung und Übersetzung.'},
  {id:'medical',icon:'medical',en:'Medical math',de:'Medizinische Berechnung',kickerEn:'REFERENCE + ARITHMETIC',kickerDe:'REFERENZ + RECHNUNG',descEn:'Scoring and arithmetic helpers—never a substitute for local protocols.',descDe:'Score- und Rechenhilfen—kein Ersatz für lokale Protokolle.'},
  {id:'survival',icon:'survival',en:'Survival',de:'Survival',kickerEn:'RESOURCES + CHECKLISTS',kickerDe:'RESSOURCEN + CHECKLISTEN',descEn:'Water, rations, packing, and distress references.',descDe:'Wasser, Rationen, Packlisten und Notsignale.'},
  {id:'communications',icon:'radio',en:'Communications',de:'Kommunikation',kickerEn:'RADIO + MESSAGES',kickerDe:'FUNK + MELDUNGEN',descEn:'NATO spelling, Morse, Q-codes, radio math, messages, and UTC.',descDe:'NATO-Buchstabieren, Morse, Q-Codes, Funkberechnung, Meldungen und UTC.'},
  {id:'electrical',icon:'bolt',en:'Electrical',de:'Elektrik',kickerEn:'POWER + ENERGY',kickerDe:'LEISTUNG + ENERGIE',descEn:'Ohm’s law, resistor colors, batteries, solar, dividers, and voltage drop.',descDe:'Ohmsches Gesetz, Widerstandsfarbcode, Akkus, Solar, Spannungsteiler und Spannungsfall.'},
  {id:'weather',icon:'cloud',en:'Weather',de:'Wetter',kickerEn:'FIELD CONDITIONS',kickerDe:'FELDBEDINGUNGEN',descEn:'Wind chill, heat index, dew point, Beaufort, and moon phase.',descDe:'Windchill, Hitzeindex, Taupunkt, Beaufort und Mondphase.'},
  {id:'utility',icon:'timer',en:'Utility',de:'Hilfsmittel',kickerEn:'TIME + LIGHT',kickerDe:'ZEIT + LICHT',descEn:'Timers, interval training, random values, and screen light.',descDe:'Timer, Intervalltraining, Zufallswerte und Bildschirmlicht.'},
  {id:'security',icon:'shield',en:'Data & Security',de:'Daten & Sicherheit',kickerEn:'OFFLINE + PRIVATE',kickerDe:'OFFLINE + PRIVAT',descEn:'Encrypt messages and files, check downloads, make passwords, and convert data. Nothing leaves this device.',descDe:'Nachrichten und Dateien verschlüsseln, Downloads prüfen, Passwörter erzeugen und Daten umwandeln. Nichts verlässt dieses Gerät.'},
  {id:'logging',icon:'log',en:'Logging',de:'Protokolle',kickerEn:'LOCAL RECORDS',kickerDe:'LOKALE PROTOKOLLE',descEn:'Waypoints, equipment, and Field Tools data export.',descDe:'Wegpunkte, Ausrüstung und Field-Tools-Datenexport.'}
];

const TOOLS=[
  {id:'coordinates',cat:'navigation',icon:'compass',en:'Coordinates & grids',de:'Koordinaten & Raster',descEn:'Decimal, DMS, UTM, and Maidenhead conversion.',descDe:'Dezimal, DMS, UTM und Maidenhead umrechnen.',keywords:'lat lon gps utm dms maidenhead grid'},
  {id:'distance',cat:'navigation',icon:'route',en:'Distance & bearing',de:'Distanz & Peilung',descEn:'Great-circle distance and initial bearing.',descDe:'Großkreisdistanz und Anfangspeilung.',keywords:'route bearing distance compass'},
  {id:'route',cat:'navigation',icon:'route',en:'Route & ETA',de:'Route & Ankunft',descEn:'Travel time, breaks, and estimated arrival.',descDe:'Fahrzeit, Pausen und voraussichtliche Ankunft.',keywords:'eta speed travel pace'},
  {id:'daylight',cat:'navigation',icon:'sun',en:'Daylight window',de:'Tageslichtfenster',descEn:'Offline sunrise, sunset, and civil twilight.',descDe:'Offline Sonnenaufgang, Sonnenuntergang und Dämmerung.',keywords:'sun dawn dusk daylight'},
  {id:'mapscale',cat:'navigation',icon:'ruler',en:'Map scale',de:'Kartenmaßstab',descEn:'Convert map measurements to ground distance.',descDe:'Kartenmaße in reale Entfernung umrechnen.',keywords:'map scale distance'},

  {id:'calculator',cat:'measurement',icon:'calculator',en:'Calculator',de:'Rechner',descEn:'Clean everyday calculator with optional scientific functions.',descDe:'Einfacher Rechner mit optionalen wissenschaftlichen Funktionen.',keywords:'scientific math arithmetic'},
  {id:'units',cat:'measurement',icon:'ruler',en:'Unit converter',de:'Einheitenrechner',descEn:'Length, area, mass, volume, speed, pressure, energy, and data.',descDe:'Länge, Fläche, Masse, Volumen, Geschwindigkeit, Druck, Energie und Daten.',keywords:'convert units metric imperial'},
  {id:'triangle',cat:'measurement',icon:'triangle',en:'Right triangle',de:'Rechtwinkliges Dreieck',descEn:'Solve sides, angles, area, and perimeter.',descDe:'Seiten, Winkel, Fläche und Umfang berechnen.',keywords:'geometry pythagoras angle'},
  {id:'slope',cat:'measurement',icon:'ruler',en:'Slope & grade',de:'Steigung & Gefälle',descEn:'Rise, run, angle, percentage, and ratio.',descDe:'Höhe, Strecke, Winkel, Prozent und Verhältnis.',keywords:'terrain incline grade'},
  {id:'gearing',cat:'measurement',icon:'gear',en:'Gear ratio',de:'Übersetzung',descEn:'Ratio, development, and speed from cadence.',descDe:'Übersetzung, Entfaltung und Geschwindigkeit aus Trittfrequenz.',keywords:'bike gear cadence speed'},

  {id:'gcs',cat:'medical',icon:'medical',en:'Glasgow Coma Scale',de:'Glasgow Coma Scale',descEn:'Add eye, verbal, and motor scores with a source reminder.',descDe:'Augen-, Sprach- und Motorikwerte mit Quellenhinweis addieren.',keywords:'gcs consciousness score'},
  {id:'vitals',cat:'medical',icon:'heart',en:'Pulse / respiration counter',de:'Puls- / Atemzähler',descEn:'Timed tap counter with a per-minute estimate.',descDe:'Zeitgesteuerter Tippzähler mit Minutenwert.',keywords:'pulse heart respiratory rate timer'},
  {id:'bmi',cat:'medical',icon:'medical',en:'BMI & body surface area',de:'BMI & Körperoberfläche',descEn:'Arithmetic-only BMI and Mosteller BSA.',descDe:'Reine Berechnung von BMI und Mosteller-KOF.',keywords:'weight height bsa body'},
  {id:'dosemath',cat:'medical',icon:'calculator',en:'Dose arithmetic',de:'Dosisberechnung',descEn:'Weight-based dose and concentration arithmetic—no drug advice.',descDe:'Gewichts- und Konzentrationsrechnung—keine Arzneimittelberatung.',keywords:'mg kg concentration ml'},
  {id:'infusion',cat:'medical',icon:'drop',en:'Infusion rate arithmetic',de:'Infusionsraten-Rechnung',descEn:'Volume, duration, mL/h, and drops/min.',descDe:'Volumen, Dauer, mL/h und Tropfen/min.',keywords:'fluid rate drops drip'},

  {id:'water',cat:'survival',icon:'water',en:'Water planner',de:'Wasserplaner',descEn:'Estimate days from your own daily allowance.',descDe:'Tage anhand des selbst gewählten Tagesbedarfs schätzen.',keywords:'water liters people days'},
  {id:'rations',cat:'survival',icon:'pack',en:'Ration planner',de:'Rationsplaner',descEn:'Estimate food days from stored calories.',descDe:'Versorgungstage aus vorhandenen Kalorien schätzen.',keywords:'food calories people days'},
  {id:'packlist',cat:'survival',icon:'pack',en:'Pack checklist',de:'Packliste',descEn:'Editable local checklist with field presets.',descDe:'Bearbeitbare lokale Checkliste mit Feldvorgaben.',keywords:'bag checklist equipment'},
  {id:'signals',cat:'survival',icon:'signal',en:'Distress signals',de:'Notsignale',descEn:'Compact SOS and common field-signal reference.',descDe:'Kompakte SOS- und Feldsignalreferenz.',keywords:'sos distress whistle flash'},

  {id:'nato',cat:'communications',icon:'radio',en:'NATO phonetic alphabet',de:'NATO-Buchstabieralphabet',descEn:'Spell text using the NATO alphabet.',descDe:'Text mit dem NATO-Alphabet buchstabieren.',keywords:'phonetic spelling radio'},
  {id:'morse',cat:'communications',icon:'signal',en:'Morse encoder / decoder',de:'Morse-Encoder / Decoder',descEn:'Convert text and Morse locally.',descDe:'Text und Morse lokal umwandeln.',keywords:'cw code sos'},
  {id:'qcodes',cat:'communications',icon:'radio',en:'Q-code reference',de:'Q-Code-Referenz',descEn:'Search common amateur-radio Q-codes.',descDe:'Häufige Amateurfunk-Q-Codes durchsuchen.',keywords:'qth qrm qrn qsl qso'},
  {id:'radio',cat:'communications',icon:'radio',en:'Frequency & wavelength',de:'Frequenz & Wellenlänge',descEn:'Wavelength and quarter-wave antenna estimate.',descDe:'Wellenlänge und Viertelwellen-Antennenschätzung.',keywords:'mhz antenna wavelength'},
  {id:'message',cat:'communications',icon:'message',en:'Message builder',de:'Meldung erstellen',descEn:'Build concise radio, SITREP, and assistance messages.',descDe:'Kurze Funk-, SITREP- und Hilfsmeldungen erstellen.',keywords:'sitrep radio template help'},
  {id:'utc',cat:'communications',icon:'timer',en:'UTC / local time',de:'UTC / Ortszeit',descEn:'Convert a time between UTC offsets.',descDe:'Zeit zwischen UTC-Abweichungen umrechnen.',keywords:'timezone time zulu'},

  {id:'ohm',cat:'electrical',icon:'bolt',en:'Ohm’s law',de:'Ohmsches Gesetz',descEn:'Calculate V, I, R, and P from two known values.',descDe:'V, I, R und P aus zwei bekannten Werten berechnen.',keywords:'voltage current resistance power'},
  {id:'divider',cat:'electrical',icon:'resistor',en:'Voltage divider',de:'Spannungsteiler',descEn:'Output voltage and resistor current.',descDe:'Ausgangsspannung und Widerstandsstrom.',keywords:'resistor voltage divider'},
  {id:'battery',cat:'electrical',icon:'battery',en:'Battery runtime',de:'Akkulaufzeit',descEn:'Runtime from Wh or Ah, voltage, load, and efficiency.',descDe:'Laufzeit aus Wh oder Ah, Spannung, Last und Wirkungsgrad.',keywords:'battery runtime watt hour'},
  {id:'solar',cat:'electrical',icon:'solar',en:'Solar charging',de:'Solarladung',descEn:'Daily yield and approximate battery charge time.',descDe:'Tagesertrag und ungefähre Akkuladezeit.',keywords:'panel sun hours energy'},
  {id:'voltagedrop',cat:'electrical',icon:'bolt',en:'DC voltage drop',de:'DC-Spannungsfall',descEn:'Two-wire voltage drop for copper or aluminium cable.',descDe:'Zweiadriger Spannungsfall für Kupfer- oder Aluminiumkabel.',keywords:'wire cable current length'},

  {id:'windchill',cat:'weather',icon:'wind',en:'Wind chill',de:'Windchill',descEn:'Cold-weather apparent temperature estimate.',descDe:'Gefühlte Temperatur bei Kälte und Wind.',keywords:'cold wind temperature'},
  {id:'heatindex',cat:'weather',icon:'sun',en:'Heat index',de:'Hitzeindex',descEn:'Warm-weather apparent temperature estimate.',descDe:'Gefühlte Temperatur bei Hitze und Feuchte.',keywords:'heat humidity temperature'},
  {id:'dewpoint',cat:'weather',icon:'drop',en:'Dew point',de:'Taupunkt',descEn:'Dew point from temperature and relative humidity.',descDe:'Taupunkt aus Temperatur und relativer Feuchte.',keywords:'humidity condensation'},
  {id:'beaufort',cat:'weather',icon:'wind',en:'Beaufort scale',de:'Beaufort-Skala',descEn:'Convert wind speed to Beaufort force and description.',descDe:'Windgeschwindigkeit in Beaufort und Beschreibung umrechnen.',keywords:'wind force knots kmh'},
  {id:'moon',cat:'weather',icon:'moon',en:'Moon phase',de:'Mondphase',descEn:'Approximate lunar age, illumination, and phase.',descDe:'Ungefähres Mondalter, Beleuchtung und Phase.',keywords:'lunar date night'},

  {id:'stopwatch',cat:'utility',icon:'timer',en:'Stopwatch',de:'Stoppuhr',descEn:'Stopwatch with lap times.',descDe:'Stoppuhr mit Rundenzeiten.',keywords:'time lap'},
  {id:'countdown',cat:'utility',icon:'timer',en:'Countdown',de:'Countdown',descEn:'Preset or custom countdown timer.',descDe:'Voreingestellter oder eigener Countdown.',keywords:'timer alarm'},
  {id:'interval',cat:'utility',icon:'timer',en:'Interval timer',de:'Intervalltimer',descEn:'Repeating work and rest periods.',descDe:'Wiederholte Arbeits- und Ruhephasen.',keywords:'training maintenance rounds'},
  {id:'checksum',cat:'security',icon:'hash',en:'Checksum',de:'Prüfsumme',descEn:'SHA-256, SHA-512, SHA-1 or MD5 of text or a file, and does it match?',descDe:'SHA-256, SHA-512, SHA-1 oder MD5 von Text oder einer Datei, und stimmt sie?',keywords:'hash verify file sha256 sha512 md5 sha1 download iso'},
  {id:'passphrase',cat:'security',icon:'key',en:'Passwords & passphrases',de:'Passwörter & Passphrasen',descEn:'Random passwords and passphrases with their strength, plus UUIDs, dice and coins.',descDe:'Zufällige Passwörter und Passphrasen mit ihrer Stärke, dazu UUIDs, Würfel und Münzen.',keywords:'password passphrase generator entropy uuid dice coin random'},
  {id:'flashlight',cat:'utility',icon:'flashlight',en:'Screen light',de:'Bildschirmlicht',descEn:'Full-screen white, red, or amber light.',descDe:'Vollbild-Licht in Weiß, Rot oder Bernstein.',keywords:'light torch red night'},

  {id:'encrypt-text',cat:'security',icon:'lock',en:'Encrypt a message',de:'Nachricht verschlüsseln',descEn:'Lock text with a passphrase, to send over Mesh, radio or paper.',descDe:'Text mit einer Passphrase sperren, für Mesh, Funk oder Papier.',keywords:'encrypt decrypt cipher aes secret message passphrase'},
  {id:'encrypt-file',cat:'security',icon:'file',en:'Encrypt a file',de:'Datei verschlüsseln',descEn:'Lock any file with a passphrase, and open it again.',descDe:'Jede Datei mit einer Passphrase sperren und wieder öffnen.',keywords:'encrypt decrypt file aes bothyenc secret'},
  {id:'encode',cat:'security',icon:'code',en:'Encode & decode',de:'Kodieren & dekodieren',descEn:'Base64, URL, hex and HTML entities, both ways.',descDe:'Base64, URL, Hex und HTML-Entities, in beide Richtungen.',keywords:'base64 url hex html encode decode utf8'},
  {id:'bases',cat:'security',icon:'code',en:'Number bases',de:'Zahlensysteme',descEn:'Decimal, hexadecimal, binary, and octal.',descDe:'Dezimal, Hexadezimal, Binär und Oktal.',keywords:'binary hex octal decimal'},
  {id:'ascii',cat:'security',icon:'code',en:'ASCII table',de:'ASCII-Tabelle',descEn:'Search printable ASCII characters and codes.',descDe:'Druckbare ASCII-Zeichen und Codes durchsuchen.',keywords:'character code text'},
  {id:'secret-share',cat:'security',icon:'split',en:'Secret sharing',de:'Geheimnis teilen',descEn:'Split a secret into parts; any chosen number bring it back.',descDe:'Ein Geheimnis in Teile aufteilen; eine gewählte Anzahl stellt es wieder her.',keywords:'shamir split share secret backup passphrase vault parts'},
  {id:'qr',cat:'security',icon:'qr',en:'QR codes',de:'QR-Codes',descEn:'Make a QR code from text, Wi-Fi, a contact or a place; read one.',descDe:'QR-Code aus Text, WLAN, Kontakt oder Ort erstellen; einen lesen.',keywords:'qr code barcode wifi wlan vcard contact scan'},
  {id:'one-time-pad',cat:'security',icon:'pad',en:'One-time pad',de:'One-Time-Pad',descEn:'Printable pad sheets; encrypt short messages for radio by hand.',descDe:'Druckbare Blätter; kurze Nachrichten für Funk von Hand verschlüsseln.',keywords:'otp one time pad cipher radio numbers letters vernam'},
  {id:'totp',cat:'security',icon:'key',en:'2FA codes (TOTP)',de:'2FA-Codes (TOTP)',descEn:'Sign-in codes from an account’s setup key, without the phone.',descDe:'Anmeldecodes aus dem Einrichtungsschlüssel eines Kontos, ohne Handy.',keywords:'totp 2fa mfa authenticator otp code google authenticator'},
  {id:'network',cat:'security',icon:'network',en:'Network',de:'Netzwerk',descEn:'IPv4 and IPv6 subnets, and what a MAC address says.',descDe:'IPv4- und IPv6-Subnetze, und was eine MAC-Adresse sagt.',keywords:'ip ipv4 ipv6 cidr subnet netmask mac oui vendor network'},
  {id:'json',cat:'security',icon:'braces',en:'JSON',de:'JSON',descEn:'Check JSON, find the error, format or compact it.',descDe:'JSON prüfen, den Fehler finden, formatieren oder kompakt machen.',keywords:'json format validate pretty minify lint'},
  {id:'diff',cat:'security',icon:'diff',en:'Compare texts',de:'Texte vergleichen',descEn:'Lines removed and added between two versions.',descDe:'Entfernte und hinzugefügte Zeilen zwischen zwei Fassungen.',keywords:'diff compare text changes config versions'},
  {id:'regex',cat:'security',icon:'regex',en:'Regex tester',de:'Regex-Tester',descEn:'Try a regular expression: matches, groups, replacement.',descDe:'Regulären Ausdruck ausprobieren: Treffer, Gruppen, Ersetzung.',keywords:'regex regexp regular expression pattern match replace'},
  {id:'unixtime',cat:'security',icon:'clock',en:'Unix time',de:'Unix-Zeit',descEn:'Unix timestamps to dates and back.',descDe:'Unix-Zeitstempel in Daten und zurück.',keywords:'unix epoch timestamp time date iso 8601 log'},
  {id:'resistor',cat:'electrical',icon:'resistor',en:'Resistor color code',de:'Widerstandsfarbcode',descEn:'Four-band resistance and tolerance lookup.',descDe:'Vierband-Widerstand und Toleranz nachschlagen.',keywords:'ohm color bands electronics elektrik widerstand farbcode'},

  {id:'waypoints',cat:'logging',icon:'pin',en:'Waypoint log',de:'Wegpunktprotokoll',descEn:'Store named coordinates locally and export CSV.',descDe:'Benannte Koordinaten lokal speichern und als CSV exportieren.',keywords:'gps log location'},
  {id:'equipment',cat:'logging',icon:'check',en:'Equipment log',de:'Ausrüstungsprotokoll',descEn:'Track equipment condition and service notes.',descDe:'Zustand und Wartungshinweise von Ausrüstung verfolgen.',keywords:'inventory maintenance checklist'},
  {id:'backup',cat:'logging',icon:'backup',en:'Field Tools backup',de:'Field-Tools-Backup',descEn:'Export or import all Field Tools local data.',descDe:'Alle lokalen Field-Tools-Daten exportieren oder importieren.',keywords:'json export import backup'},
];
window.BothyFieldToolsList={CATEGORIES,TOOLS};
})();
