#!/bin/bash

echo "Starting Python vectorization backend..."
python3 server/python_backend.py &
PYTHON_PID=$!

sleep 3

echo "Checking Python backend health..."
for i in {1..10}; do
  if curl -s http://localhost:5001/health > /dev/null 2>&1; then
    echo "Python backend is ready!"
    break
  fi
  echo "Waiting for Python backend... ($i/10)"
  sleep 1
done

echo "Starting Node.js application..."
NODE_ENV=development tsx server/index.ts

wait $PYTHON_PID
