#!/bin/bash
cd "$(dirname "$0")"
echo "furyo-tool を起動しています..."
node server.js &
sleep 2
open http://localhost:3940
echo "ブラウザで http://localhost:3940 を開きました"
wait
