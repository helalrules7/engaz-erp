# Build: the workspace with its dev dependencies, then four bundles (server, migrate, bootstrap-company, master-keys).
FROM node:26-bookworm-slim@sha256:0042e17d232a87a2cd485be1da7900fca4d10a4ad11b29e9285da1d2e54798c9 AS build
WORKDIR /repo
# Node 26 images ship without corepack; install the pnpm version pinned in package.json.
RUN npm install -g pnpm@12.23.0
COPY . .
RUN pnpm install --frozen-lockfile --filter "@engaz/api..." && pnpm --filter @engaz/api run bundle

# Run: plain Node with the bundles, the migrations and argon2 (the only native module). No dev dependencies, no tsx
# (M0 report: the old image was 1.33 GB).
FROM node:26-bookworm-slim@sha256:0042e17d232a87a2cd485be1da7900fca4d10a4ad11b29e9285da1d2e54798c9
ENV NODE_ENV=production
WORKDIR /app
RUN npm install --omit=dev --no-audit --no-fund --no-save argon2@0.45.2 && chown -R node:node /app
COPY --from=build --chown=node:node /repo/apps/api/dist ./dist
COPY --from=build --chown=node:node /repo/packages/db/migrations ./migrations
USER node
EXPOSE 3000
CMD ["node", "dist/server.mjs"]
