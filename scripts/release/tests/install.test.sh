#!/usr/bin/env bash
# Exercises the installer's decision functions without network access or root.
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=../install.sh
source "$here/../install.sh"

failures=0
check() {
  local name="$1"
  shift
  if "$@"; then
    printf 'ok   %s\n' "$name"
  else
    printf 'FAIL %s\n' "$name" >&2
    failures=$((failures + 1))
  fi
}

fixtures=$(mktemp -d)
trap 'rm -rf "$fixtures"' EXIT

printf 'ID=fedora\n' >"$fixtures/fedora"
printf 'ID=debian\n' >"$fixtures/debian"
printf 'ID=ubuntu\n' >"$fixtures/ubuntu"
printf 'ID=arch\n' >"$fixtures/arch"
printf 'ID=linuxmint\n' >"$fixtures/mint"

expect() {
  local expected="$1"
  shift
  local actual
  actual=$("$@" 2>/dev/null) || return 1
  [[ "$actual" == "$expected" ]]
}

expect_failure() {
  # A subshell keeps a function's own `exit` from ending this test script.
  ( "$@" ) >/dev/null 2>&1 && return 1
  return 0
}

check "fedora is supported" expect "fedora" detect_distro "$fixtures/fedora"
check "debian is supported" expect "debian" detect_distro "$fixtures/debian"
check "ubuntu uses the deb package" expect "debian" detect_distro "$fixtures/ubuntu"
check "arch linux is refused" expect_failure detect_distro "$fixtures/arch"
check "linux mint is refused" expect_failure detect_distro "$fixtures/mint"
check "missing os-release is refused" expect_failure detect_distro "$fixtures/missing"

check "x86_64 is the supported architecture" expect "x86_64" package_arch x86_64
check "aarch64 is refused" expect_failure package_arch aarch64
check "riscv64 is refused" expect_failure package_arch riscv64

check "rpm asset name" expect "LiNote-0.1.0-1.x86_64.rpm" asset_name fedora 0.1.0 x86_64
check "deb asset name" expect "LiNote_0.1.0_amd64.deb" asset_name debian 0.1.0 x86_64
check "unknown family has no asset" expect_failure asset_name arch 0.1.0 x86_64

check "https is accepted" require_https "https://example.org/releases/latest/download"
check "http is refused" expect_failure require_https "http://example.org/releases"
check "file is refused" expect_failure require_https "file:///tmp/linote.deb"
check "empty is refused" expect_failure require_https ""

check "fedora install command" expect "sudo dnf install /tmp/linote.rpm" install_command fedora /tmp/linote.rpm
check "debian install command" expect "sudo apt install /tmp/linote.deb" install_command debian /tmp/linote.deb

# Checksum verification: a matching file passes, a modified file fails closed and
# reports that it was not installed.
package="$fixtures/LiNote_0.1.0_amd64.deb"
printf 'release payload\n' >"$package"
sha256sum "$package" | sed 's#  .*#  LiNote_0.1.0_amd64.deb#' >"$fixtures/SHA256SUMS"
check "matching checksum verifies" verify_checksum "$package" "$fixtures/SHA256SUMS" "LiNote_0.1.0_amd64.deb"
sed 's#  LiNote#  ./LiNote#' "$fixtures/SHA256SUMS" >"$fixtures/SHA256SUMS.prefixed"
check "checksums written with ./ prefixes verify" verify_checksum "$package" "$fixtures/SHA256SUMS.prefixed" "LiNote_0.1.0_amd64.deb"
printf 'tampered\n' >"$package"
check "modified payload is refused" expect_failure verify_checksum "$package" "$fixtures/SHA256SUMS" "LiNote_0.1.0_amd64.deb"
check "http base URL is refused before any download" expect_failure bash "$here/../install.sh" --base-url http://example.org/releases --version 0.1.0
check "missing arguments print usage and fail" expect_failure bash "$here/../install.sh"
check "unknown arguments are refused" expect_failure bash "$here/../install.sh" --bogus

check "unlisted asset is refused" expect_failure verify_checksum "$package" "$fixtures/SHA256SUMS" "LiNote-9.9.9-1.x86_64.rpm"

if [[ $failures -gt 0 ]]; then
  printf '\n%d installer check(s) failed.\n' "$failures" >&2
  exit 1
fi
printf '\nAll installer checks passed.\n'
