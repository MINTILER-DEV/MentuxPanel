#!/usr/bin/env bash
if [ -f "$HOME/.bashrc" ]; then
  . "$HOME/.bashrc"
fi

tmux() {
  if [ -n "$TMUX" ]; then
    case "$1" in
      attach|attach-session|a)
        shift
        command tmux switch-client "$@" 2>/dev/null && return 0
        ;;
    esac
  fi

  command tmux "$@"
}
