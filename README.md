# FocusFlow v2 — Setup Guide

## Quick Start (2 minutes)

### Step 1 — Copy files to XAMPP

Paste the entire `focusflow-v2/` folder into your XAMPP `htdocs`:

| OS      | Path                                          |
|---------|-----------------------------------------------|
| Windows | `C:\xampp\htdocs\focusflow\`                  |
| Linux   | `/opt/lampp/htdocs/focusflow/`                |
| Mac     | `/Applications/XAMPP/htdocs/focusflow/`       |

Your folder structure should look like:
```
htdocs/
  focusflow/
    index.html
    style.css
    script.js
    api/
      config.php
      auth.php
      tasks.php
      notes.php
    database/
      focusflow.sql
```

---

### Step 2 — Import the database

1. Open **XAMPP Control Panel**
2. Start **Apache** and **MySQL**
3. Open `http://localhost/phpmyadmin`
4. Click **Import** tab
5. Choose `database/focusflow.sql`
6. Click **Go**

> This creates the `focusflow` database with all tables and a demo user.

---

### Step 3 — Open the app

Visit: **`http://localhost/focusflow/`**

**Demo login:** username `demo` / password `demo1234`

---

## Connection Status

The app shows a connection indicator (bottom-center):
- 🟢 **Green** — Connected to MySQL via XAMPP
- 🔴 **Red** — XAMPP offline, using localStorage fallback (all features still work!)

> The app works fully offline with localStorage. When you start XAMPP, it automatically uses MySQL.

---

## Database Tables

| Table          | Purpose                              |
|----------------|--------------------------------------|
| `users`        | Login accounts with avatar & prefs   |
| `tasks`        | All tasks with category/priority/due  |
| `subtasks`     | Checklist items per task              |
| `notes`        | Notes/comments per task              |
| `activity_log` | Streak & heatmap tracking            |

---

## New Features in v2

- ✅ **User Auth** — Register/Login with session management
- ✅ **MySQL backend** — All data stored in XAMPP database
- ✅ **Subtasks** — Add checklist items inside each task
- ✅ **Task Notes** — Add notes/comments to any task
- ✅ **Detail Drawer** — Slide-in panel for full task details
- ✅ **Activity Heatmap** — 30-day completion heat grid
- ✅ **Streak tracking** — Consecutive day counter
- ✅ **Category summary cards** — Clickable progress cards on dashboard
- ✅ **Overdue filter** — See all overdue tasks at a glance
- ✅ **Toast notifications** — Live feedback for all actions
- ✅ **localStorage fallback** — Works without XAMPP running
- ✅ **Dark mode** — Synced to user preferences in DB

---

## Customising the DB Connection

Edit `api/config.php` to change DB credentials:

```php
define('DB_HOST', 'localhost');
define('DB_USER', 'root');   // your MySQL username
define('DB_PASS', '');       // your MySQL password (blank by default)
define('DB_NAME', 'focusflow');
```
