FROM node:24-bookworm-slim AS build

WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/package.json
COPY client/package.json client/package.json
RUN npm ci
COPY server server
RUN npm run build --workspace server

FROM node:24-bookworm-slim
ENV NODE_ENV=production PORT=5000
WORKDIR /app

COPY package.json package-lock.json ./
COPY server/package.json server/package.json
COPY client/package.json client/package.json
RUN npm ci --omit=dev --ignore-scripts --workspace server --include-workspace-root=false \
    && npm cache clean --force
COPY --from=build /app/server/dist ./server/dist
COPY server/certs ./server/certs
RUN mkdir -p /app/server/uploads && chown -R node:node /app/server

USER node
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:5000/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "server/dist/index.js"]
