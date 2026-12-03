# Acuity Institute Updates — Ghost CMS for acuity.institute/blog
# Official Ghost image with the branded "acuity" theme baked in. The theme is
# re-synced into the persistent content volume on every start, so a redeploy
# ships theme changes; posts, images and settings live in MySQL + the volume.
FROM ghost:6-alpine

ENV NODE_ENV=production \
    server__host=:: \
    server__port=2368 \
    security__staffDeviceVerification=false \
    privacy__useUpdateCheck=false \
    privacy__useRpcPing=false \
    privacy__useGravatar=false \
    logging__transports='["stdout"]'

COPY --chown=node:node themes/acuity /opt/acuity-theme/acuity
COPY acuity-entrypoint.sh /usr/local/bin/acuity-entrypoint.sh
RUN chmod 0755 /usr/local/bin/acuity-entrypoint.sh

EXPOSE 2368
ENTRYPOINT ["acuity-entrypoint.sh"]
CMD ["node", "current/index.js"]
