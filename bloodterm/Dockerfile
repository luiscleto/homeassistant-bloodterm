FROM ghcr.io/home-assistant/base:3.24-2026.11.1@sha256:5021aac8a4b7f2a1397e23a9749dfe9f736463ffa471df6b200216c68d530fe6 AS build
RUN apk add --no-cache g++ make nodejs nodejs-dev npm python3
WORKDIR /usr/share/bloodterm
COPY app/package.json app/package-lock.json ./
# node-pty is compiled here, for Node as Alpine has it.
RUN npm ci --omit=dev --no-audit --no-fund --nodedir=/usr --build-from-source \
    && cd node_modules/node-pty && rm -rf prebuilds third_party deps src ../node-addon-api \
    && find build -type f ! -name '*.node' -delete && find build -type d -empty -delete

FROM ghcr.io/home-assistant/base:3.24-2026.11.1@sha256:5021aac8a4b7f2a1397e23a9749dfe9f736463ffa471df6b200216c68d530fe6

RUN apk add --no-cache \
    bash-completion coreutils git htop iputils less mosquitto-clients mtr nano nano-syntax ncdu nodejs \
    openssh-client-default rsync sqlite tmux tree unzip vim wget zip

# Home Assistant's own command, ha
ARG CLI_VERSION=6.2.0
ARG TARGETARCH
RUN case "${TARGETARCH}" in \
        amd64) name=ha_amd64 sum=ab21ef90a4f3b1f3425a81f10555b87cb94aa6ddc00651924af02f82dd0898a6 ;; \
        arm64) name=ha_aarch64 sum=3ab09aeb4d11b359759ce298133de509eeba7e8a02193256652c3e1d6934480f ;; \
        *) echo "Unknown TARGETARCH: ${TARGETARCH}"; exit 1 ;; \
    esac \
    && curl -fsSLo /usr/bin/ha "https://github.com/home-assistant/cli/releases/download/${CLI_VERSION}/${name}" \
    && echo "${sum}  /usr/bin/ha" | sha256sum -c - \
    && chmod 755 /usr/bin/ha \
    && ha completion bash > /usr/share/bash-completion/completions/ha

COPY rootfs /
COPY app /usr/share/bloodterm
COPY --from=build /usr/share/bloodterm/node_modules /usr/share/bloodterm/node_modules

LABEL \
    org.opencontainers.image.title="bloodterm for Home Assistant" \
    org.opencontainers.image.description="A terminal in Home Assistant's sidebar, made for phones" \
    org.opencontainers.image.source="https://github.com/luiscleto/homeassistant-bloodterm" \
    org.opencontainers.image.licenses="MIT"
