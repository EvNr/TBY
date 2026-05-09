# TBY Setup & Deployment Guide

**Professional Installation Instructions for Tabby CX Training Platform**

## 1. Prerequisites

- PHP 8.1 or higher
- MySQL 8.0+ (recommended) or SQLite for development
- Web server (Nginx or Apache)
- SSL certificate (required for production)

## 2. Environment Configuration

```bash
cp .env.example .env
```

Edit `.env` with your credentials:

```env
# Database
DB_HOST=localhost
DB_NAME=tabby_training
DB_USER=tabby_admin
DB_PASS=your_secure_password

# AI Providers
ANTHROPIC_API_KEY=sk-ant-...
GEMINI_API_KEY=AQ.Ab8R...

# Google OAuth (for trainers)
GOOGLE_CLIENT_ID=966684700646-...
GOOGLE_CLIENT_SECRET=GOCSPX-...

# Admin Access
ADMIN_EMAILS=admin@tabby.sa
MANAGER_EMAIL=manager@tabby.sa
```

## 3. Database Initialization

The platform automatically creates all required tables on first request (including `users`, `tickets`, `evaluations`, `batches`, `trainees`, `messages`).

No manual migration needed.

## 4. Web Server Configuration

**Recommended (Nginx):**

```nginx
server {
    listen 443 ssl;
    server_name training.tabby.sa;

    root /var/www/TBY;
    index index.php;

    location / {
        try_files $uri $uri/ /index.php?$query_string;
    }

    location ~ \.php$ {
        fastcgi_pass unix:/var/run/php/php8.2-fpm.sock;
        fastcgi_index index.php;
        include fastcgi_params;
    }
}
```

## 5. Security Checklist

- [ ] HTTPS enforced
- [ ] `.env` not publicly accessible
- [ ] Database user has minimal privileges
- [ ] Regular backups of `evaluations` table
- [ ] Session timeout set to 8 hours

## 6. Post-Deployment

1. Visit the site
2. Use Google login for the first admin/trainer account
3. Create trainee batches from the dashboard

---

*Maintained by Tabby CX Training Team — 2026*