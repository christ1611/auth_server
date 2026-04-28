# Stage 1: Build auth-web React frontend
FROM docker.io/library/node:20-bullseye AS auth-web-builder

WORKDIR /app
COPY auth-web/package.json ./
RUN npm install
COPY auth-web/ ./
RUN npm run build

# Stage 2: Auth service runtime
FROM docker.io/library/node:20-bullseye

WORKDIR /app
COPY auth-service/package.json ./
RUN npm install --omit=dev
COPY auth-service/ ./

# Embed built React app into auth-service public dir
COPY --from=auth-web-builder /app/dist/ ./public/

EXPOSE 5801
CMD ["node", "src/server.js"]