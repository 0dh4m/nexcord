# NexCord production image.
# Single origin: Express + Socket.IO serve the built client and the realtime API.

FROM node:22-alpine AS build
WORKDIR /app

# Install every dependency needed by Vite's production build.
COPY package.json package-lock.json ./
RUN npm ci --include=dev

# The client must talk to Socket.IO in production.
ENV VITE_REALTIME=socket
COPY . .
RUN npm run build

FROM node:22-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3001

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY index.js ./
COPY server ./server
COPY --from=build /app/dist ./dist

EXPOSE 3001
CMD ["node", "server/index.js"]
