# Motor d'horaris GHO (CP-SAT) — servei de Cloud Run

Calcula propostes d'horari amb Google OR-Tools (CP-SAT). Rep les dades per HTTPS des de l'Apps Script del full mestre,
retorna la proposta i **no guarda res**. Només respon si la petició porta la clau correcta (capçalera `X-Clau-Motor`).

## Publicar o actualitzar (des de Cloud Shell, al projecte gho-motor)

```bash
git clone https://github.com/Horaris/assignacio-docent.git   # la primera vegada (després: cd assignacio-docent && git pull)
cd assignacio-docent/motor
CLAU=$(openssl rand -hex 24); echo "Clau del motor: $CLAU"   # només la primera vegada: copia-la i guarda-la
gcloud run deploy gho-motor --source . --region europe-southwest1 \
  --allow-unauthenticated --cpu 4 --memory 2Gi --timeout 300 \
  --max-instances 1 --concurrency 1 --set-env-vars CLAU=$CLAU
```

- `--max-instances 1` i `--concurrency 1`: un sol càlcul alhora (fre de cost).
- La clau no és al repositori: viu a Cloud Run (variable `CLAU`) i a les propietats de l'Apps Script (`MOTOR_CLAU`).
- Per actualitzar el programa sense canviar la clau, treu `--set-env-vars …` de l'ordre.

## Entrada (POST /resol)
`{ grups: [...], blocs, sessions, espais, moduls, grupsInfo, disponibilitat, opcions: { segons, canviMinim, ambSafata } }`
(files de les pestanyes del full, com a objectes amb el nom de les columnes).

## Sortida
`{ ok, resultat: { estat, posicions: { BLO-xxxx: { Dia, Inici, Final } }, noColocats, ara, nou, canvis, avisos } }`
