# The server runs the agent. Mount data/ for both the shared memories and
# Durable's private conversation database.

# --- build stage -------------------------------------------------------------
# Build on the host architecture: adapter-node emits portable JS, so there's no
# reason to run the build under QEMU when targeting arm64.
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
RUN corepack enable
WORKDIR /app

# Install exact deps first so this layer caches until the lockfile changes.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm build && pnpm prune --prod --ignore-scripts

# --- runtime stage -----------------------------------------------------------
FROM node:22-alpine
WORKDIR /app

COPY --chown=node:node package.json ./
COPY --chown=node:node --from=build /app/node_modules ./node_modules
COPY --chown=node:node --from=build /app/build ./build
COPY --chown=node:node --from=build /app/drizzle ./drizzle

# BuildKit creates the mount point as node without executing target-architecture binaries.
USER node
WORKDIR /app/data
WORKDIR /app

ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 MAX_USER_MESSAGES=10 MAX_MESSAGE_WORDS=2000
EXPOSE 3000
CMD ["node", "build"]
