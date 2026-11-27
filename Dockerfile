# --- build client ---
FROM node:22-alpine AS client
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci
COPY client ./
RUN npm run build

# --- build server ---
FROM node:22-alpine AS server
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci
COPY server ./
RUN npx prisma generate && npm run build

# --- runtime ---
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --omit=dev
COPY --from=server /app/server/prisma ./prisma
RUN npx prisma generate
COPY --from=server /app/server/dist ./dist
COPY --from=client /app/client/dist ./public
USER node
EXPOSE 4000
CMD ["node", "dist/src/index.js"]
