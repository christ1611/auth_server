# Stage 1: Build auth-web React frontend
FROM docker.io/library/node:20-bullseye AS auth-web-builder

WORKDIR /app/apps/auth-web
COPY apps/auth-web/ ./
RUN npm install
RUN npm run build

# Stage 2: Auth service runtime
FROM docker.io/library/node:20-bullseye

WORKDIR /app

# Copy monorepo root manifests + workspace manifests
COPY package*.json ./
COPY apps/backend/package*.json ./apps/backend/
COPY apps/web/package*.json ./apps/web/
COPY apps/auth-service/package*.json ./apps/auth-service/
COPY apps/auth-web/package*.json ./apps/auth-web/

RUN npm install --omit=dev

COPY . .

# Overwrite plain HTML test pages with the built React app
COPY --from=auth-web-builder /app/apps/auth-web/dist/ ./apps/auth-service/public/

EXPOSE 5801
CMD ["npm", "--workspace", "apps/auth-service", "run", "start"]
