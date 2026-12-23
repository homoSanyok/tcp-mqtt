#!/usr/bin/env bash
set -euo pipefail

script_dir=$(cd -- "$(dirname -- "$0")" && pwd -P)
source "$script_dir/host-unix.sh"

if (( $# < 1 || $# > 3 )); then
  die 'Usage: bash scripts/install-macos.sh <extension-id> [chrome|chrome-for-testing|chromium] [user-data-dir]'
fi

extension_id=$1
validate_extension_id "$extension_id"
app_support="$HOME/Library/Application Support"
install_dir="$app_support/tcp-mqtt"
use_host_binary Darwin arm64 macos-arm64

case ${2:-chrome} in
  chrome) profile="$app_support/Google/Chrome" ;;
  chrome-for-testing) profile="$app_support/Google/ChromeForTesting" ;;
  chromium) profile="$app_support/Chromium" ;;
  *) die 'Choose chrome, chrome-for-testing, or chromium.' ;;
esac
profile=${3:-$profile}
manifest="$profile/NativeMessagingHosts/$manifest_name"

prepare_host_install
status 'Trusting the localhost TLS certificate in the System keychain. sudo may ask for your macOS login password to authorize this change.'
sudo /usr/bin/security add-trusted-cert -d -r trustRoot -p ssl \
  -k /Library/Keychains/System.keychain "$public_certificate"
status "Registering the native host at $manifest."
"$installed_host" --install-native-manifest "$extension_id" "$manifest"
printf 'tcp-mqtt installed for macOS. Restart the browser.\n'
