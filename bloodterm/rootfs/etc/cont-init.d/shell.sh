#!/usr/bin/with-contenv bashio
# shellcheck shell=bash
# What a person sets up in the shell stays in /data over updates.
for name in .bash_history .bashrc_own; do
    touch "/data/${name}"
    chmod 600 "/data/${name}"
done
touch /data/.gitconfig
mkdir -p /data/.ssh
chmod 700 /data/.ssh
ln -sfn /data/.ssh /root/.ssh
ln -sfn /data/.gitconfig /root/.gitconfig

# The ha command finds Home Assistant with these.
(
    umask 077
    {
        if [[ -n "${SUPERVISOR_SOCKET:-}" ]]; then printf 'export SUPERVISOR_SOCKET=%q\n' "${SUPERVISOR_SOCKET}"; fi
        if [[ -n "${SUPERVISOR_TOKEN:-}" ]]; then printf 'export SUPERVISOR_TOKEN=%q\n' "${SUPERVISOR_TOKEN}"; fi
    } > /run/supervisor.sh
)

ln -sfn /homeassistant /config

if bashio::config.has_value 'packages'; then
    mapfile -t packages < <(bashio::config 'packages')
    bashio::log.info "Installing ${packages[*]}"
    # All or none, so one with a wrong name would keep out the others.
    apk add --no-cache "${packages[@]}" || for name in "${packages[@]}"; do
        apk add --no-cache "${name}" || bashio::log.error "Could not install ${name}"
    done
fi

# Not into the log, as a command may hold a password. Nothing to read, or a command could eat those after it.
number=0
while IFS= read -r -d '' command; do
    number=$((number + 1))
    bashio::log.info "Running startup command ${number}"
    # bash would quote a line that it can't read.
    if ! bash -n -c "${command}" 2> /dev/null; then
        bashio::log.error "Startup command ${number} is not valid: check its quotes and brackets"
        continue
    fi
    bash -c "${command}" < /dev/null || bashio::log.error "Startup command ${number} failed"
done < <(jq --raw-output0 '.init_commands[]?' /data/options.json)
