FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY agent ./agent
COPY tsconfig.json ./
# eve start serves the .output/ server produced by eve build.
RUN npm run build
ENV NODE_ENV=production PORT=8080 HOST=0.0.0.0
EXPOSE 8080
CMD ["npx", "eve", "start", "--host", "0.0.0.0", "--port", "8080"]
