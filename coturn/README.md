# Self-hosted coturn

This project uses coturn as a fallback relay. Browsers try the STUN/direct path first; coturn is used only when a direct WebRTC path cannot be established.

## 1. DNS and firewall

Create an `A` record such as `turn.ajnavi.live` pointing to the TURN VPS. Allow:

- UDP/TCP `3478`
- TCP `5349`
- UDP/TCP `49152-65535`

Use a trusted TLS certificate for `turn.ajnavi.live`, for example from Let's Encrypt.

## 2. Install and configure coturn

On Ubuntu:

```bash
sudo apt update
sudo apt install coturn
sudo cp turnserver.conf.example /etc/turnserver.conf
sudo systemctl enable --now coturn
```

Set the same high-entropy value for `static-auth-secret` in coturn and `TURN_SECRET` in the NestJS environment. Do not commit that value.

## 3. Backend environment

```env
TURN_ENABLED=true
TURN_HOST=turn.ajnavi.live
TURN_PORT=3478
TURN_TLS_PORT=5349
TURN_SECRET=replace-with-a-long-random-secret
TURN_TTL_SECONDS=3600
STUN_URL=stun:stun.l.google.com:19302
```

The backend endpoint `GET /rtc/ice-servers` returns short-lived credentials. Only the generated ICE credentials are sent to the browser; `TURN_SECRET` stays server-side.
