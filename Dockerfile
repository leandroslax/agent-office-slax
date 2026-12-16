FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ENV VITE_OFFICE_DEFAULT=1
RUN npm run build

FROM build AS verify
RUN npm run lint && npm run typecheck && npm test

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/dist-server ./dist-server
COPY LICENSE ATTRIBUTIONS.md ./
ENV NODE_ENV=production AGENT_OFFICE_HOME=/app/runtime
RUN mkdir -p /workspace && chown node:node /workspace
USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:14521/api/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node", "dist-server/server.mjs", "--host", "127.0.0.1", "--port", "14521"]
