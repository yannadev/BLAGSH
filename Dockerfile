FROM node:24-alpine

WORKDIR /app

# Copy only application source and static assets (keeps local *.db and uploads out of the image)
COPY package.json server.mjs schema.sql index.html login.html signup.html ./
COPY admin ./admin
COPY client ./client
COPY assets ./assets

# Prepare persistent data directory for Railway Volume (/data)
# Note: Railway mounts persistent volumes owned by root, so running as default root
# prevents EACCES errors when SQLite writes /data/blagsh.db and /data/uploads.
RUN mkdir -p /data/uploads

ENV NODE_ENV=production
ENV PORT=3000
ENV DB_PATH=/data/blagsh.db
ENV UPLOADS_DIR=/data/uploads

EXPOSE 3000

CMD ["node", "server.mjs"]
