# Next.js standalone; the deployment supplies its runtime origin.
# Existing /dashboard/hypermesh desk. Not a second dashboard.
# Public URLs and AUTH_* are read at runtime; the same image serves test and production.
FROM node:24-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5 AS base

FROM base AS deps
WORKDIR /app
RUN apk add --no-cache libc6-compat
COPY package.json package-lock.json ./
COPY vendor/pairing ./vendor/pairing
RUN npm ci

FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
ARG GIT_SHA
# Auth.js reads AUTH_SECRET during `next build`. Runtime secret is App Service KV.
ENV AUTH_SECRET=build-placeholder-not-used-at-runtime
ENV AUTH_TRUST_HOST=true
RUN npm run build && node scripts/dependency-notices.mjs . .next/standalone

FROM base AS runner
WORKDIR /app
RUN apk add --no-cache libc6-compat
ENV NODE_ENV=production
ENV PORT=8080
ENV HOSTNAME=0.0.0.0
ENV NEXT_TELEMETRY_DISABLED=1

RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 nextjs

COPY --from=builder /app/LICENSE /app/NOTICE ./
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 8080
CMD ["node", "server.js"]
