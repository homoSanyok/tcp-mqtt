#!/usr/bin/env bash
set -euo pipefail

script_dir=$(cd -- "$(dirname -- "$0")" && pwd -P)
source "$script_dir/host-unix.sh"

(( $# == 0 )) || die 'Usage: bash scripts/uninstall-linux.sh'
install_dir="${XDG_DATA_HOME:-"$HOME/.local/share"}/tcp-mqtt"
use_host_binary Linux x86_64 linux-amd64

status 'Finding the installed localhost TLS certificates.'
"$bundled_host" --archive-install-certificate "$installed_host"
refresh_system=false
for certificate in "$install_dir"/certificates/*.pem; do
  [[ -f "$certificate" ]] || continue
  name=${certificate##*/}
  [[ $name =~ ^[0-9a-f]{64}\.pem$ ]] || continue
  fingerprint=${name%.pem}

  if ! $refresh_system; then
    use_linux_trust_store
    refresh_system=true
  fi
  for nss_db in "$HOME/.pki/nssdb" "$HOME/.local/share/pki/nssdb"; do
    [[ -f "$nss_db/cert9.db" ]] || continue
    require_nss_tools
    certutil -L -d "sql:$nss_db" >/dev/null
    nickname="tcp-mqtt localhost $fingerprint"
    if certutil -L -d "sql:$nss_db" -n "$nickname" >/dev/null 2>&1; then
      status "Removing the localhost TLS certificate from the browser's NSS database at $nss_db. If certutil asks for a password, enter the password for this NSS database."
      certutil -D -d "sql:$nss_db" -n "$nickname"
    fi
  done
  anchor_name="tcp-mqtt-localhost-$fingerprint.crt"
  status 'Removing the localhost TLS certificate from the system trust store. sudo may ask for your password to authorize this change.'
  if [[ -n "$go_certificates_dir" ]]; then
    sudo rm -f -- "$go_certificates_dir/$anchor_name"
  fi
  sudo rm -f -- "$system_anchors/$anchor_name"
done
if $refresh_system; then
  status 'Refreshing the system trust store.'
  sudo "${refresh_removed_trust[@]}"
fi

status 'Removing the browser native messaging registrations.'
"$bundled_host" --remove-native-manifests "$installed_host"
remove_host_files
printf 'tcp-mqtt removed from Linux. Restart the browser.\n'
