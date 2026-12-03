FROM node:24-alpine
WORKDIR /app
COPY client-gateway.js server.js public.js cache.js rpc.js feedQuery.js http-utils.js user-proxy.js legacy-auth.js snapshot-store.js media.js network.js package.json ./
EXPOSE 80
CMD ["node","server.js"]
