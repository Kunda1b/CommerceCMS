FROM node:20-alpine AS base
FROM base AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --only-production

FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules /app/node_modules
COPY packages/admin-panel/ packages/admin-panel/
WORKDIR /app/packages/admin-panel
RUN npx next build

FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/packages/admin-panel/.next/standalone ./
COPY --from=builder /app/packages/admin-panel/.next/static ./.next/static
COPY --from=builder /app/packages/admin-panel/public ./public
EXPOSE 3000
ENV PORT=3000
CMD ["node", "server.js"]
