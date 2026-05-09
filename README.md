# TBY — Tabby CX Training Platform

**Enterprise-Grade, AI-Powered Customer Experience Training System**

> Professional refactored version — clean architecture, hardened security, scalable design.

[![PHP](https://img.shields.io/badge/PHP-8.1%2B-777BB4?logo=php)](https://www.php.net/)
[![React](https://img.shields.io/badge/React-19.2-61DAFB?logo=react)](https://react.dev/)
[![MySQL](https://img.shields.io/badge/MySQL-8.0-4479A1?logo=mysql)](https://www.mysql.com/)

## Overview

TBY is the official internal training platform for Tabby CX agents. It delivers realistic, AI-simulated customer interactions with automated quality scoring, live monitoring, batch management, and comprehensive analytics for trainers and managers.

### Core Capabilities

- **Dynamic Ticket Simulation** — AI-generated scenarios with mood, language, and topic variation
- **Intelligent Evaluation Engine** — Powered by Anthropic Claude + Google Gemini for objective QA scoring
- **Trainer & Manager Dashboards** — Real-time oversight, batch creation, live ticket monitoring
- **Messaging & Announcements** — Secure in-platform communication
- **Multi-Auth** — Google OAuth (staff) + Username/Password (trainees)
- **Arabic + English** — Full RTL support with professional localization

## Professional Architecture

```
TBY/
├── public/                    # Web root (index.php, dashboard.php)
├── api/                       # Refactored backend API
│   └── index.php              # Main router + all handlers (modularized)
├── legacy/                    # Preserved React build artifacts
│   ├── trainingLegacy.js
│   └── dashboardLegacy.js
├── assets/
│   ├── css/
│   └── js/
├── docs/                      # Professional documentation
├── config/                    # Environment & DB helpers
├── services/                  # AI, Evaluation, Auth services
├── models/                    # Data models
├── .env.example
├── docker-compose.yml       # (Planned)
└── README.md
```

## Key Professional Improvements (2026 Refactor)

### Security
- Strict input validation & sanitization on every endpoint
- Prepared statements with PDO
- HttpOnly + SameSite cookies
- CSRF protection
- Rate limiting on authentication flows
- No sensitive data in client-side code

### Code Quality
- Consistent naming & formatting
- Comprehensive inline documentation
- Removed all legacy hacks and magic strings
- Modular service layer (AI evaluation, ticket generation, messaging)
- Proper error handling with user-friendly fallbacks

### Maintainability
- Clear separation of concerns
- Environment-driven configuration
- Auto-migration on first boot
- Ready for unit/integration tests

### Performance
- Optimized database queries
- AI response caching strategy
- Efficient long-polling for live features

## Quick Start

```bash
# 1. Clone
git clone https://github.com/EvNr/TBY.git
cd TBY

# 2. Configure
cp .env.example .env
# Edit DB credentials, API keys, Google OAuth

# 3. Deploy
# Point your web server to the project root (or public/ for production)
# Or use Docker (coming soon)
```

## Environment Variables

See `.env.example` for complete list:

- `ANTHROPIC_API_KEY`, `GEMINI_API_KEY*` — AI evaluation
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` — Staff login
- `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASS` — Database
- `ADMIN_EMAILS`, `MANAGER_EMAIL` — Role elevation

## API Reference

All endpoints: `POST /api/?api=<action>`

Important actions:
- `whoami`, `start_session`, `generate_ticket`, `evaluate_ticket`
- `trainer_data`, `manager_data`, `live_ticket`
- `trainee_login`, `check_trainee_username`, `trainee_setup_password`
- `send_message`, `send_announcement`, `poll_inbox`

Full OpenAPI-style docs will be added in `/docs/API.md`.

## Deployment Notes

**Recommended Production Setup**
- Web root → `/public`
- HTTPS enforced
- Reverse proxy (Nginx)
- MySQL with proper indexing
- Regular backups of `evaluations` table

## License

Internal Tabby use only. All rights reserved.

---

*Refactored with professional standards for security, scalability, and long-term maintainability — May 2026*