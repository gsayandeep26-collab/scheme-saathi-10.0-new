# Scheme Sathi – backend

This is the API only. **The website screens are not built yet**: they must follow the
existing Figma design, which could not be opened (Figma tool-call limit).

## Run it
    python -m venv .venv && . .venv/bin/activate     # Windows: .venv\Scripts\activate
    pip install -r requirements.txt
    cp .env.example .env                             # then set the two keys
    python manage.py seed
    python manage.py create-admin you@example.com "Your Name"
    python manage.py run                             # http://127.0.0.1:5000/api/health
    python -m pytest

OCR needs Tesseract installed, with `eng`, `hin` and `ben` language data.
`GET /api/document-types` reports which languages the server found.
**The build machine had no Bengali data, so Bengali OCR is untested. Hindi OCR accuracy was not tested either.**

## Deploy
Linux server with HTTPS in front (nginx or Caddy), `APP_ENV=production`, `SECRET_KEY` and `DOCUMENT_KEY` set:

    gunicorn -w 2 "app:create_app()"

- Serve the website and `/api` from the same origin (cookies; no CORS is enabled).
- Back up `storage/` and `DOCUMENT_KEY` separately. Losing the key loses every upload.
- Behind a proxy, add Werkzeug `ProxyFix`, or all visitors share one rate limit.
- Rate limits are per process. SQLite suits a pilot; move to PostgreSQL for heavy traffic.
- Free hosting with temporary disks will erase the database and uploads.
- Gunicorn and this deployment have not been tested.

## Keys and paid services
| Item | Needed? |
|---|---|
| `SECRET_KEY`, `DOCUMENT_KEY` | Yes in production, generate yourself |
| `LLM_API_KEY` | Optional, paid. Without it the chatbot quotes stored records |
| SMS / email / push | Not integrated. Notifications are dashboard only |

## API
All under `/api`. After login, send the returned `csrf` value as `X-CSRF-Token` on every change.

| Area | Endpoints |
|---|---|
| Account | POST `auth/register`, `auth/login`, `auth/logout`; GET `auth/me`; PATCH `auth/settings`; DELETE `auth/account` |
| Public | GET `schemes?q=&category=&lang=`, `schemes/{slug}`, `categories`, `profile-fields`, `media/{intro,captions-en,captions-hi,captions-bn}`; POST `eligibility/{slug}`, `chat` |
| Profile | GET/PUT/DELETE `profile`; GET `recommendations`, `my/eligibility` |
| Saved, checklist | GET `saved`; PUT/DELETE `saved/{slug}`; GET `schemes/{slug}/checklist` |
| Documents | GET `document-types`; GET/POST `documents`; PATCH/DELETE `documents/{id}`; GET `documents/{id}/file` |
| Reminders | GET/POST `reminders`; PATCH/DELETE `reminders/{id}`; GET `notifications` |
| Help | GET/DELETE `chat/history`; POST `rejection/diagnose`, `schemes/{slug}/reviews`, `reports` |
| Admin | `admin/schemes`, `admin/import`, `admin/categories`, `admin/reports`, `admin/reviews`, `admin/knowledge`, `admin/media/{name}`, `admin/stats`, `admin/audit` |

## Scheme data
Seven central schemes in `data/schemes.json`, each with its source link and check date (28 Dec 2026).
No state schemes yet. Before real users see them, a person should:
- re-check each record against its source; the rules are simplified, and documents and steps are summaries
  (not every one is taken from the source page);
- check the application links open;
- have Hindi and Bengali text reviewed by native speakers (marked `translation_reviewed: false`).
  Application steps and eligibility wording are English only.

No government API is connected. Update records through the admin API or a JSON/CSV import.
Automatic checks accept only `.gov.in`, `.nic.in` and PFRDA links.

## Not included yet
- All website screens: video player, forms, dashboards, admin pages, language selector, printable checklist.
- Voice input and read-aloud (browser features, belong to the screens).
- Uploading a rejection notice and having it read into the diagnosis automatically
  (a notice can be uploaded and its text previewed; diagnosis takes typed text).
- Recommendations and rejection help are rule-based, not a trained model.
- Password reset and email verification (need an email service).
- Your intro video (upload it with `PUT /api/admin/media/intro`, or copy to `storage/media/intro.mp4`).
