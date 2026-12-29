FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY motor.py main.py ./
ENV PYTHONUNBUFFERED=1
# Una sola petició alhora per còpia: el càlcul fa servir totes les CPU
CMD exec gunicorn --bind :$PORT --workers 1 --threads 1 --timeout 1200 main:app
