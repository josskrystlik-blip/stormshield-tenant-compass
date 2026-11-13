# On-prem image: expects a Node build (.output from NITRO_PRESET=node-server).
# Secrets are injected at runtime (deploy/runtime.env.example), never baked in.
FROM node:22-alpine
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0
WORKDIR /app
COPY .output ./.output
USER node
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
