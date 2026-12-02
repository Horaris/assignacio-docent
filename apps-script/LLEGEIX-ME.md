# Codi d'Apps Script

Aquesta carpeta és una **còpia** del codi que hi ha al full "Gestio horaris" (Extensions → Apps Script).
El codi que s'executa de veritat és el del full: quan es canviï aquí, cal copiar-lo allà.

| Fitxer | Què fa |
|---|---|
| `Esquema.gs` | Pestanyes i columnes del full (referència única). |
| `Migracio.gs` | Fase 0: migració de l'estructura antiga (ja executada). |
| `Api.gs` | API de la web: sessió, lectura i edició de dades. |
| `Manteniment.gs` | Tasques puntuals (p. ex. moure les columnes de control al final). |

## Com actualitzar el codi del full

1. Obre el full → **Extensions → Apps Script**.
2. Per a cada fitxer d'aquesta carpeta: obre el fitxer amb el mateix nom (o crea'l amb **+ → Script** si no hi és), esborra'n tot el contingut i enganxa-hi el nou. Desa (Ctrl+S).
3. **Implementa → Gestiona les implementacions** → icona del llapis → **Versió: Versió nova** → **Implementa**.
   Així l'adreça (URL) de l'API no canvia i no cal tocar `config.js`.
