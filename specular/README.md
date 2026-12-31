# Vérification de TrainTrack avec Specular

Résultats d'un run de [Specular](https://github.com/specular-org/Specular) 1.7.1, qui modélise le code en TLA+, cherche les enchaînements qui cassent une règle, puis essaie de les reproduire sur le vrai code.

- **Version analysée :** `ed7b97c`, comparée à `e2d8cde` avec `specular run --incremental`. Seuls les changements entre les deux ont été examinés.
- **Portée :** progression, file de sauvegarde, parties, import, synchronisation du classement et rappels (voir [`guidance.md`](guidance.md))
- **Résultat (28 décembre 2026) :** les 39 bugs de l'analyse de `e2d8cde` sont corrigés. 17 autres sont reproduits sur `ed7b97c` : 2 graves, 10 moyens et 5 mineurs. Un 18e problème (CR-2) existe dans le code, mais il est sans effet pour le joueur.

[`summary.md`](summary.md) résume l'effet de chaque bug pour le joueur. [`findings.md`](findings.md) décrit chaque problème et mène à ses preuves.

L'analyse de `e2d8cde` n'est plus dans ce dossier. Elle reste dans l'historique Git : `git show ed7b97c:specular/README.md`.

**Limites :**

- Neuf recherches se sont arrêtées à leur limite de temps sans rien trouver. Elles ne prouvent pas l'absence d'autres bugs.
- Rien n'a été testé sur un vrai téléphone ni sur le vrai classement. L'app a tourné dans Jest, et parfois dans Chromium.
- La recréation de l'app par Android est simulée (MC-27, MC-28, MC-30).
- L'horloge, les pannes et les lenteurs sont souvent provoquées par le test. La fréquence réelle de ces cas n'est pas mesurée.

## Contenu

| Chemin | Contenu |
|---|---|
| `summary.md` | L'effet de chaque bug, en une ligne |
| `findings.md` | Les 18 nouveaux problèmes et les 39 anciens, avec leur état |
| `severity.md` | Le classement par gravité |
| `ci-report.md`, `ci-verdict.json` | Le verdict de Specular |
| `confirmation/` | Pour chaque nouveau problème : `report.md` (scénario, preuve, correction proposée) et `investigation.md` (lecture du code) |
| `repro/` | Les tests qui reproduisent chaque bug, et parfois un correctif d'essai (`*_fix.patch`) |
| `spec/` | Le modèle : `base.tla` (l'app), `MC.tla` (la vérification), `Update.tla` (ce qui a changé entre les deux versions), `Trace.tla` (le rejeu de traces) et un `.cfg` par scénario |
| `spec/bug-report.md` | Les problèmes trouvés dans le modèle |
| `spec/previous-findings.md` | Pourquoi chacun des 39 anciens bugs est considéré comme corrigé |
| `spec/output/` | Les sorties de TLC, avec les contre-exemples |
| `spec/persistent-findings.tgz` | Les fiches internes de Specular, utiles au prochain run incrémental |
| `harness/`, `traces/` | L'instrumentation de l'app et les 58 traces réelles que le modèle accepte |
| `modeling-brief.md`, `analysis-report.md`, `defect-ledger.json` | L'analyse du code qui a servi de base au modèle |

Les textes produits par Specular sont en anglais.

## Vérifier le modèle

Il faut Java et [`tla2tools.jar`](https://github.com/tlaplus/tlaplus/releases).

```bash
cd specular/spec
java -cp /chemin/vers/tla2tools.jar tlc2.TLC -config Update_s9_recover.cfg Update.tla
```

Les `MC*.cfg` se lancent avec `MC.tla`, et les `Update_*.cfg` avec `Update.tla`. Quand une règle est cassée, TLC s'arrête et montre les étapes qui y mènent. Le tableau « Outcomes » de `spec/bug-report.md` donne le résultat attendu de chaque configuration. Les `Update_wit_*.cfg` doivent toutes casser leur règle : elles montrent que le modèle atteint bien les cas voulus.

`Trace.tla` a aussi besoin de `CommunityModules-deps.jar`. `harness/validate.py` rejoue une trace si `SPECULAR_ROOT` pointe vers un dossier qui contient les deux fichiers dans `lib/`.

## Reproduire un bug

```bash
npm ci
specular/prepare.sh
specular/repro/test_bugMC-23_run.sh
```

`prepare.sh` crée `specular/.checkout`, une copie jetable de l'app dont le classement pointe vers `127.0.0.1`. Les scripts travaillent dans cette copie, jamais dans `src/`, et ne contactent pas le vrai serveur.

Certains scripts comparent aussi avec la version d'avant (CR-1, CR-D-49 et `harness/regression/run.sh`). Il faut alors une deuxième copie :

```bash
specular/prepare.sh e2d8cde .checkout-old
```

Le début de chaque script explique ses options. CR-2, MC-24 et MC-27 demandent le chemin de la copie en argument. Les tests dans un navigateur (CR-3, CR-D-49, CR-D-52 et MC-26) ont besoin de Playwright avec Chromium. MC-26 et MC-30 téléchargent PocketBase.

Selon le script, un test qui passe peut vouloir dire que le bug est présent : le rapport dans `confirmation/` dit quoi regarder.

Ce dossier est exclu de `npm test` et de `npm run typecheck`.
