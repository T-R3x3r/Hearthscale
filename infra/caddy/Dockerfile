# syntax=docker/dockerfile:1
# Public router container. Tiny — just Caddy + our routing config.
FROM caddy:2-alpine
COPY Caddyfile /etc/caddy/Caddyfile
EXPOSE 80
