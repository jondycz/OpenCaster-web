FROM --platform=$BUILDPLATFORM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Shown in Settings as the core's version; the build has no git history to read it from
ARG OPENCASTER_VERSION
ENV OPENCASTER_VERSION=$OPENCASTER_VERSION
RUN npm run build

FROM nginx:stable-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
# Mount the media folder here; while it's empty, the app offers to open a zip instead
RUN mkdir -p /srv/media
