This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Déploiement sur Vercel

Next.js est développé par Vercel : le support est natif et complet (Server
Components, ISR, Partial Prerender, Server Actions, Middleware). Aucun
adaptateur tiers, aucun fichier de configuration obligatoire.

Deux fichiers existent pour fiabiliser le déploiement :

| Fichier | Rôle |
| --- | --- |
| `vercel.json` | Épingle `prisma generate && next build` comme commande de build |
| `scripts/vercel-env.ps1` | Envoie les variables de `.env` vers Vercel (liste blanche) |

### 1. Pousser le code sur GitHub

```bash
git add .
git commit -m "feat: configuration Vercel, helper d'URL, durcissement des secrets"
git push origin main
```

### 2. Importer le projet

1. [vercel.com/new](https://vercel.com/new) → **Import Git Repository**
2. Sélectionner le dépôt `Weeb_Stream`
3. Vercel détecte Next.js automatiquement. Vérifier dans *Build & Output* :
   - **Build Command** : `prisma generate && next build`
   - **Install Command** : `npm ci`
4. Cliquer sur **Deploy**

> Le premier déploiement peut échouer sur les routes API faute de variables
> d'environnement. C'est attendu : poursuivez avec l'étape 3.

### 3. Configurer les variables d'environnement

**Site → Settings → Environment Variables**. Cocher les 3 environnements
(*Production*, *Preview*, *Development*).

| Variable | Valeur | Remarque |
| --- | --- | --- |
| `DATABASE_URL` | URL Neon **poolée** | Obligatoire. Prisma en a besoin au build |
| `DATABASE_READY` | `true` | Active PostgreSQL. Sinon le catalogue local reste vide |
| `NEXTAUTH_SECRET` | `openssl rand -base64 32` | Signature des sessions. **Aucun repli** |
| `OTP_SECRET` | Secret aléatoire d'au moins 32 octets | Requis pour HMAC des codes e-mail, 2FA et reset |
| `CRON_SECRET` | Secret aléatoire d'au moins 32 octets | Même valeur sur l'application et le Cron Render de nettoyage |
| `RATE_LIMIT_CLIENT_IP_HEADER` | `x-real-ip` | Facultatif ; choisir seulement un en-tête réécrit par le proxy de confiance |
| `CSP_REPORT_URI` | `/api/security/csp-report` | Facultatif ; collecteur HTTPS ou chemin local de rapports CSP |
| `EMAILJS_SECURITY_TEMPLATE_ID` | ID de modèle EmailJS | Facultatif ; notifications e-mail des changements sensibles |
| `NEXT_PUBLIC_APP_NAME` | `CinéMax` | Nom affiché |
| `NEXT_PUBLIC_APP_URL` | `https://cinemax-stream.site` | URL canonique du site; surcharge facultative |
| `NEXT_PUBLIC_UMAMI_WEBSITE_ID` | Identifiant du site Umami | Facultatif; l'audience externe ne démarre qu'après consentement |
| `NEXT_PUBLIC_UMAMI_SCRIPT_URL` | `https://cloud.umami.is/script.js` | Facultatif; URL du script Umami, HTTPS uniquement |
| `TMDB_API_TOKEN` | Token v4 | Affiches et métadonnées |

#### Automatiser l'envoi (recommandé)

Plutôt qu'un copier-coller manuel, le script applique une **liste blanche** —
seules les variables réellement lues par le code sont transmises :

```powershell
npm run vercel:env          # demande confirmation, puis envoie
```

Options utiles :

```powershell
npm run vercel:env -- -Force                    # écrase sans confirmer
npm run vercel:env -- -Environments production  # une seule cible
```

La valeur est passée sur `stdin` à `vercel env add` : elle n'apparaît ni à
l'écran ni dans l'historique du shell.

Sont **volontairement exclus** : `NEON_API_KEY`, `NEON_BRANCH`,
`DATABASE_URL_UNPOOLED` et `NEXTAUTH_URL` — le projet n'utilise plus l'API
Neon (voir la section « Aucune API propriétaire de fournisseur » du README).

#### URL publique et domaine personnalisé

`src/lib/env.ts` résout l'URL publique dans cet ordre :

1. `NEXT_PUBLIC_APP_URL` — contrôle explicite (domaine personnalisé)
2. `https://cinemax-stream.site` — domaine canonique par défaut en production
3. `VERCEL_PROJECT_PRODUCTION_URL` ou `RENDER_EXTERNAL_URL` — hôte de plateforme hors production
4. `http://localhost:3000` — développement local

Le site reste ainsi sur son domaine public dans les URL canoniques, Open Graph
et le sitemap même si l'hébergeur fournit une URL technique `onrender.com`.
Définissez `NEXT_PUBLIC_APP_URL` dans l'environnement de déploiement si vous
souhaitez utiliser un autre domaine.

> `VERCEL_URL` n'est volontairement **pas** utilisé : c'est l'URL du déploiement
> courant, suffixée d'un hash unique. S'en servirait produirait des URL
> canoniques différentes pour un même contenu (*duplicate content*).

### 4. Vérifier la base de données

Le déploiement ne crée **pas** les tables. Vérification rapide en local :

```bash
npm run db:studio    # ou : npm run db:push si les tables manquent
```

Le build n'applique pas les migrations. Avant chaque changement de schéma,
créez une sauvegarde restaurable, appliquez-le sur une base de préproduction et
validez les flux OTP/2FA, les sessions et les limites partagées. En production,
utilisez `npm run db:migrate` uniquement si la base est gérée par l'historique
Prisma; pour une base initialisée avec `db push`, appliquez `npm run db:push`
après avoir examiné son diff en préproduction. Ne mélangez pas ces deux
mécanismes. Les migrations versionnées ajoutent les nouvelles tables avant la
migration séparée qui supprime les anciennes colonnes OTP en clair.

Le schéma est habituellement synchronisé avec `prisma db push`. Le dossier
`prisma/migrations` contient également les migrations SQL versionnées. Pour
une base déjà en production, appliquez le changement avec le même mécanisme
que celui qui a servi à la créer :

```bash
npm run db:push      # base gérée avec db push
npm run db:migrate   # base gérée avec l'historique des migrations
```

La migration `20261019_replace_video_stream_ids` retire les anciens
identifiants de flux et ajoute une URL vidéo par épisode. Ces identifiants ne
sont pas convertis en URL : sauvegardez-les si vous souhaitez les conserver,
puis renseignez les URL autorisées depuis le back-office après la mise à jour
du schéma (`npm run db:push` ou `npm run db:migrate`, selon votre déploiement).

### 5. Redéployer

```bash
npm run deploy       # vercel --prod
```

Ou pousser sur `main` : chaque commit déclenche un déploiement automatique.

## Notifications temps réel sur Render

Le site de production est hébergé sur Render. Le fichier `render.yaml` ajoute
un service web dédié, `web-stream-notifications`, pour les connexions WebSocket
et conserve la tâche cron existante. Synchronisez le Blueprint puis renseignez
sur le service WebSocket et sur le service Next.js du site le même
`NOTIFICATION_SOCKET_SECRET` (générez-le avec `openssl rand -base64 32`).
Sur le service Next.js du site, renseignez aussi `NOTIFICATION_SOCKET_URL` avec
l'URL HTTPS publique attribuée au service WebSocket, sans suffixe `/ws`, puis
redéployez le site. L'application mobile récupère cette configuration via l'API
du site ; aucune URL WebSocket supplémentaire n'est à définir dans sa build.

Le signal transmis ne contient pas le texte de l'annonce : les clients
rechargent les notifications autorisées via l'API. Les connexions sont gardées
en mémoire sur une seule instance ; garder le service à une instance sauf ajout
d'un broker partagé. Le plan gratuit Render peut se mettre en veille sans
connexion ; les clients se reconnectent avec temporisation exponentielle et
utilisent une actualisation REST de secours si le service est indisponible.

### Photos de profil sur Render

Les avatars sont stockés dans PostgreSQL, et non dans `public/` : le système de
fichiers des services Render est éphémère, y compris après un redémarrage. La
migration `20261210_add_profile_images` est appliquée par `npm run build` via
`prisma migrate deploy`. Les anciennes photos enregistrées uniquement sur le
disque du service ne peuvent pas être récupérées après leur disparition ; les
utilisateurs concernés doivent téléverser à nouveau leur photo.


## Déploiement sur Netlify

Netlify propose un déploiement serverless avec un Runtime Next.js natif. Contrairement à Vercel, la base de données PostgreSQL (Neon, Supabase, Railway) est hébergée séparément, mais le déploiement est simple et gratuit pour commencer.

### 1. Pousser le code sur GitHub

```bash
git add .
git commit -m "feat: configuration Netlify"
git push origin main
```

### 2. Créer le site Netlify

1. Sur [app.netlify.com/start](https://app.netlify.com/start) → **Add new site** → **Import site**
2. Sélectionner le dépôt `Weeb_Stream`
3. Dans *Build configuration* :
   - **Build command** : `npm run build`
   - **Install command** : `npm ci`
   - **Publish directory** : `.next/standalone`
4. Cliquer sur **Deploy site**

### 3. Configurer les variables d'environnement

**Site → Settings → Environment Variables** → *Add a variable*.
Renseigner les variables pour **Production** et **Preview** (cocher les deux colonnes `Production` et `Preview`).

| Variable | Valeur | Remarque |
| --- | --- | --- |
| `DATABASE_URL` | URL Neon **poolée** | Obligatoire. Prisma en a besoin au build |
| `DATABASE_READY` | `true` | Active PostgreSQL. Sinon le catalogue local reste vide |
| `NEXTAUTH_SECRET` | `openssl rand -base64 32` | Signature des sessions. **Aucun repli** |
| `OTP_SECRET` | Secret aléatoire d'au moins 32 octets | Requis pour HMAC des codes temporaires |
| `RATE_LIMIT_CLIENT_IP_HEADER` | `x-real-ip` | Facultatif ; doit être écrasé par le proxy de confiance |
| `CSP_REPORT_URI` | `/api/security/csp-report` | Facultatif ; destination des rapports CSP |
| `NEXT_PUBLIC_APP_NAME` | `CinéMax` | Nom affiché |
| `NEXT_PUBLIC_APP_URL` | *(optionnel)* | Voir encadré ci-dessous |
| `TMDB_API_TOKEN` | Token TMDB (v4) | Affiches et métadonnées |
| `RESEND_API_KEY` | Clé API Resend | Nécessaire aux newsletters automatiques et administrateur |
| `RESEND_FROM_EMAIL` | Adresse sur un domaine vérifié | Expéditeur des newsletters, par ex. `CinéMax <newsletter@exemple.com>` |
| `EMAILJS_SECURITY_TEMPLATE_ID` | ID de modèle EmailJS | Facultatif ; notification e-mail des changements sensibles |
| `CRON_SECRET` | Secret aléatoire d'au moins 32 octets | Requis par la tâche de nettoyage; facultatif pour le digest manuel |

> `NEXT_PUBLIC_APP_URL` : laisser vide pour le premier déploiement. Renseigner
> uniquement si vous attachez un domaine personnalisé.

### Newsletter hebdomadaire sur Render

Le fichier `render.yaml` définit un Cron Job indépendant des annonces admin, exécuté chaque lundi à 09:00 UTC (`0 9 * * 1`). Après avoir créé/synchronisé ce service Cron dans Render, renseignez-y `DATABASE_URL`, `DATABASE_READY=true`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL` et `NEXT_PUBLIC_APP_URL`. Ces variables doivent être configurées sur le Cron Job, car elles ne sont pas automatiquement partagées avec le service web. Créez la clé API dans Resend et vérifiez le domaine utilisé dans `RESEND_FROM_EMAIL` avant l’envoi. Le digest hebdomadaire inclut les titres tendances et les derniers ajouts publiés. Chaque e-mail propose un lien de désinscription confirmé et les en-têtes standard de désinscription en un clic; les adresses désinscrites sont exclues des campagnes suivantes. Appliquez la migration `20261206_add_newsletter_unsubscribe` avant de réactiver `DATABASE_READY=true`. EmailJS reste utilisé pour l’authentification et les courriels de contact.

### Nettoyage de sécurité sur Render

Le Cron `web-stream-security-cleanup` s'exécute chaque heure à la minute 17
(`17 * * * *`) et appelle `/api/cron/cleanup`. Configurez `CRON_SECRET` (au moins
32 octets aléatoires) sur le service Next.js et la même valeur sur ce Cron, ainsi
que `NEXT_PUBLIC_APP_URL`. L'endpoint vérifie le secret en temps constant et
nettoie les codes temporaires et compteurs expirés ; il ne doit pas être appelé
directement depuis le navigateur.

Les quotas distribués sont stockés dans PostgreSQL (aucun Redis requis) et
s'appliquent aux groupes d'API à travers `src/proxy.ts`; les routes sensibles
conservent leurs limites plus strictes par opération et par compte.

### Journaux de sécurité

Les journaux applicatifs ne doivent contenir ni OTP, mot de passe, jeton ni clé
API. Les nouveaux événements de sécurité ne consignent que le type d'événement,
l'identifiant interne du compte et des détails non secrets. Dans Render, limitez
l'accès aux journaux et définissez une rétention de 30 jours. Les journaux
Render historiques ne sont pas accessibles depuis ce dépôt : avant le
déploiement, vérifiez les anciennes traces EmailJS et révoquez tout secret qui
y aurait été exposé; la migration invalide les anciens codes OTP en clair.

### 4. Vérifier la base de données

Comme Vercel, le build Netlify ne modifie pas le schéma de la base. Vérification
rapide en local :

```bash
npm run db:studio    # ou : npm run db:push si les tables manquent
```

Appliquez explicitement les changements avant le déploiement, avec le même
mécanisme que celui qui a servi à créer la base : `npm run db:push` ou
`npm run db:migrate`. Le build n'exécute aucune de ces commandes.

Le seed initial des informations de build EAS est également manuel : exécutez
`npm run db:seed-build` uniquement si l'entrée correspondante est absente.

### 5. Redéployer

Le déploiement est automatique à chaque push sur `main` :

```bash
git push origin main
```

Ou sur l'interface Netlify : **Deploys** → **Trigger deploy**.

## Netlify vs Vercel : choix du fournisseur

### Vercel (recommandé pour ce projet)

- Support natif et complet de Next.js 16 (Turbopack, Partial Prerender)
- Pas de fichier de configuration (`netlify.toml`, `vercel.json`)
- Le projet est déjà préparé pour Vercel (`vercel.json`, `scripts/vercel-env.ps1`)

### Netlify

- Fonctionne mais nécessite `netlify.toml` (créé dans ce dépôt)
- La base de données PostgreSQL doit être externe (Neon, Supabase, Railway)
- Le schéma de la base doit être mis à jour explicitement, en dehors du build
- Les fonctions serverless ont un timeout de 10 s (suffisant pour ce projet)

> **Recommandation** : pour ce projet, qui utilise Next.js 16, Prisma
> et une base de données externe, **Vercel reste la solution la plus simple**
> (pas de `netlify.toml` à maintenir). Netlify est une alternative valable si
> vous utilisez déjà l'écosystème Netlify.


## Variables d'environnement : ce qui est lu par le code

| Variable | Lue dans | Portée |
| --- | --- | --- |
| `DATABASE_URL` | `prisma/schema.prisma` | Build + Runtime |
| `DATABASE_READY` | `src/lib/catalog.ts`, `api/auth/*`, `api/admin/*` | Runtime |
| `NEXTAUTH_SECRET` | `src/lib/auth.ts` | Runtime |
| `OTP_SECRET` | `src/lib/otp.ts` | Runtime, requis pour toutes les opérations OTP |
| `CRON_SECRET` | `src/app/api/cron/cleanup/route.ts` | Runtime, requis pour le Cron de nettoyage |
| `RATE_LIMIT_CLIENT_IP_HEADER` | `src/lib/rate-limit.ts` | Runtime; défaut `x-real-ip` |
| `CSP_REPORT_URI` | `src/proxy.ts` | Runtime, facultatif |
| `NEXT_PUBLIC_APP_URL` | `src/lib/env.ts` | Build (inliné) |
| `NEXT_PUBLIC_APP_NAME` | — *(non lue actuellement)* | Build |
| `TMDB_API_TOKEN` / `TMDB_API_KEY` | `src/lib/tmdb.ts` | Runtime |
| `RESEND_API_KEY` / `RESEND_FROM_EMAIL` | `src/lib/resend-newsletter.ts` | Runtime |
| `EMAILJS_SECURITY_TEMPLATE_ID` | `src/lib/emailjs.ts` | Runtime, facultatif |

**Non utilisée** (ne la renseignez pas) : `NEXTAUTH_URL`.

### Aucune API propriétaire de fournisseur

Le CLI Neon (`@neon/config`, `@neon/env`) et son fichier `neon.ts` ont été
retirés. `prisma/schema.prisma` se contente du provider `postgresql` standard :

```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}
```

Votre base reste donc chez Neon, Supabase, Railway ou en local **sans changer
une ligne de code** — seule `DATABASE_URL` compte. Préférez l'URL **poolée** en
production : le serverless ouvre de nombreuses connexions courtes.

> Le fichier `.env` est ignoré par Git (`.env*` dans `.gitignore`). Seul
> `.env.example` est versionné.

## Points d'attention

- **Lecture vidéo** : les fiches locales acceptent une URL MP4/WebM ou HLS par
  film et par épisode ; les lecteurs Vidzy et partenaire sont aussi proposés
  lorsqu'une correspondance partenaire unique est disponible.
- **Plan Hobby = usage non commercial.** Vercel impose le plan Pro (20 $/mois)
  dès qu'il y a monétisation. Avec un système d'abonnement (`/premium`,
  webhook de paiement), vérifiez votre éligibilité.
- **Limites Hobby** : 100 Go de bande passante, 1 M d'invocations de fonctions,
  4 h de CPU actif et 5 000 transformations d'images par mois. Les vidéos étant
  lues via un lecteur partenaire, votre consommation reste faible.
- **Timeout des fonctions** : 10 s par défaut. L'import TMDB
  (`/api/admin/import/tmdb`) peut le dépasser sur un gros lot.
- **Webhook de paiement** : mettez à jour l'URL de callback chez le
  prestataire vers `https://<votre-domaine>/api/payment/webhook`.
- **Redéployez** après tout changement de `NEXT_PUBLIC_APP_URL` : les variables
  `NEXT_PUBLIC_*` sont inlinées au moment du build.

## Récupérer les variables depuis Vercel

```bash
npm run vercel:pull   # écrit .env.local depuis l'environnement production
```

`.env.local` est également ignoré par Git.
