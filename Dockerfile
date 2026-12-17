# Imagen base: Node.js 22 sobre Debian
FROM node:22-bookworm-slim

WORKDIR /app

# Instalar dependencias exactas de package-lock.json (capa reutilizable)
COPY package*.json ./
RUN npm ci --omit=dev

# Copiar el código del servicio
COPY . .

EXPOSE 3001

CMD ["node", "server.js"]
