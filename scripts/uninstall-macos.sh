#!/usr/bin/env bash
set -euo pipefail

script_dir=$(cd -- "$(dirname -- "$0")" && pwd -P)
source "$script_dir/host-unix.sh"

if (( $# > 1 )); then
  die 'Usage: bash scripts/uninstall-macos.sh [legacy-user-data-dir]'
fi

app_support="$HOME/Library/Application Support"
install_dir="$app_support/tcp-mqtt"
use_host_binary Darwin arm64 macos-arm64

system_keychain=/Library/Keychains/System.keychain
login_keychain="$HOME/Library/Keychains/login.keychain-db"
legacy_profile=${1:-"$script_dir/../extension/.wxt/chrome-data"}
[[ "$legacy_profile" == /* ]] || legacy_profile="$PWD/$legacy_profile"

status 'Finding the installed localhost TLS certificates.'
"$bundled_host" --archive-install-certificate "$installed_host"
for certificate in "$install_dir"/certificates/*.pem; do
  [[ -f "$certificate" ]] || continue
  name=${certificate##*/}
  [[ $name =~ ^[0-9a-f]{64}\.pem$ ]] || continue
  fingerprint=${name%.pem}

  status 'Removing trust for the localhost TLS certificate from the System keychain. sudo may ask for your macOS login password to authorize this change.'
  if ! result=$(sudo env LC_ALL=C /usr/bin/security remove-trusted-cert -d "$certificate" 2>&1); then
    case $result in
      *'No Trust Settings were found'* | *'The specified item could not be found in the keychain.'*) ;;
      *) die "$result" ;;
    esac
  fi
  system_certs=$(/usr/bin/security find-certificate -a -Z "$system_keychain")
  if grep -Fqix "SHA-256 hash: $fingerprint" <<< "$system_certs"; then
    sudo /usr/bin/security delete-certificate -Z "$fingerprint" "$system_keychain"
  fi
  if [[ -f "$login_keychain" ]]; then
    login_certs=$(/usr/bin/security find-certificate -a -Z "$login_keychain")
    if grep -Fqix "SHA-256 hash: $fingerprint" <<< "$login_certs"; then
      status 'Removing the localhost TLS certificate from the login keychain. macOS may ask you to unlock the keychain.'
      /usr/bin/security delete-certificate -t -Z "$fingerprint" "$login_keychain"
    fi
  fi
done

status 'Removing the browser native messaging registrations.'
"$bundled_host" --remove-native-manifests "$installed_host" \
  "$app_support/Google/Chrome/NativeMessagingHosts/$manifest_name" \
  "$app_support/Google/ChromeForTesting/NativeMessagingHosts/$manifest_name" \
  "$app_support/Chromium/NativeMessagingHosts/$manifest_name" \
  "$legacy_profile/NativeMessagingHosts/$manifest_name"
remove_host_files
printf 'tcp-mqtt removed from macOS. Restart the browser.\n'
