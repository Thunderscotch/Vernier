# Vernier — production image.
# Build compiles the app; the runtime stage carries the built app.

FROM node:22-slim AS build
WORKDIR /app
ENV NODE_ENV=development
COPY package*.json .npmrc ./
RUN npm ci --include=optional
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
# slim can omit the C++ runtime sharp's linux-x64 addon links against
RUN apt-get update && apt-get install -y --no-install-recommends libstdc++6 \
  && rm -rf /var/lib/apt/lists/*
COPY --from=build /app ./
EXPOSE 3000
# Provide SUPABASE_URL/SUPABASE_ANON_KEY/SUPABASE_SERVICE_ROLE_KEY +
# AUTH_SECRET at runtime — schema/RPC migrations live in supabase/migrations/,
# applied via the Supabase SQL Editor.
#
# CAVEAT (pre-existing, not introduced by the SUPABASE_URL/ANON_KEY rename):
# SUPABASE_URL/SUPABASE_ANON_KEY are inlined into the client bundle at BUILD
# time (next.config.ts's `env` block), but `RUN npm run build` above has no
# ARG/ENV for them — the build stage doesn't receive real values today, so
# the browser bundle built by this Dockerfile ships without them regardless
# of what's set at container runtime. Needs `ARG SUPABASE_URL`/`ARG
# SUPABASE_ANON_KEY` + `ENV` in the build stage (passed via `docker build
# --build-arg`) to actually work — not fixed here, flagging since it's
# exactly the kind of thing this rename makes newly relevant.
CMD ["npm", "run", "start"]
