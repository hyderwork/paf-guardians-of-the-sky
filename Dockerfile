# Dedicated game server for Railway, Fly.io or any VPS.
FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY scripts scripts
COPY shared shared
COPY server server
COPY tsconfig.json ./
RUN npm run bake
ENV PORT=8787
EXPOSE 8787
CMD ["npx", "tsx", "server/standalone.ts"]
