# Vernier — production image.
# node:22-slim ships the OpenSSL Prisma needs. Build compiles the app +
# generates the Prisma client; the runtime stage carries the built app.

FROM node:22-slim AS build
WORKDIR /app
ENV NODE_ENV=development
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
COPY --from=build /app ./
EXPOSE 3000
# Provide DATABASE_URL + AUTH_SECRET at runtime. Run db:push + db:seed once
# against the target database before first start.
CMD ["npm", "run", "start"]
