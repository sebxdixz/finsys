FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

COPY db ./db
COPY public ./public
COPY src ./src

ENV NODE_ENV=production
EXPOSE 3000

USER node
CMD ["npm", "start"]
