# Deck-specific settings for shell tools: . /usr/local/lib/cyberdeck/cyberdeck-conf.sh
# Sets CYBERDECK_CONTENT, CYBERDECK_USER and CYBERDECK_HOME from the environment, then
# /etc/cyberdeck/cyberdeck.conf, then the defaults (the original deck's values).

_cd_conf_file="${CYBERDECK_CONF:-/etc/cyberdeck/cyberdeck.conf}"
if [ -r "$_cd_conf_file" ]; then
  while IFS='=' read -r _cd_key _cd_value; do
    case "$_cd_key" in
      CYBERDECK_[A-Z_]*)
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

CYBERDECK_CONTENT="${CYBERDECK_CONTENT:-/data}"
CYBERDECK_USER="${CYBERDECK_USER:-user}"
if [ -z "${CYBERDECK_HOME:-}" ]; then
  CYBERDECK_HOME=$(getent passwd "$CYBERDECK_USER" | cut -d: -f6)
  CYBERDECK_HOME="${CYBERDECK_HOME:-/home/$CYBERDECK_USER}"
fi
export CYBERDECK_CONTENT CYBERDECK_USER CYBERDECK_HOME
