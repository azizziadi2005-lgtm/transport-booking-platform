# API de reservation

## Application Next.js

- `GET /api/health` : verification PostgreSQL
- `POST /api/auth/register` : creer un passager
- `POST /api/auth/login` : etablir la session
- `POST /api/auth/logout` : fermer la session
- `GET /api/trips` : lister/rechercher les trajets
- `GET /api/trips/:id` : detail d'un trajet
- `GET /api/reservations` : reservations du passager connecte
- `POST /api/reservations` : bloquer un siege 35 min et ouvrir la page de paiement (renvoie `checkoutUrl`)
- `GET /api/checkout/holds/:id` : etat du paiement (verifie aupres de Flouci en mode `flouci`) et details du billet
- `POST /api/checkout/holds/:id/demo-pay` : mode demo uniquement, simule la reponse de la banque
- `DELETE /api/checkout/holds/:id` : liberer un siege si le passager abandonne le paiement
- `POST /api/payments/flouci/webhook` : webhook Flouci signe (version 2), optionnel
- `DELETE /api/reservations/:id` : annuler une reservation
- `POST /api/admin/verify` : verifier un billet (administrateur/chauffeur)

Les utilisateurs sont authentifies par cookie HTTP-only. Toutes les routes mutantes et privees sont protegees cote serveur.

## Paiement

`PAYMENT_PROVIDER` (dans `transport-backend/.env`) choisit le mode :

- `demo` (par defaut) : page de paiement integree `/checkout/demo`, clairement marquee
  « Mode demo ». Aucun argent reel, aucun compte requis. Cartes de test :
  `4242 4242 4242 4242` (accepte) et `4000 0000 0000 0002` (refuse), date future, CVC a 3 chiffres.
  Le numero complet est verifie dans le navigateur ; seuls les 4 derniers chiffres sont envoyes.
- `flouci` : vrais paiements en TND via Flouci (compte marchand verifie requis), voir ci-dessous.

### Mode Flouci

Le passager choisit un siege, puis paie en dinars tunisiens sur la page Flouci
(carte bancaire ou portefeuille Flouci). Le siege est bloque 35 minutes dans `checkout_holds`;
la reservation n'est creee qu'une fois le paiement verifie aupres de Flouci (`verify_payment`).
Si le siege a ete pris entre-temps, le paiement est rembourse automatiquement (`refund_payment`);
si Flouci refuse le remboursement, la ligne reste en `refund_pending` pour un remboursement manuel.

Configuration (`transport-backend/.env`) : `FLOUCI_PUBLIC_KEY`, `FLOUCI_PRIVATE_KEY`,
`FLOUCI_WEBHOOK_URL` (optionnel, HTTPS public), `APP_URL` (optionnel).

Pour tester : utilisez les cles de l'application « TEST APP » de votre compte developpeur Flouci
et les cartes de test de la documentation Flouci (https://docs.flouci.com/essentials/testing).
