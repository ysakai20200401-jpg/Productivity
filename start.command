#!/bin/bash
# ダブルクリックで起動（Mac）。この窓を閉じると止まる。
cd "$(dirname "$0")"
PORT=8765
( sleep 1; open "http://localhost:$PORT/" ) &
echo "BUKKOWASU を http://localhost:$PORT/ で起動しました。終了するにはこの窓を閉じてください。"
python3 -m http.server $PORT --bind 127.0.0.1
