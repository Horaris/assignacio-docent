/**
 * Esquema del full "Gestio horaris" (estructura objectiu aprovada a la fase 0).
 *
 * Aquest fitxer és la referència única de pestanyes i columnes. El fan servir
 * la migració i, més endavant, l'API de l'aplicació. Les columnes es llegeixen
 * sempre pel NOM de la capçalera, mai per la lletra.
 *
 * Tipus de columna:
 *   text  → format de text pla (conserva zeros inicials: 0232, 501…)
 *   num   → número
 *   pct   → percentatge (es desa 0,71 i es mostra 71 %)
 *   data  → data (dd/mm/aaaa)
 *   datahora → data i hora
 *   bool  → casella de selecció
 *
 * ref: validació amb desplegable contra la columna ID (o la indicada) d'una altra pestanya.
 * llista: validació contra una columna de la pestanya oculta "Llistes".
 */

/** Columnes de control: ID i Actiu al principi; Darrera modificació, Modificat per i Versió al final. */
var COLS_INICI = [
  { nom: 'ID', tipus: 'text' },
  { nom: 'Actiu', tipus: 'bool' }
];
var COLS_FINAL = [
  { nom: 'Darrera modificació', tipus: 'datahora' },
  { nom: 'Modificat per', tipus: 'text' },
  { nom: 'Versió', tipus: 'num' }
];
var COLS_COMUNES = COLS_INICI.concat(COLS_FINAL);

var LLISTES = {
  'Jornada': [1, 0.75, 0.5, 0],
  'Situació': ['D', 'CS', 'I', 'L', 'PP'],
  'Nivell de català': ['B1', 'B2', 'C1', 'C2'],
  'Modalitat': ['Sol', 'Desdoblament', 'Codocència', 'Quadrimestral'],
  'Quadrimestre': ['1r', '2n'],
  'Període': ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'],
  'Tipus d\'espai': ['Taller', 'Aula de teoria', 'Laboratori', 'Altres'],
  'Rol': ['Administrador', 'Equip directiu', 'Coordinació', 'Cap de departament', 'Administrador de sucre'],
  'Torn': ['Matí', 'Tarda'],
  'Dia': ['Dilluns', 'Dimarts', 'Dimecres', 'Dijous', 'Divendres'],
  'Tipus de disponibilitat': ['Docent', 'Grup', 'Aula'],
  // Desiderates: «Es podria» (blau) és el valor per defecte i no es desa
  'Nivell de disponibilitat': ['No', 'Millor no', 'Es podria', 'Sí'],
  'Validació de desiderata': ['Pendent', 'Validada', 'Rebutjada'],
  'Estat de substitució': ['Activa', 'Tancada'],
  'Continuïtat': ['Continua', 'Pendent de confirmar', 'No continua', 'Nou'],
  'Fila del quadre': ['Automàtic', 'Segons el grup', 'ESO · ESO', 'BAT · Batxillerat', 'CFGB · C. form. g. bàsic', 'CFGM · C. form. g. mitjà', 'CFGS · C. form. g. superior', 'T-ESO · Tutoria ESO', 'T-BAT · Tutoria Batxillerat', 'T-FP · Tutoria FP', 'FCT · FCT - FP', 'PSI · Suport tècnic profes.', 'SIEI · Suport inten. Ed inclusiva', 'IFE · Itin. form. profes. IFE', 'PFI · Prog. de formació i inserció', 'CAM · Curs accés CFGM', 'CPIGS · Curs preparació inc. CFGS', 'PPAS · Preparació proves accés', 'IOC · IOC – suport', 'CEFP · Curs d\'especialització', 'CD · Càrrec directiu', 'CC · Càrrec coordinació', 'RD/RC · Reunions', 'G · Guàrdies', 'Altres', 'Fora del quadre (hores al centre)'],
  'Columna del quadre': ['Automàtic', 'Lectiva', 'Horari fix', 'Hores al centre']
};

/** Pestanyes on es busquen les matèries d'un grup: FP (Mòduls) i ESO / Batxillerat. */
var PESTANYES_MATERIES = ['Mòduls', 'Matèries ESO', 'Matèries Batxillerat'];

var ESQUEMA = {
  'Configuració': { comunes: true, cols: [
    { nom: 'Valor', tipus: 'text' },
    { nom: 'Descripció', tipus: 'text' }
  ]},
  'Departaments': { comunes: true, cols: [
    { nom: 'Nom', tipus: 'text' },
    { nom: 'Àlies', tipus: 'text' },
    { nom: 'Publicat al professorat', tipus: 'bool' },
    { nom: 'Horari publicat', tipus: 'bool' },
    { nom: 'Edició bloquejada', tipus: 'bool' }
  ]},
  'Reunions': { comunes: true, cols: [
    { nom: 'Departament', tipus: 'text', ref: 'Departaments' },
    { nom: 'Nom', tipus: 'text' },
    { nom: 'Hores', tipus: 'num', min: 0 }
  ]},
  'Especialitats': { comunes: true, cols: [
    { nom: 'Nom', tipus: 'text' }
  ]},
  'Ensenyaments': { comunes: true, cols: [
    { nom: 'Nom', tipus: 'text' }
  ]},
  'Cicles': { comunes: true, cols: [
    { nom: 'Codi Generalitat', tipus: 'text' },
    { nom: 'Ensenyament', tipus: 'text', ref: 'Ensenyaments' },
    { nom: 'Nom', tipus: 'text' }
  ]},
  'Grups': { comunes: true, cols: [
    { nom: 'Cicle', tipus: 'text', ref: 'Cicles' },
    { nom: 'Curs', tipus: 'text' },
    { nom: 'Nom', tipus: 'text' },
    { nom: 'Torn', tipus: 'text', llista: 'Torn' },
    { nom: 'Per reptes', tipus: 'bool' }                                  // metodologia per reptes (CEFA…): blocs del grup sense mòdul (codi REPTES)
  ]},
  'Mòduls': { comunes: true, cols: [
    { nom: 'Cicle', tipus: 'text', ref: 'Cicles' },
    { nom: 'Mòdul', tipus: 'text' },
    { nom: 'Nom', tipus: 'text' },
    { nom: 'Departament', tipus: 'text', ref: 'Departaments' },
    { nom: 'Hores setmana', tipus: 'num', min: 0 },
    { nom: '% desdoblament currículum', tipus: 'pct', min: 0 },
    { nom: 'Hores desdoblament currículum', tipus: 'num', min: 0 },
    { nom: 'Hores desdoblament assignades', tipus: 'num', min: 0 },
    { nom: 'Hores empresa', tipus: 'num', min: 0 },
    { nom: 'Hores curriculars anuals', tipus: 'num', min: 0 },
    { nom: 'Hores desdoblament anuals', tipus: 'num', min: 0 },
    { nom: 'Especialitat 1', tipus: 'text', ref: 'Especialitats' },
    { nom: 'Especialitat 2', tipus: 'text', ref: 'Especialitats' },
    { nom: 'Especialitat 3', tipus: 'text', ref: 'Especialitats' },
    { nom: 'Especialitat 4', tipus: 'text', ref: 'Especialitats' }
  ]},
  'RAs': { comunes: true, cols: [
    { nom: 'Codi Generalitat', tipus: 'text' },
    { nom: 'Mòdul', tipus: 'text' },
    { nom: 'RA', tipus: 'text' },
    { nom: 'Nom del RA', tipus: 'text' }
  ]},
  'Mòduls per grup': { comunes: true, cols: [
    { nom: 'Grup', tipus: 'text', ref: 'Grups' },
    { nom: 'Mòdul', tipus: 'text', ref: 'Mòduls', refCol: 'Mòdul', refAlt: ['Matèries ESO', 'Matèries Batxillerat'] },
    { nom: 'Departament', tipus: 'text', ref: 'Departaments' },
    { nom: 'Quadrimestre', tipus: 'text', llista: 'Quadrimestre' },      // mòdul quadrimestral: 1r o 2n (buit = anual)
    { nom: 'Lligat amb', tipus: 'text' },                                 // mòdul del mateix grup que fa l'altre quadrimestre
    { nom: 'Període', tipus: 'text', llista: 'Període' }                  // P1, P2…: mòduls que es fan un darrere l'altre a les mateixes franges (CEFA)
  ]},
  'Professorat': { comunes: true, cols: [
    { nom: 'Acrònim', tipus: 'text' },
    { nom: 'Nom', tipus: 'text' },
    { nom: 'Cognom 1', tipus: 'text' },
    { nom: 'Cognom 2', tipus: 'text' },
    { nom: 'Vacant', tipus: 'bool' },
    { nom: 'Departament', tipus: 'text', ref: 'Departaments' },
    { nom: 'Especialitat 1', tipus: 'text', ref: 'Especialitats' },
    { nom: 'Especialitat 2', tipus: 'text', ref: 'Especialitats' },
    { nom: 'Especialitat 3', tipus: 'text', ref: 'Especialitats' },
    { nom: 'Jornada', tipus: 'num', llista: 'Jornada' },
    { nom: 'Situació', tipus: 'text', llista: 'Situació' },
    { nom: 'Correu biada', tipus: 'text' },
    { nom: 'Correu XTEC', tipus: 'text' },
    { nom: 'Naixement', tipus: 'data', sensible: true },
    { nom: 'Major de 55 a 1/9', tipus: 'bool' },
    { nom: 'Aplica reducció 55+', tipus: 'bool' },
    { nom: 'DNI', tipus: 'text', sensible: true },
    { nom: 'Mòbil', tipus: 'text', sensible: true },
    { nom: 'Incorporació a la docència', tipus: 'data' },
    // Curs nou: el cap de departament confirma qui continua (els definitius continuen per defecte)
    { nom: 'Continuïtat', tipus: 'text', llista: 'Continuïtat' },
    // L'administrador decideix (a Permisos) qui del professorat pot veure el seu horari. Buit = el pot veure.
    { nom: 'Nivell de català', tipus: 'text', llista: 'Nivell de català' },
    { nom: 'Horari visible', tipus: 'bool' },
    { nom: 'Visualització', tipus: 'bool' },
    { nom: 'Excepcions', tipus: 'text' }
  ]},
  'Professorat no actiu': { comunes: true, colsDe: 'Professorat', colsExtra: [
    { nom: 'Data de baixa', tipus: 'data' },
    { nom: 'Motiu', tipus: 'text' }
  ]},
  'Càrrecs': { comunes: true, cols: [
    { nom: 'Grup de càrrecs', tipus: 'text' },
    { nom: 'Càrrec', tipus: 'text' },
    { nom: 'Nom a la llegenda', tipus: 'text' },
    { nom: 'Acrònim horari', tipus: 'text' },
    { nom: 'Acrònim per al cap', tipus: 'text' },
    { nom: 'Hores lectives', tipus: 'num', min: 0 },
    { nom: 'Hores dedicació', tipus: 'num', min: 0 },
    { nom: 'Hores centre', tipus: 'num', min: 0 },
    { nom: 'Docent', tipus: 'text', ref: 'Professorat', refCol: 'Acrònim' },
    { nom: 'Text original', tipus: 'text' },
    { nom: 'Plaça mare', tipus: 'text', ref: 'Càrrecs' }
  ]},
  'Espais': { comunes: true, cols: [
    { nom: 'Nom', tipus: 'text' },
    { nom: 'Tipus', tipus: 'text', llista: 'Tipus d\'espai' },
    { nom: 'També és', tipus: 'text' },                    // altres usos, separats per comes (p. ex. «Aula de teoria, Laboratori»)
    { nom: 'Assignable a classes', tipus: 'bool' },
    { nom: 'Superfície (m²)', tipus: 'num', min: 0 },
    { nom: 'Aforament', tipus: 'num', min: 0 }
  ]},
  'Correus': { comunes: true, cols: [
    { nom: 'Correu', tipus: 'text' },
    { nom: 'Rol', tipus: 'text', llista: 'Rol' },
    { nom: 'Càrrec', tipus: 'text' },
    { nom: 'Departament', tipus: 'text', ref: 'Departaments' },
    { nom: 'Edició bloquejada', tipus: 'bool' },
    { nom: 'Permisos d\'edició', tipus: 'text' },
    { nom: 'Visualització', tipus: 'bool' },
    { nom: 'Nivell', tipus: 'text' },
    { nom: 'Excepcions', tipus: 'text' },
    { nom: 'Actiu des de', tipus: 'data' },
    { nom: 'Actiu fins a', tipus: 'data' }
  ]},
  'Blocs': { comunes: true, cols: [
    { nom: 'Grup', tipus: 'text', ref: 'Grups' },
    { nom: 'Mòdul', tipus: 'text', ref: 'Mòduls', refCol: 'Mòdul', refAlt: ['Matèries ESO', 'Matèries Batxillerat'] },
    { nom: 'Durada', tipus: 'num', min: 0 },
    { nom: 'Modalitat', tipus: 'text', llista: 'Modalitat' },
    { nom: 'Docent 1', tipus: 'text', ref: 'Professorat', refCol: 'Acrònim' },
    { nom: 'Mòdul 1', tipus: 'text', ref: 'Mòduls', refCol: 'Mòdul', refAlt: ['Matèries ESO', 'Matèries Batxillerat'] },
    { nom: 'Espais 1', tipus: 'text' },
    { nom: 'Docent 2', tipus: 'text', ref: 'Professorat', refCol: 'Acrònim' },
    { nom: 'Mòdul 2', tipus: 'text', ref: 'Mòduls', refCol: 'Mòdul', refAlt: ['Matèries ESO', 'Matèries Batxillerat'] },
    { nom: 'Espais 2', tipus: 'text' },
    { nom: 'Dia', tipus: 'text', llista: 'Dia' },
    { nom: 'Inici', tipus: 'text' },
    { nom: 'Final', tipus: 'text' },
    { nom: 'Franja compartida', tipus: 'bool' },
    { nom: 'Fix', tipus: 'bool' },
    { nom: 'Número', tipus: 'num', min: 0 },                              // posició del bloc dins del mòdul (Bloc 1, Bloc 2…)
    { nom: 'Desdoblament quadrimestral', tipus: 'text', llista: 'Quadrimestre' },  // el 2n docent només hi és el 1r o el 2n quadrimestre (buit = tot el curs)
    { nom: 'Quadrimestre', tipus: 'text', llista: 'Quadrimestre' },       // bloc quadrimestral: quadrimestre que fa el Mòdul (el Mòdul 2 fa l'altre)
    { nom: 'Va després de', tipus: 'text' },                               // ID del bloc (del mateix grup) que ha d'anar just abans
    { nom: 'Paquet', tipus: 'text' }                                       // ESO/BAT: paquet d'optatives (els blocs del mateix paquet van alhora)
  ]},
  // Dotacions del Departament (plantilla del concurs): una fila per especialitat i tipus (1 = funcionari, 2 = laboral).
  // Cada recompte té al costat els acrònims de qui hi correspon (separats per comes).
  'Dotacions': { comunes: true, cols: [
    { nom: 'Especialitat', tipus: 'text' },
    { nom: 'Nom', tipus: 'text' },
    { nom: 'Tipus', tipus: 'num', min: 1 },
    { nom: 'Dotacions', tipus: 'num', min: 0 },
    { nom: 'O. Real', tipus: 'num', min: 0 },
    { nom: 'Docents O. Real', tipus: 'text' },
    { nom: 'O. Def', tipus: 'num', min: 0 },
    { nom: 'Docents O. Def', tipus: 'text' },
    { nom: 'Congelades', tipus: 'num', min: 0 },
    { nom: 'Docents congelades', tipus: 'text' },
    { nom: 'Vacants', tipus: 'num', min: 0 },
    { nom: 'Docents vacants', tipus: 'text' },
    { nom: 'Observacions', tipus: 'text' }
  ]},
  // Ocupació d'espais (planificació): una fila per espai (ID = el de la pestanya Espais). Els grups s'escriuen
  // «1ESOA:22; 1CMIE:8» (grup:hores). Les hores disponibles buides volen dir el valor per defecte (30 matí, 27 tarda).
  'Ocupació espais': { comunes: true, cols: [
    { nom: 'Departament matí', tipus: 'text' },
    { nom: 'Departament tarda', tipus: 'text' },
    { nom: 'Disponibles matí', tipus: 'num', min: 0 },
    { nom: 'Disponibles tarda', tipus: 'num', min: 0 },
    { nom: 'Pupitres', tipus: 'num', min: 0 },
    { nom: 'Grups matí', tipus: 'text' },
    { nom: 'Grups tarda', tipus: 'text' },
    { nom: 'Observacions', tipus: 'text' }
  ]},
  // Substitucions per baixa: el substitut fa les classes / sessions / càrrecs / tutoria del titular mentre dura.
  // "Traspassos" guarda quines cel·les es van canviar (per tornar-les al titular en tancar-la).
  'Substitucions': { comunes: true, cols: [
    { nom: 'Titular', tipus: 'text' },
    { nom: 'Substitut', tipus: 'text' },
    { nom: 'Inici', tipus: 'data' },
    { nom: 'Final previst', tipus: 'data' },
    { nom: 'Data de retorn', tipus: 'data' },
    { nom: 'Estat', tipus: 'text', llista: 'Estat de substitució' },
    { nom: 'Classes', tipus: 'bool' },
    { nom: 'Sessions', tipus: 'bool' },
    { nom: 'Càrrecs', tipus: 'bool' },
    { nom: 'Tutoria', tipus: 'bool' },
    { nom: 'Motiu', tipus: 'text' },
    { nom: 'Traspassos', tipus: 'text' }
  ]},
  // On es compta cada codi de guàrdia, reunió o dedicació al quadre resum d'hores (ID = codi de l'horari, p. ex. D-CESCEMP).
  // «Automàtic» = el programa ho decideix amb les seves regles.
  'Dedicacions': { comunes: true, cols: [
    { nom: 'Nom a la llegenda', tipus: 'text' },
    { nom: 'Tipus', tipus: 'text' },
    { nom: 'Fila del quadre', tipus: 'text', llista: 'Fila del quadre' },
    { nom: 'Columna del quadre', tipus: 'text', llista: 'Columna del quadre' },
    { nom: 'Docents', tipus: 'num' },
    { nom: 'Observacions', tipus: 'text' }
  ]},
  // Desiderates: franges en què un docent, un grup o una aula no està disponible o és preferible no posar-hi res
  'Disponibilitat': { comunes: true, cols: [
    { nom: 'Tipus', tipus: 'text', llista: 'Tipus de disponibilitat' },
    { nom: 'Element', tipus: 'text' },
    { nom: 'Dia', tipus: 'text', llista: 'Dia' },
    { nom: 'Inici', tipus: 'text' },
    { nom: 'Final', tipus: 'text' },
    { nom: 'Nivell', tipus: 'text', llista: 'Nivell de disponibilitat' },
    { nom: 'Motiu', tipus: 'text' },
    { nom: 'Validació', tipus: 'text', llista: 'Validació de desiderata' },   // només el vermell («No») d'un docent
    { nom: 'Validat per', tipus: 'text' }
  ]},
  'Matèries ESO': { comunes: true, colsDe: 'Mòduls' },
  'Matèries Batxillerat': { comunes: true, colsDe: 'Mòduls' },
  'Altres sessions': { comunes: true, cols: [
    { nom: 'Dia', tipus: 'text', llista: 'Dia' },
    { nom: 'Inici', tipus: 'text' },
    { nom: 'Final', tipus: 'text' },
    { nom: 'Tipus', tipus: 'text' },
    { nom: 'Codi', tipus: 'text' },
    { nom: 'Nom', tipus: 'text' },
    { nom: 'Docent', tipus: 'text', ref: 'Professorat', refCol: 'Acrònim' },
    { nom: 'Espai', tipus: 'text' },
    { nom: 'Grup', tipus: 'text' }
  ]},
  'Franges horàries': { comunes: true, cols: [
    { nom: 'Inici', tipus: 'text' },
    { nom: 'Final', tipus: 'text' }
  ]},
  'Registre': { comunes: false, cols: [
    { nom: 'Data i hora', tipus: 'datahora' },
    { nom: 'Usuari real', tipus: 'text' },
    { nom: 'Usuari suplantat', tipus: 'text' },
    { nom: 'Rol', tipus: 'text' },
    { nom: 'Acció', tipus: 'text' },
    { nom: 'Pestanya', tipus: 'text' },
    { nom: 'ID de fila', tipus: 'text' },
    { nom: 'Valor anterior', tipus: 'text' },
    { nom: 'Valor nou', tipus: 'text' },
    { nom: 'Desfer', tipus: 'text' },
    { nom: 'Desfet', tipus: 'text' }
  ]}
};

/** Ordre de les pestanyes al full. */
var ORDRE_PESTANYES = [
  'Configuració', 'Professorat', 'Dotacions', 'Ocupació espais', 'Càrrecs', 'Blocs', 'Altres sessions', 'Mòduls per grup', 'Mòduls',
  'Matèries ESO', 'Matèries Batxillerat', 'Franges horàries',
  'Grups', 'Cicles', 'Ensenyaments', 'Departaments', 'Reunions', 'Especialitats',
  'Espais', 'Correus', 'RAs', 'Professorat no actiu', 'Registre', 'Llistes'
];

/** Columnes completes (capçalera) d'una pestanya. */
function columnesDe(nomPestanya) {
  var def = ESQUEMA[nomPestanya];
  if (!def) return [];                                  // pestanya que no és a l'esquema (p. ex. «(tot el full)» al Registre)
  var cols = def.colsDe ? ESQUEMA[def.colsDe].cols.concat(def.colsExtra || []) : def.cols;
  return def.comunes ? COLS_INICI.concat(cols).concat(COLS_FINAL) : cols;
}

/** Normalitza per comparar: minúscules, sense accents, apòstrofs unificats, espais simples. */
function normalitza(s) {
  return String(s == null ? '' : s)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[’`´]/g, "'")
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Text net: retalla i col·lapsa espais. */
function net(s) {
  return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
}
