# Mes Comptes — Application de suivi de dépenses (PWA Mobile)

Application légère, sans serveur et utilisable hors ligne pour suivre vos dépenses par catégories personnalisées et votre budget mensuel disponible.

## Comment l'installer sur votre téléphone

1. **Héberger gratuitement le dossier `mes-comptes` en 30 secondes** (requis pour obtenir une adresse `https://` installable sur iOS et Android) :
   - **Netlify Drop** : glissez-déposez simplement le dossier `mes-comptes` sur [app.netlify.com/drop](https://app.netlify.com/drop).
   - **GitHub Pages / Vercel / Cloudflare Pages** : publiez ce dossier comme site statique.
2. **Ajouter à l'écran d'accueil** :
   - **iPhone (Safari)** : ouvrez le lien, touchez le bouton **Partager** puis **Sur l'écran d'accueil**.
   - **Android (Chrome)** : ouvrez le lien, puis touchez **Installer l'application** (ou menu `⋮` → **Ajouter à l'écran d'accueil**).

## Sauvegarde des données

Toutes vos données (catégories, budgets, dépenses, ajouts) sont enregistrées localement dans votre navigateur (`localStorage`). Pensez à exporter une sauvegarde JSON depuis l'icône réglages (⚙) si vous changez de téléphone ou videz vos données de navigation.
