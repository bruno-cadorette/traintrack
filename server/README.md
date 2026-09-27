# Serveur Train Track

Serveur des fonctions en ligne du jeu :

- **Record par niveau** : meilleur temps de chaque joueur sur chaque niveau de campagne et chaque puzzle du jour, avec un classement mondial et un classement entre amis.
- **Connexion Facebook** : identifie le joueur et retrouve ses amis Facebook qui jouent aussi, pour comparer les scores.
- **Classement de 24 heures** : chaque puzzle résolu rapporte des points ; à la fin de chaque période de 24 h, le haut du classement reçoit des billets à dépenser dans la boutique.

Node 22.13 ou plus récent, [Fastify](https://fastify.dev) et SQLite (le module `node:sqlite` intégré à Node, sans dépendance native).

## Démarrer

```sh
cd server
npm install
cp .env.example .env   # puis compléter
npm run dev            # http://localhost:3000, relance à chaque modification
```

Côté application, indiquer l'adresse du serveur au lancement d'Expo :

```sh
EXPO_PUBLIC_API_URL=http://192.168.1.20:3000 npx expo start
```

Sans `EXPO_PUBLIC_API_URL`, l'application reste entièrement hors ligne et masque les classements.

| Commande | Rôle |
| --- | --- |
| `npm run dev` | Serveur de développement (tsx, lit `.env`). |
| `npm test` | Tests (`node:test`), base SQLite en mémoire et faux Facebook. |
| `npm run typecheck` | Vérification TypeScript. |
| `npm run build` puis `npm start` | Bundle `dist/index.js` et lancement en production. |

## Variables d'environnement

Voir [.env.example](.env.example).

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `PORT`, `HOST` | `3000`, `0.0.0.0` | Écoute HTTP. |
| `PUBLIC_URL` | `http://localhost:PORT` | Adresse publique, utilisée pour le retour de Facebook. |
| `DATABASE_PATH` | `./data/traintrack.db` | Fichier SQLite (à placer sur un volume persistant). |
| `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` | — | Application Facebook. Sans elles, seule la connexion invité fonctionne. |
| `FACEBOOK_GRAPH_VERSION` | `v23.0` | Version de l'API Graph. |
| `APP_REDIRECT_PREFIXES` | `traintrack://` | Adresses de retour autorisées vers l'application, séparées par des virgules. Ajouter `exp://` pour Expo Go. |
| `PERIOD_UTC_OFFSET_MINUTES` | `0` | Décalage de la fin des 24 h par rapport à minuit UTC (`-240` : minuit à Montréal en été). Décalage fixe, sans heure d'été. |
| `REWARD_TIERS` | `1:300,2:200,3:150,10:80,25:40` | Billets par rang : 300 au 1er, 200 au 2e, 150 au 3e, 80 du 4e au 10e, 40 du 11e au 25e. |
| `MIN_DURATION_MS` | `1000` | Temps minimal accepté pour une résolution. |
| `TRUST_PROXY` | `false` | `true` derrière un proxy, pour la limite de requêtes par adresse IP. |

## Configurer Facebook

1. Créer une application sur [developers.facebook.com](https://developers.facebook.com), ajouter le produit **Facebook Login**.
2. Dans *Facebook Login › Paramètres*, ajouter l'URI de redirection OAuth valide : `PUBLIC_URL/v1/auth/facebook/callback` (HTTPS en production).
3. Dans *Paramètres › Général*, renseigner l'**URL de rappel de suppression des données** : `PUBLIC_URL/v1/facebook/data-deletion`.
4. Copier l'identifiant et la clé secrète dans `FACEBOOK_APP_ID` et `FACEBOOK_APP_SECRET`. La clé secrète ne quitte jamais le serveur.
5. La liste d'amis utilise la permission `user_friends` : elle fonctionne tout de suite pour les comptes ayant un rôle dans l'application, mais doit passer l'**examen de l'application** de Facebook avant la mise en ligne publique. Facebook ne renvoie que les amis qui jouent aussi et ont accepté cette permission.

### Déroulement de la connexion

```text
App ── ouvre ──> GET /v1/auth/facebook/start?challenge=…&redirect=traintrack://auth
Serveur ── redirige ──> Facebook (connexion, consentement)
Facebook ── redirige ──> GET /v1/auth/facebook/callback?code=…&state=…
Serveur : échange le code, lit le profil et les amis, redirige ──> traintrack://auth?code=…
App ── POST /v1/auth/facebook/complete { code, verifier } ──> jeton de session
```

Le `challenge` est l'empreinte SHA-256 d'un secret (`verifier`) tiré au hasard par l'application (PKCE) : une application qui intercepterait le retour `traintrack://` ne pourrait pas en faire usage. Le jeton d'accès Facebook reste sur le serveur et n'est pas conservé.

Un joueur invité qui connecte Facebook pour la première fois garde ses records. Si ce compte Facebook est déjà utilisé (autre téléphone), le joueur retrouve ce compte-là.

Seuls le prénom et l'initiale du nom sont enregistrés (« Ana B. »), avec la photo de profil si elle existe.

## Points et classement de 24 heures

Les points d'un puzzle sont calculés par [`src/game/scoring.ts`](../src/game/scoring.ts), partagé avec l'application :

- **base** : 10 points par case (90 pour un 3 × 3, 810 pour un 9 × 9) ;
- **vitesse** : jusqu'à la base en plus, qui diminue jusqu'à 0 au temps visé de la troisième étoile (20 s + 3 s par case) ;
- **sans indice** : la moitié de la base en plus.

Pendant une période, chaque puzzle ne compte qu'une fois : rejouer un puzzle n'ajoute que l'amélioration par rapport au meilleur score déjà obtenu sur ce puzzle dans la période. Les points vont à la période en cours au moment où le serveur les reçoit ; une période terminée ne change plus.

Le classement se trie par points, puis, à égalité, en faveur du joueur arrivé le premier à ce total. À la fin d'une période, le serveur crée les récompenses du haut du classement (au plus tard une minute après, ou dès qu'un joueur les demande). L'application les récupère avec `GET /v1/rewards`, les ajoute au porte-monnaie local, puis confirme avec `POST /v1/rewards/:id/claim`. Une récompense est enregistrée localement sous son identifiant : la réclamer deux fois ne paie pas deux fois.

## Vérifications anti-triche

- Le serveur régénère le puzzle à partir de son identifiant (mêmes seeds que l'application) et vérifie la grille envoyée avec les règles du jeu ([`src/game/rules.ts`](../src/game/rules.ts)) : seule une vraie solution compte.
- Les puzzles du jour sont acceptés du premier jour des archives jusqu'à la date du jour (plus un jour pour les fuseaux en avance).
- Temps minimal (`MIN_DURATION_MS`), et limites de requêtes : 20 comptes invités par heure et par adresse IP, 120 scores par minute et par joueur.

Limite connue : le temps est mesuré par l'application. Un joueur capable de résoudre un puzzle peut envoyer lui-même un temps plus court. Une mesure côté serveur demanderait d'enregistrer le début de chaque partie en ligne, ce qui irait contre le jeu hors ligne.

## API

Toutes les routes sauf la santé et la connexion attendent `Authorization: Bearer <jeton>`.

| Route | Rôle |
| --- | --- |
| `GET /health` | Santé. |
| `POST /v1/auth/guest` | Crée un joueur invité : `{ token, player }`. |
| `GET /v1/auth/facebook/start` | Début de la connexion Facebook (voir plus haut). |
| `GET /v1/auth/facebook/callback` | Retour de Facebook. |
| `POST /v1/auth/facebook/complete` | `{ code, verifier }` → `{ token, player, friends }`. Avec le jeton invité, garde ses records. |
| `GET /v1/me` | Profil et nombre d'amis. |
| `POST /v1/auth/logout` | Révoque le jeton. |
| `DELETE /v1/me` | Supprime le compte et ses scores. |
| `POST /v1/scores` | `{ puzzleId, durationMs, hintUsed, grid }` → points, points ajoutés à la période, total de la période, record du niveau. |
| `GET /v1/leaderboards/period?scope=global\|friends&period=current\|previous&limit=50` | Classement de 24 h, bornes de la période, paliers de récompense, ligne du joueur. |
| `GET /v1/leaderboards/level/:puzzleId?scope=global\|friends&limit=50` | Meilleurs temps d'un niveau et ligne du joueur. |
| `GET /v1/me/bests` | Records du joueur avec son rang mondial sur chaque niveau. |
| `GET /v1/rewards` | Récompenses gagnées et pas encore récupérées. |
| `POST /v1/rewards/:id/claim` | Confirme la récupération (sans effet la deuxième fois). |
| `POST /v1/facebook/data-deletion` | Rappel de suppression des données de Facebook (`signed_request`). |
| `GET /v1/facebook/data-deletion/:code` | Page de suivi de la suppression. |

## Déployer

Le serveur réutilise le code des puzzles de l'application (`../src`) : l'image se construit depuis la racine du dépôt.

```sh
docker build -f server/Dockerfile -t traintrack-server .
docker run -p 3000:3000 -v traintrack-data:/data --env-file server/.env traintrack-server
```

SQLite en mode WAL convient à un seul processus serveur ; garder une seule instance et sauvegarder le volume `/data`. Pour plusieurs instances, remplacer [`src/store.ts`](src/store.ts) par une base partagée comme PostgreSQL, et déplacer la limite de requêtes en mémoire.
