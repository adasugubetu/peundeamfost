"""Punct de intrare.

Dezvoltare:  flask --app wsgi run --debug        (http://localhost:5000/api/sanatate)
Producție:   gunicorn -w 2 -b 0.0.0.0:8000 wsgi:app
"""
from app import create_app

app = create_app()

if __name__ == "__main__":
    app.run(debug=True)
