#!/usr/bin/env bash
set -euo pipefail

script_dir=$(cd -- "$(dirname -- "$0")" && pwd -P)
source "$script_dir/host-unix.sh"

if (( $# < 1 || $# > 3 )); then
  die 'Usage: bash scripts/install-linux.sh <extension-id> [chrome|chrome-for-testing|chromium] [user-data-dir]'
fi

extension_id=$1
validate_extension_id "$extension_id"
install_dir="${XDG_DATA_HOME:-"$HOME/.local/share"}/tcp-mqtt"
use_host_binary Linux x86_64 linux-amd64
require_nss_tools
use_linux_trust_store

config_home=${XDG_CONFIG_HOME:-"$HOME/.config"}
chrome_config_home=${CHROME_CONFIG_HOME:-$config_home}
case ${2:-chrome} in
  chrome) profile="$chrome_config_home/google-chrome" ;;
  chrome-for-testing) profile="$chrome_config_home/google-chrome-for-testing" ;;
  chromium) profile="$config_home/chromium" ;;
  *) die 'Choose chrome, chrome-for-testing, or chromium.' ;;
esac
profile=${3:-$profile}
manifest="$profile/NativeMessagingHosts/$manifest_name"

prepare_host_install
name=${public_certificate##*/}
fingerprint=${name%.pem}
legacy_nss_db="$HOME/.pki/nssdb"
current_nss_db="$HOME/.local/share/pki/nssdb"
nss_db=$legacy_nss_db
if [[ ! -f "$legacy_nss_db/cert9.db" && -f "$current_nss_db/cert9.db" ]]; then
  nss_db=$current_nss_db
fi
status "Trusting the localhost TLS certificate in the browser's NSS database at $nss_db."
mkdir -p -- "$nss_db"
if [[ ! -f "$nss_db/cert9.db" ]]; then
  certutil -N --empty-password -d "sql:$nss_db"
else
  status 'If certutil asks for a password, enter the password for this NSS database.'
fi
nickname="tcp-mqtt localhost $fingerprint"
if certutil -L -d "sql:$nss_db" -n "$nickname" >/dev/null 2>&1; then
  certutil -M -d "sql:$nss_db" -n "$nickname" -t 'P,,'
else
  certutil -A -d "sql:$nss_db" -n "$nickname" -t 'P,,' -i "$public_certificate"
fi

anchor_name="tcp-mqtt-localhost-$fingerprint.crt"
status 'Trusting the localhost TLS certificate in the system trust store. sudo may ask for your password to authorize this change.'
sudo install -m 644 -- "$public_certificate" "$system_anchors/$anchor_name"
sudo "${refresh_trust[@]}"
if [[ -n "$go_certificates_dir" ]]; then
  sudo ln -sfn -- "$system_anchors/$anchor_name" "$go_certificates_dir/$anchor_name"
fi
status "Registering the native host at $manifest."
"$installed_host" --install-native-manifest "$extension_id" "$manifest"
printf 'tcp-mqtt installed for Linux. Restart the browser.\n'
