# Architecture Frontend

Document de conception pour une application Android Train Track en React Native, en partant d'un projet vide. L'arborescence et les fichiers decrits ci-dessous sont une cible pour une future implementation, pas du code deja present.

## 1. Perimetre

La premiere version permet de choisir un mode, de selectionner un niveau de campagne et de jouer a un puzzle embarque. Elle fonctionne entierement hors ligne, des le premier lancement.

**Inclus**
- Un menu principal.
- Une campagne presentee comme une liste de niveaux.
- Un puzzle du jour.
- Un ecran de jeu commun aux deux modes.
- Une sauvegarde locale des parties en cours et de la progression.

**Hors perimetre**
- Backend, comptes, synchronisation et services distants.
- Monetisation, publicite et boutique.
- Carte ferroviaire evolutive et personnalisation du monde.
- Coach pedagogique, outils de creation et generation libre de puzzles, editeur.
- Classements, notifications, series quotidiennes et statistiques avancees.

Les propositions precedentes de coach et de monde ferroviaire restent des evolutions possibles, mais ne compliquent pas cette premiere architecture.

## 2. Base Technique

| Choix | Role | Pourquoi |
| --- | --- | --- |
| React Native avec Expo | Application Android | Demarrage simple et outillage de developpement standard, sans projet natif personnalise au depart. |
| TypeScript | Typage | Fiabiliser les definitions des puzzles, les actions de jeu et les parametres de navigation. |
| React Navigation, Native Stack | Navigation | Trois ecrans, navigation typee et gestion du bouton Retour Android. |
| React Context | Progression partagee | Exposer les niveaux termines et les sauvegardes sans ajouter un store externe. |
| `useReducer` | Partie active | Centraliser les modifications de grille, l'annulation et le redemarrage. |
| AsyncStorage | Stockage local | Suffisant pour de petits instantanes de parties et des indicateurs de progression. |
| `react-native-svg` | Dessin des rails | Afficher proprement les lignes droites et les virages, quelle que soit la taille des cases. |
| `seedrandom` | Aleatoire deterministe | Produire la meme suite pseudo-aleatoire a partir du meme seed sur les runtimes JavaScript. |
| Jest avec `jest-expo` et React Native Testing Library | Tests | Tester les regles, les transitions de partie et les parcours des ecrans. |

Choisir les versions compatibles avec le SDK Expo stable au moment de l'initialisation. Aucune installation n'est realisee dans le cadre de ce document.

Pas de Redux, de client HTTP, de couche API ou de base de donnees pour cette version. Les ressources et les regles de generation sont embarquees; aucun service distant n'est requis.

## 3. Organisation Cible

```text
traintrack/
  ARCHITECTURE.md
  App.tsx                         Composition des providers et de la navigation
  index.ts                        Point d'entree Expo
  assets/                         Ressources embarquees
  src/
    app/
      navigation.tsx              Stack et parametres des routes
      theme.ts                    Couleurs, typographie et espacements
    screens/
      HomeScreen.tsx              Menu principal
      CampaignScreen.tsx          Liste des niveaux
      GameScreen.tsx              Partie campagne ou quotidienne
    content/
      puzzles.ts                  Definitions des puzzles par identifiant
      campaign.ts                 Ordre des niveaux de campagne
      daily.ts                    Generation quotidienne deterministe depuis la date
    game/
      types.ts                    Modele de puzzle et de partie
      rules.ts                    Compteurs, connexions et victoire
      reducer.ts                  Modifications de grille et historique
      daily.ts                    Dates ISO et calcul des jours calendaires
      useGame.ts                  Liaison entre moteur, ecran et sauvegarde
      components/
        PuzzleBoard.tsx           Grille, indices et points d'entree/sortie
        TrackCell.tsx             Case interactive et dessin de son rail
    state/
      ProgressProvider.tsx        Chargement et exposition de la progression
    storage/
      progressStorage.ts          Lecture, validation et ecriture locales
```

Les tests sont places a cote des modules testes. Les petits elements visuels restent dans leur ecran tant qu'ils ne sont pas reutilises : pas de bibliotheque de composants generale a construire au depart.

**Regles de dependance**
- Les ecrans organisent l'affichage et les interactions, sans implementer les regles du puzzle.
- Les modules de regles, de selection quotidienne et de reduction d'etat sont des fonctions TypeScript independantes de React Native et du stockage.
- Le catalogue contient des donnees declaratives, pas des composants.
- Le stockage ne decide ni de la victoire ni du puzzle du jour.
- `useGame` coordonne ces elements sans devenir un second moteur de regles.

## 4. Ecrans Et Navigation

```text
Menu
  -> Campagne
       -> Jeu : niveau selectionne
  -> Jeu : puzzle du jour
```

### Menu

- Titre du jeu et deux actions principales : Campagne et Puzzle du jour.
- Progression de campagne, par exemple nombre de niveaux termines.
- Date du puzzle quotidien et statut : a jouer, en cours ou termine.
- L'action quotidienne ouvre ou reprend le puzzle associe a cette date.

### Campagne

- Liste ordonnee des niveaux embarques, avec numero, taille et difficulte si renseignee.
- Statut de chaque niveau : non commence, en cours ou termine.
- Tous les niveaux sont accessibles pour cette premiere version. Pas de systeme de verrouillage ou d'etoiles.
- Un niveau en cours reprend sa grille sauvegardee. Un niveau termine peut etre rejoue.

### Jeu

- Titre du niveau ou date du defi quotidien.
- Grille, indices des lignes et colonnes, entree et sortie.
- Outils pour poser un rail, le tourner, marquer une case vide et effacer.
- Actions Annuler, Retablir et Recommencer.
- Confirmation avant de recommencer une partie non vide.
- Retour vers l'ecran precedent, avec conservation de la partie.
- Resultat affiche dans l'ecran ou dans une modale, sans route supplementaire.

En campagne, la victoire propose le niveau suivant, ou le retour a la liste apres le dernier niveau. Le niveau suivant remplace la partie dans la navigation afin de ne pas empiler les ecrans de jeu.

En quotidien, la victoire propose de revenir au menu ou de rejouer. Rejouer ne retire jamais le statut termine deja acquis.

**Parametres de navigation**
- Menu et Campagne n'ont pas de parametres metier.
- Jeu campagne recoit le mode et l'identifiant du puzzle.
- Jeu quotidien recoit le mode, l'identifiant du puzzle et la date du defi.
- La grille et la definition complete du puzzle ne transitent pas dans la navigation.
- Un identifiant inconnu affiche un etat recuperable avec retour au menu, pas une grille vide.

## 5. Modele Du Puzzle

La regle retenue est celle d'un chemin ferroviaire orthogonal unique reliant une entree a une sortie. Les nombres indiquent combien de cases de chaque ligne et colonne sont traversees par un rail.

| Donnee | Contenu |
| --- | --- |
| Identifiant | Valeur stable et unique, independante de la position dans la campagne. |
| Dimensions | Nombre de lignes et de colonnes. |
| Indices | Un nombre par ligne et un nombre par colonne. |
| Entree et sortie | Coordonnees de la case et cote ouvert vers l'exterieur. |
| Cases imposees | Rails eventuellement presents au depart et non modifiables. |
| Metadonnees | Difficulte, utile a l'affichage seulement. |

Le catalogue central est reference par deux listes d'identifiants : la campagne et le cycle quotidien. Il peut contenir des puzzles reserves a un mode ou partages entre les deux.

**Etat d'une case**
- Inconnue : aucune decision du joueur.
- Marquee vide : annotation indiquant l'absence de rail.
- Rail : deux connexions parmi nord, est, sud et ouest, soit deux orientations droites et quatre orientations en virage.

Representer explicitement les connexions est important : deux cases voisines contenant des rails ne sont pas automatiquement reliees. Un simple booleen rail/vide ne suffit pas pour decrire le trajet.

**Validation**
- Les connexions entre cases voisines doivent se correspondre.
- Les seules connexions sortant de la grille sont l'entree et la sortie prevues.
- Tous les rails poses appartiennent au meme chemin, sans branche, croisement ou boucle isolee.
- Le chemin relie l'entree a la sortie et respecte les rails imposes.
- Les nombres de cases avec rail correspondent a tous les indices.
- Il n'est pas necessaire de marquer toutes les cases restantes comme vides pour gagner.

Le moteur distingue une grille incomplete d'une grille terminee. Un rail provisoirement non connecte ne signifie pas a lui seul que le joueur a perdu. Pendant la partie, les compteurs peuvent signaler un depassement certain sans reveler la solution.

La victoire est verifiee selon les regles, pas uniquement en comparant la grille a une solution de reference. La validite structurelle des puzzles et l'orientation exterieure de leurs extremites sont controlees avant publication. Chaque puzzle genere a une solution unique, atteignable sans deviner : le solveur (`src/content/solver.ts`) impose des rails du trajet de reference tant que le raisonnement autorise ne suffit pas. Il note aussi la difficulte (niveau 1 a 3) qui fixe le libelle et le temps cible des trois etoiles.

## 6. Etat De Partie

La definition du puzzle est immuable. La grille du joueur est un etat distinct, gere localement dans l'ecran de jeu par `useGame` et son reducer.

**Responsabilites locales**
- Rail ou outil selectionne.
- Grille courante.
- Historique Annuler/Retablir.
- Ouverture des confirmations et du resultat.

Les compteurs et la validite sont derives de la grille : ils ne sont pas maintenus comme une seconde source de verite. L'historique d'annulation reste en memoire ; seule la grille courante est restauree apres fermeture de l'application.

**Responsabilites partagees**
- Etat de chargement du stockage.
- Niveaux de campagne termines.
- Brouillons de campagne.
- Partie quotidienne en cours et dates quotidiennes terminees.
- Operations de lecture et de sauvegarde de ces informations.

Une session est identifiee par le mode et le puzzle en campagne, ou par le mode et la date en quotidien. Le quotidien conserve aussi l'identifiant du puzzle choisi. Un meme puzzle present dans les deux modes ne partage donc pas automatiquement sa grille ni son statut.

Recommencer ou rejouer remet la grille dans son etat initial, mais ne supprime pas une reussite deja enregistree. Les cases imposees ne peuvent pas etre effacees ou tournees.

## 7. Puzzle Du Jour

**Choix pour cette version : date locale de l'appareil et generation quotidienne a seed stable.**

1. Lire la date locale sous la forme `YYYY-MM-DD`.
2. Construire l'identifiant `daily-YYYY-MM-DD` et utiliser la chaine ISO comme seed.
3. `seedrandom` produit le meme flux pseudo-aleatoire pour ce seed sur les runtimes JavaScript. Le jour calendaire choisit un profil de grille 4 x 4, 5 x 5 ou 6 x 6; le generateur construit ensuite le puzzle.
4. Fixer la date et l'identifiant dans la session lors de son ouverture.

Les dates sont validees comme des cles ISO et converties en numero de jour gregorien pour choisir le profil; ce calcul ne depend pas des changements d'heure. Le seed reste la date ISO elle-meme.

**Consequences assumees**
- Meme date ISO, meme version de `seedrandom` et memes regles de generation donnent le meme puzzle, sans connexion.
- Deux joueurs dans des fuseaux horaires differents peuvent avoir un puzzle different au meme instant.
- Les seeds numeriques de campagne et les seeds ISO du quotidien passent par la meme bibliotheque; aucun appel a `Math.random()` ne participe a la generation.
- Changer la version de la bibliotheque ou les parametres du generateur peut changer un puzzle pour une date deja utilisee. Une evolution apres publication doit versionner les identifiants quotidiens ou conserver l'ancien generateur.
- La date est reevaluee au retour au menu, au retour de l'application au premier plan et au passage de minuit si le menu reste ouvert.
- Une partie commencee avant minuit conserve son puzzle et sa date jusqu'a sa sortie. Sa reussite est attribuee a la date de depart.
- Changer l'horloge du telephone peut changer le defi disponible. C'est accepte pour une application hors ligne sans classement.

Une seule partie quotidienne non terminee est conservee pour la V1. A l'ouverture du defi d'une nouvelle date, elle remplace l'ancien brouillon quotidien. Les dates deja terminees restent enregistrees. Il n'y a pas d'ecran d'archives dans cette version.

## 8. Sauvegarde Locale

Un document local versionne suffit. Il contient les identifiants des niveaux termines, les brouillons de campagne, le brouillon quotidien et les dates quotidiennes terminees avec leur identifiant de puzzle.

Ne pas sauvegarder les definitions des puzzles, les compteurs calcules ou l'historique complet des actions. Les definitions restent dans le catalogue embarque et les compteurs sont recalcules.

**Cycle de vie**
- Charger et valider les donnees avant de permettre la reprise d'une partie.
- Ne jamais ecrire un etat initial vide avant la fin de ce chargement.
- Mettre l'affichage a jour immediatement apres une action, puis sauvegarder l'instantane local.
- Serialiser les ecritures pour qu'une ancienne sauvegarde ne remplace pas une plus recente.
- Enregistrer aussi bien les modifications de grille que les actions Annuler, Retablir et Recommencer.
- Enregistrer la reussite et retirer le brouillon correspondant dans la meme mise a jour du document local.

La sauvegarde apres chaque action ne doit pas dependre d'un evenement de fermeture de l'application, qui n'est pas garanti sur Android. Une fermeture brutale avant la fin de l'ecriture peut toutefois perdre le dernier geste.

En cas de brouillon incompatible ou corrompu, ignorer uniquement la partie invalide quand c'est possible et conserver la progression valide. En cas d'echec de lecture ou d'ecriture, l'indiquer sans bloquer le jeu et sans pretendre que la partie est sauvegardee. Ne pas ecraser silencieusement les donnees apres un echec de chargement.

Les identifiants publies des puzzles doivent rester stables. Si la geometrie d'un puzzle change de facon incompatible, lui attribuer un nouvel identifiant plutot que de charger une ancienne grille sur de nouvelles regles. Aucune migration speculative n'est necessaire avant qu'un format soit effectivement publie.

## 9. Interface Android

- Un theme commun definit les couleurs, tailles de texte, marges et etats des boutons.
- La grille utilise l'espace reel disponible et respecte les zones de securite du telephone.
- Les commandes ont des cibles tactiles confortables, idealement au moins 48 dp.
- Commencer avec des tailles de grille utilisables sur un petit ecran. Un grand format necessiterait un traitement explicite du defilement ou du zoom, pas une reduction illisible des cases.
- Chaque case expose un libelle accessible : position, type de rail, orientation ou marque vide.
- Les erreurs et la progression ne reposent pas uniquement sur une couleur.
- Le bouton Retour Android suit la navigation normale et ne perd pas volontairement la partie.
- Les textes sont en francais pour la V1 ; aucune dependance a un service de traduction ou de contenu distant.

## 10. Verification

**Regles et catalogue**
- Verifier dimensions, longueurs des indices, sommes des indices, bornes, entree/sortie et references aux identifiants.
- Verifier que les listes campagne et quotidienne sont non vides et referencent des puzzles existants.
- Verifier la validite structurelle de chaque puzzle, que l'entree et la sortie sont des rails imposes, que les autres rails imposes suivent le trajet de reference et que la solution est unique.
- Verifier que l'entree et la sortie ouvrent vers l'exterieur de la grille.
- Tester victoire, chemin interrompu, rail supplementaire, boucle, mauvaise sortie et indices incorrects.
- Tester pose, rotation, effacement, cases imposees et Annuler/Retablir.

**Quotidien et stockage**
- Tester changement de mois, d'annee, annee bissextile, changement d'heure et retour en debut de cycle.
- Tester reprise apres minuit et changement de date pendant l'affichage du menu.
- Tester fermeture/reouverture, sauvegarde absente, brouillon invalide et erreur de stockage.
- Verifier l'absence d'ecrasement entre ecritures successives et l'isolation campagne/quotidien.
- Verifier qu'une reussite reste acquise apres un rejeu.

**Parcours Android**
- Menu -> campagne -> niveau -> victoire -> niveau suivant.
- Menu -> quotidien -> quitter -> reprendre -> victoire.
- Lancement et jeu complet sans reseau.
- Lisibilite sur petit ecran, texte agrandi et comportement du bouton Retour.

## 11. Ordre De Realisation

1. Initialiser Expo et TypeScript, puis le theme et la navigation a trois ecrans.
2. Definir le modele des rails et integrer quelques puzzles valides pour le developpement.
3. Construire et tester les regles et les transitions de partie independamment des ecrans.
4. Construire la grille interactive et brancher le meme ecran de jeu aux deux modes.
5. Ajouter la selection quotidienne deterministe et la sauvegarde locale.
6. Completer le catalogue, verifier ses solutions et tester les parcours sur Android.

Le premier objectif livrable est volontairement simple : ouvrir l'application hors ligne, choisir un niveau ou le defi du jour, terminer le puzzle et retrouver sa progression au prochain lancement.
