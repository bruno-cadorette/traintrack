---
schemaVersion: 1
scope: workspace
updatedAt: "2026-09-23T21:03:42.183Z"
workspaceName: "Train Track Puzzle Interface"
---

# Project Memory

## Project Overview
- Interface mobile pour un jeu de déduction ferroviaire sur grille : le joueur place ou oriente des rails pour relier un départ à une arrivée en respectant les indices.

## Current State
- Prototype interactif dans `App.jsx`, avec une grille 6×6 et des indices alignés autour du plateau.
- Le menu inférieur est organisé en deux rangées rectangulaires : outils de case en haut, historique et indice en bas.
- La grille et ses alignements restent inchangés et sont jugés parfaits par l’utilisateur.
- L’aperçu a été vérifié sans erreurs console ni erreurs d’assets. L’indice a été ouvert pendant la vérification.

## Artifacts
- `App.jsx` — interface et grille interactive du puzzle, avec le menu inférieur à deux rangées.
- `DESIGN.md` — référence faisant autorité pour le système visuel.
- `references/image.png`, `references/image-2.png` et `references/image-3.png` — références UI fournies.

## Design Direction
- Mettre la grille et ses indices au centre de l’expérience mobile.
- Conserver le quadrillage rétro continu, DIN 1451 bien visible et les fonds ivoire presque blanc.
- Garder les indices dans des cellules beige distinctes, séparées par des liserés clairs, et le train monochrome à l’angle supérieur gauche.
- Menu ferroviaire rétro en deux rangées de commandes rectangulaires, sans boutons ronds.

## User Feedback
- L’utilisateur souhaite une interface inspirée de la référence, mais avec une identité visuelle différenciée.
- Retirer les cœurs en haut.
- DIN 1451 doit être clairement visible.
- La grille doit avoir un aspect rétro, avec le quadrillage étendu aux en-têtes et un fond ivoire presque blanc.
- Les chiffres des indices doivent avoir leur propre fond beige et un séparateur clair.
- À l’intersection supérieure gauche, afficher un petit train en noir et blanc.
- La grille est parfaite et ne doit plus être modifiée.
- Menu souhaité en deux rangées : rail, `?`, `X` et effacer; puis annuler, rétablir et indice (ampoule). Pas de boutons ronds.

## Decisions
- L’interface comprend une grille interactive 6×6 et des indices autour du plateau.
- Les cœurs du haut sont absents.
- DIN 1451 est appliquée visiblement au titre, aux chiffres et aux indices.
- Le quadrillage se prolonge aux en-têtes.
- Toutes les cases partagent un fond ivoire presque blanc.
- Les indices sont dans des cellules beige distinctes, séparées par des liserés clairs.
- Une illustration monochrome de train occupe la cellule d’angle supérieure gauche, sans décaler les indices.
- L’en-tête supérieur utilise une gouttière commune et des colonnes fixes pour aligner le train et les six indices.
- Les six cellules d’indices de gauche suivent les hauteurs des rangées du plateau.
- Le menu inférieur utilise deux rangées rectangulaires : outils de case en haut; annuler, rétablir et indice en bas.
- `DESIGN.md` reste l’autorité pour les détails du système visuel.
- Préserver strictement la grille lors de toute évolution du menu.

## Open Questions
- Définir le comportement exact du bouton `?` placeholder.
- Vérifier individuellement les actions du menu, notamment l’effacement, l’annulation et le rétablissement.

## Next Steps
- Tester les commandes du menu sur des cellules précises, surtout annuler, rétablir et effacer.
- Confirmer que l’utilisation des outils ne modifie pas l’alignement ni le style de la grille.

## Promotion Candidates For DESIGN.md
- Cellules d’indices beige distinctes, séparées par un liseré clair.
- Illustration de train monochrome contenue dans la cellule d’angle supérieure gauche; gouttière commune et colonnes fixes pour maintenir l’alignement des six indices.
- Les cellules d’indices latérales partagent les hauteurs des rangées du plateau.
- Menu inférieur rectangulaire à deux rangées, cohérent avec le style ferroviaire rétro.

## Recent History
- 2026-09-23 — Création du prototype mobile avec grille interactive; rendu initial vérifié.
- 2026-09-23 — Retrait des cœurs du haut; bouton X conservé en bas.
- 2026-09-23 — DIN 1451 renforcée sur le titre, les chiffres et les indices.
- 2026-09-23 — Quadrillage étendu aux en-têtes pour donner à la grille un aspect rétro.
- 2026-09-23 — Palette ajustée vers un bleu ardoise doux et un fond ivoire pâle.
- 2026-09-23 — Uniformisation du fond ivoire presque blanc dans toutes les cases et en-têtes.
- 2026-09-23 — Correction de l’état des pièces; pose et effacement d’un rail vérifiés en aperçu.
- 2026-09-23 — Indices placés dans des cellules beige séparées par un liseré clair; ajout d’un train monochrome.
- 2026-09-23 — Alignement repris pour l’en-tête supérieur et la colonne d’indices gauche; aperçu mobile vérifié.
- 2026-09-23 — Menu inférieur organisé en deux rangées rectangulaires assorties au thème rétro; grille préservée et aperçu vérifié sans erreurs.