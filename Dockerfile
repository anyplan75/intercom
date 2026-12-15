# 스마트인터컴 시그널링 서버
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
COPY types/package.json ./types/
COPY server/package.json ./server/
RUN npm install --workspace=@intercom/types --workspace=@intercom/server

FROM node:22-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/types/node_modules ./types/node_modules
COPY --from=deps /app/server/node_modules ./server/node_modules
COPY package.json tsconfig.base.json ./
COPY types ./types
COPY server ./server
RUN npm run build -w @intercom/types && npm run build -w @intercom/server \
  && find server/dist types/dist -name '*.map' -delete 2>/dev/null || true

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3100
COPY package.json ./
COPY --from=build /app/types ./types
COPY --from=build /app/server ./server
COPY --from=deps /app/node_modules ./node_modules
# 배포 이미지에 소스맵 남기지 않음
RUN find . -name '*.map' -delete 2>/dev/null || true
EXPOSE 3100
WORKDIR /app/server
CMD ["node", "dist/index.js"]
