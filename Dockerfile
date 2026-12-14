# syntax=docker/dockerfile:1

# --- 1. Build do frontend (Vite) ---
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
# --legacy-peer-deps: há conflito de peer dependencies entre plugins do Vite.
RUN npm ci --legacy-peer-deps --no-fund --no-audit
COPY . .
RUN npm run build
# O código usa sintaxe TypeScript que o Node não executa direto; compila o servidor para JS.
RUN npx esbuild server.ts --bundle --platform=node --format=esm --packages=external --outfile=build/server.js

# --- 2. Imagem final: servidor + dist ---
FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    CANTINATECH_DB_PATH=/data/cantinatech.db
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --legacy-peer-deps --no-fund --no-audit && npm cache clean --force
COPY --from=build /app/build/server.js ./server.js
COPY --from=build /app/dist ./dist

# O banco SQLite fica em /data (volume), gravável pelo usuário sem privilégios.
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["node", "server.js"]
