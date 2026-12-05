# =============================================================================
# Stage 1: Build de producción Angular 21 + PWA (ngsw)
# =============================================================================
FROM node:22-alpine AS builder

WORKDIR /app

# Instalar dependencias con lockfile determinista (aprovecha caché de capas)
COPY package.json package-lock.json ./
RUN npm ci

# Copiar código fuente y compilar en modo producción (genera ngsw.json y ngsw-worker.js)
COPY . .
RUN npx ng build --configuration production

# =============================================================================
# Stage 2: Servidor web estático Nginx (ligero, listo para PWA)
# =============================================================================
FROM nginx:1.27-alpine AS runtime

# Configuración SPA + cabeceras PWA + inyección runtime de variables de entorno
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY docker/40-env-config.sh /docker-entrypoint.d/40-env-config.sh
RUN chmod +x /docker-entrypoint.d/40-env-config.sh

# Copiar artefactos compilados desde el builder
# IMPORTANTE: @angular/build:application genera la salida en dist/<proyecto>/browser
COPY --from=builder /app/dist/bibliotk-frontend/browser /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:80/manifest.webmanifest > /dev/null || exit 1

CMD ["nginx", "-g", "daemon off;"]
