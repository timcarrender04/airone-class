# Dev server. docker-compose mounts the source over /app and runs this stage.
# Coolify builds the Dockerfile with no target, so it still ships the final stage below.
FROM node:20-alpine AS dev
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
ENV PORT=3100 HOSTNAME=0.0.0.0 \
    NODE_OPTIONS=--require=./dev-cache.cjs
EXPOSE 3100
CMD ["npm", "run", "dev", "--", "--hostname", "0.0.0.0"]

# Aironé storefront. Next.js standalone server.
FROM node:20-alpine AS build
WORKDIR /app
# API_URL is where next.config.ts sends the /api/* rewrites. Next fixes rewrites at
# build time, so it must be a build variable in Coolify; without it they go to localhost.
# NEXT_PUBLIC_* values are baked into the bundle at build time too.
ARG API_URL
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
ENV API_URL=$API_URL \
    NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=$NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3100 HOSTNAME=0.0.0.0
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
USER node
EXPOSE 3100
CMD ["node", "server.js"]
