"""Servei web del motor d'horaris (Cloud Run).
Només respon a qui té la clau (l'Apps Script del full mestre) o un permís signat amb la clau que l'Apps Script dona
a una persona autoritzada (caduca al cap de 10 minuts). Amb el permís, el navegador pot cridar directament el motor
i el càlcul pot durar fins a 5 minuts (l'Apps Script no hauria d'esperar tant)."""
import base64
import hashlib
import hmac
import json
import os
import threading
import time
import traceback

from flask import Flask, Response, jsonify, request

import motor

VERSIO = '2026-12-30c'
app = Flask(__name__)


ORIGENS = [o.strip() for o in os.environ.get('ORIGENS', 'https://horaris.github.io').split(',') if o.strip()]


def permis_valid(clau, token):
    """Permís «dades.signatura»: dades = base64url(JSON amb exp), signatura = HMAC-SHA256(dades, clau) en hex."""
    try:
        dades, sig = token.split('.', 1)
        bona = hmac.new(clau.encode(), dades.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(bona, sig):
            return False
        cos = json.loads(base64.urlsafe_b64decode(dades + '=' * (-len(dades) % 4)).decode())
        return cos if float(cos.get('exp', 0)) > time.time() else False
    except Exception:
        return False


def autoritzat():
    clau = os.environ.get('CLAU', '')
    if not clau:
        return False
    donada = request.headers.get('X-Clau-Motor', '')
    if donada and hmac.compare_digest(clau, donada):
        return {'seg': 280}
    return permis_valid(clau, request.headers.get('X-Permis-Motor', ''))


@app.after_request
def cors(resp):
    origen = request.headers.get('Origin', '')
    if origen in ORIGENS:
        resp.headers['Access-Control-Allow-Origin'] = origen
        resp.headers['Vary'] = 'Origin'
        resp.headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS'
        resp.headers['Access-Control-Allow-Headers'] = 'Content-Type, X-Permis-Motor'
        resp.headers['Access-Control-Max-Age'] = '600'
    return resp


@app.route('/resol', methods=['OPTIONS'])
def preflight():
    return ('', 204)


@app.get('/')
def salut():
    return jsonify(ok=True, servei='Motor GHO (CP-SAT)', versio=VERSIO)


@app.post('/resol')
def resol():
    if not autoritzat():
        return jsonify(ok=False, error='No autoritzat'), 401
    perm = autoritzat()
    dades = request.get_json(silent=True, force=True)
    if not dades or not dades.get('grups'):
        return jsonify(ok=False, error='Falten les dades o els grups'), 400
    # El permís diu quant temps i quants grups es poden calcular (permisos antics: 280 s, sense límit de grups)
    if isinstance(perm, dict):
        if perm.get('ng') and len(dades.get('grups') or []) > int(perm['ng']):
            return jsonify(ok=False, error='Hi ha més grups dels que permet el permís'), 403
        opc = dades.setdefault('opcions', {})
        opc['segons'] = min(float(opc.get('segons', 45)), float(perm.get('seg', 280)))
    if request.args.get('flux') == '1':
        return Response(resol_en_flux(dades), mimetype='application/x-ndjson',
                        headers={'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no'})
    try:
        return jsonify(ok=True, versio=VERSIO, resultat=motor.resol(dades))
    except Exception as e:  # no es retorna cap dada d'entrada, només el missatge
        traceback.print_exc()
        return jsonify(ok=False, error='Error del motor: %s' % e), 500


def resol_en_flux(dades):
    """Càlculs llargs: mentre el motor treballa s'envia una línia «{"t": segons}» cada 15 s perquè cap xarxa ni cap
    servidor intermedi talli la connexió per inactivitat; l'última línia és el resultat."""
    sortida = {}

    def feina():
        try:
            sortida['r'] = dict(ok=True, versio=VERSIO, resultat=motor.resol(dades))
        except Exception as e:  # no es retorna cap dada d'entrada, només el missatge
            traceback.print_exc()
            sortida['r'] = dict(ok=False, error='Error del motor: %s' % e)
    t0 = time.time()
    fil = threading.Thread(target=feina, daemon=True)
    fil.start()
    yield json.dumps({'t': 0}) + '\n'
    while fil.is_alive():
        fil.join(15)
        if fil.is_alive():
            yield json.dumps({'t': round(time.time() - t0)}) + '\n'
    yield json.dumps(sortida.get('r') or dict(ok=False, error='El motor no ha tornat cap resultat')) + '\n'


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=int(os.environ.get('PORT', 8080)))
