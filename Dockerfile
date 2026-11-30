# Dhokha Roko is a zero-build static app, so a tiny web server is all it needs.
FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY . /usr/share/nginx/html

EXPOSE 3000
