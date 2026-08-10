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

# Download the historical ML assets without a system package manager.  This
# keeps the image independent from transient Debian package-index outages.
RUN python -c "from urllib.request import urlretrieve; urlretrieve('https://github.com/ibtissam-elansari/ibee-Software/releases/download/v1.0-models/classifier.pkl', '/app/app/ai/classifier.pkl'); urlretrieve('https://github.com/ibtissam-elansari/ibee-Software/releases/download/v1.0-models/isolation_forest.pkl', '/app/app/ai/isolation_forest.pkl')"

RUN chmod +x /app/start.sh

EXPOSE 8000

CMD ["/app/start.sh"]
