FROM node:20-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/db/package.json packages/db/
COPY packages/auth/package.json packages/auth/
COPY packages/content-api/package.json packages/content-api/
RUN npm ci
COPY packages/shared/ packages/shared/
COPY packages/db/ packages/db/
COPY packages/auth/ packages/auth/
COPY packages/content-api/ packages/content-api/
RUN npm run build -w packages/shared && \
    npm run build -w packages/db && \
    npm run build -w packages/auth && \
    npm run build -w packages/content-api

FROM node:20-alpine
WORKDIR /app
COPY --from=builder /app/packages/shared/dist /app/packages/shared/dist
COPY --from=builder /app/packages/db/dist /app/packages/db/dist
COPY --from=builder /app/packages/auth/dist /app/packages/auth/dist
COPY --from=builder /app/packages/content-api/dist /app/packages/content-api/dist
COPY --from=builder /app/node_modules /app/node_modules
ENV NODE_ENV=production
EXPOSE 4000
CMD ["node", "packages/content-api/dist/index.js"]
