#!/usr/bin/env bash

manifest_name=com.tcp_mqtt.host.json

status() {
  printf '[tcp-mqtt] %s\n' "$1" >&2
}

die() {
  printf '%s\n' "$*" >&2
  exit 1
}

use_host_binary() {
  local platform=$1 architecture=$2 binary_suffix=$3
  [[ $(uname -s) == "$platform" && $(uname -m) == "$architecture" ]] ||
    die "Run this script on $platform $architecture."
  [[ $(id -u) != 0 ]] || die 'Run this script as your browser user. It uses sudo for system trust.'

  bundled_host="$script_dir/../host/tcp-mqtt-host-$binary_suffix"
  [[ -x "$bundled_host" ]] || die "Host binary missing or not executable: $bundled_host"
  installed_host="$install_dir/tcp-mqtt-host"
}

validate_extension_id() {
  [[ $1 =~ ^[a-p]{32}$ ]] || die 'Supply the 32-letter extension ID from chrome://extensions.'
}

prepare_host_install() {
  local staged_host certificate_name
  status "Installing the native host at $installed_host."
  umask 077
  mkdir -p -- "$install_dir"
  staged_host=$(mktemp "$install_dir/.tcp-mqtt-host.XXXXXXXX")
  if ! install -m 755 -- "$bundled_host" "$staged_host" || ! mv -f -- "$staged_host" "$installed_host"; then
    rm -f -- "$staged_host"
    die "Could not install $installed_host."
  fi

  status 'Preparing the localhost TLS certificate.'
  certificate_name=$("$installed_host" --prepare-install-certificate)
  public_certificate="$install_dir/certificates/$certificate_name"
}

remove_host_files() {
  status "Removing native host files from $install_dir."
  rm -f -- "$installed_host" "$install_dir/localhost-tls.pem"
  local certificate
  for certificate in "$install_dir"/certificates/*.pem; do
    [[ -f "$certificate" ]] || continue
    [[ ${certificate##*/} =~ ^[0-9a-f]{64}\.pem$ ]] || continue
    rm -f -- "$certificate"
  done
  rmdir -- "$install_dir/registrations" "$install_dir/certificates" "$install_dir" 2>/dev/null || true
}

use_linux_trust_store() {
  go_certificates_dir=''
  if command -v update-ca-trust >/dev/null && [[ -d /etc/pki/ca-trust/source/anchors ]]; then
    system_anchors=/etc/pki/ca-trust/source/anchors
    # The generated CA bundle can omit leaf certificates. Go also reads this system directory.
    go_certificates_dir=/etc/pki/tls/certs
    refresh_trust=(update-ca-trust extract)
    refresh_removed_trust=(update-ca-trust extract)
  elif command -v update-ca-certificates >/dev/null && [[ -d /usr/local/share/ca-certificates ]]; then
    system_anchors=/usr/local/share/ca-certificates
    refresh_trust=(update-ca-certificates)
    refresh_removed_trust=(update-ca-certificates --fresh)
  else
    die 'This Linux system has no supported certificate store. Install the distribution ca-certificates tools.'
  fi
}

require_nss_tools() {
  command -v certutil >/dev/null ||
    die 'Install certutil (libnss3-tools on Debian/Ubuntu, nss-tools on Fedora/RHEL).'
}
