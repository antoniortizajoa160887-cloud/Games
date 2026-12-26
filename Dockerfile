# The web version on the server (Coolify): the finished game in dist/, served by nginx. See DEPLOY.md.
# The Android APK is not built here, GitHub Actions does that.

# ---- web build ----
FROM node:22-alpine AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# ---- server ----
FROM nginx:1.27-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=web /app/dist /usr/share/nginx/html
EXPOSE 80
