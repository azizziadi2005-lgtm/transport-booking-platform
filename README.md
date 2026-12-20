# Plateforme de réservation de transport

Application web de réservation de billets de bus en Tunisie : le passager cherche un trajet, choisit son siège, paie et reçoit un billet avec QR code. Le chauffeur contrôle les billets en les scannant, et l'administrateur gère la flotte, les trajets et les réservations.

> Projet étudiant, sans affiliation officielle avec TRANSTU. Le nom et le logo appartiennent à leur propriétaire.

![Page d'accueil](screenshots/demo/1-page-accueil.png)

## Fonctionnalités

**Passager**
- Recherche de trajets avec suggestions de villes
- Choix du siège sur un plan du bus en 3D ou vu de dessus
- Siège bloqué 35 minutes pendant le paiement
- Billet électronique avec QR code
- Consultation, modification et annulation des réservations

**Chauffeur**
- Connexion par badge QR, sans mot de passe
- Contrôle des billets avec la caméra, validé par le serveur

**Administrateur**
- Tableau de bord et rapports exportables
- Gestion des bus, des chauffeurs, des badges, des trajets et des réservations

| Plan des sièges | Billet QR | Contrôle chauffeur |
| :---: | :---: | :---: |
| <img src="screenshots/demo/2-plan-des-sieges.png" width="240" alt="Plan des sièges en 3D"> | <img src="screenshots/demo/3-billet-qr.png" width="240" alt="Billet avec QR code"> | <img src="screenshots/demo/4-scanner-chauffeur.png" width="240" alt="Écran de contrôle des billets"> |

![Tableau de bord administrateur](screenshots/demo/5-tableau-de-bord-admin.png)

## Technologies

| Partie | Outils |
| --- | --- |
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS 4, GSAP |
| Backend | Node.js, Express 5 |
| Base de données | PostgreSQL |
| Authentification | JWT dans un cookie HTTP-only, rôles `client`, `chauffeur` et `admin` |
| QR codes | `qrcode` (génération), ZXing (lecture) |
| Paiement | Mode démo intégré, ou Flouci (TND) |

## Architecture

```
front/               Interface Next.js (HTTPS, port 3000)
transport-backend/   API REST Express (port 3002)
screenshots/         Captures d'écran
API.md               Documentation de l'API
```

Le navigateur appelle `/api/*` sur le frontend, qui transmet les requêtes au backend. Seul le backend lit et écrit les données dans PostgreSQL pendant l'utilisation de l'application.

## Installation

### Prérequis

- Node.js 24 (version utilisée pour le développement)
- PostgreSQL, avec une base **vide** et un utilisateur dédiés au projet
- [mkcert](https://github.com/FiloSottile/mkcert), pour le certificat HTTPS local
- Un PC connecté à un réseau local (Wi-Fi ou Ethernet)

### 1. Installer les dépendances

Depuis la racine du projet :

```bash
npm install --prefix transport-backend
npm install --prefix front
```

### 2. Configurer l'environnement

Copiez chaque fichier d'exemple, puis remplacez les valeurs :

| Exemple | À créer | À renseigner |
| --- | --- | --- |
| `.env.example` | `.env` | `PC_IP` : adresse IP locale du PC |
| `transport-backend/.env.example` | `transport-backend/.env` | Accès PostgreSQL, `JWT_SECRET`, et **`PORT=3002`** |
| `front/.env.example` | `front/.env.local` | `DATABASE_URL` : la même base que le backend |

Le port du backend doit être `3002`, car le frontend l'appelle sur ce port.

### 3. Créer le certificat HTTPS

Remplacez `VOTRE_IP` par l'adresse IP locale du PC :

```bash
mkcert -install
mkdir transport-backend/certs
mkcert -key-file transport-backend/certs/server-key.pem -cert-file transport-backend/certs/server.pem localhost 127.0.0.1 VOTRE_IP
```

### 4. Préparer la base de données

```bash
cd front
npm run db:setup
```

> **Attention :** ce script supprime les tables `utilisateurs`, `vehicules`, `trajets` et `reservations_legacy` si elles existent. Utilisez une base réservée à ce projet.

Avec `DEMO_SEED=true` et une base vide, il crée aussi des trajets et ces comptes de démonstration :

| Rôle | E-mail | Mot de passe |
| --- | --- | --- |
| Administrateur | `admin@transport.local` | `Admin1234!` |
| Passager | `client@transport.local` | `Client1234!` |
| Chauffeur | `chauffeur@transport.local` | `Chauffeur1234!` |

Ces comptes sont réservés aux tests en local.

### 5. Lancer l'application

Dans un premier terminal :

```bash
cd transport-backend
npm run dev
```

Dans un second terminal :

```bash
cd front
npm run dev
```

Ouvrez ensuite <https://localhost:3000>.

## Paiement

Le mode `demo`, actif par défaut, simule le paiement sans argent réel. Les cartes de test et la configuration de Flouci sont décrites dans [API.md](API.md).
