# IT Helpdesk

[![CI](https://github.com/johnmabs/it-helpdesk/actions/workflows/ci.yml/badge.svg)](https://github.com/johnmabs/it-helpdesk/actions/workflows/ci.yml)

Plateforme web de gestion des demandes de support informatique.

## Présentation

IT Helpdesk est une application web conçue pour centraliser, organiser et suivre les demandes de support informatique au sein d'une organisation.

Elle vise à faciliter la collaboration entre les utilisateurs, les techniciens et les administrateurs, tout en assurant la traçabilité des interventions et la sécurisation des accès aux ressources.

Ce projet est développé dans le cadre d'un portfolio Software Engineering, avec une attention particulière portée à l'architecture logicielle, à la qualité du code, à la sécurité, à la maintenabilité et aux tests automatisés.

## Objectifs fonctionnels

### Utilisateurs

- Créer et suivre leurs demandes de support.
- Consulter l'état et l'historique de leurs tickets.
- Échanger avec les techniciens à travers des commentaires.
- Ajouter des pièces jointes.
- Confirmer ou refuser la résolution de leurs demandes.

### Techniciens

- Consulter les tickets qui leur sont affectés.
- Traiter les demandes de support.
- Mettre à jour le statut et la priorité des tickets selon les règles métier.
- Communiquer avec les utilisateurs.
- Consulter l'historique de leurs interventions.

### Administrateurs

- Superviser l'ensemble des tickets.
- Affecter et réaffecter les demandes aux techniciens.
- Gérer les utilisateurs, les rôles et les catégories.
- Consulter les indicateurs de suivi de l'activité.
- Administrer la plateforme.

## Stack technique

| Domaine                   | Technologies                                  |
| ------------------------- | --------------------------------------------- |
| Framework web             | Next.js 16 — App Router                       |
| Langage                   | TypeScript 5                                  |
| Interface utilisateur     | React 19, Tailwind CSS 4                      |
| Base de données           | PostgreSQL 17                                 |
| ORM                       | Prisma 7                                      |
| Sécurité                  | Argon2id, SHA-256, contrôle d'accès par rôles |
| Tests unitaires           | Vitest                                        |
| Tests de composants       | Testing Library                               |
| Tests E2E                 | Playwright                                    |
| Qualité du code           | ESLint, ESLint Plugin Boundaries              |
| Intégration continue      | GitHub Actions                                |
| Gestionnaire de paquets   | pnpm                                          |
| Environnement d'exécution | Node.js 24                                    |

## Architecture

Le projet adopte une architecture hybride orientée fonctionnalités, avec une séparation en couches côté serveur (_Feature-based architecture with a layered server-side architecture_).

Cette approche vise à garantir :

- Une séparation claire des responsabilités.
- L'encapsulation des fonctionnalités métier.
- L'isolation de la couche de persistance.
- L'indépendance des services vis-à-vis des repositories.
- La centralisation des règles d'autorisation.
- La testabilité des composants.
- Le contrôle automatisé des dépendances architecturales.

### Organisation du code source

```text
src/
├── app/                  # Routes et points d'entrée Next.js
├── features/             # Modules fonctionnels
├── components/
│   ├── ui/               # Composants d'interface réutilisables
│   └── layout/           # Composants de mise en page
├── server/
│   ├── repositories/     # Accès aux données
│   ├── services/         # Services métier et techniques
│   ├── use-cases/        # Orchestration des opérations métier
│   └── workers/          # Traitements en arrière-plan
├── lib/                  # Infrastructure et utilitaires partagés
└── types/                # Types partagés

prisma/                   # Schéma et migrations de la base de données
docs/                     # Documentation technique
.github/workflows/        # Workflows d'intégration continue
```

Pour davantage de détails, consulter la [documentation architecturale](docs/architecture/application-structure.md).

## Sécurité

La sécurité est intégrée progressivement dès la conception de l'application.

Les principaux mécanismes mis en place ou prévus sont :

- Hachage des mots de passe avec Argon2id.
- Authentification par sessions persistantes et tokens opaques.
- Stockage des empreintes cryptographiques des tokens.
- Gestion des autorisations selon les rôles et les ressources.
- Vérification de la propriété et de l'affectation des tickets.
- Validation du contenu réel des fichiers téléversés.
- Limitation des tailles et des types de pièces jointes.
- Journalisation des événements de sécurité.
- Isolation du code exclusivement destiné au serveur.

## Prérequis

- Node.js 24
- pnpm 12
- PostgreSQL 17
- Git

Docker peut également être utilisé pour exécuter PostgreSQL dans un environnement de développement local.

## Installation

### 1. Cloner le dépôt

```bash
git clone https://github.com/johnmabs/it-helpdesk.git
cd it-helpdesk
```

### 2. Installer les dépendances

```bash
pnpm install --frozen-lockfile
```

### 3. Configurer les variables d'environnement

```bash
cp .env.example .env
```

Adapter les variables d'environnement à la configuration PostgreSQL locale.

```dotenv
POSTGRES_DB=it_helpdesk
POSTGRES_USER=it_helpdesk
POSTGRES_PASSWORD=replace-with-a-random-secret

DATABASE_URL=postgresql://it_helpdesk:replace-with-a-random-secret@localhost:5432/it_helpdesk?schema=public
```

Les valeurs présentées sont des exemples destinés au développement local. Elles doivent être adaptées avant utilisation.

Le fichier `.env` ne doit pas être ajouté au dépôt Git.

### 4. Préparer la base de données

Démarrer une instance PostgreSQL et s'assurer que les paramètres de connexion correspondent aux variables d'environnement.

Appliquer les migrations existantes :

```bash
pnpm exec prisma migrate deploy
```

Générer le client Prisma :

```bash
pnpm exec prisma generate
```

### 5. Démarrer l'application

```bash
pnpm dev
```

L'application est accessible à l'adresse http://localhost:3000.

## Scripts disponibles

| Commande           | Description                               |
| ------------------ | ----------------------------------------- |
| `pnpm dev`         | Démarrer le serveur de développement      |
| `pnpm build`       | Compiler l'application pour la production |
| `pnpm start`       | Démarrer l'application compilée           |
| `pnpm lint`        | Vérifier la qualité du code               |
| `pnpm typecheck`   | Vérifier les types TypeScript             |
| `pnpm test`        | Exécuter les tests automatisés Vitest     |
| `pnpm test:watch`  | Exécuter Vitest en mode surveillance      |
| `pnpm test:e2e`    | Exécuter les tests Playwright             |
| `pnpm test:e2e:ui` | Ouvrir l'interface de test Playwright     |

## Qualité et tests

Le projet s'appuie sur des tests automatisés pour vérifier le comportement des composants techniques et métier.

Les tests couvrent notamment :

- Les repositories.
- Les services métier et techniques.
- Les cas d'utilisation.
- Les règles d'autorisation.
- La validation des pièces jointes.
- Les traitements en arrière-plan.
- Les mécanismes de sécurité déjà implémentés.

Pour effectuer une validation locale :

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

## Intégration continue

Le projet utilise GitHub Actions pour automatiser les vérifications à chaque push et pull request vers la branche `main`.

Le pipeline CI exécute les étapes suivantes :

1. Installation reproductible des dépendances.
2. Génération du client Prisma.
3. Analyse statique avec ESLint.
4. Vérification des types TypeScript.
5. Exécution des tests automatisés.
6. Compilation de l'application Next.js.

Les résultats sont disponibles dans l'onglet [Actions](https://github.com/johnmabs/it-helpdesk/actions) du dépôt.

## État du projet

Le projet est en cours de développement actif.

### Composants implémentés

- Architecture logicielle et contrôle des dépendances.
- Modélisation de la base de données et migrations.
- Repositories de persistance.
- Gestion des commentaires et de leurs révisions.
- Gestion des métadonnées des pièces jointes.
- Validation des fichiers et inspection des archives ZIP.
- Cas d'utilisation de téléversement des pièces jointes.
- Traitement asynchrone des suppressions de fichiers.
- Règles d'accès et de participation aux tickets.
- Service de hachage des mots de passe.
- Repositories des sessions, des tokens de compte et des journaux de sécurité.
- Pipeline d'intégration continue.

### En cours de développement

- Service de gestion des sessions.
- Système d'authentification.

### Prochaines étapes

- Finalisation de l'authentification et de la gestion des comptes.
- Implémentation du cycle de vie des tickets.
- Gestion des affectations et des réaffectations.
- Intégration du stockage physique des pièces jointes.
- Développement des interfaces utilisateur, technicien et administrateur.
- Intégration des fonctionnalités métier à Next.js.
- Tests d'intégration et tests de bout en bout.

Les composants métier sont développés et testés progressivement avant leur intégration aux interfaces utilisateur.

L'application n'est pas encore destinée à une utilisation en production.

## Auteur

Développé par [johnmabs](https://github.com/johnmabs) dans le cadre d'un portfolio Software Engineering.
