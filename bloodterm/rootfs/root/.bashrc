# shellcheck shell=bash
[[ -r /run/supervisor.sh ]] && . /run/supervisor.sh
export HISTFILE=/data/.bash_history HISTSIZE=10000 HISTFILESIZE=10000 EDITOR=nano
shopt -s histappend checkwinsize
# Every command at once, as an update ends the shell without asking.
PROMPT_COMMAND='history -a'
PS1='\[\e[31m\]\w\[\e[0m\] \$ '
alias ls='ls --color=auto' ll='ls -lh --color=auto' grep='grep --color=auto'
[[ -r /usr/share/bash-completion/bash_completion ]] && . /usr/share/bash-completion/bash_completion
# Yours, kept over updates
. /data/.bashrc_own
