# Bones voice relay. Build from the repository root:
#   docker build -f server/Dockerfile -t bones-relay .
# The image holds no AWS keys. In App Runner the AWS SDK picks up the instance role by itself.

FROM node:22-slim AS build
WORKDIR /repo
COPY server/package.json server/package-lock.json server/
RUN cd server && npm ci --no-audit --no-fund
COPY server server
RUN cd server && npm run build

FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY --from=build /repo/server/dist ./dist
USER node
EXPOSE 8080
CMD ["node", "dist/index.js"]
