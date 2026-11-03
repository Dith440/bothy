# Deck-specific settings for shell tools: . /usr/local/lib/bothy/bothy-conf.sh
# Sets BOTHY_CONTENT, BOTHY_USER and BOTHY_HOME from the environment, then
# /etc/bothy/bothy.conf, then the defaults (the original deck's values).

_cd_conf_file="${BOTHY_CONF:-/etc/bothy/bothy.conf}"
if [ -r "$_cd_conf_file" ]; then
  while IFS='=' read -r _cd_key _cd_value; do
    case "$_cd_key" in
      BOTHY_[A-Z_]*)
        # Only the key is evaluated (it matched the pattern above); the value is copied as text.
        eval "_cd_current=\${$_cd_key:-}"
        if [ -z "$_cd_current" ]; then
          _cd_value=${_cd_value#[\"\']}; _cd_value=${_cd_value%[\"\']}
          export "$_cd_key=$_cd_value"
        fi
        ;;
    esac
  done < "$_cd_conf_file"
fi
unset _cd_conf_file _cd_key _cd_value _cd_current

BOTHY_CONTENT="${BOTHY_CONTENT:-/data}"
BOTHY_USER="${BOTHY_USER:-user}"
if [ -z "${BOTHY_HOME:-}" ]; then
  BOTHY_HOME=$(getent passwd "$BOTHY_USER" | cut -d: -f6)
  BOTHY_HOME="${BOTHY_HOME:-/home/$BOTHY_USER}"
fi
export BOTHY_CONTENT BOTHY_USER BOTHY_HOME
