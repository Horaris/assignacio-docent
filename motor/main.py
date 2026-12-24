"""Servei web del motor d'horaris (Cloud Run). Només respon a qui té la clau (l'Apps Script del full mestre)."""
import hmac
import os
import traceback

from flask import Flask, jsonify, request

import motor

VERSIO = '2026-12-24a'
app = Flask(__name__)


def autoritzat():
    clau = os.environ.get('CLAU', '')
    donada = request.headers.get('X-Clau-Motor', '')
    return bool(clau) and hmac.compare_digest(clau, donada)


@app.get('/')
def salut():
    return jsonify(ok=True, servei='Motor GHO (CP-SAT)', versio=VERSIO)


@app.post('/resol')
def resol():
    if not autoritzat():
        return jsonify(ok=False, error='No autoritzat'), 401
    dades = request.get_json(silent=True, force=True)
    if not dades or not dades.get('grups'):
        return jsonify(ok=False, error='Falten les dades o els grups'), 400
    try:
        return jsonify(ok=True, versio=VERSIO, resultat=motor.resol(dades))
    except Exception as e:  # no es retorna cap dada d'entrada, només el missatge
        traceback.print_exc()
        return jsonify(ok=False, error='Error del motor: %s' % e), 500


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=int(os.environ.get('PORT', 8080)))
