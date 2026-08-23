FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY backend/requirements.txt /app/requirements.txt

RUN pip install --no-cache-dir -U pip \
  && pip install --no-cache-dir -r requirements.txt

COPY backend/app /app/app
COPY backend/config /app/config
COPY contracts /app/contracts
COPY backend/start.sh /app/start.sh

# Historical AI assets improve the optional prediction feature. The backend
# must still build when the external release host is temporarily unavailable.
RUN echo "Optional AI model download skipped; the prediction feature will use its safe fallback."

RUN chmod +x /app/start.sh

EXPOSE 8000

CMD ["/app/start.sh"]
