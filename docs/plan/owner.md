# Private owner setup

Run these commands from a trusted interactive terminal at the repository root after initial setup. For upgrades, preserve the existing application key, browser cookies, database and session store. Take a private, verified backup before migrating.

```sh
php artisan migrate
php artisan owner:create you@example.com --name="Studio Owner"
```

Enter and confirm a unique password privately when prompted. Use 12 or more characters and at most 72 bytes. Keep it in a password manager. No password is accepted as a shell argument. Duplicate email addresses are rejected after trimming and lowercasing. Every successful creation provisions one separate workspace with owner membership and a Malaysia brand using Malay and Asia/Kuala_Lumpur. There is no web signup or default credential.

Visit `/login` from the browser that held any previous drafts. Check the destination before importing. Five failed attempts per email and IP in a minute trigger a temporary block.

## Local reset

Verify the owner's identity before using shell access. With the default database session store, run

```sh
php artisan owner:reset you@example.com
```

The command replaces the password and remember token and deletes that user's database sessions. It preserves drafts, memberships and activation status. Sign in again on each device. Confirm a previously logged-in browser is redirected to sign-in when reloading a protected page. For database sessions keep the sessions table on the application connection. An unconfirmed legacy import belongs to its browser session, so complete it before resetting if the session is trusted.
