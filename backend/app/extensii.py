"""Extensii Flask partajate între blueprint-uri."""
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address

# Limitare de rată (protecție brute-force pe login / înregistrare).
# memory:// e per proces; pentru demo e suficient. Dezactivată în ConfigTest.
limiter = Limiter(key_func=get_remote_address, storage_uri="memory://", default_limits=[])
