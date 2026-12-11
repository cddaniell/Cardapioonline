# Imagem do site para servidor próprio (Oracle Cloud). Ver docs/ORACLE.md.
FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm prune --omit=dev --no-audit --no-fund \
 && npm install --no-save --no-audit --no-fund tsx typescript

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000
COPY --from=build --chown=node:node /app /app
USER node
EXPOSE 3000
# Migrations (idempotentes e travadas), administradores e o site.
CMD ["sh", "-c", "npx tsx scripts/migrate.ts && npx tsx scripts/bootstrap-admins.ts && exec npx next start -p 3000"]
