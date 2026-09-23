---
schemaVersion: 1
scope: workspace
updatedAt: "2026-09-23T19:28:10.077Z"
workspaceName: "Train Track Puzzle Interface"
---

# Project Memory

## Project Overview
- Interface mobile pour un jeu de déduction ferroviaire sur grille : le joueur place ou oriente des rails pour relier un départ à une arrivée en respectant les indices.

## Current State
- Prototype interactif dans `App.jsx`, centré sur une grille 6×6 avec indices et outils de puzzle.
- Cases et en-têtes sur fond ivoire presque blanc; indices dans des cellules beige séparées par un liseré clair.
- L’en-tête supérieur garde une gouttière commune et des colonnes fixes pour le train et les six indices.
- Les six cellules d’indices à gauche ont été ajustées pour que leurs hauteurs et séparateurs correspondent aux rangées du plateau.
- Aperçu vérifié : aucun problème runtime ou asset signalé.

## Artifacts
- `App.jsx` — interface et grille interactive du puzzle.
- `DESIGN.md` — référence faisant autorité pour le système visuel.
- `references/image.png`, `references/image-2.png` et `references/image-3.png` — références UI fournies.

## Design Direction
- Mettre la grille et ses indices au centre de l’expérience mobile.
- Conserver le quadrillage rétro continu, DIN 1451 bien visible et les fonds très pâles.
- Garder les indices clairement séparés et l’illustration de train monochrome à l’intersection supérieure gauche.

## User Feedback
- L’utilisateur souhaite s’inspirer de l’UI de référence tout en différenciant les couleurs et la police.
- Retirer les cœurs en haut.
- En bas, retirer le chiffre près de la première icône et ajouter un bouton X.
- DIN 1451 doit être clairement visible dans l’interface.
- La grille doit avoir un aspect rétro, avec le quadrillage étendu aux en-têtes.
- L’utilisateur préfère un fond ivoire presque blanc pour toute la grille.
- Les chiffres des indices doivent avoir leur propre fond beige et un séparateur clair entre eux.
- À l’intersection supérieure gauche, l’utilisateur souhaite une petite image de train en noir et blanc.
- L’utilisateur a signalé plusieurs fois des problèmes d’alignement et souhaite des corrections vérifiées jusqu’à résolution.
- Le haut du plateau est maintenant jugé très bien; les lignes de la colonne gauche doivent suivre celles de la grille.

## Decisions
- L’interface comprend une grille interactive 6×6 et des indices autour du plateau.
- Les cœurs du haut sont absents; un bouton X en bas permet d’effacer une pièce sélectionnée.
- DIN 1451 est appliquée visiblement au titre, aux chiffres et aux indices.
- Le quadrillage se prolonge aux en-têtes pour renforcer le style rétro.
- Toutes les cases partagent un fond ivoire presque blanc.
- Les indices sont dans des cellules beige distinctes, séparées par des liserés clairs.
- Une illustration monochrome de train occupe la cellule d’angle supérieure gauche, sans décaler les indices.
- L’en-tête supérieur utilise une gouttière commune et des colonnes fixes pour aligner le train et les six indices.
- Les six cellules d’indices de gauche suivent les hauteurs des rangées de la grille.
- `DESIGN.md` reste l’autorité pour les détails du système visuel.

## Open Questions
- Reprendre les tests d’interaction avec un sélecteur de case non ambigu.
- Les icônes d’outils pourront être remplacées selon les préférences de l’utilisateur.

## Next Steps
- Confirmer avec l’utilisateur que les lignes des indices gauches s’alignent visuellement sur celles du plateau.
- Tester la pose, l’orientation et l’effacement des rails avec des sélecteurs précis.

## Promotion Candidates For DESIGN.md
- Cellules d’indices beige distinctes, séparées par un liseré clair.
- Illustration de train monochrome contenue dans la cellule d’angle supérieure gauche; gouttière commune et colonnes fixes pour maintenir l’alignement des six indices.
- Les cellules d’indices latérales partagent les hauteurs des rangées du plateau, avec leurs séparateurs sur les lignes de grille.

## Recent History
- 2026-09-23 — Création du prototype mobile avec grille interactive; rendu initial vérifié.
- 2026-09-23 — Retrait des cœurs du haut; bouton X conservé en bas.
- 2026-09-23 — DIN 1451 renforcée sur le titre, les chiffres et les indices.
- 2026-09-23 — Quadrillage étendu aux en-têtes pour donner à la grille un aspect rétro.
- 2026-09-23 — Palette ajustée vers un bleu ardoise doux et un fond ivoire pâle.
- 2026-09-23 — Uniformisation du fond ivoire presque blanc dans toutes les cases et en-têtes.
- 2026-09-23 — Correction de l’état des pièces; pose et effacement d’un rail vérifiés en aperçu.
- 2026-09-23 — Indices placés dans des cellules beige séparées par un liseré clair; ajout d’un train monochrome.
- 2026-09-23 — En-tête supérieur repris avec gouttière commune et colonnes fixes; aperçu mobile vérifié sans erreur.
- 2026-09-23 — Colonne des indices gauches ajustée aux lignes du plateau; aperçu mobile vérifié sans erreur.