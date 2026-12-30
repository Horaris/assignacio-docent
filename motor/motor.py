"""Motor d'horaris GHO amb CP-SAT (Google OR-Tools).

Rep les dades del full (en JSON, des de l'Apps Script) i els grups que s'han de fer; retorna una proposta
(dia i hora de cada bloc) sense escriure res enlloc. Les regles són les del document «Regles del motor d'horaris».
No guarda cap dada: tot viu només durant la petició.
"""
import collections
import itertools
import re
import time

from ortools.sat.python import cp_model

DIES = ['Dilluns', 'Dimarts', 'Dimecres', 'Dijous', 'Divendres']
# Franges de FP. Matí: hores en punt, pati 11:00-11:30. Tarda: sessions de 55 min, pati 17:45-18:15.
FRANGES = {
    'Matí': [(480, 540), (540, 600), (600, 660), (690, 750), (750, 810), (810, 870)],
    'Tarda': [(900, 955), (955, 1010), (1010, 1065), (1095, 1150), (1150, 1205), (1205, 1260)],
    # PFI d'hoteleria: pati de 16:50 a 17:20 i la 3a sessió de 17:20 a 18:15
    'TardaH': [(900, 955), (955, 1010), (1040, 1095), (1095, 1150), (1150, 1205), (1205, 1260)],
}
# Grups que tenen més hores que franges al seu torn (p. ex. el PFI administratiu, 28 h a la tarda i 27 franges):
# poden fer al matí les hores que sobren (molt penalitzat, perquè només ho faci amb el mínim imprescindible)
FRANGES['MatíTarda'] = FRANGES['Matí'] + FRANGES['Tarda']
PATI_DESPRES = {'Matí': (2,), 'Tarda': (2,), 'TardaH': (1,), 'MatíTarda': (2, 5, 8)}   # índexs després dels quals hi ha pati (o el migdia)
SALT_MIGDIA = {'MatíTarda': 5}
DINAR = [(750, 810), (810, 870), (900, 955)]            # franges dins de 12:30–15:55 (D7: hora per dinar)                         # cap bloc no pot passar del matí a la tarda
PES_ALTRE_TORN = 400                                   # cada hora fora del torn del grup
GRUPS_TARDA_H = ('PFIH',)                              # grups amb les franges de tarda del PFI d'hoteleria
ESO_PATI = 20                                          # pes: bloc de 2 h d'ESO/BAT partit pel pati


PES_AULA_ALT = 300                                     # aula de teoria que no és la preferent del grup (per hora)
PES_SAFATA = 5000                                      # un bloc sense col·locar costa molt més que qualsevol preferència


# Temps màxim d'un càlcul (el permís de l'Apps Script en limita més: 4 min, o 15 per a l'administrador)
MAX_SEGONS = 1150

def paquet_de(v):
    """«4ESO Dj 10:10 +1» → paquet «4ESO Dj 10:10», desplaçament 1 sessió respecte de l'inici del paquet."""
    v = str(v or '').strip()
    m = re.match(r'^(.*?)\s*\+(\d+)$', v)
    return {'paquet': m.group(1).strip(), 'poff': int(m.group(2))} if m else {'paquet': v, 'poff': 0}


def es_tarda(tn):
    return tn != 'Matí'


def es_eso_bat(g, cicle=''):
    return bool(re.match(r'^\d(ESO|BAT)', str(g), re.I)) or bool(re.search(r'ESO|BAT', str(cicle)))


def es_grup_materia(g):
    """Grup d'optativa o de matèria d'ESO/Batxillerat (3ESOBIA, 1BATDT, 4ESO-MAT…), no grup-classe (2ESO-A, 1BAT-CT)."""
    g = str(g)
    return bool(re.match(r'^\d(ESO|BAT)', g, re.I)) and not re.match(r'^\dESO-[A-Z]$', g, re.I) and not re.match(r'^\dBAT-[A-Z]{2}$', g, re.I)
REUNIONS = ('Dimarts', 900, 1065)                 # dimarts de 15:00 a 17:45: reunions, cap classe
QUIMICA = ('CMOL', 'CSPF', 'CSAC')                # G3 obligatòria
IPO = ('1709', '1710')
CAPACITAT = {'B200': (2, True), 'A100': (2, False)}   # espai: (grups alhora, mai dos de 1r) · A100 = gimnàs (27/12/2026)
PESOS = dict(matitarda=60, forat_docent=12, teoria_pati=4, practica_pati=40, hora_tardana=1,
             millor_no=20, si=5, canvi=8, jornada_dies=300, materia_seguida=4, guardia_pic=15, guardia_dia=6, sessio_safata=500, guardia_exces=25)
# Sessions sense hora que el motor NO col·loca (van amb franges d'ESO/BAT o de pati): es deixen a la safata
SES_NO_MOTOR = ('G-ESO', 'GF-ESO', 'G-LEC', 'G-P', 'PL-')


def mins(h):
    if h is None or h == '':
        return None
    p = str(h).strip().split(':')
    try:
        return int(p[0]) * 60 + int(p[1][:2])
    except (ValueError, IndexError):
        return None


def hhmm(m):
    return '%02d:%02d' % divmod(int(m), 60)


def cert(v):
    return v is True or str(v).strip().upper() in ('TRUE', 'VERDADERO', 'CERT', '1', 'SÍ', 'SI')


def llista(v):
    return [x.strip() for x in str(v or '').replace(',', ';').split(';') if x.strip()]


def solapa(a, b, c, d):
    return a < d and c < b


class Problema:
    def __init__(self, d):
        info = {str(g['ID']): g for g in d.get('grupsInfo', [])}
        # Els grups per reptes (p. ex. CEFA: mòduls i reptes alhora) no els pot fer el motor: es deixen com estan
        reptes = {str(b.get('Grup')) for b in d.get('blocs', []) if str(b.get('Mòdul')) == 'REPTES'}
        self.grups = [g for g in d['grups'] if not cert((info.get(g) or {}).get('Per reptes', False)) and g not in reptes]
        self.opc = d.get('opcions') or {}
        self.pesos = dict(PESOS, **(self.opc.get('pesos') or {}))
        self.torn = {g: ('Tarda' if 'tarda' in str((info.get(g) or {}).get('Torn', '')).lower() else 'Matí') for g in self.grups}
        for g in self.grups:
            if self.torn[g] == 'Tarda' and g in GRUPS_TARDA_H:
                self.torn[g] = 'TardaH'
        # Grups amb més hores que franges al seu torn: poden fer al matí (o a la tarda) les que sobren
        self.torn_orig, self.desborda = dict(self.torn), {}
        hores = collections.Counter()
        for b in d.get('blocs', []):
            if cert(b.get('Actiu', True)) and str(b.get('Grup', '')) in self.torn and not cert(b.get('Fix')):
                try:
                    hores[str(b['Grup'])] += max(1, int(round(float(str(b.get('Durada') or 1).replace(',', '.')))))
                except ValueError:
                    pass
        for g in self.grups:
            tn = self.torn[g]
            if tn not in ('Matí', 'Tarda') or es_eso_bat(g, (info.get(g) or {}).get('Cicle', '')):
                continue                                  # ESO/BAT: les hores es compten amb els paquets d'optatives
            cabuda = sum(1 for d_ in range(5) for (a, z) in FRANGES[tn] if not (DIES[d_] == REUNIONS[0] and solapa(a, z, REUNIONS[1], REUNIONS[2])))
            if hores[g] > cabuda:
                self.desborda[g] = hores[g] - cabuda
                self.torn[g] = 'MatíTarda'
                self.avisos_torn = getattr(self, 'avisos_torn', []) + [
                    '%s té %d h i al seu torn només hi caben %d: el motor pot posar-ne %d %s' % (
                        g, hores[g], cabuda, hores[g] - cabuda, 'a la tarda' if tn == 'Matí' else 'al matí')]
        self.cicle = {g: str((info.get(g) or {}).get('Cicle', '')) for g in self.grups}
        # ESO i Batxillerat: grups-classe i grups de matèria (optatives) del mateix curs comparteixen alumnat
        self.esb = {g: es_eso_bat(g, self.cicle[g]) for g in self.grups}
        self.materia = {g: self.esb[g] and es_grup_materia(g) for g in self.grups}
        self.curs = lambda g: 1 if str(g).startswith('1') else 2
        # Espais: tipus principal + «També és»
        self.tipus_esp = {}
        for e in d.get('espais', []):
            self.tipus_esp[str(e['ID'])] = [str(e.get('Tipus', ''))] + llista(e.get('També és'))
        # Mòduls de projecte (G5)
        self.projectes = set()
        for m in d.get('moduls', []):
            if str(m.get('Mòdul')) == '1713' or str(m.get('Nom', '')).strip().lower().startswith('projecte intermodular'):
                self.projectes.add((str(m.get('Cicle')), str(m.get('Mòdul'))))

        self.mou, self.fixos_propis, self.avisos = [], [], list(getattr(self, 'avisos_torn', []))
        self.ocup_doc = collections.defaultdict(list)    # docent -> [(dia, ini, fi, tipus)]
        self.ocup_esp = collections.defaultdict(list)    # espai  -> [(dia, ini, fi, grup)]
        self.ocup_grup = collections.defaultdict(list)   # grup   -> [(dia, ini, fi)]
        self.fix_mod = collections.defaultdict(list)     # grup   -> [(dia, ini, fi, mòdul)] dels blocs fixos
        for b in d.get('blocs', []):
            if not cert(b.get('Actiu', True)):
                continue
            g = str(b.get('Grup', ''))
            docs = sorted({x for x in [b.get('Docent 1'), b.get('Docent 2')] if x})
            esps = llista(b.get('Espais 1'))
            if b.get('Modalitat') in ('Desdoblament', 'Quadrimestral'):
                esps = sorted(set(esps + llista(b.get('Espais 2'))))
            pref = str((self.opc.get('aulesRef') or {}).get(g) or '')
            cand = []
            alt = (self.opc.get('altPerBloc') or {}).get(str(b.get('ID'))) or []
            if pref and (not esps or esps == [pref]) and alt:
                cand = [pref] + [str(a) for a in alt if str(a) != pref]   # el motor tria: la preferent i, si cal, una del departament
            elif not esps and pref:
                esps = [pref]                                # sense aula: la de teoria de referència del grup (Tauler › Espais)
            tk = 'tarda' if self.torn.get(g) in ('Tarda', 'TardaH') else 'matí'
            refs_aula = self.opc.get('refsAula') or {}
            convidat = any(refs_aula.get(e, {}).get(tk) and g not in refs_aula[e][tk] for e in esps)
            dia = DIES.index(b['Dia']) if b.get('Dia') in DIES else None
            ini, fi = mins(b.get('Inici')), mins(b.get('Final'))
            col = dia is not None and ini is not None and fi is not None
            if g in self.grups:
                franges = FRANGES[self.torn[g]]
                ss = [k for k, (a, z) in enumerate(franges) if col and a >= ini and z <= fi]
                encaixa = col and ss and franges[ss[0]][0] == ini and franges[ss[-1]][1] == fi and ss == list(range(ss[0], ss[-1] + 1))
                fix = cert(b.get('Fix')) or cert(b.get('Franja compartida'))
                if col and (fix or not encaixa):
                    if not encaixa and not fix:
                        self.avisos.append('%s (%s) no encaixa a les franges de %s: es deixa on és' % (b['ID'], g, self.torn[g].lower()))
                    self.fixos_propis.append(b['ID'])
                    self.fix_mod[g].append((dia, ini, fi, str(b.get('Mòdul', ''))))
                    self._ocupa(dia, ini, fi, g, docs, esps, propi=True)
                    continue
                if not col and (cert(b.get('Fix')) or not self.opc.get('ambSafata', True)):
                    continue                                   # a la safata amb 🔒: el motor no el col·loca
                L = len(ss) if col else max(1, int(round(float(str(b.get('Durada') or 1).replace(',', '.')))))
                practica = any(t[0] != 'Aula de teoria' and ('Laboratori' in t or 'Taller' in t) for t in (self.tipus_esp.get(e, ['']) for e in esps))
                self.mou.append(dict(id=b['ID'], grup=g, modul=str(b.get('Mòdul', '')), L=L, docents=docs, espais=[] if cand else esps,
                                     cand=cand, convidat=convidat,
                                     practica=practica, modalitat=b.get('Modalitat', ''), ara=(dia, ss[0]) if col else None,
                                     **paquet_de(b.get('Paquet'))))
            elif col:
                self._ocupa(dia, ini, fi, g, docs, esps, propi=False)
        self.ses_safata = []
        abast = set(self.opc.get('docentsSessions') or []) or {p for b in self.mou for p in b['docents']}
        for s in d.get('sessions', []):
            if not cert(s.get('Actiu', True)):
                continue
            if s.get('Dia') not in DIES and s.get('Tipus') != 'Reunió':
                if not cert(s.get('Fix')):             # a la safata amb 🔒: s'hi queda
                    self.ses_safata.append(s)
                continue
            # Sessions ja posades però sense 🔒: el motor les pot tornar a col·locar (com les de la safata)
            if self.ses_movible(s, abast):
                self.ses_safata.append(dict(s, _ara=(DIES.index(s['Dia']), mins(s.get('Inici')))))
                continue
            if s.get('Dia') not in DIES:
                continue
            dia, ini, fi = DIES.index(s['Dia']), mins(s.get('Inici')), mins(s.get('Final'))
            if ini is None or fi is None:
                continue
            if s.get('Docent'):
                self.ocup_doc[str(s['Docent'])].append((dia, ini, fi, s.get('Tipus', '')))
            if str(s.get('Grup', '')) in self.grups:
                self.ocup_grup[str(s['Grup'])].append((dia, ini, fi))
            if s.get('Tipus') == 'Tutoria':
                for e in llista(s.get('Espai')):
                    self.ocup_esp[e].append((dia, ini, fi, str(s.get('Grup', ''))))
        # Jornada de cada docent (1 = completa, 0,5 = mitja…); sense dada, no s'aplica la regla de dies
        self.jornada = {}
        for r in d.get('professorat', []):
            try:
                self.jornada[str(r.get('Acrònim'))] = float(str(r.get('Jornada')).replace(',', '.'))
            except (TypeError, ValueError):
                pass
        # Desiderates dels docents: (dia, ini, fi, nivell, validada)
        self.des = collections.defaultdict(list)
        for r in d.get('disponibilitat', []):
            if r.get('Tipus') != 'Docent' or r.get('Dia') not in DIES:
                continue
            ini, fi = mins(r.get('Inici')), mins(r.get('Final'))
            if ini is None or fi is None:
                continue
            self.des[str(r['Element'])].append((DIES.index(r['Dia']), ini, fi, r.get('Nivell'), r.get('Validació') == 'Validada'))

    def _ocupa(self, dia, ini, fi, g, docs, esps, propi):
        for x in docs:
            self.ocup_doc[x].append((dia, ini, fi, 'classe'))
        for e in esps:
            self.ocup_esp[e].append((dia, ini, fi, g))
        if propi:
            self.ocup_grup[g].append((dia, ini, fi))

    def sessions_a_colocar(self, docs_motor, nomes=None, excepte=None):
        """Sessions sense hora (dedicacions, guàrdies d'FP, tutories…) dels docents que entren al càlcul.
        Retorna llista de grups de sessions iguals: dict(ids, docent, codi, tipus, grup, torns)."""
        grups, avisos = collections.OrderedDict(), []
        for s in self.ses_safata:
            p, codi, tipus, g = str(s.get('Docent') or ''), str(s.get('Codi') or ''), str(s.get('Tipus') or ''), str(s.get('Grup') or '')
            if not p or p not in docs_motor or codi.upper().startswith(self.ses_no_motor()):
                continue
            if (nomes and tipus not in nomes) or (excepte and tipus in excepte):
                continue
            if tipus == 'Tutoria' and g and g not in self.grups:
                continue                                   # tutoria d'un grup que no entra al càlcul
            if tipus == 'Tutoria' and g:
                torns = [self.torn[g]]
            elif tipus == 'Guàrdia' and codi.upper().endswith('-M'):
                torns = ['Matí']
            elif tipus == 'Guàrdia' and codi.upper().endswith('-T'):
                torns = ['Tarda']
            else:
                torns = sorted({self.torn[b['grup']] for b in self.mou if p in b['docents']} | self._torns_fixos(p)) or ['Matí', 'Tarda']
            k = (p, codi, g)
            if k not in grups:
                grups[k] = dict(ids=[], docent=p, codi=codi, tipus=tipus, grup=g if tipus == 'Tutoria' else '', torns=torns,
                                espais=llista(s.get('Espai')) if tipus == 'Tutoria' and g else [])
            grups[k]['ids'].append(str(s['ID']))
            if s.get('_ara'):
                grups[k].setdefault('ara', set()).add(s['_ara'])
        return list(grups.values())

    def ses_no_motor(self):
        # Sense franges pròpies d'ESO (des del 2027-28) les guàrdies d'ESO/BAT van a les mateixes franges i el motor les col·loca
        return SES_NO_MOTOR if self.opc.get('frangesESO', True) else tuple(x for x in SES_NO_MOTOR if x not in ('G-ESO', 'GF-ESO'))

    def ses_movible(self, s, abast):
        codi, tipus = str(s.get('Codi') or ''), str(s.get('Tipus') or '')
        if cert(s.get('Fix')) or tipus not in ('Guàrdia', 'Tutoria', 'Càrrec o dedicació') or codi.upper().startswith(self.ses_no_motor()):
            return False
        if str(s.get('Docent') or '') not in abast:
            return False
        if tipus == 'Tutoria' and s.get('Grup') and str(s['Grup']) not in self.grups:
            return False
        return s.get('Dia') in DIES and mins(s.get('Inici')) is not None

    def fixos_no_projecte(self, g, d):
        """Franges del dia ocupades per blocs fixos del grup que no són el projecte (la tutoria no compta)."""
        return sum(1 for (a, z) in FRANGES[self.torn[g]]
                   if any(x[0] == d and solapa(x[1], x[2], a, z) and (self.cicle[g], x[3]) not in self.projectes for x in self.fix_mod[g]))

    def sense_descans(self, p, d, a, z):
        dema = [x[1] for x in self.ocup_doc[p] if x[0] == d + 1]
        ahir = [x[2] for x in self.ocup_doc[p] if x[0] == d - 1]
        return bool((dema and (1440 - z) + min(dema) < 720) or (ahir and (1440 - max(ahir)) + a < 720))

    def trenca_ipo(self, g, d, a, z):
        if not self.cicle.get(g, '').startswith('CS'):
            return False
        for (dd, i, fi, m) in self.fix_mod[g]:
            if dd != d or m not in IPO:
                continue
            altres = [x for x in self.ocup_grup[g] if x[0] == d and not (x[1] >= i and x[2] <= fi)]
            if (z <= i and any(x[1] >= fi for x in altres)) or (a >= fi and any(x[2] <= i for x in altres)):
                return True
        return False

    def cost_dedicacio(self, p, d, tn, a, z):
        """0 si la franja és un forat de l'horari del docent; si no, com més sobrecàrrega, més cost."""
        dins = [x for x in self.ocup_doc[p] if x[0] == d and (x[1] >= 900) == (a >= 900)]
        altre = [x for x in self.ocup_doc[p] if x[0] == d and (x[1] >= 900) != (a >= 900)]
        if dins:
            ini, fi = min(x[1] for x in dins), max(x[2] for x in dins)
            if a >= ini and z <= fi:
                return 0                                   # forat: ideal
            dist = (ini - z) if z <= ini else (a - fi)
            return 3 + max(0, dist) // 30                  # allarga el torn: poc cost si és enganxat
        if altre:
            return 40                                      # obligaria a venir matí i tarda
        return 20                                          # dia sense res

    def _torns_fixos(self, p):
        return {('Tarda' if i >= 900 else 'Matí') for (_, i, _, tp) in self.ocup_doc[p] if tp in ('classe', 'Tutoria')}

    # ---------- utilitats ----------
    def fr(self, b): return FRANGES[self.torn[b['grup']]]

    def interval(self, b, d, s):
        f = self.fr(b)
        return f[s][0], f[s + b['L'] - 1][1]

    def creua_pati(self, s, L, tn='Matí'): return any(s <= p < s + L - 1 for p in PATI_DESPRES[tn] if p != SALT_MIGDIA.get(tn))

    def fora_torn(self, g, s):
        """Grup que desborda el seu torn: la franja s és de l'altre torn?"""
        return self.torn[g] == 'MatíTarda' and (s >= 6) != (self.torn_orig[g] == 'Tarda')

    def es_projecte(self, b): return (self.cicle[b['grup']], b['modul']) in self.projectes

    def segon_cicle(self, g): return self.curs(g) == 2 and self.cicle[g][:2] in ('CM', 'CS')

    def doc_fix(self, p, d, a, z): return any(x[0] == d and solapa(x[1], x[2], a, z) for x in self.ocup_doc[p])

    def grup_fix(self, g, d, a, z): return any(x[0] == d and solapa(x[1], x[2], a, z) for x in self.ocup_grup[g])

    def esp_fix(self, e, d, a, z): return sorted({x[3] for x in self.ocup_esp[e] if x[0] == d and solapa(x[1], x[2], a, z)})

    def es_reunio(self, d, a, z): return DIES[d] == REUNIONS[0] and solapa(a, z, REUNIONS[1], REUNIONS[2])

    def classe_mati(self, p, d): return any(x[0] == d and x[1] < 900 and x[3] in ('classe', 'Tutoria') for x in self.ocup_doc[p])

    def classe_tarda(self, p, d): return any(x[0] == d and x[1] >= 900 and x[3] in ('classe', 'Tutoria') for x in self.ocup_doc[p])

    def opcio_valida(self, b, d, s):
        """None si el bloc pot començar a (d, s); si no, el motiu."""
        f = self.fr(b)
        if s + b['L'] > len(f):
            return 'no hi cap'
        mig = SALT_MIGDIA.get(self.torn[b['grup']])
        if mig is not None and s <= mig < s + b['L'] - 1:
            return 'no pot passar del matí a la tarda'
        a, z = self.interval(b, d, s)
        sess = [f[t] for t in range(s, s + b['L'])]
        if any(self.es_reunio(d, x, y) for x, y in sess):
            return 'reunions de dimarts'
        if b['practica'] and self.creua_pati(s, b['L'], self.torn[b['grup']]) and self.cicle[b['grup']] in QUIMICA:
            return 'pràctiques partides pel pati'
        if any(self.grup_fix(b['grup'], d, x, y) for x, y in sess):
            return 'el grup ja té classe'
        for p in b['docents']:
            if any(self.doc_fix(p, d, x, y) for x, y in sess):
                return 'el docent %s està ocupat' % p
            for (dd, i, fi, niv, val) in self.des[p]:
                if dd == d and niv == 'No' and val and solapa(a, z, i, fi):
                    return 'desiderata «No» validada de %s' % p
            dema = [x[1] for x in self.ocup_doc[p] if x[0] == d + 1]
            if dema and (1440 - z) + min(dema) < 720:
                return 'menys de 12 h de descans per a %s' % p
            ahir = [x[2] for x in self.ocup_doc[p] if x[0] == d - 1]
            if ahir and (1440 - max(ahir)) + a < 720:
                return 'menys de 12 h de descans per a %s' % p
        for e in b['espais']:
            cap, no11 = CAPACITAT.get(e, (1, False))
            for x, y in sess:
                fx = self.esp_fix(e, d, x, y)
                if len(fx) >= cap or (no11 and self.curs(b['grup']) == 1 and any(self.curs(g) == 1 for g in fx)):
                    return 'l\'espai %s està ocupat' % e
        if b.get('cand') and all(any(len(self.esp_fix(e, d, x, y)) >= CAPACITAT.get(e, (1, False))[0] for x, y in sess) for e in b['cand']):
            return 'totes les aules de teoria possibles estan ocupades'
        return None


def resol(dades):
    """Dues passades: 1) els blocs; 2) amb els blocs ja posats, les sessions de la safata (dedicacions, guàrdies d'FP, tutories)."""
    opc = dades.get('opcions') or {}
    if not opc.get('ambSessions', True) or opc.get('_fase2'):
        return resol_model(dades)
    t0 = time.time()
    segons = min(float(opc.get('segons', 45)), MAX_SEGONS)
    P0 = Problema(dades)
    docs_motor = sorted({p for b in P0.mou for p in b['docents']})
    if not P0.sessions_a_colocar(set(docs_motor)):
        return resol_model(dades)
    PRIMERES = ['Guàrdia', 'Tutoria']
    # 1a passada: els blocs dels mòduls i les tutories (la tutoria és com un mòdul)
    r1 = resol_model(dict(dades, opcions=dict(opc, docentsSessions=docs_motor, nomesTipus=['Tutoria'], pesAbsent=10,
                                              segons=max(10, segons * 0.6))))
    if not r1.get('posicions'):
        return r1
    blocs2 = []
    for b in dades.get('blocs', []):
        p = r1['posicions'].get(b.get('ID'))
        if p:
            blocs2.append(dict(b, Dia=p['Dia'], Inici=p['Inici'], Final=p['Final'], Fix=True))
        elif str(b.get('ID')) in set(r1.get('blocsASafata', [])):
            blocs2.append(dict(b, Dia='', Inici='', Final=''))          # no hi cap: torna a la safata
        else:
            blocs2.append(b)
    r1.setdefault('posicionsSessions', {}); r1.setdefault('sessionsNoColocades', [])
    # 2a passada: guàrdies (repartides per tot el dia); 3a: dedicacions als forats (o on facin menys nosa)
    fases = [(dict(nomesTipus=['Guàrdia'], pesAbsent=30), 0.5, 'les guàrdies'),
             (dict(excepteTipus=PRIMERES, costLloc=True, pesAbsent=100), 1.0, 'les dedicacions')]
    for extra, part, nom in fases:
        ps = r1['posicionsSessions']
        ses = [dict(s, Fix=True, **ps[str(s.get('ID'))]) if str(s.get('ID')) in ps else s for s in dades.get('sessions', [])]
        queda = segons - (time.time() - t0)
        r2 = resol_model(dict(dades, blocs=blocs2, sessions=ses,
                              opcions=dict(opc, _fase2=True, ambSafata=False, docentsSessions=docs_motor, segons=max(8, queda * part), **extra)))
        r1['posicionsSessions'] = dict(ps, **r2.get('posicionsSessions', {}))
        r1['sessionsNoColocades'] += r2.get('sessionsNoColocades', [])
        if r2.get('estat') not in ('OPTIMAL', 'FEASIBLE'):
            r1['sessionsNoColocades'].append({'id': '', 'motiu': 'No s\'han pogut col·locar %s (%s)' % (nom, r2.get('estat'))})
    # Sessions que eren posades (sense 🔒) i que ara no hi caben: tornen a la safata
    r1['sessionsASafata'] = [str(x['ID']) for x in P0.ses_safata
                             if x.get('_ara') and str(x['ID']) not in r1['posicionsSessions']
                             and str(x.get('Docent') or '') in set(docs_motor)]
    # Avaluació final amb totes les sessions col·locades (perquè guàrdies i tutories no comptin com a forats)
    try:
        psf = r1['posicionsSessions']
        sesf = [dict(s, Fix=True, **psf[str(s.get('ID'))]) if str(s.get('ID')) in psf else s for s in dades.get('sessions', [])]
        Pf = Problema(dict(dades, sessions=sesf))
        pos = {}
        for b in Pf.mou:
            p = r1['posicions'].get(b['id'])
            if p:
                ini = mins(p['Inici'])
                ss = [k for k, (x, _) in enumerate(Pf.fr(b)) if x == ini]
                if ss:
                    pos[b['id']] = (DIES.index(p['Dia']), ss[0])
        r1['nou'] = avalua(Pf, pos)
    except Exception as e:                               # l'avaluació no ha de fer caure la proposta
        r1.setdefault('avisos', []).append('No s\'ha pogut avaluar la proposta final: %s' % e)
    r1['temps'] = round(time.time() - t0, 1)
    return r1


def resol_model(dades):
    """Primer intenta col·locar-ho tot (més ràpid de resoldre); si és impossible o no ho troba a temps,
    torna-hi deixant que els blocs que no hi caben es quedin a la safata."""
    opc = dades.get('opcions') or {}
    if opc.get('_provaExacte') or opc.get('_flexible'):
        return resol_model_un(dades)
    t0 = time.time()
    segons = min(float(opc.get('segons', 45)), MAX_SEGONS)
    r = resol_model_un(dict(dades, opcions=dict(opc, _provaExacte=True, segons=max(5, segons * 0.5))))
    if r.get('estat') in ('OPTIMAL', 'FEASIBLE'):
        return r
    impossible = r.get('estat') == 'INFEASIBLE'           # demostrat: no hi ha cap horari amb tots els blocs
    queda = max(5, segons - (time.time() - t0))
    r2 = resol_model_un(dict(dades, opcions=dict(opc, _flexible=True, segons=queda)))
    # Motiu de cada bloc que no s'ha col·locat: un excés concret, una combinació impossible o falta de temps
    P = Problema(dades)
    diag = diagnostic(P, P.mou)
    quin = {b['id']: '%s · %s: ' % (b['grup'], b['modul']) for b in P.mou}
    for x in r2.get('noColocats', []):
        if x['motiu'].startswith('no hi cap amb les regles obligatòries'):
            if x['id'] in diag:
                x['motiu'] = quin.get(x['id'], '') + diag[x['id']]
                x['tipus'] = 'excés'
            elif impossible:
                x['motiu'] = quin.get(x['id'], '') + 'no hi ha lloc: les regles obligatòries no es poden complir totes alhora'
                x['tipus'] = 'impossible'
            else:
                x['motiu'] = quin.get(x['id'], '') + 'no hi ha hagut prou temps per trobar-li lloc (prova amb més temps o per parts)'
                x['tipus'] = 'temps'
    r2['provaCompleta'] = r.get('estat')
    return r2


def resol_model_un(dades):
    t0 = time.time()
    P = Problema(dades)
    segons = min(float(P.opc.get('segons', 45)), MAX_SEGONS)
    md = cp_model.CpModel()
    x, motius_no = {}, {}
    for b in P.mou:
        motius = collections.Counter()
        for d in range(5):
            for s in range(len(P.fr(b))):
                m = P.opcio_valida(b, d, s)
                if m:
                    motius[m] += 1
                    continue
                x[b['id'], d, s] = md.NewBoolVar('x_%s_%d_%d' % (b['id'], d, s))
        if not any(k[0] == b['id'] for k in x):
            motius_no[b['id']] = ', '.join('%s (%d)' % kv for kv in motius.most_common(3)) or 'cap lloc possible'
    # Els blocs sense cap lloc es deixen fora i s'expliquen
    mou = [b for b in P.mou if b['id'] not in motius_no]
    obj = []
    per_bloc = collections.defaultdict(list)
    for (i, d, s), v in x.items():
        per_bloc[i].append(v)
    for b in mou:
        # Cada bloc, a un lloc; si de cap manera hi cap (p. ex. un grup amb més hores que franges), es queda a la safata
        if P.opc.get('_provaExacte'):
            md.AddExactlyOne(per_bloc[b['id']])
            continue
        md.Add(sum(per_bloc[b['id']]) <= 1)
        # un bloc en una aula que és de referència d'un altre grup va per darrere: si no hi cap, surt primer
        obj.append((PES_SAFATA // 2 if b.get('convidat') else PES_SAFATA) * (1 - sum(per_bloc[b['id']])))
    # ---- Aula de teoria triada pel motor (la preferent del grup sempre que es pugui)
    ya = {}
    for b in mou:
        if b.get('cand'):
            vs = []
            for k, r in enumerate(b['cand']):
                ya[b['id'], r] = md.NewBoolVar('')
                vs.append(ya[b['id'], r])
                if k:
                    obj.append(PES_AULA_ALT * b['L'] * ya[b['id'], r])
            md.AddExactlyOne(vs)
    # ---- ESO/BAT: els blocs d'un mateix paquet d'optatives comencen alhora
    paquets = collections.defaultdict(list)
    for b in mou:
        if b['paquet'] and P.esb.get(b['grup']):
            paquets[P.cicle[b['grup']], b['paquet']].append(b)
    for (cic, nom), membres in paquets.items():
        if len(membres) < 2:
            continue
        # cada membre comença «poff» sessions després de l'inici del paquet
        base = min(b['poff'] for b in membres)
        rep0 = next(b for b in membres if b['poff'] == base)
        for b in membres:
            if b is rep0:
                continue
            k = b['poff'] - base
            usats = set()
            for (i, d, s0), v0 in list(x.items()):
                if i != rep0['id']:
                    continue
                v = x.get((b['id'], d, s0 + k))
                if v is None:
                    md.Add(v0 == 0)
                else:
                    md.Add(v == v0)
                    usats.add((d, s0 + k))
            for (i, d, s1), v in list(x.items()):
                if i == b['id'] and (d, s1) not in usats:
                    md.Add(v == 0)

    def occ(b, d, t):
        return [x[b['id'], d, s] for s in range(max(0, t - b['L'] + 1), t + 1) if (b['id'], d, s) in x]

    # ---- Sessions de la safata (dedicacions, guàrdies d'FP, tutories): 1 franja cadascuna
    docs_motor = set(P.opc.get('docentsSessions') or []) or {p for b in mou for p in b['docents']}
    SG = (P.sessions_a_colocar(docs_motor, P.opc.get('nomesTipus'), P.opc.get('excepteTipus'))
          if P.opc.get('ambSessions', True) else [])
    # Fase de dedicacions: on fan menys nosa (forats de l'horari del docent → allargar el torn → dia nou → matí i tarda)
    cost_lloc = P.opc.get('costLloc')
    y = {}                                            # (núm. grup de sessions, d, torn, t) -> bool
    ses_no = []
    for gi, sg in enumerate(SG):
        vs = []
        for d in range(5):
            for tn in sg['torns']:
                for t, (a, z) in enumerate(FRANGES[tn]):
                    if P.es_reunio(d, a, z) or P.doc_fix(sg['docent'], d, a, z):
                        continue
                    if sg['grup'] and P.grup_fix(sg['grup'], d, a, z):
                        continue
                    if any(dd == d and niv == 'No' and val and solapa(a, z, i, fi) for (dd, i, fi, niv, val) in P.des[sg['docent']]):
                        continue
                    if P.sense_descans(sg['docent'], d, a, z):
                        continue                          # D3: 12 h de descans (compten totes les activitats)
                    if sg['grup'] and P.trenca_ipo(sg['grup'], d, a, z):
                        continue                          # G4: l'IPO no pot quedar entremig
                    y[gi, d, tn, t] = md.NewBoolVar('')
                    vs.append(y[gi, d, tn, t])
                    if P.opc.get('canviMinim') and sg.get('ara') and (d, a) not in sg['ara']:
                        obj.append(P.pesos['canvi'] * y[gi, d, tn, t])
                    if cost_lloc:
                        c = P.cost_dedicacio(sg['docent'], d, tn, a, z)
                        if c:
                            obj.append(c * y[gi, d, tn, t])
        n = len(sg['ids'])
        if not vs:
            continue
        # Si no hi caben totes, les que falten es queden a la safata (molt penalitzat)
        md.Add(sum(vs) <= n)
        obj.append(P.pesos['sessio_safata'] * (n - sum(vs)))
        # Les sessions iguals, millor en dies diferents
        for d in range(5):
            dv = [v for (g2, dd, tn, t), v in y.items() if g2 == gi and dd == d]
            if len(dv) > 1 and n <= 5:
                ex = md.NewIntVar(0, len(dv), '')
                md.Add(ex >= sum(dv) - 1)
                obj.append(P.pesos['guardia_dia'] * ex)

    idx_p, idx_g = collections.defaultdict(list), collections.defaultdict(list)
    for (gi, dd, tt, k), v in y.items():
        idx_p[SG[gi]['docent'], dd, tt, k].append(v)
        if SG[gi]['grup']:
            idx_g[SG[gi]['grup'], dd, tt, k].append(v)

    def ocs(p=None, g=None, d=0, tn='', t=0):
        return list(idx_p.get((p, d, tn, t), [])) if p is not None else list(idx_g.get((g, d, tn, t), []))
    # Guàrdies repartides: per a cada codi, el màxim de docents en una mateixa franja com més baix millor
    for codi in sorted({sg['codi'] for sg in SG if sg['tipus'] == 'Guàrdia'}):
        gis = [gi for gi, sg in enumerate(SG) if sg['codi'] == codi]
        mx = md.NewIntVar(0, 50, '')
        franges = [(d, tn, t) for d in range(5) for tn in FRANGES for t in range(len(FRANGES[tn]))
                   if any((gi, d, tn, t) in y for gi in gis)]
        total = sum(len(SG[gi]['ids']) for gi in gis)
        objectiu = -(-total // max(1, len(franges)))          # repartiment ideal (arrodonit amunt)
        for (d, tn, t) in franges:
            vv = [y[gi, d, tn, t] for gi in gis if (gi, d, tn, t) in y]
            md.Add(sum(vv) <= mx)
            ex = md.NewIntVar(0, len(vv), '')
            md.Add(ex >= sum(vv) - objectiu)
            obj.append(P.pesos['guardia_exces'] * ex)
        obj.append(P.pesos['guardia_pic'] * mx)
    # ---- ESO/BAT: unitats que ocupen tot l'alumnat d'un curs (cada paquet d'optatives i cada optativa sense paquet)
    unitats = collections.defaultdict(dict)            # cicle -> {nom unitat: [blocs]}
    for b in mou:
        g = b['grup']
        if not P.esb.get(g):
            continue
        if b['paquet']:
            unitats[P.cicle[g]].setdefault('P:' + b['paquet'], []).append(b)
        elif P.materia[g]:
            unitats[P.cicle[g]].setdefault('B:' + b['id'], []).append(b)
    occ_u = {}

    def occ_unitat(cic, nom, d, t):
        k = (cic, nom, d, t)
        if k not in occ_u:
            vs = [v for b in unitats[cic][nom] for v in occ(b, d, t)]
            if not vs:
                occ_u[k] = None
            elif len(vs) == 1:
                occ_u[k] = vs[0]
            else:
                u = md.NewBoolVar('')
                md.AddMaxEquality(u, vs)
                occ_u[k] = u
        return occ_u[k]
    torn_cicle = {}
    for g in P.grups:
        if P.esb.get(g):
            torn_cicle.setdefault(P.cicle[g], P.torn[g])
    for cic, us in unitats.items():
        f = FRANGES[torn_cicle.get(cic, 'Matí')]
        for d in range(5):
            for t in range(len(f)):
                vv = [v for v in (occ_unitat(cic, nom, d, t) for nom in us) if v is not None]
                if len(vv) > 1:
                    md.Add(sum(vv) <= 1)               # dos paquets del mateix curs mai alhora
    # ---- Grups: una classe alhora, sense forats (G1), primeres hores (G2), IPO als extrems (G4), màxim 4 no-projecte a 2n (G5)
    for g in P.grups:
        bg = [b for b in mou if b['grup'] == g]
        f = FRANGES[P.torn[g]]
        classe_eso = P.esb.get(g) and not P.materia[g]
        if classe_eso:
            bg_propis = [b for b in bg if not b['paquet']]
        for d in range(5):
            o = []
            for t, (a, z) in enumerate(f):
                if classe_eso:
                    # grup-classe d'ESO/BAT: les seves classes + els paquets d'optatives del curs (mai alhora)
                    terms = [v for b in bg_propis for v in occ(b, d, t)] + ocs(g=g, d=d, tn=P.torn[g], t=t) + \
                        [v for v in (occ_unitat(P.cicle[g], nom, d, t) for nom in unitats.get(P.cicle[g], {})) if v is not None]
                else:
                    terms = [v for b in bg for v in occ(b, d, t)] + ocs(g=g, d=d, tn=P.torn[g], t=t)
                fixa = 1 if P.grup_fix(g, d, a, z) else 0
                md.Add(sum(terms) + fixa <= 1)
                ov = md.NewBoolVar('')
                md.Add(ov == sum(terms) + fixa)
                o.append(ov)
                obj.append(P.pesos['hora_tardana'] * t * ov)
            if not P.materia.get(g) and not P.opc.get('_provaSenseG1'):   # les optatives no han d'omplir el dia
                mig = SALT_MIGDIA.get(P.torn[g])
                for t1, t2, t3 in itertools.combinations(range(len(f)), 3):
                    if mig is not None and (t1 <= mig) != (t3 <= mig):
                        continue                       # el matí i la tarda d'un grup que desborda, cadascun sense forats
                    md.Add(o[t1] + o[t3] - o[t2] <= 1)
            if P.segon_cicle(g):
                # La tutoria no hi compta (27/12/2026)
                fixnp = P.fixos_no_projecte(g, d)
                md.Add(sum(v for b in bg if not P.es_projecte(b) for t in range(len(f)) for v in occ(b, d, t))
                       + fixnp <= max(4, fixnp))
            if P.cicle[g].startswith('CS'):
                for b in bg:
                    if b['modul'] not in IPO:
                        continue
                    for s in range(len(f)):
                        if (b['id'], d, s) not in x:
                            continue
                        for t1 in range(0, s):
                            for t2 in range(s + b['L'], len(f)):
                                md.Add(x[b['id'], d, s] + o[t1] + o[t2] <= 2)
    def occ_agrupat(bl, d, t):
        """Ocupació d'un docent o d'una aula: els blocs d'un mateix paquet d'ESO/BAT que comparteixen docent (o aula)
        són una sola classe amb els grups junts (agrupament), així que compten una vegada."""
        out, per_p = [], collections.defaultdict(list)
        for b in bl:
            vs = occ(b, d, t)
            if b['paquet'] and P.esb.get(b['grup']):
                per_p[P.cicle[b['grup']], b['paquet']].extend(vs)
            else:
                out.extend(vs)
        for k, vs in per_p.items():
            if len(vs) == 1:
                out.append(vs[0])
            elif vs:
                u = md.NewBoolVar('')
                md.AddMaxEquality(u, vs)
                out.append(u)
        return out
    # ---- ESO/BAT: una matèria com a màxim un cop al dia; i millor en dies no seguits
    per_mat = collections.defaultdict(list)
    for b in mou:
        if P.esb.get(b['grup']):
            per_mat[b['grup'], b['modul']].append(b)
    for (g, m), bl in per_mat.items():
        if len(bl) < 2:
            continue
        dia = []
        for d in range(5):
            vs = [x[b['id'], d, s] for b in bl for s in range(len(P.fr(b))) if (b['id'], d, s) in x]
            if len(bl) <= 5 and vs and not P.opc.get('_provaSenseMateria'):
                md.Add(sum(vs) <= 1)
            dia.append(sum(vs) if vs else 0)
        for d in range(4):
            if isinstance(dia[d], int) or isinstance(dia[d + 1], int):
                continue
            z = md.NewBoolVar('')
            md.Add(z >= dia[d] + dia[d + 1] - 1)
            obj.append(P.pesos['materia_seguida'] * z)
    def solapades(fr, cap):
        ks = list(fr)
        for i1 in range(len(ks)):
            d1, tn1, t1 = ks[i1]
            a1, z1 = FRANGES[tn1][t1]
            for i2 in range(i1 + 1, len(ks)):
                d2, tn2, t2 = ks[i2]
                if d1 != d2 or tn1 == tn2:
                    continue
                a2, z2 = FRANGES[tn2][t2]
                if solapa(a1, z1, a2, z2):
                    md.Add(sum(fr[ks[i1]]) + sum(fr[ks[i2]]) <= cap)
    # ---- Docents: una classe alhora, 12 h de descans entre blocs que es mouen, màxim 8 h (D4), matí i tarda (D5), forats (D6), desiderates
    docs = sorted({p for b in mou for p in b['docents']} | {sg['docent'] for sg in SG})
    ob_tot = {}
    totes = sorted({(tn, t) for tn in FRANGES for t in range(len(FRANGES[tn]))}, key=lambda k: FRANGES[k[0]][k[1]][0])
    for p in docs:
        bp = [b for b in mou if p in b['docents']]
        o, ob, fdoc = {}, {}, {}
        ob_tot[p] = collections.defaultdict(list)
        for d in range(5):
            for tn, t in totes:
                tb = occ_agrupat([b for b in bp if P.torn[b['grup']] == tn], d, t)
                terms = tb + ocs(p=p, d=d, tn=tn, t=t)
                if not terms:
                    continue
                if tb:
                    ob[d, tn, t] = tb
                ob_tot[p][d].extend(terms)
                # una cosa alhora (també entre franges de matí i de tarda que es toquen)
                md.Add(sum(terms) <= 1)
                fdoc[d, tn, t] = terms
                ov = md.NewBoolVar('')
                md.Add(ov == sum(terms))
                o[d, tn, t] = ov
        # Franges de graelles diferents que se solapen (tarda normal i tarda del PFI d'hoteleria): una cosa alhora
        solapades(fdoc, 1)
        for d in range(5):
            # D4
            fixmin = sum(fi - i for (dd, i, fi, tp) in P.ocup_doc[p] if dd == d and tp == 'classe')
            # D4 compta només classes (blocs), no guàrdies ni dedicacions
            durs = [(FRANGES[tn][t][1] - FRANGES[tn][t][0]) * v for (dd, tn, t), tb in ob.items() if dd == d for v in tb]
            if durs:
                md.Add(fixmin + sum(durs) <= 480)
            # D3 entre blocs que es mouen (els fixos ja s'han tingut en compte en les opcions)
            if d < 4:
                for (dd, tn, t), v in o.items():
                    if dd != d:
                        continue
                    fi = FRANGES[tn][t][1]
                    for (d2, tn2, t2), v2 in o.items():
                        if d2 == d + 1 and (1440 - fi) + FRANGES[tn2][t2][0] < 720:
                            md.Add(v + v2 <= 1)
            # D5: matí i tarda el mateix dia (excepte dimarts)
            if DIES[d] != 'Dimarts':
                m_var = [v for (dd, tn, t), v in o.items() if dd == d and FRANGES[tn][t][0] < 900]
                t_var = [v for (dd, tn, t), v in o.items() if dd == d and FRANGES[tn][t][0] >= 900]
                mf, tf = P.classe_mati(p, d), P.classe_tarda(p, d)
                if not (mf and tf) and (m_var or mf) and (t_var or tf):
                    am = 1 if mf else md.NewBoolVar('')
                    at = 1 if tf else md.NewBoolVar('')
                    if not mf:
                        md.AddMaxEquality(am, m_var)
                    if not tf:
                        md.AddMaxEquality(at, t_var)
                    z = md.NewBoolVar('')
                    md.Add(z >= am + at - 1)
                    obj.append(P.pesos['matitarda'] * z)
            # D7 (O): hora per dinar. Si el docent té alguna activitat abans de les 12:30 o després de les 15:55,
            # entre les 12:30 i les 15:55 li ha de quedar almenys una hora lliure: no pot tenir ocupades alhora
            # 12:30–13:30, 13:30–14:30 i 15:00–15:55 (entre 14:30 i 15:00 només hi ha mitja hora)
            dinar = []
            for (a0, z0) in DINAR:
                vs = [v for (dd, tn, t), v in o.items() if dd == d and FRANGES[tn][t] == (a0, z0)]
                dinar.append(1 if P.doc_fix(p, d, a0, z0) else (sum(vs) if vs else 0))
            if not all(isinstance(x, int) for x in dinar) and sum(1 for x in dinar if not (isinstance(x, int) and x == 0)) == 3:
                fora_fix = any(dd == d and (i < 750 or fi > 955) for (dd, i, fi, tp) in P.ocup_doc[p])
                fora = [v for (dd, tn, t), v in o.items() if dd == d and (FRANGES[tn][t][0] < 750 or FRANGES[tn][t][1] > 955)]
                fixos_dinar = sum(1 for x in dinar if isinstance(x, int) and x == 1)
                if fixos_dinar < 3:                      # si ja està tot ocupat per coses fixes, no s'hi pot fer res
                    if fora_fix:
                        md.Add(sum(dinar) <= 2)
                    elif fora:
                        act = md.NewBoolVar('')
                        md.AddMaxEquality(act, fora)
                        md.Add(sum(dinar) <= 3 - act)
            # D6: forats dins de cada torn (compten com a ocupades les guàrdies, dedicacions, reunions…)
            for tn, f in FRANGES.items():
                if not any((d, tn, t) in o for t in range(len(f))):
                    continue
                oc = []
                for t, (a, z) in enumerate(f):
                    if P.doc_fix(p, d, a, z):
                        oc.append(1)
                    else:
                        oc.append(o.get((d, tn, t), 0))
                for t in range(1, len(f) - 1):
                    if isinstance(oc[t], int) and oc[t] == 1:
                        continue
                    ab, de = oc[:t], oc[t + 1:]
                    if not any(not isinstance(v, int) or v for v in ab) or not any(not isinstance(v, int) or v for v in de):
                        continue
                    va, vd = md.NewBoolVar(''), md.NewBoolVar('')
                    md.AddMaxEquality(va, [v for v in ab])
                    md.AddMaxEquality(vd, [v for v in de])
                    gap = md.NewBoolVar('')
                    md.Add(gap >= va + vd - oc[t] - 1)
                    obj.append(P.pesos['forat_docent'] * gap)
            # Desiderates «Millor no» (i «No» sense validar) / «Sí»
            for (dd, i, fi, niv, val) in P.des[p]:
                if dd != d:
                    continue
                for (d2, tn, t), v in o.items():
                    if d2 != d or not solapa(FRANGES[tn][t][0], FRANGES[tn][t][1], i, fi):
                        continue
                    if niv == 'Millor no' or (niv == 'No' and not val):
                        obj.append(P.pesos['millor_no'] * v)
                    elif niv == 'Sí':
                        obj.append(-P.pesos['si'] * v)
    # ---- J1/J2: jornada completa, cada dia al centre; mitja jornada, com a molt 3 dies (3/4 de jornada, 4 dies)
    pes_absent = float(P.opc.get('pesAbsent', 10))
    for p in docs:
        j = P.jornada.get(p)
        if j is None or j <= 0:
            continue
        pres = []
        for d in range(5):
            fix = any(x[0] == d for x in P.ocup_doc[p])
            vs = [v for k, l in list(ob_tot.get(p, {}).items()) if k == d for v in l]
            if fix:
                pres.append(1)
            elif vs:
                pv = md.NewBoolVar('')
                md.AddMaxEquality(pv, vs)
                pres.append(pv)
            else:
                pres.append(0)
        if j >= 1:
            for pv in pres:
                if not isinstance(pv, int):
                    obj.append(int(pes_absent) * (1 - pv))
        else:
            maxd = 3 if j <= 0.5 else 4
            if any(not isinstance(pv, int) for pv in pres):
                ex = md.NewIntVar(0, 5, '')
                md.Add(ex >= sum(pres) - maxd)
                obj.append(P.pesos['jornada_dies'] * ex)
    # ---- Espais: un grup per espai (B200: dos, mai dos de 1r; gimnàs A100: dos)
    for e in sorted({e for b in mou for e in b['espais']} | {e for sg in SG for e in sg['espais']} | {e for b in mou for e in b.get('cand') or []}):
        be = [b for b in mou if e in b['espais']]
        bc = [b for b in mou if e in (b.get('cand') or [])]
        tut = [gi for gi, sg in enumerate(SG) if e in sg['espais']]
        cap, no11 = CAPACITAT.get(e, (1, False))
        fesp = {}
        for d in range(5):
            for tn, f in FRANGES.items():
                for t, (a, z) in enumerate(f):
                    terms = occ_agrupat([b for b in be if P.torn[b['grup']] == tn], d, t) + \
                        [y[gi, d, tn, t] for gi in tut if (gi, d, tn, t) in y]
                    for b in bc:                               # aula triada pel motor: ocupa si el bloc hi és i ha triat aquesta aula
                        if P.torn[b['grup']] != tn:
                            continue
                        o = occ(b, d, t)
                        if o:
                            w = md.NewBoolVar('')
                            md.Add(w >= sum(o) + ya[b['id'], e] - 1)
                            terms.append(w)
                    if not terms:
                        continue
                    fesp[d, tn, t] = terms
                    fx = P.esp_fix(e, d, a, z)
                    md.Add(sum(terms) + len(fx) <= cap)
                    if no11:
                        pr = [v for b in be if P.torn[b['grup']] == tn and P.curs(b['grup']) == 1 for v in occ(b, d, t)]
                        if pr:
                            md.Add(sum(pr) + sum(1 for g in fx if P.curs(g) == 1) <= 1)
        solapades(fesp, cap)
    # ---- Preferències sobre la col·locació de cada bloc
    for (i, d, s), v in x.items():
        b = next(bb for bb in mou if bb['id'] == i)
        if P.creua_pati(s, b['L'], P.torn[b['grup']]):
            pes = P.pesos['practica_pati'] if b['practica'] else P.pesos['teoria_pati']
            if P.esb.get(b['grup']):
                pes = max(pes, ESO_PATI)                   # ESO/BAT: el bloc de 2 h, millor dins d'un tram sense pati
            obj.append(pes * v)
        if P.opc.get('canviMinim') and b['ara'] and (d, s) != b['ara']:
            obj.append(P.pesos['canvi'] * v)
        if P.fora_torn(b['grup'], s):
            obj.append(PES_ALTRE_TORN * b['L'] * v)        # hores fora del torn del grup: només les imprescindibles
    md.Minimize(sum(obj))
    # «Millora l'horari actual»: es parteix de la posició que té cada bloc ara (pista per al solucionador)
    if P.opc.get('millora'):
        for (i, d, s_), v in x.items():
            b = next(bb for bb in mou if bb['id'] == i)
            if b['ara']:
                md.AddHint(v, 1 if (d, s_) == b['ara'] else 0)

    sv = cp_model.CpSolver()
    sv.parameters.max_time_in_seconds = max(5.0, segons - (time.time() - t0))
    sv.parameters.num_workers = int(P.opc.get('fils', 8))
    sv.parameters.random_seed = int(P.opc.get('llavor', 1))
    st = sv.Solve(md)
    nom = sv.StatusName(st)
    res = dict(estat=nom, temps=round(time.time() - t0, 1), blocs=len(P.mou), variables=len(x),
               fixos=P.fixos_propis, avisos=P.avisos,
               noColocats=[{'id': i, 'motiu': m} for i, m in motius_no.items()])
    if st not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        res['missatge'] = ('No hi ha cap horari que compleixi totes les regles obligatòries amb aquestes dades.'
                           if st == cp_model.INFEASIBLE else 'No s\'ha trobat cap horari en el temps disponible.')
        return res
    pos = {}
    for (i, d, s), v in x.items():
        if sv.Value(v):
            b = next(bb for bb in mou if bb['id'] == i)
            a, z = P.interval(b, d, s)
            pos[i] = {'Dia': DIES[d], 'Inici': hhmm(a), 'Final': hhmm(z), '_d': d, '_s': s}
    res.update(objectiu=sv.ObjectiveValue(), cota=sv.BestObjectiveBound(), optim=(st == cp_model.OPTIMAL))
    triats = {}
    for b in mou:
        if b.get('cand') and b['id'] in pos:
            r = next((r for r in b['cand'] if sv.Value(ya[b['id'], r])), b['cand'][0])
            triats[b['id']] = r
            b['espais'] = [r]                              # per avaluar-ho amb l'aula triada
    res['espaisTriats'] = triats
    res['ara'] = avalua(P, {b['id']: b['ara'] for b in P.mou if b['ara']})
    res['nou'] = avalua(P, {i: (p['_d'], p['_s']) for i, p in pos.items()})
    res['posicions'] = {i: {k: v for k, v in p.items() if not k.startswith('_')} for i, p in pos.items()}
    ps = {}
    for gi, sg in enumerate(SG):
        llocs = sorted((d, FRANGES[tn][t]) for (g2, d, tn, t), v in y.items() if g2 == gi and sv.Value(v))
        for sid, (d, (a, z)) in zip(sg['ids'], llocs):
            ps[sid] = {'Dia': DIES[d], 'Inici': hhmm(a), 'Final': hhmm(z)}
        falten = len(sg['ids']) - len(llocs)
        if falten > 0:
            ses_no.append({'id': sg['ids'][len(llocs)], 'motiu': '%d de %s de %s es queden a la safata (no hi caben)' % (falten, sg['codi'], sg['docent'])})
    res['posicionsSessions'] = ps
    res['sessionsNoColocades'] = ses_no
    for b in mou:
        if b['id'] not in pos:
            res['noColocats'].append({'id': b['id'], 'motiu': 'no hi cap amb les regles obligatòries (%s, %s)' % (b['grup'], b['modul'])})
    res['blocsASafata'] = [b['id'] for b in mou if b['id'] not in pos and b['ara']]
    res['canvis'] = sum(1 for b in P.mou if b['id'] in pos and b['ara'] != (pos[b['id']]['_d'], pos[b['id']]['_s']))
    return res


def diagnostic(P, mou):
    """Per què un bloc pot no tenir lloc: grups, docents o aules que demanen més hores que franges.
    Els blocs d'un mateix paquet d'ESO/BAT compten com una sola estona. Retorna { id del bloc: motiu }."""
    out = {}
    lliures = lambda tn: sum(1 for d in range(5) for (a, z) in FRANGES[tn] if not P.es_reunio(d, a, z))
    torn_real = lambda g: P.torn_orig.get(g, P.torn[g]) if P.torn[g] == 'MatíTarda' else P.torn[g]
    mig = lambda g: 'Tarda' if torn_real(g) in ('Tarda', 'TardaH') else 'Matí'

    def hores(bl):
        """Hores d'un conjunt de blocs, comptant cada paquet una vegada (la seva durada total)."""
        tot, paq = 0, {}
        for b in bl:
            if b['paquet'] and P.esb.get(b['grup']):
                k = (P.cicle[b['grup']], b['paquet'])
                paq[k] = max(paq.get(k, 0), b['poff'] + b['L'])
            else:
                tot += b['L']
        return tot + sum(paq.values())
    # Grups (els grups-classe d'ESO/BAT, amb tots els paquets i optatives del curs)
    for g in P.grups:
        if P.materia.get(g) or P.torn[g] == 'MatíTarda':
            continue
        if P.esb.get(g):
            bl = [b for b in P.mou if P.esb.get(b['grup']) and P.cicle[b['grup']] == P.cicle[g] and (b['grup'] == g or b['paquet'] or P.materia[b['grup']])]
        else:
            bl = [b for b in P.mou if b['grup'] == g]
        fix = sum(1 for d in range(5) for (a, z) in FRANGES[P.torn[g]] if P.grup_fix(g, d, a, z))
        h, cab = hores(bl) + fix, lliures(P.torn[g])
        if h > cab:
            for b in bl:
                if b['grup'] == g:
                    out.setdefault(b['id'], 'el grup %s té %d h i només hi caben %d' % (g, h, cab))
    # Docents i aules, per torn: hores de classe que es mouen + franges ja ocupades vs. franges (× capacitat)
    per = collections.defaultdict(list)
    for b in P.mou:
        for p in b['docents']:
            per['docent', p, mig(b['grup'])].append(b)
        for e in b['espais']:
            per['aula', e, mig(b['grup'])].append(b)
    for (tipus, qui, tn), bl in per.items():
        cap = CAPACITAT.get(qui, (1, False))[0] if tipus == 'aula' else 1
        ocup = P.ocup_doc[qui] if tipus == 'docent' else P.ocup_esp[qui]
        fix = sum(1 for d in range(5) for (a, z) in FRANGES[tn] if not P.es_reunio(d, a, z) and any(x[0] == d and solapa(a, z, x[1], x[2]) for x in ocup))
        h, cab = hores(bl), lliures(tn) * cap
        if h + fix * (1 if tipus == 'docent' else 1) > cab:
            nom = ('el docent ' if tipus == 'docent' else "l'aula ") + qui
            for b in bl:
                out.setdefault(b['id'], '%s (%s) té %d h de classe%s i només hi caben %d' % (nom, tn.lower(), h, ' i %d franges ja ocupades' % fix if fix else '', cab))
    return out


def compta_forats(o, tn):
    """Forats d'una llista d'ocupació (1/0) per franges; el matí i la tarda d'un grup que desborda es compten a part."""
    mig = SALT_MIGDIA.get(tn)
    trossos = [o[:mig + 1], o[mig + 1:]] if mig is not None else [o]
    n = 0
    for tr in trossos:
        if 1 in tr:
            p0, u = tr.index(1), len(tr) - 1 - tr[::-1].index(1)
            n += sum(1 for t in range(p0, u + 1) if not tr[t])
    return n


def avalua(P, pos):
    """Compta incompliments i preferències d'una col·locació (la d'ara o la proposada), amb les mateixes regles."""
    occ = collections.defaultdict(list)
    blocs = [b for b in P.mou if b['id'] in pos]
    for b in blocs:
        d, s = pos[b['id']]
        for t in range(s, s + b['L']):
            a, z = P.fr(b)[t]
            occ['g', b['grup'], d, P.torn[b['grup']], t].append(b)
            for p in b['docents']:
                occ['p', p, d, P.torn[b['grup']], t].append(b)
            for e in b['espais']:
                occ['e', e, d, P.torn[b['grup']], t].append(b)
    dur, tou = collections.Counter(), collections.Counter()
    det = collections.defaultdict(list)

    def mal(k, t):
        dur[k] += 1
        det[k].append(t)
    for (tp, qui, d, tn, t), l in occ.items():
        a, z = FRANGES[tn][t]
        h = '%s %s' % (DIES[d], hhmm(a))
        if tp == 'g' and len(l) + (1 if P.grup_fix(qui, d, a, z) else 0) > 1:
            mal('Grup amb dues classes alhora', '%s %s' % (qui, h))
        # els blocs d'un mateix paquet d'ESO/BAT amb el mateix docent o aula són una sola classe (agrupament)
        unitats_l = {('P', P.cicle[b['grup']], b['paquet']) if b.get('paquet') and P.esb.get(b['grup']) else ('B', b['id']) for b in l}
        if tp == 'p' and (len(unitats_l) > 1 or P.doc_fix(qui, d, a, z)):
            mal('Docent a dos llocs alhora', '%s %s' % (qui, h))
        if tp == 'e':
            gs = {b['grup'] for b in l} | set(P.esp_fix(qui, d, a, z))
            cap, no11 = CAPACITAT.get(qui, (1, False))
            if len(unitats_l) + len(P.esp_fix(qui, d, a, z)) > cap or (no11 and sum(1 for g in gs if P.curs(g) == 1) > 1):
                mal('Espai amb massa grups', '%s %s: %s' % (qui, h, ', '.join(sorted(gs))))
    for b in blocs:
        d, s = pos[b['id']]
        a, z = P.interval(b, d, s)
        if P.es_reunio(d, a, z):
            mal('Classe en hora de reunions', b['id'])
        if P.creua_pati(s, b['L'], P.torn[b['grup']]):
            if b['practica'] and P.cicle[b['grup']] in QUIMICA:
                mal('Pràctiques partides pel pati (química)', '%s %s %s' % (b['grup'], b['modul'], DIES[d]))
            elif b['practica']:
                tou['Pràctiques partides pel pati'] += 1
            else:
                tou['Teoria partida pel pati'] += 1
        for p in b['docents']:
            for (dd, i, fi, niv, val) in P.des[p]:
                if dd == d and solapa(a, z, i, fi):
                    if niv == 'No' and val:
                        mal('Classe en una desiderata «No» validada', '%s %s %s' % (p, DIES[d], hhmm(i)))
                    elif niv in ('No', 'Millor no'):
                        tou['Classes en «Millor no»'] += 1
                    elif niv == 'Sí':
                        tou['Classes en «Sí» (com més, millor)'] += 1
    curs_ocupat = set()                                    # ESO/BAT: franges on el curs fa optatives (paquets)
    for b in blocs:
        if P.esb.get(b['grup']) and (b.get('paquet') or P.materia[b['grup']]):
            d, s = pos[b['id']]
            for t in range(s, s + b['L']):
                curs_ocupat.add((P.cicle[b['grup']], d, t))
    for g in P.grups:
        f = FRANGES[P.torn[g]]
        if P.materia.get(g):
            continue
        for d in range(5):
            o = [1 if occ.get(('g', g, d, P.torn[g], t)) or P.grup_fix(g, d, a, z) or (P.esb.get(g) and (P.cicle[g], d, t) in curs_ocupat)
                 else 0 for t, (a, z) in enumerate(f)]
            if 1 in o:
                forats = compta_forats(o, P.torn[g])
                if forats:
                    mal('Forats a l\'horari del grup', '%s %s (%d)' % (g, DIES[d], forats))
            if P.segon_cicle(g):
                n = sum(1 for t in range(len(f)) for b in occ.get(('g', g, d, P.torn[g], t), []) if not P.es_projecte(b)) \
                    + P.fixos_no_projecte(g, d)
                if n > 4:
                    mal('Més de 4 sessions no-projecte al dia (2n)', '%s %s (%d)' % (g, DIES[d], n))
    for b in blocs:
        if P.cicle[b['grup']].startswith('CS') and b['modul'] in IPO:
            d, s = pos[b['id']]
            f = P.fr(b)
            o = [1 if occ.get(('g', b['grup'], d, P.torn[b['grup']], t)) or P.grup_fix(b['grup'], d, a, z) else 0 for t, (a, z) in enumerate(f)]
            if any(o[:s]) and any(o[s + b['L']:]):
                mal('IPO entremig d\'altres mòduls', '%s %s %s' % (b['grup'], b['modul'], DIES[d]))
    for p in sorted({p for b in blocs for p in b['docents']}):
        for d in range(5):
            meus = [(tn, t) for (tp, q, dd, tn, t) in occ if tp == 'p' and q == p and dd == d]
            if not meus:
                continue
            fins = max(FRANGES[tn][t][1] for tn, t in meus)
            dema = [x[1] for x in P.ocup_doc[p] if x[0] == d + 1] + \
                   [FRANGES[tn][t][0] for (tp, q, dd, tn, t) in occ if tp == 'p' and q == p and dd == d + 1]
            if d < 4 and dema and (1440 - fins) + min(dema) < 720:
                mal('Menys de 12 h de descans', '%s %s→%s' % (p, DIES[d], DIES[d + 1]))
            minuts = sum(fi - i for (dd, i, fi, tp) in P.ocup_doc[p] if dd == d and tp == 'classe') + \
                sum(FRANGES[tn][t][1] - FRANGES[tn][t][0] for tn, t in meus)
            if minuts > 480:
                mal('Més de 8 h de classe al dia', '%s %s' % (p, DIES[d]))
            # D7: hora per dinar (compten també les sessions i reunions fixes)
            ocup = lambda a0, z0: any(FRANGES[tn][t] == (a0, z0) for tn, t in meus) or P.doc_fix(p, d, a0, z0)
            if all(ocup(a0, z0) for (a0, z0) in DINAR) and (any(FRANGES[tn][t][0] < 750 or FRANGES[tn][t][1] > 955 for tn, t in meus)
                                                         or any(dd == d and (i < 750 or fi > 955) for (dd, i, fi, tp) in P.ocup_doc[p])):
                if not all(P.doc_fix(p, d, a0, z0) for (a0, z0) in DINAR):
                    mal('Sense una hora per dinar (12:30–15:55)', '%s %s' % (p, DIES[d]))
            if DIES[d] != 'Dimarts':
                m_ = P.classe_mati(p, d) or any(FRANGES[tn][t][0] < 900 for tn, t in meus)
                t_ = P.classe_tarda(p, d) or any(FRANGES[tn][t][0] >= 900 for tn, t in meus)
                if m_ and t_:
                    tou['Docents amb classe de matí i de tarda el mateix dia'] += 1
            for tn, f in FRANGES.items():
                o = [1 if (tn, t) in meus or P.doc_fix(p, d, a, z) else 0 for t, (a, z) in enumerate(f)]
                if any((tn, t) in meus for t in range(len(f))):
                    tou['Forats a l\'horari dels docents'] += compta_forats(o, tn)
    return {'obligatories': dict(dur), 'preferencies': dict(tou), 'detall': {k: v[:20] for k, v in det.items()}}
