# Next.js standalone for portal.test.hyperme.sh (App Service WEBSITES_PORT=8080).
# Existing /dashboard/hypermesh desk. Not a second dashboard.
# NEXT_PUBLIC_* is inlined at `next build`. AUTH_* is runtime on App Service.
FROM node:24-alpine AS base

FROM base AS deps
WORKDIR /app
RUN apk add --no-cache libc6-compat
COPY package.json package-lock.json ./
RUN npm ci

FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ARG NEXT_PUBLIC_CPEDGE_URL=https://api.test.hyperme.sh
ARG NEXT_PUBLIC_KEYCLOAK_ISSUER=https://auth.test.hyperme.sh/realms/controlplane
ARG NEXT_PUBLIC_HYPERMESH_MODEL_UPLOAD_ORIGIN=https://uploads.hyperme.sh
ENV NEXT_PUBLIC_HYPERMESH_MODEL_UPLOAD_ORIGIN=$NEXT_PUBLIC_HYPERMESH_MODEL_UPLOAD_ORIGIN
ENV NEXT_PUBLIC_CPEDGE_URL=$NEXT_PUBLIC_CPEDGE_URL
ENV NEXT_PUBLIC_KEYCLOAK_ISSUER=$NEXT_PUBLIC_KEYCLOAK_ISSUER
ENV NEXT_TELEMETRY_DISABLED=1
# Auth.js reads AUTH_SECRET during `next build`. Runtime secret is App Service KV.
ENV AUTH_SECRET=build-placeholder-not-used-at-runtime
ENV AUTH_TRUST_HOST=true
RUN npm run build

FROM base AS runner
WORKDIR /app
RUN apk add --no-cache libc6-compat
ENV NODE_ENV=production
ENV PORT=8080
ENV HOSTNAME=0.0.0.0
ENV NEXT_TELEMETRY_DISABLED=1

RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 8080
CMD ["node", "server.js"]
