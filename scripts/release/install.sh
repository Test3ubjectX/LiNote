#!/usr/bin/env bash
# Downloads one release package, verifies its SHA-256 checksum and then installs it
# with the system package manager. It never pipes a remote script into a shell, never
# deletes user data and never escalates privileges without saying so first.
set -euo pipefail

readonly SUPPORTED_ARCH="x86_64"
# Tauri names release assets after productName, so the files are LiNote-…/LiNote_…
readonly ASSET_PREFIX="LiNote"

usage() {
  cat <<'EOF'
Usage: install.sh --base-url URL --version VERSION [--install] [--dry-run]

  --base-url URL   Directory that holds the release assets, e.g.
                   https://github.com/OWNER/REPO/releases/latest/download
  --version V      Release to install, e.g. 0.1.0
  --install        Install after verification (asks before using sudo)
  --dry-run        Download and verify only; never install

Without --install the archive is verified and the exact install command is printed.
EOF
}

log() { printf '%s\n' "$*"; }
warn() { printf 'Warning: %s\n' "$*" >&2; }
fail() { printf 'Error: %s\n' "$*" >&2; exit 1; }

require_https() {
  case "$1" in
    https://?*) return 0 ;;
    *) return 1 ;;
  esac
}

detect_arch() { uname -m; }

# Maps the release machine architecture to the package architecture, or fails.
package_arch() {
  case "$1" in
    x86_64) printf 'x86_64' ;;
    *) return 1 ;;
  esac
}

debian_arch() {
  case "$1" in
    x86_64) printf 'amd64' ;;
    *) return 1 ;;
  esac
}

# Prints "fedora" or "debian" for supported families; fails otherwise. Takes the
# os-release path so the behaviour can be tested against fixtures.
detect_distro() {
  local file="${1:-/etc/os-release}" id=""
  [[ -r "$file" ]] || return 1
  id=$(
    # shellcheck disable=SC1090
    . "$file" >/dev/null 2>&1 || true
    printf '%s' "${ID:-}"
  )
  case "$id" in
    fedora) printf 'fedora' ;;
    debian | ubuntu) printf 'debian' ;;
    *) return 1 ;;
  esac
}

distro_label() {
  case "$1" in
    fedora) printf 'Fedora' ;;
    debian) printf 'Debian or Ubuntu' ;;
    *) printf 'unknown' ;;
  esac
}

asset_name() {
  local family="$1" version="$2" arch="$3"
  case "$family" in
    fedora) printf '%s-%s-1.%s.rpm\n' "$ASSET_PREFIX" "$version" "$arch" ;;
    debian) printf '%s_%s_%s.deb\n' "$ASSET_PREFIX" "$version" "$(debian_arch "$arch")" ;;
    *) return 1 ;;
  esac
}

install_command() {
  local family="$1" file="$2"
  case "$family" in
    fedora) printf 'sudo dnf install %s\n' "$file" ;;
    debian) printf 'sudo apt install %s\n' "$file" ;;
    *) return 1 ;;
  esac
}

# Verifies one file against its line in a SHA256SUMS manifest.
verify_checksum() {
  local file="$1" sums="$2" name="$3" expected actual
  expected=$(awk -v wanted="$name" '{ entry = $2; sub(/^\*/, "", entry); sub(/^\.\//, "", entry); if (entry == wanted) print $1 }' "$sums")
  if [[ -z "$expected" ]]; then
    fail "$name is not listed in the checksum manifest."
  fi
  actual=$(sha256sum "$file" | awk '{ print $1 }')
  if [[ "$expected" != "$actual" ]]; then
    fail "Checksum mismatch for $name: expected $expected, got $actual. The file was not installed."
  fi
  printf '%s\n' "$actual"
}

download() {
  local url="$1" target="$2"
  command -v curl >/dev/null 2>&1 || fail "curl is required to download the release."
  curl --fail --silent --show-error --location \
    --proto '=https' --tlsv1.2 \
    --output "$target" "$url" ||
    fail "Could not download $url"
}

main() {
  local base_url="" version="" install=0 dry_run=0
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --base-url) base_url="${2:-}"; shift 2 ;;
      --version) version="${2:-}"; shift 2 ;;
      --install) install=1; shift ;;
      --dry-run) dry_run=1; shift ;;
      --help | -h) usage; return 0 ;;
      *) usage >&2; fail "Unknown argument: $1" ;;
    esac
  done

  [[ -n "$base_url" ]] || { usage >&2; fail "--base-url is required."; }
  [[ -n "$version" ]] || { usage >&2; fail "--version is required."; }
  require_https "$base_url" || fail "The release address must use HTTPS: $base_url"
  base_url="${base_url%/}"

  local arch family package_file sums_file
  arch=$(detect_arch)
  package_arch "$arch" >/dev/null || fail "Unsupported architecture: $arch. LiNote releases target x86_64 only."
  family=$(detect_distro) || fail "Unsupported distribution. LiNote releases support Fedora, Debian and Ubuntu on x86_64."
  package_file=$(asset_name "$family" "$version" "$arch")
  sums_file="SHA256SUMS"

  # Keep the verified download so the printed install command still works after this
  # script exits, and so a failed install can be retried without downloading again.
  local workdir
  workdir="${XDG_CACHE_HOME:-$HOME/.cache}/linote/$version"
  mkdir -p "$workdir" || fail "Could not create $workdir"

  log "LiNote $version for $(distro_label "$family") ($arch)"
  log "Downloading checksum manifest…"
  download "$base_url/$sums_file" "$workdir/$sums_file"
  log "Downloading $package_file…"
  download "$base_url/$package_file" "$workdir/$package_file"

  local digest
  digest=$(verify_checksum "$workdir/$package_file" "$workdir/$sums_file" "$package_file")
  log "Verified SHA-256: $digest"

  if [[ $install -eq 0 || $dry_run -eq 1 ]]; then
    log ""
    log "The package is verified but not installed. Install it with:"
    log "  $(install_command "$family" "$workdir/$package_file")"
    log ""
    log "The verified download is kept in $workdir, so the command above works now."
    log "Rerun with --install to verify and install in one step. Your notes in"
    log "~/.local/share/dev.linote.app are not touched by installing, upgrading or"
    log "removing the package."
    return 0
  fi

  local command
  command=$(install_command "$family" "$workdir/$package_file")
  log ""
  log "This will run: $command"
  log "It replaces the installed LiNote application files. Notes and settings are kept."
  printf 'Continue? [y/N] '
  local answer=""
  read -r answer || true
  case "$answer" in
    y | Y | yes | YES) ;;
    *) log "Cancelled. Nothing was installed."; return 1 ;;
  esac
  if [[ $EUID -eq 0 ]]; then
    if [[ "$family" == "fedora" ]]; then
      dnf install -y "$workdir/$package_file"
    else
      apt install -y "$workdir/$package_file"
    fi
  else
    if [[ "$family" == "fedora" ]]; then
      sudo dnf install -y "$workdir/$package_file"
    else
      sudo apt install -y "$workdir/$package_file"
    fi
  fi
  log "LiNote $version installed. The verified package remains in $workdir."
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  main "$@"
fi
