FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY server/ ./server/
ENV CW_HOST=0.0.0.0 PORT=8080 CW_API_ORIGIN=http://api:8080
USER node
EXPOSE 8080
CMD ["node", "server/web.mjs"]
