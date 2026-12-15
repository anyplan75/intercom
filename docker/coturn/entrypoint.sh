#!/bin/sh
# coturn 기동 — .env 의 TURN_* 만 사용 (비밀을 이미지에 굽지 않음)
set -eu
SECRET="${TURN_SECRET:?TURN_SECRET 필요}"
REALM="${TURN_REALM:-intercom}"
EXTRA=""
if [ -n "${TURN_EXTERNAL_IP:-}" ]; then
  EXTRA="--external-ip=${TURN_EXTERNAL_IP}"
fi
# shellcheck disable=SC2086
exec turnserver -n \
  --log-file=stdout \
  --fingerprint \
  --lt-cred-mech \
  --use-auth-secret \
  --static-auth-secret="${SECRET}" \
  --realm="${REALM}" \
  --listening-port=3478 \
  --min-port=49160 \
  --max-port=49200 \
  --no-cli \
  --no-tls \
  --no-dtls \
  --no-multicast-peers \
  --stale-nonce=600 \
  --listening-ip=0.0.0.0 \
  --relay-ip=0.0.0.0 \
  ${EXTRA}
