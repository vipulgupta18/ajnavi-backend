# Render + Neon test deployment

This is a test deployment, not a public launch: existing authentication accepts
an email without proving ownership. Implement verified authentication before
inviting public users. Login notification emails do not verify identity.

1. In the NEW Neon project's SQL Editor, run `neon-init.sql`. It creates the
   three entity tables in one transaction. Do not run it against an existing
   database. Automatic schema synchronization stays disabled for DATABASE_URL.
2. In Render, connect this repository and create a Free Node web service, or
   import the root `render.yaml` as a Blueprint.
3. Build: `npm ci --include=dev && npm run build`; start: `npm start`;
   Node: 22; health check: `/health`.
4. Set DATABASE_URL privately using Neon's connection string. Set NODE_ENV to
   production and TURN_ENABLED to false. Render supplies PORT automatically.
5. Optional notifications: verify ajnavi.live with Resend, then privately set
   RESEND_API_KEY and MAIL_FROM (`Ajnavi <no-reply@ajnavi.live>`). SMTP is blocked
   on Render Free. Without an email provider, notifications are not delivered.
6. Check `/health` reports database=connected; do not rely on status=ok alone.
   Test with throwaway accounts until verified authentication is implemented.

Render Free sleeps when idle and can restart; in-memory chat matches are lost
on restart. TURN is deferred, so video connections can fail on some networks.
No new cloud resources are created by these local files alone.
