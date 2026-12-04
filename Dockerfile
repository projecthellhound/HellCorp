# syntax=docker/dockerfile:1
# One file, several targets. Every target is built from the SAME annotation-stripped copy of the source
# (stage "clean"), so what a learner can read through LFI/RCE/Git exposure never includes author notes.

FROM node:20-slim AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --omit=dev --legacy-peer-deps --no-audit --no-fund

FROM node:20-slim AS clean
WORKDIR /build
COPY tools ./tools
RUN cd tools && npm install --omit=dev --no-audit --no-fund
COPY server ./src/server
COPY public ./src/public
COPY db ./src/db
COPY nginx ./src/nginx
COPY mock-services ./src/mock-services
RUN node tools/strip-annotations.js /build/src      # fails the build if any annotation survives

# ---- vulnerable lab application ----
FROM node:20-slim AS app
ENV NODE_ENV=development
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY --from=clean /build/src/server ./server
COPY --from=clean /build/src/public ./public
COPY robots.txt ./robots.txt
COPY lab ./lab
RUN mkdir -p logs uploads && chown -R node:node logs uploads
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=40s --retries=10 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/app.js"]

# ---- database with stripped schema/seed ----
FROM mysql:8 AS mysql
COPY --from=clean /build/src/db/schema.sql /docker-entrypoint-initdb.d/01-schema.sql
COPY --from=clean /build/src/db/seed.sql   /docker-entrypoint-initdb.d/02-seed.sql

# ---- reverse proxy ----
FROM nginx:alpine AS nginx
COPY --from=clean /build/src/nginx/nginx.conf /etc/nginx/nginx.conf

# ---- cloud mocks (SSRF targets) ----
FROM node:20-alpine AS mock-metadata
WORKDIR /app
RUN npm init -y >/dev/null && npm install express@4 --no-audit --no-fund
COPY --from=clean /build/src/mock-services/metadata-server.js ./
USER node
EXPOSE 8169
CMD ["node", "metadata-server.js"]

FROM node:20-alpine AS mock-s3
WORKDIR /app
RUN npm init -y >/dev/null && npm install express@4 --no-audit --no-fund
COPY --from=clean /build/src/mock-services/s3-server.js ./
USER node
EXPOSE 9000
CMD ["node", "s3-server.js"]

# ---- triage service: sees the same clean source the learner's lab runs, never the lab's secrets ----
FROM node:20-slim AS triager
WORKDIR /triager
COPY triager/package.json triager/package-lock.json* ./
RUN npm install --omit=dev --no-audit --no-fund
COPY triager/ ./
COPY --from=clean /build/src /target
RUN mkdir -p data && chown -R node:node /triager
USER node
EXPOSE 4000
CMD ["node", "server.js"]
