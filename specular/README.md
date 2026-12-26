# Vérification de TrainTrack avec Specular

Résultats d'un run de [Specular](https://github.com/specular-org/Specular) 1.7.1, qui modélise le code en TLA+, cherche les enchaînements qui cassent une règle, puis essaie de les reproduire sur le vrai code.

- **Version analysée :** `e2d8cde`
- **Portée :** progression, file de sauvegarde, parties, import, synchronisation du classement et rappels (voir [`guidance.md`](guidance.md))
- **Résultat (26 décembre 2026) :** les 41 problèmes candidats ont été testés sur le vrai code. 38 sont reproduits, 2 sont de fausses alertes (CR-D-17 et CR-D-18) et 1 (MC-8) dépend d'une panne que rien dans l'app ne semble provoquer.

[`summary.md`](summary.md) résume l'effet de chaque bug pour le joueur. [`findings.md`](findings.md) mène au rapport de chaque problème.

**Limites :**

- Rien n'a été testé sur un vrai téléphone : Android et iOS sont simulés, et beaucoup de bugs ont été vus dans Chrome.
- L'horloge, les pannes et les lenteurs sont souvent provoquées par le test. La fréquence réelle de ces cas n'est pas mesurée.
- Pour CR-D-38 et CR-D-40, il reste à décider si le comportement est voulu.
- `severity.md` classe presque tout « High », donc il aide peu à choisir quoi corriger en premier. Chaque rapport donne une gravité plus nuancée.

## Contenu

| Chemin | Contenu |
|---|---|
| `summary.md` | L'effet de chaque bug, en une ligne |
| `findings.md` | Les 41 candidats et leur état |
| `severity.md` | Le classement par gravité |
| `confirmation/` | Un rapport par problème testé : scénario, preuve, correction proposée |
| `repro/` | Les tests qui reproduisent chaque bug |
| `spec/` | Le modèle : `base.tla` (l'app), `MC.tla` (la vérification), `Trace.tla` (le rejeu de traces) et un `.cfg` par scénario |
| `spec/bug-report.md` | Les problèmes trouvés dans le modèle |
| `spec/output/` | Les sorties de TLC, avec les contre-exemples |
| `harness/`, `traces/` | L'instrumentation de l'app et les 40 traces réelles que le modèle accepte |
| `modeling-brief.md`, `analysis-report.md`, `defect-ledger.json` | L'analyse du code qui a servi de base au modèle |

Les textes produits par Specular sont en anglais.

## Vérifier le modèle

Il faut Java et [`tla2tools.jar`](https://github.com/tlaplus/tlaplus/releases).

```bash
cd specular/spec
java -cp /chemin/vers/tla2tools.jar tlc2.TLC -config MC_hunt_s1_won_board.cfg MC.tla
```

Les configurations `MC_hunt_*.cfg` cherchent des bugs : pour la plupart, TLC s'arrête sur une règle cassée et montre les étapes qui y mènent. `MC.cfg` vérifie les règles qui doivent toujours tenir et finit sans erreur, en plusieurs minutes.

`Trace.tla` a aussi besoin de `CommunityModules-deps.jar`. `harness/validate.py` rejoue une trace si `SPECULAR_ROOT` pointe vers un dossier qui contient les deux fichiers dans `lib/`.

## Reproduire un bug

```bash
npm ci
specular/prepare.sh
specular/repro/test_bugMC-2_run.sh
```

`prepare.sh` crée `specular/.checkout`, une copie jetable de l'app dont le classement pointe vers `127.0.0.1`. Les scripts travaillent dans cette copie, jamais dans `src/`, et ne contactent pas le vrai serveur. Le début de chaque script explique ses options. Quelques-uns demandent le chemin de la copie en argument. Les tests dans un navigateur ont besoin de Playwright avec Chromium, et `test_bugMC-18_run.sh` a aussi besoin de Go.

Selon le script, un test qui passe peut vouloir dire que le bug est présent : le rapport dans `confirmation/` dit quoi regarder.

Ce dossier est exclu de `npm test` et de `npm run typecheck`.
