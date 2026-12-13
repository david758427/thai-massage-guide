error: could not lock config file .git/config: Operation not permitted
fatal: could not set 'remote.origin.url' to 'https://github.com/david758427/thai-massage-guide.git'
# Local development

This build uses Beagle identity for customer and merchant access. Guests can browse without signing in. A Beagle identity starts with the customer role; registering a shop adds the merchant role to that same identity.

## Start

Requirements: Node.js 20 or later.

```sh
npm install
npm run dev
```

Open `http://localhost:3000`. Sign in with either the installed Beagle app (`127.0.0.1:8766`) or the Beagle web app. The local server verifies the signed assertion and keeps the session and role records under `data/`.

The exact development origin is `http://localhost:3000`. If you change the port or hostname, set `ORIGIN` to the exact URL shown in the browser. Do not open `index.html` as a `file://` URL; Beagle authentication requires the local server.

`data/` contains local Beagle account/session state and merchant role assignments. It is excluded from version control.
