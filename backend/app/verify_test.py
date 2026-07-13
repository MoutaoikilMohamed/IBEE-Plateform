from app.core.security import verify_password
from app.db.engine import get_session
from app.models.models import User
from sqlalchemy import select
import asyncio

async def test():
    # Remplacez le hash ci-dessous par celui que vous avez en base
    stored_hash = "$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeGWAH.Xm6d7J15Z4b2"
    password_attempt = "admin1234"

    is_valid = verify_password(password_attempt, stored_hash)
    print(f"La vérification du mot de passe retourne : {is_valid}")

asyncio.run(test())
