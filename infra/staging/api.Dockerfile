FROM node:26-bookworm-slim
WORKDIR /repo
# Node 26 images ship without corepack; install the pnpm version pinned in package.json.
RUN npm install -g pnpm@12.23.0 && chown node:node /repo
COPY --chown=node:node . .
USER node
RUN pnpm install --frozen-lockfile --filter "@engaz/api..."
WORKDIR /repo/apps/api
CMD ["pnpm", "exec", "tsx", "src/server.ts"]
