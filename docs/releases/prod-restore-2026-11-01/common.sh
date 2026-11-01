B=~/gcalls-private-backups; R=~/domains/gcalls.ashernguyenxuanthuy.com
W="/opt/alt/php74/usr/bin/php /usr/bin/wp --path=$R"
WS="$W --skip-plugins --skip-themes"
KW='casino|kasyno|mostbet|bukmacher|zaklady|zakłady|ggbet|1xbet|betting|bet365|traffic1s|what-on|gacor|togel|judi|sbobet|vavada|melbet|parimatch|pin-up|\bbet\b'
q(){ $WS db query "$1" --skip-column-names 2>/dev/null; }
