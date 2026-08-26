# Vernier — production image.
# Build compiles the app; the runtime stage carries the built app.

FROM node:22-slim AS build
WORKDIR /app
ENV NODE_ENV=development
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
# Bake the OCR language model into the image at build time (network egress
# available here) instead of leaving the first production OCR request to
# fetch it from a CDN — see scripts/warm-ocr-cache.ts for why.
RUN npx tsx scripts/warm-ocr-cache.ts

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
COPY --from=build /app ./
EXPOSE 3000
# Provide NEXT_PUBLIC_SUPABASE_URL/NEXT_PUBLIC_SUPABASE_ANON_KEY/
# SUPABASE_SERVICE_ROLE_KEY + AUTH_SECRET at runtime — schema/RPC migrations
# live in supabase/migrations/, applied via the Supabase SQL Editor.
CMD ["npm", "run", "start"]
