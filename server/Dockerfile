# Build from the repository root, since the server reuses the game's puzzle code:
#   docker build -f server/Dockerfile -t traintrack-server .
FROM node:22-alpine AS build
WORKDIR /app
COPY server/package.json server/package-lock.json server/
RUN cd server && npm ci
COPY src src
COPY server server
RUN cd server && npm run build && npm prune --omit=dev

FROM node:22-alpine
WORKDIR /app/server
ENV NODE_ENV=production \
    DATABASE_PATH=/data/traintrack.db \
    PORT=3000
COPY --from=build /app/server/package.json ./
COPY --from=build /app/server/node_modules node_modules
COPY --from=build /app/server/dist dist
VOLUME /data
EXPOSE 3000
USER node
CMD ["node", "--disable-warning=ExperimentalWarning", "dist/index.js"]
