#!/bin/bash
# slug domain1 domain2 ...
OUT=${OUT:-/tmp/logos}; mkdir -p "$OUT"
fetch() { curl -s -o "$2" --max-time 20 "https://t1.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://$1&size=128"; }
while read -r slug domains; do
  [ -z "$slug" ] && continue
  best=""; bestw=0
  for d in $domains; do
    for host in "$d" "www.$d"; do
      tmp="$OUT/.tmp_$slug.png"; fetch "$host" "$tmp"
      w=$(python3 -c "import struct,sys;b=open(sys.argv[1],'rb').read(24);print(struct.unpack('>I',b[16:20])[0] if b[:8]==b'\x89PNG\r\n\x1a\n' else 0)" "$tmp" 2>/dev/null || echo 0)
      if [ "$w" -gt "$bestw" ]; then bestw=$w; cp "$tmp" "$OUT/$slug.png"; best="$host"; fi
      rm -f "$tmp"
      [ "$bestw" -ge 64 ] && break 2
    done
  done
  echo "$slug $bestw $best"
done
